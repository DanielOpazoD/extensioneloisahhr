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
  const SUCCESS_TOAST = '.MuiAlert-standardSuccess,.MuiAlert-filledSuccess,.MuiAlert-outlinedSuccess';
  const ERROR_TEXT = /(?:error|fall[oó]|no se pudo|inv[aá]lid|obligatori|requerid|incomplet|rechaz|campos?\s+pendientes?)/i;
  const TITLE_RE = /^indicaciones\s*[-–—]\s*f[aá]rmacos$/;
  const MODIFY_TITLE_RE = /^(?:modificar|editar)\s+(?:indicaci[oó]n(?:es)?|medicamento|f[aá]rmaco|diluci[oó]n)\b/;
  const RX_FIELD_RE = /^(?:tipo de prescripcion|medicamento|dosis|indicaciones especificas)\b/;
  const AGREGAR_RE = /^agregar$/;
  const EDIT_SAVE_RE = /^(?:modificar|guardar|actualizar)$/;
  const CLOSE_RE = /^(?:cerrar|minimizar|cancelar|volver|salir)$/;
  const BARE_COUNT_RE = /^\d+\s*\/\s*\d+$/;
  const PAIR_NUM_RE = /^(?:dosis|cada|por|cantidad|volumen)\b/;
  const PAIR_UNIT_RE = /^(?:unidad|frecuencia|tiempo|via)\b/;
  const WRAPPER_SEL = '.MuiStack-root, .MuiGrid-container, .MuiBox-root';
  const FIELD_NODE_SEL = '.MuiFormControl-root, .MuiAutocomplete-root, .MuiFormControlLabel-root, [data-hhr-form-footer]';
  const FORM_FIELD_SEL = 'input:not([type="hidden"]), textarea, select, [role="combobox"], [contenteditable="true"]';
  const FAB_SEL = '#summarybuttonform button.MuiSpeedDial-fab, button.MuiSpeedDial-fab[aria-label="summary button form"],' +
    'button.MuiSpeedDial-fab[aria-label="Acciones del resumen"], .MuiSpeedDial-fab';
  const ARMED_MAX_MS = 15_000;
  const SELECT_LISTBOX_SEL = '.MuiPopover-root [role="listbox"], .MuiMenu-paper [role="listbox"],' +
    ' .MuiPopover-root [role="menu"], .MuiMenu-paper [role="menu"]';
  const { select, words, episodeOf } = globalThis.HhrEloisaMap;
  const ANTHRO_SEL = '[data-hhr-dialog-part="anthropometry"], [data-hhr-discharge-part="anthropometry"]';
  const INPUT_SEL = 'input:not([type="hidden"]):not(.MuiSelect-nativeInput)';
  const VALUE_FIELD_SEL = `${INPUT_SEL}:not([type="checkbox"]):not([type="radio"]), ${select.dialogText}`;
  const marks = globalThis.HhrFichaMarks.owner('prescription-dialog');
  const plain = globalThis.HhrSharedUtils.plain;
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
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
  const dialogWaiters = new Set();

  function isPrescriptionDialog(paper) {
    if (!paper || !paper.isConnected || paper.closest(FOREIGN)) return false;
    if (paper.hasAttribute('data-hhr-patient-details') || paper.hasAttribute('data-hhr-signature') ||
        paper.hasAttribute('data-hhr-plan-dialog') || paper.hasAttribute('data-hhr-vital-history')) return false;
    const tabs = [...paper.querySelectorAll('.MuiTabs-root [role="tab"]')].map(el => plain(el.textContent));
    const tabKey = tabs.join('|');
    if (tabKey === 'medicamento|dilucion|indicaciones libres' || tabKey.startsWith('medicamento|dilucion')) return true;
    const title = plain(paper.querySelector(select.dialogTitle)?.textContent);
    if (TITLE_RE.test(title) && Boolean(paper.querySelector('form, [role="tablist"], [role="combobox"]'))) return true;
    if (!MODIFY_TITLE_RE.test(title) || !paper.querySelector('form')) return false;
    return [...paper.querySelectorAll('.MuiDialogContent-root form label, .MuiDialogContent-root form .MuiInputLabel-root')]
      .some(el => RX_FIELD_RE.test(plain(el.textContent)));
  }

  function isEditDialog(paper) {
    const form = [...paper.querySelectorAll('.MuiDialogContent-root form')].find(f => !f.closest(ANTHRO_SEL));
    const scope = form || paper.querySelector('.MuiDialogContent-root');
    if (!scope) return false;
    const labels = [...scope.querySelectorAll('button')]
      .filter(b => !b.closest(`[${BAR_ATTR}]`))
      .map(b => plain(b.textContent));
    if (labels.some(t => AGREGAR_RE.test(t))) return false;
    if (labels.some(t => EDIT_SAVE_RE.test(t))) return true;
    return MODIFY_TITLE_RE.test(plain(paper.querySelector(select.dialogTitle)?.textContent));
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

  const firstLabelOf = el => plain(el?.querySelector?.('label, .MuiInputLabel-root')?.textContent);
  const isMedication = el => /^medicamento\b/.test(firstLabelOf(el));
  const isPrescriptionType = el => /^tipo de prescripcion\b/.test(firstLabelOf(el));

  function itemFields(paper, preferMedication = true) {
    const form = [...paper.querySelectorAll('.MuiDialogContent-root form')].find(f => !f.closest(ANTHRO_SEL))
      || paper.querySelector('.MuiDialogContent-root');
    const controls = form ? [...form.querySelectorAll('.MuiFormControl-root')] : [];
    return { form, controls, medication: preferMedication ? controls.find(isMedication) : null };
  }

  const itemValue = ctrl => ctrl.querySelector(VALUE_FIELD_SEL)?.value.trim() ||
    words(ctrl.querySelector('[role="combobox"]')).replace(/\u200b/g, '').trim();

  function readItemLabel(paper, tabIndex) {
    const { controls, medication } = itemFields(paper, tabIndex === 0);
    let value = medication ? itemValue(medication) : '';
    for (const ctrl of controls) {
      if (value) break;
      if (ctrl !== medication && !isPrescriptionType(ctrl)) value = itemValue(ctrl);
    }
    const clean = value.replace(/\s+/g, ' ').trim();
    return clean.length > 44 ? clean.slice(0, 41).trimEnd() + '…' : clean;
  }

  function focusPrimaryField(paper) {
    const { form, medication } = itemFields(paper);
    const candidate = medication?.querySelector(`${INPUT_SEL}:not(:disabled), [role="combobox"]`) ||
      form?.querySelector(`:is(${VALUE_FIELD_SEL}):not(:disabled)`);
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
    if (!compact() || !document.body || document.getElementById(VEIL_ID)) return;
    const veil = Object.assign(document.createElement('div'), { id: VEIL_ID, className: 'hhr-rx-reopen-veil' });
    veil.setAttribute('aria-hidden', 'true');
    veil.append(Object.assign(document.createElement('span'), { className: 'hhr-rx-reopen-pill', textContent: 'Preparando siguiente indicación…' }));
    document.body.append(veil);
    clearTimeout(veilTimer);
    veilTimer = setTimeout(removeVeil, 2400);
  }

  function resetSession() { Object.assign(session, { episode: '', path: '', count: 0, lastLabel: '' }); }

  function disarm() {
    armed = pendingSelect = null;
    reopenSeq += 1;
    reopening = false;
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
      const doneBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'hhr-rx-done', textContent: 'Listo' });
      doneBtn.addEventListener('click', () => { disarm(); resetSession(); findCloseButton(paper)?.click(); });
      bar.append(label, status, doneBtn);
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
      if (fab.getAttribute('aria-expanded') !== 'true') { fab.click(); await waitMs(120); }
      if (seq !== reopenSeq) return null;
      if ((opened = findOpenRxDialog(state.paper))) return opened;
      if ((action = findSummaryPrescriptionAction())) {
        action.click();
        if ((opened = await waitForDialog(state.paper, 1600, seq))) return opened;
      }
      if (fab.isConnected && fab.getAttribute('aria-expanded') === 'true') fab.click();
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
        focusPrimaryField(fresh);
      }
    } finally {
      if (seq === reopenSeq) { reopening = false; removeVeil(); }
    }
  }

  const countControls = el => (el?.matches?.('.MuiFormControl-root') ? 1 : 0) + (el?.querySelectorAll?.('.MuiFormControl-root').length || 0);

  const isStandaloneSwitch = el => {
    if (!el || el.matches('[data-hhr-form-footer]')) return false;
    if (el.matches('.MuiFormControlLabel-root')) return true;
    const labels = el.querySelectorAll('.MuiFormControlLabel-root');
    return labels.length === 1 && countControls(el) === 0 && !el.querySelector('button.MuiButton-root, [data-hhr-form-footer]');
  };

  function markAnthropometry(paper, anthro) {
    const inputs = [...anthro.querySelectorAll('input:not([type="hidden"])')];
    const editing = inputs.some(el => !el.disabled && !el.readOnly);
    const open = editing || expandedAnthro.has(paper);
    for (const ctrl of anthro.querySelectorAll('.MuiFormControl-root')) marks.set(ctrl, 'data-hhr-rx-anthro-field', '1');
    if (editing) marks.set(anthro, 'data-hhr-rx-anthro-editing', '1');
    else if (!open) marks.set(anthro, 'data-hhr-rx-anthro-collapsed', '1');
    const imc = anthro.querySelector('[data-hhr-dialog-part="anthro-imc"], [data-hhr-discharge-part="anthro-imc"]');
    if (!imc) return;
    if (!editing) {
      marks.set(imc, 'role', 'button');
      marks.set(imc, 'tabindex', '0');
      marks.set(imc, 'aria-expanded', open ? 'true' : 'false');
      marks.set(imc, 'title', open ? 'Ocultar peso y talla' : 'Mostrar peso y talla');
    }
    if (!open) {
      const readAnthro = re => {
        const ctrl = [...anthro.querySelectorAll('.MuiFormControl-root')].find(c => re.test(firstLabelOf(c)));
        const raw = String(ctrl?.querySelector('input:not([type="hidden"])')?.value || '').trim();
        return !raw || /^[-–—]$/.test(raw) ? '-' : raw;
      };
      const weight = readAnthro(/^peso\b/);
      const height = readAnthro(/^talla\b/);
      const wText = weight === '-' ? '-' : `${weight} kg`;
      const hText = height === '-' ? '-' : `${height} cm`;
      marks.set(imc, 'data-hhr-rx-anthro-summary', `Peso ${wText} · Talla ${hText} · `);
    }
  }

  function resolveGridHost(form) {
    const shells = [];
    let host = form;
    for (let depth = 0; depth < 3; depth += 1) {
      const nonFooter = [...host.children].filter(el => !el.matches('[data-hhr-form-footer]') && !el.querySelector('[data-hhr-form-footer]'));
      if (nonFooter.length !== 1) break;
      const candidate = nonFooter[0];
      if (!candidate.matches(WRAPPER_SEL) || candidate.matches(FIELD_NODE_SEL)) break;
      const childCount = candidate.children.length;
      const typeAndDrug = childCount === 2 && isPrescriptionType(candidate.children[0]) && isMedication(candidate.children[1]);
      const wrapsAnother = childCount === 1 && candidate.firstElementChild.matches(WRAPPER_SEL) &&
        !candidate.firstElementChild.matches(FIELD_NODE_SEL);
      if (childCount < 3 && !typeAndDrug && !wrapsAnother) break;
      shells.push(host);
      host = candidate;
    }
    return { gridHost: host, shells };
  }

  function markFormStructure(form) {
    const { gridHost, shells } = resolveGridHost(form);
    for (const shell of shells) marks.set(shell, 'data-hhr-rx-form-shell', '1');
    marks.set(gridHost, 'data-hhr-rx-form', '1');

    for (const container of form.querySelectorAll('.MuiStack-root, .MuiGrid-container, .MuiBox-root, .MuiFormGroup-root')) {
      if (container === gridHost || shells.includes(container) ||
          container.matches('[data-hhr-form-footer]') || container.closest('[data-hhr-form-footer]')) continue;
      const kids = [...container.children];
      if (kids.length < 2) continue;
      const formControls = container.querySelectorAll('.MuiFormControl-root');
      const switchLabels = container.querySelectorAll('.MuiFormControlLabel-root');
      if (formControls.length === 0 && switchLabels.length >= 2 && !container.querySelector('button.MuiButton-root')) {
        marks.set(container, 'data-hhr-rx-switch-group', '1');
        continue;
      }
      if (kids.length <= 4 && formControls.length === 1 && switchLabels.length === 1 &&
          container.matches('.MuiStack-root, .MuiGrid-container')) {
        const fieldChild = kids.find(c => c.matches('.MuiFormControl-root') || c.querySelector('.MuiFormControl-root'));
        const switchChild = kids.find(c => c !== fieldChild &&
          (c.matches('.MuiFormControlLabel-root') || c.querySelector('.MuiFormControlLabel-root')) &&
          !c.querySelector('.MuiFormControl-root'));
        if (fieldChild && switchChild) {
          marks.set(container, 'data-hhr-rx-row', 'field-switch');
          marks.set(fieldChild, 'data-hhr-rx-row-field', '1');
          marks.set(switchChild, 'data-hhr-rx-row-switch', '1');
        }
        continue;
      }
      if (kids.length === 2 && formControls.length === 2 && switchLabels.length === 0 &&
          !container.querySelector('textarea, button.MuiButton-root')) {
        const l0 = firstLabelOf(kids[0]);
        const l1 = firstLabelOf(kids[1]);
        if (PAIR_NUM_RE.test(l0) && PAIR_UNIT_RE.test(l1)) {
          marks.set(container, 'data-hhr-rx-pair', '1');
          marks.set(kids[0], 'data-hhr-rx-pair-num', '1');
          marks.set(kids[1], 'data-hhr-rx-pair-unit', '1');
        }
        continue;
      }
      if (kids.length >= 4 && container.matches('.MuiGrid-container') && switchLabels.length === 0 &&
          !container.querySelector('textarea, button.MuiButton-root')) {
        const matched = [];
        for (let i = 0; i + 1 < kids.length; i += 1) {
          if (PAIR_NUM_RE.test(firstLabelOf(kids[i])) && PAIR_UNIT_RE.test(firstLabelOf(kids[i + 1]))) {
            matched.push([kids[i], kids[i + 1]]);
            i += 1;
          }
        }
        if (matched.length >= 2) {
          marks.set(container, 'data-hhr-rx-quad-grid', '1');
          for (const [numEl, unitEl] of matched) {
            marks.set(numEl, 'data-hhr-rx-quad-num', '1');
            marks.set(unitEl, 'data-hhr-rx-quad-unit', '1');
          }
        }
      }
    }

    const hostKids = [...gridHost.children];
    const lastKid = gridHost !== form ? hostKids.at(-1) : null;
    if (lastKid && !lastKid.matches('[data-hhr-form-footer]') && !lastKid.matches(FORM_FIELD_SEL) &&
        lastKid.querySelector('button.MuiButton-root') && !lastKid.querySelector(FORM_FIELD_SEL)) {
      marks.set(lastKid, 'data-hhr-rx-footer', '1');
    }
    const pairedSwitches = new WeakSet();
    for (let i = 0; i < hostKids.length; i += 1) {
      const child = hostKids[i];
      marks.set(child, 'data-hhr-rx-item', '1');
      if (isStandaloneSwitch(child)) marks.set(child, 'data-hhr-rx-standalone-switch', '1');
      const next = hostKids[i + 1];
      if (!next) continue;
      if (countControls(child) === 1 && countControls(next) === 1 && isPrescriptionType(child) && isMedication(next)) {
        marks.set(child, 'data-hhr-rx-slot', 'type');
        marks.set(next, 'data-hhr-rx-slot', 'drug');
        marks.set(next, 'data-hhr-rx-item', '1');
        const drugCtrl = next.matches('.MuiFormControl-root') ? next : next.querySelector('.MuiFormControl-root');
        if (drugCtrl) marks.set(drugCtrl, 'data-hhr-rx-drug-ctrl', '1');
        i += 1;
        continue;
      }
      if (marks.value(child, 'data-hhr-rx-pair') === '1' && marks.value(next, 'data-hhr-rx-pair') === '1') {
        marks.set(child, 'data-hhr-rx-slot', 'pair-left');
        marks.set(next, 'data-hhr-rx-slot', 'pair-right');
        marks.set(next, 'data-hhr-rx-item', '1');
        i += 1;
        continue;
      }
      if (marks.value(child, 'data-hhr-rx-row') === 'field-switch' && /^por\b/.test(firstLabelOf(child)) &&
          isStandaloneSwitch(next) && !(hostKids[i + 2] && isStandaloneSwitch(hostKids[i + 2]))) {
        marks.set(child, 'data-hhr-rx-slot', 'pair-left');
        marks.set(next, 'data-hhr-rx-slot', 'switch-right');
        marks.set(next, 'data-hhr-rx-item', '1');
        marks.set(next, 'data-hhr-rx-standalone-switch', '1');
        pairedSwitches.add(next);
        i += 1;
      }
    }

    for (let i = 0; i < hostKids.length;) {
      if (!isStandaloneSwitch(hostKids[i]) || pairedSwitches.has(hostKids[i])) { i += 1; continue; }
      let end = i + 1;
      while (end < hostKids.length && isStandaloneSwitch(hostKids[end]) && !pairedSwitches.has(hostKids[end])) end += 1;
      if (end - i >= 2) {
        for (let j = i; j < end; j += 1) {
          const text = words(hostKids[j].querySelector('.MuiFormControlLabel-label') || hostKids[j]);
          const col = text.length <= 6 ? 'narrow' : text.length > 16 ? 'wide' : 'med';
          marks.set(hostKids[j], 'data-hhr-rx-switch-run', col);
        }
      }
      i = end;
    }

    const submitted = attemptedForms.has(form);
    if (!submitted) {
      for (const ctrl of form.querySelectorAll('.MuiFormControl-root')) {
        const inp = ctrl.querySelector(`${INPUT_SEL}:not([type="checkbox"]):not([type="radio"]), textarea:not([aria-hidden="true"])`);
        const sel = !inp ? ctrl.querySelector('.MuiSelect-nativeInput') : null;
        const selBtn = !inp && !sel ? ctrl.querySelector('.MuiSelect-select,[role="combobox"]') : null;
        const empty = inp ? !inp.value.trim() : sel ? !sel.value.trim() : Boolean(selBtn && (!words(selBtn) || /^seleccione\b/i.test(words(selBtn))));
        if (empty) marks.set(ctrl, 'data-hhr-rx-empty-pristine', '1');
      }
    }
    for (const el of form.querySelectorAll('.MuiFormControl-root > .MuiInputLabel-root.MuiInputLabel-outlined')) marks.set(el, 'data-hhr-rx-label', '1');
    for (const el of form.querySelectorAll('.MuiInputBase-root.MuiInputBase-multiline')) marks.set(el, 'data-hhr-rx-multiline', '1');
    for (const el of form.querySelectorAll('textarea.MuiInputBase-input:not([aria-hidden="true"])')) marks.set(el, 'data-hhr-rx-textarea', '1');
    for (const helper of form.querySelectorAll('.MuiFormHelperText-root')) {
      marks.set(helper, 'data-hhr-rx-helper', '1');
      const ctrl = helper.closest('.MuiFormControl-root');
      if (!ctrl || ctrl.querySelector('.MuiInputBase-multiline, textarea')) continue;
      if (BARE_COUNT_RE.test(words(helper))) marks.set(helper, 'data-hhr-rx-quiet-count', '1');
      else for (const part of helper.children) if (BARE_COUNT_RE.test(words(part))) marks.set(part, 'data-hhr-rx-quiet-count', '1');
    }
  }

  function markDialogStructure(paper) {
    const onDischarge = Boolean(document.querySelector('main[data-hhr-ficha-view="discharge"]'));
    marks.set(paper, 'data-hhr-rx-dialog', onDischarge ? 'discharge' : 'summary');
    const content = paper.querySelector(':scope > .MuiDialogContent-root, :scope > form > .MuiDialogContent-root');
    if (!content) return;
    const anthro = content.querySelector(ANTHRO_SEL);
    if (anthro) markAnthropometry(paper, anthro);
    for (const form of [...content.querySelectorAll('form')].filter(f => !anthro || !anthro.contains(f))) markFormStructure(form);
  }

  function checkArmedClose(activePapers) {
    if (!armed) return;
    if (Date.now() - armed.at > ARMED_MAX_MS || !compact() || episodeOf(location) !== armed.episode || location.pathname !== armed.path) {
      armed = null; return;
    }
    if (activePapers.has(armed.paper) && armed.paper.isConnected && !armed.paper.closest(FOREIGN)) return;
    const state = armed;
    armed = null;
    void reopenAfterSubmit(state);
  }

  function syncAll(papers) {
    marks.begin();
    const active = new Set();
    const barOwners = new Set();
    if (compact()) {
      for (const paper of papers || []) {
        if (!isPrescriptionDialog(paper)) continue;
        active.add(paper); trackedPapers.add(paper);
        markDialogStructure(paper);
        if (!isEditDialog(paper)) { barOwners.add(paper); ensureBar(paper); }
      }
    }
    for (const bar of document.querySelectorAll(`[${BAR_ATTR}]`)) if (!barOwners.has(bar.parentElement)) bar.remove();
    for (const paper of [...trackedPapers]) if (!active.has(paper)) trackedPapers.delete(paper);
    marks.end();
    if (dialogWaiters.size) for (const check of [...dialogWaiters]) check();
    checkArmedClose(active);
    if (!active.size && !armed && !reopening) resetSession();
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
      const onDialogBackdrop = target?.matches?.('.MuiBackdrop-root, .MuiDialog-container') &&
        Boolean(target.closest('.MuiDialog-root')) && !target.closest('.MuiPopover-root, .MuiMenu-root');
      if (onDialogBackdrop && findOpenRxDialog()) {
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
    if (ctrl) globalThis.HhrFichaDialogs?.scan?.();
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
