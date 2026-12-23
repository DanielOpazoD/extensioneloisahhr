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
  const NOTE = /^(?:(?:nueva|agregar|registrar|editar) )?(?:evoluci[oó]n|valoraci[oó]n)(?: cl[ií]nica| m[eé]dica| de enfermer[ií]a)?$/i;
  const CONTEXT_DIALOGS = [
    { match: /^enmendar\b/i, scope: 'amend', name: 'Enmienda' },
    { match: /\binterconsulta\b/i, scope: 'referral', name: 'Interconsulta' },
    { match: /\b(?:intervenci[oó]n\s+quir[uú]rgica|solicitud\s+quir[uú]rgica|cirug[ií]a)\b/i, scope: 'surgery', name: 'Solicitud quirúrgica' },
  ];
  const INLINE_SECTIONS = [
    { id: 'shiftChangeEntrySection', cardId: 'shiftChangeObservation', scope: 'handoff', name: 'Entrega de turno' },
    { id: 'alertEntrySection', cardId: 'alertEntries', scope: 'alert', name: 'Alerta' },
  ];
  const IGNORED_ALERT_VALUE = /^no\s+reanimaci[oó]n$/i;
  const SAVE = /^(?:agregar|modificar|guardar|grabar|firmar|aceptar)\b/i;
  const DISCHARGE_CONFIRM = /^(?:s[ií]|aceptar|confirmar|continuar|descartar|finalizar|emitir|guardar)\b/i;
  const DISCHARGE_DIALOG_CLEAR = /(?:descartar\s+alta|finalizar\s+alta|confirmar\s+alta|emitir\s+alta|egresar\s+paciente)/i;
  const DISCHARGE_PANEL = 'main[data-hhr-ficha-view="discharge"] [data-hhr-discharge="panel"]';
  const DISCHARGE_TEXT = 'textarea:not([aria-hidden="true"]),input:not([type="hidden"]):not([type="checkbox"])' +
    ':not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not(.MuiSelect-nativeInput)';
  const KEEP_MS = 350;
  const MAX_KEEP_MS = 2000;
  const DISCHARGE_KEEP_MS = 250;
  const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const foldKey = text => globalThis.HhrSharedUtils.plain(String(text || '').replace(/\*/g, ''));
  const request = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError || !answer?.ok ? null : answer));
    } catch (_error) { resolve(null); }
  });
  // Keep the last input ahead of a signature receipt, even if the worker takes time to authorize it.
  let requests = Promise.resolve();
  const ask = message => (requests = requests.then(() => typeof message === 'function' ? message() : request(message)));
  const encIdOf = (place = location) => globalThis.HhrEloisaMap.episodeOf(place);
  const { select } = globalThis.HhrEloisaMap;
  const fieldOf = paper => paper.querySelector(select.dialogText);
  const isNote = paper => NOTE.test(words(paper.querySelector(select.dialogTitle))) && Boolean(fieldOf(paper));
  const ago = at => {
    const minutes = Math.max(1, Math.round((Date.now() - at) / 60000));
    return minutes < 60 ? 'hace ' + minutes + ' min' : 'hace ' + Math.round(minutes / 60) + ' h';
  };

  const open = new Map();
  let staged = null;

  function keep(state, text) {
    if (!text.trim()) {
      if (state.id) void ask({ action: 'forget', encId: state.encId, id: state.id, owner:state.owner });
      return null;
    }
    state.id = crypto.randomUUID();
    const { encId, id, label } = state;
    const ready = ask(() => state.bound ? request({ action:'keep', encId, id, text, owner:state.owner }) : null);
    return { encId, id, label, ready, get owner() { return state.owner; } };
  }
  function flushNote(state) {
    if (!state?.timer) return;
    clearTimeout(state.timer);
    state.timer = 0;
    keep(state, state.text);
  }

  function finish(draft) {
    if (!draft) return;
    if (staged === draft) staged = null;
    void ask({ action: 'forget', encId: draft.encId, id: draft.id, owner:draft.owner });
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
  function offer(paper, encId, draft, other) {
    const field = fieldOf(paper);
    if (!field || field.value.trim() || paper.querySelector('.hhr-draft-offer')) return;
    const bar = document.createElement('div');
    bar.className = 'hhr-draft-offer';
    bar.setAttribute('role', 'status');
    const said = document.createElement('span');
    said.textContent = 'Tienes un borrador sin guardar, ' + ago(draft.at) + '.' +
      (other ? ' Hay un borrador de otra pestaña. Revisa antes de firmar.' : '');
    const take = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Recuperar borrador' });
    const drop = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Descartar' });
    take.addEventListener('click', async () => {
      take.disabled = true;
      const current = await ask({action:'draft', encId, owner:open.get(paper)?.owner});
      if (!bar.isConnected || !viewOn() || !owned() || encIdOf() !== encId || fieldOf(paper) !== field || field.value.trim()) return bar.remove();
      if (!current?.draft || current.draft.id !== draft.id || current.draft.text !== draft.text) {
        bar.replaceChildren('El borrador cambió o no se pudo verificar la sesión. Vuelve a abrir el editor.');
        return;
      }
      bar.remove();
      write(field, current.draft.text);
    });
    drop.addEventListener('click', () => {
      if (encIdOf() !== encId || !owned() || !viewOn()) return;
      bar.remove();
      void ask({action:'forget', encId, id:draft.id, owner:open.get(paper)?.owner});
      field.focus();
    });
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
    ask(async () => {
      const answer = await request({action:'draft',encId,bind:true});
      state.bound = !!answer;
      state.owner = answer?.owner;
      if (answer?.draft && owned() && paper.isConnected && encIdOf() === encId && viewOn()) offer(paper,encId,answer.draft,answer.other);
    });
  }
  function leave() {
    for (const [paper, state] of open) {
      if (paper.isConnected) continue;
      flushNote(state);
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
  function collectEntries(container, prefix, filterFn, stepLabel = '') {
    const seen = new Map();
    const entries = [];
    let index = 0;
    for (const field of container.querySelectorAll(DISCHARGE_TEXT)) {
      if (!filterFn(field)) continue;
      index += 1;
      const labelNode = field.labels?.[0] || field.closest('.MuiFormControl-root')?.querySelector('.MuiInputLabel-root,.MuiFormLabel-root');
      const rawLabel = words(labelNode) || (field.getAttribute('aria-label') || '').trim() || (field.placeholder || '').trim();
      const label = rawLabel.replace(/\s*\*\s*$/, '').replace(/:\s*$/, '').trim();
      const stableId = field.id && !/^:r|^mui-/i.test(field.id) ? 'id:' + field.id : '';
      const base = foldKey(rawLabel) || (field.name ? 'name:' + foldKey(field.name) : '') || stableId || ('campo-' + index);
      const count = (seen.get(base) || 0) + 1;
      seen.set(base, count);
      const key = prefix + '::' + (count > 1 ? base + '#' + count : base);
      entries.push({ field, key, step: stepLabel, label });
    }
    return entries;
  }
  function dischargeEntries(panel) {
    const step = dischargeStep();
    const stepKey = foldKey(step) || 'alta';
    return collectEntries(panel, stepKey, field => isDischargeField(field, panel), step);
  }

  // Scoped local drafts for Enmendar evolución, Interconsulta, Quirúrgica, Entrega de turno and Alertas (DEC-079).
  const isDialogTextField = (field, paper) => Boolean(
    paper && paper.contains(field) && field.matches?.(DISCHARGE_TEXT) && !field.matches('[role="combobox"]') &&
    !field.disabled && !field.readOnly && !field.closest('[aria-hidden="true"],[hidden]')
  );
  function dialogContextOf(paper) {
    const title = words(paper.querySelector(select.dialogTitle));
    if (!title || NOTE.test(title)) return null;
    const matched = CONTEXT_DIALOGS.find(item => item.match.test(title));
    if (!matched) return null;
    const entries = collectEntries(paper, matched.scope, field => isDialogTextField(field, paper), matched.name);
    return entries.length ? { ...matched, entries } : null;
  }

  const openContexts = new Map();
  function flushContextState(state) {
    if (!state) return;
    if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    if (!state.dirty.size) return;
    const fields = Object.fromEntries(state.dirty);
    state.dirty.clear();
    if (!viewOn() || !state.encId) return;
    void ask({ action: 'keepContext', encId: state.encId, scope: state.scope, fields });
  }
  function flushAllContexts() {
    for (const state of openContexts.values()) flushContextState(state);
    for (const state of inlineStates.values()) flushInlineState(state);
  }
  function watchContextDialog(paper) {
    const encId = encIdOf();
    if (!viewOn() || !encId || openContexts.has(paper) || open.has(paper)) return;
    const ctx = dialogContextOf(paper);
    if (!ctx) return;
    const state = { encId, scope: ctx.scope, name: ctx.name, dirty: new Map(), timer: 0, applying: false };
    openContexts.set(paper, state);
    ask({ action: 'contextDraft', encId, scope: ctx.scope }).then(answer => {
      if (!answer?.draft?.fields || !paper.isConnected || !viewOn() || openContexts.get(paper) !== state) return;
      if (paper.querySelector('.hhr-draft-offer')) return;
      const entries = collectEntries(paper, ctx.scope, field => isDialogTextField(field, paper), ctx.name);
      const byKey = new Map(entries.map(item => [item.key, item]));
      const restorable = [];
      for (const [key, saved] of Object.entries(answer.draft.fields)) {
        const text = typeof saved === 'string' ? saved : String(saved?.text || '');
        const entry = text.trim() && byKey.get(key);
        if (entry && entry.field.value !== text) restorable.push({ entry, text });
      }
      if (!restorable.length) return;
      const bar = document.createElement('div');
      bar.className = 'hhr-draft-offer';
      bar.dataset.hhrContextDraft = ctx.scope;
      bar.setAttribute('role', 'status');
      const said = document.createElement('span');
      const n = restorable.length;
      said.textContent = `Tienes un borrador de ${ctx.name} sin guardar` +
        (n > 1 ? ` (${n} campos)` : '') + `, ${ago(answer.draft.at)}.`;
      const take = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Recuperar borrador' });
      const drop = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Descartar' });
      take.addEventListener('click', () => {
        bar.remove();
        state.applying = true;
        try {
          for (const { entry, text } of restorable) if (entry.field.isConnected) write(entry.field, text);
        } finally { state.applying = false; }
        restorable[0]?.entry.field.focus();
      });
      drop.addEventListener('click', () => {
        bar.remove();
        void ask({ action: 'forgetContext', encId, scope: ctx.scope });
        restorable[0]?.entry.field.focus();
      });
      bar.append(said, take, drop);
      const heading = paper.querySelector(':scope > .MuiDivider-root') || paper.firstElementChild;
      heading?.after(bar);
    });
  }
  function leaveContextDialogs() {
    for (const [paper, state] of openContexts) {
      if (paper.isConnected) continue;
      flushContextState(state);
      openContexts.delete(paper);
    }
  }

  // Inline Resumen entry drafts (Observaciones de entrega de turno & Alertas / Visitas; DEC-079).
  const inlineStates = new Map();
  function inlineFieldOf(section) {
    if (!section) return null;
    const fields = [...section.querySelectorAll('textarea:not([aria-hidden="true"]),input:not([type]),input[type="text"]')]
      .filter(el => !el.disabled && !el.readOnly && !el.closest('dialog,[role="dialog"],[aria-hidden="true"],[hidden]'));
    return fields.length === 1 ? fields[0] : null;
  }
  function inlineEntryOf(target) {
    if (!target?.matches?.('textarea,input:not([type]),input[type="text"]') || target.closest('dialog,[role="dialog"]')) return null;
    for (const spec of INLINE_SECTIONS) {
      const section = target.closest('#' + spec.id) || target.closest('#' + spec.cardId);
      if (section && inlineFieldOf(section) === target) return { ...spec, section, field: target };
    }
    return null;
  }
  function flushInlineState(state) {
    if (!state) return;
    if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    if (!state.hasDirty) return;
    const text = state.text;
    state.hasDirty = false;
    if (!viewOn() || !state.encId) return;
    if (!text.trim() || (state.scope === 'alert' && IGNORED_ALERT_VALUE.test(text.trim()))) {
      void ask({ action: 'forgetContext', encId: state.encId, scope: state.scope });
    } else {
      void ask({ action: 'keepContext', encId: state.encId, scope: state.scope, text });
    }
  }
  function removeInlineOffers() {
    for (const bar of document.querySelectorAll('.hhr-draft-offer[data-hhr-inline-draft]')) bar.remove();
  }
  function scanInline() {
    if (!viewOn()) {
      removeInlineOffers();
      for (const state of inlineStates.values()) clearTimeout(state.timer);
      inlineStates.clear();
      return;
    }
    const encId = encIdOf();
    if (!encId) return;
    for (const spec of INLINE_SECTIONS) {
      const section = document.getElementById(spec.id) || document.getElementById(spec.cardId);
      const field = inlineFieldOf(section);
      const prev = inlineStates.get(spec.scope);
      if (!section || !field) {
        if (prev) { flushInlineState(prev); inlineStates.delete(spec.scope); }
        continue;
      }
      if (prev && prev.encId === encId && prev.field === field && prev.checked) continue;
      if (prev && (prev.encId !== encId || prev.field !== field)) flushInlineState(prev);
      const state = { encId, scope: spec.scope, name: spec.name, section, field, text: field.value, hasDirty: false, timer: 0, checked: false };
      inlineStates.set(spec.scope, state);
      ask({ action: 'contextDraft', encId, scope: spec.scope }).then(answer => {
        if (!answer || !viewOn() || !field.isConnected || encIdOf() !== encId || inlineStates.get(spec.scope) !== state) return;
        state.checked = true;
        const saved = answer?.draft?.fields?.main;
        const savedText = typeof saved === 'string' ? saved : String(saved?.text || '');
        if (!savedText.trim() || field.value.trim()) return;
        if (spec.scope === 'alert' && IGNORED_ALERT_VALUE.test(savedText.trim())) return;
        section.querySelector(`.hhr-draft-offer[data-hhr-inline-draft="${spec.scope}"]`)?.remove();
        const bar = document.createElement('div');
        bar.className = 'hhr-draft-offer';
        bar.dataset.hhrInlineDraft = spec.scope;
        bar.setAttribute('role', 'region');
        bar.setAttribute('aria-label', `Borrador local de ${spec.name}`);
        const said = document.createElement('span');
        said.textContent = `Borrador sin guardar, ${ago(answer.draft.at)}.`;
        const take = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Recuperar borrador' });
        const drop = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Descartar' });
        take.addEventListener('click', () => {
          bar.remove();
          const opener = section.querySelector('[data-hhr-entry-open]');
          if (opener && field.closest('[data-hhr-entry-folded]')) opener.click();
          write(field, savedText);
          field.focus();
        });
        drop.addEventListener('click', () => {
          bar.remove();
          void ask({ action: 'forgetContext', encId, scope: spec.scope });
        });
        bar.append(said, take, drop);
        const host = section.querySelector(':scope > .MuiCard-root > .MuiCardContent-root') ||
          section.querySelector('.MuiCardContent-root') || section;
        host.append(bar);
      });
    }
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

  const scan = () => {
    for (const paper of document.querySelectorAll('.MuiDialog-paper')) { watch(paper); watchContextDialog(paper); }
    leave();
    leaveContextDialogs();
    scanDischarge();
    scanInline();
  };
  const IGNORED_BODY_CHILD = '.MuiTooltip-popper, [role="tooltip"], .MuiTouchRipple-root, .hhr-signature-result, #hhr-rx-reopen-veil';
  const isRelevantBodyNode = node => node?.nodeType === 1 && !node.matches(IGNORED_BODY_CHILD);
  const OWNER = 'hhrDraftsOwner';
  const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  document.documentElement.dataset[OWNER] = token;
  let disposed = false, stopBodyWatch = null, rafId = 0;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const sig = (capture = false) => (controller ? { capture, signal: controller.signal } : capture);
  const owned = () => !disposed && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  function dispose() {
    if (disposed) return;
    disposed = true;
    controller?.abort();
    stopBodyWatch?.();
    stopBodyWatch = null;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    frames = 0;
    for (const state of open.values()) if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    for (const state of openContexts.values()) if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    for (const state of inlineStates.values()) if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    if (dischargeState?.timer) { clearTimeout(dischargeState.timer); dischargeState.timer = 0; }
  }
  let frames = 0;
  // A window is added to the end of the body and its field a moment later: a few frames are looked at.
  const tick = () => {
    rafId = 0;
    if (!owned()) { dispose(); return; }
    scan();
    if (--frames <= 0) return;
    if (!document.querySelector('.MuiModal-root, .MuiDialog-paper')) { frames = 0; return; }
    rafId = requestAnimationFrame(tick);
  };
  const soon = () => { if (frames || !owned()) return; frames = 20; rafId = requestAnimationFrame(tick); };
  const onBodyChildren = records => {
    if (!owned()) { dispose(); return; }
    if (Array.isArray(records)) {
      let relevant = false;
      for (let i = 0; i < records.length && !relevant; i += 1) {
        const { addedNodes, removedNodes } = records[i];
        for (let j = 0; j < addedNodes.length; j += 1) {
          if (hasSaveFailureAlert(addedNodes[j])) protectActiveDraftsOnFailure();
          if (isRelevantBodyNode(addedNodes[j])) { relevant = true; break; }
        }
        for (let j = 0; !relevant && j < removedNodes.length; j += 1) if (isRelevantBodyNode(removedNodes[j])) { relevant = true; break; }
      }
      if (!relevant) return;
    }
    soon();
  };
  const ERROR_ALERT_RE = /(?:error|fall[oó]|no se pudo|sin conexi[oó]n|502|503|504|tiempo de espera|sesi[oó]n|intente nuevamente)/i;
  const RECENT_SUBMIT_MS = 15_000;
  let lastSubmitted = null;
  async function protectContext({encId,scope,container,fields,text}) {
    if (encId !== encIdOf()) return;
    const answer = await ask({action:'keepContext',encId,scope,fields,text});
    if (!owned() || !container?.isConnected || encIdOf() !== encId) return;
    const copy = text || Object.values(fields).map(f => f.text).join('\n');
    showProtectedNotice(container,copy,Boolean(answer));
  }
  function showProtectedNotice(container, textToCopy, saved) {
    if (!container || !viewOn()) return;
    const existing = container.querySelector('.hhr-draft-offer[data-hhr-draft-protected="true"]');
    existing?.remove();
    const bar = document.createElement('div');
    bar.className = 'hhr-draft-offer';
    bar.dataset.hhrDraftProtected = 'true';
    bar.setAttribute('role', 'status');
    const said = document.createElement('span');
    said.textContent = !saved ? 'No se confirmó el respaldo. Copia tu texto antes de cerrar.' :
      'Eloísa no pudo guardar ahora. Tu texto quedó resguardado en este equipo.';
    const copyBtn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copiar texto' });
    copyBtn.addEventListener('click', () => {
      void globalThis.HhrSharedUtils?.copyText?.(textToCopy).then(() => {
        copyBtn.textContent = 'Copiado';
      }).catch(() => {});
    });
    bar.append(said, copyBtn);
    const heading = container.querySelector(':scope > .MuiDivider-root') ||
      container.querySelector('.MuiCardContent-root') || container.firstElementChild;
    if (heading && heading.matches?.('.MuiCardContent-root')) heading.append(bar);
    else if (heading) heading.after(bar);
    else container.prepend(bar);
  }
  function protectActiveDraftsOnFailure() {
    if (!viewOn()) return;
    for (const [paper, state] of open) {
      const value = fieldOf(paper)?.value ?? state.text ?? '';
      if (!paper.isConnected || state.encId !== encIdOf() || !value.trim()) continue;
      clearTimeout(state.timer); state.timer = 0;
      const saved = keep(state, value);
      void saved?.ready.then(answer => {
        if (owned() && paper.isConnected && state.id === saved.id && fieldOf(paper)?.value === value && encIdOf() === state.encId)
          showProtectedNotice(paper, value, Boolean(answer));
      });
    }
    for (const [paper, state] of openContexts) {
      if (!paper.isConnected) continue;
      const entries = collectEntries(paper, state.scope, f => isDialogTextField(f, paper), state.name);
      const fields = {};
      entries.forEach(e => { if (e.field.value.trim()) fields[e.key] = { step: e.step, label: e.label, text: e.field.value }; });
      if (!Object.keys(fields).length) continue;
      if (lastSubmitted?.container === paper) lastSubmitted = null;
      void protectContext({encId:state.encId,scope:state.scope,container:paper,fields});
    }
    const snap = lastSubmitted;
    if (snap && Date.now() - snap.at <= RECENT_SUBMIT_MS) void protectContext(snap);
  }
  function hasSaveFailureAlert(node) {
    if (!node || node.nodeType !== 1) return false;
    const alerts = node.matches?.('[role="alert"],.MuiAlert-standardError,.MuiAlert-filledError')
      ? [node]
      : [...(node.querySelectorAll?.('[role="alert"],.MuiAlert-standardError,.MuiAlert-filledError') || [])];
    return alerts.some(el => !el.closest('.hhr-draft-offer') && ERROR_ALERT_RE.test(words(el)));
  }

  function clearContextDialog(paper) {
    const ctxState = paper && openContexts.get(paper);
    if (!ctxState || ctxState.encId !== encIdOf() || !viewOn()) return;
    const entries = collectEntries(paper, ctxState.scope, f => isDialogTextField(f, paper), ctxState.name);
    const fields = {};
    entries.forEach(e => { if (e.field.value.trim()) fields[e.key] = { step: e.step, label: e.label, text: e.field.value }; });
    if (Object.keys(fields).length) {
      lastSubmitted = { kind: 'context', encId: ctxState.encId, scope: ctxState.scope, fields, container: paper, at: Date.now() };
    }
    if (ctxState.timer) { clearTimeout(ctxState.timer); ctxState.timer = 0; }
    ctxState.dirty.clear();
    paper.querySelector('.hhr-draft-offer[data-hhr-context-draft]')?.remove();
    void ask({ action: 'forgetContext', encId: ctxState.encId, scope: ctxState.scope });
  }
  function clearInlineSection(section) {
    if (!section || !viewOn()) return;
    const spec = INLINE_SECTIONS.find(item => item.id === section.id || item.cardId === section.id);
    if (!spec) return;
    const state = inlineStates.get(spec.scope);
    const liveText = inlineFieldOf(section)?.value || state?.text || '';
    const encId = state?.encId || encIdOf();
    if (encId && liveText.trim() && !(spec.scope === 'alert' && IGNORED_ALERT_VALUE.test(liveText.trim()))) {
      lastSubmitted = { kind: 'inline', encId, scope: spec.scope, text: liveText, container: section, at: Date.now() };
    }
    if (state) {
      if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
      state.hasDirty = false;
      state.text = '';
    }
    section.querySelector(`.hhr-draft-offer[data-hhr-inline-draft="${spec.scope}"]`)?.remove();
    if (encId) void ask({ action: 'forgetContext', encId, scope: spec.scope });
  }
  document.addEventListener('input', event => {
    if (!owned()) { dispose(); return; }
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
    const inline = viewOn() && target?.dataset?.hhrDraftApplying !== '1' ? inlineEntryOf(target) : null;
    if (inline) {
      const encId = encIdOf();
      if (encId) {
        let state = inlineStates.get(inline.scope);
        if (!state || state.encId !== encId || state.field !== target) {
          state = { encId, scope: inline.scope, name: inline.name, section: inline.section, field: target, text: '', hasDirty: false, timer: 0 };
          inlineStates.set(inline.scope, state);
        }
        inline.section.querySelector(`.hhr-draft-offer[data-hhr-inline-draft="${inline.scope}"]`)?.remove();
        state.text = target.value;
        state.hasDirty = true;
        clearTimeout(state.timer);
        state.timer = setTimeout(() => flushInlineState(state), DISCHARGE_KEEP_MS);
      }
    }
    const paper = target.closest?.('.MuiDialog-paper');
    const ctxState = viewOn() && target?.dataset?.hhrDraftApplying !== '1' && paper ? openContexts.get(paper) : null;
    if (ctxState && !ctxState.applying && isDialogTextField(target, paper)) {
      const entry = collectEntries(paper, ctxState.scope, field => isDialogTextField(field, paper), ctxState.name)
        .find(item => item.field === target);
      if (entry) {
        paper.querySelector('.hhr-draft-offer[data-hhr-context-draft]')?.remove();
        ctxState.dirty.set(entry.key, { step: entry.step, label: entry.label, text: target.value });
        clearTimeout(ctxState.timer);
        ctxState.timer = setTimeout(() => flushContextState(ctxState), DISCHARGE_KEEP_MS);
      }
    }
    const state = paper && open.get(paper);
    if (!state || state.encId !== encIdOf() || target !== fieldOf(paper)) return;
    paper.querySelector('.hhr-draft-offer')?.remove();
    clearTimeout(state.timer);
    state.text = target.value;
    const now = performance.now();
    if (!state.timer) state.deadline = now + MAX_KEEP_MS;
    state.timer = setTimeout(() => flushNote(state), Math.min(KEEP_MS, Math.max(0, state.deadline - now)));
  }, sig(true));
  document.addEventListener('change', event => {
    if (!owned()) { dispose(); return; }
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
    const inline = viewOn() && event.target?.dataset?.hhrDraftApplying !== '1' ? inlineEntryOf(event.target) : null;
    if (inline) {
      const state = inlineStates.get(inline.scope);
      if (state) { state.text = event.target.value; state.hasDirty = true; flushInlineState(state); }
    }
    const paper = event.target?.closest?.('.MuiDialog-paper');
    const ctxState = paper && openContexts.get(paper);
    if (ctxState && !ctxState.applying && isDialogTextField(event.target, paper)) flushContextState(ctxState);
  }, sig(true));
  document.addEventListener('focusout', event => {
    if (!owned()) { dispose(); return; }
    if (isDischargeField(event.target)) flushDischarge();
    const inline = inlineEntryOf(event.target);
    if (inline) flushInlineState(inlineStates.get(inline.scope));
    const paper = event.target?.closest?.('.MuiDialog-paper');
    if (paper && openContexts.has(paper)) flushContextState(openContexts.get(paper));
    if (paper && event.target === fieldOf(paper)) flushNote(open.get(paper));
  }, sig(true));
  document.addEventListener('visibilitychange', () => {
    if (!owned()) { dispose(); return; }
    if (document.hidden) { open.forEach(flushNote); flushDischarge(); flushAllContexts(); }
  }, sig(false));
  for (const type of ['pagehide', 'beforeunload']) {
    window.addEventListener(type, () => {
      if (!owned()) { dispose(); return; }
      open.forEach(flushNote); flushDischarge(); flushAllContexts();
    }, sig(false));
  }
  window.addEventListener('offline', () => {
    if (!owned()) { dispose(); return; }
    flushDischarge(); flushAllContexts(); protectActiveDraftsOnFailure();
  }, sig(false));
  for (const type of ['popstate', 'hashchange', 'hhr:fichamedico-locationchange']) {
    window.addEventListener(type, () => {
      if (!owned()) { dispose(); return; }
      flushDischarge();
      flushAllContexts();
      if (dischargeState && dischargeState.encId !== encIdOf()) dischargeState.checkedKey = '';
    }, sig(false));
  }
  function submit(paper) {
    clearContextDialog(paper);
    const state = open.get(paper);
    if (!state || state.encId !== encIdOf() || !viewOn()) return;
    clearTimeout(state.timer);
    state.timer = 0;
    staged = null;
    const draft = keep(state, fieldOf(paper)?.value || '');
    if (draft) globalThis.HhrFichaDialogs?.stageDraft?.(draft);
  }
  document.addEventListener('submit', event => {
    if (!owned()) { dispose(); return; }
    const paper = event.target.closest?.(select.dialogPaper);
    if (paper) submit(paper);
    const inlineSec = event.target.closest?.('#alertEntrySection,#shiftChangeEntrySection,#alertEntries,#shiftChangeObservation');
    if (inlineSec) clearInlineSection(inlineSec);
  }, sig(true));
  document.addEventListener('click', event => {
    if (!owned()) { dispose(); return; }
    const button = event.target.closest?.('button');
    if (!button) return;
    const paper = button.closest(select.dialogPaper);
    if (paper && viewOn() && DISCHARGE_CONFIRM.test(words(button)) &&
        DISCHARGE_DIALOG_CLEAR.test(words(paper.querySelector(select.dialogTitle)) + ' ' + words(paper.querySelector('.MuiDialogContent-root')))) {
      forgetDischarge();
    }
    if (!paper && SAVE.test(words(button))) {
      const inlineSec = button.closest('#alertEntrySection,#shiftChangeEntrySection,#alertEntries,#shiftChangeObservation');
      if (inlineSec && !button.disabled) clearInlineSection(inlineSec);
    }
    if ((button.form && button.type === 'submit') || !SAVE.test(words(button))) return;
    submit(paper);
  }, sig(true));
  function start() {
    if (!owned()) return;
    stopBodyWatch = globalThis.HhrDomObserverHub.watchBodyChildren(onBodyChildren);
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDrafts = Object.freeze({
    scan, scanDischarge, scanInline, flushDischarge, flushAllContexts, ago, finish, dispose,
    stagedFor: encId => staged?.encId === encId && staged.path === location.pathname ? staged : null,
    staged: (draft, event) => { if (draft.encId === encIdOf()) staged = { ...draft, event, path: location.pathname }; },
  });
})();
