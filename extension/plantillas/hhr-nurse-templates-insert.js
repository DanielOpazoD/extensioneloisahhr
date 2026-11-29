/**
 * «Insertar dato ▾» of «Mis plantillas» (owner, 29-11-2026): the fields in plain words, in five folded groups. What
 * needs a choice (a sign at a fixed time, one drug) asks for it in a small form instead of a syntax to learn.
 */
(() => {
  'use strict';
  const tokens = globalThis.HhrNurseTemplatesTokens;
  const SIGNS = ['PA', 'FC', 'FR', 'SatO2', 'T', 'HGT', 'Glasgow', 'EVA', 'O2'];
  const GROUPS = [
    ['Fecha y hora', [['fecha', 'Fecha de hoy'], ['hora', 'Hora actual']]],
    ['Signos vitales', [['signos', 'Todos los signos'], ...SIGNS.map(code => [code]), ['hora-signos', 'Hora de la toma']], 'time'],
    ['Medicamentos', [['ATB', 'Antibióticos con su día'], ['dias-atb', 'Día del antibiótico'], ['farmacos', 'Todos los fármacos']], 'drug'],
    ['Diagnóstico', [['diagnostico', 'Diagnóstico principal'], ['diagnostico-cie10', 'Diagnóstico y CIE-10'], ['cie10', 'Solo CIE-10'],
      ['diagnosticos', 'Todos los diagnósticos']]],
  ];
  const slug = text => globalThis.HhrNurseTemplatesModel.plain(text).split(' ')[0].replace(/[^a-z0-9]/g, '');

  function create({ container, documentRef = document, own = () => [], drugs = async () => [], onPick, onCreateField }) {
    const menu = documentRef.createElement('div');
    menu.className = 'insert-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    container.append(menu);
    const item = (text, action, extra = '') => {
      const button = documentRef.createElement('button');
      button.type = 'button';
      button.className = 'insert-item ' + extra;
      button.setAttribute('role', 'menuitem');
      button.textContent = text;
      button.addEventListener('click', action);
      return button;
    };
    const pick = code => { close(); onPick(code); };

    function group(title, entries, extra) {
      const details = documentRef.createElement('details'), summary = documentRef.createElement('summary');
      summary.textContent = title;
      details.append(summary, ...entries.map(([code, text]) => item(text || tokens.label(code), () => pick(code))));
      // One group open at a time: the menu stays short.
      details.addEventListener('toggle', () => {
        if (details.open) menu.querySelectorAll('details[open]').forEach(other => { if (other !== details) other.open = false; });
      });
      if (extra === 'time') details.append(timeForm());
      if (extra === 'drug') details.append(drugForm());
      return details;
    }
    function timeForm() {
      const form = documentRef.createElement('div');
      form.className = 'insert-form';
      form.innerHTML = '<span>De una hora fija:</span><select aria-label="Signo"></select>' +
        '<input type="time" value="08:00" aria-label="Hora"><button type="button">Insertar</button>';
      const select = form.querySelector('select');
      for (const code of ['signos', ...SIGNS]) select.append(new Option(code === 'signos' ? 'Todos' : tokens.label(code), code));
      form.querySelector('button').addEventListener('click', () => pick(select.value + '@' + form.querySelector('input').value));
      return form;
    }
    function drugForm() {
      const form = documentRef.createElement('div');
      form.className = 'insert-form drugs';
      form.innerHTML = '<span>Un fármaco:</span><input placeholder="Nombre, p. ej. ceftriaxona" aria-label="Nombre del fármaco">' +
        '<button type="button" data-kind="farmaco">Con su día</button><button type="button" data-kind="dias">Solo el día</button><div class="choices"></div>';
      const input = form.querySelector('input');
      form.querySelectorAll('button[data-kind]').forEach(button => button.addEventListener('click', () => {
        if (slug(input.value)) pick(button.dataset.kind + ':' + slug(input.value));
      }));
      // The open patient's drugs, to choose rather than write.
      form.addEventListener('focusin', async () => {
        if (form.dataset.loaded) return;
        form.dataset.loaded = '1';
        const names = await drugs().catch(() => []);
        form.querySelector('.choices').replaceChildren(...names.map(name => item(name, () => { input.value = name; }, 'choice')));
      }, { once: true });
      return form;
    }

    function render() {
      const mine = own();
      const ownGroup = group('Mis campos', mine.map(name => [name, name]));
      ownGroup.append(item('+ Crear campo…', () => { close(); onCreateField(); }, 'create'));
      menu.replaceChildren(...GROUPS.map(([title, entries, extra]) => group(title, entries, extra)), ownGroup);
    }
    function open(anchor) {
      render();
      menu.hidden = false;
      const box = anchor.getBoundingClientRect(), width = Math.min(320, innerWidth - 16);
      menu.style.left = Math.max(8, Math.min(box.left, innerWidth - width - 8)) + 'px';
      menu.style.top = Math.min(box.bottom + 4, innerHeight - 40) + 'px';
      menu.querySelector('summary')?.focus();
    }
    function close() { menu.hidden = true; }
    menu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });
    return { open, close, toggle: anchor => (menu.hidden ? open(anchor) : close()), get hidden() { return menu.hidden; } };
  }

  globalThis.HhrNurseTemplatesInsert = Object.freeze({ create });
})();
