// «Agregar evolución» from the worklists: the ficha opens Eloísa's editor from her SpeedDial, once, and nothing else.
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-evolution-shortcut.js';

const shortcut = globalThis.HhrEvolutionShortcut;
// The SpeedDial «summary button form» as saved pages of both fichas draw it (structure only, 28-11-2026).
const dial = names => '<div><button aria-label="summary button form" aria-expanded="false" aria-controls="summarybuttonform-actions"></button>' +
  '<div id="summarybuttonform-actions" role="menu">' + names.map((name, index) => `<span id="summarybuttonform-action-${index}">` +
  `<span id="summarybuttonform-action-${index}-label">${name}</span><button role="menuitem">${name.slice(0, 2).toUpperCase()}</button></span>`).join('') +
  '</div></div>';
function harness({hash = '#hhr-agregar-evolucion', card = true, names = ['Signos vitales', 'Evolución']} = {}) {
  document.body.innerHTML = (card ? '<div id="evolution"></div>' : '') + dial(names);
  const clicks = [];
  document.querySelectorAll('[role="menuitem"]').forEach(button => button.addEventListener('click', () => clicks.push(button.textContent)));
  const locationRef = {hash, pathname: '/dashboard/encounter-list/21', search: ''};
  const historyRef = {state: null, replaceState: vi.fn((_state, _title, url) => { locationRef.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; })};
  let fire = null;
  const onUnavailable = vi.fn();
  const view = shortcut.create({onUnavailable, documentRef: document, locationRef, historyRef,
    setTimer: callback => { fire = callback; return 1; }, clearTimer: () => { fire = null; }});
  return {view, clicks, locationRef, historyRef, onUnavailable, timeout: () => fire?.()};
}
afterEach(() => { document.body.innerHTML = ''; });

describe('Agregar evolución desde la lista', () => {
  it('pulsa la acción «Evolución» del botón de formularios de Eloísa, una vez, y olvida la marca', () => {
    const {view, clicks, locationRef, historyRef} = harness();
    view.refresh('21');
    expect(clicks).toEqual(['EV']);
    expect(locationRef.hash).toBe('');
    expect(historyRef.replaceState).toHaveBeenCalledWith(null, '', '/dashboard/encounter-list/21');
    view.refresh('21');
    expect(clicks).toEqual(['EV']);
  });

  it('espera la tarjeta de la evolución y la acción antes de pulsar', () => {
    const {view, clicks} = harness({card: false, names: ['Signos vitales']});
    view.refresh('21');
    expect(clicks).toEqual([]);
    document.body.insertAdjacentHTML('afterbegin', '<div id="evolution"></div>');
    document.getElementById('summarybuttonform-actions').insertAdjacentHTML('beforeend',
      '<span id="summarybuttonform-action-1"><span id="summarybuttonform-action-1-label">Evolución</span><button role="menuitem">EV</button></span>');
    document.querySelector('#summarybuttonform-action-1 button').addEventListener('click', () => clicks.push('EV'));
    view.refresh('21');
    expect(clicks).toEqual(['EV']);
  });

  it('sin la acción, avisa una vez pasado el plazo; sin la marca no hace nada', () => {
    const missing = harness({names: ['Signos vitales']});
    missing.view.refresh('21');
    missing.timeout();
    expect(missing.onUnavailable).toHaveBeenCalledTimes(1);
    expect(missing.onUnavailable.mock.calls[0][1]).toEqual({title: 'Agregar evolución'});
    const plain = harness({hash: ''});
    plain.view.refresh('21');
    expect(plain.clicks).toEqual([]);
  });

  it('otra ficha antes de tiempo deja el pedido sin pulsar nada', () => {
    const {view, clicks, onUnavailable, timeout} = harness({card: false});
    view.refresh('21');
    view.refresh('22');
    document.body.insertAdjacentHTML('afterbegin', '<div id="evolution"></div>');
    view.refresh('22');
    timeout();
    expect(clicks).toEqual([]);
    expect(onUnavailable).not.toHaveBeenCalled();
  });
});
