// @vitest-environment jsdom
// The marks the worklist view sets for its sheets, on a synthetic list shaped like Eloísa's (structure only).
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/listas/hhr-native-worklist-presentation.js';

const list = (rows = '<tr><td><div data-hhr-patient-name-row=""><span></span><span>Paciente sintético</span></div></td><td>Sala</td></tr>') => {
  document.body.innerHTML = `<main><div class="MuiBox-root" id="box">
    <div role="tablist"><button role="tab">Asignados</button></div>
    <div class="MuiPaper-root" id="filters"><div class="MuiFormControl-root"><input id="search-encounter-list"></div></div>
    <div role="tabpanel"><p id="heading">Resultados de búsqueda pacientes asignados (1)</p>
      <div id="wrapper"><div class="MuiTableContainer-root"><table><thead><tr><th>Paciente</th><th>Ubicación</th></tr></thead>
        <tbody>${rows}</tbody></table></div></div></div></div></main>`;
};
let view;
afterEach(() => { view?.dispose(); view = null; document.body.replaceChildren(); });

it('marks the root, the search, the line before the list, its container and the cell of a patient, and takes them back', () => {
  list();
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list');
  const root = document.documentElement, container = document.querySelector('.MuiTableContainer-root');
  expect(document.querySelector('table').getAttribute('data-hhr-compact-worklist')).toBe('results');
  expect(root.getAttribute('data-hhr-worklist-page')).toBe('layout');
  expect(document.getElementById('filters').getAttribute('data-hhr-worklist-search')).toBe('paper');
  expect(document.getElementById('box').getAttribute('data-hhr-worklist-search')).toBe('box');
  // The heading of the results is the line right before the list, inside its tab panel.
  expect(document.getElementById('heading').getAttribute('data-hhr-worklist-before')).toBe('results');
  expect(container.hasAttribute('data-hhr-worklist-container')).toBe(true);
  expect(document.querySelector('td').getAttribute('data-hhr-patient-cell')).toBe('plain');
  expect(document.querySelectorAll('[data-hhr-patient-cell]')).toHaveLength(1);

  // A discharge reads as one in its cell.
  document.querySelector('[data-hhr-patient-name-row]').setAttribute('data-hhr-patient-name-row', 'discharge');
  view.refresh('/dashboard/encounter-list');
  expect(document.querySelector('td').getAttribute('data-hhr-patient-cell')).toBe('discharge');

  // Away from the worklist nothing stays.
  view.refresh('/dashboard/encounter/1');
  expect(root.hasAttribute('data-hhr-worklist-page')).toBe(false);
  expect(document.querySelector('[data-hhr-worklist-search],[data-hhr-worklist-before],[data-hhr-worklist-container],[data-hhr-patient-cell]')).toBeNull();
});

it('says a list without its laid-out filters on the root as a plain worklist page', () => {
  list();
  document.querySelector('[role="tablist"]').remove();
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list');
  expect(document.querySelector('[data-hhr-worklist-layout]')).toBeNull();
  expect(document.documentElement.getAttribute('data-hhr-worklist-page')).toBe('');
  view.dispose(); view = null;
  expect(document.documentElement.hasAttribute('data-hhr-worklist-page')).toBe(false);
});

it('draws the treating doctor as «Nombre Apellido», with or without «Dra.», and takes it back', () => {
  const doctor = value => `<td data-hhr-worklist-doctor=""><div class="MuiFormControl-root"><div class="MuiInputBase-root"><div class="MuiSelect-select">${value}</div></div></div></td>`;
  list(`<tr><td><div data-hhr-patient-name-row=""><span>Paciente sintético</span></div></td>${doctor('<p class="MuiTypography-root">Dra. Ana Rojas</p>')}</tr>` +
    `<tr><td><div data-hhr-patient-name-row=""><span>Otro paciente</span></div></td>${doctor('Luis Ejemplo')}</tr>`);
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list-nurse');
  const values = [...document.querySelectorAll('.MuiSelect-select')].map(value => (value.querySelector('p') || value).getAttribute('data-hhr-doctor-name'));
  // The second already reads as a name: it is not marked.
  expect(values).toEqual(['Ana Rojas', null]);
  view.refresh('/dashboard/encounter/1');
  expect(document.querySelector('[data-hhr-doctor-name]')).toBeNull();
});

