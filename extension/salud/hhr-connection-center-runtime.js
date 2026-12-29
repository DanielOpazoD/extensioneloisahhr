/**
 * hhr-connection-center-runtime.js (ISOLATED world)
 *
 * Owns the connection panel and operations-bar badge. Every asynchronous result is bound to the
 * render/request epoch that started it, so responses and polling timers cannot repaint a closed,
 * replaced or disconnected panel.
 */
(() => {
  'use strict';

  if (globalThis.HhrConnectionCenterRuntime) return;

  const CONNECTION_ICONS = Object.freeze({
    ext: '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 2v4m0 12v4M4.9 4.9l2.8 2.8m8.6 8.6 2.8 2.8M2 12h4m12 0h4M4.9 19.1l2.8-2.8m8.6-8.6 2.8-2.8"/>' +
      '<circle cx="12" cy="12" r="3"/></svg>',
    ficha: '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>' +
      '<rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/></svg>',
    camas: '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M3 7v11M21 18v-5a3 3 0 0 0-3-3H3m0 4h18"/><circle cx="7.5" cy="8.5" r="1.5"/></svg>',
    hhr: '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11.2 4.7"/>' +
      '<path d="M14 11a5 5 0 0 0-7.1 0l-2.8 2.8a5 5 0 0 0 7.1 7.1l1.6-1.6"/></svg>',
  });

  const renderDriftNotice = (node, drift) => {
    if (!node) return;
    if (!drift || !drift.failureCode) {
      node.hidden = true;
      node.replaceChildren();
      return;
    }
    node.hidden = false;
    node.replaceChildren();
    const title = node.ownerDocument.createElement('strong');
    title.textContent = 'Respaldo estructural de Eloísa activo. ';
    const detail = node.ownerDocument.createTextNode('Se registró deriva 0-PHI: ');
    const code = node.ownerDocument.createElement('code');
    code.textContent = [
      String(drift.failureCode),
      drift.target ? String(drift.target) : '',
      drift.eloisaBuildId ? 'build ' + String(drift.eloisaBuildId) : '',
    ].filter(Boolean).join(' · ');
    node.append(title, detail, code);
  };

  const create = dependencies => {
    const {
      documentRef,
      windowRef,
      runtimeMessages,
      sendMessage,
      setLiveRegion,
      connectionInitials,
      connectionTimeLabel,
      operationsBarId,
    } = dependencies || {};

    if (
      !documentRef ||
      !windowRef ||
      !runtimeMessages ||
      !globalThis.HhrConnectionActionModel ||
      typeof sendMessage !== 'function' ||
      typeof setLiveRegion !== 'function' ||
      typeof connectionInitials !== 'function' ||
      typeof connectionTimeLabel !== 'function' ||
      !operationsBarId
    ) {
      throw new Error('No se pudo inicializar el runtime de conexiones HHR.');
    }
    const actionModel = globalThis.HhrConnectionActionModel;
    const presentation = globalThis.HhrConnectionPresentation;

    const panelControllers = new Map();
    let runtimeDisposed = false;
    let nextEpoch = 0;
    let nextRequestId = 0;
    let badgeEpoch = 0;
    let badgeRequestId = 0;
    let badgeCheckAt = 0;
    let badgeCheck = null;
    let badgeBar = null;

    const barPart = (bar, selector) => {
      const root = bar && bar.__hhrRoot;
      return root ? root.querySelector(selector) : null;
    };

    const repairControls = globalThis.HhrConnectionRepairControls.create({
      documentRef,
      windowRef,
      runtimeMessages,
      sendMessage,
    });

    const clearPanelTimers = controller => {
      controller.timers.forEach(timer => windowRef.clearTimeout(timer));
      controller.timers.clear();
    };

    const invalidateBadge = () => {
      badgeEpoch += 1;
      badgeRequestId += 1;
      badgeCheckAt = 0;
      badgeCheck = null;
      badgeBar = null;
    };

    const disposePanel = (root, { invalidateBadgeCache = true } = {}) => {
      const controller = panelControllers.get(root);
      if (!controller) {
        if (invalidateBadgeCache) invalidateBadge();
        return;
      }
      controller.disposed = true;
      controller.epoch = ++nextEpoch;
      controller.loadRequestId = ++nextRequestId;
      controller.actionRequestId = ++nextRequestId;
      clearPanelTimers(controller);
      panelControllers.delete(root);
      if (root.__hhrConnectionDispose === controller.dispose) {
        delete root.__hhrConnectionDispose;
      }
      if (invalidateBadgeCache) invalidateBadge();
    };

    const resetPanelWork = controller => {
      controller.epoch = ++nextEpoch;
      controller.loadRequestId = ++nextRequestId;
      controller.actionRequestId = ++nextRequestId;
      clearPanelTimers(controller);
      invalidateBadge();
      return controller.epoch;
    };

    const isPanelCurrent = (controller, epoch) =>
      !runtimeDisposed &&
      !controller.disposed &&
      controller.root.isConnected &&
      controller.root.dataset.activeModule === 'connection' &&
      panelControllers.get(controller.root) === controller &&
      controller.epoch === epoch;

    const isPanelRequestCurrent = (controller, epoch, requestKey, requestId) =>
      isPanelCurrent(controller, epoch) && controller[requestKey] === requestId;

    const schedulePanelTimer = (controller, callback, delay) => {
      const epoch = controller.epoch;
      const timer = windowRef.setTimeout(() => {
        controller.timers.delete(timer);
        if (isPanelCurrent(controller, epoch)) callback();
      }, delay);
      controller.timers.add(timer);
      return timer;
    };

    const applyBadgeReport = (bar, report, epoch, requestId) => {
      if (runtimeDisposed || epoch !== badgeEpoch || requestId !== badgeRequestId || !report || !bar.isConnected) return report;
      return presentation.renderBadgeReport(bar, report, {
        connectionInitials, connectionTimeLabel,
      });
    };

    const applyBadgeUnavailable = (bar, epoch, requestId, transportFailed) => {
      if (runtimeDisposed || epoch !== badgeEpoch || requestId !== badgeRequestId || !bar.isConnected) return null;
      return presentation.renderBadgeUnavailable(bar, transportFailed);
    };

    const refreshOperationsConnectionBadge = (bar, force = false, knownReport = null) => {
      if (runtimeDisposed || !bar || !barPart(bar, '.hhr-ops-session')) {
        return Promise.resolve(null);
      }
      if (badgeBar !== bar) {
        invalidateBadge();
        badgeBar = bar;
      }
      if (knownReport) {
        badgeEpoch += 1;
        badgeRequestId += 1;
        badgeCheck = null;
        badgeCheckAt = Date.now();
        badgeBar = bar;
        return Promise.resolve(
          applyBadgeReport(bar, knownReport, badgeEpoch, badgeRequestId)
        );
      }
      if (!force && Date.now() - badgeCheckAt < 30 * 1000) return Promise.resolve(null);
      if (badgeCheck) return badgeCheck;

      const epoch = badgeEpoch;
      const requestId = ++badgeRequestId;
      const request = sendMessage({ type: runtimeMessages.EXTENSION_HEALTH_REQUEST })
        .then(report => {
          if (epoch !== badgeEpoch || requestId !== badgeRequestId) return null;
          return report && !report.error
            ? applyBadgeReport(bar, report, epoch, requestId)
            : applyBadgeUnavailable(bar, epoch, requestId, report?.transportError === true);
        })
        .catch(() => applyBadgeUnavailable(bar, epoch, requestId, true))
        .finally(() => {
          if (epoch !== badgeEpoch || requestId !== badgeRequestId) return;
          badgeCheckAt = Date.now();
          badgeCheck = null;
        });
      badgeCheck = request;
      return request;
    };

    const renderSource = (card, source, fallbackName) => {
      const ready = source && source.status === 'ready';
      const stale = source && source.status === 'stale';
      card.className = card.className.replace(/\s+is-(?:ready|stale|missing)/g, '') +
        (ready ? ' is-ready' : stale ? ' is-stale' : ' is-missing');
      card.querySelector('.hhr-connection-status').textContent = actionModel.sourceLabel(source);
      const identity = source && source.identity || {};
      const name = identity.fullName || identity.username || fallbackName;
      const user = card.querySelector('.hhr-connection-user');
      user.childNodes[0].nodeValue = name || 'Cuenta no identificada';
      const role = identity.role || '';
      user.querySelector('.hhr-connection-detail').textContent = ready
        ? [role, connectionTimeLabel(source)].filter(Boolean).join(' · ')
        : String(source && source.message || 'Inicia sesión para continuar.');
    };

    const renderConnectionCenter = (root, _encId) => {
      if (runtimeDisposed || !root) return;
      disposePanel(root, { invalidateBadgeCache: false });
      const main = root.querySelector('.hhr-center-main');
      if (!main) return;
      main.innerHTML = `
        <div class="hhr-center-toolbar">
          <h2 class="hhr-center-heading">Conexiones</h2>
          <button class="hhr-center-action hhr-connection-refresh" type="button">Actualizar estado</button>
        </div>
        <div class="hhr-center-content">
          <section class="hhr-connection-capabilities" aria-label="Conexiones activas">
            <strong>Comprobando Ficha Hospitalizados y Gestión de Camas…</strong><p></p>
          </section>
          <div class="hhr-connection-drift" data-connection-drift role="status" hidden></div>
          <div class="hhr-connection-grid">
            <section class="hhr-connection-card hhr-connection-extension">
              <div class="hhr-connection-card-header">
                <span class="hhr-connection-icon">${CONNECTION_ICONS.ext}</span>
                <div><h3>Extensión</h3><span class="hhr-connection-status">Comprobando…</span></div>
              </div>
              <div class="hhr-connection-user">Puente Eloísa → HHR<span class="hhr-connection-detail">Leyendo versión vigente…</span></div>
            </section>
            <section class="hhr-connection-card hhr-connection-ficha">
              <div class="hhr-connection-card-header">
                <span class="hhr-connection-icon">${CONNECTION_ICONS.ficha}</span>
                <div><h3>Ficha Hospitalizados</h3><span class="hhr-connection-status">Comprobando…</span></div>
              </div>
              <div class="hhr-connection-user">Sesión clínica<span class="hhr-connection-detail">Leyendo identidad vigente…</span></div>
              <div class="hhr-connection-actions">
                <a class="hhr-center-action hhr-connection-open" data-open-card="ficha"
                  href="https://fichamedico.rayensalud.cl/" target="_blank" rel="noopener noreferrer" hidden>Abrir página ↗</a>
              </div>
            </section>
            <section class="hhr-connection-card hhr-connection-camas">
              <div class="hhr-connection-card-header">
                <span class="hhr-connection-icon">${CONNECTION_ICONS.camas}</span>
                <div><h3>Gestión de Camas</h3><span class="hhr-connection-status">Comprobando…</span></div>
              </div>
              <div class="hhr-connection-user">Cuenta Rayen
                <span class="hhr-connection-detail">Necesaria para egresos, Alta Administrativa e historial CUDYR.</span>
              </div>
              <div class="hhr-connection-actions">
                <button class="hhr-center-action hhr-center-action-primary hhr-connection-connect" type="button" hidden></button>
                <a class="hhr-center-action hhr-connection-open" data-open-card="camas"
                  href="https://hospitalizado.rayensalud.cl/" target="_blank" rel="noopener noreferrer" hidden>Abrir página ↗</a>
                <button class="hhr-center-action hhr-connection-forget" type="button" hidden>Olvidar</button>
              </div>
            </section>
            <section class="hhr-connection-card hhr-connection-hhr">
              <div class="hhr-connection-card-header">
                <span class="hhr-connection-icon">${CONNECTION_ICONS.hhr}</span>
                <div><h3>Aplicación HHR</h3><span class="hhr-connection-status">Comprobando…</span></div>
              </div>
              <div class="hhr-connection-user">Enlace con el censo<span class="hhr-connection-detail">Comprobando el relé HHR…</span></div>
              <div class="hhr-connection-actions">
                <a class="hhr-center-action hhr-connection-open" data-open-card="hhr"
                  href="https://hhr-hospitalizados.app/" target="_blank" rel="noopener noreferrer" hidden>Abrir página ↗</a>
              </div>
            </section>
          </div>
          <div class="hhr-connection-tools">
            <button class="hhr-center-action hhr-center-action-primary hhr-connection-repair" type="button" hidden></button>
            <button class="hhr-center-action hhr-connection-copy" type="button">Copiar diagnóstico</button>
          </div>
          <div class="hhr-connection-privacy">
            <strong>Acceso protegido.</strong> La contraseña se ingresa únicamente en la página oficial de Rayen.
            La extensión conserva temporalmente el token de acceso durante esta sesión de Chrome y lo elimina al
            olvidar la conexión, recargar la extensión o cerrar el navegador.
          </div>
          <div class="hhr-connection-feedback" role="status" aria-live="polite" aria-atomic="true"></div>
        </div>
      `;

      const controller = {
        root,
        epoch: ++nextEpoch,
        loadRequestId: 0,
        actionRequestId: 0,
        timers: new Set(),
        disposed: false,
        shouldRenewSession: false,
        dispose: null,
      };
      controller.dispose = () => disposePanel(root);
      panelControllers.set(root, controller);
      root.__hhrConnectionDispose = controller.dispose;

      const fichaCard = main.querySelector('.hhr-connection-ficha');
      const camasCard = main.querySelector('.hhr-connection-camas');
      const extensionCard = main.querySelector('.hhr-connection-extension');
      const hhrCard = main.querySelector('.hhr-connection-hhr');
      const connect = main.querySelector('.hhr-connection-connect');
      const forget = main.querySelector('.hhr-connection-forget');
      const openFicha = main.querySelector('[data-open-card="ficha"]');
      const openCamas = main.querySelector('[data-open-card="camas"]');
      const openHhr = main.querySelector('[data-open-card="hhr"]');
      const refresh = main.querySelector('.hhr-connection-refresh');
      const repair = main.querySelector('.hhr-connection-repair');
      const copy = main.querySelector('.hhr-connection-copy');
      const driftNotice = main.querySelector('[data-connection-drift]');
      const feedback = main.querySelector('.hhr-connection-feedback');
      let latestReport = null;

      const setFeedback = (message, error = false) => {
        feedback.className = 'hhr-connection-feedback' + (error ? ' is-error' : '');
        setLiveRegion(feedback, message, error ? 'error' : '');
      };
      const readReport = provided => provided ? Promise.resolve(provided) : sendMessage({ type: runtimeMessages.EXTENSION_HEALTH_REQUEST });
      const reportOption = options => options && options.report;
      const renderPanelUnavailable = transportFailed => {
        [extensionCard, fichaCard, camasCard, hhrCard].forEach((card, index) => {
          card.classList.remove('is-ready', 'is-stale');
          card.classList.add('is-missing');
          card.querySelector('.hhr-connection-status').textContent = index === 0 && transportFailed
            ? 'Sin respuesta' : 'No comprobado';
        });
        [[fichaCard, 'Sesión clínica'], [camasCard, 'Cuenta Rayen'], [hhrCard, 'Enlace con el censo']]
          .forEach(([card, label]) => {
            const user = card.querySelector('.hhr-connection-user');
            user.childNodes[0].nodeValue = label;
            user.querySelector('.hhr-connection-detail').textContent = 'Pendiente de comprobación.';
          });
        extensionCard.querySelector('.hhr-connection-detail').textContent = transportFailed
          ? 'Comprueba la extensión en Chrome y reintenta.' : 'Reintenta la comprobación.';
        connect.hidden = true;
        repair.hidden = true;
        forget.hidden = true;
        [openFicha, openCamas, openHhr].forEach(link => { if (link) link.hidden = true; });
        latestReport = null;
        renderDriftNotice(driftNotice, null);
        main.querySelector('.hhr-connection-capabilities strong').textContent = 'No se pudo comprobar la conexión';
        main.querySelector('.hhr-connection-capabilities p').textContent = 'Actualiza el estado para ver las herramientas disponibles.';
      };
      const load = async options => {
        const epoch = controller.epoch;
        const requestId = ++nextRequestId;
        controller.loadRequestId = requestId;
        if (!isPanelRequestCurrent(controller, epoch, 'loadRequestId', requestId)) return null;
        refresh.disabled = true;
        const { report, transportFailed } = await presentation.readHealth(
          () => readReport(reportOption(options))
        );
        if (!isPanelRequestCurrent(controller, epoch, 'loadRequestId', requestId)) return null;
        refresh.disabled = false;
        if (presentation.isUnavailable(report)) {
          const connectionFailed = presentation.isTransportFailure(report, transportFailed);
          renderPanelUnavailable(connectionFailed);
          setFeedback(connectionFailed
            ? 'La extensión no responde. Comprueba su estado en Chrome y pulsa Actualizar estado.'
            : (report && report.error) || 'No se pudo comprobar la conexión.', true);
          return null;
        }
        const ficha = report.fichaMedico || {};
        const camas = report.gestionCamas || {};
        const hhr = report.hhr || {};
        latestReport = report;
        renderDriftNotice(driftNotice, report.eloisaDrift);
        const capability = presentation.capabilities(report);
        main.querySelector('.hhr-connection-capabilities strong').textContent = capability.summary;
        main.querySelector('.hhr-connection-capabilities p').textContent = capability.details.join(' ');
        renderSource(extensionCard, {
          status: 'ready',
          reason: 'connected',
          message: 'Generación ' + repairControls.shortGeneration(report.runtimeGeneration),
        }, 'Versión ' + String(report.version || 'desconocida'));
        extensionCard.querySelector('.hhr-connection-detail').textContent =
          'Extensión disponible en este navegador.';
        const fichaName = ficha.identity && ficha.identity.fullName || 'Sesión de Ficha Hospitalizados';
        renderSource(fichaCard, ficha, fichaName);
        renderSource(camasCard, camas, 'Cuenta autenticada en Gestión de Camas');
        renderSource(hhrCard, hhr, 'Enlace HHR');
        hhrCard.querySelector('.hhr-connection-detail').textContent =
          String(hhr.message || 'La pestaña HHR no está disponible.');
        const nextAction = actionModel.derive(report);
        controller.shouldRenewSession = nextAction.renewGestionCamas === true;
        connect.hidden = nextAction.action !== 'connect-gc';
        connect.textContent = nextAction.actionLabel;
        repair.hidden = nextAction.action !== 'repair';
        repair.textContent = nextAction.actionLabel;
        forget.hidden = camas.status !== 'ready' && camas.status !== 'stale';
        if (openFicha) openFicha.hidden = ficha.status === 'ready';
        if (openCamas) openCamas.hidden = camas.status === 'ready';
        if (openHhr) openHhr.hidden = hhr.status === 'ready';
        const bar = documentRef.getElementById(operationsBarId);
        void refreshOperationsConnectionBadge(bar, true, report);
        return report;
      };

      const pollUntilConnected = epoch => {
        let attempts = 0;
        const poll = async () => {
          if (!isPanelCurrent(controller, epoch)) return;
          const report = await load();
          if (!isPanelCurrent(controller, epoch)) return;
          if (report && report.gestionCamas && report.gestionCamas.status === 'ready') {
            connect.disabled = false;
            setFeedback('Gestión de Camas quedó conectada. Puedes continuar trabajando en Ficha Hospitalizados.');
            return;
          }
          attempts += 1;
          if (attempts >= 120) {
            connect.disabled = false;
            setFeedback('No se detectó una sesión. Completa el acceso en la ventana oficial y vuelve a comprobar.', true);
            return;
          }
          schedulePanelTimer(controller, poll, 1000);
        };
        schedulePanelTimer(controller, poll, 700);
      };

      refresh.addEventListener('click', () => { void load(); });
      [openFicha, openCamas, openHhr].filter(Boolean).forEach(link => {
        link.addEventListener('click', event => {
          if (!runtimeMessages.OPEN_PAGE_REQUEST ||
              event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          const target = link.dataset.openCard;
          if (!target) return;
          event.preventDefault();
          void sendMessage({ type: runtimeMessages.OPEN_PAGE_REQUEST, target }).then(res => {
            if (!res || res.error) windowRef.open(link.href, '_blank', 'noopener,noreferrer');
          }).catch(() => { windowRef.open(link.href, '_blank', 'noopener,noreferrer'); });
        });
      });
      repairControls.attach({
        repair,
        copy,
        beginAction: () => {
          const epoch = resetPanelWork(controller);
          const requestId = ++nextRequestId;
          controller.actionRequestId = requestId;
          return { epoch, requestId };
        },
        isActionCurrent: ({ epoch, requestId }) =>
          isPanelRequestCurrent(controller, epoch, 'actionRequestId', requestId),
        setFeedback,
        load,
        getReport: () => latestReport,
        rememberReport: report => { latestReport = report; },
      });
      connect.addEventListener('click', async () => {
        const epoch = resetPanelWork(controller);
        refresh.disabled = false;
        const requestId = ++nextRequestId;
        controller.actionRequestId = requestId;
        if (!isPanelRequestCurrent(controller, epoch, 'actionRequestId', requestId)) return;
        connect.disabled = true;
        forget.disabled = true;
        setFeedback('Abriendo la página oficial de Gestión de Camas…');
        const response = await sendMessage({
          type: runtimeMessages.GC_CONNECT_REQUEST,
          renew: controller.shouldRenewSession,
        });
        if (!isPanelRequestCurrent(controller, epoch, 'actionRequestId', requestId)) return;
        if (!response || response.error) {
          connect.disabled = false;
          forget.disabled = false;
          setFeedback((response && response.error) || 'No se pudo abrir Gestión de Camas.', true);
          return;
        }
        forget.disabled = false;
        setFeedback(response.message || 'Completa el acceso en la ventana oficial de Rayen.');
        pollUntilConnected(epoch);
      });
      forget.addEventListener('click', async () => {
        const epoch = resetPanelWork(controller);
        refresh.disabled = false;
        const requestId = ++nextRequestId;
        controller.actionRequestId = requestId;
        if (!isPanelRequestCurrent(controller, epoch, 'actionRequestId', requestId)) return;
        forget.disabled = true;
        connect.disabled = true;
        const response = await sendMessage({ type: runtimeMessages.GC_DISCONNECT_REQUEST });
        if (!isPanelRequestCurrent(controller, epoch, 'actionRequestId', requestId)) return;
        forget.disabled = false;
        connect.disabled = false;
        if (!response || response.error) {
          setFeedback((response && response.error) || 'No se pudo olvidar la conexión.', true);
          return;
        }
        setFeedback('La sesión temporal de Gestión de Camas fue eliminada de la extensión.');
        await load();
      });
      void load();
    };

    const dispose = () => {
      if (runtimeDisposed) return;
      runtimeDisposed = true;
      Array.from(panelControllers.keys()).forEach(root => disposePanel(root));
      invalidateBadge();
    };

    return Object.freeze({
      renderConnectionCenter,
      refreshOperationsConnectionBadge,
      invalidateConnectionState: root => disposePanel(root),
      dispose,
    });
  };

  globalThis.HhrConnectionCenterRuntime = Object.freeze({ create });
})();
