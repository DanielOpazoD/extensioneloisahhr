// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { medicalRound } from '../../../scripts/medical-round-visual-fixture.mjs';
import '../../../extension/ficha/hhr-ficha-vital-strip.js';
import '../../../extension/ficha/hhr-ficha-order-details.js';
import '../../../extension/ficha/hhr-ficha-reading-surfaces.js';

afterEach(() => document.body.replaceChildren());

it('conserva la presión compuesta, la PAM y el tiempo original al cambiar de tema', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  const values = main.querySelectorAll('[data-hhr-reading="vital-value"]');
  expect(values).toHaveLength(9);
  expect([...main.querySelectorAll('[data-hhr-vital-short]')].map(el => [el.dataset.hhrVitalShort,el.title])).toEqual([
    ['PA','Presión arterial'],['FC','Frecuencia cardíaca'],['SatO₂','Saturación de oxígeno'],
    ['T° ax.','Temperatura axilar'],['FR','Frecuencia respiratoria'],['HGT','Hemoglucotest'],
  ]);
  expect(values[3].getAttribute('style')).toContain('color:');
  expect(values[0].textContent.replace(/\s+/g,'')).toBe('118/72');
  expect(main.querySelector('[data-hhr-reading="vital-pam"]').textContent.replace(/\s+/g,'')).toBe('PAM:87');
  const since = main.querySelector('[data-hhr-vital-elapsed]');
  expect(since.dataset.hhrVitalElapsed).toBe('hace 2 h');
  expect(since.textContent).toBe('2 horas');
  since.textContent = 'Hace 3 minutos';
  readings.refresh(main,true);
  expect(since.dataset.hhrVitalElapsed).toBe('hace 3 min');
  since.textContent = 'Hora no disponible';
  readings.refresh(main,true);
  expect(since.hasAttribute('data-hhr-vital-elapsed')).toBe(false);
  readings.refresh(main,false);
  expect(main.querySelector('[data-hhr-vital-short], [title="Frecuencia cardíaca"]')).toBeNull();
  expect(main.querySelector('[data-hhr-vital-elapsed],[data-hhr-reading="vital-pressure-group"]')).toBeNull();
  readings.clear();
  expect(main.querySelector('[data-hhr-reading]')).toBeNull();
  expect(since.textContent).toBe('Hora no disponible');
});

it('dice una vez la antigüedad común de las mediciones y conserva la de la medición anterior', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  const heading = main.querySelector('#vitalSignsEntry .MuiCardHeader-content');
  const times = () => [...main.querySelectorAll('[data-hhr-reading="vital-time"]')];
  const shared = () => times().map(el => el.getAttribute('data-hhr-vital-shared'));
  readings.refresh(main,true);
  expect(heading.getAttribute('data-hhr-vital-shared')).toBe('2 h');
  expect(shared()).toEqual(['','','','','','','',null,'']);
  expect(times()[7].hasAttribute('data-hhr-vital-older')).toBe(true);
  expect(times().map(el => el.textContent)).toEqual(['2 horas','2 horas','2 horas','2 horas','2 horas','2 horas','2 horas','4 horas','2 horas']);

  const first = times()[0];
  for (const age of ['ahora', 'hace 2 d']) {
    first.textContent = age;
    readings.refresh(main,true);
    expect(first.closest('[data-hhr-vital-cell]').dataset.hhrVitalCell.split(' ')).toContain('whole');
    expect(first.hasAttribute('data-hhr-vital-older')).toBe(age === 'hace 2 d');
  }
  // A measurement without a readable age leaves every age on its own tile.
  first.textContent = 'Hora no disponible';
  readings.refresh(main,true);
  expect(heading.hasAttribute('data-hhr-vital-shared')).toBe(false);
  expect(main.querySelector('[data-hhr-vital-shared]')).toBeNull();
  first.textContent = '2 horas';

  // Two recent measurements with different labels are not summarized.
  const second = main.querySelectorAll('.tile')[1].querySelector('[data-hhr-reading="vital-time"]');
  second.textContent = '110 minutos';
  readings.refresh(main,true);
  expect(main.querySelector('[data-hhr-vital-shared]')).toBeNull();
  second.textContent = '2 horas';

  // «1 hora» and «65 minutos» can describe the same moment, but they are not one label.
  times().forEach((time, index) => { time.textContent = index % 2 ? '65 minutos' : '1 hora'; });
  readings.refresh(main,true);
  expect(main.querySelector('[data-hhr-vital-shared]')).toBeNull();
  times().forEach((time, index) => { time.textContent = index === 7 ? '4 horas' : '2 horas'; });

  // A card the reader does not recognize as a measurement has no age of its own to share.
  const unknown = document.createElement('div');
  unknown.className = 'MuiPaper-root MuiCard-root tile';
  unknown.innerHTML = '<div class="MuiCardContent-root"><p>Balance pendiente</p></div>';
  main.querySelector('.vitals-grid').append(unknown);
  readings.refresh(main,true);
  expect(main.querySelector('[data-hhr-vital-shared]')).toBeNull();
  unknown.remove();

  readings.refresh(main,true);
  expect(heading.getAttribute('data-hhr-vital-shared')).toBe('2 h');
  for (const [native, label] of [['35 minutos','35 min'],['1 día','1 d'],['3 días','3 d']]) {
    for (const time of times()) time.textContent = native;
    readings.refresh(main,true);
    expect(heading.getAttribute('data-hhr-vital-shared')).toBe(label);
    expect(shared()).toEqual(Array(9).fill(''));
  }
  readings.refresh(main,false);
  expect(main.querySelector('[data-hhr-vital-shared]')).toBeNull();
  readings.refresh(main,true);
  readings.clear();
  expect(main.querySelector('[data-hhr-vital-shared]')).toBeNull();
});

