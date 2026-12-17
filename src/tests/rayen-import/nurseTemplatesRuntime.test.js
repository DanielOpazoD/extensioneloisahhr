// Nursing templates in the service worker: each Eloísa user her own, on this computer or in her HHR account.
import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/nurse-templates-runtime.js';
import '../../../extension/plantillas/nurse-templates-clinical.js';

const LOGIN = 'chrome-extension://ext/plantillas-login.html';
function fakeChrome() {
  const data = {};
  return { data, runtime: { getURL: path => 'chrome-extension://ext/' + path },
    storage: { local: { get: async key => ({ [key]: data[key] && JSON.parse(JSON.stringify(data[key])) }),
      set: async values => { for (const [key, value] of Object.entries(values)) data[key] = JSON.parse(JSON.stringify(value)); } } } };
}
// HHR's account, as the REST client would see it.
function fakeClient() {
  const docs = new Map();
  const client = { docs, offline: false, denied: false, signIns: [],
    async signIn({ rut, password }) {
      client.signIns.push(rut);
      if (password !== 'clave-de-prueba') throw new Error('RUT o clave incorrectos.');
      return { uid: 'hhrn_1', idToken: 'id', refreshToken: 'refresh', expiresIn: 3600, name: 'Enfermera Ejemplo' };
    },
    async refresh() { if (client.denied) throw Object.assign(new Error('denied'), { auth: true }); return { idToken: 'id2', expiresIn: 3600 }; },
    check() { if (client.offline) throw new Error('offline'); if (client.denied) throw Object.assign(new Error('denied'), { auth: true }); },
    async list() { client.check(); return [...docs.values()]; },
    async put(_uid, _token, item) { client.check(); docs.set(item.id, item); },
    async remove(_uid, _token, id) { client.check(); docs.delete(id); },
  };
  return client;
}
function setup() {
  const chrome = fakeChrome(), client = fakeClient();
  let user = 'enfermera-a';
  const runtime = globalThis.HhrNurseTemplatesRuntime.create({ chrome, client, crypto: webcrypto,
    resolveSession: async () => user ? { info: { practitionerId: user } } : { error: 'sin sesión' } });
  const ask = (action, extra = {}, url = 'https://fichamedico.rayensalud.cl/dashboard') => runtime.handle({ action, ...extra }, { tab: { id: 1 }, url });
  return { chrome, client, runtime, ask, as: next => { user = next; } };
}

