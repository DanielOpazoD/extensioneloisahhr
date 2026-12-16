import {afterEach, expect, it, vi} from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-professional-name.js';
import '../../../extension/ficha/hhr-ficha-reading-labels.js';
import '../../../extension/ficha/hhr-ficha-order-details.js';
import '../../../extension/ficha/hhr-ficha-reading-surfaces.js';

const detail = (label, open = false) => '<div class="MuiBox-root"><p class="MuiTypography-root">' +
  label + (open ? ' final ficticio.' : '…') + '</p><button type="button" class="MuiButton-root">' +
  (open ? 'Ver menos' : 'Ver más') + '</button></div>';
const chip = label => '<span role="button" tabindex="0" class="MuiChip-root"><span class="MuiChip-label">' + label + '</span></span>';
function summary() {
  document.body.innerHTML = '<main><section id="medicationEntrySection"><h3>Fármacos</h3>' +
    '<table><thead><tr><th>Medicamento</th><th>Posología</th><th>Indicaciones específicas</th><th>Acciones</th></tr></thead>' +
    '<tbody><tr><td>Preparación ficticia ' + chip('SOS') + chip('Antimic.') + chip('Vigente') + '</td><td>' +
    detail('Instrucción A') + '</td><td>' + detail('Instrucción B') + '</td><td>' + detail('Acción') + '</td></tr></tbody></table></section>' +
    '<section class="MuiCard-root"><h3>Indicaciones libres</h3><table><thead><tr><th>Indicación</th></tr></thead>' +
    '<tbody><tr><td>' + detail('Instrucción C') + '</td></tr></tbody></table></section></main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  const main = document.querySelector('main');
  return {main, refresh:(compact = true) => reader.refresh(main, compact), clear:reader.clear};
}
function nativeDetails(main) {
  const clicks = [];
  main.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const group = button.parentElement;
    const native = group.querySelector('p');
    const label = native.textContent.replace(/(?:…| final ficticio\.)$/, '');
    const open = button.textContent === 'Ver más';
    clicks.push([label, open]);
    // React can replace the actual button + text in the same table cell.
    group.outerHTML = detail(label, open);
  });
  return clicks;
}
afterEach(() => document.body.replaceChildren());

it('materializa los tres textos en su propia fila y recupera sus controles al cambiar de tema', () => {
  const {main,refresh,clear} = summary(), clicks = nativeDetails(main);
  refresh(); refresh();
  expect(clicks).toEqual([['Instrucción A',true],['Instrucción B',true],['Instrucción C',true]]);
  const buttons = [...main.querySelectorAll('[data-hhr-reading="order-disclosure"]')];
  expect(buttons.map(button => button.previousElementSibling.textContent)).toEqual(
    ['Instrucción A final ficticio.','Instrucción B final ficticio.','Instrucción C final ficticio.']);
  expect([...main.querySelectorAll('[data-hhr-reading^="order-marker-"]')].map(node => [node.textContent,node.tabIndex,node.getAttribute('role')]))
    .toEqual([['SOS',0,'button'],['Antimic.',0,'button']]);
  refresh(false);
  expect(main.querySelector('[data-hhr-reading^="order-"]')).toBeNull();
  expect([...main.querySelectorAll('tbody button')].map(button => button.textContent)).toEqual(Array(4).fill('Ver más'));
  refresh(); clear();
  expect(main.querySelector('[data-hhr-reading]')).toBeNull();
  expect(clicks).toHaveLength(12);
});

it('mantiene accesibles los controles si falla la expansión o si muestra texto de otro origen', () => {
  const {main,refresh} = summary();
  const [slow,wrong,action] = main.querySelectorAll('button');
  const fail = vi.fn(), unrelated = vi.fn();
  slow.addEventListener('click', fail); action.addEventListener('click', unrelated);
  wrong.onclick = () => { wrong.textContent = 'Ver menos'; wrong.previousElementSibling.textContent = 'Otro texto ficticio.'; };
  refresh(); refresh();
  expect(fail).toHaveBeenCalledTimes(1);
  expect(unrelated).not.toHaveBeenCalled();
  expect(main.querySelector('[data-hhr-reading="order-disclosure"]')).toBeNull();
  slow.textContent = 'Ver menos';
  slow.previousElementSibling.textContent = 'Instrucción A final ficticio.';
  refresh();
  expect(slow.dataset.hhrReading).toBe('order-disclosure');
  slow.previousElementSibling.hidden = true;
  refresh();
  expect(slow.hasAttribute('data-hhr-reading')).toBe(false);
});

