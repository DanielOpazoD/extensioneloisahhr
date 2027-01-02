// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-professional-name.js';
import '../../../extension/ficha/hhr-ficha-reading-labels.js';

it('abrevia la fecha de origen y omite únicamente el cargo reconocido', () => {
  const { stamp } = globalThis.HhrFichaReadingLabels;
  expect(stamp('Última actualización: 15-04-2026, 09:12:35, Enfermera(o) Autora Ejemplo')).toBe('15-04-2026 · 09:12 · Autora Ejemplo');
  expect(stamp('Última actualización: 15-04-2026, 09:12 - Profesional Ejemplo')).toBe('15-04-2026 · 09:12 · Profesional Ejemplo');
  expect(stamp('Última actualización: 15-04-2026, 11:19:48, Kinesiólogo(a) Autor Ejemplo')).toBe('15-04-2026 · 11:19 · Autor Ejemplo');
  expect(stamp('Última actualización: 15-04-2026 7:30:54, Paramédico Autor Ejemplo')).toBe('15-04-2026 · 07:30 · Autor Ejemplo');
  expect(stamp('Cambio de evolución, 09:12:35')).toBeNull();
});

// DEC-007 (docs/decisiones.md)
it('dice el día en una palabra si es hoy o ayer en Isla de Pascua, y la antigüedad siempre igual', () => {
  const { stamp, age, dayWord } = globalThis.HhrFichaReadingLabels;
  // 29-11-2026 10:00 in Pacific/Easter (UTC-5 in summer).
  const now = Date.parse('2026-11-29T15:00:00Z');
  expect(stamp('Última actualización: 29-11-2026, 09:12, Médico Autor Ejemplo', now)).toBe('hoy · 09:12 · Autor Ejemplo');
  expect(stamp('Última actualización: 28-11-2026, 21:40, Médico Autor Ejemplo', now)).toBe('ayer · 21:40 · Autor Ejemplo');
  expect(stamp('Última actualización: 27-11-2026, 21:40, Médico Autor Ejemplo', now)).toBe('27-11-2026 · 21:40 · Autor Ejemplo');
  // Late at night on the island it is already the next day in UTC: the day is the island's.
  expect(dayWord('29-11-2026', Date.parse('2026-11-30T04:30:00Z'))).toBe('hoy');
  expect(['2 horas', '1 hora', '35 minutos', '3 días', '1 día', '4h', 'hace 50 min', '2 hrs'].map(age))
    .toEqual(['hace 2 h', 'hace 1 h', 'hace 35 min', 'hace 3 d', 'hace 1 d', 'hace 4 h', 'hace 50 min', 'hace 2 h']);
  expect(['Sin registro', '12-04-2026', '2 semanas'].map(age)).toEqual([null, null, null]);
});

// DEC-008 y DEC-044 (docs/decisiones.md)
it('marca los estados de un procedimiento distinguiendo el completado y el que requiere atención', () => {
  const select = word => '<div class="MuiFormControl-root"><div class="MuiInputBase-root"><div role="combobox"><span class="MuiTypography-caption">' + word +
    '</span></div><svg class="MuiSelect-icon"></svg></div></div>';
  const main = document.createElement('main');
  main.innerHTML = '<section id="procedureEntrySection"><table><thead><tr><th>Indicación</th><th><p>Estado</p></th><th>Fecha</th></tr></thead><tbody>' +
    '<tr><td>Uno</td><td>' + select('Solicitada') + '</td><td>12-04-2026</td></tr>' +
    '<tr><td>Dos</td><td><span class="MuiTypography-caption">Realizada</span></td><td>12-04-2026</td></tr>' +
    '<tr><td>Tres</td><td><span>Suspendida</span></td><td>12-04-2026</td></tr>' +
    '<tr><td>Cuatro</td><td><span>12-04-2026 08:00</span></td><td></td></tr></tbody></table></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    expect([...main.querySelectorAll('[data-hhr-state]')].map(el => [el.getAttribute('role') || el.tagName.toLowerCase(), el.textContent, el.getAttribute('data-hhr-state')]))
      .toEqual([['combobox', 'Solicitada', 'quiet'], ['span', 'Realizada', 'complete'], ['span', 'Suspendida', 'attention']]);
    expect(main.querySelectorAll('[data-hhr-state-box]')).toHaveLength(1);
    labels.clear();
    expect(main.querySelector('[data-hhr-state],[data-hhr-state-box]')).toBeNull();
  } finally {
    labels.clear();
    main.remove();
  }
});

it('una observación de entrega de turno se lee como una alerta: la misma fila, hace cuánto y quién la escribió (DEC-018)', () => {
  const row = (author, said) => '<div class="MuiStack-root"><div class="MuiStack-root"><p class="MuiTypography-body2">' + author + '</p>' +
    '<div><span class="MuiTypography-body2">Texto</span></div></div><div class="MuiStack-root"><span class="MuiTypography-caption">' + said + '</span>' +
    '<div class="MuiStack-root"><button class="MuiIconButton-root MuiIconButton-sizeSmall" aria-label="Archivar"></button></div></div></div>';
  const main = document.createElement('main');
  main.innerHTML = '<section id="shiftChangeEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><div class="MuiBox-root">' +
    row('Enfermera(o) Ana  Rojas', '10 días') + row('Técnico Paramédico Luis Ejemplo', '3 horas') +
    // A row of another shape (no archive action) keeps its flow and its words.
    '<div class="MuiStack-root"><div class="MuiStack-root"><p class="MuiTypography-body2">Otro Autor Ejemplo</p></div>' +
    '<div class="MuiStack-root"><span class="MuiTypography-caption">2 horas</span></div></div></div></div></div></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    const rows = [...main.querySelectorAll('.MuiBox-root > .MuiStack-root')];
    expect(rows.map(el => el.hasAttribute('data-hhr-entry-row'))).toEqual([true, true, false]);
    expect(rows.map(el => el.querySelector('.MuiTypography-caption').getAttribute('data-hhr-age'))).toEqual(['hace 10 d', 'hace 3 h', null]);
    expect(main.querySelector('p.MuiTypography-body2').getAttribute('data-hhr-author')).toBe('Ana Rojas');
    // A card with entries carries its flag beside its title.
    expect(main.querySelector('#shiftChangeEntrySection > .MuiCard-root').hasAttribute('data-hhr-entries')).toBe(true);
    labels.clear();
    expect(main.querySelector('[data-hhr-entry-row],[data-hhr-age],[data-hhr-author],[data-hhr-entries]')).toBeNull();
  } finally {
    labels.clear();
    main.remove();
  }
});

