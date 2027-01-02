/**
 * content-hhr.js  (ISOLATED world)
 *
 * Runs on the HHR app (the exact origins declared in manifest.json). Bridges the page's
 * postMessage protocol (the `rayen-import` bridge inside the app) and the background.
 *
 * Guarded sync bundle (Ficha Médico + Gestión de Camas):
 *   Page → us:  { type: 'HHR_RAYEN_REQUEST_SYNC_BUNDLE', dateStart, dateEnd }
 *   us  → page: { type: 'HHR_RAYEN_CENSUS_SNAPSHOT', snapshot, bundle } | import error
 * Egreso lookup (Gestión de Camas, for late-sync patients absent from Ficha Médico):
 *   Page → us:  { type: 'HHR_RAYEN_EGRESO_LOOKUP_REQUEST', reqId, runs }
 *   us  → page: { type: 'HHR_RAYEN_EGRESO_LOOKUP_RESULT', reqId, results }
 * Patient navigation (read-only handoff to the exact Ficha Médico encounter):
 *   Page → us:  { type: 'HHR_RAYEN_OPEN_ENCOUNTER_REQUEST', reqId, encId }
 *   us  → page: { type: 'HHR_RAYEN_OPEN_ENCOUNTER_RESULT', reqId, ok, reused, error? }
 *
 * Capability health (no clinical data or token access):
 *   Page → us:  { type: 'HHR_RAYEN_EXTENSION_HEALTH_REQUEST', reqId }
 *   us  → page: { type: 'HHR_RAYEN_EXTENSION_HEALTH_RESULT', reqId, report, error? }
 *   Page → us:  { type: 'HHR_RAYEN_GC_CONNECT_REQUEST', reqId, renew? }
 *   us  → page: { type: 'HHR_RAYEN_GC_CONNECT_RESULT', reqId, ok, error? }
 */
