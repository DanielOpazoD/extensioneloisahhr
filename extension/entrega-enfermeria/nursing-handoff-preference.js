// Profile preference only. The page receives a display flag, never session or patient data.
// Off unless turned on in Centro HHR · Ajustes: the list of patients does not show «Entrega de turno» (owner, 29-11-2026).
(() => {
  'use strict';
  const key = 'hhr-nursing-handoff-enabled';
  const cacheKey = 'hhr-nursing-handoff-enabled-v1';
  const storage = chrome.storage.local;
  let enabled = false;
  let revision = 0;
  const mirror = value => {
    try {
      if (value) globalThis.localStorage?.setItem(cacheKey, '1');
      else globalThis.localStorage?.removeItem(cacheKey);
    } catch { /* Non-storage contexts fall back to chrome.storage.local. */ }
  };
  const display = value => {
    enabled = value === true;
    mirror(enabled);
    document.documentElement.toggleAttribute('data-hhr-handoff-enabled', enabled);
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, key)) return;
    revision++;
    display(changes[key].newValue);
  });
  const load = async () => {
    const before = revision;
    const stored = await storage.get(key);
    if (revision === before) display(stored[key]);
  };
  globalThis.HhrNursingHandoffPreference = Object.freeze({
    get: () => enabled, load,
    set: value => storage.set({ [key]: value === true }),
  });
  void load().catch(() => {});
})();
