// The size of the text of the ficha and its lists (owner, 29-11-2026), chosen in Centro HHR · Ajustes.
// «Compacta» is the size the views were drawn at; «Cómoda» reads a point larger, with more room between the rows of
// a table, for a screen read from further away. A Chrome profile stores the choice; the page gets one mark on its
// root, read by ficha/hhr-ficha-tokens.css. Eloísa's own view («Eloísa original») is never resized.
(() => {
  'use strict';
  if (globalThis.HhrFichaTextSize) return;
  const key = 'hhr-ficha-text-size-v1';
  const choices = new Map([['compact', 'Compacta'], ['comfortable', 'Cómoda']]);
  const normalize = value => choices.has(value) ? value : 'compact';
  let current = 'compact';
  let revision = 0;
  const apply = value => {
    current = normalize(value);
    globalThis.document?.documentElement.toggleAttribute('data-hhr-text-comfortable', current === 'comfortable');
  };
  let originalOff = false;
  try { originalOff = globalThis.localStorage?.getItem('hhr-eloisa-original') === '1'; } catch { originalOff = false; }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, key)) return;
    revision++;
    if (!originalOff) apply(changes[key].newValue);
  });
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
    save: value => chrome.storage.local.set({ [key]: normalize(value) }),
  });
})();
