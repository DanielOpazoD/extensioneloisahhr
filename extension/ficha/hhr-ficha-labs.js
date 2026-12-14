/* Read-only clinical values. Preferences are shared within the episode. */
(() => {
  'use strict';
  const presets = [
    ['Hb', /^(hemoglobina|hb)$/], ['RGB', /^(recuento (de )?)?(leucocitos|globulos blancos|rgb)$/],
    ['Na', /^(sodio(?: *\( *na *\))?|na)$/], ['K', /^(potasio(?: *\( *k *\))?|k)$/], ['Creat', /^(creatinina|crea|creat)$/],
    ['BUN', /^(nitrogeno ureico(?: *\( *bun *\))?|bun)$/], ['PCR', /^(proteina c reactiva|pcr)$/], ['Trop', /^troponina\b/],
    ['HCO₃', /^(?:hco3\s*[-−]?(?:\s+actual)?|bicarbonato(?:\s+actual)?(?:\s*\(\s*hco3\s*[-−]?\s*\))?)$/],
    ['Cl', /^(?:cl[-−]?|(?:cloro|cloruros?)(?:\s*\(\s*cl\s*[-−]?\s*\))?)$/],
  ];
  const token = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const number = value => /^[+-]?\d+(?:[.,]\d+)?$/.test(value) && !/^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(value)
    ? Number(value.replace(',', '.')) : null;
  const presentation = globalThis.HhrFichaLabCopy;
  // Display only. The original section/name/unit tuple identifies a series in HHR.
  const isUrea = name => /^(uremia|urea)\b/.test(token(name));
  const hiddenTests = new Set([
    'baciliformes', 'basofilos', 'blastos', 'juveniles', 'mielocitos', 'monocitos', 'promielocitos', 'rdw',
    'recuentohematies', 'recuentodehematies', 'chcm', 'conchbcorpmediachcm', 'hcm', 'hbcorpmediahcm',
    'vcm', 'volcorpmediovcm', 'co2total', 'so2c',
  ]);
  const cleanTitle = text => text.replace(/#\s*nuevo\b/gi, '').replace(/^\s*\+\s*/, '')
    .replace(/\s+/g, ' ').trim().replace(/\bVFG MDRD (HOMBRE|MUJER)\b/gi, (_, sex) => 'VFG MDRD (' + sex.toLowerCase() + ')');
  const sectionNames = new Map([
    ['hemograma', 'Hemograma'], ['bioquimica', 'Bioquímica'], ['gases venosos', 'Gases venosos'],
    ['gases arteriales', 'Gases arteriales'], ['coagulacion', 'Coagulación'], ['general', 'General'],
  ]);
  function sectionLabel(section) {
    const title = cleanTitle(section);
    if (/^(?:crea(?:tinina)?\s*\+\s*)?vfg\s+mdrd\b/i.test(title)) return 'Función renal';
    return sectionNames.get(token(title)) || title;
  }
  const unitLabel = unit => unit.trim().replace(/^o\/o$/i, '%')
    .replace(/^1[0o]\s*\^\s*([36])\s*\/\s*[uµμ]l$/i, (_, power) => power === '3' ? '10³/µL' : '10⁶/µL');
  function displayName(name) {
    const title = cleanTitle(name);
    return sectionNames.get(token(title)) || title
      .replace(/^creatinina\s*\+\s*VFG MDRD\b/i, 'Creatinina · VFG MDRD')
      .replace(/^recuento (?:de )?leucocitos$/i, 'Recuento de leucocitos')
      .replace(/^nitrogeno ureico$/i, 'Nitrógeno ureico').replace(/^proteina c reactiva$/i, 'Proteína C reactiva')
      .replace(/\(\s*(Na|K)\s*\)/g, '($1)');
  }
  const minute = label => label.replace(/(\d{1,2}:\d{2}):\d{2}\b/, '$1');
  const onEpisode = id => !globalThis.HhrEloisaMap || String(globalThis.HhrEloisaMap.episodeOf(location)) === id;
  function seriesOf({ reports, selected }) {
    const map = new Map(), serum = new Map();
    for (const [report, { at, label, values }] of reports.entries()) {
      const seen = new Set();
      for (const [index, [section, name, unit, result]] of values.entries()) {
        const fields = [section, name, unit];
        const id = JSON.stringify(fields);
        if (!map.has(id)) {
          const title = displayName(name);
          const key = token(title);
          if (isUrea(title) || hiddenTests.has(key.replace(/[^a-z0-9]/g, ''))) continue;
          const preset = presets.find(([_, test]) => test.test(key));
          const view = presentation.describe(key, token(section), unitLabel(unit), preset?.[0]);
          if (!view) continue;
          const series = { id, fields, name: view.name || title, section: view.serum ? 'Bioquímica' : sectionLabel(section),
            short: view.name || preset?.[0] || title, points: [], ...view };
          if (view.serum && !serum.has(view.key)) serum.set(view.key, series);
          map.set(id, view.serum ? serum.get(view.key) : series);
        }
        const series = map.get(id);
        const n = number(result);
        if (series.serum) {
          const signature = JSON.stringify([series.unit, n ?? result]);
          if (seen.has(signature)) continue;
          seen.add(signature);
        }
        const point = presentation.format(series, result, n);
        series.points.push({ at, label: minute(label), report, index, ...point });
      }
    }
    const all = [...new Set(map.values())];
    for (const series of all) series.points.sort((a,b) => b.at - a.at);
    all.sort((a,b) => b.points[0].at - a.points[0].at);
    // A previous shared selection may still contain Uremia. Only show a
    // genuine BUN result in its place, never convert or relabel the value.
    const bun = all.find(s => s.short === 'BUN');
    function resolve(key) {
      if (isUrea(key[1])) return bun;
      const exact = map.get(JSON.stringify(key));
      if (exact || !serum.size) return exact;
      const view = presentation.describe(token(key[1]), token(key[0]), unitLabel(key[2]));
      return view?.serum && serum.get(view.key);
    }
    const visible = selected ? [...new Set(selected.map(resolve).filter(Boolean))]
      : presets.map(([name]) => all.find(s => s.short === name)).filter(Boolean);
    return { all, visible };
  }
  function change({ points: [a, b], unit }) {
    if (!unit || !b || a.n == null || b.n == null || a.at === b.at) return '';
    return a.n > b.n ? '↑' : a.n < b.n ? '↓' : '→';
  }
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, click, title = label) {
    const btn = el('button', label);
    btn.type = 'button';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', click);
    return btn;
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
  function svg(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }
  // Give the latest measurement first choice. In a cluster, the cursor and history
  // still expose every value even when there is no room for a permanent label.
  function labelDots(plot, dots) {
    const placed = [];
    for (const { x, y, point } of [...dots].reverse()) {
      const half = point.result.length * 4.5 + 3;
      if (half > 100) continue;
      const cx = Math.max(half, Math.min(400 - half, x));
      const positions = y > 68 ? [y + 15, y - 15] : [y - 15, y + 15];
      const cy = positions.find(pos => pos >= 8 && pos <= 128 &&
        !placed.some(p => Math.abs(p.x - cx) < p.half + half && Math.abs(p.y - pos) < 19) &&
        !dots.some(p => Math.abs(p.x - cx) < half + 5 && Math.abs(p.y - pos) < 13));
      if (cy == null) continue;
      const label = svg('text', { x:cx, y:cy, 'text-anchor':'middle', 'dominant-baseline':'central' });
      label.textContent = point.result;
      placed.push({ x:cx, y:cy, half, label });
    }
    plot.append(...placed.reverse().map(p => p.label));
  }
  function graph({ points, unit, name, platelets, rounded }) {
    if (!unit || points.length < 2) return null;
    const valid = points.filter(p => p.n != null).reverse();
    if (valid.length < 2) return null;
    const start = valid[0].at, span = valid.at(-1).at - start;
    if (!span) return null;
    const low = Math.min(...valid.map(p => p.n)), high = Math.max(...valid.map(p => p.n));
    const decimal = n => platelets ? presentation.count(n) : String(rounded ? Math.round(n) : n).replace('.', ',');
    const range = el('span', '[' + decimal(low) + ' – ' + decimal(high) + ']', 'hhr-labs-range');
    range.title = 'Mínimo y máximo de los resultados numéricos';
    const chart = el('div', '', 'hhr-labs-chart');
    chart.tabIndex = 0;
    chart.setAttribute('role', 'slider');
    chart.setAttribute('aria-label', 'Tendencia de ' + name);
    chart.setAttribute('aria-valuemin', '1');
    chart.setAttribute('aria-valuemax', String(valid.length));
    const plot = svg('svg', { viewBox: '0 0 400 136', 'aria-hidden': 'true' });
    const fade = svg('linearGradient', { id: 'hhr-labs-fade', gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: 12, y2: 136 });
    fade.append(svg('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': .16 }),
      svg('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }));
    plot.append(fade);
    for (const y of [24, 68, 112]) plot.append(svg('line', { x1: 12, x2: 388, y1: y, y2: y }));
    // Keep real time spacing. Never connect across a limit or qualitative result.
    const dots = [];
    let prev;
    for (const p of [...points].reverse()) {
      if (p.n == null) { prev = null; continue; }
      const x = 12 + (p.at - start) / span * 376;
      const y = low === high ? 68 : 112 - (p.n - low) / (high - low) * 88;
      if (prev && x > prev.x) {
        const path = 'M' + prev.x + ' ' + prev.y + 'L' + x + ' ' + y;
        plot.append(svg('path', { d: path + 'V132H' + prev.x + 'Z', fill: 'url(#hhr-labs-fade)' }),
          svg('path', { d: path, stroke: 'currentColor', 'stroke-width': 2.25, 'stroke-linecap': 'round' }));
      }
      dots.push({ x, y, point: p });
      prev = { x, y };
    }
    const guide = svg('line', { y1: 6, y2: 130, class: 'hhr-labs-guide' });
    const halo = svg('circle', { r: 10, class: 'hhr-labs-halo' });
    const cursor = svg('circle', { r: 4.5, class: 'hhr-labs-cursor' });
    plot.append(guide, ...dots.map(({ x, y }) => svg('circle', { cx: x, cy: y, r: 3.5 })), halo, cursor);
    labelDots(plot, dots);
    const tip = el('div', '', 'hhr-labs-tip');
    tip.setAttribute('aria-hidden', 'true');
    const value = el('strong'), stamp = el('span');
    tip.append(value, stamp);
    chart.append(plot, tip);
    let index;
    function show(i, active = true) {
      chart.toggleAttribute('data-active', active);
      if (i === index) return;
      index = i;
      const { x, y, point } = dots[i];
      for (const node of [halo, cursor]) {
        node.setAttribute('cx', x);
        node.setAttribute('cy', y);
      }
      guide.setAttribute('x1', x);
      guide.setAttribute('x2', x);
      tip.style.left = 'clamp(var(--tip-half), ' + (x / 4) + '%, 100% - var(--tip-half))';
      tip.style.top = (y / 136 * 100) + '%';
      tip.classList.toggle('is-below', y < 68);
      value.textContent = point.result + ' ' + unit;
      stamp.textContent = point.label;
      chart.setAttribute('aria-valuenow', String(i + 1));
      chart.setAttribute('aria-valuetext', point.label + ', ' + value.textContent);
    }
    function track(event) {
      const rect = plot.getBoundingClientRect();
      const x = (event.clientX - rect.left) * 400 / rect.width;
      const y = (event.clientY - rect.top) * 136 / rect.height;
      let nearest = 0;
      for (let i = 1; i < dots.length; i++) {
        const a = dots[nearest], b = dots[i];
        if (Math.abs(b.x - x) < Math.abs(a.x - x) ||
            (a.x === b.x && Math.abs(b.y - y) < Math.abs(a.y - y))) nearest = i;
      }
      show(nearest);
    }
    const last = dots.length - 1;
    const reset = () => show(last, false);
    if (points[0].n == null) chart.classList.add('hhr-labs-last-limit');
    chart.addEventListener('pointermove', track);
    chart.addEventListener('pointerdown', track);
    chart.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') reset(); });
    chart.addEventListener('blur', reset);
    chart.addEventListener('focus', () => show(index));
    chart.addEventListener('keydown', e => {
      const keys = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: last };
      if (!Object.hasOwn(keys, e.key)) return;
      e.preventDefault();
      show(Math.max(0, Math.min(last, keys[e.key])));
    });
    reset();
    return { chart, range };
  }
  // These aliases describe a report row only. Never use them to identify a numeric series.
  const reportLabels = new Map([
    ['proteina c reactiva', 'PCR'], ['uremia bun', 'BUN'], ['electrolitos plasmaticos', 'ELP'],
    ['gases venosos', 'GSV'], ['gases arteriales', 'GSA'], ['creatinina', 'CREAT'], ['cretinina', 'CREAT'],
    ['crea', 'CREAT'], ['proteinas totales', 'PROT TOT'], ['perfil hepatico', 'P. HEPÁTICO'],
    ['troponina i', 'TROP I'], ['troponina t', 'TROP T'], ['albumina', 'ALB'], ['hemograma', 'Hemograma'],
    ['glicemia', 'GLU'], ['glucosa', 'GLU'], ['ck total', 'CK'], ['trigliceridos', 'TG'], ['cetonemia', 'Cetonemia'],
  ]);
  function reportLabel(raw) {
    if (presentation.excluded(token(raw))) return '';
    const name = raw.replace(/triglic#ridos/gi, 'TG').replace(/#\s*(?:nuevo\b|\d+)?/gi, ' ')
      .trim().replace(/(?:^|\s*\+\s*)VFG\s+MDRD(?:\s*\(?\s*(?:hombre|mujer)\s*\)?)?/gi, ' ')
      .replace(/^[+.\s]+|[+.\s]+$/g, '').replace(/\s+/g, ' ');
    return reportLabels.get(token(name).replace(/\s*[-–]\s*/g, ' ')) || name;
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
    frame.src = url;
    viewer.append(frame);
    viewer.showModal();
  }
  function create(send = payload => chrome.runtime.sendMessage(payload)) {
    let episode, box, modal, data, pending, saving, workspace, generation = 0;
    const close = () => {
      box?.querySelector('[aria-expanded="true"]')?.removeAttribute('aria-expanded');
      modal?.querySelector('dialog[open]')?.close();
      modal?.close?.();
      if (modal) workspace?.detail(false);
      modal?.remove();
      modal = null;
    };
    const invalidate = () => {
      generation++;
      data = pending = null;
      close();
    };
    const accessChanged = message => {
      if (message?.type !== 'RAYEN_NURSING_HANDOFF_ACCESS_CHANGED' || !box) return;
      invalidate();
      workspace?.refreshScans(!message.registrationError && !document.hidden);
      if (message.registrationError) paint('Comprueba que tu cuenta HHR corresponda al RUN de Eloísa.', true);
      else if (!document.hidden) void request('read');
    };
    function visibility() {
      workspace?.refreshScans(!document.hidden);
      if (document.hidden) {
        invalidate();
        box?.replaceChildren();
      } else if (box && !pending) void request('read');
    }
    const clear = () => {
      document.removeEventListener('visibilitychange', visibility);
      globalThis.chrome?.runtime?.onMessage?.removeListener(accessChanged);
      invalidate();
      workspace?.clear();
      workspace = null;
      box?.remove();
      box = episode = saving = null;
    };
    function dialog(heading, allowInline = false) {
      close();
      const rail = workspace?.rail;
      const inline = rail && allowInline;
      if (inline) workspace.detail(true);
      const d = modal = el(inline ? 'section' : 'dialog', '', 'hhr-labs-dialog');
      d.setAttribute('aria-label', heading);
      const head = el('div', '', 'hhr-labs-head');
      head.append(el('strong', heading), button('', () => {
        close();
        if (inline) workspace?.resume();
      }, 'Cerrar'));
      d.append(head);
      d.addEventListener('close', () => { d.remove(); if (modal === d) modal = null; });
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
      const plot = graph(s), latest = s.points[0];
      const result = el('div', '', 'hhr-labs-stats');
      result.append(el('strong', latest.result), el('span', s.unit));
      if (plot) result.append(plot.range);
      result.append(el('time', latest.label));
      d.append(result, ...(plot ? [plot.chart] : []));
      if (s.points.length > 1) {
        const details = el('details'), list = el('div', '', 'hhr-labs-scroll');
        details.append(el('summary', 'Historial · ' + s.points.length + ' resultados'));
        function populate() {
          for (const p of s.points) {
            const row = el('div', '', 'hhr-labs-row');
            row.append(el('time', p.label), el('strong', p.result + ' ' + s.unit));
            list.append(row);
          }
          details.append(list);
        }
        if (plot) details.addEventListener('toggle', populate, { once:true });
        else { details.open = true; populate(); }
        d.append(details);
      }
      showDetail(d);
    }
    function readVitals(encId, lookbackDays) {
      if (!onEpisode(encId) || document.hidden) return;
      return send({ type:globalThis.HhrRayenMessageContract?.types.EVOLUTION_NOTES_REQUEST, encId, lookbackDays, vitalControls:true });
    }
    function radiology() {
      const id = episode;
      const current = () => !document.hidden && id === episode && onEpisode(id);
      const consult = (action, examId) => send({ type:globalThis.HhrRayenMessageContract?.types.EPISODE_LABS_REQUEST, action, examId, encId:id });
      const done = () => { close(); workspace?.resume(); };
      const open = (result,index) => {
        if (!workspace?.rail || !current()) return;
        const d = dialog('Radiología · TAC',true);
        const valid = () => modal === d && d.isConnected && current();
        globalThis.HhrFichaRadiology.open({d,current:valid,done,consult,el,button,previewPdf,result,index});
        showDetail(d);
      };
      return globalThis.HhrFichaRadiology.history({current,consult,el,button,open,link:() => request('connect')});
    }
    function analysis() {
      if (!workspace?.rail || !onEpisode(episode)) return;
      const panel = dialog('Signos vitales', true);
      const current = () => modal === panel && panel.isConnected && !document.hidden && onEpisode(episode);
      globalThis.HhrFichaVitalAnalysis.mount({ panel, episode, send, current, resume:workspace.resume, el, button,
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
      const d = dialog('Copiar resultados', true);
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
      function update() {
        preview.value = format();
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
        hint.textContent = daily ? 'Un párrafo por informe, en orden cronológico' : 'Un examen por línea, del más antiguo al más reciente';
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
        count.textContent = chosen.size + ' de ' + presets.length + ' seleccionados';
        for (const input of list.querySelectorAll('input')) input.disabled = !input.checked && chosen.size >= presets.length;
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
      const { all, visible } = seriesOf(data || { reports: [] });
      const head = labHeader();
      if (link) {
        head.append(button('Vincular HHR', () => request('connect'), 'Vincular mi cuenta de HHR en este equipo'));
        box.replaceChildren(head);
        if (error) box.append(el('div', error, 'hhr-labs-caption'));
        return;
      }
      const icon = (name, title, click) => {
        const btn = button('', click, title);
        btn.className = 'hhr-labs-' + name;
        btn.dataset.label = { copy:'Copiar resultados', list:'Informes PDF', configure:'Configurar',
          sync:pending === 'sync' ? 'Sincronizando…' : 'Sincronizar' }[name];
        btn.disabled = Boolean(pending);
        head.append(btn);
      };
      if (all.length) icon('copy', 'Copiar resultados', () => copyResults(all));
      icon('list', 'Ver exámenes realizados y abrir PDF', examList);
      if (all.length) icon('configure', 'Configurar exámenes visibles', () => configure(all, visible));
      icon('sync', pending === 'sync' ? 'Sincronizando…' : 'Sincronizar con Syslab', () => request('sync'));
      head.setAttribute('aria-busy', String(Boolean(pending)));
      if (data?.syncedAt) {
        const stamp = new Date(data.syncedAt).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Pacific/Easter' });
        head.firstChild.title = 'Última sincronización ' + stamp;
      }
      box.replaceChildren(head);
      if (error) box.append(el('div', error, 'hhr-labs-caption'));
      const grid = el('div', '', 'hhr-labs-grid');
      for (const s of visible) {
        const p = s.points[0];
        const title = [s.name, s.section, p.result, s.unit, p.label, 'Ver tendencia'].filter(Boolean).join(' · ');
        const btn = button('', () => history(s, btn), title);
        const value = s.short === 'PMN' ? p.result + '%' : p.result;
        const trend = change(s), number = el('strong',value);
        if (trend) number.append(el('span',' ' + trend,'hhr-lab-direction'));
        btn.append(el('span', s.short), number);
        grid.append(btn);
      }
      if (grid.childElementCount) box.append(grid);
      else if (!error && !pending) box.append(el('div', all.length ? 'Configura los exámenes visibles.' : 'Sin resultados visibles.', 'hhr-labs-caption'));
    }
    async function request(action, selected) {
      if (pending) return;
      if (workspace?.rail) close();
      const ticket = ++generation;
      pending = action;
      if (action === 'read') {
        const head = labHeader();
        head.setAttribute('role', 'status');
        head.append(el('span', 'Consultando…', 'hhr-labs-caption'));
        box.replaceChildren(head);
      } else paint();
      const type = globalThis.HhrRayenMessageContract?.types.EPISODE_LABS_REQUEST;
      let result;
      try {
        if (saving) {
          await saving;
          if (ticket !== generation || !box) return;
          if (!onEpisode(episode)) return clear();
        }
        const task = send({ type, encId: episode, action, ...(selected ? { selected } : {}) });
        if (action === 'sync' || action === 'select') saving = Promise.resolve(task).then(() => {}, () => {});
        result = await task;
      } catch { result = null; }
      if (ticket !== generation || !box) return;
      if (!onEpisode(episode)) return clear();
      pending = saving = null;
      if (document.hidden) return;
      if (action === 'connect') {
        paint(result?.ok ? 'Confirma en HHR y vuelve a la ficha.' : 'No se pudo abrir HHR.', true);
      } else if (result?.link) {
        data = null;
        paint('', true);
      } else if (Array.isArray(result?.reports)) {
        data = result;
        paint(result.warning);
      } else {
        data = null;
        paint(result?.error || 'No se pudo actualizar el resumen.');
        if (action === 'read') {
          const retry = button('Reintentar', () => request('read'), 'Reintentar la lectura de laboratorio');
          box.querySelector('.hhr-labs-caption').append(' ', retry);
        }
      }
    }
    function refresh(encId, main) {
      const section = encId && main?.querySelector('#vitalSignsEntry, #vitalSignEntryForm');
      const card = section && (section.matches('.MuiCard-root') ? section : section.querySelector(':scope > .MuiCard-root'));
      if (!card && encId && episode === String(encId) && workspace?.retain(main, null)) return;
      if (!card || section.closest('[hidden],dialog,[role="dialog"]')) { if (box) clear(); return; }
      if (episode !== String(encId)) {
        clear();
        episode = String(encId);
        box = el('div', '', 'hhr-episode-labs');
        card.append(box);
        globalThis.chrome?.runtime?.onMessage?.addListener(accessChanged);
        document.addEventListener('visibilitychange', visibility);
        if (!document.hidden) void request('read');
      }
      if (!workspace?.retain(main, card)) {
        workspace?.clear();
        workspace = globalThis.HhrFichaEvolutionWorkspace?.create(card, box, episode, close, { readVitals, analysis, radiology, el, button });
      }
      const host = workspace?.rail || card;
      if (box.parentElement !== host) host.append(box);
    }
    return { refresh, clear };
  }
  globalThis.HhrFichaLabs = Object.freeze({ create, seriesOf, change });
})();
