// @vitest-environment node
import zlib from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { fichaSender as workerFichaSender, loadWorker } from '../support/workerHarness.js';

import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/salud/runtime-loader.js';
import '../../../extension/pabellon/pabellon-protocol-parser.js';
import '../../../extension/pabellon/pabellon-auth.js';
import '../../../extension/pabellon/pabellon-client.js';

const { HhrPabellonAuth, HhrPabellonClient } = globalThis;

const makeJwt = payload => {
  const b64 = obj => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.sig`;
};

const makeStorage = () => {
  const store = new Map();
  return {
    store,
    get: async key => {
      if (typeof key === 'string') return store.has(key) ? { [key]: store.get(key) } : {};
      return Object.fromEntries([...store.entries()]);
    },
    set: async obj => { for (const [k, v] of Object.entries(obj)) store.set(k, v); },
    remove: async key => { store.delete(key); },
  };
};

const makeSyntheticProtocolPdf = run => {
  const stream = [
    'BT\n1 0 0 1 340 1088 Tm\n(Protocolo Operatorio) Tj\nET',
    'BT\n1 0 0 1 20 813 Tm\n(RUN:) Tj\nET',
    `BT\n1 0 0 1 130 813 Tm\n(${run}) Tj\nET`,
    'BT\n1 0 0 1 21 745 Tm\n(Fecha:) Tj\nET',
    'BT\n1 0 0 1 131 745 Tm\n(18-12-2026) Tj\nET',
    'BT\n1 0 0 1 21 340 Tm\n(Detalle Operatorio) Tj\nET',
    'BT\n1 0 0 1 21 310 Tm\n(Cirugia sin incidentes.) Tj\nET',
  ].join('\n');
  const deflated = zlib.deflateSync(Buffer.from(stream, 'latin1'));
  return Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Length ${deflated.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
    deflated,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ]);
};

const fichaSender = {
  tab: { id: 42, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/555' },
  url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/555',
};

const makeChromeMock = (storage, { openTabSession = null } = {}) => ({
  runtime: {
    id: 'ext-id-test',
    getURL: path => `chrome-extension://ext-id-test/${path}`,
  },
  storage: { session: storage },
  tabs: {
    query: vi.fn(async () => (openTabSession ? [{ id: 99, url: 'https://gestionquirurgica.eloisa.cl/' }] : [])),
  },
  scripting: {
    executeScript: vi.fn(async () => [{ result: openTabSession }]),
  },
});

