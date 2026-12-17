/** Direct device evidence with a date-aware PDF compatibility fallback. */
(function (root) {
  'use strict';
  // Require a dated installation with an explicit offset. Date.parse alone
  // normalizes impossible days and interprets unzoned times on the workstation.
  const instant = raw => {
    const match = typeof raw === 'string' &&
      /^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec(raw);
    if (!match || match[1] < '0002-01-01') return NaN;
    const day = new Date(match[1] + 'T00:00:00Z');
    return Number.isFinite(day.getTime()) && day.toISOString().startsWith(match[1]) ? Date.parse(raw) : NaN;
  };

  const validTimeline = (entry, now) => {
    const installed = instant(entry.installationDatetime);
    if (!(installed <= now)) return false;
    // expirationDatetime is administrative, not evidence of removal.
    if (entry.removedDatetime == null) return true;
    const removed = instant(entry.removedDatetime);
    return removed >= installed && removed <= now;
  };

  const create = dependencies => {
    const { resolveSession, readJson, fetchDeviceReportBuffer, clinicalDayAt, clinicalSource } = dependencies || {};
    for (const [name, dependency] of Object.entries({
      resolveSession,
      readJson,
      fetchDeviceReportBuffer,
      clinicalDayAt,
    })) {
      if (typeof dependency !== 'function') throw new Error(`Falta la dependencia ${name}.`);
    }

    const fetchDeviceEvidence = async ({ encId, fecha, info, acceptEntries, directOnly = false }) => {
      if (!encId || !fecha) {
        return { error: 'Faltan enc_id o fecha para consultar dispositivos.' };
      }
      if (clinicalDayAt(new Date()) !== fecha || acceptEntries !== true) {
        if (directOnly) return {error:'Fecha de dispositivos no verificable.'};
        const historicalReport = await fetchDeviceReportBuffer({ encId, fecha, info });
        return historicalReport.error ? historicalReport : { buffer: historicalReport.buffer, source: 'pdf' };
      }
      const session = await resolveSession({
        info,
        required: ['practitionerId'],
        invalidMessage: 'La sesión de Ficha Médico no contiene los datos necesarios para consultar dispositivos.',
      });
      if (clinicalSource && session.error) return { error: 'Revisa la sesión de Ficha Médico.', errorCode: 'session_required' };
      if (!session.error) {
        const role = String(session.info.role || '');
        const eventTypeId = /enfermer/i.test(role) ? '2' : /^m[eé]dic/i.test(role) ? '1' : null;
        if (!eventTypeId && directOnly) return {error:'Perfil no disponible.'};
        if (!eventTypeId) return fetchDeviceReportBuffer({ encId, fecha, info }).then(
          fallback => fallback.error ? fallback : { buffer: fallback.buffer, source: 'pdf' });
        try {
          const result = await readJson({
            info: session.info,
            path:
              `/api/encounter/entrySummary/invasiveDeviceEntry/${encodeURIComponent(encId)}/` +
              `${eventTypeId}/${encodeURIComponent(session.info.practitionerId)}`,
          });
          const receivedAt = new Date();
          if (directOnly && (result.status !== 200 || !Array.isArray(result.data) || result.data.some(row =>
            !row || [row.encId,row.encounterId].some(id => id !== undefined && String(id) !== String(encId)) ||
            (!row.archived && !row.deleted && !row.deletedDateTime && !validTimeline(row,receivedAt.getTime()))))) {
            return {error:'Datos de dispositivos no verificables.'};
          }
          if (clinicalSource && clinicalDayAt(receivedAt) !== fecha) {
            return { error: 'Cambió el día del censo durante la lectura.', errorCode: 'invalid_request' };
          }
          if (clinicalSource && Array.isArray(result.data) &&
              result.data.some(row => row && clinicalSource.conflicts(row, encId, fecha))) {
            return { error: 'Dispositivos de otro episodio o día.', errorCode: 'invalid_request' };
          }
          if ((clinicalSource && result.status !== 200) || !Array.isArray(result.data) ||
              !result.data.every(entry => typeof entry?.name === 'string' && entry.name.trim()))
            throw new TypeError('Respuesta JSON inválida.');
          if (clinicalSource && !result.data.every(entry => validTimeline(entry, receivedAt.getTime()))) {
            return { error: 'No se pudo verificar la instalación o el retiro.', errorCode: 'invalid_response' };
          }
          const entries = result.data.filter(entry => !directOnly || !entry.deletedDateTime)
            .map(entry => ({
              name: String(entry.name || ''),
              location: entry.location == null ? null : String(entry.location),
              measuredNumber: entry.measuredNumber == null ? null : entry.measuredNumber,
              installationDatetime:
                entry.installationDatetime == null ? null : String(entry.installationDatetime),
              expirationDatetime:
                entry.expirationDatetime == null ? null : String(entry.expirationDatetime),
              removedDatetime:
                entry.removedDatetime == null ? null : String(entry.removedDatetime),
              archived: entry.archived === true,
              deleted: entry.deleted === true,
            }));
          return { entries, source: 'json' };
        } catch (error) {
          if (clinicalSource && clinicalSource.terminal(error)) {
            return { error: 'No se pudieron verificar los dispositivos.', errorCode: root.HhrClinicalReadErrors.classify(error) };
          }
          // Current builds expose JSON, but PDF remains the compatibility fallback during rollout.
        }
      }
      if (directOnly) return {error:'Dispositivos no disponibles.'};
      const fallback = await fetchDeviceReportBuffer({ encId, fecha, info });
      return fallback.error ? fallback : { buffer: fallback.buffer, source: 'pdf' };
    };

    return Object.freeze({ fetchDeviceEvidence });
  };

  root.HhrFichaMedicoDeviceEvidenceRuntime = Object.freeze({ create, instant });
})(typeof self !== 'undefined' ? self : globalThis);
