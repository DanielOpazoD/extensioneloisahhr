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
      const row = { tr,first,day,time,instant,estimated:source?.values.some(v => v.key === 'PA' && v.estimated) };
      row.paired = false;
      row.extras = [];
      row.excluded = [];
      for (const c of columns) {
        const raw = words(tr.cells[c.i]);
        if (/^[-–—]?$/.test(raw)) continue;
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

  function mount(table,source,insert) {
    const { columns,rows } = source;
    const scroller = table.parentElement;
    const marks = globalThis.HhrFichaMarks.owner('vital-history');
    const set = (node,key,value) => marks.update(node,'data-vh-' + key,value);
    const top = ui('vh-top'), toolbar = ui('vh-tools'), switches = ui('vh-choices');
    const times = ui('vh-choices'), dates = ui('vh-slots'), chart = ui('vh-panel');
    const tip = ui('vh-tip');
    tip.setAttribute('role','tooltip');
    tip.hidden = true;
    let hours = 168, view = 'Tabla', stats = true, reveal = false, bpMode = 'ampm', bpDaily = false;
    let visible = [], compare = [];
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
    extras.append(summary,empty);
    info.append(period,extras);
    toolbar.append(switches,times);
    top.append(toolbar,dates,info);
    scroller.before(top);
    scroller.after(chart,tip);
    set(scroller,'scroll','');
    set(table,'table','');
    const selection = insert ? draftSelection(table,rows,set,insert) : null;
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
      empty.hidden = !total;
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
      extras.hidden = !list;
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
