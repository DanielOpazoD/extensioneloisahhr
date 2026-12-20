/** Extension-origin credentials dialog for Gestion Quirurgica. Posts only state and height. */
(() => {
  'use strict';
  const type = globalThis.HhrRayenMessageContract.types.PABELLON_AUTH_REQUEST;
  const flowId = new URL(location.href).searchParams.get('flow');
  const login = document.getElementById('login-form');
  const profile = document.getElementById('profile-form');
  const status = document.getElementById('status');
  let parentOrigin = '';
  let completed = false;
  let busy = false;

  const notify = (state, extra = {}) => {
    if (!parentOrigin || parent === window) return;
    parent.postMessage({ type: 'HHR_PABELLON_LOGIN_STATE', flowId, state, ...extra }, parentOrigin);
  };

  const send = async (operation, values = {}) => {
    try { return await chrome.runtime.sendMessage({ type, flowId, operation, ...values }); }
    catch { return { ok: false, error: 'No se pudo conectar con la extensión. Actualízala y reintenta.' }; }
  };

  const present = result => {
    if (!result?.ok) {
      status.textContent = result?.error || 'Gestión Quirúrgica no confirmó el acceso.';
      notify('resize', { height: document.documentElement.scrollHeight });
      return;
    }
    parentOrigin = result.parentOrigin || parentOrigin;
    login.hidden = result.state !== 'credentials';
    profile.hidden = result.state !== 'profiles';
    status.textContent = '';
    if (result.state === 'credentials') {
      const userField = login.elements.username;
      const passField = login.elements.password;
      if (result.username && userField && !userField.value) userField.value = result.username;
      if (userField?.value && passField) passField.focus();
      else userField?.focus();
    }
    if (result.state === 'profiles') {
      const select = profile.elements.choiceId;
      select.replaceChildren();
      for (const choice of result.choices || []) {
        const option = document.createElement('option');
        option.value = choice.id;
        option.textContent = choice.label;
        select.append(option);
      }
      select.focus();
    }
    if (result.state === 'authenticated') {
      completed = true;
      status.textContent = 'Pabellón conectado. Cargando protocolos…';
      notify('authenticated');
    }
    notify('resize', { height: document.documentElement.scrollHeight });
  };

  const submit = async (form, operation, event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const values = Object.fromEntries(new FormData(form));
    const pending = send(operation, values);
    if (form.elements.password) form.elements.password.value = '';
    values.password = '';
    for (const btn of form.querySelectorAll('button')) btn.disabled = true;
    status.textContent = 'Verificando en Gestión Quirúrgica…';
    const response = await pending;
    busy = false;
    for (const btn of form.querySelectorAll('button')) btn.disabled = false;
    present(response);
  };

  login.addEventListener('submit', event => void submit(login, 'login', event));
  profile.addEventListener('submit', event => void submit(profile, 'choose', event));
  document.getElementById('cancel').addEventListener('click', () => {
    completed = true;
    void send('cancel');
    notify('cancelled');
  });
  window.addEventListener('pagehide', () => { if (!completed) void send('cancel'); });
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => notify('resize', { height: document.documentElement.scrollHeight })).observe(document.body);
  }
  void send('status').then(present);
})();
