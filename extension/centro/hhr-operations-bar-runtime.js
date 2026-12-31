/**
 * Floating operations bar (Shadow DOM) and Centro HHR home shortcuts view.
 * Renders without injecting the heavy light-DOM Centro HHR modal stylesheet.
 */
(function (root) {
  'use strict';
  if (root.HhrOperationsBarRuntime) return;

  const HOME_SHORTCUTS = Object.freeze([
    {
      module: 'antecedents',
      icon: 'antecedents',
      label: 'Antecedentes clínicos',
      desc: 'Historial APS, UEA, atención secundaria y visor de urgencia (VIAU).',
    },
    {
      module: 'recipes',
      icon: 'recipes',
      label: 'Abrir recetas',
      desc: 'Recetas e indicaciones del paciente o de los hospitalizados.',
    },
    {
      module: 'lab',
      flow: 'results',
      icon: 'results',
      label: 'Ver resultados',
      desc: 'Exámenes de laboratorio y evolución reciente en SysLab.',
    },
    {
      module: 'lab',
      flow: 'request',
      icon: 'lab',
      label: 'Solicitar laboratorio',
      desc: 'Orden de exámenes con perfiles frecuentes y PDF.',
    },
    {
      module: 'imaging',
      flow: 'request',
      icon: 'imaging',
      label: 'Solicitar imágenes',
      desc: 'Órdenes de radiología, escáner, ecografía e informes.',
    },
  ]);

  const DEFAULT_EXTERNAL_SHORTCUTS = Object.freeze([
    { label: 'SysLab', href: 'http://10.4.69.90/syslab/' },
    { label: 'MMRAD', href: 'https://ris.mmrad.cl/web/guest' },
    { label: 'Gmail', href: 'https://mail.google.com/' },
  ]);

  const OPERATIONS_MODULES = Object.freeze([
    {
      key: 'antecedents',
      icon: 'antecedents',
      tip: 'Antecedentes clínicos',
      note: 'Historial APS, UEA, secundaria y visor de urgencia (Alt+Shift+A).',
      aria: 'Abrir antecedentes clínicos',
    },
    {
      key: 'recipes',
      icon: 'recipes',
      tip: 'Recetas médicas',
      note: 'Recetas e indicaciones del paciente o de los hospitalizados.',
      aria: 'Abrir centro de recetas',
    },
    {
      key: 'exams',
      icon: 'lab',
      tip: 'Exámenes',
      note: 'Laboratorio e imágenes del paciente.',
      aria: 'Exámenes: laboratorio e imágenes',
      hasMenu: true,
    },
  ]);

  const barPart = (bar, selector) => {
    const shadow = bar && bar.__hhrRoot;
    return shadow ? shadow.querySelector(selector) : null;
  };

  const cleanLine = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const setAttribute = (node, key, value) => { if (node.getAttribute(key) !== value) node.setAttribute(key, value); };

  const create = dependencies => {
    const {
      documentRef = document,
      windowRef = window,
      chromeApi = typeof chrome !== 'undefined' ? chrome : null,
      ui,
      uiLifecycle,
      operationsBarId = 'hhr-clinical-operations-bar',
      runtimeMessages,
      sendMessage,
      openCenterModule,
      refreshOperationsConnectionBadge,
      getLatestHealthPushReport = () => null,
      isActive = () => true,
      isWorklistPath = () => false,
      isLabAvailable = () => true,
      isHeaderReplacementEnabled = () => true,
      isModuleEnabled = () => true,
      isBarModuleEnabled = () => true,
      fichaThemes = globalThis.HhrFichaThemes || null,
      isOriginalMode = () => fichaThemes?.cached?.() === 'off',
      canToggleView = () => '',
      reloadPage = () => windowRef.location?.reload?.(),
      shortName = value => globalThis.HhrConnectionLabels?.shortName?.(value) || cleanLine(value),
      initials = value => globalThis.HhrConnectionLabels?.initials?.(value) || 'HR',
      onAccountActionError = null,
    } = dependencies || {};
    if (
      !documentRef ||
      !windowRef ||
      !ui ||
      !uiLifecycle ||
      !runtimeMessages ||
      typeof sendMessage !== 'function' ||
      typeof openCenterModule !== 'function' ||
      typeof refreshOperationsConnectionBadge !== 'function'
    ) {
      throw new Error('No se pudo inicializar el runtime de la barra de operaciones HHR.');
    }

    const HEADER_WAIT_CAP_MS = 900;
    let currentBar = null;
    let replacedTrigger = null;
    let replacedHeader = null;
    let replacedSlot = null;
    let shortcutsBound = false;
    let headerWaitStart = 0;
    let headerWaitTimer = 0;
    const clearHeaderWait = () => {
      headerWaitStart = 0;
      if (headerWaitTimer) { windowRef.clearTimeout(headerWaitTimer); headerWaitTimer = 0; }
    };

    const EDITABLE_SELECTOR = 'input,textarea,select,[contenteditable="true"],[contenteditable=""]';
    const OPEN_DIALOG_SELECTOR = 'dialog[open],[role="dialog"],[role="alertdialog"],[data-hhr-patient-switcher]';
    const isEditableNode = node => Boolean(node && typeof node.closest === 'function' && node.closest(EDITABLE_SELECTOR));
    const isShortcutBlocked = target => {
      const active = documentRef.activeElement;
      const activeShadow = active?.shadowRoot?.activeElement;
      if (isEditableNode(target) || isEditableNode(active) || isEditableNode(activeShadow)) return true;
      return Boolean(documentRef.querySelector(OPEN_DIALOG_SELECTOR));
    };

    const onGlobalShortcut = event => {
      if (!currentBar || !isActive() || isOriginalMode() || event.defaultPrevented || event.repeat) return;
      if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
      const key = String(event.key || '').toLowerCase();
      const isAntecedents = event.code === 'KeyA' || key === 'a';
      const isLab = event.code === 'KeyL' || key === 'l';
      const isRecipes = event.code === 'KeyR' || key === 'r';
      const isReminders = event.code === 'KeyM' || key === 'm';
      if (!isAntecedents && !isLab && !isRecipes && !isReminders) return;
      if (isShortcutBlocked(event.target)) return;
      if (isLab && (!isLabAvailable() || !isBarModuleEnabled('exams'))) return;
      if ((isAntecedents || isRecipes) && !isBarModuleEnabled('documents')) return;
      if (isReminders && (!isModuleEnabled('nursing') || typeof globalThis.HhrFichaReminders?.open !== 'function')) return;
      event.preventDefault();
      if (isReminders) {
        globalThis.HhrFichaReminders.open();
        return;
      }
      const encId = currentBar.dataset.encounterId;
      if (isAntecedents) {
        openCenterModule('antecedents', encId, barPart(currentBar, '.hhr-ops-antecedents'));
      } else if (isLab) {
        openCenterModule('lab', encId, barPart(currentBar, '.hhr-ops-exams'), 'results');
      } else {
        openCenterModule('recipes', encId, barPart(currentBar, '.hhr-ops-recipes'));
      }
    };

    const ensureShortcutsBound = () => {
      if (shortcutsBound) return;
      documentRef.addEventListener('keydown', onGlobalShortcut);
      shortcutsBound = true;
    };

    const releaseShortcuts = () => {
      if (!shortcutsBound) return;
      documentRef.removeEventListener('keydown', onGlobalShortcut);
      shortcutsBound = false;
    };

    const {
      findNativeAccountTrigger,
      syncNativeAccountUi,
      triggerNativeAccountAction,
      cancelPendingAccountAction,
    } = ui.createNativeAccountBridge({
      documentRef, windowRef, barPart, shortName, initials, onAccountActionError,
    });

    const releaseReplacedAccount = bar => {
      const wasAppBar = Boolean(replacedTrigger || bar?.dataset.hhrOpsSlot === 'appbar');
      replacedTrigger?.removeAttribute('data-hhr-ops-replaced-account');
      replacedHeader?.removeAttribute('data-hhr-ops-header');
      replacedSlot?.removeAttribute('data-hhr-ops-account-slot');
      replacedTrigger = null;
      replacedHeader = null;
      replacedSlot = null;
      if (!bar) return;
      delete bar.dataset.hhrOpsSlot;
      delete bar.dataset.hhrNativeAccountName;
      const session = barPart(bar, '.hhr-ops-session');
      if (session) {
        session.removeAttribute('aria-haspopup');
        session.removeAttribute('aria-expanded');
        session.removeAttribute('aria-controls');
      }
      const logout = barPart(bar, '.hhr-ops-logout');
      if (logout) {
        logout.hidden = true;
        logout.setAttribute('aria-expanded', 'false');
      }
      if (wasAppBar) {
        bar.__hhrUi?.closeMenu?.();
        const latestReport = getLatestHealthPushReport();
        if (latestReport) {
          void refreshOperationsConnectionBadge(bar, true, latestReport);
        } else if (session && bar.dataset.hhrHealthAccountName) {
          const nameNode = barPart(bar, '.session-name');
          if (nameNode) nameNode.textContent = bar.dataset.hhrHealthAccountName;
          session.setAttribute('aria-label', 'Abrir conexiones · ' + bar.dataset.hhrHealthAccountName);
        } else if (session) {
          const nameNode = barPart(bar, '.session-name');
          if (nameNode) nameNode.textContent = 'Conexiones';
          session.setAttribute('aria-label', 'Abrir conexiones');
        }
      }
    };

    const renderHomeCenter = (modalRoot, encId) => {
      const main = modalRoot.querySelector('.hhr-center-main');
      const externalLinks = globalThis.HhrFavoriteLinks?.items || DEFAULT_EXTERNAL_SHORTCUTS;
      const visibleShortcuts = HOME_SHORTCUTS.filter(item =>
        isBarModuleEnabled(item.module === 'lab' || item.module === 'imaging' ? 'exams' : 'documents')
      );
      main.innerHTML = `
        <div class="hhr-center-toolbar"><h2 class="hhr-center-heading">Inicio</h2></div>
        <div class="hhr-center-content">
          <div class="hhr-home-grid">
            ${visibleShortcuts.map(item => `
              <button class="hhr-home-card" type="button" aria-label="${item.label}" data-module="${item.module}"
                ${item.flow ? 'data-flow="' + item.flow + '"' : ''}>
                <span class="hhr-home-card-icon" aria-hidden="true">${ui.icons[item.icon]}</span>
                <strong>${item.label}</strong>
                <small class="hhr-home-card-desc" aria-hidden="true">${item.desc}</small>
              </button>
            `).join('')}
          </div>
          <div class="hhr-home-footer">
            <div class="hhr-home-shortcuts">
              <span class="hhr-home-shortcuts-label">Accesos</span>
              ${externalLinks.map(item => `
                <a class="hhr-home-shortcut" href="${item.href}" target="_blank" rel="noopener noreferrer">
                  ${item.label}<span aria-hidden="true">↗</span>
                </a>
              `).join('')}
            </div>
            <button type="button" class="hhr-home-conn-link" data-home-module="connection">Revisar conexiones ›</button>
          </div>
        </div>`;
      main.querySelectorAll('.hhr-home-card').forEach(button => {
        button.addEventListener('click', () => {
          openCenterModule(button.dataset.module, encId, modalRoot.__hhrFocusReturnTarget, button.dataset.flow);
        });
      });
      main.querySelectorAll('[data-home-module]').forEach(button => {
        button.addEventListener('click', () => {
          openCenterModule(button.dataset.homeModule, encId, modalRoot.__hhrFocusReturnTarget);
        });
      });
    };

    const updateOperationsBarPosition = bar => {
      // An answer that arrives after this copy left must not put its bar back in the page.
      if (!bar || !isActive()) return;
      const standbyOff = isOriginalMode();
      if (standbyOff) {
        clearHeaderWait();
        bar.dataset.hhrOpsStandby = 'off';
        if (replacedTrigger || bar.dataset.hhrOpsSlot === 'appbar') releaseReplacedAccount(bar);
        bar.removeAttribute('data-hhr-ops-awaiting-layout');
        bar.removeAttribute('data-hhr-ops-docked');
        bar.style.removeProperty('--hhr-ops-right');
        bar.style.removeProperty('--hhr-ops-height');
        if (bar.parentElement !== documentRef.body) documentRef.body.append(bar);
        if (!windowRef.matchMedia('(max-width: 560px)').matches) {
          const headerRect = documentRef.querySelector('header.MuiAppBar-root')?.getBoundingClientRect();
          const top = headerRect && headerRect.bottom >= 42 && headerRect.bottom <= 122 ? headerRect.bottom + 5 : 69;
          bar.style.setProperty('--hhr-ops-top', Math.round(top) + 'px');
        } else {
          bar.style.removeProperty('--hhr-ops-top');
        }
        return;
      }
      delete bar.dataset.hhrOpsStandby;
      const nativeTrigger = isHeaderReplacementEnabled() ? findNativeAccountTrigger() : null;
      const nativeHeader = nativeTrigger?.closest('header.MuiAppBar-root') || null;
      const nativeSlot = nativeTrigger?.parentElement || null;
      if (nativeTrigger && nativeHeader && nativeSlot) {
        clearHeaderWait();
        if (replacedTrigger && replacedTrigger !== nativeTrigger) {
          replacedTrigger.removeAttribute('data-hhr-ops-replaced-account');
        }
        if (replacedHeader && replacedHeader !== nativeHeader) {
          replacedHeader.removeAttribute('data-hhr-ops-header');
        }
        if (replacedSlot && replacedSlot !== nativeSlot) {
          replacedSlot.removeAttribute('data-hhr-ops-account-slot');
        }
        replacedTrigger = nativeTrigger;
        replacedHeader = nativeHeader;
        replacedSlot = nativeSlot;
        nativeTrigger.toggleAttribute('data-hhr-ops-replaced-account', true);
        nativeHeader.toggleAttribute('data-hhr-ops-header', true);
        nativeSlot.toggleAttribute('data-hhr-ops-account-slot', true);
        setAttribute(bar, 'data-hhr-ops-slot', 'appbar');
        bar.removeAttribute('data-hhr-ops-awaiting-layout');
        bar.removeAttribute('data-hhr-ops-docked');
        bar.style.removeProperty('--hhr-ops-top');
        bar.style.removeProperty('--hhr-ops-right');
        bar.style.removeProperty('--hhr-ops-height');
        if (bar.classList.contains('is-idle')) bar.classList.remove('is-idle');
        if (bar.parentElement !== nativeSlot) nativeSlot.append(bar);
        const session = barPart(bar, '.hhr-ops-session');
        const accountMenu = barPart(bar, '.account-menu');
        if (session) {
          setAttribute(session, 'aria-haspopup', 'menu');
          setAttribute(session, 'aria-controls', 'hhr-account-menu');
          setAttribute(session, 'aria-expanded', String(Boolean(accountMenu && !accountMenu.hidden)));
        }
        const logout = barPart(bar, '.hhr-ops-logout');
        logout?.removeAttribute('hidden');
        syncNativeAccountUi(bar, nativeTrigger);
        return;
      }
      if (replacedTrigger || bar.dataset.hhrOpsSlot === 'appbar') {
        releaseReplacedAccount(bar);
      }
      const worklistLayout = documentRef.querySelector('[data-hhr-worklist-layout]');
      const onWorklist = isWorklistPath(windowRef.location.pathname);
      const pageHeader = onWorklist ? documentRef.querySelector('header.MuiAppBar-root') : null;
      const headerUnready = !pageHeader || Boolean(pageHeader.querySelector('.MuiSkeleton-root'));
      let awaitingHeader = false;
      if (onWorklist && isHeaderReplacementEnabled() && headerUnready) {
        if (!headerWaitStart) headerWaitStart = Date.now();
        const remaining = HEADER_WAIT_CAP_MS - (Date.now() - headerWaitStart);
        if (remaining > 0) {
          awaitingHeader = true;
          if (!headerWaitTimer) {
            headerWaitTimer = windowRef.setTimeout(() => {
              headerWaitTimer = 0;
              if (currentBar && isActive()) updateOperationsBarPosition(currentBar);
            }, remaining);
          }
        }
      } else {
        clearHeaderWait();
      }
      const waitingForWorklist = onWorklist && (!worklistLayout || awaitingHeader);
      bar.toggleAttribute('data-hhr-ops-awaiting-layout', Boolean(waitingForWorklist));
      if (waitingForWorklist) {
        if (bar.parentElement !== documentRef.body) documentRef.body.append(bar);
        return;
      }
      if (worklistLayout) {
        bar.style.removeProperty('--hhr-ops-top');
        if (bar.parentElement !== worklistLayout) worklistLayout.append(bar);
        return;
      }
      if (bar.parentElement !== documentRef.body) documentRef.body.append(bar);
      // In the compact ficha the bar aligns with the white tab strip (top, height, right edge).
      const line = documentRef.documentElement.dataset.hhrFichaTheme === 'compact' &&
        windowRef.matchMedia('(min-width: 1100px)').matches
        ? documentRef.querySelector('[data-hhr-ficha-primary]')
        : null;
      const lineRect = line?.getClientRects().length ? line.getBoundingClientRect() : null;
      if (lineRect && lineRect.height >= 28 && lineRect.top >= 0 && lineRect.top < 140) {
        bar.style.setProperty('--hhr-ops-top', Math.round(lineRect.top) + 'px');
        bar.style.setProperty('--hhr-ops-right', Math.max(0, Math.round(windowRef.innerWidth - lineRect.right)) + 'px');
        bar.style.setProperty('--hhr-ops-height', Math.round(lineRect.height) + 'px');
        bar.toggleAttribute('data-hhr-ops-docked', true);
        return;
      }
      if (bar.hasAttribute('data-hhr-ops-docked')) {
        bar.removeAttribute('data-hhr-ops-docked');
        bar.style.removeProperty('--hhr-ops-right');
        bar.style.removeProperty('--hhr-ops-height');
      }
      if (windowRef.matchMedia('(max-width: 560px)').matches) return;
      const sampledElements = typeof documentRef.elementsFromPoint === 'function'
        ? documentRef.elementsFromPoint(Math.max(1, Math.round(windowRef.innerWidth / 2)), 2)
        : [];
      const candidates = Array.from(new Set([
        ...documentRef.querySelectorAll(
          'header,[role="banner"],[class*="MuiAppBar"],[class*="appbar" i],[class*="app-bar" i]'
        ),
        ...sampledElements,
      ]))
        .map(element => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ element, rect }) => {
          if (element === bar || bar.contains(element)) return false;
          return (
            rect.top >= -4 && rect.top <= 6 &&
            rect.width >= windowRef.innerWidth * 0.65 &&
            rect.height >= 42 && rect.height <= 118 &&
            rect.bottom >= 42 && rect.bottom <= 122
          );
        })
        .sort((a, b) => b.rect.bottom - a.rect.bottom);
      const headerBottom = candidates[0]?.rect.bottom || 64;
      const dateRect = documentRef.getElementById('hhr-history-date-navigation')?.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      const top = headerBottom + 5;
      const overlapsDates = dateRect && dateRect.left < barRect.right && dateRect.right > barRect.left &&
        dateRect.bottom > top && dateRect.top < top + barRect.height;
      bar.style.setProperty('--hhr-ops-top', Math.round(overlapsDates ? dateRect.bottom + 5 : top) + 'px');
    };

    // Unpacked installs do not auto-update: surface newly published releases directly in the bar.
    const syncPolicyVisibility = bar => {
      if (!bar) return;
      const docsOn = isBarModuleEnabled('documents');
      const examsOn = isBarModuleEnabled('exams');
      const nursingOn = !isOriginalMode() && isModuleEnabled('nursing');
      const antBtn = barPart(bar, '.hhr-ops-antecedents');
      const rxBtn = barPart(bar, '.hhr-ops-recipes');
      const exBtn = barPart(bar, '.hhr-ops-exams');
      const remBtn = barPart(bar, '.hhr-account-reminders');
      if (antBtn) antBtn.hidden = !docsOn;
      if (rxBtn) rxBtn.hidden = !docsOn;
      if (exBtn) exBtn.hidden = !examsOn;
      if (remBtn) remBtn.hidden = !nursingOn;
      if (!examsOn) {
        const menu = barPart(bar, '#hhr-exams-menu');
        if (menu) menu.hidden = true;
      }
    };

    const refreshReleaseNotice = bar => {
      if (Date.now() - (bar.__hhrReleaseAskedAt || 0) < 60 * 60_000) return;
      bar.__hhrReleaseAskedAt = Date.now();
      sendMessage({ type: runtimeMessages.EXTENSION_RELEASE_STATUS }).then(status => {
        if (!isActive()) return;
        const button = barPart(bar, '.hhr-ops-update');
        if (!button) return;
        const available = status?.available === true;
        button.hidden = !available;
        if (available) {
          bar.dataset.update = status.published;
          button.dataset.tipNote =
            'Tienes la ' + status.installed + ' y está publicada la ' + status.published + '. Abre Ajustes para descargarla.';
        } else {
          delete bar.dataset.update;
        }
        updateOperationsBarPosition(bar);
      }).catch(() => {});
    };

    const ensureOperationsBar = (encId, previousBar = null) => {
      let bar = uiLifecycle.takeBar(operationsBarId);
      if (!bar && currentBar && !currentBar.isConnected) {
        currentBar.__hhrUi?.dispose?.();
        currentBar = null;
      }
      if (!bar) {
        bar = documentRef.createElement('aside');
        bar.id = operationsBarId;
        uiLifecycle.markBar(bar);
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', 'Centro de operaciones del Hospital Hanga Roa');
        const shadow = bar.attachShadow({ mode: 'open' });
        bar.__hhrRoot = shadow;
        shadow.innerHTML = `
          <style>${ui.barCss}</style>
          <button class="brand" type="button" aria-label="Abrir Centro HHR"
            data-tip="Centro HHR" data-tip-note="Abre el centro completo en el último módulo que usaste.">
            ${ui.icons.center}
            <span class="brand-status" aria-hidden="true"></span>
          </button>
          <div class="modules" role="group" aria-label="Módulos clínicos">
            ${OPERATIONS_MODULES.map(module => `
              <button class="module hhr-ops-${module.key}" type="button"
                aria-label="${module.aria}" data-tip="${module.tip}" data-tip-note="${module.note}"
                ${module.hasMenu ? 'aria-haspopup="menu" aria-expanded="false" aria-controls="hhr-exams-menu"' : ''}>
                ${ui.icons[module.icon]}
              </button>
            `).join('')}
            <div class="exams-menu" id="hhr-exams-menu" role="menu" aria-label="Tipos de exámenes" hidden>
              <button class="exam-item hhr-exams-results" type="button" role="menuitem" tabindex="-1"
                data-module="lab" data-flow="results">
                ${ui.icons.results}<strong>Ver resultados</strong><small>Laboratorio Syslab</small>
              </button>
              <button class="exam-item hhr-exams-lab" type="button" role="menuitem" tabindex="-1"
                data-module="lab" data-flow="request">
                ${ui.icons.lab}<strong>Solicitar laboratorio</strong>
              </button>
              <button class="exam-item hhr-exams-imaging" type="button" role="menuitem" tabindex="-1"
                data-module="imaging">
                ${ui.icons.imaging}<strong>Solicitar imágenes</strong>
              </button>
            </div>
          </div>
          <button class="view-toggle hhr-ops-view-toggle" type="button" role="switch" aria-checked="true"
            aria-label="Modo de la extensión en Eloísa"
            data-tip="Vista HHR · Activada"
            data-tip-note="Apaga las modificaciones en Eloísa manteniendo solo la sincronización y esta barra de herramientas, y recarga la página.">
            <span class="view-toggle-track" aria-hidden="true"><span class="view-toggle-knob"></span></span>
            <span class="view-toggle-state" aria-hidden="true">ON</span>
          </button>
          <span class="divider" aria-hidden="true"></span>
          <div class="account-wrap">
            <button class="session hhr-ops-session is-degraded" type="button" aria-label="Abrir conexiones">
              <span class="avatar-wrap" aria-hidden="true">
                <span class="avatar hhr-ops-avatar">HR</span>
                <span class="dot hhr-ops-connection-dot"></span>
              </span>
              <span class="session-copy" aria-hidden="true">
                <span class="session-name">Conexiones</span>
              </span>
              <span class="session-caret" aria-hidden="true">${ui.icons.chevronDown || ''}</span>
            </button>
            <div class="account-menu" id="hhr-account-menu" role="menu" aria-label="Cuenta y conexiones" hidden>
              <div class="account-header">
                <p class="account-fullname"></p>
                <p class="account-role"></p>
                <p class="account-facility"></p>
              </div>
              <div class="account-group">
                <button class="account-item hhr-account-connections" type="button" role="menuitem" tabindex="-1"
                  data-account-action="connections">
                  <span class="account-conn-dot hhr-account-conn-dot" aria-hidden="true"></span>
                  <span class="account-item-label">Conexiones HHR</span>
                  <span class="account-item-sub hhr-account-conn-status">Comprobando conexiones…</span>
                </button>
                <div class="account-open-pages hhr-account-open-pages" hidden>
                  <a class="account-item account-open-link" role="menuitem" tabindex="-1" data-open-page="ficha"
                    href="https://fichamedico.rayensalud.cl/" target="_blank" rel="noopener noreferrer" hidden>
                    <span class="account-open-arrow" aria-hidden="true">↗</span>
                    <span class="account-item-label">Abrir Ficha Hospitalizados</span>
                  </a>
                  <a class="account-item account-open-link" role="menuitem" tabindex="-1" data-open-page="camas"
                    href="https://hospitalizado.rayensalud.cl/" target="_blank" rel="noopener noreferrer" hidden>
                    <span class="account-open-arrow" aria-hidden="true">↗</span>
                    <span class="account-item-label">Abrir Gestión de Camas</span>
                  </a>
                  <a class="account-item account-open-link" role="menuitem" tabindex="-1" data-open-page="hhr"
                    href="https://hhr-hospitalizados.app/" target="_blank" rel="noopener noreferrer" hidden>
                    <span class="account-open-arrow" aria-hidden="true">↗</span>
                    <span class="account-item-label">Abrir HHR Hospitalizados</span>
                  </a>
                </div>
                <button class="account-item hhr-account-settings" type="button" role="menuitem" tabindex="-1"
                  data-account-action="settings">
                  ${ui.icons.settings || ''}
                  <span class="account-item-label">Ajustes y vista</span>
                </button>
                <button class="account-item hhr-account-reminders" type="button" role="menuitem" tabindex="-1"
                  data-account-action="reminders">
                  ${ui.icons.calendar || ''}
                  <span class="account-item-label">Mis recordatorios</span>
                </button>
              </div>
              <div class="account-sep" role="separator"></div>
              <div class="account-group">
                <button class="account-item hhr-account-add" type="button" role="menuitem" tabindex="-1"
                  data-account-action="add-account">
                  ${ui.icons.userAdd || ''}
                  <span class="account-item-label">Añadir cuenta</span>
                </button>
                <button class="account-item hhr-account-logout is-danger" type="button" role="menuitem" tabindex="-1"
                  data-account-action="logout">
                  ${ui.icons.logout || ''}
                  <span class="account-item-label">Cerrar sesión</span>
                </button>
              </div>
            </div>
            <span class="divider logout-divider" aria-hidden="true"></span>
            <button class="logout hhr-ops-logout" type="button" hidden aria-label="Cerrar sesión"
              aria-haspopup="dialog" aria-expanded="false" aria-controls="hhr-logout-confirm"
              data-tip="Cerrar sesión" data-tip-note="Salir de tu cuenta en Eloísa.">
              ${ui.icons.logout || ''}
            </button>
            <div class="logout-confirm" id="hhr-logout-confirm" role="dialog" aria-label="Confirmar cierre de sesión" hidden>
              <p class="logout-confirm-title">¿Cerrar sesión en Eloísa?</p>
              <p class="logout-confirm-note">Saldrás de tu cuenta actual en esta ventana.</p>
              <div class="logout-confirm-actions">
                <button class="logout-btn logout-cancel" type="button">Cancelar</button>
                <button class="logout-btn logout-proceed" type="button">Cerrar sesión</button>
              </div>
            </div>
          </div>
          <button class="update hhr-ops-update" type="button" hidden aria-label="Actualizar extensión en Ajustes"
            data-tip="Actualizar extensión" data-tip-note="">${ui.icons.update}</button>
          <div class="tip" role="tooltip"><strong></strong><span></span></div>
        `;
        const brandButton = shadow.querySelector('.brand');
        shadow.querySelector('.hhr-ops-antecedents')?.addEventListener('click', () =>
          openCenterModule('antecedents', bar.dataset.encounterId, shadow.querySelector('.hhr-ops-antecedents'))
        );
        shadow.querySelector('.hhr-ops-recipes').addEventListener('click', () =>
          openCenterModule('recipes', bar.dataset.encounterId, shadow.querySelector('.hhr-ops-recipes'))
        );
        const viewToggle = shadow.querySelector('.hhr-ops-view-toggle');
        const viewToggleState = shadow.querySelector('.view-toggle-state');
        let currentVisualTheme = fichaThemes?.cached?.() || 'compact';
        let togglingVisuals = false;
        const syncVisualToggle = theme => {
          currentVisualTheme = theme === 'off' ? 'off' : (theme || 'compact');
          const enabled = currentVisualTheme !== 'off';
          viewToggle.setAttribute('aria-checked', String(enabled));
          viewToggleState.textContent = enabled ? 'ON' : 'OFF';
          viewToggle.dataset.tip = enabled ? 'Vista HHR · Activada' : 'Eloísa original · OFF';
          viewToggle.dataset.tipNote = enabled
            ? 'Apaga las modificaciones en Eloísa manteniendo solo la sincronización y esta barra de herramientas, y recarga la página.'
            : 'Eloísa original activa sin interferencias (solo sincronización HHR y esta barra). Pulsa para reactivar y recargar.';
          if (currentBar === bar) {
            if (enabled) ensureShortcutsBound();
            else releaseShortcuts();
            updateOperationsBarPosition(bar);
          }
        };
        syncVisualToggle(currentVisualTheme);
        const stopVisualTheme = typeof fichaThemes?.observe === 'function'
          ? fichaThemes.observe(syncVisualToggle)
          : null;
        viewToggle.addEventListener('click', async () => {
          if (togglingVisuals || typeof fichaThemes?.setOriginal !== 'function') return;
          if (currentVisualTheme !== 'off') {
            const blockReason = canToggleView?.();
            if (blockReason) {
              onAccountActionError?.(blockReason);
              return;
            }
          }
          if (windowRef.navigator?.onLine === false) {
            onAccountActionError?.('Sin conexión. Vuelve a cambiar la vista cuando tengas red.');
            return;
          }
          togglingVisuals = true;
          viewToggle.disabled = true;
          try {
            await fichaThemes.setOriginal(currentVisualTheme !== 'off');
            if (windowRef.navigator?.onLine === false) {
              onAccountActionError?.('Vista guardada. Recarga la página cuando recuperes la conexión.');
              return;
            }
            reloadPage?.();
          } catch (_error) {
            onAccountActionError?.('No se pudo cambiar la vista de la extensión. Recarga la página e intenta de nuevo.');
          } finally {
            togglingVisuals = false;
            viewToggle.disabled = false;
          }
        });
        const sessionButton = shadow.querySelector('.hhr-ops-session');
        const updateButton = shadow.querySelector('.hhr-ops-update');
        updateButton.addEventListener('click', () =>
          openCenterModule('settings', bar.dataset.encounterId, updateButton)
        );
        const disposeTooltips = ui.enableBarTooltips(shadow, bar);
        ui.enableRovingFocus(shadow);
        const controller = ui.createOperationsBarController({
          root: shadow,
          host: bar,
          storageArea: chromeApi?.storage?.local,
          onOpenBrand: () => openCenterModule(undefined, bar.dataset.encounterId, brandButton),
          onExamSelect: (module, trigger, flow) => openCenterModule(module, bar.dataset.encounterId, trigger, flow),
          onSessionClick: () => openCenterModule('connection', bar.dataset.encounterId, sessionButton),
          onOpenConnections: trigger => openCenterModule('connection', bar.dataset.encounterId, trigger || sessionButton),
          onOpenSettings: trigger => openCenterModule('settings', bar.dataset.encounterId, trigger || sessionButton),
          onOpenReminders: () => { if (!isOriginalMode()) globalThis.HhrFichaReminders?.open?.(); },
          onNativeAccountAction: action => { if (!isOriginalMode()) triggerNativeAccountAction(action); },
          onOpenPage: (target, href) => {
            if (!runtimeMessages.OPEN_PAGE_REQUEST) {
              windowRef.open(href, '_blank', 'noopener,noreferrer');
              return;
            }
            void sendMessage({ type: runtimeMessages.OPEN_PAGE_REQUEST, target }).then(res => {
              if (!res || res.error) windowRef.open(href, '_blank', 'noopener,noreferrer');
            }).catch(() => { windowRef.open(href, '_blank', 'noopener,noreferrer'); });
          },
          onBeforeOpenAccountMenu: () => {
            const trigger = findNativeAccountTrigger();
            if (trigger) syncNativeAccountUi(bar, trigger);
            if (isOriginalMode()) void refreshOperationsConnectionBadge(bar);
          },
        });
        // On reinjection keep the last resolved layout until storage answers, without writing it back.
        if (previousBar && bar.hasAttribute('data-hhr-ops-awaiting-preference') &&
            !previousBar.hasAttribute('data-hhr-ops-awaiting-preference')) {
          controller.setCollapsed(previousBar.classList.contains('is-collapsed'), false);
          bar.removeAttribute('data-hhr-ops-awaiting-preference');
        }
        bar.__hhrUi = {
          ...controller,
          dispose: () => { stopVisualTheme?.(); disposeTooltips?.(); controller.dispose(); },
        };
      }
      currentBar = bar;
      const standbyOff = isOriginalMode();
      if (standbyOff) releaseShortcuts();
      else ensureShortcutsBound();
      setAttribute(bar, 'data-encounter-id', String(encId || ''));
      const labDisabled = !isLabAvailable();
      [barPart(bar, '.hhr-exams-lab'), barPart(bar, '.hhr-exams-results')].filter(Boolean).forEach(labButton => {
        setAttribute(labButton, 'aria-disabled', String(labDisabled));
        setAttribute(labButton, 'title', labDisabled ? 'Recarga la extensión para activar laboratorio' : '');
      });
      if (!standbyOff) refreshReleaseNotice(bar);
      syncPolicyVisibility(bar);
      updateOperationsBarPosition(bar);
      const latestReport = getLatestHealthPushReport();
      if (!standbyOff || latestReport) {
        void refreshOperationsConnectionBadge(bar, Boolean(latestReport), latestReport).finally(() => {
          const session = barPart(bar, '.hhr-ops-session');
          bar.dataset.connectionState =
            ['ready', 'degraded', 'offline'].find(state => session?.classList.contains('is-' + state)) || 'degraded';
          bar.__hhrUi?.scheduleIdle();
        });
      }
      return bar;
    };

    const dispose = ({ keepMarks = false } = {}) => {
      clearHeaderWait();
      releaseShortcuts();
      cancelPendingAccountAction();
      if (!keepMarks) releaseReplacedAccount(currentBar);
      currentBar?.__hhrUi?.dispose?.();
      currentBar = null;
    };

    return Object.freeze({
      barPart,
      renderHomeCenter,
      updateOperationsBarPosition,
      syncPolicyVisibility,
      refreshReleaseNotice,
      ensureOperationsBar,
      triggerNativeAccountAction,
      dispose,
    });
  };

  root.HhrOperationsBarRuntime = Object.freeze({ create, barPart, HOME_SHORTCUTS, OPERATIONS_MODULES });
})(typeof globalThis !== 'undefined' ? globalThis : self);
