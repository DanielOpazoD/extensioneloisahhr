/**
 * «Campos de este paciente», in «Mis plantillas» (owner, 28-11-2026): what each field writes for the patient open in
 * this tab, from Eloísa, and the value the nurse may give it instead. That value holds only for this nurse and this
 * patient (episode), is kept on this computer and never synced (plantillas/nurse-templates-runtime.js).
 */
(() => {
  'use strict';
  const clinical = globalThis.HhrNurseTemplatesClinical, fields = globalThis.HhrNurseTemplatesFields;
  const LABELS = { diagnostico: 'Diagnóstico principal', cie10: 'CIE-10 del principal', 'diagnostico-cie10': 'Diagnóstico con CIE-10',
    diagnosticos: 'Todos los diagnósticos', ATB: 'Antimicrobianos', farmacos: 'Fármacos activos', signos: 'Signos (última toma)' };

  async function render(pane, { ask, encId, documentRef = document }) {
    pane.innerHTML = `<h3>Campos de este paciente</h3>
      <p class="hint">Un valor propio vale solo para ti y para este paciente, y se guarda en este equipo. Vacío, el campo vuelve a lo
        que muestra la ficha.</p><p class="hint loading">Leyendo la ficha de este paciente…</p><div class="rows"></div>`;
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
      label.innerHTML = '<strong></strong><code></code>';
      label.querySelector('strong').textContent = LABELS[name] || (name.startsWith('dias:') ? 'Días de ' + name.slice(5) : name);
      label.querySelector('code').textContent = '{' + name + '}';
      const value = fromFicha(name);
      original.className = 'original';
      original.textContent = value ?? 'La ficha no lo muestra';
      const input = documentRef.createElement('input');
      input.placeholder = 'Valor propio para este paciente';
      input.value = data.overrides?.[clinical.key(name)] || '';
      input.setAttribute('aria-label', 'Valor propio de {' + name + '} para este paciente');
      const save = documentRef.createElement('button');
      save.type = 'button';
      save.className = 'secondary';
      save.textContent = 'Guardar';
      const state = documentRef.createElement('span');
      state.className = 'saved';
      save.addEventListener('click', async () => {
        try {
          const next = await ask('override', { encId, field: name, value: input.value });
          data.overrides = next.overrides;
          state.textContent = input.value.trim() ? 'Usa tu valor' : 'Usa la ficha';
        } catch (error) { state.textContent = error.message; }
      });
      if (input.value) state.textContent = 'Usa tu valor';
      const controls = documentRef.createElement('div');
      controls.className = 'controls';
      controls.append(input, save, state);
      row.append(label, original, controls);
      rows.append(row);
    }
  }

  globalThis.HhrNurseTemplatesPatient = Object.freeze({ render });
})();