it('retira de la vista el rótulo de la columna de acciones y conserva su texto', () => {
  document.body.innerHTML = '<main><section id="medicationEntrySection"><table><thead><tr><th>Indicación</th><th>Hora</th><th>Acciones</th></tr></thead>' +
    '<tbody><tr><td>Preparación</td><td>08:00</td><td><button>···</button></td></tr></tbody></table></section>' +
    '<section id="freeIndicationEntrySection"><table><thead><tr><th>Indicación</th><th><b>Acciones</b></th></tr></thead>' +
    '<tbody><tr><td>Texto</td><td><button>···</button></td></tr></tbody></table></section>' +
    '<section id="procedureOrderEntrySection"><h6>Órdenes de atención</h6><table><thead><tr><th>Profesional</th><th>Acciones</th></tr></thead>' +
    '<tbody><tr><td>Kinesiólogo(a)</td><td><button>⎙</button></td></tr><tr><td>Otro</td><td>Pendiente <button>Ver</button></td></tr></tbody></table></section></main>';
  const main = document.querySelector('main');
  const [, time, actions, , marked, , mixed] = main.querySelectorAll('th');
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  expect(actions.hasAttribute('data-hhr-actions-heading')).toBe(true);
  expect(actions.textContent).toBe('Acciones');
  expect(time.hasAttribute('data-hhr-actions-heading')).toBe(false);
  // A heading with its own markup stays as Eloísa draws it.
  expect(marked.hasAttribute('data-hhr-actions-heading')).toBe(false);
  // A column that also carries text keeps its visible name.
  expect(mixed.textContent).toBe('Acciones');
  expect(mixed.hasAttribute('data-hhr-actions-heading')).toBe(false);
  readings.refresh(main,false);
  expect(main.querySelector('[data-hhr-actions-heading]')).toBeNull();
  readings.refresh(main,true);
  readings.clear();
  expect(main.querySelector('[data-hhr-actions-heading]')).toBeNull();
});

