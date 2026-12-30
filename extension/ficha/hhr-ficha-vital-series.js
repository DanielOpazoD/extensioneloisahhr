// A control is never filled from neighbouring rows. Missing, bounded or ambiguous readings stay out of statistics.
(() => {
  'use strict';
  const metrics = ['PAS','PAD','PAM','FC','SatO₂','FR','HGT','Tº oído','Glasgow','EVA','Peso','Talla','IMC','INS','FiO₂'];
  const keys = label => label === 'PA' ? ['PAS','PAD'] : metrics.includes(label) ? [label] : [];
  const precision = key => ['Tº oído','Peso','Talla','IMC','INS'].includes(key) ? 1 : 0;
  const numeric = n => String(n).replace('.',',');
  const number = (key,n) => numeric(key === 'PAM' ? Math.round(n) : n);
  const date = row => row.day + ' ' + row.time;
  const local = row => row.day.split('-').reverse().join('-') + 'T' + row.time.slice(0,5);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone:'Pacific/Easter', hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' });
  function wall(ms) {
    const p = Object.fromEntries(clock.formatToParts(ms).map(({type,value}) => [type, Number(value)]));
    return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);
  }
  // Native history only exposes hospital wall time. Keep the exact instant when supplied by the worker.
  function instant(day,time) {
    const stamp = Date.parse(day.split('-').reverse().join('-') + 'T' + time + 'Z');
    if (!Number.isFinite(stamp)) return NaN;
    const first = stamp + (stamp - wall(stamp));
    const result = first + (stamp - wall(first));
    return wall(result) === stamp ? result : NaN;
  }

  function parse(label,raw) {
    const s = String(raw).trim();
    if (label === 'PA') {
      const pair = /^(\d+)\s*\/\s*(\d+)\s*(?:mm\s*hg)?$/i.exec(s);
      return pair ? { PAS:+pair[1], PAD:+pair[2] } : {};
    }
    if (!metrics.includes(label)) return {};
    const match = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(s);
    if (!match) return {};
    const units = { PAM:'mmhg', PAS:'mmhg', PAD:'mmhg', HGT:'mg/dl', FC:'lpm', FR:'rpm',
      'SatO₂':'%', 'FiO₂':'%', 'Tº oído':'°c', Peso:'kg', Talla:'cm' };
    if (match[2] && match[2].toLowerCase().replaceAll(' ','') !== units[label]) return {};
    const n = Number(match[1].replace(',','.'));
    return Number.isFinite(n) ? { [label]:n } : {};
  }

  // Exact two-tailed Student t (alpha = 0.05, 95% CI) for df = 1..30; Cornish-Fisher for df > 30.
  const tTable = [
    12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.3060, 2.2622, 2.2281,
    2.2010, 2.1788, 2.1604, 2.1448, 2.1314, 2.1199, 2.1098, 2.1009, 2.0930, 2.0860,
    2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555, 2.0518, 2.0484, 2.0452, 2.0423,
  ];
  function tCrit95(df) {
    if (df <= 30) return tTable[df - 1];
    const z = 1.959963984540054, z2 = z * z, z3 = z2 * z, z5 = z3 * z2, z7 = z5 * z2;
    return z + (z3 + z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * z) / (96 * df * df) +
      (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df * df * df);
  }

  function stats(rows,key) {
    const s = globalThis.HhrFichaVitalAnalysis.summary(rows,key,precision(key));
    if (s) s.range = number(key,s.min) + '–' + number(key,s.max);
    return s;
  }

  // Require at least 3 controls for a 95% Student-t CI; smaller samples fall back to observed range.
  function confidence(rows,key) {
    const values = rows.map(r => r[key]).filter(Number.isFinite);
    if (!values.length) return null;
    const factor = 10 ** precision(key);
    const round = v => Math.round(v * factor) / factor;
    const n = values.length;
    const rawMean = values.reduce((sum,v) => sum + v, 0) / n;
    const min = Math.min(...values), max = Math.max(...values);
    const base = { mean:round(rawMean), min, max, range:number(key,min) + '–' + number(key,max), count:n };
    if (n < 3) return { ...base, ci:false, low:null, high:null, margin:null, sd:null };
    const variance = values.reduce((sum,v) => sum + (v - rawMean) ** 2, 0) / (n - 1);
    const sd = Math.sqrt(variance);
    const margin = tCrit95(n - 1) * (sd / Math.sqrt(n));
    return {
      ...base, ci:true,
      low:Math.max(0, round(rawMean - margin)),
      high:round(rawMean + margin),
      margin:round(margin),
      sd:Math.round(sd * 10) / 10,
    };
  }

  const bpKeys = ['PAS','PAD','PAM'];
  const hasBp = row => bpKeys.some(k => Number.isFinite(row[k]));

  function bpWindows(rows,mode,starts) {
    const bp = rows.filter(hasBp);
    if (mode === 'circadian') {
      const day = bp.filter(r => { const t = r.time.slice(0,5); return t >= '07:00' && t < '22:00'; });
      const night = bp.filter(r => { const t = r.time.slice(0,5); return t < '07:00' || t >= '22:00'; });
      return [
        { key:'day', label:'Diurno', span:'07:00–21:59', rows:day },
        { key:'night', label:'Nocturno', span:'22:00–06:59', rows:night },
      ];
    }
    if (mode === 'shifts') {
      const names = ['Madrugada','Mañana','Tarde','Noche'];
      const spans = ['00:00–' + starts[0], starts[0] + '–' + starts[1], starts[1] + '–' + starts[2], starts[2] + '–24:00'];
      const buckets = [[],[],[],[]];
      for (const r of bp) buckets[starts.filter(t => t <= r.time.slice(0,5)).length].push(r);
      return names.map((label,i) => ({ key:'shift-' + i, label, span:spans[i], rows:buckets[i] }));
    }
    return [
      { key:'am', label:'AM', span:'00:00–11:59', rows:bp.filter(r => r.time.slice(0,5) < '12:00') },
      { key:'pm', label:'PM', span:'12:00–23:59', rows:bp.filter(r => r.time.slice(0,5) >= '12:00') },
    ];
  }

  function bpDays(rows) {
    const days = new Map();
    const ordered = [...rows].filter(hasBp).sort((a,b) => b.instant - a.instant);
    for (const r of ordered) {
      if (!days.has(r.day)) days.set(r.day, []);
      days.get(r.day).push(r);
    }
    return [...days.entries()].map(([day,list]) => ({ key:'day-' + day, label:day, span:'', rows:list }));
  }

  const sameBpRows = (a, b) => a.length === b.length && a.every((r, i) => r === b[i]);
  const validBpStarts = list => Array.isArray(list) && list.every((v, i) => v && v > (list[i - 1] || '00:00'));

  function formatCiText(stat) {
    if (!stat) return '';
    if (stat.ci) return `${numeric(stat.mean)} (${numeric(stat.low)}–${numeric(stat.high)})`;
    if (stat.min !== stat.max) return `${numeric(stat.mean)} [${stat.range}]`;
    return numeric(stat.mean);
  }

  function bpRowText(label, span, rows) {
    const bp = (rows || []).filter(hasBp);
    if (!bp.length) return '';
    const statsList = bpKeys.map(k => [k, confidence(bp, k)]).filter(([, s]) => Boolean(s));
    if (!statsList.length) return '';
    const metricsText = statsList.map(([k, s]) => `${k} ${formatCiText(s)}`).join(' · ');
    const meta = [span, `n=${bp.length}`].filter(Boolean).join(', ');
    return `${label} (${meta}): ${metricsText}`;
  }

  function bpSummaryText({
    periodLabel = 'Presión arterial', rows = [], allRows, hours, mode = 'ampm',
    starts = ['06:00', '12:00', '20:00'], includeDaily = false,
  } = {}) {
    const bpVisible = (rows || []).filter(hasBp);
    if (!bpVisible.length) return '';
    const sourceAll = Array.isArray(allRows) && allRows.length ? allRows : rows;
    const bpAll = sourceAll.filter(hasBp);
    const bp24 = interval(sourceAll, 24).filter(hasBp);
    const entries = [{ label: periodLabel, span: '', rows: bpVisible }];
    if (hours !== 24 && bp24.length && !sameBpRows(bp24, bpVisible)) {
      entries.push({ label: 'Últimas 24 h', span: '', rows: bp24 });
    }
    if (hours !== Infinity && bpAll.length && !sameBpRows(bpAll, bpVisible) && !sameBpRows(bpAll, bp24)) {
      entries.push({ label: 'Todo el período', span: '', rows: bpAll });
    }
    if (mode !== 'shifts' || validBpStarts(starts)) {
      for (const w of bpWindows(bpVisible, mode, starts)) {
        if (w.rows.length) entries.push({ label: w.label, span: w.span, rows: w.rows });
      }
    }
    const lines = [`Presión arterial · Promedio (IC 95 %, mmHg) — ${periodLabel}:`];
    let hasRangeOnly = false;
    const pushEntry = entry => {
      const line = bpRowText(entry.label, entry.span, entry.rows);
      if (!line) return;
      if (bpKeys.some(k => { const s = confidence(entry.rows, k); return s && !s.ci && s.min !== s.max; })) hasRangeOnly = true;
      lines.push(`- ${line}`);
    };
    for (const entry of entries) pushEntry(entry);
    if (includeDaily) {
      const days = bpDays(bpVisible);
      if (days.length > 1) {
        lines.push('Por día:');
        for (const day of days) pushEntry(day);
      }
    }
    const notes = [];
    if (hasRangeOnly) notes.push('[mín.–máx.] con 2 controles');
    if (bpAll.some(r => r.estimated && Number.isFinite(r.PAM))) notes.push('PAM incluye valores estimados');
    if (notes.length) lines.push(`Nota: ${notes.join(' · ')}.`);
    return lines.join('\n');
  }

  function shifts(rows,starts) {
    const days = new Map();
    for (const r of rows) {
      if (!Number.isFinite(r.HGT)) continue;
      if (!days.has(r.day)) days.set(r.day,[[],[],[],[],[]]);
      const slots = days.get(r.day);
      slots[starts.filter(t => t <= r.time.slice(0,5)).length].push(r);
      slots[4].push(r);
    }
    return days;
  }

  function interval(rows,hours,from,to) {
    if (hours === Infinity) return [...rows];
    if (!hours) return from && to && from <= to ? rows.filter(r => local(r) >= from && local(r) <= to) : [];
    const end = Math.max(...rows.map(r => r.instant));
    return rows.filter(r => r.instant >= end - hours * 3600000);
  }

  function note(rows,detail) {
    if (!rows.length) return '';
    const ordered = [...rows].sort((a,b) => a.instant - b.instant);
    const lines = [];
    const names = ['PAS','PAD','PAM','FC','FR','SatO₂','HGT','Tº oído','Glasgow','EVA','Peso','Talla','IMC'];
    if (detail || rows.length === 1) {
      for (const row of ordered) {
        const pair = row.paired && Number.isFinite(row.PAS) && Number.isFinite(row.PAD);
        const parts = pair ? ['PA ' + row.PAS + '/' + row.PAD] : [];
        for (const key of names) {
          if (!Number.isFinite(row[key]) || (pair && ['PAS','PAD'].includes(key))) continue;
          parts.push(key + (key === 'PAM' && row.estimated ? ' est.' : '') + ' ' + number(key,row[key]) + (key === 'SatO₂' ? '%' : ''));
        }
        if (row.extras) parts.push(...row.extras);
        if (parts.length) lines.push('SV (' + date(row) + '): ' + parts.join(' · '));
      }
    } else {
      const parts = [];
      for (const key of names) {
        const s = stats(rows,key);
        if (!s) continue;
        const value = s.min === s.max ? number(key,s.min) : 'prom. ' + numeric(s.mean) + ' [' + s.range + ']';
        parts.push(key + ' ' + value + (key === 'SatO₂' ? '%' : ''));
      }
      if (parts.length) lines.push('SV (' + date(ordered[0]) + ' – ' + date(ordered.at(-1)) + '): ' + parts.join(' · '));
      if (rows.some(r => r.estimated && Number.isFinite(r.PAM))) lines.push('La PAM incluye valores estimados.');
    }
    return lines.join('\n');
  }
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

  const safeCssColor = (value, fallback) => {
    const clean = String(value || '').trim();
    return /^[a-zA-Z0-9#(),.%\s/-]{1,48}$/.test(clean) ? clean : fallback;
  };

  const safeAssetUrl = url => (/^(?:chrome-extension:|https:|data:image\/)/i.test(String(url || '').trim()) ? String(url).trim() : '');

  function formatStampNow(now = new Date()) {
    const p = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]));
    return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
  }

  function formatCiCell(stat) {
    if (!stat) return '—';
    const mean = numeric(stat.mean);
    if (stat.ci) return `<strong>${escapeHtml(mean)}</strong> <span>(${escapeHtml(numeric(stat.low))}–${escapeHtml(numeric(stat.high))})</span>`;
    if (stat.min !== stat.max) return `<strong>${escapeHtml(mean)}</strong> <span>[${escapeHtml(stat.range)}]</span>`;
    return `<strong>${escapeHtml(mean)}</strong>`;
  }

  function buildPrintDocument({
    patient, columns, rows, allRows, periodLabel, hours, includeBpSummary = true,
    emittedAt = formatStampNow(), logoUrl = '', palette = {}, scopeNote = '',
  } = {}) {
    const patientName = String(patient?.name || '').replace(/\s+/g, ' ').trim();
    if (!patientName || !Array.isArray(rows) || !rows.length) return '';
    const ordered = [...rows].sort((a, b) => b.instant - a.instant);
    const activeCols = (columns || []).filter(col => ordered.some(r => {
      const val = String(r.cells?.[col.label] ?? '').trim();
      return Boolean(val && !/^[-–—]$/.test(val));
    }));
    const ink = safeCssColor(palette.ink, 'CanvasText');
    const soft = safeCssColor(palette.soft, 'CanvasText');
    const muted = safeCssColor(palette.muted, 'GrayText');
    const accent = safeCssColor(palette.accent, 'CanvasText');
    const line = safeCssColor(palette.line, 'GrayText');
    const band = safeCssColor(palette.band, 'Canvas');
    const surface = safeCssColor(palette.surface, 'Canvas');
    const radius = safeCssColor(palette.radius, '0');
    const safeLogo = safeAssetUrl(logoUrl);
    const titleLabel = String(periodLabel || 'Signos vitales').trim();
    const docTitle = `Signos vitales - ${patientName} - ${titleLabel}`;

    const idFields = [];
    if (patient.idValue) idFields.push([patient.idLabel || 'RUN', patient.idValue]);
    if (patient.age) idFields.push(['Edad', patient.age]);
    if (patient.bed || patient.location) idFields.push(['Ubicación', patient.bed && patient.location && !patient.location.includes(patient.bed)
      ? `${patient.location} · ${patient.bed}` : (patient.location || patient.bed)]);
    if (patient.admission) idFields.push(['Fecha ingreso', patient.admission + (patient.stay ? ` (${patient.stay})` : '')]);
    if (patient.episode) idFields.push(['Episodio', `#${patient.episode}`]);

    const summaryMetrics = [
      ['PAS', 'PA sist.', 'mmHg'], ['PAD', 'PA diast.', 'mmHg'], ['PAM', 'PAM', 'mmHg'],
      ['FC', 'FC', 'lpm'], ['SatO₂', 'SatO₂', '%'], ['FR', 'FR', 'rpm'],
      ['Tº oído', 'Tº', '°C'], ['HGT', 'HGT', 'mg/dL'],
    ];
    const summaryChips = summaryMetrics.map(([key, label, unit]) => {
      const s = stats(ordered, key);
      if (!s) return '';
      const range = s.min !== s.max ? ` (${s.range})` : '';
      return `<span class="chip"><b>${escapeHtml(label)}:</b> ${escapeHtml(numeric(s.mean))} ${escapeHtml(unit)}${escapeHtml(range)}</span>`;
    }).filter(Boolean).join('');

    let bpBlock = '';
    const bpSource = ordered.filter(hasBp);
    if (includeBpSummary && bpSource.length) {
      const allSource = Array.isArray(allRows) && allRows.length ? allRows : ordered;
      const last24 = interval(allSource, 24).filter(hasBp);
      const ampm = bpWindows(bpSource, 'ampm', ['06:00', '12:00', '20:00']);
      const bpRows = [{ label: titleLabel, span: '', rows: bpSource, primary: true }];
      if (hours !== 24 && last24.length) bpRows.push({ label: 'Últimas 24 h', span: '', rows: last24 });
      for (const w of ampm) if (w.rows.length) bpRows.push({ label: w.label, span: w.span, rows: w.rows });
      const trs = bpRows.map(entry => {
        const pas = confidence(entry.rows, 'PAS');
        const pad = confidence(entry.rows, 'PAD');
        const pam = confidence(entry.rows, 'PAM');
        const spanHtml = entry.span ? ` <small>${escapeHtml(entry.span)}</small>` : '';
        return `<tr${entry.primary ? ' class="bp-primary"' : ''}>` +
          `<td><b>${escapeHtml(entry.label)}</b>${spanHtml}</td>` +
          `<td>${formatCiCell(pas)}</td><td>${formatCiCell(pad)}</td><td>${formatCiCell(pam)}</td></tr>`;
      }).join('');
      bpBlock = `<section class="bp-box"><div class="sec-title">Resumen hemodinámico de PA · Promedio e IC 95 % (mmHg)</div>` +
        `<table class="bp-table"><thead><tr><th>Ventana</th><th>PAS</th><th>PAD</th><th>PAM</th></tr></thead>` +
        `<tbody>${trs}</tbody></table>` +
        `<p class="note">IC 95 % calculado por t de Student con ≥ 3 controles; con &lt; 3 controles se informa rango observado [mín.–máx.].</p></section>`;
    }

    let prevDay = '';
    const hasEstimated = ordered.some(r => r.estimated && Number.isFinite(r.PAM));
    const tableHead = `<tr><th class="col-date">Fecha y hora</th>${activeCols.map(c => `<th>${escapeHtml(c.label)}</th>`).join('')}</tr>`;
    const tableBody = ordered.map(row => {
      const sameDay = row.day === prevDay;
      prevDay = row.day;
      const dayCell = `<td class="col-date">${sameDay ? '<span class="same-day">' + escapeHtml(row.day) + '</span>' : '<b>' + escapeHtml(row.day) + '</b>'} ` +
        `<span class="time">${escapeHtml(row.time)}</span></td>`;
      const valueCells = activeCols.map(c => {
        const raw = String(row.cells?.[c.label] ?? '').trim();
        const isEst = c.label === 'PAM' && row.estimated && raw && !/^[-–—]$/.test(raw);
        const text = raw && !/^[-–—]$/.test(raw) ? escapeHtml(raw) + (isEst ? ' <small>est.</small>' : '') : '<span class="dash">—</span>';
        return `<td>${text}</td>`;
      }).join('');
      return `<tr${sameDay ? '' : ' class="day-start"'}>${dayCell}${valueCells}</tr>`;
    }).join('');

    const spanText = `${date(ordered.at(-1))} – ${date(ordered[0])}`;
    const countText = `${ordered.length} ${ordered.length === 1 ? 'control' : 'controles'}`;
    const metaCells = idFields.map(([k, v]) => `<div><span>${escapeHtml(k)}:</span> <b>${escapeHtml(v)}</b></div>`).join('');
    const diagHtml = patient.diagnosis
      ? `<div class="diag"><span>Diagnóstico:</span> <b>${escapeHtml(patient.diagnosis)}</b></div>` : '';
    const footerId = [patientName, patient.idValue].filter(Boolean).join(' · ');

    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(docTitle)}</title><style>
