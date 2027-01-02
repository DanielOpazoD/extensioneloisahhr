/** Shared Centro HHR shell, navigation and patient selector. */
(() => {
  'use strict';

  const PATIENT_BOUND_MODULES = new Set(['lab', 'imaging']);

  const create = dependencies => {
    const {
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
      openPrescriptionCenter,
      openHospitalizedDocuments,
      openOperationsCenter,
      isBarModuleEnabled = () => true,
      isAdminSession = () => false,
      onCenterDismiss,
      onCenterModuleChange,
    } = dependencies || {};

    if (
      !modalId ||
      typeof closeModal !== 'function' ||
      typeof ensureStyles !== 'function' ||
      typeof getClinicalGuard !== 'function' ||
      typeof runClinicalTransition !== 'function' ||
      typeof trapModalFocus !== 'function' ||
      typeof currentRouteEncounterId !== 'function' ||
      typeof normalizedText !== 'function' ||
      typeof sendMessage !== 'function' ||
      !runtimeMessages ||
      typeof openPrescriptionCenter !== 'function' ||
      typeof openHospitalizedDocuments !== 'function' ||
      typeof openOperationsCenter !== 'function'
    ) {
      throw new Error('No se pudo inicializar el shell del Centro HHR.');
    }

    let lastCenterModule = '';

    const defaultCenterModule = () =>
      isBarModuleEnabled('documents') ? 'recipes' : isBarModuleEnabled('exams') ? 'lab' : 'connection';

    const isCenterModuleAllowed = key => {
      if (key === 'home' || key === 'antecedents') return false;
      if (key === 'settings') return Boolean(isAdminSession());
      if (key === 'recipes' || key === 'indications') return isBarModuleEnabled('documents');
      if (key === 'lab' || key === 'imaging') return isBarModuleEnabled('exams');
      return ['connection'].includes(key);
    };

    const centerNavMarkup = activeModule => {
      const items = [
        {
          key: 'recipes', label: 'Documentos', title: 'Recetas e indicaciones',
          icon: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/>',
        },
        {
          key: 'lab', label: 'Laboratorio', title: 'Exámenes de laboratorio',
          icon: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M8 15h8"/>',
        },
        {
          key: 'imaging', label: 'Imágenes', title: 'Imágenes',
          icon: '<circle cx="12" cy="12" r="3"/><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/>',
        },
      ].filter(item => isCenterModuleAllowed(item.key));
      const dot = '<i class="hhr-nav-status-dot" aria-hidden="true"></i>';
      const navButton = item => `
        <button class="hhr-center-nav-button${item.session ? ' hhr-center-nav-session' : ''}" type="button" data-module="${item.key}"
          title="${item.title}" aria-label="${item.title}" ${item.key === activeModule ? 'aria-current="page"' : ''}>
          <svg viewBox="0 0 24 24" aria-hidden="true">${item.icon}</svg><span>${item.label}</span>${item.session ? dot : ''}
        </button>
      `;
      const settingsMarkup = isAdminSession() ? navButton({
        key: 'settings', label: 'Ajustes', title: 'Ajustes',
        icon: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
      }) : '';
      return items.map(navButton).join('') + settingsMarkup + navButton({
        key: 'connection', label: 'Conexiones', title: 'Conexiones y sesión', session: true,
        icon: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11.2 4.7"/>' +
          '<path d="M14 11a5 5 0 0 0-7.1 0l-2.8 2.8a5 5 0 0 0 7.1 7.1l1.6-1.6"/>',
      });
    };

    const showPatientBarFor = activeModule =>
      !(PATIENT_BOUND_MODULES.has(activeModule) || activeModule === 'settings' || activeModule === 'connection');

    const centerShellMarkup = (activeModule, encId) => `
      <div class="hhr-rx-backdrop" aria-hidden="true"></div>
      <section class="hhr-rx-dialog hhr-center-dialog" role="dialog" aria-modal="true" aria-label="Centro HHR">
        <button class="hhr-rx-close" type="button" aria-label="Cerrar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <div class="hhr-center-layout">
          <header class="hhr-center-header">
            <span class="hhr-center-brand"><img alt="" aria-hidden="true"><span class="hhr-center-brand-name">Centro HHR</span></span>
          </header>
          ${showPatientBarFor(activeModule) ? `<div class="hhr-center-patientbar" hidden>
            <span class="hhr-patientbar-tag">Paciente</span>
            <strong class="hhr-patientbar-name">—</strong>
            <span class="hhr-patientbar-meta"></span>
            <span class="hhr-patientbar-route" hidden>Distinto al episodio abierto en Eloísa</span>
          </div>` : ''}
          <div class="hhr-center-shell">
            <nav class="hhr-center-nav" aria-label="Herramientas de Eloísa">${centerNavMarkup(activeModule)}</nav>
            <main class="hhr-center-main"></main>
          </div>
        </div>
      </section>
    `;

    const applyCenterShellLogo = root => {
      try {
        root.querySelector('.hhr-center-header img').src = chrome.runtime.getURL('icons/hhr-logo.svg');
      } catch (_error) {
        const img = root.querySelector('.hhr-center-header img');
        if (img) img.remove();
      }
    };

    const openCenterModule = (module, encId, trigger, flow) => {
      const requested = module || lastCenterModule || defaultCenterModule();
      const targetModule = isCenterModuleAllowed(requested) ? requested : defaultCenterModule();
      const existing = document.getElementById(modalId);
      if (existing?.querySelector('.hhr-center-shell') && existing.dataset.encounterId === (currentRouteEncounterId() || '')) {
        runClinicalTransition(existing, () => switchCenterModule(existing, targetModule, encId, trigger, flow));
        return;
      }
      if (targetModule === 'recipes') openPrescriptionCenter(encId);
      else if (targetModule === 'indications') {
        openHospitalizedDocuments(targetModule, encId);
      } else openOperationsCenter(targetModule, encId, trigger, null, flow);
    };

    const switchCenterModule = (root, module, encId, focusReturnTarget, flow) => {
      const safeModule = isCenterModuleAllowed(module) ? module : defaultCenterModule();
      if (root && typeof root.__hhrConnectionDispose === 'function') {
        root.__hhrConnectionDispose();
      }
      if (safeModule === 'recipes') openPrescriptionCenter(encId, '', root);
      else if (safeModule === 'indications') {
        openHospitalizedDocuments(safeModule, encId, root);
      } else openOperationsCenter(safeModule, encId, focusReturnTarget, root, flow);
    };

    const wireCenterNavButtons = (root, activeModule, encId, focusReturnTarget) => {
      lastCenterModule = activeModule === 'indications' ? 'recipes' : activeModule;
      root.querySelectorAll('.hhr-center-nav-button').forEach(button => {
        button.addEventListener('click', () => {
          const target = button.dataset.module;
          if (target === activeModule) return;
          runClinicalTransition(root, () =>
            switchCenterModule(root, target, root.dataset.selectedEncounterId || encId, focusReturnTarget)
          );
        });
      });
    };

    const CHECKED_HOST = '.hhr-rx-option-card,.hhr-rx-format-option,.hhr-rx-patient,.hhr-lab-exam-row,.hhr-labreq-chip';
    const syncCheckedHosts = (scope, target) => {
      if (target && target.type === 'checkbox') {
        target.closest(CHECKED_HOST)?.classList.toggle('is-checked', target.checked);
        return;
      }
      for (const host of scope.querySelectorAll(CHECKED_HOST)) {
        const input = host.querySelector('input[type="radio"],input[type="checkbox"]');
        if (input) host.classList.toggle('is-checked', input.checked);
      }
    };

    const prepareCenterModalRoot = ({ existingRoot = null, activeModule, encId, focusReturnTarget }) => {
      if (!existingRoot && !closeModal()) return null;
      if (existingRoot) globalThis.HhrRequestDrafts?.checkpoint(existingRoot);
      existingRoot?.__hhrDocumentPreview?.dispose();
      for (const styleId of ['hhr-prescription-print-styles', 'hhr-center-workspace-styles']) {
        const sheet = document.getElementById(styleId);
        if (sheet && sheet.disabled) sheet.disabled = false;
      }
      ensureStyles();
      const root = existingRoot || document.createElement('div');
      const isNew = !existingRoot;
      if (isNew) {
        root.id = modalId;
        root.addEventListener('change', event => {
          const target = event.target;
          if (target?.matches?.('input[type="radio"],input[type="checkbox"]')) syncCheckedHosts(root, target);
        });
        root.__hhrFocusReturnTarget = focusReturnTarget;
        root.__hhrDismiss = () => runClinicalTransition(root, () => {
          globalThis.HhrRequestDrafts?.checkpoint(root);
          root.__hhrDocumentPreview?.dispose();
          root.__hhrPanel?.dispose();
          if (typeof root.__hhrConnectionDispose === 'function') {
            root.__hhrConnectionDispose();
          }
          root.remove();
          if (typeof onCenterDismiss === 'function') onCenterDismiss();
          const target = root.__hhrFocusReturnTarget;
          if (target && target.isConnected && typeof target.focus === 'function') {
            window.setTimeout(() => target.focus(), 0);
          }
        });
        root.addEventListener('keydown', event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            if (typeof root.__hhrDocumentPreview?.back === 'function') {
              root.__hhrDocumentPreview.back();
              return;
            }
            root.__hhrDismiss();
            return;
          }
          if (root.dataset.minimized !== 'true') trapModalFocus(root, event);
        });
      }
      if (isNew) root.dataset.encounterId = /^\d+$/.test(String(encId || '')) ? String(encId) : '';
      const barState = document.getElementById('hhr-clinical-operations-bar')?.dataset?.connectionState;
      if (barState) root.dataset.connectionState = barState;
      root.dataset.activeModule = activeModule;
      if (typeof onCenterModuleChange === 'function') onCenterModuleChange(activeModule);
      root.innerHTML = centerShellMarkup(activeModule, encId);
      applyCenterShellLogo(root);
      globalThis.HhrCenterPanelRuntime?.attach(root);
      globalThis.HhrCenterPatientContext?.prepare(root, {
        encId, activeModule, currentRouteEncounterId, sendMessage, runtimeMessages,
      });
      getClinicalGuard(root);
      root.querySelector('.hhr-rx-close').addEventListener('click', root.__hhrDismiss);
      root.querySelector('.hhr-rx-backdrop').addEventListener('click', root.__hhrDismiss);
      wireCenterNavButtons(root, activeModule, encId, root.__hhrFocusReturnTarget);
      if (isNew) {
        document.body.appendChild(root);
        root.querySelector('.hhr-rx-close').focus();
      } else {
        root.querySelector('.hhr-center-nav-button[aria-current="page"]')?.focus();
      }
      return root;
    };

    const setupCenterPatientContext = (root, module, initialEncId, renderModule) => {
      if (!PATIENT_BOUND_MODULES.has(module)) return;
      root.dataset.selectedEncounterId = initialEncId || '';
      const dialog = root.querySelector('.hhr-center-dialog');
      const picker = document.createElement('div');
      picker.id = 'hhr-order-patient-picker';
      picker.className = 'hhr-patientbar-picker';
      picker.setAttribute('role', 'dialog');
      picker.setAttribute('aria-label', 'Elegir paciente de Eloísa');
      picker.innerHTML = `<input class="hhr-rx-search hhr-patientbar-search" type="search"
        placeholder="Nombre, documento o cama" aria-label="Buscar paciente en el censo">
        <div class="hhr-patientbar-list" role="listbox" aria-label="Pacientes hospitalizados"></div>
        <button type="button" class="hhr-center-action hhr-census-current" hidden>Usar la ficha abierta</button>`;
      const search = picker.querySelector('input');
      const list = picker.querySelector('[role="listbox"]');
      const currentChart = picker.querySelector('.hhr-census-current');
      let trigger, census, pendingCensus, routeId;

      const close = () => {
        trigger?.setAttribute('aria-expanded', 'false');
        trigger?.removeAttribute('aria-controls');
        trigger = null;
        picker.remove();
      };
      const select = encId => {
        runClinicalTransition(root, () => {
          if (!dialog.isConnected) return;
          close();
          if (root.dataset.selectedEncounterId !== encId) {
            const flow = dialog.querySelector('.hhr-flow-tabs [aria-selected="true"]')?.dataset.flow;
            root.dataset.selectedEncounterId = encId;
            renderModule(encId, flow);
          }
          // De Eloísa becomes the printable source only after an explicit choice.
          const field = dialog.querySelector('input[name="hhr-labreq-patient-source"][value="current"]');
          if (field && !field.disabled && !field.checked) {
            field.checked = true;
            field.dispatchEvent(new Event('change', { bubbles: true }));
          }
          dialog.querySelector('.hhr-census-trigger')?.focus();
        });
      };
      const showNotice = message => {
        const notice = document.createElement('div');
        notice.className = 'hhr-patientbar-empty';
        notice.setAttribute('role', 'status');
        notice.textContent = message;
        list.replaceChildren(notice);
      };
      const documentKey = value => normalizedText(value).replace(/[.\s-]/g, '');
      // Prepare each option once per census. Keep only matches in the focus and accessibility trees.
      const prepareOptions = patients => {
        const rows = [];
        for (const patient of patients) {
          const encId = String(patient.encounterId || '');
          if (!/^\d+$/.test(encId)) continue;
          const option = document.createElement('button');
          option.type = 'button';
          option.className = 'hhr-patientbar-option';
          option.setAttribute('role', 'option');
          option.innerHTML = '<span class="hhr-rx-bed"></span><span class="hhr-patientbar-option-name"></span><span class="hhr-patientbar-option-meta"></span>';
          const [bed, name, meta] = option.children;
          bed.textContent = patient.bed || '—';
          name.textContent = patient.name || 'Paciente sin nombre';
          const details = [patient.run, patient.service].filter(Boolean).join(' · ');
          option.addEventListener('click', () => select(encId));
          const identity = normalizedText([patient.name, patient.run, patient.bed, patient.service].join(' '));
          rows.push({ encId, option, identity, meta, details, document: documentKey(patient.run) });
        }
        return rows;
      };
      const renderList = () => {
        const query = normalizedText(search.value);
        currentChart.hidden = Boolean(query || !/^\d+$/.test(routeId) || census?.some(row => row.encId === routeId));
        if (!census) return;
        const key = documentKey(query);
        const selected = trigger?.getAttribute('aria-pressed') !== 'false' && root.dataset.selectedEncounterId;
        const matches = [];
        for (const row of census) {
          if (query && !row.identity.includes(query) && !(key && row.document.includes(key))) continue;
          const details = row.encId === routeId ? [row.details, 'Episodio abierto'].filter(Boolean).join(' · ') : row.details;
          if (row.meta.textContent !== details) row.meta.textContent = details;
          const pressed = String(row.encId === selected);
          if (row.option.getAttribute('aria-selected') !== pressed) row.option.setAttribute('aria-selected', pressed);
          matches.push(row.option);
        }
        if (!matches.length) {
          showNotice(query ? 'Sin coincidencias en el censo.' : 'No hay pacientes en el censo.');
        } else if (matches.length !== list.childElementCount || matches.some((option, i) => option !== list.children[i])) {
          list.replaceChildren(...matches);
          list.scrollTop = 0;
        }
      };
      const open = async button => {
        trigger = button;
        routeId = String(currentRouteEncounterId() || '');
        button.closest('.hhr-census-anchor').append(picker);
        button.setAttribute('aria-expanded', 'true');
        button.setAttribute('aria-controls', picker.id);
        search.value = '';
        search.focus();
        if (!census) {
          renderList();
          showNotice('Cargando censo…');
          pendingCensus ||= sendMessage({ type: runtimeMessages.CENSUS_LIST_REQUEST, currentEncId: routeId })
            .then(response => {
              if (!Array.isArray(response?.patients) || response.error) throw new Error(response?.error || 'No se pudo leer el censo.');
              census = prepareOptions(response.patients);
            }).finally(() => { pendingCensus = null; });
          try { await pendingCensus; } catch (error) {
            if (picker.isConnected && trigger === button) showNotice(error.message || 'No se pudo leer el censo.');
            return;
          }
        }
        if (picker.isConnected && trigger === button) renderList();
      };
      currentChart.addEventListener('click', () => {
        if (/^\d+$/.test(routeId) && routeId === String(currentRouteEncounterId() || '')) select(routeId);
      });
      search.addEventListener('input', renderList);
      dialog.addEventListener('click', event => {
        const button = event.target.closest('.hhr-census-trigger');
        if (button && (button !== trigger || !picker.isConnected)) { close(); void open(button); }
        else if (!picker.contains(event.target)) close();
      });
      picker.addEventListener('focusout', event => {
        if (event.relatedTarget !== trigger && !picker.contains(event.relatedTarget)) close();
      });
      picker.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation();
          const button = trigger;
          close(); button?.focus();
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
        const options = Array.from(list.querySelectorAll('[role="option"]'));
        if (!options.length) return;
        const index = options.indexOf(event.target);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const next = event.key === 'ArrowDown' ? Math.min(index + 1, options.length - 1) : (index < 0 ? options.length - 1 : Math.max(0, index - 1));
          options[next].focus();
        } else if (event.key === 'Enter' && event.target === search) {
          event.preventDefault();
          if (options.length === 1) options[0].click();
          else options[0].focus();
        }
      });
    };

    return Object.freeze({ openCenterModule, switchCenterModule, prepareCenterModalRoot, setupCenterPatientContext });
  };

  globalThis.HhrCenterShellRuntime = Object.freeze({ create });
})();
