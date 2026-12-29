/**
 * Eloísa network optimizer (MAIN world, document_start).
 *
 * Share identical GETs in flight with per-caller cancellation. No clinical response cache.
 * Static catalogs, quota and auth session use separate scoped caches. OFF bypasses all of them.
 */
(() => {
  'use strict';
  if (globalThis.HhrEloisaNetOptimizer) return;

  const RAYEN_HOST_RE = /(^|\.)rayensalud\.cl$/i;
  const FRONT_HOST = 'fichamedico.rayensalud.cl';
  const BACK_HOST = 'fichamedicoback.rayensalud.cl';
  const ORIGINAL_FLAG = 'hhr-eloisa-original';
  const AUTH_ROUTE_RE = /^\/auth(?:\/|$)/i;

  const SESSION_TTL_MS = 4_000;
  const STATIC_TTL_MS = 10 * 60 * 1000;
  const QUOTA_TTL_MS = 2 * 60 * 1000;
  const WARM_TTL_MS = 6_000;
  const MAX_STATIC_BYTES = 256 * 1024;
  const MAX_WARM_BYTES = 512 * 1024;
  const MAX_SMALL_BYTES = 64 * 1024;
  const MAX_MEMORY_STATIC = 32;
  const MAX_STORAGE_STATIC = 24;
  const MAX_WARM_ENTRIES = 48;
  const STORAGE_PREFIX = 'hhr-eloisa-static-v1:';

  // Endpoints with verb-like side-effect names are never coalesced or cached, even over GET.
  const SIDE_EFFECT_PATH_RE =
    /\/(?:sync|discard\w*|save\w*|confirm\w*|update\w*|delete\w*|create\w*|logout|signout)(?:\/|$)/i;
  const SETTER_PATH_RE = /\/set[A-Z]\w*(?:\/|$)/; // Case-sensitive: skips /setPhysicalFormsCache, keeps /setting.
  const BINARY_PATH_RE = /(?:\/(?:pdf|download|report|ReportServer)\b|\.pdf$)/i;
  const SYNC_ENC_PATH_RE = /^\/api\/encounter\/sync\/([1-9]\d{0,15})$/i;
  const CARE_PLAN_ENC_RE = /^\/api\/carePlan(?:Medication|Procedure|AssignedCare|FreeIndication)\/([1-9]\d{0,15})(?:\/|$)/i;
  const POST_SYNC_PATH_RES = [
    /^\/api\/encounter\/entrySummary\/[a-zA-Z]+\/([1-9]\d{0,15})(?:\/|$)/i,
    CARE_PLAN_ENC_RE,
    /^\/api\/encounter\/([1-9]\d{0,15})\/(?:encounterEvent\/(?:unsigned|\d+\/getFinishRegister)|getPatientEncounterHistoryReportServer\/)/i,
    /^\/api\/encounter\/(?:lastEncounterEvent|validateTreatment|hospitalAdmissionOrder\/getEstimatedDischarge)\/([1-9]\d{0,15})(?:\/|$)/i,
  ];
  const MED_PROBLEM_RE = /^\/api\/facility\/\d+\/patient\/getPatientMedicalProblem$/i;
  const postSyncEncOf = url => {
    if (!url || url.hostname !== BACK_HOST) return '';
    const path = url.pathname || '';
    for (const re of POST_SYNC_PATH_RES) { const m = re.exec(path); if (m) return m[1]; }
    if (MED_PROBLEM_RE.test(path)) {
      const id = url.searchParams?.get('encId') || '';
      return /^[1-9]\d{0,15}$/.test(id) ? id : '';
    }
    return '';
  };
  const SYNC_ARM_CAP_MS = 1_200, SYNC_WAIT_CAP_MS = 6_000;
  const EMPTY_SUMMARY_WRAP_RE = /^\{\s*"(?:data|result|items|entries|medications|procedures|assignedCares|freeIndications)"\s*:\s*(?:\[\]|null)\s*\}$/i;
  const isEmptySummaryWarm = (pathname, text) => {
    if (!POST_SYNC_PATH_RES[0].test(pathname || '') && !CARE_PLAN_ENC_RE.test(pathname || '')) return false;
    const trimmed = String(text || '').trim();
    return !trimmed || trimmed === '[]' || trimmed === '{}' || trimmed === 'null' ||
      (trimmed.length <= 80 && EMPTY_SUMMARY_WRAP_RE.test(trimmed));
  };
  const waitSync = (pending, signal) => new Promise((resolve, reject) => {
    let done = false;
    const end = fn => { if (done) return; done = true; clearTimeout(t); signal?.removeEventListener?.('abort', onAbort); fn(); };
    const onAbort = () => end(() => reject(abortError(signal)));
    const t = setTimeout(() => end(resolve), SYNC_WAIT_CAP_MS);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    pending.then(() => end(resolve), () => end(resolve));
  });

  // Strict allowlist of non-PHI facility/role catalogs verified against live Eloísa traffic.
  const STATIC_METADATA_PATHS = Object.freeze([
    /^\/api\/core\/setting$/i,
    /^\/api\/login\/claim\/getAllInApp$/i,
    /^\/api\/core\/hospitalDepartment\/facility$/i,
    /^\/api\/core\/healthCarePractitioner\/healthCarePractitionerRole$/i,
    /^\/api\/core\/periodicitySchemaFacility$/i,
    /^\/api\/core\/(?:allergies|cgal_allergies|sgal_allergies|adverseReaction|severity|adverseEvent|virtualMedicalProduct)(?:\/|$)/i,
    /^\/api\/bedManagement\/nurseStation(?:\/|$)/i,
    /^\/api\/encounter\/informedConsent\/\d+$/i,
  ]);
  const QUOTA_PATH_RE = /^\/api\/evolutionaryfileblob\/getTotalUsed$/i;

  /** Non-secret 32-bit FNV-1a hash used only to separate in-memory auth scopes. */
  function hashScope(value) {
    const str = String(value || '');
    if (!str) return 'anon';
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return 's' + (hash >>> 0).toString(36);
  }

  function readHeader(headers, name) {
    if (!headers) return '';
    const target = name.toLowerCase();
    try {
      if (typeof headers.get === 'function') return headers.get(target) || '';
      if (Array.isArray(headers)) {
        const hit = headers.find(p => Array.isArray(p) && String(p[0] || '').toLowerCase() === target);
        return hit ? String(hit[1] || '') : '';
      }
      const key = typeof headers === 'object' ? Object.keys(headers).find(k => k.toLowerCase() === target) : '';
      return key ? String(headers[key] || '') : '';
    } catch { return ''; }
  }

  function clonePlainHeaders(headers) {
    const out = {};
    if (!headers) return out;
    try {
      if (typeof headers.forEach === 'function') headers.forEach((v, k) => { out[String(k)] = String(v); });
      else if (Array.isArray(headers)) {
        for (const p of headers) if (Array.isArray(p) && p[0]) out[String(p[0])] = String(p[1] ?? '');
      } else if (typeof headers === 'object') {
        for (const k of Object.keys(headers)) out[k] = String(headers[k] ?? '');
      }
    } catch { /* ignore unreadable header bags */ }
    return out;
  }

  const pickOption = (input, init, key, fallback = '') => {
    if (init && key in init && init[key] !== undefined) return init[key];
    if (input && typeof input === 'object' && key in input && input[key] !== undefined) return input[key];
    return fallback;
  };
  const resolveRawUrl = input =>
    typeof input === 'string' ? input : (input instanceof URL ? input.href : String(input?.url || ''));
  const isJsonAccept = accept => !accept || accept.includes('json') || accept.includes('*/*');
  const normalizeAcceptKey = accept => (isJsonAccept(accept) ? 'json' : accept);
  const normalizeCredsKey = creds => creds || 'same-origin';
  const AUTH_TOKEN_RE = /^(?:HSP|Bearer)\s+\S+/i, DIGIT_ID_RE = /^\d{1,12}$/;
  const isJsonContentType = headers => {
    const ct = readHeader(headers, 'content-type').toLowerCase();
    return ct.includes('application/json') || ct.includes('+json');
  };
  function ensureBackendPreconnect(doc) {
    const host = doc?.head || doc?.documentElement;
    if (!host || doc.querySelector?.('link[data-hhr-preconnect="back"]')) return false;
    for (const [rel, cross] of [['preconnect', 'anonymous'], ['dns-prefetch', '']]) {
      const link = doc.createElement('link');
      link.rel = rel; link.href = 'https://' + BACK_HOST;
      if (cross) link.crossOrigin = cross;
      link.setAttribute('data-hhr-preconnect', 'back');
      host.appendChild(link);
    }
    return true;
  }
  const safeClone = res => (res && typeof res.clone === 'function' ? (() => { try { return res.clone(); } catch { return res; } })() : res);
  const buildCachedResponse = (entry, ResponseCtor) => new ResponseCtor(entry.body, {
    status: entry.status, statusText: entry.statusText || 'OK', headers: entry.headers || { 'content-type': 'application/json' },
  });
  function abortError(signal) {
    if (signal && signal.reason !== undefined) return signal.reason;
    try { return new DOMException('The operation was aborted.', 'AbortError'); }
    catch { return Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }); }
  }

  /** Classifies a fetch request for the optimizer. Pure helper used by runtime and tests. */
  function classifyRequest(input, init, baseOrigin = 'https://' + FRONT_HOST) {
    const rawUrl = resolveRawUrl(input);
    if (!rawUrl) return { kind: 'passthrough' };
    let parsed;
    try { parsed = new URL(rawUrl, baseOrigin); } catch { return { kind: 'passthrough' }; }
    if (!RAYEN_HOST_RE.test(parsed.hostname)) return { kind: 'passthrough' };

    const method = String(pickOption(input, init, 'method', 'GET')).toUpperCase();
    if (method !== 'GET') return { kind: 'mutation', url: parsed, method };

    const cacheMode = String(pickOption(input, init, 'cache', '')).toLowerCase();
    if (cacheMode === 'no-store' || cacheMode === 'reload') {
      return { kind: 'bypass', url: parsed, reason: cacheMode };
    }
    if (SIDE_EFFECT_PATH_RE.test(parsed.pathname) || SETTER_PATH_RE.test(parsed.pathname) ||
        BINARY_PATH_RE.test(parsed.pathname)) {
      return { kind: 'bypass', url: parsed, reason: 'unsafe_path' };
    }

    const key = parsed.origin + parsed.pathname + parsed.search;
    if (parsed.hostname === FRONT_HOST && parsed.pathname === '/api/auth/session') {
      return { kind: 'session', url: parsed, key };
    }
    if (parsed.hostname === BACK_HOST && STATIC_METADATA_PATHS.some(re => re.test(parsed.pathname))) {
      return { kind: 'static', url: parsed, key };
    }
    if (parsed.hostname === BACK_HOST && QUOTA_PATH_RE.test(parsed.pathname)) {
      return { kind: 'quota', url: parsed, key };
    }
    if (/^\/api\//i.test(parsed.pathname)) return { kind: 'coalesce', url: parsed, key };
    return { kind: 'passthrough', url: parsed };
  }

  const withSharedSignal = (init, sharedSignal) => {
    const nextInit = init ? { ...init } : {};
    if (sharedSignal) nextInit.signal = sharedSignal;
    else delete nextInit.signal;
    return nextInit;
  };
  function buildSharedFetchArgs(input, init, sharedSignal, RequestCtor) {
    if (typeof input === 'string' || input instanceof URL) {
      return !init && !sharedSignal ? [input] : [input, withSharedSignal(init, sharedSignal)];
    }
    if (input && typeof input === 'object' && typeof RequestCtor === 'function' && input instanceof RequestCtor) {
      if (!sharedSignal && !init?.signal && !input.signal) return init ? [input, init] : [input];
      const nextInit = withSharedSignal(init, sharedSignal);
      try { return [new RequestCtor(input, nextInit)]; } catch { return [input.url, nextInit]; }
    }
    return init !== undefined ? [input, init] : [input];
  }
  const buildJsonMeta = (response, savedAt, extra) => {
    const ct = readHeader(response.headers, 'content-type');
    return {
      status: response.status, statusText: response.statusText || 'OK',
      headers: ct ? { 'content-type': ct } : {}, savedAt, ...extra,
    };
  };

  const emptyMetrics = () => ({
    coalesced: 0, staticHits: 0, sessionHits: 0, warmedLaunched: 0,
    warmedHits: 0, retries: 0, recovered: 0, bypassed: 0, writesInvalidated: 0,
  });
  const addListener = set => fn => (typeof fn !== 'function' ? () => {} : (set.add(fn), () => set.delete(fn)));

  /** Creates an isolated optimizer instance bound to the given runtime dependencies. */
  function createOptimizer({
    nativeFetch, getLocation = () => globalThis.location, localStorageRef = null, sessionStorageRef = null,
    now = () => Date.now(), ResponseCtor = globalThis.Response, RequestCtor = globalThis.Request,
    AbortControllerCtor = globalThis.AbortController, isDisabled = null,
  }) {
    const inFlight = new Map(), memoryStatic = new Map(), memoryQuota = new Map(), warmBuffer = new Map(), inFlightSync = new Map();
    const writeListeners = new Set(), requestListeners = new Set();
    let sessionCache = null, currentAuthScope = '', lastBackRequest = null;
    let sessionEpoch = 0, cacheEpoch = 0, quotaEpoch = 0;
    const metrics = emptyMetrics();

    const emitRequestEvent = event => { for (const fn of requestListeners) { try { fn(event); } catch { /* ignore */ } } };
    const checkDisabled = () => (typeof isDisabled === 'function' ? Boolean(isDisabled()) : (() => {
      try { return localStorageRef?.getItem(ORIGINAL_FLAG) === '1'; } catch { return false; }
    })());
    const storageKeys = () => {
      const keys = [];
      if (!sessionStorageRef) return keys;
      try {
        for (let i = 0; i < sessionStorageRef.length; i += 1) {
          const key = sessionStorageRef.key(i);
          if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
        }
      } catch { /* ignore */ }
      return keys;
    };
    const clearStorageStatic = () => { for (const k of storageKeys()) { try { sessionStorageRef.removeItem(k); } catch { /* ignore */ } } };
    const deleteWarmSlot = (flightKey, abort = false) => {
      const item = warmBuffer.get(flightKey);
      if (!item) return null;
      if (item.timer) clearTimeout(item.timer);
      warmBuffer.delete(flightKey);
      if (abort) item.controller?.abort();
      return item;
    };
    const clearWarm = (keepTag = '', opts) => {
      const speculativeOnly = Boolean(opts?.speculativeOnly);
      for (const [key, item] of [...warmBuffer.entries()]) {
        if (speculativeOnly && !item.speculative) continue;
        if (keepTag && item.tag === keepTag) { if (!speculativeOnly) item.speculative = false; continue; }
        deleteWarmSlot(key, true);
      }
      for (const [key, entry] of inFlight.entries()) {
        if (speculativeOnly ? !entry.speculative : (!entry.warmOnly && !entry.pendingWarm)) continue;
        if (keepTag && entry.tag === keepTag) { if (!speculativeOnly) entry.speculative = false; continue; }
        inFlight.delete(key);
        try { entry.controller?.abort(); } catch { /* ignore */ }
      }
    };
    const clearStaticCaches = () => { cacheEpoch += 1; memoryStatic.clear(); clearStorageStatic(); };
    const invalidateReads = () => {
      for (const [key, entry] of inFlight) {
        if (entry.warmOnly || entry.pendingWarm || !(key.startsWith('get|') || key.startsWith('quota|'))) continue;
        entry.recovery?.abort();
        inFlight.delete(key);
      }
      quotaEpoch += 1; memoryQuota.clear(); clearWarm();
    };
    const releaseSyncGates = () => { for (const gate of inFlightSync.values()) gate.release(); inFlightSync.clear(); };
    const abortWarmForEnc = encId => {
      for (const [key, item] of [...warmBuffer.entries()]) if (item.postSyncEnc === encId) deleteWarmSlot(key, true);
      for (const [key, entry] of inFlight.entries()) {
        if (entry.warmOnly && entry.postSyncEnc === encId) { inFlight.delete(key); try { entry.controller?.abort(); } catch { /* ignore */ } }
      }
    };
    const openSyncGate = (encId, started) => {
      abortWarmForEnc(encId);
      const existing = inFlightSync.get(encId);
      if (existing) {
        if (!existing.started) {
          if (started) existing.started = true;
          clearTimeout(existing.timer);
          existing.timer = setTimeout(existing.release, started ? SYNC_WAIT_CAP_MS : SYNC_ARM_CAP_MS);
        }
        return existing;
      }
      let resolveGate;
      const gate = { promise: new Promise(r => { resolveGate = r; }), started, timer: 0, release: () => {} };
      gate.release = () => { clearTimeout(gate.timer); if (inFlightSync.get(encId) === gate) inFlightSync.delete(encId); resolveGate(); };
      gate.timer = setTimeout(gate.release, started ? SYNC_WAIT_CAP_MS : SYNC_ARM_CAP_MS);
      inFlightSync.set(encId, gate);
      return gate;
    };
    const armSyncGate = encId => {
      const id = String(encId || '');
      if (checkDisabled() || !/^[1-9]\d{0,15}$/.test(id)) return false;
      openSyncGate(id, false); return true;
    };
    const clearAll = () => {
      sessionEpoch += 1; cacheEpoch += 1; quotaEpoch += 1;
      clearWarm(); releaseSyncGates();
      for (const entry of inFlight.values()) entry.recovery?.abort();
      inFlight.clear(); sessionCache = lastBackRequest = null;
      memoryStatic.clear(); memoryQuota.clear(); clearStorageStatic();
      emitRequestEvent({ phase: 'clear' });
    };

    const readStorageStatic = (urlKey, scope) => {
      if (!sessionStorageRef || !scope) return null;
      const fullKey = STORAGE_PREFIX + urlKey;
      try {
        const raw = sessionStorageRef.getItem(fullKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== 2 || parsed.scope !== scope || typeof parsed.body !== 'string' ||
            !Number.isFinite(parsed.savedAt) || now() - parsed.savedAt >= STATIC_TTL_MS) {
          sessionStorageRef.removeItem(fullKey);
          return null;
        }
        return parsed;
      } catch {
        try { sessionStorageRef.removeItem(fullKey); } catch { /* ignore */ }
        return null;
      }
    };

    const writeStorageStatic = (urlKey, scope, entry) => {
      if (!sessionStorageRef || !scope) return;
      const fullKey = STORAGE_PREFIX + urlKey;
      try {
        const existing = storageKeys();
        if (existing.length >= MAX_STORAGE_STATIC && !existing.includes(fullKey)) {
          let oldestKey = existing[0], oldestAt = Infinity;
          for (const key of existing) {
            try {
              const ts = Number(JSON.parse(sessionStorageRef.getItem(key) || '{}').savedAt) || 0;
              if (ts < oldestAt) { oldestAt = ts; oldestKey = key; }
            } catch { oldestKey = key; break; }
          }
          if (oldestKey) sessionStorageRef.removeItem(oldestKey);
        }
        sessionStorageRef.setItem(fullKey, JSON.stringify({ v: 2, scope, ...entry }));
      } catch { /* QuotaExceededError or disabled storage: memory cache stays active */ }
    };

    const setBounded = (map, max, key, value) => {
      if (map.has(key)) map.delete(key); else if (map.size >= max) map.delete(map.keys().next().value);
      map.set(key, value);
    };
    const getStaticHit = (memKey, urlKey, scope) => {
      const mem = memoryStatic.get(memKey);
      if (mem) { if (now() - mem.savedAt < STATIC_TTL_MS) return mem; memoryStatic.delete(memKey); }
      const stored = readStorageStatic(urlKey, scope);
      if (stored) { setBounded(memoryStatic, MAX_MEMORY_STATIC, memKey, stored); return stored; }
      return null;
    };

    const emitOkReadText = (url, response, fromWarm) => emitRequestEvent({
      phase: 'ok', kind: 'coalesce', url, fromWarm,
      readText: () => { const c = safeClone(response); return typeof c?.text === 'function' ? c.text() : Promise.resolve(''); },
    });

    const readJsonForCache = (response, maxBytes, onEntry, onInvalid) => {
      if (!response || !response.ok || response.status !== 200 ||
          !isJsonContentType(response.headers) || typeof response.clone !== 'function') {
        onInvalid?.();
        return;
      }
      const meta = buildJsonMeta(response, now());
      let cloned;
      try { cloned = response.clone(); } catch { return; }
      cloned.text().then(text => {
        if (!text || text.length > maxBytes) { onInvalid?.(); return; }
        onEntry({ ...meta, body: text });
      }).catch(() => {});
    };

    const populateSessionCache = (epoch, response) => {
      if (epoch !== cacheEpoch) return;
      readJsonForCache(response, MAX_SMALL_BYTES, entry => {
        if (epoch !== cacheEpoch) return;
        let parsed;
        try { parsed = JSON.parse(entry.body); } catch { sessionCache = null; return; }
        if (!parsed || typeof parsed !== 'object' || parsed.ok === false ||
            (!parsed.session && !parsed.user && !parsed.expires)) {
          sessionCache = null;
          return;
        }
        const ses = parsed.session && typeof parsed.session === 'object' ? parsed.session : null;
        const expMs = (ses?.expirationDate || parsed.expires) ? Date.parse(String(ses?.expirationDate || parsed.expires)) : NaN;
        if (Number.isFinite(expMs) && expMs <= now()) { sessionCache = null; return; }
        if (sessionCache && entry.savedAt < sessionCache.savedAt) return;
        const token = typeof ses?.token === 'string' ? ses.token.trim() : '';
        const nextScope = AUTH_TOKEN_RE.test(token) ? hashScope(token) : '';
        if (nextScope && currentAuthScope && currentAuthScope !== nextScope) clearAll();
        sessionCache = entry;
        if (nextScope) {
          currentAuthScope = nextScope;
          if (!lastBackRequest || lastBackRequest.scope !== nextScope) {
            lastBackRequest = {
              scope: nextScope,
              headers: { Authorization: token, Accept: 'application/json' },
              accept: 'json',
              creds: 'same-origin',
              rawCreds: '',
            };
          }
          const pickId = v => (DIGIT_ID_RE.test(String(v ?? '')) ? String(v) : '');
          emitRequestEvent({
            phase: 'session', scope: nextScope,
            facId: pickId(ses.facilityId),
            hcpId: pickId(ses.healthCarePractitionerId),
            roleId: pickId(ses.healthCarePractitionerRoleId),
          });
        }
      }, () => { if (epoch === cacheEpoch) sessionCache = null; });
    };

    const populateStaticCache = (epoch, memKey, urlKey, scope, response) => {
      if (epoch !== cacheEpoch) return;
      readJsonForCache(response, MAX_STATIC_BYTES, entry => {
        if (epoch !== cacheEpoch) return;
        setBounded(memoryStatic, MAX_MEMORY_STATIC, memKey, entry); writeStorageStatic(urlKey, scope, entry);
      });
    };
    const populateQuotaCache = (qEpoch, memKey, response) => {
      if (qEpoch !== quotaEpoch) return;
      readJsonForCache(response, MAX_SMALL_BYTES, entry => { if (qEpoch === quotaEpoch) setBounded(memoryQuota, 8, memKey, entry); });
    };
    const settleWaiters = (entry, response) => {
      const active = entry.waiters.filter(w => !w.settled);
      for (let i = 0; i < active.length; i += 1) {
        const w = active[i]; w.settled = true; w.cleanup();
        w.resolve(i < active.length - 1 ? safeClone(response) : response);
      }
      return active.length;
    };
    const rejectWaiters = (entry, error) => {
      for (const w of entry.waiters.filter(item => !item.settled)) { w.settled = true; w.cleanup(); w.reject(error); }
    };
    const runFetch = (key, args, entry, slot) => {
      const reader = globalThis.HhrSummaryRead;
      if (!reader) return nativeFetch(...args);
      const auth = currentAuthScope, epoch = sessionEpoch;
      const current = () => inFlight.get(key) === entry && !checkDisabled();
      const sameSession = () => epoch === sessionEpoch && auth === currentAuthScope;
      const start = () => reader.start(nativeFetch, args, entry, current, getLocation, metrics, sameSession);
      if (!slot) return start();
      const path = getLocation()?.pathname, expires = slot.savedAt + WARM_TTL_MS;
      return reader.waitForBody(slot, entry, expires - now()).then(text => {
        if (!current() || !sameSession() || path !== getLocation()?.pathname) throw new DOMException('Lectura sustituida', 'AbortError');
        entry.pendingWarm = false;
        if (!text || text.length > MAX_WARM_BYTES || now() >= expires || isEmptySummaryWarm(slot.pathname, text)) return start();
        entry.fromWarm = true;
        metrics.warmedHits++;
        return buildCachedResponse({ ...slot, body: text }, ResponseCtor);
      });
    };
    const denied = res => res?.status === 401 || res?.status === 403;
    const coalesce = (flightKey, input, init, callerSignal, onFreshResponse, slot) => {
      if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));

      let entry = inFlight.get(flightKey);
      if (entry?.controller?.signal.aborted) entry = null;
      if (!entry) {
        const sharedController = typeof AbortControllerCtor === 'function' ? new AbortControllerCtor() : null;
        const fetchArgs = buildSharedFetchArgs(input, init, sharedController?.signal || null, RequestCtor);
        entry = { waiters: [], controller: sharedController };
        inFlight.set(flightKey, entry);

        const epoch = sessionEpoch;
        let underlying;
        try { underlying = runFetch(flightKey, fetchArgs, entry, slot); } catch (syncError) {
          inFlight.delete(flightKey);
          return Promise.reject(syncError);
        }

        Promise.resolve(underlying).then(
          response => {
            if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
            if (epoch === sessionEpoch && denied(response)) clearAll();
            else if (epoch === sessionEpoch && onFreshResponse) {
              try { onFreshResponse(response, entry.fromWarm); } catch { /* never break caller response */ }
            }
            settleWaiters(entry, response);
          },
          error => {
            if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
            rejectWaiters(entry, error);
          }
        );
      } else if (entry.warmOnly) {
        entry.warmOnly = false;
      } else {
        metrics.coalesced += 1;
      }

      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, settled: false, cleanup: () => {} };
        if (callerSignal && typeof callerSignal.addEventListener === 'function') {
          const onAbort = () => {
            if (waiter.settled) return;
            waiter.settled = true;
            waiter.cleanup();
            reject(abortError(callerSignal));
            if (entry.waiters.every(item => item.settled)) {
              if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
              try { entry.controller?.abort(abortError(callerSignal)); } catch { /* ignore */ }
            }
          };
          callerSignal.addEventListener('abort', onAbort, { once: true });
          waiter.cleanup = () => { try { callerSignal.removeEventListener('abort', onAbort); } catch { /* ignore */ } };
        }
        entry.waiters.push(waiter);
      });
    };

    const setWarmBufferEntry = (flightKey, entry) => {
      if (warmBuffer.has(flightKey)) deleteWarmSlot(flightKey, false);
      else if (warmBuffer.size >= MAX_WARM_ENTRIES) deleteWarmSlot(warmBuffer.keys().next().value, true);
      const remaining = Math.max(0, WARM_TTL_MS - (now() - entry.savedAt));
      entry.timer = setTimeout(() => {
        if (warmBuffer.get(flightKey) === entry) deleteWarmSlot(flightKey, true);
      }, remaining);
      entry.timer?.unref?.();
      warmBuffer.set(flightKey, entry);
    };

    const warm = (rawUrl, { tag = '', speculative = false } = {}) => {
      if (checkDisabled() || !lastBackRequest) return false;
      const loc = getLocation();
      if (AUTH_ROUTE_RE.test(String(loc?.pathname || ''))) return false;
      const baseOrigin = loc?.origin && loc.origin !== 'null' ? loc.origin : 'https://' + FRONT_HOST;
      const classified = classifyRequest(rawUrl, { method: 'GET' }, baseOrigin);
      if (classified.kind !== 'coalesce' || classified.url.hostname !== BACK_HOST) return false;
      const postSyncEnc = postSyncEncOf(classified.url);
      if (postSyncEnc && inFlightSync.has(postSyncEnc)) return false;

      const template = lastBackRequest;
      const flightKey = `get|${template.scope}|${classified.key}|${template.accept}|${template.creds}`;
      if (inFlight.has(flightKey)) return false;
      const existingWarm = warmBuffer.get(flightKey);
      if (existingWarm && now() - existingWarm.savedAt < WARM_TTL_MS) return false;
      if (existingWarm) deleteWarmSlot(flightKey, true);

      const sharedController = typeof AbortControllerCtor === 'function' ? new AbortControllerCtor() : null;
      const init = { method: 'GET', headers: { ...template.headers } };
      if (template.rawCreds) init.credentials = template.rawCreds;
      if (sharedController) init.signal = sharedController.signal;

      const epoch = sessionEpoch;
      const entry = { waiters: [], controller: sharedController, warmOnly: true, tag, postSyncEnc, speculative: Boolean(speculative) };
      inFlight.set(flightKey, entry);
      metrics.warmedLaunched += 1;

      let underlying;
      try { underlying = runFetch(flightKey, [classified.key, init], entry); } catch {
        inFlight.delete(flightKey);
        return false;
      }

      Promise.resolve(underlying).then(
        response => {
          const active = inFlight.get(flightKey) === entry;
          if (active) inFlight.delete(flightKey);
          if (epoch === sessionEpoch && denied(response)) clearAll();
          if (settleWaiters(entry, response) > 0) {
            if (epoch === sessionEpoch && response?.ok) {
              metrics.warmedHits += 1;
              emitOkReadText(classified.url, response, true);
            }
            return;
          }
          if (!active || !response || !response.ok || response.status !== 200 ||
              !isJsonContentType(response.headers)) return;
          const meta = buildJsonMeta(response, now(), { tag, postSyncEnc, speculative: entry.speculative, pathname: classified.url.pathname });
          const bodyPromise = typeof response.text === 'function' ? response.text() : null;
          if (!bodyPromise) return;
          const slot = { ...meta, pending: bodyPromise, controller: sharedController };
          setWarmBufferEntry(flightKey, slot);
          bodyPromise.then(
            text => {
              if (warmBuffer.get(flightKey) !== slot) return;
              if (!text || text.length > MAX_WARM_BYTES || isEmptySummaryWarm(classified.url.pathname, text)) {
                deleteWarmSlot(flightKey, false); return;
              }
              setWarmBufferEntry(flightKey, { ...meta, body: text });
            },
            () => { if (warmBuffer.get(flightKey) === slot) deleteWarmSlot(flightKey, false); }
          );
        },
        error => {
          if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
          rejectWaiters(entry, error);
        }
      );
      return true;
    };

    try { if (AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) clearAll(); } catch { /* ignore */ }

    const watchAuthError = pending => {
      const epoch = sessionEpoch;
      Promise.resolve(pending).then(res => {
        if (epoch === sessionEpoch && denied(res)) clearAll();
      }, () => {});
      return pending;
    };

    const wrappedFetch = function (input, init) {
      if (checkDisabled()) return nativeFetch.apply(this, arguments);
      const loc = getLocation();
      if (AUTH_ROUTE_RE.test(String(loc?.pathname || ''))) {
        clearAll();
        return nativeFetch.apply(this, arguments);
      }

      const baseOrigin = loc?.origin && loc.origin !== 'null' ? loc.origin : 'https://' + FRONT_HOST;
      const classified = classifyRequest(input, init, baseOrigin);
      if (classified.kind === 'passthrough') return nativeFetch.apply(this, arguments);

      const headers = pickOption(input, init, 'headers', null);
      const authHeader = readHeader(headers, 'authorization');
      const accept = readHeader(headers, 'accept').toLowerCase();
      const acceptKey = normalizeAcceptKey(accept);
      const creds = String(pickOption(input, init, 'credentials', '')).toLowerCase();
      const credsKey = normalizeCredsKey(creds);
      if (classified.url.hostname === BACK_HOST && authHeader) {
        const nextScope = hashScope(authHeader);
        if (currentAuthScope && currentAuthScope !== nextScope) clearAll();
        currentAuthScope = nextScope;
        if (classified.kind !== 'mutation' && classified.kind !== 'bypass' && isJsonAccept(accept) && creds !== 'omit') {
          lastBackRequest = {
            scope: nextScope, headers: clonePlainHeaders(headers), accept: acceptKey, creds: credsKey, rawCreds: creds,
          };
        }
      }

      if (classified.kind === 'mutation') {
        metrics.writesInvalidated += 1;
        invalidateReads();
        const scope = currentAuthScope, epoch = sessionEpoch;
        if (/^\/api\/auth\//i.test(classified.url.pathname)) clearAll();
        else if (/^\/api\/(?:core|login)\//i.test(classified.url.pathname)) clearStaticCaches();
        for (const listener of writeListeners) { try { listener(classified.url, classified.method); } catch { /* ignore */ } }
        const pending = watchAuthError(nativeFetch.apply(this, arguments));
        // A GET started while saving may still reflect the previous state, even after fast return to worklist.
        const settle = () => { if (epoch === sessionEpoch && scope === currentAuthScope) invalidateReads(); };
        Promise.resolve(pending).then(settle, settle);
        return pending;
      }

      if (classified.kind === 'bypass') {
        metrics.bypassed += 1;
        const epoch = sessionEpoch;
        emitRequestEvent({ phase: 'start', kind: 'bypass', url: classified.url });
        const pending = watchAuthError(nativeFetch.apply(this, arguments));
        const syncEnc = classified.url.hostname === BACK_HOST ? SYNC_ENC_PATH_RE.exec(classified.url.pathname)?.[1] : '';
        if (syncEnc) {
          const gate = openSyncGate(syncEnc, true);
          Promise.resolve(pending).then(gate.release, gate.release);
        }
        Promise.resolve(pending).then(res => {
          if (epoch === sessionEpoch && res?.ok) emitRequestEvent({ phase: 'ok', kind: 'bypass', url: classified.url });
        }, () => {});
        return pending;
      }

      const callerSignal = pickOption(input, init, 'signal', null);
      const scope = authHeader ? hashScope(authHeader) : (currentAuthScope || 'anon');
      const epoch = cacheEpoch;

      const serveCachedOrCoalesce = (hit, metricKey, flightKey, onFresh) => {
        if (hit) {
          if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));
          metrics[metricKey] += 1;
          return Promise.resolve(buildCachedResponse(hit, ResponseCtor));
        }
        return coalesce(flightKey, input, init, callerSignal, onFresh);
      };

      if (classified.kind === 'session') {
        const hit = creds !== 'omit' && isJsonAccept(accept) && sessionCache && now() - sessionCache.savedAt < SESSION_TTL_MS ? sessionCache : null;
        return serveCachedOrCoalesce(hit, 'sessionHits', `session|${classified.key}|${acceptKey}|${credsKey}`,
          creds !== 'omit' ? res => populateSessionCache(epoch, res) : null);
      }

      if (classified.kind === 'static' || classified.kind === 'quota') {
        const isStatic = classified.kind === 'static';
        if (isStatic) emitRequestEvent({ phase: 'start', kind: 'static', url: classified.url });
        const canCache = Boolean(authHeader) && isJsonAccept(accept);
        const memKey = `${scope}|${classified.key}|${acceptKey}`;
        let hit = null;
        if (canCache) {
          if (isStatic) hit = getStaticHit(memKey, classified.key, scope);
          else {
            const q = memoryQuota.get(memKey);
            if (q && now() - q.savedAt < QUOTA_TTL_MS) hit = q;
            else if (q) memoryQuota.delete(memKey);
          }
        }
        const qEpoch = quotaEpoch;
        const onFresh = !canCache ? null : isStatic
          ? res => populateStaticCache(epoch, memKey, classified.key, scope, res)
          : res => populateQuotaCache(qEpoch, memKey, res);
        return serveCachedOrCoalesce(hit, 'staticHits', `${classified.kind}|${memKey}|${credsKey}`, onFresh);
      }

      // classified.kind === 'coalesce': one-shot warm-up buffer hit, then in-flight deduplication (TTL = 0 ms).
      const flightKey = `get|${scope}|${classified.key}|${acceptKey}|${credsKey}`;
      emitRequestEvent({ phase: 'start', kind: 'coalesce', url: classified.url });
      if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));
      const summaryEnc = postSyncEncOf(classified.url);
      const activeSync = summaryEnc ? inFlightSync.get(summaryEnc) : null;
      const onFreshCoalesce = (res, fromWarm = false) => { if (res?.ok) emitOkReadText(classified.url, res, fromWarm); };
      if (activeSync) {
        deleteWarmSlot(flightKey, true);
        return waitSync(activeSync.promise, callerSignal).then(() => coalesce(flightKey, input, init, callerSignal, onFreshCoalesce, null));
      }
      let slot = deleteWarmSlot(flightKey, false);
      if (slot) {
        const emptyBody = typeof slot.body === 'string' && isEmptySummaryWarm(classified.url.pathname, slot.body);
        if (now() - slot.savedAt >= WARM_TTL_MS || emptyBody) {
          slot.controller?.abort();
          slot = null;
        } else if (typeof slot.body === 'string') {
          metrics.warmedHits += 1;
          emitRequestEvent({ phase: 'ok', kind: 'coalesce', url: classified.url, fromWarm: true, bodyText: slot.body });
          return Promise.resolve(buildCachedResponse(slot, ResponseCtor));
        }
      }
      return coalesce(flightKey, input, init, callerSignal, onFreshCoalesce, slot);
    };

    const onWrite = addListener(writeListeners), onRequestEvent = addListener(requestListeners);
    const stats = () => Object.freeze({
      enabled: !checkDisabled(), ...metrics,
      staticEntries: memoryStatic.size, warmEntries: warmBuffer.size, inFlight: inFlight.size,
    });
    return Object.freeze({
      fetch: wrappedFetch, clear: clearAll, clearWarm, warm, armSyncGate, stats,
      authScope: () => currentAuthScope, onWrite, onRequestEvent,
    });
  }

  let activeInstance = null;
  const page = globalThis.window;
  const localRef = (() => { try { return page?.localStorage || null; } catch { return null; } })();
  if (localRef?.getItem?.(ORIGINAL_FLAG) !== '1' && page && typeof page.fetch === 'function' &&
      RAYEN_HOST_RE.test(String(page.location?.hostname || ''))) {
    activeInstance = createOptimizer({
      nativeFetch: page.fetch.bind(page), getLocation: () => page.location, localStorageRef: localRef,
      sessionStorageRef: (() => { try { return page.sessionStorage; } catch { return null; } })(),
      ResponseCtor: page.Response, RequestCtor: page.Request, AbortControllerCtor: page.AbortController,
    });
    page.fetch = activeInstance.fetch;
    if (String(page.location?.hostname || '') === FRONT_HOST && activeInstance.stats().enabled) {
      try { ensureBackendPreconnect(page.document); } catch { /* never break page load */ }
    }
  }

  const EMPTY_STATS = Object.freeze({ enabled: false, ...emptyMetrics(), staticEntries: 0, warmEntries: 0, inFlight: 0 });
  globalThis.HhrEloisaNetOptimizer = Object.freeze({
    SESSION_TTL_MS, STATIC_TTL_MS, QUOTA_TTL_MS, WARM_TTL_MS,
    classifyRequest, createOptimizer, ensureBackendPreconnect,
    stats: () => (activeInstance ? activeInstance.stats() : EMPTY_STATS),
    authScope: () => (activeInstance ? activeInstance.authScope() : ''),
    clear: () => { activeInstance?.clear(); },
    clearWarm: (keepTag, opts) => { activeInstance?.clearWarm(keepTag, opts); },
    warm: (url, opts) => (activeInstance ? activeInstance.warm(url, opts) : false),
    armSyncGate: encId => (activeInstance ? activeInstance.armSyncGate(encId) : false),
    onWrite: listener => (activeInstance ? activeInstance.onWrite(listener) : () => {}),
    onRequestEvent: listener => (activeInstance ? activeInstance.onRequestEvent(listener) : () => {}),
  });
})();
