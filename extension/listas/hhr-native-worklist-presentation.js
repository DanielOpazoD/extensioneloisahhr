/** Compact the busy Eloísa worklists without replacing their native rows or controls. */
(() => {
  'use strict';
  const marked = 'data-hhr-compact-worklist';
  const complete = 'data-hhr-complete-worklist';
  // Match the native result heading that belongs to the table. Tabs, menus and
  // drawers can be hidden or remounted independently of the underlying list.
  const headings = {
    '/dashboard/encounter-list': new RegExp(
      '^(?:Resultados de b[uú]squeda (?:no asignados|pacientes asignados|pacientes con alta)|Mis pacientes de interconsulta en .+?)\\s*\\((\\d+)\\)$', 'i',
    ),
    '/dashboard/encounter-list-nurse': /^(?:Pacientes hospitalizados|Resultados de b[uú]squeda (?:ingresos|con novedad|sin novedad|alta))\s*\((\d+)\)$/i,
  };
  const overlay = 'dialog,[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],.MuiDrawer-root,.MuiPopover-root';
  const worklistIgnored = overlay + ',.hhr-novelty-preview,[data-hhr-patient-novelty]';
  const selfWorklistAttr = new RegExp(
    '^(?:data-hhr-(?:(?:novelty|worklist|doctor|filter)-[a-z0-9-]+|' +
    'handoff-confirmed|returned-row|patient-cell|discharge-chip|new-patient-chip|' +
    'compact-worklist|complete-worklist)|aria-describedby)$'
  );
  const isIgnorableWorklistAttr = record => {
    if (record.type !== 'attributes') return false;
    const name = record.attributeName || '';
    if (selfWorklistAttr.test(name)) return true;
    return (name === 'aria-expanded' || name === 'aria-label' || name === 'title') &&
      Boolean(record.target?.matches?.('[data-hhr-patient-novelty],[data-hhr-print-menu],[data-hhr-handoff-episode]'));
  };
  const tableSelector = '.MuiTableContainer-root > table';
  const markedSelector = `table[${marked}],table[${complete}]`;
  const drawers = '.MuiDrawer-paperAnchorLeft, .MuiDrawer-anchorLeft .MuiDrawer-paper';
  const rowScope = '[role="tabpanel"],.MuiTableContainer-root';
  const toolbarScope = '#search-encounter-list,[data-hhr-worklist-filterbar],[role="tablist"],header.MuiAppBar-root';
  const nodeAffects = (nodes, selector, ignored) => {
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (node.nodeType === Node.ELEMENT_NODE && (!ignored || !node.matches(ignored)) &&
          (node.matches(selector) || node.querySelector(selector))) {
        return true;
      }
    }
    return false;
  };
  const affects = (records, selector, ignored) => {
    for (let i = 0; i < records.length; i += 1) {
      if (isIgnorableWorklistAttr(records[i])) continue;
      const { target, addedNodes, removedNodes } = records[i];
      const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      if (ignored && element?.closest(ignored)) continue;
      if (element?.closest(selector)) return true;
      if (nodeAffects(addedNodes, selector, ignored) || nodeAffects(removedNodes, selector, ignored)) return true;
    }
    return false;
  };
  const carePlanLabel = 'Ejecución de cuidados';
  const activeDrawerKey = pathname => {
    const clean = String(pathname || '').replace(/\/+$/, '');
    if (/^\/dashboard\/encounter-list-nurse(?:\/|$)/.test(clean)) return 'care';
    if (/^\/dashboard\/encounter-list(?:\/|$)/.test(clean)) return 'worklist';
    if (/^\/dashboard\/care-plan-execute(?:\/|$)/.test(clean)) return 'plan';
    if (/^\/dashboard\/reports(?:\/|$)/.test(clean)) return 'reports';
    return '';
  };
  const drawerItems = [
    ['worklist', /^lista de trabajo médico$/i],
    ['care', /^gestión de cuidados$/i],
    ['plan', /^ejecución (?:de cuidados|(?:del? )?plan de cuidados)$/i],
    ['reports', /^informes$/i],
    ['beds', /^gestión de camas$/i],
  ];
  const createNoveltyTooltip = () => {
    const selector = '[data-hhr-novelty-help]';
    const tooltip = document.createElement('div');
    tooltip.id = 'hhr-worklist-novelty-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    let anchor, stopChanges = null, posFrame = 0;
    const cancelPosFrame = () => { if (posFrame) { cancelAnimationFrame(posFrame); posFrame = 0; } };
    const schedulePosition = () => {
      if (!anchor || posFrame) return;
      posFrame = requestAnimationFrame(() => { posFrame = 0; position(); });
    };
    const hide = () => {
      cancelPosFrame();
      stopChanges?.();
      stopChanges = null;
      if (!anchor) return;
      window.removeEventListener('scroll', schedulePosition, true);
      window.removeEventListener('resize', schedulePosition);
      const ids = (anchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tooltip.id);
      if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '));
      else anchor.removeAttribute('aria-describedby');
      anchor = undefined;
      tooltip.remove();
    };
    const position = () => {
      if (!anchor) return;
      if (!anchor.isConnected || !anchor.getClientRects().length) { hide(); return; }
      const box = anchor.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) { hide(); return; }
      const text = anchor.dataset.hhrNoveltyHelp;
      if (!text?.trim()) { hide(); return; }
      if (tooltip.textContent !== text) tooltip.textContent = text;
      const { width, height } = tooltip.getBoundingClientRect();
      const left = Math.max(8, Math.min(innerWidth - width - 8, box.left + (box.width - width) / 2));
      const preferred = box.top >= height + 14 ? box.top - height - 6 : box.bottom + 6;
      const top = Math.max(8, Math.min(innerHeight - height - 8, preferred));
      if (tooltip.style.left !== left + 'px') tooltip.style.left = left + 'px';
      if (tooltip.style.top !== top + 'px') tooltip.style.top = top + 'px';
    };
    const show = event => {
      const target = event.target.closest?.(selector);
      if (!target || target === anchor) return;
      hide();
      anchor = target;
      const obsOpts = { attributes: true, attributeFilter: ['data-hhr-novelty-help'] };
      stopChanges = globalThis.HhrDomObserverHub?.watchElement
        ? globalThis.HhrDomObserverHub.watchElement(anchor, () => position(), obsOpts)
        : (() => {
            const o = new MutationObserver(() => position());
            o.observe(anchor, obsOpts);
            return () => o.disconnect();
          })();
      window.addEventListener('scroll', schedulePosition, { capture:true, passive:true });
      window.addEventListener('resize', schedulePosition);
      anchor.setAttribute('aria-describedby', [anchor.getAttribute('aria-describedby'), tooltip.id].filter(Boolean).join(' '));
      document.body.append(tooltip);
      position();
    };
    const leave = event => {
      if (!anchor || !anchor.contains(event.target) || (event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) return;
      if (event.type === 'pointerout' && anchor.contains(document.activeElement)) return;
      hide();
    };
    const dismiss = event => {
      if (event.key === 'Escape') hide();
    };
    const events = [['pointerover', show], ['pointerout', leave], ['focusin', show], ['focusout', leave], ['keydown', dismiss]];
    for (const [type, listener] of events) document.addEventListener(type, listener);
    return {
      hide, position, schedulePosition,
      dispose() {
        hide();
        for (const [type, listener] of events) document.removeEventListener(type, listener);
      },
    };
  };

  const SCROLL_OVERFLOW_RE = /^(auto|scroll|hidden|overlay)$/;
  function localScrollport(element, overflowCache) {
    for (let parent = element.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
      let overflowY = overflowCache?.get(parent);
      if (overflowY === undefined) {
        overflowY = getComputedStyle(parent).overflowY;
        overflowCache?.set(parent, overflowY);
      }
      if (SCROLL_OVERFLOW_RE.test(overflowY)) return parent;
    }
    return null;
  }

  // Rayen renders a plain sentence instead of a table on some tabs. Skip the table subtrees
  // entirely and only decorate the element that owns the native message.
  const markPanelDetails = ({ parent, rail }, entries, add, previous) => {
    const tab = [...rail.querySelectorAll('[role="tab"]')].find(el =>
      /^mis pacientes (?:de )?interconsulta$/i.test(el.textContent.trim().replace(/\s+/g, ' ')));
    let empty = false;
    for (const panel of parent.querySelectorAll(':scope > [role="tabpanel"]:not([hidden])')) {
      if (panel.matches('[inert],[aria-hidden=true]')) continue;
      if (tab?.getAttribute('aria-selected') === 'true' &&
          (panel.matches('[aria-busy=true]') || panel.querySelector('[aria-busy=true]:not([hidden])'))) return;
      if (entries.some(({ table }) => panel.contains(table) && !table.closest('[hidden],[inert]'))) continue;
      const walker = document.createTreeWalker(panel, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return node.matches('table,script,style,[hidden],button,[role="alert"],.MuiAlert-root,' + overlay)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      });
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!/^no hay pacientes asignados[.]?$/i.test(text.data.trim().replace(/\s+/g, ' '))) continue;
        const el = text.parentElement;
        if (el.textContent.trim() !== text.data.trim()) continue;
        add(el, 'data-hhr-worklist-empty');
        if (!tab?.getAttribute('aria-controls') || tab.getAttribute('aria-controls') === panel.id) empty = true;
      }
    }
    if (!tab) return;
    const selected = tab.getAttribute('aria-selected') === 'true';
    const groups = entries.filter(({ kind, table }) => kind === 'referrals' && parent.contains(table)
      && !table.closest('[hidden], [inert], [role=tabpanel][aria-hidden=true], [role=tabpanel] [aria-hidden=true]'));
    // The totals belong to services, not to the currently rendered page of ten rows.
    const total = groups.length ? groups.reduce((n, entry) => n + Number(entry.result[1]), 0) : selected && empty ? 0 : null;
    const label = total !== null ? '(' + total + ')' : !selected && previous.get(tab)?.get('data-hhr-referral-count')?.[0];
    if (!label) return;
    add(tab, 'data-hhr-referral-count', label);
    if (!tab.hasAttribute('aria-description') || previous.get(tab)?.has('aria-description')) {
      add(tab, 'aria-description', 'Total de interconsultas ' + label);
    }
  };

  const create = options => {
    const { markRows } = globalThis.HhrWorklistRows;
    let onWorklist = false;
    let currentPath;
    const focusSearch = event => {
      if (!onWorklist || event.key !== '/' || event.defaultPrevented || event.repeat || event.isComposing ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.target.isContentEditable ||
          event.target.closest?.('input,textarea,select,[role=textbox],[role=combobox],[contenteditable]')) return;
      const input = document.getElementById('search-encounter-list');
      if (!input?.getClientRects().length || input.disabled || input.closest('[inert],[hidden],[aria-hidden=true]')) return;
      if ([...document.querySelectorAll(overlay + ',[popover]:popover-open')].some(el => el.getClientRects().length)) return;
      input.focus();
      if (document.activeElement === input) event.preventDefault();
    };
    document.addEventListener('keydown', focusSearch);
    const round = globalThis.HhrWorklistReturnNavigation?.create(options?.returnContext);
    const cudyr = globalThis.HhrWorklistCudyr?.create(options?.readLastCudyr);
    const drawerTools = globalThis.HhrWorklistDrawer?.create(options);
    const renamedLabels = new Map();
    const labels = globalThis.HhrFichaMarks?.owner('worklist-labels');
    let layout;
    const clearLayout = () => {
      labels?.clear();
      if (!layout) return;
      const { parent, rail, filters } = layout;
      parent.removeAttribute('data-hhr-worklist-layout');
      rail.removeAttribute('data-hhr-worklist-rail');
      filters.removeAttribute('data-hhr-worklist-filterbar');
      layout = undefined;
    };
    const markLayout = pathname => {
      const control = document.getElementById('search-encounter-list');
      const filters = control?.closest('.MuiPaper-root');
      const rail = filters?.previousElementSibling;
      const parent = filters?.parentElement;
      if (!rail || !(rail.matches('[role="tablist"]') || rail.querySelector('[role="tablist"]'))) {
        clearLayout();
        return;
      }
      if (layout?.filters !== filters || layout.rail !== rail || layout.parent !== parent) clearLayout();
      layout = { parent, rail, filters };
      const layoutKind = pathname.replace(/\/$/, '').endsWith('-nurse') ? 'care' : 'medical';
      if (parent.dataset.hhrWorklistLayout !== layoutKind) parent.dataset.hhrWorklistLayout = layoutKind;
      if (rail.dataset.hhrWorklistRail !== '') rail.dataset.hhrWorklistRail = '';
      if (filters.dataset.hhrWorklistFilterbar !== '') filters.dataset.hhrWorklistFilterbar = '';
      if (!labels) return;
      labels.begin();
      if (!labels.original(control, 'placeholder')) labels.set(control, 'placeholder', 'Nombre o RUN');
      if (!labels.original(control, 'aria-label')) labels.set(control, 'aria-label', 'Buscar por nombre o RUN');
      const station = filters.querySelector('#select-nurse-station-list[role="combobox"]');
      if (station && filters.querySelector('#select-label-hcp')) {
        labels.set(station, 'aria-labelledby', 'select-label-hcp select-nurse-station-list');
      }
      const printBtn = filters.querySelector('#long-button');
      if (printBtn && labels.original(printBtn, 'aria-label') === 'more') labels.set(printBtn, 'aria-label', 'Imprimir');
      labels.end();
    };
    const noveltyTooltip = createNoveltyTooltip();

    const markPage = (hasMarkedTable = null) => {
      const root = document.documentElement;
      const markedPresent = hasMarkedTable === null ? Boolean(document.querySelector(`table[${marked}]`)) : hasMarkedTable;
      const page = layout?.parent.isConnected ? 'layout' : markedPresent ? '' : null;
      if (page === null) root.removeAttribute('data-hhr-worklist-page');
      else if (root.getAttribute('data-hhr-worklist-page') !== page) root.setAttribute('data-hhr-worklist-page', page);
    };
    // Reconcile controls and table rows separately. A badge or a tab can change without touching a single cell.
    let lineMarks = new Map(), rowMarks = new Map();
    const reconcile = (previous, apply) => {
      const next = new Map();
      const add = (el, name, value) => {
        let names = next.get(el);
        if (!names) { names = new Map(); next.set(el, names); }
        const list = names.get(name);
        if (!list) names.set(name, value !== undefined ? [value] : []);
        else if (value !== undefined && !list.includes(value)) list.push(value);
      };
      apply(add);
      for (const [el, names] of previous) for (const name of names.keys()) if (!next.get(el)?.has(name)) el.removeAttribute(name);
      for (const [el, names] of next) for (const [name, values] of names) {
        const joined = values.join(' ');
        if (el.getAttribute(name) !== joined) el.setAttribute(name, joined);
      }
      return next;
    };
    const markControls = (on, entries, add, search, heading) => {
      if (search) {
        if (!search.hasAttribute('aria-keyshortcuts') || lineMarks.get(search)?.has('aria-keyshortcuts')) add(search, 'aria-keyshortcuts', '/');
        const searchField = search.closest('.MuiFormControl-root');
        if (searchField) add(searchField, 'data-hhr-filter-field', 'search');
        const searchInput = search.closest('.MuiInputBase-root');
        if (searchInput) add(searchInput, 'data-hhr-filter-input', 'search');
      }
      for (const combo of layout?.filters.querySelectorAll('[role="combobox"]') || []) {
        const field = combo.closest('.MuiFormControl-root');
        if (field) add(field, 'data-hhr-filter-field', 'select');
      }
      for (let el = search?.parentElement; el; el = el.parentElement) {
        if (!el.matches('.MuiPaper-root')) continue;
        add(el, 'data-hhr-worklist-search', 'paper');
        let nextSib = el.nextElementSibling;
        while (nextSib) {
          if (nextSib.matches('[role="tabpanel"]')) { add(el, 'data-hhr-worklist-search-state', 'has-panel'); break; }
          nextSib = nextSib.nextElementSibling;
        }
        const box = el.parentElement;
        if (box?.matches('.MuiBox-root')) {
          add(box, 'data-hhr-worklist-search', 'box');
          if (box.querySelector(':scope > [role="tabpanel"]')) add(box, 'data-hhr-worklist-search-state', 'panel');
          if (box.querySelector(':scope > .hhr-hospitalized-panel')) add(box, 'data-hhr-worklist-search-state', 'hosp');
        }
      }
      if (on) {
        for (const loading of document.querySelectorAll('[role="tabpanel"] [data-hhr-worklist-loading]')) {
          const container = loading.querySelector('.MuiTableContainer-root');
          if (container) add(container, 'data-hhr-worklist-container');
          const paper = loading.closest('.MuiPaper-root,.MuiCard-root');
          if (paper && (!search || !paper.contains(search))) {
            add(paper, 'data-hhr-worklist-surface');
            for (let node = loading; node && node !== paper; node = node.parentElement) {
              const before = node.previousElementSibling;
              const match = before && heading?.exec(before.textContent.trim());
              if (match) {
                add(before, 'data-hhr-worklist-before', /^Mis pacientes de interconsulta/i.test(match[0]) ? 'referrals' : 'results');
                break;
              }
            }
          }
        }
      }
      if (on && layout) markPanelDetails(layout, entries, add, lineMarks);
    };
    const markLines = (on = true, entries = [], updateRows = true, heading = null) => {
      const search = on ? document.getElementById('search-encounter-list') : null;
      lineMarks = reconcile(lineMarks, add => markControls(on, entries, add, search, heading));
      if (updateRows) rowMarks = reconcile(rowMarks, add => markRows(on, entries, add, search, rowMarks));
    };
    const clear = () => {
      for (const table of document.querySelectorAll(markedSelector)) {
        table.removeAttribute(marked);
        table.removeAttribute(complete);
        table.style.removeProperty('--hhr-worklist-sticky-top');
      }
    };
    let openDrawers = [];
    const refreshDrawer = pathname => {
      drawerTools?.prune();
      const activeKey = activeDrawerKey(pathname);
      for (const node of renamedLabels.keys()) if (!node.isConnected) renamedLabels.delete(node);
      openDrawers = document.querySelectorAll(drawers);
      for (const drawer of openDrawers) {
        let hasWorklist = false;
        for (const item of drawer.querySelectorAll('a,button,[role="button"]')) {
          const label = item.textContent.trim().replace(/\s+/g, ' ');
          const key = !item.querySelector('a,button,[role="button"]') && drawerItems.find(([, pattern]) => pattern.test(label))?.[0];
          if (key === 'care' || key === 'worklist') hasWorklist = true;
          if (key && item.dataset.hhrMenuIcon !== key) item.dataset.hhrMenuIcon = key;
          if (key === 'plan' && label !== carePlanLabel) {
            const text = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
            for (let node = text.nextNode(); node; node = text.nextNode()) {
              if (node.data.trim().replace(/\s+/g, ' ') !== label) continue;
              renamedLabels.set(node, node.data);
              node.data = carePlanLabel;
              break;
            }
          }
          if (!key && item.dataset.hhrMenuIcon) delete item.dataset.hhrMenuIcon;
          const isActive = Boolean(key && key === activeKey);
          if (item.hasAttribute('data-hhr-menu-active') !== isActive) item.toggleAttribute('data-hhr-menu-active', isActive);
        }
        if (!hasWorklist) continue;
        const reports = drawer.querySelector('[data-hhr-menu-icon="reports"]');
        const last = reports || [...drawer.querySelectorAll('[data-hhr-menu-icon]:not([data-hhr-bed-link])')].at(-1);
        const item = last?.closest('li');
        const inList = item && drawer.contains(item);
        const anchor = inList ? item : last;
        const current = drawer.querySelector('[data-hhr-bed-link]');
        const currentItem = current?.closest('[data-hhr-bed-item]') || current;
        if (anchor && (!currentItem || currentItem.previousElementSibling !== anchor)) {
          currentItem?.remove();
          const link = document.createElement('a');
          link.dataset.hhrBedLink = '';
          link.dataset.hhrMenuIcon = 'beds';
          link.href = globalThis.HhrEloisaMap.bedListUrl;
          link.target = '_blank';
          link.rel = 'noopener';
          link.textContent = 'Gestión de Camas';
          if (inList) {
            const row = document.createElement('li');
            row.dataset.hhrBedItem = '';
            row.append(link);
            anchor.after(row);
          } else anchor.after(link);
        }
        drawerTools?.decorate(drawer);
      }
    };
    const refreshTables = (pathname, updateRows) => {
      const heading = headings[pathname.replace(/\/$/, '')];
      if (!heading) {
        if (onWorklist) { clear(); clearLayout(); markPage(false); markLines(false); }
        noveltyTooltip.hide();
        onWorklist = false;
        return;
      }
      onWorklist = true;
      // Phase 1 (reads): classify candidate tables and read banner/scrollport geometry before any DOM writes.
      const entries = Array.from(document.querySelectorAll(`${tableSelector},${markedSelector}`), table => {
        const container = table.parentElement;
        const title = container?.parentElement?.previousElementSibling;
        const result = container?.matches('.MuiTableContainer-root') && table.tBodies.length &&
          !table.closest(overlay + ',[data-hhr-worklist-loading]') && title?.textContent.trim().match(heading);
        return {
          table, result,
          kind: result ? (/^Mis pacientes de interconsulta/i.test(result[0]) ? 'referrals' : 'results') : null,
          isComplete: Boolean(result && Number(result[1]) === table.tBodies[0].rows.length),
          offset: '0px',
        };
      });
      const matched = entries.filter(entry => entry.result);
      if (matched.length) {
        const banner = document.querySelector('header.MuiAppBar-root');
        const bannerStyle = banner && getComputedStyle(banner);
        const position = bannerStyle?.position;
        if (position === 'sticky' || position === 'fixed') {
          const overflowCache = new Map();
          const bannerTop = parseFloat(bannerStyle.top);
          const stickyTop = position === 'sticky' ? bannerTop : NaN;
          const bannerHeight = banner.offsetHeight;
          const bannerScrollport = Number.isFinite(stickyTop) ? localScrollport(banner, overflowCache) : null;
          const fixedBottom = position === 'fixed' ? bannerHeight + (bannerTop || 0) : 0;
          for (const entry of matched) {
            const scrollport = localScrollport(entry.table, overflowCache);
            const stickyBottom = Number.isFinite(stickyTop) && scrollport === bannerScrollport ? stickyTop + bannerHeight : 0;
            entry.offset = Math.max(0, !scrollport && fixedBottom ? fixedBottom : stickyBottom) + 'px';
          }
        }
      }
      // Phase 2 (writes): mutate layout/table/line attributes without interleaving geometry reads.
      markLayout(pathname);
      noveltyTooltip.schedulePosition();
      for (const { table, result, kind, isComplete, offset } of entries) {
        if (result) {
          if (table.getAttribute(marked) !== kind) table.setAttribute(marked, kind);
          if (table.style.getPropertyValue('--hhr-worklist-sticky-top') !== offset) {
            table.style.setProperty('--hhr-worklist-sticky-top', offset);
          }
        } else {
          if (table.hasAttribute(marked)) table.removeAttribute(marked);
          if (table.style.getPropertyValue('--hhr-worklist-sticky-top')) {
            table.style.removeProperty('--hhr-worklist-sticky-top');
          }
        }
        if (table.hasAttribute(complete) !== isComplete) table.toggleAttribute(complete, isComplete);
      }
      markPage(matched.length > 0);
      markLines(true, matched, updateRows, heading);
    };
    const drawerNeedsActiveSync = pathname => {
      if (!openDrawers.length) return false;
      const activeKey = activeDrawerKey(pathname);
      for (const drawer of openDrawers) {
        if (!drawer.isConnected) return true;
        if (!drawer.hasAttribute('data-hhr-drawer-enhanced')) continue;
        const current = drawer.querySelector('[data-hhr-menu-active]')?.dataset.hhrMenuIcon || '';
        if (current !== activeKey) return true;
      }
      return false;
    };
    return Object.freeze({
      camasReady: () => cudyr?.camasReady(),
      isWorklist: pathname => Object.hasOwn(headings, pathname.replace(/\/$/, '')),
      refresh(pathname, records) {
        const full = pathname !== currentPath || !records;
        currentPath = pathname;
        cudyr?.refresh(pathname, full ? null : records);
        if (full || affects(records, drawers + ', .MuiDrawer-anchorLeft') || drawerNeedsActiveSync(pathname)) {
          refreshDrawer(pathname);
        }
        const updateRows = full || (onWorklist && affects(records, rowScope, worklistIgnored));
        if (updateRows || (onWorklist && affects(records, toolbarScope, worklistIgnored))) {
          refreshTables(pathname, updateRows);
          round?.refresh();
        }
      },
      dispose({ keepMarks = false } = {}) {
        document.removeEventListener('keydown', focusSearch);
        cudyr?.dispose();
        noveltyTooltip.dispose();
        round?.dispose();
        openDrawers = [];
        drawerTools?.dispose();
        // A replacement instance takes over the rows and stylesheet on its first paint.
        if (keepMarks) return;
        clear();
        clearLayout();
        markPage();
        markLines(false);
        for (const [node, original] of renamedLabels) {
          if (node.isConnected && node.data === carePlanLabel) node.data = original;
        }
        renamedLabels.clear();
        document.querySelectorAll('[data-hhr-bed-item],[data-hhr-bed-link]').forEach(node => node.remove());
        document.querySelectorAll('[data-hhr-menu-icon],[data-hhr-menu-active]').forEach(node => {
          node.removeAttribute('data-hhr-menu-icon');
          node.removeAttribute('data-hhr-menu-active');
        });
      },
    });
  };
  globalThis.HhrNativeWorklistPresentation = Object.freeze({ create });
})();
