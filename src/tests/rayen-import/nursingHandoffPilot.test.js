import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

Function(readFileSync('extension/entrega-enfermeria/nursing-handoff-pilot.js', 'utf8'))();

const source = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse';
const extensionOrigin = 'chrome-extension://demo/';
const ids = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002'];
const demoProof = crypto.randomUUID();
const installationKey = 'a'.repeat(64);
const info = { facId: '1', practitionerId: '2', practitionerRoleId: '3', token: demoProof, professionalRun: '22222222-2' };
const setup = async hosted => {
  const owner = '1:2:3';
  const fields = { owner, accountOwner: info.professionalRun, sessionKey: 'rayen-session' };
  const store = {};
  ids.forEach((id, i) => {
    store['hhr-nursing-handoff-' + (i + 1) + ':editor:' + id] = {
      ...fields, id, tabId: i + 1, editorDocument: 'editor-' + i, sourceDocument: 'source-' + i,
      episode: '901001', patientId: '1', run: '11111111-1',
      inline: i === 0,
    };
  });
  const chrome = {
    runtime: { getManifest: () => ({ name: hosted ? 'Puente Eloísa HHR' : 'Eloísa HHR · Entrega de turno (pruebas)' }),
      getURL: file => extensionOrigin + file },
    storage: { session: {
      get: async key => Array.isArray(key) ?
        Object.fromEntries(key.map(item => [item, store[item]])) : { [key]: store[key] },
      set: async values => Object.assign(store, values),
      remove: async key => { for (const item of Array.isArray(key) ? key : [key]) delete store[item]; },
    } },
    tabs: { get: async id => ({ id, url: source }), onRemoved: { addListener: vi.fn() }, sendMessage: vi.fn().mockResolvedValue(undefined) },
  };
  const checkAccess = vi.fn().mockResolvedValue({ ok: true });
  const fetchImpl = vi.fn();
  const getInfo = vi.fn().mockResolvedValue({ info });
  const getContext = vi.fn(async () => ({ info, patientId: '1', patient: { run: '11111111-1' } }));
  const runtime = globalThis.HhrNursingHandoffPilot.create({
    chrome, hosted, localPilot: { installationKey }, getSessionKey: () => 'rayen-session', getInfo, checkAccess, fetchImpl,
    getContext,
  });
  const message = (index, action, overrides, fields) => runtime.operate({ id: ids[index], action, ...fields }, {
    frameId: 5, documentId: 'editor-' + index, url: extensionOrigin + 'nursing-handoff-editor.html#' + ids[index],
    tab: { id: index + 1, url: source }, ...overrides,
  });
  return { checkAccess, chrome, fetchImpl, getContext, getInfo, message, runtime };
};

it('retira el acceso a la nota si Eloísa revoca el permiso durante una lectura', async () => {
  const { message, checkAccess, fetchImpl } = await setup();
  fetchImpl.mockImplementation(async () => {
    checkAccess.mockResolvedValue({ error: 'Eloísa retiró el acceso a la ficha.' });
    return Response.json({ result: { text: 'nota sintética' } });
  });
  await expect(message(0, 'read')).resolves.toEqual({
    code: 'SOURCE_SESSION_CHANGED', error: 'Eloísa retiró el acceso a la ficha.',
  });
  expect(fetchImpl).toHaveBeenCalledOnce();
  await message(0, 'read');
  expect(fetchImpl).toHaveBeenCalledOnce();
});

it('guarda directamente con la sesión de Eloísa y comunica la confirmación', async () => {
  const { message, chrome, fetchImpl } = await setup();
  fetchImpl.mockResolvedValue(Response.json({ result: { confirmed: true, date: '2026-11-19', shift: 'day' } }));
  await expect(message(1, 'save')).resolves.toMatchObject({ confirmed: true });
  const { data } = JSON.parse(fetchImpl.mock.calls[0][1].body);
  expect(data).toMatchObject({
    action: 'save',
    episode: '901001',
    source: { installationKey, facilityId: '1', practitionerId: '2', roleId: '3' },
  });
  expect(fetchImpl.mock.calls[0][1].body).not.toContain(demoProof);
  expect(chrome.tabs.sendMessage).toHaveBeenCalledOnce();
});

