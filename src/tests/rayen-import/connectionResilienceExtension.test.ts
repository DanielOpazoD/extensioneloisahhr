// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFichaMainHarness, createHhrRelayHarness, createSyncBundleRelayHarness } from '../support/fichaMainHarness.js';
import { loadWorker } from '../support/workerHarness.js';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/clinico/clinical-antecedents-runtime.js';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/clinico/clinical-day-runtime.js';
import '../../../extension/censo/rayen-sync-bundle-runtime.js';
import '../../../extension/fichamedico/fichamedico-session-dom-helpers.js';
import '../../../extension/fichamedico/fichamedico-treating-physician-sources.js';
import '../../../extension/fichamedico/fichamedico-diagnosis-coding.js';
import '../../../extension/fichamedico/fichamedico-normalization.js';
import '../../../extension/fichamedico/fichamedico-read-resilience.js';
import '../../../extension/fichamedico/fichamedico-census-runtime.js';
import '../../../extension/fichamedico/fichamedico-worker-census-runtime.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/fichamedico/fichamedico-clinical-client.js';
import '../../../extension/salud/health-check.js';
import '../../../extension/clinico/encounter-navigation.js';
import '../../../extension/salud/connection-relay-recovery.js';
import '../../../extension/fichamedico/fichamedico-transport-runtime.js';
import '../../../extension/gestion-camas/gestion-camas-health.js';

const FICHA_ORIGIN = 'https://fichamedico.rayensalud.cl';
const BACKEND_ORIGIN = 'https://fichamedicoback.rayensalud.cl';

const globals = globalThis as typeof globalThis & {
  HhrFichaMedicoCensusRuntime: { read: (input: Record<string, unknown>) => Promise<Record<string, any>> };
  HhrFichaMedicoNormalization: Record<string, unknown>;
  HhrFichaMedicoDiagnosisCoding: Record<string, unknown>;
  HhrFichaMedicoTreatingPhysicianNormalization: Record<string, unknown>;
  HhrFichaMedicoReadResilience: {
    describeSessionStatus: (input: Record<string, unknown>) => { ready: boolean; message: string };
    retryTransientRead: (
      read: () => Promise<unknown>,
      options?: { signal?: AbortSignal; delayMs?: number; maxRetries?: number }
    ) => Promise<unknown>;
  };
  HhrFichaMedicoWorkerCensusRuntime: {
    create: (deps: Record<string, unknown>) => {
      readWithFallback: (readMain: () => Promise<Record<string, any>>) => Promise<Record<string, any>>;
      readFromWorker: () => Promise<Record<string, any>>;
      shouldFallback: (result: Record<string, any>) => boolean;
    };
  };
  HhrRayenSyncBundleRuntime: {
    capture: (input: Record<string, unknown>) => Promise<Record<string, any>>;
  };
  HhrFichaMedicoClinicalClient: {
    create: (deps: Record<string, unknown>) => {
      readJson: (opts: Record<string, unknown>) => Promise<{ data: unknown; status: number }>;
    };
  };
  HhrFichaMedicoTransportRuntime: {
    create: (deps: Record<string, unknown>) => {
      handleSnapshotRequest: () => Promise<Record<string, any>>;
      getFetchInfo: (sender?: Record<string, unknown>) => Promise<Record<string, any>>;
    };
  };
  HhrExtensionHealth: Record<string, unknown>;
  HhrEncounterNavigation: Record<string, unknown>;
  HhrGestionCamasSessionVerification: {
    create: (deps: Record<string, unknown>) => (
      record: Record<string, unknown>,
      timeoutMs?: number,
      retryChanged?: boolean
    ) => Promise<Record<string, any>>;
  };
};

const sessionReply = () => ({
  ok: true,
  status: 200,
  json: async () => ({
    ok: true,
    session: {
      token: 'HSP synthetic-token',
      facilityId: 1342,
      healthCarePractitionerId: 7936,
      healthCarePractitionerRoleId: 2,
      role: 'Médico',
      fullName: 'Profesional Sintético',
    },
  }),
});

