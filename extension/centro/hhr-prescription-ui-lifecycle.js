/** Reclaim Ficha controls after an extension update without discarding clinical edits. */
(function (root) {
  'use strict';
  const MODAL_ID = 'hhr-prescription-print-modal';
  const create = chromeApi => {
    const id = `${Date.now()}-${Math.random()}`;
    let version = '';
    try { version = chromeApi.runtime.getManifest().version; } catch (_error) {}
    const modal = () => root.document?.getElementById(MODAL_ID);
    const removeOrphans = () => {
      ['hhr-prescription-print-button', 'hhr-indications-print-button',
        'hhr-clinical-operations-bar', 'hhr-clinical-page-notices', 'hhr-history-date-navigation']
        .forEach(name => root.document?.getElementById(name)?.remove());
      delete root.document.documentElement.dataset.hhrCenterDocked;
      root.document.documentElement.style.removeProperty('--hhr-center-reserved');
      root.__hhrPrescriptionPrintInjected = false;
    };
    const preparePrevious = () => {
      const previous = root.__hhrPrescriptionPrintRuntime;
      if (!previous) {
        const existing = modal();
        if (existing?.dataset.activeModule === 'connection') existing.remove();
        else if (existing) return false;
        removeOrphans();
        return true;
      }
      try { if (previous.dispose() !== false) return true; } catch (_error) {}
      const existing = modal();
      if (existing && existing.dataset.activeModule !== 'connection') return false;
      existing?.remove();
      try { if (previous.dispose() !== false) return true; } catch (_error) {}
      removeOrphans();
      return true;
    };
    const waitForModalClosure = initialize => {
      root.__hhrPrescriptionPrintWaiter?.disconnect();
      if (!modal()) return;
      const observer = new MutationObserver(() => {
        if (modal()) return;
        observer.disconnect();
        root.__hhrPrescriptionPrintWaiter = null;
        initialize();
      });
      observer.observe(root.document.documentElement, { childList: true, subtree: true });
      root.__hhrPrescriptionPrintWaiter = observer;
    };
    // Every bar of another instance goes, not only the first one by id: an older copy that never
    // learnt to leave (0.48.252 and before) could put its bar back after this one took the page.
    const takeBar = barId => {
      let own = null;
      root.document.querySelectorAll(`[id="${barId}"]`).forEach(bar => {
        if (bar.dataset.hhrUiInstance === id && !own) { own = bar; return; }
        const existing = modal();
        if (existing?.dataset.activeModule === 'connection') existing.remove();
        bar.remove();
      });
      return own;
    };
    const ACTIVE = 'data-hhr-ui-active-instance';
    // After an extension reload the new copy may run in another isolated world, where this one's
    // runtime is not visible: the page attribute it claims is the signal to leave. The observer
    // answers in the same task as the claim, before the new copy presents anything.
    const watchSupersession = onSuperseded => {
      const page = root.document.documentElement;
      let done = false;
      const observer = new MutationObserver(() => {
        const current = page.getAttribute(ACTIVE);
        if (done || !current || current === id) return;
        done = true;
        observer.disconnect();
        onSuperseded();
      });
      observer.observe(page, { attributes: true, attributeFilter: [ACTIVE] });
      return () => { done = true; observer.disconnect(); };
    };
    return Object.freeze({
      version, preparePrevious, waitForModalClosure, takeBar, watchSupersession,
      claim: () => { root.document.documentElement.dataset.hhrUiActiveInstance = id; },
      owns: () => root.document.documentElement.dataset.hhrUiActiveInstance === id,
      ownsBar: bar => bar?.dataset.hhrUiInstance === id,
      removeOwnBars: barId => root.document.querySelectorAll(`[id="${barId}"]`)
        .forEach(bar => { if (bar.dataset.hhrUiInstance === id) bar.remove(); }),
      // An orphaned copy (its extension reloaded) may find chrome.* gone: each step runs on its own.
      runEach: steps => steps.forEach(step => { try { step(); } catch (_error) {} }),
      markBar: bar => {
        bar.dataset.hhrUiInstance = id;
        bar.dataset.hhrUiBuildVersion = version;
      },
    });
  };
  root.HhrPrescriptionUiLifecycle = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
