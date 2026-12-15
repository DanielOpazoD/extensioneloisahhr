/** Read-only candidate. Validate the wire rows BEFORE filtering can turn a failure into []. */
(function (root) {
  'use strict';

  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = value => typeof value === 'string' && Boolean(value.trim());
  const records = (rows, accept = () => true) => {
    if (!Array.isArray(rows)) return false;
    for (const row of rows) if (!record(row) || !accept(row)) return false;
    return true;
  };

  // Never infer an episode from the bed. Older sources do not echo an episode at all.
  const conflicts = (row, encId, fecha) =>
    ['encId', 'encounterId'].some(key => row[key] !== undefined && String(row[key]) !== String(encId)) ||
    (fecha !== undefined && ['fecha', 'censusDate'].some(key => row[key] !== undefined && row[key] !== fecha));
  const list = ({ status, data }, encId, accept) =>
    status === 200 && records(data, row => !conflicts(row, encId) && (!accept || accept(row)));

  // Signed content and timestamps are validated by the HHR domain parser. Never drop a
  // malformed or contradictory duplicate before it can invalidate the whole alert set.
  const alerts = (response, encId) => {
    const seen = new Map();
    return list(response, encId, row => {
      if (!['archived', 'deleted', 'isSigned', 'endDateTime', 'deletedDateTime'].some(key => key in row)) return false;
      const key = row.guid || row.id;
      if (key == null) return row.archived === true || row.deleted === true || row.isSigned === false;
      const previous = seen.get(String(key));
      if (previous && JSON.stringify(row) !== JSON.stringify(previous)) return false;
      seen.set(String(key), row);
      return true;
    });
  };

  const invalid = () => ({ error: 'El historial llegó incompleto.', errorCode: 'invalid_response' });
  const activity = ['evolutionResume', 'shiftChangeResume', 'pharmaPerformedActivityResume'];
  const measurement = row => text(row.VALUE) || Number.isFinite(row.VALUE);
  // Eloísa interleaves explicitly untitled text with measurements. ORDER and
  // DATA_NRO describe the row, never the variable. Do not guess from its value.
  const untitled = row => typeof row.LABEL === 'string' && !row.LABEL.trim() &&
    row.PARAMETER == null && row.NAME == null && Number.isInteger(row.ORDER) &&
    Number.isInteger(row.DATA_NRO) && text(row.PUBLISH_DATE) && text(row.VALUE) && /\p{L}/u.test(row.VALUE);
  const externalScale = row => /braden|downton/i.test(row.FORM_NAME);
  const vitalForm = row => /signos?\s*vitales/i.test(row.FORM_NAME);

  // A single text attachment can accompany several measurements in the same
  // observation. Never export it, count it as staffing or use it to prove absence.
  const accompaniesVitals = (notes, measurements) => {
    const groups = new Map();
    for (const note of notes) {
      const stamp = note.PUBLISH_DATE;
      if (groups.has(stamp) || !text(note.HCP_NAME) || !text(note.HCPR_ROLE) ||
          !/^\p{L}/u.test(note.VALUE.trim()) || !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(stamp) ||
          !Number.isFinite(Date.parse(stamp))) return false;
      groups.set(stamp, { note, labels: new Set() });
    }
    for (const row of measurements) {
      const group = groups.get(row.PUBLISH_DATE);
      if (group && row.HCP_NAME === group.note.HCP_NAME && row.HCPR_ROLE === group.note.HCPR_ROLE &&
          !row.ARCHIVED && !row.IS_CROSSED_OUT) {
        group.labels.add(root.HhrFichaMedicoHistoryReadModel.vitalLabel(row));
      }
    }
    return [...groups.values()].every(group => group.labels.size >= 2);
  };

  const history = (response, encId, project) => {
    if (!list(response, encId, row => ['vitalSignObsResume', 'evaluationInstrumentsResume', ...activity].some(key => key in row))) {
      return invalid();
    }
    // Eloísa calls the form's encounterEventId enceId in the general history.
    // Keep the alias local to the verified reader. Publication time is not measurement time.
    const rows = [];
    for (const event of response.data) {
      const id = event.enceId;
      if (!(event.vitalSignObsResume?.length || event.evaluationInstrumentsResume?.length) ||
          id == null || id === 0 || id === '0') {
        rows.push(event);
        continue;
      }
      if (!(typeof id === 'number' && Number.isSafeInteger(id) && id > 0) &&
          !(typeof id === 'string' && /^[1-9]\d*$/.test(id))) return invalid();
      if (event.encounterEventId != null && String(event.encounterEventId) !== String(id)) return invalid();
      rows.push({ ...event, encounterEventId: id });
    }
    const valid = (key, accept) => rows.every(row => row[key] == null || records(row[key], accept));
    let hasText = false;
    const vitals = valid('vitalSignObsResume', row => {
      if (conflicts(row, encId) || !measurement(row)) return false;
      if (root.HhrFichaMedicoHistoryReadModel.vitalLabel(row)) return true;
      if (!untitled(row)) return false;
      hasText = true;
      return true;
    });
    let incompleteScale = false;
    const scales = valid('evaluationInstrumentsResume', row => {
      if (conflicts(row, encId) || !text(row.FORM_NAME)) return false;
      if (vitalForm(row)) return measurement(row) && text(row.LABEL);
      if (externalScale(row) && !measurement(row)) incompleteScale = true;
      return true;
    });
    // A partial external score cannot certify absence or contribute authorship.
    // Keep independently identified vitals, including those from the same forms list.
    if (incompleteScale && (!vitals || !scales)) return invalid();
    if (vitals && scales && activity.every(key => valid(key))) {
      if (!hasText && !incompleteScale) return project(rows);
      let partial = false;
      const result = project(rows.map(event => {
        const forms = event.evaluationInstrumentsResume;
        const row = incompleteScale && forms
          ? { ...event, evaluationInstrumentsResume: forms.filter(item => !externalScale(item)) }
          : event;
        const items = row.vitalSignObsResume;
        if (!items?.length) return row;
        const notes = items.filter(untitled);
        if (!notes.length) return row;
        const measurements = items.filter(item => !untitled(item));
        if (!accompaniesVitals(notes, measurements)) partial = true;
        return { ...row, vitalSignObsResume: measurements };
      }));
      if (result.vitalEvents.length) return partial
        ? { ...result, partialVitals: true }
        : { ...result, incrementalOnly: true };
      if (incompleteScale) return invalid();
      return { ...invalid(), intactSeries: 'events', events: result.events, vitalEvents: [] };
    }

    // Instruments can also contain vital forms. When that source fails, keep only
    // independent observations for inspection. No staffing, coverage or checkpoint.
    const partial = { ...invalid(), events: [], vitalEvents: [] };
    if (vitals === scales || (vitals && hasText)) return partial;
    const broken = vitals ? 'evaluationInstrumentsResume' : 'vitalSignObsResume';
    const intactSeries = vitals ? 'vitalEvents' : 'events';
    const safe = project(rows.map(row => ({ ...row, [broken]: [] })));
    return { ...partial, intactSeries, [intactSeries]: safe[intactSeries] };
  };

  const forms = (response, encId) => list(response, encId, row => text(row.formCodigo));

  // Keep a denial, cancellation or mismatch terminal. A broken JSON document can
  // still be recovered via the existing daily PDF, never by repeating the JSON.
  const terminal = error => [401, 403, 429].includes(error.status) || error.kind === 'session' ||
    root.HhrClinicalReadErrors.isAbortLike(error.cause || error);

  const complete = (name, value, encId) => {
    const rows = key => records(value[key], row => !conflicts(row, encId));
    switch (name) {
      case 'devices':
        if (value.source === 'pdf') return text(value.base64) && Number.isSafeInteger(value.length) && value.length > 0;
        return (!value.source || value.source === 'json') && rows('entries');
      case 'history': return rows('events') && rows('vitalEvents') && rows('nursingActivity');
      case 'forms': return rows('forms');
      case 'alerts': return rows('alerts') && (!value.skipped || !value.alerts.length);
      default: return false;
    }
  };

  const section = (value, encId, fecha, name) => {
    if (!record(value)) return { error: 'Fuente incompleta.', errorCode: 'invalid_response' };
    if (conflicts(value, encId, fecha)) {
      return { error: 'La lectura no corresponde al episodio o día solicitado.', errorCode: 'invalid_request' };
    }
    if (value.error || value.errorCode) return value;
    if (!complete(name, value, encId) || (value.ok !== undefined && value.ok !== true) ||
        (value.skipped !== undefined && value.skipped !== false && !(name === 'alerts' && value.skipped === true))) {
      return { error: 'No se pudo verificar la fuente.', errorCode: 'invalid_response' };
    }
    return value;
  };

  root.HhrClinicalSource = Object.freeze({ alerts, history, forms, conflicts, terminal, section });
})(typeof self !== 'undefined' ? self : globalThis);
