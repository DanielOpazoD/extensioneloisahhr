// @vitest-environment jsdom
import '../../../extension/contratos/clinical-formatters.js';
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/ficha/hhr-ficha-lab-model.js';

import '../../../extension/ficha/hhr-ficha-lab-trend.js';
import '../../../extension/ficha/hhr-ficha-labs.js';
const { create } = globalThis.HhrFichaLabs;
const { seriesOf } = globalThis.HhrFichaLabModel;
const chemistry = (name, result, unit = 'mg/dL') => ['Bioquímica', name, unit, result];
const sodium = value => chemistry('Sodio (Na)', value, 'mmol/L');
const reports = [
  { at: 3, label: '12/12/2026 18:40:50', values: [sodium('150'), chemistry('Creatinina', '2.6'), chemistry('BUN', '31')] },
  { at: 4, label: '13/12/2026 07:15:30', values: [sodium('160'), chemistry('Creatinina', '1'), chemistry('BUN', '21')] },
  { at: 1, label: '11/12/2026', values: [sodium('130'), chemistry('Creatinina', '4')] },
  { at: 2, label: '12/12/2026 9:05:33', values: [sodium('140'), chemistry('Creatinina', '3'), chemistry('BUN', '40')] },
];
function prepare(rows) {
  const { all } = seriesOf({ reports: rows });
  return globalThis.HhrFichaLabModel.prepare(all, rows);
}

it('orders and abbreviates the paragraph, preserving results and only reported PCR and troponin units', () => {
  const blood = name => ['Hemograma', name, 'g/dl', '12,0'];
  const values = [
    chemistry('Troponina I', '< 5', 'ng/L'), chemistry('Troponina T', '0.02', 'ng/mL'), chemistry('Potasio', '3,90', 'mmol/L'),
    chemistry('VHS', '15', 'mm/h'), chemistry('Creatinina', '1,04'), chemistry('ASAT/GOT', '31', 'U/L'), sodium('141'),
    chemistry('Proteína C reactiva', '0,40', 'mg/L'), chemistry('Nitrógeno Ureico', '19'), chemistry('ALAT/GPT', '25', 'U/L'),
    chemistry('Cloro (Cl)', '101', 'mmol/L'), chemistry('Uremia', '42'), blood('Hemoglobina'),
    ['Hemograma','Recuento Leucocitos','10^3/uL','8,2'], ['Hemograma','Hematocrito','%','37'],
    ['Hemograma','Recuento de Plaquetas','10^3/uL','220'], ['Hemograma','RDW','%','14'],
  ];
  const { days } = prepare([{ at:1, label:'2/1/2026 7:20:55', values }]);
  expect(days[0].text).toEqual('Lab HHR (02-01-2026, 07:20): Hg 12,0 HTO 37 Plaq 220.000 RGB 8,2 PCR 0 mg/L VHS 15 ' +
    'Creat 1,04 BUN 19 Na 141 K 3,90 Cl 101 GOT 31 GPT 25 Trop I < 5 ng/L Trop T 0.02 ng/mL');
});

it('preserves distinct series, repeated reports, date-only labels, qualitative results and limits', () => {
  const label = '1/2/2026';
  const { variables, days } = prepare([
    { at:1, label, values:[sodium('> 141'), chemistry('PCR','Negativo',''), ['Gases venosos','pH','','7,32']] },
    { at:1, label, values:[chemistry('Sodio (Na)','131','mEq/L'), ['Gases arteriales','pH','','7,40']] },
  ]);
  expect(variables.map(v => v.text)).toEqual(expect.arrayContaining([
    'Na [mmol/L] > 141', 'Na [mEq/L] 131', 'pH (Gases venosos) 7,32', 'pH (Gases arteriales) 7,40', 'PCR Negativo',
  ]));
  expect(days[0].text).toBe('Lab HHR (01-02-2026): PCR Negativo Na > 141 mmol/L pH (Gases venosos) 7,32\n' +
    'Lab HHR (01-02-2026): Na 131 mEq/L pH (Gases arteriales) 7,40');
});

