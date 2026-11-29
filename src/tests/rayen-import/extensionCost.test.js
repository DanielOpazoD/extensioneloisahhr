// What the extension itself costs on Eloísa's page, as the speed panel tells it.
import { describe, expect, it } from 'vitest';
import '../../../extension/centro/hhr-extension-cost.js';
import '../../../extension/centro/hhr-eloisa-speed.js';
import '../../../extension/salud/hhr-connection-labels.js';

const cost = globalThis.HhrExtensionCost;

describe('costo de la extensión', () => {
  it('mide cada pasada y resume el último minuto', () => {
    let clock = 0, now = 1_000_000;
    const meter = cost.create({clock: () => clock, now: () => now});
    expect(meter.measure(() => { clock += 3; return 'hecho'; })).toBe('hecho');
    meter.measure(() => { clock += 9; });
    expect(() => meter.measure(() => { clock += 2; throw new Error('falla'); })).toThrow('falla');
    expect(meter.summary()).toEqual({count: 3, average: 14 / 3, longest: 9, share: 14 / 60000});
    now += cost.WINDOW_MS + 1;
    expect(meter.summary().count).toBe(0);
  });

  it('lo dice en una frase para el panel de velocidad', () => {
    expect(cost.describe({count: 12, average: 3.14, longest: 9, share: 0.0006}))
      .toBe('Extensión: 12 pasadas en el último minuto, 3,1 ms cada una (la más larga, 9,0 ms) · 0,06 % del tiempo.');
    expect(cost.describe({count: 1, average: 24, longest: 24, share: 0.04}))
      .toBe('Extensión: 1 pasada en el último minuto, 24 ms cada una (la más larga, 24 ms) · 4,0 % del tiempo.');
    expect(cost.describe({count: 0, average: 0, longest: 0, share: 0})).toBe('Extensión: sin trabajo en el último minuto.');
  });

  it('el panel de velocidad muestra lo de Eloísa y lo de la extensión', () => {
    document.body.innerHTML = '<div id="bar"></div>';
    const host = document.getElementById('bar'), root = host.attachShadow({mode: 'open'});
    root.innerHTML = '<button class="speed" type="button"><span class="speed-dot"></span><span class="speed-value"></span></button>';
    class Observer { observe() {} disconnect() {} }
    const meter = cost.create();
    meter.measure(() => {});
    const view = globalThis.HhrEloisaSpeed.mount({root, host, pill: root.querySelector('.speed'), Observer, performanceApi: {timeOrigin: 0},
      setTimer: () => 1, clearTimer: () => {}, cost: {describe: cost.describe, page: meter}});
    root.querySelector('.speed').click();
    expect(root.querySelector('.speed-own').textContent).toMatch(/^Extensión: 1 pasada en el último minuto/);
    view.stop();
  });

  it('las palabras de la conexión no cambian al mudarse de archivo', () => {
    const labels = globalThis.HhrConnectionLabels;
    expect(labels.initials('Ana María Ejemplo')).toBe('AE');
    expect(labels.initials('')).toBe('HHR');
    expect(labels.timeLabel({remainingSeconds: null})).toBe('Vigencia controlada por Rayen');
    expect(labels.timeLabel({remainingSeconds: 0})).toBe('Sesión vencida');
    expect(labels.timeLabel({remainingSeconds: 61})).toBe('Vence en 2 minutos');
    expect(labels.timeLabel({remainingSeconds: 3 * 3600 + 20 * 60})).toBe('Vence en 3 h 20 min');
  });
});
