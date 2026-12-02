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

    const barPart = (bar, selector) => {
      const root = bar && bar.__hhrRoot;
      return root ? root.querySelector(selector) : null;
    };

    const invalidateBadge = () => {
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

    const refreshOperationsConnectionBadge = (bar, force = false, knownReport = null) => {
      if (runtimeDisposed || !bar || !barPart(bar, '.hhr-ops-session')) {
        return Promise.resolve(null);
      }
      if (badgeBar !== bar) {
        invalidateBadge();
        badgeBar = bar;
      }
      if (knownReport) {
        badgeEpoch += 1;
        badgeRequestId += 1;
        badgeCheck = null;
        badgeCheckAt = Date.now();
        badgeBar = bar;
        return Promise.resolve(
          applyBadgeReport(bar, knownReport, badgeEpoch, badgeRequestId)
        );
      }
      if (!force && Date.now() - badgeCheckAt < 30 * 1000) return Promise.resolve(null);
      if (badgeCheck) return badgeCheck;

      const epoch = badgeEpoch;
      const requestId = ++badgeRequestId;
      const request = sendMessage({ type: runtimeMessages.EXTENSION_HEALTH_REQUEST })
        .then(report => {
          if (epoch !== badgeEpoch || requestId !== badgeRequestId) return null;
          return report && !report.error
            ? applyBadgeReport(bar, report, epoch, requestId)
            : applyBadgeUnavailable(bar, epoch, requestId, report?.transportError === true);
        })
        .catch(() => applyBadgeUnavailable(bar, epoch, requestId, true))
        .finally(() => {
          if (epoch !== badgeEpoch || requestId !== badgeRequestId) return;
          badgeCheckAt = Date.now();
          badgeCheck = null;
        });
      badgeCheck = request;
      return request;
    };

    const dispose = () => {
      if (runtimeDisposed) return;
      runtimeDisposed = true;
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
