// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-ficha-care-plan.js';

const tool = (icon, name = '') => `<button class="MuiIconButton-root"><svg data-testid="${icon}"${name ? ` aria-label="${name}"` : ''}></svg></button>`;
const tools = (extra = '') => `<div class="MuiBox-root"><div class="MuiCollapse-root"><div class="MuiStack-root">
  ${tool('AccessTimeRoundedIcon', 'Planificación estandar')}${tool('TouchAppIcon', 'Planificación única')}${tool('MoreVertIcon')}${extra}</div></div></div>`;
const card = ({heading = 'Indicación', body = '<tr><td><p>Indicación de prueba</p></td><td></td></tr>', bar = tools()} = {}) => `<div class="MuiCard-root">
  <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Programación de prueba</span></div>${bar}
  <div class="MuiCardContent-root"><div class="MuiTableContainer-root"><table><thead><tr><th><p>${heading}</p><button>Ir a Hoy</button></th><th></th></tr></thead>
    <tbody>${body}</tbody><tfoot><tr><td></td></tr></tfoot></table></div></div></div>`;
const emptyBody = '<tr><td colspan="3"><p>No se registra un plan de tratamiento.</p></td></tr>';
const mount = html => { document.body.innerHTML = `<main><div class="MuiStack-root" id="view">${html}</div></main>`; return document.querySelector('main'); };
const marks = selector => [...document.querySelectorAll(selector)].map(element => element.getAttribute('data-hhr-plan'));
const titles = () => [...document.querySelectorAll('.MuiCard-root')].map(element => [...element.querySelectorAll('.MuiBox-root button')].map(button => button.getAttribute('title')));
const shiftGrid = (days = [
    ['Ayer (31/12/2026)', ['19:00','08:00 p. m.','23:00']],
    ['Hoy (1/1/2027)', ['12:00 a. m.','07:59','08:00','19:59','20:00']],
    ['Mañana (2/1/2027)', ['07:00','20:00']],
    ['Dom (3/1/2027)', ['08:00']],
]) => {
  const head = days.map(([label, hours]) => `<div class="MuiBox-root"><div><span>${label}</span></div>
    <div class="MuiStack-root">${hours.map(t => `<div><span>${t}</span></div>`).join('')}</div></div>`).join('');
  const slots = days.flatMap(([,hours]) => hours).map((_,i) => `<div class="MuiStack-root"><button>${i}</button></div>`).join('');
  const row = `<tr><td>Prueba</td><td><div class="MuiBox-root">${slots}</div></td></tr>`;
  return card({body:row + row}).replace('<th></th>', `<th><div class="MuiStack-root">${head}</div></th>`);
};
let plan;
beforeEach(() => { plan = globalThis.HhrFichaCarePlan.create(); });
afterEach(() => { plan?.clear(); vi.useRealTimers(); });

it('marca la vista, las tarjetas de programación, sus herramientas y la tabla sin plan', () => {
  const main = mount(card() + card({body:emptyBody}));
  plan.refresh(main);
  expect(document.querySelector('#view').getAttribute('data-hhr-plan')).toBe('view');
  expect(marks('.MuiCard-root')).toEqual(['card', 'card']);
  expect(marks('.MuiCard-root > .MuiBox-root')).toEqual(['tools', 'tools']);
  expect([...document.querySelectorAll('table')].map(table => table.hasAttribute('data-hhr-plan-empty'))).toEqual([false, true]);
  // The native buttons keep Eloísa's names on their icons; DEC-149 promotes «Libre» beside «Estándar» and tucks «Única» into ⋮.
  const visibleButtons = [...document.querySelector('.MuiCard-root > .MuiBox-root').querySelectorAll('button:not([data-hhr-plan-tucked])')];
  const nativeButtons = [...document.querySelector('.MuiCard-root > .MuiBox-root').querySelectorAll('button:not([data-hhr-plan-ui])')];
  expect(visibleButtons.map(button => button.getAttribute('data-hhr-plan-caption'))).toEqual(['Estándar', 'Libre', null]);
  expect(nativeButtons.map(button => button.getAttribute('data-hhr-plan-caption'))).toEqual(['Estándar', 'Única', null]);
  expect(nativeButtons[1].getAttribute('data-hhr-plan-tucked')).toBe('unique');
  expect(nativeButtons[0].parentElement.hasAttribute('data-hhr-plan-planning')).toBe(true);
  expect(nativeButtons.map(button => button.getAttribute('title'))).toEqual(['Planificación estandar', 'Planificación única', 'Más opciones']);
  expect(nativeButtons.map(button => button.getAttribute('aria-label'))).toEqual([null, null, null]);
  expect(document.querySelector('thead button').hasAttribute('title')).toBe(false);
});

