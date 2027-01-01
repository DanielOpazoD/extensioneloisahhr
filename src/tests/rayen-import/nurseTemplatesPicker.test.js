// The «/» of the nursing templates in a field of Eloísa: when it opens, and how a template goes in.
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/hhr-nurse-templates-context.js';
import '../../../extension/plantillas/hhr-nurse-templates-picker.js';
import '../../../extension/plantillas/nurse-templates-runtime.js';

const picker = globalThis.HhrNurseTemplatesPicker, model = globalThis.HhrNurseTemplatesModel;
afterEach(() => { document.body.innerHTML = ''; });
const field = (value, caret = value.length) => {
  document.body.innerHTML = '<div class="MuiModal-root"><textarea></textarea></div>';
  const el = document.querySelector('textarea');
  el.value = value;
  el.setSelectionRange(caret, caret);
  return el;
};

describe('plantillas de enfermería: «/» en los campos de Eloísa', () => {
  it('se abre con «/» al comienzo de una palabra y lee lo escrito después', () => {
    expect(picker.trigger(field('/'))).toEqual({ start: 0, end: 1, query: '' });
    expect(picker.trigger(field('Paciente /ingr'))).toEqual({ start: 9, end: 14, query: 'ingr' });
    expect(picker.trigger(field('Línea uno\n/cur'))).toMatchObject({ query: 'cur' });
    // A date or a fraction is not a template: the «/» follows a letter or a number.
    expect(picker.trigger(field('PA 120/80'))).toBeNull();
    expect(picker.trigger(field('28/11'))).toBeNull();
    expect(picker.trigger(field('/uno\notra'))).toBeNull();
    expect(picker.trigger(field('ambos / ninguno'))).toBeNull();
    expect(picker.trigger(field('ambos / '))).toBeNull();
  });

  it('solo en los campos donde se escribe, nunca en los de la extensión', () => {
    document.body.innerHTML = '<textarea id="a"></textarea><textarea id="b" readonly></textarea><input id="c" type="text">' +
      '<input id="d" type="search"><input id="e" role="combobox"><div data-hhr-templates-ui><textarea id="f"></textarea></div>';
    expect(['a', 'b', 'c', 'd', 'e', 'f'].map(id => picker.writable(document.getElementById(id)))).toEqual([true, false, true, false, false, false]);
  });

  it('reemplaza «/consulta» por la plantilla rellena, avisa a Eloísa y deja seleccionado el primer campo pendiente', () => {
    const el = field('Turno: /ingr');
    const changes = vi.fn();
    el.addEventListener('input', changes);
    const filled = model.fill('PA {PA}, dolor {EVA}.', { PA: '118/72' });
    picker.insert(el, picker.trigger(el), filled);
    expect(el.value).toBe('Turno: PA 118/72, dolor {EVA}.');
    expect(changes).toHaveBeenCalledTimes(1);
    expect(el.value.slice(el.selectionStart, el.selectionEnd)).toBe('{EVA}');
  });

  it('la ruta del service worker devuelve los mensajes escritos para la enfermera y oculta los demás', async () => {
    const runtime = globalThis.HhrNurseTemplatesRuntime;
    globalThis.HhrNurseTemplatesFirebase = { create: () => ({}) };
    globalThis.chrome = { storage: { local: { get: async () => ({}), set: async () => {} } }, runtime: { getURL: path => 'chrome-extension://x/' + path } };
    const route = runtime.forWorker({ resolveSession: async () => ({ error: 'sin sesión' }) }, () => false);
    expect(await route({ action: 'list' }, {})).toEqual({ ok: false, error: 'Inicia sesión en Eloísa para usar tus plantillas.' });
    const broken = runtime.forWorker({ resolveSession: async () => { throw new TypeError('x is undefined'); } }, () => false);
    expect((await broken({ action: 'list' }, {})).error).toBe('No se pudieron leer tus plantillas. Inténtalo de nuevo.');
    delete globalThis.chrome;
  });

  it('mide la posición del caret de «/» dentro de su Shadow DOM sin mutar document.body (DEC-220)', () => {
    const el = field('Control /');
    const instance = picker.create();
    const beforeChildren = document.body.childElementCount;
    const bodyMutations = [];
    const obs = new MutationObserver(recs => bodyMutations.push(...recs));
    obs.observe(document.body, { childList: true });
    try {
      instance.open(el, picker.trigger(el), false);
      el.value = 'Control /ing';
      el.setSelectionRange(12, 12);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      expect(document.body.childElementCount).toBe(beforeChildren);
      expect(bodyMutations).toHaveLength(0);
    } finally {
      obs.disconnect();
      instance.dispose();
    }
  });
});
