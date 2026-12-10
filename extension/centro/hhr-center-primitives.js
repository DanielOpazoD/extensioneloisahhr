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
      position: fixed; right: 18px; bottom: 18px; z-index: 2147483647; display: grid; gap: 8px;
      width: min(390px, calc(100vw - 36px));
      font-family: var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
    }
    #hhr-clinical-page-notices .hhr-page-notice {
      padding: 10px 12px; border: 1px solid #dce5e2; border-left: 3px solid #31877c; border-radius: 8px;
      background: #fff; color: #212121; box-shadow: 0 12px 36px rgba(17,38,34,.18); font-size: 13px; line-height: 1.4;
    }
    #hhr-clinical-page-notices .hhr-page-notice.is-error { border-left-color: #c62828; background: #fff; }
    #hhr-clinical-page-notices .hhr-page-notice strong { display: block; margin-bottom: 3px; color: #212121; font-size: 13px; font-weight: 600; }
    #hhr-clinical-page-notices .hhr-page-notice > span { white-space: pre-line; color: #4a4a4a; }
    #hhr-clinical-page-notices .hhr-page-notice-actions {
      display: flex; justify-content: flex-end; gap: 6px; margin-top: 10px;
    }
    #hhr-clinical-page-notices button {
      min-height: 30px; padding: 0 12px; border: 1px solid #c4d8d1; border-radius: 6px; background: transparent;
      color: #285f59; cursor: pointer; font: inherit; font-size: 12px; font-weight: 600;
    }
    #hhr-clinical-page-notices button:hover { background: #e8f2ef; }
    #hhr-clinical-page-notices button.is-primary { border-color: #285f59; background: #285f59; color: #fff; }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] {
      padding: 16px 18px 14px; border: 1px solid #dce5e2; border-radius: 8px; box-shadow: 0 12px 36px rgba(17,38,34,.18);
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] strong {
      margin-bottom: 6px; color: #212121; font-size: 15px; font-weight: 600;
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] > span {
      color: #4a4a4a; font-size: 13px; line-height: 1.5;
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] .hhr-page-notice-actions { gap: 8px; margin-top: 14px; }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button {
      min-height: 30px; padding: 0 12px; border-color: transparent; border-radius: 6px; background: transparent;
      color: #4a4a4a; font-size: 12px;
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button.is-primary {
      border-color: #c4d8d1; background: transparent; color: #285f59;
    }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button:hover { background: #e8f2ef; }
    #hhr-clinical-page-notices .hhr-page-notice[role="dialog"] button:focus-visible {
      outline: 2px solid #086b63; outline-offset: 1px;
    }
  `;

  const ensureNoticeStyles = documentRef => {
    if (!documentRef || documentRef.getElementById(NOTICE_STYLE_ID)) return;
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
        const notice = showPageNotice(message, { title, duration: 0 });
        notice.setAttribute('role', 'dialog');
        notice.setAttribute('aria-modal', 'false');
        const actions = documentRef.createElement('div');
        actions.className = 'hhr-page-notice-actions';
        const cancel = documentRef.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancelar';
        const confirm = documentRef.createElement('button');
        confirm.type = 'button';
        confirm.className = 'is-primary';
        confirm.textContent = confirmLabel;
        const onKeydown = event => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          finish(false);
        };
        const finish = value => {
          documentRef.removeEventListener('keydown', onKeydown, true);
          notice.remove();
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
