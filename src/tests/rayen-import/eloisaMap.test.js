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

it('distingue la página de una ficha y la de una lista de pacientes', () => {
  const routes = ['/dashboard/encounter-list', '/dashboard/encounter-list-nurse/', '/dashboard/encounter-list/101', '/dashboard/encounter-list-nurse/101/plan',
    '/dashboard/encounter-listx', '/otro/dashboard/encounter-list/101'];
  expect(routes.map(route => [map.isWorklist(route), map.isFicha(route)])).toEqual([[true, false], [true, false], [false, true], [false, true], [false, false], [false, false]]);
  expect(map.isFicha({ pathname: '/dashboard/encounter-list/7' })).toBe(true);
  expect(map.select.barLabels).toContain('#menu-app-bar-element');
});

it('no action column is inferred from duplicate aliases, grouped or stacked headings', () => {
  document.body.innerHTML = '<table><thead><tr><th>Paciente</th><th>CRD</th><th> CUDYR </th></tr></thead></table>';
  const table = document.querySelector('table');
  const find = () => map.columnIndex(table,/^(?:crd|cdr|cudyr)$/i);
  expect(find()).toBe(-1);
  table.tHead.rows[0].deleteCell(1);
  expect(find()).toBe(1);
  table.querySelector('th').colSpan = 2;
  expect(find()).toBe(-1);
  table.querySelector('th').colSpan = 1;
  table.tHead.insertRow();
  expect(find()).toBe(-1);
});

it('separa el texto de turno de los formularios y filas sin acción identificable', () => {
  const list = document.createElement('div');
  list.innerHTML = '<div><div><p class="MuiTypography-body2">Autor</p><p class="MuiTypography-body2">Texto</p></div>' +
    '<div><span>Hora</span><button class="MuiIconButton-root"></button></div></div>';
  const caption = list.querySelector('span');
  expect(map.entryRowOf(caption, list)?.row).toBe(list.firstElementChild);
  expect(map.entryRowOf(caption, null)).toBeNull();
  list.querySelector('p').append(document.createElement('textarea'));
  expect(map.entryRowOf(caption, list)).toBeNull();
});

it('reconoce los títulos de notas de ambas fichas sin tomar otras valoraciones', () => {
  const card = document.createElement('div');
  card.innerHTML = '<span class="MuiCardHeader-title"> Evolución </span>';
  expect(map.evolutionHeadingOf(card)?.nursing).toBe(false);
  card.firstChild.textContent = 'VALORACION';
  expect(map.evolutionHeadingOf(card)?.nursing).toBe(true);
  card.firstChild.textContent = 'Valoración de riesgo';
  expect(map.evolutionHeadingOf(card)).toBeNull();
});

it('distingue los estados vacíos de reposo y régimen sin confundir textos ajenos', () => {
  const value = document.createElement('p');
  value.textContent = 'No se presenta un Reposo registrado para este paciente';
  expect(map.isEmptyCare(value, 'Reposo')).toBe(true);
  expect(map.isEmptyCare(value, 'Régimen')).toBe(false);
  value.textContent = 'No presenta régimen registrado.';
  expect(map.isEmptyCare(value, 'Régimen')).toBe(true);
  value.textContent = 'No presenta diagnóstico registrado.';
  expect(map.isEmptyCare(value, 'Reposo')).toBe(false);
});

it('solo asocia las columnas de exámenes a filas completas en todos los cuerpos', () => {
  const table = document.createElement('table');
  table.innerHTML = '<thead><tr><th>Detalle</th><th>Fecha</th></tr></thead>' +
    '<tbody><tr><td>A</td><td>B</td></tr></tbody><tbody><tr><td>C</td><td>D</td></tr></tbody>';
  expect(map.alignedExamRows(table)).toHaveLength(2);
  table.rows[2].cells[0].rowSpan = 2;
  expect(map.alignedExamRows(table)).toBeNull();
  table.rows[2].cells[0].rowSpan = 1;
  table.rows[2].cells[1].remove();
  expect(map.alignedExamRows(table)).toBeNull();
});
