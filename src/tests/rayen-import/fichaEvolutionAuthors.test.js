// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-evolution-authors.js';

function event(id, title, sub, kind) {
  return `<article id="${id}" class="MuiCard-root"><header class="MuiCardHeader-root">
    <span class="MuiCardHeader-title">${title}</span><span class="MuiCardHeader-subheader">${sub}</span></header>
    <div class="MuiCardContent-root"><p class="MuiTypography-root">${kind}</p><p>Texto de prueba</p></div></article>`;
}
let reader;
const hidden = () => [...document.querySelectorAll('[data-hhr-evolution-filtered="card"]')].map(el => el.id);
const actions = () => [...document.querySelectorAll('.hhr-evo-author')];
beforeEach(() => {
  document.body.innerHTML = '<main><nav role="tablist"><button role="tab" aria-selected="true">Resumen</button>' +
    '<button role="tab" aria-selected="false">Historial</button></nav><section id="evolution"><div class="MuiCardHeader-action"></div>' +
    '<button id="amend">Enmendar</button></section><div data-hhr-history-timeline><div class="MuiBox-root">' +
    event('a','Médico','Ana Ejemplo','Evolución') + event('b','Luis Ejemplo','Enfermera(o)','Evolución') +
    event('rx','Médico','Ana Ejemplo','Fármacos') + event('anon','?','','Evolución') +
    '<article id="unknown" class="MuiCard-root"><p>Otro formato</p></article></div></div></main>';
  vi.spyOn(Element.prototype,'getClientRects').mockReturnValue([{width:100,height:30}]);
  for (const tab of document.querySelectorAll('[role=tab]')) {
    tab.addEventListener('click', () => {
      for (const t of document.querySelectorAll('[role=tab]')) t.setAttribute('aria-selected',String(t===tab));
    });
  }
  reader = globalThis.HhrFichaEvolutionAuthors.create();
  reader.refresh('1');
});
afterEach(() => {reader.clear(); document.body.replaceChildren(); vi.restoreAllMocks();});

it('reúne solo las acciones de la nota de lectura y conserva los botones al montar pautas o un editor', () => {
  const card = document.querySelector('#evolution');
  card.className = 'MuiCard-root';
  card.innerHTML = '<div class="MuiCardHeader-root"><div class="MuiCardHeader-action"></div></div>' +
    '<div class="MuiCardContent-root"><div class="MuiStack-root"><div class="MuiStack-root">' +
    '<div class="MuiBox-root"><span class="MuiTypography-caption">Nota ficticia</span></div></div>' +
    '<div class="MuiStack-root"><div class="MuiStack-root"><button aria-label="Editar evolución"><svg></svg></button>' +
    '</div></div></div></div>';
  const native = card.querySelector('[aria-label="Editar evolución"]');
  const host = native.parentElement;
  const edit = vi.fn();
  native.addEventListener('click',edit);
  native.focus();
  reader.refresh('1');
  expect(card.hasAttribute('data-hhr-evo-toolbar')).toBe(true);
  host.insertAdjacentHTML('beforeend','<span class="hhr-checklist-launcher"><button>Pautas</button></span>');
  reader.refresh('1');
  expect(card.hasAttribute('data-hhr-evo-toolbar')).toBe(true);
  expect(native.parentElement).toBe(host);
  expect(document.activeElement).toBe(native);
  native.click();
  expect(edit).toHaveBeenCalledOnce();
  host.insertAdjacentHTML('beforeend','<button>Firmar nota</button>');
  reader.refresh('1');
  expect(card.hasAttribute('data-hhr-evo-toolbar')).toBe(false);
  host.lastChild.remove();
  card.querySelector('.MuiTypography-caption').setAttribute('contenteditable','true');
  reader.refresh('1');
  expect(card.hasAttribute('data-hhr-evo-toolbar')).toBe(false);
});