it('reconoce las filas que React reemplaza y respeta lo que ya estaba abierto', () => {
  const {main,refresh,clear} = summary();
  const first = main.querySelector('tbody tr');
  const existing = first.cells[1];
  existing.innerHTML = detail('Registro manual',true);
  const clicks = nativeDetails(main);
  refresh();
  first.insertAdjacentHTML('afterend','<tr><td>Preparación nueva</td><td>' + detail('Registro nuevo') + '</td><td>Breve</td><td></td></tr>');
  first.remove();
  refresh();
  const replacement = main.querySelector('tbody tr');
  expect(replacement.querySelector('[data-hhr-reading="order-disclosure"]').previousSibling.textContent).toBe('Registro nuevo final ficticio.');
  clear();
  expect(clicks.filter(([label]) => label === 'Registro manual')).toHaveLength(0);
  expect(clicks.filter(([label]) => label === 'Registro nuevo')).toEqual([['Registro nuevo',true],['Registro nuevo',false]]);
});

it('conserva acciones de formularios, diálogos y celdas con más de un control', () => {
  const {main,refresh} = summary(), clicks = vi.fn();
  const buttons = main.querySelectorAll('button');
  buttons[0].outerHTML = '<form><button type="submit">Ver más</button></form>';
  buttons[1].setAttribute('aria-haspopup','dialog');
  buttons[3].insertAdjacentHTML('afterend','<a href="#comentario">Comentario</a>');
  main.addEventListener('click',clicks);
  refresh();
  expect(clicks).not.toHaveBeenCalled();
  expect(main.querySelector('[data-hhr-reading="order-disclosure"]')).toBeNull();
});

it('conserva el control si un contenedor nativo todavía recorta el texto que terminó de cargar', () => {
  const {main,refresh,clear} = summary();
  const cell = main.querySelector('tbody tr').cells[1];
  const long = 'Instrucción A final ficticio.';
  cell.style.overflowY = 'hidden';
  Object.defineProperties(cell, {clientHeight:{value:20},scrollHeight:{value:60,configurable:true}});
  const button = cell.querySelector('button');
  button.addEventListener('click', () => {
    const open = button.textContent === 'Ver más';
    button.textContent = open ? 'Ver menos' : 'Ver más';
    button.previousElementSibling.textContent = open ? long : 'Instrucción A…';
  });
  refresh();
  expect(button.previousElementSibling.textContent).toBe(long);
  expect(button.hasAttribute('data-hhr-reading')).toBe(false);
  Object.defineProperty(cell,'scrollHeight',{value:20});
  refresh();
  expect(button.dataset.hhrReading).toBe('order-disclosure');
  clear();
  expect(button.textContent).toBe('Ver más');
});

it('restaura una apertura confirmada entre dos refrescos y conserva las aperturas del usuario', async () => {
  const {main,refresh} = summary();
  const [automatic, alreadyOpen,, manual] = main.querySelectorAll('tbody button');
  alreadyOpen.parentElement.outerHTML = detail('Abierta antes de la ronda',true);
  let manualEnabled = false;
  const toggle = button => {
    const open = button.textContent === 'Ver más';
    const text = button.previousElementSibling;
    const prefix = text.textContent.replace(/(?:…| final ficticio\.)$/, '');
    queueMicrotask(() => {
      text.textContent = prefix + (open ? ' final ficticio.' : '…');
      button.textContent = open ? 'Ver menos' : 'Ver más';
    });
  };
  automatic.onclick = () => toggle(automatic);
  manual.onclick = () => { if (manualEnabled) toggle(manual); };
  refresh();
  await Promise.resolve();
  expect(automatic.textContent).toBe('Ver menos');
  manualEnabled = true;
  manual.click();
  await Promise.resolve();
  refresh(false);
  await Promise.resolve();
  expect([...main.querySelectorAll('tbody button')].map(button => button.textContent))
    .toEqual(['Ver más','Ver menos','Ver más','Ver menos']);
});

