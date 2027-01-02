// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/salud/health-worker-runtime.js';
import '../../../extension/salud/hhr-connection-badge-runtime.js';

type UpdatedListener = (
  tabId: number,
  changeInfo: { url?: string; status?: string },
  tab: { url?: string }
) => void;

const runtimeModule = (
  globalThis as unknown as {
    HhrHealthTabEventsRuntime: {
      create: (deps: Record<string, unknown>) => { start: () => boolean };
      patternsFromManifest: (manifest: Record<string, unknown>) => string[];
    };
  }
).HhrHealthTabEventsRuntime;

const createFixture = () => {
  const updated: UpdatedListener[] = [];
  const removed: Array<(tabId: number) => void> = [];
  const activated: Array<(info: { tabId: number }) => void> = [];
  const sources = ['https://fichamedico.rayensalud.cl/*', 'https://hospitalizado.rayensalud.cl/*'];
  const chromeApi = {
    runtime: {
      getManifest: vi.fn(() => ({
        content_scripts: [
          { matches: [sources[0]], js: ['contenido/content-fichamedico.js'] },
          { matches: [sources[1]], js: ['contenido/content-gestioncamas.js'] },
          { matches: ['http://localhost:3000/*'], js: ['contenido/content-hhr.js'] },
        ],
      })),
    },
    tabs: {
      query: vi.fn(async () => [] as Array<{ id: number; url: string }>),
      get: vi.fn(async (_tabId: number) => undefined as { id: number; url: string } | undefined),
      onUpdated: { addListener: vi.fn((listener: UpdatedListener) => updated.push(listener)) },
      onRemoved: {
        addListener: vi.fn((listener: (tabId: number) => void) => removed.push(listener)),
      },
      onActivated: {
        addListener: vi.fn((listener: (info: { tabId: number }) => void) =>
          activated.push(listener)
        ),
      },
    },
  };
  const pushHealth = vi.fn(async () => ({ pushed: 1 }));
  const runtime = runtimeModule.create({
    chromeApi,
    pushHealth,
    eventDebounceMs: 20,
    log: vi.fn(),
  });
  return { runtime, chromeApi, pushHealth, sources, updated, removed, activated };
};