:root{--p-ink:${ink};--p-soft:${soft};--p-muted:${muted};--p-accent:${accent};--p-line:${line};
  --p-band:${band};--p-surface:${surface};--hhr-ficha-radius-small:${radius}}
*{box-sizing:border-box}
body{margin:0;color:var(--p-ink);background:var(--p-surface);font:400 8.8pt/1.35 Inter,system-ui,-apple-system,Arial,sans-serif;
  font-variant-numeric:tabular-nums;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{padding:1mm 0}
.doc-head{display:flex;align-items:center;justify-content:space-between;gap:12pt;padding-bottom:6pt;border-bottom:1.5pt solid var(--p-accent)}
.brand{display:flex;align-items:center;gap:8pt}
.brand img{width:34pt;height:32pt;object-fit:contain}
.brand-name{font-size:10.5pt;font-weight:700;letter-spacing:.02em;color:var(--p-ink)}
.brand-sub{font-size:7.8pt;color:var(--p-soft)}
.doc-meta{text-align:right}
.doc-meta h1{margin:0;font-size:12pt;font-weight:700;color:var(--p-accent)}
.doc-meta .sub{font-size:8pt;color:var(--p-muted);margin-top:2pt}
.patient-card{margin:7pt 0;padding:7pt 9pt;border:1pt solid var(--p-line);border-left:3pt solid var(--p-accent);
  border-radius:var(--hhr-ficha-radius-small);background:var(--p-band)}
.patient-name{font-size:11.8pt;font-weight:700;color:var(--p-ink);margin-bottom:4pt}
.patient-grid{display:flex;flex-wrap:wrap;gap:3pt 16pt;font-size:8.6pt;color:var(--p-soft)}
.patient-grid span,.diag span{color:var(--p-muted)}
.patient-grid b,.diag b{color:var(--p-ink);font-weight:600}
.diag{margin-top:3pt;font-size:8.4pt;color:var(--p-soft)}
.period-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4pt 10pt;margin:5pt 0 6pt;font-size:8.3pt;color:var(--p-soft)}
.period-bar strong{color:var(--p-accent);font-weight:700}
.chips{display:flex;flex-wrap:wrap;gap:4pt 10pt;margin-bottom:7pt;padding:4.5pt 8pt;border:0.75pt solid var(--p-line);
  border-radius:var(--hhr-ficha-radius-small);font-size:8pt}
