/** Gestión de Camas statistical-discharge fetcher, download workflow, and authorized evidence reader. */

/** Authenticated exact-episode reader shared by statistical-discharge workflows. */
(function (root) {
  'use strict';
  const REPORT_PATH = 'report/Informe_Estadistico_Egreso_Hospitalario_CARTA.pdf';
  const CONNECT_ERROR = 'Conecta Gestión de Camas para descargar el egreso.';
  const BASE_ERROR = 'Gestión de Camas no entregó una dirección válida para el egreso.';
  const SESSION_ERROR = 'La sesión cambió durante la descarga. Reintenta la operación.';
  const create = ({ resolveSession, fetchOfficialPdf, markSessionVerified }) => async encId => {
    const encounterId = String(encId || '').trim();
    if (!/^\d+$/.test(encounterId)) return { error: 'El egreso no tiene un episodio válido.' };
    const session = await resolveSession();
    if (!session.record) return { error: session.error || CONNECT_ERROR };
    const record = session.record;
    const apiBase = String(record.apiBase || '').trim();
    if (!apiBase) return { error: CONNECT_ERROR };
    if (!URL.canParse(apiBase) || !/^https?:\/\//i.test(apiBase)) return { error: BASE_ERROR };
    const reportUrl = new URL(REPORT_PATH, apiBase.replace(/\/?$/, '/'));
    reportUrl.searchParams.set('ENC_ID', encounterId);
    const report = await fetchOfficialPdf({
      ...record,
      url: reportUrl.toString(),
      label: 'el informe estadístico de egreso',
    });
    if (report.error) return { error: report.error };
    if (!(await markSessionVerified(record))) return { error: SESSION_ERROR };
    return { buffer: report.buffer };
  };
  root.HhrGestionCamasStatisticalReportFetcher = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);

/** Exact Gestión de Camas statistical-discharge report workflow. */
(function (root, factory) {
  'use strict';
  root.HhrGestionCamasDischargeReportRuntime = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const create = ({ fetchReport, downloadPdfBuffer }) => {
    const download = async ({ encId }) => {
      const encounterId = String(encId || '').trim();
      const report = await fetchReport(encounterId);
      if (report.error) return report;
      const downloaded = await downloadPdfBuffer({
        buffer: report.buffer,
        filename: `Egreso_estadistico_${encounterId}.pdf`,
      });
      return downloaded.error ? downloaded : { ...downloaded, ok: true };
    };
    return Object.freeze({ download });
  };

  return Object.freeze({ create });
});

/** Private evidence reader for an exact episode authorized by the current HHR sync. */
(function (root) {
  'use strict';
  const create = ({ fetchReport, bufferToBase64, isAuthorized, authorizationReady }) => {
    const read = async ({ encId, sender }) => {
      const encounterId = String(encId || '').trim();
      await authorizationReady;
      if (!isAuthorized(sender, encounterId)) {
        return { error: 'El egreso individual no fue autorizado para esta sincronización.' };
      }
      const report = await fetchReport(encounterId);
      if (report.error) return report;
      return { ok: true, base64: bufferToBase64(report.buffer) };
    };
    return Object.freeze({ read });
  };
  root.HhrGestionCamasStatisticalEvidenceRuntime = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
