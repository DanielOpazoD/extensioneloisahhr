// @vitest-environment-options { "url": "https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse" }
// Wu Wei idle-runtime hygiene (DEC-112): zero 10s polling in worklist drawer and self-retiring lazy loaders.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/listas/hhr-worklist-drawer.js';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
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
    vi.stubGlobal('localStorage', createPageStorage());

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
    vi.stubGlobal('localStorage', createPageStorage());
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

  it.each([
    ['OFF explícito', [['hhr-eloisa-original', '1']]],
    ['instalación nueva sin preferencias (default OFF · DEC-225)', []],
  ])('en %s omite wrappers MAIN, bundles diferidos, listeners globales y sondas automáticas (DEC-178)', async (_label, entries) => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const readExt = rel => readFileSync(path.resolve('extension', rel), 'utf8');

    const store = new Map(entries);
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
        'salud/hhr-summary-read-main.js',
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
      const withoutThemes = { localStorage: memStorage };
      Function('globalThis', readExt('ficha/hhr-ficha-experience.js'))(withoutThemes);
      Function('globalThis', readExt('entrega-enfermeria/nursing-handoff-preference.js'))(withoutThemes);
      expect(withoutThemes.HhrFichaExperience).toBeUndefined();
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

  it('alterna experiencia, entrega y menús con el observador de tema de la ficha sin perder la protección de episodio (DEC-178)', async () => {
    const { readFileSync } = await import('node:fs');
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    const theme = 'hhr-ficha-theme-v1', handoff = 'hhr-nursing-handoff-enabled';
    const stored = { [theme]: 'off', [handoff]: true };
    const listeners = new Set();
    const get = vi.fn(async key => ({ [key]: stored[key] }));
    const chrome = {
      runtime: { sendMessage: (_msg, reply) => reply({ ok: false }) },
      storage: {
        local: { get, set: async values => {
          Object.assign(stored, values);
          for (const fn of [...listeners]) fn({ [theme]: { newValue: stored[theme] } }, 'local');
        } },
        onChanged: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) },
      },
    };
    const hasVisibleNursingRole = vi.fn(() => true);
    const create = vi.fn(() => ({ hasVisibleNursingRole }));
    const epicrisis = vi.fn();
    const pageStore = new Map();
    const pageStorage = {
      getItem: key => (pageStore.has(key) ? pageStore.get(key) : null),
      setItem: (key, value) => pageStore.set(key, String(value)),
      removeItem: key => pageStore.delete(key),
    };
    const speedWatch = vi.fn(() => ({ stop: vi.fn() }));
    const world = {
      document, location, localStorage: pageStorage, addEventListener: window.addEventListener.bind(window),
      HhrEloisaMap: globalThis.HhrEloisaMap, HhrClinicalFormatters: globalThis.HhrClinicalFormatters, HhrSharedUtils: globalThis.HhrSharedUtils,
      HhrRayenMessageContract: { types: {} }, HhrCenterBundleContract: { getBundle: () => null }, HhrUI: {},
      HhrConnectionLabels: {}, HhrConnectionBadgeRuntime: { create: () => ({ dispose: vi.fn() }) },
      HhrOperationsBarRuntime: { create: () => ({ ensureOperationsBar: vi.fn(), dispose: vi.fn() }) },
      HhrEloisaSpeed: { watch: speedWatch },
      HhrMedicationActionsRuntime: { create },
      HhrDischargeActionsRuntime: { create: () => ({
        ensureCorrectedDischargePrintItems: vi.fn(), ensureNursingMedicalEpicrisisPrintItem: epicrisis, ensureNursingIndicationsPrintItem: vi.fn(),
      }) },
    };
    const run = file => Function('globalThis', 'self', 'chrome', readFileSync('extension/' + file, 'utf8'))(world, world, chrome);
    const change = async value => {
      await world.HhrFichaThemes.save(value);
      await vi.advanceTimersByTimeAsync(100);
    };
    const query = vi.spyOn(document, 'querySelector');
    const menuScans = () => query.mock.calls.filter(([selector]) => selector.includes('[role="menu"]')).length;
    const marked = () => document.documentElement.hasAttribute('data-hhr-handoff-enabled');
    try {
      pageStorage.setItem('hhr-eloisa-original', '1');
      document.body.innerHTML = '<div role="menu"></div>';
      run('ficha/hhr-ficha-themes.js');
      const winEvents = vi.spyOn(window, 'addEventListener');
      const docEvents = vi.spyOn(document, 'addEventListener');
      run('ficha/hhr-ficha-experience.js');
      run('entrega-enfermeria/nursing-handoff-preference.js');
      expect(winEvents).not.toHaveBeenCalled();
      expect(docEvents).not.toHaveBeenCalled();
      expect(listeners.size).toBe(0);
      for (const file of [
        'ficha/hhr-dom-observer-hub.js', 'salud/health-push-ordering-runtime.js', 'centro/hhr-prescription-content-runtime.js',
        'centro/hhr-prescription-ui-lifecycle.js', 'centro/hhr-center-primitives.js', 'centro/hhr-extension-cost.js',
        'ficha/hhr-care-execution.js', 'contenido/content-prescription-print.js',
      ]) run(file);
      await vi.advanceTimersByTimeAsync(100);
      expect(world.HhrFichaExperience).toBeUndefined();
      expect(get.mock.calls).toEqual([[theme]]);
      expect(marked()).toBe(false);
      expect(create).not.toHaveBeenCalled();
      expect(menuScans()).toBe(0);

      const modal = document.createElement('div');
      modal.id = 'hhr-prescription-print-modal';
      modal.dataset.encounterId = '101';
      document.body.append(modal);
      await change('compact');
      // En sesiones clínicas no admin, HhrEloisaSpeed no instala PerformanceObserver continuo (DEC-223).
      expect(speedWatch).not.toHaveBeenCalled();
      const page = world.HhrFichaExperience;
      expect(modal.isConnected).toBe(true);
      expect(marked()).toBe(true);
      expect(create).toHaveBeenCalledTimes(1);
      expect(hasVisibleNursingRole).toHaveBeenCalled();
      expect(epicrisis).toHaveBeenCalledWith(true);
      await change('reading');
      expect(world.HhrFichaExperience).toBe(page);
      expect(create).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event('offline'));
      document.dispatchEvent(new Event('hhr:summary-expired'));
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('hhr:summary-recovered'));
      const finish = page.start('open');
      document.dispatchEvent(new Event('visibilitychange'));
      finish();
      expect(page.snapshot().open[0].state).toBe('interrupted');
      expect(page.counters()).toMatchObject({ cuts: 1, offline: false, expired: 1, recovered: 1, lateReturns: 1 });

      const scans = menuScans(), counts = page.counters();
      const pending = page.start('note');
      hasVisibleNursingRole.mockClear();
      await change('off');
      pending();
      expect(page.snapshot().note[0].state).toBe('interrupted');
      window.history.replaceState(null, '', '/dashboard/encounter-list/102');
      window.dispatchEvent(new Event('popstate'));
      expect(modal.isConnected).toBe(false);
      expect(world.HhrFichaExperience).toBeUndefined();
      expect(marked()).toBe(false);
      expect(listeners.size).toBe(1);
      expect(menuScans()).toBe(scans);
      expect(hasVisibleNursingRole).not.toHaveBeenCalled();
      document.body.replaceChildren();
      epicrisis.mockClear();
      await change('balanced');
      window.dispatchEvent(new Event('offline'));
      document.dispatchEvent(new Event('hhr:summary-expired'));
      document.dispatchEvent(new Event('hhr:summary-recovered'));
      expect(page.counters()).toEqual(counts);
      expect(world.HhrFichaExperience.counters()).toMatchObject({ cuts: 1, expired: 1, recovered: 1 });
      expect(marked()).toBe(true);
      // Sin menú abierto en el DOM, DEC-187 omite el escaneo de acciones de alta hasta abrir un menú.
      expect(epicrisis).not.toHaveBeenCalled();
      expect(create).toHaveBeenCalledTimes(1);
      document.body.innerHTML = '<div role="menu"></div>';
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(100);
      expect(create).toHaveBeenCalledTimes(2);
      expect(epicrisis).toHaveBeenCalledWith(true);
      expect(world.__hhrPrescriptionPrintRuntime.dispose()).toBe(true);
      expect(listeners.size).toBe(0);
      expect(world.HhrFichaExperience).toBeUndefined();
    } finally {
      if (world.__hhrPrescriptionPrintRuntime?.isActive()) world.__hhrPrescriptionPrintRuntime.dispose();
      pageStore.clear();
      for (const key of ['hhrUiActiveInstance', 'hhrPrescriptionPrintState', 'hhrPrescriptionPrintScript', 'hhrHandoffEnabled']) {
        delete document.documentElement.dataset[key];
      }
      vi.useRealTimers();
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

  it('en OFF (Eloísa original) inject-fichamedico omite refrescos pasivos de /api/auth/session y responde BRIDGE_PING local sin consultar red (DEC-186)', async () => {
    const { readFileSync } = await import('node:fs');
    const offStore = new Map([['hhr-eloisa-original', '1']]);
    const fetchSpy = vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: true, session: { token: 'HSP tok', facilityId: '1', healthCarePractitionerId: '10', healthCarePractitionerRoleId: '1' } }),
    }));
    const listeners = new Map();
    const posted = [];
    const fakeWin = {
      location: { origin: 'https://fichamedico.rayensalud.cl', pathname: '/dashboard/encounter-list/42', href: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42' },
      localStorage: { getItem: k => (offStore.has(k) ? offStore.get(k) : null) },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      fetch: fetchSpy,
      history: { pushState() {}, replaceState() {} },
      addEventListener: (type, fn) => { (listeners.get(type) || listeners.set(type, new Set()).get(type)).add(fn); },
      removeEventListener: (type, fn) => { listeners.get(type)?.delete(fn); },
      dispatchEvent: () => {},
      postMessage: msg => { posted.push(msg); },
      setTimeout, clearTimeout,
      __hhrExtensionRuntimeGenerationV1__: 'gen-186',
    };
    const fakeDoc = {
      hidden: false, documentElement: { dataset: {} },
      addEventListener: (type, fn) => { (listeners.get('doc:' + type) || listeners.set('doc:' + type, new Set()).get('doc:' + type)).add(fn); },
    };
    const fakeRoot = {
      ...fakeWin,
      HhrBridgeGeneration: { createMain: () => ({ metadata: () => ({ bridgeProtocolVersion: 1, bridgeGeneration: 'gen-186' }), accept: () => null, post: () => {} }) },
      HhrConnectionRelayRecovery: {
        reactivateMain: () => false,
        installMain: (win, key, handler) => {
          win[key] = { reactivate: () => {}, handler };
        },
      },
      HhrFichaMedicoSessionDomHelpers: { normalizeSessionExpiry: () => Date.now() + 60_000, normalizeSessionRole: () => 'Médico' },
      HhrFichaMedicoReadResilience: { readSession: fn => fn(new AbortController().signal), isNetworkFailure: () => false, describeSessionStatus: () => ({ ready: true, message: '' }) },
    };
    const src = readFileSync('extension/fichamedico/inject-fichamedico.js', 'utf8');
    Function('window', 'document', 'globalThis', 'history', 'URL', 'XMLHttpRequest', 'HTMLAnchorElement', 'CustomEvent', src)(
      fakeWin, fakeDoc, fakeRoot, fakeWin.history, URL, { prototype: { open() {}, setRequestHeader() {} } }, undefined, CustomEvent
    );

    // 1. Al cargar, pageshow, focus y visibilitychange en OFF: 0 llamadas a /api/auth/session.
    for (const ev of ['pageshow', 'focus', 'hhr:fichamedico-locationchange']) {
      for (const fn of listeners.get(ev) || []) fn();
    }
    for (const fn of listeners.get('doc:visibilitychange') || []) fn();
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. RAYEN_FM_BRIDGE_PING sobre el lector fresco (ownReader) confirma conexión sin consultar /api/auth/session.
    for (const fn of listeners.get('message') || []) {
      await fn({ source: fakeWin, origin: fakeWin.location.origin, data: { type: 'RAYEN_FM_BRIDGE_PING', reqId: 'ping-1' } });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(posted).toContainEqual(expect.objectContaining({ type: 'RAYEN_FM_BRIDGE_PONG', reqId: 'ping-1', mainReady: true, reason: 'connected' }));
  });

  it('en OFF inject-fichamedico no parchea URL.createObjectURL, window.open ni HTMLAnchorElement.prototype.click y mantiene el puente sync (DEC-209)', async () => {
    const { readFileSync } = await import('node:fs');
    const offStore = new Map([['hhr-eloisa-original', '1']]);
    const origCreateObjectURL = vi.fn(() => 'blob:native');
    const origWindowOpen = vi.fn(() => null);
    const origAnchorClick = vi.fn();
    const fakeUrl = { createObjectURL: origCreateObjectURL, revokeObjectURL: vi.fn() };
    const fakeAnchor = { prototype: { click: origAnchorClick } };
    const fakeWin = {
      location: { origin: 'https://fichamedico.rayensalud.cl', pathname: '/dashboard/encounter-list/42', href: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42' },
      localStorage: { getItem: k => (offStore.has(k) ? offStore.get(k) : null) },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      fetch: vi.fn(),
      open: origWindowOpen,
      history: { pushState() {}, replaceState() {} },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
      postMessage: () => {},
      setTimeout, clearTimeout,
    };
    const fakeDoc = { hidden: false, documentElement: { dataset: {} }, addEventListener: () => {} };
    const fakeRoot = {
      ...fakeWin,
      HhrBridgeGeneration: { createMain: () => ({ metadata: () => ({}), accept: () => null, post: () => {} }) },
      HhrConnectionRelayRecovery: { reactivateMain: () => false, installMain: (w, k, h) => { w[k] = { reactivate: () => {}, handler: h }; } },
      HhrFichaMedicoSessionDomHelpers: { normalizeSessionExpiry: () => Date.now() + 60_000, normalizeSessionRole: () => 'Médico' },
      HhrFichaMedicoReadResilience: { readSession: fn => fn(new AbortController().signal), isNetworkFailure: () => false, describeSessionStatus: () => ({ ready: true, message: '' }) },
    };
    const src = readFileSync('extension/fichamedico/inject-fichamedico.js', 'utf8');
    Function('window', 'document', 'globalThis', 'history', 'URL', 'XMLHttpRequest', 'HTMLAnchorElement', 'CustomEvent', src)(
      fakeWin, fakeDoc, fakeRoot, fakeWin.history, fakeUrl, { prototype: { open() {}, setRequestHeader() {} } }, fakeAnchor, CustomEvent
    );
    expect(fakeUrl.createObjectURL).toBe(origCreateObjectURL);
    expect(fakeWin.open).toBe(origWindowOpen);
    expect(fakeAnchor.prototype.click).toBe(origAnchorClick);
  });

  it('al pasar ON→OFF limpia atributos root, deja de capturar borradores sin perder texto, cierra recordatorios, remueve ítems de menús y restaura atributos de nombre (DEC-209)', async () => {
    const { readFileSync } = await import('node:fs');
    const readExt = rel => readFileSync('extension/' + rel, 'utf8');

    // 1. hhr-discharge-actions-runtime.dispose remueve los tres ítems inyectados en menús nativos.
    delete globalThis.HhrDischargeActionsRuntime;
    Function(readExt('centro/hhr-discharge-actions-runtime.js'))();
    document.body.innerHTML =
      '<div role="menu">' +
        '<li data-hhr-corrected-discharge-print="true">Imprimir alta corregida</li>' +
        '<li data-hhr-nursing-medical-epicrisis="true">Imprimir epicrisis médica</li>' +
        '<li data-hhr-nursing-all-indications="true">Impresión de Indicaciones médicas</li>' +
        '<li>Imprimir alta médica</li>' +
      '</div>';
    const discharge = globalThis.HhrDischargeActionsRuntime.create({
      documentRef: document, windowRef: window, normalizedText: s => s.trim().toLowerCase(),
      resolveEncounterId: () => '42', showPageNotice: vi.fn(), sendMessage: vi.fn(), runtimeMessages: {},
    });
    discharge.dispose();
    expect(document.querySelector('[data-hhr-corrected-discharge-print]')).toBeNull();
    expect(document.querySelector('[data-hhr-nursing-medical-epicrisis]')).toBeNull();
    expect(document.querySelector('[data-hhr-nursing-all-indications]')).toBeNull();
    expect(document.querySelectorAll('[role="menu"] li')).toHaveLength(1);
    delete globalThis.HhrDischargeActionsRuntime;

    // 2. hhr-ficha-patient-switcher restaura exactamente los atributos nativos previos al liberar.
    delete globalThis.HhrFichaPatientSwitcher;
    Function(readExt('ficha/hhr-ficha-patient-switcher.js'))();
    document.body.innerHTML =
      '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
        '<div class="MuiStack-root"><p class="MuiTypography-root" role="heading" title="Paciente nativo">Paciente Prueba</p></div>' +
      '</div></div></header>';
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster: vi.fn(async () => ({ patients: [] })) });
    switcher.refresh('101', true);
    const nameEl = document.querySelector('#menu-app-bar-element p.MuiTypography-root');
    expect(nameEl.getAttribute('role')).toBe('button');
    expect(nameEl.getAttribute('tabindex')).toBe('0');
    switcher.clear();
    expect(nameEl.getAttribute('role')).toBe('heading');
    expect(nameEl.getAttribute('title')).toBe('Paciente nativo');
    expect(nameEl.hasAttribute('tabindex')).toBe(false);
    expect(nameEl.hasAttribute('data-hhr-patient-switch')).toBe(false);
    delete globalThis.HhrFichaPatientSwitcher;

    // 3. hhr-plan-page-size-main.chosen() devuelve 0 en OFF aunque persista un atributo residual.
    delete globalThis.HhrPlanPageSize;
    const offStore = new Map([['hhr-eloisa-original', '1']]);
    vi.stubGlobal('localStorage', {
      getItem: k => (offStore.has(k) ? offStore.get(k) : null),
      setItem: (k, v) => { offStore.set(String(k), String(v)); },
      removeItem: k => { offStore.delete(k); },
    });
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.documentElement.dataset.hhrPlanHours = '10';
    Function(readExt('ficha/hhr-plan-page-size-main.js'))();
    expect(globalThis.HhrPlanPageSize.chosen(document, window.location)).toBe(0);
    delete document.documentElement.dataset.hhrFichaTheme;
    delete document.documentElement.dataset.hhrPlanHours;
    delete globalThis.HhrPlanPageSize;

    // 4. hhr-ficha-reminders.open() devuelve null en OFF y cierra diálogo abierto al pasar ON→OFF.
    delete globalThis.HhrFichaReminders;
    const listeners = new Set();
    let currentTheme = 'compact';
    globalThis.HhrFichaThemes = {
      cached: () => currentTheme,
      observe: cb => { listeners.add(cb); cb(currentTheme); return () => listeners.delete(cb); },
    };
    offStore.delete('hhr-eloisa-original');
    vi.stubGlobal('chrome', {
      runtime: { id: 'ext-test', sendMessage: (_m, cb) => cb({ ok: true, reminders: [] }) },
      storage: { onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    });
    HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
    HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new Event('close')); };
    Function(readExt('ficha/hhr-ficha-reminders.js'))();
    const dlg = globalThis.HhrFichaReminders.open(window.location);
    expect(dlg?.isConnected).toBe(true);
    currentTheme = 'off';
    offStore.set('hhr-eloisa-original', '1');
    for (const cb of [...listeners]) cb('off');
    expect(document.querySelector('dialog.hhr-reminder-dialog')).toBeNull();
    expect(globalThis.HhrFichaReminders.open(window.location)).toBeNull();
    globalThis.HhrFichaReminders.dispose();
    delete globalThis.HhrFichaReminders;
    delete globalThis.HhrFichaThemes;

    // 5. hhr-ficha-drafts deja de capturar texto al pasar ON→OFF sin borrar lo escrito por el clínico.
    delete globalThis.HhrFichaDrafts;
    let themeObserverCb = null;
    globalThis.HhrDomObserverHub = {
      watchBodyChildren: () => () => {},
      watchRootAttribute: (_attr, cb) => { themeObserverCb = cb; return () => {}; },
    };
    const draftCalls = [];
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'ext-test',
        sendMessage: (msg, cb) => { draftCalls.push(msg); cb({ ok: true, owner: 'o1' }); },
      },
    });
    Function(readExt('contratos/shared-text-dom.js'))();
    Function(readExt('ficha/hhr-ficha-dialog-parts.js'))();
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML =
      '<div class="MuiDialog-paper"><h2>Evolución clínica</h2><textarea></textarea>' +
      '<div class="hhr-draft-offer">Borrador</div></div>';
    Function(readExt('ficha/hhr-ficha-drafts.js'))();
    const ta = document.querySelector('textarea');
    ta.value = 'Evolución en curso';
    delete document.documentElement.dataset.hhrFichaTheme;
    themeObserverCb?.();
    expect(document.querySelector('.hhr-draft-offer')).toBeNull();
    expect(ta.value).toBe('Evolución en curso');
    const callsBeforeInput = draftCalls.length;
    ta.value = 'Evolución en curso actualizada en OFF';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
    expect(draftCalls.length).toBe(callsBeforeInput);
    globalThis.HhrFichaDrafts.dispose();
    delete globalThis.HhrFichaDrafts;
    delete globalThis.HhrDomObserverHub;
  });

  it('activa el optimizador MAIN en vivo al pasar de default OFF a ON vía HHR_ORIGINAL_MODE_CHANGED sin recargar (DEC-226)', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const readExt = rel => readFileSync(path.resolve('extension', rel), 'utf8');
    const store = new Map();
    const memStorage = {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(String(k), String(v)); },
      removeItem: k => { store.delete(k); },
      clear: () => { store.clear(); },
    };
    vi.stubGlobal('localStorage', memStorage);
    const prevFetch = window.fetch;
    const prevXhrOpen = XMLHttpRequest.prototype.open;
    const fakeFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    window.fetch = fakeFetch;
    delete globalThis.HhrEloisaNetOptimizer;
    delete globalThis.HhrEloisaChartWarmup;
    delete globalThis.HhrPlanPageSize;
    try {
      window.history.replaceState(null, '', '/dashboard/encounter-list/141121');
      for (const file of [
        'salud/hhr-summary-read-main.js',
        'salud/hhr-eloisa-net-optimizer-main.js',
        'salud/hhr-eloisa-chart-warmup-main.js',
        'ficha/hhr-plan-page-size-main.js',
      ]) {
        Function(readExt(file))();
      }
      // Fresh default OFF: zero wrappers installed.
      expect(window.fetch).toBe(fakeFetch);
      expect(XMLHttpRequest.prototype.open).toBe(prevXhrOpen);
      expect(globalThis.HhrEloisaNetOptimizer.isEnabled()).toBe(false);

      // User toggles ON from popup/bar -> localStorage cache updates and page receives HHR_ORIGINAL_MODE_CHANGED { off: false }.
      memStorage.removeItem('hhr-eloisa-original');
      memStorage.setItem('hhr-ficha-theme-cache-v1', 'compact');
      window.dispatchEvent(new MessageEvent('message', {
        source: window,
        origin: window.location.origin,
        data: { type: 'HHR_ORIGINAL_MODE_CHANGED', off: false },
      }));
      expect(globalThis.HhrEloisaNetOptimizer.isEnabled()).toBe(true);
      expect(window.fetch).not.toBe(fakeFetch);
    } finally {
      window.fetch = prevFetch;
      XMLHttpRequest.prototype.open = prevXhrOpen;
      delete globalThis.HhrEloisaNetOptimizer;
      delete globalThis.HhrEloisaChartWarmup;
      delete globalThis.HhrPlanPageSize;
    }
  });
});
