import {expect, it, vi} from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/fichamedico/fichamedico-fluid-balance-runtime.js';
import '../../../extension/clinico/clinical-day-runtime.js';

const {balance,references} = globalThis.HhrFichaMedicoFluidBalanceRuntime;
const at = '2026-03-12T16:10:00-05:00';
const end = Date.parse(at);
const input = {id:1,regDatetime:at,hydBalType:'IN',inputQuantity:'500,5'};
const output = {id:2,regDatetime:'2026-03-11T21:10:01Z',hydBalType:'EG',outputQuantity:-150};

it('uses exactly 24 elapsed hours, includes the last instant and counts each active movement once',()=>{
  const result = balance([output,input,output,
    {...input,regDatetime:'2026-03-11T21:10:00Z'}, {...input,regDatetime:'2026-03-12T21:10:01Z'},
    {...input,id:3,archived:true}, {...input,id:4,deleted:true},
  ],end);
  expect(result).toMatchObject({intake:500.5,output:150,net:350.5});
  expect(result.rows.map(row=>row.type)).toEqual(['IN','EG']);
  expect(balance([input],end).net).toBeNull();
  expect(balance([input,{...output,outputQuantity:0}],end).net).toBe(500.5);
  for (const bad of [{inputQuantity:55},{inputQuantity:''},{hydBalType:'?'}]) {
    expect(balance([input,output,{...input,...bad}],end)).toBeNull();
  }
});

it('reads the hour Eloísa writes without a zone on the Rapa Nui clock, in both seasons',()=>{
  const urine = (id,regDatetime) => ({...output,id,regDatetime,hydBalName:'Diuresis '});
  for (const [day,offset] of [['2026-01-05','-05:00'],['2026-07-10','-06:00']]) {
    const now = Date.parse(`${day}T20:00:00${offset}`);
    const result = balance([
      urine(1,`${day}T19:00:33`),urine(2,`${day}T18:30:00${offset}`),{...input,id:3,regDatetime:`${day}T07:15`},
      urine(4,`${day}T20:00:01`),
    ],now);
    expect(result).toMatchObject({intake:500.5,output:300,net:200.5});
    expect(result.rows.map(row=>row.at)).toEqual(
      ['19:00:33','18:30:00','07:15:00'].map(time=>Date.parse(`${day}T${time}${offset}`)));
  }
});
it('follows the Rapa Nui clock changes: the repeated hour reads as its first pass and the skipped hour is refused',()=>{
  const readAt = regDatetime => balance([{...input,regDatetime}],Date.parse(`${regDatetime.slice(0,10)}T23:59:59-05:00`))?.rows[0]?.at;
  expect(readAt('2026-04-04T20:59:00')).toBe(Date.parse('2026-04-04T20:59:00-05:00'));
  expect(readAt('2026-04-04T21:30:00')).toBe(Date.parse('2026-04-04T21:30:00-05:00'));
  expect(readAt('2026-04-04T22:00:00')).toBe(Date.parse('2026-04-04T22:00:00-06:00'));
  expect(readAt('2026-09-05T21:59:00')).toBe(Date.parse('2026-09-05T21:59:00-06:00'));
  expect(readAt('2026-09-05T23:00:00')).toBe(Date.parse('2026-09-05T23:00:00-05:00'));
  expect(balance([{...input,regDatetime:'2026-09-05T22:30:00'}],end)).toBeNull();
});
it.each(['2026-03-12','2026-02-30T10:00:00','2026-03-12T25:00:00','2026-02-30T10:00:00Z','','sin hora',null,undefined,20260312])(
  'refuses a balance with an entry dated %s',regDatetime=>{
    expect(balance([{...input,regDatetime}],end)).toBeNull();
  });
it('keeps requiring an explicit zone for devices',()=>{
  expect(globalThis.HhrFichaMedicoDeviceEvidenceRuntime.instant('2026-03-12T14:00:00')).toBeNaN();
});

