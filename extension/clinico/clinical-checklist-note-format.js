// Shared plain-text fields for scored evolution notes. Scale models validate the clinical details.
(() => {
  'use strict';
  const { calendarDay, parseValuationStamp } = globalThis.HhrClinicalAssessmentClock;

  function buildHeader(template, date, author) {
    if (!calendarDay(date)) return null;
    const displayDate = String(date).split('-').reverse().join('-');
    return [template.evolutionHeading, 'Fecha: ' + displayDate, ...(author ? ['Evaluador: ' + author] : [])];
  }

  function readHeader(text, templates, legacyHeading) {
    if (typeof text !== 'string' || !/^#?Escala/.test(text)) return null;
    const lineEnd = text.search(/[\r\n]/);
    if (lineEnd < 0) return null;
    const heading = text.slice(0, lineEnd).trimEnd().normalize('NFC').replace(/\s+/g, ' ');
    const legacy = heading === legacyHeading;
    const template = templates.find(item => item.evolutionHeading === heading || item.previousHeadings?.includes(heading));
    if (!template && !legacy) return null;

    const lines = text.slice(lineEnd).normalize('NFC').split(/\r\n?|\n/)
      .map(line => line.trim().replace(/[\t\u00a0\u202f ]+/g, ' ')).filter(Boolean);
    if (legacy) {
      const [scale, stamp, ...body] = lines;
      const previousTemplate = templates.find(item => item.title === scale);
      const valuation = parseValuationStamp(stamp);
      return previousTemplate && valuation ? { template: previousTemplate, valuation, body, legacy } : null;
    }

    const [dateLine, ...body] = lines;
    const [, day, month, year] = /^Fecha: ?(\d{2})-(\d{2})-(\d{4})$/.exec(dateLine || '') || [];
    if (!year) return null;
    const date = `${year}-${month}-${day}`;
    const timeLine = body[0]?.startsWith('Hora:') ? body.shift() : '';
    const valuation = timeLine
      ? parseValuationStamp(date + ' ' + timeLine.slice('Hora:'.length).trim())
      : calendarDay(date) && { date, time: '' };
    if (!valuation) return null;
    if (body[0]?.startsWith('Evaluador: ')) body.shift();
    return { template, valuation, body, legacy };
  }

  const riskValue = (score, legacy) => legacy ? `${score.riskLabel} (${score.risk})` : score.riskLabel;

  function buildResultLines(score, riskField, legacy = false) {
    return [
      `Puntaje: ${score.points} / ${score.maximum}`,
      `${riskField} según escala: ${riskValue(score, legacy)}`,
    ];
  }

  function readPoints(line) {
    const match = /^Puntaje: ?(\d+) *\/ *(\d+)$/.exec(line || '');
    return match ? { points: Number(match[1]), maximum: Number(match[2]) } : null;
  }

  function readResult(totalLine, riskLine, score, riskField, legacy) {
    const result = readPoints(totalLine);
    if (!result || result.points !== score.points || result.maximum !== score.maximum) return null;
    const severity = riskValue(score, legacy);
    if (riskLine !== `${riskField} según escala: ${severity}` &&
        (legacy || riskLine !== `${riskField}: ${severity}`)) return null;
    return { ...result, risk: score.riskLabel };
  }

  globalThis.HhrChecklistNoteFormat = Object.freeze({ buildHeader, readHeader, buildResultLines, readResult, readPoints });
})();
