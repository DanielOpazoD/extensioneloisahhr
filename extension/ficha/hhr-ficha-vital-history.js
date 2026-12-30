// The native reader and the Evolution side panel share this view. No storage, polling or clinical writes.
(() => {
  'use strict';
  const S = globalThis.HhrFichaVitalSeries;
  const { el, button, mini, charts, hemodynamics, glucose } = globalThis.HhrFichaVitalPlot;
  const active = new Map(), origins = new WeakMap();
  const pressed = (b,value) => b.setAttribute('aria-pressed',String(value));
  const words = node => node.textContent.trim();
  const ui = cls => el('div','','hhr-vh-ui ' + cls);
  const checkbox = name => {
    const input = el('input','','hhr-vh-pick');
    input.type = 'checkbox';
    input.setAttribute('aria-label',name);
    return input;
  };

  function model(table,controls) {
    const heads = [...table.tHead.rows[0].cells];
    const dateHead = controls ? heads[0] : heads.find(h => h.hasAttribute('data-hhr-control-date'));
    if (!dateHead) return;
    const columns = heads.map((head,i) => {
      const alias = head.matches('[data-hhr-control-label]') ? head : head.querySelector('[data-hhr-control-label]');
      const label = (alias?.dataset.hhrControlLabel || words(head)).replace(/^T° oído$/,'Tº oído');
      return {head,i,label,keys:S.keys(label)};
    }).filter(c => c.head !== dateHead && !c.head.hasAttribute('data-hhr-control-hidden'));
    const keys = columns.flatMap(c => c.keys);
    if (new Set(keys).size !== keys.length) return;
    const rows = [];
    for (const body of table.tBodies) for (const tr of body.rows) {
      const first = tr.cells[dateHead.cellIndex];
      const day = first?.dataset.hhrControlDay, time = first?.dataset.hhrControlTime;
      if (!day || !time || tr.cells.length !== heads.length) return;
      const source = controls?.[rows.length];
      const instant = source?.instant ?? S.instant(day,time);
      if (!Number.isFinite(instant)) return;
      const row = { tr,first,day,time,instant,estimated:source?.values.some(v => v.key === 'PA' && v.estimated),cells:{} };
      row.paired = false;
      row.extras = [];
      row.excluded = [];
      for (const c of columns) {
        const cell = tr.cells[c.i];
        const pamAlias = cell?.dataset?.hhrControlPam;
        const hasOnlyAction = !pamAlias && (Boolean(cell?.querySelector('button')) || (Boolean(cell?.querySelector('svg')) && !words(cell)));
        const raw = pamAlias || (hasOnlyAction ? '' : words(cell));
        if (raw && !/^[-–—]?$/.test(raw)) row.cells[c.label] = raw;
        if (!raw || /^[-–—]?$/.test(raw)) continue;
        const values = S.parse(c.label,raw);
        if (c.label === 'PA' && Number.isFinite(values.PAS)) row.paired = true;
        if (source && c.label === 'Sup. O₂') row.extras.push(c.label + ' ' + raw);
        else if (c.keys.length && !Object.keys(values).length) row.excluded.push(c.label);
        Object.assign(row,values);
      }
      rows.push(row);
    }
    return rows.length ? { columns,rows,dateHead } : null;
  }

  // Only the editor can insert controls. The native history has no row handlers or draft actions.
  function draftSelection(table,rows,set,insert) {
    const scroller = table.parentElement;
    const foot = ui('vh-foot'), actions = ui('vh-tools');
    const preview = el('div','','vh-preview'), text = el('pre'), status = el('span');
    status.setAttribute('role','status');
    preview.hidden = true;
    const selected = new Set();
    let visible = [], last = null, detail = false;
    const caption = el('span'), all = checkbox('Seleccionar todo el intervalo');
    const pick = el('label','','vh-select');
    pick.append(all,caption);
    const review = button('Preparar para Evolución',() => {
      preview.hidden = !preview.hidden;
      refresh();
    });
    const mode = button('Por control',() => { detail = !detail; refresh(); });
    const add = button('Insertar en evolución',() => {
      const value = text.textContent;
      if (preview.hidden || !value || value !== S.note(chosen(),detail)) return;
      status.textContent = insert(value) || '';
    });
    add.className = 'vh-primary';
    const commands = ui('vh-choices');
    commands.append(mode,add);
    const bottom = ui('vh-tools');
    bottom.append(status,commands);
    preview.append(text,bottom);
    actions.append(pick,review);
    foot.append(actions,preview);
    scroller.after(foot);
    const chosen = () => visible.filter(r => selected.has(r));
    function refresh() {
      const picked = chosen();
      for (const r of visible) {
        r.box.checked = selected.has(r);
        set(r.tr,'picked',r.box.checked ? '' : null);
      }
      all.checked = !!visible.length && picked.length === visible.length;
      all.indeterminate = !!picked.length && !all.checked;
      all.disabled = !visible.length;
      caption.textContent = all.checked ? 'Desmarcar intervalo' : 'Seleccionar intervalo';
      review.disabled = !picked.length;
      if (!picked.length) preview.hidden = true;
      review.setAttribute('aria-expanded',String(!preview.hidden));
      review.textContent = preview.hidden ? 'Preparar para Evolución' : 'Cerrar vista previa';
      pressed(mode,detail);
      mode.hidden = picked.length < 2;
      text.textContent = preview.hidden ? '' : S.note(picked,detail);
      add.disabled = !text.textContent;
      set(scroller,'review',preview.hidden ? null : '');
      const missing = !preview.hidden && picked.filter(r => !S.note([r],true)).length;
      const excluded = [...new Set(picked.flatMap(r => r.excluded))];
      status.textContent = missing ? missing + ' sin valores compatibles' : detail || picked.length === 1 ? 'Por control' : 'Resumen de la selección';
      if (excluded.length) status.textContent += ' · Se omitieron valores no numéricos o de otra unidad en ' + excluded.join(', ');
      if (picked.length > 1 && !detail && picked.some(r => r.extras.length)) status.textContent += ' · Oxígeno solo por control';
    }
    all.addEventListener('change',() => {
      selected.clear();
      if (all.checked) for (const r of visible) selected.add(r);
      last = null;
      refresh();
    });
    function toggle(r,shift) {
      const index = visible.indexOf(r);
      if (index < 0) return;
      const start = shift && last !== null ? last : index;
      const remove = selected.has(r);
      for (let i = Math.min(index,start); i <= Math.max(index,start); i++) {
        if (remove) selected.delete(visible[i]);
        else selected.add(visible[i]);
      }
      last = index;
      refresh();
    }
    for (const row of rows) {
      row.box = checkbox('Control ' + S.date(row));
      row.first.prepend(row.box);
    }
    function click(e) {
      const r = rows.find(r => r.tr === e.target.closest('tr'));
      if (!r || (!e.target.matches('.hhr-vh-pick') && e.target.closest('button,input,select,a,svg,[role="button"],[tabindex]'))) return;
      toggle(r,e.shiftKey);
    }
    table.addEventListener('click',click);
    return {
      foot,
      reset(filtered) {
        visible = filtered;
        selected.clear();
        last = null;
        refresh();
      },
      dispose() {
        table.removeEventListener('click',click);
        for (const r of rows) r.box.remove();
        foot.remove();
      },
    };
  }

  const PRINT_LABELS = { PA:'PA',PAM:'PAM',PAS:'PAS',PAD:'PAD',FC:'FC',SatO2:'SatO₂',FR:'FR',
    HGT:'HGT',Glasgow:'Glasgow',O2:'Sup. O₂',EVA:'EVA',Peso:'Peso',Talla:'Talla',IMC:'IMC' };

  function readPatientIdentity() {
    const map = globalThis.HhrEloisaMap;
    const bar = map?.select?.bar ? document.querySelector(map.select.bar) : null;
    if (!bar) return null;
    const nameEl = map.select.barName ? bar.querySelector(map.select.barName) : null;
    const name = String(nameEl?.textContent || '').replace(/\s+/g, ' ').trim();
    if (!name) return null;
    const fold = s => (globalThis.HhrSharedUtils?.foldLower
      ? globalThis.HhrSharedUtils.foldLower(s)
      : String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()).replace(/[:*]/g, '').trim();
    const cleanVal = el => String(el?.textContent || '').replace(/^\s*:\s*/, '').replace(/\s+/g, ' ').trim();
    const info = {
      name,
      age: String(nameEl?.dataset?.hhrBarAge || '').replace(/^[(\s]+|[)\s]+$/g, ''),
      idLabel: 'RUN', idValue: '', bed: '', location: '', admission: '', stay: '', diagnosis: '',
      episode: map.episodeOf?.(location) || '',
    };
    const labelSel = map.select.barLabels;
    for (const lbl of labelSel ? bar.querySelectorAll(labelSel) : []) {
      const key = fold(lbl.textContent);
      const val = cleanVal(lbl.nextElementSibling);
      if (!val) continue;
      if (key === 'run') { info.idLabel = 'RUN'; info.idValue = val; }
      else if (key === 'numero de identificacion') { info.idLabel = 'Identificación'; info.idValue = val; }
      else if (key === 'edad' && !info.age) info.age = val;
      else if (key === 'ubicacion') {
        info.location = val;
        const cap = lbl.parentElement?.dataset?.hhrBedCaption || '';
        if (cap) info.bed = cap.replace(/^Cama:\s*/i, '').trim();
      } else if (key === 'fecha de ingreso') info.admission = val;
      else if (key === 'dias' || key === 'horas') info.stay = `${key === 'dias' ? 'Días' : 'Horas'}: ${val}`;
      else if (key === 'diagnostico') info.diagnosis = val;
    }
    return info;
  }

  function readPrintPalette() {
    if (typeof getComputedStyle !== 'function') return {};
    const cs = getComputedStyle(document.documentElement);
    const tok = name => cs.getPropertyValue(name).trim();
    return {
      ink: tok('--hhr-ficha-ink'), soft: tok('--hhr-ficha-ink-soft'), muted: tok('--hhr-ficha-muted'),
      accent: tok('--hhr-ficha-action'), line: tok('--hhr-ficha-line'), band: tok('--hhr-ficha-band'),
      surface: tok('--hhr-ficha-surface'), radius: tok('--hhr-ficha-radius-small'),
    };
  }

  function projectFetchedControls(controls) {
    const usedKeys = Object.keys(PRINT_LABELS).filter(k =>
      controls.some(c => c.values.some(v => v.key === k || (k === 'PAM' && v.key === 'PA' && Number.isFinite(v.pam))))
    );
    const columns = usedKeys.map(k => ({ label: PRINT_LABELS[k], keys: S.keys(PRINT_LABELS[k]) }));
    const rows = controls.map(c => {
      const instant = Number.isFinite(c.instant) ? c.instant : S.instant(c.day, c.time);
      const row = {
        day: c.day, time: c.time, instant,
        estimated: c.values.some(v => v.key === 'PA' && v.estimated),
        paired: false, cells: {},
      };
      for (const v of c.values) {
        if (Object.hasOwn(PRINT_LABELS, v.key)) {
          const lbl = PRINT_LABELS[v.key];
          row.cells[lbl] = v.value;
          Object.assign(row, S.parse(lbl, v.value));
          if (v.key === 'PA' && Number.isFinite(row.PAS)) row.paired = true;
        }
        if (v.key === 'PA' && Number.isFinite(v.pam)) {
          row.cells.PAM = String(v.pam);
          row.PAM = v.pam;
        }
      }
      return row;
    }).filter(r => Number.isFinite(r.instant));
    return { columns, rows };
  }

  function mount(table,source,insert) {
    const { columns,rows } = source;
    const originPath = location.pathname;
    const scroller = table.parentElement;
    const marks = globalThis.HhrFichaMarks.owner('vital-history');
    const set = (node,key,value) => marks.update(node,'data-vh-' + key,value);
    const top = ui('vh-top'), toolbar = ui('vh-tools'), switches = ui('vh-choices');
    const times = ui('vh-choices'), dates = ui('vh-slots'), chart = ui('vh-panel');
    const tip = ui('vh-tip');
    tip.setAttribute('role','tooltip');
    tip.hidden = true;
    let hours = 168, view = 'Tabla', stats = true, reveal = false, bpMode = 'ampm', bpDaily = false;
    let visible = [], compare = [], emptyCount = 0;
    let printHours = 168, printIncludeBp = true, fullStayCache = null, fullStayPromise = null, printBusy = false, disposed = false;
    const starts = ['06:00','12:00','20:00'];
    const ordered = [...rows].sort((a,b) => b.instant - a.instant);
    const tabs = ['Tabla','Tendencias','Hemodinámica','HGT'];
    for (const tab of tabs) switches.append(button(tab,() => { if (view !== tab) show(tab); }));
    const ranges = [12,24,48,72,168,Infinity,0];
    const rangeLabel = n => n === Infinity ? 'Todo' : n === 168 ? '7 días' : n ? n + ' h' : 'Intervalo';
    for (const n of ranges) times.append(button(rangeLabel(n),() => {
      if (hours === n) return;
      hours = n;
      filter();
    }));
    function field(label,row) {
      const holder = el('label',label), input = el('input');
      input.type = 'datetime-local';
      input.value = S.local(row);
      input.addEventListener('change',filter);
      holder.append(input);
      dates.append(holder);
      return input;
    }
    const from = field('Desde',ordered.at(-1)), to = field('Hasta',ordered[0]);
    const info = ui('vh-tools'), period = el('span'), extras = ui('vh-choices');
    const summary = button('Promedio y rango',() => { stats = !stats; headings(); });
    const empty = button('Columnas vacías',() => { reveal = !reveal; collapse(); });
    const printBox = ui('vh-print-box');
    printBox.hidden = true;
    const printTrigger = button('Imprimir PDF',() => togglePrintBox(),'Imprimir signos vitales en PDF');
    printTrigger.className = 'vh-print-trigger';
    printTrigger.setAttribute('aria-expanded','false');
    extras.append(summary,empty,printTrigger);
    info.append(period,extras);
    toolbar.append(switches,times);
    top.append(toolbar,dates,info,printBox);
    scroller.before(top);
    scroller.after(chart,tip);
    set(scroller,'scroll','');
    set(table,'table','');
    const selection = insert ? draftSelection(table,rows,set,insert) : null;

    const printOptions = [
      [12, 'Últimas 12 h'], [24, 'Último día (24 h)'], [48, 'Últimas 48 h'],
      [72, 'Últimas 72 h'], [168, 'Últimos 7 días'], [Infinity, 'Todo el período'],
    ];
    const printHead = ui('vh-tools'), printRanges = ui('vh-choices'), printFoot = ui('vh-tools');
    const printStatus = el('span','','vh-print-status');
    printStatus.setAttribute('role','status');
    const printCustomBtn = button('Intervalo actual',() => { printHours = 0; refreshPrintBox(); });
    for (const [h, lbl] of printOptions) {
      printRanges.append(button(lbl,() => {
        printHours = h;
        refreshPrintBox();
        if (h === Infinity) void ensureFullStay();
      }));
    }
    printRanges.append(printCustomBtn);
    const bpToggleLabel = el('label','','vh-select');
    const bpToggle = el('input','','vh-print-check');
    bpToggle.type = 'checkbox';
    bpToggle.setAttribute('aria-label','Incluir resumen de PA en el PDF');
    bpToggle.checked = true;
    bpToggle.addEventListener('change',() => { printIncludeBp = bpToggle.checked; });
    bpToggleLabel.append(bpToggle, el('span','Incluir resumen de PA (promedio e IC 95 %)'));
    const printGo = button('Imprimir / Guardar PDF',() => void runPrint(),'Imprimir o guardar PDF de signos vitales');
    printGo.className = 'vh-primary';
    const printClose = button('Cerrar',() => togglePrintBox(false),'Cerrar opciones de impresión');
    const printActions = ui('vh-choices');
    printActions.append(printClose,printGo);
    printHead.append(el('strong','Imprimir signos vitales (PDF)'), printRanges);
    printFoot.append(bpToggleLabel, printStatus, printActions);
    printBox.append(printHead, printFoot);

    async function ensureFullStay() {
      if (fullStayCache || fullStayPromise || disposed) return fullStayCache;
      const encId = globalThis.HhrEloisaMap?.episodeOf?.(location);
      const reqType = globalThis.HhrRayenMessageContract?.types?.EVOLUTION_NOTES_REQUEST;
      if (!encId || !reqType || typeof chrome?.runtime?.sendMessage !== 'function') return null;
      fullStayPromise = chrome.runtime.sendMessage({ type: reqType, encId, lookbackDays: 365, vitalControls: true })
        .then(res => {
          if (disposed || location.pathname !== originPath) return null;
          if (!res?.ok || String(res.encId) !== String(encId) || !Array.isArray(res.controls) || !res.controls.length) return null;
          const projected = projectFetchedControls(res.controls);
          if (projected.rows.length > rows.length) fullStayCache = projected;
          return fullStayCache;
        })
        .catch(() => null)
        .finally(() => {
          fullStayPromise = null;
          if (!disposed && !printBox.hidden) refreshPrintBox();
        });
      refreshPrintBox();
      return fullStayPromise;
    }

    function activePrintDataset() {
      const useFull = printHours === Infinity && fullStayCache && fullStayCache.rows.length > rows.length;
      const baseCols = useFull ? fullStayCache.columns : columns;
      const baseRows = useFull ? fullStayCache.rows : rows;
      const filtered = S.interval(baseRows, printHours, from.value, to.value);
      return { baseCols, baseRows, filtered, usedFull: useFull };
    }

    function printPeriodTitle(h) {
      if (h === Infinity) return 'Todo el período';
      if (h === 168) return 'Últimos 7 días';
      if (h === 24) return 'Último día (24 h)';
      if (h) return 'Últimas ' + h + ' h';
      return periodLabel();
    }

    function refreshPrintBox() {
      const { filtered, usedFull } = activePrintDataset();
      printCustomBtn.hidden = hours !== 0;
      const btns = [...printRanges.children];
      printOptions.forEach(([h], i) => pressed(btns[i], printHours === h));
      pressed(printCustomBtn, printHours === 0);
      const hasAnyBp = filtered.some(r => Number.isFinite(r.PAS) || Number.isFinite(r.PAD) || Number.isFinite(r.PAM));
      bpToggleLabel.hidden = !hasAnyBp;
      if (printBusy) {
        printGo.disabled = true;
        return;
      }
      if (printHours === Infinity && fullStayPromise) {
        printStatus.textContent = 'Consultando historial completo de la estadía…';
      } else if (!filtered.length) {
        printStatus.textContent = 'Sin controles en el período elegido.';
      } else {
        const sorted = [...filtered].sort((a, b) => b.instant - a.instant);
        const countStr = `${sorted.length} ${sorted.length === 1 ? 'control' : 'controles'}`;
        printStatus.textContent = `${countStr} · ${S.date(sorted.at(-1))} – ${S.date(sorted[0])}` +
          (usedFull ? ' · Estadía completa' : '');
      }
      printGo.disabled = !filtered.length;
    }

    function togglePrintBox(force) {
      const open = typeof force === 'boolean' ? force : printBox.hidden;
      printBox.hidden = !open;
      printTrigger.setAttribute('aria-expanded', String(open));
      if (open) {
        printHours = hours;
        refreshPrintBox();
        if (printHours === Infinity) void ensureFullStay();
      }
    }

    async function runPrint() {
      if (printBusy || disposed) return;
      if (location.pathname !== originPath) {
        printStatus.textContent = 'La ficha cambió de paciente. Vuelve a abrir el historial.';
        return;
      }
      const patient = readPatientIdentity();
      if (!patient) {
        printStatus.textContent = 'No se pudo comprobar la identidad del paciente en la barra superior.';
        return;
      }
      printBusy = true;
      refreshPrintBox();
      try {
        if (printHours === Infinity && !fullStayCache) {
          printStatus.textContent = 'Consultando historial completo de la estadía…';
          await ensureFullStay();
        }
        if (disposed || location.pathname !== originPath) return;
        const { baseCols, baseRows, filtered, usedFull } = activePrintDataset();
        if (!filtered.length) {
          printStatus.textContent = 'Sin controles en el período elegido.';
          return;
        }
        let logoUrl = '';
        try { logoUrl = chrome?.runtime?.getURL?.('icons/hhr-logo.svg') || ''; } catch { /* Non-extension test context. */ }
        const scopeNote = printHours === Infinity && !usedFull ? 'Según controles cargados en el historial' : '';
        const html = S.buildPrintDocument({
          patient, columns: baseCols, rows: filtered, allRows: baseRows,
          periodLabel: printPeriodTitle(printHours), hours: printHours,
          includeBpSummary: printIncludeBp, logoUrl, palette: readPrintPalette(), scopeNote,
        });
        if (!html || typeof globalThis.HhrSharedUtils?.printHtml !== 'function') {
          printStatus.textContent = 'No se pudo preparar la vista de impresión.';
          return;
        }
        await globalThis.HhrSharedUtils.printHtml(html);
        if (!disposed) togglePrintBox(false);
      } catch {
        if (!disposed) printStatus.textContent = 'No se pudo abrir el diálogo de impresión. Vuelve a intentarlo.';
      } finally {
        printBusy = false;
        if (!disposed && !printBox.hidden) refreshPrintBox();
      }
    }

    const onPrintKey = e => {
      if (e.key === 'Escape' && !printBox.hidden) {
        e.stopPropagation();
        togglePrintBox(false);
        printTrigger.focus({ preventScroll: true });
      }
    };
    top.addEventListener('keydown', onPrintKey);

    function collapse() {
      let total = 0;
      for (const c of columns) {
        const blank = visible.length && visible.every(r => {
          const cell = r.tr.cells[c.i];
          return /^[-–—]?$/.test(words(cell)) && !cell.querySelector('a,button,svg,input,[role],[title],[tabindex]');
        });
        if (blank) total++;
        const hide = blank && !reveal ? '' : null;
        set(c.head,'empty',hide);
        for (const r of rows) set(r.tr.cells[c.i],'empty',hide);
      }
      emptyCount = total;
      empty.hidden = view !== 'Tabla' || !total;
      empty.textContent = 'Vacías (' + total + ')';
      empty.title = reveal ? 'Ocultar columnas vacías' : 'Mostrar columnas vacías';
      pressed(empty,reveal);
    }
    function headings() {
      pressed(summary,stats);
      for (const c of columns) {
        const k = c.keys[0];
        const s = k && stats && S.stats(visible,k);
        if (!c.spark) continue;
        const average = s ? (c.label === 'PA' ? 'PAS ' : '') + S.numeric(s.mean) : '';
        c.spark.dataset.summary = s && s.min !== s.max ? average + '\n' + s.range : average;
        const label = k + (s ? ' · promedio ' + S.numeric(s.mean) + ' · rango ' + s.range : '');
        c.spark.setAttribute('aria-label','Ampliar ' + label);
        c.spark.title = '';
      }
    }
    function scroll() {
      tip.hidden = true;
      if (view !== 'Tabla' || !visible.length) return;
      const at = table.tHead.getBoundingClientRect().bottom;
      let lo = 0, hi = visible.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (visible[mid].tr.getBoundingClientRect().bottom <= at) lo = mid + 1;
        else hi = mid;
      }
      const first = visible[lo];
      set(source.dateHead,'day',first && first.tr.getBoundingClientRect().top < at ? first.day :
        first?.tr.hasAttribute('data-vh-repeat') ? first.day : null);
    }
    scroller.addEventListener('scroll',scroll,{passive:true});
    function periodLabel() {
      if (hours === Infinity) return 'Todo el período';
      if (hours === 168) return 'Últimos 7 días';
      if (hours) return 'Últimas ' + hours + ' h';
      if (from.value && to.value && from.value <= to.value) {
        const short = stamp => stamp.slice(8,10) + '-' + stamp.slice(5,7);
        const start = short(from.value), end = short(to.value);
        return 'Intervalo · ' + (start === end ? start : start + ' – ' + end);
      }
      return 'Intervalo seleccionado';
    }
    function filter() {
      visible = S.interval(rows,hours,from.value,to.value);
      dates.hidden = !!hours;
      [...times.children].forEach((b,i) => pressed(b,hours === ranges[i]));
      period.textContent = !hours && (!from.value || !to.value || from.value > to.value) ? 'Revisa el intervalo.' :
        !visible.length ? 'Sin controles en este intervalo.' :
          hours === Infinity ? 'Todo el período · ' + S.date(ordered.at(-1)) + ' – ' + S.date(ordered[0]) + ' · Rapa Nui' :
            (hours ? 'Hasta el último control · ' + S.date(ordered[0]) + ' · ' : '') + 'Rapa Nui';
      tablePending = true;
      selection?.reset(visible);
      printTrigger.disabled = !rows.length;
      if (!printBox.hidden) refreshPrintBox();
      show(view);
    }
    let tablePending = false;
    function renderTable() {
      tablePending = false;
      const included = new Set(visible);
      let day;
      for (const r of rows) {
        const shown = included.has(r);
        set(r.tr,'outside',shown ? null : '');
        set(r.tr,'repeat',shown && r.day === day ? '' : null);
        if (shown) day = r.day;
      }
      for (const c of columns) {
        c.spark?.remove();
        if (!c.keys.length) continue;
        c.spark = mini(visible,c.keys,() => { compare = [...c.keys]; show('Tendencias'); },tip);
        if (c.spark) c.head.prepend(c.spark);
        set(c.head,'graph','');
      }
      collapse();
      headings();
      scroller.scrollTop = 0;
    }
    function show(next) {
      view = next;
      tip.hidden = true;
      [...switches.children].forEach((b,i) => pressed(b,tabs[i] === view));
      const list = view === 'Tabla';
      set(scroller,'closed',list ? null : '');
      chart.hidden = list;
      summary.hidden = !list;
      empty.hidden = !list || !emptyCount;
      if (selection) selection.foot.hidden = !list;
      chart.replaceChildren();
      if (list) {
        if (tablePending) renderTable();
        return scroll();
      }
      chart.scrollTop = 0;
      if (view === 'HGT') return glucose(chart,visible,starts);
      if (view === 'Hemodinámica') {
        return hemodynamics(chart,{
          rows:visible, allRows:rows, hours, periodLabel:periodLabel(), starts,
          mode:bpMode, onMode:nextMode => { bpMode = nextMode; },
          dailyOpen:bpDaily, onDaily:opened => { bpDaily = opened; },
        });
      }
      const available = S.metrics.filter(k => visible.some(r => Number.isFinite(r[k])));
      compare = compare.filter(k => available.includes(k));
      if (!compare.length) compare = available.slice(0,1);
      const controls = ui('vh-choices'), plots = ui('vh-plots');
      const draw = () => {
        plots.replaceChildren();
        charts(plots,visible,compare.map(k => [k]));
        [...controls.children].forEach((b,i) => pressed(b,compare.includes(available[i])));
      };
      for (const k of available) controls.append(button(k,() => {
        if (!compare.includes(k)) compare.push(k);
        else if (compare.length > 1) compare.splice(compare.indexOf(k),1);
        else return;
        draw();
      }));
      chart.append(controls,plots);
      draw();
    }
    filter();
    return () => {
      disposed = true;
      top.removeEventListener('keydown',onPrintKey);
      scroller.removeEventListener('scroll',scroll);
      selection?.dispose();
      for (const c of columns) c.spark?.remove();
      for (const node of [top,chart,tip]) node.remove();
      marks.clear();
    };
  }

  function sync(papers) {
    for (const [paper,item] of active) if (!papers.includes(paper) || !item.valid()) {
      item.dispose();
      active.delete(paper);
    }
    for (const paper of papers) {
      if (active.has(paper)) continue;
      const table = paper.querySelector('table[data-hhr-control-table]');
      if (!table?.tHead?.rows.length) continue;
      if (!origins.has(table)) origins.set(table,location.pathname);
      const path = origins.get(table);
      if (path !== location.pathname) continue;
      const source = model(table);
      if (!source) continue;
      const cells = [...table.querySelectorAll('th,td')];
      const signature = cells.map(words);
      const valid = () => {
        if (!table.hasAttribute('data-hhr-control-table') || !paper.isConnected || path !== location.pathname || !paper.contains(table)) return false;
        const next = table.querySelectorAll('th,td');
        return next.length === cells.length && cells.every((cell,i) => next[i] === cell && words(cell) === signature[i]) &&
          source.columns.every(c => !c.spark || c.spark.isConnected);
      };
      active.set(paper,{valid,dispose:mount(table,source)});
    }
  }

  function open(rail,controls,field,current) {
    const dialog = el('dialog','','hhr-vh-reader');
    if (!field) dialog.dataset.hhrSummaryReader = '';
    dialog.setAttribute('aria-label','Historial de signos vitales');
    const head = el('div','','hhr-vh-ui vh-tools');
    head.append(el('strong','Historial de signos vitales'),button('',() => dialog.close(),'Cerrar historial'));
    const holder = el('div'), table = el('table'), header = table.createTHead().insertRow(), body = table.createTBody();
    const labels = { PA:'PA',PAM:'PAM',PAS:'PAS',PAD:'PAD',FC:'FC',SatO2:'SatO₂',FR:'FR',HGT:'HGT',
      Glasgow:'Glasgow',O2:'Sup. O₂',EVA:'EVA',Peso:'Peso',Talla:'Talla',IMC:'IMC' };
    const entries = controls.map(control => {
      const cells = new Map();
      for (const v of control.values) {
        if (Object.hasOwn(labels,v.key)) cells.set(v.key,v.value);
        if (v.key === 'PA' && Number.isFinite(v.pam)) cells.set('PAM',String(v.pam));
      }
      return {control,cells};
    }).filter(entry => entry.cells.size);
    const keys = Object.keys(labels).filter(k => entries.some(e => e.cells.has(k)));
    header.append(el('th','Fecha Hora'),...keys.map(k => el('th',labels[k])));
    for (const {control,cells} of entries) {
      const tr = body.insertRow(), first = tr.insertCell();
      first.dataset.hhrControlDay = control.day;
      first.dataset.hhrControlTime = control.time;
      for (const k of keys) {
        const td = tr.insertCell();
        td.textContent = cells.get(k) || '—';
        if (k === 'PAM' && control.values.some(v => v.estimated)) {
          td.dataset.vhEstimated = '';
          td.title = 'PAM estimada';
        }
      }
    }
    holder.append(table);
    dialog.append(head,holder);
    rail.append(dialog);
    const source = model(table,entries.map(e => e.control));
    const write = field && globalThis.HhrFichaEvolutionWorkspace.prepareDraft(field,current);
    const insert = value => dialog.open ? write(value, () => dialog.close()) : 'Vuelve a abrir el historial.';
    dialog.showModal();
    if (source) {
      const dispose = mount(table,source,write ? insert : undefined);
      dialog.addEventListener('close',dispose,{once:true});
    } else holder.textContent = 'No hay controles con fecha verificable.';
    dialog.addEventListener('close',() => dialog.remove(),{once:true});
    return () => { if (dialog.open) dialog.close(); };
  }
  globalThis.HhrFichaVitalHistory = Object.freeze({sync,open});
})();
