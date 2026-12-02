import { describe, expect, it } from 'vitest';
import manifest from '../../../extension/manifest.json';
import { loadWorker } from '../support/workerHarness.js';

const API_ORIGIN = 'https://fichamedicoback.rayensalud.cl';
const VERIFIED_SESSION = Object.freeze({
  token: 'Bearer chaos-token-v1',
  apiOrigin: API_ORIGIN,
  facId: '112107',
  practitionerId: '7941',
  practitionerRoleId: '2',
  role: 'Médico',
  identityVerified: true,
  listUrl: `${API_ORIGIN}/api/encounter/list/filter?facilityId=112107&encounterEventTypeId=1`,
});

const jsonResponse = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  arrayBuffer: async () => new ArrayBuffer(0),
});

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const createMemoryStorage = (seed: Record<string, unknown> = {}) => {
  const store = new Map<string, unknown>(Object.entries(seed));
  return {
    store,
    get: async (key?: string | string[] | null) => {
      if (key == null) return Object.fromEntries(store.entries());
      if (Array.isArray(key)) {
        return Object.fromEntries(key.filter(k => store.has(k)).map(k => [k, store.get(k)]));
      }
      return store.has(key) ? { [key]: store.get(key) } : {};
    },
    set: async (entries: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(entries)) store.set(k, v);
    },
    remove: async (key: string | string[]) => {
      for (const k of Array.isArray(key) ? key : [key]) store.delete(k);
    },
  };
};

