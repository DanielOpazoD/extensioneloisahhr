// Read the Braden fields of a dedicated note or of a block inside an evolution.
(() => {
  'use strict';
  const { nextValuationDate } = globalThis.HhrClinicalAssessmentClock;
  const { readHeader, readResult } = globalThis.HhrChecklistNoteFormat;
  const LEGACY_HEADING = '#EscalaBraden';
  const detailsLabel = 'Observaciones de piel e intervenciones:';

  function readAssessment(text, note, embedded) {
    const braden = globalThis.HhrChecklistBraden;
    if (!braden) return null;
    const header = readHeader(text, globalThis.HhrBradenTemplates || [], LEGACY_HEADING);
    if (!header) return null;
    const { template, valuation, body: [subtotal, ...body], legacy } = header;
    if (!subtotal?.startsWith('Subpuntajes: ')) return null;

    const dimensions = template.fields.filter(field => field.type === 'choice');
    const entries = subtotal.slice('Subpuntajes: '.length).split(/\s*·\s*/);
    if (entries.length !== dimensions.length) return null;
    const answers = {};
    for (const [index, field] of dimensions.entries()) {
      const [, code, points] = /^([A-Z]{1,2}) ([1-4])$/.exec(entries[index]) || [];
      const option = field.options.find(item => item.points === Number(points));
      if (code !== field.shortCode || !option || body[index] !== field.label + ': ' + option.label) return null;
      answers[field.id] = option.label;
    }
    const score = braden.evaluateDraft(template, answers);
    const [total, risk] = body.slice(dimensions.length);
    if (!score.complete) return null;
    const result = readResult(total, risk, score, braden.RISK_FIELD, legacy);
    if (!result) return null;

    if (!embedded) {
      let end = dimensions.length + 2;
      if (body[end]?.startsWith('Reevaluar: ')) end++;
      if (body[end] === 'Cuidados planeados según riesgo:') {
        end++;
        while (body[end]?.startsWith('• ')) end++;
      }
      if (body[end] && !body[end].startsWith(detailsLabel)) return null;
    }

    const voided = note.crossedOut || note.archived;
    return {
      scale: template.title, valuation, ...result,
      ...(embedded ? { templateId: template.id } : {}),
      nextDate: voided ? null : nextValuationDate(valuation.date, braden.REASSESS_BY_RISK[score.risk].days),
    };
  }

  const parse = (text, note = {}) => readAssessment(text, note, false);
  const readBlock = (text, note = {}) => readAssessment(text, note, true);
  globalThis.HhrClinicalBradenNotes = Object.freeze({ parse, readBlock });
})();
