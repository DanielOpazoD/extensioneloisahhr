/* Presentation of the native discharge form and every dialog opened from the Alta section. */
(() => {
  'use strict';
  const marks = globalThis.HhrFichaMarks.owner('discharge');
  const dialogs = globalThis.HhrFichaMarks.owner('discharge-prescriptions');
  const { select: { dialogPaper }, formActionRows, words } = globalThis.HhrEloisaMap;
  const attribute = 'data-hhr-discharge';
  const partAttr = 'data-hhr-discharge-part';
  const wordsAttr = 'data-hhr-discharge-words';
  const dangerAttr = 'data-hhr-discharge-danger';
  const menuAttr = 'data-hhr-discharge-menu';
  const formFields = 'textarea:not([aria-hidden="true"]),input:not([type="hidden"]),select,[role="combobox"]';
  const pickerNodes = '.MuiPickersLayout-root,.MuiDateCalendar-root,.MuiTimeClock-root,.MuiMultiSectionDigitalClock-root,.MuiYearCalendar-root';
  const skippedChild = 'script,style,hr,.MuiDivider-root,.MuiTouchRipple-root,[data-testid="sentinelStart"],[data-testid="sentinelEnd"]';
  const dangerAction = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|quitar|archivar)\b/i;
  const fieldName = label => (label?.textContent || '').normalize('NFD').replace(/[\u0300-\u036f*]/g, '').trim().toLowerCase();
  const sentenceTitles = new Set(['Producto no Farmacológico', 'Indicaciones Libres']);
  const disclosureText = /^(?:leer|ver)\s+(?:m[aá]s|menos)$/i;
  let orderDetails = null;
  const getOrderDetails = () => (orderDetails ||= globalThis.HhrFichaOrderDetails?.create() || null);
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const onDischarge = () => compact() && Boolean(wizard?.isConnected || document.querySelector('main[data-hhr-ficha-view="discharge"]'));
  let wizard = null;

  function isForeignPaper(paper) {
    if (paper.closest('[data-hhr-templates-ui],#hhr-prescription-print-modal,.hhr-checklist-dialog,.MuiModal-hidden,[hidden],[aria-hidden="true"]')) {
      return true;
    }
    if (paper.hasAttribute('data-hhr-patient-details') || paper.hasAttribute('data-hhr-signature') || paper.hasAttribute('data-hhr-plan-dialog')) {
      return true;
    }
    if (paper.matches('[aria-labelledby="alert-dialog-discard-ence-title"]') || paper.querySelector(pickerNodes)) return true;
    if (globalThis.HhrChecklistEvolution?.evolutionDialog?.(paper)) return true;
    const formTitle = words(paper.querySelector('#form-dialog-title'));
    if (/^(?:evoluci[oó]n|valoraci[oó]n)\b/i.test(formTitle)) return true;
    const h6s = [...paper.querySelectorAll(':scope > .MuiDialogContent-root > h6')];
    if (h6s.length === 3 && /^informaci[oó]n general$/i.test(words(h6s[0]))) return true;
    const sigTitle = paper.querySelector(':scope > .MuiStack-root:first-child > h6.MuiTypography-root');
    return Boolean(sigTitle && /^confirmar firma$/i.test(words(sigTitle)));
  }

  function markButtons(scope) {
    for (const button of scope.querySelectorAll('.MuiButton-root')) {
      const text = words(button);
      if (text && text === text.toLocaleUpperCase('es') && /[A-ZÁÉÍÓÚÑ]{2}/.test(text) && !button.style.font && !button.style.fontSize) {
        const lower = text.toLocaleLowerCase('es');
        dialogs.set(button, wordsAttr, lower[0].toLocaleUpperCase('es') + lower.slice(1));
      }
      if (text && dangerAction.test(text)) dialogs.set(button, dangerAttr, '');
    }
  }

  function markHeader(paper) {
    const first = [...paper.children].find(el => !el.matches(skippedChild));
    const header = paper.querySelector(':scope > .MuiDialogTitle-root, :scope > form > .MuiDialogTitle-root') ||
      (first && !first.matches('button,form,.MuiDialogContent-root,.MuiDialogActions-root') && !first.querySelector(formFields) ? first : null);
    if (!header) return;
    dialogs.set(header, partAttr, 'header');
    const floatingClose = paper.querySelector(':scope > button.MuiIconButton-root');
    if (floatingClose) {
      dialogs.set(header, 'data-hhr-discharge-floating', '');
      dialogs.set(floatingClose, partAttr, 'close');
    }
    for (const btn of header.querySelectorAll('button.MuiIconButton-root')) dialogs.set(btn, partAttr, 'tool');
  }

  function markAnthropometry(content) {
    if (!content || !content.querySelector('.MuiTabs-root')) return;
    const labels = [...content.querySelectorAll('.MuiInputLabel-root')];
    const anchor = labels.find(el => /^peso\b/.test(fieldName(el))) || labels.find(el => /^talla\b/.test(fieldName(el)));
    if (!anchor) return;
    let block = anchor.closest('form, .MuiGrid-container, .MuiStack-root, .MuiBox-root');
    while (block && block.parentElement && block.parentElement !== content && !block.parentElement.querySelector('.MuiTabs-root')) {
      block = block.parentElement;
    }
    if (!block || block.querySelector('.MuiTabs-root')) return;
    dialogs.set(block, partAttr, 'anthropometry');
    const row = anchor.closest('form, .MuiGrid-container, .MuiStack-root');
    if (row && row !== block && block.contains(row)) dialogs.set(row, partAttr, 'anthro-row');
    let hasMeta = false;
    for (const el of block.querySelectorAll('p, span, h6, h5, h4, .MuiTypography-root')) {
      if (el.closest('.MuiFormControl-root, button')) continue;
      const text = words(el);
      if (/^(?:[uú]ltima actualizaci[oó]n|datos de referencia)\b/i.test(text)) {
        dialogs.set(el, partAttr, 'anthro-meta');
        hasMeta = true;
      } else if (/^imc\s*:/i.test(text)) {
        dialogs.set(el, partAttr, 'anthro-imc');
      }
    }
    if (!hasMeta) {
      const prev = block.previousElementSibling;
      if (prev && !prev.querySelector(formFields) && /^(?:[uú]ltima actualizaci[oó]n|datos de referencia)\b/i.test(words(prev))) {
        dialogs.set(prev, partAttr, 'anthro-meta');
      }
    }
    for (const btn of block.querySelectorAll('button.MuiIconButton-root')) dialogs.set(btn, partAttr, 'anthro-action');
  }

  function refreshDialogs() {
    dialogs.begin();
    if (onDischarge()) {
      for (const paper of document.querySelectorAll(dialogPaper)) {
        if (isForeignPaper(paper)) continue;
        const dialogRoot = paper.closest('.MuiDialog-root');
        const tabs = [...paper.querySelectorAll('.MuiTabs-root [role="tab"]')].map(fieldName);
        const isPrescription = tabs.join('|') === 'medicamento|dilucion|indicaciones libres';
        const isConfirm = !isPrescription && Boolean(paper.querySelector(':scope > .MuiDialogActions-root')) &&
          !paper.querySelector(`${formFields}, [contenteditable="true"], table`);
        if (dialogRoot) dialogs.set(dialogRoot, 'data-hhr-discharge-backdrop', '');
        if (isConfirm) {
          dialogs.set(paper, attribute, 'confirm-dialog');
          continue;
        }
        dialogs.set(paper, attribute, isPrescription ? 'prescription-dialog' : 'dialog');
        markHeader(paper);
        const content = paper.querySelector(':scope > .MuiDialogContent-root, :scope > form > .MuiDialogContent-root');
        markAnthropometry(content);
        for (const row of formActionRows(paper)) {
          dialogs.set(row, 'data-hhr-form-footer', '');
          if (content?.contains(row)) dialogs.set(content, 'data-hhr-discharge-has-footer', '');
        }
        markButtons(paper);
      }
      for (const menu of document.querySelectorAll('.MuiMenu-paper, .MuiPopover-paper, .MuiAutocomplete-paper')) {
        if (isForeignPaper(menu) || menu.closest('[data-hhr-daily-reports-menu]')) continue;
        if (menu.querySelector('[role="menuitem"]')) dialogs.set(menu, menuAttr, 'menu');
        else if (menu.querySelector('[role="listbox"], [role="option"]')) dialogs.set(menu, menuAttr, 'list');
      }
    }
    dialogs.end();
  }

  function markFields(form) {
    const grid = form?.querySelector(':scope > .MuiGrid-container');
    marks.set(grid, attribute, 'fields');
    for (const row of grid?.children || []) {
      const name = fieldName(row.querySelector('.MuiInputLabel-root'));
      if (name === 'evolucion') marks.set(row, attribute, 'narrative');
      else if (!name || name === 'diagnosticos asociados') marks.set(row, attribute, 'full-field');
      const repeated = row.querySelector('label.MuiFormLabel-root:not(.MuiInputLabel-root,[for],[id])');
      const switchLabel = row.querySelector('.MuiFormControlLabel-label');
      if (repeated && switchLabel && fieldName(repeated) === fieldName(switchLabel)) marks.set(repeated, attribute, 'repeated-label');
    }
  }

  function markActions(row) {
    if (row?.querySelector(':scope > button')) marks.set(row, attribute, 'actions');
  }

  function markPrescriptions(prescriptions) {
    const orderCells = new Map();
    const orderMarks = new Map();
    const details = getOrderDetails();
    if (!prescriptions) {
      details?.refresh(orderCells, orderMarks);
      return;
    }
    marks.set(prescriptions, attribute, 'prescriptions');
    for (const title of prescriptions.querySelectorAll('.MuiCardHeader-title')) {
      if (sentenceTitles.has(words(title))) marks.set(title, 'data-hhr-title-case', '');
    }
    for (const table of prescriptions.querySelectorAll('table')) {
      if (table.closest('dialog,[role="dialog"],td')) continue;
      const heads = [...(table.tHead?.rows[0]?.cells || [])];
      const rows = [...table.rows];
      heads.forEach((th, index) => {
        const heading = words(th).toLowerCase();
        if (heading === 'indication') {
          const leaf = th.childElementCount === 1 ? th.firstElementChild : th;
          marks.set(leaf, 'data-hhr-discharge-head', 'Indicación');
        }
        if (heading === 'tiempo' || heading === 'acciones') {
          const colKind = heading === 'tiempo' ? 'time' : 'actions';
          for (const row of rows) {
            const cell = row.cells[index];
            if (!cell) continue;
            marks.set(cell, 'data-hhr-discharge-col', colKind);
            if (heading !== 'tiempo' || cell.tagName !== 'TD') continue;
            const marker = cell.firstElementChild;
            const count = words(cell);
            if (marker && cell.childElementCount === 1 && marker.matches('div,span,svg') &&
                !marker.querySelector('button,a,[tabindex]') &&
                (marker.matches('svg') || marker.querySelector('svg')) && /^\d{1,3}$/.test(count)) {
              const days = Number(count);
              if (marker.matches('svg')) marks.set(cell, 'data-hhr-discharge-time-svg', days + '\u00a0d');
              else marks.set(marker, 'data-hhr-discharge-time', days === 1 ? 'one' : 'days');
            }
          }
        }
        for (const body of table.tBodies) {
          for (const row of body.rows) {
            const cell = row.cells[index];
            if (cell) orderCells.set(cell, heading);
          }
        }
      });
    }
    details?.refresh(orderCells, orderMarks);
    for (const [el, kind] of orderMarks) marks.set(el, 'data-hhr-discharge-order', kind);
    for (const table of prescriptions.querySelectorAll('table')) {
      if (table.closest('dialog,[role="dialog"],td')) continue;
      for (const chip of table.querySelectorAll('.MuiChip-root')) {
        const chipText = words(chip);
        const kind = /^alta$/i.test(chipText) ? 'alta'
          : /^(?:antimic\.?|antimicrobiano)$/i.test(chipText) ? 'atb'
          : /^extern[oa]$/i.test(chipText) ? 'external'
          : /^sos$/i.test(chipText) ? 'sos' : 'quiet';
        marks.set(chip, 'data-hhr-discharge-chip', kind);
        const chipStack = chip.parentElement;
        const rowStack = chipStack?.parentElement;
        if (rowStack?.parentElement?.tagName === 'TD' && rowStack.matches('.MuiStack-root') &&
            chipStack.matches('.MuiStack-root:last-child') &&
            chipStack.previousElementSibling?.matches('.MuiTypography-root:first-child')) {
          marks.set(rowStack, 'data-hhr-discharge-order', 'order-marker-stack');
        } else if (chipStack?.parentElement?.tagName === 'TD' && chipStack.matches('.MuiStack-root') &&
            chipStack.children.length === 2 && chipStack.firstElementChild?.matches('.MuiTypography-root') &&
            chip === chipStack.lastElementChild) {
          marks.set(chipStack, 'data-hhr-discharge-order', 'order-marker-inline');
        }
      }
      for (const button of table.querySelectorAll('button')) {
        if (orderMarks.get(button) === 'order-disclosure') continue;
        const text = words(button);
        if (!disclosureText.test(text)) continue;
        marks.set(button, 'data-hhr-discharge-disclosure', /menos$/i.test(text) ? 'less' : 'more');
        if (text === text.toLocaleUpperCase('es') && !button.style.font && !button.style.fontSize) {
          const lower = text.toLocaleLowerCase('es');
          marks.set(button, wordsAttr, lower[0].toLocaleUpperCase('es') + lower.slice(1));
        }
      }
    }
  }

  function refresh(main) {
    marks.begin();
    const stepper = main?.querySelector('.MuiPaper-root > .MuiStepper-root');
    const steps = stepper?.parentElement;
    const pane = steps?.nextElementSibling;
    wizard = pane?.matches('.MuiPaper-root') ? steps.parentElement : null;
    if (wizard) {
      marks.set(wizard, attribute, 'wizard');
      marks.set(steps, attribute, 'steps');
      marks.set(pane, attribute, 'panel');
      marks.set(stepper.querySelector('.MuiStepLabel-label.Mui-active')?.closest('.MuiStep-root'), 'aria-current', 'step');
      const form = pane.querySelector(':scope > form');
      markFields(form);
      markActions(form?.lastElementChild);
      markActions(pane.nextElementSibling);
      markPrescriptions(pane.querySelector(':scope > .MuiGrid-container'));
    } else {
      markPrescriptions(null);
    }
    marks.end();
    refreshDialogs();
  }

  globalThis.HhrFichaDischarge = Object.freeze({ refresh, refreshDialogs });
})();
