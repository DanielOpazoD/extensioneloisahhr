/**
 * Lightweight UI primitives for Ficha Médico content scripts:
 * page notices, inline confirmations, patient list filtering, modal focus trap,
 * ARIA live regions, and feedback dialogs (zero dependency on the heavy Centro HHR bundle).
 */
(function (root) {
  'use strict';
  if (root.HhrCenterPrimitives) return;

  const NOTICE_STYLE_ID = 'hhr-clinical-page-notice-styles';
  const NOTICE_CSS = `
    #hhr-clinical-page-notices {
      position: fixed; right: 12px; bottom: calc(var(--hhr-pending-room, env(safe-area-inset-bottom)) + 12px);
      z-index: 2147483647; display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: minmax(0, max-content);
      align-content: end; gap: 8px;
      width: min(390px, calc(100vw - 24px));
      height: calc(100dvh - var(--hhr-pending-room, env(safe-area-inset-bottom)) - 24px);
      overflow-wrap: anywhere; pointer-events: none;
      font-family: var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
    }
    #hhr-clinical-page-notices .hhr-page-notice {
      pointer-events: auto; box-sizing: border-box; min-width: 0; overflow-y: auto;
      padding: 10px 12px; border: 1px solid var(--hhr-ficha-line, #dce5e2); border-left: 3px solid var(--hhr-ficha-accent, #31877c);
      border-radius: var(--hhr-ficha-radius, 8px); background: var(--hhr-ficha-surface, #fff); color: var(--hhr-ficha-ink, #212121);
      box-shadow: var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%));
      font-size: var(--hhr-ficha-text-body, .8125rem); line-height: 1.4;
    }
    #hhr-clinical-page-notices .hhr-page-notice.is-error {
      border-left-color: var(--hhr-ficha-alarm, #c62828); background: var(--hhr-ficha-surface, #fff);
    }
    #hhr-clinical-page-notices .hhr-page-notice strong {
      display: block; margin-bottom: 3px; color: var(--hhr-ficha-ink, #212121);
      font-size: var(--hhr-ficha-text-body, .8125rem); font-weight: var(--hhr-ficha-weight-strong, 600);
    }
    #hhr-clinical-page-notices .hhr-page-notice > span { white-space: pre-line; color: var(--hhr-ficha-ink-soft, #4a4a4a); }
    #hhr-clinical-page-notices .hhr-page-notice-actions {
      display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 12px;
    }
    #hhr-clinical-page-notices button {
      min-height: var(--hhr-ficha-form-control, 32px); padding: 3px 12px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1);
      border-radius: var(--hhr-ficha-button-radius, 6px); background: transparent;
      color: var(--hhr-ficha-action, #285f59); cursor: pointer; font: inherit;
      font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600);
    }
    #hhr-clinical-page-notices button:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    #hhr-clinical-page-notices button:focus-visible { outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px; }
    #hhr-clinical-page-notices button.is-primary {
      border-color: var(--hhr-ficha-action, #285f59); background: var(--hhr-ficha-action, #285f59);
      color: var(--hhr-ficha-surface, #fff);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] {
      display: grid; grid-template-rows: auto minmax(0, 1fr) auto; order: 1;
      max-height: calc(100dvh - var(--hhr-pending-room, env(safe-area-inset-bottom)) - 24px);
      padding: 14px var(--hhr-ficha-inset, 16px) 12px; border-left-width: 1px; border-color: var(--hhr-ficha-line, #dce5e2);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] strong {
      margin-bottom: 6px; color: var(--hhr-ficha-ink, #212121);
      font-size: var(--hhr-ficha-text-title, .9375rem); font-weight: var(--hhr-ficha-weight-strong, 600);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] > span {
      overflow-y: auto; overscroll-behavior: contain; line-height: 1.5;
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button {
      border-color: transparent; color: var(--hhr-ficha-ink-soft, #4a4a4a);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button.is-primary {
      border-color: var(--hhr-ficha-button-line, #c4d8d1); background: transparent; color: var(--hhr-ficha-action, #285f59);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button.is-destructive {
      color: var(--hhr-ficha-alarm, #c62828); border-color: color-mix(in srgb, currentColor 45%, transparent);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button.is-destructive:hover {
      background: color-mix(in srgb, currentColor 8%, transparent);
    }
  `;

  const ensureNoticeStyles = documentRef => {
    if (!documentRef) return;
    const existing = documentRef.getElementById(NOTICE_STYLE_ID);
    if (existing) { if (existing.textContent !== NOTICE_CSS) existing.textContent = NOTICE_CSS; return; }
    const style = documentRef.createElement('style');
    style.id = NOTICE_STYLE_ID;
    style.textContent = NOTICE_CSS;
    (documentRef.head || documentRef.documentElement).appendChild(style);
  };

  const create = dependencies => {
    const {
      documentRef = document,
      windowRef = window,
      modalId = 'hhr-prescription-print-modal',
      noticeHostId = 'hhr-clinical-page-notices',
      normalizedText = root.HhrSharedUtils?.plain,
      closeModal,
      ensureCenterStyles,
      clearActiveOperationsModule = () => {},
    } = dependencies || {};
    if (
      !documentRef ||
      !windowRef ||
      typeof normalizedText !== 'function' ||
      typeof closeModal !== 'function' ||
      typeof ensureCenterStyles !== 'function'
    ) {
      throw new Error('No se pudo inicializar el runtime de primitivas del Centro HHR.');
    }

    const ensurePageNoticeHost = () => {
      let host = documentRef.getElementById(noticeHostId);
      if (host) return host;
      ensureNoticeStyles(documentRef);
      host = documentRef.createElement('div');
      host.id = noticeHostId;
      host.setAttribute('aria-live', 'polite');
      documentRef.body.appendChild(host);
      return host;
    };

    const showPageNotice = (message, { title = 'Centro HHR', error = false, duration = 6500 } = {}) => {
      const host = ensurePageNoticeHost();
      const notice = documentRef.createElement('div');
      notice.className = 'hhr-page-notice' + (error ? ' is-error' : '');
      notice.setAttribute('role', error ? 'alert' : 'status');
      const heading = documentRef.createElement('strong');
      heading.textContent = title;
      const text = documentRef.createElement('span');
      text.textContent = String(message || '');
      notice.append(heading, text);
      host.appendChild(notice);
      if (duration > 0) windowRef.setTimeout(() => notice.remove(), duration);
      return notice;
    };

    const requestPageConfirmation = ({ title, message, confirmLabel = 'Confirmar' }) =>
      new Promise(resolve => {
        const previousFocus = documentRef.activeElement;
        const notice = showPageNotice(message, { title, duration: 0 });
        notice.setAttribute('role', 'dialog');
        notice.setAttribute('aria-modal', 'false');
        notice.setAttribute('aria-label', notice.querySelector('strong').textContent);
        const messageBox = notice.querySelector('span');
        const actions = documentRef.createElement('div');
        actions.className = 'hhr-page-notice-actions';
        const cancel = documentRef.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancelar';
        const confirm = documentRef.createElement('button');
        confirm.type = 'button';
        confirm.className = 'is-primary';
        if (/^descartar\b/i.test(confirmLabel)) confirm.classList.add('is-destructive');
        confirm.textContent = confirmLabel;
        const onKeydown = event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            finish(false);
            return;
          }
          if (event.key === 'Tab') {
            // Keep the scrollable message inside the Tab cycle, even after a resize.
            const scrollable = messageBox.scrollHeight > messageBox.clientHeight;
            messageBox.tabIndex = scrollable ? 0 : -1;
            const first = scrollable ? messageBox : cancel, last = confirm;
            if (event.shiftKey && (documentRef.activeElement === first || !notice.contains(documentRef.activeElement))) {
              event.preventDefault(); last.focus();
            } else if (!event.shiftKey && (documentRef.activeElement === last || !notice.contains(documentRef.activeElement))) {
              event.preventDefault(); first.focus();
            }
          }
        };
        const finish = value => {
          documentRef.removeEventListener('keydown', onKeydown, true);
          notice.remove();
          if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
          resolve(value);
        };
        documentRef.addEventListener('keydown', onKeydown, true);
        cancel.addEventListener('click', () => finish(false));
        confirm.addEventListener('click', () => finish(true));
        actions.append(cancel, confirm);
        notice.appendChild(actions);
        cancel.focus();
      });

    // Combines free-text search with an optional service <select> (shown when >1 service).
    const attachPatientListFilter = ({ search, list, services }) => {
      const unique = Array.from(new Set((services || []).filter(Boolean))).sort();
      let serviceFilter = null;
      if (unique.length > 1) {
        serviceFilter = documentRef.createElement('select');
        serviceFilter.className = 'hhr-rx-filter';
        serviceFilter.setAttribute('aria-label', 'Filtrar por servicio');
        const all = documentRef.createElement('option');
        all.value = '';
        all.textContent = 'Todos los servicios';
        serviceFilter.appendChild(all);
        unique.forEach(service => {
          const option = documentRef.createElement('option');
          option.value = normalizedText(service);
          option.textContent = service;
          serviceFilter.appendChild(option);
        });
        search.insertAdjacentElement('afterend', serviceFilter);
      }
      const apply = () => {
        const query = normalizedText(search.value);
        const service = serviceFilter ? serviceFilter.value : '';
        Array.from(list.children).forEach(row => {
          const matchesQuery = !query || String(row.dataset.search || '').includes(query);
          const matchesService = !service || String(row.dataset.service || '') === service;
          row.hidden = !(matchesQuery && matchesService);
        });
      };
      search.addEventListener('input', apply);
      if (serviceFilter) serviceFilter.addEventListener('change', apply);
      return apply;
    };

    const focusableElements = container => Array.from(container.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), ' +
        'a[href], [tabindex]:not([tabindex="-1"])'
    )).filter(element => !element.closest('[inert]') && element.getAttribute('aria-hidden') !== 'true' &&
      (element.offsetParent !== null || element === documentRef.activeElement));

    const trapModalFocus = (container, event) => {
      if (event.key !== 'Tab') return;
      const focusables = focusableElements(container);
      if (!focusables.length) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && (documentRef.activeElement === first || !container.contains(documentRef.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && documentRef.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const setLiveRegion = (element, text, state = '') => {
      const isError = state === 'error' || state === 'uncertain';
      element.setAttribute('role', isError ? 'alert' : 'status');
      element.setAttribute('aria-live', isError ? 'assertive' : 'polite');
      element.setAttribute('aria-atomic', 'true');
      element.textContent = text;
    };

    const setRouteChangeState = (container, text, state = '') => {
      const notice = container && container.querySelector('.hhr-route-change-state');
      if (!notice) return;
      notice.className = 'hhr-route-change-state' + (state ? ' is-' + state : '');
      setLiveRegion(notice, text, state);
    };

    const modalDismissWithFocusRestore = (container, focusReturnTarget) => () => {
      if (container && container.isConnected) container.remove();
      clearActiveOperationsModule();
      if (focusReturnTarget && focusReturnTarget.isConnected && typeof focusReturnTarget.focus === 'function') {
        windowRef.setTimeout(() => focusReturnTarget.focus(), 0);
      }
      return true;
    };

    const createFeedbackModal = ({ title, message, error = false }) => {
      const focusReturnTarget = documentRef.activeElement;
      if (!closeModal()) return;
      const mount = () => {
        if (!closeModal()) return;
        const container = documentRef.createElement('div');
        container.id = modalId;
        container.innerHTML = `
          <div class="hhr-rx-backdrop" aria-hidden="true"></div>
          <section class="hhr-rx-dialog" role="dialog" aria-modal="true" aria-labelledby="hhr-rx-title">
            <button class="hhr-rx-close" type="button" aria-label="Cerrar">&times;</button>
            <header class="hhr-rx-header"><h2 class="hhr-rx-title" id="hhr-rx-title"></h2></header>
            <div class="hhr-rx-body"></div>
            <footer class="hhr-rx-footer">
              <button class="hhr-rx-action hhr-rx-cancel" type="button">Cerrar</button>
            </footer>
          </section>
        `;
        container.querySelector('.hhr-rx-title').textContent = title;
        const body = container.querySelector('.hhr-rx-body');
        const status = documentRef.createElement('div');
        status.className = error ? 'hhr-rx-error' : 'hhr-rx-status';
        status.textContent = message;
        body.appendChild(status);
        const dismiss = modalDismissWithFocusRestore(container, focusReturnTarget);
        container.__hhrDismiss = dismiss;
        container.querySelector('.hhr-rx-close').addEventListener('click', dismiss);
        container.querySelector('.hhr-rx-cancel').addEventListener('click', dismiss);
        container.querySelector('.hhr-rx-backdrop').addEventListener('click', dismiss);
        container.addEventListener('keydown', event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            dismiss();
            return;
          }
          trapModalFocus(container, event);
        });
        documentRef.body.appendChild(container);
        container.querySelector('.hhr-rx-close').focus();
      };
      const ready = ensureCenterStyles();
      if (ready && typeof ready.then === 'function') {
        void ready.then(mount).catch(() => showPageNotice(message, { title, error }));
        return;
      }
      mount();
    };

    return Object.freeze({
      ensureNoticeStyles: () => ensureNoticeStyles(documentRef),
      ensurePageNoticeHost,
      showPageNotice,
      requestPageConfirmation,
      attachPatientListFilter,
      focusableElements,
      trapModalFocus,
      setLiveRegion,
      setRouteChangeState,
      modalDismissWithFocusRestore,
      createFeedbackModal,
    });
  };

  root.HhrCenterPrimitives = Object.freeze({ create, ensureNoticeStyles });
})(typeof globalThis !== 'undefined' ? globalThis : self);
