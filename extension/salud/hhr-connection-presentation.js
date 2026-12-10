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
                  ? 'Ficha Hospitalizados y Gestión de Camas conectadas'
                  : 'Ficha Hospitalizados conectada · Gestión de Camas pendiente',
      details: [
        networkOffline
          ? 'Este equipo está sin conexión a la red local. Revisa la red antes de reintentar.'
          : serverDown
            ? 'El servidor de Eloísa no responde (5xx o tiempo agotado); tu equipo y la extensión están operativos.'
            : fichaReady ? 'Ficha Hospitalizados conectada.' : 'Inicia sesión en Ficha Hospitalizados.',
        camasReady ? 'Gestión de Camas conectada.' : 'Conecta Gestión de Camas.',
        'Syslab se comprueba al abrir resultados de laboratorio.',
      ],
    };
  };
  const renderSource = (card, source, fallbackName, actionModel, connectionTimeLabel) => {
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
  const renderPanelUnavailable = ({ extensionCard, fichaCard, camasCard, hhrCard,
    connect, repair, forget, transportFailed }) => {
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
    readHealth, isTransportFailure, isUnavailable, capabilities, renderSource, renderPanelUnavailable,
    renderBadgeReport, renderBadgeUnavailable, renderIndicatorUnavailable,
  });
})(typeof self !== 'undefined' ? self : globalThis);
