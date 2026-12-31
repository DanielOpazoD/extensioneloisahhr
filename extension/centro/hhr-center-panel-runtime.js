/** Docking, resizing and presentation controls for the shared Centro HHR shell. */
(() => {
  'use strict';
  const attach = root => {
    root.__hhrPanel?.dispose();
    const preferences = globalThis.HhrCenterPreferences;
    if (!preferences) return;
    globalThis.HhrCenterWorkspaceStyles?.ensure();
    const dialog = root.querySelector('.hhr-center-dialog');
    const header = root.querySelector('.hhr-center-header');
    const documentRoot = document.documentElement;
    const instance = String(Date.now()) + Math.random();
    let minimized = false;
    let expanded = false;
    let disposed = false;
    let drag = null, frame = 0;
    let width = preferences.get().width;
    const maximumWidth = () => Math.max(400, Math.min(900, innerWidth - 400));
    const clamp = value => Math.max(400, Math.min(maximumWidth(), value));
    const actions = document.createElement('div');
    actions.className = 'hhr-center-window-actions';
    actions.innerHTML = `
      <span class="hhr-window-sep" aria-hidden="true"></span>
      <div class="hhr-view-select">
        <button type="button" data-panel="view" aria-expanded="false" aria-controls="hhr-center-view-options">Vista
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div id="hhr-center-view-options" class="hhr-view-options" role="group" aria-label="Presentación" hidden>
          <button type="button" data-panel="density">Densidad compacta</button>
          <button type="button" data-panel="dock">Panel lateral</button>
          <button type="button" data-panel="expand">Ampliar panel</button>
        </div>
      </div>
      <span class="hhr-window-sep" aria-hidden="true"></span>
      <button type="button" data-panel="minimize" aria-label="Minimizar Centro HHR" title="Minimizar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
      </button>`;
    actions.append(root.querySelector('.hhr-rx-close'));
    header.append(actions);
    const view = actions.querySelector('[data-panel="view"]');
    const options = actions.querySelector('.hhr-view-options');
    const setViewOpen = open => {
      options.hidden = !open;
      view.setAttribute('aria-expanded', String(open));
    };
    const closeOutsideView = event => {
      if (!options.hidden && !view.parentElement.contains(event.target)) setViewOpen(false);
    };
    document.addEventListener('pointerdown', closeOutsideView, true);
    document.addEventListener('focusin', closeOutsideView, true);
    actions.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !options.hidden) {
        event.preventDefault(); event.stopPropagation();
        setViewOpen(false); view.focus();
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !view.parentElement.contains(event.target)) return;
      const { key } = event;
      if (key !== 'ArrowUp' && key !== 'ArrowDown' && (options.hidden || !['Home', 'End'].includes(key))) return;
      const choices = [...options.querySelectorAll('button:not(:disabled,[hidden])')];
      if (!choices.length) return;
      event.preventDefault(); event.stopPropagation();
      setViewOpen(true);
      const index = choices.indexOf(event.target);
      const last = choices.length - 1;
      if (key === 'Home') choices[0].focus();
      else if (key === 'End') choices[last].focus();
      else if (key === 'ArrowUp') choices[index <= 0 ? last : index - 1].focus();
      else choices[index === last ? 0 : index + 1].focus();
    });
    const handle = document.createElement('div');
    handle.className = 'hhr-center-resize';
    handle.tabIndex = 0;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-label', 'Ancho del panel lateral');
    handle.setAttribute('aria-orientation', 'vertical');
    dialog.append(handle);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'hhr-center-restore';
    restore.setAttribute('aria-label', 'Restaurar Centro HHR');
    root.append(restore);
    const releaseSpace = () => {
      if (documentRoot.dataset.hhrCenterDocked !== instance) return;
      delete documentRoot.dataset.hhrCenterDocked;
      documentRoot.style.removeProperty('--hhr-center-reserved');
    };
    const syncRestoreLabel = () => {
      const name = root.querySelector('.hhr-imaging-patient-summary:not([hidden]) .hhr-imaging-patient-name')?.textContent.trim()
        || root.querySelector('.hhr-labreq-manual-fields:not([hidden]) [data-manual="name"]')?.value.trim()
        || root.querySelector('.hhr-patientbar-name,.hhr-ant-patient-name,.hhr-request-source,.hhr-lab-result-name')?.textContent.trim();
      restore.textContent = 'Centro HHR' + (name && name !== '—' ? ' · ' + name : '');
    };
    let stopIdentityWatch = null;
    const stopIdentity = () => { stopIdentityWatch?.(); stopIdentityWatch = null; };
    const apply = () => {
      if (disposed) return;
      const current = preferences.get();
      const docked = current.mode === 'docked' && innerWidth >= 1000 && !expanded;
      const appliedWidth = clamp(width);
      root.dataset.panelMode = docked ? 'docked' : 'floating';
      root.dataset.density = current.density;
      root.dataset.minimized = String(minimized);
      root.dataset.expanded = String(expanded);
      root.style.setProperty('--hhr-center-width', appliedWidth + 'px');
      dialog.setAttribute('aria-modal', String(!docked && !minimized));
      handle.setAttribute('aria-valuemin', '400');
      handle.setAttribute('aria-valuemax', String(maximumWidth()));
      handle.setAttribute('aria-valuenow', String(appliedWidth));
      actions.querySelector('[data-panel="dock"]').setAttribute('aria-pressed', String(current.mode === 'docked'));
      actions.querySelector('[data-panel="density"]').setAttribute('aria-pressed', String(current.density === 'compact'));
      actions.querySelector('[data-panel="expand"]').setAttribute('aria-pressed', String(expanded));
      actions.querySelector('[data-panel="expand"]').textContent = expanded ? 'Restaurar tamaño' : 'Ampliar panel';
      if (docked && !minimized) {
        documentRoot.dataset.hhrCenterDocked = instance;
        documentRoot.style.setProperty('--hhr-center-reserved', appliedWidth + 'px');
      } else releaseSpace();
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
      if (action === 'view') { setViewOpen(options.hidden); return; }
      if (options.contains(event.target)) { setViewOpen(false); view.focus(); }
      if (action === 'dock') {
        expanded = false;
        preferences.save({ mode: preferences.get().mode === 'docked' ? 'floating' : 'docked' });
      } else if (action === 'density') {
        preferences.save({ density: preferences.get().density === 'compact' ? 'normal' : 'compact' });
      } else if (action === 'expand') { expanded = !expanded; apply(); }
      else if (action === 'minimize') { minimized = true; apply(); restore.focus(); }
    });
    restore.addEventListener('click', () => {
      minimized = false;
      apply();
      actions.querySelector('[data-panel="minimize"]').focus();
    });
    const resize = () => {
      frame = 0;
      if (!drag || disposed || documentRoot.dataset.hhrCenterDocked !== instance) return;
      const size = clamp(drag.width);
      root.style.setProperty('--hhr-center-width', size + 'px');
      documentRoot.style.setProperty('--hhr-center-reserved', size + 'px');
      handle.setAttribute('aria-valuenow', String(size));
    };
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag || disposed) return;
      handle.setPointerCapture(event.pointerId);
      drag = { pointer:event.pointerId, width };
      event.preventDefault();
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || drag.pointer !== event.pointerId) return;
      const next = clamp(innerWidth - event.clientX);
      if (next === drag.width) return;
      drag.width = next;
      if (!frame) frame = requestAnimationFrame(resize);
    });
    const finishDrag = event => {
      if (!drag || drag.pointer !== event.pointerId) return;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      const next = drag.width;
      drag = null;
      if (event.type === 'pointerup' && documentRoot.dataset.hhrCenterDocked === instance && next !== width) {
        width = next;
        preferences.save({ width });
      }
      apply();
    };
    handle.addEventListener('pointerup', finishDrag);
    handle.addEventListener('pointercancel', finishDrag);
    handle.addEventListener('lostpointercapture', finishDrag);
    handle.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      width = clamp(event.key === 'Home' ? 400 : event.key === 'End' ? maximumWidth() :
        width + (event.key === 'ArrowLeft' ? 20 : -20));
      preferences.save({ width });
    });
    const unsubscribe = preferences.subscribe(current => { width = current.width; apply(); });
    const stopRemoval = globalThis.HhrDomObserverHub.watchBodyChildren(() => { if (!root.isConnected) dispose(); });
    const dispose = () => {
      disposed = true;
      drag = null;
      if (frame) cancelAnimationFrame(frame);
      releaseSpace();
      unsubscribe();
      stopIdentity();
      stopRemoval();
      document.removeEventListener('pointerdown', closeOutsideView, true);
      document.removeEventListener('focusin', closeOutsideView, true);
      window.removeEventListener('resize', apply);
    };
    root.__hhrPanel = { dispose, restore: () => { minimized = false; apply(); } };
    window.addEventListener('resize', apply);
    preferences.load();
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
    speedTiming,
    clearActiveOperationsModule,
    setActiveOperationsModule,
  }) => {
    const centerShellOwner = globalThis.HhrCenterShellRuntime;
    const prescriptionCenterOwner = globalThis.HhrPrescriptionCenterRuntime;
    const hospitalizedDocumentsCenterOwner = globalThis.HhrHospitalizedDocumentsCenterRuntime;
    const labCenterOwner = globalThis.HhrLabCenterRuntime;
    const imagingCenterOwner = globalThis.HhrImagingCenterRuntime;
    const antecedentsCenterOwner = globalThis.HhrAntecedentsCenterRuntime;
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
      const activeModule = ['connection', 'antecedents', 'lab', 'imaging', 'home', 'settings'].includes(module) ? module : 'home';
      const root = prepareCenterModalRoot({
        existingRoot,
        activeModule,
        encId,
        focusReturnTarget,
      });
      if (!root) return;
      if (flow === 'results' || flow === 'request') root.dataset.labFlow = flow;
      const renderModule = (targetEncId, selectedFlow) => {
        if (activeModule === 'antecedents') {
          if (!antecedentsCenterRuntime) {
            root.querySelector('.hhr-center-main').innerHTML =
              '<div class="hhr-center-toolbar"><h2 class="hhr-center-heading">Antecedentes</h2></div>' +
              '<div class="hhr-center-content"><div class="hhr-rx-error">' +
              'El Centro de Antecedentes no quedó cargado. Recarga la extensión y la pestaña.</div></div>';
            return;
          }
          antecedentsCenterRuntime.renderAntecedentsCenter(root, targetEncId);
        } else if (activeModule === 'lab') {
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

    const antecedentsCenterRuntime = antecedentsCenterOwner
      ? antecedentsCenterOwner.create({
          runtimeMessages,
          normalizedText,
          sendMessage,
          setLiveRegion,
          fetchPatientHeaderView,
        })
      : null;

    return Object.freeze({ centerShellRuntime });
  };

  globalThis.HhrCenterPanelRuntime = Object.freeze({ attach, createBundle });
})();