it('conserva la confirmación del servidor si caduca la sesión mientras responde', async () => {
  const { message, chrome, fetchImpl, getInfo } = await setup();
  fetchImpl.mockImplementation(async () => {
    getInfo.mockResolvedValue({ error: 'Sesión cerrada.' });
    return Response.json({ result: { text: 'nota sintética', confirmed: true } });
  });
  await expect(message(0, 'save')).resolves.toMatchObject({ confirmed: true, code: 'SOURCE_SESSION_CHANGED' });
  expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
});

it('guarda en orden y conserva el texto de cada editor mientras HHR confirma el anterior', async () => {
  const { message, fetchImpl } = await setup();
  const firstResponse = Promise.withResolvers();
  const success = () => Response.json({ result: { confirmed: true, date: '2026-11-19', shift: 'night' } });
  fetchImpl.mockImplementationOnce(() => firstResponse.promise).mockImplementation(success);
  const first = message(0, 'save', undefined, { text: 'Primera nota' });
  await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
  const second = message(1, 'save', undefined, { text: 'Segunda nota' });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  firstResponse.resolve(success());
  await expect(Promise.all([first, second])).resolves.toEqual([
    expect.objectContaining({ confirmed: true }), expect.objectContaining({ confirmed: true }),
  ]);
  expect(fetchImpl.mock.calls.map(([, request]) => JSON.parse(request.body).data.text))
    .toEqual(['Primera nota', 'Segunda nota']);
});

it('rechaza una operación si falta la sesión activa', async () => {
  const { message, fetchImpl, getInfo } = await setup();
  getInfo.mockResolvedValue({ info: { ...info, token: '' } });
  await expect(message(0, 'read')).resolves.toMatchObject({ code: 'SOURCE_SESSION_CHANGED' });
  expect(fetchImpl).not.toHaveBeenCalled();
});

it('limita la nota al marco de la entrega y al documento que lo abrió', async () => {
  const { message, fetchImpl } = await setup();
  await expect(message(0, 'read', { frameId: 0 })).resolves.toHaveProperty('error');
  await expect(message(0, 'read', { documentId: 'otro-marco' })).resolves.toHaveProperty('error');
  await expect(message(0, 'close', { frameId: 0, documentId: 'source-1' })).resolves.toHaveProperty('error');
  await expect(message(0, 'close', { frameId: 0, documentId: 'source-0' })).resolves.toEqual({ ok: true });
  await expect(message(0, 'read')).resolves.toHaveProperty('error');
  expect(fetchImpl).not.toHaveBeenCalled();
});

it('comprueba y abre la conexión de la tabla sin leer pacientes y con la sesión de Eloísa autorizada', async () => {
  const open = vi.fn().mockResolvedValue({ ok:true });
  const authorized = vi.fn().mockResolvedValue(null);
  const { runtime, getInfo, getContext, checkAccess, fetchImpl } = await setup({ create:() => ({ authorized, open }) });
  const sender = { frameId:0, documentId:'source-0', url:source, tab:{ id:1, url:source } };
  await expect(runtime.table({ action:'connect' }, { ...sender, frameId:2 })).resolves.toHaveProperty('error');
  await expect(runtime.table({ action:'connect' }, { ...sender, url:'https://hhr-hospitalizados.app' })).resolves.toHaveProperty('error');
  await expect(runtime.table({ action:'status' }, sender)).resolves.toMatchObject({ code:'HHR_LINK_REQUIRED' });
  await expect(runtime.start({ inline:true, encId:'901001' }, sender)).resolves.toMatchObject({ code:'HHR_LINK_REQUIRED' });
  expect(open).not.toHaveBeenCalled();
  await expect(runtime.table({ action:'connect' }, sender)).resolves.toEqual({ ok:true });
  expect(open).toHaveBeenCalledWith('1:2:3', 1);
  authorized.mockResolvedValue({ proof:'synthetic', deviceId:'test-device' });
  await expect(runtime.table({ action:'status' }, sender)).resolves.toEqual({ ok:true });
  await expect(runtime.table({ action:'connect' }, sender)).resolves.toEqual({ ok:true });
  checkAccess.mockResolvedValueOnce({ error:'Sin permiso de ficha.' });
  await expect(runtime.table({ action:'connect' }, sender)).resolves.toEqual({ error:'Sin permiso de ficha.' });
  getInfo.mockResolvedValueOnce({ info:{ ...info, token:'' } });
  await expect(runtime.table({ action:'connect' }, sender)).resolves.toHaveProperty('error');
  expect(open).toHaveBeenCalledOnce();
  expect(getContext).not.toHaveBeenCalled();
  expect(fetchImpl).not.toHaveBeenCalled();
});

