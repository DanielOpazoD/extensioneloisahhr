// One read per explicit visit. The workspace owns focus, lifetime and the native draft.
(() => {
  'use strict';
  const headings = {notes:'Evoluciones',balance:'Balance · 24 h',devices:'Dispositivos',labs:'Resultados seleccionados'};
  const date = at => new Date(at).toLocaleString('es-CL',{
    timeZone:'Pacific/Easter',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  });
  const volume = ml => ml == null ? '—' : ml.toLocaleString('es-CL',{maximumFractionDigits:2}) + ' mL';

  function shortcuts({el,button,reference}) {
    const nav = el('nav','','hhr-rail-links');
    nav.setAttribute('aria-label','Consultar el episodio');
    for (const key of ['notes','devices','balance']) {
      const text = headings[key];
      const link = button(text,()=>reference(key),key === 'notes' ? 'Consultar evoluciones' : text);
      link.className = 'hhr-rail-' + key;
      nav.append(link);
    }
    return nav;
  }

  // Use Eloísa's own add form and row actions. Never replay a write or infer a device from its position.
  function deviceActions({workspace,current,el,button},rows,status) {
    const map = globalThis.HhrEloisaMap;
    const context = workspace.deviceContext();
    if (!context) return;
    const {main} = context;
    const single = nodes => nodes.length === 1 ? nodes[0] : null;
    const enabled = 'button:not(:disabled):not([aria-disabled="true"]):not([type="submit"])';
    function addForm() {
      const menu = single(main.querySelectorAll(map.select.summaryActionsMenu));
      if (!menu) return;
      const label = single([...menu.querySelectorAll(map.select.summaryFormLabels)]
        .filter(node => /^dispositivos invasivos$/i.test(node.textContent.trim())));
      const action = label && single(label.parentElement.querySelectorAll(enabled));
      return action?.getAttribute('aria-labelledby') === label?.id ? action : null;
    }
    function tableSection() {
      const section = map.deviceSectionOf(main);
      if (!section) return;
      const controls = section.querySelectorAll('tbody tr button:enabled:not([aria-disabled="true"])');
      if ([...controls].some(control => control.matches('[aria-haspopup="menu"],[aria-haspopup="true"]') ||
          control.querySelector('[data-testid^="MoreVert"],[data-testid^="Edit"]') ||
          /editar|modificar|retirar|acciones|opciones/i.test(control.getAttribute('aria-label') || control.title || control.textContent))) return section;
    }
    const bar = el('div','','hhr-device-actions');
    function link(text,resolve,open) {
      const target = resolve();
      if (!target) return;
      const go = button(text,event => {
        if (!event.isTrusted || !current() || go.disabled) return;
        const fresh = workspace.deviceContext();
        if (!fresh || fresh.main !== main || resolve() !== target) {
          go.disabled = true;
          bar.append(el('span','Vuelve a consultar Dispositivos.','hhr-labs-caption'));
          return;
        }
        go.disabled = true;
        fresh.minimize.click();
        // Continue only if Eloísa actually minimized this same editor in the same episode.
        requestAnimationFrame(() => {
          if (fresh.minimized() && resolve() === target) open(target);
          else if (current()) go.disabled = false;
        });
      });
      go.title = 'Minimizar Evolución y abrir en Eloísa';
      bar.append(go);
    }
    link('Agregar dispositivo',addForm,action => action.click());
    if (rows.length) link('Editar o retirar',tableSection,section => {
      if (section.hasAttribute('data-hhr-folded')) section.querySelector('[data-hhr-fold-title]')?.click();
      section.scrollIntoView({block:'center'});
      // The user chooses the row and confirms the action in the native table, even with duplicate devices.
      section.querySelector('[data-hhr-fold-title]')?.focus({preventScroll:true});
    });
    if (bar.childElementCount) status.before(bar);
  }

  // Reference panels must give control back to the editor even if the worker never replies.
  async function boundedRead(request) {
    let timer;
    try {
      const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(null),20_000); });
      return await Promise.race([request(),deadline]);
    } catch { return null; }
    finally { clearTimeout(timer); }
  }
  const interrupted = new WeakMap();
  function reconnect(panel) { interrupted.get(panel)?.(); }

  function consult(options) {
    const {key,send,panel,encounter,current,el,button} = options;
    panel.classList.add('hhr-reference-detail');
    panel.parentElement.setAttribute('data-hhr-reading-notes','');
    const status = el('div','','hhr-labs-caption');
    status.setAttribute('role','status');
    const feed = el('div','','hhr-reference-feed');
    feed.tabIndex = 0;
    panel.append(status,feed);
    function line(name,value,caption) {
      const row = el('div','','hhr-reference-line');
      row.append(el('span',name),el('strong',value));
      if (caption) row.append(el('span',caption,'hhr-labs-caption'));
      feed.append(row);
    }
    async function load(retrying = false) {
      if (!current()) return;
      interrupted.delete(panel);
      status.textContent = 'Consultando…';
      const reply = await boundedRead(() => send({
        type:globalThis.HhrRayenMessageContract?.types.EVOLUTION_REFERENCE,encId:encounter,section:key,
      }));
      if (!current()) return;
      if (!reply?.ok || reply.section !== key || String(reply.encId) !== encounter || !Array.isArray(reply.data?.rows)) {
        if (!retrying && navigator.onLine === false) interrupted.set(panel,() => load(true));
        status.replaceChildren('No se pudo verificar la información. ',button('Reintentar',() => load()));
        return;
      }
      const {rows,intake,output,net,start,end} = reply.data;
      if (key === 'devices') {
        deviceActions(options,rows,status);
        if (!rows.length) {
          status.textContent = 'Sin dispositivos instalados en la ficha.';
          return;
        }
        const header = el('div','','hhr-device-head');
        header.append(el('span','Sin retiro registrado'),el('span','Instalación'));
        status.replaceChildren(header);
        for (const row of rows) line(row.name,date(row.at),row.location);
        return;
      }
      status.textContent = date(start) + ' – ' + date(end);
      if (!rows.length) {
        feed.append(el('p','Sin registros en estas 24 horas.'));
        return;
      }
      const strip = el('div','','hhr-volume-summary');
      for (const [label,value] of [['Ingresos',intake],['Egresos',output],['Saldo',net]]) {
        const item = el('div',label);
        item.append(el('strong',volume(value)));
        strip.append(item);
      }
      panel.insertBefore(strip,feed);
      if (net === null) feed.append(el('p','Faltan ingresos o egresos. Saldo sin calcular.'));
      for (const row of rows) {
        const type = row.type === 'IN' ? 'Ingreso' : 'Egreso';
        line(row.name || type,volume(row.ml),(row.name ? type + ' · ' : '') + date(row.at));
      }
    }
    void load();
  }

  function selectLabs({panel,current,el,button,workspace,data,grid}) {
    panel.classList.add('hhr-labs-copy-dialog','hhr-labs-selection');
    const picked = new Map();
    const preview = el('textarea');
    preview.readOnly = true;
    preview.setAttribute('aria-label','Vista previa de resultados');
    preview.placeholder = 'Marca uno o más resultados arriba para revisarlos aquí.';
    const status = el('span');
    status.setAttribute('role','status');
    const foot = el('div','','hhr-labs-foot');
    let text = '';
    const insert = workspace.draftAction(current,()=>text && preview.value === text ? text : '',status,'Insertar resultados seleccionados');
    if (!insert) {
      panel.append(el('p','Espera a que termine de abrirse el editor.'));
      return;
    }
    const clear = button('Limpiar',()=>{ picked.clear(); update(); });
    foot.append(status,clear,insert.control);
    panel.append(preview,foot);
    function update() {
      grid.mark(picked);
      const all = [...picked.values()].map(s=>({...s,points:s.points.slice(0,1)}));
      const {days} = globalThis.HhrFichaLabModel.prepare(all,data.reports);
      text = preview.value = days.reverse().map(item=>item.text).join('\n');
      clear.disabled = !picked.size;
      status.textContent = picked.size ? picked.size + (picked.size === 1 ? ' resultado' : ' resultados') : '';
      insert.reset();
    }
    update();
    return series => {
      if (!current()) return;
      const point = series.points[0];
      if (point.simultaneous || !globalThis.HhrFichaLabModel.prepare([ {...series,points:[point]} ],data.reports).days.length) {
        status.textContent = 'Revisa este resultado por informe.';
        return;
      }
      if (!picked.delete(series.id)) picked.set(series.id,series);
      update();
    };
  }

  function open(options) {
    const {key,encounter,dialog,live,readNotes,workspace,showDetail,surgical} = options;
    const panel = dialog(headings[key],true);
    const current = () => live(panel) && panel.isConnected && !document.hidden && !panel.closest('[inert],[aria-hidden="true"]');
    let toggle;
    if (key === 'notes') {
      const mountSurgical = surgical?.mountInline
        ? container => surgical.mountInline({
          encId: encounter, container, compact: true,
          insertDraft: workspace.insertDraft, draftAction: workspace.draftAction, onReturnFocus: workspace.resume,
        })
        : null;
      globalThis.HhrFichaEvolutionReader.references({
        panel, encounter, current, readNotes, resume:workspace.resume, groupOf:globalThis.HhrFichaEvolutionStack.profession,
        nursing:globalThis.HhrEloisaMap.isNursingFicha(location), copy:text => globalThis.HhrSharedUtils.copyText(text),
        mountSurgical,
      });
    } else if (key === 'labs') toggle = selectLabs({...options,panel,current});
    else consult({...options,panel,current});
    showDetail(panel);
    return toggle;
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
      ? globalThis.HhrDomObserverHub.watchElement(field, sync, { attributes: true, attributeFilter: ['style'] })
      : (() => { const o = new MutationObserver(sync); o.observe(field, { attributes: true, attributeFilter: ['style'] }); return () => o.disconnect(); })();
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
    observer.observe(host, {
      childList: true, characterData: true, subtree: true,
      attributes: true, attributeFilter: ['aria-label', 'title', 'data-testid'],
    });
    update();
    return () => { window.cancelAnimationFrame(raf); observer.disconnect(); clear(); };
  }

  const vitalKeys = new Map([['SatO₂', 'SatO2'], ['T° ax.', 'Tax'], ['T°', 'T'], ['Sup. Oxígeno', 'O2'], ['Suplemento de oxígeno', 'O2']]);
  const normalizeVital = value => String(value).replace(',', '.').replace(/\s+/g, '').toLowerCase();
  const withoutUnit = value => value.replace(/(mmhg|lpm|rpm|mg\/dl|%|°c)$/, '');
  function stamp(age, update, record, value, unit, singleNewest) {
    const source = age?.closest('[data-hhr-vital-source]')?.dataset.hhrVitalSource || age?.title || '';
    const time = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.exec(source)?.[0].padStart(5, '0');
    const foundDate = /\b(\d{2})[-/](\d{2})[-/](\d{4}|\d{2})\b/.exec(source);
    const day = foundDate && [foundDate[1], foundDate[2], foundDate[3].padStart(4, '20')].join('-');
    const format = (d, clock) => d.replaceAll('/', '-') + ', ' + clock;
    if (day && !globalThis.HhrFichaLabModel.validVitalDay(day)) return 'Fecha y hora sin confirmar';
    if (time && day) return format(day, time);
    const older = age?.hasAttribute('data-hhr-vital-older');
    const current = update && format(update.date, update.time);
    const recent = !older && (age?.hasAttribute('data-hhr-vital-shared') || singleNewest);
    // The history is already limited to the latest entry per sign in this encounter.
    // Never search backwards for a repeated value or attach the update time to an older measurement.
    if (record?.day && record.time && (!time || time === record.time) && (!day || day === record.day)) {
      const raw = normalizeVital(record.value), visible = normalizeVital(value + unit);
      const same = raw === visible || ((raw === withoutUnit(raw) || visible === withoutUnit(visible)) && withoutUnit(raw) === withoutUnit(visible));
      const at = format(record.day, record.time);
      if (same && !(older && at === current) && !(recent && current && at !== current)) return at;
    }
    if (!record && current && recent &&
        (!time || time === update.time) && (!day || day === update.date.replaceAll('/', '-'))) return current;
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
      const rawPam = part('pam')?.textContent.trim().replace(/^pam\s*:?\s*/i, '');
      const pam = rawPam && 'PAM ' + (/^\d+(?:[.,]\d+)?$/.test(rawPam) ? Math.round(Number(rawPam.replace(',', '.'))) : rawPam);
      const age = part('time');
      const sign = globalThis.HhrFichaVitalStrip.identify(raw);
      // Styling a combined insulin/quadrant tile must not add it to the automatic copy.
      if (sign?.skipNativeCopy && !tile.closest('[data-hhr-vitals-rescued]')) continue;
      const key = vitalKeys.get(name) || vitalKeys.get(sign?.label) || sign?.label || name;
      const meta = stamp(age, update, records.get(key), value, unit, single && !!age);
      const reading = [value, unit, pam].filter(Boolean).join(' ');
      rows.push({ key, name, reading, meta, text: name + ' ' + reading });
    }
    return rows;
  }

  // Only HHR's measurements live in this shadow tree. The native editor, picker and
  // clipboard preview stay in the dialog's focus boundary. No page registry or observer.
  function vitalGrid(el, omitted, onChange) {
    const host = el('div', '', 'hhr-sv-groups');
    let root;
    try { root = host.attachShadow({ mode: 'open' }); }
    catch { root = host; }
    const body = el('div', '', 'hhr-sv-body');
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
      const rebuild = rows.length !== cells.length || rows.some(({ key, meta }, i) =>
        key !== cells[i].key || (dated ? meta : null) !== cells[i].stamp);
      if (rebuild) {
        clear();
        const groups = new Map();
        for (const { key, meta } of rows) {
          const groupStamp = dated ? meta : null;
          if (!groups.has(groupStamp)) {
            const group = el('div', '', 'hhr-sv-set');
            if (groupStamp) {
              const title = el('div', groupStamp, 'hhr-sv-stamp');
              if (groupStamp.includes('sin confirmar')) title.classList.add('hhr-sv-undated');
              group.append(title);
            }
            body.append(group);
            groups.set(groupStamp, group);
          }
          const label = el('label'), input = el('input'), name = el('span'), value = el('strong');
          input.type = 'checkbox';
          input.addEventListener('change', () => onChange(key, input.checked));
          label.append(input, name, value);
          groups.get(groupStamp).append(label);
          cells.push({ key, stamp: groupStamp, input, name, value });
        }
      }
      rows.forEach(({ key, name, reading }, i) => {
        const cell = cells[i];
        const checked = !omitted.has(key);
        if (cell.input.checked !== checked) cell.input.checked = checked;
        if (cell.name.textContent !== name) cell.name.textContent = name;
        if (cell.value.textContent !== reading) cell.value.textContent = reading;
      });
    }
    return { host, render, clear };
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

  globalThis.HhrFichaEvolutionReferences = Object.freeze({
    shortcuts, open, reconnect, boundedRead, keepScrollable, quietWritingExtras, measurements, vitalGrid, verifiedControls,
  });
})();
