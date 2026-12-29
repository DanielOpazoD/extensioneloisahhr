/**
 * Adds a patient-bound, read-only action to combine 2-3 official laboratory-request PDFs.
 */
(() => {
  'use strict';
  if (window.__hhrExamRequestPrintInjected) return;
  window.__hhrExamRequestPrintInjected = true;

  const ui = globalThis.HhrExamRequestPrintUi;
  const runtimeMessages = globalThis.HhrRayenMessageContract &&
    globalThis.HhrRayenMessageContract.types;
  if (!ui || !runtimeMessages) return;

  const CONTROL_ID = 'hhr-exam-request-print-control';
  const MODAL_ID = 'hhr-exam-request-print-modal';
  const STYLE_ID = 'hhr-exam-request-print-styles';
  let scheduled = false;

  const sendMessage = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage(message, response => {
        const error = chrome.runtime.lastError;
        resolve(error ? { error: error.message } : response || { error: 'Sin respuesta de la extensión.' });
      });
    } catch (error) {
      resolve({ error: 'Se perdió la comunicación con la extensión. Recarga la pestaña.' });
    }
  });

  const ensureStyles = () => {
    const css = `
      #${CONTROL_ID} { display:flex; justify-content:flex-end; margin:8px 0 10px; }
      #${CONTROL_ID} button {
        border:1px solid var(--hhr-ficha-action, #285f59); border-radius:var(--hhr-ficha-button-radius, 6px);
        min-height:var(--hhr-ficha-control-large, 32px); padding:4px 12px;
        background:var(--hhr-ficha-action, #285f59); color:var(--hhr-ficha-surface, #fff);
        font:var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-body, .8125rem)/1.2
          var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
        cursor:pointer; box-shadow:var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #${CONTROL_ID} button:hover:not(:disabled) {
        background:var(--hhr-ficha-action-fill-hover, #1f4d48);
        border-color:var(--hhr-ficha-action-fill-hover, #1f4d48);
      }
      #${CONTROL_ID} button:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:2px; }
      #${CONTROL_ID} button:disabled { cursor:not-allowed; opacity:.55; }
      #${MODAL_ID} {
        position:fixed; inset:0; z-index:2147483646; display:flex; align-items:center; justify-content:center;
        padding:20px; background:var(--hhr-ficha-veil, rgb(17 38 34 / 32%));
        font-family:var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
      }
      #${MODAL_ID} .hhr-exam-card {
        width:min(600px, calc(100vw - 32px)); max-height:calc(100vh - 40px); overflow:auto;
        border:1px solid var(--hhr-ficha-line, #dce5e2); border-radius:var(--hhr-ficha-radius, 8px);
        background:var(--hhr-ficha-surface, #fff);
        box-shadow:var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%));
        color:var(--hhr-ficha-ink, #212121);
      }
      #${MODAL_ID} .hhr-exam-head {
        padding:16px 20px 12px; border-bottom:1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      }
      #${MODAL_ID} h2 {
        margin:0 0 4px; font-size:var(--hhr-ficha-text-title, .9375rem);
        font-weight:var(--hhr-ficha-weight-strong, 600); color:var(--hhr-ficha-ink, #212121);
      }
      #${MODAL_ID} p {
        margin:0; color:var(--hhr-ficha-muted, #666); font-size:var(--hhr-ficha-text-meta, .75rem); line-height:1.45;
      }
      #${MODAL_ID} .hhr-exam-list { display:grid; gap:8px; padding:14px 20px; }
      #${MODAL_ID} label {
        display:grid; grid-template-columns:auto 1fr; gap:10px; align-items:start; padding:10px 12px;
        border:1px solid var(--hhr-ficha-line, #dce5e2); border-radius:var(--hhr-ficha-button-radius, 6px);
        cursor:pointer;
      }
      #${MODAL_ID} label.is-checked {
        border-color:var(--hhr-ficha-accent, #31877c); background:var(--hhr-ficha-action-hover, #e8f2ef);
      }
      #${MODAL_ID} input { width:18px; height:18px; accent-color:var(--hhr-ficha-action, #285f59); }
      #${MODAL_ID} strong {
        display:block; font-size:var(--hhr-ficha-text-body, .8125rem);
        font-weight:var(--hhr-ficha-weight-strong, 600);
      }
      #${MODAL_ID} small {
        display:block; margin-top:2px; color:var(--hhr-ficha-muted, #666);
        font-size:var(--hhr-ficha-text-meta, .75rem);
      }
      #${MODAL_ID} .hhr-exam-feedback {
        min-height:20px; padding:0 20px; color:var(--hhr-ficha-alarm, #c62828);
        font-size:var(--hhr-ficha-text-meta, .75rem);
      }
      #${MODAL_ID} .hhr-exam-feedback[data-tone="pending"] { color:var(--hhr-ficha-action, #285f59); }
      #${MODAL_ID} .hhr-exam-actions {
        display:flex; justify-content:flex-end; gap:8px; padding:12px 20px 16px;
        border-top:1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      }
      #${MODAL_ID} button {
        min-height:var(--hhr-ficha-control-large, 32px); border:1px solid var(--hhr-ficha-button-line, #c4d8d1);
        border-radius:var(--hhr-ficha-button-radius, 6px); padding:4px 12px;
        font:var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-body, .8125rem)/1.2
          var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
        cursor:pointer;
      }
      #${MODAL_ID} .hhr-exam-cancel {
        background:var(--hhr-ficha-surface, #fff); color:var(--hhr-ficha-ink-soft, #4a4a4a);
      }
      #${MODAL_ID} .hhr-exam-cancel:hover:not(:disabled) {
        background:var(--hhr-ficha-action-hover, #e8f2ef);
        border-color:var(--hhr-ficha-button-line-hover, #9dbfb5);
      }
      #${MODAL_ID} .hhr-exam-submit {
        background:var(--hhr-ficha-action, #285f59); border-color:var(--hhr-ficha-action, #285f59);
        color:var(--hhr-ficha-surface, #fff);
      }
      #${MODAL_ID} .hhr-exam-submit:hover:not(:disabled) {
        background:var(--hhr-ficha-action-fill-hover, #1f4d48);
        border-color:var(--hhr-ficha-action-fill-hover, #1f4d48);
      }
      #${MODAL_ID} :is(button, input):focus-visible {
        outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:2px;
      }
      #${MODAL_ID} button:disabled { cursor:not-allowed; opacity:.5; }
    `;
    const existing = document.getElementById(STYLE_ID);
    if (existing) { if (existing.textContent !== css) existing.textContent = css; return; }
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };

  let modalCleanup = null;
  let modalEncId = '';
  const closeModal = (restoreFocus = false) => {
    const cleanup = modalCleanup;
    modalCleanup = null;
    modalEncId = '';
    if (cleanup) cleanup(restoreFocus);
    else document.getElementById(MODAL_ID)?.remove();
  };

  const openModal = (encId, requests) => {
    closeModal(false);
    const previousFocus = document.activeElement;
    const overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'hhr-exam-request-title');
    overlay.innerHTML = `
      <section class="hhr-exam-card">
        <div class="hhr-exam-head">
          <h2 id="hhr-exam-request-title">Imprimir solicitud de exámenes</h2>
          <p>Selecciona 2 o 3 órdenes para imprimirlas en una sola solicitud.</p>
        </div>
        <div class="hhr-exam-list"></div>
        <div class="hhr-exam-feedback" role="status"></div>
        <div class="hhr-exam-actions">
          <button type="button" class="hhr-exam-cancel">Cancelar</button>
          <button type="button" class="hhr-exam-submit">Combinar e imprimir</button>
        </div>
      </section>
    `;
    const list = overlay.querySelector('.hhr-exam-list');
    const feedback = overlay.querySelector('.hhr-exam-feedback');
    const submit = overlay.querySelector('.hhr-exam-submit');
    const cancel = overlay.querySelector('.hhr-exam-cancel');
    let pending = false;
    requests.forEach((request, index) => {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = request.orderId;
      checkbox.checked = index < 3;
      checkbox.setAttribute('aria-label', `Orden ${request.orderId}`);
      const detail = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = `Orden ${request.orderId} · ${request.group}`;
      const date = document.createElement('small');
      date.textContent = request.date ? `Fecha: ${request.date}` : 'Fecha no informada en la tabla';
      detail.append(title, date);
      label.append(checkbox, detail);
      list.appendChild(label);
    });

    const selection = () => Array.from(list.querySelectorAll('input:checked')).map(input => input.value);
    const refresh = () => {
      list.querySelectorAll('label').forEach(label => {
        label.classList.toggle('is-checked', Boolean(label.querySelector('input')?.checked));
      });
      const result = ui.validateSelection(selection());
      submit.disabled = !result.valid;
      delete feedback.dataset.tone;
      feedback.textContent = result.message;
    };
    const onKeydown = event => {
      if (!overlay.isConnected) { closeModal(false); return; }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!pending) closeModal(true);
        return;
      }
      if (event.key === 'Tab') {
        const focusables = [...overlay.querySelectorAll('input:not(:disabled), button:not(:disabled)')];
        if (!focusables.length) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || !overlay.contains(document.activeElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !overlay.contains(document.activeElement))) {
          event.preventDefault(); first.focus();
        }
      }
    };
    modalEncId = String(encId || '');
    modalCleanup = restoreFocus => {
      document.removeEventListener('keydown', onKeydown, true);
      overlay.remove();
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus?.();
    };
    document.addEventListener('keydown', onKeydown, true);
    list.addEventListener('change', refresh);
    cancel.addEventListener('click', () => {
      if (!pending) closeModal(true);
    });
    overlay.addEventListener('click', event => {
      event.stopPropagation();
      if (event.target === overlay && !pending) closeModal(true);
    });
    overlay.addEventListener('mousedown', event => event.stopPropagation());
    submit.addEventListener('click', async () => {
      const result = ui.validateSelection(selection());
      if (!result.valid) {
        feedback.textContent = result.message;
        return;
      }
      pending = true;
      submit.disabled = true;
      cancel.disabled = true;
      feedback.dataset.tone = 'pending';
      feedback.textContent = 'Preparando las solicitudes oficiales…';
      const response = await sendMessage({
        type: runtimeMessages.EXAM_REQUEST_COMBINE_PRINT_REQUEST,
        encId,
        diteIds: result.selected,
        requests: requests
          .filter(request => result.selected.includes(request.orderId))
          .map(request => ({ orderId: request.orderId, group: request.group })),
      });
      if (!overlay.isConnected) return;
      if (response && response.ok) {
        feedback.textContent = 'Solicitud abierta en el visor de impresión.';
        closeModal(true);
      } else {
        pending = false;
        delete feedback.dataset.tone;
        feedback.textContent = response?.error || 'No se pudo combinar la selección.';
        submit.disabled = false;
        cancel.disabled = false;
      }
    });
    document.body.appendChild(overlay);
    refresh();
    (overlay.querySelector('input:not(:disabled)') || cancel).focus();
  };

  let boundTable = null, boundEncId = '';

  const ensureControl = () => {
    scheduled = false;
    const encId = ui.resolveEncounterId(location.href);
    if (modalCleanup && String(encId || '') !== modalEncId) closeModal(false);
    if (!encId) {
      boundTable = null; boundEncId = '';
      document.getElementById(CONTROL_ID)?.remove();
      return;
    }
    const existingControl = document.getElementById(CONTROL_ID);
    const table = (boundEncId === encId && boundTable?.isConnected) ? boundTable : ui.findExamRequestTable(document);
    if (!table) {
      boundTable = null; boundEncId = '';
      existingControl?.remove();
      return;
    }
    const requests = ui.collectExamRequests(table);
    let control = existingControl;
    if (!control) {
      ensureStyles();
      control = document.createElement('div');
      control.id = CONTROL_ID;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Imprimir selección (2–3 órdenes)';
      button.title = 'Imprimir las órdenes seleccionadas en una solicitud';
      control.appendChild(button);
      table.parentElement?.insertBefore(control, table);
    }
    const button = control.querySelector('button');
    button.disabled = requests.length < 2;
    button.onclick = event => {
      event.stopPropagation();
      openModal(encId, ui.collectExamRequests(table));
    };
    boundTable = table;
    boundEncId = encId;
  };

  const OWNER = 'hhrExamRequestPrintOwner';
  const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  document.documentElement.dataset[OWNER] = token;
  let disposed = false, timer = 0, stopObserver = null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const sig = controller ? { signal: controller.signal } : undefined;
  const owned = () => !disposed && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  const dispose = (superseded = false) => {
    if (disposed) return;
    disposed = true;
    closeModal(false);
    if (!superseded) document.getElementById(CONTROL_ID)?.remove();
    window.clearTimeout(timer);
    timer = 0;
    scheduled = false;
    controller?.abort();
    stopObserver?.();
    stopObserver = null;
  };

  const onRouteChange = () => {
    if (!owned()) { dispose(); return; }
    const encId = ui.resolveEncounterId(location.href);
    if (modalCleanup && String(encId || '') !== modalEncId) closeModal(false);
    scheduleControl();
  };

  const mutationTouchesExamTable = record => {
    const hub = globalThis.HhrDomObserverHub;
    if (hub?.isEphemeralNoiseRecord?.(record)) return false;
    const target = record.target?.nodeType === 1 ? record.target : record.target?.parentElement;
    if (!target || target.closest?.(`#${CONTROL_ID}`)) return false;
    if (boundTable?.isConnected) {
      if (boundTable.contains(target)) return true;
      for (const n of record.removedNodes || []) {
        if (n === boundTable || (n.nodeType === 1 && n.contains?.(boundTable))) return true;
      }
      return false;
    }
    if (target.closest?.('#diagnosisTestEntrySection, table')) return true;
    for (const n of record.addedNodes || []) {
      if (n.nodeType === 1 && (n.matches?.('table, #diagnosisTestEntrySection') || n.querySelector?.('table'))) return true;
    }
    return false;
  };

  const scheduleControl = records => {
    if (!owned()) { dispose(); return; }
    if (Array.isArray(records)) {
      if (!ui.resolveEncounterId(location.href) && !boundTable && !document.getElementById(CONTROL_ID)) return;
      if (!records.some(mutationTouchesExamTable)) return;
    }
    if (scheduled) return;
    scheduled = true;
    timer = window.setTimeout(() => { timer = 0; if (owned()) ensureControl(); else dispose(); }, 80);
  };

  const start = () => {
    if (!owned()) return;
    scheduleControl();
    window.__hhrExamRequestPrintObserver?.disconnect();
    stopObserver = globalThis.HhrDomObserverHub.watchTree(scheduleControl, { ignoreNoise: true });
    window.__hhrExamRequestPrintObserver = { disconnect: dispose };
    window.addEventListener('pagehide', dispose, controller ? { once: true, signal: controller.signal } : { once: true });
    window.addEventListener('popstate', onRouteChange, sig);
    window.addEventListener('hhr:fichamedico-locationchange', onRouteChange, sig);
  };

  globalThis.HhrExamRequestPrint = Object.freeze({ dispose });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
