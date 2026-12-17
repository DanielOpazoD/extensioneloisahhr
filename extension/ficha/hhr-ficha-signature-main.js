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
      if (response.ok && !response.redirected) {
        // Eloísa also requires a readable JSON response. Keep an explicit error as a failure.
        const value = await response.clone().json();
        accepted = value === true || (value && typeof value === 'object' && !Array.isArray(value) &&
          value.status !== 'error' && value.success !== false && !value.error &&
          (value.success === true || value.status === 'success' || (event && String(value.encounterEventId) === event) ||
            (request.operation === 'stage' && /^[1-9]\d{0,15}$/.test(value.encounterEventId)))) || false;
        if (accepted && request.operation === 'stage' && !event && /^[1-9]\d{0,15}$/.test(value?.encounterEventId)) {
          event = String(value.encounterEventId);
        }
      }
    } catch { /* Without a readable response the outcome is unconfirmed. */ }
    if (location.pathname === path && document.documentElement.getAttribute(`data-hhr-pending-${request.operation}`) === attempt) {
      window.postMessage({ type: SIGNATURE_RESULT, ...request, event, attempt, accepted, http }, location.origin);
    }
  }

  // A native archive can return the entry or refresh the list. Read only the matching response
  // while a handoff action is pending. A write acknowledgement alone cannot identify an archived row.
  async function checkHandoff(input, method, pending, attempt) {
    try {
      const url = new URL(input, location.origin), episode = episodeOf(location);
      if (!episode || url.origin !== 'https://fichamedicoback.rayensalud.cl' ||
          !/\/shiftChangeObservationEntry(?:\/|$)/i.test(url.pathname)) return;
      const list = method === 'GET';
      const route = /^\/api\/encounter\/entrySummary\/shiftChangeObservationEntry\/(\d+)\/[1-9]\d*$/.exec(url.pathname);
      if (list && route?.[1] !== episode) return;
      const response = await pending;
      if (!response.ok || response.redirected) return;
      const data = await response.clone().json();
      const row = document.querySelector('#shiftChangeObservation [data-hhr-handoff-attempt]');
      if (row?.getAttribute('data-hhr-handoff-attempt') !== attempt || episode !== episodeOf(location)) return;
      const message = el => el.firstElementChild?.lastElementChild?.textContent.trim();
      const text = message(row);
      const rows = row.closest('#shiftChangeObservation').querySelectorAll('[data-hhr-entry-row]');
      if (!text || [...rows].filter(el => message(el) === text).length !== 1) return;
      const matches = (Array.isArray(data) ? data : [data]).filter(item => item?.observation?.trim() === text);
      const entry = matches[0];
      if (matches.length !== 1 || entry.archived !== true || entry.success === false || entry.status === 'error' ||
          ((!list || entry.encounterId != null) && String(entry.encounterId) !== episode)) return;
      window.postMessage({ type:SIGNATURE_RESULT, operation:'handoff', episode, attempt, accepted:true }, location.origin);
    } catch { /* An unreadable or ambiguous result leaves the observation in place. */ }
  }

  window.fetch = function (input, init) {
    const result = fetchBefore.apply(this, arguments);
    const root = document.documentElement;
    const handoff = root?.getAttribute('data-hhr-pending-handoff');
    if (handoff) void checkHandoff(input?.url || input, String(init?.method || input?.method || 'GET').toUpperCase(), result, handoff);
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
