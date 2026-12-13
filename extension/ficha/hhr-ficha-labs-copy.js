/* Text for a single episode. Abbreviations are for presentation only, never for matching measurements. */
(() => {
  'use strict';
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
    if (series.rounded && n != null) return { result:String(Math.round(n)), n };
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
      const name = abbreviation(s);
      if (!variants.has(name)) variants.set(name, { sections: new Set(), units: new Set() });
      const { sections, units } = variants.get(name);
      sections.add(s.section);
      units.add(s.unit);
      const rank = order.indexOf(name);
      return { s, name, rank: rank < 0 ? order.length : rank };
    }).sort((a, b) => a.rank - b.rank);
    const rows = reports.map(() => []);
    const variables = entries.map(({ s, name, rank }) => {
      const { sections, units } = variants.get(name);
      const label = sections.size > 1 && s.section && !s.serum ? name + ' (' + s.section + ')' : name;
      const unit = ['PCR', 'Trop'].includes(s.short) ? s.unit : '';
      const relative = units.size > 1 && s.unit === '%' ? ' rel.' : '';
      for (const p of s.points) {
        const value = s.short === 'PMN' ? p.result + '%' : p.result;
        rows[p.report].push({ rank, index:p.index, text:[label + relative, value, unit].filter(Boolean).join(' ') });
      }
      const title = units.size > 1 ? label + ' [' + (s.unit || 'sin unidad') + ']' : label;
      const values = [...s.points].sort((a, b) => a.at - b.at).map(p => s.short === 'PMN' ? p.result + '%' : p.result);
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

  function vitalText(rows) {
    if (!rows.length) return '';
    const groups = new Map();
    for (const {meta, text} of rows) {
      if (!groups.has(meta)) groups.set(meta, []);
      groups.get(meta).push(text);
    }
    return [...groups].map(([time, values]) => 'SV' + (time ? ' (' + time + ')' : '') + ': ' + values.join(' · ')).join('\n');
  }

  globalThis.HhrFichaLabCopy = Object.freeze({ prepare, vitalText, describe, format, count, excluded });
})();
