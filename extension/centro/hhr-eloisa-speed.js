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

  const HOST_ALIASES = Object.freeze({
    'fichamedicoback.rayensalud.cl': 'back',
    'fichamedico.rayensalud.cl': 'front',
    'formulariosclinicosback.rayensalud.cl': 'forms',
    'saludteintegrachileapi.rayensalud.cl': 'sti',
    'hospbackend.rayensalud.cl': 'hosp',
  });
  const CATALOG_PATH_RE = /\/api\/core\/|\/bedManagement\/nurseStation\b/i;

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

  const clockFmt = new Intl.DateTimeFormat('es-CL', {timeZone: 'Pacific/Easter', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  const dateFmt = new Intl.DateTimeFormat('es-CL', {timeZone: 'Pacific/Easter', day: '2-digit', month: '2-digit', year: 'numeric'});
  const clock = minute => clockFmt.format(new Date(minute * MINUTE_MS));
  const date = minute => dateFmt.format(new Date(minute * MINUTE_MS));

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

  const fmtMs = ms => (ms < 1000 ? `${Math.round(ms)} ms` : seconds(ms));

  /** Peak concurrent in-flight requests across a bounded list of {start, end} intervals. */
  function peakConcurrency(spans) {
    if (!spans.length) return 0;
    const events = [];
    for (const span of spans) {
      events.push([span.start, 1], [span.end, -1]);
    }
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let active = 0, peak = 0;
    for (const [, delta] of events) {
      active += delta;
      if (active > peak) peak = active;
    }
    return peak;
  }

  /** Formats a strictly 0-PHI route-level network profile for diagnosing load bottlenecks. */
  function profileReport(profile) {
    if (!profile || !profile.totalRequests) return '';
    const protoText = profile.protocols.length ? profile.protocols.join(', ') : 'sin visibilidad cross-origin';
    const lines = [
      'Perfil de red Eloísa (0-PHI, última hora):',
      `- Consultas: ${profile.totalRequests} | Pico simultáneo: ${profile.burstMax} | ` +
        `Duplicadas en vuelo: ${profile.inFlightDuplicates} | Catálogos /api/core/*: ${profile.catalogRequests} | ` +
        `Protocolos: ${protoText}`,
    ];
    if (profile.byTotalMs.length) {
      lines.push('- Top rutas por tiempo acumulado:');
      profile.byTotalMs.slice(0, 12).forEach((row, index) => {
        const dup = row.dups ? ` · dup:${row.dups}` : '';
        lines.push(
          `  ${index + 1}. ${row.route} · ${row.count}× · med ${fmtMs(row.median)} · ` +
            `máx ${fmtMs(row.max)} · total ${fmtMs(row.totalMs)}${dup}`
        );
      });
    }
    if (profile.byCount.length) {
      lines.push('- Top rutas más repetidas:');
      profile.byCount.slice(0, 6).forEach((row, index) => {
        lines.push(`  ${index + 1}. ${row.route} · ${row.count}× · med ${fmtMs(row.median)}`);
      });
    }
    return lines.join('\n');
  }

  /**
   * Starts timing. Calls `onChange(summary)` when an answer arrives and as old ones age out, and keeps the last hour
   * by minute plus a strictly 0-PHI normalized route profile. Returns `{stop, recent, hour, profile}`.
   */
  function watch(onChange = null, {
    Observer = globalThis.PerformanceObserver, performanceApi = globalThis.performance, now = () => Date.now(),
    setTimer = (callback, ms) => setInterval(callback, ms), clearTimer = id => clearInterval(id),
  } = {}) {
    const samples = [], minutes = new Map(), routes = new Map(), protocols = new Set(), spans = [];
    const lastEndByUrl = new Map();
    let totalRequests = 0, inFlightDuplicates = 0, catalogRequests = 0;
    let last = '';
    const update = () => {
      if (!onChange) return;
      const summary = summarize(samples, now());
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
      const cutoff = now() - WINDOW_MS, oldest = Math.floor(now() / MINUTE_MS) - HOUR_MINUTES;
      while (samples.length && (samples[0].at < cutoff || samples.length > MAX_SAMPLES)) samples.shift();
      for (const minute of minutes.keys()) if (minute <= oldest) minutes.delete(minute);
      update();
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
    update();
    // A hidden tab only ages its answers out when it is seen again.
    const timer = setTimer(() => { if (!globalThis.document?.hidden) add([]); }, 15000);
    const seen = () => { if (!globalThis.document?.hidden) add([]); };
    globalThis.document?.addEventListener('visibilitychange', seen);
    return {
      stop: () => { observer?.disconnect(); clearTimer(timer); globalThis.document?.removeEventListener('visibilitychange', seen); },
      recent: () => summarize(samples, now()),
      hour: () => hour(minutes, now()),
      profile,
    };
  }

  // Render only on demand. Do not include these page-local observations in either export.
  function experience(section, page) {
    section.hidden = !page;
    if (!page) return;
    section.replaceChildren();
    const add = (parent, tag, text = '') => {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    };
    add(section, 'h3', 'Experiencia de esta pestaña');
    const labels = {open:'Apertura', switch:'Cambio de ficha', summary:'Volver al resumen', tab:'Otra pestaña',
      refresh:'Actualización', note:'Firma de evolución', orders:'Firma de indicaciones', sign:'Otras firmas'};
    const samples = page.snapshot(), counts = page.counters();
    const table = add(section,'table'), head = table.createTHead().insertRow();
    for (const label of ['Acción','Completas','Mediana','P95']) add(head,'th',label).scope = 'col';
    const body = table.createTBody();
    for (const [key, label] of Object.entries(labels)) {
      const rows = samples[key];
      if (!rows?.length) continue;
      const times = rows.filter(r => r.state === 'complete').map(r => r.ms).sort((a,b) => a-b);
      const row = body.insertRow();
      add(row,'th',label).scope = 'row';
      add(row,'td',times.length);
      add(row,'td',times.length ? fmtMs(median(times)) : '—');
      add(row,'td',times.length >= 20 ? fmtMs(times[Math.ceil(times.length * .95)-1]) : '—');
      const stats = [];
      for (const [state, name] of Object.entries({slow:'Inusuales', limit:'Al límite', interrupted:'Interrumpidas', rejected:'Rechazadas'})) {
        const total = rows.filter(r => state === 'slow' ? r.slow : r.state === state).length;
        if (total) stats.push(name + ' ' + total);
      }
      const waiting = rows.find(r => r.state === 'pending');
      if (waiting) stats.push('En curso ' + fmtMs(waiting.ms));
      if (stats.length) add(body.insertRow(),'td',stats.join(' · ')).colSpan = 4;
    }
    if (!body.rows.length) {
      table.remove();
      add(section,'p','Todavía no hay acciones medidas en esta página.');
    }
    const {cuts,offline,offlineMs,lateReturns,recovered,expired,stalls,cleared,invalidated} = counts;
    if (offline) add(section,'p','Sin conexión en este momento.');
    if (cuts) add(section,'p','Cortes ' + cuts + ' · Sin red (cortes finalizados) ' + fmtMs(offlineMs) + ' · Retornos tardíos ' + lateReturns);
    if (expired || recovered) add(section,'p','Lecturas recuperadas ' + recovered + ' · Esperas vencidas sin red ' + expired);
    if (stalls) add(section,'p','Avisos de carga ' + stalls + ' · Despejados ' + cleared);
    if (invalidated) add(section,'p','Plantillas desconectadas. Recarga la página cuando hayas terminado de editar.');
    add(section,'small','Solo observación · Hasta 100 acciones por tipo desde la última carga. P95 desde 20 completas.');
  }

  /** Every visit to the settings tab reads the accumulated timings from the current page. */
  function mountPanel(panel, timing, cost, copy = text => globalThis.HhrSharedUtils.copyText(text)) {
    panel.innerHTML = '<div class="speed-panel"><p class="speed-recent"></p>' +
      '<section class="speed-experience" hidden></section>' +
      '<div class="speed-head"><h3>Última hora</h3>' +
      '<div class="speed-legend" aria-hidden="true">' +
      '<span class="speed-legend-item"><i data-level="fast"></i>&lt; 1 s</span>' +
      '<span class="speed-legend-item"><i data-level="slow"></i>1–3 s</span>' +
      '<span class="speed-legend-item"><i data-level="very-slow"></i>≥ 3 s</span>' +
      '</div></div><div class="speed-chart"></div>' +
      '<div class="speed-axis"><span>hace 60 min</span><span>ahora</span></div><p class="speed-summary"></p>' +
      '<p class="speed-own"></p><div class="speed-actions">' +
      '<button type="button" class="hhr-center-action hhr-center-action-primary speed-copy" hidden>Copiar resumen</button>' +
      '<button type="button" class="hhr-center-action speed-copy-profile" hidden>Copiar perfil de rutas (0-PHI)</button>' +
      '</div><p class="speed-copied" role="status"></p>' +
      '<small>Medición de esta pestaña. Verde bajo 1 s, ámbar de 1 a menos de 3 s y rojo desde 3 s.</small></div>';
    let report = '', routeText = '';
    const fill = () => {
      experience(panel.querySelector('.speed-experience'), globalThis.HhrFichaExperience);
      const bars = timing.hour(), text = hourReport(bars);
      panel.querySelector('.speed-recent').textContent = describe(timing.recent()).note;
      panel.querySelector('.speed-chart').innerHTML = chart(bars);
      panel.querySelector('.speed-summary').textContent = text.summary;
      // What the extension itself took, measured on this page (centro/hhr-extension-cost.js).
      panel.querySelector('.speed-own').textContent = cost ? cost.describe(cost.page.summary()) : '';
      panel.querySelector('.speed-copy').hidden = !text.report;
      routeText = typeof timing.profile === 'function' ? profileReport(timing.profile()) : '';
      panel.querySelector('.speed-copy-profile').hidden = !routeText;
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
    panel.querySelector('.speed-copy-profile').addEventListener('click', async () => {
      const status = panel.querySelector('.speed-copied');
      try { await copy(routeText); status.textContent = 'Perfil de rutas (0-PHI) copiado al portapapeles.'; } catch {
        status.textContent = 'No se pudo copiar el perfil de rutas.';
      }
    });
    return fill;
  }

  globalThis.HhrEloisaSpeed = Object.freeze({WINDOW_MS, FAST_MS, SLOW_MS, normalizeRoute, sample, summarize, describe,
    watch, hour, hourReport, profileReport, chart, mountPanel});
})();
