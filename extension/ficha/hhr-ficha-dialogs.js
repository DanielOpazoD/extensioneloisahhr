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
  // A reinjection must give back native attributes before the new observer reads the same dialog.
  const previous = globalThis.HhrFichaDialogs?.dispose?.();
  const OWNER = 'hhrDialogsOwner', token = Math.random().toString(36).slice(2);
  const { select, words, barDiagnosisLabel, episodeOf, formActionRows } = globalThis.HhrEloisaMap;
  const { owner, pass } = globalThis.HhrFichaMarks;
  const researchMarks = owner('evolution-research-protocol');
  const signatureMarks = owner('signature-confirmation');
  const pendingMarks = owner('pending-changes-confirmation');
  const formMarks = owner('form-action-rows');
  const DANGER = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|quitar|archivar|rechazar|salir sin guardar)\b/i;
  const AFFIRM = /^(?:s[ií]|aceptar|confirmar|continuar|ok)$/i;
  const SAFE = /^(?:no|cancelar|volver|seguir editando|mantener|cerrar)$/i;
  const DESTRUCTIVE = /\b(?:eliminar|borrar|descartar|anular|suspender|archivar|quitar)\b/i;
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const opened = new WeakMap(), focused = new WeakSet();
  const expandedDetails = previous?.expandedDetails || new WeakSet();
  const signatureEpisodes = previous?.signatureEpisodes || new WeakMap();
  let nextId = 0;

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

  function actionPair(group, first, second) {
    const buttons = [...(group?.querySelectorAll('button') || [])];
    if (buttons.length === 2 && words(buttons[0]).toLowerCase() === first && words(buttons[1]).toLowerCase() === second) return buttons;
    return null;
  }

  function pendingChanges(main) {
    pendingMarks.begin();
    for (const bar of main.querySelectorAll(select.pendingChanges)) {
      const message = bar.querySelector(select.pendingChangesMessage);
      if (!/^¿desea confirmar los cambios ingresados\?$/i.test(words(message))) continue;
      const actions = bar.querySelector(select.pendingChangesActions);
      const buttons = actionPair(actions, 'descartar', 'terminar');
      if (!buttons) continue;
      pendingMarks.set(bar.parentElement, 'data-hhr-pending-changes', 'host');
      pendingMarks.set(bar, 'data-hhr-pending-changes', 'bar');
      pendingMarks.set(message, 'data-hhr-pending-changes', 'message');
      pendingMarks.set(actions, 'data-hhr-pending-changes', 'actions');
      pendingMarks.set(buttons[0], 'data-hhr-confirm-action', 'discard');
      pendingMarks.set(buttons[1], 'data-hhr-confirm-action', 'continue');
    }
    pendingMarks.end();
  }
  pass('pending-changes-confirmation', pendingChanges, pendingMarks.clear);

  function signatureId(element) {
    const id = element.id || `hhr-signature-${token}-${++nextId}`;
    signatureMarks.set(element, 'id', id);
    return id;
  }

  // The unchanged sections are a disclosure on the existing label, inside the native focus trap.
  function signatureGroup(group) {
    const [label, list] = group.children;
    if (group.children.length !== 2 || label.childElementCount) return;
    const modified = /^modificaste:?$/i.test(words(label));
    if (!modified && !/^mantuviste:?$/i.test(words(label))) return;
    const mark = signatureMarks.set;
    if (!list.children.length && !words(list)) {
      mark(group, 'data-hhr-signature', 'empty');
      return;
    }
    const items = [...list.children];
    if (!items.length || !items.every(item => item.matches('p') && !item.childElementCount && words(item))) return;
    mark(group, 'data-hhr-signature', modified ? 'modified' : 'unchanged');
    mark(list, 'data-hhr-signature', 'list');
    mark(list, 'role', 'list');
    for (const item of items) mark(item, 'role', 'listitem');
    if (modified) {
      mark(label, 'data-hhr-signature', 'label');
      return;
    }
    mark(label, 'data-hhr-signature', 'toggle');
    mark(label, 'role', 'button');
    mark(label, 'tabindex', '0');
    mark(label, 'aria-label', items.length === 1 ? '1 sección sin cambios' : `${items.length} secciones sin cambios`);
    mark(label, 'aria-expanded', String(expandedDetails.has(label)));
    mark(label, 'aria-controls', signatureId(list));
  }

  function signatureContext(paper, title, date) {
    const episode = episodeOf(location);
    if (!signatureEpisodes.has(paper)) signatureEpisodes.set(paper, episode);
    if (!episode || signatureEpisodes.get(paper) !== episode) return;
    const name = document.querySelector(select.barName);
    const patient = words(name);
    if (!patient) return;
    const label = barDiagnosisLabel(document);
    const value = label && name.closest(select.barPatient)?.contains(label) ? words(label.nextElementSibling) : '';
    const diagnosis = value.replace(/^:\s*/, '').replace(/^[—–-]$/, '');
    const mark = signatureMarks.set;
    mark(title, 'data-hhr-signature-patient', patient);
    if (diagnosis) mark(date, 'data-hhr-signature-diagnosis', diagnosis);
    const existing = signatureMarks.original(paper, 'aria-description');
    const description = [existing, `Paciente ${patient}.`, diagnosis && `Diagnóstico ${diagnosis}.`].filter(Boolean).join(' ');
    mark(paper, 'aria-description', description);
  }

  function signatureActions(actions) {
    const mark = signatureMarks.set;
    mark(actions, 'data-hhr-signature', 'actions');
    for (const button of actions.querySelectorAll('button')) {
      const text = words(button);
      const busy = /^firmando\b/i.test(text);
      if (/^volver$/i.test(text)) {
        mark(button, 'data-hhr-confirm-action', 'back');
      } else if (button.matches('[type="submit"]') || /^firmar$/i.test(text) || busy) {
        mark(button, 'data-hhr-confirm-action', 'sign');
        if (busy) mark(button, 'data-hhr-signature-busy', '');
      }
    }
  }

  function signature(paper) {
    if (paper.closest('.MuiModal-hidden,[hidden]')) {
      signatureEpisodes.delete(paper);
      return;
    }
    if (!paper.matches('[role="dialog"]') || paper.closest('[aria-hidden="true"]')) return;
    const title = paper.querySelector(select.signatureTitle);
    const date = title?.nextElementSibling;
    if (!/^confirmar firma$/i.test(words(title)) || !/^fecha y hora:/i.test(words(date))) return;
    const content = paper.querySelector(select.signatureContent);
    if (!content) return;
    // The footer may be redrawn, and «Firmar» becomes «Firmando». The title and content identify the same dialog.
    const mark = signatureMarks.set;
    mark(document.documentElement, 'data-hhr-signature-active', '');
    mark(paper, 'data-hhr-signature', 'paper');
    mark(paper, 'aria-labelledby', signatureId(title));
    mark(title.parentElement, 'data-hhr-signature', 'header');
    mark(title, 'data-hhr-signature', 'title');
    mark(date, 'data-hhr-signature', 'date');
    mark(content, 'data-hhr-signature', 'content');
    signatureContext(paper, title, date);
    const actions = paper.querySelector(select.signatureActions);
    if (actions && actions !== title.parentElement) signatureActions(actions);
    for (const group of content.querySelectorAll(select.signatureGroup)) signatureGroup(group);
  }

  function onDisclosure(event) {
    const { type, key } = event;
    if (type !== 'click' && key !== 'Enter' && key !== ' ') return;
    const label = event.target.closest?.('[data-hhr-signature="toggle"]');
    if (!label || !compact() || !owned()) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || (type === 'keydown' && key === ' ') || (type === 'keyup' && key === 'Enter')) return;
    if (expandedDetails.has(label)) expandedDetails.delete(label);
    else expandedDetails.add(label);
    scan();
  }

  function scan() {
    researchMarks.begin();
    signatureMarks.begin();
    formMarks.begin();
    const theme = document.documentElement.dataset.hhrFichaTheme;
    for (const paper of document.querySelectorAll(select.dialogPaper)) {
      mark(paper);
      if (theme === 'compact') {
        signature(paper);
        if (paper.hasAttribute('data-hhr-form-dialog') && globalThis.HhrChecklistEvolution.evolutionDialog(paper)) {
          for (const row of formActionRows(paper)) formMarks.set(row, 'data-hhr-form-footer', '');
        }
      }
      if (theme && theme !== 'off') markResearchProtocol(paper);
    }
    formMarks.end();
    signatureMarks.end();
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
  const themeChanges = new MutationObserver(records => {
    if (records.some(record => record.oldValue !== document.documentElement.getAttribute('data-hhr-ficha-theme'))) later();
  });
  function watchPortals() {
    inside.disconnect();
    const modals = document.body.querySelectorAll(':scope > .MuiModal-root');
    for (const modal of modals) {
      inside.observe(modal, { childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['class', 'aria-hidden', 'hidden'] });
    }
    const bar = modals.length && document.querySelector(select.bar);
    if (bar) inside.observe(bar, { childList:true, subtree:true, characterData:true });
  }
  const observer = new MutationObserver(records => {
    const portals = records.flatMap(record => [...record.addedNodes]).filter(node => node.nodeType === 1 && node.matches('.MuiModal-root'));
    if (!portals.length && !records.some(record => record.removedNodes.length)) return;
    watchPortals();
    later();
  });
  const onInput = event => {
    const field = event.target;
    if (field instanceof HTMLTextAreaElement && field.closest('[data-hhr-form-dialog]')) set(counterHost(field), 'data-hhr-chars', count(field));
  };
  function dispose() {
    observer.disconnect();
    inside.disconnect();
    themeChanges.disconnect();
    if (document.documentElement.dataset[OWNER] === token) {
      signatureMarks.clear();
      researchMarks.clear();
      formMarks.clear();
    }
    document.removeEventListener('input', onInput, true);
    for (const type of ['click', 'keydown', 'keyup']) document.removeEventListener(type, onDisclosure, true);
    for (const type of ['popstate', 'hhr:fichamedico-locationchange']) removeEventListener(type, later);
    return { expandedDetails, signatureEpisodes };
  }
  function start() {
    document.documentElement.dataset[OWNER] = token;
    observer.observe(document.body, { childList: true });
    themeChanges.observe(document.documentElement, { attributes:true, attributeFilter:['data-hhr-ficha-theme'], attributeOldValue:true });
    watchPortals();
    document.addEventListener('input', onInput, true);
    for (const type of ['click', 'keydown', 'keyup']) document.addEventListener(type, onDisclosure, true);
    for (const type of ['popstate', 'hhr:fichamedico-locationchange']) addEventListener(type, later);
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDialogs = Object.freeze({ mark, scan, count, dispose });
})();
