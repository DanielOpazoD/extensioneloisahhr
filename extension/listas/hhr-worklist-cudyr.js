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

  // The menu is a portal. MUI measured its unwrapped text before our styles applied.
  // Compensate for that offset without replacing its inline coordinates, focus or animation.
  function alignMenu(control, paper) {
    const anchor = control.closest('.MuiInputBase-root') || control;
    const put = (key, value) => {
      if (paper.style.getPropertyValue(key) !== value) paper.style.setProperty(key, value);
    };
    let minimum, measured, frame;
    const placement = () => [paper.style.left, paper.style.top, paper.style.minWidth].join('|');
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(align);
    };
    function align() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (!paper.isConnected || !anchor.isConnected) return;
      const box = anchor.getBoundingClientRect();
      if (!box.width) return;
      // MUI keeps the opening width as an inline minimum across zoom and resize.
      if (paper.style.minWidth && paper.style.minWidth !== '0px' && paper.offsetWidth > Math.ceil(box.width)) {
        minimum = paper.style.minWidth;
        paper.style.minWidth = '0px';
      }
      const fieldTop = anchor.closest('[data-hhr-crd="field"]')?.getBoundingClientRect().top ?? box.top;
      const content = body?.getBoundingClientRect();
      const up = fieldTop - Math.max(8, content?.top ?? 8) - 4;
      const down = Math.min(innerHeight - 8, content?.bottom ?? innerHeight - 8) - box.bottom - 4;
      put('--crd-width', box.width + 'px');
      put('--crd-space', Math.max(72, Math.floor(up), Math.floor(down)) + 'px');
      const height = paper.offsetHeight;
      const x = Math.max(8, Math.min(box.left, innerWidth - paper.offsetWidth - 8));
      const above = height > down && up > down;
      const y = Math.max(8, Math.min(above ? fieldTop - height - 4 : box.bottom + 4, innerHeight - height - 8));
      measured = placement();
      put('--crd-shift', (x - paper.offsetLeft) + 'px ' + (y - paper.offsetTop) + 'px');
    }
    const resized = new ResizeObserver(scroll);
    resized.observe(anchor);
    resized.observe(paper);
    const onMove = () => { if (placement() !== measured) align(); };
    const stopMove = globalThis.HhrDomObserverHub?.watchElement
      ? globalThis.HhrDomObserverHub.watchElement(paper, onMove, { attributes:true, attributeFilter:['style'] })
      : (() => { const m = new MutationObserver(onMove); m.observe(paper, { attributes:true, attributeFilter:['style'] }); return () => m.disconnect(); })();
    const body = anchor.closest('.MuiDialogContent-root');
    body?.addEventListener('scroll', scroll, { passive:true });
    window.addEventListener('resize', scroll);
    align();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resized.disconnect();
      stopMove();
      body?.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', scroll);
      if (minimum !== undefined && paper.style.minWidth === '0px') paper.style.minWidth = minimum;
      paper.style.removeProperty('--crd-space');
      paper.style.removeProperty('--crd-width');
      paper.style.removeProperty('--crd-shift');
    };
  }

  function markOptions(fields, marks, current) {
    let open;
    for (const control of fields) {
      const id = control.getAttribute('aria-controls');
      const list = id && document.getElementById(id);
      if (!list || !list.matches('[role="listbox"]')) continue;
      const paper = list.closest('.MuiMenu-paper,.MuiPopover-paper');
      if (paper) open = { control, list, paper };
      else marks.set(list, 'data-hhr-crd', 'options');
    }
    const last = current.menu;
    // aria-controls disappears before the closing transition finishes.
    if (!open && last?.list.isConnected && last.paper.contains(last.list) && fields.includes(last.control)) open = last;
    if (open) {
      if (!words(open.control).replace(/\u200b/g, '')) {
        marks.set(open.control.closest('.MuiFormControl-root')?.querySelector('.MuiInputLabel-root'), 'data-hhr-crd', 'prompt');
      }
      marks.set(open.list, 'data-hhr-crd', 'options');
      marks.set(open.paper, 'data-hhr-crd', 'popup');
    }
    if (last?.paper === open?.paper && last?.control === open?.control && last?.list === open?.list) return;
    last?.dispose();
    current.menu = open && { ...open, dispose:alignMenu(open.control, open.paper) };
  }

  // Accept both MUI Grid variants. Unknown layouts keep their own geometry.
  function markForm(dialog, marks, current) {
    const tag = (node, part) => marks.set(node, 'data-hhr-crd', part);
    const body = dialog.querySelector('.MuiDialogContent-root') || dialog.querySelector('form') || dialog;
    const fields = [...body.querySelectorAll(question)].filter(el => !el.closest('[hidden],.MuiDialogActions-root'));
    markOptions(fields, marks, current);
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
  const unavailableText = new Map([
    ['ficha', 'Eloísa no confirmó el acceso a esta hospitalización.'],
    ['session', 'Comprueba la sesión de Gestión de Camas para esta ficha.'],
    ['read', 'No se pudo leer Gestión de Camas.'],
    ['forbidden', 'Gestión de Camas no autorizó esta lectura.'],
    ['episode', 'Camas no confirmó un historial para este episodio.'],
    ['history', 'No se pudo determinar cuál es el último registro.'],
  ]);
  const authorPending = result => result?.status === 'found' && !result.author;
  function showResult(panel, result, retry) {
    const title = element('strong', 'Último CUDYR');
    panel.replaceChildren(title);
    if (result?.status === 'found') {
      const source = result.source === 'gestion_camas' ? 'Gestión de Camas' : 'Ficha Médica';
      title.append(element('b', result.category));
      panel.append(element('span', result.recordedAt || 'Fecha no informada'));
      if (result.author) {
        panel.append(element('span', result.author), element('small', source));
        return;
      }
      const detail = result.reason === 'newer' ? 'La ficha tiene un registro más reciente.' :
        result.reason === 'practitioner' ? 'Profesional sin confirmar en Camas.' :
        unavailableText.get(result.reason) || 'Profesional sin confirmar.';
      panel.append(element('small', source + ' · ' + detail));
    } else {
      const text = result?.status === 'empty' ? 'Sin registros en este episodio' :
        result?.status === 'loading' ? 'Consultando…' : unavailableText.get(result?.reason) || 'No se pudo verificar el último registro';
      panel.append(element('span', text));
      if (result?.status === 'empty' || result?.status === 'loading') return;
    }
    const actions = element('div', '');
    actions.className = 'hhr-crd-recovery';
    if (!result?.reason || ['session','read'].includes(result.reason)) {
      const link = element('a', 'Gestión de Camas');
      link.href = globalThis.HhrEloisaMap.bedListUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', 'Abrir Gestión de Camas en otra pestaña');
      actions.append(link);
    }
    const button = element('button', authorPending(result) ? 'Verificar profesional' : 'Reintentar');
    button.type = 'button';
    button.addEventListener('click', event => { if (event.isTrusted) retry(); });
    actions.append(button);
    panel.append(actions);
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
      current?.menu?.dispose();
      current?.stopRecovery?.();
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
    // The options can mount outside the dialog. Keep watching that portal and the original episode,
    // but do not reclassify fourteen questions for an unrelated header or toolbar update.
    const needsRefresh = records => {
      if (!records) return true;
      const scope = current ? dialogSelector + ',[role="listbox"]' : dialogSelector;
      if (current && (!current.dialog.isConnected || current.dialog.closest('[hidden],dialog:not([open])') ||
          (current.context && !valid(current.context)) || (current.menu && !current.menu.list.isConnected))) return true;
      return records.some(({ target, addedNodes, attributeName }) => {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        if (element?.closest(scope) || (attributeName === 'hidden' && element?.querySelector(scope))) return true;
        for (const node of addedNodes) if (node.matches?.(scope) || node.querySelector?.(scope)) return true;
        return false;
      });
    };
    const refresh = (path, records) => {
      if (!globalThis.HhrEloisaMap.isWorklist(path) || !path.replace(/\/$/, '').endsWith('-nurse')) {
        if (listening) dispose();
        return;
      }
      if (!listening) {
        document.addEventListener('click', remember, true);
        listening = true;
      } else if (!needsRefresh(records)) return;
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
      const host = markForm(dialog, marks, current);
      marks.end();
      const { context } = current;
      if (!host || !valid(context) || !readLast || (current.panel && current.panel.parentElement !== host)) {
        if (current.panel) { current.stopRecovery?.(); current.panel.remove(); current.context = null; }
        return;
      }
      if (current.panel) return;
      const panel = element('div', '');
      panel.className = 'hhr-crd-last';
      panel.setAttribute('role', 'status');
      panel.setAttribute('aria-atomic', 'true');
      current.panel = panel;
      host.prepend(panel);
      const attached = () => current?.panel === panel && panel.isConnected && valid(context) && current.context === context;
      // A return to the tab and a Camas connection can arrive together. Only a failed
      // reading is retried. The native form and its selections stay in place.
      let waiting = false, reading = false, readyDuringRead = false;
      const recover = () => {
        if (document.hidden) return;
        if (reading) readyDuringRead = true;
        else if (waiting) void load(true);
      };
      current.camasReady = recover;
      const events = new AbortController();
      current.stopRecovery = () => events.abort();
      window.addEventListener('focus', recover, { signal:events.signal });
      document.addEventListener('visibilitychange', recover, { signal:events.signal });
      const load = async (refresh = false) => {
        if (!attached() || reading) return;
        reading = true;
        waiting = false;
        readyDuringRead = false;
        if (panel.contains(document.activeElement)) panel.focus({ preventScroll:true });
        const verify = panel.querySelector('button');
        if (verify && panel.querySelector('strong b')) {
          verify.disabled = true;
          verify.textContent = 'Verificando…';
        } else showResult(panel, { status:'loading' });
        let result;
        try { result = await readLast(context.encId, refresh); } catch { /* Keep the native questions usable. */ }
        reading = false;
        if (!attached()) return;
        waiting = result?.reason !== 'forbidden' && (authorPending(result) || !['found','empty'].includes(result?.status));
        showResult(panel, result, () => load(true));
        // Ficha can supply a category while Camas is still reconnecting. Recheck once, never poll.
        if (!refresh && !document.hidden && waiting && (readyDuringRead ||
            (authorPending(result) && ['session', 'read'].includes(result.reason)))) return load(true);
      };
      panel.tabIndex = -1;
      void load();
    };
    return { refresh, dispose, camasReady: () => current?.camasReady?.() };
  }
  globalThis.HhrWorklistCudyr = Object.freeze({ create });
})();
