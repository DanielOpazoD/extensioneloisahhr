/** Navigate the date groups already rendered by Eloísa's native Historial. */
(() => {
  'use strict';
  const HOST_ID = 'hhr-history-date-navigation';
  const STYLE_ID = HOST_ID + '-styles';
  const NOVELTY_HASH = '#hhr-ultima-publicacion';
  const medicalRole = /^m[eé]dic[oa](?:\s+(?:cirujan[oa]|especialista|tratante))?$/i;
  const railCss = `
    @scope (html[data-hhr-ficha-theme]) {
    @media screen {
      [data-hhr-history-timeline] > .MuiBox-root > .MuiCard-root {
        margin-block-end:6px !important;
      }
      [data-hhr-history-timeline] > .MuiBox-root > .MuiCard-root > :is(.MuiCardHeader-root,.MuiCardContent-root) {
        padding-block:6px !important; padding-inline:clamp(8px,1vw,14px) !important;
      }
      [data-hhr-history-timeline] > .MuiBox-root > .MuiCard-root > .MuiCardHeader-root { margin-block-end:0 !important; }
    }
    @media screen {
      [data-hhr-history-timeline] > .MuiBox-root > [data-hhr-history-chip-head] {
        position:sticky; top:var(--hhr-history-top,0px); z-index:var(--hhr-layer-sticky, 3); width:fit-content; max-width:100%; margin-inline:auto; }
      [data-hhr-history-inline] {
        display:flex; flex-wrap:wrap; align-items:baseline; gap:3px 10px;
        padding:7px clamp(8px,1vw,14px) !important; }
      [data-hhr-history-inline] > :is(.MuiCardHeader-root,.MuiCardContent-root),
      [data-hhr-history-inline] > .MuiCardHeader-root > .MuiCardHeader-content { display:contents; }
      [data-hhr-history-inline] .MuiCardHeader-action { order:-4; margin:0; align-self:baseline; font-variant-numeric:tabular-nums; }
      [data-hhr-history-inline] > .MuiCardContent-root > p:first-child { order:-3; margin:0; }
      [data-hhr-history-inline] .MuiCardHeader-avatar { order:-2; margin:0; }
      [data-hhr-history-inline] .MuiCardHeader-title { order:-1; }
      [data-hhr-history-inline] > .MuiCardContent-root > :not(:first-child) { flex:1 0 100%; min-width:0; }
      /* Some categories put their name inside the first stack of the content. */
      [data-hhr-history-inline] [data-hhr-history-flat] { display:contents; }
      [data-hhr-history-flat] > p:first-child { order:-3; margin:0; }
      [data-hhr-history-flat] > :not(:first-child) { flex:1 0 100%; min-width:0; }
      [data-hhr-history-inline="evolution"][data-hhr-history-evo-joined],
      [data-hhr-history-inline="evolution"] + [data-hhr-history-inline="evolution"] {
        margin-block:0 !important; box-shadow:none !important; border-radius:0 !important; padding-block:4px !important;
      }
      [data-hhr-history-inline="evolution"] + [data-hhr-history-inline="evolution"] { border-top:1px solid #dce5e2; }
      [data-hhr-history-inline="evolution"] .MuiCardHeader-subheader { margin:0; }
    }
    }
    [data-hhr-history-rail] { display:flex; }
    [data-hhr-history-rail] > [role="tab"] { flex-shrink:0; }
    [data-hhr-history-rail] > [data-hhr-history-tab] ~ [role="tab"] { order:2; }
    [data-hhr-history-scroll] { overflow-x:auto !important; scrollbar-width:none; }
    html[data-hhr-ficha-theme] .MuiChip-root[data-hhr-history-new] {
      background:#e8f3ee; color:var(--hhr-ficha-action, #225a45); border-radius:var(--hhr-ficha-radius-small, 4px); height:16px;
      font-size:10px; font-weight:600; vertical-align:middle;
    }
    html[data-hhr-ficha-theme] [data-hhr-history-new] > .MuiChip-label { padding-inline:5px; }
    .MuiCard-root[data-hhr-history-novelty-target] { outline:2px solid #a36b23; outline-offset:-2px; }
  `;
  const historyTodayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const historyDayFmt = new Intl.DateTimeFormat('es-CL', {
    timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric',
  });
  const dateLabel = label => {
    if (/^(Hoy|Ayer)$/i.test(label)) {
      const parts = historyTodayFmt.formatToParts(new Date());
      const part = type => Number(parts.find(item => item.type === type)?.value);
      const day = new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
      if (/^Ayer$/i.test(label)) day.setUTCDate(day.getUTCDate() - 1);
      return label + ' · ' + historyDayFmt.format(day);
    }
    return /^\d{2}[-/]\d{2}[-/]\d{4}$/.test(label) ? label : '';
  };
  const create = ({ onNoveltyUnavailable = () => {} } = {}) => {
    let host = null;
    let groups = [];
    let encounterId = '';
    let tab = null;
    let rail = null;
    let horizontalScroll = null;
    let timelineRoot = null;
    // The item of the timeline and the grid around it, which the sheet asks instead of a :has() of every grid.
    let timelineGrid = null;
    const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
    const markGrid = (timeline, pendingGrid = null) => {
      const item = timeline?.parentElement, grid = item?.parentElement;
      const next = item?.matches(GRID_ITEM) && grid?.matches('.MuiGrid-container') ? grid : pendingGrid;
      if (timelineGrid && timelineGrid !== next) {
        timelineGrid.removeAttribute('data-hhr-history-grid');
        for (const el of timelineGrid.querySelectorAll('[data-hhr-history-item],[data-hhr-history-filters],[data-hhr-history-field]')) {
          el.removeAttribute('data-hhr-history-item');
          el.removeAttribute('data-hhr-history-filters');
          el.removeAttribute('data-hhr-history-field');
        }
      }
      timelineGrid = next;
      if (!next) return;
      next.toggleAttribute('data-hhr-history-grid', true);
      for (const child of next.children) child.toggleAttribute('data-hhr-history-item', child === item);
      const first = next.firstElementChild;
      const isFilters = Boolean(first?.matches(GRID_ITEM) && first.querySelector('form') && !first.contains(timeline));
      for (const child of next.children) {
        child.toggleAttribute('data-hhr-history-filters', isFilters && child === first);
      }
      if (isFilters) {
        for (const ctrl of first.querySelectorAll('.MuiFormControl-root')) {
          ctrl.toggleAttribute('data-hhr-history-field', Boolean(ctrl.querySelector(':scope > .MuiInputLabel-root')));
        }
      }
    };
    let newBadges = new Set(), newBadgeCards = new Set(), dayHeads = new Set(), chipHeads = new Set();
    let avatarMarks = new Map(), kvMarks = new Set(), kvEmptyMarks = new Set(), kvStacks = new Set();
    let inlineEvents = new Set(), joinedEvos = new Set(), names = new Map(), quietLines = new Map(), times = new Map();
    // What Eloísa draws in its own grey or light weight is read once per node: the view's own style must not make it forget.
    const nativeLook = new WeakMap();
    const lookOf = line => {
      if (!nativeLook.has(line)) {
        const style = getComputedStyle(line);
        nativeLook.set(line, line.matches('p.MuiTypography-body2') && /^rgba?\(128, 128, 128(?:, 1)?\)$/.test(style.color) ? 'quiet' :
          line.matches('span.MuiTypography-body1') && style.fontWeight === '300' ? 'light' : '');
      }
      return nativeLook.get(line);
    };
    let flatStacks = new Set();
    let dayEdges = new Map();
    let dayLabels = new Map();
    // The category every other event has («Médica») is not repeated under each one; the exceptions keep theirs
    // (owner, 28-11-2026).
    let usualChips = new Set();
    const clearReading = () => {
      usualChips.forEach(chip => chip.removeAttribute('data-hhr-history-usual'));
      usualChips = new Set();
    };
    let selected = -1;
    let frame = 0;
    let selectEl = null, prevButton = null, nextButton = null, lastTopInset = '';
    let novelty;
    let noveltyTimeout, visibilityTimer;
    let highlighted;
    let scroller = window;
    let disposed = false;
    const cancelNovelty = () => {
      clearTimeout(noveltyTimeout);
      clearTimeout(visibilityTimer);
      novelty = undefined;
    };
    const clearHighlight = () => {
      if (!highlighted) return;
      const { card, tabIndex } = highlighted;
      card.removeAttribute('data-hhr-history-novelty-target');
      if (tabIndex === null) card.removeAttribute('tabindex');
      else card.setAttribute('tabindex', tabIndex);
      highlighted = undefined;
    };
    const clear = () => {
      host?.remove();
      clearHighlight();
      newBadges.forEach(chip => chip.removeAttribute('data-hhr-history-new'));
      newBadges.clear();
      newBadgeCards.forEach(card => card.removeAttribute('data-hhr-history-has-new'));
      newBadgeCards.clear();
      dayHeads.forEach(head => head.removeAttribute('data-hhr-history-day-head'));
      dayHeads.clear();
      chipHeads.forEach(head => head.removeAttribute('data-hhr-history-chip-head'));
      chipHeads.clear();
      avatarMarks.forEach((_kind, av) => av.removeAttribute('data-hhr-history-avatar'));
      avatarMarks = new Map();
      kvMarks.forEach(span => span.removeAttribute('data-hhr-history-kv'));
      kvMarks.clear();
      kvEmptyMarks.forEach(span => span.removeAttribute('data-hhr-history-kv-empty'));
      kvEmptyMarks.clear();
      kvStacks.forEach(stack => stack.removeAttribute('data-hhr-history-kv-stack'));
      kvStacks.clear();
      rail?.removeAttribute('data-hhr-history-rail');
      tab?.removeAttribute('data-hhr-history-tab');
      horizontalScroll?.removeAttribute('data-hhr-history-scroll');
      host = null;
      selectEl = prevButton = nextButton = null;
      lastTopInset = '';
      rail = null;
      horizontalScroll = null;
      inlineEvents.forEach(card => {
        card.removeAttribute('data-hhr-history-inline');
        card.removeAttribute('data-hhr-history-kind');
      });
      inlineEvents.clear();
      joinedEvos.forEach(card => card.removeAttribute('data-hhr-history-evo-joined'));
      joinedEvos.clear();
      for (const line of names.keys()) line.removeAttribute('data-hhr-author');
      names = new Map();
      for (const line of times.keys()) line.removeAttribute('data-hhr-history-time');
      times = new Map();
      quietLines.forEach((look, line) => line.removeAttribute('data-hhr-history-' + look));
      quietLines = new Map();
      flatStacks.forEach(stack => stack.removeAttribute('data-hhr-history-flat'));
      flatStacks.clear();
      dayEdges.forEach((_edge, box) => box.removeAttribute('data-hhr-history-edge'));
      dayEdges.clear();
      dayLabels.forEach((_label, chip) => chip.removeAttribute('data-hhr-history-day'));
      clearReading();
      dayLabels.clear();
      timelineRoot?.style.removeProperty('--hhr-history-top');
      timelineRoot?.removeAttribute('data-hhr-history-timeline');
      timelineRoot = null;
      markGrid(null);
      groups = [];
      selected = -1;
    };
    const visibleTop = (scrollerRect = null) => {
      const scrollTop = scroller === window ? 0 : (scrollerRect || scroller.getBoundingClientRect()).top;
      // The bar that holds the tabs can be taller than the list of tabs: a day must stop below all of it.
      const bar = rail.closest('.MuiAppBar-root') || rail;
      return Math.max(scrollTop, rail.getBoundingClientRect().bottom, bar === rail ? 0 : bar.getBoundingClientRect().bottom);
    };
    const update = () => {
      frame = 0;
      if (!host?.isConnected || !groups.length) return;
      // Read phase: gather all layout metrics before mutating --hhr-history-top or controls.
      const scrollerRect = scroller === window ? null : scroller.getBoundingClientRect();
      const top = visibleTop(scrollerRect);
      const insetValue = Math.max(0, top - (scrollerRect ? scrollerRect.top : 0)) + 'px';
      const boundary = top + 16;
      let index = 0;
      groups.forEach((group, candidate) => {
        if (group.element.getBoundingClientRect().top <= boundary) index = candidate;
      });
      const scrollElement = scroller === window ? document.scrollingElement : scroller;
      const viewportHeight = scroller === window ? innerHeight : scrollElement.clientHeight;
      const offset = scroller === window ? window.scrollY : scrollElement.scrollTop;
      const bottom = scroller === window ? innerHeight : scrollerRect.top + scrollElement.clientTop + viewportHeight;
      const last = groups[groups.length - 1].element.getBoundingClientRect();
      if (scrollElement?.scrollHeight > viewportHeight + 2 && offset + viewportHeight >= scrollElement.scrollHeight - 2 &&
          last.top < bottom && last.bottom > boundary) index = groups.length - 1;
      // Write phase: avoid redundant CSS custom property invalidations.
      if (lastTopInset !== insetValue) {
        lastTopInset = insetValue;
        timelineRoot.style.setProperty('--hhr-history-top', insetValue);
      }
      if (selected !== index) {
        selected = index;
        if (selectEl) selectEl.value = String(index);
      }
      if (prevButton) prevButton.disabled = index === 0;
      if (nextButton) nextButton.disabled = index === groups.length - 1;
    };
    const scheduleUpdate = () => {
      if (!disposed && !frame && host?.isConnected && groups.length) frame = window.requestAnimationFrame(update);
    };
    const jumpTo = element => {
      if (!host?.isConnected || !element?.isConnected) return;
      const divider = element.matches('.MuiCard-root') ? element.parentElement.firstElementChild : null;
      const inset = divider?.getBoundingClientRect().height || 0;
      const align = () => scroller.scrollBy({
        top: element.getBoundingClientRect().top - visibleTop() - inset - 12,
        behavior: 'instant',
      });
      align();
      // A sticky native header can change position during the first scroll.
      window.cancelAnimationFrame(frame);
      update();
      align();
      scheduleUpdate();
    };
    const jump = index => jumpTo(groups[index]?.element);
    const revealDates = () => {
      if (!host?.isConnected) return;
      const bounds = horizontalScroll.getBoundingClientRect();
      const dates = host.getBoundingClientRect();
      const left = tab.getBoundingClientRect().left;
      if (dates.right > bounds.right) horizontalScroll.scrollLeft += Math.ceil(dates.right - bounds.right + 4);
      else if (left < bounds.left) horizontalScroll.scrollLeft -= Math.ceil(bounds.left - left + 4);
    };
    const resize = () => {
      revealDates();
      scheduleUpdate();
    };
    const mount = (timeline, tabList) => {
      rail = tabList;
      timelineRoot = timeline;
      timeline.setAttribute('data-hhr-history-timeline', '');
      horizontalScroll = rail.closest('.MuiTabs-scroller') || rail;
      const existingStyle = document.getElementById(STYLE_ID);
      if (existingStyle) {
        if (existingStyle.textContent !== railCss) existingStyle.textContent = railCss;
      } else {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = railCss;
        document.head.append(style);
      }
      rail.setAttribute('data-hhr-history-rail', '');
      tab.setAttribute('data-hhr-history-tab', '');
      horizontalScroll.setAttribute('data-hhr-history-scroll', '');
      host = document.createElement('div');
      host.id = HOST_ID;
      host.style.cssText = 'display:flex;align-items:center;flex:none;order:1;margin-inline:6px;';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          :host { color-scheme: light; }
          nav {
            display:flex;align-items:center;gap:3px;white-space:nowrap;
            font:12px/1.4 var(--hhr-ficha-sans, system-ui, sans-serif);color:var(--hhr-ficha-ink, #22333a);
          }
          button,select {
            box-sizing:border-box;height:var(--hhr-ficha-button, 26px);border:1px solid #d7e1df;border-radius:var(--hhr-ficha-button-radius, 6px);
            background:#fff;color:var(--hhr-ficha-focus, #086b63);font:inherit;
          }
          button { width:24px;flex:none;cursor:pointer;font-size:18px; }
          select { width:136px;padding:0 5px;cursor:pointer; }
          button:hover:not(:disabled),select:hover { background:#edf7f4; }
          button:disabled { opacity:.4;cursor:default; }
          :focus-visible { outline:2px solid #086b63;outline-offset:2px; }
        </style>
        <nav aria-label="Navegar por fechas del historial">
            <button type="button" data-step="-1" aria-label="Fecha más reciente">‹</button>
            <select aria-label="Fecha del historial" title="Fechas cargadas en el historial"></select>
            <button type="button" data-step="1" aria-label="Fecha anterior">›</button>
        </nav>`;
      selectEl = shadow.querySelector('select');
      prevButton = shadow.querySelector('[data-step="-1"]');
      nextButton = shadow.querySelector('[data-step="1"]');
      shadow.querySelectorAll('button').forEach(button => {
        button.addEventListener('click', () => jump(selected + Number(button.dataset.step)));
      });
      selectEl.addEventListener('change', event => jump(Number(event.target.value)));
      // Append after the native tabs in the DOM so MUI retains its tab indices.
      rail.append(host);
      scroller = window;
      for (let parent = timeline; parent && parent !== document.body; parent = parent.parentElement) {
        if (/(auto|scroll)/.test(window.getComputedStyle(parent).overflowY)) {
          scroller = parent;
          break;
        }
      }
    };
    const refresh = nextEncounterId => {
      if (disposed) return;
      if (encounterId !== nextEncounterId) { cancelNovelty(); clear(); }
      encounterId = nextEncounterId;
      const targetMinute = location.hash.startsWith(NOVELTY_HASH + '=')
        ? location.hash.slice(NOVELTY_HASH.length + 1) : '';
      if (nextEncounterId && (location.hash === NOVELTY_HASH || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(targetMinute)) &&
          location.pathname.replace(/\/$/, '') === '/dashboard/encounter-list-nurse/' + nextEncounterId) {
        cancelNovelty();
        clearHighlight();
        history.replaceState(history.state, '', location.pathname + location.search);
        novelty = { tab: null, opened: false, minute: targetMinute };
        // A CSS fade can reveal the tab or its cards without another DOM mutation.
        // Do not replay the native click or issue a new read.
        const path = location.pathname;
        const checkVisibility = () => {
          if (!novelty || path !== location.pathname || encounterId !== nextEncounterId) return;
          refresh(nextEncounterId);
          if (novelty) visibilityTimer = setTimeout(checkVisibility, 600);
        };
        visibilityTimer = setTimeout(checkVisibility, 180);
        noveltyTimeout = setTimeout(() => {
          cancelNovelty();
          onNoveltyUnavailable();
        }, 15_000);
      }
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'))
        .filter(element => element.textContent.trim() === 'Historial');
      if (!novelty && !tabs.some(tab => tab.getAttribute('aria-selected') === 'true')) { clear(); return; }
      const nextTab = tabs.find(tab => tab.getClientRects().length);
      const tabList = nextTab?.parentElement;
      if (!nextEncounterId || !tabList?.matches('[role="tablist"]')) { clear(); return; }
      if (nextTab.getAttribute('aria-selected') !== 'true') {
        if (novelty?.opened) cancelNovelty();
        if (novelty && novelty.tab !== nextTab && !nextTab.matches(':disabled,[aria-disabled="true"]')) {
          novelty.tab = nextTab;
          nextTab.click();
        }
        clear();
        return;
      }
      if (novelty) novelty.opened = true;
      // Native groups: a date Chip in its own Stack, followed by event Cards.
      // Ignore dates inside cards (birth dates, orders, notes) and hidden tab panels.
      const candidates = Array.from(document.querySelectorAll('.MuiChip-label')).flatMap(chip => {
        const label = dateLabel(chip.textContent.trim());
        const divider = chip.closest('.MuiChip-root')?.parentElement;
        const element = divider?.parentElement;
        if (!label || !element?.matches('.MuiBox-root') ||
            element.firstElementChild !== divider || divider.children.length !== 1 ||
            !divider.nextElementSibling?.matches('.MuiCard-root') ||
            !chip.getClientRects().length || chip.closest('#hhr-prescription-print-modal')) return [];
        return [{ element, label, chip }];
      });
      const timeline = candidates[0]?.element.parentElement;
      const nextGroups = candidates.filter(group => group.element.parentElement === timeline);
      if (!timeline || !nextGroups.length) {
        // The filter form can arrive long before the first history entry, or without any entries.
        if (timelineRoot) clear();
        const range = document.querySelector(globalThis.HhrEloisaMap.select.historyRange);
        const filters = range?.closest('form')?.closest(GRID_ITEM);
        const grid = filters?.parentElement;
        markGrid(null, grid?.matches('.MuiGrid-container') && grid.firstElementChild === filters ? grid : null);
        return;
      }
      if (tab !== nextTab || host?.parentElement !== tabList || timelineRoot !== timeline) clear();
      tab = nextTab;
      const changed = groups.length !== nextGroups.length || nextGroups.some((group, index) =>
        group.element !== groups[index]?.element || group.label !== groups[index]?.label);
      groups = nextGroups;
      // Eloísa opens each day with a dated box and gives most later events a box of their own.
      // Every card of the timeline is an event, whichever box holds it.
      const boxes = [...timeline.children].filter(el => el.matches('.MuiBox-root'));
      const nextInline = new Map(), nextFlat = new Set(), nextNames = new Map(), nextQuiet = new Map(), nextTimes = new Map();
      const nextAvatars = new Map(), nextKv = new Set(), nextKvEmpty = new Set(), nextKvStacks = new Set();
      for (const box of boxes) {
        for (const card of box.querySelectorAll(':scope > .MuiCard-root')) {
          const header = card.querySelector(':scope > .MuiCardHeader-root');
          const time = header?.querySelector('.MuiCardHeader-action');
          const body = card.querySelector(':scope > .MuiCardContent-root');
          // The category is the first paragraph of the content, or of its only stack.
          let category = body?.querySelector(':scope > p.MuiTypography-root:first-child'), flat = null;
          if (!category && body?.children.length === 1 && body.firstElementChild.matches('div.MuiStack-root')) {
            flat = body.firstElementChild;
            category = flat.querySelector(':scope > p.MuiTypography-root:first-child');
          }
          if (category && header?.querySelector('.MuiCardHeader-title') && /^\d{1,2}:\d{2}(?:\s*(?:h|hrs?))?\.?$/i.test(time?.textContent.trim()) &&
              !header.querySelector('button,a,input,[tabindex]') && !category.children.length) {
            nextInline.set(card, category.textContent.trim());
            const avatar = header.querySelector('.MuiCardHeader-avatar');
            if (avatar) nextAvatars.set(avatar, avatar.querySelector('img,svg') ? 'media' : 'letter');
            for (const span of card.querySelectorAll('.MuiStack-root > span.MuiTypography-root')) {
              const kids = span.children;
              if (kids.length >= 2 && kids[kids.length - 1].matches('span.MuiTypography-root') &&
                  kids[kids.length - 2].matches('span.MuiTypography-root')) {
                nextKv.add(span);
                if (kids[kids.length - 1].matches(':empty')) nextKvEmpty.add(span);
                if (span.parentElement) nextKvStacks.add(span.parentElement);
              }
            }
            // «08:15 hrs» reads «08:15»: the hour of the margin needs no word (owner, 28-11-2026).
            const clock = /^(\d{1,2}:\d{2})\s*(?:h|hrs?)\.?$/i.exec(time.textContent.trim())?.[1];
            if (clock) nextTimes.set(time, clock);
            if (flat) nextFlat.add(flat);
            // Eloísa writes some details in a grey that reads at 3.9:1 and some values in a light weight (300)
            // beside their label (500). The grey takes the soft ink of the view; the value, the weight of the text.
            for (const line of (flat || body).querySelectorAll('p.MuiTypography-body2, span.MuiTypography-body1')) {
              const look = lookOf(line);
              if (look) nextQuiet.set(line, look);
            }
            // Who signs the event reads as a first name and a first surname, as in the summary. One of
            // the two lines of the header is the role; the other, with no element inside, is the name.
            const naming = globalThis.HhrFichaProfessionalName;
            const lines = [header.querySelector('.MuiCardHeader-title'), header.querySelector('.MuiCardHeader-subheader')];
            for (const [roleLine, nameLine] of [lines, [...lines].reverse()]) {
              if (!naming || !roleLine || !nameLine || nameLine.children.length ||
                  !naming.isProfession(roleLine.textContent) || naming.isProfession(nameLine.textContent)) continue;
              const brief = naming.short(nameLine.textContent);
              if (brief && brief !== nameLine.textContent.trim().replace(/\s+/g, ' ')) nextNames.set(nameLine, brief);
              break;
            }
          }
        }
      }
      for (const line of names.keys()) if (!nextNames.has(line)) line.removeAttribute('data-hhr-author');
      for (const [line, brief] of nextNames) if (line.getAttribute('data-hhr-author') !== brief) line.setAttribute('data-hhr-author', brief);
      names = nextNames;
      for (const line of times.keys()) if (!nextTimes.has(line)) line.removeAttribute('data-hhr-history-time');
      for (const [line, clock] of nextTimes) if (line.getAttribute('data-hhr-history-time') !== clock) line.setAttribute('data-hhr-history-time', clock);
      times = nextTimes;
      for (const card of inlineEvents) if (!nextInline.has(card)) {
        card.removeAttribute('data-hhr-history-inline');
        card.removeAttribute('data-hhr-history-kind');
      }
      for (const [card, category] of nextInline) {
        const style = /^evoluci[oó]n$/i.test(category) ? 'evolution' : '';
        if (card.getAttribute('data-hhr-history-inline') !== style) card.setAttribute('data-hhr-history-inline', style);
        // Medical and nursing notes read alike. Every other category is an event of the day.
        const kind = /^evoluci[oó]n(?: de enfermer[ií]a| m[eé]dica)?$/i.test(category) ? 'note' : '';
        if (kind) { if (card.getAttribute('data-hhr-history-kind') !== kind) card.setAttribute('data-hhr-history-kind', kind); }
        else card.removeAttribute('data-hhr-history-kind');
      }
      const nextJoined = new Set();
      for (const card of nextInline.keys()) {
        if (card.getAttribute('data-hhr-history-inline') === 'evolution' &&
            card.nextElementSibling?.getAttribute('data-hhr-history-inline') === 'evolution') {
          nextJoined.add(card);
        }
      }
      joinedEvos.forEach(card => { if (!nextJoined.has(card)) card.removeAttribute('data-hhr-history-evo-joined'); });
      nextJoined.forEach(card => { if (!joinedEvos.has(card)) card.setAttribute('data-hhr-history-evo-joined', ''); });
      joinedEvos = nextJoined;
      for (const [line, look] of quietLines) if (nextQuiet.get(line) !== look) line.removeAttribute('data-hhr-history-' + look);
      for (const [line, look] of nextQuiet) if (!line.hasAttribute('data-hhr-history-' + look)) line.setAttribute('data-hhr-history-' + look, '');
      quietLines = nextQuiet;
      for (const stack of flatStacks) if (!nextFlat.has(stack)) stack.removeAttribute('data-hhr-history-flat');
      for (const stack of nextFlat) if (!flatStacks.has(stack)) stack.setAttribute('data-hhr-history-flat', '');
      flatStacks = nextFlat;
      for (const av of avatarMarks.keys()) if (!nextAvatars.has(av)) av.removeAttribute('data-hhr-history-avatar');
      for (const [av, kind] of nextAvatars) if (av.getAttribute('data-hhr-history-avatar') !== kind) av.setAttribute('data-hhr-history-avatar', kind);
      avatarMarks = nextAvatars;
      for (const span of kvMarks) if (!nextKv.has(span)) span.removeAttribute('data-hhr-history-kv');
      for (const span of nextKv) if (!kvMarks.has(span)) span.setAttribute('data-hhr-history-kv', '');
      kvMarks = nextKv;
      for (const span of kvEmptyMarks) if (!nextKvEmpty.has(span)) span.removeAttribute('data-hhr-history-kv-empty');
      for (const span of nextKvEmpty) if (!kvEmptyMarks.has(span)) span.setAttribute('data-hhr-history-kv-empty', '');
      kvEmptyMarks = nextKvEmpty;
      for (const stack of kvStacks) if (!nextKvStacks.has(stack)) stack.removeAttribute('data-hhr-history-kv-stack');
      for (const stack of nextKvStacks) if (!kvStacks.has(stack)) stack.setAttribute('data-hhr-history-kv-stack', '');
      kvStacks = nextKvStacks;
      const nextDayHeads = new Set(groups.map(group => group.element.firstElementChild).filter(Boolean));
      dayHeads.forEach(head => { if (!nextDayHeads.has(head)) head.removeAttribute('data-hhr-history-day-head'); });
      nextDayHeads.forEach(head => { if (!dayHeads.has(head)) head.setAttribute('data-hhr-history-day-head', ''); });
      dayHeads = nextDayHeads;
      const nextChipHeads = new Set(boxes.map(box => box.firstElementChild).filter(head =>
        head && head.childElementCount === 1 && head.firstElementChild.matches('.MuiChip-root')));
      chipHeads.forEach(head => { if (!nextChipHeads.has(head)) head.removeAttribute('data-hhr-history-chip-head'); });
      nextChipHeads.forEach(head => { if (!chipHeads.has(head)) head.setAttribute('data-hhr-history-chip-head', ''); });
      chipHeads = nextChipHeads;
      // A day runs from its dated box to the box before the next one.
      const dated = new Set(groups.map(group => group.element));
      const nextEdges = new Map();
      boxes.forEach((box, index) => {
        const edge = [dated.has(box) ? 'start' : '', index === boxes.length - 1 || dated.has(boxes[index + 1]) ? 'end' : ''].filter(Boolean).join(' ');
        if (edge) nextEdges.set(box, edge);
      });
      dayEdges.forEach((_edge, box) => { if (!nextEdges.has(box)) box.removeAttribute('data-hhr-history-edge'); });
      nextEdges.forEach((edge, box) => { if (box.getAttribute('data-hhr-history-edge') !== edge) box.setAttribute('data-hhr-history-edge', edge); });
      dayEdges = nextEdges;
      // The day heading shows the date that the navigation offers for the same group.
      const nextDays = new Map(groups.map(group => [group.chip, group.label]));
      dayLabels.forEach((_label, chip) => { if (!nextDays.has(chip)) chip.removeAttribute('data-hhr-history-day'); });
      nextDays.forEach((label, chip) => {
        if (chip.getAttribute('data-hhr-history-day') !== label) chip.setAttribute('data-hhr-history-day', label);
      });
      dayLabels = nextDays;
      inlineEvents = new Set(nextInline.keys());
      const chips = boxes.flatMap(box => [...box.querySelectorAll(':scope > .MuiCard-root .MuiChip-root')])
        .filter(chip => !/^nuevo$/i.test(chip.textContent.trim()) && !chip.querySelector('[data-hhr-history-day]'));
      // «Original», on a note that was never amended, says nothing an amended note would not say (owner, 29-11-2026).
      const original = chip => /^original$/i.test(chip.textContent.trim());
      const tags = chips.filter(chip => !original(chip));
      const counts = new Map();
      for (const chip of tags) counts.set(chip.textContent.trim(), (counts.get(chip.textContent.trim()) || 0) + 1);
      const [usual, many] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
      const nextUsual = new Map([...(usual && many >= 2 && many * 2 >= tags.length ? tags.filter(chip => chip.textContent.trim() === usual) : [])]
        .map(chip => [chip, '']).concat(chips.filter(original).map(chip => [chip, 'original'])));
      usualChips.forEach(chip => { if (!nextUsual.has(chip)) chip.removeAttribute('data-hhr-history-usual'); });
      nextUsual.forEach((look, chip) => { if (chip.getAttribute('data-hhr-history-usual') !== look) chip.setAttribute('data-hhr-history-usual', look); });
      usualChips = new Set(nextUsual.keys());
      const nextBadges = new Set(boxes.flatMap(box =>
        [...box.querySelectorAll(':scope > .MuiCard-root .MuiChip-root > .MuiChip-label')]
          .filter(label => label.textContent.trim() === 'Nuevo').map(label => label.parentElement)));
      newBadges.forEach(chip => {
        if (!nextBadges.has(chip)) chip.removeAttribute('data-hhr-history-new');
      });
      nextBadges.forEach(chip => {
        if (!newBadges.has(chip)) chip.setAttribute('data-hhr-history-new', '');
      });
      newBadges = nextBadges;
      const nextBadgeCards = new Set([...nextBadges].map(chip => chip.closest('.MuiCard-root')).filter(Boolean));
      newBadgeCards.forEach(card => { if (!nextBadgeCards.has(card)) card.removeAttribute('data-hhr-history-has-new'); });
      nextBadgeCards.forEach(card => { if (!newBadgeCards.has(card)) card.setAttribute('data-hhr-history-has-new', ''); });
      newBadgeCards = nextBadgeCards;
      const mounted = !host;
      if (mounted) mount(timeline, tabList);
      markGrid(timeline);
      if (changed) {
        const select = host.shadowRoot.querySelector('select');
        select.replaceChildren(...groups.map((group, index) => {
          const option = document.createElement('option');
          option.value = String(index);
          option.textContent = group.label;
          return option;
        }));
        selected = -1;
      }
      if (mounted) revealDates();
      if (novelty) {
        // Historial renders the newest groups and publications first. Match
        // the role in the native header, independently of the event category.
        const minute = novelty.minute;
        const candidateGroups = minute ? groups.filter(group => {
          const [year, month, day] = minute.slice(0, 10).split('-');
          return group.label.replaceAll('/', '-').endsWith(day + '-' + month + '-' + year);
        }) : groups;
        // The events of a day: the cards of its dated box and of every box up to the next date.
        const dayCards = group => {
          const cards = [];
          for (let index = boxes.indexOf(group.element); index >= 0 && index < boxes.length; index++) {
            if (cards.length && dated.has(boxes[index])) break;
            cards.push(...boxes[index].querySelectorAll(':scope > .MuiCard-root'));
          }
          return cards;
        };
        const matches = candidateGroups.flatMap(dayCards)
          .filter(element => {
            const header = element.querySelector(':scope > .MuiCardHeader-root');
            if (!element.getClientRects().length || !medicalRole.test(
              header?.querySelector('.MuiCardHeader-subheader')?.textContent.trim() || '')) return false;
            if (!minute) return true;
            const action = header.querySelector('.MuiCardHeader-action');
            // clinical-clock-allow raw-offset-clock: novelty.minute is already in Pacific/Easter wall time (hhr-nursing-novelty.js).
            return /^\s*(\d{2}:\d{2})(?:\s*(?:hrs?|h))?\.?\s*$/i.exec(action?.textContent || '')?.[1] === minute.slice(11);
          });
        const card = minute && matches.length !== 1 ? undefined : matches[0];
        if (card) {
          cancelNovelty();
          highlighted = { card, tabIndex: card.getAttribute('tabindex') };
          card.setAttribute('data-hhr-history-novelty-target', '');
          card.tabIndex = -1;
          card.focus({ preventScroll: true });
          jumpTo(card);
        }
      }
      scheduleUpdate();
    };
    window.addEventListener('scroll', scheduleUpdate, { capture: true, passive: true });
    window.addEventListener('resize', resize);
    return Object.freeze({
      refresh,
      dispose: () => {
        disposed = true;
        cancelNovelty();
        clear();
        window.cancelAnimationFrame(frame);
        window.removeEventListener('scroll', scheduleUpdate, true);
        window.removeEventListener('resize', resize);
      },
    });
  };
  globalThis.HhrHistoryDateNavigation = Object.freeze({ create });
})();