.chip b{color:var(--p-accent);font-weight:600}
.bp-box{margin:0 0 8pt;break-inside:avoid}
.sec-title{font-size:8.3pt;font-weight:700;color:var(--p-accent);margin-bottom:3pt}
.bp-table{width:100%;border-collapse:collapse;font-size:8.1pt}
.bp-table th,.bp-table td{padding:3pt 6pt;border:0.6pt solid var(--p-line);text-align:center}
.bp-table th:first-child,.bp-table td:first-child{text-align:left}
.bp-table th{background:var(--p-band);color:var(--p-accent);font-weight:700}
.bp-table tr.bp-primary td{background:var(--p-band)}
.bp-table td span,.bp-table td small{color:var(--p-muted);font-size:7.6pt}
.note{margin:3pt 0 0;font-size:7.4pt;color:var(--p-muted)}
.vitals-table{width:100%;border-collapse:collapse;font-size:8.3pt}
.vitals-table thead{display:table-header-group}
.vitals-table th,.vitals-table td{padding:3.5pt 5pt;border-bottom:0.6pt solid var(--p-line);text-align:center;white-space:nowrap}
.vitals-table th{background:var(--p-band);color:var(--p-accent);font-weight:700;border-top:1pt solid var(--p-line);border-bottom:1pt solid var(--p-accent)}
.vitals-table .col-date{text-align:left;padding-left:6pt}
.vitals-table tr{break-inside:avoid}
.vitals-table tr.day-start td{border-top:0.9pt solid var(--p-line)}
.vitals-table tr.day-start td.col-date{background:var(--p-band)}
.vitals-table .same-day{visibility:hidden}
.vitals-table .time{color:var(--p-accent);font-weight:600;margin-left:4pt}
.vitals-table .dash{color:var(--p-muted)}
.vitals-table small{color:var(--p-muted);font-size:7.2pt}
.doc-foot{margin-top:8pt;padding-top:4pt;border-top:0.6pt solid var(--p-line);display:flex;justify-content:space-between;
  font-size:7.4pt;color:var(--p-muted)}
