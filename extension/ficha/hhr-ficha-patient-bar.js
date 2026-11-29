/**
 * The patient in Eloísa's green bar, with one hierarchy (owner, 29-11-2026): the name first; under it, smaller and in
 * one line, the RUN, the bed and the admission. The RUN is copied with a click (or Enter), and says «Copiado».
 *
 * Read on saved pages (29-11-2026, structure only): the toolbar holds the name in its first stack, then stacks of
 * pairs «label» «: value» (RUN, Diagnóstico, Ubicación, Fecha de Ingreso, Horas). Only attributes on Eloísa's nodes,
 * read by ficha/hhr-ficha-patient-bar.css; no node is added. The diagnosis keeps its own mark (hidden, as before).
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaPatientBar) return;
  const PATIENT = '#menu-app-bar-element .MuiToolbar-root > .MuiStack-root';
  const FIELDS = new Map([['run', 'run'], ['ubicacion', 'location'], ['fecha de ingreso', 'admission'], ['horas', 'hours'], ['edad', 'age']]);
  const plain = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const valueOf = span => String(span?.textContent || '').replace(/^\s*:\s*/, '').trim();
  let marked = new Set();

  const set = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
  function refresh(on) {
    const next = new Set();
    const patient = on ? document.querySelector(PATIENT) : null;
    if (patient) {
      set(patient, 'data-hhr-bar', 'patient');
      next.add(patient);
      for (const label of patient.querySelectorAll('.MuiStack-root > span.MuiTypography-caption:first-child')) {
        const field = FIELDS.get(plain(label.textContent));
        const value = label.nextElementSibling;
        if (!field || !value || !valueOf(value)) continue;
        set(label.parentElement, 'data-hhr-bar-field', field);
        next.add(label.parentElement);
        if (field === 'run') {
          set(value, 'role', 'button');
          set(value, 'tabindex', '0');
          set(value, 'title', 'Copiar RUN');
          set(value, 'data-hhr-copy-run', '');
          next.add(value);
        }
      }
    }
    for (const el of marked) {
      if (next.has(el)) continue;
      for (const name of ['data-hhr-bar', 'data-hhr-bar-field', 'data-hhr-copy-run', 'data-hhr-copied']) el.removeAttribute(name);
      if (el.matches('span')) for (const name of ['role', 'tabindex', 'title']) el.removeAttribute(name);
    }
    marked = next;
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
