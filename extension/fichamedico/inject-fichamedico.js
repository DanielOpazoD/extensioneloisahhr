/**
 * inject-fichamedico.js  (MAIN world, document_start)
 *
 * Runs inside the Rayen Ficha Médico page. Wraps fetch/XHR to capture the opaque
 * `Authorization: HSP <token>` header (which lives only in the app's memory), then,
 * on request, reads the full census + discharges + per-patient demographics and
 * normalizes them to a `RayenCensusSnapshot` (the shape the HHR bridge validates).
 *
 * It talks to the isolated content script only via window.postMessage. The captured token is
 * released only after session/identity verification, into the extension context on this device.
 */
(() => {
  'use strict';
  const INJECT_VERSION = '0.48.996';
  // Install the bridge probe separately so an older, compatible MAIN reader can keep its
  // captured session when this script is re-injected after an extension update.
  const bridgeRuntime = globalThis.HhrBridgeGeneration.createMain({ version: INJECT_VERSION });
  const pingKey = '__hhrFichaMainPingListenerV1';
  let ownReader = null;
  let legacyVerification = null;
  const verifyRetainedReader = (reader, generation) => {
    if (!generation) return Promise.resolve('unverified');
    if (legacyVerification?.reader === reader && legacyVerification.generation === generation) {
      return legacyVerification.promise;
    }
    const promise = new Promise(resolve => {
      const reqId = 'main-compat-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      const finish = value => {
        clearTimeout(timer);
        window.removeEventListener('message', onReply);
        resolve(value);
      };
      const onReply = event => {
        const data = event.data;
        if (event.source !== window || event.origin !== window.location.origin ||
            data?.type !== 'RAYEN_FM_SESSION_STATUS_RESULT' || data.reqId !== reqId) return;
        finish(data.bridgeProtocolVersion === 1 && data.bridgeGeneration === generation
          ? 'compatible' : 'incompatible');
      };
      const timer = setTimeout(() => finish('unverified'), 4000);
      window.addEventListener('message', onReply);
      window.postMessage({
        type: 'RAYEN_FM_SESSION_STATUS_REQUEST', reqId, runtimeGeneration: generation,
      }, window.location.origin);
    });
    legacyVerification = { reader, generation, promise };
    void promise.then(result => {
      if (result === 'unverified' && legacyVerification?.promise === promise) legacyVerification = null;
    });
    return promise;
  };
  if (window[pingKey]) window.removeEventListener('message', window[pingKey]);
  const onMainPing = async event => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (data?.type !== 'RAYEN_FM_BRIDGE_PING') return;
    const reader = window.__rayenBridgeInjected;
    let mainReady = typeof reader?.reactivate === 'function';
    let reason = mainReady ? 'connected' : 'missing_reader';
    if (mainReady) {
      reader.reactivate();
      // Fresh instance installed by this script already owns the active protocol; only retained readers need a probe (DEC-186).
      if (!ownReader || reader !== ownReader) {
        const result = await verifyRetainedReader(reader,
          String(window.__hhrExtensionRuntimeGenerationV1__ || ''));
        mainReady = result === 'compatible';
        reason = mainReady ? 'connected' : result === 'incompatible'
          ? 'incompatible_reader' : 'unverified_reader';
      }
    }
    window.postMessage({
      type: 'RAYEN_FM_BRIDGE_PONG', reqId: data.reqId, mainReady, reason,
      ...bridgeRuntime.metadata(),
    }, window.location.origin);
  };
  window.addEventListener('message', onMainPing);
  window[pingKey] = onMainPing;
  if (globalThis.HhrConnectionRelayRecovery.reactivateMain(window, '__rayenBridgeInjected')) return;
  // React routing normally uses pushState/replaceState, which do not emit popstate. Surface a
  // DOM event so the isolated UI can invalidate any patient-bound modal before another action.
  // Allow lazy OFF->ON MAIN modules (chart-warmup) to observe routes before locationchange fires (DEC-228).
  const beforeLocationChange = [];
  ['pushState', 'replaceState'].forEach(method => {
    const original = history[method];
    if (typeof original !== 'function') return;
    const wrapped = function (_state, _title, url) {
      const result = original.apply(this, arguments);
      for (const fn of beforeLocationChange) {
        try { fn(url); } catch (_) {}
      }
      window.dispatchEvent(new CustomEvent('hhr:fichamedico-locationchange'));
      return result;
    };
    wrapped.__hhrAddBeforeDispatch = fn => {
      if (typeof fn === 'function' && !beforeLocationChange.includes(fn)) beforeLocationChange.push(fn);
    };
    history[method] = wrapped;
  });

  const BACKEND_HINT = 'rayensalud.cl';
  // Publicada en cada respuesta al relay: un inject de mundo principal sobrevive a la
  // recarga de la extensión hasta recargar la página; el relay compara con el manifest.
  const DEFAULT_API_ORIGIN = 'https://fichamedicoback.rayensalud.cl';
  const LIST_PATH = '/encounter/list/filter';
  const DEFAULT_LIST_PATH = '/api/encounter/list/filter';
  const NURSING_ROUTE_RE = /^\/dashboard\/encounter-list-nurse(?:\/|$)/;
  const MEDICAL_LIST_ROUTE_RE = /^\/dashboard\/encounter-list\/?$/;
  const NURSING_CONTEXT_KEY = 'hhr:fichamedico:nursing-context';
  let capturedAuth = null;
  let capturedListUrl = null;
  const sessionHelpers = globalThis.HhrFichaMedicoSessionDomHelpers;
  let capturedApiOrigin = null;
  let capturedIdentityKey = '';
  let lastEmittedClinicalRole = '';
  let bindingClearRevision = 0;
  let lastSessionFailureReason = 'session_expired';
  let epicrisisCapture = null;
  const epicrisisPdfCandidates = new Map();
  let mainCensusBridge = null;
  const clearClinicalReadCache = () => {
    mainCensusBridge?.clearCache();
  };

  const isOriginalModeOff = () => globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage?.() ?? (() => {
    try {
      if (window.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = window.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch (_) { return true; }
  })();
  const originalCreateObjectURL = typeof URL.createObjectURL === 'function' ? URL.createObjectURL.bind(URL) : null;
  const originalWindowOpen = typeof window.open === 'function' ? window.open.bind(window) : null;
  const anchorPrototype = typeof HTMLAnchorElement !== 'undefined' ? HTMLAnchorElement.prototype : null;
  const originalAnchorClick = anchorPrototype && typeof anchorPrototype.click === 'function' ? anchorPrototype.click : null;
  const MAX_EPICRISIS_BASE64_LENGTH = 20 * 1024 * 1024;
  const publishEpicrisisCapture = (capture, value) => {
    if (!capture || !value) return;
    if (Math.ceil(Number(value.size || 0) / 3) * 4 > MAX_EPICRISIS_BASE64_LENGTH) {
      window.postMessage({
        type: 'RAYEN_EPICRISIS_PDF_CAPTURE_RESULT',
        reqId: capture.reqId,
        error: 'El PDF de alta es demasiado grande para corregirlo en la extensión.',
      }, window.location.origin);
      return;
    }
    value.arrayBuffer().then(buffer => {
      const pdfBase64 = globalThis.HhrSharedUtils.bytesToBase64(new Uint8Array(buffer));
      window.postMessage({ type: 'RAYEN_EPICRISIS_PDF_CAPTURE_RESULT', reqId: capture.reqId, pdfBase64 }, window.location.origin);
    }).catch(error => {
      window.postMessage({
        type: 'RAYEN_EPICRISIS_PDF_CAPTURE_RESULT', reqId: capture.reqId,
        error: 'No se pudo leer el PDF oficial: ' + String((error && error.message) || error),
      }, window.location.origin);
    });
  };
  const consumeEpicrisisCandidate = url => {
    const key = String(url || '');
    const candidate = epicrisisPdfCandidates.get(key);
    if (!candidate || Date.now() >= candidate.expiresAt ||
        !epicrisisCapture || epicrisisCapture.reqId !== candidate.capture.reqId) return false;
    epicrisisPdfCandidates.delete(key);
    epicrisisCapture = null;
    try { URL.revokeObjectURL(key); } catch (_) {}
    publishEpicrisisCapture(candidate.capture, candidate.value);
    return true;
  };
  const nativePdfs = new Map();
  const showNativePdf = url => {
    const key = String(url || '').split('#')[0];
    const entry = nativePdfs.get(key);
    if (!entry || document.documentElement?.dataset?.hhrFichaTheme !== 'compact') return false;
    nativePdfs.delete(key);
    try { URL.revokeObjectURL(key); } catch (_) {}
    if (entry.path === location.pathname) globalThis.HhrSharedUtils.openDocument(entry.blob);
    return true;
  };
  let pdfCaptureHooksInstalled = false;
  const ensurePdfCaptureHooks = () => {
    if (pdfCaptureHooksInstalled) return;
    pdfCaptureHooksInstalled = true;
    URL.createObjectURL = function (value) {
      if (!originalCreateObjectURL) {
        throw new TypeError('URL.createObjectURL no está disponible en este entorno.');
      }
      if (isOriginalModeOff()) return originalCreateObjectURL(value);
      if (epicrisisCapture && Date.now() < epicrisisCapture.expiresAt &&
          value instanceof Blob && /application\/pdf/i.test(String(value.type || ''))) {
        const url = originalCreateObjectURL(value);
        epicrisisPdfCandidates.set(url, {
          capture: epicrisisCapture,
          value,
          expiresAt: Math.min(epicrisisCapture.expiresAt, Date.now() + 10_000),
        });
        window.setTimeout(() => {
          const candidate = epicrisisPdfCandidates.get(url);
          if (candidate && Date.now() >= candidate.expiresAt) epicrisisPdfCandidates.delete(url);
        }, 10_100);
        return url;
      }
      const url = originalCreateObjectURL(value);
      if (document.documentElement?.dataset?.hhrFichaTheme === 'compact' &&
          value instanceof Blob && /^application\/pdf(?:;|$)/i.test(value.type) && globalThis.HhrSharedUtils?.openDocument) {
        nativePdfs.set(url, {blob:value, path:location.pathname});
        window.setTimeout(() => nativePdfs.delete(url), 30000);
      }
      return url;
    };
    window.open = function (url) {
      if (!isOriginalModeOff() &&
          ((epicrisisPdfCandidates.size && consumeEpicrisisCandidate(url)) || (nativePdfs.size && showNativePdf(url)))) return null;
      return originalWindowOpen ? originalWindowOpen.apply(window, arguments) : null;
    };
    if (anchorPrototype) {
      anchorPrototype.click = function () {
        if (!isOriginalModeOff() && ((epicrisisPdfCandidates.size && consumeEpicrisisCandidate(this.href)) ||
            (nativePdfs.size && !this.hasAttribute('download') && this.target === '_blank' && showNativePdf(this.href)))) return;
        if (originalAnchorClick) return originalAnchorClick.apply(this, arguments);
      };
    }
  };
  if (!isOriginalModeOff()) ensurePdfCaptureHooks();

  const rememberFromRequest = (url, authHeader) => {
    try {
      if (!url) return;
      const raw = String(url);
      if (authHeader && raw.includes(BACKEND_HINT)) {
        const nextAuth = String(authHeader);
        if (nextAuth !== capturedAuth) {
          if (capturedAuth) {
            capturedListUrl = null;
            clearClinicalReadCache();
          }
          capturedAuth = nextAuth;
        }
        if (!capturedApiOrigin && raw.includes('fichamedicoback.rayensalud.cl')) {
          const parsed = new URL(raw, window.location.origin);
          if (parsed.hostname === 'fichamedicoback.rayensalud.cl') capturedApiOrigin = parsed.origin;
        }
      }
      if (raw.includes(LIST_PATH) && raw !== capturedListUrl) capturedListUrl = raw;
    } catch (_) {}
  };

  // --- Wrap fetch (the app uses fetch for backend calls) ---
  // Keep the sniffer outermost even when net-optimizer activates lazily on OFF->ON without reload (DEC-228).
  let downstreamFetch = window.fetch;
  const origFetch = function () { return downstreamFetch.apply(this, arguments); };
  const sniffFetch = function (input, init) {
    try {
      const url = typeof input === 'string' ? input : input && input.url;
      const headers = (init && init.headers) || (input && input.headers);
      let auth;
      if (headers instanceof Headers) auth = headers.get('Authorization');
      else if (headers) auth = headers['Authorization'] || headers['authorization'];
      rememberFromRequest(url, auth);
    } catch (_) {}
    return downstreamFetch.apply(this, arguments);
  };
  sniffFetch.__hhrWrapDownstream = factory => {
    if (typeof factory === 'function') downstreamFetch = factory(downstreamFetch);
  };
  window.fetch = sniffFetch;

  // --- Wrap XHR too, for robustness ---
  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__rayenUrl = url;
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (key, value) {
    try {
      if (String(key).toLowerCase() === 'authorization') rememberFromRequest(this.__rayenUrl, value);
    } catch (_) {}
    return origSetHeader.apply(this, arguments);
  };

  // --- Helpers ---
  // Network-level failures (see fichamedico-read-resilience.js): keep the original message,
  // name the endpoint, and let the census reader self-heal / block the health probe. The
  // inert fallback keeps the bridge alive if the helper ever fails to load before this script.
  const resilience = globalThis.HhrFichaMedicoReadResilience || {
    isNetworkFailure: () => false, describeNetworkFailure: error => error,
    createSelfHealingReader: ({ readOnce }) => ({ read: readOnce, isReadBlocked: () => false, getLastFailure: () => null }),
    describeSessionStatus: ({ sessionReady }) => ({
      ready: sessionReady,
      message: sessionReady
        ? 'Ficha Médico disponible. Sesión clínica vigente.'
        : 'La sesión clínica de Ficha Médico no está disponible.',
    }),
  };

  // Read only the non-secret clinical identity fields required to authorize writes. The full
  // session object can contain credentials and identifiers that the extension does not need, so
  // it is deliberately reduced here before crossing out of MAIN world. The token remains only in
  // this page's memory and is refreshed from Eloísa's own session endpoint after full route loads.
  const emitClinicalRole = role => {
    const normalized = role === 'medical' || role === 'nursing' ? role : 'unknown';
    if (normalized === lastEmittedClinicalRole) return;
    lastEmittedClinicalRole = normalized;
    try {
      window.postMessage({ type: 'HHR_CLINICAL_ROLE_RESOLVED', role: normalized }, window.location.origin);
    } catch (_) {}
  };
  const clearClinicalBinding = () => {
    bindingClearRevision += 1;
    capturedAuth = null;
    capturedListUrl = null;
    capturedApiOrigin = null;
    capturedIdentityKey = '';
    if (lastEmittedClinicalRole) emitClinicalRole('unknown');
    clearClinicalReadCache();
    try { globalThis.HhrEloisaNetOptimizer?.clear?.(); } catch (_) {}
    try {
      sessionStorage.removeItem(NURSING_CONTEXT_KEY);
    } catch (_) {}
  };
  const sessionFailureReason = response =>
    [401, 403].includes(response && response.status)
      ? 'session_expired'
      : response && response.status >= 500
        ? 'server_unavailable'
        : 'session_unverified';
  const sessionCatchReason = error => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'network_offline';
    const message = String((error && (error.message || error.name)) || error || '');
    if (resilience.isNetworkFailure(error) || /tiempo de espera|timeout|abort/i.test(message)) {
      return 'server_unavailable';
    }
    return 'session_unverified';
  };

  const resolveNursingContext = ({ facilityId, practitionerId, practitionerRoleId, role }) => {
    const identityKey = [facilityId, practitionerId, practitionerRoleId].join(':');
    const routeIsNursing = NURSING_ROUTE_RE.test(window.location.pathname || '');
    const routeIsMedicalList = MEDICAL_LIST_ROUTE_RE.test(window.location.pathname || '');
    const roleIsNursing = /enfermer/i.test(role);
    const roleIsMedical = /m[eé]dic/i.test(role);
    try {
      if ((routeIsMedicalList && !roleIsNursing) || (roleIsMedical && !routeIsNursing)) {
        sessionStorage.removeItem(NURSING_CONTEXT_KEY);
      } else if (roleIsNursing || (routeIsNursing && !roleIsMedical)) {
        sessionStorage.setItem(NURSING_CONTEXT_KEY, identityKey);
      }
      return (
        routeIsNursing ||
        roleIsNursing ||
        (!routeIsMedicalList &&
          !roleIsMedical &&
          sessionStorage.getItem(NURSING_CONTEXT_KEY) === identityKey)
      );
    } catch (_) {
      return routeIsNursing || roleIsNursing;
    }
  };

  const AUTH_ROUTE_RE = /^\/auth(?:\/|$)/i;
  const PASSIVE_REFRESH_COOLDOWN_MS = 8_000;
  const PASSIVE_REFRESH_UNAUTH_COOLDOWN_MS = 2_000;
  // Share session verification so concurrent readers cannot invalidate one another.
  const sessionUnavailable = (session, token, expiry) => !session || !token || (Number.isFinite(expiry) && expiry <= Date.now());
  let sessionIdentityInflight = null;
  let sessionIdentityAuthoritativeInflight = null;
  let lastPassiveRefreshAt = 0;
  const waitBounded = (promise, maxWaitMs) => {
    if (!Number.isFinite(maxWaitMs) || maxWaitMs <= 0) return promise;
    return new Promise(resolve => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ __hhrTimedOut: true });
      }, maxWaitMs);
      Promise.resolve(promise).then(
        value => { if (!settled) { settled = true; clearTimeout(timer); resolve(value); } },
        () => { if (!settled) { settled = true; clearTimeout(timer); resolve(null); } }
      );
    });
  };
  const readSafeSessionIdentity = ({ authoritative = true, timeoutMs, maxWaitMs } = {}) => {
    let task;
    if (authoritative) {
      if (!sessionIdentityAuthoritativeInflight) {
        sessionIdentityAuthoritativeInflight = readSafeSessionIdentityUncached({
          authoritative: true,
          timeoutMs: timeoutMs ?? 3000,
        }).finally(() => {
          sessionIdentityAuthoritativeInflight = null;
        });
      }
      task = sessionIdentityAuthoritativeInflight;
    } else if (sessionIdentityAuthoritativeInflight) {
      task = sessionIdentityAuthoritativeInflight;
    } else {
      if (!sessionIdentityInflight) {
        sessionIdentityInflight = readSafeSessionIdentityUncached({
          authoritative: false,
          timeoutMs: timeoutMs ?? 3000,
        }).finally(() => {
          sessionIdentityInflight = null;
        });
      }
      task = sessionIdentityInflight;
    }
    return waitBounded(task, maxWaitMs);
  };
  const readSafeSessionIdentityUncached = async ({ authoritative = true, timeoutMs = 3000 } = {}) => {
    const clearRev = bindingClearRevision;
    const readOnce = () =>
      resilience.readSession(async signal => {
        const fetchInit = {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          signal,
        };
        if (authoritative) fetchInit.cache = 'no-store';
        const response = await origFetch('/api/auth/session', fetchInit);
        return { response, payload: response.ok ? await response.json() : null };
      }, timeoutMs);
    try {
      let result;
      for (let attempt = 0; attempt < (authoritative ? 2 : 1); attempt += 1) {
        try {
          result = await readOnce();
          if (attempt === 0 && authoritative && clearRev === bindingClearRevision &&
              !result.response.ok && resilience.isTransientHttpFailure?.({ status: result.response.status })) {
            await resilience.waitAbortable?.(250);
            if (clearRev !== bindingClearRevision) return null;
            continue;
          }
          break;
        } catch (attemptError) {
          if (attempt === 0 && authoritative && clearRev === bindingClearRevision &&
              resilience.isNetworkFailure(attemptError)) {
            await resilience.waitAbortable?.(250);
            if (clearRev !== bindingClearRevision) return null;
            continue;
          }
          throw attemptError;
        }
      }
      const { response, payload } = result;
      if (clearRev !== bindingClearRevision) return null;
      if (!response.ok) {
        lastSessionFailureReason = sessionFailureReason(response);
        if (response.status === 401 || response.status === 403) clearClinicalBinding();
        return null;
      }

      const session = payload && payload.ok !== false ? payload.session : null;
      const sessionToken = String((session && session.token) || '');
      const expiresAt = sessionHelpers.normalizeSessionExpiry(session, payload);
      if (sessionUnavailable(session, sessionToken, expiresAt)) {
        lastSessionFailureReason = 'session_expired';
        clearClinicalBinding();
        return null;
      }
      const facilityId = String(session.facilityId || '');
      const practitionerId = String(session.healthCarePractitionerId || '');
      const practitionerRoleId = String(session.healthCarePractitionerRoleId || '');
      if (!/^\d+$/.test(facilityId) || !/^\d+$/.test(practitionerId) || !/^\d+$/.test(practitionerRoleId)) {
        lastSessionFailureReason = 'session_unverified';
        return null;
      }
      const role = sessionHelpers.normalizeSessionRole(session);
      const resolvedClinicalRole = globalThis.HhrEloisaFeaturePolicy?.resolveClinicalRole?.(role, practitionerRoleId) || 'unknown';
      emitClinicalRole(resolvedClinicalRole);
      const nextIdentityKey = `${facilityId}:${practitionerId}:${practitionerRoleId}`;
      const previousAuth = capturedAuth;
      const previousIdentityKey = capturedIdentityKey;
      const tokenMatchesCapturedAuth = !previousAuth || previousAuth === sessionToken;
      const identityMatchesCaptured = !previousIdentityKey || previousIdentityKey === nextIdentityKey;
      if (previousAuth && previousAuth !== sessionToken) {
        capturedListUrl = null;
        clearClinicalReadCache();
      }
      capturedAuth = sessionToken;
      capturedIdentityKey = nextIdentityKey;
      capturedApiOrigin = capturedApiOrigin || DEFAULT_API_ORIGIN;
      lastSessionFailureReason = 'connected';
      lastPassiveRefreshAt = Date.now();
      return {
        facilityId,
        practitionerId,
        practitionerRoleId,
        role,
        isNursing: resolveNursingContext({ facilityId, practitionerId, practitionerRoleId, role }),
        professionalRun: typeof session.user === 'string' ? session.user : '',
        fullName: String(session.fullName || '').replace(/\s+/g, ' ').trim(),
        expiresAt,
        tokenMatchesCapturedAuth,
        identityMatchesCaptured,
      };
    } catch (error) {
      if (clearRev === bindingClearRevision) lastSessionFailureReason = sessionCatchReason(error);
      return null;
    }
  };
  const getVerifiedClinicalContext = async ({ allowSameIdentityRefresh = false } = {}) => {
    const identity = await readSafeSessionIdentity({ authoritative: true, timeoutMs: 6000 });
    if (!identity && (lastSessionFailureReason === 'server_unavailable' || lastSessionFailureReason === 'network_offline')) {
      throw new Error('Eloísa no respondió al verificar la sesión clínica. Reintenta en unos momentos.');
    }
    if (!capturedAuth || !capturedApiOrigin) {
      throw new Error('La sesión clínica de Eloísa no está disponible. Inicia sesión y reintenta.');
    }
    const bindingConsistent = allowSameIdentityRefresh
      ? identity?.identityMatchesCaptured
      : identity?.tokenMatchesCapturedAuth;
    if (!identity || !bindingConsistent) {
      throw new Error('La sesión clínica cambió o venció. Inicia sesión nuevamente antes de continuar.');
    }
    const isNurse = identity.isNursing === true;
    let base = null;
    // A medical list URL may remain in memory after an SPA transition. Nursing views must always
    // use their three work-list endpoints, never a stale /encounter/list/filter request.
    if (isNurse) capturedListUrl = null;
    if (capturedListUrl && !isNurse) {
      const candidate = new URL(capturedListUrl);
      if (!candidate.hostname.endsWith('.rayensalud.cl') || !candidate.pathname.includes(LIST_PATH)) {
        throw new Error('La lista clínica capturada no pertenece a Eloísa.');
      }
      const capturedFacility = String(candidate.searchParams.get('facilityId') || '');
      const capturedPractitioner = String(candidate.searchParams.get('healthCarePractitionerId') || '');
      const capturedRole = String(candidate.searchParams.get('healthCarePractitionerRoleId') || '');
      if (capturedFacility === identity.facilityId && capturedPractitioner === identity.practitionerId &&
          capturedRole === identity.practitionerRoleId) {
        base = candidate;
      } else if (!isNurse) {
        throw new Error('La lista abierta no corresponde a la identidad clínica actual. Recarga Eloísa.');
      }
    }
    if (!base && !isNurse) {
      base = new URL(DEFAULT_LIST_PATH, capturedApiOrigin);
      base.searchParams.set('encounterEventTypeId', '1');
      base.searchParams.set('healthCarePractitionerTid', '0');
    }
    if (base) {
      base.searchParams.set('facilityId', identity.facilityId);
      base.searchParams.set('healthCarePractitionerId', identity.practitionerId);
      base.searchParams.set('healthCarePractitionerRoleId', identity.practitionerRoleId);
    }
    return { base, identity, apiOrigin: capturedApiOrigin, listSource: base ? 'medical' : 'nursing' };
  };

  // Prime and revalidate the in-memory binding whenever the SPA changes route or the tab becomes
  // active again; skip /auth/*, skip passive probes in OFF mode, and coalesce with Eloísa's own /api/auth/session (DEC-083, DEC-186).
  const refreshSessionBinding = () => {
    if (AUTH_ROUTE_RE.test(String(window.location?.pathname || ''))) {
      if (capturedAuth || capturedListUrl || capturedApiOrigin) clearClinicalBinding();
      return;
    }
    if (isOriginalModeOff()) return;
    const ts = Date.now();
    const cooldown = capturedAuth ? PASSIVE_REFRESH_COOLDOWN_MS : PASSIVE_REFRESH_UNAUTH_COOLDOWN_MS;
    if (ts - lastPassiveRefreshAt < cooldown) return;
    lastPassiveRefreshAt = ts;
    void readSafeSessionIdentity({ authoritative: false });
  };
  window.addEventListener('hhr:fichamedico-locationchange', refreshSessionBinding);
  window.addEventListener('pageshow', refreshSessionBinding);
  window.addEventListener('focus', refreshSessionBinding);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshSessionBinding();
  });
  refreshSessionBinding();
  const ensureMainCensusBridge = () => {
    if (mainCensusBridge) return mainCensusBridge;
    const factory = globalThis.HhrFichaMedicoMainCensusBridge?.create;
    if (typeof factory !== 'function') return null;
    mainCensusBridge = factory({
      origFetch,
      resilience,
      getVerifiedClinicalContext,
      getAuth: () => capturedAuth,
      rebindCaptureContext: () => {
        const changed = capturedListUrl !== null || capturedApiOrigin !== DEFAULT_API_ORIGIN;
        capturedListUrl = null;
        capturedApiOrigin = DEFAULT_API_ORIGIN;
        return changed;
      },
      bridgeRuntime,
      documentRoot: document,
    });
    return mainCensusBridge;
  };
  // Vigencia real de la sesión (Eloísa: `expirationDate`, sesiones de 24 h): HHR la muestra en
  // el monitor y bloquea el arranque si no alcanza a cubrir la corrida. Nunca se inventa.
  const describeSessionExpiry = (identity, sessionReady, now = Date.now()) => {
    const expiresAt = sessionReady && identity && Number.isFinite(identity.expiresAt) ? identity.expiresAt : null;
    return { expiresAt, remainingSeconds: expiresAt ? Math.max(0, Math.floor((expiresAt - now) / 1000)) : null };
  };

  // --- Bridge with the isolated content script ---
  const isOwnMessage = event => event.source === window && event.origin === window.location.origin;
  const onBridgeMessage = async event => {
    if (!isOwnMessage(event)) return;
    const data = event.data;
    if (!data) return;

    if (data.type === 'HHR_CLINICAL_ROLE_QUERY') {
      if (lastEmittedClinicalRole) {
        window.postMessage({ type: 'HHR_CLINICAL_ROLE_RESOLVED', role: lastEmittedClinicalRole }, window.location.origin);
      } else if (!isOriginalModeOff() && !AUTH_ROUTE_RE.test(String(window.location?.pathname || ''))) {
        void readSafeSessionIdentity({ authoritative: false });
      }
      return;
    }

    if (data.type === 'HHR_ORIGINAL_MODE_CHANGED') {
      if (data.off === false) ensurePdfCaptureHooks();
      return;
    }

    if (data.type === 'RAYEN_EPICRISIS_PDF_CAPTURE_ARM') {
      if (isOriginalModeOff()) return;
      ensurePdfCaptureHooks();
      const reqId = String(data.reqId || '');
      if (!/^[a-z0-9-]{8,80}$/i.test(reqId)) return;
      epicrisisCapture = { reqId, expiresAt: Date.now() + 30_000 };
      window.setTimeout(() => {
        if (!epicrisisCapture || epicrisisCapture.reqId !== reqId) return;
        epicrisisCapture = null;
        window.postMessage({
          type: 'RAYEN_EPICRISIS_PDF_CAPTURE_RESULT',
          reqId,
          error: 'Eloísa no generó el PDF de alta dentro del tiempo esperado.',
        }, window.location.origin);
      }, 30_100);
      return;
    }

    if (data.type === 'RAYEN_EPICRISIS_PDF_CAPTURE_CANCEL') {
      const reqId = String(data.reqId || '');
      if (epicrisisCapture && epicrisisCapture.reqId === reqId) epicrisisCapture = null;
      epicrisisPdfCandidates.forEach(function (candidate, url) {
        if (candidate.capture.reqId !== reqId) return;
        epicrisisPdfCandidates.delete(url);
      });
      return;
    }

    if (data.type === 'RAYEN_EXT_READ_REQUEST') {
      const reqId = data.reqId;
      const bridge = bridgeRuntime.accept(data, 'RAYEN_EXT_READ_RESULT', {
          error: 'Esta pestaña pertenece a una generación anterior de la extensión.',
      });
      if (!bridge) return;
      const censusBridge = ensureMainCensusBridge();
      if (!censusBridge) {
        window.postMessage({
          type: 'RAYEN_EXT_READ_RESULT',
          reqId,
          ...bridgeRuntime.metadata(bridge),
          error: 'El lector de respaldo de Ficha Médico no está cargado en esta pestaña.',
        }, window.location.origin);
        return;
      }
      try {
        const result = await censusBridge.runCensusRead(data.persistedDiagnosisCatalog, data.deadlineMs);
        window.postMessage(censusBridge.buildReadResultMessage(reqId, bridge, result), window.location.origin);
      } catch (error) {
        window.postMessage(censusBridge.buildReadErrorMessage(reqId, bridge, error), window.location.origin);
      }
      return;
    }

    if (data.type === 'RAYEN_FM_CLEAR_READ_BLOCK') {
      const bridge = bridgeRuntime.accept(data, 'RAYEN_FM_CLEAR_READ_BLOCK_RESULT', { ok: false });
      if (!bridge) return;
      mainCensusBridge?.clearReadBlock();
      window.postMessage(
        { type: 'RAYEN_FM_CLEAR_READ_BLOCK_RESULT', reqId: data.reqId, ok: true, ...bridgeRuntime.metadata(bridge) },
        window.location.origin
      );
      return;
    }

    if (data.type === 'RAYEN_FM_SESSION_STATUS_REQUEST') {
      const bridge = bridgeRuntime.accept(data, 'RAYEN_FM_SESSION_STATUS_RESULT', {
          ready: false,
          reason: 'outdated_tab',
          message: 'Esta pestaña pertenece a una generación anterior de la extensión.',
      });
      if (!bridge) return;
      // Bounded health-probe wait (<5000ms ISOLATED <6500ms SW) so slow hospital links report server_unavailable, not outdated_tab (DEC-219).
      const rawIdentity = await readSafeSessionIdentity({ authoritative: true, timeoutMs: 2200, maxWaitMs: 3500 });
      const timedOut = Boolean(rawIdentity && rawIdentity.__hhrTimedOut);
      const identity = timedOut ? null : rawIdentity;
      const failureReason = timedOut ? 'server_unavailable' : lastSessionFailureReason;
      // Honest health: a verified session whose reads fail at network level is NOT ready —
      // reporting it as ready made HHR offer a sync that failed in 1 s (02-09). The verified
      // identity still travels, so the monitor keeps the professional's name while blocked.
      const sessionReady = Boolean(identity && capturedAuth && capturedApiOrigin);
      const status = resilience.describeSessionStatus({
        sessionReady,
        readBlocked: Boolean(mainCensusBridge?.isReadBlocked()),
        failureReason,
      });
      window.postMessage(
        {
          type: 'RAYEN_FM_SESSION_STATUS_RESULT',
          reqId: data.reqId,
          ...bridgeRuntime.metadata(bridge),
          ready: status.ready,
          reason: status.ready ? 'connected' : failureReason,
          ...describeSessionExpiry(identity, sessionReady),
          identity: sessionReady
            ? {
                fullName: identity.fullName,
                role: identity.role,
                practitionerId: identity.practitionerId,
                practitionerRoleId: identity.practitionerRoleId,
              }
            : null,
          message: status.message,
        },
        window.location.origin
      );
      return;
    }

    // Hand the captured token + backend origin + facility to the background so IT can download
    // the per-patient "Resumen diario paciente" PDF (which carries the invasive-devices table)
    // bypassing CORS. Token crosses into the extension's own context, never leaves the machine.
    if (data.type === 'RAYEN_FM_FETCHINFO_REQUEST') {
      const bridge = bridgeRuntime.accept(data, 'RAYEN_FM_FETCHINFO_RESULT', {
          error: 'Esta pestaña pertenece a una generación anterior de la extensión.',
      });
      if (!bridge) return;
      let context = null;
      let contextError = '';
      try {
        context = await getVerifiedClinicalContext({ allowSameIdentityRefresh: true });
      } catch (error) {
        contextError = String((error && error.message) || error);
      }
      const base = context && context.base;
      const safeIdentity = context && context.identity;
      const domHints = context && data.includeDomHints === true
        ? (() => {
            try {
              const physicianDom = globalThis.HhrFichaMedicoTreatingPhysicianDom;
              return {
                assignedPhysicians: physicianDom?.assignedFromDocument?.(document) || [],
                physicianByEncounterId: physicianDom?.assignedByEncounterFromDocument?.(document) || {},
                documentTypesByEncounterId: sessionHelpers.documentTypesByEncounterFromDocument?.(document) || {},
              };
            } catch (_) { return undefined; }
          })()
        : undefined;
      bridgeRuntime.post(
        {
          type: 'RAYEN_FM_FETCHINFO_RESULT',
          reqId: data.reqId,
          injectVersion: INJECT_VERSION,
          info: context
            ? {
                token: capturedAuth,
                apiOrigin: context.apiOrigin,
                listUrl: base ? base.toString() : '',
                listSource: context.listSource,
                facId: safeIdentity.facilityId,
                practitionerId: safeIdentity.practitionerId,
                practitionerRoleId: safeIdentity.practitionerRoleId,
                role: safeIdentity.role,
                isNursing: safeIdentity.isNursing,
                fullName: safeIdentity.fullName,
                professionalRun: safeIdentity.professionalRun,
                expiresAt: safeIdentity.expiresAt,
                identityVerified: true,
                ...(domHints ? { domHints } : {}),
              }
            : null,
          error: context ? null : contextError || 'No se pudo verificar la sesión de Ficha Médico.',
        },
        bridge
      );
      return;
    }
  };

  globalThis.HhrConnectionRelayRecovery.installMain(window, '__rayenBridgeInjected', onBridgeMessage);
  ownReader = window.__rayenBridgeInjected;
})();
