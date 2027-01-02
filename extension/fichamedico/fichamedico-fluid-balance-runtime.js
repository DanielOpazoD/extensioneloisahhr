/** Read-only hydric entries; contract from Eloísa's public modules 21622 and 55326. */
(function (root) {
  'use strict';
  const FIELDS = ['id', 'guid', 'encounterEventId', 'regDatetime', 'hydBalName', 'hydBalType',
    'inputQuantity', 'outputQuantity', 'archived', 'deleted', 'deletedDateTime'];
  const MAX_LOOKBACK_DAYS = 31;
  const shiftDay = (day, offset) => {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    // Calendar arithmetic only: this is not a clinical instant.
    return date.toISOString().slice(0, 10);
  };
  const create = ({ authorize, resolveSession, readJson, classify }) => ({
    // `fecha` is the last day wanted; `lookbackDays` widens the same single read for longer periods.
    fetchFluidBalance: async ({ encId, fecha, lookbackDays = 1, sender }) => {
      const validPeriod = Number.isInteger(lookbackDays) && lookbackDays >= 1 && lookbackDays <= MAX_LOOKBACK_DAYS;
      if (!validPeriod || !/^\d+$/.test(String(encId || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') ||
          !Number.isFinite(Date.parse(`${fecha}T12:00:00Z`)) || shiftDay(fecha, 0) !== fecha) {
        return { error: 'El episodio o día del balance no es válido.', errorCode: 'invalid_request' };
      }
      if (!(await authorize(sender, encId))) {
        return { error: 'El balance no fue autorizado para este episodio.', errorCode: 'episode_not_authorized' };
      }
      const session = await resolveSession({ sender, required: ['practitionerId'],
        invalidMessage: 'La sesión no permite consultar el balance.' });
      if (session.error) return { error: session.error, errorCode: 'session_required' };
      // The reader event type controls access, not authorship. No author/role filter is applied.
      const eventType = /enfermer/i.test(String(session.info.role || '')) ? '2' : '1';
      // Eloísa's date filters are wall-clock strings. Read a padded window; the reader of the
      // entries places each one in Pacific/Easter rather than trusting server locality.
      const from = shiftDay(fecha, -lookbackDays);
      const query = new URLSearchParams({ dateTimeFrom: `${from}T00:00:00`,
        dateTimeTo: `${shiftDay(fecha, 1)}T23:59:59`, type: '', itemId: '' });
      try {
        const result = await readJson({ info: session.info, cache: 'no-store',
          path: '/api/encounter/entrySummary/inputOutputHydricBalanceEntry/' +
            `${encId}/${eventType}/${encodeURIComponent(session.info.practitionerId)}?${query}` });
        if (result.status === 204) return { entries: [], censusDate: fecha, windowStartIsoDay: from };
        if (result.status !== 200 || !Array.isArray(result.data) || result.data.some(entry => !entry || typeof entry !== 'object' ||
            Array.isArray(entry) || [entry.encId,entry.encounterId].some(id => id !== undefined && String(id) !== String(encId)))) {
          return { error: 'Eloísa entregó un balance no verificable.', errorCode: 'invalid_response' };
        }
        return { censusDate: fecha, windowStartIsoDay: from, entries: result.data.map(entry =>
          Object.fromEntries(FIELDS.filter(key => key in entry).map(key => [key, entry[key]]))) };
      } catch (error) {
        return { error: 'No se pudo leer el balance de Eloísa.', errorCode: classify(error) };
      }
    },
  });
  const hospitalClock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Pacific/Easter', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const hospitalOffset = at => {
    const second = Math.floor(at / 1000) * 1000;
    const p = Object.fromEntries(hospitalClock.formatToParts(second).map(({type,value}) => [type,Number(value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - second;
  };
  // Eloísa writes regDatetime without a zone, already on the Rapa Nui clock: entries saved within seconds
  // carry a mainland server stamp exactly two hours ahead (checked 2027-01-01). Devices keep requiring a zone.
  const entryInstant = raw => {
    const {instant} = root.HhrFichaMedicoDeviceEvidenceRuntime;
    const wall = instant(`${raw}Z`);
    if (!Number.isFinite(wall)) return instant(raw);
    // The offsets a day before and after differ only around a clock change. A repeated hour reads as its first
    // pass, so it is never in the future; a skipped hour matches neither and is refused.
    const fits = [-86400000,86400000].map(near => wall - hospitalOffset(wall + near))
      .find(at => at + hospitalOffset(at) === wall);
    return fits ?? NaN;
  };
  // The editor asks for a rolling 24 hours, not the census shift. Keep intake and every recorded output separate.
  function balance(entries, end) {
    const start = end - 86400000, seen = new Map(), rows = [];
    let intake = null, output = null;
    for (const entry of entries) {
      if (entry.archived === true || entry.deleted === true || entry.deletedDateTime) continue;
      const at = entryInstant(entry.regDatetime);
      if (!Number.isFinite(at)) return null;
      if (at <= start || at > end) continue;
      const id = entry.id ?? entry.guid;
      const type = entry.hydBalType, name = String(entry.hydBalName ?? '').trim();
      const raw = type === 'IN' ? entry.inputQuantity : entry.outputQuantity;
      if (!['IN','EG'].includes(type) || !['number','string'].includes(typeof id) || !String(id).trim() ||
          !['number','string'].includes(typeof raw) || !/^-?\d+(?:[.,]\d+)?$/.test(String(raw).trim())) return null;
      const amount = Number(String(raw).replace(',','.'));
      if (!Number.isFinite(amount) || (type === 'IN' && amount < 0)) return null;
      const row = {at,type,name,ml:Math.abs(amount)};
      const key = String(id), signature = JSON.stringify(row);
      if (seen.has(key)) {
        if (seen.get(key) !== signature) return null;
        continue;
      }
      seen.set(key,signature);
      rows.push(row);
      if (type === 'IN') intake = (intake ?? 0) + row.ml;
      else output = (output ?? 0) + row.ml;
    }
    const net = intake === null || output === null ? null : intake-output;
    return {start,end,intake,output,net,rows:rows.sort((a,b)=>b.at-a.at)};
  }
  function references(options) {
    const {fetchFluidBalance} = create(options);
    return async ({encId,section},sender) => {
      const fail = {ok:false};
      if (!['devices','balance'].includes(section) || root.HhrEloisaMap.episodeOf(sender?.tab?.url) !== String(encId)) return fail;
      const now = new Date();
      if (section === 'balance') {
        const result = await fetchFluidBalance({encId,fecha:options.calendarDayAt(now),sender});
        const data = result.entries && balance(result.entries,now.getTime());
        return data ? {ok:true,encId,section,data} : fail;
      }
      if (!await options.authorize(sender,encId)) return fail;
      const session = await options.resolveSession({sender,required:['practitionerId']});
      if (session.error || !session.info) return fail;
      const result = await options.fetchDeviceEvidence({
        encId,fecha:options.clinicalDayAt(now),info:session.info,acceptEntries:true,directOnly:true,
      });
      if (result.source !== 'json' || !Array.isArray(result.entries)) return fail;
      const rows = result.entries.filter(r=>!r.removedDatetime && !r.archived && !r.deleted).map(r=>({
        name:r.name,location:r.location,at:root.HhrFichaMedicoDeviceEvidenceRuntime.instant(r.installationDatetime),
      }));
      return rows.every(r=>Number.isFinite(r.at)) ? {ok:true,encId,section,data:{rows:rows.sort((a,b)=>b.at-a.at)}} : fail;
    };
  }
  root.HhrFichaMedicoFluidBalanceRuntime = Object.freeze({ create, references, balance });
  if (typeof module !== 'undefined' && module.exports) module.exports = { create };
})(typeof self !== 'undefined' ? self : globalThis);
