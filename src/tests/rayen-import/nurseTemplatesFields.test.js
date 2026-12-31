// The fields a template fills from the ficha: the card «Signos vitales» as saved pages show it (structure only).
import { afterEach, expect, it } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/hhr-nurse-templates-context.js';

const fields = globalThis.HhrNurseTemplatesFields;
const tile = (name, value) => `<div class="MuiPaper-root"><div class="MuiCardContent-root">
  <p class="MuiTypography-root MuiTypography-body1">${name}<div class="MuiBox-root"><span class="MuiTypography-caption">hace 2 h</span></div></p>
  ${value}<p class="MuiTypography-root MuiTypography-body1">15-04-2026 08:15</p></div></div>`;
const card = tiles => `<div id="vitalSignsEntry" class="MuiPaper-root"><div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Signos vitales</span></div>
  <div class="MuiCardContent-root"><div class="MuiStack-root">${tiles.join('')}</div></div></div>`;
afterEach(() => { document.body.innerHTML = ''; });

it('lee la presión con su PAM aparte, los demás signos y una línea con todos', () => {
  document.body.innerHTML = card([
    tile('Presión', '<div class="MuiGrid-root"><div class="MuiStack-root"><h5>118</h5><h5>/</h5><h5>72</h5></div>' +
      '<div class="MuiStack-root"><p>PAM:</p><p>87.33</p></div></div>'),
    tile('Fre. Cardíaca', '<h5>78</h5>'), tile('Saturación O2', '<h5>96</h5>'), tile('Tº axilar', '<h5>38,1</h5>'),
    tile('Frec. respiratoria', '<h5>17</h5>'), tile('Glasgow', '<h5>15</h5>'), tile('EVA', '<h5>2</h5>'),
    tile('Hemoglucotest', '<h5></h5>'),
  ]);
  const values = fields.vitals(document);
  expect(values).toMatchObject({ PA: '118/72', FC: '78', SatO2: '96', T: '38,1', FR: '17', Glasgow: '15', EVA: '2' });
  expect(values.HGT).toBeUndefined();
  expect(values.signos).toBe('PA 118/72 · FC 78 · FR 17 · SatO₂ 96 · T° 38,1 · Glasgow 15 · EVA 2');
});

it('sin la tarjeta o sin mediciones no inventa valores, y siempre da fecha y hora', () => {
  document.body.innerHTML = '<div id="vitalSignsEntry"><div class="MuiCardContent-root"><p>No se presentan signos vitales registrados</p></div></div>';
  expect(fields.vitals(document)).toEqual({});
  document.body.innerHTML = '';
  expect(fields.read(document, new Date('2026-11-28T15:00:00Z'))).toEqual({ fecha: '28-11-2026', hora: '10:00' });
});
