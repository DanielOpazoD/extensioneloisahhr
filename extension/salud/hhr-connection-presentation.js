/** Shared, identity-free connection states for Ficha and Gestión de Camas. */
(function (root) {
  'use strict';
  const readHealth = async load => {
    try { return { report: await load(), transportFailed: false }; }
    catch (_error) { return { report: null, transportFailed: true }; }
  };
  const isTransportFailure = (report, transportFailed) =>
    transportFailed || report?.transportError === true;
  const isUnavailable = report => !report || Boolean(report.error);
  const capabilities = report => {
    const ficha = report?.fichaMedico || {};
    const camas = report?.gestionCamas || {};
    const fichaReady = ficha.status === 'ready';
    const camasReady = camas.status === 'ready';
    const expiring = source => source.expiring === true ||
      (Number.isFinite(source.remainingSeconds) && source.remainingSeconds >= 0 && source.remainingSeconds < 240);
    const networkOffline = ficha.reason === 'network_offline' || camas.reason === 'network_offline';
    const serverDown = ficha.reason === 'server_unavailable' || camas.reason === 'server_unavailable';
    return {
      summary: networkOffline
        ? 'Sin conexión a red local'
        : serverDown
          ? 'Servidor de Eloísa sin respuesta'
          : !fichaReady
            ? 'Conecta Ficha Hospitalizados'
            : expiring(ficha)
              ? 'Renueva Ficha Hospitalizados'
              : expiring(camas)
                ? 'Renueva Gestión de Camas'
                : camasReady
                  ? 'Todo conectado'
                  : 'Gestión de Camas pendiente',
      details: [
        networkOffline
          ? 'Revisa la red del equipo antes de reintentar.'
          : serverDown
            ? 'Tu equipo y la extensión están operativos; reintenta en unos instantes.'
            : !fichaReady
              ? 'Inicia sesión en Ficha Hospitalizados para activar las herramientas.'
              : camasReady
                ? 'Ficha Hospitalizados y Gestión de Camas listas.'
                : 'Ficha Hospitalizados lista. Conecta Gestión de Camas para sincronizar egresos y CUDYR.',
      ],
    };
  };
  const renderBadgeReport = (bar, report, { connectionInitials, connectionTimeLabel }) => {
    const part = selector => bar.__hhrRoot?.querySelector(selector);
    const button = part('.hhr-ops-session');
    if (!button) return report;
    const ficha = report.fichaMedico || {};
    const camas = report.gestionCamas || {};
    const identity = ficha.identity || {};
    const appBarSlot = bar.dataset.hhrOpsSlot === 'appbar';
    if (identity.fullName) bar.dataset.hhrHealthAccountName = identity.fullName;
    else delete bar.dataset.hhrHealthAccountName;
    const fullName = appBarSlot
      ? bar.dataset.hhrNativeAccountName || identity.fullName || 'Sesión HHR'
      : identity.fullName || 'Sesión HHR';
    const displayName = appBarSlot
      ? globalThis.HhrConnectionLabels?.shortName?.(fullName) || fullName
      : fullName;
    const state = ficha.status !== 'ready'
      ? 'is-offline'
      : camas.status === 'ready' ? 'is-ready' : 'is-degraded';
    const tone = state.slice(3);
    if (bar.dataset) bar.dataset.connectionState = tone;
    const modal = bar.ownerDocument?.getElementById?.('hhr-prescription-print-modal');
    if (modal) modal.dataset.connectionState = tone;
    button.classList.remove('is-ready', 'is-degraded', 'is-offline');
    button.classList.add(state);
    button.querySelector('.hhr-ops-avatar').textContent = connectionInitials(fullName);
    const sessionName = button.querySelector('.session-name');
    if (sessionName) sessionName.textContent = displayName;
    const details = [
      ficha.status === 'ready' ? 'Ficha Hospitalizados conectada' : 'Ficha Hospitalizados no conectada',
      camas.status === 'ready'
        ? 'Gestión de Camas · ' + connectionTimeLabel(camas)
        : 'Gestión de Camas no conectada',
    ];
    const prefix = appBarSlot ? 'Cuenta y conexiones' : 'Abrir conexiones';
    button.setAttribute('aria-label', [prefix, fullName, ...details].join(' · '));
    const connDot = part('.hhr-account-conn-dot');
    if (connDot) {
      connDot.classList.remove('is-ready', 'is-degraded', 'is-offline');
      connDot.classList.add(state);
    }
    const connStatus = part('.hhr-account-conn-status');
    if (connStatus) connStatus.textContent = capabilities(report).summary;
    const openPages = part('.hhr-account-open-pages');
    if (openPages) {
      const closed = {
        ficha: ficha.status !== 'ready',
        camas: camas.status !== 'ready',
        hhr: Boolean(report.hhr && report.hhr.status !== 'ready'),
      };
      let anyClosed = false;
      for (const [key, isClosed] of Object.entries(closed)) {
        const link = openPages.querySelector(`[data-open-page="${key}"]`);
        if (link) link.hidden = !isClosed;
        if (isClosed) anyClosed = true;
      }
      openPages.hidden = !anyClosed;
    }
    const menuFullName = part('.account-fullname');
    if (menuFullName && !menuFullName.textContent.trim()) menuFullName.textContent = fullName;
    return report;
  };
  const renderBadgeUnavailable = (bar, transportFailed) => {
    const part = selector => bar.__hhrRoot?.querySelector(selector);
    const button = part('.hhr-ops-session');
    if (!button) return null;
    if (bar.dataset) bar.dataset.connectionState = 'offline';
    const modal = bar.ownerDocument?.getElementById?.('hhr-prescription-print-modal');
    if (modal) modal.dataset.connectionState = 'offline';
    button.classList.remove('is-ready', 'is-degraded');
    button.classList.add('is-offline');
    const appBarSlot = bar.dataset.hhrOpsSlot === 'appbar';
    const label = transportFailed ? 'Extensión sin respuesta' : 'Estado no disponible';
    const prefix = appBarSlot ? 'Cuenta y conexiones' : 'Abrir conexiones';
    button.setAttribute('aria-label', prefix + ' · ' + label);
    const connDot = part('.hhr-account-conn-dot');
    if (connDot) {
      connDot.classList.remove('is-ready', 'is-degraded');
      connDot.classList.add('is-offline');
    }
    const connStatus = part('.hhr-account-conn-status');
    if (connStatus) connStatus.textContent = label;
    const openPages = part('.hhr-account-open-pages');
    if (openPages) {
      openPages.hidden = true;
      openPages.querySelectorAll('[data-open-page]').forEach(link => { link.hidden = true; });
    }
    return null;
  };
  const renderIndicatorUnavailable = (host, part) => {
    host.dataset.tone = 'offline';
    part('.summary').textContent = 'Pestaña desactualizada';
    part('.trigger').setAttribute(
      'aria-label', 'Extensión Eloísa: pestaña desactualizada; abre una pestaña nueva'
    );
    part('.version').textContent = 'sin enlace';
    part('.primary').hidden = true;
    part('.feedback').textContent =
      'Esta pestaña perdió el enlace con la extensión. Ábrela nuevamente desde una conexión vigente.';
  };
  root.HhrConnectionPresentation = Object.freeze({
    readHealth, isTransportFailure, isUnavailable, capabilities,
    renderBadgeReport, renderBadgeUnavailable, renderIndicatorUnavailable,
  });
})(typeof self !== 'undefined' ? self : globalThis);
