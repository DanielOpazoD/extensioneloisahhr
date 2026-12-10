// Plan de tratamiento asks Eloísa's server for its schedules seven hours at a time (`limit=7`, read on the
// page on 27-11-2026). In the compact view the hours are a narrow grid, so it asks for as many as the view
// chose: the number the extension writes on the page as `data-hhr-plan-hours` (7 to 14). Eloísa draws
// whatever it receives, its pages and «Ir a Hoy» included. Only those four reads, only their default page
// size, only in the compact ficha: anything else goes out as Eloísa wrote it.
(() => {
  'use strict';
  if (globalThis.HhrPlanPageSize) return;
  const PATH = /^\/api\/carePlan(?:Medication|FreeIndication|AssignedCare|Procedure)\//;
  const ASSIGNED_CARE_PATH = /^\/api\/carePlanAssignedCare\/(\d+)$/;
  const OTHER_CARE_EVENT = 'hhr:care-other-labels';
  const OTHER_CARE_REQUEST = 'hhr:care-other-labels-request';

  /** The hours the compact view asks for, or 0 to leave Eloísa's request alone. */
  function chosen(doc = globalThis.document, place = globalThis.location) {
    const root = doc?.documentElement;
    if (!root || root.dataset.hhrFichaTheme !== 'compact' || !globalThis.HhrEloisaMap.isFicha(place)) return 0;
    const hours = Number(root.dataset.hhrPlanHours);
    return Number.isInteger(hours) && hours > 7 && hours <= 14 ? hours : 0;
  }

  /** The same address with the chosen page size, or the address unchanged. */
  function rewrite(url, hours, base) {
    if (!hours) return url;
    try {
      const parsed = new URL(String(url), base);
      if (!PATH.test(parsed.pathname) || parsed.searchParams.get('limit') !== '7') return url;
      parsed.searchParams.set('limit', String(hours));
      return parsed.toString();
    } catch {
      return url;
    }
  }

  /** Extract the descriptions of «Otro» rows (careId 999) from Eloísa's carePlanAssignedCare payload (DEC-141). */
  function extractOtherCareLabels(payload) {
    const list = Array.isArray(payload?.AssignedCare)
      ? payload.AssignedCare
      : (Array.isArray(payload?.data?.AssignedCare) ? payload.data.AssignedCare : null);
    if (!list) return null;
    const active = [], finalized = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const isOther = Number(item.careId) === 999 || /^otro$/i.test(String(item.care?.name || '').trim());
      if (!isOther) continue;
      let text = String(item.otherText || '').trim();
      if (!text && Array.isArray(item.assignedCareActivityGroup)) {
        for (const group of item.assignedCareActivityGroup) {
          const note = String(group?.notes || '').trim();
          if (note) { text = note; break; }
        }
      }
      (item.programmingEndDatetime ? finalized : active).push(text);
    }
    return { active, finalized };
  }

  const page = globalThis.window;
  let latestOtherCares = null;
  const emitOtherCares = () => {
    if (!latestOtherCares || !page?.dispatchEvent || typeof page.CustomEvent !== 'function') return;
    page.dispatchEvent(new page.CustomEvent(OTHER_CARE_EVENT, {
      detail: {
        encId: latestOtherCares.encId,
        active: latestOtherCares.active.slice(),
        finalized: latestOtherCares.finalized.slice(),
      },
    }));
  };
  const observeAssignedCare = (rawUrl, method, responsePromise) => {
    if (method && !/^GET$/i.test(method)) return;
    let parsed;
    try { parsed = new URL(String(rawUrl), page.location.href); } catch { return; }
    const match = ASSIGNED_CARE_PATH.exec(parsed.pathname);
    if (!match) return;
    const encId = match[1];
    const showAll = parsed.searchParams.get('showAll') === 'true';
    Promise.resolve(responsePromise).then(response => {
      if (!response?.ok || typeof response.clone !== 'function') return;
      return response.clone().json().then(payload => {
        const extracted = extractOtherCareLabels(payload);
        if (!extracted) return;
        const prev = latestOtherCares?.encId === encId ? latestOtherCares : { encId, active: [], finalized: [] };
        latestOtherCares = {
          encId,
          active: extracted.active,
          finalized: showAll ? extracted.finalized : prev.finalized,
        };
        emitOtherCares();
      });
    }).catch(() => {});
  };

  if (page?.addEventListener) {
    page.addEventListener(OTHER_CARE_REQUEST, () => emitOtherCares());
  }
  if (page?.fetch && page.XMLHttpRequest) {
    const fetchBefore = page.fetch;
    page.fetch = function (input, init) {
      const hours = chosen();
      let requestUrl = typeof input === 'string' || input instanceof URL ? String(input) : (input?.url || '');
      if (hours) {
        if (typeof input === 'string' || input instanceof URL) {
          input = rewrite(input, hours, page.location.href);
          requestUrl = String(input);
        } else if (input instanceof page.Request) {
          const next = rewrite(input.url, hours, page.location.href);
          if (next !== input.url) input = new page.Request(next, input);
          requestUrl = next;
        }
      }
      const method = init?.method || (input instanceof page.Request ? input.method : 'GET');
      const result = fetchBefore.call(this, input, init);
      observeAssignedCare(requestUrl, method, result);
      return result;
    };
    const openBefore = page.XMLHttpRequest.prototype.open;
    page.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      return openBefore.call(this, method, rewrite(url, chosen(), page.location.href), ...rest);
    };
  }
  globalThis.HhrPlanPageSize = Object.freeze({ chosen, rewrite, extractOtherCareLabels });
})();
