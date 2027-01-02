// Main-bar ON/OFF visual toggle (DEC-151): switches all extension visual changes OFF/ON while keeping the main bar
// docked in Eloísa's header, remembers the previous density mode, and signals the page-world worklist script.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';

function fakeChrome(initial = {}) {
  const data = { ...initial };
  const listeners = new Set();
  return {
    data,
    runtime: { getURL: p => 'chrome-extension://test/' + p },
    storage: {
      local: {
        get: async keys => Object.fromEntries([].concat(keys).map(key => [key, data[key]])),
        set: async values => {
          const changes = Object.fromEntries(
            Object.entries(values).map(([key, value]) => [key, { oldValue: data[key], newValue: value }])
          );
          Object.assign(data, values);
          listeners.forEach(listener => listener(changes, 'local'));
        },
      },
      onChanged: {
        addListener: listener => listeners.add(listener),
        removeListener: listener => listeners.delete(listener),
        size: () => listeners.size,
      },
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

function mountNativeHeader() {
  const header = document.createElement('header');
  header.className = 'MuiAppBar-root';
  const toolbar = document.createElement('div');
  toolbar.className = 'MuiToolbar-root';
  const slot = document.createElement('div');
  const trigger = document.createElement('button');
  trigger.setAttribute('aria-controls', 'menu-appbar');
  trigger.innerHTML = '<div>P</div><div><span>Profesional Prueba</span><span>Médico</span></div>';
  slot.append(trigger);
  toolbar.append(slot);
  header.append(toolbar);
  document.body.append(header);
  return { header, trigger };
}

function createBarRuntime(chrome, themes, reloadPage = vi.fn(), onAccountActionError = vi.fn(), extras = {}) {
  const openCenterModule = extras.openCenterModule || vi.fn();
  const runtime = globalThis.HhrOperationsBarRuntime.create({
    documentRef: document,
    windowRef: window,
    chromeApi: chrome,
    ui: globalThis.HhrUI,
    uiLifecycle: { takeBar: id => document.getElementById(id), markBar: () => {} },
    runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
    sendMessage: vi.fn(async () => ({ available: false })),
    openCenterModule,
    refreshOperationsConnectionBadge: vi.fn(async () => {}),
    isHeaderReplacementEnabled: () => themes?.cached?.() !== 'off',
    fichaThemes: themes,
    reloadPage,
    onAccountActionError,
    ...extras,
  });
  return { runtime, reloadPage, openCenterModule };
}

// The page's localStorage, which this test window does not have.
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => (items.has(key) ? items.get(key) : null),
      setItem: (key, value) => items.set(key, String(value)),
      removeItem: key => items.delete(key),
      clear: () => items.clear(),
    },
  });
});

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  delete globalThis.chrome;
  delete globalThis.HhrFichaThemes;
  vi.unstubAllGlobals();
});

