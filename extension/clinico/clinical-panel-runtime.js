/** Read-only clinical panel orchestration; message routing and shared session readers stay in background.js. */
(function (root) {
  'use strict';

  const CARE_PLAN_BODY_FIELDS = [
    'entryGuid',
    'activityId',
    'activity',
    'title',
    'tag',
    'hoursRange',
    'hoursRangeActi',
    'administrationDate',
    'timestamp',
    'user',
    'isPerformed',
    'isPerformedOutSidePlanning',
    'isFinished',
    'isSuspended',
    'doNotExecute',
  ];

  const MEDICATION_STATE_FIELDS = [
    'id',
    'suspended',
    'archived',
    'finalized',
    'programmingEndDatetime',
    'programmingEndDateTime',
    'endDateTime',
    'deletedDateTime',
  ];

  const pickFields = (list, fields) =>
    Array.isArray(list)
      ? list.map(item => {
          const out = {};
          for (const field of fields) out[field] = item ? item[field] : undefined;
          return out;
        })
      : [];

  const slimCarePlanHeaders = payload =>
    Array.isArray(payload && payload.carePlanHeader)
      ? payload.carePlanHeader.map(header => ({
          label: header && header.label,
          labelDate: header && header.labelDate,
          scheduledDate: header && header.scheduledDate,
          isSuspended: header && header.isSuspended,
          carePlanBody: pickFields(header && header.carePlanBody, CARE_PLAN_BODY_FIELDS),
        }))
      : [];

  const slimMedicationStates = rows => pickFields(rows, MEDICATION_STATE_FIELDS);

  const create = dependencies => {
    const {
      fetchClinicalJson,
      fetchMedicationPages,
      unwrapRequiredSources,
      resolveSession,
      fetchCurrentValidation, fetchAuditForms,
      timeoutMs,
      retryDelayMs = 300,
    } = dependencies || {};

    if (
      typeof fetchClinicalJson !== 'function' ||
      typeof fetchMedicationPages !== 'function' ||
      typeof unwrapRequiredSources !== 'function' ||
      typeof resolveSession !== 'function' ||
      typeof fetchCurrentValidation !== 'function' ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0
    ) {
      throw new Error('No se pudo inicializar el runtime de lectura del panel clínico.');
    }

    const wait = (ms, signal = null) => {
      if (!Number.isFinite(ms) || ms <= 0 || signal?.aborted) return Promise.resolve();
      return new Promise(resolve => {
        const done = () => { signal?.removeEventListener?.('abort', onAbort); resolve(); };
        const onAbort = () => { clearTimeout(timer); done(); };
        const timer = setTimeout(done, ms);
        signal?.addEventListener?.('abort', onAbort, { once: true });
      });
    };
    const errorText = value => String((value && value.message) || value || '');
    const SESSION_TRANSIENT_RE = new RegExp(
      'tiempo de espera|tiempo esperado|sin respuesta|no respondi[oó]|failed to fetch|networkerror|load failed|' +
      'receiving end|could not establish|message (?:channel|port) closed|puente interno',
      'i'
    );
    const SESSION_PERMANENT_RE =
      /no hay una pesta[ñn]a|venci[oó]|expir|401|403|sin token|generaci[oó]n anterior|context invalidated/i;
    const isTransientSessionError = message => {
      const text = String(message || '');
      return Boolean(text) && !SESSION_PERMANENT_RE.test(text) && SESSION_TRANSIENT_RE.test(text);
    };
    const isAuth401Reason = reason =>
      Number(reason && reason.status) === 401 || /\bhttp\s*401\b/i.test(errorText(reason));
    const RETRYABLE_SOURCE_RE = new RegExp(
      'failed to fetch|networkerror|load failed|tiempo de espera|timeout|' +
      '\\bhttp\\s*(?:429|502|503|504)\\b|unexpected token|unexpected end of json',
      'i'
    );
    const isRetryableSourceReason = reason => {
      if (isAuth401Reason(reason)) return false;
      const status = Number(reason && reason.status);
      if ([429, 502, 503, 504].includes(status)) return true;
      if (status && status >= 400) return false;
      const text = errorText(reason);
      if (/sesi[oó]n|venci[oó]|expir|401|403|404|episodio.*v[aá]lido/i.test(text)) return false;
      return Boolean(
        (reason && (reason.kind === 'invalid-json' || reason.code === 'source_timeout' ||
          reason.cause?.code === 'source_timeout')) ||
        RETRYABLE_SOURCE_RE.test(text)
      );
    };

    const resolveSessionWithRetry = async signal => {
      const first = await resolveSession();
      if (!first || !first.error || signal?.aborted || !isTransientSessionError(first.error)) return first;
      await wait(retryDelayMs, signal);
      if (signal?.aborted) return { error: 'Consulta del panel clínico cancelada.' };
      return resolveSession({ forceFresh: true });
    };

    const fetchFichaJson = (info, path, query, signal) =>
      fetchClinicalJson({ info, path, query, timeoutMs, ...(signal ? { signal } : {}) });

    const fetchMedicationStates = async (info, path, isSuspended, signal) => {
      const rows = await fetchMedicationPages({
        fetchPage: (page, limit) =>
          fetchFichaJson(info, path, { page, limit, isSuspended }, signal),
      });
      return slimMedicationStates(rows);
    };

    const readAuditForms = async (encId, info) => {
      try {
        const result = await fetchAuditForms(encId, info);
        if (result?.error) return { formError: result.error };
        if (!Array.isArray(result?.forms)) throw new Error('invalid forms');
        return { forms: result.forms.filter(form => String(form?.formCodigo || '').toUpperCase() === 'VITAL_SIGNS') };
      } catch (_) {
        return { formError: 'No se pudo verificar la lectura histórica de signos vitales.' };
      }
    };

    const inFlightPanels = new Map();

    const executePanelRequest = async ({ encId, historyFrom, signal }) => {
      if (signal?.aborted) return { error: 'Consulta del panel clínico cancelada.' };
      const window = root.HhrClinicalPanelHistory.windowFor(historyFrom);
      if (window.error) return { error: window.error };
      if (!encId) return { error: 'Falta enc_id para el panel clínico.' };

      const infoResp = await resolveSessionWithRetry(signal);
      if (signal?.aborted) return { error: 'Consulta del panel clínico cancelada.' };
      if (infoResp.error) return { error: infoResp.error };
      let activeInfo = infoResp.info;
      if (!activeInfo || !activeInfo.token || !activeInfo.apiOrigin) {
        return { error: 'Sin token de Ficha Médico. Recarga la lista de pacientes e inicia sesión.' };
      }

      const encodedEncounter = encodeURIComponent(encId);
      const historyPath =
        `/api/encounter/${encodedEncounter}/` +
        `getPatientEncounterHistoryReportServer/false/0/0/-${window.lookback}`;
      const carePath = `/api/carePlanAssignedCare/${encodedEncounter}`;
      const medicationPath = `/api/carePlanMedication/${encodedEncounter}`;

      const buildSourceReads = info => (historyFrom ? [
        ['history', 'historial clínico', () => fetchFichaJson(info, historyPath, undefined, signal)],
      ] : [
        ['history', 'historial clínico', () => fetchFichaJson(info, historyPath, undefined, signal)],
        ['care', 'plan de cuidados', () => fetchFichaJson(info, carePath, { page: 0, limit: 100, showAll: false }, signal)],
        ['medications_active', 'medicamentos activos', () => fetchMedicationStates(info, medicationPath, false, signal)],
        ['medications_inactive', 'medicamentos inactivos', () => fetchMedicationStates(info, medicationPath, true, signal)],
        ['validation', 'validación diaria del tratamiento', () =>
          signal ? fetchCurrentValidation(encId, info, signal) : fetchCurrentValidation(encId, info)],
      ]);

      const sourceReads = buildSourceReads(activeInfo);
      const durations = new Array(sourceReads.length).fill(0);
      const runSource = async (read, index) => {
        const started = performance.now();
        try { return await read(); }
        finally { durations[index] += Math.max(0, Math.round(performance.now() - started)); }
      };
      const settledSources = await Promise.allSettled(
        sourceReads.map(([, , read], index) => runSource(read, index))
      );
      if (signal?.aborted) return { error: 'Consulta del panel clínico cancelada.' };

      // Retry only the failed source(s) on a transient hiccup or a freshly rotated 401 token,
      // preserving successful sibling sources and still failing closed if any retry fails.
      const failedIndexes = [];
      for (let index = 0; index < settledSources.length; index += 1) {
        const result = settledSources[index];
        if (result.status === 'rejected' || (index === 4 && result.value && result.value.error)) {
          failedIndexes.push(index);
        }
      }
      if (failedIndexes.length > 0 && !signal?.aborted) {
        const failureReason = index =>
          settledSources[index].status === 'rejected'
            ? settledSources[index].reason
            : settledSources[index].value.error;
        const hasAuth401 = failedIndexes.some(index => isAuth401Reason(failureReason(index)));
        const allRecoverable = failedIndexes.every(index => {
          const reason = failureReason(index);
          return isAuth401Reason(reason) || isRetryableSourceReason(reason);
        });
        let shouldRetry = false;
        if (allRecoverable && hasAuth401) {
          const refreshed = await resolveSession({ forceFresh: true });
          if (!signal?.aborted && refreshed?.info?.token && refreshed.info.apiOrigin &&
              refreshed.info.token !== activeInfo.token) {
            activeInfo = refreshed.info;
            shouldRetry = true;
          }
        } else if (allRecoverable) {
          await wait(retryDelayMs, signal);
          shouldRetry = !signal?.aborted;
        }
        if (shouldRetry) {
          const retryReads = buildSourceReads(activeInfo);
          const retried = await Promise.allSettled(
            failedIndexes.map(index => runSource(retryReads[index][2], index))
          );
          if (signal?.aborted) return { error: 'Consulta del panel clínico cancelada.' };
          failedIndexes.forEach((sourceIndex, pos) => {
            settledSources[sourceIndex] = retried[pos];
          });
        }
      }

      let sources;
      try {
        sources = unwrapRequiredSources(sourceReads.map(([, label], index) => ({ label, result: settledSources[index] })));
        if (sources[4]?.error) throw new Error('validación diaria del tratamiento: ' + sources[4].error);
      } catch (error) {
        // Fixed categories and timings only: never include an episode, URL or clinical payload.
        const diagnostic = settledSources.map((result, index) => {
          const failed = result.status === 'rejected'
            || (index === 4 && result.value && result.value.error);
          return `${sourceReads[index][0]}:${failed ? 'failed' : 'ok'}:${durations[index]}ms`;
        }).join(';');
        const message = String((error && error.message) || error);
        return { error: `Falló la descarga del panel clínico: ${message} [HHR_PANEL_V1;${diagnostic}]` };
      }

      const [
        rawHistory,
        carePayload,
        activeMedicationStates = [],
        suspendedMedicationStates = [],
        validationSource,
      ] = sources;

      if (historyFrom && !Array.isArray(rawHistory)) return { error: 'El historial de auditoría no tiene un formato verificable.' };
      const events = root.HhrClinicalPanelHistory.project(rawHistory);

      const currentValidation = validationSource && validationSource.validation || null;
      const currentValidationDatetime =
        currentValidation && typeof currentValidation === 'object'
          ? currentValidation.creationDatetime
            || currentValidation.stringTimestamp
            || currentValidation.timestamp
            || ''
          : '';
      if (
        currentValidationDatetime &&
        !events.some(event => event.validationDatetime === currentValidationDatetime)
      ) {
        events.push({
          publishDatetime: currentValidationDatetime,
          validationDatetime: currentValidationDatetime,
          ...root.HhrClinicalPanelHistory.emptyResumes(),
        });
      }

      return {
        ok: true,
        ...window.confirmation,
        ...(historyFrom ? await readAuditForms(encId, activeInfo) : {}),
        events,
        carePlan: {
          carePlanHeaders: slimCarePlanHeaders(carePayload),
          medicationStates: [...activeMedicationStates, ...suspendedMedicationStates],
        },
      };
    };

    const handleRequest = ({ encId, historyFrom, signal }) => {
      if (!encId || signal) return executePanelRequest({ encId, historyFrom, signal });
      const key = `${String(encId)}\0${historyFrom === undefined ? '' : String(historyFrom)}`;
      const existing = inFlightPanels.get(key);
      if (existing) return existing;
      const task = executePanelRequest({ encId, historyFrom }).finally(() => {
        if (inFlightPanels.get(key) === task) inFlightPanels.delete(key);
      });
      inFlightPanels.set(key, task);
      return task;
    };

    return { handleRequest };
  };

  const createRequestHandler = ({ readPanel, listDocuments, withTimeout }) => {
    const activeByTab = new Map();
    const runCancellablePanel = (encId, sender) => {
      const tabId = sender?.tab?.id;
      if (tabId == null || typeof AbortController !== 'function') return readPanel({ encId });
      const episode = String(encId);
      const prev = activeByTab.get(tabId);
      if (prev && prev.encId === episode) return prev.promise;
      if (prev) prev.controller.abort();
      const controller = new AbortController();
      const entry = { encId: episode, controller, promise: null };
      entry.promise = Promise.resolve()
        .then(() => readPanel({ encId, signal: controller.signal }))
        .finally(() => { if (activeByTab.get(tabId) === entry) activeByTab.delete(tabId); });
      activeByTab.set(tabId, entry);
      return entry.promise;
    };

    const readDocuments = async (encId, sender) => {
      try {
        const result = await withTimeout(
          listDocuments({ encId, sender }),
          8000,
          'Tiempo de espera agotado consultando documentos.'
        );
        return result.ok
          ? { documents: result.documents }
          : { documentError: result.error || 'No se pudieron leer los documentos.' };
      } catch (error) {
        return { documentError: String(error?.message || error) };
      }
    };

    return async ({ encId, historyFrom, section, sender }) => {
      if (historyFrom !== undefined) return readPanel({ encId, historyFrom });
      if (section === 'documents') return readDocuments(encId, sender);
      if (section === 'clinical') {
        return { ...await runCancellablePanel(encId, sender), documentsDeferred: true };
      }

      const [panel, documents] = await Promise.all([
        runCancellablePanel(encId, sender),
        readDocuments(encId, sender),
      ]);
      return { ...panel, ...documents };
    };
  };

  root.HhrClinicalPanelRuntime = { create, createRequestHandler };
})(typeof globalThis !== 'undefined' ? globalThis : self);
