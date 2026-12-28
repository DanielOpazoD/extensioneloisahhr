/**
 * content-prescription-print.js (ISOLATED world)
 *
 * Orchestrates Ficha Médico page presentation, the floating operations bar, and
 * on-demand loading of the Centro HHR modal bundle (prescriptions, lab, imaging, settings).
 * Clinical writes are delegated to the service worker and shown as synchronized only after
 * a verified read-back succeeds.
 */
(() => {
  'use strict';
  const { tabIds } = globalThis.HhrEloisaMap;

  const helper = globalThis.HhrClinicalFormatters;
  const sharedUtils = globalThis.HhrSharedUtils;
  const centerBundleContract = globalThis.HhrCenterBundleContract;
  const ui = globalThis.HhrUI;
  const dischargeActionsOwner = globalThis.HhrDischargeActionsRuntime;
  const medicationActionsOwner = globalThis.HhrMedicationActionsRuntime;
  const connectionBadgeOwner = globalThis.HhrConnectionBadgeRuntime;
  const centerPrimitivesOwner = globalThis.HhrCenterPrimitives;
  const operationsBarOwner = globalThis.HhrOperationsBarRuntime;
  const runtimeMessages = globalThis.HhrRayenMessageContract &&
    globalThis.HhrRayenMessageContract.types;
  if (
    !helper || !sharedUtils || !centerBundleContract || !ui || !dischargeActionsOwner ||
    !medicationActionsOwner || !connectionBadgeOwner || !centerPrimitivesOwner ||
    !operationsBarOwner || !runtimeMessages || !globalThis.HhrPrescriptionContentRuntime ||
    !globalThis.HhrPrescriptionUiLifecycle
  ) return;
  const uiLifecycle = globalThis.HhrPrescriptionUiLifecycle.create(chrome);
  const OPERATIONS_BAR_ID = 'hhr-clinical-operations-bar';
  const initialize = () => {
    const previousBar = document.getElementById(OPERATIONS_BAR_ID);
    if (uiLifecycle.canReuse(previousBar)) return;
    if (!uiLifecycle.preparePrevious()) {
      uiLifecycle.waitForModalClosure(initialize);
      return;
    }
    uiLifecycle.claim();
    globalThis.__hhrPrescriptionPrintInjected = true;
    let active = true;
    const events = new AbortController();
    const { signal } = events;
    const speedTiming = globalThis.HhrEloisaSpeed.watch();
    let fichaTheme = globalThis.HhrFichaThemes?.cached?.() || null;
    const sendMessage = globalThis.HhrPrescriptionContentRuntime.createSendMessage({
      runtimeMessages, chromeApi: chrome, windowRef: window,
    });
    const readEvolutionNotes = (encId, lookbackDays, options) =>
      sendMessage({ type: runtimeMessages.EVOLUTION_NOTES_REQUEST, encId, lookbackDays, ...(options || {}) });
    const careExecution = globalThis.HhrCareExecution.create();
    const createWorklistPresentation = () => globalThis.HhrNativeWorklistPresentation?.create({
      returnContext: message => chrome.runtime.sendMessage({ ...message, type: runtimeMessages.WORKLIST_RETURN_CONTEXT }),
      fetchWeather: () => chrome.runtime.sendMessage({ type: runtimeMessages.RAPA_NUI_WEATHER }),
      readScales: encId => chrome.runtime.sendMessage({ type: runtimeMessages.WORKLIST_SCALES, encId }),
      readLastCudyr: (encId, refresh) => chrome.runtime.sendMessage({ type: runtimeMessages.WORKLIST_CUDYR_LAST, encId, refresh }),
      fetchDailyBirths: () => chrome.runtime.sendMessage({ type: runtimeMessages.DAILY_BIRTHS }),
    });
    let worklistPresentation = createWorklistPresentation();
    let fichaView = null;

    const BUTTON_ID = 'hhr-prescription-print-button';
    const INDICATIONS_BUTTON_ID = 'hhr-indications-print-button';
    const MODAL_ID = 'hhr-prescription-print-modal';
    const NOTICE_HOST_ID = 'hhr-clinical-page-notices';
    const normalizedText = sharedUtils.plain;
    const currentRouteEncounterId = () => helper.resolveEncounterId(window.location.href) || '';

    const setActiveOperationsModule = moduleKey =>
      document.getElementById(OPERATIONS_BAR_ID)?.__hhrUi?.setActive(moduleKey);
    const clearActiveOperationsModule = () => setActiveOperationsModule('');

    const closeModal = (force = false) => {
      const modal = document.getElementById(MODAL_ID);
      if (!modal) return true;
      if (!force && typeof modal.__hhrDismiss === 'function') return modal.__hhrDismiss();
      if (typeof modal.__hhrConnectionDispose === 'function') modal.__hhrConnectionDispose();
      modal.remove();
      clearActiveOperationsModule();
      return true;
    };

    const ensureCenterStylesSync = () => globalThis.HhrCenterStyles?.ensureCenterStyles(document, ui);
    const ensureCenterStylesReady = () => {
      if (globalThis.HhrCenterStyles) {
        ensureCenterStylesSync();
        return;
      }
      return ensureCenterBundle().then(() => ensureCenterStylesSync());
    };

    const primitives = centerPrimitivesOwner.create({
      documentRef: document, windowRef: window, modalId: MODAL_ID, noticeHostId: NOTICE_HOST_ID,
      normalizedText, closeModal, ensureCenterStyles: ensureCenterStylesReady, clearActiveOperationsModule,
    });
    const {
      showPageNotice, requestPageConfirmation, attachPatientListFilter, trapModalFocus,
      setLiveRegion, setRouteChangeState, createFeedbackModal,
    } = primitives;

    const unrecognizedViews = { 'Resumen': 'el Resumen', 'Plan de tratamiento': 'el Plan de tratamiento' };
    const onViewUnrecognized = e => {
      const v = unrecognizedViews[e.detail];
      if (!v || !uiLifecycle.owns()) return;
      showPageNotice(`La vista Compacta no reconoció ${v} de esta ficha y lo muestra como lo dibuja Eloísa.`, { title: 'Vista Compacta', duration: 9000 });
    };
    const onClinicalNotice = e => {
      if (e.detail?.message && uiLifecycle.owns()) showPageNotice(e.detail.message, { title: e.detail.title || 'Centro HHR', error: Boolean(e.detail.error) });
    };
    document.addEventListener('hhr-view-unrecognized', onViewUnrecognized, { signal });
    document.addEventListener('hhr-clinical-notice', onClinicalNotice, { signal });

    document.documentElement.dataset.hhrPrescriptionPrintScript = uiLifecycle.version;
    const driftListener = globalThis.HhrEloisaDriftSkeleton?.installListener({
      extensionVersion: uiLifecycle.version,
      sendReport: report => sendMessage({ type: runtimeMessages.ELOISA_DRIFT_REPORT, report }),
    });

    const onWorklistEdit = async event => {
      const button = event.target.closest?.('button[data-hhr-edit-episode]');
      if (!event.isTrusted || !button || !uiLifecycle.owns() ||
          !/^\/dashboard\/encounter-list-nurse\/?$/.test(location.pathname) ||
          !button.closest('table[data-hhr-compact-worklist]')) return;
      event.stopPropagation();
      if (button.disabled) return;
      button.disabled = true;
      try {
        const result = await sendMessage({
          type: runtimeMessages.WORKLIST_PATIENT_EDIT,
          encId: button.dataset.hhrEditEpisode,
        });
        if (!result?.ok && active) {
          showPageNotice(result?.error || 'No se pudo abrir Gestión de Camas.', { title: 'Modificar paciente', error: true });
        }
      } finally {
        button.disabled = false;
      }
    };
    document.addEventListener('click', onWorklistEdit, { capture:true, signal });

    const onWorklistCopyRun = async event => {
      const button = event.target.closest?.('button[data-hhr-copy-run]');
      const run = button?.dataset.hhrCopyRun;
      if (!event.isTrusted || !uiLifecycle.owns() ||
          !globalThis.HhrEloisaMap.isWorklist(location) ||
          !/^\d{1,9}-[\dK]$/.test(run) || !button.closest('table[data-hhr-compact-worklist]')) return;
      event.stopPropagation();
      try {
        await sharedUtils.copyText(run);
        if (active) showPageNotice('RUN copiado.', { title: 'Portapapeles', duration: 1600 });
      } catch {
        if (active) showPageNotice('No se pudo copiar el RUN.', { title: 'Portapapeles', error: true });
      }
    };
    document.addEventListener('click', onWorklistCopyRun, { capture:true, signal });
    const pendingWorklistPrints = new Set();
    const onWorklistPrint = async event => {
      if (!event.isTrusted || !uiLifecycle.owns() || !globalThis.HhrEloisaMap.isWorklist(location) ||
          !event.target.closest?.('table[data-hhr-compact-worklist] td.hhr-worklist-documents')) return;
      const button = event.target.closest('button[data-hhr-print-document]');
      if (!button) return globalThis.HhrPrescriptionContentRuntime.printMenu(event,signal);
      if (button.disabled || !button.parentElement.validTarget?.()) return;
      const cell = button.closest('td.hhr-worklist-documents'), printer = cell.querySelector('[data-hhr-print-menu]');
      button.parentElement.hidePopover(); printer.focus({preventScroll:true});
      const encId = cell.dataset.hhrWorklistEpisode, documentKind = button.dataset.hhrPrintDocument;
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
        if (!result?.ok && active) {
          showPageNotice(result?.error || 'No se pudo abrir la impresión.', { title: 'Imprimir', error: true });
        }
      } finally {
        pendingWorklistPrints.delete(key);
        printer.removeAttribute('aria-busy');
      }
    };
    document.addEventListener('click', onWorklistPrint, { capture:true, signal });

    let clinicalWriteClientRuntime = null;
    const ensureClinicalWriteClient = () => {
      if (clinicalWriteClientRuntime) return clinicalWriteClientRuntime;
      const owner = globalThis.HhrClinicalWriteClientRuntime;
      if (typeof owner?.create !== 'function') {
        throw new Error('No se pudo inicializar el coordinador de escrituras clínicas HHR.');
      }
      clinicalWriteClientRuntime = owner.create({
        chromeApi: chrome,
        windowRef: window,
        helper,
        runtimeMessages,
        sendMessage,
        requestPageConfirmation,
        showPageNotice,
        setRouteChangeState,
      });
      return clinicalWriteClientRuntime;
    };
    const getClinicalGuard = modal =>
      clinicalWriteClientRuntime?.getClinicalGuard(modal) || { pending: new Set(), dirty: new Set() };

    const {
      ensureCorrectedDischargePrintItems,
      ensureNursingMedicalEpicrisisPrintItem,
      ensureNursingIndicationsPrintItem,
      dispose: disposeDischargeActions,
    } = dischargeActionsOwner.create({
      documentRef: document, windowRef: window, cryptoApi: typeof crypto !== 'undefined' ? crypto : null,
      normalizedText, resolveEncounterId: value => helper.resolveEncounterId(value),
      showPageNotice, sendMessage, runtimeMessages,
    });

    const { hasVisibleNursingRole } = medicationActionsOwner.create({
      documentRef: document,
      normalizedText,
      currentRouteEncounterId,
      createFeedbackModal,
      sendMessage,
      runtimeMessages,
    });

    let latestHealthPushReport = null;
    const healthPushOrdering = globalThis.HhrHealthPushOrderingRuntime.createReceiver();
    const connectionBadgeRuntime = connectionBadgeOwner.create({
      runtimeMessages,
      sendMessage,
      connectionInitials: globalThis.HhrConnectionLabels.initials,
      connectionTimeLabel: globalThis.HhrConnectionLabels.timeLabel,
    });
    let connectionCenterRuntime = null;
    const ensureConnectionCenter = () => {
      if (connectionCenterRuntime) return connectionCenterRuntime;
      const owner = globalThis.HhrConnectionCenterRuntime;
      if (typeof owner?.create !== 'function') {
        throw new Error('No se pudo inicializar el runtime de conexiones HHR.');
      }
      connectionCenterRuntime = owner.create({
        documentRef: document,
        windowRef: window,
        runtimeMessages,
        sendMessage,
        setLiveRegion,
        connectionInitials: globalThis.HhrConnectionLabels.initials,
        connectionTimeLabel: globalThis.HhrConnectionLabels.timeLabel,
        operationsBarId: OPERATIONS_BAR_ID,
      });
      return connectionCenterRuntime;
    };
    const refreshOperationsConnectionBadge = (bar, force = false, knownReport = null) =>
      connectionBadgeRuntime.refreshOperationsConnectionBadge(bar, force, knownReport);
    const renderConnectionCenter = (root, encId) =>
      ensureConnectionCenter().renderConnectionCenter(root, encId);
    const invalidateConnectionState = root => {
      connectionCenterRuntime?.invalidateConnectionState(root);
      connectionBadgeRuntime.invalidateBadge();
    };

    let handoffReceipt = 0;
    const onRuntimeMessage = (message, _sender, sendResponse) => {
      if (message?.type === 'HHR_PRINT_IN_FICHA') {
        sendResponse({ok:active && uiLifecycle.owns() && globalThis.HhrPrescriptionContentRuntime.receivePrint(message, _sender)});
        return;
      }
      if (message?.type === 'RAYEN_NURSING_HANDOFF_CONFIRMED' && _sender.id === chrome.runtime.id &&
          /^[1-9]\d*$/.test(message.episode) && /^\d{4}-\d{2}-\d{2}$/.test(message.date) &&
          ['day', 'night'].includes(message.shift)) {
        const button = document.querySelector(`button[data-hhr-handoff-episode="${message.episode}"]`);
        if (button) {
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
        return;
      }
      if (message?.type === 'RAYEN_EXTENSION_FICHA_UI_PING') {
        sendResponse({ uiReady: Boolean(chrome.runtime?.id && active && uiLifecycle.owns()), uiBuildVersion: uiLifecycle.version });
        return false;
      }
      if (!message || message.type !== 'RAYEN_EXTENSION_HEALTH_PUSH' || !message.report ||
          !healthPushOrdering.accept(message)) return;
      if (message.report.gestionCamas?.status === 'ready' && latestHealthPushReport?.gestionCamas?.status !== 'ready') {
        worklistPresentation?.camasReady?.();
      }
      latestHealthPushReport = message.report;
      const bar = document.getElementById(OPERATIONS_BAR_ID);
      if (bar) void refreshOperationsConnectionBadge(bar, true, message.report);
    };
    chrome.runtime.onMessage?.addListener(onRuntimeMessage);

    const fetchPatientHeaderView = async encId => {
      const response = await sendMessage({ type: runtimeMessages.PATIENT_HEADER_REQUEST, encId });
      if (!response || response.error) {
        return {
          error: (response && response.error) || 'No se pudo identificar al paciente.',
          errorCode: response?.errorCode,
          code: response?.code,
          requiresLogin: response?.requiresLogin,
          state: response?.state,
          status: response?.status,
        };
      }
      const patient = response.patient || {};
      return {
        patient,
        actorId: response.actorId,
        view: globalThis.HhrRequestForms?.buildPatientView(patient, patient.formattedRun) || null,
      };
    };
    const tabBundleFor = globalThis.HhrPrescriptionContentRuntime.createTabResolver(tabIds, normalizedText);
    const ensureHistoryNavigation = () => {
      if (!fichaView || fichaView.historyNavigation || !globalThis.HhrHistoryDateNavigation) return fichaView?.historyNavigation || null;
      return (fichaView.historyNavigation = globalThis.HhrHistoryDateNavigation?.create({
        onNoveltyUnavailable: () => showPageNotice(
          'No se encontró una publicación médica en el historial cargado.', { title: 'Historial' }
        ),
      }) || null);
    };
    const initFichaView = () => {
      if (fichaView || !centerBundleContract.getBundle('ficha-view')?.isLoaded(globalThis)) return fichaView;
      fichaView = {
        evolutions: globalThis.HhrFichaInstruments?.createPresentation(readEvolutionNotes, () => ensureTabBundle('ficha-reference')),
        nativePresentation: globalThis.HhrNativeFichaPresentation?.create(uiLifecycle.takeOverview()),
        patientSwitcher: globalThis.HhrFichaPatientSwitcher?.create({
          readRoster: () => sendMessage({ type: runtimeMessages.HOSPITALIZED_ROSTER_REQUEST }),
        }),
        historyNavigation: null,
      };
      globalThis.HhrFichaDialogs?.setReferenceLoader?.(prepareReference);
      ensureHistoryNavigation();
      globalThis.HhrFichaPatientBar?.useHeader(fetchPatientHeaderView, sendMessage);
      const currentEnc = currentRouteEncounterId();
      if (currentEnc && fichaTheme !== 'off') fichaView.evolutions?.warm?.(currentEnc);
      return fichaView;
    };
    const loadDeferredRoute = globalThis.HhrPrescriptionContentRuntime.createRouteLoader({
      sendMessage, type:runtimeMessages.LOAD_CENTER_BUNDLE,
      owns:() => active && uiLifecycle.owns(), refresh:() => scheduleEnsureButton(),
    });
    const ensureFichaView = () => (fichaView || initFichaView()
      ? Promise.resolve(fichaView)
      : loadDeferredRoute('ficha-view', initFichaView));
    const ensureTabBundle = name => {
      const bundle = centerBundleContract.getBundle(name);
      if (!bundle || !fichaView || (name !== 'ficha-history' && fichaTheme === 'off')) return Promise.resolve(false);
      if (bundle.isLoaded(globalThis)) { if (name === 'ficha-history') ensureHistoryNavigation(); return Promise.resolve(true); }
      return loadDeferredRoute(name, () => {
        if (name === 'ficha-history') ensureHistoryNavigation();
        return bundle.isLoaded(globalThis);
      });
    };
    let referenceReady = false, referencePending = false;
    const prepareReference = () => {
      if (referenceReady) return true;
      if (centerBundleContract.getBundle('ficha-reference')?.isLoaded(globalThis)) {
        referenceReady = true; schedulePresentation(); return true;
      }
      if (!referencePending && active && fichaView && fichaTheme === 'compact') {
        referencePending = true;
        ensureTabBundle('ficha-reference').then(ready => {
          referencePending = false;
          if (!ready || !active || !uiLifecycle.owns()) return;
          referenceReady = true;
          globalThis.HhrFichaDialogs?.scan();
          schedulePresentation();
        });
      }
      return false;
    };
    const ensureWorklistBundle = () => {
      if (fichaTheme === 'off') return Promise.resolve(null);
      if (worklistPresentation) return Promise.resolve(worklistPresentation);
      if (globalThis.HhrNativeWorklistPresentation) return Promise.resolve(worklistPresentation = createWorklistPresentation());
      return loadDeferredRoute('worklist',
        () => (fichaTheme !== 'off' && globalThis.HhrNativeWorklistPresentation
          ? (worklistPresentation ||= createWorklistPresentation()) : null));
    };
    initFichaView();

    // Lazy Centro HHR initialization: ~310 KB of modal workflows + 64 KB CSS stay unloaded until first click.
    let centerBundle = null;
    let centerBundlePromise = null;
    let pendingOpenSeq = 0;

    const initCenterBundle = () => {
      if (centerBundle) return centerBundle;
      const centerPanelOwner = globalThis.HhrCenterPanelRuntime;
      if (typeof centerPanelOwner?.createBundle !== 'function') {
        throw new Error('No se pudieron inicializar los módulos de Centro HHR.');
      }
      const writeClient = ensureClinicalWriteClient();
      centerBundle = centerPanelOwner.createBundle({
        modalId: MODAL_ID,
        operationsBarId: OPERATIONS_BAR_ID,
        closeModal,
        ensureStyles: ensureCenterStylesSync,
        getClinicalGuard: writeClient.getClinicalGuard,
        runClinicalTransition: writeClient.runClinicalTransition,
        trapModalFocus,
        currentRouteEncounterId,
        normalizedText,
        sendMessage,
        runtimeMessages,
        helper,
        setLiveRegion,
        attachPatientListFilter,
        fetchPatientHeaderView,
        invalidateConnectionState,
        operationsBarRuntime,
        renderConnectionCenter,
        getFichaTheme: () => fichaTheme,
        speedTiming,
        clearActiveOperationsModule,
        setActiveOperationsModule,
      });
      return centerBundle;
    };

    const ensureCenterBundle = () => {
      if (centerBundle) return Promise.resolve(centerBundle);
      if (centerBundleContract.isLoaded(globalThis)) {
        return Promise.resolve(initCenterBundle());
      }
      if (!centerBundlePromise) {
        centerBundlePromise = sendMessage({ type: runtimeMessages.LOAD_CENTER_BUNDLE })
          .then(result => {
            if (!result?.ok || !centerBundleContract.isLoaded(globalThis)) {
              throw new Error(result?.error || 'No se pudo cargar Centro HHR. Recarga la pestaña.');
            }
            if (!active || !uiLifecycle.owns()) return null;
            return initCenterBundle();
          })
          .catch(error => {
            centerBundlePromise = null;
            throw error;
          });
      }
      return centerBundlePromise;
    };

    const openCenterModule = (module, encId, trigger, flow) => {
      const seq = ++pendingOpenSeq;
      if (centerBundle || centerBundleContract.isLoaded(globalThis)) {
        initCenterBundle().centerShellRuntime.openCenterModule(module, encId, trigger, flow);
        return;
      }
      void ensureCenterBundle()
        .then(bundle => {
          if (!active || !uiLifecycle.owns() || seq !== pendingOpenSeq) return;
          if (module === 'recipes' && encId && encId !== currentRouteEncounterId()) return;
          bundle.centerShellRuntime.openCenterModule(module, encId, trigger, flow);
        })
        .catch(error => {
          if (!active || !uiLifecycle.owns() || seq !== pendingOpenSeq) return;
          showPageNotice(error?.message || 'No se pudo cargar Centro HHR.', { title: 'Centro HHR', error: true });
        });
    };
    globalThis.HhrPrescriptionContentRuntime.bindChartPrinter({ signal, uiLifecycle, openCenterModule });
    const operationsBarRuntime = operationsBarOwner.create({
      documentRef: document,
      windowRef: window,
      chromeApi: chrome,
      ui,
      uiLifecycle,
      operationsBarId: OPERATIONS_BAR_ID,
      runtimeMessages,
      sendMessage,
      openCenterModule,
      refreshOperationsConnectionBadge,
      getLatestHealthPushReport: () => latestHealthPushReport,
      isActive: () => active,
      isWorklistPath: pathname => globalThis.HhrEloisaMap.isWorklist(pathname),
      isLabAvailable: () => Boolean(globalThis.HhrLabViewer || runtimeMessages.LOAD_CENTER_BUNDLE),
      isHeaderReplacementEnabled: () => true,
      fichaThemes: globalThis.HhrFichaThemes,
      shortName: globalThis.HhrConnectionLabels.shortName,
      initials: globalThis.HhrConnectionLabels.initials,
      onAccountActionError: message => showPageNotice(message, { title: 'Cuenta Eloísa', error: true }),
    });
    const { ensureOperationsBar, updateOperationsBarPosition } = operationsBarRuntime;

    let resized = false;
    let stale = true;
    let presenting = 0;
    let watched = null;
    let rearmed = false;
    let presentedRoute;
    const lateFrame = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      rearmed = false;
      if (!active || !stale || !document.body || !uiLifecycle.owns()) return;
      lateFrame.disconnect();
      watched = null;
      present();
    }) : null;
    const leftDrawerLists = globalThis.HhrEloisaMap.select.leftDrawer.split(',')
      .map(s => document.getElementsByClassName(s.trim().slice(1)));
    const needsWorklist = pathname => !worklistPresentation && fichaTheme !== 'off' &&
      (globalThis.HhrEloisaMap.isWorklist(pathname) || leftDrawerLists.some(list => list.length > 0));
    const present = () => globalThis.HhrExtensionCost.page.measure(presentView);
    const presentView = () => {
      watchText();
      presentedRoute = window.location.href;
      stale = false;
      rearmed = false;
      const page = document.querySelector('main');
      if (lateFrame && page !== watched) {
        lateFrame.disconnect();
        watched = page;
        if (page) {
          window.setTimeout(() => {
            if (active && watched === page && page.isConnected) lateFrame.observe(page);
          }, 0);
        }
      }
      const encId = helper.resolveEncounterId(window.location.href);
      if (encId && !fichaView) void ensureFichaView();
      if (fichaView || !encId) uiLifecycle.takeFicha();
      if (fichaView) {
        if (window.location.hash.startsWith('#hhr-ultima-publicacion')) void ensureTabBundle('ficha-history');
        const activeTab = document.querySelector(globalThis.HhrEloisaMap.select.chartTab + '[aria-selected="true"]') ||
          [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].find(tabBundleFor);
        const tabBundle = tabBundleFor(activeTab);
        if (tabBundle) void ensureTabBundle(tabBundle);
        fichaView.evolutions.refresh(encId, fichaTheme, page, prepareColumns => {
          if (fichaTheme !== null) fichaView.nativePresentation.refresh(encId, fichaTheme, prepareColumns);
        });
        (fichaView.historyNavigation || ensureHistoryNavigation())?.refresh(encId);
        fichaView.patientSwitcher?.refresh(encId, fichaTheme === 'compact' && Boolean(encId));
      }
      if (needsWorklist(window.location.pathname)) void ensureWorklistBundle();
      worklistPresentation?.refresh(window.location.pathname, resized ? undefined : []);
      careExecution.refresh(page, { pathname: window.location.pathname, compact: fichaTheme === 'compact' });
      resized = false;
    };
    const schedulePresentation = () => {
      stale = true;
      if (presenting || document.hidden) return;
      presenting = requestAnimationFrame(() => {
        presenting = 0;
        if (active && stale && document.body && uiLifecycle.owns()) present();
      });
    };

    const AUTH_ROUTE_RE = /^\/auth(?:\/|$)/i;
    const isAuthRoute = (pathname = window.location.pathname) => AUTH_ROUTE_RE.test(String(pathname || ''));
    const isNoiseRecord = globalThis.HhrDomObserverHub.isEphemeralNoiseRecord;

    const ensureButton = () => {
      if (!document.body) return;
      if (isAuthRoute()) {
        closeModal(true);
        document.getElementById(OPERATIONS_BAR_ID)?.remove();
        document.documentElement.setAttribute('data-hhr-prescription-print-state', 'auth-idle');
        return;
      }
      const encId = helper.resolveEncounterId(window.location.href);
      const hasOpenMenu = Boolean(document.querySelector('[role="menu"],.MuiMenu-list,[class*="MuiMenu-paper"],[class*="MuiPopover-paper"]'));
      const nursingContext = hasOpenMenu && (helper.isNursingRouteUrl(window.location.href) || hasVisibleNursingRole());
      const existing = document.getElementById(BUTTON_ID);
      const existingIndications = document.getElementById(INDICATIONS_BUTTON_ID);
      const expectedEncounterId = encId || '';
      const modal = document.getElementById(MODAL_ID);
      if (modal && modal.dataset.routeIndependent !== 'true' &&
          modal.dataset.encounterId !== expectedEncounterId) {
        if (modal.dataset.routeStale === 'true') {
          // A clinical write was already in flight when the route changed; keep frozen panel visible.
        } else if (typeof modal.__hhrDismiss === 'function') {
          const guard = getClinicalGuard(modal);
          if (guard.pending.size) {
            clinicalWriteClientRuntime?.freezeClinicalModalForEncounterChange(modal);
          } else {
            if (guard.dirty.size) {
              showPageNotice(
                'El episodio cambió. Los datos sin guardar se descartaron para evitar asociarlos al paciente equivocado.',
                { title: 'Cambio de paciente' }
              );
            }
            if (typeof modal.__hhrConnectionDispose === 'function') {
              modal.__hhrConnectionDispose();
            }
            modal.remove();
          }
        } else {
          closeModal(true);
        }
      }
      if (modal?.isConnected) globalThis.HhrCenterPatientContext?.refreshRoute(modal, encId);
      if (stale) present();
      ensureOperationsBar(encId);
      ensureCorrectedDischargePrintItems();
      ensureNursingMedicalEpicrisisPrintItem(nursingContext);
      ensureNursingIndicationsPrintItem(fichaTheme !== 'off');
      existing?.remove();
      existingIndications?.remove();
      document.documentElement.setAttribute(
        'data-hhr-prescription-print-state', encId ? 'ready' : 'operations-ready'
      );
    };

    let scheduled = 0;
    const scheduleEnsureButton = () => {
      if (!active || !uiLifecycle.owns()) return;
      if (isAuthRoute()) {
        if (document.getElementById(OPERATIONS_BAR_ID) || document.getElementById(MODAL_ID)) ensureButton();
        return;
      }
      schedulePresentation();
      if (scheduled) return;
      scheduled = window.setTimeout(() => {
        scheduled = 0;
        if (!active || !uiLifecycle.owns()) return;
        ensureButton();
      }, 80);
    };

    const stopTheme = globalThis.HhrFichaThemes.observe(theme => {
      fichaTheme = theme;
      globalThis.HhrFichaLoadingStage?.live?.syncDashboard?.(theme);
      if (theme === 'off') { worklistPresentation?.dispose(); worklistPresentation = null; }
      else if (globalThis.HhrNativeWorklistPresentation) worklistPresentation ||= createWorklistPresentation();
      else if (globalThis.HhrEloisaMap.isWorklist(window.location.pathname)) void ensureWorklistBundle();
      const root = document.getElementById(MODAL_ID);
      if (root) {
        root.dataset.fichaTheme = theme;
        const picker = root.querySelector('#hhr-setting-ficha-theme');
        const visualsOff = theme === 'off';
        if (picker) { if (!visualsOff) picker.value = theme; picker.disabled = visualsOff; }
        const status = root.querySelector('[data-ficha-theme-status]');
        if (status) status.textContent = visualsOff ? 'Cambios visuales apagados desde el botón ON/OFF de la barra principal.' : '';
      }
      scheduleEnsureButton();
    });
    let barPosFrame = 0;
    const hasAccountTrigger = () => Boolean(document.querySelector('header.MuiAppBar-root button[aria-controls="menu-appbar"]') ||
      [...document.querySelectorAll('header.MuiAppBar-root button[aria-haspopup], header.MuiAppBar-root button[aria-controls]')].some(
        b => !b.closest('[data-hhr-ops-account-slot], #hhr-clinical-operations-bar') && b.querySelector('.MuiAvatar-root')));
    const flushOperationsBarPosition = () => {
      barPosFrame = 0;
      if (!active || !uiLifecycle.owns() || isAuthRoute()) return;
      const pathname = window.location.pathname;
      const bar = document.getElementById(OPERATIONS_BAR_ID);
      if (!bar && (hasAccountTrigger() || document.querySelector('[data-hhr-worklist-layout]'))) {
        ensureOperationsBar(currentRouteEncounterId()); return;
      }
      if (bar && (globalThis.HhrEloisaMap.isWorklist(pathname) || bar.hasAttribute('data-hhr-ops-awaiting-layout') ||
        (bar.dataset.hhrOpsSlot !== 'appbar' && hasAccountTrigger()))) {
        updateOperationsBarPosition(bar);
      }
    };

    // React can replace a summary card inside an animation frame without resizing main.
    // Re-arm the existing pre-paint pass only for structural inserts. The usual frame
    // still wins when it arrives first, and clears stale so the observer does no work.
    const { cardTitle, summaryActionsMenu } = globalThis.HhrEloisaMap.select;
    const cardParts = 'section[id],.MuiCard-root,.MuiCardHeader-root,.MuiCardContent-root,.MuiGrid-root,' + cardTitle;
    // Nursing can render the round without the medical section rail or its grid markers.
    const summaryGrid = '[data-hhr-round="frame"],[data-hhr-summary-grid],[data-hhr-ficha-summary-grid]';
    const redrawsSummary = record => {
      if (record.type !== 'childList') return false;
      // A new grid has no marks yet. Recognise it by the grid React detached.
      for (const node of record.removedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(summaryGrid) || (record.target === watched && node.querySelector(summaryGrid))) return true;
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue;
        if (node.matches(cardParts) && node.closest(summaryGrid)) return true;
        if (node.matches(summaryActionsMenu) || (node.classList.contains('MuiSpeedDial-root') && node.querySelector(summaryActionsMenu))) return true;
      }
      return false;
    };

    const onMutations = records => {
      if (!active || !uiLifecycle.owns()) return;
      const pathname = window.location.pathname;
      if (isAuthRoute(pathname)) return;
      const sameRoute = presentedRoute === window.location.href;
      const relevant = records.filter(record => !isNoiseRecord(record) && !(sameRoute && uiLifecycle.isLayerUpdate(record)));
      if (!relevant.length) return;
      globalThis.HhrFichaLoadingStage?.live?.onMutations(relevant);
      if (sameRoute && !stale && fichaTheme === 'compact' && watched?.isConnected && !document.hidden &&
          fichaView?.nativePresentation?.refreshTimes?.(relevant)) return;
      if (!rearmed && sameRoute && fichaView && fichaTheme === 'compact' && lateFrame && watched?.isConnected && !document.hidden &&
          relevant.some(redrawsSummary)) {
        lateFrame.unobserve(watched); lateFrame.observe(watched); rearmed = true;
      }
      if (relevant.every(record => record.attributeName === 'aria-busy')) {
        if (document.querySelector('[data-hhr-ficha-sections]')) scheduleEnsureButton();
        return;
      }
      if (needsWorklist(pathname)) void ensureWorklistBundle();
      worklistPresentation?.refresh(pathname, relevant);
      if (!barPosFrame && !document.hidden) barPosFrame = requestAnimationFrame(flushOperationsBarPosition);
      if (relevant.some(record => {
        if (record.type === 'attributes' && ['title', 'datetime'].includes(record.attributeName)) {
          return !!record.target.closest('[data-hhr-reading="vital-time"]');
        }
        if (record.type !== 'characterData') return true;
        const label = record.target.parentElement;
        const presented = '[data-hhr-ficha-summary-card],[data-hhr-reading],[data-hhr-update-label],' +
          '[data-hhr-note-disclosure],[data-hhr-history-timeline] .MuiCardHeader-root';
        if (label?.closest(presented)) return true;
        return label?.matches('.MuiChip-root > .MuiChip-label') &&
          (label.textContent.trim() === 'Nuevo' || label.parentElement.hasAttribute('data-hhr-history-new'));
      })) scheduleEnsureButton();
    };
    const watchText = uiLifecycle.watchFicha({
      hub:globalThis.HhrDomObserverHub, signal, refresh:scheduleEnsureButton,
      resize:() => { resized = true; scheduleEnsureButton(); },
      observe:records => globalThis.HhrExtensionCost.page.measure(() => onMutations(records)),
    });

    globalThis.HhrPrescriptionContentRuntime.bindTabPreload({
      document, signal, selector:'[data-hhr-reading="vital-history"], #hhr-summary-new-evolution, .hhr-evo-entry',
      bundleFor:() => active && !referenceReady && fichaTheme === 'compact' && fichaView ? 'ficha-reference' : null,
      load:prepareReference,
    });
    const onWarmupSignal = event => {
      if (!active || !uiLifecycle.owns() || event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.type !== 'HHR_ENCOUNTER_SYNC_OK' || fichaTheme === 'off') return;
      const encId = String(event.data.encId || '');
      if (encId && encId === currentRouteEncounterId()) {
        if (fichaView) fichaView.evolutions?.warm?.(encId); else void ensureFichaView();
      }
    };
    globalThis.HhrPrescriptionContentRuntime.bindTabPreload({
      document, signal, load:ensureTabBundle,
      bundleFor:tab => active && uiLifecycle.owns() && fichaView && tabBundleFor(tab),
    });
    window.addEventListener('message', onWarmupSignal, { signal });

    const dispose = ({ superseded = false } = {}) => {
      const modal = superseded ? null : document.getElementById(MODAL_ID);
      if (modal) {
        const guard = getClinicalGuard(modal);
        if (guard.pending.size || guard.dirty.size) return false;
      }
      active = false;
      uiLifecycle.runEach([
        stopSupersession, speedTiming.stop, () => cancelAnimationFrame(presenting),
        () => { cancelAnimationFrame(barPosFrame); barPosFrame = 0; },
        () => { while (startupTimers.length) window.clearTimeout(startupTimers.pop()); },
        () => lateFrame?.disconnect(),
        () => events.abort(), () => window.clearTimeout(scheduled),
        () => chrome.runtime.onMessage?.removeListener?.(onRuntimeMessage),
        () => connectionCenterRuntime?.dispose(), () => connectionBadgeRuntime.dispose(), () => driftListener?.dispose(),
        stopTheme,
        () => fichaView?.evolutions.dispose(superseded),
        () => [globalThis.HhrFichaDrafts, globalThis.HhrFichaPatientBar, globalThis.HhrFichaNews,
          globalThis.HhrFichaFolds, globalThis.HhrFichaReminders, globalThis.HhrFichaDischarge,
          globalThis.HhrFichaDialogs, globalThis.HhrFichaPrescriptionDialog, globalThis.HhrExamRequestPrint]
          .forEach(mod => mod?.dispose?.(superseded)),
        () => disposeDischargeActions?.(),
        () => fichaView?.patientSwitcher?.clear(), () => fichaView?.historyNavigation?.dispose(),
        () => fichaView?.nativePresentation.dispose(superseded ? uiLifecycle.onFichaTakeover : null),
        () => { if (!superseded) careExecution.clear(); }, () => worklistPresentation?.dispose({ keepMarks:superseded }),
        () => operationsBarRuntime.dispose({ keepMarks: superseded }),
        () => modal?.__hhrDocumentPreview?.dispose(), () => modal?.__hhrPanel?.dispose(),
        () => superseded ? uiLifecycle.removeOwnBars(OPERATIONS_BAR_ID)
          : [BUTTON_ID, INDICATIONS_BUTTON_ID, OPERATIONS_BAR_ID, MODAL_ID, NOTICE_HOST_ID]
            .forEach(id => document.getElementById(id)?.remove()),
      ]);
      return true;
    };

    const startupTimers = [];
    const runtime = { owner: uiLifecycle, onRuntimeMessage, isActive: () => active, dispose: () => dispose() };
    const stopSupersession = uiLifecycle.watchSupersession(() => dispose({ superseded: true }));
    globalThis.__hhrPrescriptionPrintRuntime = runtime;
    if (!isAuthRoute()) {
      if (previousBar && document.body) ensureOperationsBar(currentRouteEncounterId(), previousBar);
      if (helper.resolveEncounterId(window.location.href)) void ensureFichaView();
      else if (globalThis.HhrEloisaMap.isWorklist(window.location.pathname)) void ensureWorklistBundle();
      scheduleEnsureButton();
      [400, 1500].forEach(delay => startupTimers.push(window.setTimeout(() => {
        if (active && uiLifecycle.owns() && !isAuthRoute()) { stale = true; scheduleEnsureButton(); }
      }, delay)));
    }
  };
  initialize();
})();
