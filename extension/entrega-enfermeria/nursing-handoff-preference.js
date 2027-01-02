// Profile preference only. The page receives a display flag, never session or patient data.
// Off unless turned on in Centro HHR · Ajustes: the list of patients does not show «Entrega de turno» (owner, 29-11-2026).
(() => {
  'use strict';
  if (globalThis.HhrNursingHandoffPreference) return;
  const key = 'hhr-nursing-handoff-enabled';
  const cacheKey = 'hhr-nursing-handoff-enabled-v1';
  const mark = 'data-hhr-handoff-enabled';
  let active;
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
    if (!active) return;
    mirror(enabled);
    document.documentElement.toggleAttribute(mark, enabled);
  };
  const onChanged = (changes, area) => {
    if (!active || area !== 'local' || !Object.hasOwn(changes, key)) return;
    revision++;
    display(changes[key].newValue);
  };
  const load = async () => {
    const before = revision;
    const stored = await chrome.storage.local.get(key);
    if (revision === before) display(stored[key]);
  };
  const set = async value => {
    const before = revision;
    await chrome.storage.local.set({ [key]: value === true });
    // Settings can still save in OFF, when there is no change listener to update get().
    if (!active && before === revision) { revision++; enabled = value === true; }
  };
  const setActive = (next, { keepMarks = false } = {}) => {
    if (active === next) return;
    if (active) chrome.storage.onChanged.removeListener(onChanged);
    active = next;
    revision++; // Ignore reads from a previous activation, even after a quick OFF → ON.
    if (!active) {
      // document_start may have restored the mark before the theme changed.
      if (!keepMarks && document.documentElement.hasAttribute(mark)) document.documentElement.removeAttribute(mark);
      return;
    }
    chrome.storage.onChanged.addListener(onChanged);
    void load().catch(() => {});
  };
  globalThis.HhrNursingHandoffPreference = Object.freeze({ get: () => enabled, load, set, setActive });
  let theme = globalThis.HhrFichaThemes?.cached?.();
  if (!theme) {
    const isOff = globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage
      ? globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage()
      : (() => {
          try {
            if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
            const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
            return c !== 'compact' && c !== 'balanced' && c !== 'reading';
          } catch { return true; }
        })();
    theme = isOff ? 'off' : 'compact';
  }
  setActive(theme !== 'off');
})();
