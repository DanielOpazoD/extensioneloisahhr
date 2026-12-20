/** Coordinated Rayen sync bundle: horizon, capture recovery, cancellation, and orchestration. */

/** Date validity shared by capture; historical evidence is verified per episode in HHR. */
(function (root) {
  'use strict';
  const MILLISECONDS_PER_DAY = 86_400_000;
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
  const localDayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const localDayAt = date => {
    const parts = localDayFmt.formatToParts(date);
    const value = type => parts.find(part => part.type === type)?.value || '';
    return `${value('year')}-${value('month')}-${value('day')}`;
  };
  const isoDayNumber = iso => {
    if (!ISO_DAY.test(String(iso || ''))) return null;
    const [year, month, day] = iso.split('-').map(Number);
    const timestamp = Date.UTC(year, month - 1, day);
    return new Date(timestamp).toISOString().slice(0, 10) === iso
      ? timestamp / MILLISECONDS_PER_DAY
      : null;
  };
  const isSupportedTargetDay = (targetDay, at) => {
    const clinicalDay = root.HhrClinicalDayRuntime?.clinicalDayAt(at);
    const calendarDay = root.HhrClinicalDayRuntime?.calendarDayAt(at);
    const target = isoDayNumber(targetDay), current = isoDayNumber(clinicalDay);
    if (target === null || current === null) return false;
    if (targetDay === calendarDay) return true;
    const lookbackDays = current - target;
    return lookbackDays >= 0;
  };
  const validateCaptureBoundary = (started, completed) => {
    if (localDayAt(completed) !== localDayAt(started)) {
      return 'El día cambió durante la captura. Vuelve a sincronizar para conservar una referencia temporal única.';
    }
    if (root.HhrClinicalDayRuntime?.clinicalDayAt(completed) !==
      root.HhrClinicalDayRuntime?.clinicalDayAt(started)) {
      return 'El turno de enfermería cambió durante la captura. Vuelve a sincronizar para conservar un único corte temporal.';
    }
    return null;
  };
  root.HhrCensusSyncHorizonRuntime = Object.freeze({ isSupportedTargetDay, validateCaptureBoundary });
})(typeof self !== 'undefined' ? self : globalThis);

/** Read-only recovery for one atomic census capture. No retries of writes or expired reads. */
(function (root) {
  'use strict';
  // Retry only fast network failures, never permissions, malformed evidence or exhausted reads.
  const isTransientRead = result =>
    Boolean(result?.error && !result.snapshot && result.ok !== true && !result.timeoutStage) &&
    root.HhrClinicalReadErrors.isTransientErrorMessage(result.error);
  const readSafely = async read => {
    try { return await read(); }
    catch (error) { return { error: String(error?.message || error) }; }
  };
  const knownTimeoutStage = value => value === 'ficha_main_relay' || value === 'ficha_tab_relay';
  const validateReadResults = (snapshotResult, reportResult) => {
    const snapshot = snapshotResult && snapshotResult.snapshot;
    if (!snapshot) {
      return {
        error: snapshotResult && snapshotResult.error || 'Ficha Médico no entregó el censo.',
        ...(knownTimeoutStage(snapshotResult?.timeoutStage) ? { timeoutStage: snapshotResult.timeoutStage } : {}),
      };
    }
    if (snapshot.isComplete !== true) {
      const coverage = snapshot.clinicalCoverage;
      const detail = coverage && Number(coverage.errors) > 0
        ? ` Fallaron lecturas clínicas de ${coverage.errors} de ${coverage.total} pacientes.`
        : '';
      return {
        error: `Ficha Médico entregó un censo parcial; no se inició la sincronización.${detail}`,
      };
    }
    if (!reportResult || reportResult.ok !== true || !Array.isArray(reportResult.rows)) {
      return {
        error: reportResult && reportResult.error ||
          'Gestión de Camas no entregó el informe de egresos.',
      };
    }
    return {
      snapshot,
      report: reportResult,
      capturePhasesMs: snapshotResult.capturePhasesMs,
      fromWorkerFallback: snapshotResult.fromWorkerFallback === true,
    };
  };
  const canRecover = (snapshot, report, retryFicha, retryGestion) =>
    (retryFicha || retryGestion) &&
    (retryFicha || snapshot?.snapshot?.isComplete === true) &&
    (retryGestion || (report?.ok === true && Array.isArray(report.rows)));
  const wait = ms => (ms > 0 && typeof setTimeout === 'function'
    ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve());
  const cancelled = () => ({ error: 'Sincronización cancelada desde HHR.', cancelled: true });
  const read = async ({ readFicha, readGestion, readHealth, healthError, isCancelled, withinBudget, retryDelayMs = 0 }) => {
    let [snapshotResult, reportResult] = await Promise.all([
      readSafely(readFicha), readSafely(readGestion),
    ]);
    const retryFicha = isTransientRead(snapshotResult), retryGestion = isTransientRead(reportResult);
    let captureRetries = 0;
    if (isCancelled()) return cancelled();
    if (canRecover(snapshotResult, reportResult, retryFicha, retryGestion) && withinBudget()) {
      const health = await readHealth();
      if (isCancelled()) return cancelled();
      const error = healthError(health);
      if (error) return { error };
      await wait(retryDelayMs);
      if (isCancelled()) return cancelled();
      if (withinBudget()) {
        captureRetries = Number(retryFicha) + Number(retryGestion);
        [snapshotResult, reportResult] = await Promise.all([
          retryFicha ? readSafely(readFicha) : snapshotResult,
          retryGestion ? readSafely(readGestion) : reportResult,
        ]);
      }
    }
    return isCancelled() ? cancelled() : { snapshotResult, reportResult, captureRetries };
  };
  root.HhrCaptureReadRecovery = Object.freeze({ read, validate: validateReadResults });
})(typeof self !== 'undefined' ? self : globalThis);

