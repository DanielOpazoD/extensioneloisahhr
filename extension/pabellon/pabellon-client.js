/**
 * pabellon-client.js (UMD: MV3 service worker + Vitest)
 *
 * Read-only client for Gestion Quirurgica operative protocols:
 * - Lists current-episode + full historical surgeries for the verified active patient (RUN + patientId).
 * - Fetches and parses official Protocolo_Operatorio.pdf only for verified opre_ids of that patient.
 */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  root.HhrPabellonClient = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const BACKEND_ORIGIN = 'https://gestionquirurgicaback.eloisa.cl';
  const HISTORY_SINCE = '2015-01-01';
  const DAY_MS = 86_400_000;
  const ACTIVE_CACHE_TTL_MS = 60_000;
  const VERIFIED_OPRE_TTL_MS = 900_000;
  const MAX_VERIFIED_ENTRIES = 60;
  const MAX_ACTIVE_ENTRIES = 24;
  const MAX_PDF_BYTES = 15 * 1024 * 1024;
  const REQUEST_TIMEOUT_MS = 20_000;
  const LIST_DEADLINE_MS = 35_000;
  const EASTER_ISO_DATE = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  // DST-safe Pacific/Easter calendar-day arithmetic (avoids repeating or skipping days across DST).
  const calendarDayIso = nowMs => {
    const fn = root.HhrClinicalDayRuntime?.calendarDayAt;
    return typeof fn === 'function' ? fn(new Date(nowMs)) : EASTER_ISO_DATE.format(new Date(nowMs));
  };

  const isoDayOffset = (nowMs, deltaDays = 0) => {
    const todayIso = calendarDayIso(nowMs);
    if (!deltaDays) return todayIso;
    return new Date(Date.parse(`${todayIso}T00:00:00Z`) + deltaDays * DAY_MS).toISOString().slice(0, 10);
  };

  const bytesToBase64 = bytes => {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };

  const pabellonHeaders = session => ({
    bearer: session.token,
    'x-fac-id': String(session.facilityId),
    'x-user-id': String(session.practitionerId || session.userId || ''),
  });

  const create = ({
    pabellonAuth,
    authorizeEpisode,
    getClinicalReportContext,
    fetchImpl = fetch,
    parser = root.HhrPabellonProtocolParser,
    onDegradation = () => undefined,
    now = Date.now,
  }) => {
    const activeCache = new Map();
    const inFlightActive = new Map();
    const verifiedSurgeries = new Map();
    let sessionEpoch = 0;

    const cacheKey = (tabId, encId, run) => `${tabId}:${encId}:${run}`;
    const sessionScopeOf = session =>
      String(session.professionalKey || `${session.facilityId}:${String(session.token || '').slice(-16)}`);

    const pruneMap = (map, maxSize) => {
      const currentMs = now();
      for (const [key, value] of map.entries()) {
        if (!value || value.expiresAt <= currentMs) map.delete(key);
      }
      while (map.size >= maxSize) {
        const oldest = map.keys().next().value;
        if (oldest === undefined) break;
        map.delete(oldest);
      }
    };

    const resetSessionState = () => {
      sessionEpoch += 1;
      activeCache.clear();
      inFlightActive.clear();
      verifiedSurgeries.clear();
    };

    const readEndpointTimed = async (url, headers, mode, timeoutMs = REQUEST_TIMEOUT_MS) => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const bounded = Math.max(1000, Math.min(REQUEST_TIMEOUT_MS, timeoutMs));
      const timer = controller ? setTimeout(() => controller.abort(), bounded) : null;
      try {
        const response = await fetchImpl(url, {
          method: 'GET',
          headers: { ...headers, Accept: mode === 'pdf' ? 'application/pdf' : 'application/json' },
          credentials: 'omit',
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (response.status === 401 || response.status === 403) {
          const err = new Error('SESSION_EXPIRED');
          err.authExpired = true;
          throw err;
        }
        if (mode === 'pdf') {
          if (!response.ok) return { status: response.status, ok: false, buffer: null };
          const buffer = await response.arrayBuffer();
          return { status: response.status, ok: true, buffer };
        }
        if (response.status === 204) return { status: 204, rows: [] };
        if (!response.ok) {
          const err = new Error(`HTTP ${response.status}`);
          err.status = response.status;
          throw err;
        }
        let data;
        try {
          data = await response.json();
        } catch (error) {
          if (error instanceof SyntaxError) {
            try { onDegradation('pabellon_payload_drift'); } catch { /* ignore */ }
          }
          throw error;
        }
        if (!Array.isArray(data)) {
          try { onDegradation('pabellon_payload_drift'); } catch { /* ignore */ }
          const err = new Error('INVALID_PAYLOAD');
          err.status = response.status;
          err.invalidPayload = true;
          throw err;
        }
        return { status: response.status, rows: data };
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    const readJsonEndpointWithStatus = (path, session, timeoutMs) =>
      readEndpointTimed(`${BACKEND_ORIGIN}${path}`, pabellonHeaders(session), 'json', timeoutMs);

    const tryDischargeQuery = async (path, session, trace, deadlineMs) => {
      const remaining = deadlineMs - now();
      if (remaining <= 0) {
        const err = new Error('DEADLINE_EXCEEDED');
        err.transient = true;
        throw err;
      }
      try {
        const { status, rows } = await readJsonEndpointWithStatus(path, session, remaining);
        trace.push(status);
        return { status, rows };
      } catch (error) {
        if (error?.authExpired) throw error;
        // Only HTTP 400 is a known Rayen wide-range rejection; transport, timeout, 429 and 5xx fail fast.
        if (error?.status === 400) {
          trace.push(400);
          return { status: 400, rows: [] };
        }
        trace.push(error?.status || 'err');
        throw error;
      }
    };

    const readDischargeHistory = async (facId, runQuery, admissionDateIso, session) => {
      // Exact parameter order from gestionquirurgica.eloisa.cl: ?desde=...&hasta=...&busqueda=...
      // Try full history first; narrow only on Rayen 204/400 range quirks and fail fast on outages.
      const todayIso = isoDayOffset(now(), 0);
      const yesterdayIso = isoDayOffset(now(), -1);
      const twoDaysAgoIso = isoDayOffset(now(), -2);
      const yearAgoIso = isoDayOffset(now(), -365);
      const monthAgoIso = isoDayOffset(now(), -30);
      const deadlineMs = now() + LIST_DEADLINE_MS;
      const trace = [];
      const endpoint = `/api/InterventionDischarge/Facilty/${facId}`;

      let historicalConfirmed = false;
      let singleDayConfirmed = false;
      const trackHistorical = res => {
        if (res && (res.status === 200 || res.status === 204)) historicalConfirmed = true;
        return res;
      };
      const trackSingleDay = res => {
        if (res && (res.status === 200 || res.status === 204)) singleDayConfirmed = true;
        return res;
      };

      const full = trackHistorical(await tryDischargeQuery(
        `${endpoint}?desde=${HISTORY_SINCE}&hasta=${todayIso}&busqueda=${runQuery}`,
        session,
        trace,
        deadlineMs
      ));
      if (full.rows.length) return { rows: full.rows, tier: 'full', partial: false, trace };

      // When Rayen answers HTTP 200 [], the full date range succeeded; skip narrower date retries.
      const rangeAcceptedEmpty = full.status === 200;
      if (!rangeAcceptedEmpty) {
        const yearly = trackHistorical(await tryDischargeQuery(
          `${endpoint}?desde=${yearAgoIso}&hasta=${todayIso}&busqueda=${runQuery}`,
          session,
          trace,
          deadlineMs
        ));
        if (yearly.rows.length) return { rows: yearly.rows, tier: '365d', partial: false, trace };

        if (yearly.status !== 200) {
          const recentDesde = admissionDateIso && admissionDateIso < monthAgoIso && admissionDateIso >= yearAgoIso
            ? admissionDateIso
            : monthAgoIso;
          const recent = trackHistorical(await tryDischargeQuery(
            `${endpoint}?desde=${recentDesde}&hasta=${todayIso}&busqueda=${runQuery}`,
            session,
            trace,
            deadlineMs
          ));
          if (recent.rows.length) return { rows: recent.rows, tier: 'recent', partial: false, trace };

          // Last-resort single-day queries without &hasta= (exact format used by Lista de Intervenciones).
          const singleDays = [...new Set([admissionDateIso, todayIso, yesterdayIso, twoDaysAgoIso].filter(Boolean))];
          if (singleDays.length) {
            const batches = await Promise.all(
              singleDays.map(day => tryDischargeQuery(`${endpoint}?desde=${day}&busqueda=${runQuery}`, session, trace, deadlineMs))
            );
            batches.forEach(trackSingleDay);
            const flat = batches.flatMap(b => b.rows);
            if (flat.length) return { rows: flat, tier: 'single-day', partial: !historicalConfirmed, trace };
          }
        }
      }

      // If RUN is stored with a dash in Pabellon, body without check-digit matches both formats.
      const bodyOnly = runQuery.length >= 7 ? runQuery.slice(0, -1) : '';
      if (bodyOnly && bodyOnly !== runQuery) {
        const bodySince = rangeAcceptedEmpty ? HISTORY_SINCE : yearAgoIso;
        const byBody = trackHistorical(await tryDischargeQuery(
          `${endpoint}?desde=${bodySince}&hasta=${todayIso}&busqueda=${bodyOnly}`,
          session,
          trace,
          deadlineMs
        ));
        if (byBody.rows.length) return { rows: byBody.rows, tier: '365d-body', partial: false, trace };
      }

      if (!historicalConfirmed && !singleDayConfirmed) {
        const err = new Error('DISCHARGE_QUERY_REJECTED');
        err.status = 400;
        throw err;
      }
      return { rows: [], tier: historicalConfirmed ? 'empty' : 'single-day-empty', partial: !historicalConfirmed, trace };
    };

    const readActiveStageList = async (stage, path, session, bypassCache) => {
      const epoch = sessionEpoch;
      const key = `${stage}:${session.facilityId}:${sessionScopeOf(session)}`;
      const hit = activeCache.get(key);
      if (!bypassCache && hit && hit.expiresAt > now()) return { rows: hit.rows, failed: false };
      if (!bypassCache && inFlightActive.has(key)) return inFlightActive.get(key);
      const pending = (async () => {
        try {
          const { rows } = await readJsonEndpointWithStatus(path, session);
          if (epoch === sessionEpoch) {
            pruneMap(activeCache, MAX_ACTIVE_ENTRIES);
            activeCache.set(key, { rows, expiresAt: now() + ACTIVE_CACHE_TTL_MS });
          }
          return { rows, failed: false };
        } catch (error) {
          if (error?.authExpired) throw error;
          return { rows: [], failed: true };
        } finally {
          if (inFlightActive.get(key) === pending) inFlightActive.delete(key);
        }
      })();
      inFlightActive.set(key, pending);
      return pending;
    };

    const resolvePatient = async (encId, sender, { skipAuthorize = false } = {}) => {
      if (!skipAuthorize) {
        const allowed = await authorizeEpisode(sender, encId);
        if (allowed !== true) {
          return { error: 'Este episodio no coincide con la ficha abierta.' };
        }
      }
      const context = await getClinicalReportContext(encId, null, null, sender);
      if (!context || context.error) {
        return { error: context?.error || 'No se pudo identificar al paciente.' };
      }
      if (/^pasaporte$/i.test(String(context.patient?.documentType || '').trim())) {
        return { error: 'Los pacientes identificados con pasaporte no se consultan por RUN en Pabellón.' };
      }
      const patientRun = parser.normalizeRun(context.patient?.run);
      if (!patientRun) {
        return { error: 'El paciente no tiene RUN registrado para consultar Pabellón.' };
      }
      return {
        patientRun,
        patientId: String(context.patientId || ''),
        patientName: String(context.patient?.name || ''),
        admissionDateIso: parser.normalizeDateIso(context.admissionDatetime),
      };
    };

    const listSurgeries = async ({ encId, refresh = false, sender }) => {
      const allowed = await authorizeEpisode(sender, encId);
      if (allowed !== true) {
        return { ok: false, error: 'Este episodio no coincide con la ficha abierta.' };
      }

      const session = await pabellonAuth.resolveSession(sender);
      if (!session) return { ok: true, connected: false, surgeries: [] };

      const patient = await resolvePatient(encId, sender, { skipAuthorize: true });
      if (patient.error) return { ok: false, connected: true, error: patient.error };

      const epoch = sessionEpoch;
      const facId = encodeURIComponent(String(session.facilityId));
      const runQuery = encodeURIComponent(patient.patientRun);
      // Note: Rayen's production route literally spells /Facilty/ (missing second "i").
      const pabellonPath = `/api/InterventionInPabellon/Facilty/${facId}`;
      const recoveryPath = `/api/InterventionInRecovery/Facilty/${facId}`;

      try {
        const [dischargeResult, pabellonRes, recoveryRes] = await Promise.all([
          readDischargeHistory(facId, runQuery, patient.admissionDateIso, session),
          readActiveStageList('pabellon', pabellonPath, session, refresh),
          readActiveStageList('recovery', recoveryPath, session, refresh),
        ]);
        const discharge = dischargeResult.rows;
        const pabellon = pabellonRes.rows;
        const recovery = recoveryRes.rows;
        const hasRecognizableRun = rows => rows.some(
          row => row && typeof row === 'object' && Boolean(parser.normalizeRun(row.patientPreferredIdentifierCode || row.patientRun || row.run))
        );
        if ((discharge.length && !hasRecognizableRun(discharge)) ||
            (pabellon.length && !hasRecognizableRun(pabellon)) ||
            (recovery.length && !hasRecognizableRun(recovery))) {
          try { onDegradation('pabellon_payload_drift'); } catch { /* ignore */ }
          return {
            ok: false,
            connected: true,
            error: 'Gestión Quirúrgica devolvió registros con un formato no reconocido.',
          };
        }
        const surgeries = parser.mergeSurgeries(
          { discharge, recovery, pabellon },
          {
            patientRun: patient.patientRun,
            patientId: patient.patientId,
            currentEncId: encId,
            admissionDateIso: patient.admissionDateIso,
          }
        );
        // Never misreport a failed active-stage or incomplete historical read as empty surgical history.
        if (!surgeries.length && (pabellonRes.failed || recoveryRes.failed || dischargeResult.partial)) {
          return {
            ok: false,
            connected: true,
            error: dischargeResult.partial
              ? 'No se pudo verificar el historial completo en Gestión Quirúrgica.'
              : 'No se pudieron verificar las etapas activas en Gestión Quirúrgica.',
          };
        }
        const tabId = sender?.tab?.id ?? 'none';
        const byOpre = new Map();
        for (const item of surgeries) {
          if (item.opreId) byOpre.set(item.opreId, item);
        }
        if (epoch === sessionEpoch) {
          pruneMap(verifiedSurgeries, MAX_VERIFIED_ENTRIES);
          verifiedSurgeries.set(cacheKey(tabId, encId, patient.patientRun), {
            byOpre,
            scope: sessionScopeOf(session),
            expiresAt: now() + VERIFIED_OPRE_TTL_MS,
          });
        }
        return {
          ok: true,
          connected: true,
          partial: pabellonRes.failed || recoveryRes.failed || dischargeResult.partial === true,
          facilityName: session.facilityName || '',
          surgeries,
          diag: {
            facId: session.facilityId,
            source: session.source || '',
            tier: dischargeResult.tier,
            statuses: dischargeResult.trace,
            raw: discharge.length + pabellon.length + recovery.length,
          },
          fetchedAt: now(),
        };
      } catch (error) {
        if (error?.authExpired) {
          await pabellonAuth.revoke();
          resetSessionState();
          return { ok: true, connected: false, expired: true, surgeries: [] };
        }
        return { ok: false, connected: true, error: 'No se pudieron consultar las cirugías en Gestión Quirúrgica.' };
      }
    };

    const readProtocol = async ({ encId, opreId, sender }) => {
      const cleanOpreId = String(opreId || '').trim();
      if (!/^[1-9]\d{0,15}$/.test(cleanOpreId)) {
        return { ok: false, error: 'El identificador del protocolo operatorio no es válido.' };
      }
      const patient = await resolvePatient(encId, sender);
      if (patient.error) return { ok: false, error: patient.error };

      const session = await pabellonAuth.resolveSession(sender);
      if (!session) {
        return { ok: false, connected: false, error: 'Tu sesión de Pabellón expiró. Vuelve a conectar.' };
      }
      const scope = sessionScopeOf(session);

      const tabId = sender?.tab?.id ?? 'none';
      const vKey = cacheKey(tabId, encId, patient.patientRun);
      let entry = verifiedSurgeries.get(vKey);
      if (!entry || entry.expiresAt <= now() || entry.scope !== scope || !entry.byOpre.has(cleanOpreId)) {
        const refreshed = await listSurgeries({ encId, refresh: true, sender });
        if (!refreshed.ok) return refreshed;
        if (!refreshed.connected) {
          return {
            ok: false,
            connected: false,
            expired: Boolean(refreshed.expired),
            error: 'Conecta Pabellón para consultar el protocolo operatorio.',
          };
        }
        entry = verifiedSurgeries.get(vKey);
      }
      const surgery = entry?.byOpre?.get(cleanOpreId);
      if (!surgery) {
        return { ok: false, error: 'El protocolo solicitado no corresponde al paciente de esta ficha.' };
      }

      const pdfUrl =
        `${BACKEND_ORIGIN}/api/report/Protocolo_Operatorio.pdf?opre_id=${encodeURIComponent(cleanOpreId)}`;
      let pdfRes;
      try {
        pdfRes = await readEndpointTimed(pdfUrl, pabellonHeaders(session), 'pdf');
      } catch (error) {
        if (error?.authExpired) {
          await pabellonAuth.revoke();
          resetSessionState();
          return {
            ok: false,
            connected: false,
            expired: true,
            error: 'Tu sesión de Pabellón expiró. Vuelve a conectar.',
          };
        }
        return { ok: false, error: 'No se pudo descargar el protocolo operatorio.' };
      }
      if (!pdfRes.ok) {
        return { ok: false, error: `Gestión Quirúrgica respondió HTTP ${pdfRes.status} al descargar el protocolo.` };
      }
      const buffer = pdfRes.buffer;
      if (!buffer || !buffer.byteLength || buffer.byteLength > MAX_PDF_BYTES) {
        return { ok: false, error: 'El PDF recibido tiene un tamaño no válido.' };
      }
      const bytes = new Uint8Array(buffer);
      if (!parser.hasPdfSignature(bytes)) {
        return { ok: false, error: 'Gestión Quirúrgica no devolvió un PDF válido.' };
      }
      const parsedResult = await parser.parsePdfBuffer(bytes);
      const parsed = parsedResult.ok ? parsedResult.parsed : null;
      // Fail-closed cross-patient check on the official PDF itself: require verifiable RUN match.
      if (!parsed?.run) {
        try { onDegradation('pabellon_payload_drift'); } catch { /* ignore */ }
        return { ok: false, error: 'No se pudo verificar el RUN del paciente en el protocolo descargado.' };
      }
      if (parsed.run !== patient.patientRun) {
        return { ok: false, error: 'El RUN del protocolo descargado no coincide con el paciente actual.' };
      }
      return {
        ok: true,
        opreId: cleanOpreId,
        surgery,
        parsed,
        summaryText: parser.formatClinicalSummary(surgery, parsed),
        pdfBase64: bytesToBase64(bytes),
      };
    };

    const handleRequest = async (message, sender) => {
      const action = String(message?.action || '');
      if (action === 'list') {
        return listSurgeries({ encId: message.encId, refresh: message.refresh === true, sender });
      }
      if (action === 'read') {
        return readProtocol({ encId: message.encId, opreId: message.opreId, sender });
      }
      if (action === 'begin-login') {
        const allowed = await authorizeEpisode(sender, message.encId);
        if (allowed !== true) {
          return { ok: false, error: 'Este episodio no coincide con la ficha abierta.' };
        }
        try {
          return await pabellonAuth.begin(sender);
        } catch (error) {
          return { ok: false, error: error?.message || 'No se pudo iniciar el acceso a Pabellón.' };
        }
      }
      if (action === 'disconnect') {
        const allowed = await authorizeEpisode(sender, message.encId);
        if (allowed !== true) {
          return { ok: false, error: 'Este episodio no coincide con la ficha abierta.' };
        }
        await pabellonAuth.revoke();
        resetSessionState();
        return { ok: true, connected: false };
      }
      return { ok: false, error: 'La acción de protocolo operatorio no es válida.' };
    };

    const clearCaches = () => {
      resetSessionState();
    };

    return { handleRequest, listSurgeries, readProtocol, clearCaches };
  };

  return Object.freeze({ create });
});
