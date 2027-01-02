// @vitest-environment jsdom
// SW cold-start retries, ExaLab relay reinjection, visible retry/error UX, and Next.js App Router SPA nav (DEC-154).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';
import '../../../extension/centro/hhr-prescription-content-runtime.js';
import '../../../extension/salud/relay-reinjection-runtime.js';
import '../../../extension/ficha/hhr-ficha-instruments.js';
import '../../../extension/ficha/hhr-ficha-reminders.js';
import '../../../extension/salud/hhr-summary-read-main.js';
import '../../../extension/salud/hhr-eloisa-chart-warmup-main.js';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.hhrFichaTheme;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('resiliencia de red, errores visibles y navegación SPA en App Router (DEC-154)', () => {
  it('reintenta una vez ante caída transitoria del SW en lecturas/cargas seguras (LOAD_CENTER_BUNDLE, evoluciones, censo)', async () => {
    const types = globalThis.HhrRayenMessageContract.types;
    for (const type of [
      types.LOAD_CENTER_BUNDLE,
      types.EVOLUTION_NOTES_REQUEST,
      types.HOSPITALIZED_ROSTER_REQUEST,
      types.HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST,
      types.EXTENSION_HEALTH_REQUEST,
      types.PATIENT_DOCUMENT_MANAGER_REQUEST,
    ]) {
      let calls = 0;
      const chromeApi = {
        runtime: {
          lastError: null,
          sendMessage(msg, cb) {
            calls += 1;
            if (calls === 1) {
              chromeApi.runtime.lastError = { message: 'Could not establish connection. Receiving end does not exist.' };
              cb(undefined);
              chromeApi.runtime.lastError = null;
            } else {
              chromeApi.runtime.lastError = null;
              cb({ ok: true, echoed: msg.type });
            }
          },
        },
      };
      const fakeWindow = { setTimeout: fn => fn() };
      const sendMessage = globalThis.HhrPrescriptionContentRuntime.createSendMessage({
        runtimeMessages: types,
        chromeApi,
        windowRef: fakeWindow,
      });
      const res = await sendMessage({ type });
      expect(calls).toBe(2);
      expect(res).toEqual({ ok: true, echoed: type });
    }
  });

  it('RELAYS de HHR incluye el script unificado de ExaLab para reinyección sin recargar pestañas', () => {
    const hhrIsolated = globalThis.HhrRelayReinjectionRuntime.RELAYS['contenido/content-hhr.js'].isolated;
    expect(hhrIsolated).toContain('contenido/content-hhr-exalab.js');
  });

  it('signos vitales rescatados muestra aviso con botón Reintentar ante error y recupera al reintentar', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/141121');
    document.body.innerHTML =
      '<main><section id="vitalSignEntryForm"><div class="MuiCard-root">' +
      '<div class="MuiCardContent-root"><p>No presenta signos vitales registrados.</p></div>' +
      '</div></section></main>';
    const main = document.querySelector('main');
    let attempt = 0;
    const readNotes = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) return { ok: false, error: 'timeout' };
      return {
        ok: true,
        encId: '141121',
        vitals: [{ label: 'FC', full: 'Frecuencia cardíaca', value: '76', instant: Date.now() - 60_000, day: 'Hoy', time: '10:00' }],
      };
    });
    const rescue = globalThis.HhrFichaInstruments.createVitalsRescue({ readNotes });
    rescue.refresh('141121', main);
    await flush();
    await flush();

    const retry = document.querySelector('[data-hhr-vitals-rescue-retry]');
    expect(retry).not.toBeNull();
    expect(retry.hidden).toBe(false);
    expect(document.querySelector('[data-hhr-vitals-rescue-meta]')?.textContent).toContain('No se pudieron rescatar');

    retry.click();
    await flush();
    await flush();
    expect(retry.hidden).toBe(true);
    expect(document.querySelector('[data-hhr-reading="vital-value"]')?.textContent).toBe('76');
    rescue.clear();
  });

  it('recordatorios muestra estado de error con Reintentar en lugar de «Sin recordatorios» cuando falla la lectura', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list-nurse');
    vi.stubGlobal('localStorage', createPageStorage());
    let fail = true;
    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage: vi.fn((msg, cb) => cb?.(fail ? null : { reminders: [] })),
      },
      storage: { onChanged: { addListener: () => {}, removeListener: () => {} } },
    });
    HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
    HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new Event('close')); };

    const dialog = globalThis.HhrFichaReminders.open(location);
    await flush();
    await flush();
    expect(dialog.textContent).toContain('No se pudieron leer los recordatorios');
    const retryBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent === 'Reintentar');
    expect(retryBtn).toBeTruthy();

    fail = false;
    retryBtn.click();
    await flush();
    await flush();
    expect(dialog.textContent).toContain('Sin recordatorios pendientes');
    dialog.close();
  });

  it('botón ON/OFF de la barra principal informa el fallo vía onAccountActionError en lugar de tragarlo', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const onAccountActionError = vi.fn();
    const reloadPage = vi.fn();
    const runtime = globalThis.HhrOperationsBarRuntime.create({
      documentRef: document,
      windowRef: window,
      chromeApi: { runtime: { getURL: p => 'chrome-extension://test/' + p }, storage: { local: { get: vi.fn(), set: vi.fn() } } },
      ui: globalThis.HhrUI,
      uiLifecycle: { takeBar: id => document.getElementById(id), markBar: () => {} },
      runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
      sendMessage: vi.fn(async () => ({ available: false })),
      openCenterModule: vi.fn(),
      refreshOperationsConnectionBadge: vi.fn(async () => {}),
      fichaThemes: {
        cached: () => 'compact',
        observe: cb => { cb('compact'); return () => {}; },
        setOriginal: vi.fn(async () => { throw new Error('storage error'); }),
      },
      reloadPage,
      onAccountActionError,
    });
    const bar = runtime.ensureOperationsBar('141121');
    bar.shadowRoot.querySelector('.hhr-ops-view-toggle').click();
    await flush();
    await flush();
    expect(reloadPage).not.toHaveBeenCalled();
    expect(onAccountActionError).toHaveBeenCalledTimes(1);
    runtime.dispose();
  });

  it('findNextRouter resuelve el AppRouterContext de Next.js 16 desde fibras React y permite navegación SPA sin recarga fría', () => {
    const push = vi.fn();
    const appRouter = { push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
    const main = document.createElement('main');
    main.__reactFiber$test = { return: { memoizedProps: { value: appRouter }, return: null } };
    document.body.append(main);

    const resolved = globalThis.HhrEloisaChartWarmup.findNextRouter(window);
    expect(resolved).toBe(appRouter);

    const onWarm = vi.fn();
    const res = globalThis.HhrEloisaChartWarmup.attemptSpaNavigate({
      href: '/dashboard/encounter-list/141122',
      eloisaMap: globalThis.HhrEloisaMap,
      router: resolved,
      locationObj: { assign: vi.fn() },
      onWarm,
    });
    expect(res).toEqual({ handled: true, encId: '141122' });
    expect(onWarm).toHaveBeenCalledWith('141122');
    expect(push).toHaveBeenCalledWith('/dashboard/encounter-list/141122');
  });
});

