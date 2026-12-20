/**
 * Strict 0-PHI technical diagnostic snapshot builder and formatter for the extension popup.
 * Allowlists only version/build metadata, connection status enums, offscreen counters,
 * and aggregate census timing/mode metrics — never patient, clinician, bed, episode, or URL data.
 */
(function (root) {
  'use strict';
  if (root.HhrExtensionDiagnosticSnapshot) return;

  const ALLOWED_STATUS = new Set(['ready', 'missing', 'stale', 'error', 'degraded', 'offline', 'unknown']);
  const ALLOWED_CENSUS_MODES = new Set(['worker-primary', 'tab-fallback']);
  const ALLOWED_CENSUS_OUTCOMES = new Set(['ok', 'error']);
  const ALLOWED_ERROR_CODES = new Set([
    'session_required',
    'permission_denied',
    'invalid_response',
    'source_timeout',
    'source_unavailable',
    'unexpected',
  ]);
  const ALLOWED_DEGRADATION_CODES = Object.freeze([
    'worklist_jsx_fallback',
    'worklist_sorted_fallback',
    'worklist_nursing_fallback',
    'medication_units_fallback',
    'webpack_drift',
    'view_unrecognized',
    'pabellon_payload_drift',
    'prescription_dialog_drift',
    'lazy_bundle_failed',
    'tab_uninjectable',
  ]);
  const ALLOWED_DEGRADATION_SET = new Set(ALLOWED_DEGRADATION_CODES);
  const DEGRADATIONS_STORAGE_KEY = 'hhrDiagnosticDegradationsV1';
  const MAX_DEGRADATIONS = 10;
  const SAFE_TOKEN_RE = /^[a-z0-9_-]{1,40}$/i;

  const safeEnum = (value, allowed, fallback) => {
    const token = String(value || '').trim().toLowerCase();
    return allowed.has(token) ? token : fallback;
  };

  const safeToken = (value, fallback = 'none') => {
    const token = String(value || '').trim();
    return SAFE_TOKEN_RE.test(token) ? token : fallback;
  };

  const safeNonNegativeInt = value => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  };

  const safeIsoTime = value => {
    if (!value) return null;
    const ms = typeof value === 'number' ? value : Date.parse(String(value));
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  };

  const sanitizeSource = source => {
    const src = source && typeof source === 'object' ? source : {};
    return Object.freeze({
      status: safeEnum(src.status, ALLOWED_STATUS, 'unknown'),
      reason: safeToken(src.reason, 'none'),
      tabCount: safeNonNegativeInt(src.tabCount),
    });
  };

  const sanitizeOffscreen = stats => {
    const s = stats && typeof stats === 'object' ? stats : {};
    return Object.freeze({
      ready: s.ready === true,
      generation: safeNonNegativeInt(s.generation),
      pending: safeNonNegativeInt(s.pending),
      completed: safeNonNegativeInt(s.completed),
      failed: safeNonNegativeInt(s.failed),
      cancelled: safeNonNegativeInt(s.cancelled),
      timedOut: safeNonNegativeInt(s.timedOut),
    });
  };

  const sanitizeCensus = entry => {
    if (!entry || typeof entry !== 'object') return null;
    const outcome = safeEnum(entry.outcome, ALLOWED_CENSUS_OUTCOMES, 'error');
    const codeRaw = entry.errorCode ? String(entry.errorCode).trim().toLowerCase() : '';
    return Object.freeze({
      mode: safeEnum(entry.mode, ALLOWED_CENSUS_MODES, 'tab-fallback'),
      outcome,
      errorCode: outcome === 'ok' ? null : (ALLOWED_ERROR_CODES.has(codeRaw) ? codeRaw : 'unexpected'),
      durationMs: safeNonNegativeInt(entry.durationMs),
      at: safeIsoTime(entry.at),
    });
  };

  const sanitizeDegradations = entries => {
    if (!Array.isArray(entries)) return Object.freeze([]);
    const byCode = new Map();
    for (const raw of entries) {
      const code = String(raw?.code || '').trim().toLowerCase();
      if (!ALLOWED_DEGRADATION_SET.has(code)) continue;
      const count = Math.max(1, safeNonNegativeInt(raw?.count ?? 1));
      const lastAt = safeIsoTime(raw?.lastAt);
      const prev = byCode.get(code);
      byCode.set(code, Object.freeze({
        code,
        count: prev ? prev.count + count : count,
        lastAt: lastAt || prev?.lastAt || null,
      }));
    }
    return Object.freeze([...byCode.values()].slice(-MAX_DEGRADATIONS));
  };

  const classifyCensusError = result => {
    if (!result || result.snapshot) return null;
    const text = String(result.error || '').toLowerCase();
    if (/sesi[oó]n|venci[oó]|inicia sesi[oó]n|401|no hay una pesta/.test(text)) return 'session_required';
    if (/permiso|403|forbidden|autoriz/.test(text)) return 'permission_denied';
    if (/timeout|tiempo de espera|excedi[oó]/.test(text)) return 'source_timeout';
    if (/red|network|failed to fetch|502|503|504|429|inaccesible|conexi[oó]n/.test(text)) return 'source_unavailable';
    if (/json|formato|incompleto|parcial|inv[aá]lid/.test(text)) return 'invalid_response';
    return 'unexpected';
  };

  const sanitizeDriftSummary = entry => {
    if (!entry || typeof entry !== 'object') return null;
    const code = String(entry.failureCode || '').trim().toLowerCase();
    if (!ALLOWED_DEGRADATION_SET.has(code)) return null;
    return Object.freeze({
      eloisaBuildId: safeToken(entry.eloisaBuildId, 'unknown'),
      failureCode: code,
      target: safeToken(entry.target, 'unknown'),
      at: safeIsoTime(entry.at),
    });
  };

  const build = ({
    manifest = {},
    runtimeContext = {},
    protocolVersion = 0,
    health = {},
    offscreen = {},
    lastCensus = null,
    degradations = [],
    lastDrift = null,
    now = Date.now,
  } = {}) => {
    const identity = root.HhrExtensionBuildIdentity?.withIdentity(manifest, runtimeContext) || {};
    const rawVersion = typeof manifest?.version === 'string' ? manifest.version.trim() : '';
    const version = /^\d+\.\d+\.\d+$/.test(rawVersion) ? rawVersion : 'unknown';
    const rawBuild = typeof identity.buildId === 'string' ? identity.buildId.trim() : '';
    const buildId = /^[a-f0-9]{12,64}$/i.test(rawBuild) ? rawBuild.slice(0, 12) : 'unverified';
    const rawGen = typeof runtimeContext?.runtimeGeneration === 'string'
      ? runtimeContext.runtimeGeneration.trim()
      : '';
    const runtimeGeneration = SAFE_TOKEN_RE.test(rawGen) ? rawGen.slice(0, 12) : 'none';

    return Object.freeze({
      schema: 'hhr-diagnostic-v1',
      phiFree: true,
      capturedAt: new Date(now()).toISOString(),
      version,
      buildId,
      protocolVersion: safeNonNegativeInt(protocolVersion),
      runtimeGeneration,
      sources: Object.freeze({
        fichaMedico: sanitizeSource(health?.fichaMedico),
        gestionCamas: sanitizeSource(health?.gestionCamas),
        hhr: sanitizeSource(health?.hhr),
      }),
      offscreen: sanitizeOffscreen(offscreen),
      lastCensus: sanitizeCensus(lastCensus),
      degradations: sanitizeDegradations(degradations),
      lastDrift: sanitizeDriftSummary(lastDrift),
    });
  };

  const format = snapshot => {
    if (!snapshot || typeof snapshot !== 'object') return '';
    const fm = snapshot.sources?.fichaMedico || {};
    const gc = snapshot.sources?.gestionCamas || {};
    const hhr = snapshot.sources?.hhr || {};
    const off = snapshot.offscreen || {};
    const census = snapshot.lastCensus;
    const censusLine = census
      ? `${census.mode} · ${census.outcome}${census.errorCode ? ' (' + census.errorCode + ')' : ''}` +
        ` · ${census.durationMs} ms` + (census.at ? ` · ${census.at}` : '')
      : 'sin lecturas en esta sesión del worker';
    const degradations = Array.isArray(snapshot.degradations) ? snapshot.degradations : [];
    const degradationLine = degradations.length
      ? degradations.map(item => `${item.code} ×${item.count}${item.lastAt ? ' (' + item.lastAt + ')' : ''}`).join(', ')
      : 'ninguna';
    const drift = snapshot.lastDrift;
    const lines = [
      'Diagnóstico técnico Eloísa → HHR (0 PHI)',
      `Versión: v${snapshot.version} · Paquete: ${snapshot.buildId} · Protocolo: v${snapshot.protocolVersion}`,
      `Generación worker: ${snapshot.runtimeGeneration} · Captura: ${snapshot.capturedAt}`,
      `Ficha Médico: ${fm.status} (${fm.reason}, pestañas=${fm.tabCount})`,
      `Gestión de Camas: ${gc.status} (${gc.reason}, pestañas=${gc.tabCount})`,
      `Portal HHR: ${hhr.status} (${hhr.reason}, pestañas=${hhr.tabCount})`,
      `Offscreen: ${off.ready ? 'activo' : 'en espera'} (gen=${off.generation}, ok=${off.completed},` +
        ` err=${off.failed}, timeout=${off.timedOut}, pend=${off.pending})`,
      `Último censo: ${censusLine}`,
      `Degradaciones: ${degradationLine}`,
    ];
    if (drift) {
      lines.push(`Última deriva Eloísa: ${drift.failureCode} · ${drift.target} · build=${drift.eloisaBuildId}` +
        (drift.at ? ` (${drift.at})` : ''));
    }
    return lines.join('\n');
  };

  const createTracker = ({
    chromeApi,
    protocolVersion,
    getRuntimeContext,
    readHealth,
    getOffscreenDiagnostics,
    getLastDrift,
    now = Date.now,
  } = {}) => {
    let lastCensus = null;
    let degradations = [];
    let hydrated = false;
    let hydrationPromise = null;

    const hydrateDegradations = async () => {
      if (hydrated) return;
      if (hydrationPromise) return hydrationPromise;
      const session = chromeApi?.storage?.session;
      if (!session || typeof session.get !== 'function') {
        hydrated = true;
        return;
      }
      hydrationPromise = (async () => {
        try {
          const stored = await session.get(DEGRADATIONS_STORAGE_KEY);
          const persisted = sanitizeDegradations(stored?.[DEGRADATIONS_STORAGE_KEY]);
          if (persisted.length) {
            const byCode = new Map(persisted.map(item => [item.code, item]));
            for (const live of degradations) {
              const prev = byCode.get(live.code);
              byCode.set(live.code, prev
                ? Object.freeze({
                    code: live.code,
                    count: prev.count + live.count,
                    lastAt: live.lastAt >= prev.lastAt ? live.lastAt : prev.lastAt,
                  })
                : live);
            }
            degradations = [...byCode.values()].slice(-MAX_DEGRADATIONS);
          }
        } catch { /* Non-fatal if session storage is unavailable. */ }
        hydrated = true;
      })();
      return hydrationPromise;
    };

    const persistDegradations = () => {
      const session = chromeApi?.storage?.session;
      if (!session || typeof session.set !== 'function') return;
      const write = () => {
        try {
          Promise.resolve(session.set({ [DEGRADATIONS_STORAGE_KEY]: degradations })).catch(() => {});
        } catch { /* Ignore persistence errors. */ }
      };
      if (!hydrated) {
        void hydrateDegradations().then(write);
        return;
      }
      write();
    };

    const recordDegradation = code => {
      const normalized = String(code || '').trim().toLowerCase();
      if (!ALLOWED_DEGRADATION_SET.has(normalized)) return false;
      const at = safeIsoTime(now());
      const existing = degradations.find(item => item.code === normalized);
      const next = existing
        ? [...degradations.filter(item => item.code !== normalized), Object.freeze({ code: normalized, count: existing.count + 1, lastAt: at })]
        : [...degradations, Object.freeze({ code: normalized, count: 1, lastAt: at })];
      degradations = next.slice(-MAX_DEGRADATIONS);
      persistDegradations();
      return true;
    };

    const isAllowedReporter = sender => {
      if (sender?.id !== chromeApi?.runtime?.id) return false;
      const url = String(sender?.url || sender?.tab?.url || '');
      const ownPrefix = chromeApi?.runtime?.getURL?.('') || '';
      if (ownPrefix && url.startsWith(ownPrefix)) return true;
      if (root.HhrCenterBundleContract?.isAllowedSenderUrl?.(url)) return true;
      return Boolean(root.HhrAppOrigins?.matchesRelayUrl?.(url));
    };

    const handleDegradationReport = async (message, sender) => {
      if (!isAllowedReporter(sender)) return { ok: false, recorded: false };
      await hydrateDegradations();
      const recorded = recordDegradation(message?.code);
      return { ok: true, recorded };
    };

    const trackCensus = async readOperation => {
      const startedAt = now();
      try {
        const result = await readOperation();
        lastCensus = {
          mode: result?.fromWorkerFallback ? 'worker-primary' : 'tab-fallback',
          outcome: result?.snapshot ? 'ok' : 'error',
          errorCode: classifyCensusError(result),
          durationMs: Math.max(0, now() - startedAt),
          at: now(),
        };
        return result;
      } catch (error) {
        lastCensus = {
          mode: 'worker-primary',
          outcome: 'error',
          errorCode: classifyCensusError({ error: error?.message }),
          durationMs: Math.max(0, now() - startedAt),
          at: now(),
        };
        throw error;
      }
    };

    const handleRequest = async sender => {
      const ownPrefix = chromeApi?.runtime?.getURL?.('') || '';
      if (!ownPrefix || sender?.id !== chromeApi?.runtime?.id ||
          !String(sender?.url || '').startsWith(ownPrefix)) {
        return {
          ok: false,
          error: 'El diagnóstico técnico sólo está disponible desde el panel de la extensión.',
        };
      }
      await hydrateDegradations();
      const [runtimeContext, health, lastDrift] = await Promise.all([
        getRuntimeContext(),
        readHealth().catch(() => ({})),
        Promise.resolve(typeof getLastDrift === 'function' ? getLastDrift() : null).catch(() => null),
      ]);
      const diagnostic = build({
        manifest: chromeApi.runtime.getManifest(),
        runtimeContext,
        protocolVersion,
        health,
        offscreen: typeof getOffscreenDiagnostics === 'function' ? getOffscreenDiagnostics() : {},
        lastCensus,
        degradations,
        lastDrift,
        now,
      });
      return { ok: true, diagnostic, text: format(diagnostic) };
    };

    return Object.freeze({
      trackCensus,
      handleRequest,
      recordDegradation,
      handleDegradationReport,
      getDegradations: () => sanitizeDegradations(degradations),
      getLastCensus: () => sanitizeCensus(lastCensus),
    });
  };

  root.HhrExtensionDiagnosticSnapshot = Object.freeze({
    ALLOWED_DEGRADATION_CODES,
    build,
    format,
    classifyCensusError,
    createTracker,
  });
})(typeof self !== 'undefined' ? self : globalThis);