it('mantiene las observaciones compactas al cambiar el botón de archivo, sin sustituirlo ni tocar el editor (DEC-018)', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="shiftChangeEntrySection"><div id="shiftChangeObservation" class="MuiCard-root">' +
    '<div class="MuiCardContent-root"><div class="MuiBox-root"><div><div class="MuiStack-root" id="entry">' +
    '<div class="MuiStack-root"><p class="MuiTypography-body2">Médico Ana  Ejemplo</p><span class="MuiTypography-body2">Texto</span></div>' +
    '<div class="MuiStack-root"><span class="MuiTypography-caption">0 minuto</span><div class="MuiStack-root">' +
    '<span><button class="MuiIconButton-root MuiIconButton-sizeMedium" aria-label="Archivar"></button></span></div></div></div></div></div>' +
    '<form><textarea>Texto pendiente</textarea></form></div></div></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  const row = main.querySelector('#entry'), button = row.querySelector('button'), time = row.querySelector('.MuiTypography-caption');
  try {
    button.focus();
    labels.refresh(main);
    expect(row.hasAttribute('data-hhr-entry-row')).toBe(true);
    expect(row.querySelector('p').getAttribute('data-hhr-author')).toBe('Ana Ejemplo');
    expect(time.getAttribute('data-hhr-age')).toBe('hace 0 min');
    expect(document.activeElement).toBe(button);
    time.textContent = '1 minuto';
    button.parentElement.parentElement.replaceWith(button);
    labels.refresh(main);
    expect(time.getAttribute('data-hhr-age')).toBe('hace 1 min');
    expect(row.querySelector('button')).toBe(button);
    button.after(button.cloneNode());
    labels.refresh(main);
    expect(main.querySelector('[data-hhr-entry-row],[data-hhr-age],[data-hhr-author]')).toBeNull();
    expect(main.querySelector('textarea').value).toBe('Texto pendiente');
  } finally {
    labels.clear();
    main.remove();
  }
});

it('una alerta dice hace cuánto se escribió como el resto de la ficha, y su firma de hoy lleva la fecha al pasar el mouse', () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-29T15:00:00Z'), toFake: ['Date'] });
  const main = document.createElement('main');
  main.innerHTML = '<section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><div class="MuiBox-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-body2">Autora Ejemplo</p><div><span class="MuiTypography-body2">Texto</span></div></div>' +
    '<div class="MuiStack-root"><span class="MuiTypography-caption">2 horas</span><div class="MuiStack-root">' +
    '<button class="MuiIconButton-root MuiIconButton-sizeSmall" aria-label="Archivar"></button></div></div></div></div></div></div></section>' +
    '<div class="MuiGrid-item"><p class="MuiTypography-body2">Última actualización: 29-11-2026, 09:12 - Autor Ejemplo</p></div>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    expect(main.querySelector('.MuiTypography-caption').getAttribute('data-hhr-age')).toBe('hace 2 h');
    const byline = main.querySelector('.MuiGrid-item > p');
    expect([byline.getAttribute('data-hhr-update-label'), byline.title]).toEqual(['hoy · 09:12 · Autor Ejemplo', '29-11-2026 09:12']);
    labels.clear();
    expect([main.querySelector('[data-hhr-age]'), byline.getAttribute('title')]).toEqual([null, null]);
  } finally {
    labels.clear();
    main.remove();
    vi.useRealTimers();
  }
});

it('dice una sola vez la firma de la fila diaria y la de las tarjetas de indicaciones consecutivas', () => {
  const stamp = 'Última actualización: 15-04-2026, 09:12:35, Médico Tomás Ejemplo';
  const card = (id, text, cardId = '') => '<section id="' + id + '"><div ' + cardId + ' class="MuiCard-root"><div class="MuiCardHeader-root">' +
    '<div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Sección</span>' +
    '<span class="MuiCardHeader-subheader">' + text + '</span></div></div></div></section>';
  const main = document.createElement('main');
  const dailyText = 'Última actualización: 15-04-2026, 09:12 - Tomás Ejemplo';
  main.innerHTML = '<div class="MuiGrid-item"><p class="MuiTypography-body2">' + dailyText + '</p></div>' +
    '<div class="MuiGrid-item"><p class="MuiTypography-body2">' + dailyText + '</p><div><form><input type="text"><button>Imprimir</button></form></div></div>' +
    card('observationEntrySection', stamp, 'id="evolution"') + card('medicationEntrySection', stamp) +
    card('freeIndicationEntrySection', stamp) + card('procedureOrderEntrySection', stamp.replace('09:12:35', '09:12:36'));
  document.body.append(main);
  // jsdom paints nothing: a card counts as painted unless its own styles hide it.
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function () {
    return this.closest('[style*="display: none"]') ? [] : [{width:10, height:10}];
  });
  const [decoy, daily] = main.querySelectorAll('p');
  const [note, medication, free, orders] = main.querySelectorAll('.MuiCardHeader-subheader');
  const repeat = el => el.getAttribute('data-hhr-update-repeat');
  orders.title = 'Nombre nativo';
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    expect([daily, note, medication, free, orders].map(repeat)).toEqual(['note', null, null, 'above', null]);
    // Only the row with the date field is the daily row.
    expect(repeat(decoy)).toBeNull();
    expect(free.title).toBe('15-04-2026 · 09:12 · Tomás Ejemplo');
    expect(free.textContent).toBe(stamp);
    // A different second is a different act, even when the visible label is the same.
    expect(orders.dataset.hhrUpdateLabel).toBe(free.dataset.hhrUpdateLabel);

    // A copy hidden by its own styles is not the card above: its byline must not stand in
    // for the one the reader sees.
    const other = stamp.replace('Tomás', 'Elena');
    free.textContent = other;
    orders.textContent = other;
    free.closest('section').style.display = 'none';
    labels.refresh(main);
    expect([medication, free, orders].map(repeat)).toEqual([null, null, null]);
    free.closest('section').style.display = '';
    labels.refresh(main);
    expect([medication, free, orders].map(repeat)).toEqual([null, null, 'above']);
    free.textContent = stamp;
    orders.textContent = stamp;
    // A hidden note does not make the daily byline redundant.
    note.closest('section').style.display = 'none';
    labels.refresh(main);
    expect(repeat(daily)).toBeNull();
    note.closest('section').style.display = '';
    labels.refresh(main);
    expect(repeat(daily)).toBe('note');

    // Another professional updated the summary after the note: the daily row keeps its byline.
    daily.textContent = 'Última actualización: 15-04-2026, 11:30 - Elena Ejemplo';
    medication.textContent = stamp.replace('Tomás', 'Elena');
    labels.refresh(main);
    expect([daily, medication, free, orders].map(repeat)).toEqual([null, null, null, 'above']);
    labels.clear();
    expect(main.querySelector('[data-hhr-update-repeat],[data-hhr-update-label]')).toBeNull();
    expect([free.hasAttribute('title'), orders.title]).toEqual([false, 'Nombre nativo']);
  } finally {
    labels.clear();
    main.remove();
    vi.restoreAllMocks();
  }
});

it('conserva el botón nativo y actualiza su presentación cuando cambia la acción', () => {
  const main = document.createElement('main');
  main.innerHTML = '<div class="MuiCardContent-root"><button>Leer menos</button></div>';
  const button = main.querySelector('button');
  const labels = globalThis.HhrFichaReadingLabels.create();
  labels.refresh(main);
  expect(button.dataset.hhrNoteDisclosure).toBe('less');
  button.textContent = 'Leer más';
  labels.refresh(main);
  expect(button.dataset.hhrNoteDisclosure).toBe('more');
  labels.clear();
  expect(button.hasAttribute('data-hhr-note-disclosure')).toBe(false);
  expect(main.querySelector('button')).toBe(button);
});

it('ajusta solo la presentación de Mostrar suspendidos en el resumen y conserva sus controles', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section><label><input type="checkbox" checked><span>Mostrar Suspendidos</span></label></section>' +
    '<section><label><input type="checkbox">Mostrar suspendidos</label><label><input type="checkbox">Otra opción</label></section>' +
    '<dialog><label><input type="checkbox">Mostrar suspendidos</label></dialog>';
  const labels = globalThis.HhrFichaReadingLabels.create();
  labels.refresh(main);
  const matches = main.querySelectorAll('[data-hhr-reading-toggle="suspended"]');
  expect(matches).toHaveLength(2);
  expect(matches[0].querySelector('input').checked).toBe(true);
  matches[0].click();
  expect(matches[0].querySelector('input').checked).toBe(false);
  matches[1].lastChild.textContent = 'Otra opción';
  labels.refresh(main);
  expect(matches[1].hasAttribute('data-hhr-reading-toggle')).toBe(false);
  labels.clear();
  expect(main.querySelector('[data-hhr-reading-toggle="suspended"]')).toBeNull();
});