it('no toca una tarjeta que no es de programación ni una dentro de un diálogo', () => {
  const main = mount(card({heading:'Prestación'}) + `<div role="dialog">${card()}</div>` + '<div class="MuiCard-root"><div class="MuiCardHeader-root"></div><div class="MuiCardContent-root"><p>Otra tarjeta</p></div></div>');
  plan.refresh(main);
  expect(document.querySelectorAll('[data-hhr-plan],[data-hhr-plan-caption],[data-hhr-plan-empty],[title]')).toHaveLength(0);
});

it('deja las herramientas en su fila cuando no son solo botones de icono o hay otro bloque', () => {
  const main = mount(card({bar:tools('<input type="text">')}) + card({bar:tools('<button class="MuiButton-root">Planificar</button>')}) +
    card({bar:tools() + '<div class="MuiAlert-root">Aviso</div>'}) + card({bar:''}));
  plan.refresh(main);
  expect(marks('.MuiCard-root')).toEqual(['card', 'card', 'card', 'card']);
  expect(document.querySelectorAll('[data-hhr-plan="tools"],[data-hhr-plan-caption],[title]')).toHaveLength(0);
});

const filter = '<div class="MuiBox-root" id="filter"><label><input type="checkbox"> Mostrar todos los ocultos</label></div>';
it('marca la vista solo si contiene tarjetas de programación y, como mucho, su interruptor', () => {
  let main = mount(filter + card() + card());
  plan.refresh(main);
  expect(document.querySelector('#view').getAttribute('data-hhr-plan')).toBe('view');
  expect(document.querySelector('#filter').getAttribute('data-hhr-plan')).toBe('filter');
  // Anything else in the stack: each card is compacted, the stack and that block are left alone.
  for (const other of [`<div class="MuiBox-root">${card()}</div>`, card({heading:'Prestación'}), '<div class="MuiAlert-root">Aviso</div>',
    '<div class="MuiBox-root"><label><input type="checkbox"> Uno</label><button>Otro</button></div>', '<div class="MuiBox-root"><input type="text"></div>']) {
    plan.clear();
    main = mount(filter + card() + other);
    plan.refresh(main);
    expect(document.querySelector('#view > .MuiCard-root').getAttribute('data-hhr-plan')).toBe('card');
    expect(document.querySelectorAll('[data-hhr-plan="view"],[data-hhr-plan="filter"]')).toHaveLength(0);
  }
});

it('lee solo lo que está a la vista y no inventa nombres', () => {
  const long = 'Planificación con un nombre demasiado largo para caber';
  const main = mount(`<div hidden>${card()}</div><div aria-hidden="true">${card()}</div>` +
    card({bar:`<div class="MuiBox-root">${tool('AccessTimeRoundedIcon', long)}${tool('HelpIcon')}<button class="MuiIconButton-root" aria-label="Planificación única"><svg></svg></button></div>`,
      body:'<tr><td><p>Una sola celda, sin unir columnas</p></td></tr>'}));
  plan.refresh(main);
  expect(marks('.MuiCard-root')).toEqual([null, null, 'card']);
  const buttons = [...document.querySelectorAll('[data-hhr-plan="tools"] button')];
  // A long name stays on hover. An icon without a name that is not the menu gets none. A button with
  // an accessible name of its own shows it, and is not described a second time.
  expect(buttons.map(button => [button.getAttribute('data-hhr-plan-caption'), button.getAttribute('title')]))
    .toEqual([[null, long], [null, null], ['Única', null]]);
  expect(document.querySelector('[data-hhr-plan-empty]')).toBeNull();
});

