/** MV3 composition root: authorized clinical reads, reports and HHR/Rayen message routing. */
'use strict';

// MV3 requires initial imports. Heavy Excel/PDF vendors load on demand in syslab-offscreen.html.
importScripts(
  'contratos/message-contract.js', 'contratos/clinical-read-error-contract.js', 'contratos/shared-text-dom.js', 'contratos/eloisa-map.js',
  'contratos/clinical-formatters.js', 'contratos/center-bundle-contract.js', 'estado/build-identity.js',
  'estado/extension-diagnostic-snapshot.js', 'contratos/hhr-origin-policy.js',
  'exalab/exalab-background.js', 'exalab/exalab-session-transport.js', 'exalab/exalab-auto-runtime.js', 'contratos/eloisa-patient-code-contract.js',
  'centro/prescription-print-runtime.js', 'fichamedico/fichamedico-manual-patient-code-runtime.js', 'clinico/encounter-navigation.js',
  'listas/worklist-return-state.js', 'gestion-camas/worklist-patient-editor.js', 'entrega-enfermeria/nursing-handoff-connection.js',
  'entrega-enfermeria/nursing-handoff-pilot.js', 'listas/rapa-nui-weather.js', 'listas/hhr-daily-births.js', 'estado/extension-release-check.js',
  'centro/hhr-request-forms.js', 'salud/health-check.js', 'clinico/clinical-day-runtime.js',
  'clinico/clinical-history-coverage.js', 'censo/census-sync-horizon-runtime.js', 'censo/hospitalized-roster-runtime.js', 'censo/capture-read-recovery.js',
  'censo/rayen-sync-bundle-runtime.js', 'censo/sync-bundle-cancellation-runtime.js', 'salud/connection-relay-recovery.js',
  'fichamedico/fichamedico-transport-runtime.js', 'fichamedico/fichamedico-history-read-model.js', 'fichamedico/fichamedico-device-evidence-runtime.js',
  'fichamedico/fichamedico-clinical-client.js', 'clinico/tab-encounter-authorization.js', 'fichamedico/fichamedico-patient-flow-runtime.js',
  'fichamedico/fichamedico-patient-context.js', 'documentos/patient-document-manager-runtime.js', 'gestion-camas/gestion-camas-session.js',
  'gestion-camas/gestion-camas-session-health.js', 'gestion-camas/gestion-camas-health.js', 'gestion-camas/gestion-camas-session-verification.js',
  'gestion-camas/gestion-camas-runtime.js', 'gestion-camas/gestion-camas-egreso-lookup.js', 'gestion-camas/gestion-camas-egreso-query-runtime.js',
  'gestion-camas/gestion-camas-egreso-report-runtime.js', 'gestion-camas/gestion-camas-monthly-cudyr-runtime.js', 'plantillas/nurse-templates-clinical.js',
  'gestion-camas/gestion-camas-active-beds.js', 'gestion-camas/gestion-camas-clinical-cribs.js', 'gestion-camas/gestion-camas-statistical-report-fetcher.js',
  'gestion-camas/gestion-camas-discharge-report-runtime.js', 'gestion-camas/gestion-camas-statistical-evidence-runtime.js',
  'gestion-camas/cudyr-capture-support.js', 'gestion-camas/cudyr-placement-support.js', 'gestion-camas/gestion-camas-cudyr.js',
  'censo/patient-clinical-bundle-runtime.js', 'fichamedico/fichamedico-alert-entry-runtime.js', 'fichamedico/fichamedico-fluid-balance-runtime.js',
  'salud/runtime-generation.js', 'salud/connection-repair-runtime.js', 'salud/health-request-runtime.js',
  'salud/health-push-ordering-runtime.js', 'salud/health-worker-runtime.js', 'salud/relay-reinjection-runtime.js',
  'clinico/clinical-panel-fetch.js',
  'clinico/clinical-panel-history.js', 'clinico/clinical-panel-runtime.js', 'ficha/ficha-evolution-notes.js', 'clinico/clinical-antecedents-attachment.js',
  'clinico/clinical-antecedents-fields.js', 'clinico/clinical-antecedents-cache.js', 'clinico/clinical-antecedents-detail.js',
  'plantillas/nurse-templates-model.js', 'plantillas/nurse-templates-firebase.js', 'plantillas/nurse-templates-runtime.js',
  'fichamedico/treatment-validator-runtime.js', 'ficha/ficha-memory-runtime.js',
  'centro/exam-request-combine-print.js', 'clinico/clinical-timestamps.js', 'fichamedico/fichamedico-claims.js',
  'clinico/clinical-antecedents-window.js', 'clinico/clinical-antecedents-transport.js', 'clinico/clinical-antecedents-sources.js',
  'clinico/clinical-antecedents-runtime.js', 'urgencia/urgency-dau-page.js', 'urgencia/urgency-dau-source.js', 'urgencia/urgency-session-page.js',
  'urgencia/urgency-dau-runtime.js', 'urgencia/urgency-api.js', 'urgencia/urgency-auth-model.js', 'urgencia/urgency-auth-state.js',
  'urgencia/urgency-dau-api.js', 'urgencia/urgency-auth-runtime.js', 'clinico/clinical-write-recovery-policy.js', 'clinico/clinical-write-runtime.js',
  'clinico/clinical-handoff-runtime.js', 'clinico/clinical-checklist-broker.js', 'clinico/clinical-score-runtime.js', 'clinico/clinical-score-write-model.js',
  'clinico/clinical-score-write-runtime.js', 'documentos/hospitalization-report-search-runtime.js', 'documentos/hospitalization-reports-runtime.js',
  'documentos/epicrisis-pdf-download.js', 'documentos/epicrisis-download-runtime.js', 'documentos/zip-store-writer.js',
  'documentos/audit-history-segments.js', 'documentos/audit-day-annex.js', 'documentos/audit-history-reconstruction.js',
  'documentos/audit-documents-runtime.js', 'clinico/clinical-report-runtime.js', 'documentos/document-preview-jobs.js', 'centro/official-pdf-reading.js',
  'clinico/clinical-batch-print-runtime.js', 'clinico/clinical-scales-derivation.js', 'centro/prescription-print.js',
  'syslab/lab-result-parser.js', 'syslab/lab-viewer.js',
  'contratos/offscreen-contract.js', 'syslab/offscreen-coordinator.js', 'documentos/offscreen-document-client.js',
  'syslab/syslab-login-window.js', 'syslab/syslab-session-transport.js', 'syslab/syslab-pdf-filename.js', 'syslab/syslab-pdf-bundle.js',
  'syslab/syslab-runtime.js', 'centro/exam-request-print.js', 'clinico/worker-clinical-handlers.js', 'salud/worker-routes.js',
  'fichamedico/fichamedico-session-dom-helpers.js', 'fichamedico/fichamedico-isolation-normalization.js',
  'fichamedico/fichamedico-treating-physician-sources.js', 'fichamedico/fichamedico-diagnosis-coding.js',
  'fichamedico/fichamedico-treating-physician-normalization.js', 'fichamedico/fichamedico-normalization.js', 'fichamedico/fichamedico-read-resilience.js',
  'fichamedico/fichamedico-capture-cache.js', 'fichamedico/fichamedico-census-runtime.js', 'fichamedico/fichamedico-worker-census-runtime.js',
  'salud/runtime-loader.js',
);
if (!self.HhrClinicalWriteRecoveryPolicy || !self.HhrClinicalWriteRuntime || typeof self.HhrClinicalWriteRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime de escrituras clínicas.');
}
if (!self.HhrGestionCamasEgresoLookup || typeof self.HhrGestionCamasEgresoQueryRuntime?.create !== 'function') {
  throw new Error('No se pudo cargar la política de verificación de egresos.');
}
if (!self.HhrGestionCamasEgresoReportRuntime || typeof self.HhrGestionCamasEgresoReportRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime del reporte de egresos.');
}
if (!self.HhrGestionCamasClinicalCribs) throw new Error('No se pudo cargar el mapeo de cunas RN.');
if (!self.HhrGestionCamasDischargeReportRuntime || typeof self.HhrGestionCamasDischargeReportRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime del informe estadístico de egreso.');
}
if (!self.HhrFichaMedicoWorkerCensusRuntime || typeof self.HhrFichaMedicoWorkerCensusRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el lector de respaldo del censo de Ficha Médico.');
}
if (!self.HhrClinicalHandoffRuntime || typeof self.HhrClinicalHandoffRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime clínico de entrega de turno.');
}
if (!self.HhrClinicalPanelRuntime || typeof self.HhrClinicalPanelRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime de lectura del panel clínico.');
}
if (!self.HhrPatientDocumentManagerRuntime || typeof self.HhrPatientDocumentManagerRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime del Gestor documental.');
}
if (!self.HhrClinicalReportRuntime || typeof self.HhrClinicalReportRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime de informes clínicos.');
}
if (
  !self.HhrClinicalBatchPrintRuntime ||
  typeof self.HhrClinicalBatchPrintRuntime.create !== 'function'
) {
  throw new Error('No se pudo cargar el runtime batch de documentos hospitalizados.');
}
if (!self.HhrClinicalScoreRuntime || typeof self.HhrClinicalScoreRuntime.create !== 'function') {
  throw new Error('No se pudo cargar el runtime de lectura de Scores.');
}
if (
  !self.HhrClinicalScoreWriteModel ||
  !self.HhrClinicalScoreWriteRuntime ||
  typeof self.HhrClinicalScoreWriteRuntime.create !== 'function'
) {
  throw new Error('No se pudo cargar el runtime de escritura de Scores.');
}
if (
  !self.HhrFichaMedicoTransportRuntime ||
  typeof self.HhrFichaMedicoTransportRuntime.create !== 'function'
) {
  throw new Error('No se pudo cargar el runtime de transporte de Ficha Médico.');
}
if (typeof self.HhrFichaMedicoHistoryReadModel?.project !== 'function' ||
    typeof self.HhrFichaMedicoDeviceEvidenceRuntime?.create !== 'function') {
  throw new Error('No se pudieron cargar los modelos de lectura clínica de Ficha Médico.');
}
if (
  !self.HhrFichaMedicoClinicalClient ||
  typeof self.HhrFichaMedicoClinicalClient.create !== 'function'
) {
  throw new Error('No se pudo cargar el cliente clínico de lectura de Ficha Médico.');
}
if (
  !self.HhrFichaMedicoPatientFlowRuntime ||
  typeof self.HhrFichaMedicoPatientFlowRuntime.create !== 'function'
) {
  throw new Error('No se pudo cargar el runtime de trazabilidad de pacientes.');
}
if (
  !self.HhrFichaMedicoPatientContext ||
  typeof self.HhrFichaMedicoPatientContext.create !== 'function'
) {
  throw new Error('No se pudo cargar el contexto clínico de pacientes de Ficha Médico.');
}
if (!self.HhrRayenSyncBundleRuntime || typeof self.HhrRayenSyncBundleRuntime.capture !== 'function') {
  throw new Error('No se pudo cargar el coordinador de sincronización Rayen.');
}
if (!self.HhrRuntimeGeneration || typeof self.HhrRuntimeGeneration.create !== 'function') {
  throw new Error('No se pudo cargar la generación de ejecución de la extensión.');
}
if (!self.HhrConnectionRepairRuntime || typeof self.HhrConnectionRepairRuntime.create !== 'function') {
  throw new Error('No se pudo cargar la reparación limpia de conexiones.');
}

