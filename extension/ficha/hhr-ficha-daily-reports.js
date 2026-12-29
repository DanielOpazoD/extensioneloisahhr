/* The two native reports on the compact summary. Eloísa owns their forms, validation and print actions. */
(() => {
  'use strict';
  const { words, episodeOf } = globalThis.HhrEloisaMap;
  const hiddenContext = 'dialog,[role="dialog"],[hidden],[inert],main [aria-hidden="true"]';
  const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';

  function dailyRow(main) {
    const labels = [...main.querySelectorAll('form label')].filter(label =>
      /^resumen diario (?:del? )?paciente$/i.test(words(label)) && !label.closest(hiddenContext));
    if (labels.length !== 1) return null;
    const field = labels[0].control;
    const form = field?.form || labels[0].closest('form'), row = form?.closest(GRID_ITEM);
    const hasSingleDateField = form && (
      form.querySelectorAll('.MuiPickersTextField-root').length === 1 ||
      (field?.matches('input') && form.querySelectorAll('input:not([type="hidden"])').length === 1)
    );
    if (!row || !hasSingleDateField) return null;
    if (![...form.querySelectorAll('button')].some(button => /^impri(?:mir|miendo)/i.test(words(button)))) return null;
    const actions = form.parentElement;
    // Hide the complete line only when the other items are its byline and the native evolution print shortcut.
    return actions.parentElement === row && [...row.children].every(el => el === actions || el.matches('p.MuiTypography-root')) &&
      [...actions.children].every(el => el === form || el.matches('hr,.MuiDivider-vertical,[data-hhr-print-caption="Evolución"]')) ? row : form;
  }

  function ordersButton(main) {
    const buttons = [...main.querySelectorAll(`:is(${GRID_ITEM}) > button:only-child`)].filter(button => {
      const label = button.getAttribute('aria-label') || button.querySelector('svg[aria-label]')?.getAttribute('aria-label') || words(button);
      return /^imprimir indicaciones$/i.test(label.trim()) && !button.closest(hiddenContext);
    });
    return buttons.length === 1 ? buttons[0] : null;
  }

  function create(repack) {
    const marks = globalThis.HhrFichaMarks.owner('daily-reports');
    const trigger = document.createElement('button'), popup = document.createElement('div'), list = document.createElement('div');
    trigger.type = 'button';
    trigger.id = 'hhr-daily-reports';
    // No text of its own: the stylesheet draws the ⋮ of the ficha's other menus, and the label names it.
    trigger.title = 'Informes del día';
    trigger.setAttribute('aria-label', trigger.title);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-controls', 'hhr-daily-reports-menu');
    popup.id = 'hhr-daily-reports-menu';
    popup.popover = 'auto';
    trigger.popoverTargetElement = popup;
    list.setAttribute('focusgroup', 'menu nomemory');
    const fallback = !('focusGroup' in HTMLElement.prototype);
    // focusgroup handles arrow keys on supporting engines. Keep the menu semantics explicit in both paths.
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-labelledby', trigger.id);
    const item = name => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.setAttribute('role', 'menuitem');
      if (fallback) button.tabIndex = -1;
      list.append(button);
      return button;
    };
    const summary = item('Resumen diario del paciente'), print = item('Imprimir indicaciones del día');
    popup.append(list);
    let primary, daily, orders, route, opened = false;
    const live = () => route === location.pathname && primary?.isConnected;
    const items = () => [summary, print].filter(button => !button.hidden && !button.disabled);
    const menuOpen = () => popup.matches(':popover-open');
    function paint() {
      marks.begin();
      marks.set(primary, 'data-hhr-report-tabs', '');
      marks.set(daily, 'data-hhr-daily-report', opened ? 'open' : 'closed');
      marks.set(orders?.parentElement, 'data-hhr-orders-report', '');
      marks.end();
    }
    function closeDaily() {
      if (opened) { opened = false; paint(); repack(); }
    }
    function choose(event) {
      if (!live() || !menuOpen() || trigger.hidden) return;
      popup.hidePopover();
      if (event.currentTarget === print) {
        const main = orders?.closest('main');
        if (main?.isConnected && !orders.matches(':disabled,[aria-disabled="true"]') && ordersButton(main) === orders) orders.click();
      } else if (daily?.isConnected) {
        opened = true; paint(); repack();
        daily.scrollIntoView({block:'nearest'});
        daily.querySelector('[role="spinbutton"], input:not([type="hidden"])')?.focus({preventScroll:true});
      }
    }
    summary.addEventListener('click', choose);
    print.addEventListener('click', choose);
    popup.addEventListener('beforetoggle', event => {
      trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
      if (event.newState === 'open') {
        closeDaily();
        placeMenu();
      }
    });
    function pageKey(event) {
      if (!live() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (event.key === 'Escape' && opened && daily?.contains(target)) {
        event.preventDefault(); closeDaily(); trigger.focus();
      } else if (target === trigger && ['ArrowDown','ArrowUp'].includes(event.key)) {
        event.preventDefault();
        if (!menuOpen()) trigger.click();
        items().at(event.key === 'ArrowUp' ? -1 : 0)?.focus();
      } else if (event.key === 'Tab' && !event.shiftKey && !trigger.hidden && primary.contains(target) &&
          target.matches('[role="tab"][aria-selected="true"]')) {
        event.preventDefault(); trigger.focus();
      } else if (event.key === 'Tab' && (target === trigger || popup.contains(target))) {
        if (menuOpen()) popup.hidePopover();
        const selected = primary.querySelector('[role="tab"][aria-selected="true"]');
        if (selected) {
          selected.focus({preventScroll:true});
          if (event.shiftKey) event.preventDefault();
        }
      } else if (fallback && popup.contains(target) && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        event.preventDefault();
        const all = items(), at = all.indexOf(target), key = event.key;
        const next = key === 'Home' ? 0 : key === 'End' ? all.length - 1 : (at + (key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
        all[next]?.focus();
      }
    }
    function outside(event) {
      if (opened && !daily?.contains(event.target) && !event.target.closest('.MuiPopper-root,.MuiPopover-root,.MuiModal-root,[role="dialog"]')) closeDaily();
    }
    // A popover can open without an implicit anchor. Use the rendered ⋮ (including
    // its vertical translation) before the first paint and while the menu is open.
    function placeMenu() {
      const { left, top, bottom } = trigger.getBoundingClientRect();
      const above = top > innerHeight - bottom;
      popup.toggleAttribute('data-hhr-above', above);
      popup.style.setProperty('--hhr-reports-edge', (above ? innerHeight - top : bottom) + 'px');
      popup.style.setProperty('--hhr-reports-left', left + 'px');
    }
    function measurePlace() {
      if (!primary || !trigger.isConnected) return null;
      const tabs = primary.querySelectorAll('[role="tab"]');
      let anchor;
      for (let i = tabs.length - 1; i >= 0; i--) {
        if (tabs[i].getClientRects().length) { anchor = tabs[i]; break; }
      }
      const line = primary.getBoundingClientRect();
      if (!anchor || !line.width) return { clear: true };
      const style = getComputedStyle(trigger), size = parseFloat(style.width);
      const bar = document.getElementById('hhr-clinical-operations-bar')?.getBoundingClientRect();
      const last = anchor.getBoundingClientRect();
      const overlaps = bar?.width && bar.top < line.bottom && bar.bottom > line.top && bar.left > line.left && bar.left < line.right;
      const limit = Math.min(line.right, innerWidth, overlaps ? bar.left - 4 : Infinity);
      const reserve = Math.ceil(line.right - limit + size + 8) + 'px';
      const left = Math.max(line.left, Math.min(last.right + 6, limit - size - 2)) + 'px';
      const center = last.top + last.height / 2 + 'px';
      const covered = primary.closest('[aria-hidden="true"],[inert]') || document.documentElement.hasAttribute('data-hhr-summary-actions-cover');
      const hidden = Boolean(covered) || line.bottom <= 0 || line.top >= innerHeight;
      return { clear: false, reserve, left, center, hidden };
    }
    function applyPlace(plan) {
      if (!plan || !primary || !trigger.isConnected) return;
      if (plan.clear) { clear(); return; }
      if (primary.style.getPropertyValue('--hhr-reports-space') !== plan.reserve) primary.style.setProperty('--hhr-reports-space', plan.reserve);
      if (trigger.style.left !== plan.left) trigger.style.left = plan.left;
      if (trigger.style.getPropertyValue('--hhr-report-center') !== plan.center) trigger.style.setProperty('--hhr-report-center', plan.center);
      // MUI hides body siblings while a portal is open. Reattached controls can miss its cleanup.
      if (!plan.hidden) {
        if (trigger.hasAttribute('aria-hidden')) trigger.removeAttribute('aria-hidden');
        if (popup.hasAttribute('aria-hidden')) popup.removeAttribute('aria-hidden');
      }
      if (trigger.hidden !== plan.hidden) trigger.hidden = plan.hidden;
      if (menuOpen()) {
        if (trigger.hidden) popup.hidePopover();
        else placeMenu();
      }
    }
    function place() {
      applyPlace(measurePlace());
    }
    function clear({ keepControls = false } = {}) {
      if (popup.isConnected && menuOpen()) popup.hidePopover();
      // Keep only the static controls during a synchronous tab replacement.
      if (keepControls && trigger.isConnected && popup.isConnected) {
        trigger.hidden = true;
      } else {
        trigger.remove();
        popup.remove();
        document.removeEventListener('keydown', pageKey);
        document.removeEventListener('pointerdown', outside, true);
      }
      primary?.style.removeProperty('--hhr-reports-space');
      opened = false; primary = daily = orders = route = null; marks.clear();
    }
    function refresh(main, tabs, encounter) {
      if (!main || !tabs || (episodeOf(location) && episodeOf(location) !== String(encounter))) { clear(); return; }
      const row = dailyRow(main), button = ordersButton(main);
      if (!row && !button) { clear(); return; }
      const replaced = route !== location.pathname || primary !== tabs || daily !== row;
      if (primary && (replaced || orders !== button) && menuOpen()) popup.hidePopover();
      if (primary !== tabs) primary?.style.removeProperty('--hhr-reports-space');
      if (replaced) closeDaily();
      primary = tabs; daily = row; orders = button; route = location.pathname;
      const sumHidden = !row, sumAuto = Boolean(row), printHidden = !button, printAuto = !row;
      const printDisabled = Boolean(button?.matches(':disabled,[aria-disabled="true"]'));
      if (summary.hidden !== sumHidden) summary.hidden = sumHidden;
      if (summary.autofocus !== sumAuto) summary.autofocus = sumAuto;
      if (print.hidden !== printHidden) print.hidden = printHidden;
      if (print.autofocus !== printAuto) print.autofocus = printAuto;
      if (print.disabled !== printDisabled) print.disabled = printDisabled;
      if (!trigger.isConnected) {
        trigger.setAttribute('aria-expanded', 'false');
        document.body.append(trigger, popup);
        document.addEventListener('keydown', pageKey);
        document.addEventListener('pointerdown', outside, true);
      }
      paint();
    }
    return { refresh, place, measurePlace, applyPlace, clear };
  }
  globalThis.HhrFichaDailyReports = Object.freeze({ create });
})();
