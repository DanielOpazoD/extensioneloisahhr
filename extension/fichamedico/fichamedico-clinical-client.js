/**
 * Read-only Ficha Médico client for the MV3 service worker.
 *
 * Owns session validation, same-origin URL construction and authenticated JSON/PDF reads. Domain
 * orchestration and clinical writes remain in background.js and their dedicated runtimes.
 */
(function (root) {
  'use strict';

  const FORM_CODIGO_KEEP = new Set(['INSTRUMENTO', 'VITAL_SIGNS']);
  const SCALE_FORM_RE = /braden|downton/i;
  const NURSING_WORKLISTS = ['noveltyNurseList', 'uneventfulNurseList', 'incomeNurseList'];
  const DEFAULT_RETRY_DELAY_MS = 350;
  const DEFAULT_MAX_CONCURRENT = 6;
  const readErrors = root.HhrClinicalReadErrors;
  const errorMessage = error => readErrors.errorMessage(error);

  const cloneResultData = (data, responseType) => {
    if (data == null) return data;
    if (responseType === 'arrayBuffer') return typeof data.slice === 'function' ? data.slice(0) : data;
    if (typeof structuredClone === 'function') { try { return structuredClone(data); } catch {} }
    return data;
  };
  const abortErr = signal => signal?.reason || Object.assign(new Error('Aborted'), { name: 'AbortError' });
  const createConcurrencyGate = limit => {
    const cap = Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_MAX_CONCURRENT;
    let active = 0; const queue = [];
    return async (task, options = null) => {
      const signal = options?.signal;
      if (signal?.aborted) throw abortErr(signal);
      if (active >= cap) {
        await new Promise((resolve, reject) => {
          const run = () => { signal?.removeEventListener?.('abort', onAbort); resolve(); };
          const onAbort = () => { const i = queue.indexOf(run); if (i >= 0) queue.splice(i, 1); reject(abortErr(signal)); };
          signal?.addEventListener?.('abort', onAbort, { once: true });
          if (options?.priority === 'interactive') queue.unshift(run); else queue.push(run);
        });
      }
      if (signal?.aborted) throw abortErr(signal);
      active += 1;
      try { return await task(); } finally { active -= 1; const next = queue.shift(); if (next) next(); }
    };
  };

  const assertFunction = (value, name) => {
    if (typeof value !== 'function') throw new Error(`Falta la dependencia ${name}.`);
    return value;
  };

  const clinicalReadError = readErrors.create;

  const create = dependencies => {
    const deps = dependencies || {};
    const { clinicalSource, readerPilot } = deps;
    const resolveFetchInfo = assertFunction(deps.resolveFetchInfo, 'resolveFetchInfo');
    const fetchWithTimeout = assertFunction(deps.fetchWithTimeout, 'fetchWithTimeout');
    const defaultTimeoutMs = Number(deps.defaultTimeoutMs);
    if (!Number.isFinite(defaultTimeoutMs) || defaultTimeoutMs <= 0) {
      throw new Error('El timeout defaultTimeoutMs no es válido.');
    }
    const retryDelayMs = Number.isFinite(deps.retryDelayMs) && deps.retryDelayMs >= 0
      ? deps.retryDelayMs
      : DEFAULT_RETRY_DELAY_MS;
    const runScheduled = createConcurrencyGate(deps.maxConcurrent);
    const inFlightGets = new Map();

    const resolveSession = async ({ info, sender, required = [], invalidMessage, maxAgeMs, forceFresh } = {}) => {
      const fetchArg = (maxAgeMs || forceFresh) ? { sender, maxAgeMs, forceFresh } : sender;
      const result = info ? { info } : await resolveFetchInfo(fetchArg);
      if (result && result.error) return { error: result.error };
      const session = result && result.info;
      const missingBase = !session || !session.token || !session.apiOrigin;
      const missingRequired = required.some(field => !String(session && session[field] || '').trim());
      if (missingBase || missingRequired) {
        return { error: invalidMessage || 'Sin token de Ficha Médico. Recarga la lista de pacientes e inicia sesión.' };
      }
      return { info: session };
    };

    const buildUrl = ({ info, path, query }) => {
      if (!info || !info.apiOrigin) throw clinicalReadError('session', 'La sesión no informó el origen de Ficha Médico.');
      let base;
      try { base = new URL(String(info.apiOrigin)); }
      catch (cause) { throw clinicalReadError('session', 'El origen de Ficha Médico no es válido.', { cause }); }
      if (!/^https?:$/.test(base.protocol)) throw clinicalReadError('session', 'El origen de Ficha Médico no es válido.');
      const relativePath = String(path || '');
      if (!relativePath.startsWith('/') || relativePath.startsWith('//')) {
        throw clinicalReadError('url', 'La ruta clínica debe ser relativa al origen autorizado.');
      }
      let url;
      try { url = new URL(relativePath, base.origin); }
      catch (cause) { throw clinicalReadError('url', 'No se pudo construir la ruta clínica.', { cause }); }
      if (url.origin !== base.origin) throw clinicalReadError('url', 'La ruta clínica cambió el origen autorizado.');
      const params = query instanceof URLSearchParams
        ? query
        : new URLSearchParams(Object.entries(query || {}).filter(([, value]) => value != null));
      for (const [key, value] of params.entries()) url.searchParams.set(key, value);
      return url.toString();
    };
    const readBodyTimed = (response, responseType, remainingMs, timeoutMessage) => {
      if (root.HhrExtensionRuntime?.readBodyTimed) return root.HhrExtensionRuntime.readBodyTimed(response, responseType, remainingMs, timeoutMessage);
      if (remainingMs <= 0) return Promise.reject(Object.assign(new Error(timeoutMessage), { code: 'source_timeout' }));
      const reading = responseType === 'arrayBuffer' ? response.arrayBuffer() : response.json();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Object.assign(new Error(timeoutMessage), { code: 'source_timeout' })), remainingMs);
        Promise.resolve(reading).then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
      });
    };
    const delayFor = (res = null) => (readErrors.retryDelayFor ? readErrors.retryDelayFor(retryDelayMs, res) : retryDelayMs);
    const executeRequest = async ({ url, fetchOptions, responseType, timeoutMs, timeoutMessage, priority, signal }) => {
      const gateOpts = (priority || signal) ? { priority, signal } : null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (signal?.aborted) throw clinicalReadError('network', errorMessage(abortErr(signal)), { cause: abortErr(signal) });
        const step = await runScheduled(async () => {
          const startedAt = Date.now();
          let response;
          try { response = await fetchWithTimeout(url, fetchOptions, timeoutMs, timeoutMessage); }
          catch (cause) { return { kind: 'net', cause }; }
          if (!response || !response.ok) return { kind: 'http', status: Number(response && response.status) || 0, response };
          if (responseType !== 'arrayBuffer' && Number(response.status) === 204) return { kind: 'ok', data: null, status: 204 };
          try {
            const data = await readBodyTimed(response, responseType, timeoutMs - (Date.now() - startedAt), timeoutMessage);
            return { kind: 'ok', data, status: Number(response.status) || 200 };
          } catch (cause) { return { kind: cause?.code === 'source_timeout' ? 'net' : 'body', cause }; }
        }, gateOpts);
        if (step.kind === 'ok') return { data: step.data, status: step.status };
        if (step.kind === 'net') {
          if (attempt === 0 && !signal?.aborted && readErrors.isTransientNetworkError(step.cause)) {
            await readErrors.waitAbortable(delayFor(), signal); continue;
          }
          throw clinicalReadError('network', errorMessage(step.cause), { cause: step.cause });
        }
        if (step.kind === 'http') {
          if (attempt === 0 && !signal?.aborted && readErrors.isTransientHttpStatus(step.status)) {
            await readErrors.waitAbortable(delayFor(step.response), signal); continue;
          }
          throw clinicalReadError('http', 'HTTP ' + step.status, { status: step.status });
        }
        throw clinicalReadError(responseType === 'arrayBuffer' ? 'invalid-buffer' : 'invalid-json', errorMessage(step.cause), { cause: step.cause });
      }
      throw clinicalReadError('network', timeoutMessage);
    };
    const waitShared = (key, entry, responseType, signal) => new Promise((resolve, reject) => {
      entry.waiters += 1; entry.remaining += 1; entry.active += 1;
      let done = false;
      const cleanup = () => { signal?.removeEventListener?.('abort', onAbort); };
      const onAbort = () => {
        if (done) return;
        done = true; cleanup();
        entry.active -= 1; entry.remaining -= 1;
        if (entry.active === 0 && entry.controller) {
          if (inFlightGets.get(key) === entry) inFlightGets.delete(key);
          try { entry.controller.abort(signal.reason); } catch {}
        }
        reject(abortErr(signal));
      };
      signal?.addEventListener?.('abort', onAbort, { once: true });
      entry.promise.then(outcome => {
        if (done) return;
        done = true; cleanup();
        entry.active -= 1; entry.remaining -= 1;
        const data = entry.waiters === 1 || entry.remaining === 0 ? outcome.data : cloneResultData(outcome.data, responseType);
        resolve({ data, status: outcome.status });
      }, err => {
        if (done) return;
        done = true; cleanup();
        entry.active -= 1; entry.remaining -= 1;
        reject(err);
      });
    });
    const request = async ({
      info, path, query, responseType, cache, dedupe = true, priority, signal,
      timeoutMs = defaultTimeoutMs, timeoutMessage = 'Tiempo de espera agotado consultando Ficha Médico.',
    }) => {
      if (signal?.aborted) throw abortErr(signal);
      const session = await resolveSession({ info });
      if (session.error) throw clinicalReadError('session', session.error);
      const url = buildUrl({ info: session.info, path, query });
      const baseOptions = {
        headers: { Authorization: session.info.token, Accept: responseType === 'arrayBuffer' ? 'application/pdf' : 'application/json' },
        credentials: 'omit', ...(cache ? { cache } : {}),
      };
      if (dedupe === false) {
        const fetchOptions = signal ? { ...baseOptions, signal } : baseOptions;
        return executeRequest({ url, fetchOptions, responseType, timeoutMs, timeoutMessage, priority, signal });
      }
      const key = `${responseType}\0${session.info.token}\0${url}`;
      let entry = inFlightGets.get(key);
      if (entry?.controller?.signal?.aborted) entry = null;
      if (!entry) {
        const controller = signal && typeof AbortController === 'function' ? new AbortController() : null;
        const fetchOptions = controller ? { ...baseOptions, signal: controller.signal } : baseOptions;
        entry = { waiters: 0, remaining: 0, active: 0, controller, promise: null };
        const reqOpts = { url, fetchOptions, responseType, timeoutMs, timeoutMessage, priority, ...(controller ? { signal: controller.signal } : {}) };
        entry.promise = executeRequest(reqOpts).finally(() => { if (inFlightGets.get(key) === entry) inFlightGets.delete(key); });
        entry.promise.catch(() => {});
        inFlightGets.set(key, entry);
      }
      return waitShared(key, entry, responseType, signal);
    };

    const readJson = options => request({ ...options, responseType: 'json' });
    const readBuffer = options => request({ ...options, responseType: 'arrayBuffer' });

    const fetchDeviceReportBuffer = async ({ encId, fecha, info }) => {
      if (!encId || !fecha) return { error: 'Faltan enc_id o fecha para el reporte de dispositivos.' };
      const session = await resolveSession({
        info, required: ['facId'],
        invalidMessage: 'Sin token de Ficha Médico. Recarga la lista de pacientes e inicia sesión.',
      });
      if (session.error) return session;
      try {
        const result = await readBuffer({
          info: session.info, path: '/api/report/Resumen_diario_paciente.pdf',
          query: { enc_id: encId, fac_id: session.info.facId, fecha },
        });
        return { buffer: result.data };
      } catch (error) {
        if (error.kind === 'http') return { error: 'El servidor de Ficha Médico respondió HTTP ' + error.status + '.' };
        return { error: 'Falló la descarga del PDF de dispositivos: ' + errorMessage(error) };
      }
    };
    const { fetchDeviceEvidence } = root.HhrFichaMedicoDeviceEvidenceRuntime.create({
      resolveSession, readJson, fetchDeviceReportBuffer,
      clinicalSource: readerPilot?.source ?? clinicalSource,
      clinicalDayAt: root.HhrClinicalDayRuntime.clinicalDayAt,
    });

    const fetchHistoryScales = async ({ encId, censusDate, lookbackDays, info }) => {
      if (!encId) return { error: 'Falta enc_id para el historial de escalas.' };
      const session = await resolveSession({ info });
      if (session.error) return session;
      const requestedLookback = Number(lookbackDays);
      const boundedLookback = Number.isSafeInteger(requestedLookback) && requestedLookback > 0
        ? requestedLookback
        : root.HhrClinicalDayRuntime.historyLookbackDays(censusDate);
      const withCoverage = root.HhrClinicalHistoryCoverage.responseAttacher(boundedLookback);
      try {
        const result = await readJson({
          info: session.info,
          path:
            `/api/encounter/${encodeURIComponent(encId)}/` +
            `getPatientEncounterHistoryReportServer/false/0/0/-${boundedLookback}`,
        });
        if (result.status === 204) return withCoverage({ ok: true, events: [], nursingActivity: [], vitalEvents: [] });
        if (clinicalSource) {
          const checked = clinicalSource.history(result, encId, root.HhrFichaMedicoHistoryReadModel.project);
          if (checked.error || checked.partialVitals) return checked;
          // Positive evidence only. Never advance a full checkpoint or reconcile
          // absences after excluding text, even during a long revalidation.
          if (checked.incrementalOnly) return { ok: true, ...checked,
            ...(boundedLookback < 3 && { effectiveLookbackDays: boundedLookback }) };
          return withCoverage({ ok: true, ...checked });
        }
        if (!Array.isArray(result.data)) throw clinicalReadError('invalid-json', 'Historial clínico no verificable.');
        const projection = root.HhrFichaMedicoHistoryReadModel.project(result.data);
        if (readerPilot?.history(result, encId, projection) === 'conflict')
          return { error: 'El historial corresponde a otro episodio.', errorCode: 'invalid_response' };
        return withCoverage({ ok: true, ...projection });
      } catch (error) {
        if (clinicalSource) return { error: 'No se pudo verificar el historial.', errorCode: readErrors.classify(error) };
        if (error.kind === 'http') return { error: 'El servidor de Ficha Médico respondió HTTP ' + error.status + '.' };
        return { error: 'Falló la descarga del historial de escalas: ' + errorMessage(error) };
      }
    };
    const fetchPrescriptionEvents = async (encId, knownInfo) => {
      if (!/^\d+$/.test(String(encId || ''))) return { error: 'El episodio clínico no es válido.' };
      const session = await resolveSession({ info: knownInfo });
      if (session.error) return session;
      try {
        const result = await readJson({
          info: session.info,
          path: `/api/encounter/${encodeURIComponent(encId)}/getPatientEncounterHistoryReportServer/false/0/0/-120`,
        });
        return { events: result.status === 204 ? [] : result.data };
      } catch (error) {
        if (error.kind === 'http' && error.status === 204) return { events: [] };
        if (error.kind === 'http') return { error: 'Eloísa respondió HTTP ' + error.status + ' al buscar recetas.' };
        return { error: 'No se pudieron leer las fechas de recetas: ' + errorMessage(error) };
      }
    };
    const fetchCurrentMedicationEntries = async (encId, knownInfo) => {
      if (!/^\d+$/.test(String(encId || ''))) return { error: 'El episodio clínico no es válido.' };
      const session = await resolveSession({
        info: knownInfo, required: ['practitionerId'],
        invalidMessage: 'La sesión no contiene los datos necesarios para consultar los fármacos activos.',
      });
      if (session.error) return session;
      const eventTypeId = /enfermer/i.test(String(session.info.role || '')) ? '2' : '1';
      try {
        const result = await readJson({
          info: session.info,
          path:
            '/api/encounter/entrySummary/medicationRequestEntry/' +
            `${encodeURIComponent(encId)}/${eventTypeId}/${encodeURIComponent(session.info.practitionerId)}`,
          cache: 'no-store',
        });
        const entries = Array.isArray(result.data)
          ? result.data
          : Array.isArray(result.data && result.data.data)
            ? result.data.data
            : [];
        return { entries };
      } catch (error) {
        if (error.kind === 'http' && error.status === 204) return { entries: [] };
        if (error.kind === 'http') return { error: 'Eloísa respondió HTTP ' + error.status + ' al consultar los fármacos activos.' };
        return { error: 'No se pudieron consultar los fármacos activos: ' + errorMessage(error) };
      }
    };

    const mergeForms = (rows, source) => {
      const byIdentity = new Map();
      rows.forEach(form => {
        if (!form) return;
        // An encounter event can own multiple distinct forms. Only a form identity can supersede one.
        const key = String(form.guid || form.id || (!source && form.encounterEventId) || JSON.stringify(form));
        if (source && byIdentity.has(key) && JSON.stringify(byIdentity.get(key)) !== JSON.stringify(form))
          throw clinicalReadError('invalid-json', 'Formularios incompatibles.');
        byIdentity.set(key, form);
      });
      return [...byIdentity.values()];
    };

    const fetchEvaluationForms = async (encId, knownInfo, source = null, compare = null) => {
      if (!/^\d+$/.test(String(encId || ''))) {
        return { error: 'El episodio clínico no es válido.', errorCode: 'invalid_request' };
      }
      const session = await resolveSession({
        info: knownInfo,
        required: ['practitionerId'],
        invalidMessage: 'La sesión no contiene los datos necesarios para consultar BRADEN.',
      });
      if (session.error) return { ...session, errorCode: 'session_required' };
      try {
        const eventTypes = /enfermer/i.test(String(session.info.role || '')) ? ['2'] : ['2', '1'];
        const results = await Promise.all(
          eventTypes.map(async eventType => {
            try {
              const result = await readJson({
                info: session.info,
                path:
                  '/api/encounter/entrySummary/encounterFormEntry/' +
                  `${encodeURIComponent(encId)}/${eventType}/0/${encodeURIComponent(session.info.practitionerId)}`,
                cache: 'no-store',
              });
              if (result.status !== 204 && (source ? !source.forms(result, encId) : !Array.isArray(result.data)))
                throw clinicalReadError('invalid-json', 'Formularios clínicos no verificables.');
              return { forms: result.data || [], status: result.status };
            } catch (error) {
              if (error.kind === 'http') return { error: 'HTTP ' + error.status, errorCode: root.HhrClinicalReadErrors.classify(error) };
              throw error;
            }
          })
        );
        const failures = results.filter(result => result.error);
        if (failures.length) {
          return {
            error: 'Eloísa no permitió verificar todas las fuentes de instrumentos (' + failures.map(r => r.error).join(', ') + ').',
            errorCode: failures[0].errorCode,
          };
        }
        const rows = results.flatMap(result => result.forms);
        const forms = mergeForms(rows, source);
        if (compare?.forms(results, encId, forms, rows, mergeForms) === 'conflict')
          throw clinicalReadError('invalid-json', 'Formularios de otro episodio.');
        return { forms };
      } catch (error) {
        if (source) return { error: 'No se pudieron verificar los instrumentos.', errorCode: readErrors.classify(error) };
        return { error: 'No se pudieron leer los instrumentos: ' + errorMessage(error), errorCode: root.HhrClinicalReadErrors.classify(error) };
      }
    };

    const fetchScalesReportWithInfo = async (encId, info) => {
      if (!encId) return { error: 'Falta enc_id para las escalas de evaluación.', errorCode: 'invalid_request' };
      // Keep the nursing and medical sources aligned with Centro HHR Scores.
      const result = await fetchEvaluationForms(encId, info, clinicalSource, readerPilot);
      if (result.error) return result;
      return {
        ok: true,
        forms: result.forms.filter(form =>
          FORM_CODIGO_KEEP.has(String(form && form.formCodigo || '').toUpperCase())
        ),
      };
    };

    const fetchScaleHistoryEvents = async (encId, knownInfo, lookbackDays = 30) => {
      if (!/^\d+$/.test(String(encId || ''))) {
        return { error: 'El episodio clínico no es válido.' };
      }
      const session = await resolveSession({ info: knownInfo });
      if (session.error) return session;
      const boundedLookback = Number.isSafeInteger(lookbackDays) && lookbackDays > 0 ? lookbackDays : 30;
      try {
        const result = await readJson({
          info: session.info,
          path:
            `/api/encounter/${encodeURIComponent(encId)}/` +
            `getPatientEncounterHistoryReportServer/false/0/0/-${boundedLookback}`,
        });
        if (result.status !== 204 && !Array.isArray(result.data)) throw clinicalReadError('invalid-json', 'Historial clínico no verificable.');
        const events = (result.data || []).flatMap(event => {
          const rows = (Array.isArray(event && event.evaluationInstrumentsResume)
            ? event.evaluationInstrumentsResume
            : []
          ).filter(row => row && SCALE_FORM_RE.test(String(row.FORM_NAME || '')));
          if (!rows.length) return [];
          return [
            {
              publishDatetime: event.publishDatetime || '',
              encounterEventId: event.encounterEventId || event.id || 0,
              evaluationInstrumentsResume: rows.map(row => ({
                FORM_NAME: row.FORM_NAME,
                LABEL: row.LABEL,
                VALUE: row.VALUE,
                VALUE_NAME: row.VALUE_NAME,
                ARCHIVED: row.ARCHIVED,
                MCAM_ID: row.MCAM_ID,
                PUBLISH_DATE_HCP_NAME: row.PUBLISH_DATE_HCP_NAME,
                HCP_NAME: row.HCP_NAME,
              })),
            },
          ];
        });
        return { events };
      } catch (error) {
        if (error.kind === 'http' && error.status === 204) return { events: [] };
        if (error.kind === 'http') return { error: 'Eloísa respondió HTTP ' + error.status + ' al buscar instrumentos.' };
        return { error: 'No se pudo leer el historial de instrumentos: ' + errorMessage(error) };
      }
    };

    const fetchNutritionOrderEntry = async (encId, knownInfo) => {
      if (!/^\d+$/.test(String(encId || ''))) {
        return { error: 'El episodio clínico no es válido.' };
      }
      const session = await resolveSession({
        info: knownInfo,
        required: ['practitionerId'],
        invalidMessage: 'La sesión no informó el profesional lector.',
      });
      if (session.error) return session;
      try {
        const result = await readJson({
          info: session.info,
          path:
            '/api/encounter/entrySummary/nutritionOrderEntry/' +
            `${encodeURIComponent(encId)}/${encodeURIComponent(session.info.practitionerId)}`,
          cache: 'no-store',
        });
        return { entry: result.data };
      } catch (error) {
        if (error.kind === 'http' && error.status === 204) return { entry: null };
        if (error.kind === 'http') return { error: 'Eloísa respondió HTTP ' + error.status + ' al consultar el régimen.' };
        return { error: 'No se pudo consultar el régimen: ' + errorMessage(error) };
      }
    };

    const fetchTreatmentValidation = async (encId, knownInfo, options = null) => {
      if (!/^\d+$/.test(String(encId || ''))) {
        return { error: 'El episodio clínico no es válido.' };
      }
      if (knownInfo && (!knownInfo.token || !knownInfo.apiOrigin)) return { validation: null };
      const session = await resolveSession({ info: knownInfo });
      if (session.error) return session;
      try {
        const result = await readJson({
          info: session.info, path: `/api/encounter/validateTreatment/${encodeURIComponent(encId)}`,
          ...(Number.isFinite(options?.timeoutMs) ? { timeoutMs: options.timeoutMs } : {}),
          ...(options?.priority ? { priority: options.priority } : {}),
          ...(options?.signal ? { signal: options.signal } : {}),
        });
        return { validation: result.data };
      } catch (error) {
        if (error.kind === 'http' && (error.status === 204 || error.status === 404)) return { validation: null };
        if (error.kind === 'http') return { error: 'Eloísa respondió HTTP ' + error.status + ' al buscar la validación.' };
        return { error: 'No se pudo leer la última validación: ' + errorMessage(error) };
      }
    };

    const fetchPatientHeader = async (encId, info) => {
      const encoded = encodeURIComponent(encId);
      const result = await readJson({
        info,
        path: `/api/encounter/patientHeaderData/${encoded}/false`,
      });
      if (result.status === 204 || !result.data) {
        // Discharged encounters return HTTP 204 on /false and HTTP 200 on /true.
        const discharged = await readJson({
          info,
          path: `/api/encounter/patientHeaderData/${encoded}/true`,
        });
        return discharged.data;
      }
      return result.data;
    };

    const fetchNursingWorklistRows = async info => {
      const session = await resolveSession({
        info,
        required: ['facId'],
        invalidMessage: 'La sesión no informó el origen clínico activo.',
      });
      if (session.error) return session;
      const results = await Promise.all(
        NURSING_WORKLISTS.map(async list => {
          try {
            const result = await readJson({
              info: session.info,
              path: `/api/encounter/${list}/${encodeURIComponent(session.info.facId)}`,
              cache: 'no-store',
            });
            return { list, rows: Array.isArray(result.data) ? result.data : [] };
          } catch (error) {
            return {
              list, errorCode: readErrors.classify(error),
              error: error.kind === 'http' ? 'HTTP ' + error.status : errorMessage(error),
            };
          }
        })
      );
      const failures = results.filter(result => result.error);
      if (failures.length) {
        return {
          errorCode: failures[0].errorCode,
          error:
            'Eloísa no permitió verificar las tres listas de hospitalizados: ' +
            failures.map(result => result.list + ' (' + result.error + ')').join(', ') +
            '.',
        };
      }
      const byEncounter = new Map();
      results.forEach(result =>
        result.rows.forEach(item => {
          if (item && item.id != null) byEncounter.set(String(item.id), item);
        })
      );
      return { rows: [...byEncounter.values()] };
    };

    const fetchActiveEncounterRows = async info => {
      const session = await resolveSession({
        info,
        invalidMessage: 'La sesión no informó el origen clínico activo.',
      });
      if (session.error) return session;
      if (session.info.listSource === 'nursing' || !session.info.listUrl) {
        return fetchNursingWorklistRows(session.info);
      }
      try {
        const listUrl = new URL(session.info.listUrl);
        const apiOrigin = new URL(session.info.apiOrigin);
        if (listUrl.origin !== apiOrigin.origin) {
          return { error: 'No se pudo leer la lista activa: el origen no es válido.' };
        }
        listUrl.searchParams.set('filterType', '3');
        const result = await readJson({
          info: session.info,
          path: listUrl.pathname,
          query: listUrl.searchParams,
          cache: 'no-store',
        });
        return { rows: Array.isArray(result.data) ? result.data : [] };
      } catch (error) {
        if (error.kind === 'http') return { error: 'Eloísa respondió HTTP ' + error.status + ' al listar hospitalizados.' };
        return { error: 'No se pudo leer la lista activa: ' + errorMessage(error) };
      }
    };

    return Object.freeze({
      nursingWorklists: Object.freeze([...NURSING_WORKLISTS]),
      resolveSession,
      buildUrl,
      runScheduled,
      readJson,
      readBuffer,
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
    });
  };

  const api = Object.freeze({ create });
  root.HhrFichaMedicoClinicalClient = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
