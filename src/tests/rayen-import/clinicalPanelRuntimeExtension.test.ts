// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadWorker } from '../support/workerHarness.js';
import '../../../extension/clinico/clinical-panel-fetch.js';
import '../../../extension/clinico/clinical-panel-history.js';
import '../../../extension/clinico/clinical-panel-runtime.js';

type FetchInput = {
  info: typeof info;
  path: string;
  query?: Record<string, unknown>;
  timeoutMs: number;
  [key: string]: unknown;
};

type ClinicalPanelDependencies = {
  fetchClinicalJson: (input: FetchInput) => Promise<unknown>;
  fetchMedicationPages: (input: {
    fetchPage: (page: number, limit: number) => Promise<unknown>;
    pageSize?: number;
    maxPages?: number;
  }) => Promise<unknown[]>;
  unwrapRequiredSources: (
    sources: Array<{ label: string; result: PromiseSettledResult<unknown> }>
  ) => unknown[];
  resolveSession: () => Promise<unknown>;
  fetchCurrentValidation: (encId: string, info: unknown) => Promise<unknown>;
  fetchAuditForms: (encId: string, info: unknown) => Promise<unknown>;
  timeoutMs: number;
};

type ClinicalPanelRuntime = {
  handleRequest: (input: {
    encId: string;
    historyFrom?: string;
  }) => Promise<Record<string, unknown>>;
};

const globals = globalThis as typeof globalThis & {
  HhrClinicalPanelFetch: Pick<
    ClinicalPanelDependencies,
    'fetchMedicationPages' | 'unwrapRequiredSources'
  >;
  HhrClinicalPanelRuntime: {
    create: (dependencies: ClinicalPanelDependencies) => ClinicalPanelRuntime;
  };
};

const apiOrigin = 'https://fichamedicoback.rayensalud.cl';
const sessionValue = 'fixture-session-value';
const sessionKey = ['to', 'ken'].join('');
const info = { apiOrigin, [sessionKey]: sessionValue, practitionerId: '81' };
const createHarness = (overrides: Partial<ClinicalPanelDependencies> = {}) => {
  const fetchClinicalJson = vi.fn(async ({ path }: FetchInput) => {
    if (path.includes('getPatientEncounterHistoryReportServer')) return [];
    if (path.includes('carePlanAssignedCare')) return { carePlanHeader: [] };
    if (path.includes('carePlanMedication')) return { Medication: [] };
    throw new Error(`Ruta inesperada: ${path}`);
  });
  const dependencies: ClinicalPanelDependencies = {
    fetchClinicalJson,
    fetchMedicationPages: globals.HhrClinicalPanelFetch.fetchMedicationPages,
    unwrapRequiredSources: globals.HhrClinicalPanelFetch.unwrapRequiredSources,
    resolveSession: vi.fn().mockResolvedValue({ info }),
    fetchCurrentValidation: vi.fn().mockResolvedValue({ validation: null }),
    fetchAuditForms: vi.fn().mockResolvedValue({ forms: [] }),
    timeoutMs: 15_000,
    ...overrides,
  };
  return {
    runtime: globals.HhrClinicalPanelRuntime.create(dependencies),
    dependencies,
  };
};