/**
 * sync-bundle-cancellation-runtime.js (extension — importScripts in the SW, require() in tests)
 *
 * HHR cancels a capture when the operator changes the date or leaves mid-run. The tab-side
 * census read cannot be interrupted cheaply, but the worker must not finish the job for a
 * client that already moved on: the capture is skipped when the cancel arrived first, its
 * result is dropped when it arrived meanwhile, and the relay silences the `cancelled` reply.
 */
(function (root) {
  'use strict';

  const CANCELLED_MESSAGE = 'Sincronización cancelada desde HHR.';
  const MAX_TRACKED = 32;

  const create = () => {
    const cancelled = new Set();
    const isValid = requestId => typeof requestId === 'string' && requestId.length > 0;
    const cancel = requestId => {
      if (!isValid(requestId)) return { ok: false };
      cancelled.add(requestId);
      while (cancelled.size > MAX_TRACKED) cancelled.delete(cancelled.values().next().value);
      return { ok: true };
    };
    const isCancelled = requestId => cancelled.has(requestId);
    const release = requestId => cancelled.delete(requestId);
    const cancelledResult = () => ({ error: CANCELLED_MESSAGE, cancelled: true });
    /** Runs one capture unless it was cancelled before or while it ran. */
    const run = async (requestId, capture) => {
      if (isCancelled(requestId)) {
        release(requestId);
        return cancelledResult();
      }
      try {
        const result = await capture();
        return isCancelled(requestId) ? cancelledResult() : result;
      } finally {
        release(requestId);
      }
    };
    return Object.freeze({ cancel, isCancelled, release, run });
  };

  root.HhrSyncBundleCancellationRuntime = Object.freeze({ CANCELLED_MESSAGE, MAX_TRACKED, create });
})(typeof self !== 'undefined' ? self : globalThis);