it('rotula cada acción con el nombre nativo de su icono y retira sus marcas sin tocar los nombres de Eloísa', () => {
  const card = document.querySelector('#evolution');
  card.className = 'MuiCard-root';
  const toolbar = (header, tools) => {
    card.innerHTML = '<div class="MuiCardHeader-root"><div class="MuiCardHeader-action"><div class="MuiStack-root">' + header + '</div></div></div>' +
      '<div class="MuiCardContent-root"><div class="MuiStack-root"><div class="MuiStack-root">' +
      '<div class="MuiBox-root"><span class="MuiTypography-caption">Nota ficticia</span></div></div>' +
      '<div class="MuiStack-root"><div class="MuiStack-root">' + tools + '</div></div></div></div>';
    reader.refresh('1');
    return [...card.querySelectorAll('button:not(.hhr-evo-entry)')];
  };
  const icon = (testId, name) => '<button><svg data-testid="' + testId + '"' + (name ? ' aria-label="' + name + '"' : '') + '></svg></button>';
  const marks = buttons => buttons.map(button => [button.getAttribute('data-hhr-evo-action'), button.getAttribute('data-hhr-evo-caption')]);

  // As in Eloísa: no name on the buttons, the name on each svg, none on the overflow menu.
  let buttons = toolbar(icon('MoreVertRoundedIcon'), icon('EditNoteRoundedIcon', 'Enmendar') + icon('FormatListBulletedRoundedIcon', 'Ver enmendados'));
  expect(card.hasAttribute('data-hhr-evo-toolbar')).toBe(true);
  expect(marks(buttons)).toEqual([['more', null], ['amend', 'Enmendar'], ['amended', 'Enmendados']]);
  expect(buttons.map(button => button.title)).toEqual(['Más opciones', 'Enmendar', 'Ver enmendados']);
  // Refreshing must not treat its own hint as a change, nor rewrite identical marks.
  const observer = new MutationObserver(() => {});
  observer.observe(card, {subtree:true, attributes:true});
  reader.refresh('1');
  expect(observer.takeRecords()).toEqual([]);
  observer.disconnect();
  // Eloísa renames an icon on the same button: the caption and the hint follow the new name, never the old hint.
  buttons[1].querySelector('svg').setAttribute('aria-label', 'Enmendar nota');
  buttons[2].querySelector('svg').setAttribute('aria-label', 'Ocultar enmendados');
  reader.refresh('1');
  expect(marks(buttons)).toEqual([['more', null], ['amend', 'Enmendar'], [null, null]]);
  expect(buttons.map(button => [button.title, button.getAttribute('data-hhr-evo-hint')])).toEqual([['Más opciones', 'Más opciones'], ['Enmendar nota', 'Enmendar nota'], ['', null]]);

  // A pencil without a native name is not named for it: the icon stays as Eloísa draws it.
  buttons = toolbar('', icon('EditNoteRoundedIcon') + icon('EditIcon') + '<button><svg></svg></button><button><svg></svg></button>');
  expect(marks(buttons)).toEqual([[null, null], [null, null], [null, null], [null, null]]);
  expect(buttons.map(button => button.title)).toEqual(['', '', '', '']);

  // Names on the button itself, and other verbs of the same family.
  buttons = toolbar('<button aria-label="Opciones de evolución"><svg></svg></button>',
    '<button aria-label="Editar evolución"><svg></svg></button><button title="Enmendamientos"><svg></svg></button>' +
    '<button aria-label="Compartir"><svg></svg></button><button aria-label="Nueva evolución"><svg></svg></button>' +
    icon('NotesIcon', 'Ver el historial completo de enmendados') + '<button aria-label="Opciones"><svg data-testid="MoreVertIcon"></svg></button>');
  expect(marks(buttons)).toEqual([['more', null], ['edit', 'Editar'], ['amended', 'Enmendamientos'], [null, null], ['write', 'Nueva'], [null, null], [null, null]]);
  // A native title is never replaced, and a button with an accessible name of its own is not described again.
  expect(buttons.map(button => button.title)).toEqual(['', '', 'Enmendamientos', '', '', '', '']);

  buttons[1].title = 'Nombre que Eloísa añadió después';
  reader.clear();
  expect(marks(buttons)).toEqual(Array(7).fill([null, null]));
  expect(buttons.map(button => button.title)).toEqual(['', 'Nombre que Eloísa añadió después', 'Enmendamientos', '', '', '', '']);
  expect(card.querySelector('[data-hhr-evo-hint],[data-hhr-evo-action],[data-hhr-evo-caption]')).toBeNull();
});

