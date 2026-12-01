// @vitest-environment jsdom
import { expect, it } from 'vitest';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import '../../../extension/ficha/hhr-medication-units-main.js';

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
