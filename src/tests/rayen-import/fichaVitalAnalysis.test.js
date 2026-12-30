import { expect, it, vi } from 'vitest';
import '../../../extension/fichamedico/fichamedico-clinical-source.js';
import '../../../extension/ficha/ficha-evolution-notes.js';
import '../../../extension/ficha/hhr-ficha-vital-analysis.js';
import '../../../extension/ficha/hhr-ficha-vital-series.js';

const { create, projectVitals, projectVitalForms } = globalThis.HhrFichaEvolutionNotes;
const { analyze } = globalThis.HhrFichaVitalAnalysis;
const starts = ['06:00','12:00','20:00'];
const date = '2026-04-15T';
const event = (time, values) => ({
  publishDatetime:date + time,
  vitalSignObsResume:values.map(([LABEL,VALUE,flags]) => ({LABEL, VALUE, ...flags})),
});
const rows = [
  event('05:59',[['HGT','105'],['Presión','120/80']]),
  event('06:00',[['HGT (mg/dL)','80'],['PAS','122'],['PAD','76'],['PAM','90,6']]),
  event('11:59',[['Hemoglucotest','90 mg/dL']]),
  event('12:00',[['Glicemia capilar','120']]),
  event('20:00',[['HGT','115'],['HGT','115'],['PA','140/85']]),
  event('21:00',[['HGT','< 30'],['HGT','200',{ARCHIVED:true}],['HGT','250',{IS_CROSSED_OUT:true}]]),
];

it('uses only HGT from vital records, never laboratory glucose, other forms, limits or incompatible units', () => {
  const mixed = event('09:00',[['HGT','81'],['Glicemia','333'],['HGT (mmol/L)','6']]);
  mixed.evaluationInstrumentsResume = [{FORM_NAME:'Laboratorio',LABEL:'HGT',VALUE:'440'}];
  mixed.labResults = [{LABEL:'Glicemia',VALUE:'500'}];
  const samples = projectVitals([mixed],true);
  expect(samples).toHaveLength(1);
  expect(samples[0].HGT).toBe(81);
  expect(projectVitals([event('10:00',[['HGT','60'],['HGT','90']])],true)).toEqual([]);
});

it('counts each control once, includes range endpoints and handles overnight and custom shifts', () => {
  const samples = projectVitals(rows,true);
  const result = analyze(samples,date+'05:59',date+'20:00',starts);
  expect(result.total.HGT).toEqual({mean:102,min:80,max:120,count:5});
  expect(result.shifts.map(s => [s.mean,s.count])).toEqual([[85,2],[120,1],[110,2]]);
  expect(result.total.PAS).toEqual({mean:127,min:120,max:140,count:3});
  expect(result.total.PAM.mean).toBe(96);
  expect(result.estimated).toBe(2);
  expect(analyze(samples,date+'06:00',date+'12:00',['07:00','14:00','21:00']).shifts.map(s=>s?.mean)).toEqual([105,undefined,80]);
  expect(analyze(samples,date+'21:00',date+'22:00',starts).daily).toHaveLength(0);
});

it('uses a reported PAM first and never pairs different times or forms to calculate it', () => {
  const source = (time,label,value) => ({startDateTime:date+time,metaCampList:[{label,value}]});
  const samples = projectVitalForms([source('08:00','PAS','125'),source('08:00','PAD','80'),source('09:00','PAD','78')],true);
  expect(samples).toHaveLength(1);
  expect(samples[0].PAM).toBeUndefined();
  expect(projectVitals(rows,true)[1]).toMatchObject({PAM:90.6,estimated:false});
  const a = projectVitals([event('05:00',[['PA','125/72']])],true);
  expect(a[0].PAM).toBeCloseTo(89.66667);
});

it('authorizes the open episode and returns only timed values on demand, without note or author', async () => {
  const readJson = vi.fn(async () => ({status:200,data:rows}));
  const handler = create({authorize:async()=>true,resolveSession:async()=>({info:{}}),encounterOf:()=> '42',readJson});
  const request = {encId:'42',lookbackDays:14,vitalAnalysis:true};
  const sender = {frameId:0,tab:{url:'example'}};
  expect(await handler.handle({...request,encId:'43'},sender)).toHaveProperty('errorCode','episode_not_authorized');
  expect(readJson).not.toHaveBeenCalled();
  const answer = await handler.handle(request,sender);
  expect(answer).not.toHaveProperty('notes');
  expect(answer.rows).toHaveLength(5);
  expect(answer.rows[0]).not.toHaveProperty('author');
  expect(answer.rows[0].stamp).toBe(date+'05:59');
  expect(readJson).toHaveBeenCalledTimes(1);
});

