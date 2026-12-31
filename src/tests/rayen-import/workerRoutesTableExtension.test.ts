// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/message-contract.js';
import '../../../extension/centro/hhr-request-forms.js';
import '../../../extension/clinico/worker-clinical-handlers.js';
import '../../../extension/salud/worker-routes.js';

type RouteEntry = { handle: (message: Record<string, unknown>, sender: Record<string, unknown>) => unknown; fallback: string };
type WorkerRoutesApi = {
  create: (ctx: Record<string, unknown>) => Record<string, RouteEntry>;
  runtimeRoute: (handle: RouteEntry['handle'], fallback: string) => RouteEntry;
};

const routesApi = () => (globalThis as unknown as { HhrWorkerRoutes: WorkerRoutesApi }).HhrWorkerRoutes;
const messageTypes = () =>
  (globalThis as unknown as { HhrRayenMessageContract: { types: Record<string, string> } }).HhrRayenMessageContract.types;

const buildMockContext = () => {
  const pushNow = vi.fn(async (reason: string) => ({ pushed: reason }));
  const pushAfterCalls: Array<{ reason: string }> = [];
  const pushAfter = vi.fn((fn: (...args: unknown[]) => unknown, reason: string, extract?: (res: unknown) => unknown) => {
    return async (...args: unknown[]) => {
      const result = await fn(...args);
      pushAfterCalls.push({ reason });
      if (extract) extract(result);
      return result;
    };
  });

  const ctx: Record<string, unknown> = {
    messages: messageTypes(),
    healthHeartbeat: { pushNow, pushAfter },
    handleLoadCenterBundle: vi.fn(async () => ({ ok: true })),
    hospitalizedRoster: vi.fn(async () => ({ rows: [] })),
    episodeLabs: vi.fn(async () => ({ reports: [] })),
    evolutionReference: vi.fn(async () => ({ ok:false })),
    evolutionNotes: { handle: vi.fn(async () => ({ notes: [] })) },
    clinicalChecklists: { handle: vi.fn(async () => ({ ok: true })) },
    treatmentValidator: { handle: vi.fn(async () => ({ valid: true })) },
    nurseTemplates: vi.fn(async () => ({ templates: [] })),
    fichaMemory: vi.fn(async () => ({ ok: true })),
    fetchForecast: vi.fn(async () => ({ ok: true })),
    readDailyBirths: vi.fn(async () => ({ ok: true })),
    releaseCheck: { status: vi.fn(async () => ({ available: false })) },
    nursingHandoffPilot: {
      table: vi.fn(async () => ({ ok: true })),
      start: vi.fn(async () => ({ ok: true })),
      operate: vi.fn(async () => ({ ok: true })),
    },
    worklistReturnHandle: vi.fn(async () => ({ ok: true })),
    worklistCudyrLast: vi.fn(async () => ({ status: 'unavailable' })),
    worklistPatientEditor: { start: vi.fn(async () => ({ ok: true })), resume: vi.fn(async () => ({ ok: true })) },
    clinicalReportRuntime: { printWorklistDocument: vi.fn(async () => ({ ok: true })) },
    handleExtensionHealth: vi.fn(async () => ({ ok: true, mode: 'read' })),
    getRuntimeContextForSender: vi.fn(async () => ({ generationId: 'g1' })),
    handleExtensionDiagnostic: vi.fn(async () => ({ ok: true })),
    handleReportDegradation: vi.fn(async () => ({ ok: true, recorded: true })),
    handleEloisaDriftReport: vi.fn(async () => ({ ok: true, recorded: true, sent: false })),
    careUsageAuditRuntime: { handleRequest: vi.fn(async () => ({ ok: true, filename: 'estadistica.xlsx', base64: 'QQ==' })) },
    connectionRepairRuntime: { repair: vi.fn(async () => ({ ok: true, report: { repaired: true } })) },
    captureGestionCamasSession: vi.fn(async () => ({ ok: true })),
    handleGestionCamasDocumentReady: vi.fn(async () => ({ ok: true })),
    handleConnectGestionCamas: vi.fn(async () => ({ ok: true })),
    recentBedsSlot: { clear: vi.fn() },
    handleDisconnectGestionCamas: vi.fn(async () => ({ ok: true })),
    auditDocumentsRuntime: {
      cancelAll: vi.fn(),
      handleRequest: vi.fn(async () => ({ ok: true })),
      cancel: vi.fn(() => ({ ok: true })),
    },
    patientFlowRuntime: {
      revokeAuthorization: vi.fn(async () => ({ revoked: true })),
      route: routesApi().runtimeRoute(vi.fn(async () => ({ ok: true })), 'fallback-flow'),
    },
    urgencyAuth: { revoke: vi.fn(async () => undefined) },
    pabellonAuth: { handle: vi.fn(async () => ({ ok: true })), revoke: vi.fn(async () => undefined) },
    pabellonClient: { handleRequest: vi.fn(async () => ({ ok: true })), clearCaches: vi.fn() },
    readAuthorizedSnapshot: vi.fn(async () => ({ ok: true })),
    handleSyncBundleRequest: vi.fn(async () => ({ ok: true })),
    syncBundleCancellation: { cancel: vi.fn(() => ({ ok: true })) },
    handleOpenEncounter: vi.fn(async () => ({ ok: true })),
    handleEgresoLookup: vi.fn(async () => ({ ok: true, rows: [1] })),
    monthlyCudyrRoutes: vi.fn((rt: WorkerRoutesApi['runtimeRoute']) => ({
      MONTHLY_CUDYR_TEST_ROUTE: rt(vi.fn(async () => ({ cudyr: true })), 'Error CUDYR'),
    })),
    handleStatisticalDischargeReportDownload: vi.fn(async () => ({ ok: true })),
    handleStatisticalDischargeEvidenceRead: vi.fn(async () => ({ ok: true })),
    handleCudyrCategoriesRequest: vi.fn(async () => ({ ok: true })),
    patientDocumentManagerRuntime: { handleRequest: vi.fn(async () => ({ ok: true })) },
    clinicalHandlers: {
      handleDeviceReportRequest: vi.fn(async () => ({ ok: true })),
      handleDeviceReportSave: vi.fn(async () => ({ ok: true })),
      handleScalesReportRequest: vi.fn(async () => ({ ok: true })),
      handleHistoryScalesRequest: vi.fn(async () => ({ ok: true })),
      handleImagingFormPrintRequest: vi.fn(async () => ({ ok: true })),
    },
    handlePatientHeaderRequest: vi.fn(async () => ({ ok: true })),
    handleManualPatientCodeRequest: vi.fn(async () => ({ ok: true })),
    handleCensusListRequest: vi.fn(async () => ({ ok: true })),
    handleVitalsCensusRequest: vi.fn(async () => ({ ok: true })),
    handlePatientClinicalBundleRequest: vi.fn(async () => ({ ok: true })),
    handleClinicalPanelRequest: vi.fn(async () => ({ ok: true })),
    clinicalAntecedentsRuntime: { handleRequest: vi.fn(async () => ({ ok: true })) },
    syslabRuntime: {
      search: vi.fn(async () => ({ ok: true })),
      currentSession: vi.fn(async () => ({ ok: true })),
      login: vi.fn(async () => ({ ok: true })),
      details: vi.fn(async () => ({ ok: true })),
      openPdf: vi.fn(async () => ({ ok: true })),
      downloadPdfBundle: vi.fn(async () => ({ ok: true })),
    },
    documentPreviewJobs: { handle: vi.fn(async () => ({ ok: true })) },
    handlePrescriptionOptionsRequest: vi.fn(async () => ({ ok: true })),
    handlePrescriptionPrintRequest: vi.fn(async () => ({ ok: true })),
    handleCorrectedEpicrisisPrintRequest: vi.fn(async () => ({ ok: true })),
    handleNursingMedicalEpicrisisPrintRequest: vi.fn(async () => ({ ok: true })),
    handleExamRequestCombinePrint: vi.fn(async () => ({ ok: true })),
    handleHospitalizedPrescriptionOptionsRequest: vi.fn(async () => ({ ok: true })),
    handleHospitalizedPrescriptionPrintRequest: vi.fn(async () => ({ ok: true })),
    handleIndicationsPrintRequest: vi.fn(async () => ({ ok: true })),
    handleHospitalizedIndicationsOptionsRequest: vi.fn(async () => ({ ok: true })),
    handleHospitalizedIndicationsPrintRequest: vi.fn(async () => ({ ok: true })),
    handleHospitalizedRegimenOptionsRequest: vi.fn(async () => ({ ok: true })),
    handleHospitalizedRegimenPrintRequest: vi.fn(async () => ({ ok: true })),
    handleHandoffOptionsRequest: vi.fn(async () => ({ ok: true })),
    handleHandoffSaveRequest: vi.fn(async () => ({ ok: true })),
    handleHandoffReportRequest: vi.fn(async () => ({ ok: true })),
    handleScoresOptionsRequest: vi.fn(async () => ({ ok: true })),
    handleScoreFormRequest: vi.fn(async () => ({ ok: true })),
    handleScoreSaveRequest: vi.fn(async () => ({ ok: true })),
    acknowledgeClinicalWrite: vi.fn(async () => ({ ok: true })),
    handleClinicalWriteRecoveryRequest: vi.fn(async () => ({ ok: true })),
  };

  return { ctx, pushNow, pushAfter, pushAfterCalls };
};