describe('health tab events runtime (extension)', () => {
  it('deriva solo las fuentes Eloísa declaradas en el manifest', () => {
    const fixture = createFixture();
    expect(runtimeModule.patternsFromManifest(fixture.chromeApi.runtime.getManifest())).toEqual(
      fixture.sources
    );
  });

  it('agrupa apertura/completitud y revalida también al cerrar tras despertar el worker', async () => {
    vi.useFakeTimers();
    try {
      const fixture = createFixture();
      expect(fixture.runtime.start()).toBe(true);
      fixture.updated[0]?.(
        7,
        { url: 'https://fichamedico.rayensalud.cl/main', status: 'loading' },
        { url: 'https://fichamedico.rayensalud.cl/main' }
      );
      fixture.updated[0]?.(
        7,
        { status: 'complete' },
        { url: 'https://fichamedico.rayensalud.cl/main' }
      );
      await vi.advanceTimersByTimeAsync(21);
      expect(fixture.pushHealth).toHaveBeenCalledTimes(1);
      expect(fixture.pushHealth).toHaveBeenCalledWith('source-tab-updated');

      // onRemoved no entrega URL y puede despertar un worker sin estado en memoria.
      fixture.removed[0]?.(404);
      await vi.advanceTimersByTimeAsync(21);
      expect(fixture.pushHealth).toHaveBeenLastCalledWith('source-tab-removed');

      // Cerrar una pestaña ya observada con URL ajena no dispara un push innecesario.
      fixture.pushHealth.mockClear();
      fixture.updated[0]?.(91, { url: 'https://example.com/news' }, { url: 'https://example.com/news' });
      fixture.removed[0]?.(91);
      await vi.advanceTimersByTimeAsync(21);
      expect(fixture.pushHealth).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('persiste los tabId fuente en storage.session para omitir cierres ajenos tras despertar el Service Worker', async () => {
    vi.useFakeTimers();
    try {
      const store = new Map<string, unknown>();
      const session = {
        get: vi.fn(async (key: string) => (store.has(key) ? { [key]: store.get(key) } : {})),
        set: vi.fn(async (entries: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(entries)) store.set(k, v);
        }),
      };
      const makeWithSession = (tabs: Array<{ id: number; url: string }>) => {
        const fixture = createFixture();
        (fixture.chromeApi as Record<string, unknown>).storage = { session };
        fixture.chromeApi.tabs.query.mockResolvedValue(tabs);
        fixture.runtime.start();
        return fixture;
      };

      // Primera vida del SW: registra pestaña Eloísa #12 en storage.session.
      makeWithSession([{ id: 12, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }]);
      await vi.advanceTimersByTimeAsync(0);
      expect(store.get('hhrHealthSourceTabIdsV1')).toEqual([12]);

      // Segunda vida tras reposo MV3 (memoria vacía): reutiliza storage.session sin tabs.query y omite cierres ajenos #999.
      const woken = makeWithSession([]);
      woken.removed[0]?.(999);
      await vi.advanceTimersByTimeAsync(30);
      expect(woken.chromeApi.tabs.query).not.toHaveBeenCalled();
      expect(woken.pushHealth).not.toHaveBeenCalled();

      // Cerrar la pestaña Eloísa persistida #12 SÍ dispara source-tab-removed y la elimina del registro.
      woken.removed[0]?.(12);
      await vi.advanceTimersByTimeAsync(30);
      expect(woken.pushHealth).toHaveBeenCalledTimes(1);
      expect(woken.pushHealth).toHaveBeenLastCalledWith('source-tab-removed');
      expect(store.get('hhrHealthSourceTabIdsV1')).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('revalida al activar una fuente e ignora la activación de pestañas ajenas', async () => {
    vi.useFakeTimers();
    try {
      const fixture = createFixture();
      fixture.chromeApi.tabs.query.mockResolvedValue([
        { id: 12, url: 'https://hospitalizado.rayensalud.cl/#/bed' },
      ]);
      fixture.chromeApi.tabs.get.mockResolvedValue({ id: 99, url: 'https://example.com/' });
      fixture.runtime.start();
      await Promise.resolve();

      fixture.activated[0]?.({ tabId: 99 });
      await vi.advanceTimersByTimeAsync(21);
      expect(fixture.pushHealth).not.toHaveBeenCalled();
      expect(fixture.chromeApi.tabs.get).toHaveBeenCalledTimes(1);

      // Re-activating the same known unrelated tab skips chrome.tabs.get completely.
      fixture.activated[0]?.({ tabId: 99 });
      await vi.advanceTimersByTimeAsync(21);
      expect(fixture.chromeApi.tabs.get).toHaveBeenCalledTimes(1);

      fixture.activated[0]?.({ tabId: 12 });
      await vi.advanceTimersByTimeAsync(21);
      expect(fixture.pushHealth).toHaveBeenCalledWith('source-tab-activated');
    } finally {
      vi.useRealTimers();
    }
  });

  it('omite sondeos en navegación SPA entre fichas y en /auth/*, pero revalida al cruzar auth o recargar (DEC-092)', async () => {
    vi.useFakeTimers();
    try {
      const fixture = createFixture();
      fixture.chromeApi.tabs.query.mockResolvedValue([
        { id: 5, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' },
        { id: 6, url: 'https://fichamedico.rayensalud.cl/auth/signin' },
      ]);
      fixture.runtime.start();
      await Promise.resolve();

      // Abrir ficha y cambiar de paciente vía SPA (sin status: complete ni cruce de /auth/): 0 pushes.
      fixture.updated[0]?.(
        5,
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/101' },
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/101' }
      );
      fixture.updated[0]?.(
        5,
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/102' },
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/102' }
      );
      // Recarga o activación sobre /auth/signin tampoco dispara sondeos ociosos.
      fixture.updated[0]?.(
        6,
        { status: 'complete' },
        { url: 'https://fichamedico.rayensalud.cl/auth/signin' }
      );
      fixture.activated[0]?.({ tabId: 6 });
      await vi.advanceTimersByTimeAsync(30);
      expect(fixture.pushHealth).not.toHaveBeenCalled();

      // Al iniciar sesión (cruzar /auth/ -> /dashboard/*) revalida de inmediato.
      fixture.updated[0]?.(
        6,
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' },
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
      );
      await vi.advanceTimersByTimeAsync(30);
      expect(fixture.pushHealth).toHaveBeenCalledTimes(1);
      expect(fixture.pushHealth).toHaveBeenLastCalledWith('source-tab-updated');

      // Una recarga completa (F5) sobre la ficha también revalida.
      fixture.updated[0]?.(
        5,
        { status: 'complete' },
        { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/102' }
      );
      await vi.advanceTimersByTimeAsync(30);
      expect(fixture.pushHealth).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('difiere el primer sondeo pasivo del badge hasta idle y lo cancela si llega un push del worker o force=true (DEC-092)', async () => {
    vi.useFakeTimers();
    const badgeModule = (
      globalThis as unknown as {
        HhrConnectionBadgeRuntime: {
          create: (deps: Record<string, unknown>) => {
            refreshOperationsConnectionBadge: (bar: unknown, force?: boolean, report?: unknown) => Promise<unknown>;
            dispose: () => void;
          };
        };
        HhrConnectionPresentation?: unknown;
      }
    ).HhrConnectionBadgeRuntime;
    const prevPresentation = (globalThis as unknown as { HhrConnectionPresentation?: unknown }).HhrConnectionPresentation;
    const renderBadgeReport = vi.fn((_bar, report) => report);
    const renderBadgeUnavailable = vi.fn(() => null);
    (globalThis as unknown as { HhrConnectionPresentation?: unknown }).HhrConnectionPresentation = {
      renderBadgeReport,
      renderBadgeUnavailable,
    };
    const sendMessage = vi.fn(async () => ({ fichaMedico: { status: 'ready' } }));
    const bar = { isConnected: true, __hhrRoot: { querySelector: () => ({}) } };
    const badge = badgeModule.create({
      runtimeMessages: { EXTENSION_HEALTH_REQUEST: 'RAYEN_EXTENSION_HEALTH_REQUEST' },
      sendMessage,
      connectionInitials: () => 'DO',
      connectionTimeLabel: () => '09:00',
    });
    try {
      // 1. Primer refresco pasivo difiere el IPC; si llega un push antes de idle, no envía IPC redundante.
      const passive = badge.refreshOperationsConnectionBadge(bar, false, null);
      expect(sendMessage).not.toHaveBeenCalled();
      const pushed = { fichaMedico: { status: 'ready' }, source: 'push' };
      await badge.refreshOperationsConnectionBadge(bar, true, pushed);
      await passive;
      await vi.advanceTimersByTimeAsync(500);
      expect(sendMessage).not.toHaveBeenCalled();
      expect(renderBadgeReport).toHaveBeenCalledWith(bar, pushed, expect.any(Object));

      // 2. En una barra nueva sin push, force=true dispara IPC inmediatamente; sin force, corre al llegar idle.
      const bar2 = { isConnected: true, __hhrRoot: { querySelector: () => ({}) } };
      const passive2 = badge.refreshOperationsConnectionBadge(bar2, false, null);
      expect(sendMessage).not.toHaveBeenCalled();
      await badge.refreshOperationsConnectionBadge(bar2, true, null);
      await passive2;
      expect(sendMessage).toHaveBeenCalledTimes(1);

      const bar3 = { isConnected: true, __hhrRoot: { querySelector: () => ({}) } };
      const passive3 = badge.refreshOperationsConnectionBadge(bar3, false, null);
      expect(sendMessage).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(200);
      await passive3;
      expect(sendMessage).toHaveBeenCalledTimes(2);
    } finally {
      badge.dispose();
      (globalThis as unknown as { HhrConnectionPresentation?: unknown }).HhrConnectionPresentation = prevPresentation;
      vi.useRealTimers();
    }
  });

  it('aplica cooldown de 15 s por pestaña en source-tab-activated y lo reinicia tras onUpdated (DEC-192)', async () => {
    vi.useFakeTimers();
    try {
      const fixture = createFixture();
      fixture.chromeApi.tabs.query.mockResolvedValue([
        { id: 12, url: 'https://hospitalizado.rayensalud.cl/#/bed' },
      ]);
      fixture.runtime.start();
      await Promise.resolve();

      fixture.activated[0]?.({ tabId: 12 });
      await vi.advanceTimersByTimeAsync(25);
      expect(fixture.pushHealth).toHaveBeenCalledTimes(1);

      // Reactivar la misma pestaña 2 s después no re-sondea dentro del cooldown de 15 s.
      await vi.advanceTimersByTimeAsync(2000);
      fixture.activated[0]?.({ tabId: 12 });
      await vi.advanceTimersByTimeAsync(25);
      expect(fixture.pushHealth).toHaveBeenCalledTimes(1);

      // Pasados 15 s vuelve a permitir push en activación.
      await vi.advanceTimersByTimeAsync(15_000);
      fixture.activated[0]?.({ tabId: 12 });
      await vi.advanceTimersByTimeAsync(25);
      expect(fixture.pushHealth).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-verifica el indicador al volver a la pestaña o recuperar red cuando estaba desconectado, sin sondear en OFF ni en cambio breve ya listo (DEC-214)', async () => {
    vi.useFakeTimers();
    const badgeModule = (
      globalThis as unknown as {
        HhrConnectionBadgeRuntime: {
          create: (deps: Record<string, unknown>) => {
            refreshOperationsConnectionBadge: (bar: unknown, force?: boolean, report?: unknown) => Promise<unknown>;
            dispose: () => void;
          };
        };
        HhrConnectionPresentation?: unknown;
      }
    ).HhrConnectionBadgeRuntime;
    const prevPresentation = (globalThis as unknown as { HhrConnectionPresentation?: unknown }).HhrConnectionPresentation;
    const renderBadgeReport = vi.fn((bar: { dataset: Record<string, string> }, report: { gestionCamas?: { status?: string } }) => {
      bar.dataset.connectionState = report?.gestionCamas?.status === 'ready' ? 'ready' : 'degraded';
      return report;
    });
    (globalThis as unknown as { HhrConnectionPresentation?: unknown }).HhrConnectionPresentation = {
      renderBadgeReport,
      renderBadgeUnavailable: vi.fn(() => null),
    };
    const visListeners: Array<() => void> = [];
    const onlineListeners: Array<() => void> = [];
    const fakeDoc = {
      visibilityState: 'visible',
      addEventListener: vi.fn((event: string, fn: () => void) => { if (event === 'visibilitychange') visListeners.push(fn); }),
      removeEventListener: vi.fn(),
    };
    const fakeWin = {
      addEventListener: vi.fn((event: string, fn: () => void) => { if (event === 'online') onlineListeners.push(fn); }),
      removeEventListener: vi.fn(),
    };
    let clock = 10_000;
    const sendMessage = vi.fn(async () => ({
      fichaMedico: { status: 'ready' },
      gestionCamas: { status: 'ready' },
    }));
    const bar = { isConnected: true, dataset: {} as Record<string, string>, __hhrRoot: { querySelector: () => ({}) } };
    const badge = badgeModule.create({
      runtimeMessages: { EXTENSION_HEALTH_REQUEST: 'RAYEN_EXTENSION_HEALTH_REQUEST' },
      sendMessage,
      connectionInitials: () => 'DO',
      connectionTimeLabel: () => '09:00',
      documentRef: fakeDoc,
      windowRef: fakeWin,
      now: () => clock,
    });
    try {
      // Arranca en estado degradado (Gestión de Camas pendiente).
      await badge.refreshOperationsConnectionBadge(bar, true, {
        fichaMedico: { status: 'ready' },
        gestionCamas: { status: 'missing' },
      });
      expect(bar.dataset.connectionState).toBe('degraded');
      expect(sendMessage).not.toHaveBeenCalled();

      // El usuario cambia a otra pestaña y vuelve 3 s después: re-verifica automáticamente y pasa a ready.
      fakeDoc.visibilityState = 'hidden';
      visListeners[0]?.();
      clock += 3000;
      fakeDoc.visibilityState = 'visible';
      visListeners[0]?.();
      await vi.advanceTimersByTimeAsync(260);
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(bar.dataset.connectionState).toBe('ready');

      // Ya estando ready, un cambio breve (< 15 s) no genera ningún IPC extra.
      fakeDoc.visibilityState = 'hidden';
      visListeners[0]?.();
      clock += 4000;
      fakeDoc.visibilityState = 'visible';
      visListeners[0]?.();
      await vi.advanceTimersByTimeAsync(260);
      expect(sendMessage).toHaveBeenCalledTimes(1);

      // En standby OFF no dispara re-sondeos automáticos en segundo plano.
      bar.dataset.connectionState = 'degraded';
      bar.dataset.hhrOpsStandby = 'off';
      clock += 5000;
      onlineListeners[0]?.();
      await vi.advanceTimersByTimeAsync(260);
      expect(sendMessage).toHaveBeenCalledTimes(1);
    } finally {
      badge.dispose();
      expect(fakeDoc.removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
      expect(fakeWin.removeEventListener).toHaveBeenCalledWith('online', expect.any(Function));
      (globalThis as unknown as { HhrConnectionPresentation?: unknown }).HhrConnectionPresentation = prevPresentation;
      vi.useRealTimers();
    }
  });
});
