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

  const helper = globalThis.HhrClinicalFormatters;
  const sharedUtils = globalThis.HhrSharedUtils;
  const centerBundleContract = globalThis.HhrCenterBundleContract;
  const ui = globalThis.HhrUI;
  const clinicalWriteClientOwner = globalThis.HhrClinicalWriteClientRuntime;
  const dischargeActionsOwner = globalThis.HhrDischargeActionsRuntime;
  const medicationActionsOwner = globalThis.HhrMedicationActionsRuntime;
  const connectionCenterOwner = globalThis.HhrConnectionCenterRuntime;
  const centerPrimitivesOwner = globalThis.HhrCenterPrimitives;
  const operationsBarOwner = globalThis.HhrOperationsBarRuntime;
  // Imaging interaction contracts (owned by hhr-imaging-center.js):
  // class="hhr-imaging-canvas" role="group" tabindex="0"
  // event.key === 'Enter' || event.key === ' '
  // editor.addEventListener('keydown' -> event.stopPropagation(); restoreCanvasFocus = true;
  // canvas.focus({ preventScroll: true }); overlaysHost.appendChild(editor)
  const runtimeMessages = globalThis.HhrRayenMessageContract &&
    globalThis.HhrRayenMessageContract.types;
  if (
    !helper ||
    !sharedUtils ||
    !centerBundleContract ||
    !ui ||
    !clinicalWriteClientOwner ||
    !dischargeActionsOwner ||
    !medicationActionsOwner ||
    !connectionCenterOwner ||
    !centerPrimitivesOwner ||
    !operationsBarOwner ||
    !runtimeMessages ||
    !globalThis.HhrPrescriptionContentRuntime ||
    !globalThis.HhrPrescriptionUiLifecycle
  ) return;

  const uiLifecycle = globalThis.HhrPrescriptionUiLifecycle.create(chrome);
  const initialize = () => {
    if (!uiLifecycle.preparePrevious()) {
      uiLifecycle.waitForModalClosure(initialize);
      return;
    }
    uiLifecycle.claim();
    globalThis.__hhrPrescriptionPrintInjected = true;
    let active = true;
    const speedTiming = globalThis.HhrEloisaSpeed.watch();
    let fichaTheme = null;
    const sendMessage = globalThis.HhrPrescriptionContentRuntime.createSendMessage({
      runtimeMessages, chromeApi: chrome, windowRef: window,
    });
    const readEvolutionNotes = (encId, lookbackDays) =>
      sendMessage({ type: runtimeMessages.EVOLUTION_NOTES_REQUEST, encId, lookbackDays });
    // Ejecución de cuidados as Eloísa lays it out, in the type of the view: ficha/hhr-care-execution.js.
    const careExecution = globalThis.HhrCareExecution.create();
    const viewSwitch = globalThis.HhrViewSwitch.mount();
    // «Eloísa original» (centro/hhr-view-switch.js) leaves the lists as Eloísa draws them.
    const createWorklistPresentation = () => globalThis.HhrNativeWorklistPresentation?.create({
      returnContext: message => chrome.runtime.sendMessage({ ...message, type: runtimeMessages.WORKLIST_RETURN_CONTEXT }),
      fetchWeather: () => chrome.runtime.sendMessage({ type: runtimeMessages.RAPA_NUI_WEATHER }),
      fetchDailyBirths: () => chrome.runtime.sendMessage({ type: runtimeMessages.DAILY_BIRTHS }),
    });
    let worklistPresentation = createWorklistPresentation();
    let worklistBundlePromise = null;
    let fichaView = null;
    let fichaViewPromise = null;

    const BUTTON_ID = 'hhr-prescription-print-button';
    const INDICATIONS_BUTTON_ID = 'hhr-indications-print-button';
    const OPERATIONS_BAR_ID = 'hhr-clinical-operations-bar';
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
      documentRef: document,
      windowRef: window,
      modalId: MODAL_ID,
      noticeHostId: NOTICE_HOST_ID,
      normalizedText,
      closeModal,
      ensureCenterStyles: ensureCenterStylesReady,
      clearActiveOperationsModule,
    });
    const {
      showPageNotice,
      requestPageConfirmation,
      attachPatientListFilter,
      trapModalFocus,
      setLiveRegion,
      setRouteChangeState,
      createFeedbackModal,
    } = primitives;

    // The compact view reports unrecognized Eloísa views once per patient/view.
    const unrecognizedViews = { 'Resumen': 'el Resumen', 'Plan de tratamiento': 'el Plan de tratamiento' };
    document.addEventListener('hhr-view-unrecognized', event => {
      const view = unrecognizedViews[event.detail];
      if (!view || !uiLifecycle.owns()) return;
      showPageNotice(
        `La vista Compacta no reconoció ${view} de esta ficha y lo muestra como lo dibuja Eloísa. ` +
          'Puede que Eloísa haya cambiado su página.',
        { title: 'Vista Compacta', duration: 9000 }
      );
    });

    document.documentElement.dataset.hhrPrescriptionPrintScript = uiLifecycle.version;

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
    document.addEventListener('click', onWorklistEdit, true);

    const onWorklistCopyRun = async event => {
      const button = event.target.closest?.('button[data-hhr-copy-run]');
      const run = button?.dataset.hhrCopyRun;
      if (!event.isTrusted || !uiLifecycle.owns() ||
          !globalThis.HhrEloisaMap.isWorklist(location) ||
          !/^\d{1,9}-[\dK]$/.test(run) || !button.closest('table[data-hhr-compact-worklist]')) return;
      event.stopPropagation();
      try {
        await navigator.clipboard.writeText(run);
        if (active) showPageNotice('RUN copiado.', { title: 'Portapapeles', duration: 1600 });
      } catch {
        if (active) showPageNotice('No se pudo copiar el RUN.', { title: 'Portapapeles', error: true });
      }
    };
    document.addEventListener('click', onWorklistCopyRun, true);

    const pendingWorklistPrints = new Set();
    const onWorklistPrint = async event => {
      const button = event.target.closest?.('button[data-hhr-print-document]');
      if (!event.isTrusted || !button || button.disabled || !uiLifecycle.owns() ||
          !globalThis.HhrEloisaMap.isWorklist(location) ||
          !button.closest('table[data-hhr-compact-worklist]')) return;
      const cell = button.closest('td.hhr-worklist-documents');
      const encId = cell?.dataset.hhrWorklistEpisode;
      const documentKind = button.dataset.hhrPrintDocument;
      if (!/^[1-9]\d*$/.test(encId) || !['indications', 'prescription'].includes(documentKind)) return;
      event.stopPropagation();
      const key = encId + '/' + documentKind;
      if (pendingWorklistPrints.has(key)) return;
      pendingWorklistPrints.add(key);
      button.setAttribute('aria-busy', 'true');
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
        button.removeAttribute('aria-busy');
      }
    };
    document.addEventListener('click', onWorklistPrint, true);

    const clinicalWriteClientRuntime = clinicalWriteClientOwner.create({
      chromeApi: chrome,
      windowRef: window,
      helper,
      runtimeMessages,
      sendMessage,
      requestPageConfirmation,
      showPageNotice,
      setRouteChangeState,
    });
    const {
      freezeClinicalModalForEncounterChange,
      getClinicalGuard,
      runClinicalTransition,
    } = clinicalWriteClientRuntime;

    const dischargeActionsRuntime = dischargeActionsOwner.create({
      documentRef: document,
      windowRef: window,
      cryptoApi: typeof crypto !== 'undefined' ? crypto : null,
      normalizedText,
      resolveEncounterId: value => helper.resolveEncounterId(value),
      showPageNotice,
      sendMessage,
      runtimeMessages,
    });
    const {
      ensureCorrectedDischargePrintItems,
      ensureNursingMedicalEpicrisisPrintItem,
    } = dischargeActionsRuntime;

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
    const connectionCenterRuntime = connectionCenterOwner.create({
      documentRef: document,
      windowRef: window,
      runtimeMessages,
      sendMessage,
      setLiveRegion,
      connectionInitials: globalThis.HhrConnectionLabels.initials,
      connectionTimeLabel: globalThis.HhrConnectionLabels.timeLabel,
      operationsBarId: OPERATIONS_BAR_ID,
    });
    const {
      renderConnectionCenter,
      refreshOperationsConnectionBadge,
      invalidateConnectionState,
    } = connectionCenterRuntime;

    let handoffReceipt = 0;
    const onRuntimeMessage = (message, _sender, sendResponse) => {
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
        sendMessage({ type: runtimeMessages.EXTENSION_RUNTIME_CONTEXT_REQUEST })
          .then(context => sendResponse({ uiReady: Boolean(context?.runtimeGeneration), uiBuildVersion: uiLifecycle.version }))
          .catch(() => sendResponse({ uiReady: false }));
        return true;
      }
      if (!message || message.type !== 'RAYEN_EXTENSION_HEALTH_PUSH' || !message.report ||
          !healthPushOrdering.accept(message)) return;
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
    const initFichaView = () => {
      if (fichaView || !centerBundleContract.getBundle('ficha-view')?.isLoaded(globalThis)) return fichaView;
      fichaView = {
        evolutions: globalThis.HhrFichaInstruments?.createPresentation(readEvolutionNotes),
        nativePresentation: globalThis.HhrNativeFichaPresentation?.create(),
        patientSwitcher: globalThis.HhrFichaPatientSwitcher?.create({
          readRoster: () => sendMessage({ type: runtimeMessages.HOSPITALIZED_ROSTER_REQUEST }),
        }),
        historyNavigation: globalThis.HhrHistoryDateNavigation?.create({
          onNoveltyUnavailable: () => showPageNotice(
            'No se encontró una publicación médica en el historial cargado.', { title: 'Historial' }
          ),
        }),
      };
      globalThis.HhrFichaPatientBar?.useHeader(fetchPatientHeaderView, sendMessage);
      return fichaView;
    };
    const loadDeferredRoute = (bundle, getPromise, setPromise, onReady) => {
      let promise = getPromise();
      if (!promise) {
        promise = sendMessage({ type: runtimeMessages.LOAD_CENTER_BUNDLE, bundle })
          .then(result => {
            const ready = result?.ok ? onReady() : null;
            if (ready && active && uiLifecycle.owns()) scheduleEnsureButton();
            return ready;
          })
          .catch(() => null)
          .finally(() => setPromise(null));
        setPromise(promise);
      }
      return promise;
    };
    const ensureFichaView = () => (fichaView || initFichaView()
      ? Promise.resolve(fichaView)
      : loadDeferredRoute('ficha-view', () => fichaViewPromise, p => { fichaViewPromise = p; }, initFichaView));
    const ensureWorklistBundle = () => {
      if (fichaTheme === 'off') return Promise.resolve(null);
      if (worklistPresentation) return Promise.resolve(worklistPresentation);
      if (globalThis.HhrNativeWorklistPresentation) return Promise.resolve(worklistPresentation = createWorklistPresentation());
      return loadDeferredRoute('worklist', () => worklistBundlePromise, p => { worklistBundlePromise = p; },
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
      const centerShellOwner = globalThis.HhrCenterShellRuntime;
      const prescriptionCenterOwner = globalThis.HhrPrescriptionCenterRuntime;
      const hospitalizedDocumentsCenterOwner = globalThis.HhrHospitalizedDocumentsCenterRuntime;
      const labCenterOwner = globalThis.HhrLabCenterRuntime;
      const imagingCenterOwner = globalThis.HhrImagingCenterRuntime;
      const labHelper = globalThis.HhrLabViewer;
      const requestForms = globalThis.HhrRequestForms;
      if (
        !centerShellOwner ||
        !prescriptionCenterOwner ||
        !hospitalizedDocumentsCenterOwner ||
        !labCenterOwner ||
        !requestForms
      ) {
        throw new Error('No se pudieron inicializar los módulos de Centro HHR.');
      }

      let createModal;
      let createHospitalizedDocumentsModal;
      const createOperationsCenterModal = (module, encId, returnFocusTarget = null, existingRoot = null, flow) => {
        if (existingRoot && typeof existingRoot.__hhrConnectionDispose === 'function') {
          invalidateConnectionState(existingRoot);
        }
        const focusReturnTarget = existingRoot && existingRoot.__hhrFocusReturnTarget
          ? existingRoot.__hhrFocusReturnTarget
          : returnFocusTarget || document.activeElement;
        const activeModule = ['connection', 'lab', 'imaging', 'home', 'settings'].includes(module) ? module : 'home';
        const root = prepareCenterModalRoot({
          existingRoot,
          activeModule,
          encId,
          focusReturnTarget,
        });
        if (!root) return;
        if (flow === 'results' || flow === 'request') root.dataset.labFlow = flow;
        const renderModule = (targetEncId, selectedFlow) => {
          if (activeModule === 'lab') {
            if (root.dataset.labFlow === 'results') labCenterRuntime.renderLabCenter(root, targetEncId);
            else labCenterRuntime.renderLabRequestView(root, targetEncId);
          } else if (activeModule === 'imaging') {
            if (!imagingCenterRuntime) {
              root.querySelector('.hhr-center-main').innerHTML =
                '<div class="hhr-center-toolbar"><h2 class="hhr-center-heading">Imágenes</h2></div>' +
                '<div class="hhr-center-content"><div class="hhr-rx-error">' +
                'El Centro de Imágenes no quedó cargado. Recarga la extensión y la pestaña.</div></div>';
              return;
            }
            imagingCenterRuntime.renderImagingCenter(root, targetEncId, selectedFlow);
          } else if (activeModule === 'settings') {
            root.dataset.fichaTheme = fichaTheme || '';
            globalThis.HhrCenterSettings?.render({
              root,
              operationsBar: document.getElementById(OPERATIONS_BAR_ID),
              speedTiming,
            });
          } else if (activeModule === 'home') {
            operationsBarRuntime.renderHomeCenter(root, targetEncId);
          } else {
            renderConnectionCenter(root, targetEncId);
          }
        };
        setupCenterPatientContext(root, activeModule, encId, renderModule);
        renderModule(encId);
      };

      const centerShellRuntime = centerShellOwner.create({
        modalId: MODAL_ID,
        closeModal,
        ensureStyles: ensureCenterStylesSync,
        getClinicalGuard,
        runClinicalTransition,
        trapModalFocus,
        currentRouteEncounterId,
        normalizedText,
        sendMessage,
        runtimeMessages,
        openPrescriptionCenter: (...args) => createModal(...args),
        openHospitalizedDocuments: (...args) => createHospitalizedDocumentsModal(...args),
        openOperationsCenter: (...args) => createOperationsCenterModal(...args),
        onCenterDismiss: clearActiveOperationsModule,
        onCenterModuleChange: setActiveOperationsModule,
      });
      const { prepareCenterModalRoot, setupCenterPatientContext } = centerShellRuntime;

      createModal = prescriptionCenterOwner.create({
        helper,
        runtimeMessages,
        currentRouteEncounterId,
        prepareCenterModalRoot,
        runClinicalTransition,
        normalizedText,
        sendMessage,
        setLiveRegion,
        attachPatientListFilter,
        openHospitalizedDocuments: (...args) => createHospitalizedDocumentsModal(...args),
      }).open;
      createHospitalizedDocumentsModal = hospitalizedDocumentsCenterOwner.create({
        helper,
        runtimeMessages,
        prepareCenterModalRoot,
        runClinicalTransition,
        normalizedText,
        sendMessage,
        setLiveRegion,
        attachPatientListFilter,
        openPrescriptionCenter: (...args) => createModal(...args),
      }).open;

      const labCenterRuntime = labCenterOwner.create({
        labHelper,
        labRequestPatient: globalThis.HhrLabRequestPatient,
        requestForms,
        runtimeMessages,
        runClinicalTransition,
        normalizedText,
        sendMessage,
        setLiveRegion,
        fetchPatientHeaderView,
      });

      const imagingCenterRuntime = imagingCenterOwner
        ? imagingCenterOwner.create({
            requestForms,
            runtimeMessages,
            sendMessage,
            setLiveRegion,
            fetchPatientHeaderView,
          })
        : null;

      centerBundle = Object.freeze({ centerShellRuntime });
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
    });
    const { ensureOperationsBar, updateOperationsBarPosition } = operationsBarRuntime;

    let resized = false;
    let stale = true;
    let presenting = 0;
    let watched = null;
    const lateFrame = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (!active || !stale || !document.body || !uiLifecycle.owns()) return;
      lateFrame.disconnect();
      watched = null;
      present();
    }) : null;
    const present = () => globalThis.HhrExtensionCost.page.measure(presentView);
    const presentView = () => {
      watchText();
      stale = false;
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
      if (fichaView) {
        if (fichaTheme !== null) fichaView.nativePresentation.refresh(encId, fichaTheme);
        fichaView.historyNavigation?.refresh(encId);
        fichaView.evolutions.refresh(encId, fichaTheme, page);
        fichaView.patientSwitcher?.refresh(encId, fichaTheme === 'compact' && Boolean(encId));
      }
      const onWorklist = globalThis.HhrEloisaMap.isWorklist(window.location.pathname);
      if ((onWorklist || document.querySelector('.MuiDrawer-anchorLeft')) && fichaTheme !== 'off' && !worklistPresentation) {
        void ensureWorklistBundle();
      }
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

    const ensureButton = () => {
      if (!document.body) return;
      const encId = helper.resolveEncounterId(window.location.href);
      const nursingContext = helper.isNursingRouteUrl(window.location.href) || hasVisibleNursingRole();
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
            freezeClinicalModalForEncounterChange(modal);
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
      existing?.remove();
      existingIndications?.remove();
      document.documentElement.setAttribute(
        'data-hhr-prescription-print-state', encId ? 'ready' : 'operations-ready'
      );
    };

    let scheduled = false;
    const scheduleEnsureButton = () => {
      if (!active || !uiLifecycle.owns()) return;
      schedulePresentation();
      if (scheduled) return;
      scheduled = true;
      window.setTimeout(() => {
        scheduled = false;
        if (!active || !uiLifecycle.owns()) return;
        ensureButton();
      }, 80);
    };

    const stopTheme = globalThis.HhrFichaThemes.observe(theme => {
      fichaTheme = theme;
      if (theme === 'off') { worklistPresentation?.dispose(); worklistPresentation = null; }
      else if (globalThis.HhrNativeWorklistPresentation) worklistPresentation ||= createWorklistPresentation();
      else if (globalThis.HhrEloisaMap.isWorklist(window.location.pathname)) void ensureWorklistBundle();
      const root = document.getElementById(MODAL_ID);
      if (root) {
        root.dataset.fichaTheme = theme;
        const picker = root.querySelector('#hhr-setting-ficha-theme');
        if (picker) { picker.value = theme; picker.disabled = false; }
      }
      scheduleEnsureButton();
    });

    const onMutations = records => {
      if (!active || !uiLifecycle.owns()) return;
      const pathname = window.location.pathname;
      if (records.every(record => record.attributeName === 'aria-busy')) {
        if (document.querySelector('[data-hhr-ficha-sections]')) scheduleEnsureButton();
        return;
      }
      if (!worklistPresentation && fichaTheme !== 'off' &&
          (globalThis.HhrEloisaMap.isWorklist(pathname) || document.querySelector('.MuiDrawer-anchorLeft'))) {
        void ensureWorklistBundle();
      }
      worklistPresentation?.refresh(pathname, records);
      const bar = document.getElementById(OPERATIONS_BAR_ID);
      if (bar && (globalThis.HhrEloisaMap.isWorklist(pathname) || bar.hasAttribute('data-hhr-ops-awaiting-layout'))) {
        updateOperationsBarPosition(bar);
      }
      if (records.some(record => {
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
    const stopDomObserver = globalThis.HhrDomObserverHub.watchTree(
      records => globalThis.HhrExtensionCost.page.measure(() => onMutations(records)),
      { attributes: ['aria-selected', 'hidden', 'aria-busy', 'title', 'datetime'] }
    );

    const textObserver = new MutationObserver(records =>
      globalThis.HhrExtensionCost.page.measure(() => onMutations(records))
    );
    let textRoot = null;
    const watchText = () => {
      const main = document.querySelector('main');
      if (main === textRoot) return;
      textObserver.disconnect();
      textRoot = main;
      if (main) textObserver.observe(main, { characterData: true, subtree: true });
    };
    watchText();

    window.addEventListener('popstate', scheduleEnsureButton);
    window.addEventListener('hashchange', scheduleEnsureButton);
    window.addEventListener('hhr:fichamedico-locationchange', scheduleEnsureButton);
    const onResize = () => {
      resized = true;
      scheduleEnsureButton();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('focus', scheduleEnsureButton);
    window.addEventListener('pageshow', scheduleEnsureButton);
    const onVisibilityChange = () => {
      if (!document.hidden) scheduleEnsureButton();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const dispose = ({ superseded = false } = {}) => {
      const modal = superseded ? null : document.getElementById(MODAL_ID);
      if (modal) {
        const guard = getClinicalGuard(modal);
        if (guard.pending.size || guard.dirty.size) return false;
      }
      active = false;
      uiLifecycle.runEach([
        stopSupersession, speedTiming.stop, () => cancelAnimationFrame(presenting),
        () => lateFrame?.disconnect(), stopDomObserver,
        () => [onWorklistPrint, onWorklistEdit, onWorklistCopyRun]
          .forEach(listener => document.removeEventListener('click', listener, true)),
        () => ['popstate', 'hashchange', 'hhr:fichamedico-locationchange', 'focus', 'pageshow']
          .forEach(name => window.removeEventListener(name, scheduleEnsureButton)),
        () => {
          window.removeEventListener('resize', onResize);
          document.removeEventListener('visibilitychange', onVisibilityChange);
        },
        () => chrome.runtime.onMessage?.removeListener?.(onRuntimeMessage),
        () => connectionCenterRuntime.dispose(), stopTheme, () => textObserver.disconnect(),
        () => fichaView?.evolutions.dispose(superseded),
        ...(superseded ? [] : [
          () => fichaView?.patientSwitcher?.clear(), () => fichaView?.historyNavigation?.dispose(),
          () => viewSwitch.dispose(), () => fichaView?.nativePresentation.dispose(),
          () => careExecution.clear(), () => worklistPresentation?.dispose(),
        ]),
        () => modal?.__hhrDocumentPreview?.dispose(), () => modal?.__hhrPanel?.dispose(),
        () => superseded ? uiLifecycle.removeOwnBars(OPERATIONS_BAR_ID)
          : [BUTTON_ID, INDICATIONS_BUTTON_ID, OPERATIONS_BAR_ID, MODAL_ID, NOTICE_HOST_ID]
            .forEach(id => document.getElementById(id)?.remove()),
      ]);
      return true;
    };

    const runtime = { dispose: () => dispose() };
    const stopSupersession = uiLifecycle.watchSupersession(() => dispose({ superseded: true }));
    globalThis.__hhrPrescriptionPrintRuntime = runtime;
    if (helper.resolveEncounterId(window.location.href)) void ensureFichaView();
    else if (globalThis.HhrEloisaMap.isWorklist(window.location.pathname)) void ensureWorklistBundle();
    scheduleEnsureButton();
    [400, 1500].forEach(delay => window.setTimeout(() => {
      if (active && uiLifecycle.owns()) {
        stale = true;
        scheduleEnsureButton();
      }
    }, delay));
  };
  initialize();
})();