const messageContract = self.HhrRayenMessageContract;
const RUNTIME_MESSAGES = messageContract.types;
const REPORT_FILE = 'Lista_Pacientes_Alta_Administrativa_Rango_Fecha.xls';
const EXTENSION_PROTOCOL_VERSION = 5;
const BACKEND_REQUEST_TIMEOUT_MS = 45_000;
const TAB_MESSAGE_TIMEOUT_MS = 50_000;
const HEALTH_PROBE_TIMEOUT_MS = 5_000;
const CLINICAL_PANEL_REQUEST_TIMEOUT_MS = 15_000;

const runtimeGenerationRuntime = self.HhrRuntimeGeneration.create({ chromeApi: chrome, cryptoApi: crypto });
runtimeGenerationRuntime.start();
const getRuntimeContext = () => runtimeGenerationRuntime.getContext(chrome.runtime.getManifest().version);

const withTimeout = (promise, timeoutMs, message) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(Object.assign(new Error(message), { code: 'HHR_TIMEOUT' })), timeoutMs);
  Promise.resolve(promise).then(
    value => {
      clearTimeout(timeout);
      resolve(value);
    },
    error => {
      clearTimeout(timeout);
      reject(error);
    }
  );
});

const fetchWithTimeout = async (
  url, options,
  timeoutMs = BACKEND_REQUEST_TIMEOUT_MS,
  timeoutMessage = 'Tiempo de espera agotado consultando Eloísa. Reintenta la operación.'
) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...(options || {}), signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw Object.assign(new Error(timeoutMessage), { code: 'source_timeout' });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