it('monta «Ver evoluciones» en una cabecera que cede sus hijos a la cuadrícula de la tarjeta', () => {
  reader.clear();
  const host = document.querySelector('#evolution .MuiCardHeader-action');
  host.style.display = 'contents';
  // A box-less element has no client rectangles. Its card still has them.
  Element.prototype.getClientRects.mockImplementation(function () {
    return getComputedStyle(this).display === 'contents' ? [] : [{width:100,height:30}];
  });
  reader.refresh('1');
  expect(host.firstElementChild?.classList.contains('hhr-evo-entry')).toBe(true);
  document.querySelector('#evolution').style.display = 'none';
  Element.prototype.getClientRects.mockImplementation(function () {
    return this.closest('[style*="none"]') || getComputedStyle(this).display === 'contents' ? [] : [{width:100,height:30}];
  });
  reader.refresh('1');
  expect(document.querySelector('.hhr-evo-entry')).toBeNull();
});

it('conserva la fecha de un día mientras alguna de sus cajas tenga una evolución visible', () => {
  const chip = label => '<div class="MuiStack-root"><div class="MuiChip-root"><span class="MuiChip-label">' + label + '</span></div></div>';
  document.querySelector('[data-hhr-history-timeline]').innerHTML =
    '<div class="MuiBox-root" id="hoy">' + chip('Hoy') + event('rx1','Médico','Ana Ejemplo','Fármacos') + '</div>' +
    '<div class="MuiBox-root">' + event('n1','Médico','Ana Ejemplo','Evolución') + '</div>' +
    '<div class="MuiBox-root" id="ayer">' + chip('Ayer') + event('n2','Luis Ejemplo','Enfermera(o)','Evolución') + '</div>' +
    '<div class="MuiBox-root">' + event('rx2','Médico','Ana Ejemplo','Fármacos') + '</div>' +
    // Signs, alerts and other categories keep their name inside the only stack of the content.
    '<div class="MuiBox-root"><article id="sv" class="MuiCard-root"><header class="MuiCardHeader-root"><span class="MuiCardHeader-title">Paramédico</span>' +
    '<span class="MuiCardHeader-subheader">Ana Ejemplo</span></header><div class="MuiCardContent-root"><div class="MuiStack-root">' +
    '<p class="MuiTypography-root">Signos vitales</p><p>Texto</p></div></div></article></div>';
  const dates = () => ['hoy','ayer'].map(id => document.querySelector('#' + id + ' > .MuiStack-root').getAttribute('data-hhr-evolution-filtered'));
  document.querySelector('#evolution .hhr-evo-entry').click();
  // The first event of «Hoy» is not a note, but the day has one in its next box.
  expect(hidden()).toEqual(['rx1','rx2','sv']);
  expect(dates()).toEqual([null, null]);
  actions().find(button => button.textContent === 'Ana Ejemplo').click();
  expect(hidden()).toEqual(['rx1','n2','rx2','sv']);
  expect(dates()).toEqual([null, 'date']);
  actions().find(button => button.textContent === 'Luis Ejemplo').click();
  expect(dates()).toEqual(['date', null]);
});

it('opens native history, restricts the explicit view to notes, and filters by the person in either header order', () => {
  const amendments = vi.fn();
  document.querySelector('#amend').addEventListener('click',amendments);
  document.querySelector('#evolution .hhr-evo-entry').click();
  expect(amendments).not.toHaveBeenCalled();
  expect(document.querySelector('[aria-selected="true"]').textContent).toBe('Historial');
  expect(actions().map(x => x.textContent)).toEqual(['Todos','Ana Ejemplo','Luis Ejemplo','Autor sin identificar']);
  expect(hidden()).toEqual(['rx']);
  actions()[1].click();
  expect(hidden()).toEqual(['b','rx','anon']);
  expect(actions()[1].getAttribute('aria-pressed')).toBe('true');
  actions()[3].click();
  expect(hidden()).toEqual(['a','b','rx']);
  actions()[0].click();
  expect(hidden()).toEqual(['rx']);
  document.querySelector('.hhr-evo-back').click();
  expect(hidden()).toEqual([]);
  expect(document.activeElement.classList.contains('hhr-evo-entry')).toBe(true);
});

