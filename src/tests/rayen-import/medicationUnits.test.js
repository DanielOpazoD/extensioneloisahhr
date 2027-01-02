// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/ficha/hhr-medication-units-main.js';

beforeEach(() => { vi.stubGlobal('localStorage', createPageStorage()); });
afterEach(() => { vi.unstubAllGlobals(); });

// Both renderers use the same React and JSX runtime as on the host page.
const bridge = globalThis.HhrMedicationUnits;
const requireNative = id => ({12115:React, 95155:jsxRuntime})[id];
function renderer(id) {
  let runtime;
  bridge.bind((module, exports, require) => { runtime = require(95155); }, id)({}, {}, requireNative);
  return runtime;
}

it('agrupa unidades en Fármacos y Posología conservando los caracteres y el texto libre', () => {
  const rows = renderer(39741), text = renderer(98207);
  const { jsx } = jsxRuntime;
  const span = props => jsx('span', {children:props.children});
  const disclosure = props => text.jsxs(span, {variant:'caption', children:[props.text, null]});
  const name = 'Medicamento 200 mg en 100 ml';
  const dose = '0,9 % cada 12 horas';
  const cell = children => jsx('td', {children});
  const indication = jsx(disclosure, {text:dose});
  const row = rows.jsxs(props => jsx('tr', {children:props.children}), {hover:true, children:[
    cell('1 d'), cell(jsx(span, {children:[jsx(span, {variant:'caption', children:name}, 'name')]})),
    cell(jsx(disclosure, {text:dose, requiresValidation:false})), cell(indication), cell('Profesional'), cell(''),
  ]});
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(jsx('table', {children:jsx('tbody', {children:row})}));
  const table = host.firstElementChild, cells = table.rows[0].cells;
  expect(cells[1].textContent).toBe(name);
  expect(cells[2].textContent).toBe(dose);
  expect([...table.querySelectorAll('[data-hhr-dose-token]')].map(el => el.textContent)).toEqual(['200 mg','100 ml','0,9 %','cada 12 horas']);
  expect(cells[3].querySelector('[data-hhr-dose-token]')).toBeNull();
  expect(cells[3].textContent).toBe(dose);
});

it('tolerates an extra column and reordered dose, but skips ambiguous rows (DEC-100)', () => {
  const {jsx} = jsxRuntime;
  const cell = children => jsx('td',{children});
  const name = cell(jsx('div',{children:[jsx('span',{variant:'caption',children:'Ejemplo 50 mg'},'x')]}));
  const dose = cell(jsx('div',{text:'5 ml',requiresValidation:false}));
  const rows = renderer(39741);
  const render = children => rows.jsxs('tr',{hover:true,children}).props.children;
  const cells = [dose,cell(''),cell(''),name,cell(''),cell(''),cell('')];
  const result = render(cells);
  expect(result[0]).not.toBe(dose);
  expect(result[3]).not.toBe(name);
  expect(result[1]).toBe(cells[1]);
  for (const extra of [name,dose]) {
    const ambiguous = [...cells,extra];
    expect(render(ambiguous)).toEqual(ambiguous);
  }
});

it('deja de envolver dosis inmediatamente cuando cambia a OFF sin recargar la pestaña (DEC-225)', () => {
  const { jsx } = jsxRuntime;
  const cell = children => jsx('td', { children });
  const name = cell(jsx('div', { children: [jsx('span', { variant: 'caption', children: 'Paracetamol 500 mg' }, 'x')] }));
  const dose = cell(jsx('div', { text: '1 g cada 8 h', requiresValidation: false }));
  const rows = renderer(39741);
  const cells = [cell(''), name, dose, cell(''), cell(''), cell('')];
  expect(rows.jsxs('tr', { hover: true, children: cells }).props.children[1]).not.toBe(name);

  localStorage.setItem('hhr-eloisa-original', '1');
  localStorage.removeItem('hhr-ficha-theme-cache-v1');
  expect(rows.jsxs('tr', { hover: true, children: cells }).props.children[1]).toBe(name);
});
