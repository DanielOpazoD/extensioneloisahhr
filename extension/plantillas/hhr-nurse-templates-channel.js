/** The ficha's one way to the nursing templates of the service worker (plantillas/nurse-templates-runtime.js). */
(() => {
  'use strict';
  const TYPE = globalThis.HhrRayenMessageContract?.types?.NURSE_TEMPLATES || 'RAYEN_NURSE_TEMPLATES';
  const ask = (action, extra = {}) => new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, action, ...extra }, response => {
        const failure = chrome.runtime.lastError?.message || (response?.ok === false || !response ? response?.error || 'sin respuesta' : '');
        if (failure) reject(new Error(typeof failure === 'string' && failure !== 'sin respuesta' ? failure : 'No se pudieron leer tus plantillas.'));
        else resolve(response);
      });
    } catch (_error) { reject(new Error('La extensión se actualizó: recarga la página para usar tus plantillas.')); }
  });
  globalThis.HhrNurseTemplatesChannel = Object.freeze({ ask, TYPE });
})();
