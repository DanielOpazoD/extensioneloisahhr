// Shared footer and clipboard for the bundled scales.
(() => {
  'use strict';

  async function copyEvolutionText(text) {
    if (!text) return false;
    try {
      await globalThis.HhrSharedUtils.copyText(text);
      return true;
    } catch {
      return false;
    }
  }

  function mount(form, title, submit) {
    const group = document.createElement('fieldset');
    group.className = 'hhr-assessment-fields';
    const body = document.createElement('div');
    body.className = 'hhr-assessment-body';
    if (title) body.append(Object.assign(document.createElement('h3'), { textContent:title }));
    const fields = document.createElement('div');
    body.append(fields);

    const footer = document.createElement('footer');
    footer.className = 'hhr-assessment-footer';
    const resultHost = document.createElement('div');
    resultHost.setAttribute('aria-live', 'polite');
    const actions = document.createElement('div');
    actions.className = 'hhr-checklist-actions';
    const insert = Object.assign(document.createElement('button'), { type: 'submit', textContent: 'Insertar en evolución' });
    const copy = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copiar texto', className: 'hhr-checklist-copy' });
    const run = (event, copyOnly) => {
      if (event.isTrusted && navigator.userActivation.isActive) void submit(group, copyOnly);
    };
    copy.addEventListener('click', event => run(event, true));
    form.onsubmit = event => { event.preventDefault(); run(event, false); };
    actions.append(insert, copy);
    footer.append(resultHost, actions);
    group.append(body, footer);
    form.replaceChildren(group);
    return { fields, resultHost, copy: () => submit(group, true) };
  }

  globalThis.HhrChecklistAssessmentView = Object.freeze({
    mount,
    copyEvolutionText,
  });
})();