const sender = {tab:{url:'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/1'}};
function setup() {
  const deps = {
    ...globalThis.HhrClinicalDayRuntime,authorize:vi.fn(async()=>true),classify:()=> 'unavailable',
    resolveSession:async()=>({info:{role:'Enfermera',practitionerId:'42'}}),
    readJson:vi.fn(),fetchDeviceReportBuffer:vi.fn(),
  };
  return {...deps,lookup:references({...deps,...globalThis.HhrFichaMedicoDeviceEvidenceRuntime.create(deps)})};
}
it.each(['balance','devices'])('binds %s to the open episode and rejects partial or mismatched replies',async section=>{
  const {lookup,readJson,authorize,fetchDeviceReportBuffer} = setup();
  const message = {encId:'1',section};
  expect((await lookup({...message,encId:'2'},sender)).ok).toBe(false);
  authorize.mockResolvedValueOnce(false);
  expect((await lookup(message,sender)).ok).toBe(false);
  expect(readJson).not.toHaveBeenCalled();
  for (const reply of [{status:206,data:[]},{status:200,data:[{...input,encounterId:2,name:'VVP',installationDatetime:at}]}]) {
    readJson.mockResolvedValueOnce(reply);
    expect((await lookup(message,sender)).ok).toBe(false);
  }
  expect(fetchDeviceReportBuffer).not.toHaveBeenCalled();
});
it('reads only the requested data and treats removal and expiration separately',async()=>{
  const {lookup,readJson,fetchDeviceReportBuffer} = setup();
  const device = {name:'VVP',installationDatetime:'2020-01-01T00:00Z',expirationDatetime:'2020-01-03T00:00Z'};
  readJson.mockResolvedValueOnce({status:200,data:[device,{...device,removedDatetime:'2020-01-02T00:00Z'}]});
  const result = await lookup({encId:'1',section:'devices'},sender);
  expect(result.data.rows).toEqual([{name:'VVP',at:Date.parse(device.installationDatetime),location:null}]);
  readJson.mockResolvedValueOnce({status:200,data:[{...input,regDatetime:new Date().toISOString()}]});
  expect((await lookup({encId:'1',section:'balance'},sender)).data.intake).toBe(500.5);
  expect(readJson.mock.calls.map(([req])=>req.path)).toEqual([
    expect.stringContaining('invasiveDeviceEntry/1/2/42'),expect.stringContaining('inputOutputHydricBalanceEntry/1/2/42?'),
  ]);
  expect(fetchDeviceReportBuffer).not.toHaveBeenCalled();
});

it('reads a longer balance period for HHR in one authorized request and never reports a failure as empty',async()=>{
  const deps = setup();
  const {fetchFluidBalance} = globalThis.HhrFichaMedicoFluidBalanceRuntime.create(deps);
  const web = {tab:{url:'https://hhr-hospitalizados.app/census'}};
  const ask = {encId:'1',fecha:'2026-03-12',sender:web};
  for (const lookbackDays of [0,32,1.5,'7']) {
    expect((await fetchFluidBalance({...ask,lookbackDays})).errorCode).toBe('invalid_request');
  }
  deps.authorize.mockResolvedValueOnce(false);
  const refused = await fetchFluidBalance({...ask,lookbackDays:8});
  expect(refused.errorCode).toBe('episode_not_authorized');
  expect(refused.entries).toBeUndefined();
  expect(deps.readJson).not.toHaveBeenCalled();

  const vomit = {id:3,regDatetime:at,hydBalName:'Vómito',hydBalType:'EG',outputQuantity:-80};
  deps.readJson.mockResolvedValueOnce({status:200,data:[{...vomit,observation:'texto libre'}]});
  const read = await fetchFluidBalance({...ask,lookbackDays:8});
  expect(read).toEqual({censusDate:'2026-03-12',windowStartIsoDay:'2026-03-04',entries:[vomit]});
  expect(deps.authorize).toHaveBeenLastCalledWith(web,'1');
  const [{path}] = deps.readJson.mock.calls[0];
  expect(deps.readJson).toHaveBeenCalledTimes(1);
  expect(path).toContain('dateTimeFrom=2026-03-04T00%3A00%3A00&dateTimeTo=2026-03-13T23%3A59%3A59');
  // Without a period the window stays the padded day the evolution editor already reads.
  deps.readJson.mockResolvedValueOnce({status:204});
  expect((await fetchFluidBalance(ask)).windowStartIsoDay).toBe('2026-03-11');
});
