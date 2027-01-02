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

  const isOriginalOff = () => {
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };

  /** The hours the compact view asks for, or 0 to leave Eloísa's request alone. */
  function chosen(doc = globalThis.document, place = globalThis.location) {
    if (isOriginalOff() || globalThis.HhrEloisaFeaturePolicy?.isModuleEnabledInPage('treatment') === false) return 0;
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
  // scheduledDate is a local wall time without an offset. Compare civil coordinates, not instants.
  const SHIFT_MS = 12 * 60 * 60 * 1000;
  const shiftFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  });
  function shiftStart() {
    const { year, month, day, hour } = Object.fromEntries(shiftFormatter.formatToParts(new Date()).map(p => [p.type, Number(p.value)]));
    return Date.UTC(year, month - 1, day, hour < 8 ? -4 : hour < 20 ? 8 : 20);
  }

  function scheduleTimes(data, encId, limit) {
    const p = data?.pagination;
    const headers = data?.carePlanHeader;
    if (data?.operationResult?.code !== 0 || String(data.carePlan?.encounterId) !== encId || !data.carePlan.id
        || !Array.isArray(data.AssignedCare) || !data.AssignedCare.length || !data.AssignedCare.every(row => row?.id)
        || !Number.isSafeInteger(p?.currentPage) || p.currentPage < 2 || p.currentPage > p.totalPages
        || !Number.isSafeInteger(p.totalItems) || p.totalPages !== Math.ceil(p.totalItems / limit)
        || p.itemsPerPage !== limit || !Array.isArray(headers) || headers.length !== p.itemCount
        || headers.length !== Math.min(limit, p.totalItems - (p.currentPage - 1) * limit)) return null;
    const times = [];
    for (const header of headers) {
      const local = header?.scheduledDate;
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local)) return null;
      const time = Date.parse(local + 'Z');
      if (!Number.isFinite(time) || new Date(time).toISOString() !== local + '.000Z' || (times.length && time <= times.at(-1))) return null;
      times.push(time);
    }
    return times;
  }

  // The automatic page (0) can claim page N but return the previous slice. Ask once for N,
  // exactly as the native pager does. Never merge schedules or advance to another page.
  async function recoverShift(url, encId, data, input, init, fetchBefore, active) {
    const limit = Number(url.searchParams.get('limit'));
    if (!Number.isInteger(limit) || limit < 7 || limit > 14 || !active()) return;
    const times = scheduleTimes(data, encId, limit);
    if (!times) return;
    const start = shiftStart();
    const last = times.at(-1);
    if (last >= start || last < start - 2 * SHIFT_MS) return;
    const { currentPage, totalItems } = data.pagination;
    url.searchParams.set('page', String(currentPage));
    const original = new page.Request(input, init);
    if (original.signal.aborted) return;
    const signal = AbortSignal.any([original.signal, AbortSignal.timeout(2500)]);
    const request = new page.Request(url.href, original);
    const response = await fetchBefore.call(page, request, { method: 'GET', redirect: 'error', signal });
    if (!response.ok || signal.aborted || !active()) return;
    const payload = await response.clone().json();
    const next = scheduleTimes(payload, encId, limit);
    if (!next || next[0] <= last || !next.some(t => t >= start && t < start + SHIFT_MS)
        || payload.pagination.currentPage !== currentPage || payload.pagination.totalItems !== totalItems
        || payload.carePlan.id !== data.carePlan.id || payload.AssignedCare.length !== data.AssignedCare.length
        || !payload.AssignedCare.every((r, i) => r.id === data.AssignedCare[i].id && r.careId === data.AssignedCare[i].careId)
        || signal.aborted || !active() || shiftStart() !== start) return;
    return { response, payload };
  }

  let careRead = 0;
  function observeAssignedCare(rawUrl, input, init, result, fetchBefore) {
    if (isOriginalOff() || page?.document?.documentElement?.dataset?.hhrFichaTheme !== 'compact') return result;
    let url;
    try { url = new URL(String(rawUrl), page.location.href); } catch { return result; }
    const match = ASSIGNED_CARE_PATH.exec(url.pathname);
    const map = globalThis.HhrEloisaMap;
    if (!match || url.origin !== map?.BACKEND) return result;
    const encId = match[1];
    const showAll = url.searchParams.get('showAll') === 'true';
    const read = ++careRead;
    const active = () => read === careRead && !isOriginalOff() && map.episodeOf(page.location) === encId
      && page.document.documentElement.dataset.hhrFichaTheme === 'compact'
      && page.document.getElementById(map.tabIds.plan)?.getAttribute('aria-selected') === 'true';
    const automatic = url.searchParams.size === 3 && url.searchParams.get('page') === '0'
      && url.searchParams.get('showAll') === 'false' && active();
    const observed = result.then(async response => {
      if (isOriginalOff() || !response?.ok || typeof response.clone !== 'function') return response;
      let payload = await response.clone().json();
      if (automatic) {
        const recovered = await recoverShift(url, encId, payload, input, init, fetchBefore, active).catch(() => null);
        if (recovered) ({ response, payload } = recovered);
      }
      if (isOriginalOff()) return response;
      const extracted = extractOtherCareLabels(payload);
      if (extracted && read === careRead) {
        const prev = latestOtherCares?.encId === encId ? latestOtherCares : { encId, active: [], finalized: [] };
        latestOtherCares = { encId, active: extracted.active, finalized: showAll ? extracted.finalized : prev.finalized };
        emitOtherCares();
      }
      return response;
    }).catch(() => automatic ? result : undefined);
    return automatic ? observed : result;
  }

  let planHooksInstalled = false;
  const activatePlanPageSize = () => {
    if (planHooksInstalled || isOriginalOff()) return;
    planHooksInstalled = true;
    if (page?.addEventListener) {
      page.addEventListener(OTHER_CARE_REQUEST, () => { if (!isOriginalOff()) emitOtherCares(); });
      page.addEventListener('message', event => {
        if (event.source === page && event.origin === page.location.origin &&
            event.data?.type === 'HHR_ORIGINAL_MODE_CHANGED' && event.data.off === true) {
          latestOtherCares = null;
        }
      });
    }
    if (page?.fetch && page.XMLHttpRequest) {
      const fetchBefore = page.fetch;
      page.fetch = function (input, init) {
        const method = init?.method || (input instanceof page.Request ? input.method : 'GET');
        if (!/^GET$/i.test(method)) return fetchBefore.call(this, input, init);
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
        const result = fetchBefore.call(this, input, init);
        return observeAssignedCare(requestUrl, input, init, result, fetchBefore);
      };
      const openBefore = page.XMLHttpRequest.prototype.open;
      page.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        return openBefore.call(this, method, /^GET$/i.test(method) ? rewrite(url, chosen(), page.location.href) : url, ...rest);
      };
    }
  };
  if (!isOriginalOff()) {
    activatePlanPageSize();
  } else if (page?.addEventListener) {
    const onEarlyEnable = event => {
      if (event.source === page && event.origin === page.location.origin &&
          event.data?.type === 'HHR_ORIGINAL_MODE_CHANGED' && event.data.off === false) {
        page.removeEventListener('message', onEarlyEnable);
        activatePlanPageSize();
      }
    };
    page.addEventListener('message', onEarlyEnable);
  }
  globalThis.HhrPlanPageSize = Object.freeze({ chosen, rewrite, extractOtherCareLabels });
})();
