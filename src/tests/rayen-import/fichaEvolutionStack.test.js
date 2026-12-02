// @vitest-environment jsdom
// The Evolución card as a stack of notes (owner, 29-11-2026): under Eloísa's note, the other profession's last one,
// then the earlier ones of every profession, the latest first.
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/clinico/clinical-assessment-clock.js';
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
  const days = () => [...card.querySelectorAll('.hhr-evo-day')].map(node => node.textContent);
  expect(days()).toEqual(['Hoy · 29-11-2026', 'Ayer · 28-11-2026', '26-11-2026']);
  vi.setSystemTime(new Date('2026-11-30T06:00:00Z'));
  view.refresh('7');
  expect(days()).toEqual(['Ayer · 29-11-2026', '28-11-2026', '26-11-2026']);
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
    expect(readNotes).toHaveBeenCalledWith('7', 14);

    // 2. refresh('7', 'compact', main) reutiliza la lectura precalentada para stack e instrumentos sin duplicar red.
    presentation.refresh('7', 'compact', document.querySelector('main'));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
    expect(readNotes).toHaveBeenCalledTimes(1);

    // 3. Al cambiar de episodio invalida la ranura y lee fresco para el episodio 8.
    history.replaceState(null, '', '/dashboard/encounter-list/8');
    presentation.warm('8');
    await Promise.resolve();
    expect(readNotes).toHaveBeenCalledTimes(2);
    expect(readNotes).toHaveBeenLastCalledWith('8', 14);
  } finally {
    presentation.dispose(false);
  }
});
