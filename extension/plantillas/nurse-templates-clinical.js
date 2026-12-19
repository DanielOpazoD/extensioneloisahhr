/**
 * The clinical fields of the nursing templates (owner, 28-11-2026): signs at a chosen time, the active drugs and
 * the days of each antibiotic, the diagnoses with their CIE-10 code, the nurse's own fields, and the values she
 * changed for one patient. Pure; the service worker extracts with it and the ficha resolves with it.
 *
 * Read in Eloísa's answers (HAR of 28-11-2026, names only):
 * - VITAL_SIGNS forms (encounterFormEntry): metaCampList with stable ids; the time of the measurement is the one the
 *   nurse wrote (SIGNS_FechaHora, «dd-mm-aaaa hh:mm», Rapa Nui).
 * - medicationRequestEntry: virtualMedicalProductName, posology, dose, unitShortName, administrationRoute, isAntimic,
 *   startDateTime (ISO with offset), suspended, finalized, deleted, archived.
 * - diagnosisEntry: name, internalCode (CIE-10), isPrincipal, deleted, archived.
 * Days of a drug count on Rapa Nui's calendar from its first entry in the episode: that day is «día 1».
 */
(root => {
  'use strict';
  const model = root.HhrNurseTemplatesModel;
  const ZONE = 'Pacific/Easter';
  const plain = text => model.plain(text);
  const key = name => plain(name).replace(/[^a-z0-9:@]/g, '');

  const VITALS = Object.freeze({ global_PresArtSent: 'PA', global_PASSent: 'PAS', global_PADSent: 'PAD', global_Pulso: 'FC',
    exa_Fisic_Frecuencia_Respiratoria: 'FR', exa_Fisic_G_SaturacionO2: 'SatO2', global_TempAxilar: 'T', global_EscalaDolorEVA: 'EVA',
    global_Sup_Oxigeno: 'O2' });
  const SIGNS = ['PA', 'FC', 'FR', 'SatO2', 'T', 'HGT', 'Glasgow', 'EVA', 'O2'];
  const SIGN_LABEL = { SatO2: 'SatO₂', T: 'T°', O2: 'O₂' };
  const TIME_FIELDS = ['SIGNS_FechaHora', 'global_FechaHoraSapu'];

  // A wall-clock time on Rapa Nui: «dd-mm-aaaa hh:mm» as written, or an instant with its offset converted there.
  const pad = value => String(value).padStart(2, '0');
  const wallFmt = new Intl.DateTimeFormat('es-CL', {
    timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  function wall(text) {
    const typed = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(String(text ?? '').trim());
    if (typed) {
      const [, day, month, year, hour, minute] = typed;
      return { date: `${day}-${month}-${year}`, time: `${pad(hour)}:${minute}`, order: `${year}${month}${day}${pad(hour)}${minute}` };
    }
    const instant = instantOf(text);
    if (!instant) return null;
    const parts = Object.fromEntries(wallFmt.formatToParts(instant).map(part => [part.type, part.value]));
    return { date: `${parts.day}-${parts.month}-${parts.year}`, time: `${parts.hour}:${parts.minute}`,
      order: `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}` };
  }
  // ISO with offset, or Eloísa's «dd-mm-aaaa h:mm:ss -hh:mm». Without an offset there is no instant (TIME-02).
  function instantOf(text) {
    const value = String(text ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return new Date(value);
    const local = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s+([+-]\d{2}:\d{2})$/.exec(value);
    return local ? new Date(`${local[3]}-${local[2]}-${local[1]}T${pad(local[4])}:${local[5]}:${local[6]}${local[7]}`) : null;
  }
  const dayNumber = date => { const [day, month, year] = date.split('-').map(Number); return Date.UTC(year, month - 1, day) / 86_400_000; };

  // --- What the service worker keeps of Eloísa's answers: only the fields the templates use. ---

  function vitalsFromForms(forms = []) {
    const rows = [];
    for (const form of forms) {
      if (!form || form.deleted || form.archived || String(form.formCodigo || '').toUpperCase() !== 'VITAL_SIGNS') continue;
      const values = {};
      let at = null;
      for (const camp of form.metaCampList || []) {
        const value = String(camp?.value ?? '').trim();
        if (!value) continue;
        if (TIME_FIELDS.includes(camp.id)) at ||= wall(value);
        else if (VITALS[camp.id]) values[VITALS[camp.id]] = value;
      }
      if (!values.PA && values.PAS && values.PAD) values.PA = values.PAS + '/' + values.PAD;
      delete values.PAS; delete values.PAD;
      at ||= wall(form.createDateTime);
      if (at && Object.keys(values).length) rows.push({ ...at, ...values });
    }
    return rows.sort((a, b) => b.order.localeCompare(a.order)).slice(0, 40);
  }

  function medicationsFrom(entries = []) {
    const first = new Map();
    for (const entry of entries) {
      if (!entry || entry.deleted) continue;
      const product = String(entry.virtualMedicalProductId ?? plain(entry.virtualMedicalProductName));
      const start = wall(entry.startDateTime);
      if (start && (!first.has(product) || start.order < first.get(product).order)) first.set(product, start);
    }
    return entries.filter(entry => entry && !entry.deleted && !entry.archived && !entry.suspended && !entry.finalized && entry.virtualMedicalProductName)
      .map(entry => {
        const product = String(entry.virtualMedicalProductId ?? plain(entry.virtualMedicalProductName));
        const detail = String(entry.posology || '').trim() ||
          [entry.dose, entry.unitShortName || entry.unitName, entry.administrationRoute].filter(Boolean).join(' ');
        return { name: String(entry.virtualMedicalProductName).trim(), detail, atb: entry.isAntimic === true, since: first.get(product)?.date || null };
      });
  }

  function diagnosesFrom(rows = []) {
    return rows.filter(row => row && !row.deleted && !row.archived && (row.name || row.description))
      .map(row => ({ name: String(row.name || row.description).trim(), code: String(row.internalCode || '').trim(), principal: row.isPrincipal === true }))
      .sort((a, b) => Number(b.principal) - Number(a.principal));
  }

  // --- What the ficha writes for each field. ---

  // «día N» of a drug: the day of its first entry is día 1.
  function daysOn(since, today) {
    if (!since || !today) return null;
    const days = dayNumber(today) - dayNumber(since) + 1;
    return days >= 1 ? days : null;
  }
  const drugLine = (drug, today) => {
    const day = daysOn(drug.since, today);
    return [drug.name, drug.detail].filter(Boolean).join(' ') + (day ? ` (día ${day})` : '');
  };

  // The measurement a field reads: «@hh:mm» asks for the one nearest that time today (within two hours), otherwise
  // the one chosen at insertion, otherwise the latest.
  function measurement(vitals, { at, chosen, today }) {
    if (at) {
      const target = /^(\d{1,2}):?(\d{2})?$/.exec(at);
      if (!target) return null;
      const minutes = Number(target[1]) * 60 + Number(target[2] || 0);
      const near = vitals.filter(row => row.date === today).map(row => {
        const [hour, minute] = row.time.split(':').map(Number);
        return [row, Math.abs(hour * 60 + minute - minutes)];
      }).filter(([, gap]) => gap <= 120).sort((a, b) => a[1] - b[1]);
      return near[0]?.[0] || null;
    }
    return (chosen && vitals.find(row => row.order === chosen)) || vitals[0] || null;
  }
  const signsLine = row => SIGNS.filter(sign => row?.[sign]).map(sign => (SIGN_LABEL[sign] || sign) + ' ' + row[sign]).join(' · ');

  // The nurse's own fields are templates named «{nombre}»: their text goes where the field is written.
  const ownField = item => /^\{([^{}]{1,24})\}$/.exec(item?.title || '')?.[1] || null;
  function ownFields(items = []) {
    return new Map(items.map(item => [ownField(item), item.body]).filter(([name]) => name).map(([name, body]) => [key(name), body]));
  }
  // One level: an own field may carry the ficha's fields ({PA}), not another own field.
  function expandOwn(body, own) {
    return String(body).replace(/\{([^{}\n]{1,24})\}/g, (whole, name) => own.has(key(name)) ? own.get(key(name)) : whole);
  }

  // name → value, or undefined when the ficha does not show it. A value the nurse changed for this patient wins.
  function resolver({ data = {}, page = {}, overrides = {}, chosen = null, now = new Date() } = {}) {
    const today = model.clock(now).fecha;
    const vitals = data.vitals || [], drugs = data.medications || [], diagnoses = data.diagnoses || [];
    const changed = new Map(Object.entries(overrides).map(([name, value]) => [key(name), value]));
    return name => {
      const full = key(name);
      if (changed.has(full)) return changed.get(full);
      const [base, at] = full.split('@');
      const [field, query] = base.split(':');
      if (field === 'fecha' || field === 'hora') return model.clock(now)[field];
      const sign = SIGNS.find(candidate => key(candidate) === field);
      if (sign || field === 'signos' || field === 'horasignos') {
        const row = measurement(vitals, { at, chosen, today });
        if (field === 'horasignos') return row?.time;
        if (field === 'signos') return row ? signsLine({ ...pick(page), ...row }) : page.signos;
        return row?.[sign] ?? (at ? undefined : page[sign]);
      }
      const principal = diagnoses[0];
      if (field === 'diagnostico') return principal?.name;
      if (field === 'cie10') return principal?.code || undefined;
      if (field === 'diagnosticocie10') return principal && (principal.code ? `${principal.name} (${principal.code})` : principal.name);
      if (field === 'diagnosticos') {
        return diagnoses.length ? diagnoses.map(item => item.code ? `${item.name} (${item.code})` : item.name).join('; ') : undefined;
      }
      const atb = drugs.filter(drug => drug.atb);
      if (field === 'atb') {
        if (!data.medications) return undefined;
        return atb.length ? atb.map(drug => drugLine(drug, today)).join('; ') : 'sin antimicrobianos activos';
      }
      if (field === 'diasatb') return atb.length === 1 ? String(daysOn(atb[0].since, today) ?? '') || undefined : undefined;
      if (field === 'farmacos') return drugs.length ? drugs.map(drug => drugLine(drug, today)).join('; ') : undefined;
      if ((field === 'farmaco' || field === 'dias') && query) {
        const drug = drugs.find(candidate => plain(candidate.name).replace(/[^a-z0-9]/g, '').includes(query));
        if (!drug) return undefined;
        return field === 'farmaco' ? drugLine(drug, today) : String(daysOn(drug.since, today) ?? '') || undefined;
      }
      return undefined;
    };
  }
  const pick = page => Object.fromEntries(SIGNS.filter(sign => page[sign]).map(sign => [sign, page[sign]]));

  // Does the template read signs without saying when? Then the nurse is asked which measurement.
  const asksForTime = body => /\{\s*(?:PA|FC|FR|SatO2|T|EVA|O2|signos|hora-?signos)\s*\}/i.test(String(body));

  // The fields of «Campos de este paciente»: what the nurse may read and change for this patient.
  function patientFields(data = {}) {
    const fields = ['diagnostico', 'cie10', 'diagnostico-cie10', 'diagnosticos', 'ATB', 'farmacos'];
    for (const drug of (data.medications || []).filter(item => item.atb)) {
      fields.push('dias:' + plain(drug.name).split(' ')[0].replace(/[^a-z0-9]/g, ''));
    }
    return [...new Set(fields)];
  }

  root.HhrNurseTemplatesClinical = Object.freeze({ vitalsFromForms, medicationsFrom, diagnosesFrom, daysOn, resolver, ownFields,
    ownField, expandOwn, asksForTime, patientFields, signsLine, wall, key });
})(typeof self !== 'undefined' ? self : globalThis);
