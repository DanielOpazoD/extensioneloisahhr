import { it, expect, vi, afterEach } from 'vitest';
import '../../../extension/contratos/eloisa-map-main.js';
import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/salud/hhr-summary-read-main.js';
import '../../../extension/salud/hhr-eloisa-net-optimizer-main.js';

const base = 'https://fichamedicoback.rayensalud.cl/api/encounter/entrySummary/';
const url = base + 'alertEntry/7/2/20';
const init = {headers:{Authorization:'HSP demo'}};
const ok = () => Response.json({ok:true});
const fail = () => new Response(null,{status:503});
function setup() {
  vi.useFakeTimers();
  const loc = {origin:'https://fichamedico.rayensalud.cl', pathname:'/dashboard/encounter-list/7'};
  const fetch = vi.fn(async () => ok());
  const opt = globalThis.HhrEloisaNetOptimizer.createOptimizer({nativeFetch:fetch,getLocation:()=>loc});
  return {fetch,opt,loc};
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shares one retry, isolates cancelled readers and keeps both response streams readable',async () => {
  const {fetch,opt} = setup();
  fetch.mockResolvedValueOnce(fail());
  const cancel = new AbortController();
  const a = opt.fetch(url,init), b = opt.fetch(url,init);
  const c = opt.fetch(url,{...init, signal:cancel.signal});
  cancel.abort();
  await expect(c).rejects.toMatchObject({name:'AbortError'});
  await vi.advanceTimersByTimeAsync(700);
  expect(await (await a).json()).toEqual(await (await b).json());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(opt.stats()).toMatchObject({retries:1,recovered:1,inFlight:0});
});

it.each(['route','session','write','off'])('stops recovery across a change of %s',async change => {
  const {fetch,opt,loc} = setup();
  fetch.mockResolvedValueOnce(fail());
  const pending = opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(100);
  if (change==='route') loc.pathname='/dashboard/encounter-list/8';
  if (change==='session') await opt.fetch(url,{headers:{Authorization:'HSP other'}});
  if (change==='write') await opt.fetch(url,{...init,method:'POST'});
  if (change==='off') opt.clear();
  await vi.advanceTimersByTimeAsync(700);
  expect((await pending).status).toBe(503);
  expect(opt.stats().retries).toBe(0);
});

it('does not reuse a read started before a write, and never retries that write',async () => {
  const {fetch,opt} = setup();
  let done;
  fetch.mockImplementationOnce(()=>new Promise(resolve=>{ done=resolve; })).mockResolvedValueOnce(fail());
  const a = opt.fetch(url,init);
  expect((await opt.fetch(url,{...init,method:'POST'})).status).toBe(503);
  const b = opt.fetch(url,init);
  done(Response.json({old:true}));
  expect(await (await a).json()).toEqual({old:true});
  expect(await (await b).json()).toEqual({ok:true});
  expect(fetch).toHaveBeenCalledTimes(3);
});