it('respeta el título propio de un botón y retira solo los suyos', () => {
  const main = mount(card());
  const [first, second] = main.querySelectorAll('.MuiBox-root button');
  first.title = 'Ayuda nativa';
  plan.refresh(main);
  plan.refresh(main);
  const nativeTitles = () => [...document.querySelectorAll('.MuiCard-root')].map(element =>
    [...element.querySelectorAll('.MuiBox-root button:not([data-hhr-plan-ui])')].map(button => button.getAttribute('title')));
  expect(nativeTitles()).toEqual([['Ayuda nativa', 'Planificación única', 'Más opciones']]);
  // Eloísa renames a tool: the hint follows and «Libre» withdraws automatically.
  second.querySelector('svg').setAttribute('aria-label', 'Planificación puntual');
  plan.refresh(main);
  expect(second.title).toBe('Planificación puntual');
  expect(second.getAttribute('data-hhr-plan-caption')).toBe('Planificación puntual');
  expect(second.hasAttribute('data-hhr-plan-tucked')).toBe(false);
  expect(document.querySelector('[data-hhr-plan-ui="free"]')).toBeNull();
  // The table gains a plan, then the view closes.
  main.querySelector('th p').textContent = 'Prestación';
  plan.refresh(main);
  expect(titles()).toEqual([['Ayuda nativa', null, null]]);
  expect(document.querySelectorAll('[data-hhr-plan],[data-hhr-plan-caption]')).toHaveLength(0);
  main.querySelector('th p').textContent = 'Indicación';
  plan.refresh(main);
  expect(marks('.MuiCard-root')).toEqual(['card']);
  plan.clear();
  expect(titles()).toEqual([['Ayuda nativa', null, null]]);
  expect(document.querySelectorAll('[data-hhr-plan],[data-hhr-plan-caption],[data-hhr-plan-empty],[data-hhr-plan-ui]')).toHaveLength(0);
});

it('dibuja como icono los interruptores de una tarjeta y deja el de la vista como nota', () => {
  const header = label => `<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Programación de procedimientos</span>
    <div class="MuiCardHeader-action"><label><input type="checkbox"> ${label}</label></div></div>`;
  const withSwitch = label => card().replace(/<div class="MuiCardHeader-root">[\s\S]*?<\/div>/, header(label));
  const main = mount(filter + withSwitch('Mostrar Suspendidos') + withSwitch('Mostrar realizados, no realizados, archivados y suspendidos'));
  plan.refresh(main);
  const labels = [...document.querySelectorAll('.MuiCardHeader-action label')];
  expect(labels.map(label => [label.getAttribute('data-hhr-plan-filter'), label.title]))
    .toEqual([['suspended', 'Mostrar Suspendidos'], ['hidden', 'Mostrar realizados, no realizados, archivados y suspendidos']]);
  expect(document.querySelector('#filter label').getAttribute('data-hhr-plan-filter')).toBe('all');
  plan.clear();
  expect(document.querySelectorAll('[data-hhr-plan-filter]')).toHaveLength(0);
  expect(labels.map(label => label.hasAttribute('title'))).toEqual([false, false]);
});

it('reconoce Programación de procedimientos, que deja vacía su primera columna', () => {
  // On the page its first heading is an empty cell, without «Ir a Hoy» (read 27-11-2026).
  const main = mount(card().replace('Programación de prueba', 'Programación de procedimientos').replace(/<th><p>Indicación<\/p><button>Ir a Hoy<\/button><\/th>/, '<th></th>'));
  plan.refresh(main);
  expect(marks('.MuiCard-root')).toEqual(['card']);
});

it('reconoce la columna de selección de la ficha de Gestión de cuidados y solo esa', () => {
  // On the page each table but Procedimientos opens with a checkbox in its heading and in each row (read 27-11-2026).
  const box = tag => `<${tag}><span class="MuiCheckbox-root"><input type="checkbox"></span></${tag}>`;
  const select = html => html.replace('<thead><tr>', '<thead><tr>' + box('th')).replace(/<tbody><tr>/, '<tbody><tr>' + box('td'));
  const main = mount(select(card()) + select(card().replace('Indicación</p>', 'Prestación</p>')) + card());
  plan.refresh(main);
  expect(marks('.MuiCard-root')).toEqual(['card', null, 'card']);
  expect([...document.querySelectorAll('table')].map(table => table.hasAttribute('data-hhr-plan-select'))).toEqual([true, false, false]);
  // A first column with words, or with more than a checkbox, is not a column of selection.
  for (const first of ['<th>Sel <input type="checkbox"></th>', '<th><input type="checkbox"><button>Todo</button></th>']) {
    plan.clear();
    plan.refresh(mount(card().replace('<thead><tr>', '<thead><tr>' + first)));
    expect(marks('.MuiCard-root')).toEqual([null]);
  }
  plan.clear();
  expect(document.querySelectorAll('[data-hhr-plan-select]')).toHaveLength(0);
});

