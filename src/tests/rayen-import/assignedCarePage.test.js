// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map-main.js';

const source = readFileSync('extension/ficha/hhr-plan-page-size-main.js', 'utf8');
const api = 'https://fichamedicoback.rayensalud.cl/api/carePlanAssignedCare/101?page=0&limit=7&showAll=false';
const initial = api.replace('limit=7', 'limit=14');
const explicit = initial.replace('page=0', 'page=7');

function block(day, hour) {
  return {
    operationResult: { code: 0 },
    carePlan: { encounterId: 101, id: 12 },
    AssignedCare: [{ id: 8, careId: 999, otherText: 'Ejemplo' }, { id: 9, careId: 3 }],
    pagination: { currentPage: 7, totalPages: 14, totalItems: 183, itemsPerPage: 14, itemCount: 14 },
    carePlanHeader: Array.from({ length: 14 }, (_, i) => ({
      scheduledDate: new Date(Date.UTC(2026, 11, day, hour + i)).toISOString().split('.')[0],
    })),
  };
}

function scenario({ now = '2026-12-18T02:00:00Z', first = block(16, 12), next = block(17, 11) } = {}) {
  const location = new URL('https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/101');
  const dataset = { hhrFichaTheme: 'compact', hhrPlanHours: '14' };
  const document = { documentElement: { dataset }, getElementById: id =>
    id === globalThis.HhrEloisaMap.tabIds.plan ? { getAttribute: () => 'true' } : null };
  const original = Response.json(first);
  const replacement = Response.json(next);
  const send = vi.fn().mockResolvedValueOnce(original).mockResolvedValue(replacement);
  const window = {
    document, location, Request, fetch: send, XMLHttpRequest: class { open(method, url) { return url; } },
    CustomEvent: class { constructor(type, fields) { this.detail = fields.detail; } }, dispatchEvent: vi.fn(),
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
  }
  const localStorage = { getItem: key => (key === 'hhr-ficha-theme-cache-v1' ? 'compact' : null) };
  runInNewContext(source, { window, document, location, localStorage, URL, AbortSignal, Date: Clock, HhrEloisaMap: globalThis.HhrEloisaMap });
  return { window, dataset, send, original, replacement };
}

it.each(['2026-12-18T02:00:00Z', '2026-12-18T11:30:00Z'])('recupera la página declarada antes y después de medianoche en Rapa Nui (%s)', async now => {
  const next = block(17, 11);
  next.AssignedCare[0].otherText = 'Otra ronda';
  const { window, send, replacement } = scenario({ now, next });
  const result = await window.fetch(new Request(api, { headers: { 'X-Test': 'example' } }));
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][0].url).toBe(initial);
  const [request, options] = send.mock.calls[1];
  expect(request.url).toBe(explicit);
  expect(request.headers.get('X-Test')).toBe('example');
  expect(options).toMatchObject({ method: 'GET', redirect: 'error' });
  expect(result).toBe(replacement);
  expect(await result.json()).toEqual(next);
  expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
  expect(window.dispatchEvent.mock.calls[0][0].detail.active).toEqual(['Otra ronda']); // DEC-141
});

it('respeta las 08 y las 20 locales y la última hora ya incluida', async () => {
  for (const [now, calls] of [['2026-12-17T13:00:00Z', 1], ['2026-12-18T00:59:59Z', 1], ['2026-12-18T01:00:00Z', 2]]) {
    const { window, send } = scenario({ now, first: block(17, 4), next: block(17, 18) });
    await window.fetch(api);
    expect(send).toHaveBeenCalledTimes(calls);
  }
});

it('no interviene en navegación manual, filtros, otros orígenes, otros planes, OFF o escrituras', async () => {
  for (const url of [explicit, api + '&filter=other', api.replace('false', 'true'), api.replace('101', '102'), api.replace('limit=7', 'limit=99'),
    api.replace('rayensalud.cl', 'example.org'), api.replace('AssignedCare', 'Medication')]) {
    const { window, send } = scenario();
    await window.fetch(url);
    expect(send).toHaveBeenCalledTimes(1);
  }
  const { window, dataset, send } = scenario();
  await window.fetch(api, { method: 'POST' });
  expect(send.mock.calls[0][0]).toBe(api);
  expect(new window.XMLHttpRequest().open('PUT', api)).toBe(api);
  dataset.hhrFichaTheme = '';
  await window.fetch(api);
  expect(send.mock.calls[1][0]).toBe(api);
  dataset.hhrFichaTheme = 'compact';
  window.document.getElementById = () => null;
  await window.fetch(api);
  expect(send).toHaveBeenCalledTimes(3);
});

it('no consulta otra vez si la página es actual, antigua, sin horarios o ambigua', async () => {
  for (const first of [block(17, 7), block(15, 1), {}, { ...block(16, 12), pagination: null },
    { ...block(16, 12), carePlanHeader: [] }, { ...block(16, 12), AssignedCare: [] }]) {
    const { window, send, original } = scenario({ first });
    expect(await window.fetch(api)).toBe(original);
    expect(send).toHaveBeenCalledTimes(1);
  }
});

it('mantiene la primera respuesta completa ante un cambio de identidad, orden, paginación, error o turno ausente', async () => {
  for (const change of [
    p => { p.carePlan.encounterId++; }, p => { p.carePlan.id++; }, p => { p.AssignedCare.reverse(); },
    p => { p.AssignedCare.pop(); }, p => { p.AssignedCare[0].careId++; }, p => { p.pagination.currentPage++; },
    p => { p.pagination.totalItems++; }, p => { p.operationResult.code++; }, p => { p.carePlanHeader.pop(); },
    p => { p.carePlanHeader.reverse(); }, p => { p.carePlanHeader[0].scheduledDate += 'Z'; },
    p => { p.carePlanHeader = block(17, 2).carePlanHeader; }, p => { p.carePlanHeader = block(18, 8).carePlanHeader; },
  ]) {
    const next = block(17, 11);
    change(next);
    const { window, original, send } = scenario({ next });
    expect(await window.fetch(api)).toBe(original);
    expect(await original.json()).toEqual(block(16, 12));
    expect(send).toHaveBeenCalledTimes(2);
  }
});

it('abandona la recuperación si cambia la ficha, se cancela la lectura o falla el servidor', async () => {
  for (const action of ['episode', 'off', 'abort', 'timeout', 'error', 'navigation']) {
    const { window, original, send, replacement, dataset } = scenario();
    const controller = new AbortController();
    send.mockImplementationOnce(async () => {
      if (action === 'episode') window.location.pathname += '0';
      if (action === 'off') dataset.hhrFichaTheme = '';
      if (action === 'abort') controller.abort();
      if (action === 'timeout') throw new DOMException('Timeout', 'TimeoutError');
      if (action === 'error') return new Response(null, { status: 500 });
      if (action === 'navigation') await window.fetch(explicit);
      return replacement;
    });
    expect(await window.fetch(api, { signal: controller.signal })).toBe(original);
    expect(send).toHaveBeenCalledTimes(action === 'navigation' ? 3 : 2);
  }
});
