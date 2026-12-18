// @vitest-environment jsdom
import '../../../extension/contratos/clinical-formatters.js';
import { it, expect, vi, afterAll } from 'vitest';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/ficha/hhr-ficha-lab-model.js';
import '../../../extension/ficha/hhr-ficha-lab-trend.js';
import '../../../extension/ficha/hhr-ficha-labs.js';
const { create, seriesOf, change } = globalThis.HhrFichaLabs;
const grid = () => {
  const host = document.querySelector('.hhr-labs-grid');
  return (host?.shadowRoot || host)?.querySelector('.hhr-labs-cells');
};
const readings = () => grid()?.textContent || '';
const sodium = ['Bioquímica', 'Sodio', 'mmol/L'];
const reports = [
  { at: 1, label: '01/01/2026', values: [[...sodium,'135'], ['Bioquímica','Sodio','mEq/L','137']] },
  { at: 2, label: '02/01/2026', values: [[...sodium,'136'], ['Sangre','Troponina I','ng/L','< 5']] },
];

it('distingue días inexistentes y avisa solo cuando la selección combina controles o falta fecha', () => {
  const {validVitalDay, vitalSelection} = globalThis.HhrFichaLabModel;
  expect(validVitalDay('29-02-2024')).toBe(true);
  expect(validVitalDay('29-02-2026')).toBe(false);
  expect(validVitalDay('31-04-2026')).toBe(false);
  const a = {meta:'14-12-2026, 08:00'};
  expect(vitalSelection([a,a],2)).toBe('2 de 2');
  expect(vitalSelection([a,{meta:'15-12-2026, 08:00'}],2)).toBe('Varios horarios · 2');
  expect(vitalSelection([a,{meta:'Fecha sin confirmar, 08:00'}],2)).toContain('sin confirmar');
});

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
  expect(readings()).not.toContain('136');
  view.clear();
  expect(document.querySelector('.hhr-episode-labs')).toBeNull();
});

it('shows a loading state and retries only the read after a failed episode check', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send = vi.fn().mockResolvedValueOnce({error:'No se pudo verificar el episodio.'}).mockResolvedValueOnce({reports});
  const view = create(send);
  try {
    view.refresh('2', document);
    expect(document.querySelector('[role="status"]').textContent).toContain('Consultando');
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-caption button')).toBeTruthy());
    expect(document.querySelector('.hhr-labs-copy')).toBeNull();
    document.querySelector('.hhr-labs-caption button').click();
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-copy')).toBeTruthy());
    expect(send.mock.calls.map(([m]) => [m.action, m.encId])).toEqual([['read','2'],['read','2']]);
  } finally { view.clear(); }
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

it('keeps a compact grid and identifies the unit only for mixed units', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const view = create(async () => ({ reports, syncedAt:1 }));
  view.refresh('2', document);
  await vi.waitFor(() => expect(grid()?.querySelector('button')).toBeTruthy());
  const panel = document.querySelector('.hhr-episode-labs');
  expect(panel.querySelector('.hhr-lab-date').textContent).toBe('02-01-2026');
  expect(panel.textContent + readings()).toBe('Laboratorio02-01-2026Na136 mmol/L ↑Trop< 5');
  expect(panel.querySelector('.hhr-labs-configure').getAttribute('aria-label')).toMatch(/Configurar/);
  expect(panel.querySelector('.hhr-labs-sync').getAttribute('aria-label')).toMatch(/Sincronizar/);
  expect(grid().querySelector('button').title).toContain('mmol/L');
  view.clear();
});

it.each([true,false])('keeps only current lab controls and refreshes unchanged readings with new history (shadow=%s)',async shadow => {
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const attach = !shadow && vi.spyOn(Element.prototype,'attachShadow').mockImplementation(() => { throw Error('unavailable'); });
  const sample = (prior,last) => ({reports:[prior,last].map((value,i) => ({
    at:i+1, label:'0'+(i+1)+'/01/2026', values:[[...sodium,value]]
  }))});
  const send = vi.fn().mockResolvedValueOnce(sample('130','138')).mockResolvedValueOnce(sample('134','138'))
    .mockResolvedValueOnce(sample('140','135')).mockResolvedValue({reports:[]});
  const view = create(send);
  try {
    view.refresh('2',document);
    await vi.waitFor(() => expect(readings()).toBe('Na138 ↑'));
    expect(Boolean(document.querySelector('.hhr-labs-grid').shadowRoot)).toBe(shadow);
    const btn = grid().querySelector('button');
    const number = btn.querySelector('strong').firstChild;
    document.querySelector('.hhr-labs-sync').click();
    expect(btn.disabled).toBe(true);
    btn.click();
    expect(document.querySelector('.hhr-labs-dialog')).toBeNull();
    await vi.waitFor(() => expect(btn.disabled).toBe(false));
    expect(btn.querySelector('strong').firstChild).toBe(number);
    btn.click();
    const dialog = document.querySelector('.hhr-labs-dialog');
    expect(dialog.textContent).toContain('134');
    expect(dialog.textContent).not.toContain('130');
    dialog.querySelector('button').click();
    document.querySelector('.hhr-labs-sync').click();
    await vi.waitFor(() => expect(readings()).toBe('Na135 ↓'));
    expect(grid().querySelector('button')).toBe(btn);
    expect(btn.getAttribute('aria-label')).toContain('135');
    document.querySelector('.hhr-labs-sync').click();
    await vi.waitFor(() => expect(grid()).toBeUndefined());
    btn.disabled = false;
    btn.click();
    expect(document.querySelector('.hhr-labs-dialog')).toBeNull();
  } finally { view.clear(); if (attach) attach.mockRestore(); }
});