it('no escribe en la página cuando nada cambió', async () => {
  const main = mount(card() + card({body:emptyBody}));
  plan.refresh(main);
  const records = [];
  const observer = new MutationObserver(list => records.push(...list));
  observer.observe(document.body, {subtree:true, attributes:true, childList:true, characterData:true});
  plan.refresh(main);
  await Promise.resolve();
  observer.disconnect();
  expect(records).toHaveLength(0);
});

it('acorta días de un dígito, reparte proporcionalmente los días y limpia sus variables al apagar', () => {
  const head = `<div class="MuiStack-root"><div class="MuiBox-root"><div><span>Ayer (1/12/2026)</span></div>` +
    `<div class="MuiStack-root"><div><span>10:00 p. m.</span></div></div></div>` +
    `<div class="MuiBox-root"><div><span>Hoy (2/12/2026)</span></div>` +
    `<div class="MuiStack-root"><div><span>07:00 a. m.</span></div><div><span>10:00 a. m.</span></div></div></div></div>`;
  const row = `<tr><td><p>Indicación</p></td><td><div class="MuiBox-root">` +
    `<div class="MuiStack-root"></div><div class="MuiStack-root"></div><div class="MuiStack-root"></div></div></td></tr>`;
  const main = mount(card({body:row}).replace('<th></th>', `<th>${head}</th>`));
  plan.refresh(main);
  const days = [...main.querySelectorAll('[data-hhr-plan-day]')];
  expect(days.map(day => [day.getAttribute('data-hhr-plan-day'), day.style.getPropertyValue('--hhr-plan-day-hours')]))
    .toEqual([['1', '1'], ['2', '2']]);
  expect([...main.querySelectorAll('[data-hhr-plan-day-label]')].map(el => el.getAttribute('data-hhr-plan-day-label')))
    .toEqual(['Ayer 01/12', 'Hoy 02/12']);
  expect(main.querySelector('[data-hhr-plan-indication="head"]')).not.toBeNull();
  expect(main.querySelector('[data-hhr-plan-indication="cell"]')).not.toBeNull();
  expect(main.querySelector('[data-hhr-plan-slots]')).not.toBeNull();
  plan.clear();
  expect(days.map(day => day.style.getPropertyValue('--hhr-plan-day-hours'))).toEqual(['', '']);
  expect(main.querySelectorAll('[data-hhr-plan-indication],[data-hhr-plan-slots],[data-hhr-plan-day-label]')).toHaveLength(0);
});