it('mantiene los interruptores de cada alerta con el mismo foco, orden y estado', () => {
  const main = document.createElement('main');
  const flags = '<label><input type="checkbox" disabled>No reanimación</label><label><input type="checkbox" checked>Gestión de Visitas</label>';
  main.innerHTML = '<section id="alertEntrySection"><div class="MuiStack-root">' + flags + '</div><p>Alerta de prueba</p></section>' +
    '<dialog>' + flags + '</dialog><aside>' + flags + '</aside>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  const visit = main.querySelector('input:checked');
  visit.focus();
  labels.refresh(main);
  expect(main.querySelectorAll('[data-hhr-reading-toggle="alert"]')).toHaveLength(2);
  expect(document.activeElement).toBe(visit);
  expect(main.querySelector('input:disabled').checked).toBe(false);
  expect(visit.checked).toBe(true);
  expect(visit.closest('label').hasAttribute('data-hhr-reading-toggle')).toBe(true);
  // The marker identifies the native visits switch next to «No reanimación».
  expect([...main.querySelectorAll('[data-hhr-visits-toggle]')].map(label => label.textContent)).toEqual(['Gestión de Visitas']);
  labels.clear();
  expect(main.querySelector('[data-hhr-reading-toggle="alert"]')).toBeNull();
  main.remove();
});

it('distingue los destinos nativos, conserva borradores y restaura las etiquetas de Eloísa', () => {
  const main = document.createElement('main');
  main.innerHTML = `<section id="shiftChangeEntrySection"><h3>Observaciones de entrega de turno</h3>
    <form><input aria-label="Observaciones" placeholder="Observaciones"><button disabled>Agregar</button></form></section>
    <section id="alertEntrySection"><form><label><input type="checkbox">No reanimación</label>
    <label><input type="checkbox" checked>Gestión de visitas</label><div><div>
    <label id="native-label" for="entry">Observaciones</label><textarea id="entry" aria-labelledby="native-label"></textarea>
    <textarea aria-hidden="true"></textarea></div><button type="button" aria-label="Agregar">Agregar</button></div></form>
    <dialog><input placeholder="Observaciones"><button>Agregar</button></dialog></section>`;
  document.body.append(main);
  const handoff = main.querySelector('#shiftChangeEntrySection input');
  const field = main.querySelector('#entry');
  const button = main.querySelector('#alertEntrySection form button');
  const labels = globalThis.HhrFichaReadingLabels.create();
  handoff.value = 'Borrador de entrega';
  field.value = 'Borrador de alerta';
  field.focus();
  labels.refresh(main);
  expect(handoff.getAttribute('aria-label')).toBe('Observación de entrega');
  expect(handoff.placeholder).toBe('Escribir entrega…');
  expect(main.querySelector('button:disabled').getAttribute('aria-label')).toBe('Agregar a entrega');
  expect(field.getAttribute('aria-label')).toBe('Observación de visita');
  expect(field.hasAttribute('aria-labelledby')).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('Agregar observación de visita');
  expect(main.querySelector('[data-hhr-entry-prompt]').contains(field)).toBe(true);
  expect(main.querySelectorAll('[data-hhr-resuscitation-toggle]')).toHaveLength(1);
  expect(main.querySelector('dialog button').hasAttribute('aria-label')).toBe(false);
  const observer = new MutationObserver(() => {});
  observer.observe(main, {subtree:true,childList:true,attributes:true,characterData:true});
  labels.refresh(main);
  expect(observer.takeRecords()).toHaveLength(0);
  observer.disconnect();
  labels.clear();
  expect(field.getAttribute('aria-labelledby')).toBe('native-label');
  expect(field.hasAttribute('aria-label')).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('Agregar');
  expect(handoff.getAttribute('aria-label')).toBe('Observaciones');
  expect(handoff.placeholder).toBe('Observaciones');
  expect(main.querySelector('[data-hhr-entry-prompt],[data-hhr-entry-suffix],[data-hhr-resuscitation-toggle]')).toBeNull();
  expect(document.activeElement).toBe(field);
  expect([field.value,handoff.value]).toEqual(['Borrador de alerta','Borrador de entrega']);
  main.remove();
});

it('descarta una asociación ambigua o una acción que Eloísa acaba de reemplazar', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="alertEntrySection"><form><input placeholder="Observaciones"><button>Agregar</button></form></section>';
  const labels = globalThis.HhrFichaReadingLabels.create();
  const form = main.querySelector('form'), button = form.querySelector('button');
  labels.refresh(main);
  expect(button.dataset.hhrEntrySuffix).toBe('alerta');
  form.append(document.createElement('textarea'));
  labels.refresh(main);
  expect(button.hasAttribute('data-hhr-entry-suffix')).toBe(false);
  expect(button.hasAttribute('aria-label')).toBe(false);
  form.lastChild.remove();
  labels.refresh(main);
  button.textContent = 'Cancelar';
  button.setAttribute('aria-label','Cancelar edición');
  labels.refresh(main);
  expect(button.getAttribute('aria-label')).toBe('Cancelar edición');
  form.querySelector('input').placeholder = 'Otro dato';
  button.textContent = 'Agregar';
  labels.refresh(main);
  expect(button.hasAttribute('data-hhr-entry-suffix')).toBe(false);
});

it.each([
  ['aria-label en el campo', '<input aria-label="Motivo para anular la alerta" placeholder="Observaciones">', '<button>Agregar</button>'],
  ['aria-labelledby en el campo', '<span id="reason">Motivo para anular la alerta</span><input aria-labelledby="reason" placeholder="Observaciones">', '<button>Agregar</button>'],
  ['label asociado al campo', '<label for="reason">Motivo para anular la alerta</label><input id="reason" placeholder="Observaciones">', '<button>Agregar</button>'],
  ['aria-label en el botón', '<input placeholder="Observaciones">', '<button aria-label="Agregar motivo">Agregar</button>'],
  ['aria-labelledby en el botón', '<input placeholder="Observaciones">', '<span id="reason">Agregar motivo</span><button aria-labelledby="reason">Agregar</button>'],
  ['referencia sin resolver', '<input aria-labelledby="etiqueta-aun-no-cargada" placeholder="Observaciones">', '<button>Agregar</button>'],
])('respeta el destino específico de Eloísa cuando hay %s', (_scenario, field, button) => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="alertEntrySection"><form>' + field + button + '</form></section>';
  document.body.append(main);
  const original = main.innerHTML;
  const labels = globalThis.HhrFichaReadingLabels.create();
  labels.refresh(main);
  expect(main.innerHTML).toBe(original);
  labels.clear();
  main.remove();
});

