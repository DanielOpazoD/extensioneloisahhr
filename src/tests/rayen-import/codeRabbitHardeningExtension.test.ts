// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/clinico/clinical-scales-derivation.js';
import '../../../extension/centro/official-pdf-reading.js';
import '../../../extension/centro/prescription-print.js';
import '../../../extension/salud/health-check.js';
import '../../../extension/salud/connection-relay-recovery.js';
import '../../../extension/salud/hhr-connection-action-model.js';
import '../../../extension/salud/hhr-connection-repair-controls.js';
import '../../../extension/salud/hhr-connection-presentation.js';
import '../../../extension/salud/hhr-connection-center-runtime.js';
import '../../../extension/salud/runtime-loader.js';
import '../../../extension/gestion-camas/gestion-camas-session.js';
import '../../../extension/gestion-camas/gestion-camas-health.js';
import '../../../extension/gestion-camas/gestion-camas-runtime.js';
import '../../../extension/gestion-camas/gestion-camas-egreso-lookup.js';
import '../../../extension/clinico/clinical-handoff-runtime.js';
import '../../../extension/clinico/clinical-batch-print-runtime.js';
import '../../../extension/fichamedico/fichamedico-patient-context.js';
import '../../../extension/fichamedico/fichamedico-session-dom-helpers.js';
import '../../../extension/fichamedico/fichamedico-isolation-normalization.js';
import '../../../extension/fichamedico/fichamedico-treating-physician-sources.js';
import '../../../extension/fichamedico/fichamedico-treating-physician-normalization.js';
import '../../../extension/fichamedico/fichamedico-diagnosis-coding.js';
import '../../../extension/fichamedico/fichamedico-normalization.js';
import '../../../extension/syslab/syslab-runtime.js';
import '../../../extension/centro/hhr-center-shell-runtime.js';
import '../../../extension/centro/hhr-lab-request-patient.js';
import '../../../extension/centro/hhr-lab-analysis-view.js';
import '../../../extension/centro/hhr-lab-center.js';
import '../../../extension/centro/hhr-request-forms.js';
import '../../../extension/centro/hhr-imaging-request-view.js';
import '../../../extension/centro/hhr-imaging-center.js';

const createMemorySessionStorage = (initial: Record<string, unknown> = {}) => {
  const store = new Map<string, unknown>(Object.entries(initial));
  return {
    store,
    get: vi.fn(async (keys?: string | string[] | null) => {
      if (keys == null) return Object.fromEntries(store.entries());
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) if (store.has(k)) out[k] = store.get(k);
      return out;
    }),
    set: vi.fn(async (values: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(values)) store.set(k, v);
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    }),
  };
};