it('restores full history after changing episode, theme, or tab, and reconciles asynchronously loaded authors', () => {
  document.querySelector('.hhr-evo-entry').click();
  actions()[2].click();
  document.querySelector('#b').remove();
  reader.refresh('1');
  expect(actions().map(x => x.textContent)).toEqual(['Todos','Ana Ejemplo','Autor sin identificar']);
  expect(actions()[0].getAttribute('aria-pressed')).toBe('true');
  reader.refresh('2');
  expect(actions().length).toBe(0);
  expect(hidden()).toEqual([]);
  document.querySelector('.hhr-evo-entry').click();
  document.querySelector('[role=tab]').click();
  reader.refresh('2');
  expect(hidden()).toEqual([]);
  reader.refresh(null);
  expect(document.querySelector('.hhr-evo-entry,.hhr-evo-filters')).toBeNull();
});

it('waits for the native history tab to switch and keeps keyboard focus on the author filter', () => {
  const original = document.querySelector('[role=tab]:last-child');
  const history = original.cloneNode(true);
  original.replaceWith(history);
  reader.refresh('1');
  document.querySelector('.hhr-evo-entry').click();
  expect(actions().length).toBe(0);
  history.setAttribute('aria-selected','true');
  document.querySelector('#a .MuiCardHeader-title').textContent = 'Kinesiólogo(a)';
  reader.refresh('1');
  expect(actions()[1].textContent).toBe('Ana Ejemplo');
  expect(document.activeElement).toBe(actions()[0]);
});

it('hides only the recognized role and the date of an entirely filtered day, then restores the native headers', () => {
  const timeline = document.querySelector('[data-hhr-history-timeline]');
  const date = '<div class="divider"><span class="MuiChip-root"><span class="MuiChip-label">Ayer</span></span></div>';
  const day = document.createElement('div');
  day.className = 'MuiBox-root';
  day.innerHTML = date + event('old','Luis Ejemplo','Enfermera(o)','Evolución');
  timeline.append(day);
  document.querySelector('.hhr-evo-entry').click();
  const title = document.querySelector('#a .MuiCardHeader-title');
  const name = document.querySelector('#a .MuiCardHeader-subheader');
  expect(title.getAttribute('data-hhr-evolution-filtered')).toBe('role');
  expect(title.textContent).toBe('Médico');
  expect(name.hasAttribute('data-hhr-evolution-filtered')).toBe(false);
  expect(day.querySelector('.MuiCardHeader-subheader').getAttribute('data-hhr-evolution-filtered')).toBe('role');
  actions()[1].click();
  expect(day.firstElementChild.getAttribute('data-hhr-evolution-filtered')).toBe('date');
  day.insertAdjacentHTML('beforeend','<button>Ver más</button>');
  reader.refresh('1');
  expect(day.firstElementChild.hasAttribute('data-hhr-evolution-filtered')).toBe(false);
  day.lastElementChild.replaceWith(document.createElement('article'));
  reader.refresh('1');
  expect(day.firstElementChild.hasAttribute('data-hhr-evolution-filtered')).toBe(false);
  document.querySelector('.hhr-evo-back').click();
  expect(timeline.querySelector('[data-hhr-evolution-filtered]')).toBeNull();
});

it('only presents the author choices once the native timeline has mounted', () => {
  const timeline = document.querySelector('[data-hhr-history-timeline]');
  timeline.remove();
  document.querySelector('#evolution .hhr-evo-entry').click();
  expect(actions()).toHaveLength(0);
  document.querySelector('main').append(timeline);
  reader.refresh('1');
  expect(document.activeElement).toBe(actions()[0]);
  expect(actions()[0].textContent).toBe('Todos');
  expect(document.querySelector('#rx').hasAttribute('data-hhr-evolution-filtered')).toBe(true);
});

