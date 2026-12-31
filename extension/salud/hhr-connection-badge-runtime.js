/** Lightweight operations-bar connection badge runtime (ISOLATED world). */
(() => {
  'use strict';

  if (globalThis.HhrConnectionBadgeRuntime) return;

  const create = dependencies => {
    const {
      runtimeMessages,
      sendMessage,
      connectionInitials,
      connectionTimeLabel,
      documentRef = typeof document !== 'undefined' ? document : null,
      windowRef = typeof window !== 'undefined' ? window : null,
      now = () => Date.now(),
    } = dependencies || {};

    if (
      !runtimeMessages ||
      typeof sendMessage !== 'function' ||
      typeof connectionInitials !== 'function' ||
      typeof connectionTimeLabel !== 'function' ||
      !globalThis.HhrConnectionPresentation
    ) {
      throw new Error('No se pudo inicializar el indicador de conexiones HHR.');
    }

    const presentation = globalThis.HhrConnectionPresentation;
    let runtimeDisposed = false;
    let badgeEpoch = 0;
    let badgeRequestId = 0;
    let badgeCheckAt = 0;
    let badgeCheck = null;
    let badgeBar = null;
    let deferredCancel = null;
    let deferredResolve = null;
    let resumeTimer = null;
    let hiddenSince = documentRef?.visibilityState === 'hidden' ? now() : 0;
    let lastResumeAt = 0;
    let resumeListenersBound = false;

    const clearResumeTimer = () => {
      if (resumeTimer !== null) {
        clearTimeout(resumeTimer);
        resumeTimer = null;
      }
    };

    const scheduleResumeRefresh = reason => {
      if (runtimeDisposed || !badgeBar?.isConnected) return;
      if (badgeBar.dataset?.hhrOpsStandby === 'off') return;
      const isOnline = reason === 'online';
      const notReady = badgeBar.dataset?.connectionState !== 'ready';
      const hiddenLong = hiddenSince > 0 && now() - hiddenSince >= 15 * 1000;
      if (!notReady && !isOnline && !hiddenLong) return;
      if (now() - lastResumeAt < 2500) return;
      clearResumeTimer();
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (runtimeDisposed || !badgeBar?.isConnected) return;
        if (documentRef?.visibilityState === 'hidden' || badgeBar.dataset?.hhrOpsStandby === 'off') return;
        lastResumeAt = now();
        void refreshOperationsConnectionBadge(badgeBar, badgeBar.dataset?.connectionState !== 'ready' || isOnline);
      }, 250);
    };

    const onVisibilityChange = () => {
      if (documentRef?.visibilityState === 'hidden') {
        hiddenSince = now();
        clearResumeTimer();
        return;
      }
      scheduleResumeRefresh('visible');
      hiddenSince = 0;
    };
    const onOnline = () => scheduleResumeRefresh('online');

    const ensureResumeListeners = () => {
      if (resumeListenersBound || runtimeDisposed) return;
      documentRef?.addEventListener?.('visibilitychange', onVisibilityChange);
      windowRef?.addEventListener?.('online', onOnline);
      resumeListenersBound = true;
    };

    const releaseResumeListeners = () => {
      if (!resumeListenersBound) return;
      documentRef?.removeEventListener?.('visibilitychange', onVisibilityChange);
      windowRef?.removeEventListener?.('online', onOnline);
      resumeListenersBound = false;
    };

    const barPart = (bar, selector) => {
      const root = bar && bar.__hhrRoot;
      return root ? root.querySelector(selector) : null;
    };

    const cancelDeferred = () => {
      if (deferredCancel) {
        deferredCancel();
        deferredCancel = null;
      }
      if (deferredResolve) {
        const finish = deferredResolve;
        deferredResolve = null;
        finish(null);
      }
    };

    const scheduleIdleCheck = callback => {
      if (typeof globalThis.requestIdleCallback === 'function') {
        const id = globalThis.requestIdleCallback(() => callback(), { timeout: 450 });
        return () => globalThis.cancelIdleCallback?.(id);
      }
      const id = setTimeout(callback, 180);
      return () => clearTimeout(id);
    };

    const invalidateBadge = () => {
      cancelDeferred();
      clearResumeTimer();
      badgeEpoch += 1;
      badgeRequestId += 1;
      badgeCheckAt = 0;
      badgeCheck = null;
      badgeBar = null;
    };

    const applyBadgeReport = (bar, report, epoch, requestId) => {
      if (
        runtimeDisposed || epoch !== badgeEpoch || requestId !== badgeRequestId ||
        !report || !bar.isConnected
      ) {
        return report;
      }
      return presentation.renderBadgeReport(bar, report, {
        connectionInitials,
        connectionTimeLabel,
      });
    };

    const applyBadgeUnavailable = (bar, epoch, requestId, transportFailed) => {
      if (
        runtimeDisposed || epoch !== badgeEpoch || requestId !== badgeRequestId ||
        !bar.isConnected
      ) {
        return null;
      }
      return presentation.renderBadgeUnavailable(bar, transportFailed);
    };

    const runHealthProbe = (bar, epoch, requestId) => sendMessage({ type: runtimeMessages.EXTENSION_HEALTH_REQUEST })
      .then(report => {
        if (epoch !== badgeEpoch || requestId !== badgeRequestId) return null;
        return report && !report.error
          ? applyBadgeReport(bar, report, epoch, requestId)
          : applyBadgeUnavailable(bar, epoch, requestId, report?.transportError === true);
      })
      .catch(() => applyBadgeUnavailable(bar, epoch, requestId, true))
      .finally(() => {
        if (epoch !== badgeEpoch || requestId !== badgeRequestId) return;
        badgeCheckAt = now();
        badgeCheck = null;
      });

    const refreshOperationsConnectionBadge = (bar, force = false, knownReport = null) => {
      if (runtimeDisposed || !bar || !barPart(bar, '.hhr-ops-session')) {
        return Promise.resolve(null);
      }
      if (badgeBar !== bar) {
        invalidateBadge();
        badgeBar = bar;
      }
      ensureResumeListeners();
      if (knownReport) {
        cancelDeferred();
        clearResumeTimer();
        badgeEpoch += 1;
        badgeRequestId += 1;
        badgeCheck = null;
        badgeCheckAt = now();
        badgeBar = bar;
        return Promise.resolve(
          applyBadgeReport(bar, knownReport, badgeEpoch, badgeRequestId)
        );
      }
      if (!force && now() - badgeCheckAt < 30 * 1000) return Promise.resolve(null);
      if (force && deferredCancel) {
        cancelDeferred();
        badgeCheck = null;
      }
      if (badgeCheck) return badgeCheck;

      const epoch = badgeEpoch;
      const requestId = ++badgeRequestId;
      // Defer the first passive probe until idle so first paint / hydration wins and a worker push can preempt it.
      if (!force && badgeCheckAt === 0) {
        const deferred = new Promise(resolve => {
          deferredResolve = resolve;
          deferredCancel = scheduleIdleCheck(() => {
            deferredCancel = null;
            deferredResolve = null;
            if (runtimeDisposed || epoch !== badgeEpoch || requestId !== badgeRequestId || !bar.isConnected) {
              if (badgeCheck === deferred) badgeCheck = null;
              resolve(null);
              return;
            }
            void runHealthProbe(bar, epoch, requestId).then(resolve);
          });
        });
        badgeCheck = deferred;
        return deferred;
      }

      const request = runHealthProbe(bar, epoch, requestId);
      badgeCheck = request;
      return request;
    };

    const dispose = () => {
      if (runtimeDisposed) return;
      runtimeDisposed = true;
      releaseResumeListeners();
      invalidateBadge();
    };

    return Object.freeze({
      refreshOperationsConnectionBadge,
      invalidateBadge,
      dispose,
    });
  };

  globalThis.HhrConnectionBadgeRuntime = Object.freeze({ create });
})();