let relayReinjectionRuntime = null;
const fichaMedicoTransportRuntime = self.HhrFichaMedicoTransportRuntime.create({
  chrome, withTimeout,
  extensionHealth: self.HhrExtensionHealth, encounterNavigation: self.HhrEncounterNavigation,
  tabMessageTimeoutMs: TAB_MESSAGE_TIMEOUT_MS,
  healthProbeTimeoutMs: HEALTH_PROBE_TIMEOUT_MS,
  recoverMissingReceiver: tabId => relayReinjectionRuntime?.repairActivatedTab(tabId),
});
const {
  sendToMatchingTab, handleSnapshotRequest, handleOpenEncounter,
  health: handleFichaMedicoHealth,
  getFetchInfo: getFichaFetchInfo,
} = fichaMedicoTransportRuntime;

const fichaMedicoClinicalClient = self.HhrFichaMedicoClinicalClient.create({
  resolveFetchInfo: getFichaFetchInfo, fetchWithTimeout,
  defaultTimeoutMs: BACKEND_REQUEST_TIMEOUT_MS,
});

const {
  nursingWorklists: fichaMedicoNursingWorklists,
  resolveSession: resolveFichaClinicalSession,
  fetchDeviceReportBuffer,
  fetchDeviceEvidence,
  fetchScalesReportWithInfo,
  fetchHistoryScales,
  fetchPrescriptionEvents,
  fetchCurrentMedicationEntries,
  fetchEvaluationForms,
  fetchScaleHistoryEvents,
  fetchNutritionOrderEntry,
  fetchTreatmentValidation,
  fetchPatientHeader,
  fetchActiveEncounterRows,
} = fichaMedicoClinicalClient;

const fichaMedicoPatientContext = self.HhrFichaMedicoPatientContext.create({
  crypto,
  TextEncoder,
  resolveSession: resolveFichaClinicalSession,
  fetchPatientHeader,
  fetchActiveEncounterRows,
  fetchScalesReportWithInfo,
  prescriptionPrint: self.HhrPrescriptionPrint,
  warn: (...args) => console.warn(...args),
  now: () => Date.now(),
});

const {
  mapWithConcurrency,
  fichaSessionCacheKey,
  getClinicalReportContext,
  fetchActiveHospitalizedPatients,
  verifyEncounterStillHospitalized,
  verifySelectedEncountersStillHospitalized,
  handlePatientHeaderRequest,
  handleCensusListRequest,
  handleVitalsCensusRequest,
} = fichaMedicoPatientContext;
const patientDocumentManagerRuntime = self.HhrPatientDocumentManagerRuntime.create({
  chrome, getClinicalReportContext, readJson: fichaMedicoClinicalClient.readJson,
  fetchClaims: info => fetchFichaClaims(info), hasClaim: (claims, name) => hasFichaClaim(claims, name),
});
const handleManualPatientCodeRequest = self.HhrFichaMedicoManualPatientCodeRuntime.create({
  resolveSession: resolveFichaClinicalSession, fetchActiveEncounterRows, fetchPatientHeader, fetchDeviceEvidence,
  normalizePatient: fichaMedicoPatientContext.normalizeHospitalizedEncounter, clinicalDayAt: self.HhrClinicalDayRuntime.clinicalDayAt,
  codeContract: self.HhrEloisaPatientCodeContract, cryptoApi: crypto, now: () => Date.now(),
});
const gestionCamasRuntime = self.HhrGestionCamasRuntime.create({
  chrome,
  session: self.HhrGestionCamasSession,
  readFichaFetchInfo: () => getFichaFetchInfo(),
  extensionHealth: self.HhrExtensionHealth,
  withTimeout,
  fetchWithTimeout,
  backendRequestTimeoutMs: BACKEND_REQUEST_TIMEOUT_MS,
  tabMessageTimeoutMs: TAB_MESSAGE_TIMEOUT_MS,
  healthProbeTimeoutMs: HEALTH_PROBE_TIMEOUT_MS,
  recoverMissingReceiver: tabId => relayReinjectionRuntime?.reinjectTab({ tabId, requiredFile: 'contenido/content-gestioncamas.js' }),
});

const {
  markSessionVerified: markGestionCamasSessionVerified,
  captureSession: captureGestionCamasSession,
  handleDocumentReady: handleGestionCamasDocumentReady,
  resolveSession: resolveGestionCamasSession,
  classifyRejection: classifyGestionCamasRejection,
  health: readGestionCamasHealth,
  connect: handleConnectGestionCamas,
  disconnect: handleDisconnectGestionCamas,
} = gestionCamasRuntime;
const handleGestionCamasHealth = self.HhrConnectionRelayRecovery.repairHealth(
  readGestionCamasHealth, () => relayReinjectionRuntime?.reinjectRelay('contenido/content-gestioncamas.js'));
// Chrome discovers candidates from the manifest; the shared policy restricts preview sites.
const HHR_TAB_MATCH_PATTERNS = (chrome.runtime.getManifest().content_scripts || [])
  .filter(entry => (entry.js || []).includes('contenido/content-hhr.js'))
  .flatMap(entry => entry.matches || []);
