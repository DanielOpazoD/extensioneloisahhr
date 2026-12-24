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
  globalThis.HhrFichaEvolutionReferences = Object.freeze({shortcuts,open,reconnect,boundedRead});
})();
