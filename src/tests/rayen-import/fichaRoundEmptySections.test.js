import { afterEach, expect, it } from 'vitest';
import '../../../extension/ficha/hhr-ficha-order-details.js';
import '../../../extension/ficha/hhr-ficha-reading-surfaces.js';
import '../../../extension/ficha/hhr-ficha-vital-strip.js';
import '../../../extension/ficha/hhr-ficha-summary-density.js';

const makeCard = (id,title,body,action='') => `<div class="MuiGrid-item"><div class="MuiGrid-item">
  <div ${id ? 'id="'+id+'"' : ''} class="MuiCard-root"><div class="MuiCardHeader-root">
    <span class="MuiCardHeader-title">${title}</span><span class="MuiCardHeader-subheader"></span>
    <div class="MuiCardHeader-action"><div class="MuiStack-root">${action}</div></div></div>
    <div class="MuiCardContent-root"><p>${body}</p></div>
  </div></div></div>`;

afterEach(() => document.body.replaceChildren());

it('agrupa solo indicaciones libres vacías y las recupera al llegar una orden', () => {
  const empty = 'No presenta indicaciones libres registradas';
  const filter = '<label title="Mostrar suspendidos"><input type="checkbox">Mostrar suspendidos</label>';
  document.body.innerHTML = '<main>' +
    makeCard('freeIndicationEntrySection','Indicaciones libres',empty,filter) +
    makeCard('editing','Indicaciones libres',empty,filter+'<button>Agregar</button>') +
    makeCard('loading','Indicaciones libres',empty,'<i class="MuiSkeleton-root"></i>') + '</main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  const main = document.querySelector('main'), free = main.querySelector('#freeIndicationEntrySection');
  reader.refresh(main,true);
  expect([...main.querySelectorAll('[data-hhr-reading="status-card"]')]).toEqual([free]);
  free.querySelector('p').textContent = 'Indicación de prueba';
  reader.refresh(main,true);
  expect(free.dataset.hhrReading).toBe('orders');
  reader.clear();
});

it('deja a la vista los estados nativos de solo lectura: ninguno se pliega ni hay botón para verlos', () => {
  document.body.innerHTML = '<main><nav><span data-hhr-ficha-link="exam"></span></nav>'+
    makeCard('encounterFormEntry','Instrumentos de evaluación','No presentan instrumentos de evaluación registrados')+
    '<div class="MuiGrid-item"><section id="exam" class="MuiBox-root">'+makeCard('','Examen físico','No presenta exámenes físicos registrados')+'</section></div>'+
    makeCard('request','Solicitud interconsulta','No se presentan interconsultas solicitadas para este paciente')+
    makeCard('ram','RAM','No presenta RAM registradas')+
    makeCard('allergy','Alergias','No presenta alergias registradas')+
    makeCard('denied','Eventos Adversos','No tiene permiso para visualizar')+
    makeCard('procedure','Procedimientos','No se presentan procedimientos registrados para este paciente',
      '<label><input type="checkbox">Mostrar suspendidos</label>')+
    makeCard('other','Solicitud de examen','No se presentan interconsultas solicitadas para este paciente')+
    '</main>';
  const main = document.querySelector('main'), nav = main.querySelector('nav');
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  const density = globalThis.HhrFichaSummaryDensity.create([]);
  const refresh = (compact=true) => { reader.refresh(main,compact); density.refresh('episode',nav); };
  const folded = '[data-hhr-ficha-folded]';
  refresh();
  // The owner asked for every section without records under «Sin datos», with no control to fold them.
  expect(main.querySelector(folded)).toBeNull();
  expect(nav.querySelector('button')).toBeNull();
  const card = document.getElementById('encounterFormEntry');
  expect(card.dataset.hhrReading).toBe('status-card');
  expect(document.getElementById('procedure').dataset.hhrReading).toBe('status-card');
  expect(document.getElementById('denied').dataset.hhrReading).toBe('status-card');
  expect(document.getElementById('other').hasAttribute('data-hhr-reading')).toBe(false);
  card.querySelector('.MuiCardContent-root p').textContent = 'Evaluación registrada';
  refresh();
  expect(card.dataset.hhrReading).not.toBe('status-card');
  expect(main.querySelector(folded)).toBeNull();
  refresh(false);
  expect(main.querySelector(folded)).toBeNull();
  expect(nav.querySelector('button')).toBeNull();
  density.clear(); reader.clear();
});