it('offers timed controls newest first without notes, archived events, glucose from labs or values from another control', async () => {
  const data = [
    event('07:30',[['FC','66'],['HGT','99'],['Presión','118/72'],['PAM','89,7']]),
    event('08:30',[['HGT','105'],['HGT','105'],['FC','90',{ARCHIVED:true}],['Glicemia','130']]),
    {...event('09:30',[['HGT','143']]),archived:true},
    event('10:30',[['PAS','122']]),event('10:30',[['PAD','76']]),
  ];
  const readJson = vi.fn(async () => ({status:200,data}));
  const worker = create({authorize:async()=>true,resolveSession:async()=>({info:{}}),encounterOf:()=> '42',readJson});
  const sender = {frameId:0,tab:{url:'example'}};
  const request = {encId:'42',lookbackDays:14,vitalControls:true};
  expect(await worker.handle({...request,encId:'41'},sender)).toHaveProperty('errorCode','episode_not_authorized');
  expect(readJson).not.toHaveBeenCalled();
  const result = await worker.handle(request,sender);
  expect(result).not.toHaveProperty('notes');
  expect(result.older).toBe(60);
  expect(result.controls.map(c=>c.time)).toEqual(['10:30','08:30','07:30']);
  expect(result.controls[0].values.map(v=>v.key)).toEqual(['PAS','PAD']);
  expect(result.controls[1].values).toEqual([{key:'HGT',label:'HGT',value:'105'}]);
  expect(result.controls[2].values[0]).toEqual({key:'PA',label:'PA',value:'118/72',pam:90});
  expect(readJson).toHaveBeenCalledTimes(1);
});

const series = globalThis.HhrFichaVitalSeries;
const sample = (day,time,values) => ({day,time,instant:series.instant(day,time),...values});

it('keeps dates on the island, includes exact boundaries and never fills the gaps', () => {
  const points = [sample('15-04-2026','08:00',{FC:0}),sample('14-04-2026','20:00',{FC:70}),
    sample('14-04-2026','19:59',{HGT:90})];
  expect(series.interval(points,12)).toEqual(points.slice(0,2));
  expect(series.interval(points,0,'2026-04-14T19:59','2026-04-14T19:59')).toEqual([points[2]]);
  expect(series.interval(points,0,'2026-04-15T12:00','2026-04-14T19:59')).toEqual([]);
  expect(series.stats(points,'FC')).toEqual({min:0,max:70,count:2,range:'0–70',mean:35});
  expect(series.stats(points,'FR')).toBeNull();
  expect(series.instant('15-04-2026','08:00')).toBe(Date.parse('2026-04-15T14:00:00Z'));
  expect(series.instant('15-12-2026','08:00')).toBe(Date.parse('2026-12-15T13:00:00Z'));
});

it('groups HGT by configurable wall-clock shifts and uses actual counts for the daily mean', () => {
  const points = ['00:00','05:59','06:00','12:00','20:00'].map((t,i) => sample('15-04-2026',t,{HGT:100+i*10}));
  const slots = series.shifts([...points,{day:'other',Glicemia:110}],starts);
  expect(slots.size).toBe(1);
  const groups = slots.get('15-04-2026');
  expect(groups.map(g => g.length)).toEqual([2,1,1,1,5]);
  expect(series.stats(groups[4],'HGT').mean).toBe(120);
  expect(series.shifts(points,['07:00','13:00','21:00']).get('15-04-2026').map(g => g.length)).toEqual([3,1,1,0,5]);
  for (const s of ['HI','<70','99 mmol/L','—','104/84','']) expect(series.parse('HGT',s)).toEqual({});
  expect(series.parse('HGT','104 mg/dL')).toEqual({HGT:104});
  expect(series.parse('Glicemia','104')).toEqual({});
});

