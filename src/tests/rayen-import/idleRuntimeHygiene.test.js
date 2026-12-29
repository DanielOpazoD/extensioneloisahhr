// @vitest-environment-options { "url": "https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse" }
// Wu Wei idle-runtime hygiene (DEC-112): zero 10s polling in worklist drawer and self-retiring lazy loaders.
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/listas/hhr-worklist-drawer.js';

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

  it('en OFF (Eloísa original) omite wrappers MAIN, bundles diferidos, listeners globales y sondas automáticas (DEC-178)', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const readExt = rel => readFileSync(path.resolve('extension', rel), 'utf8');

    const store = new Map([['hhr-eloisa-original', '1']]);
    const memStorage = {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(String(k), String(v)); },
      removeItem: k => { store.delete(k); },
      clear: () => { store.clear(); },
    };
    vi.stubGlobal('localStorage', memStorage);
    const prevFetch = window.fetch;
    const prevXhrOpen = XMLHttpRequest.prototype.open;
    const prevPush = history.pushState;
    const prevReplace = history.replaceState;
    const prevTaDesc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    const prevInDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    const fakeFetch = vi.fn();
    window.fetch = fakeFetch;

    delete globalThis.HhrEloisaNetOptimizer;
    delete globalThis.HhrEloisaChartWarmup;
    delete globalThis.HhrPlanPageSize;
    delete globalThis.HhrFichaSignatureMain;
    delete globalThis.HhrFichaDischargeCaretMain;
    delete globalThis.HhrFichaLoadingStage;
    delete globalThis.HhrPlanHours;
    delete globalThis.HhrFichaTextSize;
    delete globalThis.hhrClinicalChecklistLoaderInstalled;
    delete globalThis.hhrClinicalChecklistDialogInstalled;
    delete globalThis.HhrChecklistDialog;
    delete globalThis.HhrNurseTemplatesEntry;
    delete globalThis.__hhrNursingHandoffLoaderInstalled;
    delete globalThis.HhrFichaReminders;

    const sendMessage = vi.fn(async () => ({ ok: true }));
    const storageGet = vi.fn(async () => ({ 'hhr-clinical-checklists-enabled': true, 'hhr-ficha-text-size-v1': 'comfortable' }));
    vi.stubGlobal('chrome', {
      runtime: { id: 'ext-off-test', sendMessage, getURL: p => `chrome-extension://ext-off-test/${p}` },
      storage: {
        local: { get: storageGet, set: vi.fn(async () => {}) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });
    const addDocSpy = vi.spyOn(document, 'addEventListener');
    const addWinSpy = vi.spyOn(window, 'addEventListener');

    try {
      window.history.replaceState(null, '', '/dashboard/encounter-list/141121');
      // 1. MAIN-world scripts must leave fetch, XHR, history, and input/textarea setters 100% untouched.
      for (const file of [
        'salud/hhr-eloisa-net-optimizer-main.js',
        'salud/hhr-eloisa-chart-warmup-main.js',
        'ficha/hhr-plan-page-size-main.js',
        'ficha/hhr-ficha-signature-main.js',
        'ficha/hhr-ficha-discharge-caret-main.js',
      ]) {
        Function(readExt(file))();
      }
      expect(window.fetch).toBe(fakeFetch);
      expect(XMLHttpRequest.prototype.open).toBe(prevXhrOpen);
      expect(history.pushState).toBe(prevPush);
      expect(history.replaceState).toBe(prevReplace);
      expect(Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set).toBe(prevTaDesc?.set);
      expect(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set).toBe(prevInDesc?.set);
      expect(globalThis.HhrEloisaNetOptimizer.stats().enabled).toBe(false);
      expect(document.querySelector('link[data-hhr-preconnect="back"]')).toBeNull();

      // 2. ISOLATED document_start + document_end loaders attach zero listeners/observers and request zero bundles.
      addDocSpy.mockClear();
      addWinSpy.mockClear();
      for (const file of [
        'ficha/hhr-ficha-loading-dom.js',
        'ficha/hhr-ficha-loading-stage.js',
        'ficha/hhr-plan-hours.js',
        'ficha/hhr-ficha-text-size.js',
        'clinico/clinical-checklist-loader.js',
        'plantillas/hhr-nurse-templates-entry.js',
        'entrega-enfermeria/nursing-handoff-loader.js',
        'ficha/hhr-ficha-reminders.js',
      ]) {
        Function(readExt(file))();
      }
      const offStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'off' } });
      expect(offStage.start()).toBe(false);
      await flush();

      expect(storageGet).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
      expect(document.documentElement.hasAttribute('data-hhr-plan-hours')).toBe(false);
      expect(document.documentElement.hasAttribute('data-hhr-text-comfortable')).toBe(false);
      expect(addDocSpy).not.toHaveBeenCalled();
      expect(addWinSpy).not.toHaveBeenCalled();
      offStage.dispose();

      // Typing in a textarea in OFF must NOT trigger templates bundle load.
      const ta = document.createElement('textarea');
      document.body.append(ta);
      ta.focus();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      expect(sendMessage).not.toHaveBeenCalled();

      // 3. Standby bar controller disconnects its MutationObserver immediately once the bar mounts in appbar.
      Function(readExt('ficha/hhr-dom-observer-hub.js'))();
      Function(readExt('centro/hhr-prescription-content-runtime.js'))();
      const unwatchSpy = vi.fn();
      const watchTreeSpy = vi.fn(() => unwatchSpy);
      const bar = document.createElement('aside');
      bar.id = 'hhr-clinical-operations-bar';
      document.body.append(bar);
      let mounted = false;
      const standby = globalThis.HhrPrescriptionContentRuntime.createStandbyBarController({
        hub: { watchTree: watchTreeSpy },
        barId: 'hhr-clinical-operations-bar',
        isAuthRoute: () => false,
        isStandby: () => true,
        syncBar: () => { if (mounted) bar.dataset.hhrOpsSlot = 'appbar'; },
      });
      standby.start();
      standby.sync();
      expect(watchTreeSpy).toHaveBeenCalledTimes(1);
      expect(unwatchSpy).not.toHaveBeenCalled();
      mounted = true;
      standby.sync();
      expect(unwatchSpy).toHaveBeenCalledTimes(1);
      standby.stop();
    } finally {
      window.fetch = prevFetch;
      globalThis.HhrFichaLoadingStage?.live?.dispose?.();
      delete globalThis.HhrEloisaNetOptimizer;
      delete globalThis.HhrEloisaChartWarmup;
      delete globalThis.HhrPlanPageSize;
      delete globalThis.HhrFichaSignatureMain;
      delete globalThis.HhrFichaDischargeCaretMain;
      delete globalThis.HhrFichaLoadingStage;
      delete globalThis.HhrPlanHours;
      delete globalThis.HhrFichaTextSize;
      delete globalThis.hhrClinicalChecklistLoaderInstalled;
      delete globalThis.hhrClinicalChecklistDialogInstalled;
      delete globalThis.HhrChecklistDialog;
      delete globalThis.HhrNurseTemplatesEntry;
      delete globalThis.__hhrNursingHandoffLoaderInstalled;
      delete globalThis.HhrFichaReminders;
    }
  });

  it('diferencia drift y recordatorios bajo demanda y evita despertar al worker sin recordatorios guardados (DEC-179)', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const readExt = rel => readFileSync(path.resolve('extension', rel), 'utf8');

    vi.useFakeTimers();
    delete globalThis.HhrEloisaDriftSkeleton;
    delete globalThis.HhrFichaReminders;
    delete globalThis.__hhrPendingDriftEvents;
    delete globalThis.HhrPrescriptionContentRuntime;
    Function(readExt('centro/hhr-prescription-content-runtime.js'))();

    const runtime = globalThis.HhrPrescriptionContentRuntime;
    const loadDrift = vi.fn(async () => {
      globalThis.HhrEloisaDriftSkeleton = { installListener: vi.fn(() => ({ dispose: vi.fn() })) };
    });
    const ac = new AbortController();
    const driftWatch = runtime.createLazyDriftWatch({
      windowRef: window, extensionVersion: '0.48.942', isOwned: () => true,
      loadBundle: loadDrift, sendReport: vi.fn(),
    });
    driftWatch.start(ac.signal);
    expect(loadDrift).not.toHaveBeenCalled();
    window.dispatchEvent(new CustomEvent('hhr-eloisa-drift', { detail: { code: 'view_unrecognized' } }));
    await Promise.resolve();
    await Promise.resolve();
    expect(loadDrift).toHaveBeenCalledTimes(1);
    expect(globalThis.HhrEloisaDriftSkeleton.installListener).toHaveBeenCalledTimes(1);
    driftWatch.stop();
    ac.abort();

    // Reminders proxy: zero bundle load when storage has no reminders; loads on demand when opened.
    const onChangedListeners = new Set();
    const stored = { people: { p1: { visits: { '1': { at: 1 } }, reminders: {} } } };
    const loadReminders = vi.fn(async () => {
      globalThis.HhrFichaReminders = {
        open: vi.fn(() => 'opened'),
        check: vi.fn(),
        dispose: vi.fn(),
      };
    });
    const proxyCtl = runtime.createLazyRemindersProxy({
      chromeApi: {
        storage: {
          local: { get: vi.fn(async () => ({ 'hhr-ficha-memory-v1': stored })) },
          onChanged: {
            addListener: fn => onChangedListeners.add(fn),
            removeListener: fn => onChangedListeners.delete(fn),
          },
        },
      },
      loadBundle: loadReminders,
      isOwned: () => true,
    });
    expect(globalThis.HhrFichaReminders.__lazy).toBe(true);
    proxyCtl.armBackground();
    await vi.advanceTimersByTimeAsync(2500);
    expect(loadReminders).not.toHaveBeenCalled();

    // Opening explicitly loads the deferred bundle and forwards to real open().
    const opened = await globalThis.HhrFichaReminders.open(window.location);
    expect(loadReminders).toHaveBeenCalledTimes(1);
    expect(opened).toBe('opened');
    proxyCtl.dispose(false);

    // Worklist print-column skips storage listener in OFF mode.
    const offStore = new Map([['hhr-eloisa-original', '1']]);
    vi.stubGlobal('localStorage', {
      getItem: k => (offStore.has(k) ? offStore.get(k) : null),
      setItem: (k, v) => { offStore.set(String(k), String(v)); },
    });
    delete globalThis.HhrWorklistPrintColumn;
    const addWinSpy = vi.spyOn(window, 'addEventListener');
    Function(readExt('listas/hhr-worklist-print-column.js'))();
    expect(addWinSpy.mock.calls.some(call => call[0] === 'storage')).toBe(false);
    delete globalThis.HhrWorklistPrintColumn;

    delete globalThis.HhrEloisaDriftSkeleton;
    delete globalThis.HhrFichaReminders;
    delete globalThis.HhrPrescriptionContentRuntime;
  });
});
