// Only loaded by the separately packaged pilot. No patient data enters the metrics queue.
(function (root) {
  'use strict';
  const source = root.HhrClinicalSource;
  const { project } = root.HhrFichaMedicoHistoryReadModel;
  const key = 'hhrReaderPilotStats';
  let pending = Promise.resolve();
  function count(section, outcome) {
    const field = section + '_' + outcome;
    pending = pending.then(async () => {
      const storage = root.chrome.storage.session;
      const stats = (await storage.get(key))[key] || {};
      stats[field] = (stats[field] || 0) + 1;
      await storage.set({ [key]: stats });
    }).catch(() => {}); // Diagnostics must never interrupt an episode read.
  }

  const conflict = (row, encId) => row && source.conflicts(row, encId);
  function history(response, encId, original) {
    if (response.data.some(row => conflict(row, encId) ||
        [row?.vitalSignObsResume, row?.evaluationInstrumentsResume].some(items =>
          Array.isArray(items) && items.some(item => conflict(item, encId))))) {
      count('history', 'rejected');
      return 'conflict';
    }
    try {
      const next = source.history(response, encId, project);
      if (next.error || next.partialVitals) return count('history', 'rejected');
      if (next.incrementalOnly) return count('history', 'partial');
      const same = JSON.stringify(original) === JSON.stringify(next);
      if (same) return count('history', 'equal');
      // Distinguish newly recovered event ids from changed measurements.
      const withoutIds = result => JSON.stringify(result, (name, value) =>
        name === 'encounterEventId' ? undefined : value);
      const enriched = next.vitalEvents.some((row, i) =>
        row.encounterEventId && !original.vitalEvents[i]?.encounterEventId) &&
        original.vitalEvents.every((row, i) =>
          !row.encounterEventId || row.encounterEventId === next.vitalEvents[i]?.encounterEventId);
      count('history', enriched && withoutIds(original) === withoutIds(next) ? 'identity' : 'different');
    } catch {
      count('history', 'rejected');
    }
  }

  function forms(results, encId, original, rows, merge) {
    if (rows.some(row => conflict(row, encId))) {
      count('forms', 'rejected');
      return 'conflict';
    }
    try {
      if (!results.every(r => r.status === 204 || source.forms({ status: r.status, data: r.forms }, encId)))
        return count('forms', 'rejected');
      // Both paths select original objects from the very same response arrays.
      const next = merge(rows, source);
      count('forms', next.length === original.length && next.every((v, i) => v === original[i])
        ? 'equal' : 'different');
    } catch {
      count('forms', 'rejected');
    }
  }
  root.HhrReaderPilot = Object.freeze({ source, history, forms });
})(globalThis);
