// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/clinico/clinical-day-runtime.js';
import '../../../extension/clinico/clinical-history-coverage.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';
import '../../../extension/fichamedico/fichamedico-clinical-source.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/fichamedico/fichamedico-clinical-client.js';
import '../../../scripts/clinical-reader-pilot/reader.js';
import { readExtensionAsset } from '../support/extensionAssets.js';

const info = { apiOrigin:'https://example.invalid', practitionerId:'2', role:'Enfermera', token:'fixture' };
function setup(rows) {
  const stats = {};
  const storage = { get: async () => stats, set: async value => Object.assign(stats, value) };
  vi.stubGlobal('chrome', { storage: { session: storage } });
  const fetchWithTimeout = vi.fn(async () => Response.json(rows));
  const client = globalThis.HhrFichaMedicoClinicalClient.create({
    readerPilot: globalThis.HhrReaderPilot, defaultTimeoutMs: 1000, fetchWithTimeout, resolveFetchInfo: async () => ({ info }),
  });
  return { client, stats, fetchWithTimeout, storage };
}
const history = (client, encId = '101') => client.fetchHistoryScales({ encId, censusDate:'2026-01-16', lookbackDays:2 });
const event = { encId:101, enceId:41, vitalSignObsResume:[{ LABEL:'HGT', VALUE:'123', HCP_NAME:'Synthetic' }] };
afterEach(() => vi.unstubAllGlobals());

describe('API HHR-ELOISA · local reader pilot', () => {
  it('keeps the public worker on the regular reader', () => {
    expect(readExtensionAsset('background.js')).toContain('const readerPilot = null;');
  });
  it('compares one response without returning the candidate identity or storing clinical fields', async () => {
    const {client,stats,fetchWithTimeout} = setup([event]);
    const result = await history(client);
    expect(result.ok).toBe(true);
    expect(result.vitalEvents[0]).not.toHaveProperty('encounterEventId');
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(stats).toEqual({hhrReaderPilotStats:{history_identity:1}}));
  });
  it('isolates two overlapping two-day histories when the previous episode responds last', async () => {
    const {client, fetchWithTimeout, stats} = setup([]);
    const first = Promise.withResolvers();
    const second = { encId:102, enceId:42, vitalSignObsResume:[{ LABEL:'HGT', VALUE:'97' }] };
    fetchWithTimeout.mockReturnValueOnce(first.promise).mockResolvedValueOnce(Response.json([second]));
    const previous = history(client);
    await vi.waitFor(() => expect(fetchWithTimeout).toHaveBeenCalledTimes(1));
    const current = await history(client,'102');
    first.resolve(Response.json([event]));
    const old = await previous;
    const values = result => result.vitalEvents.flatMap(row => row.vitalSignObsResume.map(v => v.VALUE));
    expect(values(current)).toEqual(['97']);
    expect(values(old)).toEqual(['123']);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(stats).toEqual({hhrReaderPilotStats:{history_identity:2}}));
  });
  it('recognizes distinct forms of one event while leaving the current form selection unchanged', async () => {
    const rows = ['INSTRUMENTO','VITAL_SIGNS'].map(formCodigo => ({formCodigo, encounterEventId:41}));
    const {client,stats,fetchWithTimeout} = setup(rows);
    expect(await client.fetchScalesReportWithInfo('101')).toEqual({ok:true, forms:[rows[1]]});
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(stats).toEqual({hhrReaderPilotStats:{forms_different:1}}));
  });
  it('never relays a different episode, including a nested vital', async () => {
    const wrong = { ...event, vitalSignObsResume:[{...event.vitalSignObsResume[0],encId:102}] };
    expect(await history(setup([wrong]).client)).toMatchObject({errorCode:'invalid_response'});
    const {client} = setup([{formCodigo:'VITAL_SIGNS',encounterId:102}]);
    expect(await client.fetchScalesReportWithInfo('101')).toMatchObject({errorCode:'invalid_response'});
  });
  it('rejects impossible installations without falling through to another request', async () => {
    const {client,fetchWithTimeout} = setup([{name:'Demo',installationDatetime:'2026-02-30T09:00:00-05:00'}]);
    const fecha = globalThis.HhrClinicalDayRuntime.clinicalDayAt(new Date());
    expect(await client.fetchDeviceEvidence({encId:'101',fecha,acceptEntries:true})).toMatchObject({errorCode:'invalid_response'});
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  });
  it('keeps readings available when diagnostics are unavailable', async () => {
    const {client,storage} = setup([event]);
    storage.get = async () => { throw Error('offline'); };
    expect(await history(client)).toMatchObject({ok:true});
  });
});
