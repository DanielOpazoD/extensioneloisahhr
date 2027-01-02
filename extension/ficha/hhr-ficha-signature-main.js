// Observe the native request that follows the user's action. The page keeps its response and
// handles its own writes. Only the outcome, episode and attempt cross to the isolated UI.
(() => {
  'use strict';
  if (globalThis.HhrFichaSignatureMain) return;
  const { episodeOf, pendingWrite, SIGNATURE_RESULT } = globalThis.HhrEloisaMap;
  const fetchBefore = window.fetch;
  const POSITIVE_ID = /^[1-9]\d{0,15}$/;
  const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const idText = value => (value == null ? '' : String(value).trim());
  const payloadOf = obj => (isObject(obj.data) ? obj.data : isObject(obj.result) ? obj.result : null);
  const eventIdsOf = (obj, includeId) => {
    const nested = payloadOf(obj);
    const raw = [
      obj.encounterEventId, obj.enceId,
      nested?.encounterEventId, nested?.enceId,
      ...(includeId ? [obj.id, nested?.id] : []),
    ];
    return raw.map(idText).filter(id => POSITIVE_ID.test(id));
  };
  const episodeConflict = (obj, episode) => {
    const nested = payloadOf(obj);
    return [obj.encounterId, obj.encId, nested?.encounterId, nested?.encId]
      .some(value => value != null && idText(value) !== '' && idText(value) !== episode);
  };
  const explicitFailure = obj => (
    obj.status === 'error' || obj.success === false || obj.ok === false || Boolean(obj.error) ||
    (Number.isInteger(obj.statusCode) && obj.statusCode >= 400)
  );
  const positiveAck = obj => [obj, payloadOf(obj)].filter(Boolean).some(item => (
    item.success === true || item.status === 'success' || item.ok === true ||
    item.confirmed === true || item.isConfirmed === true || item.isSigned === true || item.signed === true
  ));

  async function report(request, attempt, pending) {
    let accepted = false, http = 0;
    const path = location.pathname;
    let event = request.event;
    try {
      const response = await pending;
      http = response.status;
      if (response.ok && !response.redirected) {
        const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
        if (http === 204 && request.operation !== 'stage') {
          accepted = true;
        } else if (!contentType.includes('text/html')) {
          // Eloísa also requires a readable JSON response. Keep explicit errors or ID mismatches as failures.
          const value = await response.clone().json();
          if (value === true) {
            accepted = true;
          } else if ((typeof value === 'number' || typeof value === 'string') && request.operation !== 'stage' && event) {
            accepted = idText(value) === event;
          } else if (isObject(value) && !explicitFailure(value) && !episodeConflict(value, request.episode)) {
            const nested = payloadOf(value);
            if (!nested || !explicitFailure(nested)) {
              const ids = eventIdsOf(value, request.operation !== 'stage');
              const eventConflict = Boolean(event && request.operation !== 'stage' && ids.length && !ids.includes(event));
              if (!eventConflict) {
                accepted = Boolean(
                  positiveAck(value) ||
                  (event && ids.includes(event)) ||
                  (request.operation === 'stage' && ids.length > 0)
                );
                if (accepted && request.operation === 'stage' && !event && ids.length > 0) event = ids[0];
              }
            }
          }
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

  const isOriginalOff = () => {
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };
  const policyApi = globalThis.HhrEloisaFeaturePolicy || null;
  const isPolicyAllowed = () => !policyApi || policyApi.isModuleEnabledInPage('chart') || policyApi.isModuleEnabledInPage('evolution');
  let signatureWatchInstalled = false;
  const installSignatureWatch = () => {
    if (signatureWatchInstalled || !isPolicyAllowed()) return;
    signatureWatchInstalled = true;
    const activeFetch = window.fetch;
    window.fetch = function (input, init) {
      const result = activeFetch.apply(this, arguments);
      if (isOriginalOff()) return result;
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
  };
  if (!isOriginalOff()) {
    installSignatureWatch();
  } else {
    const onModeChange = event => {
      if (event.source !== window || event.origin !== location.origin) return;
      if (event.data?.type !== 'HHR_ORIGINAL_MODE_CHANGED' || event.data.off !== false) return;
      window.removeEventListener('message', onModeChange);
      installSignatureWatch();
    };
    window.addEventListener('message', onModeChange);
  }
  globalThis.HhrFichaSignatureMain = true;
})();
