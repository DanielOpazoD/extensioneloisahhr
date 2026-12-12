// Native Resumen and Alta dialogs have the same parts, with a separate owner for each view.
(() => {
  'use strict';
  const { words, formActionRows } = globalThis.HhrEloisaMap;
  const DANGER = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|quitar|archivar|rechazar|salir sin guardar)\b/i;
  const PICKER_NODES = '.MuiPickersLayout-root,.MuiDateCalendar-root,.MuiTimeClock-root,.MuiMultiSectionDigitalClock-root,.MuiYearCalendar-root';
  const FORM_FIELDS = 'textarea:not([aria-hidden="true"]),input:not([type="hidden"]),select,[role="combobox"]';
  const SKIPPED_CHILD =
    'script,style,hr,.MuiDivider-root,.MuiTouchRipple-root,[data-testid="sentinelStart"],[data-testid="sentinelEnd"],[data-hhr-care-picker-ui]';
  const fieldName = el => (el?.textContent || '').normalize('NFD').replace(/[\u0300-\u036f*]/g, '').trim().toLowerCase();
  function create(marks, prefix) {
    const part = prefix + '-part';
    function markDialogHeader(paper) {
      const first = [...paper.children].find(el => !el.matches(SKIPPED_CHILD));
      const header = paper.querySelector(':scope > .MuiDialogTitle-root, :scope > form > .MuiDialogTitle-root') ||
        (first && !first.matches('button,form,.MuiDialogContent-root,.MuiDialogActions-root') && !first.querySelector(FORM_FIELDS) ? first : null);
      if (!header) return;
      marks.set(header, part, 'header');
      const floatingClose = paper.querySelector(':scope > button.MuiIconButton-root');
      if (floatingClose) {
        marks.set(header, prefix + '-floating', '');
        marks.set(floatingClose, part, 'close');
      }
      for (const btn of header.querySelectorAll('button.MuiIconButton-root')) marks.set(btn, part, 'tool');
    }

    function markDialogAnthropometry(content) {
      if (!content || !content.querySelector('.MuiTabs-root')) return;
      const labels = [...content.querySelectorAll('.MuiInputLabel-root')];
      const anchor = labels.find(el => /^peso\b/.test(fieldName(el))) || labels.find(el => /^talla\b/.test(fieldName(el)));
      if (!anchor) return;
      let block = anchor.closest('form, .MuiGrid-container, .MuiStack-root, .MuiBox-root');
      while (block && block.parentElement && block.parentElement !== content && !block.parentElement.querySelector('.MuiTabs-root')) {
        block = block.parentElement;
      }
      if (!block || block.querySelector('.MuiTabs-root')) return;
      marks.set(block, part, 'anthropometry');
      const row = anchor.closest('form, .MuiGrid-container, .MuiStack-root');
      if (row && row !== block && block.contains(row)) marks.set(row, part, 'anthro-row');
      let hasMeta = false;
      const metaRe = /^(?:[uú]ltima actualizaci[oó]n|datos de referencia)\b/i;
      for (const el of block.querySelectorAll('p, span, h6, h5, h4, .MuiTypography-root')) {
        if (el.closest('.MuiFormControl-root, button')) continue;
        const text = words(el);
        if (metaRe.test(text)) { marks.set(el, part, 'anthro-meta'); hasMeta = true; }
        else if (/^imc\s*:/i.test(text)) marks.set(el, part, 'anthro-imc');
      }
      const prev = !hasMeta ? block.previousElementSibling : null;
      if (prev && !prev.querySelector(FORM_FIELDS) && metaRe.test(words(prev))) marks.set(prev, part, 'anthro-meta');
      for (const btn of block.querySelectorAll('button.MuiIconButton-root')) {
        marks.set(btn, part, 'anthro-action');
        const s = btn.querySelector('svg');
        if (globalThis.HhrSharedUtils?.materialIconKind?.(s) === 'edit') marks.set(s, 'data-hhr-icon-kind', 'edit');
      }
    }

    function buttons(scope, confirmation = false) {
      for (const button of scope.querySelectorAll('.MuiButton-root')) {
        const text = words(button);
        const canFormat = confirmation || (!button.style.font && !button.style.fontSize);
        if (canFormat && text && text === text.toLocaleUpperCase('es') && /[A-ZÁÉÍÓÚÑ]{2}/.test(text)) {
          const lower = text.toLocaleLowerCase('es');
          marks.set(button, prefix + '-words', lower[0].toLocaleUpperCase('es') + lower.slice(1));
        }
        if (text && DANGER.test(text)) marks.set(button, prefix + '-danger', '');
      }
    }

    function surface(paper, withReference = true) {
      markDialogHeader(paper);
      const content = paper.querySelector(':scope > .MuiDialogContent-root, :scope > form > .MuiDialogContent-root');
      if (withReference) markDialogAnthropometry(content);
      for (const row of formActionRows(paper)) {
        marks.set(row, 'data-hhr-form-footer', '');
        if (content?.contains(row)) marks.set(content, prefix + '-has-footer', '');
      }
      buttons(paper);
    }
    return Object.freeze({ surface, buttons });
  }

  globalThis.HhrFichaDialogParts = Object.freeze({ create, DANGER, PICKER_NODES, FORM_FIELDS, fieldName });
})();