const handleHhrHealth = self.HhrExtensionHealth.createHhrProbe({
  chromeApi: chrome,
  withTimeout,
  timeoutMs: HEALTH_PROBE_TIMEOUT_MS,
  matches: HHR_TAB_MATCH_PATTERNS, isTargetTab: tab => self.HhrAppOrigins.matchesUrl(tab.url),
});
const healthRelaySelfRepair = self.HhrHealthRelaySelfRepair.create({
  repairRelay: requiredFile => relayReinjectionRuntime?.repairMissingRelay(requiredFile),
  publishHealth: () => healthHeartbeat.pushNow('relay-health-rechecked'),
});
const readExtensionHealthUncached = async (targets = {}) => {
  const runtimeContext = await getRuntimeContext();
  const [fichaMedico, gestionCamas, hhr] = await Promise.all([
    handleFichaMedicoHealth(runtimeContext.runtimeGeneration, targets.fichaMedicoTabIds),
    handleGestionCamasHealth(runtimeContext.runtimeGeneration, targets.gestionCamasTabIds, {
      verifySessions: targets.verifySessions === true,
      bindScope: !Array.isArray(targets.fichaMedicoTabIds) && !Array.isArray(targets.gestionCamasTabIds),
    }),
    handleHhrHealth(runtimeContext),
  ]);
  const report = {
    ...self.HhrExtensionBuildIdentity.withIdentity(chrome.runtime.getManifest(), runtimeContext),
    protocolVersion: EXTENSION_PROTOCOL_VERSION,
    capabilities: [
      'patient-flow-report',
      'statistical-discharge-evidence',
      'patient-clinical-bundle',
      'patient-document-manager',
      'health-push', 'sync-preflight-verification',
      'clean-connection-repair', 'hhr-connection-repair-bridge',
    ],
    checkedAt: new Date().toISOString(),
    fichaMedico,
    gestionCamas,
    hhr,
  };
  healthRelaySelfRepair.schedule(report);
  return report;
};
const { healthReportCache, handleExtensionHealth } = self.HhrHealthRequestRuntime.create({ readHealth: readExtensionHealthUncached, ttlMs: 3000 });
const connectionRepairRuntime = self.HhrConnectionRepairRuntime.create({
  chromeApi: chrome,
  // Repair must probe the tabs it just opened; the 3 s cache would keep answering for the old ones.
  readHealth: targets => readExtensionHealthUncached(targets),
});
const healthHeartbeat = self.HhrHealthHeartbeatRuntime.create({
  chromeApi: chrome, readHealth: () => healthReportCache.read({ force: true }), invalidateHealth: healthReportCache.invalidate,
  isTargetTab: tab => self.HhrAppOrigins.matchesRelayUrl(tab.url),
});
healthHeartbeat.start();
self.HhrHealthTabEventsRuntime.create({ chromeApi: chrome, pushHealth: healthHeartbeat.pushNow }).start();
const offscreenCoordinator = self.HhrOffscreenCoordinator.create({ chrome });
const extensionDiagnosticTracker = self.HhrExtensionDiagnosticSnapshot.createTracker({
  chromeApi: chrome, protocolVersion: EXTENSION_PROTOCOL_VERSION,
  getRuntimeContext, readHealth: () => healthReportCache.read(),
  getOffscreenDiagnostics: () => offscreenCoordinator.getDiagnostics(),
});
relayReinjectionRuntime = self.HhrRelayReinjectionRuntime.create({
  chromeApi: chrome, withTimeout, timeoutMs: HEALTH_PROBE_TIMEOUT_MS,
  onReinjected: () => healthHeartbeat.pushNow('relays-reinjected'),
  onDegradation: code => extensionDiagnosticTracker.recordDegradation(code),
}); relayReinjectionRuntime.start();
const { request: handleEgresoLookup } = self.HhrGestionCamasEgresoQueryRuntime.create({
  resolveSession: resolveGestionCamasSession,
  classifyRejection: classifyGestionCamasRejection,
  markSessionVerified: markGestionCamasSessionVerified,
  fetchWithTimeout,
  authorizeVerifiedEncounter: sender => patientFlowRuntime.captureVerifiedEncounter(sender),
});
// Base64-encode an ArrayBuffer in chunks (btoa chokes on huge apply() arg lists).
const bufferToBase64 = buffer => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
};
const patientFlowRuntime = self.HhrFichaMedicoPatientFlowRuntime.create({ clinicalClient: fichaMedicoClinicalClient, bufferToBase64 });
const waitMs = delay => new Promise(resolve => setTimeout(resolve, delay));
const recentBedsSlot = self.HhrGestionCamasActiveBeds.createRecentBedsSlot({ ttlMs: 10_000, now: () => Date.now() });
const fichaWorkerCensusRuntime = self.HhrFichaMedicoWorkerCensusRuntime.create({
  getFetchInfo: getFichaFetchInfo, fetchWithTimeout, scheduleFetch: fichaMedicoClinicalClient.runScheduled,
  storageLocal: chrome.storage?.local, chromeTabs: chrome.tabs,
});
const readSnapshotWithClinicalCribs = () => self.HhrGestionCamasClinicalCribs.enrichSnapshotRequest(
  extensionDiagnosticTracker.trackCensus(() => fichaWorkerCensusRuntime.readPrimary(handleSnapshotRequest)),
  gestionCamasRuntime, fetchWithTimeout, recentBedsSlot.store
);
const readAuthorizedSnapshot = sender => patientFlowRuntime.authorizeSnapshotResponse(sender, readSnapshotWithClinicalCribs());

const base64ToArrayBuffer = value => {
  const text = String(value || '').replace(/\s/g, '');
  if (!text || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) throw new Error('El PDF de alta recibido no es válido.');
  const binary = atob(text); const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
};
const offscreenDocuments = self.HhrOffscreenDocumentClient.create({
  offscreenCoordinator, bufferToBase64, base64ToArrayBuffer,
});