it('un equipo registrado guarda directamente con la llave y rechaza un cambio de RUN', async () => {
  const key = { deviceId: ids[0], proof: 'b'.repeat(64), professionalRun: info.professionalRun };
  const authorized = vi.fn().mockResolvedValue(key);
  const open = vi.fn();
  const { message, fetchImpl, getInfo } = await setup({
    endpoint: 'https://example.test/handoff', registeredMode: true, create: () => ({ authorized, open }),
  });
  fetchImpl.mockResolvedValue(Response.json({ result: { confirmed: true, date: '2026-11-19', shift: 'day' } }));
  await expect(message(0, 'save')).resolves.toMatchObject({ confirmed: true });
  expect(authorized).toHaveBeenCalledWith(info.professionalRun);
  expect(JSON.parse(fetchImpl.mock.calls[0][1].body).data).toMatchObject({ ...key, action: 'save', patientRun: '11111111-1' });
  expect(fetchImpl.mock.calls[0][1].body).not.toContain(demoProof);
  expect(open).not.toHaveBeenCalled();
  getInfo.mockResolvedValue({ info: { ...info, professionalRun: '11111111-1' } });
  await expect(message(0, 'save')).resolves.toMatchObject({ code: 'SOURCE_SESSION_CHANGED' });
  expect(fetchImpl).toHaveBeenCalledOnce();
});

it('carga varias notas juntas y solo entrega el texto al marco vinculado', async () => {
  const { runtime, fetchImpl } = await setup();
  const slot = { date:'2026-11-22', shift:'night' };
  const notes = ['Primera entrega sintética', 'Segunda entrega sintética'];
  fetchImpl.mockResolvedValueOnce(Response.json({ result: {
    slot, results: notes.map(text => ({ ...slot, text, version:'a'.repeat(64) })),
  } }));
  const tab = { id:1, url:source };
  const top = { tab, url:source, frameId:0, documentId:'source-0' };
  const batch = await runtime.table({ action:'open-rows', episodes:['901001','901002'] }, top);
  const { rows } = batch;
  expect(batch).toMatchObject({ slot, rows:[{ episode:'901001', id:expect.any(String) }, { episode:'901002', id:expect.any(String) }] });
  expect(JSON.stringify(batch)).not.toContain('entrega sintética');
  for (const [index, { id }] of rows.entries()) {
    const editor = { tab, url:extensionOrigin + 'nursing-handoff-editor.html#' + id, frameId:1, documentId:'row-' + index };
    await expect(runtime.operate({ id, action:'context' }, editor)).resolves.toMatchObject({ inline:true });
    await expect(runtime.operate({ id, action:'read' }, top)).resolves.toHaveProperty('error');
    await expect(runtime.operate({ id, action:'read' }, editor)).resolves.toMatchObject({ text:notes[index] });
  }
  expect(fetchImpl).toHaveBeenCalledOnce();
});

it('admite el guardado global solo con el permiso de un solo uso de la tabla', async () => {
  const { runtime, message, fetchImpl } = await setup();
  const top = { tab:{ id:1, url:source }, url:source, frameId:0, documentId:'source-0' };
  const request = { action:'prepare-save', ids:[ids[0]] };
  await expect(runtime.table(request, { ...top, documentId:'otro-documento' })).resolves.toHaveProperty('error');
  await expect(runtime.table(request, { ...top, frameId:1 })).resolves.toHaveProperty('error');
  await expect(message(0, 'save', undefined, { ticket:crypto.randomUUID() })).resolves.toHaveProperty('error');
  expect(fetchImpl).not.toHaveBeenCalled();

  const { ticket } = await runtime.table(request, top);
  expect(ticket).toHaveLength(36);
  const fields = { ticket, date:'2026-11-22', shift:'night', text:'Nota' };
  fetchImpl.mockResolvedValue(Response.json({ result:{ results:[{
    ...fields, version:'b'.repeat(64), confirmed:true, episode:'901001',
  }] } }));
  await expect(message(0, 'save', undefined, fields)).resolves.toMatchObject({ confirmed:true });
  await expect(message(0, 'save', undefined, fields)).resolves.toHaveProperty('error');
  expect(fetchImpl).toHaveBeenCalledOnce();
});

