/* Presentation of the pencil menu and the shortcut to Eloísa's new evolution. */
(() => {
  'use strict';
  const { select, episodeOf } = globalThis.HhrEloisaMap;

  // Resolve the catalogue only on demand. Never index free text or keep results between charts.
  function sectionIndex() {
    let page, episode, dialog, reading = false;
    const pins = new Set();
    const close = () => {
      dialog?.close();
      dialog?.remove();
      dialog = null;
    };
    const valid = () => page?.isConnected && episode && episodeOf(location) === episode;
    const visible = node => page.contains(node) && !node.closest('[hidden],[inert],[aria-hidden=true],dialog,[role=dialog]') &&
      node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
    function open(event) {
      if (event.key !== '/' || event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey ||
          event.metaKey || event.shiftKey || event.target.isContentEditable || dialog || !valid() ||
          event.target.closest?.('input,select,textarea,[role=textbox],[role=combobox],[contenteditable]')) return;
      const overlays = 'dialog[open],[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[popover]:popover-open';
      if ([...document.querySelectorAll(overlays)].some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible')) return;
      const sections = [];
      for (const {id, name, links} of globalThis.HhrEloisaSections.all) {
        const node = document.getElementById(id);
        if (node && visible(node) && !sections.some(section => section.name === name)) sections.push({node, name, links});
      }
      if (!sections.length) return;
      const news = [];
      const changes = section => [...section.querySelectorAll('tr[data-hhr-new]')]
        .filter(row => row.closest(select.section) === section && visible(row));
      for (const {node, name, links} of sections) {
        const rows = changes(node);
        if (!rows.length) continue;
        news.push({node, name, suffix:' · Novedades (' + rows.length + ')', links:[...links,'nuevas'], changed:true});
      }

      const recent = () => (globalThis.HhrFichaNews?.recent?.(page,episode) || []).filter(visible);
      const entries = recent();
      for (const [selector,name] of [['[data-hhr-evo-stack-note]','Evoluciones'],['.hhr-labs-grid','Laboratorio']]) {
        const node = entries.find(item => item.matches(selector));
        if (node) news.push({
          node, name, suffix:' · Desde tu última visita', links:['nuevas','novedades'], changed:true, dated:true,
        });
      }
      const remaining = sections.filter(section => !news.some(item => item.node === section.node));
      event.preventDefault();
      dialog = document.createElement('dialog');
      const box = dialog;
      box.id = 'hhr-section-index';
      box.setAttribute('aria-label', 'Ir a una sección del Resumen');
      const input = document.createElement('input'), list = document.createElement('div');
      input.type = 'text';
      input.autocomplete = 'off';
      input.placeholder = 'Buscar sección del Resumen';
      input.setAttribute('aria-label', input.placeholder);
      const exit = document.createElement('button');
      exit.type = 'button';
      exit.textContent = 'Cerrar';
      exit.onclick = close;
      box.append(input, exit, list);
      if (page.querySelector('[data-hhr-evo-stacked]')) {
        const mode = document.createElement('button');
        mode.type = 'button';
        mode.className = 'hhr-index-reading';
        mode.textContent = 'Lectura de ronda';
        mode.title = 'Más altura para Evolución clínica en esta pestaña';
        mode.setAttribute('aria-pressed', String(reading));
        mode.onclick = () => {
          if (!valid()) { close(); return; }
          reading = !reading;
          page.toggleAttribute('data-hhr-round-reading', reading);
          mode.setAttribute('aria-pressed', String(reading));
        };
        box.append(mode);
      }
      const plain = globalThis.HhrSharedUtils.plain;
      function filter() {
        const query = plain(input.value);
        list.replaceChildren();
        const sorted = [...remaining].sort((a,b) => Number(pins.has(b.name)) - Number(pins.has(a.name)));
        for (const {node,name,links,changed,dated,suffix} of [...news,...sorted]) {
          if (!plain([name,suffix,...links].join(' ')).includes(query)) continue;
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = name;
          if (changed) {
            button.className = 'hhr-index-news';
            const detail = document.createElement('span');
            detail.textContent = suffix;
            button.append(detail);
          }
          button.onclick = () => {
            close();
            if (!valid() || !visible(node)) return;
            const target = dated ? recent().find(item => item === node) : changed ? changes(node)[0] || node : node;
            if (!target) return;
            const temporary = !target.hasAttribute('tabindex');
            if (temporary) target.tabIndex = -1;
            target.focus({preventScroll:true});
            if (temporary) target.removeAttribute('tabindex');
            const heading = !changed && node.querySelector(select.cardTitle);
            (heading && visible(heading) ? heading : target).scrollIntoView({block:'center', behavior:'instant'});
          };
          const row = document.createElement('div');
          row.append(button);
          if (!dated) {
            const pin = document.createElement('button');
            pin.type = 'button';
            pin.className = 'hhr-index-pin';
            pin.title = 'Fijar ' + name + ' en esta pestaña';
            pin.setAttribute('aria-label', pin.title);
            pin.setAttribute('aria-pressed', String(pins.has(name)));
            pin.onclick = () => {
              if (pins.has(name)) pins.delete(name);
              else pins.add(name);
              filter();
              [...list.querySelectorAll('.hhr-index-pin')].find(el => el.title === pin.title)?.focus();
            };
            row.append(pin);
          }
          list.append(row);
        }
        if (!list.childElementCount) list.textContent = 'Sin coincidencias';
      }
      input.oninput = filter;
      box.onkeydown = e => {
        if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.key === 'Enter' && e.target === input) {
          e.preventDefault();
          list.querySelector('button')?.click();
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const items = [input, ...list.querySelectorAll('button:first-child')];
          items[(items.indexOf(e.target) + items.length + (e.key === 'ArrowDown' ? 1 : -1)) % items.length].focus();
        }
      };
      box.onclose = () => { if (dialog === box) close(); };
      filter();
      document.body.append(box);
      box.showModal();
      input.focus();
    }
    return (main, id) => {
      if (page === main && episode === String(id)) return;
      close();
      document.removeEventListener('keydown', open);
      page?.removeAttribute('data-hhr-round-reading');
      page = main;
      if (reading) page?.setAttribute('data-hhr-round-reading', '');
      episode = String(id);
      if (page) document.addEventListener('keydown', open);
    };
  }

  function create() {
    const setIndex = sectionIndex();
    const marks = globalThis.HhrFichaMarks.owner('summary-actions');
    let menu = null, trigger = null, backdrop = null, compact = false;
    let card = null, episode = '', shortcut = null, round = null, tabsBottom = 0;
    const anchored = globalThis.CSS?.supports('position-anchor: --hhr-note-corner');

    function syncNewEvolutionLabel() {
      if (!shortcut) return;
      const minimized = Boolean(globalThis.HhrChecklistEvolution?.minimizedEvolutionDialog?.());
      const label = minimized ? 'Retomar evolución' : 'Nueva evolución';
      if (shortcut.title !== label) {
        shortcut.title = label;
        shortcut.setAttribute('aria-label', label);
      }
      shortcut.toggleAttribute('data-hhr-resume-evolution', minimized);
    }

    function openNewEvolution() {
      if (shortcut?.hidden || !card?.isConnected || episodeOf(location) !== episode ||
          document.documentElement.matches('[data-hhr-summary-actions-cover],[data-hhr-ficha-settling]')) return;
      const evolution = globalThis.HhrChecklistEvolution;
      const minimized = evolution?.minimizedEvolutionDialog?.();
      if (minimized) {
        minimized.querySelector(select.dialogMaximizeBtn)?.click();
        return;
      }
      if (!evolution?.dialogs().length) evolution?.summaryNewNoteAction(card, menu)?.click();
    }

    // On narrow screens Centro HHR and the native pencil both float above the note.
    function unobstructedBottom(right, bottom) {
      const pending = document.documentElement.hasAttribute('data-hhr-pending-room');
      if (innerWidth > 560 && !pending) return bottom;
      const size = matchMedia('(pointer:coarse)').matches ? 44 : 34;
      const controls = [trigger, document.getElementById('hhr-clinical-operations-bar')];
      if (pending) controls.push(document.querySelector('[data-hhr-pending-changes="host"]'));
      const obstacles = controls.filter(el => el?.getClientRects().length && getComputedStyle(el).visibility === 'visible')
        .map(el => el.getBoundingClientRect()).sort((a, b) => b.top - a.top);
      for (const box of obstacles) {
        if (right > box.left && right - size < box.right && bottom > box.top && bottom - size < box.bottom) bottom = box.top - 6;
      }
      return bottom;
    }

    function measureNewEvolution(top = 0) {
      tabsBottom = top;
      if (!shortcut || document.documentElement.hasAttribute('data-hhr-summary-actions-cover')) return null;
      const rect = card?.isConnected && (!round?.hasAttribute('data-hhr-round-arriving') ||
        getComputedStyle(card).visibility === 'visible') && card.getBoundingClientRect();
      const edge = rect && card.clientLeft + card.clientWidth - 6;
      const bottom = rect && unobstructedBottom(rect.left + edge, rect.bottom - 6);
      // scrollIntoView can leave a fractional pixel past the viewport. The button sits 6px inside the card.
      const visible = Boolean(rect?.width && Math.round(rect.bottom) <= innerHeight && bottom - 48 >= Math.max(top, rect.top) &&
        rect.right >= 50 && Math.round(rect.right) <= innerWidth && !card.closest('[aria-hidden="true"],[hidden],[inert]'));
      if (!visible) return { visible: false };
      return {
        visible: true,
        lift: rect.bottom - 6 - bottom + 'px',
        inset: anchored ? card.offsetWidth - edge + 'px' : '',
        left: anchored ? '' : rect.left + edge + 'px',
        top: anchored ? '' : rect.bottom - 6 + 'px',
      };
    }
    function applyNewEvolution(plan) {
      if (!plan || !shortcut) return;
      if (plan.visible) {
        if (shortcut.style.getPropertyValue('--hhr-note-lift') !== plan.lift) shortcut.style.setProperty('--hhr-note-lift', plan.lift);
        if (anchored) {
          if (shortcut.style.getPropertyValue('--hhr-note-end') !== plan.inset) shortcut.style.setProperty('--hhr-note-end', plan.inset);
        } else {
          shortcut.style.left = plan.left;
          shortcut.style.top = plan.top;
        }
      }
      if (shortcut.hidden === plan.visible) shortcut.hidden = !plan.visible;
    }
    function placeNewEvolution(top = 0) {
      applyNewEvolution(measureNewEvolution(top));
    }

    const observeNode = (node, cb, opts) => {
      if (globalThis.HhrDomObserverHub?.watchElement) return globalThis.HhrDomObserverHub.watchElement(node, cb, opts);
      const fallback = new MutationObserver(cb);
      fallback.observe(node, opts);
      return () => fallback.disconnect();
    };
    let stopArrival = null;

    function paintedShade() {
      if (!backdrop || backdrop.hidden || backdrop.style.visibility === 'hidden' || !backdrop.getClientRects().length) return false;
      const style = getComputedStyle(backdrop);
      return style.visibility === 'visible' && Number(style.opacity) > 0;
    }

    let lastDockSig = '';
    function paint() {
      const root = document.documentElement;
      const covered = root.hasAttribute('data-hhr-summary-actions-cover');
      const liveTrigger = Boolean(trigger?.isConnected);
      const expanded = liveTrigger && trigger.getAttribute('aria-expanded') === 'true';
      marks.begin();
      if (liveTrigger) {
        marks.set(menu.parentElement, 'data-hhr-summary-pencil', '');
        if (compact && marks.original(trigger, 'aria-label') === 'summary button form') {
          marks.set(trigger, 'aria-label', 'Acciones del resumen');
        }
        marks.set(menu, 'data-hhr-summary-actions', expanded ? 'open' : 'closed');
        // The bar reserves its place until the native shade finishes fading out.
        if ((expanded && trigger.getClientRects().length) || paintedShade()) {
          marks.set(root, 'data-hhr-summary-actions-cover', '');
        }
      }
      if (card) marks.set(card, 'data-hhr-new-evolution', '');
      marks.end();
      syncNewEvolutionLabel();
      const nextCovered = root.hasAttribute('data-hhr-summary-actions-cover');
      const dockSig = `${liveTrigger ? 1 : 0}:${expanded ? 1 : 0}:${nextCovered ? 1 : 0}`;
      if (dockSig !== lastDockSig) {
        lastDockSig = dockSig;
        globalThis.HhrFichaWindows?.relayoutDock?.();
      }
      if (covered && !nextCovered) placeNewEvolution(tabsBottom);
    }

    // Some controlled SpeedDials only return focus on Escape. Let Eloísa handle the
    // key first, then close via the same trigger if the same menu is still open.
    function watchEscape(button, list) {
      const host = list.parentElement;
      let frame = 0;
      const open = () => compact && button.isConnected && button.getAttribute('aria-expanded') === 'true' &&
        list.previousElementSibling === button && button.getAttribute('aria-controls') === list.id;
      const onKey = event => {
        if (event.key !== 'Escape' || event.isComposing || event.repeat || event.defaultPrevented || frame ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
            (!button.contains(event.target) && !list.contains(event.target)) || !open()) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!open() || !(document.activeElement === button || list.contains(document.activeElement))) return;
          button.focus({ preventScroll:true });
          if (open()) button.click();
        });
      };
      host.addEventListener('keydown', onKey, true);
      return () => {
        host.removeEventListener('keydown', onKey, true);
        if (frame) cancelAnimationFrame(frame);
      };
    }

    let stopControlWatches = [];
    const clearControlWatches = () => { while (stopControlWatches.length) stopControlWatches.pop()(); };
    let stopFormWatch = null;
    function refresh(main, isCompact = false) {
      compact = isCompact;
      if (!main) { stopFormWatch?.(); stopFormWatch = null; }
      else if (!stopFormWatch && globalThis.HhrFichaDialogs?.observeForms) {
        stopFormWatch = globalThis.HhrFichaDialogs.observeForms(() => syncNewEvolutionLabel());
      }
      const nextMenu = main?.querySelector(select.summaryActionsMenu) ||
        main?.querySelector('.MuiSpeedDial-root > .MuiSpeedDial-actions[role="menu"]');
      const nextTrigger = nextMenu?.previousElementSibling;
      const shade = nextMenu?.parentElement.previousElementSibling;
      const valid = nextTrigger?.matches('button[aria-expanded]') &&
        (!nextMenu.id || !nextTrigger.getAttribute('aria-controls') || nextTrigger.getAttribute('aria-controls') === nextMenu.id);
      const nextBackdrop = valid && shade?.matches('.MuiBackdrop-root') ? shade : null;
      if (menu !== (valid ? nextMenu : null) || trigger !== (valid ? nextTrigger : null) || backdrop !== nextBackdrop) {
        clearControlWatches();
        backdrop?.removeEventListener('transitionend', paint);
        backdrop?.removeEventListener('transitioncancel', paint);
        menu = valid ? nextMenu : null;
        trigger = valid ? nextTrigger : null;
        backdrop = nextBackdrop;
        if (trigger) {
          stopControlWatches.push(observeNode(trigger, paint, { attributes: true, attributeFilter: ['aria-expanded'] }),
            watchEscape(trigger, menu));
        }
        if (backdrop) {
          stopControlWatches.push(observeNode(backdrop, paint, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] }));
          backdrop.addEventListener('transitionend', paint);
          backdrop.addEventListener('transitioncancel', paint);
        }
      }
      paint();
    }

    function setNewEvolution(nextCard, encounterId) {
      const id = episodeOf(location);
      // Presentation has already checked the card's visibility in this refresh.
      const available = id && id === String(encounterId) && nextCard?.isConnected &&
        globalThis.HhrChecklistEvolution?.summaryNewNoteAction(nextCard, menu);
      card = available ? nextCard : null;
      episode = card ? id : '';
      const nextRound = card?.closest('[data-hhr-round="frame"]') || null;
      if (round !== nextRound) {
        stopArrival?.();
        stopArrival = null;
        round = nextRound;
        if (round) {
          stopArrival = observeNode(round, () => placeNewEvolution(tabsBottom), { attributes: true, attributeFilter: ['data-hhr-round-arriving'] });
        }
      }
      if (card && !shortcut) {
        shortcut = document.createElement('button');
        shortcut.id = 'hhr-summary-new-evolution';
        shortcut.type = 'button';
        shortcut.hidden = true;
        shortcut.setAttribute('aria-label', 'Nueva evolución');
        shortcut.title = 'Nueva evolución';
        const icon = document.createElement('span');
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = '+';
        shortcut.prepend(icon);
        shortcut.addEventListener('click', openNewEvolution);
        document.body.append(shortcut);
      } else if (!card && shortcut) {
        shortcut.remove();
        shortcut = null;
      }
      paint();
      return card;
    }

    return { refresh, setNewEvolution, placeNewEvolution, measureNewEvolution, applyNewEvolution, setIndex, syncNewEvolutionLabel };
  }

  globalThis.HhrFichaSummaryActions = Object.freeze({ create });
})();
