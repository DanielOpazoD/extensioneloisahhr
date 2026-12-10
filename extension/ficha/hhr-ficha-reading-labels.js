// Visual aliases for native labels. Preserve the DOM text used by Eloísa, assistive tech and print.
(() => {
  'use strict';
  const stampPattern = /^Última actualización:\s*(\d{2}[-/]\d{2}[-/]\d{4})(?:,\s*|\s+)(\d{1,2}:\d{2})(?::\d{2})?\s*(?:,|[-–·])\s*(.+)$/i;
  const roles = ['médic[oa](?:\\s+(?:cirujan[oa]|tratante|especialista))?', 'enfermer[oa]', 'paramédic[oa]', 'kinesiólog[oa]', 'matr[oó]n(?:a)?',
    'nutricionista', 'terapeuta ocupacional', 'fonoaudiólog[oa]', 'psicólog[oa]', 'técnic[oa] de enfermería', 'tens', 'dra?\\.'];
  const role = new RegExp('^(?:' + roles.join('|') + ')(?:\\([oa]\\))?\\s+', 'i');

  const shortName = raw => globalThis.HhrFichaProfessionalName?.short(raw) ?? String(raw).trim().replace(/\s+/g, ' ');
  // The name keeps the spaces Eloísa wrote: they say which of its fields are empty.
  function readStamp(text) {
    const parts = stampPattern.exec(text.replace(/^\s+/, '').replace(/[^\S ]\s*$/, ''));
    if (!parts) return null;
    const roleMatch = role.exec(parts[3]);
    return {
      date: parts[1],
      time: parts[2].padStart(5, '0'),
      role: roleMatch ? roleMatch[0].trim() : '',
      author: shortName(parts[3].replace(role, '')),
    };
  }
  const evoRoleLabel = (rawRole, nursing) => {
    const clean = String(rawRole || '').replace(/\([oa]\)/gi, '').trim();
    if (/^m[eé]dic|^dra?\.$/i.test(clean)) return 'Médico';
    if (/enfermer/i.test(clean)) return 'Enfermería';
    if (clean) return clean[0].toLocaleUpperCase('es') + clean.slice(1);
    return nursing ? 'Enfermería' : 'Médico';
  };
  // One way of saying when (owner, 29-11-2026): today and yesterday in a word, an older day in full. The hospital's
  // day is the one of Pacific/Easter. The exact date stays on hover.
  const hospitalDay = new Intl.DateTimeFormat('es-CL', { timeZone:'Pacific/Easter', day:'2-digit', month:'2-digit', year:'numeric' });
  const dayParts = ms => {
    const out = {};
    for (const { type, value } of hospitalDay.formatToParts(ms)) if (type === 'day' || type === 'month' || type === 'year') out[type] = value;
    return { text: `${out.day}-${out.month}-${out.year}`, utc: Date.UTC(Number(out.year), Number(out.month) - 1, Number(out.day)) };
  };
  let dayCache = { minute: NaN, today: '', todayUtc: NaN, yesterday: '' };
  const hospitalToday = now => {
    const ms = Number(now), minute = Math.floor(ms / 6e4);
    if (dayCache.minute !== minute) { const t = dayParts(ms); dayCache = { minute, today: t.text, todayUtc: t.utc, yesterday: '' }; }
    return dayCache;
  };
  // A date of a table read from the hospital's today (owner, 29-11-2026; DEC-007): «hoy», «ayer», «hace 16 d»; ahead,
  // «mañana», «en 3 d». A date a hundred days or more away keeps its figures: «hace 400 d» says less than the date.
  const DATE_FIGURES = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/;
  function dateAge(text, now = Date.now()) {
    const parts = DATE_FIGURES.exec(text);
    const todayUtc = parts ? hospitalToday(now).todayUtc : NaN;
    if (!Number.isFinite(todayUtc)) return null;
    const days = Math.round((todayUtc - Date.UTC(parts[3], parts[2] - 1, parts[1])) / 864e5);
    if (Math.abs(days) >= 100) return null;
    return days === 0 ? 'hoy' : days === 1 ? 'ayer' : days === -1 ? 'mañana' : days > 0 ? 'hace ' + days + ' d' : 'en ' + -days + ' d';
  }
  function dayWord(date, now = Date.now()) {
    const day = date.replace(/\//g, '-'), cache = hospitalToday(now);
    if (day === cache.today) return 'hoy';
    cache.yesterday ||= dayParts(Number(now) - 864e5).text;
    return day === cache.yesterday ? 'ayer' : day;
  }
  // States that ask for something: a suspended, cancelled or refused order, or one still waiting for its validation.
  const STATE_ATTENTION = /^(?:suspendid|anulad|rechazad|cancelad|pendiente|sin validar)/i;
  // A date (13-11-2026) or an order number (31846) of a table: a name made of figures.
  const FIGURE_NAME = /^(?:\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4,})$/;
  // How long ago, as Eloísa writes it («2 horas», «1 hora», «35 minutos», «3 días», «4h»): «hace 2 h», «hace 35 min», «hace 3 d».
  const ageUnits = { min:'min', minuto:'min', minutos:'min', h:'h', hr:'h', hrs:'h', hora:'h', horas:'h', d:'d', 'día':'d', dia:'d', 'días':'d', dias:'d' };
  function age(text) {
    const parts = /^(?:hace\s+)?(\d+)\s*([a-zíA-ZÍ]+)\.?$/.exec(String(text).trim());
    const unit = parts && ageUnits[parts[2].toLowerCase()];
    return unit ? 'hace ' + Number(parts[1]) + ' ' + unit : null;
  }
  // The byline of a card: its day, its hour and who signed it.
  function stamp(text, now) {
    const read = readStamp(text);
    return read && dayWord(read.date, now) + ' · ' + read.time + ' · ' + read.author;
  }
  // «Enfermera(o) Ana  Rojas Soto» reads «Enfermera(o) Ana Rojas» (keepRole=true) or «Ana Rojas» (keepRole=false).
  function shortenPerson(text, keepRole) {
    const raw = text.replace(/^\s+/, '').replace(/[^\S ]\s*$/, ''), title = role.exec(raw)?.[0] || '';
    const name = raw.slice(title.length);
    if (!name.trim() || /[\d:,;·]/.test(name)) return null;
    const brief = ((keepRole ? title.trim() + ' ' : '') + shortName(name)).trim();
    return brief === raw.trim().replace(/\s+/g, ' ') ? null : brief;
  }
  const shortAuthor = text => shortenPerson(text, true);
  const personOnly = text => shortenPerson(text, false);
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
    { id:'shiftChangeEntrySection', field:'Observación de entrega', placeholder:'Escribir entrega…',
      action:'Agregar a entrega', suffix:'a entrega', open:'Agregar observación' },
    { id:'alertEntrySection', field:'Nueva alerta', placeholder:'Escribir alerta…', action:'Agregar alerta', suffix:'alerta', open:'Agregar alerta' },
  ];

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

  // The last time the person scrolled, pressed or typed anywhere on the page.
  let lastInput = -1;
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    globalThis.addEventListener?.(type, () => { lastInput = performance.now(); }, {capture:true, passive:true});
  }
  // Where the summary scrolls: the page, or a container of the page with a scroll of its own.
  function pageScroller(element) {
    for (let parent = element.closest('main'); parent && parent !== document.body; parent = parent.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
    }
    return document.scrollingElement;
  }

  function createEntry(row, field, action, entry, arriving) {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.setAttribute('data-hhr-entry-open', '');
    opener.textContent = entry.open;
    const generatedId = 'hhr-' + entry.id + '-editor';
    let createdId = false;
    // Focus opens the editor only when it came through the editor: the opener, a field the person
    // could already see, or typing. Eloísa focuses the empty alert field by itself when the summary
    // of a patient opens (measured 26-11-2026); that focus would hold the editor open and take the
    // next keys. A focus that was already there when the editor came back, after a narrow window
    // or a change of view, is the person's.
    let wanted = !arriving && row.contains(document.activeElement);
    const form = field.form;
    const visitControl = () => entry.id === 'alertEntrySection' && form?.querySelector(visitSelector);
    const born = performance.now();
    const update = () => {
      const inside = row.contains(document.activeElement);
      if (!inside) wanted = false;
      const folded = action.disabled && field.value === '' && !wanted && !visitControl()?.checked;
      row.toggleAttribute('data-hhr-entry-folded', folded);
      if (folded && inside) {
        document.activeElement.blur();
        // The page followed that focus, far down Eloísa's own layout, and would stay there once the
        // summary is laid out. Nobody has scrolled, pressed or typed yet: the summary opens at its top.
        if (lastInput < born) {
          const scroller = pageScroller(row);
          if (scroller?.scrollTop) scroller.scrollTop = 0;
        }
      }
      const expanded = String(!folded);
      if (opener.getAttribute('aria-expanded') !== expanded) opener.setAttribute('aria-expanded', expanded);
      // Rayen may restore a draft into the editor while its opener has keyboard focus.
      if (!folded && opener === document.activeElement) field.focus({preventScroll:true});
    };
    const afterBlur = () => queueMicrotask(() => { if (opener.isConnected) update(); });
    const enter = () => {
      if (!row.hasAttribute('data-hhr-entry-folded')) wanted = true;
      update();
    };
    // Eloísa sets a value without an input event: an input event is someone typing.
    const typed = () => {
      if (row.contains(document.activeElement)) wanted = true;
      update();
    };
    function open(event) {
      event.preventDefault();
      event.stopPropagation();
      wanted = true;
      row.removeAttribute('data-hhr-entry-folded');
      field.focus();
      update();
    }
    opener.addEventListener('click', open);
    row.addEventListener('focusin', enter);
    row.addEventListener('focusout', afterBlur);
    row.addEventListener('input', typed);
    function refresh() {
      if (!row.id && !document.getElementById(generatedId)) {
        row.id = generatedId;
        createdId = true;
      }
      if (row.id && opener.getAttribute('aria-controls') !== row.id) opener.setAttribute('aria-controls', row.id);
      if (opener.nextElementSibling !== row) row.before(opener);
      update();
    }
    function clear(restoreFocus) {
      opener.removeEventListener('click', open);
      row.removeEventListener('focusin', enter);
      row.removeEventListener('focusout', afterBlur);
      row.removeEventListener('input', typed);
      row.removeAttribute('data-hhr-entry-folded');
      if (createdId && row.id === generatedId) row.removeAttribute('id');
      if (restoreFocus && opener === document.activeElement && field.isConnected) field.focus();
      opener.remove();
    }
    return { field, action, refresh, clear };
  }

  function entryFields(main, mark, source, editors) {
    for (const destination of entrySections) {
      const section = main.querySelector('#' + destination.id);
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
      if (editors && identified && !section.closest(pendingEntry) && !section.querySelector(pendingEntry) && isolatedEntry(row, field, action, entry)) {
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
  function create() {
    // The forms already seen in this patient's summary: only their first appearance can carry Eloísa's own focus.
    // The alerts and handoffs this view opened, each with the text it had when it was opened. Without the
    // view, those still open are cut again, as Eloísa drew them.
    const opened = new Map();
    let editors = new Map(), episode, watchedMain, arrived = new Set(), fold = null, nativeEvoHead = null;
    const clearNativeEvoHead = () => {
      nativeEvoHead?.remove();
      nativeEvoHead = null;
    };
    // Its marks on Eloísa's nodes, given back as Eloísa had them when a pass no longer gives them (ficha/hhr-ficha-marks.js).
    const marks = globalThis.HhrFichaMarks.owner('reading-labels');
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
      refresh(watchedMain, episode);
      if (toggle.checked) toggle.form?.querySelector('[aria-label="Observación de visita"]:enabled')?.focus({preventScroll:true});
    }
    const sectionWatches = new Map();
    let sectionFrame = 0;
    const clearSectionWatches = () => {
      if (sectionFrame) { cancelAnimationFrame(sectionFrame); sectionFrame = 0; }
      for (const stop of sectionWatches.values()) stop(); sectionWatches.clear();
    };
    const isOwnEntryRecord = r => (r.type === 'attributes' ? /^data-hhr-(?:entry-|resuscitation-state$)/.test(r.attributeName || '')
      : r.type === 'childList' && (r.addedNodes.length + r.removedNodes.length) > 0 &&
        [...r.addedNodes, ...r.removedNodes].every(n => n.nodeType === 1 && n.hasAttribute('data-hhr-entry-open')));
    const onSectionMutation = records => {
      if ((Array.isArray(records) && records.length && records.every(isOwnEntryRecord)) || sectionFrame) return;
      sectionFrame = requestAnimationFrame(() => { sectionFrame = 0; if (watchedMain?.isConnected) refresh(watchedMain, episode); });
    };
    const refresh = (main, encounter) => {
      const desktop = main && globalThis.matchMedia?.('(min-width:1100px)').matches;
      if (!desktop && sectionWatches.size) clearSectionWatches();
      const nextEditors = new Map();
      let nextFold = null;
      marks.begin();
      resuscitationMarks.begin();
      const source = marks.original, label = marks.set;
      if (!main) {
        for (const button of opened.keys()) if (button.isConnected && !button.disabled && /^leer menos$/i.test(button.textContent.trim())) button.click();
      }
      // The passes of the modules that mark the summary (ficha/hhr-ficha-marks.js): what is new since your last visit,
      // the cards that fold… Each on its own; without the view, each gives its marks back.
      globalThis.HhrFichaMarks?.run(main);
      for (const button of opened.keys()) if (!button.isConnected || !main) opened.delete(button);
      if (main) {
        const checkboxLabels = new Set();
        for (const box of main.querySelectorAll('label input[type="checkbox"]')) {
          const control = box.closest('label');
          if (control && main.contains(control)) checkboxLabels.add(control);
        }
        const alertToggles = [];
        for (const control of checkboxLabels) {
          if (control.closest('dialog,[role=dialog],#hhr-prescription-print-modal')) continue;
          const name = control.textContent.trim();
          if (/^mostrar suspendidos$/i.test(name)) {
            label(control, 'data-hhr-reading-toggle', 'suspended');
            // The filter is drawn as an icon: its words are its name, and what the pointer reads over it.
            if (!control.hasAttribute('title') || control.title === name) label(control, 'title', name);
          }
          else if (control.closest('#alertEntrySection') && /^(?:no reanimación|gestión de visitas)$/i.test(name)) {
            label(control, 'data-hhr-reading-toggle', 'alert');
            alertToggles.push(control);
            if (/^gestión de visitas$/i.test(name)) label(control, 'data-hhr-visits-toggle', '');
            const boxes = control.querySelectorAll('input[type="checkbox"]');
            if (/^no reanimación$/i.test(name) && boxes.length === 1) {
              label(control, 'data-hhr-resuscitation-toggle', '');
              resuscitationMarks.set(control, 'data-hhr-resuscitation-state', resuscitationState(boxes[0]));
            }
          }
        }
        for (const toggle of alertToggles) {
          const stack = toggle.parentElement;
          if (stack?.matches('.MuiStack-root') && toggle.nextElementSibling && alertToggles.includes(toggle.nextElementSibling)) {
            label(stack, 'data-hhr-alert-toggles', '');
          }
          const content = toggle.closest('#alertEntrySection > .MuiCard-root > .MuiCardContent-root');
          if (content && content.children.length >= 2 && content.firstElementChild?.matches('.MuiBox-root') &&
              content.firstElementChild.nextElementSibling === content.lastElementChild &&
              content.lastElementChild.contains(toggle)) {
            label(content, 'data-hhr-alert-split', '');
          }
        }
        for (const box of main.querySelectorAll('#alertEntrySection .MuiCardContent-root > .MuiBox-root')) {
          if (box.querySelector(':scope > .MuiStack-root .MuiIconButton-sizeSmall')) label(box, 'data-hhr-alert-list', '');
        }
        entryFields(main, label, source, desktop ? nextEditors : null);
        for (const row of nextEditors.keys()) {
          const card = row.closest('#shiftChangeEntrySection > .MuiCard-root, #alertEntrySection > .MuiCard-root');
          if (card?.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title')) label(card, 'data-hhr-entry-card', '');
        }
        // «Imprimir selección (n órdenes)», over the table of exam requests: the owner asked for the summary
        // without it. Each order keeps its own print action in its row.
        for (const button of main.querySelectorAll('#diagnosisTestEntrySection .MuiCardContent-root button')) {
          const printsSelection = /^imprimir selecci[oó]n\b/i.test(button.textContent.trim());
          if (!button.closest('table,dialog,[role=dialog]') && printsSelection) {
            label(button, 'data-hhr-print-selection', '');
            const wrap = button.parentElement;
            if (wrap?.matches('.MuiBox-root') && wrap.childElementCount === 1) label(wrap, 'data-hhr-print-selection-wrap', '');
          }
        }
        // Each print says what it prints, in one look: an icon and its words (read on the page 27-11-2026).
        // Eloísa names the icon of the daily row only «Imprimir»: it prints the report of the evolution.
        // The one at the end of Fármacos prints the recetón. Their own names stay theirs.
        const iconName = button => (button.getAttribute('aria-label') ||
          button.querySelector(':scope > svg[aria-label]')?.getAttribute('aria-label') || '').trim();
        const svgPath = svg => svg?.querySelector('path')?.getAttribute('d') || '';
        const isPrintSvg = svg => Boolean(svg && (svg.dataset.testid === 'LocalPrintshopRoundedIcon' ||
          /^M18 7V4c0-\.55/.test(svgPath(svg)) || /^imprimir(?:\s+recet[oó]n)?$/i.test((svg.getAttribute('aria-label') || '').trim())));
        const isMoreVertSvg = svg => Boolean(svg && (/^MoreVert/.test(svg.dataset.testid || '') || /^M12 8c1\.1 0 2-\.9 2-2/.test(svgPath(svg))));
        const printed = button => button?.matches('button.MuiIconButton-root') && !button.textContent.trim() &&
          isPrintSvg(button.querySelector(':scope > svg'));
        const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
        const dailyPrint = [...main.querySelectorAll(`:is(${GRID_ITEM}) > .MuiStack-root > .MuiDivider-vertical + button:last-child`)]
          .find(button => button.parentElement?.querySelector(':scope > form :is(input,.MuiPickersTextField-root)')) || null;
        if (printed(dailyPrint) && /^imprimir$/i.test(iconName(dailyPrint))) {
          label(dailyPrint, 'data-hhr-print-caption', 'Evolución');
          if (dailyPrint.previousElementSibling?.matches('.MuiDivider-vertical')) {
            label(dailyPrint.previousElementSibling, 'data-hhr-print-caption-sep', 'Evolución');
          }
        }
        for (const button of main.querySelectorAll('#medicationEntrySection .MuiCardHeader-action > .MuiStack-root > button')) {
          if (printed(button) && /^imprimir recet[oó]n$/i.test(iconName(button))) label(button, 'data-hhr-print-caption', 'Imprimir recetón');
        }
        // Every icon says its name when the pointer rests on it (owner, 29-11-2026). Eloísa names most of them on the
        // drawing («Suspender», «Validar», «Ver notas», «Archivar», read on saved pages 29-11-2026), where a pointer
        // shows nothing; its ⋮ has no name. A button that already has a title or its own name, or that shows its words
        // (a print with its caption), keeps it.
        for (const button of main.querySelectorAll('button.MuiIconButton-root:not([data-hhr-print-caption])')) {
          const apart = 'dialog,[role=dialog],#hhr-prescription-print-modal,[data-hhr-evo-toolbar],[data-hhr-round="print"]';
          if (button.closest(apart) || button.textContent.trim() ||
              button.hasAttribute('aria-label') || (source(button, 'title') ?? '') !== '') continue;
          const svg = button.querySelector(':scope > svg');
          const name = (svg?.getAttribute('aria-label') || (isMoreVertSvg(svg) ? 'Más opciones' : '')).trim();
          if (name) label(button, 'title', name);
        }
        const candidates = main.querySelectorAll(`.MuiCardHeader-subheader, :is(${GRID_ITEM}) > p.MuiTypography-body2`);
        for (const el of candidates) {
          if (el.closest('dialog,[role=dialog],#hhr-prescription-print-modal') ||
              el.querySelector('a,button,input,[tabindex]') || (!el.matches('.MuiCardHeader-subheader') && el.closest('.MuiCard-root'))) continue;
          const read = readStamp(el.textContent);
          if (!read) continue;
          // The diagnosis says who confirmed it and on which day: the owner asked for it without the hour.
          const day = dayWord(read.date);
          label(el, 'data-hhr-update-label', el.closest('#diagnosisEntrySection') ? day + ' · ' + read.author : day + ' · ' + read.time + ' · ' + read.author);
          if (el.parentElement?.matches('.MuiCardHeader-content')) label(el.parentElement, 'data-hhr-has-update-label', '');
          if (el.parentElement?.matches(GRID_ITEM) && el.parentElement.querySelector('input,.MuiPickersTextField-root') &&
              el.parentElement.querySelector('button')) {
            label(el.parentElement, 'data-hhr-daily-row-item', '');
          }
          if (day !== read.date && !source(el, 'title')) label(el, 'title', read.date + ' ' + read.time);
        }
        // A state reads as one tag in every table (owner, 29-11-2026): Eloísa writes it as a word in some columns and as
        // a select in others. Warm colours mark attention, and green marks a completed procedure.
        // The select keeps its menu; the word, its node.
        for (const table of main.querySelectorAll('[id$="EntrySection"] table')) {
          if (table.closest('dialog,[role=dialog],#hhr-prescription-print-modal')) continue;
          const procedures = table.closest('#procedureEntrySection');
          const heads = [...(table.tHead?.rows[0]?.cells || [])];
          const columns = heads.flatMap((cell, at) => /^estado(?: orden)?$/i.test(cell.textContent.trim()) ? [at] : []);
          // Solicitud de examen says the state twice, «Estado Orden» and «Estado» (read on the page 29-11-2026): the
          // owner keeps only the first (29-11-2026). The second column stays in the page, not drawn.
          const headed = pattern => heads.findIndex(cell => pattern.test(cell.textContent.trim()));
          const repeated = headed(/^estado orden$/i) >= 0 ? headed(/^estado$/i) : -1;
          if (repeated >= 0 && table.closest('#diagnosisTestEntrySection')) {
            label(heads[repeated], 'data-hhr-column-repeat', '');
            for (const row of table.tBodies[0]?.rows || []) if (row.cells.length === heads.length) label(row.cells[repeated], 'data-hhr-column-repeat', '');
          }
          // A date or an order number is a name, not a quantity: it reads with its own widths (hhr-ficha-themes.css).
          for (const row of table.tBodies[0]?.rows || []) for (const cell of row.cells) {
            let leaf = cell;
            while (leaf.children.length === 1) leaf = leaf.firstElementChild;
            const figures = leaf.children.length ? '' : leaf.textContent.trim();
            if (!FIGURE_NAME.test(figures)) continue;
            label(leaf, 'data-hhr-figure', '');
            // A date says how long ago, with the date itself on hover (DEC-007).
            const said = dateAge(figures);
            if (!said) continue;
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
        // Fármacos without a validation says «Tratamiento sin validar» (hhr-ficha-themes.css): a state that asks for attention.
        for (const line of main.querySelectorAll('[data-hhr-reading="order-validator"]')) {
          const value = line.lastElementChild;
          if (value?.matches('.MuiTypography-root:empty')) label(line, 'data-hhr-validator-empty', '');
          if (line.children.length <= 1 || !value || value.textContent.trim()) continue;
          label(line, 'data-hhr-state', 'attention');
          const validate = line.closest('[data-hhr-reading="orders"]')?.querySelector('[data-hhr-reading="order-validate"]');
          if (validate?.getClientRects().length) label(line, 'data-hhr-validator-adjacent', '');
        }
        for (const [sel, attr, pick] of [
          ['td .MuiInputBase-root .MuiSelect-select', 'data-hhr-select-input', el => el.closest('.MuiInputBase-root')],
          ['td .MuiInputBase-root [role="combobox"]', 'data-hhr-combo-input', el => el.closest('.MuiInputBase-root')],
          ['#invasiveDeviceEntrySection td', 'data-hhr-caption-cell',
            el => (el.childElementCount === 1 && el.firstElementChild.matches('.MuiTypography-caption') ? el : null)],
          ['.MuiFormControl-root', 'data-hhr-daily-field',
            el => (!el.closest('dialog,[role=dialog]') && el.querySelector(':scope > .MuiInputLabel-root') ? el : null)],
          [`.MuiCardHeader-action :is(.MuiButton-contained,.MuiButton-outlined), :is(${GRID_ITEM}) form .MuiButton-root`,
            'data-hhr-text-button', el => (!el.closest('dialog,[role=dialog]') && !el.querySelector('svg') ? el : null)],
        ]) {
          for (const node of main.querySelectorAll(sel)) { const target = pick(node); if (target) label(target, attr, ''); }
        }
        const iconKind = globalThis.HhrSharedUtils?.materialIconKind;
        for (const svg of iconKind ? main.querySelectorAll('svg') : []) {
          if (svg.closest('dialog,[role=dialog]')) continue;
          const kind = iconKind(svg);
          if (kind === 'print' || kind === 'archive' || kind === 'cancel' || kind === 'notes' || kind === 'note-add') label(svg, 'data-hhr-icon-kind', kind);
          if (kind === 'notes' && svg.parentElement?.matches('td button')) label(svg.parentElement, 'data-hhr-note-icon-btn', '');
        }
        // An alert and an observation of the handoff are one row of Eloísa (read on saved pages 29-11-2026): who wrote it
        // and the message, then how long ago and the archive action. Both read as one row (owner, 29-11-2026).
        const entryRows = [];
        for (const row of main.querySelectorAll(':is(#alertEntrySection,#shiftChangeEntrySection) .MuiCardContent-root > .MuiBox-root > .MuiStack-root')) {
          const [said, when] = row.children;
          const shaped = row.children.length === 2 && said.matches('.MuiStack-root') && when.matches('.MuiStack-root') &&
            said.children.length === 2 && said.firstElementChild.matches('p.MuiTypography-body2') &&
            said.lastElementChild.matches('div') && said.lastElementChild.querySelector(':scope > .MuiTypography-body2') &&
            when.children.length === 2 && when.firstElementChild.matches('.MuiTypography-caption') &&
            when.lastElementChild.matches('.MuiStack-root') && when.lastElementChild.querySelector(':scope > button.MuiIconButton-sizeSmall:only-child');
          if (!shaped || row.closest('dialog,[role=dialog]')) continue;
          label(row, 'data-hhr-entry-row', '');
          entryRows.push(row);
          // A card with entries carries its flag beside its title (hhr-ficha-reading-labels.css).
          const card = row.closest('[id$="EntrySection"] > .MuiCard-root');
          if (card) label(card, 'data-hhr-entries', '');
        }
        const handoff = main.querySelector('#shiftChangeObservation');
        const list = handoff?.querySelector(':scope > .MuiCardContent-root > .MuiBox-root:first-child');
        const formOnly = handoff?.querySelector(':scope > .MuiCardContent-root > .MuiStack-root:only-child > form:only-child');
        if ((formOnly || (list && !list.childElementCount && !list.textContent.trim())) && !handoff.querySelector(pendingEntry)) {
          label(handoff, 'data-hhr-empty-handoff', '');
        }
        // An entry says how long ago it was written in the words of every age of the ficha.
        for (const row of entryRows) {
          const caption = row.lastElementChild.firstElementChild;
          const said = !caption.children.length && age(caption.textContent);
          if (said) label(caption, 'data-hhr-age', said);
        }
        // Who wrote an entry and who asked for a prescription read as a first name and a first surname.
        const authors = entryRows.map(row => row.firstElementChild.firstElementChild);
        for (const cell of main.querySelectorAll('td[data-hhr-reading="order-requester"]')) {
          let leaf = cell;
          const ownText = node => [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
          while (leaf.children.length === 1 && !ownText(leaf)) leaf = leaf.firstElementChild;
          if (!leaf.children.length) authors.push(leaf);
        }
        for (const el of authors) {
          if (el.closest('dialog,[role=dialog],#hhr-prescription-print-modal') || el.children.length) continue;
          // An entry reads who wrote it, without the role: the owner asked for a name and a surname.
          const brief = el.closest('[data-hhr-entry-row]') ? personOnly(el.textContent) : shortAuthor(el.textContent);
          if (brief) label(el, 'data-hhr-author', brief);
        }
        // PAM is a mean: Eloísa writes it with two decimals (read on the page 27-11-2026). It reads as a
        // whole number, as the pressure beside it; Eloísa's figure stays in the page.
        for (const pam of main.querySelectorAll('[data-hhr-reading="vital-pam"]')) {
          const value = [...pam.querySelectorAll('p,span')].filter(el => !el.children.length).at(-1) || (!pam.children.length ? pam : null);
          const figure = /^\s*(?:pam\s*:\s*)?(\d+)[.,](\d+)\s*$/i.exec(value?.textContent || '');
          if (!figure) continue;
          const whole = String(Math.round(Number(figure[1] + '.' + figure[2])));
          label(value, 'data-hhr-vital-rounded', /^\s*pam/i.test(value.textContent) ? 'PAM: ' + whole : whole);
        }
        // Balance Hídrico without records says so in two words. Its filter stays for another period.
        const idle = main.querySelector('#inputOutputHydricBalanceEntrySection > .MuiCard-root > .MuiCardContent-root > p.MuiTypography-root:last-child');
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
        // Say a byline once. The daily row repeats the note's own, and the three
        // prescription cards often carry the byline of the card just above.
        // «Above» means painted above: a copy hidden by its own styles is not a card the reader can see.
        const shown = el => Boolean(el) && !el.closest('[hidden],main [aria-hidden=true],dialog,[role=dialog]') &&
          (typeof el.checkVisibility === 'function' ? el.checkVisibility({visibilityProperty:true}) : el.getClientRects().length > 0);
        const daily = [...candidates].find(el => !el.matches('.MuiCardHeader-subheader') && marks.value(el, 'data-hhr-update-label') !== undefined &&
          el.parentElement.querySelector('form input'));
        const note = main.querySelector('#evolution > .MuiCardHeader-root .MuiCardHeader-subheader');
        const labelOf = el => marks.value(el, 'data-hhr-update-label');
        const { select } = globalThis.HhrEloisaMap;
        const noteCard = main.querySelector(select.evolutionCard);
        const noteTitle = noteCard?.querySelector(select.cardTitle);
        const titleText = noteTitle?.textContent.trim() || '';
        const noteContent = noteCard?.querySelector(':scope > .MuiCardContent-root');
        const noteBody = noteCard && (noteCard.querySelector(select.evolutionCaption) || noteCard.querySelector(select.evolutionStandaloneText));
        const noteEditing = Boolean(noteContent?.querySelector('form,input,textarea,[contenteditable],[role="textbox"]'));
        const noteStamp = note && !note.querySelector('a,button,input,[tabindex]') ? readStamp(note.textContent) : null;
        // Title reads «Evolución» alone; date, hour and author move above the first note in the stack format (DEC-073).
        if (noteContent && noteBody && noteStamp && !noteEditing && /^(?:evoluci[oó]n|valoraci[oó]n)$/i.test(titleText)) {
          label(note, 'data-hhr-evo-header-stamp', '');
          if (!nativeEvoHead) {
            nativeEvoHead = document.createElement('div');
            nativeEvoHead.setAttribute('data-hhr-evo-native-head', '');
            nativeEvoHead.innerHTML = '<h3 class="hhr-evo-day"></h3><header><strong></strong><span></span></header>';
          }
          const exactDate = noteStamp.date.replace(/\//g, '-'), relDay = dayWord(exactDate);
          const dayHeading = relDay === 'hoy' ? 'Hoy · ' + exactDate : relDay === 'ayer' ? 'Ayer · ' + exactDate : exactDate;
          const nursing = /^valoraci[oó]n$/i.test(titleText) || Boolean(globalThis.HhrEloisaMap?.isNursingFicha?.(location));
          const [dayEl, headEl] = nativeEvoHead.children, [roleEl, whenEl] = headEl.children;
          const setText = (el, val) => { if (el.textContent !== val) el.textContent = val; };
          setText(dayEl, dayHeading);
          setText(roleEl, evoRoleLabel(noteStamp.role, nursing));
          setText(whenEl, [noteStamp.time, noteStamp.author].filter(Boolean).join(' · '));
          const fullStamp = exactDate + ' ' + noteStamp.time;
          if (whenEl.title !== fullStamp) whenEl.title = fullStamp;
          if (nativeEvoHead.nextElementSibling !== noteContent) noteContent.before(nativeEvoHead);
        } else {
          clearNativeEvoHead();
        }
        const noteMovedVisible = Boolean(note && shown(noteCard) &&
          (marks.value(note, 'data-hhr-evo-header-stamp') !== undefined || note.hasAttribute('data-hhr-evo-duplicate')));
        if (daily && (shown(note) || noteMovedVisible) && labelOf(daily) && labelOf(daily) === labelOf(note)) {
          label(daily, 'data-hhr-update-repeat', 'note');
        }
        let above = null;
        for (const section of main.querySelectorAll('#medicationEntrySection,#freeIndicationEntrySection,#procedureOrderEntrySection')) {
          if (!shown(section)) continue;
          const bylines = section.querySelectorAll('.MuiCardHeader-subheader');
          const byline = bylines.length === 1 && labelOf(bylines[0]) && shown(bylines[0]) ? bylines[0] : null;
          // Compare the native text, including seconds and role, as for Reposo and Régimen.
          const text = byline?.textContent.trim().replace(/\s+/g, ' ');
          if (byline && text === above) {
            label(byline, 'data-hhr-update-repeat', 'above');
            if (!source(byline, 'title')) label(byline, 'title', labelOf(byline));
          }
          above = text || null;
        }
        // One case for the names of the summary (owner, 29-11-2026): Eloísa capitalizes some words inside a few
        // titles. Those, by name, read in sentence case; an acronym (RAM, GES) is never among them.
        for (const title of main?.querySelectorAll('.MuiCardHeader-title') || []) {
          if (SENTENCE_TITLES.has(title.textContent.trim())) label(title, 'data-hhr-title-case', '');
        }
        // Gestión de cuidados titles the nurse's note «Valoración»; it reads «Evolución», as in the medical ficha
        // (owner, 29-11-2026). Only the card: Eloísa's word stays in the page for a screen reader.
        if (/^valoraci[oó]n$/i.test(titleText)) label(noteTitle, 'data-hhr-title-words', 'Evolución');
        const duplicateTitle = noteCard?.querySelector(select.evolutionLeadLabel);
        if (/^(?:evoluci[oó]n|valoraci[oó]n)$/i.test(titleText) && duplicateTitle && !duplicateTitle.children.length &&
            /^(?:evoluci[oó]n|valoraci[oó]n)\s*:?$/i.test(duplicateTitle.textContent.trim()) && noteCard.querySelector(select.evolutionCaption)) {
          label(duplicateTitle, 'data-hhr-evo-lead-label', '');
        }
        // The editor of an evolution (Evolución, or Valoración in Gestión de cuidados) reads at the size of the ficha.
        for (const paper of document.querySelectorAll('.MuiDialog-paper')) {
          const title = paper.querySelector('.MuiDialogTitle-root, h2');
          const note = /^(?:evoluci[oó]n|valoraci[oó]n)$/i.test(title?.textContent.trim() || '');
          if (note && paper.querySelector('textarea')) label(paper, 'data-hhr-note-dialog', '');
        }
        for (const button of main.querySelectorAll('.MuiCardContent-root button')) {
          if (button.closest('dialog,[role=dialog],#hhr-prescription-print-modal')) continue;
          const text = button.textContent.trim().toLowerCase();
          if (text === 'leer más' || text === 'leer menos') {
            // An alert and a handoff are read whole (the owner asked, 27-11-2026): Eloísa's own «Leer más»
            // opens each once, for the text it cuts, and its way back is not drawn.
            // So is a diagnosis (owner, 28-11-2026): the whole of it, without its arrow. And an indication of Indicaciones
            // libres or of Fármacos (owner, 29-11-2026: «muestra todo el texto completo», no «Ver más»).
            const whole = button.closest('#alertEntrySection,#shiftChangeEntrySection,#diagnosisEntrySection,' +
              '#freeIndicationEntrySection,#medicationEntrySection,#dilutionEntrySection');
            const cut = button.parentElement?.parentElement?.textContent.trim();
            if (whole && text === 'leer más' && !button.disabled && opened.get(button) !== cut) {
              opened.set(button, cut);
              button.click();
            }
            // Once open, should Eloísa cut it again (a new read of the list), it is opened again.
            if (whole && text === 'leer menos' && opened.has(button)) opened.set(button, null);
            const disclosureKind = text === 'leer más' ? 'more' : whole ? 'whole' : 'less';
            label(button, 'data-hhr-note-disclosure', disclosureKind);
            if (button.closest(
              '#procedureEntrySection td,#diagnosisTestEntrySection td,#procedureOrderEntrySection td,' +
              '#referralRequestEntrySection td,#operationTheaterRequestEntrySection td,' +
              '#invasiveDeviceEntrySection td,#allergyEntrySection td,#ramEntrySection td'
            ) && !source(button, 'title')) {
              label(button, 'title', disclosureKind === 'more' ? 'Ver más' : 'Ver menos');
            }
            const box = button.parentElement;
            if (box?.matches('.MuiBox-root') && box.childElementCount === 1) {
              label(box, 'data-hhr-disclosure-box', disclosureKind);
              if (box.parentElement?.matches('.MuiBox-root')) {
                label(box.parentElement, 'data-hhr-disclosure-host', disclosureKind);
              }
            }
          }
        }
      }
      marks.end();
      resuscitationMarks.end();
      if (!main) clearNativeEvoHead();
      if (fold && fold.stack !== nextFold?.stack) { fold.clear(); fold = null; }
      if (nextFold) { fold ||= createFold(nextFold.stack); fold.refresh(nextFold.sentence); }
      for (const [row, editor] of editors) {
        const nextEditor = nextEditors.get(row);
        if (episode === encounter && editor.field === nextEditor?.field && editor.action === nextEditor.action) continue;
        editor.clear(!main || episode === encounter);
        editors.delete(row);
      }
      if (episode !== encounter) { arrived = new Set(); openedAt = performance.now(); seenFields = new WeakSet(); }
      // Below the desk the alert field is not folded, and Eloísa still focuses it as the summary opens: the
      // page followed it far down (seen at 1024 px, 27-11-2026). On a field's first appearance for this patient,
      // with nobody having scrolled, pressed or typed, the summary opens at its top, as on the desk. A field
      // seen before keeps the focus of whoever had it.
      const entryInputs = ':is(#alertEntrySection,#shiftChangeEntrySection) :is(textarea,input:not([type="checkbox"]))';
      for (const field of main?.querySelectorAll(entryInputs) || []) {
        const first = !seenFields.has(field);
        seenFields.add(field);
        if (!first || field !== document.activeElement || lastInput >= openedAt || field.value) continue;
        field.blur();
        const scroller = pageScroller(field);
        if (scroller?.scrollTop) scroller.scrollTop = 0;
      }
      for (const [row, {field, action, entry}] of nextEditors) {
        if (!editors.has(row)) { editors.set(row, createEntry(row, field, action, entry, !arrived.has(entry.id))); arrived.add(entry.id); }
        editors.get(row).refresh();
      }
      episode = encounter;
      if (watchedMain !== main) {
        watchedMain?.removeEventListener('change', togglesChanged); watchedMain = main; main?.addEventListener('change', togglesChanged);
      }
      const nextSections = new Set();
      if (desktop) for (const {id} of entrySections) { const s = main.querySelector('#' + id); if (s) nextSections.add(s); }
      for (const [s, stop] of sectionWatches) if (!nextSections.has(s)) { stop(); sectionWatches.delete(s); }
      const filter = ['hidden', 'aria-hidden', 'aria-expanded', 'aria-checked', 'disabled'];
      const opts = { subtree: true, childList: true, attributes: true, characterData: true, attributeFilter: filter };
      const watch = globalThis.HhrDomObserverHub?.watchElement;
      const observeFallback = el => { const o = new MutationObserver(onSectionMutation); o.observe(el, opts); return () => o.disconnect(); };
      for (const s of nextSections) if (!sectionWatches.has(s)) sectionWatches.set(s, watch ? watch(s, onSectionMutation, opts) : observeFallback(s));
    };
    return { refresh, clear:() => refresh(null) };
  }
  globalThis.HhrFichaReadingLabels = Object.freeze({ create, stamp, age, dayWord });
})();
