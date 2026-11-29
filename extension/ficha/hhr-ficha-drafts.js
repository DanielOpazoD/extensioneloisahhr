/**
 * A draft of an evolution is not lost (owner, 29-11-2026). While a note is written in Eloísa's window «Evolución»
 * («Valoración» in Gestión de cuidados), its text is kept on this computer, for the professional who writes it and
 * that patient only (ficha/ficha-memory-runtime.js). If the window is closed or the page reloads before saving,
 * opening it again offers «Recuperar borrador», which writes the text back as typing does, or «Descartar».
 * Saving the note in Eloísa forgets it; so does «Descartar», and so do 24 hours.
 *
 * The offer is the one node this module adds, at the top of Eloísa's window, after its heading.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaDrafts) return;
  const TYPE = globalThis.HhrRayenMessageContract?.types?.FICHA_MEMORY || 'RAYEN_FICHA_MEMORY';
  const EPISODE = /\/dashboard\/encounter-list(?:-nurse)?\/(\d{1,16})(?:[/?#]|$)/;
  const NOTE = /^(?:evoluci[oó]n|valoraci[oó]n)$/i;
  const SAVE = /^(?:guardar|grabar|firmar|aceptar)\b/i;
  const KEEP_MS = 700;
  const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const ask = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError || !answer?.ok ? null : answer));
    } catch (_error) { resolve(null); }
  });
  const encIdOf = (place = location) => EPISODE.exec(place.pathname)?.[1] || '';
  const fieldOf = paper => paper.querySelector('textarea:not([aria-hidden="true"])');
  const isNote = paper => NOTE.test(words(paper.querySelector('#form-dialog-title, .MuiDialogTitle-root, h2'))) && Boolean(fieldOf(paper));
  // How long ago, in the words of the ficha.
  const ago = at => {
    const minutes = Math.max(1, Math.round((Date.now() - at) / 60000));
    return minutes < 60 ? 'hace ' + minutes + ' min' : 'hace ' + Math.round(minutes / 60) + ' h';
  };

  const open = new Map();
  function write(field, text) {
    field.focus();
    field.setSelectionRange(0, field.value.length);
    const typed = document.execCommand?.('insertText', false, text);
    if (!typed || field.value !== text) {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
  }
  function offer(paper, encId, draft) {
    const field = fieldOf(paper);
    if (!field || field.value.trim() || paper.querySelector('.hhr-draft-offer')) return;
    const bar = document.createElement('div');
    bar.className = 'hhr-draft-offer';
    bar.setAttribute('role', 'status');
    const said = document.createElement('span');
    said.textContent = 'Tienes un borrador sin guardar, ' + ago(draft.at) + '.';
    const take = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Recuperar borrador' });
    const drop = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Descartar' });
    take.addEventListener('click', () => { bar.remove(); write(field, draft.text); });
    drop.addEventListener('click', () => { bar.remove(); void ask({ action: 'forget', encId }); field.focus(); });
    bar.append(said, take, drop);
    const heading = paper.querySelector(':scope > .MuiDivider-root') || paper.firstElementChild;
    heading?.after(bar);
  }
  // With the view off («Eloísa original») nothing is kept nor offered: Eloísa as Rayen draws it.
  const viewOn = () => document.documentElement.hasAttribute('data-hhr-ficha-theme');
  function watch(paper) {
    const encId = encIdOf();
    if (!viewOn()) return;
    if (!encId || open.has(paper) || !isNote(paper)) return;
    const state = { encId, timer: 0, saved: 0 };
    open.set(paper, state);
    ask({ action: 'draft', encId }).then(answer => { if (answer?.draft && paper.isConnected) offer(paper, encId, answer.draft); });
  }
  // A window that leaves right after its save button was pressed was saved: its draft goes. Any other way out keeps it.
  function leave() {
    for (const [paper, state] of open) {
      if (paper.isConnected) continue;
      clearTimeout(state.timer);
      if (Date.now() - state.saved < 8_000) void ask({ action: 'forget', encId: state.encId });
      open.delete(paper);
    }
  }
  const scan = () => { for (const paper of document.querySelectorAll('.MuiDialog-paper')) watch(paper); leave(); };
  let frames = 0;
  // A window is added to the end of the body and its field a moment later: a few frames are looked at.
  const tick = () => { scan(); if (--frames > 0) requestAnimationFrame(tick); };
  const soon = () => { if (frames) return; frames = 20; requestAnimationFrame(tick); };
  document.addEventListener('input', event => {
    const paper = event.target.closest?.('.MuiDialog-paper');
    const state = paper && open.get(paper);
    if (!state || event.target !== fieldOf(paper)) return;
    paper.querySelector('.hhr-draft-offer')?.remove();
    clearTimeout(state.timer);
    const text = event.target.value;
    state.timer = setTimeout(() => void ask({ action: 'keep', encId: state.encId, text }), KEEP_MS);
  }, true);
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    const paper = button?.closest('.MuiDialog-paper');
    const state = paper && open.get(paper);
    if (!state || !SAVE.test(words(button))) return;
    // The last words go before the save, in case the window closes at once.
    clearTimeout(state.timer);
    state.saved = Date.now();
    void ask({ action: 'keep', encId: state.encId, text: fieldOf(paper)?.value || '' });
  }, true);
  function start() {
    new MutationObserver(soon).observe(document.body, { childList: true });
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDrafts = Object.freeze({ scan, ago });
})();
