/* Presentation of the native discharge form and its prescription dialog. */
(() => {
  'use strict';
  const marks = globalThis.HhrFichaMarks.owner('discharge');
  const dialogs = globalThis.HhrFichaMarks.owner('discharge-prescriptions');
  const { select: { dialogPaper }, formActionRows } = globalThis.HhrEloisaMap;
  const attribute = 'data-hhr-discharge';
  const fieldName = label => (label?.textContent || '').normalize('NFD').replace(/[\u0300-\u036f*]/g, '').trim().toLowerCase();
  let wizard = null;

  function refreshDialogs() {
    dialogs.begin();
    if (wizard?.isConnected) {
      for (const paper of document.querySelectorAll(dialogPaper)) {
        const tabs = [...paper.querySelectorAll('.MuiTabs-root [role="tab"]')].map(fieldName);
        if (tabs.join('|') !== 'medicamento|dilucion|indicaciones libres') continue;
        dialogs.set(paper, attribute, 'prescription-dialog');
        for (const row of formActionRows(paper)) dialogs.set(row, 'data-hhr-form-footer', '');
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
      marks.set(pane.querySelector(':scope > .MuiGrid-container'), attribute, 'prescriptions');
    }
    marks.end();
    refreshDialogs();
  }

  globalThis.HhrFichaDischarge = Object.freeze({ refresh, refreshDialogs });
})();