describe('HhrPabellonAuth', () => {
  it('prefills username from Ficha JWT, auto-completes single-role login, and clears password', async () => {
    const nowMs = 1_750_000_000_000;
    const pabToken = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200, unique_name: '12345678' });
    const fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 3600, unique_name: '12345678' });
    const storage = makeStorage();
    const chrome = makeChromeMock(storage);

    const fetchImpl = vi.fn(async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/api/loginpabellon')) {
        expect(body).toEqual({ user: '12345678', password: 'secret-value' });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            responseStatus: 0,
            token: 'first-opaque-token',
            userId: 301,
            user: '12345678',
            healthCarePractitioner: { id: 88 },
            facilitiesRol: [{
              facility: { id: 1342, name: 'Hospital Hanga Roa', domain: 'HHR' },
              practitionerRoleList: [{ id: 10, name: 'Medico', active: true, deleted: false }],
            }],
          }),
        };
      }
      if (url.endsWith('/api/login/AccessFacilityPab')) {
        expect(body).toEqual({
          firstToken: 'first-opaque-token',
          facilityId: 1342,
          userId: 301,
          domain: 'HHR',
          healthCarePractitionerRoleId: 10,
          skipMfa: false,
        });
        return {
          ok: true,
          status: 200,
          json: async () => ({ mfaAuthenticator: null, token: pabToken, userId: 301, user: '12345678' }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const auth = HhrPabellonAuth.create({
      chrome,
      fetchImpl,
      resolveFichaSession: async () => ({ info: { token: fichaToken, facId: 1342, practitionerId: 88 } }),
      now: () => nowMs,
    });

    const started = await auth.begin(fichaSender);
    expect(started.ok).toBe(true);
    expect(started.url).toContain('pabellon-login.html?flow=');

    const dialogSender = { id: 'ext-id-test', url: started.url, tab: { id: 42 } };
    const statusRes = await auth.handle({ flowId: started.flowId, operation: 'status' }, dialogSender);
    expect(statusRes.ok).toBe(true);
    expect(statusRes.state).toBe('credentials');
    expect(statusRes.username).toBe('12345678');

    const loginMsg = { flowId: started.flowId, operation: 'login', username: '12345678', password: 'secret-value' };
    const loginRes = await auth.handle(loginMsg, dialogSender);
    expect(loginRes.ok).toBe(true);
    expect(loginRes.state).toBe('authenticated');
    expect(loginMsg.password).toBe('');

    // Password must never appear anywhere in session storage.
    expect(JSON.stringify([...storage.store.values()])).not.toContain('secret-value');

    const resolved = await auth.resolveSession(fichaSender);
    expect(resolved.token).toBe(pabToken);
    expect(resolved.facilityId).toBe(1342);
    expect(resolved.userId).toBe(301);
    expect(resolved.practitionerId).toBe(88);
  });

  it('reuses an open gestionquirurgica.eloisa.cl tab session with zero clicks and rejects foreign flow senders', async () => {
    const nowMs = 1_750_000_000_000;
    const pabToken = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200 });
    const fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 3600, unique_name: '12345678' });
    const storage = makeStorage();
    const chrome = makeChromeMock(storage, {
      // Real gestionquirurgica.eloisa.cl localStorage only stores bearer + facilityId + facilityName (no userId).
      openTabSession: { token: pabToken, facilityId: 1342, userId: 0, facilityName: 'Hospital Hanga Roa' },
    });

    const auth = HhrPabellonAuth.create({
      chrome,
      fetchImpl: vi.fn(),
      resolveFichaSession: async () => ({ info: { token: fichaToken, facId: 1342, practitionerId: 88 } }),
      now: () => nowMs,
    });

    const session = await auth.resolveSession(fichaSender);
    expect(session?.token).toBe(pabToken);
    expect(session?.source).toBe('tab');
    expect(session?.practitionerId).toBe(88);

    const started = await auth.begin(fichaSender);
    const foreign = await auth.handle(
      { flowId: started.flowId, operation: 'status' },
      { id: 'other-ext', url: started.url, tab: { id: 42 } }
    );
    expect(foreign.ok).toBe(false);
  });

  it('rejects open-tab reuse when facility or JWT clinician mismatches Ficha session', async () => {
    const nowMs = 1_750_000_000_000;
    const otherUserJwt = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200, unique_name: '99999999' });
    const fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 3600, unique_name: '12345678' });
    const storage = makeStorage();
    const chromeOtherUser = makeChromeMock(storage, {
      openTabSession: { token: otherUserJwt, facilityId: 1342, userId: 0, facilityName: 'Hospital Hanga Roa' },
    });
    const authOtherUser = HhrPabellonAuth.create({
      chrome: chromeOtherUser,
      fetchImpl: vi.fn(),
      resolveFichaSession: async () => ({ info: { token: fichaToken, facId: 1342, practitionerId: 88 } }),
      now: () => nowMs,
    });
    expect(await authOtherUser.resolveSession(fichaSender)).toBeNull();

    const sameUserJwt = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200, unique_name: '12345678' });
    const chromeOtherFac = makeChromeMock(storage, {
      openTabSession: { token: sameUserJwt, facilityId: 9999, userId: 0, facilityName: 'Otro Hospital' },
    });
    const authOtherFac = HhrPabellonAuth.create({
      chrome: chromeOtherFac,
      fetchImpl: vi.fn(),
      resolveFichaSession: async () => ({ info: { token: fichaToken, facId: 1342, practitionerId: 88 } }),
      now: () => nowMs,
    });
    expect(await authOtherFac.resolveSession(fichaSender)).toBeNull();
  });
});