it('conserva los controles, las esperas y los avisos de acceso aunque el texto contenga una frase de vacío', () => {
  document.body.innerHTML = '<main><nav></nav>'+
    makeCard('action','Examen físico','No presenta exámenes físicos registrados','<button>Registrar</button>')+
    makeCard('loading','Examen físico','No presenta exámenes físicos registrados','<i role="progressbar"></i>')+
    makeCard('forbidden','Solicitud de examen','No tiene permiso para visualizar')+
    makeCard('mixed','Solicitud de examen','No se presentan solicitudes de exámenes registradas · error')+
    '</main>';
  const main = document.querySelector('main');
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  const density = globalThis.HhrFichaSummaryDensity.create([]);
  reader.refresh(main,true); density.refresh('episode',main.querySelector('nav'));
  expect(main.querySelector('[data-hhr-ficha-folded]')).toBeNull();
  expect(main.querySelectorAll('[data-hhr-reading="status-card"]')).toHaveLength(1);
  density.clear(); reader.clear();
});

it('conserva visibles los dos avisos del lateral y retira la marca cuando llegan órdenes o un control', () => {
  const exam = 'No presenta solicitudes de examenes registradas';
  const surgery = 'No se presentan Solicitudes de intervención quirúrgica registradas para este paciente';
  document.body.innerHTML = '<main><nav></nav><section id="diagnosisTestEntrySection">' +
    makeCard('', 'Solicitud de examen', exam) + '</section>' +
    makeCard('operationTheaterRequestEntrySection','Solicitudes de intervención quirúrgica',surgery) + '</main>';
  const main = document.querySelector('main'), reader = globalThis.HhrFichaReadingSurfaces.create();
  const density = globalThis.HhrFichaSummaryDensity.create(['diagnosisTestEntrySection','operationTheaterRequestEntrySection']);
  const test = document.querySelector('#diagnosisTestEntrySection');
  const operation = document.querySelector('#operationTheaterRequestEntrySection');
  reader.refresh(main,true);
  expect(test.dataset.hhrEmptyRequest).toBe('exam');
  expect(operation.dataset.hhrEmptyRequest).toBe('surgery');
  for (const section of [test, operation]) section.setAttribute('data-hhr-round', 'empty-request');
  density.refresh('round',main.querySelector('nav'));
  expect(main.querySelector('[data-hhr-ficha-folded]')).toBeNull();
  test.querySelector('.MuiCardContent-root p').textContent = 'Solicitud ingresada';
  operation.insertAdjacentHTML('beforeend','<button>Ver solicitud</button>');
  reader.refresh(main,true);
  expect(main.querySelector('[data-hhr-empty-request]')).toBeNull();
  operation.querySelector('button').remove();
  reader.refresh(main,true);
  expect(operation.dataset.hhrEmptyRequest).toBe('surgery');
  reader.refresh(main,false);
  expect(main.querySelector('[data-hhr-empty-request]')).toBeNull();
  density.clear(); reader.clear();
});

