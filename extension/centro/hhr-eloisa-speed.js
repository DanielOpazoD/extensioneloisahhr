/**
 * How fast Eloísa answers this page, shown in the speed tab in Centro HHR settings.
 *
 * It reads what Chrome already times for every request the page makes (Resource Timing): the requests to
 * Eloísa's servers (*.rayensalud.cl) made with fetch or XHR. It sends nothing, changes no request and keeps
 * only durations and when they ended, in memory, for the last hour.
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

  /** Words and times for the recent median. */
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

  const MINUTE_MS = 60 * 1000;
  const HOUR_MINUTES = 60;
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const levelOf = ms => ms < FAST_MS ? 'fast' : ms < SLOW_MS ? 'slow' : 'very-slow';

  /** The last hour, one bar per minute from the oldest to now: how many answers, their median and the slowest. */
  function hour(minutes, now) {
    const current = Math.floor(now / MINUTE_MS);
    return Array.from({length: HOUR_MINUTES}, (_, index) => {
      const minute = current - HOUR_MINUTES + 1 + index, values = minutes.get(minute) || [];
      if (!values.length) return {minute, count: 0, median: null, max: null, level: 'none'};
      const middle = median(values);
      return {minute, count: values.length, median: middle, max: Math.max(...values), level: levelOf(middle)};
    });
  }

  const clock = minute => new Intl.DateTimeFormat('es-CL', {timeZone: 'Pacific/Easter', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23'}).format(new Date(minute * MINUTE_MS));
  const date = minute => new Intl.DateTimeFormat('es-CL', {timeZone: 'Pacific/Easter', day: '2-digit', month: '2-digit',
    year: 'numeric'}).format(new Date(minute * MINUTE_MS));

  /** What the hour says, in a sentence for the panel and in one to paste in a report to Rayen. */
  function hourReport(bars) {
    const active = bars.filter(bar => bar.count);
    if (!active.length) return {summary: 'Sin consultas a Eloísa en la última hora.', report: ''};
    const slow = active.filter(bar => bar.level === 'very-slow').length;
    const worst = active.reduce((a, b) => b.max > a.max ? b : a);
    const typical = median(active.map(bar => bar.median));
    const slowText = slow === 1 ? '1 minuto' : `${slow} minutos`;
    const summary = `Mediana por minuto: ${seconds(typical)} · ${slowText} sobre ${SLOW_MS / 1000} s · ` +
      `La más lenta: ${seconds(worst.max)} a las ${clock(worst.minute)}.`;
    const report = `Velocidad de Eloísa medida en un equipo del hospital, ${date(active[0].minute)} ` +
      `${clock(active[0].minute)}–${clock(active[active.length - 1].minute)}: mediana por minuto ${seconds(typical)}; ` +
      `${slow} de ${active.length} minutos con mediana sobre ${SLOW_MS / 1000} s; ` +
      `respuesta más lenta ${seconds(worst.max)} a las ${clock(worst.minute)}.`;
    return {summary, report};
  }

  /** The hour as bars: height by the minute's median (6 s fills it), colour by its level, a tick when empty. */
  function chart(bars) {
    const width = 240, height = 56, step = width / bars.length, top = 6000;
    const y = ms => height - Math.min(ms, top) / top * height;
    const columns = bars.map((bar, index) => {
      const x = (index * step + 0.5).toFixed(1), w = (step - 1).toFixed(1);
      if (!bar.count) return `<rect class="speed-bar" data-level="none" x="${x}" y="${height - 1}" width="${w}" height="1"/>`;
      const barTop = Math.min(y(bar.median), height - 2);
      return `<rect class="speed-bar" data-level="${bar.level}" x="${x}" y="${barTop.toFixed(1)}" width="${w}" ` +
        `height="${(height - barTop).toFixed(1)}"/>`;
    }).join('');
    const line = ms => `<line class="speed-limit" x1="0" x2="${width}" y1="${y(ms)}" y2="${y(ms)}"/>`;
    return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">` +
      line(FAST_MS) + line(SLOW_MS) + columns + '</svg>';
  }

  /**
   * Starts timing. Calls `onChange(summary)` when an answer arrives and as old ones age out, and keeps the last hour
   * by minute. Returns `{stop, hour}`.
   */
  function watch(onChange = null, {
    Observer = globalThis.PerformanceObserver, performanceApi = globalThis.performance, now = () => Date.now(),
    setTimer = (callback, ms) => setInterval(callback, ms), clearTimer = id => clearInterval(id),
  } = {}) {
    const samples = [], minutes = new Map();
    let last = '';
    const update = () => {
      if (!onChange) return;
      const summary = summarize(samples, now());
      const key = JSON.stringify(summary);
      if (key !== last) { last = key; onChange(summary); }
    };
    const add = entries => {
      for (const entry of entries) {
        const item = sample(entry, performanceApi.timeOrigin);
        if (!item) continue;
        samples.push(item);
        const minute = Math.floor(item.at / MINUTE_MS), values = minutes.get(minute) || [];
        if (values.length < 200) values.push(item.ms);
        minutes.set(minute, values);
      }
      const cutoff = now() - WINDOW_MS, oldest = Math.floor(now() / MINUTE_MS) - HOUR_MINUTES;
      while (samples.length && (samples[0].at < cutoff || samples.length > MAX_SAMPLES)) samples.shift();
      for (const minute of minutes.keys()) if (minute <= oldest) minutes.delete(minute);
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
    // A hidden tab only ages its answers out when it is seen again.
    const timer = setTimer(() => { if (!globalThis.document?.hidden) add([]); }, 15000);
    const seen = () => { if (!globalThis.document?.hidden) add([]); };
    globalThis.document?.addEventListener('visibilitychange', seen);
    return {
      stop: () => { observer?.disconnect(); clearTimer(timer); globalThis.document?.removeEventListener('visibilitychange', seen); },
      recent: () => summarize(samples, now()),
      hour: () => hour(minutes, now()),
    };
  }

  /** Every visit to the settings tab reads the accumulated timings from the current page. */
  function mountPanel(panel, timing, cost, copy = text => navigator.clipboard.writeText(text)) {
    panel.innerHTML = '<div class="speed-panel"><p class="speed-recent"></p><h3>Última hora</h3><div class="speed-chart"></div>' +
      '<div class="speed-axis"><span>hace 60 min</span><span>ahora</span></div><p class="speed-summary"></p>' +
      '<p class="speed-own"></p><button type="button" class="hhr-center-action speed-copy" hidden>Copiar resumen</button>' +
      '<p class="speed-copied" role="status"></p>' +
      '<small>Medición de esta pestaña. Verde bajo 1 s, ámbar de 1 a menos de 3 s y rojo desde 3 s.</small></div>';
    let report = '';
    const fill = () => {
      const bars = timing.hour(), text = hourReport(bars);
      panel.querySelector('.speed-recent').textContent = describe(timing.recent()).note;
      panel.querySelector('.speed-chart').innerHTML = chart(bars);
      panel.querySelector('.speed-summary').textContent = text.summary;
      // What the extension itself took, measured on this page (centro/hhr-extension-cost.js).
      panel.querySelector('.speed-own').textContent = cost ? cost.describe(cost.page.summary()) : '';
      panel.querySelector('.speed-copy').hidden = !text.report;
      panel.querySelector('.speed-copied').textContent = '';
      panel.tabIndex = text.report ? -1 : 0;
      report = text.report;
    };
    panel.querySelector('.speed-copy').addEventListener('click', async () => {
      const status = panel.querySelector('.speed-copied');
      try { await copy(report); status.textContent = 'Copiado. Puedes pegarlo en el reporte a Rayen.'; } catch {
        status.textContent = 'No se pudo copiar: ' + report;
      }
    });
    return fill;
  }

  globalThis.HhrEloisaSpeed = Object.freeze({WINDOW_MS, FAST_MS, SLOW_MS, sample, summarize, describe, watch, hour, hourReport,
    chart, mountPanel});
})();
