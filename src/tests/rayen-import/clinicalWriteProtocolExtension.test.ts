// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/centro/official-pdf-reading.js';
import '../../../extension/clinico/clinical-scales-derivation.js';
import '../../../extension/centro/prescription-print.js';
import '../../../extension/clinico/clinical-handoff-runtime.js';
import '../../../extension/clinico/clinical-score-write-model.js';
import '../../../extension/clinico/clinical-score-write-runtime.js';
import '../../../extension/clinico/clinical-write-recovery-policy.js';
import '../../../extension/clinico/clinical-write-runtime.js';
import { loadWorker } from '../support/workerHarness.js';

type WriteGuard = {
  generationId: string;
  beginWrite: () => Promise<{ ok?: boolean; error?: string }>;
};

type Protocol = {
  withWriteLock: (
    key: string,
    task: (guard: WriteGuard) => Promise<Record<string, unknown>>
  ) => Promise<Record<string, unknown>>;
  acknowledge: (receipt: {
    key: string;
    generationId: string;
    receiptId: string;
  }) => Promise<Record<string, unknown>>;
};

type RuntimeOwner = {
  create: (dependencies: Record<string, unknown>) => Protocol;
};

const runtimeOwner = (globalThis as typeof globalThis & { HhrClinicalWriteRuntime: RuntimeOwner })
  .HhrClinicalWriteRuntime;
const recoveryPolicy = (
  globalThis as typeof globalThis & { HhrClinicalWriteRecoveryPolicy: Record<string, unknown> }
).HhrClinicalWriteRecoveryPolicy;
const TEST_NOW_MS = Date.UTC(2026, 6, 15, 12, 0, 0);

type StorageHarness = {
  records: Map<string, Record<string, unknown>>;
  events: string[];
  failNextSet: boolean;
  failNextRemove: boolean;
};

const loadProtocol = () => {
  const harness: StorageHarness = {
    records: new Map(),
    events: [],
    failNextSet: false,
    failNextRemove: false,
  };
  const session = {
    get: async (key: string) => {
      harness.events.push('storage:get');
      const value = harness.records.get(key);
      return value ? { [key]: { ...value } } : {};
    },
    set: async (values: Record<string, Record<string, unknown>>) => {
      harness.events.push('storage:set');
      if (harness.failNextSet) {
        harness.failNextSet = false;
        throw new Error('set failed');
      }
      Object.entries(values).forEach(([key, value]) => harness.records.set(key, { ...value }));
    },
    remove: async (key: string) => {
      harness.events.push('storage:remove');
      if (harness.failNextRemove) {
        harness.failNextRemove = false;
        throw new Error('remove failed');
      }
      harness.records.delete(key);
    },
  };
  const chromeApi = { storage: { local: session } };
  const protocol = runtimeOwner.create({
    chrome: chromeApi,
    storage: session,
    crypto: globalThis.crypto,
    now: () => TEST_NOW_MS,
    authorizeRecovery: async () => ({ info: {} }),
    readRecoveryReview: async () => ({ review: {} }),
    recoveryPolicy,
  });
  return { protocol, harness };
};

const markerFor = (harness: StorageHarness, key: string) => {
  const entry = [...harness.records.entries()].find(([storageKey]) =>
    storageKey.startsWith('hhr-clinical-write-guard-')
  );
  if (!entry) throw new Error('No se persistió la protección para ' + key);
  return { storageKey: entry[0], marker: entry[1] };
};

