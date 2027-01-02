/* Text for a single episode. Abbreviations are for presentation only, never for matching measurements. */
(() => {
  'use strict';
  const presets = [
    ['Hb', /^(hemoglobina|hb)$/], ['RGB', /^(recuento (de )?)?(leucocitos|globulos blancos|rgb)$/],
    ['Na', /^(sodio(?: *\( *na *\))?|na)$/], ['K', /^(potasio(?: *\( *k *\))?|k)$/], ['Creat', /^(creatinina|crea|creat)$/],
    ['BUN', /^(nitrogeno ureico(?: *\( *bun *\))?|bun)$/], ['PCR', /^(proteina c reactiva|pcr)$/], ['Trop', /^troponina\b/],
    ['HCO₃', /^(?:hco3\s*[-−]?(?:\s+actual)?|bicarbonato(?:\s+actual)?(?:\s*\(\s*hco3\s*[-−]?\s*\))?)$/],
    ['Cl', /^(?:cl[-−]?|(?:cloro|cloruros?)(?:\s*\(\s*cl\s*[-−]?\s*\))?)$/],
  ];
  const token = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const number = value => /^[+-]?\d+(?:[.,]\d+)?$/.test(value) && !/^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(value)
    ? Number(value.replace(',', '.')) : null;
  // Display only. The original section/name/unit tuple identifies a series in HHR.
  const isUrea = name => /^(uremia|urea)\b/.test(token(name));
  const hiddenTests = new Set([
    'baciliformes', 'basofilos', 'blastos', 'juveniles', 'mielocitos', 'monocitos', 'promielocitos', 'rdw',
    'recuentohematies', 'recuentodehematies', 'chcm', 'conchbcorpmediachcm', 'hcm', 'hbcorpmediahcm',
    'vcm', 'volcorpmediovcm', 'co2total', 'so2c',
  ]);
  const cleanTitle = text => text.replace(/#\s*nuevo\b/gi, '').replace(/^\s*\+\s*/, '')
    .replace(/\s+/g, ' ').trim().replace(/\bVFG MDRD (HOMBRE|MUJER)\b/gi, (_, sex) => 'VFG MDRD (' + sex.toLowerCase() + ')');
  const sectionNames = new Map([
    ['hemograma', 'Hemograma'], ['bioquimica', 'Bioquímica'], ['gases venosos', 'Gases venosos'],
    ['gases arteriales', 'Gases arteriales'], ['coagulacion', 'Coagulación'], ['general', 'General'],
  ]);
  function sectionLabel(section) {
    const title = cleanTitle(section);
    if (/^(?:crea(?:tinina)?\s*\+\s*)?vfg\s+mdrd\b/i.test(title)) return 'Función renal';
    return sectionNames.get(token(title)) || title;
  }
  const unitLabel = unit => unit.trim().replace(/^o\/o$/i, '%')
    .replace(/^1[0o]\s*\^\s*([36])\s*\/\s*[uµμ]l$/i, (_, power) => power === '3' ? '10³/µL' : '10⁶/µL');
  function displayName(name) {
    const title = cleanTitle(name);
    return sectionNames.get(token(title)) || title
      .replace(/^creatinina\s*\+\s*VFG MDRD\b/i, 'Creatinina · VFG MDRD')
      .replace(/^recuento (?:de )?leucocitos$/i, 'Recuento de leucocitos')
      .replace(/^nitrogeno ureico$/i, 'Nitrógeno ureico').replace(/^proteina c reactiva$/i, 'Proteína C reactiva')
      .replace(/\(\s*(Na|K)\s*\)/g, '($1)');
  }
  const minute = label => label.replace(/(\d{1,2}:\d{2}):\d{2}\b/, '$1');
  function seriesOf({ reports, selected }) {
    const map = new Map(), serum = new Map();
    for (const [report, { at, label, values }] of reports.entries()) {
      const seen = new Set();
      for (const [index, [section, name, unit, result]] of values.entries()) {
        const fields = [section, name, unit];
        const id = JSON.stringify(fields);
        if (!map.has(id)) {
          const title = displayName(name);
          const key = token(title);
          if (isUrea(title) || hiddenTests.has(key.replace(/[^a-z0-9]/g, ''))) continue;
          const preset = presets.find(([_, test]) => test.test(key));
          const view = describe(key, token(section), unitLabel(unit), preset?.[0]);
          if (!view) continue;
          const series = { id, fields, name: view.name || title, section: view.serum ? 'Bioquímica' : sectionLabel(section),
            short: view.name || preset?.[0] || title, points: [], ...view };
          if (view.serum && !serum.has(view.key)) serum.set(view.key, series);
          map.set(id, view.serum ? serum.get(view.key) : series);
        }
        const series = map.get(id);
        const n = number(result);
        if (series.serum) {
          const signature = JSON.stringify([series.unit, n ?? result]);
          if (seen.has(signature)) continue;
          seen.add(signature);
        }
        const point = format(series, result, n);
        series.points.push({ at, label: minute(label), report, index, source:sectionLabel(section), ...point });
      }
    }
    const all = [...new Set(map.values())];
    for (const series of all) {
      const points = series.points.sort((a,b) => b.at - a.at);
      for (const [i,p] of points.entries()) {
        if (points[i-1]?.at === p.at || points[i+1]?.at === p.at) p.simultaneous = true;
      }
    }
    const units = new Map();
    for (const s of all) {
      const name = s.abbr = abbreviation(s);
      if (!units.has(name)) units.set(name,new Set());
      units.get(name).add(s.unit);
    }
    for (const s of all) s.mixedUnits = units.get(s.abbr).size > 1;
    all.sort((a,b) => b.points[0].at - a.points[0].at);
    // A previous shared selection may still contain Uremia. Only show a
    // genuine BUN result in its place, never convert or relabel the value.
    const bun = all.find(s => s.short === 'BUN');
    function resolve(key) {
      if (isUrea(key[1])) return bun;
      const exact = map.get(JSON.stringify(key));
      if (exact || !serum.size) return exact;
      const view = describe(token(key[1]), token(key[0]), unitLabel(key[2]));
      return view?.serum && serum.get(view.key);
    }
    const visible = selected ? [...new Set(selected.map(resolve).filter(Boolean))]
      : presets.map(([name]) => all.find(s => s.short === name)).filter(Boolean);
    const newest = all[0]?.points[0];
    const newestDay = newest && stamp(newest.label)?.day;
    const latestDay = validVitalDay(newestDay) ? newestDay : '';
    if (latestDay) for (const s of visible) {
      const day = stamp(s.points[0].label)?.day;
      if (!validVitalDay(day)) s.earlier = 'Sin fecha';
      else if (day !== latestDay) s.earlier = day.endsWith(latestDay.slice(-4)) ? day.slice(0,5) : day;
    }
    return { all, visible, latestDay };
  }
  function change({ points: [a, b], unit }) {
    if (!unit || !b || a.n == null || b.n == null || a.at === b.at || b.simultaneous || (a.result === b.result && a.n !== b.n)) return '';
    return a.n > b.n ? '↑' : a.n < b.n ? '↓' : '→';
  }

  // These aliases describe a report row only. Never use them to identify a numeric series.
  const reportLabels = new Map([
    ['proteina c reactiva', 'PCR'], ['uremia bun', 'BUN'], ['electrolitos plasmaticos', 'ELP'],
    ['gases venosos', 'GSV'], ['gases arteriales', 'GSA'], ['creatinina', 'CREAT'], ['cretinina', 'CREAT'],
    ['crea', 'CREAT'], ['proteinas totales', 'PROT TOT'], ['perfil hepatico', 'P. HEPÁTICO'],
    ['troponina i', 'TROP I'], ['troponina t', 'TROP T'], ['albumina', 'ALB'], ['hemograma', 'Hemograma'],
    ['glicemia', 'GLU'], ['glucosa', 'GLU'], ['ck total', 'CK'], ['trigliceridos', 'TG'], ['cetonemia', 'Cetonemia'],
  ]);
  function reportLabel(raw) {
    if (excluded(token(raw))) return '';
    const name = raw.replace(/triglic#ridos/gi, 'TG').replace(/#\s*(?:nuevo\b|\d+)?/gi, ' ')
      .trim().replace(/(?:^|\s*\+\s*)VFG\s+MDRD(?:\s*\(?\s*(?:hombre|mujer)\s*\)?)?/gi, ' ')
      .replace(/^[+.\s]+|[+.\s]+$/g, '').replace(/\s+/g, ' ');
    return reportLabels.get(token(name).replace(/\s*[-–]\s*/g, ' ')) || name;
  }

  const order = ['Hg', 'HTO', 'Plaq', 'RGB', 'PCR', 'VHS', 'Creat', 'BUN', 'Na', 'K', 'Cl', 'GOT', 'GPT', 'HCO3'];
  const aliases = [
    ['Hg', /^hb$/], ['HTO', /^(hematocrito|hto|hct)$/], ['Plaq', /^(?:recuento (?:de )?)?plaquetas?$/],
    ['VHS', /^(vhs|velocidad de (?:eritro)?sedimentacion(?: globular)?)$/],
    ['GOT', /^(?:(?:asat|ast)\s*\/\s*)?got$|^(?:asat|ast)$/],
    ['GPT', /^(?:(?:alat|alt)\s*\/\s*)?gpt$|^(?:alat|alt)$/],
    ['HCO3', /^hco[₃3]$/], ['Glu', /^(glucosa|glicemia)$/], ['Lac', /^(lactato|acido lactico)$/],
    ['Ca', /^calcio$/], ['Mg', /^magnesio$/], ['P', /^fosforo$/], ['Alb', /^albumina$/],
    ['FA', /^fosfatasa alcalina$/], ['BT', /^bilirrubina total$/], ['BD', /^bilirrubina directa$/],
    ['TP', /^protrombina$/], ['PCT', /^procalcitonina$/], ['Prot tot', /^proteinas totales$/],
  ];

  const compact = key => key.replace(/[^a-z0-9]/g, '');
  function excluded(key) {
    const name = compact(key);
    const cell = name.replace(/^recuento(?:de)?/, '').replace(/(?:rel(?:ativos)?|abs(?:olutos)?)$/, '');
    return /^(?:veloc(?:idad)?(?:de)?filtr(?:acion)?glomer(?:ular)?|vfgmdrd|tfgmdrd|egfr)/.test(name) ||
      /^(?:vfg|tfg|beecf|hdl|hdlc|chdl|col(?:esterol)?hdl|hdlcolesterol|(?:indice(?:de)?riesgo)?col(?:esterol)?(?:total)?hdl)$/.test(name) ||
      /^(?:eos(?:inofilos)?|seg(?:mentados)?|linf(?:ocitos)?|mono(?:citos)?|baso(?:filos)?|baciliformes)$/.test(cell);
  }

  function describe(key, section, unit, preset) {
    if (excluded(key)) return;
    const name = compact(key);
    if (/^(?:pmn|polimorfonucleares|neutrofilos|neut)(?:rel(?:ativos)?|abs(?:olutos)?)?$/.test(name)) {
      if (unit === '%' && !name.includes('abs')) return { name:'PMN', unit };
      return;
    }
    if (/^triglic(?:e)?ridos$/.test(name)) return { name:'TG', unit };
    if (name === 'cktotal') return { name:'CK', unit };
    // Group only the two serum sources. Never combine urine or a different measurement unit.
    if (/^(?:crea|creat|creatinina)$/.test(name) && /^(?:bioquimica|crea(?:tinina)?vfgmdrd(?:mujer|hombre)?)$/.test(compact(section)) && unit) {
      return { serum:true, unit, key:unit.toLowerCase() === 'mg/dl' ? 'mg/dl' : unit };
    }
    if (/^(?:recuento(?:de)?)?(?:plaquetas?|plaq|plt)$/.test(name)) {
      const scale = /^10³\/[µμu]l$/i.test(unit) || /^10(?:\^9|⁹)\/l$/i.test(unit) ? 1000 : 1;
      const platelets = scale === 1000 || /^(?:cel(?:ulas)?)?\/(?:[µμu]l|mm[³3])$/i.test(unit);
      return { name:'Plaq', platelets, scale, sourceUnit:unit, unit:platelets ? '/µL' : unit };
    }
    return { unit, rounded:preset === 'PCR' || preset === 'HCO₃' || /^(?:hco3|bicarbonato)/.test(name) };
  }

  const count = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  function decimal(n, platelets, rounded) {
    return platelets ? count(n) : String(rounded ? Math.round(n) : n).replace('.', ',');
  }

  function format(series, result, n) {
    if (series.platelets) {
      const match = /^([<>≤≥]=?\s*)?(\d+(?:[.,]\d+)?)$/.exec(result);
      const value = match && Number(match[2].replace(',', '.'));
      if (match && (n != null || match[1]) && Number.isSafeInteger(Math.round(value * series.scale))) {
        const total = Math.round(value * series.scale);
        return { result:(match[1] || '') + count(total), n:match[1] ? null : total };
      }
      // Never present an unconverted ambiguous value as a count per microlitre.
      if (series.scale !== 1 && /\d/.test(result)) return { result:result + ' ' + series.sourceUnit, n:null };
    }
    if (series.rounded && n != null) return { result:decimal(n, false, true), original:result, n };
    return { result, n };
  }

  function abbreviation(series) {
    if (series.short === 'Trop') return series.name.replace(/^troponina\b/i, 'Trop');
    const key = globalThis.HhrSharedUtils.plain(series.short);
    return aliases.find(([, pattern]) => pattern.test(key))?.[0] || series.short;
  }

  // Syslab supplies an island calendar label. Keep it even when the browser is in another time zone.
  function stamp(label) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(label.trim());
    if (!match) return null;
    const [, d, m, y, hh, mm] = match;
    const day = [d.padStart(2, '0'), m.padStart(2, '0'), y].join('-');
    return { day, date: hh ? day + ', ' + hh.padStart(2, '0') + ':' + mm : day };
  }

  function prepare(all, reports) {
    const variants = new Map();
    const entries = all.map(s => {
      const name = s.abbr;
      if (!variants.has(name)) variants.set(name,new Set());
      variants.get(name).add(s.section);
      const rank = order.indexOf(name);
      return { s, name, rank: rank < 0 ? order.length : rank };
    }).sort((a, b) => a.rank - b.rank);
    const rows = reports.map(() => []);
    const variables = entries.map(({ s, name, rank }) => {
      const sections = variants.get(name);
      const label = sections.size > 1 && s.section && !s.serum ? name + ' (' + s.section + ')' : name;
      const unit = s.short === 'PMN' ? '' : s.mixedUnits ? s.unit || '[sin unidad]'
        : ['PCR', 'Trop'].includes(s.short) ? s.unit : '';
      const relative = s.mixedUnits && s.unit === '%' ? ' rel.' : '';
      const groups = new Map();
      for (const p of s.points) {
        const value = s.short === 'PMN' ? p.result + '%' : p.result;
        const origin = p.simultaneous && p.source ? ' (' + p.source + ')' : '';
        if (!groups.has(p.at)) groups.set(p.at,[]);
        groups.get(p.at).push(value + origin);
        rows[p.report].push({ rank, index:p.index, text:[label + relative, value + origin, unit].filter(Boolean).join(' ') });
      }
      const title = s.mixedUnits ? label + ' [' + (s.unit || 'sin unidad') + ']' : label;
      const values = [...groups.values()].reverse().map(group => group.length > 1 ? '[' + group.join(' · ') + ']' : group[0]);
      const description = [s.name, s.serum ? '' : s.section, s.unit].filter(Boolean).join(' · ');
      return {
        label, meta: s.unit, description, search: globalThis.HhrSharedUtils.plain([label, s.short, description].join(' ')),
        text: title + ' ' + values.join(' > '),
      };
    });

    // Keep each original report intact, including separate orders with the same displayed minute.
    const groups = new Map();
    for (const [i, report] of [...reports.entries()].sort((a, b) => a[1].at - b[1].at)) {
      const when = stamp(report.label);
      if (!when) continue;
      const items = rows[i];
      if (!items.length) continue;
      const line = items.sort((a, b) => a.rank - b.rank || a.index - b.index).map(i => i.text).join(' ');
      if (!groups.has(when.day)) groups.set(when.day, []);
      groups.get(when.day).push('Lab HHR (' + when.date + '): ' + line);
    }
    const days = [...groups].reverse().map(([label, lines]) => ({
      label, meta: lines.length === 1 ? '1 informe' : lines.length + ' informes', text: lines.join('\n'),
    }));
    return { variables, days };
  }

  function validVitalDay(day) {
    if (!/^\d{2}-\d{2}-\d{4}$/.test(day)) return false;
    const [d,m,y] = day.split('-').map(Number);
    const date = new Date(Date.UTC(y,m-1,d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m-1 && date.getUTCDate() === d;
  }

  function vitalSelection(rows, total) {
    const stamps = new Set(rows.map(row => row.meta));
    if (rows.some(row => !row.meta || row.meta.includes('sin confirmar'))) return 'Hay horarios sin confirmar';
    return stamps.size > 1 ? 'Varios horarios · ' + stamps.size : rows.length + ' de ' + total;
  }

  function vitalText(rows) {
    if (!rows.length) return '';
    const groups = new Map();
    for (const {meta, text} of rows) {
      if (!groups.has(meta)) groups.set(meta, []);
      groups.get(meta).push(text);
    }
    return [...groups].map(([time, values]) => 'SV' + (time ? ' (' + time + ')' : '') + ': ' + values.join(' · ')).join('\n');
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(label, click, title = label) {
    const btn = Object.assign(el('button', label), { type: 'button', title });
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', click);
    return btn;
  }

  // Only HHR result buttons are isolated. The header, dialogs and editor keep their native focus boundary.
  function resultGrid(open) {
    const host = el('div', '', 'hhr-labs-grid');
    let root;
    try { root = host.attachShadow({ mode: 'open' }); }
    catch { root = host; }
    const body = el('div', '', 'hhr-labs-cells');
    root.append(el('style', `
      .hhr-labs-cells {
        display:contents;
        > button {
          display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between;
          gap:0 4px; text-align:start; min-width:0; overflow-wrap:anywhere; cursor:pointer;
          color:var(--hhr-ficha-action); background:transparent; border:0;
          border-block-start:1px solid var(--hhr-ficha-line-soft);
          padding:2px; min-block-size:var(--hhr-ficha-control-small);
          font:600 var(--hhr-ficha-text-meta)/1.35 var(--hhr-ficha-sans);
          > span[data-day]::after { content:attr(data-day); display:block; font:400 .8em/1.15 var(--hhr-ficha-sans); color:var(--hhr-ficha-muted); }
          &:disabled { cursor:default; color:var(--hhr-ficha-muted); }
          &:enabled:hover, &[aria-expanded="true"] { background:var(--hhr-ficha-action-hover); }
          &:focus-visible { outline:2px solid var(--hhr-ficha-action); outline-offset:-2px; }
          strong {
            color:var(--hhr-ficha-ink); font:700 var(--hhr-ficha-text-body)/1.35 var(--hhr-ficha-sans);
            font-variant-numeric:tabular-nums;
          }
          /* In Evolución (DEC-177) a result reads as a measurement of Signos vitales: its name in the soft ink, its value. */
          @container style(--hhr-lab-context: editor) {
            align-items:center; padding-inline:4px; min-block-size:var(--hhr-ficha-control-small);
            font:400 var(--hhr-ficha-text-meta)/1.35 var(--hhr-ficha-sans); color:var(--hhr-ficha-ink-soft);
            strong { position:relative; padding-inline-end:18px; text-align:end; font:var(--hhr-ficha-font-action); font-variant-numeric:tabular-nums; }
            > span[data-day]::after { font-size:var(--hhr-ficha-text-tag); }
            &[aria-pressed] > span::before { content:""; display:inline-block; inline-size:1.2em; block-size:1em; vertical-align:-.15em; }
            &[aria-pressed="true"] { background:var(--hhr-ficha-action-hover); color:var(--hhr-ficha-action); }
            &[aria-pressed="true"] > span::before { background:currentColor; mask:var(--hhr-icon-check) center / contain no-repeat; }
            .hhr-lab-direction {
              position:absolute; inset-inline-end:0; inset-block:0; display:grid; place-items:center;
              inline-size:var(--hhr-ficha-icon-word); font:var(--hhr-ficha-font-action); color:var(--hhr-ficha-action);
            }
          }
        }
      }
    `), body);
    const cells = new Map();
    function render(series) {
      const keep = new Set(series.map(s => s.id));
      for (const [id, cell] of cells) {
        if (keep.has(id)) continue;
        cell.btn.remove();
        cells.delete(id);
      }
      series.forEach((s, i) => {
        const p = s.points[0];
        const reading = p.simultaneous ? 'Resultados simultáneos' : p.original ?? p.result;
        const title = [s.name, s.section, reading, s.unit, p.label, 'Ver tendencia'].filter(Boolean).join(' · ');
        const value = p.simultaneous ? 'Ver resultados' : s.short === 'PMN' ? p.result + '%' :
          p.result + (s.mixedUnits ? ' ' + (s.unit || '[sin unidad]') : '');
        const trend = change(s);
        let cell = cells.get(s.id);
        if (!cell) {
          const btn = button('', () => {
            if (body.contains(btn) && !btn.disabled) open(cell.series, btn);
          }, title);
          cell = { btn, name: el('span'), number: el('strong') };
          btn.append(cell.name, cell.number);
          cells.set(s.id, cell);
        }
        cell.series = s;
        const { btn, name, number } = cell;
        if (s.earlier !== name.dataset.day) {
          if (s.earlier) name.dataset.day = s.earlier;
          else name.removeAttribute('data-day');
        }
        cell.title = title;
        if (btn.title !== title) btn.setAttribute('aria-label', btn.title = title);
        if (name.textContent !== s.short) name.textContent = s.short;
        if (cell.value !== value || cell.trend !== trend) {
          number.textContent = cell.value = value;
          cell.trend = trend;
          if (trend) number.append(el('span', ' ' + trend, 'hhr-lab-direction'));
        }
        if (btn.disabled) btn.disabled = false;
        if (body.children[i] !== btn) body.insertBefore(btn, body.children[i] || null);
      });
    }
    return {
      host, render,
      disable() { for (const { btn } of cells.values()) btn.disabled = true; },
      mark(picked) {
        for (const [id, { btn, title }] of cells) {
          const label = picked ? title.replace(/Ver tendencia$/, picked.has(id) ? 'Quitar de la selección' : 'Seleccionar') : title;
          if (btn.title !== label) btn.setAttribute('aria-label', btn.title = label);
          if (picked) btn.setAttribute('aria-pressed', String(picked.has(id))); else btn.removeAttribute('aria-pressed');
          btn.removeAttribute('aria-expanded');
        }
      },
    };
  }

  function searchField(label, list) {
    const search = el('input', '', 'hhr-labs-search');
    search.type = 'search';
    search.placeholder = label;
    search.setAttribute('aria-label', search.placeholder);
    search.autocomplete = 'off';
    search.autofocus = true;
    // Keep the search field still as the modal filters down to one or zero rows.
    search.addEventListener('input', () => {
      list.style.minBlockSize = 'min(' + list.offsetHeight + 'px, 50dvh)';
    }, { once: true });
    return search;
  }

  function previewPdf(list, identity, row, base64, current) {
    const bytes = globalThis.HhrSharedUtils.base64ToBytes(base64);
    let prefix = '';
    for (let i = 0, end = Math.min(bytes.length, 1024); i < end; i += 1) prefix += String.fromCharCode(bytes[i]);
    if (!prefix.includes('%PDF-')) throw new Error('PDF inválido');
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const viewer = el('dialog', '', 'hhr-labs-dialog hhr-labs-pdf');
    const kind = row.radiology ? 'radiología' : 'laboratorio';
    viewer.setAttribute('aria-label', 'Informe de ' + kind);
    const frame = el('iframe');
    frame.title = 'PDF de ' + kind;
    const head = el('div', '', 'hhr-labs-head');
    const status = el('div', 'Preparando el informe…', 'hhr-labs-caption');
    status.setAttribute('role', 'status');
    const print = button('Imprimir', () => {
      if (!viewer.open || !current()) return;
      if (frame.contentDocument?.contentType !== 'application/pdf') {
        status.textContent = 'Chrome no pudo cargar el informe en esta pestaña.';
        return;
      }
      try { frame.contentWindow.print(); }
      catch { status.textContent = 'Usa el icono de impresión del visor PDF.'; }
    });
    print.className = 'hhr-labs-print';
    print.disabled = true;
    head.append(el('strong', row.date), print, button('', () => viewer.close(), 'Cerrar PDF'));
    viewer.append(head, el('div', identity, 'hhr-labs-caption'), status);
    list.append(viewer);
    const dispose = () => {
      list.removeEventListener('close', dispose);
      viewer.removeEventListener('close', dispose);
      viewer.remove();
      URL.revokeObjectURL(url);
      if (current()) row.pdf.focus({ preventScroll: true });
    };
    list.addEventListener('close', dispose, { once: true });
    viewer.addEventListener('close', dispose, { once: true });
    frame.addEventListener('load', () => {
      if (!viewer.open || !current()) return;
      status.textContent = '';
      print.disabled = false;
      print.click();
    }, { once: true });
    try {
      frame.src = url;
      viewer.append(frame);
      viewer.showModal();
    } catch (error) {
      dispose();
      throw error;
    }
  }

  globalThis.HhrFichaLabModel = Object.freeze({
    prepare, vitalText, validVitalDay, vitalSelection, seriesOf, change, decimal, token, minute, reportLabel,
    selectionLimit: presets.length, el, button, resultGrid, searchField, previewPdf,
  });
})();