it('keeps the native history action, accessible name and optional tooltip when switching views', () => {
  document.body.innerHTML = '<main><section id="vitalSignsEntry"><h3>Signos vitales</h3>' +
    '<button>Ver historial completo</button><dialog><button>Ver historial completo</button></dialog></section>' +
    '<section><button>Ver historial completo</button></section></main>';
  const main = document.querySelector('main');
  const [history, modal, other] = main.querySelectorAll('button');
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  let opened = 0;
  history.addEventListener('click', () => opened++);
  readings.refresh(main,true);
  expect(history.dataset.hhrReading).toBe('vital-history');
  expect(history.textContent).toBe('Ver historial completo');
  expect(history.title).toBe('Ver historial completo');
  expect(modal.hasAttribute('data-hhr-reading')).toBe(false);
  expect(other.hasAttribute('data-hhr-reading')).toBe(false);
  history.click();
  expect(opened).toBe(1);
  readings.refresh(main,false);
  expect(history.hasAttribute('title')).toBe(false);
  expect(history.hasAttribute('data-hhr-reading')).toBe(false);
  history.title = 'Texto de Eloísa';
  readings.refresh(main,true);
  readings.clear();
  expect(history.title).toBe('Texto de Eloísa');
});

it('recognises a direct native label with an auxiliary Box and keeps unfamiliar measurements intact', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="vitalSignsEntry"><div id="vitalSignsEntry" class="MuiCard-root">' +
    '<div class="MuiCardContent-root"><div class="MuiStack-root"></div><p>Observaciones</p>' +
    '<button>VER HISTORIAL COMPLETO <span class="MuiTouchRipple-root"></span></button></div></div></section>';
  document.body.append(main);
  const grid = main.querySelector('.MuiStack-root');
  for (const [name,value,detail] of [['Presión','118/72',''],['Tº axilar','37,1','°C'],['Otra medición','4','']]) {
    const tile = document.createElement('div');
    tile.className = 'MuiCard-root';
    tile.innerHTML = '<div class="MuiCardContent-root"><p class="MuiTypography-root"></p><h5></h5><p>1 hora</p></div>';
    const label = tile.querySelector('p');
    label.append(name);
    const box = document.createElement('div');
    box.className = 'MuiBox-root';
    box.innerHTML = '<span class="MuiTypography-caption"></span>';
    box.firstChild.textContent = detail;
    label.append(box);
    tile.querySelector('h5').textContent = value;
    grid.append(tile);
  }
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  expect(grid.dataset.hhrReading).toBe('vital-grid');
  expect(grid.querySelectorAll('[data-hhr-reading="vital-value"]')).toHaveLength(2);
  expect(grid.querySelectorAll('[data-hhr-vital-elapsed="hace 1 h"]')).toHaveLength(2);
  expect(grid.children[1].querySelector('.MuiTypography-caption').textContent).toBe('°C');
  expect(grid.children[1].querySelector('[data-hhr-vital-short]').title).toBe('Temperatura axilar');
  expect(grid.lastChild.textContent).toContain('Otra medición41 hora');
  expect(grid.lastChild.querySelector('[data-hhr-reading]')).toBeNull();
  expect(main.querySelector('button').dataset.hhrReading).toBe('vital-history');
  expect(grid.nextElementSibling.textContent).toBe('Observaciones');
});

it('deja la presión sin relación sistólica/diastólica y las etiquetas con información propia intactas', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  const pressure = main.querySelector('[data-hhr-vital-short="PA"]');
  const heart = main.querySelector('[data-hhr-vital-short="FC"]');
  const glucose = main.querySelector('[data-hhr-vital-short="HGT"]');
  pressure.closest('.tile').querySelector('.numeric').textContent = '18';
  heart.title = 'Unidad indicada por la fuente';
  glucose.textContent = 'Hemoglucotest (mg/dL)';
  readings.refresh(main,true);
  expect(main.querySelector('[data-hhr-vital-short="PA"],[data-hhr-vital-short="FC"],[data-hhr-vital-short="HGT"]')).toBeNull();
  expect(pressure.textContent).toBe('Presión');
  expect(heart.title).toBe('Unidad indicada por la fuente');
  expect(glucose.textContent).toBe('Hemoglucotest (mg/dL)');
  const observer = new MutationObserver(() => {});
  observer.observe(main,{subtree:true,childList:true,attributes:true});
  readings.refresh(main,true);
  expect(observer.takeRecords()).toHaveLength(0);
  observer.disconnect();
  readings.clear();
});