it('filters unwanted parameters in both the grid and picker without changing the underlying results', () => {
  const hidden = [
    'Baciliformes', 'Basofilos', 'Blastos', 'Conc.Hb.Corp. Media CHCM', 'Hb. Corp. Media - HCM',
    'Juveniles', 'Mielocitos', 'Monocitos', 'Promielocitos', 'RDW', 'Recuento Hematies', 'Vol. Corp. Medio VCM',
  ].map(name => ['HEMOGRAMA #NUEVO', name, '1O^3/uL']);
  hidden.push(['HEMOGRAMA #NUEVO','Basófilos','o/o'], ['HEMOGRAMA #NUEVO','Monocitos','o/o'],
    ['GASES VENOSOS','CO2 TOTAL','mmol/L'], ['GASES VENOSOS','sO2c','o/o'],
    ['CREATININA + VFG MDRD HOMBRE','+ VFG MDRD HOMBRE','mL/min']);
  const keep = [
    ['HEMOGRAMA #NUEVO','Recuento Leucocitos','1O^3/uL'], ['HEMOGRAMA #NUEVO','Hemoglobina','g/dL'],
    ['GASES VENOSOS','pCO2','mmHg'],
  ];
  const selected = [...hidden, ...keep];
  const values = selected.map(fields => [...fields, '5']);
  const { all, visible } = seriesOf({ reports:[{ at:1, label:'01/01/2026', values }], selected });
  expect(all).toHaveLength(keep.length);
  expect(visible.map(s => s.fields)).toEqual(keep);
  expect(visible[0]).toMatchObject({ name:'Recuento de leucocitos', unit:'10³/µL', section:'Hemograma' });
  expect(values).toEqual(selected.map(fields => [...fields, '5']));
});

// jsdom has the element but does not open native dialogs.
const proto = HTMLDialogElement.prototype;
const { showModal, close } = proto;
proto.showModal ||= function () { this.open = true; };
proto.close ||= function () {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};
afterAll(() => {
  if (!showModal) delete proto.showModal;
  if (!close) delete proto.close;
});

it('offers ten defaults, keeps exact results and respects an episode selection', async () => {
  const names = ['Hb', 'RGB', 'Sodio', 'Potasio', 'Creatinina', 'BUN', 'PCR', 'Troponina I', 'HCO3 actual', 'Cloro ( Cl )'];
  const values = [...names, 'HCO3 estándar', 'ClCr', 'Glucosa'].map(name => ['Panel', name, 'u', '7']);
  const data = { reports: [{ at:1, label:'01/01/2026', values }] };
  const selected = values.slice(0, 10).map(row => row.slice(0, 3));
  expect(seriesOf(data).visible.map(s => s.fields)).toEqual(selected);
  expect(seriesOf({ ...data, selected:selected.slice(0, 8) }).visible).toHaveLength(8);
  const aliases = ['Bicarbonato', 'Cl-', 'HCO₃', 'Cloruro'].map(name => ['Panel', name, 'u', '2']);
  expect(seriesOf({ reports:[{ ...data.reports[0], values:aliases }] }).all.map(s => s.short))
    .toEqual(['HCO₃','Cl','HCO₃','Cl']);
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send = vi.fn().mockResolvedValue(data);
  const view = create(send);
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(grid()?.querySelectorAll('button')).toHaveLength(10));
    document.querySelector('.hhr-labs-configure').click();
    const dialog = document.querySelector('.hhr-labs-dialog');
    expect(dialog.textContent).toContain('10 de 10 seleccionados');
    expect(dialog.querySelectorAll('input:checked')).toHaveLength(10);
    const extra = dialog.querySelector('input[type=checkbox]:not(:checked)');
    expect(extra.disabled).toBe(true);
    const first = dialog.querySelector('input:checked');
    first.click();
    expect(extra.disabled).toBe(false);
    extra.click();
    const saved = [...dialog.querySelectorAll('input:checked')].map(input => input.closest('label').querySelector('span').textContent);
    [...dialog.querySelectorAll('button')].find(b => b.textContent === 'Guardar').click();
    const request = send.mock.calls.at(-1)[0];
    expect(request.action).toBe('select');
    expect(request.selected).toHaveLength(10);
    expect(request.selected.map(row => row[1]).sort()).toEqual(saved.sort());
  } finally { view.clear(); }
});

