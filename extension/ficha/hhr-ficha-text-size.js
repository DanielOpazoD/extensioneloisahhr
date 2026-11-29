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
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, key)) return;
    revision++;
    apply(changes[key].newValue);
  });
  async function load() {
    const before = revision;
    const stored = await chrome.storage.local.get(key);
    if (revision === before) apply(stored[key]);
    return current;
  }
  void load().catch(() => {});
  globalThis.HhrFichaTextSize = Object.freeze({
    choices: () => [...choices], get: () => current, load,
    save: value => chrome.storage.local.set({ [key]: normalize(value) }),
  });
})();