describe('acción breve de los formularios de escritorio', () => {
  let main, labels, section, field, row, action, outside;
  const selector = '[data-hhr-entry-open]';
  const folded = 'data-hhr-entry-folded';
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({matches:true}));
    main = document.createElement('main');
    main.innerHTML = `<section id="alertEntrySection"><p>Aviso recibido</p><form>
      <label><input type="checkbox" checked>No reanimación</label>
      <label><input type="checkbox">Gestión de visitas</label>
      <div><div><textarea placeholder="Observaciones"></textarea></div><button disabled>Agregar</button></div>
      </form></section><section id="shiftChangeEntrySection"><p>Entrega recibida</p>
      <form><input placeholder="Observaciones"><button disabled>Agregar</button></form></section><button>Continuar</button>`;
    document.body.append(main);
    labels = globalThis.HhrFichaReadingLabels.create();
    section = main.querySelector('#alertEntrySection');
    action = section.querySelector('button');
    field = section.querySelector('textarea');
    row = action.parentElement;
    outside = main.lastElementChild;
  });
  afterEach(() => { labels.clear(); main.remove(); vi.unstubAllGlobals(); });

  it('abre el campo nativo sin enviar, deja los avisos e interruptores fuera y repliega solo al salir sin texto', async () => {
    labels.refresh(main, 'a');
    const opener = section.querySelector(selector);
    expect([...main.querySelectorAll(selector)].map(el => el.textContent)).toEqual(['Agregar alerta','Agregar observación']);
    expect(opener.type).toBe('button');
    expect(opener.getAttribute('aria-controls')).toBe(row.id);
    expect(row.hasAttribute(folded)).toBe(true);
    expect(main.querySelectorAll('p, label')).toHaveLength(4);
    expect(main.querySelectorAll('[data-hhr-entry-folded] :is(p,label,input[type=checkbox])')).toHaveLength(0);
    const submitted = vi.fn(event => event.preventDefault());
    action.form.addEventListener('submit', submitted);
    const parentClick = vi.fn();
    action.form.addEventListener('click', parentClick);
    opener.click();
    expect(document.activeElement).toBe(field);
    expect(submitted).not.toHaveBeenCalled();
    expect(parentClick).not.toHaveBeenCalled();
    expect(row.hasAttribute(folded)).toBe(false);
    field.value = '   ';
    field.dispatchEvent(new Event('input', {bubbles:true}));
    outside.focus();
    await Promise.resolve();
    expect(row.hasAttribute(folded)).toBe(false);
    expect(field.value).toBe('   ');
    field.focus();
    field.value = '';
    field.dispatchEvent(new Event('input', {bubbles:true}));
    expect(row.hasAttribute(folded)).toBe(false);
    outside.focus();
    await Promise.resolve();
    expect(row.hasAttribute(folded)).toBe(true);
    expect(document.activeElement).toBe(outside);
    opener.click();
    field.value = 'Nueva observación';
    action.disabled = false;
    action.click();
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(submitted.mock.calls[0][0].submitter).toBe(action);
    expect(section.querySelector('input[type=checkbox]').checked).toBe(true);
  });

  it('pliega el campo de alerta aunque Eloísa le dé el foco al abrir el resumen y suelta ese foco', async () => {
    field.focus();
    labels.refresh(main, 'a');
    expect(row.hasAttribute(folded)).toBe(true);
    expect(document.activeElement).not.toBe(field);
    // Through the opener the field opens with the focus, and stays open while it has it.
    section.querySelector(selector).click();
    expect([row.hasAttribute(folded), document.activeElement]).toEqual([false, field]);
    labels.refresh(main, 'a');
    expect([row.hasAttribute(folded), document.activeElement]).toEqual([false, field]);
    outside.focus();
    await Promise.resolve();
    expect(row.hasAttribute(folded)).toBe(true);
    // A focus the page gives again to the folded field is let go as well.
    field.focus();
    expect([row.hasAttribute(folded), document.activeElement === field]).toEqual([true, false]);
    // A draft Eloísa restores opens the editor, wherever the focus is.
    field.value = 'Borrador';
    labels.refresh(main, 'a');
    expect(row.hasAttribute(folded)).toBe(false);
  });

  it('mantiene plegados los campos al recargar las tarjetas, pero revela los avisos del formulario', async () => {
    for (const card of main.querySelectorAll('section')) {
      card.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root">' + card.innerHTML + '</div></div>';
    }
    labels.refresh(main, 'a');
    const openers = [...main.querySelectorAll(selector)];
    expect(openers).toHaveLength(2);
    const loader = '<div class="MuiBox-root"><div class="MuiBox-root"><span class="MuiLinearProgress-root" role="progressbar"></span></div></div>';
    for (const card of main.querySelectorAll('.MuiCard-root')) card.insertAdjacentHTML('beforeend', loader);
    await Promise.resolve();
    expect([...main.querySelectorAll(selector)].every((button, i) => button === openers[i])).toBe(true);
    expect(main.querySelectorAll('[data-hhr-entry-folded]')).toHaveLength(2);
    section.querySelector('form').insertAdjacentHTML('beforeend', '<span role="progressbar" class="MuiLinearProgress-root"></span>');
    await Promise.resolve();
    expect(section.querySelector(selector)).toBeNull();
    expect(main.querySelectorAll('[data-hhr-entry-folded]')).toHaveLength(1);
  });

  it.each(['auto', 'borrador', 'usuario'])('al volver a Resumen distingue el foco del campo nuevo (%s)', mode => {
    const markup = section.innerHTML;
    labels.refresh(main, 'a');
    outside.id = globalThis.HhrEloisaMap.tabIds.summary;
    outside.setAttribute('role', 'tab');
    outside.setAttribute('aria-selected', 'false');
    outside.dispatchEvent(new Event('pointerdown', {bubbles:true}));
    outside.click();
    section.innerHTML = markup;
    const next = section.querySelector('textarea');
    if (mode === 'borrador') next.value = 'Prueba';
    if (mode === 'usuario') next.dispatchEvent(new Event('pointerdown', {bubbles:true}));
    next.focus();
    labels.refresh(main, 'a');
    expect(document.activeElement === next).toBe(mode !== 'auto');
    expect(!!next.closest('[data-hhr-entry-folded]')).toBe(mode === 'auto');
  });

  it('respeta el foco de quien ya escribía al volver de una ventana estrecha y lo suelta al cambiar de paciente', () => {
    labels.refresh(main, 'a');
    section.querySelector(selector).click();
    vi.stubGlobal('matchMedia', () => ({matches:false}));
    labels.refresh(main, 'a');
    expect(document.activeElement).toBe(field);
    // The editor comes back in the same summary with the person's focus inside: it stays open.
    vi.stubGlobal('matchMedia', () => ({matches:true}));
    labels.refresh(main, 'a');
    expect([row.hasAttribute(folded), document.activeElement]).toEqual([false, field]);
    // The summary of another patient opens with the field focused, as Eloísa does: that focus is let go.
    labels.refresh(main, 'b');
    expect(row.hasAttribute(folded)).toBe(true);
    expect(document.activeElement).not.toBe(field);
  });

  it('no suelta el foco de quien borra un borrador que ya escribía antes de plegarse el campo', () => {
    field.value = 'Borrador';
    field.focus();
    labels.refresh(main, 'a');
    expect([row.hasAttribute(folded), document.activeElement]).toEqual([false, field]);
    field.value = '';
    field.dispatchEvent(new Event('input', {bubbles:true}));
    expect([row.hasAttribute(folded), document.activeElement]).toEqual([false, field]);
  });

  it('conserva borrador y foco al cambiar tamaño, modo o paciente y limpia los controles anteriores', () => {
    labels.refresh(main, 'a');
    const opener = section.querySelector(selector);
    opener.focus();
    vi.stubGlobal('matchMedia', () => ({matches:false}));
    labels.refresh(main, 'a');
    expect(document.activeElement).toBe(field);
    expect(main.querySelector(selector)).toBeNull();
    expect(row.id).toBe('');
    vi.stubGlobal('matchMedia', () => ({matches:true}));
    row.id = 'editor-nativo';
    field.value = 'Borrador previo';
    labels.refresh(main, 'a');
    expect(section.querySelector(selector).getAttribute('aria-controls')).toBe('editor-nativo');
    expect(row.hasAttribute(folded)).toBe(false);
    const stale = section.querySelector(selector);
    labels.refresh(main, 'b');
    expect(stale.isConnected).toBe(false);
    outside.focus();
    stale.click();
    expect(document.activeElement).toBe(outside);
    labels.clear();
    expect(main.querySelector('[data-hhr-entry-open],[data-hhr-entry-folded],[data-hhr-entry-field]')).toBeNull();
    expect(row.id).toBe('editor-nativo');
    expect(field.value).toBe('Borrador previo');
  });

  it('reconoce cambios de estado nativos sin reescribir el DOM en refrescos idénticos', async () => {
    labels.refresh(main, 'a');
    const mutations = new MutationObserver(() => {});
    mutations.observe(main, {childList:true,subtree:true,attributes:true});
    labels.refresh(main, 'a');
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();
    field.setAttribute('aria-invalid','true');
    await Promise.resolve();
    expect(section.querySelector(selector)).toBeNull();
    expect(row.hasAttribute(folded)).toBe(false);
    field.removeAttribute('aria-invalid');
    await Promise.resolve();
    expect(row.hasAttribute(folded)).toBe(true);
    row.insertAdjacentHTML('afterbegin','<p role="status">Guardando…</p>');
    await Promise.resolve();
    expect(section.querySelector(selector)).toBeNull();
    expect(action.isConnected).toBe(true);
  });

  it('reconoce una pareja MUI sin form con label asociado y restaura el placeholder ausente', () => {
    section.innerHTML = `<div class="MuiStack-root"><label><input type="checkbox">No reanimación</label>
      <div class="MuiStack-root"><div class="MuiFormControl-root"><label for="new-alert">Observaciones</label>
        <div class="MuiInputBase-root"><input id="new-alert"><fieldset class="MuiOutlinedInput-notchedOutline" aria-hidden="true">
        <legend><span>Observaciones</span></legend></fieldset></div></div><button disabled>Agregar</button></div></div>`;
    const native = section.querySelector('#new-alert');
    labels.refresh(main, 'a');
    const opener = section.querySelector(selector);
    expect(opener).toBeTruthy();
    expect(native.form).toBeNull();
    expect(native.placeholder).toBe('Escribir alerta…');
    expect(native.closest('[data-hhr-entry-folded]')).toBe(opener.nextElementSibling);
    expect(section.querySelector('input[type=checkbox]').closest('[data-hhr-entry-folded]')).toBeNull();
    opener.click();
    expect(document.activeElement).toBe(native);
    labels.clear();
    expect(native.hasAttribute('placeholder')).toBe(false);
    expect(native.labels[0].textContent).toBe('Observaciones');
    expect(document.activeElement).toBe(native);
  });

  it.each([
    ['un campo sin nombre', '<input>', 'MuiStack-root'],
    ['un contenedor sin reconocer', '<input aria-label="Observaciones">', ''],
    ['un campo con otra finalidad', '<input aria-label="Motivo de consulta">', 'MuiBox-root'],
  ])('conserva una pareja sin form que tiene %s', (_reason, input, wrapper) => {
    section.innerHTML = '<div class="' + wrapper + '">' + input + '<button disabled>Agregar</button></div>';
    labels.refresh(main, 'a');
    expect(section.querySelector(selector)).toBeNull();
    expect(section.querySelector('input').hasAttribute('placeholder')).toBe(false);
  });

  it.each([
    ['mensaje recibido dentro de la fila', () => field.before('Entrega recibida')],
    ['control adicional en el formulario', () => row.after(document.createElement('select'))],
    ['botón de cancelación nativo', () => { action.textContent = 'Cancelar'; }],
    ['campo de solo lectura', () => { field.readOnly = true; }],
    ['carga en la sección', () => { section.setAttribute('aria-busy', 'true'); }],
    ['indicador de error', () => { row.insertAdjacentHTML('afterend', '<p role="alert">Revisar observación</p>'); }],
  ])('mantiene el formulario visible ante %s', (_label, change) => {
    change();
    labels.refresh(main, 'a');
    expect(row.hasAttribute(folded)).toBe(false);
    expect(section.querySelector(selector)).toBeNull();
    expect(action.form).toBe(field.form);
  });
});