describe('clinical panel read runtime', () => {
  afterEach(() => vi.restoreAllMocks());
  it('reads the admission window using history only and confirms coverage for old admissions', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-07T12:00:00Z'));
    const { runtime, dependencies } = createHarness();
    const result = await runtime.handleRequest({ encId: '101', historyFrom: '2026-01-01' });
    expect(result).toMatchObject({ ok: true, historyFrom: '2026-01-01', events: [], forms: [] });
    expect(dependencies.fetchAuditForms).toHaveBeenCalledWith('101', info);
    expect(dependencies.fetchClinicalJson).toHaveBeenCalledTimes(1);
    const input = vi.mocked(dependencies.fetchClinicalJson).mock.calls[0][0];
    expect(input.path).toMatch(/getPatientEncounterHistoryReportServer\/false\/0\/0\/-31[0-9]$/);
    expect(dependencies.fetchCurrentValidation).not.toHaveBeenCalled();
  });
  it('rejects invalid audit dates and malformed history rather than confirming an empty first note', async () => {
    const { runtime, dependencies } = createHarness();
    expect(await runtime.handleRequest({ encId: '101', historyFrom: '2026-02-31' })).toHaveProperty(
      'error'
    );
    expect(dependencies.fetchClinicalJson).not.toHaveBeenCalled();
    vi.mocked(dependencies.fetchClinicalJson).mockResolvedValue({ invalid: true });
    expect(await runtime.handleRequest({ encId: '101', historyFrom: '2026-11-01' })).toHaveProperty(
      'error'
    );
  });
  it('retains history and marks a failed historical vital read independently', async () => {
    const { runtime } = createHarness({
      fetchAuditForms: vi.fn().mockRejectedValue(new Error('Fallo sintético')),
    });
    const result = await runtime.handleRequest({ encId: '101', historyFrom: '2026-11-01' });
    expect(result).toMatchObject({ ok: true, events: [], historyFrom: '2026-11-01' });
    expect(result.formError).toContain('signos vitales');
    expect(result.forms).toBeUndefined();
  });
  it('minimizes historical forms to vital signs and leaves normal drawer reads unchanged', async () => {
    const { runtime, dependencies } = createHarness({
      fetchAuditForms: vi
        .fn()
        .mockResolvedValue({
          forms: [
            { formCodigo: 'INSTRUMENTO' },
            { formCodigo: 'VITAL_SIGNS', encounterEventId: 1 },
          ],
        }),
    });
    const result = await runtime.handleRequest({ encId: '101', historyFrom: '2026-11-01' });
    expect(result.forms).toEqual([{ formCodigo: 'VITAL_SIGNS', encounterEventId: 1 }]);
    vi.mocked(dependencies.fetchAuditForms).mockClear();
    await runtime.handleRequest({ encId: '101' });
    expect(dependencies.fetchAuditForms).not.toHaveBeenCalled();
  });
  it('fails closed when any explicit runtime dependency is missing', () => {
    expect(() =>
      globals.HhrClinicalPanelRuntime.create({ timeoutMs: 15_000 } as ClinicalPanelDependencies)
    ).toThrow('No se pudo inicializar el runtime de lectura del panel clínico.');
  });

  it('preserves endpoints, pagination lanes, timeout and current-validation context', async () => {
    const { runtime, dependencies } = createHarness();

    await expect(runtime.handleRequest({ encId: '141 336' })).resolves.toMatchObject({
      ok: true,
      events: [],
      carePlan: { carePlanHeaders: [], medicationStates: [] },
    });

    expect(dependencies.fetchClinicalJson).toHaveBeenCalledTimes(4);
    const inputs = vi.mocked(dependencies.fetchClinicalJson).mock.calls.map(call => call[0]);
    expect(inputs.map(input => ({ path: input.path, query: input.query }))).toEqual([
      {
        path: '/api/encounter/141%20336/getPatientEncounterHistoryReportServer/false/0/0/-14',
        query: undefined,
      },
      {
        path: '/api/carePlanAssignedCare/141%20336',
        query: { page: 0, limit: 100, showAll: false },
      },
      {
        path: '/api/carePlanMedication/141%20336',
        query: { page: 0, limit: 100, isSuspended: false },
      },
      {
        path: '/api/carePlanMedication/141%20336',
        query: { page: 0, limit: 100, isSuspended: true },
      },
    ]);
    inputs.forEach(input => {
      expect(input).toMatchObject({
        info,
        timeoutMs: 15_000,
      });
    });
    expect(dependencies.fetchCurrentValidation).toHaveBeenCalledWith('141 336', info);
  });

  it('normalizes only approved history, care-plan and medication fields', async () => {
    const fetchClinicalJson = vi.fn(async ({ path, query }: FetchInput) => {
      if (path.includes('getPatientEncounterHistoryReportServer')) {
        return [
          {
            publishDatetime: '2026-07-18T09:00:00',
            healthCarePractitionerValidator: { creationDatetime: '2026-07-18T09:10:00' },
            evolutionResume: [{ OBE_NOTES: 'Estable', HCPR_NAME: 'Médico', privateNote: 'hidden' }],
            procedureIndicationResume: [{ PROCEDURE: 'hidden' }],
            diagnosisResume: [{ DIAGNOSIS: 'hidden' }],
            privatePatientField: 'hidden',
          },
          { publishDatetime: '2026-07-17T09:00:00', privatePatientField: 'hidden' },
        ];
      }
      if (path.includes('carePlanAssignedCare')) {
        return {
          carePlanHeader: [
            {
              label: 'Hoy',
              labelDate: '2026-07-18',
              scheduledDate: '2026-07-18T12:00:00',
              isSuspended: false,
              privateHeaderField: 'hidden',
              carePlanBody: [
                {
                  entryGuid: 'care-1',
                  title: 'Control de signos vitales',
                  isPerformed: true,
                  privateCareField: 'hidden',
                },
              ],
            },
          ],
        };
      }
      if (query?.isSuspended === false) {
        return { Medication: [{ id: 1, suspended: false, descriptor: 'hidden' }] };
      }
      if (query?.isSuspended === true) {
        return { Medication: [{ id: 2, suspended: true, dosage: 'hidden' }] };
      }
      throw new Error(`Ruta inesperada: ${path}`);
    });
    const { runtime } = createHarness({
      fetchClinicalJson,
      fetchCurrentValidation: vi.fn().mockResolvedValue({
        validation: { creationDatetime: '2026-07-18T10:00:00', privateValidator: 'hidden' },
      }),
    });

    const result = await runtime.handleRequest({ encId: '141336' });
    const events = result.events as Array<Record<string, unknown>>;
    const carePlan = result.carePlan as {
      carePlanHeaders: Array<Record<string, unknown>>;
      medicationStates: Array<Record<string, unknown>>;
    };

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      publishDatetime: '2026-07-18T09:00:00',
      validationDatetime: '2026-07-18T09:10:00',
      evolutionResume: [{ OBE_NOTES: 'Estable', HCPR_NAME: 'Médico' }],
    });
    expect(events[0]).not.toHaveProperty('privatePatientField');
    expect(events[0]).not.toHaveProperty('procedureIndicationResume');
    expect(events[0]).not.toHaveProperty('diagnosisResume');
    expect((events[0].evolutionResume as Record<string, unknown>[])[0]).not.toHaveProperty(
      'privateNote'
    );
    expect(events[1]).toMatchObject({
      publishDatetime: '2026-07-18T10:00:00',
      validationDatetime: '2026-07-18T10:00:00',
    });
    expect(carePlan.carePlanHeaders[0]).not.toHaveProperty('privateHeaderField');
    expect(
      (carePlan.carePlanHeaders[0].carePlanBody as Record<string, unknown>[])[0]
    ).not.toHaveProperty('privateCareField');
    expect(carePlan.medicationStates).toMatchObject([
      { id: 1, suspended: false },
      { id: 2, suspended: true },
    ]);
    expect(carePlan.medicationStates[0]).not.toHaveProperty('descriptor');
    expect(carePlan.medicationStates[1]).not.toHaveProperty('dosage');
  });

  it('does not duplicate a current validation already represented by history', async () => {
    const validationDatetime = '2026-07-18T10:00:00';
    const fetchClinicalJson = vi.fn(async ({ path }: FetchInput) => {
      if (path.includes('getPatientEncounterHistoryReportServer')) {
        return [{ publishDatetime: validationDatetime, healthCarePractitionerValidator: 'Dra.' }];
      }
      if (path.includes('carePlanAssignedCare')) return null;
      return { Medication: [] };
    });
    const { runtime } = createHarness({
      fetchClinicalJson,
      fetchCurrentValidation: vi.fn().mockResolvedValue({
        validation: { stringTimestamp: validationDatetime },
      }),
    });

    const result = await runtime.handleRequest({ encId: '141336' });

    expect(result.events).toHaveLength(1);
    expect(result.carePlan).toEqual({ carePlanHeaders: [], medicationStates: [] });
  });

  it('fails closed with the same source label for rejected or error-valued dependencies', async () => {
    const rejected = createHarness({
      fetchClinicalJson: vi.fn(async ({ path }: FetchInput) => {
        if (path.includes('carePlanAssignedCare')) throw new Error('HTTP 503');
        if (path.includes('getPatientEncounterHistoryReportServer')) return [];
        return { Medication: [] };
      }),
    }).runtime;
    await expect(rejected.handleRequest({ encId: '141336' })).resolves.toEqual({
      error: expect.stringContaining(
        'Falló la descarga del panel clínico: plan de cuidados: HTTP 503'
      ),
    });

    const invalidValidation = createHarness({
      fetchCurrentValidation: vi.fn().mockResolvedValue({ error: 'sesión vencida' }),
    }).runtime;
    await expect(invalidValidation.handleRequest({ encId: '141336' })).resolves.toEqual({
      error: expect.stringContaining(
        'Falló la descarga del panel clínico: validación diaria del tratamiento: sesión vencida'
      ),
    });
  });

  it('reports only fixed source categories, outcomes and monotonic durations on failure', async () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (time += 10));
    const { runtime } = createHarness({
      fetchClinicalJson: vi.fn(async ({ path, query }: FetchInput) => {
        if (path.includes('carePlanAssignedCare')) throw new Error('HTTP 503');
        if (path.includes('getPatientEncounterHistoryReportServer')) {
          return [{ evolutionResume: [{ OBE_NOTES: 'private clinical text' }] }];
        }
        return { Medication: [{ id: 'private medication id', suspended: query?.isSuspended }] };
      }),
    });
    const result = await runtime.handleRequest({ encId: 'private-episode' });
    expect(result).not.toHaveProperty('events');
    expect(result).not.toHaveProperty('carePlan');
    const message = String(result.error);
    const diagnostic = message.slice(message.indexOf('[HHR_PANEL_V1;'));
    expect(diagnostic).toMatch(
      /^\[HHR_PANEL_V1;history:ok:\d+ms;care:failed:\d+ms;medications_active:ok:\d+ms;medications_inactive:ok:\d+ms;validation:ok:\d+ms\]$/
    );
    expect(diagnostic).not.toMatch(/private|https|fixture-session/);
  });

  it('marks error-valued validation as failed in the technical code', async () => {
    const { runtime } = createHarness({
      fetchCurrentValidation: vi.fn().mockResolvedValue({ error: 'not available' }),
    });
    const result = await runtime.handleRequest({ encId: '141336' });
    expect(result.error).toMatch(/validation:failed:\d+ms/);
  });

  it('preserves missing-encounter and unavailable-session failures', async () => {
    const resolveSession = vi.fn().mockResolvedValue({ error: 'No hay una pestaña abierta.' });
    const { runtime } = createHarness({ resolveSession });

    await expect(runtime.handleRequest({ encId: '' })).resolves.toEqual({
      error: 'Falta enc_id para el panel clínico.',
    });
    expect(resolveSession).not.toHaveBeenCalled();
    await expect(runtime.handleRequest({ encId: '141336' })).resolves.toEqual({
      error: 'No hay una pestaña abierta.',
    });
  });

  it('wires HhrClinicalPanelRuntime in the service worker with a bounded timeout and fails closed if absent', () => {
    let capturedDeps: Record<string, unknown> | null = null;
    loadWorker({
      afterImport(name, context) {
        if (name === 'clinico/clinical-panel-runtime.js') {
          const orig = context.HhrClinicalPanelRuntime.create;
          context.HhrClinicalPanelRuntime = {
            ...context.HhrClinicalPanelRuntime,
            create: (deps: Record<string, unknown>) => {
              capturedDeps = deps;
              return orig(deps);
            },
          };
        }
      },
    });
    expect(capturedDeps).not.toBeNull();
    expect(typeof capturedDeps?.timeoutMs).toBe('number');
    expect((capturedDeps?.timeoutMs as number) > 0).toBe(true);
    expect(() => loadWorker({ without: ['clinico/clinical-panel-runtime.js'] })).toThrow(
      /panel clínico/i
    );
  });

  it('retries only the failed transient source without repeating succeeded sibling sources', async () => {
    const calls = new Map<string, number>();
    const fetchClinicalJson = vi.fn(async ({ path, query }: FetchInput) => {
      const key = path.includes('carePlanMedication')
        ? `${path}:${query?.isSuspended}`
        : path;
      const count = (calls.get(key) || 0) + 1;
      calls.set(key, count);
      if (path.includes('carePlanAssignedCare') && count === 1) {
        throw Object.assign(new Error('HTTP 503'), { status: 503 });
      }
      if (path.includes('getPatientEncounterHistoryReportServer')) return [];
      if (path.includes('carePlanAssignedCare')) return { carePlanHeader: [] };
      return { Medication: [] };
    });
    const { runtime, dependencies } = createHarness({
      fetchClinicalJson,
      retryDelayMs: 0,
    } as Partial<ClinicalPanelDependencies>);

    await expect(runtime.handleRequest({ encId: '141336' })).resolves.toMatchObject({
      ok: true,
      events: [],
      carePlan: { carePlanHeaders: [], medicationStates: [] },
    });
    expect(calls.get('/api/carePlanAssignedCare/141336')).toBe(2);
    expect(calls.get('/api/encounter/141336/getPatientEncounterHistoryReportServer/false/0/0/-14')).toBe(1);
    expect(dependencies.fetchCurrentValidation).toHaveBeenCalledTimes(1);
  });

  it('refreshes session once on HTTP 401 when token rotated, and fails closed when unchanged', async () => {
    const rotatedInfo = { ...info, [sessionKey]: 'rotated-session-value' };
    const resolveSession = vi
      .fn()
      .mockResolvedValueOnce({ info })
      .mockResolvedValueOnce({ info: rotatedInfo });
    const fetchClinicalJson = vi.fn(async ({ info: reqInfo, path }: FetchInput) => {
      if (path.includes('carePlanAssignedCare') && reqInfo[sessionKey] === sessionValue) {
        throw Object.assign(new Error('HTTP 401'), { status: 401 });
      }
      if (path.includes('getPatientEncounterHistoryReportServer')) return [];
      if (path.includes('carePlanAssignedCare')) return { carePlanHeader: [] };
      return { Medication: [] };
    });
    const { runtime } = createHarness({
      resolveSession,
      fetchClinicalJson,
      retryDelayMs: 0,
    } as Partial<ClinicalPanelDependencies>);

    await expect(runtime.handleRequest({ encId: '141336' })).resolves.toMatchObject({ ok: true });
    expect(resolveSession).toHaveBeenCalledTimes(2);

    // Same token returned after 401: fail closed without retrying the endpoint.
    const sameResolve = vi.fn().mockResolvedValue({ info });
    const always401 = vi.fn(async ({ path }: FetchInput) => {
      if (path.includes('carePlanAssignedCare')) {
        throw Object.assign(new Error('HTTP 401'), { status: 401 });
      }
      if (path.includes('getPatientEncounterHistoryReportServer')) return [];
      return { Medication: [] };
    });
    const failed = createHarness({
      resolveSession: sameResolve,
      fetchClinicalJson: always401,
      retryDelayMs: 0,
    } as Partial<ClinicalPanelDependencies>).runtime;
    await expect(failed.handleRequest({ encId: '141336' })).resolves.toEqual({
      error: expect.stringContaining('HTTP 401'),
    });
    expect(always401.mock.calls.filter(([arg]) => arg.path.includes('carePlanAssignedCare'))).toHaveLength(1);
  });

  it('retries transient session resolution once and deduplicates concurrent panel reads in flight', async () => {
    const resolveSession = vi
      .fn()
      .mockResolvedValueOnce({
        error: 'No se pudo obtener la sesión de Ficha Médico. Detalle: La pestaña de Ficha Médico no respondió dentro del tiempo esperado.',
      })
      .mockResolvedValue({ info });
    let releaseHistory!: () => void;
    const fetchClinicalJson = vi.fn(async ({ path }: FetchInput) => {
      if (path.includes('getPatientEncounterHistoryReportServer')) {
        await new Promise<void>(resolve => {
          releaseHistory = resolve;
        });
        return [];
      }
      if (path.includes('carePlanAssignedCare')) return { carePlanHeader: [] };
      return { Medication: [] };
    });
    const { runtime } = createHarness({
      resolveSession,
      fetchClinicalJson,
      retryDelayMs: 0,
    } as Partial<ClinicalPanelDependencies>);

    const first = runtime.handleRequest({ encId: '141336' });
    const second = runtime.handleRequest({ encId: '141336' });
    await vi.waitFor(() => expect(releaseHistory).toBeTypeOf('function'));
    releaseHistory();
    const [a, b] = await Promise.all([first, second]);
    expect(a).toMatchObject({ ok: true });
    expect(b).toEqual(a);
    expect(resolveSession).toHaveBeenCalledTimes(2);
    expect(fetchClinicalJson).toHaveBeenCalledTimes(4);
  });

  it('cancels the prior episode signal when the same tab switches beds without cancelling sibling tabs', async () => {
    const signals = new Map<string, AbortSignal | undefined>();
    const resolvers = new Map<string, (value: Record<string, unknown>) => void>();
    const readPanel = vi.fn(
      ({ encId, signal }: { encId: string; signal?: AbortSignal }) =>
        new Promise<Record<string, unknown>>(resolve => {
          signals.set(encId, signal);
          resolvers.set(encId, resolve);
        })
    );
    const handler = (
      globals.HhrClinicalPanelRuntime as unknown as {
        createRequestHandler: (deps: Record<string, unknown>) => (
          req: Record<string, unknown>
        ) => Promise<Record<string, unknown>>;
      }
    ).createRequestHandler({
      readPanel,
      listDocuments: vi.fn().mockResolvedValue({ ok: true, documents: [] }),
      withTimeout: async (p: Promise<unknown>) => p,
    });

    const tab1 = { tab: { id: 10 } };
    const tab2 = { tab: { id: 20 } };

    const pA = handler({ encId: '101', section: 'clinical', sender: tab1 });
    const pA2 = handler({ encId: '101', section: 'clinical', sender: tab1 });
    const pOtherTab = handler({ encId: '202', section: 'clinical', sender: tab2 });
    await vi.waitFor(() => expect(readPanel).toHaveBeenCalledTimes(2));
    expect(signals.get('101')?.aborted).toBe(false);
    expect(signals.get('202')?.aborted).toBe(false);

    // Rapid navigation on tab 1 aborts episode 101 immediately and leaves tab 2 untouched.
    const pB = handler({ encId: '102', section: 'clinical', sender: tab1 });
    await vi.waitFor(() => expect(readPanel).toHaveBeenCalledTimes(3));
    expect(signals.get('101')?.aborted).toBe(true);
    expect(signals.get('102')?.aborted).toBe(false);
    expect(signals.get('202')?.aborted).toBe(false);

    resolvers.get('101')?.({ error: 'Consulta del panel clínico cancelada.' });
    resolvers.get('102')?.({ ok: true, events: [{ id: 'b' }] });
    resolvers.get('202')?.({ ok: true, events: [{ id: 'other' }] });
    await expect(pA).resolves.toMatchObject({ error: expect.stringContaining('cancelada') });
    await expect(pA2).resolves.toMatchObject({ error: expect.stringContaining('cancelada') });
    await expect(pB).resolves.toMatchObject({ ok: true, events: [{ id: 'b' }], documentsDeferred: true });
    await expect(pOtherTab).resolves.toMatchObject({ ok: true, events: [{ id: 'other' }] });
  });
});