it('shows only bracketed extremes, tracks dates by pointer and keyboard and skips nonnumeric results', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const samples = ['0,68', '< 0,5', '1,34', '0,90'].map((value, i) => ({
    at: i + 1, label: '0' + (i + 1) + '/01/2026 12:30:45', values: [['BIOQUIMICA', 'Creatinina', 'mg/dl', value]],
  }));
  const view = create(async () => ({ reports:samples }));
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(grid()?.querySelector('button')).toBeTruthy());
    grid()?.querySelector('button').click();
    const dialog = document.querySelector('.hhr-labs-dialog');
    expect(dialog.querySelector('.hhr-labs-range').textContent).toBe('[0,68 – 1,34]');
    expect(dialog.textContent).not.toMatch(/Rango observado|Syslab|Fecha del informe|BIOQUIMICA|12:30:45/i);
    expect([...dialog.querySelectorAll('.hhr-labs-days time')].map(t => t.textContent)).toEqual(['1 ene','4 ene']);
    const history = dialog.querySelector('details');
    expect(history.open).toBe(false);
    expect(dialog.querySelectorAll('.hhr-labs-row')).toHaveLength(0);
    history.open = true;
    await vi.waitFor(() => expect(dialog.querySelectorAll('.hhr-labs-row')).toHaveLength(4));
    history.open = false;
    history.open = true;
    await new Promise(resolve => history.addEventListener('toggle', resolve, {once:true}));
    expect(dialog.querySelectorAll('.hhr-labs-row')).toHaveLength(4);
    const chart = dialog.querySelector('[role=slider]');
    expect(chart.querySelectorAll('path[stroke]')).toHaveLength(1);
    expect([...chart.querySelectorAll('svg text')].map(t => t.textContent)).toEqual(['0,68', '1,34', '0,90']);
    const measure = vi.fn(() => ({ left:0, top:0, width:400, height:136 }));
    chart.querySelector('svg').getBoundingClientRect = measure;
    for (const x of [390,300,175,12]) chart.dispatchEvent(new MouseEvent('pointermove', { clientX:x, clientY:118 }));
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(measure).toHaveBeenCalledOnce();
    chart.dispatchEvent(new MouseEvent('pointermove', {clientX:390,clientY:118}));
    expect(chart.getAttribute('aria-valuetext')).toBe('01/01/2026 12:30, 0,68 mg/dl');
    chart.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight' }));
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(measure).toHaveBeenCalledOnce();
    const readout = dialog.querySelector('.hhr-labs-figure > .hhr-labs-tip');
    expect(readout.querySelector('span').textContent).toBe('03/01/2026 12:30');
    expect(readout.querySelector('strong').textContent).toBe('1,34 mg/dl');
    expect(chart.hasAttribute('data-active')).toBe(true);
    expect(chart.querySelector('.hhr-labs-tip')).toBeNull();
    chart.dispatchEvent(new KeyboardEvent('keydown', { key:'End' }));
    expect(chart.getAttribute('aria-valuetext')).toBe('04/01/2026 12:30, 0,90 mg/dl');
    chart.dispatchEvent(new Event('blur'));
    expect(chart.hasAttribute('data-active')).toBe(false);
  } finally {
    view.clear();
  }
});

it('spaces numeric labels without removing dense points, history or keyboard values', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const samples = Array.from({ length:48 }, (_, i) => ({
    at:i + 1, label:'Muestra ' + i, values:[[...sodium, '139,0']],
  }));
  const view = create(async () => ({ reports:samples }));
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(grid()?.querySelector('button')).toBeTruthy());
    grid()?.querySelector('button').click();
    const chart = document.querySelector('.hhr-labs-chart');
    const labels = [...chart.querySelectorAll('svg text')];
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.length).toBeLessThan(48);
    expect(labels.at(-1).textContent).toBe('139,0');
    document.querySelector('.hhr-labs-dialog details').open = true;
    await vi.waitFor(() => expect(document.querySelectorAll('.hhr-labs-row')).toHaveLength(48));
    for (let i = 47; i >= 0; i--) {
      expect(chart.getAttribute('aria-valuetext')).toBe('Muestra ' + i + ', 139,0 mmol/L');
      chart.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowLeft' }));
    }
  } finally { view.clear(); }
});

