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
  const PATIENT = globalThis.HhrEloisaMap.select.barPatient;
  const FIELDS = new Map([['run', 'run'], ['numero de identificacion', 'id'], ['ubicacion', 'location'], ['fecha de ingreso', 'admission'],
    ['horas', 'hours'], ['dias', 'days'], ['edad', 'age']]);
  // What a click copies, and what it says it copies.
  const COPIED = new Map([['run', 'Copiar RUN'], ['id', 'Copiar identificación']]);
  const plain = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const valueOf = span => String(span?.textContent || '').replace(/^\s*:\s*/, '').trim();
  const marks = globalThis.HhrFichaMarks.owner('patient-bar');

  function refresh(on) {
    const set = marks.set;
    marks.begin();
    const patient = on ? document.querySelector(PATIENT) : null;
    if (patient) {
      set(patient, 'data-hhr-bar', 'patient');
      for (const label of patient.querySelectorAll('.MuiStack-root > span.MuiTypography-caption:first-child')) {
        const field = FIELDS.get(plain(label.textContent));
        const value = label.nextElementSibling;
        if (!field || !value || !valueOf(value)) continue;
        set(label.parentElement, 'data-hhr-bar-field', field);
        if (COPIED.has(field)) {
          set(value, 'role', 'button');
          set(value, 'tabindex', '0');
          set(value, 'title', COPIED.get(field));
          set(value, 'data-hhr-copy-run', '');
        }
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

  globalThis.HhrFichaPatientBar = Object.freeze({ refresh, clear: () => refresh(false) });
})();