const egresoReportRuntime = self.HhrGestionCamasEgresoReportRuntime.create({
  downloads: chrome.downloads,
  reportFile: REPORT_FILE,
  resolveSession: () => resolveGestionCamasSession({ requireFichaScope: true }),
  classifyRejection: classifyGestionCamasRejection,
  markSessionVerified: markGestionCamasSessionVerified,
  fetchWithTimeout,
  ensureSpreadsheet: self.HhrExtensionRuntime.ensureSpreadsheet,
  parseWorkbook: offscreenDocuments.parseWorkbook,
  spreadsheet: null,
  bufferToBase64,
});
const { request: handleReportRequest, save: handleReportSave } = egresoReportRuntime;

const monthlyCudyrReports = self.HhrGestionCamasMonthlyCudyrRuntime.create({
  resolveSession: resolveGestionCamasSession, fetchWithTimeout, markSessionVerified: markGestionCamasSessionVerified, bufferToBase64, wait: waitMs,
});

const syncBundleCancellation = self.HhrSyncBundleCancellationRuntime.create();
const handleSyncBundleRequest = (message, sender) =>
  syncBundleCancellation.run(message.requestId, () =>
    patientFlowRuntime.authorizeBundleResponse(
      sender,
      self.HhrRayenSyncBundleRuntime.capture({
        dateStart: message.dateStart,
        dateEnd: message.dateEnd, isCancelled: () => syncBundleCancellation.isCancelled(message.requestId),
        readHealth: options => healthReportCache.read(options),
        readFichaScope: gestionCamasRuntime.readFichaScope,
        // The bundle wrapper authorizes the union of live and report-backed episodes atomically.
        readSnapshot: readSnapshotWithClinicalCribs,
        readReport: handleReportRequest,
      })
    )
  );

const fetchBradenHistoryEvents = (encId, knownInfo) => fetchScaleHistoryEvents(encId, knownInfo, 30);

const clinicalPanelRuntime = self.HhrClinicalPanelRuntime.create({
  fetchClinicalJson: ({ info, path, query, timeoutMs }) =>
    fichaMedicoClinicalClient.readJson({
      info,
      path,
      query,
      timeoutMs,
      timeoutMessage: 'Tiempo de espera agotado consultando Ficha Médico.',
    }).then(result => result.data),
  fetchMedicationPages: self.HhrClinicalPanelFetch.fetchMedicationPages,
  unwrapRequiredSources: self.HhrClinicalPanelFetch.unwrapRequiredSources,
  resolveSession: () => resolveFichaClinicalSession(),
  fetchCurrentValidation: fetchTreatmentValidation, fetchAuditForms: fetchScalesReportWithInfo,
  timeoutMs: CLINICAL_PANEL_REQUEST_TIMEOUT_MS,
});
const handleClinicalPanelRequest = self.HhrClinicalPanelRuntime.createRequestHandler({
  readPanel: clinicalPanelRuntime.handleRequest, listDocuments: patientDocumentManagerRuntime.list, withTimeout,
});

const checkWorklistChartAccess = info => self.HhrWorklistPatientEditor.authorizeChart(fetchFichaClaims, info);
const clinicalReportRuntime = self.HhrClinicalReportRuntime.create({
  chrome,
  crypto,
  TextDecoder,
  fetchWithTimeout,
  getClinicalReportContext,
  getFichaFetchInfo,
  mapWithConcurrency,
  bufferToBase64,
  base64ToArrayBuffer,
  extensionRuntime: self.HhrExtensionRuntime,
  pdfPrint: offscreenDocuments.pdfPrint,
  prescriptionPrint: self.HhrPrescriptionPrint,
  prescriptionPdf: offscreenDocuments.prescriptionPdf,
  epicrisisPdf: offscreenDocuments.epicrisisPdf,
  pdfLib: null,
  checkWorklistChartAccess,
  prepareDocumentPreview: options => documentPreviewJobs.prepare(options),
  now: () => Date.now(),
});

// Security contracts owned and tested directly by clinical-report-runtime.js:
// - invalid identity returns: No se pudo validar el RUN del paciente seleccionado.
// - epicrisis correction receives { expectedPatientRun: normalizedPatientRun }.
// - compact parsing uses officialResult.buffer.slice(0) so the official fallback stays intact.
// - const resolveDischargedEncounterIdByRun keeps filterType '2', getFichaFetchInfo(sender),
//   contextRun !== normalizedPatientRun and verifies candidates with && !rowRun(row).
//   The owner applies this through url.searchParams.set('filterType', '2').
const {
  fetchOfficialPdf,
  fetchPrescriptionReportBuffer,
  fetchIndicationsReportBuffer,
  fetchRegimenReportBuffer,
  downloadPdfBuffer,
  openPdfPrintDialog,
  handleCorrectedEpicrisisPrintRequest,
  handleNursingMedicalEpicrisisPrintRequest,
  createCompletePrescriptionPdf,
} = clinicalReportRuntime;
const { handleExamRequestCombinePrint } = self.HhrExamRequestCombinePrint.create({
  getFichaFetchInfo, mapWithConcurrency, getClinicalReportContext, fetchOfficialPdf, openPdfPrintDialog,
  examRequestPdf: offscreenDocuments.examRequestPdf,
});
const documentPreviewJobs = self.HhrDocumentPreviewJobs.create({
  chromeApi: chrome, cryptoApi: crypto, bufferToBase64, base64ToArrayBuffer,
  openPdfPrintDialog, now: () => Date.now(),
});

const auditDocumentsRuntime = self.HhrAuditDocumentsRuntime.create({
  chromeApi: chrome, getFetchInfo: () => getFichaFetchInfo(), fetchWithTimeout, fetchOfficialPdf,
  mapWithConcurrency, bufferToBase64, zipWriter: self.HhrZipStoreWriter, now: () => Date.now(),
  isHhrTabUrl: url => self.HhrAppOrigins.matchesUrl(url), historySegments: self.HhrAuditHistorySegments,
  historyReconstruction: self.HhrAuditHistoryReconstruction, dayAnnex: self.HhrAuditDayAnnex,
  mergePdfs: offscreenDocuments.mergeRawPdfs, renderAnnex: offscreenDocuments.renderDayAnnex,
});