const find = selector => document.querySelector(selector);
const preview = () => find('dialog textarea');
const copy = () => find('.hhr-labs-foot button');
const click = text => [...document.querySelectorAll('dialog button,dialog label span')].find(n => n.textContent === text).click();
let view;
async function mount(writeText) {
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  if (!HTMLDialogElement.prototype.showModal) HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  if (!HTMLDialogElement.prototype.close) HTMLDialogElement.prototype.close = function () { this.open = false; };
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send = vi.fn().mockResolvedValue({ reports, selected:[sodium('130').slice(0,3)] });
  view = create(send);
  history.replaceState(null, '', '/dashboard/encounter-list/44');
  view.refresh('44', document);
  await vi.waitFor(() => expect(find('.hhr-labs-copy:enabled')).toBeTruthy());
  find('.hhr-labs-copy').click();
  return send;
}
afterEach(() => {
  view?.clear();
  vi.unstubAllGlobals();
  delete document.execCommand;
  document.body.replaceChildren();
});

it('copies in selection order, keeps all values chronological and isolates copy selection from episode preferences', async () => {
  const write = vi.fn().mockResolvedValue(undefined);
  const send = await mount(write);
  expect(copy().disabled).toBe(true);
  click('Na');
  const filter = find('.hhr-labs-search');
  filter.value = 'creatinina';
  filter.dispatchEvent(new Event('input'));
  expect(document.querySelectorAll('dialog label')).toHaveLength(1);
  click('Creat');
  filter.value = '';
  filter.dispatchEvent(new Event('input'));
  click('BUN');
  const expected = 'Na 130 > 140 > 150 > 160\nCreat 4 > 3 > 2.6 > 1\nBUN 40 > 31 > 21';
  expect(preview().value).toBe(expected);
  expect(write).not.toHaveBeenCalled();
  copy().click();
  await vi.waitFor(() => expect(find('[role=status]').textContent).toContain('Copiado'));
  expect(write).toHaveBeenCalledWith(expected);
  click('Por día');
  expect(preview().value).toBe('Lab HHR (13-12-2026, 07:15): Creat 1 BUN 21 Na 160');
  click('12-12-2026');
  copy().click();
  expect(write).toHaveBeenLastCalledWith([
    'Lab HHR (12-12-2026, 09:05): Creat 3 BUN 40 Na 140',
    'Lab HHR (12-12-2026, 18:40): Creat 2.6 BUN 31 Na 150',
    'Lab HHR (13-12-2026, 07:15): Creat 1 BUN 21 Na 160',
  ].join('\n'));
  click('Limpiar');
  expect(copy().disabled).toBe(true);
  click('Por variable');
  expect(preview().value).toBe(expected);
  expect(send).toHaveBeenCalledTimes(1);
  expect(document.querySelector('.hhr-labs-grid').shadowRoot.querySelectorAll('button')).toHaveLength(1);
});

it('selects the preview for manual copy on denial without claiming success (DEC-113)', async () => {
  await mount(vi.fn().mockRejectedValue(new Error('denied')));
  document.execCommand = vi.fn(() => false);
  click('Na');
  copy().click();
  await vi.waitFor(() => expect(find('[role=status]').textContent).toContain('Ctrl+C'));
  expect(document.execCommand).toHaveBeenCalledWith('copy');
  expect(preview().selectionEnd).toBe(preview().value.length);
  expect(preview().selectionStart).toBe(0);
  expect(copy().disabled).toBe(false);
});

it('disposes of the selection and does not retry an old copy after changing episode', async () => {
  let reject;
  await mount(() => new Promise((_, fail) => { reject = fail; }));
  document.execCommand = vi.fn(() => true);
  click('Creat');
  copy().click();
  history.replaceState(null, '', '/dashboard/encounter-list/45');
  view.refresh('45', document);
  expect(preview()).toBeNull();
  reject(new Error('denied'));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(document.execCommand).not.toHaveBeenCalled();
  find('.hhr-labs-copy').click();
  expect(preview().value).toBe('');
});

