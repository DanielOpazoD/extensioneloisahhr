// @vitest-environment jsdom
// Shift-long listener hygiene, idle SW heartbeat pause, and reflow elimination (DEC-155).
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/centro/exam-request-dom.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/ficha/hhr-ficha-free-plan-presets.js';
import '../../../extension/ficha/hhr-ficha-free-plan-bar.js';
import '../../../extension/ficha/hhr-ficha-free-plan.js';
import '../../../extension/ficha/hhr-ficha-discharge.js';
import '../../../extension/salud/health-push-ordering-runtime.js';
import '../../../extension/salud/health-worker-runtime.js';
import '../../../extension/clinico/clinical-scale-history.js';
import '../../../extension/ficha/hhr-ficha-evolution-reader.js';
import '../../../extension/ficha/hhr-ficha-instruments.js';

afterEach(() => {
  globalThis.HhrFichaFreePlan?.clearAll?.();
  globalThis.HhrFichaDischarge?.dispose?.();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('eficiencia en turnos largos y cierre de fugas (DEC-155)', () => {
  it('hhr-ficha-free-plan libera el listener window.message incluso cuando React desmonta el diálogo sin pasar por clearAll', () => {
    const addSpy = vi.spyOn(globalThis, 'addEventListener');
    const removeSpy = vi.spyOn(globalThis, 'removeEventListener');
    vi.stubGlobal('chrome', {
      runtime: { getURL: p => 'chrome-extension://test/' + p },
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
    });

    const paper = document.createElement('div');
    paper.className = 'MuiDialog-paper';
    paper.innerHTML =
      '<h2 class="MuiDialogTitle-root">Planificación libre</h2>' +
      '<div class="MuiDialogContent-root"><div class="MuiFormControl-root"><label>Fecha</label><input type="date" value="2026-12-10"></div>' +
      '<div class="MuiFormControl-root"><label>Hora</label><input type="time"></div></div>';
    document.body.append(paper);

    expect(globalThis.HhrFichaFreePlan.syncDialog(paper)).toBe(true);
    const addedMsg = addSpy.mock.calls.filter(([type]) => type === 'message').length;
    expect(addedMsg).toBe(1);

    // Simula desmontaje directo por React antes de clearAll.
    paper.remove();
    globalThis.HhrFichaFreePlan.clearAll();

    const removedMsg = removeSpy.mock.calls.filter(([type]) => type === 'message').length;
    expect(removedMsg).toBeGreaterThanOrEqual(1);
  });

  it('hhr-ficha-discharge adjunta los 15 listeners globales solo con el asistente de Alta montado y los retira al salir', () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const main = document.createElement('main');
    main.innerHTML =
      '<div><div class="MuiPaper-root"><div class="MuiStepper-root"><div class="MuiStep-root">' +
      '<span class="MuiStepLabel-label Mui-active">1</span></div></div></div>' +
      '<div class="MuiPaper-root"><form><textarea></textarea></form></div></div>';
    document.body.append(main);

    globalThis.HhrFichaDischarge.refresh(main);
    expect(addSpy).toHaveBeenCalledTimes(15);

    // Llamadas repetidas mientras sigue en Alta son idempotentes.
    globalThis.HhrFichaDischarge.refresh(main);
    expect(addSpy).toHaveBeenCalledTimes(15);

    // Salir de Alta retira los 15 listeners inmediatamente.
    globalThis.HhrFichaDischarge.refresh(null);
    expect(removeSpy).toHaveBeenCalledTimes(15);
  });

  it('pausa la alarma de 60 s del Service Worker y omite sondas cuando no hay pestañas Eloísa/HHR abiertas', async () => {
    const alarmListeners = [];
    const clear = vi.fn(async () => true);
    const create = vi.fn();
    const get = vi.fn(async () => null);
    let openTabs = [];
    const readHealth = vi.fn(async () => ({ checkedAt: Date.now() }));
    const chromeApi = {
      runtime: {
        getManifest: () => ({ content_scripts: [] }),
        onInstalled: { addListener: vi.fn() },
      },
      alarms: { get, create, clear, onAlarm: { addListener: fn => alarmListeners.push(fn) } },
      tabs: { query: vi.fn(async () => openTabs), sendMessage: vi.fn(async () => ({ ok: true })) },
      storage: { session: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
    };

    const hb = globalThis.HhrHealthHeartbeatRuntime.create({
      chromeApi,
      readHealth,
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*'],
    });
    hb.start();
    await vi.waitFor(() => expect(clear).toHaveBeenCalledWith('hhr-health-heartbeat'));
    expect(create).not.toHaveBeenCalled();

    // Un latido residual con 0 pestañas tampoco invoca readHealth().
    await expect(hb.pushNow('heartbeat')).resolves.toEqual({ pushed: 0 });
    expect(readHealth).not.toHaveBeenCalled();

    // Al abrir una pestaña Eloísa, pushNow reactiva la alarma y publica salud.
    openTabs = [{ id: 7, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' }];
    await expect(hb.pushNow('source-tab-updated')).resolves.toEqual({ pushed: 1 });
    await vi.waitFor(() => expect(create).toHaveBeenCalledWith('hhr-health-heartbeat', { periodInMinutes: 1 }));
    expect(readHealth).toHaveBeenCalledTimes(1);
  });

  it('hhr-ficha-instruments aplica enfriamiento a ráfagas de focus/visibilitychange pero recarga de inmediato tras firma', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    const reloadSpy = vi.fn();
    globalThis.HhrFichaEvolutionAuthors = { create: () => ({ refresh: () => {}, dispose: () => {} }) };
    globalThis.HhrFichaEvolutionStack = { create: () => ({ refresh: () => {}, reload: reloadSpy, clear: () => {}, dispose: () => {} }) };
    const readNotes = vi.fn(async () => ({ ok: true, encId: '141121', notes: [], vitals: [] }));
    const presentation = globalThis.HhrFichaInstruments.createPresentation(readNotes);
    window.history.replaceState(null, '', '/dashboard/encounter-list/141121');
    document.body.innerHTML =
      '<main><section id="vitalSignEntryForm"><div class="MuiCard-root">' +
      '<div class="MuiCardContent-root"><p>No presenta signos vitales registrados.</p></div>' +
      '</div></section></main>';
    const tick = async () => { await vi.advanceTimersByTimeAsync(1); };
    presentation.refresh('141121', 'compact', document.querySelector('main'));
    await tick();
    const initialCalls = readNotes.mock.calls.length;
    expect(initialCalls).toBe(1);

    // Primera vuelta de foco dispara recarga; segunda inmediata dentro de 8 s se omite.
    window.dispatchEvent(new Event('focus'));
    await tick();
    const afterFirstFocus = readNotes.mock.calls.length;
    expect(afterFirstFocus).toBeGreaterThan(initialCalls);

    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    await tick();
    expect(readNotes.mock.calls.length).toBe(afterFirstFocus);

    // Tras 9 s vuelve a permitir recarga por visibilidad.
    vi.advanceTimersByTime(9_000);
    window.dispatchEvent(new Event('focus'));
    await tick();
    expect(readNotes.mock.calls.length).toBeGreaterThan(afterFirstFocus);

    presentation.dispose();
    delete globalThis.HhrFichaEvolutionAuthors;
    delete globalThis.HhrFichaEvolutionStack;
  });

  it('content-exam-request-print ignora mutaciones ajenas a exámenes y reutiliza la tabla enlazada sin barrer todo el DOM', async () => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/dashboard/encounter-list/4242');
    document.body.innerHTML =
      '<main><section id="diagnosisTestEntrySection"><table><thead><tr>' +
      '<th>Grupo de exámenes</th><th>Nro. Orden</th><th>Examen(es)</th><th>Acciones</th>' +
      '</tr></thead><tbody>' +
      '<tr><td>Química</td><td>1001</td><td>Perfil</td><td><button>Ver</button></td></tr>' +
      '<tr><td>Hematología</td><td>1002</td><td>Hemograma</td><td><button>Ver</button></td></tr>' +
      '</tbody></table></section><div id="unrelated"></div></main>';

    const origUi = globalThis.HhrExamRequestPrintUi;
    const origContract = globalThis.HhrRayenMessageContract;
    const findSpy = vi.fn(doc => origUi.findExamRequestTable(doc));
    globalThis.HhrExamRequestPrintUi = { ...origUi, resolveEncounterId: () => '4242', findExamRequestTable: findSpy };
    globalThis.HhrRayenMessageContract = { types: { printExamBatch: 'HHR_PRINT_EXAM_BATCH' } };
    try {
      await import('../../../extension/contenido/content-exam-request-print.js');
      await vi.advanceTimersByTimeAsync(120);

      const control = document.getElementById('hhr-exam-request-print-control');
      expect(control).not.toBeNull();
      expect(control.querySelector('button').disabled).toBe(false);
      expect(findSpy).toHaveBeenCalledTimes(1);

      // Mutación ajena al bloque de exámenes no vuelve a barrer tablas.
      document.getElementById('unrelated').append(document.createElement('span'));
      await vi.advanceTimersByTimeAsync(200);
      expect(findSpy).toHaveBeenCalledTimes(1);

      // Mutación dentro de la tabla reutiliza la tabla enlazada sin invocar findExamRequestTable.
      document.querySelector('tbody').lastElementChild.remove();
      await vi.advanceTimersByTimeAsync(200);
      expect(findSpy).toHaveBeenCalledTimes(1);
      expect(control.querySelector('button').disabled).toBe(true);
    } finally {
      globalThis.HhrExamRequestPrint?.dispose?.();
      delete window.__hhrExamRequestPrintInjected;
      globalThis.HhrExamRequestPrintUi = origUi;
      if (origContract === undefined) delete globalThis.HhrRayenMessageContract;
      else globalThis.HhrRayenMessageContract = origContract;
    }
  });
});
