// @vitest-environment-options { "url": "https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse" }
// Wu Wei idle-runtime hygiene (DEC-112): zero 10s polling in worklist drawer, self-retiring lazy loaders,
// and coalesced overlay detection in the view switch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/listas/hhr-worklist-drawer.js';
import '../../../extension/centro/hhr-view-switch.js';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('higiene de runtime ocioso (DEC-112)', () => {
  it('hhr-worklist-drawer actualiza clima por IntersectionObserver sin setInterval ni reflujo cuando está cerrado', async () => {
    const intervalSpy = vi.spyOn(globalThis, 'setInterval');
    let ioCallback = null;
    const disconnectIo = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb) { ioCallback = cb; }
      observe() {}
      disconnect() { disconnectIo(); }
    });
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    globalThis.HhrFavoriteLinks = { create: () => document.createElement('div') };

    const forecast = {
      current: 23,
      code: 1,
      wind: 18,
      isDay: true,
      updatedAt: Date.now(),
      bands: [
        { min: 19, max: 24, rain: 10, gust: 25 },
        { min: 20, max: 25, rain: 20, gust: 28 },
        { min: 18, max: 23, rain: 15, gust: 22 },
      ],
    };
    const fetchWeather = vi.fn(async () => forecast);
    const manager = globalThis.HhrWorklistDrawer.create({ fetchWeather });
    const drawer = document.createElement('aside');
    document.body.append(drawer);

    manager.decorate(drawer);
    await flush();

    // Closed drawer (never intersected): zero setInterval timers and zero weather fetches.
    expect(intervalSpy).not.toHaveBeenCalled();
    expect(fetchWeather).not.toHaveBeenCalled();

    // Opening drawer fires IntersectionObserver -> single immediate weather fetch.
    ioCallback([{ isIntersecting: true }]);
    await vi.waitFor(() => expect(fetchWeather).toHaveBeenCalledTimes(1));
    expect(drawer.querySelector('.hhr-weather-temperature')?.textContent).toBe('23 °C');

    // Closing drawer pauses without refetching; dispose disconnects IntersectionObserver.
    ioCallback([{ isIntersecting: false }]);
    manager.dispose();
    expect(disconnectIo).toHaveBeenCalledTimes(1);
    delete globalThis.HhrFavoriteLinks;
  });

  it('clinical-checklist-loader detecta navegación SPA sin watchTree y retira todos sus listeners tras cargar', async () => {
    delete globalThis.hhrClinicalChecklistLoaderInstalled;
    delete globalThis.hhrClinicalChecklistDialogInstalled;
    delete globalThis.HhrChecklistDialog;

    const watchTreeSpy = vi.fn(() => () => {});
    globalThis.HhrDomObserverHub = { watchTree: watchTreeSpy };
    window.history.replaceState(null, '', '/dashboard/encounter-list-nurse');

    const storageListeners = new Set();
    const removeStorageSpy = vi.fn(fn => storageListeners.delete(fn));
    const sendMessage = vi.fn(async msg => {
      if (msg.bundle === 'checklists') globalThis.hhrClinicalChecklistDialogInstalled = true;
      return { ok: true };
    });
    vi.stubGlobal('chrome', {
      runtime: { sendMessage },
      storage: {
        local: { get: vi.fn(async () => ({ 'hhr-clinical-checklists-enabled': true })) },
        onChanged: {
          addListener: fn => storageListeners.add(fn),
          removeListener: removeStorageSpy,
        },
      },
    });
    const removeWinSpy = vi.spyOn(window, 'removeEventListener');

    await import('../../../extension/clinico/clinical-checklist-loader.js?wuwei=' + Date.now());
    await flush();

    expect(watchTreeSpy).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();

    // SPA navigation to a ficha triggers lazy bundle load and retires all loader listeners.
    window.history.replaceState(null, '', '/dashboard/encounter-list/141121');
    window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
    await vi.waitFor(() => expect(globalThis.hhrClinicalChecklistDialogInstalled).toBe(true));
    expect(removeStorageSpy).toHaveBeenCalledTimes(1);
    expect(removeWinSpy).toHaveBeenCalledWith('hhr:fichamedico-locationchange', expect.any(Function));
    expect(removeWinSpy).toHaveBeenCalledWith('popstate', expect.any(Function));

    delete globalThis.HhrDomObserverHub;
    delete globalThis.hhrClinicalChecklistLoaderInstalled;
    delete globalThis.hhrClinicalChecklistDialogInstalled;
    delete globalThis.HhrChecklistDialog;
  });

  it('nursing-handoff-loader retira su listener de captura en document apenas monta el diálogo', async () => {
    delete globalThis.__hhrNursingHandoffLoaderInstalled;
    delete globalThis.__hhrNursingHandoffMounted;
    const removeDocSpy = vi.spyOn(document, 'removeEventListener');

    vi.stubGlobal('chrome', {
      runtime: { sendMessage: vi.fn(async () => ({ ok: true })) },
    });

    await import('../../../extension/entrega-enfermeria/nursing-handoff-loader.js?wuwei=' + Date.now());
    globalThis.__hhrNursingHandoffMounted = true;
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(removeDocSpy).toHaveBeenCalledWith('click', expect.any(Function), true);

    delete globalThis.__hhrNursingHandoffLoaderInstalled;
    delete globalThis.__hhrNursingHandoffMounted;
  });

  it('hhr-view-switch agrupa ráfagas de mutaciones en una sola comprobación microtarea', async () => {
    const themes = { observe: vi.fn(cb => { cb('compact'); return () => {}; }), setOriginal: vi.fn() };
    const view = globalThis.HhrViewSwitch.mount({ themes });
    const querySpy = vi.spyOn(document.body, 'querySelector');
    querySpy.mockClear();

    for (let i = 0; i < 10; i += 1) {
      const node = document.createElement('div');
      node.className = 'noise-' + i;
      document.body.append(node);
    }
    await flush();
    expect(querySpy.mock.calls.length).toBeLessThanOrEqual(1);

    const modal = document.createElement('div');
    modal.className = 'MuiModal-root';
    document.body.append(modal);
    await flush();
    expect(view.button.hasAttribute('data-hhr-overlay-open')).toBe(true);

    view.dispose();
  });
});
