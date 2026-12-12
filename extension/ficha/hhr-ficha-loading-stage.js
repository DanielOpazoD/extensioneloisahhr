// One continuous loading state for a ficha in Compacto (owner, 02-12-2026; DEC-061).
// Eliminates Eloísa's pulsing logo splash, tab skeletons, indeterminate progress bar, and
// intermediate skeleton jumps by holding one quiet Resumen silhouette until the page settles.
(() => {
  'use strict';
  if (globalThis.HhrFichaLoadingStage) return;

  const DASHBOARD = 'data-hhr-dashboard-view';
  const ROOT_ATTR = 'data-hhr-ficha-loading';
  const TOPBAR_ATTR = 'data-hhr-loading-topbar';
  const SPLASH_ATTR = 'data-hhr-ficha-splash';
  const FADE_ATTR = 'data-hhr-loading-fading';
  const TAB_PENDING_ATTR = 'data-hhr-tab-pending';
  const {
    STAGE_ID, CARD_SKELETON, COMPACT_WORKLIST_LOADING, WORKLIST_SKELETON, TAB_LOADER,
    hasVisibleProgress, hasVisibleLoader, hasCompactWorklistLoader, hasVisibleAlert, hasRealWorklistRow,
    hasVisibleText, hasNonScriptBodyContent, createStageElement, mayReload, readReload, hasPanelContent,
  } = globalThis.HhrFichaLoadingDom;
  const MAX_TOTAL_MS = 3500;
  const MAX_ROUND_MS = 2500;
  const MAX_TAB_MS = 2500;
  const GRACE_MS = 140;
  const FADE_MS = 160;
  const TAB_DEBOUNCE_MS = 180;
  const STYLE_CAP_MS = 900;
  const SPLASH_SELECTOR = 'img[src*="logo-simple"], img[alt*="Espere un momento"]';
  const ACCOUNT_TRIGGER = 'button[aria-controls="menu-appbar"], button[data-hhr-ops-replaced-account]';
  const REAL_TAB = '[role="tab"][id^="encounter-event-tab-"]';
  const KNOWN_TAB_LABELS = new Set([
    'resumen', 'antecedentes', 'plan de tratamiento', 'ejecucion de cuidados', 'historial', 'alta',
  ]);
  const normalizeTabLabel = value => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const isKnownChartTab = tab => Boolean(
    tab && (tab.matches?.(REAL_TAB) || KNOWN_TAB_LABELS.has(normalizeTabLabel(tab.textContent)))
  );
  const findRealTab = doc => doc.querySelector(REAL_TAB) ||
    [...doc.querySelectorAll('header.MuiAppBar-root [role="tab"], main [role="tablist"] [role="tab"]')].find(isKnownChartTab) ||
    null;
  const findSummaryTab = doc => doc.getElementById('encounter-event-tab-summary') ||
    [...doc.querySelectorAll('[role="tab"]')].find(tab => normalizeTabLabel(tab.textContent) === 'resumen') ||
    null;
  const isSummaryTabNode = (tab, targetTabId) =>
    targetTabId === 'encounter-event-tab-summary' || normalizeTabLabel(tab?.textContent) === 'resumen';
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
    return node?.nodeType === 1 && node.id === STAGE_ID;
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

  function create({
    doc = globalThis.document,
    win = globalThis,
    map = globalThis.HhrEloisaMap,
    themes = globalThis.HhrFichaThemes,
    chromeApi = globalThis.chrome,
    runtimeMessages = globalThis.HhrRayenMessageContract?.types,
    now = () => Date.now(),
  } = {}) {
    const root = doc.documentElement;
    let active = false, disposed = false, afterSave = false, routeKind = '', tabStageKind = 'tab', episodeKey = '', completedEpisode = '';
    let startedAt = 0, roundSeenAt = 0, headerSeenAt = 0, tabsSeenAt = 0;
    let sawNativeLoader = false, sawRoundArriving = false, fromRouteChange = false;
    let latestHint = null, graceTimer = 0, capTimer = 0, tabTimer = 0, styleTimer = 0, fadeTimer = 0, syncRaf = 0, syncTimer = 0;
    let observer = null, stageNode = null, markedSplashes = new Set();
    const requestedBundles = new Set();
    let cachedTopBar = { el: null, width: 0, bottom: 0 };
    let cachedTabsBar = { el: null, width: 0, bottom: 0 };
    let appliedChrome = { mode: '', topbar: false, topbarSize: '', barSize: '' };

    const invalidateBarMetrics = () => {
      cachedTopBar = { el: null, width: 0, bottom: 0 };
      cachedTabsBar = { el: null, width: 0, bottom: 0 };
    };
    const resetChromeCache = () => {
      invalidateBarMetrics();
      appliedChrome = { mode: '', topbar: false, topbarSize: '', barSize: '' };
    };
    const cancelScheduledSync = () => {
      if (syncRaf && typeof win.cancelAnimationFrame === 'function') { win.cancelAnimationFrame(syncRaf); syncRaf = 0; }
      if (syncTimer) { win.clearTimeout(syncTimer); syncTimer = 0; }
    };

    const warmBundle = (bundle, loadedGlobal) => {
      if (disposed || requestedBundles.has(bundle) || win[loadedGlobal]) return false;
      if (themes?.cached?.() === 'off') return false;
      const loadType = runtimeMessages?.LOAD_CENTER_BUNDLE;
      const send = chromeApi?.runtime?.sendMessage;
      if (!loadType || typeof send !== 'function') return false;
      requestedBundles.add(bundle);
      try {
        Promise.resolve(send.call(chromeApi.runtime, { type: loadType, bundle }))
          .then(result => { if (result && result.ok === false) requestedBundles.delete(bundle); })
          .catch(() => { requestedBundles.delete(bundle); });
        return true;
      } catch {
        requestedBundles.delete(bundle);
        return false;
      }
    };
    const warmFichaBundle = () => warmBundle('ficha-view', 'HhrNativeFichaPresentation');
    const warmWorklistBundle = () => warmBundle('worklist', 'HhrNativeWorklistPresentation');

    // React can replace main before the next presentation pass. Name standalone routes on html
    // synchronously, including back/forward and cold entry, without enabling patient features.
    const syncDashboard = (theme = themes?.cached?.()) => {
      const path = win.location?.pathname;
      // Worklist chrome is also enabled outside Compacto. The layout mark follows only once rows exist.
      const view = theme && theme !== 'off' && map?.isWorklist?.(path)
        ? 'worklist' : theme === 'compact' && map?.dashboardView?.(path);
      if (view) {
        if (root.getAttribute(DASHBOARD) !== view) root.setAttribute(DASHBOARD, view);
      } else if (root.hasAttribute(DASHBOARD)) root.removeAttribute(DASHBOARD);
    };
    syncDashboard();

    const currentRoute = () => {
      const path = win.location?.pathname || '';
      if (map?.isFicha(path)) return { kind: 'ficha', key: path };
      if (map?.isWorklist(path)) return { kind: 'worklist', key: path };
      return null;
    };

    const isThemeAllowed = (kind, { allowCached = false } = {}) => {
      if (!kind) return false;
      if (kind === 'worklist') {
        const cached = themes?.cached?.();
        if (cached) return cached !== 'off';
        return root.getAttribute('data-hhr-ficha-theme') === 'compact';
      }
      const attr = root.getAttribute('data-hhr-ficha-theme');
      if (attr) return attr === 'compact';
      if (!allowCached) return false;
      const cached = themes?.cached?.();
      if (cached === 'compact') {
        root.setAttribute('data-hhr-ficha-theme', 'compact');
        return true;
      }
      return false;
    };

    const clearTimers = () => {
      if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
      if (capTimer) { win.clearTimeout(capTimer); capTimer = 0; }
      if (tabTimer) { win.clearTimeout(tabTimer); tabTimer = 0; }
      if (styleTimer) { win.clearTimeout(styleTimer); styleTimer = 0; }
      root.removeAttribute(TAB_PENDING_ATTR);
    };

    const scheduleStyleCap = since => {
      if (styleTimer || !since) return;
      const wait = Math.max(16, STYLE_CAP_MS - (now() - since));
      styleTimer = win.setTimeout(() => { styleTimer = 0; if (!disposed && active) sync(); }, wait);
    };

    const isTopBarReady = (header, hasSplash, isFicha) => {
      if (!header || hasSplash) { headerSeenAt = 0; return false; }
      const hasPatientStack = isFicha && header.id === 'menu-app-bar-element' &&
        [...header.querySelectorAll('.MuiToolbar-root > .MuiStack-root')].some(
          el => !el.hasAttribute('data-hhr-ops-account-slot') &&
            !el.querySelector(':scope > ' + ACCOUNT_TRIGGER) &&
            !el.querySelector(':scope > button[aria-haspopup] .MuiAvatar-root') &&
            Boolean(el.querySelector('p, span.MuiTypography-caption'))
        );
      const needsPatient = Boolean(hasPatientStack && !header.hasAttribute('data-hhr-patient-header'));
      const needsOps = Boolean(
        header.matches?.('header.MuiAppBar-root') && hasNativeAccountBtn(header) &&
        !header.hasAttribute('data-hhr-ops-header')
      );
      if (!needsPatient && !needsOps) { headerSeenAt = 0; return true; }
      if (!headerSeenAt) headerSeenAt = now();
      if (now() - headerSeenAt >= STYLE_CAP_MS) return true;
      scheduleStyleCap(headerSeenAt);
      return false;
    };

    const areTabsStyled = realTab => {
      const muiTabs = realTab?.closest?.('.MuiTabs-root');
      if (!muiTabs || muiTabs.hasAttribute('data-hhr-ficha-primary')) { tabsSeenAt = 0; return true; }
      if (!tabsSeenAt) tabsSeenAt = now();
      if (now() - tabsSeenAt >= STYLE_CAP_MS) return true;
      scheduleStyleCap(tabsSeenAt);
      return false;
    };

    const clearSplashes = () => {
      for (const el of markedSplashes) el.removeAttribute(SPLASH_ATTR);
      markedSplashes.clear();
    };

    const stopObserver = () => {
      cancelScheduledSync();
      if (observer) { observer.disconnect(); observer = null; }
    };

    const clearFade = () => {
      if (fadeTimer) { win.clearTimeout(fadeTimer); fadeTimer = 0; }
      const existing = doc.getElementById(STAGE_ID);
      if (existing?.hasAttribute(FADE_ATTR)) existing.remove();
    };

    const finish = ({ remember = true, fade = false } = {}) => {
      clearTimers();
      stopObserver();
      clearSplashes();
      resetChromeCache();
      const finishedKind = routeKind;
      const prevMode = root.getAttribute(ROOT_ATTR);
      const prevBar = root.style.getPropertyValue('--hhr-loading-bar');
      const prevTopbar = root.hasAttribute(TOPBAR_ATTR);
      const prevTopbarSize = root.style.getPropertyValue('--hhr-loading-topbar');
      const wasPainted = Boolean(sawNativeLoader || fromRouteChange || finishedKind === 'tab');
      active = false;
      afterSave = false;
      routeKind = '';
      sawNativeLoader = false;
      sawRoundArriving = false;
      fromRouteChange = false;
      roundSeenAt = 0;
      headerSeenAt = 0;
      tabsSeenAt = 0;
      if (remember && episodeKey && finishedKind !== 'tab') completedEpisode = episodeKey;
      root.removeAttribute(ROOT_ATTR);
      root.removeAttribute(TOPBAR_ATTR);
      root.style.removeProperty('--hhr-loading-bar');
      root.style.removeProperty('--hhr-loading-topbar');
      const stageEl = doc.getElementById(STAGE_ID);
      stageNode = null;
      const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      if (fade && !disposed && wasPainted && stageEl && prevMode && !reducedMotion) {
        if (fadeTimer) { win.clearTimeout(fadeTimer); fadeTimer = 0; }
        stageEl.dataset.hhrStageMode = prevMode;
        const setProp = (prop, val) => val ? stageEl.style.setProperty(prop, val) : stageEl.style.removeProperty(prop);
        setProp('--hhr-loading-bar', prevBar);
        setProp('--hhr-loading-topbar', prevTopbarSize);
        stageEl.toggleAttribute(TOPBAR_ATTR, prevTopbar);
        stageEl.setAttribute(FADE_ATTR, '');
        fadeTimer = win.setTimeout(() => { fadeTimer = 0; if (stageEl.hasAttribute(FADE_ATTR)) stageEl.remove(); }, FADE_MS);
        return;
      }
      if (fadeTimer) { win.clearTimeout(fadeTimer); fadeTimer = 0; }
      stageEl?.remove();
    };

    const ensureStageMounted = (kind = 'ficha') => {
      if (!doc.body) return;
      clearFade();
      const existing = stageNode?.isConnected ? stageNode : doc.getElementById(STAGE_ID);
      if (existing && existing.dataset.hhrStageKind === kind) { stageNode = existing; return; }
      existing?.remove();
      stageNode = createStageElement(doc, kind);
      doc.body.append(stageNode);
    };

    const syncSplashes = () => {
      const next = new Set();
      if (doc.body) {
        for (const img of doc.querySelectorAll(SPLASH_SELECTOR)) {
          const box = findSplashContainer(img, doc.body);
          if (box) {
            if (!box.hasAttribute(SPLASH_ATTR)) box.setAttribute(SPLASH_ATTR, '');
            next.add(box);
          }
        }
      }
      for (const prev of markedSplashes) {
        if (!next.has(prev)) prev.removeAttribute(SPLASH_ATTR);
      }
      markedSplashes = next;
      return next.size > 0;
    };

    const readBarMetric = (el, cache, min, max, fallback) => {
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
    };

    const setRootVar = (name, key, value) => {
      if (appliedChrome[key] === value) return;
      if (value) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
      appliedChrome[key] = value;
    };

    const applyChrome = ({ mode, header, tabsBar = null, topbarReady, isFicha, fallbackBar = '' }) => {
      // Read geometry before mutating root attributes/CSS vars to prevent forced reflows (DEC-082).
      const top = topbarReady ? readBarMetric(header, cachedTopBar, 44, 88, 64) : 0;
      const bar = topbarReady ? (isFicha ? readBarMetric(tabsBar, cachedTabsBar, 48, 140, top + 40) : top) : 0;
      if (appliedChrome.mode !== mode) {
        if (root.getAttribute(ROOT_ATTR) !== mode) root.setAttribute(ROOT_ATTR, mode);
        appliedChrome.mode = mode;
      }
      if (appliedChrome.topbar !== topbarReady) {
        if (topbarReady) root.setAttribute(TOPBAR_ATTR, '');
        else root.removeAttribute(TOPBAR_ATTR);
        appliedChrome.topbar = topbarReady;
      }
      setRootVar('--hhr-loading-topbar', 'topbarSize', topbarReady ? top + 'px' : '');
      setRootVar('--hhr-loading-bar', 'barSize', topbarReady ? bar + 'px' : fallbackBar);
    };

    const tabPending = (main, isSummary, saved) => {
      if (saved) return ['loading', 'gap'].includes(readReload(main, false));
      if (hasVisibleAlert(main)) return false;
      return hasVisibleLoader(main, TAB_LOADER) ||
        (isSummary && main?.querySelector('[data-hhr-round="frame"][data-hhr-round-arriving]')) || !hasPanelContent(main);
    };

    // Same-route replacements are independent of any particular button or server response.
    // Keep the same fixed surface across header replacement, an empty main and the arriving round.
    const reloadRoute = () => {
      const route = currentRoute();
      if (route) return isThemeAllowed(route.kind) ? route : null;
      return root.hasAttribute(DASHBOARD) ? { kind: 'dashboard', key: win.location.pathname } : null;
    };
    const syncReload = (settled = false, initialState) => {
      const route = reloadRoute();
      if (route?.key !== episodeKey) { finish({ remember: false }); return; }
      const worklist = route.kind === 'worklist';
      const ficha = route.kind === 'ficha';
      const main = doc.querySelector('main');
      const state = initialState || readReload(main, worklist);
      if (state === 'alert') { finish({ remember: false }); return; }
      const header = findTopBar(doc, map);
      const realTab = ficha && findRealTab(doc);
      const tabsBar = realTab && (realTab.closest('.MuiAppBar-root') || main?.querySelector('header.MuiAppBar-root'));
      const splash = syncSplashes();
      const headerLoading = header?.querySelector('.MuiSkeleton-root');
      const topbarReady = !headerLoading && isTopBarReady(header, splash, ficha);
      const tabsReady = realTab && areTabsStyled(realTab);
      const full = ficha ? 'full' : 'worklist';
      const body = ficha ? 'body' : 'worklist-body';
      applyChrome({ mode: topbarReady && (!ficha || tabsReady) ? body : full, header, tabsBar, topbarReady, isFicha: ficha });
      ensureStageMounted(tabStageKind);
      stageNode?.toggleAttribute('data-hhr-reload', true);
      if (!splash && state === 'ready' && (!header || topbarReady) && (!realTab || tabsReady)) {
        if (settled) { finish({ remember: false, fade: true }); return; }
        if (!graceTimer) graceTimer = win.setTimeout(() => {
          graceTimer = 0;
          if (active && routeKind === 'reload') syncReload(true);
        }, GRACE_MS);
      } else if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
    };

    // Called by the shared DOM observer in the mutation microtask, before the first native paint.
    const onMutations = records => {
      if (disposed || active || !mayReload(records)) return;
      // During an explicit tab transition Chrome already holds the old frame. Preserve the fast path.
      if (tabTimer && (root.hasAttribute('data-hhr-ficha-switching') || root.hasAttribute('data-hhr-ficha-settling'))) return;
      const route = reloadRoute();
      if (!route) return;
      const worklist = route.kind === 'worklist';
      const main = doc.querySelector('main');
      const state = readReload(main, worklist);
      if (state !== 'loading' && state !== 'gap') return;
      clearTimers();
      clearFade();
      const tab = !worklist && findSummaryTab(doc);
      const secondary = route.kind === 'dashboard' || (tab && tab.getAttribute('aria-selected') === 'false');
      tabStageKind = worklist ? 'worklist' : secondary ? 'tab' : 'ficha';
      episodeKey = route.key;
      routeKind = 'reload';
      startedAt = now();
      active = true;
      sawNativeLoader = true;
      attachObserver();
      capTimer = win.setTimeout(() => finish({ remember: false, fade: true }), MAX_TAB_MS);
      syncReload(false, state);
    };

    const syncTabBody = (pending = false) => {
      const route = currentRoute();
      if (!route || route.kind !== 'ficha' || route.key !== episodeKey || !isThemeAllowed('ficha')) {
        finish({ remember: false });
        return;
      }
      if (now() - startedAt >= MAX_TAB_MS) {
        finish({ remember: false, fade: true });
        return;
      }
      const main = doc.querySelector('main');
      const header = findTopBar(doc, map);
      const realTab = findRealTab(doc);
      const tabsBar = realTab?.closest?.('.MuiAppBar-root') || main?.querySelector('header.MuiAppBar-root') || null;
      if (pending || tabPending(main, tabStageKind === 'ficha', afterSave)) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        const fallbackBar = header ? '' : readBarMetric(tabsBar, cachedTabsBar, 48, 140, 104) + 'px';
        applyChrome({ mode: 'tab-body', header, tabsBar, topbarReady: Boolean(header), isFicha: true, fallbackBar });
        ensureStageMounted(tabStageKind);
        return;
      }
      finish({ remember: false, fade: true });
    };

    const syncWorklist = route => {
      if (route.kind !== 'worklist' || route.key !== episodeKey || !isThemeAllowed('worklist')) {
        finish({ remember: false });
        return;
      }
      if (now() - startedAt >= MAX_TOTAL_MS) {
        finish({ remember: true, fade: true });
        return;
      }
      const hasSplash = syncSplashes();
      const main = doc.querySelector('main');
      const scope = main || doc.body;
      const header = findTopBar(doc, map);
      const linearProgress = hasVisibleProgress(scope);
      const tableSkeletons = hasVisibleLoader(scope, WORKLIST_SKELETON, COMPACT_WORKLIST_LOADING);
      const compactLoading = hasCompactWorklistLoader(scope);
      const realRows = hasRealWorklistRow(scope);
      const visibleAlert = hasVisibleAlert(scope);
      const emptyDoc = doc.readyState === 'loading' || (!main && !hasNonScriptBodyContent(doc));
      if (hasSplash || linearProgress || tableSkeletons || compactLoading) sawNativeLoader = true;

      const topbarReady = isTopBarReady(header, hasSplash, false);
      const awaitingTopBar = Boolean(header && !hasSplash && !topbarReady);
      const compactReady = Boolean(topbarReady && !linearProgress && !tableSkeletons && compactLoading);
      const loadingNow = emptyDoc || hasSplash || awaitingTopBar || linearProgress || tableSkeletons;
      if (loadingNow) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        applyChrome({ mode: topbarReady ? 'worklist-body' : 'worklist', header, topbarReady, isFicha: false });
        ensureStageMounted('worklist');
        return;
      }

      const settlingRoute = Boolean(fromRouteChange && !sawNativeLoader && (now() - startedAt) < GRACE_MS);
      if (!settlingRoute && (compactReady || realRows || visibleAlert)) { finish({ remember: true, fade: true }); return; }
      const hasEmptyTable = Boolean(scope?.querySelector('table'));
      if (!settlingRoute && !sawNativeLoader && !fromRouteChange && doc.readyState === 'complete' && !hasEmptyTable) {
        finish({ remember: true, fade: true });
        return;
      }

      applyChrome({ mode: topbarReady ? 'worklist-body' : 'worklist', header, topbarReady, isFicha: false });
      ensureStageMounted('worklist');
      if (!graceTimer) {
        graceTimer = win.setTimeout(() => { graceTimer = 0; if (!disposed && active) finish({ remember: true, fade: true }); }, GRACE_MS);
      }
    };

    const sync = () => {
      cancelScheduledSync();
      if (disposed || !active) return;
      if (routeKind === 'reload') { syncReload(); return; }
      if (routeKind === 'tab') { syncTabBody(); return; }
      const route = currentRoute();
      if (!route) { finish({ remember: false }); return; }
      if (routeKind === 'worklist') { syncWorklist(route); return; }
      if (route.kind !== 'ficha' || route.key !== episodeKey || !isThemeAllowed('ficha')) {
        finish({ remember: false });
        return;
      }

      const elapsed = now() - startedAt;
      if (elapsed >= MAX_TOTAL_MS || (roundSeenAt && now() - roundSeenAt >= MAX_ROUND_MS)) {
        finish({ remember: true, fade: true });
        return;
      }

      const hasSplash = syncSplashes();
      const main = doc.querySelector('main');
      const header = findTopBar(doc, map);
      const realTab = findRealTab(doc);
      const tabsBar = realTab?.closest?.('.MuiAppBar-root') ||
        main?.querySelector('header.MuiAppBar-root') || null;
      const tabSkeletons = Boolean(main?.querySelector('header.MuiAppBar-root .MuiSkeleton-root'));
      const linearProgress = hasVisibleProgress(main);
      const frame = main?.querySelector('[data-hhr-round="frame"]') || null;
      const roundArriving = Boolean(frame?.hasAttribute('data-hhr-round-arriving'));
      const cardSkeletons = Boolean(main?.querySelector(CARD_SKELETON));
      const summaryTab = findSummaryTab(doc);
      const summarySelected = summaryTab?.getAttribute('aria-selected') === 'true';
      const emptySummaryBody = Boolean(
        summarySelected && main && !main.querySelector(SUMMARY_CONTENT)
      );
      const emptyDoc = doc.readyState === 'loading' || (!main && !hasNonScriptBodyContent(doc));
      const awaitingFichaShell = Boolean(
        header && !realTab && !frame && !main?.querySelector(SUMMARY_CONTENT) &&
        !hasVisibleAlert(main) && (!main || !hasVisibleText(main))
      );

      if (frame && !roundSeenAt) roundSeenAt = now();
      if (hasSplash || awaitingFichaShell || tabSkeletons || linearProgress || emptySummaryBody ||
          cardSkeletons || roundArriving) {
        sawNativeLoader = true;
      }
      if (roundArriving) sawRoundArriving = true;

      const topbarReady = isTopBarReady(header, hasSplash, true);
      const tabsReady = Boolean(realTab && !tabSkeletons && areTabsStyled(realTab));
      const chromeReady = Boolean(topbarReady && tabsReady);
      const awaitingChromeStyle = Boolean(
        header && !hasSplash && (!topbarReady || (realTab && !tabSkeletons && !tabsReady))
      );
      const loadingNow = emptyDoc || hasSplash || awaitingFichaShell || awaitingChromeStyle ||
        tabSkeletons || linearProgress || emptySummaryBody || cardSkeletons || roundArriving;

      if (loadingNow) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        applyChrome({ mode: chromeReady ? 'body' : 'full', header, tabsBar, topbarReady, isFicha: true });
        ensureStageMounted('ficha');
        return;
      }

      // Settled round or already-rendered page (e.g. smoke fixture): lift immediately.
      if ((!sawNativeLoader && !fromRouteChange) || (sawRoundArriving && !roundArriving && !cardSkeletons)) {
        finish({ remember: true, fade: true });
        return;
      }

      // Bridge brief unmount→mount transitions (SPA route change or splash → tabs → summary).
      applyChrome({ mode: chromeReady ? 'body' : 'full', header, tabsBar, topbarReady, isFicha: true });
      ensureStageMounted('ficha');
      if (!graceTimer) {
        graceTimer = win.setTimeout(() => { graceTimer = 0; if (!disposed && active) finish({ remember: true, fade: true }); }, GRACE_MS);
      }
    };

    const scheduleSync = () => {
      if (disposed || !active || syncRaf || syncTimer) return;
      if (!doc.hidden && typeof win.requestAnimationFrame === 'function') {
        syncRaf = win.requestAnimationFrame(() => {
          syncRaf = 0;
          sync();
        });
      } else {
        syncTimer = win.setTimeout(() => {
          syncTimer = 0;
          sync();
        }, 16);
      }
    };

    const attachObserver = () => {
      if (typeof win.MutationObserver !== 'function') return;
      observer = new win.MutationObserver(records => {
        if (disposed || !active) return;
        if (doc.body && !stageNode?.isConnected) {
          const bodyOnly = routeKind === 'tab' || routeKind === 'reload';
          ensureStageMounted(bodyOnly ? tabStageKind : routeKind);
          if (routeKind === 'reload') stageNode?.toggleAttribute('data-hhr-reload', true);
        }
        for (const rec of records) {
          if (rec.type !== 'attributes') continue;
          if (rec.attributeName === 'data-hhr-ficha-theme') { sync(); return; }
          if (rec.attributeName === 'data-hhr-ficha-primary') cachedTabsBar = { el: null, width: 0, bottom: 0 };
        }
        if (syncRaf || syncTimer || isOnlyStageMutation(records)) return;
        scheduleSync();
      });
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'data-hhr-ficha-theme', 'data-hhr-round-arriving', 'aria-selected', 'aria-busy', 'hidden',
          'data-hhr-patient-header', 'data-hhr-ops-header', 'data-hhr-ficha-primary',
        ],
      });
    };

    const start = ({ force = false, routeChange = false } = {}) => {
      if (disposed) return false;
      const route = currentRoute();
      if (route?.kind === 'ficha') warmFichaBundle();
      else if (route?.kind === 'worklist') warmWorklistBundle();
      if (!route || !isThemeAllowed(route.kind, { allowCached: routeChange })) {
        if (active) finish({ remember: false });
        return false;
      }
      if (!force && (route.key === completedEpisode || (active && route.key === episodeKey && routeKind === route.kind))) {
        if (active) sync();
        return active;
      }
      finish({ remember: false });
      routeKind = route.kind;
      episodeKey = route.key;
      startedAt = now();
      fromRouteChange = Boolean(routeChange);
      active = true;
      const initialMode = route.kind === 'worklist' ? 'worklist' : 'full';
      root.setAttribute(ROOT_ATTR, initialMode);
      appliedChrome.mode = initialMode;
      ensureStageMounted(route.kind);
      attachObserver();
      capTimer = win.setTimeout(() => {
        if (!disposed && active) finish({ remember: true, fade: true });
      }, MAX_TOTAL_MS);
      sync();
      return active;
    };

    const startTabBody = (key, isSummary, saved) => {
      if (disposed || active) return false;
      const route = currentRoute();
      if (!route || route.kind !== 'ficha' || route.key !== key || !isThemeAllowed('ficha')) return false;
      const main = doc.querySelector('main');
      if (!tabPending(main, isSummary, saved)) return false;
      afterSave = saved;
      routeKind = 'tab';
      tabStageKind = isSummary ? 'ficha' : 'tab';
      episodeKey = key;
      startedAt = now();
      active = true;
      attachObserver();
      capTimer = win.setTimeout(() => {
        if (!disposed && active) finish({ remember: false, fade: true });
      }, MAX_TAB_MS);
      syncTabBody(true);
      return active;
    };

    const onRouteChange = () => {
      syncDashboard();
      if (tabTimer) { win.clearTimeout(tabTimer); tabTimer = 0; }
      root.removeAttribute(TAB_PENDING_ATTR);
      const route = currentRoute();
      if (!route) {
        clearFade();
        episodeKey = '';
        completedEpisode = '';
        latestHint = null;
        if (active) finish({ remember: false });
        return;
      }
      if (route.kind !== 'ficha') latestHint = null;
      if (route.key !== episodeKey) {
        completedEpisode = '';
        start({ force: true, routeChange: true });
      }
    };

    const onPointerDown = event => {
      if (disposed || event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (map?.chartDestination?.(href)) warmFichaBundle();
      else if (map?.isWorklist?.(href)) warmWorklistBundle();
    };

    const queueBody = (key, isSummary, saved = false) => {
      if (tabTimer) win.clearTimeout(tabTimer);
      clearFade();
      root.setAttribute(TAB_PENDING_ATTR, '');
      tabTimer = win.setTimeout(() => {
        tabTimer = 0;
        root.removeAttribute(TAB_PENDING_ATTR);
        startTabBody(key, isSummary, saved);
      }, TAB_DEBOUNCE_MS);
    };

    const afterWrite = () => {
      if (active || disposed || tabTimer || !isThemeAllowed('ficha')) return;
      const route = currentRoute();
      if (route?.kind !== 'ficha') return;
      queueBody(route.key, findSummaryTab(doc)?.getAttribute('aria-selected') === 'true', true);
    };

    const onTabClick = event => {
      if (disposed || (active && routeKind !== 'tab' && routeKind !== 'reload')) return;
      if (event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const tab = event.target?.closest?.('[role="tab"]');
      if (!isKnownChartTab(tab) || tab.getAttribute('aria-selected') === 'true' || tab.disabled || tab.getAttribute('aria-disabled') === 'true') return;
      const route = currentRoute();
      if (!route || route.kind !== 'ficha' || !isThemeAllowed('ficha')) return;
      if (active) finish({ remember: false });
      queueBody(route.key, isSummaryTabNode(tab, tab.id));
    };

    const onWindowMessage = event => {
      if (disposed || event.source !== win || event.origin !== win.location?.origin) return;
      const data = event.data;
      if (data?.type !== 'HHR_PATIENT_HEADER_HINT' || !/^[1-9]\d{0,15}$/.test(String(data.encId || ''))) return;
      latestHint = {
        encId: String(data.encId),
        bed: typeof data.bed === 'string' ? data.bed.trim().slice(0, 24) : '',
        birthDate: typeof data.birthDate === 'string' ? data.birthDate.trim().slice(0, 32) : '',
        estimatedAge: Number.isFinite(Number(data.estimatedAge)) ? Number(data.estimatedAge) : null,
        ageUnit: typeof data.ageUnit === 'string' ? data.ageUnit.trim().slice(0, 24) : '',
      };
    };

    const onReady = () => { if (active) sync(); };
    const docListeners = [
      ['DOMContentLoaded', onReady],
      ['pointerdown', onPointerDown, { capture: true, passive: true }],
      ['click', onTabClick, { capture: true, passive: true }],
    ];
    const winListeners = [
      ['message', onWindowMessage], ['hhr:fichamedico-locationchange', onRouteChange],
      ['popstate', onRouteChange], ['hashchange', onRouteChange],
      ['resize', invalidateBarMetrics, { passive: true }],
    ];
    for (const [ev, fn, opts] of docListeners) doc.addEventListener(ev, fn, opts);
    for (const [ev, fn, opts] of winListeners) win.addEventListener(ev, fn, opts);

    const dispose = () => {
      disposed = true;
      root.removeAttribute(DASHBOARD);
      latestHint = null;
      finish({ remember: false });
      for (const [ev, fn, opts] of docListeners) doc.removeEventListener(ev, fn, Boolean(opts?.capture));
      for (const [ev, fn] of winListeners) win.removeEventListener(ev, fn);
    };

    return Object.freeze({
      start, sync, syncDashboard, afterWrite, onMutations, warmFichaBundle, warmWorklistBundle,
      latestHeaderHint: () => latestHint, dispose, isActive: () => active,
    });
  }

  const live = globalThis.document && globalThis.HhrEloisaMap ? create() : null;
  if (live) live.start();

  globalThis.HhrFichaLoadingStage = Object.freeze({
    create, live, STAGE_ID, ROOT_ATTR, TOPBAR_ATTR, SPLASH_ATTR, FADE_ATTR,
    MAX_TOTAL_MS, MAX_ROUND_MS, MAX_TAB_MS, GRACE_MS, FADE_MS, TAB_DEBOUNCE_MS,
  });
})();