const fetchStatisticalDischargeReport = self.HhrGestionCamasStatisticalReportFetcher.create({
  resolveSession: resolveGestionCamasSession,
  fetchOfficialPdf,
  markSessionVerified: markGestionCamasSessionVerified,
});
const { download: handleStatisticalDischargeReportDownload } =
  self.HhrGestionCamasDischargeReportRuntime.create({
    fetchReport: fetchStatisticalDischargeReport,
    downloadPdfBuffer,
  });
const { read: handleStatisticalDischargeEvidenceRead } =
  self.HhrGestionCamasStatisticalEvidenceRuntime.create({
    fetchReport: fetchStatisticalDischargeReport,
    bufferToBase64,
    isAuthorized: patientFlowRuntime.isAuthorized,
    authorizationReady: patientFlowRuntime.authorizationReady,
  });

const { collectClinicalTimestampBaseline, hasNewClinicalTimestamp, clinicalRecordKey } = self.HhrClinicalTimestamps;
const clinicalHandlers = self.HhrWorkerClinicalHandlers.create({
  chromeApi: chrome, fetchWithTimeout, bufferToBase64, fetchDeviceEvidence, fetchDeviceReportBuffer,
  fetchScalesReportWithInfo, fetchHistoryScales, resolveFichaClinicalSession, getClinicalReportContext,
  getFichaFetchInfo, verifyEncounterStillHospitalized, fetchFichaClaims: info => fetchFichaClaims(info),
  hasFichaClaim: (claims, name) => hasFichaClaim(claims, name),
  resolveSessionHandoffKind: info => resolveSessionHandoffKind(info),
  patientFlowRuntime, requestForms: self.HhrRequestForms, prescriptionPrint: self.HhrPrescriptionPrint,
  imagingPrint: offscreenDocuments.imagingPrint, openPdfPrintDialog,
  getClinicalHandoffRuntime: () => clinicalHandoffRuntime,
  getClinicalScoreWriteRuntime: () => clinicalScoreWriteRuntime,
});
const clinicalWriteRuntime = self.HhrClinicalWriteRuntime.create({
  chrome,
  storage: chrome.storage.local,
  crypto: globalThis.crypto,
  now: () => Date.now(),
  authorizeRecovery: clinicalHandlers.authorizeClinicalWriteRecovery,
  readRecoveryReview: request => clinicalHandlers.readClinicalWriteRecoveryReview(request),
  recoveryPolicy: self.HhrClinicalWriteRecoveryPolicy,
});

const {
  acknowledge: acknowledgeClinicalWrite,
  recover: handleClinicalWriteRecoveryRequest,
  serializeProtection: serializeClinicalWriteProtection,
  withWriteLock: withClinicalWriteLock,
} = clinicalWriteRuntime;

const { fetchFichaClaims, hasFichaClaim, resolveSessionHandoffKind } = self.HhrFichaMedicoClaims.create({ fetchWithTimeout });

const clinicalHandoffRuntime = self.HhrClinicalHandoffRuntime.create({
  chrome,
  crypto,
  fetchWithTimeout,
  getFichaFetchInfo,
  resolveSessionHandoffKind,
  fetchFichaClaims,
  hasFichaClaim,
  fetchActiveHospitalizedPatients,
  mapWithConcurrency,
  serializeClinicalWriteProtection,
  withClinicalWriteLock: withClinicalWriteLock,
  verifyEncounterStillHospitalized,
  clinicalRecordKey,
  collectClinicalTimestampBaseline,
  hasNewClinicalTimestamp,
  fetchOfficialPdf,
  openPdfPrintDialog,
  prescriptionPrint: self.HhrPrescriptionPrint,
  now: () => Date.now(),
  wait: delay => new Promise(resolve => setTimeout(resolve, delay)),
});

const {
  handleOptionsRequest: handleHandoffOptionsRequest,
  handleSaveRequest: handleHandoffSaveRequest,
  handleReportRequest: handleHandoffReportRequest,
} = clinicalHandoffRuntime;

const clinicalScoreRuntime = self.HhrClinicalScoreRuntime.create({
  chrome,
  crypto,
  fetchWithTimeout,
  getFichaFetchInfo,
  resolveGestionCamasSession, classifyGestionCamasRejection, markGestionCamasSessionVerified, wait: waitMs, consumeRecentBeds: recentBedsSlot.consume,
  nursingWorklists: fichaMedicoNursingWorklists,
  resolveSessionHandoffKind,
  fetchFichaClaims,
  hasFichaClaim,
  fetchActiveHospitalizedPatients,
  mapWithConcurrency,
  fetchScaleHistoryEvents,
  fetchEvaluationForms,
  serializeClinicalWriteProtection,
  verifyEncounterStillHospitalized,
  prescriptionPrint: self.HhrPrescriptionPrint,
  gestionCamasCudyr: self.HhrGestionCamasCudyr,
  now: () => Date.now(),
});

const {
  fetchCudyrCategories,
  fetchCudyrDefinitions,
  getScaleDefinition,
  resolveCudyrFormId,
  readScoresBatch,
  handleOptionsRequest: handleScoresOptionsRequest,
  handleFormRequest: handleScoreFormRequest,
  handleCudyrCategoriesRequest,
} = clinicalScoreRuntime;
const clinicalScoreWriteRuntime = self.HhrClinicalScoreWriteRuntime.create({
  scoreWriteModel: self.HhrClinicalScoreWriteModel,
  fetchWithTimeout,
  fetchFichaClaims,
  hasFichaClaim,
  verifyEncounterStillHospitalized,
  fetchCudyrDefinitions,
  fetchCudyrCategories,
  resolveCudyrFormId,
  getScaleDefinition,
  readScoresBatch,
  fetchScaleHistoryEvents,
  fetchEvaluationForms,
  withClinicalWriteLock,
  clinicalRecordKey,
  collectClinicalTimestampBaseline,
  hasNewClinicalTimestamp,
  prescriptionPrint: self.HhrPrescriptionPrint, wait: waitMs, onCudyrWriteAttempt: recentBedsSlot.clear,
});
const handleScoreSaveRequest = clinicalScoreWriteRuntime.handleSaveRequest;