it('keeps full-name search, cleans report labels and prints only a verified PDF in place', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send = vi.fn().mockResolvedValueOnce({ reports:[] }).mockResolvedValueOnce({
    patient:{ name:'Paciente de prueba', run:'22222222-2' }, batchId:'batch',
    exams:[
      { id:'7', date:'05/01/2026', time:'09:25:03', exams:[
        'HEMOGRAMA #NUEVO', 'CREA + VFG MDRD (mujer).', 'CREATININA.', 'PROTEINA C REACTIVA.',
        'UREMIA-BUN.', 'ELECTROLITOS PLASMÁTICOS #2.', 'GASES VENOSOS.', 'TROPONINA I.',
      ] },
      { id:'8', date:'03/01/2026', time:'18:09:22', exams:[
        'CRETININA #', '+ VFG MDRD HOMBRE', 'PROTEINAS TOTALES.', 'PERFIL HEPATICO #2', 'Uremia',
      ] },
    ],
  }).mockResolvedValueOnce({ error:'Informe sin validar' }).mockResolvedValueOnce({ pdfBase64:btoa('%PDF-1.7') });
  const view = create(send);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:https://example.test/report'; }
    static revokeObjectURL = revoke;
  });
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-list:enabled')).toBeTruthy());
    expect(send).toHaveBeenCalledTimes(1);
    document.querySelector('.hhr-labs-list').click();
    await vi.waitFor(() => expect(document.querySelectorAll('.hhr-labs-report')).toHaveLength(2));
    expect(send).toHaveBeenLastCalledWith({ type:'RAYEN_EPISODE_LABS_REQUEST', encId:'2', action:'search' });
    const dialog = document.querySelector('.hhr-labs-dialog');
    expect(dialog.textContent).not.toMatch(/NUEVO|09:25:03|VFG|#|Episodio|Imprimir lista/i);
    expect(dialog.textContent).toContain('Hemograma · CREAT · PCR · BUN · ELP · GSV · TROP I');
    expect(dialog.textContent).toContain('CREAT · PROT TOT · P. HEPÁTICO · Uremia');
    const input = dialog.querySelector('input');
    const filter = value => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      return [...dialog.querySelectorAll('.hhr-labs-report:not([hidden]) button')];
    };
    expect(filter('sin resultados')).toHaveLength(0);
    expect(filter('proteína c reactiva')).toEqual(filter('PCR'));
    expect(filter('05/01')).toHaveLength(1);
    const [pdf] = filter('prot tot');
    pdf.click();
    expect(send).toHaveBeenLastCalledWith({ type:'RAYEN_EPISODE_LABS_REQUEST', encId:'2', action:'pdf', batchId:'batch', examId:'8' });
    await vi.waitFor(() => expect(dialog.textContent).toContain('Informe sin validar'));
    expect(dialog.querySelector('iframe')).toBeNull();
    pdf.click();
    await vi.waitFor(() => expect(dialog.querySelector('iframe')).toBeTruthy());
    const frame = dialog.querySelector('iframe');
    const print = vi.fn();
    Object.defineProperty(frame.contentDocument, 'contentType', { value:'application/pdf', configurable:true });
    frame.contentWindow.print = print;
    frame.dispatchEvent(new Event('load'));
    expect(print).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    const preview = dialog.querySelector('dialog');
    preview.querySelector('[aria-label="Cerrar PDF"]').click();
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith(frame.src));
    expect(preview.isConnected).toBe(false);
    expect(dialog.open).toBe(true);
    expect(input.value).toBe('prot tot');
    expect(send).toHaveBeenCalledTimes(4);
    send.mockResolvedValueOnce({pdfBase64:btoa('%PDF-1.7')});
    const reject = vi.spyOn(proto,'showModal').mockImplementationOnce(() => { throw new Error('closed'); });
    try {
      pdf.click();
      await vi.waitFor(() => expect(revoke).toHaveBeenCalledTimes(2));
      expect(dialog.querySelector('iframe,dialog')).toBeNull();
      expect(pdf.disabled).toBe(false);
      expect(input.value).toBe('prot tot');
      expect(dialog.textContent).toContain('No se pudo mostrar el PDF');
    } finally { reject.mockRestore(); }
  } finally {
    open.mockRestore();
    vi.unstubAllGlobals();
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

it.each([false,true])('invalidates the outstanding read on access change (registration error %s)',async error => {
  let notify, finish;
  vi.stubGlobal('chrome',{runtime:{onMessage:{addListener(fn){notify=fn;},removeListener(){notify=null;}}}});
  const send=vi.fn().mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValue({reports});
  const view=create(send);
  try {
    history.replaceState(null,'','/dashboard/encounter-list/2');
    document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
    view.refresh('2',document);
    notify({type:'RAYEN_NURSING_HANDOFF_ACCESS_CHANGED',registrationError:error?'rechazado':undefined});
    finish(error?{reports}:{link:true});
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(send.mock.calls.map(([m])=>m.action)).toEqual(error?['read']:['read','read']);
    expect(readings().includes('136')).toBe(!error);
    expect(document.body.textContent.includes('Comprueba')).toBe(error);
    expect(document.body.textContent.includes('Vincular')).toBe(error);
  } finally {
    view.clear();
    vi.unstubAllGlobals();
  }
});

it.each(['read','sync'])('rechecks the visible chart after an interrupted %s without repeating a write', async action => {
  let finish, hidden=false;
  const visible=vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden);
  const send=vi.fn();
  if(action==='sync') send.mockResolvedValueOnce({reports});
  send.mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValue({link:true});
  const view=create(send);
  try {
    document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
    history.replaceState(null,'','/dashboard/encounter-list/2');
    view.refresh('2',document);
    await Promise.resolve();
    if(action==='sync') {
      await vi.waitFor(() => expect(document.querySelector('.hhr-labs-sync')).toBeTruthy());
      document.querySelector('.hhr-labs-sync').click();
    }
    hidden=true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.querySelector('.hhr-episode-labs').textContent).toBe('');
    hidden=false;
    document.dispatchEvent(new Event('visibilitychange'));
    if(action==='sync') expect(send).toHaveBeenCalledTimes(2);
    finish({reports});
    await vi.waitFor(()=>expect(document.body.textContent).toContain('Vincular'));
    expect(send.mock.calls.map(([m])=>m.action)).toEqual(action==='sync'?['read','sync','read']:['read','read']);
    expect(readings()).not.toContain('136');
  } finally { view.clear(); visible.mockRestore(); }
});

