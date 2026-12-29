// The native rows stay in charge of location, patient identity and navigation.
// Only the visible nursing census is checked, on request, one episode at a time.
(() => {
  'use strict';
  const button = textContent => Object.assign(document.createElement('button'), { type:'button', textContent });
  const failures = {
    permission_denied:'Sin permiso',
    session_required:'Revisar sesión',
    source_unavailable:'Error de conexión',
    source_timeout:'Error de conexión',
  };
  function create(read) {
    if (!read) return;
    const map = globalThis.HhrEloisaMap;
    const bar = document.createElement('div');
    bar.className = 'hhr-scale-tools';
    const start = button('Escalas');
    start.title = 'Mostrar fechas de reevaluación de Caídas y LPP (Braden)';
    const again = button('Actualizar');
    const summary = document.createElement('span');
    summary.setAttribute('role', 'status');
    bar.append(start, again, summary);
    let host, active, expiry, heading;
    function reset() {
      clearTimeout(expiry);
      heading?.remove();
      heading = null;
      active?.forEach(item => item.column.remove());
      active = null;
      start.setAttribute('aria-expanded', 'false');
      if (start.textContent !== 'Escalas') start.textContent = 'Escalas';
      again.hidden = true;
      summary.textContent = '';
      document.removeEventListener('visibilitychange', reset);
      window.removeEventListener('pagehide', reset);
    }
    function dispose() {
      if (!host) return;
      reset();
      host = null;
      bar.remove();
    }
    function target(cell) {
      const encId = cell.dataset.hhrWorklistEpisode;
      const row = cell.closest('tr');
      const href = row?.querySelector('a[data-hhr-rongorongo-link], td:nth-child(2) a[href]')?.getAttribute('href');
      const path = map.chartDestination(href);
      if (!path || !map.isNursingFicha(href) || path[2] !== encId) return;
      return { encId, href, row };
    }
    const visible = () => {
      const scope = host?.querySelector('.hhr-care-results:not([hidden])') || host;
      return scope ? [...scope.querySelectorAll('td.hhr-worklist-documents')].filter(cell => cell.getClientRects().length) : [];
    };
    const valid = item => heading?.isConnected && item.cell.nextElementSibling === item.column &&
      item.line.parentElement === item.column && item.cell.getClientRects().length &&
      target(item.cell)?.href === item.href && host?.contains(item.cell);
    function count(items) {
      const states = items.flatMap(item => item.states || []);
      const n = state => states.filter(s => s === state).length;
      const left = items.filter(item => !item.states).length;
      const today = items.reduce((sum, item) => sum + (item.today || 0), 0);
      const last = items.findLast(item => item.time);
      summary.textContent = [
        last && (today === 1 ? '1 registrada hoy' : today + ' registradas hoy'), n('current') && n('current') + ' al día',
        n('due') && n('due') + ' por reevaluar', n('empty') && n('empty') + ' sin registro en 14 días',
        n('permission_denied') && n('permission_denied') + ' sin permiso',
        n('session_required') && 'Revisar sesión',
        n('source_unavailable') && n('source_unavailable') + ' con error de conexión',
        n('unknown') && n('unknown') + ' sin verificar', left && 'Revisando ' + (items.length - left + 1) + ' de ' + items.length,
        last && 'Revisión ' + last.time,
      ].filter(Boolean).join(' · ');
    }
    function link(item, name, scale, status) {
      const action = document.createElement('a');
      const next = scale?.next;
      const day = next?.split('-').reverse().slice(0, 2).join('/');
      const due = next === item.date ? 'Hoy' : 'Venció ' + day;
      const label = { current:day, due, na:'No aplica', empty:'Sin registro', unknown:'Verificar' };
      const detail = { current:'Próxima evaluación', due:'Reevaluar', empty:'Sin registro en 14 días',
        na:'No aplica', unknown:'Lectura sin verificar' };
      action.append(name, Object.assign(document.createElement('span'), {textContent:label[status] || failures[status]}));
      action.dataset.status = status;
      action.href = item.href + '#hhr-escalas';
      action.title = (name === 'LPP' ? 'LPP (Braden)' : name) + ' · ' + (detail[status] || failures[status]) +
        (day ? ' ' + next.split('-').reverse().join('-') : '') + ' · Abrir Escalas';
      action.setAttribute('aria-label', action.title);
      action.addEventListener('click', event => { if (!valid(item)) event.preventDefault(); });
      return action;
    }
    async function scan(priorityRow) {
      reset();
      const items = active = [];
      let day;
      const cells = visible();
      const table = cells[0]?.closest('table');
      const head = table?.tHead?.rows[0];
      const index = cells[0]?.cellIndex;
      if (!head?.cells[index] || table.tHead.rows.length !== 1 ||
          cells.some(cell => cell.closest('table') !== table || cell.cellIndex !== index ||
            cell.closest('tr').cells.length !== head.cells.length)) {
        reset();
        summary.textContent = 'No se pudo verificar la tabla.';
        return;
      }
      heading = document.createElement('th');
      heading.scope = 'col';
      heading.className = 'hhr-scale-column';
      heading.textContent = 'Reevaluación';
      head.cells[index].after(heading);
      // Refresh the returned episode first, without moving the native row.
      const priority = cells.findIndex(cell => cell.closest('tr') === priorityRow);
      if (priority > 0) cells.unshift(...cells.splice(priority, 1));
      for (const cell of cells) {
        const context = target(cell);
        const line = document.createElement('span');
        line.className = 'hhr-scale-pair';
        line.textContent = context ? 'Sin revisar' : 'Sin acceso verificable';
        const column = document.createElement('td');
        column.className = 'hhr-scale-column';
        column.append(line);
        cell.after(column);
        items.push({ ...context, cell, line, column, states:context ? null : ['unknown', 'unknown'] });
      }
      document.addEventListener('visibilitychange', reset);
      window.addEventListener('pagehide', reset);
      start.setAttribute('aria-expanded', 'true');
      start.textContent = 'Cerrar escalas';
      again.hidden = false;
      again.disabled = true;
      count(items);
      for (const item of items) {
        if (!item.encId) continue;
        if (active !== items) return;
        if (!valid(item)) return reset();
        let answer;
        try { answer = await read(item.encId); } catch { answer = { status:'source_unavailable' }; }
        if (active !== items) return;
        if (!valid(item)) return reset();
        const result = answer?.status === 'verified' ? answer : null;
        if (result) {
          if (day && day !== result.date) return reset();
          day = result.date;
        }
        const reason = answer?.status === 'source_timeout' ? 'source_unavailable' : answer?.status;
        const fallback = Object.hasOwn(failures, reason) ? reason : 'unknown';
        item.states = [result?.falls?.status || fallback, result?.braden?.status || fallback];
        item.date = result?.date;
        item.time = result?.time;
        if (result) item.today = [result.braden, result.falls].filter(scale => scale?.date === result.date).length;
        item.line.replaceChildren(link(item, 'Caídas', result?.falls, item.states[0]), link(item, 'LPP', result?.braden, item.states[1]));
        count(items);
      }
      again.disabled = false;
      expiry = setTimeout(reset, 5 * 60 * 1000);
    }
    start.onclick = event => { if (event.isTrusted && !start.disabled) active ? reset() : void scan(); };
    again.onclick = event => { if (event.isTrusted && !again.disabled) void scan(); };
    function resume(row) {
      if (!active && !document.hidden && !start.disabled && host?.contains(row) && host.getClientRects().length) void scan(row);
    }
    return { dispose, resume, isOpen: row => active?.some(item => item.row === row && valid(item)) === true, refresh() {
      const panel = map.isWorklist(location) && document.querySelector('.hhr-hospitalized-panel:not([hidden])');
      const results = map.isWorklist(location) && (panel || document).querySelector('.hhr-care-results:not([hidden])');
      const loading = !results && panel?.querySelector('[data-hhr-worklist-loading]:not([hidden])');
      const next = panel && (results || loading) ? panel : results || null;
      if (!next || next.closest('[hidden]') || !next.getClientRects().length ||
          document.querySelector('[data-hhr-handoff-toggle][aria-expanded="true"]')) return dispose();
      const ready = Boolean(results && results.getClientRects().length);
      start.disabled = !ready;
      if (!ready && active) reset();
      const before = next === panel ? panel.querySelector(':scope > [data-hhr-worklist-loading], :scope > .hhr-care-results') : null;
      const toolbar = next === panel ? panel.querySelector(':scope > .hhr-handoff-toolbar') : null;
      const misplaced = next === panel && (
        (toolbar && toolbar.nextElementSibling !== bar) ||
        (!toolbar && before && bar.nextElementSibling !== before)
      );
      if (host !== next || !bar.isConnected || misplaced) {
        if (host !== next) reset();
        host = next;
        if (toolbar) toolbar.after(bar);
        else if (before) before.before(bar);
        else host.prepend(bar);
      } else if (active && (visible().length !== active.length || !active.every(valid))) reset();
    } };
  }
  globalThis.HhrWorklistScales = { create };
})();
