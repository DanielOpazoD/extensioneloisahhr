/**
 * Ficha Médico transport runtime (classic UMD for the MV3 service worker).
 *
 * Owns tab selection, bounded messages, census snapshots, encounter navigation and the
 * Ficha Médico health/session probes. The background worker remains the protocol orchestrator.
 */
(function (root) {
  'use strict';

  const FICHAMEDICO_MATCH = 'https://fichamedico.rayensalud.cl/*';

  const assertFunction = (value, name) => { if (typeof value !== 'function') throw new Error(`Falta la dependencia ${name}.`); return value; };
  const assertPositiveTimeout = (v, n) => { if (!Number.isFinite(v) || v <= 0) throw new Error(`El timeout ${n} no es válido.`); return v; };
  const create = dependencies => {
    const deps = dependencies || {}, chromeApi = deps.chrome;
    const tabs = chromeApi?.tabs, windows = chromeApi?.windows, { extensionHealth, encounterNavigation } = deps;
    const withTimeout = assertFunction(deps.withTimeout, 'withTimeout');
    const tabMessageTimeoutMs = assertPositiveTimeout(deps.tabMessageTimeoutMs, 'tabMessageTimeoutMs');
    const healthProbeTimeoutMs = assertPositiveTimeout(deps.healthProbeTimeoutMs, 'healthProbeTimeoutMs');
    if (!tabs) throw new Error('Falta la dependencia chrome.tabs.');
    ['query', 'sendMessage', 'update', 'create'].forEach(method => assertFunction(tabs[method], `chrome.tabs.${method}`));
    assertFunction(windows?.update, 'chrome.windows.update');
    ['orderTabs', 'probeTabs'].forEach(m => assertFunction(extensionHealth?.[m], `extensionHealth.${m}`));
    ['normalizeEncounterId', 'orderEncounterTabs', 'buildEncounterUrl']
      .forEach(m => assertFunction(encounterNavigation?.[m], `encounterNavigation.${m}`));

    const sendRawMessage = (tabId, message) => tabs.sendMessage(tabId, message);
    const sendHealthProbe = root.HhrConnectionRelayRecovery.createHealthProbe({
      sendMessage: sendRawMessage, withTimeout, timeoutMs: healthProbeTimeoutMs,
      recoverMissingReceiver: deps.recoverMissingReceiver, timeoutMessage: 'La pestaña no respondió a la verificación de conexión.',
    });
    const sendTabMessage = root.HhrConnectionRelayRecovery.createMessageSender({
      sendMessage: sendRawMessage, withTimeout, timeoutMs: tabMessageTimeoutMs,
      recoverMissingReceiver: deps.recoverMissingReceiver,
      timeoutMessage: 'La pestaña de Ficha Médico no respondió dentro del tiempo esperado.',
    });

    const responsiveTabs = async ordered => {
      const candidates = ordered.filter(tab => tab && tab.id != null);
      const settled = await Promise.allSettled(candidates.map(tab => sendHealthProbe(tab.id, { type: 'RAYEN_EXTENSION_HEALTH_PING' })));
      const ready = candidates.filter((_tab, index) => settled[index]?.status === 'fulfilled' && settled[index].value?.ready === true);
      return ready.length ? ready : candidates;
    };

    const setAutoDiscardable = (tabId, autoDiscardable) => {
      try { Promise.resolve(tabs.update(tabId, { autoDiscardable })).catch(() => {}); } catch (_e) {}
    };

    const maybeProtectSourceTab = (urlMatch, matchingTabs, activeTabId) => {
      if (urlMatch !== FICHAMEDICO_MATCH) return;
      for (const candidate of matchingTabs) {
        if (candidate?.id == null) continue;
        const protect = candidate.id === activeTabId;
        if (protect ? candidate.autoDiscardable !== false : candidate.autoDiscardable === false) setAutoDiscardable(candidate.id, !protect);
      }
    };

    const pendingMainFallback = new Map();
    const ensureMainCensusFallback = async tabId => {
      const files = root.HhrCenterBundleContract?.mainCensusFallbackFiles;
      const scripting = chromeApi?.scripting;
      if (!Number.isInteger(tabId) || !Array.isArray(files) || !files.length || typeof scripting?.executeScript !== 'function') return;
      if (pendingMainFallback.has(tabId)) return pendingMainFallback.get(tabId);
      const task = (async () => {
        try {
          const [probe] = await withTimeout(
            scripting.executeScript({
              target: { tabId, allFrames: false }, world: 'MAIN',
              func: () => Boolean(globalThis.HhrFichaMedicoMainCensusBridge && globalThis.HhrFichaMedicoCensusRuntime),
            }),
            healthProbeTimeoutMs, 'No se pudo comprobar el lector de respaldo de Ficha Médico.'
          );
          if (probe?.result === true) return;
          await withTimeout(
            scripting.executeScript({ target: { tabId, allFrames: false }, world: 'MAIN', files: [...files] }),
            tabMessageTimeoutMs, 'No se pudo cargar el lector de respaldo de Ficha Médico.'
          );
        } catch (_error) { /* Leave RAYEN_READ to report or retry on another responsive tab. */ }
      })().finally(() => { if (pendingMainFallback.get(tabId) === task) pendingMainFallback.delete(tabId); });
      pendingMainFallback.set(tabId, task);
      return task;
    };

    let lastFichaTabId = null;
    const sendToMatchingTab = async (urlMatch, message, noTabError, noAnswerError) => {
      const matchingTabs = await tabs.query({ url: urlMatch });
      if (!matchingTabs.length) return { error: noTabError };
      const singleInfo = matchingTabs.length === 1 && message?.type === 'RAYEN_FM_GET_FETCH_INFO' && matchingTabs[0]?.id != null;
      const ordered = singleInfo ? matchingTabs : await responsiveTabs(extensionHealth.orderTabs(matchingTabs));
      let lastError = 'Sin respuesta de la pestaña.', lastTimeoutStage;
      for (const tab of ordered) {
        try {
          if (message?.type === 'RAYEN_READ') await ensureMainCensusFallback(tab.id);
          const response = await sendTabMessage(tab.id, message);
          if (response && !response.error) {
            if (urlMatch === FICHAMEDICO_MATCH) lastFichaTabId = tab.id;
            maybeProtectSourceTab(urlMatch, matchingTabs, tab.id);
            return response;
          }
          if (response && response.error) {
            lastError = String(response.error);
            lastTimeoutStage = response.timeoutStage === 'ficha_main_relay' ? 'ficha_main_relay' : undefined;
          }
        } catch (error) {
          lastError = String((error && error.message) || error);
          lastTimeoutStage = error?.code === 'HHR_TIMEOUT' ? 'ficha_tab_relay' : undefined;
        }
      }
      return { error: noAnswerError + ' Detalle: ' + lastError, ...(lastTimeoutStage ? { timeoutStage: lastTimeoutStage } : {}) };
    };

    const handleSnapshotRequest = () => sendToMatchingTab(
      FICHAMEDICO_MATCH, { type: 'RAYEN_READ' },
      'No hay una pestaña de Rayen (Ficha Médico) abierta. Ábrela e inicia sesión.',
      'No se pudo leer Rayen. Recarga la pestaña de Ficha Médico (Cmd+R) para activar la extensión y reintenta.'
    );

    const handleOpenEncounter = async (encId, routeHint) => {
      const normalizedEncounterId = encounterNavigation.normalizeEncounterId(encId);
      if (!normalizedEncounterId) return { ok: false, reused: false, error: 'El episodio clínico no es válido.' };
      try {
        const matchingTabs = await tabs.query({ url: FICHAMEDICO_MATCH });
        const existingTab = encounterNavigation.orderEncounterTabs(matchingTabs)[0];
        const reused = Boolean(existingTab && existingTab.id != null);
        const targetUrl = encounterNavigation.buildEncounterUrl(normalizedEncounterId, existingTab?.url, routeHint);
        const tab = reused
          ? await tabs.update(existingTab.id, { url: targetUrl, active: true })
          : await tabs.create({ url: targetUrl, active: true });
        if (tab?.windowId != null) { try { await windows.update(tab.windowId, { focused: true }); } catch (_e) {} }
        return { ok: true, reused };
      } catch (error) { return { ok: false, reused: false, error: 'No se pudo abrir Ficha Médico: ' + String(error?.message || error) }; }
    };

    const health = (runtimeGeneration, targetTabIds) =>
      extensionHealth.resolveTabs(tabs, FICHAMEDICO_MATCH, targetTabIds).then(matchingTabs => {
        const readyIds = [];
        return extensionHealth.probeTabs({
          tabs: matchingTabs, preferExpiryPublisher: true,
          sendMessage: (id, msg) => sendHealthProbe(id, msg).then(r => { if (r?.ready === true) readyIds.push(id); return r; }),
          missingMessage: 'Abre Ficha Médico e inicia sesión para sincronizar.',
          staleMessage: 'Abre una pestaña nueva de Ficha Médico para activar la extensión vigente.',
          healthMessage: { type: 'RAYEN_EXTENSION_HEALTH_PING', ...(runtimeGeneration ? { runtimeGeneration } : {}) },
        }).then(report => {
          if (report?.status === 'ready' && readyIds.length) maybeProtectSourceTab(FICHAMEDICO_MATCH, matchingTabs, readyIds[0]);
          return report;
        });
      });

    const senderTabId = sender => {
      const id = sender?.tab?.id, url = String(sender?.tab?.url || sender?.url || '');
      return id != null && url.startsWith('https://fichamedico.rayensalud.cl/') ? id : null;
    };

    const inflightDirect = new Map(), cachedDirect = new Map(), directGen = new Map();
    let inflightShared = null, cachedShared = null, cacheGen = 0;
    const invalidateFetchInfoCache = tabId => {
      if (tabId != null) {
        cachedDirect.delete(tabId);
        if (inflightDirect.has(tabId)) directGen.set(tabId, (directGen.get(tabId) || 0) + 1);
        else directGen.delete(tabId);
      } else { cachedDirect.clear(); directGen.clear(); }
      if (tabId != null && cachedShared?.tabId != null && cachedShared.tabId !== tabId) return;
      cacheGen += 1; cachedShared = null;
    };
    const cloneFetchInfoResult = result => (result?.info ? { info: Object.freeze({ ...result.info }) } : result);
    const isFresh = (entry, maxAgeMs) => Boolean(entry && maxAgeMs > 0 && Date.now() - entry.at < maxAgeMs &&
      (!Number.isFinite(entry.info.expiresAt) || entry.info.expiresAt > Date.now() + 15_000));

    const readDirectFetchInfo = async (directTabId, includeDomHints = false) => {
      try {
        const msg = includeDomHints ? { type: 'RAYEN_FM_GET_FETCH_INFO', includeDomHints: true } : { type: 'RAYEN_FM_GET_FETCH_INFO' };
        const direct = await sendTabMessage(directTabId, msg);
        if (direct?.info?.token && direct.info.apiOrigin) return { info: direct.info };
        return { error: direct?.error || 'La pestaña emisora no entregó una sesión clínica válida.' };
      } catch (_error) {
        return { error: 'No se pudo verificar la sesión de la pestaña emisora. Recárgala e inicia sesión nuevamente.' };
      }
    };

    const readSharedFetchInfo = async (includeDomHints = false) => {
      const gen = cacheGen;
      const msg = includeDomHints ? { type: 'RAYEN_FM_GET_FETCH_INFO', includeDomHints: true } : { type: 'RAYEN_FM_GET_FETCH_INFO' };
      const infoResponse = await sendToMatchingTab(
        FICHAMEDICO_MATCH, msg,
        'No hay una pestaña de Ficha Médico abierta. Ábrela e inicia sesión.',
        'No se pudo obtener la sesión de Ficha Médico. Recarga la página (Cmd+R) y reintenta.'
      );
      if (infoResponse.error || !infoResponse.info?.token || !infoResponse.info?.apiOrigin) {
        if (gen === cacheGen) cachedShared = null;
        return { error: infoResponse.error || 'Sin sesión de Ficha Médico. Recarga la página e inicia sesión.' };
      }
      if (!includeDomHints && gen === cacheGen) cachedShared = { info: infoResponse.info, at: Date.now(), tabId: lastFichaTabId };
      return { info: infoResponse.info };
    };

    const getFetchInfo = async sender => {
      const includeDomHints = Boolean(sender?.includeDomHints === true), maxAgeMs = Number(sender?.maxAgeMs) || 0;
      const directTabId = senderTabId(sender && 'sender' in sender ? sender.sender : sender);
      if (directTabId != null) {
        if (includeDomHints) return cloneFetchInfoResult(await readDirectFetchInfo(directTabId, true));
        if (sender?.forceFresh === true) { invalidateFetchInfoCache(directTabId); return cloneFetchInfoResult(await readDirectFetchInfo(directTabId, false)); }
        const hit = cachedDirect.get(directTabId);
        if (isFresh(hit, maxAgeMs)) return cloneFetchInfoResult({ info: hit.info });
        let task = inflightDirect.get(directTabId);
        if (!task) {
          const gen = cacheGen, tGen = directGen.get(directTabId) || 0;
          task = readDirectFetchInfo(directTabId, false).then(res => {
            if (gen === cacheGen && (directGen.get(directTabId) || 0) === tGen) {
              if (res?.info) cachedDirect.set(directTabId, { info: res.info, at: Date.now() }); else cachedDirect.delete(directTabId);
            }
            return res;
          }).finally(() => { if (inflightDirect.get(directTabId) === task) inflightDirect.delete(directTabId); });
          inflightDirect.set(directTabId, task);
        }
        return cloneFetchInfoResult(await task);
      }
      if (includeDomHints) return cloneFetchInfoResult(await readSharedFetchInfo(true));
      if (sender?.forceFresh === true) { invalidateFetchInfoCache(); return cloneFetchInfoResult(await readSharedFetchInfo(false)); }
      if (isFresh(cachedShared, maxAgeMs)) return cloneFetchInfoResult({ info: cachedShared.info });
      if (!inflightShared) inflightShared = readSharedFetchInfo(false).finally(() => { inflightShared = null; });
      return cloneFetchInfoResult(await inflightShared);
    };

    return Object.freeze({ sendToMatchingTab, handleSnapshotRequest, handleOpenEncounter, health, getFetchInfo, invalidateFetchInfoCache });
  };
  const api = Object.freeze({ create });
  root.HhrFichaMedicoTransportRuntime = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