it('envía diez borradores en una solicitud y verifica cada comprobante', async () => {
  const { runtime, chrome, fetchImpl } = await setup();
  const tab = { id:1, url:source };
  const top = { tab, url:source, frameId:0, documentId:'source-0' };
  const template = (await chrome.storage.session.get('hhr-nursing-handoff-1:editor:'+ids[0]))['hhr-nursing-handoff-1:editor:'+ids[0]];
  const rows = Array.from({length:10}, (_,index) => ({ ...template,
    episode:String(901010+index), id:crypto.randomUUID(), editorDocument:'frame-'+index }));
  await chrome.storage.session.set(Object.fromEntries(rows.map(row => ['hhr-nursing-handoff-1:editor:'+row.id, row])));
  const {ticket} = await runtime.table({action:'prepare-save',ids:rows.map(row=>row.id)},top);
  const slot = {date:'2026-11-22',shift:'night'};
  fetchImpl.mockImplementation(async (_url, options) => {
    const {data} = JSON.parse(options.body);
    expect(data.action).toBe('save-batch');
    expect(data.patients).toHaveLength(10);
    return Response.json({result:{results:data.patients.map(visit => ({...visit, ...slot, confirmed:true}))}});
  });
  const results = await Promise.all(rows.map((row,index) => runtime.operate({
    id:row.id, action:'save', ticket, ...slot, text:'Nota '+index, version:'f'.repeat(64)
  }, {tab, frameId:index+1, documentId:row.editorDocument, url:extensionOrigin+'nursing-handoff-editor.html#'+row.id})));
  expect(fetchImpl).toHaveBeenCalledOnce();
  expect(results.map(result=>result.text)).toEqual(rows.map((_row,index)=>'Nota '+index));
  expect(results.every(result=>result.confirmed)).toBe(true);
});

it('comparte solo la comprobación simultánea de apertura del mismo documento y sesión', async () => {
  const { runtime, chrome, getInfo } = await setup();
  const prefix = 'hhr-nursing-handoff-1:editor:';
  const template = (await chrome.storage.session.get(prefix + ids[0]))[prefix + ids[0]];
  const contexts = Array.from({length:10}, (_, i) => ({ ...template, id:crypto.randomUUID(),
    episode:String(902000 + i), editorDocument:'editor-' + i }));
  await chrome.storage.session.set(Object.fromEntries(contexts.map(row => [prefix + row.id, row])));
  const open = row => runtime.operate({ id:row.id, action:'context' }, {
    frameId:1, documentId:row.editorDocument, url:extensionOrigin + 'nursing-handoff-editor.html#' + row.id,
    tab:{ id:1, url:source },
  });
  const results = await Promise.all(contexts.map(open));
  expect(results.every(row => row.inline)).toBe(true);
  expect(getInfo).toHaveBeenCalledTimes(1);
  getInfo.mockResolvedValue({ error:'Sesión finalizada' });
  await expect(open(contexts[0])).resolves.toMatchObject({ code:'SOURCE_SESSION_CHANGED' });
  expect(getInfo).toHaveBeenCalledTimes(2);
});

it('acepta navegación SPA a Gestión de cuidados cuando sender.url quedó en otra ruta de Eloísa y rechaza orígenes ajenos (DEC-190)', async () => {
  const authorized = vi.fn().mockResolvedValue({ proof: 'synthetic', deviceId: 'test-device' });
  const { runtime } = await setup({ create: () => ({ authorized, open: vi.fn() }) });
  const spaSender = {
    frameId: 0,
    documentId: 'source-0',
    url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/901001',
    tab: { id: 1, url: source },
  };
  await expect(runtime.table({ action: 'status' }, spaSender)).resolves.toEqual({ ok: true });
  await expect(runtime.table({ action: 'status' }, { ...spaSender, url: 'https://externo.invalid/x' })).resolves.toHaveProperty('error');
});
