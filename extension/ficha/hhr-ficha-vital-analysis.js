/* On-demand, current episode only. All stamps are hospital wall times from the authorized reader. */
(() => {
  'use strict';
  const names = ['Mañana', 'Tarde', 'Noche'];
  const metrics = ['PAS', 'PAM', 'HGT'];
  const dateLabel = stamp => stamp.slice(0,10).split('-').reverse().join('-') + ' ' + stamp.slice(11);
  const shifted = (stamp, days) => {
    // Calendar arithmetic on local date fields; no conversion to the browser's timezone.
    const date = new Date(stamp.slice(0,10) + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0,10) + stamp.slice(10);
  };

  function summary(rows, key) {
    const values = rows.map(r => r[key]).filter(Number.isFinite);
    if (!values.length) return null;
    const mean = values.reduce((sum, n) => sum + n, 0) / values.length;
    return { mean:Math.round(mean), min:Math.min(...values), max:Math.max(...values), count:values.length };
  }

  function analyze(samples, from, to, starts) {
    const rows = samples.filter(r => from <= r.stamp && r.stamp <= to);
    const days = new Map();
    const periods = [[], [], []];
    for (const row of rows) {
      const date = row.stamp.slice(0,10);
      if (!days.has(date)) days.set(date, []);
      days.get(date).push(row);
      const time = row.stamp.slice(11);
      const i = time < starts[0] || time >= starts[2] ? 2 : time < starts[1] ? 0 : 1;
      periods[i].push(row);
    }
    const stats = set => Object.fromEntries(metrics.map(key => [key, summary(set, key)]));
    return {
      total:stats(rows), estimated:rows.filter(row => row.estimated).length,
      shifts:periods.map(set => summary(set, 'HGT')),
      daily:[...days.keys()].sort().reverse().map(day => [day, stats(days.get(day))]),
    };
  }

  function mount({ panel, send, episode, current, resume, el, button, back }) {
    const modes = el('div', '', 'hhr-labs-modes');
    const active = button('Promedios', () => body.querySelector('input')?.focus());
    active.setAttribute('aria-pressed', 'true');
    modes.append(button('Mediciones', back), active);
    const body = el('div', '', 'hhr-sv-summary');
    panel.classList.add('hhr-labs-copy-dialog');
    panel.append(modes, body);
    async function load() {
      if (!current()) return;
      body.replaceChildren(el('p', 'Consultando controles…', 'hhr-labs-caption'));
      let result;
      try {
        result = await send({ type:globalThis.HhrRayenMessageContract?.types.EVOLUTION_NOTES_REQUEST,
          encId:episode, lookbackDays:14, vitalAnalysis:true });
      } catch { result = null; }
      if (!current()) return;
      if (!result?.ok || result.encId !== episode || !Array.isArray(result.rows) || !result.now) {
        body.replaceChildren(el('p','No se pudo comprobar el historial del episodio.'), button('Reintentar', load));
        return;
      }
      render(result);
    }

    function render({rows, now}) {
      const end = now.day.split('-').reverse().join('-') + 'T' + now.time;
      const minimum = shifted(end, 13).slice(0,10) + 'T00:00';
      const dates = el('div', '', 'hhr-sv-dates');
      const slots = el('div', '', 'hhr-sv-slots');
      const output = el('div');
      const status = el('span');
      status.setAttribute('role','status');
      const foot = el('div', '', 'hhr-labs-foot');
      const copy = button('Copiar', async () => {
        if (!current() || !text) return;
        const value = text;
        try {
          await globalThis.HhrSharedUtils.copyText(value);
          if (current() && text === value) { status.textContent = 'Copiado al portapapeles'; resume(); }
        } catch {
          if (current()) status.textContent = 'No se pudo copiar.';
        }
      }, 'Copiar promedios');
      let text = '';
      foot.append(status, copy);
      const input = (parent, label, type, value) => {
        const wrap = el('label', label);
        const node = el('input');
        node.type = type;
        if (type === 'datetime-local') { node.min = minimum; node.max = end; }
        node.value = value;
        node.addEventListener('input', update);
        wrap.append(node);
        parent.append(wrap);
        return node;
      };
      const from = input(dates, 'Desde', 'datetime-local', shifted(end, 6).slice(0,10) + 'T00:00');
      const to = input(dates, 'Hasta', 'datetime-local', end);
      const times = ['06:00','12:00','20:00'].map((time,i) => input(slots,names[i], 'time', time));
      const shifts = el('details');
      shifts.append(el('summary','Inicio de cada franja'), slots);
      const daily = el('details');
      daily.append(el('summary','Detalle por día'));
      const caption = el('div', '', 'hhr-labs-caption');
      body.replaceChildren(caption, dates, output, shifts, daily, foot);
      function update() {
        caption.textContent = 'Últimos 14 días · Hora de Rapa Nui';
        output.replaceChildren();
        daily.querySelector('table')?.remove();
        daily.hidden = true;
        copy.disabled = true;
        status.textContent = text = '';
        const starts = times.map(t => t.value);
        if (!from.value || !to.value || !from.validity.valid || !to.validity.valid || from.value > to.value) {
          status.textContent = 'Revisa el intervalo de fechas.';
          return;
        }
        if (!starts.every(Boolean) || !(starts[0] < starts[1] && starts[1] < starts[2])) {
          status.textContent = 'Ordena las horas de mañana, tarde y noche.';
          return;
        }
        const interval = dateLabel(from.value) + ' – ' + dateLabel(to.value);
        caption.textContent = interval + ' · Rapa Nui';
        const result = analyze(rows, from.value, to.value, starts);
        if (!result.daily.length) {
          status.textContent = 'Sin controles válidos en el intervalo.';
          return;
        }
        const table = (parent, titles) => {
          const t = el('table');
          const tr = t.createTHead().insertRow();
          for (const title of titles) tr.append(el('th', title));
          parent.append(t);
          const tbody = t.createTBody();
          return values => {
            const row = tbody.insertRow();
            for (const value of values) row.insertCell().textContent = value;
          };
        };
        let row = table(output, ['Control','Promedio','Rango','N']);
        const lines = ['Promedios SV (' + interval + ')'];
        const put = (name, stats, unit) => {
          const bound = n => name === 'PAM' ? Math.round(n) : String(n).replace('.',',');
          const range = stats ? bound(stats.min) + '–' + bound(stats.max) : '—';
          row([name,stats?.mean ?? '—', range,stats?.count ?? 0]);
          if (stats) lines.push(name + ' ' + stats.mean + ' ' + unit + ' [' + range + '] (n=' + stats.count + ')');
        };
        for (const key of metrics) put(key, result.total[key], key === 'HGT' ? 'mg/dL' : 'mmHg');
        if (result.estimated) {
          const note = 'PAM estimada en ' + result.estimated + ' de ' + result.total.PAM.count + ' controles.';
          lines.push(note);
          output.append(el('div',note,'hhr-labs-caption'));
        }
        if (result.total.HGT) {
          const heading = 'HGT por horario';
          row = table(output, [heading,'Promedio','Rango','N']);
          lines.push(heading);
          result.shifts.forEach((s,i) => put(names[i] + ' ' + starts[i] + '–' + starts[(i+1)%3], s, 'mg/dL'));
        }
        const dayRow = table(daily, ['Fecha', ...metrics.map(key => key + ' (N)')]);
        for (const [day, values] of result.daily) {
          dayRow([day.split('-').reverse().join('-'), ...metrics.map(k => values[k] ? values[k].mean + ' (' + values[k].count + ')' : '—')]);
        }
        daily.hidden = false;
        status.textContent = 'PA en mmHg · HGT en mg/dL';
        text = lines.join('\n');
        copy.disabled = false;
      }
      update();
    }
    void load();
  }
  globalThis.HhrFichaVitalAnalysis = Object.freeze({ mount, analyze });
})();
