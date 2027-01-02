// The size of the text of the ficha and its lists (owner, 29-11-2026), chosen in Centro HHR · Ajustes.
// «Compacta» is the size the views were drawn at; «Cómoda» reads a point larger, with more room between the rows of
// a table, for a screen read from further away. A Chrome profile stores the choice; the page gets one mark on its
// root, read by ficha/hhr-ficha-tokens.css. Eloísa's own view («Eloísa original») is never resized.
(() => {
  'use strict';
  const OWNER = 'hhrTextSizeOwner';
  const token = Math.random().toString(36).slice(2);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const rootEl = globalThis.document?.documentElement;
  if (rootEl) rootEl.dataset[OWNER] = token;
  const owned = () => (!rootEl || rootEl.dataset[OWNER] === token) &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  const key = 'hhr-ficha-text-size-v1';
  const themeKey = 'hhr-ficha-theme-v1';
  const choices = new Map([['compact', 'Compacta'], ['comfortable', 'Cómoda']]);
  const normalize = value => choices.has(value) ? value : 'compact';
  let current = 'compact';
  let revision = 0;
  const apply = value => {
    current = normalize(value);
    globalThis.document?.documentElement.toggleAttribute('data-hhr-text-comfortable', !originalOff && current === 'comfortable');
  };
  const isActiveTheme = value => value === 'compact' || value === 'balanced' || value === 'reading';
  let originalOff = globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage
    ? globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage()
    : (() => {
        try {
          if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
          return !isActiveTheme(globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1'));
        } catch { return true; }
      })();
  const onChanged = (changes, area) => {
    if (!owned()) {
      try { chrome.storage.onChanged.removeListener(onChanged); } catch { /* invalidated context */ }
      return;
    }
    if (area !== 'local') return;
    if (Object.hasOwn(changes, themeKey)) {
      originalOff = !isActiveTheme(changes[themeKey].newValue);
      if (originalOff) globalThis.document?.documentElement.removeAttribute('data-hhr-text-comfortable');
      else void load().catch(() => {});
    }
    if (!Object.hasOwn(changes, key)) return;
    revision++;
    if (!originalOff) apply(changes[key].newValue);
  };
  chrome.storage.onChanged.addListener(onChanged);
  async function load() {
    const before = revision;
    const stored = await chrome.storage.local.get(key);
    if (revision === before) {
      if (originalOff) current = normalize(stored[key]);
      else apply(stored[key]);
    }
    return current;
  }
  if (!originalOff) void load().catch(() => {});
  globalThis.HhrFichaTextSize = Object.freeze({
    choices: () => [...choices], get: () => current, load,
    save: async value => chrome.storage.local.set({ [key]: normalize(value) }),
  });
})();
