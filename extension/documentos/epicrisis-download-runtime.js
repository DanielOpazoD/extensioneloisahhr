/** Retrieve and download official epicrises or delegate complete-history navigation for one episode. */
(function (root) {
  'use strict';
  const downloadEpicrisis = async (request, resolved) => {
    const nursing = request.documentType === 'nursing-epicrisis';
    const reportUrl = new URL(nursing
      ? '/api/report/Alta_Enfermeria_Blank_A4.pdf'
      : '/api/report/Reporte_Epicrisis.pdf', request.info.apiOrigin);
    reportUrl.searchParams.set('enc_id', resolved.encId);
    if (nursing) {
      const context = resolved.context || await request.getClinicalReportContext(
        resolved.encId, request.info, null, request.sender
      );
      if (!context || context.error) return context || { error: 'No se pudo identificar al paciente.' };
      const params = {
        pat_id: context.patientId,
        fac_id: resolved.row.facilityId || context.info.facId,
        hcp_id: context.info.practitionerId,
      };
      if (Object.values(params).some(value => !/^\d+$/.test(String(value || ''))))
        return { error: 'Faltan datos del episodio para descargar la epicrisis de enfermería.' };
      Object.entries(params).forEach(([key, value]) => reportUrl.searchParams.set(key, String(value)));
    }
    const report = await request.fetchOfficialPdf({
      url: reportUrl.toString(),
      token: request.info.token,
      label: nursing ? 'la epicrisis de enfermería' : 'la epicrisis médica',
    });
    if (report.error) return { error: report.error };
    const downloaded = await request.downloadPdfBuffer({
      buffer: report.buffer,
      filename: (nursing ? 'Epicrisis_enfermeria_' : 'Epicrisis_medica_') + resolved.encId + '.pdf',
    });
    return downloaded.error ? downloaded : { ...downloaded, encId: resolved.encId };
  };

  root.HhrEpicrisisPdfDownload = { download: downloadEpicrisis };
})(typeof globalThis !== 'undefined' ? globalThis : self);

(function (root) {
  'use strict';

  const reports = root.HhrHospitalizationReportsRuntime;

  const resolveDirectEpisode = request => {
    const encId = /^\d+$/.test(String(request.encId || '')) ? String(request.encId) : '';
    if (!encId) return { error: 'El paciente no tiene un episodio clínico válido.' };
    const match = String(request.admissionDate || '').match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/);
    const startDate = match ? match[1] : '';
    return {
      encId,
      row: { encounterId: encId, startPeriod: startDate, endPeriod: null },
      // The exact episode id is authoritative, but a direct HHR lookup cannot prove whether an
      // old episode is still active. Keep that state unknown instead of labelling it as vigente.
      episode: { encId, startDate, endDate: '' },
    };
  };

  const openDocument = (request, resolved) => {
    const documentType = request.documentType || 'epicrisis';
    if (documentType === 'history')
      return reports.openHistoryReport({ chrome: request.chrome || root.chrome, now: request.now, resolved });
    if (documentType !== 'epicrisis' && documentType !== 'nursing-epicrisis')
      return { error: 'El tipo de informe no es válido.' };
    return root.HhrEpicrisisPdfDownload.download(request, resolved);
  };

  const handleDirectRequest = (request, resolved, operation) => {
    if (operation === 'list') return { ok: true, episodes: [resolved.episode] };
    if (operation !== 'download') return { error: 'La operación de informes no es válida.' };
    return openDocument(request, resolved);
  };

  const handleRunRequest = async (request, operation) => {
    const isPassport = request.patientDocumentType === 'Pasaporte';
    const rowsResult = await reports.resolveRows(request);
    if (rowsResult.error) return rowsResult;
    const listed = reports.listEpisodes({ ...request, rows: rowsResult.rows });
    const direct = resolveDirectEpisode(request);
    // The report index can omit an ongoing hospitalization. Verify the exact episode against
    // Eloisa before supplementing that index; never substitute the patient's latest discharge.
    if (!direct.error && !listed.episodes.some(episode => episode.encId === direct.encId)) {
      const context = await request.getClinicalReportContext(direct.encId, request.info, null, request.sender);
      if (context && context.error) return context;
      const contextDocument = context && context.patient && context.patient.run;
      const matchesIdentity = isPassport
        ? reports.normalizeForeignDocument(contextDocument) === request.patientDocument
        : reports.normalizeRun(contextDocument) === request.patientRun;
      if (!matchesIdentity) {
        return {
          error: isPassport
            ? 'El episodio no corresponde al documento seleccionado. Actualiza el censo y reintenta.'
            : 'El episodio no corresponde al RUN seleccionado. Actualiza el censo y reintenta.',
        };
      }
      if (operation === 'list') return { ok: true, episodes: [direct.episode, ...listed.episodes] };
      return handleDirectRequest(request, { ...direct, context }, operation);
    }
    if (operation === 'list') return listed;
    if (operation !== 'download') return { error: 'La operación de informes no es válida.' };
    const resolved = reports.selectEncounter({ ...request, rows: rowsResult.rows });
    return resolved.error ? resolved : openDocument(request, resolved);
  };

  const handleRequest = async request => {
    if (request.delivery !== 'download') return request.printFallback(request);
    const isPassport = request.patientDocumentType === 'Pasaporte';
    const patientDocument = isPassport
      ? reports.normalizeForeignDocument(request.patientDocument || request.patientRun)
      : '';
    const patientRun = isPassport ? '' : reports.normalizeRun(request.patientRun);
    const hasSearchableIdentity = isPassport
      ? reports.isValidForeignDocument(patientDocument)
      : reports.isValidRun(patientRun);
    const resolvedDirectEpisode = resolveDirectEpisode(request);
    const hasDirectHistoryRange = request.documentType === 'history' && !resolvedDirectEpisode.error &&
      Boolean(resolvedDirectEpisode.row.startPeriod);
    const directEpisode = hasDirectHistoryRange || !hasSearchableIdentity ? resolvedDirectEpisode : null;
    if (directEpisode && directEpisode.error) return directEpisode;
    const infoResult = await request.getFichaFetchInfo(request.sender);
    if (infoResult.error) return infoResult;
    const withSession = { ...request, info: infoResult.info, patientRun, patientDocument };
    const operation = request.operation || 'download';
    return directEpisode
      ? handleDirectRequest(withSession, directEpisode, operation)
      : handleRunRequest(withSession, operation);
  };

  root.HhrEpicrisisDownloadRuntime = { handleRequest };
})(typeof globalThis !== 'undefined' ? globalThis : self);
