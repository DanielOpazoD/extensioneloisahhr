/**
 * One patient's clinical reads (devices + scales history + forms + chart alerts) resolved in a
 * single runtime message (capability "patient-clinical-bundle"): fewer MV3 round-trips and ONE
 * timeout window. Each section degrades independently ({error}) so HHR keeps its
 * per-source coverage classification. Classic UMD for the MV3 service worker.
 */
(function (root) {
  'use strict';

  const create = ({ readDevices, readHistory, readForms, readAlerts, clinicalSource }) => {
    if ([readDevices, readHistory, readForms, readAlerts].some(read => typeof read !== 'function')) {
      throw new Error('Falta un lector clínico para el paquete por paciente.');
    }
    return async ({ encId, fecha, censusDate, lookbackDays, acceptEntries, sender }) => {
      const section = async (name, read) => {
        try {
          const result = await read();
          if (clinicalSource) return clinicalSource.section(result, encId, fecha, name);
          return result || { error: 'La extensión no entregó datos para esta fuente.' };
        } catch (error) {
          if (clinicalSource) return { error: 'No se pudo leer la fuente.', errorCode: 'unexpected' };
          return { error: String((error && error.message) || error) };
        }
      };
      if (clinicalSource && censusDate !== undefined && censusDate !== fecha) {
        return { error: 'El día del censo no corresponde a la solicitud.', errorCode: 'invalid_request' };
      }
      // Keep this list aligned with content-hhr. A discarded read still delays the whole bundle.
      const [devices, history, forms, alerts] = await Promise.all([
        section('devices', () => readDevices({ encId, fecha, acceptEntries: acceptEntries === true })),
        section('history', () => readHistory({ encId, censusDate, lookbackDays })),
        section('forms', () => readForms({ encId, sender })),
        section('alerts', () => readAlerts({ encId, fecha, sender })),
      ]);
      return { ok: true, devices, history, forms, alerts };
    };
  };

  root.HhrPatientClinicalBundleRuntime = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
