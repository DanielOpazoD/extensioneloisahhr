/**
 * What the professional signed in to Ficha Médico may do (its claims), and the kind of handoff the session allows
 * (moved out of background.js, 29-11-2026). The worker gives it its timed fetch.
 */
(root => {
  'use strict';
  function create({ fetchWithTimeout }) {
    const fetchFichaClaims = async info => {
      if (!info || !info.practitionerId || !info.facId) return { claims: [] };
      try {
        const url = new URL('/api/login/claim/getAllInApp', info.apiOrigin);
        url.searchParams.set('hcpId', info.practitionerId);
        url.searchParams.set('facilityId', info.facId);
        const response = await fetchWithTimeout(url.toString(), {
          headers: { Authorization: info.token, Accept: 'application/json' },
          credentials: 'omit',
          cache: 'no-store',
        });
        if (!response.ok) return {
          error: 'Eloísa respondió HTTP ' + response.status + ' al consultar permisos.',
          errorCode: root.HhrClinicalReadErrors.classify({kind:'http', status:response.status}),
        };
        const rows = await response.json();
        if (!Array.isArray(rows)) return {error:'Respuesta de permisos inválida.', errorCode:'invalid_response'};
        return {
          claims: rows
            .map(row => ({
              claim: String(row && (row.claim || row.name) || '').trim(),
              moduleId: Number(row && row.moduleId),
            }))
            .filter(row => row.claim && Number.isFinite(row.moduleId)),
        };
      } catch (error) {
        return {
          error: 'No se pudieron verificar los permisos: ' + String((error && error.message) || error),
          errorCode: error instanceof SyntaxError ? 'invalid_response' : 'source_unavailable',
        };
      }
    };

    const hasFichaClaim = (claimResult, claimName, moduleId = 6) =>
      Boolean(claimResult && Array.isArray(claimResult.claims) && claimResult.claims.some(item =>
        item && item.claim === claimName && Number(item.moduleId) === Number(moduleId)
      ));

    const resolveSessionHandoffKind = info => self.HhrPrescriptionPrint.resolveHandoffKind(
      info && info.role,
      info && info.practitionerRoleId
    );
    return { fetchFichaClaims, hasFichaClaim, resolveSessionHandoffKind };
  }
  root.HhrFichaMedicoClaims = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);