describe('extension clinical write protocol', () => {
  let protocol: Protocol;
  let harness: StorageHarness;

  beforeEach(() => {
    ({ protocol, harness } = loadProtocol());
  });

  it('fails closed when the pure recovery policy is unavailable', () => {
    expect(() =>
      runtimeOwner.create({
        chrome: { storage: { local: {} } },
        storage: { get: async () => ({}), set: async () => {}, remove: async () => {} },
        crypto: globalThis.crypto,
        now: () => TEST_NOW_MS,
        authorizeRecovery: async () => ({ info: {} }),
        readRecoveryReview: async () => ({ review: {} }),
      })
    ).toThrow('No se pudo inicializar el runtime de escrituras clínicas.');
  });

  it('persists an in-flight generation before allowing the clinical POST', async () => {
    const key = 'handoff:141437';
    const result = await protocol.withWriteLock(key, async guard => {
      const begun = await guard.beginWrite();
      expect(begun).toEqual({ ok: true });
      expect(harness.events.at(-1)).toBe('storage:set');
      harness.events.push('post');
      return { ok: true, verified: true, record: { id: 'verified' } };
    });

    expect(harness.events.indexOf('storage:set')).toBeLessThan(harness.events.indexOf('post'));
    expect(result.clinicalWriteReceipt).toEqual(
      expect.objectContaining({
        key,
        generationId: expect.stringMatching(/^[a-f0-9-]{20,}$/i),
        receiptId: expect.stringMatching(/^[a-f0-9-]{20,}$/i),
      })
    );
    const { marker } = markerFor(harness, key);
    expect(marker).toEqual(
      expect.objectContaining({
        schemaVersion: 3,
        state: 'awaiting-client-ack',
        generationId: (result.clinicalWriteReceipt as { generationId: string }).generationId,
      })
    );
  });

  it('does not call the POST when persisting the in-flight marker fails', async () => {
    harness.failNextSet = true;
    let posts = 0;
    const result = await protocol.withWriteLock('handoff:141437', async guard => {
      const begun = await guard.beginWrite();
      if (begun.error) return begun;
      posts += 1;
      return { ok: true, verified: true };
    });

    expect(posts).toBe(0);
    expect(String(result.error)).toContain('bloqueo preventivo');
    expect(harness.records.size).toBe(0);
  });

  it('rejects an overlapping write for the same clinical key', async () => {
    const key = 'handoff:141437';
    let releaseFirst!: () => void;
    let markEntered!: () => void;
    const entered = new Promise<void>(resolve => {
      markEntered = resolve;
    });
    const blocked = new Promise<void>(resolve => {
      releaseFirst = resolve;
    });
    const first = protocol.withWriteLock(key, async () => {
      markEntered();
      await blocked;
      return { ok: true, verified: false };
    });

    await entered;
    const overlapping = await protocol.withWriteLock(key, async () => ({ ok: true }));
    expect(overlapping.error).toContain('guardado clínico en curso');

    releaseFirst();
    await expect(first).resolves.toEqual({ ok: true, verified: false });
  });

  it('does not create a marker when preflight validation returns before beginWrite', async () => {
    const result = await protocol.withWriteLock('score:141437:CUDYR', async () => ({
      error: 'El paciente ya no está hospitalizado.',
    }));

    expect(result).toEqual({ error: 'El paciente ya no está hospitalizado.' });
    expect(harness.records.size).toBe(0);
    expect(harness.events).not.toContain('storage:set');
  });

  it('keeps an ambiguous generation indefinitely after an exception following beginWrite', async () => {
    const key = 'score:141437:BRADEN';
    let posts = 0;
    const first = await protocol.withWriteLock(key, async guard => {
      await guard.beginWrite();
      posts += 1;
      throw new Error('worker interrupted after post');
    });
    expect(first.writeMayHaveSucceeded).toBe(true);
    const { storageKey, marker } = markerFor(harness, key);
    expect(marker?.state).toBe('ambiguous');
    harness.records.set(storageKey, {
      ...marker,
      createdAt: TEST_NOW_MS - 11 * 60 * 1000,
      updatedAt: TEST_NOW_MS - 11 * 60 * 1000,
    });

    const second = await protocol.withWriteLock(key, async guard => {
      await guard.beginWrite();
      posts += 1;
      return { ok: true, verified: true };
    });
    expect(posts).toBe(1);
    expect(second.writeMayHaveSucceeded).toBe(true);
    expect(harness.records.get(storageKey)?.state).toBe('ambiguous');
  });

  it('clears only a definitively rejected write from the same generation', async () => {
    const key = 'score:141437:DOWNTON';
    const result = await protocol.withWriteLock(key, async guard => {
      await guard.beginWrite();
      return { error: 'HTTP 400', definitelyNotApplied: true };
    });

    expect(result).toEqual({ error: 'HTTP 400' });
    expect(harness.records.size).toBe(0);
  });

  it('requires an exact generation and receipt, and preserves the marker if remove fails', async () => {
    const key = 'handoff:141437';
    const result = await protocol.withWriteLock(key, async guard => {
      await guard.beginWrite();
      return { ok: true, verified: true };
    });
    const receipt = result.clinicalWriteReceipt as {
      key: string;
      generationId: string;
      receiptId: string;
    };
    const { storageKey } = markerFor(harness, key);

    const stale = await protocol.acknowledge({
      ...receipt,
      generationId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    });
    expect(stale.error).toBeTruthy();
    expect(harness.records.has(storageKey)).toBe(true);

    harness.failNextRemove = true;
    const failed = await protocol.acknowledge(receipt);
    expect(failed.error).toBeTruthy();
    expect(harness.records.has(storageKey)).toBe(true);

    await expect(protocol.acknowledge(receipt)).resolves.toEqual({ ok: true });
    expect(harness.records.has(storageKey)).toBe(false);

    // Medical handoff receipts use the handoff:medical:<encId> lock key and must also acknowledge cleanly.
    const medicalKey = 'handoff:medical:141437';
    const medicalRes = await protocol.withWriteLock(medicalKey, async guard => {
      await guard.beginWrite();
      return { ok: true, verified: true };
    });
    const medicalReceipt = medicalRes.clinicalWriteReceipt as {
      key: string;
      generationId: string;
      receiptId: string;
    };
    const { storageKey: medStorageKey } = markerFor(harness, medicalKey);
    expect(harness.records.has(medStorageKey)).toBe(true);
    await expect(protocol.acknowledge(medicalReceipt)).resolves.toEqual({ ok: true });
    expect(harness.records.has(medStorageKey)).toBe(false);
  });

  it('never stores the clinical payload in its duplicate-protection marker', async () => {
    const sensitiveText = 'Paciente estable con dolor 8/10';
    await protocol.withWriteLock('handoff:141437', async guard => {
      await guard.beginWrite();
      return { error: sensitiveText, writeMayHaveSucceeded: true };
    });
    const serialized = JSON.stringify([...harness.records.values()]);
    const storageKey = [...harness.records.keys()][0] || '';

    expect(serialized).not.toContain(sensitiveText);
    expect(serialized).not.toMatch(/observation|answers|patient|run|score|category/i);
    expect(serialized).toContain('ambiguous');
    expect(storageKey).toMatch(/^hhr-clinical-write-guard-[a-f0-9]{64}$/);
    expect(storageKey).not.toContain('141437');
    expect(harness.records.get(storageKey)).not.toHaveProperty('key');
  });

  it('does not verify a handoff readback unless the POST was positively acknowledged', async () => {
    const g = globalThis as Record<string, any>;
    const batchId = '11111111-2222-4333-8444-555555555551';
    const batchStore = new Map<string, unknown>([
      [
        `hhr-handoff-batch-${batchId}`,
        {
          allowedEncounterIds: ['501'],
          handoffKind: 'medical',
          practitionerRoleId: '7',
          createdAt: TEST_NOW_MS,
        },
      ],
    ]);
    const calls: string[] = [];
    let readCount = 0;
    const handoff = g.HhrClinicalHandoffRuntime.create({
      chrome: {
        storage: {
          session: {
            get: async (k: string) => (batchStore.has(k) ? { [k]: batchStore.get(k) } : {}),
            set: async () => {},
          },
        },
      },
      crypto: globalThis.crypto,
      fetchWithTimeout: async (url: string, init?: { method?: string; body?: string }) => {
        calls.push(`${init?.method || 'GET'} ${url}`);
        if (url.includes('/shiftChangeObservationEntry') && init?.method === 'POST') {
          const payload = JSON.parse(String(init.body || '{}'));
          expect(payload.encounterEventTypeId).toBe(
            g.HhrPrescriptionPrint.handoffEncounterEventTypeId('medical')
          );
          throw new Error('socket hang up');
        }
        if (url.includes('/shiftChangeObservationEntry/501/42')) {
          readCount += 1;
          return {
            ok: true,
            status: 200,
            json: async () =>
              readCount === 1
                ? []
                : [{ id: 99, observation: 'Estable', encounterEventTypeId: 1, authorHealthCarePractitionerId: 42 }],
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      },
      getFichaFetchInfo: async () => ({
        info: {
          apiOrigin: 'https://fichamedicoback.rayensalud.cl',
          token: 'Bearer test',
          facId: '10',
          practitionerId: '42',
          practitionerRoleId: '7',
          identityVerified: true,
        },
      }),
      resolveSessionHandoffKind: () => 'medical',
      fetchFichaClaims: async () => ({ claims: ['Ver_Cambio_Turno', 'Ingresar_Cambio_Turno'] }),
      hasFichaClaim: (r: { claims: string[] }, c: string) => r.claims.includes(c),
      fetchActiveHospitalizedPatients: async () => ({ patients: [] }),
      mapWithConcurrency: async (items: unknown[], _n: number, fn: (i: unknown) => Promise<unknown>) =>
        Promise.all(items.map(fn)),
      serializeClinicalWriteProtection: async () => null,
      withClinicalWriteLock: async (_k: string, fn: (guard: WriteGuard) => Promise<Record<string, unknown>>) =>
        fn({ generationId: 'g1', beginWrite: async () => ({ ok: true }) }),
      verifyEncounterStillHospitalized: async () => ({ ok: true }),
      clinicalRecordKey: (_kind: string, entry: { id?: number }) => String(entry?.id || ''),
      collectClinicalTimestampBaseline: () => new Set(),
      hasNewClinicalTimestamp: () => true,
      fetchOfficialPdf: async () => ({}),
      openPdfPrintDialog: async () => ({}),
      prescriptionPrint: g.HhrPrescriptionPrint,
      now: () => TEST_NOW_MS,
      wait: async () => {},
    });

    const result = await handoff.handleSaveRequest({
      batchId,
      encId: '501',
      observation: 'Estable',
    });

    expect(result.verified).not.toBe(true);
    expect(result.writeMayHaveSucceeded).toBe(true);
    expect(calls.some(call => call.includes('getFinishRegister'))).toBe(false);
  });

  it('finishes the Eloisa encounter event after verifying a handoff readback', async () => {
    const g = globalThis as Record<string, any>;
    const batchId = '11111111-2222-4333-8444-555555555552';
    const batchStore = new Map<string, unknown>([
      [
        `hhr-handoff-batch-${batchId}`,
        {
          allowedEncounterIds: ['501'],
          handoffKind: 'nursing',
          practitionerRoleId: '7',
          createdAt: TEST_NOW_MS,
        },
      ],
    ]);
    const calls: Array<{ method: string; url: string; body?: string }> = [];
    let readCount = 0;
    const makeRuntime = (finishEvent: Record<string, unknown>) =>
      g.HhrClinicalHandoffRuntime.create({
        chrome: {
          storage: {
            session: {
              get: async (k: string) => (batchStore.has(k) ? { [k]: batchStore.get(k) } : {}),
              set: async () => {},
            },
          },
        },
        crypto: globalThis.crypto,
        fetchWithTimeout: async (url: string, init?: { method?: string; body?: string }) => {
          const method = init?.method || 'GET';
          calls.push({ method, url, body: init?.body });
          if (url.includes('/shiftChangeObservationEntry') && method === 'POST') {
            return { ok: true, status: 200, text: async () => JSON.stringify({ id: 99 }) };
          }
          if (url.includes('/shiftChangeObservationEntry/501/42')) {
            readCount += 1;
            return {
              ok: true,
              status: 200,
              json: async () =>
                readCount === 1
                  ? []
                  : [
                      {
                        id: 99,
                        observation: 'Turno sin incidentes',
                        encounterEventTypeId: 2,
                        authorHealthCarePractitionerId: 42,
                        startDateTime: '2026-07-15T12:00:00-06:00',
                      },
                    ],
            };
          }
          if (url.includes('encounterEvent/0/getFinishRegister')) {
            return { ok: true, status: 200, text: async () => JSON.stringify(finishEvent) };
          }
          if (url.includes('/confirmedEncounterEvent')) {
            return { ok: true, status: 200, json: async () => ({}) };
          }
          return { ok: true, status: 200, json: async () => ({}) };
        },
        getFichaFetchInfo: async () => ({
          info: {
            apiOrigin: 'https://fichamedicoback.rayensalud.cl',
            token: 'Bearer test',
            facId: '10',
            practitionerId: '42',
            practitionerRoleId: '7',
            identityVerified: true,
          },
        }),
        resolveSessionHandoffKind: () => 'nursing',
        fetchFichaClaims: async () => ({ claims: ['Ver_Cambio_Turno', 'Ingresar_Cambio_Turno'] }),
        hasFichaClaim: (r: { claims: string[] }, c: string) => r.claims.includes(c),
        fetchActiveHospitalizedPatients: async () => ({ patients: [] }),
        mapWithConcurrency: async (items: unknown[], _n: number, fn: (i: unknown) => Promise<unknown>) =>
          Promise.all(items.map(fn)),
        serializeClinicalWriteProtection: async () => null,
        withClinicalWriteLock: async (_k: string, fn: (guard: WriteGuard) => Promise<Record<string, unknown>>) =>
          fn({ generationId: 'g2', beginWrite: async () => ({ ok: true }) }),
        verifyEncounterStillHospitalized: async () => ({ ok: true }),
        clinicalRecordKey: (_kind: string, entry: { id?: number }) => String(entry?.id || ''),
        collectClinicalTimestampBaseline: () => new Set(),
        hasNewClinicalTimestamp: () => true,
        fetchOfficialPdf: async () => ({}),
        openPdfPrintDialog: async () => ({}),
        prescriptionPrint: g.HhrPrescriptionPrint,
        now: () => TEST_NOW_MS,
        wait: async () => {},
      });

    const okEvent = { id: 777, encounterId: 501, facilityId: 10, healthCarePractitionerRoleId: 7 };
    const okRuntime = makeRuntime(okEvent);
    const saved = await okRuntime.handleSaveRequest({
      batchId,
      encId: '501',
      observation: 'Turno sin incidentes',
    });
    expect(saved.ok).toBe(true);
    expect(saved.finishConfirmed).toBe(true);
    const finishGet = calls.find(c => c.url.includes('encounterEvent/0/getFinishRegister'));
    const finishPut = calls.find(c => c.url.includes('/confirmedEncounterEvent'));
    expect(finishPut?.method).toBe('PUT');
    expect(finishPut?.url).toContain('healthCarePractitionerRoleId=7');
    expect(finishPut?.url).toContain('facilityId=10');
    expect(JSON.parse(String(finishPut?.body || '{}'))).toEqual(okEvent);
    expect(calls.indexOf(finishGet!)).toBeLessThan(calls.indexOf(finishPut!));

    // Rejects finish event belonging to a different encounter or facility.
    readCount = 0;
    calls.length = 0;
    const mismatchRuntime = makeRuntime({ id: 778, encounterId: 999, facilityId: 10, healthCarePractitionerRoleId: 7 });
    const mismatched = await mismatchRuntime.handleSaveRequest({
      batchId,
      encId: '501',
      observation: 'Turno sin incidentes',
    });
    expect(mismatched.finishConfirmed).not.toBe(true);
    expect(calls.some(c => c.url.includes('/confirmedEncounterEvent'))).toBe(false);

    readCount = 0;
    calls.length = 0;
    const wrongFacilityRuntime = makeRuntime({ id: 779, encounterId: 501, facilityId: 99, healthCarePractitionerRoleId: 7 });
    const wrongFacility = await wrongFacilityRuntime.handleSaveRequest({
      batchId,
      encId: '501',
      observation: 'Turno sin incidentes',
    });
    expect(wrongFacility.finishConfirmed).not.toBe(true);
    expect(calls.some(c => c.url.includes('/confirmedEncounterEvent'))).toBe(false);
  });

  it('revalidates score attribution and both history sources before beginWrite', async () => {
    const g = globalThis as Record<string, any>;
    const order: string[] = [];
    const beginWrite = vi.fn().mockImplementation(async () => {
      order.push('beginWrite');
      return { ok: true };
    });

    const makeScoreWrite = (practitionerId: string) =>
      g.HhrClinicalScoreWriteRuntime.create({
        scoreWriteModel: {
          prepareEvaluationSubmission: () => ({ ok: true, total: 18, classification: { valueId: '1', valueName: 'Bajo' } }),
          buildEvaluationPayload: () => ({ payload: true }),
          readCreatedIdentity: () => ({ id: '1' }),
          matchesEvaluationForm: () => true,
          buildEvaluationRecord: () => ({ total: 18 }),
        },
        fetchWithTimeout: async () => {
          order.push('postEvaluationScale');
          return { ok: false, status: 400, text: async () => '' };
        },
        fetchFichaClaims: async () => ({
          claims: ['Ver_Instrumento_Evaluacion', 'Ingresar_Instrumento_Evaluacion'],
        }),
        hasFichaClaim: (r: { claims: string[] }, c: string) => r.claims.includes(c),
        verifyEncounterStillHospitalized: async () => ({ ok: true, encounter: { hospitalDepartmentId: '1' } }),
        fetchCudyrDefinitions: async () => ({}),
        fetchCudyrCategories: async () => ({ items: [] }),
        resolveCudyrFormId: () => '1',
        getScaleDefinition: async () => ({
          definition: { instrument: 'BRADEN', formId: '1', metaFormId: '1', metaFormCode: 'BRADEN', fields: [], results: [] },
        }),
        readScoresBatch: async () => ({
          info: {
            apiOrigin: 'https://fichamedicoback.rayensalud.cl',
            token: 'Bearer test',
            facId: '10',
            practitionerId,
            practitionerRoleId: '7',
            role: 'Enfermero(a)',
            identityVerified: true,
          },
          patient: {
            encounterId: '501',
            birthDate: '1980-01-01',
            administrativeSexId: 1,
            hospitalDepartmentId: '1',
          },
        }),
        fetchScaleHistoryEvents: async () => {
          order.push('fetchScaleHistoryEvents');
          return { events: [] };
        },
        fetchEvaluationForms: async () => {
          order.push('fetchEvaluationForms');
          return { forms: [] };
        },
        withClinicalWriteLock: async (_k: string, fn: (guard: WriteGuard) => Promise<Record<string, unknown>>) =>
          fn({ generationId: 'g3', beginWrite }),
        clinicalRecordKey: () => 'k',
        collectClinicalTimestampBaseline: () => new Set(),
        hasNewClinicalTimestamp: () => true,
        prescriptionPrint: g.HhrPrescriptionPrint,
        wait: async () => {},
      });

    // Rejects non-numeric practitionerId before calling beginWrite.
    const invalid = await makeScoreWrite('not-numeric').handleSaveRequest({
      batchId: 's1',
      encId: '501',
      instrument: 'BRADEN',
      answers: {},
      sender: { tab: { id: 1 } },
    });
    expect(invalid.error).toBeTruthy();
    expect(beginWrite).not.toHaveBeenCalled();

    // Reads BOTH baseline sources before beginWrite and POST.
    await makeScoreWrite('42').handleSaveRequest({
      batchId: 's1',
      encId: '501',
      instrument: 'BRADEN',
      answers: {},
      sender: { tab: { id: 1 } },
    });
    expect(order.indexOf('fetchScaleHistoryEvents')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('fetchEvaluationForms')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('fetchScaleHistoryEvents')).toBeLessThan(order.indexOf('beginWrite'));
    expect(order.indexOf('fetchEvaluationForms')).toBeLessThan(order.indexOf('beginWrite'));
    expect(order.indexOf('beginWrite')).toBeLessThan(order.indexOf('postEvaluationScale'));
  });

  it('keeps background as an orchestrator with pure recovery policy injected', () => {
    const createSpy = vi.fn();
    loadWorker({
      afterImport(name: string, context: Record<string, any>) {
        if (name === 'clinico/clinical-write-runtime.js') {
          const orig = context.HhrClinicalWriteRuntime.create;
          context.HhrClinicalWriteRuntime = {
            ...context.HhrClinicalWriteRuntime,
            create: (deps: Record<string, unknown>) => {
              createSpy(deps);
              return orig(deps);
            },
          };
        }
      },
    });
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recoveryPolicy: expect.objectContaining({
          parseRecoveryRequest: expect.any(Function),
          evaluateConfirmationState: expect.any(Function),
        }),
      })
    );
  });
});
