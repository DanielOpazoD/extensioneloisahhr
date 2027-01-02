/**
 * Eloísa network optimizer (MAIN world, document_start).
 *
 * Share identical GETs in flight with per-caller cancellation. No clinical response cache.
 * Static catalogs, quota and auth session use separate scoped caches. OFF bypasses all of them.
 */
(() => {
  'use strict';
  if (globalThis.HhrEloisaNetOptimizer) return;

  const {
    RAYEN_HOST_RE, FRONT_HOST, BACK_HOST, AUTH_ROUTE_RE, SYNC_ENC_PATH_RE, SYNC_WAIT_CAP_MS, STATIC_TTL_MS,
    postSyncEncOf, targetEncOf, pathEpisodeOf, routeStillMatches, isEntrySummaryPath, isSummaryWarmPath, isEmptySummaryWarm, waitSync, hashScope,
    readHeader, cloneReadHeaders, pickOption, isJsonAccept, normalizeAcceptKey, normalizeCredsKey,
    isJsonContentType, ensureBackendPreconnect, safeClone, buildCachedResponse, abortError, classifyRequest,
    buildSharedFetchArgs, buildJsonMeta, emptyMetrics, addListener, createStaticStorage,
  } = globalThis.HhrSummaryRead.net;
  const ORIGINAL_FLAG = 'hhr-eloisa-original';
  const SESSION_TTL_MS = 4_000;
  const QUOTA_TTL_MS = 2 * 60 * 1000;
  const WARM_TTL_MS = 6_000;
  const MAX_STATIC_BYTES = 256 * 1024;
  const MAX_WARM_BYTES = 512 * 1024;
  const MAX_SMALL_BYTES = 64 * 1024;
  const MAX_MEMORY_STATIC = 32;
  const MAX_WARM_ENTRIES = 48;
  const AUTH_TOKEN_RE = /^(?:HSP|Bearer)\s+\S+/i;
  const DIGIT_ID_RE = /^\d{1,12}$/;

  /** Creates an isolated optimizer instance bound to the given runtime dependencies. */
  function createOptimizer({
    nativeFetch, getLocation = () => globalThis.location, localStorageRef = null, sessionStorageRef = null,
    now = () => Date.now(), ResponseCtor = globalThis.Response, RequestCtor = globalThis.Request,
    AbortControllerCtor = globalThis.AbortController, isDisabled = null,
  }) {
    const inFlight = new Map(), memoryStatic = new Map(), memoryQuota = new Map(), warmBuffer = new Map(), inFlightSync = new Map();
    const waitingOnSync = new Map(), promotedWarmControllers = new Set(), writeListeners = new Set(), requestListeners = new Set();
    let sessionCache = null, currentAuthScope = '', lastBackRequest = null;
    let sessionEpoch = 0, cacheEpoch = 0, quotaEpoch = 0, mutationEpoch = 0, pendingTargetEnc = '', pendingTargetUntil = 0;
    const metrics = emptyMetrics();
    const trackSyncWaiter = (flightKey, delta) => {
      const next = (waitingOnSync.get(flightKey) || 0) + delta;
      if (next > 0) waitingOnSync.set(flightKey, next);
      else waitingOnSync.delete(flightKey);
    };
    const markPendingTarget = (encId, ttlMs) => {
      if (!/^[1-9]\d{0,15}$/.test(String(encId || ''))) return;
      pendingTargetEnc = String(encId);
      pendingTargetUntil = now() + ttlMs;
    };
    const activePendingEnc = () => {
      if (!pendingTargetEnc) return '';
      const curPath = String(getLocation()?.pathname || '');
      if (now() >= pendingTargetUntil || AUTH_ROUTE_RE.test(curPath) || pathEpisodeOf(curPath) === pendingTargetEnc) {
        pendingTargetEnc = ''; pendingTargetUntil = 0;
        return '';
      }
      return pendingTargetEnc;
    };

    const emitRequestEvent = event => { for (const fn of requestListeners) { try { fn(event); } catch { /* ignore */ } } };
    const checkDisabled = () => (typeof isDisabled === 'function' ? Boolean(isDisabled()) : (() => {
      try { return localStorageRef?.getItem(ORIGINAL_FLAG) === '1'; } catch { return false; }
    })());
    const staticStore = createStaticStorage(sessionStorageRef, now);
    const clearStorageStatic = staticStore.clear;
    const readStorageStatic = staticStore.read;
    const writeStorageStatic = staticStore.write;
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
      if (!speculativeOnly) {
        for (const item of [...promotedWarmControllers]) {
          if (keepTag && item.tag === keepTag) continue;
          promotedWarmControllers.delete(item);
          try { item.controller?.abort(); } catch { /* ignore */ }
        }
      }
      for (const [key, entry] of [...inFlight.entries()]) {
        // Iron invariant (DEC-218): never abort or delete a real caller's inFlight entry on warm invalidation.
        // If a real caller is reading a warm stream, cancel only the speculative slot so runFetch falls back cleanly.
        if (entry.pendingWarm && !speculativeOnly) {
          if (keepTag && entry.tag === keepTag) continue;
          try { entry.pendingSlot?.controller?.abort(); } catch { /* ignore */ }
          continue;
        }
        if (!entry.warmOnly) continue;
        if (speculativeOnly && !entry.speculative) continue;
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
      quotaEpoch += 1; mutationEpoch += 1; memoryQuota.clear(); clearWarm();
    };
    const releaseSyncGates = () => { for (const gate of inFlightSync.values()) gate.forceRelease(); inFlightSync.clear(); };
    const detachPreSyncForEnc = encId => {
      for (const [key, item] of [...warmBuffer.entries()]) if (item.postSyncEnc === encId) deleteWarmSlot(key, true);
      for (const [key, entry] of [...inFlight.entries()]) {
        if (entry.postSyncEnc !== encId) continue;
        if (entry.warmOnly) { inFlight.delete(key); try { entry.controller?.abort(); } catch { /* ignore */ } }
        else if (entry.pendingWarm) { try { entry.pendingSlot?.controller?.abort(); } catch { /* ignore */ } }
        else if (!entry.afterSync) inFlight.delete(key);
      }
    };
    // Passive gate opened only when Eloísa itself starts GET /api/encounter/sync/:id (DEC-218).
    const openSyncGate = encId => {
      detachPreSyncForEnc(encId);
      markPendingTarget(encId, SYNC_WAIT_CAP_MS);
      const existing = inFlightSync.get(encId);
      if (existing) {
        existing.activeCount += 1;
        clearTimeout(existing.timer);
        existing.timer = setTimeout(existing.forceRelease, SYNC_WAIT_CAP_MS);
        return existing;
      }
      let resolveGate;
      const gate = {
        promise: new Promise(r => { resolveGate = r; }),
        activeCount: 1, timer: 0, forceRelease: () => {}, release: () => {},
      };
      gate.forceRelease = () => {
        clearTimeout(gate.timer);
        gate.activeCount = 0;
        if (inFlightSync.get(encId) === gate) inFlightSync.delete(encId);
        resolveGate();
      };
      gate.release = () => {
        if (gate.activeCount > 1) { gate.activeCount -= 1; return; }
        gate.forceRelease();
      };
      gate.timer = setTimeout(gate.forceRelease, SYNC_WAIT_CAP_MS);
      inFlightSync.set(encId, gate);
      return gate;
    };
    // Speculative pre-sync parking was retired in DEC-218; retain only the target hint for pre-commit 5xx retry scope.
    const armSyncGate = encId => {
      const id = String(encId || '');
      if (checkDisabled() || !/^[1-9]\d{0,15}$/.test(id)) return false;
      markPendingTarget(id, SYNC_WAIT_CAP_MS);
      return true;
    };
    const clearAll = () => {
      sessionEpoch += 1; cacheEpoch += 1; quotaEpoch += 1; mutationEpoch += 1;
      pendingTargetEnc = ''; pendingTargetUntil = 0;
      clearWarm(); releaseSyncGates();
      for (const entry of inFlight.values()) entry.recovery?.abort();
      inFlight.clear(); sessionCache = lastBackRequest = null;
      memoryStatic.clear(); memoryQuota.clear(); clearStorageStatic();
      emitRequestEvent({ phase: 'clear' });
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
    const isWarmDeliveryValid = (entry, epoch, { checkMutation = false } = {}) => {
      if (epoch !== sessionEpoch) return false;
      if (checkMutation && entry.mutationEpoch != null && entry.mutationEpoch !== mutationEpoch) return false;
      const curPath = String(getLocation()?.pathname || '');
      if (AUTH_ROUTE_RE.test(curPath)) return false;
      const req = entry.realReq;
      return !req || (req.epoch === sessionEpoch &&
        (!req.scope || !currentAuthScope || req.scope === currentAuthScope) &&
        routeStillMatches(req.path, req.targetEnc, curPath));
    };
    const readBoundedWarmBody = (slot, entry, remaining) => {
      const reader = globalThis.HhrSummaryRead;
      return reader?.waitForBody ? reader.waitForBody(slot, entry, Math.max(0, remaining)) : Promise.resolve(slot.pending).catch(() => null);
    };
    const runFetch = (key, args, entry, slot) => {
      const reader = globalThis.HhrSummaryRead;
      if (!reader) return nativeFetch(...args);
      const auth = currentAuthScope, epoch = sessionEpoch;
      const current = () => inFlight.get(key) === entry && !checkDisabled();
      const sameSession = () => epoch === sessionEpoch && auth === currentAuthScope;
      const start = () => reader.start(nativeFetch, args, entry, current, getLocation, metrics, sameSession, activePendingEnc);
      if (!slot) return start();
      const path = String(getLocation()?.pathname || ''), expires = slot.savedAt + WARM_TTL_MS;
      const slotTargetEnc = slot.targetEnc || slot.postSyncEnc || entry.targetEnc || '';
      return readBoundedWarmBody(slot, entry, expires - now()).then(text => {
        entry.pendingWarm = false;
        const curPath = String(getLocation()?.pathname || '');
        if (!sameSession() || AUTH_ROUTE_RE.test(curPath) || !routeStillMatches(path, slotTargetEnc, curPath)) {
          throw new DOMException('Lectura sustituida', 'AbortError');
        }
        if (current() && text && text.length <= MAX_WARM_BYTES && now() < expires) {
          if (!isEmptySummaryWarm(slot.pathname, text)) {
            entry.fromWarm = true;
            metrics.warmedHits++;
            return buildCachedResponse({ ...slot, body: text }, ResponseCtor);
          }
          metrics.warmEmptyDropped += 1;
        }
        metrics.warmFallbacks += 1;
        return current() ? start() : nativeFetch(...args);
      });
    };
    // Only 401 signals an expired/invalidated session; 403 is per-card RBAC and must never abort sibling reads (DEC-218).
    const unauthorized = res => res?.status === 401;
    const coalesce = (flightKey, input, init, callerSignal, onFreshResponse, slot, meta = null) => {
      if (callerSignal?.aborted) return Promise.reject(abortError(callerSignal));

      let entry = inFlight.get(flightKey);
      if (entry?.controller?.signal.aborted) entry = null;
      if (!entry) {
        const sharedController = typeof AbortControllerCtor === 'function' ? new AbortControllerCtor() : null;
        const fetchArgs = buildSharedFetchArgs(input, init, sharedController?.signal || null, RequestCtor);
        entry = {
          waiters: [], controller: sharedController,
          postSyncEnc: meta?.postSyncEnc || '', afterSync: Boolean(meta?.afterSync), targetEnc: meta?.targetEnc || '',
        };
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
            if (epoch === sessionEpoch && unauthorized(response)) clearAll();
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
      } else if (entry.warmOnly || (entry.speculativeWarm && !entry.realReq)) {
        entry.warmOnly = false;
        entry.speculative = false;
        if (!entry.realReq) {
          entry.realReq = {
            input, init, onFreshResponse, epoch: sessionEpoch, scope: currentAuthScope,
            path: String(getLocation()?.pathname || ''),
            targetEnc: meta?.targetEnc || entry.targetEnc || entry.postSyncEnc || '',
          };
        }
      } else {
        metrics.coalesced += 1;
      }

      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, signal: callerSignal || null, settled: false, cleanup: () => {} };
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

    const fallbackSpeculativeWaiters = (flightKey, entry, fallbackError = null) => {
      const activeWaiters = entry.waiters.filter(w => !w.settled);
      if (!activeWaiters.length) return;
      const req = entry.realReq;
      const curPath = String(getLocation()?.pathname || '');
      if (!req || AUTH_ROUTE_RE.test(curPath) || !routeStillMatches(req.path, req.targetEnc, curPath)) {
        rejectWaiters(entry, fallbackError || abortError(null));
        return;
      }
      metrics.warmFallbacks += 1;
      if (checkDisabled() || req.epoch !== sessionEpoch) {
        Promise.resolve(nativeFetch(req.input, req.init)).then(
          res => settleWaiters(entry, res),
          err => rejectWaiters(entry, err)
        );
        return;
      }
      const meta = { postSyncEnc: entry.postSyncEnc, afterSync: entry.afterSync, targetEnc: req.targetEnc };
      for (const w of activeWaiters) {
        w.settled = true;
        w.cleanup();
        if (w.signal?.aborted) { w.reject(abortError(w.signal)); continue; }
        coalesce(flightKey, req.input, req.init, w.signal, req.onFreshResponse, null, meta).then(w.resolve, w.reject);
      }
    };
    const settlePromotedWarm = (flightKey, entry, classified, response, epoch, sharedController) => {
      if (!response || !response.ok || response.status !== 200) {
        fallbackSpeculativeWaiters(flightKey, entry);
        return;
      }
      const isSummaryPath = isSummaryWarmPath(classified.url.pathname);
      if (!isWarmDeliveryValid(entry, epoch, { checkMutation: isSummaryPath })) { fallbackSpeculativeWaiters(flightKey, entry); return; }
      if (isSummaryPath && !isJsonContentType(response.headers)) {
        fallbackSpeculativeWaiters(flightKey, entry);
        return;
      }
      const deliver = res => {
        if (!isWarmDeliveryValid(entry, epoch, { checkMutation: isSummaryPath })) { fallbackSpeculativeWaiters(flightKey, entry); return; }
        if (settleWaiters(entry, res) > 0) {
          metrics.warmedHits += 1;
          emitOkReadText(classified.url, res, true);
        }
      };
      if (!isSummaryPath || typeof response.text !== 'function') { deliver(response); return; }
      const meta = buildJsonMeta(response, now(), {
        tag: entry.tag, postSyncEnc: entry.postSyncEnc, targetEnc: entry.targetEnc, pathname: classified.url.pathname,
      });
      const slot = { ...meta, pending: response.text(), controller: sharedController };
      const tracked = sharedController ? { controller: sharedController, tag: entry.tag } : null;
      if (tracked) promotedWarmControllers.add(tracked);
      readBoundedWarmBody(slot, entry, WARM_TTL_MS).then(text => {
        if (tracked) promotedWarmControllers.delete(tracked);
        entry.pendingWarm = false;
        if (!isWarmDeliveryValid(entry, epoch, { checkMutation: true })) { fallbackSpeculativeWaiters(flightKey, entry); return; }
        if (text == null) { fallbackSpeculativeWaiters(flightKey, entry); return; }
        if (isEmptySummaryWarm(classified.url.pathname, text)) {
          metrics.warmEmptyDropped += 1;
          fallbackSpeculativeWaiters(flightKey, entry);
          return;
        }
        deliver(buildCachedResponse({ ...meta, body: text }, ResponseCtor));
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
      // Never speculatively buffer Resumen entrySummary/* cards: React owns their authoritative reads (DEC-218).
      if (isEntrySummaryPath(classified.url.pathname)) return false;
      const postSyncEnc = postSyncEncOf(classified.url);
      if (postSyncEnc && inFlightSync.has(postSyncEnc)) return false;

      const template = lastBackRequest;
      const flightKey = `get|${template.scope}|${classified.key}|${template.accept}|${template.creds}`;
      if (inFlight.has(flightKey) || waitingOnSync.has(flightKey)) return false;
      const existingWarm = warmBuffer.get(flightKey);
      if (existingWarm && now() - existingWarm.savedAt < WARM_TTL_MS) return false;
      if (existingWarm) deleteWarmSlot(flightKey, true);

      const sharedController = typeof AbortControllerCtor === 'function' ? new AbortControllerCtor() : null;
      const init = { method: 'GET', headers: { ...template.headers } };
      if (template.rawCreds) init.credentials = template.rawCreds;
      if (sharedController) init.signal = sharedController.signal;

      const epoch = sessionEpoch;
      const targetEnc = targetEncOf(classified.url) || postSyncEnc;
      const entry = {
        waiters: [], controller: sharedController, warmOnly: true, speculativeWarm: true, mutationEpoch,
        tag, postSyncEnc, targetEnc, afterSync: Boolean(postSyncEnc), speculative: Boolean(speculative), realReq: null,
      };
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
          if (epoch === sessionEpoch && unauthorized(response)) clearAll();
          if (entry.waiters.some(w => !w.settled)) {
            settlePromotedWarm(flightKey, entry, classified, response, epoch, sharedController);
            return;
          }
          if (!active || !response || !response.ok || response.status !== 200 ||
              !isJsonContentType(response.headers)) return;
          const meta = buildJsonMeta(response, now(), {
            tag, postSyncEnc, targetEnc, speculative: entry.speculative, pathname: classified.url.pathname,
          });
          const bodyPromise = typeof response.text === 'function' ? response.text() : null;
          if (!bodyPromise) return;
          const slot = { ...meta, pending: bodyPromise, controller: sharedController };
          setWarmBufferEntry(flightKey, slot);
          bodyPromise.then(
            text => {
              if (warmBuffer.get(flightKey) !== slot) return;
              const empty = !text || isEmptySummaryWarm(classified.url.pathname, text);
              if (empty || text.length > MAX_WARM_BYTES) {
                if (empty && isSummaryWarmPath(classified.url.pathname)) metrics.warmEmptyDropped += 1;
                deleteWarmSlot(flightKey, false); return;
              }
              setWarmBufferEntry(flightKey, { ...meta, body: text });
            },
            () => { if (warmBuffer.get(flightKey) === slot) deleteWarmSlot(flightKey, false); }
          );
        },
        error => {
          if (inFlight.get(flightKey) === entry) inFlight.delete(flightKey);
          fallbackSpeculativeWaiters(flightKey, entry, error);
        }
      );
      return true;
    };

    try { if (AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) clearAll(); } catch { /* ignore */ }

    const watchAuthError = pending => {
      const epoch = sessionEpoch;
      Promise.resolve(pending).then(res => {
        if (epoch === sessionEpoch && unauthorized(res)) clearAll();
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
            scope: nextScope, headers: cloneReadHeaders(headers), accept: acceptKey, creds: credsKey, rawCreds: creds,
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
          const gate = openSyncGate(syncEnc);
          Promise.resolve(pending).then(
            res => {
              gate.release();
              if (epoch === sessionEpoch && res?.ok) emitRequestEvent({ phase: 'ok', kind: 'bypass', url: classified.url });
            },
            () => { gate.release(); }
          );
        } else {
          Promise.resolve(pending).then(res => {
            if (epoch === sessionEpoch && res?.ok) emitRequestEvent({ phase: 'ok', kind: 'bypass', url: classified.url });
          }, () => {});
        }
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
      const targetEnc = targetEncOf(classified.url) || summaryEnc;
      const activeSync = summaryEnc ? inFlightSync.get(summaryEnc) : null;
      const onFreshCoalesce = (res, fromWarm = false) => { if (res?.ok) emitOkReadText(classified.url, res, fromWarm); };
      if (activeSync) {
        deleteWarmSlot(flightKey, true);
        const waitEpoch = sessionEpoch, waitScope = currentAuthScope;
        const waitPath = String(getLocation()?.pathname || '');
        trackSyncWaiter(flightKey, 1);
        return waitSync(activeSync.promise, callerSignal)
          .finally(() => trackSyncWaiter(flightKey, -1))
          .then(() => {
            if (callerSignal?.aborted) throw abortError(callerSignal);
            const curPath = String(getLocation()?.pathname || '');
            if (waitEpoch !== sessionEpoch || (waitScope && currentAuthScope && waitScope !== currentAuthScope) ||
                AUTH_ROUTE_RE.test(curPath) || !routeStillMatches(waitPath, summaryEnc, curPath)) {
              throw abortError(callerSignal);
            }
            if (checkDisabled()) return nativeFetch(input, init);
            return coalesce(flightKey, input, init, callerSignal, onFreshCoalesce, null, {
              postSyncEnc: summaryEnc, afterSync: true, targetEnc: summaryEnc,
            });
          });
      }
      let slot = deleteWarmSlot(flightKey, false);
      if (slot) {
        const emptyBody = typeof slot.body === 'string' && isEmptySummaryWarm(classified.url.pathname, slot.body);
        if (emptyBody) metrics.warmEmptyDropped += 1;
        if (now() - slot.savedAt >= WARM_TTL_MS || emptyBody) {
          slot.controller?.abort();
          slot = null;
        } else if (typeof slot.body === 'string') {
          metrics.warmedHits += 1;
          emitRequestEvent({ phase: 'ok', kind: 'coalesce', url: classified.url, fromWarm: true, bodyText: slot.body });
          return Promise.resolve(buildCachedResponse(slot, ResponseCtor));
        }
      }
      return coalesce(flightKey, input, init, callerSignal, onFreshCoalesce, slot, {
        postSyncEnc: summaryEnc, afterSync: Boolean(slot?.postSyncEnc), targetEnc,
      });
    };

    const onWrite = addListener(writeListeners), onRequestEvent = addListener(requestListeners);
    let cachedEnabled = !checkDisabled();
    const setEnabled = value => { cachedEnabled = Boolean(value); };
    const isEnabled = () => (typeof isDisabled === 'function' ? !checkDisabled() : cachedEnabled);
    const stats = () => Object.freeze({
      enabled: !checkDisabled(), ...metrics,
      staticEntries: memoryStatic.size, warmEntries: warmBuffer.size, inFlight: inFlight.size,
    });
    return Object.freeze({
      fetch: wrappedFetch, clear: clearAll, clearWarm, warm, armSyncGate, stats, isEnabled, setEnabled,
      authScope: () => currentAuthScope, onWrite, onRequestEvent,
    });
  }

  const THEME_CACHE_KEY = 'hhr-ficha-theme-cache-v1';
  const isPageOff = storage => {
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) {
      return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage(storage);
    }
    try {
      if (storage?.getItem?.(ORIGINAL_FLAG) === '1') return true;
      const c = storage?.getItem?.(THEME_CACHE_KEY);
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };

  let activeInstance = null;
  const page = globalThis.window;
  const localRef = (() => { try { return page?.localStorage || null; } catch { return null; } })();
  const activateOptimizer = () => {
    if (activeInstance || isPageOff(localRef) || !page || typeof page.fetch !== 'function' ||
        !RAYEN_HOST_RE.test(String(page.location?.hostname || ''))) return;
    let manualOff = false;
    activeInstance = createOptimizer({
      nativeFetch: page.fetch.bind(page), getLocation: () => page.location, localStorageRef: localRef,
      sessionStorageRef: (() => { try { return page.sessionStorage; } catch { return null; } })(),
      ResponseCtor: page.Response, RequestCtor: page.Request, AbortControllerCtor: page.AbortController,
      isDisabled: () => manualOff || isPageOff(localRef),
    });
    page.fetch = activeInstance.fetch;
    page.addEventListener?.('message', event => {
      if (event.source === page && event.origin === page.location.origin &&
          event.data?.type === 'HHR_ORIGINAL_MODE_CHANGED') {
        manualOff = event.data.off === true;
        activeInstance?.setEnabled?.(!manualOff && !isPageOff(localRef));
        if (manualOff) activeInstance?.clear();
      }
    });
    page.addEventListener?.('storage', event => {
      if (!event?.key || event.key === ORIGINAL_FLAG || event.key === THEME_CACHE_KEY) {
        const enabled = !manualOff && !isPageOff(localRef);
        activeInstance?.setEnabled?.(enabled);
        if (!enabled) activeInstance?.clear();
      }
    });
    if (String(page.location?.hostname || '') === FRONT_HOST && activeInstance.stats().enabled) {
      try { ensureBackendPreconnect(page.document); } catch { /* never break page load */ }
    }
  };
  if (!isPageOff(localRef)) {
    activateOptimizer();
  } else if (page?.addEventListener && RAYEN_HOST_RE.test(String(page.location?.hostname || ''))) {
    const onEarlyEnable = event => {
      if (event.source === page && event.origin === page.location.origin &&
          event.data?.type === 'HHR_ORIGINAL_MODE_CHANGED' && event.data.off === false) {
        page.removeEventListener('message', onEarlyEnable);
        activateOptimizer();
      }
    };
    page.addEventListener('message', onEarlyEnable);
  }

  const EMPTY_STATS = Object.freeze({ enabled: false, ...emptyMetrics(), staticEntries: 0, warmEntries: 0, inFlight: 0 });
  globalThis.HhrEloisaNetOptimizer = Object.freeze({
    SESSION_TTL_MS, STATIC_TTL_MS, QUOTA_TTL_MS, WARM_TTL_MS,
    classifyRequest, createOptimizer, ensureBackendPreconnect,
    isEnabled: () => (activeInstance ? activeInstance.isEnabled() : false),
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
