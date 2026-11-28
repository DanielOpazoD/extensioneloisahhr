/**
 * How fast Eloísa answers this page, for the extension bar: a number and a colour, so the team can see when
 * Eloísa is slow and not blame the extension. The bar has room only for the dot and the seconds; the tooltip and
 * the screen reader say it is Eloísa.
 *
 * It reads what Chrome already times for every request the page makes (Resource Timing): the requests to
 * Eloísa's servers (*.rayensalud.cl) made with fetch or XHR. It sends nothing, changes no request and keeps
 * only durations and when they ended, in memory, for the last few minutes.
 */
(() => {
  'use strict';
  const WINDOW_MS = 3 * 60 * 1000;
  const MAX_SAMPLES = 30;
  const FAST_MS = 1000;
  const SLOW_MS = 3000;
  const LEVELS = {
    none: {title: 'Velocidad de Eloísa', word: 'sin datos'},
    fast: {title: 'Eloísa responde rápido', word: 'rápido'},
    slow: {title: 'Eloísa está lenta', word: 'lento'},
    'very-slow': {title: 'Eloísa está muy lenta', word: 'muy lento'},
  };

  /** An entry of the page's Resource Timing that is an answer of Eloísa, as {at, ms}; otherwise null. */
  function sample(entry, timeOrigin) {
    if (!entry || !['fetch', 'xmlhttprequest'].includes(entry.initiatorType)) return null;
    let host;
    try { host = new URL(entry.name).hostname; } catch { return null; }
    if (!/(^|\.)rayensalud\.cl$/.test(host) || !(entry.duration > 0)) return null;
    return {at: timeOrigin + entry.responseEnd, ms: entry.duration};
  }

  /** The answers of the last minutes: how many, the median, the slowest and what colour that makes. */
  function summarize(samples, now) {
    const recent = samples.filter(item => now - item.at <= WINDOW_MS).slice(-MAX_SAMPLES);
    if (!recent.length) return {level: 'none', count: 0, median: null, slowest: null};
    const sorted = recent.map(item => item.ms).sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    const level = median < FAST_MS ? 'fast' : median < SLOW_MS ? 'slow' : 'very-slow';
    return {level, count: recent.length, median, slowest: sorted[sorted.length - 1]};
  }

  // «0,8 s», «2,4 s», «12 s».
  const seconds = ms => {
    const value = ms / 1000;
    return (value < 10 ? value.toFixed(1).replace('.', ',') : String(Math.round(value))) + ' s';
  };

  /** What the bar shows: the short text, the tooltip and the sentence read by a screen reader. */
  function describe(summary) {
    const level = LEVELS[summary.level];
    if (summary.level === 'none') {
      return {text: '—', title: level.title, note: 'Sin consultas a Eloísa en los últimos 3 minutos.',
        label: 'Velocidad de Eloísa: sin consultas en los últimos 3 minutos.'};
    }
    const answers = summary.count === 1 ? 'la última respuesta' : `las últimas ${summary.count} respuestas`;
    const note = `Mediana de ${answers} (3 min): ${seconds(summary.median)}. La más lenta: ${seconds(summary.slowest)}. ` +
      'Es lo que tardan los servidores de Eloísa y la red en responder a esta página, no la extensión.';
    return {text: seconds(summary.median), title: level.title, note,
      label: `${level.title}: ${seconds(summary.median)} de mediana, ${level.word}.`};
  }

  function render(element, summary) {
    if (!element) return;
    const view = describe(summary);
    element.dataset.speed = summary.level;
    element.dataset.tip = view.title;
    element.dataset.tipNote = view.note;
    element.setAttribute('aria-label', view.label);
    const value = element.querySelector('.speed-value');
    if (value && value.textContent !== view.text) value.textContent = view.text;
  }

  /**
   * Starts timing and calls `onChange(summary)` when an answer arrives and as old ones age out.
   * Returns a function that stops it.
   */
  function watch(onChange, {
    Observer = globalThis.PerformanceObserver, performanceApi = globalThis.performance, now = () => Date.now(),
    setTimer = (callback, ms) => setInterval(callback, ms), clearTimer = id => clearInterval(id),
  } = {}) {
    const samples = [];
    let last = '';
    const update = () => {
      const summary = summarize(samples, now());
      const key = JSON.stringify(summary);
      if (key !== last) { last = key; onChange(summary); }
    };
    const add = entries => {
      for (const entry of entries) {
        const item = sample(entry, performanceApi.timeOrigin);
        if (item) samples.push(item);
      }
      const cutoff = now() - WINDOW_MS;
      while (samples.length && (samples[0].at < cutoff || samples.length > MAX_SAMPLES)) samples.shift();
      update();
    };
    let observer = null;
    try {
      observer = new Observer(list => add(list.getEntries()));
      observer.observe({type: 'resource', buffered: true});
    } catch {
      observer = null;
    }
    update();
    const timer = setTimer(() => add([]), 15000);
    return () => { observer?.disconnect(); clearTimer(timer); };
  }

  globalThis.HhrEloisaSpeed = Object.freeze({WINDOW_MS, FAST_MS, SLOW_MS, sample, summarize, describe, render, watch});
})();
