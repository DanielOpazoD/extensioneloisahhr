/**
 * Eloísa's dialogs in the view's language (owner, 29-11-2026).
 *
 * Forms (Evolución, Valoración, Alertas, Entrega, Alergias…: a title and fields; read on saved pages, 29-11-2026:
 * .MuiDialog-paper[aria-labelledby="form-dialog-title"], its title, minimize/maximize/close, a divider, the content):
 * the title says the patient and the time the form was opened, and each text field how many characters it has.
 * Confirmations (a question and its actions): the action that deletes or discards is marked, and the focus starts on
 * the way back, so Enter never deletes by accident.
 *
 * Only attributes on Eloísa's nodes, read by ficha/hhr-ficha-dialogs.css: no node is added inside React's tree.
 * With the view off («Eloísa original»), nothing is marked and the focus is Eloísa's.
 */
(() => {
  'use strict';
  const OWNER = 'hhrDialogsOwner', token = Math.random().toString(36).slice(2);
  const { select } = globalThis.HhrEloisaMap;
  const researchMarks = globalThis.HhrFichaMarks.owner('evolution-research-protocol');
  const DANGER = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|quitar|archivar|rechazar|salir sin guardar)\b/i;
  const AFFIRM = /^(?:s[ií]|aceptar|confirmar|continuar|ok)$/i;
  const SAFE = /^(?:no|cancelar|volver|seguir editando|mantener|cerrar)$/i;
  const DESTRUCTIVE = /\b(?:eliminar|borrar|descartar|anular|suspender|archivar|quitar)\b/i;
  const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const opened = new WeakMap(), focused = new WeakSet();

  const time = date => new Intl.DateTimeFormat('es-CL', { timeZone: 'Pacific/Easter', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(date);
  const count = field => {
    const n = field.value.length;
    return field.maxLength > 0 ? `${n.toLocaleString('es-CL')} / ${field.maxLength.toLocaleString('es-CL')}`
      : `${n.toLocaleString('es-CL')} ${n === 1 ? 'carácter' : 'caracteres'}`;
  };
  const set = (el, name, value) => { if (el && el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const counterHost = field => field.closest('.MuiFormControl-root') || field.parentElement;

  function mark(paper) {
    if (!compact() || paper.closest('[data-hhr-templates-ui]') || paper.hasAttribute('data-hhr-plan-dialog')) return;
    const title = paper.querySelector(select.dialogTitle);
    const fields = paper.querySelectorAll('textarea:not([aria-hidden="true"]), input:not([type="hidden"]):not([type="checkbox"]), select, [role="combobox"]');
    if (title && fields.length) {
      set(paper, 'data-hhr-form-dialog', '');
      if (!opened.has(paper)) opened.set(paper, new Date());
      const patient = words(document.querySelector(select.barName));
      set(title, 'data-hhr-form-context', [patient, time(opened.get(paper))].filter(Boolean).join(' · '));
      for (const field of paper.querySelectorAll('textarea:not([aria-hidden="true"])')) set(counterHost(field), 'data-hhr-chars', count(field));
      return;
    }
    const actions = paper.querySelector(':scope > .MuiDialogActions-root');
    if (!actions) return;
    const question = words(paper.querySelector('.MuiDialogTitle-root')) + ' ' + words(paper.querySelector('.MuiDialogContent-root'));
    const buttons = [...actions.querySelectorAll('button')];
    let danger = null, safe = null;
    for (const button of buttons) {
      const said = words(button);
      if (DANGER.test(said) || (AFFIRM.test(said) && DESTRUCTIVE.test(question))) danger = button;
      else if (SAFE.test(said)) safe = button;
    }
    if (danger) set(danger, 'data-hhr-confirm', 'danger');
    // Enter never deletes: the way back has the focus when the dialog opens.
    if (danger && safe && !focused.has(paper)) {
      focused.add(paper);
      requestAnimationFrame(() => {
        if (safe.isConnected && (paper.contains(document.activeElement) || document.activeElement === document.body)) safe.focus();
      });
    }
  }

  function markResearchProtocol(paper) {
    if (!paper.querySelector(select.dialogText) || !globalThis.HhrChecklistEvolution.evolutionDialog(paper)) return;
    const name = /^protocolo de investigaci[oó]n$/i;
    for (const field of paper.querySelectorAll('input[type="checkbox"]')) {
      const label = [...field.labels].find(item => paper.contains(item) && name.test(words(item)));
      if (!label && !name.test(field.getAttribute('aria-label') || '')) continue;
      researchMarks.set(label, 'data-hhr-research-protocol', '');
      if (!label?.contains(field)) researchMarks.set(field.closest('.MuiCheckbox-root') || field, 'data-hhr-research-protocol', '');
    }
  }
  function scan() {
    researchMarks.begin();
    const theme = document.documentElement.dataset.hhrFichaTheme;
    for (const paper of document.querySelectorAll(select.dialogPaper)) {
      mark(paper);
      if (theme && theme !== 'off') markResearchProtocol(paper);
    }
    researchMarks.end();
    globalThis.HhrFichaDischarge?.refreshDialogs();
  }
  let pending = false;
  const later = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; if (owned()) scan(); else dispose(); });
  };
  // A newer copy of the extension takes over; a copy whose extension reloaded (runtime without id) steps aside.
  const owned = () => document.documentElement.dataset[OWNER] === token && (!globalThis.chrome?.runtime || Boolean(globalThis.chrome.runtime.id));
  // Dialogs are portals added to the end of the body: only the body's children are watched, and each open dialog's
  // own content (a field or a button may arrive a moment later). Typing changes no node; the counter follows input.
  const inside = new MutationObserver(later);
  const observer = new MutationObserver(records => {
    const portals = records.flatMap(record => [...record.addedNodes]).filter(node => node.nodeType === 1 && node.matches('.MuiModal-root'));
    if (!portals.length && !records.some(record => record.removedNodes.length)) return;
    inside.disconnect();
    for (const modal of document.body.querySelectorAll(':scope > .MuiModal-root')) inside.observe(modal, { childList: true, subtree: true });
    later();
  });
  const onInput = event => {
    const field = event.target;
    if (field instanceof HTMLTextAreaElement && field.closest('[data-hhr-form-dialog]')) set(counterHost(field), 'data-hhr-chars', count(field));
  };
  function dispose() {
    observer.disconnect();
    inside.disconnect();
    document.removeEventListener('input', onInput, true);
  }
  function start() {
    document.documentElement.dataset[OWNER] = token;
    observer.observe(document.body, { childList: true });
    for (const modal of document.body.querySelectorAll(':scope > .MuiModal-root')) inside.observe(modal, { childList: true, subtree: true });
    document.addEventListener('input', onInput, true);
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDialogs = Object.freeze({ mark, scan, count });
})();
