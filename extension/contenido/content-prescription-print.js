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
  const connectionBadgeOwner = globalThis.HhrConnectionBadgeRuntime;
  const centerPrimitivesOwner = globalThis.HhrCenterPrimitives;
  const operationsBarOwner = globalThis.HhrOperationsBarRuntime;
  const runtimeMessages = globalThis.HhrRayenMessageContract &&
    globalThis.HhrRayenMessageContract.types;
  if (
    !helper || !sharedUtils || !centerBundleContract || !ui ||
    !connectionBadgeOwner || !centerPrimitivesOwner ||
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
    let fichaTheme = globalThis.HhrFichaThemes?.cached?.() || null;
    const speedTiming = globalThis.HhrPrescriptionContentRuntime.createLazySpeedTiming(() => globalThis.HhrEloisaSpeed.watch());
    const sendMessage = globalThis.HhrPrescriptionContentRuntime.createSendMessage({
      runtimeMessages, chromeApi: chrome, windowRef: window,
    });
    const readEvolutionNotes = (encId, lookbackDays, options) =>
      sendMessage({ type: runtimeMessages.EVOLUTION_NOTES_REQUEST, encId, lookbackDays, ...(options || {}) });
    let careExecution = globalThis.HhrCareExecution?.create?.() || null;
    const createWorklistPresentation = () => globalThis.HhrNativeWorklistPresentation?.create({
      returnContext: message => chrome.runtime.sendMessage({ ...message, type: runtimeMessages.WORKLIST_RETURN_CONTEXT }),
      fetchWeather: () => chrome.runtime.sendMessage({ type: runtimeMessages.RAPA_NUI_WEATHER }),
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

    let dischargeActions = null, initialDischargeRun = '';
    const ensureDischargeActions = () => (dischargeActions ||= globalThis.HhrDischargeActionsRuntime?.create({
      documentRef: document, windowRef: window, cryptoApi: typeof crypto !== 'undefined' ? crypto : null,
      normalizedText, resolveEncounterId: value => helper.resolveEncounterId(value),
      showPageNotice, sendMessage, runtimeMessages, initialPatientRun: initialDischargeRun,
    }) || null);

    let medicationActions = null;
    const ensureMedicationActions = () => (medicationActions ||= globalThis.HhrMedicationActionsRuntime?.create({
      documentRef: document, normalizedText, currentRouteEncounterId, createFeedbackModal, sendMessage, runtimeMessages,
    }) || null);
    const disposeMenuActions = () => {
      medicationActions = null;
      dischargeActions?.dispose?.();
      dischargeActions = null;
    };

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

    const onRuntimeMessage = (message, _sender, sendResponse) => {
      if (message?.type === 'HHR_PRINT_IN_FICHA') {
        sendResponse({ok:active && uiLifecycle.owns() && globalThis.HhrPrescriptionContentRuntime.receivePrint(message, _sender)});
        return;
      }
      if (message?.type === 'RAYEN_NURSING_HANDOFF_CONFIRMED') {
        globalThis.HhrPrescriptionContentRuntime.showHandoffConfirmed(message, _sender);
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

    const fetchPatientHeaderView = globalThis.HhrPrescriptionContentRuntime.createPatientHeaderReader({
      sendMessage, runtimeMessages,
    });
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
    const ensureMenuActionsBundle = () => (globalThis.HhrDischargeActionsRuntime && globalThis.HhrMedicationActionsRuntime
      ? Promise.resolve(true)
      : loadDeferredRoute('menu-actions', () => Boolean(globalThis.HhrDischargeActionsRuntime && globalThis.HhrMedicationActionsRuntime)));
    const ensureCareExecutionBundle = () => (careExecution || globalThis.HhrCareExecution
      ? Promise.resolve(careExecution ||= globalThis.HhrCareExecution?.create?.() || null)
      : loadDeferredRoute('care-execution', () => (careExecution ||= globalThis.HhrCareExecution?.create?.() || null)));
    const ensureFichaView = () => (fichaTheme === 'off'
      ? Promise.resolve(null)
      : fichaView || initFichaView()
        ? Promise.resolve(fichaView)
        : loadDeferredRoute('ficha-view', initFichaView));
    const ensureTabBundle = name => {
      const bundle = centerBundleContract.getBundle(name);
      if (!bundle || !fichaView || fichaTheme === 'off') return Promise.resolve(false);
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
      return loadDeferredRoute('worklist', () => {
        if (fichaTheme === 'off' || !globalThis.HhrNativeWorklistPresentation) return null;
        worklistPresentation ||= createWorklistPresentation();
        if (document.body) flushWorklist(window.location.pathname);
        return worklistPresentation;
      });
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
          if (/^\/auth(?:\/|$)/i.test(window.location.pathname) || (encId && encId !== currentRouteEncounterId())) return;
          bundle.centerShellRuntime.openCenterModule(module, encId, trigger, flow);
        })
        .catch(error => {
          if (!active || !uiLifecycle.owns() || seq !== pendingOpenSeq) return;
          showPageNotice(error?.message || 'No se pudo cargar Centro HHR.', { title: 'Centro HHR', error: true });
        });
    };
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
      isOriginalMode: () => fichaTheme === 'off',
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
      if (encId && !fichaView && fichaTheme !== 'off') void ensureFichaView();
      if (fichaView || !encId) uiLifecycle.takeFicha();
      if (fichaView) {
        if (fichaTheme !== 'off') {
          if (window.location.hash.startsWith('#hhr-ultima-publicacion')) void ensureTabBundle('ficha-history');
          const activeTab = document.querySelector(globalThis.HhrEloisaMap.select.chartTab + '[aria-selected="true"]') ||
            [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].find(tabBundleFor);
          const tabBundle = tabBundleFor(activeTab);
          if (tabBundle) void ensureTabBundle(tabBundle);
          if (encId && !globalThis.HhrExamRequestPrint) {
            const examSection = document.getElementById('diagnosisTestEntrySection');
            if (examSection && examSection.querySelectorAll('tbody tr').length >= 2) void ensureTabBundle('exam-request-print');
          }
        }
        fichaView.evolutions.refresh(encId, fichaTheme, page, prepareColumns => {
          if (fichaTheme !== null) fichaView.nativePresentation.refresh(encId, fichaTheme, prepareColumns);
        });
        if (fichaTheme !== 'off') (fichaView.historyNavigation || ensureHistoryNavigation())?.refresh(encId);
        fichaView.patientSwitcher?.refresh(encId, fichaTheme === 'compact' && Boolean(encId));
      }
      if (needsWorklist(window.location.pathname)) void ensureWorklistBundle();
      worklistQueued = false;
      const pendingBatch = pendingWorklistPath === window.location.pathname ? pendingWorklistRecords : [];
      pendingWorklistRecords = [];
      pendingWorklistPath = window.location.pathname;
      worklistPresentation?.refresh(window.location.pathname, resized ? undefined : pendingBatch);
      const onCareExecution = globalThis.HhrEloisaMap.dashboardView(window.location.pathname) === 'care-execution';
      if (onCareExecution && fichaTheme === 'compact' && !careExecution) void ensureCareExecutionBundle();
      careExecution?.refresh(page, { pathname: window.location.pathname, compact: fichaTheme === 'compact' });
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
      const existing = document.getElementById(BUTTON_ID);
      const existingIndications = document.getElementById(INDICATIONS_BUTTON_ID);
      const expectedEncounterId = encId || '';
      const modal = document.getElementById(MODAL_ID);
      globalThis.HhrPrescriptionContentRuntime.reconcileModalForRoute({
        modal, expectedEncounterId, getClinicalGuard, showPageNotice, closeModal,
        freezeModal: node => clinicalWriteClientRuntime?.freezeClinicalModalForEncounterChange(node),
      });
      if (modal?.isConnected) globalThis.HhrCenterPatientContext?.refreshRoute(modal, encId);
      if (fichaTheme === 'off') {
        ensureOperationsBar(encId);
        existing?.remove();
        existingIndications?.remove();
        document.documentElement.setAttribute('data-hhr-prescription-print-state', encId ? 'ready' : 'operations-ready');
        return;
      }
      const hasOpenMenu = Boolean(document.querySelector('[role="menu"],.MuiMenu-list,[class*="MuiMenu-paper"],[class*="MuiPopover-paper"]'));
      if (stale) present();
      ensureOperationsBar(encId);
      if (hasOpenMenu) {
        if (!globalThis.HhrDischargeActionsRuntime || !globalThis.HhrMedicationActionsRuntime) {
          void ensureMenuActionsBundle();
        } else {
          const nursingContext = helper.isNursingRouteUrl(window.location.href) || ensureMedicationActions().hasVisibleNursingRole();
          const actions = ensureDischargeActions();
          actions.ensureCorrectedDischargePrintItems();
          actions.ensureNursingMedicalEpicrisisPrintItem(nursingContext);
          actions.ensureNursingIndicationsPrintItem(true);
        }
      }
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
      if (fichaTheme === 'off') { standbyBar.sync(); return; }
      schedulePresentation();
      if (scheduled) return;
      scheduled = window.setTimeout(() => {
        scheduled = 0;
        if (!active || !uiLifecycle.owns()) return;
        ensureButton();
      }, 80);
    };
    let barPosFrame = 0;
    let worklistQueued = false;
    let pendingWorklistRecords = [];
    let pendingWorklistPath = '';
    const flushWorklist = (pathname = window.location.pathname) => {
      worklistQueued = false;
      const batch = pendingWorklistRecords;
      const samePath = pendingWorklistPath === pathname;
      pendingWorklistRecords = [];
      pendingWorklistPath = pathname;
      if (!active || !uiLifecycle.owns() || isAuthRoute(pathname)) return;
      if (needsWorklist(pathname)) void ensureWorklistBundle();
      worklistPresentation?.refresh(pathname, samePath ? batch : undefined);
    };
    const scheduleWorklistRefresh = (pathname, records, immediate) => {
      if (!worklistPresentation && !needsWorklist(pathname)) return;
      if (pendingWorklistPath && pendingWorklistPath !== pathname) pendingWorklistRecords = [];
      pendingWorklistPath = pathname;
      for (let i = 0; i < records.length; i += 1) pendingWorklistRecords.push(records[i]);
      if (immediate) { flushWorklist(pathname); return; }
      if (!worklistQueued) {
        worklistQueued = true;
        queueMicrotask(() => { if (worklistQueued) flushWorklist(window.location.pathname); });
      }
    };
    const { hasAccountTrigger, isRelevantMutation } = globalThis.HhrPrescriptionContentRuntime;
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

    const redrawsSummary = globalThis.HhrPrescriptionContentRuntime.createSummaryRedrawDetector(
      globalThis.HhrEloisaMap.select
    );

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
          relevant.some(record => redrawsSummary(record, watched))) {
        lateFrame.unobserve(watched); lateFrame.observe(watched); rearmed = true;
      }
      if (relevant.every(record => record.attributeName === 'aria-busy')) {
        if (document.querySelector('[data-hhr-ficha-sections]')) scheduleEnsureButton();
        return;
      }
      if (needsWorklist(pathname)) void ensureWorklistBundle();
      scheduleWorklistRefresh(pathname, relevant, !sameRoute);
      if (!document.hidden) {
        const opsBar = document.getElementById(OPERATIONS_BAR_ID);
        const opsHeaderLive = Boolean(document.querySelector('header[data-hhr-ops-header]'));
        if (hasAccountTrigger() && !opsHeaderLive) {
          if (barPosFrame) { cancelAnimationFrame(barPosFrame); barPosFrame = 0; }
          flushOperationsBarPosition();
        } else if (!barPosFrame && (!opsBar || globalThis.HhrEloisaMap.isWorklist(pathname) ||
            opsBar.hasAttribute('data-hhr-ops-awaiting-layout') ||
            opsBar.dataset.hhrOpsSlot !== 'appbar' || !opsHeaderLive)) {
          barPosFrame = requestAnimationFrame(flushOperationsBarPosition);
        }
      }
      if (relevant.some(isRelevantMutation)) scheduleEnsureButton();
    };
    let watchText = () => {}, fullEvents = null, watchMode = '';
    const standbyBar = globalThis.HhrPrescriptionContentRuntime.createStandbyBarController({
      hub: globalThis.HhrDomObserverHub, barId: OPERATIONS_BAR_ID, isAuthRoute,
      isStandby: () => active && uiLifecycle.owns() && fichaTheme === 'off', syncBar: ensureButton,
    });
    const onWarmupSignal = event => {
      if (!active || !uiLifecycle.owns() || event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.type !== 'HHR_ENCOUNTER_SYNC_OK' || fichaTheme === 'off') return;
      const encId = String(event.data.encId || '');
      if (encId && encId === currentRouteEncounterId()) {
        if (fichaView) fichaView.evolutions?.warm?.(encId); else void ensureFichaView();
      }
    };
    const driftWatch = globalThis.HhrPrescriptionContentRuntime.createLazyDriftWatch({
      windowRef: window, extensionVersion: uiLifecycle.version, isOwned: () => active && uiLifecycle.owns(),
      loadBundle: () => sendMessage({ type: runtimeMessages.LOAD_CENTER_BUNDLE, bundle: 'eloisa-drift' }),
      sendReport: report => sendMessage({ type: runtimeMessages.ELOISA_DRIFT_REPORT, report }),
    });
    const remindersProxy = globalThis.HhrPrescriptionContentRuntime.createLazyRemindersProxy({
      chromeApi: chrome, isOwned: () => active && uiLifecycle.owns(),
      loadBundle: () => sendMessage({ type: runtimeMessages.LOAD_CENTER_BUNDLE, bundle: 'reminders' }),
    });
    const syncWatchMode = standby => {
      const next = standby ? 'standby' : 'full';
      if (watchMode === next) return;
      watchMode = next;
      globalThis.HhrFichaExperienceLifecycle?.setActive(!standby);
      globalThis.HhrNursingHandoffPreference?.setActive?.(!standby);
      fullEvents?.abort(); fullEvents = null;
      standbyBar.stop();
      driftWatch.stop();
      watchText = () => {};
      if (standby) {
        speedTiming.stop();
        remindersProxy.stopBackground();
        disposeMenuActions();
        cancelAnimationFrame(presenting); presenting = 0;
        cancelAnimationFrame(barPosFrame); barPosFrame = 0;
        window.clearTimeout(scheduled); scheduled = 0;
        lateFrame?.disconnect(); watched = null;
        standbyBar.start();
        return;
      }
      speedTiming.ensure();
      remindersProxy.armBackground();
      fullEvents = new AbortController();
      const modeSignal = fullEvents.signal;
      const rememberRowRun = event => {
        if (dischargeActions) return;
        const row = event.target?.closest?.('tr,[role="row"]');
        const match = row && String(row.textContent || '').match(/RUN\s*:?\s*([0-9.\-Kk]+)/i);
        if (match) initialDischargeRun = match[1].trim();
      };
      document.addEventListener('click', rememberRowRun, { capture: true, passive: true, signal: modeSignal });
      document.addEventListener('focusin', rememberRowRun, { capture: true, passive: true, signal: modeSignal });
      driftWatch.start(modeSignal);
      globalThis.HhrPrescriptionContentRuntime.bindWorklistInteractions({
        signal: modeSignal, uiLifecycle, sendMessage, runtimeMessages, sharedUtils, showPageNotice, isActive: () => active,
      });
      globalThis.HhrPrescriptionContentRuntime.bindChartPrinter({ signal: modeSignal, uiLifecycle, openCenterModule });
      watchText = uiLifecycle.watchFicha({
        hub: globalThis.HhrDomObserverHub, signal: modeSignal, refresh: scheduleEnsureButton,
        resize: () => { resized = true; scheduleEnsureButton(); },
        observe: records => globalThis.HhrExtensionCost.page.measure(() => onMutations(records)),
      });
      globalThis.HhrPrescriptionContentRuntime.bindTabPreload({
        document, signal: modeSignal, selector: '[data-hhr-reading="vital-history"], #hhr-summary-new-evolution, .hhr-evo-entry',
        bundleFor: () => active && !referenceReady && fichaTheme === 'compact' && fichaView ? 'ficha-reference' : null,
        load: prepareReference,
      });
      globalThis.HhrPrescriptionContentRuntime.bindTabPreload({
        document, signal: modeSignal, load: ensureTabBundle,
        bundleFor: tab => active && uiLifecycle.owns() && fichaView && tabBundleFor(tab),
      });
      window.addEventListener('message', onWarmupSignal, { signal: modeSignal });
    };
    syncWatchMode(fichaTheme === 'off');
    const stopTheme = globalThis.HhrFichaThemes.observe(theme => {
      const previous = fichaTheme;
      fichaTheme = theme;
      globalThis.HhrFichaLoadingStage?.live?.syncDashboard?.(theme);
      if (theme === 'off') {
        worklistPresentation?.dispose(); worklistPresentation = null;
        fichaView?.historyNavigation?.dispose?.();
        globalThis.HhrExamRequestPrint?.dispose?.();
        if (previous && previous !== 'off') { if (fichaView) present(); else careExecution?.clear(); }
        syncWatchMode(true);
      } else {
        syncWatchMode(false);
        if (globalThis.HhrNativeWorklistPresentation) worklistPresentation ||= createWorklistPresentation();
        else if (globalThis.HhrEloisaMap.isWorklist(window.location.pathname)) void ensureWorklistBundle();
      }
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
        () => { worklistQueued = false; pendingWorklistRecords = []; },
        () => { while (startupTimers.length) window.clearTimeout(startupTimers.pop()); },
        () => lateFrame?.disconnect(),
        () => fullEvents?.abort(), standbyBar.stop,
        () => events.abort(), () => window.clearTimeout(scheduled),
        () => chrome.runtime.onMessage?.removeListener?.(onRuntimeMessage),
        () => connectionCenterRuntime?.dispose(), () => connectionBadgeRuntime.dispose(), driftWatch.stop,
        stopTheme,
        () => globalThis.HhrFichaExperienceLifecycle?.setActive(false),
        () => globalThis.HhrNursingHandoffPreference?.setActive?.(false, { keepMarks: superseded }),
        () => fichaView?.evolutions.dispose(superseded),
        () => remindersProxy.dispose(superseded),
        () => [globalThis.HhrFichaDrafts, globalThis.HhrFichaPatientBar, globalThis.HhrFichaNews,
          globalThis.HhrFichaFolds, globalThis.HhrFichaDischarge,
          globalThis.HhrFichaDialogs, globalThis.HhrFichaPrescriptionDialog, globalThis.HhrExamRequestPrint,
          globalThis.HhrNurseTemplatesEntry, globalThis.HhrNursingHandoffDialog]
          .forEach(mod => mod?.dispose?.(superseded)),
        () => { if (!superseded) globalThis.HhrFichaLoadingStage?.live?.dispose?.(); },
        disposeMenuActions,
        () => fichaView?.patientSwitcher?.clear(), () => fichaView?.historyNavigation?.dispose(),
        () => fichaView?.nativePresentation.dispose(superseded ? uiLifecycle.onFichaTakeover : null),
        () => { if (!superseded) careExecution?.clear(); }, () => worklistPresentation?.dispose({ keepMarks:superseded }),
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
    const needsStartupSync = () => {
      if (fichaTheme === 'off') {
        const bar = document.getElementById(OPERATIONS_BAR_ID);
        return !bar?.isConnected || bar.dataset.hhrOpsSlot !== 'appbar';
      }
      if (stale || !document.getElementById(OPERATIONS_BAR_ID)) return true;
      if (helper.resolveEncounterId(window.location.href) && !fichaView) return true;
      return needsWorklist(window.location.pathname);
    };
    if (!isAuthRoute()) {
      if (fichaTheme === 'off') {
        if (previousBar && document.body) ensureOperationsBar(currentRouteEncounterId(), previousBar);
        standbyBar.sync();
      } else {
        const onWorklistRoute = globalThis.HhrEloisaMap.isWorklist(window.location.pathname);
        if (previousBar && document.body) ensureOperationsBar(currentRouteEncounterId(), previousBar);
        else if (onWorklistRoute && document.body && hasAccountTrigger()) ensureOperationsBar(currentRouteEncounterId());
        if (helper.resolveEncounterId(window.location.href)) void ensureFichaView();
        else if (onWorklistRoute) {
          if (worklistPresentation && document.body) flushWorklist(window.location.pathname);
          else void ensureWorklistBundle();
        }
        scheduleEnsureButton();
        [400, 1500].forEach(delay => startupTimers.push(window.setTimeout(() => {
          if (active && uiLifecycle.owns() && !isAuthRoute() && needsStartupSync()) {
            stale = true;
            scheduleEnsureButton();
          }
        }, delay)));
      }
    }
  };
  initialize();
})();
