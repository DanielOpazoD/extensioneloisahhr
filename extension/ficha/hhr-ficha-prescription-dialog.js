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
  const BAR_ATTR = 'data-hhr-rx-bar';
  const VEIL_ID = 'hhr-rx-reopen-veil';
  const PREF_KEY = 'hhr-rx-keep-open-v1';
  const FOREIGN = '[data-hhr-templates-ui],#hhr-prescription-print-modal,.hhr-checklist-dialog,.MuiModal-hidden,[hidden],[aria-hidden="true"]';
  const ERROR_TOAST = '.MuiAlert-standardError,.MuiAlert-filledError,.MuiAlert-outlinedError';
  const ERROR_TEXT = /(?:error|fall[oó]|no se pudo|inv[aá]lid|obligatori|requerid|complet|rechaz)/i;
  const TITLE_RE = /^indicaciones\s*[-–—]\s*f[aá]rmacos$/;
  const AGREGAR_RE = /^agregar$/;
  const CLOSE_RE = /^(?:cerrar|minimizar|cancelar|volver|salir)$/;
  const { select, words, episodeOf } = globalThis.HhrEloisaMap;
  const marks = globalThis.HhrFichaMarks.owner('prescription-dialog');
  const plain = value => globalThis.HhrSharedUtils?.plain
    ? globalThis.HhrSharedUtils.plain(value)
    : String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f*]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const visible = el => Boolean(el && el.isConnected && !el.closest(FOREIGN) && (!el.getClientRects || el.getClientRects().length));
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
  const trackedPapers = new Set();

  function isPrescriptionDialog(paper) {
    if (!paper || !paper.isConnected || paper.closest(FOREIGN)) return false;
    if (paper.hasAttribute('data-hhr-patient-details') || paper.hasAttribute('data-hhr-signature') ||
        paper.hasAttribute('data-hhr-plan-dialog') || paper.hasAttribute('data-hhr-vital-history')) return false;
    const tabs = [...paper.querySelectorAll('.MuiTabs-root [role="tab"]')].map(el => plain(el.textContent));
    const tabKey = tabs.join('|');
    if (tabKey === 'medicamento|dilucion|indicaciones libres' || tabKey.startsWith('medicamento|dilucion')) return true;
    const title = plain(paper.querySelector(select.dialogTitle)?.textContent);
    return TITLE_RE.test(title) && Boolean(paper.querySelector('form, [role="tablist"], [role="combobox"]'));
  }

  function findOpenRxDialog(exclude = null) {
    for (const paper of document.querySelectorAll(select.dialogPaper)) {
      if (paper !== exclude && isPrescriptionDialog(paper)) return paper;
    }
    return null;
  }

  function findCloseButton(paper) {
    const header = paper.querySelector(':scope > .MuiStack-root:first-child, [data-hhr-dialog-part="header"], [data-hhr-discharge-part="header"]');
    const candidates = [
      ...(header ? header.querySelectorAll('button') : []),
      ...paper.querySelectorAll(':scope > button.MuiIconButton-root'),
    ];
    for (const btn of candidates) {
      if (btn.disabled) continue;
      const name = plain(btn.getAttribute('aria-label') || btn.title || btn.textContent);
      if (name === 'cerrar' || name === 'close' || name === 'x' || /^[\u00d7\u2715]$/.test(name)) return btn;
    }
    return null;
  }

  function activeTabOf(paper) {
    const tabs = [...paper.querySelectorAll('.MuiTabs-root [role="tab"]')];
    const index = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true' || tab.classList.contains('Mui-selected'));
    const safeIndex = index >= 0 ? index : 0;
    return { index: safeIndex, label: plain(tabs[safeIndex]?.textContent) };
  }

  function readItemLabel(paper, tabIndex) {
    const forms = [...paper.querySelectorAll('.MuiDialogContent-root form')]
      .filter(f => !f.closest('[data-hhr-dialog-part="anthropometry"],[data-hhr-discharge-part="anthropometry"]'));
    const form = forms[0] || paper.querySelector('.MuiDialogContent-root');
    if (!form) return '';
    const controls = [...form.querySelectorAll('.MuiFormControl-root')];
    const valueOf = ctrl => {
      const sel = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not(.MuiSelect-nativeInput),' +
        'textarea:not([aria-hidden="true"])';
      const input = ctrl.querySelector(sel);
      if (input && input.value.trim()) return input.value.trim();
      const combo = ctrl.querySelector('[role="combobox"]');
      const comboText = words(combo).replace(/\u200b/g, '').trim();
      return comboText;
    };
    const clip = text => {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      return clean.length > 44 ? clean.slice(0, 41).trimEnd() + '…' : clean;
    };
    if (tabIndex === 0) {
      const medCtrl = controls.find(c => /^medicamento\b/.test(plain(c.querySelector('label,.MuiInputLabel-root')?.textContent)));
      if (medCtrl) {
        const v = valueOf(medCtrl);
        if (v) return clip(v);
      }
    }
    for (const ctrl of controls) {
      const lbl = plain(ctrl.querySelector('label,.MuiInputLabel-root')?.textContent);
      if (/^tipo de prescripcion\b/.test(lbl)) continue;
      const v = valueOf(ctrl);
      if (v) return clip(v);
    }
    return '';
  }

  function focusPrimaryField(paper) {
    const forms = [...paper.querySelectorAll('.MuiDialogContent-root form')]
      .filter(f => !f.closest('[data-hhr-dialog-part="anthropometry"],[data-hhr-discharge-part="anthropometry"]'));
    const form = forms[0] || paper.querySelector('.MuiDialogContent-root');
    if (!form) return false;
    const medCtrl = [...form.querySelectorAll('.MuiFormControl-root')]
      .find(c => /^medicamento\b/.test(plain(c.querySelector('label,.MuiInputLabel-root')?.textContent)));
    const medSel = 'input:not([type="hidden"]):not(:disabled):not(.MuiSelect-nativeInput), [role="combobox"]';
    const anySel = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not(:disabled):not(.MuiSelect-nativeInput),' +
      'textarea:not([aria-hidden="true"]):not(:disabled)';
    const candidate = (medCtrl && medCtrl.querySelector(medSel)) || form.querySelector(anySel);
    if (!candidate) return false;
    candidate.focus({ preventScroll: true });
    return true;
  }

  function removeVeil() {
    clearTimeout(veilTimer);
    veilTimer = 0;
    document.getElementById(VEIL_ID)?.remove();
  }

  function showVeil() {
    if (!compact() || !document.body) return;
    if (document.getElementById(VEIL_ID)) return;
    const veil = document.createElement('div');
    veil.id = VEIL_ID;
    veil.className = 'hhr-rx-reopen-veil';
    veil.setAttribute('aria-hidden', 'true');
    const pill = document.createElement('span');
    pill.className = 'hhr-rx-reopen-pill';
    pill.textContent = 'Preparando siguiente indicación…';
    veil.append(pill);
    document.body.append(veil);
    clearTimeout(veilTimer);
    veilTimer = setTimeout(removeVeil, 2400);
  }

  function resetSession() {
    session.episode = '';
    session.path = '';
    session.count = 0;
    session.lastLabel = '';
  }

  function disarm() {
    armed = null;
    reopenSeq += 1;
    reopening = false;
    removeVeil();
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
      if (alert.matches(ERROR_TOAST) || ERROR_TEXT.test(words(alert))) return true;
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
        stop();
        clearTimeout(timer);
        resolve(value);
      };
      const check = () => {
        if (seq !== reopenSeq || !compact()) { finish(null); return; }
        const found = findOpenRxDialog(exclude);
        if (found) finish(found);
      };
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
    if (doneBtn) {
      const closeBtn = findCloseButton(paper);
      doneBtn.hidden = !sameSession || !closeBtn;
    }
  }

  function ensureBar(paper) {
    let bar = paper.querySelector(`:scope > [${BAR_ATTR}]`);
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'hhr-rx-bar';
      bar.setAttribute(BAR_ATTR, '1');
      const label = document.createElement('label');
      label.className = 'hhr-rx-keep';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'hhr-rx-keep-input';
      checkbox.checked = keepOpen;
      checkbox.addEventListener('change', () => {
        keepOpen = checkbox.checked;
        saveKeepPref(keepOpen);
        if (!keepOpen) armed = null;
        renderBarState(bar, paper);
      });
      const text = document.createElement('span');
      text.textContent = 'Seguir agregando';
      label.append(checkbox, text);
      const status = document.createElement('span');
      status.className = 'hhr-rx-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'hhr-rx-done';
      doneBtn.textContent = 'Listo';
      doneBtn.addEventListener('click', () => {
        disarm();
        resetSession();
        findCloseButton(paper)?.click();
      });
      bar.append(label, status, doneBtn);
      paper.append(bar);
    }
    renderBarState(bar, paper);
  }

  async function reopenAfterSubmit(state) {
    if (reopening) return;
    reopening = true;
    const seq = ++reopenSeq;
    try {
      await waitMs(60);
      if (seq !== reopenSeq || !compact() || !keepOpen) return;
      if (episodeOf(location) !== state.episode || location.pathname !== state.path) return;
      if (hasNewErrorAlert(state.existingErrors)) return;
      if (findOpenRxDialog(state.paper)) return;

      showVeil();
      let fresh = null;
      if (state.source === 'discharge') {
        const trigger = findDischargePrescriptionTrigger();
        if (trigger) {
          trigger.click();
          fresh = await waitForDialog(state.paper, 1800, seq);
        }
      } else {
        let action = findSummaryPrescriptionAction();
        if (action) {
          action.click();
          fresh = await waitForDialog(state.paper, 450, seq);
        }
        if (!fresh && seq === reopenSeq) {
          const fabSel = '#summarybuttonform button.MuiSpeedDial-fab, button.MuiSpeedDial-fab[aria-label="summary button form"],' +
            'button.MuiSpeedDial-fab[aria-label="Acciones del resumen"], .MuiSpeedDial-fab';
          const fab = document.querySelector(fabSel);
          if (fab && !fab.disabled) {
            fab.click();
            await waitMs(120);
            action = findSummaryPrescriptionAction();
            if (action && seq === reopenSeq) {
              action.click();
              fresh = await waitForDialog(state.paper, 1800, seq);
            }
          }
        }
      }
      if (!fresh || seq !== reopenSeq || !compact() || episodeOf(location) !== state.episode) return;
      const sameSession = session.episode === state.episode && session.path === state.path;
      session.episode = state.episode;
      session.path = state.path;
      session.count = (sameSession ? session.count : 0) + 1;
      session.lastLabel = state.itemLabel;
      removeVeil();
      globalThis.HhrFichaDialogs?.scan?.();
      if (state.tabIndex > 0) {
        const tabs = [...fresh.querySelectorAll('.MuiTabs-root [role="tab"]')];
        const targetTab = tabs.find(t => plain(t.textContent) === state.tabLabel) || tabs[state.tabIndex];
        if (targetTab && targetTab.getAttribute('aria-selected') !== 'true') {
          targetTab.click();
          await waitFrame();
        }
      }
      await waitFrame();
      if (fresh.isConnected && seq === reopenSeq) {
        const bar = fresh.querySelector(`:scope > [${BAR_ATTR}]`);
        if (bar) renderBarState(bar, fresh);
        focusPrimaryField(fresh);
      }
    } finally {
      if (seq === reopenSeq) {
        reopening = false;
        removeVeil();
      }
    }
  }

  function markDialogStructure(paper) {
    const onDischarge = Boolean(document.querySelector('main[data-hhr-ficha-view="discharge"]'));
    marks.set(paper, 'data-hhr-rx-dialog', onDischarge ? 'discharge' : 'summary');
    const content = paper.querySelector(':scope > .MuiDialogContent-root, :scope > form > .MuiDialogContent-root');
    if (!content) return;
    const anthro = content.querySelector('[data-hhr-dialog-part="anthropometry"], [data-hhr-discharge-part="anthropometry"]');
    if (anthro) {
      const inputs = [...anthro.querySelectorAll('input:not([type="hidden"])')];
      if (inputs.some(el => !el.disabled && !el.readOnly)) marks.set(anthro, 'data-hhr-rx-anthro-editing', '1');
      for (const ctrl of anthro.querySelectorAll('.MuiFormControl-root')) marks.set(ctrl, 'data-hhr-rx-anthro-field', '1');
    }
    const forms = [...content.querySelectorAll('form')].filter(f => !anthro || !anthro.contains(f));
    for (const form of forms) {
      marks.set(form, 'data-hhr-rx-form', '1');
      for (const container of form.querySelectorAll('.MuiStack-root, .MuiGrid-container')) {
        const kids = [...container.children];
        if (kids.length < 2 || kids.length > 4) continue;
        const fieldChild = kids.find(child => child.matches('.MuiFormControl-root') || child.querySelector('.MuiFormControl-root'));
        const switchChild = kids.find(child => child !== fieldChild &&
          (child.matches('.MuiFormControlLabel-root') || child.querySelector('.MuiFormControlLabel-root')) &&
          !child.querySelector('.MuiFormControl-root'));
        if (fieldChild && switchChild) {
          marks.set(container, 'data-hhr-rx-row', 'field-switch');
          marks.set(fieldChild, 'data-hhr-rx-row-field', '1');
          marks.set(switchChild, 'data-hhr-rx-row-switch', '1');
        }
      }
      for (const child of form.children) {
        if (child.matches('.MuiFormControlLabel-root') ||
            (child.querySelector('.MuiFormControlLabel-root') && !child.querySelector('.MuiFormControl-root, button.MuiButton-root'))) {
          marks.set(child, 'data-hhr-rx-standalone-switch', '1');
        }
      }
    }
  }

  function checkArmedClose(activePapers) {
    if (!armed) return;
    if (Date.now() - armed.at > 10_000 || !compact() ||
        episodeOf(location) !== armed.episode || location.pathname !== armed.path) {
      armed = null;
      return;
    }
    if (activePapers.has(armed.paper) && armed.paper.isConnected && !armed.paper.closest(FOREIGN)) return;
    const state = armed;
    armed = null;
    void reopenAfterSubmit(state);
  }

  function syncAll(papers) {
    marks.begin();
    const active = new Set();
    if (compact()) {
      for (const paper of papers || []) {
        if (!isPrescriptionDialog(paper)) continue;
        active.add(paper);
        trackedPapers.add(paper);
        markDialogStructure(paper);
        ensureBar(paper);
      }
    }
    for (const bar of document.querySelectorAll(`[${BAR_ATTR}]`)) {
      if (!active.has(bar.parentElement)) bar.remove();
    }
    for (const paper of [...trackedPapers]) {
      if (!active.has(paper)) trackedPapers.delete(paper);
    }
    marks.end();
    checkArmedClose(active);
    if (!active.size && !armed && !reopening) resetSession();
  }

  function clearAll() {
    disarm();
    resetSession();
    trackedPapers.clear();
    marks.clear();
    for (const bar of document.querySelectorAll(`[${BAR_ATTR}]`)) bar.remove();
  }

  function armSubmit(paper) {
    if (!compact() || !keepOpen || !isPrescriptionDialog(paper)) return;
    const episode = episodeOf(location);
    if (!episode) return;
    const { index: tabIndex, label: tabLabel } = activeTabOf(paper);
    armed = {
      paper,
      episode,
      path: location.pathname,
      source: document.querySelector('main[data-hhr-ficha-view="discharge"]') ? 'discharge' : 'summary',
      tabIndex,
      tabLabel,
      itemLabel: readItemLabel(paper, tabIndex),
      at: Date.now(),
      existingErrors: new WeakSet(document.querySelectorAll(`${ERROR_TOAST}, .MuiSnackbar-root [role="alert"]`)),
    };
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const sig = capture => (controller ? { capture, signal: controller.signal } : capture);

  document.addEventListener('click', event => {
    if (!event.isTrusted || !compact()) return;
    const target = event.target;
    const btn = target?.closest?.('button');
    if (btn && !btn.disabled && btn.closest('main[data-hhr-ficha-view="discharge"]')) {
      if (/^generar receta de alta$/.test(plain(btn.textContent))) lastTrigger = btn;
    }
    const paper = target?.closest?.(select.dialogPaper);
    if (!paper) {
      if (target?.matches?.('.MuiBackdrop-root, .MuiDialog-container') && findOpenRxDialog()) {
        disarm();
        resetSession();
      }
      return;
    }
    if (!isPrescriptionDialog(paper) || !btn) return;
    if (btn.closest(`[${BAR_ATTR}]`)) return;
    const btnText = plain(btn.textContent);
    const btnLabel = plain(btn.getAttribute('aria-label') || btn.title || btnText);
    if (CLOSE_RE.test(btnLabel) || btnLabel === 'close' || btnLabel === 'x' || /^[\u00d7\u2715]$/.test(btnLabel)) {
      disarm();
      resetSession();
      return;
    }
    if (!btn.disabled && btn.getAttribute('aria-disabled') !== 'true' && AGREGAR_RE.test(btnText)) {
      armSubmit(paper);
    }
  }, sig(true));

  document.addEventListener('submit', event => {
    if (!compact()) return;
    const paper = event.target?.closest?.(select.dialogPaper);
    if (!paper || !isPrescriptionDialog(paper)) return;
    const submitBtn = [...event.target.querySelectorAll('button')]
      .find(b => !b.disabled && AGREGAR_RE.test(plain(b.textContent)));
    if (submitBtn) armSubmit(paper);
  }, sig(true));

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !compact()) return;
    if (!findOpenRxDialog()) return;
    if (document.querySelector('.MuiAutocomplete-popper, [role="listbox"]')) return;
    disarm();
    resetSession();
  }, sig(true));

  const onRoute = () => { disarm(); resetSession(); };
  for (const type of ['popstate', 'hashchange', 'hhr:fichamedico-locationchange']) {
    window.addEventListener(type, onRoute, sig(false));
  }

  function dispose() {
    controller?.abort();
    clearAll();
    return { keepOpen };
  }

  globalThis.HhrFichaPrescriptionDialog = Object.freeze({
    syncAll, clearAll, isPrescriptionDialog, dispose,
    get keepOpen() { return keepOpen; },
    setKeepOpen(value) { keepOpen = Boolean(value); saveKeepPref(keepOpen); },
  });
})();
