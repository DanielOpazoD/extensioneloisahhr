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
  const MAX_PDF_BYTES = 15 * 1024 * 1024;
  const REQUEST_TIMEOUT_MS = 20_000;
  const EASTER_ISO_DATE = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const isoDayOffset = (nowMs, deltaDays = 0) => EASTER_ISO_DATE.format(new Date(nowMs + deltaDays * DAY_MS));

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
    now = Date.now,
  }) => {
    const activeCache = new Map();
    const verifiedSurgeries = new Map();

    const cacheKey = (tabId, encId, run) => `${tabId}:${encId}:${run}`;

    const fetchWithAbort = async (url, headers, expectPdf = false) => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
      try {
        return await fetchImpl(url, {
          method: 'GET',
          headers: { ...headers, Accept: expectPdf ? 'application/pdf' : 'application/json' },
          credentials: 'omit',
          ...(controller ? { signal: controller.signal } : {}),
        });
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    const readJsonEndpointWithStatus = async (path, session) => {
      const response = await fetchWithAbort(`${BACKEND_ORIGIN}${path}`, pabellonHeaders(session), false);
      if (response.status === 401 || response.status === 403) {
        const err = new Error('SESSION_EXPIRED');
        err.authExpired = true;
        throw err;
      }
      if (response.status === 204 || response.status === 404) return { status: response.status, rows: [] };
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status}`);
        err.status = response.status;
        throw err;
      }
      const data = await response.json();
      return { status: response.status, rows: Array.isArray(data) ? data : [] };
    };

    const readJsonEndpoint = async (path, session) => (await readJsonEndpointWithStatus(path, session)).rows;

    const tryDischargeQuery = async (path, session, trace) => {
      try {
        const { status, rows } = await readJsonEndpointWithStatus(path, session);
        trace.push(status);
        return rows;
      } catch (error) {
        if (error?.authExpired) throw error;
        trace.push(error?.status || 'err');
        return [];
      }
    };

    const readDischargeHistory = async (facId, runQuery, admissionDateIso, session) => {
      // Exact parameter order from gestionquirurgica.eloisa.cl: ?desde=...&hasta=...&busqueda=...
      // Try full history first; narrow gracefully if Rayen returns 204/400 on wide date ranges or hasta.
      const todayIso = isoDayOffset(now(), 0);
      const yesterdayIso = isoDayOffset(now(), -1);
      const twoDaysAgoIso = isoDayOffset(now(), -2);
      const yearAgoIso = isoDayOffset(now(), -365);
      const monthAgoIso = isoDayOffset(now(), -30);
      const trace = [];
      const endpoint = `/api/InterventionDischarge/Facilty/${facId}`;

      const full = await tryDischargeQuery(`${endpoint}?desde=${HISTORY_SINCE}&hasta=${todayIso}&busqueda=${runQuery}`, session, trace);
      if (full.length) return { rows: full, tier: 'full', trace };

      const yearly = await tryDischargeQuery(`${endpoint}?desde=${yearAgoIso}&hasta=${todayIso}&busqueda=${runQuery}`, session, trace);
      if (yearly.length) return { rows: yearly, tier: '365d', trace };

      const recentDesde = admissionDateIso && admissionDateIso < monthAgoIso && admissionDateIso >= yearAgoIso
        ? admissionDateIso
        : monthAgoIso;
      const recent = await tryDischargeQuery(`${endpoint}?desde=${recentDesde}&hasta=${todayIso}&busqueda=${runQuery}`, session, trace);
      if (recent.length) return { rows: recent, tier: 'recent', trace };

      // Last-resort single-day queries without &hasta= (exact format used by Lista de Intervenciones).
      const singleDays = [...new Set([admissionDateIso, todayIso, yesterdayIso, twoDaysAgoIso].filter(Boolean))];
      if (singleDays.length) {
        const batches = await Promise.all(
          singleDays.map(day => tryDischargeQuery(`${endpoint}?desde=${day}&busqueda=${runQuery}`, session, trace))
        );
        const flat = batches.flat();
        if (flat.length) return { rows: flat, tier: 'single-day', trace };
      }

      // If RUN is stored with a dash in Pabellon, body without check-digit matches both formats.
      const bodyOnly = runQuery.length >= 7 ? runQuery.slice(0, -1) : '';
      if (bodyOnly && bodyOnly !== runQuery) {
        const byBody = await tryDischargeQuery(`${endpoint}?desde=${yearAgoIso}&hasta=${todayIso}&busqueda=${bodyOnly}`, session, trace);
        if (byBody.length) return { rows: byBody, tier: '365d-body', trace };
      }

      return { rows: [], tier: 'empty', trace };
    };

    const readActiveStageList = async (stage, path, session, bypassCache) => {
      const key = `${stage}:${session.facilityId}:${session.userId}`;
      const hit = activeCache.get(key);
      if (!bypassCache && hit && hit.expiresAt > now()) return hit.rows;
      try {
        const rows = await readJsonEndpoint(path, session);
        activeCache.set(key, { rows, expiresAt: now() + ACTIVE_CACHE_TTL_MS });
        return rows;
      } catch (error) {
        if (error?.authExpired) throw error;
        return [];
      }
    };

    const resolvePatient = async (encId, sender) => {
      const allowed = await authorizeEpisode(sender, encId);
      if (allowed !== true) {
        return { error: 'Este episodio no coincide con la ficha abierta.' };
      }
      const context = await getClinicalReportContext(encId, null, null, sender);
      if (!context || context.error) {
        return { error: context?.error || 'No se pudo identificar al paciente.' };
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

      const patient = await resolvePatient(encId, sender);
      if (patient.error) return { ok: false, connected: true, error: patient.error };

      const facId = encodeURIComponent(String(session.facilityId));
      const runQuery = encodeURIComponent(patient.patientRun);
      // Note: Rayen's production route literally spells /Facilty/ (missing second "i").
      const pabellonPath = `/api/InterventionInPabellon/Facilty/${facId}`;
      const recoveryPath = `/api/InterventionInRecovery/Facilty/${facId}`;

      try {
        const [dischargeResult, pabellon, recovery] = await Promise.all([
          readDischargeHistory(facId, runQuery, patient.admissionDateIso, session),
          readActiveStageList('pabellon', pabellonPath, session, refresh),
          readActiveStageList('recovery', recoveryPath, session, refresh),
        ]);
        const discharge = dischargeResult.rows;
        const surgeries = parser.mergeSurgeries(
          { discharge, recovery, pabellon },
          {
            patientRun: patient.patientRun,
            patientId: patient.patientId,
            currentEncId: encId,
            admissionDateIso: patient.admissionDateIso,
          }
        );
        const tabId = sender?.tab?.id ?? 'none';
        const byOpre = new Map();
        for (const item of surgeries) {
          if (item.opreId) byOpre.set(item.opreId, item);
        }
        verifiedSurgeries.set(cacheKey(tabId, encId, patient.patientRun), {
          byOpre,
          expiresAt: now() + VERIFIED_OPRE_TTL_MS,
        });
        return {
          ok: true,
          connected: true,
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
          activeCache.clear();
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

      const tabId = sender?.tab?.id ?? 'none';
      const vKey = cacheKey(tabId, encId, patient.patientRun);
      let entry = verifiedSurgeries.get(vKey);
      if (!entry || entry.expiresAt <= now() || !entry.byOpre.has(cleanOpreId)) {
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

      const session = await pabellonAuth.resolveSession(sender);
      if (!session) {
        return { ok: false, connected: false, error: 'Tu sesión de Pabellón expiró. Vuelve a conectar.' };
      }

      const pdfUrl =
        `${BACKEND_ORIGIN}/api/report/Protocolo_Operatorio.pdf?opre_id=${encodeURIComponent(cleanOpreId)}`;
      let response;
      try {
        response = await fetchWithAbort(pdfUrl, pabellonHeaders(session), true);
      } catch (_error) {
        return { ok: false, error: 'No se pudo descargar el protocolo operatorio.' };
      }
      if (response.status === 401 || response.status === 403) {
        await pabellonAuth.revoke();
        activeCache.clear();
        return {
          ok: false,
          connected: false,
          expired: true,
          error: 'Tu sesión de Pabellón expiró. Vuelve a conectar.',
        };
      }
      if (!response.ok) {
        return { ok: false, error: `Gestión Quirúrgica respondió HTTP ${response.status} al descargar el protocolo.` };
      }
      const buffer = await response.arrayBuffer();
      if (!buffer.byteLength || buffer.byteLength > MAX_PDF_BYTES) {
        return { ok: false, error: 'El PDF recibido tiene un tamaño no válido.' };
      }
      const bytes = new Uint8Array(buffer);
      if (!parser.hasPdfSignature(bytes)) {
        return { ok: false, error: 'Gestión Quirúrgica no devolvió un PDF válido.' };
      }
      const parsedResult = await parser.parsePdfBuffer(bytes);
      const parsed = parsedResult.ok ? parsedResult.parsed : null;
      // Fail-closed cross-patient check on the official PDF itself.
      if (parsed?.run && parsed.run !== patient.patientRun) {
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
        await pabellonAuth.revoke();
        activeCache.clear();
        verifiedSurgeries.clear();
        return { ok: true, connected: false };
      }
      return { ok: false, error: 'La acción de protocolo operatorio no es válida.' };
    };

    const clearCaches = () => {
      activeCache.clear();
      verifiedSurgeries.clear();
    };

    return { handleRequest, listSurgeries, readProtocol, clearCaches };
  };

  return Object.freeze({ create });
});
