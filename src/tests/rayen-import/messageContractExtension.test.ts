// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import manifest from '../../../extension/manifest.json';
import { loadWorker } from '../support/workerHarness.js';
import '../../../extension/contratos/hhr-origin-policy.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/gestion-camas/gestion-camas-statistical-report-fetcher.js';

interface ValidationResult {
  ok: boolean;
  known: boolean;
  type?: string;
  response?: { code?: string; error?: string };
}

interface MessageContract {
  types: Record<string, string>;
  responses: {
    success: (data?: object) => Record<string, unknown>;
    error: (message: string, code?: string, data?: object) => Record<string, unknown>;
    uncertain: (message: string, data?: object) => Record<string, unknown>;
    sessionRequired: (message: string, data?: object) => Record<string, unknown>;
  };
  validateRuntimeMessage: (message: unknown) => ValidationResult;
  createRuntimeRouter: (
    routes: Record<
      string,
      {
        handle: (message: Record<string, unknown>, sender: unknown) => unknown;
        fallback: string;
      }
    >,
    sources?: { isHhrUrl:(url:unknown)=>boolean; isFichaMedico:(url:unknown)=>boolean }
  ) => (message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => unknown;
}

const contract = (globalThis as typeof globalThis & { HhrRayenMessageContract: MessageContract })
  .HhrRayenMessageContract;

describe('shared Rayen runtime-message contract', () => {
  it('DEC-170 rejects writes from HHR before dispatch, keeping native Ficha actions and reads', async () => {
    const worker = loadWorker();
    await expect(worker.send({type:worker.types.WORKLIST_SCALES, encId:'123'},
      {url:'https://hhr-hospitalizados.app/census'})).resolves.toMatchObject({code:'SOURCE_NOT_ALLOWED'});
    const M = contract.types;
    const ficha = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/123';
    const hhr = 'https://hhr-hospitalizados.app/census';
    const web = { url:hhr, tab:{ url:hhr }, frameId:0 };
    const native = { url:ficha, tab:{ url:ficha }, frameId:0 };
    const handle = vi.fn(() => ({ ok:true }));
    const router = contract.createRuntimeRouter(Object.fromEntries(
      Object.values(M).map(type => [type, { handle, fallback:'failed' }])
    ), {
      isHhrUrl: (globalThis as any).HhrAppOrigins.matchesUrl,
      isFichaMedico: (globalThis as any).HhrEloisaMap.isFichaMedico,
    });
    const send = (message: Record<string, unknown>, sender: unknown) =>
      new Promise(resolve => { expect(router(message, sender, resolve)).toBe(true); });
    const score = { type:M.SCORE_SAVE_REQUEST, encId:'123', batchId:'batch', instrument:'CUDYR', answers:{} };
    for (const sender of [web, {}, { ...native, origin:'https://testinghhr.netlify.app' },
      { ...native, tab:{url:hhr} }, { ...native, frameId:1 }]) {
      await expect(send(score, sender)).resolves.toMatchObject({ code:'SOURCE_NOT_ALLOWED' });
    }
    for (const message of [
      { type:M.HANDOFF_SAVE_REQUEST, encId:'123', batchId:'batch', observation:'test' },
      { type:M.WORKLIST_SCALES, encId:'123' },
      { type:M.NURSING_HANDOFF_EDITOR, id:'id', action:'save', date:'2026-12-17', shift:'day', version:'v', text:'test' },
      { type:M.CLINICAL_ANTECEDENTS_REQUEST, encId:'123', operation:'save' },
      { type:M.PATIENT_DOCUMENT_MANAGER_REQUEST, encId:'123', operation:'edit' },
      { type:M.SCALES_REPORT_REQUEST, encId:'123', action:'save' },
    ]) {
      await expect(send({ ...message, origin:ficha }, web)).resolves.toMatchObject({code:'SOURCE_NOT_ALLOWED'});
    }
    expect(handle).not.toHaveBeenCalled();
    await expect(send(score, native)).resolves.toEqual({ok:true});
    await expect(send({type:M.SCALES_REPORT_REQUEST, encId:'123'}, web)).resolves.toEqual({ok:true});
    await expect(send({type:M.NURSING_HANDOFF_EDITOR, id:'id', action:'hosted-result'}, web)).resolves.toEqual({ok:true});
    expect(handle).toHaveBeenCalledTimes(3);

    // Un origen externo ajeno a HHR y Eloísa queda rechazado en el enrutador central.
    await expect(worker.send(
      { type: M.SURGICAL_PROTOCOL_REQUEST, encId: '123', action: 'list' },
      { url: 'https://evil.example/phish', origin: 'https://evil.example', tab: { id: 9, url: 'https://evil.example/phish' } }
    )).resolves.toMatchObject({ code: 'SOURCE_NOT_ALLOWED' });
  });

  it('registers every service-worker request type once', () => {
    const values = Object.values(contract.types);

    expect(values).toHaveLength(96);
    expect(contract.validateRuntimeMessage({ type: contract.types.SURGICAL_PROTOCOL_REQUEST, encId: '1', action: 'list' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.SURGICAL_PROTOCOL_REQUEST, encId: '1', action: 'read', opreId: '42' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.PABELLON_AUTH_REQUEST, flowId: 'f1', operation: 'status' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.EPISODE_LABS_REQUEST, encId: '1', action: 'read' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.WORKLIST_SCALES, encId: '42' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.WORKLIST_SCALES }).ok).toBe(false);
    const retry = {type:contract.types.WORKLIST_CUDYR_LAST, encId:'42', refresh:true};
    expect(contract.validateRuntimeMessage(retry).ok).toBe(true);
    expect(contract.validateRuntimeMessage({...retry,refresh:'yes'}).ok).toBe(false);
    expect(contract.validateRuntimeMessage({ type: contract.types.WORKLIST_CUDYR_LAST, encId: '42' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.WORKLIST_CUDYR_LAST }).ok).toBe(false);
    expect(contract.types.CARE_USAGE_AUDIT_REQUEST).toBe('RAYEN_CARE_USAGE_AUDIT_REQUEST');
    expect(contract.validateRuntimeMessage({ type: contract.types.CARE_USAGE_AUDIT_REQUEST }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.CARE_USAGE_AUDIT_REQUEST, maxDischarged: 250, period: 'prev-month' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.CARE_USAGE_AUDIT_REQUEST, maxDischarged: 'x' }).ok).toBe(false);
    expect(contract.validateRuntimeMessage({ type: contract.types.CARE_USAGE_AUDIT_REQUEST, period: 30 }).ok).toBe(false);
    expect(contract.types.OPEN_PAGE_REQUEST).toBe('RAYEN_OPEN_PAGE_REQUEST');
    expect(contract.validateRuntimeMessage({ type: contract.types.OPEN_PAGE_REQUEST, target: 'camas' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.OPEN_PAGE_REQUEST }).ok).toBe(false);
    expect(contract.types.LOAD_CENTER_BUNDLE).toBe('RAYEN_LOAD_CENTER_BUNDLE');
    expect(contract.validateRuntimeMessage({ type: contract.types.LOAD_CENTER_BUNDLE }).ok).toBe(true);
    expect(contract.types.EXTENSION_DIAGNOSTIC_REQUEST).toBe('RAYEN_EXTENSION_DIAGNOSTIC_REQUEST');
    expect(contract.validateRuntimeMessage({ type: contract.types.EXTENSION_DIAGNOSTIC_REQUEST }).ok).toBe(true);
    expect(contract.types.REPORT_DEGRADATION).toBe('RAYEN_REPORT_DEGRADATION');
    expect(contract.validateRuntimeMessage({ type: contract.types.REPORT_DEGRADATION, code: 'webpack_drift' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.REPORT_DEGRADATION }).ok).toBe(false);
    expect(contract.types.ELOISA_DRIFT_REPORT).toBe('RAYEN_ELOISA_DRIFT_REPORT');
    expect(contract.validateRuntimeMessage({ type: contract.types.ELOISA_DRIFT_REPORT, report: { schema: 'hhr-eloisa-drift-v1' } }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.ELOISA_DRIFT_REPORT }).ok).toBe(false);
    expect(contract.validateRuntimeMessage({ type: contract.types.CLINICAL_CHECKLIST, encId: '42', request: { action: 'templates' } }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.WORKLIST_RETURN_CONTEXT, action: 'return', entryKeys: [] }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.WORKLIST_RETURN_CONTEXT }).ok).toBe(false);
    // Nursing templates: an action, and only the fields of a template or of the sign-in.
    expect(contract.validateRuntimeMessage({ type: contract.types.NURSE_TEMPLATES, action: 'save', item: { title: 'x', body: 'y' } }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type: contract.types.NURSE_TEMPLATES }).ok).toBe(false);
    expect(contract.types.RAPA_NUI_WEATHER).toBe('RAYEN_RAPA_NUI_WEATHER');
    expect(contract.types.DAILY_BIRTHS).toBe('RAYEN_DAILY_BIRTHS');
    expect(contract.validateRuntimeMessage({ type: contract.types.DAILY_BIRTHS }).ok).toBe(true);
    expect(contract.types.EXTENSION_RELEASE_STATUS).toBe('RAYEN_EXTENSION_RELEASE_STATUS');
    expect(contract.validateRuntimeMessage({ type: contract.types.EXTENSION_RELEASE_STATUS }).ok).toBe(true);
    expect(new Set(values).size).toBe(values.length);
    expect(values.every(value => /^RAYEN_[A-Z0-9_]+$/.test(value))).toBe(true);
  });

  it('requires the document kind and episode for a worklist print', () => {
    const type = contract.types.WORKLIST_DOCUMENT_PRINT_REQUEST;
    expect(contract.validateRuntimeMessage({ type, encId: '140', documentKind: 'prescription' }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type, documentKind: 'indications' }).ok).toBe(false);
    expect(contract.validateRuntimeMessage({ type, encId: '140' }).ok).toBe(false);
  });

  it('accepts valid payloads and rejects malformed known messages', () => {
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.SYNC_BUNDLE_REQUEST,
        requestId: 'sync-1',
        dateStart: '2026-07-24',
        dateEnd: '2026-07-25',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.PATIENT_DOCUMENT_MANAGER_REQUEST,
        encId: '141121',
        operation: 'list',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.PATIENT_DOCUMENT_MANAGER_REQUEST,
        encId: '',
        operation: 'open-document',
      })
    ).toMatchObject({ ok: false, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.SYNC_BUNDLE_REQUEST,
        requestId: 'sync-1',
        dateStart: '2026-07-24',
      })
    ).toMatchObject({ ok: false, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.HANDOFF_SAVE_REQUEST,
        batchId: 'batch-1',
        encId: '141121',
        observation: 'Paciente estable.',
      })
    ).toMatchObject({ ok: true, known: true, type: contract.types.HANDOFF_SAVE_REQUEST });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.HANDOFF_OPTIONS_REQUEST,
        currentEncId: '',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.MANUAL_PATIENT_CODE_REQUEST,
        encId: '141121',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.MANUAL_PATIENT_CODE_REQUEST,
        encId: '',
      })
    ).toMatchObject({ ok: false, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.LAB_SEARCH_REQUEST,
        rutBody: '29219852',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.LAB_SEARCH_REQUEST,
        rutBody: '29.219.852-3',
      })
    ).toMatchObject({ ok: false, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.LAB_SEARCH_REQUEST,
        rutBody: '1234',
      })
    ).toMatchObject({ ok: false, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.STATISTICAL_DISCHARGE_REPORT_REQUEST,
        encId: '141704',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.STATISTICAL_DISCHARGE_REPORT_REQUEST,
        encId: '',
      })
    ).toMatchObject({ ok: false, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.PATIENT_FLOW_REPORT_REQUEST,
        encId: '142040',
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.HISTORY_SCALES_REQUEST,
        encId: '142040',
        censusDate: '2026-07-28',
        lookbackDays: 7,
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.HISTORY_SCALES_REQUEST,
        encId: '142040',
        lookbackDays: '7',
      })
    ).toMatchObject({
      ok: false,
      known: true,
      response: { code: 'INVALID_MESSAGE', error: expect.stringContaining('lookbackDays') },
    });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.DEVICE_REPORT_REQUEST,
        encId: '142040',
        fecha: '2026-07-28',
        acceptEntries: true,
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.DEVICE_REPORT_REQUEST,
        encId: '142040',
        acceptEntries: 'yes',
      })
    ).toMatchObject({
      ok: false,
      known: true,
      response: { code: 'INVALID_MESSAGE', error: expect.stringContaining('acceptEntries') },
    });

    expect(
      contract.validateRuntimeMessage({
        type: contract.types.EGRESO_LOOKUP_REQUEST,
        reqId: 'egreso-1',
        runs: [],
      })
    ).toMatchObject({ ok: true, known: true });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.EGRESO_LOOKUP_REQUEST,
        reqId: 'egreso-invalid-runs',
        runs: '17752753-2',
      })
    ).toMatchObject({
      ok: false,
      known: true,
      response: { code: 'INVALID_MESSAGE', error: expect.stringContaining('runs') },
    });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.EGRESO_LOOKUP_REQUEST,
        runs: [],
      })
    ).toMatchObject({
      ok: false,
      known: true,
      response: { code: 'INVALID_MESSAGE', error: expect.stringContaining('reqId') },
    });
    expect(
      contract.validateRuntimeMessage({
        type: contract.types.NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST,
        encId: '141121',
        patientRun: '17.752.753-1',
        censusDate: '2026-07-19',
        delivery: 'download',
        operation: 'list',
        documentType: 'history',
      })
    ).toMatchObject({ ok: true, known: true });
  });

  it('leaves unknown messages untouched for other extension listeners', () => {
    const sendResponse = vi.fn();
    const router = contract.createRuntimeRouter({});

    expect(router({ type: 'ANOTHER_EXTENSION_MESSAGE' }, {}, sendResponse)).toBeUndefined();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('preserves asynchronous sendResponse semantics and maps operation failures', async () => {
    const sender = { tab: { id: 12 } };
    const handler = vi.fn(async message => ({ opened: message.encId }));
    const sendResponse = vi.fn();
    const router = contract.createRuntimeRouter({
      [contract.types.OPEN_ENCOUNTER_REQUEST]: {
        handle: handler,
        fallback: 'No se pudo abrir el episodio.',
      },
    });

    expect(
      router({ type: contract.types.OPEN_ENCOUNTER_REQUEST, encId: '141121' }, sender, sendResponse)
    ).toBe(true);
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ opened: '141121' }));
    expect(handler).toHaveBeenCalledWith(
      { type: contract.types.OPEN_ENCOUNTER_REQUEST, encId: '141121' },
      sender
    );

    const falsyResponse = vi.fn();
    const falsyRouter = contract.createRuntimeRouter({
      [contract.types.EXTENSION_HEALTH_REQUEST]: {
        handle: () => false,
        fallback: 'No se pudo verificar la extensión.',
      },
    });
    expect(falsyRouter({ type: contract.types.EXTENSION_HEALTH_REQUEST }, {}, falsyResponse)).toBe(
      true
    );
    await vi.waitFor(() => expect(falsyResponse).toHaveBeenCalledWith(false));

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failedResponse = vi.fn();
    const failedRouter = contract.createRuntimeRouter({
      [contract.types.EXTENSION_HEALTH_REQUEST]: {
        handle: () => Promise.reject(new Error('detalle interno sintético')),
        fallback: 'No se pudo verificar la extensión.',
      },
    });
    expect(
      failedRouter({ type: contract.types.EXTENSION_HEALTH_REQUEST }, {}, failedResponse)
    ).toBe(true);
    await vi.waitFor(() =>
      expect(failedResponse).toHaveBeenCalledWith({
        code: 'OPERATION_FAILED', error: 'No se pudo verificar la extensión.',
      })
    );
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith(
      '[HHR] Falló una operación asíncrona de la extensión.', 'No se pudo verificar la extensión.'
    );
    errorSpy.mockRestore();
  });

  it('validates table connection, batch loading and batch save preparation', () => {
    const type = contract.types.NURSING_HANDOFF_TABLE;
    for (const action of ['status', 'connect']) {
      expect(contract.validateRuntimeMessage({ type, action }).ok).toBe(true);
    }
    expect(contract.validateRuntimeMessage({ type, action:'open-rows', episodes:['123'] }).ok).toBe(true);
    expect(contract.validateRuntimeMessage({ type, action:'prepare-save', ids:['editor-sintético'] }).ok).toBe(true);
    for (const action of [undefined, 'read', 'save', 'open-rows', 'prepare-save']) {
      expect(contract.validateRuntimeMessage({ type, action }).ok).toBe(false);
    }
  });

  it('validates the editor action and its fields without changing the authorized sender', async () => {
    const type = contract.types.NURSING_HANDOFF_EDITOR;
    const id = 'id-sintético';
    const sender = { tab: { id: 12 }, frameId: 7, documentId:'editor-sintético' };
    const fields = { date:'2026-11-21', shift:'night', version:'a'.repeat(64) };
    for (const message of [
      { action:'read' }, { action:'read', ...fields, since:fields.version },
      { action:'draft', ...fields }, { action:'save', ...fields, text:'' },
      { action:'hosted-result' }, { action:'close' },
    ]) expect(contract.validateRuntimeMessage({ type, id, ...message }).ok).toBe(true);
    for (const message of [
      { action:'otra-acción' }, { action:'connect-inline' }, { action:'draft' }, { action:'save', ...fields },
      { action:'hosted-result', expiresAt:'mañana' },
    ]) expect(contract.validateRuntimeMessage({ type, id, ...message })).toMatchObject({
      ok:false, known:true, response:{ code:'INVALID_MESSAGE' },
    });
    const handle = vi.fn(() => ({ code:'SOURCE_SESSION_CHANGED', error:'Cambió la sesión.' }));
    const router = contract.createRuntimeRouter({ [type]:{ handle, fallback:'No se pudo continuar.' } });
    const message = { type, id, action:'read' };
    await expect(new Promise(resolve => router(message, sender, resolve))).resolves.toEqual({
      code:'SOURCE_SESSION_CHANGED', error:'Cambió la sesión.',
    });
    expect(handle).toHaveBeenCalledExactlyOnceWith(message, sender);
  });

  it('does not invoke a handler when a known payload is invalid', async () => {
    const handler = vi.fn();
    const sendResponse = vi.fn();
    const router = contract.createRuntimeRouter({
      [contract.types.SYSLAB_LOGIN_REQUEST]: {
        handle: handler,
        fallback: 'No se pudo iniciar sesión.',
      },
    });

    expect(
      router(
        { type: contract.types.SYSLAB_LOGIN_REQUEST, username: 'usuario', password: null },
        {},
        sendResponse
      )
    ).toBe(true);
    await vi.waitFor(() =>
      expect(sendResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'INVALID_MESSAGE',
          error: expect.stringContaining('password'),
        })
      )
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it('provides common response shapes without exposing payload details', () => {
    expect(contract.responses.success({ connected: true })).toEqual({
      connected: true,
      ok: true,
    });
    expect(contract.responses.error(' Falló la operación. ', 'FAILED')).toEqual({
      code: 'FAILED',
      error: 'Falló la operación.',
    });
    expect(contract.responses.uncertain('Sin confirmación')).toEqual({
      state: 'uncertain',
      uncertain: true,
      error: 'Sin confirmación',
    });
    expect(contract.responses.sessionRequired('Inicia sesión')).toEqual({
      state: 'requires-session',
      requiresLogin: true,
      error: 'Inicia sesión',
    });
  });

  it('loads the contract before every runtime caller, wires the worker router and verifies statistical report fetching', async () => {
    const runtimeCallers = new Set([
      'contenido/content-fichamedico.js',
      'contenido/content-gestioncamas.js',
      'contenido/content-hhr.js',
      'contenido/content-hhr-patient-flow.js',
      'contenido/content-hhr-epicrisis.js',
      'contenido/content-hhr-patient-documents.js',
      'contenido/content-hhr-statistical-discharge.js',
      'contenido/content-hhr-statistical-evidence.js',
      'contenido/content-hhr-syslab.js',
      'contenido/content-exam-request-print.js',
      'contenido/content-prescription-print.js',
    ]);

    const runOrder = ['document_start', 'document_end', 'document_idle'];
    const worlds = new Map<string, string[]>();
    for (const entry of manifest.content_scripts || []) {
      const key = `${entry.world || 'ISOLATED'}|${(entry.matches || []).join(',')}`;
      const list = worlds.get(key) || [];
      const order = runOrder.indexOf(entry.run_at || 'document_idle');
      list.push(...(entry.js || []).map(script => `${order}:${script}`));
      worlds.set(key, list);
    }
    for (const scriptsWithOrder of worlds.values()) {
      const scripts = scriptsWithOrder
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(item => item.slice(2));
      if (!scripts.some(script => runtimeCallers.has(script))) continue;
      expect(scripts[0]).toBe('contratos/message-contract.js');
    }
    const patientFlowEntry = manifest.content_scripts?.find(entry =>
      entry.js?.includes('contenido/content-hhr-patient-flow.js')
    );
    expect(patientFlowEntry?.matches).toEqual([
      ...['localhost', '127.0.0.1'].flatMap(host =>
        Array.from({ length: 21 }, (_, index) => `http://${host}:${3000 + index}/*`)
      ),
      'https://hhr-hospitalizados.app/*',
      'https://testinghhr.netlify.app/*',
      'https://hhr-entorno-prueba.netlify.app/*',
      'https://*.netlify.app/*',
    ]);

    const importOrder: string[] = [];
    let routerRegistered = false;
    const worker = loadWorker({
      afterImport(name, ctx) {
        importOrder.push(name);
        if (name === 'contratos/message-contract.js') {
          const orig = ctx.HhrRayenMessageContract.createRuntimeRouter;
          ctx.HhrRayenMessageContract = {
            ...ctx.HhrRayenMessageContract,
            createRuntimeRouter: (routes: Record<string, unknown>, sources: unknown) => {
              routerRegistered = true;
              return orig(routes, sources);
            },
          };
        }
      },
    });
    expect(importOrder.indexOf('contratos/message-contract.js')).toBeGreaterThan(-1);
    expect(importOrder.indexOf('contratos/message-contract.js')).toBeLessThan(
      importOrder.indexOf('clinico/encounter-navigation.js')
    );
    expect(routerRegistered).toBe(true);
    expect(
      worker.listeners.some(([route]) => route === 'chrome.runtime.onMessage')
    ).toBe(true);
    const unauthorizedSnapshot = await worker.send(
      { type: worker.types.SNAPSHOT_REQUEST },
      { url: 'https://evil.example/' }
    );
    expect(unauthorizedSnapshot).toMatchObject({
      code: 'SOURCE_NOT_ALLOWED',
      error: expect.stringMatching(/autoriz|censo|sesión/i),
    });
    const mismatchedTabSender = await worker.send(
      { type: worker.types.SNAPSHOT_REQUEST },
      { url: 'https://fichamedico.rayensalud.cl/dashboard', tab: { id: 1, url: 'https://evil.example/' } }
    );
    expect(mismatchedTabSender).toMatchObject({ code: 'SOURCE_NOT_ALLOWED' });

    const fetchOfficialPdf = vi.fn(async () => ({ buffer: new Uint8Array([37, 80, 68, 70]).buffer }));
    const markSessionVerified = vi.fn(async () => true);
    const record = { apiBase: 'https://hospitalizado.rayensalud.cl/api/', token: 'tok' };
    const fetchReport = (
      globalThis as unknown as {
        HhrGestionCamasStatisticalReportFetcher: {
          create: (deps: Record<string, unknown>) => (encId: string) => Promise<Record<string, unknown>>;
        };
      }
    ).HhrGestionCamasStatisticalReportFetcher.create({
      resolveSession: async () => ({ record }),
      fetchOfficialPdf,
      markSessionVerified,
    });
    const fetched = await fetchReport('141336');
    expect(fetched.buffer).toBeInstanceOf(ArrayBuffer);
    expect(fetchOfficialPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://hospitalizado.rayensalud.cl/api/report/Informe_Estadistico_Egreso_Hospitalario_CARTA.pdf?ENC_ID=141336',
      })
    );
    expect(markSessionVerified).toHaveBeenCalledWith(record);
  });
});