it('comparte la carga de una vista y descarta respuestas tras el relevo sin bloquear reintentos', async () => {
  const api = globalThis.HhrPrescriptionContentRuntime;
  const sendMessage = vi.fn().mockResolvedValue({ok:true});
  const refresh = vi.fn(), mount = vi.fn(() => true);
  let owner = true;
  const load = api.createRouteLoader({sendMessage, type:'load', owns:() => owner, refresh});
  const first = load('worklist', mount);
  expect(load('worklist', mount)).toBe(first);
  expect(sendMessage).toHaveBeenCalledTimes(1);
  owner = false;
  expect(await first).toBeNull();
  expect(mount).not.toHaveBeenCalled();
  owner = true;
  sendMessage.mockResolvedValueOnce({ok:false});
  expect(await load('worklist', mount)).toBeNull();
  expect(await load('worklist', mount)).toBe(true);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(mount).toHaveBeenCalledTimes(1);
});

it('precarga al detenerse, pulsar o enfocar una pestaña y cancela al salir o desmontar', () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const load = vi.fn();
  globalThis.HhrPrescriptionContentRuntime.bindTabPreload({
    document, signal:controller.signal, bundleFor:tab => tab.id, load,
  });
  document.body.innerHTML = '<button role="tab" id="plan"><span>Plan</span></button>';
  const tab = document.querySelector('button');
  const fire = type => tab.firstChild.dispatchEvent(new MouseEvent(type, { bubbles:true }));
  fire('pointerover');
  tab.dispatchEvent(new Event('pointerleave'));
  vi.advanceTimersByTime(100);
  expect(load).not.toHaveBeenCalled();
  fire('pointerover');
  vi.advanceTimersByTime(100);
  expect(load).toHaveBeenCalledWith('plan');
  fire('pointerover');
  fire('pointerdown');
  fire('focusin');
  expect(load).toHaveBeenCalledTimes(3);
  fire('pointerover');
  controller.abort();
  fire('focusin');
  vi.runAllTimers();
  expect(load).toHaveBeenCalledTimes(3);
});

