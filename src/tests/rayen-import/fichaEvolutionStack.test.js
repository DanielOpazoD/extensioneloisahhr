// @vitest-environment jsdom
// The Evolución card as a stack of notes (owner, 29-11-2026): under Eloísa's note, the other profession's last one,
// then the earlier ones of every profession, the latest first.
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-ficha-evolution-reader.js';
import '../../../extension/ficha/hhr-ficha-evolution-stack.js';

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
const evolutions = () => globalThis.HhrFichaEvolutionReader.partition(notes).evolutions;
afterEach(() => { document.body.replaceChildren(); history.replaceState(null, '', '/'); vi.useRealTimers(); });

it('en enfermería: primero la última médica, después las anteriores; sin la nota de la tarjeta ni las tachadas (DEC-023)', () => {
  const chosen = stack.choose(evolutions(), { nursing: true, shown: { time: '22:13', author: 'Constanza Salinas' } });
  expect(chosen.map(item => item.id)).toEqual(['4', '5', '3', '1']);
});

it('en la ficha médica: primero la última de enfermería', () => {
  const chosen = stack.choose(evolutions(), { nursing: false, shown: { time: '12:10', author: 'Pedro Moreno' } });
  expect(chosen.map(item => item.id)).toEqual(['6', '5', '3', '1']);
});

it('pone la pila bajo la nota de Eloísa, con el cargo, el día y el autor, y la retira al salir', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-11-30T03:00:00Z'), toFake: ['Date'] });
  history.replaceState(null, '', '/dashboard/encounter-list-nurse/7');
  document.body.innerHTML = '<main><div data-hhr-round="note"><section><div id="evolution" class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><span data-hhr-update-label="hoy · 22:13 · Constanza Salinas"></span></div>' +
    '<div class="MuiCardContent-root"><p>Nota de enfermería de hoy.</p></div></div></section></div></main>';
  const readNotes = vi.fn(async () => ({ ok: true, encId: '7', notes }));
  const view = stack.create({ readNotes });
  view.refresh('7');
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-evo-stack]')).not.toBeNull());
  expect(readNotes).toHaveBeenCalledWith('7', 14);
  const card = document.getElementById('evolution');
  expect(card.hasAttribute('data-hhr-evo-stacked')).toBe(true);
  expect(card.lastElementChild.matches('[data-hhr-evo-stack]')).toBe(true);
  const first = document.querySelector('[data-hhr-evo-stack] article');
  expect([first.querySelector('strong').textContent, first.querySelector('header > span').textContent, first.querySelector('p').textContent])
    .toEqual(['Médico', 'hoy · 12:10 · Pedro Moreno', 'Evolución médica de hoy.']);
  // One read for the note of the card.
  view.refresh('7');
  expect(readNotes).toHaveBeenCalledTimes(1);
  view.refresh(null);
  expect(document.querySelector('[data-hhr-evo-stack],[data-hhr-evo-stacked]')).toBeNull();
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