// DEC-016 (docs/decisiones.md)
it('cada ícono dice su nombre al pasar el mouse: el de Eloísa, «Más opciones» en su ⋮, y devuelve el botón al salir', () => {
  const tool = (icon, name) => `<button class="MuiIconButton-root"><svg data-testid="${icon}"${name ? ` aria-label="${name}"` : ''}></svg></button>`;
  const main = document.createElement('main');
  main.innerHTML = '<section id="medicationEntrySection"><table><tbody><tr><td>' + tool('CancelIcon', 'Suspender') + tool('MoreVertIcon') +
    tool('SpeakerNotesIcon', 'Ver notas') + '<button class="MuiIconButton-root" title="Propio"><svg data-testid="CheckRoundedIcon" aria-label="Validar"></svg></button>' +
    '<button class="MuiIconButton-root" aria-label="Archivar"><svg data-testid="ArchiveRoundedIcon"></svg></button>' + tool('AnnouncementIcon') +
    '</td></tr></tbody></table></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    const titles = () => [...main.querySelectorAll('button')].map(button => button.getAttribute('title'));
    expect(titles()).toEqual(['Suspender', 'Más opciones', 'Ver notas', 'Propio', null, null]);
    labels.clear();
    expect(titles()).toEqual([null, null, null, 'Propio', null, null]);
  } finally {
    labels.clear();
    main.remove();
  }
});

it('distingue Impresora en la ficha médica del recetón nativo de Enfermería y de otros apartados (DEC-059)', () => {
  const printer = name => `<button class="MuiIconButton-root"><svg data-testid="LocalPrintshopRoundedIcon" aria-label="${name}"></svg></button>`;
  const main = document.createElement('main');
  main.innerHTML = '<div class="MuiGrid-item"><p class="MuiTypography-body2">Última actualización: 15-04-2026, 09:12 - Tomás Ejemplo</p>' +
    `<div class="MuiStack-root"><form><input type="text"><button type="submit">Imprimir</button></form><hr class="MuiDivider-vertical">${printer('Imprimir')}</div></div>` +
    `<section id="medicationEntrySection"><div class="MuiCard-root"><div class="MuiCardHeader-root"><div class="MuiCardHeader-action"><div class="MuiStack-root">${printer('Imprimir recetón')}</div></div></div></div></section>` +
    `<section id="freeIndicationEntrySection"><div class="MuiCardHeader-action"><div class="MuiStack-root">${printer('Imprimir recetón')}</div></div></section>`;
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    const buttons = [...main.querySelectorAll('.MuiIconButton-root')];
    expect(buttons.map(button => button.getAttribute('data-hhr-print-caption'))).toEqual(['Evolución', 'Imprimir recetón', null]);
    // The two with their words keep no tooltip; the third, an icon alone, says its name on hover.
    expect(buttons.map(button => button.hasAttribute('aria-label') || button.title)).toEqual(['', '', 'Imprimir recetón']);
    const original = location.href;
    try {
      history.replaceState({}, '', '/dashboard/encounter-list/26');
      labels.refresh(main, '26');
      labels.refresh(main, '26');
      expect(buttons.map(button => button.dataset.hhrPrintCaption)).toEqual(['Evolución', 'Impresora', undefined]);
      expect(buttons[1].getAttribute('aria-label')).toBe('Impresora');
      expect(buttons[1].dataset.hhrRxEpisode).toBe('26');
      history.replaceState({}, '', '/dashboard/encounter-list-nurse/26');
      labels.refresh(main, '26');
      expect(buttons[1].dataset.hhrPrintCaption).toBe('Imprimir recetón');
      expect(buttons[1].hasAttribute('aria-label')).toBe(false);
      expect(buttons[1].hasAttribute('aria-haspopup')).toBe(false);
      expect(buttons[1].dataset.hhrRxEpisode).toBeUndefined();
    } finally {
      history.replaceState({}, '', original);
    }
    labels.clear();
    expect(main.querySelectorAll('[data-hhr-print-caption]')).toHaveLength(0);
  } finally {
    labels.clear();
    main.remove();
  }
});

