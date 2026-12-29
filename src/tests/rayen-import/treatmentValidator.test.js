// Fármacos' «Medico Validador:» is Eloísa's last validation, whoever made it: the role is read, and a validation
// that was not a physician's reads «Última validación» with that role (owner, 29-11-2026).
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/fichamedico/treatment-validator-runtime.js';
import '../../../extension/ficha/hhr-ficha-validator.js';

const FICHA = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/501';
const worker = validation => globalThis.HhrTreatmentValidator.create({
  authorize: async (_sender, encId) => encId === '501',
  client: { resolveSession: async () => ({ info: { token: 'token-eloisa', practitionerId: '7' } }),
    fetchTreatmentValidation: async () => ({ validation }) },
});
afterEach(() => { document.body.innerHTML = ''; delete globalThis.chrome; globalThis.HhrFichaValidator.reset(); });

describe('validador del tratamiento', () => {
  it('el service worker dice nombre, rol y fecha, solo a la pestaña de ese episodio y sin la sesión', async () => {
    const nurse = { healthCarePractitionerName: 'Ana Ejemplo Prueba', roleName: 'Enfermera(o)', creationDatetime: '2026-11-28T10:00:00-05:00', deleted: false };
    const answer = await worker(nurse).handle({ encId: '501' }, { tab: { url: FICHA } });
    expect(answer).toEqual({ ok: true, validation: { name: 'Ana Ejemplo Prueba', role: 'Enfermera(o)', at: '2026-11-28T10:00:00-05:00', physician: false } });
    expect(JSON.stringify(answer)).not.toContain('token-eloisa');
    expect((await worker({ ...nurse, roleName: 'Médico Cirujano' }).handle({ encId: '501' }, { tab: { url: FICHA } })).validation.physician).toBe(true);
    expect((await worker(nurse).handle({ encId: '502' }, { tab: { url: FICHA } })).ok).toBe(false);
    expect((await worker(null).handle({ encId: '501' }, { tab: { url: FICHA } })).validation).toBeNull();
  });

  it('en la ficha marca la línea solo si la última validación no fue de un médico y es la misma persona', async () => {
    const line = value => {
      document.body.innerHTML = `<div data-hhr-reading="order-validator"><span class="MuiTypography-root">Medico Validador:</span>
        <span class="MuiTypography-root">${value}</span></div>`;
      return document.querySelector('[data-hhr-reading]');
    };
    const answer = validation => { globalThis.chrome = { runtime: { lastError: null, sendMessage: (_m, reply) => reply({ ok: true, validation }) } };
      globalThis.HhrFichaValidator.reset(); };
    const place = { pathname: '/dashboard/encounter-list/501' };
    let row = line('Ana Prueba - (28-11-2026)');
    answer({ name: 'Ana Ejemplo Prueba', role: 'Enfermera(o)', physician: false });
    await globalThis.HhrFichaValidator.check(row, { location: place });
    expect(row.dataset.hhrValidatorRole).toBe('other');
    expect(row.children[1].dataset.hhrValidatorRole).toBe('Enfermera(o)');
    row = line('Luis Prueba - (28-11-2026)');
    answer({ name: 'Luis Ejemplo Prueba', role: 'Médico', physician: true });
    await globalThis.HhrFichaValidator.check(row, { location: place });
    expect(row.hasAttribute('data-hhr-validator-role')).toBe(false);
    // Eloísa names someone else than the answer: the line is not touched.
    row = line('Otra Persona - (28-11-2026)');
    answer({ name: 'Ana Ejemplo Prueba', role: 'Enfermera(o)', physician: false });
    await globalThis.HhrFichaValidator.check(row, { location: place });
    expect(row.hasAttribute('data-hhr-validator-role')).toBe(false);
  });

  it('descarta respuestas tardías tras cambiar de episodio y aplica backoff breve en fallos transitorios (DEC-190)', async () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = '<div data-hhr-reading="order-validator"><span class="MuiTypography-root">Medico Validador:</span>' +
        '<span class="MuiTypography-root">Ana Prueba - (28-11-2026)</span></div>';
      const row = document.querySelector('[data-hhr-reading]');
      const place = { pathname: '/dashboard/encounter-list/501' };
      let pendingReply = null;
      let calls = 0;
      globalThis.chrome = {
        runtime: {
          lastError: null,
          sendMessage: (_m, reply) => {
            calls += 1;
            if (calls === 1) { pendingReply = reply; return; }
            if (calls === 2) { reply(null); return; }
            reply({ ok: true, validation: { name: 'Ana Ejemplo Prueba', role: 'Enfermera(o)', physician: false } });
          },
        },
      };
      const staleCheck = globalThis.HhrFichaValidator.check(row, { location: place });
      place.pathname = '/dashboard/encounter-list/502';
      pendingReply({ ok: true, validation: { name: 'Ana Ejemplo Prueba', role: 'Enfermera(o)', physician: false } });
      await staleCheck;
      expect(row.hasAttribute('data-hhr-validator-role')).toBe(false);

      // Fallo transitorio (null) evita tormenta inmediata en mutaciones DOM y reintenta tras 5 s.
      await globalThis.HhrFichaValidator.check(row, { location: place });
      expect(row.hasAttribute('data-hhr-validator-role')).toBe(false);
      await globalThis.HhrFichaValidator.check(row, { location: place });
      expect(calls).toBe(2);
      vi.advanceTimersByTime(5_100);
      await globalThis.HhrFichaValidator.check(row, { location: place });
      expect(row.dataset.hhrValidatorRole).toBe('other');
      expect(calls).toBe(3);
    } finally { vi.useRealTimers(); }
  });
});
