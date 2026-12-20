/**
 * Lightweight eager Resource Timing collector for Eloísa requests (*.rayensalud.cl).
 *
 * Keeps only strictly 0-PHI durations and normalized route profiles in memory for the last hour.
 * Runs with ZERO idle timers unless an explicit `onChange` subscriber is passed; chart/report UI
 * loads on demand from `centro/hhr-eloisa-speed-panel.js` inside the deferred `center` bundle.
 */
(() => {
  'use strict';
  const WINDOW_MS = 3 * 60 * 1000;
  const MAX_SAMPLES = 30;
  const FAST_MS = 1000;
  const SLOW_MS = 3000;
  const MINUTE_MS = 60 * 1000;
  const HOUR_MINUTES = 60;

  const HOST_ALIASES = Object.freeze({
    'fichamedicoback.rayensalud.cl': 'back',
    'fichamedico.rayensalud.cl': 'front',
    'formulariosclinicosback.rayensalud.cl': 'forms',
    'saludteintegrachileapi.rayensalud.cl': 'sti',
    'hospbackend.rayensalud.cl': 'hosp',
  });
  const CATALOG_PATH_RE = /\/api\/core\/|\/bedManagement\/nurseStation\b/i;

  const median = values => {
    const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const levelOf = ms => (ms < FAST_MS ? 'fast' : ms < SLOW_MS ? 'slow' : 'very-slow');

  /** Normalizes a Rayen URL into a strictly 0-PHI route key (no query string, no IDs/UUIDs/tokens). */
  function normalizeRoute(rawUrl) {
    let parsed;
    try { parsed = new URL(String(rawUrl || '')); } catch { return null; }
    if (!/(^|\.)rayensalud\.cl$/.test(parsed.hostname)) return null;
    const host = HOST_ALIASES[parsed.hostname] || parsed.hostname.split('.')[0];
    const cleanPath = parsed.pathname.split('/').map(seg => {
      if (!seg) return '';
      if (/\d/.test(seg) || seg.length >= 24 || /%[0-9a-f]{2}/i.test(seg) || /[^a-zA-Z0-9._-]/.test(seg)) {
        return 'N';
      }
      return seg;
    }).join('/').slice(0, 96);
    return `${host}:${cleanPath || '/'}`;
  }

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
    const med = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    return {level: levelOf(med), count: recent.length, median: med, slowest: sorted[sorted.length - 1]};
  }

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

  /** Peak concurrent in-flight requests across a bounded list of {start, end} intervals. */
  function peakConcurrency(spans) {
    if (!spans.length) return 0;
    const events = [];
    for (const span of spans) events.push([span.start, 1], [span.end, -1]);
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let active = 0, peak = 0;
    for (const [, delta] of events) {
      active += delta;
      if (active > peak) peak = active;
    }
    return peak;
  }

  /**
   * Starts passive Resource Timing collection. Only schedules a 15 s aging timer when `onChange` is provided;
   * otherwise prunes lazily on `recent()` / `hour()` reads so idle tabs burn zero timer wakeups.
   */
  function watch(onChange = null, {
    Observer = globalThis.PerformanceObserver, performanceApi = globalThis.performance, now = () => Date.now(),
    setTimer = (callback, ms) => setInterval(callback, ms), clearTimer = id => clearInterval(id),
  } = {}) {
    const samples = [], minutes = new Map(), routes = new Map(), protocols = new Set(), spans = [];
    const lastEndByUrl = new Map();
    let totalRequests = 0, inFlightDuplicates = 0, catalogRequests = 0;
    let last = '';
    const hasSubscriber = typeof onChange === 'function';

    const prune = currentNow => {
      const cutoff = currentNow - WINDOW_MS;
      const oldest = Math.floor(currentNow / MINUTE_MS) - HOUR_MINUTES;
      while (samples.length && (samples[0].at < cutoff || samples.length > MAX_SAMPLES)) samples.shift();
      for (const minute of minutes.keys()) if (minute <= oldest) minutes.delete(minute);
    };

    const update = currentNow => {
      if (!hasSubscriber) return;
      const summary = summarize(samples, currentNow);
      const key = JSON.stringify(summary);
      if (key !== last) { last = key; onChange(summary); }
    };

    const recordRoute = (entry, item) => {
      const route = normalizeRoute(entry.name);
      if (!route) return;
      totalRequests += 1;
      if (CATALOG_PATH_RE.test(route)) catalogRequests += 1;
      if (entry.nextHopProtocol) protocols.add(String(entry.nextHopProtocol));
      const start = Number.isFinite(entry.startTime) ? entry.startTime : Math.max(0, entry.responseEnd - item.ms);
      const end = Number.isFinite(entry.responseEnd) ? entry.responseEnd : start + item.ms;
      spans.push({start, end});
      if (spans.length > 250) spans.shift();
      const prevEnd = lastEndByUrl.get(entry.name);
      const overlapped = Number.isFinite(prevEnd) && start < prevEnd;
      if (overlapped) inFlightDuplicates += 1;
      lastEndByUrl.set(entry.name, Math.max(prevEnd || 0, end));
      if (lastEndByUrl.size > 160) lastEndByUrl.delete(lastEndByUrl.keys().next().value);
      let stat = routes.get(route);
      if (!stat) {
        if (routes.size >= 120) routes.delete(routes.keys().next().value);
        stat = {route, count: 0, totalMs: 0, max: 0, dups: 0, durations: []};
        routes.set(route, stat);
      }
      stat.count += 1;
      stat.totalMs += item.ms;
      if (item.ms > stat.max) stat.max = item.ms;
      if (overlapped) stat.dups += 1;
      if (stat.durations.length >= 80) stat.durations.shift();
      stat.durations.push(item.ms);
    };

    const add = entries => {
      for (const entry of entries) {
        const item = sample(entry, performanceApi.timeOrigin);
        if (!item) continue;
        samples.push(item);
        recordRoute(entry, item);
        const minute = Math.floor(item.at / MINUTE_MS), values = minutes.get(minute) || [];
        if (values.length < 200) values.push(item.ms);
        minutes.set(minute, values);
      }
      const currentNow = now();
      prune(currentNow);
      update(currentNow);
    };

    const profile = () => {
      const rows = [...routes.values()].map(stat => ({
        route: stat.route,
        count: stat.count,
        median: median(stat.durations),
        max: stat.max,
        totalMs: stat.totalMs,
        dups: stat.dups,
      }));
      return {
        totalRequests,
        burstMax: peakConcurrency(spans),
        inFlightDuplicates,
        catalogRequests,
        protocols: [...protocols].sort(),
        byTotalMs: [...rows].sort((a, b) => b.totalMs - a.totalMs),
        byCount: [...rows].sort((a, b) => b.count - a.count || b.totalMs - a.totalMs),
      };
    };

    let observer = null;
    try {
      observer = new Observer(list => add(list.getEntries()));
      observer.observe({type: 'resource', buffered: true});
    } catch {
      observer = null;
    }
    if (hasSubscriber) update(now());
    const seen = () => { if (!globalThis.document?.hidden) add([]); };
    const timer = hasSubscriber ? setTimer(seen, 15000) : null;
    if (hasSubscriber) globalThis.document?.addEventListener('visibilitychange', seen);

    return {
      stop: () => {
        observer?.disconnect();
        if (timer !== null) clearTimer(timer);
        if (hasSubscriber) globalThis.document?.removeEventListener('visibilitychange', seen);
      },
      recent: () => {
        const currentNow = now();
        prune(currentNow);
        return summarize(samples, currentNow);
      },
      hour: () => {
        const currentNow = now();
        prune(currentNow);
        return hour(minutes, currentNow);
      },
      profile,
    };
  }

  globalThis.HhrEloisaSpeed = Object.freeze({
    WINDOW_MS, FAST_MS, SLOW_MS, median, normalizeRoute, sample, summarize, hour, watch,
  });
})();
