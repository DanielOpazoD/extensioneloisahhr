// Per document, isolated world. Never accept text, identifiers or URLs as dimensions.
(() => {
  'use strict';
  if (globalThis.HhrFichaExperience) return;
  const actions = ['open', 'switch', 'summary', 'tab', 'refresh', 'note', 'orders', 'sign'];
  function create(clock = () => performance.now()) {
    const samples = new Map(actions.map(action => [action, []]));
    function start(action) {
      const rows = samples.get(action);
      if (!rows || document.hidden) return;
      const at = clock();
      let done = false;
      return (outcome = 'complete') => {
        if (done) return;
        done = true;
        const ms = Math.max(0, Math.round(clock() - at));
        const state = !document.hidden && ['complete', 'limit', 'rejected'].includes(outcome) ? outcome : 'interrupted';
        if (rows.length === 100) rows.shift();
        rows.push({ ms, state });
      };
    }
    function snapshot() {
      return Object.fromEntries(Array.from(samples, ([key, rows]) => [key, rows.map(row => ({ ...row }))]));
    }
    return { start, snapshot };
  }
  globalThis.HhrFichaExperience = Object.freeze({ create, ...create() });
})();