it('respeta permisos, estados pendientes y controles fuera de la tarjeta al detectar solicitudes', () => {
  const empty = 'No se presentan solicitudes de exámenes registradas';
  const main = document.createElement('main');
  document.body.append(main);
  const reader = globalThis.HhrFichaReadingSurfaces.create();
  for (const extra of ['<button>Ingresar solicitud</button>','<span>Registro anterior</span>','<i role="progressbar"></i>']) {
    main.innerHTML = '<section id="diagnosisTestEntrySection">' + makeCard('','Solicitud de examen',empty) + extra + '</section>';
    reader.refresh(main,true);
    expect(main.querySelector('[data-hhr-empty-request],[data-hhr-reading="empty-section-title"]')).toBeNull();
  }
  main.innerHTML = makeCard('diagnosisTestEntrySection','Solicitud de examen','No tiene permiso para visualizar');
  reader.refresh(main,true);
  expect(main.querySelector('[data-hhr-empty-request],[data-hhr-reading="empty-section-title"]')).toBeNull();
  reader.clear();
});

it('las órdenes de atención conservan controles, nombres, foco y órdenes de varias líneas', () => {
  document.body.innerHTML = '<main><section id="procedureOrderEntrySection"><div class="MuiCard-root">' +
    '<h3>Órdenes de atención</h3><table><thead><tr><th>Estado</th><th>Indicaciones</th><th>Acciones</th></tr></thead>' +
    '<tbody><tr><td><select aria-label="Estado"><option>Solicitada</option><option>Realizada</option></select></td>' +
    '<td>Primera instrucción<br>Segunda instrucción</td><td><button aria-label="Imprimir orden">Imprimir</button></td></tr></tbody>' +
    '</table></div></section></main>';
  const reader = globalThis.HhrFichaReadingSurfaces.create(), main = document.querySelector('main');
  const select = main.querySelector('select');
  select.focus();
  reader.refresh(main,true);
  expect(main.querySelector('#procedureOrderEntrySection').dataset.hhrReading).toBe('care-orders');
  expect(main.querySelectorAll('[data-hhr-reading="narrow"]')).toHaveLength(2);
  expect(main.querySelector('th[data-hhr-reading="order-instructions"]').textContent).toBe('Indicaciones');
  expect(document.activeElement).toBe(select);
  select.selectedIndex = 1;
  reader.refresh(main,true);
  expect(main.querySelector('select').value).toBe('Realizada');
  expect(main.querySelector('button').getAttribute('aria-label')).toBe('Imprimir orden');
  expect(main.querySelector('td br')).toBeTruthy();
  reader.refresh(main,false);
  expect(main.querySelector('[data-hhr-reading="care-orders"],[data-hhr-reading="narrow"],[data-hhr-reading="order-instructions"]')).toBeNull();
  reader.clear();
});

