// The compact preview of the current native note: a note longer than its card scrolls inside it, as a
// region the keyboard can reach. The owner asked to drop the «Nota completa» button and its window
// (27-11-2026): the whole note is read in its card, or in «Ver evoluciones».
(() => {
  'use strict';
  function create() {
    let source = null, episode = null, resetScroll = false, observedSize = '';
    const sizeKey = (w, h) => `${Math.round(w * 2)}x${Math.round(h * 2)}`;
    const attributes = {role:'region', tabindex:'0', 'aria-label':'Texto de la evolución, desplazable'};
    const owned = new Set();
    function clearScroll() {
      for (const name of owned) {
        if (source?.getAttribute(name) === attributes[name]) source.removeAttribute(name);
      }
      owned.clear();
      if (source?.hasAttribute('data-hhr-note-scroll')) source.removeAttribute('data-hhr-note-scroll');
      if (source?.parentElement?.hasAttribute('data-hhr-note-scrollable')) {
        source.parentElement.removeAttribute('data-hhr-note-scrollable');
      }
    }
    function measureScroll() {
      if (!source) return null;
      const doReset = resetScroll;
      if (doReset) resetScroll = false;
      const rect = source.getBoundingClientRect?.();
      if (rect) observedSize = sizeKey(rect.width, rect.height);
      const needsReset = doReset && source.scrollTop !== 0;
      const scrollable = Boolean(source.clientHeight && source.scrollHeight > source.clientHeight + 1);
      return { needsReset, scrollable };
    }
    function applyScroll(plan) {
      if (!plan || !source) return;
      if (plan.needsReset) source.scrollTop = 0;
      if (!plan.scrollable) { clearScroll(); return; }
      source.toggleAttribute('data-hhr-note-scroll', true);
      source.parentElement?.toggleAttribute('data-hhr-note-scrollable', true);
      for (const [name, value] of Object.entries(attributes)) {
        if (!source.hasAttribute(name)) { source.setAttribute(name, value); owned.add(name); }
      }
    }
    function measure() {
      applyScroll(measureScroll());
    }
    const onResize = entries => {
      if (!source || !Array.isArray(entries) || !entries.length) { measure(); return; }
      const entry = entries.at(-1);
      const box = entry.borderBoxSize?.[0];
      const w = box ? box.inlineSize : entry.contentRect?.width;
      const h = box ? box.blockSize : entry.contentRect?.height;
      if (Number.isFinite(w) && Number.isFinite(h)) {
        const nextSize = sizeKey(w, h);
        if (observedSize && observedSize === nextSize) return;
        observedSize = nextSize;
      }
      measure();
    };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
    function refresh(next, encounter, options) {
      if (next !== source) {
        resize?.disconnect();
        observedSize = '';
        clearScroll();
        source?.removeAttribute('data-hhr-note-text');
        source = next; episode = encounter; resetScroll = Boolean(source);
        if (source) {
          source.setAttribute('data-hhr-note-text', '');
          resize?.observe(source, { box: 'border-box' });
        }
      } else if (encounter !== episode) {
        clearScroll();
        episode = encounter;
        resetScroll = Boolean(source);
      }
      if (!options?.deferMeasure) measure();
    }
    return {refresh, measure, measureScroll, applyScroll};
  }
  globalThis.HhrFichaNoteReader = Object.freeze({create});
})();
