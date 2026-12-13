// One way of marking Eloísa's page: what a pass does not mark again goes back as Eloísa had it.
import { expect, it, vi } from 'vitest';

const { owner, pass, run } = globalThis.HhrFichaMarks;

it('devuelve cada atributo como Eloísa lo tenía, y deja en paz el que otro cambió después', () => {
  document.body.innerHTML = '<span id="a" title="De Eloísa"></span><span id="b"></span>';
  const [a, b] = document.querySelectorAll('span');
  const marks = owner('prueba');
  marks.begin();
  marks.set(a, 'title', 'Copiar');
  marks.set(a, 'role', 'button');
  marks.set(b, 'data-hhr-x', '');
  marks.end();
  expect([a.title, a.getAttribute('role'), b.hasAttribute('data-hhr-x')]).toEqual(['Copiar', 'button', true]);
  // Eloísa draws b again with a value of its own: it is hers now.
  b.setAttribute('data-hhr-x', 'de Eloísa');
  marks.begin();
  marks.set(a, 'role', 'button');
  marks.end();
  expect([a.title, a.getAttribute('role'), b.getAttribute('data-hhr-x')]).toEqual(['De Eloísa', 'button', 'de Eloísa']);
  // A mark that removes: gone while marked, back after.
  marks.begin();
  marks.set(a, 'title', null);
  marks.end();
  expect(a.hasAttribute('title')).toBe(false);
  marks.clear();
  expect([a.title, a.hasAttribute('role')]).toEqual(['De Eloísa', false]);
});

it('corre cada pasada por su cuenta: una que falla no detiene a las demás, y sin vista todas devuelven sus marcas', () => {
  const seen = [];
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  pass('prueba-falla', () => { throw new Error('sintético'); }, () => seen.push('falla limpia'));
  pass('prueba-sigue', main => seen.push('sigue ' + main.id), () => seen.push('sigue limpia'));
  pass('prueba-sigue', () => seen.push('duplicada'));
  const main = Object.assign(document.createElement('main'), { id: 'm' });
  run(main);
  expect(seen).toContain('falla limpia');
  run(null);
  expect(seen.filter(item => !/^(?:news|folds)/.test(item))).toEqual(['falla limpia', 'sigue m', 'falla limpia', 'sigue limpia']);
  expect(warn).toHaveBeenCalledWith('[HHR] Fallo de presentación', 'prueba-falla', 'run');
});

it('recovers pending marks after an interrupted refresh without rewriting unchanged native labels', () => {
  const marks = owner('partial');
  const el = document.createElement('button');
  el.title = 'Original';
  marks.begin();
  marks.set(el, 'title', 'Parcial');
  marks.set(el, 'data-hhr-pending', '');
  marks.begin();
  marks.set(el, 'title', 'Nueva');
  marks.end();
  expect(el.hasAttribute('data-hhr-pending')).toBe(false);
  marks.begin();
  marks.set(el, 'role', 'tab');
  marks.clear();
  expect(el.title).toBe('Original');
  expect(el.hasAttribute('role')).toBe(false);
  const observer = new MutationObserver(() => {});
  observer.observe(el, {attributes:true});
  marks.set(el, 'title', 'Original');
  marks.end();
  marks.clear();
  expect(observer.takeRecords()).toHaveLength(0);
  observer.disconnect();
});
