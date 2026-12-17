// HHR's Firebase over REST for the nursing templates: sign in as HHR's client does, and keep the documents.
import { describe, expect, it } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/nurse-templates-firebase.js';

const KEY = 'AIzaSyTESTKEYtestkey000000000';
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function harness(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body && String(init.body) });
    for (const [pattern, reply] of routes) if (String(url).includes(pattern)) return typeof reply === 'function' ? reply(url, init) : reply;
    throw new Error('sin ruta: ' + url);
  };
  const saved = {};
  const storage = { get: async key => ({ [key]: saved[key] }), set: async values => Object.assign(saved, values) };
  return { calls, saved, client: globalThis.HhrNurseTemplatesFirebase.create({ fetch, storage }) };
}
const config = ['firebase-config', json(200, { apiKey: KEY, projectId: 'hhr-pruebas', appId: 'x' })];
const signedIn = ['accounts:signInWithPassword', json(200, { localId: 'hhrn_1', idToken: 'id', refreshToken: 'r', expiresIn: '3600', displayName: 'Enfermera Ejemplo' })];

describe('plantillas de enfermería: Firebase de HHR', () => {
  it('ingresa como HHR: Santiago confirma RUT y clave, y Firebase abre la sesión con el correo de la cuenta', async () => {
    const { client, calls } = harness([config,
      ['signInWithRutSantiago', json(200, { result: { credentialEmail: 'hhrn_1@accounts.hhr.invalid', uid: 'hhrn_1', role: 'nurse_hospital' } })], signedIn]);
    expect(await client.signIn({ rut: '11.111.111-1', password: 'Clave1' })).toEqual(
      { uid: 'hhrn_1', idToken: 'id', refreshToken: 'r', expiresIn: 3600, name: 'Enfermera Ejemplo' });
    expect(calls.map(call => new URL(call.url).hostname)).toEqual(['hhr-hospitalizados.app', 'southamerica-west1-hhr-pruebas.cloudfunctions.net',
      'identitytoolkit.googleapis.com']);
    expect(JSON.parse(calls[1].body)).toEqual({ data: { rut: '11.111.111-1', password: 'Clave1', apiKey: KEY } });
    expect(JSON.parse(calls[2].body)).toMatchObject({ email: 'hhrn_1@accounts.hhr.invalid', password: 'Clave1', returnSecureToken: true });
  });

  it('autoriza únicamente el servicio regional vigente y no reenvía la clave ante un error', async () => {
    const manifest = (await import('../../../extension/manifest.json')).default;
    expect(manifest.host_permissions.filter(host => host.includes('cloudfunctions.net')))
      .toEqual(['https://southamerica-west1-hhr-pruebas.cloudfunctions.net/*']);
    const unavailable = harness([config, ['signInWithRutSantiago', json(503, { error: { status: 'UNAVAILABLE' } })]]);
    await expect(unavailable.client.signIn({ rut: '1-9', password: 'Clave1' })).rejects.toThrow('No se pudo contactar');
    expect(unavailable.calls.filter(call => call.method === 'POST')).toHaveLength(1);
    const denied = harness([config, ['signInWithRutSantiago', json(403, { error: { status: 'PERMISSION_DENIED' } })]]);
    await expect(denied.client.signIn({ rut: '1-9', password: 'mala' })).rejects.toThrow('RUT o clave HHR incorrectos');
    expect(denied.calls.some(call => call.url.includes('us-central1'))).toBe(false);
  });

  it('una cuenta sin clave propia va a HHR a crearla; el exceso de intentos lo dice', async () => {
    const pending = harness([config, ['signInWithRutSantiago', json(200, { result: { requiresSetup: true, activationToken: 't' } })]]);
    await expect(pending.client.signIn({ rut: '1-9', password: '1' })).rejects.toThrow('Créala primero en HHR');
    const limited = harness([config, ['signInWithRutSantiago', json(429, { error: { status: 'RESOURCE_EXHAUSTED' } })]]);
    await expect(limited.client.signIn({ rut: '1-9', password: 'x' })).rejects.toThrow('Demasiados intentos');
  });

  it('renueva la sesión y distingue una sesión vencida de una red caída', async () => {
    const ok = harness([config, ['securetoken.googleapis.com', json(200, { id_token: 'nuevo', refresh_token: 'r2', expires_in: '3600' })]]);
    expect(await ok.client.refresh('r')).toEqual({ idToken: 'nuevo', refreshToken: 'r2', expiresIn: 3600 });
    const revoked = harness([config, ['securetoken.googleapis.com', json(400, { error: { message: 'TOKEN_EXPIRED' } })]]);
    await expect(revoked.client.refresh('r')).rejects.toMatchObject({ auth: true });
    const offline = harness([config, ['securetoken.googleapis.com', () => { throw new TypeError('Failed to fetch'); }]]);
    await expect(offline.client.refresh('r')).rejects.not.toMatchObject({ auth: true });
  });

  it('distingue una lista vacía de una respuesta interrumpida', async () => {
    const list = reply => harness([config, ['firestore.googleapis.com', reply]]).client.list('hhrn_1', 'id');
    expect(await list(json(200, {}))).toEqual([]);
    await expect(list(json(200, {documents:null}))).rejects.toThrow();
    await expect(list({ok:true, status:200, json:async () => { throw new SyntaxError(); }})).rejects.toThrow();
  });

  it('lee y escribe en nurse_templates/{uid}/items; un 403 de las reglas no es una sesión vencida', async () => {
    const doc = { name: 'projects/hhr-pruebas/databases/(default)/documents/nurse_templates/hhrn_1/items/abcDEF1234',
      fields: { title: { stringValue: 'Alta' }, body: { stringValue: 'Texto' }, createdAt: { timestampValue: '2026-11-28T10:00:00Z' },
        updatedAt: { timestampValue: '2026-11-28T10:00:00Z' } } };
    const { client, calls } = harness([config, ['/items/abcDEF1234', json(200, {})], ['/items?', json(200, { documents: [doc] })]]);
    expect((await client.list('hhrn_1', 'id')).map(item => item.title)).toEqual(['Alta']);
    await client.put('hhrn_1', 'id', { id: 'abcDEF1234', title: 'Alta', body: 'Texto', createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z' });
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', url: expect.stringContaining('/projects/hhr-pruebas/databases/(default)/documents/nurse_templates/hhrn_1/items/abcDEF1234') });
    const denied = harness([config, ['/items', json(403, {})]]);
    await expect(denied.client.list('hhrn_1', 'id')).rejects.toMatchObject({ denied: true, auth: false });
  });

  it('solo acepta la configuración del proyecto de producción de HHR, y recuerda la última leída', async () => {
    const wrong = harness([['firebase-config', json(200, { apiKey: KEY, projectId: 'otro-proyecto' })]]);
    await expect(wrong.client.settings()).rejects.toThrow('configuración de HHR');
    const first = harness([config]);
    await first.client.settings();
    expect(first.saved['hhr-nurse-templates-config']).toEqual({ apiKey: KEY, projectId: 'hhr-pruebas' });
  });
});
