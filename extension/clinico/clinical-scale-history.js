// One parser for the chart and the worker. Only the worker's summary may reach the nursing list.
(() => {
  'use strict';
  // Eloísa may keep a note with the marks of its editor. Only those marks are removed: a «<» the
  // author wrote, as in «PAM <65», is text and stays.
  const MARKUP = /<\/?(?:p|div|span|br|strong|b|em|i|u|ul|ol|li|h[1-6]|font|table|tbody|tr|td)(?:\s[^<>]*)?\/?>/gi;
  const ENTITIES = {
    '&nbsp;': ' ', '&#160;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&apos;': "'",
  };
  const readable = note => String(note || '')
    .replace(/<br(?:\s[^<>]*)?\/?>|<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n').replace(MARKUP, '')
    .replace(/&(?:[a-z]+|#(?:160|39|x27));/gi, entity => ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const comparePlain = text => text.normalize('NFC').replace(/\s+/g, ' ').trim();
  function assessments(text, note) {
    if (!text.includes('Escala')) return [];
    return text.split(/(?:\r\n?|\n)(?=[^\S\r\n]*#?Escala)/).map(section => {
      const block = section.trimStart();
      return globalThis.HhrClinicalBradenNotes?.readBlock(block, note) || globalThis.HhrChecklistFalls?.readBlock(block, note);
    }).filter(Boolean);
  }

  function partition(notes, sources) {
    const evolutions = [], scores = [];
    const dateOnly = new Set();
    for (const note of notes) {
      const text = readable(note.note);
      const blocks = assessments(text, note);
      sources?.set(comparePlain(text), blocks.length > 0);
      if (!blocks.length) evolutions.push({ ...note, text });
      for (const block of blocks) {
        scores.push({ ...block, note, text });
        if (!block.valuation.time) dateOnly.add(block.valuation.date);
      }
    }
    // When a day includes a date-only assessment, keep Eloísa's publication order for that day.
    scores.sort((a, b) => b.valuation.date.localeCompare(a.valuation.date) ||
      (dateOnly.has(a.valuation.date) ? 0 : b.valuation.time.localeCompare(a.valuation.time)));
    return { evolutions, scores };
  }


  function current(scores, templateId, today) {
    return scores.filter(row => row.templateId === templateId && row.nextDate &&
      !row.note.crossedOut && !row.note.archived && row.valuation.date <= today);
  }

  function summary(notes, patient) {
    const { hospitalDateTimeNow, birthDayOf, calendarDay } = globalThis.HhrClinicalAssessmentClock;
    const { date, time } = hospitalDateTimeNow();
    const identity = { patientBirthDate:patient.birthDate, patientAge:patient.age };
    const { scores } = partition(notes);
    const braden = globalThis.HhrChecklistBraden.eligibleTemplate(identity, date);
    const fall = globalThis.HhrChecklistFalls.eligibleTemplate(identity, date);
    const birth = birthDayOf(patient.birthDate);
    const ageDays = birth && (calendarDay(date) - birth) / 86400000;
    function state(templateId) {
      if (!templateId) return { status:'unknown' };
      const latest = current(scores, templateId, date)[0];
      if (!latest) return { status:'empty' };
      return { status:latest.nextDate <= date ? 'due' : 'current', date:latest.valuation.date, next:latest.nextDate };
    }
    return {
      date, time,
      braden: birth && ageDays >= 0 && ageDays < 30 ? { status:'na' } : state(braden.templateId),
      falls: state(fall?.id),
    };
  }

  globalThis.HhrScaleHistory = Object.freeze({ readable, comparePlain, partition, current, summary });
})();