it('guarda tras un icono el filtro de Balance Hídrico sin registros y lo devuelve al haber registros', () => {
  const main = document.createElement('main');
  const sentence = '<p class="MuiTypography-root">No se presentan registros de balance hídrico para este paciente</p>';
  main.innerHTML = '<section id="inputOutputHydricBalanceEntrySection"><div class="MuiCard-root"><div class="MuiCardHeader-root"></div>' +
    `<div class="MuiCardContent-root"><div class="MuiStack-root"><input type="text"><button type="button">Filtrar</button></div>${sentence}</div></div></section>`;
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    const content = main.querySelector('.MuiCardContent-root'), filters = content.querySelector('.MuiStack-root');
    const opener = content.querySelector('button[data-hhr-balance-filter]');
    // Before the sentence: Eloísa's sentence stays the last child of its card.
    expect([...content.children].map(el => el.tagName)).toEqual(['DIV', 'BUTTON', 'P']);
    expect([opener.getAttribute('aria-label'), opener.getAttribute('aria-expanded'), opener.getAttribute('aria-controls')]).toEqual(['Filtrar otro periodo', 'false', filters.id]);
    expect(filters.hasAttribute('data-hhr-balance-folded')).toBe(true);
    opener.click();
    expect([opener.getAttribute('aria-expanded'), filters.hasAttribute('data-hhr-balance-folded'), document.activeElement]).toEqual(['true', false, filters.querySelector('input')]);
    // A refresh keeps it open and writes nothing.
    const mutations = new MutationObserver(() => {});
    mutations.observe(main, {childList:true, subtree:true, attributes:true});
    labels.refresh(main);
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();
    opener.click();
    expect(filters.hasAttribute('data-hhr-balance-folded')).toBe(true);
    // With records, the filter is Eloísa's again.
    content.querySelector('p').textContent = 'Ingresos 1200 mL';
    labels.refresh(main);
    expect(content.querySelector('[data-hhr-balance-filter]')).toBeNull();
    expect([filters.hasAttribute('data-hhr-balance-folded'), filters.hasAttribute('id')]).toEqual([false, false]);
  } finally {
    labels.clear();
    main.remove();
  }
});

it('lee la PAM como número entero y el autor de una alerta sin su cargo', () => {
  const main = document.createElement('main');
  main.innerHTML = '<div data-hhr-reading="vital-pam"><p>PAM:</p><p>87.50</p></div><div data-hhr-reading="vital-pam"><p>PAM:</p><p>90</p></div>' +
    '<section id="alertEntrySection"><div class="MuiCardContent-root"><div class="MuiBox-root"><div class="MuiStack-root"><div class="MuiStack-root">' +
    '<p class="MuiTypography-body2">Enfermera(o) Elena  Ejemplo</p><div><span class="MuiTypography-body2">Texto</span></div></div>' +
    '<div class="MuiStack-root"><span class="MuiTypography-caption">2 horas</span><div class="MuiStack-root">' +
    '<button class="MuiIconButton-root MuiIconButton-sizeSmall" aria-label="Archivar"></button></div></div></div></div></div></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    expect([...main.querySelectorAll('[data-hhr-reading="vital-pam"] p:last-child')].map(p => p.getAttribute('data-hhr-vital-rounded'))).toEqual(['88', null]);
    expect(main.querySelector('#alertEntrySection p').getAttribute('data-hhr-author')).toBe('Elena Ejemplo');
    labels.clear();
    expect(main.querySelectorAll('[data-hhr-vital-rounded],[data-hhr-author]')).toHaveLength(0);
  } finally {
    labels.clear();
    main.remove();
  }
});

it('una fecha o un número de orden de una tabla se marca como nombre hecho de cifras; una cantidad no', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="diagnosisTestEntrySection"><table><thead><tr><th>Nro. Orden</th><th>Fecha solicitud</th><th>Cantidad</th></tr></thead>' +
    '<tbody><tr><td><span>31846</span></td><td><span>13-11-2026</span></td><td><span>2 comprimidos</span></td></tr></tbody></table></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    expect([...main.querySelectorAll('tbody span')].map(span => span.hasAttribute('data-hhr-figure'))).toEqual([true, true, false]);
    labels.clear();
    expect(main.querySelector('[data-hhr-figure]')).toBeNull();
  } finally {
    labels.clear();
    main.remove();
  }
});

it('una fecha de una tabla dice hace cuánto, con la fecha al pasar el mouse; lejana, conserva sus cifras (DEC-007)', () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-29T15:00:00Z'), toFake: ['Date'] });
  const main = document.createElement('main');
  const dates = ['29-11-2026', '28-11-2026', '13-11-2026', '01-12-2026', '30-11-2026', '15-04-2026'];
  main.innerHTML = '<section id="diagnosisTestEntrySection"><table><thead><tr><th>Fecha solicitud</th></tr></thead><tbody>' +
    dates.map(date => '<tr><td><span>' + date + '</span></td></tr>').join('') + '</tbody></table></section>' +
    '<section id="allergyEntrySection"><table><thead><tr><th>Fecha detección</th></tr></thead><tbody>' +
    '<tr><td><p class="MuiTypography-root">20-11-2026</p></td></tr></tbody></table></section>' +
    '<section id="invasiveDeviceEntrySection"><table><thead><tr><th>Fecha caducidad</th></tr></thead><tbody>' +
    '<tr><td><span class="MuiTypography-caption">29-11-2026</span></td></tr></tbody></table></section>' +
    '<div data-hhr-reading="order-validator"><span class="MuiTypography-root">Médico validador:</span>' +
    '<span class="MuiTypography-root">   </span></div>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    const spans = [...main.querySelectorAll('#diagnosisTestEntrySection tbody span')];
    expect(spans.map(span => span.getAttribute('data-hhr-date-age'))).toEqual(['hoy', 'ayer', 'hace 16 d', 'en 2 d', 'mañana', null]);
    expect(spans.map(span => span.title)).toEqual([...dates.slice(0, 5), '']);
    const allergyDate = main.querySelector('#allergyEntrySection tbody p');
    expect(allergyDate.hasAttribute('data-hhr-figure')).toBe(true);
    expect(allergyDate.getAttribute('data-hhr-date-age')).toBeNull();
    // DEC-198: Dispositivos invasivos conserva fecha exacta y el validador solo-espacios marca estado vacío.
    const deviceDate = main.querySelector('#invasiveDeviceEntrySection tbody span');
    expect(deviceDate.hasAttribute('data-hhr-figure')).toBe(true);
    expect(deviceDate.getAttribute('data-hhr-date-age')).toBeNull();
    const validator = main.querySelector('[data-hhr-reading="order-validator"]');
    expect(validator.hasAttribute('data-hhr-validator-empty')).toBe(true);
    expect(validator.getAttribute('data-hhr-state')).toBe('attention');
    labels.clear();
    expect(main.querySelector('[data-hhr-date-age],[title]')).toBeNull();
  } finally {
    labels.clear();
    main.remove();
    vi.useRealTimers();
  }
});

