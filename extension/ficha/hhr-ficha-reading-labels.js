// Visual aliases for native labels. Preserve the DOM text used by Eloísa, assistive tech and print.
(() => {
  'use strict';
  const byId = (root, id) => {
    const el = root.isConnected ? document.getElementById(id) : null;
    return el && root.contains(el) ? el : (el || !root.isConnected ? root.querySelector('#' + id) : null);
  };
  const {
    evoRoleLabel, shortenPerson, readStamp, diagnosisDate, diagnosisStamp, dateAge, dayWord, age, stamp,
  } = globalThis.HhrFichaProfessionalName;
  // States that ask for something: a suspended, cancelled or refused order, or one still waiting for its validation.
  const STATE_ATTENTION = /^(?:suspendid|anulad|rechazad|cancelad|pendiente|sin validar)/i;
  // A date (13-11-2026) or an order number (31846) of a table: a name made of figures.
  const FIGURE_NAME = /^(?:\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4,})$/;
  const resuscitationState = box => {
    if (!box) return 'unchecked';
    if (box.indeterminate || box.getAttribute('aria-checked') === 'mixed' ||
        box.getAttribute('data-indeterminate') === 'true') return 'mixed';
    return box.checked ? 'checked' : 'unchecked';
  };

  // Hidden inside the summary. A menu or a window of Eloísa hides the whole page from a screen reader
  // while it is open: that is not a reason to give the summary behind it another shape.
  const outsideSummary = 'dialog,[role=dialog],#hhr-prescription-print-modal,main [aria-hidden=true],[hidden]';
  const entrySections = [
    { id:'shiftChangeEntrySection', cardId:'shiftChangeObservation', field:'Observación de entrega', placeholder:'Escribir entrega…',
      action:'Agregar a entrega', suffix:'a entrega', open:'Agregar observación' },
    { id:'alertEntrySection', cardId:'alertEntries', field:'Nueva alerta', placeholder:'Escribir alerta…',
      action:'Agregar alerta', suffix:'alerta', open:'Agregar alerta' },
  ];
  const entryHost = (root, entry) => byId(root, entry.id) || byId(root, entry.cardId);

  const visitEntry = { ...entrySections[1], field:'Observación de visita', placeholder:'Escribir observación de visita…',
    action:'Agregar observación de visita', suffix:'observación de visita' };
  const visitSelector = '[data-hhr-visits-toggle] input[type="checkbox"]';

  function matchesNativeNames(element, name, source, required = false) {
    const labelledBy = source(element, 'aria-labelledby')?.trim();
    const labels = [...Array.from(element.labels || [], label => label.textContent),
      source(element, 'aria-label'), element.title].filter(text => text?.trim());
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) {
        const label = element.ownerDocument.getElementById(id);
        if (!label) return false;
        labels.push(label.textContent);
      }
    }
    return (!required || labels.length > 0) && labels.every(text => name.test(text.trim()));
  }

  const pendingEntry = ['[aria-busy=true]', '[aria-invalid=true]', '[aria-errormessage]', '[role=alert]', '[role=status]',
    '[role=progressbar]', '[aria-live]', '.Mui-error', '.MuiAlert-root', '.MuiSkeleton-root', '.MuiCircularProgress-root',
    '.MuiLinearProgress-root', '.MuiLoadingButton-loading', '.MuiButton-loading'].join(',');
  // A card refresh draws its own overlay next to the content. Form feedback must still reveal the editor.
  const cardProgress = '.MuiCard-root > .MuiCardContent-root + .MuiBox-root > .MuiBox-root:only-child > ' +
    '.MuiLinearProgress-root[role=progressbar]:only-child:not([aria-live],[aria-invalid=true],[aria-busy=true],[aria-errormessage],.Mui-error)';
  const entryBusy = section => section.closest(pendingEntry) ||
    [...section.querySelectorAll(pendingEntry)].some(el => !el.matches(cardProgress) || el.closest('form'));
  // Collapse only the native pair. Extra text, feedback, links or controls
  // inside either branch make this row unsuitable for a disclosure.
  function isolatedEntry(row, field, action, entry) {
    const form = field.form;
    const nativeRow = form ? form.contains(row) && row.matches('form,div') :
      row.matches('div.MuiStack-root,div.MuiBox-root,div.MuiCardActions-root');
    if (!nativeRow || row.matches('[role],[aria-label],[tabindex],[contenteditable]') ||
        row.children.length !== 2 || !row.firstElementChild.contains(field) ||
        !row.lastElementChild.contains(action) || field.matches(':disabled,[readonly],[aria-disabled=true],[aria-describedby]') ||
        row.closest('main [inert],[hidden],main [aria-hidden=true],[aria-busy=true]')) return false;
    for (const control of form?.elements || []) {
      if (row.contains(control) || control.matches('[data-hhr-entry-open]')) continue;
      if (entry.id === 'alertEntrySection' && control.matches('input[type=checkbox]') &&
          /^(?:no reanimación|gestión de visitas)$/i.test(control.closest('label')?.textContent.trim())) continue;
      return false;
    }
    for (const el of row.querySelectorAll('*')) {
      if (el === field || el === action) continue;
      if (el.matches('div,span') && (el.contains(field) || el.contains(action)) &&
          !el.matches('[tabindex],[role],[aria-label],[aria-labelledby],[title],[contenteditable],[onclick]')) continue;
      if (el.matches('.MuiTouchRipple-root:empty') && el.parentElement === action) continue;
      if (el.matches('textarea[aria-hidden=true][readonly][tabindex="-1"]') && el.parentElement === field.parentElement) continue;
      if (el.matches('label') && el.control === field) continue;
      if (el.closest('fieldset:is(.MuiOutlinedInput-notchedOutline,.MuiPickersOutlinedInput-notchedOutline)[aria-hidden=true]') &&
          el.matches('fieldset,legend,span')) continue;
      return false;
    }
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (action.contains(node) || field.contains(node) || !node.textContent.trim()) continue;
      if (node.parentElement.closest('fieldset:is(.MuiOutlinedInput-notchedOutline,.MuiPickersOutlinedInput-notchedOutline)[aria-hidden=true],label') &&
          /^(?:observaci[oó]n(?:es)?\s*[:*]?|\u200b)$/i.test(node.textContent.trim())) continue;
      return false;
    }
    return true;
  }

  // Ref-counted input trackers so OFF/worklist/inactive views carry zero global hooks (DEC-221).
  let lastInput = -1, summaryReturn = -1, activeClickOwners = 0, activeInputOwners = 0, clickAbort = null, inputAbort = null;
  globalThis.__hhrReadingLabelsInputAbort?.abort();
  globalThis.__hhrReadingLabelsClickAbort?.abort();
  const onWindowClick = event => {
    const tab = event.target?.closest?.('[role=tab][aria-selected=false]');
    if (tab && tab.id === globalThis.HhrEloisaMap?.tabIds?.summary) summaryReturn = performance.now();
  };
  const onUserInput = () => { lastInput = performance.now(); };
  const INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const syncTracker = (on, cur, globalKey, bind, unbind) => {
    if (on) {
      if (cur) return cur;
      const ac = typeof AbortController === 'function' ? new AbortController() : null;
      if (ac) globalThis[globalKey] = ac;
      bind(ac);
      return ac || true;
    }
    if (cur && typeof cur.abort === 'function') cur.abort();
    else if (cur) unbind();
    return null;
  };
  const setGlobalClick = on => {
    clickAbort = syncTracker(on, clickAbort, '__hhrReadingLabelsClickAbort',
      ac => globalThis.addEventListener?.('click', onWindowClick, ac ? { capture: true, signal: ac.signal } : true),
      () => globalThis.removeEventListener?.('click', onWindowClick, true));
  };
  const setGlobalInput = on => {
    inputAbort = syncTracker(on, inputAbort, '__hhrReadingLabelsInputAbort',
      ac => {
        const o = ac ? { capture: true, passive: true, signal: ac.signal } : { capture: true, passive: true };
        for (const t of INPUT_EVENTS) globalThis.addEventListener?.(t, onUserInput, o);
      },
      () => { for (const t of INPUT_EVENTS) globalThis.removeEventListener?.(t, onUserInput, { capture: true }); });
  };
  // Where the summary scrolls: the page, or a container of the page with a scroll of its own.
  function pageScroller(element) {
    for (let parent = element.closest('main'); parent && parent !== document.body; parent = parent.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
    }
    return document.scrollingElement;
  }

  function createEntry(row, field, action, entry, arriving) {
    const opener = Object.assign(document.createElement('button'), { type: 'button', textContent: entry.open });
    opener.setAttribute('data-hhr-entry-open', '');
    const generatedId = 'hhr-' + entry.id + '-editor';
    let createdId = false, wanted = !arriving && row.contains(document.activeElement), born = performance.now();
    const form = field.form;
    const visitControl = () => entry.id === 'alertEntrySection' && form?.querySelector(visitSelector);
    const update = () => {
      const inside = row.contains(document.activeElement);
      if (!inside) wanted = false;
      const folded = action.disabled && field.value === '' && !wanted && !visitControl()?.checked;
      row.toggleAttribute('data-hhr-entry-folded', folded);
      if (folded && inside) {
        document.activeElement.blur();
        if (lastInput < born && !(Number(document.documentElement.getAttribute('data-hhr-keep-scroll')) > Date.now())) {
          const scroller = pageScroller(row);
          if (scroller?.scrollTop) scroller.scrollTop = 0;
        }
      }
      const expanded = String(!folded);
      if (opener.getAttribute('aria-expanded') !== expanded) opener.setAttribute('aria-expanded', expanded);
      if (!folded && opener === document.activeElement) field.focus({preventScroll:true});
    };
    const afterBlur = () => queueMicrotask(() => { if (opener.isConnected) update(); });
    const enter = () => { if (!row.hasAttribute('data-hhr-entry-folded')) wanted = true; update(); };
    const typed = () => { if (row.contains(document.activeElement)) wanted = true; update(); };
    function open(event) {
      event.preventDefault(); event.stopPropagation();
      wanted = true; row.removeAttribute('data-hhr-entry-folded'); field.focus(); update();
    }
    opener.addEventListener('click', open);
    row.addEventListener('focusin', enter); row.addEventListener('focusout', afterBlur); row.addEventListener('input', typed);
    function refresh() {
      if (!row.id && !document.getElementById(generatedId)) { row.id = generatedId; createdId = true; }
      if (row.id && opener.getAttribute('aria-controls') !== row.id) opener.setAttribute('aria-controls', row.id);
      update();
      if (opener.nextElementSibling !== row) row.before(opener);
    }
    function clear(restoreFocus) {
      opener.removeEventListener('click', open);
      row.removeEventListener('focusin', enter); row.removeEventListener('focusout', afterBlur); row.removeEventListener('input', typed);
      row.removeAttribute('data-hhr-entry-folded');
      if (createdId && row.id === generatedId) row.removeAttribute('id');
      if (restoreFocus && opener === document.activeElement && field.isConnected) field.focus();
      opener.remove();
    }
    const isIdle = () => !wanted && row.hasAttribute('data-hhr-entry-folded') && !field.value && !row.contains(document.activeElement);
    const resetArrival = () => { wanted = false; born = performance.now(); };
    return { field, action, isIdle, resetArrival, refresh, clear };
  }

  function entryFields(main, mark, source, editors) {
    for (const destination of entrySections) {
      const section = entryHost(main, destination);
      if (!section) continue;
      const fields = [...section.querySelectorAll('textarea,input:not([type]),input[type=text]')]
        .filter(el => !el.closest(outsideSummary));
      const actions = [...section.querySelectorAll('button')].filter(el =>
        !el.closest(outsideSummary) && /^agregar$/i.test(el.textContent.trim()));
      if (fields.length !== 1 || actions.length !== 1 || fields[0].form !== actions[0].form) continue;
      const field = fields[0], action = actions[0];
      const entry = destination.id === visitEntry.id && field.form?.querySelector(visitSelector)?.checked ? visitEntry : destination;
      const observationLabel = /^observaci[oó]n(?:es)?\s*[:*]?$/i;
      const placeholder = source(field, 'placeholder');
      if (!matchesNativeNames(field, observationLabel, source) ||
          !matchesNativeNames(action, /^agregar$/i, source) ||
          (placeholder?.trim() && !observationLabel.test(placeholder.trim()))) continue;
      const identified = placeholder?.trim() || matchesNativeNames(field, observationLabel, source, true);
      if (placeholder?.trim()) mark(field, 'placeholder', entry.placeholder);
      for (const [element,name] of [[field, entry.field], [action, entry.action]]) {
        mark(element, 'aria-label', name);
        // An existing IDREF takes precedence over aria-label in the accessibility tree.
        if (source(element, 'aria-labelledby')) mark(element, 'aria-labelledby', null);
      }
      mark(action, 'data-hhr-entry-suffix', entry.suffix);

      let row = field.parentElement;
      while (row !== section && !row.contains(action)) row = row.parentElement;
      if (row === section || row.children.length !== 2) continue;
      // The handoff heading already names its field.
      if (entry.id === 'alertEntrySection' || !section.querySelector('.MuiCardHeader-title,h2,h3,h4')) {
        mark(row, 'data-hhr-entry-prompt', entry.field);
      }
      if (editors && identified && !entryBusy(section) && isolatedEntry(row, field, action, entry)) {
        // A native label can identify an outlined field without a placeholder.
        // :placeholder-shown then tracks silent value updates as well as typing.
        if (!placeholder?.trim()) mark(field, 'placeholder', entry.placeholder);
        mark(field, 'data-hhr-entry-field', '');
        editors.set(row, {field, action, entry});
      }
    }
  }

  // Balance Hídrico without records keeps its filter for another period behind an icon. The icon opens
  // and closes it; with records, or once the section is gone, the filter is Eloísa's again.
  function createFold(stack) {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.setAttribute('data-hhr-balance-filter', '');
    opener.setAttribute('aria-label', 'Filtrar otro periodo');
    opener.title = 'Filtrar otro periodo';
    const generatedId = 'hhr-balance-filters';
    let open = false, createdId = false;
    const update = () => {
      if (stack.hasAttribute('data-hhr-balance-folded') === open) stack.toggleAttribute('data-hhr-balance-folded', !open);
      if (opener.getAttribute('aria-expanded') !== String(open)) opener.setAttribute('aria-expanded', String(open));
    };
    const toggle = event => {
      event.preventDefault();
      open = !open;
      update();
      if (open) stack.querySelector('input:not([type=hidden]),[role=combobox],button')?.focus();
    };
    opener.addEventListener('click', toggle);
    return {
      stack,
      // Before the sentence: Eloísa's sentence stays the last child of its card, as it is read.
      refresh(sentence) {
        if (!stack.id && !document.getElementById(generatedId)) { stack.id = generatedId; createdId = true; }
        if (stack.id && opener.getAttribute('aria-controls') !== stack.id) opener.setAttribute('aria-controls', stack.id);
        if (opener.nextElementSibling !== sentence) sentence.before(opener);
        update();
      },
      clear() {
        opener.removeEventListener('click', toggle);
        stack.removeAttribute('data-hhr-balance-folded');
        if (createdId && stack.id === generatedId) stack.removeAttribute('id');
        opener.remove();
      },
    };
  }

  const SENTENCE_TITLES = new Set(['Indicaciones Libres', 'Balance Hídrico', 'Eventos Adversos', 'Producto no Farmacológico',
    'Examen Gíneco Obstétrico', 'Examen Físico Enfermera']);
  const svgPath = svg => svg?.querySelector('path')?.getAttribute('d') || '';
  const isPrintSvg = svg => Boolean(svg && (svg.dataset.testid === 'LocalPrintshopRoundedIcon' ||
    /^M18 7V4c0-\.55/.test(svgPath(svg)) || /^imprimir(?:\s+recet[oó]n)?$/i.test((svg.getAttribute('aria-label') || '').trim())));
  const isMoreVertSvg = svg => Boolean(svg && (/^MoreVert/.test(svg.dataset.testid || '') || /^M12 8c1\.1 0 2-\.9 2-2/.test(svgPath(svg))));
  const printed = button => button?.matches('button.MuiIconButton-root') && !button.textContent.trim() &&
    isPrintSvg(button.querySelector(':scope > svg'));
  const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';

  function labelActions(main, label, source, encounter) {
    const iconName = button => (source(button, 'aria-label') ||
      button.querySelector(':scope > svg[aria-label]')?.getAttribute('aria-label') || '').trim();
    for (const button of byId(main, 'diagnosisTestEntrySection')?.querySelectorAll('.MuiCardContent-root button') || []) {
      const printsSelection = /^imprimir selecci[oó]n\b/i.test(button.textContent.trim());
      if (!button.closest('table,dialog,[role=dialog]') && printsSelection) {
        label(button, 'data-hhr-print-selection', '');
        const wrap = button.parentElement;
        if (wrap?.matches('.MuiBox-root') && wrap.childElementCount === 1) label(wrap, 'data-hhr-print-selection-wrap', '');
      }
    }
    const dailyPrint = [...main.querySelectorAll(`:is(${GRID_ITEM}) > .MuiStack-root > .MuiDivider-vertical + button:last-child`)]
      .find(button => button.parentElement?.querySelector(':scope > form :is(input,.MuiPickersTextField-root)')) || null;
    if (printed(dailyPrint) && /^imprimir$/i.test(iconName(dailyPrint))) {
      label(dailyPrint, 'data-hhr-print-caption', 'Evolución');
      label(dailyPrint.previousElementSibling, 'data-hhr-print-caption-sep', 'Evolución');
    }
    for (const button of byId(main, 'medicationEntrySection')?.querySelectorAll('.MuiCardHeader-action > .MuiStack-root > button') || []) {
      if (!printed(button) || !/^imprimir recet[oó]n$/i.test(iconName(button))) continue;
      const direct = encounter && !globalThis.HhrEloisaMap.isNursingFicha(location);
      label(button, 'data-hhr-print-caption', direct ? 'Impresora' : 'Imprimir recetón');
      if (!direct) continue;
      label(button, 'aria-label', 'Impresora');
      label(button, 'aria-haspopup', 'dialog');
      label(button, 'data-hhr-rx-episode', String(encounter));
    }
    for (const button of main.querySelectorAll('button.MuiIconButton-root:not([data-hhr-print-caption])')) {
      const apart = 'dialog,[role=dialog],#hhr-prescription-print-modal,[data-hhr-evo-toolbar],[data-hhr-round="print"]';
      if (button.hasAttribute('aria-label') || (source(button, 'title') ?? '') !== '' ||
          button.textContent.trim() || button.closest(apart)) continue;
      const svg = button.querySelector(':scope > svg');
      const name = (svg?.getAttribute('aria-label') || (isMoreVertSvg(svg) ? 'Más opciones' : '')).trim();
      if (name) label(button, 'title', name);
    }
  }

  const ENTRY_HOST_SELECTOR = '#shiftChangeEntrySection,#shiftChangeObservation,#alertEntrySection,#alertEntries';

  function create() {
    const opened = new Map();
    let editors = new Map(), episode, watchedMain, arrived = new Set(), fold = null, nativeEvoHead = null;
    let ownsClick = false, ownsInput = false;
    const setClickTracking = on => {
      if (on === ownsClick) return;
      ownsClick = on;
      activeClickOwners = Math.max(0, activeClickOwners + (on ? 1 : -1));
      setGlobalClick(activeClickOwners > 0);
    };
    const setInputTracking = on => {
      if (on === ownsInput) return;
      ownsInput = on;
      activeInputOwners = Math.max(0, activeInputOwners + (on ? 1 : -1));
      setGlobalInput(activeInputOwners > 0);
    };
    const clearNativeEvoHead = () => { nativeEvoHead?.remove(); nativeEvoHead = null; };
    const marks = globalThis.HhrFichaMarks.owner('reading-labels');
    const entryMarks = globalThis.HhrFichaMarks.owner('reading-labels-entries');
    const resuscitationMarks = globalThis.HhrFichaMarks.owner('resuscitation-state');
    let openedAt = performance.now(), seenFields = new WeakSet();
    function togglesChanged(event) {
      const toggle = event.target;
      if (toggle.matches?.('[data-hhr-resuscitation-toggle] input[type="checkbox"]')) {
        const host = toggle.closest('[data-hhr-resuscitation-toggle]');
        if (host) {
          resuscitationMarks.begin();
          resuscitationMarks.set(host, 'data-hhr-resuscitation-state', resuscitationState(toggle));
          resuscitationMarks.end();
        }
        return;
      }
      if (!toggle.matches?.(visitSelector)) return;
      refreshEntries(watchedMain, episode);
      if (toggle.checked) toggle.form?.querySelector('[aria-label="Observación de visita"]:enabled')?.focus({preventScroll:true});
    }
    const sectionWatches = new Map();
    const clearSectionWatches = () => { for (const stop of sectionWatches.values()) stop(); sectionWatches.clear(); };
    const isOwnEntryRecord = r => (r.type === 'attributes'
      ? /^data-hhr-(?:entry-|resuscitation-state$)/.test(r.attributeName || '') ||
        (r.attributeName === 'aria-expanded' && r.target?.hasAttribute?.('data-hhr-entry-open'))
      : r.type === 'childList' && (r.addedNodes.length + r.removedNodes.length) > 0 &&
        [...r.addedNodes, ...r.removedNodes].every(n => n.nodeType === 1 && n.hasAttribute('data-hhr-entry-open')));
    let queued = null;
    const onSectionMutation = records => {
      if (!watchedMain?.isConnected) return;
      if (!Array.isArray(records)) return refreshEntries(watchedMain, episode);
      if (records.length && records.every(isOwnEntryRecord)) return;
      // Validation, pending states and structural changes must remain synchronous.
      if (records.some(record => record.type !== 'characterData')) return refreshEntries(watchedMain, episode);
      if (queued) return;
      const flush = () => {
        if (queued !== flush) return;
        queued = null;
        if (watchedMain?.isConnected) refreshEntries(watchedMain, episode);
      };
      queued = flush;
      queueMicrotask(flush);
    };
    const WHOLE_DISCLOSURE = '#alertEntrySection,#alertEntries,#shiftChangeEntrySection,#shiftChangeObservation,' +
      '#diagnosisEntrySection,#freeIndicationEntrySection,#medicationEntrySection,#dilutionEntrySection';
    const TABLE_DISCLOSURE = '#procedureEntrySection td,#diagnosisTestEntrySection td,#procedureOrderEntrySection td,' +
      '#referralRequestEntrySection td,#operationTheaterRequestEntrySection td,#invasiveDeviceEntrySection td,#allergyEntrySection td,#ramEntrySection td';
    const applyDisclosure = (button, text, whole, writeAttr) => {
      const kind = text === 'leer más' ? 'more' : whole ? 'whole' : 'less';
      writeAttr(button, 'data-hhr-note-disclosure', kind);
      const box = button.parentElement;
      if (box?.matches('.MuiBox-root') && box.childElementCount === 1) {
        writeAttr(box, 'data-hhr-disclosure-box', kind);
        if (box.parentElement?.matches('.MuiBox-root')) writeAttr(box.parentElement, 'data-hhr-disclosure-host', kind);
      }
      return kind;
    };
    const refreshDisclosure = button => {
      const text = button?.isConnected ? button.textContent.trim().toLowerCase() : '';
      if (text === 'leer más' || text === 'leer menos') {
        const owner = button.closest(ENTRY_HOST_SELECTOR) ? entryMarks : marks;
        applyDisclosure(button, text, button.closest(WHOLE_DISCLOSURE), owner.update);
      }
    };
    const markUpdateSubheader = (el, label, source) => {
      if (el.closest('dialog,[role=dialog],#hhr-prescription-print-modal') || el.querySelector('a,button,input,[tabindex]') ||
          (!el.matches('.MuiCardHeader-subheader') && el.closest('.MuiCard-root'))) return;
      const read = readStamp(el.textContent);
      if (!read) return;
      const day = dayWord(read.date), vitals = el.closest('#vitalSignsEntry,#vitalSignEntryForm'), diagnosis = el.closest('#diagnosisEntrySection');
      const stamp = diagnosis ? diagnosisStamp(diagnosis, read.date) : day + ' · ' + read.time;
      label(el, 'data-hhr-update-label', vitals || !stamp ? read.author : stamp + ' · ' + read.author);
      if (el.parentElement?.matches('.MuiCardHeader-content')) label(el.parentElement, 'data-hhr-has-update-label', '');
      if (el.parentElement?.matches(GRID_ITEM) && el.parentElement.querySelector('input,.MuiPickersTextField-root') &&
          el.parentElement.querySelector('button')) label(el.parentElement, 'data-hhr-daily-row-item', '');
      if (!vitals && (diagnosis || day !== read.date) && !source(el, 'title')) label(el, 'title', read.date + ' ' + read.time);
    };
    const markDisclosuresIn = (rootEl, label, source, skipEntryHosts) => {
      for (const button of rootEl.querySelectorAll('.MuiCardContent-root button')) {
        if (!button.textContent) continue;
        const text = button.textContent.trim().toLowerCase();
        if ((text !== 'leer más' && text !== 'leer menos') || button.closest('dialog,[role=dialog],#hhr-prescription-print-modal') ||
            (skipEntryHosts && button.closest(ENTRY_HOST_SELECTOR))) continue;
        const whole = button.closest(WHOLE_DISCLOSURE), cut = button.parentElement?.parentElement?.textContent.trim();
        if (whole && text === 'leer más' && !button.disabled && opened.get(button) !== cut && button.dataset.hhrReading !== 'order-preview') {
          opened.set(button, cut); button.click();
        }
        if (whole && text === 'leer menos' && opened.has(button)) opened.set(button, null);
        const disclosureKind = applyDisclosure(button, text, whole, label);
        if (button.closest(TABLE_DISCLOSURE) && !source(button, 'title')) label(button, 'title', disclosureKind === 'more' ? 'Ver más' : 'Ver menos');
      }
    };
    const blurArrivalField = (field, checkFirst = true) => {
      if (checkFirst) { const first = !seenFields.has(field); seenFields.add(field); if (!first) return false; }
      if (lastInput >= Math.max(openedAt, summaryReturn) || field.value) return false;
      field.blur();
      if (!(Number(document.documentElement.getAttribute('data-hhr-keep-scroll')) > Date.now())) {
        const scroller = pageScroller(field);
        if (scroller?.scrollTop) scroller.scrollTop = 0;
      }
      return true;
    };
    // Clear native arrival autofocus on blank handoff/alert fields BEFORE Phase 2 writes dirty styles (DEC-226).
    const prepareArrival = (main, encounter) => {
      if (!main) return null;
      if (episode !== encounter) { arrived = new Set(); openedAt = performance.now(); seenFields = new WeakSet(); }
      const active = document.activeElement;
      if (!active?.matches?.('textarea,input:not([type="checkbox"])')) return null;
      if (!entrySections.some(e => entryHost(main, e)?.contains(active))) return null;
      return { checked: active, blurred: blurArrivalField(active) };
    };
    const refreshEntries = (main, encounter, preArrival = null) => {
      queued = null;
      const desktop = main && globalThis.matchMedia?.('(min-width:1100px)').matches;
      if (!desktop && sectionWatches.size) clearSectionWatches();
      const nextEditors = new Map();
      entryMarks.begin(); resuscitationMarks.begin();
      const eSource = entryMarks.original, eLabel = entryMarks.set;
      if (main) {
        const alertSec = byId(main, 'alertEntrySection') || byId(main, 'alertEntries'), alertToggles = [];
        for (const box of alertSec?.querySelectorAll('label input[type="checkbox"]') || []) {
          const control = box.closest('label');
          if (!control || !alertSec.contains(control) || control.closest('dialog,[role=dialog],#hhr-prescription-print-modal')) continue;
          const name = control.textContent.trim();
          if (!/^(?:no reanimación|gestión de visitas)$/i.test(name)) continue;
          eLabel(control, 'data-hhr-reading-toggle', 'alert'); alertToggles.push(control);
          if (/^gestión de visitas$/i.test(name)) eLabel(control, 'data-hhr-visits-toggle', '');
          const boxes = control.querySelectorAll('input[type="checkbox"]');
          if (/^no reanimación$/i.test(name) && boxes.length === 1) {
            eLabel(control, 'data-hhr-resuscitation-toggle', '');
            resuscitationMarks.set(control, 'data-hhr-resuscitation-state', resuscitationState(boxes[0]));
          }
        }
        for (const toggle of alertToggles) {
          const stack = toggle.parentElement;
          if (stack?.matches('.MuiStack-root') && toggle.nextElementSibling && alertToggles.includes(toggle.nextElementSibling)) {
            eLabel(stack, 'data-hhr-alert-toggles', '');
          }
          const content = toggle.closest('#alertEntrySection > .MuiCard-root > .MuiCardContent-root, #alertEntries > .MuiCardContent-root');
          if (content && content.children.length >= 2 && content.firstElementChild?.matches('.MuiBox-root') &&
              content.firstElementChild.nextElementSibling === content.lastElementChild && content.lastElementChild.contains(toggle)) {
            eLabel(content, 'data-hhr-alert-split', '');
          }
        }
        for (const box of alertSec?.querySelectorAll('.MuiCardContent-root > .MuiBox-root') || []) {
          if (box.querySelector(':scope > .MuiStack-root .MuiIconButton-sizeSmall')) eLabel(box, 'data-hhr-alert-list', '');
        }
        entryFields(main, eLabel, eSource, desktop ? nextEditors : null);
        for (const row of nextEditors.keys()) {
          const card = row.closest('#shiftChangeEntrySection > .MuiCard-root, #alertEntrySection > .MuiCard-root, #shiftChangeObservation, #alertEntries');
          if (card?.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title')) eLabel(card, 'data-hhr-entry-card', '');
        }
        const entrySecs = entrySections.map(e => entryHost(main, e)).filter(Boolean);
        const handoff = byId(main, 'shiftChangeObservation'), authors = [], archivedRows = new Set();
        const list = handoff?.querySelector(':scope > .MuiCardContent-root > .MuiBox-root:first-child');
        for (const sec of entrySecs) {
          for (const el of sec.querySelectorAll('.MuiCardHeader-subheader')) markUpdateSubheader(el, eLabel, eSource);
          markDisclosuresIn(sec, eLabel, eSource, false);
          for (const caption of sec.querySelectorAll('.MuiCardContent-root > .MuiBox-root .MuiTypography-caption')) {
            const entry = globalThis.HhrEloisaMap.entryRowOf(caption, list);
            if (!entry) continue;
            const { row, said, observation } = entry;
            if (observation && globalThis.HhrFichaDialogs?.archivedHandoff?.(row)) {
              eLabel(row, 'data-hhr-handoff-archived', ''); archivedRows.add(row); continue;
            }
            eLabel(row, 'data-hhr-entry-row', ''); authors.push(said.firstElementChild);
            const elapsed = !caption.children.length && age(caption.textContent);
            if (elapsed) eLabel(caption, 'data-hhr-age', elapsed);
            const card = row.closest('[id$="EntrySection"] > .MuiCard-root, #alertEntries, #shiftChangeObservation');
            if (card) eLabel(card, 'data-hhr-entries', '');
          }
        }
        const formOnly = handoff?.querySelector(':scope > .MuiCardContent-root > .MuiStack-root:only-child > form:only-child');
        const empty = list && (archivedRows.size ? [...list.children].every(el => archivedRows.has(el)) : !list.childElementCount && !list.textContent.trim());
        if ((formOnly || empty) && !handoff.querySelector(pendingEntry)) eLabel(handoff, 'data-hhr-empty-handoff', '');
        for (const el of authors) {
          if (el.closest('dialog,[role=dialog],#hhr-prescription-print-modal') || el.children.length) continue;
          const brief = shortenPerson(el.textContent, false);
          if (brief) eLabel(el, 'data-hhr-author', brief);
        }
      }
      entryMarks.end(); resuscitationMarks.end();
      for (const [row, editor] of editors) {
        const nextEditor = nextEditors.get(row);
        if (editor.field === nextEditor?.field && editor.action === nextEditor.action && (episode === encounter || editor.isIdle())) {
          if (episode !== encounter) editor.resetArrival();
          continue;
        }
        editor.clear(!main || episode === encounter); editors.delete(row);
      }
      if (!preArrival && episode !== encounter) { arrived = new Set(); openedAt = performance.now(); seenFields = new WeakSet(); }
      const focusSecs = main ? entrySections.map(e => entryHost(main, e)).filter(Boolean) : [];
      const active = document.activeElement;
      if (focusSecs.length && active && active !== preArrival?.checked &&
          active.matches?.('textarea,input:not([type="checkbox"])') && focusSecs.some(sec => sec.contains(active))) {
        blurArrivalField(active);
      }
      for (const sec of focusSecs) for (const field of sec.querySelectorAll('textarea,input:not([type="checkbox"])')) seenFields.add(field);
      for (const [row, {field, action, entry}] of nextEditors) {
        if (!editors.has(row)) editors.set(row, createEntry(row, field, action, entry, !arrived.has(entry.id)));
        arrived.add(entry.id); editors.get(row).refresh();
      }
      const nextSections = new Set();
      if (desktop) for (const e of entrySections) { const s = entryHost(main, e); if (s) nextSections.add(s); }
      for (const [s, stop] of sectionWatches) if (!nextSections.has(s)) { stop(); sectionWatches.delete(s); }
      const filter = ['hidden', 'aria-hidden', 'aria-expanded', 'aria-checked', 'aria-invalid', 'aria-busy',
        'aria-label', 'aria-labelledby', 'disabled', 'readonly', 'placeholder', 'role'];
      const opts = { subtree: true, childList: true, attributes: true, characterData: true, attributeFilter: filter };
      const watch = globalThis.HhrDomObserverHub?.watchElement;
      const observeFallback = el => { const o = new MutationObserver(onSectionMutation); o.observe(el, opts); return () => o.disconnect(); };
      for (const s of nextSections) if (!sectionWatches.has(s)) sectionWatches.set(s, watch ? watch(s, onSectionMutation, opts) : observeFallback(s));
    };
    const refresh = (main, encounter, currentCard, visible, preArrival) => {
      queued = null;
      if (main) { setClickTracking(true); setInputTracking(true); } else setInputTracking(false);
      // Pre-measure visibility and clear arrival autofocus BEFORE marks.begin() so writes never trigger FSL (DEC-221, DEC-226).
      const arrivalHandled = preArrival === undefined ? prepareArrival(main, encounter) : preArrival;
      const noteCard = main ? (currentCard === undefined ? globalThis.HhrEloisaMap.evolutionCardOf(main) : currentCard) : null;
      const resolvedVisible = visible || (main ? globalThis.HhrFichaSummaryDensity?.measureLabels?.(main, noteCard) : null);
      let nextFold = null;
      marks.begin();
      const source = marks.original, label = marks.set;
      if (!main) {
        for (const button of opened.keys()) if (button.isConnected && !button.disabled && /^leer menos$/i.test(button.textContent.trim())) button.click();
      }
      globalThis.HhrFichaMarks?.run(main);
      for (const button of opened.keys()) if (!button.isConnected || !main) opened.delete(button);
      if (main) {
        for (const box of main.querySelectorAll('label input[type="checkbox"]')) {
          const control = box.closest('label');
          if (!control || !main.contains(control) || control.closest('dialog,[role=dialog],#hhr-prescription-print-modal')) continue;
          const name = control.textContent.trim();
          if (!/^mostrar suspendidos$/i.test(name)) continue;
          label(control, 'data-hhr-reading-toggle', 'suspended');
          if (!control.hasAttribute('title') || control.title === name) label(control, 'title', name);
        }
        labelActions(main, label, source, encounter);
        const candidates = main.querySelectorAll(`.MuiCardHeader-subheader, :is(${GRID_ITEM}) > p.MuiTypography-body2`);
        for (const el of candidates) if (!el.closest(ENTRY_HOST_SELECTOR)) markUpdateSubheader(el, label, source);
        // Give native labels and selects the same state colours.
        for (const table of main.querySelectorAll('table')) {
          if (table.closest('dialog,[role=dialog],#hhr-prescription-print-modal') || !table.closest('[id$="EntrySection"]')) continue;
          const procedures = table.closest('#procedureEntrySection'), diagnosis = table.closest('#diagnosisEntrySection');
          const exactDates = table.closest('#allergyEntrySection,#ramEntrySection,#invasiveDeviceEntrySection');
          const heads = [...(table.tHead?.rows[0]?.cells || [])];
          const columns = heads.flatMap((cell, at) => /^estado(?: orden)?$/i.test(cell.textContent.trim()) ? [at] : []);
          // Solicitud de examen keeps «Estado Orden» instead of the duplicate «Estado».
          if (columns.length === 2 && table.closest('#diagnosisTestEntrySection')) {
            const map = globalThis.HhrEloisaMap;
            const repeated = map.columnIndex(table, /^estado$/i);
            const order = map.columnIndex(table, /^estado orden$/i);
            if (order >= 0 && repeated >= 0) {
              const rows = map.alignedExamRows(table);
              const sameStatus = row => {
                const cell = row.cells[repeated];
                return !cell.querySelector('button,input,select,a,[role="combobox"],[role="button"],[tabindex],svg') &&
                  map.words(cell) === map.words(row.cells[order].querySelector('[role="combobox"]') || row.cells[order]);
              };
              if (rows?.length && rows.every(sameStatus)) {
                label(heads[repeated], 'data-hhr-column-repeat', '');
                for (const row of rows) label(row.cells[repeated], 'data-hhr-column-repeat', '');
              }
            }
          }
          // A date or an order number is a name, not a quantity: it reads with its own widths (hhr-ficha-themes.css).
          for (const row of table.tBodies[0]?.rows || []) for (const cell of row.cells) {
            let leaf = cell;
            while (leaf.children.length === 1) leaf = leaf.firstElementChild;
            const figures = leaf.children.length ? '' : leaf.textContent.trim();
            if (!FIGURE_NAME.test(figures)) continue;
            label(leaf, 'data-hhr-figure', '');
            // DEC-007 / DEC-197 / DEC-198: diagnoses, allergies/RAM and invasive devices keep their exact date.
            const said = diagnosis || exactDates ? diagnosisDate(figures) : dateAge(figures);
            if (!said || said === figures) continue;
            label(leaf, 'data-hhr-date-age', said);
            if (!source(leaf, 'title')) label(leaf, 'title', figures);
          }
          for (const row of table.tBodies[0]?.rows || []) for (const at of columns) {
            const cell = row.cells[at];
            const select = cell?.querySelector('[role="combobox"]');
            let word = select || cell;
            while (!select && word?.children.length === 1) word = word.firstElementChild;
            // A select holds its word in a caption of its own (read on saved pages 29-11-2026); the tag is the select.
            const said = word && (select || !word.children.length) && word.textContent.trim();
            if (!said || said.length > 24 || /\d/.test(said)) continue;
            const complete = procedures && /^realizad[oa]$/i.test(said);
            label(word, 'data-hhr-state', complete ? 'complete' : STATE_ATTENTION.test(said) ? 'attention' : 'quiet');
            // The box of a select keeps room for its arrow after the tag: pointed at, the arrow shows and the word stays.
            if (select?.parentElement?.matches('.MuiInputBase-root')) {
              label(select.parentElement, 'data-hhr-state-box', '');
              const control = select.closest('.MuiFormControl-root');
              if (control && cell.contains(control)) label(control, 'data-hhr-state-control', '');
            }
          }
        }
        const validators = [];
        // Fármacos without a validation says «Tratamiento sin validar» (hhr-ficha-themes.css): a state that asks for attention.
        for (const line of main.querySelectorAll('[data-hhr-reading="order-validator"]')) {
          const value = line.lastElementChild;
          if (value?.matches('.MuiTypography-root') && !value.textContent.trim()) label(line, 'data-hhr-validator-empty', '');
          if (line.children.length <= 1 || !value || value.textContent.trim()) continue;
          label(line, 'data-hhr-state', 'attention');
          const validate = line.closest('[data-hhr-reading="orders"]')?.querySelector('[data-hhr-reading="order-validate"]');
          if (validate) validators.push({line, validate});
        }
        for (const [sel, attr, pick] of [
          ['td .MuiInputBase-root .MuiSelect-select', 'data-hhr-select-input', el => el.closest('.MuiInputBase-root')],
          ['td .MuiInputBase-root [role="combobox"]', 'data-hhr-combo-input', el => el.closest('.MuiInputBase-root')],
          ['.MuiFormControl-root', 'data-hhr-daily-field',
            el => (!el.closest('dialog,[role=dialog]') && el.querySelector(':scope > .MuiInputLabel-root') ? el : null)],
          [`.MuiCardHeader-action :is(.MuiButton-contained,.MuiButton-outlined), :is(${GRID_ITEM}) form .MuiButton-root`,
            'data-hhr-text-button', el => (!el.closest('dialog,[role=dialog]') && !el.querySelector('svg') ? el : null)],
        ]) {
          for (const node of main.querySelectorAll(sel)) { const target = pick(node); if (target) label(target, attr, ''); }
        }
        for (const td of byId(main, 'invasiveDeviceEntrySection')?.querySelectorAll('td') || []) {
          if (td.childElementCount === 1 && td.firstElementChild.matches('.MuiTypography-caption')) label(td, 'data-hhr-caption-cell', '');
        }
        const hasDialog = Boolean(main.querySelector('dialog,[role=dialog]'));
        const iconKind = globalThis.HhrSharedUtils?.materialIconKind;
        for (const svg of iconKind ? main.getElementsByTagName('svg') : []) {
          if (hasDialog && svg.closest('dialog,[role=dialog]')) continue;
          const kind = iconKind(svg);
          if (kind === 'print' || kind === 'archive' || kind === 'cancel' || kind === 'notes' || kind === 'note-add') label(svg, 'data-hhr-icon-kind', kind);
          if (kind === 'notes' && svg.parentElement?.matches('td button')) label(svg.parentElement, 'data-hhr-note-icon-btn', '');
        }
        const authors = [];
        for (const cell of main.querySelectorAll('td[data-hhr-reading="order-requester"]')) {
          let leaf = cell;
          const ownText = node => [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
          while (leaf.children.length === 1 && !ownText(leaf)) leaf = leaf.firstElementChild;
          if (!leaf.children.length) authors.push(leaf);
        }
        for (const el of authors) {
          if (el.closest('dialog,[role=dialog],#hhr-prescription-print-modal') || el.children.length) continue;
          const brief = shortenPerson(el.textContent, true);
          if (brief) label(el, 'data-hhr-author', brief);
        }
        // Round the display only. The original PAM stays in the page.
        for (const pam of main.querySelectorAll('[data-hhr-reading="vital-pam"]')) {
          const value = [...pam.querySelectorAll('p,span')].filter(el => !el.children.length).at(-1) || (!pam.children.length ? pam : null);
          const figure = /^\s*(?:pam\s*:\s*)?(\d+)[.,](\d+)\s*$/i.exec(value?.textContent || '');
          if (!figure) continue;
          const whole = String(Math.round(Number(figure[1] + '.' + figure[2])));
          label(value, 'data-hhr-vital-rounded', /^\s*pam/i.test(value.textContent) ? 'PAM: ' + whole : whole);
        }
        // Balance Hídrico without records says so in two words. Its filter stays for another period.
        const idle = byId(main, 'inputOutputHydricBalanceEntrySection')
          ?.querySelector(':scope > .MuiCard-root > .MuiCardContent-root > p.MuiTypography-root:last-child');
        if (idle && !idle.children.length && /^no se presentan registros de balance h[ií]drico\b/i.test(idle.textContent.trim())) {
          label(idle, 'data-hhr-balance', 'empty');
          const balanceCard = idle.parentElement?.parentElement;
          if (balanceCard?.matches('.MuiCard-root:only-child')) {
            label(balanceCard, 'data-hhr-balance-card', 'empty');
            for (const selectCtrl of balanceCard.querySelectorAll('.MuiFormControl-root')) {
              if (selectCtrl.querySelector('.MuiSelect-select')) label(selectCtrl, 'data-hhr-balance-select', '');
            }
          }
          const filters = idle.parentElement.querySelector(':scope > .MuiStack-root');
          if (filters?.querySelector('button')) nextFold = {stack:filters, sentence:idle};
        }
        // Suppress repeated bylines only across cards that are actually visible.
        const shown = el => Boolean(el) && !el.closest('[hidden],main [aria-hidden=true],dialog,[role=dialog]') &&
          (resolvedVisible?.get(el) ?? el.checkVisibility?.({visibilityProperty:true}) ?? (el.getClientRects().length > 0));
        const daily = [...candidates].find(el => !el.matches('.MuiCardHeader-subheader') && marks.value(el, 'data-hhr-update-label') !== undefined &&
          el.parentElement.querySelector('form input'));
        const labelOf = el => marks.value(el, 'data-hhr-update-label');
        const { select } = globalThis.HhrEloisaMap;
        const note = noteCard?.querySelector(select.evolutionByline);
        const heading = globalThis.HhrEloisaMap.evolutionHeadingOf(noteCard);
        const noteContent = noteCard?.querySelector(':scope > .MuiCardContent-root');
        const noteBody = noteCard && (noteCard.querySelector(select.evolutionCaption) || noteCard.querySelector(select.evolutionStandaloneText));
        const noteEditing = Boolean(noteContent?.querySelector('form,input,textarea,[contenteditable],[role="textbox"]'));
        const noteStamp = note && !note.querySelector('a,button,input,[tabindex]') ? readStamp(note.textContent) : null;
        // Date, hour and author move above the first note in the stack format (DEC-073).
        if (noteContent && noteBody && noteStamp && !noteEditing && heading) {
          label(note, 'data-hhr-evo-header-stamp', '');
          if (!nativeEvoHead) {
            nativeEvoHead = document.createElement('div');
            nativeEvoHead.setAttribute('data-hhr-evo-native-head', '');
            nativeEvoHead.innerHTML = '<h3 class="hhr-evo-day"></h3><header><strong></strong><span></span></header>';
          }
          const exactDate = noteStamp.date.replace(/\//g, '-'), relDay = dayWord(exactDate);
          const dayHeading = relDay === 'hoy' ? 'Hoy · ' + exactDate : relDay === 'ayer' ? 'Ayer · ' + exactDate : exactDate;
          const nursing = heading.nursing || Boolean(globalThis.HhrEloisaMap?.isNursingFicha?.(location));
          const [dayEl, headEl] = nativeEvoHead.children, [roleEl, whenEl] = headEl.children;
          if (dayEl.textContent !== dayHeading) dayEl.textContent = dayHeading;
          const nextRole = evoRoleLabel(noteStamp.role, nursing);
          if (roleEl.textContent !== nextRole) roleEl.textContent = nextRole;
          const nextWhen = [noteStamp.time, noteStamp.author].filter(Boolean).join(' · ');
          if (whenEl.textContent !== nextWhen) whenEl.textContent = nextWhen;
          const fullStamp = exactDate + ' ' + noteStamp.time;
          if (whenEl.title !== fullStamp) whenEl.title = fullStamp;
          if (nativeEvoHead.nextElementSibling !== noteContent) noteContent.before(nativeEvoHead);
        } else clearNativeEvoHead();
        // Read all boxes together. Marking even one adjacent label can invalidate layout.
        const adjacent = validators.filter(({validate}) => resolvedVisible?.get(validate) ?? validate.getClientRects().length);
        const noteMovedVisible = Boolean(daily && note && shown(noteCard) &&
          (marks.value(note, 'data-hhr-evo-header-stamp') !== undefined || note.hasAttribute('data-hhr-evo-duplicate')));
        const repeatNote = daily && (shown(note) || noteMovedVisible) && labelOf(daily) && labelOf(daily) === labelOf(note);
        const visibleBylines = [];
        for (const section of main.querySelectorAll(select.orderSections)) {
          if (!shown(section)) continue;
          const bylines = section.querySelectorAll(select.cardByline);
          visibleBylines.push(bylines.length === 1 && labelOf(bylines[0]) && shown(bylines[0]) ? bylines[0] : null);
        }
        for (const {line} of adjacent) label(line, 'data-hhr-validator-adjacent', '');
        if (repeatNote) label(daily, 'data-hhr-update-repeat', 'note');
        let above = null;
        for (const byline of visibleBylines) {
          // Compare the native text, including seconds and role, as for Reposo and Régimen.
          const text = byline?.textContent.trim().replace(/\s+/g, ' ');
          if (byline && text === above) {
            label(byline, 'data-hhr-update-repeat', 'above');
            if (!source(byline, 'title')) label(byline, 'title', labelOf(byline));
          }
          above = text || null;
        }
        for (const title of main?.querySelectorAll('.MuiCardHeader-title') || []) {
          if (SENTENCE_TITLES.has(title.textContent.trim())) label(title, 'data-hhr-title-case', '');
        }
        // DEC-009: the nursing card keeps its native heading for screen readers, as on the medical round.
        if (heading?.nursing) label(heading.title, 'data-hhr-evo-clinical-title', '');
        const duplicateTitle = noteCard?.querySelector(select.evolutionLeadLabel);
        if (heading && duplicateTitle && !duplicateTitle.children.length &&
            /^(?:evoluci[oó]n|valoraci[oó]n)\s*:?$/i.test(duplicateTitle.textContent.trim()) && noteCard.querySelector(select.evolutionCaption)) {
          label(duplicateTitle, 'data-hhr-evo-lead-label', '');
        }
        for (const paper of document.querySelectorAll('.MuiDialog-paper')) {
          const title = paper.querySelector('.MuiDialogTitle-root, h2');
          const note = /^(?:evoluci[oó]n|valoraci[oó]n)$/i.test(title?.textContent.trim() || '');
          if (note && paper.querySelector('textarea')) label(paper, 'data-hhr-note-dialog', '');
        }
        markDisclosuresIn(main, label, source, true);
      }
      marks.end();
      if (!main) clearNativeEvoHead();
      if (fold && fold.stack !== nextFold?.stack) { fold.clear(); fold = null; }
      if (nextFold) { fold ||= createFold(nextFold.stack); fold.refresh(nextFold.sentence); }
      refreshEntries(main, encounter, arrivalHandled);
      episode = encounter;
      if (watchedMain !== main) {
        watchedMain?.removeEventListener('change', togglesChanged);
        watchedMain?.removeEventListener('hhr:handoff-archived', onSectionMutation);
        watchedMain = main;
        main?.addEventListener('change', togglesChanged);
        main?.addEventListener('hhr:handoff-archived', onSectionMutation);
      }
    };
    const clear = () => { refresh(null); setClickTracking(false); };
    return { refresh, refreshDisclosure, prepareArrival, clear };
  }
  globalThis.HhrFichaReadingLabels = Object.freeze({ create, stamp, readStamp, age, dayWord });
})();
