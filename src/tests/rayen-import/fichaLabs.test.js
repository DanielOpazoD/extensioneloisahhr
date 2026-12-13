// @vitest-environment jsdom
import { it, expect, vi, afterAll } from 'vitest';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/ficha/hhr-ficha-labs.js';
const { create, seriesOf, change } = globalThis.HhrFichaLabs;
const sodium = ['Bioquímica', 'Sodio', 'mmol/L'];
const reports = [
  { at: 1, label: '01/01/2026', values: [[...sodium,'135'], ['Bioquímica','Sodio','mEq/L','137']] },
  { at: 2, label: '02/01/2026', values: [[...sodium,'136'], ['Sangre','Troponina I','ng/L','< 5']] },
];

it('separates units, orders dates and keeps limits out of numerical trends', () => {
  const { visible, all } = seriesOf({ reports });
  expect(all).toHaveLength(3);
  expect(visible.map(s => s.short)).toEqual(['Na','Trop']);
  expect(visible.map(change)).toEqual(['↑','']);
  expect(visible[1].points[0].n).toBeNull();
  expect(seriesOf({ reports, selected: [sodium] }).visible).toHaveLength(1);
});

it('discards a late response, clears on leaving and does not read again on DOM updates', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  let finish;
  const send = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ link: true });
  const view = create(send);
  view.refresh('1', document);
  view.refresh('1', document);
  view.refresh('2', document);
  finish({ reports });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(send).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain('Vincular HHR');
  expect(document.body.textContent).not.toContain('136');
  view.clear();
  expect(document.querySelector('.hhr-episode-labs')).toBeNull();
});

it('omits urea even in old selections and never substitutes its value for BUN', () => {
  const urea = ['Bioquímica','Uremia','mg/dl'];
  const bun = ['Bioquímica','Nitrógeno Ureico','mg/dl'];
  const values = [[...urea,'40']];
  const data = { reports:[{ at:2, label:'01/02/2026 18:19:20', values }], selected:[urea] };
  expect(seriesOf(data).all).toEqual([]);
  values.push([...bun,'19'], ['Bioquímica','Sodio ( Na )','mmol/L','130'], ['Bioquímica','Potasio ( K )','mmol/L','4']);
  expect(seriesOf(data).visible[0]).toMatchObject({ short:'BUN', points:[{ result:'19',label:'01/02/2026 18:19' }] });
  expect(seriesOf({ ...data, selected:[urea,bun] }).visible).toHaveLength(1);
  expect(seriesOf({ reports:data.reports }).visible.map(s => s.short)).toEqual(['Na','K','BUN']);
});

it('keeps a compact grid with accessible controls and units only in the detail', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const view = create(async () => ({ reports, syncedAt:1 }));
  view.refresh('2', document);
  await vi.waitFor(() => expect(document.querySelector('.hhr-labs-grid button')).toBeTruthy());
  const panel = document.querySelector('.hhr-episode-labs');
  expect(panel.textContent).toBe('LaboratorioNa136 ↑Trop< 5');
  expect(panel.querySelector('.hhr-labs-configure').getAttribute('aria-label')).toMatch(/Configurar/);
  expect(panel.querySelector('.hhr-labs-sync').getAttribute('aria-label')).toMatch(/Sincronizar/);
  expect(panel.querySelector('.hhr-labs-grid button').title).toContain('mmol/L');
  view.clear();
});

it('filters unwanted parameters in both the grid and picker without changing the underlying results', () => {
  const hidden = [
    'Baciliformes', 'Basofilos', 'Blastos', 'Conc.Hb.Corp. Media CHCM', 'Hb. Corp. Media - HCM',
    'Juveniles', 'Mielocitos', 'Monocitos', 'Promielocitos', 'RDW', 'Recuento Hematies', 'Vol. Corp. Medio VCM',
  ].map(name => ['HEMOGRAMA #NUEVO', name, '1O^3/uL']);
  hidden.push(['HEMOGRAMA #NUEVO','Basófilos','o/o'], ['HEMOGRAMA #NUEVO','Monocitos','o/o'],
    ['GASES VENOSOS','CO2 TOTAL','mmol/L'], ['GASES VENOSOS','sO2c','o/o']);
  const keep = [
    ['HEMOGRAMA #NUEVO','Recuento Leucocitos','1O^3/uL'], ['HEMOGRAMA #NUEVO','Hemoglobina','g/dL'],
    ['GASES VENOSOS','pCO2','mmHg'], ['CREATININA + VFG MDRD HOMBRE','+ VFG MDRD HOMBRE','mL/min'],
  ];
  const selected = [...hidden, ...keep];
  const values = selected.map(fields => [...fields, '5']);
  const { all, visible } = seriesOf({ reports:[{ at:1, label:'01/01/2026', values }], selected });
  expect(all).toHaveLength(keep.length);
  expect(visible.map(s => s.fields)).toEqual(keep);
  expect(visible[0]).toMatchObject({ name:'Recuento de leucocitos', unit:'10³/µL', section:'Hemograma' });
  expect(visible[3]).toMatchObject({ name:'VFG MDRD (hombre)', section:'Función renal' });
  expect(values).toEqual(selected.map(fields => [...fields, '5']));
});