it('marca la indicación, la posología y el solicitante de una tabla de fármacos solo en la vista compacta', () => {
  document.body.innerHTML = '<main><section id="medicationEntrySection"><h3>Fármacos</h3><table><thead><tr>' +
    ['Tiempo','Indication','Posología','Indicaciones específicas','Solicitante','Acciones'].map(heading => '<th><p>' + heading + '</p></th>').join('') + '</tr></thead>' +
    '<tbody><tr><td>3</td><td>Preparación ficticia</td><td>1 cada 8 horas</td><td></td><td><span>Tomás Ejemplo</span></td><td><button type="button"></button></td></tr></tbody></table></section></main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create(), main = document.querySelector('main');
  const marks = () => [...main.querySelectorAll('th,td')].map(cell => cell.getAttribute('data-hhr-reading'));
  reader.refresh(main, true);
  // «Indication», as Eloísa heads the column, is marked to read «Indicación».
  expect(marks()).toEqual(['narrow', 'order-indication', 'order-posology', null, null, 'narrow', 'narrow', null, null, null, 'order-requester', 'narrow']);
  reader.refresh(main, false);
  expect(marks()).toEqual(['narrow', null, null, null, null, 'narrow', 'narrow', null, null, null, null, 'narrow']);
  reader.clear();
  expect(main.querySelector('[data-hhr-reading]')).toBeNull();
});

it('marca los días de tratamiento y distingue un solo día', () => {
  const marker = days => '<div class="MuiBox-root"><svg data-testid="ChangeHistoryRoundedIcon"></svg><div class="MuiBox-root"><span>' + days + '</span></div></div>';
  document.body.innerHTML = '<main><section id="medicationEntrySection"><h3>Fármacos</h3><table><thead><tr><th>Tiempo</th><th>Indication</th></tr></thead><tbody>' +
    ['12', '1', '1000', 'hoy'].map(days => '<tr><td>' + marker(days) + '</td><td>Preparación ficticia</td></tr>').join('') +
    '<tr><td><div class="MuiBox-root"><span>4</span></div></td><td>Sin símbolo</td></tr>' +
    '<tr><td><div class="MuiBox-root"><svg></svg><button type="button">7</button></div></td><td>Con un control</td></tr></tbody></table></section></main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create(), main = document.querySelector('main');
  reader.refresh(main, true);
  expect([...main.querySelectorAll('tbody td:first-child > div')].map(marker => marker.getAttribute('data-hhr-reading')))
    .toEqual(['time-symbol', 'time-symbol-one', null, null, null, null]);
  // The cell that holds the days is marked too: the sheet sizes it without a :has() of every first cell.
  expect([...main.querySelectorAll('tbody td:first-child')].map(cell => cell.hasAttribute('data-hhr-time-cell')))
    .toEqual([true, true, false, false, false, false]);
  reader.clear();
  expect(main.querySelector('[data-hhr-time-cell]')).toBeNull();
  expect(main.querySelector('[data-hhr-reading]')).toBeNull();
});

it('materializa el texto de una indicación libre bajo el encabezado «Indication» de Eloísa', () => {
  const {main, refresh, clear} = summary();
  main.querySelector('section.MuiCard-root th').textContent = 'Indication';
  const clicks = nativeDetails(main);
  refresh();
  expect(clicks).toContainEqual(['Instrucción C', true]);
  expect(main.querySelector('section.MuiCard-root td').textContent).toContain('Instrucción C final ficticio.');
  refresh(false);
  expect(main.querySelector('section.MuiCard-root td').textContent).toContain('Instrucción C…');
  clear();
});