it('reconoce cuadros de detalle de hora programada (Dialog y Popover) y limpia sus marcas (DEC-062)', () => {
  const main = mount(card());
  document.body.insertAdjacentHTML('beforeend', `
    <div class="MuiDialog-root"><div class="MuiDialog-paper" id="detail-dlg">
      <div class="MuiDialogTitle-root"><div class="MuiStack-root">
        <div class="MuiBox-root"><h2>Indicación de prueba</h2><p>22:00 02-12-2026</p></div>
        <div class="MuiStack-root">
          <button class="MuiIconButton-root"><svg data-testid="EditIcon"></svg></button>
          <button class="MuiIconButton-root"><svg data-testid="DeleteIcon"></svg></button>
          <button class="MuiIconButton-root"><svg data-testid="MoreVertIcon"></svg></button>
          <button class="MuiIconButton-root"><svg data-testid="CloseIcon"></svg></button>
        </div></div></div>
      <div class="MuiDialogContent-root"><div class="MuiStack-root">
        <div class="MuiStack-root"><svg data-testid="AccessTimeIcon"></svg><div><p>mar., 1 de diciembre, 10:00 p. m. - Permanente</p><p>Cada 12 horas</p></div></div>
        <div class="MuiStack-root"><svg data-testid="PersonIcon"></svg><div><p>Profesional de prueba</p></div></div>
      </div></div></div></div>
    <div class="MuiPopover-root"><div class="MuiPopover-paper" id="detail-pop">
      <div class="MuiBox-root"><p>Otra indicación</p><p>07:00 01-12-2026</p>
        <button class="MuiIconButton-root"><svg data-testid="CloseIcon"></svg></button></div>
      <div class="MuiBox-root"><div class="MuiStack-root"><svg data-testid="AccessTimeIcon"></svg><p>Cada 24 horas</p></div></div>
    </div></div>`);
  plan.refresh(main);
  const dlg = document.getElementById('detail-dlg');
  const pop = document.getElementById('detail-pop');
  expect(dlg.getAttribute('data-hhr-plan-dialog')).toBe('detail');
  expect(dlg.closest('.MuiDialog-root').hasAttribute('data-hhr-plan-backdrop')).toBe(true);
  expect(dlg.querySelector('[data-hhr-plan-detail="title"]').textContent).toBe('Indicación de prueba');
  expect(dlg.querySelector('[data-hhr-plan-detail="subtitle"]').textContent).toBe('22:00 02-12-2026');
  expect([...dlg.querySelectorAll('[data-hhr-plan-detail="action"]')].map(btn => btn.getAttribute('data-hhr-plan-detail-role')))
    .toEqual(['edit', 'delete', 'more', 'close']);
  expect(dlg.querySelectorAll('[data-hhr-plan-detail="row"]')).toHaveLength(2);
  expect(dlg.querySelectorAll('[data-hhr-plan-detail="primary"]')).toHaveLength(2);
  expect(dlg.querySelectorAll('[data-hhr-plan-detail="secondary"]')).toHaveLength(1);
  expect(pop.getAttribute('data-hhr-plan-dialog')).toBe('detail');
  plan.clear();
  expect(document.querySelectorAll('[data-hhr-plan-dialog],[data-hhr-plan-detail],[data-hhr-plan-backdrop]')).toHaveLength(0);
});

it('estiliza diálogos secundarios, menús y listas del Plan sin tocar diálogos ajenos', () => {
  const main = mount(card());
  document.body.insertAdjacentHTML('beforeend', `
    <div class="MuiDialog-root"><div class="MuiDialog-paper" id="series">
      <h2 class="MuiDialogTitle-root">Eliminar programación</h2>
      <div class="MuiDialogContent-root"><form><input type="radio" name="s" checked>
        <div class="MuiBox-root"><button class="MuiButton-root">CANCELAR</button><button type="submit" class="MuiButton-root">ELIMINAR</button></div>
      </form></div></div></div>
    <div class="MuiDialog-root"><div class="MuiDialog-paper" id="confirm">
      <h2 class="MuiDialogTitle-root">¿Eliminar planificación?</h2>
      <div class="MuiDialogActions-root"><button class="MuiButton-root">Cancelar</button><button class="MuiButton-root">Eliminar</button></div>
    </div></div>
    <div class="MuiDialog-root"><div class="MuiDialog-paper" id="foreign-evo">
      <h2 id="form-dialog-title" class="MuiDialogTitle-root">Evolución</h2><textarea></textarea></div></div>
    <div class="MuiDialog-root"><div class="MuiDialog-paper" id="foreign-sig">
      <div class="MuiStack-root"><h6 class="MuiTypography-root">Confirmar firma</h6></div><div class="MuiDialogContent-root"><p>Resumen</p></div></div></div>
    <div class="MuiPopover-paper" id="menu"><ul role="menu"><li role="menuitem">Ejecutar</li><li role="menuitem">Omitir</li></ul></div>
    <div class="MuiPopover-paper" id="list"><ul role="listbox"><li role="option">Cada 8 horas</li></ul></div>
    <div class="MuiPopover-paper" id="picker"><div class="MuiDateCalendar-root"><p>Diciembre</p></div></div>`);
  plan.refresh(main);
  expect(document.getElementById('series').getAttribute('data-hhr-plan-dialog')).toBe('form');
  expect(document.querySelector('#series [data-hhr-plan-danger]').getAttribute('data-hhr-plan-words')).toBe('Eliminar');
  expect(document.getElementById('confirm').hasAttribute('data-hhr-plan-confirm')).toBe(true);
  expect(document.getElementById('confirm').hasAttribute('data-hhr-plan-dialog')).toBe(false);
  expect(document.getElementById('foreign-evo').hasAttribute('data-hhr-plan-dialog')).toBe(false);
  expect(document.getElementById('foreign-sig').hasAttribute('data-hhr-plan-dialog')).toBe(false);
  expect(document.getElementById('menu').getAttribute('data-hhr-plan-menu')).toBe('menu');
  expect(document.getElementById('list').getAttribute('data-hhr-plan-menu')).toBe('list');
  expect(document.getElementById('picker').hasAttribute('data-hhr-plan-dialog')).toBe(false);
  expect(document.getElementById('picker').hasAttribute('data-hhr-plan-menu')).toBe(false);
});

