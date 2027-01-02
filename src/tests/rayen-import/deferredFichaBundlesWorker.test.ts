// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { fichaSender, loadWorker } from '../support/workerHarness.js';

describe('deferred Ficha Médico bundles in service worker', () => {
  const createTrackedWorker = (failFirstStyle = false, initialTheme = 'compact') => {
    const cssCalls: Array<Record<string, unknown>> = [];
    const scriptCalls: Array<Record<string, unknown>> = [];
    const worker = loadWorker(initialTheme ? { answers: { 'chrome.storage.local.get': { 'hhr-ficha-theme-v1': initialTheme } } } : undefined);
    const baseChrome = worker.context.chrome;
    worker.context.chrome = new Proxy(baseChrome, {
      get(target, prop) {
        if (prop === 'runtime') return { id: 'extension', getManifest: () => ({ version: '0.0.0' }) };
        if (prop === 'scripting') {
          return {
            insertCSS: vi.fn(async (spec: Record<string, unknown>) => {
              cssCalls.push(spec);
              if (failFirstStyle && cssCalls.length === 1) throw Error('synthetic css failure');
            }),
            executeScript: vi.fn(async (spec: Record<string, unknown>) => {
              scriptCalls.push(spec);
              return [];
            }),
          };
        }
        return target[prop];
      },
    });
    return { worker, cssCalls, scriptCalls };
  };

  it('does not mark the document ready after a stylesheet failure and allows a fresh attempt', async () => {
    const {worker,cssCalls} = createTrackedWorker(true);
    const load = () => worker.send({type:worker.types.LOAD_CENTER_BUNDLE,bundle:'ficha-view'},fichaSender());
    expect(await load()).toMatchObject({ok:false});
    expect(await load()).toMatchObject({ok:true});
    expect(cssCalls).toHaveLength(2);
  });

  it('isolates two documents in the same frame and shares a concurrent request in each', async () => {
    const { worker, cssCalls, scriptCalls } = createTrackedWorker();
    const load = (documentId:string) => worker.send(
      {type:worker.types.LOAD_CENTER_BUNDLE,bundle:'ficha-view'},
      {...fichaSender('141336',42),documentId}
    );
    const results = await Promise.all(['a','a','b','b'].map(load));
    expect(results.every(result=>result.ok)).toBe(true);
    for (const calls of [cssCalls,scriptCalls]) {
      expect(calls.map(call=>call.target)).toEqual([{tabId:42,documentIds:['a']},{tabId:42,documentIds:['b']}]);
    }
  });

  it('loads default center bundle and named templates, checklists, and nursing-handoff bundles with CSS before JS', async () => {
    const { worker, cssCalls, scriptCalls } = createTrackedWorker();
    const sender = fichaSender('141336', 42);

    const center = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE }, sender);
    expect(center).toMatchObject({ ok: true, bundle: 'center' });
    expect(cssCalls).toHaveLength(0);
    expect(scriptCalls[0]).toMatchObject({
      target: { tabId: 42, frameIds: [0] },
      world: 'ISOLATED',
    });

    const templates = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'templates' }, sender);
    expect(templates).toEqual({ ok: true, bundle: 'templates', count: 7 });
    expect(cssCalls).toHaveLength(0);
    const templateFiles = scriptCalls[1].files as string[];
    expect(templateFiles.at(-1)).toBe('plantillas/hhr-nurse-templates-picker.js');
    // The manager asks with the extension's own dialog (DEC-127, consolidated in DEC-217): loaded before the manager.
    expect(templateFiles.indexOf('plantillas/hhr-nurse-templates-apply.js')).toBeGreaterThan(-1);
    expect(templateFiles.indexOf('plantillas/hhr-nurse-templates-apply.js')).toBeLessThan(templateFiles.indexOf('plantillas/hhr-nurse-templates-manager.js'));

    const checklists = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'checklists' }, sender);
    expect(checklists).toEqual({ ok: true, bundle: 'checklists', count: 2 });
    expect(cssCalls[0]).toEqual({
      target: { tabId: 42, frameIds: [0] },
      files: ['clinico/clinical-checklist.css'],
    });
    expect((scriptCalls[2].files as string[]).at(-1)).toBe('clinico/clinical-checklist-dialog.js');

    const handoff = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'nursing-handoff' }, sender);
    expect(handoff).toEqual({ ok: true, bundle: 'nursing-handoff', count: 1 });
    expect(cssCalls[1]).toEqual({
      target: { tabId: 42, frameIds: [0] },
      files: ['entrega-enfermeria/nursing-handoff-dialog.css'],
    });
    expect(scriptCalls[3].files).toEqual(['entrega-enfermeria/nursing-handoff-dialog.js']);

    const worklist = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'worklist' }, sender);
    expect(worklist).toEqual({ ok: true, bundle: 'worklist', count: 6 });
    expect(cssCalls[2]).toEqual({
      target: { tabId: 42, frameIds: [0] },
      files: ['listas/hhr-nursing-worklist.css', 'listas/hhr-worklist-presentation.css', 'listas/hhr-worklist-cudyr.css'],
    });
    expect(scriptCalls[4].files).toEqual([
      'listas/hhr-worklist-drawer.js',
      'listas/worklist-return-navigation.js',
      'ficha/hhr-ficha-marks.js',
      'listas/hhr-worklist-cudyr.js',
      'listas/hhr-worklist-rows.js',
      'listas/hhr-native-worklist-presentation.js',
    ]);

    // Concurrent calls for the same tab + route bundle coalesce into a single CSS + JS injection (DEC-101).
    const [fichaA, fichaB] = await Promise.all([
      worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-view' }, sender),
      worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-view' }, sender),
    ]);
    expect(fichaA).toEqual({ ok: true, bundle: 'ficha-view', count: 42 });
    expect(fichaB).toEqual(fichaA);
    expect(cssCalls).toHaveLength(4);
    expect((cssCalls[3].files as string[])).toHaveLength(14);
    expect(cssCalls[3].files).toContain('ficha/hhr-ficha-windows.css');
    expect((cssCalls[3].files as string[]).slice(-2)).toEqual([
      'ficha/hhr-ficha-accessories.css',
      'ficha/hhr-ficha-transitions.css',
    ]);
    expect(cssCalls[3].files).not.toContain('ficha/hhr-ficha-surgical-protocol.css');
    expect(cssCalls[3].files).not.toContain('ficha/hhr-ficha-evolution-workspace.css');
    expect(cssCalls[3].files).not.toContain('ficha/hhr-ficha-vital-history.css');
    expect((cssCalls[3].files as string[]).slice(0, 2)).toEqual([
      'ficha/hhr-ficha-themes.css',
      'ficha/hhr-ficha-controls.css',
    ]);
    expect(scriptCalls).toHaveLength(6);
    expect((scriptCalls[5].files as string[]).slice(0, 3)).toEqual([
      'contratos/shared-text-dom.js',
      'contratos/clinical-formatters.js',
      'ficha/hhr-dom-observer-hub.js',
    ]);

    // DEC-097: pestañas secundarias se inyectan bajo demanda con su CSS + JS dedicados.
    const history = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-history' }, sender);
    expect(history).toEqual({ ok: true, bundle: 'ficha-history', count: 1 });
    expect(cssCalls[4]).toEqual({ target: { tabId: 42, frameIds: [0] }, files: ['ficha/hhr-ficha-history.css'] });
    expect(scriptCalls[6].files).toEqual(['ficha/hhr-history-date-navigation.js']);

    const carePlan = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-care-plan' }, sender);
    expect(carePlan).toEqual({ ok: true, bundle: 'ficha-care-plan', count: 6 });
    expect(cssCalls[5]).toEqual({ target: { tabId: 42, frameIds: [0] }, files: ['ficha/hhr-ficha-care-plan.css'] });
    expect(scriptCalls[7].files).toEqual([
      'ficha/hhr-ficha-free-plan-presets.js',
      'ficha/hhr-ficha-free-plan-bar.js',
      'ficha/hhr-ficha-free-plan.js',
      'ficha/hhr-ficha-care-picker.js',
      'ficha/hhr-ficha-care-plan-ronda.js',
      'ficha/hhr-ficha-care-plan.js',
    ]);

    const discharge = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-discharge' }, sender);
    expect(discharge).toEqual({ ok: true, bundle: 'ficha-discharge', count: 1 });
    expect(cssCalls[6]).toEqual({ target: { tabId: 42, frameIds: [0] }, files: ['ficha/hhr-ficha-discharge.css'] });
    expect(scriptCalls[8].files).toEqual(['ficha/hhr-ficha-discharge.js']);

    const reference = () => worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-reference' }, sender);
    const [first, second] = await Promise.all([reference(), reference()]);
    expect(first).toEqual({ ok: true, bundle:'ficha-reference', count:10 });
    expect(second).toEqual(first);
    expect(cssCalls.slice(7)).toEqual([{target:{tabId:42,frameIds:[0]},files:[
      'ficha/hhr-ficha-surgical-protocol.css', 'ficha/hhr-ficha-evolution-workspace.css', 'ficha/hhr-ficha-vital-history.css',
    ]}]);
    expect(scriptCalls).toHaveLength(10);
    expect(scriptCalls[9].files).toEqual([
      'ficha/hhr-ficha-vital-analysis.js', 'ficha/hhr-ficha-radiology.js', 'ficha/hhr-ficha-surgical-protocol.js',
      'ficha/hhr-ficha-evolution-references.js',
      'ficha/hhr-ficha-evolution-workspace.js', 'ficha/hhr-ficha-prescription-layout.js', 'ficha/hhr-ficha-prescription-dialog.js',
      'ficha/hhr-ficha-vital-series.js', 'ficha/hhr-ficha-vital-plot.js', 'ficha/hhr-ficha-vital-history.js',
    ]);

    // DEC-179: paquetes diferidos de deriva y recordatorios.
    const drift = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'eloisa-drift' }, sender);
    expect(drift).toEqual({ ok: true, bundle: 'eloisa-drift', count: 1 });
    expect(scriptCalls[10].files).toEqual(['estado/eloisa-drift-skeleton.js']);

    const reminders = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'reminders' }, sender);
    expect(reminders).toEqual({ ok: true, bundle: 'reminders', count: 1 });
    expect(cssCalls[8]).toEqual({ target: { tabId: 42, frameIds: [0] }, files: ['ficha/hhr-ficha-reminders.css'] });
    expect(scriptCalls[11].files).toEqual(['ficha/hhr-ficha-reminders.js']);
  });

  it('rejects unknown bundle names and unauthorized origins fail-closed', async () => {
    const { worker, cssCalls, scriptCalls } = createTrackedWorker();

    const unknown = await worker.send(
      { type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'arbitrary-script' },
      fichaSender('141336', 42)
    );
    expect(unknown).toEqual({ ok: false, error: 'Paquete diferido no reconocido.' });

    const foreign = await worker.send(
      { type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'templates' },
      { id: 'extension', frameId: 0, url: 'https://hospitalizado.rayensalud.cl/', tab: { id: 42 } }
    );
    expect(foreign).toEqual({ ok: false, error: 'Origen no autorizado para cargar paquetes diferidos.' });

    const badPayload = await worker.send(
      { type: worker.types.LOAD_CENTER_BUNDLE, bundle: 123 as unknown as string },
      fichaSender('141336', 42)
    );
    expect(badPayload).toMatchObject({ code: 'INVALID_MESSAGE' });

    expect(cssCalls).toHaveLength(0);
    expect(scriptCalls).toHaveLength(0);
  });

  it('inyecta CSS y JS en paralelo y omite prerequisitos ya cargados cuando skipPrereqs es true (DEC-085)', async () => {
    const worker = loadWorker({ answers: { 'chrome.storage.local.get': { 'hhr-ficha-theme-v1': 'compact' } } });
    const baseChrome = worker.context.chrome;
    let resolveCss!: () => void;
    const cssPending = new Promise<void>(resolve => { resolveCss = resolve; });
    const events: string[] = [];
    const scriptFiles: string[][] = [];
    worker.context.chrome = new Proxy(baseChrome, {
      get(target, prop) {
        if (prop === 'runtime') return { id: 'extension', getManifest: () => ({ version: '0.0.0' }) };
        if (prop === 'scripting') {
          return {
            insertCSS: vi.fn(() => {
              events.push('css:start');
              return cssPending.then(() => { events.push('css:end'); });
            }),
            executeScript: vi.fn(async (spec: { files: string[] }) => {
              events.push('js:start');
              scriptFiles.push(spec.files);
              return [];
            }),
          };
        }
        return target[prop];
      },
    });

    const sender = fichaSender('141336', 99);
    const loadPromise = worker.send(
      { type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-view', skipPrereqs: true },
      sender
    );
    // executeScript se despacha antes de que insertCSS resuelva (paralelismo real tras hidratar política/OFF, DEC-085/DEC-219).
    await vi.waitFor(() => expect(events).toEqual(['css:start', 'js:start']));
    resolveCss();
    const result = await loadPromise;
    expect(result).toEqual({ ok: true, bundle: 'ficha-view', count: 42 });
    expect(scriptFiles[0]).toHaveLength(42);
    expect(scriptFiles[0].indexOf('ficha/hhr-ficha-window-drag.js')).toBeGreaterThan(
      scriptFiles[0].indexOf('ficha/hhr-ficha-marks.js')
    );
    expect(scriptFiles[0].indexOf('ficha/hhr-ficha-windows.js')).toBeGreaterThan(
      scriptFiles[0].indexOf('ficha/hhr-ficha-window-drag.js')
    );
    expect(scriptFiles[0].indexOf('ficha/hhr-ficha-windows.js')).toBeLessThan(
      scriptFiles[0].indexOf('ficha/hhr-ficha-dialog-parts.js')
    );
    expect(scriptFiles[0].indexOf('ficha/hhr-ficha-allergy-modal.js')).toBeLessThan(
      scriptFiles[0].indexOf('ficha/hhr-ficha-patient-bar.js')
    );
    expect(scriptFiles[0]).not.toContain('centro/exam-request-dom.js');
    expect(scriptFiles[0]).not.toContain('contenido/content-exam-request-print.js');
    const labs = scriptFiles[0].indexOf('ficha/hhr-ficha-labs.js');
    expect(labs).toBeGreaterThan(1);
    expect(scriptFiles[0]).not.toContain('ficha/hhr-ficha-vital-history.js');
    expect(scriptFiles[0]).not.toContain('ficha/hhr-ficha-evolution-workspace.js');
    expect(scriptFiles[0]).not.toContain('ficha/hhr-ficha-prescription-dialog.js');
    expect(scriptFiles[0]).not.toContain('ficha/hhr-ficha-radiology.js');
    expect(scriptFiles[0]).not.toContain('ficha/hhr-ficha-surgical-protocol.js');
    expect(scriptFiles[0]).not.toContain('ficha/hhr-ficha-care-picker.js');
    expect(scriptFiles[0][labs - 2]).toBe('ficha/hhr-ficha-lab-model.js');
    expect(scriptFiles[0][labs - 1]).toBe('ficha/hhr-ficha-lab-trend.js');
    expect(labs).toBeLessThan(scriptFiles[0].indexOf('ficha/hhr-ficha-instruments.js'));
    const parts = scriptFiles[0].indexOf('ficha/hhr-ficha-dialog-parts.js');
    expect(parts).toBeGreaterThan(-1);
    expect(scriptFiles[0][parts + 1]).toBe('ficha/hhr-ficha-dialogs.js');
    expect(scriptFiles[0][0]).toBe('ficha/hhr-ficha-order-details.js');
  });

  it('en modo OFF desactiva el ruleset DNR eloisa-preflight y bloquea paquetes de Eloísa manteniendo solo center (DEC-209)', async () => {
    const updateEnabledRulesets = vi.fn(async () => {});
    const worker = loadWorker({ answers: { 'chrome.storage.local.get': { 'hhr-ficha-theme-v1': 'off' } } });
    const baseChrome = worker.context.chrome;
    const scriptCalls: Array<Record<string, unknown>> = [];
    worker.context.chrome = new Proxy(baseChrome, {
      get(target, prop) {
        if (prop === 'runtime') return { id: 'extension', getManifest: () => ({ version: '0.0.0' }) };
        if (prop === 'declarativeNetRequest') return { updateEnabledRulesets };
        if (prop === 'scripting') {
          return {
            insertCSS: vi.fn(async () => {}),
            executeScript: vi.fn(async (spec: Record<string, unknown>) => { scriptCalls.push(spec); return []; }),
          };
        }
        return target[prop];
      },
    });
    const storageListeners = worker.listeners
      .filter(([route]) => route === 'chrome.storage.onChanged')
      .map(([, fn]) => fn);
    expect(storageListeners.length).toBeGreaterThan(0);
    const emitTheme = (value: string) => {
      for (const fn of storageListeners) fn({ 'hhr-ficha-theme-v1': { newValue: value } }, 'local');
    };

    // Simular cambio a OFF -> desactiva eloisa-preflight y bloquea bundles de vista/listas/plantillas/recordatorios.
    emitTheme('off');
    expect(updateEnabledRulesets).toHaveBeenCalledWith({ disableRulesetIds: ['eloisa-preflight'] });

    const sender = fichaSender('141336', 77);
    for (const bundle of ['ficha-view', 'worklist', 'templates', 'checklists', 'reminders', 'menu-actions', 'care-execution', 'eloisa-drift']) {
      const blocked = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle }, sender);
      expect(blocked).toMatchObject({ ok: false, reason: 'original_mode_off' });
    }
    expect(scriptCalls).toHaveLength(0);

    // El paquete propio de la barra de operaciones (center: Recetas, Exámenes, Antecedentes, Conexiones) sí se permite en OFF.
    const center = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'center' }, sender);
    expect(center).toMatchObject({ ok: true, bundle: 'center' });
    expect(scriptCalls).toHaveLength(1);

    // Volver a ON reactiva el ruleset DNR y permite nuevamente los paquetes de Eloísa.
    emitTheme('compact');
    expect(updateEnabledRulesets).toHaveBeenLastCalledWith({ enableRulesetIds: ['eloisa-preflight'] });
    const view = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-view' }, sender);
    expect(view).toMatchObject({ ok: true, bundle: 'ficha-view' });
  });

  it('arranca en OFF por defecto cuando no hay preferencia guardada (DEC-225)', async () => {
    const { worker, scriptCalls } = createTrackedWorker(false, '');
    const sender = fichaSender('141336', 88);
    const blocked = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'ficha-view' }, sender);
    expect(blocked).toMatchObject({ ok: false, reason: 'original_mode_off' });
    const center = await worker.send({ type: worker.types.LOAD_CENTER_BUNDLE, bundle: 'center' }, sender);
    expect(center).toMatchObject({ ok: true, bundle: 'center' });
    expect(scriptCalls).toHaveLength(1);
  });
});
