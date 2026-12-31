/** MV3 composition root: authorized clinical reads, reports and HHR/Rayen message routing. */
'use strict';

// MV3 requires initial imports. Heavy Excel/PDF vendors load on demand in syslab-offscreen.html.
importScripts(
  'contratos/message-contract.js', 'contratos/clinical-read-error-contract.js', 'contratos/shared-text-dom.js', 'contratos/eloisa-map.js',
  'contratos/eloisa-feature-policy.js', 'estado/eloisa-feature-policy-runtime.js',
  'contratos/clinical-formatters.js', 'contratos/center-bundle-contract.js', 'estado/build-identity.js',
  'estado/extension-diagnostic-snapshot.js', 'estado/eloisa-drift-reporter.js', 'contratos/hhr-origin-policy.js',
  'exalab/exalab-session-transport.js', 'exalab/exalab-background.js', 'contratos/eloisa-patient-code-contract.js',
  'centro/prescription-print-runtime.js', 'fichamedico/fichamedico-manual-patient-code-runtime.js', 'clinico/encounter-navigation.js',
  'listas/worklist-return-state.js', 'gestion-camas/worklist-patient-editor.js', 'entrega-enfermeria/nursing-handoff-connection.js',
  'entrega-enfermeria/nursing-handoff-pilot.js', 'listas/rapa-nui-weather.js', 'listas/hhr-daily-births.js', 'estado/extension-release-check.js',
  'centro/hhr-request-forms.js', 'salud/health-check.js', 'clinico/clinical-day-runtime.js',
  'censo/rayen-sync-bundle-runtime.js', 'salud/connection-relay-recovery.js',
  'fichamedico/fichamedico-clinical-source.js',
  'fichamedico/fichamedico-fluid-balance-runtime.js',
  'fichamedico/fichamedico-transport-runtime.js', 'fichamedico/fichamedico-history-read-model.js', 'fichamedico/fichamedico-device-evidence-runtime.js',
  'fichamedico/fichamedico-clinical-client.js', 'clinico/tab-encounter-authorization.js', 'fichamedico/fichamedico-patient-flow-runtime.js',
  'fichamedico/fichamedico-patient-context.js', 'documentos/patient-document-manager-runtime.js', 'gestion-camas/gestion-camas-session.js',
  'gestion-camas/gestion-camas-health.js',
  'gestion-camas/gestion-camas-runtime.js', 'gestion-camas/gestion-camas-egreso-lookup.js', 'gestion-camas/gestion-camas-egreso-query-runtime.js',
  'gestion-camas/gestion-camas-egreso-report-runtime.js', 'gestion-camas/gestion-camas-monthly-cudyr-runtime.js',
  'gestion-camas/gestion-camas-active-beds.js', 'gestion-camas/gestion-camas-clinical-cribs.js',
  'gestion-camas/gestion-camas-discharge-report-runtime.js',
  'gestion-camas/gestion-camas-cudyr.js',
  'censo/patient-clinical-bundle-runtime.js', 'fichamedico/fichamedico-alert-entry-runtime.js',
  'salud/runtime-generation.js', 'salud/connection-repair-runtime.js', 'salud/health-request-runtime.js',
  'salud/health-push-ordering-runtime.js', 'salud/health-worker-runtime.js', 'salud/relay-reinjection-runtime.js',
  'clinico/clinical-assessment-clock.js', 'clinico/clinical-checklist-note-format.js', 'clinico/clinical-checklist-braden-templates.js',
  'clinico/clinical-checklist-braden.js', 'clinico/clinical-braden-notes.js', 'clinico/clinical-checklist-falls.js', 'clinico/clinical-scale-history.js',
  'clinico/clinical-panel-runtime.js', 'ficha/ficha-evolution-notes.js', 'clinico/clinical-antecedents-model.js',
  'plantillas/nurse-templates-model.js', 'plantillas/nurse-templates-clinical.js', 'ficha/hhr-ficha-free-plan-presets.js',
  'plantillas/nurse-templates-firebase.js', 'plantillas/nurse-templates-runtime.js',
  'fichamedico/treatment-validator-runtime.js', 'ficha/ficha-memory-runtime.js',
  'centro/exam-request-combine-print.js', 'clinico/clinical-timestamps.js', 'fichamedico/fichamedico-claims.js',
  'clinico/clinical-antecedents-runtime.js', 'urgencia/urgency-auth-runtime.js', 'urgencia/urgency-dau-runtime.js',
  'pabellon/pabellon-protocol-parser.js', 'pabellon/pabellon-auth.js', 'pabellon/pabellon-client.js',
  'clinico/clinical-write-recovery-policy.js', 'clinico/clinical-write-runtime.js',
  'clinico/clinical-handoff-runtime.js', 'clinico/clinical-checklist-broker.js', 'clinico/clinical-score-runtime.js', 'clinico/clinical-score-write-model.js',
  'clinico/care-usage-audit-runtime.js',
  'clinico/clinical-score-write-runtime.js', 'documentos/hospitalization-reports-runtime.js',
  'documentos/epicrisis-download-runtime.js', 'documentos/zip-store-writer.js',
  'documentos/audit-day-annex.js', 'documentos/audit-history-reconstruction.js',
  'documentos/audit-documents-runtime.js', 'clinico/clinical-report-runtime.js', 'documentos/document-preview-jobs.js', 'centro/official-pdf-reading.js',
  'clinico/clinical-batch-print-runtime.js', 'clinico/clinical-scales-derivation.js', 'centro/prescription-print.js',
  'syslab/lab-result-parser.js', 'syslab/lab-viewer.js',
  'contratos/offscreen-contract.js', 'syslab/offscreen-coordinator.js', 'documentos/offscreen-document-client.js',
  'syslab/syslab-session-transport.js',
  'syslab/episode-labs.js',
  'syslab/syslab-runtime.js', 'centro/exam-request-print.js', 'clinico/worker-clinical-handlers.js', 'salud/worker-routes.js',
  'fichamedico/fichamedico-session-dom-helpers.js', 'fichamedico/fichamedico-isolation-normalization.js',
  'fichamedico/fichamedico-treating-physician-sources.js', 'fichamedico/fichamedico-diagnosis-coding.js',
  'fichamedico/fichamedico-treating-physician-normalization.js', 'fichamedico/fichamedico-normalization.js', 'fichamedico/fichamedico-read-resilience.js',
  'fichamedico/fichamedico-capture-cache.js', 'fichamedico/fichamedico-census-runtime.js', 'fichamedico/fichamedico-worker-census-runtime.js',
  'salud/runtime-loader.js',
);
const hasFn = (mod, method = 'create') => typeof mod?.[method] === 'function';
for (const [ok, message] of [
  [self.HhrClinicalWriteRecoveryPolicy && hasFn(self.HhrClinicalWriteRuntime), 'No se pudo cargar el runtime de escrituras clínicas.'],
  [self.HhrGestionCamasEgresoLookup && hasFn(self.HhrGestionCamasEgresoQueryRuntime), 'No se pudo cargar la política de verificación de egresos.'],
  [hasFn(self.HhrGestionCamasEgresoReportRuntime), 'No se pudo cargar el runtime del reporte de egresos.'],
  [self.HhrGestionCamasClinicalCribs, 'No se pudo cargar el mapeo de cunas RN.'],
  [hasFn(self.HhrGestionCamasDischargeReportRuntime), 'No se pudo cargar el runtime del informe estadístico de egreso.'],
  [hasFn(self.HhrFichaMedicoWorkerCensusRuntime), 'No se pudo cargar el lector de respaldo del censo de Ficha Médico.'],
  [hasFn(self.HhrClinicalHandoffRuntime), 'No se pudo cargar el runtime clínico de entrega de turno.'],
  [hasFn(self.HhrClinicalPanelRuntime), 'No se pudo cargar el runtime de lectura del panel clínico.'],
  [hasFn(self.HhrPatientDocumentManagerRuntime), 'No se pudo cargar el runtime del Gestor documental.'],
  [hasFn(self.HhrClinicalReportRuntime), 'No se pudo cargar el runtime de informes clínicos.'],
  [hasFn(self.HhrClinicalBatchPrintRuntime), 'No se pudo cargar el runtime batch de documentos hospitalizados.'],
  [hasFn(self.HhrClinicalScoreRuntime), 'No se pudo cargar el runtime de lectura de Scores.'],
  [self.HhrClinicalScoreWriteModel && hasFn(self.HhrClinicalScoreWriteRuntime), 'No se pudo cargar el runtime de escritura de Scores.'],
  [hasFn(self.HhrFichaMedicoTransportRuntime), 'No se pudo cargar el runtime de transporte de Ficha Médico.'],
  [hasFn(self.HhrFichaMedicoHistoryReadModel, 'project') && hasFn(self.HhrFichaMedicoDeviceEvidenceRuntime),
    'No se pudieron cargar los modelos de lectura clínica de Ficha Médico.'],
  [hasFn(self.HhrFichaMedicoClinicalClient), 'No se pudo cargar el cliente clínico de lectura de Ficha Médico.'],
  [hasFn(self.HhrFichaMedicoPatientFlowRuntime), 'No se pudo cargar el runtime de trazabilidad de pacientes.'],
  [hasFn(self.HhrFichaMedicoPatientContext), 'No se pudo cargar el contexto clínico de pacientes de Ficha Médico.'],
  [hasFn(self.HhrRayenSyncBundleRuntime, 'capture'), 'No se pudo cargar el coordinador de sincronización Rayen.'],
  [hasFn(self.HhrRuntimeGeneration), 'No se pudo cargar la generación de ejecución de la extensión.'],
  [hasFn(self.HhrConnectionRepairRuntime), 'No se pudo cargar la reparación limpia de conexiones.'],
]) {
  if (!ok) throw new Error(message);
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

const withTimeout = self.HhrExtensionRuntime.withTimeout;
const fetchWithTimeout = (url, options, timeoutMs = BACKEND_REQUEST_TIMEOUT_MS, timeoutMessage) =>
  self.HhrExtensionRuntime.fetchWithTimeout(url, options, timeoutMs, timeoutMessage);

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
  invalidateFetchInfoCache,
} = fichaMedicoTransportRuntime;
chrome.tabs?.onRemoved?.addListener(tabId => { invalidateFetchInfoCache(tabId); featurePolicyRuntime?.clearTabRole?.(tabId); });
chrome.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => {
  const url = changeInfo?.url || tab?.url || '';
  let isAuth = false;
  try { isAuth = Boolean(url) && new URL(url).pathname.startsWith('/auth/'); } catch (_e) {}
  if (changeInfo?.status === 'loading' || (changeInfo?.url && (!self.HhrEloisaMap.isFichaMedico(url) || isAuth))) {
    invalidateFetchInfoCache(tabId);
    if (!self.HhrEloisaMap.isFichaMedico(url) || isAuth) featurePolicyRuntime?.clearTabRole?.(tabId);
  }
});

