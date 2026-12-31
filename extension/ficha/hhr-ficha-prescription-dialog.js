/**
 * Compact redesign and continuous multi-drug entry mode for Eloísa's
 * «Indicaciones - Fármacos» dialog (Resumen and Alta, DEC-175).
 *
 * Keeps Eloísa's native React form, validation, catalogs and POST submission intact.
 * Adds structural marks via HhrFichaMarks for compact layout (anthropometry row,
 * non-wrapping field+switch rows, uniform 32 px inputs) and a lightweight bottom bar
 * with «Seguir agregando» that smoothly reopens the native dialog on the same tab
 * and focuses the next medication field after each confirmed Agregar.
 * Fully reversible in «Eloísa original» (OFF).
 */
(() => {
  'use strict';
  const previous = globalThis.HhrFichaPrescriptionDialog?.dispose?.();
  const {
    BAR_ATTR, FOREIGN, TITLE_RE, AGREGAR_RE, EDIT_SAVE_RE, CLOSE_RE, ANTHRO_SEL,
    isPrescriptionDialog, isStructuralRxDialog, isMountedRxDialog, isMinimizedPaper, isEditDialog, findOpenRxDialog, findCloseButton,
    activeTabOf, readItemLabel, focusPrimaryField, isEmptyControl, listMissingRequired, markDialogStructure,
  } = globalThis.HhrFichaPrescriptionLayout;
  const VEIL_ID = 'hhr-rx-reopen-veil';
  const PREF_KEY = 'hhr-rx-keep-open-v1';
  const ERROR_TOAST = '.MuiAlert-standardError,.MuiAlert-filledError,.MuiAlert-outlinedError';
  const SUCCESS_TOAST = '.MuiAlert-standardSuccess,.MuiAlert-filledSuccess,.MuiAlert-outlinedSuccess';
  const ERROR_TEXT = /(?:error|fall[oó]|no se pudo|inv[aá]lid|obligatori|requerid|incomplet|rechaz|campos?\s+pendientes?)/i;
  const FAB_SEL = '#summarybuttonform button.MuiSpeedDial-fab, button.MuiSpeedDial-fab[aria-label="summary button form"],' +
    'button.MuiSpeedDial-fab[aria-label="Acciones del resumen"], .MuiSpeedDial-fab';
  const ARMED_MAX_MS = 15_000;
  const SELECT_LISTBOX_SEL = '.MuiPopover-root [role="listbox"], .MuiMenu-paper [role="listbox"],' +
    ' .MuiPopover-root [role="menu"], .MuiMenu-paper [role="menu"]';
  const { select, words, episodeOf } = globalThis.HhrEloisaMap;
  const marks = globalThis.HhrFichaMarks.owner('prescription-dialog');
  const plain = globalThis.HhrSharedUtils.plain;
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact' &&
    globalThis.HhrEloisaFeaturePolicy?.isModuleEnabledInPage('treatment') !== false;
  const visible = el => Boolean(el && el.isConnected && !el.closest(FOREIGN) && (!el.getClientRects || el.getClientRects().length));
  const isMenuVisible = el => {
    if (!el || !el.isConnected || el.closest(FOREIGN)) return false;
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    return !style || (style.display !== 'none' && style.visibility !== 'hidden');
  };
  const waitFrame = () => new Promise(resolve => (
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(resolve, 0)) : setTimeout(resolve, 0)
  ));
  const waitMs = ms => new Promise(resolve => setTimeout(resolve, ms));

  function readKeepPref() {
    try {
      const raw = globalThis.sessionStorage?.getItem(PREF_KEY);
      if (raw === '0') return false;
      if (raw === '1') return true;
    } catch { /* Storage unavailable. */ }
    return true;
  }
  function saveKeepPref(value) {
    try { globalThis.sessionStorage?.setItem(PREF_KEY, value ? '1' : '0'); } catch { /* Ignore. */ }
  }

  let keepOpen = typeof previous?.keepOpen === 'boolean' ? previous.keepOpen : readKeepPref();
  const session = { episode: '', path: '', count: 0, lastLabel: '' };
  let armed = null;
  let reopening = false;
  let reopenSeq = 0;
  let veilTimer = 0;
  let lastTrigger = null;
  let pendingSelect = null;
  let replayingSelectUp = false;
  const trackedPapers = new Set();
  const expandedAnthro = new WeakSet();
  const attemptedForms = new WeakSet();
  const lastFocusedTab = new WeakMap();
  const dialogWaiters = new Set();
  let sessionPaper = null;
  let openedSpeedDialFab = null;

  function removeVeil() {
    clearTimeout(veilTimer);
    veilTimer = 0;
    document.getElementById(VEIL_ID)?.remove();
  }

  function showVeil() {
    if (!compact() || !document.body || document.getElementById(VEIL_ID)) return;
    const veil = Object.assign(document.createElement('div'), { id: VEIL_ID, className: 'hhr-rx-reopen-veil' });
    veil.setAttribute('aria-hidden', 'true');
    veil.append(Object.assign(document.createElement('span'), { className: 'hhr-rx-reopen-pill', textContent: 'Preparando siguiente indicación…' }));
    document.body.append(veil);
    clearTimeout(veilTimer);
    veilTimer = setTimeout(removeVeil, 2400);
  }

  function resetSession() {
    sessionPaper = null;
    Object.assign(session, { episode: '', path: '', count: 0, lastLabel: '' });
  }

  function closeOwnSpeedDial() {
    const fab = openedSpeedDialFab;
    openedSpeedDialFab = null;
    if (fab?.isConnected && fab.getAttribute('aria-expanded') === 'true') fab.click();
  }

  function disarm() {
    armed = pendingSelect = null;
    reopenSeq += 1;
    reopening = false;
    closeOwnSpeedDial();
    removeVeil();
    if (dialogWaiters.size) for (const check of [...dialogWaiters]) check();
  }

  function findSummaryPrescriptionAction() {
    const labelSel = [select.summaryFormLabels, '.MuiSpeedDialAction-staticTooltipLabel'].filter(Boolean).join(',');
    for (const label of document.querySelectorAll(labelSel)) {
      if (!TITLE_RE.test(plain(label.textContent))) continue;
      const host = (label.id?.endsWith('-label') && document.getElementById(label.id.slice(0, -'-label'.length))) ||
        label.closest('.MuiSpeedDialAction-staticTooltip');
      const btn = host?.querySelector('button:not(:disabled):not([aria-disabled="true"])');
      if (btn) return btn;
    }
    for (const btn of document.querySelectorAll('#summarybuttonform-actions button, .MuiSpeedDial-actions button, button.MuiSpeedDialAction-fab')) {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      const labelled = btn.getAttribute('aria-labelledby');
      const lblText = labelled ? labelled.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ') : '';
      const text = plain(btn.getAttribute('aria-label') || btn.getAttribute('title') || lblText || btn.textContent || '');
      if (TITLE_RE.test(text)) return btn;
    }
    return null;
  }

  function findDischargePrescriptionTrigger() {
    if (lastTrigger?.isConnected && !lastTrigger.disabled && lastTrigger.closest('main[data-hhr-ficha-view="discharge"]')) {
      return lastTrigger;
    }
    const main = document.querySelector('main[data-hhr-ficha-view="discharge"]');
    if (!main) return null;
    return [...main.querySelectorAll('button:not(:disabled)')]
      .find(btn => /^generar receta de alta$/.test(plain(btn.textContent))) || null;
  }

  function hasNewErrorAlert(existingErrors) {
    for (const alert of document.querySelectorAll(`${ERROR_TOAST}, .MuiSnackbar-root [role="alert"]`)) {
      if (existingErrors?.has(alert) || !visible(alert)) continue;
      if (alert.matches(ERROR_TOAST)) return true;
      if (alert.matches(`${SUCCESS_TOAST}, [data-hhr-pending-changes], .MuiSnackbarContent-root`)) continue;
      if (ERROR_TEXT.test(words(alert))) return true;
    }
    return false;
  }

  function waitForDialog(exclude, timeoutMs, seq) {
    return new Promise(resolve => {
      const foundNow = findOpenRxDialog(exclude);
      if (foundNow) { resolve(foundNow); return; }
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        dialogWaiters.delete(check);
        stop();
        clearTimeout(timer);
        resolve(value);
      };
      const check = () => {
        if (seq !== reopenSeq || !compact()) { finish(null); return; }
        const found = findOpenRxDialog(exclude);
        if (found) finish(found);
      };
      dialogWaiters.add(check);
      const stop = globalThis.HhrDomObserverHub?.watchBodyChildren
        ? globalThis.HhrDomObserverHub.watchBodyChildren(check)
        : (() => {
          const obs = new MutationObserver(check);
          obs.observe(document.body, { childList: true, subtree: true });
          return () => obs.disconnect();
        })();
      const timer = setTimeout(() => finish(seq === reopenSeq ? findOpenRxDialog(exclude) : null), timeoutMs);
    });
  }

  function renderBarHint(bar, paper) {
    const hint = bar?.querySelector('.hhr-rx-hint');
    if (!hint) return;
    const text = listMissingRequired(paper, attemptedForms);
    hint.textContent = text;
    hint.hidden = !text;
  }

  function renderBarState(bar, paper) {
    const input = bar.querySelector('.hhr-rx-keep-input');
    const status = bar.querySelector('.hhr-rx-status');
    const doneBtn = bar.querySelector('.hhr-rx-done');
    if (input) input.checked = keepOpen;
    const sameSession = session.episode === episodeOf(location) && session.path === location.pathname && session.count > 0;
    if (sameSession) {
      const label = session.lastLabel ? `: ${session.lastLabel}` : '';
      status.dataset.hhrRxAdded = '1';
      status.textContent = session.count === 1
        ? (session.lastLabel ? `Agregado${label}` : '1 indicación agregada')
        : (session.lastLabel ? `${session.count} agregados · último${label}` : `${session.count} indicaciones agregadas`);
    } else {
      delete status.dataset.hhrRxAdded;
      status.textContent = keepOpen ? 'Queda abierto tras agregar' : 'Se cerrará al agregar';
    }
    renderBarHint(bar, paper);
    if (doneBtn) {
      const closeBtn = findCloseButton(paper);
      doneBtn.hidden = !sameSession || !closeBtn;
    }
  }

  function ensureBar(paper) {
    let bar = paper.querySelector(`:scope > [${BAR_ATTR}]`);
    if (!bar) {
      bar = Object.assign(document.createElement('div'), { className: 'hhr-rx-bar' });
      bar.setAttribute(BAR_ATTR, '1');
      const label = Object.assign(document.createElement('label'), { className: 'hhr-rx-keep' });
      const checkbox = Object.assign(document.createElement('input'), { type: 'checkbox', className: 'hhr-rx-keep-input', checked: keepOpen });
      checkbox.addEventListener('change', () => {
        keepOpen = checkbox.checked;
        saveKeepPref(keepOpen);
        if (!keepOpen) armed = null;
        renderBarState(bar, paper);
      });
      label.append(checkbox, Object.assign(document.createElement('span'), { textContent: 'Seguir agregando' }));
      const status = Object.assign(document.createElement('span'), { className: 'hhr-rx-status' });
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      const hint = Object.assign(document.createElement('span'), { className: 'hhr-rx-hint', hidden: true });
      const doneBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'hhr-rx-done', textContent: 'Listo' });
      doneBtn.addEventListener('click', () => { disarm(); resetSession(); findCloseButton(paper)?.click(); });
      bar.append(label, status, hint, doneBtn);
      paper.append(bar);
    }
    renderBarState(bar, paper);
  }

  async function openFromSummary(state, seq, timeoutMs) {
    let opened = findOpenRxDialog(state.paper);
    if (opened) return opened;
    let action = findSummaryPrescriptionAction();
    if (action && !action.closest('.MuiSpeedDial-actionsClosed')) {
      action.click();
      opened = await waitForDialog(state.paper, timeoutMs, seq);
      if (opened || seq !== reopenSeq) return opened;
    }
    const fab = document.querySelector(FAB_SEL);
    if (fab && !fab.disabled) {
      let openedByUs = false;
      try {
        if (fab.getAttribute('aria-expanded') !== 'true') {
          fab.click();
          openedByUs = true;
          openedSpeedDialFab = fab;
          await waitMs(120);
        }
        if (seq !== reopenSeq) return null;
        if ((opened = findOpenRxDialog(state.paper))) return opened;
        if ((action = findSummaryPrescriptionAction())) {
          action.click();
          if ((opened = await waitForDialog(state.paper, 1600, seq))) return opened;
        }
        return null;
      } finally {
        if (openedByUs && openedSpeedDialFab === fab) closeOwnSpeedDial();
      }
    } else if (action) {
      action.click();
      return waitForDialog(state.paper, timeoutMs, seq);
    }
    return null;
  }

  async function reopenAfterSubmit(state) {
    if (reopening) return;
    reopening = true;
    const seq = ++reopenSeq;
    const canContinue = () => seq === reopenSeq && compact() && keepOpen &&
      episodeOf(location) === state.episode && location.pathname === state.path && !hasNewErrorAlert(state.existingErrors);
    try {
      await waitMs(60);
      if (!canContinue() || findOpenRxDialog(state.paper)) return;
      showVeil();
      const openOnce = async timeoutMs => {
        if (state.source !== 'discharge') return openFromSummary(state, seq, timeoutMs);
        const trigger = findDischargePrescriptionTrigger();
        if (!trigger) return null;
        trigger.click();
        return waitForDialog(state.paper, 1800, seq);
      };
      let fresh = await openOnce(700);
      if (!fresh && canContinue()) { await waitMs(240); if (canContinue()) fresh = await openOnce(1400); }
      if (!fresh || seq !== reopenSeq || !compact() || episodeOf(location) !== state.episode) return;
      const sameSession = session.episode === state.episode && session.path === state.path;
      Object.assign(session, { episode: state.episode, path: state.path, count: (sameSession ? session.count : 0) + 1, lastLabel: state.itemLabel });
      removeVeil();
      globalThis.HhrFichaDialogs?.scan?.();
      if (state.tabIndex > 0) {
        const tabs = [...fresh.querySelectorAll('.MuiTabs-root [role="tab"]')];
        const targetTab = tabs.find(t => plain(t.textContent) === state.tabLabel) || tabs[state.tabIndex];
        if (targetTab && targetTab.getAttribute('aria-selected') !== 'true') { targetTab.click(); await waitFrame(); }
      }
      await waitFrame();
      if (fresh.isConnected && seq === reopenSeq) {
        const bar = fresh.querySelector(`:scope > [${BAR_ATTR}]`);
        if (bar) renderBarState(bar, fresh);
        lastFocusedTab.set(fresh, activeTabOf(fresh).index);
        focusPrimaryField(fresh);
      }
    } finally {
      if (seq === reopenSeq) { reopening = false; removeVeil(); }
    }
  }

  function scheduleFocusPrimary(paper, tabIndex) {
    if (typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() => {
      if (!compact() || !trackedPapers.has(paper) || !paper.isConnected ||
          isMinimizedPaper(paper) || !isPrescriptionDialog(paper)) return;
      if (activeTabOf(paper).index !== tabIndex || findVisibleSelectListbox()) return;
      if (document.querySelector('.MuiAutocomplete-popper')) return;
      const ae = document.activeElement;
      if (ae && ae !== document.body && paper.contains(ae) &&
          ae.matches('input,textarea,select,[role="combobox"],[contenteditable="true"]')) return;
      if (!focusPrimaryField(paper)) lastFocusedTab.delete(paper);
    });
  }

  function checkArmedClose(activePapers) {
    if (!armed) return;
    if (Date.now() - armed.at > ARMED_MAX_MS || !compact() || episodeOf(location) !== armed.episode || location.pathname !== armed.path) {
      armed = null; return;
    }
    if (isMinimizedPaper(armed.paper)) { armed = null; return; }
    if (activePapers.has(armed.paper)) return;
    // If the form is merely covered by another modal/confirmation (aria-hidden), do not mistake it for closed.
    if ((isMountedRxDialog ? isMountedRxDialog(armed.paper) : (armed.paper.isConnected && !armed.paper.closest('.MuiModal-hidden,[hidden]'))) &&
        !isMinimizedPaper(armed.paper)) return;
    const state = armed;
    armed = null;
    void reopenAfterSubmit(state);
  }

  function syncAll(papers) {
    marks.begin();
    const active = new Set();
    const barOwners = new Set();
    let hasAliveMinimized = false;
    if (compact()) {
      for (const paper of papers || []) {
        if (isMinimizedPaper(paper) && isStructuralRxDialog(paper)) {
          hasAliveMinimized = true;
          if (armed?.paper === paper) armed = null;
          continue;
        }
        if (!isPrescriptionDialog(paper)) continue;
        active.add(paper); trackedPapers.add(paper);
        markDialogStructure(marks, expandedAnthro, attemptedForms, paper);
        const edit = isEditDialog(paper);
        const tabIndex = activeTabOf(paper).index;
        if (!edit) {
          sessionPaper = paper;
          barOwners.add(paper);
          ensureBar(paper);
          if (!lastFocusedTab.has(paper) || lastFocusedTab.get(paper) !== tabIndex) {
            lastFocusedTab.set(paper, tabIndex);
            if (!reopening) scheduleFocusPrimary(paper, tabIndex);
          }
        } else if (!lastFocusedTab.has(paper)) {
          lastFocusedTab.set(paper, tabIndex);
        }
      }
    }
    for (const bar of document.querySelectorAll(`[${BAR_ATTR}]`)) if (!barOwners.has(bar.parentElement)) bar.remove();
    for (const paper of [...trackedPapers]) if (!active.has(paper)) trackedPapers.delete(paper);
    marks.end();
    if (dialogWaiters.size) for (const check of [...dialogWaiters]) check();
    checkArmedClose(active);
    const keepAlive = hasAliveMinimized || (sessionPaper && episodeOf(location) === session.episode &&
      location.pathname === session.path && (isMountedRxDialog ? isMountedRxDialog(sessionPaper) : isStructuralRxDialog(sessionPaper)));
    if (!active.size && !keepAlive && !armed && !reopening) resetSession();
  }

  function clearAll() {
    disarm(); resetSession(); trackedPapers.clear(); marks.clear();
    for (const bar of document.querySelectorAll(`[${BAR_ATTR}]`)) bar.remove();
  }

  function armSubmit(paper) {
    if (!compact() || !keepOpen || !isPrescriptionDialog(paper) || isEditDialog(paper)) return;
    const episode = episodeOf(location);
    if (!episode) return;
    const { index: tabIndex, label: tabLabel } = activeTabOf(paper);
    armed = {
      paper, episode, path: location.pathname, tabIndex, tabLabel, at: Date.now(),
      source: document.querySelector('main[data-hhr-ficha-view="discharge"]') ? 'discharge' : 'summary',
      itemLabel: readItemLabel(paper, tabIndex),
      existingErrors: new WeakSet(document.querySelectorAll(`${ERROR_TOAST}, .MuiSnackbar-root [role="alert"]`)),
    };
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const sig = capture => (controller ? { capture, signal: controller.signal } : capture);

  const findVisibleSelectListbox = () => [...document.querySelectorAll(SELECT_LISTBOX_SEL)].find(isMenuVisible) || null;

  function findRxSelectCombo(target) {
    const paper = target?.closest?.(select.dialogPaper);
    if (!paper || !isPrescriptionDialog(paper)) return null;
    const direct = target.closest('.MuiSelect-select, [role="combobox"]:not(input):not(textarea)');
    const base = !direct && target.closest('.MuiInputBase-root');
    const combo = direct || base?.querySelector(':scope > .MuiSelect-select, :scope > [role="combobox"]:not(input):not(textarea)') || null;
    if (!combo || combo.matches('input,textarea,.Mui-disabled') || combo.getAttribute('aria-disabled') === 'true') return null;
    return combo;
  }

  // Stabilize MUI 9 Select menus inside «Indicaciones - Fármacos» so a single click (press + release)
  // never closes the menu when mouseup/click lands on the newly mounted backdrop or selected option (DEC-176).
  window.addEventListener('mousedown', event => {
    if (replayingSelectUp || !compact() || event.button !== 0) return;
    if (!trackedPapers.size && !pendingSelect && !event.target?.closest?.(select.dialogPaper)) return;
    const combo = findRxSelectCombo(event.target);
    if (!combo) { pendingSelect = null; return; }
    if (findVisibleSelectListbox()) { pendingSelect = null; return; }
    pendingSelect = { combo, x: event.clientX, y: event.clientY, at: Date.now(), suppressClickUntil: 0 };
  }, sig(true));

  const isStationaryRelease = (event, listbox) => {
    const dt = Date.now() - pendingSelect.at;
    const moved = Math.hypot(event.clientX - pendingSelect.x, event.clientY - pendingSelect.y);
    const inListbox = Boolean(listbox.contains(event.target));
    return (!inListbox && moved <= 8 && dt <= 900) || (inListbox && moved <= 6 && dt <= 450);
  };

  window.addEventListener('pointerup', event => {
    if (replayingSelectUp || !pendingSelect || !compact()) return;
    const listbox = findVisibleSelectListbox();
    if (listbox && isStationaryRelease(event, listbox) && !pendingSelect.combo.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, sig(true));

  window.addEventListener('mouseup', event => {
    if (replayingSelectUp || !pendingSelect || !compact()) return;
    const listbox = findVisibleSelectListbox();
    if (!listbox || !isStationaryRelease(event, listbox)) { pendingSelect = null; return; }
    pendingSelect.suppressClickUntil = Date.now() + 180;
    if (!pendingSelect.combo.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      replayingSelectUp = true;
      try {
        pendingSelect.combo.dispatchEvent(new MouseEvent('mouseup', {
          bubbles: true, cancelable: true, composed: true, button: 0,
          clientX: event.clientX, clientY: event.clientY,
        }));
      } finally { replayingSelectUp = false; }
    }
  }, sig(true));

  window.addEventListener('click', event => {
    if (!pendingSelect || !compact()) return;
    const within = Date.now() <= pendingSelect.suppressClickUntil;
    const moved = Math.hypot(event.clientX - pendingSelect.x, event.clientY - pendingSelect.y);
    pendingSelect = null;
    if (within && moved <= 8 && findVisibleSelectListbox()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, sig(true));

  function toggleAnthropometry(paper) {
    if (expandedAnthro.has(paper)) expandedAnthro.delete(paper);
    else expandedAnthro.add(paper);
    globalThis.HhrFichaDialogs?.scan?.();
  }

  document.addEventListener('click', event => {
    if (!compact()) return;
    const target = event.target;
    const paper = target?.closest?.(select.dialogPaper);
    if (paper && isPrescriptionDialog(paper)) {
      const anthro = target?.closest?.(ANTHRO_SEL);
      if (anthro && !anthro.hasAttribute('data-hhr-rx-anthro-editing')) {
        const hitAction = target?.closest?.('[data-hhr-dialog-part="anthro-action"], [data-hhr-discharge-part="anthro-action"], button');
        const hitImc = target?.closest?.('[data-hhr-dialog-part="anthro-imc"], [data-hhr-discharge-part="anthro-imc"]');
        if (!hitAction && (hitImc || anthro.hasAttribute('data-hhr-rx-anthro-collapsed'))) {
          toggleAnthropometry(paper);
          return;
        }
      }
      if (target?.closest?.('button[role="tab"]')) {
        for (const f of paper.querySelectorAll('.MuiDialogContent-root form')) attemptedForms.delete(f);
        globalThis.HhrFichaDialogs?.scan?.(); return;
      }
    }
    if (!event.isTrusted) return;
    const btn = target?.closest?.('button');
    if (btn && !btn.disabled && btn.closest('main[data-hhr-ficha-view="discharge"]')) {
      if (/^generar receta de alta$/.test(plain(btn.textContent))) lastTrigger = btn;
    }
    if (!paper) {
      const dialogRoot = target?.matches?.('.MuiBackdrop-root, .MuiDialog-container') &&
        !target.closest('.MuiPopover-root, .MuiMenu-root') ? target.closest('.MuiDialog-root') : null;
      const openRx = dialogRoot && findOpenRxDialog();
      if (openRx && dialogRoot.contains(openRx)) {
        disarm();
        resetSession();
      }
      return;
    }
    if (!isPrescriptionDialog(paper) || !btn) return;
    if (btn.closest(`[${BAR_ATTR}]`)) return;
    const btnText = plain(btn.textContent);
    const btnLabel = plain(btn.getAttribute('aria-label') || btn.title || btnText);
    if (btnLabel === 'minimize-form' || btnLabel === 'minimizar') {
      armed = null; return;
    }
    if (CLOSE_RE.test(btnLabel)) {
      disarm(); resetSession(); return;
    }
    if (btn && (AGREGAR_RE.test(btnText) || EDIT_SAVE_RE.test(btnText))) {
      const form = btn.closest('form') || [...paper.querySelectorAll('.MuiDialogContent-root form')].find(f => !f.closest(ANTHRO_SEL));
      if (form && !attemptedForms.has(form)) { attemptedForms.add(form); globalThis.HhrFichaDialogs?.scan?.(); }
    }
    if (!btn.disabled && btn.getAttribute('aria-disabled') !== 'true' && AGREGAR_RE.test(btnText)) armSubmit(paper);
  }, sig(true));

  document.addEventListener('input', event => {
    if (!trackedPapers.size || !compact()) return;
    const ctrl = event.target?.closest?.('[data-hhr-rx-dialog] .MuiFormControl-root');
    if (!ctrl) return;
    const paper = ctrl.closest('[data-hhr-rx-dialog]');
    const form = ctrl.closest('form');
    if (!paper || !form || ctrl.closest(ANTHRO_SEL)) return;
    const attr = 'data-hhr-rx-empty-pristine';
    const nextPristine = !attemptedForms.has(form) && isEmptyControl(ctrl);
    if (ctrl.hasAttribute(attr) !== nextPristine) {
      marks.update(ctrl, attr, nextPristine ? '1' : null);
      renderBarHint(paper.querySelector(`:scope > [${BAR_ATTR}]`), paper);
    }
  }, sig(true));

  document.addEventListener('submit', event => {
    if (!compact()) return;
    const paper = event.target?.closest?.(select.dialogPaper);
    if (!paper || !isPrescriptionDialog(paper)) return;
    if (!attemptedForms.has(event.target)) { attemptedForms.add(event.target); globalThis.HhrFichaDialogs?.scan?.(); }
    const submitBtn = [...event.target.querySelectorAll('button')].find(b => !b.disabled && AGREGAR_RE.test(plain(b.textContent)));
    if (submitBtn) armSubmit(paper);
  }, sig(true));

  document.addEventListener('keydown', event => {
    if (!compact()) return;
    pendingSelect = null;
    if (event.key === 'Enter' || event.key === ' ') {
      const imc = event.target?.closest?.('[data-hhr-dialog-part="anthro-imc"], [data-hhr-discharge-part="anthro-imc"]');
      const paper = imc?.closest?.(select.dialogPaper);
      if (paper && isPrescriptionDialog(paper)) {
        event.preventDefault();
        toggleAnthropometry(paper);
        return;
      }
    }
    if (event.key !== 'Escape') return;
    if (!findOpenRxDialog()) return;
    if (document.querySelector('.MuiAutocomplete-popper, [role="listbox"]')) return;
    disarm();
    resetSession();
  }, sig(true));

  const onRoute = () => { disarm(); resetSession(); };
  for (const type of ['popstate', 'hashchange', 'hhr:fichamedico-locationchange']) window.addEventListener(type, onRoute, sig(false));
  const dispose = () => { controller?.abort(); clearAll(); return { keepOpen }; };

  globalThis.HhrFichaPrescriptionDialog = Object.freeze({
    syncAll, clearAll, isPrescriptionDialog, dispose,
    get keepOpen() { return keepOpen; },
    setKeepOpen(value) { keepOpen = Boolean(value); saveKeepPref(keepOpen); },
  });
})();
