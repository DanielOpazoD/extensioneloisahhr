// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/centro/official-pdf-reading.js';
import '../../../extension/clinico/clinical-scales-derivation.js';
import '../../../extension/centro/prescription-print.js';
import '../../../extension/clinico/clinical-day-runtime.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/fichamedico/fichamedico-clinical-client.js';
import '../../../extension/gestion-camas/cudyr-capture-support.js';
import '../../../extension/clinico/clinical-score-runtime.js';
import '../../../extension/clinico/clinical-score-write-model.js';
import '../../../extension/clinico/clinical-score-write-runtime.js';
import '../../../extension/clinico/clinical-batch-print-runtime.js';

const g = globalThis as Record<string, any>;

const BASE_INFO = {
  apiOrigin: 'https://fichamedicoback.rayensalud.cl',
  apiBase: 'https://fichamedicoback.rayensalud.cl/api',
  token: 'Bearer test-token',
  facId: '10',
  practitionerId: '42',
  practitionerRoleId: '7',
  role: 'Médico',
  identityVerified: true,
};

const makeStorage = () => {
  const map = new Map<string, unknown>();
  return {
    get: async (key?: string | string[] | null) => {
      if (!key) return Object.fromEntries(map);
      if (Array.isArray(key)) return Object.fromEntries(key.map(k => [k, map.get(k)]));
      return map.has(key) ? { [key]: map.get(key) } : {};
    },
    set: async (entries: Record<string, unknown>) => {
      Object.entries(entries).forEach(([k, v]) => map.set(k, v));
    },
    remove: async (key: string | string[]) => {
      (Array.isArray(key) ? key : [key]).forEach(k => map.delete(k));
    },
  };
};

