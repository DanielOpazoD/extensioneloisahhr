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
  const { select, words, barDiagnosisLabel, episodeOf, formActionRows, SIGNATURE_RESULT } = globalThis.HhrEloisaMap;
  const { owner, pass } = globalThis.HhrFichaMarks;
  const researchMarks = owner('evolution-research-protocol');
  const signatureMarks = owner('signature-confirmation');
  const pendingMarks = owner('pending-changes-confirmation');
  const intentMarks = owner('pending-write-intent');
  const formMarks = owner('form-action-rows');
  const DANGER = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|quitar|archivar|rechazar|salir sin guardar)\b/i;
  const AFFIRM = /^(?:s[ií]|aceptar|confirmar|continuar|ok)$/i;
  const SAFE = /^(?:no|cancelar|volver|seguir editando|mantener|cerrar)$/i;
  const DESTRUCTIVE = /\b(?:eliminar|borrar|descartar|anular|suspender|archivar|quitar)\b/i;
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const opened = new WeakMap(), focused = new WeakSet();
  const reviews = previous?.reviews || new WeakMap();
  const intents = previous?.intents || new Map();
  const focusReturn = previous?.focusReturn || { episode: '', button: null, requested: false };
  const notice = Object.assign(document.createElement('div'), { className: 'hhr-signature-result' });
  notice.setAttribute('role', 'status');
  let noticeTimer = 0, waitingNotice = null, lastReceipt = null;
  let currentPath = location.pathname;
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
  const NATIVE_COUNTER = /(?:^|\s)\d[\d.,]*\s*\/\s*\d[\d.,]*(?:\s|$)/;
  const hasNativeCounter = host => Boolean(host && [...host.querySelectorAll('.MuiFormHelperText-root')].some(el => NATIVE_COUNTER.test(words(el))));
  const syncCharCount = field => {
    const host = counterHost(field);
    if (!host) return;
    if (hasNativeCounter(host)) host.removeAttribute('data-hhr-chars');
    else set(host, 'data-hhr-chars', count(field));
  };

  function mark(paper) {
    if (!compact() || paper.closest('[data-hhr-templates-ui]') || paper.hasAttribute('data-hhr-plan-dialog')) return;
    const title = paper.querySelector(select.dialogTitle);
    const fields = paper.querySelectorAll('textarea:not([aria-hidden="true"]), input:not([type="hidden"]):not([type="checkbox"]), select, [role="combobox"]');
    const planForm = Boolean(document.querySelector('[data-hhr-plan="card"]')) && !paper.querySelector('#form-dialog-title');
    if (title && fields.length && !planForm) {
      set(paper, 'data-hhr-form-dialog', '');
      if (!opened.has(paper)) opened.set(paper, new Date());
      const patient = words(document.querySelector(select.barName));
      set(title, 'data-hhr-form-context', [patient, time(opened.get(paper))].filter(Boolean).join(' · '));
      for (const field of paper.querySelectorAll('textarea:not([aria-hidden="true"])')) syncCharCount(field);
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

  // The green header opens a read-only MUI dialog with three groups of native label/value rows.
  function patientDetails(paper) {
    const content = paper.querySelector(select.signatureContent);
    if (!content) return;
    const headings = [...content.querySelectorAll(':scope > h6')];
    const names = [/^informaci[oó]n general$/i, /^informaci[oó]n de contacto$/i, /^informaci[oó]n de hospitalizaci[oó]n$/i];
    if (headings.length !== names.length || !headings.every((heading, i) => names[i].test(words(heading)))) return;
    const close = paper.querySelector(':scope > button.MuiIconButton-root');
    if (!close) return;
    formMarks.set(paper, 'data-hhr-patient-details', '');
    formMarks.set(paper, 'aria-label', 'Datos del paciente');
    formMarks.set(close, 'aria-label', 'Cerrar datos del paciente');
    const sections = ['general', 'contact', 'stay'];
    const phones = [];
    let section;
    for (const row of content.children) {
      if (headings.includes(row)) {
        section = sections[headings.indexOf(row)];
        const title = {general:'Datos generales', contact:'Contacto', stay:'Hospitalización'}[section];
        formMarks.set(row, 'data-hhr-detail-title', title);
        formMarks.set(row, 'aria-label', title);
      }
      formMarks.set(row, 'data-hhr-detail-group', section);
      if (row.matches('.MuiStack-root') && row.children.length === 2 && words(row.firstElementChild).endsWith(':')) {
        const label = words(row.firstElementChild).replace(/:$/, '').toLocaleLowerCase('es');
        const value = words(row.lastElementChild);
        let field = '';
        if (section === 'general' && label === 'nombre' && value) {
          field = 'name';
          formMarks.set(row.lastElementChild, 'role', 'heading');
          formMarks.set(row.lastElementChild, 'aria-level', '2');
        }
        if (section === 'general' && /^(?:run|rut|pasaporte|identificación|identificador|documento de identidad)$/.test(label)) field = 'id';
        if (section === 'general' && label === 'edad') field = 'age';
        if (section === 'stay' && label === 'discapacidad') formMarks.set(row, 'data-hhr-detail-group', 'general');
        if (section === 'stay' && label === 'diagnóstico') field = 'diagnosis';
        if (section === 'stay' && /^(?:ubicación|cama)$/.test(label)) field = 'bed';
        if (section === 'contact' && /^teléfono (?:m[oó]vil|fijo)$/.test(label)) phones.push({row, label, value});
        formMarks.set(row, 'data-hhr-detail-row', field);
      }
    }
    if (new Set(phones.map(phone => phone.label)).size === 2 && phones.every(phone => /^(?:sin información)?$/i.test(phone.value))) {
      phones.forEach(({row}, index) => formMarks.set(row, 'data-hhr-detail-row', index ? 'hidden-phone' : 'empty-phones'));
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
    for (const bar of main?.querySelectorAll(select.pendingChanges) || []) {
      const message = bar.querySelector(select.pendingChangesMessage);
      if (!/^¿desea confirmar los cambios ingresados\?$/i.test(words(message))) continue;
      const actions = bar.querySelector(select.pendingChangesActions);
      const buttons = actionPair(actions, 'descartar', 'terminar');
      if (!buttons) continue;
      pendingMarks.set(document.documentElement, 'data-hhr-pending-room', '');
      pendingMarks.set(main, 'data-hhr-pending-room', '');
      pendingMarks.set(bar.parentElement, 'data-hhr-pending-changes', 'host');
      pendingMarks.set(bar, 'data-hhr-pending-changes', 'bar');
      pendingMarks.set(bar, 'aria-label', 'Cambios pendientes');
      pendingMarks.set(message, 'data-hhr-pending-changes', 'message');
      pendingMarks.set(message, 'aria-hidden', 'true');
      pendingMarks.set(actions, 'data-hhr-pending-changes', 'actions');
      pendingMarks.set(buttons[0], 'data-hhr-confirm-action', 'discard');
      pendingMarks.set(buttons[0], 'aria-label', 'Descartar cambios');
      pendingMarks.set(buttons[1], 'data-hhr-confirm-action', 'continue');
      pendingMarks.set(buttons[1], 'aria-label', 'Revisar firma');
    }
    pendingMarks.end();
    restoreReviewFocus();
  }
  pass('pending-changes-confirmation', main => globalThis.HhrFichaDialogs?.pendingChanges(main), () => globalThis.HhrFichaDialogs?.clearPending());

  function signatureId(element) {
    const id = element.id || `hhr-signature-${token}-${++nextId}`;
    signatureMarks.set(element, 'id', id);
    return id;
  }

  function readSignatureGroup(group) {
    const [label, list] = group.children;
    if (group.children.length !== 2 || label.childElementCount) return;
    const modified = /^modificaste:?$/i.test(words(label));
    if (!modified && !/^mantuviste:?$/i.test(words(label))) return;
    const items = [...list.children];
    if (items.some(item => !item.matches('p') || item.childElementCount || !words(item)) || (!items.length && words(list))) return;
    return { group, label, list, modified, items };
  }

  // Keep the native items where possible. If Eloísa removes the reviewed rows during the
  // request, project just their labels onto its list slot, with a matching accessible name.
  function signatureGroup({ group, label, list, items, modified }, names = [], expanded) {
    const mark = signatureMarks.set;
    if (!names.length) {
      mark(group, 'data-hhr-signature', 'empty');
      return;
    }
    mark(group, 'data-hhr-signature', modified ? 'modified' : 'unchanged');
    mark(list, 'data-hhr-signature', 'list');
    const visible = new Set();
    for (const item of items) if (words(item) === names[visible.size]) visible.add(item);
    if (visible.size === names.length) {
      mark(list, 'role', 'list');
    } else {
      mark(list, 'data-hhr-signature-reviewed', names.join('\n'));
      mark(list, 'role', 'group');
      mark(list, 'aria-label', names.join('. '));
      visible.clear();
    }
    for (const item of items) {
      if (visible.has(item)) mark(item, 'role', 'listitem');
      else mark(item, 'data-hhr-signature-omitted', '');
    }
    if (modified) {
      mark(label, 'data-hhr-signature', 'label');
      return;
    }
    mark(label, 'data-hhr-signature', 'toggle');
    mark(label, 'role', 'button');
    mark(label, 'tabindex', '0');
    mark(label, 'aria-label', names.length === 1 ? '1 sección sin cambios' : `${names.length} secciones sin cambios`);
    mark(label, 'aria-expanded', String(expanded));
    mark(label, 'aria-controls', signatureId(list));
  }

  function patientContext() {
    const name = document.querySelector(select.barName);
    const patient = words(name);
    const label = barDiagnosisLabel(document);
    const value = label && name?.closest(select.barPatient)?.contains(label) ? words(label.nextElementSibling) : '';
    return { patient, diagnosis: value.replace(/^:\s*/, '').replace(/^[—–-]$/, '') };
  }

  function signatureContext(paper, title, date, { patient, diagnosis }) {
    if (!patient) return;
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
    // Its label changes to «Firmando» while the native action is disabled.
    mark(actions, 'aria-live', 'polite');
    for (const button of actions.querySelectorAll('button')) {
      const text = words(button);
      const busy = /^firmando\b/i.test(text);
      if (/^volver$/i.test(text)) {
        mark(button, 'data-hhr-confirm-action', 'back');
      } else if (button.matches('[type="submit"]') || /^firmar$/i.test(text) || busy) {
        mark(button, 'data-hhr-confirm-action', 'sign');
        if (busy) {
          mark(button, 'data-hhr-signature-busy', '');
          mark(button.querySelector('[role="progressbar"]'), 'aria-label', 'Firmando');
        }
      }
    }
  }

  function signatureParts(paper) {
    const title = paper?.querySelector(select.signatureTitle);
    const date = title?.nextElementSibling;
    if (!/^confirmar firma$/i.test(words(title)) || !/^fecha y hora:/i.test(words(date))) return;
    const content = paper.querySelector(select.signatureContent);
    if (!content) return;
    const actions = paper.querySelector(select.signatureActions);
    const groups = [...content.querySelectorAll(select.signatureGroup)].map(readSignatureGroup).filter(Boolean);
    return { title, date, content, actions, groups };
  }

  const sectionNames = groups => Object.fromEntries(groups.map(({ modified, items }) => [modified ? 'modified' : 'unchanged', items.map(words)]));

  function signature(paper) {
    if (paper.closest('.MuiModal-hidden,[hidden]')) { reviews.delete(paper); return; }
    if (!paper.matches('[role="dialog"]') || paper.closest('[aria-hidden="true"]')) return;
    const parts = signatureParts(paper);
    if (!parts) return;
    const episode = episodeOf(location);
    if (!reviews.has(paper)) reviews.set(paper, { episode, expanded: false });
    const review = reviews.get(paper);
    if (!episode || review.episode !== episode) return;
    const { title, date, content, actions, groups } = parts;
    const busy = [...(actions?.querySelectorAll('button') || [])].some(button => /^firmando\b/i.test(words(button)));
    const sending = intents.get('sign');
    if (busy && !review.submitted && sending?.episode === episode) review.submitted = sending.snapshot;
    const displayed = review.submitted || { names: sectionNames(groups), context: patientContext() };
    const mark = signatureMarks.set;
    mark(document.documentElement, 'data-hhr-signature-active', '');
    mark(paper, 'data-hhr-signature', 'paper');
    mark(paper, 'aria-labelledby', signatureId(title));
    mark(title.parentElement, 'data-hhr-signature', 'header');
    mark(title, 'data-hhr-signature', 'title');
    mark(title, 'tabindex', '-1');
    mark(date, 'data-hhr-signature', 'date');
    mark(content, 'data-hhr-signature', 'content');
    signatureContext(paper, title, date, displayed.context);
    if (actions && actions !== title.parentElement) signatureActions(actions);
    for (const group of groups) signatureGroup(group, displayed.names[group.modified ? 'modified' : 'unchanged'], review.expanded);
    if (!review.initialFocus && (document.activeElement === paper || document.activeElement === document.body)) {
      title.focus({ preventScroll: true });
      review.initialFocus = document.activeElement === title;
    }
  }

  function onDisclosure(event) {
    const { type, key } = event;
    if (type !== 'click' && key !== 'Enter' && key !== ' ') return;
    const label = event.target.closest?.('[data-hhr-signature="toggle"]');
    if (!label || !compact() || !owned()) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || (type === 'keydown' && key === ' ') || (type === 'keyup' && key === 'Enter')) return;
    const review = reviews.get(label.closest(select.dialogPaper));
    if (!review) return;
    review.expanded = !review.expanded;
    scan();
  }

  const signatureOpen = () => document.documentElement.hasAttribute('data-hhr-signature-active');

  function restoreReviewFocus() {
    if (!focusReturn.requested || !compact() || signatureOpen() || focusReturn.episode !== episodeOf(location)) return;
    const original = focusReturn.button;
    const button = original?.isConnected ? original : document.querySelector('[data-hhr-confirm-action="continue"]');
    if (!button?.getClientRects().length || button.disabled || button.closest('[aria-hidden="true"],[inert]') ||
        getComputedStyle(button).visibility !== 'visible') return;
    const active = document.activeElement;
    if (active === document.body || active === document.documentElement || active?.closest('[hidden],[aria-hidden="true"],.MuiModal-hidden')) {
      button.focus({ preventScroll: true });
    }
    focusReturn.requested = false;
  }

  function markIntents() {
    intentMarks.begin();
    for (const [operation, intent] of intents) intentMarks.set(document.documentElement, `data-hhr-pending-${operation}`, intent.id);
    intentMarks.end();
  }

  function clearNotice() {
    clearTimeout(noticeTimer);
    notice.textContent = '';
    waitingNotice = null;
    lastReceipt = null;
  }

  function beginWrite(operation, episode, snapshot = null) {
    clearNotice();
    const hasEvolution = snapshot?.names.modified?.some(name => /^(?:evoluci[oó]n|valoraci[oó]n)$/i.test(name));
    const draft = (operation === 'discard' || hasEvolution) ? globalThis.HhrFichaDrafts?.stagedFor?.(episode) : null;
    intents.set(operation, { id: crypto.randomUUID(), episode, path: location.pathname, draft, snapshot, hasEvolution });
    markIntents();
  }

  function stageDraft(draft) {
    intents.set('stage', { id: draft.id, episode: draft.encId, path: location.pathname, draft });
    markIntents();
  }

  function onFlowClick(event) {
    if (!event.isTrusted || !owned()) return;
    const theme = document.documentElement.dataset.hhrFichaTheme, episode = episodeOf(location);
    if (!theme || theme === 'off' || !episode) return;
    const button = event.target.closest?.('button');
    if (!button || button.disabled) return;
    if (button.matches('[data-hhr-confirm-action="continue"]')) {
      Object.assign(focusReturn, { episode, button, requested: false });
      clearNotice();
      return;
    }
    const text = words(button).toLowerCase();
    const paper = button.closest(select.dialogPaper);
    if (text === 'confirmar' && paper?.matches(select.pendingDiscardDialog)) {
      beginWrite('discard', episode);
      return;
    }
    const parts = signatureParts(paper);
    if (!parts?.actions?.contains(button) || paper.closest('[hidden],[aria-hidden="true"],.MuiModal-hidden')) return;
    if (text === 'volver' && focusReturn.episode === episode) focusReturn.requested = true;
    if (text !== 'firmar') return;
    const review = reviews.get(paper);
    if (review && review.episode !== episode) return;
    const snapshot = review?.submitted || { names: sectionNames(parts.groups), context: patientContext() };
    if (review) review.submitted = snapshot;
    beginWrite('sign', episode, snapshot);
  }

  function announceReceipt() {
    if (!waitingNotice || signatureOpen() || notice.getAttribute('aria-hidden') === 'true') return;
    notice.dataset.kind = waitingNotice.kind;
    notice.textContent = waitingNotice.text;
    waitingNotice = null;
    noticeTimer = setTimeout(clearNotice, 8500);
  }

  async function onReceipt(event) {
    const data = event.data;
    if (event.source !== window || event.origin !== location.origin || data?.type !== SIGNATURE_RESULT || !owned()) return;
    const intent = intents.get(data.operation);
    if (!intent || intent.id !== data.attempt || intent.episode !== data.episode || intent.path !== location.pathname ||
        typeof data.accepted !== 'boolean') return;
    intents.delete(data.operation);
    markIntents();
    if (data.operation === 'stage') {
      if (data.accepted) globalThis.HhrFichaDrafts?.staged?.(intent.draft, data.event);
      return;
    }
    if (data.accepted && (!intent.draft?.event || intent.draft.event === data.event)) globalThis.HhrFichaDrafts?.finish?.(intent.draft);
    if (data.operation !== 'sign' || !compact()) return;

    lastReceipt = intent.id;
    const backup = data.accepted ? null : await intent.draft?.ready;
    if (lastReceipt !== intent.id || intent.path !== location.pathname || !owned() || !compact()) return;
    if (data.accepted) {
      const section = intent.snapshot.names.modified?.filter(Boolean);
      const singleNote = section?.length === 1 && intent.hasEvolution;
      waitingNotice = { kind: 'accepted', text: singleNote ? `${section[0]} firmada.` : 'Firma confirmada.' };
    } else {
      const http = Number.isInteger(data.http) && data.http >= 400 && data.http <= 599 ? ` Eloísa respondió con el código ${data.http}.` : '';
      const kept = backup ? ` Puedes recuperar el borrador al abrir ${intent.draft.label}.` : '';
      waitingNotice = { kind: 'failed', text: 'No se pudo confirmar la firma.' + http + kept };
    }
    announceReceipt();
  }

  function scan() {
    researchMarks.begin();
    signatureMarks.begin();
    formMarks.begin();
    const theme = document.documentElement.dataset.hhrFichaTheme;
    for (const paper of document.querySelectorAll(select.dialogPaper)) {
      mark(paper);
      if (theme === 'compact') {
        if (paper.closest('.MuiModal-root') && !paper.closest('[hidden],[inert],[aria-hidden="true"]') && paper.getClientRects().length) {
          formMarks.set(document.documentElement, 'data-hhr-ficha-modal-open', '');
        }
        if (paper.querySelector(':scope > .MuiDialogActions-root')) {
          const dialogRoot = paper.closest('.MuiDialog-root');
          if (dialogRoot) formMarks.set(dialogRoot, 'data-hhr-dialog-actions', '');
          if (!paper.querySelector('input:not([type="hidden"]),textarea,select,[role="combobox"],[contenteditable="true"],table')) {
            formMarks.set(paper, 'data-hhr-confirm-dialog', '');
          }
        }
        patientDetails(paper);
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
    if (theme === 'compact') {
      pendingChanges(document.querySelector('main'));
      announceReceipt();
    } else {
      pendingMarks.clear();
      clearNotice();
    }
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
  let stopBodyWatch = null;
  let stopThemeWatch = null;
  const onThemeChange = records => {
    if (records.some(record => record.oldValue !== document.documentElement.getAttribute('data-hhr-ficha-theme'))) later();
  };
  function onLocation() {
    if (location.pathname !== currentPath) {
      currentPath = location.pathname;
      intents.clear();
      markIntents();
      Object.assign(focusReturn, { episode: '', button: null, requested: false });
      clearNotice();
    }
    later();
  }
  function watchPortals() {
    inside.disconnect();
    const modals = document.body.querySelectorAll(':scope > .MuiModal-root, :scope > .MuiAutocomplete-popper');
    for (const modal of modals) {
      inside.observe(modal, { childList:true, subtree:true, characterData:true, attributes:true,
        attributeFilter:['class', 'aria-hidden', 'hidden', 'disabled'] });
    }
    const bar = modals.length && document.querySelector(select.bar);
    if (bar) inside.observe(bar, { childList:true, subtree:true, characterData:true });
  }
  const onBodyPortals = records => {
    const portals = records.flatMap(record => [...record.addedNodes])
      .filter(node => node.nodeType === 1 && node.matches('.MuiModal-root, .MuiAutocomplete-popper'));
    if (!portals.length && !records.some(record => record.removedNodes.length)) return;
    watchPortals();
    later();
  };
  const onInput = event => {
    const field = event.target;
    if (field instanceof HTMLTextAreaElement && field.closest('[data-hhr-form-dialog]')) syncCharCount(field);
  };
  function dispose() {
    stopBodyWatch?.();
    stopBodyWatch = null;
    inside.disconnect();
    stopThemeWatch?.();
    stopThemeWatch = null;
    if (document.documentElement.dataset[OWNER] === token) {
      signatureMarks.clear();
      researchMarks.clear();
      formMarks.clear();
      pendingMarks.clear();
      intentMarks.clear();
    }
    clearNotice();
    notice.remove();
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('click', onFlowClick, true);
    for (const type of ['click', 'keydown', 'keyup']) document.removeEventListener(type, onDisclosure, true);
    window.removeEventListener('message', onReceipt);
    for (const type of ['popstate', 'hhr:fichamedico-locationchange']) removeEventListener(type, onLocation);
    return { reviews, intents, focusReturn };
  }
  function start() {
    document.documentElement.dataset[OWNER] = token;
    document.body.append(notice);
    markIntents();
    stopBodyWatch = globalThis.HhrDomObserverHub.watchBodyChildren(onBodyPortals);
    stopThemeWatch = globalThis.HhrDomObserverHub.watchRootAttribute('data-hhr-ficha-theme', onThemeChange);
    watchPortals();
    document.addEventListener('input', onInput, true);
    document.addEventListener('click', onFlowClick, true);
    for (const type of ['click', 'keydown', 'keyup']) document.addEventListener(type, onDisclosure, true);
    window.addEventListener('message', onReceipt);
    for (const type of ['popstate', 'hhr:fichamedico-locationchange']) addEventListener(type, onLocation);
    scan();
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });

  globalThis.HhrFichaDialogs = Object.freeze({ mark, scan, count, dispose, stageDraft, pendingChanges, clearPending: pendingMarks.clear });
})();