it('copies chronological readings or the selected summary, distinguishes estimated PAM and separate pressures', () => {
  const points = [sample('15-04-2026','08:00',{PAS:130,PAD:70,HGT:110}),
    sample('14-04-2026','20:00',{...series.parse('PA','118/72'),paired:true,PAM:87.33,estimated:true,HGT:100})];
  expect(series.note(points,true)).toBe('SV (14-04-2026 20:00): PA 118/72 · PAM est. 87 · HGT 100\nSV (15-04-2026 08:00): PAS 130 · PAD 70 · HGT 110');
  // DEC-169. Preserve the estimate warning and the range, without sample sizes.
  expect(series.note(points,false)).toBe('SV (14-04-2026 20:00 – 15-04-2026 08:00): PAS prom. 124 [118–130] · ' +
    'PAD prom. 71 [70–72] · PAM 87 · HGT prom. 105 [100–110]\nLa PAM incluye valores estimados.');
  expect(series.note([],true)).toBe('');
  expect(series.note([sample('14-04-2026','07:00',{EVA:0})],false)).toContain('EVA 0');
});

it('keeps separate pressure readings separate across events, forms and instants, even in summary rescue', () => {
  const systolic = event('07:30',[['PAS','123']]);
  const diastolic = event('07:30',[['PAD','70']]);
  const differentTimes = event('07:30',[['PAS','123'],['PAD','70',{PUBLISH_DATE:date+'07:45'}]]);
  const form = (label,value) => ({startDateTime:date+'07:30',metaCampList:[{label,value}]});
  for (const values of [projectVitals([systolic,diastolic]),projectVitals([differentTimes]),
    projectVitalForms([form('PAS','123'),form('PAD','70')])]) {
    expect(values.map(v=>v.key).sort()).toEqual(['PAD','PAS']);
    expect(values.every(v => !('group' in v))).toBe(true);
  }
});

it('rejects episode mismatches before projecting or asking for another source', async () => {
  const sender = {frameId:0,tab:{url:'example'}};
  for (const data of [[{encId:43}], [event('10:00',[['HGT','99',{encounterId:43}]])],
    [{evaluationInstrumentsResume:[{encId:'43'}]}], [{vitalSignObsResume:{}}]]) {
    const readJson = vi.fn(async () => ({status:200,data}));
    const worker = create({authorize:async()=>true,resolveSession:async()=>({info:{}}),encounterOf:()=> '42',readJson});
    for (const mode of ['vitalControls','vitalAnalysis','includeVitals']) {
      expect(await worker.handle({encId:'42',[mode]:true},sender)).toMatchObject({errorCode:'invalid_response'});
    }
    expect(readJson).toHaveBeenCalledTimes(3);
  }
  const readJson = vi.fn().mockResolvedValueOnce({status:204}).mockResolvedValueOnce({
    status:200, data:[{encId:'42',metaCampList:[{label:'HGT',value:'99',encounterId:43}]}]
  });
  const worker = create({authorize:async()=>true,resolveSession:async()=>({info:{}}),encounterOf:()=> '42',readJson});
  expect(await worker.handle({encId:'42',vitalControls:true},sender)).toHaveProperty('error');
});

// DEC-201: Student-t 95% CI, full-period filter and circadian BP groupings (AM/PM, Diurno/Nocturno, Turnos, Por día).
it('computes Student-t 95% confidence intervals for BP and falls back to range below 3 controls', () => {
  expect(series.confidence([], 'PAS')).toBeNull();
  expect(series.confidence([sample('15-04-2026', '08:00', { HGT: 100 })], 'PAS')).toBeNull();
  expect(series.confidence([sample('15-04-2026', '08:00', { PAS: 133 })], 'PAS')).toEqual({
    mean: 133, min: 133, max: 133, range: '133–133', count: 1, ci: false, low: null, high: null, margin: null, sd: null,
  });
  expect(series.confidence([
    sample('15-04-2026', '08:00', { PAS: 120 }),
    sample('15-04-2026', '12:00', { PAS: 130 }),
  ], 'PAS')).toEqual({
    mean: 125, min: 120, max: 130, range: '120–130', count: 2, ci: false, low: null, high: null, margin: null, sd: null,
  });
  // n = 3 (df = 2, t = 4.3027): [110, 120, 130] -> mean 120, sd 10, margin 24.84 -> [95, 145].
  expect(series.confidence([110, 120, 130].map((PAS, i) => sample('15-04-2026', `0${i}:00`, { PAS })), 'PAS')).toMatchObject({
    mean: 120, ci: true, low: 95, high: 145, margin: 25, sd: 10, count: 3,
  });
  // n = 5 (df = 4, t = 2.7764): [120, 126, 130, 134, 140] -> mean 130, sd 7.55, margin 9.37 -> [121, 139].
  expect(series.confidence([120, 126, 130, 134, 140].map((PAS, i) => sample('15-04-2026', `0${i}:00`, { PAS })), 'PAS')).toMatchObject({
    mean: 130, ci: true, low: 121, high: 139, margin: 9, count: 5,
  });
  // n = 40 (df = 39 > 30, Cornish-Fisher branch): 20x 120 and 20x 130 -> mean 125, margin 1.62 -> [123, 127].
  const large = Array.from({ length: 40 }, (_, i) => sample('15-04-2026', '08:00', { PAS: i % 2 ? 130 : 120 }));
  expect(series.confidence(large, 'PAS')).toMatchObject({ mean: 125, ci: true, low: 123, high: 127, margin: 2, count: 40 });
  // Zero dispersion with n >= 3 stays finite and exact.
  expect(series.confidence([120, 120, 120].map((PAS, i) => sample('15-04-2026', `0${i}:00`, { PAS })), 'PAS')).toMatchObject({
    mean: 120, ci: true, low: 120, high: 120, margin: 0, sd: 0,
  });
});