it('rejects delayed data even on returning to the original episode',async()=>{
  let finish;
  const send=vi.fn().mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValue({link:true});
  const view=create(send);
  document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  for(const id of ['2','3','2']) {
    history.replaceState(null,'','/dashboard/encounter-list/'+id);
    view.refresh(id,document);
  }
  finish({reports});
  await new Promise(resolve=>setTimeout(resolve,0));
  expect(document.body.textContent).toContain('Vincular');
  expect(readings()).not.toContain('136');
  view.clear();
});

it('distinguishes a verified snapshot from a completed sync',async()=>{
  document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const view=create(async()=>({reports,warning:'Sincronización sin confirmar.'}));
  view.refresh('2',document);
  await vi.waitFor(()=>expect(readings()).toContain('136'));
  expect(document.body.textContent).toContain('sin confirmar');
  view.clear();
});

it.each(['confirmed','partial','disconnected'])('reconciles the original episode after A → B → A (%s)', async state => {
  const first = create(send), second = create(send);
  let finish, latest = '135';
  const calls = [];
  function send({action,encId}) {
    calls.push(action + encId);
    if (action === 'sync') return new Promise((resolve,reject) => {
      finish = () => state === 'disconnected' ? reject(new Error('worker stopped'))
        : resolve({reports,warning:state === 'partial' ? 'Sin confirmar' : undefined});
    });
    return Promise.resolve({reports:[{at:1,label:'01/01/2026',values:[[...sodium,encId === '1' ? latest : '145']]}]});
  }
  const visit = (view,id) => {
    history.replaceState(null,'','/dashboard/encounter-list/' + id);
    view.refresh(id,document);
  };
  document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  try {
    visit(first,'1');
    await vi.waitFor(()=>expect(readings()).toContain('135'));
    document.querySelector('.hhr-labs-sync').click();
    first.clear();
    visit(second,'2');
    await vi.waitFor(()=>expect(readings()).toContain('145'));
    visit(second,'1');
    expect(calls).toEqual(['read1','sync1','read2']);
    latest = '137';
    finish();
    await vi.waitFor(()=>expect(readings()).toContain('137'));
    expect(readings()).not.toMatch(/135|136|145/);
    expect(document.body.textContent.includes('sin confirmar')).toBe(state !== 'confirmed');
    expect(calls).toEqual(['read1','sync1','read2','read1']);
  } finally { first.clear(); second.clear(); }
});

function trend(samples, options = {}) {
  const root = document.createElement('div');
  const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent:text, className:cls });
  const points = samples.map(([label,n], i) => ({ at:i + 1, label, result:String(n).replace('.',','), n })).reverse();
  globalThis.HhrFichaLabTrend.render(root, { points, name:'Prueba', unit:'mg/L', ...options }, el);
  return root;
}

it('dates only the numerical endpoints, without duplicating a day or losing a year boundary', () => {
  const days = samples => [...trend(samples).querySelectorAll('.hhr-labs-days time')].map(t => t.textContent);
  expect(days([['31/12/2025 23:15',1],['01/01/2026 03:30',2]])).toEqual(['31 dic 2025','1 ene 2026']);
  expect(days([['10/12/2026',null],['11-12-2026 00:01',1],['11-12-2026 22:59',2]])).toEqual(['11 dic']);
  expect(days([['Muestra',1],['12/12/2026',2]])).toEqual([]);
});

it('aligns the numerical extent with the plotted domain and centers a flat series', () => {
  const axis = ns => [...trend(ns.map(n => ['',n])).querySelectorAll('.hhr-labs-axis span')];
  const extent = axis([-1.2, null, 2.8]);
  expect(extent.map(t => t.textContent)).toEqual(['2,8','1','-1,2']);
  expect(parseFloat(extent[0].style.top)).toBeCloseTo(24 / 136 * 100);
  expect(parseFloat(extent.at(-1).style.top)).toBeCloseTo(112 / 136 * 100);
  expect(axis([0,0]).map(t => [t.textContent,t.style.top])).toEqual([['0','50%']]);
  expect(axis([1])).toEqual([]);
});