it('resalta los días de tratamiento solo en antimicrobianos con 7 o más días y limpia al salir (DEC-064)', () => {
  const marker = days => '<div class="MuiBox-root"><svg data-testid="ChangeHistoryRoundedIcon"></svg><div class="MuiBox-root"><span>' + days + '</span></div></div>';
  const chip = text => '<div class="MuiChip-root"><span class="MuiChip-label">' + text + '</span></div>';
  document.body.innerHTML = '<main><section id="medicationEntrySection"><h3>Fármacos</h3><table><thead><tr><th>Tiempo</th><th>Indication</th></tr></thead><tbody>' +
    '<tr><td>' + marker('10') + '</td><td><div class="MuiStack-root"><span>Ceftriaxona</span><div class="MuiStack-root">' + chip('Antimic.') + '</div></div></td></tr>' +
    '<tr><td>' + marker('7') + '</td><td><div class="MuiStack-root"><span>Vancomicina</span><div class="MuiStack-root">' + chip('Antimicrobiano') + '</div></div></td></tr>' +
    '<tr><td>' + marker('6') + '</td><td><div class="MuiStack-root"><span>Ampicilina</span><div class="MuiStack-root">' + chip('Antimic.') + '</div></div></td></tr>' +
    '<tr><td>' + marker('12') + '</td><td><div class="MuiStack-root"><span>Paracetamol</span><div class="MuiStack-root">' + chip('SOS') + '</div></div></td></tr>' +
    '</tbody></table></section></main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  const main = document.querySelector('main');
  reader.refresh(main, true);
  expect([...main.querySelectorAll('tbody td:first-child > div')].map(el => el.getAttribute('data-hhr-atb-days')))
    .toEqual(['prolonged', 'prolonged', null, null]);
  reader.clear();
  expect(main.querySelector('[data-hhr-atb-days]')).toBeNull();
});

it('compacta la etiqueta Externo en Fármacos tanto en MuiChip como en MuiBox y limpia al salir (DEC-073)', () => {
  document.body.innerHTML = '<main><section id="medicationEntrySection"><h3>Fármacos</h3><table><thead><tr><th>Tiempo</th><th>Indication</th></tr></thead><tbody>' +
    '<tr><td>1</td><td><div class="MuiStack-root"><span class="MuiTypography-root">Fármaco A</span><div class="MuiStack-root"><div class="MuiChip-root"><span class="MuiChip-label">Externo</span></div></div></div></td></tr>' +
    '<tr><td>1</td><td><div class="MuiStack-root"><span class="MuiTypography-root">Fármaco B</span><div class="MuiBox-root"><span class="MuiTypography-root">Externo</span></div></div></td></tr>' +
    '</tbody></table></section></main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  const main = document.querySelector('main');
  reader.refresh(main, true);
  const externals = [...main.querySelectorAll('[data-hhr-reading="order-marker-external"]')];
  expect(externals.map(el => el.textContent.trim())).toEqual(['Externo', 'Externo']);
  expect(main.querySelectorAll('[data-hhr-reading="order-marker-stack"],[data-hhr-reading="order-marker-inline"]')).toHaveLength(2);
  reader.clear();
  expect(main.querySelector('[data-hhr-reading="order-marker-external"]')).toBeNull();
});