it('agrupa lecturas sticky antes de escribir atributos, omite scrollports con barra estática y evita mutaciones redundantes (DEC-090)', () => {
  document.body.innerHTML = `<header class="MuiAppBar-root" style="position:static"></header>
    <main><div class="MuiBox-root" id="box">
      <div role="tablist"><button role="tab">Asignados</button></div>
      <div class="MuiPaper-root" id="filters"><div class="MuiFormControl-root"><input id="search-encounter-list"></div></div>
      <div role="tabpanel" id="panel">
        <p>Resultados de búsqueda pacientes asignados (1)</p>
        <div class="wrap-a"><div class="MuiTableContainer-root"><table id="t1"><thead><tr><th>Paciente</th></tr></thead>
          <tbody><tr><td><div data-hhr-patient-name-row=""><span></span><span>Paciente Alfa</span></div></td></tr></tbody></table></div></div>
        <p>Mis pacientes de interconsulta en Medicina (1)</p>
        <div class="wrap-b"><div class="MuiTableContainer-root"><table id="t2"><thead><tr><th>Paciente</th></tr></thead>
          <tbody><tr><td><div data-hhr-patient-name-row=""><span></span><span>Paciente Beta</span></div></td></tr></tbody></table></div></div>
      </div></div></main>`;
  const banner = document.querySelector('header.MuiAppBar-root');
  Object.defineProperty(banner, 'offsetHeight', { configurable: true, value: 56 });
  const realGetStyle = window.getComputedStyle.bind(window);
  const styleSpy = vi.spyOn(window, 'getComputedStyle');
  view = globalThis.HhrNativeWorklistPresentation.create();
  try {
    // 1. Con barra estática, no recorre ancestros de cada tabla para buscar scrollports.
    styleSpy.mockClear();
    view.refresh('/dashboard/encounter-list');
    expect(styleSpy).toHaveBeenCalledTimes(1);
    expect(styleSpy).toHaveBeenCalledWith(banner);
    expect(document.getElementById('t1').style.getPropertyValue('--hhr-worklist-sticky-top')).toBe('0px');
    expect(document.getElementById('t2').style.getPropertyValue('--hhr-worklist-sticky-top')).toBe('0px');

    // 2. Un refresco estable no reescribe atributos ya vigentes.
    const observer = new MutationObserver(() => {});
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
    view.refresh('/dashboard/encounter-list');
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();

    // 3. Con barra sticky, lee estilos de ancestros compartidos una sola vez por pasada y antes de escribir tablas.
    banner.style.position = 'sticky';
    banner.style.top = '0px';
    const panel = document.getElementById('panel');
    styleSpy.mockClear();
    const order = [];
    const origSetAttr = Element.prototype.setAttribute;
    const setAttrSpy = vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function patched(name, val) {
      if (name === 'data-hhr-compact-worklist') order.push('write');
      return origSetAttr.call(this, name, val);
    });
    styleSpy.mockImplementation(el => {
      order.push('read');
      return realGetStyle(el);
    });
    document.getElementById('t1').removeAttribute('data-hhr-compact-worklist');
    document.getElementById('t2').removeAttribute('data-hhr-compact-worklist');
    try {
      view.refresh('/dashboard/encounter-list');
    } finally {
      setAttrSpy.mockRestore();
    }
    const panelReads = styleSpy.mock.calls.filter(([el]) => el === panel).length;
    expect(panelReads).toBe(1);
    expect(order.lastIndexOf('read')).toBeLessThan(order.indexOf('write'));
    expect(document.getElementById('t1').style.getPropertyValue('--hhr-worklist-sticky-top')).toBe('56px');
    expect(document.getElementById('t2').style.getPropertyValue('--hhr-worklist-sticky-top')).toBe('56px');
  } finally {
    styleSpy.mockRestore();
  }
});
