// The speed of Eloísa in the extension bar: which answers count, the median, the colour and the words.
import { describe, expect, it } from 'vitest';
import '../../../extension/centro/hhr-eloisa-speed.js';

const speed = globalThis.HhrEloisaSpeed;
const api = 'https://saludteintegrachileapi.rayensalud.cl/api/encounter/1';
const entry = (ms, {name = api, initiatorType = 'fetch', end = 1000} = {}) => ({name, initiatorType, duration: ms, responseEnd: end});

describe('velocidad de Eloísa', () => {
  it('cuenta solo las consultas de la página a los servidores de Eloísa', () => {
    expect(speed.sample(entry(800), 5000)).toEqual({at: 6000, ms: 800});
    expect(speed.sample(entry(800, {initiatorType: 'xmlhttprequest'}), 0)).toEqual({at: 1000, ms: 800});
    expect(speed.sample(entry(800, {initiatorType: 'script'}), 0)).toBeNull();
    expect(speed.sample(entry(800, {name: 'https://fonts.example.com/a.css'}), 0)).toBeNull();
    expect(speed.sample(entry(800, {name: 'https://rayensalud.cl.example.com/x'}), 0)).toBeNull();
    expect(speed.sample(entry(0), 0)).toBeNull();
    expect(speed.sample(entry(800, {name: 'no es una url'}), 0)).toBeNull();
  });

  it('pinta de verde, ámbar o rojo según la mediana', () => {
    const at = 100000;
    const summary = values => speed.summarize(values.map(ms => ({at, ms})), at);
    expect(summary([300, 900, 400])).toMatchObject({level: 'fast', count: 3, median: 400, slowest: 900});
    expect(summary([800, 1200, 1400, 9000])).toMatchObject({level: 'slow', median: 1300, slowest: 9000});
    expect(summary([3100, 5000, 200])).toMatchObject({level: 'very-slow', median: 3100});
    expect(summary([])).toEqual({level: 'none', count: 0, median: null, slowest: null});
  });

  it('mira solo los últimos 3 minutos y las últimas 30 respuestas', () => {
    const now = 10 * 60 * 1000;
    const old = {at: now - speed.WINDOW_MS - 1, ms: 9000};
    expect(speed.summarize([old, {at: now, ms: 500}], now)).toMatchObject({count: 1, median: 500});
    const many = Array.from({length: 40}, (_, index) => ({at: now, ms: index < 10 ? 9000 : 500}));
    expect(speed.summarize(many, now)).toMatchObject({count: 30, level: 'fast', slowest: 500});
  });

  it('lo dice con números en la barra y con palabras al pasar el mouse', () => {
    const view = speed.describe({level: 'slow', count: 12, median: 2350, slowest: 12400});
    expect(view).toEqual({
      text: 'Eloísa 2,4 s', title: 'Eloísa está lenta',
      note: 'Mediana de las últimas 12 respuestas (3 min): 2,4 s. La más lenta: 12 s. ' +
        'Es lo que tardan los servidores de Eloísa y la red en responder a esta página, no la extensión.',
      label: 'Eloísa está lenta: 2,4 s de mediana, lento.',
    });
    expect(speed.describe({level: 'none', count: 0}).text).toBe('Eloísa —');
  });

  it('pone el color y el texto en la pastilla', () => {
    document.body.innerHTML = '<span class="speed"><span class="speed-dot"></span><span class="speed-value"></span></span>';
    const element = document.querySelector('.speed');
    speed.render(element, {level: 'very-slow', count: 1, median: 4200, slowest: 4200});
    expect(element.dataset.speed).toBe('very-slow');
    expect(element.querySelector('.speed-value').textContent).toBe('Eloísa 4,2 s');
    expect(element.dataset.tip).toBe('Eloísa está muy lenta');
    expect(element.getAttribute('aria-label')).toBe('Eloísa está muy lenta: 4,2 s de mediana, muy lento.');
  });

  it('se actualiza con cada respuesta y cuando las viejas salen de la ventana', () => {
    let now = 1000, tick, deliver, disconnected = false;
    class Observer {
      constructor(callback) { deliver = entries => callback({getEntries: () => entries}); }
      observe(options) { expect(options).toEqual({type: 'resource', buffered: true}); }
      disconnect() { disconnected = true; }
    }
    const seen = [];
    const stop = speed.watch(summary => seen.push(summary.level), {
      Observer, performanceApi: {timeOrigin: 0}, now: () => now,
      setTimer: callback => { tick = callback; return 1; }, clearTimer: () => {},
    });
    deliver([entry(4000, {end: 1000})]);
    deliver([entry(500, {end: 1000}), entry(400, {end: 1000})]);
    now += speed.WINDOW_MS + 1;
    tick();
    stop();
    expect(seen).toEqual(['none', 'very-slow', 'fast', 'none']);
    expect(disconnected).toBe(true);
  });
});
