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
    for (const key of ['notes','balance','devices']) {
      const text = headings[key];
      const link = button(text,()=>reference(key),key === 'notes' ? 'Consultar evoluciones' : text);
      link.className = 'hhr-rail-' + key;
      nav.append(link);
    }
    return nav;
  }

  function consult({key,send,panel,encounter,current,el,button}) {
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
    async function load() {
      if (!current()) return;
      status.textContent = 'Consultando…';
      let reply, timer;
      try {
        const read = send({type:globalThis.HhrRayenMessageContract?.types.EVOLUTION_REFERENCE,encId:encounter,section:key});
        const timeout = new Promise(resolve=>{ timer = setTimeout(()=>resolve(null),20_000); });
        reply = await Promise.race([read,timeout]);
      } catch { reply = null; }
      finally { clearTimeout(timer); }
      if (!current()) return;
      if (!reply?.ok || reply.section !== key || String(reply.encId) !== encounter || !Array.isArray(reply.data?.rows)) {
        status.replaceChildren('No se pudo verificar la información. ',button('Reintentar',load));
        return;
      }
      const {rows,intake,output,net,start,end} = reply.data;
      if (key === 'devices') {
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
    const {key,encounter,dialog,live,readNotes,workspace,showDetail} = options;
    const panel = dialog(headings[key],true);
    const current = () => live(panel) && panel.isConnected && !document.hidden && !panel.closest('[inert],[aria-hidden="true"]');
    let toggle;
    if (key === 'notes') {
      globalThis.HhrFichaEvolutionReader.references({
        panel, encounter, current, readNotes, resume:workspace.resume, groupOf:globalThis.HhrFichaEvolutionStack.profession,
        nursing:globalThis.HhrEloisaMap.isNursingFicha(location), copy:text => globalThis.HhrSharedUtils.copyText(text),
      });
    } else if (key === 'labs') toggle = selectLabs({...options,panel,current});
    else consult({...options,panel,current});
    showDetail(panel);
    return toggle;
  }
  globalThis.HhrFichaEvolutionReferences = Object.freeze({shortcuts,open});
})();