describe('Resiliencia de conexión y captura Eloísa ↔ HHR', () => {
  afterEach(() => vi.useRealTimers());

  it('usa /api/encounter/list/filter con sus parámetros base cuando no hubo lista previa y al re-anclar tras un corte', async () => {
    const requestedUrls: string[] = [];
    const harness = createFichaMainHarness(async (raw: string) => {
      if (raw === '/api/auth/session') return sessionReply();
      requestedUrls.push(raw);
      const url = new URL(raw);
      if (url.searchParams.get('stale') === '1') throw new TypeError('Failed to fetch');
      if (url.pathname === '/api/encounter/list/filter') {
        return {
          ok: true,
          status: 200,
          json: async () => (url.searchParams.get('filterType') === '3' ? [{ id: 142070 }] : []),
        };
      }
      if (url.pathname.includes('/patientHeaderData/')) {
        return { ok: true, status: 200, json: async () => ({ preferredIdentifierCode: '10.000.113-6', firstGivenName: 'Ana' }) };
      }
      return { ok: true, status: 200, json: async () => [] };
    });

    const direct = await harness.sendRuntime({ type: 'RAYEN_READ' });
    expect(direct.error).toBeUndefined();
    expect(direct.snapshot.isComplete).toBe(true);
    const firstList = new URL(requestedUrls.find(u => u.includes('filterType=3')) || '');
    expect(firstList.pathname).toBe('/api/encounter/list/filter');
    expect(firstList.searchParams.get('encounterEventTypeId')).toBe('1');
    expect(firstList.searchParams.get('healthCarePractitionerTid')).toBe('0');

    await harness
      .triggerPageFetch(
        `${BACKEND_ORIGIN}/api/encounter/list/filter?facilityId=1342&healthCarePractitionerId=7936&healthCarePractitionerRoleId=2&stale=1`,
        'HSP synthetic-token'
      )
      .catch(() => undefined);
    const healed = await harness.sendRuntime({ type: 'RAYEN_READ' });
    expect(healed.error).toBeUndefined();
    expect(healed.snapshot.isComplete).toBe(true);
    expect(requestedUrls.some(u => u.includes('stale=1'))).toBe(true);
    expect(requestedUrls.filter(u => new URL(u).pathname === '/api/encounter/list/filter').length).toBeGreaterThanOrEqual(3);
  });

  it('limpia el bloqueo de lectura de la pestaña cuando el worker completa el censo por respaldo', async () => {
    const harness = createFichaMainHarness(async (raw: string) => {
      if (raw === '/api/auth/session') return sessionReply();
      throw new TypeError('Failed to fetch');
    });

    const failed = await harness.sendRuntime({ type: 'RAYEN_READ' });
    expect(failed.error).toContain('Failed to fetch');
    const blocked = await harness.sendRuntime({ type: 'RAYEN_EXTENSION_HEALTH_PING' });
    expect(blocked.ready).toBe(false);
    expect(blocked.message).toContain('fallo de red');

    const cleared = await harness.sendRuntime({ type: 'RAYEN_FM_CLEAR_READ_BLOCK' });
    expect(cleared).toEqual({ ok: true });
    const recovered = await harness.sendRuntime({ type: 'RAYEN_EXTENSION_HEALTH_PING' });
    expect(recovered.ready).toBe(true);
  });

  it('reintenta una vez lecturas por paciente ante microcortes o HTTP 503 sin reintentar HTTP 500 ni bloquear abortos', async () => {
    let headerCalls = 0;
    let diagCalls = 0;
    let http500Calls = 0;
    const readWith = async (apiGet: (url: string) => Promise<unknown>) =>
      globals.HhrFichaMedicoCensusRuntime.read({
        getVerifiedClinicalContext: async () => ({
          base: new URL(`${BACKEND_ORIGIN}/api/encounter/list/filter`),
          apiOrigin: BACKEND_ORIGIN,
          listSource: 'medical',
          identity: { facilityId: '1342', practitionerId: '7936', practitionerRoleId: '2', isNursing: false },
        }),
        apiGet,
        getAuth: () => 'HSP synthetic-token',
        readClinicalCached: (_k: string, fn: () => Promise<unknown>) => fn(),
        normalization: globals.HhrFichaMedicoNormalization,
        headerUrl: (base: URL, id: number) => `${base.origin}/api/encounter/patientHeaderData/${id}/false`,
        diagnosisUrl: (base: URL, id: number, p: string) => `${base.origin}/api/encounter/entrySummary/diagnosisEntry/${id}/0/2/${p}`,
        isolationUrl: (base: URL, id: number) => `${base.origin}/api/encounter/${id}/isolationEncounter/0/getAll`,
        diagnosisCatalogCacheTtlMs: 60_000,
        physicianNormalization: globals.HhrFichaMedicoTreatingPhysicianNormalization,
        diagnosisCodingRuntime: globals.HhrFichaMedicoDiagnosisCoding,
        documentRoot: null,
      });

    const recovered = await readWith(async url => {
      if (url.includes('filterType=3')) return [{ id: 101 }];
      if (url.includes('patientHeaderData')) {
        headerCalls += 1;
        if (headerCalls === 1) throw new TypeError('Failed to fetch');
        return { preferredIdentifierCode: '10.000.113-6', firstGivenName: 'Ana' };
      }
      if (url.includes('diagnosisEntry')) {
        diagCalls += 1;
        if (diagCalls === 1) throw Object.assign(new Error('HTTP 503 en /diag'), { status: 503 });
        return [];
      }
      return [];
    });
    expect(recovered.isComplete).toBe(true);
    expect(headerCalls).toBe(2);
    expect(diagCalls).toBe(2);

    const nonRetryable = await readWith(async url => {
      if (url.includes('filterType=3')) return [{ id: 102 }];
      if (url.includes('patientHeaderData')) {
        http500Calls += 1;
        throw Object.assign(new Error('500 en /header'), { status: 500 });
      }
      return [];
    });
    expect(nonRetryable.isComplete).toBe(false);
    expect(http500Calls).toBe(1);

    const controller = new AbortController();
    const pending = globals.HhrFichaMedicoReadResilience.retryTransientRead(
      async () => {
        setTimeout(() => controller.abort(), 15);
        throw new TypeError('Failed to fetch');
      },
      { signal: controller.signal, delayMs: 30_000, maxRetries: 1 }
    );
    await expect(pending).rejects.toThrow('Failed to fetch');
  });

  it('el service worker completa el censo por respaldo directo cuando la pestaña falla por red o relé, sin relajar identidad ni sesión', async () => {
    const clearMainReadBlock = vi.fn().mockResolvedValue(undefined);
    const storage = new Map<string, unknown>();
    const verifiedInfo = {
      token: 'HSP synthetic-worker-token',
      apiOrigin: BACKEND_ORIGIN,
      listUrl: '',
      listSource: 'medical',
      facId: '1342',
      practitionerId: '7936',
      practitionerRoleId: '2',
      role: 'Médico',
      isNursing: false,
      identityVerified: true,
    };
    const fetchWithTimeout = vi.fn(async (raw: string) => {
      const url = new URL(raw);
      if (url.pathname === '/api/encounter/list/filter') {
        return {
          ok: true,
          status: 200,
          json: async () => (url.searchParams.get('filterType') === '3' ? [{ id: 501, diagnosisId: 4405, diagnosisName: 'Neumonía' }] : []),
        };
      }
      if (url.pathname.includes('/patientHeaderData/501/')) {
        return { ok: true, status: 200, json: async () => ({ preferredIdentifierCode: '10.000.113-6', firstGivenName: 'Ana', haoDiagId: 4405, haoDiagName: 'Neumonía' }) };
      }
      if (url.pathname === '/api/core/diagnosisClassify') {
        return { ok: true, status: 200, json: async () => [{ id: 4405, name: 'Neumonía', internalCode: 'J15' }] };
      }
      return { ok: true, status: 200, json: async () => [] };
    });
    const getFetchInfo = vi.fn().mockResolvedValue({ info: verifiedInfo });
    const workerCensus = globals.HhrFichaMedicoWorkerCensusRuntime.create({
      getFetchInfo,
      fetchWithTimeout,
      storageLocal: {
        get: async (key: string) => (storage.has(key) ? { [key]: storage.get(key) } : {}),
        set: async (entries: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(entries)) storage.set(k, v);
        },
      },
      clearMainReadBlock,
    });

    const mainOk = await workerCensus.readWithFallback(async () => ({ snapshot: { isComplete: true, encounters: [] } }));
    expect(mainOk.fromWorkerFallback).toBeUndefined();
    expect(getFetchInfo).not.toHaveBeenCalled();

    const sessionExpired = await workerCensus.readWithFallback(async () => ({
      error: 'No se pudo leer Rayen. Detalle: La sesión clínica cambió o venció.',
    }));
    expect(sessionExpired.error).toContain('venció');
    expect(getFetchInfo).not.toHaveBeenCalled();

    const rescued = await workerCensus.readWithFallback(async () => ({
      error: 'No se pudo leer Rayen. Detalle: Failed to fetch al consultar https://fichamedicoback.rayensalud.cl/api/encounter/list/filter',
    }));
    expect(rescued.fromWorkerFallback).toBe(true);
    expect(rescued.snapshot.isComplete).toBe(true);
    expect(rescued.snapshot.encounters[0]).toMatchObject({ encounterId: '501', diagnosisCode: 'J15' });
    expect(clearMainReadBlock).toHaveBeenCalledOnce();
    expect(storage.has('hhr:diagnosis-catalog:v1')).toBe(true);

    getFetchInfo.mockResolvedValueOnce({ info: { ...verifiedInfo, identityVerified: false } });
    const mainErr = { error: 'No se pudo leer Rayen. Detalle: Failed to fetch' };
    const unverified = await workerCensus.readWithFallback(async () => mainErr);
    expect(unverified).toEqual(mainErr);

    getFetchInfo.mockResolvedValueOnce({ error: 'La sesión clínica cambió o venció.' });
    const expiredDuringFallback = await workerCensus.readWithFallback(async () => mainErr);
    expect(expiredDuringFallback).toEqual({ error: 'La sesión clínica cambió o venció.' });

    getFetchInfo.mockResolvedValueOnce({ info: { ...verifiedInfo, isNursing: true, listSource: 'nursing' } });
    fetchWithTimeout.mockImplementation(async (raw: string) => {
      const url = new URL(raw);
      if (url.pathname === '/api/encounter/noveltyNurseList/1342') {
        return { ok: true, status: 200, json: async () => [{ id: 601 }] };
      }
      if (url.pathname.includes('/patientHeaderData/601/')) {
        return { ok: true, status: 200, json: async () => ({ preferredIdentifierCode: '10.000.113-6', firstGivenName: 'Luis' }) };
      }
      return { ok: true, status: 200, json: async () => [] };
    });
    const nurseRescued = await workerCensus.readWithFallback(async () => ({
      error: 'Tiempo de espera agotado leyendo Rayen.',
      timeoutStage: 'ficha_tab_relay',
    }));
    expect(nurseRescued.fromWorkerFallback).toBe(true);
    expect(nurseRescued.snapshot.encounters[0]).toMatchObject({ encounterId: '601' });
  });

  it('el coordinador acepta el respaldo del worker mientras Ficha solo marca readBlocked y conserva el presupuesto ampliado de 20 s', async () => {
    const readBlocked = {
      fichaMedico: {
        status: 'stale',
        message: globals.HhrFichaMedicoReadResilience.describeSessionStatus({ sessionReady: true, readBlocked: true }).message,
      },
      gestionCamas: { status: 'ready', message: 'Gestión de Camas disponible.' },
    };
    const ready = {
      fichaMedico: { status: 'ready', message: 'Ficha Médico disponible.' },
      gestionCamas: { status: 'ready', message: 'Gestión de Camas disponible.' },
    };
    const snapshot = {
      snapshot: { capturedAt: '2026-07-24T10:00:00.000Z', facilityId: 1342, encounters: [], isComplete: true },
      fromWorkerFallback: true,
    };
    const report = { ok: true, rows: [], facilityId: 1342, capturedAt: '2026-07-24T10:00:10.000Z' };

    const healths = [ready, readBlocked];
    const ok = await globals.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-07-24',
      dateEnd: '2026-07-25',
      readHealth: async () => healths.shift() ?? readBlocked,
      readSnapshot: async () => snapshot,
      readReport: async () => report,
      readFichaScope: async () => '1342:3:5',
      now: () => new Date('2026-07-24T18:00:00.000Z'),
    });
    expect(ok.ok).toBe(true);
    expect(ok.bundle).not.toHaveProperty('fromWorkerFallback');

    const scopes = ['1342:3:5', '1342:9:5'];
    const changed = await globals.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-07-24',
      dateEnd: '2026-07-25',
      readHealth: async () => readBlocked,
      readSnapshot: async () => snapshot,
      readReport: async () => report,
      readFichaScope: async () => scopes.shift() ?? '',
      now: () => new Date('2026-07-24T18:00:00.000Z'),
    });
    expect(changed.error).toContain('acceso de Ficha Médico cambió');

    let monotonic = 0;
    const readSnapshotSlow = vi
      .fn()
      .mockImplementationOnce(async () => {
        monotonic += 12_000;
        return { error: 'No se pudo leer Rayen. Detalle: HTTP 503 en https://fichamedicoback.rayensalud.cl/api/encounter/list/filter' };
      })
      .mockResolvedValueOnce(snapshot);
    const retried = await globals.HhrRayenSyncBundleRuntime.capture({
      dateStart: '2026-07-24',
      dateEnd: '2026-07-25',
      readHealth: async () => ready,
      readSnapshot: readSnapshotSlow,
      readReport: async () => report,
      readFichaScope: async () => '1342:3:5',
      monotonicNow: () => monotonic,
      retryDelayMs: 0,
      now: () => new Date('2026-07-24T18:00:00.000Z'),
    });
    expect(retried.ok).toBe(true);
    expect(readSnapshotSlow).toHaveBeenCalledTimes(2);
    expect(retried.bundle.captureRetries).toBe(1);
  });

  it('repara un receptor ausente en Ficha Médico durante RAYEN_READ y getFetchInfo directo', async () => {
    let readAttempt = 0;
    let infoAttempt = 0;
    const recoverMissingReceiver = vi.fn(async () => ({ injected: true }));
    const chrome = {
      tabs: {
        query: vi.fn(async () => [{ id: 11, active: true, lastAccessed: 100 }]),
        sendMessage: vi.fn(async (_tabId: number, msg: { type: string }) => {
          if (msg.type === 'RAYEN_EXTENSION_HEALTH_PING') return { ready: true };
          if (msg.type === 'RAYEN_READ') {
            readAttempt += 1;
            if (readAttempt === 1) throw new Error('Could not establish connection. Receiving end does not exist.');
            return { snapshot: { encounters: [] } };
          }
          if (msg.type === 'RAYEN_FM_GET_FETCH_INFO') {
            infoAttempt += 1;
            if (infoAttempt === 1) throw new Error('Receiving end does not exist.');
            return { info: { token: 'HSP ok', apiOrigin: BACKEND_ORIGIN } };
          }
          return {};
        }),
        update: vi.fn(async () => ({})),
        create: vi.fn(async () => ({})),
      },
      windows: { update: vi.fn(async () => ({})) },
    };
    const transport = globals.HhrFichaMedicoTransportRuntime.create({
      chrome,
      extensionHealth: globals.HhrExtensionHealth,
      encounterNavigation: globals.HhrEncounterNavigation,
      withTimeout: async (p: Promise<unknown>) => p,
      tabMessageTimeoutMs: 50_000,
      healthProbeTimeoutMs: 5_000,
      recoverMissingReceiver,
    });

    await expect(transport.handleSnapshotRequest()).resolves.toEqual({ snapshot: { encounters: [] } });
    await expect(
      transport.getFetchInfo({ tab: { id: 11, url: `${FICHA_ORIGIN}/dashboard/encounter-list/1` } })
    ).resolves.toEqual({ info: { token: 'HSP ok', apiOrigin: BACKEND_ORIGIN } });
    expect(recoverMissingReceiver).toHaveBeenCalledTimes(2);
  });

  it('reintenta una vez GETs transitorios en el cliente clínico y en la verificación de Gestión de Camas', async () => {
    const fetchClient = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: 'after-503' }) })
      .mockRejectedValueOnce(Object.assign(new Error('Tiempo de espera agotado'), { code: 'source_timeout' }));
    const client = globals.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: { token: 'HSP t', apiOrigin: BACKEND_ORIGIN } }),
      fetchWithTimeout: fetchClient,
      defaultTimeoutMs: 15_000,
      retryDelayMs: 0,
    });
    await expect(client.readJson({ path: '/api/test' })).resolves.toEqual({ data: { ok: true }, status: 200 });
    await expect(client.readJson({ path: '/api/test' })).resolves.toEqual({ data: { ok: 'after-503' }, status: 200 });
    await expect(client.readJson({ path: '/api/test' })).rejects.toMatchObject({ kind: 'network' });
    expect(fetchClient).toHaveBeenCalledTimes(5);

    const gcFetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, status: 200 });
    const revokeVerification = vi.fn(async () => true);
    const verify = globals.HhrGestionCamasSessionVerification.create({
      fetchWithTimeout: gcFetch,
      backendRequestTimeoutMs: 5_000,
      beginVerification: async (r: Record<string, unknown>) => ({ ...r, verificationEpoch: 2 }),
      revokeVerification,
      markVerified: async (r: Record<string, unknown>) => ({ ...r, lastVerifiedAt: 123 }),
      classifyRejection: async () => 'expired',
      reverifyChanged: async () => ({ changed: true }),
      retryDelayMs: 0,
    });
    const gcRes = await verify({ apiBase: 'https://hospbackend.rayensalud.cl', facId: '1342', token: 'Bearer t' }, 5_000);
    expect(gcRes.record?.lastVerifiedAt).toBe(123);
    expect(gcFetch).toHaveBeenCalledTimes(2);
    expect(revokeVerification).not.toHaveBeenCalled();
  });

  it('content-hhr-sync-bundle reintenta una vez ante despertar frío del service worker y no ante contexto invalidado', async () => {
    vi.useFakeTimers();
    let attempt = 0;
    const sendMessage = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('Could not establish connection. Receiving end does not exist.');
      if (attempt === 2) return { ok: true, snapshot: { isComplete: true }, bundle: { id: 'b1' } };
      throw new Error('Extension context invalidated.');
    });
    const relay = createSyncBundleRelayHarness(sendMessage);

    relay.dispatch({
      type: 'HHR_RAYEN_REQUEST_SYNC_BUNDLE',
      requestId: 'req-wake',
      dateStart: '2026-12-01',
      dateEnd: '2026-12-02',
    });
    await vi.advanceTimersByTimeAsync(300);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(relay.posted[0]).toMatchObject({ type: 'HHR_RAYEN_CENSUS_SNAPSHOT', requestId: 'req-wake' });

    relay.dispatch({
      type: 'HHR_RAYEN_REQUEST_SYNC_BUNDLE',
      requestId: 'req-inv',
      dateStart: '2026-12-01',
      dateEnd: '2026-12-02',
    });
    await vi.advanceTimersByTimeAsync(300);
    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(relay.posted[1]).toMatchObject({ type: 'HHR_RAYEN_IMPORT_ERROR', requestId: 'req-inv' });
  });

  it('background.js lee el censo por vía primaria del worker con pistas DOM sin usar RAYEN_READ y cae a MAIN solo en pestañas antiguas', async () => {
    const sentMessages: Array<{ tabId: number; type: string; includeDomHints?: boolean }> = [];
    let legacyTab = false;
    const fichaTab = { id: 7, active: true, lastAccessed: 100, url: `${FICHA_ORIGIN}/dashboard/encounter-list/1` };
    const runtime = loadWorker({
      afterImport(name: string, context: Record<string, any>) {
        if (name !== 'contratos/message-contract.js') return;
        const baseChrome = context.chrome;
        context.chrome = new Proxy(baseChrome, {
          get(target, prop) {
            if (prop === 'tabs') {
              return {
                query: async ({ url }: { url?: string }) => (String(url || '').includes('fichamedico') ? [fichaTab] : []),
                sendMessage: async (tabId: number, msg: { type: string; includeDomHints?: boolean }) => {
                  sentMessages.push({ tabId, type: msg.type, includeDomHints: msg.includeDomHints });
                  if (msg.type === 'RAYEN_READ') {
                    return { snapshot: { isComplete: true, encounters: [{ encounterId: '999', source: 'legacy-main' }] } };
                  }
                  if (msg.type === 'RAYEN_FM_GET_FETCH_INFO') {
                    if (legacyTab) return { info: { token: 'HSP legacy', apiOrigin: BACKEND_ORIGIN } };
                    return {
                      info: {
                        token: 'HSP worker-primary',
                        apiOrigin: BACKEND_ORIGIN,
                        facId: 1342,
                        practitionerId: 3,
                        practitionerRoleId: 5,
                        role: 'Médico',
                        isNursing: false,
                        listSource: 'medical',
                        identityVerified: true,
                        domHints: {
                          assignedPhysicians: [{ practitionerId: '42', displayName: 'Dra. Hint' }],
                          physicianByEncounterId: { '801': { practitionerId: '42', displayName: 'Dra. Hint' } },
                          documentTypesByEncounterId: { '801': { documentType: 'Pasaporte', identifier: 'PA999888' } },
                        },
                      },
                    };
                  }
                  return { ok: true };
                },
                update: async () => ({}),
                create: async () => ({}),
                onRemoved: { addListener: () => {} },
                onUpdated: { addListener: () => {} },
                onActivated: { addListener: () => {} },
              };
            }
            return target[prop as string];
          },
        });
        context.fetch = async (raw: string) => {
          const url = new URL(raw);
          const jsonResponse = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
          if (url.pathname === '/api/encounter/list/filter') {
            return jsonResponse(
              url.searchParams.get('filterType') === '3'
                ? [{ id: 801, bed: 'M1', room: 'Sala 1', episodeNumber: 88, diagnosisId: 4408, diagnosisName: 'Neumonía' }]
                : []
            );
          }
          if (url.pathname.includes('/patientHeaderData/801/')) {
            return jsonResponse({
              preferredIdentifierCode: 'PA999888',
              firstGivenName: 'Sofía',
              haoDiagId: 4408,
              haoDiagName: 'Neumonía',
            });
          }
          if (url.pathname === '/api/core/diagnosisClassify') {
            return jsonResponse([{ id: 4408, name: 'Neumonía', internalCode: 'J18' }]);
          }
          return jsonResponse([]);
        };
      },
    });

    const hhrSender = { id: 'extension', frameId: 0, url: 'https://hhr-hospitalizados.app/', origin: 'https://hhr-hospitalizados.app', tab: { id: 99 } };
    const response = (await runtime.send({ type: runtime.types.SNAPSHOT_REQUEST }, hhrSender)) as Record<string, any>;
    expect(response.error).toBeUndefined();
    expect(response.snapshot?.isComplete).toBe(true);
    expect(response.snapshot?.encounters[0]).toMatchObject({
      encounterId: '801',
      diagnosisCode: 'J18',
      treatingPhysicianName: 'Dra. Hint',
      documentType: 'Pasaporte',
    });
    expect(sentMessages.some(m => m.tabId === 7 && m.type === 'RAYEN_READ')).toBe(false);
    expect(sentMessages.some(m => m.tabId === 7 && m.type === 'RAYEN_FM_GET_FETCH_INFO' && m.includeDomHints === true)).toBe(true);
    expect(sentMessages.some(m => m.tabId === 7 && m.type === 'RAYEN_FM_CLEAR_READ_BLOCK')).toBe(true);

    legacyTab = true;
    const legacyResponse = (await runtime.send({ type: runtime.types.SNAPSHOT_REQUEST }, hhrSender)) as Record<string, any>;
    expect(legacyResponse.snapshot?.encounters[0]).toMatchObject({ encounterId: '999', source: 'legacy-main' });
    expect(sentMessages.some(m => m.tabId === 7 && m.type === 'RAYEN_READ')).toBe(true);

    const pushed = (await runtime.send({ type: runtime.types.EXTENSION_HEALTH_REQUEST, push: true }, hhrSender)) as Record<string, any>;
    expect(pushed.error).toBeUndefined();
    expect(typeof pushed.pushed).toBe('number');
  });

  it('fichaMedicoClinicalClient aplica techo de concurrencia y deduplica GETs idénticos en vuelo sin cachear respuestas cerradas', async () => {
    let active = 0;
    let peak = 0;
    let callCount = 0;
    const resolvers: Array<() => void> = [];
    const fetchWithTimeout = vi.fn(async (url: string) => {
      callCount += 1;
      active += 1;
      peak = Math.max(peak, active);
      await new Promise<void>(resolve => resolvers.push(resolve));
      active -= 1;
      return { ok: true, status: 200, json: async () => ({ url, n: callCount, nested: { ok: true } }) };
    });
    const client = globals.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: { token: 'HSP dedup', apiOrigin: BACKEND_ORIGIN } }),
      fetchWithTimeout,
      defaultTimeoutMs: 15_000,
      maxConcurrent: 2,
      retryDelayMs: 0,
    });

    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    const p1 = client.readJson({ path: '/api/same' });
    const p2 = client.readJson({ path: '/api/same' });
    const p3 = client.readJson({ path: '/api/a' });
    const p4 = client.readJson({ path: '/api/b' });
    await flush();
    expect(peak).toBe(2);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
    resolvers.shift()?.();
    await flush();
    expect(fetchWithTimeout).toHaveBeenCalledTimes(3);
    while (resolvers.length) {
      resolvers.shift()?.();
      await flush();
    }
    const [r1, r2, r3, r4] = await Promise.all([p1, p2, p3, p4]);
    expect(r1.data).toEqual(r2.data);
    r1.data.nested.ok = false;
    expect(r2.data.nested.ok).toBe(true);
    expect(r3.data.url).toContain('/api/a');
    expect(r4.data.url).toContain('/api/b');

    const freshPromise = client.readJson({ path: '/api/same' });
    await flush();
    resolvers.shift()?.();
    const fresh = await freshPromise;
    expect(fresh.data.n).toBe(4);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(4);
  });

  it('prioriza lecturas interactivas por delante de la cola de fondo en fichaMedicoClinicalClient', async () => {
    const order: string[] = [];
    const resolvers: Array<() => void> = [];
    const fetchWithTimeout = vi.fn(async (url: string) => {
      order.push(new URL(url).pathname);
      await new Promise<void>(resolve => resolvers.push(resolve));
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });
    const client = globals.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: { token: 'HSP prio', apiOrigin: BACKEND_ORIGIN } }),
      fetchWithTimeout,
      defaultTimeoutMs: 15_000,
      maxConcurrent: 1,
      retryDelayMs: 0,
    });
    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    const bg1 = client.readJson({ path: '/api/bg-1' });
    const bg2 = client.readJson({ path: '/api/bg-2' });
    const panel = client.readJson({ path: '/api/panel-interactive', priority: 'interactive' });
    await flush();
    expect(order).toEqual(['/api/bg-1']);
    resolvers.shift()?.();
    await flush();
    expect(order).toEqual(['/api/bg-1', '/api/panel-interactive']);
    resolvers.shift()?.();
    await flush();
    expect(order).toEqual(['/api/bg-1', '/api/panel-interactive', '/api/bg-2']);
    resolvers.shift()?.();
    await Promise.all([bg1, bg2, panel]);
  });

  it('inject-fichamedico acepta rotación legítima de token del mismo profesional y falla cerrado si cambia la identidad', async () => {
    let token = 'HSP token-1';
    let practitionerId = 7936;
    const harness = createFichaMainHarness(async (raw: string) => {
      if (raw === '/api/auth/session') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            session: {
              token,
              facilityId: 1342,
              healthCarePractitionerId: practitionerId,
              healthCarePractitionerRoleId: 2,
              role: 'Médico',
              fullName: 'Profesional Sintético',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => [] };
    });

    const first = await harness.sendRuntime({ type: 'RAYEN_FM_GET_FETCH_INFO' });
    expect(first.info?.token).toBe('HSP token-1');

    // Same clinical identity with refreshed token succeeds immediately without requiring manual retry.
    token = 'HSP token-2';
    const rotated = await harness.sendRuntime({ type: 'RAYEN_FM_GET_FETCH_INFO' });
    expect(rotated.error).toBeUndefined();
    expect(rotated.info?.token).toBe('HSP token-2');

    // Different practitioner fails closed once so no cross-user context mixes.
    token = 'HSP token-3';
    practitionerId = 9999;
    const switched = await harness.sendRuntime({ type: 'RAYEN_FM_GET_FETCH_INFO' });
    expect(switched.error).toContain('sesión clínica cambió o venció');
  });

  it('content-hhr reintenta una vez HHR_RAYEN_CLINICAL_PANEL_REQUEST ante despertar frío o canal cerrado del SW', async () => {
    vi.useFakeTimers();
    let panelAttempts = 0;
    const sendMessage = vi.fn(async (msg: { type: string }) => {
      if (msg.type === 'RAYEN_EXTENSION_RUNTIME_CONTEXT_REQUEST') {
        return { version: '0.48.925', runtimeGeneration: 'gen-1' };
      }
      if (msg.type === 'RAYEN_CLINICAL_PANEL_REQUEST') {
        panelAttempts += 1;
        if (panelAttempts === 1) {
          throw new Error('A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received');
        }
        if (panelAttempts === 2) {
          return { ok: true, events: [{ publishDatetime: '2026-12-23T10:00:00' }], carePlan: { carePlanHeaders: [], medicationStates: [] } };
        }
        throw new Error('Extension context invalidated.');
      }
      return {};
    });
    const relay = createHhrRelayHarness(sendMessage);

    relay.dispatch({ type: 'HHR_RAYEN_CLINICAL_PANEL_REQUEST', reqId: 'cp-1', encId: '141336', section: 'clinical' });
    await vi.advanceTimersByTimeAsync(300);
    expect(panelAttempts).toBe(2);
    expect(relay.posted.find(m => m.reqId === 'cp-1')).toMatchObject({
      type: 'HHR_RAYEN_CLINICAL_PANEL_RESULT',
      reqId: 'cp-1',
      events: [{ publishDatetime: '2026-12-23T10:00:00' }],
    });

    relay.dispatch({ type: 'HHR_RAYEN_CLINICAL_PANEL_REQUEST', reqId: 'cp-2', encId: '141336', section: 'clinical' });
    await vi.advanceTimersByTimeAsync(300);
    expect(panelAttempts).toBe(3);
    expect(relay.posted.find(m => m.reqId === 'cp-2')).toMatchObject({
      type: 'HHR_RAYEN_CLINICAL_PANEL_RESULT',
      reqId: 'cp-2',
      error: expect.stringContaining('Extension context invalidated'),
    });
  });

  it('content-hhr entrega los registros de balance y nunca convierte un fallo en un balance vacío', async () => {
    const entries = [{ id: 1, regDatetime: '2026-12-23T10:00:00-05:00', hydBalType: 'IN', inputQuantity: 200 }];
    const replies: unknown[] = [
      { censusDate: '2026-12-23', windowStartIsoDay: '2026-12-15', entries },
      { error: 'El balance no fue autorizado para este episodio.', errorCode: 'episode_not_authorized' },
      undefined,
    ];
    const sendMessage = vi.fn(async (msg: { type: string }) =>
      msg.type === 'RAYEN_FLUID_BALANCE_REQUEST' ? replies.shift() : {}
    );
    const relay = createHhrRelayHarness(sendMessage);
    const ask = async (reqId: string) => {
      relay.dispatch({ type: 'HHR_RAYEN_FLUID_BALANCE_REQUEST', reqId, encId: '141336', fecha: '2026-12-23', lookbackDays: 8 });
      await vi.waitFor(() => expect(relay.posted.some(m => m.reqId === reqId)).toBe(true));
      return relay.posted.find(m => m.reqId === reqId) as Record<string, unknown>;
    };

    expect(await ask('fb-1')).toMatchObject({
      type: 'HHR_RAYEN_FLUID_BALANCE_RESULT', encId: '141336', windowStartIsoDay: '2026-12-15', entries,
    });
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'RAYEN_FLUID_BALANCE_REQUEST', encId: '141336', fecha: '2026-12-23', lookbackDays: 8,
    });
    const refused = await ask('fb-2');
    expect(refused).toMatchObject({ errorCode: 'episode_not_authorized' });
    expect(refused).not.toHaveProperty('entries');
    const silent = await ask('fb-3');
    expect(silent.error).toBeTruthy();
    expect(silent).not.toHaveProperty('entries');
  });

  it('sendWithWakeRetry unifica el reintento MV3 una vez y nunca reintenta contexto invalidado', async () => {
    const sendWithWakeRetry = (
      globalThis as unknown as {
        HhrRayenMessageContract: {
          sendWithWakeRetry: (
            payload: Record<string, unknown>,
            opts?: { chromeApi?: unknown; delayMs?: number }
          ) => Promise<unknown>;
        };
      }
    ).HhrRayenMessageContract.sendWithWakeRetry;

    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.'))
      .mockResolvedValueOnce({ ok: true, recovered: true })
      .mockRejectedValueOnce(new Error('Extension context invalidated.'));
    const chromeApi = { runtime: { id: 'ext-test-id', sendMessage } };

    await expect(sendWithWakeRetry({ type: 'PING' }, { chromeApi, delayMs: 0 })).resolves.toEqual({
      ok: true,
      recovered: true,
    });
    expect(sendMessage).toHaveBeenCalledTimes(2);

    await expect(sendWithWakeRetry({ type: 'PING' }, { chromeApi, delayMs: 0 })).rejects.toThrow(
      'Extension context invalidated'
    );
    expect(sendMessage).toHaveBeenCalledTimes(3);

    // When runtime.id disappears (context unloaded), never retry even on a wake-shaped error.
    const unloadedSend = vi.fn().mockRejectedValueOnce(new Error('Receiving end does not exist.'));
    await expect(
      sendWithWakeRetry({ type: 'PING' }, { chromeApi: { runtime: { sendMessage: unloadedSend } }, delayMs: 0 })
    ).rejects.toThrow('Receiving end does not exist');
    expect(unloadedSend).toHaveBeenCalledTimes(1);
  });

  it('cancela esperas en la cola de concurrencia del cliente clínico al abortar el signal y reintenta transitorios en Antecedentes', async () => {
    const resolvers: Array<() => void> = [];
    const fetchWithTimeout = vi.fn(async (url: string) => {
      await new Promise<void>(resolve => resolvers.push(resolve));
      return { ok: true, status: 200, json: async () => ({ url }) };
    });
    const client = globals.HhrFichaMedicoClinicalClient.create({
      resolveFetchInfo: async () => ({ info: { token: 'HSP abort', apiOrigin: BACKEND_ORIGIN } }),
      fetchWithTimeout,
      defaultTimeoutMs: 15_000,
      maxConcurrent: 1,
      retryDelayMs: 0,
    });
    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    const activeReq = client.readJson({ path: '/api/busy' });
    const queuedController = new AbortController();
    const queuedReq = client.readJson({ path: '/api/cancelled', signal: queuedController.signal });
    const nextReq = client.readJson({ path: '/api/next' });
    await flush();
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);

    queuedController.abort();
    await expect(queuedReq).rejects.toMatchObject({ name: 'AbortError' });
    resolvers.shift()?.();
    await flush();
    // Aborted queued waiter never invoked fetchWithTimeout; nextReq got the slot directly.
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
    expect(fetchWithTimeout.mock.calls[1][0]).toContain('/api/next');
    resolvers.shift()?.();
    await Promise.all([activeReq, nextReq]);

    const antecedentsFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ObtenerTokenSesionResult: { TokenSesion: 'ticket-ok' } }),
      })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: 'data' }) })
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) });
    const authorize = (
      globalThis as unknown as {
        HhrClinicalAntecedentsTransport: {
          create: (deps: { fetchImpl: unknown; retryDelayMs: number }) => (
            token: string
          ) => Promise<(p: string, k: string, v: unknown) => Promise<unknown>>;
        };
      }
    ).HhrClinicalAntecedentsTransport.create({ fetchImpl: antecedentsFetch, retryDelayMs: 0 });
    const readHistoryJson = await authorize('access-tok');
    await expect(readHistoryJson('/api/test', 'ParametroFUC', { a: 1 })).resolves.toEqual({ ok: 'data' });
    await expect(readHistoryJson('/api/bad', 'ParametroFUC', { a: 2 })).rejects.toThrow('HTTP 400');
    expect(antecedentsFetch).toHaveBeenCalledTimes(5);
  });
});
