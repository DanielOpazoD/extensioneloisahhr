/** One pending return per tab. Chrome keeps session storage in memory across MV3 restarts. */
(() => {
  'use strict';
  const PREFIX = 'hhr-worklist-return-';
  const keyFor = tabId => PREFIX + tabId;
  const operations = new Map();
  const activeTabs = new Set();
  let seeded = null;
  const ensureSeeded = async () => {
    if (seeded) return seeded;
    const store = chrome.storage.session;
    if (typeof store?.getKeys !== 'function') return false;
    seeded = Promise.resolve(store.getKeys()).then(keys => {
      for (const key of keys || []) {
        if (key.startsWith(PREFIX)) {
          const id = Number(key.slice(PREFIX.length));
          if (Number.isInteger(id)) activeTabs.add(id);
        }
      }
      return true;
    }).catch(() => { seeded = null; return false; });
    return seeded;
  };
  // Chrome storage has no compare-and-delete. Order the small number of
  // operations within one tab so a late dismissal cannot erase a newer visit.
  const inTab = (tabId, operation) => {
    const next = (operations.get(tabId) || Promise.resolve()).then(operation, operation);
    operations.set(tabId, next);
    return next.finally(() => { if (operations.get(tabId) === next) operations.delete(tabId); });
  };
  const listPath = raw => (
    self.HhrEloisaMap.isFichaMedico(raw) && self.HhrEloisaMap.isWorklist(raw)
      ? self.HhrEloisaMap.routeOf(raw)
      : ''
  );

  const apply = async (message, key, path, tabId) => {
    if (message.action === 'remember') {
      const s = message.snapshot;
      if (!s || typeof s.entryKey !== 'string' || typeof s.episode !== 'string' ||
          !/^[\w-]{1,80}$/.test(s.entryKey) || !/^[1-9]\d{0,15}$/.test(s.episode) ||
          typeof s.query !== 'string' || s.query.length > 512 || typeof s.tab !== 'string' || s.tab.length > 100 ||
          typeof s.referral !== 'string' || s.referral.length > 128 ||
          ![s.windowY, s.scrollTop, s.rowTop].every(Number.isFinite)) return {};
      const { entryKey, episode, query, tab, referral, windowY, scrollTop, rowTop } = s;
      activeTabs.add(tabId);
      await chrome.storage.session.set({ [key]: {
        receipt: crypto.randomUUID(), path, entryKey, episode, query, tab, referral, windowY, scrollTop, rowTop,
      } });
      return {};
    }
    if (message.action === 'finish') {
      const s = (await chrome.storage.session.get(key))[key];
      if (s?.path === path && s.receipt === message.receipt) {
        activeTabs.delete(tabId);
        await chrome.storage.session.remove(key);
      }
      return {};
    }
    if (message.action !== 'return') return {};
    const s = (await chrome.storage.session.get(key))[key];
    if (!s || s.path !== path || !Array.isArray(message.entryKeys) || !message.entryKeys.includes(s.entryKey) ||
        (message.fromEpisode && message.fromEpisode !== s.episode)) return {};
    return { snapshot: s };
  };
  const handle = async (message, sender) => {
    const originOk = !sender?.url || self.HhrEloisaMap.isFichaMedico(sender.url);
    const path = originOk ? listPath(sender?.tab?.url || sender?.url) : '';
    const tabId = sender?.tab?.id;
    if (!path || sender.id !== chrome.runtime.id || sender.frameId !== 0 || !Number.isInteger(tabId)) return {};
    return inTab(tabId, () => apply(message, keyFor(tabId), path, tabId));
  };
  const clearTab = tabId => inTab(tabId, async () => {
    const known = await ensureSeeded();
    if (known && !activeTabs.has(tabId)) return;
    activeTabs.delete(tabId);
    await chrome.storage.session.remove(keyFor(tabId));
  });
  const isReturnUrl = url =>
    self.HhrEloisaMap.isFichaMedico(url) &&
    (self.HhrEloisaMap.isWorklist(url) || /^[1-9]\d*$/.test(self.HhrEloisaMap.exactEpisodeOf(url)));
  chrome.tabs.onUpdated?.addListener((tabId, { url }) => {
    if (url && !isReturnUrl(url)) return clearTab(tabId);
  });
  chrome.tabs.onRemoved?.addListener(clearTab);
  self.HhrWorklistReturnState = Object.freeze({ handle });
})();