// jsdom has the element but does not open native dialogs.
const proto = HTMLDialogElement.prototype;
const { showModal, close } = proto;
proto.showModal ||= function () { this.open = true; };
proto.close ||= function () { this.open = false; };
afterAll(() => {
  if (!showModal) delete proto.showModal;
  if (!close) delete proto.close;
});

it('shows only bracketed extremes, tracks dates by pointer and keyboard and skips nonnumeric results', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const samples = ['0,68', '< 0,5', '1,34', '0,90'].map((value, i) => ({
    at: i + 1, label: '0' + (i + 1) + '/01/2026 12:30:45', values: [['BIOQUIMICA', 'Creatinina', 'mg/dl', value]],
  }));
  const view = create(async () => ({ reports:samples }));
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-grid button')).toBeTruthy());
    document.querySelector('.hhr-labs-grid button').click();
    const dialog = document.querySelector('.hhr-labs-dialog');
    expect(dialog.querySelector('.hhr-labs-range').textContent).toBe('[0,68 – 1,34]');
    expect(dialog.textContent).not.toMatch(/Rango observado|Syslab|Fecha del informe|BIOQUIMICA|12:30:45/i);
    expect(dialog.querySelector('details').open).toBe(false);
    expect(dialog.querySelectorAll('.hhr-labs-row')).toHaveLength(4);
    const chart = dialog.querySelector('[role=slider]');
    expect(chart.querySelectorAll('path[stroke]')).toHaveLength(1);
    chart.querySelector('svg').getBoundingClientRect = () => ({ left:0, top:0, width:400, height:136 });
    chart.dispatchEvent(new MouseEvent('pointermove', { clientX:12, clientY:118 }));
    expect(chart.getAttribute('aria-valuetext')).toBe('01/01/2026 12:30, 0,68 mg/dl');
    chart.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight' }));
    expect(chart.querySelector('.hhr-labs-tip span').textContent).toBe('03/01/2026 12:30');
    chart.dispatchEvent(new KeyboardEvent('keydown', { key:'End' }));
    expect(chart.getAttribute('aria-valuetext')).toBe('04/01/2026 12:30, 0,90 mg/dl');
  } finally {
    view.clear();
  }
});

it('lists live reports on demand, opens the PDF from the verified batch and prints only filtered rows', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send = vi.fn().mockResolvedValueOnce({ reports:[] }).mockResolvedValueOnce({
    patient:{ name:'Paciente de prueba', run:'22222222-2' }, batchId:'batch',
    exams:[
      { id:'7', date:'05/01/2026', time:'09:25:03', exams:['HEMOGRAMA #NUEVO'] },
      { id:'8', date:'03/01/2026', time:'18:09:22', exams:['Orina completa', 'Proteínas'] },
    ],
  }).mockResolvedValueOnce({ error:'Informe sin validar' });
  const view = create(send);
  const popup = { document:document.implementation.createHTMLDocument(), addEventListener:vi.fn(), focus:vi.fn(), print:vi.fn() };
  const open = vi.spyOn(window, 'open').mockReturnValueOnce(null).mockReturnValueOnce(popup);
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-list:enabled')).toBeTruthy());
    expect(send).toHaveBeenCalledTimes(1);
    document.querySelector('.hhr-labs-list').click();
    await vi.waitFor(() => expect(document.querySelectorAll('.hhr-labs-report')).toHaveLength(2));
    expect(send).toHaveBeenLastCalledWith({ type:'RAYEN_EPISODE_LABS_REQUEST', encId:'2', action:'search' });
    const dialog = document.querySelector('.hhr-labs-dialog');
    expect(dialog.textContent).not.toMatch(/NUEVO|09:25:03/);
    const input = dialog.querySelector('input');
    const print = dialog.querySelector('.hhr-labs-foot button');
    input.value = 'sin resultados';
    input.dispatchEvent(new Event('input'));
    expect(print.disabled).toBe(true);
    input.value = 'proteina';
    input.dispatchEvent(new Event('input'));
    dialog.querySelector('.hhr-labs-report:not([hidden]) button').click();
    expect(send).toHaveBeenLastCalledWith({ type:'RAYEN_LAB_PDF_OPEN_REQUEST', batchId:'batch', examId:'8' });
    await vi.waitFor(() => expect(dialog.textContent).toContain('Informe sin validar'));
    print.click();
    expect(dialog.textContent).toContain('ventanas emergentes');
    print.click();
    expect(popup.print).toHaveBeenCalledTimes(1);
    expect(popup.document.body.textContent).toContain('Episodio 2');
    expect(popup.document.body.textContent).toContain('Orina completa');
    expect(popup.document.body.textContent).not.toContain('Hemograma');
    expect(popup.document.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(3);
  } finally {
    open.mockRestore();
    view.clear();
  }
});

it('discards the exam list and any late search response when the episode changes', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  let finish;
  const view = create(async msg => msg.action === 'search' ? new Promise(resolve => { finish = resolve; }) : { reports });
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-list:enabled')).toBeTruthy());
    document.querySelector('.hhr-labs-list').click();
    const dialog = document.querySelector('.hhr-labs-dialog');
    view.refresh('3', document);
    finish({ patient:{run:'22222222-2'}, batchId:'stale', exams:[{ id:'7', exams:['Obsoleto'] }] });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(dialog.isConnected).toBe(false);
    expect(dialog.textContent).not.toContain('Obsoleto');
    expect(document.querySelector('.hhr-labs-reports')).toBeNull();
  } finally {
    view.clear();
  }
});
