/**
 * Fármacos opens with Eloísa's «Medico Validador:», which is her last validation of the treatment whoever made it
 * (owner, 29-11-2026: it named a nurse). The service worker tells the role of that validation
 * (fichamedico/treatment-validator-runtime.js). When it was not a physician, the line reads «Última validación:»
 * and says the role after the name; a physician's validation keeps «Médico validador:». Without an answer, or when
 * the answer names someone else, the line stays as it is.
 *
 * Attributes only, read by ficha/hhr-ficha-reading-labels.css.
 */
(() => {
  'use strict';
  const TYPE = globalThis.HhrRayenMessageContract?.types?.TREATMENT_VALIDATION || 'RAYEN_TREATMENT_VALIDATION';
  const FRESH_MS = 60_000, FAIL_MS = 5_000;
  const plain = text => globalThis.HhrSharedUtils.foldLower(text).replace(/[^a-z ]/g, ' ')
    .split(/\s+/).filter(Boolean);
  let cache = null;

  const ask = encId => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, encId }, response => resolve(chrome.runtime.lastError || !response?.ok ? null : response));
    } catch (_error) { resolve(null); }
  });

  // «Constanza Salinas - (28-11-2026)» against «Constanza Andrea Salinas Pérez»: every word Eloísa shows is in the name.
  function samePerson(shown, name) {
    const words = plain(String(shown).split(' - ')[0]), full = new Set(plain(name));
    return words.length > 0 && words.every(word => full.has(word));
  }

  function apply(row, result) {
    const value = row.children[1];
    if (!row.isConnected || !value) return;
    const validation = result?.validation;
    if (!validation || validation.physician || !samePerson(value.textContent, validation.name)) {
      row.removeAttribute('data-hhr-validator-role');
      value.removeAttribute('data-hhr-validator-role');
      return;
    }
    if (row.getAttribute('data-hhr-validator-role') !== 'other') row.setAttribute('data-hhr-validator-role', 'other');
    const role = validation.role || 'otro profesional';
    if (value.getAttribute('data-hhr-validator-role') !== role) value.setAttribute('data-hhr-validator-role', role);
  }

  function check(row, { location: place = location } = {}) {
    const encId = globalThis.HhrEloisaMap.episodeOf(place);
    if (!encId || !row) return Promise.resolve();
    if (!cache || cache.encId !== encId || Date.now() - cache.at > cache.ttl) {
      cache = { encId, at: Date.now(), ttl: FRESH_MS, promise: ask(encId) };
    }
    const request = cache;
    return request.promise.then(result => {
      if (!result && cache === request) request.ttl = FAIL_MS;
      if (cache !== request || globalThis.HhrEloisaMap.episodeOf(place) !== encId) return;
      apply(row, result);
    });
  }

  globalThis.HhrFichaValidator = Object.freeze({ check, samePerson, reset: () => { cache = null; } });
})();
