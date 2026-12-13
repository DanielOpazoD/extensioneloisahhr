/* Read-only clinical values. Preferences are shared within the episode. */
(() => {
  'use strict';
  const presets = [
    ['Hb', /^(hemoglobina|hb)$/], ['RGB', /^(recuento (de )?)?(leucocitos|globulos blancos|rgb)$/],
    ['Na', /^(sodio(?: *\( *na *\))?|na)$/], ['K', /^(potasio(?: *\( *k *\))?|k)$/], ['Creat', /^(creatinina|crea)$/],
    ['BUN', /^(nitrogeno ureico(?: *\( *bun *\))?|bun)$/], ['PCR', /^(proteina c reactiva|pcr)$/], ['Trop', /^troponina\b/],
  ];
  const token = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const number = value => /^[+-]?\d+(?:[.,]\d+)?$/.test(value) && !/^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(value)
    ? Number(value.replace(',', '.')) : null;

  function seriesOf({ reports, selected }) {
    const map = new Map();
    const omit = name => /^(uremia|urea)\b/.test(token(name));
    for (const { at, label, values } of reports) {
      for (const [section, name, unit, result] of values) {
        if (omit(name)) continue;
        const fields = [section, name, unit];
        const id = JSON.stringify(fields);
        if (!map.has(id)) {
          const preset = presets.find(([_, test]) => test.test(token(name)));
          map.set(id, { id, fields, name, unit, section, short: preset?.[0] || name, points: [] });
        }
        map.get(id).points.push({ at, label: label.replace(/(\d{1,2}:\d{2}):\d{2}\b/, '$1'), result, n: number(result) });
      }
    }
    const all = [...map.values()];
    for (const series of all) series.points.sort((a,b) => b.at - a.at);
    all.sort((a,b) => b.points[0].at - a.points[0].at);
    // A previous shared selection may still contain Uremia. Only show a
    // genuine BUN result in its place, never convert or relabel the value.
    const bun = all.find(s => s.short === 'BUN');
    const visible = selected ? [...new Set(selected.map(key => omit(key[1]) ? bun : map.get(JSON.stringify(key))).filter(Boolean))]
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
  function graph({ points, unit }) {
    if (!unit || points.length < 2) return null;
    const valid = points.filter(p => p.n != null);
    const low = Math.min(...valid.map(p => p.n)), high = Math.max(...valid.map(p => p.n));
    const start = points.at(-1).at, span = points[0].at - start;
    if (!span || valid.length < 2) return null;
    function svg(tag, attrs) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      return node;
    }
    const plot = svg('svg', { viewBox: '0 0 360 112', 'aria-hidden': 'true' });
    for (const y of [14,56,98]) plot.append(svg('line', { x1: 12, x2: 348, y1: y, y2: y, opacity: 0.14 }));
    let prev;
    for (const { at, n, label, result } of [...points].reverse()) {
      if (n == null) { prev = null; continue; }
      const x = 12 + (at - start) / span * 336;
      const y = low === high ? 56 : 98 - (n - low) / (high - low) * 84;
      if (prev && x > prev.x) plot.append(svg('line', { x1: prev.x, y1: prev.y, x2: x, y2: y, 'stroke-width': 2 }));
      const dot = svg('circle', { cx: x, cy: y, r: 3 });
      const title = svg('title', {});
      title.textContent = [label, result, unit].join(' · ');
      dot.append(title);
      plot.append(dot);
      prev = { x, y };
    }
    return plot;
  }
  function create(send = payload => chrome.runtime.sendMessage(payload)) {
    let episode, box, modal, data, pending, generation = 0;
    const close = () => { modal?.close(); modal?.remove(); modal = null; };
    const accessChanged = message => {
      if (message?.type !== 'RAYEN_NURSING_HANDOFF_ACCESS_CHANGED' || !box) return;
      if (message.registrationError) paint('Comprueba que tu cuenta HHR corresponda al RUN de Eloísa.', true);
      else void request('read');
    };
    function visibility() {
      if (document.hidden) {
        close();
        data = null;
        box?.replaceChildren();
      } else if (box && !pending) void request('read');
    }
    const clear = () => {
      document.removeEventListener('visibilitychange', visibility);
      globalThis.chrome?.runtime?.onMessage?.removeListener(accessChanged);
      generation++;
      close();
      box?.remove();
      box = data = episode = pending = null;
    };
    function dialog(heading, description) {
      close();
      const d = modal = el('dialog', '', 'hhr-labs-dialog');
      d.setAttribute('aria-label', heading);
      const head = el('div', '', 'hhr-labs-head');
      head.append(el('strong', heading), button('', close, 'Cerrar'));
      d.append(head, el('div', description, 'hhr-labs-caption'));
      d.addEventListener('close', () => { d.remove(); if (modal === d) modal = null; });
      document.body.append(d);
      return d;
    }
    function history(s) {
      const d = dialog(s.name, [s.section, 'Syslab', 'Fecha del informe'].filter(Boolean).join(' · '));
      const plot = graph(s);
      if (plot) {
        const ends = el('div', '', 'hhr-labs-head');
        ends.append(el('span', s.points.at(-1).label), el('span', s.points[0].label));
        const values = s.points.filter(p => p.n != null).map(p => p.n);
        const range = 'Mín. ' + Math.min(...values) + ' · Máx. ' + Math.max(...values) + ' ' + s.unit;
        d.append(el('div', range, 'hhr-labs-caption'), plot, ends);
      }
      const list = el('div', '', 'hhr-labs-scroll');
      for (const p of s.points) {
        const row = el('div', '', 'hhr-labs-row');
        row.append(el('span', p.label), el('strong', p.result + ' ' + s.unit));
        list.append(row);
      }
      d.append(list);
      d.showModal();
    }
    function configure(all, visible) {
      const d = dialog('Exámenes visibles', 'Elige hasta ocho para este episodio. La selección se comparte con el equipo.');
      const chosen = new Set(visible.map(s => s.id));
      const list = el('div', '', 'hhr-labs-scroll');
      const save = button('Guardar', () => {
        const selected = [...chosen].map(id => JSON.parse(id));
        close();
        void request('select', selected);
      });
      const update = () => {
        save.disabled = !chosen.size;
        save.textContent = 'Guardar · ' + chosen.size + '/8';
        for (const input of list.querySelectorAll('input')) input.disabled = !input.checked && chosen.size >= 8;
      };
      for (const s of [...all].sort((a,b) => a.name.localeCompare(b.name, 'es'))) {
        const label = el('label');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = chosen.has(s.id);
        input.addEventListener('change', () => { if (input.checked) chosen.add(s.id); else chosen.delete(s.id); update(); });
        label.append(input, el('span', [s.name, s.unit, s.section].filter(Boolean).join(' · ')));
        list.append(label);
      }
      update();
      d.append(list, save);
      d.showModal();
    }

    function paint(error, link = false) {
      const { all, visible } = seriesOf(data || { reports: [] });
      const head = el('div', '', 'hhr-labs-head');
      head.append(el('strong', 'Laboratorio'));
      if (link) {
        head.append(button('Vincular HHR', () => request('connect'), 'Vincular mi cuenta de HHR en este equipo'));
        box.replaceChildren(head);
        if (error) box.append(el('div', error, 'hhr-labs-caption'));
        return;
      }
      const icon = (name, title, click) => {
        const btn = button('', click, title);
        btn.className = 'hhr-labs-' + name;
        btn.disabled = Boolean(pending);
        head.append(btn);
      };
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
        const btn = button('', () => history(s), title);
        btn.append(el('span', s.short), el('strong', [p.result, change(s)].filter(Boolean).join(' ')));
        grid.append(btn);
      }
      if (grid.childElementCount) box.append(grid);
      else if (!error && !pending) box.append(el('div', all.length ? 'Configura los exámenes visibles.' : 'Sin resultados visibles.', 'hhr-labs-caption'));
    }
    async function request(action, selected) {
      if (pending) return;
      const ticket = ++generation;
      pending = action;
      if (action !== 'read') paint();
      const type = globalThis.HhrRayenMessageContract?.types.EPISODE_LABS_REQUEST;
      let result;
      try {
        result = await send({ type, encId: episode, action, ...(selected ? { selected } : {}) });
      } catch { result = null; }
      if (ticket !== generation || !box) return;
      if (globalThis.HhrEloisaMap && String(globalThis.HhrEloisaMap.episodeOf(location)) !== episode) return clear();
      pending = null;
      if (document.hidden) return;
      if (action === 'connect') {
        paint(result?.ok ? 'Confirma en HHR y vuelve a la ficha.' : 'No se pudo abrir HHR.', true);
      } else if (result?.link) {
        data = null;
        paint('', true);
      } else if (Array.isArray(result?.reports)) {
        data = result;
        paint();
      } else {
        data = null;
        paint(result?.error || 'No se pudo actualizar el resumen.');
      }
    }
    function refresh(encId, main) {
      const section = encId && main?.querySelector('#vitalSignsEntry, #vitalSignEntryForm');
      const card = section && (section.matches('.MuiCard-root') ? section : section.querySelector(':scope > .MuiCard-root'));
      if (!card || section.closest('[hidden],dialog,[role="dialog"]')) { if (box) clear(); return; }
      if (episode !== String(encId)) {
        clear();
        episode = String(encId);
        box = el('div', '', 'hhr-episode-labs');
        card.append(box);
        globalThis.chrome?.runtime?.onMessage?.addListener(accessChanged);
        document.addEventListener('visibilitychange', visibility);
        if (!document.hidden) void request('read');
      } else if (box.parentElement !== card) card.append(box);
    }
    return { refresh, clear };
  }
  globalThis.HhrFichaLabs = Object.freeze({ create, seriesOf, change });
})();
