/**
 * Pure DOM recognition and structural layout marking for Eloísa's
 * «Indicaciones - Fármacos» dialog (Resumen and Alta, DEC-175 / DEC-194).
 *
 * Loaded immediately before ficha/hhr-ficha-prescription-dialog.js inside the
 * deferred `ficha-reference` bundle. Keeps zero event/reopen state.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaPrescriptionLayout?.isMountedRxDialog &&
      globalThis.HhrFichaPrescriptionLayout?.listMissingRequired) return;

  const BAR_ATTR = 'data-hhr-rx-bar';
  const HARD_HIDDEN = '[data-hhr-templates-ui],#hhr-prescription-print-modal,.hhr-checklist-dialog,.MuiModal-hidden,[hidden]';
  const FOREIGN = `${HARD_HIDDEN},[aria-hidden="true"]`;
  const POPOVER_OPEN_SEL = '.MuiPopover-root:not(.MuiModal-hidden), .MuiMenu-root:not(.MuiModal-hidden)';
  const TITLE_RE = /^indicaciones\s*[-–—]\s*f[aá]rmacos$/;
  const MODIFY_TITLE_RE = /^(?:modificar|editar)\s+(?:indicaci[oó]n(?:es)?|medicamento|f[aá]rmaco|diluci[oó]n)\b/;
  const RX_FIELD_RE = /^(?:tipo de prescripcion|medicamento|dosis|indicaciones especificas)\b/;
  const AGREGAR_RE = /^agregar$/;
  const EDIT_SAVE_RE = /^(?:modificar|guardar|actualizar)$/;
  const CLOSE_NAME_RE = /^(?:cerrar|close|close-form|x|[\u00d7\u2715])$/;
  const CLOSE_RE = /^(?:cerrar|close|close-form|cancelar|volver|salir|x|[\u00d7\u2715])$/;
  const BARE_COUNT_RE = /^\d+\s*\/\s*\d+$/;
  const PAIR_NUM_RE = /^(?:dosis|cada|por|cantidad|volumen)\b/;
  const PAIR_UNIT_RE = /^(?:unidad|frecuencia|tiempo|via)\b/;
  const ROUTE_LABEL_RE = /^(?:(?:seleccionar\s+)?via\b|especificar\s+via\b)/;
  const DILUENT_LABEL_RE = /^(?:diluyente|solucion)\b/;
  const FREE_LABEL_RE = /^indicacion(?:es)?\s+libres?\b/;
  const WRAPPER_SEL = '.MuiStack-root, .MuiGrid-container, .MuiBox-root';
  const FIELD_NODE_SEL = '.MuiFormControl-root, .MuiAutocomplete-root, .MuiFormControlLabel-root, [data-hhr-form-footer]';
  const FORM_FIELD_SEL = 'input:not([type="hidden"]), textarea, select, [role="combobox"], [contenteditable="true"]';
  const ANTHRO_SEL = '[data-hhr-dialog-part="anthropometry"], [data-hhr-discharge-part="anthropometry"]';
  const INPUT_SEL = 'input:not([type="hidden"]):not(.MuiSelect-nativeInput)';

  const { select, words } = globalThis.HhrEloisaMap;
  const plain = globalThis.HhrSharedUtils.plain;
  const VALUE_FIELD_SEL = `${INPUT_SEL}:not([type="checkbox"]):not([type="radio"]), ${select.dialogText}`;

  const firstLabelOf = el => plain(el?.querySelector?.('label, .MuiInputLabel-root')?.textContent);
  const isMedication = el => /^medicamento\b/.test(firstLabelOf(el));
  const isPrescriptionType = el => /^tipo de prescripcion\b/.test(firstLabelOf(el));
  const isMinimizedPaper = paper => Boolean(
    globalThis.HhrEloisaMap?.isMinimizedDialog?.(paper) ?? paper?.querySelector?.('[aria-label="minimize-form"]:disabled')
  );
  const hasOpenPopover = () => Boolean(document.querySelector(POPOVER_OPEN_SEL));
  const isHiddenDialog = paper => Boolean(
    !paper || !paper.isConnected || paper.closest(HARD_HIDDEN) || (paper.closest('[aria-hidden="true"]') && !hasOpenPopover())
  );
  const countControls = el =>
    (el?.matches?.('.MuiFormControl-root') ? 1 : 0) + (el?.querySelectorAll?.('.MuiFormControl-root').length || 0);

  const isStandaloneSwitch = el => {
    if (!el || el.matches('[data-hhr-form-footer]')) return false;
    if (el.matches('.MuiFormControlLabel-root')) return true;
    const labels = el.querySelectorAll('.MuiFormControlLabel-root');
    return labels.length === 1 && countControls(el) === 0 && !el.querySelector('button.MuiButton-root, [data-hhr-form-footer]');
  };

  function matchesRxStructure(paper) {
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

  function isMountedRxDialog(paper) {
    return Boolean(paper?.isConnected && !paper.closest(HARD_HIDDEN) && matchesRxStructure(paper));
  }

  function isStructuralRxDialog(paper) {
    return !isHiddenDialog(paper) && matchesRxStructure(paper);
  }

  const isPrescriptionDialog = paper => !isMinimizedPaper(paper) && isStructuralRxDialog(paper);

  const activeFormOf = paper =>
    [...paper.querySelectorAll('.MuiDialogContent-root form')].find(f => !f.closest(ANTHRO_SEL) && !f.closest('[hidden],[aria-hidden="true"]')) || null;

  function isEditDialog(paper) {
    const scope = activeFormOf(paper) || paper.querySelector('.MuiDialogContent-root');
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
    const header = paper.querySelector(
      ':scope > .MuiStack-root:first-child, [data-hhr-dialog-part="header"], [data-hhr-discharge-part="header"]'
    );
    const candidates = [
      ...(header ? header.querySelectorAll('button') : []),
      ...paper.querySelectorAll(':scope > button.MuiIconButton-root'),
    ];
    for (const btn of candidates) {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      const name = plain(btn.getAttribute('aria-label') || btn.title || btn.textContent);
      if (CLOSE_NAME_RE.test(name)) return btn;
    }
    return null;
  }

  function activeTabOf(paper) {
    const tabs = [...paper.querySelectorAll('.MuiTabs-root [role="tab"]')];
    const index = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true' || tab.classList.contains('Mui-selected'));
    const safeIndex = index >= 0 ? index : 0;
    return { index: safeIndex, label: plain(tabs[safeIndex]?.textContent) };
  }

  function itemFields(paper, preferMedication = true) {
    const form = activeFormOf(paper) || paper.querySelector('.MuiDialogContent-root');
    const controls = form ? [...form.querySelectorAll('.MuiFormControl-root')] : [];
    return { form, controls, medication: preferMedication ? controls.find(isMedication) : null };
  }

  const itemValue = ctrl => ctrl.querySelector(VALUE_FIELD_SEL)?.value.trim() ||
    words(ctrl.querySelector('[role="combobox"]')).replace(/\u200b/g, '').trim();

  function readItemLabel(paper, tabIndex) {
    const { controls, medication } = itemFields(paper, tabIndex !== 2);
    let value = '';
    if (tabIndex === 2) {
      const freeCtrl = controls.find(c => FREE_LABEL_RE.test(firstLabelOf(c)) || Boolean(c.querySelector(select.dialogText)));
      if (freeCtrl) value = itemValue(freeCtrl);
    } else if (medication) {
      value = itemValue(medication);
    }
    const skipFallback = ctrl => {
      const lbl = firstLabelOf(ctrl);
      return ctrl === medication || isPrescriptionType(ctrl) || PAIR_NUM_RE.test(lbl) || PAIR_UNIT_RE.test(lbl) || ROUTE_LABEL_RE.test(lbl);
    };
    for (const ctrl of controls) {
      if (value) break;
      if (!skipFallback(ctrl)) value = itemValue(ctrl);
    }
    for (const ctrl of controls) {
      if (value) break;
      if (ctrl !== medication && !isPrescriptionType(ctrl)) value = itemValue(ctrl);
    }
    const clean = value.replace(/\s+/g, ' ').trim();
    return clean.length > 44 ? clean.slice(0, 41).trimEnd() + '…' : clean;
  }

  function focusPrimaryField(paper) {
    const { index } = activeTabOf(paper);
    const { form, controls, medication } = itemFields(paper, index !== 2);
    const freeCtrl = index === 2 ? controls.find(c => FREE_LABEL_RE.test(firstLabelOf(c)) || Boolean(c.querySelector(select.dialogText))) : null;
    const candidate = freeCtrl?.querySelector(`${select.dialogText}:not(:disabled)`) ||
      medication?.querySelector(`:is(${INPUT_SEL},[role="combobox"]):not(:disabled,[aria-disabled="true"])`) ||
      form?.querySelector(`:is(${VALUE_FIELD_SEL}):not(:disabled,[aria-disabled="true"])`);
    if (!candidate) return false;
    candidate.focus({ preventScroll: true });
    return true;
  }

  function isEmptyControl(ctrl) {
    if (!ctrl) return false;
    const inp = ctrl.querySelector(`${INPUT_SEL}:not([type="checkbox"]):not([type="radio"]), ${select.dialogText}`);
    const sel = !inp ? ctrl.querySelector('.MuiSelect-nativeInput') : null;
    const selBtn = !inp && !sel ? ctrl.querySelector('.MuiSelect-select,[role="combobox"]') : null;
    if (inp) return !inp.value.trim();
    if (sel) return !sel.value.trim();
    if (!selBtn) return false;
    const txt = words(selBtn).replace(/\u200b/g, '').trim();
    return !txt || /^seleccione\b/i.test(txt);
  }

  function counterParts(helper) {
    if (!helper) return [];
    if (BARE_COUNT_RE.test(words(helper))) return [helper];
    return [...helper.querySelectorAll('*')].filter(el => el.children.length === 0 && BARE_COUNT_RE.test(words(el)));
  }

  function shortMissingName(ctrl) {
    const lbl = firstLabelOf(ctrl);
    if (/^medicamento\b/.test(lbl)) return 'Medicamento';
    if (/^especificar\s+via\b/.test(lbl)) return 'Otra vía';
    if (/^(?:seleccionar\s+)?via\b/.test(lbl)) return 'Vía';
    if (/^dosis\b/.test(lbl)) return 'Dosis';
    if (/^cada\b/.test(lbl)) return 'Cada';
    if (/^(?:diluyente|solucion)\b/.test(lbl)) return 'Diluyente';
    if (/^volumen\b/.test(lbl)) return 'Volumen';
    if (/^por\b/.test(lbl)) return 'Duración';
    if (/^unidad(?:\s+del\s+tiempo)?\b/.test(lbl)) return 'Unidad';
    if (FREE_LABEL_RE.test(lbl)) return 'Indicación';
    return '';
  }

  function listMissingRequired(paper, attemptedForms) {
    const form = activeFormOf(paper);
    if (!form || attemptedForms?.has(form)) return '';
    const addBtn = [...form.querySelectorAll('button')]
      .find(b => !b.closest(`[${BAR_ATTR}]`) && AGREGAR_RE.test(plain(b.textContent)));
    if (!addBtn || (!addBtn.disabled && addBtn.getAttribute('aria-disabled') !== 'true')) return '';
    const controls = [...form.querySelectorAll('.MuiFormControl-root')];
    const medCtrl = controls.find(isMedication);
    if (medCtrl && isEmptyControl(medCtrl)) return '';
    if (!controls.some(c => !isPrescriptionType(c) && !isEmptyControl(c))) return '';
    const missing = [];
    for (const ctrl of controls) {
      if (ctrl.closest('[hidden],[aria-hidden="true"]')) continue;
      const field = ctrl.querySelector(`${INPUT_SEL}:not([type="checkbox"]):not([type="radio"]), ${select.dialogText}, [role="combobox"]`);
      if (!field || field.disabled || field.readOnly || field.getAttribute('aria-disabled') === 'true') continue;
      const labelEl = ctrl.querySelector('label, .MuiInputLabel-root');
      const required = Boolean(
        /\*/.test(labelEl?.textContent || '') || field.required || field.getAttribute('aria-required') === 'true' ||
        labelEl?.classList.contains('Mui-error') || ctrl.querySelector('.MuiOutlinedInput-root.Mui-error')
      );
      if (!required || !isEmptyControl(ctrl)) continue;
      const name = shortMissingName(ctrl);
      if (name && !missing.includes(name)) missing.push(name);
    }
    if (!missing.length) return '';
    if (missing.length === 1) return `Falta ${missing[0]}`;
    if (missing.length === 2) return `Faltan ${missing[0]} · ${missing[1]}`;
    return `Faltan ${missing[0]} · ${missing[1]} (+${missing.length - 2})`;
  }

  function markAnthropometry(marks, expandedAnthro, paper, anthro) {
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
      const nonFooter = [...host.children].filter(
        el => !el.matches('[data-hhr-form-footer]') && !el.querySelector('[data-hhr-form-footer]')
      );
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

  function markFormStructure(marks, attemptedForms, form) {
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
      if (kids.length <= 4 && switchLabels.length === 1 && !container.querySelector('textarea') &&
          container.matches('.MuiStack-root, .MuiGrid-container') &&
          (formControls.length === 1 ||
            (formControls.length === 2 && [...formControls].some(fc => ROUTE_LABEL_RE.test(firstLabelOf(fc)))))) {
        const switchChild = kids.find(c =>
          (c.matches('.MuiFormControlLabel-root') || c.querySelector('.MuiFormControlLabel-root')) &&
          !c.querySelector('.MuiFormControl-root'));
        const fieldKids = kids.filter(c => c !== switchChild &&
          (c.matches('.MuiFormControl-root') || c.querySelector('.MuiFormControl-root')));
        if (fieldKids.length && switchChild) {
          marks.set(container, 'data-hhr-rx-row', 'field-switch');
          if (fieldKids.length > 1) marks.set(container, 'data-hhr-rx-row-cols', String(fieldKids.length));
          for (const fieldChild of fieldKids) marks.set(fieldChild, 'data-hhr-rx-row-field', '1');
          marks.set(switchChild, 'data-hhr-rx-row-switch', '1');
        }
        continue;
      }
      if (container.querySelector('textarea') && switchLabels.length >= 1 && container.matches('.MuiStack-root, .MuiGrid-container')) {
        marks.set(container, 'data-hhr-rx-stack', '1');
        continue;
      }
      if (kids.length === 2 && formControls.length === 2 && switchLabels.length === 0 &&
          !container.querySelector('textarea, button.MuiButton-root:not(.MuiIconButton-root), [data-hhr-form-footer]')) {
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
          !container.querySelector('textarea, button.MuiButton-root:not(.MuiIconButton-root), [data-hhr-form-footer]')) {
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
      if (marks.value(child, 'data-hhr-rx-pair') === '1' && (
        (countControls(next) === 1 && DILUENT_LABEL_RE.test(firstLabelOf(next))) ||
        (marks.value(next, 'data-hhr-rx-row') === 'field-switch' && !marks.value(next, 'data-hhr-rx-row-cols') &&
          ROUTE_LABEL_RE.test(firstLabelOf(next)))
      )) {
        marks.set(child, 'data-hhr-rx-slot', 'pair-left');
        marks.set(next, 'data-hhr-rx-slot', 'pair-right');
        marks.set(next, 'data-hhr-rx-item', '1');
        i += 1;
        continue;
      }
      if (countControls(child) === 1 && countControls(next) === 1 &&
          PAIR_NUM_RE.test(firstLabelOf(child)) && PAIR_UNIT_RE.test(firstLabelOf(next))) {
        marks.set(child, 'data-hhr-rx-slot', 'flat-num');
        marks.set(next, 'data-hhr-rx-slot', 'flat-unit');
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

    if (!attemptedForms.has(form)) {
      for (const ctrl of form.querySelectorAll('.MuiFormControl-root')) {
        if (isEmptyControl(ctrl)) marks.set(ctrl, 'data-hhr-rx-empty-pristine', '1');
      }
    }
    for (const el of form.querySelectorAll('.MuiFormControl-root > .MuiInputLabel-root.MuiInputLabel-outlined')) {
      marks.set(el, 'data-hhr-rx-label', '1');
    }
    for (const el of form.querySelectorAll('.MuiInputBase-root.MuiInputBase-multiline')) marks.set(el, 'data-hhr-rx-multiline', '1');
    for (const el of form.querySelectorAll(select.dialogText)) {
      marks.set(el, 'data-hhr-rx-textarea', '1');
      if (FREE_LABEL_RE.test(firstLabelOf(el.closest('.MuiFormControl-root')))) marks.set(el, 'data-hhr-rx-free-textarea', '1');
    }
    for (const helper of form.querySelectorAll('.MuiFormHelperText-root')) {
      marks.set(helper, 'data-hhr-rx-helper', '1');
      const ctrl = helper.closest('.MuiFormControl-root');
      if (!ctrl) continue;
      const parts = counterParts(helper);
      if (ctrl.querySelector('.MuiInputBase-multiline, textarea')) {
        if (BARE_COUNT_RE.test(words(helper))) marks.set(helper, 'data-hhr-rx-counter-only', '1');
        for (const part of parts) marks.set(part, 'data-hhr-rx-counter', '1');
        continue;
      }
      for (const part of parts) {
        marks.set(part, 'data-hhr-rx-quiet-count', '1');
        marks.set(part, 'data-hhr-rx-counter', '1');
      }
    }
  }

  function markDialogStructure(marks, expandedAnthro, attemptedForms, paper) {
    const onDischarge = Boolean(document.querySelector('main[data-hhr-ficha-view="discharge"]'));
    marks.set(paper, 'data-hhr-rx-dialog', onDischarge ? 'discharge' : 'summary');
    if (!paper.classList.contains('MuiDialog-paperFullScreen') && paper.parentElement?.matches('.MuiDialog-container')) {
      marks.set(paper.parentElement, 'data-hhr-rx-container', '1');
    }
    const content = paper.querySelector(':scope > .MuiDialogContent-root, :scope > form > .MuiDialogContent-root');
    if (!content) return;
    const anthro = content.querySelector(ANTHRO_SEL);
    if (anthro) markAnthropometry(marks, expandedAnthro, paper, anthro);
    for (const form of [...content.querySelectorAll('form')].filter(f => !anthro || !anthro.contains(f))) {
      markFormStructure(marks, attemptedForms, form);
    }
  }

  globalThis.HhrFichaPrescriptionLayout = Object.freeze({
    BAR_ATTR, FOREIGN, TITLE_RE, AGREGAR_RE, EDIT_SAVE_RE, CLOSE_RE, ANTHRO_SEL,
    isPrescriptionDialog, isStructuralRxDialog, isMountedRxDialog, isMinimizedPaper, isEditDialog, findOpenRxDialog, findCloseButton,
    activeTabOf, readItemLabel, focusPrimaryField, isEmptyControl, listMissingRequired, markDialogStructure,
  });
})();