it('resalta la columna de la hora actual en Pacific/Easter, avanza al cambio de hora y limpia al salir (DEC-080)', () => {
  // 2026-12-02T15:30:00Z = 10:30 en Pacific/Easter (verano UTC-5).
  vi.useFakeTimers({ now: Date.parse('2026-12-02T15:30:00Z') });
  const head = `<div class="MuiStack-root">` +
    `<div class="MuiBox-root"><div><span>Ayer (1/12/2026)</span></div>` +
    `<div class="MuiStack-root"><div><span>10:00 a. m.</span></div></div></div>` +
    `<div class="MuiBox-root"><div><span>Hoy (2/12/2026)</span></div>` +
    `<div class="MuiStack-root"><div><span>09:00 a. m.</span></div><div><span>10:00 a. m.</span></div><div><span>11:00 a. m.</span></div></div></div>` +
    `</div>`;
  const row = label => `<tr><td><p>${label}</p></td><td><div class="MuiBox-root">` +
    `<div class="MuiStack-root"></div><div class="MuiStack-root"></div><div class="MuiStack-root"></div><div class="MuiStack-root"></div>` +
    `</div></td></tr>`;
  const main = mount(card({ body: row('Fármaco A') + row('Fármaco B') }).replace('<th></th>', `<th>${head}</th>`));
  plan.refresh(main);

  // Solo la columna 10:00 de Hoy (índice 2) recibe la marca de hora actual en cabecera y ambas filas.
  const hours = [...main.querySelectorAll('[data-hhr-plan-hour]')];
  expect(hours.map(el => el.getAttribute('data-hhr-plan-now'))).toEqual([null, null, 'head', null]);
  const rows = [...main.querySelectorAll('tbody tr')];
  for (const tr of rows) {
    expect([...tr.querySelectorAll('[data-hhr-plan-slot]')].map(el => el.getAttribute('data-hhr-plan-now')))
      .toEqual([null, null, 'slot', null]);
  }

  // Al cruzar a las 11:00 (31 min después), la marca se desplaza sola a la columna 11:00 (índice 3).
  vi.advanceTimersByTime(31 * 60_000);
  expect(hours.map(el => el.getAttribute('data-hhr-plan-now'))).toEqual([null, null, null, 'head']);
  for (const tr of rows) {
    expect([...tr.querySelectorAll('[data-hhr-plan-slot]')].map(el => el.getAttribute('data-hhr-plan-now')))
      .toEqual([null, null, null, 'slot']);
  }

  // Al apagar (Eloísa original) se retiran todas las marcas.
  plan.clear();
  expect(main.querySelectorAll('[data-hhr-plan-now]')).toHaveLength(0);
});