it('elige la vista por identificador de Eloísa y solo acepta etiquetas conocidas en su ausencia', () => {
  const ids = globalThis.HhrEloisaMap.tabIds;
  const resolve = globalThis.HhrPrescriptionContentRuntime.createTabResolver(ids, globalThis.HhrSharedUtils.plain);
  expect(resolve({id:ids.plan, textContent:'Alta'})).toBe('ficha-care-plan');
  expect(resolve({id:'', textContent:'  HISTORIAL  '})).toBe('ficha-history');
  expect(resolve({id:'', textContent:'Alta'})).toBe('ficha-discharge');
  expect(resolve({id:'constructor', textContent:'Resumen'})).toBeNull();
  expect(resolve(null)).toBeNull();
});

it('libera la carga de una vista sin respuesta y descarta su montaje tardío', async () => {
  vi.useFakeTimers();
  try {
    let reply;
    const sendMessage = vi.fn().mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }))
      .mockResolvedValue({ok:true});
    const mount = vi.fn(() => true), refresh = vi.fn();
    const load = globalThis.HhrPrescriptionContentRuntime.createRouteLoader({sendMessage,type:'load',owns:() => true,refresh});
    const first = load('ficha-view', mount);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await first).toBeNull();
    expect(await load('ficha-view', mount)).toBe(true);
    reply({ok:true});
    await vi.advanceTimersByTimeAsync(1);
    expect(mount).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it('uses the exact accessible name only for an unlabeled tab without a known id', () => {
  const ids = globalThis.HhrEloisaMap.tabIds;
  const resolve = globalThis.HhrPrescriptionContentRuntime.createTabResolver(ids,globalThis.HhrSharedUtils.plain);
  const tab = document.createElement('button');
  tab.innerHTML = '<svg></svg>  ';
  tab.setAttribute('aria-label',' Historial ');
  expect(resolve(tab)).toBe('ficha-history');
  tab.setAttribute('aria-label','Historial anterior');
  expect(resolve(tab)).toBeNull();
  tab.setAttribute('aria-label','Alta');
  tab.textContent = 'Resumen';
  expect(resolve(tab)).toBeNull();
  tab.textContent = '';
  tab.id = ids.summary;
  expect(resolve(tab)).toBeNull();
  tab.id = ids.plan;
  expect(resolve(tab)).toBe('ficha-care-plan');
});

it('skips resources for stale or inaccessible controls while preserving active preload (DEC-097)', () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const load = vi.fn();
  try {
    globalThis.HhrPrescriptionContentRuntime.bindTabPreload({
      document, signal:controller.signal, bundleFor:()=>'ficha-history', load,
    });
    document.body.innerHTML = '<section><button role="tab">Historial</button></section>';
    const tab = document.querySelector('button');
    for (const attr of ['hidden','inert','aria-hidden','aria-disabled','disabled']) {
      tab.dispatchEvent(new MouseEvent('pointerover',{bubbles:true}));
      tab.parentNode.setAttribute(attr,'true');
      vi.advanceTimersByTime(120);
      tab.dispatchEvent(new Event('focusin',{bubbles:true}));
      tab.parentNode.removeAttribute(attr);
    }
    expect(load).not.toHaveBeenCalled();
    tab.dispatchEvent(new Event('focusin',{bubbles:true}));
    expect(load).toHaveBeenCalledExactlyOnceWith('ficha-history');
  } finally { controller.abort(); vi.useRealTimers(); }
});
