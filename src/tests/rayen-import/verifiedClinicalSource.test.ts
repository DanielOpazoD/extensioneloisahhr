// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import '../../../extension/fichamedico/fichamedico-clinical-source.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';

import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/censo/patient-clinical-bundle-runtime.js';

const source = Reflect.get(globalThis, 'HhrClinicalSource');
const { project } = Reflect.get(globalThis, 'HhrFichaMedicoHistoryReadModel');
const vital = { LABEL: 'FC', VALUE: '72' };
const scale = { FORM_NAME: 'Braden', VALUE: '17' };
const event = { vitalSignObsResume: [vital], evaluationInstrumentsResume: [scale] };
const history = (data: unknown) => source.history({ status: 200, data }, '1', project);

describe('API HHR-ELOISA · source before projection', () => {
  it('preserves valid history exactly, including empty results', () => {
    expect(history([])).toEqual(project([]));
    expect(history([event])).toEqual(project([event]));
  });
  it('refuses an unknown shape or an explicitly different episode', () => {
    for (const data of [null, {}, [[]], [{}], [null], [{ ...event, encounterId: 2 }]]) {
      expect(history(data)).toMatchObject({ errorCode: 'invalid_response' });
    }
  });
  it('keeps only independent data for inspection and refuses staffing', () => {
    for (const row of [null, [], { LABEL: 'FC' }, { VALUE: '72' }, { ...vital, VALUE: {} }]) {
      const result = history([{ ...event, vitalSignObsResume: [vital, row] }]);
      expect(result).toMatchObject({ errorCode: 'invalid_response', intactSeries: 'events',
        events: project([event]).events, vitalEvents: [] });
      expect(result).not.toHaveProperty('nursingActivity');
    }
    expect(history([{ ...event, evaluationInstrumentsResume: [null] }]))
      .toMatchObject({ intactSeries: 'vitalEvents', events: [], vitalEvents: project([event]).vitalEvents });
    expect(history([{ ...event, shiftChangeResume: [null] }])).toMatchObject({ errorCode: 'invalid_response' });
    expect(history([{ vitalSignObsResume: [null], evaluationInstrumentsResume: [null] }]))
      .not.toHaveProperty('intactSeries');
  });
});

describe('API HHR-ELOISA · device and bundle containment', () => {
  const input = { encId: '1', fecha: '2026-06-12', acceptEntries: true };
  const readDevices = (readJson: () => Promise<unknown>) => {
    const pdf = vi.fn(async () => ({ buffer: new ArrayBuffer(1) }));
    const reader = Reflect.get(globalThis, 'HhrFichaMedicoDeviceEvidenceRuntime').create({
      clinicalSource: source, clinicalDayAt: () => input.fecha, readJson,
      resolveSession: async () => ({ info: { role: 'Médico' } }), fetchDeviceReportBuffer: pdf,
    });
    return { pdf, result: reader.fetchDeviceEvidence(input) };
  };
  it('recovers incomplete JSON, but never probes a PDF after denial, cancellation, rate limit or mismatch', async () => {
    const broken = readDevices(async () => ({ status: 206, data: [] }));
    expect(await broken.result).toMatchObject({ source: 'pdf' });
    expect(broken.pdf).toHaveBeenCalledTimes(1);
    for (const fault of [{ status: 401 }, { status: 403 }, { status: 429 }, { cause: { name: 'AbortError' } }]) {
      const denied = readDevices(async () => { throw fault; });
      expect(await denied.result).toHaveProperty('error');
      expect(denied.pdf).not.toHaveBeenCalled();
    }
    const other = readDevices(async () => ({ status: 200, data: [{ name: 'VVP', encId: '2' }] }));
    expect(await other.result).toMatchObject({ errorCode: 'invalid_request' });
    expect(other.pdf).not.toHaveBeenCalled();
  });
  it('rejects conflicting metadata before relay and never exports a thrown payload', async () => {
    const readAlerts = vi.fn(async () => ({ skipped: true, alerts: [] }));
    const read = Reflect.get(globalThis, 'HhrPatientClinicalBundleRuntime').create({
      clinicalSource: source, readAlerts, readHistory: async () => ({ fecha: '2026-06-11', events: [] }),
      readForms: async () => { throw new Error('sentinel'); }, readDevices: async () => ({ entries: [] }),
    });
    expect(await read({ ...input, censusDate: '2026-06-10' })).toMatchObject({ errorCode: 'invalid_request' });
    expect(readAlerts).not.toHaveBeenCalled();
    const result = await read(input);
    expect(result).toMatchObject({ history: { errorCode: 'invalid_request' }, forms: { errorCode: 'unexpected' },
      devices: { entries: [] }, alerts: { skipped: true } });
    expect(JSON.stringify(result)).not.toContain('sentinel');
  });
});
