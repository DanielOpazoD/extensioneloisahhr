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
    ['Seg', /^segmentados$/], ['Linf', /^linfocitos$/], ['Eos', /^eosinofilos$/],
    ['TP', /^protrombina$/], ['PCT', /^procalcitonina$/], ['Prot tot', /^proteinas totales$/],
  ];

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
    const byId = new Map();
    const variables = entries.map(({ s, name, rank }) => {
      const { sections, units } = variants.get(name);
      const label = sections.size > 1 && s.section ? name + ' (' + s.section + ')' : name;
      const unit = ['PCR', 'Trop'].includes(s.short) ? s.unit : '';
      const relative = units.size > 1 && s.unit === '%' ? ' rel.' : '';
      byId.set(s.id, { label: label + relative, unit, rank });
      const title = units.size > 1 ? label + ' [' + (s.unit || 'sin unidad') + ']' : label;
      const values = [...s.points].sort((a, b) => a.at - b.at).map(p => p.result);
      const description = [s.name, s.section, s.unit].filter(Boolean).join(' · ');
      return {
        label, meta: s.unit, description, search: globalThis.HhrSharedUtils.plain([label, s.short, description].join(' ')),
        text: title + ' ' + values.join(' > '),
      };
    });

    // Keep each original report intact, including separate orders with the same displayed minute.
    const groups = new Map();
    for (const report of [...reports].sort((a, b) => a.at - b.at)) {
      const when = stamp(report.label);
      if (!when) continue;
      const items = [];
      for (const [section, name, unit, result] of report.values) {
        const field = byId.get(JSON.stringify([section, name, unit]));
        if (!field) continue;
        items.push({ rank: field.rank, text: [field.label, result, field.unit].filter(Boolean).join(' ') });
      }
      if (!items.length) continue;
      const line = items.sort((a, b) => a.rank - b.rank).map(i => i.text).join(' ');
      if (!groups.has(when.day)) groups.set(when.day, []);
      groups.get(when.day).push('Lab HHR (' + when.date + '): ' + line);
    }
    const days = [...groups].reverse().map(([label, lines]) => ({
      label, meta: lines.length === 1 ? '1 informe' : lines.length + ' informes', text: lines.join('\n'),
    }));
    return { variables, days };
  }

  globalThis.HhrFichaLabCopy = Object.freeze({ prepare });
})();
