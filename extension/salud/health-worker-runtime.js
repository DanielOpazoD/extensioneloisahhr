/** Worker-side health runtimes: single-flight cache, relay self-repair, tab events, and heartbeat. */
(function (root) {
  'use strict';

  // 1. Short-lived single-flight cache for expensive extension health probes.
  const createCache = ({ readHealth, now = () => Date.now(), ttlMs = 3000 }) => {
    if (typeof readHealth !== 'function') {
      throw new Error('Falta el lector del estado de la extensión.');
    }
    let cached = null;
    let inFlight = null;
    let revision = 0;
    const invalidate = () => {
      revision += 1;
      cached = null;
    };

    const read = ({ force = false, verifySessions = false } = {}) => {
      // Action probes invalidate passive work, including late replies from its old revision.
      if (verifySessions && (!inFlight || !inFlight.verifySessions)) invalidate();
      if (!force && !verifySessions && cached && now() - cached.at < ttlMs) {
        return Promise.resolve(cached.report);
      }
      if (inFlight && inFlight.revision === revision) return inFlight.promise;
      const request = { revision, verifySessions };
      request.promise = Promise.resolve()
        .then(() => readHealth(verifySessions ? { verifySessions: true } : undefined))
        .then(report => {
          if (request.revision === revision) cached = { report, at: now() };
          return report;
        })
        .finally(() => {
          if (inFlight === request) inFlight = null;
        });
      inFlight = request;
      return request.promise;
    };
    return Object.freeze({ read, invalidate });
  };

  root.HhrHealthReportCacheRuntime = Object.freeze({ create: createCache });

  // 2. Repair orphaned relays detected by a health read, without opening new tabs.
  const SELF_REPAIR_SOURCES = Object.freeze({
    fichaMedico: 'contenido/content-fichamedico.js',
    gestionCamas: 'contenido/content-gestioncamas.js',
    hhr: 'contenido/content-hhr.js',
  });

  const createSelfRepair = ({
    repairRelay,
    publishHealth = () => undefined,
    now = () => Date.now(),
    cooldownMs = 30_000,
    log = (...args) => console.warn(...args),
  }) => {
    const pending = new Map();
    const lastUnconfirmed = new Map();
    const readyEpoch = new Map();

    const schedule = report => {
      for (const [source, relayFile] of Object.entries(SELF_REPAIR_SOURCES)) {
        const health = report?.[source];
        if (health?.status === 'ready') {
          readyEpoch.set(relayFile, (readyEpoch.get(relayFile) || 0) + 1);
          lastUnconfirmed.delete(relayFile);
          continue;
        }
        // An expired session or an incompatible MAIN reader is not a missing relay.
        if (health?.status !== 'stale' || health.reason !== 'relay_disconnected') continue;
        if (pending.has(relayFile)) continue;
        const current = now();
        if (current - (lastUnconfirmed.get(relayFile) ?? -Infinity) < cooldownMs) continue;
        const epoch = readyEpoch.get(relayFile) || 0;
        const markUnconfirmed = () => {
          if ((readyEpoch.get(relayFile) || 0) === epoch) lastUnconfirmed.set(relayFile, now());
        };
        const task = Promise.resolve().then(() => repairRelay(relayFile))
          .then(result => {
            markUnconfirmed();
            // A second probe can prove the first failure was transient. Publish that
            // recovered status too; an actual reinjection already publishes itself.
            if (result?.complete && result.injectedTabs === 0) return publishHealth();
            return undefined;
          })
          .catch(error => {
            markUnconfirmed();
            log('[HHR] No se pudo reparar el relé desconectado:', error);
          })
          .finally(() => pending.delete(relayFile));
        pending.set(relayFile, task);
      }
    };

    return Object.freeze({ schedule });
  };

  root.HhrHealthRelaySelfRepair = Object.freeze({ create: createSelfRepair });

  // 3. Push de salud inmediato ante cambios de pestañas fuente de Eloísa.
  const SOURCE_RELAY_FILES = new Set([
    'contenido/content-fichamedico.js',
    'contenido/content-gestioncamas.js',
  ]);

  const patternsFromManifest = manifest =>
    (manifest.content_scripts || [])
      .filter(entry => (entry.js || []).some(file => SOURCE_RELAY_FILES.has(file)))
      .flatMap(entry => entry.matches || []);

  const createTabEvents = ({
    chromeApi,
    pushHealth,
    sourceMatchPatterns = patternsFromManifest(chromeApi.runtime.getManifest()),
    eventDebounceMs = 350,
    log = (...args) => console.warn(...args),
  }) => {
    const prefixes = sourceMatchPatterns
      .map(pattern => String(pattern || '').split('*', 1)[0])
      .filter(Boolean);
    const relevantTabUrls = new Map();
    let eventTimer = null;
    let pendingReasons = new Set();

    const matchesSourceUrl = url => {
      const candidate = String(url || '');
      return prefixes.some(prefix => candidate.startsWith(prefix));
    };

    const parseUrl = url => {
      try {
        return new URL(String(url || ''));
      } catch {
        return null;
      }
    };

    const isAuthRoute = parsed => Boolean(parsed && parsed.pathname.startsWith('/auth/'));

    const schedulePush = reason => {
      pendingReasons.add(reason);
      if (eventTimer !== null) clearTimeout(eventTimer);
      eventTimer = setTimeout(() => {
        eventTimer = null;
        const reasons = [...pendingReasons];
        pendingReasons = new Set();
        void Promise.resolve(pushHealth(reasons.join('+'))).catch(error =>
          log('[HHR] No se pudo publicar el cambio de pestañas Eloísa:', error)
        );
      }, eventDebounceMs);
    };

    const SOURCE_TABS_KEY = 'hhrHealthSourceTabIdsV1';
    const knownNonRelevantTabs = new Set();
    let primedPersistedIds = null;
    let primePromise = null;
    const sessionStore = () => chromeApi.storage && chromeApi.storage.session;
    const readPersistedSourceTabs = async () => {
      const store = sessionStore();
      if (!store || typeof store.get !== 'function') return null;
      try {
        const stored = await store.get(SOURCE_TABS_KEY);
        return Array.isArray(stored && stored[SOURCE_TABS_KEY]) ? stored[SOURCE_TABS_KEY] : null;
      } catch {
        return null;
      }
    };
    const persistSourceTabs = () => {
      const store = sessionStore();
      if (!store || typeof store.set !== 'function') return;
      try {
        const ids = Array.from(new Set([...(primedPersistedIds || []), ...relevantTabUrls.keys()]));
        Promise.resolve(store.set({ [SOURCE_TABS_KEY]: ids })).catch(() => {});
      } catch { /* Non-fatal persistence of active source tab IDs. */ }
    };
    const wasPersistedSourceTab = async tabId => {
      if (primePromise) await primePromise;
      if (primedPersistedIds instanceof Set) {
        if (primedPersistedIds.delete(tabId)) {
          persistSourceTabs();
          return true;
        }
        return false;
      }
      const ids = await readPersistedSourceTabs();
      if (!Array.isArray(ids)) return true;
      if (!ids.includes(tabId)) return false;
      const store = sessionStore();
      if (typeof store?.set === 'function') {
        Promise.resolve(store.set({ [SOURCE_TABS_KEY]: ids.filter(id => id !== tabId) })).catch(() => {});
      }
      return true;
    };
    const rememberTab = (tabId, url, { persist = true } = {}) => {
      if (tabId == null) return false;
      const nextUrl = String(url || '');
      const relevant = matchesSourceUrl(nextUrl);
      const had = relevantTabUrls.has(tabId) || Boolean(primedPersistedIds?.has(tabId));
      if (relevant) {
        knownNonRelevantTabs.delete(tabId);
        relevantTabUrls.set(tabId, nextUrl);
        primedPersistedIds?.add(tabId);
      } else {
        relevantTabUrls.delete(tabId);
        primedPersistedIds?.delete(tabId);
        if (nextUrl) {
          if (knownNonRelevantTabs.size >= 500) knownNonRelevantTabs.clear();
          knownNonRelevantTabs.add(tabId);
        }
      }
      if (persist && had !== relevant) persistSourceTabs();
      return relevant;
    };

    const prime = async () => {
      try {
        const store = sessionStore();
        if (store && typeof store.get === 'function') {
          const persisted = await readPersistedSourceTabs();
          if (Array.isArray(persisted)) {
            // Reuse persisted source tab IDs on routine MV3 wakeups without scanning tabs (DEC-223).
            primedPersistedIds = new Set(persisted);
            return;
          }
        }
        const tabs = await chromeApi.tabs.query({ url: sourceMatchPatterns });
        tabs.forEach(tab => rememberTab(tab.id, tab.url, { persist: false }));
        primedPersistedIds = new Set(relevantTabUrls.keys());
        persistSourceTabs();
      } catch (error) {
        log('[HHR] No se pudieron registrar las pestañas Eloísa abiertas:', error);
      }
    };

    const start = () => {
      const tabs = chromeApi.tabs;
      if (!tabs || prefixes.length === 0) return false;
      tabs.onUpdated?.addListener((tabId, changeInfo = {}, tab = {}) => {
        if (
          !changeInfo.url &&
          changeInfo.status !== 'complete' &&
          (knownNonRelevantTabs.has(tabId) || relevantTabUrls.has(tabId))
        ) {
          return;
        }
        const prevUrl = relevantTabUrls.get(tabId);
        const wasRelevant = prevUrl !== undefined || Boolean(primedPersistedIds?.has(tabId));
        const nextUrl = changeInfo.url || tab.url || '';
        const relevant = rememberTab(tabId, nextUrl);
        if (wasRelevant !== relevant) {
          schedulePush('source-tab-updated');
          return;
        }
        if (!relevant) return;
        const nextParsed = parseUrl(nextUrl);
        const prevParsed = prevUrl ? parseUrl(prevUrl) : null;
        const authOrOriginChanged = Boolean(changeInfo.url) && (
          !prevParsed || !nextParsed ||
          prevParsed.origin !== nextParsed.origin ||
          isAuthRoute(prevParsed) !== isAuthRoute(nextParsed)
        );
        const loadedNonAuth = changeInfo.status === 'complete' && !isAuthRoute(nextParsed);
        if (authOrOriginChanged || loadedNonAuth) {
          lastActivatedPushAt.delete(tabId);
          schedulePush('source-tab-updated');
        }
      });
      const lastActivatedPushAt = new Map();
      const ACTIVATED_COOLDOWN_MS = 15_000;
      const maybePushActivated = tabId => {
        const nowMs = Date.now();
        const prev = lastActivatedPushAt.get(tabId);
        if (prev !== undefined && nowMs - prev < ACTIVATED_COOLDOWN_MS) return;
        lastActivatedPushAt.set(tabId, nowMs);
        schedulePush('source-tab-activated');
      };
      tabs.onRemoved?.addListener(tabId => {
        lastActivatedPushAt.delete(tabId);
        const wasKnownUnrelated = knownNonRelevantTabs.delete(tabId);
        const wasRelevant = relevantTabUrls.delete(tabId);
        if (wasRelevant) {
          primedPersistedIds?.delete(tabId);
          persistSourceTabs();
          schedulePush('source-tab-removed');
          return;
        }
        if (wasKnownUnrelated) return;
        const store = sessionStore();
        if (!store || typeof store.get !== 'function') {
          schedulePush('source-tab-removed');
          return;
        }
        void wasPersistedSourceTab(tabId).then(shouldPush => {
          if (shouldPush) schedulePush('source-tab-removed');
        });
      });
      tabs.onActivated?.addListener(activeInfo => {
        const tabId = activeInfo && activeInfo.tabId;
        if (relevantTabUrls.has(tabId)) {
          if (!isAuthRoute(parseUrl(relevantTabUrls.get(tabId)))) {
            maybePushActivated(tabId);
          }
          return;
        }
        if (knownNonRelevantTabs.has(tabId)) return;
        if (!tabs.get || tabId == null) return;
        void tabs
          .get(tabId)
          .then(tab => {
            const url = tab && tab.url;
            if (rememberTab(tabId, url) && !isAuthRoute(parseUrl(url))) {
              maybePushActivated(tabId);
            }
          })
          .catch(() => undefined);
      });
      primePromise = prime();
      return true;
    };

    return { start };
  };

  root.HhrHealthTabEventsRuntime = Object.freeze({ create: createTabEvents, patternsFromManifest });

  // 4. Push ordenado de salud a HHR por alarma MV3 y tras transiciones de sesión.
  const HEALTH_PUSH_MESSAGE_TYPE = 'RAYEN_EXTENSION_HEALTH_PUSH';
  const HEARTBEAT_RELAY_FILES = [
    'contenido/content-hhr.js',
    'contenido/content-fichamedico.js',
    'contenido/content-gestioncamas.js',
  ];

  const createHeartbeat = ({
    chromeApi,
    readHealth,
    invalidateHealth = () => undefined,
    targetMatchPatterns,
    isTargetTab = () => true,
    isStandbyTargetTab = null,
    standbyStorageKey = 'hhr-ficha-theme-v1',
    isStandbyValue = value => value !== 'compact' && value !== 'balanced' && value !== 'reading',
    initialStandbyPromise = null,
    initialStandbyCheckedPromise = null,
    alarmName = 'hhr-health-heartbeat',
    periodMinutes = 1,
    log = (...args) => console.warn(...args),
  }) => {
    const STANDBY_CHECKED_SESSION_KEY = 'hhrHeartbeatStandbyCheckedV1';
    const resolvedTargetMatchPatterns = targetMatchPatterns || Array.from(
      new Set(
        (chromeApi.runtime.getManifest().content_scripts || [])
          .filter(entry => (entry.js || []).some(file => HEARTBEAT_RELAY_FILES.includes(file)))
          .flatMap(entry => entry.matches || [])
      )
    );
    let pushGeneration = 0;
    let alarmGeneration = 0;
    let standbyRevision = 0;
    let standbyState = null;
    let alarmActive = null;
    let pendingRecreate = false;
    let lastPushedSignature = '';
    let readingForPush = false;
    const signatureOf = report => [
      report?.fichaMedico?.status || '', report?.fichaMedico?.reason || '',
      report?.gestionCamas?.status || '', report?.gestionCamas?.reason || '',
      report?.hhr?.status || '', report?.hhr?.reason || '',
    ].join('|');
    const nextPublicationSequence = root.HhrHealthPushOrderingRuntime
      .createAllocator(chromeApi.storage && chromeApi.storage.session);

    const queryPatterns = Array.from(
      new Set(
        (Array.isArray(resolvedTargetMatchPatterns)
          ? resolvedTargetMatchPatterns
          : [resolvedTargetMatchPatterns]
        ).filter(Boolean)
      )
    );
    const matchesPatternFallback = (url, pattern) => {
      const escaped = String(pattern || '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return Boolean(escaped) && new RegExp('^' + escaped + '$').test(url);
    };
    const matchesQueryUrl = url => {
      if (typeof url !== 'string' || !url) return false;
      const matcher = root.HhrAppOrigins?.matchesPattern || matchesPatternFallback;
      return queryPatterns.some(pattern => matcher(url, pattern));
    };
    const readStandbyOff = async () => {
      if (typeof isStandbyTargetTab !== 'function') return false;
      if (standbyState !== null) return standbyState;
      const readRevision = standbyRevision;
      let resolved = false;
      if (initialStandbyPromise && typeof initialStandbyPromise.then === 'function') {
        try {
          resolved = Boolean(await initialStandbyPromise);
        } catch {
          resolved = false;
        }
      } else {
        const localStore = chromeApi.storage && chromeApi.storage.local;
        if (!localStore || typeof localStore.get !== 'function') return false;
        try {
          const stored = await localStore.get(standbyStorageKey);
          resolved = isStandbyValue(stored && stored[standbyStorageKey]);
        } catch {
          resolved = false;
        }
      }
      if (standbyRevision === readRevision) {
        standbyState = resolved;
        return standbyState;
      }
      return standbyState ?? resolved;
    };
    const readStandbyChecked = async () => {
      if (initialStandbyCheckedPromise && typeof initialStandbyCheckedPromise.then === 'function') {
        try { return Boolean(await initialStandbyCheckedPromise); } catch { return false; }
      }
      const session = chromeApi.storage && chromeApi.storage.session;
      if (!session || typeof session.get !== 'function') return false;
      try {
        const stored = await session.get(STANDBY_CHECKED_SESSION_KEY);
        return stored?.[STANDBY_CHECKED_SESSION_KEY] === true;
      } catch {
        return false;
      }
    };
    const writeStandbyChecked = checked => {
      const session = chromeApi.storage && chromeApi.storage.session;
      if (!session) return;
      try {
        if (checked && typeof session.set === 'function') {
          void Promise.resolve(session.set({ [STANDBY_CHECKED_SESSION_KEY]: true })).catch(() => undefined);
        } else if (!checked && typeof session.remove === 'function') {
          void Promise.resolve(session.remove(STANDBY_CHECKED_SESSION_KEY)).catch(() => undefined);
        }
      } catch { /* ignore */ }
    };
    const filterForMode = standbyOff => (
      standbyOff && typeof isStandbyTargetTab === 'function' ? isStandbyTargetTab : isTargetTab
    );
    const queryTargetTabs = async standbyOff => {
      const filterTab = filterForMode(standbyOff);
      try {
        const tabs = await chromeApi.tabs.query({ url: queryPatterns });
        return { ok: true, tabs: Array.isArray(tabs) ? tabs.filter(filterTab) : [] };
      } catch (error) {
        return { ok: false, error, tabs: [] };
      }
    };
    const clearAlarm = async expectedGeneration => {
      if (!chromeApi.alarms?.clear) return;
      if (expectedGeneration !== undefined && expectedGeneration !== alarmGeneration) return;
      await chromeApi.alarms.clear(alarmName).catch(() => false);
      if (expectedGeneration === undefined || expectedGeneration === alarmGeneration) {
        alarmActive = false;
      }
    };
    // El service worker MV3 re-evalúa TODO su top-level cada vez que despierta,
    // y chrome.alarms.create con el mismo nombre REINICIA el contador. Solo se
    // crea si hay pestañas objetivo y no existe; onInstalled la recrea al actualizar.
    const ensureAlarm = async ({ recreate = false, requireTabs = false, verifiedTargets = false, fromWakeup = false } = {}) => {
      if (!chromeApi.alarms) return;
      if (recreate) pendingRecreate = true;
      const generation = ++alarmGeneration;
      const standbyOff = await readStandbyOff();
      if (generation !== alarmGeneration) return;
      // On routine SW wakeups, avoid 48-pattern tabs.query if alarm state is already verified (DEC-221, DEC-227).
      if (fromWakeup && !recreate && !pendingRecreate) {
        const existing = await chromeApi.alarms.get(alarmName).catch(() => null);
        if (generation !== alarmGeneration) return;
        if (existing && (existing.periodInMinutes == null || existing.periodInMinutes === periodMinutes)) {
          alarmActive = true;
          return;
        }
        if (standbyOff && !existing && await readStandbyChecked()) {
          if (generation !== alarmGeneration) return;
          alarmActive = false;
          return;
        }
      }
      if (!verifiedTargets && (requireTabs || standbyOff)) {
        const result = await queryTargetTabs(standbyOff);
        if (generation !== alarmGeneration) return;
        if (!result.ok) {
          log('[HHR] El latido no pudo comprobar pestañas objetivo para la alarma:', result.error);
          return;
        }
        if (result.tabs.length === 0) {
          pendingRecreate = false;
          await clearAlarm(generation);
          if (standbyOff && generation === alarmGeneration) writeStandbyChecked(true);
          return;
        }
        if (standbyOff) writeStandbyChecked(false);
      }
      const existing = await chromeApi.alarms.get(alarmName).catch(() => null);
      if (generation !== alarmGeneration) return;
      const shouldRecreate = pendingRecreate;
      if (existing && !shouldRecreate && (existing.periodInMinutes == null || existing.periodInMinutes === periodMinutes)) {
        alarmActive = true;
        return;
      }
      pendingRecreate = false;
      chromeApi.alarms.create(alarmName, { periodInMinutes: periodMinutes });
      alarmActive = true;
    };
    const maybeRearmForTab = async (tab = {}) => {
      if (!chromeApi.alarms || alarmActive === true) return;
      const url = tab.url;
      if (!matchesQueryUrl(url)) return;
      if (standbyState !== null && !filterForMode(standbyState)(tab)) return;
      const standbyOff = await readStandbyOff();
      if (alarmActive === true) return;
      if (!filterForMode(standbyOff)(tab)) return;
      await ensureAlarm({ requireTabs: true });
    };

    const pushNow = async (reason, report = null) => {
      const generation = ++pushGeneration;
      const standbyOff = await readStandbyOff();
      if (generation !== pushGeneration) return { pushed: 0 };
      const queryResult = await queryTargetTabs(standbyOff);
      if (!queryResult.ok) {
        log('[HHR] El latido no pudo enumerar pestañas HHR/Rayen:', queryResult.error);
        return { pushed: 0 };
      }
      if (generation !== pushGeneration) return { pushed: 0 };
      const targetTabs = queryResult.tabs;
      if (targetTabs.length === 0) {
        invalidateHealth();
        const clearGen = ++alarmGeneration;
        pendingRecreate = false;
        await clearAlarm(clearGen);
        return { pushed: 0 };
      }
      if (alarmActive !== true) {
        void ensureAlarm({ verifiedTargets: true });
      }
      invalidateHealth();
      const publicationSequence = await nextPublicationSequence().catch(error => {
        log('[HHR] El latido no pudo reservar el orden de publicación:', error);
      });
      if (!publicationSequence) return { pushed: 0 };
      if (generation !== pushGeneration) return { pushed: 0 };
      try {
        if (!report) {
          readingForPush = true;
          try { report = await readHealth(); }
          finally { readingForPush = false; }
        }
      } catch (error) {
        log('[HHR] El latido no pudo leer el estado de la extensión:', error);
        return { pushed: 0 };
      }
      if (generation !== pushGeneration) return { pushed: 0 };
      lastPushedSignature = signatureOf(report);
      let pushed = 0;
      await Promise.all(
        targetTabs.map(async tab => {
          if (generation !== pushGeneration) return;
          try {
            await chromeApi.tabs.sendMessage(tab.id, {
              type: HEALTH_PUSH_MESSAGE_TYPE,
              report,
              reason,
              publicationSequence,
            });
            pushed += 1;
          } catch {
            // Pestaña HHR sin content script (p. ej. cargada antes de instalar
            // la extensión): el push es oportunista, no un error.
          }
        })
      );
      return { pushed };
    };

    const start = () => {
      if (!chromeApi.alarms) return false;
      chromeApi.alarms.onAlarm.addListener(alarm => {
        if (alarm && alarm.name === alarmName) void pushNow('heartbeat');
      });
      if (chromeApi.runtime && chromeApi.runtime.onInstalled) {
        chromeApi.runtime.onInstalled.addListener(() => {
          writeStandbyChecked(false);
          void ensureAlarm({ recreate: true, requireTabs: true });
        });
      }
      if (typeof isStandbyTargetTab === 'function' && chromeApi.storage?.onChanged?.addListener) {
        chromeApi.storage.onChanged.addListener((changes, area) => {
          if (area !== 'local' || !changes || !Object.hasOwn(changes, standbyStorageKey)) return;
          standbyRevision += 1;
          pushGeneration += 1;
          standbyState = isStandbyValue(changes[standbyStorageKey].newValue);
          writeStandbyChecked(false);
          void ensureAlarm({ requireTabs: true });
        });
      }
      if (chromeApi.tabs?.onCreated?.addListener) {
        chromeApi.tabs.onCreated.addListener(tab => {
          if (tab?.url) void maybeRearmForTab(tab);
        });
      }
      if (chromeApi.tabs?.onUpdated?.addListener) {
        chromeApi.tabs.onUpdated.addListener((_tabId, changeInfo = {}, tab = {}) => {
          if (!changeInfo.url && changeInfo.status !== 'complete') return;
          const url = changeInfo.url || tab.url;
          if (!url) return;
          void maybeRearmForTab({ ...tab, url });
        });
      }
      void ensureAlarm({ requireTabs: true, fromWakeup: true });
      return true;
    };

    /** Envuelve un handler de ruta para empujar el estado fresco al terminar. */
    const pushAfter = (handle, reason, reportFromResult) => (...args) =>
      Promise.resolve().then(() => handle(...args)).then(result => {
        void pushNow(reason, reportFromResult?.(result));
        return result;
      }, error => {
        void pushNow(reason);
        throw error;
      });

    /** Emite un push inmediato sin re-sondear cuando otra lectura detecta un cambio real de estado. */
    const notifyIfChanged = (report, reason = 'health-changed') => {
      if (!report || readingForPush) return false;
      const signature = signatureOf(report);
      if (signature === lastPushedSignature) return false;
      lastPushedSignature = signature;
      void pushNow(reason, report);
      return true;
    };

    return { start, pushNow, pushAfter, notifyIfChanged };
  };

  root.HhrHealthHeartbeatRuntime = Object.freeze({ create: createHeartbeat, HEALTH_PUSH_MESSAGE_TYPE });
})(typeof self !== 'undefined' ? self : globalThis);