@page{size:letter landscape;margin:10mm}
</style></head><body><div class="sheet">
<header class="doc-head">
  <div class="brand">${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="">` : ''}
    <div><div class="brand-name">HOSPITAL HANGA ROA</div><div class="brand-sub">Servicio de Hospitalizados · Red Salud Oriente</div></div>
  </div>
  <div class="doc-meta">
    <h1>Registro de Signos Vitales</h1>
    <div class="sub">${escapeHtml(titleLabel)} · Emitido ${escapeHtml(emittedAt)} (Rapa Nui)</div>
  </div>
</header>
<section class="patient-card">
  <div class="patient-name">${escapeHtml(patientName)}</div>
  ${metaCells ? `<div class="patient-grid">${metaCells}</div>` : ''}${diagHtml}
</section>
<div class="period-bar">
  <div><strong>Período impreso:</strong> ${escapeHtml(titleLabel)} (${escapeHtml(spanText)})</div>
  <div><strong>${escapeHtml(countText)}</strong>${scopeNote ? ` · ${escapeHtml(scopeNote)}` : ''}</div>
</div>
${summaryChips ? `<div class="chips">${summaryChips}</div>` : ''}
${bpBlock}
<table class="vitals-table"><thead>${tableHead}</thead><tbody>${tableBody}</tbody></table>
${hasEstimated ? '<p class="note">Nota: «est.» indica presión arterial media (PAM) estimada a partir de PAS y PAD.</p>' : ''}
<footer class="doc-foot"><span>${escapeHtml(footerId)}</span><span>Hospital Hanga Roa · Ficha Clínica Eloísa · Hora de Rapa Nui</span></footer>
</div></body></html>`;
  }

  globalThis.HhrFichaVitalSeries = Object.freeze({
    keys, metrics, numeric, number, date, local, instant, parse, stats, confidence, bpWindows, bpDays,
    bpRowText, bpSummaryText, shifts, interval, note, buildPrintDocument,
  });
})();
