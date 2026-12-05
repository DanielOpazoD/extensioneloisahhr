/**
 * Fold a long card to one line, and keep it folded (owner, 29-11-2026). A click on the title of a card with records
 * in a table (Fármacos, Indicaciones libres, Órdenes de atención, Procedimientos…) folds it to its title and how many
 * it holds: «Indicaciones libres · 8». Another click, or Enter, opens it. The choice is kept for whoever makes it
 * (ficha/ficha-memory-runtime.js, by the Eloísa session) and holds for every patient.
 *
 * Only attributes on Eloísa's nodes, read by ficha/hhr-ficha-folds.css. Asked on each pass of
 * ficha/hhr-ficha-reading-labels.js; nothing is folded until the choice is known.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaFolds) return;
  const TYPE = globalThis.HhrRayenMessageContract?.types?.FICHA_MEMORY || 'RAYEN_FICHA_MEMORY';
  const FOLDABLE = ['medicationEntrySection', 'freeIndicationEntrySection', 'noPharmaEntrySection', 'procedureOrderEntrySection',
    'procedureEntrySection', 'referralRequestEntrySection', 'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection',
    'invasiveDeviceEntrySection'];
  const ask = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError || !answer?.ok ? null : answer));
    } catch (_error) { resolve(null); }
  });
  let folds = null, asked = false, lastMain = null;
  const marks = globalThis.HhrFichaMarks.owner('folds');

  function load() {
    if (asked) return;
    asked = true;
    ask({ action: 'folds' }).then(answer => { folds = new Set(answer?.folds || []); if (lastMain?.isConnected) apply(lastMain); });
  }
  // A card that can fold: its section, the title it has, and the rows of its table.
  function cards(main) {
    const found = [];
    for (const id of FOLDABLE) {
      const section = main.querySelector('#' + id);
      if (!section || section.parentElement?.closest('[id$="EntrySection"]')) continue;
      const title = section.querySelector('.MuiCardHeader-title');
      const rows = section.querySelectorAll('table > tbody > tr').length;
      if (title && rows) found.push({ id, section, title, rows });
    }
    return found;
  }
  function apply(main) {
    lastMain = main;
    const set = marks.set;
    marks.begin();
    if (main) {
      load();
      for (const { id, section, title, rows } of cards(main)) {
        const folded = Boolean(folds?.has(id));
        set(title, 'role', 'button');
        set(title, 'tabindex', '0');
        set(title, 'aria-expanded', String(!folded));
        set(title, 'title', folded ? 'Desplegar' : 'Plegar');
        set(title, 'data-hhr-fold-title', id);
        // «Fármacos (14)» already says how many: its count is not said twice.
        set(title, 'data-hhr-fold-count', /\(\d+\)\s*$/.test(title.textContent) ? null : String(rows));
        set(section, 'data-hhr-folded', folded ? '' : null);
      }
    }
    // What is not marked in this pass is given back as Eloísa had it (ficha/hhr-ficha-marks.js).
    marks.end();
  }
  function toggle(title) {
    const id = title.getAttribute('data-hhr-fold-title');
    if (!id || !folds) return;
    const folded = !folds.has(id);
    if (folded) folds.add(id); else folds.delete(id);
    apply(lastMain);
    void ask({ action: 'fold', id, text: folded ? 'folded' : 'open' });
  }
  const OWNER = 'hhrFoldsOwner';
  const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  document.documentElement.dataset[OWNER] = token;
  let disposed = false;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const owned = () => !disposed && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  const dispose = (superseded = false) => {
    if (disposed) return;
    disposed = true;
    controller?.abort();
    if (!superseded) apply(null);
  };
  const captureOpts = controller ? { capture: true, signal: controller.signal } : true;
  document.addEventListener('click', event => {
    if (!owned()) { dispose(true); return; }
    const title = event.target.closest?.('[data-hhr-fold-title]');
    if (title) toggle(title);
  }, captureOpts);
  document.addEventListener('keydown', event => {
    if (!owned()) { dispose(true); return; }
    const title = event.target.closest?.('[data-hhr-fold-title]');
    if (title && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); toggle(title); }
  }, captureOpts);

  globalThis.HhrFichaFolds = Object.freeze({ apply, dispose, clear: () => apply(null), reset: () => { apply(null); folds = null; asked = false; } });
  globalThis.HhrFichaMarks.pass('folds', apply, () => apply(null));
})();