// Only the disposable synthetic comparison substitutes self.HhrClinicalSource here.
// No storage, messages or page state may enable the candidate.
const clinicalSource = null;
// Only the separate local pilot package supplies this dependency.
const readerPilot = null;
const fichaMedicoClinicalClient = self.HhrFichaMedicoClinicalClient.create({
  clinicalSource, readerPilot,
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
  clearCaches: clearPatientContextCaches,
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
  readFichaFetchInfo: getFichaFetchInfo,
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
    eloisaDrift: (await eloisaDriftReporter?.getLastSummaryAsync?.()) || eloisaDriftReporter?.getLastSummary?.() || null,
    fichaMedico,
    gestionCamas,
    hhr,
  };
  healthRelaySelfRepair.schedule(report);
  healthHeartbeat?.notifyIfChanged?.(report);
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
  isStandbyTargetTab: tab => self.HhrAppOrigins.matchesUrl(tab.url),
  periodMinutes: 3,
});
healthHeartbeat.start();
self.HhrHealthTabEventsRuntime.create({ chromeApi: chrome, pushHealth: healthHeartbeat.pushNow }).start();
const offscreenCoordinator = self.HhrOffscreenCoordinator.create({ chrome });
let eloisaDriftReporter = null;
const extensionDiagnosticTracker = self.HhrExtensionDiagnosticSnapshot.createTracker({
  chromeApi: chrome, protocolVersion: EXTENSION_PROTOCOL_VERSION,
  getRuntimeContext, readHealth: () => healthReportCache.read(),
  getOffscreenDiagnostics: () => offscreenCoordinator.getDiagnostics(),
  getLastDrift: () => eloisaDriftReporter?.getLastSummaryAsync?.() ?? eloisaDriftReporter?.getLastSummary?.() ?? null,
});
eloisaDriftReporter = self.HhrEloisaDriftReporter.create({
  chromeApi: chrome,
  fetchImpl: (...args) => fetch(...args),
  onDegradation: code => extensionDiagnosticTracker.recordDegradation(code),
});
relayReinjectionRuntime = self.HhrRelayReinjectionRuntime.create({
  chromeApi: chrome, withTimeout, timeoutMs: HEALTH_PROBE_TIMEOUT_MS,
  onReinjected: () => healthHeartbeat.pushNow('relays-reinjected'),
  onDegradation: code => extensionDiagnosticTracker.recordDegradation(code),
}); relayReinjectionRuntime.start();
const {
  bufferToBase64, base64ToArrayBuffer, lazy, lazyApi, createChartEpisodeAuthorizer, createNonHhrOriginMatcher,
} = self.HhrExtensionRuntime;
const getEgresoLookup = lazy(() => self.HhrGestionCamasEgresoQueryRuntime.create({
  resolveSession: resolveGestionCamasSession,
  classifyRejection: classifyGestionCamasRejection,
  markSessionVerified: markGestionCamasSessionVerified,
  fetchWithTimeout,
  authorizeVerifiedEncounter: sender => patientFlowRuntime.captureVerifiedEncounter(sender),
}));
const handleEgresoLookup = (...args) => getEgresoLookup().request(...args);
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
const offscreenDocuments = self.HhrOffscreenDocumentClient.create({
  offscreenCoordinator, bufferToBase64, base64ToArrayBuffer,
});

