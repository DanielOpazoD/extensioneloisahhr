/**
 * Clinical CUDYR read owner for the MV3 background worker.
 *
 * Owns CUDYR source reconciliation (Gestión de Camas official history + Ficha Médico fallback)
 * and worklist CUDYR badge reads.
 */
(function (root) {
  'use strict';

  const fichaGetOptions = info => ({
    headers: { Authorization: info.token, Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
  });
  const readJsonTimed = res => (typeof root.HhrExtensionRuntime?.readBodyTimed === 'function'
    ? root.HhrExtensionRuntime.readBodyTimed(res, 'json', 45000) : res.json());
  const isTransientCudyrStatus = status => status === 408 || status === 429 || status >= 500;
  const isTransientCudyrError = error =>
    error instanceof TypeError || /fetch|network|tiempo de espera|timeout/i.test(String(error && error.message || error));
  const defaultCudyrRetryDelay = () => 500 + Math.floor(Math.random() * 500);
  const resolveCudyrRetryDelay = retryDelayMs =>
    typeof retryDelayMs === 'function' ? retryDelayMs : defaultCudyrRetryDelay;
  const isRenewedGestionCamasRecord = (freshRecord, previousInfo) => Boolean(
    freshRecord &&
    freshRecord.token &&
    freshRecord.token !== previousInfo.token &&
    /^\d+$/.test(String(freshRecord.facId || ''))
  );
  const resolveCudyrSleep = wait =>
    typeof wait === 'function'
      ? wait
      : typeof setTimeout === 'function'
        ? delay => new Promise(resolve => setTimeout(resolve, delay))
        : () => Promise.resolve();
  const normalizeExpectedEncounterIds = ids =>
    Array.isArray(ids)
      ? [...new Set(ids.map(value => String(value == null ? '' : value).trim()).filter(value => /^\d+$/.test(value)))]
      : [];
  const formatGestionCamasRejection = (rejection, status) => {
    if (rejection === 'changed') {
      return 'La sesión de Gestión de Camas cambió durante la consulta. Reintenta la operación.';
    }
    if (rejection === 'expired') {
      return 'La sesión de Gestión de Camas venció. Vuelve a conectarla.';
    }
    if (rejection === 'forbidden') {
      return 'Gestión de Camas rechazó la consulta CUDYR por permisos.';
    }
    return 'Gestión de Camas respondió HTTP ' + status + ' al consultar CUDYR.';
  };
  const scopeKeyOf = info => `${String(info && info.apiBase || '')}|${String(info && info.facId || '')}`;
  const hasMissingExpectedEncounter = (official, expectedIds) => {
    if (!expectedIds.length) return true;
    const observedIds = Array.isArray(official.observedEpisodeIds)
      ? official.observedEpisodeIds
      : (Array.isArray(official.items) ? official.items.map(item => item && item.encId) : []);
    const observed = new Set(observedIds.map(id => String(id || '')).filter(Boolean));
    return expectedIds.some(id => !observed.has(id));
  };

  const create = dependencies => {
    const {
      fetchWithTimeout,
      getFichaFetchInfo,
      resolveGestionCamasSession,
      classifyGestionCamasRejection,
      markGestionCamasSessionVerified,
      wait,
      retryDelayMs,
      consumeRecentBeds,
      nursingWorklists,
      resolveSessionHandoffKind,
      fetchFichaClaims,
      hasFichaClaim,
      verifyEncounterStillHospitalized,
      gestionCamasCudyr,
      now,
    } = dependencies || {};

    if (
      typeof fetchWithTimeout !== 'function' || typeof getFichaFetchInfo !== 'function' ||
      typeof resolveGestionCamasSession !== 'function' ||
      typeof classifyGestionCamasRejection !== 'function' ||
      !Array.isArray(nursingWorklists) || nursingWorklists.length !== 3 ||
      typeof resolveSessionHandoffKind !== 'function' || typeof fetchFichaClaims !== 'function' ||
      typeof hasFichaClaim !== 'function' ||
      typeof verifyEncounterStillHospitalized !== 'function' ||
      !gestionCamasCudyr || typeof gestionCamasCudyr.buildSnapshot !== 'function' ||
      typeof gestionCamasCudyr.mergeEncounterSnapshots !== 'function' ||
      typeof now !== 'function'
    ) {
      throw new Error('No se pudo inicializar el runtime de lectura de Scores.');
    }

    const fetchCudyrCategories = async info => {
      if (!/^\d+$/.test(String(info && info.facId || ''))) {
        return { error: 'La sesión no informó un establecimiento verificable para consultar CUDYR.' };
      }
      const byEnc = new Map();
      // All three reads are independent. Keep their declared precedence when merging,
      // without multiplying the per-request timeout by the number of lists.
      const results = await Promise.allSettled(nursingWorklists.map(async list => {
        const url = `${info.apiOrigin}/api/encounter/${list}/${encodeURIComponent(info.facId)}`;
        const response = await fetchWithTimeout(url, fichaGetOptions(info));
        if (!response.ok) throw new Error('CUDYR worklist unavailable');
        const rows = await readJsonTimed(response);
        if (!Array.isArray(rows)) throw new Error('Invalid CUDYR worklist');
        return rows;
      }));
      if (results.some(result => result.status === 'rejected')) {
        return { error: 'Eloísa no permitió verificar las tres listas CUDYR; los valores podrían estar incompletos.' };
      }
      for (const row of results.flatMap(result => result.value)) {
        if (!row || row.id == null) continue;
        byEnc.set(String(row.id), {
          encId: String(row.id),
          crdValue: String(row.crdValue || '').trim(),
          crdDateTime: String(row.crdDateTime || '').trim(),
          author: '',
          authorRole: '',
          source: 'ficha_medico',
          history: row.crdValue && row.crdDateTime ? [{
            id: '',
            category: String(row.crdValue || '').trim(),
            recordedAt: String(row.crdDateTime || '').trim(),
            author: '',
            authorRole: '',
            dependencyScore: null,
            riskScore: null,
            items: [],
          }] : [],
        });
      }
      return { items: [...byEnc.values()] };
    };

    const sleep = resolveCudyrSleep(wait);
    const retryDelay = resolveCudyrRetryDelay(retryDelayMs);
    const metadataCache = root.HhrCudyrCaptureSupport.createMetadataCache({ now });

    // Retry one transient read only with a short backoff. Authorization and schema errors stay actionable.
    // This reads source history; an empty history before tomorrow's shift is valid.
    const readOfficialCudyr = async (url, options) => {
      try {
        const response = await fetchWithTimeout(url, options);
        if (!isTransientCudyrStatus(response.status)) return response;
      } catch (error) {
        if (!isTransientCudyrError(error)) throw error;
      }
      const delay = Number(retryDelay());
      if (Number.isFinite(delay) && delay > 0) await sleep(delay);
      return fetchWithTimeout(url, options);
    };

    const resolveMetadataChannel = async (result, kind, label, scopeKey, metadataWarnings) => {
      if (result.status === 'fulfilled' && result.value && Array.isArray(result.value.cachedRows)) {
        return { rows: result.value.cachedRows, fromCache: true };
      }
      const attemptWarnings = [];
      const rows = await root.HhrCudyrCaptureSupport.readMetadata(result, label, attemptWarnings);
      if (!attemptWarnings.length) {
        metadataCache.remember(scopeKey, kind, rows);
        return { rows, fromCache: false };
      }
      const fallbackRows = metadataCache.getFallback(scopeKey, kind);
      if (fallbackRows) return { rows: fallbackRows, fromCache: true };
      metadataWarnings.push(...attemptWarnings);
      return { rows: [], fromCache: false };
    };

    const refreshMissingPractitioners = async (beds, outcome, info, options, scopeKey) => {
      if (!outcome.fromCache || !root.HhrCudyrCaptureSupport.hasMissingPractitioner(beds, outcome.rows)) {
        return outcome.rows;
      }
      try {
        const url = `${info.apiBase}/facility/${encodeURIComponent(info.facId)}/healthCarePractitioners?tid=${now()}`;
        const response = await readOfficialCudyr(url, options);
        if (!response.ok) return outcome.rows;
        const rows = await readJsonTimed(response);
        if (Array.isArray(rows) && rows.length) {
          metadataCache.remember(scopeKey, 'practitioners', rows);
          return rows;
        }
      } catch (_error) {
        // Keep the verified cached practitioner catalog when the opportunistic refresh fails.
      }
      return outcome.rows;
    };

    const fetchOfficialCudyrAttempt = async (info, allowBedsCache, target) => {
      const options = {
        headers: { Authorization: info.token, Accept: 'application/json' },
        credentials: 'omit',
        cache: 'no-store',
      };
      const scopeKey = scopeKeyOf(info);
      const cachedBeds = allowBedsCache && typeof consumeRecentBeds === 'function'
        ? consumeRecentBeds(info)
        : null;
      const freshPractitioners = metadataCache.getFresh(scopeKey, 'practitioners');
      // The worklist needs the author and category only, so skip the form dictionary.
      const freshDefinitions = target ? [] : metadataCache.getFresh(scopeKey, 'definitions');
      const bedsPromise = Array.isArray(cachedBeds)
        ? Promise.resolve({ cachedBeds })
        : readOfficialCudyr(`${info.apiBase}/facility/${encodeURIComponent(info.facId)}/beds`, options);
      const practitionersPromise = freshPractitioners
        ? Promise.resolve({ cachedRows: freshPractitioners })
        : readOfficialCudyr(`${info.apiBase}/facility/${encodeURIComponent(info.facId)}/healthCarePractitioners?tid=${now()}`, options);
      const definitionsPromise = freshDefinitions
        ? Promise.resolve({ cachedRows: freshDefinitions })
        : readOfficialCudyr(`${info.apiBase}/formCategorizationOfRisk?tid=${now()}`, options);

      const [bedsResult, practitionersResult, definitionsResult] = await Promise.allSettled([
        bedsPromise,
        practitionersPromise,
        definitionsPromise,
      ]);
      if (bedsResult.status === 'rejected') throw bedsResult.reason;
      if (!bedsResult.value.cachedBeds && !bedsResult.value.ok) {
        const rejection = await classifyGestionCamasRejection(bedsResult.value, info);
        return { rejected: true, rejection, status: bedsResult.value.status };
      }
      const allBeds = bedsResult.value.cachedBeds || await readJsonTimed(bedsResult.value);
      if (!Array.isArray(allBeds)) throw new Error('Respuesta de camas inválida.');
      const beds = target ? gestionCamasCudyr.forActiveEpisode(allBeds, target) : allBeds;
      const metadataWarnings = [];
      const [practitionersOutcome, definitionsOutcome] = await Promise.all([
        resolveMetadataChannel(practitionersResult, 'practitioners', 'los autores CUDYR', scopeKey, metadataWarnings),
        resolveMetadataChannel(definitionsResult, 'definitions', 'las definiciones CUDYR', scopeKey, metadataWarnings),
      ]);
      const practitioners = await refreshMissingPractitioners(beds, practitionersOutcome, info, options, scopeKey);
      if (typeof markGestionCamasSessionVerified === 'function') {
        const verified = await markGestionCamasSessionVerified(info);
        if (!verified) {
          return { error: 'La sesión de Gestión de Camas cambió durante la consulta. Reintenta la operación.' };
        }
      }
      const snapshotWarnings = [];
      const items = gestionCamasCudyr.buildSnapshot({
        beds,
        practitioners,
        definitions: definitionsOutcome.rows,
        includeObservations: true,
        warnings: snapshotWarnings,
      });
      if (target && snapshotWarnings.length) return { items: [] };
      return {
        items,
        source: 'gestion_camas',
        historyAvailable: true,
        captureContract: 1,
        observedEpisodeIds: items.map(item => item.encId),
        metadataStatus: metadataWarnings.length || snapshotWarnings.length ? 'partial' : 'complete',
        warning: [...metadataWarnings, ...snapshotWarnings].join(' '),
      };
    };

    const retryWithRenewedSession = async (info, attempt, target, sender) => {
      if (!attempt.rejected || attempt.rejection !== 'expired') return attempt;
      const renewed = target ? await resolveGestionCamasSession({
        requireFichaScope: true, fichaSender: sender, refreshScope: info.fichaScope,
      }) : await resolveGestionCamasSession();
      const freshRecord = renewed?.record;
      if (!isRenewedGestionCamasRecord(freshRecord, info)) return attempt;
      if (target && (freshRecord.fichaScope !== info.fichaScope || freshRecord.apiBase !== info.apiBase ||
          String(freshRecord.facId) !== String(info.facId))) return attempt;
      return fetchOfficialCudyrAttempt(freshRecord, false, target);
    };

    const fetchGestionCamasCudyrCategories = async ({ allowBedsCache = false } = {}) => {
      const session = await resolveGestionCamasSession();
      if (!session.record) {
        return { error: session.error || 'Conecta Gestión de Camas para consultar el historial CUDYR.' };
      }
      const info = session.record;
      if (!/^\d+$/.test(String(info.facId || ''))) {
        return { error: 'Gestión de Camas no informó el establecimiento para consultar CUDYR.' };
      }
      try {
        const initial = await fetchOfficialCudyrAttempt(info, allowBedsCache);
        const attempt = await retryWithRenewedSession(info, initial);
        if (attempt.rejected) {
          return { error: formatGestionCamasRejection(attempt.rejection, attempt.status) };
        }
        return attempt;
      } catch (error) {
        return {
          error: 'No se pudo leer el historial CUDYR de Gestión de Camas: ' +
            String((error && error.message) || error),
        };
      }
    };

    const resolveCudyrCategories = async (info, { expectedEncounterIds, allowBedsCache = false } = {}) => {
      const official = await fetchGestionCamasCudyrCategories({ allowBedsCache });
      if (official.error) {
        if (!info) return { error: official.error };
        const fallback = await fetchCudyrCategories(info);
        if (fallback.error) {
          return { error: [official.error, fallback.error].filter(Boolean).join(' ') };
        }
        return {
          ...fallback,
          source: 'ficha_medico',
          historyAvailable: false,
          warning: official.error,
        };
      }
      const expectedIds = normalizeExpectedEncounterIds(expectedEncounterIds);
      if (!info || !hasMissingExpectedEncounter(official, expectedIds)) {
        return official;
      }
      const fallback = await fetchCudyrCategories(info);
      if (fallback.error) {
        return {
          ...official,
          warning: [official.warning, fallback.error].filter(Boolean).join(' '),
        };
      }
      const mergedItems = gestionCamasCudyr.mergeEncounterSnapshots(
        official.items,
        fallback.items
      );
      const fallbackCount = mergedItems.length - official.items.length;
      return {
        ...official,
        items: mergedItems,
        source: fallbackCount > 0 ? 'gestion_camas+ficha_medico' : 'gestion_camas',
      };
    };

    const scoresTabId = sender => sender?.tab?.id;
    const scoresIdentityReady = info => Boolean(info.identityVerified &&
      /^\d+$/.test(String(info.practitionerId || '')) && /^\d+$/.test(String(info.practitionerRoleId || '')));
    const readScoresAccess = async sender => {
      if (!Number.isInteger(scoresTabId(sender))) return { error: 'La pestaña de Scores no es válida.' };
      const infoResult = await getFichaFetchInfo(sender);
      if (infoResult.error) return infoResult;
      const info = infoResult.info;
      const clinicalRoleKind = resolveSessionHandoffKind(info);
      if (!scoresIdentityReady(info) || !['medical', 'nursing'].includes(clinicalRoleKind)) {
        return { error: 'No se pudo verificar una sesión médica o de enfermería.' };
      }
      const requireClaim = clinicalRoleKind !== 'medical';
      const claimsResult = requireClaim ? await fetchFichaClaims(info) : { claims: [] };
      if (claimsResult.error) return claimsResult;
      if (requireClaim && !hasFichaClaim(claimsResult, 'Ver_Instrumento_Evaluacion')) {
        return { error: 'El perfil no tiene permiso para ver instrumentos de evaluación.', errorCode: 'permission_denied' };
      }
      return { info, clinicalRoleKind, claimsResult };
    };

    // Authorize one active episode before reading, then verify the same session before delivery.
    const worklistContext = async (encId, sender) => {
      const fromList = url => root.HhrEloisaMap.isFichaMedico(url) && root.HhrEloisaMap.isWorklist(url) &&
        root.HhrClinicalFormatters.isNursingRouteUrl(url);
      if (sender?.frameId !== 0 || !fromList(sender.tab?.url) ||
          (sender.url && !root.HhrEloisaMap.isFichaMedico(sender.url)) ||
          !/^[1-9]\d{0,15}$/.test(String(encId))) return null;
      const access = await readScoresAccess(sender);
      if (access.error) return null;
      const { info } = access;
      const scope = root.HhrGestionCamasSession.fichaScopeOf(info);
      if (!scope) return null;
      const active = await verifyEncounterStillHospitalized(encId, { ...info, listSource: 'nursing' });
      if (!active?.ok) return null;
      const row = active.encounter;
      if (String(row?.id ?? row?.encounterId) !== String(encId) ||
          (row.encounterId != null && String(row.encounterId) !== String(encId))) return null;
      const context = await dependencies.getClinicalReportContext(encId, info);
      if (!context || context.error || context.ok === false) return null;
      const patientId = String(context.patientId || '');
      if (!/^[1-9]\d*$/.test(patientId) ||
          [row.patientId, row.patient?.patID, row.patient?.patientId].some(id => id != null && String(id) !== patientId)) return null;
      return { info, row, patientId, scope, patient:context.patient };
    };
    const stillCurrent = async (sender, { info, scope }) => {
      const session = await getFichaFetchInfo(sender);
      const current = session?.info;
      return !session?.error && current?.identityVerified && current.token === info.token &&
        root.HhrGestionCamasSession.fichaScopeOf(current) === scope;
    };

    const worklistCudyrLast = async ({ encId, refresh }, sender) => {
      const context = await worklistContext(encId, sender);
      if (!context) return { status:'unavailable', reason:'ficha' };
      const { info, row, patientId, scope } = context;
      let official, reason = 'session';
      try {
        const { record } = await resolveGestionCamasSession({
          requireFichaScope: true, fichaSender: sender, refreshScope: refresh === true ? scope : '',
        });
        if (record?.fichaScope === scope && String(record.facId) === String(info.facId)) {
          reason = 'read';
          const target = { encId, patientId };
          const initial = await fetchOfficialCudyrAttempt(record, false, target);
          const result = await retryWithRenewedSession(record, initial, target, sender);
          official = result.items?.find(item => item.encId === String(encId));
          if (result.items) reason = official ? 'history' : 'episode';
          if (result.rejection === 'expired') reason = 'session';
          if (result.rejection === 'forbidden') reason = 'forbidden';
        }
      } catch { /* A verified nursing list may still supply the latest category and date. */ }
      if (!await stillCurrent(sender, context)) return { status:'unavailable', reason:'ficha' };
      const latest = gestionCamasCudyr.latestForWorklist(row, official);
      if (latest.status === 'found' && !latest.author) {
        if (latest.source === 'gestion_camas') reason = 'practitioner';
        else if (official) reason = official.history.length ? 'newer' : 'episode';
        return { ...latest, reason };
      }
      return latest.status === 'unavailable' ? { ...latest, reason } : latest;
    };

    const handleCudyrCategoriesRequest = async request => {
      const expectedEncounterIds = normalizeExpectedEncounterIds(request && request.expectedEncounterIds);
      const infoResult = await getFichaFetchInfo();
      if (infoResult.error) {
        const official = await fetchGestionCamasCudyrCategories({ allowBedsCache: true });
        return official.error ? { error: official.error + ' ' + infoResult.error }
          : { ok: true, ...official, warning: [official.warning, infoResult.error].filter(Boolean).join(' ') };
      }
      const result = await resolveCudyrCategories(infoResult.info, { expectedEncounterIds, allowBedsCache: true });
      return result.error ? result : { ok: true, ...result };
    };
    return Object.freeze({
      fetchCudyrCategories,
      worklistCudyrLast,
      handleCudyrCategoriesRequest,
    });
  };

  root.HhrClinicalScoreRuntime = Object.freeze({ create });
})(typeof globalThis !== 'undefined' ? globalThis : self);
