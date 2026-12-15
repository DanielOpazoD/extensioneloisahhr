import { expect, it, vi } from 'vitest';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/syslab/lab-result-parser.js';
import '../../../extension/syslab/lab-viewer.js';
import '../../../extension/syslab/episode-labs.js';
import '../../../extension/syslab/syslab-runtime.js';

const { create, professional } = globalThis.HhrEpisodeLabs;
const info = { identityVerified: true, professionalRun: '11111111', facId: '1', practitionerId: '2' };
const tab = { id: 4, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42' };
const sender = { tab, frameId: 0 };
const run = '22222222-2';
function fixture() {
  const deps = {
    chrome: { tabs: { get: async () => tab } }, authorize: async () => true,
    encounterOf: url => url.split('/').at(-1), resolveSession: vi.fn(async () => ({ info })),
    getContext: vi.fn(async () => ({ patientId: '3', patient: { run }, admissionDatetime: '2026-01-08T01:30:00Z' })),
    gateway: { access: vi.fn(async () => ({ deviceId: 'linked' })), send: vi.fn(async data => ({ reports: data.reports || [] })) },
    syslab: {
      listedExam: vi.fn(async () => ({ exam: { id: '7', date: '31/12/2025', time: '' } })),
      currentSession: vi.fn(async () => ({ connected: true, networkVerified: true })),
      search: vi.fn(async () => ({ rutBody: '22222222', batchId: 'demo', exams: [{ id: 'example', date: '01/01/2026' }] })),
      details: vi.fn(async () => ({ analysis: { reports: [{
        examId: 'example', label: '01/01/2026', timestamp: 1767225600000,
        findings: ['Sangre','Orina'].map(section => ({ section, analysis: 'Sodio', unit: 'mmol/L', result: '< 100' })),
      }] } })),
    },
  };
  return { ...deps, handle: create(deps) };
}
const sync = { encId: '42', action: 'sync' };

it('matches the staff login and uploads only verified text from the current episode', async () => {
  const { handle, gateway, syslab } = fixture();
  expect(professional('11.111.111-1')).toBe('11111111-1');
  expect(professional('11111111-2')).toBe('');
  const data = await handle({ ...sync, reports: ['fake'] }, sender);
  expect(gateway.access).toHaveBeenCalledWith('11111111-1');
  expect(syslab.search).toHaveBeenCalledWith(expect.objectContaining({ rutBody: '22222222' }), undefined);
  expect(data.reports[0].values).toEqual([['Sangre','Sodio','mmol/L','< 100']]);
  expect(JSON.stringify(gateway.send.mock.calls)).not.toMatch(/example|22222222|fake/);
});

it('rejects a different tab episode, a changed professional and a mismatched Syslab batch', async () => {
  const { handle, resolveSession, gateway, syslab } = fixture();
  expect((await handle({ ...sync, encId: '43' }, sender)).error).toBeTruthy();
  syslab.search.mockResolvedValueOnce({ rutBody: '33333333' });
  expect((await handle(sync, sender)).error).toBeTruthy();
  resolveSession.mockResolvedValueOnce({ info }).mockResolvedValueOnce({ info: { ...info, professionalRun: '33333333' } });
  expect((await handle(sync, sender)).error).toBeTruthy();
  expect(gateway.send).not.toHaveBeenCalled();
});

it('never uses a different staff registration on a shared PC', async () => {
  const { handle, gateway, syslab } = fixture();
  gateway.access.mockResolvedValueOnce(null);
  expect(await handle(sync, sender)).toEqual({ link: true });
  expect(syslab.search).not.toHaveBeenCalled();
  expect(gateway.send).not.toHaveBeenCalled();
});

it('uses the entire seventh island day for the viewer, sync and previously stored reports', async () => {
  const { handle, syslab, gateway } = fixture();
  // At 01:30 UTC the local admission day is Jan 7, so Dec 31 is included.
  const exams = ['01/01/2026','31/12/2025','30/12/2025','31/11/2025',''].map((date, id) => ({ id: String(id), date }));
  syslab.search.mockResolvedValue({ rutBody:'22222222', batchId:'demo', exams });
  expect((await handle({ ...sync, action:'search' }, sender)).exams).toEqual(exams.slice(0,2));
  const reports = exams.map(({ date }) => ({ label: date + ' 00:00:01' }));
  gateway.send.mockResolvedValue({ reports });
  for (const action of ['sync','read','select']) {
    expect((await handle({ ...sync, action }, sender)).reports).toEqual(reports.slice(0,2));
  }
  expect(syslab.details).toHaveBeenCalledWith(expect.objectContaining({ examIds:['0','1'] }));
});

it('stops before querying when admission cannot be verified', async () => {
  const { handle, getContext, syslab, gateway } = fixture();
  for (const admissionDatetime of ['', '2026-02-31', 'unknown']) {
    getContext.mockResolvedValue({ patientId:'3', patient:{ run }, admissionDatetime });
    expect((await handle(sync, sender)).error).toMatch(/fecha de ingreso/);
  }
  expect(syslab.search).not.toHaveBeenCalled();
  expect(gateway.send).not.toHaveBeenCalled();
});

it('reads more than six reports in bounded groups and skips pending orders', async () => {
  const { handle, syslab, gateway } = fixture();
  const exams = Array.from({ length: 52 }, (_,id) => ({ id:String(id), date:'03/01/2026' }));
  syslab.search.mockResolvedValue({ rutBody:'22222222', batchId:'demo', exams });
  syslab.details.mockImplementation(async ({ examIds }) => ({
    analysis:{ reports:examIds.filter(id => id !== '0').map(id => ({
      examId:id, label:'03/01/2026', timestamp:1767500000000 - Number(id),
      findings:[{ section:'Sangre', analysis:'Sodio', unit:'mmol/L', result:'138' }],
    })) },
  }));
  await handle(sync, sender);
  expect(syslab.details.mock.calls.map(([d]) => d.examIds.length)).toEqual([24,24,4]);
  expect(gateway.send.mock.calls.map(([d]) => d.reports.length)).toEqual([24,24]);
  expect(new Set(gateway.send.mock.calls.flatMap(([d]) => d.reports.map(row => row.id))).size).toBe(48);
});

it('only returns a PDF for the same patient, admission window, tab and professional', async () => {
  const { handle, syslab, gateway, resolveSession } = fixture();
  const request = { encId:'42', action:'pdf', batchId:'demo', examId:'7' };
  syslab.readPdf = vi.fn(async (params, accepts) => {
    expect(params).toEqual({ batchId:'demo', examId:'7', sender });
    expect(accepts('22222222','31/12/2025')).toBe(true);
    expect(accepts('22222222','30/12/2025')).toBe(false);
    expect(accepts('33333333','01/01/2026')).toBe(false);
    return { pdfBase64:'demo', rutDisplay:'not returned' };
  });
  expect((await handle({ ...request, encId:'43' }, sender)).error).toBeTruthy();
  expect(syslab.readPdf).not.toHaveBeenCalled();
  expect(await handle(request, sender)).toEqual({ pdfBase64:'demo' });
  resolveSession.mockResolvedValueOnce({ info }).mockResolvedValueOnce({ info:{ ...info, practitionerId:'5' } });
  const stale = await handle(request, sender);
  expect(stale.error).toBeTruthy();
  expect(stale.pdfBase64).toBeUndefined();
  expect(gateway.send).not.toHaveBeenCalled();
});

it('checks the saved Syslab batch and the actual PDF before returning bytes without a print job', async () => {
  const { handle, syslab } = fixture();
  const request = { encId:'42', action:'pdf', batchId:'22222222-2222-4222-8222-222222222222', examId:'7' };
  const exam = { id:'7', date:'31/12/2025' };
  const batch = { exams:[exam], rutBody:'22222222', senderTabId:tab.id, createdAt:Date.now(), linksByExamId:{ 7:'demo' } };
  const session = { get:async key => ({ [key]:batch }), set:vi.fn() };
  const tabs = { create:vi.fn() };
  const validate = vi.fn().mockResolvedValueOnce({ rutBody:'33333333', pdfBase64:'wrong' })
    .mockResolvedValueOnce({ rutBody:batch.rutBody, pdfBase64:'demo' });
  syslab.readPdf = globalThis.HhrSyslabRuntime.create({
    chrome:{ storage:{ session }, tabs }, offscreenCoordinator:{ request:vi.fn() }, labViewer:globalThis.HhrLabViewer,
    syslabSessionTransport:{ create:() => ({ resolve:async () => ({ status:{} }), sendWithVisibleFallback:validate }) },
    syslabPdfBundle:{ download:vi.fn(), buildFilename:vi.fn(), createHandler:vi.fn() }, withTimeout:vi.fn(),
  }).readPdf;
  expect((await handle(request, { ...sender, tab:{ ...tab, id:77 } })).error).toBeTruthy();
  exam.date = '30/12/2025';
  expect((await handle(request, sender)).error).toBeTruthy();
  exam.date = '31/12/2025';
  expect(validate).not.toHaveBeenCalled();
  expect((await handle(request, sender)).error).toBeTruthy();
  expect(await handle(request, sender)).toEqual({ pdfBase64:'demo' });
  expect(tabs.create).not.toHaveBeenCalled();
  expect(session.set).not.toHaveBeenCalled();
});

const remoteBatch = {
  jobId:'job-1',
  exams:[
    { id:'71', date:'02/01/2026', time:'10:30:00' },
    { id:'70', date:'01/01/2026', time:'08:30:00' },
    { id:'69', date:'31/12/2025', time:'00:00:00' },
  ],
};
const finding = { section:'Sangre', analysis:'Sodio', unit:'mmol/L', result:'138' };
const page = {
  jobId:remoteBatch.jobId, total:3, nextOffset:null, omittedIndices:[1],
  rows:[{ index:2, findings:[finding] }, { index:0, findings:[{ ...finding, result:'< 135' }] }],
};
function remoteFixture() {
  const deps = fixture();
  deps.syslab.currentSession.mockResolvedValue({ connected:true, networkVerified:false });
  deps.gateway.send.mockResolvedValueOnce(remoteBatch);
  return deps;
}

it('requires a fresh local probe and never repeats a negative or unsafe local result remotely', async () => {
  for (const batch of [{ rutBody:'22222222', exams:[] }, { rutBody:'99999999' }, { error:'No verification' }]) {
    const { syslab, handle, gateway } = fixture();
    syslab.search.mockResolvedValueOnce(batch);
    expect((await handle(sync,sender)).error).toBeTruthy();
    expect(syslab.currentSession).toHaveBeenCalledWith({ verifyNetwork:true });
    expect(gateway.send).not.toHaveBeenCalled();
  }
});

it('uses the HHR queue on an unverified LAN and sends only verified report text back to the episode', async () => {
  const { handle, gateway, syslab } = remoteFixture();
  gateway.send.mockResolvedValueOnce({ ...page, rows:page.rows.slice(1), nextOffset:2 })
    .mockResolvedValueOnce({ ...page, rows:page.rows.slice(0,1), omittedIndices:[] });
  const response = await handle({ ...sync, patientRun:'33333333-3', admission:'1999-01-01', jobId:'fake' }, sender);
  expect(syslab.search).not.toHaveBeenCalled();
  expect(syslab.details).not.toHaveBeenCalled();
  const calls = gateway.send.mock.calls.map(([d]) => d);
  const { episode } = calls[0];
  expect(episode).toMatch(/^[a-f0-9]{64}$/);
  expect(calls).toEqual([
    { deviceId:'linked', episode, action:'labs-remote-start', patientRun:run, admission:'2026-01-07' },
    { deviceId:'linked', episode, action:'labs-remote-poll', jobId:'job-1', offset:0 },
    { deviceId:'linked', episode, action:'labs-remote-poll', jobId:'job-1', offset:2 },
    { deviceId:'linked', episode, action:'labs-sync', reports:response.reports },
  ]);
  expect(response.reports.map(r => [r.label,r.values[0][3]])).toEqual([['02/01/2026 10:30:00','< 135'],['31/12/2025 00:00:00','138']]);
  expect(JSON.stringify(response)).not.toMatch(/job-1|linked|22222222|fake/);
  syslab.currentSession.mockResolvedValueOnce({ connected:true, networkVerified:true });
  await handle(sync,sender);
  expect(syslab.search).toHaveBeenCalledTimes(1);
  expect(gateway.send.mock.calls.at(-1)[0].action).toBe('labs-sync');
});

it('accepts only a complete job, explicitly accounting for unvalidated orders', async () => {
  for (const invalid of [
    { ...page, jobId:'other' }, { ...page, total:2 }, { ...page, omittedIndices:[] },
    { ...page, omittedIndices:[0] }, { ...page, nextOffset:0 }, { ...page, nextOffset:3 },
    { ...page, rows:[page.rows[0],page.rows[0]] }, { ...page, rows:[page.rows[0],{index:0, findings:null}] },
    { error:'private',code:'UNAVAILABLE' },
  ]) {
    const { handle, gateway } = remoteFixture();
    gateway.send.mockResolvedValueOnce(invalid);
    expect((await handle(sync,sender)).error).toMatch(/puente/);
    expect(gateway.send).toHaveBeenCalledTimes(2);
  }
});

it('stops a queued lookup on account revocation, out-of-window orders or an Eloísa session change', async () => {
  const a = remoteFixture();
  a.gateway.send.mockResolvedValueOnce({code:'UNAUTHENTICATED'});
  expect(await a.handle(sync,sender)).toEqual({link:true});
  const b = fixture();
  b.syslab.currentSession.mockRejectedValueOnce(new Error('offline'));
  b.gateway.send.mockResolvedValueOnce({ ...remoteBatch, exams:[{id:'70',date:'30/12/2025'}] });
  expect((await b.handle(sync,sender)).error).toMatch(/puente/);
  expect(b.gateway.send).toHaveBeenCalledTimes(1);
  const c = remoteFixture();
  c.gateway.send.mockImplementationOnce(async () => {
    c.resolveSession.mockResolvedValue({info:{...info,practitionerId:'9'}});
    return page;
  });
  expect((await c.handle(sync,sender)).error).toMatch(/episodio/);
  expect(c.gateway.send).toHaveBeenCalledTimes(2);
});

it('bounds the local probe and wait for the remote queue without publishing a timeout', async () => {
  vi.useFakeTimers();
  try {
    const { syslab, handle, gateway } = remoteFixture();
    syslab.currentSession.mockImplementationOnce(() => new Promise(() => {}));
    gateway.send.mockResolvedValue({pending:true});
    const response = handle(sync,sender);
    await vi.waitFor(() => expect(syslab.currentSession).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(190000);
    expect((await response).error).toMatch(/ocupado/);
    expect(gateway.send.mock.calls.length).toBeLessThan(50);
    expect(gateway.send.mock.calls.every(([d]) => d.action.startsWith('labs-remote-'))).toBe(true);
  } finally { vi.useRealTimers(); }
});

it('uses the bridge without a local login and stops polling when the open episode changes', async () => {
  vi.useFakeTimers();
  try {
    const { handle, gateway, chrome, syslab } = remoteFixture();
    syslab.currentSession.mockResolvedValueOnce({ connected:false, networkVerified:true, loginRequired:true });
    gateway.send.mockImplementationOnce(async () => {
      chrome.tabs.get = async () => ({ ...tab, url:tab.url.replace('/42','/43') });
      return {pending:true};
    });
    const result = handle(sync,sender);
    await vi.waitFor(() => expect(gateway.send).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(4100);
    expect((await result).error).toMatch(/episodio/);
    expect(gateway.send).toHaveBeenCalledTimes(2);
    expect(syslab.search).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

const order = { id: '12', date: '31/12/2025', time: '09:10:02', exams: ['Hemograma'] };
const pdfBase64 = btoa('%PDF-1.7\nsynthetic\n%%EOF');
function viewer() {
  const f = fixture();
  const saved = {};
  const chrome = { storage: { session: {
    set: async items => Object.assign(saved, items),
    get: async key => key ? { [key]: saved[key] } : saved,
    remove: async key => { delete saved[key]; },
  } }, tabs: { create: vi.fn(async () => ({ id: 99 })) }, runtime: { getURL: value => value } };
  const lan = { connected: true, networkVerified: false };
  const local = { rutBody: '22222222', exams: [{ ...order, rutBody: '22222222', link: 'local' }] };
  const transport = {
    currentSession: vi.fn(async () => lan), resolve: async () => ({ status: {} }),
    withVisibleFallback: (session, run) => run(session),
    send: async (_, message) => message.type.endsWith('READ_RESULTS') ? local : {},
    sendWithVisibleFallback: vi.fn(async () => ({ rutBody: '22222222', pdfBase64 })),
  };
  Object.assign(f.syslab, globalThis.HhrSyslabRuntime.create({
    chrome, offscreenCoordinator: { request: vi.fn() }, labViewer: globalThis.HhrLabViewer,
    syslabSessionTransport: { create: () => transport },
    syslabPdfBundle: { download: vi.fn(), buildFilename: () => 'demo.pdf', createHandler: vi.fn() }, withTimeout: vi.fn(),
  }));
  f.gateway.send.mockImplementation(async data => {
    if (data.action === 'labs-remote-list') return { exams: [order] };
    if (data.action === 'labs-remote-pdf') return { ...order, pdfBase64 };
    throw Error('Unexpected write');
  });
  const list = (center = false) => f.handle({ encId: '42', action: center ? 'center-search' : 'search' }, sender);
  const pdf = (batchId, center = false) => f.handle({ encId: '42', action: center ? 'center-pdf' : 'pdf',
    batchId, examId: order.id, date: 'forged', link: 'ignored' }, sender);
  return { ...f, list, pdf, chrome, saved, lan, local, transport };
}

it.each([[false,false], [true,false], [false,true], [true,true]])('resolves the same PDF when LAN availability changes (%s → %s)', async (first, second) => {
  const { list, pdf, gateway, lan, transport, saved } = viewer();
  lan.networkVerified = first;
  const batch = await list();
  expect(batch.exams[0]).toMatchObject(order);
  lan.networkVerified = second;
  expect(await pdf(batch.batchId)).toEqual({ pdfBase64 });
  expect(transport.currentSession.mock.calls).toEqual([[{verifyNetwork:true}],[{verifyNetwork:true}]]);
  expect(transport.sendWithVisibleFallback).toHaveBeenCalledTimes(second ? 1 : 0);
  expect(gateway.send.mock.calls.map(([q]) => q.action)).toEqual([
    ...first ? [] : ['labs-remote-list'], ...second ? [] : ['labs-remote-pdf'],
  ]);
  if (!second) expect(gateway.send).toHaveBeenLastCalledWith(expect.objectContaining({
    action:'labs-remote-pdf', examId:order.id, date:order.date, time:order.time, admission:'2026-01-07', patientRun:run,
  }));
  expect(JSON.stringify(saved)).not.toContain(pdfBase64);
});

it('isolates lists by tab, episode, staff and expiry and rejects an unlisted order', async () => {
  const { list, pdf, handle, saved, gateway, resolveSession, getContext } = viewer();
  const { batchId } = await list();
  const req = { encId: '42', action: 'pdf', batchId, examId: order.id };
  expect((await handle(req, { ...sender, tab: { ...tab, id: 6 } })).error).toBeTruthy();
  expect((await handle({ ...req, examId:'13' }, sender)).error).toBeTruthy();
  resolveSession.mockResolvedValueOnce({ info: { ...info, practitionerId:'4' } });
  expect((await pdf(batchId)).error).toBeTruthy();
  getContext.mockResolvedValueOnce({ patientId: 'new', patient: { run }, admissionDatetime:'2026-01-07' });
  expect((await pdf(batchId)).error).toBeTruthy();
  Object.values(saved)[0].createdAt -= 16*60_000;
  expect((await pdf(batchId)).error).toMatch(/caducó/);
  expect(gateway.send).toHaveBeenCalledTimes(1);
});

it('stops on mismatched orders or a different staff member, without a second transport', async () => {
  const { list, pdf, gateway, local, lan, transport, resolveSession } = viewer();
  const { batchId } = await list();
  gateway.send.mockResolvedValueOnce({ ...order, time:'09:10:03', pdfBase64 });
  expect((await pdf(batchId)).error).toBeTruthy();
  gateway.send.mockImplementationOnce(async () => {
    resolveSession.mockResolvedValueOnce({ info: { ...info, practitionerId:'changed' } });
    return { ...order, pdfBase64 };
  });
  expect((await pdf(batchId)).error).toBeTruthy();
  lan.networkVerified = true;
  local.exams[0].date = '01/01/2026';
  expect((await pdf(batchId)).error).toBeTruthy();
  expect(transport.sendWithVisibleFallback).not.toHaveBeenCalled();
  expect(gateway.send).toHaveBeenCalledTimes(3);
});

it('keeps the Centro viewer separate and does not need a remote grant for local results', async () => {
  const { list, pdf, gateway, lan, chrome } = viewer();
  const { batchId } = await list(true);
  expect((await pdf(batchId)).error).toBeTruthy();
  expect(await pdf(batchId, true)).toEqual({ ok:true, viewerTabId:99 });
  gateway.access.mockResolvedValue(null);
  expect(await list(true)).toEqual({ link:true });
  lan.networkVerified = true;
  expect(await pdf((await list(true)).batchId, true)).toEqual({ ok:true, viewerTabId:99 });
  expect(chrome.tabs.create).toHaveBeenCalledTimes(2);
});

it('requires authorization for a remote list and rejects incomplete, duplicate or old responses', async () => {
  const { list, gateway } = viewer();
  gateway.access.mockResolvedValueOnce(null);
  expect(await list()).toEqual({ link:true });
  expect(gateway.send).not.toHaveBeenCalled();
  for (const exams of [null,[order,order],[{...order,date:'30/12/2025'}]]) {
    gateway.send.mockResolvedValueOnce({exams});
    expect((await list()).error).toBeTruthy();
  }
  gateway.send.mockResolvedValueOnce({exams:[]});
  expect((await list()).exams).toEqual([]);
});

it('resolves MMRAD studies, structured text and original PDF only from the paired episode', async () => {
  const { handle, gateway, syslab, resolveSession } = fixture();
  const examId = 'b'.repeat(64);
  const studies = [{ id:examId, name:'TAC', text:true, pdf:true }];
  const report = { findings:'Informe de prueba', impression:'Conclusión de prueba' };
  gateway.send.mockResolvedValueOnce({studies}).mockResolvedValueOnce({examId,report}).mockResolvedValueOnce({examId,pdfBase64:'JVBERi0='});
  const list = {encId:'42',action:'mmrad-list',patientRun:'fake'};
  expect(await handle(list,sender)).toMatchObject({studies,patient:{run}});
  expect(gateway.send).toHaveBeenCalledWith({deviceId:'linked',action:'mmrad-list',episode:expect.stringMatching(/^[\da-f]{64}$/),
    patientRun:run,admission:'2026-01-07'});
  expect(await handle({...list,action:'mmrad-text',examId},sender)).toEqual({report});
  const pdf = {...list,action:'mmrad-pdf',examId};
  expect(await handle(pdf,sender)).toEqual({pdfBase64:'JVBERi0='});
  expect((await handle({...pdf,examId:'invalid'},sender)).error).toBeTruthy();
  gateway.send.mockResolvedValueOnce({examId:'c'.repeat(64),pdfBase64:'wrong'});
  expect((await handle(pdf,sender)).error).toBeTruthy();
  resolveSession.mockResolvedValueOnce({info}).mockResolvedValueOnce({info}).mockResolvedValueOnce({info:{...info,practitionerId:'8'}});
  gateway.send.mockResolvedValueOnce({examId,pdfBase64:'stale'});
  expect((await handle(pdf,sender)).error).toBeTruthy();
  gateway.access.mockResolvedValueOnce(null);
  expect(await handle(list,sender)).toEqual({link:true});
  expect(syslab.search).not.toHaveBeenCalled();
  expect(gateway.send).toHaveBeenCalledTimes(5);
});

it.each([25,48])('reconciles an interrupted last batch of %i reports without replaying it',async count=>{
  const { handle, syslab, gateway }=fixture();
  const exams=Array.from({length:count},(_,id)=>({id:String(id),date:'03/01/2026'}));
  syslab.search.mockResolvedValue({rutBody:'22222222',batchId:'demo',exams});
  syslab.details.mockImplementation(async ({examIds})=>({analysis:{reports:examIds.map(id=>({
    examId:id,label:'03/01/2026',timestamp:1767500000000-Number(id),
    findings:[{section:'Sangre',analysis:'Sodio',unit:'mmol/L',result:'138'}],
  }))}}));
  let first;
  gateway.send.mockImplementationOnce(async data=>{first=data;return {reports:data.reports};})
    .mockRejectedValueOnce(new Error('simulated interruption'))
    .mockImplementationOnce(async data=>({reports:first.reports}));
  const result=await handle(sync,sender);
  expect(gateway.send.mock.calls.map(([m])=>m.action)).toEqual(['labs-sync','labs-sync','labs-read']);
  const last=gateway.send.mock.calls[2][0];
  expect(last.episode).toBe(first.episode);
  expect(last).not.toHaveProperty('reports');
  expect(result.warning).toMatch(/sin confirmar/);
  expect(result.reports).toHaveLength(24);
});

it('never reconciles a failed write across staff identities',async()=>{
  const {handle,resolveSession,gateway}=fixture();
  gateway.send.mockImplementationOnce(async()=>{
    resolveSession.mockResolvedValue({info:{...info,practitionerId:'9'}});
    return {error:'interrupted'};
  });
  expect((await handle(sync,sender)).error).toMatch(/episodio/);
  expect(gateway.send).toHaveBeenCalledTimes(1);
});

it.each(['prepare','submit','transport','login','details'])('recovers a lost local %s through one authorized bridge job', async fault => {
  const { lan, transport, handle, gateway } = viewer();
  lan.networkVerified = true;
  if (fault === 'login') transport.resolve = async () => ({ status:{ loginRequired:true } });
  if (fault === 'details') transport.sendWithVisibleFallback.mockResolvedValue({ error:'offline', localUnavailable:true });
  else transport.send = async (_, msg) => {
    if (fault === 'transport') throw new Error('offline');
    if (msg.type.includes(fault.toUpperCase())) return { error:'offline' };
    return {};
  };
  gateway.send.mockResolvedValueOnce(remoteBatch).mockResolvedValueOnce(page)
    .mockImplementationOnce(async data => ({ reports:data.reports }));
  const result = await handle(sync, sender);
  expect(gateway.send.mock.calls.map(([d]) => d.action)).toEqual(['labs-remote-start','labs-remote-poll','labs-sync']);
  expect(result.reports.map(r => r.values[0][3])).toEqual(['< 135','138']);
});

it('restarts remotely without mixing a partial local batch into the synchronized reports', async () => {
  const { gateway, handle, syslab } = fixture();
  syslab.search.mockResolvedValue({ rutBody:'22222222', batchId:'demo',
    exams:Array.from({length:25},(_,i) => ({id:String(i),date:'01/01/2026'})) });
  const first = syslab.details.getMockImplementation();
  syslab.details.mockImplementationOnce(first).mockResolvedValueOnce({ error:'offline',localUnavailable:true });
  gateway.send.mockResolvedValueOnce(remoteBatch).mockResolvedValueOnce(page);
  const result = await handle(sync, sender);
  expect(result.reports.map(r => r.values[0][3])).toEqual(['< 135','138']);
  expect(gateway.send.mock.calls.map(([d]) => d.action)).toEqual(['labs-remote-start','labs-remote-poll','labs-sync']);
});

it('rechecks the account before leaving the LAN and never falls back for unverified orders', async () => {
  const { lan, gateway, transport, handle, resolveSession } = viewer();
  lan.networkVerified = true;
  transport.send = async (_, msg) => msg.type.endsWith('READ_RESULTS') ? {error:'unverified orders'} : {};
  expect((await handle(sync,sender)).error).toBeTruthy();
  transport.send = async () => {
    resolveSession.mockResolvedValue({info:{ ...info, practitionerId:'changed' }});
    throw Error('offline');
  };
  expect((await handle(sync,sender)).error).toMatch(/episodio/);
  expect(gateway.send).not.toHaveBeenCalled();
});

it('uses the bridge for a lost search and a dropped PDF, but never for a mismatched PDF', async () => {
  const { list, pdf, lan, gateway, transport } = viewer();
  lan.networkVerified = true;
  const local = await list();
  transport.sendWithVisibleFallback.mockResolvedValueOnce({ rutBody:'33333333',pdfBase64 })
    .mockResolvedValueOnce({ error:'offline',localUnavailable:true });
  expect((await pdf(local.batchId)).error).toBeTruthy();
  expect(gateway.send).not.toHaveBeenCalled();
  expect(await pdf(local.batchId)).toEqual({pdfBase64});
  transport.send = async () => {throw Error('offline')};
  const remote = await list();
  expect(remote.remote).toBe(true);
  expect(await pdf(remote.batchId)).toEqual({pdfBase64});
  expect(gateway.send.mock.calls.map(([d]) => d.action)).toEqual(['labs-remote-pdf','labs-remote-list','labs-remote-pdf']);
});

it('does not use the tunnel after cancellation, invalid transport replies or denial', async () => {
  const { handle, gateway, lan, transport } = viewer();
  lan.networkVerified = true;
  for (const code of ['OFFSCREEN_ABORTED', 'OFFSCREEN_INVALID_RESPONSE', 'PERMISSION_DENIED']) {
    transport.send = async () => { throw Object.assign(new Error('stop'), { code }); };
    expect((await handle(sync,sender)).error).toBeTruthy();
  }
  expect(gateway.send).not.toHaveBeenCalled();
});

it('reports an unavailable tunnel without uploading an empty or stale batch', async () => {
  const { handle, gateway, lan, transport } = viewer();
  lan.networkVerified = true;
  transport.send = async () => { throw Object.assign(new Error('timeout'), { code:'OFFSCREEN_TIMEOUT' }); };
  gateway.send.mockResolvedValueOnce({error:'unavailable', code:'UNAVAILABLE'});
  expect((await handle(sync,sender)).error).toMatch(/puente de HHR/);
  expect(gateway.send.mock.calls.map(([d]) => d.action)).toEqual(['labs-remote-start']);
});

it.each(['UNAVAILABLE','DEADLINE_EXCEEDED','PERMISSION_DENIED','INVALID_ARGUMENT'])('flags only recoverable gateway failures on read (%s)',async code => {
  const {handle,gateway} = fixture();
  gateway.send.mockResolvedValue({error:'Test',code});
  const result = await handle({...sync,action:'read'},sender);
  expect(Boolean(result.transient)).toBe(['UNAVAILABLE','DEADLINE_EXCEEDED'].includes(code));
  expect(gateway.send).toHaveBeenCalledTimes(1);
});

it('withholds reports if the tab changes while confirming the returning session', async () => {
  const {handle,chrome,resolveSession,gateway} = fixture();
  gateway.send.mockResolvedValueOnce({reports:[]});
  resolveSession.mockResolvedValueOnce({info}).mockImplementationOnce(async () => {
    chrome.tabs.get = async () => ({...tab,url:tab.url.replace('/42','/43')});
    return {info};
  });
  const result = await handle({encId:'42',action:'read'},sender);
  expect(result.error).toBeTruthy();
  expect(result).not.toHaveProperty('reports');
  expect(gateway.send).toHaveBeenCalledOnce();
});
