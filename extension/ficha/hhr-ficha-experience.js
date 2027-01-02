// Per document, isolated world. Never accept text, identifiers or URLs as dimensions.
(() => {
  'use strict';
  if (globalThis.HhrFichaExperienceLifecycle || globalThis.HhrFichaExperience) return;
  const actions = ['open', 'switch', 'summary', 'tab', 'refresh', 'note', 'orders', 'sign'];
  // Retrospective signal only. Never shorten a timeout or start a request from a percentile.
  function unusual(rows, ms) {
    if (ms < 1000) return false;
    const times = rows.filter(row => row.state === 'complete').map(row => row.ms);
    if (times.length < 20) return false;
    const p95 = times.sort((a,b) => a-b)[Math.ceil(times.length * .95)-1];
    return ms > p95 + Math.max(500, p95 / 2);
  }

  function create(clock = () => performance.now()) {
    const samples = new Map(actions.map(action => [action, []]));
    const counts = { stalls:0, cleared:0, invalidated:0, expired:0, recovered:0, cuts:0, offlineMs:0, lateReturns:0 };
    const count = key => {
      if (Object.hasOwn(counts, key)) counts[key]++;
    };
    const pending = new Map();
    let disconnectedAt = null, expiredAtStart = 0;
    function offline() {
      if (disconnectedAt !== null) return;
      disconnectedAt = clock();
      expiredAtStart = counts.expired;
      counts.cuts++;
    }
    function online() {
      if (disconnectedAt === null) return;
      counts.offlineMs += Math.max(0, Math.round(clock() - disconnectedAt));
      if (counts.expired > expiredAtStart) counts.lateReturns++;
      disconnectedAt = null;
    }
    let generation = 0;
    function interrupt() { generation++; }
    function start(action) {
      const rows = samples.get(action);
      if (!rows || document.hidden) return;
      const at = clock(), initial = generation;
      const token = { at };
      pending.set(action, token);
      let done = false;
      return (outcome = 'complete') => {
        if (done) return;
        done = true;
        if (pending.get(action) === token) pending.delete(action);
        const ms = Math.max(0, Math.round(clock() - at));
        const state = initial === generation && !document.hidden && ['complete', 'limit', 'rejected'].includes(outcome) ? outcome : 'interrupted';
        const slow = state === 'complete' && unusual(rows, ms);
        if (rows.length === 100) rows.shift();
        rows.push(slow ? { ms, state, slow } : { ms, state });
      };
    }
    function snapshot() {
      const result = Object.fromEntries(Array.from(samples, ([key, rows]) => [key, rows.map(row => ({ ...row }))]));
      for (const [key, {at}] of pending) result[key].push({ ms:Math.round(clock() - at), state:'pending' });
      return result;
    }
    return { start, snapshot, count, interrupt, offline, online, counters: () => ({
      ...counts, offline:disconnectedAt !== null
    }) };
  }

  let events = null;
  function setActive(active) {
    if (active === Boolean(events)) return;
    if (!active) {
      events.abort();
      events = null;
      globalThis.HhrFichaExperience.interrupt();
      delete globalThis.HhrFichaExperience;
      return;
    }
    const page = create();
    events = new AbortController();
    const { signal } = events;
    if (navigator.onLine === false) page.offline();
    window.addEventListener('offline', page.offline, { signal });
    window.addEventListener('online', page.online, { signal });
    // Untrusted page signals update aggregate display counts only. Never take action on them.
    for (const key of ['expired','recovered']) document.addEventListener('hhr:summary-' + key, () => page.count(key), { signal });
    document.addEventListener('visibilitychange', page.interrupt, { signal });
    globalThis.HhrFichaExperience = Object.freeze({ create, ...page });
  }

  // The loading stage measures the first opening at document_start. The shared theme observer takes over at document_end.
  globalThis.HhrFichaExperienceLifecycle = Object.freeze({ setActive });
  let theme = globalThis.HhrFichaThemes?.cached?.();
  if (!theme) {
    const isOff = globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage
      ? globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage()
      : (() => {
          try {
            if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
            const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
            return c !== 'compact' && c !== 'balanced' && c !== 'reading';
          } catch { return true; }
        })();
    theme = isOff ? 'off' : 'compact';
  }
  setActive(theme !== 'off');
})();