it.each([400,401,403,404,429,500,503])('respects permanent errors and server backoff %s', async status => {
  const {fetch,opt} = setup();
  fetch.mockResolvedValueOnce(new Response(null,{status, headers:status===503?{'Retry-After':'60'}:{}}));
  const pending=opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(1000);
  expect((await pending).status).toBe(status);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('aborts a hung GET before its one recovery attempt',async () => {
  const {fetch,opt} = setup();
  fetch.mockImplementationOnce((_,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))));
  const pending=opt.fetch(base+'encounterFormEntry/7/2/VITAL_SIGNS/20',init);
  await vi.advanceTimersByTimeAsync(13000);
  expect((await pending).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('waits for reconnection and retries once even if the network fails again',async () => {
  const {fetch,opt} = setup();
  const events = new EventTarget();
  vi.stubGlobal('navigator',{onLine:false});
  vi.stubGlobal('addEventListener',events.addEventListener.bind(events));
  vi.stubGlobal('removeEventListener',events.removeEventListener.bind(events));
  fetch.mockRejectedValue(new TypeError('Failed to fetch'));
  const pending=opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(2000);
  expect(fetch).toHaveBeenCalledTimes(1);
  navigator.onLine=true;
  events.dispatchEvent(new Event('online'));
  const failed = expect(pending).rejects.toThrow('Failed to fetch');
  await vi.advanceTimersByTimeAsync(300);
  await failed;
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('rejects a late summary response after leaving the episode', async () => {
  const {opt,loc}=setup();
  const pending=opt.fetch(url,init);
  loc.pathname='/dashboard/encounter-list/8';
  await expect(pending).rejects.toMatchObject({name:'AbortError'});
});

it.each([1,2])('honours a short Retry-After of %i seconds once for shared summary reads', async seconds => {
  const {fetch,opt} = setup();
  const busy = () => new Response(null,{status:503,headers:{'Retry-After':String(seconds)}});
  fetch.mockResolvedValueOnce(busy()).mockResolvedValueOnce(busy());
  const first = opt.fetch(url,init), second = opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(seconds*1000 - 1);
  expect(fetch).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect((await first).status).toBe(503);
  expect((await second).status).toBe(503);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each(['3','0','unknown','Wed, 21 Oct 2037 07:28:00 GMT'])('leaves other server backoffs untouched (%s)', async hint => {
  const {fetch,opt} = setup();
  fetch.mockResolvedValueOnce(new Response(null,{status:503,headers:{'Retry-After':hint}}));
  expect((await opt.fetch(url,init)).status).toBe(503);
  expect(fetch).toHaveBeenCalledOnce();
});

it('does not repeat a delayed read after switching charts during Retry-After', async () => {
  const {fetch,opt,loc} = setup();
  fetch.mockResolvedValueOnce(new Response(null,{status:503,headers:{'Retry-After':'2'}}));
  const pending = opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(1200);
  loc.pathname = '/dashboard/encounter-list/8';
  await vi.advanceTimersByTimeAsync(1000);
  expect((await pending).status).toBe(503);
  expect(fetch).toHaveBeenCalledOnce();
});

it('aborts on episode departure and allows an immediate return without sharing the cancelled read',async () => {
  const nav = new EventTarget();
  vi.stubGlobal('navigation',nav);
  const off = vi.spyOn(nav,'removeEventListener');
  const {fetch,opt,loc} = setup();
  let active;
  fetch.mockImplementationOnce((_,{signal})=>new Promise((resolve,reject)=>{
    active = signal;
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  const previous = opt.fetch(url,init);
  nav.dispatchEvent(new Event('currententrychange'));
  expect(active.aborted).toBe(false);
  const path = loc.pathname;
  loc.pathname='/dashboard/encounter-list/8';
  nav.dispatchEvent(new Event('currententrychange'));
  expect(active.aborted).toBe(true);
  loc.pathname=path;
  const next=opt.fetch(url,init);
  await expect(previous).rejects.toMatchObject({name:'AbortError'});
  expect((await next).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(off).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores a slow transport that resolves after a newer read of the same episode', async () => {
  const {fetch,opt,loc} = setup();
  const navigation = new EventTarget();
  vi.stubGlobal('navigation',navigation);
  let finish;
  fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const slow = opt.fetch(url,init);
  const original = loc.pathname;
  loc.pathname = '/dashboard/encounter-list/8';
  navigation.dispatchEvent(new Event('currententrychange'));
  loc.pathname = original;
  navigation.dispatchEvent(new Event('currententrychange'));
  const fresh = await opt.fetch(url,init);
  finish(Response.json({obsolete:true}));
  await expect(slow).rejects.toMatchObject({name:'AbortError'});
  expect(await fresh.json()).toEqual({ok:true});
  expect(opt.stats()).toMatchObject({inFlight:0,retries:0});
  expect(vi.getTimerCount()).toBe(0);
});

it('drops a shared offline recovery when the user moves to a different summary', async () => {
  const {fetch,opt,loc} = setup();
  const nav = new EventTarget(), network = new EventTarget();
  vi.stubGlobal('navigation',nav);
  vi.stubGlobal('navigator',{onLine:false});
  vi.stubGlobal('addEventListener',network.addEventListener.bind(network));
  vi.stubGlobal('removeEventListener',network.removeEventListener.bind(network));
  fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  const old = Promise.allSettled([opt.fetch(url,init),opt.fetch(url,init)]);
  await vi.advanceTimersByTimeAsync(800);
  loc.pathname = '/dashboard/encounter-list/8';
  nav.dispatchEvent(new Event('currententrychange'));
  navigator.onLine = true;
  network.dispatchEvent(new Event('online'));
  network.dispatchEvent(new Event('online'));
  for (const result of await old) expect(result.status).toBe('rejected');
  expect((await opt.fetch(url.replace('/7/','/8/'),init)).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(opt.stats()).toMatchObject({inFlight:0,retries:0});
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  'vitalSignEntry/7/2/VITAL_SIGN_ENTRY/20', 'physicalExamEntry/7/2/0/20', 'operationTheaterRequestEntry/7/20',
  'medicationDilutionRequestEntry/7/2/20', 'alternativeMedicationRequestEntry/7/true/2/20',
  'alternativeMedicationRequestEntry/7/false/2/20', 'procedureEntry/7/2/20', 'referralRequestEntry/7/2/20',
  'ramEntry/7/2/20', 'allergyEntry/7/2/20', 'adverseEventEntry/7/2/20',
  'shiftChangeObservationEntry/7/20', 'invasiveDeviceEntry/7/2/20', 'encounterFormEntry/7/1/0/20',
  'inputOutputHydricBalanceEntry/7/2/20?dateTimeFrom=2026-01-01T00%3A00%3A00&dateTimeTo=2026-01-02T23%3A59%3A59&type=&itemId=',
])('recovers a stalled summary GET after a write without resending the write (%s)',async path => {
  const {fetch,opt} = setup();
  await opt.fetch(url,{...init,method:'POST'});
  fetch.mockImplementationOnce((_,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))));
  const a = opt.fetch(base+path,init), b = opt.fetch(base+path,init);
  await vi.advanceTimersByTimeAsync(13000);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls.slice(1).map(([request])=>[request.method,request.url])).toEqual([
    ['GET',base+path],['GET',base+path],
  ]);
  expect(await (await a).json()).toEqual(await (await b).json());
  expect(opt.stats()).toMatchObject({retries:1,recovered:1,inFlight:0});
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['invasiveDeviceEntry/8/2/20','encounterFormEntry/7/2/OTHER/20',
  'vitalSignEntry/8/2/VITAL_SIGN_ENTRY/20', 'vitalSignEntry/7/2/OTHER/20', 'physicalExamEntry/7/2/0/20/save',
  'alternativeMedicationRequestEntry/7/unknown/2/20', 'medicationDilutionRequestEntry/7/2/20?other=1',
  'inputOutputHydricBalanceEntry/7/2/20?type=other','shiftChangeObservationEntry/7/20?other=1',
])('leaves unrelated requests alone (%s)',async path => {
  const {fetch,opt} = setup();
  fetch.mockResolvedValueOnce(fail());
  const pending=opt.fetch(base+path,init);
  await vi.advanceTimersByTimeAsync(13000);
  expect((await pending).status).toBe(503);
  expect(fetch).toHaveBeenCalledOnce();
});

it.each(['ok','rejected','offline'])('isolates the refresh from reads started during a write (%s)', async result => {
  const {fetch,opt} = setup();
  const write = Promise.withResolvers(), read = Promise.withResolvers();
  fetch.mockReturnValueOnce(write.promise).mockReturnValueOnce(read.promise);
  const saving = opt.fetch(url,{...init,method:'POST'});
  const prior = opt.fetch(url,init);
  if (result === 'offline') {
    write.reject(new TypeError('Failed to fetch'));
    await expect(saving).rejects.toThrow('Failed to fetch');
  } else {
    write.resolve(result === 'ok' ? ok() : fail());
    expect((await saving).ok).toBe(result === 'ok');
  }
  const fresh = opt.fetch(url,init), shared = opt.fetch(url,init);
  read.resolve(Response.json({old:true}));
  expect(await (await prior).json()).toEqual({old:true});
  for (const response of [fresh,shared]) expect(await (await response).json()).toEqual({ok:true});
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(opt.stats()).toMatchObject({inFlight:0,writesInvalidated:1,retries:0});
});

it('starts a shared recovery before the 12s reload prompt and gives the retry its full deadline', async () => {
  const {fetch,opt} = setup();
  const hang = (_, {signal}) => new Promise((_,reject) => signal.addEventListener('abort',()=>reject(signal.reason)));
  fetch.mockImplementationOnce(hang).mockImplementationOnce(hang);
  const pending = Promise.allSettled([opt.fetch(url,init), opt.fetch(url,init)]);
  await vi.advanceTimersByTimeAsync(8999);
  expect(fetch).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(601);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(11000);
  expect(opt.stats()).toMatchObject({inFlight:1,retries:1});
  await vi.advanceTimersByTimeAsync(1000);
  for (const res of await pending) expect(res.reason.name).toBe('TimeoutError');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

function networkEvents(online) {
  const events = new EventTarget();
  vi.stubGlobal('navigator',{onLine:online});
  vi.stubGlobal('addEventListener',events.addEventListener.bind(events));
  vi.stubGlobal('removeEventListener',events.removeEventListener.bind(events));
  return () => { navigator.onLine=true; events.dispatchEvent(new Event('online')); };
}

it.each([null,'2'])('survives disconnect during retry delay (%s) with one shared retry',async hint => {
  const {fetch,opt}=setup(), reconnect=networkEvents(true);
  fetch.mockResolvedValueOnce(new Response(null,{status:503,headers:hint?{'Retry-After':hint}:{}}));
  const first=opt.fetch(url,init), second=opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(100);
  navigator.onLine=false;
  await vi.advanceTimersByTimeAsync(2100);
  expect(fetch).toHaveBeenCalledOnce();
  expect(opt.stats().inFlight).toBe(1);
  reconnect();
  reconnect();
  await vi.advanceTimersByTimeAsync(300);
  for (const result of await Promise.all([first,second])) expect(result.ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('spreads independent retries on reconnect', async () => {
  const {fetch,opt}=setup(), reconnect=networkEvents(false);
  const random=vi.spyOn(Math,'random').mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);
  try {
    fetch.mockResolvedValueOnce(fail()).mockResolvedValueOnce(fail());
    const both=Promise.all([opt.fetch(url,init),opt.fetch(base+'ramEntry/7/2/20',init)]);
    await vi.advanceTimersByTimeAsync(500);
    reconnect();
    await vi.advanceTimersByTimeAsync(130);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(200);
    expect((await both).every(r=>r.ok)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  } finally { random.mockRestore(); }
});

it.each(['write','clear','session'])('detaches a pending offline wait immediately on %s',async action=>{
  const {fetch,opt}=setup(), reconnect=networkEvents(false);
  fetch.mockResolvedValueOnce(fail());
  const old=opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(20);
  if (action==='write') await opt.fetch(url,{...init,method:'POST'});
  if (action==='clear') opt.clear();
  if (action==='session') await opt.fetch(url,{headers:{Authorization:'HSP another'}});
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
  reconnect();
  expect((await old).status).toBe(503);
  expect(opt.stats().retries).toBe(0);
});

it('bounds offline time after a lost connection during Retry-After',async()=>{
  const {fetch,opt}=setup();
  networkEvents(true);
  fetch.mockResolvedValueOnce(new Response(null,{status:503,headers:{'Retry-After':'2'}}));
  const old=opt.fetch(url,init);
  await vi.advanceTimersByTimeAsync(1000);
  navigator.onLine=false;
  await vi.advanceTimersByTimeAsync(10999);
  expect(opt.stats().inFlight).toBe(1);
  await vi.advanceTimersByTimeAsync(1);
  expect((await old).status).toBe(503);
  expect(fetch).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not extend the offline budget on a last-second reconnection',async()=>{
  const {fetch,opt}=setup(), reconnect=networkEvents(false);
  const random=vi.spyOn(Math,'random').mockReturnValue(0.8);
  try {
    fetch.mockResolvedValueOnce(fail());
    const old=opt.fetch(url,init);
    await vi.advanceTimersByTimeAsync(11980);
    reconnect();
    await vi.advanceTimersByTimeAsync(20);
    expect((await old).status).toBe(503);
    expect(fetch).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally { random.mockRestore(); }
});

const warmUrl = 'https://fichamedicoback.rayensalud.cl/api/encounter/patientHeaderData/7/false';
it('detaches a promoted warm request on write', async()=>{
  const {opt,fetch}=setup();
  await opt.fetch(warmUrl,init);
  const d=Promise.withResolvers();
  fetch.mockReturnValueOnce(d.promise);
  expect(opt.warm(warmUrl,{tag:'7'})).toBe(true);
  const r1=opt.fetch(warmUrl,init);
  await opt.fetch(warmUrl,{...init,method:'POST'});
  const r2=opt.fetch(warmUrl,init);
  d.resolve(Response.json('first'));
  expect(await (await r1).json()).toBe('first');
  expect(await (await r2).json()).toEqual({ok:true});
  expect(fetch).toHaveBeenCalledTimes(4);
});
it.each(['write','clear'])('aborts a running retry after %s', async(reason)=>{
  const {opt,fetch}=setup();
  const d=Promise.withResolvers();
  let active;
  fetch.mockResolvedValueOnce(fail()).mockImplementationOnce((request,{signal})=>{
    active=signal;
    signal.addEventListener('abort',()=>d.reject(signal.reason),{once:true});
    return d.promise;
  });
  const outcome=opt.fetch(url,init).then(()=> 'ok',e=>e.name);
  await vi.advanceTimersByTimeAsync(700);
  expect(active.aborted).toBe(false);
  if(reason==='write')await opt.fetch(url,{...init,method:'POST'});else opt.clear();
  const stopped=active.aborted;
  d.resolve(ok());
  expect(await outcome).toBe('AbortError');
  expect(stopped).toBe(true);
});

const other = {headers:{Authorization:'HSP other'}};
async function pendingBody() {
  const ctx = setup();
  const {opt,fetch} = ctx;
  await opt.fetch(warmUrl,init);
  const body = Promise.withResolvers();
  fetch.mockResolvedValueOnce(Object.assign(ok(),{text:()=>body.promise}));
  expect(opt.warm(warmUrl,{tag:'7'})).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(opt.stats().warmEntries).toBe(1);
  return {...ctx,body};
}

it('shares a pending body and cancels individual callers without consuming a hit twice',async()=>{
  const {opt,body,fetch} = await pendingBody();
  const ac = new AbortController();
  const first = opt.fetch(warmUrl,{...init,signal:ac.signal});
  const second = opt.fetch(warmUrl,init);
  ac.abort();
  await expect(first).rejects.toMatchObject({name:'AbortError'});
  body.resolve('"warm"');
  expect(await (await second).json()).toBe('warm');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(opt.stats()).toMatchObject({warmedHits:1,inFlight:0,warmEntries:0});
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['session','route','clear'])('discards a claimed body on %s before it can replay',async change=>{
  const {opt,body,fetch,loc} = await pendingBody();
  const outcome = opt.fetch(warmUrl,init).catch(e=>e.name);
  if(change==='session') await opt.fetch(warmUrl,other);
  if(change==='route') loc.pathname='/dashboard/encounter-list/8';
  if(change==='clear') opt.clear();
  const count = fetch.mock.calls.length;
  if(change==='session') body.reject(new TypeError('Failed to fetch'));
  else body.resolve('"old"');
  expect(await outcome).toBe('AbortError');
  expect(fetch).toHaveBeenCalledTimes(count);
  expect(opt.stats()).toMatchObject({warmedHits:0,inFlight:0});
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['write','return'])('falls back to a fresh live GET instead of aborting a claimed body on %s (DEC-218)',async change=>{
  const {opt,body,fetch} = await pendingBody();
  const reader = opt.fetch(warmUrl,init);
  if(change==='return') {opt.clearWarm('8');opt.clearWarm('7');}
  if(change==='write') await opt.fetch(warmUrl,{...init,method:'POST'});
  body.resolve('"stale"');
  expect(await (await reader).json()).toEqual({ok:true});
  expect(opt.stats()).toMatchObject({warmedHits:0,warmFallbacks:1,inFlight:0});
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['timeout','failure'])('replaces a pending warm body once on %s with a normal GET event',async reason=>{
  const {opt,body,fetch} = await pendingBody();
  const events = [];
  opt.onRequestEvent(event=>{if(event.phase==='ok')events.push(event);});
  await vi.advanceTimersByTimeAsync(5000);
  const a = opt.fetch(warmUrl,init), b = opt.fetch(warmUrl,init);
  if(reason==='failure') body.reject(new TypeError('Failed to fetch'));
  await vi.advanceTimersByTimeAsync(reason==='timeout' ? 1000 : 0);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(await (await a).json()).toEqual({ok:true});
  expect(await (await b).json()).toEqual({ok:true});
  expect(events).toHaveLength(1);
  expect(events[0].fromWarm).toBe(false);
  body.resolve('"late"');
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['clear','return'])('rejects the initial summary response from a previous session after %s',async change=>{
  const {opt,fetch} = setup();
  const d = Promise.withResolvers();
  fetch.mockReturnValueOnce(d.promise);
  const prior = opt.fetch(url,init);
  if(change==='clear') opt.clear();
  else {await opt.fetch(url,other);await opt.fetch(url,init);}
  d.resolve(ok());
  await expect(prior).rejects.toMatchObject({name:'AbortError'});
});

it.each([401,403])('a late %s cannot detach the next session’s readers',async status=>{
  const {opt,fetch} = setup();
  const write = Promise.withResolvers(), fresh = Promise.withResolvers();
  fetch.mockReturnValueOnce(write.promise).mockReturnValueOnce(fresh.promise);
  const prior = opt.fetch(url,{...init,method:'POST'});
  const a = opt.fetch(url,other);
  write.resolve(new Response(null,{status}));
  expect((await prior).status).toBe(status);
  const b = opt.fetch(url,other);
  fresh.resolve(ok());
  await Promise.all([a,b]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('informa una espera vencida por lectura compartida, sin otro intento al volver la red', async () => {
  const {fetch,opt}=setup(), reconnect=networkEvents(false);
  const seen=[];
  const collect=event=>seen.push(event.detail);
  document.addEventListener('hhr:summary-expired',collect);
  try {
    fetch.mockResolvedValueOnce(fail());
    const both=Promise.all([opt.fetch(url,init),opt.fetch(url,init)]);
    await vi.advanceTimersByTimeAsync(14000);
    reconnect();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await both).map(r=>r.status)).toEqual([503,503]);
    expect(seen).toEqual([undefined]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally { document.removeEventListener('hhr:summary-expired',collect); }
});

it.each([
  'encounter/patientHeaderData/7/false',
  'encounter/dischargeStatus/7',
  'encounter/7/isolationEncounter/1/getAll',
  'encounter/lastEncounterEvent/7',
  'encounter/hospitalAdmissionOrder/getEstimatedDischarge/7',
  'facility/1342/patient/getPatientMedicalProblem?encId=7',
  'carePlanAssignedCare/7?page=0&limit=100&showAll=false',
  'carePlanMedication/7?isSuspended=false&limit=14&page=1',
  'carePlanProcedure/7',
  'carePlanFreeIndication/7',
  'encounter/7/getPatientEncounterHistoryReportServer/false/0/0/-14',
  'encounter/RolesHistoryEntry/7/7',
  'encounter/categoryEntryListHistory/7/7',
])('recovers transient 503 once on read-only header, care plan, and history GETs (%s)', async apiPath => {
  const {fetch,opt} = setup();
  const target = 'https://fichamedicoback.rayensalud.cl/api/' + apiPath;
  fetch.mockResolvedValueOnce(fail());
  const pending = opt.fetch(target, init);
  await vi.advanceTimersByTimeAsync(700);
  expect((await pending).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(opt.stats()).toMatchObject({ retries: 1, recovered: 1, inFlight: 0 });
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  'encounter/sync/7',
  'encounter/patientHeaderData/8/false',
  'carePlanMedication/7?other=1',
  'carePlanMedication/7/save',
  'encounter/8/getPatientEncounterHistoryReportServer/false/0/0/-14',
])('never retries sync, foreign-episode, or unallowlisted care-plan/history paths (%s)', async apiPath => {
  const {fetch,opt} = setup();
  const target = 'https://fichamedicoback.rayensalud.cl/api/' + apiPath;
  fetch.mockResolvedValueOnce(fail());
  const pending = opt.fetch(target, init);
  await vi.advanceTimersByTimeAsync(13000);
  expect((await pending).status).toBe(503);
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([
  ['/dashboard/encounter-list', 'encounter/list/filter?facilityId=10&filterType=ASSIGNED'],
  ['/dashboard/encounter-list-nurse', 'encounter/noveltyNurseList/10'],
  ['/dashboard/encounter-list-nurse', 'encounter/recoveredNurseList/10'],
])('recupera una sola vez 503 transitorio en listas de trabajo solo en su ruta activa (DEC-187: %s)', async (route, apiPath) => {
  const {fetch,opt,loc} = setup();
  const target = 'https://fichamedicoback.rayensalud.cl/api/' + apiPath;
  // Fuera de la ruta correspondiente no reintenta.
  loc.pathname = '/dashboard/encounter-list/7';
  fetch.mockResolvedValueOnce(fail());
  expect((await opt.fetch(target, init)).status).toBe(503);
  expect(fetch).toHaveBeenCalledTimes(1);

  // En su ruta de lista recupera una vez y se detiene al salir de la lista.
  loc.pathname = route;
  fetch.mockResolvedValueOnce(fail());
  const recovered = opt.fetch(target, init);
  await vi.advanceTimersByTimeAsync(700);
  expect((await recovered).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(opt.stats()).toMatchObject({ retries: 1, recovered: 1, inFlight: 0 });
});

it.each([
  'freeIndicationEntry/7/2/20',
  'freeIndicationEntry/7/false/2/20',
  'freeIndicationEntry/7/20',
  'medicationRequestEntry/7/false/2/20',
  'noPharmaEntry/7/2/20',
])('recupera 503 transitorio en Indicaciones libres, Fármacos con filtro de suspendidos y no farmacológicos (DEC-203: %s)', async path => {
  const {fetch,opt} = setup();
  fetch.mockResolvedValueOnce(fail());
  const pending = opt.fetch(base + path, init);
  await vi.advanceTimersByTimeAsync(700);
  expect((await pending).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(opt.stats()).toMatchObject({ retries: 1, recovered: 1, inFlight: 0 });
  expect(vi.getTimerCount()).toBe(0);
});

it('protege lecturas reales pre-commit del episodio destino en transición SPA sin tocar episodios ajenos (DEC-203)', async () => {
  const {fetch,opt,loc} = setup(); // loc.pathname === '/dashboard/encounter-list/7'
  opt.armSyncGate('8');

  // Una lectura real de cabecera para el destino 8 iniciada antes del commit de pathname SÍ recupera un 503.
  const header8 = 'https://fichamedicoback.rayensalud.cl/api/encounter/patientHeaderData/8/false';
  fetch.mockResolvedValueOnce(fail());
  const pending8 = opt.fetch(header8, init);
  loc.pathname = '/dashboard/encounter-list/8';
  await vi.advanceTimersByTimeAsync(700);
  expect((await pending8).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(opt.stats()).toMatchObject({ retries: 1, recovered: 1 });

  // Una lectura ajena de otro episodio (9) sin transición armada NO se reintenta.
  fetch.mockResolvedValueOnce(fail());
  const foreign9 = opt.fetch('https://fichamedicoback.rayensalud.cl/api/encounter/patientHeaderData/9/false', init);
  await vi.advanceTimersByTimeAsync(13000);
  expect((await foreign9).status).toBe(503);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});
