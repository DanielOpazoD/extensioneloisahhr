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
      text: '2,4 s', title: 'Eloísa está lenta',
      note: 'Mediana de las últimas 12 respuestas (3 min): 2,4 s. La más lenta: 12 s. ' +
        'Es lo que tardan los servidores de Eloísa y la red en responder a esta página, no la extensión.',
      label: 'Eloísa está lenta: 2,4 s de mediana, lento.',
    });
    expect(speed.describe({level: 'none', count: 0}).text).toBe('—');
  });

  it('pone el color y el texto en la pastilla', () => {
    document.body.innerHTML = '<span class="speed"><span class="speed-dot"></span><span class="speed-value"></span></span>';
    const element = document.querySelector('.speed');
    speed.render(element, {level: 'very-slow', count: 1, median: 4200, slowest: 4200});
    expect(element.dataset.speed).toBe('very-slow');
    expect(element.querySelector('.speed-value').textContent).toBe('4,2 s');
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
    const {stop} = speed.watch(summary => seen.push(summary.level), {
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

  it('guarda la última hora por minuto, con su mediana, la más lenta y su color', () => {
    const minute = 29000000;
    const minutes = new Map([[minute - 2, [400, 600]], [minute, [3500, 4200, 3100]], [minute - 70, [9000]]]);
    const bars = speed.hour(minutes, minute * 60000 + 30000);
    expect(bars).toHaveLength(60);
    expect(bars.at(-1)).toEqual({minute, count: 3, median: 3500, max: 4200, level: 'very-slow'});
    expect(bars.at(-3)).toEqual({minute: minute - 2, count: 2, median: 500, max: 600, level: 'fast'});
    expect(bars.filter(bar => bar.count)).toHaveLength(2);
  });

  it('resume la hora para el panel y para un reporte a Rayen', () => {
    const minute = Date.UTC(2026, 10, 28, 15, 40) / 60000;
    const bars = [
      {minute: minute - 2, count: 4, median: 800, max: 1200, level: 'fast'},
      {minute: minute - 1, count: 0, median: null, max: null, level: 'none'},
      {minute, count: 3, median: 3500, max: 8200, level: 'very-slow'},
    ];
    // 15:40 UTC is 10:40 in Rapa Nui (UTC-5 in November).
    expect(speed.hourReport(bars)).toEqual({
      summary: 'Mediana por minuto: 2,1 s · 1 minuto sobre 3 s · La más lenta: 8,2 s a las 10:40.',
      report: 'Velocidad de Eloísa medida en un equipo del hospital, 28-11-2026 10:38–10:40: mediana por minuto 2,1 s; ' +
        '1 de 2 minutos con mediana sobre 3 s; respuesta más lenta 8,2 s a las 10:40.',
    });
    expect(speed.hourReport([{minute, count: 0}])).toEqual({summary: 'Sin consultas a Eloísa en la última hora.', report: ''});
  });

  it('dibuja una barra por minuto con el color de su mediana', () => {
    const svg = speed.chart([{count: 0, level: 'none'}, {count: 2, median: 7000, level: 'very-slow'}, {count: 1, median: 500, level: 'fast'}]);
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect([...doc.querySelectorAll('rect')].map(rect => rect.getAttribute('data-level'))).toEqual(['none', 'very-slow', 'fast']);
    expect(doc.querySelectorAll('rect')[1].getAttribute('y')).toBe('0.0');
    expect(doc.querySelectorAll('line')).toHaveLength(2);
  });

  it('abre el panel de la última hora, copia el resumen y se cierra con Escape', async () => {
    document.body.innerHTML = '<div id="bar"></div>';
    const host = document.getElementById('bar'), root = host.attachShadow({mode: 'open'});
    root.innerHTML = '<button class="speed" type="button"><span class="speed-dot"></span><span class="speed-value"></span></button>';
    const pill = root.querySelector('.speed');
    let deliver, copied = '';
    class Observer { constructor(callback) { deliver = entries => callback({getEntries: () => entries}); } observe() {} disconnect() {} }
    const now = Date.UTC(2026, 10, 28, 15, 40, 30);
    const bar = speed.mount({root, host, pill, Observer, performanceApi: {timeOrigin: now - 1000}, now: () => now,
      setTimer: () => 1, clearTimer: () => {}, copy: async text => { copied = text; }});
    deliver([entry(4200, {end: 500})]);
    expect(pill.querySelector('.speed-value').textContent).toBe('4,2 s');
    pill.click();
    const panel = root.querySelector('.speed-panel');
    expect(panel.hidden).toBe(false);
    expect(pill.getAttribute('aria-expanded')).toBe('true');
    expect(panel.querySelectorAll('rect[data-level="very-slow"]')).toHaveLength(1);
    panel.querySelector('.speed-copy').click();
    await Promise.resolve();
    expect(copied).toMatch(/^Velocidad de Eloísa medida en un equipo del hospital, 28-11-2026 10:40–10:40:/);
    expect(panel.querySelector('.speed-copied').textContent).toBe('Copiado. Puedes pegarlo en el reporte a Rayen.');
    root.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    expect(panel.hidden).toBe(true);
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    bar.stop();
  });
});
