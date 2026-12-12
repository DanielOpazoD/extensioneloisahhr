/** The nursing list owns the trigger, Eloísa owns all questions, totals and writes. */
(() => {
  'use strict';
  const dialogSelector = '[role="dialog"],dialog[open],.MuiDialog-paper';
  const question = '[role="combobox"],.MuiSelect-select[role="button"],select:not([aria-hidden="true"])';
  const words = el => (el?.textContent || '').trim().replace(/\s+/g, ' ');
  const heading = /^(?:CUDYR|CRD|CDR|categorizaci[oó]n (?:de )?riesgo[\s/–-]+(?:y )?dependencia)\b/i;

  function findDialog() {
    for (const candidate of document.querySelectorAll(dialogSelector)) {
      if (candidate.closest('dialog:not([open]),[hidden],[data-hhr-templates-ui],#hhr-prescription-print-modal')) continue;
      const title = candidate.querySelector('.MuiDialogTitle-root, [role="heading"], h1,h2,h3,h4,h5,h6') ||
        document.getElementById(candidate.getAttribute('aria-labelledby')) ||
        candidate.querySelector('.MuiTypography-root');
      if (heading.test(words(title)) || heading.test(candidate.getAttribute('aria-label') || '')) return candidate;
    }
    return null;
  }

  function common(first, last) {
    let node = first?.parentElement;
    while (node && !node.contains(last)) node = node.parentElement;
    return node;
  }
  function branch(root, node) {
    if (!node || node === root || !root?.contains(node)) return null;
    while (node.parentElement !== root) node = node.parentElement;
    return node;
  }

  // Accept both MUI Grid variants. Unknown layouts keep their own geometry.
  function markForm(dialog, marks) {
    const tag = (node, part) => marks.set(node, 'data-hhr-crd', part);
    const body = dialog.querySelector('.MuiDialogContent-root') || dialog.querySelector('form') || dialog;
    const fields = [...body.querySelectorAll(question)].filter(el => !el.closest('[hidden],.MuiDialogActions-root'));
    for (const control of fields) {
      const list = document.getElementById(control.getAttribute('aria-controls'));
      if (list?.matches('[role="listbox"]')) tag(list, 'options');
    }
    if (fields.length !== 14) return null;
    const pair = common(fields[0], fields[13]);
    const left = branch(pair, fields[0]), right = branch(pair, fields[6]);
    const separate = left && right && left !== right && fields.every((el, i) => (i < 6 ? left : right).contains(el));
    const flat = new Set(fields.map(el => branch(pair, el))).size === fields.length;
    const patientLabel = [...body.querySelectorAll('label,p,span,.MuiTypography-root,.MuiFormLabel-root')]
      .find(el => /^paciente\s*:?$/i.test(words(el)));
    const patient = patientLabel || [...body.querySelectorAll('input:disabled,input[readonly],textarea:disabled')]
      .find(el => !el.closest('.MuiDialogActions-root,.MuiSelect-root,[aria-hidden="true"]') &&
        (separate ? !left.contains(el) && !right.contains(el) : !pair.contains(el)));
    if (separate || flat) {
      const dependency = separate && common(fields[0], fields[5]);
      const risk = separate && common(fields[6], fields[13]);
      const boxes = fields.map((el, i) => branch(separate ? (i < 6 ? dependency : risk) : pair, el));
      if (new Set(boxes).size === 14 && boxes.every(box => box && !box.matches(question))) {
        tag(pair, separate ? 'pair' : 'flat');
        if (separate) { tag(dependency, 'dependency'); tag(risk, 'risk'); }
        boxes.forEach(box => tag(box, 'field'));
      }
    }
    if (!patient || (pair.contains(patient) && !separate && !flat)) return null;
    const group = common(fields[0], patient);
    const aside = branch(group, patient);
    if (!aside || aside.matches('input,textarea,label,p,span') || aside.querySelector(question) ||
        aside.closest('.MuiDialogActions-root') || aside.querySelector('.MuiDialogActions-root')) return null;
    tag(aside, 'patient');
    if (group !== pair && group !== dialog && group.tagName !== 'FORM' && group.children.length === 2) {
      tag(group, 'columns');
    } else if (group === pair && separate && group !== dialog && group.tagName !== 'FORM') tag(group, 'three');
    return aside;
  }

  const element = (name, text) => {
    const node = document.createElement(name);
    node.textContent = text;
    return node;
  };
  function showResult(panel, result) {
    const title = element('strong', 'Último CUDYR');
    panel.replaceChildren(title);
    if (result?.status === 'found') {
      const source = result.source === 'gestion_camas' ? 'Gestión de Camas' : 'Ficha Médica';
      title.append(element('b', result.category));
      panel.append(element('span', result.recordedAt || 'Fecha no informada'),
        element('span', result.author || 'Autor no informado'), element('small', source));
    } else {
      const text = result?.status === 'empty' ? 'Sin registros en este episodio' :
        result?.status === 'loading' ? 'Consultando…' : 'No se pudo verificar el último registro';
      panel.append(element('span', text));
    }
  }

  function create(readLast) {
    const marks = globalThis.HhrFichaMarks.owner('worklist-cudyr');
    let pending, current, listening = false;
    const episode = row => row?.querySelector('[data-hhr-worklist-episode]')?.dataset.hhrWorklistEpisode;
    const valid = context => context?.row?.isConnected && context.encId === episode(context.row);
    function remember(event) {
      pending = null;
      if (!event.isTrusted || event.target.closest(dialogSelector)) return;
      const cell = event.target.closest('td');
      if (!cell || cell.closest('[role="menu"],[role="listbox"]')) return;
      const table = cell.closest('table');
      if (!cell.hasAttribute('data-hhr-crd-cell') &&
          globalThis.HhrEloisaMap.columnIndex(table, /^(?:crd|cdr|cudyr)$/i) !== cell.cellIndex) return;
      const row = cell.closest('tr');
      const encId = episode(row);
      if (/^[1-9]\d{0,15}$/.test(encId)) pending = { row, encId, at:performance.now() };
    }
    function reset() {
      current?.panel?.remove();
      current = null;
      marks.clear();
    }
    function dispose() {
      if (listening) document.removeEventListener('click', remember, true);
      listening = false;
      pending = null;
      reset();
    }
    const refresh = (path, records) => {
      if (!globalThis.HhrEloisaMap.isWorklist(path) || !path.replace(/\/$/, '').endsWith('-nurse')) {
        if (listening) dispose();
        return;
      }
      if (!listening) {
        document.addEventListener('click', remember, true);
        listening = true;
      } else if (!current && records && !records.some(r =>
        r.target.closest?.(dialogSelector) || [...r.addedNodes].some(el => el.matches?.(dialogSelector) || el.querySelector?.(dialogSelector)))) return;
      const dialog = findDialog();
      if (current?.dialog !== dialog) {
        reset();
        if (!dialog) return;
        const context = valid(pending) && performance.now() - pending.at < 6000 ? pending : null;
        current = { dialog, context };
        pending = null;
      }
      if (!dialog) return;
      marks.begin();
      marks.set(dialog, 'data-hhr-cudyr', '');
      const host = markForm(dialog, marks);
      marks.end();
      const { context } = current;
      if (!host || !valid(context) || !readLast || (current.panel && current.panel.parentElement !== host)) {
        if (current.panel) { current.panel.remove(); current.context = null; }
        return;
      }
      if (current.panel) return;
      const panel = element('div', '');
      panel.className = 'hhr-crd-last';
      panel.setAttribute('role', 'status');
      panel.setAttribute('aria-atomic', 'true');
      current.panel = panel;
      showResult(panel, { status: 'loading' });
      host.prepend(panel);
      const finish = result => {
        if (current?.panel === panel && panel.isConnected && valid(context) && current.context === context) showResult(panel, result);
      };
      Promise.resolve().then(() => readLast(context.encId)).then(finish, () => finish(null));
    };
    return { refresh, dispose };
  }
  globalThis.HhrWorklistCudyr = Object.freeze({ create });
})();