const getEgresoReportRuntime = lazy(() => self.HhrGestionCamasEgresoReportRuntime.create({
  downloads: chrome.downloads,
  reportFile: REPORT_FILE,
  resolveSession: () => resolveGestionCamasSession({ requireFichaScope: true }),
  classifyRejection: classifyGestionCamasRejection,
  markSessionVerified: markGestionCamasSessionVerified,
  fetchWithTimeout,
  parseWorkbook: offscreenDocuments.parseWorkbook,
  spreadsheet: null,
  bufferToBase64,
}));
const handleReportRequest = (...args) => getEgresoReportRuntime().request(...args);
const handleReportSave = (...args) => getEgresoReportRuntime().save(...args);

const getMonthlyCudyrReports = lazy(() => self.HhrGestionCamasMonthlyCudyrRuntime.create({
  resolveSession: resolveGestionCamasSession,
  fetchWithTimeout,
  markSessionVerified: markGestionCamasSessionVerified,
  classifyRejection: classifyGestionCamasRejection,
  bufferToBase64,
  wait: waitMs,
}));
const monthlyCudyrReports = lazyApi(getMonthlyCudyrReports);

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
  fetchClinicalJson: ({ info, path, query, timeoutMs, signal }) =>
    fichaMedicoClinicalClient.readJson({
      info,
      path,
      query,
      timeoutMs,
      priority: 'interactive',
      ...(signal ? { signal } : {}),
      timeoutMessage: 'Tiempo de espera agotado consultando Ficha Médico.',
    }).then(result => result.data),
  fetchMedicationPages: self.HhrClinicalPanelFetch.fetchMedicationPages,
  unwrapRequiredSources: self.HhrClinicalPanelFetch.unwrapRequiredSources,
  resolveSession: opts => resolveFichaClinicalSession(
    opts?.forceFresh ? { forceFresh: true } : { maxAgeMs: 10_000 }
  ),
  fetchCurrentValidation: (encId, info, signal) =>
    fetchTreatmentValidation(encId, info, {
      timeoutMs: CLINICAL_PANEL_REQUEST_TIMEOUT_MS,
      priority: 'interactive',
      ...(signal ? { signal } : {}),
    }),
  fetchAuditForms: fetchScalesReportWithInfo,
  timeoutMs: CLINICAL_PANEL_REQUEST_TIMEOUT_MS,
});
const handleClinicalPanelRequest = self.HhrClinicalPanelRuntime.createRequestHandler({
  readPanel: clinicalPanelRuntime.handleRequest, listDocuments: patientDocumentManagerRuntime.list, withTimeout,
});

