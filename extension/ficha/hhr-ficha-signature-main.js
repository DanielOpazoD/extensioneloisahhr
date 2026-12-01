// Observe the native request that follows the user's action. The page keeps its response and
// handles its own writes. Only the outcome, episode and attempt cross to the isolated UI.
(() => {
  'use strict';
  if (globalThis.HhrFichaSignatureMain) return;
  const { episodeOf, pendingWrite, SIGNATURE_RESULT } = globalThis.HhrEloisaMap;
  const fetchBefore = window.fetch;

  async function report(request, attempt, pending) {
    let accepted = false, http = 0;
    const path = location.pathname;
    let event = request.event;
    try {
      const response = await pending;
      http = response.status;
      if (response.ok) {
        // Eloísa also requires a readable JSON response. Keep an explicit error as a failure.
        const value = await response.clone().json();
        accepted = value !== false && value?.status !== 'error' && value?.success !== false;
        if (accepted && request.operation === 'stage' && !event && /^[1-9]\d{0,15}$/.test(value?.encounterEventId)) {
          event = String(value.encounterEventId);
        }
      }
    } catch { /* Without a readable response the outcome is unconfirmed. */ }
    if (location.pathname === path && document.documentElement.getAttribute(`data-hhr-pending-${request.operation}`) === attempt) {
      window.postMessage({ type: SIGNATURE_RESULT, ...request, event, attempt, accepted, http }, location.origin);
    }
  }

  window.fetch = function (input, init) {
    const result = fetchBefore.apply(this, arguments);
    const root = document.documentElement;
    if (!root?.matches('[data-hhr-pending-sign],[data-hhr-pending-discard],[data-hhr-pending-stage]')) return result;
    const request = pendingWrite(input?.url || input, String(init?.method || input?.method || 'GET').toUpperCase());
    if (request && request.episode === episodeOf(location)) {
      const attempt = root.getAttribute(`data-hhr-pending-${request.operation}`);
      if (attempt) void report(request, attempt, result);
    }
    return result;
  };
  globalThis.HhrFichaSignatureMain = true;
})();
