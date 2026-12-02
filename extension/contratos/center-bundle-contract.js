/**
 * Canonical on-demand script/style bundles for deferred Ficha Médico workflows (ISOLATED world).
 * Loaded lazily on first user interaction instead of eagerly on every Ficha Médico page load.
 */
(function (root) {
  'use strict';
  if (root.HhrCenterBundleContract) return;

  const ALLOWED_ORIGIN = 'https://fichamedico.rayensalud.cl';

  const centerFiles = Object.freeze([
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

  const templatesFiles = Object.freeze([
    'plantillas/nurse-templates-model.js',
    'plantillas/nurse-templates-clinical.js',
    'plantillas/hhr-nurse-templates-fields.js',
    'plantillas/hhr-nurse-templates-channel.js',
    'plantillas/hhr-nurse-templates-styles.js',
    'plantillas/hhr-nurse-templates-tokens.js',
    'plantillas/hhr-nurse-templates-insert.js',
    'plantillas/hhr-nurse-templates-patient.js',
    'plantillas/hhr-nurse-templates-manager.js',
    'plantillas/hhr-nurse-templates-picker.js',
  ]);

  const checklistsFiles = Object.freeze([
    'clinico/clinical-checklist-braden-templates.js',
    'clinico/clinical-checklist-braden.js',
    'clinico/clinical-checklist-falls-view.js',
    'clinico/clinical-checklist-actions.js',
    'clinico/clinical-checklist-assessment-view.js',
    'clinico/clinical-checklist-dialog.js',
  ]);

  const checklistsCss = Object.freeze(['clinico/clinical-checklist.css']);

  const nursingHandoffFiles = Object.freeze([
    'entrega-enfermeria/nursing-handoff-dialog.js',
  ]);

  const nursingHandoffCss = Object.freeze([
    'entrega-enfermeria/nursing-handoff-dialog.css',
  ]);

  const emptyCss = Object.freeze([]);

  const isCenterLoaded = (scope = root) => Boolean(
    scope &&
      scope.HhrCenterStyles &&
      scope.HhrCenterShellRuntime &&
      scope.HhrPrescriptionCenterRuntime &&
      scope.HhrHospitalizedDocumentsCenterRuntime &&
      scope.HhrLabCenterRuntime &&
      scope.HhrRequestForms &&
      scope.HhrLabViewer
  );

  const bundles = Object.freeze({
    center: Object.freeze({
      files: centerFiles,
      css: emptyCss,
      isLoaded: isCenterLoaded,
    }),
    templates: Object.freeze({
      files: templatesFiles,
      css: emptyCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrNurseTemplatesPicker),
    }),
    checklists: Object.freeze({
      files: checklistsFiles,
      css: checklistsCss,
      isLoaded: (scope = root) => Boolean(scope && scope.hhrClinicalChecklistDialogInstalled),
    }),
    'nursing-handoff': Object.freeze({
      files: nursingHandoffFiles,
      css: nursingHandoffCss,
      isLoaded: (scope = root) => Boolean(scope && scope.__hhrNursingHandoffMounted),
    }),
  });

  const getBundle = name => {
    const key = typeof name === 'string' && name.trim() ? name.trim() : 'center';
    return Object.prototype.hasOwnProperty.call(bundles, key) ? bundles[key] : null;
  };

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
    files: centerFiles,
    bundles,
    getBundle,
    isLoaded: isCenterLoaded,
    isAllowedSenderUrl,
  });
})(typeof self !== 'undefined' ? self : globalThis);