it('lee como una línea las secciones vacías o sin permiso que Eloísa dibuja con otra forma', () => {
  document.body.innerHTML = '<main><nav></nav><section id="diagnosisEntrySection">' +
    makeCard('diagnosisEntry','Diagnóstico','No se presentan diagnosticos registrados para este paciente') + '</section>' +
    '<section id="procedureOrderEntrySection">' + makeCard('procedureOrderEntry','Órdenes de atención','No se presenta orden de atención solicitada para este paciente') + '</section>' +
    makeCard('gyneco','Examen Gíneco Obstétrico','No tiene permiso para visualizar') +
    '<section id="operationTheaterRequestEntrySection">' + makeCard('surgery','Solicitudes de intervención quirúrgica','') + '</section>' +
    makeCard('unknown','Otra sección','No se presentan registros de prueba para este paciente') + '</main>';
  // React writes this sentence in three text nodes around the name of the section.
  document.querySelector('#surgery p').append('No se presentan ', 'Solicitudes de intervención quirúrgica', ' registradas para este paciente');
  const main = document.querySelector('main'), reader = globalThis.HhrFichaReadingSurfaces.create();
  const density = globalThis.HhrFichaSummaryDensity.create([]);
  reader.refresh(main,true); density.refresh('episode',main.querySelector('nav'));
  for (const id of ['diagnosisEntry','procedureOrderEntry','gyneco','surgery']) expect(document.getElementById(id).dataset.hhrReading).toBe('status-card');
  // Their sections no longer read as the tables they hold when there are records.
  expect(document.querySelector('#diagnosisEntrySection').hasAttribute('data-hhr-reading')).toBe(false);
  expect(document.querySelector('#procedureOrderEntrySection').hasAttribute('data-hhr-reading')).toBe(false);
  expect(document.querySelector('#operationTheaterRequestEntrySection').dataset.hhrEmptyRequest).toBe('surgery');
  // Kept in view: an empty diagnosis is worth reading, and a section without permission is never folded.
  for (const id of ['diagnosisEntry','procedureOrderEntry','gyneco']) expect(document.getElementById(id).closest('[data-hhr-ficha-folded]')).toBeNull();
  expect(document.getElementById('unknown').hasAttribute('data-hhr-reading')).toBe(false);
  const diagnosis = document.getElementById('diagnosisEntry');
  expect(diagnosis.hasAttribute('data-hhr-diagnosis-empty')).toBe(true);
  diagnosis.setAttribute('aria-busy', 'true');
  reader.refresh(main,true);
  expect(diagnosis.hasAttribute('data-hhr-diagnosis-empty')).toBe(false);
  diagnosis.removeAttribute('aria-busy');
  for (const message of ['No tiene permiso para visualizar', 'No se pudo cargar', '']) {
    diagnosis.querySelector('p').textContent = message;
    reader.refresh(main,true);
    expect(diagnosis.hasAttribute('data-hhr-diagnosis-empty')).toBe(false);
  }
  // With a record the diagnosis is its table again.
  document.querySelector('#diagnosisEntry .MuiCardContent-root').innerHTML = '<table><thead><tr><th>Diagnóstico</th></tr></thead><tbody><tr><td>Z00</td></tr></tbody></table>';
  reader.refresh(main,true);
  expect(diagnosis.hasAttribute('data-hhr-diagnosis-empty')).toBe(false);
  expect([document.querySelector('#diagnosisEntrySection').dataset.hhrReading, document.getElementById('diagnosisEntry').dataset.hhrReading]).toEqual(['diagnosis','diagnosis']);
  // Two sentences in two elements are not one message.
  document.querySelector('#gyneco p').insertAdjacentHTML('afterend','<p>Solicitar acceso</p>');
  reader.refresh(main,true);
  expect(document.getElementById('gyneco').hasAttribute('data-hhr-reading')).toBe(false);
  // Outside the compact view no section is a status line.
  reader.refresh(main,false);
  expect(main.querySelector('[data-hhr-reading="status-card"],[data-hhr-reading="status-message"],[data-hhr-empty-request]')).toBeNull();
  density.clear(); reader.clear();
});

it('marca quién validó el tratamiento de Fármacos solo con su forma exacta', () => {
  const line = value => '<div class="MuiBox-root"><span class="MuiTypography-root MuiTypography-caption">Medico Validador:</span>' +
    '<span class="MuiTypography-root MuiTypography-caption">' + value + '</span></div>';
  const table = '<table><thead><tr><th>Indication</th></tr></thead><tbody><tr><td>Preparación</td></tr></tbody></table>';
  document.body.innerHTML = '<main><section id="medicationEntrySection"><section id="dilutionEntrySection">' +
    makeCard('medicationEntry','Fármacos','').replace('<p></p>', line('') + table) + '</section></section></main>';
  const main = document.querySelector('main'), reader = globalThis.HhrFichaReadingSurfaces.create();
  const validator = () => main.querySelector('#medicationEntry .MuiCardContent-root > .MuiBox-root');
  reader.refresh(main,true);
  expect(validator().dataset.hhrReading).toBe('order-validator');
  validator().outerHTML = line('Tomás Ejemplo 15-04-2026');
  reader.refresh(main,true);
  expect(validator().dataset.hhrReading).toBe('order-validator');
  // Another label, a control or a third piece is not that line.
  for (const change of [el => { el.firstElementChild.textContent = 'Observación:'; }, el => el.append(document.createElement('button')),
    el => el.lastElementChild.append(document.createElement('b')), el => el.append('texto suelto')]) {
    validator().outerHTML = line('');
    change(validator());
    reader.refresh(main,true);
    expect(validator().hasAttribute('data-hhr-reading')).toBe(false);
  }
  validator().outerHTML = line('');
  reader.refresh(main,true);
  // Outside the compact view the line is Eloísa's again.
  reader.refresh(main,false);
  expect(validator().hasAttribute('data-hhr-reading')).toBe(false);
  reader.clear();
});

