// Filter the existing timeline in memory, scoped to the active encounter and tab.
(() => {
  'use strict';
  const filtered = 'data-hhr-evolution-filtered';
  const text = el => el?.textContent.trim().replace(/\s+/g, ' ') || '';
  const unknown = Symbol('unidentified author');
  const profession = new RegExp('^(?:' + [
    'm[eé]dic[oa](?:\\s+(?:cirujan[oa]|especialista|tratante))?',
    'enfermer[oa](?:\\([oa]\\))?',
    'kinesi[oó]log[oa]', 'param[eé]dic[oa]', 'nutricionista', 'matr[oó]n(?:a)?',
    't[eé]cnic[oa](?: de enfermer[ií]a)?', 'tens', 'terapeuta ocupacional',
    'fonoaudi[oó]log[oa]', 'psic[oó]log[oa]', 'asistente social',
    'trabajador(?:a)? social', 'qu[ií]mic[oa] farmac[eé]utic[oa]',
  ].join('|') + ')$', 'i');
  const isProfession = label => profession.test(label.replace(/\([oa]\)/gi, ''));
  const interactive = 'button,a[href],input,select,textarea,[role="button"],[tabindex],[contenteditable="true"]';
  // The compact toolbar lends the header's children to the card grid, leaving the header without a box.
  function rendered(el) {
    while (el?.parentElement && getComputedStyle(el).display === 'contents') el = el.parentElement;
    return el.getClientRects().length > 0;
  }
  function author(header) {
    const title = header.querySelector('.MuiCardHeader-title');
    const sub = header.querySelector('.MuiCardHeader-subheader');
    for (const [role, byline] of [[title, sub], [sub, title]]) {
      const name = text(byline);
      if (name && !isProfession(name) && isProfession(text(role))) {
        const hideRole = !role.matches(interactive) && !role.querySelector(interactive);
        return { name, brief: globalThis.HhrFichaProfessionalName?.short(byline.textContent) || name, role: hideRole ? role : null };
      }
    }
    return { name: unknown, role: null };
  }
  const button = (label, className) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = className;
    el.textContent = label;
    return el;
  };
  function hasNoteToolbar(card) {
    // Only the read-only note, followed by its own row of icon buttons.
    // Leave unfamiliar structures and in-place editors in their native layout.
    // The stack of earlier notes the view puts after the content (ficha/hhr-ficha-evolution-stack.js) is not Eloísa's.
    const own = card?.matches('.MuiCard-root')
      ? [...card.children].filter(el => !el.matches('[data-hhr-evo-stack],[data-hhr-evo-native-head]'))
      : [];
    if (own.length !== 2 || !own[0].matches('.MuiCardHeader-root') || !own[1].matches('.MuiCardContent-root')) return false;
    const iconButton = el => el.matches('button') && text(el).length <= 1;
    const headButtons = own[0].querySelectorAll('.MuiCardHeader-action button:not(.hhr-evo-entry)');
    if (![...headButtons].every(iconButton)) return false;
    // In the ficha opened from Gestión de cuidados a paragraph, «Evolución:», names the note before it.
    const [label, ...rest] = own[1].children;
    const named = rest.length === 1 && label.matches('p.MuiTypography-root') && !label.children.length && /^evoluci[oó]n:?$/i.test(text(label));
    const stack = named ? rest[0] : rest.length ? null : label;
    if (!stack?.matches('div.MuiStack-root') || stack.children.length !== 2 ||
        !stack.firstElementChild.matches('div.MuiStack-root') ||
        (!stack.firstElementChild.matches(':empty') &&
          !stack.firstElementChild.querySelector(':scope > .MuiBox-root > .MuiTypography-caption, .MuiSkeleton-root')) ||
        stack.querySelector('form,input,textarea,[contenteditable],[role="textbox"]')) return false;
    const tools = stack.lastElementChild.querySelector(':scope > div.MuiStack-root:only-child');
    if (!stack.lastElementChild.matches('div.MuiStack-root') || !tools?.querySelector(':scope > button')) return false;
    return [...tools.children].every(el => el.matches('.hhr-checklist-launcher') || iconButton(el));
  }
  // Eloísa names its icon buttons on the svg («Enmendar», «Ver enmendados»). A caption is always
  // that native word: an action without a native name keeps its icon and gets no caption.
  const plain = globalThis.HhrSharedUtils.foldLower;
  // A tooltip this reader wrote repeats a name. It is not one.
  const ownHint = button => button.hasAttribute('data-hhr-evo-hint') && button.title === button.getAttribute('data-hhr-evo-hint');
  const nativeName = button => (button.getAttribute('aria-label') || (ownHint(button) ? '' : button.title) ||
    button.querySelector('svg[aria-label]')?.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  // The kind only chooses the icon of the family. The list goes before its verb.
  const toolKinds = [
    ['amended', /^(?:ver )?(?:enmendad[oa]s|enmendamientos|enmiendas)\b/],
    ['amend', /^enmendar\b/],
    ['edit', /^editar\b/],
    ['write', /^(?:nueva|nuevo|crear|redactar|agregar|anadir|escribir|ingresar|registrar)\b/],
  ];
  const isMoreVertSvg = svg => globalThis.HhrSharedUtils?.materialIconKind?.(svg) === 'more';
  function toolAction(button, inHeader) {
    const name = nativeName(button);
    if (inHeader) {
      return isMoreVertSvg(button.querySelector('svg')) || /\b(?:opciones|menu)\b/.test(plain(name))
        ? {kind:'more', caption:'', name:name || 'Más opciones'} : null;
    }
    const kind = toolKinds.find(([, pattern]) => pattern.test(plain(name)))?.[0];
    if (!kind) return null;
    const words = name.replace(/^ver\s+/i, '').replace(/\s+(?:de\s+(?:la\s+)?)?(?:evoluci[oó]n|nota)$/i, '');
    const caption = words.charAt(0).toUpperCase() + words.slice(1);
    return {kind, caption:caption.length <= 14 ? caption : '', name};
  }
  function toolActions(card) {
    const actions = new Map();
    if (!card) return actions;
    const tools = card.querySelectorAll(':scope > .MuiCardContent-root > .MuiStack-root > :last-child > .MuiStack-root > button');
    const header = card.querySelectorAll(':scope > .MuiCardHeader-root > .MuiCardHeader-action button:not(.hhr-evo-entry)');
    for (const [buttons, inHeader] of [[header, true], [tools, false]]) {
      for (const button of buttons) {
        const action = toolAction(button, inHeader);
        if (action) actions.set(button, action);
      }
    }
    return actions;
  }
  function readCards(timeline) {
    const cards = new Map();
    for (const card of timeline?.querySelectorAll(':scope > .MuiBox-root > .MuiCard-root') || []) {
      const header = card.querySelector(':scope > .MuiCardHeader-root');
      // Eloísa writes the category as the first paragraph of the content, or of its only stack.
      const category = card.querySelector(':scope > .MuiCardContent-root > p.MuiTypography-root:first-child, ' +
        ':scope > .MuiCardContent-root > div.MuiStack-root:only-child > p.MuiTypography-root:first-child');
      if (!header || !category || category.children.length) continue;
      const kind = text(category);
      if (!kind) continue;
      const note = /^evoluci[oó]n(?: de enfermer[ií]a| m[eé]dica)?$/i.test(kind);
      cards.set(card, note ? { note, ...author(header) } : { note });
    }
    return cards;
  }
  // With `readNotes`, the button on the Resumen opens the evolutions of every profession in place.
  // Without it, or in Historial, it filters the timeline Eloísa has drawn, as it always did.
  function create({ readNotes } = {}) {
    const entry = button('Ver evoluciones', 'hhr-evo-entry');
    entry.title = entry.textContent;
    entry.setAttribute('aria-label', entry.textContent);
    // Printing the evolution belongs to its card: Eloísa puts the icon in the daily row, named only
    // «Imprimir» (it prints Reporte_Evolucion_Paciente, read on the page 27-11-2026). This button, beside
    // «Ver evoluciones», presses Eloísa's own icon; the icon stays in the page, out of sight.
    const print = button('', 'hhr-evo-print');
    print.setAttribute('aria-label', 'Imprimir evolución');
    print.title = 'Imprimir evolución';
    const dailyPrint = () => document.querySelector('[data-hhr-print-caption="Evolución"]');
    print.addEventListener('click', () => { const native = dailyPrint(); if (native && !native.disabled) native.click(); });
    const bar = document.createElement('div');
    bar.className = 'hhr-evo-filters';
    const group = document.createElement('div');
    group.className = 'hhr-evo-authors';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Evoluciones por profesional');
    const message = document.createElement('span');
    message.setAttribute('role', 'status');
    const back = button('Historial completo', 'hhr-evo-back');
    bar.append(group, message, back);
    let episode = null;
    let historyTab = null;
    let viewing = false;
    let wasHistory = false;
    let focusOnOpen = false;
    let selected = '';
    let previous = new Map();
    let authorButtons = new Map();
    let toolbarCard = null;
    let watchedSection, stopWatching;
    let headerGrid = null;
    let toolMarks = new Map();
    let hiddenTools = [];
    let tuckedRow = null;
    let moreBox = null;
    let filteredBoxes = new Set();
    let noCardBoxes = new Set();
    function releaseTool(button) {
      button.removeAttribute('data-hhr-evo-action');
      button.removeAttribute('data-hhr-evo-caption');
      // Only remove the hint this reader added, and only while it is still intact.
      const hint = button.getAttribute('data-hhr-evo-hint');
      if (hint === null) return;
      if (button.title === hint) button.removeAttribute('title');
      button.removeAttribute('data-hhr-evo-hint');
    }
    // React can replace the native icon strip within a frame, before the full summary pass.
    // Only reconcile the controls in this section. Never rerun history reads from here.
    function watchToolbar(card) {
      const section = card?.closest('section');
      if (watchedSection === section) return;
      stopWatching?.();
      watchedSection = section;
      stopWatching = section && globalThis.HhrDomObserverHub?.watchElement(section, records => {
        if (!section.isConnected || watchedSection !== section || document.documentElement.dataset.hhrFichaTheme !== 'compact') return;
        if (!records.some(({target}) => target === section ||
            target.matches?.('.MuiCard-root,.MuiCardHeader-root,.MuiCardHeader-action,.MuiCardContent-root,.MuiStack-root'))) return;
        markToolbar(globalThis.HhrEloisaMap.evolutionCardOf(section));
      }, { childList:true, subtree:true });
    }
    function markToolbar(card) {
      const next = hasNoteToolbar(card) ? card : null;
      const actions = toolActions(next);
      for (const button of toolMarks.keys()) if (!actions.has(button)) releaseTool(button);
      for (const [button, {kind, caption, name}] of actions) {
        if (button.getAttribute('data-hhr-evo-action') !== kind) button.setAttribute('data-hhr-evo-action', kind);
        if (caption) { if (button.getAttribute('data-hhr-evo-caption') !== caption) button.setAttribute('data-hhr-evo-caption', caption); }
        else button.removeAttribute('data-hhr-evo-caption');
        // The native name lives on the icon, where a pointer shows nothing. Offer it on the button.
        // A button Eloísa already names for a screen reader is not described twice.
        if (!button.hasAttribute('aria-label') && (!button.hasAttribute('title') || ownHint(button) && button.title !== name)) {
          button.title = name;
          button.setAttribute('data-hhr-evo-hint', name);
        }
      }
      toolMarks = actions;
      // With Eloísa's ⋮ in its heading, the card's other tools live in that menu (owner, 28-11-2026): their icons
      // are hidden in line, which wins over the sheet that draws them, and shown again when the menu goes.
      const menu = Boolean(next) && [...actions.values()].some(action => action.kind === 'more');
      if (next && menu !== next.hasAttribute('data-hhr-evo-menu')) next.toggleAttribute('data-hhr-evo-menu', menu);
      if (toolbarCard && toolbarCard !== next) toolbarCard.removeAttribute('data-hhr-evo-menu');
      const tucked = menu ? [...actions].filter(([, action]) => action.kind !== 'more').map(([tool]) => tool).concat(print) : [];
      for (const tool of hiddenTools) if (!tucked.includes(tool)) tool.style.removeProperty('display');
      for (const tool of tucked) if (tool.style.getPropertyValue('display') !== 'none') tool.style.setProperty('display', 'none');
      hiddenTools = tucked;
      // Collapse the now-empty inline action row inside the evolution body so stacked notes stay tight.
      const nativeRow = menu ? next?.querySelector(':scope > .MuiCardContent-root > .MuiStack-root > :last-child') : null;
      const rowTools = nativeRow?.querySelector(':scope > .MuiStack-root:only-child');
      const nextTuckedRow = rowTools && rowTools.children.length > 0 &&
        [...rowTools.children].every(el => tucked.includes(el)) ? nativeRow : null;
      if (tuckedRow && tuckedRow !== nextTuckedRow) tuckedRow.removeAttribute('data-hhr-evo-tucked-row');
      if (nextTuckedRow && !nextTuckedRow.hasAttribute('data-hhr-evo-tucked-row')) nextTuckedRow.setAttribute('data-hhr-evo-tucked-row', '');
      tuckedRow = nextTuckedRow;
      // The ⋮ ends the card's first line, on its right edge (owner, 29-11-2026): its box is marked for the grid.
      const more = menu ? [...actions].find(([, action]) => action.kind === 'more')[0] : null;
      const box = more?.parentElement?.matches('.MuiCardHeader-action') ? more : more?.parentElement;
      if (moreBox && moreBox !== box) moreBox.removeAttribute('data-hhr-evo-more-box');
      if (box && !box.hasAttribute('data-hhr-evo-more-box')) box.setAttribute('data-hhr-evo-more-box', '');
      moreBox = box || null;
      const nextHeader = next?.querySelector(':scope > .MuiCardHeader-root');
      const gridHead = nextHeader && [...nextHeader.children].every(child => child.matches('.MuiCardHeader-content,.MuiCardHeader-action,.hhr-evo-tabs'))
        ? nextHeader : null;
      if (headerGrid && headerGrid !== gridHead) headerGrid.removeAttribute('data-hhr-evo-header-grid');
      if (gridHead && !gridHead.hasAttribute('data-hhr-evo-header-grid')) gridHead.setAttribute('data-hhr-evo-header-grid', '');
      headerGrid = gridHead;
      if (next === toolbarCard) return;
      toolbarCard?.removeAttribute('data-hhr-evo-toolbar');
      toolbarCard?.parentElement?.removeAttribute('data-hhr-evo-container');
      next?.setAttribute('data-hhr-evo-toolbar', '');
      if (next?.parentElement?.id === 'observationEntrySection') {
        next.parentElement.setAttribute('data-hhr-evo-container', '');
      }
      toolbarCard = next;
    }
    function syncHistoryBoxes(timeline) {
      const nextFiltered = new Set(), nextNoCards = new Set();
      for (const box of timeline?.querySelectorAll(':scope > .MuiBox-root') || []) {
        const kids = [...box.children];
        if (kids.length && kids.every(child => child.hasAttribute(filtered))) nextFiltered.add(box);
        if (!kids.some(child => child.matches('.MuiCard-root') && !child.hasAttribute(filtered))) nextNoCards.add(box);
      }
      for (const box of filteredBoxes) if (!nextFiltered.has(box)) box.removeAttribute('data-hhr-history-all-filtered');
      for (const box of nextFiltered) if (!filteredBoxes.has(box)) box.setAttribute('data-hhr-history-all-filtered', '');
      filteredBoxes = nextFiltered;
      for (const box of noCardBoxes) if (!nextNoCards.has(box)) box.removeAttribute('data-hhr-history-no-cards');
      for (const box of nextNoCards) if (!noCardBoxes.has(box)) box.setAttribute('data-hhr-history-no-cards', '');
      noCardBoxes = nextNoCards;
    }
    function unfilter() {
      for (const el of previous.keys()) el.removeAttribute(filtered);
      previous.clear();
      syncHistoryBoxes(null);
      selected = '';
      bar.remove();
      group.replaceChildren();
      authorButtons.clear();
    }
    // When Eloísa's ⋮ opens its menu, the card's hidden tools come first in it: amend, the amended ones and print.
    // Each item presses the tool it stands for, so it does what the icon did.
    // And a personal reminder for this patient (ficha/hhr-ficha-reminders.js, owner 29-11-2026).
    const remind = { click: () => globalThis.HhrFichaReminders?.open() };
    const extras = () => [...toolMarks].filter(([, action]) => action.kind !== 'more').map(([tool, action]) => [action.name, tool, action.kind])
      .concat(dailyPrint() ? [['Imprimir evolución', print, 'print']] : [], globalThis.HhrFichaReminders ? [['Recordatorio…', remind, 'remind']] : []);
    // Eloísa's ⋮ on the evolution card names no menu (no aria-controls, read on saved pages 29-11-2026): the menu
    // is the one its click opened, a list that was not open before the click.
    const openMenus = () => [...document.querySelectorAll(globalThis.HhrEloisaMap.select.cardMenu)];
    let menuGen = 0;
    const clearInjectedMenus = () => {
      menuGen++;
      for (const item of document.querySelectorAll('[data-hhr-evo-extra]')) item.remove();
      for (const list of document.querySelectorAll('[data-hhr-evo-menu-list]')) list.removeAttribute('data-hhr-evo-menu-list');
    };
    function fillMenu(opener, before, tries = 20, gen = menuGen) {
      if (gen !== menuGen) return;
      const id = opener.getAttribute('aria-controls'), root = id && document.getElementById(id);
      const list = root ? (root.matches('[role="menu"]') ? root : root.querySelector('[role="menu"]'))
        : openMenus().filter(menu => !before.has(menu)).at(-1);
      if (!list) { if (tries > 0) requestAnimationFrame(() => fillMenu(opener, before, tries - 1, gen)); return; }
      if (list.querySelector('[data-hhr-evo-extra]')) return;
      // One look for the whole menu (owner, 30-11-2026): its items, the view's and Eloísa's, at one size, each with its
      // icon (hhr-ficha-evolution-authors.css).
      list.setAttribute('data-hhr-evo-menu-list', '');
      list.prepend(...extras().map(([name, tool, kind]) => {
        const item = document.createElement('li');
        item.setAttribute('role', 'menuitem');
        item.tabIndex = -1;
        item.setAttribute('data-hhr-evo-extra', kind);
        item.textContent = name;
        const choose = () => {
          list.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
          setTimeout(() => tool.click(), 0);
        };
        item.addEventListener('click', choose);
        item.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } });
        return item;
      }));
      // The view's items end with a line, before Eloísa's own.
      [...list.querySelectorAll(':scope > [data-hhr-evo-extra]')].at(-1)?.setAttribute('data-hhr-evo-extra-last', '');
    }
    const onMore = event => {
      const opener = event.target.closest?.('[data-hhr-evo-action="more"]');
      if (!opener || !toolbarCard?.hasAttribute('data-hhr-evo-menu') || !toolbarCard.contains(opener)) return;
      // Read in the capture phase, before Eloísa opens it: a menu open now is not the ⋮'s.
      const before = new Set(openMenus());
      const gen = menuGen;
      requestAnimationFrame(() => fillMenu(opener, before, 20, gen));
    };
    document.addEventListener('click', onMore, true);
    function clear() {
      clearInjectedMenus();
      resetEpisode();
      watchToolbar(null);
      markToolbar(null);
      entry.parentElement?.removeAttribute('data-hhr-evo-entry-host');
      entry.remove();
      print.remove();
    }
    function resetEpisode() {
      notesReader?.close();
      unfilter();
      historyTab = null;
      episode = null;
      viewing = false;
      wasHistory = false;
      focusOnOpen = false;
    }
    // Pure read-phase snapshot so instruments.refresh() can measure before nativePresentation writes (DEC-186).
    function measure(encounter) {
      if (!encounter) return null;
      const nextHistoryTab = [...document.querySelectorAll('[role="tablist"] [role="tab"]')].find(el =>
        text(el) === 'Historial' && el.getClientRects().length) || null;
      const inHistory = nextHistoryTab?.getAttribute('aria-selected') === 'true';
      const summary = inHistory ? null : globalThis.HhrEloisaMap.evolutionCardOf(document);
      const timeline = inHistory ? document.querySelector('[data-hhr-history-timeline]') : null;
      const entryHost = inHistory
        ? timeline
        : summary?.querySelector('.MuiCardHeader-action') || summary?.querySelector('.MuiCardHeader-content') || null;
      const hostRendered = Boolean(
        entryHost && nextHistoryTab && !nextHistoryTab.matches(':disabled,[aria-disabled="true"]') && rendered(entryHost)
      );
      return { historyTab: nextHistoryTab, inHistory, summary, timeline, entryHost, hostRendered };
    }
    function refresh(encounter, snapshot = null) {
      notesReader?.refresh(encounter);
      if (!encounter) { clear(); return; }
      // Only the neutral controls may survive. Reconcile their hosts below.
      if (encounter !== episode) resetEpisode();
      episode = encounter;
      const useSnap = Boolean(snapshot && (!snapshot.historyTab || snapshot.historyTab.isConnected) &&
        (!snapshot.summary || snapshot.summary.isConnected) && (!snapshot.entryHost || snapshot.entryHost.isConnected));
      historyTab = useSnap
        ? snapshot.historyTab
        : [...document.querySelectorAll('[role="tablist"] [role="tab"]')].find(el =>
          text(el) === 'Historial' && el.getClientRects().length);
      const inHistory = useSnap ? snapshot.inHistory : historyTab?.getAttribute('aria-selected') === 'true';
      const summary = useSnap ? snapshot.summary : (inHistory ? null : globalThis.HhrEloisaMap.evolutionCardOf(document));
      if (wasHistory && !inHistory) {
        viewing = false;
        focusOnOpen = false;
      }
      wasHistory = inHistory;
      const timeline = useSnap ? snapshot.timeline : document.querySelector('[data-hhr-history-timeline]');
      const entryHost = (!viewing || !inHistory)
        ? (useSnap ? snapshot.entryHost
          : (inHistory ? timeline : summary?.querySelector('.MuiCardHeader-action') || summary?.querySelector('.MuiCardHeader-content')))
        : null;
      // Measure before markToolbar writes data-hhr-evo-* attributes to avoid an extra style pass.
      const hostRendered = useSnap
        ? Boolean(entryHost && snapshot.hostRendered)
        : Boolean(entryHost && historyTab && !historyTab.matches(':disabled,[aria-disabled="true"]') && rendered(entryHost));
      watchToolbar(summary);
      markToolbar(summary);
      if (!viewing || !inHistory) {
        if (bar.isConnected || previous.size) unfilter();
        if (hostRendered) {
          if (entry.parentElement !== entryHost) {
            if (entry.parentElement?.hasAttribute('data-hhr-evo-entry-host')) {
              entry.parentElement.removeAttribute('data-hhr-evo-entry-host');
            }
            entryHost.prepend(entry);
          }
          if (entryHost.matches('.MuiCardHeader-action') && !entryHost.hasAttribute('data-hhr-evo-entry-host')) {
            entryHost.setAttribute('data-hhr-evo-entry-host', '');
          }
          const native = inHistory ? null : dailyPrint();
          if (native && entryHost.matches('.MuiCardHeader-action')) { if (print.previousElementSibling !== entry) entry.after(print); }
          else print.remove();
        } else {
          if (entry.parentElement?.hasAttribute('data-hhr-evo-entry-host')) {
            entry.parentElement.removeAttribute('data-hhr-evo-entry-host');
          }
          entry.remove();
          print.remove();
        }
        return;
      }
      if (entry.parentElement?.hasAttribute('data-hhr-evo-entry-host')) {
        entry.parentElement.removeAttribute('data-hhr-evo-entry-host');
      }
      entry.remove();
      print.remove();
      const host = timeline || document.querySelector('main');
      if (!host) return;
      if (bar.parentElement !== host) host.prepend(bar);
      const cards = readCards(timeline);
      const notes = [...cards.values()].filter(card => card.note);
      const names = [...new Set(notes.map(note => note.name).filter(name => name !== unknown))].sort((a, b) => a.localeCompare(b, 'es'));
      if (notes.some(note => note.name === unknown)) names.push(unknown);
      if (!names.includes(selected)) selected = '';
      const next = new Map();
      for (const [card, info] of cards) {
        if (!info.note || (selected && info.name !== selected)) next.set(card, 'card');
        else if (info.role) next.set(info.role, 'role');
      }
      // A day opens with a dated box and runs through the boxes that follow it. Its date
      // leaves the view only when every event up to the next date is filtered out.
      let open = null;
      const closeDay = () => {
        if (open && open.records.length && open.records.every(el => next.get(el) === 'card') &&
            !open.divider.matches(interactive) && !open.divider.querySelector(interactive)) next.set(open.divider, 'date');
      };
      for (const box of timeline?.querySelectorAll(':scope > .MuiBox-root') || []) {
        const divider = box.firstElementChild;
        const chip = divider?.querySelector(':scope > .MuiChip-root:only-child > .MuiChip-label');
        if (chip && /^(?:hoy|ayer|\d{2}[-/]\d{2}[-/]\d{4})$/i.test(text(chip))) {
          closeDay();
          open = { divider, records: [...box.children].slice(1) };
        } else if (open) open.records.push(...box.children);
      }
      closeDay();
      for (const el of previous.keys()) if (!next.has(el)) el.removeAttribute(filtered);
      for (const [el, kind] of next) if (previous.get(el) !== kind) el.setAttribute(filtered, kind);
      previous = next;
      syncHistoryBoxes(timeline);
      const choices = timeline ? ['', ...names] : [];
      if (choices.length !== authorButtons.size || choices.some(name => !authorButtons.has(name))) {
        const buttons = new Map();
        // A professional reads as a first name and a first surname, unless two of them would read alike.
        const briefs = new Map(notes.filter(note => note.name !== unknown).map(note => [note.name, note.brief || note.name]));
        const taken = [...briefs.values()];
        for (const name of choices) {
          const brief = briefs.get(name);
          const label = name === unknown ? 'Autor sin identificar' : !name ? 'Todos' : taken.filter(other => other === brief).length === 1 ? brief : name;
          buttons.set(name, authorButtons.get(name) || button(label, 'hhr-evo-author'));
        }
        const focused = document.activeElement;
        group.replaceChildren(...buttons.values());
        if (group.contains(focused)) focused.focus({ preventScroll: true });
        authorButtons = buttons;
      }
      for (const [name, item] of authorButtons) {
        const pressed = String(name === selected);
        if (item.getAttribute('aria-pressed') !== pressed) item.setAttribute('aria-pressed', pressed);
      }
      if (focusOnOpen && group.firstElementChild) {
        group.firstElementChild.focus({ preventScroll: true });
        focusOnOpen = false;
      }
      const status = !timeline ? 'Aún no hay registros de historial disponibles.' :
        !notes.length ? 'Sin evoluciones entre los registros cargados.' : '';
      if (message.textContent !== status) message.textContent = status;
    }
    const openInHistory = () => {
      viewing = true;
      focusOnOpen = true;
      if (historyTab?.getAttribute('aria-selected') !== 'true') historyTab?.click();
      refresh(episode);
    };
    let notesReader;
    entry.addEventListener('click', () => {
      if (typeof readNotes === 'function' && historyTab?.getAttribute('aria-selected') !== 'true') {
        notesReader ??= globalThis.HhrFichaEvolutionReader?.create({ readNotes, openHistory: openInHistory });
        if (notesReader?.open(episode, entry)) return;
      }
      openInHistory();
    });
    back.addEventListener('click', () => {
      viewing = false;
      refresh(episode);
      entry.focus({ preventScroll: true });
    });
    group.addEventListener('click', event => {
      for (const [name, item] of authorButtons) if (item === event.target) {
        selected = name;
        refresh(episode);
        break;
      }
    });
    const dispose = (superseded = false) => {
      document.removeEventListener('click', onMore, true);
      if (superseded) {
        watchToolbar(null);
        notesReader?.close?.();
        unfilter();
      } else clear();
    };
    return { refresh, measure, clear, dispose };
  }
  globalThis.HhrFichaEvolutionAuthors = Object.freeze({ create });
})();
