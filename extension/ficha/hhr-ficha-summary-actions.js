/* Presentation of the native pencil menu. Eloísa owns its trigger, backdrop and commands. */
(() => {
  'use strict';
  const { select } = globalThis.HhrEloisaMap;

  function create() {
    const marks = globalThis.HhrFichaMarks.owner('summary-actions');
    let menu = null, trigger = null, backdrop = null;

    function paintedShade() {
      if (!backdrop || backdrop.hidden || backdrop.style.visibility === 'hidden' || !backdrop.getClientRects().length) return false;
      const style = getComputedStyle(backdrop);
      return style.visibility === 'visible' && Number(style.opacity) > 0;
    }

    function paint() {
      marks.begin();
      if (trigger?.isConnected) {
        const expanded = trigger.getAttribute('aria-expanded') === 'true';
        marks.set(menu, 'data-hhr-summary-actions', expanded ? 'open' : 'closed');
        // The bar reserves its place until the native shade finishes fading out.
        if ((expanded && trigger.getClientRects().length) || paintedShade()) {
          marks.set(document.documentElement, 'data-hhr-summary-actions-cover', '');
        }
      }
      marks.end();
    }

    const observer = new MutationObserver(paint);
    function refresh(main) {
      const nextMenu = main?.querySelector(select.summaryActionsMenu);
      const nextTrigger = nextMenu?.previousElementSibling;
      const shade = nextMenu?.parentElement.previousElementSibling;
      const valid = nextTrigger?.matches('button[aria-expanded]') && nextTrigger.getAttribute('aria-controls') === nextMenu.id;
      const nextBackdrop = valid && shade?.matches('.MuiBackdrop-root') ? shade : null;
      if (menu !== (valid ? nextMenu : null) || trigger !== (valid ? nextTrigger : null) || backdrop !== nextBackdrop) {
        observer.disconnect();
        backdrop?.removeEventListener('transitionend', paint);
        backdrop?.removeEventListener('transitioncancel', paint);
        menu = valid ? nextMenu : null;
        trigger = valid ? nextTrigger : null;
        backdrop = nextBackdrop;
        if (trigger) observer.observe(trigger, { attributes:true, attributeFilter:['aria-expanded'] });
        if (backdrop) {
          observer.observe(backdrop, { attributes:true, attributeFilter:['style','class','hidden'] });
          backdrop.addEventListener('transitionend', paint);
          backdrop.addEventListener('transitioncancel', paint);
        }
      }
      paint();
    }

    return { refresh };
  }

  globalThis.HhrFichaSummaryActions = Object.freeze({ create });
})();
