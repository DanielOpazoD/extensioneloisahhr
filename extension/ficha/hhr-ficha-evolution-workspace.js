/* Keep Eloísa's editor, handlers and focus trap. Only the extension's own laboratory panel changes parent. */
(() => {
  'use strict';
  const { select, episodeOf } = globalThis.HhrEloisaMap;
  const titles = /^(?:(?:nueva|agregar|registrar|editar|enmendar) )?(?:evolucion|valoracion)(?: clinica| medica| de enfermeria)?$/;
  const episodes = new WeakMap();

  function editor(paper, episode) {
    if (!paper.parentElement?.matches('.MuiDialog-container') || !paper.matches('[data-hhr-form-dialog]') ||
        paper.matches('.MuiDialog-paperFullScreen,[data-hhr-plan-dialog],[data-hhr-discharge]') ||
        paper.closest('[hidden],.MuiModal-hidden,[data-hhr-templates-ui]')) return;
    if (!titles.test(globalThis.HhrChecklistEvolution.dialogTitle(paper))) return;
    const fields = paper.querySelectorAll(select.dialogText + ':not([readonly]):not(:disabled)');
    if (fields.length !== 1 || !fields[0].getClientRects().length) return;
    // A delayed unmount during navigation must never show the next patient's results in the previous note.
    if (!episodes.has(paper)) episodes.set(paper, episode);
    return episodes.get(paper) === episode ? fields[0] : null;
  }

  // MUI may reapply overflow:hidden as it measures a growing textarea. With a fixed writing area
  // that would make the start of a long note unreachable with the wheel.
  function keepScrollable(field) {
    let previous;
    const sync = () => {
      if (field.style.overflowY !== 'hidden') return;
      previous = field.style.overflowY;
      field.style.overflowY = 'auto';
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(field, {attributes:true, attributeFilter:['style']});
    return () => {
      observer.disconnect();
      if (previous && field.style.overflowY === 'auto') field.style.overflowY = previous;
    };
  }

  function create(card, box, episode, close) {
    const marks = globalThis.HhrFichaMarks.owner('evolution-writing');
    let active;
    const current = () => episodeOf(location) === episode && card.isConnected;
    const resume = () => {
      if (current() && active?.field.isConnected && !active.root.closest('[aria-hidden="true"],[inert]')) {
        active.field.focus({ preventScroll:true });
      }
    };
    function escape(event) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      // Native lab dialogs (including the PDF viewer) handle Escape themselves.
      if (event.target.closest('dialog[open]')) { event.stopPropagation(); return; }
      if (!active?.rail.querySelector('section.hhr-labs-dialog')) return;
      event.stopPropagation();
      event.preventDefault();
      close();
      resume();
    }
    function place() {
      if (!active || !current() || !active.field.isConnected) return;
      const { anchor, root, paper, field } = active;
      const rect = anchor.getBoundingClientRect();
      const set = (key, value) => {
        const px = Math.round(value) + 'px';
        if (root.style.getPropertyValue(key) !== px) root.style.setProperty(key, px);
      };
      set('--hhr-write-x', rect.left);
      set('--hhr-write-y', rect.top);
      set('--hhr-write-width', rect.width);
      // Reserve the actual header, native actions, counter and any extra fields (including a draft offer).
      const content = field.closest('.MuiDialogContent-root') || paper;
      const form = field.closest('form');
      const body = form && content.contains(form) ? form : content;
      const style = getComputedStyle(content);
      const room = content.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const used = body === content
        ? content.lastElementChild.getBoundingClientRect().bottom - content.getBoundingClientRect().top + content.scrollTop - parseFloat(style.paddingTop)
        : body.offsetHeight;
      set('--hhr-write-text', Math.max(128, room - used + field.offsetHeight - 2));
    }
    function release() {
      if (!active) return;
      const { rail, root, observer, restoreScroll } = active;
      active = null;
      close();
      observer?.disconnect();
      restoreScroll();
      window.removeEventListener('resize', place);
      root.removeEventListener('keydown', escape);
      for (const key of ['x','y','width','text']) root.style.removeProperty('--hhr-write-' + key);
      marks.clear();
      if (card.isConnected) card.append(box);
      rail.remove();
    }
    function sync(papers) {
      if (!current() || !papers.length || document.documentElement.dataset.hhrFichaTheme !== 'compact') return release();
      const anchor = card.closest('main')?.querySelector(select.evolutionCard);
      if (!anchor?.getClientRects().length || anchor.closest('[hidden]')) return release();
      for (const paper of papers) {
        const field = editor(paper, episode);
        if (!field) continue;
        if (active?.field === field && active.anchor === anchor && active.rail.isConnected) return;
        release();
        const root = paper.parentElement;
        const rail = document.createElement('aside');
        rail.id = 'hhr-evolution-reference';
        rail.setAttribute('aria-label', 'Laboratorio de la evolución');
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
        active = { anchor, root, paper, field, rail, observer, restoreScroll:keepScrollable(field) };
        marks.begin();
        marks.set(root, 'data-hhr-writing', '');
        marks.set(paper, 'aria-owns', [paper.getAttribute('aria-owns'), rail.id].filter(Boolean).join(' '));
        marks.set(field, 'data-hhr-writing-field', '');
        marks.end();
        rail.append(box);
        root.append(rail);
        root.addEventListener('keydown', escape);
        window.addEventListener('resize', place);
        for (const node of [anchor, paper, field.closest('.MuiDialogContent-root'), field.closest('form')]) {
          if (node) observer?.observe(node);
        }
        place();
        return;
      }
      release();
    }
    const stop = globalThis.HhrFichaDialogs.observeForms(sync);
    sync(document.querySelectorAll(select.dialogPaper));
    return {
      card, resume, get rail() { return active?.rail; },
      clear() { stop(); release(); },
    };
  }
  globalThis.HhrFichaEvolutionWorkspace = Object.freeze({ create });
})();