/** Atomic read coordinator for one Rayen census synchronization (classic UMD for MV3). */
(function (root) {
  'use strict';
  const MAX_SOURCE_SKEW_MS = 2 * 60 * 1000, TRANSIENT_RETRY_DELAY_MS = 1200;
  const resolveRetryDelayMs = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : TRANSIENT_RETRY_DELAY_MS);
  // HHR shows this as an inactive Ficha Médico session, not as a Gestión de Camas problem.
  const UNVERIFIED_FICHA_MESSAGE =
    'No se pudo verificar la sesión clínica de Ficha Médico. Inicia sesión en Ficha Médico y vuelve a sincronizar.';
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
  const bothSourcesReady = health => health?.fichaMedico?.status === 'ready' && health?.gestionCamas?.status === 'ready';
  const sourceFailureMessage = health => health?.fichaMedico?.status !== 'ready'
    ? health?.fichaMedico?.message || 'Ficha Médico no está conectada.'
    : health?.gestionCamas?.message || 'Gestión de Camas no está conectada.';
  const isReadBlockedFicha = health =>
    /no puede leer datos desde esta pestaña/.test(String(health?.fichaMedico?.message || ''));
  // A Ficha tab blocked by an earlier network failure keeps its session: its read clears the block or fails honestly.
  const canStartReads = health => bothSourcesReady(health) ||
    (health?.gestionCamas?.status === 'ready' && isReadBlockedFicha(health));
  const createMeasuredRead = (timings, clock = () => root.performance.now()) => async (stage, read) => {
    const started = clock();
    try {
      return await read();
    } finally {
      const elapsed = Math.max(0, Math.round(clock() - started));
      if (Number.isSafeInteger(elapsed)) timings[stage] = (timings[stage] || 0) + elapsed;
    }
  };
  const timestamp = value => {
    const parsed = Date.parse(String(value || ''));
    return Number.isFinite(parsed) ? parsed : null;
  };
  const nextIsoDay = value => {
    if (!ISO_DAY.test(String(value || ''))) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.toISOString().slice(0, 10) !== value) return null;
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  };
  // Include today's calendar morning even while it still belongs to the prior nursing census.
  const isValidRange = (dateStart, dateEnd, at) => {
    const calendarDay = root.HhrClinicalDayRuntime?.calendarDayAt(at);
    return nextIsoDay(calendarDay) === dateEnd && dateStart <= calendarDay;
  };
  const hasReaders = (...readers) => readers.every(reader => typeof reader === 'function');
  const createBundleResult = ({
    snapshot,
    report,
    startedAt,
    completedAt,
    dateStart,
    dateEnd,
    idFactory,
    captureTimingsMs,
    capturePhasesMs,
    captureRetries,
  }) => {
    const snapshotFacility = Number(snapshot.facilityId);
    const reportFacility = Number(report.facilityId);
    if (!Number.isInteger(snapshotFacility) || snapshotFacility !== reportFacility) {
      return { error: 'Ficha Médico y Gestión de Camas no corresponden al mismo establecimiento.' };
    }
    const fichaCapturedAt = timestamp(snapshot.capturedAt);
    const gestionCapturedAt = timestamp(report.capturedAt);
    if (fichaCapturedAt === null || gestionCapturedAt === null) {
      return { error: 'Las fuentes no entregaron marcas temporales verificables.' };
    }
    const sourceSkewMs = Math.abs(fichaCapturedAt - gestionCapturedAt);
    if (sourceSkewMs > MAX_SOURCE_SKEW_MS) {
      return { error: 'Las fuentes fueron capturadas con demasiado desfase; vuelve a sincronizar.' };
    }
    for (const key of ['fichaContext', 'fichaListsAndCatalog', 'fichaPatientReads', 'fichaDiagnosisCoding']) {
      const duration = capturePhasesMs?.[key];
      if (Number.isSafeInteger(duration) && duration >= 0) captureTimingsMs[key] = duration;
    }
    return {
      ok: true,
      snapshot,
      bundle: {
        id: idFactory(),
        startedAt,
        completedAt,
        facilityId: snapshotFacility,
        dateStart,
        dateEnd,
        fichaMedicoCapturedAt: snapshot.capturedAt,
        gestionCamasCapturedAt: report.capturedAt,
        sourceSkewMs,
        captureTimingsMs,
        captureRetries,
        egresoRows: report.rows,
      },
    };
  };
  const completeCapture = async context => {
    const after = await context.measuredRead('captureHealthAfter', () => context.readHealth({ force: true }));
    if (context.isCancelled()) return { error: 'Sincronización cancelada desde HHR.', cancelled: true };
    const fichaAfterReady = after?.fichaMedico?.status === 'ready' ||
      (context.fromWorkerFallback === true && isReadBlockedFicha(after));
    if (!fichaAfterReady) {
      return {
        error: 'Una fuente se desconectó durante la captura. ' +
          (after?.fichaMedico?.message || 'Ficha Médico no está conectada.'),
      };
    }
    // The verified Ficha access, the same one that pairs the Camas session used for the egresos,
    // must still be the one confirmed before the reads, whether Camas is open or closed.
    if (await context.readVerifiedFichaScope() !== context.initialFichaScope) {
      return { error: 'El acceso de Ficha Médico cambió durante la sincronización. Vuelve a sincronizar.' };
    }
    const completed = context.now();
    const temporalError = root.HhrCensusSyncHorizonRuntime?.validateCaptureBoundary(context.started, completed);
    if (temporalError) return { error: temporalError };
    return createBundleResult({ ...context, completedAt: completed.toISOString() });
  };
  const captureInputError = (dateStart, dateEnd, started, readers) => {
    if (!isValidRange(dateStart, dateEnd, started)) return 'El intervalo solicitado para sincronizar no es válido.';
    if (!hasReaders(...readers)) return 'La captura sincronizada no pudo inicializarse.';
    if (!root.HhrCensusSyncHorizonRuntime?.isSupportedTargetDay(dateStart, started)) return 'Selecciona una fecha de censo válida, actual o pasada.';
    return null;
  };
  const capture = async ({
    dateStart,
    dateEnd,
    readHealth,
    readSnapshot,
    readReport,
    readFichaScope,
    now = () => new Date(),
    idFactory = () => crypto.randomUUID(),
    monotonicNow = () => root.performance.now(),
    isCancelled = () => false,
    retryDelayMs,
  }) => {
    const started = now(), startedAt = started.toISOString();
    const inputError = captureInputError(dateStart, dateEnd, started, [readHealth, readSnapshot, readReport, readFichaScope]);
    if (inputError) return { error: inputError };
    const captureTimingsMs = {};
    const deadline = monotonicNow() + 20_000;
    let captureRetries = 0;
    const withRetries = result => captureRetries && result.error ? { ...result, captureRetries } : result;
    const cancelled = () => ({ error: 'Sincronización cancelada desde HHR.', cancelled: true });
    const measuredRead = createMeasuredRead(captureTimingsMs, monotonicNow);
    // One retry absorbs a transient failure; an empty scope is never a verified access.
    const readVerifiedFichaScope = async () =>
      await readFichaScope() || (isCancelled() ? '' : await readFichaScope());
    try {
      const before = await measuredRead('captureHealthBefore', readHealth);
      if (isCancelled()) return cancelled();
      if (!canStartReads(before)) return { error: sourceFailureMessage(before) };
      // No read starts without the verified Ficha access that the result is later checked against.
      const initialFichaScope = await readVerifiedFichaScope();
      if (isCancelled()) return cancelled();
      if (!initialFichaScope) return { error: UNVERIFIED_FICHA_MESSAGE };
      const reads = await root.HhrCaptureReadRecovery.read({
        readFicha: () => measuredRead('captureFichaMedico', readSnapshot),
        readGestion: () => measuredRead('captureGestionCamas', () => readReport({ dateStart, dateEnd })),
        readHealth: () => measuredRead('captureHealthBefore', () => readHealth({ force: true })),
        healthError: health => canStartReads(health) ? null : sourceFailureMessage(health),
        isCancelled, withinBudget: () => monotonicNow() < deadline, retryDelayMs: resolveRetryDelayMs(retryDelayMs),
      });
      if (reads.error) return reads;
      const { snapshotResult, reportResult } = reads;
      captureRetries = reads.captureRetries;
      const readResult = root.HhrCaptureReadRecovery.validate(snapshotResult, reportResult);
      if (readResult.error) return { ...readResult, ...(captureRetries ? { captureRetries } : {}) };
      return withRetries(await completeCapture({
        ...readResult, started, startedAt, dateStart, dateEnd, idFactory,
        initialFichaScope, captureTimingsMs, captureRetries, now, measuredRead, readHealth, readVerifiedFichaScope, isCancelled,
      }));
    } catch (error) {
      if (isCancelled()) return cancelled();
      return withRetries({
        error: 'No se pudo capturar ambas fuentes: ' +
          String(error && error.message || error),
      });
    }
  };

  root.HhrRayenSyncBundleRuntime = Object.freeze({
    MAX_SOURCE_SKEW_MS,
    bothSourcesReady,
    capture,
  });
})(typeof self !== 'undefined' ? self : globalThis);
