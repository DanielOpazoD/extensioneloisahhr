/**
 * Canonical on-demand script/style bundles for deferred Ficha Médico workflows (ISOLATED world).
 * Loaded lazily on first user interaction instead of eagerly on every Ficha Médico page load.
 */
(function (root) {
  'use strict';
  if (root.HhrCenterBundleContract) return;

  const ALLOWED_ORIGIN = 'https://fichamedico.rayensalud.cl';

  const centerFiles = Object.freeze([
    'centro/hhr-clinical-write-client-runtime.js',
    'salud/hhr-connection-action-model.js',
    'salud/hhr-connection-repair-controls.js',
    'salud/hhr-connection-center-runtime.js',
    'centro/hhr-lab-request-styles.js',
    'centro/hhr-center-modules-styles.js',
    'centro/hhr-center-styles.js',
    'centro/hhr-center-preferences.js',
    'centro/hhr-center-panel-runtime.js',
    'centro/hhr-center-workspace-styles.js',
    'centro/hhr-center-patient-context.js',
    'centro/hhr-request-drafts.js',
    'centro/hhr-read-recovery.js',
    'centro/hhr-eloisa-speed-panel.js',
    'centro/hhr-center-settings.js',
    'centro/hhr-center-shell-runtime.js',
    'centro/hhr-document-preview-runtime.js',
    'centro/hhr-prescription-center.js',
    'centro/hhr-hospitalized-documents-center.js',
    'centro/hhr-lab-request-patient.js',
    'centro/hhr-lab-selection-runtime.js',
    'centro/hhr-lab-analysis-view.js',
    'centro/hhr-lab-center.js',
    'centro/hhr-request-forms.js',
    'centro/hhr-imaging-request-view.js',
    'centro/hhr-imaging-center.js',
    'centro/hhr-antecedents-center.js',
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
    'plantillas/hhr-nurse-templates-confirm.js',
    'plantillas/hhr-nurse-templates-manager.js',
    'plantillas/hhr-nurse-templates-picker.js',
  ]);

  const checklistsFiles = Object.freeze([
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

  const fichaMarks = 'ficha/hhr-ficha-marks.js';
  const worklistFiles = Object.freeze([
    'listas/hhr-worklist-drawer.js',
    'listas/worklist-return-navigation.js',
    fichaMarks,
    'listas/hhr-worklist-cudyr.js',
    'listas/hhr-worklist-rows.js',
    'listas/hhr-native-worklist-presentation.js',
  ]);

  const worklistCss = Object.freeze([
    'listas/hhr-nursing-worklist.css',
    'listas/hhr-worklist-cudyr.css',
  ]);

  const fichaViewPrereqs = Object.freeze([
    'contratos/shared-text-dom.js',
    'contratos/clinical-formatters.js',
    'ficha/hhr-dom-observer-hub.js',
  ]);

  const fichaViewFiles = Object.freeze([
    'ficha/hhr-ficha-order-details.js',
    'ficha/hhr-ficha-validator.js',
    'ficha/hhr-ficha-reading-surfaces.js',
    'ficha/hhr-ficha-vital-strip.js',
    'ficha/hhr-ficha-summary-density.js',
    'ficha/hhr-ficha-professional-name.js',
    fichaMarks,
    'ficha/hhr-ficha-window-drag.js',
    'ficha/hhr-ficha-windows.js',
    'ficha/hhr-ficha-news.js',
    'ficha/hhr-ficha-folds.js',
    'ficha/hhr-ficha-reading-labels.js',
    'ficha/hhr-ficha-round-map.js',
    'ficha/hhr-ficha-round-layout.js',
    'clinico/clinical-assessment-clock.js',
    'clinico/clinical-checklist-note-format.js',
    'clinico/clinical-checklist-braden-templates.js',
    'clinico/clinical-checklist-braden.js',
    'clinico/clinical-braden-notes.js',
    'clinico/clinical-checklist-falls.js',
    'clinico/clinical-scale-history.js',
    'ficha/hhr-ficha-evolution-reader.js',
    'ficha/hhr-ficha-evolution-stack.js',
    'ficha/hhr-ficha-evolution-authors.js',
    'ficha/hhr-ficha-lab-model.js',
    'ficha/hhr-ficha-lab-trend.js',
    'ficha/hhr-ficha-labs.js',
    'ficha/hhr-ficha-instruments.js',
    'ficha/hhr-ficha-note-reader.js',
    'ficha/hhr-ficha-patient-switcher.js',
    'ficha/hhr-ficha-allergy-modal.js',
    'ficha/hhr-ficha-patient-bar.js',
    'ficha/hhr-ficha-transitions.js',
    'ficha/hhr-eloisa-sections.js',
    'ficha/hhr-ficha-section-report.js',
    'ficha/hhr-ficha-summary-actions.js',
    'ficha/hhr-ficha-daily-reports.js',
    'ficha/hhr-native-ficha-presentation.js',
    'clinico/clinical-checklist-evolution.js',
    'ficha/hhr-ficha-dialog-parts.js',
    'ficha/hhr-ficha-dialogs.js',
    'ficha/hhr-ficha-drafts.js',
  ]);

  // Tools inside a dialog or on-demand Evolución tabs have no role in the initial geometry of the summary.
  const fichaReferenceCss = Object.freeze([
    'ficha/hhr-ficha-surgical-protocol.css',
    'ficha/hhr-ficha-evolution-workspace.css',
    'ficha/hhr-ficha-vital-history.css',
  ]);

  const fichaViewCss = Object.freeze([
    'ficha/hhr-ficha-themes.css',
    'ficha/hhr-ficha-controls.css',
    'ficha/hhr-ficha-patient-switcher.css',
    'ficha/hhr-ficha-patient-bar.css',
    'ficha/hhr-ficha-order-details.css',
    'ficha/hhr-ficha-table-axes.css',
    'ficha/hhr-ficha-reading-labels.css',
    'ficha/hhr-ficha-dialogs.css',
    'ficha/hhr-ficha-windows.css',
    'ficha/hhr-ficha-summary-actions.css',
    'ficha/hhr-ficha-daily-reports.css',
    'ficha/hhr-ficha-round-layout.css',
    'ficha/hhr-ficha-evolution-authors.css',
    'ficha/hhr-ficha-evolution-stack.css',
    'ficha/hhr-ficha-reading-flow.css',
    'ficha/hhr-ficha-instruments.css',
    'ficha/hhr-ficha-folds.css',
    'ficha/hhr-ficha-transitions.css',
  ]);

  const fichaHistoryFiles = Object.freeze(['ficha/hhr-history-date-navigation.js']);
  const fichaHistoryCss = Object.freeze(['ficha/hhr-ficha-history.css']);
  const fichaCarePlanFiles = Object.freeze([
    'ficha/hhr-ficha-free-plan-presets.js',
    'ficha/hhr-ficha-free-plan-bar.js',
    'ficha/hhr-ficha-free-plan.js',
    'ficha/hhr-ficha-care-picker.js',
    'ficha/hhr-ficha-care-plan-ronda.js',
    'ficha/hhr-ficha-care-plan.js',
  ]);
  const fichaCarePlanCss = Object.freeze(['ficha/hhr-ficha-care-plan.css']);
  const fichaDischargeFiles = Object.freeze(['ficha/hhr-ficha-discharge.js']);
  const fichaDischargeCss = Object.freeze(['ficha/hhr-ficha-discharge.css']);

  const mainCensusFallbackFiles = Object.freeze([
    'fichamedico/fichamedico-isolation-normalization.js',
    'fichamedico/fichamedico-treating-physician-sources.js',
    'fichamedico/fichamedico-treating-physician-normalization.js',
    'fichamedico/fichamedico-diagnosis-coding.js',
    'fichamedico/fichamedico-normalization.js',
    'fichamedico/fichamedico-capture-cache.js',
    'fichamedico/fichamedico-census-runtime.js',
    'fichamedico/fichamedico-main-census-bridge.js',
  ]);

  const emptyCss = Object.freeze([]);

  const isCenterLoaded = (scope = root) => Boolean(
    scope &&
      scope.HhrClinicalWriteClientRuntime &&
      scope.HhrConnectionCenterRuntime &&
      scope.HhrCenterStyles &&
      scope.HhrCenterShellRuntime &&
      scope.HhrPrescriptionCenterRuntime &&
      scope.HhrHospitalizedDocumentsCenterRuntime &&
      scope.HhrLabCenterRuntime &&
      scope.HhrAntecedentsCenterRuntime &&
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
    worklist: Object.freeze({
      files: worklistFiles,
      css: worklistCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrNativeWorklistPresentation),
    }),
    'ficha-view': Object.freeze({
      prereqs: fichaViewPrereqs,
      files: fichaViewFiles,
      css: fichaViewCss,
      isLoaded: (scope = root) => Boolean(
        scope &&
          typeof scope.HhrNativeFichaPresentation?.create === 'function' &&
          typeof scope.HhrFichaInstruments?.createPresentation === 'function' &&
          typeof scope.HhrFichaDialogs?.observeForms === 'function' &&
          typeof scope.HhrFichaLabs?.create === 'function' &&
          scope.document?.documentElement &&
          scope.getComputedStyle(scope.document.documentElement).getPropertyValue('--hhr-ficha-styles-ready').trim() === '1'
      ),
    }),
    'ficha-reference': Object.freeze({
      files: Object.freeze([
        'ficha/hhr-ficha-vital-analysis.js',
        'ficha/hhr-ficha-radiology.js',
        'ficha/hhr-ficha-surgical-protocol.js',
        'ficha/hhr-ficha-evolution-references.js',
        'ficha/hhr-ficha-evolution-workspace.js',
        'ficha/hhr-ficha-prescription-layout.js',
        'ficha/hhr-ficha-prescription-dialog.js',
        'ficha/hhr-ficha-vital-series.js',
        'ficha/hhr-ficha-vital-plot.js',
        'ficha/hhr-ficha-vital-history.js',
      ]),
      css: fichaReferenceCss,
      isLoaded: (scope = root) => Boolean(
        scope?.HhrFichaVitalHistory?.open &&
        typeof scope?.HhrFichaEvolutionWorkspace?.create === 'function' &&
        typeof scope?.HhrFichaPrescriptionDialog?.syncAll === 'function' &&
        scope.document?.documentElement &&
        scope.getComputedStyle(scope.document.documentElement).getPropertyValue('--hhr-reference-ready').trim() === '1'
      ),
    }),
    'eloisa-drift': Object.freeze({
      files: Object.freeze(['estado/eloisa-drift-skeleton.js']),
      css: emptyCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrEloisaDriftSkeleton),
    }),
    reminders: Object.freeze({
      files: Object.freeze(['ficha/hhr-ficha-reminders.js']),
      css: Object.freeze(['ficha/hhr-ficha-reminders.css']),
      isLoaded: (scope = root) => Boolean(scope && scope.HhrFichaReminders && !scope.HhrFichaReminders.__lazy),
    }),
    'ficha-history': Object.freeze({
      files: fichaHistoryFiles,
      css: fichaHistoryCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrHistoryDateNavigation),
    }),
    'ficha-care-plan': Object.freeze({
      files: fichaCarePlanFiles,
      css: fichaCarePlanCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrFichaCarePlan && scope.HhrFichaFreePlan && scope.HhrFichaCarePicker),
    }),
    'ficha-discharge': Object.freeze({
      files: fichaDischargeFiles,
      css: fichaDischargeCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrFichaDischarge),
    }),
    'care-execution': Object.freeze({
      files: Object.freeze(['ficha/hhr-care-execution.js']),
      css: emptyCss,
      isLoaded: (scope = root) => Boolean(scope && typeof scope.HhrCareExecution?.create === 'function'),
    }),
    'menu-actions': Object.freeze({
      files: Object.freeze([
        'centro/hhr-discharge-actions-runtime.js',
        'centro/hhr-medication-actions-runtime.js',
      ]),
      css: emptyCss,
      isLoaded: (scope = root) => Boolean(
        scope &&
          typeof scope.HhrDischargeActionsRuntime?.create === 'function' &&
          typeof scope.HhrMedicationActionsRuntime?.create === 'function'
      ),
    }),
    'exam-request-print': Object.freeze({
      files: Object.freeze([
        'centro/exam-request-dom.js',
        'contenido/content-exam-request-print.js',
      ]),
      css: emptyCss,
      isLoaded: (scope = root) => Boolean(scope && scope.HhrExamRequestPrintUi && scope.HhrExamRequestPrint),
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
    mainCensusFallbackFiles,
    getBundle,
    isLoaded: isCenterLoaded,
    isAllowedSenderUrl,
  });
})(typeof self !== 'undefined' ? self : globalThis);