it('oculta el título de enfermería y unifica fecha, hora y autoría de la primera evolución en médica y enfermería (DEC-073)', () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-03T14:00:00Z'), toFake: ['Date'] });
  const main = document.createElement('main');
  const buildCard = (title, stampText) => '<section id="observationEntrySection"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">' + title + '</span>' +
    '<span class="MuiCardHeader-subheader">' + stampText + '</span></div></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Nota clínica ficticia.</p></div></div></section>';
  main.innerHTML = buildCard('Evolución', 'Última actualización: 02-12-2026, 17:19:10, Médico Tomás Ejemplo');
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    expect(main.querySelector('#evolution .MuiCardHeader-subheader').hasAttribute('data-hhr-evo-header-stamp')).toBe(true);
    const head = main.querySelector('#evolution > [data-hhr-evo-native-head]');
    expect(head?.nextElementSibling?.matches('.MuiCardContent-root')).toBe(true);
    expect([
      head.querySelector('.hhr-evo-day').textContent,
      head.querySelector('strong').textContent,
      head.querySelector('header > span').textContent,
    ]).toEqual(['Ayer · 02-12-2026', 'Médico', '17:19 · Tomás Ejemplo']);

    // En Gestión de cuidados («Valoración») usa el mismo formato unificado con rol Enfermería.
    main.innerHTML = buildCard('Valoración', 'Última actualización: 03-12-2026, 08:40:00, Enfermera(o) Elena Ejemplo');
    labels.refresh(main);
    expect(main.querySelector('#evolution [data-hhr-evo-clinical-title]').textContent).toBe('Valoración');
    expect(main.querySelector('#evolution .MuiCardHeader-subheader').hasAttribute('data-hhr-evo-header-stamp')).toBe(true);
    const nurseHead = main.querySelector('#evolution > [data-hhr-evo-native-head]');
    expect([
      nurseHead.querySelector('.hhr-evo-day').textContent,
      nurseHead.querySelector('strong').textContent,
      nurseHead.querySelector('header > span').textContent,
    ]).toEqual(['Hoy · 03-12-2026', 'Enfermería', '08:40 · Elena Ejemplo']);

    labels.clear();
    expect(main.querySelector('[data-hhr-evo-native-head],[data-hhr-evo-header-stamp],[data-hhr-evo-clinical-title]')).toBeNull();
  } finally {
    labels.clear();
    main.remove();
    vi.useRealTimers();
  }
});

it('marca el control de estado para ceñir su caja y añade tooltip en el chevron de Procedimientos (DEC-077)', () => {
  const main = document.createElement('main');
  main.innerHTML =
    '<section id="procedureEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<table><thead><tr><th>Indicación</th><th><p>Estado</p></th><th>Fundamentos</th></tr></thead><tbody>' +
    '<tr><td>Curación ficticia</td><td><div class="MuiFormControl-root MuiFormControl-fullWidth"><div class="MuiInputBase-root MuiOutlinedInput-root">' +
    '<div class="MuiSelect-select MuiOutlinedInput-input" role="combobox"><span class="MuiTypography-caption">Solicitada</span></div>' +
    '<svg class="MuiSelect-icon"></svg></div></div></td>' +
    '<td><div class="MuiBox-root"><span class="MuiTypography-caption">Texto ficticio...</span>' +
    '<div class="MuiBox-root"><button type="button" class="MuiButton-text">Leer más</button></div></div></td></tr></tbody></table></div></div></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main);
    const control = main.querySelector('.MuiFormControl-root');
    const toggle = main.querySelector('button.MuiButton-text');
    expect(control.hasAttribute('data-hhr-state-control')).toBe(true);
    expect(toggle.getAttribute('data-hhr-note-disclosure')).toBe('more');
    expect(toggle.title).toBe('Ver más');

    toggle.textContent = 'Leer menos';
    labels.refresh(main);
    expect(toggle.getAttribute('data-hhr-note-disclosure')).toBe('less');
    expect(toggle.title).toBe('Ver menos');

    labels.clear();
    expect(control.hasAttribute('data-hhr-state-control')).toBe(false);
    expect(toggle.getAttribute('title')).toBeNull();
  } finally {
    labels.clear();
    main.remove();
  }
});

it('cachea el día de Pacific/Easter por minuto y reutiliza observadores de secciones entre refrescos (DEC-089)', () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-29T15:00:00Z'), toFake: ['Date'] });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const fmtSpy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
  const watchCalls = [];
  const prevHub = globalThis.HhrDomObserverHub;
  globalThis.HhrDomObserverHub = {
    watchElement: vi.fn((el, cb, opts) => {
      const stop = vi.fn();
      watchCalls.push({ el, cb, opts, stop });
      return stop;
    }),
  };
  const main = document.createElement('main');
  const dates = ['29-11-2026', '28-11-2026', '27-11-2026', '26-11-2026', '25-11-2026', '30-11-2026'];
  main.innerHTML =
    '<section id="alertEntrySection"><form><textarea placeholder="Observaciones"></textarea><button disabled>Agregar</button></form></section>' +
    '<section id="shiftChangeEntrySection"><form><input placeholder="Observaciones"><button disabled>Agregar</button></form></section>' +
    '<section id="diagnosisTestEntrySection"><table><thead><tr><th>Fecha</th></tr></thead><tbody>' +
    dates.map(d => `<tr><td><span>${d}</span></td></tr>`).join('') +
    '</tbody></table></section>' +
    '<div class="MuiGrid-item"><p class="MuiTypography-body2">Última actualización: 28-11-2026, 09:12 - Autor Ejemplo</p></div>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    fmtSpy.mockClear();
    for (let i = 0; i < 15; i += 1) labels.refresh(main, 'ep-1');
    // Dentro del mismo minuto UTC: hoy + ayer como máximo (2 llamadas), nunca 15 × N celdas.
    expect(fmtSpy.mock.calls.length).toBeLessThanOrEqual(2);
    // Observadores de las 2 secciones de entrada registrados una sola vez y sin desmontarse entre refrescos.
    expect(globalThis.HhrDomObserverHub.watchElement).toHaveBeenCalledTimes(2);
    expect(watchCalls.every(c => c.stop.mock.calls.length === 0)).toBe(true);

    // Al cambiar de día en Pacific/Easter el caché se invalida de inmediato.
    vi.setSystemTime(Date.parse('2026-11-30T15:00:00Z'));
    expect(globalThis.HhrFichaReadingLabels.dayWord('30-11-2026')).toBe('hoy');
    expect(globalThis.HhrFichaReadingLabels.dayWord('29-11-2026')).toBe('ayer');

    // Al salir a Eloísa original (clear) se liberan ambos observadores.
    labels.clear();
    expect(watchCalls.every(c => c.stop.mock.calls.length === 1)).toBe(true);
  } finally {
    labels.clear();
    main.remove();
    fmtSpy.mockRestore();
    globalThis.HhrDomObserverHub = prevHub;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('expone data-hhr-resuscitation-state sin :has() en refresco, cambio en vivo y limpieza total (DEC-098)', () => {
  const main = document.createElement('main');
  main.innerHTML =
    '<section id="alertEntrySection"><form>' +
    '<label><input type="checkbox"><span>No reanimación</span></label>' +
    '</form></section>';
  document.body.append(main);
  const labelEl = main.querySelector('label');
  const box = main.querySelector('input');
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main, 'ep-98');
    expect(labelEl.getAttribute('data-hhr-resuscitation-state')).toBe('unchecked');

    // Cambio en vivo dispara sincronización inmediata sin esperar un refresh completo.
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(labelEl.getAttribute('data-hhr-resuscitation-state')).toBe('checked');

    // Estado indeterminado (indeterminate / aria-checked="mixed" / data-indeterminate="true").
    box.checked = false;
    box.indeterminate = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(labelEl.getAttribute('data-hhr-resuscitation-state')).toBe('mixed');

    box.indeterminate = false;
    box.setAttribute('aria-checked', 'mixed');
    labels.refresh(main, 'ep-98');
    expect(labelEl.getAttribute('data-hhr-resuscitation-state')).toBe('mixed');

    box.removeAttribute('aria-checked');
    box.setAttribute('data-indeterminate', 'true');
    labels.refresh(main, 'ep-98');
    expect(labelEl.getAttribute('data-hhr-resuscitation-state')).toBe('mixed');

    // Al volver a Eloísa original (clear) se retira por completo el atributo.
    labels.clear();
    expect(labelEl.hasAttribute('data-hhr-resuscitation-toggle')).toBe(false);
    expect(labelEl.hasAttribute('data-hhr-resuscitation-state')).toBe(false);
  } finally {
    labels.clear();
    main.remove();
  }
});


