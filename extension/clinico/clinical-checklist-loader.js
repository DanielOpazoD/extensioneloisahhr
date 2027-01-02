/**
 * Lightweight eager loader for clinical checklists in Ficha Médico (ISOLATED world).
 * Keeps checklist dialog scripts and CSS unloaded until `hhr-clinical-checklists-enabled` is true
 * on a ficha route or an instrument application is explicitly requested.
 */
(() => {
  'use strict';
  if (globalThis.hhrClinicalChecklistLoaderInstalled || globalThis.hhrClinicalChecklistDialogInstalled) return;
  globalThis.hhrClinicalChecklistLoaderInstalled = true;

  const KEY = 'hhr-clinical-checklists-enabled';
  const ROUTE_EVENTS = ['popstate', 'hashchange', 'hhr:fichamedico-locationchange'];
  const route = () => globalThis.HhrClinicalFormatters.resolveEncounterId(location.href);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const runtimeAlive = () => !hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id);
  let enabled = false;
  let themeOff = false;
  let persistedRevision = 0;
  let loading = null;
  let routeBound = false;
  let storageBound = false;
  let retired = false;
  let stopTheme = null;
  let stopPolicy = null;
  const isNursingAllowed = () => (globalThis.HhrFichaPolicy
    ? globalThis.HhrFichaPolicy.enabled('nursing')
    : globalThis.HhrEloisaFeaturePolicy?.isModuleEnabledInPage('nursing') !== false);

  const unbindRoutes = () => {
    if (!routeBound) return;
    routeBound = false;
    ROUTE_EVENTS.forEach(name => window.removeEventListener(name, checkRoute));
  };

  const bindRoutes = () => {
    if (routeBound || retired) return;
    routeBound = true;
    ROUTE_EVENTS.forEach(name => window.addEventListener(name, checkRoute));
  };

  const retire = () => {
    if (retired) return;
    retired = true;
    unbindRoutes();
    stopTheme?.();
    stopTheme = null;
    stopPolicy?.();
    stopPolicy = null;
    if (storageBound) {
      storageBound = false;
      try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch { /* Invalidated context. */ }
    }
  };

  const ensureLoaded = () => {
    if (globalThis.hhrClinicalChecklistDialogInstalled) {
      retire();
      return Promise.resolve(true);
    }
    if (loading) return loading;
    const type = globalThis.HhrRayenMessageContract?.types?.LOAD_CENTER_BUNDLE || 'RAYEN_LOAD_CENTER_BUNDLE';
    const readyDeps = globalThis.HhrChecklistBraden
      ? Promise.resolve({ ok: true })
      : chrome.runtime.sendMessage({ type, bundle: 'ficha-view' });
    loading = readyDeps
      .then(() => chrome.runtime.sendMessage({ type, bundle: 'checklists' }))
      .then(result => {
        const ok = Boolean(result?.ok && globalThis.hhrClinicalChecklistDialogInstalled);
        if (ok) retire();
        return ok;
      })
      .catch(() => false)
      .finally(() => {
        loading = null;
      });
    return loading;
  };

  function checkRoute() {
    if (retired || !runtimeAlive()) { retire(); return; }
    if (!enabled) return;
    if (globalThis.hhrClinicalChecklistDialogInstalled) {
      retire();
      return;
    }
    if (route()) void ensureLoaded();
  }

  const updateEnabled = value => {
    if (retired) return;
    enabled = value === true;
    if (globalThis.hhrClinicalChecklistDialogInstalled) {
      retire();
      return;
    }
    if (!enabled || themeOff || !isNursingAllowed()) {
      unbindRoutes();
      return;
    }
    if (route()) {
      unbindRoutes();
      void ensureLoaded();
      return;
    }
    bindRoutes();
  };

  const proxy = Object.freeze({
    prepare: ensureLoaded,
    get enabled() { return enabled; },
    openInstrument(templateId, encounter) {
      if (route() !== encounter) return 'Cambió el episodio en Eloísa.';
      if (!isNursingAllowed()) return 'Módulo de enfermería desactivado por administración.';
      if (!enabled) return 'Activa Escalas en Centro HHR para aplicar el instrumento.';
      void ensureLoaded().then(ok => {
        if (ok && globalThis.HhrChecklistDialog && globalThis.HhrChecklistDialog !== proxy) {
          globalThis.HhrChecklistDialog?.openInstrument?.(templateId, encounter);
        }
      });
      return '';
    },
  });
  globalThis.HhrChecklistDialog = proxy;

  const isOriginalOff = () => {
    if (globalThis.HhrFichaThemes?.cached) return globalThis.HhrFichaThemes.cached() === 'off';
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };

  function onStorageChanged(changes, area) {
    if (!runtimeAlive()) { retire(); return; }
    if (area === 'local' && Object.hasOwn(changes, KEY)) {
      persistedRevision += 1;
      updateEnabled(changes[KEY].newValue);
    }
  }
  const startStorage = () => {
    if (retired || storageBound || !runtimeAlive()) return;
    storageBound = true;
    chrome.storage.onChanged.addListener(onStorageChanged);
    const revision = persistedRevision;
    void chrome.storage.local
      .get(KEY)
      .then(data => {
        if (!retired && revision === persistedRevision) updateEnabled(data[KEY]);
      })
      .catch(() => {});
  };
  const syncState = () => {
    if (retired || !runtimeAlive()) { retire(); return; }
    if (themeOff || !isNursingAllowed()) unbindRoutes();
    else if (!storageBound) startStorage();
    else updateEnabled(enabled);
  };
  if (typeof globalThis.HhrFichaThemes?.observe === 'function') {
    stopTheme = globalThis.HhrFichaThemes.observe(theme => {
      themeOff = theme === 'off';
      syncState();
    });
    stopPolicy = globalThis.HhrFichaPolicy?.observe?.(() => syncState()) || null;
  } else {
    themeOff = isOriginalOff();
    stopPolicy = globalThis.HhrFichaPolicy?.observe?.(() => syncState()) || null;
    if (!themeOff && isNursingAllowed()) startStorage();
  }
})();
