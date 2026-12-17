// @vitest-environment jsdom
// The Evolución card as a stack of notes (owner, 29-11-2026): under Eloísa's note, the other profession's last one,
// then the earlier ones of every profession, the latest first.
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/ficha/hhr-ficha-professional-name.js';
import '../../../extension/clinico/clinical-assessment-clock.js';
import '../../../extension/ficha/ficha-evolution-notes.js';
import '../../../extension/clinico/clinical-scale-history.js';
import '../../../extension/ficha/hhr-ficha-evolution-reader.js';
import '../../../extension/ficha/hhr-ficha-evolution-authors.js';
import '../../../extension/ficha/hhr-ficha-evolution-stack.js';
import '../../../extension/ficha/hhr-ficha-instruments.js';

const stack = globalThis.HhrFichaEvolutionStack;
const note = (id, day, time, role, author, text, extra = {}) => ({ id, instant: Date.parse(day.split('-').reverse().join('-') + 'T' + time), day, time, role, author, note: text, ...extra });
const notes = [
  note('6', '29-11-2026', '22:13', 'Enfermera(o)', 'Constanza Salinas', 'Nota de enfermería de hoy.'),
  note('5', '29-11-2026', '20:00', 'Enfermera(o)', 'Nicole Palma', 'Otra nota de enfermería.'),
  note('4', '29-11-2026', '12:10', 'Médico', 'Pedro Moreno', 'Evolución médica de hoy.'),
  note('3', '28-11-2026', '09:00', 'Kinesiólogo(a)', 'Rosa Ejemplo', 'Kinesioterapia respiratoria.'),
  note('2', '27-11-2026', '08:00', 'Médico', 'Pedro Moreno', 'Nota tachada.', { crossedOut: true }),
  note('1', '26-11-2026', '08:00', 'Médico', 'Ana Rojas', 'Evolución médica anterior.'),
];
const evolutions = () => globalThis.HhrFichaEvolutionReader.partition(notes).evolutions.filter(item => !item.crossedOut);
afterEach(() => { document.body.replaceChildren(); history.replaceState(null, '', '/'); vi.useRealTimers(); });

it('en enfermería: la nota actual precede a la última médica y las demás (DEC-023)', () => {
  const valid = evolutions();
  const chosen = stack.choose(valid, { nursing: true, primary: valid[0] });
  expect(chosen.map(item => item.id)).toEqual(['6', '4', '5', '3', '1']);
});

it('en la ficha médica: primero la última de enfermería', () => {
  const valid = evolutions();
  const chosen = stack.choose(valid, { nursing: false, primary: valid.find(item => item.id === '4') });
  expect(chosen.map(item => item.id)).toEqual(['4', '6', '5', '3', '1']);
});

