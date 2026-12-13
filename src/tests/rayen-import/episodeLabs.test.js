import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

for (const path of ['lab-result-parser', 'lab-viewer', 'episode-labs']) {
  Function(readFileSync('extension/syslab/' + path + '.js', 'utf8'))();
}
const { create, professional } = globalThis.HhrEpisodeLabs;
const info = { identityVerified: true, professionalRun: '11111111', facId: '1', practitionerId: '2' };
const tab = { id: 4, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42' };
const sender = { tab, frameId: 0 };
const run = '22222222-2';
function fixture() {
  const deps = {
    chrome: { tabs: { get: async () => tab } }, authorize: async () => true,
    encounterOf: url => url.split('/').at(-1), resolveSession: vi.fn(async () => ({ info })),
    getContext: async () => ({ patientId: '3', patient: { run } }),
    gateway: { access: vi.fn(async () => ({ deviceId: 'linked' })), send: vi.fn(async data => ({ reports: data.reports || [] })) },
    syslab: {
      search: vi.fn(async () => ({ rutBody: '22222222', batchId: 'demo', exams: [{ id: 'example' }] })),
      details: vi.fn(async () => ({ analysis: { reports: [{
        examId: 'example', label: '01/01/2026', timestamp: 1767225600000,
        findings: ['Sangre','Orina'].map(section => ({ section, analysis: 'Sodio', unit: 'mmol/L', result: '< 100' })),
      }] } })),
    },
  };
  return { ...deps, handle: create(deps) };
}
const sync = { encId: '42', action: 'sync' };

it('matches the staff login and uploads only verified text from the current episode', async () => {
  const { handle, gateway, syslab } = fixture();
  expect(professional('11.111.111-1')).toBe('11111111-1');
  expect(professional('11111111-2')).toBe('');
  const data = await handle({ ...sync, reports: ['fake'] }, sender);
  expect(gateway.access).toHaveBeenCalledWith('11111111-1');
  expect(syslab.search).toHaveBeenCalledWith(expect.objectContaining({ rutBody: '22222222' }));
  expect(data.reports[0].values).toEqual([['Sangre','Sodio','mmol/L','< 100']]);
  expect(JSON.stringify(gateway.send.mock.calls)).not.toMatch(/example|22222222|fake/);
});

it('rejects a different tab episode, a changed professional and a mismatched Syslab batch', async () => {
  const { handle, resolveSession, gateway, syslab } = fixture();
  expect((await handle({ ...sync, encId: '43' }, sender)).error).toBeTruthy();
  syslab.search.mockResolvedValueOnce({ rutBody: '33333333' });
  expect((await handle(sync, sender)).error).toBeTruthy();
  resolveSession.mockResolvedValueOnce({ info }).mockResolvedValueOnce({ info: { ...info, professionalRun: '33333333' } });
  expect((await handle(sync, sender)).error).toBeTruthy();
  expect(gateway.send).not.toHaveBeenCalled();
});

it('never uses a different staff registration on a shared PC', async () => {
  const { handle, gateway, syslab } = fixture();
  gateway.access.mockResolvedValueOnce(null);
  expect(await handle(sync, sender)).toEqual({ link: true });
  expect(syslab.search).not.toHaveBeenCalled();
  expect(gateway.send).not.toHaveBeenCalled();
});
