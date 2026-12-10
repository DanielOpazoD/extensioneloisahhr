/**
 * Pure contracts and analytics for the native Eloisa laboratory viewer.
 * UMD keeps the same implementation available to the MV3 worker, content script and Vitest.
 */
(function (root, factory) {
  const api = factory(root.HhrLabResultParser);
  root.HhrLabViewer = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (resultParser) {
  'use strict';
  if (!resultParser) throw new Error('No se pudo cargar el parser clínico de Syslab.');
  const {
    comparisonToken,
    extractRutBodyFromReportText,
    findingAlert,
    findingDirection,
    isOtherFluidSection,
    isSystemicTrendEligible,
    isUrineSection,
    normalizeAnalysisName,
    parseMeasurement,
    parseReportText,
    referenceBounds,
  } = resultParser;
  const IMPORTANT_ANALYSES = [
    'Recuento Leucocitos', 'Hemoglobina', 'Hematocrito', 'VCM', 'HCM',
    'Recuento de Plaquetas', 'Segmentados', 'Linfocitos', 'Proteina C Reactiva',
    'Procalcitonina', 'VHS', 'Creatinina', 'VFG', 'Nitrogeno Ureico', 'Uremia',
    'Sodio', 'Potasio', 'Cloro', 'HCO3', 'Calcio', 'Fosforo', 'pH', 'pCO2', 'pO2',
    'Lactato', 'ASAT/GOT', 'ALAT/GPT', 'GGT', 'Fosfatasa Alcalina',
    'Bilirrubinas', 'Bilirrubina Total', 'Bilirrubina Directa', 'LDH',
    'Protrombina', 'TTPK', 'INR', 'Albumina', 'Proteinas Totales', 'Troponina',
    'Dimero', 'CK Total', 'Magnesio', 'TSH', 'T4L', 'Acido Urico', 'Glicemia',
    'Hb glicosilada', 'Colesterol Total', 'LDL', 'HDL', 'TG', 'RAC', 'RPC',
  ];
  const IMPORTANT_TOKEN_INDEX = new Map(IMPORTANT_ANALYSES.map((name, index) => [comparisonToken(name), index]));
  const CLINICAL_ABBREVIATIONS = Object.freeze({
    'Recuento Leucocitos': 'Leu',
    Hemoglobina: 'Hb',
    Hematocrito: 'Hto',
    VCM: 'VCM',
    HCM: 'HCM',
    'Recuento de Plaquetas': 'Plaq',
    Segmentados: 'Seg',
    Linfocitos: 'Linf',
    'Proteina C Reactiva': 'PCR',
    Procalcitonina: 'PCT',
    VHS: 'VHS',
    Creatinina: 'Crea',
    VFG: 'VFG',
    'Nitrogeno Ureico': 'BUN',
    Uremia: 'Urea',
    Sodio: 'Na',
    Potasio: 'K',
    Cloro: 'Cl',
    HCO3: 'HCO3',
    Calcio: 'Ca',
    Fosforo: 'P',
    pH: 'pH',
    pCO2: 'pCO2',
    pO2: 'pO2',
    Lactato: 'Lac',
    'ASAT/GOT': 'GOT',
    'ALAT/GPT': 'GPT',
    GGT: 'GGT',
    'Fosfatasa Alcalina': 'FA',
    Bilirrubinas: 'BT',
    'Bilirrubina Total': 'BT',
    'Bilirrubina Directa': 'BD',
    LDH: 'LDH',
    Protrombina: 'TP',
    TTPK: 'TTPK',
    INR: 'INR',
    Albumina: 'Alb',
    'Proteinas Totales': 'Prot. tot.',
    Troponina: 'Trop',
    Dimero: 'DD',
    'CK Total': 'CK',
    Magnesio: 'Mg',
    TSH: 'TSH',
    T4L: 'T4L',
    'Acido Urico': 'Ác. Úrico',
    Glicemia: 'Gli',
    'Hb glicosilada': 'HbA1c',
    'Colesterol Total': 'Col. T',
    LDL: 'LDL',
    HDL: 'HDL',
    TG: 'TG',
    RAC: 'RAC',
    RPC: 'RPC',
  });
  const ABBREVIATION_BY_TOKEN = new Map(
    Object.entries(CLINICAL_ABBREVIATIONS).map(([name, abbr]) => [comparisonToken(name), abbr])
  );
  const importantRank = analysis => {
    const token = comparisonToken(analysis);
    if (IMPORTANT_TOKEN_INDEX.has(token)) return IMPORTANT_TOKEN_INDEX.get(token);
    if (/^troponina\b/.test(token)) return IMPORTANT_TOKEN_INDEX.get('troponina');
    if (/^dimero\b/.test(token)) return IMPORTANT_TOKEN_INDEX.get('dimero');
    if (/^(?:vfg|egfr|(?:velocidad\s+de\s+)?filtracion\s+glomerular)\b/.test(token)) {
      return IMPORTANT_TOKEN_INDEX.get('vfg');
    }
    return -1;
  };
  const cleanText = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const normalizeRutBody = value => cleanText(value)
    .replace(/\./g, '')
    .replace(/-.*$/, '')
    .replace(/\D/g, '');
  const normalizePatientRutBody = value => {
    const raw = cleanText(value).toUpperCase();
    if (raw.includes('-')) return normalizeRutBody(raw);
    const compact = raw.replace(/[^0-9K]/g, '');
    if (!/^\d{6,8}[0-9K]$/.test(compact)) return normalizeRutBody(raw);
    const body = compact.slice(0, -1);
    let sum = 0;
    let multiplier = 2;
    for (let index = body.length - 1; index >= 0; index -= 1) {
      sum += Number(body[index]) * multiplier;
      multiplier = multiplier === 7 ? 2 : multiplier + 1;
    }
    const remainder = 11 - (sum % 11);
    const verifier = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
    return verifier === compact.slice(-1) ? body : normalizeRutBody(raw);
  };
  const parseDate = (date, time) => {
    const match = cleanText(date).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return 0;
    const timeMatch = cleanText(time).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    return new Date(
      Number(match[3]), Number(match[2]) - 1, Number(match[1]),
      timeMatch ? Number(timeMatch[1]) : 0,
      timeMatch ? Number(timeMatch[2]) : 0,
      timeMatch && timeMatch[3] ? Number(timeMatch[3]) : 0
    ).getTime();
  };
  const sanitizeExamList = exams => (Array.isArray(exams) ? exams : [])
    .filter(exam => exam && /^\d+$/.test(String(exam.id || '')))
    .map(exam => ({
      id: String(exam.id),
      date: cleanText(exam.date),
      time: cleanText(exam.time),
      patientName: cleanText(exam.patientName),
      origin: cleanText(exam.origin),
      exams: (Array.isArray(exam.exams) ? exam.exams : []).slice(0, 80).map(cleanText).filter(Boolean),
      ...(exam.validationSignature ? { validationSignature: cleanText(exam.validationSignature) } : {}),
    }))
    .sort((a, b) => parseDate(b.date, b.time) - parseDate(a.date, a.time))
    .slice(0, 100);
  const examRowsMatchRut = (exams, expectedRutBody) => {
    const expected = normalizeRutBody(expectedRutBody);
    return /^\d{5,9}$/.test(expected) && Array.isArray(exams) && exams.every(exam =>
      exam && normalizeRutBody(exam.rutBody) === expected
    );
  };
  const isValidDetailOutcome = (detail, expectedRut) => {
    if (detail.status === 'no_validated_results') {
      return !detail.rutBody && !detail.error && !detail.findings && !detail.pdfBase64;
    }
    return !detail.status && normalizeRutBody(detail.rutBody) === expectedRut &&
      !cleanText(detail.error) && Array.isArray(detail.findings);
  };
  const validateDetailBatch = (details, expectedExamIds, expectedRutBody) => {
    const examIds = (Array.isArray(expectedExamIds) ? expectedExamIds : []).map(String);
    const expectedRut = normalizeRutBody(expectedRutBody);
    if (
      !examIds.length ||
      new Set(examIds).size !== examIds.length ||
      !/^\d{5,9}$/.test(expectedRut) ||
      !Array.isArray(details)
    ) return null;
    if (details.length !== examIds.length) return null;
    const expected = new Set(examIds);
    const detailsByExamId = new Map();
    for (const detail of details) {
      if (!detail || typeof detail !== 'object') return null;
      const examId = String(detail.examId || '');
      if (
        !expected.has(examId) ||
        detailsByExamId.has(examId)
      ) return null;
      if (!isValidDetailOutcome(detail, expectedRut)) return null;
      detailsByExamId.set(examId, detail);
    }
    return examIds.every(examId => detailsByExamId.has(examId))
      ? examIds.map(examId => detailsByExamId.get(examId))
      : null;
  };
  const analysisSort = (a, b) => {
    const indexA = importantRank(a);
    const indexB = importantRank(b);
    if (indexA !== -1 || indexB !== -1) {
      if (indexA === -1) return 1;
      if (indexB === -1) return -1;
      return indexA - indexB;
    }
    return a.localeCompare(b, 'es');
  };
  const sanitizeFinding = value => {
    if (!value || typeof value !== 'object') return null;
    const section = cleanText(value.section) || 'GENERAL';
    const analysis = normalizeAnalysisName(value.analysis, section);
    const result = cleanText(value.result);
    if (!analysis || !result) return null;
    const finding = {
      section,
      analysis,
      result,
      unit: cleanText(value.unit),
      refValue: cleanText(value.refValue),
      qualitative: Boolean(value.qualitative),
    };
    const direction = typeof findingDirection === 'function' ? findingDirection(finding) : (findingAlert(finding) ? 'abnormal' : null);
    finding.direction = direction;
    finding.alert = Boolean(direction);
    return finding;
  };
  const buildAnalysis = (details, exams) => {
    const safeExams = sanitizeExamList(exams);
    const examById = new Map(safeExams.map(exam => [exam.id, exam]));
    const reports = [];
    for (const detail of Array.isArray(details) ? details : []) {
      if (!detail || detail.status === 'no_validated_results') continue;
      const exam = examById.get(String(detail.examId || ''));
      if (!exam) continue;
      const findings = (Array.isArray(detail.findings) ? detail.findings : [])
        .map(sanitizeFinding).filter(Boolean).slice(0, 500);
      reports.push({
        examId: exam.id,
        date: exam.date,
        time: exam.time,
        label: `${exam.date}${exam.time ? ' ' + exam.time : ''}`,
        timestamp: parseDate(exam.date, exam.time),
        examNames: exam.exams,
        findings,
        error: cleanText(detail.error),
      });
    }
    reports.sort((a, b) => a.timestamp - b.timestamp);

    const columns = reports.map(report => ({
      key: report.examId,
      label: report.label,
      examNames: report.examNames,
      error: report.error,
    }));
    const rowsByName = new Map();
    for (const report of reports) {
      for (const finding of report.findings) {
        const rowKey = [finding.section, finding.analysis, finding.unit].map(comparisonToken).join('|');
        if (!rowsByName.has(rowKey)) {
          rowsByName.set(rowKey, {
            key: rowKey,
            analysis: finding.analysis,
            section: finding.section,
            unit: finding.unit,
            values: {},
          });
        }
        rowsByName.get(rowKey).values[report.examId] = finding;
      }
    }
    const comparison = [...rowsByName.values()].sort((a, b) => analysisSort(a.analysis, b.analysis));
    for (const row of comparison) {
      let prev = null;
      let latestDelta = null;
      for (const report of reports) {
        const finding = row.values[report.examId];
        if (!finding) continue;
        const measurement = parseMeasurement(finding.result, finding);
        if (!measurement || measurement.comparator !== '=') continue;
        if (prev) {
          const change = Number((measurement.value - prev.value).toFixed(4));
          const pct = prev.value !== 0
            ? Math.round(((measurement.value - prev.value) / Math.abs(prev.value)) * 100)
            : null;
          const delta = {
            previousValue: prev.value,
            previousResult: prev.result,
            previousLabel: prev.label,
            change,
            pct,
            direction: change > 0 ? 'up' : change < 0 ? 'down' : 'flat',
          };
          finding.delta = delta;
          latestDelta = delta;
        }
        prev = { value: measurement.value, result: finding.result, label: report.label };
      }
      if (latestDelta) row.latestDelta = latestDelta;
    }
    const trends = comparison.map(row => {
      let refBounds = null;
      const points = reports.map(report => {
        const finding = row.values[report.examId];
        if (!finding || !isSystemicTrendEligible(finding)) return null;
        const measurement = parseMeasurement(finding.result, finding);
        if (!measurement || measurement.comparator !== '=') return null;
        if (finding.refValue && typeof referenceBounds === 'function') {
          const parsedBounds = referenceBounds(finding.refValue, finding);
          if (parsedBounds && (parsedBounds.min != null || parsedBounds.max != null)) {
            refBounds = { min: parsedBounds.min, max: parsedBounds.max };
          }
        }
        return {
          examId: report.examId,
          label: report.label,
          timestamp: report.timestamp,
          value: measurement.value,
          alert: finding.alert,
          direction: finding.direction || null,
        };
      }).filter(Boolean);
      return { analysis: row.analysis, unit: row.unit, refBounds, points };
    }).filter(trend => trend.points.length >= 2).slice(0, 24);

    return {
      omittedExamIds: (Array.isArray(details) ? details : []).filter(detail => detail.status === 'no_validated_results').map(detail => detail.examId),
      columns,
      comparison,
      trends,
      reports: reports.slice().reverse(),
      summary: {
        reportCount: reports.length,
        findingCount: reports.reduce((total, report) => total + report.findings.length, 0),
        alertCount: reports.reduce(
          (total, report) => total + report.findings.filter(finding => finding.alert).length,
          0
        ),
      },
    };
  };

  const comparisonClipboard = analysis => {
    if (!analysis || !Array.isArray(analysis.columns)) return '';
    const lines = [['Variable', ...analysis.columns.map(column => column.label)].join('\t')];
    for (const row of Array.isArray(analysis.comparison) ? analysis.comparison : []) {
      lines.push([
        [row.analysis, row.section, row.unit].filter(Boolean).join(' · '),
        ...analysis.columns.map(column => {
          const finding = row.values && row.values[column.key];
          return finding ? `${finding.result}${finding.unit ? ' ' + finding.unit : ''}` : '--';
        }),
      ].join('\t'));
    }
    return lines.join('\n');
  };

  const abbreviateAnalysisName = analysis => {
    const token = comparisonToken(analysis);
    if (ABBREVIATION_BY_TOKEN.has(token)) return ABBREVIATION_BY_TOKEN.get(token);
    if (/^troponina\b/.test(token)) return 'Trop';
    if (/^dimero\b/.test(token)) return 'DD';
    if (/^(?:vfg|egfr|(?:velocidad\s+de\s+)?filtracion\s+glomerular)\b/.test(token)) return 'VFG';
    return cleanText(analysis);
  };

  const specimenQualifier = finding => {
    if (!finding || finding.analysis === 'RAC' || finding.analysis === 'RPC') return '';
    const section = finding.section || '';
    if (typeof isUrineSection === 'function' && isUrineSection(section)) return 'orina';
    if (typeof isOtherFluidSection === 'function' && isOtherFluidSection(section)) {
      return /\blcr\b/i.test(comparisonToken(section)) ? 'LCR' : 'líq.';
    }
    return '';
  };

  const formatClinicalResult = finding => {
    const raw = cleanText(finding && finding.result);
    if (!raw) return '';
    const formatted = /^(?:[<>]=?|[≤≥])?[+-]?\d+\.\d{1,2}$/.test(raw) ? raw.replace('.', ',') : raw;
    const dir = finding && finding.direction !== undefined
      ? finding.direction
      : (typeof findingDirection === 'function' ? findingDirection(finding) : (finding && finding.alert ? 'abnormal' : null));
    if (dir === 'high') return formatted + '↑';
    if (dir === 'low') return formatted + '↓';
    if (dir === 'abnormal') return formatted + '*';
    return formatted;
  };

  const formatShortDate = (label, includeTime) => {
    const clean = cleanText(label);
    const match = clean.match(/^(\d{1,2})[\/-](\d{1,2})(?:[\/-]\d{2,4})?(?:\s+(\d{1,2}:\d{2}))?/);
    if (!match) return clean || 's/f';
    const day = match[1].padStart(2, '0');
    const month = match[2].padStart(2, '0');
    return includeTime && match[3] ? `${day}/${month} ${match[3]}` : `${day}/${month}`;
  };

  const formatDelta = delta => {
    if (!delta || !Number.isFinite(Number(delta.change))) return '';
    const change = Number(delta.change);
    if (change === 0) return '=';
    const abs = Math.abs(change);
    const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
    const rounded = Number(abs.toFixed(digits));
    const text = String(rounded).replace('.', ',');
    return (change > 0 ? '+' : '-') + text;
  };

  const formatEvolutionClipboard = (analysis, rows, dayCounts) => {
    const firstCol = analysis.columns[0];
    const lastCol = analysis.columns[analysis.columns.length - 1];
    const firstDate = formatShortDate(firstCol.label, (dayCounts.get(formatShortDate(firstCol.label, false)) || 0) > 1);
    const lastDate = formatShortDate(lastCol.label, (dayCounts.get(formatShortDate(lastCol.label, false)) || 0) > 1);
    const items = [];
    const seenLabels = new Set();
    for (const row of rows) {
      const series = analysis.columns.map(col => row.values && row.values[col.key]).filter(Boolean);
      if (series.length < 2) continue;
      const hasAltered = series.some(finding => Boolean(finding.alert));
      const isKey = importantRank(row.analysis) !== -1 && isSystemicTrendEligible(series[series.length - 1]);
      if (!hasAltered && !isKey) continue;
      const latest = series[series.length - 1];
      const prev = series[series.length - 2];
      const deltaText = latest.delta && latest.delta.direction !== 'flat' ? ` (${formatDelta(latest.delta)})` : '';
      const baseName = abbreviateAnalysisName(row.analysis);
      const spec = specimenQualifier(latest);
      const qualified = spec ? `${baseName} (${spec})` : baseName;
      const label = seenLabels.has(qualified) && row.section
        ? `${baseName} (${row.section.toLowerCase()})`
        : qualified;
      seenLabels.add(label);
      items.push(`${label} ${formatClinicalResult(prev)} → ${formatClinicalResult(latest)}${deltaText}`);
    }
    return items.length
      ? `Evolución Lab (${firstDate} → ${lastDate}): ${items.join(', ')}`
      : `Evolución Lab (${firstDate} → ${lastDate}): sin pares comparables de analitos clave o alterados.`;
  };

  const clinicalSummaryClipboard = (analysis, { mode = 'altered' } = {}) => {
    if (!analysis || !Array.isArray(analysis.columns) || !analysis.columns.length) return '';
    const rows = Array.isArray(analysis.comparison) ? analysis.comparison : [];
    const dayCounts = new Map();
    analysis.columns.forEach(column => {
      const dayKey = formatShortDate(column.label, false);
      dayCounts.set(dayKey, (dayCounts.get(dayKey) || 0) + 1);
    });
    if (mode === 'evolution' && analysis.columns.length >= 2) {
      return formatEvolutionClipboard(analysis, rows, dayCounts);
    }
    const summaryMode = mode === 'key' ? 'key' : 'altered';
    const lines = [];
    for (const column of analysis.columns) {
      const dayKey = formatShortDate(column.label, false);
      const dateLabel = formatShortDate(column.label, (dayCounts.get(dayKey) || 0) > 1);
      const items = [];
      const seenLabels = new Set();
      for (const row of rows) {
        const finding = row.values && row.values[column.key];
        if (!finding) continue;
        const isAltered = Boolean(finding.alert);
        const isKey = importantRank(row.analysis) !== -1 && isSystemicTrendEligible(finding);
        if (summaryMode === 'altered' ? !isAltered : (!isKey && !isAltered)) continue;
        const baseName = abbreviateAnalysisName(row.analysis);
        const spec = specimenQualifier(finding);
        const qualified = spec ? `${baseName} (${spec})` : baseName;
        const label = seenLabels.has(qualified) && row.section
          ? `${baseName} (${row.section.toLowerCase()})`
          : qualified;
        seenLabels.add(label);
        items.push(`${label} ${formatClinicalResult(finding)}`);
      }
      const emptyMsg = summaryMode === 'key'
        ? 'sin analitos clave ni alteraciones.'
        : 'sin valores fuera de rango.';
      lines.push(items.length ? `Lab ${dateLabel}: ${items.join(', ')}` : `Lab ${dateLabel}: ${emptyMsg}`);
    }
    return lines.join('\n');
  };

  return {
    abbreviateAnalysisName,
    buildAnalysis,
    clinicalSummaryClipboard,
    comparisonClipboard,
    examRowsMatchRut,
    findingAlert,
    findingDirection,
    formatDelta,
    extractRutBodyFromReportText,
    normalizeAnalysisName,
    normalizePatientRutBody,
    normalizeRutBody,
    parseReportText,
    sanitizeExamList,
    validateDetailBatch,
  };
});
