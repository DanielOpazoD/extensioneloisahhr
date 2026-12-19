/**
 * Fold a long card to one line, and keep it folded (owner, 29-11-2026). A click on the title of a card with records
 * in a table (Fármacos, Indicaciones libres, Órdenes de atención, Procedimientos…) folds it to its title and how many
 * it holds: «Indicaciones libres · 8». Another click, or Enter, opens it. The choice is kept for whoever makes it
 * (ficha/ficha-memory-runtime.js, by the Eloísa session) and holds for every patient.
 *
 * Only attributes on Eloísa's nodes, read by ficha/hhr-ficha-folds.css. Asked on each pass of
 * ficha/hhr-ficha-reading-labels.js. Exams start folded per encounter, independently of stored choices.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaFolds) return;
  const TYPE = globalThis.HhrRayenMessageContract?.types?.FICHA_MEMORY || 'RAYEN_FICHA_MEMORY';
  const FOLDABLE = ['medicationEntrySection', 'freeIndicationEntrySection', 'noPharmaEntrySection', 'procedureOrderEntrySection',
    'procedureEntrySection', 'referralRequestEntrySection', 'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection',
    'invasiveDeviceEntrySection'];
  const examSections = new Set(['diagnosisTestEntrySection', 'physicalExaminationEntry', 'physicalExamEntryNurseForm']);
  const openExams = new Set();
  let episode;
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
  const byId = (root, id) => {
    const el = root.isConnected ? document.getElementById(id) : null;
    return el && root.contains(el) ? el : (el || !root.isConnected ? root.querySelector('#' + id) : null);
  };
  // A card that can fold: its section, the title it has, and the rows of its table.
  function cards(main) {
    const found = [];
    for (const id of FOLDABLE) {
      const section = byId(main, id);
      if (!section || section.parentElement?.closest('[id$="EntrySection"]')) continue;
      const title = section.querySelector('.MuiCardHeader-title');
      const rows = section.querySelectorAll('table > tbody > tr').length;
      if (title && rows) found.push({ id, section, title, rows });
    }
    // The summary recognises both physical exam layouts, including cards without a section anchor.
    for (const section of main.querySelectorAll('[data-hhr-reading="physical-exam"]')) {
      const title = section.querySelector('[data-hhr-exam-heading]');
      const rows = section.querySelectorAll('table > tbody > tr').length;
      const id = section.hasAttribute('data-hhr-nurse-exam') ? 'physicalExamEntryNurseForm' : 'physicalExaminationEntry';
      if (title && rows) found.push({ id, section, title, rows });
    }
    return found;
  }
  function apply(main) {
    if (main && !owned()) return;
    const current = main && globalThis.HhrEloisaMap?.episodeOf(location);
    if (!main || episode !== current || lastMain !== main) openExams.clear();
    episode = current;
    lastMain = main;
    const set = marks.set;
    marks.begin();
    if (main) {
      listen();
      load();
      const interactive = 'button,a[href],input,select,textarea,summary,[role=button],[role=link],[contenteditable=true]';
      for (const { id, section, title, rows } of cards(main)) {
        // Never turn a native control or its label into our fold button.
        if (title.matches('button,a[href],summary') || title.parentElement?.closest(interactive) ||
            title.querySelector(interactive + ',[tabindex]') || ['button','link'].includes(marks.original(title, 'role'))) continue;
        const folded = examSections.has(id) ? !openExams.has(id) : Boolean(folds?.has(id));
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
    if (examSections.has(id)) {
      if (openExams.has(id)) openExams.delete(id); else openExams.add(id);
      apply(lastMain);
      return;
    }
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
  // A quick reinjection can restart the presentation in the same isolated world.
  // Reuse its marks and restore the two listeners when the summary mounts again.
  let listening = false, retired = false;
  const owned = () => !retired && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  function dispose(superseded = false) {
    if (superseded) retired = true;
    document.removeEventListener('click', onToggle, true);
    document.removeEventListener('keydown', onToggle, true);
    listening = false;
    if (!superseded) apply(null);
  }
  function onToggle(event) {
    if (!owned()) { dispose(true); return; }
    const title = event.target.closest?.('[data-hhr-fold-title]');
    if (!title) return;
    if (event.type === 'keydown') {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (event.repeat) return;
    }
    toggle(title);
  }
  function listen() {
    if (listening || !owned()) return;
    document.addEventListener('click', onToggle, true);
    document.addEventListener('keydown', onToggle, true);
    listening = true;
  }

  globalThis.HhrFichaFolds = Object.freeze({ apply, dispose, clear: () => apply(null), reset: () => { apply(null); folds = null; asked = false; } });
  globalThis.HhrFichaMarks.pass('folds', apply, () => apply(null));
})();
