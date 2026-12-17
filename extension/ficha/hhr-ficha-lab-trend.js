/* One trend and its history. All listeners belong to the nodes in the dialog. */
(() => {
  'use strict';
  const detail = p => p.original ?? p.result;
  function svg(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }
  // Reject a label when a plotted segment passes through its text box.
  function crosses(dot, x, y, half) {
    const a = dot.from;
    if (!a || a.x > x + half || dot.x < x - half) return false;
    const yAt = px => a.y + (dot.y - a.y) * (px - a.x) / (dot.x - a.x);
    const left = yAt(Math.max(a.x, x - half)), right = yAt(Math.min(dot.x, x + half));
    return Math.min(left, right) < y + 9 && Math.max(left, right) > y - 9;
  }
  function labelDots(plot, dots, width) {
    const placed = [];
    const top = dots.reduce((a,b) => a.y < b.y ? a : b);
    const bottom = dots.reduce((a,b) => a.y > b.y ? a : b);
    const priority = new Set([dots.at(-1),dots[0],top,bottom,...dots.slice().reverse()]);
    for (const dot of priority) {
      const { x, y, point } = dot;
      const half = detail(point).length * 4.5 + 3;
      if (half > width / 2) continue;
      const cx = Math.max(half, Math.min(width - half, x));
      const dy = y > 68 ? 15 : -15;
      const options = [[cx,y + dy],[cx,y - dy]];
      if (dots.length * 36 <= width) options.push([x - half / 2,y - 17],[x + half / 2,y + 17]);
      const free = options.find(([px,py]) => py >= 8 && py <= 128 && px >= half && px <= width - half &&
        !placed.some(p => Math.abs(p.x - px) < p.half + half && Math.abs(p.y - py) < 19) &&
        !dots.some(p => (Math.abs(p.x - px) < half + 5 && Math.abs(p.y - py) < 13) || crosses(p,px,py,half)));
      if (!free) continue;
      const [px,py] = free;
      const label = svg('text', { x:px, y:py, 'text-anchor':'middle', 'dominant-baseline':'central' });
      label.textContent = detail(point);
      placed.push({ x:px, y:py, half, label, order:dot.order });
    }
    plot.append(...placed.sort((a,b) => a.order - b.order).map(p => p.label));
  }
  function endDays(first, last, el) {
    const dates = globalThis.HhrClinicalFormatters.trendDays(first.label, last.label);
    if (!dates.length) return null;
    const days = el('div', '', 'hhr-labs-days');
    for (const date of dates) days.append(el('time', date));
    return days;
  }
  function graph({ points, unit, name, platelets }, el) {
    if (!unit || points.length < 2) return null;
    const valid = points.filter(p => p.n != null).reverse();
    if (valid.length < 2) return null;
    const start = valid[0].at, span = valid.at(-1).at - start;
    if (!span) return null;
    const low = Math.min(...valid.map(p => p.n)), high = Math.max(...valid.map(p => p.n));
    const decimal = n => globalThis.HhrFichaLabModel.decimal(n, platelets, false);
    const range = el('span', '[' + decimal(low) + ' – ' + decimal(high) + ']', 'hhr-labs-range');
    range.title = 'Mínimo y máximo de los resultados numéricos';
    const chart = el('div', '', 'hhr-labs-chart');
    chart.tabIndex = 0;
    chart.setAttribute('role', 'slider');
    chart.setAttribute('aria-label', 'Tendencia de ' + name);
    chart.setAttribute('aria-valuemin', '1');
    chart.setAttribute('aria-valuemax', String(valid.length));
    const plot = svg('svg', { 'aria-hidden': 'true' });
    const fade = svg('linearGradient', { id: 'hhr-labs-fade', gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: 12, y2: 136 });
    fade.append(svg('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': .09 }),
      svg('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }));
    const lines = [];
    const figure = el('div', '', 'hhr-labs-figure');
    const axis = el('div', '', 'hhr-labs-axis');
    axis.setAttribute('aria-hidden', 'true');
    const yFor = n => low === high ? 68 : 112 - (n - low) / (high - low) * 88;
    for (const n of globalThis.HhrClinicalFormatters.trendScale(low, high, platelets)) {
      const y = yFor(n);
      const tick = el('span', decimal(n));
      tick.style.top = (y / 136 * 100) + '%';
      axis.append(tick);
      lines.push(svg('line', { x1:0, y1:y, y2:y, class:'hhr-labs-gridline' }));
    }
    figure.append(axis, chart);
    const days = endDays(valid[0], valid.at(-1), el);
    if (days) figure.append(days);
    let width, dots;
    const guide = svg('line', { y1: 6, y2: 130, class: 'hhr-labs-guide' });
    const halo = svg('circle', { r: 10, class: 'hhr-labs-halo' });
    const cursor = svg('circle', { r: 4.5, class: 'hhr-labs-cursor' });
    function draw(nextWidth) {
      if (!nextWidth || width === nextWidth) return;
      width = nextWidth;
      dots = [];
      plot.setAttribute('viewBox', '0 0 ' + width + ' 136');
      for (const line of lines) line.setAttribute('x2', width - 12);
      plot.replaceChildren(fade, ...lines);
      // Keep real time spacing. Never connect across a limit or qualitative result.
      let prev;
      for (const p of [...points].reverse()) {
        if (p.n == null) { prev = null; continue; }
        const x = 12 + (p.at - start) / span * (width - 24);
        const y = yFor(p.n);
        const dot = { x, y, point:p, order:dots.length };
        if (prev && !p.simultaneous && !prev.point.simultaneous && x > prev.x) {
          dot.from = prev;
          const path = 'M' + prev.x + ' ' + prev.y + 'L' + x + ' ' + y;
          plot.append(svg('path', { d: path + 'V132H' + prev.x + 'Z', fill: 'url(#hhr-labs-fade)' }),
            svg('path', { d: path, stroke: 'currentColor', 'stroke-width': 2.25, 'stroke-linecap': 'round' }));
        }
        dots.push(dot);
        prev = dot;
      }
      plot.append(guide, ...dots.map(({ x, y }) => svg('circle', { cx:x, cy:y, r:3.5 })), halo, cursor);
      labelDots(plot, dots, width);
    }
    draw(400);
    const tip = el('div', '', 'hhr-labs-tip');
    tip.setAttribute('aria-hidden', 'true');
    const value = el('strong'), stamp = el('span');
    tip.append(stamp, value);
    chart.append(plot);
    figure.append(tip);
    let rows, index, highlighted;
    function mark(row) {
      if (row === highlighted) return;
      highlighted?.removeAttribute('data-highlighted');
      row?.setAttribute('data-highlighted', '');
      highlighted = row;
    }
    function show(i, active = true) {
      chart.toggleAttribute('data-active', active);
      mark(active ? rows?.get(valid[i]) : null);
      if (i === index) return;
      index = i;
      const { x, y, point } = dots[i];
      for (const node of [halo, cursor]) {
        node.setAttribute('cx', x);
        node.setAttribute('cy', y);
      }
      guide.setAttribute('x1', x);
      guide.setAttribute('x2', x);
      value.textContent = detail(point) + ' ' + unit;
      stamp.textContent = point.label;
      chart.setAttribute('aria-valuenow', String(i + 1));
      chart.setAttribute('aria-valuetext', point.label + ', ' + value.textContent);
    }
    function track(event) {
      const rect = plot.getBoundingClientRect();
      const x = (event.clientX - rect.left) * width / rect.width;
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
    let frame = null, pointer;
    const cancel = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = pointer = null;
    };
    const reset = () => { cancel(); show(last, false); };
    if (points[0].n == null) chart.classList.add('hhr-labs-last-limit');
    chart.addEventListener('pointermove', event => {
      pointer = event;
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (chart.isConnected) track(pointer);
        pointer = null;
      });
    });
    chart.addEventListener('pointerdown', event => { cancel(); track(event); });
    chart.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') reset(); });
    chart.addEventListener('blur', reset);
    chart.addEventListener('focus', () => show(index));
    chart.addEventListener('keydown', e => {
      const keys = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: last };
      if (!Object.hasOwn(keys, e.key)) return;
      e.preventDefault();
      cancel();
      show(Math.max(0, Math.min(last, keys[e.key])));
    });
    reset();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (!next || next === width) return;
      draw(next);
      const selected = index;
      index = undefined;
      show(selected, chart.hasAttribute('data-active'));
    }) : null;
    observer?.observe(chart);
    function linkHistory(list, samples) {
      // Capture non-bubbling entry/exit only on rows, ignoring their children and non-numerical results.
      rows = samples;
      const indices = new Map(valid.map((point,i) => [rows.get(point),i]));
      list.addEventListener('pointerenter', event => {
        const i = indices.get(event.target);
        if (i !== undefined) { cancel(); show(i); }
      }, true);
      list.addEventListener('pointerleave', event => {
        if (indices.has(event.target)) reset();
      }, true);
    }
    return { figure, range, linkHistory, disconnect:() => { cancel(); observer?.disconnect(); } };
  }

  function comparison(details, series, el) {
    const eligible = p => Number.isFinite(p.n) && !p.simultaneous;
    if (!series.unit || series.points.filter(eligible).length < 2) return () => null;
    const selected = new Map();
    const hint = el('div','Elige dos resultados para comparar','hhr-labs-compare');
    hint.setAttribute('role','status');
    details.append(hint);
    function toggle(point,row) {
      if (!selected.delete(point)) {
        if (selected.size === 2) {
          for (const button of selected.values()) button.setAttribute('aria-pressed','false');
          selected.clear();
        }
        selected.set(point,row);
      }
      row.setAttribute('aria-pressed',String(selected.has(point)));
      const [a,b] = [...selected.keys()].sort((left,right) => left.at - right.at);
      if (!b) {
        hint.textContent = a ? a.label + ' · ' + detail(a) + ' ' + series.unit + ' · Elige otra fecha' : 'Elige dos resultados para comparar';
        return;
      }
      const delta = Number((b.n - a.n).toPrecision(12));
      const difference = (delta > 0 ? '+' : '') + globalThis.HhrFichaLabModel.decimal(delta, series.platelets, false);
      hint.replaceChildren(
        el('span',a.label + ' → ' + b.label),
        el('strong',detail(a) + ' → ' + detail(b) + ' ' + series.unit),
        el('span','Δ ' + difference + ' ' + series.unit),
      );
    }
    return point => {
      if (!eligible(point)) return null;
      const row = el('button','','hhr-labs-row');
      row.type = 'button';
      row.setAttribute('aria-pressed','false');
      row.addEventListener('click',() => toggle(point,row));
      return row;
    };
  }

  function render(d, s, el) {
    const plot = graph(s, el), latest = s.points[0];
    const result = el('div', '', 'hhr-labs-stats');
    result.append(el('strong', latest.simultaneous ? 'Resultados simultáneos' : detail(latest)), el('span', s.unit));
    if (plot) result.append(plot.range);
    result.append(el('time', latest.label));
    d.append(result);
    if (plot) d.append(plot.figure);
    if (s.points.length > 1) {
      const details = el('details'), list = el('div', '', 'hhr-labs-scroll');
      details.append(el('summary', 'Historial · ' + s.points.length + ' resultados'));
      function populate() {
        const rows = new Map(), choice = comparison(details,s,el);
        for (const p of s.points) {
          const row = choice(p) || el('div', '', 'hhr-labs-row');
          row.append(el('time', p.label + (p.simultaneous && p.source ? ' · ' + p.source : '')), el('strong', detail(p) + ' ' + s.unit));
          list.append(row);
          rows.set(p,row);
        }
        plot?.linkHistory(list,rows);
        details.append(list);
      }
      if (plot && !latest.simultaneous) details.addEventListener('toggle', populate, { once:true });
      else { details.open = true; populate(); }
      d.append(details);
    }
    return plot?.disconnect;
  }

  globalThis.HhrFichaLabTrend = Object.freeze({render});
})();