it('shares a serum Creat series and the same simplified vocabulary across the grid, timelines and paragraphs', () => {
  const hidden = ['BEecf','Veloc. Filtr. Glomer.','Índice riesgo COL/ HDL','HDL','Eosinófilos','Linfocitos','Segmentados','Basófilos'];
  const a = ['BIOQUIMICA','Creatinina','mg/dl'];
  const b = ['CREA + VFG MDRD (mujer)','Creatinina','mg/dL'];
  const values = [
    [...a,'0,84'], [...b,'0.84'], ['HEMOGRAMA','Recuento Plaquetas','1O^3/uL','300'],
    chemistry('PCR','11,6','mg/L'), chemistry('HCO3','21,3','mmol/L'), chemistry('Triglic#ridos','90'),
    chemistry('CK total','100','U/L'), chemistry('Neutrófilos','65,4','o/o'), chemistry('Neutrófilos','6','10^3/uL'),
    ...hidden.flatMap(name => ['o/o','10^3/uL'].map(unit => chemistry(name,'5',unit))),
  ];
  const rows = [{at:1,label:'1/1/2026',values}, {at:2,label:'2/1/2026',values:[[...b,'0,77']]}];
  const { variables, days } = prepare(rows);
  expect(variables.map(x => x.text)).toEqual(['Plaq 300.000','PCR 12','Creat 0,84 > 0,77','HCO3 21','TG 90','CK 100','PMN 65,4%']);
  expect(days[1].text).toBe('Lab HHR (01-01-2026): Plaq 300.000 PCR 12 mg/L Creat 0,84 HCO3 21 TG 90 CK 100 PMN 65,4%');
  const { visible } = seriesOf({reports:rows,selected:[a,b]});
  expect(visible).toHaveLength(1);
  expect(visible[0].points.map(p => p.result)).toEqual(['0,77','0,84']);
  expect(seriesOf({reports:rows.slice(1),selected:[a]}).visible[0].short).toBe('Creat');
  expect(values[3][3]).toBe('11,6');
});

it('keeps separate samples and limits, never multiplies an absolute platelet count twice', () => {
  const values = [chemistry('Creatinina','1'), ['CREA + VFG MDRD HOMBRE','Creatinina','mg/dL','2'],
    ['Orina','Creatinina','mg/dL','42'], chemistry('PCR','< 0,5','mg/L'), chemistry('Plaquetas','182000','/µL')];
  const {variables,days} = prepare([{at:1,label:'1/1/2026',values}]);
  expect(variables.filter(x => x.label.startsWith('Creat'))).toHaveLength(2);
  expect(days[0].text).toContain('Plaq 182.000 PCR < 0,5 mg/L');
  expect(days[0].text).toContain('Creat (Orina) 42');
});

it('keeps source conflicts together and retains the precise value behind compact rounding', () => {
  const values = [chemistry('Creatinina','1,2'), ['CREA + VFG MDRD','Creatinina','mg/dL','1,7'], chemistry('PCR','6,1','mg/L')];
  const rows = [{at:1,label:'01/01/2026',values},{at:2,label:'02/01/2026',values:[chemistry('PCR','6,3','mg/L')]}];
  const {variables,days} = prepare(rows);
  expect(variables.find(v=>v.label==='Creat').text).toBe('Creat [1,2 (Bioquímica) · 1,7 (Función renal)]');
  expect(days[1].text).toContain('Creat 1,2 (Bioquímica) Creat 1,7 (Función renal)');
  const series = seriesOf({reports:rows}).visible;
  const pcr = series.find(s=>s.short==='PCR');
  expect(pcr.points[0]).toMatchObject({result:'6',original:'6,3'});
  expect(series.map(globalThis.HhrFichaLabModel.change)).toEqual(['','']);
});
