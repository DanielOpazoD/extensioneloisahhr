/**
 * Lightweight eager loader for the nursing handoff worklist dialog/table runtime (ISOLATED world).
 * Defers `nursing-handoff-dialog.js` and `nursing-handoff-dialog.css` until the first trusted click
 * on the nursing worklist toggle or episode handoff button.
 */
(() => {
  'use strict';
  if (globalThis.__hhrNursingHandoffLoaderInstalled || globalThis.__hhrNursingHandoffMounted) return;
  globalThis.__hhrNursingHandoffLoaderInstalled = true;

  let loading = null;
  const isNursingWorklist = () =>
    globalThis.HhrEloisaMap.isWorklist(location) &&
    location.pathname.replace(/\/$/, '') === '/dashboard/encounter-list-nurse';

  const ensureLoaded = () => {
    if (globalThis.__hhrNursingHandoffMounted) return Promise.resolve(true);
    if (loading) return loading;
    const type = globalThis.HhrRayenMessageContract?.types?.LOAD_CENTER_BUNDLE || 'RAYEN_LOAD_CENTER_BUNDLE';
    loading = chrome.runtime
      .sendMessage({ type, bundle: 'nursing-handoff' })
      .then(result => Boolean(result?.ok && globalThis.__hhrNursingHandoffMounted))
      .catch(() => false)
      .finally(() => {
        loading = null;
      });
    return loading;
  };

  document.addEventListener(
    'click',
    event => {
      if (
        globalThis.__hhrNursingHandoffMounted ||
        !event.isTrusted ||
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
    },
    true
  );
})();
