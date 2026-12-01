/**
 * Canonical on-demand script bundle for Centro HHR modal workflows in Ficha Médico (ISOLATED world).
 * Loaded lazily on the first Centro HHR interaction instead of on every Ficha Médico page load.
 */
(function (root) {
  'use strict';
  if (root.HhrCenterBundleContract) return;

  const ALLOWED_ORIGIN = 'https://fichamedico.rayensalud.cl';

  const files = Object.freeze([
    'centro/hhr-lab-request-styles.js',
    'centro/hhr-center-styles.js',
    'centro/hhr-center-preferences.js',
    'centro/hhr-center-panel-runtime.js',
    'centro/hhr-center-workspace-styles.js',
    'centro/hhr-center-patient-context.js',
    'centro/hhr-request-drafts.js',
    'centro/hhr-read-recovery.js',
    'centro/hhr-center-settings.js',
    'centro/hhr-center-shell-runtime.js',
    'centro/hhr-document-preview-runtime.js',
    'centro/hhr-prescription-center.js',
    'centro/hhr-hospitalized-documents-center.js',
    'centro/hhr-lab-request-patient.js',
    'centro/hhr-lab-selection-runtime.js',
    'centro/hhr-lab-center.js',
    'centro/hhr-request-forms.js',
    'centro/hhr-imaging-request-view.js',
    'centro/hhr-imaging-center.js',
    'syslab/lab-result-parser.js',
    'syslab/lab-viewer.js',
  ]);

  const isLoaded = (scope = root) => Boolean(
    scope &&
      scope.HhrCenterStyles &&
      scope.HhrCenterShellRuntime &&
      scope.HhrPrescriptionCenterRuntime &&
      scope.HhrHospitalizedDocumentsCenterRuntime &&
      scope.HhrLabCenterRuntime &&
      scope.HhrRequestForms &&
      scope.HhrLabViewer
  );

  const isAllowedSenderUrl = url => {
    try {
      const parsed = new URL(String(url || ''));
      return parsed.origin === ALLOWED_ORIGIN;
    } catch (_error) {
      return false;
    }
  };

  root.HhrCenterBundleContract = Object.freeze({
    ALLOWED_ORIGIN,
    files,
    isLoaded,
    isAllowedSenderUrl,
  });
})(typeof self !== 'undefined' ? self : globalThis);
