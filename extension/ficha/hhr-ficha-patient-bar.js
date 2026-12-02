/**
 * The patient in Eloísa's green bar, with one hierarchy (owner, 29-11-2026): the name first; under it, smaller and in
 * one line, the RUN, the bed and the admission. The RUN is copied with a click (or Enter), and says «Copiado».
 *
 * Read on saved pages (29-11-2026, structure only): the toolbar holds the name in its first stack, then stacks of
 * pairs «label» «: value» (RUN, Diagnóstico, Ubicación, Fecha de Ingreso, Horas). In Gestión de cuidados the first is
 * «Número de Identificación» and the time is «Días» (read on the page 29-11-2026). That number can be a passport: it is
 * copied as written and is never read as a RUN (AGENTS.md). Only attributes on Eloísa's nodes,
 * read by ficha/hhr-ficha-patient-bar.css; no node is added. The diagnosis keeps its own mark (hidden, as before).
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaPatientBar) return;
  const { select, episodeOf } = globalThis.HhrEloisaMap;
  const clock = globalThis.HhrClinicalAssessmentClock;
  const FIELDS = new Map([['run', 'run'], ['numero de identificacion', 'id'], ['ubicacion', 'location'], ['fecha de ingreso', 'admission'],
    ['horas', 'hours'], ['dias', 'days'], ['edad', 'age']]);
  // What a click copies, and what it says it copies.
  const COPIED = new Map([['run', 'Copiar RUN'], ['id', 'Copiar identificación']]);
  const plain = globalThis.HhrSharedUtils.foldLower;
  const valueOf = span => String(span?.textContent || '').replace(/^\s*:\s*/, '').trim();
  const unit = (number, singular, plural) => number + ' ' + (number === 1 ? singular : plural);

  function ageFromBirthDate(birthDate, now = new Date()) {
    const birth = clock?.birthDayOf(birthDate);
    if (!birth) return '';
    const today = clock.calendarDay(clock.hospitalDateTimeNow(now).date);
    if (!today || birth > today) return '';
    const elapsed = Math.floor((today - birth) / 86400000);
    if (elapsed < 30) return unit(elapsed, 'día', 'días');
    let years = today.getUTCFullYear() - birth.getUTCFullYear();
    let months = today.getUTCMonth() - birth.getUTCMonth();
    let days = today.getUTCDate() - birth.getUTCDate();
    if (days < 0) {
      months -= 1;
      const prevMonthDays = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)).getUTCDate();
      days += prevMonthDays;
    }
    if (months < 0) { years -= 1; months += 12; }
    if (years >= 4) return unit(years, 'año', 'años');
    if (years > 0) return months > 0 ? unit(years, 'año', 'años') + ', ' + unit(months, 'mes', 'meses') : unit(years, 'año', 'años');
    return days > 0 ? unit(months, 'mes', 'meses') + ', ' + unit(days, 'día', 'días') : unit(months, 'mes', 'meses');
  }

  function formatAge(text, birthDate, now = new Date()) {
    const original = String(text || '').replace(/\s+/g, ' ').trim();
    const matched = plain(original).match(/^(?:(\d+) anos?(?:,? )?)?(?:(\d+) mes(?:es)?(?:,? )?)?(?:(\d+) dias?)?$/);
    if (!original && birthDate) return ageFromBirthDate(birthDate, now);
    if (!Number(matched?.[1])) {
      const birth = clock?.birthDayOf(birthDate);
      const elapsed = birth ? (clock.calendarDay(clock.hospitalDateTimeNow(now).date) - birth) / 86400000 : null;
      if (elapsed !== null && elapsed >= 0 && elapsed < 30) return unit(elapsed, 'día', 'días');
    }
    if (!original || !matched) return original;
    const years = Number(matched[1] || 0), months = Number(matched[2] || 0), days = Number(matched[3] || 0);
    const yearsLabel = unit(years, 'año', 'años'), monthsLabel = unit(months, 'mes', 'meses');
    if (years >= 4) return yearsLabel;
    if (years) return months ? yearsLabel + ', ' + monthsLabel : yearsLabel;
    const daysLabel = unit(days, 'día', 'días');
    if (!months) return daysLabel;
    return days ? monthsLabel + ', ' + daysLabel : monthsLabel;
  }

  function bedAtLocation(location, knownBed) {
    if (knownBed && (location === knownBed || location.endsWith(' ' + knownBed))) return knownBed;
    // In both native headers the abbreviated bed follows the service and room (e.g. AMQI Neo 2 Neo2).
    return /(?:^|\s)([A-Za-z]+\d[A-Za-z0-9]*)$/.exec(location)?.[1] || '';
  }
  const marks = globalThis.HhrFichaMarks.owner('patient-bar');
  // The tools of the bar, known by the names Eloísa gives them (read on saved pages 30-11-2026): one family of line
  // icons in their place (owner, 30-11-2026: «mejores íconos»). Their buttons, menus and badges stay hers.
  const TOOLS = new Map([['ver mas informacion', 'more'], ['aislamiento', 'isolation'], ['trazabilidad del paciente', 'trace'],
    ['gestor documental', 'documents'], ['add an alarm', 'alarm']]);
  // The patient's age (owner, 30-11-2026), read once per episode from the patient's header (the reader the ficha's
  // script lends, the one the requests of laboratory use): «(71 años)». Read only.
  // How many documents the Gestor documental holds for the patient (owner, 30-11-2026), a number on its folder: read
  // once per episode, and again when its window closes, where one may have been added. Only the number is read.
  let age = '', bed = '', lastOn = false, readHeader = null, ageFor = null, readCount = null, documents = 0, recount = false;
  let headerHint = null;
  function applyHeaderHint(data, { silent = false } = {}) {
    if (!data || typeof data !== 'object') return false;
    const encId = String(data.encId || '');
    if (!/^[1-9]\d{0,15}$/.test(encId)) return false;
    const nextBed = typeof data.bed === 'string' ? data.bed.trim().slice(0, 24) : '';
    const nextBirth = typeof data.birthDate === 'string' ? data.birthDate.trim().slice(0, 32) : '';
    const est = Number(data.estimatedAge);
    const estUnit = typeof data.ageUnit === 'string' ? data.ageUnit.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
    const fallbackText = Number.isFinite(est) && est > 0 && estUnit && !/^0+$/.test(estUnit) ? est + ' ' + estUnit : '';
    const nextAge = formatAge('', nextBirth) || formatAge(fallbackText);
    if (!nextAge && !nextBed) return false;
    headerHint = { encId, age: nextAge, bed: nextBed };
    if (!silent && episodeOf(location.pathname) === encId) {
      if (nextBed) bed = nextBed;
      if (nextAge) age = nextAge;
      if (lastOn) refresh(true);
    }
    return true;
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (event.data?.type === 'HHR_PATIENT_HEADER_HINT') applyHeaderHint(event.data);
  });

  function readDetails(on) {
    const encounter = on ? episodeOf(location.pathname) : null;
    const dialog = Boolean(document.querySelector('[role="dialog"]'));
    if (encounter === ageFor && !(recount && !dialog)) return;
    const again = encounter === ageFor;
    ageFor = encounter; recount = false;
    if (!again) { age = ''; bed = ''; documents = 0; }
    if (!encounter) return;
    if (!again && (!headerHint || headerHint.encId !== encounter)) {
      const buffered = globalThis.HhrFichaLoadingStage?.live?.latestHeaderHint?.();
      if (buffered?.encId === encounter) applyHeaderHint(buffered, { silent: true });
    }
    const ask = (reader, use) => typeof reader === 'function' && Promise.resolve(reader(encounter))
      .then(result => {
        if (ageFor === encounter && episodeOf(location) === encounter && result && !result.error && result.ok !== false) use(result);
      }).catch(() => {});
    const hintMatches = !again && headerHint && headerHint.encId === encounter && Boolean(headerHint.age);
    if (hintMatches) {
      bed = headerHint.bed;
      age = headerHint.age;
    } else if (!again) {
      ask(readHeader, ({patient}) => {
        bed = String(patient?.bed || '').trim();
        age = formatAge(patient?.age, patient?.birthDate);
        refresh(lastOn);
      });
    }
    ask(readCount, result => { const next = Number(result.count) || 0; if (next !== documents) { documents = next; refresh(lastOn); } });
  }

  function refresh(on) {
    lastOn = on;
    readDetails(on);
    const set = marks.set;
    marks.begin();
    const patient = on ? document.querySelector(select.barPatient) : null;
    if (patient) {
      set(patient, 'data-hhr-bar', 'patient');
      const bar = patient.closest(select.bar);
      set(bar, 'data-hhr-patient-header', '');
      const name = bar?.querySelector(select.barName);
      if (name && age) set(name, 'data-hhr-bar-age', '(' + age + ')');
      for (const button of bar?.querySelectorAll('button[aria-label]') || []) {
        const tool = TOOLS.get(plain(button.getAttribute('aria-label')));
        if (tool) set(button, 'data-hhr-bar-tool', tool);
        if (tool === 'documents' && documents > 0) set(button, 'data-hhr-bar-count', documents > 99 ? '99+' : String(documents));
      }
      for (const label of patient.querySelectorAll('.MuiStack-root > span.MuiTypography-caption:first-child')) {
        const field = FIELDS.get(plain(label.textContent));
        const value = label.nextElementSibling;
        if (!field || !value || !valueOf(value)) continue;
        set(label.parentElement, 'data-hhr-bar-field', field);
        if (field === 'location') {
          const bedLabel = bedAtLocation(valueOf(value), bed);
          if (bedLabel) set(label.parentElement, 'data-hhr-bed-caption', 'Cama: ' + bedLabel);
        }
        if (COPIED.has(field)) {
          set(value, 'role', 'button');
          set(value, 'tabindex', '0');
          set(value, 'title', COPIED.get(field));
          set(value, 'data-hhr-copy-run', '');
          // The value says what it is: «Número de Identificación» is not drawn (owner, 30-11-2026).
          set(value, 'data-hhr-bar-text', valueOf(value));
        }
      }
      // The date alone at the end of the line is the day the patient came to the room they are in (owner, 30-11-2026):
      // it says so. The same day as the admission says nothing more and is not drawn.
      const since = [...patient.querySelectorAll('span.MuiTypography-caption')].find(span =>
        span.children.length === 1 && span.firstElementChild.matches('label') && /^\d{2}-\d{2}-\d{4}$/.test(span.textContent.trim()));
      if (since) {
        set(since, 'data-hhr-bar-field', 'since');
        const admission = patient.querySelector('[data-hhr-bar-field="admission"] > span:last-child');
        if (admission && valueOf(admission) === since.textContent.trim()) set(since, 'data-hhr-bar-same', '');
      }
    }
    // What is not marked now goes back as Eloísa had it: a title of hers stays hers (ficha/hhr-ficha-marks.js).
    marks.end();
    if (!patient) for (const copied of document.querySelectorAll('[data-hhr-copied]')) copied.removeAttribute('data-hhr-copied');
  }
  async function copy(value) {
    const run = valueOf(value);
    if (!run) return;
    try { await navigator.clipboard.writeText(run); } catch (_error) { return; }
    value.setAttribute('data-hhr-copied', '');
    setTimeout(() => value.removeAttribute('data-hhr-copied'), 1600);
  }
  document.addEventListener('click', event => {
    const value = event.target.closest?.('[data-hhr-copy-run]');
    if (value) void copy(value);
  }, true);
  document.addEventListener('keydown', event => {
    const value = event.target.closest?.('[data-hhr-copy-run]');
    if (value && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void copy(value); }
  }, true);

  /** The patient's age as the header says it («71 años»), or '' while unknown. */
  function setAge(text) {
    const next = formatAge(text);
    if (next === age) return;
    age = next;
    refresh(lastOn);
  }

  /** The reader of the patient's header (encounter → {patient: {age}}) and the ficha's way to the worker, which counts
      the documents (operation «count» of the Gestor documental, documentos/patient-document-manager-runtime.js). */
  const useHeader = (header, send = null) => {
    const type = globalThis.HhrRayenMessageContract?.types?.PATIENT_DOCUMENT_MANAGER_REQUEST;
    readHeader = header;
    readCount = typeof send === 'function' && type ? encId => send({ type, encId, operation: 'count' }) : null;
    ageFor = null;
    if (!header) headerHint = null;
  };
  // Opening the Gestor documental: its count is read again once its window is gone.
  document.addEventListener('click', event => { if (event.target.closest?.('[data-hhr-bar-tool="documents"]')) recount = true; }, true);

  globalThis.HhrFichaPatientBar = Object.freeze({ refresh, setAge, formatAge, useHeader, clear: () => refresh(false) });
})();