const clinicalBatchPrintRuntime = self.HhrClinicalBatchPrintRuntime.create({
  chrome,
  crypto,
  getFichaFetchInfo,
  fetchActiveHospitalizedPatients,
  handleSnapshotRequest: () => fichaWorkerCensusRuntime.readPrimary(handleSnapshotRequest),
  mapWithConcurrency,
  fetchPrescriptionEvents,
  fetchBradenHistoryEvents,
  fetchEvaluationForms,
  fetchNutritionOrderEntry,
  verifySelectedEncountersStillHospitalized,
  fichaSessionCacheKey,
  createCompletePrescriptionPdf,
  fetchIndicationsReportBuffer,
  openPdfPrintDialog,
  extensionRuntime: self.HhrExtensionRuntime,
  pdfPrint: offscreenDocuments.pdfPrint,
  prescriptionPrint: self.HhrPrescriptionPrint,
  prescriptionPdf: offscreenDocuments.prescriptionPdf,
  now: () => Date.now(),
});

const {
  handleHospitalizedPrescriptionOptionsRequest,
  handleHospitalizedPrescriptionPrintRequest,
  handleHospitalizedIndicationsOptionsRequest,
  handleHospitalizedIndicationsPrintRequest,
  handleHospitalizedRegimenOptionsRequest,
  handleHospitalizedRegimenPrintRequest,
} = clinicalBatchPrintRuntime;

// The prescription menu of Centro HHR: centro/prescription-print-runtime.js.
const prescriptionPrintRuntime = self.HhrPrescriptionPrintRuntime.create({
  prescriptionPrint: self.HhrPrescriptionPrint, getPrescriptionPdf: () => offscreenDocuments.prescriptionPdf,
  ensurePdf: () => self.HhrExtensionRuntime.ensurePdf(), resolveSession: () => resolveFichaClinicalSession(),
  getFichaFetchInfo: () => getFichaFetchInfo(), getClinicalReportContext, fetchPrescriptionEvents, fetchTreatmentValidation,
  fetchCurrentMedicationEntries, fetchPrescriptionReportBuffer, fetchIndicationsReportBuffer, createCompletePrescriptionPdf,
  openPdfPrintDialog, downloadPdfBuffer,
});
const { handlePrescriptionOptionsRequest, handlePrescriptionPrintRequest, handleIndicationsPrintRequest } = prescriptionPrintRuntime;
const syslabRuntime = self.HhrSyslabPdfBundle.createRuntime({
  chrome, downloadPdfBuffer, withTimeout, offscreenCoordinator, pdfOperations: offscreenDocuments.syslabPdfOps,
});
const clinicalAuthorizationKey = async sender => {
  const session = await resolveFichaClinicalSession({ sender });
  if (session.error) throw new Error(session.error);
  return fichaSessionCacheKey(session.info, sender);
};
const urgencyAuth = self.HhrUrgencyAuth.register({
  chrome, fetchImpl: fetch, getAuthorizationKey: clinicalAuthorizationKey, normalizeRun: self.HhrHospitalizationReportsRuntime.normalizeRun,
});
const urgencyDauRuntime = self.HhrUrgencyDau.create({ chrome, downloadPdfBuffer, native: urgencyAuth });
const clinicalAntecedentsRuntime = self.HhrClinicalAntecedents.create({
  getContext: getClinicalReportContext, readJson: options => fichaMedicoClinicalClient.readJson(options),
  fetchImpl: fetch, openTab: options => chrome.tabs.create(options),
  downloadDau: urgencyDauRuntime.download, prepareDauLogin: urgencyDauRuntime.prepareLogin, getAuthorizationKey: clinicalAuthorizationKey,
});
const releaseCheck = self.HhrExtensionReleaseCheck.create({
  storage: chrome.storage.local, request: (...args) => fetch(...args), installed: chrome.runtime.getManifest().version,
});
// A read of one episode is answered only to the tab that has that episode open.
const authorizeEpisode = async (sender, encId) => {
  await patientFlowRuntime.authorizationReady;
  return patientFlowRuntime.canRequestClinicalEpisode(sender, encId);
};
// What the per-episode clinical reads share: who may read, the session, the reader and the clinical day.
const episodeReadOptions = Object.freeze({
  authorize: authorizeEpisode, resolveSession: resolveFichaClinicalSession,
  readJson: options => fichaMedicoClinicalClient.readJson(options),
  clinicalDayAt: self.HhrClinicalDayRuntime.clinicalDayAt, classify: self.HhrClinicalReadErrors.classify,
});
const handlePatientClinicalBundleRequest = self.HhrPatientClinicalBundleRuntime.create({
  readDevices: clinicalHandlers.handleDeviceReportRequest, readHistory: clinicalHandlers.handleHistoryScalesRequest,
  readForms: clinicalHandlers.handleScalesReportRequest,
  readAlerts: self.HhrFichaMedicoAlertEntryRuntime.create(episodeReadOptions).fetchAlertEntries,
  readFluidBalance: self.HhrFichaMedicoFluidBalanceRuntime.create(episodeReadOptions).fetchFluidBalance,
});
const worklistPatientEditor = self.HhrWorklistPatientEditor.create({
  chrome, getContext: getClinicalReportContext, getInfo: getFichaFetchInfo, checkAccess: checkWorklistChartAccess,
});
const nursingHandoffPilot = self.HhrNursingHandoffPilot.create({
  chrome, getContext: getClinicalReportContext, getInfo: getFichaFetchInfo, checkAccess: checkWorklistChartAccess,
  getSessionKey: fichaSessionCacheKey,
});
const clinicalChecklists = self.HhrClinicalChecklistBroker.create({ chrome, resolveSession: resolveFichaClinicalSession,
  getContext: getClinicalReportContext, encounterFromUrl: self.HhrPrescriptionPrint.resolveEncounterId });
