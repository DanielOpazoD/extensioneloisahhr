/* Keep Eloísa's editor, handlers and focus trap. Only the extension's own laboratory panel changes parent. */
(() => {
  'use strict';
  const { select, episodeOf } = globalThis.HhrEloisaMap;
  const titles = /^(?:(?:nueva|agregar|registrar|editar|enmendar) )?(?:evolucion|valoracion)(?: clinica| medica| de enfermeria)?$/;
  const episodes = new WeakMap();

  function editor(paper, episode) {
    if (!paper.parentElement?.matches('.MuiDialog-container') || paper.querySelector('[aria-label="minimize-form"]:disabled') ||
        paper.matches('.MuiDialog-paperFullScreen,[data-hhr-plan-dialog],[data-hhr-discharge]') ||
        paper.closest('[hidden],.MuiModal-hidden,[data-hhr-templates-ui]')) return;
    if (!titles.test(globalThis.HhrChecklistEvolution.dialogTitle(paper))) return;
    const fields = paper.querySelectorAll(select.dialogText + ':not([readonly]):not(:disabled)');
    // Eloísa first mounts a fixed frame with a skeleton. Claim its position before the field arrives.
    const loading = !fields.length && paper.matches('.custom-dialog-paper') &&
      paper.querySelector('.MuiDialogContent-root .MuiSkeleton-root');
    if (!loading && (!paper.matches('[data-hhr-form-dialog]') || fields.length !== 1 || !fields[0].getClientRects().length)) return;
    // A delayed unmount during navigation must never show the next patient's results in the previous note.
    if (!episodes.has(paper)) episodes.set(paper, episode);
    if (episodes.get(paper) === episode) return { field:fields[0] };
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

  // Read only measurements marked by the summary, never observations, the author or another episode.
  function measurements(card) {
    if (!card?.isConnected || card.closest('[hidden],[inert]')) return [];
    const heading = card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-subheader');
    const update = heading && globalThis.HhrFichaReadingLabels.readStamp(heading.textContent);
    const rows = [];
    for (const tile of card.querySelectorAll('[data-hhr-reading="vital-tile"]')) {
      const part = name => tile.querySelector('[data-hhr-reading="vital-' + name + '"]');
      const title = part('label');
      const value = part('value')?.textContent.trim().replace(/\s*\/\s*/g, '/');
      if (!title || !value || tile.closest('[hidden]') || !tile.getClientRects().length) continue;
      const label = title.querySelector('[data-hhr-vital-short]') || title;
      const raw = [...label.childNodes].filter(n => !n.matches?.('.MuiBox-root')).map(n => n.textContent).join('').trim();
      const unit = title.querySelector('.MuiBox-root')?.textContent.trim() || '';
      const name = label.dataset.hhrVitalShort || raw;
      if (!name || !/^[−+<>≤≥-]?\s*\d/.test(value)) continue;
      const rawPam = part('pam')?.textContent.trim().replace(/^pam\s*:\s*/i,'');
      const pam = rawPam && 'PAM ' + (/^\d+(?:[.,]\d+)?$/.test(rawPam) ? Math.round(Number(rawPam.replace(',','.'))) : rawPam);
      const age = part('time');
      // Only the common, most recent set can use the card's update time. Older signs need their own stamp.
      const source = age?.closest('[data-hhr-vital-source]')?.dataset.hhrVitalSource || age?.title || '';
      const own = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(source);
      const shared = age?.hasAttribute('data-hhr-vital-shared') && update?.time;
      const meta = own ? own[0].padStart(5,'0') : shared || (age?.hasAttribute('data-hhr-vital-older') ? 'anterior' : '');
      const text = [name, value, unit, pam].filter(Boolean).join(' ');
      rows.push({ label:text, meta, text });
    }
    return rows;
  }

  function create(card, box, episode, close, vitalButton) {
    const marks = globalThis.HhrFichaMarks.owner('evolution-writing');
    let active;
    const main = card.closest('main');
    const current = () => episodeOf(location) === episode && main?.isConnected;
    const resume = () => {
      if (current() && active?.field?.isConnected && !active.root.closest('[aria-hidden="true"],[inert]')) {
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
      if (!active || !current() || !active.paper.isConnected) return;
      const { anchor, root, paper, field } = active;
      const rect = anchor.getBoundingClientRect();
      const set = (key, value) => {
        const px = Math.round(value) + 'px';
        if (root.style.getPropertyValue(key) !== px) root.style.setProperty(key, px);
      };
      set('--hhr-write-x', rect.left);
      set('--hhr-write-y', rect.top);
      set('--hhr-write-width', rect.width);
      if (!field?.isConnected) return;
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
      restoreScroll?.();
      window.removeEventListener('resize', place);
      root.removeEventListener('keydown', escape);
      for (const key of ['x','y','width','text']) root.style.removeProperty('--hhr-write-' + key);
      marks.clear();
      if (card.isConnected) card.append(box);
      box.querySelector('.hhr-open-vitals')?.remove();
      rail.remove();
    }
    function attach(anchor, paper) {
      const root = paper.parentElement;
      const rail = document.createElement('aside');
      rail.id = 'hhr-evolution-reference';
      rail.setAttribute('aria-label', 'Laboratorio de la evolución');
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
      active = { anchor, root, paper, rail, observer };
      box.querySelector('.hhr-labs-head > strong')?.after(vitalButton());
      rail.append(box);
      root.append(rail);
      root.addEventListener('keydown', escape);
      window.addEventListener('resize', place);
    }
    function sync(papers) {
      if (!current() || !papers.length || document.documentElement.dataset.hhrFichaTheme !== 'compact') return release();
      const anchor = main.querySelector(select.evolutionCard);
      if (!anchor?.getClientRects().length || anchor.closest('[hidden]')) return release();
      for (const paper of papers) {
        const target = editor(paper, episode);
        if (!target) continue;
        const { field } = target;
        if (active?.paper !== paper || active.anchor !== anchor || !active.rail.isConnected) {
          release();
          attach(anchor, paper);
        } else if (active.field === field) return;
        // The skeleton and the form share the same rail, including any open trend.
        const { root, rail, observer } = active;
        observer?.disconnect();
        active.restoreScroll?.();
        active.field = field;
        active.restoreScroll = field && keepScrollable(field);
        marks.begin();
        marks.set(root, 'data-hhr-writing', field ? 'ready' : 'loading');
        const previous = marks.original(paper, 'aria-owns');
        marks.set(paper, 'aria-owns', [previous, rail.id].filter(Boolean).join(' '));
        if (field) {
          marks.set(field, 'data-hhr-writing-field', '');
          const form = field.closest('form');
          const controls = form?.firstElementChild;
          const tools = controls?.lastElementChild;
          if (form?.childElementCount === 2 && controls.contains(field) && !tools.contains(field) &&
              tools.querySelector('.MuiIconButton-root') && form.lastElementChild.querySelector('.MuiButton-root')) {
            marks.set(form, 'data-hhr-writing-tools', '');
          }
        }
        marks.end();
        for (const node of [anchor, paper, field?.closest('.MuiDialogContent-root'), field?.closest('form')]) {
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
      vitals:() => active && current() ? measurements(card) : [],
      resume, get rail() { return active?.rail; },
      // On opening the editor, Eloísa can unmount Signos vitales while reloading the same summary.
      retain(nextMain, nextCard) {
        if (!current() || nextMain !== main) return false;
        if (nextCard) { card = nextCard; return true; }
        if (!active) sync(document.querySelectorAll(select.dialogPaper));
        return !!(active?.paper.isConnected && active.anchor.isConnected && active.rail.isConnected);
      },
      clear() { stop(); release(); },
    };
  }
  globalThis.HhrFichaEvolutionWorkspace = Object.freeze({ create });
})();