describe('CodeRabbit clinical integration hardening (behavioral)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the short health budget for both tab and backend session verification', async () => {
    const g = globalThis as Record<string, any>;
    const healthProbeTimeoutMs = 1750;
    const record = {
      token: 'Bearer gc-token',
      apiBase: 'https://hospbackend.rayensalud.cl',
      facId: '1',
      sourceTabId: 7,
      lastVerifiedAt: 0,
    };
    const requestLiveSession = vi.fn(async () => ({ record }));
    const verifySession = vi.fn(async () => ({ record: { ...record, lastVerifiedAt: Date.now() } }));
    const readSession = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(record);

    const health = g.HhrGestionCamasHealth.create({
      chromeApi: {
        tabs: {
          query: async () => [{ id: 7, url: 'https://hospitalizado.rayensalud.cl/', active: true }],
          sendMessage: async () => ({ ready: true, bridgeVersion: '1', bridgeGeneration: 'g1', pageState: 'ready' }),
        },
      },
      extensionHealth: g.HhrExtensionHealth,
      withTimeout: <T>(p: Promise<T>) => p,
      healthProbeTimeoutMs,
      matchPattern: 'https://hospitalizado.rayensalud.cl/*',
      session: {
        isUsable: (r: unknown) => Boolean(r),
        isVerificationFresh: () => false,
        publicStatus: () => ({ status: 'ready', reason: 'connected' }),
      },
      readSession,
      clearUnusableSession: vi.fn(async () => null),
      requestLiveSession,
      verifySession,
      readFichaScope: vi.fn(async () => ({ facId: '1' })),
      pairWithFicha: vi.fn(async (r: unknown) => ({ record: r })),
    });

    await health('gen-1', undefined, { verifySessions: true });
    expect(requestLiveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        verificationTimeoutMs: healthProbeTimeoutMs,
        tabTimeoutMs: healthProbeTimeoutMs,
      })
    );
    expect(verifySession).toHaveBeenCalledWith(record, healthProbeTimeoutMs);
  });

  it('CUDYR refreshes the open Camas tab even with a fresh cache and pairs only with the requesting Ficha', async () => {
    const g = globalThis as Record<string, any>;
    const info = { token:'Bearer fresh', apiBase:'https://hospbackend.rayensalud.cl', facId:'1' };
    const record = { ...info, token:'Bearer old', sourceTabId:4, lastVerifiedAt:Date.now(), fichaScope:'1:42:2' };
    const storage = createMemorySessionStorage({ [g.HhrGestionCamasSession.SESSION_STORAGE_KEY]:record });
    const sender = { tab:{id:5} };
    const readFichaFetchInfo = vi.fn(async () => ({info:{facId:'1', practitionerId:'42', practitionerRoleId:'2', identityVerified:true}}));
    const sendMessage = vi.fn(async (_id, message) => message.type === 'RAYEN_GC_GET_FETCH_INFO' ? { info } : {ready:true});
    const gc = g.HhrGestionCamasRuntime.create({
      chrome: {storage:{session:storage}, tabs:{query:async()=>[{id:4}],sendMessage}, windows:{create:vi.fn(),remove:vi.fn()}},
      session:g.HhrGestionCamasSession, extensionHealth:g.HhrExtensionHealth, readFichaFetchInfo,
      withTimeout:<T>(p: Promise<T>) => p, fetchWithTimeout:async()=>({ok:true}),
      backendRequestTimeoutMs:10000, tabMessageTimeoutMs:5000, healthProbeTimeoutMs:2000,
    });
    const options = {requireFichaScope:true, fichaSender:sender};
    expect((await gc.resolveSession(options)).record.token).toBe(record.token);
    expect(sendMessage).not.toHaveBeenCalled();
    const latest = await gc.resolveSession({...options, refreshScope:record.fichaScope});
    expect(latest.record).toMatchObject({token:info.token, fichaScope:record.fichaScope});
    expect(readFichaFetchInfo).toHaveBeenLastCalledWith(sender);
  });

  it('separates expired (401) and forbidden (403) sessions and forwards only approved egreso metadata', async () => {
    const g = globalThis as Record<string, any>;
    const record = {
      token: 'Bearer gc-secret',
      apiBase: 'https://hospbackend.rayensalud.cl',
      facId: '1',
      sourceTabId: 4,
      connectionAttemptId: 'att-1',
    };
    const storage = createMemorySessionStorage({
      [g.HhrGestionCamasSession.SESSION_STORAGE_KEY]: record,
    });
    const gcRuntime = g.HhrGestionCamasRuntime.create({
      chrome: {
        storage: { session: storage },
        tabs: { query: vi.fn(async () => []), sendMessage: vi.fn() },
        windows: { create: vi.fn(), remove: vi.fn() },
      },
      session: g.HhrGestionCamasSession,
      readFichaFetchInfo: vi.fn(async () => ({})),
      extensionHealth: g.HhrExtensionHealth,
      withTimeout: <T>(p: Promise<T>) => p,
      fetchWithTimeout: vi.fn(),
      backendRequestTimeoutMs: 10_000,
      tabMessageTimeoutMs: 5_000,
      healthProbeTimeoutMs: 2_000,
    });

    await expect(gcRuntime.classifyRejection({ status: 403 }, record)).resolves.toBe('forbidden');
    expect(storage.store.has(g.HhrGestionCamasSession.SESSION_STORAGE_KEY)).toBe(true);
    await expect(gcRuntime.classifyRejection({ status: 401 }, record)).resolves.toBe('expired');
    expect(storage.store.has(g.HhrGestionCamasSession.SESSION_STORAGE_KEY)).toBe(false);

    const picked = g.HhrGestionCamasEgresoLookup.pickMetadata({
      id: 99,
      encounterId: '141121',
      dateDischarge: '2026-11-30',
      isDead: false,
      dischargeTypeName: 'Alta Médica',
      patientName: 'Paciente Sensible',
      rut: '12.345.678-9',
      diagnosis: 'Confidencial',
      nestedObject: { leaked: true },
      extraFn: () => 'no',
    });
    expect(picked).toEqual({
      id: 99,
      encounterId: '141121',
      dateDischarge: '2026-11-30',
      isDead: false,
      dischargeTypeName: 'Alta Médica',
    });
    expect(picked).not.toHaveProperty('patientName');
    expect(picked).not.toHaveProperty('rut');
    expect(picked).not.toHaveProperty('diagnosis');
  });

  it('requires server claims for both medical and nursing handoff access', async () => {
    const g = globalThis as Record<string, any>;
    const storage = createMemorySessionStorage();
    const info = {
      apiOrigin: 'https://fichamedicoback.rayensalud.cl',
      token: 'Bearer fm-token',
      facId: '1',
      practitionerId: '42',
      practitionerRoleId: '9',
      identityVerified: true,
    };
    let grantedClaims: string[] = ['Ver_Cambio_Turno'];
    const runtime = g.HhrClinicalHandoffRuntime.create({
      chrome: { storage: { session: storage } },
      crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' },
      fetchWithTimeout: vi.fn(async () => ({ status: 204, ok: true })),
      getFichaFetchInfo: vi.fn(async () => ({ info })),
      resolveSessionHandoffKind: () => 'medical',
      fetchFichaClaims: vi.fn(async () => ({ claims: grantedClaims })),
      hasFichaClaim: (result: { claims?: string[] }, name: string) =>
        Boolean(result?.claims?.includes(name)),
      fetchActiveHospitalizedPatients: vi.fn(async () => ({
        patients: [{ encounterId: '141121', name: 'Paciente Prueba' }],
      })),
      mapWithConcurrency: async <T, R>(items: T[], _n: number, fn: (item: T) => Promise<R>) =>
        Promise.all(items.map(fn)),
      serializeClinicalWriteProtection: vi.fn(async () => null),
      withClinicalWriteLock: async (_k: string, fn: () => Promise<unknown>) => fn(),
      verifyEncounterStillHospitalized: vi.fn(async () => ({ ok: true })),
      clinicalRecordKey: (k: string, e: string) => `${k}:${e}`,
      collectClinicalTimestampBaseline: () => new Set(),
      hasNewClinicalTimestamp: () => true,
      fetchOfficialPdf: vi.fn(),
      openPdfPrintDialog: vi.fn(),
      prescriptionPrint: g.HhrPrescriptionPrint,
      now: () => 1_700_000_000_000,
      wait: async () => {},
    });

    const withoutWriteClaim = await runtime.handleOptionsRequest({ currentEncId: '141121' });
    expect(withoutWriteClaim.canWrite).toBe(false);

    const deniedSave = await runtime.handleSaveRequest({
      batchId: withoutWriteClaim.batchId,
      encId: '141121',
      observation: 'Evolución clínica',
    });
    expect(deniedSave.error).toContain('no tiene permiso');

    grantedClaims = ['Ver_Cambio_Turno', 'Ingresar_Cambio_Turno'];
    const withWriteClaim = await runtime.handleOptionsRequest({ currentEncId: '141121' });
    expect(withWriteClaim.canWrite).toBe(true);
  });

  it('normalizes session expiry from ISO dates and numeric timestamps', () => {
    const g = globalThis as Record<string, any>;
    expect(g.HhrFichaMedicoNormalization.normalizeSessionExpiry({ expires: '2026-12-01T20:00:00Z' }, {})).toBe(
      Date.parse('2026-12-01T20:00:00Z')
    );
    expect(g.HhrFichaMedicoNormalization.normalizeSessionExpiry({ expirationDate: '2026-12-01T21:00:00Z' }, {})).toBe(
      Date.parse('2026-12-01T21:00:00Z')
    );
    expect(g.HhrFichaMedicoNormalization.normalizeSessionExpiry({}, { expiresAt: 1_900_000_000 })).toBe(
      1_900_000_000_000
    );
  });

  it('re-enables reconnect after forgetting a Gestão de Camas session', async () => {
    const g = globalThis as Record<string, any>;
    const sendMessage = vi.fn(async (msg: { type: string }) => {
      if (msg.type === 'EXTENSION_HEALTH_REQUEST') {
        return {
          version: '0.48.337',
          protocolVersion: 5,
          runtimeGeneration: 'gen-test-1',
          fichaMedico: { status: 'ready', reason: 'connected' },
          gestionCamas: { status: 'ready', reason: 'connected', connected: true, hasSession: true, canForget: true },
          hhr: { status: 'ready', reason: 'connected' },
        };
      }
      return { ok: true };
    });
    const runtime = g.HhrConnectionCenterRuntime.create({
      documentRef: document,
      windowRef: window,
      runtimeMessages: {
        EXTENSION_HEALTH_REQUEST: 'EXTENSION_HEALTH_REQUEST',
        GC_CONNECT_REQUEST: 'GC_CONNECT_REQUEST',
        GC_DISCONNECT_REQUEST: 'GC_DISCONNECT_REQUEST',
        CONNECTION_REPAIR_REQUEST: 'CONNECTION_REPAIR_REQUEST',
      },
      sendMessage,
      setLiveRegion: (el: HTMLElement, text: string) => {
        el.textContent = text;
      },
      connectionInitials: () => 'HHR',
      connectionTimeLabel: () => '12:00',
      operationsBarId: 'hhr-clinical-operations-bar',
    });

    const root = document.createElement('div');
    root.dataset.activeModule = 'connection';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.appendChild(root);
    runtime.renderConnectionCenter(root, '141121');

    const forget = root.querySelector<HTMLButtonElement>('.hhr-connection-forget')!;
    const forgetConfirm = root.querySelector<HTMLElement>('.hhr-connection-forget-confirm')!;
    const forgetProceed = root.querySelector<HTMLButtonElement>('.hhr-connection-forget-proceed')!;
    const connect = root.querySelector<HTMLButtonElement>('.hhr-connection-connect')!;
    await vi.waitFor(() => expect(forget.hidden).toBe(false));
    forget.click();
    expect(forgetConfirm.hidden).toBe(false);
    expect(sendMessage).not.toHaveBeenCalledWith({ type: 'GC_DISCONNECT_REQUEST' });
    forgetProceed.click();
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({ type: 'GC_DISCONNECT_REQUEST' });
      expect(connect.disabled).toBe(false);
    });
    runtime.dispose();
  });

  it('isolates Ficha session cache keys with SHA-256 and restricts Syslab batches to the owning tab', async () => {
    const g = globalThis as Record<string, any>;
    const patientContext = g.HhrFichaMedicoPatientContext.create({
      crypto: webcrypto,
      TextEncoder,
      resolveSession: vi.fn(),
      fetchPatientHeader: vi.fn(),
      fetchActiveEncounterRows: vi.fn(),
      fetchScalesReportWithInfo: vi.fn(),
      prescriptionPrint: g.HhrPrescriptionPrint,
      warn: vi.fn(),
      now: () => Date.now(),
    });

    const keyA = await patientContext.fichaSessionCacheKey(
      { token: 'Bearer token-a', apiOrigin: 'https://fichamedicoback.rayensalud.cl', facId: '1', practitionerId: '10' },
      { tab: { id: 1 } }
    );
    const keyA2 = await patientContext.fichaSessionCacheKey(
      { token: 'Bearer token-a', apiOrigin: 'https://fichamedicoback.rayensalud.cl', facId: '1', practitionerId: '10' },
      { tab: { id: 1 } }
    );
    const keyB = await patientContext.fichaSessionCacheKey(
      { token: 'Bearer token-b', apiOrigin: 'https://fichamedicoback.rayensalud.cl', facId: '1', practitionerId: '10' },
      { tab: { id: 1 } }
    );
    expect(keyA).toBe(keyA2);
    expect(keyA).not.toBe(keyB);
    expect(keyA).not.toContain('token-a');

    const batchId = '22222222-2222-4222-8222-222222222222';
    const syslabStorage = createMemorySessionStorage({
      [`hhr-lab-batch-${batchId}`]: {
        createdAt: Date.now(),
        senderTabId: 11,
        rutBody: '12345678',
        exams: [{ id: '1', date: '01-12-2026', exams: 'Hemograma' }],
      },
    });
    const syslab = g.HhrSyslabRuntime.create({
      chrome: { storage: { session: syslabStorage } },
      offscreenCoordinator: { request: vi.fn() },
      labViewer: { normalizeRutBody: (v: string) => v },
      syslabSessionTransport: { create: () => ({ currentSession: vi.fn(), resolve: vi.fn() }) },
      syslabPdfBundle: { download: vi.fn(), buildFilename: vi.fn(), createHandler: vi.fn(() => vi.fn()) },
      withTimeout: <T>(p: Promise<T>) => p,
    });
    const crossTab = await syslab.details({ batchId, examIds: ['1'], sender: { tab: { id: 22 } } });
    expect(crossTab.error).toContain('no pertenece a esta pestaña');
  });

  it('preserves selected patient across module switches and rejects stale async lab renders', async () => {
    const g = globalThis as Record<string, any>;
    const openOperationsCenter = vi.fn();
    const shell = g.HhrCenterShellRuntime.create({
      modalId: 'hhr-prescription-print-modal',
      closeModal: () => true,
      ensureStyles: () => {},
      getClinicalGuard: () => ({ dirty: new Set(), pending: new Set(), uncertain: new Set() }),
      runClinicalTransition: (_root: HTMLElement, action: () => void) => {
        action();
        return true;
      },
      trapModalFocus: () => {},
      currentRouteEncounterId: () => '141121',
      normalizedText: (v: unknown) => String(v || '').toLowerCase(),
      sendMessage: vi.fn(async () => ({})),
      runtimeMessages: {},
      openPrescriptionCenter: vi.fn(),
      openHospitalizedDocuments: vi.fn(),
      openOperationsCenter,
    });

    const root = shell.prepareCenterModalRoot({ activeModule: 'lab', encId: '141121' })!;
    root.dataset.selectedEncounterId = '141999';
    root.querySelector<HTMLButtonElement>('.hhr-center-nav-button[data-module="imaging"]')!.click();
    expect(openOperationsCenter).toHaveBeenCalledWith('imaging', '141999', undefined, root, undefined);

    let resolveLate!: (value: unknown) => void;
    const fetchPatientHeaderView = vi.fn(
      () => new Promise(resolve => { resolveLate = resolve; })
    );
    const lab = g.HhrLabCenterRuntime.create({
      labHelper: {},
      labRequestPatient: g.HhrLabRequestPatient,
      requestForms: g.HhrRequestForms,
      runtimeMessages: {},
      runClinicalTransition: vi.fn(),
      normalizedText: (v: unknown) => String(v || '').toLowerCase(),
      sendMessage: vi.fn(async () => ({})),
      setLiveRegion: (el: HTMLElement, text: string) => { el.textContent = text; },
      fetchPatientHeaderView,
    });
    lab.renderLabRequestView(root, '141999');
    root.dataset.selectedEncounterId = '142000';
    resolveLate({ patient: { name: 'Paciente Anterior' }, view: { name: 'Paciente Anterior' } });
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector('.hhr-center-main')?.textContent).not.toContain('Paciente Anterior');
  });

  it('keeps transient request selections out of clinical-write guards and preserves imaging keyboard focus', async () => {
    const g = globalThis as Record<string, any>;
    const runClinicalTransition = vi.fn();
    const root = document.createElement('div');
    root.dataset.activeModule = 'lab';
    root.dataset.selectedEncounterId = '141121';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.appendChild(root);

    const lab = g.HhrLabCenterRuntime.create({
      labHelper: {},
      labRequestPatient: g.HhrLabRequestPatient,
      requestForms: g.HhrRequestForms,
      runtimeMessages: {},
      runClinicalTransition,
      normalizedText: (v: unknown) => String(v || '').toLowerCase(),
      sendMessage: vi.fn(async () => ({})),
      setLiveRegion: (el: HTMLElement, text: string) => { el.textContent = text; },
      fetchPatientHeaderView: vi.fn(async () => ({ patient: { name: 'Ana' }, view: { name: 'Ana' } })),
    });
    lab.renderLabRequestView(root, '141121');
    const others = root.querySelector<HTMLInputElement>('.hhr-labreq-otros')!;
    others.value = 'Hemocultivo';
    others.dispatchEvent(new Event('input', { bubbles: true }));
    expect(runClinicalTransition).not.toHaveBeenCalled();

    root.dataset.activeModule = 'imaging';
    const imaging = g.HhrImagingCenterRuntime.create({
      requestForms: g.HhrRequestForms,
      runtimeMessages: {},
      sendMessage: vi.fn(async () => ({ ok: true })),
      setLiveRegion: (el: HTMLElement, text: string) => { el.textContent = text; },
      fetchPatientHeaderView: vi.fn(async () => ({ patient: { name: 'Ana' }, view: { name: 'Ana' } })),
    });
    imaging.renderImagingCenter(root, '141121');
    await Promise.resolve();
    await Promise.resolve();
    const canvas = root.querySelector<HTMLElement>('.hhr-imaging-canvas')!;
    expect(canvas.getAttribute('role')).toBe('group');
    expect(canvas.getAttribute('tabindex')).toBe('0');
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(root.querySelectorAll('.hhr-imaging-mark')).toHaveLength(1);
  });

  it('caps prescription batches at 24, reuses verified sessions with lastUsedAt refresh, and allows compact fallback', async () => {
    const g = globalThis as Record<string, any>;
    let nowMs = 1_800_000_000_000;
    const initial: Record<string, unknown> = {
      'hhr-prescription-batch-expired-0000000000000000': {
        allowedEncounterIds: ['1'],
        createdAt: nowMs - 10_000,
        sessionKey: 'sess-1',
        expiresAt: nowMs - 1,
      },
    };
    for (let i = 1; i <= 26; i += 1) {
      initial[`hhr-prescription-batch-${String(i).padStart(24, '0')}`] = {
        allowedEncounterIds: ['141121'],
        createdAt: nowMs - (30 - i) * 1000,
        lastUsedAt: nowMs - (30 - i) * 1000,
        sessionKey: 'sess-1',
        expiresAt: nowMs + 60_000,
      };
    }
    const storage = createMemorySessionStorage(initial);
    let currentSessionKey = 'sess-1';
    const createCompletePrescriptionPdf = vi.fn(async () => ({
      buffer: new Uint8Array([1, 2, 3]).buffer,
      compactFallbackReason: 'Receta con notas extensas',
    }));
    const batchRuntime = g.HhrClinicalBatchPrintRuntime.create({
      chrome: { storage: { session: storage } },
      crypto: { randomUUID: () => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' },
      getFichaFetchInfo: vi.fn(async () => ({
        info: { token: 'Bearer ok', expiresAt: nowMs + 3_600_000 },
      })),
      fetchActiveHospitalizedPatients: vi.fn(async () => ({
        patients: [{ encounterId: '141121', name: 'Paciente Prueba', bed: 'C1' }],
      })),
      handleSnapshotRequest: vi.fn(),
      mapWithConcurrency: async <T, R>(items: T[], _n: number, fn: (item: T) => Promise<R>) =>
        Promise.all(items.map(fn)),
      fetchPrescriptionEvents: vi.fn(async () => ({
        events: [{
          publishDatetime: '2026-12-01T10:00:00Z',
          patientPharmaIndicationResume: [{
            DESCRIPTOR: 'Paracetamol 500 mg',
            PRACTITIONER_NAME: 'Dr. Prueba',
            PUBLISH_DATETIME: '2026-12-01T10:00:00Z',
            INDICATION_STATE: 'Activa',
          }],
        }],
      })),
      fetchBradenHistoryEvents: vi.fn(async () => ({ events: [] })),
      fetchEvaluationForms: vi.fn(async () => ({ forms: [] })),
      fetchNutritionOrderEntry: vi.fn(async () => ({ entry: null })),
      verifySelectedEncountersStillHospitalized: vi.fn(async () => ({ ok: true })),
      fichaSessionCacheKey: vi.fn(async () => currentSessionKey),
      createCompletePrescriptionPdf,
      fetchIndicationsReportBuffer: vi.fn(),
      openPdfPrintDialog: vi.fn(async () => ({ ok: true })),
      extensionRuntime: { ensurePdf: vi.fn() },
      pdfPrint: { mergePdfBuffers: vi.fn(async (bufs: ArrayBuffer[]) => bufs[0]) },
      prescriptionPrint: g.HhrPrescriptionPrint,
      prescriptionPdf: { generateIntegratedRegimenPdf: vi.fn() },
      now: () => nowMs,
    });

    const options = await batchRuntime.handleHospitalizedPrescriptionOptionsRequest({
      currentEncId: '141121',
      sender: { tab: { id: 1 } },
    });
    expect(options.ok).toBe(true);
    expect(storage.store.has('hhr-prescription-batch-expired-0000000000000000')).toBe(false);
    const remainingKeys = [...storage.store.keys()].filter(k => k.startsWith('hhr-prescription-batch-'));
    // 24 retained by sweep + 1 newly created batch = 25 (proves limit is 24, not 23).
    expect(remainingKeys).toHaveLength(25);

    // Compact format passes allowOfficialFallback=true and refreshes lastUsedAt on matching session.
    nowMs += 5_000;
    const printed = await batchRuntime.handleHospitalizedPrescriptionPrintRequest({
      batchId: options.batchId,
      encIds: ['141121'],
      printFormat: 'compact',
      sender: { tab: { id: 1 } },
    });
    expect(createCompletePrescriptionPdf).toHaveBeenCalledWith(
      expect.objectContaining({ printFormat: 'compact', allowOfficialFallback: true })
    );
    expect(printed.compactFallbacks).toEqual([
      { encId: '141121', reason: 'Receta con notas extensas' },
    ]);
    const refreshed = storage.store.get(`hhr-prescription-batch-${options.batchId}`) as { lastUsedAt?: number };
    expect(refreshed.lastUsedAt).toBe(nowMs);

    // Mismatched Ficha session invalidates and removes the batch fail-closed.
    currentSessionKey = 'sess-other';
    const rejected = await batchRuntime.handleHospitalizedPrescriptionPrintRequest({
      batchId: options.batchId,
      encIds: ['141121'],
      printFormat: 'standard',
      sender: { tab: { id: 1 } },
    });
    expect(rejected.error).toContain('sesión clínica cambió o venció');
  });
});
