// The score, fields, receipts, and version-drift views for the clinical checklist dialog.
(() => {
  'use strict';

  const make = (tag, text) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    return el;
  };

  const button = (text, click, className = '') => {
    const el = make('button', text);
    el.type = 'button';
    if (className) el.className = className;
    el.addEventListener('click', click);
    return el;
  };

  async function copyEvolutionText(text) {
    if (!text) return false;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  }

  function createFieldInput(state, field, onChange) {
    const input = field.type === 'choice' ? make('select') : field.type === 'text' ? make('textarea') : make('input');
    if (field.type === 'choice') {
      input.add(new Option('Seleccionar…', ''));
      for (const option of field.options) input.add(new Option(option.label, option.label));
    } else if (field.type === 'text') {
      input.rows = 2;
      input.maxLength = 2000;
    } else {
      input.type = field.type === 'positive-integer' ? 'number' : field.type;
      if (input.type === 'number') {
        input.min = '1';
        input.max = '999999';
        input.step = '1';
      }
    }
    input.name = field.id;
    input.value = state.answers[field.id] || '';
    input.addEventListener('input', () => {
      state.answers[field.id] = input.value;
      onChange();
    });
    return input;
  }

  function fieldsFor(state, template, container) {
    container.replaceChildren();
    const validate = () => {
      for (const field of template.fields) {
        const input = container.querySelector('[name="' + CSS.escape(field.id) + '"]');
        if (input) {
          input.required = Boolean(
            field.required || (field.requiredWhen && state.answers[field.requiredWhen.field] === field.requiredWhen.equals)
          );
        }
      }
    };
    for (const field of template.fields) {
      const label = make('label', field.label);
      label.append(createFieldInput(state, field, validate));
      container.append(label);
    }
    validate();
  }

  async function showReceipt({ dialog, state, options = {}, isCurrent, status, transcribe }) {
    if (!dialog || !isCurrent(state)) return;
    dialog.classList.remove('is-matrix');
    const content = dialog.querySelector('form');
    content.replaceChildren();
    const code = make('p', state.record.code);
    code.className = 'hhr-checklist-code';
    const preview = make('pre', state.record.evolution);
    preview.className = 'hhr-checklist-preview';
    const actions = make('div');
    actions.className = 'hhr-checklist-actions';
    const insert = button(
      'Insertar en evolución',
      async () => {
        insert.disabled = true;
        try {
          if (!(await transcribe(state))) {
            status('Abre el editor de una evolución en Eloísa y pulsa «Insertar en evolución», o usa «Copiar texto».');
          }
        } catch (error) {
          status(error.message);
        } finally {
          insert.disabled = false;
        }
      },
      'is-primary'
    );
    const copy = button('Copiar texto', async () => {
      try {
        if (await copyEvolutionText(state.record.evolution)) {
          status('Texto copiado. Pégalo en la evolución de Eloísa y guarda allí.');
        } else {
          status('Selecciona el texto de arriba para copiarlo en la evolución.');
        }
      } catch {
        status('Selecciona el texto de arriba para copiarlo en la evolución.');
      }
    });
    actions.append(insert, copy);
    content.append(code, preview, actions);

    if (options.copyOnly) {
      try {
        const copied = await copyEvolutionText(state.record.evolution);
        status(
          copied
            ? 'Guardada en HHR y texto copiado.'
            : 'Guardada en HHR. Selecciona el texto de arriba para copiarlo o pulsa «Insertar en evolución».'
        );
      } catch {
        status('Guardada en HHR. Selecciona el texto de arriba para copiarlo o pulsa «Insertar en evolución».');
      }
      return;
    }

    status('Guardada en HHR. Insertando en la evolución de este episodio…');
    insert.disabled = true;
    try {
      if (!(await transcribe(state)) && dialog?.isConnected) {
        status('Guardada en HHR. Abre la evolución en Eloísa y pulsa «Insertar en evolución», o usa «Copiar texto».');
      }
    } catch (error) {
      status(error.message);
    } finally {
      insert.disabled = false;
    }
  }

  function showVersionChanged({ state, previous, form, status, onRestart }) {
    status('Cambió la plantilla en HHR. Revisa tu borrador antes de empezar con la versión nueva.');
    const oldTemplate = previous.templates.find(t => t.id === state.templateId);
    const summary = (oldTemplate?.fields || [])
      .filter(field => state.answers[field.id])
      .map(field => field.label + ': ' + state.answers[field.id])
      .join('\n');
    const draft = make('p', summary);
    draft.style.whiteSpace = 'pre-wrap';
    form.replaceChildren(draft, button('Empezar con la nueva versión', onRestart));
  }

  function mount(form, title, submit) {
    const group = document.createElement('fieldset');
    group.className = 'hhr-assessment-fields';
    const body = document.createElement('div');
    body.className = 'hhr-assessment-body';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const fields = document.createElement('div');
    body.append(heading, fields);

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
    fieldsFor,
    showReceipt,
    showVersionChanged,
  });
})();
