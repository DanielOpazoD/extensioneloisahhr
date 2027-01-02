// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/salud/health-push-ordering-runtime.js';
import '../../../extension/salud/health-worker-runtime.js';

type HeartbeatRuntime = {
  create: (deps: Record<string, unknown>) => {
    start: () => boolean;
    pushNow: (reason: string) => Promise<{ pushed: number }>;
    pushAfter: (
      handle: (...args: unknown[]) => unknown,
      reason: string,
      reportFromResult?: (result: unknown) => unknown
    ) => (...args: unknown[]) => Promise<unknown>;
  };
  HEALTH_PUSH_MESSAGE_TYPE: string;
  PUBLICATION_SEQUENCE_STORAGE_KEY: string;
};

const runtimeModule = (globalThis as unknown as { HhrHealthHeartbeatRuntime: HeartbeatRuntime })
  .HhrHealthHeartbeatRuntime;

const REPORT = { version: '0.48.0', gestionCamas: { status: 'ready' } };
const PATTERNS = ['http://localhost:3001/*'];

const createFixture = (overrides: Record<string, unknown> = {}) => {
  const alarmListeners: Array<(alarm: { name: string }) => void> = [];
  const sessionValues: Record<string, unknown> = {};
  const chromeApi = {
    alarms: {
      create: vi.fn(),
      get: vi.fn(async () => undefined),
      onAlarm: {
        addListener: vi.fn((listener: (alarm: { name: string }) => void) => {
          alarmListeners.push(listener);
        }),
      },
    },
    runtime: { onInstalled: { addListener: vi.fn() } },
    storage: {
      session: {
        get: vi.fn(async (key: string) => ({ [key]: sessionValues[key] })),
        set: vi.fn(async (values: Record<string, unknown>) => Object.assign(sessionValues, values)),
      },
    },
    tabs: {
      query: vi.fn(async () => [{ id: 3 }, { id: 9 }]),
      sendMessage: vi.fn(async () => undefined),
    },
  };
  const readHealth = vi.fn(async () => REPORT);
  const invalidateHealth = vi.fn();
  const runtime = runtimeModule.create({
    chromeApi,
    readHealth,
    invalidateHealth,
    targetMatchPatterns: PATTERNS,
    log: vi.fn(),
    ...overrides,
  });
  return { runtime, chromeApi, readHealth, invalidateHealth, alarmListeners };
};

