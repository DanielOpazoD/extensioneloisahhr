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
  it('maps the episode-bound history event only in the candidate, without replacing the legacy id', () => {
    const row = { ...event, encId: 1, enceId: 41 };
    expect(history([row]).vitalEvents[0].encounterEventId).toBe('41');
    expect(history([{ ...row, encounterEventId: '41' }]).vitalEvents[0].encounterEventId).toBe('41');
    expect(history([{ ...event, id: 42 }]).vitalEvents[0].encounterEventId).toBe('42');
    expect(history([{ ...row, enceId: '41', encId: 2 }])).toMatchObject({ errorCode: 'invalid_response' });
    expect(history([{ ...row, enceId: '41', id: 9 }]).vitalEvents[0].encounterEventId).toBe('41');
    expect(project([row]).vitalEvents[0]).not.toHaveProperty('encounterEventId');
    expect(row).not.toHaveProperty('encounterEventId');
  });
  it('rejects contradictory or unsafe event ids before projecting any measurements', () => {
    for (const row of [{ enceId: 41, encounterEventId: 42 }, { enceId: [] }, { enceId: -2 },
      { enceId: 1.5 }, { enceId: Number.MAX_SAFE_INTEGER + 1 }, { enceId: 'x' }]) {
      expect(history([{ ...event, encId: 1, ...row }])).toMatchObject({ errorCode: 'invalid_response' });
    }
    for (const enceId of [0, '0', undefined, null]) {
      expect(history([{ ...event, enceId }]).vitalEvents[0]).not.toHaveProperty('encounterEventId');
    }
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
  const readDevices = (readJson: () => Promise<unknown>, clinicalDayAt = () => input.fecha) => {
    const pdf = vi.fn(async () => ({ buffer: new ArrayBuffer(1) }));
    const reader = Reflect.get(globalThis, 'HhrFichaMedicoDeviceEvidenceRuntime').create({
      clinicalSource: source, clinicalDayAt, readJson,
      resolveSession: async () => ({ info: { role: 'Médico' } }), fetchDeviceReportBuffer: pdf,
    });
    return { pdf, result: reader.fetchDeviceEvidence(input) };
  };
  const installed = { name: 'Sonda', installationDatetime: '2024-02-29T23:45:00-05:00' };
  it('keeps the exact installation instant irrespective of administrative expiry', async () => {
    for (const expirationDatetime of [null, '2020-01-01', '2099-12-31', 'sin fecha']) {
      const request = readDevices(async () => ({ status: 200, data: [{ ...installed, expirationDatetime }] }));
      expect(await request.result).toMatchObject({ source: 'json', entries: [{ ...installed, removedDatetime: null }] });
      expect(request.pdf).not.toHaveBeenCalled();
    }
    const removedDatetime = '2024-03-01T04:46:00Z';
    const request = readDevices(async () => ({ status: 200, data: [{ ...installed, removedDatetime }] }));
    expect(await request.result).toMatchObject({ entries: [{ ...installed, removedDatetime }] });
  });

  it('rejects incomplete or contradictory timelines without turning a subset into absence', async () => {
    for (const invalid of [
      ...[null, '2024-02-30T01:00:00Z', '2024-01-01T12:00', '2024-01-01T24:00Z',
        '2099-01-01T12:00Z', '0001-01-01T00:00:00Z'].map(installationDatetime => ({ installationDatetime })),
      { removedDatetime: '2024-03-01T04:44Z' }, { removedDatetime: '2099-01-01T12:00Z' },
    ]) {
      const request = readDevices(async () => ({ status: 200, data: [installed, { ...installed, ...invalid }] }));
      expect(await request.result).toMatchObject({ errorCode: 'invalid_response' });
      expect(await request.result).not.toHaveProperty('entries');
      expect(request.pdf).not.toHaveBeenCalled();
    }
  });

  it('does not accept a live snapshot across a census rollover', async () => {
    let day = input.fecha;
    const request = readDevices(async () => {
      day = '2026-06-13';
      return { status: 200, data: [installed] };
    }, () => day);
    expect(await request.result).toMatchObject({ errorCode: 'invalid_request' });
    expect(request.pdf).not.toHaveBeenCalled();
  });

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

it('accepts explicit empty sections but isolates drift, denied reads and conflicting rows', async () => {
  const history = { events: [], vitalEvents: [], nursingActivity: [] };
  const bundle = Reflect.get(globalThis, 'HhrPatientClinicalBundleRuntime').create({
    clinicalSource: source, readDevices: async () => ({ source: 'pdf', length: 3, base64: 'YWJj' }),
    readHistory: async () => history, readForms: async () => ({ ok: true, data: [] }),
    readAlerts: async () => ({ error: 'Sin acceso', errorCode: 'forbidden' }),
  });
  expect(await bundle({ encId: '1' })).toMatchObject({
    devices: { source: 'pdf' }, history, forms: { errorCode: 'invalid_response' },
    alerts: { errorCode: 'forbidden' },
  });
  for (const [name, value] of Object.entries({
    history: { events: [] }, forms: { forms: [null] }, devices: { entries: [{ encId: '2' }] },
    alerts: { skipped: true, alerts: [{}] },
  })) expect(source.section(value, '1', undefined, name).errorCode).toBe('invalid_response');
  expect(source.section({ forms: [] }, '1', undefined, 'forms')).toEqual({ forms: [] });
});
