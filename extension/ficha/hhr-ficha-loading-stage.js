// One continuous loading state for a ficha in Compacto (owner, 02-12-2026; DEC-061).
// Eliminates Eloísa's pulsing logo splash, tab skeletons, indeterminate progress bar, and
// intermediate skeleton jumps by holding one quiet Resumen silhouette until the page settles.
(() => {
  'use strict';
  globalThis.HhrFichaLoadingStage?.live?.dispose?.();
  const DASHBOARD = 'data-hhr-dashboard-view';
  const ROOT_ATTR = 'data-hhr-ficha-loading';
  const TOPBAR_ATTR = 'data-hhr-loading-topbar';
  const SPLASH_ATTR = 'data-hhr-ficha-splash';
  const FADE_ATTR = 'data-hhr-loading-fading';
  const TAB_PENDING_ATTR = 'data-hhr-tab-pending';
  const {
    SUMMARY_CONTENT, findRealTab, findSummaryTab, isSummaryTabNode, isKnownChartTab, isWorklistTabNode,
    hasNativeAccountBtn, hasPatientHeaderStack, findTopBar, isOnlyStageMutation,
    STAGE_ID, HOST_ID, CARD_SKELETON, COMPACT_WORKLIST_LOADING, WORKLIST_SKELETON,
    hasVitalsGrid, vitalSurface, replacingVitals, readingRow, summaryRow, sameReadingRow,
    hasVisibleProgress, hasVisibleLoader, hasCompactWorklistLoader, hasVisibleAlert, hasRealWorklistRow,
    hasWorklistLayoutShell, isWorklistShellUnmounted, hasEmptyWorklistBody, isWorklistTabPending,
    hasVisibleText, hasNonScriptBodyContent, createStageElement, mayReload, readReload, tabPending,
    syncDashboardView, isThemeAllowedForRoute, syncSplashMarks, readBarMetric,
    linkWarmTarget, pointerWarmTarget, parsePatientHeaderHint,
    requestWarmBundle, applyChromeState, checkCappedReady,
  } = globalThis.HhrFichaLoadingDom;
  const MAX_TOTAL_MS = 3500;
  const MAX_ROUND_MS = 2500;
  const MAX_TAB_MS = 2500;
  const GRACE_MS = 140;
  const FADE_MS = 160;
  const TAB_DEBOUNCE_MS = 180;
  const STYLE_CAP_MS = 900;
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
    // Keep the cover's insertions and removals local instead of invalidating siblings of the app.
    const host = doc.getElementById(HOST_ID) || doc.createElement('div');
    host.id = HOST_ID;
    host.style.display = 'contents';
    let measure;
    let active = false, disposed = false, afterSave = false, routeKind = '', tabStageKind = 'tab', episodeKey = '', completedEpisode = '';
    let startedAt = 0, roundSeenAt = 0, headerSeenAt = 0, missingHeaderSeenAt = 0, tabsSeenAt = 0, worklistStyleSeenAt = 0;
    let priorFrame = null, progressGap = false, arrivingFrame = null, sawGrid = false;
    let sawNativeLoader = false, fromRouteChange = false;
    let latestHint = null, graceTimer = 0, capTimer = 0, tabTimer = 0, styleTimer = 0, fadeTimer = 0, syncRaf = 0, syncTimer = 0;
    let observer = null, stageNode = null, loadedViewer = null, markedSplashes = new Set();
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

    const warmBundle = (bundle, loadedGlobal) => !disposed && requestWarmBundle({
      bundle, loadedGlobal, requestedBundles, win, root, themes, runtimeMessages, chromeApi,
    });
    const warmFichaBundle = () => warmBundle('ficha-view', 'HhrNativeFichaPresentation');
    const warmWorklistBundle = () => warmBundle('worklist', 'HhrNativeWorklistPresentation');

    const cachedTheme = () => {
      const cached = themes?.cached?.();
      if (cached) return cached;
      try { return win.localStorage?.getItem('hhr-eloisa-original') === '1' ? 'off' : undefined; } catch { return undefined; }
    };
    // React can replace main before the next presentation pass. Name standalone routes on html
    // synchronously, including back/forward and cold entry, without enabling patient features.
    const syncDashboard = (theme = cachedTheme()) => {
      syncDashboardView(root, win, map, theme, DASHBOARD);
      if (theme === 'off') {
        if (active) finish({ remember: false });
        releaseListeners();
      } else if (!disposed) {
        ensureListeners();
      }
    };

    const currentRoute = () => {
      const path = win.location?.pathname || '';
      if (map?.isFicha(path)) return { kind: 'ficha', key: path };
      if (map?.isWorklist(path)) return { kind: 'worklist', key: path };
      return null;
    };

    const isThemeAllowed = (kind, opts) => isThemeAllowedForRoute(root, themes, kind, opts);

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
      const needsWait = Boolean(
        (isFicha && hasPatientHeaderStack(header) && !header.hasAttribute('data-hhr-patient-header')) ||
        (header.matches?.('header.MuiAppBar-root') && hasNativeAccountBtn(header) && !header.hasAttribute('data-hhr-ops-header'))
      );
      return checkCappedReady(needsWait, headerSeenAt, v => { headerSeenAt = v; }, now, STYLE_CAP_MS, scheduleStyleCap);
    };

    const areTabsStyled = realTab => {
      const muiTabs = realTab?.closest?.('.MuiTabs-root');
      return checkCappedReady(
        Boolean(muiTabs && !muiTabs.hasAttribute('data-hhr-ficha-primary')),
        tabsSeenAt, v => { tabsSeenAt = v; }, now, STYLE_CAP_MS, scheduleStyleCap
      );
    };

    const isWorklistLayoutReady = scope => checkCappedReady(
      hasWorklistLayoutShell(scope) && !scope.querySelector('[data-hhr-worklist-layout]'),
      worklistStyleSeenAt, v => { worklistStyleSeenAt = v; }, now, STYLE_CAP_MS, scheduleStyleCap
    );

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
    const finish = ({ remember = true, fade = false, freshRound = false, outcome } = {}) => {
      measure?.(outcome || (remember || fade ? 'complete' : 'interrupted'));
      measure = null;
      clearTimers();
      stopObserver();
      clearSplashes();
      resetChromeCache();
      const finishedKind = routeKind;
      const prevMode = root.getAttribute(ROOT_ATTR);
      const prevTopbar = root.hasAttribute(TOPBAR_ATTR);
      const wasPainted = Boolean(sawNativeLoader || fromRouteChange || finishedKind === 'tab');
      active = false;
      afterSave = false;
      loadedViewer = null;
      routeKind = '';
      sawNativeLoader = false;
      arrivingFrame = null;
      sawGrid = fromRouteChange = false;
      priorFrame = null;
      progressGap = false;
      roundSeenAt = 0;
      headerSeenAt = 0;
      missingHeaderSeenAt = 0;
      tabsSeenAt = 0;
      worklistStyleSeenAt = 0;
      if (remember && episodeKey && finishedKind !== 'tab') completedEpisode = episodeKey;
      if (finishedKind === 'reload' || finishedKind === 'tab') {
        try { doc.dispatchEvent(new CustomEvent('hhr:ficha-stage-settled', { detail: { kind: finishedKind } })); } catch {}
      }
      root.removeAttribute(ROOT_ATTR); root.removeAttribute(TOPBAR_ATTR);
      const stageEl = doc.getElementById(STAGE_ID); stageNode = null;
      const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      if (fade && !disposed && wasPainted && stageEl && prevMode && !reducedMotion) {
        if (fadeTimer) { win.clearTimeout(fadeTimer); fadeTimer = 0; }
        stageEl.dataset.hhrStageMode = prevMode; stageEl.toggleAttribute(TOPBAR_ATTR, prevTopbar);
        // A replacement already has its own stable grid. Keep the same easing and
        // shorten only the exit, never the checks that release the patient cover.
        const duration = freshRound ? 32 : FADE_MS;
        if (freshRound) stageEl.style.animationDuration = duration + 'ms';
        stageEl.setAttribute(FADE_ATTR, '');
        fadeTimer = win.setTimeout(() => { fadeTimer = 0; if (stageEl.hasAttribute(FADE_ATTR)) stageEl.remove(); }, duration);
        return;
      }
      if (fadeTimer) { win.clearTimeout(fadeTimer); fadeTimer = 0; }
      stageEl?.remove();
    };

    const ensureStageMounted = (kind = 'ficha') => {
      if (!doc.body) return;
      clearFade();
      const existing = stageNode?.isConnected ? stageNode : doc.getElementById(STAGE_ID);
      if (existing?.dataset.hhrStageKind === kind) stageNode = existing;
      else {
        existing?.remove();
        stageNode = createStageElement(doc, kind);
        host.replaceChildren(stageNode);
        if (!host.isConnected) doc.body.append(host);
      }
      // Only the cover needs these measurements. Keep them through replacement and fade.
      setStageSize('--hhr-loading-topbar', appliedChrome.topbarSize);
      setStageSize('--hhr-loading-bar', appliedChrome.barSize);
    };

    const syncSplashes = () => {
      markedSplashes = syncSplashMarks(doc, markedSplashes, SPLASH_ATTR);
      return markedSplashes.size > 0;
    };

    const measureBar = (el, cache, min, max, fallback) => readBarMetric(win, el, cache, min, max, fallback);
    const setStageSize = (name, value) => {
      const style = stageNode.style;
      if (style.getPropertyValue(name) === value) return;
      if (value) style.setProperty(name, value);
      else style.removeProperty(name);
    };

    const applyChrome = opts => applyChromeState({
      root, win, appliedChrome, cachedTopBar, cachedTabsBar, rootAttr: ROOT_ATTR, topbarAttr: TOPBAR_ATTR, ...opts,
    });

    const needsCover = (main, saved) => saved ? ['loading', 'gap'].includes(readReload(main, false, loadedViewer)) : tabPending(main, loadedViewer);
    const reloadRoute = () => {
      const route = currentRoute();
      if (route) return isThemeAllowed(route.kind) ? route : null;
      return root.hasAttribute(DASHBOARD) ? { kind: 'dashboard', key: win.location.pathname } : null;
    };
    // Keep only the presence of a grid within this arrival, never its values.
    const trackArrival = main => {
      const next = main?.querySelector('[data-hhr-round="frame"][data-hhr-round-arriving]') ||
        (main?.contains(arrivingFrame) ? arrivingFrame : null);
      sawGrid = (next === arrivingFrame && sawGrid) || hasVitalsGrid(next);
      arrivingFrame = next;
    };
    const desktopRow = main => arrivingFrame?.matches('[data-hhr-round-columns][data-hhr-round-clinical]') &&
      main?.contains(arrivingFrame) && win.matchMedia?.('(min-width:1100px)').matches;
    const settledSummary = (main, checkPanel = false) => desktopRow(main) && summaryRow(main, arrivingFrame, checkPanel);
    const syncReload = (initialState, previousRow) => {
      const route = reloadRoute();
      if (route?.key !== episodeKey) { finish({ remember: false }); return; }
      const worklist = route.kind === 'worklist';
      const ficha = route.kind === 'ficha';
      const main = doc.querySelector('main');
      let state = initialState || readReload(main, worklist, loadedViewer);
      if (state === 'ready' && worklist && !isWorklistLayoutReady(main)) state = 'loading';
      if (state === 'ready' && ficha && desktopRow(main) && replacingVitals(arrivingFrame, sawGrid)) state = 'loading';
      if (state === 'alert') { finish({ remember: false }); return; }
      const header = findTopBar(doc, map);
      const realTab = ficha && findRealTab(doc);
      const tabsBar = realTab && (realTab.closest('.MuiAppBar-root') || main?.querySelector('header.MuiAppBar-root'));
      const splash = syncSplashes();
      const headerLoading = header?.querySelector('.MuiSkeleton-root');
      const topbarReady = !headerLoading && isTopBarReady(header, splash, ficha);
      const tabsReady = realTab && areTabsStyled(realTab);
      if (ficha && state !== 'ready') trackArrival(main);
      if (state === 'ready' && !splash && topbarReady && tabsReady && settledSummary(main)) {
        finish({ remember: false, outcome: 'complete' });
        return;
      }
      const full = ficha ? 'full' : 'worklist';
      const body = ficha ? 'body' : 'worklist-body';
      applyChrome({ mode: topbarReady && (!ficha || tabsReady) ? body : full, header, tabsBar, topbarReady, isFicha: ficha });
      ensureStageMounted(tabStageKind);
      stageNode?.toggleAttribute('data-hhr-reload', true);
      if (!splash && state === 'ready' && (!header || topbarReady) && (!realTab || tabsReady)) {
        if (graceTimer) return;
        const row = ficha && topbarReady && tabsReady && win.matchMedia?.('(min-width:1100px)').matches
          ? summaryRow(main, main.querySelector('[data-hhr-round="frame"]'), true) : null;
        if (previousRow !== undefined) { finish({ remember: false, fade: !sameReadingRow(previousRow, row), outcome: 'complete' }); return; }
        graceTimer = win.setTimeout(() => {
          graceTimer = 0;
          if (active && routeKind === 'reload') syncReload(undefined, row);
        }, GRACE_MS);
      } else if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
    };

    // Called by the shared DOM observer in the mutation microtask, before the first native paint.
    const onMutations = records => {
      if (disposed || active) return;
      // During an explicit tab transition Chrome already holds the old frame. Preserve the fast path.
      if (tabTimer && (root.hasAttribute('data-hhr-ficha-switching') || root.hasAttribute('data-hhr-ficha-settling'))) return;
      if (!mayReload(records)) return;
      const route = reloadRoute();
      if (!route) return;
      const worklist = route.kind === 'worklist';
      const main = doc.querySelector('main');
      const state = readReload(main, worklist, loadedViewer);
      if (state !== 'loading' && state !== 'gap') return;
      clearTimers();
      clearFade();
      const tab = !worklist && findSummaryTab(doc);
      const secondary = route.kind === 'dashboard' || (tab && tab.getAttribute('aria-selected') === 'false');
      tabStageKind = worklist ? 'worklist' : secondary ? 'tab' : 'ficha';
      episodeKey = route.key;
      if (route.kind === 'ficha') measure ||= globalThis.HhrFichaExperience?.start('refresh');
      routeKind = 'reload';
      startedAt = now();
      active = true;
      sawNativeLoader = true;
      attachObserver();
      capTimer = win.setTimeout(() => finish({ remember: false, fade: true, outcome: 'limit' }), MAX_TAB_MS);
      syncReload(state);
    };
    const syncTabBody = (pending = false) => {
      const route = currentRoute();
      const worklist = tabStageKind === 'worklist';
      if (!route || route.kind !== (worklist ? 'worklist' : 'ficha') || route.key !== episodeKey || !isThemeAllowed(route.kind)) {
        finish({ remember: false });
        return;
      }
      if (now() - startedAt >= MAX_TAB_MS) {
        finish({ remember: false, fade: true, outcome: 'limit' });
        return;
      }
      const main = doc.querySelector('main');
      const header = findTopBar(doc, map);
      if (worklist) {
        const scope = main || doc.body;
        if (pending || isWorklistTabPending(scope)) {
          const toolbar = scope?.querySelector('[data-hhr-worklist-filterbar]') || scope?.querySelector('[data-hhr-worklist-rail]') || null;
          applyChrome({ mode: 'worklist-table', header, tabsBar: toolbar, topbarReady: true, isFicha: false });
          ensureStageMounted('worklist');
          return;
        }
        finish({ remember: false, fade: true });
        return;
      }
      const realTab = findRealTab(doc);
      // Same measured row as a same-route reload. A secondary card keeps its own placeholder.
      if (!pending && tabStageKind === 'ficha' && header && !header.querySelector('.MuiSkeleton-root') &&
          realTab && areTabsStyled(realTab) && settledSummary(main, true)) {
        finish({ remember: false, outcome: 'complete' });
        return;
      }
      if (pending || (desktopRow(main) ? tabPending(main, loadedViewer, arrivingFrame, sawGrid) : needsCover(main, afterSave))) {
        const tabsBar = realTab?.closest?.('.MuiAppBar-root') || main?.querySelector('header.MuiAppBar-root') || null;
        if (tabStageKind === 'ficha') trackArrival(main);
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        const fallbackBar = header ? '' : measureBar(tabsBar, cachedTabsBar, 48, 140, 104) + 'px';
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
      const unmountedShell = isWorklistShellUnmounted(scope, header);
      const awaitingMissingHeader = !checkCappedReady(
        Boolean(!header && !hasSplash && !visibleAlert && !realRows && !compactLoading && hasWorklistLayoutShell(scope)),
        missingHeaderSeenAt, v => { missingHeaderSeenAt = v; }, now, STYLE_CAP_MS, scheduleStyleCap
      );

      const headerLoading = Boolean(header?.querySelector('.MuiSkeleton-root'));
      const topbarReady = !headerLoading && isTopBarReady(header, hasSplash, false);
      const awaitingTopBar = Boolean(header && !hasSplash && !topbarReady);
      const layoutReady = visibleAlert || isWorklistLayoutReady(scope);
      const emptyBody = Boolean(
        topbarReady && layoutReady && !linearProgress && !tableSkeletons &&
        !realRows && !compactLoading && !visibleAlert && hasEmptyWorklistBody(scope)
      );
      if (hasSplash || unmountedShell || awaitingMissingHeader || linearProgress || tableSkeletons || compactLoading || emptyBody) {
        sawNativeLoader = true;
      }
      const compactReady = Boolean(topbarReady && layoutReady && !linearProgress && !tableSkeletons && compactLoading);
      const loadingNow = emptyDoc || unmountedShell || hasSplash || awaitingMissingHeader ||
        awaitingTopBar || !layoutReady || linearProgress || tableSkeletons;
      if (loadingNow) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        applyChrome({ mode: topbarReady ? 'worklist-body' : 'worklist', header, topbarReady, isFicha: false });
        ensureStageMounted('worklist');
        return;
      }
      const toolbar = scope?.querySelector('[data-hhr-worklist-filterbar]') || scope?.querySelector('[data-hhr-worklist-rail]') || null;
      if (emptyBody) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        applyChrome({ mode: 'worklist-table', header, tabsBar: toolbar, topbarReady: true, isFicha: false });
        ensureStageMounted('worklist');
        return;
      }

      const compactWorklistRows = Boolean(realRows && scope?.querySelector('table[data-hhr-compact-worklist] tbody tr'));
      const settlingRoute = Boolean(fromRouteChange && !sawNativeLoader && !compactWorklistRows && (now() - startedAt) < GRACE_MS);
      const hasEmptyTable = Boolean(scope?.querySelector('table'));
      const panelReady = Boolean(topbarReady && layoutReady && !hasEmptyTable && scope?.querySelector('[data-hhr-worklist-layout]'));
      if (!settlingRoute && (compactReady || realRows || visibleAlert || panelReady)) { finish({ remember: true, fade: true }); return; }
      if (!settlingRoute && !sawNativeLoader && !fromRouteChange && doc.readyState === 'complete' && !hasEmptyTable) {
        finish({ remember: true, fade: true });
        return;
      }

      const tableOnly = Boolean(topbarReady && layoutReady && toolbar);
      applyChrome({
        mode: tableOnly ? 'worklist-table' : topbarReady ? 'worklist-body' : 'worklist',
        header, tabsBar: tableOnly ? toolbar : null, topbarReady, isFicha: false,
      });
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
        finish({ remember: true, fade: true, outcome: 'limit' });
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
      const replacesProgress = progressGap && frame;
      progressGap = fromRouteChange && !frame && linearProgress;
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
      if (roundArriving) arrivingFrame = frame;
      else if (frame !== arrivingFrame) arrivingFrame = null;

      const topbarReady = isTopBarReady(header, hasSplash, true);
      const tabsReady = Boolean(realTab && !tabSkeletons && areTabsStyled(realTab));
      const chromeReady = Boolean(topbarReady && tabsReady);
      const awaitingChromeStyle = Boolean(
        header && !hasSplash && (!topbarReady || (realTab && !tabSkeletons && !tabsReady))
      );
      const pendingFrame = fromRouteChange && summarySelected && frame !== priorFrame &&
        frame?.getAttribute('aria-busy') === 'true' && !hasVisibleAlert(main);
      if (pendingFrame) sawNativeLoader = true;
      // A first load can also have a fully packed row. Never use this shortcut for a
      // retained SPA frame, a second frame still on screen, or a pending patient change.
      const wide = win.matchMedia?.('(min-width:1100px)');
      const packed = (!fromRouteChange || cardSkeletons) && !roundArriving && chromeReady &&
        summarySelected && (!fromRouteChange || (frame !== priorFrame && !priorFrame?.isConnected)) &&
        wide && readingRow(frame, main, false, !wide.matches);
      const secondaryPending = !summarySelected && Boolean(realTab) && tabPending(main, loadedViewer);
      const loadingNow = pendingFrame || emptyDoc || hasSplash || awaitingFichaShell || awaitingChromeStyle ||
        tabSkeletons || linearProgress || emptySummaryBody || (cardSkeletons && !packed) || roundArriving || secondaryPending;

      if (loadingNow) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        applyChrome({ mode: chromeReady ? 'body' : 'full', header, tabsBar, topbarReady, isFicha: true });
        ensureStageMounted('ficha');
        return;
      }

      // Settled round or already-rendered page (e.g. smoke fixture): lift immediately.
      // A replacement, fully arranged round needs no grace period. Reused nodes still wait.
      const busy = fromRouteChange && main?.querySelector('[aria-busy="true"]');
      if (busy) sawNativeLoader = true;
      const newRound = fromRouteChange && chromeReady && summarySelected && frame && frame !== priorFrame &&
        frame.hasAttribute('data-hhr-round-columns') && !busy &&
        frame.querySelector('[data-hhr-round="note"] [data-hhr-ficha-summary-card]') &&
        (frame.querySelector('[data-hhr-reading="vital-grid"]') || vitalSurface(frame));
      if (packed || newRound || (!sawNativeLoader && !fromRouteChange) || (arrivingFrame && !busy)) {
        // A progress-only gap can end in one complete swap. If even one partial
        // frame intervened, keep the regular exit animation.
        const directSwap = newRound && priorFrame && !priorFrame.isConnected &&
          (!sawNativeLoader || (replacesProgress && !cardSkeletons &&
            win.matchMedia?.('(min-width:1100px)').matches &&
            main.querySelectorAll('[data-hhr-round="frame"]').length === 1 &&
            !frame.closest('[hidden],[aria-hidden="true"]') && readingRow(frame, main)));
        finish({ remember: true, fade: !directSwap, freshRound: Boolean(packed || newRound) });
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
      if (!doc.hidden && typeof win.requestAnimationFrame === 'function') syncRaf = win.requestAnimationFrame(() => { syncRaf = 0; sync(); });
      else syncTimer = win.setTimeout(() => { syncTimer = 0; sync(); }, 16);
    };

    const attachObserver = () => {
      if (typeof win.MutationObserver !== 'function') return;
      observer = new win.MutationObserver(records => {
        if (disposed || !active) return;
        const bodyOnly = routeKind === 'tab' || routeKind === 'reload';
        if (doc.body && !stageNode?.isConnected) {
          ensureStageMounted(bodyOnly ? tabStageKind : routeKind);
          if (routeKind === 'reload') stageNode?.toggleAttribute('data-hhr-reload', true);
        }
        for (const rec of records) {
          if (rec.type !== 'attributes') continue;
          // The layout has measured this row across frames. Recheck the complete
          // summary now so the cover can leave in the same paint as the row.
          if (rec.attributeName === 'data-hhr-ficha-theme' ||
              (routeKind === 'worklist' && (rec.attributeName === 'data-hhr-worklist-layout' ||
                rec.attributeName === 'data-hhr-worklist-page' || rec.attributeName === 'data-hhr-ops-header')) ||
              ((bodyOnly || routeKind === 'ficha') && rec.target === arrivingFrame && rec.target.isConnected &&
               rec.attributeName === 'data-hhr-round-arriving' && !rec.target.hasAttribute(rec.attributeName))) {
            sync();
            return;
          }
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
          'data-hhr-ficha-theme', 'data-hhr-round', 'data-hhr-round-arriving', 'data-hhr-round-columns', 'aria-selected', 'aria-busy', 'hidden',
          'aria-hidden', 'data-hhr-reading', 'data-hhr-patient-header', 'data-hhr-ops-header', 'data-hhr-ficha-primary',
          'data-hhr-worklist-layout', 'data-hhr-worklist-page', 'data-hhr-compact-worklist',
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
      if (route.kind === 'ficha') measure = globalThis.HhrFichaExperience?.start(routeChange && episodeKey ? 'switch' : 'open');
      routeKind = route.kind;
      episodeKey = route.key;
      startedAt = now();
      fromRouteChange = Boolean(routeChange);
      if (routeChange && route.kind === 'ficha') priorFrame = doc.querySelector('main [data-hhr-round="frame"]');
      active = true;
      const initialMode = route.kind === 'worklist' ? 'worklist' : 'full';
      // On SPA route switches sync() measures mounted bars in the same task.
      // Painting a provisional full shell first would cover the live topbar for a frame.
      if (!routeChange) {
        root.setAttribute(ROOT_ATTR, initialMode);
        appliedChrome.mode = initialMode;
        ensureStageMounted(route.kind);
      }
      attachObserver();
      capTimer = win.setTimeout(() => {
        if (!disposed && active) finish({ remember: true, fade: true, outcome: 'limit' });
      }, MAX_TOTAL_MS);
      sync();
      return active;
    };
    const startTabBody = (key, isSummary, saved, worklist = false) => {
      if (disposed || active) return false;
      const route = currentRoute();
      const kind = worklist ? 'worklist' : 'ficha';
      if (!route || route.kind !== kind || route.key !== key || !isThemeAllowed(kind)) return false;
      const main = doc.querySelector('main');
      if (worklist ? !isWorklistTabPending(main || doc.body) : !needsCover(main, saved)) return false;
      afterSave = !worklist && saved;
      routeKind = 'tab';
      tabStageKind = worklist ? 'worklist' : isSummary ? 'ficha' : 'tab';
      episodeKey = key;
      startedAt = now();
      active = true;
      attachObserver();
      capTimer = win.setTimeout(() => {
        if (!disposed && active) finish({ remember: false, fade: true, outcome: 'limit' });
      }, MAX_TAB_MS);
      syncTabBody(true);
      return active;
    };
    const onRouteChange = () => {
      syncDashboard();
      if (tabTimer) {
        win.clearTimeout(tabTimer); tabTimer = 0; loadedViewer = null;
        measure?.('interrupted'); measure = null;
      }
      root.removeAttribute(TAB_PENDING_ATTR);
      const route = currentRoute();
      if (!route) {
        clearFade();
        episodeKey = '';
        completedEpisode = '';
        latestHint = null;
        if (active) finish({ remember: false });
        host.remove();
        return;
      }
      if (route.kind !== 'ficha' || latestHint?.encId !== map.episodeOf(route.key)) latestHint = null;
      if (route.key !== episodeKey) {
        completedEpisode = '';
        start({ force: true, routeChange: true });
      }
    };

    let hoverWarmTimer = 0, hoverWarmNode = null;
    const cancelHoverWarm = () => {
      if (hoverWarmTimer) { win.clearTimeout(hoverWarmTimer); hoverWarmTimer = 0; }
      hoverWarmNode = null;
    };
    const scheduleLinkWarm = (event, delayMs) => {
      if (disposed || doc.hidden) return;
      if (event?.type === 'pointerover' && event.pointerType === 'touch') return;
      const hit = linkWarmTarget(event?.target, map);
      if (!hit) { if (event?.type === 'pointerover') cancelHoverWarm(); return; }
      const [bundle, loadedGlobal, link] = hit;
      if (requestedBundles.has(bundle) || win[loadedGlobal]) { cancelHoverWarm(); return; }
      if (hoverWarmNode === link) return;
      cancelHoverWarm();
      hoverWarmNode = link;
      hoverWarmTimer = win.setTimeout(() => {
        hoverWarmTimer = 0;
        if (!disposed && hoverWarmNode === link && link.isConnected) warmBundle(bundle, loadedGlobal);
        hoverWarmNode = null;
      }, delayMs);
    };
    const onPointerOver = event => scheduleLinkWarm(event, 80);
    const onPointerOut = event => {
      if (hoverWarmNode && !hoverWarmNode.contains(event?.relatedTarget)) cancelHoverWarm();
    };
    const onFocusIn = event => scheduleLinkWarm(event, 120);
    const onPointerDown = event => {
      if (disposed) return;
      cancelHoverWarm();
      const target = pointerWarmTarget(event, map, win.location?.pathname);
      if (target) warmBundle(target[0], target[1]);
    };
    const queueBody = (key, isSummary, saved = false, worklist = false) => {
      if (tabTimer) win.clearTimeout(tabTimer);
      clearFade();
      loadedViewer = null;
      measure?.('interrupted');
      measure = worklist ? null : globalThis.HhrFichaExperience?.start(saved ? 'refresh' : isSummary ? 'summary' : 'tab');
      root.setAttribute(TAB_PENDING_ATTR, '');
      tabTimer = win.setTimeout(() => {
        tabTimer = 0;
        root.removeAttribute(TAB_PENDING_ATTR);
        startTabBody(key, isSummary, saved, worklist);
        if (!active) { measure?.(); measure = null; loadedViewer = null; }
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
      if (!tab || tab.getAttribute('aria-selected') === 'true' || tab.disabled || tab.getAttribute('aria-disabled') === 'true') return;
      const route = currentRoute();
      if (!route || !isThemeAllowed(route.kind)) return;
      if (route.kind === 'worklist') {
        if (!isWorklistTabNode(tab)) return;
        if (active) finish({ remember: false });
        queueBody(route.key, false, false, true);
        return;
      }
      if (route.kind !== 'ficha' || !isKnownChartTab(tab)) return;
      if (active) finish({ remember: false });
      queueBody(route.key, isSummaryTabNode(tab, tab.id));
    };

    const onWindowMessage = event => {
      if (disposed || event.source !== win || event.origin !== win.location?.origin) return;
      const hint = parsePatientHeaderHint(event.data, map, win.location.pathname);
      if (hint) latestHint = hint;
    };

    const onPageHide = () => { latestHint = null; finish({ remember: false }); episodeKey = completedEpisode = ''; };
    const onPageShow = event => { if (event.persisted) onRouteChange(); };
    const onReady = () => { if (active) sync(); };
    const onViewerLoad = ({ target }) => {
      if ((!tabTimer && !active) || target?.localName !== 'iframe') return;
      if (!target.matches(globalThis.HhrEloisaMap.select.antecedentsViewer)) return;
      loadedViewer = target;
      if (active) scheduleSync();
    };
    const docListeners = [
      ['load', onViewerLoad, { capture: true }], ['DOMContentLoaded', onReady],
      ['pointerover', onPointerOver, { capture: true, passive: true }],
      ['pointerout', onPointerOut, { capture: true, passive: true }],
      ['focusin', onFocusIn, { capture: true, passive: true }],
      ['pointerdown', onPointerDown, { capture: true, passive: true }], ['click', onTabClick, { capture: true, passive: true }],
    ];
    const winListeners = [
      ['pagehide', onPageHide], ['pageshow', onPageShow], ['message', onWindowMessage],
      ['hhr:fichamedico-locationchange', onRouteChange], ['popstate', onRouteChange], ['hashchange', onRouteChange],
      ['resize', () => { invalidateBarMetrics(); scheduleSync(); }, { passive: true }],
    ];
    let listenersBound = false;
    const ensureListeners = () => {
      if (listenersBound || disposed) return;
      listenersBound = true;
      for (const [ev, fn, opts] of docListeners) doc.addEventListener(ev, fn, opts);
      for (const [ev, fn, opts] of winListeners) win.addEventListener(ev, fn, opts);
    };
    const releaseListeners = () => {
      if (!listenersBound) return;
      listenersBound = false;
      cancelHoverWarm();
      for (const [ev, fn, opts] of docListeners) doc.removeEventListener(ev, fn, Boolean(opts?.capture));
      for (const [ev, fn] of winListeners) win.removeEventListener(ev, fn);
    };
    const dispose = () => {
      disposed = true; releaseListeners(); root.removeAttribute(DASHBOARD); latestHint = null; finish({ remember: false }); host.remove();
    };
    syncDashboard();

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
