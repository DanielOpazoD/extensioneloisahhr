/** Authenticated GC probes use a stored verification epoch to reject obsolete completions. */
(function (root) {
  'use strict';
  const epochOf = record => Number.isSafeInteger(record?.verificationEpoch)
    ? record.verificationEpoch : 0;
  const sameEpoch = (left, right) => epochOf(left) === epochOf(right);
  const begin = record => ({ ...record, lastVerifiedAt: null, verificationEpoch: epochOf(record) + 1 });
  const revoke = record => ({ ...record, lastVerifiedAt: null });
  const failure = (error, reason = 'session_unverified') => ({ error, reason });
  const errorMessage = error => String(error?.message || error);
  const TRANSIENT_NETWORK_RE = /failed to fetch|networkerror|load failed/i;
  const TRANSIENT_STATUS = new Set([429, 502, 503, 504]);
  const isTransientNetwork = error =>
    error?.code !== 'source_timeout' && TRANSIENT_NETWORK_RE.test(errorMessage(error));
  const waitMs = ms =>
    ms > 0 && typeof setTimeout === 'function'
      ? new Promise(resolve => setTimeout(resolve, ms))
      : Promise.resolve();

  const create = ({ fetchWithTimeout, backendRequestTimeoutMs, beginVerification,
    revokeVerification, markVerified, classifyRejection, reverifyChanged,
    retryDelayMs = 300, now = () => Date.now() }) => {
    const changed = (timeoutMs, retryChanged) => retryChanged
      ? reverifyChanged(timeoutMs) : { changed: true };
    const probeOnce = async (url, token, timeoutMs) => {
      const startedAt = now();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const remaining = Math.max(1, timeoutMs - (now() - startedAt));
        try {
          const response = await fetchWithTimeout(
            url, { headers: { Authorization: token } }, remaining
          );
          if (attempt === 0 && !response.ok && TRANSIENT_STATUS.has(response.status)) {
            const after = timeoutMs - (now() - startedAt);
            if (after > retryDelayMs + 250) {
              await waitMs(retryDelayMs);
              continue;
            }
          }
          return response;
        } catch (error) {
          const after = timeoutMs - (now() - startedAt);
          if (attempt === 0 && isTransientNetwork(error) && after > retryDelayMs + 250) {
            await waitMs(retryDelayMs);
            continue;
          }
          throw error;
        }
      }
    };
    return async (record, timeoutMs = backendRequestTimeoutMs, retryChanged = true) => {
      if (!record || !record.facId) return { error: 'La sesión no informa el establecimiento.' };
      const pending = await beginVerification(record);
      if (!pending) return changed(timeoutMs, retryChanged);
      const url = `${pending.apiBase}/facility/${pending.facId}/encounter` +
        '?facId=0&prefferedIdentifierCode=000000000&prefferedPeridentId=2';
      try {
        const response = await probeOnce(url, pending.token, timeoutMs);
        if (response.ok) {
          const verified = await markVerified(pending);
          return verified ? { record: verified } : changed(timeoutMs, retryChanged);
        }
        if (!await revokeVerification(pending)) return changed(timeoutMs, retryChanged);
        const rejection = await classifyRejection(response, pending);
        if (rejection === 'changed') return changed(timeoutMs, retryChanged);
        if (rejection === 'expired') {
          return failure('La sesión de Gestión de Camas venció.', 'session_expired');
        }
        if (rejection === 'forbidden') {
          return failure('Rayen rechazó la comprobación por permisos; la sesión no se marcó como vigente.');
        }
        return failure('Rayen respondió HTTP ' + response.status + ' al comprobar la sesión.');
      } catch (error) {
        if (!await revokeVerification(pending)) return changed(timeoutMs, retryChanged);
        return failure('No se pudo comprobar la sesión: ' + errorMessage(error));
      }
    };
  };

  root.HhrGestionCamasSessionVerification = Object.freeze({ create, sameEpoch, begin, revoke });
})(typeof self !== 'undefined' ? self : globalThis);