it('presenta la nota de Eloísa en la primera fila y recupera la fuente al salir (DEC-031)', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-30T03:00:00Z'), toFake: ['Date'] });
  history.replaceState(null, '', '/dashboard/encounter-list-nurse/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader" data-hhr-update-label="hoy · 22:13 · Constanza Salinas"></span></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Nota de enfermería de hoy.</p></div></div></section></div></main>';
  const readNotes = vi.fn(async () => ({ ok: true, encId: '7', notes }));
  const view = stack.create({ readNotes });
  view.refresh('7');
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  expect(readNotes).toHaveBeenCalledWith('7', 14);
  const card = document.getElementById('evolution');
  expect(card.hasAttribute('data-hhr-evo-stacked')).toBe(true);
  expect(card.lastElementChild.matches('[data-hhr-evo-stack]')).toBe(true);
  const rows = [...card.querySelectorAll('[data-hhr-evo-stack] article')].map(item =>
    [item.querySelector('strong').textContent, item.querySelector('header > span').textContent, item.querySelector('p').textContent]);
  expect(rows.slice(0, 2)).toEqual([
    ['Enfermería', '22:13 · Constanza Salinas', 'Nota de enfermería de hoy.'],
    ['Enfermería', '20:00 · Nicole Palma', 'Otra nota de enfermería.'],
  ]);
  const feed = card.querySelector('[data-hhr-evo-stack]');
  feed.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter'}));
  expect(card.hasAttribute('data-hhr-evo-tall')).toBe(true);
  feed.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
  expect(card.hasAttribute('data-hhr-evo-tall')).toBe(false);
  const second = feed.querySelectorAll('article')[1];
  second.getBoundingClientRect = () => ({top:120});
  feed.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown'}));
  expect(card.scrollTop).toBe(120);
  feed.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowUp'}));
  expect(card.scrollTop).toBe(0);
  const days = () => [...card.querySelectorAll('.hhr-evo-day')].map(node => node.textContent);
  expect(days()).toEqual(['Hoy · 29-11-2026']);
  vi.setSystemTime(new Date('2026-11-30T06:00:00Z'));
  view.refresh('7');
  expect(days()).toEqual(['Ayer · 29-11-2026']);
  vi.setSystemTime(new Date('2026-11-30T03:00:00Z'));
  view.refresh('7');
  const preview = card.querySelector('.MuiCardContent-root p');
  expect(preview.hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  expect(rows.some(row => row[2] === 'Nota tachada.')).toBe(false);
  // One read for the note of the card.
  view.refresh('7');
  expect(readNotes).toHaveBeenCalledTimes(1);
  // A new native note can appear before its history row. Keep it even with a matching time and author.
  preview.textContent = 'Nota nueva pendiente de aparecer en el historial.';
  view.refresh('7');
  expect(preview.hasAttribute('data-hhr-evo-duplicate')).toBe(false);
  view.refresh(null);
  expect(document.querySelector('[data-hhr-evo-stack],[data-hhr-evo-stacked]')).toBeNull();
  expect(preview.hasAttribute('data-hhr-evo-duplicate')).toBe(false);
});

it.each(['Evolución', 'Valoración'])('aísla el aviso de %s de cada profesión y de los errores (DEC-163)', async title => {
  const medical = title === 'Evolución';
  history.replaceState(null, '', '/dashboard/encounter-list' + (medical ? '' : '-nurse') + '/7');
  const placeholder = 'No se presenta una ' + title + ' registrada para este paciente';
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">' + title + '</span></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">' + placeholder + '</p></div></div></div></main>';
  const source = document.querySelector('.MuiCardContent-root p');
  const tabs = () => document.querySelectorAll('[role=tab]');
  const panel = () => document.querySelector('[role=tabpanel]');
  const current = medical ? notes[0] : notes[2];
  const readNotes = vi.fn().mockResolvedValueOnce({ok:true, encId:'7', notes:[current]})
    .mockResolvedValueOnce({ok:true, encId:'7', notes:[]}).mockRejectedValueOnce(Error('offline'));
  const view = stack.create({readNotes});
  try {
    view.refresh('7');
    await vi.waitFor(() => expect(panel()?.textContent).toContain(current.note));
    expect(source.closest('[data-hhr-evo-duplicate]')).not.toBeNull();
    expect(document.querySelector('[data-hhr-evo-unfiltered],.hhr-evo-empty')).toBeNull();
    tabs()[medical ? 1 : 0].click();
    expect(panel().textContent).toBe('Sin evoluciones en los últimos 14 días.');
    tabs()[medical ? 0 : 1].click();
    expect(panel().textContent).toContain(current.note);
    expect(readNotes).toHaveBeenCalledTimes(1);
    view.reload();
    await vi.waitFor(() => expect(panel()?.textContent).toBe('Sin evoluciones en los últimos 14 días.'));
    view.reload();
    await vi.waitFor(() => expect(panel()?.textContent).toBe('No se pudo consultar el historial.'));
    source.textContent = placeholder + '. Se agrega una nota de prueba.';
    view.refresh('7');
    expect(source.closest('[data-hhr-evo-duplicate]')).toBeNull();
  } finally { view.clear(); }
  expect(source.isConnected).toBe(true);
  expect(document.querySelector('[data-hhr-evo-duplicate]')).toBeNull();
});

it('separa la nota recién firmada aunque todavía no figure en el historial (DEC-163)', async () => {
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution">' +
    '<div class="MuiCardHeader-root"></div><div data-hhr-evo-native-head><header><strong>Médico</strong></header></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Recién firmada</p></div></div></div></main>';
  const view = stack.create({readNotes:async () => ({ok:true, encId:'7', notes:[notes[0]]})});
  try {
    view.refresh('7');
    await vi.waitFor(() => expect(document.querySelector('[aria-selected=true]')?.textContent).toBe('Medicina'));
    const native = document.querySelector('.MuiCardContent-root p');
    const tabs = document.querySelectorAll('[role=tab]');
    expect(document.querySelector('[data-hhr-evo-duplicate],.hhr-evo-empty')).toBeNull();
    tabs[0].click();
    expect(native.hasAttribute('data-hhr-evo-duplicate')).toBe(true);
    expect(document.querySelector('[role=tabpanel]').textContent).toContain(notes[0].note);
    tabs[1].click();
    expect(native.hasAttribute('data-hhr-evo-duplicate')).toBe(false);
    expect(document.querySelector('.hhr-evo-empty')).toBeNull();
  } finally { view.clear(); }
});

it('filtra sin releer, encuentra notas antiguas y limpia la selección al cambiar de episodio (DEC-163)', async () => {
  const card = document.createElement('div');
  card.innerHTML = '<div data-hhr-round="frame"><div data-hhr-round="note"><div id="evolution">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Evolución</span></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Nota de enfermería de hoy.</p></div>' +
    '</div></div></div>';
  document.body.append(card);
  const earlier = Array.from({ length:10 }, (_, i) => note('x' + i, '29-11-2026', '10:00', 'Médico', 'A', 'Otra ' + i));
  let episode = '7';
  const readNotes = vi.fn(async encId => ({ ok:true, encId, notes:encId === '7' ? [...notes.slice(0, 3), ...earlier, ...notes.slice(3)] : [notes[0]] }));
  const view = stack.create({ readNotes, currentEpisode:() => episode });
  const active = () => card.querySelector('[aria-selected="true"]');
  const panel = () => card.querySelector('[role="tabpanel"]');
  const content = () => panel()?.textContent;
  const key = value => active().dispatchEvent(new KeyboardEvent('keydown', {key:value}));
  try {
    view.refresh(episode);
    await vi.waitFor(() => expect(active()?.textContent).toBe('Enfermería'));
    expect([...card.querySelectorAll('[role=tab]')].map(tab => tab.textContent)).toEqual(['Enfermería', 'Medicina', 'Otros']);
    const first = active();
    const scroller = panel().parentElement;
    scroller.scrollTop = 91;
    key('ArrowRight');
    expect(scroller.scrollTop).toBe(0);
    key('Home');
    expect(scroller.scrollTop).toBe(91);
    expect(content()).not.toContain('Kinesioterapia');
    expect(active().textContent).toBe('Enfermería');
    expect(content()).toContain('Otra nota de enfermería.');
    expect(content()).not.toContain('Evolución médica');
    key('ArrowRight');
    expect(active().textContent).toBe('Medicina');
    expect(content()).toContain('Evolución médica anterior.');
    expect(content()).not.toContain('Nota tachada.');
    expect(content()).not.toContain('enfermería');
    key('End');
    expect(active().textContent).toBe('Otros');
    expect(content()).toContain('Kinesioterapia');
    expect(document.activeElement).toBe(active());
    expect(panel().getAttribute('aria-labelledby')).toBe(active().id);
    view.refresh(episode);
    expect(card.querySelectorAll('[role="tablist"]')).toHaveLength(1);
    expect(readNotes).toHaveBeenCalledTimes(1);
    key('Home');
    expect(active()).toBe(first);
    key('ArrowLeft');
    episode = '8';
    view.refresh(episode);
    expect(panel()).toBeNull();
    await vi.waitFor(() => expect(active()?.textContent).toBe('Enfermería'));
    key('End');
    expect(content()).toBe('Sin evoluciones en los últimos 14 días.');
    expect(content()).not.toContain('Kinesioterapia');
  } finally { view.clear(); }
  expect(card.querySelector('[role="tablist"],[role="tabpanel"],[data-hhr-round-clinical]')).toBeNull();
});

it('una lectura fallida no dibuja nada', async () => {
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution"><div class="MuiCardContent-root">Nota</div></div></div></main>';
  const view = stack.create({ readNotes: async () => ({ error: 'HTTP 500' }) });
  view.refresh('7');
  await new Promise(resolve => setTimeout(resolve, 0));
  view.refresh('7');
  expect(document.querySelector('[data-hhr-evo-stack]')).toBeNull();
});

it('precalienta las evoluciones de 14 días al sincronizar y reutiliza esa lectura entre pila e instrumentos', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-30T03:00:00Z'), toFake: ['Date'] });
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader" data-hhr-update-label="hoy · 12:10 · Pedro Moreno"></span></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Evolución médica de hoy.</p></div></div></section></div>' +
    '<section id="encounterFormEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Sin registros</p></div></div></section></main>';
  const readNotes = vi.fn(async encId => ({ ok: true, encId, notes }));
  const presentation = globalThis.HhrFichaInstruments.createPresentation(readNotes);
  try {
    // 1. warm('7') dispara exactamente una lectura de 14 días antes del pintado de la ficha.
    presentation.warm('7');
    await Promise.resolve();
    expect(readNotes).toHaveBeenCalledTimes(1);
    expect(readNotes).toHaveBeenCalledWith('7', 14, { includeVitals: true });

    // 2. refresh('7', 'compact', main) reutiliza la lectura precalentada para stack e instrumentos sin duplicar red.
    presentation.refresh('7', 'compact', document.querySelector('main'));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
    expect(readNotes).toHaveBeenCalledTimes(1);

    // 3. Al cambiar de episodio invalida la ranura y lee fresco para el episodio 8.
    history.replaceState(null, '', '/dashboard/encounter-list/8');
    presentation.warm('8');
    await Promise.resolve();
    expect(readNotes).toHaveBeenCalledTimes(2);
    expect(readNotes).toHaveBeenLastCalledWith('8', 14, { includeVitals: true });
  } finally {
    presentation.dispose(false);
  }
});

