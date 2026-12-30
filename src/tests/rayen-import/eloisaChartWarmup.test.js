// Behavioral tests for Ola B: one-shot warm-up channel (hhr-eloisa-net-optimizer-main.js)
// and pre-sync / post-sync self-learning chart warm-up (hhr-eloisa-chart-warmup-main.js).
import { describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/salud/hhr-summary-read-main.js';
import '../../../extension/salud/hhr-eloisa-net-optimizer-main.js';
import '../../../extension/salud/hhr-eloisa-chart-warmup-main.js';

const optimizerApi = globalThis.HhrEloisaNetOptimizer;
const warmupApi = globalThis.HhrEloisaChartWarmup;
const eloisaMap = globalThis.HhrEloisaMap;

const BACK = 'https://fichamedicoback.rayensalud.cl';
const FRONT = 'https://fichamedico.rayensalud.cl';

function jsonResponse(payload, { status = 200, statusText = 'OK' } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    statusText,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('warm-up paralelo de ficha clínica y Plan de tratamiento (Ola B)', () => {
  it('entrega respuestas precalentadas en modo estricto de un solo uso y fusiona llamadas aún en vuelo', async () => {
    const authHeaders = { Authorization: 'HSP tok-1', Accept: 'application/json' };
    const gate = deferred();
    const calls = [];
    const nativeFetch = vi.fn((url, init) => {
      calls.push(String(url));
      if (String(url).includes('slowCard')) return gate.promise;
      return Promise.resolve(jsonResponse({ url: String(url), seq: calls.length, method: init?.method || 'GET' }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });

    // Captura de cabeceras reales de Eloísa en el primer GET autenticado.
    await opt.fetch(`${BACK}/api/core/setting?facilityId=10`, { headers: authHeaders });

    // Nunca calienta rutas de efectos laterales ni hosts externos.
    expect(opt.warm(`${BACK}/api/encounter/sync/555`, { tag: '555' })).toBe(false);
    expect(opt.warm(`${BACK}/api/encounter/discardHighPrescription/555`, { tag: '555' })).toBe(false);
    expect(opt.warm('https://api.open-meteo.com/v1/forecast', { tag: '555' })).toBe(false);

    // Caso 1: warm-up que termina ANTES de que Eloísa pida la URL -> hit 0 ms de un solo uso.
    const fastUrl = `${BACK}/api/encounter/dischargeStatus/555`;
    expect(opt.warm(fastUrl, { tag: '555' })).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));

    const firstHit = await opt.fetch(fastUrl, { headers: authHeaders });
    expect(await firstHit.json()).toMatchObject({ url: fastUrl, seq: 2 });
    expect(opt.stats().warmedHits).toBe(1);
    expect(opt.stats().warmEntries).toBe(0);

    // Segunda lectura de la misma URL SIEMPRE va fresca al servidor (cero reutilización).
    const secondRead = await opt.fetch(fastUrl, { headers: authHeaders });
    expect(await secondRead.json()).toMatchObject({ url: fastUrl, seq: 3 });

    // Caso 2: warm-up AÚN en vuelo cuando Eloísa llega -> se acopla sin duplicar request.
    const slowUrl = `${BACK}/api/encounter/entrySummary/slowCard/555/2/20`;
    expect(opt.warm(slowUrl, { tag: '555' })).toBe(true);
    const callerPromise = opt.fetch(slowUrl, { headers: authHeaders });
    expect(calls.filter(u => u === slowUrl)).toHaveLength(1);
    gate.resolve(jsonResponse({ slow: true }));
    expect(await (await callerPromise).json()).toEqual({ slow: true });
    expect(opt.stats().warmedHits).toBe(2);
  });

  it('invalida y aborta warm-ups no consumidos ante escrituras o salida de ficha', async () => {
    const authHeaders = { Authorization: 'HSP tok-1' };
    const gate = deferred();
    let warmSignal = null;
    const nativeFetch = vi.fn((url, init) => {
      if (String(url).includes('alertEntry')) {
        warmSignal = init?.signal || null;
        return gate.promise;
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });

    await opt.fetch(`${BACK}/api/core/setting?facilityId=10`, { headers: authHeaders });
    const readyUrl = `${BACK}/api/encounter/dischargeStatus/555`;
    const inflightUrl = `${BACK}/api/encounter/entrySummary/alertEntry/555/2/20`;
    opt.warm(readyUrl, { tag: '555' });
    opt.warm(inflightUrl, { tag: '555' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(opt.stats().warmEntries).toBe(1);

    // Una escritura POST limpia warmBuffer y aborta los warm-ups sin llamadores reales.
    await opt.fetch(`${BACK}/api/encounter/555/save`, { method: 'POST', headers: authHeaders });
    expect(opt.stats().warmEntries).toBe(0);
    expect(warmSignal?.aborted).toBe(true);

    // La lectura posterior va fresca al servidor.
    const callsBefore = nativeFetch.mock.calls.length;
    await opt.fetch(readyUrl, { headers: authHeaders });
    expect(nativeFetch).toHaveBeenCalledTimes(callsBefore + 1);
  });

  it('respeta orden clínico estricto: pre-sync antes de sync/N y entrySummary/* únicamente tras resolver sync/N', async () => {
    let pathname = '/dashboard/encounter-list';
    const authHeaders = { Authorization: 'HSP tok-1' };
    const requested = [];
    const syncGate = deferred();
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      requested.push(s);
      if (s.includes('/api/encounter/sync/')) return syncGate.promise;
      return Promise.resolve(jsonResponse({ ok: true, url: s }));
    });

    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
    });

    // Arranque de lista de trabajo: cosecha pasiva de facId, hcpId, roleId, tid.
    await opt.fetch(
      `${BACK}/api/encounter/list/filter?facilityId=10&healthCarePractitionerId=20&healthCarePractitionerRoleId=2&healthCarePractitionerTid=1`,
      { headers: authHeaders }
    );
    expect(warmup.stats().hasContext).toBe(true);

    // 1. pointerdown en enlace de ficha 555 -> SOLO dispara pre-sync, JAMÁS sync ni entrySummary.
    const preCount = warmup.warmPreSync('555', { includeHeader: true });
    expect(preCount).toBe(3);
    expect(requested.some(u => u.includes('/patientHeaderData/555/false'))).toBe(true);
    expect(requested.some(u => u.includes('/dischargeStatus/555'))).toBe(true);
    expect(requested.some(u => u.includes('/isolationEncounter/1/getAll'))).toBe(true);
    expect(requested.some(u => u.includes('/entrySummary/'))).toBe(false);
    expect(requested.some(u => u.includes('/encounter/sync/'))).toBe(false);

    // 2. Eloísa navega y dispara sync/555 (aún pendiente -> todavía 0 entrySummary).
    pathname = '/dashboard/encounter-list/555';
    const syncPromise = opt.fetch(`${BACK}/api/encounter/sync/555`, { headers: authHeaders });
    expect(requested.some(u => u.includes('/entrySummary/'))).toBe(false);

    // 3. Al resolver sync/555 con 200 OK -> dispara warm-up post-sync en paralelo.
    syncGate.resolve(jsonResponse({ synced: true }));
    await syncPromise;
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(requested.some(u => u.includes('/entrySummary/encounterFormEntry/555/2/VITAL_SIGNS/20'))).toBe(true);
    expect(requested.some(u => u.includes('/facility/10/patient/getPatientMedicalProblem?encId=555'))).toBe(true);
    expect(requested.some(u => u.includes('/encounter/lastEncounterEvent/555'))).toBe(true);

    // 4. Cuando Eloísa llega a Etapa 5, VITAL_SIGNS se sirve en 0 ms desde warmBuffer sin nueva red.
    const callsBeforeStage5 = nativeFetch.mock.calls.length;
    const vitalsUrl = `${BACK}/api/encounter/entrySummary/encounterFormEntry/555/2/VITAL_SIGNS/20`;
    const vitalsRes = await opt.fetch(vitalsUrl, { headers: authHeaders });
    expect(nativeFetch).toHaveBeenCalledTimes(callsBeforeStage5);
    expect(await vitalsRes.json()).toMatchObject({ ok: true, url: vitalsUrl });
  });

  it('auto-aprende rutas reales del perfil en la primera ficha, excluye consultas con fechas y evita dispararse en barridos de censo', async () => {
    let pathname = '/dashboard/encounter-list';
    const authHeaders = { Authorization: 'HSP tok-1' };
    const requested = [];
    const nativeFetch = vi.fn(url => {
      requested.push(String(url));
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
    });

    await opt.fetch(`${BACK}/api/core/setting?facilityId=10`, { headers: authHeaders });

    // En lista de trabajo, un barrido de censo (patientHeaderData/999) NO dispara warm-up.
    const callsBeforeSweep = requested.length;
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/999/false`, { headers: authHeaders });
    expect(requested.length).toBe(callsBeforeSweep + 1);
    expect(requested.some(u => u.includes('/dischargeStatus/999'))).toBe(false);

    // Ficha 555 en enfermería: aprende rutas reales de enfermería y descarta dateTimeFrom.
    pathname = '/dashboard/encounter-list-nurse/555';
    warmup.onRouteChange(pathname);
    await opt.fetch(`${BACK}/api/encounter/sync/555`, { headers: authHeaders });
    await opt.fetch(`${BACK}/api/encounter/entrySummary/customNurseCard/555/3/88`, { headers: authHeaders });
    await opt.fetch(
      `${BACK}/api/encounter/entrySummary/inputOutputHydricBalanceEntry/555/3/88?dateTimeFrom=2026-12-01&dateTimeTo=2026-12-02`,
      { headers: authHeaders }
    );
    expect(warmup.stats().postTemplates).toBeGreaterThanOrEqual(1);

    // Segunda ficha 777: materializa la plantilla aprendida de enfermería, nunca la de dateTimeFrom.
    requested.length = 0;
    pathname = '/dashboard/encounter-list-nurse/777';
    warmup.onRouteChange(pathname);
    await opt.fetch(`${BACK}/api/encounter/sync/777`, { headers: authHeaders });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(requested).toContain(`${BACK}/api/encounter/entrySummary/customNurseCard/777/3/88`);
    expect(requested.some(u => u.includes('inputOutputHydricBalanceEntry'))).toBe(false);
  });

  it('aprende Plan de tratamiento reemplazando el limit al cambiar horas y limpia todo al cambiar de sesión', async () => {
    let pathname = '/dashboard/encounter-list/555';
    const authHeaders = { Authorization: 'HSP tok-1' };
    const requested = [];
    const nativeFetch = vi.fn(url => {
      requested.push(String(url));
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
    });

    await opt.fetch(`${BACK}/api/carePlanMedication/555?isSuspended=false&limit=14&page=1`, { headers: authHeaders });
    await opt.fetch(`${BACK}/api/carePlanMedication/555?isSuspended=false&limit=10&page=1`, { headers: authHeaders });
    expect(warmup.stats().carePlanTemplates).toBe(1);

    requested.length = 0;
    pathname = '/dashboard/encounter-list/777';
    expect(warmup.warmCarePlan('777')).toBe(1);
    expect(requested).toEqual([`${BACK}/api/carePlanMedication/777?isSuspended=false&limit=10&page=1`]);

    // Cambio de profesional / clear() limpia plantillas y contexto aprendido.
    opt.clear();
    expect(warmup.stats()).toEqual({
      hasContext: false,
      preTemplates: 0,
      postTemplates: 0,
      carePlanTemplates: 0,
      historyTemplates: 0,
      worklistMedicalTemplates: 0,
      worklistNursingTemplates: 0,
      active: false,
    });
  });

  it('calienta Historial con semillas de filtros, aprende sus rutas reales y emite pistas cosméticas sin PHI (Ola C)', async () => {
    let pathname = '/dashboard/encounter-list/555';
    const authHeaders = { Authorization: 'HSP tok-1' };
    const requested = [];
    const posted = [];
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      requested.push(s);
      if (s.includes('/patientHeaderData/555/false')) {
        return Promise.resolve(jsonResponse({
          bedShortName: 'H1C2',
          birthDate: '1989-06-15',
          estimatedAge: 37,
          ageUnit: 'años',
          firstGivenName: 'No Debe Propagarse',
          preferredIdentifierCode: '11111111-1',
          principalDiagName: 'Privado',
        }));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
      postMessage: payload => posted.push(payload),
    });

    // 1. patientHeaderData 200 OK emite pista cosmética (solo encId, bed, birthDate, estimatedAge, ageUnit).
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/555/false`, { headers: authHeaders });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(posted).toContainEqual({
      type: 'HHR_PATIENT_HEADER_HINT',
      encId: '555',
      bed: 'H1C2',
      birthDate: '1989-06-15',
      estimatedAge: 37,
      ageUnit: 'años',
    });
    const headerMsg = posted.find(m => m.type === 'HHR_PATIENT_HEADER_HINT');
    expect(Object.keys(headerMsg).sort()).toEqual(['ageUnit', 'bed', 'birthDate', 'encId', 'estimatedAge', 'type']);

    // 2. encounter/sync 200 OK emite HHR_ENCOUNTER_SYNC_OK.
    await opt.fetch(`${BACK}/api/encounter/sync/555`, { headers: authHeaders });
    expect(posted).toContainEqual({ type: 'HHR_ENCOUNTER_SYNC_OK', encId: '555' });

    // 3. warmHistory antes de aprender usa semillas RolesHistoryEntry + categoryEntryListHistory (7 días).
    requested.length = 0;
    expect(warmup.warmHistory('555')).toBe(2);
    expect(requested).toContain(`${BACK}/api/encounter/RolesHistoryEntry/555/7`);
    expect(requested).toContain(`${BACK}/api/encounter/categoryEntryListHistory/555/7`);

    // 4. Al visitar Historial aprende reporte real y lo materializa para el siguiente episodio 777.
    await opt.fetch(`${BACK}/api/encounter/555/getPatientEncounterHistoryReportServer/true/all/all/7`, { headers: authHeaders });
    await opt.fetch(`${BACK}/api/encounter/RolesHistoryEntry/555/7`, { headers: authHeaders });
    await opt.fetch(`${BACK}/api/encounter/categoryEntryListHistory/555/7`, { headers: authHeaders });
    expect(warmup.stats().historyTemplates).toBe(3);

    requested.length = 0;
    pathname = '/dashboard/encounter-list/777';
    expect(warmup.warmHistory('777')).toBe(3);
    expect(requested).toContain(`${BACK}/api/encounter/777/getPatientEncounterHistoryReportServer/true/all/all/7`);
    expect(requested).toContain(`${BACK}/api/encounter/RolesHistoryEntry/777/7`);
    expect(requested).toContain(`${BACK}/api/encounter/categoryEntryListHistory/777/7`);
  });

  it('persiste plantillas {encId} y contexto numérico sin PHI en sessionStorage y precalienta al instante tras recarga F5 (DEC-084)', async () => {
    const storeMap = new Map();
    const sessionStore = {
      getItem: k => (storeMap.has(k) ? storeMap.get(k) : null),
      setItem: (k, v) => { storeMap.set(String(k), String(v)); },
      removeItem: k => { storeMap.delete(k); },
    };
    const authHeaders = { Authorization: 'HSP tok-reload-same' };
    let pathname = '/dashboard/encounter-list/555';
    const requested = [];
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      requested.push(s);
      if (s.includes('/api/auth/session')) {
        return Promise.resolve(jsonResponse({
          ok: true,
          session: {
            token: 'HSP tok-reload-same',
            facilityId: 10,
            healthCarePractitionerId: 20,
            healthCarePractitionerRoleId: 2,
          },
        }));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    // Sesión previa a F5: aprende contexto (incluyendo tid) y plantillas pre/post.
    const opt1 = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warm1 = warmupApi.createWarmup({
      optimizer: opt1,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
      sessionStorageRef: sessionStore,
    });
    await opt1.fetch(`${BACK}/api/encounter/list/filter?facilityId=10&healthCarePractitionerId=20&healthCarePractitionerRoleId=2&healthCarePractitionerTid=3`, { headers: authHeaders });
    await opt1.fetch(`${BACK}/api/encounter/555/isolationEncounter/3/getAll`, { headers: authHeaders });
    await opt1.fetch(`${BACK}/api/encounter/sync/555`, { headers: authHeaders });
    await opt1.fetch(`${BACK}/api/encounter/entrySummary/alertEntry/555/2/20`, { headers: authHeaders });

    const persistedRaw = sessionStore.getItem('hhr-eloisa-warmup-v1');
    expect(persistedRaw).toBeTruthy();
    // savedAt is the clock in ms: it holds «555» for about a day at a time, so the id is looked for without it.
    const { savedAt, ...persisted } = JSON.parse(persistedRaw);
    expect(Number.isFinite(savedAt)).toBe(true);
    const persistedBody = JSON.stringify(persisted);
    expect(persistedBody).not.toContain('555');
    expect(persistedRaw).not.toContain('tok-reload-same');
    expect(persistedBody).toContain('{encId}');
    warm1.stop();

    // Simula recarga dura F5 sobre otra ficha (777): /api/auth/session restaura tid + plantillas y precalienta pre-sync al instante.
    requested.length = 0;
    pathname = '/dashboard/encounter-list/777';
    const opt2 = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warm2 = warmupApi.createWarmup({
      optimizer: opt2,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
      sessionStorageRef: sessionStore,
    });
    await opt2.fetch('/api/auth/session');
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(warm2.stats()).toMatchObject({ hasContext: true, preTemplates: 1, postTemplates: 1, active: true });
    expect(requested).toContain(`${BACK}/api/encounter/patientHeaderData/777/false`);
    expect(requested).toContain(`${BACK}/api/encounter/dischargeStatus/777`);
    expect(requested).toContain(`${BACK}/api/encounter/777/isolationEncounter/3/getAll`);

    // Tras sync/777 materializa las plantillas restauradas desde sessionStorage.
    requested.length = 0;
    await opt2.fetch(`${BACK}/api/encounter/sync/777`, { headers: authHeaders });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requested).toContain(`${BACK}/api/encounter/entrySummary/alertEntry/777/2/20`);

    // Cambio de sesión / clear() borra sessionStorage y descarta plantillas ajenas.
    opt2.clear();
    expect(sessionStore.getItem('hhr-eloisa-warmup-v1')).toBeNull();
    warm2.stop();
  });

  it('agrupa ráfagas de persistToStorage con debounce y cancela escrituras pendientes al cerrar sesión', async () => {
    vi.useFakeTimers();
    try {
      let pathname = '/dashboard/encounter-list/555';
      const authHeaders = { Authorization: 'HSP tok-debounce' };
      const store = new Map();
      const setItem = vi.fn((k, v) => store.set(k, String(v)));
      const removeItem = vi.fn(k => store.delete(k));
      const sessionStore = { getItem: k => (store.has(k) ? store.get(k) : null), setItem, removeItem };
      const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
      const opt = optimizerApi.createOptimizer({
        nativeFetch,
        getLocation: () => ({ origin: FRONT, pathname }),
      });
      const warm = warmupApi.createWarmup({
        optimizer: opt,
        eloisaMap,
        getLocation: () => ({ origin: FRONT, pathname }),
        sessionStorageRef: sessionStore,
        persistDebounceMs: 350,
      });

      await opt.fetch(`${BACK}/api/encounter/sync/555`, { headers: authHeaders });
      await opt.fetch(`${BACK}/api/encounter/entrySummary/alertEntry/555/2/20`, { headers: authHeaders });
      await opt.fetch(`${BACK}/api/encounter/entrySummary/restEntry/555/20`, { headers: authHeaders });
      await opt.fetch(`${BACK}/api/encounter/entrySummary/nutritionOrderEntry/555/20`, { headers: authHeaders });
      expect(setItem).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(350);
      expect(setItem).toHaveBeenCalledTimes(1);

      // Nueva plantilla pendiente se cancela si cambia/cierra la sesión antes del vencimiento.
      await opt.fetch(`${BACK}/api/encounter/entrySummary/diagnosisEntry/555/2/2/20`, { headers: authHeaders });
      opt.clear();
      await vi.advanceTimersByTimeAsync(400);
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(store.has('hhr-eloisa-warmup-v1')).toBe(false);
      warm.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('no pierde el precalentamiento al llegar la ruta antes de la sesión, descarta query params desconocidos y preserva lecturas activas ante hover', async () => {
    const requested = [];
    const headerBody = deferred();
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      requested.push(s);
      if (s.includes('/api/auth/session')) {
        return Promise.resolve(jsonResponse({
          ok: true,
          session: { token: 'HSP tok-cold', facilityId: 10, healthCarePractitionerId: 20, healthCarePractitionerRoleId: 2 },
        }));
      }
      if (s.includes('/api/encounter/patientHeaderData/777/false')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'content-type': 'application/json' }),
          text: () => headerBody.promise,
          json: () => headerBody.promise.then(JSON.parse),
          clone() { return this; },
        });
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });

    const pathname = '/dashboard/encounter-list/777';
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warm = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
    });

    // Ruta antes de tener sesión no debe bloquear el precalentamiento cuando se hidrata /api/auth/session.
    expect(warm.warmPreSync('777', { includeHeader: true })).toBe(0);
    await opt.fetch('/api/auth/session');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requested).toContain(`${BACK}/api/encounter/patientHeaderData/777/false`);

    // Eloísa reclama la lectura calentada mientras su cuerpo sigue pendiente; un hover especulativo no debe abortarla.
    const activeRead = opt.fetch(`${BACK}/api/encounter/patientHeaderData/777/false`, {
      headers: { Authorization: 'HSP tok-cold', Accept: 'application/json' },
    });
    warm.warmPreSync('888', { includeHeader: true, speculative: true });
    headerBody.resolve(JSON.stringify({ ok: true, id: 777 }));
    const res = await activeRead;
    expect(await res.json()).toEqual({ ok: true, id: 777 });

    // Parámetros desconocidos en query string no deben persistirse como plantilla reutilizable.
    expect(warmupApi.extractTemplate(new URL(`${BACK}/api/carePlanMedication/777?unknownToken=abc`), '777')).toBeNull();
    warm.stop();
  });

  it('siembra lecturas compartidas de Resumen en Gestión de cuidados sin pedir observationEntry médico (DEC-084)', () => {
    const nurseSeed = warmupApi.buildPostSyncSeed('888', { facId: '10', hcpId: '20', roleId: '3', tid: '1' }, true);
    expect(nurseSeed).toContain(`${BACK}/api/encounter/entrySummary/encounterFormEntry/888/3/VITAL_SIGNS/20`);
    expect(nurseSeed).toContain(`${BACK}/api/encounter/entrySummary/alertEntry/888/3/20`);
    expect(nurseSeed).toContain(`${BACK}/api/encounter/entrySummary/medicationRequestEntry/888/3/20`);
    expect(nurseSeed).toContain(`${BACK}/api/encounter/entrySummary/shiftChangeObservationEntry/888/20`);
    expect(nurseSeed.some(u => u.includes('/observationEntry/'))).toBe(false);

    const medSeed = warmupApi.buildPostSyncSeed('888', { facId: '10', hcpId: '20', roleId: '2', tid: '1' }, false);
    expect(medSeed).toContain(`${BACK}/api/encounter/entrySummary/observationEntry/888/2/20`);
  });

  it('enruta cambios de ficha por el router SPA de Next.js con respaldo seguro y aprende Antecedentes y Ejecución de cuidados (DEC-096)', async () => {
    const onWarm = vi.fn();
    const push = vi.fn(() => Promise.resolve(true));
    const assign = vi.fn();

    // 1. Ruta de ficha válida -> precalienta episodio y delega al router SPA.
    const ok = warmupApi.attemptSpaNavigate({
      href: '/dashboard/encounter-list/901',
      eloisaMap,
      router: { push },
      locationObj: { assign },
      onWarm,
    });
    expect(ok).toEqual({ handled: true, encId: '901' });
    expect(onWarm).toHaveBeenCalledWith('901');
    expect(push).toHaveBeenCalledWith('/dashboard/encounter-list/901');
    expect(assign).not.toHaveBeenCalled();

    // 2. Rechaza rutas fuera de ficha y URLs externas.
    expect(warmupApi.attemptSpaNavigate({ href: 'https://evil.example/x', eloisaMap, router: { push }, locationObj: { assign } }))
      .toEqual({ handled: false, encId: '' });
    expect(warmupApi.attemptSpaNavigate({ href: '/dashboard/reports', eloisaMap, router: { push }, locationObj: { assign } }))
      .toEqual({ handled: false, encId: '' });

    // 3. Si router.push rechaza o retorna false, cae con seguridad a location.assign.
    const failingPush = vi.fn(() => Promise.resolve(false));
    warmupApi.attemptSpaNavigate({
      href: '/dashboard/encounter-list-nurse/902',
      eloisaMap,
      router: { push: failingPush },
      locationObj: { assign },
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(assign).toHaveBeenCalledWith('/dashboard/encounter-list-nurse/902');

    // 4. Sin router SPA disponible -> informa handled: false al instante.
    expect(warmupApi.attemptSpaNavigate({ href: '/dashboard/encounter-list/903', eloisaMap, router: null, locationObj: { assign } }))
      .toEqual({ handled: false, encId: '903' });

    // 5. Auto-aprendizaje de Antecedentes y Ejecución de cuidados (GET de lectura, un solo uso).
    let pathname = '/dashboard/encounter-list/555';
    const authHeaders = { Authorization: 'HSP tok-1' };
    const requested = [];
    const nativeFetch = vi.fn(url => {
      requested.push(String(url));
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({ nativeFetch, getLocation: () => ({ origin: FRONT, pathname }) });
    const warmup = warmupApi.createWarmup({ optimizer: opt, eloisaMap, getLocation: () => ({ origin: FRONT, pathname }) });
    await opt.fetch(`${BACK}/api/encounter/patientAntecedent/555/2`, { headers: authHeaders });
    await opt.fetch(`${BACK}/api/carePlanExecute/555/3`, { headers: authHeaders });

    requested.length = 0;
    pathname = '/dashboard/encounter-list/777';
    expect(warmup.warmAntecedents('777')).toBe(1);
    expect(warmup.warmCareExecute('777')).toBe(1);
    expect(requested).toEqual([
      `${BACK}/api/encounter/patientAntecedent/777/2`,
      `${BACK}/api/carePlanExecute/777/3`,
    ]);
    opt.clear();
    expect(warmup.warmAntecedents('778')).toBe(0);
    expect(warmup.warmCareExecute('778')).toBe(0);
  });

  it('aprende listados médico y de enfermería sin parámetros de búsqueda libre, los precalienta al volver y persiste en sesión', async () => {
    // 1. Filtro estricto de URLs de listado (sin búsqueda libre ni rangos abiertos de fecha).
    expect(warmupApi.extractWorklistTemplate(
      new URL(`${BACK}/api/encounter/list/filter?facilityId=10&filterType=ASSIGNED`),
      '/dashboard/encounter-list'
    )).toEqual({
      kind: 'medical',
      pathKey: '/api/encounter/list/filter|ASSIGNED',
      url: `${BACK}/api/encounter/list/filter?facilityId=10&filterType=ASSIGNED`,
    });
    expect(warmupApi.extractWorklistTemplate(
      new URL(`${BACK}/api/encounter/noveltyNurseList/10`),
      '/dashboard/encounter-list-nurse'
    )).toEqual({
      kind: 'nursing',
      pathKey: '/api/encounter/noveltyNurseList/10|',
      url: `${BACK}/api/encounter/noveltyNurseList/10`,
    });
    expect(warmupApi.extractWorklistTemplate(
      new URL(`${BACK}/api/encounter/list/filter?facilityId=10&search=Juan`),
      '/dashboard/encounter-list'
    )).toBeNull();
    expect(warmupApi.extractWorklistTemplate(
      new URL(`${BACK}/api/encounter/list/filter?facilityId=10&dateTimeFrom=2026-12-01`),
      '/dashboard/encounter-list'
    )).toBeNull();

    // 2. Auto-aprendizaje en vivo, calentamiento al regresar por ruta SPA y limpieza por sesión.
    let pathname = '/dashboard/encounter-list';
    const authHeaders = { Authorization: 'HSP tok-wl' };
    const requested = [];
    const store = new Map();
    const sessionStorageRef = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    };
    const nativeFetch = vi.fn(url => {
      requested.push(String(url));
      return Promise.resolve(jsonResponse({ data: [] }));
    });
    let clock = 10_000;
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
      now: () => clock,
    });
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
      now: () => clock,
      sessionStorageRef,
    });

    await opt.fetch(`${BACK}/api/encounter/list/filter?facilityId=10&filterType=ASSIGNED`, { headers: authHeaders });
    pathname = '/dashboard/encounter-list-nurse';
    await opt.fetch(`${BACK}/api/encounter/noveltyNurseList/10`, { headers: authHeaders });
    await opt.fetch(`${BACK}/api/encounter/uneventfulNurseList/10`, { headers: authHeaders });
    expect(warmup.stats().worklistMedicalTemplates).toBe(1);
    expect(warmup.stats().worklistNursingTemplates).toBe(2);

    // Al volver a la lista de enfermería o médica, precalienta las rutas aprendidas en paralelo (un solo uso).
    requested.length = 0;
    clock += 5_000;
    pathname = '/dashboard/encounter-list-nurse';
    warmup.onRouteChange('/dashboard/encounter-list-nurse');
    expect(requested).toEqual([
      `${BACK}/api/encounter/noveltyNurseList/10`,
      `${BACK}/api/encounter/uneventfulNurseList/10`,
    ]);

    requested.length = 0;
    pathname = '/dashboard/encounter-list';
    warmup.onRouteChange('/dashboard/encounter-list');
    expect(requested).toEqual([
      `${BACK}/api/encounter/list/filter?facilityId=10&filterType=ASSIGNED`,
    ]);

    // Una nueva instancia en la misma pestaña y scope restaura las rutas de listado aprendidas.
    const opt2 = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
      now: () => clock + 1_000,
    });
    const warmup2 = warmupApi.createWarmup({
      optimizer: opt2,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
      now: () => clock + 1_000,
      sessionStorageRef,
    });
    await opt2.fetch(`${BACK}/api/encounter/patientHeaderData/321/false`, { headers: authHeaders });
    expect(warmup2.stats().worklistMedicalTemplates).toBe(1);
    expect(warmup2.stats().worklistNursingTemplates).toBe(2);

    // Precalentamiento especulativo (hover) no desactiva la ficha en curso.
    pathname = '/dashboard/encounter-list/321';
    warmup2.onRouteChange('/dashboard/encounter-list/321');
    expect(warmup2.stats().active).toBe(true);
    requested.length = 0;
    expect(warmup2.warmPreSync('654', { includeHeader: true, speculative: true })).toBeGreaterThan(0);
    expect(warmup2.stats().active).toBe(true);
    expect(requested.some(u => u.includes('/patientHeaderData/654/false'))).toBe(true);

    opt2.clear();
    expect(warmup2.stats().worklistMedicalTemplates).toBe(0);
    expect(warmup2.stats().worklistNursingTemplates).toBe(0);
  });

  it('protege la ficha activa frente a hover ajeno, separa plantillas médico/enfermería, evita recalentar la misma lista y expira warmBuffer', async () => {
    vi.useFakeTimers();
    try {
      let pathname = '/dashboard/encounter-list/100';
      const authHeaders = { Authorization: 'HSP tok-ola-d' };
      const aborted = [];
      const pendingResolvers = new Map();
      const nativeFetch = vi.fn((url, init) => {
        const s = String(url);
        if (init?.signal) init.signal.addEventListener('abort', () => aborted.push(s));
        if (s.includes('/alertEntry/100/')) {
          return new Promise(resolve => { pendingResolvers.set(s, () => resolve(jsonResponse({ ok: true }))); });
        }
        return Promise.resolve(jsonResponse({ ok: true }));
      });
      const opt = optimizerApi.createOptimizer({
        nativeFetch,
        getLocation: () => ({ origin: FRONT, pathname }),
        now: () => Date.now(),
      });
      const warmup = warmupApi.createWarmup({
        optimizer: opt,
        eloisaMap,
        getLocation: () => ({ origin: FRONT, pathname }),
        now: () => Date.now(),
      });

      // 1. Ficha activa A (100) lanza post-sync con alerta lenta en vuelo.
      await opt.fetch(`${BACK}/api/encounter/list/filter?facilityId=10&healthCarePractitionerId=20&healthCarePractitionerRoleId=2&healthCarePractitionerTid=3`, { headers: authHeaders });
      await opt.fetch(`${BACK}/api/encounter/sync/100`, { headers: authHeaders });
      const alertUrl = `${BACK}/api/encounter/entrySummary/alertEntry/100/2/20`;
      expect(pendingResolvers.has(alertUrl)).toBe(true);

      // Hover sobre paciente B (200) NO debe abortar la lectura activa de A (100).
      warmup.warmPreSync('200', { includeHeader: true, speculative: true });
      expect(aborted).not.toContain(alertUrl);
      pendingResolvers.get(alertUrl)();
      await Promise.resolve();

      // 2. Separación médico/enfermería: plantilla médica aprendida no desplaza semillas de enfermería (DEC-084).
      await opt.fetch(`${BACK}/api/encounter/entrySummary/observationEntry/100/2/20`, { headers: authHeaders });
      pathname = '/dashboard/encounter-list-nurse/300';
      warmup.onRouteChange(pathname);
      nativeFetch.mockClear();
      await opt.fetch(`${BACK}/api/encounter/sync/300`, { headers: authHeaders });
      const nurseUrls = nativeFetch.mock.calls.map(([u]) => String(u));
      expect(nurseUrls.some(u => u.includes('/observationEntry/'))).toBe(false);
      expect(nurseUrls.some(u => u.includes('/VITAL_SIGNS/'))).toBe(true);

      // 3. Listado médico retiene solo el último filtro activo y no recalienta al permanecer en la misma lista.
      pathname = '/dashboard/encounter-list';
      warmup.onRouteChange(pathname);
      await opt.fetch(`${BACK}/api/encounter/list/filter?facilityId=10&filterType=UNASSIGNED`, { headers: authHeaders });
      await opt.fetch(`${BACK}/api/encounter/list/filter?facilityId=10&filterType=ASSIGNED`, { headers: authHeaders });
      expect(warmup.stats().worklistMedicalTemplates).toBe(1);
      nativeFetch.mockClear();
      vi.advanceTimersByTime(5_000);
      warmup.onRouteChange('/dashboard/encounter-list?tab=1');
      expect(nativeFetch).not.toHaveBeenCalled();

      // 4. warmBuffer expira activamente por temporizador (<= 6 s) liberando cuerpos no consumidos.
      warmup.warmPreSync('400', { includeHeader: true, speculative: true });
      await Promise.resolve();
      await Promise.resolve();
      expect(opt.stats().warmEntries).toBeGreaterThan(0);
      vi.advanceTimersByTime(6_500);
      expect(opt.stats().warmEntries).toBe(0);

      // 5. Pestaña recordada al cambiar de paciente (DEC-187): tras sync/401 precalienta Historial automáticamente.
      pathname = '/dashboard/encounter-list/401';
      warmup.onRouteChange(pathname);
      warmup.setPendingTab('401', 'history');
      nativeFetch.mockClear();
      await opt.fetch(`${BACK}/api/encounter/sync/401`, { headers: authHeaders });
      const tabUrls = nativeFetch.mock.calls.map(([u]) => String(u));
      expect(tabUrls.some(u => u.includes('/RolesHistoryEntry/401/'))).toBe(true);
      warmup.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('attemptSpaNavigate permite volver por SPA a Lista médica y Gestión de cuidados, rechazando rutas ajenas (DEC-195)', () => {
    const push = vi.fn(() => Promise.resolve(true));
    const onWarmWorklist = vi.fn();
    const resMed = warmupApi.attemptSpaNavigate({
      href: '/dashboard/encounter-list',
      eloisaMap,
      router: { push },
      onWarmWorklist,
    });
    expect(resMed).toEqual({ handled: true, encId: '' });
    expect(onWarmWorklist).toHaveBeenCalledWith('medical');
    expect(push).toHaveBeenCalledWith('/dashboard/encounter-list');

    const resNurse = warmupApi.attemptSpaNavigate({
      href: '/dashboard/encounter-list-nurse',
      eloisaMap,
      router: { push },
      onWarmWorklist,
    });
    expect(resNurse).toEqual({ handled: true, encId: '' });
    expect(onWarmWorklist).toHaveBeenCalledWith('nursing');

    push.mockClear();
    expect(warmupApi.attemptSpaNavigate({
      href: 'https://evil.example/dashboard/encounter-list',
      eloisaMap,
      router: { push },
      onWarmWorklist,
    })).toEqual({ handled: false, encId: '' });
    expect(warmupApi.attemptSpaNavigate({
      href: '//evil.example/dashboard/encounter-list',
      eloisaMap,
      router: { push },
      onWarmWorklist,
    })).toEqual({ handled: false, encId: '' });
    expect(push).not.toHaveBeenCalled();
  });

  it('no re-arma syncGate si sync(B) ya completó antes de onRouteChange y bloquea fallback tardío tras A -> B -> C (DEC-202)', async () => {
    let pathname = '/dashboard/encounter-list/100';
    const authHeaders = { Authorization: 'HSP tok-dec202-route', Accept: 'application/json' };
    const armSpy = vi.fn();
    const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse([{ id: 1 }])));
    const baseOpt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const opt = { ...baseOpt, armSyncGate: enc => { armSpy(enc); return baseOpt.armSyncGate(enc); } };
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    await baseOpt.fetch(`${BACK}/api/encounter/patientHeaderData/100/false`, { headers: authHeaders });

    // Precalentamiento por selector antes del commit SPA y sync/200 completando antes de onRouteChange.
    warmup.warmPreSync('200', { includeHeader: true });
    await baseOpt.fetch(`${BACK}/api/encounter/sync/200`, { headers: authHeaders });
    expect(warmup.isSyncComplete('200')).toBe(true);
    armSpy.mockClear();
    pathname = '/dashboard/encounter-list/200';
    warmup.onRouteChange('/dashboard/encounter-list/200');
    expect(armSpy).not.toHaveBeenCalled();

    // Cambio rápido A -> B -> C: un rechazo tardío de router.push(B) jamás debe llamar a location.assign(B).
    const firstNav = deferred();
    const assign = vi.fn();
    const loc = { pathname: '/dashboard/encounter-list/100', assign };
    warmupApi.attemptSpaNavigate({
      href: '/dashboard/encounter-list/200',
      eloisaMap,
      router: { push: () => firstNav.promise },
      locationObj: loc,
    });
    warmupApi.attemptSpaNavigate({
      href: '/dashboard/encounter-list/300',
      eloisaMap,
      router: { push: () => Promise.resolve(true) },
      locationObj: loc,
    });
    firstNav.reject(new Error('cancelled'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(assign).not.toHaveBeenCalled();
    warmup.stop();
  });

  it('prioriza en warmPostSync las secciones críticas del Resumen y órdenes antes que tarjetas secundarias (DEC-203)', async () => {
    let pathname = '/dashboard/encounter-list/555';
    const authHeaders = { Authorization: 'HSP tok-dec203-prio', Accept: 'application/json' };
    const requested = [];
    const nativeFetch = vi.fn(url => {
      requested.push(String(url));
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const warmup = warmupApi.createWarmup({
      optimizer: opt,
      eloisaMap,
      getLocation: () => ({ origin: FRONT, pathname }),
    });

    // Aprende primero secciones secundarias y al final las críticas (peor orden posible).
    await opt.fetch(`${BACK}/api/encounter/sync/555`, { headers: authHeaders });
    for (const ep of [
      'ramEntry/555/2/20',
      'adverseEventEntry/555/2/20',
      'referralRequestEntry/555/2/20',
      'restEntry/555/20',
      'freeIndicationEntry/555/2/20',
      'medicationRequestEntry/555/2/20',
      'observationEntry/555/2/20',
      'encounterFormEntry/555/2/VITAL_SIGNS/20',
    ]) {
      await opt.fetch(`${BACK}/api/encounter/entrySummary/${ep}`, { headers: authHeaders });
    }

    // En la siguiente ficha 777, warmPostSync debe disparar Evolución/Signos -> Fármacos/Indicaciones libres -> Reposo -> secundarias.
    requested.length = 0;
    pathname = '/dashboard/encounter-list/777';
    warmup.onRouteChange(pathname);
    await opt.fetch(`${BACK}/api/encounter/sync/777`, { headers: authHeaders });
    const summaryOrder = requested.filter(u => u.includes('/entrySummary/')).map(u => u.split('/entrySummary/')[1].split('/')[0]);
    expect(summaryOrder.indexOf('observationEntry')).toBeLessThan(summaryOrder.indexOf('medicationRequestEntry'));
    expect(summaryOrder.indexOf('encounterFormEntry')).toBeLessThan(summaryOrder.indexOf('freeIndicationEntry'));
    expect(summaryOrder.indexOf('medicationRequestEntry')).toBeLessThan(summaryOrder.indexOf('restEntry'));
    expect(summaryOrder.indexOf('freeIndicationEntry')).toBeLessThan(summaryOrder.indexOf('ramEntry'));
    expect(summaryOrder.indexOf('restEntry')).toBeLessThan(summaryOrder.indexOf('adverseEventEntry'));
    warmup.stop();
  });
});
