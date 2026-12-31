/** Window minimize/close controls and module bundle wiring for the shared Centro HHR shell. */
(() => {
  'use strict';
  const attach = root => {
    root.__hhrPanel?.dispose();
    globalThis.HhrCenterWorkspaceStyles?.ensure();
    const dialog = root.querySelector('.hhr-center-dialog');
    const header = root.querySelector('.hhr-center-header');
    let minimized = false;
    let disposed = false;
    const actions = document.createElement('div');
    actions.className = 'hhr-center-window-actions';
    actions.innerHTML = `
      <button type="button" data-panel="minimize" aria-label="Minimizar Centro HHR" title="Minimizar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
      </button>`;
    actions.append(root.querySelector('.hhr-rx-close'));
    header.append(actions);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'hhr-center-restore';
    restore.setAttribute('aria-label', 'Restaurar Centro HHR');
    root.append(restore);
    const syncRestoreLabel = () => {
      const name = root.querySelector('.hhr-imaging-patient-summary:not([hidden]) .hhr-imaging-patient-name')?.textContent.trim()
        || root.querySelector('.hhr-labreq-manual-fields:not([hidden]) [data-manual="name"]')?.value.trim()
        || root.querySelector('.hhr-patientbar-name,.hhr-request-source,.hhr-lab-result-name')?.textContent.trim();
      restore.textContent = 'Centro HHR' + (name && name !== '—' ? ' · ' + name : '');
    };
    let stopIdentityWatch = null;
    const stopIdentity = () => { stopIdentityWatch?.(); stopIdentityWatch = null; };
    const apply = () => {
      if (disposed) return;
      root.dataset.panelMode = 'floating';
      root.dataset.minimized = String(minimized);
      dialog.setAttribute('aria-modal', String(!minimized));
      if (minimized) {
        syncRestoreLabel();
        const identityTarget = root.querySelector('.hhr-center-patientbar,.hhr-center-main');
        if (identityTarget && !stopIdentityWatch) {
          stopIdentityWatch = globalThis.HhrDomObserverHub?.watchElement
            ? globalThis.HhrDomObserverHub.watchElement(identityTarget, syncRestoreLabel, {
                childList: true, subtree: true, characterData: true, coalesce: 'raf', ignoreNoise: true,
              })
            : (() => {
                const o = new MutationObserver(syncRestoreLabel);
                o.observe(identityTarget, { childList: true, subtree: true, characterData: true });
                return () => o.disconnect();
              })();
        }
      } else stopIdentity();
      globalThis.HhrFichaWindows?.sync?.();
    };
    actions.addEventListener('click', event => {
      const action = event.target.closest('[data-panel]')?.dataset.panel;
      if (action === 'minimize') { minimized = true; apply(); restore.focus(); }
    });
    restore.addEventListener('click', () => {
      minimized = false;
      apply();
      actions.querySelector('[data-panel="minimize"]').focus();
    });
    const stopRemoval = globalThis.HhrDomObserverHub?.watchBodyChildren
      ? globalThis.HhrDomObserverHub.watchBodyChildren(() => { if (!root.isConnected) dispose(); })
      : () => {};
    const dispose = () => {
      disposed = true;
      stopIdentity();
      stopRemoval();
    };
    root.__hhrPanel = { dispose, restore: () => { minimized = false; apply(); } };
    apply();
  };
  const createBundle = ({
    modalId,
    operationsBarId,
    closeModal,
    ensureStyles,
    getClinicalGuard,
    runClinicalTransition,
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
    getFichaTheme,
    isBarModuleEnabled = () => true,
    isAdminSession = () => false,
    speedTiming,
    clearActiveOperationsModule,
    setActiveOperationsModule,
  }) => {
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
      const requested = ['connection', 'lab', 'imaging', 'home', 'settings'].includes(module) ? module : 'home';
      const activeModule = requested === 'settings' && !isAdminSession() ? 'home' : requested;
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
          root.dataset.fichaTheme = getFichaTheme() || '';
          globalThis.HhrCenterSettings?.render({
            root,
            operationsBar: document.getElementById(operationsBarId),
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
      modalId,
      closeModal,
      ensureStyles,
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
      isBarModuleEnabled,
      isAdminSession,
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

    return Object.freeze({ centerShellRuntime });
  };

  globalThis.HhrCenterPanelRuntime = Object.freeze({ attach, createBundle });
})();