it('destaca solo las edades distinguibles de la más reciente dentro de cada banda', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  const times = [...main.querySelectorAll('[data-hhr-reading="vital-time"]')];
  const older = () => main.querySelectorAll('[data-hhr-vital-older]');
  expect([...older()]).toEqual([times[7]]);
  expect(times[7].textContent).toBe('4 horas');
  expect(main.querySelector('[data-hhr-vital-source]')).toBeNull();
  times[7].textContent = '120 minutos';
  times[2].textContent = '1 día';
  readings.refresh(main,true);
  expect([...older()]).toEqual([times[2]]);
  times[7].textContent = '125 minutos';
  readings.refresh(main,true);
  expect([...older()]).toEqual([times[2]]);
  times[2].textContent = 'Sin registro';
  readings.refresh(main,true);
  expect(older()).toHaveLength(0);
  times[2].textContent = '3 horas';
  readings.refresh(main,true);
  expect([...older()]).toEqual([times[2]]);
  readings.refresh(main,false);
  expect(older()).toHaveLength(0);
});

it('muestra metadatos explícitos de la medición sin tomar los de la cabecera', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  const elapsed = main.querySelector('[data-hhr-vital-older]');
  const shell = elapsed.parentElement;
  elapsed.title = '15-04-2026 06:20 · Registrado por: Profesional de prueba';
  readings.refresh(main,true);
  expect(shell.dataset.hhrVitalSource).toBe(elapsed.title);
  elapsed.removeAttribute('title');
  elapsed.innerHTML = '<time datetime="2026-11-25T03:15:00Z" title="Autor: Profesional de prueba">4 horas</time>';
  readings.refresh(main,true);
  const converted = new Intl.DateTimeFormat('es-CL', {timeZone:'Pacific/Easter', dateStyle:'short', timeStyle:'short'})
    .format(new Date('2026-11-25T03:15:00Z'));
  expect(shell.dataset.hhrVitalSource).toBe(converted + ' · Autor: Profesional de prueba');
  const time = elapsed.querySelector('time');
  time.dateTime = '2026-11-25T03:15:00';
  readings.refresh(main,true);
  expect(shell.dataset.hhrVitalSource).toBe(time.title);
  readings.clear();
  expect(main.querySelector('[data-hhr-vital-source],[data-hhr-vital-older]')).toBeNull();
  expect(time.title).toBe('Autor: Profesional de prueba');
});

it('dice en cada medición, tabla y celda lo que preguntan las hojas, y lo retira', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  const cells = () => [...main.querySelectorAll(':is([data-hhr-reading="vital-tile"],[data-hhr-reading="vital-inner"])')];
  const names = el => (el.getAttribute('data-hhr-vital-cell') || '').split(' ').filter(Boolean).sort();
  // What each name stands for, read from the marks the view has just written.
  const asked = el => [
    el.querySelector(':scope > [data-hhr-reading="vital-label"]') && 'label',
    [...el.children].every(child => child.hasAttribute('data-hhr-reading')) && 'whole',
    el.querySelector(':scope > [data-hhr-reading="vital-inner"]') && 'inner',
    el.querySelector(':scope > [data-hhr-reading="vital-pam"]') && 'pam-child',
    el.querySelector('[data-hhr-reading="vital-pam"]') && 'pam',
  ].filter(Boolean).sort();
  const check = () => {
    expect(cells().length).toBeGreaterThan(0);
    for (const el of cells()) expect(names(el)).toEqual(asked(el));
    for (const table of main.querySelectorAll('table')) {
      const narrow = table.querySelector('[data-hhr-reading="narrow"]');
      expect(table.getAttribute('data-hhr-narrow-table')).toBe(!narrow ? null :
        table.querySelector(':scope > thead > tr > th[data-hhr-reading="narrow"]') ? 'head' : '');
    }
    for (const cell of main.querySelectorAll('td')) {
      expect(cell.hasAttribute('data-hhr-time-cell')).toBe(Boolean(cell.querySelector('[data-hhr-reading^="time-symbol"]')));
    }
  };
  readings.refresh(main,true);
  check();
  expect(cells().filter(el => names(el).includes('pam'))).not.toHaveLength(0);
  expect(main.querySelectorAll('table[data-hhr-narrow-table="head"]')).not.toHaveLength(0);
  // A detail Eloísa adds that the view does not read: the cell is no longer read whole.
  const pressure = main.querySelector('[data-hhr-reading="vital-pam"]').closest('[data-hhr-vital-cell~="label"]');
  pressure.append(Object.assign(document.createElement('span'), {textContent:'Tomada de pie'}));
  readings.refresh(main,true);
  expect(names(pressure)).not.toContain('whole');
  check();
  readings.clear();
  expect(main.querySelector('[data-hhr-vital-cell],[data-hhr-narrow-table],[data-hhr-time-cell]')).toBeNull();
});