it('conserva la noche al cruzar el año, alinea dos grillas y cambia el turno a las 08 y 20 de Rapa Nui', () => {
  vi.useFakeTimers({now:Date.parse('2027-01-01T12:59:30Z')});
  const main = mount(shiftGrid() + shiftGrid().replace('de prueba','de medicamentos'));
  const original = main.innerHTML;
  const check = expected => {
    for (const grid of main.querySelectorAll('table')) {
      expect(grid.querySelectorAll('[data-hhr-plan-hour]:not([data-hhr-plan-outside])')).toHaveLength(expected.length);
      for (const row of grid.tBodies[0].rows) {
        const slots = [...row.querySelectorAll('[data-hhr-plan-slot]:not([data-hhr-plan-outside])')];
        expect(slots.map(el => Number(el.textContent))).toEqual(expected);
      }
    }
  };
  plan.refresh(main);
  plan.refresh(main);
  expect(main.querySelectorAll('.hhr-shift-bar')).toHaveLength(1);
  expect(main.querySelector('[data-range="tomorrow"]').getAttribute('aria-pressed')).toBe('true');
  check([1,2,3,4,5,6,7,8,9]);
  main.querySelector('[data-range="shift"]').click();
  check([1,2,3,4]);
  vi.advanceTimersByTime(32000);
  expect(main.querySelector('.hhr-shift-bar strong').textContent).toContain('08:00–20:00');
  check([5,6]);
  vi.setSystemTime(new Date('2027-01-02T01:00:00Z'));
  plan.refresh(main);
  check([7,8]);
  main.querySelector('[data-range="all"]').click();
  check([0,1,2,3,4,5,6,7,8,9,10]);
  plan.clear();
  expect(main.querySelector('.hhr-shift-bar,[data-hhr-plan-shift],[data-hhr-plan-outside]')).toBeNull();
  expect(main.textContent).toBe(new DOMParser().parseFromString(original,'text/html').body.textContent);
});

it('no recorta fechas ilegibles, páginas fuera de turno ni una grilla incompleta', () => {
  vi.useFakeTimers({now:Date.parse('2027-01-01T13:00:00Z')});
  const main = mount(shiftGrid().replace('31/12/2026','31/11/2026'));
  plan.refresh(main);
  expect(main.querySelector('[data-hhr-plan-outside]')).toBeNull();
  main.firstChild.innerHTML = shiftGrid();
  vi.setSystemTime(new Date('2027-01-15T13:00:00Z'));
  plan.refresh(main);
  expect(main.querySelector('[data-hhr-plan-range-note]').dataset.hhrPlanRangeNote).toBe('Página fuera del rango');
  expect(main.querySelector('[data-hhr-plan-outside]')).toBeNull();
  main.querySelector('tbody button').parentElement.remove();
  plan.refresh(main);
  expect(main.querySelector('.hhr-shift-bar,[data-hhr-plan-outside]')).toBeNull();
});

it('distingue una indicación sin horas de una página vacía o incompleta en ambas fichas', () => {
  const single = card({body:'<tr><td>Prueba</td><td><div class="MuiBox-root"></div></td></tr>'})
    .replace('<th></th>', '<th><div class="MuiStack-root"></div></th>');
  const nurse = single.replace('<tr><th>', '<tr><th><input type="checkbox"></th><th>')
    .replace('<tr><td>', '<tr><td><input type="checkbox"></td><td>');
  const main = mount(single + nurse + card({body:emptyBody}) + single.replace('MuiBox-root"></div>', 'MuiBox-root"><button></button></div>'));
  plan.refresh(main);
  expect(main.querySelectorAll('[data-hhr-plan-no-hours]')).toHaveLength(2);
  expect(main.querySelectorAll('[data-hhr-plan-empty]')).toHaveLength(1);
  main.querySelector('[data-hhr-plan-no-hours] > div').append(document.createElement('span'));
  plan.refresh(main);
  expect(main.querySelectorAll('[data-hhr-plan-no-hours]')).toHaveLength(1);
  plan.clear();
  expect(main.querySelector('[data-hhr-plan-no-hours]')).toBeNull();
});

it('orienta al cambiar la cobertura de una misma página de cuidados sin activar sus controles', () => {
  vi.useFakeTimers({now:Date.parse('2027-01-01T13:00:00Z')});
  const main = mount(shiftGrid().replace('19:59','07:15')
    .replace('08:00</span>', '06:00</span>').replace('</button></th>',
      '</button><button><svg></svg></button><div>7 / 14</div><button title="Avanzar"><svg></svg></button></th>'));
  const arrows = main.querySelectorAll('thead button');
  const note = () => main.querySelector('.MuiCardHeader-title').dataset.hhrPlanRangeNote;
  plan.refresh(main);
  plan.refresh(main);
  expect(arrows[1].title).toBe('Página anterior');
  expect(arrows[2].title).toBe('Avanzar');
  expect(note()).toBe('Turno no visible · Revisa otras páginas');
  main.querySelector('[data-range="shift"]').click();
  expect(note()).toBe('Fuera del turno · Página completa');
  expect(main.querySelector('[data-hhr-plan-outside]')).toBeNull();
  const hour = [...main.querySelectorAll('[data-hhr-plan-hour] span')].find(e => e.textContent === '07:15');
  hour.textContent = '19:00';
  plan.refresh(main);
  expect(note()).toBe('1 de 11 horarios');
  expect(main.querySelectorAll('[data-hhr-plan-slot][data-hhr-plan-shift]')).toHaveLength(2);
  plan.clear();
  expect(arrows[1].title).toBe('');
  expect(arrows[2].title).toBe('Avanzar');
});

