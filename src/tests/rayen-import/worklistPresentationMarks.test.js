// @vitest-environment jsdom
// The marks the worklist view sets for its sheets, on a synthetic list shaped like Eloísa's (structure only).
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/listas/hhr-worklist-cudyr.js';
import '../../../extension/listas/hhr-worklist-rows.js';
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

it('marca «Sin asignación» como sutil sin mutar el texto nativo en ambas listas y se limpia al asignar o salir (DEC-119)', () => {
  const muiDoctor = value => `<td data-hhr-worklist-doctor=""><div class="MuiFormControl-root"><div class="MuiInputBase-root"><div class="MuiSelect-select" role="combobox">${value}</div><svg class="MuiSelect-icon"></svg></div></div></td>`;
  const nativeDoctor = value => `<td data-hhr-worklist-doctor=""><select><option selected>${value}</option></select></td>`;
  const plainDoctor = value => `<td data-hhr-worklist-doctor=""><span>${value}</span></td>`;
  list(
    `<tr><td><div data-hhr-patient-name-row=""><span>Paciente A</span></div></td>${muiDoctor('Sin asignación')}</tr>` +
    `<tr><td><div data-hhr-patient-name-row=""><span>Paciente B</span></div></td>${muiDoctor('<p class="MuiTypography-root">Sin asignación</p>')}</tr>` +
    `<tr><td><div data-hhr-patient-name-row=""><span>Paciente B2</span></div></td>${muiDoctor('<div class="MuiBox-root"><span class="MuiTypography-caption">Sin asignación</span></div>')}</tr>` +
    `<tr><td><div data-hhr-patient-name-row=""><span>Paciente C</span></div></td>${muiDoctor('<p class="MuiTypography-root">Dra. Ana Rojas</p>')}</tr>` +
    `<tr><td><div data-hhr-patient-name-row=""><span>Paciente D</span></div></td>${nativeDoctor('Sin asignación')}</tr>` +
    `<tr><td><div data-hhr-patient-name-row=""><span>Paciente E</span></div></td>${plainDoctor('Sin asignación')}</tr>`
  );
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list');

  const doctorCells = [...document.querySelectorAll('td[data-hhr-worklist-doctor]')];
  expect(doctorCells.map(cell => cell.hasAttribute('data-hhr-doctor-unassigned-cell'))).toEqual([true, true, true, false, true, true]);
  expect(doctorCells[0].querySelector('.MuiSelect-select').hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
  expect(doctorCells[0].querySelector('.MuiSelect-select').textContent).toBe('Sin asignación');
  expect(doctorCells[1].querySelector('p').hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
  expect(doctorCells[2].querySelector('span').hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
  expect(doctorCells[3].querySelector('p').getAttribute('data-hhr-doctor-name')).toBe('Ana Rojas');
  expect(doctorCells[4].querySelector('select').hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
  expect(doctorCells[5].querySelector('span').hasAttribute('data-hhr-doctor-unassigned')).toBe(true);

  // Al asignarse un médico en el selector, desaparece el estado sin asignación.
  doctorCells[0].querySelector('.MuiSelect-select').textContent = 'Dr. Luis Ejemplo';
  view.refresh('/dashboard/encounter-list');
  expect(doctorCells[0].hasAttribute('data-hhr-doctor-unassigned-cell')).toBe(false);
  expect(doctorCells[0].querySelector('.MuiSelect-select').hasAttribute('data-hhr-doctor-unassigned')).toBe(false);
  expect(doctorCells[0].querySelector('.MuiSelect-select').getAttribute('data-hhr-doctor-name')).toBe('Luis Ejemplo');

  // Reversión limpia al salir de la lista o pasar a «Eloísa original».
  view.refresh('/dashboard/encounter/1');
  expect(document.querySelector('[data-hhr-doctor-unassigned],[data-hhr-doctor-unassigned-cell]')).toBeNull();
});

it('marca la sección activa en el menú lateral para Gestión de cuidados y el resto de las vistas, incluyendo fichas y reversión (DEC-119)', () => {
  document.body.innerHTML = `<div class="MuiDrawer-paper MuiDrawer-paperAnchorLeft"><ul>
    <li><button type="button">Lista de trabajo médico</button></li>
    <li><button type="button">Gestión de cuidados</button></li>
    <li><button type="button">Ejecución plan de cuidados</button></li>
    <li><button type="button">Informes</button></li>
  </ul></div>`;
  view = globalThis.HhrNativeWorklistPresentation.create();
  const activeIcons = () => [...document.querySelectorAll('[data-hhr-menu-active]')].map(el => el.dataset.hhrMenuIcon);

  view.refresh('/dashboard/encounter-list-nurse');
  expect(activeIcons()).toEqual(['care']);

  view.refresh('/dashboard/encounter-list-nurse/42');
  expect(activeIcons()).toEqual(['care']);

  view.refresh('/dashboard/encounter-list');
  expect(activeIcons()).toEqual(['worklist']);

  view.refresh('/dashboard/encounter-list/42');
  expect(activeIcons()).toEqual(['worklist']);

  view.refresh('/dashboard/care-plan-execute');
  expect(activeIcons()).toEqual(['plan']);

  view.refresh('/dashboard/reports');
  expect(activeIcons()).toEqual(['reports']);

  view.dispose();
  view = null;
  expect(document.querySelector('[data-hhr-menu-active],[data-hhr-menu-icon]')).toBeNull();
});

it('presenta el mensaje nativo en Mis pacientes y Altas, sin transformar errores ni otros paneles', () => {
  list();
  view = globalThis.HhrNativeWorklistPresentation.create();
  const path = '/dashboard/encounter-list';
  const panel = document.querySelector('[role="tabpanel"]');
  panel.innerHTML = '<div><p>No hay pacientes asignados</p></div><div role="dialog"><p>No hay pacientes asignados</p></div>';
  for (const tab of ['Mis pacientes', 'Pacientes egresados de alta']) {
    document.querySelector('[role="tab"]').textContent = tab;
    view.refresh(path);
    expect([...document.querySelectorAll('[data-hhr-worklist-empty]')]).toEqual([panel.querySelector('p')]);
    expect(panel.firstChild.textContent).toBe('No hay pacientes asignados');
  }
  panel.querySelector('p').firstChild.data = 'Error al cargar los datos';
  view.refresh(path);
  expect(document.querySelector('[data-hhr-worklist-empty]')).toBeNull();
  panel.textContent = 'No hay pacientes asignados';
  view.refresh('/dashboard/encounter-list-nurse');
  expect(panel.hasAttribute('data-hhr-worklist-empty')).toBe(true);
  view.dispose();
  expect(panel.hasAttribute('data-hhr-worklist-empty')).toBe(false);
});

it('suma las interconsultas de los servicios y conserva el total solo en su lista, sin reescribir la etiqueta nativa', () => {
  list();
  const path = '/dashboard/encounter-list';
  const tab = document.querySelector('[role="tab"]');
  tab.textContent = 'Mis pacientes de interconsulta';
  tab.setAttribute('aria-selected', 'true');
  const panel = document.querySelector('[role="tabpanel"]');
  const group = (service, total) => `<section><div><p>Mis pacientes de interconsulta en ${service} (${total})</p></div>
    <div><div class="MuiTableContainer-root"><table><tbody><tr><td>Paciente de prueba</td></tr></tbody></table></div></div></section>`;
  panel.innerHTML = group('Medicina Interna', 1);
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBe('(1)');
  expect(tab.textContent).toBe('Mis pacientes de interconsulta');
  expect(panel.querySelector('[data-hhr-worklist-before="referrals"]').textContent).toContain('Medicina Interna (1)');
  panel.insertAdjacentHTML('beforeend', group('Cirugía', 12));
  panel.lastElementChild.hidden = true;
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBe('(1)');
  panel.lastElementChild.hidden = false;
  panel.setAttribute('aria-busy', 'true');
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBeUndefined();
  panel.removeAttribute('aria-busy');
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBe('(13)');
  tab.setAttribute('aria-selected', 'false');
  panel.textContent = 'No hay pacientes asignados';
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBe('(13)');
  tab.setAttribute('aria-selected', 'true');
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBe('(0)');
  panel.textContent = 'Error al cargar los datos';
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBeUndefined();
  panel.innerHTML = group('Medicina', 4);
  tab.textContent += ' (4)';
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBeUndefined();
  tab.textContent = 'Mis pacientes de interconsulta';
  view.refresh(path);
  expect(tab.dataset.hhrReferralCount).toBe('(4)');
  view.refresh('/dashboard/encounter-list/1');
  expect(tab.dataset.hhrReferralCount).toBeUndefined();
});

it('reconoce la columna Visita por su encabezado y respeta los distintivos de otras columnas', () => {
  list('<tr><td><span class="MuiBadge-root"></span></td><td><span class="MuiBadge-root"></span></td></tr>');
  const th = document.querySelector('th:last-child');
  th.innerHTML = '<span>Visita</span>';
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list');
  const cells = document.querySelectorAll('td');
  expect([...document.querySelectorAll('[data-hhr-worklist-visit]')]).toEqual([th, cells[1]]);
  th.textContent = 'Aislado';
  view.refresh('/dashboard/encounter-list');
  expect(document.querySelector('[data-hhr-worklist-visit]')).toBeNull();
  expect([...document.querySelectorAll('[data-hhr-worklist-isolation]')]).toEqual([th, cells[1]]);
  view.dispose();
  expect(document.querySelector('[data-hhr-worklist-isolation]')).toBeNull();
});

it('mantiene la búsqueda nativa y devuelve las etiquetas al desmontar o reemplazar el campo', () => {
  list();
  const path = '/dashboard/encounter-list';
  const filters = document.querySelector('#filters');
  filters.insertAdjacentHTML('beforeend', '<button id="long-button" aria-label="more"></button>');
  const input = filters.querySelector('input');
  input.value = 'Prueba';
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh(path);
  expect(input.placeholder).toBe('Nombre o RUN');
  expect(input.value).toBe('Prueba');
  expect(filters.querySelector('button').getAttribute('aria-label')).toBe('Imprimir');
  const next = document.createElement('input');
  next.id = input.id;
  next.placeholder = 'Buscar en el servicio';
  next.setAttribute('aria-label', 'Búsqueda nativa');
  input.replaceWith(next);
  view.refresh(path);
  expect(input.hasAttribute('placeholder')).toBe(false);
  expect(input.hasAttribute('aria-label')).toBe(false);
  expect(next.placeholder).toBe('Buscar en el servicio');
  expect(next.getAttribute('aria-label')).toBe('Búsqueda nativa');
  view.refresh('/dashboard/reports');
  expect(filters.querySelector('button').getAttribute('aria-label')).toBe('more');
});

it('evita recorrer filas y CUDYR al cambiar la barra, y recoge cambios simultáneos y menús externos', () => {
  list('<tr><td data-hhr-worklist-doctor><span role="combobox">Dra. Ana Ejemplo</span></td></tr>');
  const path = '/dashboard/encounter-list-nurse';
  document.querySelector('#heading').textContent = 'Pacientes hospitalizados (1)';
  document.body.insertAdjacentHTML('beforeend', '<header class="MuiAppBar-root" style="position:fixed"></header>' +
    '<div role="dialog" aria-label="CUDYR"><div class="MuiDialogContent-root"><div role="combobox"></div></div></div>');
  const header = document.querySelector('header');
  const cell = document.querySelector('td');
  const dialog = document.querySelector('[role="dialog"]');
  const control = dialog.querySelector('[role="combobox"]');
  const table = document.querySelector('table');
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh(path);
  const rows = vi.spyOn(cell, 'querySelector');
  const fields = vi.spyOn(control.parentElement, 'querySelectorAll');
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:['aria-selected'] });
  try {
    Object.defineProperty(header, 'offsetHeight', { value:60 });
    header.textContent = 'Aviso';
    document.querySelector('[role="tab"]').setAttribute('aria-selected', 'true');
    view.refresh(path, observer.takeRecords());
    expect(rows).not.toHaveBeenCalled();
    expect(fields).not.toHaveBeenCalled();
    expect(table.style.getPropertyValue('--hhr-worklist-sticky-top')).toBe('60px');
    expect(cell.firstChild.dataset.hhrDoctorName).toBe('Ana Ejemplo');
    header.textContent = 'Otro aviso';
    cell.firstChild.textContent = 'Sin asignar';
    control.setAttribute('aria-controls', 'options');
    document.body.insertAdjacentHTML('beforeend', '<div><ul id="options" role="listbox"></ul></div>');
    view.refresh(path, observer.takeRecords());
    expect(cell.firstChild.hasAttribute('data-hhr-doctor-name')).toBe(false);
    expect(cell.firstChild.hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
    expect(document.querySelector('#options').dataset.hhrCrd).toBe('options');
    dialog.remove();
    table.tBodies[0].replaceChildren();
    view.refresh(path, observer.takeRecords());
    expect(dialog.hasAttribute('data-hhr-cudyr')).toBe(false);
    expect(document.querySelector('#options').hasAttribute('data-hhr-crd')).toBe(false);
    expect(table.hasAttribute('data-hhr-complete-worklist')).toBe(false);
    expect(cell.firstChild.hasAttribute('data-hhr-doctor-unassigned')).toBe(false);
  } finally {
    observer.disconnect();
    rows.mockRestore();
    fields.mockRestore();
  }
});

it('la ayuda de novedad conserva la descripción nativa y el foco si se aparta el puntero', async () => {
  list('<tr><td><button aria-describedby="native" data-hhr-novelty-help="Evolución">Novedad</button></td></tr>');
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list-nurse');
  const anchor = document.querySelector('[data-hhr-novelty-help]');
  anchor.getClientRects = () => [anchor.getBoundingClientRect()];
  anchor.getBoundingClientRect = () => ({ top:100, left:50, bottom:120, right:70, width:20 });
  anchor.focus();
  const tip = document.getElementById('hhr-worklist-novelty-tooltip');
  expect(anchor.getAttribute('aria-describedby')).toBe('native ' + tip.id);
  anchor.dispatchEvent(new Event('pointerout', { bubbles:true }));
  expect(tip.isConnected).toBe(true);
  anchor.removeAttribute('data-hhr-novelty-help');
  await Promise.resolve();
  expect(tip.isConnected).toBe(false);
  expect(anchor.getAttribute('aria-describedby')).toBe('native');
});

it('al actualizar retira los eventos de la instancia anterior y conserva la presentación de la tabla', () => {
  list();
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list-nurse');
  const anchor = document.querySelector('td');
  anchor.dataset.hhrNoveltyHelp = 'Evolución';
  anchor.getClientRects = () => [anchor.getBoundingClientRect()];
  anchor.getBoundingClientRect = () => ({ top:100, left:50, bottom:120, right:70, width:20 });
  const show = () => anchor.dispatchEvent(new Event('pointerover', {bubbles:true}));
  const tips = () => document.querySelectorAll('#hhr-worklist-novelty-tooltip').length;
  show();
  expect(tips()).toBe(1);
  view.dispose({keepMarks:true});
  show();
  expect(tips()).toBe(0);
  expect(document.documentElement.hasAttribute('data-hhr-worklist-page')).toBe(true);
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list-nurse');
  show();
  expect(tips()).toBe(1);
});

it('focuses search without clearing it and leaves typing and dialogs alone', () => {
  list();
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list-nurse');
  const input = document.querySelector('input');
  input.getClientRects = () => [{}];
  input.value = 'demo';
  const slash = el => el.dispatchEvent(new KeyboardEvent('keydown', { key:'/', bubbles:true, cancelable:true }));
  const dialog = document.createElement('dialog');
  dialog.getClientRects = () => [{}];
  document.body.append(dialog);
  expect(slash(document.body)).toBe(true);
  dialog.remove();
  expect(slash(document.body)).toBe(false);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('demo');
  expect(slash(input)).toBe(true);
  view.dispose();
  expect(slash(document.body)).toBe(true);
});

it('keeps visit and isolation badges on aligned groups only', () => {
  list('<tr><td>Uno</td><td></td></tr>');
  const table = document.querySelector('table');
  table.querySelector('th:last-child').textContent = 'Aislado';
  const group = table.createTBody();
  group.innerHTML = '<tr><td colspan="2">Grupo</td></tr><tr><td>Dos</td><td></td></tr><tr><td></td><td></td><td></td></tr>';
  view = globalThis.HhrNativeWorklistPresentation.create();
  const scan = () => view.refresh('/dashboard/encounter-list');
  scan();
  expect([...group.querySelectorAll('[data-hhr-worklist-isolation]')]).toEqual([group.rows[1].cells[1]]);
  table.querySelector('th').textContent = 'Aislamiento';
  scan();
  expect(table.querySelector('[data-hhr-worklist-isolation]')).toBeNull();
});

it('omite reescanear la tabla cuando solo mutan las superposiciones inyectadas (.hhr-novelty-preview)', () => {
  list('<tr><td data-hhr-worklist-doctor><span role="combobox">Dra. Ana Ejemplo</span></td><td><div class="hhr-novelty-preview"></div></td></tr>');
  const path = '/dashboard/encounter-list-nurse';
  const cell = document.querySelector('td');
  const preview = document.querySelector('.hhr-novelty-preview');

  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh(path);

  const rowScanSpy = vi.spyOn(cell, 'querySelector');
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  try {
    preview.insertAdjacentHTML('beforeend', '<span>Actualizado</span>');
    view.refresh(path, observer.takeRecords());
    expect(rowScanSpy).not.toHaveBeenCalled();

    // Una mutación real de la fila fuera de .hhr-novelty-preview sí sigue refrescando la tabla.
    cell.firstChild.textContent = 'Sin asignar';
    view.refresh(path, observer.takeRecords());
    expect(cell.firstChild.hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
  } finally {
    observer.disconnect();
    rowScanSpy.mockRestore();
  }
});

it('omite reescanear la tabla ante atributos propios de novedad/entrega y tooltips de vista previa', () => {
  list('<tr id="row-1"><td><a href="/dashboard/encounter-list-nurse/50" data-hhr-patient-novelty="" data-hhr-novelty-kind="evolution">Novedad</a>' +
    '<div class="hhr-novelty-preview"></div></td>' +
    '<td data-hhr-worklist-doctor=""><span role="combobox">Dra. Ana Ejemplo</span></td></tr>');
  document.querySelector('#heading').textContent = 'Pacientes hospitalizados (1)';
  document.body.insertAdjacentHTML('afterbegin', '<header class="MuiAppBar-root" style="position:sticky;top:0px"></header>');
  const banner = document.querySelector('header.MuiAppBar-root');
  Object.defineProperty(banner, 'offsetHeight', { configurable: true, value: 52 });
  const path = '/dashboard/encounter-list-nurse';
  const doctorCell = document.querySelector('td[data-hhr-worklist-doctor]');
  const novelty = document.querySelector('[data-hhr-patient-novelty]');
  const preview = document.querySelector('.hhr-novelty-preview');
  const row = document.getElementById('row-1');
  const styleSpy = vi.spyOn(window, 'getComputedStyle');

  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh(path);
  expect(document.querySelector('table').style.getPropertyValue('--hhr-worklist-sticky-top')).toBe('52px');

  const rowScanSpy = vi.spyOn(doctorCell, 'querySelector');
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  try {
    // Atributos propios de novedad/retorno/popover y el tooltip de vista previa no deben gatillar reescaneo ni lecturas de estilo.
    styleSpy.mockClear();
    novelty.setAttribute('data-hhr-novelty-kind', 'indication');
    novelty.setAttribute('data-hhr-novelty-help', 'Fármacos\nÚltimo cambio médico');
    novelty.setAttribute('aria-expanded', 'true');
    novelty.setAttribute('aria-label', 'Ver novedad médica de Fármacos');
    row.setAttribute('data-hhr-returned-row', '');
    preview.textContent = 'Vista previa de novedad';
    view.refresh(path, observer.takeRecords());
    expect(rowScanSpy).not.toHaveBeenCalled();
    expect(styleSpy).not.toHaveBeenCalled();

    // Un cambio real en la celda de médico sí refresca la fila normalmente.
    doctorCell.firstChild.textContent = 'Sin asignar';
    view.refresh(path, observer.takeRecords());
    expect(doctorCell.firstChild.hasAttribute('data-hhr-doctor-unassigned')).toBe(true);
  } finally {
    observer.disconnect();
    rowScanSpy.mockRestore();
    styleSpy.mockRestore();
  }
});

it('mantiene superficie, contenedor y encabezado oculto durante loadingTable y marca Fecha ingreso como duración', () => {
  document.body.innerHTML = `<main><div class="MuiBox-root" id="box">
    <div role="tablist"><button role="tab" aria-selected="true">Pacientes sin médico</button></div>
    <div class="MuiPaper-root" id="filters"><div class="MuiFormControl-root"><input id="search-encounter-list"></div></div>
    <div role="tabpanel"><section class="MuiPaper-root" id="surface">
      <div id="heading-wrap"><h6>Resultados de búsqueda no asignados (0)</h6></div>
      <div class="hhr-worklist-loading" data-hhr-worklist-loading=""><div class="inner-wrap">
        <div class="MuiTableContainer-root" id="loading-container"><table>
          <thead><tr><th>Ubicación</th><th>Paciente</th><th>Fecha ingreso</th></tr></thead>
          <tbody><tr><td data-hhr-col="location"></td><td data-hhr-col="patient"></td><td data-hhr-col="stay"></td></tr></tbody>
        </table></div>
      </div></div>
    </section></div></div></main>`;
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list');
  expect(document.getElementById('box').getAttribute('data-hhr-worklist-layout')).toBe('medical');
  expect(document.getElementById('surface').hasAttribute('data-hhr-worklist-surface')).toBe(true);
  expect(document.getElementById('heading-wrap').getAttribute('data-hhr-worklist-before')).toBe('results');
  expect(document.getElementById('loading-container').hasAttribute('data-hhr-worklist-container')).toBe(true);
  expect(document.querySelector('table').hasAttribute('data-hhr-compact-worklist')).toBe(false);

  // Al llegar las filas reales, Fecha ingreso recibe data-hhr-worklist-duration para evitar salto de altura en thead.
  document.querySelector('[data-hhr-worklist-loading]').outerHTML =
    '<div class="inner-wrap"><div class="MuiTableContainer-root"><table>' +
    '<thead><tr><th>Ubicación</th><th>Paciente</th><th id="stay-th">Fecha ingreso</th></tr></thead>' +
    '<tbody><tr><td>H1C1</td><td><div data-hhr-patient-name-row=""><span></span><span>Paciente</span></div></td><td>28-12-2026</td></tr></tbody>' +
    '</table></div></div>';
  document.querySelector('#heading-wrap h6').textContent = 'Resultados de búsqueda no asignados (1)';
  view.refresh('/dashboard/encounter-list');
  expect(document.querySelector('table').getAttribute('data-hhr-compact-worklist')).toBe('results');
  expect(document.getElementById('stay-th').hasAttribute('data-hhr-worklist-duration')).toBe(true);
});

it('omite data-hhr-worklist-surface dentro de .hhr-hospitalized-panel para evitar doble borde (DEC-199)', () => {
  document.body.innerHTML = `<main><div class="MuiBox-root" id="box">
    <div role="tablist"><button role="tab" aria-selected="true">Pacientes hospitalizados (1)</button></div>
    <div class="MuiPaper-root" id="filters"><div class="MuiFormControl-root"><input id="search-encounter-list"></div></div>
    <div role="tabpanel"><div class="hhr-hospitalized-panel"><section class="MuiPaper-root" id="nested-surface">
      <div id="heading-wrap"><h6>Resultados (1)</h6></div>
      <div class="inner-wrap"><div class="MuiTableContainer-root"><table>
        <thead><tr><th>Ubicación</th><th>Paciente</th></tr></thead>
        <tbody><tr><td>H1C1</td><td><div data-hhr-patient-name-row=""><span></span><span>Paciente</span></div></td></tr></tbody>
      </table></div></div>
    </section></div></div></div></main>`;
  view = globalThis.HhrNativeWorklistPresentation.create();
  view.refresh('/dashboard/encounter-list-nurse');
  expect(document.getElementById('nested-surface').hasAttribute('data-hhr-worklist-surface')).toBe(false);
});