it('formatea Peso y otras variables clínicas o antropométricas con la misma escala y antigüedad que el resto (DEC-133)', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section id="vitalSignsEntry"><div id="vitalSignsEntry" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Signos vitales</span></div></div>' +
    '<div class="MuiCardContent-root"><div class="MuiStack-root"></div></div></div></section>';
  document.body.append(main);
  const grid = main.querySelector('.MuiStack-root');
  const vars = [
    ['Insulina/Cuadrante', '8UIC/bi', '3 horas'], ['Insulina / Cuadrante', '6 UI/bd', '3 horas'],
    ['Peso', '95,5', '3 horas'], ['Talla', '172', '3 horas'], ['IMC', '32,3', '3 horas'],
    ['T° rectal', '37,4', '3 horas'], ['Tº timpánica', '36,9', '3 horas'], ['FiO₂', '27', '3 horas'],
    ['Dolor', '2', '3 horas'], ['FLACC', '1', '3 horas'], ['Perímetro cefálico', '35,2', '3 horas'],
    ['Llene capilar', '<2', '3 horas'], ['Glicemia capilar', '114', '3 horas'], ['Cetonemia', '0,3', '3 horas'],
    ['Diuresis', '230', '3 horas'], ['PVC', '8', '3 horas'], ['RASS', '0', '3 horas'],
    ['LCF', '142', '3 horas'], ['PAM', '93', '3 horas'], ['NEWS2', '2', '3 horas'],
  ];
  for (const [name, value, age] of vars) {
    const tile = document.createElement('div');
    tile.className = 'MuiCard-root';
    tile.innerHTML = '<div class="MuiCardContent-root"><p class="MuiTypography-root"></p><h5></h5><p></p></div>';
    const label = tile.querySelector('p');
    label.append(name);
    const box = document.createElement('div');
    box.className = 'MuiBox-root';
    box.innerHTML = '<span class="MuiTypography-caption"></span>';
    label.append(box);
    tile.querySelector('h5').textContent = value;
    tile.querySelectorAll('p')[1].textContent = age;
    grid.append(tile);
  }
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main, true);
  expect(grid.dataset.hhrReading).toBe('vital-grid');
  expect(grid.querySelectorAll('[data-hhr-reading="vital-label"]')).toHaveLength(vars.length);
  expect([...grid.querySelectorAll('[data-hhr-reading="vital-value"]')].map(el => el.textContent))
    .toEqual(vars.map(([,value]) => value));
  expect(grid.querySelectorAll('[data-hhr-vital-elapsed="hace 3 h"]')).toHaveLength(vars.length);
  expect(grid.querySelectorAll('[data-hhr-vital-cell="label whole"]')).toHaveLength(vars.length);
  expect(grid.querySelectorAll('[data-hhr-vital-short]')).toHaveLength(0);
  expect(main.querySelector('#vitalSignsEntry .MuiCardHeader-content').getAttribute('data-hhr-vital-shared')).toBe('3 h');
  // Eloísa may reuse the same tile for another sign.
  const first = grid.firstElementChild;
  const text = first.querySelector('p').firstChild;
  text.nodeValue = 'T° oído';
  readings.refresh(main, true);
  expect(first.dataset.hhrReading).toBe('vital-ear');
  text.nodeValue = 'Ins/Cuad';
  readings.refresh(main, true);
  expect(first.querySelector('h5').dataset.hhrReading).toBe('vital-value');
  const ambiguous = first.querySelector('p').cloneNode(true);
  first.firstElementChild.append(ambiguous);
  readings.refresh(main, true);
  expect(grid.dataset.hhrReading).not.toBe('vital-grid');
  ambiguous.remove();
  readings.refresh(main, true);
  expect(grid.dataset.hhrReading).toBe('vital-grid');
  readings.clear();
  expect(main.querySelector('[data-hhr-reading],[data-hhr-vital-elapsed],[data-hhr-vital-shared]')).toBeNull();
});

