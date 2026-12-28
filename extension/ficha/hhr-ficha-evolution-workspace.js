/* Keep Eloísa's editor, handlers and focus trap. Only the extension's own laboratory panel changes parent. */
(() => {
  'use strict';
  const { select, episodeOf } = globalThis.HhrEloisaMap;
  const titles = /^(?:(?:nueva|agregar|registrar|editar|enmendar) )?(?:evolucion|valoracion)(?: clinica| medica| de enfermeria)?$/;
  const episodes = new WeakMap();

  function editor(paper, episode, currentField) {
    if (!paper.parentElement?.matches('.MuiDialog-container') || paper.querySelector('[aria-label="minimize-form"]:disabled') ||
        paper.matches('.MuiDialog-paperFullScreen,[data-hhr-plan-dialog],[data-hhr-discharge]') ||
        paper.closest('[hidden],.MuiModal-hidden,[data-hhr-templates-ui]')) return;
    if (!titles.test(globalThis.HhrChecklistEvolution.dialogTitle(paper))) return;
    // Only the existing editor keeps its layout while Eloísa locks it during a save.
    const fields = [...paper.querySelectorAll(select.dialogText)].filter(field =>
      field === currentField || !field.matches('[readonly],:disabled'));
    // Eloísa first mounts a fixed frame with a skeleton. Claim its position before the field arrives.
    const loading = !fields.length && paper.matches('.custom-dialog-paper') &&
      paper.querySelector('.MuiDialogContent-root .MuiSkeleton-root');
    if (!loading && (!paper.matches('[data-hhr-form-dialog]') || fields.length !== 1 || !fields[0].getClientRects().length)) return;
    // A delayed unmount during navigation must never show the next patient's results in the previous note.
    if (!episodes.has(paper)) episodes.set(paper, episode);
    if (episodes.get(paper) === episode) return { field:fields[0] };
  }

  // MUI may reapply overflow:hidden as it measures a growing textarea. With a fixed writing area
  // that would make the start of a long note unreachable with the wheel.
  function keepScrollable(field) {
    let previous;
    const sync = () => {
      if (field.style.overflowY !== 'hidden') return;
      previous = field.style.overflowY;
      field.style.overflowY = 'auto';
    };
    sync();
    const stop = globalThis.HhrDomObserverHub?.watchElement
      ? globalThis.HhrDomObserverHub.watchElement(field, sync, { attributes:true, attributeFilter:['style'] })
      : (() => { const o = new MutationObserver(sync); o.observe(field, { attributes:true, attributeFilter:['style'] }); return () => o.disconnect(); })();
    return () => {
      stop();
      if (previous && field.style.overflowY === 'auto') field.style.overflowY = previous;
    };
  }

  // Eloísa can redraw the tools without replacing the textarea. Reuse the form observer and
  // leave unrelated actions (including submit, scales and validation errors) in place.
  function quietTemplateTools(host, next) {
    if (!host.querySelector('.hhr-writing-templates')) return;
    // MUI labels the tooltip wrapper, even when the button itself says only "more".
    const label = node => {
      const own = node.getAttribute('aria-label') || node.title || node.textContent.trim();
      const tooltip = node.parentElement?.matches('span[aria-label]') && node.parentElement.getAttribute('aria-label');
      return (tooltip && (!own || own === 'more') ? tooltip : own).trim();
    };
    const buttons = host.querySelectorAll('button:not([type="submit"],.hhr-writing-templates)');
    const hide = node => { next.add(node); };
    const named = node => /\bplantillas?\b/i.test(label(node));
    const seen = new Set();
    for (const button of buttons) {
      const group = button.closest('.MuiStack-root,[role="toolbar"]');
      if (named(button)) hide(button);
      if (!group || group === host || seen.has(group) || group.querySelector('input,textarea,select,[type="submit"],.hhr-writing-templates')) continue;
      seen.add(group);
      const icons = [...group.querySelectorAll('button')];
      if (icons.length > 3 || !icons.every(node => node.matches('.MuiIconButton-root'))) continue;
      const opener = icons[0];
      const templateActions = icons.map(label).join('|').toLowerCase() === 'ver plantillas|crear plantilla|descartar cambios';
      // Production MUI may strip both data-testid and the tooltip (Assignment icon).
      if (!named(opener) && (label(opener) || !opener.querySelector(
        '[data-testid^="Assignment"],[data-testid^="ContentPaste"],path[d^="M19 3h-4.18"]'))) continue;
      for (const icon of icons) {
        if (templateActions || icon === opener || named(icon) || /^(editar|eliminar|borrar)$/i.test(label(icon)) ||
            (!label(icon) && icons.length === 3)) hide(icon);
      }
      if (icons.every(icon => next.has(icon)) &&
          !group.querySelector('a,[role="button"],[role="switch"],[role="alert"],p')) hide(group);
    }
  }

  const LENGTH_HINT_RE = /^(?:\d[\d. ,]*\/\s*8[. ,]?000|Debe tener al menos 5 caracteres\.?)$/i;
  function quietWritingExtras(field) {
    const host = field.closest('form') || field.closest('.MuiDialogContent-root');
    if (!host) return;
    let raf = 0;
    const syncAttr = (next, attr) => {
      for (const n of host.querySelectorAll(`[${attr}]`)) if (!next.has(n)) n.removeAttribute(attr);
      for (const n of next) if (!n.hasAttribute(attr)) n.setAttribute(attr, '');
    };
    const clear = () => {
      for (const n of host.querySelectorAll('[data-hhr-length-hint],[data-hhr-native-templates]')) {
        n.removeAttribute('data-hhr-length-hint');
        n.removeAttribute('data-hhr-native-templates');
      }
    };
    function update() {
      raf = 0;
      const nextTemplates = new Set(), nextHints = new Set();
      quietTemplateTools(host, nextTemplates);
      for (const node of host.querySelectorAll('.MuiFormHelperText-root, p, span, div')) {
        if ((node.childElementCount && !node.matches('p,.MuiFormHelperText-root')) || node.closest('button,[role="button"]')) continue;
        if (LENGTH_HINT_RE.test(node.textContent.trim().replace(/\s+/g, ' '))) nextHints.add(node);
      }
      syncAttr(nextTemplates, 'data-hhr-native-templates');
      syncAttr(nextHints, 'data-hhr-length-hint');
    }
    const observer = new MutationObserver(records => {
      const onlyKnown = records.every(r => r.type === 'characterData' && r.target.parentElement?.hasAttribute('data-hhr-length-hint') &&
        LENGTH_HINT_RE.test(r.target.parentElement.textContent.trim().replace(/\s+/g, ' ')));
      if (!onlyKnown && !raf) raf = window.requestAnimationFrame(update);
    });
    observer.observe(host, { childList:true, characterData:true, subtree:true,
      attributes:true, attributeFilter:['aria-label','title','data-testid'] });
    update();
    return () => { window.cancelAnimationFrame(raf); observer.disconnect(); clear(); };
  }

  const keys = new Map([['SatO₂','SatO2'], ['T° ax.','Tax'], ['T°','T'], ['Sup. Oxígeno','O2'], ['Suplemento de oxígeno','O2']]);
  const normalize = value => String(value).replace(',','.').replace(/\s+/g,'').toLowerCase();
  const withoutUnit = value => value.replace(/(mmhg|lpm|rpm|mg\/dl|%|°c)$/,'');
  function stamp(age, update, record, value, unit, singleNewest) {
    const source = age?.closest('[data-hhr-vital-source]')?.dataset.hhrVitalSource || age?.title || '';
    const time = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.exec(source)?.[0].padStart(5,'0');
    const date = /\b(\d{2})[-/](\d{2})[-/](\d{4}|\d{2})\b/.exec(source);
    const day = date && [date[1], date[2], date[3].padStart(4,'20')].join('-');
    const format = (day, clock) => day.replaceAll('/','-') + ', ' + clock;
    if (day && !globalThis.HhrFichaLabModel.validVitalDay(day)) return 'Fecha y hora sin confirmar';
    if (time && day) return format(day,time);
    const older = age?.hasAttribute('data-hhr-vital-older');
    const current = update && format(update.date,update.time);
    const recent = !older && (age?.hasAttribute('data-hhr-vital-shared') || singleNewest);
    // The history is already limited to the latest entry per sign in this encounter.
    // Never search backwards for a repeated value or attach the update time to an older measurement.
    if (record?.day && record.time && (!time || time === record.time) && (!day || day === record.day)) {
      const raw = normalize(record.value), visible = normalize(value + unit);
      const same = raw === visible || ((raw === withoutUnit(raw) || visible === withoutUnit(visible)) && withoutUnit(raw) === withoutUnit(visible));
      const at = format(record.day,record.time);
      if (same && !(older && at === current) && !(recent && current && at !== current)) return at;
    }
    if (!record && current && recent &&
        (!time || time === update.time) && (!day || day === update.date.replaceAll('/','-'))) return current;
    return time ? 'Fecha sin confirmar, ' + time : 'Fecha y hora sin confirmar';
  }

  // Read only measurements marked by the summary, never observations, the author or another episode.
  function measurements(card, records) {
    if (!card?.isConnected || card.closest('[hidden],[inert]')) return [];
    const heading = card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-subheader');
    const update = heading && globalThis.HhrFichaReadingLabels.readStamp(heading.textContent);
    const rows = [];
    const ages = card.querySelectorAll('[data-hhr-reading="vital-time"]');
    const tiles = card.querySelectorAll('[data-hhr-reading="vital-tile"]');
    const single = ages.length === tiles.length && [...ages].filter(age => !age.hasAttribute('data-hhr-vital-older')).length === 1;
    for (const tile of tiles) {
      const part = name => tile.querySelector('[data-hhr-reading="vital-' + name + '"]');
      const title = part('label');
      const value = part('value')?.textContent.trim().replace(/\s*\/\s*/g, '/');
      if (!title || !value || tile.closest('[hidden]') || !tile.getClientRects().length) continue;
      const label = title.querySelector('[data-hhr-vital-short]') || title;
      const raw = [...label.childNodes].filter(n => !n.matches?.('.MuiBox-root')).map(n => n.textContent).join('').trim();
      const unit = title.querySelector('.MuiBox-root')?.textContent.trim() || '';
      const name = label.dataset.hhrVitalShort || raw;
      if (!name || !/^[−+<>≤≥-]?\s*\d/.test(value)) continue;
      const rawPam = part('pam')?.textContent.trim().replace(/^pam\s*:?\s*/i,'');
      const pam = rawPam && 'PAM ' + (/^\d+(?:[.,]\d+)?$/.test(rawPam) ? Math.round(Number(rawPam.replace(',','.'))) : rawPam);
      const age = part('time');
      const sign = globalThis.HhrFichaVitalStrip.identify(raw);
      // Styling a combined insulin/quadrant tile must not add it to the automatic copy.
      if (sign?.skipNativeCopy && !tile.closest('[data-hhr-vitals-rescued]')) continue;
      const key = keys.get(name) || keys.get(sign?.label) || sign?.label || name;
      const meta = stamp(age, update, records.get(key), value, unit, single && !!age);
      const reading = [value,unit,pam].filter(Boolean).join(' ');
      rows.push({ key, name, reading, meta, text:name + ' ' + reading });
    }
    return rows;
  }

  // Only HHR's measurements live in this shadow tree. The native editor, picker and
  // clipboard preview stay in the dialog's focus boundary. No page registry or observer.
  function vitalGrid(el, omitted, onChange) {
    const host = el('div', '', 'hhr-sv-groups');
    let root;
    try { root = host.attachShadow({mode:'open'}); }
    catch { root = host; }
    const body = el('div','','hhr-sv-body');
    root.append(el('style', `
      .hhr-sv-body {
        .hhr-sv-set { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 16px; margin-block:4px 0; }
        .hhr-sv-stamp {
          grid-column:1/-1; margin-block:2px; padding:2px 8px; font:var(--hhr-ficha-font-caption); color:var(--hhr-ficha-action);
          background:var(--hhr-ficha-band); border-radius:var(--hhr-ficha-radius-small);
          &.hhr-sv-undated { color:var(--hhr-ficha-ink-soft); background:var(--hhr-ficha-rail); }
        }
        label {
          display:flex; gap:6px; align-items:center; box-sizing:border-box; min-block-size:var(--hhr-ficha-control-small); padding:0 4px;
          cursor:pointer; color:var(--hhr-ficha-ink-soft); overflow-wrap:anywhere; border-block-start:1px solid var(--hhr-ficha-line-soft);
          &:hover, &:focus-within { background:var(--hhr-ficha-action-hover); }
          input {
            appearance:none; flex:none; margin:0; inline-size:14px; block-size:14px; cursor:pointer; display:grid; place-items:center;
            border:1.5px solid var(--hhr-ficha-button-line); border-radius:var(--hhr-ficha-radius-small); background:var(--hhr-ficha-surface);
            &:checked { border-color:var(--hhr-ficha-accent); background:var(--hhr-ficha-action-hover); }
            &:checked::after {
              content:""; inline-size:10px; block-size:10px; background:var(--hhr-ficha-action);
              mask:var(--hhr-icon-check) center / contain no-repeat;
            }
            &:focus-visible { outline:2px solid var(--hhr-ficha-focus); outline-offset:1px; }
            &:not(:checked) ~ :is(span,strong) { opacity:.46; }
          }
          > span { flex-shrink:0; max-width:65%; }
          strong { margin-inline-start:auto; text-align:end; color:var(--hhr-ficha-ink); font:var(--hhr-ficha-font-action); text-wrap:balance; }
        }
      }
    `), body);
    const cells = [];
    const clear = () => { cells.length = 0; body.replaceChildren(); };
    function render(rows, dated, empty) {
      if (!rows.length) { clear(); body.append(el('span', empty)); return; }
      // A new date can have the same keys. Reuse controls, never their clinical values.
      const rebuild = rows.length !== cells.length || rows.some(({key,meta}, i) =>
        key !== cells[i].key || (dated ? meta : null) !== cells[i].stamp);
      if (rebuild) {
        clear();
        const groups = new Map();
        for (const {key,meta} of rows) {
          const stamp = dated ? meta : null;
          if (!groups.has(stamp)) {
            const group = el('div','','hhr-sv-set');
            if (stamp) {
              const title = el('div',stamp,'hhr-sv-stamp');
              if (stamp.includes('sin confirmar')) title.classList.add('hhr-sv-undated');
              group.append(title);
            }
            body.append(group);
            groups.set(stamp,group);
          }
          const label = el('label'), input = el('input'), name = el('span'), value = el('strong');
          input.type = 'checkbox';
          input.addEventListener('change', () => onChange(key,input.checked));
          label.append(input,name,value);
          groups.get(stamp).append(label);
          cells.push({key,stamp,input,name,value});
        }
      }
      rows.forEach(({key,name,reading},i) => {
        const cell = cells[i];
        const checked = !omitted.has(key);
        if (cell.input.checked !== checked) cell.input.checked = checked;
        if (cell.name.textContent !== name) cell.name.textContent = name;
        if (cell.value.textContent !== reading) cell.value.textContent = reading;
      });
    }
    return {host,render,clear};
  }

  // Accept the worker's ordered, unambiguous controls as a unit. A broken response
  // must not leave a previous date or a partially updated selection available to copy.
  function verifiedControls(result, episode) {
    if (result?.ok !== true || result.error || result.errorCode || String(result.encId) !== episode ||
        !Array.isArray(result.controls)) return false;
    let previous = Infinity;
    const text = value => typeof value === 'string' && value.trim();
    for (const row of result.controls) {
      if (!Number.isSafeInteger(row?.instant) || row.instant >= previous ||
          !globalThis.HhrFichaLabModel.validVitalDay(row.day) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time) ||
          !Array.isArray(row.values) || !row.values.length) return false;
      previous = row.instant;
      const seen = new Set();
      for (const item of row.values) {
        if (!text(item?.key) || seen.has(item.key) || !text(item.label) || !text(item.value) ||
            (item.pam != null && !Number.isFinite(item.pam))) return false;
        seen.add(item.key);
      }
    }
    return true;
  }

  function vitalPanel({ readVitals, analysis, el, button, reference }, episode, getCard, current, resume, getField) {
    const panel = el('div', '', 'hhr-vitals-copy');
    const heading = el('div', '', 'hhr-sv-head');
    const picker = el('select');
    picker.setAttribute('aria-label','Fecha y hora del control de signos vitales');
    const notice = el('div','','hhr-sv-notice');
    const details = el('details');
    const preview = el('textarea');
    preview.readOnly = true;
    preview.setAttribute('aria-label', 'Signos para copiar');
    details.append(el('summary','Vista previa'), preview);
    const status = el('span');
    status.setAttribute('role','status');
    const records = new Map(), omitted = new Set();
    const grid = vitalGrid(el, omitted, (key,checked) => {
      if (checked) omitted.delete(key);
      else omitted.add(key);
      update();
    });
    const selectAll = button('Limpiar', () => {
      if (omitted.size) omitted.clear();
      else for (const row of rows) omitted.add(row.key);
      render();
    });
    let closeReader;
    const history = button('Historial',() => {
      const field = getField(), ticket = revision;
      if (!live() || !field || loading || failure || !controls.length) return;
      closeReader?.();
      closeReader = globalThis.HhrFichaVitalHistory?.open(panel.parentElement,controls,field,
        () => live() && ticket === revision && field === getField() && !loading && !failure);
    },'Historial de signos vitales');
    const averages = button('Promedios', analysis);
    averages.className = 'hhr-sv-link';
    history.className = 'hhr-sv-link';
    const copy = button('Copiar', copySelection, 'Copiar signos vitales');
    copy.className = 'hhr-copy-signs';
    heading.append(el('strong','Signos vitales'), history, averages, copy);
    const foot = el('div', '', 'hhr-sv-actions');
    foot.append(status,selectAll);
    const footer = el('div', '', 'hhr-sv-footer');
    footer.append(details, foot);
    panel.append(heading,picker,notice,grid.host,footer);
    const live = () => current() && panel.isConnected && !document.hidden;
    let rows = [], signature, loading = true, summary = [], controls = [], selectedId = '', older, failure;
    let automatic = true, horizon = 14, revision = 0;
    const options = new Map();
    const dateOrder = meta => meta.slice(0,10).split('-').reverse().join('') + meta.slice(12);
    function choose() {
      options.clear();
      for (const {instant,day,time,values} of controls) {
        const meta = day + ', ' + time;
        const entries = values.map(({key,label,value,pam}) => {
          const name = label === 'O₂' ? 'Sup. Oxígeno' : label;
          const reading = value.replace(/^(\d+)\.(\d+)(?=\s|%|$)/,'$1,$2') + (Number.isFinite(pam) ? ' PAM ' + pam : '');
          return {key, name, reading, meta, text:name + ' ' + reading};
        });
        options.set(String(instant), { meta, entries });
      }
      // Keep a newer native control selectable even if the history is late or unavailable.
      const dated = summary.filter(row => /^\d{2}-\d{2}-\d{4}, \d{2}:\d{2}$/.test(row.meta));
      const reported = new Set([...options.values()].map(item => item.meta));
      for (const row of dated) {
        if (reported.has(row.meta)) continue;
        if (!options.has(row.meta)) options.set(row.meta,{meta:row.meta, entries:[]});
        options.get(row.meta).entries.push(row);
      }
      // The worker already orders instants, including a repeated wall hour during a clock change.
      const ordered = [...options].sort(([a,left],[b,right]) =>
        /^\d+$/.test(a) && /^\d+$/.test(b) ? Number(b) - Number(a) : dateOrder(right.meta).localeCompare(dateOrder(left.meta)));
      const latest = ordered[0]?.[0];
      if (automatic) selectedId = latest || 'summary';
      const add = (id,text) => {
        const option = el('option',text);
        option.value = id;
        picker.append(option);
      };
      picker.replaceChildren();
      if (!automatic && selectedId !== 'summary' && !options.has(selectedId)) {
        add(selectedId, 'Control sin verificar · selecciona otra fecha');
      }
      if (summary.length) add('summary','Último valor de cada signo');
      const occurrences = new Map();
      for (const [id,{meta,entries}] of ordered) {
        const n = (occurrences.get(meta) || 0) + 1;
        occurrences.set(meta,n);
        const caption = entries.length === 1 ? ' · ' + entries[0].name : '';
        const suffix = id === latest && !failure && !loading ? ' · Más reciente' : n > 1 ? ' · Control ' + n : '';
        add(id,meta + caption + suffix);
      }
      if (older) add('older','Buscar controles de los últimos ' + older + ' días…');
      picker.hidden = !picker.length;
      picker.disabled = loading;
      history.disabled = loading || !!failure || !controls.length;
      picker.value = selectedId;
      notice.replaceChildren();
      if (failure) notice.append(el('span','No se pudo verificar el historial. '),button('Reintentar',() => load(failure)));
      showSelection();
    }
    function showSelection() {
      rows = selectedId === 'summary' ? summary : options.get(selectedId)?.entries || [];
      for (const key of omitted) if (!rows.some(row => row.key === key)) omitted.delete(key);
      render();
    }
    picker.addEventListener('change', () => {
      if (!live() || loading) return;
      if (picker.value === 'older') {
        picker.value = selectedId;
        void load(older);
        return;
      }
      automatic = false;
      selectedId = picker.value;
      omitted.clear();
      showSelection();
    });
    function update() {
      const selected = rows.filter(row => !omitted.has(row.key));
      preview.value = globalThis.HhrFichaLabModel.vitalText(selected);
      selectAll.textContent = omitted.size ? 'Seleccionar todos' : 'Limpiar';
      selectAll.title = selectAll.textContent;
      selectAll.setAttribute('aria-label', selectAll.title);
      copy.disabled = !selected.length || loading;
      status.textContent = loading ? 'Verificando fechas…' : globalThis.HhrFichaLabModel.vitalSelection(selected,rows.length);
    }
    function render() {
      foot.hidden = details.hidden = !rows.length;
      grid.render(rows, selectedId === 'summary', loading ? 'Consultando mediciones…' : 'Sin mediciones disponibles.');
      if (!rows.length) {
        preview.value = '';
        copy.disabled = true;
        return;
      }
      update();
    }
    function refresh() {
      if (!current() || !panel.isConnected) return;
      if (loading) return false;
      const next = measurements(getCard(), records);
      const id = JSON.stringify([loading,next]);
      if (id === signature) return false;
      signature = id;
      summary = next;
      choose();
      return true;
    }
    async function copySelection() {
      if (!live() || loading) return;
      if (refresh()) {
        status.textContent = 'Cambió el resumen. Revisa los valores.';
        return;
      }
      const text = globalThis.HhrFichaLabModel.vitalText(rows.filter(row => !omitted.has(row.key)));
      if (!text || text !== preview.value) return update();
      copy.disabled = true;
      try {
        await globalThis.HhrSharedUtils.copyText(text, { fallbackArea:preview });
        if (live() && text === preview.value) {
          status.textContent = 'Copiado al portapapeles';
          resume();
        }
      } catch {
        if (!live() || text !== preview.value) return;
        details.open = true;
        preview.focus();
        preview.select();
        status.textContent = 'Usa ⌘C o Ctrl+C';
      } finally {
        if (live()) copy.disabled = !preview.value;
      }
    }
    let interrupted;
    async function load(days = horizon, retrying = false) {
      closeReader?.();
      history.disabled = true;
      const ticket = ++revision;
      loading = true; failure = interrupted = signature = null;
      picker.disabled = true;
      update();
      const result = await globalThis.HhrFichaEvolutionReferences.boundedRead(() => readVitals(episode,days));
      if (ticket !== revision || !live()) return;
      records.clear(); controls = []; older = null;
      if (verifiedControls(result, episode)) {
        horizon = days;
        controls = result.controls;
        older = result.older;
        for (const { day, time, values } of controls) {
          for (const { key, value } of values) if (!records.has(key)) records.set(key,{value,day,time});
        }
      } else {
        failure = days;
        if (!retrying && navigator.onLine === false) interrupted = days;
      }
      loading = false;
      refresh();
    }
    function revalidate(visible) {
      interrupted = null;
      if (visible) return load();
      closeReader?.();
      history.disabled = true;
      revision++;
      loading = true;
      records.clear(); controls = []; options.clear();
      rows = [];
      picker.replaceChildren();
      grid.clear();
      update();
    }
    return { panel, load, revalidate, refresh, update, reconnect:() => interrupted && live() && load(interrupted,true) };
  }

  // Bind the preview to the exact draft. Never replace a selection or submit the form.
  function prepareDraft(field, current) {
    const before = field.value, start = field.selectionStart, caret = field.selectionEnd;
    const left = before.slice(0, caret), right = before.slice(caret);
    const valid = () => current() && !document.hidden && field.isConnected && !field.disabled && !field.readOnly &&
      !field.closest('[hidden],[inert],[aria-hidden="true"]') && field.getClientRects().length &&
      field.value === before && field.selectionStart === start && field.selectionEnd === caret;
    const changed = 'Revisa el borrador y vuelve a abrir la vista previa.';
    return function insert(text, dismiss, onWritten) {
      if (!valid() || !text?.trim()) return changed;
      const addition = (left && !left.endsWith('\n') ? '\n' : '') + text + (right && !right.startsWith('\n') ? '\n' : '');
      if (field.maxLength >= 0 && before.length + addition.length > field.maxLength) return 'El texto supera el límite del borrador.';
      dismiss?.();
      field.focus({preventScroll:true});
      if (!valid() || document.activeElement !== field) return changed;
      field.setSelectionRange(caret,caret);
      if (!document.execCommand('insertText',false,addition) && field.value === before) {
        if (!current() || document.activeElement !== field || !field.isConnected || field.disabled || field.readOnly) return changed;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,left + addition + right);
        field.setSelectionRange(caret+addition.length,caret+addition.length);
        field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:addition}));
      }
      const after = left + addition + right;
      if (field.value !== after) return 'Comprueba el texto en Evolución.';
      // Undo exactly this insertion, never a later keystroke or an unrelated browser edit.
      onWritten?.(() => {
        if (!current() || field.value !== after) return changed;
        field.focus({preventScroll:true});
        if (!current() || document.activeElement !== field || field.value !== after) return changed;
        field.setSelectionRange(caret,caret + addition.length);
        if (!document.execCommand('delete') && field.value === after && current()) {
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,before);
          field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
        }
        if (field.value !== before) return 'Comprueba el texto en Evolución.';
        field.setSelectionRange(start,caret);
      });
    };
  }

  function create(card, box, episode, close, options) {
    const marks = globalThis.HhrFichaMarks.owner('evolution-writing');
    let active;
    const main = card.closest('main');
    const current = () => episodeOf(location) === episode && main?.isConnected;
    const activeField = () => current() && active?.rail.isConnected && active?.field &&
      editor(active.paper,episode)?.field === active.field ? active.field : null;
    const resume = () => {
      if (current() && active?.field?.isConnected && !active.root.closest('[aria-hidden="true"],[inert]')) {
        active.field.focus({ preventScroll:true });
      }
    };
    function escape(event) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      const back = active?.rail.querySelector(':scope > .hhr-checklist-dialog[open] header button');
      if (back) { event.stopPropagation(); event.preventDefault(); return back.click(); }
      // Native lab dialogs (including the PDF viewer) handle Escape themselves.
      if (event.target.closest('dialog[open]')) { event.stopPropagation(); return; }
      if (active?.rail.hidden || !active?.rail.querySelector('section.hhr-labs-dialog')) return;
      event.stopPropagation();
      event.preventDefault();
      const list = active.rail.querySelector('.hhr-note-return');
      if (list) return list.click();
      close();
      resume();
    }
    function place() {
      if (!active || !current() || !active.paper.isConnected) return;
      const { root, paper, field } = active;
      if (!field?.isConnected) return;
      const set = (key, value) => {
        const px = Math.round(value) + 'px';
        if (root.style.getPropertyValue(key) !== px) root.style.setProperty(key, px);
      };
      // Reserve the actual header, native actions and any extra fields (including a draft offer).
      const content = field.closest('.MuiDialogContent-root') || paper;
      const form = field.closest('form');
      const body = form && content.contains(form) ? form : content;
      const style = getComputedStyle(content);
      const room = content.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const used = body === content
        ? content.lastElementChild.getBoundingClientRect().bottom - content.getBoundingClientRect().top + content.scrollTop - parseFloat(style.paddingTop)
        : body.offsetHeight;
      set('--hhr-write-text', Math.max(128, room - used + field.offsetHeight - 2));
    }
    function insertDraft() {
      const field = activeField();
      if (!field) return null;
      const valid = () => activeField() === field && !document.hidden && !active.root.closest('[hidden],[inert],[aria-hidden="true"]');
      const insert = prepareDraft(field, valid);
      return {
        apply(text, onEdited) {
          let undo = null;
          const error = insert(text, null, revert => { undo = revert; });
          if (error) return { error };
          const onInput = () => { field.removeEventListener('input', onInput); onEdited?.(); };
          field.addEventListener('input', onInput, { once: true });
          const cleanup = () => field.removeEventListener('input', onInput);
          return { undo: () => { cleanup(); return undo?.(); }, cleanup };
        },
      };
    }
    // The preview lives only for this open panel. Do not keep drafts in storage or in a detached listener.
    function draftAction(currentPreview, text, status, label) {
      const field = activeField();
      if (!field) return;
      const valid = () => currentPreview() && activeField() === field && !document.hidden && !active.root.closest('[hidden],[inert],[aria-hidden="true"]');
      let undo, insert;
      const control = options.button('Insertar', event => {
        if (event.detail > 1 || !valid()) return;
        const reversing = !!undo, value = text();
        if (!reversing && !value) return reset();
        const error = reversing ? undo() : insert(value, null, revert => { undo = revert; });
        if (error || reversing) reset();
        else {
          control.textContent = 'Deshacer';
          control.setAttribute('aria-label', control.title = 'Deshacer inserción');
          field.addEventListener('input', edited, { once: true });
          active.unwatch = () => field.removeEventListener('input', edited);
        }
        status.textContent = error || (reversing ? 'Inserción deshecha' : 'Insertado en el borrador');
      }, label);
      control.className = 'hhr-insert-draft';
      const edited = () => { if (valid()) { reset(); status.textContent = ''; } };
      function reset() {
        if (!active) return;
        active.unwatch?.();
        active.unwatch = undo = null;
        insert = prepareDraft(field, valid);
        control.textContent = 'Insertar';
        control.setAttribute('aria-label', control.title = label);
        control.disabled = !text();
      }
      reset();
      return { control, reset };
    }
    function writingTools(field) {
      const { root, rail } = active, control = field.closest('.MuiFormControl-root');
      if (!control) return;
      const tools = Object.assign(document.createElement('div'), { className: 'hhr-writing-actions' });
      const toggle = Object.assign(document.createElement('button'), { type: 'button', className: 'hhr-reference-toggle' });
      toggle.setAttribute('aria-controls', rail.id);
      const label = () => {
        toggle.title = rail.hidden ? 'Mostrar panel de consulta' : 'Ocultar panel de consulta';
        toggle.setAttribute('aria-label', toggle.title);
        toggle.setAttribute('aria-expanded', String(!rail.hidden));
      };
      label();
      toggle.onmousedown = event => event.preventDefault();
      toggle.onclick = () => {
        if (!current() || active?.field !== field) return;
        rail.hidden = !rail.hidden;
        root.toggleAttribute('data-hhr-writing-solo', rail.hidden);
        if (!rail.hidden && navigator.onLine !== false) active.signs.reconnect();
        label(); place(); resume();
      };
      if (globalThis.HhrChecklistDialog) {
        const enable = Object.assign(document.createElement('button'), {
          type: 'button', className: 'hhr-writing-scales', textContent: 'Activar escalas', title: 'Activar escalas de HHR en este navegador',
        });
        enable.onclick = async event => {
          if (!event.isTrusted || !current() || active?.field !== field) return;
          enable.disabled = true;
          try {
            await chrome.storage.local.set({ 'hhr-clinical-checklists-enabled': true });
            if (await globalThis.HhrChecklistDialog.prepare?.() === false) enable.textContent = 'Reintentar escalas';
          } catch { enable.textContent = 'Reintentar escalas'; }
          finally { enable.disabled = false; }
        };
        tools.append(enable);
      }
      if (globalThis.HhrNurseTemplatesEntry) tools.append(templates(field));
      tools.append(toggle);
      marks.set(control, 'data-hhr-templates-control', '');
      const inputWrap = control.querySelector(':scope > .MuiInputBase-root');
      if (inputWrap) inputWrap.before(tools); else control.append(tools);
      return tools;
    }
    function templates(field) {
      const entry = globalThis.HhrNurseTemplatesEntry;
      const trigger = Object.assign(document.createElement('button'), {
        type: 'button', className: 'hhr-writing-templates', textContent: 'Mis plantillas',
        title: 'Usar o administrar plantillas · También puedes escribir /',
      });
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.onmousedown = event => event.preventDefault();
      trigger.onclick = async () => {
        if (activeField() !== field) return;
        const ok = await entry.open(field);
        if (ok !== undefined) trigger.textContent = ok ? 'Mis plantillas' : 'Reintentar plantillas';
      };
      return trigger;
    }
    function release() {
      if (!active) return;
      active.tools?.remove(); active.unwatch?.(); active.surgical?.unmount?.();
      const { rail, root, observer, restoreScroll, restoreHints } = active;
      restoreHints?.(); active = null; close();
      observer?.disconnect(); restoreScroll?.();
      window.removeEventListener('resize', place);
      root.removeEventListener('keydown', escape);
      root.style.removeProperty('--hhr-write-text');
      marks.clear();
      if (card.isConnected) card.append(box);
      root.removeAttribute('data-hhr-writing-solo');
      rail.remove();
    }
    function attach(anchor, paper) {
      const root = paper.parentElement, rail = document.createElement('aside');
      rail.id = 'hhr-evolution-reference';
      rail.setAttribute('aria-label', 'Evoluciones, balance, dispositivos, laboratorio, signos vitales, TAC y protocolo operatorio');
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
      active = { anchor, root, paper, rail, observer };
      active.signs = vitalPanel(options, episode, () => card, current, resume, activeField);
      active.scans = options.radiology();
      if (options.reference) rail.append(globalThis.HhrFichaEvolutionReferences.shortcuts(options));
      rail.append(box, active.signs.panel, active.scans.panel);
      root.append(rail);
      if (options.surgical?.mountInline) {
        active.surgical = options.surgical.mountInline({
          encId: episode, container: rail, compact: true, insertDraft, draftAction, onReturnFocus: resume,
        });
      }
      void active.signs.load();
      root.addEventListener('keydown', escape);
      window.addEventListener('resize', place);
    }
    function sync(papers) {
      if (!current() || !papers.length || document.documentElement.dataset.hhrFichaTheme !== 'compact') return release();
      const anchor = globalThis.HhrEloisaMap.evolutionCardOf(main);
      if (!anchor?.getClientRects().length || anchor.closest('[hidden]')) return release();
      for (const paper of papers) {
        const target = editor(paper, episode, active?.paper === paper ? active.field : null);
        if (!target) continue;
        if (globalThis.HhrFichaDialogs.referenceReady?.() === false) return release();
        const { field } = target;
        if (active?.paper !== paper || !active.rail.isConnected || active.root !== paper.parentElement) {
          release();
          attach(anchor, paper);
        } else {
          active.anchor = anchor;
          if (active.field === field) return;
        }
        // The skeleton and the form share the same rail, including any open trend.
        const { root, rail, observer } = active;
        observer?.disconnect();
        if (active.field && active.field !== field) close();
        active.restoreScroll?.();
        active.restoreHints?.();
        if (field && !active.field) void active.scans.refresh();
        active.tools?.remove();
        active.field = field;
        active.restoreScroll = field && keepScrollable(field);
        marks.begin();
        marks.set(root, 'data-hhr-writing', field ? 'ready' : 'loading');
        const previous = marks.original(paper, 'aria-owns');
        marks.set(paper, 'aria-owns', [previous, rail.id].filter(Boolean).join(' '));
        if (field) {
          marks.set(field, 'data-hhr-writing-field', '');
          const form = field.closest('form');
          const controls = form?.firstElementChild;
          const tools = controls?.lastElementChild;
          active.tools = writingTools(field);
          active.restoreHints = quietWritingExtras(field);
          if (form?.childElementCount === 2 && controls.contains(field) && !tools.contains(field) &&
              tools.querySelector('.MuiIconButton-root') && form.lastElementChild.querySelector('.MuiButton-root')) {
            marks.set(form, 'data-hhr-writing-tools', '');
          }
        }
        marks.end();
        for (const node of [paper, field?.closest('.MuiDialogContent-root'), field?.closest('form')]) {
          if (node) observer?.observe(node);
        }
        place();
        return;
      }
      release();
    }
    const stop = globalThis.HhrFichaDialogs.observeForms(sync);
    sync(document.querySelectorAll(select.dialogPaper));
    return {
      reconnect() { if (active && !active.rail.hidden) active.signs.reconnect(); },
      refreshVitals() { active?.signs.revalidate(true); },
      refreshReferences(load) { active?.signs.revalidate(load); if (active?.field) void active.scans.refresh(load); },
      detail(open) {
        active?.unwatch?.(); if (active) active.unwatch = null;
        active?.rail.toggleAttribute('data-hhr-detail', open);
        if (!open) { active?.rail.removeAttribute('data-hhr-reading-scan'); active?.rail.removeAttribute('data-hhr-reading-notes'); }
        else active?.signs.update();
      },
      // Keep the native form mounted. Never dismiss, save or replace it to reach a device.
      deviceContext() {
        const field = activeField(), minimize = active?.paper.querySelector('button[aria-label="minimize-form"]:enabled');
        if (!field || !minimize || minimize.getAttribute('aria-disabled') === 'true') return;
        return { main, minimize, minimized:() => current() && !document.hidden && field.isConnected &&
          minimize.isConnected && minimize.disabled && !main.closest('[inert]') };
      },
      draftAction, insertDraft, resume, get rail() { return active?.rail; },
      // On opening the editor, Eloísa can unmount Signos vitales while reloading the same summary.
      retain(nextMain, nextCard) {
        if (!current() || nextMain !== main) return false;
        if (nextCard) { card = nextCard; active?.signs.refresh(); return true; }
        if (!active) sync(document.querySelectorAll(select.dialogPaper));
        active?.signs.refresh();
        return !!(active?.paper.isConnected && active.anchor.isConnected && active.rail.isConnected);
      },
      clear() { stop(); release(); },
    };
  }
  globalThis.HhrFichaEvolutionWorkspace = Object.freeze({ create, prepareDraft, verifiedControls });
})();
