/** Bounded extension-message transport for the Ficha content interface. */
(function (root) {
  'use strict';
  const createSendMessage = ({ runtimeMessages, chromeApi, windowRef }) => {
    const retryableTypes = new Set([
      runtimeMessages.PRESCRIPTION_OPTIONS_REQUEST,
      runtimeMessages.HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST,
      runtimeMessages.HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST,
      runtimeMessages.HOSPITALIZED_ROSTER_REQUEST,
      runtimeMessages.SCALES_REPORT_REQUEST,
      runtimeMessages.PATIENT_HEADER_REQUEST,
      runtimeMessages.CENSUS_LIST_REQUEST,
      runtimeMessages.VITALS_CENSUS_REQUEST,
      runtimeMessages.LOAD_CENTER_BUNDLE,
      runtimeMessages.EVOLUTION_NOTES_REQUEST,
      runtimeMessages.EXTENSION_HEALTH_REQUEST,
      runtimeMessages.PATIENT_DOCUMENT_MANAGER_REQUEST,
    ].filter(Boolean));
    const isTransient = value =>
      /message channel closed|receiving end does not exist|asynchronous response|extension context invalidated/i
        .test(String(value || ''));
    const friendlyMessage = (error, isClinicalWrite) => {
      const raw = String((error && error.message) || error || 'La extensión no respondió.');
      if (!isTransient(raw)) return raw;
      return isClinicalWrite
        ? 'Se perdió la conexión con la extensión durante el guardado. Verifica el dato visible antes de reintentar.'
        : 'Se perdió temporalmente la conexión mientras se preparaban los datos. Reintenta; no se imprimió ni modificó información.';
    };
    return message => new Promise(resolve => {
      const isClinicalWrite = message && (
        message.type === runtimeMessages.HANDOFF_SAVE_REQUEST ||
        message.type === runtimeMessages.SCORE_SAVE_REQUEST
      );
      const transportFailure = error => ({
        error: friendlyMessage(error, isClinicalWrite),
        transportError: true,
        ...(isClinicalWrite ? { writeMayHaveSucceeded: true } : {}),
      });
      const mayRetry = retryableTypes.has(String(message && message.type || ''));
      const attempt = retryCount => {
        try {
          chromeApi.runtime.sendMessage(message, response => {
            const error = chromeApi.runtime.lastError;
            const rawError = String(error && error.message || error || '');
            if (error && mayRetry && retryCount < 1 && isTransient(rawError)) {
              windowRef.setTimeout(() => attempt(retryCount + 1), 180);
              return;
            }
            resolve(error ? transportFailure(error) : response || transportFailure('La extensión no respondió.'));
          });
        } catch (error) {
          if (mayRetry && retryCount < 1 && isTransient(error && error.message)) {
            windowRef.setTimeout(() => attempt(retryCount + 1), 180);
            return;
          }
          resolve(transportFailure(error));
        }
      };
      attempt(0);
    });
  };
  // Deduplicate only in-flight UI loads. A previous isolated world cannot mount a view
  // or schedule a paint after another instance has taken ownership of the document.
  function createTabResolver(ids, plain) {
    const routes = [
      [ids.history, 'historial', 'ficha-history'],
      [ids.plan, 'plan de tratamiento', 'ficha-care-plan'],
      [ids.discharge, 'alta', 'ficha-discharge'],
    ];
    const byId = new Map(Object.values(ids).filter(Boolean).map(id => [id, null])), byTitle = new Map();
    for (const [id, title, bundle] of routes) {
      if (id) byId.set(id, bundle);
      byTitle.set(title, bundle);
    }
    return tab => {
      if (!tab) return null;
      if (byId.has(tab.id)) return byId.get(tab.id);
      const title = plain(tab.textContent || '') || plain(tab.getAttribute?.('aria-label') || '');
      return byTitle.get(title) || null;
    };
  }

  const createRouteLoader = ({ sendMessage, type, owns, refresh }) => {
    const pending = new Map();
    return (bundle, mount) => {
      if (!owns()) return Promise.resolve(null);
      if (pending.has(bundle)) return pending.get(bundle);
      const payload = { type, bundle };
      if (bundle === 'ficha-view' && root.HhrSharedUtils && root.HhrClinicalFormatters && root.HhrDomObserverHub) {
        payload.skipPrereqs = true;
      }
      // A worker that never replies must not lock a view for the life of the tab.
      let timer;
      const promise = Promise.race([
        sendMessage(payload),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 15_000); }),
      ]).then(result => {
          if (!result?.ok || !owns()) return null;
          const ready = mount();
          if (ready && owns()) refresh();
          return ready;
        })
        .catch(() => null)
        .finally(() => { clearTimeout(timer); pending.delete(bundle); });
      pending.set(bundle, promise);
      return promise;
    };
  };
  // Moving across the tab strip is cheap. Only dwell prefetches a view, while focus
  // and pointerdown keep the existing instant path, including touch and keyboard.
  const bindTabPreload = ({ document, signal, bundleFor, load, selector = '[role="tab"]' }) => {
    let pending, timer;
    const cancel = () => {
      clearTimeout(timer);
      pending?.removeEventListener('pointerleave', cancel);
      pending = null;
    };
    const available = tab => tab?.isConnected && !document.hidden &&
      !tab.closest('[hidden],[inert],[aria-hidden="true"],[disabled],[aria-disabled="true"]');
    const onTab = event => {
      const tab = event.target?.closest?.(selector);
      if (!available(tab)) return;
      const hover = event.type === 'pointerover';
      if (hover && (event.pointerType === 'touch' || tab.contains(event.relatedTarget))) return;
      const name = bundleFor(tab);
      if (!name) return;
      cancel();
      if (!hover) return void load(name);
      pending = tab;
      tab.addEventListener('pointerleave', cancel, { once:true });
      timer = setTimeout(() => {
        cancel();
        if (available(tab) && bundleFor(tab) === name) void load(name);
      }, 80);
    };
    signal.addEventListener('abort', cancel, { once:true });
    for (const type of ['pointerover', 'pointerdown', 'focusin']) {
      document.addEventListener(type, onTab, { capture:true, passive:true, signal });
    }
  };
  // DEC-059. Capture before React can launch the native recetón in another tab.
  function bindChartPrinter({ signal, uiLifecycle, openCenterModule }) {
    document.addEventListener('click', event => {
      const button = event.target.closest?.('#medicationEntrySection button[data-hhr-rx-episode]');
      if (!button || !uiLifecycle.owns() || document.documentElement.dataset.hhrFichaTheme !== 'compact') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted || button.matches(':disabled,[aria-disabled="true"]') || root.HhrEloisaMap.isNursingFicha(location)) return;
      const episode = root.HhrEloisaMap.chartEpisodeOf(location);
      if (episode && episode === button.dataset.hhrRxEpisode) openCenterModule('recipes', episode, button);
    }, { capture:true, signal });
  }
  function printMenu(event, signal) {
    const trigger = event.target.closest('button[data-hhr-print-menu]');
    if (!trigger || trigger.disabled) return;
    const cell = trigger.closest('td.hhr-worklist-documents');
    if (!cell) return;
    event.stopPropagation();
    event.preventDefault();
    const previous = cell.querySelector('[data-hhr-print-options]');
    if (previous) { previous.hidePopover(); return; }
    const menu = document.createElement('div');
    menu.dataset.hhrPrintOptions = '';
    menu.popover = 'auto';
    menu.setAttribute('role','menu');
    menu.setAttribute('aria-label','Imprimir documentos');
    const close = () => menu.hidePopover();
    const items = ['prescription','indications'].map((kind,i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role','menuitem');
      item.dataset.hhrPrintDocument = kind;
      item.textContent = i ? 'Indicaciones de hoy' : 'Última receta';
      item.tabIndex = -1;
      menu.append(item);
      return item;
    });
    menu.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); trigger.focus(); }
      if (['ArrowUp','ArrowDown','Home','End'].includes(e.key)) {
        e.preventDefault();
        const last = e.key === 'End' || (e.key !== 'Home' && e.target === items[0]);
        items[Number(last)].focus({preventScroll:true});
      }
    });
    menu.addEventListener('focusout', e => {
      if (e.relatedTarget && !cell.contains(e.relatedTarget)) close();
    });
    cell.append(menu);
    trigger.popoverTargetElement = menu;
    menu.showPopover();
    const {right,top,bottom} = trigger.getBoundingClientRect();
    menu.style.left = Math.max(4,Math.min(right - menu.offsetWidth,innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = (bottom + menu.offsetHeight + 8 <= innerHeight ? bottom + 4 : Math.max(4,top - menu.offsetHeight - 4)) + 'px';
    trigger.setAttribute('aria-expanded','true');
    const cleanup = new AbortController();
    const episode = cell.dataset.hhrWorklistEpisode;
    const patient = cell.dataset.hhrWorklistPatient;
    menu.validTarget = () => trigger.parentElement === cell && episode === cell.dataset.hhrWorklistEpisode &&
      patient === cell.dataset.hhrWorklistPatient && menu.matches(':popover-open');
    menu.addEventListener('beforetoggle', () => {
      cleanup.abort();
      signal.removeEventListener('abort',close);
      trigger.setAttribute('aria-expanded','false');
      trigger.popoverTargetElement = null;
      menu.remove();
    }, {once:true});
    signal.addEventListener('abort',close,{once:true});
    window.addEventListener('scroll',() => {
      const rect = trigger.getBoundingClientRect();
      if (rect.top !== top || rect.right !== right) close();
    },{capture:true,signal:cleanup.signal});
    window.addEventListener('resize',close,{signal:cleanup.signal});
    items[0].focus({preventScroll:true});
  }

  const receivePrint = (message, sender) => {
    if (sender?.id !== chrome.runtime.id || sender.tab || location.pathname !== message.path) return false;
    try {
      const binary = atob(message.base64);
      if (!binary.slice(0,1024).includes('%PDF-')) return false;
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      root.HhrSharedUtils.openDocument(new Blob([bytes],{type:'application/pdf'}));
      return true;
    } catch { return false; }
  };
  root.HhrPrescriptionContentRuntime = Object.freeze({
    bindChartPrinter, printMenu, receivePrint, createSendMessage, createTabResolver, createRouteLoader, bindTabPreload,
  });
})(typeof self !== 'undefined' ? self : globalThis);
