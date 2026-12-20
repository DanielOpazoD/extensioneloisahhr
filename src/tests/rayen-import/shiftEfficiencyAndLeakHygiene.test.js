// @vitest-environment jsdom
// Shift-long listener hygiene, idle SW heartbeat pause, and reflow elimination (DEC-155).
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/salud/runtime-loader.js';
import '../../../extension/clinico/tab-encounter-authorization.js';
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

  it('HhrTabEncounterAuthorization purga storage.session en modo fail-closed si revoke() falla por cuota y no revive tras reinicio', async () => {
    const store = new Map();
    let failSet = false;
    const storage = {
      get: vi.fn(async key => (store.has(key) ? { [key]: store.get(key) } : {})),
      set: vi.fn(async obj => {
        if (failSet) throw new Error('QUOTA_BYTES quota exceeded');
        for (const [k, v] of Object.entries(obj)) store.set(k, v);
      }),
      remove: vi.fn(async key => { store.delete(key); }),
    };
    const trustedOrigins = new Set(['https://fichamedico.rayensalud.cl']);
    const sender = { origin: 'https://fichamedico.rayensalud.cl', tab: { id: 7 } };

    const auth1 = globalThis.HhrTabEncounterAuthorization.create({ trustedOrigins, storage });
    await auth1.ready;
    expect(auth1.add(sender, '141336')).toBe(true);
    await vi.waitFor(() => expect(storage.set).toHaveBeenCalledTimes(1));

    // Simula cuota llena durante revoke(): debe purgar la clave persistida para evitar resurrección.
    failSet = true;
    await expect(auth1.revoke(sender)).resolves.toBe(true);
    expect(storage.remove).toHaveBeenCalledWith('hhrTabEncounterAuthorization');

    // Simula reinicio del Service Worker recreando el módulo desde el mismo storage.session.
    const auth2 = globalThis.HhrTabEncounterAuthorization.create({ trustedOrigins, storage });
    await auth2.ready;
    expect(auth2.has(sender, '141336')).toBe(false);

    // authorizeResponse que reduce o invalida permisos bajo cuota llena también purga fail-closed.
    failSet = false;
    storage.remove.mockClear();
    expect(auth2.add(sender, '141336')).toBe(true);
    await vi.waitFor(() => expect(store.has('hhrTabEncounterAuthorization')).toBe(true));
    failSet = true;
    await auth2.authorizeResponse(sender, Promise.resolve({ snapshot: null }), r => r?.snapshot);
    await vi.waitFor(() => expect(storage.remove).toHaveBeenCalledWith('hhrTabEncounterAuthorization'));
  });

  it('fetchWithTimeout mantiene callerSignal activo durante readBodyTimed y aborta el cuerpo bloqueado', async () => {
    let capturedSignal = null;
    const stream = new ReadableStream({ start() {} });
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      capturedSignal = init.signal;
      return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const caller = new AbortController();
    const res = await globalThis.HhrExtensionRuntime.fetchWithTimeout('https://example.test/stream', { signal: caller.signal }, 5000);
    expect(capturedSignal.aborted).toBe(false);
    const reading = globalThis.HhrExtensionRuntime.readBodyTimed(res, 'json', 5000, 'Timeout cuerpo');
    caller.abort(new Error('cancelled'));
    expect(capturedSignal.aborted).toBe(true);
    await expect(reading).rejects.toThrow('cancelled');
  });

  it('fetchWithTimeout + readBodyTimed abortan el AbortSignal subyacente al vencer el cuerpo bloqueado y retryDelayFor respeta Retry-After', async () => {
    vi.useFakeTimers();
    let capturedSignal = null;
    const stream = new ReadableStream({
      start() { /* Never closes or enqueues chunks -> locked stream during json(). */ },
    });
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      capturedSignal = init.signal;
      return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
    }));

    const res = await globalThis.HhrExtensionRuntime.fetchWithTimeout('https://example.test/clinical', {}, 500);
    expect(capturedSignal.aborted).toBe(false);

    const reading = globalThis.HhrExtensionRuntime.readBodyTimed(res, 'json', 40, 'Timeout cuerpo');
    const assertion = expect(reading).rejects.toMatchObject({ code: 'source_timeout', message: 'Timeout cuerpo' });
    await vi.advanceTimersByTimeAsync(45);
    await assertion;
    expect(capturedSignal.aborted).toBe(true);

    // Retry-After acotado para HTTP 429 y 0 inmediato cuando baseMs=0.
    const res429 = { status: 429, headers: new Headers({ 'Retry-After': '2' }) };
    expect(globalThis.HhrClinicalReadErrors.retryDelayFor(350, res429, 4000)).toBe(2000);
    const res429Huge = { status: 429, headers: new Headers({ 'Retry-After': '999' }) };
    expect(globalThis.HhrClinicalReadErrors.retryDelayFor(350, res429Huge, 4000)).toBe(4000);
    expect(globalThis.HhrClinicalReadErrors.retryDelayFor(0, res429, 4000)).toBe(0);
  });

  it('decodeJwtPayload y sweepSessionPrefix unifican decodificación JWT y limpieza de lotes con tope', async () => {
    const b64 = obj => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
    const tok = `Bearer ${b64({ alg: 'HS256' })}.${b64({ unique_name: '12345678', name: 'Médico Prueba' })}.sig`;
    expect(globalThis.HhrExtensionRuntime.decodeJwtPayload(tok)).toEqual({
      unique_name: '12345678',
      name: 'Médico Prueba',
    });
    expect(globalThis.HhrExtensionRuntime.decodeJwtPayload('malformed')).toBeNull();

    const store = new Map([
      ['pref-expired', { createdAt: 100 }],
      ['pref-old', { createdAt: 900, lastUsedAt: 910 }],
      ['pref-mid', { createdAt: 920, lastUsedAt: 950 }],
      ['pref-new', { createdAt: 940, lastUsedAt: 990 }],
      ['other-key', { createdAt: 1 }],
    ]);
    const storage = {
      get: async () => Object.fromEntries(store.entries()),
      remove: async keys => { for (const k of [].concat(keys)) store.delete(k); },
    };
    const removed = await globalThis.HhrExtensionRuntime.sweepSessionPrefix(storage, 'pref-', 500, {
      now: () => 1000,
      limit: 2,
    });
    expect(removed).toBe(2);
    expect([...store.keys()].sort()).toEqual(['other-key', 'pref-mid', 'pref-new']);
  });
});
