// The text of a template as the nurse sees it: pills in words, the same codes when saved.
import { afterEach, describe, expect, it } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/hhr-nurse-templates-context.js';

const tokens = globalThis.HhrNurseTemplatesTokens;
afterEach(() => { document.body.innerHTML = ''; });
const editor = () => { document.body.innerHTML = '<div contenteditable="plaintext-only"></div>'; return document.querySelector('div'); };

describe('plantillas de enfermería: pastillas', () => {
  it('nombra cada campo en palabras, sin llaves ni códigos', () => {
    expect(['PA', 'fc', 'signos', 'diagnostico-cie10', 'ATB', 'PA@08:00', 'farmaco:ceftriaxona', 'dias:ceftriaxona', 'firma'].map(tokens.label))
      .toEqual(['Presión', 'Pulso', 'Signos vitales', 'Diagnóstico y CIE-10', 'Antibióticos', 'Presión · 08:00', 'Ceftriaxona',
        'Ceftriaxona · día', 'Firma']);
  });

  it('se guarda exactamente el texto de siempre', () => {
    const el = editor();
    const body = 'Recibo paciente.\nSignos: {signos} ({hora-signos}).\nDía {dias:ceftriaxona} · {firma}';
    tokens.render(el, body);
    expect([...el.querySelectorAll('.pill')].map(pill => pill.textContent)).toEqual(['Signos vitales', 'Hora de los signos', 'Ceftriaxona · día', 'Firma']);
    expect(el.querySelector('.pill').getAttribute('contenteditable')).toBe('false');
    expect(el.querySelector('.pill').title).toBe('{signos}');
    expect(tokens.serialize(el)).toBe(body);
  });

  it('inserta una pastilla donde estaba el cursor, o al final', () => {
    const el = editor();
    tokens.render(el, 'PA  y pulso');
    const range = document.createRange();
    range.setStart(el.firstChild, 3);
    range.collapse(true);
    tokens.insert(el, 'PA', range);
    expect(tokens.serialize(el)).toBe('PA {PA} y pulso');
    tokens.insert(el, 'FC', null);
    expect(tokens.serialize(el)).toBe('PA {PA} y pulso{FC}');
  });
});