const checkWorklistChartAccess = info => self.HhrWorklistPatientEditor.authorizeChart(fetchFichaClaims, info);
const getClinicalReportRuntime = lazy(() => self.HhrClinicalReportRuntime.create({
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
  prepareDocumentPreview: options => getDocumentPreviewJobs().prepare(options),
  now: () => Date.now(),
}));
const clinicalReportRuntime = lazyApi(getClinicalReportRuntime);

// Security contracts owned and tested directly by clinical-report-runtime.js:
// - invalid identity returns: No se pudo validar el RUN del paciente seleccionado.
// - epicrisis correction receives { expectedPatientRun: normalizedPatientRun }.
// - compact parsing uses officialResult.buffer.slice(0) so the official fallback stays intact.
// - const resolveDischargedEncounterIdByRun keeps filterType '2', getFichaFetchInfo(sender),
//   contextRun !== normalizedPatientRun and verifies candidates with && !rowRun(row).
//   The owner applies this through url.searchParams.set('filterType', '2').
const fetchOfficialPdf = (...a) => getClinicalReportRuntime().fetchOfficialPdf(...a);
const fetchPrescriptionReportBuffer = (...a) => getClinicalReportRuntime().fetchPrescriptionReportBuffer(...a);
const fetchIndicationsReportBuffer = (...a) => getClinicalReportRuntime().fetchIndicationsReportBuffer(...a);
const downloadPdfBuffer = (...a) => getClinicalReportRuntime().downloadPdfBuffer(...a);
const openPdfPrintDialog = (...a) => getClinicalReportRuntime().openPdfPrintDialog(...a);
const handleCorrectedEpicrisisPrintRequest = (...a) => getClinicalReportRuntime().handleCorrectedEpicrisisPrintRequest(...a);
const handleNursingMedicalEpicrisisPrintRequest = (...a) => getClinicalReportRuntime().handleNursingMedicalEpicrisisPrintRequest(...a);
const createCompletePrescriptionPdf = (...a) => getClinicalReportRuntime().createCompletePrescriptionPdf(...a);
const getExamRequestCombinePrint = lazy(() => self.HhrExamRequestCombinePrint.create({
  getFichaFetchInfo, mapWithConcurrency, getClinicalReportContext, fetchOfficialPdf, openPdfPrintDialog,
  examRequestPdf: offscreenDocuments.examRequestPdf,
}));
const handleExamRequestCombinePrint = (...a) => getExamRequestCombinePrint().handleExamRequestCombinePrint(...a);
const getDocumentPreviewJobs = lazy(() => self.HhrDocumentPreviewJobs.create({
  chromeApi: chrome, cryptoApi: crypto, bufferToBase64, base64ToArrayBuffer,
  openPdfPrintDialog, now: () => Date.now(),
}));
const documentPreviewJobs = lazyApi(getDocumentPreviewJobs);

