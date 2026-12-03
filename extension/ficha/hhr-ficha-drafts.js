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
  const DISCHARGE_CONFIRM = /^(?:s[ií]|aceptar|confirmar|continuar|descartar|finalizar|emitir|guardar)\b/i;
  const DISCHARGE_DIALOG_CLEAR = /(?:descartar\s+alta|finalizar\s+alta|confirmar\s+alta|emitir\s+alta|egresar\s+paciente)/i;
  const DISCHARGE_PANEL = 'main[data-hhr-ficha-view="discharge"] [data-hhr-discharge="panel"]';
  const DISCHARGE_TEXT = 'textarea:not([aria-hidden="true"]),input:not([type="hidden"]):not([type="checkbox"])' +
    ':not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not(.MuiSelect-nativeInput)';
  const KEEP_MS = 700;
  const DISCHARGE_KEEP_MS = 250;
  const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const foldKey = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f*]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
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
    field.dataset.hhrDraftApplying = '1';
    try {
      field.focus();
      try { field.setSelectionRange(0, field.value.length); } catch { /* Non-selectable input type. */ }
      const typed = document.execCommand?.('insertText', false, text);
      if (!typed || field.value !== text) {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
        field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } finally {
      delete field.dataset.hhrDraftApplying;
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
  // Local drafts for all text fields in Alta (DEC-074): saved rapidly on edit and flushed on leave, Back or tab close.
  const dischargePanel = () => document.querySelector(DISCHARGE_PANEL);
  const dischargeStep = () => words(document.querySelector(
    'main[data-hhr-ficha-view="discharge"] [data-hhr-discharge="steps"] .MuiStepLabel-label.Mui-active'
  )) || 'Alta';
  const isDischargeField = (field, panel = dischargePanel()) => Boolean(
    panel && panel.contains(field) && field.matches?.(DISCHARGE_TEXT) && !field.matches('[role="combobox"]') &&
    !field.disabled && !field.readOnly && !field.closest('[aria-hidden="true"],[hidden],dialog,[role="dialog"]')
  );
  function dischargeEntries(panel) {
    const step = dischargeStep();
    const stepKey = foldKey(step) || 'alta';
    const seen = new Map();
    const entries = [];
    let index = 0;
    for (const field of panel.querySelectorAll(DISCHARGE_TEXT)) {
      if (!isDischargeField(field, panel)) continue;
      index += 1;
      const labelNode = field.labels?.[0] || field.closest('.MuiFormControl-root')?.querySelector('.MuiInputLabel-root,.MuiFormLabel-root');
      const rawLabel = words(labelNode) || (field.getAttribute('aria-label') || '').trim() || (field.placeholder || '').trim();
      const label = rawLabel.replace(/\s*\*\s*$/, '').replace(/:\s*$/, '').trim();
      const stableId = field.id && !/^:r|^mui-/i.test(field.id) ? 'id:' + field.id : '';
      const base = foldKey(rawLabel) || (field.name ? 'name:' + foldKey(field.name) : '') || stableId || ('campo-' + index);
      const count = (seen.get(base) || 0) + 1;
      seen.set(base, count);
      const key = stepKey + '::' + (count > 1 ? base + '#' + count : base);
      entries.push({ field, key, step, label });
    }
    return entries;
  }

  let dischargeState = null;
  let dischargeSeq = 0;

  function ensureDischargeState(encId) {
    if (dischargeState && dischargeState.encId === encId) return dischargeState;
    flushDischarge();
    dischargeState = { encId, dirty: new Map(), timer: 0, checkedKey: '', panel: null, offered: null, applying: false };
    return dischargeState;
  }

  function flushDischarge() {
    if (!dischargeState) return;
    if (dischargeState.timer) {
      clearTimeout(dischargeState.timer);
      dischargeState.timer = 0;
    }
    if (!dischargeState.dirty.size) return;
    const encId = dischargeState.encId;
    const fields = Object.fromEntries(dischargeState.dirty);
    dischargeState.dirty.clear();
    if (!viewOn() || !encId) return;
    void ask({ action: 'keepDischarge', encId, fields });
  }

  function removeDischargeOffers() {
    for (const bar of document.querySelectorAll('.hhr-draft-offer[data-hhr-discharge-draft]')) bar.remove();
  }

  function forgetDischarge(encId = encIdOf()) {
    removeDischargeOffers();
    if (dischargeState && (!encId || dischargeState.encId === encId)) {
      clearTimeout(dischargeState.timer);
      dischargeState.timer = 0;
      dischargeState.dirty.clear();
      dischargeState.offered = null;
    }
    if (encId) void ask({ action: 'forgetDischarge', encId });
  }

  function renderDischargeOffer(panel, encId, draft) {
    panel.querySelector('.hhr-draft-offer[data-hhr-discharge-draft]')?.remove();
    if (!viewOn() || !draft?.fields) return;
    const entries = dischargeEntries(panel);
    const byKey = new Map(entries.map(item => [item.key, item]));
    const restorable = [];
    const otherSteps = [];
    for (const [key, saved] of Object.entries(draft.fields)) {
      const text = typeof saved === 'string' ? saved : String(saved?.text || '');
      if (!text.trim()) continue;
      const entry = byKey.get(key);
      if (entry) {
        if (entry.field.value !== text) restorable.push({ entry, text });
      } else {
        otherSteps.push({ key, step: typeof saved === 'object' ? String(saved?.step || '') : '' });
      }
    }
    if (!restorable.length && !otherSteps.length) return;
    const bar = document.createElement('div');
    bar.className = 'hhr-draft-offer';
    bar.setAttribute('role', 'status');
    const said = document.createElement('span');
    const drop = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Descartar' });
    drop.addEventListener('click', () => {
      forgetDischarge(encId);
      entries[0]?.field.focus();
    });
    if (restorable.length) {
      bar.dataset.hhrDischargeDraft = 'ready';
      const n = restorable.length;
      said.textContent = `Tienes un borrador de Alta sin guardar (${n === 1 ? '1 campo' : n + ' campos'}), ${ago(draft.at)}.`;
      const take = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Recuperar borrador' });
      take.addEventListener('click', () => {
        bar.remove();
        const state = ensureDischargeState(encId);
        state.applying = true;
        try {
          for (const { entry, text } of restorable) {
            if (entry.field.isConnected) write(entry.field, text);
          }
        } finally {
          state.applying = false;
        }
        state.offered = null;
        restorable[0]?.entry.field.focus();
      });
      bar.append(said, take, drop);
    } else {
      bar.dataset.hhrDischargeDraft = 'other-step';
      const n = otherSteps.length;
      const steps = [...new Set(otherSteps.map(item => item.step).filter(Boolean))];
      const where = steps.length ? ' en ' + steps.join(', ') : '';
      said.textContent = `Hay un borrador local de Alta guardado (${n === 1 ? '1 campo' : n + ' campos'}${where}), ${ago(draft.at)}.`;
      bar.append(said, drop);
    }
    panel.prepend(bar);
  }

  function scanDischarge() {
    if (!viewOn()) {
      removeDischargeOffers();
      if (dischargeState) {
        clearTimeout(dischargeState.timer);
        dischargeState = null;
      }
      return;
    }
    const encId = encIdOf();
    const panel = dischargePanel();
    if (!encId || !panel) {
      flushDischarge();
      if (dischargeState) {
        dischargeState.checkedKey = '';
        dischargeState.panel = null;
        dischargeState.offered = null;
      }
      return;
    }
    const state = ensureDischargeState(encId);
    const step = dischargeStep();
    const checkKey = encId + '::' + step;
    if (state.checkedKey === checkKey && state.panel === panel) return;
    if (state.checkedKey) flushDischarge();
    state.checkedKey = checkKey;
    state.panel = panel;
    const seq = ++dischargeSeq;
    ask({ action: 'dischargeDraft', encId }).then(answer => {
      if (seq !== dischargeSeq || !viewOn() || !panel.isConnected || encIdOf() !== encId || dischargeStep() !== step) return;
      state.offered = answer?.draft ? { at: answer.draft.at, fields: { ...(answer.draft.fields || {}) } } : null;
      if (state.offered) renderDischargeOffer(panel, encId, state.offered);
      else panel.querySelector('.hhr-draft-offer[data-hhr-discharge-draft]')?.remove();
    });
  }

  const scan = () => { for (const paper of document.querySelectorAll('.MuiDialog-paper')) watch(paper); leave(); scanDischarge(); };
  let frames = 0;
  // A window is added to the end of the body and its field a moment later: a few frames are looked at.
  const tick = () => { scan(); if (--frames > 0) requestAnimationFrame(tick); };
  const soon = () => { if (frames) return; frames = 20; requestAnimationFrame(tick); };
  document.addEventListener('input', event => {
    const target = event.target;
    if (viewOn() && target?.dataset?.hhrDraftApplying !== '1' && isDischargeField(target)) {
      const encId = encIdOf();
      const panel = dischargePanel();
      if (encId && panel) {
        const state = ensureDischargeState(encId);
        if (!state.applying) {
          const entry = dischargeEntries(panel).find(item => item.field === target);
          if (entry) {
            state.dirty.set(entry.key, { step: entry.step, label: entry.label, text: target.value });
            if (state.offered?.fields) {
              delete state.offered.fields[entry.key];
              renderDischargeOffer(panel, encId, state.offered);
            }
            clearTimeout(state.timer);
            state.timer = setTimeout(flushDischarge, DISCHARGE_KEEP_MS);
          }
        }
      }
    }
    const paper = target.closest?.('.MuiDialog-paper');
    const state = paper && open.get(paper);
    if (!state || target !== fieldOf(paper)) return;
    paper.querySelector('.hhr-draft-offer')?.remove();
    clearTimeout(state.timer);
    state.text = target.value;
    state.timer = setTimeout(() => { state.timer = 0; keep(state, state.text); }, KEEP_MS);
  }, true);
  document.addEventListener('change', event => {
    if (viewOn() && event.target?.dataset?.hhrDraftApplying !== '1' && isDischargeField(event.target)) {
      const encId = encIdOf();
      const panel = dischargePanel();
      const entry = encId && panel && dischargeEntries(panel).find(item => item.field === event.target);
      if (entry) {
        const state = ensureDischargeState(encId);
        if (!state.applying) state.dirty.set(entry.key, { step: entry.step, label: entry.label, text: event.target.value });
      }
      flushDischarge();
    }
  }, true);
  document.addEventListener('focusout', event => {
    if (isDischargeField(event.target)) flushDischarge();
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushDischarge(); });
  for (const type of ['pagehide', 'beforeunload']) window.addEventListener(type, flushDischarge);
  for (const type of ['popstate', 'hashchange', 'hhr:fichamedico-locationchange']) {
    window.addEventListener(type, () => {
      flushDischarge();
      if (dischargeState && dischargeState.encId !== encIdOf()) dischargeState.checkedKey = '';
    });
  }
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
    if (!button) return;
    const paper = button.closest(select.dialogPaper);
    if (paper && viewOn() && DISCHARGE_CONFIRM.test(words(button)) &&
        DISCHARGE_DIALOG_CLEAR.test(words(paper.querySelector(select.dialogTitle)) + ' ' + words(paper.querySelector('.MuiDialogContent-root')))) {
      forgetDischarge();
    }
    if ((button.form && button.type === 'submit') || !SAVE.test(words(button))) return;
    submit(paper);
  }, true);
  function start() {
    globalThis.HhrDomObserverHub.watchBodyChildren(soon);
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDrafts = Object.freeze({
    scan, scanDischarge, flushDischarge, ago, finish,
    stagedFor: encId => staged?.encId === encId && staged.path === location.pathname ? staged : null,
    staged: (draft, event) => { if (draft.encId === encIdOf()) staged = { ...draft, event, path: location.pathname }; },
  });
})();
