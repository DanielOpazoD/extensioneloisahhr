/**
 * Eloísa network optimizer (MAIN world, document_start).
 *
 * Cuts provably wasted Rayen API traffic without ever serving stale clinical data:
 *  1. In-flight GET coalescing (TTL = 0 ms) across identical concurrent API calls
 *     (4/4 duplicated Plan de tratamiento queries, 3x core/setting, 3x claim/getAllInApp,
 *     7x boot auth/session bursts) with per-caller AbortSignal isolation and synchronous
 *     Response.clone() fan-out.
 *  2. Session-scoped cache (memory + tab sessionStorage, 10 min TTL) strictly for
 *     verified non-PHI static facility/role catalogs (never patient/encounter data).
 *  3. Memory-only 2 min cache for facility blob quota (`evolutionaryfileblob/getTotalUsed`,
 *     1.6-2.7 s per chart), invalidated immediately on any backend write.
 *  4. Memory-only 4 s micro-cache for GET /api/auth/session, strictly bypassing
 *     `cache: 'no-store' | 'reload'` so authoritative checks hit the live server.
 *
 * Fully reversible via the «Eloísa original» switch (`hhr-eloisa-original` = '1').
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
  const MAX_STATIC_BYTES = 256 * 1024;
  const MAX_SMALL_BYTES = 64 * 1024;
  const MAX_MEMORY_STATIC = 32;
  const MAX_STORAGE_STATIC = 24;
  const STORAGE_PREFIX = 'hhr-eloisa-static-v1:';

  // Endpoints with verb-like side-effect names are never coalesced or cached, even over GET.
  const SIDE_EFFECT_PATH_RE =
    /\/(?:sync|discard\w*|save\w*|confirm\w*|update\w*|delete\w*|create\w*|logout|signout)(?:\/|$)/i;
  const SETTER_PATH_RE = /\/set[A-Z]\w*(?:\/|$)/; // Case-sensitive: skips /setPhysicalFormsCache, keeps /setting.
  const BINARY_PATH_RE = /(?:\/(?:pdf|download|report)\b|ReportServer|\.pdf$)/i;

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
      if (typeof headers === 'object') {
        const key = Object.keys(headers).find(k => k.toLowerCase() === target);
        return key ? String(headers[key] || '') : '';
      }
    } catch { /* ignore unreadable header bags */ }
    return '';
  }

  const pickOption = (input, init, key, fallback = '') => {
    if (init && key in init && init[key] !== undefined) return init[key];
    if (input && typeof input === 'object' && key in input && input[key] !== undefined) return input[key];
    return fallback;
  };
  const resolveRawUrl = input =>
    typeof input === 'string' ? input : (input instanceof URL ? input.href : String(input?.url || ''));
  const isJsonAccept = accept => !accept || accept.includes('json') || accept.includes('*/*');
  const isJsonContentType = headers => {
    const ct = readHeader(headers, 'content-type').toLowerCase();
    return ct.includes('application/json') || ct.includes('+json');
  };
  const safeClone = res => {
    if (res && typeof res.clone === 'function') { try { return res.clone(); } catch { return res; } }
    return res;
  };
  const buildCachedResponse = (entry, ResponseCtor) => new ResponseCtor(entry.body, {
    status: entry.status,
    statusText: entry.statusText || 'OK',
    headers: entry.headers || { 'content-type': 'application/json' },
  });

  function abortError(signal) {
    if (signal && signal.reason !== undefined) return signal.reason;
    try { return new DOMException('The operation was aborted.', 'AbortError'); } catch {
      const err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      return err;
    }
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

  function buildSharedFetchArgs(input, init, sharedSignal, RequestCtor) {
    if (typeof input === 'string' || input instanceof URL) {
      if (!init && !sharedSignal) return [input];
      const nextInit = init ? { ...init } : {};
      if (sharedSignal) nextInit.signal = sharedSignal;
      else delete nextInit.signal;
      return [input, nextInit];
    }
    if (input && typeof input === 'object' && typeof RequestCtor === 'function' && input instanceof RequestCtor) {
      if (!sharedSignal && !init?.signal && !input.signal) return init ? [input, init] : [input];
      const nextInit = init ? { ...init } : {};
      if (sharedSignal) nextInit.signal = sharedSignal;
      else delete nextInit.signal;
      try { return [new RequestCtor(input, nextInit)]; } catch { return [input.url, nextInit]; }
    }
    return init !== undefined ? [input, init] : [input];
  }

  /** Creates an isolated optimizer instance bound to the given runtime dependencies. */
  function createOptimizer({
    nativeFetch,
    getLocation = () => globalThis.location,
    localStorageRef = null,
    sessionStorageRef = null,
    now = () => Date.now(),
    ResponseCtor = globalThis.Response,
    RequestCtor = globalThis.Request,
    AbortControllerCtor = globalThis.AbortController,
    isDisabled = null,
  }) {
    const inFlight = new Map();
    const memoryStatic = new Map();
    const memoryQuota = new Map();
    const writeListeners = new Set();
    let sessionCache = null;
    let currentAuthScope = '';
    let cacheEpoch = 0;
    let quotaEpoch = 0;
    const metrics = { coalesced: 0, staticHits: 0, sessionHits: 0, bypassed: 0, writesInvalidated: 0 };

    const checkDisabled = () => {
      if (typeof isDisabled === 'function') return Boolean(isDisabled());
      try { return localStorageRef?.getItem(ORIGINAL_FLAG) === '1'; } catch { return false; }
    };

    const storageKeys = () => {
      const keys = [];
      if (!sessionStorageRef) return keys;
      try {
        for (let i = 0; i < sessionStorageRef.length; i += 1) {
          const key = sessionStorageRef.key(i);
          if (key && key.startsWith(STORAGE_PREFIX)) keys.push(key);
        }
      } catch { /* ignore inaccessible storage */ }
      return keys;
    };

    const clearStorageStatic = () => {
      for (const key of storageKeys()) { try { sessionStorageRef.removeItem(key); } catch { /* ignore */ } }
    };
    const clearStaticCaches = () => { cacheEpoch += 1; memoryStatic.clear(); clearStorageStatic(); };
    const clearAll = () => {
      cacheEpoch += 1;
      quotaEpoch += 1;
      inFlight.clear();
      sessionCache = null;
      memoryStatic.clear();
      memoryQuota.clear();
      clearStorageStatic();
    };

    const readStorageStatic = urlKey => {
      if (!sessionStorageRef) return null;
      const fullKey = STORAGE_PREFIX + urlKey;
      try {
        const raw = sessionStorageRef.getItem(fullKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== 1 || typeof parsed.body !== 'string' ||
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

    const writeStorageStatic = (urlKey, entry) => {
      if (!sessionStorageRef) return;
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
        sessionStorageRef.setItem(fullKey, JSON.stringify({ v: 1, ...entry }));
      } catch { /* QuotaExceededError or disabled storage: memory cache stays active */ }
    };

    const setMemoryStatic = (memKey, entry) => {
      if (memoryStatic.has(memKey)) memoryStatic.delete(memKey);
      else if (memoryStatic.size >= MAX_MEMORY_STATIC) memoryStatic.delete(memoryStatic.keys().next().value);
      memoryStatic.set(memKey, entry);
    };

    const getStaticHit = (memKey, urlKey) => {
      const mem = memoryStatic.get(memKey);
      if (mem) {
        if (now() - mem.savedAt < STATIC_TTL_MS) return mem;
        memoryStatic.delete(memKey);
      }
      const stored = readStorageStatic(urlKey);
      if (stored) { setMemoryStatic(memKey, stored); return stored; }
      return null;
    };

    const readJsonForCache = (response, maxBytes, onEntry, onInvalid) => {
      if (!response || !response.ok || response.status !== 200 ||
          !isJsonContentType(response.headers) || typeof response.clone !== 'function') {
        onInvalid?.();
        return;
      }
      const savedAt = now();
      const ct = readHeader(response.headers, 'content-type');
      const meta = {
        status: response.status,
        statusText: response.statusText || 'OK',
        headers: ct ? { 'content-type': ct } : {},
        savedAt,
      };
      let cloned;
      try { cloned = response.clone(); } catch { return; }
      cloned.text().then(text => {
        if (!text || text.length > maxBytes) { onInvalid?.(); return; }
        onEntry({ ...meta, body: text });
      }).catch(() => {});
    };

    const populateSessionCache = (epoch, response) => {
      if (epoch !== cacheEpoch) return;
      readJsonForCache(
        response,
        MAX_SMALL_BYTES,
        entry => {
          if (epoch !== cacheEpoch) return;
          let parsed;
          try { parsed = JSON.parse(entry.body); } catch { sessionCache = null; return; }
          if (!parsed || typeof parsed !== 'object' || parsed.ok === false ||
              (!parsed.session && !parsed.user && !parsed.expires)) {
            sessionCache = null;
            return;
          }
          if (!sessionCache || entry.savedAt >= sessionCache.savedAt) sessionCache = entry;
        },
        () => { if (epoch === cacheEpoch) sessionCache = null; }
      );
    };

    const populateStaticCache = (epoch, memKey, urlKey, response) => {
      if (epoch !== cacheEpoch) return;
      readJsonForCache(response, MAX_STATIC_BYTES, entry => {
        if (epoch !== cacheEpoch) return;
        setMemoryStatic(memKey, entry);
        writeStorageStatic(urlKey, entry);
      });
    };

    const populateQuotaCache = (qEpoch, memKey, response) => {
      if (qEpoch !== quotaEpoch) return;
      readJsonForCache(response, MAX_SMALL_BYTES, entry => {
        if (qEpoch !== quotaEpoch) return;
        if (memoryQuota.size >= 8 && !memoryQuota.has(memKey)) {
          memoryQuota.delete(memoryQuota.keys().next().value);
        }
        memoryQuota.set(memKey, entry);
      });
    };

    const coalesce = (flightKey, input, init, callerSignal, onFreshResponse) => {
      if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));

      let entry = inFlight.get(flightKey);
      if (!entry) {
        const sharedController = typeof AbortControllerCtor === 'function' ? new AbortControllerCtor() : null;
        const fetchArgs = buildSharedFetchArgs(input, init, sharedController?.signal || null, RequestCtor);
        entry = { waiters: [], controller: sharedController };
        inFlight.set(flightKey, entry);

        let underlying;
        try { underlying = nativeFetch(...fetchArgs); } catch (syncError) {
          inFlight.delete(flightKey);
          return Promise.reject(syncError);
        }

        Promise.resolve(underlying).then(
          response => {
            if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
            if (response && (response.status === 401 || response.status === 403)) clearAll();
            else if (typeof onFreshResponse === 'function') {
              try { onFreshResponse(response); } catch { /* never break caller response */ }
            }
            const active = entry.waiters.filter(w => !w.settled);
            for (let i = 0; i < active.length; i += 1) {
              const waiter = active[i];
              waiter.settled = true;
              waiter.cleanup();
              waiter.resolve(i < active.length - 1 ? safeClone(response) : response);
            }
          },
          error => {
            if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
            for (const waiter of entry.waiters.filter(w => !w.settled)) {
              waiter.settled = true;
              waiter.cleanup();
              waiter.reject(error);
            }
          }
        );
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

    try { if (AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) clearAll(); } catch { /* ignore */ }

    const watchAuthError = pending => {
      Promise.resolve(pending).then(res => {
        if (res && (res.status === 401 || res.status === 403)) clearAll();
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
      if (classified.url.hostname === BACK_HOST && authHeader) {
        const nextScope = hashScope(authHeader);
        if (currentAuthScope && currentAuthScope !== nextScope) clearAll();
        currentAuthScope = nextScope;
      }

      if (classified.kind === 'mutation') {
        metrics.writesInvalidated += 1;
        quotaEpoch += 1;
        memoryQuota.clear();
        if (/^\/api\/auth\//i.test(classified.url.pathname)) clearAll();
        else if (/^\/api\/(?:core|login)\//i.test(classified.url.pathname)) clearStaticCaches();
        for (const listener of writeListeners) {
          try { listener(classified.url, classified.method); } catch { /* ignore */ }
        }
        return watchAuthError(nativeFetch.apply(this, arguments));
      }

      if (classified.kind === 'bypass') {
        metrics.bypassed += 1;
        return watchAuthError(nativeFetch.apply(this, arguments));
      }

      const callerSignal = pickOption(input, init, 'signal', null);
      const accept = readHeader(headers, 'accept').toLowerCase();
      const creds = String(pickOption(input, init, 'credentials', '')).toLowerCase();
      const scope = authHeader ? hashScope(authHeader) : (currentAuthScope || 'anon');
      const epoch = cacheEpoch;

      if (classified.kind === 'session') {
        if (creds !== 'omit' && isJsonAccept(accept) && sessionCache && now() - sessionCache.savedAt < SESSION_TTL_MS) {
          if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));
          metrics.sessionHits += 1;
          return Promise.resolve(buildCachedResponse(sessionCache, ResponseCtor));
        }
        const onFresh = creds !== 'omit' ? res => populateSessionCache(epoch, res) : null;
        return coalesce(`session|${classified.key}|${accept}|${creds}`, input, init, callerSignal, onFresh);
      }

      if (classified.kind === 'static') {
        const canCache = Boolean(authHeader) && isJsonAccept(accept);
        const memKey = `${scope}|${classified.key}|${accept}`;
        if (canCache) {
          const hit = getStaticHit(memKey, classified.key);
          if (hit) {
            if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));
            metrics.staticHits += 1;
            return Promise.resolve(buildCachedResponse(hit, ResponseCtor));
          }
        }
        const onFresh = canCache ? res => populateStaticCache(epoch, memKey, classified.key, res) : null;
        return coalesce(`static|${memKey}|${creds}`, input, init, callerSignal, onFresh);
      }

      if (classified.kind === 'quota') {
        const canCache = Boolean(authHeader) && isJsonAccept(accept);
        const memKey = `${scope}|${classified.key}|${accept}`;
        if (canCache) {
          const hit = memoryQuota.get(memKey);
          if (hit && now() - hit.savedAt < QUOTA_TTL_MS) {
            if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));
            metrics.staticHits += 1;
            return Promise.resolve(buildCachedResponse(hit, ResponseCtor));
          }
          if (hit) memoryQuota.delete(memKey);
        }
        const qEpoch = quotaEpoch;
        const onFresh = canCache ? res => populateQuotaCache(qEpoch, memKey, res) : null;
        return coalesce(`quota|${memKey}|${creds}`, input, init, callerSignal, onFresh);
      }

      // classified.kind === 'coalesce': pure in-flight deduplication (TTL = 0 ms).
      return coalesce(`get|${scope}|${classified.key}|${accept}|${creds}`, input, init, callerSignal, null);
    };

    const onWrite = listener => {
      if (typeof listener !== 'function') return () => {};
      writeListeners.add(listener);
      return () => writeListeners.delete(listener);
    };

    const stats = () => Object.freeze({
      enabled: !checkDisabled(),
      coalesced: metrics.coalesced,
      staticHits: metrics.staticHits,
      sessionHits: metrics.sessionHits,
      bypassed: metrics.bypassed,
      writesInvalidated: metrics.writesInvalidated,
      staticEntries: memoryStatic.size,
      inFlight: inFlight.size,
    });

    return Object.freeze({ fetch: wrappedFetch, clear: clearAll, stats, onWrite });
  }

  let activeInstance = null;
  const page = globalThis.window;
  if (page && typeof page.fetch === 'function' && RAYEN_HOST_RE.test(String(page.location?.hostname || ''))) {
    const nativeFetch = page.fetch.bind(page);
    activeInstance = createOptimizer({
      nativeFetch,
      getLocation: () => page.location,
      localStorageRef: (() => { try { return page.localStorage; } catch { return null; } })(),
      sessionStorageRef: (() => { try { return page.sessionStorage; } catch { return null; } })(),
      ResponseCtor: page.Response,
      RequestCtor: page.Request,
      AbortControllerCtor: page.AbortController,
    });
    page.fetch = activeInstance.fetch;
  }

  globalThis.HhrEloisaNetOptimizer = Object.freeze({
    SESSION_TTL_MS,
    STATIC_TTL_MS,
    QUOTA_TTL_MS,
    classifyRequest,
    createOptimizer,
    stats: () => activeInstance ? activeInstance.stats() : Object.freeze({
      enabled: false, coalesced: 0, staticHits: 0, sessionHits: 0,
      bypassed: 0, writesInvalidated: 0, staticEntries: 0, inFlight: 0,
    }),
    clear: () => { activeInstance?.clear(); },
    onWrite: listener => activeInstance ? activeInstance.onWrite(listener) : () => {},
  });
})();
