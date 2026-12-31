/** Compact, connection-only HHR surface for Gestión de Camas. */
(function (root) {
  'use strict';
  if (root.HhrGestionCamasConnectionIndicator) return;
  const HOST_ID = 'hhr-gc-connection-indicator';
  const OWNER = 'hhrGcIndicatorOwner';
  const HEALTH_PUSH_TYPE = 'RAYEN_EXTENSION_HEALTH_PUSH';

  const create = ({
    documentRef,
    windowRef,
    chromeApi,
    runtimeMessages,
    actionModel,
    isUserActivationAllowed,
  }) => {
    if (!documentRef || !windowRef || !chromeApi || !runtimeMessages || !actionModel) {
      throw new Error('No se pudo inicializar el indicador HHR de Gestión de Camas.');
    }

    let disposed = false;
    const token = Math.random().toString(36).slice(2);
    const hadRuntimeId = Boolean(chromeApi?.runtime?.id);
    const owned = () => !disposed && documentRef.documentElement?.dataset?.[OWNER] === token &&
      (!hadRuntimeId || Boolean(chromeApi?.runtime?.id));
    let host = null;
    let shadow = null;
    let latestReport = null;
    let requestEpoch = 0;
    let actionInFlight = false;
    let refreshInFlight = 0;
    const healthPushOrdering = root.HhrHealthPushOrderingRuntime?.createReceiver?.() || { accept: () => false };
    const allowsUserAction = event => typeof isUserActivationAllowed === 'function'
      ? isUserActivationAllowed(event)
      : Boolean(event?.isTrusted && windowRef.navigator?.userActivation?.isActive);

    const sendMessage = message => Promise.resolve(chromeApi.runtime.sendMessage(message));
    const reportFromResponse = response => response?.report;
    const part = selector => shadow && shadow.querySelector(selector);
    const updateActionDisabled = () => {
      const action = part('.primary');
      if (action) action.disabled = actionInFlight || refreshInFlight > 0;
    };
    const css = `
      :host {
        --ink: var(--hhr-ficha-ink, #212121);
        --muted: var(--hhr-ficha-muted, #666);
        --surface: var(--hhr-ficha-surface, #fff);
        --band: var(--hhr-ficha-band, #f2f6f4);
        --line: var(--hhr-ficha-line, #dce5e2);
        --action: var(--hhr-ficha-action, #285f59);
        --action-hover: var(--hhr-ficha-action-fill-hover, #1f4d48);
        --focus: var(--hhr-ficha-focus, #086b63);
        --ready: var(--hhr-ficha-accent, #31877c);
        --stale: var(--hhr-ficha-flag, #b5793f);
        --alarm: var(--hhr-ficha-alarm, #c62828);
        --attention: var(--hhr-ficha-attention-ink, #7a4510);
        --missing: var(--hhr-ficha-tool, #8a9692);
        position: fixed; top: 72px; right: 18px; z-index: var(--hhr-layer-top, 2147483100);
        font-family: var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
        color: var(--ink);
      }
      *, *::before, *::after { box-sizing: border-box; }
      button { font: inherit; }
      button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
      .trigger {
        display: flex; align-items: center; gap: 7px; min-height: 38px; padding: 5px 10px 5px 6px;
        border: 1px solid var(--line); border-radius: var(--hhr-ficha-radius-pill, 999px);
        background: var(--surface); color: var(--ink); cursor: pointer;
        box-shadow: var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%));
      }
      .brand {
        position: relative; display: grid; place-items: center;
        width: var(--hhr-ficha-control, 28px); height: var(--hhr-ficha-control, 28px);
        border-radius: 50%; background: var(--band);
      }
      .brand img { width: 23px; height: 19px; object-fit: contain; }
      .dot {
        position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px;
        border: 2px solid var(--surface); border-radius: 50%; background: var(--stale);
      }
      :host([data-tone="ready"]) .dot { background: var(--ready); }
      :host([data-tone="offline"]) .dot { background: var(--alarm); }
      :host([data-tone="checking"]) .dot { background: var(--action); animation: pulse 1.2s ease-in-out infinite; }
      .copy { display: grid; gap: 1px; text-align: left; }
      .copy strong { font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600); }
      .summary {
        max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        color: var(--muted); font-size: var(--hhr-ficha-text-tag, .6875rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      .panel {
        position: absolute; top: calc(100% + 8px); right: 0; width: 310px; padding: 13px;
        border: 1px solid var(--line); border-radius: var(--hhr-ficha-radius, 8px);
        background: var(--surface);
        box-shadow: var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%));
      }
      .panel[hidden] { display: none; }
      .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 11px; }
      .head strong { font-size: var(--hhr-ficha-text-body, .8125rem); }
      .version {
        color: var(--muted); font-size: var(--hhr-ficha-text-tag, .6875rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      .sources { display: grid; gap: 9px; }
      .source { display: grid; grid-template-columns: 8px 1fr; gap: 7px; }
      .source-dot { width: 7px; height: 7px; margin-top: 4px; border-radius: 50%; background: var(--missing); }
      .source[data-status="ready"] .source-dot { background: var(--ready); }
      .source[data-status="stale"] .source-dot { background: var(--stale); }
      .source strong { display: block; font-size: var(--hhr-ficha-text-meta, .75rem); }
      .source span {
        display: block; margin-top: 1px; color: var(--muted);
        font-size: var(--hhr-ficha-text-tag, .6875rem); line-height: 1.35;
      }
      .feedback {
        min-height: 0; margin-top: 9px; color: var(--attention);
        font-size: var(--hhr-ficha-text-tag, .6875rem); line-height: 1.35;
      }
      .feedback:empty { display: none; }
      .actions { display: flex; justify-content: flex-end; margin-top: 10px; }
      .primary {
        min-height: var(--hhr-ficha-control, 28px); padding: 5px 10px; border: 0;
        border-radius: var(--hhr-ficha-button-radius, 6px); background: var(--action); color: var(--surface);
        font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600); cursor: pointer;
      }
      .primary:hover:not(:disabled) { background: var(--action-hover); }
      .primary[hidden] { display: none; }
      .primary:disabled { cursor: progress; opacity: .58; }
      @keyframes pulse { 50% { opacity: .38; } }
      @media (max-width: 680px) {
        :host { top: auto; right: 12px; bottom: 42px; }
        .copy { display: none; }
        .trigger { padding-right: 6px; }
        .panel { position: fixed; right: 12px; bottom: 88px; top: auto; width: min(310px, calc(100vw - 24px)); }
      }
      @media (prefers-reduced-motion: reduce) { .dot { animation: none !important; } }
      @media (forced-colors: active) {
        .trigger, .panel { border: 1px solid CanvasText; background: Canvas; }
        .dot, .source-dot { forced-color-adjust: none; }
      }
    `;

    const rowMarkup = (key, label) => `
      <div class="source source-${key}" data-status="missing">
        <span class="source-dot" aria-hidden="true"></span>
        <div><strong>${label}</strong><span>Comprobando…</span></div>
      </div>`;

    const renderSource = (key, source) => {
      const row = part('.source-' + key);
      if (!row) return;
      row.dataset.status = source && source.status || 'missing';
      row.querySelector('span:last-child').textContent = actionModel.sourceLabel(source);
    };
    const renderReport = report => {
      latestReport = report;
      const model = actionModel.derive(report);
      host.dataset.tone = model.tone;
      part('.summary').textContent = model.summary;
      part('.trigger').setAttribute('aria-label', 'Extensión Eloísa: ' + model.summary);
      part('.version').textContent = report && report.version ? 'v' + report.version : 'sin reporte';
      renderSource('ficha', report && report.fichaMedico);
      renderSource('camas', report && report.gestionCamas);
      renderSource('hhr', report && report.hhr);
      const action = part('.primary');
      action.hidden = model.action === 'none';
      action.textContent = model.actionLabel || '';
    };

    const renderUnavailable = () => {
      latestReport = null;
      root.HhrConnectionPresentation.renderIndicatorUnavailable(host, part);
    };
    const refresh = async providedReport => {
      const epoch = ++requestEpoch;
      refreshInFlight += 1;
      updateActionDisabled();
      if (!latestReport) renderReport(null);
      try {
        const report = providedReport ?? await sendMessage({ type: runtimeMessages.EXTENSION_HEALTH_REQUEST });
        if (disposed || epoch !== requestEpoch) return null;
        if (!report || report.error) throw new Error(report && report.error || 'Sin reporte');
        part('.feedback').textContent = '';
        renderReport(report);
        return report;
      } catch (_error) {
        if (!disposed && epoch === requestEpoch) renderUnavailable();
        return null;
      } finally {
        refreshInFlight -= 1;
        updateActionDisabled();
      }
    };

    const responseFeedback = response => {
      if (response && response.requiresLogin) {
        return 'Completa el inicio de sesión en las pestañas nuevas y vuelve a esta vista.';
      }
      if (response && (response.error || response.ok === false)) {
        return response.error || response.message || 'La conexión todavía no pudo verificarse.';
      }
      return response && response.message ||
        'La acción se inició; el estado se actualizará automáticamente.';
    };

    const actionRequest = model => model.action === 'repair'
      ? { type: runtimeMessages.CONNECTION_REPAIR_REQUEST }
      : {
        type: runtimeMessages.GC_CONNECT_REQUEST,
        renew: model.renewGestionCamas === true,
      };

    const runPrimaryAction = async event => {
      if (actionInFlight || refreshInFlight > 0) return;
      const button = part('.primary');
      const model = actionModel.derive(latestReport);
      const kind = model.action;
      if (!kind || kind === 'none') return;
      if (!allowsUserAction(event)) {
        part('.feedback').textContent = 'Esta acción requiere un clic directo del usuario.';
        return;
      }
      if (kind === 'refresh') {
        await refresh();
        return;
      }
      actionInFlight = true;
      updateActionDisabled();
      part('.feedback').textContent = kind === 'repair'
        ? 'Abriendo pestañas nuevas y verificando la conexión…'
        : 'Abriendo Gestión de Camas…';
      try {
        const response = await sendMessage(actionRequest(model));
        const feedback = responseFeedback(response);
        const refreshEpoch = requestEpoch + 1;
        const refreshedReport = await refresh(reportFromResponse(response));
        if (
          !disposed &&
          refreshedReport &&
          requestEpoch === refreshEpoch &&
          actionModel.derive(refreshedReport).action !== 'none' &&
          feedback
        ) {
          part('.feedback').textContent = feedback;
        }
      } catch (_error) {
        renderUnavailable();
      } finally {
        actionInFlight = false;
        if (button.isConnected) updateActionDisabled();
      }
    };

    const close = () => {
      const panel = part('.panel');
      if (!panel || panel.hidden) return;
      panel.hidden = true;
      part('.trigger').setAttribute('aria-expanded', 'false');
    };
    const toggle = () => {
      const panel = part('.panel');
      panel.hidden = !panel.hidden;
      part('.trigger').setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) void refresh();
    };
    const onDocumentPointerDown = event => {
      if (!owned()) { dispose(); return; }
      if (host && !event.composedPath().includes(host)) close();
    };
    const onDocumentKeyDown = event => {
      if (!owned()) { dispose(); return; }
      if (event.key === 'Escape') close();
    };
    const onVisibility = () => {
      if (!owned()) { dispose(); return; }
      if (!documentRef.hidden) void refresh();
    };
    const refreshOnWindowEvent = () => {
      if (!owned()) { dispose(); return; }
      void refresh();
    };
    const onRuntimeMessage = (message, _sender, sendResponse) => {
      if (!owned()) { dispose(); return; }
      if (message?.type === 'RAYEN_EXTENSION_INDICATOR_PING') {
        sendMessage({ type: runtimeMessages.EXTENSION_RUNTIME_CONTEXT_REQUEST })
          .then(context => sendResponse({ indicatorReady: Boolean(context?.runtimeGeneration) }))
          .catch(() => sendResponse({ indicatorReady: false }));
        return true;
      }
      if (message && message.type === HEALTH_PUSH_TYPE && message.report &&
          healthPushOrdering.accept(message)) {
        requestEpoch += 1;
        renderReport(message.report);
        if (actionModel.derive(message.report).action === 'none') {
          part('.feedback').textContent = '';
        }
      }
    };

    const install = () => {
      if (disposed || !documentRef.body) return false;
      if (documentRef.documentElement) documentRef.documentElement.dataset[OWNER] = token;
      for (const existing of documentRef.querySelectorAll('#' + HOST_ID)) {
        try {
          if (typeof existing.__hhrDispose === 'function') existing.__hhrDispose();
        } catch (_error) {
          // The old extension context can be invalidated before its listener is removed.
        }
        existing.remove();
      }
      host = documentRef.createElement('aside');
      host.id = HOST_ID;
      host.dataset.tone = 'checking';
      host.setAttribute('aria-label', 'Estado de conexión de la extensión Eloísa');
      shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>${css}</style>
        <button class="trigger" type="button" aria-expanded="false" aria-controls="hhr-gc-connection-panel">
          <span class="brand" aria-hidden="true"><img alt=""><span class="dot"></span></span>
          <span class="copy"><strong>Eloísa</strong><span class="summary">Comprobando…</span></span>
        </button>
        <section class="panel" id="hhr-gc-connection-panel" aria-label="Conexiones Eloísa" hidden>
          <div class="head"><strong>Conexiones Eloísa</strong><span class="version">sin reporte</span></div>
          <div class="sources">
            ${rowMarkup('ficha', 'Ficha Médico')}
            ${rowMarkup('camas', 'Gestión de Camas')}
            ${rowMarkup('hhr', 'Aplicación HHR')}
          </div>
          <p class="feedback" role="status" aria-live="polite"></p>
          <div class="actions"><button class="primary" type="button" hidden></button></div>
        </section>`;
      try {
        part('.brand img').src = chromeApi.runtime.getURL('icons/hhr-logo.svg');
      } catch (_error) {
        part('.brand img').remove();
      }
      part('.trigger').addEventListener('click', toggle);
      part('.primary').addEventListener('click', event => void runPrimaryAction(event));
      documentRef.addEventListener('pointerdown', onDocumentPointerDown);
      documentRef.addEventListener('keydown', onDocumentKeyDown);
      documentRef.addEventListener('visibilitychange', onVisibility);
      windowRef.addEventListener('focus', refreshOnWindowEvent);
      windowRef.addEventListener('online', refreshOnWindowEvent);
      chromeApi.runtime.onMessage?.addListener(onRuntimeMessage);
      host.__hhrDispose = dispose;
      documentRef.body.appendChild(host);
      void refresh();
      return true;
    };

    function dispose() {
      if (disposed) return;
      disposed = true;
      requestEpoch += 1;
      documentRef.removeEventListener('pointerdown', onDocumentPointerDown);
      documentRef.removeEventListener('keydown', onDocumentKeyDown);
      documentRef.removeEventListener('visibilitychange', onVisibility);
      windowRef.removeEventListener('focus', refreshOnWindowEvent);
      windowRef.removeEventListener('online', refreshOnWindowEvent);
      try { chromeApi.runtime.onMessage?.removeListener?.(onRuntimeMessage); } catch (_error) {}
      if (host && host.isConnected) host.remove();
    }

    const mount = () => {
      if (documentRef.body) return install();
      documentRef.addEventListener('DOMContentLoaded', install, { once: true });
      return false;
    };

    return Object.freeze({ mount, refresh, dispose });
  };

  root.HhrGestionCamasConnectionIndicator = Object.freeze({ create, HOST_ID });

  // Auto-mount on Gestión de Camas content script load without growing the clinical relay.
  const runtimeMessages = root.HhrRayenMessageContract?.types;
  const actionModel = root.HhrConnectionActionModel;
  if (
    typeof document !== 'undefined' && typeof window !== 'undefined' &&
    typeof chrome !== 'undefined' && chrome.runtime &&
    runtimeMessages && actionModel
  ) {
    root.HhrGestionCamasConnectionIndicator.create({
      documentRef: document,
      windowRef: window,
      chromeApi: chrome,
      runtimeMessages,
      actionModel,
    }).mount();
  }
})(typeof self !== 'undefined' ? self : globalThis);
