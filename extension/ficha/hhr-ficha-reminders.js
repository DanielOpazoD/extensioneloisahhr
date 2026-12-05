/**
 * Personal reminders (owner, 29-11-2026): «Revisar potasio a las 16:00», for one patient, only for whoever writes it
 * (ficha/ficha-memory-runtime.js keeps them by the Eloísa session, on this computer).
 *
 * - Written from the ⋮ menu of Evolución («Recordatorio…»), in a window of the extension: what, and when (in 1, 2 or
 *   4 hours, tomorrow at 08:00, or an hour of the day). The same window lists this patient's pending ones.
 * - Said inside Eloísa, in any of its pages, when their time comes: the bed and the text, never the patient's name
 *   (the owner chose it: the screen of a shared computer is seen by others). «Abrir ficha», «En 15 min», «Listo».
 *   No notification of the system: the extension asks for no new permission (owner, 29-11-2026).
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaReminders) return;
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
  const viewOn = () => document.documentElement.hasAttribute('data-hhr-ficha-theme') || document.documentElement.hasAttribute('data-hhr-worklist-page');
  const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
  const clock = at => new Intl.DateTimeFormat('es-CL', { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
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

  function open(place = location) {
    const encId = globalThis.HhrEloisaMap.episodeOf(place);
    if (!encId) return null;
    document.querySelector('dialog.hhr-reminder-dialog')?.remove();
    const bed = bedOfPage();
    const text = el('input', { type: 'text', maxLength: 200, placeholder: 'Qué recordar, por ejemplo «Revisar potasio»', required: true });
    const choices = [['1h', 'En 1 h'], ['2h', 'En 2 h'], ['4h', 'En 4 h'], ['tomorrow', 'Mañana 08:00'], ['at', 'A las']];
    let chosen = '2h';
    const hour = el('input', { type: 'time', hidden: true });
    const chips = el('div', { className: 'hhr-reminder-when', role: 'radiogroup', ariaLabel: 'Cuándo' });
    for (const [id, label] of choices) {
      const chip = el('button', { type: 'button', textContent: label });
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(id === chosen));
      chip.addEventListener('click', () => {
        chosen = id;
        for (const other of chips.children) other.setAttribute('aria-checked', String(other === chip));
        hour.hidden = id !== 'at';
        if (id === 'at') hour.focus();
      });
      chips.append(chip);
    }
    const status = el('p', { className: 'hhr-reminder-status' });
    status.setAttribute('role', 'status');
    const list = el('ul', { className: 'hhr-reminder-list' });
    const save = el('button', { type: 'submit', className: 'hhr-reminder-save', textContent: 'Guardar' });
    const cancel = el('button', { type: 'button', textContent: 'Cerrar' });
    const form = el('form', { method: 'dialog' }, el('label', {}, 'Recordar', text), chips, hour, status,
      el('div', { className: 'hhr-reminder-actions' }, cancel, save), el('h3', { textContent: 'Pendientes de este paciente' }), list);
    const note = 'Solo para ti, en este equipo. Aparece dentro de Eloísa a su hora, con la cama y tu texto.';
    const dialog = el('dialog', { className: 'hhr-reminder-dialog' }, el('h2', { textContent: 'Recordatorio' + (bed ? ' · ' + bed : '') }),
      el('p', { className: 'hhr-reminder-note', textContent: note }), form);
    const draw = items => list.replaceChildren(...(items.length ? items : [null]).map(item => {
      if (!item) return el('li', { className: 'hhr-reminder-empty', textContent: 'Ninguno.' });
      const done = el('button', { type: 'button', textContent: 'Quitar' });
      done.addEventListener('click', async () => { await ask({ action: 'done', id: item.id }); refresh(); });
      return el('li', {}, el('span', { textContent: clock(item.at) + ' · ' + item.text }), done);
    }));
    const refresh = async () => draw((await ask({ action: 'reminders', encId }))?.reminders || []);
    cancel.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const at = when(chosen, hour.value);
      if (!text.value.trim() || !Number.isFinite(at)) { status.textContent = 'Escribe qué recordar y elige cuándo.'; return; }
      save.disabled = true;
      const answer = await ask({ action: 'remind', encId, text: text.value, at, bed });
      save.disabled = false;
      if (!answer?.ok) { status.textContent = answer?.error || 'No se pudo guardar el recordatorio.'; return; }
      status.textContent = 'Guardado para ' + clock(at) + '.';
      text.value = '';
      refresh();
      void check();
    });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    text.focus();
    refresh();
    return dialog;
  }

  // What is due, said inside the page: one card per reminder, at the bottom of the window.
  let shelf = null, timer = 0, storageDebounce = 0, hasPending = false;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const scheduleAt = delayMs => {
    clearTimeout(timer);
    timer = 0;
    if (!owned() || !Number.isFinite(delayMs)) return;
    timer = setTimeout(() => { timer = 0; void check(); }, Math.min(Math.max(1000, Math.round(delayMs)), MAX_SLEEP_MS));
  };
  async function check() {
    if (!owned()) { dispose(true); return; }
    if (!viewOn() || document.visibilityState === 'hidden') return;
    const answer = await ask({ action: 'due', withNext: true });
    if (!owned()) { dispose(true); return; }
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
    if (!shelf?.isConnected) {
      shelf = el('section', { className: 'hhr-reminder-shelf', ariaLabel: 'Recordatorios' });
      document.body.append(shelf);
    }
    shelf.replaceChildren(...due.slice(0, 3).map(item => {
      const card = el('article', { className: 'hhr-reminder-card' });
      card.setAttribute('role', 'status');
      const act = (label, run) => {
        const button = el('button', { type: 'button', textContent: label });
        button.addEventListener('click', run);
        return button;
      };
      const actions = [];
      if (location.pathname !== item.path) actions.push(act('Abrir ficha', () => location.assign(item.path)));
      actions.push(act('En 15 min', async () => { await ask({ action: 'later', id: item.id }); void check(); }));
      actions.push(act('Listo', async () => { await ask({ action: 'done', id: item.id }); void check(); }));
      card.append(el('strong', { textContent: 'Recordatorio' + (item.bed ? ' · ' + item.bed : '') }), el('p', { textContent: item.text }),
        el('div', { className: 'hhr-reminder-card-actions' }, ...actions));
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
    if (document.visibilityState === 'visible' && hasPending) void check();
  };
  function dispose(superseded = false) {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer); timer = 0;
    clearTimeout(storageDebounce); storageDebounce = 0;
    controller?.abort();
    try { globalThis.chrome?.storage?.onChanged?.removeListener?.(onStorageChanged); } catch { /* Invalidated context. */ }
    if (!superseded) { shelf?.remove(); shelf = null; }
  }
  function start() {
    if (!owned()) return;
    document.addEventListener('visibilitychange', onVisible, controller ? { signal: controller.signal } : undefined);
    try { globalThis.chrome?.storage?.onChanged?.addListener?.(onStorageChanged); } catch { /* No storage listener. */ }
    timer = setTimeout(() => { timer = 0; void check(); }, 2000);
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaReminders = Object.freeze({ open, check, when, dispose });
})();
