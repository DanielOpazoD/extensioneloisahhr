// The map of Eloísa: one place that knows the route of a ficha, its bar, its cards and its columns.
import { expect, it } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';

const map = globalThis.HhrEloisaMap;

it('lee el episodio de una ficha médica o de enfermería, en una dirección, un Location o una ruta, y nada fuera de una ficha', () => {
  expect([
    map.episodeOf('https://fichamedico.rayensalud.cl/dashboard/encounter-list/101'),
    map.episodeOf('https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/202?tab=1'),
    map.episodeOf({ pathname: '/dashboard/encounter-list/303/historial' }),
    map.episodeOf('/dashboard/encounter-list'),
    map.episodeOf('/dashboard/encounter-list/12345678901234567'),
    map.episodeOf(undefined),
  ]).toEqual(['101', '202', '303', '', '', '']);
  expect([map.isFichaMedico('https://fichamedico.rayensalud.cl/x'), map.isFichaMedico('https://example.org/x'), map.isFichaMedico('nada')])
    .toEqual([true, false, false]);
});

it('encuentra una columna por su nombre y las filas de una tabla', () => {
  document.body.innerHTML = '<table><thead><tr><th>Indicación</th><th> Estado </th><th>Estado Orden</th></tr></thead>' +
    '<tbody><tr><td>a</td></tr><tr><td>b</td></tr></tbody></table>';
  const table = document.querySelector('table');
  expect([map.columnIndex(table, 'Estado'), map.columnIndex(table, /^estado orden$/i), map.columnIndex(table, 'Fecha'), map.columnIndex(null, 'x')])
    .toEqual([1, 2, -1, -1]);
  expect(map.rowsOf(table)).toHaveLength(2);
});
