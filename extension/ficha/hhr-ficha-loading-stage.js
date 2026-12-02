// One continuous loading state for a ficha in Compacto (owner, 02-12-2026; DEC-061).
// Eliminates Eloísa's pulsing logo splash, tab skeletons, indeterminate progress bar, and
// intermediate skeleton jumps by holding one quiet Resumen silhouette until the page settles.
(() => {
  'use strict';
  if (globalThis.HhrFichaLoadingStage) return;

  const ROOT_ATTR = 'data-hhr-ficha-loading';
  const SPLASH_ATTR = 'data-hhr-ficha-splash';
  const STAGE_ID = 'hhr-ficha-loading-stage';
  const MAX_TOTAL_MS = 3500;
  const MAX_ROUND_MS = 2500;
  const GRACE_MS = 140;
  const SPLASH_SELECTOR = 'img[src*="logo-simple"], img[alt*="Espere un momento"]';
  const CARD_SKELETON = '.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child';
  const REAL_TAB = '[role="tab"][id^="encounter-event-tab-"]';
  const SUMMARY_CONTENT = '.MuiCard-root, section[id], table, [role="alert"], .MuiAlert-root';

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

  function hasVisibleProgress(main) {
    if (!main) return false;
    return [...main.querySelectorAll('.MuiLinearProgress-root')].some(
      el => !el.closest('dialog,[role="dialog"]')
    );
  }

  function hasNonScriptBodyContent(doc) {
    if (!doc.body) return false;
    for (const el of doc.body.children) {
      if (el.id === STAGE_ID || el.hidden || el.matches?.('script,style,template,link')) continue;
      if (el.matches?.('main,header') ||
          el.querySelector?.('main,header,h1,h2,h3,table,button,input,form,[role="tab"]')) {
        return true;
      }
      const clone = el.cloneNode(true);
      clone.querySelectorAll?.('script,style,template').forEach(node => node.remove());
      if (clone.textContent.trim()) return true;
    }
    return false;
  }

  function createStageElement(doc) {
    const stage = doc.createElement('div');
    stage.id = STAGE_ID;
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML =
      '<div class="hhr-loading-grid">' +
        '<div class="hhr-loading-card hhr-loading-note"></div>' +
        '<div class="hhr-loading-side">' +
          '<div class="hhr-loading-card hhr-loading-handoff"></div>' +
          '<div class="hhr-loading-card hhr-loading-alerts"></div>' +
        '</div>' +
        '<div class="hhr-loading-card hhr-loading-care"></div>' +
        '<div class="hhr-loading-card hhr-loading-orders"></div>' +
      '</div>';
    return stage;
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
    let active = false;
    let disposed = false;
    let episodeKey = '';
    let completedEpisode = '';
    let startedAt = 0;
    let roundSeenAt = 0;
    let sawNativeLoader = false;
    let sawRoundArriving = false;
    let fromRouteChange = false;
    let fichaBundleRequested = false;
    let latestHint = null;
    let graceTimer = 0;
    let capTimer = 0;
    let observer = null;
    let markedSplashes = new Set();

    const warmFichaBundle = () => {
      if (disposed || fichaBundleRequested || win.HhrNativeFichaPresentation) return false;
      if (themes?.cached?.() === 'off') return false;
      const loadType = runtimeMessages?.LOAD_CENTER_BUNDLE;
      const send = chromeApi?.runtime?.sendMessage;
      if (!loadType || typeof send !== 'function') return false;
      fichaBundleRequested = true;
      try {
        Promise.resolve(send.call(chromeApi.runtime, { type: loadType, bundle: 'ficha-view' }))
          .then(result => { if (result && result.ok === false) fichaBundleRequested = false; })
          .catch(() => { fichaBundleRequested = false; });
        return true;
      } catch {
        fichaBundleRequested = false;
        return false;
      }
    };

    const currentEpisodeKey = () => {
      const path = win.location?.pathname || '';
      return map?.isFicha(path) ? path : '';
    };

    const isCompactActive = ({ allowCached = false } = {}) => {
      if (!currentEpisodeKey()) return false;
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
    };

    const clearSplashes = () => {
      for (const el of markedSplashes) el.removeAttribute(SPLASH_ATTR);
      markedSplashes.clear();
    };

    const stopObserver = () => {
      if (observer) { observer.disconnect(); observer = null; }
    };

    const finish = ({ remember = true } = {}) => {
      clearTimers();
      stopObserver();
      clearSplashes();
      active = false;
      sawNativeLoader = false;
      sawRoundArriving = false;
      fromRouteChange = false;
      roundSeenAt = 0;
      if (remember && episodeKey) completedEpisode = episodeKey;
      root.removeAttribute(ROOT_ATTR);
      root.style.removeProperty('--hhr-loading-bar');
      doc.getElementById(STAGE_ID)?.remove();
    };

    const ensureStageMounted = () => {
      if (!doc.body) return;
      if (!doc.getElementById(STAGE_ID)) doc.body.append(createStageElement(doc));
    };

    const syncSplashes = () => {
      const next = new Set();
      if (doc.body) {
        for (const img of doc.querySelectorAll(SPLASH_SELECTOR)) {
          const box = findSplashContainer(img, doc.body);
          if (box) {
            box.setAttribute(SPLASH_ATTR, '');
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

    const readBarBottom = (header, tabsBar) => {
      const target = tabsBar || header;
      const rect = target?.getBoundingClientRect?.();
      const bottom = rect ? Math.round(rect.bottom) : 0;
      return bottom >= 72 && bottom <= 140 ? bottom : 96;
    };

    const sync = () => {
      if (disposed || !active) return;
      if (!isCompactActive() || currentEpisodeKey() !== episodeKey) {
        finish({ remember: false });
        return;
      }

      const elapsed = now() - startedAt;
      if (elapsed >= MAX_TOTAL_MS || (roundSeenAt && now() - roundSeenAt >= MAX_ROUND_MS)) {
        finish({ remember: true });
        return;
      }

      const hasSplash = syncSplashes();
      const main = doc.querySelector('main');
      const header = doc.getElementById('menu-app-bar-element');
      const realTab = doc.querySelector(REAL_TAB);
      const tabsBar = realTab?.closest?.('.MuiAppBar-root') ||
        main?.querySelector('header.MuiAppBar-root') || null;
      const tabSkeletons = Boolean(main?.querySelector('header.MuiAppBar-root .MuiSkeleton-root'));
      const linearProgress = hasVisibleProgress(main);
      const frame = main?.querySelector('[data-hhr-round="frame"]') || null;
      const roundArriving = Boolean(frame?.hasAttribute('data-hhr-round-arriving'));
      const cardSkeletons = Boolean(main?.querySelector(CARD_SKELETON));
      const summaryTab = doc.getElementById('encounter-event-tab-summary');
      const summarySelected = summaryTab?.getAttribute('aria-selected') === 'true';
      const emptySummaryBody = Boolean(
        summarySelected && main && !main.querySelector(SUMMARY_CONTENT)
      );
      const emptyDoc = doc.readyState === 'loading' || (!main && !hasNonScriptBodyContent(doc));

      if (frame && !roundSeenAt) roundSeenAt = now();
      if (hasSplash || tabSkeletons || linearProgress || emptySummaryBody ||
          cardSkeletons || roundArriving) {
        sawNativeLoader = true;
      }
      if (roundArriving) sawRoundArriving = true;

      const loadingNow = emptyDoc || hasSplash || tabSkeletons || linearProgress ||
        emptySummaryBody || cardSkeletons || roundArriving;

      if (loadingNow) {
        if (graceTimer) { win.clearTimeout(graceTimer); graceTimer = 0; }
        const chromeReady = Boolean(header && realTab && !hasSplash && !tabSkeletons);
        const mode = chromeReady ? 'body' : 'full';
        if (root.getAttribute(ROOT_ATTR) !== mode) root.setAttribute(ROOT_ATTR, mode);
        if (chromeReady) {
          root.style.setProperty('--hhr-loading-bar', readBarBottom(header, tabsBar) + 'px');
        } else {
          root.style.removeProperty('--hhr-loading-bar');
        }
        ensureStageMounted();
        return;
      }

      // Settled round or already-rendered page (e.g. smoke fixture): lift immediately.
      if ((!sawNativeLoader && !fromRouteChange) ||
          (sawRoundArriving && !roundArriving && !cardSkeletons)) {
        finish({ remember: true });
        return;
      }

      // Bridge brief unmount→mount transitions (SPA route change or splash → tabs → summary).
      if (!graceTimer) {
        graceTimer = win.setTimeout(() => {
          graceTimer = 0;
          if (!disposed && active) finish({ remember: true });
        }, GRACE_MS);
      }
    };

    const start = ({ force = false, routeChange = false } = {}) => {
      if (disposed) return false;
      const key = currentEpisodeKey();
      if (key) warmFichaBundle();
      if (!key || !isCompactActive({ allowCached: routeChange })) {
        if (active) finish({ remember: false });
        return false;
      }
      if (!force && (key === completedEpisode || (active && key === episodeKey))) {
        if (active) sync();
        return active;
      }
      finish({ remember: false });
      episodeKey = key;
      startedAt = now();
      fromRouteChange = Boolean(routeChange);
      active = true;
      root.setAttribute(ROOT_ATTR, 'full');
      ensureStageMounted();

      if (typeof win.MutationObserver === 'function') {
        observer = new win.MutationObserver(() => sync());
        observer.observe(root, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-hhr-ficha-theme', 'data-hhr-round-arriving', 'aria-selected'],
        });
      }
      capTimer = win.setTimeout(() => {
        if (!disposed && active) finish({ remember: true });
      }, MAX_TOTAL_MS);
      sync();
      return active;
    };

    const onRouteChange = () => {
      const key = currentEpisodeKey();
      if (!key) {
        completedEpisode = '';
        latestHint = null;
        if (active) finish({ remember: false });
        return;
      }
      if (key !== episodeKey) {
        completedEpisode = '';
        start({ force: true, routeChange: true });
      }
    };

    const onPointerDown = event => {
      if (disposed || event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      if (map?.chartDestination?.(link.getAttribute('href') || '')) warmFichaBundle();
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
    doc.addEventListener('DOMContentLoaded', onReady);
    doc.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    win.addEventListener('message', onWindowMessage);
    win.addEventListener('hhr:fichamedico-locationchange', onRouteChange);
    win.addEventListener('popstate', onRouteChange);
    win.addEventListener('hashchange', onRouteChange);

    const dispose = () => {
      disposed = true;
      latestHint = null;
      finish({ remember: false });
      doc.removeEventListener('DOMContentLoaded', onReady);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      win.removeEventListener('message', onWindowMessage);
      win.removeEventListener('hhr:fichamedico-locationchange', onRouteChange);
      win.removeEventListener('popstate', onRouteChange);
      win.removeEventListener('hashchange', onRouteChange);
    };

    return Object.freeze({
      start,
      sync,
      warmFichaBundle,
      latestHeaderHint: () => latestHint,
      dispose,
      isActive: () => active,
    });
  }

  const live = globalThis.document && globalThis.HhrEloisaMap ? create() : null;
  if (live) live.start();

  globalThis.HhrFichaLoadingStage = Object.freeze({
    create,
    live,
    STAGE_ID,
    ROOT_ATTR,
    SPLASH_ATTR,
    MAX_TOTAL_MS,
    MAX_ROUND_MS,
    GRACE_MS,
  });
})();
