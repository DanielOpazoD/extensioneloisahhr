/**
 * Evolutions of the episode a ficha tab has open, read from Eloísa's history for the reader on the
 * Evolución card. Read only: nothing is stored, and only the fields the reader shows leave the worker.
 *
 * Confirmed on the live page (03-12-2026, DEC-072): Eloísa writes naive evolution timestamps without
 * offset already in Rapa Nui hospital wall time (matching the Resumen card header), while timestamps
 * with an explicit offset (Z or ±HH:MM) convert to Rapa Nui with Intl.
 */
(function (root) {
  'use strict';

  const RAPA_NUI = 'Pacific/Easter';
  /** The windows a reader may ask for, in days. Anything else reads the first. */
  const WINDOWS = Object.freeze([14, 60, 365]);
  const NAIVE_WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

  const text = value => (value == null ? '' : String(value).replace(/\r\n?/g, '\n').trim());
  const list = value => (Array.isArray(value) ? value : []);
  const flag = value => value === true || value === 1 || /^(?:true|1)$/i.test(text(value));
  const pad = value => String(value).padStart(2, '0');

  const formatters = new Map();
  const zoneParts = (zone, instant) => {
    if (!formatters.has(zone)) {
      formatters.set(zone, new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }));
    }
    const parts = {};
    formatters.get(zone).formatToParts(instant).forEach(part => { parts[part.type] = Number(part.value); });
    return parts;
  };
  const zoneOffsetMs = (zone, instant) => {
    const p = zoneParts(zone, instant);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000;
  };
  /** The instant of a wall clock written in `zone`. */
  const zonedInstant = (zone, y, m, d, h, mi, s) => {
    const wall = Date.UTC(y, m - 1, d, h, mi, s);
    const first = wall - zoneOffsetMs(zone, wall);
    return wall - zoneOffsetMs(zone, first);
  };
  /** A time of the history JSON as an instant: Rapa Nui wall time without offset, its own offset otherwise. */
  const instantOf = value => {
    const raw = text(value);
    const naive = NAIVE_WALL_CLOCK.exec(raw);
    if (naive) {
      const [, y, m, d, h, mi, s] = naive.map(Number);
      return zonedInstant(RAPA_NUI, y, m, d, h, mi, s || 0);
    }
    const instant = raw ? Date.parse(raw) : NaN;
    return Number.isFinite(instant) ? instant : null;
  };
  /** The day and the hour the hospital reads for an instant. */
  const hospitalClock = instant => {
    const p = zoneParts(RAPA_NUI, instant);
    return { day: `${pad(p.day)}-${pad(p.month)}-${p.year}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
  };
  // A professional reads as a first name and a first surname, as in the cards of the ficha.
  const authorOf = item => (text(item.HCP_FGN) && text(item.HCP_FFN) ? text(item.HCP_FGN) + ' ' + text(item.HCP_FFN) :
    ['HCP_FGN', 'HCP_NGN', 'HCP_FFN', 'HCP_SFN'].map(key => text(item[key])).filter(Boolean).join(' ')) ||
    text(item.HCP_LEGAL) || text(item.HCP_NAME);

  // Canonical clinical vital sign definitions for rescuing vital signs when Eloísa's summary card is empty (DEC-136).
  const VITAL_DEFS = [
    ['PA', 'Presión arterial', ['presion arterial', 'presion', 'pa', 'p arterial', 'presion art']],
    ['PAS', 'Presión arterial sistólica', ['presion arterial sistolica', 'presion sistolica', 'pa sistolica', 'pas']],
    ['PAD', 'Presión arterial diastólica', ['presion arterial diastolica', 'presion diastolica', 'pa diastolica', 'pad']],
    ['FC', 'Frecuencia cardíaca', ['frecuencia cardiaca', 'fre cardiaca', 'frec cardiaca', 'fc', 'pulso', 'frecuencia de pulso', 'frec pulso']],
    ['FR', 'Frecuencia respiratoria', ['frecuencia respiratoria', 'fre respiratoria', 'frec respiratoria', 'fr']],
    ['SatO2', 'Saturación de oxígeno', [
      'saturacion de oxigeno', 'saturacion o2', 'saturacion de o2', 'saturacion', 'sato2', 'spo2', 'sat o2', 'sat de o2',
    ]],
    ['Tax', 'Temperatura axilar', ['temperatura axilar', 't axilar', 't ax', 'temp axilar', 'temp ax']],
    ['T', 'Temperatura', [
      'temperatura', 'temperatura corporal', 't corporal', 'temperatura rectal', 't rectal',
      'temperatura timpanica', 't timpanica', 'temperatura bucal', 't bucal', 'temp', 't',
    ]],
    ['HGT', 'Hemoglucotest', ['hemoglucotest', 'hgt', 'glicemia capilar', 'glicemia', 'glucemia capilar', 'glucemia']],
    ['Glasgow', 'Glasgow', ['glasgow', 'escala de glasgow', 'escala glasgow', 'gcs']],
    ['O2', 'Suplemento de oxígeno', ['suplemento de oxigeno', 'suplemento oxigeno', 'sup oxigeno', 'sup o2', 'apoyo de oxigeno', 'apoyo o2', 'fio2']],
    ['EVA', 'EVA', ['escala visual analoga eva', 'escala visual analoga', 'escala eva', 'eva', 'dolor', 'escala de dolor', 'escala del dolor', 'ena', 'flacc']],
    ['Peso', 'Peso', ['peso', 'peso corporal', 'peso actual']],
    ['Talla', 'Talla', ['talla', 'estatura', 'longitud']],
    ['IMC', 'IMC', ['imc', 'indice de masa corporal', 'indice masa corporal']],
  ];
  const VITAL_DISPLAY_LABEL = Object.freeze({ SatO2: 'SatO₂', Tax: 'T° ax.', T: 'T°', O2: 'O₂' });
  const VITAL_ORDER = new Map(VITAL_DEFS.map(([k], idx) => [k, idx]));
  const VITAL_ALIAS = new Map();
  for (const [k, full, aliases] of VITAL_DEFS) {
    for (const alias of aliases) VITAL_ALIAS.set(alias, { key: k, label: VITAL_DISPLAY_LABEL[k] || k, full });
  }
  const vitalNameKey = raw => text(raw).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[º°]/g, '').replace(/₂/g, '2').replace(/[.:/-]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const VITAL_SKIP_RE = /^(?:fecha|hora|observacion|comentario|profesional|usuario|nota)/;
  const identifyVital = raw => {
    const key = vitalNameKey(raw);
    if (!key || VITAL_SKIP_RE.test(key)) return null;
    return VITAL_ALIAS.get(key) || null;
  };
  const extractParenUnit = raw => {
    const m = /\(([^()]{1,16})\)\s*$/.exec(text(raw));
    if (!m) return '';
    const u = m[1].trim();
    return /^(?:%|°c|mmhg|lpm|rpm|kg|cm|mg\/dl)$/i.test(u) ? u : '';
  };
  const computePam = (raw, round = true) => {
    const m = /^\s*(\d{2,3})\s*\/\s*(\d{2,3})\b/.exec(text(raw));
    if (!m) return null;
    const sys = Number(m[1]), dia = Number(m[2]);
    if (!(sys >= 40 && sys <= 300 && dia >= 20 && dia <= 200 && sys > dia)) return null;
    const mean = (sys + 2 * dia) / 3;
    return round ? Math.round(mean) : mean;
  };
  const cleanVitalValue = (raw, label) => {
    const v = text(raw).replace(/\s*\/\s*/g, '/').replace(/[.:]+$/, '').trim();
    if (!v || /^[-–—n/a.]+$/i.test(v)) return '';
    const unit = extractParenUnit(label);
    if (unit && /\d/.test(v) && !v.toLowerCase().includes(unit.toLowerCase())) {
      return unit === '%' ? `${v}%` : `${v} ${unit}`;
    }
    return v;
  };
  const PUBLISHED_LABEL_RE = /^(\d{2})-(\d{2})-(\d{4})\s*-\s*(\d{2}:\d{2}(?::\d{2})?)\s*-\s*(.+?)(?:\s*-\s*.+)?$/;
  const parsePublishedLabel = raw => {
    const m = PUBLISHED_LABEL_RE.exec(text(raw));
    if (!m) return { instant: null, author: '' };
    const [, d, mo, y, hm, author] = m;
    const [h, mi, s] = hm.split(':').map(Number);
    return { instant: zonedInstant(RAPA_NUI, Number(y), Number(mo), Number(d), h, mi, s || 0), author: text(author) };
  };
  const mergeVitalRecords = records => {
    const latest = new Map();
    for (const rec of records) {
      if (!rec?.key || !rec.value) continue;
      const prev = latest.get(rec.key);
      if (!prev || (rec.instant ?? -Infinity) > (prev.instant ?? -Infinity)) latest.set(rec.key, rec);
    }
    if (!latest.has('PA') && latest.has('PAS') && latest.has('PAD')) {
      const sys = latest.get('PAS'), dia = latest.get('PAD');
      const sNum = /^\d{2,3}/.exec(sys.value)?.[0], dNum = /^\d{2,3}/.exec(dia.value)?.[0];
      if (sNum && dNum && sys.group === dia.group && Number.isFinite(sys.instant) && sys.instant === dia.instant) {
        const pair = `${sNum}/${dNum}`;
        latest.set('PA', {
          key: 'PA', label: 'PA', full: 'Presión arterial', value: pair, pam: computePam(pair),
          instant: sys.instant, day: sys.day, time: sys.time, author: sys.author,
        });
      }
    }
    if (latest.has('PA')) { latest.delete('PAS'); latest.delete('PAD'); }
    // Never send a raw event or form across the worker boundary.
    return [...latest.values()].map(({group, ...reading}) => reading).sort((a, b) => (VITAL_ORDER.get(a.key) ?? 99) - (VITAL_ORDER.get(b.key) ?? 99));
  };
  // Analysis is opt-in. Only timed, numeric measurements leave the worker; no author or note.
  const analysisValue = value => text(value).replace(/\s*\/\s*/g,'/').replace(/\.$/,'');
  function analysisField(label) {
    const def = identifyVital(label);
    const key = /^(pam|presion (arterial )?media)$/.test(vitalNameKey(label)) ? 'PAM' : def?.key;
    if (!['PA','PAS','PAD','PAM','HGT'].includes(key)) return;
    if (key === 'HGT' && !/^(?:hgt|hemoglucotest|gl[ui]cemia capilar)$/.test(vitalNameKey(label))) return;
    const unit = text(label).match(/[\[(]([^\])]*)[\])]/)?.[1];
    if (unit && !(key === 'HGT' ? /^mg\/dl$/i : /^mm\s*hg$/i).test(unit.trim())) return;
    return { key };
  }

  function samples(records) {
    const times = new Map();
    const put = (row, key, value) => {
      if (!(key in row)) row[key] = value;
      else if (row[key] !== value) row[key] = null; // Conflicting observations at the same instant.
    };
    for (const { key, value, instant, day, time, group } of records) {
      if (!Number.isFinite(instant)) continue;
      const measure = key === 'HGT' ? /^(\d+(?:[.,]\d+)?)\s*(?:mg\/dl)?$/i : /^(\d+(?:[.,]\d+)?)\s*(?:mm\s*hg)?$/i;
      const pair = key === 'PA' && /^(\d{2,3})\/(\d{2,3})\s*(?:mm\s*hg)?$/i.exec(value);
      const match = key !== 'PA' && measure.exec(value);
      if (!pair && !match) continue;
      if (!times.has(instant)) times.set(instant, { stamp:day.split('-').reverse().join('-') + 'T' + time, pairs:new Map() });
      const row = times.get(instant);
      if (!row.pairs.has(group)) row.pairs.set(group, {});
      const parts = row.pairs.get(group);
      if (pair) {
        put(parts, 'PAS', Number(pair[1]));
        put(parts, 'PAD', Number(pair[2]));
      } else {
        const n = Number(match[1].replace(',', '.'));
        if (!Number.isFinite(n)) continue;
        put(key === 'PAS' || key === 'PAD' ? parts : row, key, n);
      }
    }
    const output = [];
    for (const row of times.values()) {
      for (const parts of row.pairs.values()) {
        if ('PAS' in parts) put(row, 'PAS', parts.PAS);
        if (!Number.isInteger(parts.PAS) || !Number.isInteger(parts.PAD)) continue;
        const pam = computePam(parts.PAS + '/' + parts.PAD, false);
        if (pam !== null) put(row, 'computed', pam);
      }
      const { stamp, PAS, HGT } = row;
      const estimated = !('PAM' in row) && Number.isFinite(row.computed) && Number.isFinite(PAS);
      const PAM = estimated ? row.computed : row.PAM;
      if ([PAS, HGT, PAM].some(Number.isFinite)) output.push({ stamp, PAS, HGT, PAM, estimated });
    }
    return output;
  }

  // One control per clinical instant. Combine PAS and PAD only within their own form and timestamp.
  function controlsOf(records) {
    const groups = new Map();
    for (const record of records) {
      const { instant, group, value } = record;
      if (!Number.isFinite(instant) || !/^[−+<>≤≥-]?\s*\d/.test(value)) continue;
      if (!groups.has(instant)) groups.set(instant,new Map());
      const forms = groups.get(instant);
      if (!forms.has(group)) forms.set(group,[]);
      forms.get(group).push(record);
    }
    const controls = [];
    for (const [instant, forms] of groups) {
      const unique = new Map();
      const add = (map,item) => {
        if (!map.has(item.key)) map.set(item.key,item);
        else if (map.get(item.key)?.value !== item.value) map.set(item.key,null);
      };
      for (const form of forms.values()) {
        const items = new Map();
        for (const record of form) add(items,record);
        for (const item of mergeVitalRecords([...items.values()])) add(unique,item);
      }
      const values = [];
      for (const item of unique.values()) {
        if (!item || item.key === 'PAM') continue;
        const { key, label, value, pam } = item;
        const reading = { key, label, value };
        if (key === 'PA') {
          const reported = /^(\d+(?:[.,]\d+)?)\s*(?:mm\s*hg)?$/i.exec(unique.get('PAM')?.value || '');
          if (!reported && !unique.has('PAM') && Number.isFinite(pam)) reading.estimated = true;
          reading.pam = reported ? Math.round(Number(reported[1].replace(',','.'))) : unique.has('PAM') ? null : pam;
        }
        values.push(reading);
      }
      if (values.length) controls.push({ instant, ...hospitalClock(instant), values });
    }
    return controls.sort((a,b) => b.instant - a.instant);
  }
  function controlField(label) {
    const def = identifyVital(label);
    if (!def || ['PA','PAS','PAD','HGT'].includes(def.key)) {
      const field = analysisField(label);
      if (!field) return;
      return def || {key:'PAM',label:'PAM'};
    }
    return def;
  }

  const projectVitals = (rawHistory, analysis = false, controls = false) => {
    const field = analysis ? analysisField : controls ? controlField : identifyVital;
    const records = [];
    for (const event of list(rawHistory)) {
      if ([event?.ARCHIVED,event?.IS_CROSSED_OUT,event?.archived,event?.deleted].some(flag)) continue;
      for (const item of list(event && event.vitalSignObsResume)) {
        if (!item || flag(item.ARCHIVED) || flag(item.IS_CROSSED_OUT) || flag(item.archived) || flag(item.deleted)) continue;
        const def = field(item.LABEL || item.PARAMETER || item.NAME);
        const value = def && (analysis ? analysisValue(item.VALUE) : cleanVitalValue(item.VALUE, item.LABEL));
        if (!def || !value) continue;
        const instant = instantOf(item.PUBLISH_DATE || item.PUBLISH_DATETIME || event.publishDatetime);
        records.push({
          group:event, key: def.key, label: def.label, full: def.full, value,
          pam: def.key === 'PA' ? computePam(value) : null,
          instant, ...(instant === null ? { day: '', time: '' } : hospitalClock(instant)),
          author: authorOf(item),
        });
      }
      for (const item of list(event && event.evaluationInstrumentsResume)) {
        if (!item || flag(item.ARCHIVED) || flag(item.IS_CROSSED_OUT) || flag(item.archived) || flag(item.deleted)) continue;
        if (!/signos?\s*vitales/i.test(text(item.FORM_NAME))) continue;
        const def = field(item.LABEL);
        const value = def && (analysis ? analysisValue(item.VALUE) : cleanVitalValue(item.VALUE, item.LABEL));
        if (!def || !value) continue;
        const parsed = parsePublishedLabel(item.PUBLISH_DATE_HCP_NAME);
        const instant = parsed.instant ?? instantOf(((analysis || controls) && item.PUBLISH_DATE) || event.publishDatetime);
        records.push({
          group:event, key: def.key, label: def.label, full: def.full, value,
          pam: def.key === 'PA' ? computePam(value) : null,
          instant, ...(instant === null ? { day: '', time: '' } : hospitalClock(instant)),
          author: authorOf(item) || parsed.author,
        });
      }
    }
    return analysis ? samples(records) : controls ? controlsOf(records) : mergeVitalRecords(records);
  };
  const projectVitalForms = (rawForms, analysis = false, controls = false) => {
    const field = analysis ? analysisField : controls ? controlField : identifyVital;
    const records = [];
    for (const form of list(rawForms)) {
      if (!form || flag(form.deleted) || flag(form.archived)) continue;
      const baseInstant = instantOf(form.startDateTime || form.createDateTime || form.timestamp);
      for (const camp of list(form.metaCampList)) {
        if (!camp || [camp.deleted,camp.archived,camp.ARCHIVED,camp.IS_CROSSED_OUT].some(flag)) continue;
        const def = field(camp.label);
        const value = def && (analysis ? analysisValue(camp.value) : cleanVitalValue(camp.value, camp.label));
        if (!def || !value) continue;
        const instant = instantOf(camp.createDatetime) ?? baseInstant;
        records.push({
          group:form, key: def.key, label: def.label, full: def.full, value,
          pam: def.key === 'PA' ? computePam(value) : null,
          instant, ...(instant === null ? { day: '', time: '' } : hospitalClock(instant)),
          author: '',
        });
      }
    }
    return analysis ? samples(records) : controls ? controlsOf(records) : mergeVitalRecords(records);
  };

  /** The evolutions of a history report, the latest first. A note read twice is listed once. */
  const project = rawHistory => {
    const notes = [];
    const seen = new Set();
    for (const event of list(rawHistory)) {
      for (const item of list(event && event.evolutionResume)) {
        const note = item ? text(item.OBE_NOTES) : '';
        if (!note) continue;
        const id = text(item.id);
        const instant = instantOf(item.OBE_PUBLISH_DATETIME || event.publishDatetime);
        const key = id || `${instant}|${note}`;
        if (seen.has(key)) continue;
        seen.add(key);
        notes.push({
          id, instant, ...(instant === null ? { day: '', time: '' } : hospitalClock(instant)),
          role: text(item.HCPR_NAME), author: authorOf(item), note,
          amended: flag(item.OBE_AMENDED), crossedOut: flag(item.IS_CROSSED_OUT), archived: flag(item.ARCHIVED),
        });
      }
    }
    // A note without a readable time closes the list: it is never placed by guesswork.
    return notes.sort((a, b) => (b.instant ?? -Infinity) - (a.instant ?? -Infinity));
  };

  // The sender authorizes the request. Check the returned envelope and its children
  // independently before projection drops episode fields or triggers the forms fallback.
  function belongsToEpisode(rows, encId, fields) {
    const valid = row => row && typeof row === 'object' && !Array.isArray(row) && !root.HhrClinicalSource.conflicts(row, encId);
    return Array.isArray(rows) && rows.every(row => valid(row) && fields.every(field =>
      row[field] == null || (Array.isArray(row[field]) && row[field].every(valid))));
  }

  // Called only after the worker verifies the active nursing episode. Never return note text here.
  async function readScaleSummary(encId, info, patient, readJson) {
    const { status, data } = await readJson({
      info, path: '/api/encounter/' + encodeURIComponent(encId) + '/getPatientEncounterHistoryReportServer/false/0/0/-14',
      cache: 'no-store', dedupe: false, timeoutMs: 15000, timeoutMessage: 'No se pudo verificar el historial.',
    });
    if (status === 204) return root.HhrScaleHistory.summary([], patient);
    if (status !== 200 || !belongsToEpisode(data, encId, ['evolutionResume'])) return null;
    return root.HhrScaleHistory.summary(project(data), patient);
  }

  const create = ({ authorize, resolveSession, readJson, encounterOf, timeoutMs = 15_000 } = {}) => {
    if (![authorize, resolveSession, readJson, encounterOf].every(dependency => typeof dependency === 'function')) {
      throw new Error('No se pudo inicializar la lectura de evoluciones.');
    }
    const handle = async (message, sender) => {
      const encId = text(message && message.encId);
      if (!/^[1-9]\d{0,15}$/.test(encId)) return { error: 'El episodio clínico no es válido.' };
      // Only the tab that has this episode open reads its notes. The address is the tab's own, which the
      // browser keeps: Eloísa goes from the list to a ficha without loading a page, and the address of the
      // script that asks stays the one of the list (read on the page 26-11-2026: every reader opened that
      // way was refused).
      const open = sender && encounterOf((sender.tab && sender.tab.url) || sender.url);
      if (!sender || sender.frameId !== 0 || open !== encId ||
          !(await authorize(sender, encId))) {
        return { error: 'Las evoluciones no fueron autorizadas para el episodio de esta pestaña.', errorCode: 'episode_not_authorized' };
      }
      const days = WINDOWS.includes(message.lookbackDays) ? message.lookbackDays : WINDOWS[0];
      const session = await resolveSession({ sender });
      if (session.error) return { error: session.error, errorCode: 'session_required' };
      // One fresh read on an ambiguous signature. Never infer success from a different note.
      if (message.verifyEvent != null) {
        const event = text(message.verifyEvent);
        const unknown = { verified:false };
        if (!/^[1-9]\d{0,15}$/.test(event)) return unknown;
        const historyEventId = row => {
          const explicit = text(row && row.encounterEventId);
          const alias = text(row && row.enceId);
          if (explicit && alias && explicit !== alias) return '';
          return explicit || alias || text(row && row.id);
        };
        try {
          const result = await readJson({
            info: session.info, path: '/api/encounter/' + encId + '/getPatientEncounterHistoryReportServer/false/0/0/-2',
            cache:'no-store', dedupe:false, timeoutMs:Math.min(6000, timeoutMs), timeoutMessage:'Firma pendiente de verificación.',
          });
          if (result.status !== 200 || !belongsToEpisode(result.data,encId,['evolutionResume'])) return unknown;
          const rows = result.data.filter(row => historyEventId(row) === event);
          if (rows.length !== 1) return unknown;
          if (message.requireNote === false) {
            const row = rows[0];
            if ([row.ARCHIVED, row.IS_CROSSED_OUT, row.archived, row.deleted].some(flag)) return unknown;
            return { verified:true, encId, event, note:'' };
          }
          if (rows[0].evolutionResume?.length !== 1) return unknown;
          const [note] = project(rows);
          if (!note || note.instant == null || note.archived || note.amended || note.crossedOut) return unknown;
          return { verified:true, encId, event, note:note.note };
        } catch { return unknown; }
      }
      const analysis = message.vitalAnalysis === true;
      const controls = !analysis && message.vitalControls === true;
      const vitalFallbackOnly = !analysis && !controls && message.vitalFallback === true;
      const wantVitals = Boolean(message && message.includeVitals);
      const readLegacyVitalForms = async () => {
        const hcpId = text(session.info && (session.info.healthCarePractitionerId || session.info.hcpId)) || '0';
        try {
          const fb = await readJson({
            info: session.info,
            path: `/api/encounter/entrySummary/encounterFormEntry/${encodeURIComponent(encId)}/2/VITAL_SIGNS/${encodeURIComponent(hcpId)}`,
            timeoutMs: Math.min(timeoutMs, 8_000), timeoutMessage: 'Tiempo de espera agotado consultando signos vitales.',
          });
          if (fb?.status === 204) return [];
          if (fb?.status !== 200 || !belongsToEpisode(fb.data,encId,['metaCampList'])) throw new Error('Formulario no verificable');
          return projectVitalForms(fb.data, analysis, controls);
        } catch (error) {
          if (analysis || controls || vitalFallbackOnly) throw error;
          return null;
        }
      };
      if (vitalFallbackOnly) {
        try {
          const formVitals = await readLegacyVitalForms();
          return { ok: true, encId, days, vitals: formVitals, vitalsSource: formVitals?.length ? 'vital-forms' : '' };
        } catch (error) {
          return {
            error: error && error.kind === 'http'
              ? 'El servidor de Ficha Médico respondió HTTP ' + error.status + '.'
              : 'No se pudieron consultar los signos vitales en Ficha Médico.',
            errorCode: error?.message === 'Formulario no verificable' ? 'invalid_response' : undefined,
          };
        }
      }
      try {
        const result = await readJson({
          info: session.info,
          path: `/api/encounter/${encodeURIComponent(encId)}/getPatientEncounterHistoryReportServer/false/0/0/-${days}`,
          timeoutMs, timeoutMessage: 'Tiempo de espera agotado consultando Ficha Médico.',
        });
        const older = WINDOWS[WINDOWS.indexOf(days) + 1] || null;
        if ((analysis || controls || wantVitals) && result.status !== 204 && (result.status !== 200 ||
            !belongsToEpisode(result.data,encId,['vitalSignObsResume','evaluationInstrumentsResume','evolutionResume']))) {
          return {error:'Historial no verificable.', errorCode:'invalid_response'};
        }
        if (analysis || controls) {
          const history = projectVitals(result.data, analysis, controls);
          const rows = history.length ? history : await readLegacyVitalForms();
          if (controls) return { ok:true, encId, days, older, controls:rows };
          return { ok:true, encId, days, rows, now:hospitalClock(Date.now()) };
        }
        if (result.status === 204) {
          if (!wantVitals) return { ok: true, encId, days, older, notes: [] };
          return { ok: true, encId, days, older, notes: [], vitals: [], vitalsSource: '', vitalsFallbackPending: true };
        }
        if (!Array.isArray(result.data)) return { error: 'El historial clínico no es verificable.' };
        const notes = project(result.data);
        if (!wantVitals) return { ok: true, encId, days, older, notes };
        const historyVitals = projectVitals(result.data);
        return {
          ok: true, encId, days, older, notes, vitals: historyVitals,
          vitalsSource: historyVitals.length ? 'history' : '',
          vitalsFallbackPending: !historyVitals.length,
        };
      } catch (error) {
        // A failed read is not «no evolutions»: the reader says it failed.
        return { error: error && error.kind === 'http' ? 'El servidor de Ficha Médico respondió HTTP ' + error.status + '.' :
          'No se pudieron leer las evoluciones de Ficha Médico.' };
      }
    };
    return Object.freeze({ handle });
  };

  const api = Object.freeze({ create, readScaleSummary, project, projectVitals, projectVitalForms, windows: WINDOWS });
  root.HhrFichaEvolutionNotes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
