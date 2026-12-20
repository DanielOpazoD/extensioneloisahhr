// @vitest-environment node
import zlib from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/eloisa-map.js';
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
  });

  it('reuses an open gestionquirurgica.eloisa.cl tab session with zero clicks and rejects foreign flow senders', async () => {
    const nowMs = 1_750_000_000_000;
    const pabToken = makeJwt({ aud: 'Pabellon', exp: Math.floor(nowMs / 1000) + 43200 });
    const fichaToken = makeJwt({ aud: 'FichaMedico', exp: Math.floor(nowMs / 1000) + 3600, unique_name: '12345678' });
    const storage = makeStorage();
    const chrome = makeChromeMock(storage, {
      openTabSession: { token: pabToken, facilityId: 1342, userId: 301, facilityName: 'Hospital Hanga Roa' },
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

    const started = await auth.begin(fichaSender);
    const foreign = await auth.handle(
      { flowId: started.flowId, operation: 'status' },
      { id: 'other-ext', url: started.url, tab: { id: 42 } }
    );
    expect(foreign.ok).toBe(false);
  });
});

describe('HhrPabellonClient', () => {
  it('lists surgeries with Facilty headers, blocks foreign opreId (IDOR), and verifies PDF RUN fail-closed', async () => {
    const session = { token: 'jwt-pab', facilityId: 1342, userId: 301, facilityName: 'Hospital Hanga Roa' };
    const revoke = vi.fn(async () => {});
    const validPdf = makeSyntheticProtocolPdf('11111111-1');
    const foreignPdf = makeSyntheticProtocolPdf('99999999-9');
    let serveForeignPdf = false;

    const fetchImpl = vi.fn(async (url, init) => {
      expect(init.headers.bearer).toBe('jwt-pab');
      expect(init.headers['x-fac-id']).toBe('1342');
      expect(init.headers['x-user-id']).toBe('301');

      if (url.includes('/api/InterventionDischarge/Facilty/1342')) {
        expect(url).toContain('busqueda=111111111');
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
      authorizeEpisode: vi.fn(async () => ({ ok: true })),
      getClinicalReportContext: vi.fn(async () => ({ patientId: '500', patient: { run: '11.111.111-1', name: 'Paciente Prueba' } })),
      fetchImpl,
    });

    const listed = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(listed.ok).toBe(true);
    expect(listed.connected).toBe(true);
    expect(listed.surgeries).toHaveLength(1);
    expect(listed.surgeries[0].opreId).toBe('4077');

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
  });

  it('clears expired Pabellon session cleanly on HTTP 401', async () => {
    const revoke = vi.fn(async () => {});
    const client = HhrPabellonClient.create({
      pabellonAuth: {
        resolveSession: vi.fn(async () => ({ token: 'expired', facilityId: 1342, userId: 301 })),
        revoke,
        begin: vi.fn(),
      },
      authorizeEpisode: vi.fn(async () => ({ ok: true })),
      getClinicalReportContext: vi.fn(async () => ({ patientId: '500', patient: { run: '11111111-1' } })),
      fetchImpl: vi.fn(async () => ({ ok: false, status: 401 })),
    });

    const listed = await client.handleRequest({ action: 'list', encId: '555' }, fichaSender);
    expect(listed.ok).toBe(true);
    expect(listed.connected).toBe(false);
    expect(listed.expired).toBe(true);
    expect(revoke).toHaveBeenCalledTimes(1);
  });
});
