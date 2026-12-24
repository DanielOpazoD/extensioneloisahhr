/** Authenticated GC probes, session readiness, and live-tab bridge health for Gestión de Camas. */
(function (root) {
  'use strict';
  const epochOf = record => Number.isSafeInteger(record?.verificationEpoch)
    ? record.verificationEpoch : 0;
  const sameEpoch = (left, right) => epochOf(left) === epochOf(right);
  const begin = record => ({ ...record, lastVerifiedAt: null, verificationEpoch: epochOf(record) + 1 });
  const revoke = record => ({ ...record, lastVerifiedAt: null });
  const failure = (error, reason = 'session_unverified') => ({ error, reason });
  const errorMessage = error => String(error?.message || error);

  const create = ({ fetchWithTimeout, backendRequestTimeoutMs, beginVerification,
    revokeVerification, markVerified, classifyRejection, reverifyChanged,
    retryDelayMs = 300, now = () => Date.now() }) => {
    const readErrors = root.HhrClinicalReadErrors;
    const changed = (timeoutMs, retryChanged) => retryChanged
      ? reverifyChanged(timeoutMs) : { changed: true };
    const probeOnce = async (url, token, timeoutMs) => {
      const startedAt = now();
      const delayFor = (res = null) => (readErrors.retryDelayFor ? readErrors.retryDelayFor(retryDelayMs, res) : retryDelayMs);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const remaining = Math.max(1, timeoutMs - (now() - startedAt));
        try {
          const response = await fetchWithTimeout(
            url, { headers: { Authorization: token } }, remaining
          );
          if (attempt === 0 && !response.ok && readErrors.isTransientHttpStatus(response.status)) {
            const delay = delayFor(response);
            const after = timeoutMs - (now() - startedAt);
            if (after > delay + 250) {
              await readErrors.waitAbortable(delay);
              continue;
            }
          }
          return response;
        } catch (error) {
          const delay = delayFor();
          const after = timeoutMs - (now() - startedAt);
          if (attempt === 0 && readErrors.isTransientNetworkError(error) && after > delay + 250) {
            await readErrors.waitAbortable(delay);
            continue;
          }
          throw error;
        }
      }
    };
    const inFlight = new Map();
    const bindingKeyOf = record =>
      [record.apiBase || '', record.facId || '', record.token || '', record.sourceTabId ?? '', record.connectionAttemptId ?? ''].join('\0');

    const runVerification = async (record, timeoutMs, retryChanged) => {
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

    return async (record, timeoutMs = backendRequestTimeoutMs, retryChanged = true) => {
      if (!record || !record.facId) return { error: 'La sesión no informa el establecimiento.' };
      const key = bindingKeyOf(record);
      const existing = inFlight.get(key);
      if (existing) return existing;
      const promise = runVerification(record, timeoutMs, retryChanged)
        .finally(() => { if (inFlight.get(key) === promise) inFlight.delete(key); });
      inFlight.set(key, promise);
      return promise;
    };
  };

  root.HhrGestionCamasSessionVerification = Object.freeze({ create, sameEpoch, begin, revoke });
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';

  const reasonOf = (value, fallback = 'session_unverified') => {
    if (value && value.reason) return value.reason;
    return value && value.status === 'ready' ? 'connected' : fallback;
  };

  const create = ({ session, readSession, clearUnusableSession, requestLiveSession,
    verifySession, readFichaScope, pairWithFicha, healthProbeTimeoutMs }) => {
    const finish = status => {
      return { ...status, reason: reasonOf(status) };
    };

    const resolveRecord = async (matchingTabs, liveOptions) => {
      let record = await readSession();
      if (session.isUsable(record) &&
          !matchingTabs.some(tab => Number(tab?.id) === Number(record.sourceTabId))) {
        const live = await requestLiveSession(liveOptions);
        if (live.record) return { record: live.record };
        return { status: {
          status: 'stale',
          reason: reasonOf(live),
          message: live.error ||
            'La sesión guardada pertenece a una pestaña cerrada. Vuelve a conectar Gestión de Camas.',
        } };
      }
      if (!session.isUsable(record)) {
        record = await clearUnusableSession();
        if (!session.isUsable(record)) {
          const live = await requestLiveSession(liveOptions);
          if (!live.record) return { status: {
            ...session.publicStatus(null),
            reason: reasonOf(live),
            message: live.error || 'Gestión de Camas no está conectada.',
          } };
          record = live.record;
        }
      }
      return { record };
    };

    const verifyRecord = async (record, liveOptions, background) => {
      const verified = await verifySession(record, healthProbeTimeoutMs);
      if (verified.record) return { record: verified.record };
      if (!background && verified.reason === 'session_expired') {
        const live = await requestLiveSession(liveOptions);
        if (live.record) return { record: live.record };
      }
      const status = session.publicStatus(record);
      return { status: finish({
        ...status,
        status: 'stale',
        reason: reasonOf(verified, reasonOf(status)),
        message: verified.error || status.message,
      }) };
    };

    return async ({ matchingTabs, liveOptions, verifySessions = false, background = false, bindScope = true }) => {
      const resolved = background ? { record: await readSession() } : await resolveRecord(matchingTabs, liveOptions);
      if (resolved.status) return finish(resolved.status);
      let { record } = resolved;
      if (background && matchingTabs.some(tab => Number(tab?.id) === Number(record?.sourceTabId))) return null;
      if (background && !session.isUsable(record)) return matchingTabs.length ? null : session.publicStatus(record);
      // A background session has no Camas tab to vouch for it: only its paired Ficha access can.
      const scope = await readFichaScope();
      const pairing = { scope, sourceAlive: !background, bind: bindScope && !background };
      const reconnect = (candidate, message) => ({
        ...session.publicStatus(candidate), status: 'stale', reason: 'session_unverified', message,
      });
      // Settle the pairing before verifying, so a session of another access never reaches Rayen.
      const unverified = await pairWithFicha(record, { ...pairing, bind: false });
      if (unverified.error) return reconnect(record, unverified.error);
      if (verifySessions || !session.isVerificationFresh(record)) {
        const verified = await verifyRecord(record, liveOptions, background);
        if (verified.status) return verified.status;
        record = verified.record;
      }
      const paired = await pairWithFicha(record, pairing);
      if (paired.error) return reconnect(record, paired.error);
      return session.publicStatus(paired.record);
    };
  };

  root.HhrGestionCamasSessionHealth = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';

  const create = dependencies => {
    const { chromeApi, extensionHealth, withTimeout, healthProbeTimeoutMs } = dependencies;
    const { matchPattern, recoverMissingReceiver } = dependencies;
    const readSessionHealth = root.HhrGestionCamasSessionHealth.create(dependencies);
    const sendHealthProbe = root.HhrConnectionRelayRecovery.createHealthProbe({
      sendMessage: chromeApi.tabs.sendMessage.bind(chromeApi.tabs),
      withTimeout,
      timeoutMs: healthProbeTimeoutMs,
      recoverMissingReceiver,
      timeoutMessage: 'La pestaña de Gestión de Camas no respondió a la comprobación.',
    });

    return async (runtimeGeneration, targetTabIds, { verifySessions = false, bindScope = true } = {}) => {
      const readyTabIds = [];
      const matchingTabs = extensionHealth.orderTabs(
        await extensionHealth.resolveTabs(chromeApi.tabs, matchPattern, targetTabIds)
      );
      const readBackground = async () => {
        if (Array.isArray(targetTabIds) || !bindScope) return null;
        const status = await readSessionHealth({ matchingTabs, verifySessions, background: true });
        return status && { ...status, usingBackgroundSession: true };
      };
      if (bindScope && !Array.isArray(targetTabIds) && !matchingTabs.length) return readBackground();
      const tabHealth = await extensionHealth.probeTabs({
        tabs: matchingTabs,
        sendMessage: async (tabId, message) => {
          const response = await sendHealthProbe(tabId, message);
          if (response?.ready === true) readyTabIds.push(tabId);
          return response;
        },
        missingMessage: 'Abre Gestión de Camas e inicia sesión para sincronizar.',
        staleMessage: 'Abre una pestaña nueva de Gestión de Camas para activar la extensión vigente.',
        healthMessage: { type: 'RAYEN_EXTENSION_HEALTH_PING', runtimeGeneration },
      });
      if (tabHealth.status !== 'ready') return await readBackground() || tabHealth;
      const status = await readSessionHealth({
        matchingTabs,
        verifySessions,
        bindScope,
        liveOptions: {
          verificationTimeoutMs: healthProbeTimeoutMs, tabTimeoutMs: healthProbeTimeoutMs,
          targetTabIds, confirmedTabIds: readyTabIds,
        },
      });
      if (status.status !== 'ready') {
        const background = await readBackground();
        if (background) return background;
      }
      return {
        ...status,
        bridgeVersion: tabHealth.bridgeVersion,
        bridgeGeneration: tabHealth.bridgeGeneration,
        pageState: tabHealth.pageState || 'unknown',
        pageRoute: tabHealth.pageRoute || '',
      };
    };
  };

  root.HhrGestionCamasHealth = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
