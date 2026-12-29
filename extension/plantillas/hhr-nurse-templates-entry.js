/**
 * Lightweight eager entry for nursing templates in Ficha Médico (ISOLATED world).
 * Mounts immediately when the picker is already loaded (captures/tests), or loads the deferred
 * `templates` bundle on the first focus/input inside a writable text field.
 */
(() => {
  'use strict';
  const TEXT_INPUT = 'input:not([type]), input[type="text"]';
  const isWritable = el => {
    if (!el || el.closest?.('[data-hhr-templates-ui]') || el.disabled || el.readOnly) return false;
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLInputElement) {
      return el.matches(TEXT_INPUT) && el.getAttribute('role') !== 'combobox' && !el.closest('[role="search"]');
    }
    return el.isContentEditable === true;
  };

  let mounted = null;
  let loading;
  let pendingField = null;
  let pendingInput = false;

  const mountNow = (field, hadInput) => {
    if (mounted) return mounted;
    if (!globalThis.HhrNurseTemplatesPicker || !document.body) return null;
    mounted = globalThis.HhrNurseTemplatesPicker?.create();
    if (field && document.activeElement === field) mounted?.syncField?.(field, hadInput);
    return mounted;
  };

  // One picker for the persistent writing button, focused fields and slash commands.
  globalThis.HhrNurseTemplatesEntry = { async open(field) {
    if (!field?.isConnected || !isWritable(field)) return;
    field.focus({ preventScroll:true });
    if (!mounted) await ensureLoaded(field, false);
    if (!field.isConnected || document.activeElement !== field) return;
    if (!mounted) return false;
    mounted.open(field, null, true);
    return true;
  } };

  const isOriginalOff = () => {
    if (globalThis.HhrFichaThemes?.cached?.() === 'off') return true;
    try { return globalThis.localStorage?.getItem('hhr-eloisa-original') === '1'; } catch { return false; }
  };

  if (globalThis.HhrNurseTemplatesPicker) {
    if (isOriginalOff()) return;
    if (document.body) mountNow(null, false);
    else addEventListener('DOMContentLoaded', () => mountNow(null, false), { once: true });
    return;
  }
  if (isOriginalOff()) return;

  const detach = () => {
    document.removeEventListener('focusin', onFieldEvent, true);
    document.removeEventListener('input', onFieldEvent, true);
  };

  const ensureLoaded = (field, hadInput) => {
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
      if (!result?.ok || !globalThis.HhrNurseTemplatesPicker) return;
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
    const field = event.target;
    if (!isWritable(field)) return;
    ensureLoaded(field, event.type === 'input');
  }

  document.addEventListener('focusin', onFieldEvent, true);
  document.addEventListener('input', onFieldEvent, true);
  if (isWritable(document.activeElement)) ensureLoaded(document.activeElement, false);
})();