describe('modo Eloísa original e interruptor único en barra principal (DEC-151)', () => {
  it('arranca en OFF por defecto en instalaciones nuevas y activa Compacto al encender (DEC-225)', async () => {
    const chrome = fakeChrome({});
    const themes = loadThemes(chrome);
    expect(themes.cached()).toBe('off');
    const seen = [];
    const stop = themes.observe(theme => seen.push(theme));
    await flush();
    expect(seen).toEqual(['off']);
    expect(localStorage.getItem('hhr-eloisa-original')).toBe('1');
    expect(localStorage.getItem('hhr-ficha-theme-cache-v1')).toBeNull();
    await themes.setOriginal(false);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('compact');
    expect(localStorage.getItem('hhr-eloisa-original')).toBeNull();
    expect(localStorage.getItem('hhr-ficha-theme-cache-v1')).toBe('compact');
    stop();
  });

  it('el popup extension-status.html arranca en OFF por defecto sin preferencia guardada (DEC-225)', async () => {
    const html = readFileSync(path.resolve('extension/extension-status.html'), 'utf8');
    const js = readFileSync(path.resolve('extension/estado/extension-status.js'), 'utf8');
    document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
    const chrome = fakeChrome({});
    chrome.runtime.getManifest = () => ({ version: '0.48.992' });
    globalThis.chrome = chrome;
    new Function(js)();
    await flush();
    const btn = document.getElementById('eloisa-mode-toggle');
    expect(btn.getAttribute('aria-checked')).toBe('false');
    expect(document.getElementById('eloisa-mode-state')?.textContent).toBe('OFF');
    btn.click();
    await flush();
    await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('compact');
    expect(btn.getAttribute('aria-checked')).toBe('true');
    expect(document.getElementById('eloisa-mode-state')?.textContent).toBe('ON');
  });

  it('apagar recuerda la vista y encender la devuelve', async () => {
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'reading' });
    const themes = loadThemes(chrome);
    await themes.setOriginal(true);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('off');
    expect(chrome.data['hhr-ficha-theme-before-original-v1']).toBe('reading');
    await themes.setOriginal(false);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('reading');
  });

  it('una lectura inicial atrasada no cambia la vista guardada para la próxima navegación (DEC-151)', async () => {
    const chrome = fakeChrome();
    let resolve;
    chrome.storage.local.get = () => new Promise(done => { resolve = done; });
    const themes = loadThemes(chrome), listener = vi.fn();
    const stop = themes.observe(listener);
    await themes.save('off');
    resolve({ 'hhr-ficha-theme-v1': 'compact' });
    await flush();
    expect(themes.cached()).toBe('off');
    expect(listener.mock.calls).toEqual([['off']]);
    stop();
  });

  it('sin vista anterior vuelve a Compacto', async () => {
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'off' });
    await loadThemes(chrome).setOriginal(false);
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('compact');
  });

  it('le deja dicho al script de las listas, en el localStorage de la página', async () => {
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'compact' });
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

  it('el botón ON/OFF restaura la cuenta nativa en Eloísa, libera atajos, mantiene herramientas propias de la barra y recarga (DEC-151, DEC-152, DEC-209)', async () => {
    const { header, trigger } = mountNativeHeader();
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'reading' });
    const themes = loadThemes(chrome);
    const reloadSnapshots = [];
    const reloadPage = vi.fn(() => {
      reloadSnapshots.push({
        theme: chrome.data['hhr-ficha-theme-v1'],
        originalFlag: localStorage.getItem('hhr-eloisa-original'),
      });
    });
    const { runtime, openCenterModule } = createBarRuntime(chrome, themes, reloadPage);

    const bar = runtime.ensureOperationsBar('141121');
    await flush();
    const shadow = bar.shadowRoot;
    const toggle = shadow.querySelector('.hhr-ops-view-toggle');

    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(toggle.querySelector('.view-toggle-state')?.textContent).toBe('ON');
    expect(bar.dataset.hhrOpsSlot).toBe('appbar');
    expect(header.hasAttribute('data-hhr-ops-header')).toBe(true);
    expect(trigger.hasAttribute('data-hhr-ops-replaced-account')).toBe(true);

    // Apagar persiste storage/localStorage antes de recargar (DEC-152) y libera el encabezado nativo de Eloísa (DEC-209).
    toggle.click();
    await flush();
    await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('off');
    expect(localStorage.getItem('hhr-eloisa-original')).toBe('1');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.querySelector('.view-toggle-state')?.textContent).toBe('OFF');
    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(reloadSnapshots[0]).toEqual({ theme: 'off', originalFlag: '1' });

    // En OFF la barra flota fuera de React sin reemplazar la cuenta nativa de Eloísa, sin atajos globales, pero con Recetas/Centro HHR disponibles al clic.
    runtime.updateOperationsBarPosition(bar);
    expect(bar.dataset.hhrOpsStandby).toBe('off');
    expect(bar.dataset.hhrOpsSlot).toBeUndefined();
    expect(bar.parentElement).toBe(document.body);
    expect(header.hasAttribute('data-hhr-ops-header')).toBe(false);
    expect(trigger.hasAttribute('data-hhr-ops-replaced-account')).toBe(false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'R', code: 'KeyR', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).not.toHaveBeenCalled();

    shadow.querySelector('.brand').click();
    expect(openCenterModule).toHaveBeenCalledWith(undefined, '141121', shadow.querySelector('.brand'));

    // Volver a encender recupera la densidad anterior (reading), vuelve al encabezado y recarga.
    toggle.click();
    await flush();
    await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('reading');
    expect(localStorage.getItem('hhr-eloisa-original')).toBeNull();
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(toggle.querySelector('.view-toggle-state')?.textContent).toBe('ON');
    expect(bar.dataset.hhrOpsStandby).toBeUndefined();
    expect(bar.dataset.hhrOpsSlot).toBe('appbar');
    expect(header.hasAttribute('data-hhr-ops-header')).toBe(true);
    expect(reloadPage).toHaveBeenCalledTimes(2);
    expect(reloadSnapshots[1]).toEqual({ theme: 'reading', originalFlag: null });

    // Al desmontar la barra se libera el observador de almacenamiento.
    expect(chrome.storage.onChanged.size()).toBe(1);
    runtime.dispose();
    expect(chrome.storage.onChanged.size()).toBe(0);
  });

  it('bloquea el apagado si hay un guardado o edición clínica pendiente en Centro HHR (DEC-209)', async () => {
    mountNativeHeader();
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'compact' });
    const themes = loadThemes(chrome);
    const notice = vi.fn();
    const reloadPage = vi.fn();
    const { runtime } = createBarRuntime(chrome, themes, reloadPage, notice, {
      canToggleView: () => 'Hay un guardado pendiente en Centro HHR.',
    });
    const bar = runtime.ensureOperationsBar('141121');
    await flush();
    bar.shadowRoot.querySelector('.hhr-ops-view-toggle').click();
    await flush();
    await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('compact');
    expect(reloadPage).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith('Hay un guardado pendiente en Centro HHR.');
    runtime.dispose();
  });

  it('el interruptor de respaldo en el popup extension-status.html alterna entre ON y OFF (DEC-209)', async () => {
    const html = readFileSync(path.resolve('extension/extension-status.html'), 'utf8');
    const js = readFileSync(path.resolve('extension/estado/extension-status.js'), 'utf8');
    document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'reading' });
    chrome.runtime.getManifest = () => ({ version: '0.48.975' });
    globalThis.chrome = chrome;
    new Function(js)();
    await flush();

    const btn = document.getElementById('eloisa-mode-toggle');
    expect(btn.getAttribute('aria-checked')).toBe('true');
    btn.click();
    await flush();
    await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('off');
    expect(chrome.data['hhr-ficha-theme-before-original-v1']).toBe('reading');
    expect(btn.getAttribute('aria-checked')).toBe('false');

    btn.click();
    await flush();
    await flush();
    expect(chrome.data['hhr-ficha-theme-v1']).toBe('reading');
    expect(btn.getAttribute('aria-checked')).toBe('true');
  });

  it.each([false, true])('conserva la página si se pierde la red al cambiar de vista, durante el guardado=%s (DEC-152)', async during => {
    mountNativeHeader();
    const chrome = fakeChrome({});
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(during);
    const themes = loadThemes(chrome);
    const notice = vi.fn();
    const { runtime, reloadPage } = createBarRuntime(chrome, themes, undefined, notice);
    try {
      const toggle = runtime.ensureOperationsBar('141121').shadowRoot.querySelector('.hhr-ops-view-toggle');
      await flush();
      toggle.click();
      online.mockReturnValue(false);
      await flush();
      await flush();
      expect(reloadPage).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith(expect.stringContaining(during ? 'Vista guardada' : 'Sin conexión'));
      expect(chrome.data['hhr-ficha-theme-v1']).toBe(during ? 'compact' : undefined);
      expect(toggle.disabled).toBe(false);
      online.mockReturnValue(true);
      window.dispatchEvent(new Event('online'));
      await flush();
      expect(reloadPage).not.toHaveBeenCalled();
      toggle.click();
      await flush();
      await flush();
      expect(reloadPage).toHaveBeenCalledOnce();
    } finally { runtime.dispose(); online.mockRestore(); }
  });

  it('save() refleja localStorage de inmediato sin depender de onChanged y no recarga si falla el guardado (DEC-152)', async () => {
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'compact' });
    const themes = loadThemes(chrome);
    await themes.save('off');
    expect(localStorage.getItem('hhr-eloisa-original')).toBe('1');
    await themes.save('compact');
    expect(localStorage.getItem('hhr-eloisa-original')).toBeNull();

    const failingThemes = {
      cached: () => 'compact',
      observe: cb => { cb('compact'); return () => {}; },
      setOriginal: vi.fn(async () => { throw new Error('storage failed'); }),
    };
    const { runtime, reloadPage } = createBarRuntime(chrome, failingThemes);
    const bar = runtime.ensureOperationsBar('141121');
    bar.shadowRoot.querySelector('.hhr-ops-view-toggle').click();
    await flush();
    await flush();
    expect(failingThemes.setOriginal).toHaveBeenCalledTimes(1);
    expect(reloadPage).not.toHaveBeenCalled();
    runtime.dispose();
  });

  it('no existe interruptor flotante de esquina previo al inicio de sesión (DEC-151)', () => {
    const manifest = JSON.parse(readFileSync(path.resolve('extension/manifest.json'), 'utf8'));
    const scripts = manifest.content_scripts.flatMap(entry => entry.js || []);
    expect(scripts).not.toContain('centro/hhr-view-switch.js');
    expect(document.querySelector('[data-hhr-view-switch]')).toBeNull();
  });

  it('deduplica storage.local.get y onChanged entre múltiples observadores de HhrFichaThemes (DEC-220)', async () => {
    const chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'compact' });
    const getSpy = vi.spyOn(chrome.storage.local, 'get');
    const addSpy = vi.spyOn(chrome.storage.onChanged, 'addListener');
    const removeSpy = vi.spyOn(chrome.storage.onChanged, 'removeListener');
    const themes = loadThemes(chrome);
    const seen = [[], [], [], []];
    const stops = seen.map(bucket => themes.observe(theme => bucket.push(theme)));
    await flush();
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(addSpy).toHaveBeenCalledTimes(1);
    for (const bucket of seen) expect(bucket).toEqual(['compact']);

    await themes.save('off');
    await flush();
    for (const bucket of seen) expect(bucket).toEqual(['compact', 'off']);

    stops.forEach(stop => stop());
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });
});

describe('script de las listas en la página', () => {
  const source = readFileSync(path.resolve('extension/listas/hhr-continuous-worklist-main.js'), 'utf8');
  afterEach(() => { delete globalThis.webpackChunk_N_E; });

  it('sin preferencia (default OFF) ni en Eloísa original se instala; con tema activo sí (DEC-225)', () => {
    localStorage.clear();
    new Function(source)();
    expect(globalThis.webpackChunk_N_E).toBeUndefined();
    localStorage.setItem('hhr-eloisa-original', '1');
    new Function(source)();
    expect(globalThis.webpackChunk_N_E).toBeUndefined();
    localStorage.removeItem('hhr-eloisa-original');
    localStorage.setItem('hhr-ficha-theme-cache-v1', 'compact');
    new Function(source)();
    expect(globalThis.webpackChunk_N_E).toHaveLength(1);
  });
});