it('sin desfase de -2 h ni duplicación de la primera evolución en ficha médica y de enfermería (DEC-072)', async () => {
  // 03-12-2026 08:50 in Pacific/Easter (UTC-5 in summer).
  vi.useFakeTimers({ now: Date.parse('2026-12-03T13:50:00Z'), toFake: ['Date'] });
  const rawHistory = [
    {
      publishDatetime: '2026-12-03T08:40:15',
      evolutionResume: [{
        id: 201,
        OBE_NOTES: 'Evolución médica matinal de prueba sin cambios relevantes.',
        OBE_PUBLISH_DATETIME: '2026-12-03T08:40:15',
        HCPR_NAME: 'Médico',
        HCP_FGN: 'Tomás',
        HCP_FFN: 'Ejemplo',
      }],
    },
    {
      publishDatetime: '2026-12-03T07:15:00',
      evolutionResume: [{
        id: 200,
        OBE_NOTES: 'Valoración de enfermería de prueba, paciente tranquilo.',
        OBE_PUBLISH_DATETIME: '2026-12-03T07:15:00',
        HCPR_NAME: 'Enfermera(o)',
        HCP_LEGAL: 'Elena María Ejemplo Soto',
      }],
    },
    {
      publishDatetime: '2026-12-03T00:35:00',
      evolutionResume: [{
        id: 199,
        OBE_NOTES: 'Control nocturno de enfermería de prueba.',
        OBE_PUBLISH_DATETIME: '2026-12-03T00:35:00',
        HCPR_NAME: 'Enfermera(o)',
        HCP_FGN: 'Marta',
        HCP_FFN: 'Ejemplo',
      }],
    },
  ];
  const projected = globalThis.HhrFichaEvolutionNotes.project(rawHistory);
  expect(projected.map(item => [item.id, item.day, item.time])).toEqual([
    ['201', '03-12-2026', '08:40'],
    ['200', '03-12-2026', '07:15'],
    ['199', '03-12-2026', '00:35'],
  ]);

  // 1. Ficha médica: primera evolución a las 08:40 se muestra exactamente una vez (fuente nativa marcada duplicada).
  history.replaceState(null, '', '/dashboard/encounter-list/42');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader" data-hhr-update-label="hoy · 08:40 · Tomás Ejemplo" title="03-12-2026 08:40"></span></div>' +
    '<div class="MuiCardContent-root"><div class="MuiStack-root"><div class="MuiStack-root"><div class="MuiBox-root">' +
    '<span class="MuiTypography-caption">Evolución médica matinal de prueba sin cambios relevantes.</span>' +
    '</div></div></div></div></div></section></div></main>';
  const medicalView = stack.create({ readNotes: async () => ({ ok: true, encId: '42', notes: projected }) });
  medicalView.refresh('42');
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  expect(document.querySelector('#evolution .MuiCardHeader-subheader').hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  expect(document.querySelector('#evolution .MuiTypography-caption').parentElement.hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  const medicalRows = [...document.querySelectorAll('[data-hhr-evo-stack] article')].map(item => [
    item.querySelector('strong').textContent,
    item.querySelector('header > span').textContent,
    item.querySelector('p').textContent,
  ]);
  expect(medicalRows).toEqual([
    ['Médico', '08:40 · Tomás Ejemplo', 'Evolución médica matinal de prueba sin cambios relevantes.'],
  ]);
  document.querySelector('#hhr-evo-tab-nursing').click();
  expect([...document.querySelectorAll('[data-hhr-evo-stack] article')].map(item =>
    [item.querySelector('strong').textContent, item.querySelector('header > span').textContent, item.querySelector('p').textContent])).toEqual([
    ['Enfermería', '07:15 · Elena María Ejemplo Soto', 'Valoración de enfermería de prueba, paciente tranquilo.'],
    ['Enfermería', '00:35 · Marta Ejemplo', 'Control nocturno de enfermería de prueba.'],
  ]);
  medicalView.clear();

  // 2. Ficha de enfermería (Valoración): nombre abreviado en byline frente a HCP_LEGAL completo y rótulo «Evolución:» ocultos.
  history.replaceState(null, '', '/dashboard/encounter-list-nurse/42');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader" data-hhr-update-label="hoy · 07:14 · Elena Ejemplo" title="03-12-2026 07:14"></span></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Evolución:</p><div class="MuiStack-root"><div class="MuiStack-root"><div class="MuiBox-root">' +
    '<span class="MuiTypography-caption">Valoración de enfermería de prueba, paciente tranquilo.</span>' +
    '</div></div></div></div></div></section></div></main>';
  const nursingView = stack.create({ readNotes: async () => ({ ok: true, encId: '42', notes: projected }) });
  nursingView.refresh('42');
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  expect(document.querySelector('#evolution .MuiCardHeader-subheader').hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  expect(document.querySelector('#evolution .MuiCardContent-root > p').hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  expect(document.querySelector('#evolution .MuiTypography-caption').parentElement.hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  expect(document.querySelectorAll('[data-hhr-evo-stack] article')).toHaveLength(2);
  nursingView.clear();

  // 3. Vista nativa truncada con «Leer más» también se deduplica sin repetir la primera evolución.
  const longText = 'Evolución extensa de prueba que Eloísa recorta en el Resumen con puntos suspensivos y un botón nativo para desplegar el resto del texto clínico.';
  const longHistory = [{
    publishDatetime: '2026-12-03T08:40:00',
    evolutionResume: [{
      id: 205,
      OBE_NOTES: longText,
      OBE_PUBLISH_DATETIME: '2026-12-03T08:40:00',
      HCPR_NAME: 'Médico',
      HCP_FGN: 'Tomás',
      HCP_FFN: 'Ejemplo',
    }],
  }];
  const longNotes = globalThis.HhrFichaEvolutionNotes.project(longHistory);
  history.replaceState(null, '', '/dashboard/encounter-list/43');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader" data-hhr-update-label="hoy · 08:40 · Tomás Ejemplo" title="03-12-2026 08:40"></span></div>' +
    '<div class="MuiCardContent-root"><div class="MuiStack-root"><div class="MuiStack-root"><div class="MuiBox-root">' +
    '<span class="MuiTypography-caption">Evolución extensa de prueba que Eloísa recorta en el Resumen...</span>' +
    '<div class="MuiBox-root"><button type="button">Leer más</button></div>' +
    '</div></div></div></div></div></section></div></main>';
  const cutView = stack.create({ readNotes: async () => ({ ok: true, encId: '43', notes: longNotes }) });
  cutView.refresh('43');
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  expect(document.querySelector('#evolution .MuiTypography-caption').parentElement.hasAttribute('data-hhr-evo-duplicate')).toBe(true);
  expect(document.querySelectorAll('[data-hhr-evo-stack] article')).toHaveLength(1);
  cutView.clear();
});

it('invalida la caché tibia al confirmar firma y recarga la pila de Evolución con estado de actualización (DEC-118)', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-30T03:00:00Z'), toFake: ['Date'] });
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader" data-hhr-update-label="hoy · 12:10 · Pedro Moreno"></span></div>' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Evolución médica de hoy.</p></div></div></section></div>' +
    '<section id="encounterFormEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Sin registros</p></div></div></section></main>';
  let resolveSecond;
  const freshNote = note('99', '29-11-2026', '23:15', 'Médico', 'Pedro Moreno', 'Evolución recién firmada.');
  const readNotes = vi.fn()
    .mockResolvedValueOnce({ ok: true, encId: '7', notes })
    .mockImplementationOnce(() => new Promise(resolve => { resolveSecond = resolve; }));
  const presentation = globalThis.HhrFichaInstruments.createPresentation(readNotes);
  try {
    presentation.warm('7');
    await Promise.resolve();
    presentation.refresh('7', 'compact', document.querySelector('main'));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
    expect(readNotes).toHaveBeenCalledTimes(1);

    // Tras confirmar firma dentro de los 10 s de caché tibia, invalida de inmediato y recarga la pila.
    window.dispatchEvent(new MessageEvent('message', {
      source: window,
      origin: window.location.origin,
      data: { type: globalThis.HhrEloisaMap.SIGNATURE_RESULT, operation: 'sign', episode: '7', accepted: true },
    }));
    await vi.waitFor(() => expect(readNotes).toHaveBeenCalledTimes(2));
    expect(document.querySelector('[data-hhr-evo-stack]')?.hasAttribute('data-hhr-evo-refreshing')).toBe(true);

    resolveSecond({ ok: true, encId: '7', notes: [freshNote, ...notes] });
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')?.hasAttribute('data-hhr-evo-refreshing')).toBe(false));
    expect(document.querySelector('[data-hhr-evo-stack]')?.textContent).toContain('Evolución recién firmada.');
  } finally {
    presentation.dispose(false);
  }
});

it('al firmar no reutiliza una lectura en vuelo ni duplica la nueva al pintar', async () => {
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Nota inicial</p></div></div></div></main>';
  const pending = [];
  const readNotes = vi.fn(() => new Promise(resolve => pending.push(resolve)));
  const presentation = globalThis.HhrFichaInstruments.createPresentation(readNotes);
  const signed = episode => window.dispatchEvent(new MessageEvent('message', {
    source: window, origin: location.origin,
    data: { type: globalThis.HhrEloisaMap.SIGNATURE_RESULT, operation: 'sign', episode, accepted: true },
  }));
  try {
    presentation.refresh('7', 'compact', document.querySelector('main'));
    await Promise.resolve();
    signed('8');
    await Promise.resolve();
    expect(readNotes).toHaveBeenCalledTimes(1);
    signed('7');
    await Promise.resolve();
    expect(readNotes).toHaveBeenCalledTimes(2);
    pending[1]({ ok: true, encId: '7', notes: [notes[0]] });
    const text = () => document.querySelector('[data-hhr-evo-stack]')?.textContent;
    await vi.waitFor(() => expect(text()).toContain(notes[0].note));
    pending[0]({ ok: true, encId: '7', notes: [notes[1]] });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(text()).toContain(notes[0].note);
    expect(readNotes).toHaveBeenCalledTimes(2);
  } finally {
    presentation.dispose(false);
  }
});

it('conserva el foco y la posición al repetir un filtro del lector de evoluciones', async () => {
  const modal = globalThis.HhrFichaEvolutionReader.create({ readNotes: async () => ({ ok:true, encId:'7', days:14, notes }) });
  try {
    modal.open('7');
    const feed = document.querySelector('.hhr-evo-reader-feed');
    const option = () => document.querySelector('.hhr-evo-reader-filter[data-role="Médico"]');
    await vi.waitFor(() => expect(option()).not.toBeNull());
    const active = option();
    active.focus();
    active.querySelector('span').click();
    expect(document.activeElement).toBe(active);
    expect(active.getAttribute('aria-pressed')).toBe('true');
    expect(feed.textContent).not.toContain(notes[0].note);
    const article = feed.querySelector('article');
    feed.scrollTop = 91;
    active.click();
    expect(feed.scrollTop).toBe(91);
    expect(feed.querySelector('article')).toBe(article);
  } finally {
    modal.close();
  }
});

it('resalta únicamente títulos completos y conserva literalmente el texto de la evolución', () => {
  const text = 'Diagnósticos:\nA < B\n  EXAMEN FÍSICO\nEvolución clínica\nPlan\nPlan a definir\n<img src=x>';
  const body = globalThis.HhrFichaEvolutionReader.noteBody(text);
  expect(body.textContent).toBe(text);
  expect([...body.children].map(item => item.textContent)).toEqual(['Diagnósticos:', '  EXAMEN FÍSICO', 'Evolución clínica', 'Plan']);
});

it('devuelve la evolución nativa si la revalidación falla y permite recuperarla', async () => {
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardContent-root"><p class="MuiTypography-root">Nota vigente</p></div></div></div></main>';
  const valid = {ok:true, encId:'7', notes};
  const readNotes = vi.fn().mockResolvedValueOnce(valid).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({...valid,encId:'8'}).mockResolvedValueOnce(valid);
  const view = stack.create({readNotes});
  const projected = () => document.querySelector('[data-hhr-evo-stack]');
  try {
    view.refresh('7');
    await vi.waitFor(() => expect(projected()).not.toBeNull());
    view.reload('7');
    await vi.waitFor(() => expect(projected()).toBeNull());
    expect(document.querySelector('[data-hhr-evo-duplicate]')).toBeNull();
    expect(document.querySelector('#evolution').textContent).toContain('Nota vigente');
    view.reload('7');
    await Promise.resolve();
    expect(projected()).toBeNull();
    view.reload('7');
    await vi.waitFor(() => expect(projected()).not.toBeNull());
    expect(readNotes).toHaveBeenCalledTimes(4);
  } finally { view.clear(); }
});

it('keeps the same note nodes after reconnecting and releases a stuck read on timeout', async () => {
  vi.useFakeTimers();
  history.replaceState(null,'','/dashboard/encounter-list/7');
  document.body.innerHTML='<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">'+
    '<div class="MuiCardHeader-root"></div><div class="MuiCardContent-root"><p>Nota</p></div></div></section></div></main>';
  const read=vi.fn().mockImplementationOnce(()=>new Promise(()=>{})).mockImplementation(async()=>({ok:true,encId:'7',notes}));
  const view=globalThis.HhrFichaInstruments.createPresentation(read);
  try {
    view.refresh('7','compact',document.querySelector('main'));
    await vi.advanceTimersByTimeAsync(31000);
    expect(read).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(1);
    const article=document.querySelector('[data-hhr-evo-stack] article');
    expect(article).not.toBeNull();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(3);
    expect(document.querySelector('[data-hhr-evo-stack] article')).toBe(article);
  } finally { view.dispose(); }
});

it('espera una tarjeta inequívoca y retira la pila si se superponen dos fichas (DEC-031)', async () => {
  history.replaceState(null, '', '/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution">' +
    '<div class="MuiCardHeader-root"></div><div class="MuiCardContent-root">' +
    '<p class="MuiTypography-root">Texto original</p></div></div></div></main>';
  const current = document.getElementById('evolution');
  const previous = current.cloneNode(true);
  const readNotes = vi.fn(async () => ({ok:true, encId:'7', notes}));
  const view = stack.create({readNotes});
  current.before(previous);
  view.refresh('7');
  expect(readNotes).not.toHaveBeenCalled();
  previous.hidden = true;
  view.refresh('7');
  await vi.waitFor(() => expect(current.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  expect(previous.querySelector('[data-hhr-evo-stack]')).toBeNull();
  previous.hidden = false;
  view.refresh('7');
  expect(document.querySelector('[data-hhr-evo-stack]')).toBeNull();
  expect(current.textContent).toBe('Texto original');
  previous.remove();
  view.refresh('7');
  await vi.waitFor(() => expect(current.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  view.clear();
});

it('isolates a broken note and retries presentation on the next normal refresh', () => {
  const refresh = vi.fn().mockImplementationOnce(() => { throw new Error('sentinel'); });
  const clear = vi.fn(), labs = vi.fn(), report = vi.fn();
  vi.stubGlobal('HhrFichaEvolutionStack', {create: () => ({refresh,clear})});
  vi.stubGlobal('HhrFichaLabs', {create: () => ({refresh:labs,clear:vi.fn()})});
  window.addEventListener('hhr-extension-degradation', report);
  const view = globalThis.HhrFichaInstruments.createPresentation(vi.fn());
  try {
    const main = document.createElement('main');
    view.refresh('7','compact',main);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(labs).toHaveBeenCalledWith('7', main);
    expect(report.mock.calls[0][0].detail).toEqual({code:'view_unrecognized'});
    view.refresh('7','compact',main);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(labs).toHaveBeenCalledTimes(2);
    expect(clear).toHaveBeenCalledTimes(1);
  } finally {
    view.dispose();
    window.removeEventListener('hhr-extension-degradation', report);
    vi.unstubAllGlobals();
  }
});

it.each(['encounter-list','encounter-list-nurse'])('distinguishes portals and remounts on %s (DEC-031)', route => {
  history.replaceState(null, '', '/dashboard/' + route + '/7');
  const map = globalThis.HhrEloisaMap;
  document.body.innerHTML = '<main><section><div id="evolution"><div class="MuiCardContent-root">' +
    '<div><div class="MuiStack-root"><div class="MuiStack-root"><div class="MuiBox-root">' +
    '<p class="MuiTypography-caption">Nota sintética</p></div></div></div></div></div></div></section></main>';
  const main = document.querySelector('main');
  const card = map.evolutionCardOf(main);
  const layer = card.querySelector('.MuiCardContent-root > div');
  const copy = card.cloneNode(true);
  const portal = document.createElement('div');
  portal.append(copy);
  main.prepend(portal);
  expect(map.evolutionCardOf(main)).toBeNull();
  for (const [attr, value] of [['role','dialog'],['aria-hidden','true'],['hidden',''],['inert','']]) {
    portal.setAttribute(attr,value);
    expect(map.evolutionCardOf(main)).toBe(card);
    portal.removeAttribute(attr);
  }
  portal.remove();
  for (const [attr,value] of [['role','textbox'],['contenteditable','true'],['id','anotherSection']]) {
    layer.setAttribute(attr,value);
    expect(card.querySelector(map.select.evolutionCaption)).toBeNull();
    layer.removeAttribute(attr);
    expect(card.querySelector(map.select.evolutionCaption)?.textContent).toBe('Nota sintética');
  }
  card.replaceWith(copy);
  expect(map.evolutionCardOf(main)).toBe(copy);
});

it('a broken reload cleans only that reader and leaves reconnection available', () => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  const reload = vi.fn().mockImplementationOnce(() => { throw Error('synthetic'); });
  const clear = vi.fn(), labsClear = vi.fn();
  vi.stubGlobal('HhrFichaEvolutionStack', {create:() => ({refresh:vi.fn(),reload,clear})});
  vi.stubGlobal('HhrFichaLabs', {create:() => ({refresh:vi.fn(),clear:labsClear})});
  const view = globalThis.HhrFichaInstruments.createPresentation(vi.fn());
  try {
    view.refresh('7','compact',document.createElement('main'));
    window.dispatchEvent(new Event('online'));
    expect(clear).toHaveBeenCalledOnce();
    expect(labsClear).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    expect(reload).toHaveBeenCalledTimes(2);
  } finally { view.dispose(); vi.unstubAllGlobals(); }
});

it('checks the current route again when a hidden reconnect becomes visible', () => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  const reload = vi.fn();
  vi.stubGlobal('HhrFichaEvolutionStack', {create:() => ({refresh:vi.fn(),reload,clear:vi.fn()})});
  const hidden = vi.spyOn(document,'hidden','get').mockReturnValue(true);
  const view = globalThis.HhrFichaInstruments.createPresentation(vi.fn());
  try {
    view.refresh('7','compact',document.createElement('main'));
    window.dispatchEvent(new Event('online'));
    expect(reload).not.toHaveBeenCalled();
    history.replaceState(null,'','/dashboard/encounter-list/8');
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).not.toHaveBeenCalled();
    view.refresh('8','compact',document.createElement('main'));
    window.dispatchEvent(new Event('focus'));
    expect(reload).not.toHaveBeenCalled();
    hidden.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).toHaveBeenCalledExactlyOnceWith('8');
  } finally { view.dispose(); hidden.mockRestore(); vi.unstubAllGlobals(); }
});

it('keeps only the current reader after 100 alternating chart mounts', () => {
  const reload = vi.fn(), clear = vi.fn();
  vi.stubGlobal('HhrFichaEvolutionStack', {create:() => ({refresh:vi.fn(),reload,clear})});
  const listener = vi.spyOn(window,'addEventListener');
  const unsubscribe = vi.spyOn(window,'removeEventListener');
  let view;
  try {
    for (let id = 1; id <= 100; id++) {
      view?.dispose();
      const route = id % 2 ? 'encounter-list' : 'encounter-list-nurse';
      history.replaceState(null,'','/dashboard/' + route + '/' + id);
      view = globalThis.HhrFichaInstruments.createPresentation(vi.fn());
      view.refresh(String(id),'compact',document.createElement('main'));
    }
    window.dispatchEvent(new Event('online'));
    expect(reload).toHaveBeenCalledExactlyOnceWith('100');
    expect(clear).toHaveBeenCalledTimes(99);
    view.dispose();
    view = null;
    const online = calls => calls.filter(([name]) => name === 'online').map(([,fn]) => fn);
    const callbacks = online(listener.mock.calls);
    expect(online(unsubscribe.mock.calls)).toEqual(callbacks);
    callbacks.at(-1)();
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    view?.dispose();
    listener.mockRestore();
    unsubscribe.mockRestore();
    vi.unstubAllGlobals();
  }
});

it.each(['HhrFichaLabs','HhrFichaEvolutionStack','HhrFichaEvolutionAuthors'])('isolates a failed %s constructor', name => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  const create = vi.fn(() => { throw Error('test'); }), degraded = vi.fn(), refresh = vi.fn();
  window.addEventListener('hhr-extension-degradation',degraded);
  vi.stubGlobal(name, {create});
  vi.stubGlobal(name === 'HhrFichaLabs' ? 'HhrFichaEvolutionStack' : 'HhrFichaLabs', {create:() => ({refresh,clear:vi.fn()})});
  const main = document.createElement('main');
  main.innerHTML = '<section>Texto original</section>';
  try {
    const view = globalThis.HhrFichaInstruments.createPresentation(vi.fn());
    view.refresh('7','compact',main);
    view.refresh('7','compact',main);
    window.dispatchEvent(new Event('online'));
    view.dispose();
    expect(create).toHaveBeenCalledOnce();
    expect(degraded).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(main.innerHTML).toBe('<section>Texto original</section>');
  } finally {
    window.removeEventListener('hhr-extension-degradation',degraded);
    vi.unstubAllGlobals();
  }
});

it('anchors the scrolled note when an earlier row is inserted, leaving scroll zero alone', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"></div><div class="MuiCardContent-root"></div></div></div></main>';
  const card = document.querySelector('#evolution');
  const list = [notes[2],notes[5]];
  const view = stack.create({readNotes:async () => ({ok:true,encId:'7',notes:list})});
  const rect = vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function () {
    if (!this.matches('article')) return {top:0,bottom:20};
    const top = 20 + [...card.querySelectorAll('article')].indexOf(this) * 90 - card.scrollTop;
    return {top,bottom:top + 90};
  });
  try {
    view.refresh('7');
    await vi.waitFor(() => expect(card.querySelectorAll('article')).toHaveLength(2));
    const existing = [...card.querySelectorAll('article')];
    const removed = [];
    const observer = new MutationObserver(records => {
      for (const record of records) removed.push(...record.removedNodes);
    });
    observer.observe(card.querySelector('[data-hhr-evo-stack]'),{childList:true});
    card.scrollTop = 95;
    list.unshift(note('8','30-11-2026','09:00','Médico','Ejemplo','Nota nueva'));
    view.reload();
    await vi.waitFor(() => expect(card.querySelectorAll('article')).toHaveLength(3));
    observer.disconnect();
    expect(removed.some(node => existing.includes(node))).toBe(false);
    expect(existing.every(node => node.isConnected)).toBe(true);
    expect(card.scrollTop).toBe(185);
    card.scrollTop = 0;
    list.unshift(note('9','30-11-2026','09:15','Médico','Ejemplo','Siguiente nota'));
    view.reload();
    await vi.waitFor(() => expect(card.querySelectorAll('article')).toHaveLength(4));
    expect(card.scrollTop).toBe(0);
  } finally { rect.mockRestore(); view.clear(); }
});

it('reuses only unchanged notes in a partial update and drops withdrawn rows', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"></div><div class="MuiCardContent-root"></div></div></div></main>';
  const rows = () => [...document.querySelectorAll('[data-hhr-evo-stack] article')];
  const list = [notes[2],notes[5]];
  const view = stack.create({readNotes:async () => ({ok:true,encId:'7',notes:list})});
  try {
    view.refresh('7');
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    const [original, older] = rows();
    list[0] = {...list[0],note:'Revisión sintética'};
    view.reload();
    await vi.waitFor(() => expect(rows()[0].textContent).toContain('Revisión sintética'));
    expect(original.isConnected).toBe(false);
    expect(rows()[1]).toBe(older);
    list[1] = {...list[1],crossedOut:true};
    view.reload();
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    expect(older.isConnected).toBe(false);
  } finally { view.clear(); }
});

it('matches the native preview without decoding literal markup or entities a second time', () => {
  const reader = globalThis.HhrFichaEvolutionReader;
  const original = '<p>Prueba &amp;lt; &lt;b&gt; A &lt; B</p>';
  const sources = new Map();
  const {evolutions} = reader.partition([{note:original}],sources);
  const key = reader.comparePlain(evolutions[0].text);
  expect(key).toBe('Prueba &lt; <b> A < B');
  expect(reader.comparable(original)).toBe(key);
  expect(sources.get(key)).toBe(false);
});

it('descarta el historial anterior al volver a la misma ficha y tras invalidar una firma', async () => {
  let open, finish;
  vi.stubGlobal('HhrFichaLabs',{create:(_,reader) => { open = reader; return {clear:vi.fn()}; }});
  const read = vi.fn((encId,days) => days === 60 ? new Promise(done => { finish=done; }) : {ok:true,encId,notes:[]});
  const view = globalThis.HhrFichaInstruments.createPresentation(read);
  try {
    view.warm('7');
    const old = open('7',60);
    await Promise.resolve();
    view.warm('8');
    view.warm('7');
    finish({ok:true,encId:'7',notes});
    expect(await old).toEqual({error:'Consulta sustituida.'});
    const unsigned = open('7',60);
    await Promise.resolve();
    open.invalidate('7');
    finish({ok:true,encId:'7',notes});
    expect(await unsigned).toEqual({error:'Consulta sustituida.'});
  } finally { view.dispose(false); vi.unstubAllGlobals(); }
});

it('libera al cerrar los plazos de historiales bloqueados sin esperar los 30 segundos', async () => {
  vi.useFakeTimers();
  let open;
  vi.stubGlobal('HhrFichaLabs',{create:(_,reader) => { open = reader; return {clear:vi.fn()}; }});
  const view = globalThis.HhrFichaInstruments.createPresentation(() => new Promise(() => {}));
  try {
    const before = vi.getTimerCount();
    const all = Array.from({length:40},(_,index) => open(String(100 + index),14));
    await Promise.resolve();
    expect(vi.getTimerCount()).toBe(before + 40);
    view.dispose(false);
    const results = await Promise.all(all);
    expect(results.every(item => item.error === 'Consulta sustituida.')).toBe(true);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('reutiliza la apertura normal al volver al lector y descarta respuestas de otro episodio', async () => {
  let open;
  vi.stubGlobal('HhrFichaLabs',{create:(_,reader) => { open = reader; return {clear:vi.fn()}; }});
  const read = vi.fn().mockResolvedValueOnce({ok:true,encId:'8',notes}).mockResolvedValue({ok:true,encId:'7',notes});
  const view = globalThis.HhrFichaInstruments.createPresentation(read);
  try {
    expect(await open('7',14)).toEqual({error:expect.stringContaining('no corresponde')});
    await open('7',14);
    view.warm('7');
    await open('7',14);
    expect(read).toHaveBeenCalledTimes(2);
    await open('7',60);
    expect(read).toHaveBeenCalledTimes(3);
  } finally { view.dispose(false); vi.unstubAllGlobals(); }
});

it('al vencer los diez segundos comparte la lectura pendiente, sin ampliar la vigencia después de resolver', async () => {
  vi.useFakeTimers({now:0,toFake:['Date']});
  history.replaceState(null,'','/dashboard/encounter-list/7');
  let resolve;
  const read = vi.fn(() => new Promise(done => { resolve=done; }));
  const presentation = globalThis.HhrFichaInstruments.createPresentation(read);
  try {
    presentation.warm('7');
    await Promise.resolve();
    vi.setSystemTime(11_000);
    presentation.warm('7');
    await Promise.resolve();
    expect(read).toHaveBeenCalledOnce();
    resolve({ok:true,encId:'7',notes});
    await new Promise(done => setTimeout(done,0));
    presentation.warm('7');
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(2);
    resolve({ok:true,encId:'7',notes});
  } finally { presentation.dispose(false); }
});

it('deja visibles los dos bloques nativos si el montaje de evolución es ambiguo',async () => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"></div><div class="MuiCardContent-root"><p>Original</p></div></div></section></div></main>';
  const view = stack.create({readNotes: async () => ({ok:true,encId:'7',notes})});
  view.refresh('7');
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  const second = document.createElement('div');
  second.className = 'MuiCardContent-root';
  second.textContent = 'Segundo';
  document.getElementById('evolution').append(second);
  view.refresh('7');
  expect(document.querySelector('[data-hhr-evo-stack]')).toBeNull();
  expect(document.body.textContent).toContain('OriginalSegundo');
  second.remove();
  view.refresh('7');
  expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull();
  view.clear();
});

it('localiza ambas notas adyacentes con pocas mediciones en una lista larga', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"></div><div class="MuiCardContent-root"></div></div></div></main>';
  const card = document.querySelector('#evolution');
  const list = Array.from({length:64},(_,i) => ({...notes[2],id:String(i)}));
  const view = stack.create({readNotes:async () => ({ok:true,encId:'7',notes:list})});
  try {
    view.refresh('7');
    await vi.waitFor(() => expect(card.querySelectorAll('article')).toHaveLength(64));
    let reads = 0;
    card.querySelectorAll('article').forEach((row,i) => {
      row.getBoundingClientRect = () => {
        reads++;
        const top = i*80 - card.scrollTop;
        return {top,bottom:top+80};
      };
    });
    const step = key => card.querySelector('[data-hhr-evo-stack]').dispatchEvent(new KeyboardEvent('keydown',{key}));
    card.scrollTop = 41*80;
    step('ArrowDown');
    expect(card.scrollTop).toBe(42*80);
    step('ArrowUp');
    expect(card.scrollTop).toBe(41*80);
    expect(reads).toBeLessThanOrEqual(14);
    reads = 0;
    card.scrollTop += 5;
    list.unshift({...notes[2],id:'100',text:'Recién llegada'});
    card.querySelectorAll('article').forEach((row,i) => {
      row.getBoundingClientRect = () => {
        reads++;
        const top = i*80 + (card.querySelectorAll('article').length === 65 ? 115 : 0) - card.scrollTop;
        return {top,bottom:top+80};
      };
    });
    view.reload();
    await vi.waitFor(() => expect(card.querySelectorAll('article')).toHaveLength(65));
    expect(card.scrollTop).toBe(41*80 + 5 + 115);
    expect(reads).toBeLessThanOrEqual(8);
  } finally { view.clear(); }
});

it('omite precargas sustituidas en la misma tarea y respeta un regreso inmediato al episodio', async () => {
  const read = vi.fn(async encId => ({ok:true,encId,notes:[]}));
  const view = globalThis.HhrFichaInstruments.createPresentation(read);
  try {
    for (const id of ['7','8','9','7']) {
      history.replaceState(null,'','/dashboard/encounter-list/' + id);
      view.warm(id);
    }
    await Promise.resolve();
    expect(read).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledWith('7',14,{includeVitals:true});
    view.warm('8');
  } finally { view.dispose(false); }
  await Promise.resolve();
  expect(read).toHaveBeenCalledOnce();
});

it.each(['evolution-instruments','vitals-rescue'])('contiene un fallo de inicialización de %s', name => {
  history.replaceState(null,'','/dashboard/encounter-list/7');
  const marks = globalThis.HhrFichaMarks;
  const degraded = vi.fn(), refresh = vi.fn();
  vi.stubGlobal('HhrFichaMarks',{...marks,owner:key => {
    if (key === name) throw new Error('fallo');
    return marks.owner(key);
  }});
  vi.stubGlobal('HhrFichaLabs',{create:() => ({refresh,clear:vi.fn()})});
  window.addEventListener('hhr-extension-degradation',degraded);
  try {
    const view = globalThis.HhrFichaInstruments.createPresentation(vi.fn());
    view.refresh('7','compact',document.createElement('main'));
    window.dispatchEvent(new Event('online'));
    view.dispose();
    expect(refresh).toHaveBeenCalledOnce();
    expect(degraded).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('hhr-extension-degradation',degraded);
    vi.unstubAllGlobals();
  }
});