it('supports full-period filtering and AM/PM, circadian, shift and daily BP groupings', () => {
  const timed = [
    sample('15-04-2026', '00:00', { PAS: 118, PAD: 70, PAM: 86 }),
    sample('15-04-2026', '06:59', { PAS: 122, PAD: 74, PAM: 90 }),
    sample('15-04-2026', '07:00', { PAS: 128, PAD: 78, PAM: 95 }),
    sample('15-04-2026', '11:59', { PAS: 132, PAD: 80, PAM: 97 }),
    sample('15-04-2026', '12:00', { PAS: 136, PAD: 82, PAM: 100 }),
    sample('14-04-2026', '21:59', { PAS: 126, PAD: 76, PAM: 93 }),
    sample('14-04-2026', '22:00', { PAS: 114, PAD: 68, PAM: 83 }),
    sample('14-04-2026', '18:00', { HGT: 112 }),
  ];
  expect(series.interval(timed, Infinity)).toEqual(timed);
  expect(series.interval(timed, Infinity)).not.toBe(timed);
  expect(series.bpWindows(timed, 'ampm', starts).map(w => [w.label, w.rows.length])).toEqual([
    ['AM', 4], ['PM', 3],
  ]);
  expect(series.bpWindows(timed, 'circadian', starts).map(w => [w.label, w.rows.length])).toEqual([
    ['Diurno', 4], ['Nocturno', 3],
  ]);
  expect(series.bpWindows(timed, 'shifts', starts).map(w => [w.label, w.rows.length])).toEqual([
    ['Madrugada', 1], ['Mañana', 3], ['Tarde', 1], ['Noche', 2],
  ]);
  expect(series.bpDays(timed).map(d => [d.label, d.rows.length])).toEqual([
    ['15-04-2026', 5], ['14-04-2026', 2],
  ]);
});

