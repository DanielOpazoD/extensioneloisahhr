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
  const list = ({ status, data }, encId, accept) =>
    status === 200 && records(data, row =>
      (row.encId === undefined || String(row.encId) === String(encId)) &&
      (row.encounterId === undefined || String(row.encounterId) === String(encId)) &&
      (!accept || accept(row)));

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

  root.HhrClinicalSource = Object.freeze({ alerts });
})(typeof self !== 'undefined' ? self : globalThis);