it('keeps light guides on scale ticks even with decimals, zero or indivisible counts', () => {
  for (const [low,high,counts,labels] of [
    [.76,1.34,false,['1,34','1,1','0,76']], [-2,2,false,['2','0','-2']],
    [135000,135001,true,['135.001','135.000']], [2,2,false,['2']],
  ]) {
    const root = trend([['',low],['',high]], { platelets:counts });
    const ticks = [...root.querySelectorAll('.hhr-labs-axis span')];
    const guides = root.querySelectorAll('.hhr-labs-gridline');
    expect(ticks.map(t => t.textContent)).toEqual(labels);
    expect(guides.length).toBe(labels.length);
    guides.forEach((g,i) => expect(Number(g.getAttribute('y1')) / 136 * 100).toBeCloseTo(parseFloat(ticks[i].style.top)));
  }
});

it('redraws only the plot at narrow widths and releases the observer on leaving', async () => {
  let resize;
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb) { resize = width => cb([{ contentRect:{ width } }]); }
    observe() {}
    disconnect() { disconnect(); }
  });
  history.replaceState(null,"","/dashboard/encounter-list/2");
  const view = create(async () => ({ reports }));
  try {
    document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
    view.refresh('2', document);
    await vi.waitFor(() => expect(grid()?.querySelector('button')).toBeTruthy());
    grid()?.querySelector('button').click();
    const chart = document.querySelector('.hhr-labs-chart');
    chart.dispatchEvent(new KeyboardEvent('keydown', { key:'Home' }));
    resize(205);
    resize(0);
    expect(chart.querySelector('svg').getAttribute('viewBox')).toBe('0 0 205 136');
    expect(chart.querySelectorAll('path[stroke]')).toHaveLength(1);
    expect(chart.getAttribute('aria-valuenow')).toBe('1');
    expect(chart.hasAttribute('data-active')).toBe(true);
    resize(352);
    expect(chart.querySelector('.hhr-labs-gridline').getAttribute('x2')).toBe('340');
  } finally { view.clear(); vi.unstubAllGlobals(); }
  expect(disconnect).toHaveBeenCalledOnce();
});

it('protects both endpoints and the peak when horizontal space runs out', () => {
  const samples = Array.from({length:30}, (_,i) => ['',i === 10 ? 490 : 100 + i]);
  const root = trend(samples);
  const numbers = [...root.querySelectorAll('svg text')].map(t => t.textContent);
  expect(numbers[0]).toBe('100');
  expect(numbers.at(-1)).toBe('129');
  expect(numbers).toContain('490');
  expect(numbers.length).toBeLessThan(30);
  expect(root.querySelectorAll('path[stroke]')).toHaveLength(29);
});

it('fecha los informes por día local, mantiene el año anterior y no atribuye una fecha imposible', () => {
  const results = label => seriesOf({reports:[
    {...reports[0], label},
    {...reports[1], label:'02/01/2026 00:15', values:[reports[1].values[1]]},
  ]});
  expect(results('31/12/2025 22:00').latestDay).toBe('02-01-2026');
  expect(results('31/12/2025 22:00').visible[0].earlier).toBe('31-12-2025');
  expect(results('02/01/2026 00:04').visible[0].earlier).toBeUndefined();
  expect(results('31/11/2025').visible[0].earlier).toBe('Sin fecha');
  expect(seriesOf({reports:[]}).latestDay).toBe('');
});

it('fecha los resultados anteriores y compara solo mediciones numéricas de una serie en orden cronológico', async () => {
  const {visible} = seriesOf({reports:[reports[0],{...reports[1],values:[reports[1].values[1]]}]});
  expect(visible.find(s => s.short === 'Na').earlier).toBe('01-01');
  expect(visible.find(s => s.short === 'Trop').earlier).toBeUndefined();
  const root = trend([['10/12/2026',2.3],['11/12/2026',null],['12/12/2026',2.1],['14/12/2026',2.6]]);
  root.querySelector('details').open = true;
  await vi.waitFor(() => expect(root.querySelectorAll('button.hhr-labs-row')).toHaveLength(3));
  const [last,middle,first] = root.querySelectorAll('button.hhr-labs-row');
  last.click();
  first.click();
  const hint = root.querySelector('.hhr-labs-compare');
  expect([...hint.children].map(node => node.textContent)).toEqual([
    '10/12/2026 → 14/12/2026','2,3 → 2,6 mg/L','Δ +0,3 mg/L',
  ]);
  middle.click();
  expect(last.getAttribute('aria-pressed')).toBe('false');
  expect(hint.textContent).toBe('12/12/2026 · 2,1 mg/L · Elige otra fecha');
  first.click();
  expect(hint.textContent).toContain('Δ -0,2 mg/L');
});

it('matches rows by sample instead of repeated date labels and skips limits', async () => {
  const root = trend([['08:00',1],['08:00',null],['08:00',2]]);
  root.querySelector('details').open = true;
  await vi.waitFor(() => expect(root.querySelectorAll('.hhr-labs-row')).toHaveLength(3));
  const [latest, limit, first] = root.querySelectorAll('.hhr-labs-row');
  const chart = root.querySelector('[role=slider]');
  first.dispatchEvent(new Event('pointerenter'));
  expect(chart.getAttribute('aria-valuenow')).toBe('1');
  expect(first.hasAttribute('data-highlighted')).toBe(true);
  first.querySelector('time').dispatchEvent(new Event('pointerleave'));
  expect(first.hasAttribute('data-highlighted')).toBe(true);
  first.dispatchEvent(new Event('pointerleave'));
  expect(root.querySelector('[data-highlighted]')).toBeNull();
  first.dispatchEvent(new Event('pointerenter'));
  chart.dispatchEvent(new KeyboardEvent('keydown',{ key:'ArrowRight' }));
  expect(root.querySelector('[data-highlighted]')).toBe(latest);
  chart.dispatchEvent(new Event('blur'));
  limit.dispatchEvent(new Event('pointerenter'));
  expect(root.querySelector('[data-highlighted]')).toBeNull();
});

