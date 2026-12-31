/**
 * Bundled clinical checklist UI pieces: falls risk form view, Escalas HHR launcher popover,
 * and shared assessment footer/clipboard helper (consolidated in DEC-217).
 */
(() => {
  'use strict';

  /* --- 1. Falls risk form view (adult + pediatric HHR) --- */
  (() => {
    const make = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      if (className) node.className = className;
      return node;
    };

    // Consult the pediatric form without adding any interventions to the clinical record.
    function pediatricReference() {
      const details = make('details', '', 'hhr-falls-preview hhr-falls-prevention');
      const title = make('summary');
      const list = make('dl');
      details.append(title, list, make('small', 'Guía HHR. Solo se copian las medidas que escribas.'));
      function update(risk) {
        details.hidden = !risk;
        if (!risk || details.dataset.risk === risk) return;
        details.dataset.risk = risk;
        const range = { bajo: '0–3', medio: '4–7', alto: '≥ 8' }[risk];
        title.textContent = 'Medidas de prevención · Riesgo ' + risk + ' (' + range + ' pts)';
        const rows = [
          ['Barandas en alto', '24 h'],
          ['Métodos de contención', risk === 'alto' ? 'Sí' : 'No'],
          ['Altura de la cama', 'Baja'],
          ['Acompañante', risk === 'bajo' ? 'No' : 'Sí'],
          ['Vigilancia al levantar', 'Sí'],
          ['Timbre de llamado', 'Al alcance del paciente'],
        ];
        list.replaceChildren(...rows.flatMap(([key, value]) => [make('dt', key), make('dd', value)]));
      }
      return { details, update };
    }

    function render({ container, resultHost, template, answers, identity, onAnswerChange }) {
      const model = globalThis.HhrChecklistFalls;
      answers.fecha ??= globalThis.HhrClinicalAssessmentClock.hospitalDateTimeNow().date;
      const adult = template.id === 'hhr-caidas-adulto';
      const reference = adult ? null : pediatricReference();
      const dates = make('div', '', 'hhr-braden-meta');
      const sections = make('div', '', 'hhr-falls-sections');
      const summary = make('div', '', 'hhr-braden-summary');
      const result = make('div', '', 'hhr-braden-summary-head');
      const preview = make('details', '', 'hhr-falls-preview');
      const textPreview = make('pre', '', 'hhr-checklist-preview');
      summary.append(result);
      preview.append(make('summary', 'Vista previa de la evolución'), textPreview);
      const age = make('p', '', 'hhr-falls-age');

      function refresh() {
        const eligible = model.eligibility(template, identity, answers.fecha);
        if (adult) {
          if (eligible.adultAge) answers.edad = eligible.adultAge;
          else delete answers.edad;
          const option = template.groups[0].options.find(item => item.value === answers.edad);
          age.textContent = option ? `${option.description} (${option.points} pts)` : 'Edad pendiente de confirmar.';
        }
        const score = model.evaluate(template, answers);
        reference?.update(eligible.reason ? null : score.risk);
        preview.hidden = true;
        summary.className = 'hhr-braden-summary';
        if (eligible.reason || !score.risk) {
          result.replaceChildren(make('span', eligible.reason ||
            `${score.groups.length} de ${template.groups.length} secciones completas`, 'hhr-braden-pending'));
          return;
        }
        const riskStyle = score.risk === 'medio' ? 'moderado' : score.risk;
        summary.classList.add('is-' + riskStyle);
        result.replaceChildren(
          make('span', `Total: ${score.points} / ${score.maximum}`, 'hhr-braden-total'),
          make('span', 'Riesgo ' + score.riskLabel, 'hhr-braden-risk-pill is-' + riskStyle),
          make('span', 'Reevaluar: ' + score.cadence.label, 'hhr-braden-reassess')
        );
        textPreview.textContent = model.buildEvolutionText(template, answers);
        preview.hidden = !textPreview.textContent;
      }

      const changed = () => {
        onAnswerChange();
        refresh();
      };
      const dateLabel = make('label', 'Fecha de valoración');
      const date = Object.assign(make('input'), { name: 'fecha', type: 'date', required: true, value: answers.fecha });
      date.addEventListener('input', () => { answers.fecha = date.value; changed(); });
      dateLabel.append(date);
      dates.append(dateLabel);
      for (const section of template.groups) {
        const fieldset = make('fieldset', '', 'hhr-falls-group');
        fieldset.append(make('legend', section.label));
        if (adult && section.id === 'edad') {
          fieldset.classList.add('hhr-falls-adult-age');
          fieldset.append(age);
          sections.append(fieldset);
          continue;
        }
        const options = section.options.map(option => {
          const label = make('label', '', 'hhr-falls-option');
          const input = make('input');
          Object.assign(input, {
            type: section.multiple ? 'checkbox' : 'radio',
            name: section.id, value: option.value, required: !section.multiple,
            checked: section.multiple ? (answers[section.id] || []).includes(option.value) : answers[section.id] === option.value,
          });
          label.append(input, make('span', option.description), make('span', option.points + ' pts', 'hhr-falls-weight'));
          fieldset.append(label);
          return { input, option };
        });
        for (const { input, option } of options) {
          input.addEventListener('change', () => {
            if (section.multiple) {
              // A zero-point absence is exclusive; turning it off leaves an unanswered section.
              if (input.checked) {
                for (const other of options) {
                  if (other.input !== input && (!option.points || !other.option.points)) other.input.checked = false;
                }
              }
              const selected = options.filter(item => item.input.checked).map(item => item.option.value);
              if (selected.length) answers[section.id] = selected;
              else delete answers[section.id];
            } else if (input.checked) answers[section.id] = option.value;
            changed();
          });
        }
        sections.append(fieldset);
      }

      const label = make('label', 'Observaciones y medidas preventivas aplicadas');
      const observations = make('textarea');
      Object.assign(observations, { name: 'observaciones', rows: 2, maxLength: 2000, value: answers.observaciones || '' });
      observations.addEventListener('input', () => { answers.observaciones = observations.value; changed(); });
      label.append(observations);
      container.classList.add('fields');
      container.replaceChildren(dates, sections, label, preview);
      if (reference) label.before(reference.details);
      resultHost.replaceChildren(summary);
      refresh();
    }

    globalThis.HhrChecklistFallsView = Object.freeze({ render });
  })();

  /* --- 2. Escalas HHR disclosure launcher shared by card and native editor --- */
  (() => {
    function create({ button, open, templates }) {
      const root = document.createElement('span');
      root.className = 'hhr-checklist-launcher';
      root.dataset.hhrChecklist = chrome.runtime.id;
      const menu = document.createElement('span');
      menu.id = 'hhr-checklist-action-menu';
      menu.className = 'hhr-checklist-action-menu';
      menu.popover = 'auto';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', 'Escalas HHR');
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'hhr-checklist-trigger';
      trigger.textContent = trigger.title = 'Escalas HHR';
      trigger.setAttribute('aria-label', trigger.title);
      trigger.setAttribute('aria-haspopup', 'menu');
      trigger.setAttribute('aria-controls', menu.id);
      trigger.setAttribute('aria-expanded', 'false');
      trigger.popoverTargetElement = menu;

      for (const template of templates) {
        const item = button('', () => {
          menu.hidePopover();
          trigger.focus({ preventScroll: true });
          void open(template.id);
        });
        const caption = document.createElement('span');
        const [title, suffix = ''] = template.menuTitle.split(/(?= \()/);
        caption.append(Object.assign(document.createElement('strong'), { textContent: title }), suffix);
        item.append(caption);
        item.setAttribute('role', 'menuitem');
        item.tabIndex = -1;
        if (template.scaleGroup === 'braden') item.className = 'is-braden';
        menu.append(item);
      }
      const first = menu.firstElementChild;
      if (first) first.autofocus = true;
      const status = document.createElement('span');
      status.className = 'hhr-checklist-action-status';
      status.hidden = true;
      menu.append(status);

      menu.addEventListener('beforetoggle', event => {
        const opening = event.newState === 'open';
        trigger.setAttribute('aria-expanded', String(opening));
      });
      trigger.addEventListener('keydown', event => {
        if (event.key !== 'ArrowDown') return;
        event.preventDefault();
        if (!menu.matches(':popover-open')) trigger.click();
        first?.focus({ preventScroll: true });
      });
      menu.addEventListener('keydown', event => {
        const items = Array.from(menu.querySelectorAll('[role=menuitem]:not([hidden])'));
        const index = items.indexOf(document.activeElement);
        if (event.key === 'Escape') {
          event.preventDefault();
          menu.hidePopover();
          trigger.focus({ preventScroll: true });
        } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          const target = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
            (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[target].focus({ preventScroll: true });
        }
        event.stopPropagation();
      });
      menu.addEventListener('focusout', event => {
        if (event.relatedTarget && !root.contains(event.relatedTarget) && menu.matches(':popover-open')) menu.hidePopover();
      });
      // The native title bar also handles mouse gestures to move and resize the editor.
      for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
        root.addEventListener(type, event => event.stopPropagation());
      }
      root.append(trigger, menu);
      return {
        root, trigger,
        update(inserted) {
          const message = inserted ? 'Escala insertada · guardar en Eloísa' : '';
          if (status.textContent !== message) {
            status.textContent = message;
            status.hidden = !message;
          }
        },
      };
    }

    globalThis.HhrChecklistActions = Object.freeze({ create });
  })();

  /* --- 3. Shared footer and clipboard for the bundled scales --- */
  (() => {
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
      if (title) body.append(Object.assign(document.createElement('h3'), { textContent: title }));
      const fields = document.createElement('div');
      body.append(fields);

      const footer = document.createElement('footer');
      footer.className = 'hhr-assessment-footer';
      const resultHost = document.createElement('div');
      resultHost.setAttribute('aria-live', 'polite');
      const actions = document.createElement('div');
      actions.className = 'hhr-checklist-actions';
      const insert = Object.assign(document.createElement('button'), { type: 'submit', textContent: 'Insertar en evolución' });
      const copy = Object.assign(
        document.createElement('button'),
        { type: 'button', textContent: 'Copiar texto', className: 'hhr-checklist-copy' }
      );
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
})();
