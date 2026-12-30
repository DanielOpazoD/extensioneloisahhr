// Shared time axis, separate scales. The cursor reads a control, never an interpolated value.
(() => {
  'use strict';
  const { number, numeric, date, stats, confidence, bpWindows, bpDays, bpRowText, bpSummaryText, shifts, interval } = globalThis.HhrFichaVitalSeries;
  async function copyPlainText(text) {
    if (!text) return false;
    if (typeof globalThis.HhrSharedUtils?.copyText === 'function') {
      try { return Boolean(await globalThis.HhrSharedUtils.copyText(text)); } catch { /* Fall back below. */ }
    }
    if (typeof navigator?.clipboard?.writeText === 'function') {
      try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
    }
    return false;
  }
  const el = (tag,text = '',cls = '') => {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (cls) item.className = cls;
    return item;
  };
  const button = (text,action,label = text) => {
    const b = el('button',text);
    b.type = 'button';
    b.setAttribute('aria-label',label);
    b.addEventListener('click',action);
    return b;
  };
  const svg = (tag,attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const name in attrs) node.setAttribute(name,attrs[name]);
    return node;
  };
  const has = (r,k) => Number.isFinite(r[k]);
  const readings = (rows,keys) => rows.filter(r => keys.some(k => has(r,k))).sort((a,b) => a.instant - b.instant);
  const describe = (row,keys) => keys.filter(k => has(row,k)).map(k =>
    k + (k === 'PAM' && row.estimated ? ' est.' : '') + ' ' + number(k,row[k])).join(' · ') || '—';
  function plot(rows,keys,mini) {
    const w = mini ? 56 : 900, h = mini ? 24 : 112, pad = mini ? 3 : 8;
    const canvas = svg('svg',{viewBox:'0 0 ' + w + ' ' + h, preserveAspectRatio:'none','aria-hidden':'true'});
    const start = rows[0].instant, end = rows.at(-1).instant;
    const values = rows.flatMap(r => keys.map(k => r[k])).filter(Number.isFinite);
    const min = Math.min(...values), max = Math.max(...values);
    const x = r => end === start ? w/2 : pad + (w-2*pad)*(r.instant-start)/(end-start);
    const y = v => max === min ? h/2 : h-pad-(h-2*pad)*(v-min)/(max-min);
    const point = (r,k) => x(r) + ',' + y(r[k]);
    if (!mini) {
      for (const at of [pad,h/2,h-pad]) canvas.append(svg('line',{ x1:0,x2:w,y1:at,y2:at,class:'vh-grid' }));
      const pairs = rows.filter(r => has(r,'PAS') && has(r,'PAD'));
      if (keys.includes('PAS') && keys.includes('PAD') && pairs.length > 1) {
        const area = [...pairs.map(r => point(r,'PAS')), ...pairs.reverse().map(r => point(r,'PAD'))];
        canvas.append(svg('polygon',{points:area.join(' '),class:'vh-band'}));
      }
    }
    for (const [index,k] of keys.entries()) {
      const samples = rows.filter(r => has(r,k));
      if (!samples.length) continue;
      const group = svg('g',{class:'vh-line vh-line-' + index});
      group.append(svg('polyline',{points:samples.map(r => point(r,k)).join(' '),fill:'none','vector-effect':'non-scaling-stroke'}));
      for (const r of samples) group.append(svg('circle',{cx:x(r),cy:y(r[k]),r:mini ? 1.65 : 3}));
      canvas.append(group);
    }
    const cursor = svg('line',{x1:0,x2:0,y1:0,y2:h,class:'vh-cursor',visibility:'hidden'});
    canvas.append(cursor);
    function show(row) {
      cursor.setAttribute('visibility',row ? 'visible' : 'hidden');
      if (!row) return;
      cursor.setAttribute('x1',x(row));
      cursor.setAttribute('x2',x(row));
    }
    function follow(host,move) {
      let index = rows.length - 1;
      const points = rows.map(x);
      host.addEventListener('pointermove',e => {
        const box = canvas.getBoundingClientRect();
        const at = (e.clientX-box.left)*w/box.width;
        let left = 0, right = points.length - 1;
        while (left < right) {
          const mid = (left + right) >> 1;
          if (points[mid] < at) left = mid + 1;
          else right = mid;
        }
        index = left > 0 && at - points[left-1] < points[left] - at ? left-1 : left;
        move(rows[index]);
      });
      host.addEventListener('focus',() => move(rows[index]));
      host.addEventListener('keydown',e => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
        e.preventDefault();
        index = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length-1 :
          Math.max(0,Math.min(rows.length-1,index + (e.key === 'ArrowLeft' ? -1 : 1)));
        move(rows[index]);
      });
    }
    return { canvas, show, follow };
  }

  function mini(rows,keys,open,tip) {
    const data = readings(rows,keys);
    if (!data.length) return null;
    const b = button('',open,'Ampliar tendencia de ' + keys.join(' y '));
    b.className = 'hhr-vh-ui vh-mini';
    const graph = plot(data,keys,true);
    b.append(graph.canvas);
    graph.follow(b,r => {
      graph.show(r);
      tip.textContent = date(r) + ' · ' + describe(r,keys);
      const rect = b.getBoundingClientRect();
      tip.hidden = false;
      tip.style.left = Math.max(4,Math.min(innerWidth-tip.offsetWidth-4,rect.x + (rect.width-tip.offsetWidth)/2)) + 'px';
      tip.style.top = Math.max(4,rect.top-tip.offsetHeight-6) + 'px';
    });
    const hide = () => { tip.hidden = true; graph.show(null); };
    b.addEventListener('pointerleave',hide);
    b.addEventListener('blur',hide);
    return b;
  }

  function charts(parent,rows,groups) {
    const keys = groups.flat();
    const data = readings(rows,keys);
    if (!data.length) return parent.append(el('p','Sin mediciones numéricas en este intervalo.'));
    const caption = el('strong','','vh-clock');
    caption.setAttribute('aria-live','polite');
    const legend = el('div','','vh-tools');
    legend.append(el('span',date(data[0])),caption,el('span',date(data.at(-1))));
    parent.append(legend);
    const tracks = [];
    const move = row => {
      caption.textContent = date(row);
      for (const track of tracks) {
        track.graph.show(row);
        track.label.textContent = describe(row,track.group);
      }
    };
    for (const group of groups) {
      const filled = group.filter(k => data.some(r => has(r,k)));
      if (!filled.length) continue;
      const track = el('div','','vh-track');
      const info = el('div','','vh-legend');
      for (const [i,k] of group.entries()) {
        const s = stats(rows,k);
        if (!s) continue;
        const range = s.min === s.max ? '' : ' [' + s.range + ']';
        const metric = el('span',k + '  ' + numeric(s.mean) + range,'vh-line-' + i);
        info.append(metric);
      }
      const label = el('strong');
      info.append(label);
      const graph = plot(data,group,false);
      tracks.push({label,graph,group});
      track.append(info,graph.canvas);
      track.tabIndex = 0;
      track.setAttribute('aria-label',group.join(', ') + '. Usa las flechas para recorrer los controles.');
      graph.follow(track,move);
      parent.append(track);
    }
    move(data.at(-1));
    parent.append(el('small','Promedio [mín.–máx.] · Recorre los controles con el puntero o las flechas.'));
  }

  const bpMetrics = ['PAS','PAD','PAM'];
  const sameRows = (a,b) => a.length === b.length && a.every((r,i) => r === b[i]);
  const validStarts = starts => starts.every((v,i) => v && v > (starts[i-1] || '00:00'));

  function formatBpCell(subset,key) {
    const cell = el('div','','vh-bp-cell');
    cell.setAttribute('role','cell');
    const s = confidence(subset,key);
    if (!s) {
      cell.classList.add('vh-bp-empty');
      cell.textContent = '—';
      return { cell, text:key + ' sin datos' };
    }
    cell.append(el('strong',numeric(s.mean)));
    if (s.ci) {
      const bounds = numeric(s.low) + '–' + numeric(s.high);
      cell.append(el('span','(' + bounds + ')','vh-bp-ci'));
      return { cell, text:key + ' ' + numeric(s.mean) + ', IC 95 % ' + bounds };
    }
    if (s.min !== s.max) {
      cell.append(el('span','[' + s.range + ']','vh-bp-ci'));
      return { cell, text:key + ' ' + numeric(s.mean) + ', rango ' + s.range };
    }
    return { cell, text:key + ' ' + numeric(s.mean) };
  }

  function describeBpControl(row) {
    const parts = [];
    if (has(row,'PAS') && has(row,'PAD')) parts.push('PA ' + number('PAS',row.PAS) + '/' + number('PAD',row.PAD));
    else {
      if (has(row,'PAS')) parts.push('PAS ' + number('PAS',row.PAS));
      if (has(row,'PAD')) parts.push('PAD ' + number('PAD',row.PAD));
    }
    if (has(row,'PAM')) parts.push('PAM' + (row.estimated ? ' est.' : '') + ' ' + number('PAM',row.PAM));
    return parts.join(' · ');
  }

  function hemodynamics(parent,{ rows, allRows, hours, periodLabel, starts, mode, onMode, dailyOpen, onDaily }) {
    charts(parent,rows,[['PAS','PAD','PAM'],['FC']]);
    const bpVisible = rows.filter(r => bpMetrics.some(k => has(r,k)));
    if (!bpVisible.length) return;
    const bpAll = (allRows || rows).filter(r => bpMetrics.some(k => has(r,k)));
    const bp24 = interval(allRows || rows,24).filter(r => bpMetrics.some(k => has(r,k)));
    const section = el('section','','vh-bp-summary');
    section.setAttribute('aria-label','Promedio e intervalo de confianza de presión arterial');
    const head = el('div','','vh-tools vh-bp-head');
    const modes = el('div','','vh-choices');
    const modeDefs = [['ampm','AM / PM'],['circadian','Diurno / Nocturno'],['shifts','Turnos']];
    let activeMode = modeDefs.some(([id]) => id === mode) ? mode : 'ampm';
    const shiftNames = ['Madrugada','Mañana','Tarde','Noche'];
    const fields = el('div','','vh-slots');
    fields.append(el('span','Madrugada 00:00'));
    const output = el('div');
    const detail = el('div','','vh-values');
    detail.setAttribute('aria-live','polite');
    const buttons = [];
    let dailyEl = null;

    function flashCopied(btn, idleLabel, statusEl) {
      clearTimeout(btn._vhCopyTimer);
      btn.textContent = 'Copiado';
      btn.dataset.vhCopied = '1';
      if (statusEl) statusEl.textContent = 'Datos de presión arterial copiados.';
      btn._vhCopyTimer = setTimeout(() => {
        if (!btn.isConnected) return;
        btn.textContent = idleLabel;
        delete btn.dataset.vhCopied;
        if (statusEl) statusEl.textContent = '';
      }, 1800);
    }

    function selectRow(trigger,rowNode,item) {
      const closing = trigger.getAttribute('aria-pressed') === 'true';
      for (const node of section.querySelectorAll('.vh-bp-pick')) node.setAttribute('aria-pressed','false');
      for (const node of section.querySelectorAll('.vh-bp-row[data-vh-selected]')) node.removeAttribute('data-vh-selected');
      if (closing) { detail.replaceChildren(); return; }
      trigger.setAttribute('aria-pressed','true');
      rowNode.dataset.vhSelected = '1';
      const title = item.label + (item.span ? ' · ' + item.span : '');
      const ordered = [...item.rows].sort((a,b) => b.instant - a.instant);
      const copyRowBtn = button('Copiar fila', async () => {
        const line = bpRowText(item.label, item.span, item.rows);
        if (line && await copyPlainText(`PA ${line} mmHg`)) flashCopied(copyRowBtn, 'Copiar fila', copyStatus);
      }, `Copiar presión arterial de ${title}`);
      copyRowBtn.className = 'vh-bp-copy vh-bp-copy-row';
      detail.replaceChildren(el('strong',title), copyRowBtn, ...ordered.map(r => el('span',date(r) + ' · ' + describeBpControl(r))));
    }

    function buildGrid(rowDefs,firstHead) {
      const grid = el('div','','vh-bp-grid');
      grid.setAttribute('role','table');
      const header = el('div','','vh-bp-row vh-bp-header');
      header.setAttribute('role','row');
      for (const title of [firstHead,...bpMetrics]) {
        const th = el('div',title,'vh-bp-col');
        th.setAttribute('role','columnheader');
        header.append(th);
      }
      grid.append(header);
      for (const item of rowDefs) {
        const tr = el('div','','vh-bp-row' + (item.primary ? ' vh-bp-primary' : item.band ? ' vh-bp-band' : '') +
          (item.separator ? ' vh-bp-sep' : ''));
        tr.setAttribute('role','row');
        const labelCell = el('div','','vh-bp-label');
        labelCell.setAttribute('role','rowheader');
        const cells = bpMetrics.map(k => formatBpCell(item.rows,k));
        const title = item.label + (item.span ? ' · ' + item.span : '');
        if (item.rows.length) {
          const pick = button('',() => selectRow(pick,tr,item),title + ' · ' + cells.map(c => c.text).join(' · '));
          pick.className = 'vh-bp-pick';
          pick.setAttribute('aria-pressed','false');
          pick.append(el('strong',item.label));
          if (item.span) pick.append(el('span',item.span,'vh-bp-span'));
          labelCell.append(pick);
        } else {
          labelCell.classList.add('vh-bp-empty');
          labelCell.append(el('span',item.label));
          if (item.span) labelCell.append(el('span',item.span,'vh-bp-span'));
        }
        tr.append(labelCell,...cells.map(c => c.cell));
        grid.append(tr);
      }
      return grid;
    }

    function update() {
      detail.replaceChildren();
      fields.hidden = activeMode !== 'shifts';
      buttons.forEach(([id,b]) => b.setAttribute('aria-pressed',String(id === activeMode)));
      const periodRows = [{ label:periodLabel, span:'', rows:bpVisible, primary:true }];
      if (hours !== 24 && bp24.length && !sameRows(bp24,bpVisible)) {
        periodRows.push({ label:'Últimas 24 h', span:'', rows:bp24, band:true });
      }
      if (hours !== Infinity && bpAll.length && !sameRows(bpAll,bpVisible) && !sameRows(bpAll,bp24)) {
        periodRows.push({ label:'Todo el período', span:'', rows:bpAll, band:true });
      }
      const nodes = [];
      if (activeMode === 'shifts' && !validStarts(starts)) {
        nodes.push(buildGrid(periodRows,'Período'));
        nodes.push(el('p','Ordena los horarios de inicio después de las 00:00.'));
      } else {
        const windows = bpWindows(bpVisible,activeMode,starts).map((w,i) => ({ ...w, separator:i === 0 }));
        nodes.push(buildGrid([...periodRows,...windows],'Período / Franja'));
      }
      output.replaceChildren(...nodes);
    }

    for (const [id,label] of modeDefs) {
      const b = button(label,() => {
        if (activeMode === id) return;
        activeMode = id;
        onMode?.(id);
        update();
      });
      buttons.push([id,b]);
      modes.append(b);
    }
    starts.forEach((v,i) => {
      const label = el('label',shiftNames[i+1]);
      const input = el('input');
      input.type = 'time';
      input.value = v;
      input.addEventListener('change',() => { starts[i] = input.value; update(); });
      label.append(input);
      fields.append(label);
    });
    const copyStatus = el('span','','vh-bp-copy-status');
    copyStatus.setAttribute('role','status');
    const copyAllBtn = button('Copiar', async () => {
      const text = bpSummaryText({
        periodLabel, rows, allRows, hours, mode: activeMode, starts,
        includeDaily: Boolean(dailyEl?.open),
      });
      if (text && await copyPlainText(text)) flashCopied(copyAllBtn, 'Copiar', copyStatus);
    }, 'Copiar promedio e intervalo de confianza de presión arterial como texto');
    copyAllBtn.className = 'vh-bp-copy';
    const headActions = el('div','','vh-bp-head-actions');
    headActions.append(modes, copyAllBtn);
    head.append(el('strong','Presión arterial · Promedio (IC 95 %)'), headActions);
    section.append(head, copyStatus, fields, output, detail);
    const days = bpDays(bpVisible);
    if (days.length > 1) {
      dailyEl = el('details','','vh-bp-daily');
      dailyEl.open = Boolean(dailyOpen);
      dailyEl.addEventListener('toggle',() => onDaily?.(dailyEl.open));
      dailyEl.append(el('summary','Por día'),buildGrid(days,'Fecha'));
      section.append(dailyEl);
    }
    const estimated = bpAll.some(r => r.estimated && has(r,'PAM'));
    const footText = 'mmHg · Promedio (IC 95 %, t de Student con ≥ 3 controles) · [mín.–máx.] con 2 controles. ' +
      'Selecciona una fila para ver los controles.' + (estimated ? ' La PAM incluye valores estimados.' : '');
    section.append(el('small',footText,'vh-bp-note'));
    parent.append(section);
    update();
  }

  function glucose(parent,rows,starts) {
    const samples = rows.filter(r => has(r,'HGT'));
    const skipped = rows.filter(r => r.excluded.includes('HGT')).length;
    if (skipped) parent.append(el('p','HGT excluidos por formato o unidad · ' + skipped + '. Revisa la tabla.'));
    if (!samples.length) return parent.append(el('p','Sin HGT numéricos en este intervalo.'));
    charts(parent,samples,[['HGT']]);
    const fields = el('div','','vh-slots');
    const names = ['Madrugada','Mañana','Tarde','Noche'];
    const output = el('div'), detail = el('div','','vh-values');
    detail.setAttribute('aria-live','polite');
    function update() {
      detail.replaceChildren();
      if (!starts.every((v,i) => v && v > (starts[i-1] || '00:00'))) {
        output.textContent = 'Ordena los horarios de inicio después de las 00:00.';
        return;
      }
      const matrix = el('div','','vh-matrix');
      matrix.append(...['Fecha',...names,'Día'].map(n => el('strong',n)));
      const days = shifts(samples,starts);
      for (const [day,slots] of days) {
        matrix.append(el('strong',day));
        for (const [i,slot] of slots.entries()) {
          const s = stats(slot,'HGT');
          if (!s) { matrix.append(el('span','—')); continue; }
          const name = day + ' · ' + (names[i] || 'Día');
          const b = button(numeric(s.mean),() => {
            for (const cell of matrix.querySelectorAll('button')) cell.setAttribute('aria-pressed',String(cell === b));
            detail.replaceChildren(el('strong',name),...slot.map(r => el('span',r.time + '  ·  ' + numeric(r.HGT))));
          },name + ', promedio ' + s.mean);
          matrix.append(b);
        }
      }
      output.replaceChildren(el('p','HGT · Promedio por horario. Selecciona una celda para ver los valores.'),matrix);
    }
    fields.append(el('span','Madrugada 00:00'));
    starts.forEach((v,i) => {
      const label = el('label',names[i+1]);
      const input = el('input');
      input.type = 'time';
      input.value = v;
      input.addEventListener('change',() => { starts[i] = input.value; update(); });
      label.append(input);
      fields.append(label);
    });
    parent.append(fields,output,detail);
    update();
  }
  globalThis.HhrFichaVitalPlot = Object.freeze({ el, button, mini, charts, hemodynamics, glucose });
})();
