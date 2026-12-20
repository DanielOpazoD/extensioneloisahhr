/**
 * On-demand MAIN-world census fallback runner for Ficha Médico.
 * Loaded lazily only when a legacy/fallback RAYEN_READ request runs inside the Eloísa tab.
 */
(function (root) {
  'use strict';

  const CLINICAL_READ_CACHE_TTL_MS = 30 * 1000;
  const DIAGNOSIS_CATALOG_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
  const CLINICAL_READ_CACHE_MAX_ENTRIES = 300;
  const CAPTURE_ABORT_CODE = 'HHR_CAPTURE_ABORTED';
  const DEFAULT_CAPTURE_DEADLINE_MS = 43000;

  const create = ({
    origFetch,
    resilience,
    getVerifiedClinicalContext,
    getAuth,
    rebindCaptureContext,
    bridgeRuntime,
    documentRoot = typeof document !== 'undefined' ? document : null,
  }) => {
    const clinicalReadCache = new Map();
    // Kept separate from clinicalReadCache: the CIE-10 lookup table is origin-static (no PHI)
    // so session refreshes and the 300-entry clinical LRU must never evict it.
    const diagnosisCatalogCache = new Map();
    let currentRead = null;
    let readQueue = Promise.resolve();

    const clearCache = () => clinicalReadCache.clear();

    const seedPersistedDiagnosisCatalog = (apiOrigin, now, session) => {
      const coding = globalThis.HhrFichaMedicoDiagnosisCoding;
      const raw = session && session.persisted;
      if (!coding || typeof coding.parsePersistedDiagnosisCatalog !== 'function' || !raw) return null;
      const parsed = coding.parsePersistedDiagnosisCatalog(raw, apiOrigin, now, DIAGNOSIS_CATALOG_CACHE_TTL_MS);
      if (!parsed) return null;
      const entry = {
        expiresAt: parsed.expiresAt,
        promise: Promise.resolve({ codes: parsed.codes, fromPersisted: true }),
      };
      diagnosisCatalogCache.set(apiOrigin, entry);
      return entry;
    };

    const readDiagnosisCatalog = (session, apiOrigin, fetchCatalog, forceRefresh = false) => {
      const now = Date.now();
      const cached = forceRefresh ? null : diagnosisCatalogCache.get(apiOrigin);
      if (cached && cached.expiresAt > now) return cached.promise;
      if (cached) diagnosisCatalogCache.delete(apiOrigin);
      if (!forceRefresh) {
        const seeded = seedPersistedDiagnosisCatalog(apiOrigin, now, session);
        if (seeded) return seeded.promise;
      }
      const coding = globalThis.HhrFichaMedicoDiagnosisCoding;
      const promise = Promise.resolve().then(fetchCatalog).then(codes => {
        if (session && coding && typeof coding.serializeDiagnosisCatalog === 'function') {
          session.update = coding.serializeDiagnosisCatalog(codes, apiOrigin, now, DIAGNOSIS_CATALOG_CACHE_TTL_MS);
        }
        return { codes, fromPersisted: false };
      });
      const entry = { expiresAt: now + DIAGNOSIS_CATALOG_CACHE_TTL_MS, promise };
      diagnosisCatalogCache.set(apiOrigin, entry);
      promise.catch(() => {
        if (diagnosisCatalogCache.get(apiOrigin) === entry) diagnosisCatalogCache.delete(apiOrigin);
      });
      return promise;
    };

    const readClinicalCached = (key, reader, now = Date.now(), ttlMs = CLINICAL_READ_CACHE_TTL_MS) => {
      const cached = clinicalReadCache.get(key);
      if (cached && cached.expiresAt > now) return cached.promise;
      if (cached) clinicalReadCache.delete(key);
      for (const [cachedKey, entry] of clinicalReadCache) {
        if (entry.expiresAt <= now) clinicalReadCache.delete(cachedKey);
      }
      while (clinicalReadCache.size >= CLINICAL_READ_CACHE_MAX_ENTRIES) {
        clinicalReadCache.delete(clinicalReadCache.keys().next().value);
      }
      const promise = Promise.resolve().then(reader);
      const entry = { expiresAt: now + ttlMs, promise };
      clinicalReadCache.set(key, entry);
      promise.catch(() => {
        if (clinicalReadCache.get(key) === entry) clinicalReadCache.delete(key);
      });
      return promise;
    };

    const createCaptureAbortError = () => {
      const error = new Error('Tiempo de espera agotado leyendo Rayen.');
      error.code = CAPTURE_ABORT_CODE;
      error.timeoutStage = 'ficha_main_relay';
      return error;
    };

    const isCaptureAbortError = (error, signal) =>
      Boolean((signal && signal.aborted) || (error && (error.code === CAPTURE_ABORT_CODE || error.name === 'AbortError')));

    const resolveCaptureDeadlineMs = deadlineMs =>
      Number.isFinite(deadlineMs) && deadlineMs > 0
        ? Math.min(Math.round(deadlineMs), DEFAULT_CAPTURE_DEADLINE_MS)
        : DEFAULT_CAPTURE_DEADLINE_MS;

    const apiGet = async (url, auth, signal) => {
      if (signal && signal.aborted) throw createCaptureAbortError();
      try {
        // Auth is 100% via the HSP header; credentials:'omit' avoids the CORS credential trap.
        const res = await origFetch(url, {
          headers: { Authorization: auth },
          credentials: 'omit',
          cache: 'no-store',
          ...(signal ? { signal } : {}),
        });
        if (signal && signal.aborted) throw createCaptureAbortError();
        if (!res.ok) {
          const cleanUrl = url.replace(/\?.*/, '');
          const prefix = [429, 502, 503, 504].includes(res.status) ? `HTTP ${res.status}` : String(res.status);
          throw Object.assign(new Error(`${prefix} en ${cleanUrl}`), { status: res.status });
        }
        return await res.json();
      } catch (error) {
        if (isCaptureAbortError(error, signal)) throw createCaptureAbortError();
        if (error && Number.isInteger(error.status)) throw error;
        throw resilience.isNetworkFailure(error) ? resilience.describeNetworkFailure(error, url) : error;
      }
    };

    const headerUrl = (base, encId) => `${base.origin}/api/encounter/patientHeaderData/${encId}/false`;
    // Fail closed: without the practitioner id of the signed-in user the diagnosis catalogue of
    // another professional would be read. Never substitute a hardcoded id.
    const diagnosisUrl = (base, encId, practitionerId) => {
      if (!/^\d+$/.test(String(practitionerId || ''))) {
        throw new Error('La sesión de Ficha Médico no expone el identificador del profesional; recarga la pestaña.');
      }
      return `${base.origin}/api/encounter/entrySummary/diagnosisEntry/${encId}/0/2/${practitionerId}`;
    };
    const isolationUrl = (base, encId) =>
      `${base.origin}/api/encounter/${encodeURIComponent(encId)}/isolationEncounter/0/getAll`;

    const readCensusOnce = () => {
      const { session, signal } = currentRead || { session: null, signal: null };
      const scopedApiGet = (url, auth) => apiGet(url, auth, signal);
      const scopedReadCatalog = (apiOrigin, fetchCatalog, forceRefresh) =>
        readDiagnosisCatalog(session, apiOrigin, fetchCatalog, forceRefresh);
      return globalThis.HhrFichaMedicoCensusRuntime.read({
        getVerifiedClinicalContext,
        apiGet: scopedApiGet,
        getAuth,
        readClinicalCached,
        readDiagnosisCatalog: scopedReadCatalog,
        normalization: globalThis.HhrFichaMedicoNormalization,
        headerUrl,
        diagnosisUrl,
        isolationUrl,
        diagnosisCatalogCacheTtlMs: DIAGNOSIS_CATALOG_CACHE_TTL_MS,
        physicianNormalization: globalThis.HhrFichaMedicoTreatingPhysicianNormalization,
        diagnosisCodingRuntime: globalThis.HhrFichaMedicoDiagnosisCoding,
        documentRoot,
        signal,
      });
    };

    const censusReader = resilience.createSelfHealingReader({
      readOnce: () => readCensusOnce(),
      rebind: rebindCaptureContext,
    });

    const runCensusRead = (persistedCatalog, deadlineMs) => {
      const execute = async () => {
        const session = { persisted: persistedCatalog || null, update: null };
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const signal = controller ? controller.signal : null;
        const timer = controller
          ? setTimeout(() => controller.abort(), resolveCaptureDeadlineMs(deadlineMs))
          : null;
        currentRead = { session, signal };
        try {
          const snapshot = await censusReader.read();
          if (signal && signal.aborted) throw createCaptureAbortError();
          return { snapshot, diagnosisCatalogUpdate: session.update };
        } finally {
          if (timer != null) clearTimeout(timer);
          currentRead = null;
        }
      };
      const next = readQueue.then(execute, execute);
      readQueue = next.catch(() => {});
      return next;
    };

    const buildReadResultMessage = (reqId, bridge, result) => {
      const message = {
        type: 'RAYEN_EXT_READ_RESULT',
        reqId,
        ...bridgeRuntime.metadata(bridge),
        snapshot: result.snapshot,
      };
      if (result.diagnosisCatalogUpdate) message.diagnosisCatalogUpdate = result.diagnosisCatalogUpdate;
      return message;
    };

    const buildReadErrorMessage = (reqId, bridge, error) => ({
      type: 'RAYEN_EXT_READ_RESULT',
      reqId,
      ...bridgeRuntime.metadata(bridge),
      error: String((error && error.message) || error),
      ...(error && error.timeoutStage ? { timeoutStage: error.timeoutStage } : {}),
    });

    return Object.freeze({
      runCensusRead,
      buildReadResultMessage,
      buildReadErrorMessage,
      clearCache,
      isReadBlocked: () => Boolean(censusReader.isReadBlocked?.()),
      clearReadBlock: () => {
        if (typeof censusReader.clearReadBlock === 'function') censusReader.clearReadBlock();
      },
    });
  };

  root.HhrFichaMedicoMainCensusBridge = Object.freeze({ create });
})(typeof globalThis !== 'undefined' ? globalThis : self);
