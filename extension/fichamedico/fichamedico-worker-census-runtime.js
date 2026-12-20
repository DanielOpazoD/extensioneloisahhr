/**
 * Service-worker fallback census reader for Ficha Médico (classic UMD for MV3).
 *
 * When a Ficha Médico tab has a live verified session (same-origin /api/auth/session)
 * but its MAIN-world cross-origin fetch fails (stale HTTP/2 socket, wedged renderer or
 * CORS preflight issue), the service worker can complete the read directly using the
 * extension's host permissions, without relaxing session, identity or completeness checks.
 */
(function (root) {
  'use strict';

  const DEFAULT_LIST_PATH = '/api/encounter/list/filter';
  const DIAGNOSIS_CATALOG_STORAGE_KEY = 'hhr:diagnosis-catalog:v1';
  const DIAGNOSIS_CATALOG_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
  const DEFAULT_CAPTURE_DEADLINE_MS = 43_000;
  const WRAP_PREFIX =
    'No se pudo leer Rayen. Recarga la pestaña de Ficha Médico (Cmd+R) ' +
    'para activar la extensión y reintenta. Detalle: ';
  const NON_FALLBACK_RE = new RegExp([
    'no hay una pestana', 'abre ficha medico', 'sesion', 'inicia sesion', 'vencio',
    'identidad', 'generacion anterior', 'version anterior', '401', '403',
    'permission', 'unauthor', 'forbidden', 'cancel', 'abort', 'censo parcial',
  ].join('|'));
  const RELAY_FALLBACK_RE = new RegExp([
    'receiving end does not exist', 'could not establish connection',
    'message (?:channel|port) closed', 'sin respuesta de la pestana', 'perdio conexion',
  ].join('|'));
  const SESSION_ERROR_RE = /vencio|no esta disponible|inicia sesion|sin sesion|no hay una pestana|generacion anterior|version anterior/;

  const normalize = value => root.HhrSharedUtils.stripAccents(value).toLowerCase();

  const detailOf = message => {
    const raw = String(message || '');
    const parts = raw.split('Detalle:');
    return normalize(parts.length > 1 ? parts.pop() : raw).trim();
  };

  const shouldFallback = result => {
    if (!result || result.snapshot || !result.error) return false;
    if (result.timeoutStage === 'ficha_main_relay' || result.timeoutStage === 'ficha_tab_relay') {
      return true;
    }
    const detail = detailOf(result.error);
    if (!detail || NON_FALLBACK_RE.test(detail)) return false;
    return root.HhrClinicalReadErrors.isTransientErrorMessage(result.error) || RELAY_FALLBACK_RE.test(detail);
  };

  const isSessionError = message => SESSION_ERROR_RE.test(detailOf(message));

  const validVerifiedInfo = info => {
    if (!info || info.identityVerified !== true) return false;
    if (typeof info.token !== 'string' || !info.token.trim()) return false;
    if (
      !/^\d+$/.test(String(info.facId || '')) ||
      !/^\d+$/.test(String(info.practitionerId || '')) ||
      !/^\d+$/.test(String(info.practitionerRoleId || ''))
    ) {
      return false;
    }
    try {
      const origin = new URL(String(info.apiOrigin || ''));
      return origin.protocol === 'https:' && origin.hostname === 'fichamedicoback.rayensalud.cl';
    } catch {
      return false;
    }
  };

  const resolveListBase = info => {
    const apiOrigin = new URL(info.apiOrigin).origin;
    if (info.isNursing === true || info.listSource === 'nursing') return null;
    let base = null;
    if (info.listUrl) {
      try {
        const candidate = new URL(String(info.listUrl));
        if (candidate.origin === apiOrigin && candidate.pathname.includes('/api/encounter/list/filter')) {
          base = candidate;
        }
      } catch {
        base = null;
      }
    }
    if (!base) {
      base = new URL(DEFAULT_LIST_PATH, apiOrigin);
      base.searchParams.set('encounterEventTypeId', '1');
      base.searchParams.set('healthCarePractitionerTid', '0');
    }
    base.searchParams.set('facilityId', String(info.facId));
    base.searchParams.set('healthCarePractitionerId', String(info.practitionerId));
    base.searchParams.set('healthCarePractitionerRoleId', String(info.practitionerRoleId));
    return base;
  };

  const create = dependencies => {
    const deps = dependencies || {};
    const {
      getFetchInfo,
      fetchWithTimeout,
      scheduleFetch = task => task(),
      storageLocal,
      chromeTabs,
      clearMainReadBlock,
      deadlineMs = DEFAULT_CAPTURE_DEADLINE_MS,
      now = () => Date.now(),
    } = deps;
    const clearTabReadBlocks = () => {
      if (typeof clearMainReadBlock === 'function') return clearMainReadBlock();
      if (!chromeTabs || typeof chromeTabs.query !== 'function' || typeof chromeTabs.sendMessage !== 'function') {
        return;
      }
      return Promise.resolve(chromeTabs.query({ url: 'https://fichamedico.rayensalud.cl/*' }))
        .then(tabs => Promise.allSettled(
          (Array.isArray(tabs) ? tabs : [])
            .filter(tab => tab && tab.id != null)
            .map(tab => chromeTabs.sendMessage(tab.id, { type: 'RAYEN_FM_CLEAR_READ_BLOCK' }))
        ))
        .catch(() => {});
    };
    if (typeof getFetchInfo !== 'function') throw new Error('Falta la dependencia getFetchInfo.');
    if (typeof fetchWithTimeout !== 'function') throw new Error('Falta la dependencia fetchWithTimeout.');

    const censusRuntime = root.HhrFichaMedicoCensusRuntime;
    const normalization = root.HhrFichaMedicoNormalization;
    const diagnosisCoding = root.HhrFichaMedicoDiagnosisCoding;
    const physicianNormalization = root.HhrFichaMedicoTreatingPhysicianNormalization;
    const resilience = root.HhrFichaMedicoReadResilience;
    const catalogMemory = new Map();

    const readPersistedCatalog = async apiOrigin => {
      try {
        if (!storageLocal || typeof storageLocal.get !== 'function') return null;
        const stored = await storageLocal.get(DIAGNOSIS_CATALOG_STORAGE_KEY);
        const raw = stored ? stored[DIAGNOSIS_CATALOG_STORAGE_KEY] : null;
        return diagnosisCoding.parsePersistedDiagnosisCatalog(
          raw, apiOrigin, now(), DIAGNOSIS_CATALOG_CACHE_TTL_MS
        );
      } catch {
        return null;
      }
    };

    const persistCatalog = (codes, apiOrigin) => {
      if (!storageLocal || typeof storageLocal.set !== 'function') return;
      const record = diagnosisCoding.serializeDiagnosisCatalog(
        codes, apiOrigin, now(), DIAGNOSIS_CATALOG_CACHE_TTL_MS
      );
      if (!record) return;
      try {
        Promise.resolve(storageLocal.set({ [DIAGNOSIS_CATALOG_STORAGE_KEY]: record })).catch(() => {});
      } catch {}
    };

    const readDiagnosisCatalog = async (apiOrigin, fetchCatalog, forceRefresh = false) => {
      const current = now();
      const cached = forceRefresh ? null : catalogMemory.get(apiOrigin);
      if (cached && cached.expiresAt > current) return cached.promise;
      if (cached) catalogMemory.delete(apiOrigin);
      if (!forceRefresh) {
        const persisted = await readPersistedCatalog(apiOrigin);
        if (persisted) {
          const entry = {
            expiresAt: persisted.expiresAt,
            promise: Promise.resolve({ codes: persisted.codes, fromPersisted: true }),
          };
          catalogMemory.set(apiOrigin, entry);
          return entry.promise;
        }
      }
      const promise = Promise.resolve().then(fetchCatalog).then(codes => {
        persistCatalog(codes, apiOrigin);
        return { codes, fromPersisted: false };
      });
      const entry = { expiresAt: current + DIAGNOSIS_CATALOG_CACHE_TTL_MS, promise };
      catalogMemory.set(apiOrigin, entry);
      promise.catch(() => {
        if (catalogMemory.get(apiOrigin) === entry) catalogMemory.delete(apiOrigin);
      });
      return promise;
    };

    const headerUrl = (base, encId) => `${base.origin}/api/encounter/patientHeaderData/${encId}/false`;
    const diagnosisUrl = (base, encId, practitionerId) =>
      `${base.origin}/api/encounter/entrySummary/diagnosisEntry/${encId}/0/2/${practitionerId}`;
    const isolationUrl = (base, encId) =>
      `${base.origin}/api/encounter/${encodeURIComponent(encId)}/isolationEncounter/0/getAll`;

    const readFromVerifiedInfo = async info => {
      const apiOrigin = new URL(info.apiOrigin).origin;
      const base = resolveListBase(info);
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const deadlineAt = now() + deadlineMs;
      const timer = controller ? setTimeout(() => controller.abort(), deadlineMs) : null;

      const apiGet = async (url, auth) => {
        const remaining = deadlineAt - now();
        if (controller?.signal?.aborted || remaining <= 0) {
          throw Object.assign(new Error('Tiempo de espera agotado leyendo Rayen.'), {
            code: 'HHR_CAPTURE_ABORTED',
          });
        }
        try {
          return await scheduleFetch(async () => {
            const timeoutMsg = 'Tiempo de espera agotado leyendo Rayen.';
            const res = await fetchWithTimeout(
              url,
              {
                headers: { Authorization: auth, Accept: 'application/json' },
                credentials: 'omit',
                cache: 'no-store',
                ...(controller ? { signal: controller.signal } : {}),
              },
              Math.max(1, deadlineAt - now()),
              timeoutMsg
            );
            if (controller?.signal?.aborted) {
              throw Object.assign(new Error(timeoutMsg), { code: 'HHR_CAPTURE_ABORTED' });
            }
            if (!res || !res.ok) {
              const status = Number(res && res.status) || 0;
              throw Object.assign(new Error(root.HhrClinicalReadErrors.formatHttpErrorMessage(status, url)), { status });
            }
            const reader = root.HhrExtensionRuntime?.readBodyTimed;
            return typeof reader === 'function'
              ? await reader(res, 'json', deadlineAt - now(), timeoutMsg)
              : await res.json();
          });
        } catch (error) {
          if (controller?.signal?.aborted || error?.code === 'source_timeout' || error?.code === 'HHR_CAPTURE_ABORTED') {
            throw Object.assign(new Error('Tiempo de espera agotado leyendo Rayen.'), {
              code: 'HHR_CAPTURE_ABORTED',
            });
          }
          if (error?.status) throw error;
          throw resilience.isNetworkFailure(error)
            ? resilience.describeNetworkFailure(error, url)
            : error;
        }
      };

      try {
        const rawSnapshot = await censusRuntime.read({
          getVerifiedClinicalContext: async () => ({
            base,
            apiOrigin,
            listSource: base ? 'medical' : 'nursing',
            identity: {
              facilityId: String(info.facId),
              practitionerId: String(info.practitionerId),
              practitionerRoleId: String(info.practitionerRoleId),
              role: String(info.role || ''),
              isNursing: !base,
            },
          }),
          apiGet,
          getAuth: () => info.token,
          readDiagnosisCatalog,
          normalization,
          headerUrl,
          diagnosisUrl,
          isolationUrl,
          diagnosisCatalogCacheTtlMs: DIAGNOSIS_CATALOG_CACHE_TTL_MS,
          physicianNormalization,
          diagnosisCodingRuntime: diagnosisCoding,
          documentRoot: null,
          domHints: info.domHints || null,
          signal: controller ? controller.signal : null,
        });
        const { capturePhasesMs, ...snapshot } = rawSnapshot || {};
        if (snapshot.isComplete === true) {
          try { Promise.resolve(clearTabReadBlocks()).catch(() => {}); } catch {}
        }
        return { snapshot, capturePhasesMs, fromWorkerFallback: true };
      } catch (error) {
        const detail = String((error && error.message) || error || 'error desconocido');
        return { error: WRAP_PREFIX + detail };
      } finally {
        if (timer != null) clearTimeout(timer);
      }
    };

    const readFromWorker = async () => {
      const infoResult = await getFetchInfo({ includeDomHints: true });
      if (infoResult?.error) {
        return isSessionError(infoResult.error)
          ? { error: infoResult.error }
          : { fallbackSkipped: true };
      }
      const info = infoResult?.info;
      if (!validVerifiedInfo(info)) return { fallbackSkipped: true };
      return readFromVerifiedInfo(info);
    };

    const readPrimary = async readMainFallback => {
      const workerResult = await readFromWorker();
      if (!workerResult?.fallbackSkipped) return workerResult;
      if (typeof readMainFallback !== 'function') {
        return { error: 'No se pudo verificar la sesión de Ficha Médico.' };
      }
      return readMainFallback();
    };

    const readWithFallback = async readMainSnapshot => {
      const mainResult = await readMainSnapshot();
      if (mainResult && mainResult.snapshot) return mainResult;
      if (!shouldFallback(mainResult)) return mainResult;
      const workerResult = await readFromWorker();
      if (workerResult?.fallbackSkipped) return mainResult;
      return workerResult;
    };

    return Object.freeze({ readPrimary, readWithFallback, readFromWorker, shouldFallback });
  };

  const api = Object.freeze({ create, shouldFallback });
  root.HhrFichaMedicoWorkerCensusRuntime = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
