(function (root) {
  'use strict';
  const types = Object.freeze({
    CLINICAL_CHECKLIST: 'RAYEN_CLINICAL_CHECKLIST',
    NURSE_TEMPLATES: 'RAYEN_NURSE_TEMPLATES',
    FICHA_MEMORY: 'RAYEN_FICHA_MEMORY',
    TREATMENT_VALIDATION: 'RAYEN_TREATMENT_VALIDATION',
    HHR_SESSION_CHANGED: 'RAYEN_HHR_SESSION_CHANGED', EXTENSION_HEALTH_REQUEST: 'RAYEN_EXTENSION_HEALTH_REQUEST',
    EXTENSION_RUNTIME_CONTEXT_REQUEST: 'RAYEN_EXTENSION_RUNTIME_CONTEXT_REQUEST',
    CONNECTION_REPAIR_REQUEST: 'RAYEN_CONNECTION_REPAIR_REQUEST',
    OPEN_PAGE_REQUEST: 'RAYEN_OPEN_PAGE_REQUEST',
    GC_SESSION_CAPTURED: 'RAYEN_GC_SESSION_CAPTURED',
    GC_DOCUMENT_READY: 'RAYEN_GC_DOCUMENT_READY',
    GC_CONNECT_REQUEST: 'RAYEN_GC_CONNECT_REQUEST',
    GC_DISCONNECT_REQUEST: 'RAYEN_GC_DISCONNECT_REQUEST',
    SNAPSHOT_REQUEST: 'RAYEN_SNAPSHOT_REQUEST',
    SYNC_BUNDLE_REQUEST: 'RAYEN_SYNC_BUNDLE_REQUEST',
    SYNC_BUNDLE_CANCEL: 'RAYEN_SYNC_BUNDLE_CANCEL',
    OPEN_ENCOUNTER_REQUEST: 'RAYEN_OPEN_ENCOUNTER_REQUEST', PATIENT_DOCUMENT_MANAGER_REQUEST: 'RAYEN_PATIENT_DOCUMENT_MANAGER_REQUEST',
    EGRESO_LOOKUP_REQUEST: 'RAYEN_EGRESO_LOOKUP_REQUEST',
    MONTHLY_CUDYR_REPORT_REQUEST: 'RAYEN_MONTHLY_CUDYR_REPORT_REQUEST', EGRESO_REPORT_REQUEST: 'RAYEN_EGRESO_REPORT_REQUEST',
    EGRESO_REPORT_SAVE: 'RAYEN_EGRESO_REPORT_SAVE',
    STATISTICAL_DISCHARGE_REPORT_REQUEST: 'RAYEN_STATISTICAL_DISCHARGE_REPORT_REQUEST',
    STATISTICAL_DISCHARGE_EVIDENCE_REQUEST: 'RAYEN_STATISTICAL_DISCHARGE_EVIDENCE_REQUEST',
    DEVICE_REPORT_REQUEST: 'RAYEN_DEVICE_REPORT_REQUEST',
    PATIENT_FLOW_REPORT_REQUEST: 'RAYEN_PATIENT_FLOW_REPORT_REQUEST',
    DEVICE_REPORT_SAVE: 'RAYEN_DEVICE_REPORT_SAVE',
    SCALES_REPORT_REQUEST: 'RAYEN_SCALES_REPORT_REQUEST',
    PATIENT_HEADER_REQUEST: 'RAYEN_PATIENT_HEADER_REQUEST', MANUAL_PATIENT_CODE_REQUEST: 'RAYEN_MANUAL_PATIENT_CODE_REQUEST',
    EVOLUTION_REFERENCE: 'RAYEN_EVOLUTION_REFERENCE',
    EVOLUTION_NOTES_REQUEST: 'RAYEN_EVOLUTION_NOTES_REQUEST',
    CENSUS_LIST_REQUEST: 'RAYEN_CENSUS_LIST_REQUEST',
    VITALS_CENSUS_REQUEST: 'RAYEN_VITALS_CENSUS_REQUEST',
    LOCAL_IMAGING_FORM_PRINT_REQUEST: 'RAYEN_LOCAL_IMAGING_FORM_PRINT_REQUEST',
    IMAGING_FORM_PRINT_REQUEST: 'RAYEN_IMAGING_FORM_PRINT_REQUEST',
    HISTORY_SCALES_REQUEST: 'RAYEN_HISTORY_SCALES_REQUEST',
    PATIENT_CLINICAL_BUNDLE_REQUEST: 'RAYEN_PATIENT_CLINICAL_BUNDLE_REQUEST',
    CLINICAL_PANEL_REQUEST: 'RAYEN_CLINICAL_PANEL_REQUEST',
    CLINICAL_ANTECEDENTS_REQUEST: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST',
    URGENCY_DAU_AUTH_REQUEST: 'RAYEN_URGENCY_DAU_AUTH_REQUEST',
    SURGICAL_PROTOCOL_REQUEST: 'RAYEN_SURGICAL_PROTOCOL_REQUEST', PABELLON_AUTH_REQUEST: 'RAYEN_PABELLON_AUTH_REQUEST',
    EPISODE_LABS_REQUEST: 'RAYEN_EPISODE_LABS_REQUEST',
    LAB_SEARCH_REQUEST: 'RAYEN_LAB_SEARCH_REQUEST',
    SYSLAB_STATUS_REQUEST: 'RAYEN_SYSLAB_STATUS_REQUEST',
    SYSLAB_LOGIN_OPEN_REQUEST: 'RAYEN_SYSLAB_LOGIN_OPEN_REQUEST',
    SYSLAB_LOGIN_REQUEST: 'RAYEN_SYSLAB_LOGIN_REQUEST',
    LAB_DETAILS_REQUEST: 'RAYEN_LAB_DETAILS_REQUEST',
    LAB_PDF_OPEN_REQUEST: 'RAYEN_LAB_PDF_OPEN_REQUEST',
    LAB_PDF_BUNDLE_DOWNLOAD_REQUEST: 'RAYEN_LAB_PDF_BUNDLE_DOWNLOAD_REQUEST', LAB_PDF_BUNDLE_PROGRESS: 'RAYEN_LAB_PDF_BUNDLE_PROGRESS',
    DOCUMENT_PREVIEW_REQUEST: 'RAYEN_DOCUMENT_PREVIEW_REQUEST',
    PRESCRIPTION_OPTIONS_REQUEST: 'RAYEN_PRESCRIPTION_OPTIONS_REQUEST',
    PRESCRIPTION_PRINT_REQUEST: 'RAYEN_PRESCRIPTION_PRINT_REQUEST',
    EPICRISIS_CORRECTED_PRINT_REQUEST: 'RAYEN_EPICRISIS_CORRECTED_PRINT_REQUEST',
    NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST: 'RAYEN_NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST',
    AUDIT_DOCUMENTS_REQUEST: 'RAYEN_AUDIT_DOCUMENTS_REQUEST', AUDIT_DOCUMENTS_CANCEL: 'RAYEN_AUDIT_DOCUMENTS_CANCEL',
    AUDIT_DOCUMENTS_PROGRESS: 'RAYEN_AUDIT_DOCUMENTS_PROGRESS', AUDIT_DOCUMENTS_FILE_CHUNK: 'RAYEN_AUDIT_DOCUMENTS_FILE_CHUNK',
    EXAM_REQUEST_COMBINE_PRINT_REQUEST: 'RAYEN_EXAM_REQUEST_COMBINE_PRINT_REQUEST',
    HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST: 'RAYEN_HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST',
    HOSPITALIZED_ROSTER_REQUEST: 'RAYEN_HOSPITALIZED_ROSTER_REQUEST',
    HOSPITALIZED_PRESCRIPTION_PRINT_REQUEST:
      'RAYEN_HOSPITALIZED_PRESCRIPTION_PRINT_REQUEST',
    NURSING_HANDOFF_TABLE: 'RAYEN_NURSING_HANDOFF_TABLE',
    NURSING_HANDOFF_OPEN: 'RAYEN_NURSING_HANDOFF_OPEN',
    RAPA_NUI_WEATHER: 'RAYEN_RAPA_NUI_WEATHER',
    DAILY_BIRTHS: 'RAYEN_DAILY_BIRTHS',
    EXTENSION_RELEASE_STATUS: 'RAYEN_EXTENSION_RELEASE_STATUS',
    NURSING_HANDOFF_EDITOR: 'RAYEN_NURSING_HANDOFF_EDITOR',
    WORKLIST_RETURN_CONTEXT: 'RAYEN_WORKLIST_RETURN_CONTEXT',
    WORKLIST_CUDYR_LAST: 'RAYEN_WORKLIST_CUDYR_LAST',
    WORKLIST_PATIENT_EDIT: 'RAYEN_WORKLIST_PATIENT_EDIT',
    WORKLIST_EDITOR_READY: 'RAYEN_WORKLIST_EDITOR_READY',
    WORKLIST_DOCUMENT_PRINT_REQUEST: 'RAYEN_WORKLIST_DOCUMENT_PRINT_REQUEST',
    INDICATIONS_PRINT_REQUEST: 'RAYEN_INDICATIONS_PRINT_REQUEST',
    HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST:
      'RAYEN_HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST',
    HOSPITALIZED_INDICATIONS_PRINT_REQUEST:
      'RAYEN_HOSPITALIZED_INDICATIONS_PRINT_REQUEST',
    HOSPITALIZED_REGIMEN_OPTIONS_REQUEST: 'RAYEN_HOSPITALIZED_REGIMEN_OPTIONS_REQUEST',
    HOSPITALIZED_REGIMEN_PRINT_REQUEST: 'RAYEN_HOSPITALIZED_REGIMEN_PRINT_REQUEST',
    HANDOFF_OPTIONS_REQUEST: 'RAYEN_HANDOFF_OPTIONS_REQUEST',
    HANDOFF_SAVE_REQUEST: 'RAYEN_HANDOFF_SAVE_REQUEST',
    HANDOFF_REPORT_REQUEST: 'RAYEN_HANDOFF_REPORT_REQUEST',
    SCORES_OPTIONS_REQUEST: 'RAYEN_SCORES_OPTIONS_REQUEST',
    SCORE_FORM_REQUEST: 'RAYEN_SCORE_FORM_REQUEST',
    SCORE_SAVE_REQUEST: 'RAYEN_SCORE_SAVE_REQUEST',
    CLINICAL_WRITE_ACK: 'RAYEN_CLINICAL_WRITE_ACK',
    CLINICAL_WRITE_RECOVERY_REQUEST: 'RAYEN_CLINICAL_WRITE_RECOVERY_REQUEST',
    CUDYR_CATEGORIES_REQUEST: 'RAYEN_CUDYR_CATEGORIES_REQUEST',
    LOAD_CENTER_BUNDLE: 'RAYEN_LOAD_CENTER_BUNDLE',
    EXTENSION_DIAGNOSTIC_REQUEST: 'RAYEN_EXTENSION_DIAGNOSTIC_REQUEST',
    REPORT_DEGRADATION: 'RAYEN_REPORT_DEGRADATION',
    ELOISA_DRIFT_REPORT: 'RAYEN_ELOISA_DRIFT_REPORT',
    CARE_USAGE_AUDIT_REQUEST: 'RAYEN_CARE_USAGE_AUDIT_REQUEST',
    EXTENSION_POLICY_SYNC: 'RAYEN_EXTENSION_POLICY_SYNC',
    EXTENSION_POLICY_STATUS: 'RAYEN_EXTENSION_POLICY_STATUS',
    EXTENSION_ROLE_REPORT: 'RAYEN_EXTENSION_ROLE_REPORT',
  });
  const fieldRules = Object.freeze({
    [types.CARE_USAGE_AUDIT_REQUEST]: { maxDischarged: 'number?', period: 'string?' },
    [types.CLINICAL_CHECKLIST]: { encId: 'id', request: 'object', actor: 'string?', document: 'string?', hhrTabId: 'number?' },
    [types.LOAD_CENTER_BUNDLE]: { bundle: 'string?', skipPrereqs: 'boolean?' },
    [types.REPORT_DEGRADATION]: { code: 'string' },
    [types.ELOISA_DRIFT_REPORT]: { report: 'object' },
    [types.EXTENSION_POLICY_SYNC]: { policy: 'object', adminPilot: 'boolean?', adminSession: 'boolean?' },
    [types.EXTENSION_POLICY_STATUS]: { refresh: 'boolean?', clearDrift: 'boolean?' },
    [types.EXTENSION_ROLE_REPORT]: { role: 'string' },
    [types.TREATMENT_VALIDATION]: { encId: 'id' },
    [types.NURSE_TEMPLATES]: {
      action: 'string', item: 'object?', id: 'string?', rut: 'string?', password: 'string?', encId: 'id?', field: 'string?', value: 'string?',
    },
    [types.FICHA_MEMORY]: {
      action: 'string', bind: 'boolean?', owner: 'string?', encId: 'id?', prints: 'array?', text: 'string?',
      at: 'number?', bed: 'string?', id: 'string?', fields: 'object?', scope: 'string?', withNext: 'boolean?',
    },
    [types.GC_SESSION_CAPTURED]: { info: 'object' },
    [types.GC_CONNECT_REQUEST]: { renew: 'boolean?' },
    [types.OPEN_PAGE_REQUEST]: { target: 'string' },
    [types.SYNC_BUNDLE_REQUEST]: { requestId: 'string', dateStart: 'string', dateEnd: 'string' },
    [types.SYNC_BUNDLE_CANCEL]: { requestId: 'string' },
    [types.OPEN_ENCOUNTER_REQUEST]: { encId: 'id', routeHint: 'string?' },
    [types.PATIENT_DOCUMENT_MANAGER_REQUEST]: { encId: 'id', operation: 'string', documentId: 'string?' },
    [types.EGRESO_LOOKUP_REQUEST]: { reqId: 'id', runs: 'array', targets: 'array?' },
    [types.MONTHLY_CUDYR_REPORT_REQUEST]: { month: 'string', censusDate: 'string?' },
    [types.EGRESO_REPORT_REQUEST]: { dateStart: 'string?', dateEnd: 'string?' },
    [types.EGRESO_REPORT_SAVE]: { dateStart: 'string?', dateEnd: 'string?' },
    [types.STATISTICAL_DISCHARGE_REPORT_REQUEST]: { encId: 'id' },
    [types.STATISTICAL_DISCHARGE_EVIDENCE_REQUEST]: { encId: 'id' },
    [types.DEVICE_REPORT_REQUEST]: { encId: 'id', fecha: 'string?', acceptEntries: 'boolean?' },
    [types.PATIENT_FLOW_REPORT_REQUEST]: { encId: 'id' },
    [types.DEVICE_REPORT_SAVE]: { encId: 'id', fecha: 'string?' },
    [types.SCALES_REPORT_REQUEST]: { encId: 'id' },
    [types.PATIENT_HEADER_REQUEST]: { encId: 'id' }, [types.MANUAL_PATIENT_CODE_REQUEST]: { encId: 'id' },
    [types.EVOLUTION_REFERENCE]: { encId:'id', section:'string' },
    [types.EVOLUTION_NOTES_REQUEST]: {
      encId: 'id', lookbackDays: 'number?', includeVitals: 'boolean?', vitalFallback: 'boolean?',
      vitalAnalysis: 'boolean?', vitalControls: 'boolean?', verifyEvent: 'id?', requireNote: 'boolean?',
    },
    [types.CENSUS_LIST_REQUEST]: { currentEncId: 'id?' },
    [types.VITALS_CENSUS_REQUEST]: { currentEncId: 'id?' },
    [types.DOCUMENT_PREVIEW_REQUEST]: { jobId: 'string', operation: 'string' },
    [types.LOCAL_IMAGING_FORM_PRINT_REQUEST]: { source: 'string', patient: 'object', doc: 'string', physician: 'string?', marks: 'array?' },
    [types.IMAGING_FORM_PRINT_REQUEST]: {
      preview: 'boolean?',
      encId: 'id',
      doc: 'string',
      physician: 'string?',
      diagnosis: 'string?',
      marks: 'array?',
    },
    [types.HISTORY_SCALES_REQUEST]: { encId: 'id', censusDate: 'string?', lookbackDays: 'number?' },
    [types.PATIENT_CLINICAL_BUNDLE_REQUEST]: {
      encId: 'id',
      fecha: 'string',
      censusDate: 'string?',
      lookbackDays: 'number?',
      acceptEntries: 'boolean?',
    },
    [types.CLINICAL_PANEL_REQUEST]: { encId: 'id', section: 'string?' },
    [types.CLINICAL_ANTECEDENTS_REQUEST]: {
      encId: 'id', operation: 'string', entryId: 'string?', beforeDate: 'string?', source: 'string?',
    },
    [types.URGENCY_DAU_AUTH_REQUEST]: { flowId: 'string', operation: 'string' },
    [types.SURGICAL_PROTOCOL_REQUEST]: { encId: 'id', action: 'string', opreId: 'id?', refresh: 'boolean?' },
    [types.PABELLON_AUTH_REQUEST]: { flowId: 'string', operation: 'string' },
    [types.EPISODE_LABS_REQUEST]: { encId: 'id', action: 'string', selected: 'array?', batchId: 'string?', examId: 'id?' },
    [types.LAB_SEARCH_REQUEST]: { rutBody: 'rut-body', rutDisplay: 'string?' },
    [types.SYSLAB_LOGIN_REQUEST]: { username: 'string', password: 'string' },
    [types.LAB_DETAILS_REQUEST]: { batchId: 'string', examIds: 'array' },
    [types.LAB_PDF_OPEN_REQUEST]: { batchId: 'string', examId: 'id' },
    [types.LAB_PDF_BUNDLE_DOWNLOAD_REQUEST]: { batchId: 'string', examIds: 'array', requestId: 'string?' },
    [types.PRESCRIPTION_OPTIONS_REQUEST]: { encId: 'id' },
    [types.PRESCRIPTION_PRINT_REQUEST]: {
      encId: 'id',
      selectionKey: 'string',
      printFormat: 'string?', preview: 'boolean?',
    },
    [types.EPICRISIS_CORRECTED_PRINT_REQUEST]: {
      pdfBase64: 'string',
      patientRun: 'string',
    },
    [types.NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST]: {
      encId: 'id?', patientRun: 'string', admissionDate: 'string?', censusDate: 'string?',
      delivery: 'string?', operation: 'string?', documentType: 'string?',
    },
    [types.AUDIT_DOCUMENTS_REQUEST]: { requestId: 'string', patients: 'array', documentTypes: 'array' },
    [types.AUDIT_DOCUMENTS_CANCEL]: { requestId: 'string' },
    [types.EXAM_REQUEST_COMBINE_PRINT_REQUEST]: {
      encId: 'id',
      diteIds: 'array',
      requests: 'array?',
    },
    [types.HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST]: { currentEncId: 'id?' },
    [types.HOSPITALIZED_ROSTER_REQUEST]: {},
    [types.HOSPITALIZED_PRESCRIPTION_PRINT_REQUEST]: {
      batchId: 'string',
      encIds: 'array',
      printFormat: 'string?', preview: 'boolean?',
    },
    [types.NURSING_HANDOFF_TABLE]: { action: 'string' },
    [types.NURSING_HANDOFF_OPEN]: { encId: 'id', inline: 'boolean?' },
    [types.NURSING_HANDOFF_EDITOR]: {
      id: 'string', action: 'string', date: 'string?', shift: 'string?',
      since: 'string?', version: 'string?', text: 'string?', expiresAt: 'number?',
    },
    [types.WORKLIST_RETURN_CONTEXT]: { action: 'string', snapshot: 'object?', entryKeys: 'array?', fromEpisode: 'string?', receipt: 'string?' },
    [types.WORKLIST_CUDYR_LAST]: { encId: 'id', refresh: 'boolean?' },
    [types.WORKLIST_PATIENT_EDIT]: { encId: 'id' },
    [types.WORKLIST_DOCUMENT_PRINT_REQUEST]: { encId: 'id', documentKind: 'string', expectedPatientId: 'id?' },
    [types.INDICATIONS_PRINT_REQUEST]: { encId: 'id' },
    [types.HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST]: { currentEncId: 'id?' },
    [types.HOSPITALIZED_INDICATIONS_PRINT_REQUEST]: {
      batchId: 'string',
      encIds: 'array',
    },
    [types.HOSPITALIZED_REGIMEN_OPTIONS_REQUEST]: { currentEncId: 'id?' },
    [types.HANDOFF_OPTIONS_REQUEST]: { currentEncId: 'id?' },
    [types.HANDOFF_SAVE_REQUEST]: {
      batchId: 'string',
      encId: 'id',
      observation: 'string',
    },
    [types.HANDOFF_REPORT_REQUEST]: { nurseStationId: 'id' },
    [types.SCORES_OPTIONS_REQUEST]: { currentEncId: 'id?' },
    [types.SCORE_FORM_REQUEST]: { batchId: 'string', encId: 'id', instrument: 'string' },
    [types.SCORE_SAVE_REQUEST]: {
      batchId: 'string',
      encId: 'id',
      instrument: 'string',
      answers: 'object',
    },
    [types.CLINICAL_WRITE_ACK]: {
      key: 'string',
      generationId: 'string',
      receiptId: 'string',
    },
    [types.CLINICAL_WRITE_RECOVERY_REQUEST]: {
      key: 'string',
      generationId: 'string',
      phase: 'string',
      recoveryToken: 'string?',
    },
  });
  // Mirrors the extension-owned editor, the source list, and the HHR portal relay.
  // Sender, session and episode checks belong to the worker's handoff handler.
  const handoffTableActions = Object.freeze({
    status: {}, connect: {},
    'open-rows': { episodes: 'array' },
    'prepare-save': { ids: 'array' },
  });
  const handoffEditorActions = Object.freeze({
    context: {}, close: {}, connect: {}, disconnect: {},
    'hosted-result': { expiresAt: 'number?' },
    read: { date: 'string?', shift: 'string?', since: 'string?' },
    draft: { date: 'string', shift: 'string', version: 'string', text: 'string?' },
    save: { date: 'string', shift: 'string', version: 'string', text: 'string', ticket: 'string?' },
  });
  const knownTypes = new Set(Object.values(types));
  const cleanMessage = value => String(value || '').replace(/\s+/g, ' ').trim();
  const scalarRules = Object.freeze({
    string: value => typeof value === 'string',
    number: value => typeof value === 'number' && Number.isFinite(value),
    boolean: value => typeof value === 'boolean',
  });
  const responses = Object.freeze({
    success: data => ({ ...(data && typeof data === 'object' ? data : {}), ok: true }),
    error: (message, code = '', data) => ({
      ...(data && typeof data === 'object' ? data : {}),
      ...(code ? { code } : {}),
      error: cleanMessage(message) || 'La operación de la extensión no pudo completarse.',
    }),
    uncertain: (message, data) => ({
      ...(data && typeof data === 'object' ? data : {}),
      state: 'uncertain',
      uncertain: true,
      error: cleanMessage(message) || 'El resultado de la operación no pudo verificarse.',
    }),
    sessionRequired: (message, data) => ({
      ...(data && typeof data === 'object' ? data : {}),
      state: 'requires-session',
      requiresLogin: true,
      error: cleanMessage(message) || 'La sesión requerida no está disponible.',
    }),
  });
  const fieldMatches = (value, descriptor) => {
    const optional = descriptor.endsWith('?');
    const kind = optional ? descriptor.slice(0, -1) : descriptor;
    if (value == null) return optional;
    if (kind === 'array') return Array.isArray(value);
    if (kind === 'object') return typeof value === 'object' && !Array.isArray(value);
    if (scalarRules[kind]) return scalarRules[kind](value);
    if (kind === 'rut-body') return typeof value === 'string' && /^\d{5,9}$/.test(value);
    if (kind === 'id') {
      const normalized = cleanMessage(value);
      if (optional && !normalized) return true;
      return Boolean(
        (typeof value === 'string' || typeof value === 'number') && normalized
      );
    }
    return false;
  };

  const validateRuntimeMessage = message => {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      return {
        ok: false,
        known: false,
        response: responses.error('El mensaje de la extensión no es válido.', 'INVALID_MESSAGE'),
      };
    }
    const type = cleanMessage(message.type);
    if (!knownTypes.has(type)) {
      return {
        ok: false,
        known: false,
        type,
        response: responses.error('El tipo de mensaje no está registrado.', 'UNKNOWN_MESSAGE'),
      };
    }
    let rules = fieldRules[type] || {};
    const handoffActions = type === types.NURSING_HANDOFF_TABLE ? handoffTableActions :
      type === types.NURSING_HANDOFF_EDITOR ? handoffEditorActions : null;
    if (handoffActions) {
      if (typeof message.action !== 'string' || !Object.hasOwn(handoffActions, message.action)) {
        return {
          ok: false, known: true, type,
          response: responses.error('La acción de entrega de turno no es válida.', 'INVALID_MESSAGE'),
        };
      }
      rules = { ...rules, ...handoffActions[message.action] };
    }
    for (const [field, descriptor] of Object.entries(rules)) {
      if (!fieldMatches(message[field], descriptor)) {
        return {
          ok: false,
          known: true,
          type,
          response: responses.error(
            `El campo ${field} no es válido para ${type}.`,
            'INVALID_MESSAGE'
          ),
        };
      }
    }
    return { ok: true, known: true, type, message };
  };

  const respondAsync = (promise, sendResponse, fallbackMessage, logError = console.error) => {
    Promise.resolve(promise)
      .then(response =>
        sendResponse(response == null ? responses.error(fallbackMessage) : response)
      )
      .catch(() => {
        if (typeof logError === 'function') {
          logError('[HHR] Falló una operación asíncrona de la extensión.', fallbackMessage);
        }
        sendResponse(responses.error(fallbackMessage, 'OPERATION_FAILED'));
      });
    return true;
  };

  // DEC-170. The browser supplies the sender. Never trust an origin in the payload.
  const hhrReads = new Set([
    types.HHR_SESSION_CHANGED, types.EXTENSION_HEALTH_REQUEST, types.EXTENSION_RUNTIME_CONTEXT_REQUEST,
    types.GC_CONNECT_REQUEST, types.CONNECTION_REPAIR_REQUEST, types.OPEN_ENCOUNTER_REQUEST,
    types.SNAPSHOT_REQUEST, types.SYNC_BUNDLE_REQUEST, types.SYNC_BUNDLE_CANCEL,
    types.EGRESO_LOOKUP_REQUEST, types.EGRESO_REPORT_REQUEST, types.MONTHLY_CUDYR_REPORT_REQUEST,
    types.STATISTICAL_DISCHARGE_REPORT_REQUEST, types.STATISTICAL_DISCHARGE_EVIDENCE_REQUEST,
    types.PATIENT_FLOW_REPORT_REQUEST, types.DEVICE_REPORT_REQUEST, types.SCALES_REPORT_REQUEST,
    types.HISTORY_SCALES_REQUEST, types.CUDYR_CATEGORIES_REQUEST, types.PATIENT_CLINICAL_BUNDLE_REQUEST,
    types.CLINICAL_PANEL_REQUEST, types.PRESCRIPTION_PRINT_REQUEST, types.AUDIT_DOCUMENTS_REQUEST,
    types.AUDIT_DOCUMENTS_CANCEL, types.SYSLAB_STATUS_REQUEST, types.SYSLAB_LOGIN_OPEN_REQUEST,
    types.LAB_SEARCH_REQUEST, types.LAB_DETAILS_REQUEST, types.LAB_PDF_OPEN_REQUEST, types.LAB_PDF_BUNDLE_DOWNLOAD_REQUEST,
    types.EXTENSION_POLICY_SYNC, types.EXTENSION_POLICY_STATUS,
  ]);
  function permittedSource(type, { action, operation }, sender, sources) {
    const fromHhr = [sender?.url, sender?.origin, sender?.tab?.url, sender?.tab?.pendingUrl]
      .some(url => sources?.isHhrUrl(url));
    if (type === types.EXTENSION_POLICY_SYNC) return fromHhr;
    if (type === types.EXTENSION_ROLE_REPORT) {
      return !fromHhr && sender?.frameId === 0 && sources?.isFichaMedico(sender.url) &&
        sources.isFichaMedico(sender.tab?.url);
    }
    if (type === types.HANDOFF_SAVE_REQUEST || type === types.SCORE_SAVE_REQUEST) {
      return !fromHhr && sender?.frameId === 0 && sources?.isFichaMedico(sender.url) &&
        sources.isFichaMedico(sender.tab?.url);
    }
    if (!fromHhr) {
      if (typeof sources?.isAllowedNonHhrUrl === 'function') {
        const urls = [sender?.url, sender?.origin, sender?.tab?.url].filter(Boolean);
        if (urls.some(url => !sources.isAllowedNonHhrUrl(url))) return false;
      }
      return true;
    }
    if (type === types.NURSING_HANDOFF_EDITOR) return action === 'hosted-result';
    if (action !== undefined) return false;
    if (type === types.CLINICAL_ANTECEDENTS_REQUEST) return ['list', 'detail', 'attachment', 'urgency', 'dau'].includes(operation);
    if (type === types.PATIENT_DOCUMENT_MANAGER_REQUEST) return operation === 'open-document';
    if (type === types.NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST) return ['list', 'download'].includes(operation);
    return operation === undefined && hhrReads.has(type);
  }

  const createRuntimeRouter = (routes, sources) => (message, sender, sendResponse) => {
    const validation = validateRuntimeMessage(message);
    if (!validation.known) return undefined;
    const route = routes && routes[validation.type];
    if (!route || typeof route.handle !== 'function') return undefined;
    if (!validation.ok) {
      return respondAsync(
        validation.response,
        sendResponse,
        'El mensaje de la extensión no es válido.'
      );
    }
    if (!permittedSource(validation.type, message, sender, sources)) {
      const fromHhr = [sender?.url, sender?.origin, sender?.tab?.url, sender?.tab?.pendingUrl]
        .some(url => sources?.isHhrUrl(url));
      const error = fromHhr
        ? 'Esta operación no está disponible desde fuera de Eloísa.'
        : 'Origen no autorizado para esta operación de la extensión.';
      return respondAsync(responses.error(error, 'SOURCE_NOT_ALLOWED'), sendResponse, error);
    }
    let operation;
    try {
      operation = route.handle(message, sender);
    } catch (error) {
      operation = Promise.reject(error);
    }
    return respondAsync(
      operation,
      sendResponse,
      route.fallback || 'La operación de la extensión no pudo completarse.'
    );
  };
  const WAKE_ERROR_RE =
    /could not establish connection|receiving end does not exist|message (?:channel|port) closed before a response was received/i;
  const INVALIDATED_RE = /extension context invalidated/i;
  const sendWithWakeRetry = async (payload, options = null) => {
    const runtime = (options && options.chromeApi && options.chromeApi.runtime) ||
      (typeof chrome !== 'undefined' && chrome && chrome.runtime);
    const delayMs = Number.isFinite(options && options.delayMs) ? options.delayMs : 250;
    try {
      return await runtime.sendMessage(payload);
    } catch (error) {
      const detail = String((error && error.message) || error || '');
      if (!runtime || !runtime.id || INVALIDATED_RE.test(detail) || !WAKE_ERROR_RE.test(detail)) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, delayMs));
      if (!runtime.id) throw error;
      return runtime.sendMessage(payload);
    }
  };
  root.HhrRayenMessageContract = {
    createRuntimeRouter,
    respondAsync,
    responses,
    sendWithWakeRetry,
    types,
    validateRuntimeMessage,
  };
})(typeof self !== 'undefined' ? self : globalThis);
