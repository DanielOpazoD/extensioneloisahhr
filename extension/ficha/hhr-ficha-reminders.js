/**
 * Personal reminders (owner, 29-11-2026): «Revisar potasio a las 16:00», for one patient, only for whoever writes it
 * (ficha/ficha-memory-runtime.js keeps them by the Eloísa session, on this computer).
 *
 * - Written from the ⋮ menu of Evolución («Recordatorio…»), from the account menu («Mis recordatorios») or with
 *   Alt+Shift+M: what, and when (in 1, 2 or 4 hours, tomorrow at 08:00, or an hour of the day). The same window lists
 *   this patient's pending reminders plus any other pending shift reminders across beds (0-PHI: bed + text only).
 * - Said inside Eloísa, in any of its pages, when their time comes: the bed and the text, never the patient's name
 *   (the owner chose it: the screen of a shared computer is seen by others). «Abrir ficha», «En 15 min», «Listo».
 *   No notification of the system: the extension asks for no new permission (owner, 29-11-2026).
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaReminders && !globalThis.HhrFichaReminders.__lazy) return;
  const TYPE = globalThis.HhrRayenMessageContract?.types?.FICHA_MEMORY || 'RAYEN_FICHA_MEMORY';
  const STORE_KEY = 'hhr-ficha-memory-v1';
  const OWNER = 'hhrRemindersOwner';
  const MAX_SLEEP_MS = 3600e3;
  const DUE_RECHECK_MS = 60_000;
  const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  document.documentElement.dataset[OWNER] = token;
  let disposed = false;
  const owned = () => !disposed && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  const ask = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError ? null : answer || null));
    } catch (_error) { resolve(null); }
  });
  const viewOn = () => {
    const theme = document.documentElement.getAttribute('data-hhr-ficha-theme');
    return Boolean((theme && theme !== 'off') || document.documentElement.hasAttribute('data-hhr-worklist-page'));
  };
  const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
  const clockFmt = new Intl.DateTimeFormat('es-CL', { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const clock = at => clockFmt.format(at);
  const bedOfPage = () => document.querySelector('[data-hhr-bar-field="location"] > span:last-child')?.textContent.replace(/^\s*:\s*/, '').trim() || '';

  // When: in some hours, tomorrow at eight, or at an hour of today (tomorrow if it has passed).
  function when(choice, hour, now = new Date()) {
    if (/^\d+h$/.test(choice)) return now.getTime() + parseInt(choice, 10) * 3600e3;
    const day = new Date(now);
    if (choice === 'tomorrow') { day.setDate(day.getDate() + 1); day.setHours(8, 0, 0, 0); return day.getTime(); }
    const [h, m] = String(hour || '').split(':').map(Number);
    if (!Number.isInteger(h) || !Number.isInteger(m)) return NaN;
    day.setHours(h, m, 0, 0);
    if (day.getTime() <= now.getTime()) day.setDate(day.getDate() + 1);
    return day.getTime();
  }

  function buildRow(item, { showBed = false, showOpen = false, showSnooze = false, onChanged, onError }) {
    const label = (showBed && item.bed ? item.bed + ' · ' : '') + clock(item.at) + ' · ' + item.text;
    const copy = el('span', { className: 'hhr-reminder-copy', textContent: label });
    if (item.due) copy.append(' ', el('span', { className: 'hhr-reminder-due', textContent: 'Vencido' }));
    const actions = el('div', { className: 'hhr-reminder-row-actions' });
    let pending = false;
    const runAction = async (payload, fallbackMessage) => {
      if (pending) return;
      pending = true;
      const buttons = [...actions.querySelectorAll('button')];
      for (const btn of buttons) btn.disabled = true;
      try {
        const answer = await ask(payload);
        if (!answer || answer.ok === false || answer.error) {
          for (const btn of buttons) btn.disabled = false;
          onError?.(answer?.error || fallbackMessage);
          return;
        }
        onChanged();
      } finally {
        pending = false;
      }
    };
    if (showOpen && item.path && location.pathname !== item.path) {
      const go = el('button', { type: 'button', textContent: 'Abrir ficha' });
      go.addEventListener('click', () => location.assign(item.path));
      actions.append(go);
    }
    if (showSnooze && item.due) {
      const snooze = el('button', { type: 'button', textContent: 'En 15 min' });
      snooze.addEventListener('click', () => { void runAction({ action: 'later', id: item.id }, 'No se pudo posponer el recordatorio.'); });
      actions.append(snooze);
    }
    const done = el('button', { type: 'button', textContent: 'Quitar' });
    done.addEventListener('click', () => { void runAction({ action: 'done', id: item.id }, 'No se pudo quitar el recordatorio.'); });
    actions.append(done);
    return el('li', {}, copy, actions);
  }

  let activeDialog = null, activeDialogEncId = '', restoreDialogFocus = true;

  function open(place = location) {
    if (isOriginalOff()) return null;
    const encId = globalThis.HhrEloisaMap?.episodeOf?.(place) || '';
    const opener = document.activeElement;
    restoreDialogFocus = false;
    document.querySelector('dialog.hhr-reminder-dialog')?.remove();
    restoreDialogFocus = true;

    // Outside a patient ficha (worklist or dashboard): consolidated 0-PHI shift reminders overview.
    if (!encId) {
      const status = el('p', { className: 'hhr-reminder-status' });
      status.setAttribute('role', 'status');
      const list = el('ul', { className: 'hhr-reminder-list' });
      const closeBtn = el('button', { type: 'button', textContent: 'Cerrar' });
      const heading = el('h2', { id: 'hhr-reminder-dialog-title', textContent: 'Recordatorios del turno' });
      const note = 'Solo para ti, en este equipo. Para crear uno nuevo, ábrelo desde la ficha del paciente.';
      const dialog = el('dialog', { className: 'hhr-reminder-dialog' },
        heading,
        el('p', { className: 'hhr-reminder-note', textContent: note }),
        status,
        list,
        el('div', { className: 'hhr-reminder-actions' }, closeBtn));
      dialog.setAttribute('aria-labelledby', heading.id);
      let refreshSeq = 0;
      const drawError = retry => {
        const btn = el('button', { type: 'button', textContent: 'Reintentar' });
        btn.addEventListener('click', retry);
        list.replaceChildren(el('li', { className: 'hhr-reminder-empty' }, 'No se pudieron leer los recordatorios. ', btn));
      };
      const drawAll = items => list.replaceChildren(...(items.length ? items : [null]).map(item => {
        if (!item) return el('li', { className: 'hhr-reminder-empty', textContent: 'Sin recordatorios pendientes en este turno.' });
        return buildRow(item, {
          showBed: true, showOpen: true, showSnooze: true,
          onChanged: () => { status.textContent = ''; delete status.dataset.tone; void refreshAll(); void check(); },
          onError: msg => { status.textContent = msg; status.dataset.tone = 'error'; },
        });
      }));
      const refreshAll = async () => {
        const seq = ++refreshSeq;
        list.replaceChildren(el('li', { className: 'hhr-reminder-empty', textContent: 'Cargando recordatorios…' }));
        const ans = await ask({ action: 'allReminders' });
        if (seq !== refreshSeq || !dialog.isConnected) return;
        if (!Array.isArray(ans?.reminders)) { drawError(() => { void refreshAll(); }); return; }
        drawAll(ans.reminders);
      };
      closeBtn.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        if (activeDialog === dialog) { activeDialog = null; activeDialogEncId = ''; }
        dialog.remove();
        if (restoreDialogFocus && opener?.isConnected) opener.focus?.();
      });
      activeDialog = dialog;
      activeDialogEncId = '';
      document.body.append(dialog);
      dialog.showModal();
      closeBtn.focus();
      void refreshAll();
      return dialog;
    }

    const bed = bedOfPage();
    const text = el('input', { type: 'text', maxLength: 200, placeholder: 'Qué recordar, por ejemplo «Revisar potasio»', required: true });
    const choices = [['1h', 'En 1 h'], ['2h', 'En 2 h'], ['4h', 'En 4 h'], ['tomorrow', 'Mañana 08:00'], ['at', 'A las']];
    let chosen = '2h';
    const hour = el('input', { type: 'time', hidden: true });
    hour.setAttribute('aria-label', 'Hora del recordatorio');
    const chips = el('div', { className: 'hhr-reminder-when', role: 'radiogroup', ariaLabel: 'Cuándo' });
    const selectChip = (id, chip, focusHour = false) => {
      chosen = id;
      for (const other of chips.children) {
        const active = other === chip;
        other.setAttribute('aria-checked', String(active));
        other.tabIndex = active ? 0 : -1;
      }
      hour.hidden = id !== 'at';
      if (focusHour && id === 'at') hour.focus();
    };
    for (const [id, label] of choices) {
      const chip = el('button', { type: 'button', textContent: label });
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(id === chosen));
      chip.tabIndex = id === chosen ? 0 : -1;
      chip.dataset.choice = id;
      chip.addEventListener('click', () => selectChip(id, chip, true));
      chips.append(chip);
    }
    chips.addEventListener('keydown', event => {
      const radios = [...chips.querySelectorAll('[role="radio"]')];
      const idx = radios.indexOf(document.activeElement);
      if (idx < 0 || !radios.length) return;
      let next = -1;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (idx + 1) % radios.length;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (idx - 1 + radios.length) % radios.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = radios.length - 1;
      if (next < 0) return;
      event.preventDefault();
      const target = radios[next];
      selectChip(target.dataset.choice, target, false);
      target.focus();
    });
    const status = el('p', { className: 'hhr-reminder-status' });
    status.setAttribute('role', 'status');
    const list = el('ul', { className: 'hhr-reminder-list' });
    const shiftTitle = el('h3', { textContent: 'Otros pendientes del turno' });
    const shiftList = el('ul', { className: 'hhr-reminder-list' });
    const shiftBox = el('section', { className: 'hhr-reminder-shift', hidden: true }, shiftTitle, shiftList);
    const save = el('button', { type: 'submit', className: 'hhr-reminder-save', textContent: 'Guardar' });
    const cancel = el('button', { type: 'button', textContent: 'Cerrar' });
    const form = el('form', { method: 'dialog' }, el('label', {}, 'Recordar', text), chips, hour, status,
      el('div', { className: 'hhr-reminder-actions' }, cancel, save), el('h3', { textContent: 'Pendientes de este paciente' }), list, shiftBox);
    const heading = el('h2', { id: 'hhr-reminder-dialog-title', textContent: 'Recordatorio' + (bed ? ' · ' + bed : '') });
    const note = 'Solo para ti, en este equipo. Aparece dentro de Eloísa a su hora, con la cama y tu texto.';
    const dialog = el('dialog', { className: 'hhr-reminder-dialog' }, heading,
      el('p', { className: 'hhr-reminder-note', textContent: note }), form);
    dialog.setAttribute('aria-labelledby', heading.id);
    let refreshSeq = 0;
    const drawPatient = items => list.replaceChildren(...(items.length ? items : [null]).map(item => {
      if (!item) return el('li', { className: 'hhr-reminder-empty', textContent: 'Ninguno.' });
      return buildRow(item, {
        onChanged: () => { status.textContent = ''; delete status.dataset.tone; void refresh(); void check(); },
        onError: msg => { status.textContent = msg; status.dataset.tone = 'error'; },
      });
    }));
    const drawOthers = items => {
      shiftBox.hidden = items.length === 0;
      shiftTitle.textContent = `Otros pendientes del turno (${items.length})`;
      shiftList.replaceChildren(...items.map(item =>
        buildRow(item, {
          showBed: true, showOpen: true,
          onChanged: () => { status.textContent = ''; delete status.dataset.tone; void refresh(); void check(); },
          onError: msg => { status.textContent = msg; status.dataset.tone = 'error'; },
        })));
    };
    const refresh = async () => {
      const seq = ++refreshSeq;
      list.replaceChildren(el('li', { className: 'hhr-reminder-empty', textContent: 'Cargando recordatorios…' }));
      const allAns = await ask({ action: 'allReminders' });
      if (seq !== refreshSeq || !dialog.isConnected) return;
      if (Array.isArray(allAns?.reminders)) {
        const current = allAns.reminders.filter(item => item.encId === encId);
        const others = allAns.reminders.filter(item => item.encId !== encId);
        drawPatient(current);
        drawOthers(others);
        return;
      }
      const singleAns = await ask({ action: 'reminders', encId });
      if (seq !== refreshSeq || !dialog.isConnected) return;
      if (!Array.isArray(singleAns?.reminders)) {
        const retryBtn = el('button', { type: 'button', textContent: 'Reintentar' });
        retryBtn.addEventListener('click', () => { void refresh(); });
        list.replaceChildren(el('li', { className: 'hhr-reminder-empty' }, 'No se pudieron leer los recordatorios. ', retryBtn));
        drawOthers([]);
        return;
      }
      drawPatient(singleAns.reminders);
      drawOthers([]);
    };
    cancel.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (save.disabled) return;
      const at = when(chosen, hour.value);
      if (!text.value.trim() || !Number.isFinite(at)) {
        status.textContent = 'Escribe qué recordar y elige cuándo.';
        status.dataset.tone = 'error';
        return;
      }
      save.disabled = true;
      try {
        const answer = await ask({ action: 'remind', encId, text: text.value, at, bed });
        if (!answer?.ok) {
          status.textContent = answer?.error || 'No se pudo guardar el recordatorio.';
          status.dataset.tone = 'error';
          return;
        }
        delete status.dataset.tone;
        status.textContent = 'Guardado para ' + clock(at) + '.';
        text.value = '';
        void refresh();
        void check();
      } finally {
        save.disabled = false;
      }
    });
    dialog.addEventListener('close', () => {
      if (activeDialog === dialog) { activeDialog = null; activeDialogEncId = ''; }
      dialog.remove();
      if (restoreDialogFocus && opener?.isConnected) opener.focus?.();
    });
    activeDialog = dialog;
    activeDialogEncId = encId;
    document.body.append(dialog);
    dialog.showModal();
    text.focus();
    void refresh();
    return dialog;
  }

  // What is due, said inside the page: one card per reminder, at the bottom of the window.
  let shelf = null, timer = 0, storageDebounce = 0, hasPending = false, checkedOnce = false;
  let stopViewWatch = [];
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const clearViewWatch = () => { while (stopViewWatch.length) stopViewWatch.pop()?.(); };
  const watchViewReady = () => {
    if (stopViewWatch.length || !owned()) return;
    const hub = globalThis.HhrDomObserverHub;
    if (typeof hub?.watchRootAttribute !== 'function') return;
    const onAttr = () => {
      if (!owned()) { dispose(true); return; }
      if (!viewOn()) return;
      clearViewWatch();
      if (document.visibilityState !== 'hidden') void check();
    };
    stopViewWatch.push(
      hub.watchRootAttribute('data-hhr-ficha-theme', onAttr),
      hub.watchRootAttribute('data-hhr-worklist-page', onAttr),
    );
  };
  const scheduleAt = delayMs => {
    clearTimeout(timer);
    timer = 0;
    if (!owned() || !Number.isFinite(delayMs)) return;
    timer = setTimeout(() => { timer = 0; void check(); }, Math.min(Math.max(1000, Math.round(delayMs)), MAX_SLEEP_MS));
  };
  async function check() {
    if (!owned()) { dispose(true); return; }
    if (document.visibilityState === 'hidden') return;
    if (!viewOn()) {
      clearTimeout(timer); timer = 0;
      shelf?.remove(); shelf = null;
      watchViewReady();
      return;
    }
    clearViewWatch();
    const answer = await ask({ action: 'due', withNext: true });
    if (!owned()) { dispose(true); return; }
    if (!viewOn()) { shelf?.remove(); shelf = null; watchViewReady(); return; }
    if (answer) checkedOnce = true;
    const due = answer?.reminders || [];
    const nextDueAt = Number.isFinite(answer?.nextDueAt) ? answer.nextDueAt : null;
    hasPending = due.length > 0 || nextDueAt !== null;
    if (!due.length) {
      shelf?.remove();
      shelf = null;
      if (nextDueAt !== null) scheduleAt(nextDueAt - Date.now() + 250);
      else { clearTimeout(timer); timer = 0; }
      return;
    }
    for (const stray of document.querySelectorAll('.hhr-reminder-shelf')) if (stray !== shelf) stray.remove();
    if (!shelf?.isConnected) {
      shelf = el('section', { className: 'hhr-reminder-shelf', ariaLabel: 'Recordatorios' });
      document.body.append(shelf);
    }
    shelf.replaceChildren(...due.slice(0, 3).map(item => {
      const card = el('article', { className: 'hhr-reminder-card' });
      card.setAttribute('role', 'status');
      const cardStatus = el('p', { className: 'hhr-reminder-status', hidden: true });
      let cardPending = false;
      const actionsBox = el('div', { className: 'hhr-reminder-card-actions' });
      const act = (label, run) => {
        const button = el('button', { type: 'button', textContent: label });
        button.addEventListener('click', run);
        return button;
      };
      const runCardAction = async (payload, fallbackMessage) => {
        if (cardPending) return;
        cardPending = true;
        const buttons = [...actionsBox.querySelectorAll('button')];
        for (const btn of buttons) btn.disabled = true;
        try {
          const res = await ask(payload);
          if (!res || res.ok === false || res.error) {
            for (const btn of buttons) btn.disabled = false;
            cardStatus.textContent = res?.error || fallbackMessage;
            cardStatus.dataset.tone = 'error';
            cardStatus.hidden = false;
            return;
          }
          void check();
        } finally {
          cardPending = false;
        }
      };
      if (location.pathname !== item.path) actionsBox.append(act('Abrir ficha', () => location.assign(item.path)));
      actionsBox.append(
        act('En 15 min', () => { void runCardAction({ action: 'later', id: item.id }, 'No se pudo posponer el recordatorio.'); }),
        act('Listo', () => { void runCardAction({ action: 'done', id: item.id }, 'No se pudo completar el recordatorio.'); }),
      );
      card.append(
        el('strong', { textContent: 'Recordatorio' + (item.bed ? ' · ' + item.bed : '') }),
        el('p', { textContent: item.text }),
        cardStatus,
        actionsBox,
      );
      return card;
    }));
    scheduleAt(DUE_RECHECK_MS);
  }
  const onStorageChanged = (changes, areaName) => {
    if (!owned()) { dispose(true); return; }
    if (areaName !== 'local' || !changes?.[STORE_KEY]) return;
    clearTimeout(storageDebounce);
    storageDebounce = setTimeout(() => { storageDebounce = 0; void check(); }, 250);
  };
  const onVisible = () => {
    if (!owned()) { dispose(true); return; }
    if (document.visibilityState === 'visible' && (!checkedOnce || hasPending)) void check();
  };
  const onRouteChange = () => {
    if (!owned()) { dispose(true); return; }
    if (!activeDialog?.isConnected) return;
    const nextEnc = globalThis.HhrEloisaMap?.episodeOf?.(location) || '';
    if (nextEnc !== activeDialogEncId) {
      restoreDialogFocus = false;
      try { activeDialog.close?.(); } finally { restoreDialogFocus = true; }
      activeDialog?.remove();
      activeDialog = null;
      activeDialogEncId = '';
    }
  };
  let stopThemeWatch = null;
  let started = false;
  function dispose(superseded = false) {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer); timer = 0;
    clearTimeout(storageDebounce); storageDebounce = 0;
    clearViewWatch();
    stopThemeWatch?.(); stopThemeWatch = null;
    controller?.abort();
    try { globalThis.chrome?.storage?.onChanged?.removeListener?.(onStorageChanged); } catch { /* Invalidated context. */ }
    shelf?.remove(); shelf = null;
    if (!superseded) {
      if (activeDialog?.isConnected) { restoreDialogFocus = false; activeDialog.remove(); restoreDialogFocus = true; }
      activeDialog = null;
      activeDialogEncId = '';
    }
  }
  const isOriginalOff = () => {
    if (globalThis.HhrFichaThemes?.cached) return globalThis.HhrFichaThemes.cached() === 'off';
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };
  function start() {
    if (started || !owned() || isOriginalOff()) return;
    started = true;
    const opts = controller ? { signal: controller.signal } : undefined;
    document.addEventListener('visibilitychange', onVisible, opts);
    window.addEventListener('popstate', onRouteChange, opts);
    window.addEventListener('hhr:fichamedico-locationchange', onRouteChange, opts);
    try { globalThis.chrome?.storage?.onChanged?.addListener?.(onStorageChanged); } catch { /* No storage listener. */ }
    timer = setTimeout(() => { timer = 0; void check(); }, 2000);
  }
  const closeActiveDialog = () => {
    const dlg = activeDialog;
    if (!dlg) return;
    activeDialog = null;
    activeDialogEncId = '';
    restoreDialogFocus = false;
    try { dlg.close?.(); } catch { /* already closed */ }
    dlg.remove();
    restoreDialogFocus = true;
  };
  if (typeof globalThis.HhrFichaThemes?.observe === 'function') {
    stopThemeWatch = globalThis.HhrFichaThemes.observe(theme => {
      if (!owned()) { dispose(true); return; }
      if (theme === 'off') {
        clearTimeout(timer); timer = 0;
        clearTimeout(storageDebounce); storageDebounce = 0;
        clearViewWatch();
        shelf?.remove(); shelf = null;
        closeActiveDialog();
        return;
      }
      if (!started) {
        if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });
      } else if (document.visibilityState !== 'hidden') {
        void check();
      }
    });
  } else if (!isOriginalOff()) {
    if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });
  }

  globalThis.HhrFichaReminders = Object.freeze({ open, check, when, dispose });
})();