it.each([47, 48])('makes a bounded episode visible without pasting the notice (%i reports)', async count => {
  history.replaceState(null, '', '/dashboard/encounter-list/2');
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const samples = Array.from({ length: count }, (_, i) => ({ ...reports[0], values:[[...sodium,'135']], at:i + 1 }));
  const view = create(async () => ({ reports:samples, warning:'Sincronización sin confirmar.' }));
  try {
    view.refresh('2', document);
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-copy')).toBeTruthy());
    const notice = 'Límite de 48 informes';
    expect(document.body.textContent).toContain('Sincronización sin confirmar.');
    expect(document.body.textContent.includes(notice)).toBe(count === 48);
    document.querySelector('.hhr-labs-copy').click();
    const panel = document.querySelector('.hhr-labs-copy-dialog');
    panel.querySelector('input[type=checkbox]').click();
    expect(panel.textContent.includes(notice)).toBe(count === 48);
    expect(panel.querySelector('textarea').value).toContain('135');
    expect(panel.querySelector('textarea').value).not.toContain(notice);
  } finally { view.clear(); }
});

it('recovers once after a stalled read and ignores its late reply without changing editor focus',async () => {
  vi.useFakeTimers();
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<textarea>Texto</textarea><section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const editor=document.querySelector('textarea');
  editor.focus();
  editor.setSelectionRange(2,3);
  let finish;
  const send=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue({reports});
  const view=create(send);
  try {
    view.refresh('2', document);
    await vi.advanceTimersByTimeAsync(22000);
    finish({link:true});
    await vi.advanceTimersByTimeAsync(1);
    expect(readings()).toContain('136');
    expect(document.activeElement).toBe(editor);
    expect([editor.value,editor.selectionStart,editor.selectionEnd]).toEqual(['Texto',2,3]);
    expect(send.mock.calls.map(([m])=>m.action)).toEqual(['read','read']);
  } finally { view.clear(); vi.useRealTimers(); }
});

it('cancels lab recovery on teardown and stops after a repeated fault', async () => {
  vi.useFakeTimers();
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send=vi.fn().mockResolvedValue({transient:true,error:'Sin conexión'});
  const view=create(send);
  try {
    view.refresh('2', document);
    await vi.advanceTimersByTimeAsync(60000);
    for (const name of ['blur','focus','blur','focus']) window.dispatchEvent(new Event(name));
    await vi.advanceTimersByTimeAsync(5);
    expect(send).toHaveBeenCalledTimes(2);
    document.querySelector('.hhr-labs-caption button').click();
    await vi.advanceTimersByTimeAsync(1);
    view.clear();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(30000);
    expect(send).toHaveBeenCalledTimes(3);
  } finally {view.clear();vi.useRealTimers();}
});

it('indicates the previous read while refreshing on focus, without opening a write or polling',async () => {
  vi.useFakeTimers();
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML='<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  let finish;
  const send=vi.fn().mockResolvedValueOnce({reports}).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const view=create(send);
  try {
    view.refresh('2',document);
    await vi.advanceTimersByTimeAsync(181000);
    expect(send).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(document.body.textContent).toContain('consulta anterior');
    expect(readings()).toContain('136');
    expect(grid()?.querySelector('button').disabled).toBe(true);
    finish({link:true});
    await vi.advanceTimersByTimeAsync(1);
    expect(readings()).not.toContain('136');
    expect(send.mock.calls.map(([m])=>m.action)).toEqual(['read','read']);
  } finally {view.clear();vi.useRealTimers();}
});

it('ignores retained controls and late reads after A → B → A', async () => {
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  let finish;
  const send = vi.fn().mockResolvedValueOnce({reports})
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ reports: [] });
  const view = create(send);
  const visit = id => {
    history.replaceState(null, '', '/dashboard/encounter-list/' + id);
    view.refresh(id, document);
  };
  try {
    visit('1');
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-sync')).toBeTruthy());
    const obsolete = document.querySelector('.hhr-labs-sync');
    const oldReading = grid().querySelector('button');
    visit('2');
    visit('1');
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-sync')).toBeTruthy());
    obsolete.click();
    oldReading.click();
    expect(document.querySelector('.hhr-labs-dialog')).toBeNull();
    finish({reports});
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(send.mock.calls.map(([m]) => [m.action,m.encId])).toEqual([['read','1'],['read','2'],['read','1']]);
    expect(readings()).not.toContain('136');
  } finally { view.clear(); }
});

