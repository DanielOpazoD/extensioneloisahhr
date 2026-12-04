// The corner switch: «Vista HHR» on, «Eloísa original» off, kept in the profile and told to the lists' page script.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/centro/hhr-view-switch.js';

function fakeChrome(initial = {}) {
  const data = {...initial}, listeners = new Set();
  return {
    data,
    storage: {
      local: {
        get: async keys => Object.fromEntries([].concat(keys).map(key => [key, data[key]])),
        set: async values => {
          const changes = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, {oldValue: data[key], newValue: value}]));
          Object.assign(data, values);
          listeners.forEach(listener => listener(changes, 'local'));
        },
      },
      onChanged: {addListener: listener => listeners.add(listener), removeListener: listener => listeners.delete(listener)},
    },
  };
}
// hhr-ficha-themes.js reads `chrome` when it runs: load it into this window with the fake in place.
const themesSource = readFileSync(path.resolve('extension/ficha/hhr-ficha-themes.js'), 'utf8');
function loadThemes(chrome) {
  globalThis.chrome = chrome;
  new Function(themesSource)();
  return globalThis.HhrFichaThemes;
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

// The page's localStorage, which this test window does not have.
beforeEach(() => {
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: key => items.has(key) ? items.get(key) : null, setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key), clear: () => items.clear(),
  }});
});
afterEach(() => { document.body.innerHTML = ''; document.head.innerHTML = ''; delete globalThis.chrome; });

describe('modo Eloísa original', () => {
  it('apagar recuerda la vista y encender la devuelve', async () => {
    const chrome = fakeChrome({'hhr-ficha-theme-v1': 'reading'});
    const themes = loadThemes(chrome);
    await themes.setOriginal(true);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('off');
    expect(chrome.data['hhr-ficha-theme-before-original-v1']).toBe('reading');
    await themes.setOriginal(false);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('reading');
  });

  it('sin vista anterior vuelve a Compacto', async () => {
    const chrome = fakeChrome({'hhr-ficha-theme-v1': 'off'});
    await loadThemes(chrome).setOriginal(false);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('compact');
  });

  it('le deja dicho al script de las listas, en el localStorage de la página', async () => {
    const chrome = fakeChrome({'hhr-ficha-theme-v1': 'compact'});
    const themes = loadThemes(chrome);
    const stop = themes.observe(() => {});
    await flush();
    expect(localStorage.getItem('hhr-eloisa-original')).toBeNull();
    await themes.setOriginal(true);
    expect(localStorage.getItem('hhr-eloisa-original')).toBe('1');
    await themes.setOriginal(false);
    expect(localStorage.getItem('hhr-eloisa-original')).toBeNull();
    stop();
  });

  it('el interruptor dice el estado y alterna', async () => {
    const chrome = fakeChrome({'hhr-ficha-theme-v1': 'compact'});
    const themes = loadThemes(chrome);
    const view = globalThis.HhrViewSwitch.mount({themes});
    await flush();
    const button = document.querySelector('[data-hhr-view-switch]');
    expect(button.hidden).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.textContent).toBe('Vista HHR');
    button.click();
    await flush(); await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('off');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.textContent).toBe('Eloísa original');
    expect(button.getAttribute('aria-label')).toBe('Cambios visuales de la extensión: desactivados, Eloísa original');
    button.click();
    await flush(); await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('compact');
    view.dispose();
    expect(document.querySelector('[data-hhr-view-switch]')).toBeNull();
  });

  it('no aparece hasta saber la vista guardada', () => {
    const themes = {observe: vi.fn(() => () => {}), setOriginal: vi.fn()};
    globalThis.HhrViewSwitch.mount({themes});
    const button = document.querySelector('[data-hhr-view-switch]');
    expect(button.hidden).toBe(true);
    button.click();
    expect(themes.setOriginal).not.toHaveBeenCalled();
  });
  it('una copia anterior que se retira deja el estilo a la copia nueva que ya montó el suyo', () => {
    const themes = {observe: vi.fn(() => () => {}), setOriginal: vi.fn()};
    const older = globalThis.HhrViewSwitch.mount({themes});
    const newer = globalThis.HhrViewSwitch.mount({themes});
    older.dispose();
    expect(document.querySelectorAll('[data-hhr-view-switch]')).toHaveLength(1);
    expect(document.getElementById('hhr-view-switch-style')).not.toBeNull();
    newer.dispose();
    expect(document.getElementById('hhr-view-switch-style')).toBeNull();
  });

  it('oculta el interruptor mediante data-hhr-overlay-open al abrir modales o popovers sin usar body:has() (DEC-086)', async () => {
    const themes = {observe: vi.fn(cb => { cb('compact'); return () => {}; }), setOriginal: vi.fn()};
    const view = globalThis.HhrViewSwitch.mount({themes});
    const button = view.button;
    expect(button.hasAttribute('data-hhr-overlay-open')).toBe(false);

    const modal = document.createElement('div');
    modal.className = 'MuiModal-root';
    document.body.append(modal);
    await flush();
    expect(button.hasAttribute('data-hhr-overlay-open')).toBe(true);

    modal.classList.add('MuiModal-hidden');
    await flush();
    expect(button.hasAttribute('data-hhr-overlay-open')).toBe(false);

    modal.remove();
    await flush();
    const popover = document.createElement('div');
    popover.setAttribute('role', 'presentation');
    popover.innerHTML = '<div class="MuiPopover-paper">Menú</div>';
    document.body.append(popover);
    await flush();
    expect(button.hasAttribute('data-hhr-overlay-open')).toBe(true);

    popover.remove();
    await flush();
    expect(button.hasAttribute('data-hhr-overlay-open')).toBe(false);
    view.dispose();
  });
});

describe('script de las listas en la página', () => {
  const source = readFileSync(path.resolve('extension/listas/hhr-continuous-worklist-main.js'), 'utf8');
  afterEach(() => { delete globalThis.webpackChunk_N_E; });

  it('con Eloísa original no se instala; sin la marca, sí', () => {
    localStorage.setItem('hhr-eloisa-original', '1');
    new Function(source)();
    expect(globalThis.webpackChunk_N_E).toBeUndefined();
    localStorage.removeItem('hhr-eloisa-original');
    new Function(source)();
    expect(globalThis.webpackChunk_N_E).toHaveLength(1);
  });
});