it('actualiza solo el reloj de una grilla completa y rechaza cambios mixtos o ilegibles', () => {
  const main = new DOMParser().parseFromString(medicalRound, 'text/html').querySelector('main');
  document.body.append(main);
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  const times = [...main.querySelectorAll('[data-hhr-reading="vital-time"]')];
  const tick = { type:'characterData', target:times[7].firstChild };
  const heading = main.querySelector('#vitalSignsEntry .MuiCardHeader-content');
  tick.target.data = '2 horas';
  expect(readings.refreshTimes([tick])).toBe(true);
  expect(times[7].dataset.hhrVitalElapsed).toBe('hace 2 h');
  expect(times[7].hasAttribute('data-hhr-vital-older')).toBe(false);
  expect(times[7].hasAttribute('data-hhr-vital-shared')).toBe(true);
  tick.target.data = '1 minuto';
  expect(readings.refreshTimes([tick,{ type:'attributes',target:times[7] }])).toBe(false);
  expect(readings.refreshTimes([tick])).toBe(true);
  expect(heading.hasAttribute('data-hhr-vital-shared')).toBe(false);
  expect(times[0].hasAttribute('data-hhr-vital-older')).toBe(true);
  tick.target.data = 'Sin hora';
  expect(readings.refreshTimes([tick])).toBe(false);
  tick.target.data = '3 minutos';
  readings.clear();
  expect(readings.refreshTimes([tick])).toBe(false);
});

it('accepts an accessible title without component classes only inside an active summary section', () => {
  document.body.innerHTML = '<main><section><div role="heading" aria-level="3">Exámenes Físicos</div>' +
    '<table><thead><tr><th>Detalle</th></tr></thead></table></section></main>';
  const main = document.querySelector('main');
  const card = main.firstElementChild;
  for (const attr of ['hidden','inert','aria-hidden="true"','role="menu"','role="dialog"']) {
    main.insertAdjacentHTML('beforeend','<div ' + attr + '>' + card.outerHTML + '</div>');
  }
  const readings = globalThis.HhrFichaReadingSurfaces.create();
  readings.refresh(main,true);
  expect([...main.querySelectorAll('[data-hhr-exam-heading]')]).toEqual([card.firstElementChild]);
  readings.clear();
  expect(main.querySelector('[data-hhr-exam-heading]')).toBeNull();
});

it.each(['h3','div role="heading"','span class="MuiCardHeader-title"'])('follows a remounted %s without adopting navigation or dialogs', title => {
  const section = '<section><div><' + title + '>Exámenes Físicos</' + title.split(' ')[0] + '></div>' +
    '<table><thead><tr><th>Detalle</th></tr></thead><tbody><tr><td><button>Acciones</button></td></tr></tbody></table></section>';
  document.body.innerHTML = '<main><nav>' + section + '</nav><dialog open>' + section + '</dialog>' + section + '</main>';
  const main = document.querySelector('main');
  const first = main.lastElementChild;
  const next = first.cloneNode(true);
  const action = next.querySelector('button');
  let count = 0;
  action.addEventListener('click', () => count++);
  const view = globalThis.HhrFichaReadingSurfaces.create();
  try {
    view.refresh(main,true);
    expect([...main.querySelectorAll('[data-hhr-exam-heading]')]).toEqual([first.firstChild.firstChild]);
    first.setAttribute('aria-hidden','true');
    main.append(next);
    view.refresh(main,true);
    expect([...main.querySelectorAll('[data-hhr-exam-heading]')]).toEqual([next.firstChild.firstChild]);
    first.remove();
    view.refresh(main,false);
    expect(main.querySelector('[data-hhr-exam-heading]')).toBeNull();
    expect(next.querySelector('button')).toBe(action);
    action.click();
    expect(count).toBe(1);
  } finally { view.clear(); }
});
