/**
 * Lightweight eager entry for nursing templates in Ficha Médico (ISOLATED world).
 * Mounts immediately when the picker is already loaded (captures/tests), or loads the deferred
 * `templates` bundle on the first focus/input inside a writable text field.
 */
(() => {
  'use strict';
  globalThis.HhrNurseTemplatesEntry?.dispose?.();
  const TEXT_INPUT = 'input:not([type]), input[type="text"]';
  const isBlockedForElement = el => {
    const path = globalThis.location?.pathname || '';
    if (/^\/auth(?:\/|$)/i.test(path)) return true;
    const isWorklist = Boolean(globalThis.HhrEloisaMap?.isWorklist?.(path));
    return isWorklist && !(el instanceof HTMLTextAreaElement && el.closest?.('dialog,[role="dialog"],.MuiDialog-paper'));
  };
  const isWritable = el => {
    if (!el || isBlockedForElement(el) || el.closest?.('[data-hhr-templates-ui]') || el.disabled || el.readOnly) return false;
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLInputElement) {
      return el.matches(TEXT_INPUT) && el.getAttribute('role') !== 'combobox' && !el.closest('[role="search"]');
    }
    return el.isContentEditable === true;
  };

  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const runtimeAlive = () => !hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id);
  let mounted = null;
  let loading;
  let pendingField = null;
  let pendingInput = false;
  let listenersBound = false;
  let disposed = false;
  let stopTheme = null;
  let stopPolicy = null;
  let themeOff = false;
  let off = false;

  const isOriginalOff = () => {
    if (globalThis.HhrFichaThemes?.cached) return globalThis.HhrFichaThemes.cached() === 'off';
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };
  const isNursingAllowed = () => (globalThis.HhrFichaPolicy
    ? globalThis.HhrFichaPolicy.enabled('nursing')
    : globalThis.HhrEloisaFeaturePolicy?.isModuleEnabledInPage('nursing') !== false);
  themeOff = isOriginalOff();
  off = themeOff || !isNursingAllowed();

  const mountNow = (field, hadInput) => {
    if (disposed || off) return null;
    if (mounted) return mounted;
    if (!globalThis.HhrNurseTemplatesPicker || !document.body) return null;
    mounted = globalThis.HhrNurseTemplatesPicker?.create();
    if (field && document.activeElement === field) mounted?.syncField?.(field, hadInput);
    return mounted;
  };

  const detach = () => {
    if (!listenersBound) return;
    listenersBound = false;
    document.removeEventListener('focusin', onFieldEvent, true);
    document.removeEventListener('input', onFieldEvent, true);
  };

  const attach = () => {
    if (disposed || off || listenersBound || mounted) return;
    listenersBound = true;
    document.addEventListener('focusin', onFieldEvent, true);
    document.addEventListener('input', onFieldEvent, true);
    if (isWritable(document.activeElement)) ensureLoaded(document.activeElement, false);
  };

  const ensureLoaded = (field, hadInput) => {
    if (disposed || off || !runtimeAlive()) return;
    pendingField = field;
    if (hadInput) pendingInput = true;
    if (mounted) return;
    if (globalThis.HhrNurseTemplatesPicker) {
      detach();
      mountNow(pendingField, pendingInput);
      return;
    }
    if (loading) return loading;
    const type = globalThis.HhrRayenMessageContract?.types?.LOAD_CENTER_BUNDLE || 'RAYEN_LOAD_CENTER_BUNDLE';
    return loading = loadPicker(type);
  };

  async function loadPicker(type) {
    try {
      // sendMessage can throw synchronously when an update invalidates the old world.
      const result = await chrome.runtime.sendMessage({ type, bundle: 'templates' });
      if (disposed || off || !result?.ok || !globalThis.HhrNurseTemplatesPicker) return;
      detach();
      mountNow(pendingField, pendingInput);
    } catch (error) {
      // Temporary worker failures must still allow the next user event to load templates.
      if (/extension context invalidated/i.test(error?.message || String(error))) {
        detach();
        globalThis.HhrFichaExperience?.count('invalidated');
      }
    } finally {
      loading = null;
      pendingField = null;
      pendingInput = false;
    }
  }

  function onFieldEvent(event) {
    if (disposed || off || !runtimeAlive()) { detach(); return; }
    const field = event.target;
    if (!isWritable(field)) return;
    ensureLoaded(field, event.type === 'input');
  }

  const syncMode = isOff => {
    off = isOff;
    if (disposed) return;
    if (off) {
      detach();
      mounted?.dispose?.();
      mounted = null;
      return;
    }
    if (globalThis.HhrNurseTemplatesPicker) {
      detach();
      if (document.body) mountNow(null, false);
      else addEventListener('DOMContentLoaded', () => mountNow(null, false), { once: true });
    } else {
      attach();
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopTheme?.();
    stopTheme = null;
    stopPolicy?.();
    stopPolicy = null;
    detach();
    mounted?.dispose?.();
    mounted = null;
  };

  // One picker for the persistent writing button, focused fields and slash commands.
  globalThis.HhrNurseTemplatesEntry = {
    async open(field) {
      if (disposed || off || !field?.isConnected || !isWritable(field)) return;
      field.focus({ preventScroll: true });
      if (!mounted) await ensureLoaded(field, false);
      if (disposed || off || !field.isConnected || document.activeElement !== field) return;
      if (!mounted) return false;
      mounted.open(field, null, true);
      return true;
    },
    dispose,
  };

  if (typeof globalThis.HhrFichaThemes?.observe === 'function') {
    stopTheme = globalThis.HhrFichaThemes.observe(theme => {
      themeOff = theme === 'off';
      syncMode(themeOff || !isNursingAllowed());
    });
    stopPolicy = globalThis.HhrFichaPolicy?.observe?.(() => syncMode(themeOff || !isNursingAllowed())) || null;
  } else {
    stopPolicy = globalThis.HhrFichaPolicy?.observe?.(() => syncMode(themeOff || !isNursingAllowed())) || null;
    syncMode(off);
  }
})();