it('una tarjeta con su tabla conserva su tipo aunque contenga una sección vacía', () => {
  // A nursing screen can draw a table and an empty section inside one Box, without a card of its own.
  document.body.innerHTML = '<main><div class="MuiGrid-item" id="nurse"><p class="MuiTypography-root">Indicaciones libres</p>' +
    '<table><thead><tr><th>Indicación</th><th>Acciones</th></tr></thead><tbody><tr><td>Curación de prueba</td><td><button>Ver</button></td></tr></tbody></table>' +
    makeCard('ram','RAM','No presenta RAM registradas') + '</div></main>';
  const main = document.querySelector('main'), reader = globalThis.HhrFichaReadingSurfaces.create();
  reader.refresh(main,true);
  expect([document.getElementById('nurse').dataset.hhrReading, document.getElementById('ram').dataset.hhrReading]).toEqual(['orders','status-card']);
  reader.clear();
});

it('reconoce Examen Físico Enfermera y Balance Hídrico con registros en Compacto y limpia marcas en Eloísa original (DEC-071)', () => {
  document.body.innerHTML = '<main>' +
    '<div class="MuiCard-root" id="nurse-exam"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content">' +
      '<span class="MuiCardHeader-title">Examen Físico Enfermera</span></div></div>' +
      '<div class="MuiCardContent-root"><div class="MuiTableContainer-root"><table>' +
      '<thead><tr><th>Detalle</th><th>Fecha realización</th><th>Acciones</th></tr></thead>' +
      '<tbody><tr><td><p>Examen fisico segmentario (cuidados)</p><p><strong>Examen general:</strong> Hallazgo sintético de ejemplo.</p></td>' +
      '<td>7 horas</td><td><button class="MuiIconButton-root" aria-label="Responder"></button><button class="MuiIconButton-root" aria-label="Historial"></button></td></tr></tbody>' +
      '</table></div></div></div>' +
    '<section id="inputOutputHydricBalanceEntrySection"><div class="MuiCard-root" id="inputOutputHydricBalanceEntry">' +
      '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Balance Hídrico</span></div></div>' +
      '<div class="MuiCardContent-root"><div class="MuiStack-root"><button type="submit">Filtrar</button></div>' +
      '<div class="MuiTableContainer-root"><table>' +
      '<thead><tr><th>Fecha/hora registro</th><th>Item</th><th>Observaciones</th><th>Ingreso</th><th>Egreso</th><th>Funcionario</th><th>Acciones</th></tr></thead>' +
      '<tbody>' +
        '<tr><td>02-12-2026 16:30:00</td><td>Diuresis</td><td>Registro sintético</td><td>0</td><td>-600</td><td>Profesional Ejemplo</td>' +
        '<td><button class="MuiIconButton-root" aria-label="Editar"></button></td></tr>' +
        '<tr><td><div class="MuiStack-root"><p>28-12-2026</p><p>22:47:19</p></div></td><td>Diuresis</td><td>Dos líneas</td><td>0</td><td>-250</td><td>Profesional Ejemplo</td>' +
        '<td><button class="MuiIconButton-root" aria-label="Editar"></button></td></tr>' +
        '<tr><td>8/12/2026<br>9:05:39</td><td>Suero</td><td>Con salto</td><td>500</td><td>0</td><td>Profesional Ejemplo</td>' +
        '<td><button class="MuiIconButton-root" aria-label="Editar"></button></td></tr>' +
        '<tr><td>28-12-2026 22:47:19 (nota)</td><td>Otro</td><td>Texto extra</td><td>0</td><td>0</td><td>Profesional Ejemplo</td>' +
        '<td><button class="MuiIconButton-root" aria-label="Editar"></button></td></tr>' +
        '<tr><td></td><td></td><td>Total Ingresos y egresos</td><td>0</td><td>-600</td><td>Balance Neto</td><td>-600</td></tr>' +
      '</tbody></table></div></div></div></section></main>';
  const main = document.querySelector('main'), reader = globalThis.HhrFichaReadingSurfaces.create();
  reader.refresh(main, true);

  const exam = document.getElementById('nurse-exam');
  expect(exam.dataset.hhrReading).toBe('physical-exam');
  expect(exam.querySelector('thead th:nth-child(3)').hasAttribute('data-hhr-actions-heading')).toBe(true);
  expect(exam.querySelector('tbody td:nth-child(2)').hasAttribute('data-hhr-exam-date')).toBe(true);

  const balance = document.getElementById('inputOutputHydricBalanceEntrySection');
  expect(balance.querySelector('thead th:nth-child(1)').hasAttribute('data-hhr-balance-date')).toBe(true);
  expect(balance.querySelector('thead th:nth-child(4)').hasAttribute('data-hhr-balance-num')).toBe(true);
  expect(balance.querySelector('thead th:nth-child(5)').hasAttribute('data-hhr-balance-num')).toBe(true);
  expect(balance.querySelector('thead th:nth-child(7)').hasAttribute('data-hhr-actions-heading')).toBe(true);
  const [dataRow, stackedRow, brRow, extraRow, totalRow] = balance.querySelector('tbody').rows;
  // DEC-184: Balance hídrico omite segundos en texto plano, apilado o con <br>, sin ocultar texto extra.
  expect(dataRow.cells[0].getAttribute('data-hhr-balance-stamp')).toBe('02-12-2026 16:30');
  expect(stackedRow.cells[0].getAttribute('data-hhr-balance-stamp')).toBe('28-12-2026 22:47');
  expect(brRow.cells[0].getAttribute('data-hhr-balance-stamp')).toBe('08-12-2026 09:05');
  expect(extraRow.cells[0].hasAttribute('data-hhr-balance-stamp')).toBe(false);
  expect(dataRow.cells[5].hasAttribute('data-hhr-balance-staff')).toBe(true);
  expect(totalRow.hasAttribute('data-hhr-balance-total')).toBe(true);
  expect(totalRow.cells[6].hasAttribute('data-hhr-balance-net')).toBe(true);

  dataRow.cells[2].textContent = 'Total ingresos y egresos';
  totalRow.cells[2].colSpan = 3;
  totalRow.deleteCell(0);
  totalRow.deleteCell(0);
  reader.refresh(main, true);
  expect(dataRow.hasAttribute('data-hhr-balance-total')).toBe(false);
  expect([...totalRow.querySelectorAll('[data-hhr-balance-num]')].map(cell => cell.textContent)).toEqual(['0', '-600']);
  expect(totalRow.querySelector('[data-hhr-balance-label]').textContent).toBe('Balance Neto');
  expect(totalRow.querySelector('[data-hhr-balance-net]').textContent).toBe('-600');

  // Reversibilidad total al volver a Eloísa original.
  reader.refresh(main, false);
  expect(exam.hasAttribute('data-hhr-reading')).toBe(false);
  expect(exam.querySelector('[data-hhr-exam-date], [data-hhr-actions-heading]')).toBeNull();
  expect(balance.querySelector('[data-hhr-balance-total], [data-hhr-balance-net], [data-hhr-balance-num], [data-hhr-balance-stamp], [data-hhr-actions-heading]')).toBeNull();
  reader.clear();
});
