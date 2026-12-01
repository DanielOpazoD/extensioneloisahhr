'use strict';
(() => {
  const button = document.getElementById('copy-diagnostic');
  const feedback = document.getElementById('diagnostic-feedback');
  if (!button || !feedback) return;

  const show = (message, isError = false) => {
    feedback.textContent = message;
    feedback.dataset.state = isError ? 'error' : 'ok';
    feedback.hidden = false;
  };

  const requestDiagnostic = () => {
    const runtime = typeof chrome !== 'undefined' ? chrome.runtime : null;
    if (!runtime?.sendMessage) {
      return Promise.reject(new Error('worker_unavailable'));
    }
    let timer;
    return Promise.race([
      Promise.resolve().then(() =>
        runtime.sendMessage({ type: 'RAYEN_EXTENSION_DIAGNOSTIC_REQUEST' })
      ),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('diagnostic_timeout')), 5_000);
      }),
    ]).finally(() => clearTimeout(timer));
  };

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const response = await requestDiagnostic();
      if (!response?.ok || typeof response.text !== 'string' || !response.text.trim()) {
        show('No se pudo obtener el diagnóstico del worker.', true);
        return;
      }
      if (!navigator.clipboard?.writeText) {
        show('El portapapeles no está disponible en esta ventana.', true);
        return;
      }
      await navigator.clipboard.writeText(response.text);
      show('Diagnóstico técnico copiado (sin datos de pacientes).');
    } catch {
      show('No se pudo copiar el diagnóstico técnico.', true);
    } finally {
      button.disabled = false;
    }
  });
})();
