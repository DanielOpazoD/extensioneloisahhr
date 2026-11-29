/**
 * What the extension itself costs on Eloísa's page: how long each pass of its view takes, measured with
 * performance.now(). The speed panel of the bar shows it next to Eloísa's own times, so the team can see
 * which side is slow, and so a change that makes the view heavier shows up.
 */
(() => {
  'use strict';
  const WINDOW_MS = 60 * 1000;

  function create({clock = () => performance.now(), now = () => Date.now()} = {}) {
    const passes = [];
    const prune = at => { while (passes.length && at - passes[0].at > WINDOW_MS) passes.shift(); };
    return {
      /** Runs `work` and keeps how long it took. */
      measure(work) {
        const started = clock();
        try {
          return work();
        } finally {
          const at = now();
          passes.push({at, ms: clock() - started});
          prune(at);
        }
      },
      /** The last minute: how many passes, their average and longest, and the share of the minute they took. */
      summary() {
        const at = now();
        prune(at);
        const total = passes.reduce((sum, pass) => sum + pass.ms, 0);
        return {count: passes.length, average: passes.length ? total / passes.length : 0,
          longest: passes.reduce((max, pass) => Math.max(max, pass.ms), 0), share: total / WINDOW_MS};
      },
    };
  }

  /** «Extensión: 12 pasadas en el último minuto, 3 ms cada una (la más larga, 9 ms) · 0,1 % del tiempo.» */
  function describe(summary) {
    if (!summary.count) return 'Extensión: sin trabajo en el último minuto.';
    const ms = value => (value < 10 ? value.toFixed(1).replace('.', ',') : String(Math.round(value))) + ' ms';
    const percent = (summary.share * 100).toFixed(summary.share < 0.01 ? 2 : 1).replace('.', ',');
    const passes = summary.count === 1 ? '1 pasada' : `${summary.count} pasadas`;
    return `Extensión: ${passes} en el último minuto, ${ms(summary.average)} cada una (la más larga, ` +
      `${ms(summary.longest)}) · ${percent} % del tiempo.`;
  }

  globalThis.HhrExtensionCost = Object.freeze({WINDOW_MS, create, describe, page: create()});
})();
