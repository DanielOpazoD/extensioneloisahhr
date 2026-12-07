/**
 * A small switch in the corner of every Eloísa page: «Vista HHR» on, «Eloísa original» off. Off, the pages read as
 * Eloísa draws them (the ficha, Ejecución de cuidados and the worklists), for whoever does not trust the extension
 * yet or meets an error; it stays so in that Chrome profile until someone turns it on again. The bar, Centro HHR and
 * its modules stay: they are tools apart, and the way back.
 *
 * It floats outside Eloísa's tree. The choice is the ficha theme («Desactivado · Eloísa original» in Ajustes), so
 * both say the same.
 */
(() => {
  'use strict';
  const STYLE_ID = 'hhr-view-switch-style';
  const css = `
    [data-hhr-view-switch] {
      position:fixed; inset-block-end:10px; inset-inline-start:10px; z-index:20; display:inline-flex; align-items:center; gap:6px;
      block-size:26px; padding:0 9px 0 5px; border:1px solid #cedbd6; border-radius:999px; background:rgba(255,255,255,.92);
      color:#4a4a4a; font:600 11px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor:pointer; opacity:.72;
      box-shadow:0 2px 8px rgba(7,27,49,.08); transition:opacity .15s ease;
    }
    [data-hhr-view-switch]:hover, [data-hhr-view-switch]:focus-visible { opacity:1; }
    [data-hhr-view-switch]:focus-visible { outline:2px solid #086b63; outline-offset:2px; }
    [data-hhr-view-switch] .hhr-view-track {
      position:relative; inline-size:24px; block-size:14px; border-radius:999px; background:#b9c4c1; transition:background-color .15s ease;
    }
    [data-hhr-view-switch] .hhr-view-knob {
      position:absolute; inset-block-start:2px; inset-inline-start:2px; inline-size:10px; block-size:10px; border-radius:50%;
      background:#fff; transition:transform .15s ease;
    }
    [data-hhr-view-switch][aria-pressed="true"] .hhr-view-track { background:#285f59; }
    [data-hhr-view-switch][aria-pressed="true"] .hhr-view-knob { transform:translateX(10px); }
    /* Under everything of Eloísa, and out of the way while a dialog or menu of hers is open (DEC-086). */
    [data-hhr-view-switch][data-hhr-overlay-open] { display:none; }
    @media print { [data-hhr-view-switch] { display:none; } }
    @media (prefers-reduced-motion: reduce) { [data-hhr-view-switch], [data-hhr-view-switch] * { transition:none; } }
  `;
  const TEXT = {
    on: {label: 'Vista HHR', title: 'Cambios visuales de la extensión activados. Púlsalo para ver Eloísa original, ' +
      'como la dibuja Rayen; queda así en este equipo hasta que lo vuelvas a activar.'},
    off: {label: 'Eloísa original', title: 'Eloísa se ve como la dibuja Rayen. Púlsalo para volver a la vista de la ' +
      'extensión. Las listas de trabajo terminan de volver a su forma al recargar la página.'},
  };

  function mount({themes = globalThis.HhrFichaThemes, documentRef = document} = {}) {
    if (!documentRef.getElementById(STYLE_ID)) {
      const style = documentRef.createElement('style');
      style.id = STYLE_ID;
      style.textContent = css;
      documentRef.head.append(style);
    }
    documentRef.querySelectorAll('[data-hhr-view-switch]').forEach(node => node.remove());
    const button = documentRef.createElement('button');
    button.type = 'button';
    button.setAttribute('data-hhr-view-switch', '');
    button.innerHTML = '<span class="hhr-view-track" aria-hidden="true"><span class="hhr-view-knob"></span></span>' +
      '<span class="hhr-view-label"></span>';
    button.hidden = true;
    documentRef.body.append(button);
    let theme = null, busy = false;
    const render = () => {
      const on = theme !== 'off', text = on ? TEXT.on : TEXT.off;
      button.hidden = theme === null;
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', 'Cambios visuales de la extensión: ' + (on ? 'activados' : 'desactivados, Eloísa original'));
      button.title = text.title;
      button.querySelector('.hhr-view-label').textContent = text.label;
    };
    button.addEventListener('click', async () => {
      if (busy || theme === null) return;
      busy = true;
      try { await themes.setOriginal(theme !== 'off'); } catch (_error) { /* The switch keeps showing the saved view. */ }
      busy = false;
    });
    const OVERLAY_SEL = '.MuiModal-root:not(.MuiModal-hidden), [role="dialog"], [role="presentation"] > .MuiPopover-paper';
    const PORTAL_SEL = '.MuiModal-root, [role="presentation"], [role="dialog"], dialog, #hhr-prescription-print-modal';
    const watchedPortals = new WeakSet();
    let disposed = false;
    let syncQueued = false;
    const syncOverlay = () => {
      if (disposed || !documentRef.body) return;
      let open = false;
      for (const child of documentRef.body.children) {
        if (child === button) continue;
        if (child.matches?.(PORTAL_SEL)) {
          if (portalObserver && !watchedPortals.has(child)) {
            watchedPortals.add(child);
            portalObserver.observe(child, { attributes: true, attributeFilter: ['class', 'role', 'hidden', 'aria-hidden'] });
          }
          if (!open && (child.matches(OVERLAY_SEL) || child.querySelector?.(OVERLAY_SEL))) open = true;
        }
      }
      if (!open && documentRef.body.querySelector?.(OVERLAY_SEL)) open = true;
      button.toggleAttribute('data-hhr-overlay-open', open);
    };
    const scheduleSync = () => {
      if (disposed || syncQueued) return;
      syncQueued = true;
      queueMicrotask(() => {
        syncQueued = false;
        syncOverlay();
      });
    };
    const portalObserver = typeof MutationObserver === 'function' ? new MutationObserver(scheduleSync) : null;
    const bodyObserver = typeof MutationObserver === 'function' ? new MutationObserver(scheduleSync) : null;
    bodyObserver?.observe(documentRef.body, { childList: true });
    syncOverlay();
    const stop = themes.observe(next => { theme = next; render(); });
    return {
      button,
      // The style goes with the last switch: a newer copy of the extension that mounted its own switch before this one
      // left (another isolated world, after a reload) kept the style it found.
      dispose() {
        disposed = true;
        stop(); bodyObserver?.disconnect(); portalObserver?.disconnect(); button.remove();
        if (!documentRef.querySelector('[data-hhr-view-switch]')) documentRef.getElementById(STYLE_ID)?.remove();
      },
    };
  }

  globalThis.HhrViewSwitch = Object.freeze({mount});
})();
