/**
 * What the professional signed in to Ficha Médico may do (its claims), and the kind of handoff the session allows
 * (moved out of background.js, 29-11-2026). Session-scoped 0-PHI cache, single-flight dedupe and 1 transient retry.
 */
(root => {
  'use strict';
  const DEFAULT_TTL_MS = 180_000;
  const DEFAULT_RETRY_DELAY_MS = 350;
  const MAX_CACHE_ENTRIES = 8;

  function create({ fetchWithTimeout, now = () => Date.now(), ttlMs = DEFAULT_TTL_MS, retryDelayMs = DEFAULT_RETRY_DELAY_MS }) {
    const cache = new Map();
    const inFlight = new Map();
    let generation = 0;

    const clearCache = () => {
      generation += 1;
      cache.clear();
    };

    const cacheKeyOf = info =>
      `${String(info.apiOrigin || '')}\0${String(info.token || '')}\0${String(info.practitionerId || '')}\0${String(info.facId || '')}`;

    const cloneClaims = list => list.map(item => ({ claim: item.claim, moduleId: item.moduleId }));

    const fetchOnce = async (url, info) => {
      const readErrors = root.HhrClinicalReadErrors;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await fetchWithTimeout(url, {
            headers: { Authorization: info.token, Accept: 'application/json' },
            credentials: 'omit',
            cache: 'no-store',
          });
          if (!response.ok) {
            if (attempt === 0 && readErrors?.isTransientHttpStatus?.(response.status)) {
              const delay = readErrors.retryDelayFor ? readErrors.retryDelayFor(retryDelayMs, response) : retryDelayMs;
              await (readErrors.waitAbortable ? readErrors.waitAbortable(delay) : Promise.resolve());
              continue;
            }
            return {
              status: Number(response.status) || 0,
              error: 'Eloísa respondió HTTP ' + response.status + ' al consultar permisos.',
              errorCode: readErrors.classify({ kind: 'http', status: response.status }),
            };
          }
          const rows = typeof root.HhrExtensionRuntime?.readBodyTimed === 'function'
            ? await root.HhrExtensionRuntime.readBodyTimed(response, 'json', 20000)
            : await response.json();
          if (!Array.isArray(rows)) return { error: 'Respuesta de permisos inválida.', errorCode: 'invalid_response' };
          return {
            claims: rows
              .map(row => ({
                claim: String(row && (row.claim || row.name) || '').trim(),
                moduleId: Number(row && row.moduleId),
              }))
              .filter(row => row.claim && Number.isFinite(row.moduleId)),
          };
        } catch (error) {
          if (attempt === 0 && readErrors?.isTransientNetworkError?.(error)) {
            const delay = readErrors.retryDelayFor ? readErrors.retryDelayFor(retryDelayMs) : retryDelayMs;
            await (readErrors.waitAbortable ? readErrors.waitAbortable(delay) : Promise.resolve());
            continue;
          }
          return {
            error: 'No se pudieron verificar los permisos: ' + String((error && error.message) || error),
            errorCode: error instanceof SyntaxError ? 'invalid_response' : 'source_unavailable',
          };
        }
      }
      return { error: 'No se pudieron verificar los permisos.', errorCode: 'source_unavailable' };
    };

    const fetchFichaClaims = async info => {
      if (!info || !info.practitionerId || !info.facId) return { claims: [] };
      const key = cacheKeyOf(info);
      const cached = cache.get(key);
      if (cached && now() - cached.at < ttlMs) {
        return { claims: cloneClaims(cached.claims) };
      }
      let task = inFlight.get(key);
      if (!task) {
        let url;
        try {
          url = new URL('/api/login/claim/getAllInApp', info.apiOrigin);
          url.searchParams.set('hcpId', info.practitionerId);
          url.searchParams.set('facilityId', info.facId);
        } catch (error) {
          return {
            error: 'No se pudieron verificar los permisos: ' + String((error && error.message) || error),
            errorCode: 'source_unavailable',
          };
        }
        const gen = generation;
        task = fetchOnce(url.toString(), info).then(result => {
          if (result && Array.isArray(result.claims) && gen === generation && ttlMs > 0) {
            cache.delete(key);
            cache.set(key, { at: now(), claims: result.claims });
            if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
          } else if (result?.status === 401) {
            cache.delete(key);
          }
          return result;
        }).finally(() => {
          if (inFlight.get(key) === task) inFlight.delete(key);
        });
        inFlight.set(key, task);
      }
      const outcome = await task;
      if (outcome && Array.isArray(outcome.claims)) return { claims: cloneClaims(outcome.claims) };
      return outcome?.error ? { error: outcome.error, errorCode: outcome.errorCode } : outcome;
    };

    const hasFichaClaim = (claimResult, claimName, moduleId = 6) =>
      Boolean(claimResult && Array.isArray(claimResult.claims) && claimResult.claims.some(item =>
        item && item.claim === claimName && Number(item.moduleId) === Number(moduleId)
      ));

    const authorizeChart = async info => {
      const result = await fetchFichaClaims(info);
      if (result.error) return result;
      return result.claims.some(item => item.claim === 'Acceso_Ficha_Clinica')
        ? { ok: true }
        : { error: 'Eloísa no autorizó el acceso a la ficha clínica.' };
    };

    const resolveHandoffKind = (role, practitionerRoleId) => {
      const roleName = String(role || '').trim();
      const normalizedRole = roleName.toLowerCase().replace(/\s+/g, ' ');
      const nameKind = /^(m[eé]dico|m[eé]dico cirujano|cirujano)$/.test(normalizedRole)
        ? 'medical'
        : /^enfermer(?:a|o|a\(o\)|o\(a\))?$/.test(normalizedRole)
          ? 'nursing'
          : '';
      const rawRoleId = String(practitionerRoleId == null ? '' : practitionerRoleId).trim();
      const roleId = Number(rawRoleId);
      const idKind = roleId === 1 ? 'medical' : roleId === 2 ? 'nursing' : '';
      if (rawRoleId) return idKind && (!roleName || nameKind === idKind) ? idKind : '';
      return nameKind;
    };

    const resolveSessionHandoffKind = info => resolveHandoffKind(
      info && info.role,
      info && info.practitionerRoleId
    );
    return { fetchFichaClaims, hasFichaClaim, authorizeChart, resolveSessionHandoffKind, clearCache };
  }
  root.HhrFichaMedicoClaims = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
