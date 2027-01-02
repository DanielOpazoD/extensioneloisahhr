// A Chrome profile stores just the preset ID. CSS and the existing reader own the layout.
(() => {
  'use strict';
  const key = 'hhr-ficha-theme-v1';
  const choices = new Map([
    ['off', 'Desactivado · Eloísa original'],
    ['compact', 'Modo 1 · Compacto'],
    ['balanced', 'Modo 2 · Equilibrado'],
    ['reading', 'Modo 3 · Lectura'],
  ]);
  const normalize = value => choices.has(value) ? value : 'off';
  // «Eloísa original» from the ON/OFF switch in the main bar (centro/hhr-operations-bar-runtime.js): the view it leaves is kept here to
  // come back to. The page's own localStorage says it too, for the script that runs in the page before Eloísa
  // (listas/hhr-continuous-worklist-main.js), which cannot read the extension's storage.
  const beforeKey = 'hhr-ficha-theme-before-original-v1';
  const ORIGINAL_FLAG = 'hhr-eloisa-original';
  const THEME_CACHE = 'hhr-ficha-theme-cache-v1';
  const CLEAR_ON_OFF = [
    'data-hhr-ficha-theme', 'data-hhr-handoff-enabled', 'data-hhr-plan-hours', 'data-hhr-text-comfortable',
    'data-hhr-dashboard-view', 'data-hhr-worklist-page', 'data-hhr-care-owns-view',
    'data-hhr-ficha-loading', 'data-hhr-ficha-settling', 'data-hhr-ficha-revealing', 'data-hhr-ficha-switching',
    'data-hhr-mod-worklists', 'data-hhr-mod-chart', 'data-hhr-mod-evolution', 'data-hhr-mod-treatment',
    'data-hhr-mod-exams', 'data-hhr-mod-documents', 'data-hhr-mod-nursing',
  ];
  const clearActiveMarks = root => {
    if (!root) return;
    for (const attr of CLEAR_ON_OFF) root.removeAttribute(attr);
  };
  const notifyMainMode = off => {
    try {
      const origin = globalThis.location?.origin;
      if (origin && origin !== 'null' && typeof globalThis.window?.postMessage === 'function') {
        globalThis.window.postMessage({ type: 'HHR_ORIGINAL_MODE_CHANGED', off: Boolean(off) }, origin);
      }
    } catch (_error) { /* Ignore restricted frame contexts. */ }
  };
  const mirror = theme => {
    try {
      if (theme === 'off') {
        globalThis.localStorage?.setItem(ORIGINAL_FLAG, '1');
        globalThis.localStorage?.removeItem(THEME_CACHE);
      } else {
        globalThis.localStorage?.removeItem(ORIGINAL_FLAG);
        globalThis.localStorage?.setItem(THEME_CACHE, theme);
      }
    } catch (_error) { /* A page without storage keeps the lists as they load. */ }
    notifyMainMode(theme === 'off');
  };
  const readCachedTheme = () => {
    try {
      if (globalThis.localStorage?.getItem(ORIGINAL_FLAG) === '1') return 'off';
      const cached = globalThis.localStorage?.getItem(THEME_CACHE);
      return cached && choices.has(cached) ? cached : 'off';
    } catch (_error) { return 'off'; }
  };

  // A slow storage read must never undo a newer choice in the page cache or on the next navigation.
  // Share one storage.local.get, one onChanged listener and one mirror/postMessage across all observers (DEC-220).
  let revision = 0;
  let sharedInitial = null;
  let sharedTheme = null;
  let lastMirrored = null;
  const sharedListeners = new Set();
  let sharedStorageAttached = false;
  const mirrorOnce = theme => {
    if (lastMirrored === theme) return;
    lastMirrored = theme;
    mirror(theme);
  };
  const hadRuntime = Boolean(globalThis.chrome?.runtime?.id);
  const detachSharedStorage = () => {
    if (!sharedStorageAttached) return;
    try { chrome.storage?.onChanged?.removeListener?.(onSharedStorageChanged); } catch {}
    sharedStorageAttached = false;
  };
  const onSharedStorageChanged = (changes, area) => {
    if (hadRuntime && !globalThis.chrome?.runtime?.id) {
      sharedListeners.clear();
      detachSharedStorage();
      return;
    }
    if (area !== 'local' || !Object.hasOwn(changes, key)) return;
    revision++;
    const theme = normalize(changes[key].newValue);
    sharedTheme = theme;
    mirrorOnce(theme);
    for (const fn of [...sharedListeners]) fn(theme);
  };
  const readSharedInitial = () => {
    if (sharedTheme !== null) return Promise.resolve({ ok: true, theme: sharedTheme, initial: revision });
    if (!sharedInitial) {
      const initial = revision;
      sharedInitial = Promise.resolve(chrome.storage.local.get(key))
        .then(stored => {
          const theme = normalize(stored?.[key]);
          if (initial === revision) {
            sharedTheme = theme;
            mirrorOnce(theme);
          }
          return { ok: true, theme, initial };
        })
        .catch(() => ({ ok: false, theme: readCachedTheme(), initial }))
        .finally(() => { sharedInitial = null; });
    }
    return sharedInitial;
  };
  async function readInitial(listener, active) {
    const startRev = revision;
    const res = await readSharedInitial();
    if (!active()) return;
    if (res.ok && startRev === revision) listener(sharedTheme ?? res.theme);
    else if (!res.ok && startRev === revision) listener(res.theme);
  }

  function observe(listener) {
    let active = true;
    const entry = theme => { if (active) listener(theme); };
    const storage = chrome.storage;
    if (!sharedStorageAttached && storage?.onChanged?.addListener) {
      storage.onChanged.addListener(onSharedStorageChanged);
      sharedStorageAttached = true;
    }
    sharedListeners.add(entry);
    void readInitial(listener, () => active);
    return () => {
      if (!active) return;
      active = false;
      sharedListeners.delete(entry);
      if (sharedListeners.size === 0 && sharedStorageAttached) {
        storage?.onChanged?.removeListener?.(onSharedStorageChanged);
        sharedStorageAttached = false;
        sharedTheme = null;
        sharedInitial = null;
        lastMirrored = null;
      }
    };
  }
  // A reload opens in the saved view: this file also runs before Eloísa draws anything, and names the
  // view on the page so that its first card is already drawn in it. The route is the one of a ficha;
  // the presentation, which starts later, keeps or removes the name from then on.
  // Read when the route is asked, from the map of Eloísa. A copy of this file can run where the map is not loaded
  // (seen in smoke-rayen-extension-runtime, the cause still to find): then the view is not named early, and the
  // presentation names it when it starts, as it always did.
  const policyApi = globalThis.HhrEloisaFeaturePolicy || null;
  const pageModOn = mod => (!policyApi ? true : policyApi.isModuleEnabledInPage(mod));
  const ficha = { test: path => Boolean(globalThis.HhrEloisaMap?.isFicha(path)) };
  const page = globalThis.document;
  const currentPath = globalThis.location?.pathname || '';
  if (page?.readyState === 'loading' && ficha.test(currentPath)) {
    const root = page.documentElement;
    const early = readCachedTheme();
    if (early !== 'off' && pageModOn('chart') && !root.hasAttribute('data-hhr-ficha-theme')) {
      root.setAttribute('data-hhr-ficha-theme', early);
    }
    void readInitial(theme => {
      if (theme === 'off' || !pageModOn('chart')) { clearActiveMarks(root); return; }
      if (!ficha.test(location.pathname)) return;
      if (root.getAttribute('data-hhr-ficha-theme') !== theme) root.setAttribute('data-hhr-ficha-theme', theme);
    }, () => true);
  } else if (page?.readyState === 'loading') {
    const root = page.documentElement;
    if (globalThis.HhrEloisaMap?.isWorklist?.(currentPath) &&
        currentPath.replace(/\/$/, '').endsWith('-nurse') && readCachedTheme() !== 'off' &&
        pageModOn('worklists') && pageModOn('nursing')) {
      try {
        if (globalThis.localStorage?.getItem('hhr-nursing-handoff-enabled-v1') === '1') {
          root.setAttribute('data-hhr-handoff-enabled', '');
        }
      } catch { /* Ignore restricted storage contexts. */ }
    }
    void readInitial(theme => { if (theme === 'off') clearActiveMarks(root); }, () => true);
  }
  const save = async value => {
    const next = normalize(value);
    await chrome.storage.local.set({ [key]: next });
    mirror(next);
  };
  /** On: Eloísa as Rayen draws it, remembering the view it leaves. Off: back to that view (Compacto if none). */
  async function setOriginal(on) {
    const stored = await chrome.storage.local.get([key, beforeKey]);
    const current = normalize(stored[key]);
    if (on) {
      if (current !== 'off') await chrome.storage.local.set({ [beforeKey]: current });
      return save('off');
    }
    const before = normalize(stored[beforeKey]);
    return save(before === 'off' ? 'compact' : before);
  }
  globalThis.HhrFichaThemes = Object.freeze({ choices: () => [...choices], observe, save, setOriginal, cached: readCachedTheme, clearActiveMarks });

  if (policyApi) {
    globalThis.__hhrFichaPolicyDispose?.();
    const version = (() => { try { return chrome.runtime?.getManifest?.().version || ''; } catch { return ''; } })();
    const cachedPage = policyApi.readPageCache();
    let policyState = policyApi.DEFAULT_POLICY;
    let adminPilotState = Boolean(cachedPage?.pilot);
    let roleState = policyApi.normalizeRole(cachedPage?.role);
    let themeState = readCachedTheme();
    let effectiveState = policyApi.resolveEffectiveModules({
      policy: policyState, role: roleState, adminPilot: adminPilotState, isOff: themeState === 'off', installedVersion: version,
    });
    const listeners = new Set();
    const syncRootAttrs = eff => {
      const root = globalThis.document?.documentElement;
      if (!root) return;
      for (const mod of policyApi.MODULE_KEYS) {
        const attr = 'data-hhr-mod-' + mod;
        if (!eff.isOff && eff.enforced && eff.modules[mod] === false) root.setAttribute(attr, 'off');
        else root.removeAttribute(attr);
      }
      if (!eff.isOff && eff.enforced && eff.modules.chart === false) root.removeAttribute('data-hhr-ficha-theme');
    };
    const recomputePolicy = (emit = true) => {
      const next = policyApi.resolveEffectiveModules({
        policy: policyState, role: roleState, adminPilot: adminPilotState, isOff: themeState === 'off', installedVersion: version,
      });
      const prevSig = JSON.stringify(effectiveState);
      effectiveState = next;
      policyApi.writePageCache(next);
      syncRootAttrs(next);
      if (emit && JSON.stringify(next) !== prevSig) {
        for (const fn of listeners) { try { fn(next); } catch { /* Isolate listener errors. */ } }
      }
    };
    const applyStoredEntry = entry => {
      if (entry && typeof entry === 'object') {
        policyState = policyApi.normalizePolicy(entry.policy);
        adminPilotState = entry.adminPilot === true;
      } else {
        policyState = policyApi.DEFAULT_POLICY;
        adminPilotState = false;
      }
      recomputePolicy(true);
    };
    let policyDisposed = false;
    const onPolicyStorageChanged = (changes, area) => {
      if (policyDisposed || (hadRuntime && !globalThis.chrome?.runtime?.id)) { disposePolicy(); return; }
      if (area !== 'local') return;
      if (Object.hasOwn(changes, key)) { themeState = normalize(changes[key].newValue); recomputePolicy(true); }
      if (Object.hasOwn(changes, policyApi.STORAGE_KEY)) applyStoredEntry(changes[policyApi.STORAGE_KEY].newValue);
    };
    const onPolicyRoleMessage = event => {
      if (policyDisposed || (hadRuntime && !globalThis.chrome?.runtime?.id)) { disposePolicy(); return; }
      if (event.source !== globalThis.window || event.origin !== globalThis.window.location?.origin) return;
      if (event.data?.type !== policyApi.ROLE_EVENT) return;
      const nextRole = policyApi.normalizeRole(event.data.role);
      if (nextRole !== roleState) {
        roleState = nextRole;
        recomputePolicy(true);
      }
      const roleType = globalThis.HhrRayenMessageContract?.types?.EXTENSION_ROLE_REPORT;
      if (roleType && globalThis.chrome?.runtime?.id) {
        try { Promise.resolve(chrome.runtime.sendMessage({ type: roleType, role: nextRole })).catch(() => {}); } catch {}
      }
    };
    function disposePolicy() {
      if (policyDisposed) return;
      policyDisposed = true;
      try { chrome.storage?.onChanged?.removeListener?.(onPolicyStorageChanged); } catch {}
      try { globalThis.window?.removeEventListener?.('message', onPolicyRoleMessage); } catch {}
      listeners.clear();
      adminListeners.clear();
    }
    globalThis.__hhrFichaPolicyDispose = disposePolicy;
    try {
      chrome.storage?.local?.get?.(policyApi.STORAGE_KEY)?.then?.(stored => {
        if (!policyDisposed) applyStoredEntry(stored?.[policyApi.STORAGE_KEY]);
      }, () => {});
      chrome.storage?.onChanged?.addListener?.(onPolicyStorageChanged);
    } catch { /* Non-extension test harnesses fall back to defaults. */ }
    if (typeof globalThis.window?.addEventListener === 'function') {
      globalThis.window.addEventListener('message', onPolicyRoleMessage);
    }
    syncRootAttrs(effectiveState);
    let adminSessionState = false;
    const adminListeners = new Set();
    const setAdminSession = value => {
      const next = value === true;
      if (next === adminSessionState) return;
      adminSessionState = next;
      for (const fn of adminListeners) { try { fn(next); } catch { /* Isolate listener errors. */ } }
    };
    globalThis.HhrFichaPolicy = Object.freeze({
      get: () => effectiveState,
      isAdminSession: () => adminSessionState,
      setAdminSession,
      dispose: disposePolicy,
      observeAdminSession: fn => {
        if (typeof fn !== 'function') return () => {};
        adminListeners.add(fn);
        return () => { adminListeners.delete(fn); };
      },
      enabled: (mod, opts) => {
        const allowInOff = opts?.allowInOff === true;
        if (!allowInOff && effectiveState.isOff) return false;
        const map = allowInOff ? effectiveState.barModules : effectiveState.modules;
        return map?.[mod] !== false;
      },
      observe: fn => {
        if (typeof fn !== 'function') return () => {};
        listeners.add(fn);
        return () => { listeners.delete(fn); };
      },
    });
  }
})();
