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

  function stats(rows,key) {
    const s = globalThis.HhrFichaVitalAnalysis.summary(rows,key,precision(key));
    if (s) s.range = number(key,s.min) + '–' + number(key,s.max);
    return s;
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
        const count = s.count === rows.length ? '' : ' (n=' + s.count + ')';
        parts.push(key + ' ' + value + (key === 'SatO₂' ? '%' : '') + count);
      }
      if (parts.length) lines.push('SV (' + date(ordered[0]) + ' – ' + date(ordered.at(-1)) + ', n=' + rows.length + '): ' + parts.join(' · '));
      const count = rows.filter(r => r.estimated && Number.isFinite(r.PAM)).length;
      if (count) lines.push('PAM estimada en ' + count + (count === 1 ? ' control.' : ' controles.'));
    }
    return lines.join('\n');
  }
  globalThis.HhrFichaVitalSeries = Object.freeze({ keys, metrics, numeric, number, date, local, instant, parse, stats, shifts, interval, note });
})();
