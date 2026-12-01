/**
 * Floating operations bar (Shadow DOM) and Centro HHR home shortcuts view.
 * Renders without injecting the heavy light-DOM Centro HHR modal stylesheet.
 */
(function (root) {
  'use strict';
  if (root.HhrOperationsBarRuntime) return;

  const HOME_SHORTCUTS = Object.freeze([
    { module: 'recipes', icon: 'recipes', label: 'Abrir recetas' },
    { module: 'lab', flow: 'results', icon: 'results', label: 'Ver resultados' },
    { module: 'lab', flow: 'request', icon: 'lab', label: 'Solicitar laboratorio' },
    { module: 'imaging', flow: 'request', icon: 'imaging', label: 'Solicitar imágenes' },
  ]);

  const OPERATIONS_MODULES = Object.freeze([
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

    const renderHomeCenter = (modalRoot, encId) => {
      const main = modalRoot.querySelector('.hhr-center-main');
      main.innerHTML = `
        <div class="hhr-center-toolbar"><h2 class="hhr-center-heading">Inicio</h2></div>
        <div class="hhr-center-content">
          <div class="hhr-home-grid">
            ${HOME_SHORTCUTS.map(item => `
              <button class="hhr-home-card" type="button" data-module="${item.module}"
                ${item.flow ? 'data-flow="' + item.flow + '"' : ''}>
                <span class="hhr-home-card-icon" aria-hidden="true">${ui.icons[item.icon]}</span>
                <strong>${item.label}</strong>
              </button>
            `).join('')}
          </div>
        </div>`;
      main.querySelectorAll('.hhr-home-card').forEach(button => {
        button.addEventListener('click', () => {
          openCenterModule(button.dataset.module, encId, modalRoot.__hhrFocusReturnTarget, button.dataset.flow);
        });
      });
    };

    const updateOperationsBarPosition = bar => {
      // An answer that arrives after this copy left must not put its bar back in the page.
      if (!bar || !isActive()) return;
      const worklistLayout = documentRef.querySelector('[data-hhr-worklist-layout]');
      const waitingForWorklist = !worklistLayout && isWorklistPath(windowRef.location.pathname);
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

    const ensureOperationsBar = encId => {
      let bar = uiLifecycle.takeBar(operationsBarId);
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
            <img class="brand-logo" alt="" aria-hidden="true">
            <span class="brand-status" aria-hidden="true"></span>
          </button>
          <span class="divider" aria-hidden="true"></span>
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
                ${ui.icons.lab}<strong>Ver resultados</strong><small>Laboratorio Syslab</small>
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
          <span class="divider" aria-hidden="true"></span>
          <button class="session hhr-ops-session is-degraded" type="button" aria-label="Abrir conexiones">
            <span class="avatar-wrap" aria-hidden="true">
              <span class="avatar hhr-ops-avatar">HHR</span>
              <span class="dot hhr-ops-connection-dot"></span>
            </span>
            <span class="session-copy" aria-hidden="true">
              <span class="session-name">Conexiones</span>
            </span>
          </button>
          <button class="update hhr-ops-update" type="button" hidden aria-label="Hay una versión nueva de la extensión"
            data-tip="Versión nueva" data-tip-note="">Actualizar</button>
          <div class="tip" role="tooltip"><strong></strong><span></span></div>
        `;
        try {
          shadow.querySelector('.brand-logo').src = chromeApi.runtime.getURL('icons/hhr-logo.svg');
        } catch (_error) {
          shadow.querySelector('.brand-logo').remove();
        }
        const brandButton = shadow.querySelector('.brand');
        shadow.querySelector('.hhr-ops-recipes').addEventListener('click', () =>
          openCenterModule('recipes', bar.dataset.encounterId, shadow.querySelector('.hhr-ops-recipes'))
        );
        const sessionButton = shadow.querySelector('.hhr-ops-session');
        sessionButton.addEventListener('click', () =>
          openCenterModule('connection', bar.dataset.encounterId, sessionButton)
        );
        const updateButton = shadow.querySelector('.hhr-ops-update');
        updateButton.addEventListener('click', () =>
          openCenterModule('settings', bar.dataset.encounterId, updateButton)
        );
        ui.enableBarTooltips(shadow, bar);
        ui.enableRovingFocus(shadow);
        bar.__hhrUi = ui.createOperationsBarController({
          root: shadow,
          host: bar,
          storageArea: chromeApi?.storage?.local,
          onOpenBrand: () => openCenterModule(undefined, bar.dataset.encounterId, brandButton),
          onExamSelect: (module, trigger, flow) => openCenterModule(module, bar.dataset.encounterId, trigger, flow),
        });
      }
      bar.dataset.encounterId = encId || '';
      const labDisabled = !isLabAvailable();
      [barPart(bar, '.hhr-exams-lab'), barPart(bar, '.hhr-exams-results')].filter(Boolean).forEach(labButton => {
        labButton.setAttribute('aria-disabled', String(labDisabled));
        labButton.title = labDisabled ? 'Recarga la extensión para activar laboratorio' : '';
      });
      refreshReleaseNotice(bar);
      updateOperationsBarPosition(bar);
      const latestReport = getLatestHealthPushReport();
      void refreshOperationsConnectionBadge(bar, Boolean(latestReport), latestReport).finally(() => {
        const session = barPart(bar, '.hhr-ops-session');
        bar.dataset.connectionState =
          ['ready', 'degraded', 'offline'].find(state => session?.classList.contains('is-' + state)) || 'degraded';
        bar.__hhrUi?.scheduleIdle();
      });
      return bar;
    };

    return Object.freeze({
      barPart,
      renderHomeCenter,
      updateOperationsBarPosition,
      refreshReleaseNotice,
      ensureOperationsBar,
    });
  };

  root.HhrOperationsBarRuntime = Object.freeze({ create, barPart, HOME_SHORTCUTS, OPERATIONS_MODULES });
})(typeof globalThis !== 'undefined' ? globalThis : self);
