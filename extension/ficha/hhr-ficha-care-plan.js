// Marks what the compact Plan de tratamiento recognizes, with the shape described in
// docs/estructura-eloisa.md. Eloísa keeps its nodes; the stylesheet presents the marks.
(() => {
  'use strict';
  const attribute = 'data-hhr-plan';
  const paintedMarkCache = new WeakMap();
  const plain = globalThis.HhrSharedUtils.plain;
  // The name Eloísa gives a button: on the button or, as in the scheduling tools, on its icon.
  // A tooltip this reader wrote is not a name of Eloísa's.
  const nativeName = (button, ownTitle) => (button.getAttribute('aria-label') || (ownTitle ? '' : button.title) ||
    button.querySelector('svg[aria-label]')?.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();

  // «08:00 p. m.» reads «20:00»: shorter, unambiguous, and how Chile writes the hour (owner, 28-11-2026).
  const hour24 = text => {
    const match = /^(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?$/i.exec(text.replace(/\s+/g, ' ').trim());
    if (!match || +match[1] < 1 || +match[1] > 12 || +match[2] > 59) return '';
    const hour = Number(match[1]) % 12 + (match[3].toLowerCase() === 'p' ? 12 : 0);
    return String(hour).padStart(2, '0') + ':' + match[2];
  };
  const hourOf = text => {
    const converted = hour24(text);
    if (converted) return converted.slice(0, 2);
    const raw = /^([01]?\d|2[0-3]):[0-5]\d(?:\s*(?:h|hrs?))?$/i.exec(String(text || '').replace(/\s+/g, ' ').trim());
    return raw ? raw[1].padStart(2, '0') : '';
  };
  const hospitalNow = (now = new Date()) => {
    const clock = globalThis.HhrClinicalAssessmentClock;
    if (clock?.hospitalDateTimeNow) return clock.hospitalDateTimeNow(now);
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map(part => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  };
  const findLeaf = (root, test) => {
    if (!root) return null;
    const walker = (root.ownerDocument || document).createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let el = root; el; el = walker.nextNode()) {
      if (!el.children.length && test(el)) return el;
    }
    return null;
  };
  // Rapa Nui civil hours, not elapsed hours: the overnight shift also spans clock changes.
  function scheduleDays(days, now) {
    return days.map(day => {
      const label = findLeaf(day.firstElementChild, el => /\(\d{1,2}\/\d{1,2}\/\d{4}\)$/.test(el.textContent.trim()));
      const match = label && /^(.+?)\s*\((\d{1,2})\/(\d{1,2})\/(\d{4})\)$/.exec(label.textContent.trim());
      const iso = match && [match[4], match[3].padStart(2,'0'), match[2].padStart(2,'0')].join('-');
      const ms = iso ? Date.parse(iso) : NaN;
      const offset = Number.isFinite(ms) && new Date(ms).toISOString().startsWith(iso) ? (ms - Date.parse(now.date)) / 3600000 : NaN;
      const caption = match && match[1] + ' ' + match[2].padStart(2,'0') + '/' + match[3].padStart(2,'0');
      const columns = [...day.querySelectorAll(':scope > .MuiStack-root > *')].map(hour => {
        let value = '';
        const leaf = findLeaf(hour, el => Boolean(value = hourOf(el.textContent)));
        return {hour, leaf, at: leaf ? offset + Number(value) : NaN};
      });
      return {day, label, caption, columns};
    });
  }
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
  const textLeaves = (root, exclude = 'button,svg') => {
    const out = [];
    const seen = new Set();
    const walker = (root.ownerDocument || document).createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue.trim()) continue;
      const el = node.parentElement;
      if (!el || seen.has(el) || (exclude && el.closest(exclude))) continue;
      seen.add(el);
      out.push(el);
    }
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
    const kind = globalThis.HhrSharedUtils?.materialIconKind?.(button.querySelector('svg')) || '';
    const name = nativeName(button, false);
    if (kind === 'delete' || /^(?:eliminar|borrar)\b/i.test(name)) return 'delete';
    if (kind === 'edit' || /^(?:editar|modificar)\b/i.test(name)) return 'edit';
    if (kind === 'more' || /^(?:m[aá]s|opciones)\b/i.test(name)) return 'more';
    if (kind === 'close' || /^(?:cerrar|close)\b/i.test(name)) return 'close';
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

  const directChildWithClass = (p, cls) => {
    for (let el = p?.firstElementChild; el; el = el.nextElementSibling) if (el.classList.contains(cls)) return el;
    return null;
  };
  const directChildrenWithClass = (p, cls) => {
    const out = [];
    for (let el = p?.firstElementChild; el; el = el.nextElementSibling) if (el.classList.contains(cls)) out.push(el);
    return out;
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
    const notOwn = el => !el.closest('[data-hhr-ronda-ui],[data-hhr-plan-ui]');
    const all = tools ? [...tools.querySelectorAll('button')].filter(notOwn) : [];
    const cancel = all.filter(button => button.matches('.MuiButton-text') && /^cancelar$/i.test(button.textContent.trim()));
    const count = tools ? [...tools.querySelectorAll('h6,p')].filter(
      el => notOwn(el) && /^\d+ item\(s\) seleccionado\(s\)$/i.test(el.textContent.trim()),
    ) : [];
    const buttons = all.filter(button => !cancel.includes(button));
    const nativeControlCount = tools ? [...tools.querySelectorAll(controls)].filter(notOwn).length : 0;
    const onlyButtons = buttons.length && all.length === nativeControlCount && cancel.length <= 1 && count.length <= 1 &&
      (cancel.length === count.length) && buttons.every(
        button => button.matches('.MuiIconButton-root') && button.querySelector('svg') && !button.textContent.trim(),
      );
    const rows = [...(table.tBodies[0]?.rows || [])];
    // The hours: in the heading, a row of days, each its label and its hours; in each row, one box per hour
    // (read on the page 27-11-2026). Taken only when every row has as many boxes as the heading has hours.
    const hourCell = headings[1], days = directChildrenWithClass(directChildWithClass(hourCell, 'MuiStack-root'), 'MuiBox-root');
    const hours = [], slotContainers = [], slots = [];
    for (const day of days) {
      const stack = directChildWithClass(day, 'MuiStack-root');
      for (let el = stack?.firstElementChild; el; el = el.nextElementSibling) hours.push(el);
    }
    for (const row of rows) {
      const box = directChildWithClass(row.cells[row.cells.length - 1], 'MuiBox-root');
      if (box) slotContainers.push(box);
      slots.push(directChildrenWithClass(box, 'MuiStack-root'));
    }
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
    // A real indication can be present with no hour columns on this page. Never infer an empty plan.
    const blankHours = !grid && rows.length && !empty && hourCell.matches('th') &&
      hourCell.querySelector(':scope > .MuiStack-root:only-child:empty') && !hourCell.textContent.trim() &&
      rows.every(row => row.cells.length === cells.length &&
        row.lastElementChild.querySelector(':scope > .MuiBox-root:only-child:empty') && !row.lastElementChild.textContent.trim());
    return {table, select, grid, blankHours:blankHours ? hourCell : null, indicationHead, indicationCells, repeats,
      tools:onlyButtons && card.children.length === 3 ? tools : null,
      buttons:onlyButtons ? buttons : [], selection:onlyButtons && count.length ? {count:count[0], cancel:cancel[0]} : null, empty};
  }

  const RONDA_ATTR = 'data-hhr-ronda-ui';
  const PLAN_UI_ATTR = 'data-hhr-plan-ui';
  const isMedicationScheduleCard = card => /^programacion de medicamentos$/i.test(
    plain(card?.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title')?.textContent),
  );
  const isVisibleNode = el => Boolean(el && el.isConnected && !el.closest('.MuiModal-hidden,[hidden],[aria-hidden="true"]'));
  const waitFrame = () => new Promise(resolve => (
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(resolve, 0)) : setTimeout(resolve, 0)
  ));
  const waitUntil = async (fn, timeoutMs = 4000, signal = null) => {
    const started = Date.now();
    while (!signal?.aborted && Date.now() - started < timeoutMs) {
      const value = fn();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    return null;
  };
  const isMoreButton = btn => globalThis.HhrSharedUtils?.materialIconKind?.(btn?.querySelector('svg')) === 'more';
  const findMoreButtonInCard = card => {
    const tools = card?.querySelector('[data-hhr-plan="tools"]');
    if (!tools) return null;
    const btns = [...tools.querySelectorAll('button.MuiIconButton-root')].filter(b => !b.closest(`[${RONDA_ATTR}],[${PLAN_UI_ATTR}]`));
    return btns.find(isMoreButton) || btns.at(-1) || null;
  };
  const freePlanIconSvg = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<rect x="3.5" y="4.5" width="17" height="16" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M8 2.8v3.4M16 2.8v3.4M3.5 9.5h17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="8.5" cy="13.5" r="1.15" fill="currentColor"/><circle cx="12" cy="13.5" r="1.15" fill="currentColor"/>' +
      '<circle cx="15.5" cy="16.8" r="1.15" fill="currentColor"/>';
    return svg;
  };

  const create = () => {
    let marks = new Map(), hints = new Set(), silentFreeOpenDepth = 0, lastCardMore = null;
    const watchedMoreBtns = new Map();
    const detachWatchedMoreBtns = keep => {
      for (const [btn, entry] of watchedMoreBtns) {
        if (keep && keep.has(btn) && btn.isConnected) continue;
        btn.removeEventListener('click', entry.onClick, true);
        btn.removeEventListener('keydown', entry.onKeydown, true);
        watchedMoreBtns.delete(btn);
      }
    };
    const setSilentMenu = active => {
      silentFreeOpenDepth = Math.max(0, silentFreeOpenDepth + (active ? 1 : -1));
      document.documentElement?.toggleAttribute?.('data-hhr-plan-menu-silent', silentFreeOpenDepth > 0);
    };
    const clearInjected = (selector, keep) => {
      for (const node of document.querySelectorAll(selector)) if (!keep?.has(node)) node.remove();
    };
    async function clickNativeFreePlanItem(card, signal = null, silent = true) {
      const moreBtn = await waitUntil(() => findMoreButtonInCard(card), 2500, signal);
      if (!moreBtn) throw new Error('No se encontró el menú de opciones de planificación.');
      if (silent) setSilentMenu(true);
      try {
        moreBtn.click();
        const freeItem = await waitUntil(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')]
          .find(item => !item.hasAttribute(PLAN_UI_ATTR) && isVisibleNode(item) && /^planificacion libre$/.test(plain(item.textContent))),
        2500, signal);
        if (!freeItem) throw new Error('No se encontró «Planificación libre» en el menú.');
        freeItem.click();
      } finally {
        if (silent) setSilentMenu(false);
      }
    }
    const makeFreeButton = card => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'MuiButtonBase-root MuiIconButton-root hhr-plan-free-btn';
      btn.setAttribute(PLAN_UI_ATTR, 'free');
      btn.setAttribute('aria-label', 'Planificación libre');
      btn.title = 'Planificación libre';
      btn.append(freePlanIconSvg());
      let opening = false;
      btn.addEventListener('click', async event => {
        event.stopPropagation();
        if (opening) return;
        opening = true;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        try {
          await clickNativeFreePlanItem(card, null, true);
        } catch (err) {
          document.dispatchEvent(new CustomEvent('hhr-clinical-notice', {
            detail: { title: 'Planificación libre', message: err?.message || 'No se pudo abrir «Planificación libre».', error: true },
          }));
        } finally {
          opening = false;
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
        }
      });
      return btn;
    };
    const makeUniqueMenuItem = (template, getUniqueBtn) => {
      const item = document.createElement(template?.tagName === 'LI' ? 'li' : 'button');
      if (item.tagName === 'BUTTON') item.type = 'button';
      item.className = template?.className || 'MuiButtonBase-root MuiMenuItem-root';
      item.setAttribute('role', 'menuitem');
      item.tabIndex = 0;
      item.setAttribute(PLAN_UI_ATTR, 'menu-unique');
      item.textContent = 'Planificación única';
      item.addEventListener('click', event => {
        event.stopPropagation();
        const popover = item.closest('.MuiPopover-root, .MuiModal-root');
        const backdrop = popover?.querySelector('.MuiBackdrop-root');
        if (backdrop) backdrop.click();
        else item.closest('[role="menu"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const target = getUniqueBtn();
        if (target?.isConnected) void waitFrame().then(() => { if (target.isConnected) target.click(); });
      });
      return item;
    };
    const watchMoreButton = (moreBtn, card, uniqueBtn) => {
      const prev = watchedMoreBtns.get(moreBtn);
      if (prev) { prev.card = card; prev.uniqueBtn = uniqueBtn; return; }
      const onClick = () => { if (!silentFreeOpenDepth) lastCardMore = { card: entry.card, uniqueBtn: entry.uniqueBtn, moreBtn }; };
      const onKeydown = e => { if (e.key === 'Enter' || e.key === ' ') onClick(); };
      const entry = { card, uniqueBtn, onClick, onKeydown };
      watchedMoreBtns.set(moreBtn, entry);
      moreBtn.addEventListener('click', onClick, true);
      moreBtn.addEventListener('keydown', onKeydown, true);
    };
    // Single-attribute elements store a bare string instead of allocating a Set per slot (DEC-221).
    const set = (next, el, name, value = '') => {
      if (el.getAttribute(name) !== value) el.setAttribute(name, value);
      const cur = next.get(el);
      if (cur === undefined) next.set(el, name);
      else if (cur !== name) typeof cur === 'string' ? next.set(el, new Set([cur, name])) : cur.add(name);
    };
    const hasMark = (map, el, name) => { const e = map.get(el); return typeof e === 'string' ? e === name : Boolean(e?.has(name)); };
    // A page may end inside the shift. Point to the existing pager without assuming
    // that an unseen page has entries or moving the nurse away from the current rows.
    function shiftBoundary(columns, start, pager, next) {
      const [page, pages] = pager[1].nextElementSibling.textContent.split('/').map(Number);
      if (page < 1 || page > pages || !columns.every((c, i) => !i || c.at > columns[i - 1].at)) return '';
      const targets = [];
      const suggest = (button, number) => {
        if (button.disabled || button.getAttribute('aria-disabled') === 'true') return;
        set(next, button, attribute + '-shift-page');
        targets.push(number);
      };
      if (page > 1 && columns[0].at > start) suggest(pager[1], page - 1);
      if (page < pages && columns.at(-1).at < start + 11) suggest(pager[2], page + 1);
      if (!targets.length) return '';
      const count = columns.filter(c => c.at >= start && c.at < start + 12).length;
      const visible = count === 1 ? '1 horario' : count + ' horarios';
      return visible + ' del turno · Revisa ' + (targets.length > 1 ? 'págs. ' : 'pág. ') + targets.join(' y ');
    }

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
    let activeMain = null, hourTimer = 0, range = 'tomorrow';
    const bar = document.createElement('div');
    bar.className = 'hhr-shift-bar';
    const shift = document.createElement('strong');
    const choices = document.createElement('div');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'Horarios de la página actual');
    bar.append(shift, choices);
    for (const [key, caption] of [['shift','Turno actual'], ['tomorrow','Hasta mañana'], ['all','Toda la página']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.range = key;
      button.textContent = caption;
      button.addEventListener('click', () => {
        if (range === key || !activeMain?.contains(bar)) return;
        range = key;
        refresh(activeMain);
      });
      choices.append(button);
    }
    const ronda = globalThis.HhrFichaCarePlanRonda?.create({
      openFreePlan: (card, signal) => clickNativeFreePlanItem(card, signal, true),
      onRefresh: () => { if (activeMain?.isConnected) refresh(activeMain); },
    }) || null;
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
      const nowHour = Number(now.time.slice(0, 2));
      const start = nowHour < 8 ? -4 : nowHour < 20 ? 8 : 20;
      if (!main) range = 'tomorrow';
      const cards = main
        ? [...main.querySelectorAll('.MuiCard-root')].filter(card => !card.closest('dialog,[role="dialog"],[hidden],main [aria-hidden="true"]'))
        : [];
      const found = cards.map(card => [card, schedule(card)]).filter(([, plan]) => plan);
      activeMain = found.length ? main : null;
      if (activeMain) scheduleHourRollover();
      else clearHourRollover();
      const otherLabels = ronda?.labelsForCurrentEpisode() || null;
      // Read native computed styles for all cards in one pass before mutating DOM/attributes (DEC-155).
      const struckCells = new Set();
      const paintedMarksByCard = new Map();
      const isPaintedMark = mark => {
        if (mark.hasAttribute(attribute + '-mark')) return true;
        const key = `${mark.className}|${mark.style?.backgroundColor || ''}`;
        const cached = paintedMarkCache.get(mark);
        if (cached && cached.key === key) return cached.painted;
        const painted = getComputedStyle(mark).backgroundColor !== 'rgba(0, 0, 0, 0)';
        paintedMarkCache.set(mark, { key, painted });
        return painted;
      };
      for (const [card, plan] of found) {
        if (otherLabels && ronda?.isCareScheduleCard(card)) {
          for (const cell of plan.indicationCells) {
            if (/^otro$/.test(plain(cell.textContent)) && ronda.isStruckCell(cell)) struckCells.add(cell);
          }
        }
        if (plan.grid) {
          const paintedMarks = [];
          for (const slot of plan.grid.slots) {
            const mark = directChildWithClass(slot, 'MuiBox-root');
            if (mark && isPaintedMark(mark)) paintedMarks.push(mark);
          }
          paintedMarksByCard.set(card, paintedMarks);
        }
      }
      // The view is the stack that holds the scheduling cards and, at most, the switch above them.
      // With anything else in it, each card is still compacted and the stack keeps Eloísa's spacing.
      const view = found[0]?.[0].parentElement;
      const rest = view ? [...view.children].filter(child => child !== bar && !found.some(([card]) => card === child)) : [];
      let rangeEnabled = false;
      if (view && found.every(([card]) => card.parentElement === view) && rest.every(isFilter)) {
        set(next, view, attribute, 'view');
        rangeEnabled = found.some(([, plan]) => plan.grid);
        if (rangeEnabled) {
          if (bar.parentElement !== view) view.prepend(bar);
          if (rest.length === 1) set(next, view, attribute + '-with-filter');
          const caption = start === 8 ? 'Turno día · 08:00–20:00' : 'Turno noche · 20:00–08:00';
          if (shift.textContent !== caption) shift.textContent = caption;
          for (const button of choices.children) set(next, button, 'aria-pressed', String(button.dataset.range === range));
        }
        rest.forEach(filter => {
          set(next, filter, attribute, 'filter');
          const label = filter.querySelector('label');
          if (label) set(next, label, attribute + '-filter', 'all');
        });
      }
      if (!rangeEnabled) bar.remove();
      // A switch that shows what a card hides is drawn as an icon, as in the Resumen; its words stay its name.
      const filterOf = label => {
        const words = label.textContent.replace(/\s+/g, ' ').trim();
        set(next, label, attribute + '-filter', /^mostrar suspendidos$/i.test(words) ? 'suspended' : /^mostrar /i.test(words) ? 'hidden' : 'other');
        if (label.title !== words) label.title = words;
        named.add(label);
      };
      const activeRondaNodes = new Set(), activePlanUiNodes = new Set(), activeUniqueButtons = [];
      for (const [card, plan] of found) {
        set(next, card, attribute, 'card');
        if (isMedicationScheduleCard(card)) set(next, card, attribute + '-kind', 'medication');
        const headerAction = card.querySelector(':scope > .MuiCardHeader-root > .MuiCardHeader-action');
        for (const label of headerAction?.querySelectorAll('label') || []) {
          if (label.querySelector('input[type="checkbox"]')) filterOf(label);
        }
        const careCard = Boolean(ronda?.isCareScheduleCard(card));
        const careEditable = careCard && plan.select;
        const toolsVisible = Boolean(plan.tools && !plan.tools.querySelector('.MuiCollapse-hidden'));
        if (careEditable && headerAction && !toolsVisible) {
          set(next, headerAction, attribute + '-care-actions');
          let headerBtn = headerAction.querySelector(`:scope > [${RONDA_ATTR}="card"]`);
          if (!headerBtn) { headerBtn = ronda.makeButton(card, 'card'); headerAction.prepend(headerBtn); }
          activeRondaNodes.add(headerBtn);
        }
        if (plan.empty) set(next, plan.table, attribute + '-empty');
        set(next, plan.indicationHead, attribute + '-indication', 'head');
        if (plan.blankHours) set(next, plan.blankHours, attribute + '-no-hours');
        const pager = plan.indicationHead.querySelectorAll('button');
        const paginated = pager.length === 3 && plain(pager[0].textContent) === 'ir a hoy' &&
            /^\d+\s*\/\s*\d+$/.test(pager[1].nextElementSibling?.textContent.trim()) &&
            pager[1].nextElementSibling.nextElementSibling === pager[2];
        if (paginated) {
          for (const [button, label] of [[pager[1], 'Página anterior'], [pager[2], 'Página siguiente']]) {
            if (button.textContent.trim() || !button.querySelector('svg') || nativeName(button, hints.has(button))) continue;
            if (button.title !== label) button.title = label;
            named.add(button);
          }
        }
        let activeOtherIdx = 0, finalizedOtherIdx = 0;
        for (const cell of plan.indicationCells) {
          set(next, cell, attribute + '-indication', 'cell');
          if (careCard && otherLabels && /^otro$/.test(plain(cell.textContent))) {
            const struck = struckCells.has(cell);
            const rawLabel = struck ? otherLabels.finalized[finalizedOtherIdx++] : otherLabels.active[activeOtherIdx++];
            const formatted = ronda.formatOtherCareLabel(rawLabel);
            const target = cell.querySelector('p, span') || cell;
            if (formatted) set(next, target, attribute + '-other-detail', ` (${formatted})`);
          }
        }
        // Narrow indication column so the schedule grid gets visual priority; each day takes a proportional
        // share of the grid matching its hour count, keeping every hour and slot aligned (owner, 02-12-2026).
        if (plan.grid) {
          const {row, days, hours, slotContainers, slotRows, slots} = plan.grid;
          const groups = scheduleDays(days, now);
          const columns = groups.flatMap(group => group.columns);
          const inShift = at => at >= start && at < start + 12;
          const inRange = at => range === 'shift' ? inShift(at) : at >= Math.min(0, start) && at < 48;
          // Never blank an entire page, hide a focused control or crop a partially recognized grid.
          const known = groups.every(g => g.columns.length) && columns.every(c => Number.isFinite(c.at));
          const matches = known && columns.some(c => inRange(c.at));
          const filtering = rangeEnabled && range !== 'all' && matches;
          const hide = (c, i) => filtering && !inRange(c.at) && !c.hour.contains(document.activeElement) &&
            !slotRows.some(list => list[i].contains(document.activeElement));
          const hidden = columns.map(hide);
          const total = hidden.filter(Boolean).length;
          if (rangeEnabled && range !== 'all') {
            let note = '';
            if (!known) note = 'Página sin filtrar';
            else if (!matches) note = range === 'shift' ? 'Fuera del turno · Página completa' : 'Página fuera del rango';
            else if (!columns.some(c => inShift(c.at))) {
              note = paginated && (!pager[1].disabled || !pager[2].disabled)
                ? 'Turno no visible · Revisa otras páginas' : 'Sin horas del turno en esta página';
            } else {
              if (paginated) note = shiftBoundary(columns, start, pager, next);
              if (!note && total) note = (hours.length - total) + ' de ' + hours.length + ' horarios';
            }
            const title = note && card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title');
            if (title) set(next, title, attribute + '-range-note', note);
          }
          const size = String(hours.length - total);
          if (card.style.getPropertyValue('--hhr-plan-hours') !== size) card.style.setProperty('--hhr-plan-hours', size);
          sized.add(card);
          set(next, row, attribute + '-days');
          for (const container of slotContainers) set(next, container, attribute + '-slots');
          let i = 0, nowCol = -1;
          for (const {day, label, caption, columns:items} of groups) {
            const count = String(items.length - hidden.slice(i,i+items.length).filter(Boolean).length);
            set(next, day, attribute + '-day', count);
            if (count === '0') set(next, day, attribute + '-outside');
            if (day.style.getPropertyValue('--hhr-plan-day-hours') !== count) day.style.setProperty('--hhr-plan-day-hours', count);
            sizedDays.add(day);
            if (caption) set(next, label, attribute + '-day-label', caption);
            for (const {hour, leaf, at} of items) {
              set(next, hour, attribute + '-hour');
              const converted = leaf && hour24(leaf.textContent);
              if (converted) set(next, leaf, attribute + '-hour-24', converted);
              if (at === nowHour && nowCol < 0) nowCol = i;
              const flag = hidden[i] ? '-outside' : inShift(at) ? '-shift' : '';
              if (flag) {
                set(next, hour, attribute + flag);
                for (const list of slotRows) set(next, list[i], attribute + flag);
              }
              i++;
            }
          }
          for (const slot of slots) set(next, slot, attribute + '-slot');
          for (const mark of paintedMarksByCard.get(card) || []) set(next, mark, attribute + '-mark');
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
        if (careEditable && toolsVisible) {
          const planningRow = plan.buttons[0]?.parentElement;
          if (planningRow) {
            let barBtn = planningRow.querySelector(`:scope > [${RONDA_ATTR}="toolbar"]`);
            const moreTarget = plan.buttons.find(isMoreButton);
            if (!barBtn) {
              barBtn = ronda.makeButton(card, 'toolbar');
              if (moreTarget) moreTarget.before(barBtn);
              else planningRow.append(barBtn);
            }
            activeRondaNodes.add(barBtn);
          }
        }
        if (plan.selection) {
          set(next, plan.tools, attribute + '-selection');
          set(next, plan.selection.count, attribute + '-count');
          if (plan.selection.cancel) set(next, plan.selection.cancel, attribute + '-cancel');
        }
        for (const again of plan.repeats) set(next, again, attribute + '-repeat');
        const toolBtns = plan.tools ? plan.buttons : [];
        const uniqueBtn = toolBtns.find(b => /^planificacion unica$/i.test(plain(nativeName(b, hints.has(b))))) || null;
        const moreBtn = toolBtns.find(isMoreButton) || null;
        if (uniqueBtn && moreBtn && uniqueBtn.parentElement) {
          set(next, uniqueBtn, attribute + '-tucked', 'unique');
          activeUniqueButtons.push(uniqueBtn);
          watchMoreButton(moreBtn, card, uniqueBtn);
          let freeBtn = uniqueBtn.parentElement.querySelector(`:scope > [${PLAN_UI_ATTR}="free"]`);
          if (!freeBtn) { freeBtn = makeFreeButton(card); uniqueBtn.before(freeBtn); }
          else if (freeBtn.nextElementSibling !== uniqueBtn) uniqueBtn.before(freeBtn);
          set(next, freeBtn, attribute + '-caption', 'Libre');
          activePlanUiNodes.add(freeBtn);
        }
        for (const button of toolBtns) {
          const name = nativeName(button, hints.has(button));
          const menu = !name && isMoreButton(button);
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
                el => !el.matches(skippedChild) && !el.matches('button,form,.MuiDialogContent-root,[data-hhr-free-plan-ui],[data-hhr-care-picker-ui]') &&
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
            if (role) {
              set(next, btn, attribute + '-detail-role', role);
              const svg = btn.querySelector('svg');
              if (svg && ['edit', 'delete', 'more'].includes(role)) set(next, svg, 'data-hhr-icon-kind', role);
            }
          }
          set(next, detail.body, attribute + '-detail', 'body');
          for (const {row, icon, lines} of detail.rows) {
            set(next, row, attribute + '-detail', 'row');
            set(next, icon, attribute + '-detail', 'icon');
            if (globalThis.HhrSharedUtils?.materialIconKind?.(icon) === 'person') set(next, icon, 'data-hhr-icon-kind', 'person');
            set(next, lines[0], attribute + '-detail', 'primary');
            for (const extra of lines.slice(1)) set(next, extra, attribute + '-detail', 'secondary');
          }
          markButtons(next, detail.body);
        }
        for (const menu of document.querySelectorAll('.MuiMenu-paper, .MuiPopover-paper')) {
          if (isForeignPaper(menu) || menu.closest('[data-hhr-daily-reports-menu]')) continue;
          if (menu.querySelector('[role="menuitem"]')) {
            set(next, menu, attribute + '-menu', 'menu');
            const freeItem = !silentFreeOpenDepth && [...menu.querySelectorAll('[role="menuitem"]')]
              .find(item => !item.hasAttribute(PLAN_UI_ATTR) && /^planificacion libre$/.test(plain(item.textContent)));
            const resolveUnique = () => (lastCardMore?.uniqueBtn?.isConnected ? lastCardMore.uniqueBtn : activeUniqueButtons[0] || null);
            if (freeItem && resolveUnique()) {
              set(next, freeItem, attribute + '-menu-tucked', 'free');
              let uniqueItem = freeItem.parentElement?.querySelector(`:scope > [${PLAN_UI_ATTR}="menu-unique"]`);
              if (!uniqueItem) { uniqueItem = makeUniqueMenuItem(freeItem, resolveUnique); freeItem.before(uniqueItem); }
              activePlanUiNodes.add(uniqueItem);
            }
          } else if (openPlanDialog && menu.querySelector('[role="listbox"]')) {
            set(next, menu, attribute + '-menu', 'list');
          }
        }
      }
      globalThis.HhrFichaFreePlan?.clearAll(activeFreePlanPapers);
      if (!found.length) ronda?.abortIfIdle(main, activeFreePlanPapers);
      clearInjected(`[${RONDA_ATTR}]`, activeRondaNodes);
      clearInjected(`[${PLAN_UI_ATTR}]`, activePlanUiNodes);
      if (!main) {
        detachWatchedMoreBtns(null);
        silentFreeOpenDepth = 0; document.documentElement?.removeAttribute?.('data-hhr-plan-menu-silent'); lastCardMore = null;
      } else {
        detachWatchedMoreBtns(new Set(activeUniqueButtons.map(b => findMoreButtonInCard(b.closest('[data-hhr-plan="card"]'))).filter(Boolean)));
      }
      for (const card of sizedBefore) if (!sized.has(card)) card.style.removeProperty('--hhr-plan-hours');
      for (const day of sizedDaysBefore) if (!sizedDays.has(day)) day.style.removeProperty('--hhr-plan-day-hours');
      sizedBefore = sized;
      sizedDaysBefore = sizedDays;
      for (const [el, names] of marks) {
        if (typeof names === 'string') { if (!hasMark(next, el, names)) el.removeAttribute(names); }
        else for (const name of names) if (!hasMark(next, el, name)) el.removeAttribute(name);
      }
      for (const button of hints) if (!named.has(button)) button.removeAttribute('title');
      marks = next; hints = named;
    }
    return Object.freeze({refresh, clear:() => refresh(null)});
  };
  globalThis.HhrFichaCarePlan = Object.freeze({create});
})();
