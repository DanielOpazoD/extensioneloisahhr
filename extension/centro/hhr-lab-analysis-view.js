/**
 * Pure DOM/SVG renderer for Centro HHR Syslab analysis (comparison table, trend charts, per-report details).
 */
(() => {
  'use strict';

  const copyText = async text => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  };

  const appendLabTrendChart = (container, trend) => {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('viewBox', '0 0 420 130');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Tendencia de ' + trend.analysis);
    const values = trend.points.map(point => Number(point.value));
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const spread = maxValue - minValue || Math.max(Math.abs(maxValue) * 0.1, 1);
    const xFor = index => 24 + (trend.points.length === 1 ? 0 : index * (372 / (trend.points.length - 1)));
    const yFor = value => 108 - ((value - minValue) / spread) * 82;
    const baseline = document.createElementNS(namespace, 'line');
    baseline.setAttribute('x1', '24');
    baseline.setAttribute('x2', '396');
    baseline.setAttribute('y1', '108');
    baseline.setAttribute('y2', '108');
    baseline.setAttribute('stroke', '#d6dfdd');
    svg.appendChild(baseline);
    const polyline = document.createElementNS(namespace, 'polyline');
    polyline.setAttribute('points', trend.points.map((point, index) => `${xFor(index)},${yFor(point.value)}`).join(' '));
    polyline.setAttribute('fill', 'none');
    polyline.setAttribute('stroke', '#15978b');
    polyline.setAttribute('stroke-width', '2');
    svg.appendChild(polyline);
    trend.points.forEach((point, index) => {
      const circle = document.createElementNS(namespace, 'circle');
      circle.setAttribute('cx', String(xFor(index)));
      circle.setAttribute('cy', String(yFor(point.value)));
      circle.setAttribute('r', point.alert ? '4.5' : '3.5');
      circle.setAttribute('fill', point.alert ? '#c94c43' : '#15978b');
      const title = document.createElementNS(namespace, 'title');
      title.textContent = `${point.label}: ${point.value}${trend.unit ? ' ' + trend.unit : ''}`;
      circle.appendChild(title);
      svg.appendChild(circle);
      const label = document.createElementNS(namespace, 'text');
      label.setAttribute('x', String(xFor(index)));
      label.setAttribute('y', String(Math.max(12, yFor(point.value) - 8)));
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('font-size', '9');
      label.setAttribute('fill', point.alert ? '#a43730' : '#43514e');
      label.textContent = String(point.value);
      svg.appendChild(label);
    });
    container.appendChild(svg);
    const labels = document.createElement('div');
    labels.className = 'hhr-lab-trend-labels';
    trend.points.forEach(point => {
      const label = document.createElement('span');
      label.textContent = point.label.replace(/\s+\d{1,2}:\d{2}(?::\d{2})?$/, '');
      labels.appendChild(label);
    });
    container.appendChild(labels);
  };

  const renderLabAnalysis = (host, analysis, activeTab, onTabChange, labHelper) => {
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
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'hhr-center-action';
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
    summary.appendChild(copy);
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
      const wrap = document.createElement('div');
      wrap.className = 'hhr-lab-comparison-wrap';
      const table = document.createElement('table');
      table.className = 'hhr-center-table hhr-lab-comparison';
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      ['Variable', ...analysis.columns.map(column => column.label)].forEach(labelText => {
        const th = document.createElement('th');
        th.textContent = labelText;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      analysis.comparison.forEach(row => {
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
            td.append(document.createTextNode(finding.result + (finding.unit ? ' ' + finding.unit : '')));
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
        const title = document.createElement('strong');
        title.textContent = trend.analysis + (trend.unit ? ' · ' + trend.unit : '');
        card.appendChild(title);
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
      reportSummary.textContent = `${report.label} · ${report.findings.length} resultados` +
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
        value.textContent = finding.result + (finding.unit ? ' ' + finding.unit : '');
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
