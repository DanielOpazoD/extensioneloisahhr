/**
 * A draft of an evolution is not lost (owner, 29-11-2026). While a note is written in Eloísa's window «Evolución»
 * («Valoración» in Gestión de cuidados), its text is kept on this computer, for the professional who writes it and
 * that patient only (ficha/ficha-memory-runtime.js). If the window is closed or the page reloads before saving,
 * opening it again offers «Recuperar borrador», which writes the text back as typing does, or «Descartar».
 * Saving in the editor prepares an unsigned note. The backup is retired only after Eloísa confirms
 * the pending event or its discard, when that result can be linked to the same draft, or after 24 hours.
 *
 * The offer is the one node this module adds, at the top of Eloísa's window, after its heading.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaDrafts) return;
  const TYPE = globalThis.HhrRayenMessageContract?.types?.FICHA_MEMORY || 'RAYEN_FICHA_MEMORY';
  const NOTE = /^(?:evoluci[oó]n|valoraci[oó]n)$/i;
  const SAVE = /^(?:agregar|modificar|guardar|grabar|firmar|aceptar)\b/i;
  const KEEP_MS = 700;
  const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const request = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError || !answer?.ok ? null : answer));
    } catch (_error) { resolve(null); }
  });
  // Keep the last input ahead of a signature receipt, even if the worker takes time to authorize it.
  let requests = Promise.resolve();
  const ask = message => (requests = requests.then(() => request(message)));
  const encIdOf = (place = location) => globalThis.HhrEloisaMap.episodeOf(place);
  const { select } = globalThis.HhrEloisaMap;
  const fieldOf = paper => paper.querySelector(select.dialogText);
  const isNote = paper => NOTE.test(words(paper.querySelector(select.dialogTitle))) && Boolean(fieldOf(paper));
  // How long ago, in the words of the ficha.
  const ago = at => {
    const minutes = Math.max(1, Math.round((Date.now() - at) / 60000));
    return minutes < 60 ? 'hace ' + minutes + ' min' : 'hace ' + Math.round(minutes / 60) + ' h';
  };

  const open = new Map();
  let staged = null;

  function keep(state, text) {
    if (!text.trim()) {
      if (state.id) void ask({ action: 'forget', encId: state.encId, id: state.id });
      return null;
    }
    state.id = crypto.randomUUID();
    const { encId, id, label } = state;
    return { encId, id, label, ready: ask({ action: 'keep', encId, id, text }) };
  }

  function finish(draft) {
    if (!draft) return;
    if (staged === draft) staged = null;
    void ask({ action: 'forget', encId: draft.encId, id: draft.id });
  }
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
    drop.addEventListener('click', () => { bar.remove(); void ask({ action: 'forget', encId, id: draft.id }); field.focus(); });
    bar.append(said, take, drop);
    const heading = paper.querySelector(':scope > .MuiDivider-root') || paper.firstElementChild;
    heading?.after(bar);
  }
  // With the view off («Eloísa original») nothing is kept nor offered: Eloísa as Rayen draws it.
  const viewOn = () => Boolean(document.documentElement.dataset.hhrFichaTheme && document.documentElement.dataset.hhrFichaTheme !== 'off');
  function watch(paper) {
    const encId = encIdOf();
    if (!viewOn()) return;
    if (!encId || open.has(paper) || !isNote(paper)) return;
    const state = { encId, label: words(paper.querySelector(select.dialogTitle)), timer: 0 };
    open.set(paper, state);
    ask({ action: 'draft', encId }).then(answer => { if (answer?.draft && paper.isConnected) offer(paper, encId, answer.draft); });
  }
  function leave() {
    for (const [paper, state] of open) {
      if (paper.isConnected) continue;
      if (state.timer) {
        clearTimeout(state.timer);
        keep(state, state.text);
      }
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
    state.text = event.target.value;
    state.timer = setTimeout(() => { state.timer = 0; keep(state, state.text); }, KEEP_MS);
  }, true);
  function submit(paper) {
    const state = open.get(paper);
    if (!state || state.encId !== encIdOf() || !viewOn()) return;
    clearTimeout(state.timer);
    state.timer = 0;
    staged = null;
    const draft = keep(state, fieldOf(paper)?.value || '');
    if (draft) globalThis.HhrFichaDialogs?.stageDraft?.(draft);
  }
  document.addEventListener('submit', event => submit(event.target.closest?.(select.dialogPaper)), true);
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    if (!button || (button.form && button.type === 'submit') || !SAVE.test(words(button))) return;
    submit(button.closest(select.dialogPaper));
  }, true);
  function start() {
    new MutationObserver(soon).observe(document.body, { childList: true });
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDrafts = Object.freeze({
    scan, ago, finish,
    stagedFor: encId => staged?.encId === encId && staged.path === location.pathname ? staged : null,
    staged: (draft, event) => { if (draft.encId === encIdOf()) staged = { ...draft, event, path: location.pathname }; },
  });
})();