const getAuditDocumentsRuntime = lazy(() => self.HhrAuditDocumentsRuntime.create({
  chromeApi: chrome, getFetchInfo: () => getFichaFetchInfo(), fetchWithTimeout, fetchOfficialPdf,
  mapWithConcurrency, bufferToBase64, zipWriter: self.HhrZipStoreWriter, now: () => Date.now(),
  isHhrTabUrl: url => self.HhrAppOrigins.matchesUrl(url), historySegments: self.HhrAuditHistorySegments,
  historyReconstruction: self.HhrAuditHistoryReconstruction, dayAnnex: self.HhrAuditDayAnnex,
  mergePdfs: offscreenDocuments.mergeRawPdfs, renderAnnex: offscreenDocuments.renderDayAnnex,
}));
const auditDocumentsRuntime = {
  handleRequest: (...a) => getAuditDocumentsRuntime().handleRequest(...a),
  cancel: (...a) => getAuditDocumentsRuntime.peek()?.cancel(...a),
  cancelAll: () => getAuditDocumentsRuntime.peek()?.cancelAll(),
};

const getStatisticalDischargeFetcher = lazy(() => self.HhrGestionCamasStatisticalReportFetcher.create({
  resolveSession: resolveGestionCamasSession,
  fetchOfficialPdf,
  markSessionVerified: markGestionCamasSessionVerified,
}));
const fetchStatisticalDischargeReport = (...a) => getStatisticalDischargeFetcher()(...a);
const getStatisticalDischargeDownload = lazy(() => self.HhrGestionCamasDischargeReportRuntime.create({
  fetchReport: fetchStatisticalDischargeReport,
  downloadPdfBuffer,
}));
const handleStatisticalDischargeReportDownload = (...a) => getStatisticalDischargeDownload().download(...a);
const getStatisticalDischargeEvidence = lazy(() => self.HhrGestionCamasStatisticalEvidenceRuntime.create({
  fetchReport: fetchStatisticalDischargeReport,
  bufferToBase64,
  isAuthorized: patientFlowRuntime.isAuthorized,
  authorizationReady: patientFlowRuntime.authorizationReady,
}));
const handleStatisticalDischargeEvidenceRead = (...a) => getStatisticalDischargeEvidence().read(...a);