describe('health heartbeat runtime (extension)', () => {
  it('does not publish health to unrelated wildcard candidate tabs', async () => {
    const { runtime, chromeApi } = createFixture({
      isTargetTab: (tab: { url?: string }) =>
        tab.url === 'https://deploy-preview-992--testinghhr.netlify.app/census',
    });
    chromeApi.tabs.query.mockImplementation(async () => [
      { id: 3, url: 'https://unrelated.netlify.app/census' },
      { id: 9, url: 'https://deploy-preview-992--testinghhr.netlify.app/census' },
    ]);
    await expect(runtime.pushNow('origin-filter')).resolves.toEqual({ pushed: 1 });
    expect(chromeApi.tabs.sendMessage).toHaveBeenCalledExactlyOnceWith(9, expect.any(Object));
  });

  it('registra la alarma periódica y empuja el reporte en cada latido', async () => {
    const { runtime, chromeApi, alarmListeners } = createFixture();

    expect(runtime.start()).toBe(true);
    await vi.waitFor(() =>
      expect(chromeApi.alarms.create).toHaveBeenCalledWith('hhr-health-heartbeat', {
        periodInMinutes: 1,
      })
    );

    alarmListeners.forEach(listener => listener({ name: 'hhr-health-heartbeat' }));
    await vi.waitFor(() => expect(chromeApi.tabs.sendMessage).toHaveBeenCalledTimes(2));
    expect(chromeApi.tabs.query).toHaveBeenCalledWith({ url: PATTERNS });
    expect(chromeApi.tabs.sendMessage).toHaveBeenCalledWith(3, {
      type: runtimeModule.HEALTH_PUSH_MESSAGE_TYPE,
      report: REPORT,
      reason: 'heartbeat',
      publicationSequence: 1,
    });
  });

  it('ignora alarmas ajenas y tolera pestañas sin content script', async () => {
    const { runtime, chromeApi, alarmListeners, readHealth } = createFixture();
    runtime.start();
    alarmListeners.forEach(listener => listener({ name: 'otra-alarma' }));
    await Promise.resolve();
    expect(readHealth).not.toHaveBeenCalled();

    chromeApi.tabs.sendMessage.mockRejectedValueOnce(new Error('sin content script'));
    await expect(runtime.pushNow('gc-captured')).resolves.toEqual({ pushed: 1 });
  });

  it('invalida una lectura anterior antes de publicar cada transición', async () => {
    const { runtime, readHealth, invalidateHealth } = createFixture();

    await runtime.pushNow('source-tab-updated');

    expect(invalidateHealth).toHaveBeenCalledTimes(1);
    expect(invalidateHealth.mock.invocationCallOrder[0]).toBeLessThan(
      readHealth.mock.invocationCallOrder[0]
    );
  });

  it('suppresses a stale probe that completes after a newer health publication', async () => {
    const releases: Array<(value: unknown) => void> = [];
    const readHealth = vi.fn(
      () =>
        new Promise(resolve => {
          releases.push(resolve);
        })
    );
    const { runtime, chromeApi } = createFixture({ readHealth });

    const stalePush = runtime.pushNow('heartbeat');
    await vi.waitFor(() => expect(readHealth).toHaveBeenCalledTimes(1));
    const freshPush = runtime.pushNow('source-tab-updated');
    await vi.waitFor(() => expect(readHealth).toHaveBeenCalledTimes(2));

    releases[1]?.({ checkedAt: 'fresh' });
    await expect(freshPush).resolves.toEqual({ pushed: 2 });
    releases[0]?.({ checkedAt: 'stale' });
    await expect(stalePush).resolves.toEqual({ pushed: 0 });

    expect(chromeApi.tabs.sendMessage).toHaveBeenCalledTimes(2);
    expect(chromeApi.tabs.sendMessage).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ report: { checkedAt: 'stale' } })
    );
  });

  it('no recrea una alarma existente: el despertar del worker no reinicia el contador', async () => {
    const { runtime, chromeApi } = createFixture();
    chromeApi.alarms.get.mockResolvedValue({ name: 'hhr-health-heartbeat' } as never);

    expect(runtime.start()).toBe(true);
    await vi.waitFor(() => expect(chromeApi.alarms.get).toHaveBeenCalled());
    expect(chromeApi.alarms.create).not.toHaveBeenCalled();

    // onInstalled sí la recrea (punto seguro para tomar cambios de período).
    const installedListener = (
      chromeApi.runtime.onInstalled.addListener as ReturnType<typeof vi.fn>
    ).mock.calls[0]?.[0] as () => void;
    installedListener();
    await vi.waitFor(() => expect(chromeApi.alarms.create).toHaveBeenCalledTimes(1));
  });

  it('sin permiso de alarms no arranca, pero pushNow sigue disponible', async () => {
    const { runtime } = createFixture({
      chromeApi: {
        tabs: {
          query: vi.fn(async () => []),
          sendMessage: vi.fn(),
        },
      },
    });
    expect(runtime.start()).toBe(false);
    await expect(runtime.pushNow('manual')).resolves.toEqual({ pushed: 0 });
  });

  it('pushAfter conserva el resultado y el error del handler y empuja al terminar', async () => {
    const { runtime, chromeApi } = createFixture();
    const wrapped = runtime.pushAfter(async () => ({ ok: true }), 'gc-captured');
    await expect(wrapped()).resolves.toEqual({ ok: true });
    await vi.waitFor(() => expect(chromeApi.tabs.sendMessage).toHaveBeenCalled());

    const failing = runtime.pushAfter(async () => {
      throw new Error('captura rechazada');
    }, 'gc-captured');
    await expect(failing()).rejects.toThrow('captura rechazada');
    // El push posterior ocurre igual: el estado (p. ej. rechazo) también es noticia.
    await vi.waitFor(() => expect(chromeApi.tabs.sendMessage.mock.calls.length).toBeGreaterThan(2));
  });

  it('pushAfter publishes a directed report without replacing it with a global read', async () => {
    const { runtime, chromeApi, readHealth, invalidateHealth } = createFixture();
    const directedReport = { version: '0.48.23', gestionCamas: { status: 'ready', tabId: 42 } };
    const wrapped = runtime.pushAfter(
      async () => ({ ok: true, report: directedReport }),
      'connection-repair',
      result => (result as { report: unknown }).report
    );

    await expect(wrapped()).resolves.toEqual({ ok: true, report: directedReport });
    await vi.waitFor(() => expect(chromeApi.tabs.sendMessage).toHaveBeenCalledTimes(2));

    expect(readHealth).not.toHaveBeenCalled();
    expect(invalidateHealth).toHaveBeenCalledTimes(1);
    expect(chromeApi.tabs.sendMessage).toHaveBeenCalledWith(3, {
      type: runtimeModule.HEALTH_PUSH_MESSAGE_TYPE,
      report: directedReport,
      reason: 'connection-repair',
      publicationSequence: 1,
    });
  });

  it('persiste un orden monotónico entre instancias del service worker', async () => {
    const { runtime, chromeApi } = createFixture();
    await runtime.pushNow('heartbeat');

    const restartedRuntime = runtimeModule.create({
      chromeApi,
      readHealth: vi.fn(async () => REPORT),
      targetMatchPatterns: PATTERNS,
      log: vi.fn(),
    });
    await restartedRuntime.pushNow('worker-restarted');

    expect(chromeApi.tabs.sendMessage).toHaveBeenLastCalledWith(
      9,
      expect.objectContaining({ publicationSequence: 2, reason: 'worker-restarted' })
    );
  });

  it('pausa la alarma y omite readHealth en modo OFF si no hay pestañas HHR abiertas, y la mantiene activa si HHR sí está abierta', async () => {
    const storageListeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = [];
    const localValues: Record<string, unknown> = { 'hhr-ficha-theme-v1': 'off' };
    const sessionValues: Record<string, unknown> = {};
    let openTabs: Array<{ id: number; url: string }> = [
      { id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' },
    ];
    const clear = vi.fn(async () => true);
    const create = vi.fn();
    const get = vi.fn(async () => undefined);
    const readHealth = vi.fn(async () => REPORT);
    const chromeApi = {
      alarms: { get, create, clear, onAlarm: { addListener: vi.fn() } },
      runtime: { onInstalled: { addListener: vi.fn() } },
      storage: {
        local: { get: vi.fn(async (key: string) => ({ [key]: localValues[key] })) },
        session: {
          get: vi.fn(async (key: string) => ({ [key]: sessionValues[key] })),
          set: vi.fn(async (values: Record<string, unknown>) => Object.assign(sessionValues, values)),
        },
        onChanged: {
          addListener: vi.fn((fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => {
            storageListeners.push(fn);
          }),
        },
      },
      tabs: {
        query: vi.fn(async () => openTabs),
        sendMessage: vi.fn(async () => undefined),
      },
    };

    const runtime = runtimeModule.create({
      chromeApi,
      readHealth,
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*', 'https://hhr-hospitalizados.app/*'],
      isTargetTab: () => true,
      isStandbyTargetTab: (tab: { url?: string }) => Boolean(tab.url?.startsWith('https://hhr-hospitalizados.app/')),
      log: vi.fn(),
    });

    expect(runtime.start()).toBe(true);
    await vi.waitFor(() => expect(clear).toHaveBeenCalledWith('hhr-health-heartbeat'));
    expect(create).not.toHaveBeenCalled();

    // Sin pestaña HHR en modo OFF, ningún evento de pestaña ni latido ejecuta readHealth().
    await expect(runtime.pushNow('heartbeat')).resolves.toEqual({ pushed: 0 });
    await expect(runtime.pushNow('source-tab-updated')).resolves.toEqual({ pushed: 0 });
    await expect(runtime.pushNow('source-tab-activated')).resolves.toEqual({ pushed: 0 });
    expect(readHealth).not.toHaveBeenCalled();

    // Si hay una pestaña HHR abierta, los avisos de salud siguen llegando SOLO a HHR (no a Eloísa).
    openTabs = [
      { id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' },
      { id: 22, url: 'https://hhr-hospitalizados.app/' },
    ];
    await expect(runtime.pushNow('source-tab-updated')).resolves.toEqual({ pushed: 1 });
    expect(readHealth).toHaveBeenCalledTimes(1);
    expect(chromeApi.tabs.sendMessage).toHaveBeenCalledExactlyOnceWith(22, expect.any(Object));

    // Al volver a ON sin pestaña HHR abierta (solo Eloísa), la alarma vuelve a crearse; al pasar a OFF se limpia.
    openTabs = [{ id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' }];
    create.mockClear();
    clear.mockClear();
    storageListeners[0]?.({ 'hhr-ficha-theme-v1': { newValue: 'compact' } }, 'local');
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));

    storageListeners[0]?.({ 'hhr-ficha-theme-v1': { newValue: 'off' } }, 'local');
    await vi.waitFor(() => expect(clear).toHaveBeenCalledWith('hhr-health-heartbeat'));
  });

  it('ignora una lectura inicial tardía de storage si onChanged ya activó OFF e invalida pushNow en vuelo (DEC-180)', async () => {
    const storageListeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = [];
    let resolveInitialRead!: (value: Record<string, unknown>) => void;
    let resolveReadHealth!: (value: unknown) => void;
    const clear = vi.fn(async () => true);
    const create = vi.fn();
    const readHealth = vi.fn(() => new Promise(resolve => { resolveReadHealth = resolve; }));
    const openTabs = [{ id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' }];
    const sessionValues: Record<string, unknown> = {};
    const chromeApi = {
      alarms: { get: vi.fn(async () => undefined), create, clear, onAlarm: { addListener: vi.fn() } },
      runtime: { onInstalled: { addListener: vi.fn() } },
      storage: {
        local: { get: vi.fn(() => new Promise(resolve => { resolveInitialRead = resolve; })) },
        session: {
          get: vi.fn(async (key: string) => ({ [key]: sessionValues[key] })),
          set: vi.fn(async (values: Record<string, unknown>) => Object.assign(sessionValues, values)),
        },
        onChanged: {
          addListener: vi.fn((fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => {
            storageListeners.push(fn);
          }),
        },
      },
      tabs: { query: vi.fn(async () => openTabs), sendMessage: vi.fn(async () => undefined) },
    };

    const runtime = runtimeModule.create({
      chromeApi,
      readHealth,
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*', 'https://hhr-hospitalizados.app/*'],
      isTargetTab: () => true,
      isStandbyTargetTab: (tab: { url?: string }) => Boolean(tab.url?.startsWith('https://hhr-hospitalizados.app/')),
      log: vi.fn(),
    });

    runtime.start();
    await Promise.resolve();
    // Antes de que responda storage.local.get(), el usuario cambia a OFF.
    storageListeners[0]?.({ 'hhr-ficha-theme-v1': { newValue: 'off' } }, 'local');
    await vi.waitFor(() => expect(clear).toHaveBeenCalledWith('hhr-health-heartbeat'));

    // La respuesta tardía ('compact') NO debe sobrescribir OFF ni recrear la alarma.
    resolveInitialRead({ 'hhr-ficha-theme-v1': 'compact' });
    await Promise.resolve();
    await Promise.resolve();
    expect(create).not.toHaveBeenCalled();
    await expect(runtime.pushNow('heartbeat')).resolves.toEqual({ pushed: 0 });
    expect(readHealth).not.toHaveBeenCalled();

    // Si hay un pushNow en vuelo en ON y el usuario pasa a OFF, el push pendiente se invalida.
    storageListeners[0]?.({ 'hhr-ficha-theme-v1': { newValue: 'compact' } }, 'local');
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const inFlight = runtime.pushNow('heartbeat');
    await vi.waitFor(() => expect(readHealth).toHaveBeenCalledTimes(1));
    storageListeners[0]?.({ 'hhr-ficha-theme-v1': { newValue: 'off' } }, 'local');
    resolveReadHealth(REPORT);
    await expect(inFlight).resolves.toEqual({ pushed: 0 });
    expect(chromeApi.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('rearma la alarma al abrir HHR con eventos reales de pestañas en OFF y evita trabajo en pestañas ajenas o navegación Eloísa', async () => {
    const updatedListeners: Array<(tabId: number, changeInfo: { url?: string; status?: string }, tab: { id?: number; url?: string }) => void> = [];
    let openTabs: Array<{ id: number; url: string }> = [
      { id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' },
    ];
    const clear = vi.fn(async () => true);
    const create = vi.fn();
    const get = vi.fn(async () => undefined);
    const query = vi.fn(async () => openTabs);
    const chromeApi = {
      alarms: { get, create, clear, onAlarm: { addListener: vi.fn() } },
      runtime: { onInstalled: { addListener: vi.fn() } },
      storage: {
        local: { get: vi.fn(async () => ({ 'hhr-ficha-theme-v1': 'off' })) },
        session: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) },
        onChanged: { addListener: vi.fn() },
      },
      tabs: {
        query,
        sendMessage: vi.fn(async () => undefined),
        onUpdated: {
          addListener: vi.fn((fn: (tabId: number, changeInfo: { url?: string; status?: string }, tab: { id?: number; url?: string }) => void) => {
            updatedListeners.push(fn);
          }),
        },
      },
    };

    const runtime = runtimeModule.create({
      chromeApi,
      readHealth: vi.fn(async () => REPORT),
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*', 'https://hhr-hospitalizados.app/*'],
      isTargetTab: () => true,
      isStandbyTargetTab: (tab: { url?: string }) => Boolean(tab.url?.startsWith('https://hhr-hospitalizados.app/')),
      log: vi.fn(),
    });

    expect(runtime.start()).toBe(true);
    await vi.waitFor(() => expect(clear).toHaveBeenCalledWith('hhr-health-heartbeat'));
    query.mockClear();
    create.mockClear();

    // Cambios de título, pestañas ajenas o navegación dentro de Eloísa en OFF no consultan ni rearman la alarma.
    updatedListeners[0]?.(10, {}, { id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' });
    updatedListeners[0]?.(10, { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/2' }, { id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/2' });
    updatedListeners[0]?.(99, { url: 'https://example.com/' }, { id: 99, url: 'https://example.com/' });
    await Promise.resolve();
    expect(query).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();

    // Al abrirse HHR con el worker despierto, el evento real onUpdated rearma la alarma sin invocar pushNow manualmente.
    openTabs = [
      { id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/2' },
      { id: 22, url: 'https://hhr-hospitalizados.app/' },
    ];
    updatedListeners[0]?.(22, { url: 'https://hhr-hospitalizados.app/' }, { id: 22, url: 'https://hhr-hospitalizados.app/' });
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));

    // Con la alarma ya activa, eventos posteriores en HHR no repiten tabs.query ni alarms.get.
    query.mockClear();
    get.mockClear();
    updatedListeners[0]?.(22, { status: 'complete' }, { id: 22, url: 'https://hhr-hospitalizados.app/' });
    await Promise.resolve();
    expect(query).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('no borra la alarma ante fallo de tabs.query, evita secuencias sin destinatarios conservando invalidación y no duplica consultas', async () => {
    const clear = vi.fn(async () => true);
    const create = vi.fn();
    const get = vi.fn(async () => undefined);
    const sessionSet = vi.fn(async () => undefined);
    const readHealth = vi.fn(async () => REPORT);
    const invalidateHealth = vi.fn();
    const query = vi.fn();
    const chromeApi = {
      alarms: { get, create, clear, onAlarm: { addListener: vi.fn() } },
      runtime: { onInstalled: { addListener: vi.fn() } },
      storage: {
        local: { get: vi.fn(async () => ({ 'hhr-ficha-theme-v1': 'off' })) },
        session: { get: vi.fn(async () => ({})), set: sessionSet },
        onChanged: { addListener: vi.fn() },
      },
      tabs: { query, sendMessage: vi.fn(async () => undefined) },
    };

    const runtime = runtimeModule.create({
      chromeApi,
      readHealth,
      invalidateHealth,
      targetMatchPatterns: ['https://hhr-hospitalizados.app/*'],
      isTargetTab: () => true,
      isStandbyTargetTab: (tab: { url?: string }) => Boolean(tab.url?.startsWith('https://hhr-hospitalizados.app/')),
      log: vi.fn(),
    });

    // Fallo transitorio de tabs.query al iniciar: NO borra la alarma.
    query.mockRejectedValueOnce(new Error('tabs unavailable'));
    runtime.start();
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(clear).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();

    // Sin destinatarios en pushNow('gc-captured'): invalida caché y limpia alarma, pero no reserva secuencia ni llama readHealth.
    query.mockResolvedValueOnce([]);
    await expect(runtime.pushNow('gc-captured')).resolves.toEqual({ pushed: 0 });
    expect(invalidateHealth).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledWith('hhr-health-heartbeat');
    expect(sessionSet).not.toHaveBeenCalled();
    expect(readHealth).not.toHaveBeenCalled();

    // Con destinatario HHR en modo OFF, pushNow consulta tabs.query una sola vez (ensureAlarm reutiliza verifiedTargets).
    query.mockClear();
    query.mockResolvedValueOnce([{ id: 22, url: 'https://hhr-hospitalizados.app/' }]);
    await expect(runtime.pushNow('heartbeat')).resolves.toEqual({ pushed: 1 });
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('notifyIfChanged difunde un reporte ya leído cuando cambia el estado sin re-sondear y omite firmas repetidas (DEC-214)', async () => {
    const readHealth = vi.fn(async () => REPORT);
    const sendMessage = vi.fn(async () => undefined);
    const sessionValues: Record<string, unknown> = {};
    const chromeApi = {
      alarms: { get: vi.fn(async () => ({ periodInMinutes: 3 })), create: vi.fn(), clear: vi.fn(), onAlarm: { addListener: vi.fn() } },
      runtime: { onInstalled: { addListener: vi.fn() } },
      storage: {
        session: {
          get: vi.fn(async (key: string) => ({ [key]: sessionValues[key] })),
          set: vi.fn(async (values: Record<string, unknown>) => Object.assign(sessionValues, values)),
        },
      },
      tabs: {
        query: vi.fn(async () => [{ id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }]),
        sendMessage,
      },
    };
    const runtime = runtimeModule.create({
      chromeApi,
      readHealth,
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*'],
      log: vi.fn(),
    }) as unknown as {
      notifyIfChanged: (report: unknown, reason?: string) => boolean;
    };

    const degraded = {
      fichaMedico: { status: 'ready', reason: 'connected' },
      gestionCamas: { status: 'missing', reason: 'not_connected' },
      hhr: { status: 'missing', reason: 'not_connected' },
    };
    const ready = {
      fichaMedico: { status: 'ready', reason: 'connected' },
      gestionCamas: { status: 'ready', reason: 'connected' },
      hhr: { status: 'ready', reason: 'connected' },
    };

    expect(runtime.notifyIfChanged(degraded)).toBe(true);
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
    expect(readHealth).not.toHaveBeenCalled();

    // La misma firma no vuelve a emitir push.
    expect(runtime.notifyIfChanged(degraded)).toBe(false);
    expect(sendMessage).toHaveBeenCalledTimes(1);

    // Al conectarse Gestión de Camas/HHR, difunde el reporte ya calculado de inmediato.
    expect(runtime.notifyIfChanged(ready)).toBe(true);
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
    expect(sendMessage).toHaveBeenLastCalledWith(
      10,
      expect.objectContaining({ type: 'RAYEN_EXTENSION_HEALTH_PUSH', report: ready, reason: 'health-changed' })
    );
    expect(readHealth).not.toHaveBeenCalled();
  });

  it('omite tabs.query al despertar el worker en ON cuando la alarma del latido ya existe con el período vigente (DEC-221)', async () => {
    const { runtime, chromeApi } = createFixture();
    chromeApi.alarms.get.mockResolvedValue({ name: 'hhr-health-heartbeat', periodInMinutes: 1 } as never);

    expect(runtime.start()).toBe(true);
    await vi.waitFor(() => expect(chromeApi.alarms.get).toHaveBeenCalledWith('hhr-health-heartbeat'));
    await Promise.resolve();
    expect(chromeApi.tabs.query).not.toHaveBeenCalled();
    expect(chromeApi.alarms.create).not.toHaveBeenCalled();
  });

  it('omite tabs.query (48 patrones) y alarms.clear en despertares rutinarios en default OFF tras verificar una vez (DEC-227)', async () => {
    const sessionValues: Record<string, unknown> = {};
    const localGet = vi.fn(async () => ({ 'hhr-ficha-theme-v1': 'off' }));
    const query = vi.fn(async () => [{ id: 10, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' }]);
    const clear = vi.fn(async () => true);
    const makeChrome = () => ({
      alarms: { get: vi.fn(async () => undefined), create: vi.fn(), clear, onAlarm: { addListener: vi.fn() } },
      runtime: { onInstalled: { addListener: vi.fn() } },
      storage: {
        local: { get: localGet },
        session: {
          get: vi.fn(async (key: string) => ({ [key]: sessionValues[key] })),
          set: vi.fn(async (values: Record<string, unknown>) => Object.assign(sessionValues, values)),
          remove: vi.fn(async (key: string) => { delete sessionValues[key]; }),
        },
        onChanged: { addListener: vi.fn() },
      },
      tabs: { query, sendMessage: vi.fn(async () => undefined) },
    });

    // Primer despertar en default OFF con promesa compartida: verifica una vez y guarda la marca en storage.session.
    const first = runtimeModule.create({
      chromeApi: makeChrome(),
      readHealth: vi.fn(async () => REPORT),
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*', 'https://hhr-hospitalizados.app/*'],
      isTargetTab: () => true,
      isStandbyTargetTab: (tab: { url?: string }) => Boolean(tab.url?.startsWith('https://hhr-hospitalizados.app/')),
      initialStandbyPromise: Promise.resolve(true),
      log: vi.fn(),
    });
    expect(first.start()).toBe(true);
    await vi.waitFor(() => expect(sessionValues.hhrHeartbeatStandbyCheckedV1).toBe(true));
    expect(localGet).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);

    // Segundo despertar rutinario en default OFF: 0 tabs.query y 0 alarms.clear.
    query.mockClear();
    clear.mockClear();
    const second = runtimeModule.create({
      chromeApi: makeChrome(),
      readHealth: vi.fn(async () => REPORT),
      targetMatchPatterns: ['https://fichamedico.rayensalud.cl/*', 'https://hhr-hospitalizados.app/*'],
      isTargetTab: () => true,
      isStandbyTargetTab: (tab: { url?: string }) => Boolean(tab.url?.startsWith('https://hhr-hospitalizados.app/')),
      initialStandbyPromise: Promise.resolve(true),
      log: vi.fn(),
    });
    expect(second.start()).toBe(true);
    await vi.waitFor(() => expect(second).toBeTruthy());
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(query).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });
});