describe('HhrWorkerRoutes direct dispatch table coverage (DEC-102)', () => {
  it('returns a frozen table where every route has a callable handler and string fallback', () => {
    const { ctx } = buildMockContext();
    const table = routesApi().create(ctx);

    expect(Object.isFrozen(table)).toBe(true);
    expect(Object.keys(table).length).toBeGreaterThanOrEqual(60);
    expect(table.MONTHLY_CUDYR_TEST_ROUTE).toBeDefined();
    for (const [key, entry] of Object.entries(table)) {
      expect(Object.isFrozen(entry), key).toBe(true);
      expect(typeof entry.handle, key).toBe('function');
      expect(typeof entry.fallback, key).toBe('string');
    }
  });

  it('routes EXTENSION_HEALTH_REQUEST push:true to pushNow and non-push to handleExtensionHealth', async () => {
    const { ctx, pushNow } = buildMockContext();
    const table = routesApi().create(ctx);
    const M = messageTypes();

    await expect(table[M.EXTENSION_HEALTH_REQUEST].handle({ push: true }, {})).resolves.toEqual({ pushed: 'hhr-resumed' });
    expect(pushNow).toHaveBeenCalledWith('hhr-resumed');

    await expect(table[M.EXTENSION_HEALTH_REQUEST].handle({ push: 'true' }, {})).resolves.toEqual({ ok: true, mode: 'read' });
    expect(ctx.handleExtensionHealth).toHaveBeenCalledTimes(1);
  });

  it('revokes urgency auth in finally even when patientFlowRuntime.revokeAuthorization rejects', async () => {
    const { ctx } = buildMockContext();
    const flow = ctx.patientFlowRuntime as { revokeAuthorization: ReturnType<typeof vi.fn> };
    const audit = ctx.auditDocumentsRuntime as { cancelAll: ReturnType<typeof vi.fn> };
    const urgency = ctx.urgencyAuth as { revoke: ReturnType<typeof vi.fn> };
    flow.revokeAuthorization.mockRejectedValueOnce(new Error('revoke_boom'));

    const table = routesApi().create(ctx);
    const sender = { tab: { id: 1 } };
    await expect(table[messageTypes().HHR_SESSION_CHANGED].handle({}, sender)).rejects.toThrow('revoke_boom');
    expect(audit.cancelAll).toHaveBeenCalledTimes(1);
    expect(urgency.revoke).toHaveBeenCalledExactlyOnceWith(sender);
  });

  it('clears recentBedsSlot on GC_DISCONNECT_REQUEST and triggers heartbeat pushAfter', async () => {
    const { ctx, pushAfterCalls } = buildMockContext();
    const table = routesApi().create(ctx);
    const M = messageTypes();

    await table[M.GC_DISCONNECT_REQUEST].handle({}, {});
    expect((ctx.recentBedsSlot as { clear: ReturnType<typeof vi.fn> }).clear).toHaveBeenCalledTimes(1);
    expect(ctx.handleDisconnectGestionCamas).toHaveBeenCalledTimes(1);
    expect(pushAfterCalls.map(c => c.reason)).toContain('gc-disconnected');
  });

  it('preserves reqId on EGRESO_LOOKUP_REQUEST and strictly coerces boolean flags', async () => {
    const { ctx } = buildMockContext();
    const table = routesApi().create(ctx);
    const M = messageTypes();

    const egreso = await table[M.EGRESO_LOOKUP_REQUEST].handle(
      { runs: ['11111111-1'], targets: [], reqId: 'req-42' },
      { tab: { id: 9 } }
    );
    expect(egreso).toEqual({ ok: true, rows: [1], reqId: 'req-42' });

    await table[M.DEVICE_REPORT_REQUEST].handle({ encId: '100', fecha: '2026-12-05', acceptEntries: 'yes' }, {});
    expect((ctx.clinicalHandlers as Record<string, ReturnType<typeof vi.fn>>).handleDeviceReportRequest)
      .toHaveBeenCalledWith({ encId: '100', fecha: '2026-12-05', acceptEntries: false });

    await table[M.SYSLAB_STATUS_REQUEST].handle({ verifyNetwork: 1 }, {});
    expect((ctx.syslabRuntime as Record<string, ReturnType<typeof vi.fn>>).currentSession)
      .toHaveBeenCalledWith({ verifyNetwork: false });

    await table[M.GC_CONNECT_REQUEST].handle({ renew: true }, {});
    expect(ctx.handleConnectGestionCamas).toHaveBeenCalledWith({ renew: true });
  });

  it('scopes hospitalized batch print payloads without leaking extra keys', async () => {
    const { ctx } = buildMockContext();
    const table = routesApi().create(ctx);
    const M = messageTypes();

    await table[M.HOSPITALIZED_PRESCRIPTION_PRINT_REQUEST].handle(
      { batchId: 'b1', encIds: ['141121'], printFormat: 'compact', preview: true, unexpected: 'drop-me' },
      { tab: { id: 7 } }
    );
    expect(ctx.handleHospitalizedPrescriptionPrintRequest).toHaveBeenCalledWith({
      batchId: 'b1',
      encIds: ['141121'],
      printFormat: 'compact',
      preview: true,
      sender: { tab: { id: 7 } },
    });

    await table[M.HOSPITALIZED_INDICATIONS_PRINT_REQUEST].handle(
      { batchId: 'b2', encIds: ['141122'], extra: 123 },
      { tab: { id: 8 } }
    );
    expect(ctx.handleHospitalizedIndicationsPrintRequest).toHaveBeenCalledWith({
      batchId: 'b2',
      encIds: ['141122'],
      sender: { tab: { id: 8 } },
    });
  });

  it('forwards optional diagnosis override in IMAGING_FORM_PRINT_REQUEST and applies it across all 3 PDFs (DEC-116)', async () => {
    const { ctx } = buildMockContext();
    const table = routesApi().create(ctx);
    const M = messageTypes();

    await table[M.IMAGING_FORM_PRINT_REQUEST].handle(
      { encId: '141121', doc: 'encuesta', physician: 'Dr. Opazo', diagnosis: 'Sospecha TEP', marks: [] },
      { tab: { id: 4 } }
    );
    expect((ctx.clinicalHandlers as Record<string, ReturnType<typeof vi.fn>>).handleImagingFormPrintRequest)
      .toHaveBeenCalledWith({
        encId: '141121',
        doc: 'encuesta',
        physician: 'Dr. Opazo',
        diagnosis: 'Sospecha TEP',
        marks: [],
        sender: { tab: { id: 4 } },
        preview: undefined,
      });

    const handlersFactory = (globalThis as unknown as {
      HhrWorkerClinicalHandlers: { create: (deps: Record<string, unknown>) => { handleImagingFormPrintRequest: (args: Record<string, unknown>) => Promise<Record<string, unknown>> } };
      HhrRequestForms: Record<string, unknown>;
    });
    const filledViews: Array<{ doc: string; diagnostico: string }> = [];
    const handlers = handlersFactory.HhrWorkerClinicalHandlers.create({
      chromeApi: { runtime: { getURL: (p: string) => `chrome-extension://test/${p}` } },
      fetchWithTimeout: vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })),
      getClinicalReportContext: vi.fn(async () => ({
        patient: { name: 'Ana Riroroko', run: '12345678-5', birthDate: '1980-02-01', diagnosis: 'Neumonía basal' },
      })),
      prescriptionPrint: { formatRun: (run: string) => run },
      requestForms: handlersFactory.HhrRequestForms,
      imagingPrint: {
        fill: vi.fn(async (template: { id: string }, _buf: ArrayBuffer, view: { diagnostico: string }) => {
          filledViews.push({ doc: template.id, diagnostico: view.diagnostico });
          return new Uint8Array([1, 2, 3]);
        }),
      },
      openPdfPrintDialog: vi.fn(async () => ({ ok: true })),
    });

    for (const doc of ['solicitud', 'encuesta', 'consentimiento']) {
      const res = await handlers.handleImagingFormPrintRequest({
        encId: '141121',
        doc,
        physician: 'Dr. Opazo',
        diagnosis: '  Sospecha de TEP  ',
        marks: [],
        sender: {},
      });
      expect(res).toEqual({ ok: true });
    }
    await handlers.handleImagingFormPrintRequest({ encId: '141121', doc: 'solicitud', physician: '', diagnosis: '', marks: [], sender: {} });
    await handlers.handleImagingFormPrintRequest({ encId: '141121', doc: 'solicitud', physician: '', marks: [], sender: {} });

    expect(filledViews).toEqual([
      { doc: 'solicitud', diagnostico: 'Sospecha de TEP' },
      { doc: 'encuesta', diagnostico: 'Sospecha de TEP' },
      { doc: 'consentimiento', diagnostico: 'Sospecha de TEP' },
      { doc: 'solicitud', diagnostico: '' },
      { doc: 'solicitud', diagnostico: 'Neumonía basal' },
    ]);

    const invalid = await handlers.handleImagingFormPrintRequest({
      encId: '141121',
      doc: 'solicitud',
      diagnosis: 'x'.repeat(181),
      marks: [],
      sender: {},
    });
    expect(invalid).toEqual({ error: 'Diagnóstico no válido.' });
  });
});