describe('HhrPabellonClient', () => {
  it('lists surgeries with Facilty headers, blocks foreign opreId (IDOR), and verifies PDF RUN fail-closed', async () => {
    const session = { token: 'jwt-pab', facilityId: 1342, userId: 301, practitionerId: 88, facilityName: 'Hospital Hanga Roa' };
    const revoke = vi.fn(async () => {});
    const validPdf = makeSyntheticProtocolPdf('11111111-1');
    const foreignPdf = makeSyntheticProtocolPdf('99999999-9');
    let serveForeignPdf = false;

    const fetchImpl = vi.fn(async (url, init) => {
      expect(init.headers.bearer).toBe('jwt-pab');
      expect(init.headers['x-fac-id']).toBe('1342');
      expect(init.headers['x-user-id']).toBe('88');

      if (url.includes('/api/InterventionDischarge/Facilty/1342')) {
        expect(url).toMatch(/\?desde=2015-01-01&hasta=\d{4}-\d{2}-\d{2}&busqueda=111111111$/);
        return {
          ok: true,
          status: 200,
          json: async () => ([{
            patientPreferredIdentifierCode: '111111111',
            patientId: 500,
            encounterId: 555,
            operativeProtocolEntryId: 4077,
            operationTheaterRequestEntryId: 9001,
            interventionDateOperativeProtocol: '2026-12-18',
            intervencion: 'Apendicectomia',
            postDiagnosisName: 'Apendicitis aguda',
            healthCarePractitionerSurgeonName: 'Dra. Prueba Uno',
          }]),
        };
      }
      if (url.includes('/api/InterventionInPabellon/Facilty/1342') || url.includes('/api/InterventionInRecovery/Facilty/1342')) {
        return { ok: true, status: 204 };
      }
      if (url.includes('/api/report/Protocolo_Operatorio.pdf?opre_id=4077')) {
        const bytes = serveForeignPdf ? foreignPdf : validPdf;
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const client = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke, begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({ patientId: '500', patient: { run: '11.111.111-1', name: 'Paciente Prueba' } })),
      fetchImpl,
    });

    const listed = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(listed.ok).toBe(true);
    expect(listed.connected).toBe(true);
    expect(listed.surgeries).toHaveLength(1);
    expect(listed.surgeries[0].opreId).toBe('4077');
    expect(listed.diag?.tier).toBe('full');
    expect(listed.diag?.statuses).toEqual([200]);

    // Foreign opreId not owned by this patient must be rejected fail-closed.
    const idorAttempt = await client.handleRequest({ action: 'read', encId: '555', opreId: '99999' }, fichaSender);
    expect(idorAttempt.ok).toBe(false);

    // Owned opreId returns parsed protocol + PDF base64 + clinical summary.
    const read = await client.handleRequest({ action: 'read', encId: '555', opreId: '4077' }, fichaSender);
    expect(read.ok).toBe(true);
    expect(read.parsed.run).toBe('111111111');
    expect(read.summaryText).toContain('Apendicectomia');
    expect(Buffer.from(read.pdfBase64, 'base64').subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // If the downloaded PDF carries another patient's RUN, reject fail-closed.
    serveForeignPdf = true;
    const mismatch = await client.handleRequest({ action: 'read', encId: '555', opreId: '4077' }, fichaSender);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.error).toContain('RUN');

    // If the downloaded PDF has a valid signature but no readable/verifiable RUN, reject fail-closed.
    const unreadablePdf = Buffer.from('%PDF-1.5\n%%EOF\n', 'latin1');
    fetchImpl.mockImplementationOnce(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => unreadablePdf.buffer.slice(unreadablePdf.byteOffset, unreadablePdf.byteOffset + unreadablePdf.byteLength),
    }));
    const unreadable = await client.handleRequest({ action: 'read', encId: '555', opreId: '4077' }, fichaSender);
    expect(unreadable.ok).toBe(false);
    expect(unreadable.error).toContain('RUN');
  });

  it('fails fast on HTTP 503 outage without cascading retries or reporting empty surgeries, and blocks Passport patients', async () => {
    const session = { token: 'jwt-pab', facilityId: 1342, userId: 0, practitionerId: 88, professionalKey: 'prof-1' };
    const fetch503 = vi.fn(async () => ({ ok: false, status: 503 }));
    const client503 = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: vi.fn(), begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({
        patientId: '500',
        admissionDatetime: '2026-12-18',
        patient: { run: '11.111.111-1', documentType: 'RUN' },
      })),
      fetchImpl: fetch503,
    });
    const outage = await client503.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(outage.ok).toBe(false);
    expect(outage.connected).toBe(true);
    // Only the 3 initial parallel calls (discharge + pabellon + recovery), never 10 cascaded retries.
    expect(fetch503).toHaveBeenCalledTimes(3);

    // Passport patient must be rejected before issuing any Pabellon HTTP call.
    const fetchPassport = vi.fn();
    const clientPassport = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: vi.fn(), begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({
        patientId: '501',
        patient: { run: 'AB1234567', documentType: 'Pasaporte' },
      })),
      fetchImpl: fetchPassport,
    });
    const passportRes = await clientPassport.handleRequest({ action: 'list', encId: '556' }, fichaSender);
    expect(passportRes.ok).toBe(false);
    expect(passportRes.error).toContain('pasaporte');
    expect(fetchPassport).not.toHaveBeenCalled();
  });

  it('isolates active-stage cache across professionals even with userId 0 and coalesces concurrent reads', async () => {
    let activeProf = 'prof-A';
    const fetchImpl = vi.fn(async url => {
      if (url.includes('/api/InterventionDischarge/')) return { ok: true, status: 200, json: async () => [] };
      return { ok: true, status: 200, json: async () => [] };
    });
    const client = HhrPabellonClient.create({
      pabellonAuth: {
        resolveSession: vi.fn(async () => ({
          token: `tok-${activeProf}`,
          facilityId: 1342,
          userId: 0,
          practitionerId: 88,
          professionalKey: activeProf,
        })),
        revoke: vi.fn(),
        begin: vi.fn(),
      },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({
        patientId: '500',
        patient: { run: '11.111.111-1', documentType: 'RUN' },
      })),
      fetchImpl,
    });

    // Two concurrent list calls for prof-A share the 2 active-stage calls instead of issuing 4.
    await Promise.all([
      client.handleRequest({ action: 'list', encId: '555' }, fichaSender),
      client.handleRequest({ action: 'list', encId: '555' }, fichaSender),
    ]);
    const activeCallsA = fetchImpl.mock.calls.filter(([u]) => u.includes('InPabellon') || u.includes('InRecovery'));
    expect(activeCallsA).toHaveLength(2);

    // Switching to prof-B must not reuse prof-A's active-stage cache.
    activeProf = 'prof-B';
    await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    const activeCallsTotal = fetchImpl.mock.calls.filter(([u]) => u.includes('InPabellon') || u.includes('InRecovery'));
    expect(activeCallsTotal).toHaveLength(4);
  });

  it('falls back to single-day discharge query without hasta when range queries return HTTP 204', async () => {
    const fixedNow = Date.parse('2026-12-20T15:00:00Z');
    const session = { token: 'jwt-pab', facilityId: 1342, userId: 301, practitionerId: 88, source: 'tab' };
    const seenUrls = [];

    const fetchImpl = vi.fn(async url => {
      seenUrls.push(String(url));
      if (url.includes('/api/InterventionInPabellon/') || url.includes('/api/InterventionInRecovery/')) {
        return { ok: true, status: 204 };
      }
      if (url.includes('/api/InterventionDischarge/Facilty/1342')) {
        // Simulate Rayen returning HTTP 204 whenever &hasta= is present,
        // and returning the discharged surgery on the exact single-day query without &hasta=.
        if (url.includes('hasta=')) return { ok: true, status: 204 };
        if (url.includes('desde=2026-12-18&busqueda=111111111')) {
          return {
            ok: true,
            status: 200,
            json: async () => ([{
              patientPreferredIdentifierCode: '111111111',
              patientId: 9999, // different cross-service patientId
              encounterId: 8888, // separate surgical encounterId
              operativeProtocolEntryId: 12769,
              interventionDateOperativeProtocol: '2026-12-18T11:00:00',
              intervencion: 'Osteosintesis BI',
              postDiagnosisName: 'Fractura',
              healthCarePractitionerSurgeonName: 'Dr. Prueba',
            }]),
          };
        }
        return { ok: true, status: 200, json: async () => [] };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const client = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: vi.fn(), begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({
        patientId: '500',
        admissionDatetime: '2026-12-18T08:00:00',
        patient: { run: '11.111.111-1', name: 'Paciente Prueba' },
      })),
      fetchImpl,
      now: () => fixedNow,
    });

    const listed = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(listed.ok).toBe(true);
    expect(listed.connected).toBe(true);
    expect(listed.surgeries).toHaveLength(1);
    expect(listed.surgeries[0].opreId).toBe('12769');
    expect(listed.surgeries[0].isCurrentEpisode).toBe(true);
    expect(listed.diag.tier).toBe('single-day');
    expect(listed.diag.statuses.slice(0, 3)).toEqual([204, 204, 204]);
    expect(seenUrls.some(u => u.endsWith('?desde=2026-12-18&busqueda=111111111'))).toBe(true);
  });

  it('clears expired Pabellon session cleanly on HTTP 401', async () => {
    const revoke = vi.fn(async () => {});
    const client = HhrPabellonClient.create({
      pabellonAuth: {
        resolveSession: vi.fn(async () => ({ token: 'expired', facilityId: 1342, userId: 301 })),
        revoke,
        begin: vi.fn(),
      },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({ patientId: '500', patient: { run: '11111111-1' } })),
      fetchImpl: vi.fn(async () => ({ ok: false, status: 401 })),
    });

    const listed = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(listed.ok).toBe(true);
    expect(listed.connected).toBe(false);
    expect(listed.expired).toBe(true);
    expect(revoke).toHaveBeenCalledTimes(1);
  });

  it('rejects when authorizeEpisode returns boolean false', async () => {
    const client = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => null), revoke: vi.fn(), begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => false),
      getClinicalReportContext: vi.fn(),
      fetchImpl: vi.fn(),
    });
    const listed = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(listed.ok).toBe(false);
    const begun = await client.handleRequest({ action: 'begin-login', encId: '555' }, fichaSender);
    expect(begun.ok).toBe(false);
  });

  it('authorizes and completes end-to-end list, begin-login, login, and read through the real background.js worker', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const fichaToken = makeJwt({ aud: 'FichaMedico', exp: nowSec + 3600, unique_name: '12345678' });
    const pabToken = makeJwt({ aud: 'Pabellon', exp: nowSec + 43200, unique_name: '12345678' });
    const sessionStore = new Map();
    const validPdf = makeSyntheticProtocolPdf('11111111-1');

    const worker = loadWorker({
      afterImport: (_name, ctx) => {
        if (ctx.chrome && !ctx.__pabPatched) {
          ctx.__pabPatched = true;
          ctx.DecompressionStream = globalThis.DecompressionStream;
          const baseChrome = ctx.chrome;
          ctx.chrome = new Proxy(baseChrome, {
            get(target, prop) {
              if (prop === 'runtime') {
                return new Proxy(target.runtime, {
                  get(rt, key) {
                    if (key === 'id') return 'ext-real-worker';
                    if (key === 'getURL') return p => `chrome-extension://ext-real-worker/${p}`;
                    return rt[key];
                  },
                });
              }
              if (prop === 'storage') {
                return {
                  local: target.storage.local,
                  session: {
                    get: async k => (typeof k === 'string'
                      ? (sessionStore.has(k) ? { [k]: sessionStore.get(k) } : {})
                      : Object.fromEntries([...sessionStore.entries()])),
                    set: async obj => { for (const [k, v] of Object.entries(obj)) sessionStore.set(k, v); },
                    remove: async k => { sessionStore.delete(k); },
                  },
                };
              }
              if (prop === 'tabs') {
                return new Proxy(target.tabs, {
                  get(tb, key) {
                    if (key === 'query') return async () => [];
                    if (key === 'sendMessage') {
                      return async (_tabId, msg) => {
                        if (msg?.type === 'RAYEN_FM_GET_FETCH_INFO') {
                          return {
                            info: {
                              token: fichaToken,
                              apiOrigin: 'https://fichamedicoback.rayensalud.cl',
                              facId: '1342',
                              practitionerId: '88',
                            },
                          };
                        }
                        return { ready: true };
                      };
                    }
                    return tb[key];
                  },
                });
              }
              return target[prop];
            },
          });
          ctx.fetch = async url => {
            const targetUrl = String(url);
            if (targetUrl.includes('/api/loginpabellon')) {
              return {
                ok: true,
                status: 200,
                json: async () => ({
                  responseStatus: 0,
                  token: 'first-tok',
                  userId: 301,
                  user: '12345678',
                  healthCarePractitioner: { id: 88 },
                  facilitiesRol: [{
                    facility: { id: 1342, name: 'Hospital Hanga Roa', domain: 'HHR' },
                    practitionerRoleList: [{ id: 10, name: 'Medico', active: true, deleted: false }],
                  }],
                }),
              };
            }
            if (targetUrl.includes('/api/login/AccessFacilityPab')) {
              return { ok: true, status: 200, json: async () => ({ mfaAuthenticator: null, token: pabToken, userId: 301, user: '12345678' }) };
            }
            if (targetUrl.includes('/api/encounter/patientHeaderData/')) {
              return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ patID: 500, preferredIdentifierCode: '11111111-1', patName: 'Paciente Prueba' }),
                json: async () => ({ patID: 500, preferredIdentifierCode: '11111111-1', patName: 'Paciente Prueba' }),
                headers: new Headers({ 'content-type': 'application/json' }),
              };
            }
            if (targetUrl.includes('/api/InterventionDischarge/Facilty/1342')) {
              if (!targetUrl.includes('hasta=')) return { ok: true, status: 204 };
              return {
                ok: true,
                status: 200,
                json: async () => ([{
                  patientPreferredIdentifierCode: '111111111',
                  patientId: 500,
                  encounterId: 141336,
                  operativeProtocolEntryId: 4077,
                  operationTheaterRequestEntryId: 9001,
                  interventionDateOperativeProtocol: '2026-12-18',
                  intervencion: 'Osteosintesis BI',
                  postDiagnosisName: 'Fractura',
                  healthCarePractitionerSurgeonName: 'Dra. Prueba',
                }]),
              };
            }
            if (targetUrl.includes('/api/InterventionInPabellon/') || targetUrl.includes('/api/InterventionInRecovery/')) {
              return { ok: true, status: 204 };
            }
            if (targetUrl.includes('/api/report/Protocolo_Operatorio.pdf?opre_id=4077')) {
              return { ok: true, status: 200, arrayBuffer: async () => validPdf.buffer.slice(validPdf.byteOffset, validPdf.byteOffset + validPdf.byteLength) };
            }
            throw new Error(`Unexpected URL in worker test: ${targetUrl}`);
          };
        }
      },
    });

    const sender = workerFichaSender('141336', 7);
    const initial = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'list' }, sender);
    expect(initial).toEqual({ ok: true, connected: false, surgeries: [] });

    const begun = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'begin-login' }, sender);
    expect(begun.ok).toBe(true);
    expect(begun.url).toContain('pabellon-login.html?flow=');

    const dialogSender = { id: 'ext-real-worker', url: begun.url, tab: { id: 7 } };
    const authRes = await worker.send({
      type: worker.types.PABELLON_AUTH_REQUEST,
      flowId: begun.flowId,
      operation: 'login',
      username: '12345678',
      password: 'pw',
    }, dialogSender);
    expect(authRes.ok).toBe(true);
    expect(authRes.state).toBe('authenticated');

    const listed = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'list' }, sender);
    expect(listed.ok).toBe(true);
    expect(listed.connected).toBe(true);
    expect(listed.surgeries).toHaveLength(1);
    expect(listed.surgeries[0].opreId).toBe('4077');

    const read = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'read', opreId: '4077' }, sender);
    expect(read.ok).toBe(true);
    expect(read.parsed.run).toBe('111111111');

    // A Ficha tab open on 141336 cannot query or disconnect a different patient's episode (999999).
    const crossList = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '999999', action: 'list' }, sender);
    expect(crossList.ok).toBe(false);
    const crossDisc = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '999999', action: 'disconnect' }, sender);
    expect(crossDisc.ok).toBe(false);

    // SPA navigation (DEC-177): sender.url can stay on a prior episode while sender.tab.url tracks the open chart.
    const spaNursingSender = {
      id: 'extension',
      frameId: 0,
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/11111',
      tab: { id: 7, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/141336' },
    };
    const spaListed = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'list' }, spaNursingSender);
    expect(spaListed.ok).toBe(true);
    expect(spaListed.connected).toBe(true);

    // A Ficha worklist tab (not on any chart) still fails closed.
    const worklistSender = {
      id: 'extension',
      frameId: 0,
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse',
      tab: { id: 7, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse' },
    };
    const worklistDenied = await worker.send({ type: worker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'list' }, worklistSender);
    expect(worklistDenied.ok).toBe(false);

    // When sender.tab.url lags by one SPA tick, chrome.tabs.get resolves the authoritative active chart URL.
    const liveWorker = loadWorker({
      answers: {
        'chrome.tabs.get': { id: 7, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/141336' },
      },
    });
    const laggedSender = {
      id: 'extension',
      frameId: 0,
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/11111',
      tab: { id: 7, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/11111' },
    };
    const liveInitial = await liveWorker.send({ type: liveWorker.types.SURGICAL_PROTOCOL_REQUEST, encId: '141336', action: 'list' }, laggedSender);
    expect(liveInitial).toEqual({ ok: true, connected: false, surgeries: [] });
  });

  it('detects schema-drifted 200 [{}] rows, incomplete single-day-only 204 coverage, and isolates tokenless professional keys', async () => {
    const nowMs = 1_750_000_000_000;
    const pabToken = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200 });
    const session = { token: pabToken, facilityId: 1342, userId: 301, practitionerId: 88 };
    const driftSpy = vi.fn();

    // 200 [{}] (non-empty array with zero recognizable RUNs) must report drift and fail closed.
    const driftedClient = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: vi.fn(), begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({ patientId: '500', patient: { run: '11.111.111-1' } })),
      onDegradation: driftSpy,
      fetchImpl: vi.fn(async url => (url.includes('Discharge')
        ? { ok: true, status: 200, json: async () => [{ unknownField: 1 }] }
        : { ok: true, status: 204 })),
    });
    const driftedRes = await driftedClient.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(driftedRes.ok).toBe(false);
    expect(driftSpy).toHaveBeenCalledWith('pabellon_payload_drift');

    // When all historical ranges fail with 400 and only single-day returns 204 empty, never claim confirmed empty.
    const partialClient = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: vi.fn(), begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => true),
      getClinicalReportContext: vi.fn(async () => ({
        patientId: '500',
        admissionDatetime: '2026-12-18',
        patient: { run: '11.111.111-1' },
      })),
      fetchImpl: vi.fn(async url => {
        if (url.includes('Discharge') && url.includes('hasta=')) return { ok: false, status: 400 };
        return { ok: true, status: 204 };
      }),
    });
    const partialEmpty = await partialClient.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(partialEmpty.ok).toBe(false);

    // Two clinicians sharing facilityId with opaque tokens and empty practitionerId/unique_name must not share Pabellon session.
    const storage = makeStorage();
    let activeToken = 'opaque-clinician-token-AAAA-1111111111111111';
    const auth = HhrPabellonAuth.create({
      chrome: makeChromeMock(storage),
      fetchImpl: vi.fn(async url => (url.endsWith('/api/loginpabellon')
        ? {
            ok: true, status: 200,
            json: async () => ({
              responseStatus: 0, token: 'first-tok', userId: 301, user: 'u1',
              facilitiesRol: [{ facility: { id: 1342, name: 'HHR', domain: 'HHR' }, practitionerRoleList: [{ id: 10, name: 'Med', active: true }] }],
            }),
          }
        : { ok: true, status: 200, json: async () => ({ mfaAuthenticator: null, token: pabToken, userId: 301, user: 'u1' }) })),
      resolveFichaSession: async () => ({ info: { token: activeToken, facId: 1342, practitionerId: '' } }),
      now: () => nowMs,
    });
    const begun = await auth.begin(fichaSender);
    const login = await auth.handle(
      { flowId: begun.flowId, operation: 'login', username: 'u1', password: 'pw' },
      { id: 'ext-id-test', url: begun.url, tab: { id: 42 } }
    );
    expect(login.ok).toBe(true);
    activeToken = 'opaque-clinician-token-BBBB-2222222222222222';
    expect(await auth.resolveSession(fichaSender)).toBeNull();
  });

  it('keeps Pabellon session across Ficha JWT rotation, never masks 404/all-400/malformed-200 as empty, and authorizes disconnect', async () => {
    const nowMs = 1_750_000_000_000;
    const pabToken = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200, unique_name: '12345678' });
    let fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 3600, unique_name: '12345678', jti: 'tok-1' });
    const storage = makeStorage();
    const chrome = makeChromeMock(storage);
    const auth = HhrPabellonAuth.create({
      chrome,
      fetchImpl: vi.fn(async url => {
        if (url.endsWith('/api/loginpabellon')) {
          return {
            ok: true, status: 200,
            json: async () => ({
              responseStatus: 0, token: 'first-tok', userId: 301, user: '12345678',
              healthCarePractitioner: { id: 88 },
              facilitiesRol: [{ facility: { id: 1342, name: 'HHR', domain: 'HHR' }, practitionerRoleList: [{ id: 10, name: 'Med', active: true }] }],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ mfaAuthenticator: null, token: pabToken, userId: 301, user: '12345678' }) };
      }),
      resolveFichaSession: async () => ({ info: { token: fichaToken, facId: 1342, practitionerId: 88 } }),
      now: () => nowMs,
    });
    const begun = await auth.begin(fichaSender);
    const dialogSender = { id: 'ext-id-test', url: begun.url, tab: { id: 42 } };
    const login = await auth.handle({ flowId: begun.flowId, operation: 'login', username: '12345678', password: 'pw' }, dialogSender);
    expect(login.ok).toBe(true);

    // Routine Ficha JWT rotation for the same professional and facility must keep Pabellon connected.
    fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 7200, unique_name: '12345678', jti: 'tok-2' });
    expect((await auth.resolveSession(fichaSender))?.token).toBe(pabToken);

    // Different professional must still evict the stored session.
    fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 7200, unique_name: '99999999', jti: 'tok-3' });
    expect(await auth.resolveSession(fichaSender)).toBeNull();

    // Malformed 200 (object instead of array), HTTP 404, and all-400 must fail closed (never "empty").
    const session = { token: pabToken, facilityId: 1342, userId: 301, practitionerId: 88 };
    const driftSpy = vi.fn();
    for (const badResponse of [
      { ok: true, status: 200, json: async () => ({ unexpected: true }) },
      { ok: false, status: 404 },
      { ok: false, status: 400 },
    ]) {
      const client = HhrPabellonClient.create({
        pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: vi.fn(), begin: vi.fn() },
        authorizeEpisode: vi.fn(async () => true),
        getClinicalReportContext: vi.fn(async () => ({ patientId: '500', patient: { run: '11.111.111-1' } })),
        onDegradation: driftSpy,
        fetchImpl: vi.fn(async () => badResponse),
      });
      const res = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
      expect(res.ok).toBe(false);
    }
    expect(driftSpy).toHaveBeenCalledWith('pabellon_payload_drift');

    // Disconnect requires episode authorization.
    const revokeSpy = vi.fn();
    const guarded = HhrPabellonClient.create({
      pabellonAuth: { resolveSession: vi.fn(async () => session), revoke: revokeSpy, begin: vi.fn() },
      authorizeEpisode: vi.fn(async () => false),
      getClinicalReportContext: vi.fn(),
      fetchImpl: vi.fn(),
    });
    const denied = await guarded.handleRequest({ action: 'disconnect', encId: '555' }, fichaSender);
    expect(denied.ok).toBe(false);
    expect(revokeSpy).not.toHaveBeenCalled();
  });
});