const { collectClinicalTimestampBaseline, hasNewClinicalTimestamp, clinicalRecordKey } = self.HhrClinicalTimestamps;
const clinicalHandlers = self.HhrWorkerClinicalHandlers.create({
  chromeApi: chrome, fetchWithTimeout, bufferToBase64, fetchDeviceEvidence, fetchDeviceReportBuffer,
  fetchScalesReportWithInfo, fetchHistoryScales, resolveFichaClinicalSession, getClinicalReportContext,
  getFichaFetchInfo, verifyEncounterStillHospitalized, fetchFichaClaims: info => fetchFichaClaims(info),
  hasFichaClaim: (claims, name) => hasFichaClaim(claims, name),
  resolveSessionHandoffKind: info => resolveSessionHandoffKind(info),
  patientFlowRuntime, requestForms: self.HhrRequestForms, prescriptionPrint: self.HhrPrescriptionPrint,
  imagingPrint: offscreenDocuments.imagingPrint, openPdfPrintDialog,
  getClinicalHandoffRuntime: () => getClinicalHandoffRuntime(),
  getClinicalScoreWriteRuntime: () => getClinicalScoreWriteRuntime(),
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

const { fetchFichaClaims, hasFichaClaim, resolveSessionHandoffKind, clearCache: clearClaimsCache } =
  self.HhrFichaMedicoClaims.create({ fetchWithTimeout });

const getClinicalHandoffRuntime = lazy(() => self.HhrClinicalHandoffRuntime.create({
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
}));
const handleHandoffOptionsRequest = (...a) => getClinicalHandoffRuntime().handleOptionsRequest(...a);
const handleHandoffSaveRequest = (...a) => getClinicalHandoffRuntime().handleSaveRequest(...a);
const handleHandoffReportRequest = (...a) => getClinicalHandoffRuntime().handleReportRequest(...a);

const getClinicalScoreRuntime = lazy(() => self.HhrClinicalScoreRuntime.create({
  chrome,
  crypto,
  fetchWithTimeout,
  getFichaFetchInfo,
  resolveGestionCamasSession, classifyGestionCamasRejection, markGestionCamasSessionVerified, wait: waitMs, consumeRecentBeds: recentBedsSlot.consume,
  nursingWorklists: fichaMedicoNursingWorklists, getClinicalReportContext,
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
}));
const handleScoresOptionsRequest = (...a) => getClinicalScoreRuntime().handleOptionsRequest(...a);
const handleScoreFormRequest = (...a) => getClinicalScoreRuntime().handleFormRequest(...a);
const handleCudyrCategoriesRequest = (...a) => getClinicalScoreRuntime().handleCudyrCategoriesRequest(...a);
const getClinicalScoreWriteRuntime = lazy(() => {
  const scores = getClinicalScoreRuntime();
  return self.HhrClinicalScoreWriteRuntime.create({
    scoreWriteModel: self.HhrClinicalScoreWriteModel,
    fetchWithTimeout,
    fetchFichaClaims,
    hasFichaClaim,
    verifyEncounterStillHospitalized,
    fetchCudyrDefinitions: scores.fetchCudyrDefinitions,
    fetchCudyrCategories: scores.fetchCudyrCategories,
    resolveCudyrFormId: scores.resolveCudyrFormId,
    getScaleDefinition: scores.getScaleDefinition,
    readScoresBatch: scores.readScoresBatch,
    fetchScaleHistoryEvents,
    fetchEvaluationForms,
    withClinicalWriteLock,
    clinicalRecordKey,
    collectClinicalTimestampBaseline,
    hasNewClinicalTimestamp,
    prescriptionPrint: self.HhrPrescriptionPrint, wait: waitMs, onCudyrWriteAttempt: recentBedsSlot.clear,
  });
});
const handleScoreSaveRequest = (...a) => getClinicalScoreWriteRuntime().handleSaveRequest(...a);

const getClinicalBatchPrintRuntime = lazy(() => self.HhrClinicalBatchPrintRuntime.create({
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
}));
const handleHospitalizedPrescriptionOptionsRequest = (...a) => getClinicalBatchPrintRuntime().handleHospitalizedPrescriptionOptionsRequest(...a);
const handleHospitalizedPrescriptionPrintRequest = (...a) => getClinicalBatchPrintRuntime().handleHospitalizedPrescriptionPrintRequest(...a);
const handleHospitalizedIndicationsOptionsRequest = (...a) => getClinicalBatchPrintRuntime().handleHospitalizedIndicationsOptionsRequest(...a);
const handleHospitalizedIndicationsPrintRequest = (...a) => getClinicalBatchPrintRuntime().handleHospitalizedIndicationsPrintRequest(...a);
const handleHospitalizedRegimenOptionsRequest = (...a) => getClinicalBatchPrintRuntime().handleHospitalizedRegimenOptionsRequest(...a);
const handleHospitalizedRegimenPrintRequest = (...a) => getClinicalBatchPrintRuntime().handleHospitalizedRegimenPrintRequest(...a);

// The prescription menu of Centro HHR: centro/prescription-print-runtime.js.
const getPrescriptionPrintRuntime = lazy(() => self.HhrPrescriptionPrintRuntime.create({
  prescriptionPrint: self.HhrPrescriptionPrint, getPrescriptionPdf: () => offscreenDocuments.prescriptionPdf,
  resolveSession: () => resolveFichaClinicalSession(),
  getFichaFetchInfo: () => getFichaFetchInfo(), getClinicalReportContext, fetchPrescriptionEvents, fetchTreatmentValidation,
  fetchCurrentMedicationEntries, fetchPrescriptionReportBuffer, fetchIndicationsReportBuffer, createCompletePrescriptionPdf,
  openPdfPrintDialog, downloadPdfBuffer,
}));
const handlePrescriptionOptionsRequest = (...a) => getPrescriptionPrintRuntime().handlePrescriptionOptionsRequest(...a);
const handlePrescriptionPrintRequest = (...a) => getPrescriptionPrintRuntime().handlePrescriptionPrintRequest(...a);
const handleIndicationsPrintRequest = (...a) => getPrescriptionPrintRuntime().handleIndicationsPrintRequest(...a);
const getSyslabRuntime = lazy(() => self.HhrSyslabPdfBundle.createRuntime({
  chrome, downloadPdfBuffer, withTimeout, offscreenCoordinator, pdfOperations: offscreenDocuments.syslabPdfOps,
}));
const syslabRuntime = lazyApi(getSyslabRuntime);
const clinicalAuthorizationKey = async sender => {
  const session = await resolveFichaClinicalSession({ sender });
  if (session.error) throw new Error(session.error);
  return fichaSessionCacheKey(session.info, sender);
};
const urgencyAuth = self.HhrUrgencyAuth.register({
  chrome, fetchImpl: fetch, getAuthorizationKey: clinicalAuthorizationKey, normalizeRun: self.HhrHospitalizationReportsRuntime.normalizeRun,
});
const pabellonAuth = self.HhrPabellonAuth.create({
  chrome, fetchImpl: fetch, resolveFichaSession: resolveFichaClinicalSession,
});
const getUrgencyDauRuntime = lazy(() => self.HhrUrgencyDau.create({ chrome, downloadPdfBuffer, native: urgencyAuth }));
const getClinicalAntecedentsRuntime = lazy(() => self.HhrClinicalAntecedents.create({
  getContext: getClinicalReportContext, readJson: options => fichaMedicoClinicalClient.readJson(options),
  fetchImpl: fetch, openTab: options => chrome.tabs.create(options),
  downloadDau: (...a) => getUrgencyDauRuntime().download(...a),
  prepareDauLogin: (...a) => getUrgencyDauRuntime().prepareLogin(...a),
  getAuthorizationKey: clinicalAuthorizationKey,
}));
const clinicalAntecedentsRuntime = lazyApi(getClinicalAntecedentsRuntime);
const releaseCheck = self.HhrExtensionReleaseCheck.create({
  storage: chrome.storage.local, request: (...args) => fetch(...args), installed: chrome.runtime.getManifest().version,
});
// A read of one episode is answered only to the tab that has that episode open.
const authorizeEpisode = async (sender, encId) => {
  await patientFlowRuntime.authorizationReady;
  return patientFlowRuntime.canRequestClinicalEpisode(sender, encId);
};
const authorizeChartEpisode = createChartEpisodeAuthorizer({
  authorizeEpisode, map: self.HhrEloisaMap, chromeTabs: chrome.tabs,
});
const getPabellonClient = lazy(() => self.HhrPabellonClient.create({
  pabellonAuth, authorizeEpisode: authorizeChartEpisode, getClinicalReportContext, fetchImpl: fetch,
  onDegradation: code => extensionDiagnosticTracker.recordDegradation(code),
}));
const pabellonClient = {
  handleRequest: (...a) => getPabellonClient().handleRequest(...a),
  clearCaches: () => getPabellonClient.peek()?.clearCaches?.(),
};
// What the per-episode clinical reads share: who may read, the session, the reader and the clinical day.
const episodeReadOptions = Object.freeze({
  clinicalSource: readerPilot?.source ?? clinicalSource,
  authorize: authorizeEpisode, resolveSession: resolveFichaClinicalSession,
  readJson: options => fichaMedicoClinicalClient.readJson(options),
  clinicalDayAt: self.HhrClinicalDayRuntime.clinicalDayAt, classify: self.HhrClinicalReadErrors.classify,
});
const handlePatientClinicalBundleRequest = self.HhrPatientClinicalBundleRuntime.create({
  clinicalSource: episodeReadOptions.clinicalSource,
  readDevices: clinicalHandlers.handleDeviceReportRequest, readHistory: clinicalHandlers.handleHistoryScalesRequest,
  readForms: clinicalHandlers.handleScalesReportRequest,
  readAlerts: self.HhrFichaMedicoAlertEntryRuntime.create(episodeReadOptions).fetchAlertEntries,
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
const getCareUsageAuditRuntime = lazy(() => self.HhrCareUsageAuditRuntime.create({
  resolveSession: resolveFichaClinicalSession,
  readJson: options => fichaMedicoClinicalClient.readJson(options),
  buildWorkbook: offscreenDocuments.buildWorkbook,
  mapWithConcurrency,
  readDischargeReport: handleReportRequest,
  resolveGestionCamasSession: () => resolveGestionCamasSession({ requireFichaScope: true }),
  fetchWithTimeout,
  markGestionCamasSessionVerified,
  egresoLookup: self.HhrGestionCamasEgresoLookup,
}));
const careUsageAuditRuntime = lazyApi(getCareUsageAuditRuntime);
let originalModeOff = false;
const featurePolicyRuntime = self.HhrEloisaFeaturePolicyRuntime.create({
  chromeApi: chrome, fetchImpl: (...args) => fetch(...args),
  policyContract: self.HhrEloisaFeaturePolicy, installedVersion: chrome.runtime.getManifest().version,
  isOff: () => originalModeOff,
});
const syncOriginalMode = theme => {
  originalModeOff = theme === 'off';
  featurePolicyRuntime.onOriginalModeChanged(originalModeOff);
  try {
    void chrome.declarativeNetRequest?.updateEnabledRulesets?.(
      originalModeOff ? { disableRulesetIds: ['eloisa-preflight'] } : { enableRulesetIds: ['eloisa-preflight'] }
    )?.catch?.(() => {});
  } catch (_e) {}
};
try {
  void chrome.storage?.local?.get?.('hhr-ficha-theme-v1')?.then?.(stored => syncOriginalMode(stored?.['hhr-ficha-theme-v1']), () => {});
  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, 'hhr-ficha-theme-v1')) syncOriginalMode(changes['hhr-ficha-theme-v1'].newValue);
  });
} catch (_e) {}
const handleLoadCenterBundle = self.HhrExtensionRuntime.createDeferredBundleLoader({
  getChrome: () => chrome,
  getContract: () => self.HhrCenterBundleContract,
  onDegradation: code => extensionDiagnosticTracker.recordDegradation(code),
  isBundleAllowed: (bundleName, sender) => featurePolicyRuntime.checkBundleAccess(bundleName, sender),
});
const runtimeMessageRoutes = self.HhrWorkerRoutes.create({
  messages: RUNTIME_MESSAGES, healthHeartbeat, clinicalHandlers, evolutionNotes, clinicalChecklists,
  featurePolicy: featurePolicyRuntime,
  evolutionReference: self.HhrFichaMedicoFluidBalanceRuntime.references({
    ...episodeReadOptions, fetchDeviceEvidence, calendarDayAt:self.HhrClinicalDayRuntime.calendarDayAt,
  }),
  episodeLabs: self.HhrEpisodeLabs.create({
    chrome, authorize: authorizeEpisode, encounterOf: self.HhrPrescriptionPrint.resolveEncounterId,
    resolveSession: resolveFichaClinicalSession, getContext: getClinicalReportContext, syslab: syslabRuntime,
    gateway: nursingHandoffPilot.episodeLabs,
  }),
  handleLoadCenterBundle, handleExtensionDiagnostic: extensionDiagnosticTracker.handleRequest,
  invalidateFetchInfoCache, clearClaimsCache, clearPatientContextCaches,
  handleReportDegradation: extensionDiagnosticTracker.handleDegradationReport,
  handleEloisaDriftReport: eloisaDriftReporter.handleReport, careUsageAuditRuntime,
  clearEloisaDrift: async () => { await eloisaDriftReporter.clearLastSummary(); healthReportCache.invalidate(); },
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
  patientFlowRuntime, urgencyAuth, pabellonAuth, pabellonClient, readAuthorizedSnapshot, handleSyncBundleRequest,
  syncBundleCancellation, handleOpenEncounter, handleEgresoLookup,
  monthlyCudyrRoutes: route => self.HhrGestionCamasMonthlyCudyrRuntime.routes({
    types: RUNTIME_MESSAGES, route, monthly: monthlyCudyrReports,
    readDischarges: handleReportRequest, saveDischarges: handleReportSave,
  }),
  handleStatisticalDischargeReportDownload, handleStatisticalDischargeEvidenceRead,
  worklistCudyrLast: (...a) => getClinicalScoreRuntime().worklistCudyrLast(...a),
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

const isAllowedNonHhrUrl = createNonHhrOriginMatcher(() =>
  (typeof chrome.runtime?.id === 'string' ? chrome.runtime.id : '')
);
chrome.runtime.onMessage.addListener(messageContract.createRuntimeRouter(runtimeMessageRoutes, {
  isHhrUrl: self.HhrAppOrigins.matchesUrl,
  isFichaMedico: self.HhrEloisaMap.isFichaMedico,
  isAllowedNonHhrUrl,
}));
