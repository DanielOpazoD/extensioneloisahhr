/**
 * Strictly 0-PHI, opt-in, fail-closed Eloísa drift reporter for the MV3 service worker (DEC-103).
 *
 * Guarantees:
 * - ZERO remote code execution: the remote webhook is strictly one-way (response body is ignored).
 * - Strictly 0-PHI: re-validates schema, allowlists, and RUN/email/digit guards on worker ingress.
 * - Opt-in by default: sends ZERO outbound requests unless explicitly enabled with an HTTPS webhook URL.
 * - Deduplicated across reloads/tabs/worker restarts by `eloisaBuildId|failureCode|target|routePattern`.
 * - Always stores the latest sanitized 0-PHI report locally for inspection via popup diagnostics.
 */
(function (root) {
  'use strict';
  if (root.HhrEloisaDriftReporter) return;

  const SCHEMA = 'hhr-eloisa-drift-v1';
  const CONFIG_STORAGE_KEY = 'hhrEloisaDriftAlertConfigV1';
  const SENT_STORAGE_KEY = 'hhrEloisaDriftSentV1';
  const LAST_REPORT_STORAGE_KEY = 'hhrEloisaDriftLastReportV1';
  const MAX_SENT_ENTRIES = 50;
  const MAX_SKELETON_CHARS = 6000;
  const SEND_TIMEOUT_MS = 8000;
  const MAX_DRIFT_AGE_MS = 48 * 60 * 60 * 1000;

  const ALLOWED_CODES = new Set([
    'webpack_drift',
    'view_unrecognized',
    'worklist_jsx_fallback',
    'worklist_sorted_fallback',
    'worklist_nursing_fallback',
    'medication_units_fallback',
    'pabellon_payload_drift',
  ]);
  const SAFE_TOKEN_RE = /^[a-z0-9._:-]{1,64}$/i;
  const SAFE_ROUTE_RE = /^\/(?:[a-z0-9:_-]{1,40}(?:\/[a-z0-9:_-]{1,40}){0,7})?$/i;
  const SAFE_VIEWPORT_RE = /^(?:unknown|\d{2,5}x\d{2,5})$/;
  const SAFE_VERSION_RE = /^(?:unknown|\d+\.\d+\.\d+)$/;
  const RUN_RE = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/;
  const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const LONG_DIGITS_RE = /\d{7,}/;

  const containsPotentialPhi = value => {
    const text = String(value || '');
    return Boolean(text) && (RUN_RE.test(text) || EMAIL_RE.test(text) || LONG_DIGITS_RE.test(text));
  };

  const isValidWebhookUrl = raw => {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 512) return false;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== 'https:') return false;
      if (parsed.username || parsed.password) return false;
      return Boolean(parsed.hostname);
    } catch {
      return false;
    }
  };

  const safeStringArray = (list, limit) => {
    if (!Array.isArray(list)) return Object.freeze([]);
    const out = [];
    for (const item of list) {
      if (out.length >= limit) break;
      const token = String(item || '').trim();
      if (token && SAFE_TOKEN_RE.test(token) && !containsPotentialPhi(token)) out.push(token);
    }
    return Object.freeze(out);
  };

  const sanitizeReport = (raw, { extensionVersion = 'unknown', now = Date.now } = {}) => {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.schema !== SCHEMA || raw.phiFree !== true) return null;
    const failureCode = String(raw.failureCode || '').trim().toLowerCase();
    if (!ALLOWED_CODES.has(failureCode)) return null;

    const target = String(raw.target || 'unknown').trim().toLowerCase();
    if (!SAFE_TOKEN_RE.test(target) || containsPotentialPhi(target)) return null;

    const eloisaBuildId = String(raw.eloisaBuildId || 'unknown').trim();
    if (!SAFE_TOKEN_RE.test(eloisaBuildId) || containsPotentialPhi(eloisaBuildId)) return null;

    const routePattern = String(raw.routePattern || '/').trim();
    if (!SAFE_ROUTE_RE.test(routePattern) || containsPotentialPhi(routePattern)) return null;

    const viewport = String(raw.viewport || 'unknown').trim();
    const safeViewport = SAFE_VIEWPORT_RE.test(viewport) ? viewport : 'unknown';

    const versionRaw = String(extensionVersion || raw.extensionVersion || 'unknown').trim();
    const safeVersion = SAFE_VERSION_RE.test(versionRaw) ? versionRaw : 'unknown';

    const skeleton = typeof raw.skeleton === 'string' ? raw.skeleton.slice(0, MAX_SKELETON_CHARS) : '';
    if (containsPotentialPhi(skeleton)) return null;

    const sig = raw.domSignals && typeof raw.domSignals === 'object' ? raw.domSignals : {};
    const domSignals = Object.freeze({
      hasAppBar: sig.hasAppBar === true,
      hasMain: sig.hasMain === true,
      hasTablist: sig.hasTablist === true,
      hasSearchInput: sig.hasSearchInput === true,
      hasTable: sig.hasTable === true,
      tabIds: safeStringArray(sig.tabIds, 12),
      sectionIds: safeStringArray(sig.sectionIds, 24),
    });

    const sanitized = Object.freeze({
      schema: SCHEMA,
      phiFree: true,
      capturedAt: new Date(now()).toISOString(),
      extensionVersion: safeVersion,
      eloisaBuildId,
      failureCode,
      target,
      routePattern,
      viewport: safeViewport,
      domSignals,
      skeleton,
    });
    return containsPotentialPhi(JSON.stringify(sanitized)) ? null : sanitized;
  };

  const fingerprintOf = report =>
    `${report.eloisaBuildId}|${report.failureCode}|${report.target}|${report.routePattern}`;

  const create = ({
    chromeApi = root.chrome,
    fetchImpl = (...args) => root.fetch(...args),
    onDegradation,
    now = Date.now,
    timeoutMs = SEND_TIMEOUT_MS,
  } = {}) => {
    let lastSummary = null;
    const inFlight = new Set();
    let saving = Promise.resolve();

    const currentExtensionVersion = () => String(chromeApi?.runtime?.getManifest?.()?.version || 'unknown').trim() || 'unknown';

    const summaryFromReport = report => (report && typeof report === 'object' && ALLOWED_CODES.has(String(report.failureCode || ''))
      ? Object.freeze({
          eloisaBuildId: String(report.eloisaBuildId || 'unknown'),
          failureCode: String(report.failureCode),
          target: String(report.target || 'unknown'),
          routePattern: String(report.routePattern || '/'),
          extensionVersion: String(report.extensionVersion || 'unknown'),
          at: report.capturedAt || null,
        })
      : null);

    const isStaleSummary = summary => {
      if (!summary) return false;
      const installed = currentExtensionVersion();
      if (installed !== 'unknown' && summary.extensionVersion !== installed) return true;
      if (summary.at) {
        const parsed = Date.parse(summary.at);
        if (Number.isFinite(parsed) && now() - parsed > MAX_DRIFT_AGE_MS) return true;
      }
      return false;
    };

    const isAllowedSender = sender => {
      if (!sender || sender.id !== chromeApi?.runtime?.id) return false;
      const url = String(sender.url || sender.tab?.url || '');
      return Boolean(root.HhrCenterBundleContract?.isAllowedSenderUrl?.(url));
    };

    const readStorage = async key => {
      const local = chromeApi?.storage?.local;
      if (!local || typeof local.get !== 'function') return undefined;
      try {
        const result = await local.get(key);
        return result?.[key];
      } catch {
        return undefined;
      }
    };

    const removeStorage = async key => {
      const local = chromeApi?.storage?.local;
      if (!local || typeof local.remove !== 'function') return;
      try { await local.remove(key); } catch {}
    };

    const pruneIfStale = () => {
      if (!lastSummary || !isStaleSummary(lastSummary)) return lastSummary;
      lastSummary = null;
      void removeStorage(LAST_REPORT_STORAGE_KEY);
      return null;
    };

    let hydration = null;
    const ensureHydrated = () => {
      if (hydration) return hydration;
      hydration = readStorage(LAST_REPORT_STORAGE_KEY)
        .then(stored => {
          if (lastSummary) return;
          const candidate = summaryFromReport(stored);
          if (candidate && isStaleSummary(candidate)) {
            void removeStorage(LAST_REPORT_STORAGE_KEY);
            return;
          }
          lastSummary = candidate;
        })
        .catch(() => undefined);
      return hydration;
    };

    const writeStorage = async entries => {
      const local = chromeApi?.storage?.local;
      if (!local || typeof local.set !== 'function') return;
      try { await local.set(entries); } catch {}
    };

    const readConfig = async () => {
      const stored = await readStorage(CONFIG_STORAGE_KEY);
      if (!stored || typeof stored !== 'object' || stored.enabled !== true) {
        return { enabled: false, webhookUrl: '', token: '' };
      }
      const webhookUrl = typeof stored.webhookUrl === 'string' ? stored.webhookUrl.trim() : '';
      if (!isValidWebhookUrl(webhookUrl)) return { enabled: false, webhookUrl: '', token: '' };
      const token = typeof stored.token === 'string' ? stored.token.trim().slice(0, 256) : '';
      return { enabled: true, webhookUrl, token };
    };

    const postOneWay = async (config, report, fingerprint) => {
      const headers = { 'Content-Type': 'application/json' };
      if (config.token) headers.Authorization = `Bearer ${config.token}`;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const response = await fetchImpl(config.webhookUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...report, fingerprint }),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {}),
        });
        // Strictly one-way: NEVER read, parse, or execute response body.
        return { sent: Boolean(response?.ok), status: Number(response?.status) || 0 };
      } catch {
        return { sent: false, status: 0 };
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    const handleReport = async (message, sender) => {
      if (!isAllowedSender(sender)) return { ok: false, recorded: false, reason: 'unauthorized_sender' };
      const version = String(chromeApi?.runtime?.getManifest?.()?.version || 'unknown');
      const report = sanitizeReport(message?.report, { extensionVersion: version, now });
      if (!report) return { ok: false, recorded: false, reason: 'invalid_or_unsafe_payload' };

      const fingerprint = fingerprintOf(report);
      lastSummary = Object.freeze({
        eloisaBuildId: report.eloisaBuildId,
        failureCode: report.failureCode,
        target: report.target,
        routePattern: report.routePattern,
        extensionVersion: report.extensionVersion,
        at: report.capturedAt,
      });
      try { onDegradation?.(report.failureCode); } catch {}
      await writeStorage({ [LAST_REPORT_STORAGE_KEY]: report });

      const config = await readConfig();
      if (!config.enabled) {
        return { ok: true, recorded: true, sent: false, reason: 'webhook_disabled', fingerprint };
      }

      if (inFlight.has(fingerprint)) return { ok: true, recorded: true, sent: false, deduplicated: true, fingerprint };
      inFlight.add(fingerprint);
      try {
        const sent = await readStorage(SENT_STORAGE_KEY);
        if (sent?.[fingerprint]?.sent === true) return { ok: true, recorded: true, sent: false, deduplicated: true, fingerprint };
        const outcome = await postOneWay(config, report, fingerprint);
        if (outcome.sent) {
          // Serialize only the storage update. Each completion must see the other successful posts.
          saving = saving.then(async () => {
            const stored = await readStorage(SENT_STORAGE_KEY);
            const entries = stored && typeof stored === 'object' ? Object.entries(stored) : [];
            const next = Object.fromEntries(entries.slice(1 - MAX_SENT_ENTRIES));
            next[fingerprint] = { at: report.capturedAt, sent: true, status: outcome.status };
            await writeStorage({ [SENT_STORAGE_KEY]: next });
          });
          await saving;
        }
        return {
          ok: true,
          recorded: true,
          sent: outcome.sent,
          status: outcome.status,
          fingerprint,
        };
      } finally {
        inFlight.delete(fingerprint);
      }
    };

    const clearLastSummary = async () => {
      await ensureHydrated();
      lastSummary = null;
      await removeStorage(LAST_REPORT_STORAGE_KEY);
      return { ok: true, cleared: true };
    };

    return Object.freeze({
      handleReport,
      clearLastSummary,
      getLastSummary: () => pruneIfStale(),
      getLastSummaryAsync: async () => { await ensureHydrated(); return pruneIfStale(); },
      readLastReport: () => readStorage(LAST_REPORT_STORAGE_KEY),
    });
  };

  root.HhrEloisaDriftReporter = Object.freeze({
    SCHEMA,
    CONFIG_STORAGE_KEY,
    SENT_STORAGE_KEY,
    LAST_REPORT_STORAGE_KEY,
    MAX_DRIFT_AGE_MS,
    isValidWebhookUrl,
    containsPotentialPhi,
    sanitizeReport,
    fingerprintOf,
    create,
  });
})(typeof self !== 'undefined' ? self : globalThis);
