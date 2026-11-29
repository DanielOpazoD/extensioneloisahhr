/**
 * Who validated the treatment, with the role (owner, 29-11-2026: Fármacos said «Médico validador» and named a nurse).
 * Eloísa's «Medico Validador:» shows its last validation, whoever made it; /api/encounter/validateTreatment/{encId}
 * returns that same validation with its role (read in the HAR of 28-11-2026: healthCarePractitionerName, roleName,
 * creationDatetime). The ficha asks here, for the tab that has that episode open, and says «Última validación» with
 * the role when it was not a physician. Only name, role and date leave the service worker.
 */
(root => {
  'use strict';
  const EPISODE = /\/dashboard\/encounter-list(?:-nurse)?\/(\d{1,16})(?:[/?#]|$)/;
  const physician = role => /\bm[eé]dic/i.test(String(role || ''));

  function create({ client, authorize }) {
    async function handle(message, sender) {
      const encId = String(message?.encId || '');
      if (!/^\d{1,16}$/.test(encId) || EPISODE.exec(sender?.tab?.url || '')?.[1] !== encId || !(await authorize(sender, encId))) {
        return { ok: false, error: 'Esta pestaña no tiene abierta la ficha de ese paciente.' };
      }
      const session = await client.resolveSession({ sender });
      if (session?.error) return { ok: false, error: 'Sin sesión de Eloísa.' };
      const result = await client.fetchTreatmentValidation(encId, session.info);
      if (result?.error) return { ok: false, error: 'No se pudo leer la validación.' };
      const validation = result?.validation;
      if (!validation || validation.deleted) return { ok: true, validation: null };
      const role = String(validation.roleName || '').trim();
      return { ok: true, validation: { name: String(validation.healthCarePractitionerName || '').trim(), role,
        at: String(validation.creationDatetime || ''), physician: physician(role) } };
    }
    return { handle };
  }

  root.HhrTreatmentValidator = Object.freeze({ create, physician });
})(typeof self !== 'undefined' ? self : globalThis);
