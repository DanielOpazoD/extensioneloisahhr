/** Bounded extension-message transport for the Ficha content interface. */
(function (root) {
  'use strict';
  const createSendMessage = ({ runtimeMessages, chromeApi, windowRef }) => {
    const retryableTypes = new Set([
      runtimeMessages.PRESCRIPTION_OPTIONS_REQUEST,
      runtimeMessages.HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST,
      runtimeMessages.HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST,
      runtimeMessages.HOSPITALIZED_ROSTER_REQUEST,
      runtimeMessages.SCALES_REPORT_REQUEST,
      runtimeMessages.PATIENT_HEADER_REQUEST,
      runtimeMessages.CENSUS_LIST_REQUEST,
      runtimeMessages.LOAD_CENTER_BUNDLE,
      runtimeMessages.EVOLUTION_NOTES_REQUEST,
      runtimeMessages.EXTENSION_HEALTH_REQUEST,
      runtimeMessages.PATIENT_DOCUMENT_MANAGER_REQUEST,
      runtimeMessages.EXTENSION_POLICY_STATUS,
      runtimeMessages.CLINICAL_ANTECEDENTS_REQUEST,
      runtimeMessages.CLINICAL_PANEL_REQUEST,
      runtimeMessages.EPISODE_LABS_REQUEST,
      runtimeMessages.LAB_SEARCH_REQUEST,
      runtimeMessages.TREATMENT_VALIDATION,
      runtimeMessages.NURSE_TEMPLATES,
      runtimeMessages.WORKLIST_CUDYR_LAST,
      runtimeMessages.CUDYR_CATEGORIES_REQUEST,
      runtimeMessages.PABELLON_SUMMARY_REQUEST,
      runtimeMessages.RELEASE_CHECK_REQUEST,
      runtimeMessages.EXTENSION_DIAGNOSTIC_REQUEST,
    ].filter(Boolean));
    const longTimeoutRe = /(?:PRINT|COMBINE|EXPORT|AUDIT|BATCH|DOWNLOAD|SYNC_BUNDLE|REPORT)/i;
    const isTransient = value =>
      /message channel closed|receiving end does not exist|asynchronous response|extension context invalidated/i
        .test(String(value || ''));
    const isRetryableTransient = value =>
      /message channel closed|receiving end does not exist|asynchronous response/i
        .test(String(value || ''));
    const friendlyMessage = error => {
      const raw = String((error && error.message) || error || 'La extensión no respondió.');
      if (!isTransient(raw)) return raw;
      return 'Se perdió temporalmente la conexión mientras se preparaban los datos. Reintenta; no se imprimió ni modificó información.';
    };
    const RETRY_DELAYS = [180, 420];
    return message => new Promise(resolve => {
      const transportFailure = error => ({
        error: friendlyMessage(error),
        transportError: true,
      });
      const type = String(message && message.type || '');
      const mayRetry = retryableTypes.has(type);
      const timeoutMs = longTimeoutRe.test(type) ? 60_000 : 25_000;
      let settled = false;
      const done = value => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const attempt = retryCount => {
        if (settled) return;
        let replied = false;
        let timer = null;
        const clear = () => { if (timer != null) { try { windowRef.clearTimeout?.(timer); } catch (_) {} timer = null; } };
        try {
          chromeApi.runtime.sendMessage(message, response => {
            if (replied || settled) return;
            replied = true;
            clear();
            const error = chromeApi.runtime.lastError;
            const rawError = String(error && error.message || error || '');
            if (error && mayRetry && retryCount < RETRY_DELAYS.length && isRetryableTransient(rawError)) {
              windowRef.setTimeout(() => attempt(retryCount + 1), RETRY_DELAYS[retryCount]);
              return;
            }
            done(error ? transportFailure(error) : response || transportFailure('La extensión no respondió.'));
          });
          if (!replied && !settled) {
            timer = windowRef.setTimeout(() => {
              if (replied || settled) return;
              replied = true;
              done(transportFailure('Tiempo de espera agotado al comunicar con la extensión.'));
            }, timeoutMs);
          }
        } catch (error) {
          if (replied || settled) return;
          replied = true;
          clear();
          if (mayRetry && retryCount < RETRY_DELAYS.length && isRetryableTransient(error && error.message)) {
            windowRef.setTimeout(() => attempt(retryCount + 1), RETRY_DELAYS[retryCount]);
            return;
          }
          done(transportFailure(error));
        }
      };
      attempt(0);
    });
  };
  // Deduplicate only in-flight UI loads. A previous isolated world cannot mount a view
  // or schedule a paint after another instance has taken ownership of the document.
  function createTabResolver(ids, plain) {
    const routes = [
      [ids.history, 'historial', 'ficha-history'],
      [ids.plan, 'plan de tratamiento', 'ficha-care-plan'],
      [ids.discharge, 'alta', 'ficha-discharge'],
      [ids.discharge ? ids.discharge.replace(/-discharge$/, '-nurse-discharge') : '', 'alta', 'ficha-discharge'],
    ];
    const byId = new Map(Object.values(ids).filter(Boolean).map(id => [id, null])), byTitle = new Map();
    for (const [id, title, bundle] of routes) {
      if (id) byId.set(id, bundle);
      byTitle.set(title, bundle);
    }
    return tab => {
      if (!tab) return null;
      if (byId.has(tab.id)) return byId.get(tab.id);
      const title = plain(tab.textContent || '') || plain(tab.getAttribute?.('aria-label') || '');
      return byTitle.get(title) || null;
    };
  }

  const createRouteLoader = ({ sendMessage, type, owns, refresh, isStandby = () => false }) => {
    const pending = new Map();
    return (bundle, mount) => {
      if (!owns() || isStandby()) return Promise.resolve(null);
      if (pending.has(bundle)) return pending.get(bundle);
      const payload = { type, bundle };
      if (bundle === 'ficha-view' && root.HhrSharedUtils && root.HhrClinicalFormatters && root.HhrDomObserverHub) {
        payload.skipPrereqs = true;
      }
      // A worker that never replies must not lock a view for the life of the tab.
      let timer;
      const promise = Promise.race([
        sendMessage(payload),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 15_000); }),
      ]).then(result => {
          if (!result?.ok || !owns() || isStandby()) return null;
          const ready = mount();
          if (ready && owns() && !isStandby()) refresh();
          return ready;
        })
        .catch(() => null)
        .finally(() => { clearTimeout(timer); pending.delete(bundle); });
      pending.set(bundle, promise);
      return promise;
    };
  };
  // Moving across the tab strip is cheap. Only dwell prefetches a view, while focus
  // and pointerdown keep the existing instant path, including touch and keyboard.
  // Self-detach all capture listeners once target bundles are loaded (DEC-221).
  const bindTabPreload = ({ document, signal, bundleFor, load, selector = '[role="tab"]', isDone = null }) => {
    let pending, timer, detached = false;
    const cancel = () => {
      clearTimeout(timer);
      pending?.removeEventListener('pointerleave', cancel);
      pending = null;
    };
    const detach = () => {
      if (detached) return;
      detached = true;
      cancel();
      for (const type of ['pointerover', 'pointerdown', 'focusin']) {
        document.removeEventListener(type, onTab, true);
      }
    };
    const available = tab => tab?.isConnected && !document.hidden &&
      !tab.closest('[hidden],[inert],[aria-hidden="true"],[disabled],[aria-disabled="true"]');
    const onTab = event => {
      if (isDone?.()) { detach(); return; }
      const tab = event.target?.closest?.(selector);
      if (!available(tab)) return;
      const hover = event.type === 'pointerover';
      if (hover && (event.pointerType === 'touch' || tab.contains(event.relatedTarget))) return;
      const name = bundleFor(tab);
      if (!name) return;
      cancel();
      if (!hover) return void load(name);
      pending = tab;
      tab.addEventListener('pointerleave', cancel, { once:true });
      timer = setTimeout(() => {
        cancel();
        if (isDone?.()) { detach(); return; }
        if (available(tab) && bundleFor(tab) === name) void load(name);
      }, 80);
    };
    signal.addEventListener('abort', detach, { once:true });
    for (const type of ['pointerover', 'pointerdown', 'focusin']) {
      document.addEventListener(type, onTab, { capture:true, passive:true, signal });
    }
  };
  // DEC-059. Capture before React can launch the native recetón in another tab.
  function bindChartPrinter({ signal, uiLifecycle, openCenterModule, isAllowed = () => true }) {
    document.addEventListener('click', event => {
      const button = event.target.closest?.('#medicationEntrySection button[data-hhr-rx-episode]');
      if (!button || !uiLifecycle.owns() || !isAllowed() || document.documentElement.dataset.hhrFichaTheme !== 'compact') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted || button.matches(':disabled,[aria-disabled="true"]') || root.HhrEloisaMap.isNursingFicha(location)) return;
      const episode = root.HhrEloisaMap.chartEpisodeOf(location);
      if (episode && episode === button.dataset.hhrRxEpisode) openCenterModule('recipes', episode, button);
    }, { capture:true, signal });
  }
  function printMenu(event, signal) {
    const trigger = event.target.closest('button[data-hhr-print-menu]');
    if (!trigger || trigger.disabled) return;
    const cell = trigger.closest('td.hhr-worklist-documents');
    if (!cell) return;
    event.stopPropagation();
    event.preventDefault();
    const previous = cell.querySelector('[data-hhr-print-options]');
    if (previous) { previous.hidePopover(); return; }
    const menu = document.createElement('div');
    menu.dataset.hhrPrintOptions = '';
    menu.popover = 'auto';
    menu.setAttribute('role','menu');
    menu.setAttribute('aria-label','Imprimir documentos');
    const close = () => menu.hidePopover();
    const items = ['prescription','indications'].map((kind,i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role','menuitem');
      item.dataset.hhrPrintDocument = kind;
      item.textContent = i ? 'Indicaciones de hoy' : 'Última receta';
      item.tabIndex = -1;
      menu.append(item);
      return item;
    });
    menu.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); trigger.focus(); }
      if (['ArrowUp','ArrowDown','Home','End'].includes(e.key)) {
        e.preventDefault();
        const last = e.key === 'End' || (e.key !== 'Home' && e.target === items[0]);
        items[Number(last)].focus({preventScroll:true});
      }
    });
    menu.addEventListener('focusout', e => {
      if (e.relatedTarget && !cell.contains(e.relatedTarget)) close();
    });
    cell.append(menu);
    trigger.popoverTargetElement = menu;
    menu.showPopover();
    const {right,top,bottom} = trigger.getBoundingClientRect();
    menu.style.left = Math.max(4,Math.min(right - menu.offsetWidth,innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = (bottom + menu.offsetHeight + 8 <= innerHeight ? bottom + 4 : Math.max(4,top - menu.offsetHeight - 4)) + 'px';
    trigger.setAttribute('aria-expanded','true');
    const cleanup = new AbortController();
    const episode = cell.dataset.hhrWorklistEpisode;
    const patient = cell.dataset.hhrWorklistPatient;
    menu.validTarget = () => trigger.parentElement === cell && episode === cell.dataset.hhrWorklistEpisode &&
      patient === cell.dataset.hhrWorklistPatient && menu.matches(':popover-open');
    menu.addEventListener('beforetoggle', () => {
      cleanup.abort();
      signal.removeEventListener('abort',close);
      trigger.setAttribute('aria-expanded','false');
      trigger.popoverTargetElement = null;
      menu.remove();
    }, {once:true});
    signal.addEventListener('abort',close,{once:true});
    window.addEventListener('scroll',() => {
      const rect = trigger.getBoundingClientRect();
      if (rect.top !== top || rect.right !== right) close();
    },{capture:true,signal:cleanup.signal});
    window.addEventListener('resize',close,{signal:cleanup.signal});
    items[0].focus({preventScroll:true});
  }

  const decodeBase64ToBytes = base64 => {
    const clean = String(base64 || '');
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(clean);
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  const receivePrint = (message, sender) => {
    if (sender?.id !== chrome.runtime.id || sender.tab || location.pathname !== message.path) return false;
    try {
      const bytes = decodeBase64ToBytes(message.base64);
      let head = '';
      for (let i = 0, end = Math.min(bytes.length, 1024); i < end; i += 1) head += String.fromCharCode(bytes[i]);
      if (!head.includes('%PDF-')) return false;
      root.HhrSharedUtils.openDocument(new Blob([bytes],{type:'application/pdf'}));
      return true;
    } catch { return false; }
  };
  function bindWorklistInteractions({
    signal, uiLifecycle, sendMessage, runtimeMessages, sharedUtils, showPageNotice, isActive,
  }) {
    const onWorklistCopyRun = async event => {
      const button = event.target.closest?.('button[data-hhr-copy-run]');
      const run = button?.dataset.hhrCopyRun;
      if (!event.isTrusted || !uiLifecycle.owns() ||
          !root.HhrEloisaMap.isWorklist(location) ||
          !/^\d{1,9}-[\dK]$/.test(run) || !button.closest('table[data-hhr-compact-worklist]')) return;
      event.stopPropagation();
      try {
        await sharedUtils.copyText(run);
        if (isActive()) showPageNotice('RUN copiado.', { title: 'Portapapeles', duration: 1600 });
      } catch {
        if (isActive()) showPageNotice('No se pudo copiar el RUN.', { title: 'Portapapeles', error: true });
      }
    };
    const pendingWorklistPrints = new Set();
    const onWorklistPrint = async event => {
      if (!event.isTrusted || !uiLifecycle.owns() || !root.HhrEloisaMap.isWorklist(location) ||
          !event.target.closest?.('table[data-hhr-compact-worklist] td.hhr-worklist-documents')) return;
      const button = event.target.closest('button[data-hhr-print-document]');
      if (!button) return printMenu(event, signal);
      if (button.disabled || !button.parentElement.validTarget?.()) return;
      const cell = button.closest('td.hhr-worklist-documents');
      const printer = cell.querySelector('[data-hhr-print-menu]');
      button.parentElement.hidePopover();
      printer.focus({ preventScroll: true });
      const encId = cell.dataset.hhrWorklistEpisode;
      const documentKind = button.dataset.hhrPrintDocument;
      if (!/^[1-9]\d*$/.test(encId) || !['indications', 'prescription'].includes(documentKind)) return;
      event.stopPropagation();
      const key = encId + '/' + documentKind;
      if (pendingWorklistPrints.has(key)) return;
      pendingWorklistPrints.add(key);
      printer.setAttribute('aria-busy', 'true');
      try {
        const result = await sendMessage({
          type: runtimeMessages.WORKLIST_DOCUMENT_PRINT_REQUEST,
          encId,
          documentKind,
          expectedPatientId: cell.dataset.hhrWorklistPatient,
        });
        if (!result?.ok && isActive()) {
          showPageNotice(result?.error || 'No se pudo abrir la impresión.', { title: 'Imprimir', error: true });
        }
      } finally {
        pendingWorklistPrints.delete(key);
        printer.removeAttribute('aria-busy');
      }
    };
    document.addEventListener('click', onWorklistCopyRun, { capture: true, signal });
    document.addEventListener('click', onWorklistPrint, { capture: true, signal });
  }

  let handoffReceipt = 0;
  function showHandoffConfirmed(message, sender) {
    if (sender?.id !== chrome.runtime.id ||
        !/^[1-9]\d*$/.test(message.episode) || !/^\d{4}-\d{2}-\d{2}$/.test(message.date) ||
        !['day', 'night'].includes(message.shift)) return;
    const button = document.querySelector(`button[data-hhr-handoff-episode="${message.episode}"]`);
    if (!button) return;
    const label = 'Guardado en HHR · ' + (message.shift === 'day' ? 'Día' : 'Noche') +
      ' · ' + message.date.split('-').reverse().join('-');
    const receipt = String(++handoffReceipt);
    button.dataset.hhrHandoffConfirmed = receipt;
    button.title = label;
    button.setAttribute('aria-label', label + '. Abrir entrega de turno');
    setTimeout(() => {
      if (button.dataset.hhrHandoffConfirmed !== receipt) return;
      delete button.dataset.hhrHandoffConfirmed;
      button.title = 'Abrir entrega de turno';
      button.setAttribute('aria-label', button.title);
    }, 8000);
  }

  const hasAccountTrigger = () => Boolean(
    document.querySelector('header.MuiAppBar-root button[aria-controls="menu-appbar"]') ||
    [...document.querySelectorAll('header.MuiAppBar-root button[aria-haspopup], header.MuiAppBar-root button[aria-controls]')]
      .some(b => !b.closest('[data-hhr-ops-account-slot], #hhr-clinical-operations-bar') && b.querySelector('.MuiAvatar-root'))
  );

  // React can replace a summary card inside an animation frame without resizing main.
  // Re-arm the existing pre-paint pass only for structural inserts.
  function createSummaryRedrawDetector({ cardTitle, summaryActionsMenu }) {
    const cardParts = 'section[id],.MuiCard-root,.MuiCardHeader-root,.MuiCardContent-root,.MuiGrid-root,' + cardTitle;
    const summaryGrid = '[data-hhr-round="frame"],[data-hhr-summary-grid],[data-hhr-ficha-summary-grid]';
    return (record, watched) => {
      if (record.type !== 'childList') return false;
      for (const node of record.removedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(summaryGrid) || (record.target === watched && node.querySelector(summaryGrid))) return true;
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue;
        if (node.matches(cardParts) && node.closest(summaryGrid)) return true;
        if (node.matches(summaryActionsMenu) ||
            (node.classList.contains('MuiSpeedDial-root') && node.querySelector(summaryActionsMenu))) return true;
      }
      return false;
    };
  }

  const PRESENTED_TEXT = '[data-hhr-ficha-summary-card],[data-hhr-reading],[data-hhr-update-label],' +
    '[data-hhr-note-disclosure],[data-hhr-history-timeline] .MuiCardHeader-root';
  const isRelevantMutation = record => {
    if (record.type === 'attributes' && ['title', 'datetime'].includes(record.attributeName)) {
      return Boolean(record.target.closest('[data-hhr-reading="vital-time"]'));
    }
    if (record.type !== 'characterData') return true;
    const label = record.target.parentElement;
    if (label?.closest(PRESENTED_TEXT)) return true;
    return label?.matches('.MuiChip-root > .MuiChip-label') &&
      (label.textContent.trim() === 'Nuevo' || label.parentElement.hasAttribute('data-hhr-history-new'));
  };

  /** Starts PerformanceObserver only when active view needs it or settings inspects speed. */
  const createLazySpeedTiming = startWatch => {
    let instance = null;
    const ensure = () => (instance ||= startWatch());
    const stop = () => { instance?.stop?.(); instance = null; };
    return { ensure, stop, recent: () => ensure().recent(), hour: () => ensure().hour(), profile: () => ensure().profile() };
  };

  /** Self-disconnecting header mount watcher used while Eloísa original (OFF) is active. */
  const createStandbyBarController = ({ hub, barId, isAuthRoute, isStandby, syncBar }) => {
    let routeEvents = null, stopTree = null;
    const stopObserver = () => { stopTree?.(); stopTree = null; };
    const sync = () => {
      if (!isStandby()) return;
      if (isAuthRoute()) {
        stopObserver();
        if (document.getElementById(barId)) syncBar();
        return;
      }
      if (!document.body) return;
      syncBar();
      const bar = document.getElementById(barId);
      if (bar?.isConnected && (bar.dataset.hhrOpsStandby === 'off' || bar.dataset.hhrOpsSlot === 'appbar')) stopObserver();
      else if (!stopTree) {
        stopTree = hub.watchTree(() => {
          if (!isStandby()) { stopObserver(); return; }
          if (hasAccountTrigger()) sync();
        }, { childList: true, coalesce: 'raf', ignoreNoise: true });
      }
    };
    const start = () => {
      if (routeEvents) return;
      routeEvents = new AbortController();
      for (const ev of ['popstate', 'hashchange', 'hhr:fichamedico-locationchange']) {
        window.addEventListener(ev, sync, { signal: routeEvents.signal });
      }
    };
    const stop = () => { routeEvents?.abort(); routeEvents = null; stopObserver(); };
    return { start, stop, sync };
  };

  /** Loads estado/eloisa-drift-skeleton.js on demand only when an actual drift event arrives (DEC-179). */
  const createLazyDriftWatch = ({ windowRef = window, loadBundle, extensionVersion, sendReport, isOwned }) => {
    let listener = null, loading = false;
    const stop = () => { listener?.dispose?.(); listener = null; loading = false; };
    const start = signal => {
      stop();
      const mount = () => {
        if (!isOwned() || signal?.aborted || listener) return;
        listener = globalThis.HhrEloisaDriftSkeleton?.installListener?.({ extensionVersion, sendReport }) || null;
      };
      if (globalThis.HhrEloisaDriftSkeleton?.installListener) { mount(); return; }
      const activate = () => {
        if (loading || listener || !isOwned() || signal?.aborted) return;
        loading = true;
        Promise.resolve(loadBundle()).finally(() => { loading = false; mount(); });
      };
      if (Array.isArray(globalThis.__hhrPendingDriftEvents) && globalThis.__hhrPendingDriftEvents.length) {
        activate();
        return;
      }
      windowRef.addEventListener('hhr-eloisa-drift', activate, { once: true, signal });
    };
    return { start, stop };
  };

  /** Loads ficha/hhr-ficha-reminders.js + CSS only when reminders exist in local storage or user opens them (DEC-179). */
  const createLazyRemindersProxy = ({ chromeApi, loadBundle, isOwned, isStandby = () => false }) => {
    const STORE_KEY = 'hhr-ficha-memory-v1';
    let pending = null, timer = 0, listening = false;
    const hasReminders = store => {
      const people = store && typeof store === 'object' ? store.people : null;
      return Boolean(people && typeof people === 'object' &&
        Object.values(people).some(entry => entry && entry.reminders && Object.keys(entry.reminders).length > 0));
    };
    const isReal = () => Boolean(globalThis.HhrFichaReminders && !globalThis.HhrFichaReminders.__lazy);
    const stopBackground = () => {
      window.clearTimeout(timer); timer = 0;
      if (listening) {
        listening = false;
        try { chromeApi?.storage?.onChanged?.removeListener?.(onStorageChanged); } catch { /* ignore */ }
      }
    };
    const ensureReal = () => {
      if (isStandby()) return Promise.resolve(null);
      if (isReal()) return Promise.resolve(globalThis.HhrFichaReminders);
      if (!pending) {
        pending = Promise.resolve(loadBundle())
          .then(() => (!isStandby() && isReal() ? globalThis.HhrFichaReminders : null))
          .finally(() => { pending = null; });
      }
      return pending;
    };
    const onStorageChanged = (changes, areaName) => {
      if (!isOwned() || isStandby()) { stopBackground(); return; }
      if (areaName !== 'local' || !changes?.[STORE_KEY] || !hasReminders(changes[STORE_KEY].newValue)) return;
      stopBackground();
      void ensureReal().then(real => { if (!isStandby()) real?.check?.(); });
    };
    let proxy = null;
    if (!globalThis.HhrFichaReminders) {
      proxy = Object.freeze({
        __lazy: true,
        open: place => (isStandby() ? Promise.resolve(null) : ensureReal().then(real => (isStandby() ? null : real?.open?.(place)))),
        check: () => (isStandby() ? Promise.resolve(null) : ensureReal().then(real => (isStandby() ? null : real?.check?.()))),
        dispose: () => { stopBackground(); if (globalThis.HhrFichaReminders === proxy) delete globalThis.HhrFichaReminders; },
      });
      globalThis.HhrFichaReminders = proxy;
    }
    const armBackground = () => {
      if (isReal() || !isOwned() || isStandby()) return;
      stopBackground();
      if (!listening && chromeApi?.storage?.onChanged?.addListener) {
        try { chromeApi.storage.onChanged.addListener(onStorageChanged); listening = true; } catch { /* ignore */ }
      }
      timer = window.setTimeout(async () => {
        timer = 0;
        if (!isOwned() || isReal() || isStandby()) return;
        try {
          const bag = await chromeApi?.storage?.local?.get?.(STORE_KEY);
          if (!isOwned() || isReal() || isStandby() || !hasReminders(bag?.[STORE_KEY])) return;
          stopBackground();
          const real = await ensureReal();
          if (!isStandby()) real?.check?.();
        } catch { /* ignore */ }
      }, 2000);
    };
    const dispose = superseded => {
      stopBackground();
      if (proxy && globalThis.HhrFichaReminders === proxy) delete globalThis.HhrFichaReminders;
      else if (isReal()) globalThis.HhrFichaReminders.dispose?.(superseded);
    };
    return { armBackground, stopBackground, dispose };
  };

  /** Fetches the active patient's header metadata and builds the request-forms view. */
  const createPatientHeaderReader = ({ sendMessage, runtimeMessages }) => async encId => {
    const response = await sendMessage({ type: runtimeMessages.PATIENT_HEADER_REQUEST, encId });
    if (!response || response.error) {
      return {
        error: (response && response.error) || 'No se pudo identificar al paciente.',
        errorCode: response?.errorCode, code: response?.code,
        requiresLogin: response?.requiresLogin, state: response?.state, status: response?.status,
      };
    }
    const patient = response.patient || {};
    return {
      patient, actorId: response.actorId,
      view: globalThis.HhrRequestForms?.buildPatientView(patient, patient.formattedRun) || null,
    };
  };

  /** Reconciles an open Centro HHR modal when the clinician switches patient episode. */
  const reconcileModalForRoute = ({ modal, expectedEncounterId, getClinicalGuard, showPageNotice, closeModal }) => {
    if (!modal || modal.dataset.routeIndependent === 'true' || modal.dataset.encounterId === expectedEncounterId) return;
    if (typeof modal.__hhrDismiss === 'function') {
      const guard = getClinicalGuard(modal);
      if (guard.dirty.size) {
        showPageNotice(
          'El episodio cambió. Los datos sin guardar se descartaron para evitar asociarlos al paciente equivocado.',
          { title: 'Cambio de paciente' }
        );
      }
      modal.__hhrDocumentPreview?.dispose();
      modal.__hhrPanel?.dispose();
    }
    closeModal(true);
  };

  /** Syncs the theme selector inside an open Centro HHR settings modal. */
  const syncSettingsModalTheme = (modalId, theme) => {
    const rootEl = document.getElementById(modalId);
    if (!rootEl) return;
    rootEl.dataset.fichaTheme = theme;
    const picker = rootEl.querySelector('#hhr-setting-ficha-theme');
    const visualsOff = theme === 'off';
    if (picker) { if (!visualsOff) picker.value = theme; picker.disabled = visualsOff; }
    const status = rootEl.querySelector('[data-ficha-theme-status]');
    if (status) {
      status.textContent = visualsOff ? 'Cambios visuales apagados desde el botón ON/OFF de la barra principal.' : '';
    }
  };

  /** Creates lazy singleton accessors for discharge, medication, connection, and transition guard runtimes. */
  const createLazyRuntimeAdapters = ({
    documentRef, windowRef, helper, runtimeMessages, sendMessage, normalizedText,
    currentRouteEncounterId, requestPageConfirmation, showPageNotice,
    setLiveRegion, createFeedbackModal, operationsBarId, isAdminSession = () => false,
  }) => {
    let dischargeActions = null, medicationActions = null, connectionCenterRuntime = null;
    let initialDischargeRun = '';
    const getClinicalGuard = modal => {
      if (!modal) return { dirty: new Set(), pending: new Set(), uncertain: new Set(), confirming: false };
      return (modal.__hhrClinicalGuard ||= {
        dirty: new Set(), pending: new Set(), uncertain: new Set(), confirming: false,
      });
    };
    const runClinicalTransition = (modal, action) => {
      const guard = getClinicalGuard(modal);
      if (guard.pending.size) {
        showPageNotice('Espera a que la operación termine antes de cambiar de módulo.', { title: 'Operación en curso' });
        return false;
      }
      if (guard.dirty.size) {
        if (guard.confirming) return false;
        guard.confirming = true;
        void requestPageConfirmation({
          title: 'Cambios sin guardar',
          message: 'Hay cambios sin guardar. ¿Quieres descartarlos y continuar?',
          confirmLabel: 'Descartar y continuar',
        }).then(confirmed => {
          guard.confirming = false;
          if (!confirmed || guard.pending.size) return;
          guard.dirty.clear();
          if (modal.isConnected) action();
        });
        return false;
      }
      action();
      return true;
    };
    const ensureDischargeActions = () => (dischargeActions ||= globalThis.HhrDischargeActionsRuntime?.create({
      documentRef, windowRef, cryptoApi: typeof crypto !== 'undefined' ? crypto : null,
      normalizedText, resolveEncounterId: value => helper.resolveEncounterId(value),
      showPageNotice, sendMessage, runtimeMessages, initialPatientRun: initialDischargeRun,
    }) || null);
    const ensureMedicationActions = () => (medicationActions ||= globalThis.HhrMedicationActionsRuntime?.create({
      documentRef, normalizedText, currentRouteEncounterId, createFeedbackModal, sendMessage, runtimeMessages,
    }) || null);
    const ensureConnectionCenter = () => {
      if (connectionCenterRuntime) return connectionCenterRuntime;
      const owner = globalThis.HhrConnectionCenterRuntime;
      if (typeof owner?.create !== 'function') {
        throw new Error('No se pudo inicializar el runtime de conexiones HHR.');
      }
      connectionCenterRuntime = owner.create({
        documentRef, windowRef, runtimeMessages, sendMessage, setLiveRegion,
        connectionInitials: globalThis.HhrConnectionLabels.initials,
        connectionTimeLabel: globalThis.HhrConnectionLabels.timeLabel,
        operationsBarId,
        isAdminSession,
      });
      return connectionCenterRuntime;
    };
    return {
      getClinicalGuard,
      runClinicalTransition,
      ensureDischargeActions,
      ensureMedicationActions,
      ensureConnectionCenter,
      hasDischargeActions: () => Boolean(dischargeActions),
      setInitialDischargeRun: run => { initialDischargeRun = run; },
      invalidateConnectionCenter: rootEl => connectionCenterRuntime?.invalidateConnectionState(rootEl),
      disposeMenuActions: () => { medicationActions = null; dischargeActions?.dispose?.(); dischargeActions = null; },
      disposeConnectionCenter: () => connectionCenterRuntime?.dispose(),
    };
  };

  /** Single-flight lazy loader and opener for the Centro HHR modal bundle. */
  const createCenterBundleGate = ({
    centerBundleContract, sendMessage, runtimeMessages, isOwned,
    initCenterBundle, currentRouteEncounterId, showPageNotice, ensureAdminSession = null,
  }) => {
    let bundlePromise = null;
    let pendingOpenSeq = 0;
    const ensureCenterBundle = () => {
      if (centerBundleContract.isLoaded(globalThis)) return Promise.resolve(initCenterBundle());
      if (!bundlePromise) {
        bundlePromise = sendMessage({ type: runtimeMessages.LOAD_CENTER_BUNDLE })
          .then(result => {
            if (!result?.ok || !centerBundleContract.isLoaded(globalThis)) {
              throw new Error(result?.error || 'No se pudo cargar Centro HHR. Recarga la pestaña.');
            }
            if (!isOwned()) return null;
            return initCenterBundle();
          })
          .catch(error => { bundlePromise = null; throw error; });
      }
      return bundlePromise;
    };
    const openCenterModule = (module, encId, trigger, flow) => {
      const seq = ++pendingOpenSeq;
      const syncAdmin = typeof ensureAdminSession === 'function' ? ensureAdminSession() : null;
      const openNow = bundle => {
        if (!isOwned() || seq !== pendingOpenSeq || !bundle) return;
        if (/^\/auth(?:\/|$)/i.test(window.location.pathname) || (encId && encId !== currentRouteEncounterId())) return;
        bundle.centerShellRuntime.openCenterModule(module, encId, trigger, flow);
      };
      if (centerBundleContract.isLoaded(globalThis) && !syncAdmin) {
        initCenterBundle().centerShellRuntime.openCenterModule(module, encId, trigger, flow);
        return;
      }
      void Promise.all([ensureCenterBundle(), Promise.resolve(syncAdmin).catch(() => false)])
        .then(([bundle]) => openNow(bundle))
        .catch(error => {
          if (!isOwned() || seq !== pendingOpenSeq) return;
          showPageNotice(error?.message || 'No se pudo cargar Centro HHR.', { title: 'Centro HHR', error: true });
        });
    };
    const cancelPendingOpen = () => { pendingOpenSeq += 1; };
    return { ensureCenterBundle, openCenterModule, cancelPendingOpen };
  };

  /** Batches worklist DOM mutation records on a microtask per route. */
  const createWorklistRefreshQueue = ({ isOwned, isAuthRoute, needsWorklist, ensureWorklistBundle, getPresentation }) => {
    let queued = false, pendingRecords = [], pendingPath = '';
    const flush = (pathname = window.location.pathname) => {
      queued = false;
      const batch = pendingRecords;
      const samePath = pendingPath === pathname;
      pendingRecords = [];
      pendingPath = pathname;
      if (!isOwned() || isAuthRoute(pathname)) return;
      if (needsWorklist(pathname)) void ensureWorklistBundle();
      getPresentation()?.refresh(pathname, samePath ? batch : undefined);
    };
    const schedule = (pathname, records, immediate) => {
      if (!getPresentation() && !needsWorklist(pathname)) return;
      if (pendingPath && pendingPath !== pathname) pendingRecords = [];
      pendingPath = pathname;
      for (let i = 0; i < records.length; i += 1) pendingRecords.push(records[i]);
      if (immediate) { flush(pathname); return; }
      if (!queued) { queued = true; queueMicrotask(() => { if (queued) flush(window.location.pathname); }); }
    };
    const takePending = pathname => {
      queued = false;
      const batch = pendingPath === pathname ? pendingRecords : [];
      pendingRecords = [];
      pendingPath = pathname;
      return batch;
    };
    const reset = () => { queued = false; pendingRecords = []; };
    return { flush, schedule, takePending, reset };
  };

  /** Single-flight hydration and live revocation sync for session-only admin privilege (DEC-211). */
  const createAdminSessionSync = ({
    chromeApi, runtimeMessages, sendMessage, isOwned, isOff,
    operationsBarId, modalId, getOperationsBarRuntime, getCenterBundle, currentRouteEncounterId, onAdminChange,
  }) => {
    const isAdminSession = () => Boolean(globalThis.HhrFichaPolicy?.isAdminSession?.());
    let hydrated = false, pending = null;
    const ensureAdminSession = () => {
      if (hydrated || !runtimeMessages.EXTENSION_POLICY_STATUS || !chromeApi.runtime?.id) return null;
      if (!pending) {
        pending = sendMessage({ type: runtimeMessages.EXTENSION_POLICY_STATUS })
          .then(res => {
            if (isOwned() && res && !res.error) {
              hydrated = true;
              globalThis.HhrFichaPolicy?.setAdminSession?.(res.adminSession === true);
            }
            return isAdminSession();
          })
          .catch(() => false)
          .finally(() => { pending = null; });
      }
      return pending;
    };
    const onPush = value => {
      hydrated = true;
      globalThis.HhrFichaPolicy?.setAdminSession?.(value === true);
    };
    const stop = globalThis.HhrFichaPolicy?.observeAdminSession?.(isAdmin => {
      if (!isOwned()) return;
      onAdminChange?.(isAdmin);
      const bar = document.getElementById(operationsBarId);
      const opsBar = getOperationsBarRuntime?.();
      if (bar && opsBar) {
        opsBar.syncPolicyVisibility?.(bar);
        if (isAdmin && !isOff()) opsBar.refreshReleaseNotice?.(bar);
      }
      const modal = document.getElementById(modalId);
      if (!modal?.isConnected) return;
      if (!isAdmin && modal.dataset.activeModule === 'settings') {
        getCenterBundle?.()?.centerShellRuntime?.switchCenterModule?.(
          modal, '', modal.dataset.selectedEncounterId || currentRouteEncounterId()
        );
      } else {
        const tools = modal.querySelector('.hhr-connection-tools');
        if (tools) tools.hidden = !isAdmin;
      }
    }) || null;
    return { isAdminSession, ensureAdminSession, onPush, stop: () => stop?.() };
  };

  root.HhrPrescriptionContentRuntime = Object.freeze({
    bindChartPrinter, printMenu, receivePrint, createSendMessage, createTabResolver, createRouteLoader, bindTabPreload,
    bindWorklistInteractions, showHandoffConfirmed, hasAccountTrigger, createSummaryRedrawDetector, isRelevantMutation,
    createLazySpeedTiming, createStandbyBarController, createLazyDriftWatch, createLazyRemindersProxy,
    createPatientHeaderReader, reconcileModalForRoute, syncSettingsModalTheme,
    createLazyRuntimeAdapters, createCenterBundleGate, createWorklistRefreshQueue, createAdminSessionSync,
  });
})(typeof self !== 'undefined' ? self : globalThis);
