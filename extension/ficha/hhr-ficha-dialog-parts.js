// Native Resumen and Alta dialogs have the same parts, with a separate owner for each view.
(() => {
  'use strict';
  const { words, formActionRows } = globalThis.HhrEloisaMap;
  const DANGER = /^(?:s[ií],?\s+)?(?:eliminar|borrar|descartar|anular|suspender|quitar|archivar|rechazar|salir sin guardar)\b/i;
  const PICKER_NODES = '.MuiPickersLayout-root,.MuiDateCalendar-root,.MuiTimeClock-root,.MuiMultiSectionDigitalClock-root,.MuiYearCalendar-root';
  const FORM_FIELDS = 'textarea:not([aria-hidden="true"]),input:not([type="hidden"]),select,[role="combobox"]';
  const SKIPPED_CHILD = [
    'script', 'style', 'hr', '.MuiDivider-root', '.MuiTouchRipple-root',
    '[data-testid="sentinelStart"]', '[data-testid="sentinelEnd"]', '[data-hhr-care-picker-ui]', '[data-hhr-rx-bar]',
  ].join(',');
  const normalized = text => text.normalize('NFD').replace(/[\u0300-\u036f*]/g, '').trim().toLowerCase();
  const fieldName = el => normalized(el?.textContent || '');
  const intFmt = new Intl.NumberFormat('es-CL');
  const count = field => {
    const n = field.value.length;
    return field.maxLength > 0 ? `${intFmt.format(n)} / ${intFmt.format(field.maxLength)}`
      : `${intFmt.format(n)} ${n === 1 ? 'carácter' : 'caracteres'}`;
  };
  const counterHost = field => field.closest('.MuiFormControl-root') || field.parentElement;
  const NATIVE_COUNTER = /(?:^|\s)\d[\d.,]*\s*\/\s*\d[\d.,]*(?:\s|$)/;
  const hasNativeCounter = host => Boolean(host && [...host.querySelectorAll('.MuiFormHelperText-root')].some(el => NATIVE_COUNTER.test(words(el))));

  // Keep aliases local to the history. The shared oxygen group also includes flow in litres.
  function historyLabel(name, sign) {
    const key = normalized(name).replace(/[.\s]/g, '').replaceAll('₂','2');
    if (key === 'saturacion02') return 'SatO₂';
    if (key === 'ins/cuad') return 'INS';
    if (/^(?:supoxigeno|suspoxigeno|suplementodeoxigeno|fio2)$/.test(key)) return 'FiO₂';
    if (key === 'pam' || sign?.full === 'Presión arterial media') return 'PAM';
    return sign?.label;
  }

  function create(marks, prefix) {
    const syncCharCount = field => {
      if (field.matches('[aria-hidden="true"],[hidden]')) return;
      const host = counterHost(field);
      if (host) marks.update(host, 'data-hhr-chars', hasNativeCounter(host) ? null : count(field));
    };
    const part = prefix + '-part';
    // Keep native measurements, chart interactions and accessible text. Only alias exact labels and timestamps.
    function vitalHistory(paper, header) {
      if (!/^historial de signos vitales\b/.test(fieldName(header))) return;
      const tables = [...paper.querySelectorAll('table')].filter(t =>
        !t.closest('[hidden],[aria-hidden="true"],[inert]') && !t.parentElement.closest('table'));
      if (tables.length !== 1) return;
      const [table] = tables;
      const heads = table?.tHead?.rows[0]?.cells;
      if (!heads || table.tHead.rows.length !== 1) return;
      const dates = [...heads].filter(head => /^fecha[\s/]*(?:y\s+)?hora$/i.test(words(head)));
      if (dates.length !== 1 || [...heads].some(h => h.colSpan !== 1 || h.rowSpan !== 1)) return;
      // Offsets in row.cells do not describe the visual grid across merged rows.
      for (const body of table.tBodies) for (const row of body.rows) {
        if ([...row.cells].some(cell => cell.colSpan !== 1 || cell.rowSpan !== 1)) return;
      }
      const [dateHead] = dates;
      const labels = [...heads].map(h => historyLabel(words(h), globalThis.HhrFichaVitalStrip?.identify(words(h))) || words(h))
        .map(normalized).filter(Boolean);
      if (new Set(labels).size !== labels.length) return;
      marks.set(dateHead, 'data-hhr-control-date', '');
      marks.set(paper, 'data-hhr-vital-history', '');
      marks.set(table, 'data-hhr-control-table', '');
      const hidden = new Set();
      let pam = -1;
      for (const cell of heads) {
        const name = words(cell);
        const sign = globalThis.HhrFichaVitalStrip?.identify(name);
        if (sign?.full === 'Temperatura axilar' || sign?.full === 'Temperatura rectal') {
          hidden.add(cell.cellIndex);
          marks.set(cell, 'data-hhr-control-hidden', '');
          continue;
        }
        const short = historyLabel(name, sign);
        if (short === 'PAM') pam = cell.cellIndex;
        if (!short || short === name) continue;
        const text = [cell, ...cell.querySelectorAll('span,p,div')].find(el =>
          [...el.childNodes].some(node => node.nodeType === 3 && words(node) === name));
        if (!text) continue;
        marks.set(text, 'data-hhr-control-label', short);
        if (marks.original(cell, 'title') === null) marks.set(cell, 'title', name);
      }
      let previousDay;
      for (const body of table.tBodies) for (const row of body.rows) {
        const first = row.cells[dateHead.cellIndex];
        if (!first || first.colSpan !== 1) continue;
        const stamp = /^(?:hoy,?\s*|ayer,?\s*)?(\d{2}[-/]\d{2}[-/]\d{4})[,\s]*(\d{2}:\d{2})(:\d{2})?$/i.exec(words(first));
        if (stamp && !first.querySelector('a,button,input,svg,[role],[tabindex]')) {
          const day = stamp[1].replaceAll('/', '-');
          if (previousDay && day !== previousDay) marks.set(row, 'data-hhr-day-change', '');
          previousDay = day;
          marks.set(first, 'data-hhr-control-day', day);
          marks.set(first, 'data-hhr-control-time', stamp[2] + (stamp[3] && stamp[3] !== ':00' ? stamp[3] : ''));
        }
        const aligned = row.cells.length === heads.length;
        for (const cell of row.cells) {
          if (aligned && hidden.has(cell.cellIndex)) {
            marks.set(cell, 'data-hhr-control-hidden', '');
            continue;
          }
          const value = words(cell);
          if (/^[-–—]$/.test(value)) marks.set(cell, 'data-hhr-control-dash', '');
          if (aligned && cell.cellIndex === pam && /^\d+[.,]\d+$/.test(value) &&
              !cell.querySelector('a,button,input,svg,[role],[tabindex]')) {
            marks.set(cell, 'data-hhr-control-pam', String(Math.round(Number(value.replace(',', '.')))));
            if (marks.original(cell, 'title') === null) marks.set(cell, 'title', value);
          }
        }
      }
    }

    function markDialogHeader(paper) {
      const first = [...paper.children].find(el => !el.matches(SKIPPED_CHILD));
      const header = paper.querySelector(':scope > .MuiDialogTitle-root, :scope > form > .MuiDialogTitle-root') ||
        (first && !first.matches('button,form,.MuiDialogContent-root,.MuiDialogActions-root') && !first.querySelector(FORM_FIELDS) ? first : null);
      if (!header) return;
      marks.set(header, part, 'header');
      if (prefix === 'data-hhr-dialog') vitalHistory(paper, header);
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
    return Object.freeze({ surface, buttons, syncCharCount });
  }

  function savedSections(compact, SAVED_SELECTORS, SAVED_ATTR) {
    let savedTimer = 0, path = '';
    const sections = new Set();
    const nodes = new Set();
    function clearSavedPulse() {
      clearTimeout(savedTimer);
      savedTimer = 0;
      for (const node of nodes) node.removeAttribute(SAVED_ATTR);
      nodes.clear();
      sections.clear();
    }
    // React may replace the signed card while the confirmation closes. Keep the original deadline.
    function refreshSavedPulse() {
      if (!savedTimer) return;
      if (path !== location.pathname || !compact()) return clearSavedPulse();
      const current = new Set();
      for (const selector of sections) {
        const matches = document.querySelectorAll(selector);
        if (matches.length === 1 && !matches[0].closest('[hidden],dialog,[role=dialog]')) current.add(matches[0]);
      }
      for (const node of nodes) if (!current.has(node)) {
        node.removeAttribute(SAVED_ATTR);
        nodes.delete(node);
      }
      for (const node of current) if (!nodes.has(node)) {
        nodes.add(node);
        node.setAttribute(SAVED_ATTR,'');
      }
    }

    function pulseSavedSections(names = []) {
      clearSavedPulse();
      if (!compact() || !Array.isArray(names) || !names.length) return;
      for (const raw of names) {
        const label = String(raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        for (const [pattern, selector] of SAVED_SELECTORS) if (pattern.test(label)) sections.add(selector);
      }
      if (!sections.size) return;
      path = location.pathname;
      savedTimer = setTimeout(clearSavedPulse, 950);
      refreshSavedPulse();
    }

    return { clearSavedPulse, pulseSavedSections, refreshSavedPulse };
  }

  async function verifySignature(intent, event) {
    const { draft, episode, hasEvolution } = intent;
    const verifyNote = hasEvolution !== false;
    const normalize = value => String(value || '').replace(/\r\n?/g, '\n').trim();
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    try {
      if (!/^[1-9]\d{0,15}$/.test(String(event || ''))) return false;
      const types = globalThis.HhrRayenMessageContract.types;
      let expected = '';
      if (verifyNote) {
        if (!draft || (draft.event && draft.event !== event) || !(await draft.ready)) return false;
        const backup = await chrome.runtime.sendMessage({ type:types.FICHA_MEMORY, action:'draft', encId:episode, owner:draft.owner });
        expected = normalize(backup?.draft?.text);
        if (!backup?.ok || backup.draft?.id !== draft.id || !expected) return false;
      }
      const query = { type:types.EVOLUTION_NOTES_REQUEST, encId:episode, verifyEvent:event, ...(verifyNote ? {} : { requireNote:false }) };
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const answer = await chrome.runtime.sendMessage(query);
        if (answer?.verified === true && answer.encId === episode && answer.event === event &&
            (!verifyNote || normalize(answer.note) === expected)) return true;
        if (attempt === 0 && answer?.verified === false && !answer.error) await wait(850);
        else break;
      }
      return false;
    } catch { return false; }
  }
  globalThis.HhrFichaDialogParts = Object.freeze({ savedSections, verifySignature, create, DANGER, PICKER_NODES, FORM_FIELDS, fieldName, count });
})();
