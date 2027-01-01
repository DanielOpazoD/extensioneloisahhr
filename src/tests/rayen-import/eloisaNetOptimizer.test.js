// Behavioral tests for extension/salud/hhr-eloisa-net-optimizer-main.js (Ola A:
// in-flight GET coalescing, static non-PHI metadata cache, and /api/auth/session micro-cache).
import { describe, expect, it, vi } from 'vitest';
import '../../../extension/salud/hhr-summary-read-main.js';
import '../../../extension/salud/hhr-eloisa-net-optimizer-main.js';

const optimizerApi = globalThis.HhrEloisaNetOptimizer;
const BACK = 'https://fichamedicoback.rayensalud.cl';
const FRONT = 'https://fichamedico.rayensalud.cl';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: key => { map.delete(key); },
    clear: () => { map.clear(); },
    keys: () => [...map.keys()],
  };
}

function jsonResponse(payload, { status = 200, statusText = 'OK', contentType = 'application/json; charset=utf-8' } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    statusText,
    headers: { 'content-type': contentType },
  });
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('optimizador de red Eloísa (Ola A)', () => {
  it('clasifica rutas seguras, metadatos estáticos, sesión y bypass de efectos laterales', () => {
    expect(optimizerApi.classifyRequest('/api/auth/session').kind).toBe('session');
    expect(optimizerApi.classifyRequest(`${BACK}/api/core/setting?facilityId=10`).kind).toBe('static');
    expect(optimizerApi.classifyRequest(`${BACK}/api/login/claim/getAllInApp?facilityId=10&hcpId=20`).kind).toBe('static');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/informedConsent/10`).kind).toBe('static');
    expect(optimizerApi.classifyRequest(`${BACK}/api/bedManagement/nurseStation`).kind).toBe('static');
    expect(optimizerApi.classifyRequest(`${BACK}/api/core/notification/count?facilityId=10`).kind).toBe('coalesce');
    expect(optimizerApi.classifyRequest(`${BACK}/api/carePlanMedication/555?limit=14`).kind).toBe('coalesce');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/entrySummary/alertEntry/555/2/20`).kind).toBe('coalesce');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/sync/555`).kind).toBe('bypass');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/discardHighPrescription/555`).kind).toBe('bypass');
    expect(optimizerApi.classifyRequest('https://formulariosclinicosback.rayensalud.cl/api/FormCache/setPhysicalFormsCache?tid=1').kind).toBe('bypass');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/555/getPatientEncounterHistoryReportServer/false/1/1/2`).kind).toBe('coalesce');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/555/download/epicrisis.pdf`).kind).toBe('bypass');
    expect(optimizerApi.classifyRequest(`${BACK}/ReportServer/export`).kind).toBe('bypass');
    expect(optimizerApi.classifyRequest('/api/auth/session', { cache: 'no-store' }).kind).toBe('bypass');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/555/event`, { method: 'POST' }).kind).toBe('mutation');
    expect(optimizerApi.classifyRequest('https://api.open-meteo.com/v1/forecast').kind).toBe('passthrough');
  });

  it.each([true, false])('no guarda un 400 especulativo de cabecera y respalda al lector real en espera=%s (DEC-218)', async waiting => {
    const gate = deferred();
    const nativeFetch = vi.fn()
      .mockResolvedValueOnce(jsonResponse({}))
      .mockReturnValueOnce(gate.promise)
      .mockResolvedValueOnce(jsonResponse({ fresh: true }))
      .mockResolvedValueOnce(jsonResponse({ fresh: true }));
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });
    const url = `${BACK}/api/encounter/patientHeaderData/555/false`;
    const headers = { Authorization: 'HSP tok-a' };
    await opt.fetch(`${BACK}/api/encounter/dischargeStatus/555`, { headers });
    expect(opt.warm(url, { tag: '555' })).toBe(true);
    const reader = waiting && opt.fetch(url, { headers });
    gate.resolve(jsonResponse({}, { status: 400, statusText: 'Bad Request' }));
    await gate.promise;
    if (reader) {
      expect((await reader).status).toBe(200);
      expect(await (await opt.fetch(url, { headers })).json()).toEqual({ fresh: true });
      expect(nativeFetch).toHaveBeenCalledTimes(4);
      expect(opt.stats()).toMatchObject({ warmedHits: 0, warmFallbacks: 1, inFlight: 0, warmEntries: 0 });
    } else {
      expect(nativeFetch).toHaveBeenCalledTimes(2);
      expect(await (await opt.fetch(url, { headers })).json()).toEqual({ fresh: true });
      expect(nativeFetch).toHaveBeenCalledTimes(3);
      expect(opt.stats()).toMatchObject({ warmedHits: 0, warmFallbacks: 0, inFlight: 0, warmEntries: 0 });
    }
  });

  it('fusiona GET clínicos simultáneos en vuelo (TTL = 0 ms) y entrega copias independientes sin retener datos vencidos', async () => {
    const gate = deferred();
    let calls = 0;
    const nativeFetch = vi.fn(() => {
      calls += 1;
      if (calls === 1) return gate.promise;
      return Promise.resolve(jsonResponse({ version: calls, items: ['nuevo'] }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });

    const url = `${BACK}/api/carePlanFreeIndication/555?isSuspended=false&limit=14&page=1`;
    const headers = { Authorization: 'HSP tok-a' };
    const p1 = opt.fetch(url, { headers });
    const p2 = opt.fetch(url, { headers });
    const p3 = opt.fetch(url, { headers });

    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(opt.stats()).toMatchObject({ coalesced: 2, inFlight: 1 });

    gate.resolve(jsonResponse({ version: 1, items: ['vigente'] }));
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(await Promise.all([r1.json(), r2.json(), r3.json()])).toEqual([
      { version: 1, items: ['vigente'] },
      { version: 1, items: ['vigente'] },
      { version: 1, items: ['vigente'] },
    ]);
    expect(opt.stats().inFlight).toBe(0);

    // Una nueva consulta posterior SIEMPRE va fresca al servidor (cero caché clínica obsoleta).
    const r4 = await opt.fetch(url, { headers });
    expect(nativeFetch).toHaveBeenCalledTimes(2);
    expect(await r4.json()).toEqual({ version: 2, items: ['nuevo'] });
  });

  it('aísla AbortSignal por llamador: cancelar uno no aborta al otro, y cancelar todos aborta el fetch subyacente', async () => {
    const gate = deferred();
    let capturedSignal = null;
    const nativeFetch = vi.fn((_url, init) => {
      capturedSignal = init?.signal || null;
      return gate.promise;
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });

    const url = `${BACK}/api/carePlanMedication/555?limit=14`;
    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = opt.fetch(url, { headers: { Authorization: 'HSP tok-a' }, signal: c1.signal });
    const p2 = opt.fetch(url, { headers: { Authorization: 'HSP tok-a' }, signal: c2.signal });

    c1.abort();
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    expect(capturedSignal?.aborted).toBe(false);

    gate.resolve(jsonResponse({ ok: true }));
    expect(await (await p2).json()).toEqual({ ok: true });

    // Si todos los llamadores abortan, también se aborta el fetch compartido.
    const gate2 = deferred();
    let secondSignal = null;
    nativeFetch.mockImplementationOnce((_url, init) => {
      secondSignal = init?.signal || null;
      return gate2.promise;
    });
    const c3 = new AbortController();
    const p3 = opt.fetch(url, { headers: { Authorization: 'HSP tok-a' }, signal: c3.signal });
    c3.abort();
    await expect(p3).rejects.toMatchObject({ name: 'AbortError' });
    expect(secondSignal?.aborted).toBe(true);
  });

  it('cachea metadatos estáticos en memoria y sessionStorage por 10 min y acelera recargas F5', async () => {
    let clock = 10_000;
    const sessionStore = createMemoryStorage();
    const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse({ facility: 10, flags: { ok: true } })));

    const firstTab = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sessionStore,
      now: () => clock,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list' }),
    });
    const url = `${BACK}/api/core/setting?facilityId=10`;
    const headers = { Authorization: 'HSP tok-a' };

    // 3 simultáneas en arranque -> 1 consulta de red.
    const boot = await Promise.all([
      firstTab.fetch(url, { headers }),
      firstTab.fetch(url, { headers }),
      firstTab.fetch(url, { headers }),
    ]);
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(await boot[0].json()).toEqual({ facility: 10, flags: { ok: true } });
    // Permitir que el clon asíncrono termine de poblar memoria y sessionStorage.
    await new Promise(resolve => setTimeout(resolve, 0));

    // Nueva consulta en la misma sesión -> hit de memoria.
    const hit1 = await firstTab.fetch(url, { headers });
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(await hit1.json()).toEqual({ facility: 10, flags: { ok: true } });
    expect(firstTab.stats().staticHits).toBe(1);

    // Simula F5 (nueva instancia compartiendo el mismo sessionStorage de la pestaña).
    clock += 60_000;
    const reloadedTab = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sessionStore,
      now: () => clock,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list' }),
    });
    const hitReload = await reloadedTab.fetch(url, { headers });
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(await hitReload.json()).toEqual({ facility: 10, flags: { ok: true } });
    expect(reloadedTab.stats().staticHits).toBe(1);

    // Al vencer los 10 min, vuelve al servidor.
    clock += optimizerApi.STATIC_TTL_MS + 1;
    await reloadedTab.fetch(url, { headers });
    expect(nativeFetch).toHaveBeenCalledTimes(2);
  });

  it('micro-cachea /api/auth/session 4 s solo en memoria, respeta cache: no-store y nunca persiste credenciales', async () => {
    let clock = 50_000;
    const sessionStore = createMemoryStorage();
    const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse({
      ok: true,
      session: { token: 'secret-token', facilityId: 10 },
    })));
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sessionStore,
      now: () => clock,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list' }),
    });

    const first = await opt.fetch('/api/auth/session');
    expect(await first.json()).toMatchObject({ ok: true });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sessionStore.keys()).toEqual([]);

    // Dentro de 4 s -> hit en memoria.
    clock += 2_000;
    const cached = await opt.fetch('/api/auth/session');
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(await cached.json()).toMatchObject({ ok: true });
    expect(opt.stats().sessionHits).toBe(1);

    // Lectura autoritativa con cache: 'no-store' (inject-fichamedico.js) SIEMPRE va al servidor.
    await opt.fetch('/api/auth/session', { cache: 'no-store' });
    expect(nativeFetch).toHaveBeenCalledTimes(2);
    expect(opt.stats().bypassed).toBe(1);

    // Pasados 4 s -> vuelve al servidor.
    clock += optimizerApi.SESSION_TTL_MS;
    await opt.fetch('/api/auth/session');
    expect(nativeFetch).toHaveBeenCalledTimes(3);

    // Respuesta vacía o expirada jamás queda cacheada.
    nativeFetch.mockResolvedValueOnce(jsonResponse({}));
    clock += optimizerApi.SESSION_TTL_MS + 1;
    await opt.fetch('/api/auth/session');
    await new Promise(resolve => setTimeout(resolve, 0));
    await opt.fetch('/api/auth/session');
    expect(nativeFetch).toHaveBeenCalledTimes(5);
  });

  it('invalida toda la caché ante cambio de token, 401/403, ruta /auth y escrituras, y obedece «Eloísa original»', async () => {
    let pathname = '/dashboard/encounter-list';
    const localStore = createMemoryStorage();
    const sessionStore = createMemoryStorage();
    const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
    const writeSpy = vi.fn();

    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      localStorageRef: localStore,
      sessionStorageRef: sessionStore,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    opt.onWrite(writeSpy);

    const settingUrl = `${BACK}/api/core/setting?facilityId=10`;
    await opt.fetch(settingUrl, { headers: { Authorization: 'HSP tok-user-1' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sessionStore.keys().length).toBe(1);

    // Cambio de profesional en el mismo equipo -> limpia memoria y sessionStorage.
    await opt.fetch(settingUrl, { headers: { Authorization: 'HSP tok-user-2' } });
    expect(nativeFetch).toHaveBeenCalledTimes(2);
    await new Promise(resolve => setTimeout(resolve, 0));

    // Un 401 limpia inmediatamente todo.
    nativeFetch.mockResolvedValueOnce(jsonResponse({ error: 'unauthorized' }, { status: 401 }));
    await opt.fetch(`${BACK}/api/encounter/list/filter`, { headers: { Authorization: 'HSP tok-user-2' } });
    expect(opt.stats().staticEntries).toBe(0);
    expect(sessionStore.keys().length).toBe(0);

    // Re-puebla y verifica limpieza al entrar a /auth.
    await opt.fetch(settingUrl, { headers: { Authorization: 'HSP tok-user-2' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sessionStore.keys().length).toBe(1);
    pathname = '/auth';
    await opt.fetch(settingUrl, { headers: { Authorization: 'HSP tok-user-2' } });
    expect(sessionStore.keys().length).toBe(0);

    // Escritura notifica a listeners y en /api/core/* limpia estáticos.
    pathname = '/dashboard/encounter-list';
    await opt.fetch(`${BACK}/api/encounter/555/save`, {
      method: 'POST',
      headers: { Authorization: 'HSP tok-user-2' },
    });
    expect(writeSpy).toHaveBeenCalledTimes(1);

    // Interruptor «Eloísa original» desactiva el optimizador al instante.
    await opt.fetch(settingUrl, { headers: { Authorization: 'HSP tok-user-2' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    const beforeDisable = nativeFetch.mock.calls.length;
    localStore.setItem('hhr-eloisa-original', '1');
    expect(opt.stats().enabled).toBe(false);
    await opt.fetch(settingUrl, { headers: { Authorization: 'HSP tok-user-2' } });
    expect(nativeFetch).toHaveBeenCalledTimes(beforeDisable + 1);
  });

  it('evita carreras de repoblación si clear() ocurre mientras se lee el clon de respuesta', async () => {
    const bodyGate = deferred();
    const slowRes = {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      clone: () => ({ text: () => bodyGate.promise }),
      json: () => Promise.resolve({ setting: 1 }),
    };
    const nativeFetch = vi.fn(() => Promise.resolve(slowRes));
    const sessionStore = createMemoryStorage();
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sessionStore,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list' }),
    });

    await opt.fetch(`${BACK}/api/core/setting?facilityId=10`, { headers: { Authorization: 'HSP tok-1' } });
    // Limpieza antes de que termine cloned.text()
    opt.clear();
    bodyGate.resolve(JSON.stringify({ setting: 1 }));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(opt.stats().staticEntries).toBe(0);
    expect(sessionStore.keys().length).toBe(0);
  });

  it('cachea evolutionaryfileblob/getTotalUsed solo en memoria 2 min y lo invalida ante cualquier escritura', async () => {
    let clock = 100_000;
    const sessionStore = createMemoryStorage();
    const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse({ totalUsed: 42 })));
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sessionStore,
      now: () => clock,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });
    const url = `${BACK}/api/evolutionaryfileblob/getTotalUsed`;
    const headers = { Authorization: 'HSP tok-1' };

    expect(optimizerApi.classifyRequest(url).kind).toBe('quota');
    await opt.fetch(url, { headers });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sessionStore.keys()).toEqual([]);

    // Segunda ficha dentro de 2 min -> hit en memoria (evita 1,6-2,7 s).
    clock += 60_000;
    const cached = await opt.fetch(url, { headers });
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(await cached.json()).toEqual({ totalUsed: 42 });

    // Cualquier escritura invalida inmediatamente la cuota.
    await opt.fetch(`${BACK}/api/evolutionaryfileblob/upload`, { method: 'POST', headers });
    await opt.fetch(url, { headers });
    expect(nativeFetch).toHaveBeenCalledTimes(3);
  });

  it('inyecta preconnect/dns-prefetch al backend una sola vez, fusiona defaults de /api/auth/session y siembra warm-up en recarga (DEC-083)', async () => {
    document.head.querySelectorAll('link[data-hhr-preconnect="back"]').forEach(el => el.remove());
    expect(optimizerApi.ensureBackendPreconnect(document)).toBe(true);
    expect(optimizerApi.ensureBackendPreconnect(document)).toBe(false);
    const links = [...document.head.querySelectorAll('link[data-hhr-preconnect="back"]')];
    expect(links.map(l => l.rel)).toEqual(['preconnect', 'dns-prefetch']);
    expect(links[0].href).toBe(`${BACK}/`);
    expect(links[0].crossOrigin).toBe('anonymous');

    const gate = deferred();
    const calls = [];
    const nativeFetch = vi.fn(url => {
      calls.push(String(url));
      if (String(url).includes('/api/auth/session')) return gate.promise;
      return Promise.resolve(jsonResponse({ warmed: true, url: String(url) }));
    });
    const events = [];
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });
    opt.onRequestEvent(ev => events.push(ev));

    // Pasivo de inject-fichamedico (Accept + same-origin) y NextAuth (defaults) se fusionan en 1 solo RTT.
    const p1 = opt.fetch('/api/auth/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const p2 = opt.fetch('/api/auth/session');
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(opt.stats().coalesced).toBe(1);

    gate.resolve(jsonResponse({
      ok: true,
      session: {
        token: 'HSP tok-reload-1',
        facilityId: 10,
        healthCarePractitionerId: 20,
        healthCarePractitionerRoleId: 2,
        fullName: 'Profesional Sintético',
        user: '11111111-1',
      },
    }));
    await Promise.all([p1, p2]);
    await new Promise(resolve => setTimeout(resolve, 0));

    // Emite solo IDs numéricos y alcance hasheado, nunca el token ni nombre/RUN.
    const sessionEv = events.find(e => e.phase === 'session');
    expect(sessionEv).toMatchObject({ phase: 'session', facId: '10', hcpId: '20', roleId: '2' });
    expect(JSON.stringify(sessionEv)).not.toContain('tok-reload-1');
    expect(JSON.stringify(sessionEv)).not.toContain('Profesional');
    expect(opt.authScope()).toMatch(/^s[0-9a-z]+$/);

    // Ya puede precalentar backend ANTES de la primera consulta de Eloísa y empatar con Accept omitido.
    const warmUrl = `${BACK}/api/encounter/dischargeStatus/555`;
    expect(opt.warm(warmUrl, { tag: '555' })).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    const beforeHit = nativeFetch.mock.calls.length;
    const hitRes = await opt.fetch(warmUrl, { headers: { Authorization: 'HSP tok-reload-1' } });
    expect(nativeFetch).toHaveBeenCalledTimes(beforeHit);
    expect(await hitRes.json()).toMatchObject({ warmed: true, url: warmUrl });
    expect(opt.stats().warmedHits).toBe(1);
  });

  it('aisla el caché estático en sessionStorage por alcance de sesión y protege lastBackRequest frente a lecturas bypass/omit', async () => {
    const sharedStorage = createMemoryStorage();
    const nativeFetch = vi.fn(url => Promise.resolve(jsonResponse({ source: String(url) })));

    const optA = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sharedStorage,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });
    const claimsUrl = `${BACK}/api/login/claim/getAllInApp`;
    await optA.fetch(claimsUrl, { headers: { Authorization: 'HSP tok-prof-A', Accept: 'application/json' } });
    await new Promise(resolve => setTimeout(resolve, 0));

    // Nueva instancia con otro profesional no debe heredar claims desde sessionStorage.
    const optB = optimizerApi.createOptimizer({
      nativeFetch,
      sessionStorageRef: sharedStorage,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });
    const beforeB = nativeFetch.mock.calls.length;
    await optB.fetch(claimsUrl, { headers: { Authorization: 'HSP tok-prof-B', Accept: 'application/json' } });
    expect(nativeFetch.mock.calls.length).toBe(beforeB + 1);

    // Una lectura de censo (credentials:'omit') o descarga PDF no contamina la plantilla de warm-up.
    await optB.fetch(`${BACK}/api/encounter/patientHeaderData/555/false`, {
      headers: { Authorization: 'HSP tok-prof-B', Accept: 'application/json' },
    });
    await optB.fetch(`${BACK}/api/encounter/patientHeaderData/999/false`, {
      headers: { Authorization: 'HSP tok-prof-B', Accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
    });
    const warmUrl = `${BACK}/api/encounter/dischargeStatus/555`;
    expect(optB.warm(warmUrl, { tag: '555' })).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    const beforeHit = nativeFetch.mock.calls.length;
    await optB.fetch(warmUrl, { headers: { Authorization: 'HSP tok-prof-B', Accept: 'application/json' } });
    expect(nativeFetch.mock.calls.length).toBe(beforeHit);
    expect(optB.stats().warmedHits).toBe(1);
  });

  it('nunca cachea ni siembra warm-up con una sesión vencida en /api/auth/session (DEC-083)', async () => {
    const nowMs = Date.parse('2026-12-04T12:00:00Z');
    const nativeFetch = vi.fn(() => Promise.resolve(jsonResponse({
      ok: true,
      session: {
        token: 'HSP tok-expired',
        facilityId: 10,
        expirationDate: '2026-12-04T11:00:00Z',
      },
    })));
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      now: () => nowMs,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/555' }),
    });
    await opt.fetch('/api/auth/session');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(opt.warm(`${BACK}/api/encounter/dischargeStatus/555`, { tag: '555' })).toBe(false);
    await opt.fetch('/api/auth/session');
    expect(nativeFetch).toHaveBeenCalledTimes(2);
  });
});

it.each([true, false])('preserva el 401 de exámenes sin reintento ni resultado vacío (ON=%s)', async enabled => {
  const storage = createMemoryStorage();
  if (!enabled) storage.setItem('hhr-eloisa-original', '1');
  const nativeFetch = vi.fn()
    .mockResolvedValueOnce(jsonResponse({error:'unauthorized'}, {status:401}))
    .mockResolvedValueOnce(jsonResponse({items:['synthetic']}));
  const opt = optimizerApi.createOptimizer({
    nativeFetch, localStorageRef:storage, sessionStorageRef:createMemoryStorage(),
    getLocation:() => ({origin:FRONT, pathname:'/dashboard/encounter-list/101'}),
  });
  const read = () => opt.fetch(BACK + '/api/synthetic/exams/101', {headers:{Authorization:'HSP synthetic'}});
  expect(opt.stats().enabled).toBe(enabled);
  const denied = await read();
  expect(denied.status).toBe(401);
  expect(await denied.json()).toEqual({error:'unauthorized'});
  expect(opt.stats().inFlight).toBe(0);
  expect(nativeFetch).toHaveBeenCalledTimes(1);
  const requested = await read();
  expect(nativeFetch).toHaveBeenCalledTimes(2);
  expect(await requested.json()).toEqual({items:['synthetic']});
});

describe('serialización sync -> entrySummary y guarda anti-vacío en warm-up (DEC-188)', () => {
  it('serializa entrySummary detrás de un sync real activo sin estacionar especulativamente antes de sync (DEC-188, DEC-218)', async () => {
    const syncGate = deferred();
    const order = [];
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      order.push(s.includes('/sync/') ? 'sync:start' : 'meds:start');
      if (s.includes('/sync/')) return syncGate.promise;
      return Promise.resolve(jsonResponse([{ id: 77, drug: 'Paracetamol' }]));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/202' }),
    });
    const headers = { Authorization: 'HSP tok-sync-1', Accept: 'application/json' };

    // Cuando Eloísa realmente inicia sync/202, la compuerta pasiva retiene entrySummary concurrentes hasta que sync termine.
    const syncPromise = opt.fetch(`${BACK}/api/encounter/sync/202`, { headers });
    const medsPromise = opt.fetch(`${BACK}/api/encounter/entrySummary/medicationRequestEntry/202/false/1/25`, { headers });
    await Promise.resolve();
    expect(order).toEqual(['sync:start']);

    syncGate.resolve(jsonResponse({ synced: true }));
    await syncPromise;
    const medsRes = await medsPromise;
    expect(order).toEqual(['sync:start', 'meds:start']);
    expect(await medsRes.json()).toEqual([{ id: 77, drug: 'Paracetamol' }]);
  });

  it('rechaza warm() especulativo para /api/encounter/entrySummary/* y descarta vacíos de carePlan* (DEC-188, DEC-218)', async () => {
    let cpCall = 0;
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      if (s.includes('/patientHeaderData/')) return Promise.resolve(jsonResponse({ patID: 1 }));
      if (s.includes('/carePlanMedication/')) {
        cpCall += 1;
        return Promise.resolve(jsonResponse(cpCall === 1 ? [] : [{ id: 88, drug: 'Ceftriaxona' }]));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/303' }),
    });
    const headers = { Authorization: 'HSP tok-empty-1', Accept: 'application/json' };
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/303/false`, { headers });

    // entrySummary/* nunca se precalienta ni almacena en warmBuffer: React siempre lee directo.
    const medUrl = `${BACK}/api/encounter/entrySummary/medicationRequestEntry/303/false/1/25`;
    expect(opt.warm(medUrl, { tag: '303' })).toBe(false);

    // En carePlan*, un warm vacío ([]) nunca se sirve a React.
    const cpUrl = `${BACK}/api/carePlanMedication/303?limit=14`;
    expect(opt.warm(cpUrl, { tag: '303' })).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(cpCall).toBe(1);
    const liveRes = await opt.fetch(cpUrl, { headers });
    expect(cpCall).toBe(2);
    expect(await liveRes.json()).toEqual([{ id: 88, drug: 'Ceftriaxona' }]);
    expect(opt.stats().warmedHits).toBe(0);
  });

  it('extiende sync-gate pasivo a carePlan/validateTreatment, bloquea warm durante sync real e invalida mutaciones al salir (DEC-190, DEC-218)', async () => {
    const syncGate = deferred();
    const order = [];
    let pathname = '/dashboard/encounter-list/404';
    const nativeFetch = vi.fn((url, init) => {
      const s = String(url);
      if (init?.method === 'POST') return Promise.resolve(jsonResponse({ ok: true }));
      order.push(s.includes('/sync/') ? 'sync' : s.includes('/carePlanMedication/') ? 'carePlan' : 'other');
      if (s.includes('/sync/')) return syncGate.promise;
      return Promise.resolve(jsonResponse(s.includes('/carePlanMedication/') ? { medications: [] } : [{ id: 1 }]));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    const headers = { Authorization: 'HSP tok-sync-2', Accept: 'application/json' };
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/404/false`, { headers });
    order.length = 0;

    // 1. Mientras sync/404 real está en vuelo, warm() post-sync se bloquea y GET de carePlan espera a sync/404.
    const syncPromise = opt.fetch(`${BACK}/api/encounter/sync/404`, { headers });
    expect(opt.warm(`${BACK}/api/carePlanMedication/404?limit=10`, { tag: '404' })).toBe(false);
    const cpPromise = opt.fetch(`${BACK}/api/carePlanMedication/404?limit=10`, { headers });
    await Promise.resolve();
    expect(order).toEqual(['sync']);
    syncGate.resolve(jsonResponse({ ok: true }));
    await Promise.all([syncPromise, cpPromise]);
    expect(order).toEqual(['sync', 'carePlan']);

    // 2. Mutación cuya respuesta llega tras volver rápido al listado igualmente invalida warmBuffer.
    const postGate = deferred();
    nativeFetch.mockImplementationOnce(() => postGate.promise);
    const writePromise = opt.fetch(`${BACK}/api/encounter/save`, { method: 'POST', headers });
    expect(opt.warm(`${BACK}/api/encounter/dischargeStatus/404`, { tag: '404' })).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(opt.stats().warmEntries).toBeGreaterThan(0);
    pathname = '/dashboard/encounter-list';
    postGate.resolve(jsonResponse({ ok: true }));
    await writePromise;
    expect(opt.stats().warmEntries).toBe(0);
  });

  it('valida respuestas warm promovidas en vuelo y reintenta en vivo ante vacíos, 204, 500 o error especulativo (DEC-202, DEC-218)', async () => {
    const authHeaders = { Authorization: 'HSP tok-dec202-warm', Accept: 'application/json' };
    const cpMedUrl = `${BACK}/api/carePlanMedication/501?limit=14`;
    const cpFreeUrl = `${BACK}/api/carePlanFreeIndication/501?limit=14`;

    // 1. Warm en vuelo devuelve {"data":[],"total":0} mientras React ya espera: debe caer a lectura autoritativa.
    const emptyGate = deferred();
    let medCalls = 0;
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      if (s.includes('/patientHeaderData/')) return Promise.resolve(jsonResponse({ patID: 1 }));
      if (s === cpMedUrl) {
        medCalls += 1;
        return medCalls === 1 ? emptyGate.promise : Promise.resolve(jsonResponse([{ id: 10, drug: 'Omeprazol' }]));
      }
      if (s === cpFreeUrl) {
        return Promise.resolve(jsonResponse([{ id: 20, text: 'Régimen liviano' }]));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/501' }),
    });
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/501/false`, { headers: authHeaders });

    expect(opt.warm(cpMedUrl, { tag: '501' })).toBe(true);
    const medPromise = opt.fetch(cpMedUrl, { headers: authHeaders });
    emptyGate.resolve(jsonResponse({ data: [], total: 0 }));
    const medRes = await medPromise;
    expect(medCalls).toBe(2);
    expect(await medRes.json()).toEqual([{ id: 10, drug: 'Omeprazol' }]);
    expect(opt.stats().warmedHits).toBe(0);

    // 2. Casos adicionales de warm en vuelo degradado: [ ], JSON malformado, 204, 403, 500 y rechazo especulativo.
    const badPayloads = [
      () => new Response('[ ]', { status: 200, headers: { 'content-type': 'application/json' } }),
      () => new Response('{"isSuccess":true,"medications":[],"totalCount":0}', { status: 200, headers: { 'content-type': 'application/json' } }),
      () => new Response('{truncado', { status: 200, headers: { 'content-type': 'application/json' } }),
      () => new Response(null, { status: 204 }),
      () => new Response('forbidden', { status: 403 }),
      () => new Response('error', { status: 500 }),
      () => Promise.reject(new DOMException('Abortado', 'AbortError')),
    ];
    for (const makeBad of badPayloads) {
      const gate = deferred();
      let calls = 0;
      nativeFetch.mockImplementation(url => {
        if (String(url) === cpFreeUrl) {
          calls += 1;
          return calls === 1 ? gate.promise : Promise.resolve(jsonResponse([{ id: 21, text: 'Control signos' }]));
        }
        return Promise.resolve(jsonResponse({ ok: true }));
      });
      expect(opt.warm(cpFreeUrl, { tag: '501' })).toBe(true);
      const reader = opt.fetch(cpFreeUrl, { headers: authHeaders });
      const bad = makeBad();
      if (typeof bad?.then === 'function') bad.catch(err => gate.reject(err));
      else gate.resolve(bad);
      const okRes = await reader;
      expect(calls).toBe(2);
      expect(await okRes.json()).toEqual([{ id: 21, text: 'Control signos' }]);
    }
  });

  it('cede prioridad a GET reales esperando sync, separa pre-sync de post-sync y no aborta transición válida A -> B (DEC-202)', async () => {
    const authHeaders = { Authorization: 'HSP tok-dec202-sync', Accept: 'application/json' };
    let pathname = '/dashboard/encounter-list/100';
    const syncGate = deferred();
    const preSyncMedGate = deferred();
    const headerBody = deferred();
    let medCalls = 0;
    const medUrl = `${BACK}/api/encounter/entrySummary/medicationRequestEntry/200/2/20`;
    const headerUrl = `${BACK}/api/encounter/patientHeaderData/200/false`;
    const nativeFetch = vi.fn(url => {
      const s = String(url);
      if (s.includes('/sync/200')) return syncGate.promise;
      if (s === medUrl) {
        medCalls += 1;
        if (medCalls === 1) return preSyncMedGate.promise;
        return Promise.resolve(jsonResponse([{ id: 99, drug: 'Amoxicilina' }]));
      }
      if (s === headerUrl) {
        return Promise.resolve(Object.assign(jsonResponse({ ok: true }), { text: () => headerBody.promise }));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname }),
    });
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/100/false`, { headers: authHeaders });

    // 1. Streaming warm de B (200) reclamado mientras pathname aún está en A (100) NO debe abortarse al confirmar B (200).
    expect(opt.warm(headerUrl, { tag: '200' })).toBe(true);
    await Promise.resolve();
    const headerRead = opt.fetch(headerUrl, { headers: authHeaders });
    pathname = '/dashboard/encounter-list/200';
    headerBody.resolve(JSON.stringify({ bedShortName: 'H2C1' }));
    expect(await (await headerRead).json()).toEqual({ bedShortName: 'H2C1' });

    // 2. GET pre-sync en vuelo se desacopla al iniciar sync/200; el GET post-sync espera y bloquea warm duplicado.
    const stalePreSync = opt.fetch(medUrl, { headers: authHeaders });
    expect(medCalls).toBe(1);
    const syncReq = opt.fetch(`${BACK}/api/encounter/sync/200`, { headers: authHeaders });
    const postSyncRead = opt.fetch(medUrl, { headers: authHeaders });
    expect(opt.warm(medUrl, { tag: '200' })).toBe(false);
    // Mientras postSyncRead espera al liberar sync, un warm disparado justo en el tick de sync ok también se bloquea.
    let warmDuringSyncOk = null;
    opt.onRequestEvent(ev => {
      if (ev.phase === 'ok' && ev.kind === 'bypass' && ev.url?.pathname?.includes('/sync/200')) {
        warmDuringSyncOk = opt.warm(medUrl, { tag: '200' });
      }
    });
    syncGate.resolve(jsonResponse({ synced: true }));
    await syncReq;
    expect(warmDuringSyncOk).toBe(false);
    const freshRes = await postSyncRead;
    expect(medCalls).toBe(2);
    expect(await freshRes.json()).toEqual([{ id: 99, drug: 'Amoxicilina' }]);
    preSyncMedGate.resolve(jsonResponse([]));
    expect(await (await stalePreSync).json()).toEqual([]);

    // 3. Si el clínico navega A -> B -> C mientras una lectura de B espera sync/B, se aborta limpiamente al despertar.
    const syncGateC = deferred();
    nativeFetch.mockImplementation(url => String(url).includes('/sync/205') ? syncGateC.promise : Promise.resolve(jsonResponse([{ id: 1 }])));
    pathname = '/dashboard/encounter-list/205';
    const sync205 = opt.fetch(`${BACK}/api/encounter/sync/205`, { headers: authHeaders });
    const doomedRead = opt.fetch(`${BACK}/api/encounter/entrySummary/freeIndicationEntry/205/2/20`, { headers: authHeaders });
    pathname = '/dashboard/encounter-list/305';
    syncGateC.resolve(jsonResponse({ synced: true }));
    await sync205;
    await expect(doomedRead).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('acota con timeout el cuerpo de un warm promovido, rechaza entrega tras cambio de ruta y contabiliza warmEmptyDropped/warmFallbacks (DEC-203, DEC-218)', async () => {
    vi.useFakeTimers();
    try {
      let pathname = '/dashboard/encounter-list/501';
      const authHeaders = { Authorization: 'HSP tok-dec203-bound', Accept: 'application/json' };
      const cpMedUrl = `${BACK}/api/carePlanMedication/501?limit=14`;
      const cpFreeUrl = `${BACK}/api/carePlanFreeIndication/501?limit=14`;

      // 1. Warm promovido cuyo stream de cuerpo se cuelga cae al respaldo autoritativo tras WARM_TTL_MS y suma warmFallbacks.
      const stalledBody = deferred();
      let medCalls = 0;
      const nativeFetch = vi.fn(url => {
        const s = String(url);
        if (s.includes('/patientHeaderData/')) return Promise.resolve(jsonResponse({ patID: 1 }));
        if (s === cpMedUrl) {
          medCalls += 1;
          if (medCalls === 1) {
            return Promise.resolve(Object.assign(jsonResponse({ ok: true }), { text: () => stalledBody.promise }));
          }
          return Promise.resolve(jsonResponse([{ id: 33, drug: 'Losartán' }]));
        }
        return Promise.resolve(jsonResponse({ data: [], total: 0 }));
      });
      const opt = optimizerApi.createOptimizer({
        nativeFetch,
        now: () => Date.now(),
        getLocation: () => ({ origin: FRONT, pathname }),
      });
      await opt.fetch(`${BACK}/api/encounter/patientHeaderData/501/false`, { headers: authHeaders });

      expect(opt.warm(cpMedUrl, { tag: '501' })).toBe(true);
      const medPromise = opt.fetch(cpMedUrl, { headers: authHeaders });
      await vi.advanceTimersByTimeAsync(optimizerApi.WARM_TTL_MS + 10);
      expect(await (await medPromise).json()).toEqual([{ id: 33, drug: 'Losartán' }]);
      expect(medCalls).toBe(2);
      expect(opt.stats()).toMatchObject({ warmFallbacks: 1, warmedHits: 0 });

      // 2. Warm en segundo plano vacío incrementa warmEmptyDropped sin ensuciar warmBuffer.
      expect(opt.warm(cpFreeUrl, { tag: '501' })).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(opt.stats()).toMatchObject({ warmEmptyDropped: 1, warmEntries: 0 });

      // 3. Si la ruta cambia 501 -> 502 mientras se lee el cuerpo de un warm promovido, rechaza con AbortError sin reintentar 501.
      const slowBody = deferred();
      const beforeRouteCalls = nativeFetch.mock.calls.length;
      nativeFetch.mockResolvedValueOnce(Object.assign(jsonResponse({ ok: true }), { text: () => slowBody.promise }));
      expect(opt.warm(cpFreeUrl, { tag: '501' })).toBe(true);
      const abandoned = opt.fetch(cpFreeUrl, { headers: authHeaders });
      await vi.advanceTimersByTimeAsync(0);
      pathname = '/dashboard/encounter-list/502';
      slowBody.resolve(JSON.stringify([{ id: 44, text: 'Obsoleto' }]));
      await expect(abandoned).rejects.toMatchObject({ name: 'AbortError' });
      expect(nativeFetch).toHaveBeenCalledTimes(beforeRouteCalls + 1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('aisla 403 RBAC de 401, no aborta lecturas reales en vuelo, limpia headers GET y omite POST no-API (DEC-218)', async () => {
    const authHeaders = { Authorization: 'HSP tok-dec218-403', Accept: 'application/json' };
    const medsGate = deferred();
    const forbiddenGate = deferred();
    const seenHeaders = [];
    const medUrl = `${BACK}/api/encounter/entrySummary/medicationRequestEntry/601/false/2/20`;
    const restrictedUrl = `${BACK}/api/encounter/entrySummary/procedureOrderEntry/601/2/20`;
    const headerUrl = `${BACK}/api/encounter/patientHeaderData/601/false`;
    const nativeFetch = vi.fn((url, init) => {
      const s = String(url);
      if (init?.headers) seenHeaders.push({ url: s, headers: init.headers });
      if (s === medUrl) return medsGate.promise;
      if (s === restrictedUrl) return forbiddenGate.promise;
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list-nurse/601' }),
    });

    // 1. Un GET con Content-Type (como NoveltyLink) NO contamina lastBackRequest.headers para warm().
    await opt.fetch(`${BACK}/api/encounter/600/getPatientEncounterHistoryReportServer/false/0/0/-14`, {
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
    });
    expect(opt.warm(headerUrl, { tag: '601', speculative: true })).toBe(true);
    const warmCall = seenHeaders.find(item => item.url === headerUrl);
    expect(Object.keys(warmCall.headers).map(k => k.toLowerCase())).not.toContain('content-type');

    // 2. Un POST no-API de Next.js App Router es passthrough y NO invalida lecturas ni warmBuffer.
    expect(optimizerApi.classifyRequest(`${FRONT}/dashboard/encounter-list-nurse/601`, { method: 'POST' }).kind).toBe('passthrough');
    expect(optimizerApi.classifyRequest(`${BACK}/api/encounter/601/save`, { method: 'POST' }).kind).toBe('mutation');

    // 3. Un 403 RBAC en una tarjeta JAMÁS incrementa sessionEpoch ni aborta medicationRequestEntry en vuelo.
    const medsPromise = opt.fetch(medUrl, { headers: authHeaders });
    const restrictedPromise = opt.fetch(restrictedUrl, { headers: authHeaders });
    forbiddenGate.resolve(new Response('Forbidden', { status: 403 }));
    expect((await restrictedPromise).status).toBe(403);
    medsGate.resolve(jsonResponse([{ id: 501, drug: 'Vancomicina' }]));
    expect(await (await medsPromise).json()).toEqual([{ id: 501, drug: 'Vancomicina' }]);

    // 4. Promover un warm especulativo limpia entry.speculative: otro hover jamás aborta al lector real.
    const slowHeader = deferred();
    nativeFetch.mockReturnValueOnce(slowHeader.promise);
    expect(opt.warm(`${BACK}/api/encounter/dischargeStatus/601`, { tag: '601', speculative: true })).toBe(true);
    const realReader = opt.fetch(`${BACK}/api/encounter/dischargeStatus/601`, { headers: authHeaders });
    opt.clearWarm('602', { speculativeOnly: true });
    slowHeader.resolve(jsonResponse({ discharged: false }));
    expect(await (await realReader).json()).toEqual({ discharged: false });
  });

  it('aborta un cuerpo promovido si ocurre una escritura concurrente (mutationEpoch) y no aborta el reintento activo de React (DEC-219)', async () => {
    const authHeaders = { Authorization: 'HSP tok-dec219', Accept: 'application/json' };
    const headerGate = deferred();
    const bodyGate = deferred();
    const cpUrl = `${BACK}/api/carePlanMedication/701?limit=14`;
    let cpCalls = 0;
    const nativeFetch = vi.fn((url, init) => {
      const s = String(url);
      if (init?.method === 'POST') return Promise.resolve(jsonResponse({ saved: true }));
      if (s === cpUrl) {
        cpCalls += 1;
        if (cpCalls === 1) return headerGate.promise;
        return Promise.resolve(jsonResponse([{ id: 902, drug: 'PostEscritura' }]));
      }
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    const opt = optimizerApi.createOptimizer({
      nativeFetch,
      getLocation: () => ({ origin: FRONT, pathname: '/dashboard/encounter-list/701' }),
    });
    await opt.fetch(`${BACK}/api/encounter/patientHeaderData/701/false`, { headers: authHeaders });

    // 1. Warm promovido ya entregó cabeceras (salió de inFlight) y está leyendo su cuerpo cuando llega un POST.
    expect(opt.warm(cpUrl, { tag: '701' })).toBe(true);
    const reader = opt.fetch(cpUrl, { headers: authHeaders });
    headerGate.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
      text: () => bodyGate.promise,
    });
    await Promise.resolve();
    await Promise.resolve();

    // Escritura concurrente incrementa mutationEpoch, aborta el cuerpo viejo y fuerza lectura viva post-escritura.
    await opt.fetch(`${BACK}/api/encounter/701/save`, { method: 'POST', headers: authHeaders });
    bodyGate.resolve(JSON.stringify([{ id: 901, drug: 'ViejoPreEscritura' }]));
    const freshRes = await reader;
    expect(await freshRes.json()).toEqual([{ id: 902, drug: 'PostEscritura' }]);
    expect(cpCalls).toBe(2);
    expect(opt.stats().warmFallbacks).toBeGreaterThanOrEqual(1);
  });
});