// DEC-002 (docs/decisiones.md)
it('lleva enmendar, ver enmendados e imprimir al menú ⋮ de Eloísa, y cada opción pulsa su herramienta', async () => {
  const card = document.querySelector('#evolution');
  card.className = 'MuiCard-root';
  card.innerHTML = '<div class="MuiCardHeader-root"><div class="MuiCardHeader-action"><div class="MuiStack-root">' +
    '<button><svg data-testid="MoreVertRoundedIcon"></svg></button></div></div></div>' +
    '<div class="MuiCardContent-root"><div class="MuiStack-root"><div class="MuiStack-root"><div class="MuiBox-root">' +
    '<span class="MuiTypography-caption">Nota ficticia</span></div></div><div class="MuiStack-root"><div class="MuiStack-root">' +
    '<button id="amend-tool"><svg data-testid="EditNoteRoundedIcon" aria-label="Enmendar"></svg></button>' +
    '<button id="amended-tool"><svg data-testid="FormatListBulletedRoundedIcon" aria-label="Ver enmendados"></svg></button>' +
    '</div></div></div></div>';
  reader.refresh('1');
  expect(card.hasAttribute('data-hhr-evo-menu')).toBe(true);
  // The ⋮'s box goes to the card's right edge.
  expect(card.querySelector('[data-hhr-evo-action="more"]').parentElement.hasAttribute('data-hhr-evo-more-box')).toBe(true);
  // A menu already open elsewhere is not the ⋮'s.
  document.body.insertAdjacentHTML('beforeend', '<div class="MuiMenu-root" id="other-menu"><ul role="menu"><li role="menuitem">Otro</li></ul></div>');
  const amend = vi.fn();
  document.getElementById('amend-tool').addEventListener('click', amend);
  // Eloísa opens its own menu when its ⋮ is pressed; the ⋮ names no menu (no aria-controls), as on the page.
  const more = card.querySelector('[data-hhr-evo-action="more"]');
  more.addEventListener('click', () => document.body.insertAdjacentHTML('beforeend',
    '<div class="MuiMenu-root" id="note-menu"><ul role="menu"><li role="menuitem">Agregar nota</li></ul></div>'));
  more.click();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const items = [...document.querySelectorAll('#note-menu [role="menuitem"]')].map(item => item.textContent);
  expect(items).toEqual(['Enmendar', 'Ver enmendados', 'Agregar nota']);
  expect(document.querySelector('#other-menu [data-hhr-evo-extra]')).toBeNull();
  document.getElementById('other-menu').remove();
  document.querySelector('#note-menu [data-hhr-evo-extra]').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(amend).toHaveBeenCalledTimes(1);
  // Without Eloísa's ⋮ the card keeps its icons: nothing is hidden where there is no menu to hold it.
  card.querySelector('[data-hhr-evo-action="more"]').remove();
  reader.refresh('1');
  expect(card.hasAttribute('data-hhr-evo-menu')).toBe(false);
  expect(card.querySelector('[data-hhr-evo-more-box]')).toBeNull();
});

it('suspende el acceso a las evoluciones durante el solapamiento y lo repone solo en la nueva ficha', () => {
  const old = document.querySelector('#evolution');
  const entry = old.querySelector('.hhr-evo-entry');
  expect(entry).not.toBeNull();
  old.insertAdjacentHTML('afterend','<section id="evolution"><div class="MuiCardHeader-action"></div></section>');
  const next = old.nextElementSibling;
  reader.refresh('1');
  expect(document.querySelector('.hhr-evo-entry')).toBeNull();
  expect(old.querySelector('#amend')).not.toBeNull();
  old.hidden = true;
  reader.refresh('2');
  expect(next.querySelector('.hhr-evo-entry')).toBe(entry);
  expect(document.querySelectorAll('.hhr-evo-entry')).toHaveLength(1);
});

it('crea un único lector de detalle al solicitarlo y lo cierra al salir', () => {
  reader.dispose();
  const modal = { open:vi.fn(() => true), close:vi.fn(), refresh:vi.fn() };
  const create = vi.fn(() => modal);
  vi.stubGlobal('HhrFichaEvolutionReader', {create});
  try {
    reader = globalThis.HhrFichaEvolutionAuthors.create({ readNotes:vi.fn() });
    reader.refresh('1');
    expect(create).not.toHaveBeenCalled();
    const entry = document.querySelector('#evolution .hhr-evo-entry');
    entry.click();
    entry.click();
    expect(create).toHaveBeenCalledOnce();
    expect(modal.open).toHaveBeenCalledTimes(2);
    reader.refresh(null);
    expect(modal.close).toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it('conserva los accesos de una cabecera estable y los retira al dejar la ficha', () => {
  const host = document.querySelector('#evolution .MuiCardHeader-action');
  expect(host.querySelector('.hhr-evo-entry')).not.toBeNull();
  const changes = new MutationObserver(() => {});
  changes.observe(host, { childList:true });
  reader.refresh('2');
  expect(changes.takeRecords()).toHaveLength(0);
  changes.disconnect();
  reader.refresh(null);
  expect(host.querySelector('.hhr-evo-entry')).toBeNull();
  expect(host.hasAttribute('data-hhr-evo-entry-host')).toBe(false);
});
