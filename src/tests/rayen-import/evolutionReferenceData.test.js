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
  for (const bad of [{inputQuantity:55},{regDatetime:'2026-03-12T14:00'},{inputQuantity:''},{hydBalType:'?'}]) {
    expect(balance([input,output,{...input,...bad}],end)).toBeNull();
  }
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
