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
  const { stripAccents, foldLower } = globalThis.HhrSharedUtils;
  const normalized = text => foldLower(text).replace(/\*/g, '').trim();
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
      if (!content) return;
      const hasTabs = Boolean(content.querySelector('.MuiTabs-root'));
      const labels = [...content.querySelectorAll('.MuiInputLabel-root')];
      const anchor = labels.find(el => /^peso\b/.test(fieldName(el))) || labels.find(el => /^talla\b/.test(fieldName(el)));
      if (!anchor) return;
      const rxFieldRe = /^(?:tipo de prescripcion|medicamento|dosis|cada|volumen|diluyente|seleccionar via|indicacion(?:es)?)\b/;
      const hasRxField = el => [...el.querySelectorAll('.MuiInputLabel-root')].some(l => rxFieldRe.test(fieldName(l)));
      let block = anchor.closest('form, .MuiGrid-container, .MuiStack-root, .MuiBox-root');
      if (hasTabs) {
        while (block && block.parentElement && block.parentElement !== content && !block.parentElement.querySelector('.MuiTabs-root')) {
          block = block.parentElement;
        }
        if (!block || block.querySelector('.MuiTabs-root')) return;
      } else {
        if (!block || hasRxField(block)) return;
        const anthroForm = anchor.closest('form');
        while (block.parentElement && block.parentElement !== content) {
          const parent = block.parentElement;
          if (hasRxField(parent) || (anthroForm && parent.querySelectorAll('form').length > 1)) break;
          block = parent;
        }
        const hasImc = [...block.querySelectorAll('p, span, h6, h5, h4, .MuiTypography-root')]
          .some(el => !el.closest('.MuiFormControl-root, button') && /^imc\s*:/i.test(words(el)));
        const hasPeso = [...block.querySelectorAll('.MuiInputLabel-root')].some(l => /^peso\b/.test(fieldName(l)));
        const hasTalla = [...block.querySelectorAll('.MuiInputLabel-root')].some(l => /^talla\b/.test(fieldName(l)));
        if (!hasImc && !(hasPeso && hasTalla)) return;
      }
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
        const label = stripAccents(raw || '').toLowerCase();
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
  function createPatientDetails(formMarks) {
    const { select } = globalThis.HhrEloisaMap;
    const findNativeTraceButton = () => {
      const bar = document.querySelector(select.bar);
      if (!bar) return null;
      const marked = bar.querySelector('[data-hhr-bar-tool="trace"]');
      if (marked) return marked;
      for (const button of bar.querySelectorAll('button[aria-label]')) {
        const label = foldLower(button.getAttribute('aria-label') || '').replace(/\*/g, '').trim();
        if (label === 'trazabilidad del paciente') return button;
      }
      return null;
    };

    function syncPatientDetailsTrace(paper) {
      const nativeTrace = findNativeTraceButton();
      let actions = paper.querySelector(':scope > [data-hhr-detail-actions]');
      if (!nativeTrace) {
        actions?.remove();
        return;
      }
      if (!actions) {
        actions = document.createElement('div');
        actions.setAttribute('data-hhr-detail-actions', '');
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('data-hhr-detail-trace', '');
        button.textContent = 'Trazabilidad del paciente';
        button.addEventListener('click', () => {
          const target = findNativeTraceButton();
          if (!target || target.disabled) return;
          paper.querySelector(':scope > button.MuiIconButton-root')?.click();
          target.click();
        });
        actions.append(button);
        paper.append(actions);
      }
      const button = actions.querySelector('[data-hhr-detail-trace]');
      if (button) button.disabled = Boolean(nativeTrace.disabled);
    }

    function clearPatientDetailsActions(keepSet = null) {
      for (const actions of document.querySelectorAll('[data-hhr-detail-actions]')) {
        if (!keepSet || !keepSet.has(actions.parentElement)) actions.remove();
      }
    }

    // The green header opens a read-only MUI dialog with three groups of native label/value rows.
    function patientDetails(paper, activeDetails) {
      const content = paper.querySelector(select.signatureContent);
      if (!content) return;
      const headings = [...content.querySelectorAll(':scope > h6')];
      const names = [/^informaci[oó]n general$/i, /^informaci[oó]n de contacto$/i, /^informaci[oó]n de hospitalizaci[oó]n$/i];
      if (headings.length !== names.length || !headings.every((heading, i) => names[i].test(words(heading)))) return;
      const close = paper.querySelector(':scope > button.MuiIconButton-root');
      if (!close) return;
      activeDetails?.add(paper);
      formMarks.set(paper, 'data-hhr-patient-details', '');
      formMarks.set(paper, 'aria-label', 'Datos del paciente');
      formMarks.set(close, 'aria-label', 'Cerrar datos del paciente');
      const sections = ['general', 'contact', 'stay'];
      const phones = [];
      let section;
      for (const row of content.children) {
        if (headings.includes(row)) {
          section = sections[headings.indexOf(row)];
          const title = { general: 'Datos generales', contact: 'Contacto', stay: 'Hospitalización' }[section];
          formMarks.set(row, 'data-hhr-detail-title', title);
          formMarks.set(row, 'aria-label', title);
        }
        formMarks.set(row, 'data-hhr-detail-group', section);
        if (row.matches('.MuiStack-root') && row.children.length === 2 && words(row.firstElementChild).endsWith(':')) {
          const label = words(row.firstElementChild).replace(/:$/, '').toLocaleLowerCase('es');
          const value = words(row.lastElementChild);
          let field = '';
          if (section === 'general' && label === 'nombre' && value) {
            field = 'name';
            formMarks.set(row.lastElementChild, 'role', 'heading');
            formMarks.set(row.lastElementChild, 'aria-level', '2');
          }
          if (section === 'general' && /^(?:run|rut|pasaporte|identificación|identificador|documento de identidad)$/.test(label)) field = 'id';
          if (section === 'general' && label === 'edad') field = 'age';
          if (section === 'stay' && label === 'discapacidad') formMarks.set(row, 'data-hhr-detail-group', 'general');
          if (section === 'stay' && label === 'diagnóstico') field = 'diagnosis';
          if (section === 'stay' && /^(?:ubicación|cama)$/.test(label)) field = 'bed';
          if (section === 'contact' && /^teléfono (?:m[oó]vil|fijo)$/.test(label)) phones.push({ row, label, value });
          formMarks.set(row, 'data-hhr-detail-row', field);
        }
      }
      if (new Set(phones.map(phone => phone.label)).size === 2 && phones.every(phone => /^(?:sin información)?$/i.test(phone.value))) {
        phones.forEach(({ row }, index) => formMarks.set(row, 'data-hhr-detail-row', index ? 'hidden-phone' : 'empty-phones'));
      }
      syncPatientDetailsTrace(paper);
    }

    return Object.freeze({ patientDetails, clearPatientDetailsActions });
  }

  function createSignatureHelpers(signatureMarks, token) {
    const { select, barDiagnosisLabel } = globalThis.HhrEloisaMap;
    let nextId = 0;

    function signatureId(element) {
      const id = element.id || `hhr-signature-${token}-${++nextId}`;
      signatureMarks.set(element, 'id', id);
      return id;
    }

    function readSignatureGroup(group) {
      const [label, list] = group.children;
      if (group.children.length !== 2 || label.childElementCount) return;
      const modified = /^modificaste:?$/i.test(words(label));
      if (!modified && !/^mantuviste:?$/i.test(words(label))) return;
      const items = [...list.children];
      if (items.some(item => !item.matches('p') || item.childElementCount || !words(item)) || (!items.length && words(list))) return;
      return { group, label, list, modified, items };
    }

    // Keep the native items where possible. If Eloísa removes the reviewed rows during the
    // request, project just their labels onto its list slot, with a matching accessible name.
    function signatureGroup({ group, label, list, items, modified }, names = [], expanded) {
      const mark = signatureMarks.set;
      if (!names.length) {
        mark(group, 'data-hhr-signature', 'empty');
        return;
      }
      mark(group, 'data-hhr-signature', modified ? 'modified' : 'unchanged');
      mark(list, 'data-hhr-signature', 'list');
      const visible = new Set();
      for (const item of items) if (words(item) === names[visible.size]) visible.add(item);
      if (visible.size === names.length) {
        mark(list, 'role', 'list');
      } else {
        mark(list, 'data-hhr-signature-reviewed', names.join('\n'));
        mark(list, 'role', 'group');
        mark(list, 'aria-label', names.join('. '));
        visible.clear();
      }
      for (const item of items) {
        if (visible.has(item)) mark(item, 'role', 'listitem');
        else mark(item, 'data-hhr-signature-omitted', '');
      }
      if (modified) {
        mark(label, 'data-hhr-signature', 'label');
        return;
      }
      mark(label, 'data-hhr-signature', 'toggle');
      mark(label, 'role', 'button');
      mark(label, 'tabindex', '0');
      mark(label, 'aria-label', names.length === 1 ? '1 sección sin cambios' : `${names.length} secciones sin cambios`);
      mark(label, 'aria-expanded', String(expanded));
      mark(label, 'aria-controls', signatureId(list));
    }

    function patientContext() {
      const name = document.querySelector(select.barName);
      const patient = words(name);
      const label = barDiagnosisLabel(document);
      const value = label && name?.closest(select.barPatient)?.contains(label) ? words(label.nextElementSibling) : '';
      return { patient, diagnosis: value.replace(/^:\s*/, '').replace(/^[—–-]$/, '') };
    }

    function signatureContext(paper, title, date, { patient, diagnosis }) {
      if (!patient) return;
      const mark = signatureMarks.set;
      mark(title, 'data-hhr-signature-patient', patient);
      if (diagnosis) mark(date, 'data-hhr-signature-diagnosis', diagnosis);
      const existing = signatureMarks.original(paper, 'aria-description');
      const description = [existing, `Paciente ${patient}.`, diagnosis && `Diagnóstico ${diagnosis}.`].filter(Boolean).join(' ');
      mark(paper, 'aria-description', description);
    }

    function signatureActions(actions) {
      const mark = signatureMarks.set;
      mark(actions, 'data-hhr-signature', 'actions');
      // Its label changes to «Firmando» while the native action is disabled.
      mark(actions, 'aria-live', 'polite');
      for (const button of actions.querySelectorAll('button')) {
        const text = words(button);
        const busy = /^firmando\b/i.test(text);
        if (/^volver$/i.test(text)) {
          mark(button, 'data-hhr-confirm-action', 'back');
        } else if (button.matches('[type="submit"]') || /^firmar$/i.test(text) || busy) {
          mark(button, 'data-hhr-confirm-action', 'sign');
          if (busy) {
            mark(button, 'data-hhr-signature-busy', '');
            mark(button.querySelector('[role="progressbar"]'), 'aria-label', 'Firmando');
          }
        }
      }
    }

    function signatureParts(paper) {
      const title = paper?.querySelector(select.signatureTitle);
      const date = title?.nextElementSibling;
      if (!/^confirmar firma$/i.test(words(title)) || !/^fecha y hora:/i.test(words(date))) return;
      const content = paper.querySelector(select.signatureContent);
      if (!content) return;
      const actions = paper.querySelector(select.signatureActions);
      const groups = [...content.querySelectorAll(select.signatureGroup)].map(readSignatureGroup).filter(Boolean);
      return { title, date, content, actions, groups };
    }

    const sectionNames = groups =>
      Object.fromEntries(groups.map(({ modified, items }) => [modified ? 'modified' : 'unchanged', items.map(words)]));

    return Object.freeze({
      signatureId, signatureGroup, patientContext, signatureContext, signatureActions, signatureParts, sectionNames,
    });
  }

  const DRAFT_ERROR_ALERT_RE =
    /(?:error|fall[oó]|no se pudo|sin conexi[oó]n|502|503|504|tiempo de espera|sesi[oó]n|intente nuevamente)/i;
  const draftAgo = at => {
    const minutes = Math.max(1, Math.round((Date.now() - at) / 60000));
    return minutes < 60 ? 'hace ' + minutes + ' min' : 'hace ' + Math.round(minutes / 60) + ' h';
  };
  function writeDraftText(field, text) {
    field.dataset.hhrDraftApplying = '1';
    try {
      field.focus();
      try { field.setSelectionRange(0, field.value.length); } catch { /* Non-selectable input type. */ }
      const typed = document.execCommand?.('insertText', false, text);
      if (!typed || field.value !== text) {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
        field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } finally {
      delete field.dataset.hhrDraftApplying;
    }
  }
  function collectDraftEntries(container, prefix, filterFn, stepLabel, textSelector) {
    const foldKey = text => globalThis.HhrSharedUtils.plain(String(text || '').replace(/\*/g, ''));
    const seen = new Map();
    const entries = [];
    let index = 0;
    for (const field of container.querySelectorAll(textSelector)) {
      if (!filterFn(field)) continue;
      index += 1;
      const labelNode = field.labels?.[0] ||
        field.closest('.MuiFormControl-root')?.querySelector('.MuiInputLabel-root,.MuiFormLabel-root');
      const rawLabel = words(labelNode) || (field.getAttribute('aria-label') || '').trim() ||
        (field.placeholder || '').trim();
      const label = rawLabel.replace(/\s*\*\s*$/, '').replace(/:\s*$/, '').trim();
      const stableId = field.id && !/^:r|^mui-/i.test(field.id) ? 'id:' + field.id : '';
      const base = foldKey(rawLabel) || (field.name ? 'name:' + foldKey(field.name) : '') ||
        stableId || ('campo-' + index);
      const count = (seen.get(base) || 0) + 1;
      seen.set(base, count);
      const key = prefix + '::' + (count > 1 ? base + '#' + count : base);
      entries.push({ field, key, step: stepLabel, label });
    }
    return entries;
  }
  function createDraftOfferBar({ text, role = 'status', ariaLabel = '', dataset = null, buttons = [] }) {
    const bar = document.createElement('div');
    bar.className = 'hhr-draft-offer';
    bar.setAttribute('role', role);
    if (ariaLabel) bar.setAttribute('aria-label', ariaLabel);
    if (dataset) for (const [k, v] of Object.entries(dataset)) bar.dataset[k] = v;
    const said = document.createElement('span');
    said.textContent = text;
    bar.append(said);
    for (const [label, onClick] of buttons) {
      const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
      btn.addEventListener('click', () => onClick(bar, btn));
      bar.append(btn);
    }
    return bar;
  }
  function hasSaveFailureAlert(node) {
    if (!node || node.nodeType !== 1) return false;
    const sel = '[role="alert"],.MuiAlert-standardError,.MuiAlert-filledError';
    const alerts = node.matches?.(sel) ? [node] : [...(node.querySelectorAll?.(sel) || [])];
    return alerts.some(el => !el.closest('.hhr-draft-offer') && DRAFT_ERROR_ALERT_RE.test(words(el)));
  }

  globalThis.HhrFichaDialogParts = Object.freeze({
    savedSections, verifySignature, create, createPatientDetails, createSignatureHelpers,
    draftAgo, writeDraftText, collectDraftEntries, createDraftOfferBar, hasSaveFailureAlert,
    DANGER, PICKER_NODES, FORM_FIELDS, fieldName, count,
  });
})();
