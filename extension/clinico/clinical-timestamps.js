/**
 * The timestamps of clinical records, as the clinical writes read them to tell a new record from those already there
 * (moved out of background.js, 29-11-2026). Pure: no session, no request.
 */
(root => {
  'use strict';
  const parseClinicalTimestamp = value => {
    const text = String(value || '').trim();
    const match = text.match(
      /^(\d{1,2})-(\d{1,2})-(\d{4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*(Z|[+-]\d{2}:?\d{2}))?)?$/
    );
    if (match) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3]);
      const hour = Number(match[4] || 0);
      const minute = Number(match[5] || 0);
      const second = Number(match[6] || 0);
      const maxDay = new Date(year, month, 0).getDate();
      if (month < 1 || month > 12 || day < 1 || day > maxDay ||
          hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return NaN;
      const pad = part => String(part || 0).padStart(2, '0');
      if (match[7]) {
        const offset = match[7] === 'Z' ? 'Z' : match[7].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
        return Date.parse(
          year + '-' + pad(month) + '-' + pad(day) + 'T' +
          pad(hour) + ':' + pad(minute) + ':' + pad(second) + offset
        );
      }
      return new Date(year, month - 1, day, hour, minute, second).getTime();
    }
    return Date.parse(text);
  };

  const collectClinicalTimestampBaseline = (records, getTimestamp) => {
    const timestampTexts = new Set();
    let latestAt = NaN;
    for (const record of Array.isArray(records) ? records : []) {
      const raw = String(getTimestamp(record) || '').trim();
      if (!raw) continue;
      timestampTexts.add(raw);
      const parsed = parseClinicalTimestamp(raw);
      if (Number.isFinite(parsed) && (!Number.isFinite(latestAt) || parsed > latestAt)) latestAt = parsed;
    }
    return { timestampTexts, latestAt };
  };

  const hasNewClinicalTimestamp = (value, baseline, startedAt) => {
    const raw = String(value || '').trim();
    const parsed = parseClinicalTimestamp(raw);
    if (!raw || !Number.isFinite(parsed) || parsed < startedAt - 120000) return false;
    if (baseline && Number.isFinite(baseline.latestAt) && parsed <= baseline.latestAt) return false;
    return !(baseline && baseline.timestampTexts && baseline.timestampTexts.has(raw));
  };

  const clinicalRecordKey = (kind, record, timestamp, extraParts = []) => {
    const row = record || {};
    const id = String(row.id || '').trim();
    if (id) return kind + ':id:' + id;
    const guid = String(row.guid || '').trim();
    if (guid) return kind + ':guid:' + guid;
    return JSON.stringify([
      kind,
      String(row.encounterEventId || '').trim(),
      String(timestamp || '').trim(),
      ...extraParts.map(value => String(value == null ? '' : value).trim()),
    ]);
  };
  root.HhrClinicalTimestamps = Object.freeze({ parseClinicalTimestamp, collectClinicalTimestampBaseline, hasNewClinicalTimestamp, clinicalRecordKey });
})(typeof self !== 'undefined' ? self : globalThis);
