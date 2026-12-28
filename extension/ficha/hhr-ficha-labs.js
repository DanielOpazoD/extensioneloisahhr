/* Read-only clinical values. Preferences are shared within the episode. */
(() => {
  'use strict';
  const presentation = globalThis.HhrFichaLabModel;
  const {token, minute, reportLabel, seriesOf, change, selectionLimit} = presentation;
  const onEpisode = id => !globalThis.HhrEloisaMap || String(globalThis.HhrEloisaMap.episodeOf(location)) === id;

  // Same retention ceiling as HHR and episode-labs.js. Reaching it does not prove a loss.
  const historyLimit = data => data?.reports?.length >= 48
    ? 'Límite de 48 informes alcanzado. Puede haber informes anteriores.' : '';

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, click, title = label) {
    const btn = Object.assign(el('button', label), {type:'button',title});
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', click);
    return btn;
  }
  // Only HHR result buttons are isolated. The header, dialogs and editor keep their native focus boundary.
  function resultGrid(open) {
    const host = el('div', '', 'hhr-labs-grid');
    let root;
    try { root = host.attachShadow({mode:'open'}); }
    catch { root = host; }
    const body = el('div', '', 'hhr-labs-cells');
    root.append(el('style', `
      .hhr-labs-cells {
        display:contents;
        > button {
          display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between;
          gap:0 4px; text-align:start; min-width:0; overflow-wrap:anywhere; cursor:pointer;
          color:var(--hhr-ficha-action); background:transparent; border:0;
          border-block-start:1px solid var(--hhr-ficha-line-soft);
          padding:2px; min-block-size:var(--hhr-ficha-control-small);
          font:600 var(--hhr-ficha-text-meta)/1.35 var(--hhr-ficha-sans);
          > span[data-day]::after { content:attr(data-day); display:block; font:400 .8em/1.15 var(--hhr-ficha-sans); color:var(--hhr-ficha-muted); }
          &:disabled { cursor:default; color:var(--hhr-ficha-muted); }
          &:enabled:hover, &[aria-expanded="true"] { background:var(--hhr-ficha-action-hover); }
          &:focus-visible { outline:2px solid var(--hhr-ficha-action); outline-offset:-2px; }
          strong {
            color:var(--hhr-ficha-ink); font:700 var(--hhr-ficha-text-body)/1.35 var(--hhr-ficha-sans);
            font-variant-numeric:tabular-nums;
          }
          /* In Evolución (DEC-177) a result reads as a measurement of Signos vitales: its name in the soft ink, its value. */
          @container style(--hhr-lab-context: editor) {
            align-items:center; padding-inline:4px; min-block-size:var(--hhr-ficha-control-small);
            font:400 var(--hhr-ficha-text-meta)/1.35 var(--hhr-ficha-sans); color:var(--hhr-ficha-ink-soft);
            strong { position:relative; padding-inline-end:18px; text-align:end; font:var(--hhr-ficha-font-action); font-variant-numeric:tabular-nums; }
            > span[data-day]::after { font-size:var(--hhr-ficha-text-tag); }
            &[aria-pressed] > span::before { content:""; display:inline-block; inline-size:1.2em; block-size:1em; vertical-align:-.15em; }
            &[aria-pressed="true"] { background:var(--hhr-ficha-action-hover); color:var(--hhr-ficha-action); }
            &[aria-pressed="true"] > span::before { background:currentColor; mask:var(--hhr-icon-check) center / contain no-repeat; }
            .hhr-lab-direction {
              position:absolute; inset-inline-end:0; inset-block:0; display:grid; place-items:center;
              inline-size:var(--hhr-ficha-icon-word); font:var(--hhr-ficha-font-action); color:var(--hhr-ficha-action);
            }
          }
        }
      }
    `), body);
    const cells = new Map();
    function render(series) {
      const keep = new Set(series.map(s => s.id));
      for (const [id,cell] of cells) {
        if (keep.has(id)) continue;
        cell.btn.remove();
        cells.delete(id);
      }
      series.forEach((s,i) => {
        const p = s.points[0];
        const reading = p.simultaneous ? 'Resultados simultáneos' : p.original ?? p.result;
        const title = [s.name, s.section, reading, s.unit, p.label, 'Ver tendencia'].filter(Boolean).join(' · ');
        const value = p.simultaneous ? 'Ver resultados' : s.short === 'PMN' ? p.result + '%' :
          p.result + (s.mixedUnits ? ' ' + (s.unit || '[sin unidad]') : '');
        const trend = change(s);
        let cell = cells.get(s.id);
        if (!cell) {
          const btn = button('', () => {
            if (body.contains(btn) && !btn.disabled) open(cell.series, btn);
          }, title);
          cell = { btn, name:el('span'), number:el('strong') };
          btn.append(cell.name, cell.number);
          cells.set(s.id, cell);
        }
        cell.series = s;
        const { btn, name, number } = cell;
        if (s.earlier !== name.dataset.day) {
          if (s.earlier) name.dataset.day = s.earlier;
          else name.removeAttribute('data-day');
        }
        cell.title = title;
        if (btn.title !== title) btn.setAttribute('aria-label',btn.title = title);
        if (name.textContent !== s.short) name.textContent = s.short;
        if (cell.value !== value || cell.trend !== trend) {
          number.textContent = cell.value = value;
          cell.trend = trend;
          if (trend) number.append(el('span',' ' + trend,'hhr-lab-direction'));
        }
        if (btn.disabled) btn.disabled = false;
        if (body.children[i] !== btn) body.insertBefore(btn, body.children[i] || null);
      });
    }
    return {
      host, render,
      disable() { for (const {btn} of cells.values()) btn.disabled = true; },
      mark(picked) {
        for (const [id,{btn,title}] of cells) {
          const label = picked ? title.replace(/Ver tendencia$/,picked.has(id) ? 'Quitar de la selección' : 'Seleccionar') : title;
          if (btn.title !== label) btn.setAttribute('aria-label',btn.title = label);
          if (picked) btn.setAttribute('aria-pressed',String(picked.has(id))); else btn.removeAttribute('aria-pressed');
          btn.removeAttribute('aria-expanded');
        }
      }
    };
  }

  function searchField(label, list) {
    const search = el('input', '', 'hhr-labs-search');
    search.type = 'search';
    search.placeholder = label;
    search.setAttribute('aria-label', search.placeholder);
    search.autocomplete = 'off';
    search.autofocus = true;
    // Keep the search field still as the modal filters down to one or zero rows.
    search.addEventListener('input', () => {
      list.style.minBlockSize = 'min(' + list.offsetHeight + 'px, 50dvh)';
    }, { once: true });
    return search;
  }

  function previewPdf(list, identity, row, base64, current) {
    const binary = atob(base64);
    if (!binary.slice(0, 1024).includes('%PDF-')) throw new Error('PDF inválido');
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const viewer = el('dialog', '', 'hhr-labs-dialog hhr-labs-pdf');
    const kind = row.radiology ? 'radiología' : 'laboratorio';
    viewer.setAttribute('aria-label', 'Informe de ' + kind);
    const frame = el('iframe');
    frame.title = 'PDF de ' + kind;
    const head = el('div', '', 'hhr-labs-head');
    const status = el('div', 'Preparando el informe…', 'hhr-labs-caption');
    status.setAttribute('role', 'status');
    const print = button('Imprimir', () => {
      if (!viewer.open || !current()) return;
      if (frame.contentDocument?.contentType !== 'application/pdf') {
        status.textContent = 'Chrome no pudo cargar el informe en esta pestaña.';
        return;
      }
      try { frame.contentWindow.print(); }
      catch { status.textContent = 'Usa el icono de impresión del visor PDF.'; }
    });
    print.className = 'hhr-labs-print';
    print.disabled = true;
    head.append(el('strong', row.date), print, button('', () => viewer.close(), 'Cerrar PDF'));
    viewer.append(head, el('div', identity, 'hhr-labs-caption'), status);
    list.append(viewer);
    const dispose = () => {
      list.removeEventListener('close', dispose);
      viewer.removeEventListener('close', dispose);
      viewer.remove();
      URL.revokeObjectURL(url);
      if (current()) row.pdf.focus({ preventScroll: true });
    };
    list.addEventListener('close', dispose, { once: true });
    viewer.addEventListener('close', dispose, { once: true });
    frame.addEventListener('load', () => {
      if (!viewer.open || !current()) return;
      status.textContent = '';
      print.disabled = false;
      print.click();
    }, { once: true });
    try {
      frame.src = url;
      viewer.append(frame);
      viewer.showModal();
    } catch (error) {
      dispose();
      throw error;
    }
  }

  // A remounted panel may outlive a write. Keep only its completion and status,
  // never its payload. A fresh read rechecks the current professional and episode.
  const writes = new Map();
  const uncertain = new Set();
  async function track(id, task) {
    try {
      const result = await task;
      if (Array.isArray(result?.reports) && !result.error && !result.warning) uncertain.delete(id);
      else uncertain.add(id);
    } catch { uncertain.add(id); }
    finally { writes.delete(id); }
  }

  function create(send = payload => chrome.runtime.sendMessage(payload), readNotes, surgical) {
    let toggleResult, episode, grid, box, modal, data, pending, workspace, generation = 0;
    let cancelRead, disconnectTrend, retryTimer, lastRead = 0, recovery = '';
    function cancelRecovery() { clearTimeout(retryTimer); recovery = ''; }
    function recover(event) {
      if (!box?.isConnected || !onEpisode(episode) || document.hidden || navigator.onLine === false) return;
      if (event?.type === 'online') {
        if (modal) return globalThis.HhrFichaEvolutionReferences?.reconnect?.(modal);
        workspace?.reconnect?.();
      }
      if (modal || pending) return;
      if (recovery === 'online' && event?.type !== 'online') return;
      if (recovery || (data && lastRead && Date.now() - lastRead >= 180_000)) void request('read', undefined, true);
    }
    const releaseTrend = () => { disconnectTrend?.(); disconnectTrend = null; };
    const close = () => {
      releaseTrend();
      if (toggleResult) box?.querySelector('.hhr-labs-quick')?.removeAttribute('aria-pressed');
      toggleResult = null;
      grid?.mark();
      modal?.querySelector('dialog[open]')?.close();
      modal?.close?.();
      if (modal) workspace?.detail(false);
      modal?.remove(); modal = null;
    };
    const invalidate = () => {
      generation++;
      cancelRead?.(); cancelRead = null;
      cancelRecovery();
      lastRead = 0; data = pending = null;
      close();
      grid = null;
    };
    // A route change can precede the next DOM refresh by a frame.
    const canResume = () => {
      if (!box || onEpisode(episode)) return !!box;
      clear();
      return false;
    };
    const accessChanged = message => {
      if (message?.type !== 'RAYEN_NURSING_HANDOFF_ACCESS_CHANGED' || !canResume()) return;
      invalidate();
      workspace?.refreshReferences(!message.registrationError && !document.hidden);
      if (message.registrationError) paint('Comprueba que tu cuenta HHR corresponda al RUN de Eloísa.', true);
      else if (!document.hidden) void request('read');
    };
    let blurred = false;
    function blur() { blurred = !document.hidden; }
    function focus() {
      if (blurred && !document.hidden && canResume()) { workspace?.refreshVitals(); recover(); }
      blurred = false;
    }
    function visibility() {
      if (!canResume()) return;
      blurred = false;
      workspace?.refreshReferences(!document.hidden);
      if (document.hidden) {
        invalidate();
        box?.replaceChildren();
      } else if (box && !pending) void request('read');
    }
    const clear = () => {
      blurred = false;
      globalThis.removeEventListener?.('online', recover);
      globalThis.removeEventListener?.('blur', blur);
      globalThis.removeEventListener?.('focus', focus);
      document.removeEventListener('visibilitychange', visibility);
      globalThis.chrome?.runtime?.onMessage?.removeListener(accessChanged);
      invalidate();
      workspace?.clear();
      workspace = null;
      box?.remove();
      box = episode = null;
    };
    function dialog(heading, allowInline = false) {
      close();
      const rail = workspace?.rail;
      const inline = rail && allowInline;
      if (inline) workspace.detail(true);
      const d = modal = el(inline ? 'section' : 'dialog', '', 'hhr-labs-dialog');
      d.setAttribute('aria-label', heading);
      const head = el('div', '', 'hhr-labs-head');
      if (inline) {
        const back = button('Resumen', () => { close(); workspace?.resume(); }, 'Volver al resumen');
        back.className = 'hhr-rail-back';
        head.append(back);
      }
      head.append(el('strong', heading), button('', () => {
        close();
        if (inline) workspace?.resume();
      }, 'Cerrar'));
      d.append(head);
      d.addEventListener('close', () => {
        d.remove();
        if (modal === d) { releaseTrend(); modal = null; }
      });
      (rail || document.body).append(d);
      return d;
    }
    function showDetail(d) {
      if (d.matches('dialog')) return d.showModal();
      d.tabIndex = -1;
      (d.querySelector('[autofocus]') || d).focus({ preventScroll:true });
      const panel = d.parentElement;
      panel.scrollTop = panel.scrollHeight > panel.clientHeight ? d.offsetTop : 0;
    }

    function history(s, trigger) {
      if (trigger.hasAttribute('aria-expanded')) { close(); workspace?.resume(); return; }
      const d = dialog(s.name, true);
      if (workspace?.rail) trigger.setAttribute('aria-expanded', 'true');
      disconnectTrend = globalThis.HhrFichaLabTrend.render(d, s, el);
      showDetail(d);
    }
    function readVitals(encId, lookbackDays) {
      if (!onEpisode(encId) || document.hidden) return;
      return send({ type:globalThis.HhrRayenMessageContract?.types.EVOLUTION_NOTES_REQUEST, encId, lookbackDays, vitalControls:true });
    }
    function radiology() {
      const id = episode, owner = box;
      const current = () => owner === box && !document.hidden && id === episode && onEpisode(id);
      const consult = (action, examId) => current() && send({ type:globalThis.HhrRayenMessageContract?.types.EPISODE_LABS_REQUEST, action, examId, encId:id });
      const done = () => { close(); workspace?.resume(); };
      const open = (result,index) => {
        if (!workspace?.rail || !current()) return;
        const d = dialog('Radiología · TAC',true);
        const valid = () => modal === d && d.isConnected && current();
        const draftAction = workspace.draftAction;
        globalThis.HhrFichaRadiology.open({d,current:valid,done,consult,el,button,previewPdf,result,index,draftAction});
        showDetail(d);
      };
      return globalThis.HhrFichaRadiology.history({encounter:id,current,consult,el,button,open,link:() => current() && request('connect')});
    }
    function reference(key) {
      if (!workspace?.rail || !onEpisode(episode) || document.hidden) return;
      const encounter = episode;
      toggleResult = globalThis.HhrFichaEvolutionReferences?.open({
        key,encounter,send,readNotes,el,button,workspace,dialog,showDetail,data,grid,surgical,
        live:panel => modal === panel && encounter === episode && onEpisode(encounter),
      });
      if (toggleResult) box.querySelector('.hhr-labs-quick')?.setAttribute('aria-pressed','true');
    }
    function analysis() {
      if (!workspace?.rail || !onEpisode(episode)) return;
      const panel = dialog('Signos vitales', true);
      const current = () => modal === panel && panel.isConnected && !document.hidden && onEpisode(episode);
      globalThis.HhrFichaVitalAnalysis?.mount({ panel, episode, send, current, resume:workspace.resume, el, button,
        back:() => { close(); workspace?.resume(); } });
      showDetail(panel);
    }
    function labHeader() {
      const head = el('div', '', 'hhr-labs-head');
      head.append(el('strong', 'Laboratorio'));
      return head;
    }
    function copyResults(all) {
      if (!data || pending || !onEpisode(episode)) return;
      const ticket = generation;
      const { variables, days } = presentation.prepare(all, data.reports);
      const d = dialog(workspace?.rail ? 'Resultados para Evolución' : 'Copiar resultados', true);
      d.classList.add('hhr-labs-copy-dialog');
      const current = () => modal === d && d.isConnected && (!d.matches('dialog') || d.open) &&
        ticket === generation && !document.hidden && onEpisode(episode);
      const byVariable = new Set();
      const byDay = new Set(days.slice(0, 1));
      let chosen = byVariable;
      const modes = el('div', '', 'hhr-labs-modes');
      const trends = button('Por variable', () => show(byVariable));
      const dates = button('Por día', () => show(byDay));
      dates.disabled = !days.length;
      modes.append(trends, dates);
      const list = el('div', '', 'hhr-labs-scroll');
      const search = searchField('Buscar variable', list);
      const hint = el('span', '', 'hhr-labs-caption');
      const reset = button('Limpiar', () => {
        chosen.clear();
        for (const input of list.querySelectorAll('input')) input.checked = false;
        update();
      }, 'Limpiar selección');
      const tools = el('div', '', 'hhr-labs-copy-tools');
      tools.append(hint, reset);
      const preview = el('textarea');
      preview.readOnly = true;
      preview.spellcheck = false;
      preview.setAttribute('aria-label', 'Vista previa');
      const status = el('span');
      status.setAttribute('role', 'status');
      const copy = button('Copiar', async () => {
        if (!current()) { if (modal === d) close(); return; }
        const text = format();
        if (!text || text !== preview.value) return update();
        copy.disabled = true;
        try {
          await globalThis.HhrSharedUtils.copyText(text, { fallbackArea: preview });
          if (current() && text === format()) {
            status.textContent = 'Copiado al portapapeles';
            workspace?.resume();
          }
        } catch {
          if (!current() || text !== format()) return;
          preview.focus();
          preview.select();
          status.textContent = 'Copia el texto seleccionado con ⌘C o Ctrl+C.';
        } finally {
          if (current()) copy.disabled = !preview.value;
        }
      });
      const foot = el('div', '', 'hhr-labs-foot');
      foot.append(status, copy);
      const format = () => {
        const rows = chosen === byDay ? days.filter(day => chosen.has(day)).reverse() : [...chosen];
        return rows.map(row => row.text).join('\n');
      };
      const action = workspace?.draftAction?.(current, () => {
        const value = format();
        return value === preview.value ? value : '';
      }, status, 'Insertar laboratorio en evolución');
      if (action) foot.append(action.control);
      function update() {
        preview.value = format();
        action?.reset();
        copy.disabled = reset.disabled = !preview.value;
        const noun = chosen === byDay ? 'día' : 'variable';
        status.textContent = chosen.size + ' ' + noun + (chosen.size === 1 ? '' : 's');
      }
      function renderOptions() {
        list.replaceChildren();
        const key = token(search.value);
        for (const item of chosen === byDay ? days : variables) {
          if (key && !item.search.includes(key)) continue;
          const label = el('label');
          if (item.description) label.title = item.description;
          const input = el('input');
          input.type = 'checkbox';
          input.checked = chosen.has(item);
          input.addEventListener('change', () => {
            if (input.checked) chosen.add(item);
            else chosen.delete(item);
            update();
          });
          label.append(input, el('span', item.label), el('span', item.meta));
          list.append(label);
        }
        if (!list.childElementCount) list.append(el('span', 'Sin coincidencias', 'hhr-labs-caption'));
        list.scrollTop = 0;
      }
      function show(selection) {
        chosen = selection;
        const daily = chosen === byDay;
        trends.setAttribute('aria-pressed', String(!daily));
        dates.setAttribute('aria-pressed', String(daily));
        search.value = '';
        search.hidden = daily;
        d.toggleAttribute('data-by-day', daily);
        hint.textContent = historyLimit(data) || (daily
          ? 'Un párrafo por informe, en orden cronológico' : 'Un examen por línea, del más antiguo al más reciente');
        preview.placeholder = daily ? 'Selecciona uno o más días' : 'Selecciona una o más variables';
        renderOptions();
        update();
      }
      search.addEventListener('input', renderOptions);
      d.append(modes, search, list, tools, preview, foot);
      show(byVariable);
      showDetail(d);
    }
    function configure(all, visible) {
      const d = dialog('Exámenes visibles');
      const chosen = new Set(visible.map(s => s.id));
      const list = el('div', '', 'hhr-labs-scroll');
      const search = searchField('Buscar examen', list);
      const count = el('span');
      count.setAttribute('role', 'status');
      const save = button('Guardar', () => {
        const selected = [...chosen].map(id => JSON.parse(id));
        close();
        void request('select', selected);
      });
      const update = () => {
        save.disabled = !chosen.size;
        count.textContent = chosen.size + ' de ' + selectionLimit + ' seleccionados';
        for (const input of list.querySelectorAll('input')) input.disabled = !input.checked && chosen.size >= selectionLimit;
      };
      const groups = new Map();
      const sorted = [...all].sort((a,b) => a.section.localeCompare(b.section, 'es') || a.name.localeCompare(b.name, 'es'));
      for (const s of sorted) {
        const title = s.section || 'Otros';
        if (!groups.has(title)) {
          const group = el('fieldset');
          group.append(el('legend', title));
          list.append(group);
          groups.set(title, group);
        }
        const label = el('label');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = chosen.has(s.id);
        input.addEventListener('change', () => { if (input.checked) chosen.add(s.id); else chosen.delete(s.id); update(); });
        label.dataset.search = token([title, s.name, s.short].join(' '));
        label.append(input, el('span', s.name), el('span', s.unit));
        groups.get(title).append(label);
      }
      const empty = el('div', 'Sin coincidencias', 'hhr-labs-caption');
      empty.hidden = true;
      list.append(empty);
      search.addEventListener('input', () => {
        const key = token(search.value);
        let matches = 0;
        for (const group of groups.values()) {
          const before = matches;
          for (const label of group.querySelectorAll('label')) {
            label.hidden = !label.dataset.search.includes(key);
            if (!label.hidden) matches++;
          }
          group.hidden = matches === before;
        }
        empty.hidden = matches > 0;
      });
      const foot = el('div', '', 'hhr-labs-foot');
      foot.append(count, save);
      update();
      d.append(el('div', 'Selección compartida con el equipo en este episodio.', 'hhr-labs-caption'), search, list, foot);
      d.showModal();
    }
    // The compact HHR series exclude some specimens and do not store Syslab's PDF links.
    // Resolve a fresh batch for this episode only when the list is requested.
    async function examList() {
      if (!episode || !onEpisode(episode)) return;
      const d = dialog('Exámenes realizados');
      d.classList.add('hhr-labs-reports');
      const id = episode;
      const current = () => modal === d && d.open && box?.isConnected && !document.hidden && episode === id && onEpisode(id);
      const status = el('div', 'Consultando informes…', 'hhr-labs-caption');
      status.setAttribute('role', 'status');
      d.append(status);
      d.showModal();
      const types = globalThis.HhrRayenMessageContract?.types;
      let response;
      try { response = await send({ type: types?.EPISODE_LABS_REQUEST, action: 'search', encId: id }); }
      catch { response = null; }
      if (!current()) return;
      if (response?.link) {
        status.textContent = 'Vuelve a vincular tu cuenta para consultar los informes.';
        d.append(button('Vincular HHR', () => { close(); void request('connect'); }));
        return;
      }
      const { exams, batchId, patient, error } = response || {};
      if (error || !Array.isArray(exams) || !batchId || !patient?.run) {
        status.textContent = error || 'No se pudieron verificar los informes del episodio.';
        d.append(button('Reintentar', examList));
        return;
      }
      const identity = [patient.name, patient.run].filter(Boolean).join(' · ');
      const who = el('div', identity, 'hhr-labs-caption');
      d.insertBefore(who, status);
      if (!exams.length) {
        status.textContent = 'Sin informes desde siete días antes del ingreso.';
        return;
      }
      const list = el('div', '', 'hhr-labs-scroll');
      const search = searchField('Buscar examen o fecha', list);
      const count = el('span');
      count.setAttribute('role', 'status');
      let opening = false;
      async function openPdf(row) {
        if (!current() || opening) return;
        if (navigator.pdfViewerEnabled === false) {
          status.textContent = 'Activa el visor de PDF de Chrome para imprimir en esta pestaña.';
          return;
        }
        opening = true;
        for (const item of rows) item.pdf.disabled = true;
        status.textContent = '';
        count.textContent = 'Verificando…';
        let result;
        try { result = await send({ type: types?.EPISODE_LABS_REQUEST, action: 'pdf', encId: id, batchId, examId: row.id }); }
        catch { result = null; }
        if (!current()) return;
        opening = false;
        for (const item of rows) item.pdf.disabled = false;
        updateCount();
        if (!result?.pdfBase64) {
          status.textContent = result?.link ? 'Vuelve a vincular HHR.' : result?.error || 'No se pudo verificar el PDF.';
          return;
        }
        try { previewPdf(d, identity, row, result.pdfBase64, current); }
        catch { status.textContent = 'No se pudo mostrar el PDF. Vuelve a consultar el informe.'; }
      }
      const rows = exams.map(exam => {
        const time = minute(exam.time || '');
        const date = [exam.date, time].filter(Boolean).join(' ');
        const titles = exam.exams || [];
        const labels = [...new Set(titles.map(reportLabel).filter(Boolean))];
        if (!labels.length) labels.push('Informe de laboratorio');
        const names = labels.join(' · ');
        const key = token([date, names, ...titles].join(' '));
        const row = { id: exam.id, date, key, node: el('div', '', 'hhr-labs-report') };
        row.pdf = button('PDF', () => openPdf(row), 'Imprimir PDF · ' + date + ' · ' + names);
        const stamp = el('time', exam.date);
        if (time) stamp.append(el('span', time));
        const description = el('span');
        labels.forEach((label, i) => {
          if (i) description.append(' ');
          description.append(el('span', label + (i < labels.length - 1 ? ' ·' : '')));
        });
        row.node.append(stamp, description, row.pdf);
        list.append(row.node);
        return row;
      });
      function updateCount() {
        const shown = rows.filter(row => !row.node.hidden).length;
        if (opening) return;
        count.textContent = shown === rows.length ? shown + (shown === 1 ? ' informe' : ' informes') : shown + ' de ' + rows.length + ' informes';
        status.textContent = shown ? '' : 'Sin coincidencias';
      }
      search.addEventListener('input', () => {
        const key = token(search.value);
        for (const row of rows) row.node.hidden = !row.key.includes(key);
        list.scrollTop = 0;
        updateCount();
      });
      updateCount();
      const filters = el('div', '', 'hhr-labs-filters');
      filters.append(search, count);
      d.insertBefore(filters, status);
      d.append(list);
      if (document.activeElement === d.querySelector('button')) search.focus();
    }

    function paint(error, link = false) {
      const { all, visible, latestDay } = seriesOf(data || { reports: [] });
      const head = labHeader();
      const id = episode;
      const live = run => () => {
        if (!pending && head.isConnected && box?.contains(head) && onEpisode(id) && !document.hidden) run();
      };
      if (link) {
        head.append(button('Vincular HHR', live(() => request('connect')), 'Vincular mi cuenta de HHR en este equipo'));
        grid = null;
        box.replaceChildren(head);
        if (error) box.append(el('div', error, 'hhr-labs-caption'));
        return;
      }
      const icon = (name, title, click) => {
        const btn = button('', live(click), title);
        btn.className = 'hhr-labs-' + name;
        btn.dataset.label = { copy:'Copiar resultados', list:'Informes PDF', configure:'Configurar',
          sync:'Sincronizar' }[name];
        head.append(btn);
      };
      if (visible.length) head.append(Object.assign(button('',live(()=>toggleResult ? close() : reference('labs')),
        'Seleccionar resultados visibles'),{className:'hhr-labs-quick'}));
      if (all.length) icon('copy', 'Copiar o insertar resultados', () => copyResults(all));
      icon('list', 'Ver exámenes realizados y abrir PDF', examList);
      if (all.length) icon('configure', 'Configurar exámenes visibles', () => configure(all, visible));
      icon('sync', 'Sincronizar con Syslab', () => request('sync'));
      head.setAttribute('aria-busy', 'false');
      if (data?.syncedAt) {
        const stamp = new Date(data.syncedAt).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Pacific/Easter' });
        head.firstChild.title = 'Última sincronización ' + stamp;
      }
      const header = [head];
      if (error) header.push(el('div', error, 'hhr-labs-caption'));
      if (historyLimit(data)) header.push(el('div', historyLimit(data), 'hhr-labs-caption'));
      if (!visible.length) {
        grid = null;
        if (!error && !pending) header.push(el('div', all.length ? 'Configura los exámenes visibles.' : 'Sin resultados visibles.', 'hhr-labs-caption'));
        box.replaceChildren(...header);
        return;
      }
      if (latestDay) head.firstChild.append(el('small', latestDay, 'hhr-lab-date'));
      if (grid?.host.parentNode !== box) {
        const current = resultGrid((series, btn) => {
          if (pending || document.hidden || grid !== current || !current.host.isConnected) return;
          if (!box?.contains(current.host) || !onEpisode(id)) return;
          if (toggleResult) toggleResult(series); else history(series,btn);
        });
        grid = current;
        box.replaceChildren(grid.host);
      }
      while (grid.host.previousSibling) grid.host.previousSibling.remove();
      box.prepend(...header);
      grid.render(visible);
      const latest = visible.reduce((a,s) => a.at > s.points[0].at ? a : s.points[0],visible[0].points[0]);
      globalThis.HhrFichaNews?.register?.(grid.host,id,error || pending ? null : latest.label);
    }
    async function request(action, selected, background = false) {
      if (pending) return;
      cancelRecovery();
      if ((!background || toggleResult) && workspace?.rail) close();
      const ticket = ++generation;
      pending = action;
      if (action === 'read') {
        const head = labHeader();
        head.setAttribute('role', 'status');
        head.append(el('span', 'Consultando…', 'hhr-labs-caption'));
        if (background && data) {
          const stamp = new Date(lastRead).toLocaleTimeString('es-CL', {hour:'2-digit', minute:'2-digit', timeZone:'Pacific/Easter'});
          head.lastChild.textContent = 'Actualizando · consulta anterior ' + stamp;
          box.firstChild.replaceWith(head);
          grid?.disable();
        } else {
          grid = null;
          box.replaceChildren(head);
        }
      } else {
        grid?.disable();
        const head = box.querySelector('.hhr-labs-head');
        head.setAttribute('aria-busy', 'true');
        for (const item of head.querySelectorAll('button')) item.disabled = true;
        if (action === 'sync') {
          const sync = head.querySelector('.hhr-labs-sync');
          sync.dataset.label = sync.title = 'Sincronizando…';
          sync.setAttribute('aria-label', sync.title);
        }
      }
      const type = globalThis.HhrRayenMessageContract?.types.EPISODE_LABS_REQUEST;
      let result;
      try {
        const saving = writes.get(episode);
        if (saving) {
          await saving;
          if (ticket !== generation || !box) return;
          if (!onEpisode(episode)) return clear();
        }
        const task = send({ type, encId: episode, action, ...(selected ? { selected } : {}) });
        if (action === 'sync' || action === 'select') writes.set(episode, track(episode, task));
        if (action === 'read') {
          let timer;
          const deadline = new Promise(resolve => {
            timer = setTimeout(() => resolve({ transient:true, error:'HHR tardó en responder.' }), 20_000);
            cancelRead = () => { clearTimeout(timer); resolve(null); };
          });
          try {
            result = await Promise.race([task, deadline]);
          } finally {
            clearTimeout(timer);
            if (ticket === generation) cancelRead = null;
          }
        } else result = await task;
      } catch { result = null; }
      if (ticket !== generation || !box) return;
      if (!onEpisode(episode)) return clear();
      pending = null;
      if (document.hidden) return;
      if (action === 'connect') {
        paint(result?.ok ? 'Confirma en HHR y vuelve a la ficha.' : 'No se pudo abrir HHR.', true);
      } else if (result?.link) {
        data = null;
        paint('', true);
      } else if (Array.isArray(result?.reports)) {
        lastRead = Date.now();
        data = result;
        paint(result.warning || (uncertain.has(episode) ? 'Actualización sin confirmar. Se muestra lo guardado en HHR.' : ''));
      } else {
        data = null;
        paint(result?.error || 'No se pudo actualizar el resumen.');
        if (action === 'read') {
          if (result?.transient === true || (navigator.onLine === false && !result)) {
            recovery = background ? 'online' : 'retry';
            if (!background && navigator.onLine !== false) retryTimer = setTimeout(recover, 1500);
          }
          const retry = button('Reintentar', () => {
            if (ticket === generation && retry.isConnected && onEpisode(episode)) void request('read');
          }, 'Reintentar la lectura de laboratorio');
          box.querySelector('.hhr-labs-caption').append(' ', retry);
        }
      }
    }

    function refresh(encId, main) {
      const card = encId && main && globalThis.HhrEloisaMap.vitalCardOf(main);
      if (!card && encId && episode === String(encId) && workspace?.retain(main, null)) return;
      if (!card) { if (box) clear(); return; }
      if (episode !== String(encId)) {
        clear();
        episode = String(encId);
        box = el('div', '', 'hhr-episode-labs');
        card.append(box);
        globalThis.chrome?.runtime?.onMessage?.addListener(accessChanged);
        globalThis.addEventListener?.('online', recover);
        globalThis.addEventListener?.('blur', blur);
        globalThis.addEventListener?.('focus', focus);
        document.addEventListener('visibilitychange', visibility);
        if (!document.hidden) void request('read');
      }
      if (!workspace?.retain(main, card)) {
        workspace?.clear();
        workspace = globalThis.HhrFichaEvolutionWorkspace?.create(card, box, episode, close, {
          readVitals, analysis, radiology, surgical, el, button, reference:readNotes && reference,
        });
      }
      const host = workspace?.rail || card;
      if (box.parentElement !== host) host.append(box);
    }
    return { refresh, clear };
  }
  globalThis.HhrFichaLabs = Object.freeze({ create, seriesOf, change });
})();
