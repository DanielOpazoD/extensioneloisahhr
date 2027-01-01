/** Stable identity for this extension installation + MAIN-world generation recovery (MV3 safe). */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'hhrRuntimeGenerationV1';
  const MAIN_WORLD_GENERATION_KEY = '__hhrExtensionRuntimeGenerationV1__';
  // HHR is absent: it has no persistent MAIN reader or credential authority.
  const SOURCE_TAB_MATCHES = [
    'https://fichamedico.rayensalud.cl/*',
    'https://hospitalizado.rayensalud.cl/*',
  ];
  const isGeneration = value => /^[a-f0-9-]{20,}$/i.test(String(value || ''));

  const readMainWorldGeneration = () => {
    const value = globalThis.__hhrExtensionRuntimeGenerationV1__;
    return typeof value === 'string' ? value : '';
  };

  const readTab = async (chromeApi, tab) => {
    if (!Number.isInteger(tab?.id)) return { status: 'unreadable', generation: '' };
    try {
      const results = await chromeApi.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        world: 'MAIN',
        func: readMainWorldGeneration,
      });
      const generation = String(results?.[0]?.result || '');
      return isGeneration(generation)
        ? { status: 'generation', generation }
        : { status: 'absent', generation: '' };
    } catch (_error) {
      return { status: 'unreadable', generation: '' };
    }
  };

  const consensus = readings => {
    // An absent marker means no reader; an unreadable reader is ambiguous and fails closed.
    if (readings.some(reading => reading.status === 'unreadable')) return null;
    const distinct = [...new Set(readings
      .filter(reading => reading.status === 'generation')
      .map(reading => reading.generation))];
    return distinct.length === 1 ? distinct[0] : null;
  };

  const recover = async ({ chromeApi, now }) => {
    if (!chromeApi.tabs?.query || !chromeApi.scripting?.executeScript) return null;
    const tabs = await chromeApi.tabs.query({ url: SOURCE_TAB_MATCHES }).catch(() => []);
    const generation = consensus(await Promise.all(tabs.map(tab => readTab(chromeApi, tab))));
    return generation ? { id: generation, createdAt: now() } : null;
  };

  root.HhrRuntimeGenerationRecovery = Object.freeze({ recover });

  const installMainWorldGeneration = generation => {
    const key = '__hhrExtensionRuntimeGenerationV1__';
    const existing = Object.getOwnPropertyDescriptor(globalThis, key);
    if (existing) return existing.value === generation;
    Object.defineProperty(globalThis, key, {
      value: generation,
      configurable: false,
      enumerable: false,
      writable: false,
    });
    return true;
  };

  const create = ({ chromeApi, cryptoApi = root.crypto, now = () => Date.now() }) => {
    let pending = null;
    const makeRecord = () => ({
      id: cryptoApi.randomUUID(),
      createdAt: now(),
    });
    const isRecord = value => Boolean(
      value &&
      typeof value.id === 'string' &&
      isGeneration(value.id) &&
      Number.isFinite(value.createdAt)
    );

    // Store only the non-secret marker locally, independent of open Rayen tabs.
    const remember = async record => {
      try { await chromeApi.storage.local?.set({ [STORAGE_KEY]: record }); }
      catch (_error) { /* The session copy still keeps the current worker usable. */ }
    };
    const persist = async record => {
      await chromeApi.storage.session.set({ [STORAGE_KEY]: record });
      await remember(record);
      return record;
    };
    const get = () => {
      if (pending) return pending;
      pending = chromeApi.storage.session.get(STORAGE_KEY)
        .then(async stored => {
          const record = stored && stored[STORAGE_KEY];
          if (isRecord(record)) {
            let localCopy = null;
            try { localCopy = (await chromeApi.storage.local?.get(STORAGE_KEY))?.[STORAGE_KEY]; } catch { /* ignore */ }
            if (localCopy?.id !== record.id) await remember(record); // Migrate a running pre-update installation once.
            return record;
          }
          let remembered;
          try {
            remembered = (await chromeApi.storage.local?.get(STORAGE_KEY))?.[STORAGE_KEY];
          } catch (_error) { /* Fall back to the surviving MAIN readers. */ }
          if (isRecord(remembered)) return persist(remembered);
          const recovered = await root.HhrRuntimeGenerationRecovery?.recover({ chromeApi, now });
          return persist(recovered || makeRecord());
        })
        .catch(error => {
          pending = null;
          throw error;
        });
      return pending;
    };

    // MAIN-reader consensus migrates older installations without a local copy.
    const start = () => Boolean(chromeApi.storage?.session);

    const getContext = version => get().then(generation => ({
      version,
      runtimeGeneration: generation.id,
      runtimeStartedAt: generation.createdAt,
    }));

    const bindMainWorldDetailed = async (sender, generation) => {
      const tabId = Number(sender && sender.tab && sender.tab.id);
      const url = String(sender && (sender.url || sender.tab && sender.tab.url) || '');
      if (!Number.isInteger(tabId)) return 'not_applicable';
      if (!url) return 'transient_error';
      if (!/^https:\/\/(fichamedico|hospitalizado)\.rayensalud\.cl\//.test(url)) {
        return 'not_applicable';
      }
      const frameId = Number.isInteger(sender && sender.frameId) ? sender.frameId : 0;
      try {
        const results = await chromeApi.scripting.executeScript({
          target: { tabId, frameIds: [frameId] },
          world: 'MAIN',
          func: installMainWorldGeneration,
          args: [generation],
        });
        if (!Array.isArray(results) || results.length === 0) return 'transient_error';
        if (results.some(result => result && result.result === true)) return 'bound';
        if (results.some(result => result && result.result === false)) return 'mismatch';
        return 'transient_error';
      } catch (_error) {
        return 'transient_error';
      }
    };

    const bindMainWorld = async (sender, generation) => (
      (await bindMainWorldDetailed(sender, generation)) === 'bound'
    );

    const getContextForSender = async (version, sender) => {
      const context = await getContext(version);
      const outcome = await bindMainWorldDetailed(sender, context.runtimeGeneration);
      // Do not poison bridge-generation.js cache on transient document_start navigation races (DEC-219).
      if (outcome === 'transient_error') {
        return { version: context.version, runtimeStartedAt: context.runtimeStartedAt, mainBound: false, retryable: true };
      }
      if (outcome === 'bound') return { ...context, mainBound: true };
      if (outcome === 'mismatch') return { ...context, mainBound: false };
      return context;
    };

    return Object.freeze({ bindMainWorld, get, getContext, getContextForSender, start });
  };

  root.HhrRuntimeGeneration = Object.freeze({
    create,
    installMainWorldGeneration,
    MAIN_WORLD_GENERATION_KEY,
    STORAGE_KEY,
  });
})(typeof self !== 'undefined' ? self : globalThis);
