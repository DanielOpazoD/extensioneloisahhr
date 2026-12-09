// Marks what the compact Plan de tratamiento recognizes, with the shape described in
// docs/estructura-eloisa.md. Eloísa keeps its nodes; the stylesheet presents the marks.
(() => {
  'use strict';
  const attribute = 'data-hhr-plan';
  const plain = globalThis.HhrSharedUtils.plain;
  // The name Eloísa gives a button: on the button or, as in the scheduling tools, on its icon.
  // A tooltip this reader wrote is not a name of Eloísa's.
  const nativeName = (button, ownTitle) => (button.getAttribute('aria-label') || (ownTitle ? '' : button.title) ||
    button.querySelector('svg[aria-label]')?.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();

  // «08:00 p. m.» reads «20:00»: shorter, unambiguous, and how Chile writes the hour (owner, 28-11-2026).
  const hour24 = text => {
    const match = /^(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?$/i.exec(text.replace(/\s+/g, ' ').trim());
    if (!match) return '';
    const hour = Number(match[1]) % 12 + (match[3].toLowerCase() === 'p' ? 12 : 0);
    return String(hour).padStart(2, '0') + ':' + match[2];
  };
  const hourOf = text => {
    const converted = hour24(text);
    if (converted) return converted.slice(0, 2);
    const raw = /^([01]?\d|2[0-3]):[0-5]\d(?:\s*(?:h|hrs?))?$/i.exec(String(text || '').replace(/\s+/g, ' ').trim());
    return raw ? raw[1].padStart(2, '0') : '';
  };
  const hospitalClockFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const hospitalNow = (now = new Date()) => {
    const clock = globalThis.HhrClinicalAssessmentClock;
    if (clock?.hospitalDateTimeNow) return clock.hospitalDateTimeNow(now);
    const parts = Object.fromEntries(hospitalClockFmt.formatToParts(now).map(part => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  };
  // The two plannings read «Estándar» and «Única» under one «Planificar» (owner, 28-11-2026).
  const shortCaption = name => {
    const kind = /^planificaci[oó]n\s+(est[aá]ndar|[uú]nica)$/i.exec(name);
    return kind ? (/^est/i.test(kind[1]) ? 'Estándar' : 'Única') : name;
  };
  const controls = 'a,button,input,select,textarea,[role="button"],[tabindex]';
  const formFields = 'textarea:not([aria-hidden="true"]),input:not([type="hidden"]),select,[role="combobox"]';
  const dangerAction = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|omitir|quitar|archivar)\b/i;
  const pickerNodes = '.MuiPickersLayout-root,.MuiDateCalendar-root,.MuiTimeClock-root,.MuiMultiSectionDigitalClock-root,.MuiYearCalendar-root';
  const skippedChild = 'script,style,hr,.MuiDivider-root,.MuiTouchRipple-root,[data-testid="sentinelStart"],[data-testid="sentinelEnd"]';
  // The switch above the cards: one checkbox with its label and nothing else.
  const isFilter = element => !element.matches('.MuiCard-root') && !element.querySelector('.MuiCard-root,table') &&
    element.querySelectorAll(controls).length === 1 && Boolean(element.querySelector('input[type="checkbox"]'));
  const directText = el => [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
  const textLeaves = (root, exclude = 'button,svg') => {
    const out = [];
    const consider = el => {
      if (exclude && el.closest(exclude)) return;
      if (directText(el)) out.push(el);
    };
    consider(root);
    for (const el of root.querySelectorAll('*')) consider(el);
    return out;
  };
  const isForeignPaper = paper => {
    if (paper.closest('[data-hhr-templates-ui],#hhr-prescription-print-modal,.MuiModal-hidden,[hidden],[aria-hidden="true"]')) return true;
    if (paper.hasAttribute('data-hhr-patient-details') || paper.hasAttribute('data-hhr-signature')) return true;
    if (paper.matches('[aria-labelledby="alert-dialog-discard-ence-title"]')) return true;
    if (paper.querySelector('#form-dialog-title') || paper.querySelector(pickerNodes)) return true;
    const h6s = [...paper.querySelectorAll(':scope > .MuiDialogContent-root > h6')];
    if (h6s.length === 3 && /^informaci[oó]n general$/i.test(h6s[0].textContent.trim())) return true;
    const sigTitle = paper.querySelector(':scope > .MuiStack-root:first-child > h6.MuiTypography-root');
    if (sigTitle && /^confirmar firma$/i.test(sigTitle.textContent.trim())) return true;
    return false;
  };
  const detailButtonRole = button => {
    const id = button.querySelector('svg[data-testid]')?.getAttribute('data-testid') || '';
    const name = nativeName(button, false);
    if (/delete/i.test(id) || /^(?:eliminar|borrar)\b/i.test(name)) return 'delete';
    if (/edit|create/i.test(id) || /^(?:editar|modificar)\b/i.test(name)) return 'edit';
    if (/morevert/i.test(id) || /^(?:m[aá]s|opciones)\b/i.test(name)) return 'more';
    if (/close/i.test(id) || /^(?:cerrar|close)\b/i.test(name)) return 'close';
    return '';
  };
  const onlyIconButtons = el => {
    const btns = [...el.querySelectorAll('button.MuiIconButton-root')];
    return btns.length > 0 && btns.length === el.querySelectorAll(controls).length && !textLeaves(el, 'button,svg').length;
  };
  const classifyDetail = paper => {
    let root = paper;
    const childrenOf = el => [...el.children].filter(child => !child.matches(skippedChild));
    for (let depth = 0; depth < 3; depth++) {
      if (root.querySelector(':scope > .MuiDialogTitle-root, :scope > .MuiDialogContent-root')) break;
      const kids = childrenOf(root);
      if (kids.length !== 1) break;
      root = kids[0];
    }
    const kids = childrenOf(root);
    const header = root.querySelector(':scope > .MuiDialogTitle-root') || kids.find(el => !el.matches('button.MuiIconButton-root') && !onlyIconButtons(el));
    if (!header) return null;
    const body = root.querySelector(':scope > .MuiDialogContent-root') ||
      kids.slice(kids.indexOf(header) + 1).find(el => !el.matches('button.MuiIconButton-root') && !onlyIconButtons(el));
    if (!body || !body.textContent.trim()) return null;
    const floating = kids.filter(el => el !== header && el !== body && (el.matches('button.MuiIconButton-root') || onlyIconButtons(el)));
    const buttons = [...header.querySelectorAll('button.MuiIconButton-root'),
      ...floating.flatMap(el => el.matches('button.MuiIconButton-root') ? [el] : [...el.querySelectorAll('button.MuiIconButton-root')])];
    const leaves = textLeaves(header, 'button,svg');
    const title = leaves[0] || null;
    const subtitle = leaves.slice(1).find(el => /\d{1,2}:\d{2}/.test(el.textContent)) || leaves[1] || null;
    if (!title || (!buttons.length && !(subtitle && /\d{1,2}:\d{2}/.test(subtitle.textContent)))) return null;
    const innerButtons = [...header.querySelectorAll('button.MuiIconButton-root')];
    let actions = null;
    if (innerButtons.length >= 2) {
      const parent = innerButtons[0].parentElement;
      if (parent && parent !== header && innerButtons.every(btn => parent.contains(btn)) && !textLeaves(parent, 'button,svg').length) actions = parent;
    }
    let heading = null;
    if (title !== header && title.parentElement && title.parentElement !== header &&
        (!subtitle || title.parentElement.contains(subtitle)) && !title.parentElement.querySelector('button')) {
      heading = title.parentElement;
    }
    const headerRow = heading && actions && heading.parentElement === actions.parentElement && heading.parentElement !== header ? heading.parentElement : null;
    const rows = [], seenRows = new Set();
    for (const icon of body.querySelectorAll('svg')) {
      if (icon.closest('button')) continue;
      let row = icon.parentElement;
      while (row && row !== body && row.parentElement && row.parentElement !== body) {
        const up = row.parentElement;
        const svgs = [...up.querySelectorAll('svg')].filter(el => !el.closest('button'));
        if (svgs.length > 1) break;
        row = up;
      }
      if (!row || row === body || seenRows.has(row)) continue;
      const lines = textLeaves(row, 'button,svg');
      if (!lines.length) continue;
      seenRows.add(row);
      rows.push({row, icon, lines});
    }
    return {header, headerRow, heading, title, subtitle, actions, floating, buttons, body, rows};
  };

  // A scheduling card: a header and one table whose first heading is «Indicación» beside the hours.
  function schedule(card) {
    const header = card.querySelector(':scope > .MuiCardHeader-root');
    const content = card.querySelector(':scope > .MuiCardContent-root');
    const table = content?.querySelector(':scope > .MuiTableContainer-root > table');
    const cells = [...(table?.tHead?.rows[0]?.cells || [])];
    // In the ficha of Gestión de cuidados a table opens with a column that selects its rows: a checkbox and
    // nothing else, in the heading and in each row (read on the page 27-11-2026). The schedule follows it.
    const selects = cell => !cell?.textContent.trim() && cell.querySelectorAll(controls).length === 1 && Boolean(cell.querySelector('input[type="checkbox"]'));
    const select = cells.length === 3 && selects(cells[0]);
    const headings = select ? cells.slice(1) : cells;
    // Programación de procedimientos leaves its first heading empty (read on the page 27-11-2026): its title says what it is.
    const titled = /^programacion de /.test(plain(header?.querySelector('.MuiCardHeader-title')?.textContent));
    const first = plain(headings[0]?.textContent);
    if (!header || headings.length !== 2 || !(first.startsWith('indicacion') || (titled && !first))) return null;
    // The tools sit between the header and the table: icon buttons and nothing else. In the ficha of Gestión
    // de cuidados they open once a row is chosen, in a bar that also says how many are chosen and offers
    // «Cancelar» (read on the page 27-11-2026).
    const tools = [...card.children].find(el => el !== header && el !== content);
    const all = tools ? [...tools.querySelectorAll('button')] : [];
    const cancel = all.filter(button => button.matches('.MuiButton-text') && /^cancelar$/i.test(button.textContent.trim()));
    const count = tools ? [...tools.querySelectorAll('h6,p')].filter(el => /^\d+ item\(s\) seleccionado\(s\)$/i.test(el.textContent.trim())) : [];
    const buttons = all.filter(button => !cancel.includes(button));
    const onlyButtons = buttons.length && all.length === tools.querySelectorAll(controls).length && cancel.length <= 1 && count.length <= 1 &&
      (cancel.length === count.length) && buttons.every(
        button => button.matches('.MuiIconButton-root') && button.querySelector('svg') && !button.textContent.trim(),
      );
    const rows = [...(table.tBodies[0]?.rows || [])];
    // The hours: in the heading, a row of days, each its label and its hours; in each row, one box per hour
    // (read on the page 27-11-2026). Taken only when every row has as many boxes as the heading has hours.
    const hourCell = headings[1];
    const days = [...(hourCell?.querySelectorAll(':scope > .MuiStack-root > .MuiBox-root') || [])];
    const hours = days.flatMap(day => [...day.querySelectorAll(':scope > .MuiStack-root > *')]);
    const slotContainers = rows.map(row => row.cells[row.cells.length - 1]?.querySelector(':scope > .MuiBox-root') || null).filter(Boolean);
    const slots = rows.map(row => [...(row.cells[row.cells.length - 1]?.querySelectorAll(':scope > .MuiBox-root > .MuiStack-root') || [])]);
    const grid = hours.length && days.length && rows.length && !(rows.length === 1 && rows[0].cells.length === 1) &&
      slots.every(list => list.length === hours.length)
      ? {cell:hourCell, row:hourCell.firstElementChild, days, hours, slotContainers, slotRows:slots, slots:slots.flat()} : null;
    const indicationHead = headings[0];
    const empty = rows.length === 1 && rows[0].cells.length === 1 && rows[0].cells[0].colSpan > 1;
    const indicationCells = empty ? [] : rows.map(row => row.cells[select ? 1 : 0]).filter(Boolean);
    // An indication whose second line repeats its name (Eloísa does so for free indications).
    const repeats = indicationCells.map(cell => {
      const [name, again] = [...cell.children];
      return name && again && cell.children.length === 2 && again.textContent.trim() && again.textContent.trim() === name.textContent.trim() ? again : null;
    }).filter(Boolean);
    return {table, select, grid, indicationHead, indicationCells, repeats, tools:onlyButtons && card.children.length === 3 ? tools : null,
      buttons:onlyButtons ? buttons : [], selection:onlyButtons && count.length ? {count:count[0], cancel:cancel[0]} : null, empty};
  }

  const create = () => {
    const marks = new Map(), hints = new Set();
    const set = (next, element, name, value = '') => {
      if (element.getAttribute(name) !== value) element.setAttribute(name, value);
      next.set(element, (next.get(element) || new Set()).add(name));
    };
    const markButtons = (next, scope) => {
      for (const button of scope.querySelectorAll('.MuiButton-root')) {
        if (button.closest('[data-hhr-free-plan-ui]')) continue;
        const words = button.textContent.replace(/\s+/g, ' ').trim();
        if (words && words === words.toLocaleUpperCase('es') && /[A-ZÁÉÍÓÚÑ]{2}/.test(words)) {
          const lower = words.toLocaleLowerCase('es');
          set(next, button, attribute + '-words', lower[0].toLocaleUpperCase('es') + lower.slice(1));
        }
        if (words && dangerAction.test(words)) set(next, button, attribute + '-danger');
      }
    };
    let sizedBefore = new Set(), sizedDaysBefore = new Set();
    let activeMain = null, hourTimer = 0;
    const clearHourRollover = () => {
      if (hourTimer) { clearTimeout(hourTimer); hourTimer = 0; }
    };
    const scheduleHourRollover = () => {
      if (hourTimer || !activeMain?.isConnected) return;
      const nowDate = new Date();
      const delay = Math.max(1000, (60 - nowDate.getUTCMinutes()) * 60_000 - nowDate.getUTCSeconds() * 1000 + 250);
      hourTimer = setTimeout(() => {
        hourTimer = 0;
        if (activeMain?.isConnected) refresh(activeMain);
      }, delay);
    };
    function refresh(main) {
      const next = new Map(), named = new Set(), sized = new Set(), sizedDays = new Set();
      const now = hospitalNow();
      const nowHour = now.time.slice(0, 2);
      const cards = main
        ? [...main.querySelectorAll('.MuiCard-root')].filter(card => !card.closest('dialog,[role="dialog"],[hidden],main [aria-hidden="true"]'))
        : [];
      const found = cards.map(card => [card, schedule(card)]).filter(([, plan]) => plan);
      activeMain = found.length ? main : null;
      if (activeMain) scheduleHourRollover();
      else clearHourRollover();
      // The view is the stack that holds the scheduling cards and, at most, the switch above them.
      // With anything else in it, each card is still compacted and the stack keeps Eloísa's spacing.
      const view = found[0]?.[0].parentElement;
      const rest = view ? [...view.children].filter(child => !found.some(([card]) => card === child)) : [];
      if (view && found.every(([card]) => card.parentElement === view) && rest.every(isFilter)) {
        set(next, view, attribute, 'view');
        rest.forEach(filter => {
          set(next, filter, attribute, 'filter');
          const label = filter.querySelector('label');
          if (label) set(next, label, attribute + '-filter', 'all');
        });
      }
      // A switch that shows what a card hides is drawn as an icon, as in the Resumen; its words stay its name.
      const filterOf = label => {
        const words = label.textContent.replace(/\s+/g, ' ').trim();
        set(next, label, attribute + '-filter', /^mostrar suspendidos$/i.test(words) ? 'suspended' : /^mostrar /i.test(words) ? 'hidden' : 'other');
        if (label.title !== words) label.title = words;
        named.add(label);
      };
      for (const [card, plan] of found) {
        set(next, card, attribute, 'card');
        for (const label of card.querySelectorAll(':scope > .MuiCardHeader-root > .MuiCardHeader-action label')) {
          if (label.querySelector('input[type="checkbox"]')) filterOf(label);
        }
        if (plan.empty) set(next, plan.table, attribute + '-empty');
        if (plan.indicationHead) set(next, plan.indicationHead, attribute + '-indication', 'head');
        for (const cell of plan.indicationCells) set(next, cell, attribute + '-indication', 'cell');
        // Narrow indication column so the schedule grid gets visual priority; each day takes a proportional
        // share of the grid matching its hour count, keeping every hour and slot aligned (owner, 02-12-2026).
        if (plan.grid) {
          const {row, days, hours, slotContainers, slotRows, slots} = plan.grid;
          if (card.style.getPropertyValue('--hhr-plan-hours') !== String(hours.length)) card.style.setProperty('--hhr-plan-hours', String(hours.length));
          sized.add(card);
          set(next, row, attribute + '-days');
          for (const container of slotContainers) set(next, container, attribute + '-slots');
          let colOffset = 0, nowCol = -1;
          for (const day of days) {
            const dayHours = [...day.querySelectorAll(':scope > .MuiStack-root > *')];
            const count = String(dayHours.length);
            set(next, day, attribute + '-day', count);
            if (day.style.getPropertyValue('--hhr-plan-day-hours') !== count) day.style.setProperty('--hhr-plan-day-hours', count);
            sizedDays.add(day);
            // «Sáb (28/11/2026)» or «Ayer (1/12/2026)» reads «Sáb 28/11» / «Ayer 01/12»: Eloísa's text stays for SR.
            const label = [...day.querySelectorAll(':scope > :first-child, :scope > :first-child *')].find(
              el => !el.children.length && /\(\d{1,2}\/\d{1,2}\/\d{4}\)$/.test(el.textContent.trim()));
            const short = label && /^(.+?)\s*\((\d{1,2})\/(\d{1,2})\/(\d{4})\)$/.exec(label.textContent.trim());
            const dayIso = short ? `${short[4]}-${short[3].padStart(2, '0')}-${short[2].padStart(2, '0')}` : '';
            if (short) set(next, label, attribute + '-day-label', short[1] + ' ' + short[2].padStart(2, '0') + '/' + short[3].padStart(2, '0'));
            if (dayIso === now.date && nowCol < 0) {
              dayHours.forEach((hourEl, offset) => {
                if (nowCol >= 0) return;
                const leaf = [hourEl, ...hourEl.querySelectorAll('*')].find(el => !el.children.length && hourOf(el.textContent));
                if (leaf && hourOf(leaf.textContent) === nowHour) nowCol = colOffset + offset;
              });
            }
            colOffset += dayHours.length;
          }
          for (const hour of hours) {
            set(next, hour, attribute + '-hour');
            const leaf = [hour, ...hour.querySelectorAll('*')].find(el => !el.children.length && hour24(el.textContent));
            if (leaf) set(next, leaf, attribute + '-hour-24', hour24(leaf.textContent));
          }
          for (const slot of slots) {
            set(next, slot, attribute + '-slot');
            // A scheduled hour is a box Eloísa paints: the view gives it the band of its headings.
            const mark = slot.querySelector(':scope > .MuiBox-root');
            if (mark && (mark.hasAttribute(attribute + '-mark') || getComputedStyle(mark).backgroundColor !== 'rgba(0, 0, 0, 0)')) {
              set(next, mark, attribute + '-mark');
            }
          }
          if (nowCol >= 0) {
            set(next, hours[nowCol], attribute + '-now', 'head');
            for (const rowSlots of slotRows) {
              if (rowSlots[nowCol]) set(next, rowSlots[nowCol], attribute + '-now', 'slot');
            }
          }
        }
        if (plan.select) {
          set(next, plan.table, attribute + '-select');
          for (const span of plan.table.querySelectorAll('th:first-child > span, td:first-child > span')) {
            if (span.querySelector(':scope > input[type="checkbox"]')) set(next, span, attribute + '-check');
          }
        }
        if (plan.tools) {
          set(next, card, attribute + '-has-tools');
          set(next, plan.tools, attribute, 'tools');
        }
        if (plan.selection) {
          set(next, plan.tools, attribute + '-selection');
          set(next, plan.selection.count, attribute + '-count');
          if (plan.selection.cancel) set(next, plan.selection.cancel, attribute + '-cancel');
        }
        for (const again of plan.repeats) set(next, again, attribute + '-repeat');
        for (const button of plan.tools ? plan.buttons : []) {
          const name = nativeName(button, hints.has(button));
          const menu = !name && Boolean(button.querySelector('svg[data-testid^="MoreVert"]') ||
            /^M12 8c1\.1 0 2-\.9 2-2/.test(button.querySelector('svg path')?.getAttribute('d') || ''));
          if (name && name.length <= 28) {
            set(next, button, attribute + '-caption', shortCaption(name));
            if (button.parentElement?.matches('.MuiStack-root')) set(next, button.parentElement, attribute + '-captions');
          }
          if (name && shortCaption(name) !== name) set(next, button.parentElement, attribute + '-planning');
          // A button without a tooltip of its own shows its name on hover. One that Eloísa already
          // names for a screen reader is not described twice.
          if ((name || menu) && !button.hasAttribute('aria-label') && (!button.title || hints.has(button))) {
            const hint = name || 'Más opciones';
            if (button.title !== hint) button.title = hint;
            named.add(button);
          }
        }
      }
      // All dialogs, schedule-mark detail popups, and menus opened while Plan de tratamiento is shown
      // adopt the compact visual language. They hang from body portals, so they are read only while found.
      const activeFreePlanPapers = new Set();
      if (found.length) {
        let openPlanDialog = false;
        for (const paper of document.querySelectorAll('.MuiDialog-paper, .MuiPopover-paper')) {
          if (isForeignPaper(paper)) continue;
          const isMenuOrList = paper.matches('.MuiMenu-paper, .MuiPopover-paper') &&
            Boolean(paper.querySelector('[role="menu"], [role="menuitem"], [role="listbox"]'));
          if (isMenuOrList) continue;
          const hasForm = Boolean(paper.querySelector('form') || paper.querySelector(formFields));
          const dialogRoot = paper.closest('.MuiDialog-root');
          if (hasForm) {
            openPlanDialog = true;
            set(next, paper, attribute + '-dialog', 'form');
            if (dialogRoot) set(next, dialogRoot, attribute + '-backdrop');
            const header = paper.querySelector(':scope > .MuiDialogTitle-root') ||
              ([...paper.children].find(
                el => !el.matches(skippedChild) && !el.matches('button,form,.MuiDialogContent-root,[data-hhr-free-plan-ui]') &&
                  !el.querySelector(formFields),
              ) || null);
            if (header) set(next, header, attribute + '-form', 'header');
            for (const close of paper.querySelectorAll(':scope > .MuiIconButton-root')) set(next, close, attribute + '-form', 'close');
            if (header) for (const btn of header.querySelectorAll('.MuiIconButton-root')) set(next, btn, attribute + '-form', 'close');
            for (const box of paper.querySelectorAll('form > .MuiBox-root:last-child')) {
              if (box.querySelector(':scope > button[type="submit"]')) set(next, box, attribute + '-submit');
            }
            for (const ctrl of paper.querySelectorAll('.MuiFormControl-root')) {
              if (!ctrl.closest('[data-hhr-free-plan-ui]') && ctrl.querySelector(':scope > .MuiInputLabel-root')) {
                set(next, ctrl, attribute + '-field');
              }
            }
            markButtons(next, paper);
            if (globalThis.HhrFichaFreePlan?.syncDialog(paper)) activeFreePlanPapers.add(paper);
            continue;
          }
          if (paper.matches('.MuiDialog-paper') && paper.querySelector(':scope > .MuiDialogActions-root')) {
            set(next, paper, attribute + '-confirm');
            if (dialogRoot) set(next, dialogRoot, attribute + '-backdrop');
            for (const close of paper.querySelectorAll(':scope > .MuiIconButton-root')) set(next, close, attribute + '-form', 'close');
            continue;
          }
          const detail = classifyDetail(paper);
          if (!detail) continue;
          openPlanDialog = true;
          set(next, paper, attribute + '-dialog', 'detail');
          if (dialogRoot) set(next, dialogRoot, attribute + '-backdrop');
          set(next, detail.header, attribute + '-detail', 'header');
          if (detail.headerRow) set(next, detail.headerRow, attribute + '-detail', 'header-row');
          if (detail.floating.length) set(next, detail.header, attribute + '-detail-floating');
          if (detail.heading) set(next, detail.heading, attribute + '-detail', 'heading');
          set(next, detail.title, attribute + '-detail', 'title');
          if (detail.subtitle) set(next, detail.subtitle, attribute + '-detail', 'subtitle');
          if (detail.actions) set(next, detail.actions, attribute + '-detail', 'actions');
          for (const item of detail.floating) {
            if (!item.matches('button.MuiIconButton-root')) set(next, item, attribute + '-detail', 'floating-actions');
          }
          for (const btn of detail.buttons) {
            set(next, btn, attribute + '-detail', 'action');
            const role = detailButtonRole(btn);
            if (role) set(next, btn, attribute + '-detail-role', role);
          }
          set(next, detail.body, attribute + '-detail', 'body');
          for (const {row, icon, lines} of detail.rows) {
            set(next, row, attribute + '-detail', 'row');
            set(next, icon, attribute + '-detail', 'icon');
            set(next, lines[0], attribute + '-detail', 'primary');
            for (const extra of lines.slice(1)) set(next, extra, attribute + '-detail', 'secondary');
          }
          markButtons(next, detail.body);
        }
        for (const menu of document.querySelectorAll('.MuiMenu-paper, .MuiPopover-paper')) {
          if (isForeignPaper(menu) || menu.closest('[data-hhr-daily-reports-menu]')) continue;
          if (menu.querySelector('[role="menuitem"]')) set(next, menu, attribute + '-menu', 'menu');
          else if (openPlanDialog && menu.querySelector('[role="listbox"]')) set(next, menu, attribute + '-menu', 'list');
        }
      }
      globalThis.HhrFichaFreePlan?.clearAll(activeFreePlanPapers);
      for (const card of sizedBefore) if (!sized.has(card)) card.style.removeProperty('--hhr-plan-hours');
      for (const day of sizedDaysBefore) if (!sizedDays.has(day)) day.style.removeProperty('--hhr-plan-day-hours');
      sizedBefore = sized;
      sizedDaysBefore = sizedDays;
      for (const [element, names] of marks) for (const name of names) if (!next.get(element)?.has(name)) element.removeAttribute(name);
      for (const button of hints) if (!named.has(button)) button.removeAttribute('title');
      marks.clear(); next.forEach((names, element) => marks.set(element, names));
      hints.clear(); named.forEach(button => hints.add(button));
    }
    return Object.freeze({refresh, clear:() => refresh(null)});
  };
  globalThis.HhrFichaCarePlan = Object.freeze({create});
})();
