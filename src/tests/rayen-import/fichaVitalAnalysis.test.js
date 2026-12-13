import { expect, it, vi } from 'vitest';
import '../../../extension/ficha/ficha-evolution-notes.js';
import '../../../extension/ficha/hhr-ficha-vital-analysis.js';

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