const pagedGrid = (days, page) => shiftGrid(days).replace('</button></th>',
  '</button><button><svg></svg></button><p>' + page + '</p><button><svg></svg></button></th>');

it('señala el borde del turno nocturno en las flechas nativas, sin adelantar la página ni mezclar horarios', () => {
  vi.useFakeTimers({now:Date.parse('2027-01-01T02:00:00Z')});
  const day = 'Jue (31/12/2026)', next = 'Vie (1/1/2027)';
  const main = mount(pagedGrid([[day,['19:00','09:00 p. m.','22:00','23:00']],[next,['01:00','03:00','05:00']]], '3 / 6')
    + pagedGrid([[next,['07:00','09:00','10:00']]], '4 / 6'));
  const [a,b] = main.querySelectorAll('.MuiCard-root');
  const note = el => el.querySelector('.MuiCardHeader-title').dataset.hhrPlanRangeNote;
  const arrows = el => [...el.querySelectorAll('thead button')].slice(1);
  const marked = el => [...el.querySelectorAll('[data-hhr-plan-shift-page]')];
  const onClick = vi.fn();
  for (const arrow of [...arrows(a), ...arrows(b)]) arrow.addEventListener('click', onClick);
  plan.refresh(main);
  expect(note(a)).toBe('6 horarios del turno · Revisa pág. 4');
  expect(note(b)).toBe('1 horario del turno · Revisa pág. 3');
  expect(marked(a)).toEqual([arrows(a)[1]]);
  expect(marked(b)).toEqual([arrows(b)[0]]);
  vi.setSystemTime(new Date('2027-01-01T07:00:00Z'));
  main.querySelector('[data-range="shift"]').click();
  expect(note(a)).toBe('6 horarios del turno · Revisa pág. 4');
  expect(a.querySelectorAll('[data-hhr-plan-hour][data-hhr-plan-shift]')).toHaveLength(6);
  expect(b.querySelectorAll('[data-hhr-plan-hour][data-hhr-plan-shift]')).toHaveLength(1);
  main.querySelector('[data-range="all"]').click();
  expect(marked(main)).toHaveLength(0);
  expect(note(a)).toBeUndefined();
  main.querySelector('[data-range="shift"]').click();
  arrows(a)[1].disabled = true;
  arrows(b)[0].setAttribute('aria-disabled','true');
  plan.refresh(main);
  expect(marked(main)).toHaveLength(0);
  expect(onClick).not.toHaveBeenCalled();
  expect(note(a)).toBe('6 de 7 horarios');
  expect(note(b)).toBe('1 de 3 horarios');
});

it('solo orienta hacia páginas disponibles con horas inequívocas y restituye las flechas al salir', () => {
  vi.useFakeTimers({now:Date.parse('2027-01-01T14:00:00Z')});
  const grid = (hours, page) => pagedGrid([['Hoy (1/1/2027)',hours]], page);
  const main = mount(grid(['10:00','12:00'],'2 / 3') + grid(['10:00','12:00'],'1 / 1')
    + grid(['08:00','19:00'],'2 / 3') + grid(['12:00','09:00'],'2 / 3') + grid(['13:00'],'4 / 3'));
  plan.refresh(main);
  expect(main.querySelectorAll('[data-hhr-plan-shift-page]')).toHaveLength(2);
  expect(main.querySelector('[data-hhr-plan-range-note]').dataset.hhrPlanRangeNote).toBe('2 horarios del turno · Revisa págs. 1 y 3');
  plan.clear();
  expect(main.querySelector('[data-hhr-plan-shift-page],[data-hhr-plan-range-note]')).toBeNull();
});
