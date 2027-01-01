// Structure of the loading surfaces shared by first load, navigation and same-page refreshes.
// These checks run before paint. No geometry reads, patient data, copies of the old DOM or network hooks.
(() => {
  'use strict';
  const STAGE_ID = 'hhr-ficha-loading-stage';
  const HOST_ID = 'hhr-ficha-loading-host';
  const CARD_SKELETON = '.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child';
  const COMPACT_WORKLIST_LOADING = '[data-hhr-worklist-loading], .hhr-worklist-loading, .hhr-care-loading';
  const WORKLIST_SKELETON = 'table .MuiSkeleton-root, .MuiTableContainer-root .MuiSkeleton-root, .MuiCircularProgress-root';
  const TAB_LOADER = '.MuiLinearProgress-root, .MuiSkeleton-root, .MuiCircularProgress-root, [role="progressbar"]:not([aria-valuenow])';

  const DIALOG_OR_HIDDEN = '[hidden],dialog,[role="dialog"]';
  const LOADER_EXCLUDED = 'dialog,[role="dialog"],button,[role="button"],header.MuiAppBar-root,[hidden]';
  const hasVisible = (scope, selector, excluded = DIALOG_OR_HIDDEN) => Boolean(scope) &&
    Array.prototype.some.call(scope.querySelectorAll(selector), el => !el.hidden && !el.closest(excluded));
  const hasVisibleProgress = scope => hasVisible(scope, '.MuiLinearProgress-root');
  const hasVisibleLoader = (scope, selector, ignoreSelector = '') =>
    hasVisible(scope, selector, ignoreSelector ? LOADER_EXCLUDED + ',' + ignoreSelector : LOADER_EXCLUDED);
  const hasCompactWorklistLoader = scope => hasVisible(scope, COMPACT_WORKLIST_LOADING);
  const hasVisibleAlert = scope => hasVisible(scope, '[role="alert"], .MuiAlert-root');

  const GRID = '[data-hhr-round="vitals"] [data-hhr-reading="vital-grid"]';
  const hasVitalsGrid = frame => !!frame?.querySelector(GRID)?.firstElementChild;
  // During remount the native grid may survive its tiles. An empty rescue instead
  // has a visible warning and retry action: measure that panel, not its zero-height grid.
  // A patient genuinely without vitals has no vital-grid and carries a settled status card.
  function vitalSurface(frame) {
    const grid = frame.querySelector(GRID);
    if (grid) {
      if (grid.firstElementChild) return grid;
      const panel = grid.closest('[data-hhr-vitals-rescued]');
      return panel?.querySelector('[data-hhr-vitals-rescue-meta]') ? panel : null;
    }
    const vitals = frame.querySelector('[data-hhr-round="vitals"]') ||
      frame.querySelector('#vitalSignsEntry, #vitalSignEntryForm');
    if (!vitals || vitals.querySelector('.MuiSkeleton-root')) return null;
    return vitals.matches('[data-hhr-reading="status-card"]') ||
      vitals.querySelector('[data-hhr-reading="status-card"], [data-hhr-reading="status-message"], [data-hhr-vitals-idle], [data-hhr-vitals-empty]')
      ? vitals : null;
  }
  // A native card can lose its content between renders without showing a loader.
  function replacingVitals(frame, sawGrid) {
    if (!sawGrid || frame.hasAttribute('data-hhr-round-arriving')) return false;
    const grid = vitalSurface(frame);
    return !grid || !!grid.closest('[hidden],[aria-hidden="true"],[aria-busy="true"]');
  }

  // On desktop the packed columns fix the reading row independently of the rows below.
  // On narrow viewports initial arrival may settle on the same upper reading cards once ready.
  function readingRow(frame, scope = frame, checkPanel = false, narrow = false) {
    const frameMatch = narrow ? '[data-hhr-round="frame"]' : '[data-hhr-round-columns][data-hhr-round-clinical]';
    if (!frame?.matches(frameMatch) ||
        scope.matches('[aria-busy="true"]') || hasVisible(scope, '[aria-busy="true"]', EXCLUDE)) return null;
    const diagnosis = frame.querySelector('[data-hhr-round="diagnosis"]');
    if (!diagnosis || diagnosis.closest('[hidden],[aria-hidden="true"]')) return null;
    const note = frame.querySelector('[data-hhr-round="note"] [data-hhr-ficha-summary-card]');
    const vitals = vitalSurface(frame);
    if (!note || !vitals || note.closest('[hidden],[aria-hidden="true"]') ||
        vitals.closest('[hidden],[aria-hidden="true"]')) return null;
    // Every pending card must already have a known slot below the clinical row.
    // Keep waiting for unclassified content, headers, diagnosis, handoff and alerts.
    for (const marker of scope.querySelectorAll(checkPanel ? TAB_LOADER : CARD_SKELETON)) {
      if (checkPanel && marker.closest(EXCLUDE)) continue;
      if (checkPanel && !marker.matches('.MuiCard-root > :is(.MuiCardHeader-root,.MuiCardContent-root) .MuiSkeleton-root')) return null;
      const slot = marker.closest('[data-hhr-round="peer"],[data-hhr-round="care"]');
      if (slot?.parentElement !== frame) return null;
    }
    return { frame, diagnosis, note, vitals };
  }

  // A populated replacement may arrive without a layout marker. Compare node
  // identities across the existing grace period without forcing a layout read.
  const sameReadingRow = (a, b) => !!a && !!b && a.frame === b.frame && a.diagnosis === b.diagnosis &&
    a.note === b.note && a.vitals === b.vitals;

  function summaryRow(main, frame, checkPanel) {
    if (!frame?.matches('[data-hhr-round="frame"]:not([data-hhr-round-arriving])') || !main?.contains(frame) ||
        frame.closest('[hidden],[aria-hidden="true"]') || findSummaryTab(main.ownerDocument)?.getAttribute('aria-selected') !== 'true' ||
        main.querySelectorAll('[data-hhr-round="frame"]').length !== 1 || (!checkPanel && hasVisibleProgress(main))) return null;
    return readingRow(frame, main, checkPanel);
  }

  function hasRealWorklistRow(scope, excluded = DIALOG_OR_HIDDEN) {
    if (!scope) return false;
    return [...scope.querySelectorAll('table tbody tr')].some(
      row => !row.hidden && row.getAttribute('aria-hidden') !== 'true' &&
        !row.closest(excluded + ',' + COMPACT_WORKLIST_LOADING) &&
        !row.querySelector('.MuiSkeleton-root, .MuiCircularProgress-root')
    );
  }

  function hasWorklistLayoutShell(scope) {
    if (!scope) return false;
    const control = scope.querySelector('#search-encounter-list');
    const filters = control?.closest('.MuiPaper-root');
    const rail = filters?.previousElementSibling;
    return Boolean(rail && (rail.matches('[role="tablist"]') || rail.querySelector('[role="tablist"]')));
  }

  function isWorklistShellUnmounted(scope, header) {
    if (header || hasWorklistLayoutShell(scope) || hasRealWorklistRow(scope) ||
        hasCompactWorklistLoader(scope) || hasVisibleAlert(scope)) {
      return false;
    }
    return !scope || !hasVisibleText(scope, DIALOG_OR_HIDDEN);
  }

  function hasEmptyWorklistBody(scope) {
    const layout = scope?.querySelector?.('[data-hhr-worklist-layout]');
    if (!layout || hasRealWorklistRow(scope) || hasCompactWorklistLoader(scope) || hasVisibleAlert(scope)) {
      return false;
    }
    const panels = [...layout.querySelectorAll('[role="tabpanel"]:not([hidden]), .hhr-hospitalized-panel:not([hidden])')]
      .filter(el => !el.matches('[inert],[aria-hidden="true"]') && !el.closest(DIALOG_OR_HIDDEN));
    if (!panels.length) return true;
    return panels.every(panel =>
      !panel.querySelector('table, [role="alert"], .MuiAlert-root, ' + COMPACT_WORKLIST_LOADING) &&
      !hasVisibleText(panel, DIALOG_OR_HIDDEN)
    );
  }

  function isWorklistTabPending(scope) {
    if (!scope?.querySelector?.('[data-hhr-worklist-layout]') || hasVisibleAlert(scope) ||
        hasCompactWorklistLoader(scope) || hasRealWorklistRow(scope)) {
      return false;
    }
    return hasEmptyWorklistBody(scope) || hasVisibleProgress(scope) ||
      hasVisibleLoader(scope, WORKLIST_SKELETON, COMPACT_WORKLIST_LOADING);
  }

  function hasVisibleText(root, excluded) {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;
      if (node.nodeType === 3) {
        if (/\S/.test(node.nodeValue || '')) return true;
        continue;
      }
      if (node.nodeType !== 1) continue;
      if (excluded && node.matches(excluded)) continue;
      const tag = node.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || tag === 'LINK' ||
          node.classList?.contains('MuiSpeedDial-root')) continue;
      for (let child = node.lastChild; child; child = child.previousSibling) {
        stack.push(child);
      }
    }
    return false;
  }

  function hasNonScriptBodyContent(doc) {
    if (!doc.body) return false;
    for (const el of doc.body.children) {
      if (isStageNode(el) || el.hidden || el.matches?.('script,style,template,link')) continue;
      if (el.matches?.('main,header') ||
          el.querySelector?.('main,header,h1,h2,h3,table,button,input,form,[role="tab"]')) {
        return true;
      }
      if (hasVisibleText(el)) return true;
    }
    return false;
  }

  function createStageElement(doc, kind = 'ficha') {
    const stage = doc.createElement('div');
    stage.id = STAGE_ID;
    stage.dataset.hhrStageKind = kind;
    stage.setAttribute('aria-hidden', 'true');
    const topHint = kind === 'tab' ? '' : '<div class="hhr-loading-topbar-hint"></div>';
    if (kind === 'worklist' || kind === 'tab') {
      const rows = '<div class="hhr-loading-row"></div>'.repeat(6);
      stage.innerHTML = topHint +
        '<div class="hhr-loading-worklist">' +
          (kind === 'worklist' ? '<div class="hhr-loading-card hhr-loading-toolbar"></div>' : '') +
          '<div class="hhr-loading-card hhr-loading-table">' + rows + '</div>' +
        '</div>';
      return stage;
    }
    stage.innerHTML = topHint +
      '<div class="hhr-loading-grid">' +
        '<div class="hhr-loading-card hhr-loading-diagnosis"></div>' +
        '<div class="hhr-loading-round">' +
          '<div class="hhr-loading-card hhr-loading-note"></div>' +
          '<div class="hhr-loading-side">' +
            '<div class="hhr-loading-card hhr-loading-handoff"></div>' +
            '<div class="hhr-loading-card hhr-loading-alerts"></div>' +
          '</div>' +
        '</div>' +
        '<div class="hhr-loading-lower">' +
          '<div class="hhr-loading-card hhr-loading-vitals"></div>' +
          '<div class="hhr-loading-card hhr-loading-care"></div>' +
        '</div>' +
        '<div class="hhr-loading-quiet"></div>' +
      '</div>';
    return stage;
  }

  // React can replace a whole page before the signature result, or much later in a second wave.
  // Check only inserted subtrees, not every cell of the live chart on every mutation.
  const ARRIVING = '[data-hhr-round-arriving]';
  const BUSY = ':is(main,[role="tabpanel"],[data-hhr-round="frame"])[aria-busy="true"]';
  const { evolutionCard, section } = globalThis.HhrEloisaMap.select;
  const SIGNAL = TAB_LOADER + ', ' + ARRIVING + ', ' + BUSY + ', ' + evolutionCard;
  const LAYERS = DIALOG_OR_HIDDEN + ',[role="menu"],[role="listbox"],.MuiPopover-root,.MuiSnackbar-root';
  const EXCLUDE = LAYERS + ',button,[role="button"]';
  const PANEL_CHROME = LAYERS + ',.MuiAppBar-root,[role="tablist"],.MuiSpeedDial-root';
  // A floating confirmation belongs to the preceding action, not the new panel.
  const panelAlert = main => hasVisible(main, '[role="alert"], .MuiAlert-root', EXCLUDE);
  const panelBusy = main => main.matches(BUSY) || hasVisible(main, BUSY, EXCLUDE);
  // Returning from Historial can replace the whole summary with populated cards, without a loader.
  // A single card changing inside an already presented round must never cover the page.
  // A replacement main has no presentation marks yet. Require the native grid in that case.
  const unmarkedRound = main => !main.querySelector('[data-hhr-round="frame"]') &&
    hasVisible(main, main.hasAttribute('data-hhr-ficha-framed') ? evolutionCard : '.MuiGrid-container ' + evolutionCard, EXCLUDE) &&
    hasVisible(main, '.MuiGrid-container ' + section, EXCLUDE) &&
    findSummaryTab(main.ownerDocument)?.getAttribute('aria-selected') === 'true';
  const tabPending = (main, viewer, frame = null, sawGrid = false) => !main || (!panelAlert(main) && (
    (frame && replacingVitals(frame, sawGrid)) || panelBusy(main) || hasVisible(main, ARRIVING, EXCLUDE) || unmarkedRound(main) ||
    hasVisible(main, TAB_LOADER, frame ? EXCLUDE : EXCLUDE + ',header.MuiAppBar-root') || !hasPanelContent(main, viewer)
  ));
  const PANEL = 'main,[data-hhr-round="frame"],[role="tabpanel"]';
  function mayReload(records) {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.attributeName === 'hidden' && !record.target.hidden &&
            (record.target.matches(SIGNAL) || hasVisible(record.target, SIGNAL, EXCLUDE))) return true;
        if (record.attributeName === 'aria-busy' && record.target.matches(BUSY)) return true;
        if (record.attributeName === 'data-hhr-round-arriving' && record.target.hasAttribute(record.attributeName)) return true;
        continue;
      }
      if (record.type && record.type !== 'childList') continue;
      // React can empty a panel without replacing the panel node.
      const target = record.target;
      if (record.removedNodes?.length && target?.isConnected && target.matches?.(PANEL) &&
          (!target.firstElementChild || target.matches('[role="tabpanel"]')) && !target.closest(EXCLUDE)) return true;
      for (const node of record.removedNodes || []) {
        if (node.nodeType !== 1 || node.isConnected) continue;
        // React can detach a layout wrapper together with the whole panel.
        if (node.matches(PANEL) || (node.childElementCount && node.querySelector(PANEL))) return true;
      }
      for (const node of record.addedNodes || []) {
        if (node.nodeType !== 1 || !node.isConnected || node.id === STAGE_ID || node.id?.startsWith('hhr-')) continue;
        if (node.matches(SIGNAL) && !node.closest(EXCLUDE)) return true;
        if (node.childElementCount && hasVisible(node, SIGNAL, EXCLUDE)) return true;
      }
    }
    return false;
  }

  // A loading button, floating menu or a background refresh of one card must not veil usable content.
  const CARD_PLACEHOLDERS = PANEL_CHROME + ',' + TAB_LOADER;
  const CARD_RELOAD_SKELETON =
    CARD_SKELETON + ', .MuiCard-root > .MuiSkeleton-root:first-child, section > .MuiPaper-root > .MuiSkeleton-root:first-child';
  const countCardSkeletons = main => {
    if (!main) return 0;
    let count = 0;
    for (const bar of main.querySelectorAll(CARD_RELOAD_SKELETON)) {
      const body = bar.parentElement;
      if (!body || body.closest(EXCLUDE) || body.querySelector(':scope > :not(.MuiSkeleton-root)')) continue;
      count += 1;
      if (count >= 2) return count;
    }
    return count;
  };
  const summaryAvailable = main => hasRealWorklistRow(main, EXCLUDE) ||
    Array.prototype.some.call(main.querySelectorAll('.MuiCardContent-root'), card =>
      !card.closest(EXCLUDE) && (hasVisibleText(card, CARD_PLACEHOLDERS) ||
        hasVisible(card, 'input:not([type="hidden"]),textarea,select,[contenteditable="true"],img,canvas', CARD_PLACEHOLDERS))
    );
  function readReload(main, worklist, viewer) {
    if (!main) return 'gap';
    if (panelAlert(main)) return 'alert';
    const busy = panelBusy(main);
    if (worklist) {
      if (hasRealWorklistRow(main) || hasCompactWorklistLoader(main)) return 'ready';
      if (busy || hasVisibleLoader(main, WORKLIST_SKELETON + ', .MuiLinearProgress-root')) return 'loading';
    } else {
      // A full post-signature rebuild shows multiple skeleton cards even if one inline form already mounted.
      if (hasVisible(main, ARRIVING, EXCLUDE) || unmarkedRound(main) || countCardSkeletons(main) >= 2) return 'loading';
      const pending = busy || hasVisible(main, TAB_LOADER, EXCLUDE);
      if (pending) {
        // An estimated-discharge form may already exist among a whole page of placeholders.
        if (hasVisible(main, 'header.MuiAppBar-root .MuiSkeleton-root', EXCLUDE)) return 'loading';
        if (!summaryAvailable(main)) {
          if (hasVisible(main, '.MuiCard-root .MuiCardContent-root .MuiSkeleton-root', EXCLUDE)) return 'loading';
          if (!hasVisible(main, 'form,textarea,[contenteditable="true"],section p,[role="tabpanel"] p', EXCLUDE)) return 'loading';
        }
      }
    }
    // Between unmount and the new panel only tabs may remain. No text, values or identifiers are retained.
    return hasPanelContent(main, viewer) ? 'ready' : 'gap';
  }

  // A table, card or form shell may precede its contents by several frames. Keep usable non-text controls visible.
  const PANEL_CONTROL = 'input:not([type="hidden"]),textarea,select,[contenteditable="true"],img,canvas,button[aria-label],[role="combobox"]';
  function hasPanelContent(main, viewer) {
    if (viewer && main?.contains(viewer) && !viewer.closest(PANEL_CHROME) &&
        viewer.matches(globalThis.HhrEloisaMap.select.antecedentsViewer) &&
        main.querySelector('#' + globalThis.HhrEloisaMap.tabIds.antecedents + '[aria-selected="true"]')) return true;
    return Boolean(main) && Array.from(main.childNodes).some(el => el.nodeType === 3 ? /\S/.test(el.nodeValue) : el.nodeType === 1 &&
      !el.matches('header,' + PANEL_CHROME + ',button,[role="button"]') &&
      (hasVisibleText(el, PANEL_CHROME) || el.matches(PANEL_CONTROL) || hasVisible(el, PANEL_CONTROL, PANEL_CHROME))
    );
  }

  const SPLASH_SELECTOR = 'img[src*="logo-simple"], img[alt*="Espere un momento"]';
  const ACCOUNT_TRIGGER = 'button[aria-controls="menu-appbar"], button[data-hhr-ops-replaced-account]';
  const localTab = tab => tab?.closest('dialog,[role="dialog"],[role="menu"],[hidden],[inert]');
  const chartSelector = () => globalThis.HhrEloisaMap.select.chartTab;
  const KNOWN_TAB_LABELS = new Set([
    'resumen', 'antecedentes', 'visor ssmo', 'plan de tratamiento', 'ejecucion de cuidados', 'historial', 'alta',
  ]);
  const normalizeTabLabel = value => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const isKnownChartTab = tab => Boolean(
    tab && !localTab(tab) && (tab.matches?.(chartSelector()) || KNOWN_TAB_LABELS.has(normalizeTabLabel(tab.textContent)))
  );
  const isWorklistTabNode = tab => Boolean(tab && !localTab(tab) && tab.closest?.('[data-hhr-worklist-rail]'));
  const findRealTab = doc => Array.prototype.find.call(doc.querySelectorAll(chartSelector()), isKnownChartTab) ||
    [...doc.querySelectorAll('header.MuiAppBar-root [role="tab"], main [role="tablist"] [role="tab"]')].find(isKnownChartTab) ||
    null;
  const findSummaryTab = doc => {
    const tab = doc.getElementById(globalThis.HhrEloisaMap.tabIds.summary);
    if (tab && !localTab(tab)) return tab;
    return [...doc.querySelectorAll('[role="tab"]')].find(el => !localTab(el) && normalizeTabLabel(el.textContent) === 'resumen') || null;
  };
  const isSummaryTabNode = (tab, targetTabId) =>
    targetTabId === globalThis.HhrEloisaMap.tabIds.summary || normalizeTabLabel(tab?.textContent) === 'resumen';
  const hasNativeAccountBtn = el => Boolean(
    el?.querySelector(ACCOUNT_TRIGGER) ||
    [...(el?.querySelectorAll('button') || [])].some(btn =>
      !btn.closest('[data-hhr-ops-account-slot], #hhr-clinical-operations-bar') &&
      Boolean(btn.querySelector('.MuiAvatar-root')) &&
      (btn.hasAttribute('aria-haspopup') || btn.hasAttribute('aria-controls'))
    )
  );
  const SUMMARY_CONTENT = '.MuiCard-root, section[id], table, [role="alert"], .MuiAlert-root';

  function findTopBar(doc, map) {
    const barSelector = map?.select?.bar || '#menu-app-bar-element';
    const named = barSelector === '#menu-app-bar-element'
      ? doc.getElementById('menu-app-bar-element')
      : doc.querySelector(barSelector);
    if (named && !named.hidden) return named;
    for (const el of doc.querySelectorAll('header.MuiAppBar-root')) {
      if (!el.hidden && !el.closest('main, dialog, [role="dialog"]')) return el;
    }
    return null;
  }

  function findSplashContainer(img, body) {
    let node = img?.parentElement || null;
    let candidate = node;
    while (node && node !== body && node.matches?.('.MuiBox-root')) {
      if (node.children.length === 1) candidate = node;
      else break;
      node = node.parentElement;
    }
    return candidate;
  }

  function isStageNode(node) {
    return node?.nodeType === 1 && (node.id === STAGE_ID || node.id === HOST_ID);
  }

  function isOnlyStageMutation(records) {
    if (!records?.length) return false;
    for (const rec of records) {
      if (rec.type !== 'childList') return false;
      if (isStageNode(rec.target)) continue;
      for (const node of rec.addedNodes) if (!isStageNode(node)) return false;
      for (const node of rec.removedNodes) if (!isStageNode(node)) return false;
    }
    return true;
  }

  const hasPatientHeaderStack = header => Boolean(
    header?.id === 'menu-app-bar-element' &&
    [...header.querySelectorAll('.MuiToolbar-root > .MuiStack-root')].some(
      el => !el.hasAttribute('data-hhr-ops-account-slot') &&
        !el.querySelector(':scope > ' + ACCOUNT_TRIGGER) &&
        !el.querySelector(':scope > button[aria-haspopup] .MuiAvatar-root') &&
        Boolean(el.querySelector('p, span.MuiTypography-caption'))
    )
  );

  const isPolicyModOn = mod => !globalThis.HhrEloisaFeaturePolicy || globalThis.HhrEloisaFeaturePolicy.isModuleEnabledInPage(mod);
  function syncDashboardView(root, win, map, theme, attr) {
    const path = win.location?.pathname;
    // Worklist chrome is also enabled outside Compacto. The layout mark follows only once rows exist.
    const rawDash = map?.dashboardView?.(path);
    const view = theme && theme !== 'off' && map?.isWorklist?.(path) && isPolicyModOn('worklists')
      ? 'worklist' : theme === 'compact' && rawDash && (rawDash !== 'care-execution' || isPolicyModOn('treatment')) ? rawDash : null;
    if (view) {
      if (root.getAttribute(attr) !== view) root.setAttribute(attr, view);
    } else if (root.hasAttribute(attr)) root.removeAttribute(attr);
  }

  function isThemeAllowedForRoute(root, themes, kind, { allowCached = false } = {}) {
    if (!kind) return false;
    if (kind === 'worklist') {
      if (!isPolicyModOn('worklists')) return false;
      const cached = themes?.cached?.();
      if (cached) return cached !== 'off';
      return root.getAttribute('data-hhr-ficha-theme') === 'compact';
    }
    if (!isPolicyModOn('chart')) return false;
    const attr = root.getAttribute('data-hhr-ficha-theme');
    if (attr) return attr === 'compact';
    if (!allowCached) return false;
    const cached = themes?.cached?.();
    if (cached === 'compact') {
      root.setAttribute('data-hhr-ficha-theme', 'compact');
      return true;
    }
    return false;
  }

  function syncSplashMarks(doc, markedSplashes, splashAttr) {
    const next = new Set();
    if (doc.body) {
      for (const img of doc.querySelectorAll(SPLASH_SELECTOR)) {
        const box = findSplashContainer(img, doc.body);
        if (box) {
          if (!box.hasAttribute(splashAttr)) box.setAttribute(splashAttr, '');
          next.add(box);
        }
      }
    }
    for (const prev of markedSplashes) {
      if (!next.has(prev)) prev.removeAttribute(splashAttr);
    }
    return next;
  }

  function readBarMetric(win, el, cache, min, max, fallback) {
    if (!el) return fallback;
    const width = win.innerWidth || 0;
    if (cache.el === el && cache.width === width && el.isConnected) return cache.bottom;
    const rect = el.getBoundingClientRect?.();
    const bottom = rect ? Math.round(rect.bottom) : 0;
    if (bottom >= min && bottom <= max) {
      cache.el = el; cache.width = width; cache.bottom = bottom;
      return bottom;
    }
    return fallback;
  }

  const REFERENCE_WARM_SELECTOR =
    '#hhr-summary-new-evolution,button.hhr-evo-entry,[id^="summarybuttonform"],' +
    '.MuiCardHeader-action button,[data-hhr-round-actions] button,' +
    '#medicationEntrySection td button,#freeIndicationEntrySection td button,[role="menuitem"]';
  function tabWarmTarget(node, map) {
    const tab = node?.closest?.('[role="tab"]');
    if (!tab || tab.getAttribute('aria-selected') === 'true' || tab.disabled || tab.getAttribute('aria-disabled') === 'true') return null;
    if (tab.id === map?.tabIds?.plan) return ['ficha-care-plan', 'HhrFichaCarePlan', tab];
    if (tab.id === map?.tabIds?.history) return ['ficha-history', 'HhrHistoryDateNavigation', tab];
    if (tab.id === map?.tabIds?.discharge || tab.id === (map?.tabPrefix || '') + 'nurse-discharge') {
      return ['ficha-discharge', 'HhrFichaDischarge', tab];
    }
    return null;
  }
  function linkWarmTarget(node, map) {
    const link = node?.closest?.('a[href]');
    if (link) {
      const href = link.getAttribute('href') || '';
      if (map?.chartDestination?.(href)) return ['ficha-view', 'HhrNativeFichaPresentation', link];
      if (map?.isWorklist?.(href)) return ['worklist', 'HhrNativeWorklistPresentation', link];
    }
    return tabWarmTarget(node, map);
  }
  function pointerWarmTarget(event, map, pathname) {
    if (event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
    const hit = linkWarmTarget(event.target, map);
    if (hit) return [hit[0], hit[1]];
    if (!event.target?.closest?.('[role="tab"]') && map?.isFicha?.(pathname) && event.target?.closest?.(REFERENCE_WARM_SELECTOR)) {
      return ['ficha-reference', 'HhrFichaEvolutionWorkspace'];
    }
    return null;
  }

  function parsePatientHeaderHint(data, map, pathname) {
    if (data?.type !== 'HHR_PATIENT_HEADER_HINT' || !/^[1-9]\d{0,15}$/.test(String(data.encId || ''))) return null;
    if (map.episodeOf(pathname) !== String(data.encId)) return null;
    return {
      encId: String(data.encId),
      bed: typeof data.bed === 'string' ? data.bed.trim().slice(0, 24) : '',
      birthDate: typeof data.birthDate === 'string' ? data.birthDate.trim().slice(0, 32) : '',
      estimatedAge: Number.isFinite(Number(data.estimatedAge)) ? Number(data.estimatedAge) : null,
      ageUnit: typeof data.ageUnit === 'string' ? data.ageUnit.trim().slice(0, 24) : '',
    };
  }

  function requestWarmBundle({ bundle, loadedGlobal, requestedBundles, win, root, themes, runtimeMessages, chromeApi }) {
    if (requestedBundles.has(bundle) || win[loadedGlobal] || themes?.cached?.() === 'off') return false;
    const bundleMod = globalThis.HhrEloisaFeaturePolicy?.bundleModuleFor?.(bundle);
    if (bundleMod && !isPolicyModOn(bundleMod)) return false;
    const loadType = runtimeMessages?.LOAD_CENTER_BUNDLE;
    const send = chromeApi?.runtime?.sendMessage;
    if (!loadType || typeof send !== 'function') return false;
    requestedBundles.add(bundle);
    const skipPrereqs = bundle === 'ficha-view' && Boolean(
      root.dataset?.hhrPrescriptionPrintScript && win.HhrSharedUtils && win.HhrClinicalFormatters && win.HhrDomObserverHub
    );
    const payload = skipPrereqs ? { type: loadType, bundle, skipPrereqs: true } : { type: loadType, bundle };
    try {
      Promise.resolve(send.call(chromeApi.runtime, payload))
        .then(result => { if (!result?.ok) requestedBundles.delete(bundle); })
        .catch(() => { requestedBundles.delete(bundle); });
      return true;
    } catch {
      requestedBundles.delete(bundle);
      return false;
    }
  }

  function applyChromeState({
    root, win, appliedChrome, cachedTopBar, cachedTabsBar, rootAttr, topbarAttr,
    mode, header, tabsBar = null, topbarReady, isFicha, fallbackBar = '',
  }) {
    const top = topbarReady ? readBarMetric(win, header, cachedTopBar, 44, 88, 64) : 0;
    const bar = topbarReady
      ? (isFicha ? readBarMetric(win, tabsBar, cachedTabsBar, Math.max(48, top + 1), 140, top + 40)
        : tabsBar ? readBarMetric(win, tabsBar, cachedTabsBar, Math.max(48, top + 1), 180, top + 34)
        : top)
      : 0;
    if (appliedChrome.mode !== mode) {
      if (root.getAttribute(rootAttr) !== mode) root.setAttribute(rootAttr, mode);
      appliedChrome.mode = mode;
    }
    if (appliedChrome.topbar !== topbarReady) {
      if (topbarReady) root.setAttribute(topbarAttr, '');
      else root.removeAttribute(topbarAttr);
      appliedChrome.topbar = topbarReady;
    }
    appliedChrome.topbarSize = topbarReady ? top + 'px' : '';
    appliedChrome.barSize = topbarReady ? bar + 'px' : fallbackBar;
  }

  function checkCappedReady(needsWait, seenAt, setSeenAt, now, capMs, scheduleCap) {
    if (!needsWait) { setSeenAt(0); return true; }
    const start = seenAt || (setSeenAt(now()), now());
    if (now() - start >= capMs) return true;
    scheduleCap(start);
    return false;
  }

  const STAGE_OBSERVER_ATTRS = Object.freeze([
    'data-hhr-ficha-theme', 'data-hhr-round', 'data-hhr-round-arriving', 'data-hhr-round-columns',
    'aria-selected', 'aria-busy', 'hidden', 'aria-hidden', 'data-hhr-reading',
    'data-hhr-patient-header', 'data-hhr-ops-header', 'data-hhr-ficha-primary',
    'data-hhr-worklist-layout', 'data-hhr-worklist-page', 'data-hhr-compact-worklist',
  ]);

  function inspectStageAttrRecords(records, routeKind, arrivingFrame, onPrimaryChanged) {
    const bodyOnly = routeKind === 'tab' || routeKind === 'reload';
    for (const rec of records) {
      if (rec.type !== 'attributes') continue;
      if (rec.attributeName === 'data-hhr-ficha-theme' ||
          (routeKind === 'worklist' && (rec.attributeName === 'data-hhr-worklist-layout' ||
            rec.attributeName === 'data-hhr-worklist-page' || rec.attributeName === 'data-hhr-ops-header')) ||
          ((bodyOnly || routeKind === 'ficha') && rec.target === arrivingFrame && rec.target.isConnected &&
            rec.attributeName === 'data-hhr-round-arriving' && !rec.target.hasAttribute(rec.attributeName))) {
        return true;
      }
      if (rec.attributeName === 'data-hhr-ficha-primary') onPrimaryChanged();
    }
    return false;
  }

  function setStageSizeProp(stageNode, name, value) {
    const style = stageNode.style;
    if (style.getPropertyValue(name) === value) return;
    if (value) style.setProperty(name, value);
    else style.removeProperty(name);
  }

  function readWorklistLoadSnapshot(doc, map) {
    const main = doc.querySelector('main');
    const scope = main || doc.body;
    const header = findTopBar(doc, map);
    const linearProgress = hasVisibleProgress(scope);
    const tableSkeletons = hasVisibleLoader(scope, WORKLIST_SKELETON, COMPACT_WORKLIST_LOADING);
    const compactLoading = hasCompactWorklistLoader(scope);
    const realRows = hasRealWorklistRow(scope);
    const visibleAlert = hasVisibleAlert(scope);
    const emptyDoc = doc.readyState === 'loading' || (!main && !hasNonScriptBodyContent(doc));
    const unmountedShell = isWorklistShellUnmounted(scope, header);
    return { main, scope, header, linearProgress, tableSkeletons, compactLoading, realRows, visibleAlert, emptyDoc, unmountedShell };
  }

  function readFichaLoadSnapshot(doc, map) {
    const main = doc.querySelector('main');
    const header = findTopBar(doc, map);
    const realTab = findRealTab(doc);
    const tabsBar = realTab?.closest?.('.MuiAppBar-root') || main?.querySelector('header.MuiAppBar-root') || null;
    const tabSkeletons = Boolean(main?.querySelector('header.MuiAppBar-root .MuiSkeleton-root'));
    const linearProgress = hasVisibleProgress(main);
    const frame = main?.querySelector('[data-hhr-round="frame"]') || null;
    const roundArriving = Boolean(frame?.hasAttribute('data-hhr-round-arriving'));
    const cardSkeletons = Boolean(main?.querySelector(CARD_SKELETON));
    const summaryTab = findSummaryTab(doc);
    const summarySelected = summaryTab?.getAttribute('aria-selected') === 'true';
    const emptySummaryBody = Boolean(summarySelected && main && !main.querySelector(SUMMARY_CONTENT));
    const emptyDoc = doc.readyState === 'loading' || (!main && !hasNonScriptBodyContent(doc));
    const awaitingFichaShell = Boolean(
      header && !realTab && !frame && !main?.querySelector(SUMMARY_CONTENT) &&
      !hasVisibleAlert(main) && (!main || !hasVisibleText(main))
    );
    return {
      main, header, realTab, tabsBar, tabSkeletons, linearProgress, frame,
      roundArriving, cardSkeletons, summarySelected, emptySummaryBody, emptyDoc, awaitingFichaShell,
    };
  }

  function createHoverWarmController({ doc, win, map, requestedBundles, warmBundle, isDisposed }) {
    let hoverWarmTimer = 0;
    let hoverWarmNode = null;
    const cancel = () => {
      if (hoverWarmTimer) { win.clearTimeout(hoverWarmTimer); hoverWarmTimer = 0; }
      hoverWarmNode = null;
    };
    const allWarmableLoaded = () => Boolean(
      win.HhrNativeFichaPresentation && win.HhrNativeWorklistPresentation &&
      win.HhrHistoryDateNavigation && win.HhrFichaCarePlan && win.HhrFichaDischarge
    );
    const schedule = (event, delayMs) => {
      if (isDisposed() || doc.hidden || allWarmableLoaded()) return;
      if (event?.type === 'pointerover' && event.pointerType === 'touch') return;
      const hit = linkWarmTarget(event?.target, map);
      if (!hit) { if (event?.type === 'pointerover') cancel(); return; }
      const [bundle, loadedGlobal, link] = hit;
      if (requestedBundles.has(bundle) || win[loadedGlobal]) { cancel(); return; }
      if (hoverWarmNode === link) return;
      cancel();
      hoverWarmNode = link;
      hoverWarmTimer = win.setTimeout(() => {
        hoverWarmTimer = 0;
        if (!isDisposed() && hoverWarmNode === link && link.isConnected) warmBundle(bundle, loadedGlobal);
        hoverWarmNode = null;
      }, delayMs);
    };
    return {
      cancel,
      onPointerOver: event => schedule(event, 80),
      onPointerOut: event => { if (hoverWarmNode && !hoverWarmNode.contains(event?.relatedTarget)) cancel(); },
      onFocusIn: event => schedule(event, 120),
      onPointerDown: event => {
        if (isDisposed()) return;
        cancel();
        const target = pointerWarmTarget(event, map, win.location?.pathname);
        if (target) warmBundle(target[0], target[1]);
      },
    };
  }

  globalThis.HhrFichaLoadingDom = Object.freeze({
    SPLASH_SELECTOR, ACCOUNT_TRIGGER, SUMMARY_CONTENT, findRealTab, findSummaryTab, isSummaryTabNode, isKnownChartTab, isWorklistTabNode,
    hasNativeAccountBtn, hasPatientHeaderStack, findTopBar, findSplashContainer, isOnlyStageMutation,
    STAGE_ID, HOST_ID, CARD_SKELETON, COMPACT_WORKLIST_LOADING, WORKLIST_SKELETON, TAB_LOADER,
    hasVitalsGrid, vitalSurface, replacingVitals, readingRow, summaryRow, sameReadingRow,
    hasVisibleProgress, hasVisibleLoader, hasCompactWorklistLoader, hasVisibleAlert, hasRealWorklistRow,
    hasWorklistLayoutShell, isWorklistShellUnmounted, hasEmptyWorklistBody, isWorklistTabPending,
    hasVisibleText, hasNonScriptBodyContent, createStageElement, mayReload, readReload, tabPending,
    syncDashboardView, isThemeAllowedForRoute, syncSplashMarks, readBarMetric,
    linkWarmTarget, pointerWarmTarget, parsePatientHeaderHint,
    requestWarmBundle, applyChromeState, checkCappedReady,
    STAGE_OBSERVER_ATTRS, inspectStageAttrRecords, setStageSizeProp,
    readWorklistLoadSnapshot, readFichaLoadSnapshot, createHoverWarmController,
  });
})();
