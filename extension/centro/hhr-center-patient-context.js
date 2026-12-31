/** Consistent, visible patient and episode identity across Centro HHR modules. */
(() => {
  'use strict';
  const set = (root, { encId = '', patient = null, bulk = false } = {}) => {
    root.dataset.hhrContextEncounter = bulk ? '' : String(encId || '');
    const bar = root.querySelector('.hhr-center-patientbar');
    if (!bar) return;
    const hideInRecipes = root.dataset.activeModule === 'recipes';
    bar.hidden = Boolean(bulk || !encId || hideInRecipes);
    bar.querySelector('.hhr-patientbar-tag').textContent = bulk ? 'Ámbito' : 'Paciente';
    bar.querySelector('.hhr-patientbar-name').textContent = bulk ? 'Hospitalizados' :
      patient?.name || (encId ? 'Identificando paciente…' : 'Sin paciente seleccionado');
    bar.querySelector('.hhr-patientbar-meta').textContent = bulk ? 'Impresión por lote' :
      [patient?.formattedRun || patient?.run, patient?.bed, patient?.service].filter(Boolean).join(' · ');
    if (bulk || !encId) {
      bar.querySelector('.hhr-patientbar-route').hidden = true;
      globalThis.HhrLabRequestPatient?.syncDetails?.(root);
    }
  };
  const refreshRoute = (root, routeId) => {
    const badge = root.querySelector('.hhr-patientbar-route');
    if (!badge) return;
    const selected = root.dataset.hhrContextEncounter;
    const mismatch = Boolean(selected && routeId && selected !== String(routeId));
    badge.hidden = !mismatch;
    const bar = root.querySelector('.hhr-center-patientbar');
    if (bar && root.dataset.activeModule === 'recipes') bar.hidden = !mismatch;
    globalThis.HhrLabRequestPatient?.syncDetails?.(root);
  };
  const setOrderEpisode = (root, encId) => {
    root.dataset.hhrContextEncounter = String(encId || '');
    refreshRoute(root, (globalThis.HhrClinicalFormatters || globalThis.HhrPrescriptionPrint)?.resolveEncounterId(window.location.href));
  };
  const prepare = (root, { encId, currentRouteEncounterId }) => {
    root.dataset.selectedEncounterId = encId || '';
    set(root, { encId });
    refreshRoute(root, currentRouteEncounterId());
  };
  globalThis.HhrCenterPatientContext = Object.freeze({ set, prepare, refreshRoute, setOrderEpisode });
})();
