/**
 * The text of a template as the nurse sees it (owner, 29-11-2026: no braces, no codes): each field is a «pill» with
 * its name in words, «Presión · 08:00» or «Ceftriaxona · día», and its code only on hover. Saved, the text is the
 * same as always: {PA@08:00}, {dias:ceftriaxona}. The editor is a plaintext-only contenteditable whose pills are
 * spans that cannot be edited inside.
 */
(() => {
  'use strict';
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

  // Text → the editor's nodes, and back.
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
          // A pasted block (div, p) is a line of its own.
          if (/^(DIV|P)$/.test(child.nodeName) && text && !text.endsWith('\n')) text += '\n';
          walk(child);
        }
      }
    };
    walk(editor);
    return text.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
  }

  // A pill where the caret was (or at the end). After it, an invisible character holds the caret, so writing goes on
  // right after it («(día 4).», not «(día 4) .»); it is not saved.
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
