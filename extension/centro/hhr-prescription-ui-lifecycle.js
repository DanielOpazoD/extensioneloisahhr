/** Reclaim Ficha controls after an extension update without discarding clinical edits. */
(function (root) {
  'use strict';
  const MODAL_ID = 'hhr-prescription-print-modal';
  function watchFicha({ hub, signal, refresh, resize, observe }) {
    if (signal.aborted) return () => {};
    const stopTree = hub.watchTree(observe, {
      attributes:['aria-selected', 'hidden', 'aria-busy', 'title', 'datetime', 'data-hhr-round-arriving'],
      ignoreNoise: true,
    });
    let textRoot, stopText;
    const watchText = () => {
      if (signal.aborted) return;
      const main = root.document.querySelector('main');
      if (main === textRoot) return;
      stopText?.();
      textRoot = main;
      stopText = main && hub.watchElement(main, observe, {characterData:true, subtree:true, ignoreNoise:true});
    };
    signal.addEventListener('abort',stopTree,{once:true});
    signal.addEventListener('abort',() => { stopText?.(); textRoot = stopText = null; },{once:true});
    for (const event of ['popstate','hashchange','hhr:fichamedico-locationchange','focus','pageshow']) {
      root.addEventListener(event,refresh,{signal});
    }
    root.addEventListener('resize',resize,{signal});
    root.document.addEventListener('visibilitychange',() => { if (!root.document.hidden) refresh(); },{signal});
    watchText();
    return watchText;
  }

  const create = chromeApi => {
    const id = `${Date.now()}-${Math.random()}`;
    let version = '';
    try { version = chromeApi.runtime.getManifest().version; } catch (_error) {}
    const modal = () => root.document?.getElementById(MODAL_ID);
    // Opening and removing a layer still change the host. Its internal renders belong to that layer.
    const OWN_LAYERS = '#' + MODAL_ID + ', #hhr-clinical-page-notices, #hhr-evolution-reference, ' +
      '.hhr-episode-labs, #hhr-daily-reports, #hhr-daily-reports-menu, #hhr-summary-new-evolution, ' +
      '#hhr-ficha-loading-host, #hhr-ficha-loading-stage, [data-hhr-allergy-backdrop], [data-hhr-allergy-chrome]';
    const OWN_INSERT = '[data-hhr-evo-native-head],[data-hhr-balance-filter],' +
      '[data-hhr-entry-open],[data-hhr-round-proxy],.hhr-round-overview,' +
      '.hhr-evo-entry,.hhr-evo-print,[data-hhr-instrument-scores],[data-hhr-vitals-history],' +
      '[data-hhr-bar-allergy],[data-hhr-bar-dnr],[data-hhr-bar-unvalidated],' +
      '[data-hhr-allergy-backdrop],[data-hhr-allergy-chrome]';
    const isOwnInsert = node => node.nodeType === 1 && node.matches(OWN_INSERT);
    const NATIVE_PORTALS = '.MuiModal-root,.MuiPopover-root,.MuiPopper-root,.MuiMenu-root,.MuiTooltip-popper';
    // Native MUI popups/dialogs are handled by HhrFichaDialogs and care-plan; their internal typing,
    // ripples and Autocomplete option updates must not trigger full-<main> re-presentation (DEC-221).
    const isNativePortalInternal = (record, { onPlan = false } = {}) => {
      const node = record.target;
      if (node.isConnected === false) return true;
      const element = node.nodeType === 1 ? node : node.parentElement;
      if (!element || element === root.document.body || element === root.document.documentElement) return false;
      const portal = element.closest(NATIVE_PORTALS);
      if (!portal || portal.closest('main')) return false;
      if (record.type === 'childList') {
        if (onPlan) {
          const paper = element.closest('.MuiDialog-paper,.MuiPopover-paper,.MuiMenu-paper') ||
            portal.querySelector('.MuiDialog-paper,.MuiPopover-paper,.MuiMenu-paper');
          if (!paper || (!paper.hasAttribute('data-hhr-plan-dialog') && !paper.hasAttribute('data-hhr-plan-confirm') &&
              !paper.hasAttribute('data-hhr-plan-menu'))) return false;
          for (const added of record.addedNodes) {
            if (added.nodeType === 1 && (added.matches?.('[role="menu"],[role="listbox"],.MuiDialog-paper,.MuiPopover-paper,.MuiMenu-paper') ||
                added.querySelector?.('[role="menu"],[role="listbox"]'))) return false;
          }
          return true;
        }
        if (portal.matches('.MuiDialog-root,.MuiModal-root')) {
          const paper = element.closest('.MuiDialog-paper') || portal.querySelector('.MuiDialog-paper');
          if (paper && !paper.hasAttribute('data-hhr-note-dialog')) {
            const title = paper.querySelector('.MuiDialogTitle-root, h2')?.textContent?.trim() || '';
            if (/^(?:evoluci[oó]n|valoraci[oó]n)$/i.test(title) && paper.querySelector('textarea')) return false;
          }
        }
      }
      return true;
    };
    const isLayerUpdate = record => {
      const node = record.target;
      // The connected parent reports the replacement. Ignore queued edits in the discarded subtree.
      if (node.isConnected === false) return true;
      const element = node.nodeType === 1 ? node : node.parentElement;
      if (element?.closest(OWN_LAYERS)) return true;
      if (record.type === 'childList') {
        const added = record.addedNodes, removed = record.removedNodes;
        if ((added.length || removed.length) &&
            [...added].every(isOwnInsert) && [...removed].every(isOwnInsert)) return true;
      }
      return false;
    };
    // The new world claims the bar before its deferred ficha bundle arrives. Release the old
    // layout in the same task as the first replacement render. No patient data crosses worlds.
    const HANDOFF = 'hhr:ficha-takeover';
    const onFichaTakeover = release => {
      const finish = () => {
        root.clearTimeout(timer);
        root.document.removeEventListener(HANDOFF, finish);
        release();
      };
      const timer = root.setTimeout(finish, 3000);
      root.document.addEventListener(HANDOFF, finish);
    };
    // A pre-handoff resize observer can reinsert the very same button after its removal.
    let previousOverview = root.document.querySelector('[data-hhr-round="frame"] > button.hhr-round-overview');
    const takeOverview = () => {
      const button = previousOverview;
      previousOverview = null;
      return button;
    };
    let tookFicha = false;
    const takeFicha = () => {
      if (tookFicha) return;
      tookFicha = true;
      root.document.dispatchEvent(new Event(HANDOFF));
      // Invalidated worlds can also leave several orphan controls with identical IDs.
      root.document.querySelectorAll([
        'button#hhr-daily-reports', 'div#hhr-daily-reports-menu', 'button#hhr-summary-new-evolution',
        'span[data-hhr-round-nav]', 'button[data-hhr-round-pending]', 'button.hhr-round-overview',
        'button.hhr-evo-entry', 'button.hhr-evo-print', 'button[data-hhr-balance-filter]',
      ].join(',')).forEach(control => control.remove());
    };
    const removeOrphans = () => {
      root.document.querySelectorAll([
        '#hhr-clinical-operations-bar', '#hhr-clinical-page-notices', '#hhr-history-date-navigation',
      ].join(',')).forEach(control => control.remove());
      root.__hhrPrescriptionPrintInjected = false;
    };
    // Installation can deliver the same document_end entry twice. Only the live isolated
    // world can prove ownership and an attached listener. A stale DOM mark alone never can.
    const canReuse = bar => {
      const prior = root.__hhrPrescriptionPrintRuntime;
      try {
        return Boolean(version && prior?.owner?.version === version && prior.owner.owns() &&
          prior.owner.ownsBar(bar) && prior.isActive() && chromeApi.runtime.onMessage.hasListener(prior.onRuntimeMessage));
      } catch (_error) { return false; }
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
    const canUseHub = () => Boolean(root.HhrDomObserverHub && root.document === globalThis.document);
    const listen = (check, shared, options) => {
      if (canUseHub()) return shared();
      const observer = new MutationObserver(check);
      observer.observe(root.document.documentElement, options);
      return () => observer.disconnect();
    };
    const waitForModalClosure = initialize => {
      root.__hhrPrescriptionPrintWaiter?.disconnect();
      if (!modal()) return;
      let stop = () => {};
      const check = () => {
        if (modal()) return;
        stop();
        root.__hhrPrescriptionPrintWaiter = null;
        initialize();
      };
      stop = listen(check, () => root.HhrDomObserverHub.watchTree(check, { childList:true, ignoreNoise:true }),
        { childList:true, subtree:true });
      root.__hhrPrescriptionPrintWaiter = { disconnect: stop };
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
      let stop = () => {};
      const check = () => {
        const current = page.getAttribute(ACTIVE);
        if (done || !current || current === id) return;
        done = true;
        stop();
        onSuperseded();
      };
      stop = listen(check, () => root.HhrDomObserverHub.watchRootAttribute(ACTIVE, check),
        { attributes:true, attributeFilter:[ACTIVE] });
      return () => { done = true; stop(); };
    };
    return Object.freeze({
      version, watchFicha, isLayerUpdate, isNativePortalInternal, canReuse, preparePrevious,
      waitForModalClosure, takeBar, watchSupersession, takeFicha, onFichaTakeover, takeOverview,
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
