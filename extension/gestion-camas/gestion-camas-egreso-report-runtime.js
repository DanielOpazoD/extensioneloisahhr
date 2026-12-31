/** Bulk administrative-discharge report transport and parser. */
(function (root) {
  'use strict';
  const create = dependencies => {
    const {
      reportFile, resolveSession, classifyRejection, markSessionVerified,
      fetchWithTimeout, parseWorkbook, spreadsheet,
    } = dependencies;
    const fetchBuffer = async ({ dateStart, dateEnd }) => {
      if (!dateStart || !dateEnd) return { error: 'Faltan fechas para el reporte.' };
      const session = await resolveSession();
      if (!session.record) {
        return { error: session.error || 'Conecta Gestión de Camas y reintenta.' };
      }
      const info = session.record;
      const url =
        `${info.apiBase}/report/${reportFile}` +
        `?fac_id=${encodeURIComponent(info.facId)}` +
        `&start_datetime=${encodeURIComponent(dateStart)}` +
        `&end_datetime=${encodeURIComponent(dateEnd)}`;
      try {
        const startedAt = Date.now();
        const response = await fetchWithTimeout(url, { headers: { Authorization: info.token } });
        if (!response.ok) {
          const rejection = await classifyRejection(response, info);
          return {
            error:
              rejection === 'changed'
                ? 'La sesión cambió durante la descarga. Reintenta la operación.'
                : rejection === 'expired'
                  ? 'La sesión de Gestión de Camas venció. Vuelve a conectarla.'
                  : rejection === 'forbidden'
                    ? 'La sesión es válida, pero no tiene permiso para descargar este reporte.'
                    : `El servidor de reportes respondió HTTP ${response.status}.`,
          };
        }
        const reader = root.HhrExtensionRuntime?.readBodyTimed;
        const buffer = typeof reader === 'function'
          ? await reader(response, 'arrayBuffer', Math.max(1000, 45000 - (Date.now() - startedAt)))
          : await response.arrayBuffer();
        if (!(await markSessionVerified(info))) {
          return { error: 'La sesión cambió durante la descarga. Reintenta la operación.' };
        }
        return { buffer, facilityId: Number(info.facId), capturedAt: new Date().toISOString() };
      } catch (error) {
        return {
          error: `Falló la descarga del reporte: ${String(error?.message || error)}`,
        };
      }
    };
    const request = async args => {
      const result = await fetchBuffer(args);
      if (result.error) return { error: result.error };
      try {
        const rows = await parseWorkbook(spreadsheet, new Uint8Array(result.buffer));
        return {
          ok: true,
          rows,
          count: rows.length,
          facilityId: result.facilityId,
          capturedAt: result.capturedAt,
        };
      } catch (error) {
        return { error: `No se pudo parsear el reporte: ${String(error?.message || error)}` };
      }
    };
    return Object.freeze({ request });
  };
  root.HhrGestionCamasEgresoReportRuntime = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