// DEC-205: Printable PDF document for vital signs with verified patient identification and selectable period.
it('DEC-205 builds a self-contained escaped print HTML with patient identity, active columns, BP CI and fail-closed checks', () => {
  const cols = [{ label: 'PA' }, { label: 'PAM' }, { label: 'FC' }, { label: 'INS' }, { label: 'Peso' }];
  const printRows = [
    { ...sample('30-12-2026', '12:00', { PAS: 142, PAD: 71, PAM: 95, FC: 68 }), cells: { PA: '142/71', PAM: '95', FC: '68' } },
    { ...sample('30-12-2026', '06:00', { PAS: 136, PAD: 74, PAM: 95, FC: 64 }), estimated: true, cells: { PA: '136/74', PAM: '95', FC: '64' } },
    { ...sample('29-12-2026', '18:00', { PAS: 150, PAD: 80, PAM: 103, FC: 72 }), cells: { PA: '150/80', PAM: '103', FC: '72', INS: '4/UIC <BD>' } },
  ];
  const patient = {
    name: 'Paciente <Sintético> Demo',
    idLabel: 'Identificación',
    idValue: 'PAS-998877',
    age: '72 años',
    location: 'AMQI Hab. 2',
    bed: 'H2C1',
    admission: '26-12-2026',
    stay: 'Días: 04',
    diagnosis: 'HTA & DM2',
    episode: '141121',
  };
  // Fail-closed: missing patient name or empty rows returns ''.
  expect(series.buildPrintDocument({ patient: { name: '' }, columns: cols, rows: printRows })).toBe('');
  expect(series.buildPrintDocument({ patient, columns: cols, rows: [] })).toBe('');

  const html = series.buildPrintDocument({
    patient, columns: cols, rows: printRows, allRows: printRows,
    periodLabel: 'Últimas 48 h', hours: 48, includeBpSummary: true,
    emittedAt: '30-12-2026 14:00', logoUrl: 'chrome-extension://id/icons/hhr-logo.svg',
  });
  expect(html).toContain('HOSPITAL HANGA ROA');
  expect(html).toContain('Registro de Signos Vitales');
  expect(html).toContain('Paciente &lt;Sintético&gt; Demo');
  expect(html).toContain('Identificación:');
  expect(html).toContain('PAS-998877');
  expect(html).toContain('72 años');
  expect(html).toContain('AMQI Hab. 2 · H2C1');
  expect(html).toContain('#141121');
  expect(html).toContain('HTA &amp; DM2');
  expect(html).toContain('Últimas 48 h');
  expect(html).toContain('3 controles');
  expect(html).toContain('4/UIC &lt;BD&gt;');
  expect(html).toContain('Resumen hemodinámico de PA');
  expect(html).toContain('est.');
  // Empty column (Peso) omitted from printed table headers.
  expect(html).not.toContain('<th>Peso</th>');
  // Unsafe javascript: logo URL rejected fail-closed.
  const noBadLogo = series.buildPrintDocument({
    patient, columns: cols, rows: printRows, periodLabel: 'Todo el período',
    hours: Infinity, includeBpSummary: false, logoUrl: 'javascript:alert(1)',
  });
  expect(noBadLogo).not.toContain('javascript:');
  expect(noBadLogo).not.toContain('Resumen hemodinámico de PA');
});

// DEC-208: Copy blood pressure mean + 95% CI summary (and individual row) as clean clinical plain text.
it('DEC-208 formats BP mean and 95% CI summary text across periods, AM/PM, circadian, shifts and daily rows', () => {
  const timed = [
    sample('14-04-2026', '08:00', { PAS: 120, PAD: 76, PAM: 91 }),
    sample('14-04-2026', '16:00', { PAS: 132, PAD: 82, PAM: 99 }),
    sample('15-04-2026', '06:00', { PAS: 124, PAD: 78, PAM: 93 }),
    sample('15-04-2026', '10:00', { PAS: 128, PAD: 80, PAM: 96 }),
    { ...sample('15-04-2026', '14:00', { PAS: 140, PAD: 86, PAM: 104 }), estimated: true },
    sample('15-04-2026', '20:00', { PAS: 144, PAD: 88, PAM: 107 }),
  ];

  expect(series.bpSummaryText({ periodLabel: 'Últimos 7 días', rows: [] })).toBe('');

  const ampmText = series.bpSummaryText({
    periodLabel: 'Últimos 7 días', rows: timed, allRows: timed, hours: 168, mode: 'ampm', starts, includeDaily: false,
  });
  expect(ampmText).toContain('Presión arterial · Promedio (IC 95 %, mmHg) — Últimos 7 días:');
  expect(ampmText).toContain('- Últimos 7 días (n=6): PAS 131 (122–141) · PAD 82 (77–87) · PAM 98 (92–105)');
  expect(ampmText).toContain('- Últimas 24 h (n=4):');
  expect(ampmText).toContain('- AM (00:00–11:59, n=3):');
  expect(ampmText).toContain('- PM (12:00–23:59, n=3):');
  expect(ampmText).toContain('PAM incluye valores estimados');
  expect(ampmText).not.toContain('Por día:');

  const withDaily = series.bpSummaryText({
    periodLabel: 'Últimos 7 días', rows: timed, allRows: timed, hours: 168, mode: 'circadian', starts, includeDaily: true,
  });
  expect(withDaily).toContain('- Diurno (07:00–21:59,');
  expect(withDaily).toContain('Por día:');
  expect(withDaily).toContain('- 15-04-2026 (n=4):');
  expect(withDaily).toContain('- 14-04-2026 (n=2):');
  expect(withDaily).toContain('[mín.–máx.] con 2 controles');

  const rowLine = series.bpRowText('Últimas 24 h', '', timed.slice(2));
  expect(rowLine).toMatch(/^Últimas 24 h \(n=4\): PAS \d+ \(\d+–\d+\) · PAD \d+ \(\d+–\d+\) · PAM \d+ \(\d+–\d+\)$/);
});