// The reader on the Evolución card: the evolutions of the episode its own tab has open, read only.
const evolutionNotes = self.HhrFichaEvolutionNotes.create({
  resolveSession: resolveFichaClinicalSession, readJson: fichaMedicoClinicalClient.readJson,
  encounterOf: self.HhrPrescriptionPrint.resolveEncounterId, authorize: authorizeEpisode,
});
const pendingBundleLoads = new Map();
const handleLoadCenterBundle = async (message, sender) => {
  const contract = self.HhrCenterBundleContract;
  const tabId = sender?.tab?.id;
  const senderUrl = sender?.url || sender?.tab?.url;
  if (!contract || sender?.id !== chrome.runtime.id || !Number.isInteger(tabId) || !contract.isAllowedSenderUrl(senderUrl)) {
    return { ok: false, error: 'Origen no autorizado para cargar paquetes diferidos.' };
  }
  const bundleName = typeof message?.bundle === 'string' && message.bundle.trim() ? message.bundle.trim() : 'center';
  const bundle = contract.getBundle(bundleName);
  if (!bundle) return { ok: false, error: 'Paquete diferido no reconocido.' };
  const frameId = Number.isInteger(sender?.frameId) ? sender.frameId : 0;
  const target = Number.isInteger(sender?.frameId) ? { tabId, frameIds: [sender.frameId] } : { tabId };
  const key = `${tabId}:${frameId}:${bundleName}`;
  if (pendingBundleLoads.has(key)) return pendingBundleLoads.get(key);
  const task = (async () => {
    try {
      if (bundle.css.length) await chrome.scripting.insertCSS({ target, files: [...bundle.css] });
      await chrome.scripting.executeScript({ target, world: 'ISOLATED', files: [...bundle.files] });
      return { ok: true, bundle: bundleName, count: bundle.files.length };
    } catch (error) {
      const msg = String(error?.message || error || '');
      if (/no tab with id|tab was closed|frame was removed|showing error page|cannot access contents/i.test(msg)) {
        return { ok: false, reason: 'tab_uninjectable' };
      }
      extensionDiagnosticTracker.recordDegradation('lazy_bundle_failed');
      return { ok: false, error: 'No se pudo cargar el paquete solicitado.' };
    }
  })().finally(() => { if (pendingBundleLoads.get(key) === task) pendingBundleLoads.delete(key); });
  pendingBundleLoads.set(key, task);
  return task;
};
const runtimeMessageRoutes = self.HhrWorkerRoutes.create({
  messages: RUNTIME_MESSAGES, healthHeartbeat, clinicalHandlers, evolutionNotes, clinicalChecklists,
  handleLoadCenterBundle, handleExtensionDiagnostic: extensionDiagnosticTracker.handleRequest,
  handleReportDegradation: extensionDiagnosticTracker.handleDegradationReport,
  treatmentValidator: self.HhrTreatmentValidator.create({ client: fichaMedicoClinicalClient, authorize: authorizeEpisode }),
  nurseTemplates: self.HhrNurseTemplatesRuntime.forWorker(fichaMedicoClinicalClient, authorizeEpisode),
  fichaMemory: self.HhrFichaMemoryRuntime.forWorker(fichaMedicoClinicalClient, authorizeEpisode),
  hospitalizedRoster: self.HhrHospitalizedRosterRuntime.create({
    resolveSession: resolveFichaClinicalSession, fetchActiveEncounterRows,
    normalizeHospitalizedEncounter: fichaMedicoPatientContext.normalizeHospitalizedEncounter,
    activeHospitalizedEncounters: self.HhrPrescriptionPrint.activeHospitalizedEncounters,
  }),
  fetchForecast: self.HhrRapaNuiWeather.fetchForecast, readDailyBirths: () => self.HhrDailyBirths.read(),
  releaseCheck, nursingHandoffPilot, worklistReturnHandle: self.HhrWorklistReturnState.handle,
  worklistPatientEditor, clinicalReportRuntime, handleExtensionHealth,
  getRuntimeContextForSender: sender => runtimeGenerationRuntime.getContextForSender(chrome.runtime.getManifest().version, sender),
  connectionRepairRuntime, captureGestionCamasSession, handleGestionCamasDocumentReady,
  handleConnectGestionCamas, handleDisconnectGestionCamas, recentBedsSlot, auditDocumentsRuntime,
  patientFlowRuntime, urgencyAuth, readAuthorizedSnapshot, handleSyncBundleRequest,
  syncBundleCancellation, handleOpenEncounter, handleEgresoLookup,
  monthlyCudyrRoutes: route => self.HhrGestionCamasMonthlyCudyrRuntime.routes({
    types: RUNTIME_MESSAGES, route, monthly: monthlyCudyrReports,
    readDischarges: handleReportRequest, saveDischarges: handleReportSave,
  }),
  handleStatisticalDischargeReportDownload, handleStatisticalDischargeEvidenceRead,
  handleCudyrCategoriesRequest, patientDocumentManagerRuntime, handlePatientHeaderRequest,
  handleManualPatientCodeRequest, handleCensusListRequest, handleVitalsCensusRequest,
  handlePatientClinicalBundleRequest, handleClinicalPanelRequest, clinicalAntecedentsRuntime,
  syslabRuntime, documentPreviewJobs, handlePrescriptionOptionsRequest, handlePrescriptionPrintRequest,
  handleCorrectedEpicrisisPrintRequest, handleNursingMedicalEpicrisisPrintRequest,
  handleExamRequestCombinePrint, handleHospitalizedPrescriptionOptionsRequest,
  handleHospitalizedPrescriptionPrintRequest, handleIndicationsPrintRequest,
  handleHospitalizedIndicationsOptionsRequest, handleHospitalizedIndicationsPrintRequest,
  handleHospitalizedRegimenOptionsRequest, handleHospitalizedRegimenPrintRequest,
  handleHandoffOptionsRequest, handleHandoffSaveRequest, handleHandoffReportRequest,
  handleScoresOptionsRequest, handleScoreFormRequest, handleScoreSaveRequest,
  acknowledgeClinicalWrite, handleClinicalWriteRecoveryRequest,
});

chrome.runtime.onMessage.addListener(messageContract.createRuntimeRouter(runtimeMessageRoutes));