describe('plantillas de enfermería: almacenamiento y cuentas', () => {
  it('vincula la ventana de acceso al profesional que abrió la ficha, incluso al cambiar de usuario', async () => {
    const {chrome,client,runtime,as,ask} = setup();
    const url = 'https://fichamedico.rayensalud.cl/dashboard';
    const source = {tab:{id:12,url},frameId:0,url};
    chrome.windows = {create:async () => ({id:40})};
    chrome.storage.session = fakeChrome().storage.local;
    chrome.tabs = {get:async id => id === 12 && source.tab};
    await runtime.handle({action:'openLogin'}, source);
    const login = windowId => runtime.handle({action:'signIn',rut:'11111111-1',password:'clave-de-prueba'},
      {url:LOGIN,frameId:0,tab:{id:50,windowId}});
    await expect(login(41)).rejects.toThrow(/Vincular/);
    as('otra');
    await expect(login(40)).rejects.toThrow(/Vincular/);
    expect(client.signIns).toHaveLength(0);
    as('enfermera-a');
    await expect(login(40)).resolves.toEqual({linked:true});
    await expect(login(40)).rejects.toThrow(/Vincular/);
    expect(client.signIns).toHaveLength(1);
    expect((await ask('status')).linked).toBe(true);
    as('otra');
    expect((await ask('status')).linked).toBe(false);
  });

  it('sin cuenta, guarda en este equipo y cada usuario de Eloísa ve solo las suyas', async () => {
    const { ask, as } = setup();
    const saved = await ask('save', { item: { title: 'Ingreso', body: 'Paciente ingresa {hora}' } });
    expect(saved.linked).toBe(false);
    expect(saved.items.map(item => item.title)).toEqual(['Ingreso']);
    as('enfermera-b');
    expect((await ask('list')).items).toEqual([]);
    as('enfermera-a');
    expect((await ask('list')).items).toHaveLength(1);
    as(null);
    await expect(ask('list')).rejects.toThrow('Inicia sesión en Eloísa');
  });

  it('el usuario de Eloísa se guarda solo como huella', async () => {
    const { ask, chrome } = setup();
    await ask('save', { item: { title: 'Ingreso', body: 'Texto' } });
    expect(JSON.stringify(chrome.data)).not.toContain('enfermera-a');
  });

  it('la clave solo llega desde la ventana de ingreso de la extensión', async () => {
    const { ask, client } = setup();
    await expect(ask('signIn', { rut: '11111111-1', password: 'clave-de-prueba' })).rejects.toThrow('ventana de la extensión');
    expect(client.signIns).toEqual([]);
  });

  it('al ingresar sube lo guardado en este equipo y luego sincroniza con la cuenta', async () => {
    const { ask, client, chrome } = setup();
    await ask('save', { item: { title: 'Curación', body: 'Se realiza curación' } });
    const linked = await ask('signIn', { rut: '11111111-1', password: 'clave-de-prueba' }, LOGIN);
    expect(linked).toMatchObject({ linked: true, name: 'Enfermera Ejemplo', pending: 0 });
    expect([...client.docs.values()].map(item => item.title)).toEqual(['Curación']);
    expect(JSON.stringify(chrome.data)).not.toContain('clave-de-prueba');
    // Another computer added one: it arrives with the next read.
    client.docs.set('remoto1234', { id: 'remoto1234', title: 'Alta', body: 'Educación al alta', createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z' });
    expect((await ask('list')).items.map(item => item.title)).toEqual(['Alta', 'Curación']);
  });

  it('edita la misma plantilla en Firebase, incluso tras reconectar, y no la recrea en otra sesión', async () => {
    const { ask, client, as } = setup();
    await ask('signIn', { rut: '11111111-1', password: 'clave-de-prueba' }, LOGIN);
    expect((await ask('list')).items).toEqual([]);
    const { saved: id } = await ask('save', { item: { title: 'Mi texto', body: 'Texto inicial' } });
    const { createdAt } = client.docs.get(id);
    client.offline = true;
    const item = { id, title: 'Renombrada', body: 'Mi revisión' };
    expect(await ask('save', { item })).toMatchObject({ saved: id, pending: 1, items: [item] });
    client.offline = false;
    expect((await ask('list')).items).toMatchObject([item]);
    expect([...client.docs.values()]).toMatchObject([{ ...item, createdAt }]);
    as('enfermera-b');
    await expect(ask('save', { item })).rejects.toThrow('ya no está en tu lista');
    expect((await ask('list')).items).toEqual([]);
    as('enfermera-a');
    await ask('remove', { id });
    await expect(ask('save', { item })).rejects.toThrow('ya no está en tu lista');
    expect(client.docs.size).toBe(0);
  });

  it('sin red, la escritura espera aquí y sale con la próxima lectura', async () => {
    const { ask, client } = setup();
    await ask('signIn', { rut: '11111111-1', password: 'clave-de-prueba' }, LOGIN);
    client.offline = true;
    const offline = await ask('save', { item: { title: 'Noche', body: 'Paciente duerme' } });
    expect(offline).toMatchObject({ pending: 1, error: expect.stringContaining('Sin conexión') });
    expect(offline.items.map(item => item.title)).toEqual(['Noche']);
    client.offline = false;
    expect(await ask('list')).toMatchObject({ pending: 0 });
    expect([...client.docs.values()].map(item => item.title)).toEqual(['Noche']);
    const id = [...client.docs.keys()][0];
    expect((await ask('remove', { id })).items).toEqual([]);
    expect(client.docs.size).toBe(0);
  });

  it('una sesión que HHR ya no acepta conserva las plantillas y pide ingresar de nuevo', async () => {
    const { ask, client } = setup();
    await ask('signIn', { rut: '11111111-1', password: 'clave-de-prueba' }, LOGIN);
    await ask('save', { item: { title: 'Turno', body: 'Sin novedades' } });
    client.denied = true;
    const result = await ask('save', { item: { title: 'Otra', body: 'Texto' } });
    expect(result).toMatchObject({ linked: true, expired: true });
    expect(result.items.map(item => item.title)).toEqual(['Otra', 'Turno']);
    expect(result.error).toContain('Vuelve a ingresar');
  });

  it('cerrar la sesión de plantillas en este equipo las retira de aquí, no de la cuenta', async () => {
    const { ask, client } = setup();
    await ask('signIn', { rut: '11111111-1', password: 'clave-de-prueba' }, LOGIN);
    await ask('save', { item: { title: 'Turno', body: 'Sin novedades' } });
    expect(await ask('signOut')).toMatchObject({ linked: false, items: [] });
    expect(client.docs.size).toBe(1);
  });

  it('una plantilla sin texto no se guarda, y lo usado se recuerda para ordenar', async () => {
    const { ask } = setup();
    await expect(ask('save', { item: { title: 'Vacía', body: '  ' } })).rejects.toThrow('necesita un nombre y un texto');
    const { saved } = await ask('save', { item: { title: 'Uno', body: 'Texto' } });
    await ask('used', { id: saved });
    await ask('used', { id: saved });
    expect((await ask('status')).usage[saved].count).toBe(2);
  });
});

describe('plantillas de enfermería: campos del paciente', () => {
  const FICHA = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/';
  function clinicalSetup() {
    const chrome = fakeChrome();
    let user = 'enfermera-a', clock = new Date('2026-11-28T15:00:00Z');
    const reads = [];
    const clinical = {
      resolveSession: async ({ sender }) => sender ? { info: { practitionerId: user, token: 'token-eloisa', apiOrigin: 'x' } } : { error: 'x' },
      fetchEvaluationForms: async encId => { reads.push(['forms', encId]); return { forms: [{ formCodigo: 'VITAL_SIGNS',
        metaCampList: [{ id: 'SIGNS_FechaHora', value: '28-11-2026 08:15' }, { id: 'global_Pulso', value: '78' }] }] }; },
      fetchCurrentMedicationEntries: async () => ({ error: 'HTTP 500' }),
      readJson: async ({ path }) => { reads.push(['diagnosis', path]); return { data: [{ name: 'Neumonía', internalCode: 'J18.9', isPrincipal: true }] }; },
    };
    const runtime = globalThis.HhrNurseTemplatesRuntime.create({ chrome, client: fakeClient(), crypto: webcrypto, clinical,
      authorize: async (_sender, encId) => encId === '501' || encId === '502', now: () => clock,
      resolveSession: async () => ({ info: { practitionerId: user } }) });
    const ask = (action, extra = {}, encId = '501') => runtime.handle({ action, ...extra }, { tab: { id: 1, url: FICHA + encId } });
    return { ask, reads, chrome, as: next => { user = next; }, later: days => { clock = new Date(clock.getTime() + days * 86_400_000); } };
  }

  it('lee solo para la pestaña que tiene abierto ese episodio, y sin el token de Eloísa', async () => {
    const { ask, reads } = clinicalSetup();
    await expect(ask('fields', { encId: '502' }, '501')).rejects.toThrow('no tiene abierta la ficha');
    await expect(ask('fields', { encId: '999' }, '999')).rejects.toThrow('no tiene abierta la ficha');
    const data = await ask('fields', { encId: '501' });
    expect(data.vitals).toEqual([{ date: '28-11-2026', time: '08:15', order: '202611280815', FC: '78' }]);
    expect(data.diagnoses).toEqual([{ name: 'Neumonía', code: 'J18.9', principal: true }]);
    // A source that failed is unknown, not empty.
    expect(data.medications).toBeNull();
    expect(JSON.stringify(data)).not.toContain('token-eloisa');
    expect(reads.find(([kind]) => kind === 'diagnosis')[1]).toBe('/api/encounter/entrySummary/diagnosisEntry/501/0/2/enfermera-a');
  });

  it('un valor cambiado vale solo para ese enfermero y ese paciente, en este equipo, y se olvida tras 60 días sin uso', async () => {
    const { ask, as, later, chrome } = clinicalSetup();
    expect(await ask('override', { encId: '501', field: 'Diagnóstico-CIE10', value: 'NAC grave' }))
      .toEqual({ encId: '501', overrides: { diagnosticocie10: 'NAC grave' } });
    expect((await ask('fields', { encId: '501' })).overrides).toEqual({ diagnosticocie10: 'NAC grave' });
    expect((await ask('fields', { encId: '502' }, '502')).overrides).toEqual({});
    as('enfermera-b');
    expect((await ask('fields', { encId: '501' })).overrides).toEqual({});
    as('enfermera-a');
    expect((await ask('override', { encId: '501', field: 'diagnostico-cie10', value: '' })).overrides).toEqual({});
    await ask('override', { encId: '501', field: 'cie10', value: 'J15' });
    later(61);
    await ask('override', { encId: '502', field: 'cie10', value: 'A09' }, '502');
    expect((await ask('fields', { encId: '501' })).overrides).toEqual({});
    expect(JSON.stringify(chrome.data)).not.toContain('enfermera-a');
  });
});
