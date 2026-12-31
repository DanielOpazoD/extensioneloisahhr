/**
 * Nursing templates runtime context: page vital fields, worker channel, visual pill tokens,
 * and per-patient field overrides (consolidated in DEC-217).
 */
(() => {
  'use strict';

  /* --- 1. Page fields (date/time on Rapa Nui + visible vital signs card) --- */
  (() => {
    const plain = text => globalThis.HhrSharedUtils.stripAccents(text).toLowerCase()
      .replace(/[º°]/g, '').replace(/₂/g, '2').replace(/[.:]/g, '').replace(/\s+/g, ' ').trim();
    // Eloísa's names (both fichas, and the abbreviations the extension shows) → the template's field.
    const NAMES = new Map(Object.entries({
      'presion': 'PA', 'presion arterial': 'PA', 'pa': 'PA',
      'fre cardiaca': 'FC', 'frec cardiaca': 'FC', 'frecuencia cardiaca': 'FC', 'fc': 'FC',
      'fre respiratoria': 'FR', 'frec respiratoria': 'FR', 'frecuencia respiratoria': 'FR', 'fr': 'FR',
      'saturacion': 'SatO2', 'saturacion o2': 'SatO2', 'sato2': 'SatO2', 'spo2': 'SatO2', 'saturacion de oxigeno': 'SatO2',
      't axilar': 'T', 't ax': 'T', 't': 'T', 'temperatura': 'T', 'temperatura axilar': 'T',
      'hemoglucotest': 'HGT', 'hgt': 'HGT', 'glasgow': 'Glasgow', 'eva': 'EVA',
      'sup oxigeno': 'O2', 'suplemento de oxigeno': 'O2',
    }));
    const ORDER = ['PA', 'FC', 'FR', 'SatO2', 'T', 'HGT', 'Glasgow', 'EVA', 'O2'];
    const LABEL = { SatO2: 'SatO₂', T: 'T°', O2: 'O₂' };

    // The label is the paragraph's own text, without the age Eloísa writes beside it.
    const ownText = el => Array.from(el.childNodes).filter(node => node.nodeType === 3).map(node => node.textContent).join(' ');

    function vitals(root = document) {
      const card = root.getElementById?.('vitalSignsEntry') || root.getElementById?.('vitalSignEntryForm') ||
        root.querySelector?.('#vitalSignsEntry,#vitalSignEntryForm');
      const values = {};
      if (!card) return values;
      for (const tile of card.querySelectorAll('.MuiCardContent-root .MuiCardContent-root')) {
        const name = tile.querySelector(':scope > p');
        const field = name && NAMES.get(plain(ownText(name) || name.textContent));
        if (!field || values[field]) continue;
        const value = Array.from(tile.querySelectorAll('h5'), h5 => h5.textContent.trim()).filter(Boolean).join('')
          .replace(/\s*\/\s*/g, '/');
        if (value && /\d/.test(value)) values[field] = value;
      }
      for (const tile of card.querySelectorAll('[data-hhr-vitals-rescued] [data-hhr-reading="vital-tile"]')) {
        const name = tile.querySelector('[data-hhr-reading="vital-label"]');
        const field = name && NAMES.get(plain(name.textContent));
        if (!field || values[field]) continue;
        const value = (tile.querySelector('[data-hhr-reading="vital-value"]')?.textContent || '').trim().replace(/\s*\/\s*/g, '/');
        if (value && /\d/.test(value)) values[field] = value;
      }
      const line = ORDER.filter(field => values[field]).map(field => (LABEL[field] || field) + ' ' + values[field]).join(' · ');
      if (line) values.signos = line;
      return values;
    }

    const read = (root = document, date = new Date()) => ({ ...globalThis.HhrNurseTemplatesModel.clock(date), ...vitals(root) });

    globalThis.HhrNurseTemplatesFields = Object.freeze({ read, vitals });
  })();

  /* --- 2. Service worker channel (preserve pre-installed test/harness stubs) --- */
  if (!globalThis.HhrNurseTemplatesChannel) {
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
  }

  /* --- 3. Pill tokens in plaintext-only contenteditable editor --- */
  (() => {
    const PLACEHOLDER = /\{([^{}\n]{1,40})\}/g;
    const NAMES = Object.freeze({
      fecha: 'Fecha', hora: 'Hora', PA: 'Presión', FC: 'Pulso', FR: 'Frec. respiratoria', SatO2: 'Saturación', T: 'Temperatura',
      HGT: 'HGT', Glasgow: 'Glasgow', EVA: 'Dolor (EVA)', O2: 'Oxígeno', signos: 'Signos vitales', 'hora-signos': 'Hora de los signos',
      diagnostico: 'Diagnóstico', cie10: 'CIE-10', 'diagnostico-cie10': 'Diagnóstico y CIE-10', diagnosticos: 'Diagnósticos',
      ATB: 'Antibióticos', 'dias-atb': 'Día de antibiótico', farmacos: 'Fármacos',
    });
    const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

    // «PA@08:00» → «Presión · 08:00»; «farmaco:ceftriaxona» → «Ceftriaxona»; «dias:ceftriaxona» → «Ceftriaxona · día».
    function label(code) {
      const [base, at] = String(code).split('@');
      const [field, query] = base.split(':');
      const name = query ? capital(query) + (field.toLowerCase() === 'dias' ? ' · día' : '')
        : NAMES[Object.keys(NAMES).find(key => key.toLowerCase() === field.toLowerCase())] || capital(field.replace(/-/g, ' '));
      return at ? name + ' · ' + at : name;
    }

    function pill(code, documentRef = document) {
      const span = documentRef.createElement('span');
      span.className = 'pill';
      span.setAttribute('contenteditable', 'false');
      span.dataset.field = code;
      span.title = '{' + code + '}';
      span.textContent = label(code);
      return span;
    }

    function render(editor, body, documentRef = document) {
      const nodes = [];
      let last = 0;
      for (const match of String(body).matchAll(PLACEHOLDER)) {
        if (match.index > last) nodes.push(documentRef.createTextNode(body.slice(last, match.index)));
        nodes.push(pill(match[1], documentRef));
        last = match.index + match[0].length;
      }
      if (last < body.length) nodes.push(documentRef.createTextNode(body.slice(last)));
      editor.replaceChildren(...nodes);
    }

    function serialize(editor) {
      let text = '';
      const walk = node => {
        for (const child of node.childNodes) {
          if (child.nodeType === 3) text += child.textContent;
          else if (child.dataset?.field) text += '{' + child.dataset.field + '}';
          else if (child.nodeName === 'BR') text += '\n';
          else {
            if (/^(DIV|P)$/.test(child.nodeName) && text && !text.endsWith('\n')) text += '\n';
            walk(child);
          }
        }
      };
      walk(editor);
      return text.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
    }

    // A pill where the caret was (or at the end). After it, an invisible character holds the caret; it is not saved.
    const HOLD = '\u200b';
    function insert(editor, code, range, documentRef = document) {
      const node = pill(code, documentRef), space = documentRef.createTextNode(HOLD);
      const target = range && editor.contains(range.startContainer) ? range : null;
      if (target) {
        target.deleteContents();
        target.insertNode(space);
        target.insertNode(node);
      } else editor.append(node, space);
      const selection = documentRef.getSelection?.();
      if (selection) {
        const after = documentRef.createRange();
        after.setStartAfter(space);
        after.collapse(true);
        selection.removeAllRanges();
        selection.addRange(after);
      }
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }

    globalThis.HhrNurseTemplatesTokens = Object.freeze({ label, pill, render, serialize, insert });
  })();

  /* --- 4. Per-patient local field overrides in «Mis plantillas» --- */
  (() => {
    const LABELS = {
      diagnostico: 'Diagnóstico principal', cie10: 'CIE-10 del principal', 'diagnostico-cie10': 'Diagnóstico con CIE-10',
      diagnosticos: 'Todos los diagnósticos', ATB: 'Antibióticos', farmacos: 'Fármacos activos', signos: 'Signos (última toma)',
    };

    async function render(pane, { ask, encId, documentRef = document }) {
      const clinical = globalThis.HhrNurseTemplatesClinical;
      const fields = globalThis.HhrNurseTemplatesFields;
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
        const own = () => data.overrides?.[clinical.key(name)] || '';
        const input = documentRef.createElement('input');
        input.placeholder = 'Tu valor para este paciente';
        input.setAttribute('aria-label', 'Tu valor de «' + label.textContent + '» para este paciente');
        const action = (words, click) => Object.assign(
          documentRef.createElement('button'),
          { type: 'button', className: 'link', textContent: words, onclick: click }
        );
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
})();
