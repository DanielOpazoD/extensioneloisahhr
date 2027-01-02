/** Bounded, manifest-verified relay reinjection, verification, session serialization, and tab recovery. */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'hhrRelaysInjectedForSessionV1';
  const VERIFIED_TABS_KEY = 'hhrVerifiedRelayTabsV1';
  const originOf = url => {
    try { return new URL(String(url || '')).origin; } catch { return ''; }
  };

  const RELAYS = Object.freeze({
    'contenido/content-hhr.js': Object.freeze({
      ready: 'hhr',
      isolated: Object.freeze([
        'contratos/message-contract.js',
        'contratos/hhr-origin-policy.js',
        'salud/bridge-generation.js',
        'salud/health-push-ordering-runtime.js',
        'contenido/content-hhr-sync-bundle.js',
        'salud/health-request-runtime.js',
        'contenido/content-hhr.js',
        'contenido/content-hhr-audit-documents.js',
        'contenido/content-hhr-syslab.js',
        'contenido/content-hhr-exalab.js',
        'clinico/clinical-checklist-hhr.js',
      ]),
    }),
    'contenido/content-fichamedico.js': Object.freeze({
      ready: 'fichamedico',
      companionFile: 'contenido/content-prescription-print.js',
      companionRequires: Object.freeze(['centro/hhr-prescription-ui-lifecycle.js']),
      main: Object.freeze([
        'contratos/shared-text-dom.js',
        'contratos/eloisa-map-main.js',
        'contratos/eloisa-feature-policy-main.js',
        'fichamedico/fichamedico-session-dom-helpers.js',
        'fichamedico/fichamedico-treating-physician-dom.js',
        'contratos/clinical-read-error-contract.js',
        'fichamedico/fichamedico-read-resilience.js',
        'salud/bridge-generation-main.js',
        'salud/connection-relay-recovery.js',
        'fichamedico/inject-fichamedico.js',
        'ficha/hhr-ficha-signature-main.js',
        'ficha/hhr-ficha-discharge-caret-main.js',
      ]),
      isolated: Object.freeze([
        'contratos/message-contract.js',
        'contratos/eloisa-map.js',
        'contratos/eloisa-feature-policy.js',
        'salud/bridge-generation.js',
        'contenido/content-fichamedico.js',
        'ficha/hhr-ficha-themes.js',
        'ficha/hhr-ficha-loading-dom.js',
        'ficha/hhr-ficha-experience.js',
        'ficha/hhr-ficha-loading-stage.js',
        'ficha/hhr-plan-hours.js',
        'ficha/hhr-ficha-text-size.js',
      ]),
    }),
    'contenido/content-gestioncamas.js': Object.freeze({
      ready: 'gestioncamas',
      main: Object.freeze([
        'salud/bridge-generation-main.js',
        'salud/connection-relay-recovery.js',
        'gestion-camas/inject-gestioncamas.js',
      ]),
      isolated: Object.freeze([
        'contratos/message-contract.js',
        'salud/bridge-generation.js',
        'gestion-camas/gestion-camas-bridge-health.js',
        'salud/health-push-ordering-runtime.js',
        'salud/hhr-connection-action-model.js',
        'salud/hhr-connection-presentation.js',
        'gestion-camas/gestion-camas-connection-indicator.js',
        'contenido/content-gestioncamas.js',
      ]),
    }),
    'syslab/syslab-bridge.js': Object.freeze({
      ready: null,
      allFrames: true,
      isolated: Object.freeze([
        'syslab/lab-result-parser.js',
        'syslab/lab-viewer.js',
        'syslab/syslab-network-probe.js',
        'syslab/syslab-bridge.js',
      ]),
    }),
  });

  const RESTORED_RELAY_FILES = Object.freeze([
    'contenido/content-fichamedico.js',
    'contenido/content-gestioncamas.js',
    'contenido/content-hhr.js',
  ]);

  const matchesPattern = (url, pattern) => root.HhrAppOrigins.matchesPattern(url, pattern);

  const createManifestResolver = chromeApi => {
    const entryFor = (requiredFile, world) =>
      (chromeApi.runtime.getManifest().content_scripts || []).find(entry =>
        (world === 'MAIN' ? entry.world === 'MAIN' : entry.world !== 'MAIN') &&
        Array.isArray(entry.js) && entry.js.includes(requiredFile)
      );
    const resolveRelay = requiredFile => {
      const config = RELAYS[requiredFile];
      const isolatedEntry = entryFor(requiredFile, 'ISOLATED');
      if (!config || !isolatedEntry) return null;
      const definition = { main: [], ...config };
      if (!definition.isolated.every(file => isolatedEntry.js.includes(file))) return null;
      const mainEntry = definition.main.length ? entryFor(definition.main.at(-1), 'MAIN') : null;
      if (
        definition.main.length &&
        (!mainEntry || !definition.main.every(file => mainEntry.js.includes(file)))
      ) return null;
      const companionEntry = definition.companionFile
        ? entryFor(definition.companionFile, 'ISOLATED')
        : null;
      if (
        definition.companionFile &&
        (!companionEntry || definition.companionRequires?.some(file => !companionEntry.js.includes(file)))
      ) return null;
      return { definition, isolatedEntry, companionEntry };
    };
    return { requiredFiles: Object.keys(RELAYS), resolveRelay };
  };

  const createOperations = ({ chromeApi, withTimeout, timeoutMs, log, onDegradation, onTabVerified, onTabFailed, requiredFiles, resolveRelay }) => {
    const inject = (injection, message) => withTimeout(
      chromeApi.scripting.executeScript(injection),
      timeoutMs,
      message
    );

    const verifyRelay = async (tabId, requiredFile, relay) => {
      if (requiredFile === 'syslab/syslab-bridge.js') {
        const frames = await withTimeout(chromeApi.scripting.executeScript({
          target: { tabId, allFrames: true },
          func: () => location.href,
        }), timeoutMs, 'No se pudieron enumerar los marcos de Syslab.');
        const targets = Array.isArray(frames) ? frames.filter(frame =>
          Number.isInteger(frame.frameId) && (relay.isolatedEntry.matches || [])
            .some(pattern => matchesPattern(frame.result, pattern))
        ) : [];
        if (!targets.length) return false;
        const statuses = await Promise.all(targets.map(frame => withTimeout(
          chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_SYSLAB_STATUS' }, { frameId: frame.frameId }),
          timeoutMs,
          'Un marco de Syslab no confirmó su receptor.'
        )));
        return statuses.every(status => status?.ok === true && Boolean(status.bridgeId));
      }
      const response = await withTimeout(
        chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_EXTENSION_RELAY_PING' }),
        timeoutMs,
        'El relé no confirmó su receptor.'
      );
      return response?.relayReady === relay.definition.ready;
    };

    const verifyTabHealth = async (tabId, requiredFile, relay) => {
      if (requiredFile === 'syslab/syslab-bridge.js') {
        return { ok: await verifyRelay(tabId, requiredFile, relay) };
      }
      // Dispatch independent health pings in parallel (1 RTT instead of 2-3 sequential RTTs) while
      // preserving exact invocation order and fail-closed probe repair on tab activation (DEC-221).
      if (relay.companionEntry) {
        const [relayRes, uiRes, mainRes] = await Promise.all([
          withTimeout(
            chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_EXTENSION_RELAY_PING' }),
            timeoutMs,
            'El relé no confirmó su receptor.'
          ),
          withTimeout(
            chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_EXTENSION_FICHA_UI_PING' }),
            timeoutMs,
            'La interfaz de Ficha Médico no confirmó su conexión.'
          ),
          withTimeout(
            chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_EXTENSION_MAIN_PING' }),
            timeoutMs,
            'El lector interno de Ficha Médico no confirmó su conexión.'
          ),
        ]);
        if (relayRes?.relayReady !== relay.definition.ready) return { ok: false };
        if (uiRes?.uiReady !== true || uiRes.uiBuildVersion !== chromeApi.runtime.getManifest().version) {
          return { ok: false };
        }
        if (mainRes?.reason === 'incompatible_reader' || mainRes?.reason === 'unverified_reader') {
          return { ok: false, reason: mainRes.reason };
        }
        return { ok: mainRes?.mainReady === true };
      }
      if (requiredFile === 'contenido/content-gestioncamas.js') {
        const [relayRes, indicatorRes] = await Promise.all([
          withTimeout(
            chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_EXTENSION_RELAY_PING' }),
            timeoutMs,
            'El relé no confirmó su receptor.'
          ),
          withTimeout(
            chromeApi.tabs.sendMessage(tabId, { type: 'RAYEN_EXTENSION_INDICATOR_PING' }),
            timeoutMs,
            'El indicador de Camas no confirmó su conexión.'
          ),
        ]);
        return { ok: relayRes?.relayReady === relay.definition.ready && indicatorRes?.indicatorReady === true };
      }
      return { ok: await verifyRelay(tabId, requiredFile, relay) };
    };

    const injectRelay = async (relay, tabId, requiredFile) => {
      if (relay.definition.main.length) {
        await inject({
          target: { tabId, allFrames: false },
          world: 'MAIN',
          files: relay.definition.main,
        }, 'La reinyección MAIN excedió el tiempo esperado.');
      }
      await inject({
        target: { tabId, allFrames: relay.definition.allFrames === true },
        files: relay.definition.isolated,
      }, 'La reinyección ISOLATED excedió el tiempo esperado.');
      if (relay.companionEntry) {
        await inject({
          target: { tabId, allFrames: false },
          files: relay.companionEntry.js,
        }, 'La interfaz de Ficha Médico excedió el tiempo esperado.');
      }
      const check = await verifyTabHealth(tabId, requiredFile, relay);
      if (!check.ok) throw new Error(check.reason || 'presentation_not_ready');
    };

    const isUninjectableTabError = error =>
      /showing error page|cannot access contents|no tab with id|tab was closed|frame was removed/i
        .test(String(error?.message || error || ''));

    const pendingReinjects = new Map();
    const reinjectTab = ({ tabId, requiredFile }) => {
      const normalizedTabId = Number(tabId);
      if (!Number.isInteger(normalizedTabId) || !requiredFile) {
        return Promise.resolve({ injected: false, reason: 'invalid_target' });
      }
      const key = `${normalizedTabId}:${requiredFile}`;
      if (pendingReinjects.has(key)) return pendingReinjects.get(key);
      const relay = resolveRelay(requiredFile);
      if (!relay) return Promise.resolve({ injected: false, reason: 'manifest_entry_missing' });
      const task = (async () => {
        try {
          const tab = await withTimeout(
            chromeApi.tabs.get(normalizedTabId),
            timeoutMs,
            'No se pudo revalidar la pestaña.'
          );
          if (!(relay.isolatedEntry.matches || []).some(pattern => matchesPattern(tab && tab.url, pattern))) {
            return { injected: false, reason: 'tab_url_mismatch' };
          }
          await injectRelay(relay, normalizedTabId, requiredFile);
          if (requiredFile === 'syslab/syslab-bridge.js') onTabVerified?.(normalizedTabId, tab?.url);
          return { injected: true };
        } catch (error) {
          onTabFailed?.(normalizedTabId);
          if (isUninjectableTabError(error)) {
            try { onDegradation?.('tab_uninjectable'); } catch (_) {}
            return { injected: false, reason: 'tab_uninjectable' };
          }
          log('[HHR] No se pudo reparar el relé de la pestaña:', error);
          return { injected: false, reason: 'injection_failed' };
        }
      })().finally(() => {
        if (pendingReinjects.get(key) === task) pendingReinjects.delete(key);
      });
      pendingReinjects.set(key, task);
      return task;
    };

    const verifyOrReinject = async (tab, requiredFile, relay) => {
      // Never race Chrome's document_start vs document_end injection on a still-loading tab (DEC-219).
      if (tab?.status === 'loading') return { injected: false, healthy: true, pendingLoad: true };
      try {
        const check = await verifyTabHealth(tab.id, requiredFile, relay);
        if (check.ok) {
          if (requiredFile === 'syslab/syslab-bridge.js') onTabVerified?.(tab.id, tab.url);
          return { injected: false, healthy: true };
        }
        if (check.reason === 'incompatible_reader' || check.reason === 'unverified_reader') {
          onTabFailed?.(tab.id);
          return { injected: false, healthy: false, reason: check.reason };
        }
      } catch (_error) {
        // A missing/invalidated receiver is expected after an extension reload.
      }
      return reinjectTab({ tabId: tab.id, requiredFile });
    };

    const reinjectMatching = async requiredFile => {
      let injectedTabs = 0;
      let failedTabs = 0;
      const relay = resolveRelay(requiredFile);
      if (!relay) return { injectedTabs, failedTabs: 1, complete: false };
      let tabs;
      try {
        tabs = await withTimeout(
          chromeApi.tabs.query({ url: relay.isolatedEntry.matches || [] }),
          timeoutMs,
          'No se pudieron enumerar las pestañas.'
        );
      } catch (error) {
        log('[HHR] No se pudieron enumerar pestañas para re-inyección:', error);
        return { injectedTabs, failedTabs: 1, complete: false };
      }
      for (const tab of tabs) {
        if (!(relay.isolatedEntry.matches || []).some(pattern => matchesPattern(tab.url, pattern))) continue;
        const result = await reinjectTab({ tabId: tab.id, requiredFile });
        if (result.injected) injectedTabs += 1;
        else if (result.reason !== 'tab_uninjectable') failedTabs += 1;
      }
      return { injectedTabs, failedTabs, complete: failedTabs === 0 };
    };

    const reinjectRelays = async () => {
      const results = await Promise.all(requiredFiles.map(reinjectMatching));
      const injectedTabs = results.reduce((total, result) => total + result.injectedTabs, 0);
      const failedTabs = results.reduce((total, result) => total + result.failedTabs, 0);
      return { injectedTabs, failedTabs, complete: failedTabs === 0 };
    };

    const repairMissingRelays = async requiredRelayFile => {
      const files = requiredRelayFile ? [requiredRelayFile] : requiredFiles;
      const results = await Promise.all(files.map(async requiredFile => {
        const relay = resolveRelay(requiredFile);
        if (!relay) return { injectedTabs: 0, failedTabs: 1 };
        let tabs;
        try {
          tabs = await withTimeout(
            chromeApi.tabs.query({ url: relay.isolatedEntry.matches || [] }),
            timeoutMs,
            'No se pudieron enumerar las pestañas para verificar los relés.'
          );
        } catch (error) {
          log('[HHR] No se pudieron verificar pestañas del relé:', error);
          return { injectedTabs: 0, failedTabs: 1 };
        }
        const checks = await Promise.all(tabs.map(tab => verifyOrReinject(tab, requiredFile, relay)));
        return {
          injectedTabs: checks.filter(result => result.injected).length,
          failedTabs: checks.filter(result => !result.injected && !result.healthy && result.reason !== 'tab_uninjectable').length,
        };
      }));
      const injectedTabs = results.reduce((total, result) => total + result.injectedTabs, 0);
      const failedTabs = results.reduce((total, result) => total + result.failedTabs, 0);
      return { injectedTabs, failedTabs, complete: failedTabs === 0 };
    };

    const repairActivatedTab = async tabId => {
      let tab;
      try {
        tab = await withTimeout(chromeApi.tabs.get(tabId), timeoutMs, 'No se pudo revalidar la pestaña activa.');
      } catch (_error) {
        return { injected: false, reason: 'tab_unavailable' };
      }
      for (const requiredFile of requiredFiles) {
        const relay = resolveRelay(requiredFile);
        if (!relay) continue;
        if ((relay.isolatedEntry.matches || []).some(pattern => matchesPattern(tab?.url, pattern))) {
          return verifyOrReinject(tab, requiredFile, relay);
        }
      }
      return { injected: false, healthy: true, matched: false };
    };

    return Object.freeze({
      reinjectMatching,
      reinjectTab,
      reinjectRelays,
      repairMissingRelays,
      repairActivatedTab,
    });
  };

  const create = ({
    chromeApi,
    withTimeout,
    timeoutMs,
    onReinjected,
    onDegradation,
    log = (...args) => console.warn(...args),
  }) => {
    const { requiredFiles, resolveRelay } = createManifestResolver(chromeApi);
    const currentVersion = () => String(chromeApi.runtime.getManifest().version || 'unknown');
    // Persist verified SysLab tabs in chrome.storage.session so Alt-Tab back to SysLab avoids
    // executeScript(allFrames: true) while Eloísa/GC still verify live probes in 1 parallel RTT (DEC-221).
    let verifiedTabs = null;
    let verifiedLoad = null;
    const verifiedInSession = new Set();
    const persistVerified = () => {
      const session = chromeApi.storage?.session;
      if (!session?.set || !verifiedTabs) return;
      const obj = {};
      for (const [id, entry] of verifiedTabs) obj[id] = entry;
      Promise.resolve(session.set({ [VERIFIED_TABS_KEY]: obj })).catch(() => {});
    };
    const loadVerified = async () => {
      if (verifiedTabs) return verifiedTabs;
      if (verifiedLoad) return verifiedLoad;
      verifiedLoad = (async () => {
        const map = new Map();
        const ver = currentVersion();
        const session = chromeApi.storage?.session;
        const stored = session?.get ? await session.get(VERIFIED_TABS_KEY).catch(() => ({})) : {};
        const raw = stored?.[VERIFIED_TABS_KEY];
        if (raw && typeof raw === 'object') {
          for (const [k, entry] of Object.entries(raw)) {
            const id = Number(k);
            if (Number.isInteger(id) && entry?.v === ver && typeof entry.o === 'string' && entry.o) {
              map.set(id, { v: ver, o: entry.o });
            }
          }
        }
        verifiedTabs = map;
        return map;
      })().finally(() => { verifiedLoad = null; });
      return verifiedLoad;
    };
    const markTabVerified = (tabId, url) => {
      const origin = originOf(url);
      if (!Number.isInteger(tabId) || !origin) return;
      verifiedInSession.add(tabId);
      const apply = map => {
        if (map.size >= 64 && !map.has(tabId)) map.delete(map.keys().next().value);
        map.set(tabId, { v: currentVersion(), o: origin });
        persistVerified();
      };
      if (verifiedTabs) apply(verifiedTabs);
      else void loadVerified().then(apply);
    };
    const clearVerifiedTab = tabId => {
      if (tabId == null) {
        verifiedInSession.clear();
        verifiedTabs = new Map();
        persistVerified();
        return;
      }
      verifiedInSession.delete(tabId);
      if (verifiedTabs) {
        if (verifiedTabs.delete(tabId)) persistVerified();
      } else if (chromeApi.storage?.session?.get) {
        void loadVerified().then(map => { if (map.delete(tabId)) persistVerified(); });
      }
    };
    const operations = createOperations({
      chromeApi, withTimeout, timeoutMs, log, onDegradation,
      onTabVerified: markTabVerified,
      onTabFailed: clearVerifiedTab,
      requiredFiles, resolveRelay,
    });

    const notify = count => {
      if (typeof onReinjected !== 'function') return;
      try {
        Promise.resolve(onReinjected(count)).catch(error =>
          log('[HHR] El aviso post-reinyección falló:', error)
        );
      } catch (error) {
        log('[HHR] El aviso post-reinyección falló:', error);
      }
    };

    const reinjectTab = async target => {
      const result = await operations.reinjectTab(target);
      if (result.injected) notify(1);
      return result;
    };
    const runAndNotify = async operation => {
      const result = await operation();
      if (result.injectedTabs) notify(result.injectedTabs);
      return result;
    };
    const reinjectRelays = () => runAndNotify(() => operations.reinjectRelays());
    const reinjectRelay = requiredFile => runAndNotify(() => operations.reinjectMatching(requiredFile));
    const repairMissingRelay = requiredFile => runAndNotify(() => operations.repairMissingRelays(requiredFile));

    // Session policy: serialize startup/update repairs without trusting a stale session marker.
    let pending = null;
    let forcedPending = null;
    const saveSession = (session, value) => session.set({ [STORAGE_KEY]: value }).catch(error =>
      log('[HHR] No se pudo registrar la re-inyección de esta sesión:', error)
    );
    const ensureReinjected = ({ force = false, fromWakeup = false } = {}) => {
      if (pending) {
        if (!force) return pending;
        // An update/reload must not be swallowed by the in-flight startup check.
        if (!forcedPending) {
          forcedPending = pending.then(() => ensureReinjected({ force: true }))
            .finally(() => { forcedPending = null; });
        }
        return forcedPending;
      }
      pending = (async () => {
        const session = chromeApi.storage?.session;
        const version = String(chromeApi.runtime.getManifest().version || 'unknown');
        if (!force && session) {
          const stored = await session.get(STORAGE_KEY).catch(() => ({}));
          const previous = stored?.[STORAGE_KEY];
          // Avoid fleet-wide tab queries and ping storms on routine 30s MV3 SW wakeups once verified (DEC-219).
          if (fromWakeup && previous === version) {
            return { injectedTabs: 0, failedTabs: 0, complete: true, skipped: true };
          }
          if (previous === version || previous?.attempted === version) {
            const checked = await operations.repairMissingRelays();
            if (checked.injectedTabs) notify(checked.injectedTabs);
            if (checked.complete && previous !== version) await saveSession(session, version);
            return { ...checked, skipped: checked.injectedTabs === 0 && checked.complete };
          }
        }
        if (force) clearVerifiedTab(null);
        const result = await reinjectRelays();
        if (session) await saveSession(session, result.complete ? version : { attempted: version });
        return { ...result, skipped: false };
      })().finally(() => { pending = null; });
      return pending;
    };
    const whenIdle = async () => {
      const running = forcedPending || pending;
      if (running) await running.catch(() => {});
    };

    // Tab lifecycle recovery: repair restored HHR/Eloísa tabs after the first MV3 startup scan.
    const allRelayPatterns = requiredFiles
      .flatMap(file => resolveRelay(file)?.isolatedEntry.matches || []);
    const restoredPatterns = RESTORED_RELAY_FILES
      .flatMap(file => resolveRelay(file)?.isolatedEntry.matches || []);
    const knownIrrelevantTabs = new Set();
    const markIrrelevantTab = tabId => {
      if (tabId == null) return;
      if (knownIrrelevantTabs.size >= 500) knownIrrelevantTabs.clear();
      knownIrrelevantTabs.add(tabId);
    };
    const pendingTabs = new Map();
    const repairActivatedTab = (tabId, { allowVerifiedCache = false } = {}) => {
      if (knownIrrelevantTabs.has(tabId)) return Promise.resolve({ injected: false, healthy: true });
      if (allowVerifiedCache && verifiedInSession.has(tabId)) {
        return Promise.resolve({ injected: false, healthy: true });
      }
      if (pendingTabs.has(tabId)) return pendingTabs.get(tabId);
      const task = (async () => {
        await whenIdle();
        if (allowVerifiedCache) {
          const map = await loadVerified();
          const entry = map.get(tabId);
          if (entry && entry.v === currentVersion()) {
            try {
              const tab = await withTimeout(chromeApi.tabs.get(tabId), timeoutMs, 'No se pudo revalidar la pestaña activa.');
              if (tab && !tab.discarded && tab.status !== 'loading' && originOf(tab.url) === entry.o) {
                verifiedInSession.add(tabId);
                return { injected: false, healthy: true };
              }
            } catch (_error) {
              clearVerifiedTab(tabId);
              return { injected: false, reason: 'tab_unavailable' };
            }
            clearVerifiedTab(tabId);
          }
        }
        const result = await operations.repairActivatedTab(tabId);
        if (result.injected) notify(1);
        else if (result.healthy && result.matched === false) markIrrelevantTab(tabId);
        return result;
      })().finally(() => pendingTabs.delete(tabId));
      pendingTabs.set(tabId, task);
      return task;
    };

    const start = () => {
      if (!chromeApi.scripting || !chromeApi.runtime.onInstalled) return false;
      const verifyOpenTabs = (reason, options) => {
        void ensureReinjected(options).catch(error =>
          log(`[HHR] No se pudo verificar las pestañas al ${reason}:`, error)
        );
      };
      chromeApi.runtime.onInstalled.addListener(() => {
        clearVerifiedTab(null);
        verifyOpenTabs('actualizar', { force: true });
      });
      // Restored tabs may appear after onStartup; tab listeners repair them on load completion.
      chromeApi.runtime.onStartup?.addListener(() => verifyOpenTabs('iniciar Chrome'));
      chromeApi.tabs?.onActivated?.addListener(({ tabId }) => {
        if (knownIrrelevantTabs.has(tabId) || verifiedInSession.has(tabId)) return;
        void repairActivatedTab(tabId, { allowVerifiedCache: true }).catch(error =>
          log('[HHR] No se pudo verificar la pestaña activa:', error)
        );
      });
      chromeApi.tabs?.onRemoved?.addListener(tabId => {
        knownIrrelevantTabs.delete(tabId);
        clearVerifiedTab(tabId);
      });
      chromeApi.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => {
        if (changeInfo?.status === 'loading') {
          clearVerifiedTab(tabId);
          return;
        }
        const hasUrlChange = Boolean(changeInfo?.url);
        const isComplete = changeInfo?.status === 'complete';
        if (!hasUrlChange && !isComplete) return;
        const candidateUrl = changeInfo?.url || tab?.url;
        if (hasUrlChange) {
          const nextOrigin = originOf(candidateUrl);
          const prevOrigin = verifiedTabs?.get(tabId)?.o;
          if (!nextOrigin || (prevOrigin && prevOrigin !== nextOrigin)) clearVerifiedTab(tabId);
        }
        if (candidateUrl) {
          if (allRelayPatterns.some(pattern => matchesPattern(candidateUrl, pattern))) {
            knownIrrelevantTabs.delete(tabId);
          } else {
            markIrrelevantTab(tabId);
            clearVerifiedTab(tabId);
          }
        }
        if (!isComplete ||
            !restoredPatterns.some(pattern => matchesPattern(candidateUrl, pattern))) return;
        clearVerifiedTab(tabId);
        void repairActivatedTab(tabId).catch(error =>
          log('[HHR] No se pudo verificar la pestaña restaurada:', error)
        );
      });
      verifyOpenTabs('despertar el worker', { fromWakeup: true });
      return true;
    };

    return {
      start,
      repairMissingRelay,
      reinjectRelay,
      reinjectRelays,
      reinjectTab,
      ensureReinjected,
      repairActivatedTab,
    };
  };

  root.HhrRelayReinjectionRuntime = Object.freeze({ create, STORAGE_KEY, VERIFIED_TABS_KEY, RELAYS });
})(typeof self !== 'undefined' ? self : globalThis);