describe('Resiliencia y caos controlado MV3 / red hospitalaria', () => {
  it('recupera fallos transitorios 503/429 a mitad del censo con reintento acotado y nunca marca como completo un fallo persistente', async () => {
    const { context } = loadWorker();
    const calls = new Map<string, number>();
    const hit = (url: string) => {
      const next = (calls.get(url) || 0) + 1;
      calls.set(url, next);
      return next;
    };

    const encounterRows = [
      { id: 101, patientName: 'Paciente Sintético A', bedName: 'H1C1' },
      { id: 102, patientName: 'Paciente Sintético B', bedName: 'H1C2' },
      { id: 103, patientName: 'Paciente Sintético C', bedName: 'H2C1' },
    ];

    const buildFetcher = (persistentFailureOn102: boolean) => async (url: string) => {
      const attempt = hit(url);
      if (url.includes('/api/encounter/list/filter') && url.includes('filterType=3')) {
        return jsonResponse(encounterRows);
      }
      if (url.includes('/api/encounter/list/filter') && url.includes('filterType=2')) {
        return jsonResponse([]);
      }
      if (url.includes('/api/core/diagnosisClassify')) {
        return jsonResponse([{ id: 1, code: 'J18.9', description: 'Neumonía sintética' }]);
      }
      if (url.includes('/patientHeaderData/102/')) {
        if (persistentFailureOn102 || attempt === 1) return jsonResponse({ error: 'busy' }, 503);
      }
      if (url.includes('/diagnosisEntry/103/') && attempt === 1) {
        return jsonResponse({ error: 'rate limited' }, 429);
      }
      if (url.includes('/patientHeaderData/')) {
        const id = /patientHeaderData\/(\d+)/.exec(url)?.[1] || '0';
        return jsonResponse({
          encounterId: Number(id),
          fullName: `Paciente Sintético ${id}`,
          identificationNumber: `10000${id}-0`,
        });
      }
      if (url.includes('/diagnosisEntry/')) {
        return jsonResponse([{ description: 'Neumonía sintética', isPrincipal: true }]);
      }
      return jsonResponse([]);
    };

    // Escenario A: 503 en paciente 102 y 429 en paciente 103 en primer intento → se recuperan al reintentar.
    const recoverableRuntime = context.HhrFichaMedicoWorkerCensusRuntime.create({
      getFetchInfo: async () => ({ info: VERIFIED_SESSION }),
      fetchWithTimeout: buildFetcher(false),
    });
    const recovered = await recoverableRuntime.readFromWorker();
    expect(recovered.error).toBeUndefined();
    expect(recovered.snapshot?.isComplete).toBe(true);
    expect(recovered.snapshot?.clinicalCoverage).toMatchObject({
      total: 3,
      completed: 3,
      errors: 0,
      headerErrors: 0,
      diagnosisErrors: 0,
    });
    expect(calls.get(`${API_ORIGIN}/api/encounter/patientHeaderData/102/false`)).toBe(2);

    // Escenario B: 503 persistente en paciente 102 → censo queda isComplete: false y validate() lo rechaza.
    calls.clear();
    const failingRuntime = context.HhrFichaMedicoWorkerCensusRuntime.create({
      getFetchInfo: async () => ({ info: VERIFIED_SESSION }),
      fetchWithTimeout: buildFetcher(true),
    });
    const partial = await failingRuntime.readFromWorker();
    expect(partial.snapshot?.isComplete).toBe(false);
    expect(partial.snapshot?.clinicalCoverage).toMatchObject({
      total: 3,
      completed: 2,
      errors: 1,
      headerErrors: 1,
    });
    const validated = context.HhrCaptureReadRecovery.validate(partial, {
      ok: true,
      facilityId: 112107,
      capturedAt: new Date().toISOString(),
      rows: [],
    });
    expect(validated.error).toMatch(/censo parcial/i);
    expect(validated.error).toContain('1 de 3');
  });

  it('coalesce lecturas GET concurrentes bajo error 503/401, libera la entrada in-flight y aísla copias al recuperarse', async () => {
    const { context } = loadWorker();
    let fetchCount = 0;
    let phase: 'fail-503' | 'fail-401' | 'ok' = 'fail-503';

    const client = context.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: VERIFIED_SESSION }),
      fetchWithTimeout: async () => {
        fetchCount += 1;
        await delay(5);
        if (phase === 'fail-503') return jsonResponse({ error: 'unavailable' }, 503);
        if (phase === 'fail-401') return jsonResponse({ error: 'expired' }, 401);
        return jsonResponse({ items: [{ id: 1, label: 'original' }] }, 200);
      },
      defaultTimeoutMs: 2000,
      retryDelayMs: 0,
    });

    const opts = { info: VERIFIED_SESSION, path: '/api/encounter/validateTreatment/555' };

    // 4 llamadas concurrentes comparten una sola secuencia de fetch (1 intento + 1 reintento por 503 = 2 fetches).
    const firstWave = await Promise.allSettled([
      client.readJson(opts),
      client.readJson(opts),
      client.readJson(opts),
      client.readJson(opts),
    ]);
    expect(firstWave.every(r => r.status === 'rejected')).toBe(true);
    for (const outcome of firstWave) {
      if (outcome.status === 'rejected') {
        expect(context.HhrClinicalReadErrors.classify(outcome.reason)).toBe('source_unavailable');
      }
    }
    expect(fetchCount).toBe(2);

    // 401 no reintenta (solo +1 fetch) y clasifica como session_required, liberando también inFlightGets.
    phase = 'fail-401';
    const authWave = await Promise.allSettled([client.readJson(opts), client.readJson(opts)]);
    expect(authWave.every(r => r.status === 'rejected')).toBe(true);
    for (const outcome of authWave) {
      if (outcome.status === 'rejected') {
        expect(context.HhrClinicalReadErrors.classify(outcome.reason)).toBe('session_required');
      }
    }
    expect(fetchCount).toBe(3);

    // Tras recuperarse, 2 llamadas concurrentes comparten 1 fetch y reciben copias independientes.
    phase = 'ok';
    const [a, b] = await Promise.all([client.readJson(opts), client.readJson(opts)]);
    expect(fetchCount).toBe(4);
    a.data.items[0].label = 'mutated-by-caller-a';
    expect(b.data.items[0].label).toBe('original');
  });

  it('clasifica 401 a mitad de operación sin reintentos infinitos ni fallback indebido del worker', async () => {
    const { context } = loadWorker();
    let calls = 0;

    const client = context.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: VERIFIED_SESSION }),
      fetchWithTimeout: async (url: string) => {
        calls += 1;
        // Enfermería (eventType 2) responde OK, médico (eventType 1) expira con 401.
        if (url.includes('/encounterFormEntry/888/2/')) return jsonResponse([{ id: 'f1', formCodigo: 'INSTRUMENTO' }]);
        return jsonResponse({ message: 'JWT expired' }, 401);
      },
      defaultTimeoutMs: 2000,
      retryDelayMs: 0,
    });

    const formsResult = await client.fetchEvaluationForms('888', VERIFIED_SESSION);
    expect(formsResult.errorCode).toBe('session_required');
    expect(formsResult.error).toContain('HTTP 401');
    expect(formsResult.forms).toBeUndefined();
    expect(calls).toBe(2);

    // El fallback del worker NO debe ejecutarse ante 401, 403, sesión vencida ni censo parcial.
    expect(context.HhrFichaMedicoWorkerCensusRuntime.shouldFallback({ error: 'Detalle: 401 en /api/encounter/list' })).toBe(false);
    expect(context.HhrFichaMedicoWorkerCensusRuntime.shouldFallback({ error: 'Detalle: 403 en /api/encounter/list' })).toBe(false);
    expect(context.HhrFichaMedicoWorkerCensusRuntime.shouldFallback({ error: 'Detalle: sesión vencida' })).toBe(false);
    expect(context.HhrFichaMedicoWorkerCensusRuntime.shouldFallback({ error: 'Detalle: censo parcial' })).toBe(false);
    // Sí debe activarse ante 503 o timeout del relé MAIN.
    expect(context.HhrFichaMedicoWorkerCensusRuntime.shouldFallback({ error: 'Detalle: HTTP 503 en /api/encounter/list' })).toBe(true);
    expect(context.HhrFichaMedicoWorkerCensusRuntime.shouldFallback({ error: 'Timeout', timeoutStage: 'ficha_main_relay' })).toBe(true);

    let workerInvoked = false;
    const workerCensus = context.HhrFichaMedicoWorkerCensusRuntime.create({
      getFetchInfo: async () => {
        workerInvoked = true;
        return { info: VERIFIED_SESSION };
      },
      fetchWithTimeout: async () => jsonResponse([]),
    });
    const authFail = await workerCensus.readWithFallback(async () => ({
      error: 'No se pudo leer Rayen. Detalle: 401 en /api/encounter/list/filter',
    }));
    expect(workerInvoked).toBe(false);
    expect(authFail.error).toContain('401');
  });

  it('respeta el tope del semáforo de concurrencia y no filtra slots bajo timeouts, aborts y errores mixtos', async () => {
    const { context } = loadWorker();
    let active = 0;
    let peak = 0;
    const seenPerEndpoint = new Map<string, number>();

    const client = context.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: VERIFIED_SESSION }),
      fetchWithTimeout: async (url: string) => {
        active += 1;
        peak = Math.max(peak, active);
        const attempt = (seenPerEndpoint.get(url) || 0) + 1;
        seenPerEndpoint.set(url, attempt);
        try {
          await delay(8);
          if (url.includes('/ep-timeout')) {
            throw Object.assign(new Error('Tiempo de espera agotado'), { name: 'AbortError', code: 'source_timeout' });
          }
          if (url.includes('/ep-network')) {
            throw new TypeError('Failed to fetch');
          }
          if (url.includes('/ep-503-recover')) {
            return attempt === 1 ? jsonResponse({}, 503) : jsonResponse({ recovered: true }, 200);
          }
          if (url.includes('/ep-401')) {
            return jsonResponse({}, 401);
          }
          return jsonResponse({ ok: true, url }, 200);
        } finally {
          active -= 1;
        }
      },
      defaultTimeoutMs: 2000,
      retryDelayMs: 0,
      maxConcurrent: 3,
    });

    const paths = [
      '/api/ep-timeout-1',
      '/api/ep-network-1',
      '/api/ep-503-recover-1',
      '/api/ep-401-1',
      '/api/ep-ok-1',
      '/api/ep-timeout-2',
      '/api/ep-network-2',
      '/api/ep-503-recover-2',
      '/api/ep-ok-2',
      '/api/ep-401-2',
      '/api/ep-ok-3',
      '/api/ep-ok-4',
    ];

    const results = await Promise.allSettled(
      paths.map(path => client.readJson({ info: VERIFIED_SESSION, path, dedupe: false }))
    );

    expect(peak).toBeLessThanOrEqual(3);
    expect(active).toBe(0);
    // Los 4 ok + 2 recuperados tras 503 deben resolver con éxito; los 6 fallos reales deben rechazar clasificados.
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(6);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(6);

    // Verificar drenaje limpio: 3 nuevas lecturas corren inmediatamente y sin deadlock.
    const postChaos = await Promise.all([
      client.readJson({ info: VERIFIED_SESSION, path: '/api/ep-post-1', dedupe: false }),
      client.readJson({ info: VERIFIED_SESSION, path: '/api/ep-post-2', dedupe: false }),
      client.readJson({ info: VERIFIED_SESSION, path: '/api/ep-post-3', dedupe: false }),
    ]);
    expect(postChaos.every(r => r.status === 200 && r.data.ok === true)).toBe(true);
    expect(active).toBe(0);
  });

  it('desaloja el caché negativo del catálogo diagnóstico si falla y se recupera en la siguiente captura', async () => {
    const { context } = loadWorker();
    let catalogAttempts = 0;

    const runtime = context.HhrFichaMedicoWorkerCensusRuntime.create({
      getFetchInfo: async () => ({ info: VERIFIED_SESSION }),
      fetchWithTimeout: async (url: string) => {
        if (url.includes('/api/encounter/list/filter') && url.includes('filterType=3')) {
          return jsonResponse([{ id: 201, patientName: 'Paciente Catálogo', bedName: 'H3C1' }]);
        }
        if (url.includes('/api/encounter/list/filter') && url.includes('filterType=2')) return jsonResponse([]);
        if (url.includes('/api/core/diagnosisClassify')) {
          catalogAttempts += 1;
          if (catalogAttempts === 1) return jsonResponse({ error: 'db down' }, 503);
          return jsonResponse([{ id: 77, internalCode: 'K35.8', description: 'Apendicitis sintética' }]);
        }
        if (url.includes('/patientHeaderData/201/')) {
          return jsonResponse({ encounterId: 201, fullName: 'Paciente Catálogo', identificationNumber: '201-0' });
        }
        if (url.includes('/diagnosisEntry/201/')) {
          return jsonResponse([{ description: 'Apendicitis sintética', diagnosisClassifyId: 77, isPrincipal: true }]);
        }
        return jsonResponse([]);
      },
    });

    const first = await runtime.readFromWorker();
    expect(first.snapshot?.isComplete).toBe(true);
    expect(catalogAttempts).toBe(1);

    // La segunda captura debe volver a consultar el catálogo (no quedar pegada en la promesa rechazada).
    const second = await runtime.readFromWorker();
    expect(second.snapshot?.isComplete).toBe(true);
    expect(catalogAttempts).toBe(2);
    expect(second.snapshot?.encounters?.[0]?.diagnosisCode).toBe('K35.8');
  });

  it('protege la captura atómica ante reintento transitorio, cambio de cuenta en curso, cancelación y desfase temporal', async () => {
    const { context } = loadWorker();
    const fixedNow = new Date('2026-12-01T15:00:00.000Z');
    const healthy = {
      fichaMedico: { status: 'ready' },
      gestionCamas: { status: 'ready' },
    };
    const okSnapshot = {
      snapshot: {
        facilityId: 112107,
        capturedAt: '2026-12-01T14:59:55.000Z',
        isComplete: true,
        encounters: [],
      },
    };
    const okReport = {
      ok: true,
      facilityId: 112107,
      capturedAt: '2026-12-01T14:59:58.000Z',
      rows: [],
    };

    // 1. Reintento transitorio exitoso en Ficha Médico (captureRetries === 1).
    let fichaAttempts = 0;
    const retried = await context.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-12-01',
      dateEnd: '2026-12-02',
      now: () => fixedNow,
      retryDelayMs: 0,
      readHealth: async () => healthy,
      readFichaScope: async () => '112107:7941:2',
      readSnapshot: async () => {
        fichaAttempts += 1;
        return fichaAttempts === 1 ? { error: 'Detalle: HTTP 503 en /api/encounter/list' } : okSnapshot;
      },
      readReport: async () => okReport,
    });
    expect(retried.ok).toBe(true);
    expect(retried.bundle?.captureRetries).toBe(1);

    // 2. Cambio de cuenta/rol a mitad de captura falla cerrado.
    let scopeReads = 0;
    const scopeDrift = await context.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-12-01',
      dateEnd: '2026-12-02',
      now: () => fixedNow,
      retryDelayMs: 0,
      readHealth: async () => healthy,
      readFichaScope: async () => (++scopeReads === 1 ? '112107:7941:2' : '112107:9999:2'),
      readSnapshot: async () => okSnapshot,
      readReport: async () => okReport,
    });
    expect(scopeDrift.ok).toBeUndefined();
    expect(scopeDrift.error).toMatch(/acceso de Ficha Médico cambió/i);

    // 3. Cancelación a mitad de lectura devuelve { cancelled: true } sin emitir paquete.
    let cancelled = false;
    const aborted = await context.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-12-01',
      dateEnd: '2026-12-02',
      now: () => fixedNow,
      retryDelayMs: 0,
      isCancelled: () => cancelled,
      readHealth: async () => healthy,
      readFichaScope: async () => '112107:7941:2',
      readSnapshot: async () => {
        cancelled = true;
        return okSnapshot;
      },
      readReport: async () => okReport,
    });
    expect(aborted.cancelled).toBe(true);
    expect(aborted.bundle).toBeUndefined();

    // 4. Desfase temporal > MAX_SOURCE_SKEW_MS falla cerrado.
    const skewed = await context.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-12-01',
      dateEnd: '2026-12-02',
      now: () => fixedNow,
      retryDelayMs: 0,
      readHealth: async () => healthy,
      readFichaScope: async () => '112107:7941:2',
      readSnapshot: async () => ({
        snapshot: { ...okSnapshot.snapshot, capturedAt: '2026-12-01T14:50:00.000Z' },
      }),
      readReport: async () => okReport,
    });
    expect(skewed.ok).toBeUndefined();
    expect(skewed.error).toMatch(/demasiado desfase/i);
  });

  it('sobrevive reinicio en frío del service worker MV3 con chrome.storage.session limpio, consenso MAIN o pestañas en error', async () => {
    const GEN_A = '11111111-2222-4333-8444-555555555555';
    const GEN_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

    // Worker 1 genera y persiste la generación en local + session.
    const worker1 = loadWorker();
    const local = createMemoryStorage();
    const session1 = createMemoryStorage();
    const genRuntime1 = worker1.context.HhrRuntimeGeneration.create({
      chromeApi: { storage: { session: session1, local } },
      cryptoApi: { randomUUID: () => GEN_A },
      now: () => 1700000000000,
    });
    const firstRecord = await genRuntime1.get();
    expect(firstRecord.id).toBe(GEN_A);

    // Reinicio en frío (Worker 2): storage.session parte vacío, storage.local sobrevive → recupera GEN_A y rehidrata session.
    const worker2 = loadWorker();
    const session2 = createMemoryStorage();
    const genRuntime2 = worker2.context.HhrRuntimeGeneration.create({
      chromeApi: { storage: { session: session2, local } },
      cryptoApi: { randomUUID: () => GEN_B },
      now: () => 1700000005000,
    });
    const recoveredFromLocal = await genRuntime2.get();
    expect(recoveredFromLocal.id).toBe(GEN_A);
    expect((await session2.get(worker2.context.HhrRuntimeGeneration.STORAGE_KEY))[worker2.context.HhrRuntimeGeneration.STORAGE_KEY]).toMatchObject({ id: GEN_A });

    // Reinicio en frío (Worker 3): session y local vacíos, pero 2 pestañas Rayen coinciden en GEN_A → consenso MAIN.
    const worker3 = loadWorker();
    const session3 = createMemoryStorage();
    const local3 = createMemoryStorage();
    const genRuntime3 = worker3.context.HhrRuntimeGeneration.create({
      chromeApi: {
        storage: { session: session3, local: local3 },
        tabs: {
          query: async () => [
            { id: 1, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' },
            { id: 2, url: 'https://hospitalizado.rayensalud.cl/' },
          ],
        },
        scripting: {
          executeScript: async () => [{ result: GEN_A }],
        },
      },
      cryptoApi: { randomUUID: () => GEN_B },
      now: () => 1700000010000,
    });
    expect((await genRuntime3.get()).id).toBe(GEN_A);

    // Reinicio en frío (Worker 4): una pestaña en página de error (unreadable) rompe consenso → falla cerrado a GEN_B.
    const worker4 = loadWorker();
    const session4 = createMemoryStorage();
    const local4 = createMemoryStorage();
    const genRuntime4 = worker4.context.HhrRuntimeGeneration.create({
      chromeApi: {
        storage: { session: session4, local: local4 },
        tabs: {
          query: async () => [
            { id: 1, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' },
            { id: 2, url: 'https://hospitalizado.rayensalud.cl/' },
          ],
        },
        scripting: {
          executeScript: async ({ target }: { target: { tabId: number } }) => {
            if (target.tabId === 2) throw new Error('Frame with ID 0 is showing error page');
            return [{ result: GEN_A }];
          },
        },
      },
      cryptoApi: { randomUUID: () => GEN_B },
      now: () => 1700000020000,
    });
    expect((await genRuntime4.get()).id).toBe(GEN_B);

    // Reinicio en frío del gestor de relés con marcador parcial { attempted: version } y una pestaña en error page.
    const warnings: unknown[][] = [];
    const relaySession = createMemoryStorage({
      [worker4.context.HhrRelayReinjectionRuntime.STORAGE_KEY]: { attempted: manifest.version },
    });
    const relayRuntime = worker4.context.HhrRelayReinjectionRuntime.create({
      chromeApi: {
        runtime: { getManifest: () => manifest },
        storage: { session: relaySession },
        tabs: {
          query: async ({ url }: { url: string[] }) => (
            url.some(pattern => pattern.includes('localhost:3000'))
              ? [{ id: 50, url: 'http://localhost:3000/' }]
              : []
          ),
          get: async () => ({ id: 50, url: 'http://localhost:3000/' }),
          sendMessage: async () => {
            throw new Error('Could not establish connection. Receiving end does not exist.');
          },
        },
        scripting: {
          executeScript: async () => {
            throw new Error('Frame with ID 0 is showing error page');
          },
        },
      },
      withTimeout: <T>(promise: Promise<T>) => promise,
      timeoutMs: 1000,
      log: (...args: unknown[]) => warnings.push(args),
    });
    const sessionCheck = await relayRuntime.ensureReinjected();
    expect(sessionCheck).toMatchObject({ injectedTabs: 0, failedTabs: 0, complete: true });
    expect(warnings).toHaveLength(0);
    expect(relaySession.store.get(worker4.context.HhrRelayReinjectionRuntime.STORAGE_KEY)).toBe(manifest.version);
  });
});
