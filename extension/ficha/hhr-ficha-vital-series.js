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
  globalThis.HhrFichaVitalSeries = Object.freeze({
    keys, metrics, numeric, number, date, local, instant, parse, stats, confidence, bpWindows, bpDays, shifts, interval, note,
  });
})();
