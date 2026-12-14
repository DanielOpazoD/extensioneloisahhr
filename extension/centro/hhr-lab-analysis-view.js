/**
 * Pure DOM/SVG renderer for Centro HHR Syslab analysis (comparison table, trend charts, per-report details).
 */
(() => {
  'use strict';

  const minuteLabel = label => label.replace(/(\d{1,2}:\d{2}):\d{2}\b/, '$1');
  const hostState = new WeakMap();
  const getState = (host, analysis) => {
    const prev = hostState.get(host);
    if (prev && prev.analysis === analysis) return prev;
    const defaultMode = analysis?.summary?.alertCount > 0 ? 'altered' : 'key';
    const next = { analysis, summaryMode: defaultMode, onlyAltered: false, query: '' };
    hostState.set(host, next);
    return next;
  };

  const normalizeQuery = value => globalThis.HhrSharedUtils.foldLower(value);

  const directionArrow = finding => {
    if (!finding || !finding.alert) return '';
    if (finding.direction === 'high') return ' ↑';
    if (finding.direction === 'low') return ' ↓';
    return '';
  };

  const formatDeltaText = (delta, labHelper) => {
    if (!delta || delta.direction === 'flat') return '';
    const fn = labHelper?.formatDelta || globalThis.HhrLabViewer?.formatDelta;
    return typeof fn === 'function' ? fn(delta) : '';
  };

  const copyText = text => globalThis.HhrSharedUtils.copyText(text);

  const appendLabTrendChart = (container, trend) => {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('viewBox', '0 0 420 130');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Tendencia de ' + trend.analysis);
    const decimal = value => String(value).replace('.', ',');
    const values = trend.points.map(point => Number(point.value));
    const bounds = trend.refBounds || null;
    const domain = [...values];
    if (bounds && Number.isFinite(bounds.min)) domain.push(bounds.min);
    if (bounds && Number.isFinite(bounds.max)) domain.push(bounds.max);
    const minValue = Math.min(...domain);
    const maxValue = Math.max(...domain);
    const spread = maxValue - minValue;
    const times = trend.points.map(p => p.timestamp);
    const duration = times.at(-1) - times[0];
    const timed = duration > 0 && trend.points.every((p,i) =>
      Number.isFinite(p.timestamp) && p.timestamp > 0 && (!i || p.timestamp >= times[i-1]) &&
      /\s(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(p.label));
    const xFor = i => 24 + 372 * (timed ? (times[i] - times[0]) / duration : i / Math.max(1,values.length - 1));
    const yFor = value => spread ? 108 - ((value - minValue) / spread) * 82 : 67;
    const clampY = y => Math.max(20, Math.min(108, y));

    if (bounds && (Number.isFinite(bounds.min) || Number.isFinite(bounds.max))) {
      const topY = Number.isFinite(bounds.max) ? clampY(yFor(bounds.max)) : 20;
      const bottomY = Number.isFinite(bounds.min) ? clampY(yFor(bounds.min)) : 108;
      if (bottomY > topY) {
        const band = document.createElementNS(namespace, 'rect');
        band.setAttribute('class', 'hhr-lab-trend-ref');
        band.setAttribute('x', '24');
        band.setAttribute('y', String(topY));
        band.setAttribute('width', '372');
        band.setAttribute('height', String(bottomY - topY));
        band.setAttribute('fill', '#e8f2ef');
        svg.appendChild(band);
      }
      [bounds.min, bounds.max].filter(Number.isFinite).forEach(limit => {
        const guide = document.createElementNS(namespace, 'line');
        guide.setAttribute('class', 'hhr-lab-trend-limit');
        const y = String(clampY(yFor(limit)));
        guide.setAttribute('x1', '24');
        guide.setAttribute('x2', '396');
        guide.setAttribute('y1', y);
        guide.setAttribute('y2', y);
        guide.setAttribute('stroke', '#9ec0b7');
        guide.setAttribute('stroke-dasharray', '3 3');
        svg.appendChild(guide);
      });
    }

    const figure = document.createElement('div');
    figure.className = 'hhr-lab-trend-figure';
    const axis = document.createElement('div');
    axis.className = 'hhr-lab-trend-axis';
    axis.setAttribute('aria-hidden', 'true');
    const firstLimit = svg.querySelector('.hhr-lab-trend-limit');
    for (const mark of globalThis.HhrClinicalFormatters.trendScale(minValue,maxValue)) {
      const y = yFor(mark);
      const tick = document.createElement('span');
      tick.textContent = decimal(mark);
      tick.style.top = (y / 130 * 100) + '%';
      axis.append(tick);
      const line = document.createElementNS(namespace, 'line');
      line.setAttribute('class','hhr-lab-trend-guide');
      line.setAttribute('x1','0');
      line.setAttribute('x2','396');
      line.setAttribute('y1',String(y));
      line.setAttribute('y2',String(y));
      svg.insertBefore(line, firstLimit);
    }
    figure.append(axis,svg);
    const polyline = document.createElementNS(namespace, 'polyline');
    polyline.setAttribute('fill', 'none');
    polyline.setAttribute('stroke', '#285f59');
    polyline.setAttribute('stroke-width', '2');
    polyline.setAttribute('stroke-linejoin', 'round');
    polyline.setAttribute('vector-effect', 'non-scaling-stroke');
    // A tie does not define a before/after relationship, even at the ends of the series.
    let run = [];
    function finishLine() {
      if (run.length > 1) {
        const line = polyline.cloneNode();
        line.setAttribute('points',run.join(' '));
        svg.appendChild(line);
      }
      run = [];
    }
    values.forEach((value,i) => {
      if (times[i] > 0 && (times[i] === times[i-1] || times[i] === times[i+1])) finishLine();
      else run.push(xFor(i) + ',' + yFor(value));
    });
    finishLine();
    const last = values.length - 1;
    const spacing = Math.min(...values.slice(1).map((_,i) => xFor(i + 1) - xFor(i)));
    const labelWidth = Math.max(...values.map(n => decimal(n).length)) * 10 + 10;
    let previousLabel = -Infinity;
    trend.points.forEach((point, index) => {
      const circle = document.createElementNS(namespace, 'circle');
      circle.setAttribute('cx', String(xFor(index)));
      circle.setAttribute('cy', String(yFor(point.value)));
      circle.setAttribute('r', point.alert ? '4.5' : '3.5');
      circle.setAttribute('fill', point.alert ? '#c62828' : '#285f59');
      const title = document.createElementNS(namespace, 'title');
      title.textContent = `${minuteLabel(point.label)}: ${decimal(point.value)}${trend.unit ? ' ' + trend.unit : ''}`;
      circle.appendChild(title);
      svg.appendChild(circle);
      // In a crowded series reserve both ends, then mark turning points that fit.
      const x = xFor(index), y = yFor(point.value);
      const peak = values[index] >= values[index - 1] && values[index] > values[index + 1];
      const trough = values[index] <= values[index - 1] && values[index] < values[index + 1];
      if (index > 0 && index < last && spacing < labelWidth &&
          (!(peak || trough) || x - previousLabel < labelWidth || xFor(last) - x < labelWidth)) return;
      previousLabel = x;
      const below = trough || (!peak && y > 67);
      const label = document.createElementNS(namespace, 'text');
      const half = decimal(point.value).length * 5 + 2;
      label.setAttribute('x', String(Math.max(half,Math.min(420 - half,x))));
      label.setAttribute('y', String(y + (below ? 17 : -16)));
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('dominant-baseline', 'central');
      label.setAttribute('fill', point.alert ? '#a43730' : '#4a4a4a');
      label.textContent = decimal(point.value);
      svg.appendChild(label);
    });
    container.appendChild(figure);
    if (!timed) {
      const caption = document.createElement('small');
      caption.textContent = 'Por orden de informe';
      container.appendChild(caption);
    }
    const dates = globalThis.HhrClinicalFormatters.trendDays(trend.points[0].label, trend.points.at(-1).label);
    if (!dates.length) return;
    const labels = document.createElement('div');
    labels.className = 'hhr-lab-trend-labels';
    for (const date of dates) {
      const label = document.createElement('time');
      label.textContent = date;
      labels.appendChild(label);
    }
    figure.appendChild(labels);
  };

  const renderLabAnalysis = (host, analysis, activeTab, onTabChange, labHelper) => {
    const state = getState(host, analysis);
    host.innerHTML = '';
    const summary = document.createElement('div');
    summary.className = 'hhr-lab-summary';
    const statValues = [
      [`${analysis.summary.reportCount} informes`, ''],
      [`${analysis.summary.findingCount} resultados`, ''],
      [`${analysis.summary.alertCount} fuera de rango / alertas`, analysis.summary.alertCount ? ' is-alert' : ''],
    ];
    statValues.forEach(item => {
      const stat = document.createElement('span');
      stat.className = 'hhr-lab-stat' + item[1];
      stat.textContent = item[0];
      summary.appendChild(stat);
    });

    const copyGroup = document.createElement('div');
    copyGroup.className = 'hhr-lab-copy-group';
    const buildSummary = typeof labHelper?.clinicalSummaryClipboard === 'function'
      ? (data, opts) => labHelper.clinicalSummaryClipboard(data, opts)
      : (typeof globalThis.HhrLabViewer?.clinicalSummaryClipboard === 'function'
        ? (data, opts) => globalThis.HhrLabViewer.clinicalSummaryClipboard(data, opts)
        : null);

    if (buildSummary) {
      const modeSwitch = document.createElement('div');
      modeSwitch.className = 'hhr-lab-mode-switch';
      modeSwitch.setAttribute('role', 'group');
      modeSwitch.setAttribute('aria-label', 'Modo de resumen clínico');
      const modes = [
        ['altered', 'Solo alterados'],
        ['key', 'Analitos clave'],
        ...(analysis.columns.length >= 2 ? [['evolution', 'Evolución (→)']] : []),
      ];
      const modeButtons = modes.map(([mode, label]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hhr-lab-mode-btn';
        btn.dataset.summaryMode = mode;
        btn.setAttribute('aria-pressed', String(state.summaryMode === mode));
        btn.textContent = label;
        modeSwitch.appendChild(btn);
        return btn;
      });
      modeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          state.summaryMode = btn.dataset.summaryMode;
          modeButtons.forEach(other => other.setAttribute('aria-pressed', String(other === btn)));
        });
      });

      const copySummary = document.createElement('button');
      copySummary.type = 'button';
      copySummary.className = 'hhr-center-action hhr-center-action-primary hhr-lab-copy-summary';
      copySummary.textContent = 'Copiar resumen clínico';
      copySummary.addEventListener('click', async () => {
        try {
          await copyText(buildSummary(analysis, { mode: state.summaryMode }));
          copySummary.textContent = 'Resumen copiado';
        } catch (_error) {
          copySummary.textContent = 'No se pudo copiar';
        }
        window.setTimeout(() => {
          if (copySummary.isConnected) copySummary.textContent = 'Copiar resumen clínico';
        }, 1800);
      });
      copyGroup.append(modeSwitch, copySummary);
    }

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'hhr-center-action hhr-lab-copy-table';
    copy.textContent = 'Copiar tabla';
    copy.addEventListener('click', async () => {
      try {
        await copyText(labHelper.comparisonClipboard(analysis));
        copy.textContent = 'Copiada';
      } catch (_error) {
        copy.textContent = 'No se pudo copiar';
      }
      window.setTimeout(() => { if (copy.isConnected) copy.textContent = 'Copiar tabla'; }, 1800);
    });
    copyGroup.appendChild(copy);
    summary.appendChild(copyGroup);
    host.appendChild(summary);

    const tabs = document.createElement('div');
    tabs.className = 'hhr-lab-tabs';
    tabs.setAttribute('role', 'tablist');
    [
      ['comparison', 'Comparación'],
      ['trends', 'Tendencias'],
      ['reports', 'Por informe'],
    ].forEach(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hhr-lab-tab';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(activeTab === item[0]));
      button.textContent = item[1];
      button.addEventListener('click', () => onTabChange(item[0]));
      tabs.appendChild(button);
    });
    host.appendChild(tabs);

    if (activeTab === 'comparison') {
      const alertRows = analysis.comparison.filter(row =>
        analysis.columns.some(column => Boolean(row.values?.[column.key]?.alert))
      ).length;
      const filterBar = document.createElement('div');
      filterBar.className = 'hhr-lab-filter-bar';
      const alteredToggle = document.createElement('button');
      alteredToggle.type = 'button';
      alteredToggle.className = 'hhr-lab-filter-toggle';
      alteredToggle.dataset.labFilter = 'altered';
      alteredToggle.disabled = alertRows === 0;
      if (alertRows === 0) state.onlyAltered = false;
      alteredToggle.setAttribute('aria-pressed', String(state.onlyAltered));
      alteredToggle.textContent = `Solo alterados (${alertRows})`;
      const search = document.createElement('input');
      search.type = 'search';
      search.className = 'hhr-center-search hhr-lab-comparison-search';
      search.placeholder = 'Filtrar analito…';
      search.setAttribute('aria-label', 'Filtrar analito en comparación');
      search.value = state.query;
      filterBar.append(alteredToggle, search);
      host.appendChild(filterBar);

      const wrap = document.createElement('div');
      wrap.className = 'hhr-lab-comparison-wrap';
      const table = document.createElement('table');
      table.className = 'hhr-center-table hhr-lab-comparison';
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      ['Variable', ...analysis.columns.map(column => minuteLabel(column.label))].forEach(labelText => {
        const th = document.createElement('th');
        th.textContent = labelText;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      const renderRows = () => {
        tbody.replaceChildren();
        const needle = normalizeQuery(state.query);
        const visibleRows = analysis.comparison.filter(row => {
          if (state.onlyAltered && !analysis.columns.some(col => Boolean(row.values?.[col.key]?.alert))) {
            return false;
          }
          if (!needle) return true;
          return normalizeQuery(`${row.analysis} ${row.section || ''}`).includes(needle);
        });
        if (!visibleRows.length) {
          const emptyTr = document.createElement('tr');
          const emptyTd = document.createElement('td');
          emptyTd.colSpan = analysis.columns.length + 1;
          emptyTd.className = 'hhr-center-empty';
          emptyTd.textContent = 'Sin analitos coincidentes con el filtro.';
          emptyTr.appendChild(emptyTd);
          tbody.appendChild(emptyTr);
          return;
        }
        visibleRows.forEach(row => {
          const tr = document.createElement('tr');
          const name = document.createElement('td');
          const strong = document.createElement('strong');
          strong.textContent = row.analysis;
          const section = document.createElement('span');
          section.className = 'hhr-center-meta';
          section.textContent = row.section;
          name.append(strong, section);
          tr.appendChild(name);
          analysis.columns.forEach(column => {
            const td = document.createElement('td');
            td.className = 'hhr-lab-value';
            const finding = row.values && row.values[column.key];
            if (!finding) {
              td.textContent = '—';
            } else {
              if (finding.alert) td.classList.add('is-alert');
              td.append(
                document.createTextNode(
                  finding.result + (finding.unit ? ' ' + finding.unit : '') + directionArrow(finding)
                )
              );
              const deltaText = formatDeltaText(finding.delta, labHelper);
              if (deltaText) {
                const badge = document.createElement('span');
                badge.className = 'hhr-lab-delta is-' + finding.delta.direction;
                badge.textContent = deltaText;
                badge.title = `Previo (${finding.delta.previousLabel}): ${finding.delta.previousResult}`;
                td.appendChild(badge);
              }
              if (finding.refValue) {
                const ref = document.createElement('span');
                ref.className = 'hhr-lab-ref';
                ref.textContent = 'Ref. ' + finding.refValue;
                td.appendChild(ref);
              }
            }
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
      };
      alteredToggle.addEventListener('click', () => {
        state.onlyAltered = !state.onlyAltered;
        alteredToggle.setAttribute('aria-pressed', String(state.onlyAltered));
        renderRows();
      });
      search.addEventListener('input', () => {
        state.query = search.value;
        renderRows();
      });
      renderRows();
      table.appendChild(tbody);
      wrap.appendChild(table);
      host.appendChild(wrap);
      return;
    }

    if (activeTab === 'trends') {
      if (!analysis.trends.length) {
        const empty = document.createElement('div');
        empty.className = 'hhr-center-empty';
        empty.textContent = 'Se necesitan al menos dos valores numéricos del mismo analito para mostrar tendencias.';
        host.appendChild(empty);
        return;
      }
      const trends = document.createElement('div');
      trends.className = 'hhr-lab-trends';
      analysis.trends.forEach(trend => {
        const card = document.createElement('article');
        card.className = 'hhr-lab-trend-card';
        const head = document.createElement('div');
        head.className = 'hhr-lab-trend-head';
        const title = document.createElement('strong');
        title.textContent = trend.analysis + (trend.unit ? ' · ' + trend.unit : '');
        head.appendChild(title);
        if (trend.points.length >= 2) {
          const prevPt = trend.points[trend.points.length - 2];
          const lastPt = trend.points[trend.points.length - 1];
          const change = Number((lastPt.value - prevPt.value).toFixed(4));
          const dir = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
          const deltaText = formatDeltaText({ change, direction: dir }, labHelper);
          const shift = document.createElement('span');
          shift.className = 'hhr-lab-trend-shift' + (dir !== 'flat' ? ' is-' + dir : '');
          shift.textContent = `${String(prevPt.value).replace('.', ',')} → ${String(lastPt.value).replace('.', ',')}` +
            (deltaText ? ` (${deltaText})` : '');
          head.appendChild(shift);
        }
        card.appendChild(head);
        appendLabTrendChart(card, trend);
        trends.appendChild(card);
      });
      host.appendChild(trends);
      return;
    }

    analysis.reports.forEach((report, reportIndex) => {
      const details = document.createElement('details');
      details.className = 'hhr-lab-report';
      details.open = reportIndex === 0;
      const reportSummary = document.createElement('summary');
      reportSummary.textContent = `${minuteLabel(report.label)} · ${report.findings.length} resultados` +
        (report.examNames.length ? ' · ' + report.examNames.join(', ') : '');
      details.appendChild(reportSummary);
      if (report.error) {
        const error = document.createElement('div');
        error.className = 'hhr-rx-error';
        error.textContent = report.error;
        details.appendChild(error);
      }
      const table = document.createElement('table');
      table.className = 'hhr-center-table';
      const tbody = document.createElement('tbody');
      report.findings.forEach(finding => {
        const tr = document.createElement('tr');
        const name = document.createElement('td');
        name.dataset.label = 'Examen';
        name.textContent = finding.analysis;
        const value = document.createElement('td');
        value.dataset.label = 'Resultado';
        value.className = 'hhr-lab-value' + (finding.alert ? ' is-alert' : '');
        value.textContent = finding.result + (finding.unit ? ' ' + finding.unit : '') + directionArrow(finding);
        const reference = document.createElement('td');
        reference.dataset.label = 'Referencia';
        reference.textContent = finding.refValue || '—';
        const section = document.createElement('td');
        section.dataset.label = 'Sección';
        section.textContent = finding.section;
        tr.append(name, value, reference, section);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      details.appendChild(table);
      host.appendChild(details);
    });
  };

  globalThis.HhrLabAnalysisView = Object.freeze({ copyText, appendLabTrendChart, renderLabAnalysis });
})();
