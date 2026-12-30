/**
 * The sign-in of the nursing templates, in the extension's own page, opened by «Mis plantillas» or embedded in Plan libre.
 * RUT and password go from here to the service worker only (plantillas/nurse-templates-runtime.js); the ficha is
 * told no more than «signed-in» or «cancel».
 */
(() => {
  'use strict';
  const TYPE = globalThis.HhrRayenMessageContract?.types?.NURSE_TEMPLATES || 'RAYEN_NURSE_TEMPLATES';
  const form = document.getElementById('login-form'), status = document.getElementById('status');
  const tell = what => {
    if (parent === window) window.close();
    else parent.postMessage({ hhrTemplates:what }, 'https://fichamedico.rayensalud.cl');
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    const rut = form.elements.rut.value.trim(), password = form.elements.password.value;
    if (!rut || !password) return;
    form.querySelectorAll('input, button').forEach(control => { control.disabled = true; });
    delete status.dataset.tone;
    status.textContent = 'Ingresando…';
    chrome.runtime.sendMessage({ type: TYPE, action: 'signIn', rut, password }, response => {
      form.elements.password.value = '';
      form.querySelectorAll('input, button').forEach(control => { control.disabled = false; });
      const failure = chrome.runtime.lastError?.message || (response?.ok === false ? response.error : '');
      if (failure || !response) {
        status.dataset.tone = 'error';
        status.textContent = failure || 'No se pudo ingresar. Inténtalo de nuevo.';
        form.elements.password.focus();
        return;
      }
      delete status.dataset.tone;
      status.textContent = 'Cuenta vinculada. Comprobando sincronización…';
      tell('signed-in');
    });
  });
  document.getElementById('cancel').addEventListener('click', () => tell('cancel'));
  form.elements.rut.focus();
})();