describe('extension BRADEN source reconciliation', () => {
  it('always reads history and forms for the integrated regimen PDF', async () => {
    const fetchBradenHistoryEvents = vi.fn().mockResolvedValue({
      events: [{ id: 'ev-1', date: '2026-07-15T08:00:00-06:00', score: 18 }],
    });
    const fetchEvaluationForms = vi.fn().mockResolvedValue({
      forms: [{ id: 'fm-1', date: '2026-07-15T10:00:00-06:00', score: 14 }],
    });
    const deriveLatestBraden = vi.fn().mockReturnValue({ total: 14, severity: 'Riesgo moderado' });

    const batchRuntime = g.HhrClinicalBatchPrintRuntime.create({
      chrome: { storage: { session: makeStorage() } },
      crypto: globalThis.crypto,
      getFichaFetchInfo: async () => ({ info: BASE_INFO }),
      fetchActiveHospitalizedPatients: async () => ({
        patients: [{ encounterId: '501', patientName: 'Paciente Uno', bed: 'H1C1' }],
      }),
      handleSnapshotRequest: async () => ({ snapshot: {} }),
      mapWithConcurrency: async (items: unknown[], _n: number, fn: (item: unknown) => Promise<unknown>) =>
        Promise.all(items.map(fn)),
      fetchPrescriptionEvents: async () => ({ events: [] }),
      fetchBradenHistoryEvents,
      fetchEvaluationForms,
      fetchNutritionOrderEntry: async () => ({ entry: { description: 'Régimen común' } }),
      verifySelectedEncountersStillHospitalized: async () => ({ ok: true }),
      fichaSessionCacheKey: async () => 'session-key',
      createCompletePrescriptionPdf: async () => ({}),
      fetchIndicationsReportBuffer: async () => ({}),
      openPdfPrintDialog: async () => ({ ok: true }),
      extensionRuntime: { ensurePdf: async () => ({ ok: true }) },
      pdfPrint: { mergePdfBuffers: async () => new ArrayBuffer(0) },
      prescriptionPrint: {
        ...g.HhrPrescriptionPrint,
        deriveLatestBraden,
        deriveLatestNutritionOrder: () => ({ label: 'Común' }),
      },
      prescriptionPdf: { generateIntegratedRegimenPdf: async () => new ArrayBuffer(0) },
      now: () => Date.UTC(2026, 6, 15, 12, 0, 0),
    });

    const res = await batchRuntime.handleHospitalizedRegimenOptionsRequest({ currentEncId: '501' });
    expect(res.error).toBeUndefined();
    expect(fetchBradenHistoryEvents).toHaveBeenCalledWith('501', BASE_INFO);
    expect(fetchEvaluationForms).toHaveBeenCalledWith('501', BASE_INFO);
    expect(deriveLatestBraden).toHaveBeenCalledWith(
      [{ id: 'ev-1', date: '2026-07-15T08:00:00-06:00', score: 18 }],
      [{ id: 'fm-1', date: '2026-07-15T10:00:00-06:00', score: 14 }]
    );
  });

  it('always reconciles both sources in the global Scores table', async () => {
    const historyEvents = [{ id: 'h-1', kind: 'BRADEN' }];
    const formRows = [{ id: 'f-1', kind: 'DOWNTON' }];
    const fetchScaleHistoryEvents = vi.fn().mockResolvedValue({ events: historyEvents });
    const fetchEvaluationForms = vi.fn().mockResolvedValue({ forms: formRows });
    const deriveScaleHistory = vi.fn().mockReturnValue([{ total: 16, severity: 'Bajo', dateTime: '2026-07-15T09:00:00-06:00' }]);

    const scoreRuntime = g.HhrClinicalScoreRuntime.create({
      chrome: { storage: { session: makeStorage() } },
      crypto: globalThis.crypto,
      fetchWithTimeout: vi.fn(),
      getFichaFetchInfo: async () => ({ info: BASE_INFO }),
      resolveGestionCamasSession: async () => ({ error: 'sin gc' }),
      classifyGestionCamasRejection: () => 'expired',
      markGestionCamasSessionVerified: async () => {},
      wait: async () => {},
      retryDelayMs: () => 0,
      consumeRecentBeds: () => null,
      nursingWorklists: ['a', 'b', 'c'],
      resolveSessionHandoffKind: () => 'medical',
      fetchFichaClaims: async () => ({ claims: [] }),
      hasFichaClaim: () => true,
      fetchActiveHospitalizedPatients: async () => ({
        patients: [{ encounterId: '501', patientName: 'Paciente Uno', bed: 'H1C1' }],
      }),
      mapWithConcurrency: async (items: unknown[], _n: number, fn: (item: unknown) => Promise<unknown>) =>
        Promise.all(items.map(fn)),
      fetchScaleHistoryEvents,
      fetchEvaluationForms,
      serializeClinicalWriteProtection: async () => null,
      verifyEncounterStillHospitalized: async () => ({ ok: true }),
      prescriptionPrint: { ...g.HhrPrescriptionPrint, deriveScaleHistory },
      gestionCamasCudyr: {
        buildSnapshot: () => ({ items: [] }),
        mergeEncounterSnapshots: () => ({ items: [] }),
      },
      now: () => Date.UTC(2026, 6, 15, 12, 0, 0),
    });

    const result = await scoreRuntime.handleOptionsRequest({
      currentEncId: '501',
      sender: { tab: { id: 9 } },
    });

    expect(result.error).toBeUndefined();
    expect(fetchScaleHistoryEvents).toHaveBeenCalledWith('501', BASE_INFO, 120);
    expect(fetchEvaluationForms).toHaveBeenCalledWith('501', BASE_INFO);
    expect(deriveScaleHistory).toHaveBeenCalledWith(historyEvents, formRows, 'BRADEN');
    expect(deriveScaleHistory).toHaveBeenCalledWith(historyEvents, formRows, 'DOWNTON');

    // When one evaluation source fails, both BRADEN and DOWNTON history fail closed to empty.
    fetchEvaluationForms.mockResolvedValueOnce({ error: 'HTTP 503' });
    const degraded = await scoreRuntime.handleOptionsRequest({
      currentEncId: '501',
      sender: { tab: { id: 9 } },
    });
    expect(degraded.patients[0].scores.BRADEN).toEqual([]);
    expect(degraded.patients[0].scores.DOWNTON).toEqual([]);
    expect(degraded.patients[0].scoreUnavailableReasons.BRADEN).toContain('HTTP 503');
  });

  it('fails closed when any required form source is unavailable', async () => {
    const fetchWithTimeout = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/encounterFormEntry/501/2/0/42')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 'ok-form' }],
        };
      }
      return {
        ok: false,
        status: 500,
        json: async () => ({}),
      };
    });

    const client = g.HhrFichaMedicoClinicalClient.create({
      fetchWithTimeout,
      resolveFetchInfo: async () => ({ info: BASE_INFO }),
      defaultTimeoutMs: 5000,
      retryDelayMs: 0,
    });

    const result = await client.fetchEvaluationForms('501', BASE_INFO);
    expect(result.error).toBeTruthy();
    expect(result.forms).toBeUndefined();
  });

  it('uses the same two-source read for an ambiguous BRADEN or Downton recovery', async () => {
    const fetchScaleHistoryEvents = vi.fn().mockResolvedValue({ events: [{ id: 'ev-1' }] });
    const fetchEvaluationForms = vi.fn().mockResolvedValue({ forms: [{ id: 'fm-1' }] });
    const deriveScaleHistory = vi.fn().mockReturnValue([
      { total: 15, severity: 'Riesgo bajo', dateTime: '2026-07-15T10:00:00-06:00', author: 'EU Demo' },
    ]);

    const writeRuntime = g.HhrClinicalScoreWriteRuntime.create({
      scoreWriteModel: g.HhrClinicalScoreWriteModel,
      fetchWithTimeout: vi.fn(),
      fetchFichaClaims: async () => ({ claims: [] }),
      hasFichaClaim: () => true,
      verifyEncounterStillHospitalized: async () => ({ ok: true }),
      fetchCudyrDefinitions: async () => ({}),
      fetchCudyrCategories: async () => ({ items: [] }),
      resolveCudyrFormId: () => '1',
      getScaleDefinition: async () => ({}),
      readScoresBatch: async () => ({}),
      fetchScaleHistoryEvents,
      fetchEvaluationForms,
      withClinicalWriteLock: async (_k: string, fn: (guard: unknown) => Promise<unknown>) => fn({}),
      clinicalRecordKey: () => 'k',
      collectClinicalTimestampBaseline: () => new Set(),
      hasNewClinicalTimestamp: () => true,
      prescriptionPrint: { ...g.HhrPrescriptionPrint, deriveScaleHistory },
      wait: async () => {},
    });

    const ok = await writeRuntime.readRecoveryReview({
      encId: '501',
      instrument: 'BRADEN',
      info: BASE_INFO,
    });
    expect(ok).toEqual({
      review: {
        kind: 'score',
        instrument: 'BRADEN',
        present: true,
        value: '15',
        classification: 'Riesgo bajo',
        dateTime: '2026-07-15T10:00:00-06:00',
        author: 'EU Demo',
      },
    });
    expect(fetchScaleHistoryEvents).toHaveBeenCalledWith('501', BASE_INFO, 120);
    expect(fetchEvaluationForms).toHaveBeenCalledWith('501', BASE_INFO);

    // Fails closed if either source fails.
    fetchEvaluationForms.mockResolvedValueOnce({ error: 'Fallo formularios' });
    const failed = await writeRuntime.readRecoveryReview({
      encId: '501',
      instrument: 'DOWNTON',
      info: BASE_INFO,
    });
    expect(failed.error).toContain('Fallo formularios');
    expect(failed.review).toBeUndefined();
  });
});