it('marca días de instalación, permanencia prolongada y caducidad en Dispositivos invasivos y resalta Alergias pobladas (DEC-078)', () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-03T15:00:00Z'), toFake: ['Date'] });
  try {
    expect(globalThis.HhrFichaReadingSurfaces.deviceDayDelta('01-12-2026 08:30')).toBe(2);
    expect(globalThis.HhrFichaReadingSurfaces.deviceDayDelta('25-11-2026 14:15')).toBe(8);
    expect(globalThis.HhrFichaReadingSurfaces.deviceDayDelta('03-12-2026')).toBe(0);

    document.body.innerHTML = '<main>' +
      '<section id="invasiveDeviceEntrySection"><div class="MuiCard-root"><table><thead><tr>' +
      '<th>Dispositivo</th><th>Fecha instalación</th><th>Fecha de caducidad</th><th>Observación</th></tr></thead><tbody>' +
      '<tr><td><span>Vía periférica</span></td><td><span>01-12-2026 08:30</span></td><td><span>05-12-2026</span></td><td><div class="MuiBox-root"><p>Sin signos</p></div></td></tr>' +
      '<tr><td><span>Sonda urinaria</span></td><td><span>25-11-2026 14:15</span></td><td><span>03-12-2026</span></td><td><div class="MuiBox-root"><p>Reevaluar</p></div></td></tr>' +
      '<tr><td><span>Catéter central</span></td><td><span>22-11-2026 10:00</span></td><td><span>02-12-2026</span></td><td><div class="MuiBox-root"><p>Control diario</p></div></td></tr>' +
      '</tbody></table></div></section>' +
      '<section id="allergyEntrySection"><div class="MuiCard-root"><table><thead><tr><th>Alérgeno</th><th>Gravedad</th><th>Estado</th></tr></thead><tbody>' +
      '<tr><td><span>Alérgeno prueba</span></td><td><span>Grave</span></td><td><span>Activa</span></td></tr>' +
      '</tbody></table></div></section></main>';
    const reader = globalThis.HhrFichaReadingSurfaces.create();
    const main = document.querySelector('main');
    reader.refresh(main, true);

    const days = [...main.querySelectorAll('#invasiveDeviceEntrySection [data-hhr-device-days]')]
      .map(el => [el.getAttribute('data-hhr-device-days'), el.getAttribute('data-hhr-device-age')]);
    expect(days).toEqual([['2 d', 'active'], ['8 d', 'prolonged'], ['11 d', 'prolonged']]);
    const expiries = [...main.querySelectorAll('#invasiveDeviceEntrySection [data-hhr-device-expiry]')]
      .map(el => el.getAttribute('data-hhr-device-expiry'));
    expect(expiries).toEqual([]);
    const devices = main.querySelector('#invasiveDeviceEntrySection tbody').rows;
    expect([...devices].map(row => row.cells[2].hasAttribute('data-hhr-expiry-dash'))).toEqual([false, true, true]);
    devices[1].cells[0].textContent = 'VVP';
    devices[2].cells[0].textContent = 'Vía Venosa Periférica';
    reader.refresh(main, true);
    expect(main.querySelector('[data-hhr-expiry-dash]')).toBeNull();
    expect([...main.querySelectorAll('[data-hhr-device-expiry]')].map(el => el.dataset.hhrDeviceExpiry)).toEqual(['due','overdue']);
    main.querySelector('#invasiveDeviceEntrySection thead tr').cells[2].textContent = 'Fecha de retiro';
    reader.refresh(main, true);
    expect(main.querySelector('[data-hhr-device-expiry],[data-hhr-expiry-dash]')).toBeNull();
    expect(main.querySelectorAll('[data-hhr-device-days]')).toHaveLength(3);
    expect(main.querySelectorAll('#invasiveDeviceEntrySection [data-hhr-device-box]')).toHaveLength(3);
    expect(main.querySelector('#allergyEntrySection > .MuiCard-root').hasAttribute('data-hhr-allergy-card')).toBe(true);
    expect([...main.querySelectorAll('#allergyEntrySection [data-hhr-allergy-flag="active"]')].map(el => el.textContent)).toEqual(['Grave', 'Activa']);

    reader.clear();
    expect(main.querySelector('[data-hhr-device-days],[data-hhr-device-expiry],[data-hhr-device-box],[data-hhr-allergy-card],[data-hhr-allergy-flag]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('cachea la fecha actual de Pacific/Easter en deviceDayDelta dentro del mismo minuto (DEC-089)', () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-03T15:00:00Z'), toFake: ['Date'] });
  const fmtSpy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
  try {
    fmtSpy.mockClear();
    const results = ['03-12-2026', '02-12-2026', '01-12-2026', '30-11-2026', '25-11-2026']
      .map(d => globalThis.HhrFichaReadingSurfaces.deviceDayDelta(d));
    expect(results).toEqual([0, 1, 2, 3, 8]);
    expect(fmtSpy.mock.calls.length).toBeLessThanOrEqual(1);

    vi.setSystemTime(Date.parse('2026-12-04T15:00:00Z'));
    expect(globalThis.HhrFichaReadingSurfaces.deviceDayDelta('03-12-2026')).toBe(1);
  } finally {
    fmtSpy.mockRestore();
    vi.useRealTimers();
  }
});

it('only expands a pending Leer más once across both summary readers', () => {
  const {main, refresh, clear} = summary();
  const section = main.querySelector('#medicationEntrySection');
  section.className = 'MuiCardContent-root';
  const button = section.querySelector('button');
  button.textContent = 'Leer más';
  const clicks = vi.fn();
  button.addEventListener('click', clicks);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    refresh();
    labels.refresh(main);
    refresh();
    labels.refresh(main);
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(false);
    button.click();
    expect(clicks).toHaveBeenCalledTimes(2);
  } finally { labels.clear(); clear(); }
});

