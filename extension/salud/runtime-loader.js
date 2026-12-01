/**
 * Verifies runtimes registered during the initial MV3 service-worker evaluation.
 * Heavy Excel/PDF vendors live in the shared offscreen document; the worker verifies either
 * its offscreen client or direct modules (unit tests).
 */
(function (root) {
  'use strict';

  var requireGroup = function (name, ready) {
    if (!ready()) {
      throw new Error(
        'No se pudo inicializar el módulo ' + name + '. Recarga la extensión y vuelve a intentarlo.'
      );
    }
  };

  var hasOffscreenClient = function () {
    return Boolean(root.HhrOffscreenDocumentClient && typeof root.HhrOffscreenDocumentClient.create === 'function');
  };

  var ensurePdf = function () {
    requireGroup(
      'PDF',
      function () {
        return hasOffscreenClient() || Boolean(
          root.HhrPrescriptionPdf &&
          root.HhrPdfPrint &&
          root.HhrExamRequestPrintUi &&
          root.HhrExamRequestPdf
        );
      }
    );
  };

  var ensureSpreadsheet = function () {
    requireGroup(
      'XLS',
      function () { return hasOffscreenClient() || Boolean(root.XLSX && root.RayenReportParser); }
    );
  };

  root.HhrExtensionRuntime = {
    ensurePdf: ensurePdf,
    ensureSpreadsheet: ensureSpreadsheet,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = root.HhrExtensionRuntime;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