it.each([true,false])('coalesces focus and reconnect before a scheduled retry, leaving=%s',async leaving => {
  vi.useFakeTimers();
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<textarea>Borrador</textarea><section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const editor = document.querySelector('textarea');
  editor.focus();
  editor.setSelectionRange(1,3);
  let finish;
  const send = vi.fn().mockResolvedValueOnce({transient:true,error:'Interrupción'})
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = create(send);
  try {
    view.refresh('2',document);
    await vi.advanceTimersByTimeAsync(5);
    for (const name of ['online','online','blur','focus']) window.dispatchEvent(new Event(name));
    await vi.advanceTimersByTimeAsync(2100);
    expect(send.mock.calls.map(([message]) => message.action)).toEqual(['read','read']);
    if (leaving) view.clear();
    finish({reports});
    await vi.advanceTimersByTimeAsync(30000);
    expect(readings().includes('136')).toBe(!leaving);
    expect(send).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(editor);
    expect([editor.value,editor.selectionStart,editor.selectionEnd]).toEqual(['Borrador',1,3]);
  } finally { view.clear(); vi.useRealTimers(); }
});

it('waits until a single vital card is active across both aliases (DEC-135)', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<main><section id="vitalSignsEntry" class="MuiCard-root"></section>' +
    '<section id="vitalSignEntryForm"><div class="MuiCard-root"></div></section></main>';
  const main = document.querySelector('main');
  const send = vi.fn().mockResolvedValue({reports});
  const view = create(send);
  try {
    view.refresh('2',main);
    expect(send).not.toHaveBeenCalled();
    main.firstElementChild.hidden = true;
    view.refresh('2',main);
    expect(send).toHaveBeenCalledTimes(1);
    expect(main.lastElementChild.querySelector('.hhr-episode-labs')).not.toBeNull();
    main.firstElementChild.hidden = false;
    view.refresh('2',main);
    expect(main.querySelector('.hhr-episode-labs')).toBeNull();
  } finally {view.clear();}
});

it('does not transfer a pending focus refresh to the next workspace', async () => {
  const refreshVitals = vi.fn();
  vi.stubGlobal('HhrFichaEvolutionWorkspace', { create: () => ({refreshVitals,clear() {}}) });
  const view = create(async () => ({reports}));
  const show = id => {
    history.replaceState(null,'','/dashboard/encounter-list/'+id);
    document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
    view.refresh(id,document);
  };
  try {
    for (let i = 0; i < 20; i++) {
      show('2');
      window.dispatchEvent(new Event('blur'));
      show('3');
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    }
    expect(refreshVitals).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(refreshVitals).toHaveBeenCalledTimes(1);
  } finally {
    view.clear();
    vi.unstubAllGlobals();
    history.replaceState(null,'','/dashboard/encounter-list/2');
  }
});

it.each(['focus','visibility','access'])('drops the previous panel on %s before the route has repainted', async source => {
  let listener;
  vi.stubGlobal('chrome', {runtime:{onMessage:{addListener(fn) {listener = fn;}, removeListener:vi.fn()}}});
  const update = vi.fn();
  vi.stubGlobal('HhrFichaEvolutionWorkspace', {create:() => ({refreshVitals:update,refreshReferences:update,clear() {}})});
  const send = vi.fn().mockResolvedValue({reports});
  const view = create(send);
  const route = id => history.replaceState(null,'','/dashboard/encounter-list/'+id);
  try {
    route('2');
    document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
    view.refresh('2',document);
    await vi.waitFor(() => expect(document.querySelector('.hhr-labs-sync')).toBeTruthy());
    window.dispatchEvent(new Event('blur'));
    route('3');
    if (source === 'focus') window.dispatchEvent(new Event('focus'));
    if (source === 'visibility') document.dispatchEvent(new Event('visibilitychange'));
    if (source === 'access') listener({type:'RAYEN_NURSING_HANDOFF_ACCESS_CHANGED'});
    expect(update).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.hhr-episode-labs')).toBeNull();
    view.refresh('3',document);
    expect(send.mock.calls.map(([msg]) => msg.encId)).toEqual(['2','3']);
  } finally { view.clear(); vi.unstubAllGlobals(); route('2'); }
});

it('libera inmediatamente la espera de lectura al desmontar y no cancela el plazo del episodio nuevo', async () => {
  vi.useFakeTimers();
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  const send = vi.fn(() => new Promise(() => {}));
  const view = create(send);
  try {
    const baseline = vi.getTimerCount();
    view.refresh('2',document);
    expect(vi.getTimerCount()).toBeGreaterThan(baseline);
    view.clear();
    expect(vi.getTimerCount()).toBe(baseline);
    history.replaceState(null,'','/dashboard/encounter-list/3');
    view.refresh('3',document);
    await vi.advanceTimersByTimeAsync(22000);
    expect(send.mock.calls.map(([m]) => m.encId)).toEqual(['2','3','3']);
    view.clear();
    expect(vi.getTimerCount()).toBe(baseline);
  } finally { view.clear(); vi.useRealTimers(); }
});