(() => {
  'use strict';
  const runtimeMessages = globalThis.HhrRayenMessageContract &&
    globalThis.HhrRayenMessageContract.types;
  if (!runtimeMessages || !globalThis.HhrAppOrigins?.has(window.location.origin)) return;
  const previousRelay = globalThis.__hhrAppRelayInstalled; try {
    chrome.runtime.onMessage.removeListener?.(previousRelay?.runtimeListener);
    window.removeEventListener('message', previousRelay?.pageListener);
    window.removeEventListener?.('online', previousRelay?.onlineListener);
    if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', previousRelay?.visibilityListener);
  } catch (_) {}
  const relayClaim = { runtime: chrome.runtime, runtimeId: chrome.runtime.id };
  globalThis.__hhrAppRelayInstalled = relayClaim;
  const ownsRelay = () => globalThis.__hhrAppRelayInstalled === relayClaim;
  const post = message => chrome.runtime?.id && window.postMessage(message, window.location.origin);
  const sendRuntimeMessage = payload => globalThis.HhrRayenMessageContract.sendWithWakeRetry(payload);
  const generationRelay = globalThis.HhrBridgeGeneration.createRelay({
    chromeApi: chrome,
    runtimeMessages,
    extensionVersion: chrome.runtime.getManifest().version,
  });
  const getRuntimeContext = generationRelay.getContext;
  const healthPushOrdering = globalThis.HhrHealthPushOrderingRuntime?.createReceiver?.() || { accept: () => false };
  const onRuntimeMessage = (message, _sender, sendResponse) => {
    if (!ownsRelay()) return undefined;
    if (message && message.type === 'RAYEN_EXTENSION_RELAY_PING') return sendResponse({ relayReady: 'hhr' }), false;
    if (message && message.type === 'RAYEN_EXTENSION_HHR_HEALTH_PING') {
      getRuntimeContext().then(runtimeContext => {
        const version = chrome.runtime.getManifest().version;
        const current = Boolean(
          runtimeContext &&
          runtimeContext.runtimeGeneration === message.runtimeGeneration &&
          runtimeContext.version === version
        );
        sendResponse({
          ready: current,
          reason: current ? 'connected' : 'outdated_tab',
          bridgeVersion: version,
          bridgeGeneration: runtimeContext && runtimeContext.runtimeGeneration,
          message: current
            ? 'Enlace activo con HHR.'
            : 'La pestaña HHR pertenece a una generación anterior de la extensión.',
        });
      });
      return true;
    }
    if (message && message.type === 'RAYEN_EXTENSION_HEALTH_PUSH' && message.report &&
        healthPushOrdering.accept(message)) {
      post({
        type: 'HHR_RAYEN_EXTENSION_HEALTH_PUSH',
        report: message.report,
        reason: message.reason,
        publicationSequence: message.publicationSequence,
      });
    }
    return undefined;
  };
  chrome.runtime.onMessage.addListener(onRuntimeMessage);
  const acceptPageMessage = event => {
    if (!ownsRelay() || !chrome.runtime?.id || event.source !== window || event.origin !== window.location.origin) return false;
    if (event.data?.type !== 'HHR_RAYEN_SESSION_CHANGED') return true;
    chrome.runtime.sendMessage({ type: runtimeMessages.HHR_SESSION_CHANGED }).catch(() => undefined); return false;
  };
  const postFailure = (type, reqId, error, fallback = {}) => {
    if (!chrome.runtime?.id) return;
    console.warn('[Rayen→HHR] ' + type + ' error:', error);
    post({ type, reqId, ...fallback, error: String(error) });
  };
  const reportRoutes = new Map(Object.entries({
    HHR_RAYEN_MONTHLY_CUDYR_REPORT_REQUEST: {
      reply: 'HHR_RAYEN_MONTHLY_CUDYR_REPORT_RESULT',
      request: data => ({ type: runtimeMessages.MONTHLY_CUDYR_REPORT_REQUEST, month: data.month, censusDate: data.censusDate }),
      result: response => response,
    },
    HHR_RAYEN_EGRESO_REPORT_REQUEST: {
      reply: 'HHR_RAYEN_EGRESO_REPORT_RESULT',
      request: data => ({ type: runtimeMessages.EGRESO_REPORT_REQUEST, dateStart: data.dateStart, dateEnd: data.dateEnd }),
      result: response => {
        const ok = Boolean(response && response.ok === true && Array.isArray(response.rows));
        return { ok, rows: ok ? response.rows : [] };
      },
    },
    HHR_RAYEN_PATIENT_FLOW_REQUEST: {
      reply: 'HHR_RAYEN_PATIENT_FLOW_RESULT',
      request: data => ({ type: runtimeMessages.PATIENT_FLOW_REPORT_REQUEST, encId: data.encId }),
      result: response => ({ base64: (response && response.base64) || '', error: response && response.error }),
      onError: error => ({ base64: '', error: String(error) }),
    },
    HHR_RAYEN_EPICRISIS_DOWNLOAD_REQUEST: {
      reply: 'HHR_RAYEN_EPICRISIS_DOWNLOAD_RESULT',
      request: data => ({
        type: runtimeMessages.NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST,
        encId: data.encId,
        patientRun: data.patientRun,
        patientDocument: data.patientDocument,
        patientDocumentType: data.patientDocumentType,
        admissionDate: data.admissionDate,
        censusDate: data.censusDate,
        delivery: 'download',
        operation: data.operation,
        documentType: data.documentType,
      }),
      result: response => ({
        ok: response && response.ok === true,
        episodes: response && Array.isArray(response.episodes) ? response.episodes : undefined,
        opened: response && response.opened === true,
        error: response && response.error,
      }),
      onError: error => {
        console.warn('[Rayen→HHR] Epicrisis download error:', error);
        return { ok: false, error: String(error) };
      },
    },
    HHR_RAYEN_STATISTICAL_DISCHARGE_DOWNLOAD_REQUEST: {
      reply: 'HHR_RAYEN_STATISTICAL_DISCHARGE_DOWNLOAD_RESULT',
      request: data => ({ type: runtimeMessages.STATISTICAL_DISCHARGE_REPORT_REQUEST, encId: data.encId }),
      result: response => ({ ok: response && response.ok === true, error: response && response.error }),
      onError: error => ({ ok: false, error: String(error && error.message ? error.message : error || '') }),
    },
    HHR_RAYEN_STATISTICAL_DISCHARGE_EVIDENCE_REQUEST: {
      reply: 'HHR_RAYEN_STATISTICAL_DISCHARGE_EVIDENCE_RESULT',
      request: data => ({ type: runtimeMessages.STATISTICAL_DISCHARGE_EVIDENCE_REQUEST, encId: data.encId }),
      result: response => ({ ok: response?.ok === true, base64: response?.base64, error: response?.error }),
      onError: error => ({ ok: false, error: String(error?.message || error || '') }),
    },
    HHR_RAYEN_PATIENT_DOCUMENT_OPEN_REQUEST: {
      reply: 'HHR_RAYEN_PATIENT_DOCUMENT_OPEN_RESULT',
      request: data => ({
        type: runtimeMessages.PATIENT_DOCUMENT_MANAGER_REQUEST,
        encId: data.encId,
        operation: 'open-document',
        documentId: data.documentId,
      }),
      result: response => ({ ok: response?.ok === true, opened: response?.opened === true, error: response?.error }),
      onError: () => ({ ok: false, opened: false, error: 'No se pudo conectar con la extensión Eloísa.' }),
    },
  }));
  const MIN_REPAIR_INTERVAL_MS = 2_000;
  let repairInFlight = false;
  let lastRepairAt = 0;
  const onPageMessage = event => {
    if (!acceptPageMessage(event)) return;
    const data = event.data;
    if (!data) return;
    if (data.type === 'HHR_RAYEN_EXTENSION_POLICY_SYNC' && data.policy && typeof data.policy === 'object') {
      sendRuntimeMessage({
        type: runtimeMessages.EXTENSION_POLICY_SYNC,
        policy: data.policy,
        adminPilot: data.adminPilot === true,
        ...(typeof data.adminSession === 'boolean' ? { adminSession: data.adminSession } : {}),
      }).catch(() => undefined);
      return;
    }
    if (data.type === 'HHR_RAYEN_EXTENSION_HEALTH_REQUEST') {
      const reqId = data.reqId;
      sendRuntimeMessage(
        globalThis.HhrHealthRequestRuntime.runtimeRequest(runtimeMessages.EXTENSION_HEALTH_REQUEST, data)
      )
        .then(report => {
          post({ type: 'HHR_RAYEN_EXTENSION_HEALTH_RESULT', reqId, report });
        })
        .catch(error => {
          post({
            type: 'HHR_RAYEN_EXTENSION_HEALTH_RESULT',
            reqId,
            error: String(error),
          });
        });
      return;
    }
    if (data.type === 'HHR_RAYEN_GC_CONNECT_REQUEST') {
      const reqId = data.reqId;
      chrome.runtime
        .sendMessage({ type: runtimeMessages.GC_CONNECT_REQUEST, renew: data.renew === true })
        .then(response => {
          post({
            type: 'HHR_RAYEN_GC_CONNECT_RESULT',
            reqId,
            ok: Boolean(response && response.ok),
            error: response && response.error,
          });
        })
        .catch(error => postFailure('HHR_RAYEN_GC_CONNECT_RESULT', reqId, error, { ok: false }));
      return;
    }
    if (data.type === 'HHR_RAYEN_REQUEST_SNAPSHOT') {
      sendRuntimeMessage({ type: runtimeMessages.SNAPSHOT_REQUEST })
        .then(response => {
          if (response && response.snapshot) {
            post({ type: 'HHR_RAYEN_CENSUS_SNAPSHOT', snapshot: response.snapshot });
          } else {
            const error = (response && response.error) || 'Error desconocido leyendo Rayen.';
            console.warn('[Rayen→HHR] Import error:', error);
            post({ type: 'HHR_RAYEN_IMPORT_ERROR', error });
          }
        })
        .catch(error => {
          console.warn('[Rayen→HHR] Bridge error:', error);
          post({ type: 'HHR_RAYEN_IMPORT_ERROR', error: String(error) });
        });
      return;
    }

    if (data.type === 'HHR_RAYEN_OPEN_ENCOUNTER_REQUEST') {
      const reqId = data.reqId;
      sendRuntimeMessage({ type: runtimeMessages.OPEN_ENCOUNTER_REQUEST, encId: data.encId, routeHint: data.routeHint })
        .then(response => {
          post({
            type: 'HHR_RAYEN_OPEN_ENCOUNTER_RESULT',
            reqId,
            ok: response && response.ok === true,
            reused: response && response.reused === true,
            error: response && response.error,
          });
        })
        .catch(error => postFailure('HHR_RAYEN_OPEN_ENCOUNTER_RESULT', reqId, error, {
          ok: false, reused: false,
        }));
      return;
    }
    if (data.type === 'HHR_RAYEN_EGRESO_LOOKUP_REQUEST') {
      const reqId = data.reqId;
      const runs = Array.isArray(data.runs) ? data.runs : [];
      const targets = Array.isArray(data.targets) ? data.targets : [];
      sendRuntimeMessage({ type: runtimeMessages.EGRESO_LOOKUP_REQUEST, reqId, runs, targets })
        .then(response => {
          const results = response && response.reqId === reqId && Array.isArray(response.results) ? response.results : [];
          post({ type: 'HHR_RAYEN_EGRESO_LOOKUP_RESULT', reqId, results });
        })
        .catch(error => {
          // Degrade gracefully: no egresos recovered → the sync keeps the inferred discharges.
          console.warn('[Rayen→HHR] Egreso lookup error:', error);
          post({ type: 'HHR_RAYEN_EGRESO_LOOKUP_RESULT', reqId, results: [] });
        });
      return;
    }

    const reportRoute = reportRoutes.get(data.type);
    if (reportRoute) {
      const reqId = data.reqId;
      Promise.resolve()
        .then(() => sendRuntimeMessage(reportRoute.request(data)))
        .then(response => post({ ...reportRoute.result(response), type: reportRoute.reply, reqId }))
        .catch(error => {
          const fallback = reportRoute.onError
            ? reportRoute.onError(error)
            : { ...reportRoute.result(null), error: 'Extensión no disponible.' };
          post({ ...fallback, type: reportRoute.reply, reqId });
        });
      return;
    }

    if (data.type === 'HHR_RAYEN_CLINICAL_ACTION_REQUEST') {
      const request = data.operation === 'prescription'
        ? { type: runtimeMessages.PRESCRIPTION_PRINT_REQUEST, encId: data.encId, selectionKey: 'complete' }
        : ['list', 'detail', 'attachment', 'urgency', 'dau'].includes(data.operation)
          ? {
              type: runtimeMessages.CLINICAL_ANTECEDENTS_REQUEST,
              encId: data.encId,
              operation: data.operation,
              entryId: data.entryId,
              beforeDate: data.beforeDate,
              ...(typeof data.source === 'string' ? { source: data.source } : {}),
            }
          : null;
      if (!request) return;
      sendRuntimeMessage(request).then(response => {
        const opened = response?.opened === true ||
          (data.operation === 'prescription' && response?.ok === true && Number.isInteger(response.printTabId));
        post({ ...response, opened, type: 'HHR_RAYEN_CLINICAL_ACTION_RESULT', reqId: data.reqId });
      }).catch(() => {
        post({
          type: 'HHR_RAYEN_CLINICAL_ACTION_RESULT',
          reqId: data.reqId,
          ok: false,
          error: 'No se pudo conectar con la extensión Eloísa. Recárgala y vuelve a intentar.',
        });
      });
      return;
    }

    if (data.type === 'HHR_RAYEN_CONNECTION_REPAIR_REQUEST') {
      const reqId = data.reqId;
      if (typeof reqId !== 'string' || reqId.length > 160) return;
      const postRepair = payload => post({ type: 'HHR_RAYEN_CONNECTION_REPAIR_RESULT', reqId, ...payload });
      const now = Date.now();
      if (globalThis.navigator?.userActivation?.isActive !== true) {
        postRepair({ ok: false, error: 'La reparación requiere una acción del usuario.' });
        return;
      }
      if (repairInFlight || now - lastRepairAt < MIN_REPAIR_INTERVAL_MS) {
        postRepair({ ok: false, error: 'Ya hay una reparación en curso.' });
        return;
      }
      repairInFlight = true;
      lastRepairAt = now;
      Promise.resolve()
        .then(() => chrome.runtime.sendMessage({ type: runtimeMessages.CONNECTION_REPAIR_REQUEST }))
        .then(response => {
          postRepair({
            ok: Boolean(response?.ok),
            state: response?.state,
            message: response?.message,
            error: response?.error,
            requiresLogin: response?.requiresLogin === true,
            report: response?.report,
          });
        })
        .catch(error => {
          if (!chrome.runtime?.id) return;
          console.warn('[Rayen→HHR] Connection repair error:', error);
          postRepair({ ok: false, error: String(error) });
        })
        .finally(() => {
          repairInFlight = false;
        });
      return;
    }

    if (data.type === 'HHR_RAYEN_DEVICE_REPORT_REQUEST') {
      const reqId = data.reqId;
      sendRuntimeMessage({ type: runtimeMessages.DEVICE_REPORT_REQUEST, encId: data.encId, fecha: data.fecha, acceptEntries: data.acceptEntries === true })
        .then(response => {
          post({
            type: 'HHR_RAYEN_DEVICE_REPORT_RESULT',
            reqId,
            entries: response && Array.isArray(response.entries) ? response.entries : undefined,
            base64: (response && response.base64) || '',
            source: response && response.source,
            ...(response?.errorCode && { errorCode: response.errorCode }),
            error: response && response.error,
          });
        })
        .catch(error => {
          console.warn('[Rayen→HHR] Device report error:', error); post({ type: 'HHR_RAYEN_DEVICE_REPORT_RESULT', reqId, base64: '', error: String(error) });
        });
      return;
    }

    if (data.type === 'HHR_RAYEN_SCALES_REPORT_REQUEST') {
      const reqId = data.reqId;
      sendRuntimeMessage({ type: runtimeMessages.SCALES_REPORT_REQUEST, encId: data.encId })
        .then(response => {
          post({
            type: 'HHR_RAYEN_SCALES_REPORT_RESULT',
            reqId,
            forms: (response && Array.isArray(response.forms) && response.forms) || [],
            error: response && response.error,
            errorCode: response && response.errorCode,
          });
        })
        .catch(error => {
          // Degrade gracefully: no forms → no scales synced for this patient.
          console.warn('[Rayen→HHR] Scales report error:', error);
          post({ type: 'HHR_RAYEN_SCALES_REPORT_RESULT', reqId, forms: [], error: String(error), errorCode: 'source_unavailable' });
        });
      return;
    }
    if (data.type === 'HHR_RAYEN_HISTORY_SCALES_REQUEST') {
      const reqId = data.reqId;
      sendRuntimeMessage({ type: runtimeMessages.HISTORY_SCALES_REQUEST, encId: data.encId, censusDate: data.censusDate, lookbackDays: data.lookbackDays })
        .then(response => {
          post({
            type: 'HHR_RAYEN_HISTORY_SCALES_RESULT',
            reqId,
            events: (response && Array.isArray(response.events) && response.events) || [],
            nursingActivity: (response && Array.isArray(response.nursingActivity) && response.nursingActivity) || [],
            vitalEvents: (response && Array.isArray(response.vitalEvents) && response.vitalEvents) || [],
            ...(response?.partialVitals === true && { partialVitals: true }),
            ...(response?.incrementalOnly === true && { incrementalOnly: true }),
            effectiveLookbackDays: response && response.effectiveLookbackDays,
            coverageWindowStartIsoDay: response && response.coverageWindowStartIsoDay,
            coverageWindowEndIsoDay: response && response.coverageWindowEndIsoDay,
            ...(response?.errorCode && { errorCode: response.errorCode }),
            error: response && response.error,
          });
        })
        .catch(error => {
          // Degrade gracefully: no events → no scales synced for this patient.
          console.warn('[Rayen→HHR] History scales error:', error);
          post({ type: 'HHR_RAYEN_HISTORY_SCALES_RESULT', reqId, events: [], nursingActivity: [], vitalEvents: [], error: String(error) });
        });
      return;
    }
    if (data.type === 'HHR_RAYEN_FLUID_BALANCE_REQUEST') {
      const { reqId, encId, fecha, lookbackDays } = data;
      const type = 'HHR_RAYEN_FLUID_BALANCE_RESULT';
      sendRuntimeMessage({ type: runtimeMessages.FLUID_BALANCE_REQUEST, encId, fecha, lookbackDays })
        .then(response => post({
          type, reqId, encId, censusDate: response?.censusDate, windowStartIsoDay: response?.windowStartIsoDay,
          // No array means no verified balance: HHR must never read it as an empty one.
          ...(Array.isArray(response?.entries) && { entries: response.entries }),
          ...(response?.errorCode && { errorCode: response.errorCode }),
          error: response ? response.error : 'La extensión no entregó el balance.',
        }))
        .catch(error => postFailure(type, reqId, error, { errorCode: 'source_unavailable' }));
      return;
    }
    if (data.type === 'HHR_RAYEN_PATIENT_CLINICAL_BUNDLE_REQUEST') {
      const reqId = data.reqId;
      sendRuntimeMessage({
          type: runtimeMessages.PATIENT_CLINICAL_BUNDLE_REQUEST,
          encId: data.encId,
          fecha: data.fecha,
          acceptEntries: data.acceptEntries === true,
          censusDate: data.censusDate,
          lookbackDays: data.lookbackDays,
        })
        .then(response => {
          post({
            type: 'HHR_RAYEN_PATIENT_CLINICAL_BUNDLE_RESULT',
            reqId,
            devices: response && response.devices,
            history: response && response.history,
            forms: response && response.forms, alerts: response && response.alerts,
            ...(response?.errorCode && { errorCode: response.errorCode }),
            error: response && response.error,
          });
        })
        .catch(error => {
          // Degrade gracefully: HHR falls back to the three individual channels.
          console.warn('[Rayen→HHR] Patient clinical bundle error:', error);
          post({ type: 'HHR_RAYEN_PATIENT_CLINICAL_BUNDLE_RESULT', reqId, error: String(error) });
        });
      return;
    }
    if (data.type === 'HHR_RAYEN_CLINICAL_PANEL_REQUEST') {
      const reqId = data.reqId;
      void (async () => {
        try {
          const response = await sendRuntimeMessage({
            type: runtimeMessages.CLINICAL_PANEL_REQUEST, encId: data.encId, historyFrom: data.historyFrom,
            ...(data.section === 'clinical' || data.section === 'documents' ? { section: data.section } : {}),
          });
          post({
            type: 'HHR_RAYEN_CLINICAL_PANEL_RESULT', reqId,
            historyFrom: response && response.historyFrom, forms: response && response.forms, formError: response && response.formError,
            events: (response && Array.isArray(response.events) && response.events) || [],
            carePlan: (response && response.carePlan) || {
              carePlanHeaders: [],
              medicationStates: [],
            },
            documents: response && Array.isArray(response.documents) ? response.documents : undefined,
            documentError: response && response.documentError,
            ...(response?.documentsDeferred === true ? { documentsDeferred: true } : {}),
            error: response && response.error,
          });
        } catch (error) {
          postFailure('HHR_RAYEN_CLINICAL_PANEL_RESULT', reqId, error, {
            events: [], carePlan: { carePlanHeaders: [], medicationStates: [] },
          });
        }
      })();
      return;
    }
    if (data.type === 'HHR_RAYEN_CUDYR_CATEGORIES_REQUEST') {
      const reqId = data.reqId;
      const expectedEncounterIds = Array.isArray(data.expectedEncounterIds)
        ? data.expectedEncounterIds
            .map(value => String(value == null ? '' : value).trim())
            .filter(value => /^\d+$/.test(value))
            .slice(0, 200)
        : null;
      const message = expectedEncounterIds && expectedEncounterIds.length
        ? { type: runtimeMessages.CUDYR_CATEGORIES_REQUEST, expectedEncounterIds }
        : { type: runtimeMessages.CUDYR_CATEGORIES_REQUEST };
      sendRuntimeMessage(message)
        .then(response => {
          const { source, historyAvailable, captureContract, observedEpisodeIds, metadataStatus, warning, error } = response || {};
          post({
            type: 'HHR_RAYEN_CUDYR_CATEGORIES_RESULT',
            reqId,
            items: (response && Array.isArray(response.items) && response.items) || [],
            source, historyAvailable, captureContract, observedEpisodeIds, metadataStatus, warning, error,
          });
        })
        .catch(error => {
          // Degrade gracefully: no categories → no CUDYR synced.
          console.warn('[Rayen→HHR] CUDYR categories error:', error);
          post({ type: 'HHR_RAYEN_CUDYR_CATEGORIES_RESULT', reqId, items: [], error: String(error) });
        });
      return;
    }
  };
  let hiddenSince = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? Date.now() : null;
  let resumeTimer = null;
  const scheduleResumeRefresh = () => {
    if (!ownsRelay() || !chrome.runtime?.id) return;
    if (resumeTimer != null) clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      resumeTimer = null;
      if (!ownsRelay() || !chrome.runtime?.id) return;
      sendRuntimeMessage({ type: runtimeMessages.EXTENSION_HEALTH_REQUEST, push: true }).catch(() => undefined);
    }, 400);
  };
  const onOnline = () => scheduleResumeRefresh();
  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      hiddenSince = Date.now();
      return;
    }
    const elapsed = hiddenSince == null ? 0 : Date.now() - hiddenSince;
    hiddenSince = null;
    if (elapsed >= 15_000) scheduleResumeRefresh();
  };
  window.addEventListener('message', onPageMessage);
  window.addEventListener?.('online', onOnline);
  if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', onVisibilityChange);
  Object.assign(relayClaim, {
    runtimeListener: onRuntimeMessage,
    pageListener: onPageMessage,
    onlineListener: onOnline,
    visibilityListener: onVisibilityChange,
  });
})();
