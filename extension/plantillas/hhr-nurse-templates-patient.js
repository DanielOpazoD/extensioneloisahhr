/**
 * «Campos de este paciente», in «Mis plantillas» (owner, 28-11-2026): what each field writes for the patient open in
 * this tab, from Eloísa, and the value the nurse may give it instead. That value holds only for this nurse and this
 * patient (episode), is kept on this computer and never synced (plantillas/nurse-templates-runtime.js).
 */
(() => {
  'use strict';
  const clinical = globalThis.HhrNurseTemplatesClinical, fields = globalThis.HhrNurseTemplatesFields;
  const LABELS = { diagnostico: 'Diagnóstico principal', cie10: 'CIE-10 del principal', 'diagnostico-cie10': 'Diagnóstico con CIE-10',
    diagnosticos: 'Todos los diagnósticos', ATB: 'Antibióticos', farmacos: 'Fármacos activos', signos: 'Signos (última toma)' };

  async function render(pane, { ask, encId, documentRef = document }) {
    pane.innerHTML = `<p class="hint">Lo que escribe cada dato para este paciente. Si lo cambias, vale solo para ti y para este
        paciente, y se guarda en este equipo; «Quitar» lo devuelve a la ficha.</p>
      <p class="hint loading">Leyendo la ficha de este paciente…</p><div class="rows"></div>`;
    let data;
    try { data = await ask('fields', { encId }); } catch (error) { pane.querySelector('.loading').textContent = error.message; return; }
    pane.querySelector('.loading').remove();
    const fromFicha = clinical.resolver({ data, page: fields.read(documentRef), overrides: {} });
    const names = [...clinical.patientFields(data), 'signos'];
    const rows = pane.querySelector('.rows');
    for (const name of names) {
      const row = documentRef.createElement('div');
      row.className = 'patient-field';
      const label = documentRef.createElement('div'), original = documentRef.createElement('div');
      label.innerHTML = '<strong></strong>';
      label.querySelector('strong').textContent = LABELS[name] || (name.startsWith('dias:') ? 'Días de ' + name.slice(5) : name);
      label.title = '{' + name + '}';
      const value = fromFicha(name);
      original.className = 'original';
      // What the ficha says, or her value marked «tuyo»; the field to change it only when she asks for it.
      const own = () => data.overrides?.[clinical.key(name)] || '';
      const input = documentRef.createElement('input');
      input.placeholder = 'Tu valor para este paciente';
      input.setAttribute('aria-label', 'Tu valor de «' + label.textContent + '» para este paciente');
      const action = (words, click) => Object.assign(documentRef.createElement('button'), { type: 'button', className: 'link', textContent: words,
        onclick: click });
      const controls = documentRef.createElement('div');
      controls.className = 'controls';
      const store = async text => {
        try {
          data.overrides = (await ask('override', { encId, field: name, value: text })).overrides;
          show();
        } catch (error) { controls.textContent = error.message; }
      };
      function show() {
        const mine = own();
        original.replaceChildren(documentRef.createTextNode(mine || (value ?? 'La ficha no lo muestra')));
        if (mine) original.append(Object.assign(documentRef.createElement('span'), { className: 'mine', textContent: 'tuyo' }));
        original.title = mine ? 'En la ficha: ' + (value ?? '—') : '';
        controls.replaceChildren(action(mine ? 'Editar' : 'Cambiar', edit), ...(mine ? [action('Quitar', () => store(''))] : []));
      }
      function edit() {
        input.value = own() || value || '';
        controls.replaceChildren(input, action('Guardar', () => store(input.value)), action('Cancelar', show));
        input.focus();
        input.select();
      }
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') store(input.value);
        if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); show(); }
      });
      show();
      row.append(label, original, controls);
      rows.append(row);
    }
  }

  globalThis.HhrNurseTemplatesPatient = Object.freeze({ render });
})();