it('follows installation across column changes and discards ambiguous or interactive device marks (DEC-078)', () => {
  vi.useFakeTimers({ now:Date.parse('2026-12-03T15:00:00Z'), toFake:['Date'] });
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  try {
    document.body.innerHTML = `<main><section id="invasiveDeviceEntrySection"><table>
      <thead><tr><th>Fecha vencimiento</th><th>Tipo de dispositivo invasivo</th><th>Fecha de   instalación</th></tr></thead>
      <tbody><tr><td>02-12-2026</td><td>V.V.P.</td><td><div><span>01/12/2026 14:15</span></div></td></tr>
      <tr><td><button>Acciones</button></td><td>Sonda</td><td><a>02-12-2026</a></td></tr>
      <tr><td>01-12-2026</td><td>Sonda</td><td>30-11-2026</td></tr></tbody>
    </table></section></main>`;
    const main = document.querySelector('main');
    const table = main.querySelector('table'), [head,first,interactive,third] = table.rows;
    const refresh = () => reader.refresh(main,true);
    const marked = '[data-hhr-device-days],[data-hhr-device-expiry],[data-hhr-expiry-dash]';
    const date = first.querySelector('span');
    refresh();
    expect(date.dataset.hhrDeviceDays).toBe('2 d');
    expect(first.cells[0].dataset.hhrDeviceExpiry).toBe('overdue');
    expect(interactive.querySelector(marked)).toBeNull();
    expect(third.cells[0].dataset.hhrExpiryDash).toBe('');
    expect(third.cells[2].dataset.hhrDeviceDays).toBe('3 d');
    const observer = new MutationObserver(() => {});
    observer.observe(table,{attributes:true,childList:true,subtree:true});
    refresh();
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
    for (const row of table.rows) row.prepend(row.lastElementChild);
    first.cells[2].textContent = 'Sonda';
    date.textContent = '03-12-2026';
    refresh();
    expect(date.dataset.hhrDeviceDays).toBe('hoy');
    expect(first.querySelector('[data-hhr-device-expiry]')).toBeNull();
    expect(first.cells[1].dataset.hhrExpiryDash).toBe('');
    head.cells[1].textContent = 'Fecha instalación';
    refresh();
    expect(main.querySelector(marked)).toBeNull();
    head.cells[1].textContent = 'Fecha de caducidad';
    first.cells[0].colSpan = 2;
    refresh();
    expect(first.querySelector(marked)).toBeNull();
    first.cells[0].colSpan = 1;
    head.cells[0].colSpan = 2;
    refresh();
    expect(main.querySelector(marked)).toBeNull();
    head.cells[0].colSpan = 1;
    first.cells[0].rowSpan = 2;
    refresh();
    expect(main.querySelector(marked)).toBeNull();
    first.cells[0].rowSpan = 1;
    refresh();
    expect(date.dataset.hhrDeviceDays).toBe('hoy');
    const other = main.firstElementChild.cloneNode(true);
    for (const node of other.querySelectorAll('*')) {
      for (const name of node.getAttributeNames()) if (name.startsWith('data-hhr-')) node.removeAttribute(name);
    }
    main.append(other);
    refresh();
    expect(table.querySelector(marked)).toBeNull();
    main.firstElementChild.remove();
    refresh();
    expect(other.querySelector('[data-hhr-device-days]').textContent).toBe('03-12-2026');
    reader.clear();
    expect(main.querySelector(marked)).toBeNull();
  } finally { reader.clear(); vi.useRealTimers(); }
});

it('counts local days across midnight and rejects malformed installation timestamps', () => {
  const {deviceDayDelta} = globalThis.HhrFichaReadingSurfaces;
  const midnight = Date.parse('2026-12-03T05:00:00Z');
  expect(deviceDayDelta('02-12-2026 23:59',midnight-1)).toBe(0);
  expect(deviceDayDelta('02-12-2026 23:59',midnight)).toBe(1);
  for (const stamp of ['31-11-2026','02-12-2026 24:00','02-12-2026 11:75','02-12-2026 11:00:60']) {
    expect(deviceDayDelta(stamp,midnight)).toBeNull();
  }
});
