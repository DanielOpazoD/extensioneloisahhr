import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import '../../../extension/listas/hhr-nursing-novelty.js';

const { classify, createReader } = globalThis.HhrNursingNovelty;
const stamp = '2026-11-20T09:10:00-05:00';
const author = 'Profesional de Prueba';
const evolution = { publishDatetime: '2026-11-20T14:10:00Z',
  evolutionResume: [{ HCPR_NAME: 'Médico', HCP_LEGAL: author, OBE_NOTES: '<p>Texto sintético &nbsp; para la vista breve.</p>' }] };
const indication = { publishDatetime: stamp,
  patientFreeIndicationResume: [{ HCP_ROLE: 'Médica cirujana', HCP_NAME: author }] };

it('comparte un único formateador de Rapa Nui entre ingresos y novedades solo al convertir instantes', async () => {
  const world = {};
  const DateTimeFormat = vi.fn(function (...args) { return new Intl.DateTimeFormat(...args); });
  Function('globalThis', 'Intl', readFileSync('extension/listas/hhr-nursing-novelty.js', 'utf8'))(world, { DateTimeFormat });
  const novelty = world.HhrNursingNovelty;
  const read = novelty.createReader(async () => [evolution]);
  expect(novelty.admissionMinute('')).toBe('');
  expect(novelty.admissionMinute('2026-11-20T00:05:00')).toBe('2026-11-20T00:05');
  expect(DateTimeFormat).not.toHaveBeenCalled();

  expect(novelty.admissionMinute('2026-06-20T05:05:00Z')).toBe('2026-06-19T23:05');
  expect(await read('42', stamp, author, () => true)).toMatchObject({ minute: '2026-11-20T09:10' });
  expect(DateTimeFormat).toHaveBeenCalledTimes(1);
  expect(DateTimeFormat).toHaveBeenCalledWith('en-CA', expect.objectContaining({ timeZone: 'Pacific/Easter' }));
});

it('classifies the exact medical publication independently of order and offset syntax', () => {
  expect(classify([{ ...indication, publishDatetime: '2026-11-20T15:00:00Z' }, evolution], stamp)).toBe('evolution');
  expect(classify([indication], stamp)).toBe('indication');
  expect(classify([{ ...indication, patientFreeIndicationResume: [{ HCP_ROLE: 'Enfermera' }] }], stamp)).toBeUndefined();
  expect(classify([indication, evolution], stamp)).toBeUndefined();
  expect(classify([{ ...indication, evolutionResume: evolution.evolutionResume }], stamp)).toBeUndefined();
  expect(classify([{ ...evolution, publishDatetime: '2026-11-20T14:10:00.002Z' }], stamp)).toBeUndefined();
});

it('requires the same professional for matching wall times and never guesses a time zone', () => {
  const wall = '2026-11-20T09:10:00';
  const event = { ...indication, publishDatetime: wall + '.000' };
  expect(classify([event], wall, ' PROFESIONAL  de Prueba ')).toBe('indication');
  expect(classify([event], wall, '')).toBeUndefined();
  expect(classify([event], wall, 'Otra persona')).toBeUndefined();
  expect(classify([event], stamp, author)).toBeUndefined();
});

it('identifies the sections of one publication, without forcing a mixed event into one icon', async () => {
  const diagnosis = { HCPR_ROLE:'Médico', HCP_LEGAL:author, DIAGNOSIS:'Texto de prueba' };
  const read = event => createReader(async () => [event])('42', stamp, author, () => true);
  const one = { publishDatetime:stamp, diagnosisResume:[diagnosis] };
  expect(await read(one)).toMatchObject({ kind:'diagnosis', section:'Diagnóstico', excerpt:'' });
  const mixed = { ...evolution, ...indication, ...one };
  expect(await read(mixed)).toMatchObject({ kind:undefined, section:'Evolución · Diagnóstico · Indicaciones libres' });
  expect(await read({ ...mixed, diagnosisResume:[{ ...diagnosis, IS_CROSSED_OUT:true }] }))
    .toMatchObject({ section:'Evolución · Indicaciones libres' });
  expect(await read({ ...one, diagnosisResume:[{ ...diagnosis, ARCHIVED:1 }] })).toBeUndefined();
  expect(await read({ ...mixed, diagnosisResume:[{ ...diagnosis, HCP_LEGAL:'Otra persona' }] })).toBeUndefined();
  expect(await read({ ...mixed, diagnosisResume:[{ HCP_ROLE:'Enfermera' }] })).toBeUndefined();
  expect(await read({ ...one, diagnosisResume:[{}] })).toBeUndefined();
});

it('bounds history reads and ignores a superseded response for the same episode', async () => {
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const nextStamp = '2026-11-20T14:12:00Z';
  const readHistory = vi.fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockResolvedValue([{ ...evolution, publishDatetime: nextStamp }]);
  const read = createReader(readHistory);
  const active = () => true;
  const old = read('1', stamp, author, active);
  expect(read('1', stamp, author, active)).toBe(old);
  const other = read('2', stamp, author, active);
  await Promise.resolve();
  expect(readHistory.mock.calls).toEqual([['1'], ['2']]);
  const newer = read('1', nextStamp, author, active);
  await Promise.resolve();
  expect(readHistory).toHaveBeenCalledTimes(2);
  first.resolve([indication]);
  second.resolve([]);
  expect(await old).toBeUndefined();
  expect(await other).toBeUndefined();
  expect(await newer).toEqual({
    kind: 'evolution', section: 'Evolución', minute: '2026-11-20T09:12', author, excerpt: 'Texto sintético para la vista breve.',
  });
  expect(readHistory.mock.calls).toEqual([['1'], ['2'], ['1']]);
});

it('does not retain a failed lookup or a clinical excerpt after completion', async () => {
  const lookup = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce([evolution]).mockResolvedValue([]);
  const read = createReader(lookup);
  const again = () => read('4', stamp, author, () => true);
  expect(await again()).toBeUndefined();
  expect(await again()).toMatchObject({ kind:'evolution' });
  expect(await again()).toBeUndefined();
  expect(lookup).toHaveBeenCalledTimes(3);
});
