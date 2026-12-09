/**
 * What a template's fields read from the ficha when it is inserted: the date and time on Rapa Nui, and the last
 * vital signs the card «Signos vitales» shows (#vitalSignsEntry: one card per sign, its name in the first paragraph
 * and its value in h5, read on saved pages of both fichas, 28-11-2026). Only what is on screen; nothing is fetched.
 */
(() => {
  'use strict';
  const model = globalThis.HhrNurseTemplatesModel;
  const plain = text => globalThis.HhrSharedUtils.stripAccents(text).toLowerCase()
    .replace(/[º°]/g, '').replace(/₂/g, '2').replace(/[.:]/g, '').replace(/\s+/g, ' ').trim();
  // Eloísa's names (both fichas, and the abbreviations the extension shows) → the template's field.
  const NAMES = new Map(Object.entries({
    'presion': 'PA', 'presion arterial': 'PA', 'pa': 'PA',
    'fre cardiaca': 'FC', 'frec cardiaca': 'FC', 'frecuencia cardiaca': 'FC', 'fc': 'FC',
    'fre respiratoria': 'FR', 'frec respiratoria': 'FR', 'frecuencia respiratoria': 'FR', 'fr': 'FR',
    'saturacion': 'SatO2', 'saturacion o2': 'SatO2', 'sato2': 'SatO2', 'spo2': 'SatO2', 'saturacion de oxigeno': 'SatO2',
    't axilar': 'T', 't ax': 'T', 't': 'T', 'temperatura': 'T', 'temperatura axilar': 'T',
    'hemoglucotest': 'HGT', 'hgt': 'HGT', 'glasgow': 'Glasgow', 'eva': 'EVA',
    'sup oxigeno': 'O2', 'suplemento de oxigeno': 'O2',
  }));
  const ORDER = ['PA', 'FC', 'FR', 'SatO2', 'T', 'HGT', 'Glasgow', 'EVA', 'O2'];
  const LABEL = { SatO2: 'SatO₂', T: 'T°', O2: 'O₂' };

  // The label is the paragraph's own text, without the age Eloísa writes beside it.
  const ownText = el => Array.from(el.childNodes).filter(node => node.nodeType === 3).map(node => node.textContent).join(' ');

  function vitals(root = document) {
    const card = root.getElementById?.('vitalSignsEntry') || root.getElementById?.('vitalSignEntryForm') ||
      root.querySelector?.('#vitalSignsEntry,#vitalSignEntryForm');
    const values = {};
    if (!card) return values;
    for (const tile of card.querySelectorAll('.MuiCardContent-root .MuiCardContent-root')) {
      const name = tile.querySelector(':scope > p');
      const field = name && NAMES.get(plain(ownText(name) || name.textContent));
      if (!field || values[field]) continue;
      const value = Array.from(tile.querySelectorAll('h5'), h5 => h5.textContent.trim()).filter(Boolean).join('')
        .replace(/\s*\/\s*/g, '/');
      if (value && /\d/.test(value)) values[field] = value;
    }
    for (const tile of card.querySelectorAll('[data-hhr-vitals-rescued] [data-hhr-reading="vital-tile"]')) {
      const name = tile.querySelector('[data-hhr-reading="vital-label"]');
      const field = name && NAMES.get(plain(name.textContent));
      if (!field || values[field]) continue;
      const value = (tile.querySelector('[data-hhr-reading="vital-value"]')?.textContent || '').trim().replace(/\s*\/\s*/g, '/');
      if (value && /\d/.test(value)) values[field] = value;
    }
    const line = ORDER.filter(field => values[field]).map(field => (LABEL[field] || field) + ' ' + values[field]).join(' · ');
    if (line) values.signos = line;
    return values;
  }

  const read = (root = document, date = new Date()) => ({ ...model.clock(date), ...vitals(root) });

  globalThis.HhrNurseTemplatesFields = Object.freeze({ read, vitals });
})();
