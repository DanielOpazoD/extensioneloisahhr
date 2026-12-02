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
  const route = () => globalThis.HhrClinicalFormatters.resolveEncounterId(location.href);
  let enabled = false;
  let persistedRevision = 0;
  let loading = null;
  let stopWatch = null;

  const stop = () => {
    stopWatch?.();
    stopWatch = null;
  };

  const ensureLoaded = () => {
    if (globalThis.hhrClinicalChecklistDialogInstalled) {
      stop();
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
        if (ok) stop();
        return ok;
      })
      .catch(() => false)
      .finally(() => {
        loading = null;
      });
    return loading;
  };

  const checkRoute = () => {
    if (!enabled || globalThis.hhrClinicalChecklistDialogInstalled) return;
    if (route()) void ensureLoaded();
  };

  const updateEnabled = value => {
    enabled = value === true;
    stop();
    if (!enabled || globalThis.hhrClinicalChecklistDialogInstalled) return;
    if (route()) {
      void ensureLoaded();
      return;
    }
    stopWatch = globalThis.HhrDomObserverHub.watchTree(() => checkRoute(), {
      attributes: ['open', 'hidden'],
      coalesce: 'raf',
    });
  };

  const proxy = Object.freeze({
    openInstrument(templateId, encounter) {
      if (route() !== encounter) return 'Cambió el episodio en Eloísa.';
      if (!enabled) return 'Activa Pautas clínicas en Centro HHR para aplicar el instrumento.';
      void ensureLoaded().then(ok => {
        if (ok && globalThis.HhrChecklistDialog && globalThis.HhrChecklistDialog !== proxy) {
          globalThis.HhrChecklistDialog?.openInstrument?.(templateId, encounter);
        }
      });
      return '';
    },
  });
  globalThis.HhrChecklistDialog = proxy;

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, KEY)) {
      persistedRevision += 1;
      updateEnabled(changes[KEY].newValue);
    }
  });
  const revision = persistedRevision;
  void chrome.storage.local
    .get(KEY)
    .then(data => {
      if (revision === persistedRevision) updateEnabled(data[KEY]);
    })
    .catch(() => {});
  window.addEventListener('popstate', checkRoute);
})();
