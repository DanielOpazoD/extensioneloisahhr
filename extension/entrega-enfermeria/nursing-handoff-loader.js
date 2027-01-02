/**
 * Lightweight eager loader for the nursing handoff worklist dialog/table runtime (ISOLATED world).
 * Defers `nursing-handoff-dialog.js` and `nursing-handoff-dialog.css` until the first trusted click
 * on the nursing worklist toggle or episode handoff button.
 */
(() => {
  'use strict';
  if (globalThis.__hhrNursingHandoffLoaderInstalled || globalThis.__hhrNursingHandoffMounted) return;
  globalThis.__hhrNursingHandoffLoaderInstalled = true;

  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const runtimeAlive = () => !hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id);
  let loading = null;
  let bound = false;
  let retired = false;
  let stopTheme = null;
  let stopPolicy = null;
  let themeOff = false;
  const isNursingAllowed = () => (globalThis.HhrFichaPolicy
    ? globalThis.HhrFichaPolicy.enabled('nursing')
    : globalThis.HhrEloisaFeaturePolicy?.isModuleEnabledInPage('nursing') !== false);
  const syncBinding = () => {
    if (retired || !runtimeAlive()) { retire(); return; }
    if (themeOff || !isNursingAllowed()) unbind();
    else bind();
  };
  const isNursingWorklist = () =>
    globalThis.HhrEloisaMap.isWorklist(location) &&
    location.pathname.replace(/\/$/, '') === '/dashboard/encounter-list-nurse';

  const unbind = () => {
    if (!bound) return;
    bound = false;
    document.removeEventListener('click', onClick, true);
  };
  const bind = () => {
    if (bound || retired) return;
    bound = true;
    document.addEventListener('click', onClick, true);
  };
  const retire = () => {
    if (retired) return;
    retired = true;
    unbind();
    stopTheme?.();
    stopTheme = null;
    stopPolicy?.();
    stopPolicy = null;
  };

  const ensureLoaded = () => {
    if (globalThis.__hhrNursingHandoffMounted) {
      retire();
      return Promise.resolve(true);
    }
    if (!runtimeAlive()) { retire(); return Promise.resolve(false); }
    if (loading) return loading;
    const type = globalThis.HhrRayenMessageContract?.types?.LOAD_CENTER_BUNDLE || 'RAYEN_LOAD_CENTER_BUNDLE';
    loading = Promise.resolve().then(() => chrome.runtime.sendMessage({ type, bundle: 'nursing-handoff' }))
      .then(result => {
        const ok = Boolean(result?.ok && globalThis.__hhrNursingHandoffMounted);
        if (ok) retire();
        return ok;
      })
      .catch(() => false)
      .finally(() => {
        loading = null;
      });
    return loading;
  };

  function onClick(event) {
    if (globalThis.__hhrNursingHandoffMounted || !runtimeAlive()) {
      retire();
      return;
    }
    if (
      !event.isTrusted ||
      !isNursingAllowed() ||
      globalThis.HhrNursingHandoffPreference?.get() === false ||
      !isNursingWorklist()
    ) {
      return;
    }
    const toggle = event.target.closest?.('[data-hhr-handoff-toggle]');
    const panel = toggle?.closest('.hhr-hospitalized-panel') || null;
    const button = event.target.closest?.('button[data-hhr-handoff-episode]');
    const validButton = button && button.closest('.hhr-hospitalized-panel') ? button : null;
    if (!panel && !validButton) return;
    const wasCollapsed = Boolean(toggle && toggle.ariaExpanded !== 'true');
    const timeStamp = event.timeStamp;
    if (validButton) event.stopPropagation();
    void ensureLoaded().then(ok => {
      if (!ok) return;
      globalThis.HhrNursingHandoffDialog?.handleInteraction?.({
        toggle,
        panel,
        wasCollapsed,
        button: validButton,
        timeStamp,
      });
    });
  }

  const isOriginalOff = () => {
    if (globalThis.HhrFichaThemes?.cached) return globalThis.HhrFichaThemes.cached() === 'off';
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };

  if (typeof globalThis.HhrFichaThemes?.observe === 'function') {
    stopTheme = globalThis.HhrFichaThemes.observe(theme => {
      themeOff = theme === 'off';
      syncBinding();
    });
    stopPolicy = globalThis.HhrFichaPolicy?.observe?.(() => syncBinding()) || null;
  } else {
    themeOff = isOriginalOff();
    stopPolicy = globalThis.HhrFichaPolicy?.observe?.(() => syncBinding()) || null;
    syncBinding();
  }
})();