it('restores a status if a second group differs or a control would be hidden', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="diagnosisTestEntrySection"><table><thead><tr><th>Estado Orden</th><th>Estado</th></tr></thead>' +
    '<tbody><tr><td><span role="combobox">Lista</span><legend>&#8203;</legend></td><td>Lista</td></tr></tbody>' +
    '<tbody><tr><td>En espera</td><td>En espera</td></tr></tbody></table></section>';
  document.body.append(main);
  const view = globalThis.HhrFichaReadingLabels.create();
  const count = () => { view.refresh(main); return main.querySelectorAll('[data-hhr-column-repeat]').length; };
  try {
    expect(count()).toBe(3);
    const cell = main.querySelector('tbody:last-child td:last-child');
    cell.textContent = 'Cancelada';
    expect(count()).toBe(0);
    cell.innerHTML = '<button>En espera</button>';
    expect(count()).toBe(0);
    cell.textContent = 'En espera';
    expect(count()).toBe(3);
  } finally { view.clear(); main.remove(); }
});

it('agrupa cambios de turno y alertas y descarta el trabajo al salir', async () => {
  const listeners = [];
  vi.stubGlobal('matchMedia', () => ({matches:true}));
  vi.stubGlobal('HhrDomObserverHub', {watchElement: (_, cb) => { listeners.push(cb); return () => {}; }});
  const main = document.createElement('main');
  main.innerHTML = '<section id="alertEntrySection"></section><section id="shiftChangeEntrySection"></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main, '2');
    const mainQuery = vi.spyOn(main, 'querySelectorAll');
    const alertSec = main.querySelector('#alertEntrySection');
    const alertQuery = vi.spyOn(alertSec, 'querySelectorAll');
    const signal = () => listeners.forEach(cb => cb([{type:'characterData'}]));
    const passes = () => alertQuery.mock.calls.filter(([sel]) => sel === 'label input[type="checkbox"]').length;
    expect(listeners).toHaveLength(2);
    signal();
    signal();
    await Promise.resolve();
    expect(passes()).toBe(1);
    expect(mainQuery).not.toHaveBeenCalled();
    signal();
    labels.clear();
    await Promise.resolve();
    expect(passes()).toBe(1);
  } finally { labels.clear(); main.remove(); vi.unstubAllGlobals(); }
});

it('updates note disclosure marks surgically via refreshDisclosure and restores them on clear', () => {
  const main = document.createElement('main');
  main.innerHTML =
    '<section id="observationEntrySection"><div class="MuiCard-root" id="evolution"><div class="MuiCardContent-root">' +
    '<div class="MuiBox-root"><span class="MuiTypography-caption">Evolución clínica breve.</span>' +
    '<div class="MuiBox-root"><button type="button">Leer más</button></div></div></div></div></section>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main, 'ep-disc');
    const button = main.querySelector('button');
    const box = button.parentElement;
    const host = box.parentElement;
    expect(button.getAttribute('data-hhr-note-disclosure')).toBe('more');
    expect(box.getAttribute('data-hhr-disclosure-box')).toBe('more');
    expect(host.getAttribute('data-hhr-disclosure-host')).toBe('more');

    const querySpy = vi.spyOn(main, 'querySelectorAll');
    button.textContent = 'Leer menos';
    labels.refreshDisclosure(button);
    expect(querySpy).not.toHaveBeenCalled();
    expect(button.getAttribute('data-hhr-note-disclosure')).toBe('less');
    expect(box.getAttribute('data-hhr-disclosure-box')).toBe('less');
    expect(host.getAttribute('data-hhr-disclosure-host')).toBe('less');

    labels.clear();
    expect(button.hasAttribute('data-hhr-note-disclosure')).toBe(false);
    expect(box.hasAttribute('data-hhr-disclosure-box')).toBe(false);
    expect(host.hasAttribute('data-hhr-disclosure-host')).toBe(false);
  } finally { labels.clear(); main.remove(); vi.restoreAllMocks(); }
});

it('opera con tarjetas directas #alertEntries y #shiftChangeObservation cuando faltan sus contenedores EntrySection', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const main = document.createElement('main');
  main.innerHTML =
    '<div id="alertEntries" class="MuiCard-root"><div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Alertas</span></div>' +
    '<div class="MuiCardContent-root"><div class="MuiBox-root"></div><form><div class="MuiStack-root">' +
    '<label><input type="checkbox" checked>No reanimación</label><label><input type="checkbox">Gestión de visitas</label>' +
    '</div><div><div><textarea placeholder="Observaciones"></textarea></div><button disabled>Agregar</button></div></form></div></div>' +
    '<div id="shiftChangeObservation" class="MuiCard-root"><div class="MuiCardHeader-root">' +
    '<span class="MuiCardHeader-title">Observaciones de entrega de turno</span></div><div class="MuiCardContent-root">' +
    '<div class="MuiBox-root"></div><form><input placeholder="Observaciones"><button disabled>Agregar</button></form></div></div>';
  document.body.append(main);
  const labels = globalThis.HhrFichaReadingLabels.create();
  try {
    labels.refresh(main, 'ep-bare');
    expect(main.querySelector('#alertEntries')?.hasAttribute('data-hhr-entry-card')).toBe(true);
    expect(main.querySelector('#shiftChangeObservation')?.hasAttribute('data-hhr-entry-card')).toBe(true);
    expect(main.querySelector('[data-hhr-resuscitation-toggle]')?.getAttribute('data-hhr-resuscitation-state')).toBe('checked');
    expect(main.querySelectorAll('[data-hhr-entry-open]')).toHaveLength(2);
    labels.clear();
    expect(main.querySelector('[data-hhr-entry-card],[data-hhr-entry-open],[data-hhr-resuscitation-toggle]')).toBeNull();
  } finally { labels.clear(); main.remove(); vi.unstubAllGlobals(); }
});
