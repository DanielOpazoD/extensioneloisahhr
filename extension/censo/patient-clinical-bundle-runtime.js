/**
 * One patient's clinical reads (devices + scales history + forms + chart alerts) resolved in a
 * single runtime message (capability "patient-clinical-bundle"): fewer MV3 round-trips and ONE
 * timeout window. Each section degrades independently ({error}) so HHR keeps its
 * per-source coverage classification. Classic UMD for the MV3 service worker.
 */
(function (root) {
  'use strict';

  const create = ({ readDevices, readHistory, readForms, readAlerts, readFluidBalance, clinicalSource }) => {
    if ([readDevices, readHistory, readForms, readAlerts].some(read => typeof read !== 'function')) {
      throw new Error('Falta un lector clínico para el paquete por paciente.');
    }
    return async ({ encId, fecha, censusDate, lookbackDays, acceptEntries, sender }) => {
      const section = async (read, allowSkip = false) => {
        try {
          const result = await read();
          if (clinicalSource) return clinicalSource.section(result, encId, fecha, allowSkip);
          return result || { error: 'La extensión no entregó datos para esta fuente.' };
        } catch (error) {
          if (clinicalSource) return { error: 'No se pudo leer la fuente.', errorCode: 'unexpected' };
          return { error: String((error && error.message) || error) };
        }
      };
      if (clinicalSource && censusDate !== undefined && censusDate !== fecha) {
        return { error: 'El día del censo no corresponde a la solicitud.', errorCode: 'invalid_request' };
      }
      const [devices, history, forms, alerts, fluidBalance] = await Promise.all([
        section(() => readDevices({ encId, fecha, acceptEntries: acceptEntries === true })),
        section(() => readHistory({ encId, censusDate, lookbackDays })),
        section(() => readForms({ encId, sender })),
        section(() => readAlerts({ encId, fecha, sender }), true),
        readFluidBalance ? section(() => readFluidBalance({ encId, fecha, sender })) : undefined,
      ]);
      return { ok: true, devices, history, forms, alerts, ...(fluidBalance ? { fluidBalance } : {}) };
    };
  };

  root.HhrPatientClinicalBundleRuntime = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
