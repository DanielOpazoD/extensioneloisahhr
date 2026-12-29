// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/salud/health-check.js';
import '../../../extension/clinico/encounter-navigation.js';
import '../../../extension/salud/connection-relay-recovery.js';
import '../../../extension/fichamedico/fichamedico-transport-runtime.js';

type Tab = {
  id?: number;
  active?: boolean;
  discarded?: boolean;
  autoDiscardable?: boolean;
  lastAccessed?: number;
  url?: string;
  windowId?: number;
};

const globals = globalThis as typeof globalThis & {
  HhrConnectionRelayRecovery: {
    repairHealth: (
      readHealth: (...args: unknown[]) => Promise<Record<string, unknown>>,
      recover: () => Promise<Record<string, unknown>>
    ) => (...args: unknown[]) => Promise<Record<string, unknown>>;
  };
  HhrExtensionHealth: {
    orderTabs: (tabs: Tab[]) => Tab[];
    resolveTabs: (
      tabsApi: { query: (query: unknown) => Promise<Tab[]>; get: (id: number) => Promise<Tab> },
      url: string,
      targetTabIds?: number[]
    ) => Promise<Tab[]>;
    probeTabs: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
  };
  HhrEncounterNavigation: {
    normalizeEncounterId: (value: unknown) => string;
    orderEncounterTabs: (tabs: Tab[]) => Tab[];
    buildEncounterUrl: (encounterId: string, currentUrl?: string) => string;
  };
  HhrFichaMedicoTransportRuntime: {
    create: (dependencies: Record<string, unknown>) => {
      sendToMatchingTab: (
        urlMatch: string,
        message: Record<string, unknown>,
        noTabError: string,
        noAnswerError: string
      ) => Promise<Record<string, unknown>>;
      handleSnapshotRequest: () => Promise<Record<string, unknown>>;
      handleOpenEncounter: (
        encId: unknown,
        routeHint?: 'medical' | 'nurse'
      ) => Promise<Record<string, unknown>>;
      health: (
        runtimeGeneration?: string,
        targetTabIds?: number[]
      ) => Promise<Record<string, unknown>>;
      getFetchInfo: (sender?: Record<string, unknown>) => Promise<Record<string, unknown>>;
    };
  };
};

const withTimeout = vi.fn(
  async (promise: Promise<unknown>, _timeoutMs: number, _message: string) => promise
);

const makeChrome = () => ({
  tabs: {
    query: vi.fn<() => Promise<Tab[]>>().mockResolvedValue([]),
    get: vi.fn<(tabId: number) => Promise<Tab>>(),
    sendMessage: vi.fn<(tabId: number, message: Record<string, unknown>) => Promise<unknown>>(),
    update: vi.fn<(tabId: number, update: Record<string, unknown>) => Promise<Tab>>(),
    create: vi.fn<(create: Record<string, unknown>) => Promise<Tab>>(),
  },
  windows: {
    update: vi.fn<(windowId: number, update: Record<string, unknown>) => Promise<unknown>>(),
  },
});

const createRuntime = (
  chrome = makeChrome(),
  recoverMissingReceiver?: (tabId: number) => Promise<{ injected: boolean }>
) => ({
  chrome,
  runtime: globals.HhrFichaMedicoTransportRuntime.create({
    chrome,
    extensionHealth: globals.HhrExtensionHealth,
    encounterNavigation: globals.HhrEncounterNavigation,
    withTimeout,
    tabMessageTimeoutMs: 50_000,
    healthProbeTimeoutMs: 5_000,
    recoverMissingReceiver,
  }),
});

describe('Ficha Médico transport runtime', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withTimeout.mockImplementation(async promise => promise);
  });

  it('fails closed when a required dependency or timeout is missing', () => {
    expect(() => globals.HhrFichaMedicoTransportRuntime.create({})).toThrow(
      'Falta la dependencia withTimeout.'
    );
    expect(() =>
      globals.HhrFichaMedicoTransportRuntime.create({
        chrome: makeChrome(),
        extensionHealth: globals.HhrExtensionHealth,
        encounterNavigation: globals.HhrEncounterNavigation,
        withTimeout,
        tabMessageTimeoutMs: 0,
        healthProbeTimeoutMs: 5_000,
      })
    ).toThrow('El timeout tabMessageTimeoutMs no es válido.');
  });

  it('retries Gestión de Camas health once only for an unresponsive MAIN bridge', async () => {
    const readHealth = vi
      .fn()
      .mockResolvedValueOnce({
        ready: false,
        reason: 'outdated_tab',
        message: 'El puente interno no respondió.',
      })
      .mockResolvedValueOnce({ ready: true, reason: 'connected' });
    const recover = vi.fn(async () => ({ injectedTabs: 1 }));
    const health = globals.HhrConnectionRelayRecovery.repairHealth(readHealth, recover);

    await expect(health('generation')).resolves.toEqual({ ready: true, reason: 'connected' });
    expect(readHealth).toHaveBeenCalledTimes(2);
    expect(readHealth).toHaveBeenNthCalledWith(1, 'generation');
    expect(readHealth).toHaveBeenNthCalledWith(2, 'generation');
    expect(recover).toHaveBeenCalledOnce();
  });

  it('preflights Ficha tabs in parallel and reads only the preferred healthy tab', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([
      { id: 1, lastAccessed: 500 },
      { id: 2, active: true, lastAccessed: 100 },
      { id: 3, lastAccessed: 300 },
    ]);
    chrome.tabs.sendMessage.mockImplementation(async (tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') {
        if (tabId === 2) throw new Error('stale');
        if (tabId === 1) return { ready: false, message: 'sesión vencida' };
        return { ready: true };
      }
      return { snapshot: { encounters: [] } };
    });
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({
      snapshot: { encounters: [] },
    });
    expect(chrome.tabs.sendMessage.mock.calls.map(([tabId]) => tabId)).toEqual([2, 1, 3, 3]);
    expect(
      chrome.tabs.sendMessage.mock.calls.filter(([, message]) => message.type === 'RAYEN_READ')
    ).toEqual([[3, { type: 'RAYEN_READ' }]]);
    expect(withTimeout.mock.calls.slice(0, 3).every(call => call[1] === 5_000)).toBe(true);
    expect(withTimeout.mock.calls[3]?.slice(1)).toEqual([
      50_000,
      'La pestaña de Ficha Médico no respondió dentro del tiempo esperado.',
    ]);
    expect(withTimeout.mock.calls[0]?.[2]).toBe(
      'La pestaña no respondió a la verificación de conexión.'
    );
  });

  it('keeps the ordered read fallback for relays without the health handshake', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([
      { id: 1, lastAccessed: 500 },
      { id: 2, active: true, lastAccessed: 100 },
    ]);
    chrome.tabs.sendMessage.mockImplementation(async (tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') {
        throw new Error('health no soportado');
      }
      return tabId === 2 ? { error: 'relay antiguo inactivo' } : { snapshot: { encounters: [] } };
    });
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({
      snapshot: { encounters: [] },
    });
    expect(
      chrome.tabs.sendMessage.mock.calls
        .filter(([, message]) => message.type === 'RAYEN_READ')
        .map(([tabId]) => tabId)
    ).toEqual([2, 1]);
    expect(withTimeout.mock.calls.at(-1)?.[2]).toBe(
      'La pestaña de Ficha Médico no respondió dentro del tiempo esperado.'
    );
  });

  it('repairs only a missing receiver, verifies it, and then reads that tab', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 7, active: true }]);
    let probeAttempts = 0;
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING' && probeAttempts++ === 0) {
        throw new Error('Could not establish connection. Receiving end does not exist.');
      }
      return message.type === 'RAYEN_EXTENSION_HEALTH_PING'
        ? { ready: true }
        : { snapshot: { encounters: [] } };
    });
    const recover = vi.fn(async () => ({ injected: true }));

    await expect(createRuntime(chrome, recover).runtime.handleSnapshotRequest()).resolves.toEqual({
      snapshot: { encounters: [] },
    });
    expect(recover).toHaveBeenCalledExactlyOnceWith(7);
    expect(probeAttempts).toBe(2);
  });

  it('reactivates an exact unresponsive MAIN bridge once and verifies it before reading', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 7, active: true }]);
    let probes = 0;
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') {
        probes += 1;
        return probes === 1
          ? {
              ready: false,
              reason: 'outdated_tab',
              message: 'Abre una pestaña nueva: el puente interno no respondió.',
            }
          : { ready: true };
      }
      return { snapshot: { encounters: [] } };
    });
    const recover = vi.fn(async () => ({ injected: true }));

    await expect(createRuntime(chrome, recover).runtime.handleSnapshotRequest()).resolves.toEqual({
      snapshot: { encounters: [] },
    });
    expect(recover).toHaveBeenCalledExactlyOnceWith(7);
    expect(probes).toBe(2);
  });

  it('falls back across tabs when a missing receiver cannot be repaired', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 7, active: true }, { id: 8 }]);
    chrome.tabs.sendMessage.mockImplementation(async (tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') {
        if (tabId === 7) {
          throw new Error('Could not establish connection. Receiving end does not exist.');
        }
        return { ready: true };
      }
      return { snapshot: { encounters: [] } };
    });
    const recover = vi.fn(async () => ({ injected: false }));

    await expect(createRuntime(chrome, recover).runtime.handleSnapshotRequest()).resolves.toEqual({
      snapshot: { encounters: [] },
    });
    expect(recover).toHaveBeenCalledExactlyOnceWith(7);
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(8, { type: 'RAYEN_READ' });
  });

  it('does not reinject for an expired session or a generic timeout', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 7 }]);
    const recover = vi.fn(async () => ({ injected: true }));
    chrome.tabs.sendMessage.mockResolvedValueOnce({
      ready: false,
      reason: 'session_expired',
      message: 'Sesión vencida',
    });
    await createRuntime(chrome, recover).runtime.handleSnapshotRequest();

    chrome.tabs.sendMessage.mockRejectedValueOnce(new Error('Tiempo de espera agotado'));
    await createRuntime(chrome, recover).runtime.handleSnapshotRequest();
    expect(recover).not.toHaveBeenCalled();
  });

  it('preserves missing-tab and last-diagnostic snapshot failures', async () => {
    const chrome = makeChrome();
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({
      error: 'No hay una pestaña de Rayen (Ficha Médico) abierta. Ábrela e inicia sesión.',
    });

    chrome.tabs.query.mockResolvedValue([{ id: 7 }]);
    chrome.tabs.sendMessage.mockResolvedValue({ error: 'relay no autenticado' });
    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({
      error:
        'No se pudo leer Rayen. Recarga la pestaña de Ficha Médico (Cmd+R) para activar la extensión y reintenta. Detalle: relay no autenticado',
    });
  });

  it('passes a MAIN relay timeout and marks only its own tagged tab deadline', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 7 }]);
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) =>
      message.type === 'RAYEN_EXTENSION_HEALTH_PING'
        ? { ready: true }
        : { error: 'Tiempo de espera agotado leyendo Rayen.', timeoutStage: 'ficha_main_relay' }
    );
    const { runtime } = createRuntime(chrome);
    await expect(runtime.handleSnapshotRequest()).resolves.toMatchObject({
      timeoutStage: 'ficha_main_relay',
    });

    withTimeout.mockImplementation(async (promise, _timeout, message) => {
      if (message.includes('Ficha Médico')) {
        throw Object.assign(new Error(message), { code: 'HHR_TIMEOUT' });
      }
      return promise;
    });
    await expect(runtime.handleSnapshotRequest()).resolves.toMatchObject({
      timeoutStage: 'ficha_tab_relay',
    });
  });

  it('reuses and focuses the preferred encounter tab without failing on focus errors', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([
      {
        id: 8,
        active: true,
        url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/141000',
      },
      { id: 9, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/141001' },
    ]);
    chrome.tabs.update.mockResolvedValue({ id: 8, windowId: 4 });
    chrome.windows.update.mockRejectedValue(new Error('cannot focus'));
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleOpenEncounter('141336')).resolves.toEqual({
      ok: true,
      reused: true,
    });
    expect(chrome.tabs.update).toHaveBeenCalledWith(8, {
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/141336',
      active: true,
    });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.windows.update).toHaveBeenCalledWith(4, { focused: true });

    await expect(runtime.handleOpenEncounter('invalid')).resolves.toEqual({
      ok: false,
      reused: false,
      error: 'El episodio clínico no es válido.',
    });
  });

  it('opens a canonical encounter tab when none can be reused', async () => {
    const chrome = makeChrome();
    chrome.tabs.create.mockResolvedValue({ id: 10 });
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleOpenEncounter('141336')).resolves.toEqual({
      ok: true,
      reused: false,
    });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/141336',
      active: true,
    });
  });

  it('opens the nursing encounter route when HHR supplies the manual-import hint', async () => {
    const chrome = makeChrome();
    chrome.tabs.create.mockResolvedValue({ id: 10 });
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleOpenEncounter('141336', 'nurse')).resolves.toEqual({
      ok: true,
      reused: false,
    });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/141336',
      active: true,
    });
  });

  it('keeps the health identity and its shorter timeout unchanged', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 5, active: true }]);
    chrome.tabs.sendMessage.mockResolvedValue({
      ready: true,
      message: 'Ficha Médico disponible.',
      identity: { roleId: '2' },
    });
    const { runtime } = createRuntime(chrome);

    await expect(runtime.health()).resolves.toEqual({
      status: 'ready',
      reason: 'connected',
      message: 'Ficha Médico disponible.',
      identity: { roleId: '2' },
    });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'RAYEN_EXTENSION_HEALTH_PING',
    });
    expect(withTimeout.mock.calls[0]?.slice(1)).toEqual([
      5_000,
      'La pestaña no respondió a la verificación de conexión.',
    ]);
  });

  it('scopes clean-repair health to the exact new Ficha Médico tab', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([{ id: 5, active: true }, { id: 8 }]);
    chrome.tabs.get.mockResolvedValue({ id: 8, url: 'https://login.rayensalud.cl/' });
    chrome.tabs.sendMessage.mockResolvedValue({ ready: true, message: 'Ficha nueva disponible.' });
    const { runtime } = createRuntime(chrome);

    await expect(runtime.health('generation', [8])).resolves.toMatchObject({ status: 'ready' });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(8, {
      type: 'RAYEN_EXTENSION_HEALTH_PING',
      runtimeGeneration: 'generation',
    });
    expect(chrome.tabs.query).not.toHaveBeenCalled();
  });

  it('prefers the verified sender session and otherwise falls back to ordered Ficha tabs', async () => {
    const chrome = makeChrome();
    const info = { token: 'abc', apiOrigin: 'https://fichamedicoback.rayensalud.cl' };
    chrome.tabs.sendMessage.mockResolvedValue({ info });
    const { runtime } = createRuntime(chrome);

    await expect(
      runtime.getFetchInfo({
        tab: { id: 6, url: 'https://fichamedico.rayensalud.cl/dashboard/reports' },
      })
    ).resolves.toEqual({ info });
    expect(chrome.tabs.query).not.toHaveBeenCalled();
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(6, {
      type: 'RAYEN_FM_GET_FETCH_INFO',
    });

    vi.clearAllMocks();
    chrome.tabs.query.mockResolvedValue([{ id: 11 }]);
    chrome.tabs.sendMessage.mockResolvedValue({ info });
    await expect(runtime.getFetchInfo()).resolves.toEqual({ info });
    expect(chrome.tabs.query).toHaveBeenCalledWith({
      url: 'https://fichamedico.rayensalud.cl/*',
    });
  });

  it('coalesces concurrent shared getFetchInfo calls in flight with TTL 0 and isolated frozen copies', async () => {
    const chrome = makeChrome();
    let releaseInfo!: (value: { info: { token: string; apiOrigin: string } }) => void;
    let infoCalls = 0;
    chrome.tabs.query.mockResolvedValue([{ id: 12, active: true }]);
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') return { ready: true };
      infoCalls += 1;
      if (infoCalls === 1) {
        return new Promise(resolve => {
          releaseInfo = resolve;
        });
      }
      return { info: { token: 'fresh-token', apiOrigin: 'https://fichamedicoback.rayensalud.cl' } };
    });
    const { runtime } = createRuntime(chrome);

    const firstWave = Promise.all([
      runtime.getFetchInfo(),
      runtime.getFetchInfo(),
      runtime.getFetchInfo(),
    ]);
    await vi.waitFor(() => expect(releaseInfo).toBeTypeOf('function'));

    // Sender-scoped reads stay isolated and never piggyback on the shared in-flight promise.
    const senderPromise = runtime.getFetchInfo({
      tab: { id: 99, url: 'https://fichamedico.rayensalud.cl/dashboard/reports' },
    });
    await expect(senderPromise).resolves.toEqual({
      info: { token: 'fresh-token', apiOrigin: 'https://fichamedicoback.rayensalud.cl' },
    });

    releaseInfo({ info: { token: 'wave-1', apiOrigin: 'https://fichamedicoback.rayensalud.cl' } });
    const [a, b, c] = await firstWave;
    expect(a).toEqual({
      info: { token: 'wave-1', apiOrigin: 'https://fichamedicoback.rayensalud.cl' },
    });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(a.info).not.toBe(b.info);
    expect(Object.isFrozen(a.info)).toBe(true);
    expect(chrome.tabs.query).toHaveBeenCalledTimes(1);

    // After the wave settles, the next call performs a fresh read (TTL = 0).
    await expect(runtime.getFetchInfo()).resolves.toEqual({
      info: { token: 'fresh-token', apiOrigin: 'https://fichamedicoback.rayensalud.cl' },
    });
    expect(chrome.tabs.query).toHaveBeenCalledTimes(2);
  });

  it('protects the active Ficha tab with autoDiscardable=false and releases previously protected siblings', async () => {
    const chrome = makeChrome();
    chrome.tabs.query.mockResolvedValue([
      { id: 1, active: false, autoDiscardable: false, lastAccessed: 100 },
      { id: 2, active: true, autoDiscardable: true, lastAccessed: 500 },
      { id: 3, active: false, autoDiscardable: true, lastAccessed: 200 },
    ]);
    chrome.tabs.update.mockRejectedValueOnce(new Error('transient browser error'));
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) =>
      message.type === 'RAYEN_EXTENSION_HEALTH_PING'
        ? { ready: true }
        : { snapshot: { encounters: [] } }
    );
    const { runtime } = createRuntime(chrome);

    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({
      snapshot: { encounters: [] },
    });
    expect(chrome.tabs.update).toHaveBeenCalledWith(2, { autoDiscardable: false });
    expect(chrome.tabs.update).toHaveBeenCalledWith(1, { autoDiscardable: true });
    expect(chrome.tabs.update).not.toHaveBeenCalledWith(3, expect.anything());
  });

  it('injects the deferred MAIN census fallback bundle on RAYEN_READ and skips scripting on normal getFetchInfo', async () => {
    await import('../../../extension/contratos/center-bundle-contract.js');
    const executeScript = vi.fn(async (spec: { func?: () => boolean; files?: string[] }) => {
      if (spec.func) return [{ result: injected }];
      injected = true;
      return [];
    });
    let injected = false;
    const chrome = { ...makeChrome(), scripting: { executeScript } };
    chrome.tabs.query.mockResolvedValue([{ id: 12, active: true, lastAccessed: 900 }]);
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) => {
      if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') return { ready: true };
      if (message.type === 'RAYEN_FM_GET_FETCH_INFO') {
        return { info: { token: 'HSP tok', apiOrigin: 'https://fichamedicoback.rayensalud.cl' } };
      }
      return { snapshot: { encounters: [] } };
    });
    const { runtime } = createRuntime(chrome);

    // Normal getFetchInfo (worker-primary census) never injects MAIN fallback scripts.
    await expect(runtime.getFetchInfo()).resolves.toMatchObject({ info: { token: 'HSP tok' } });
    expect(executeScript).not.toHaveBeenCalled();

    // First RAYEN_READ fallback probes and injects the deferred MAIN census files once.
    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({ snapshot: { encounters: [] } });
    expect(executeScript).toHaveBeenCalledTimes(2);
    expect(executeScript).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        target: { tabId: 12, allFrames: false },
        world: 'MAIN',
        files: expect.arrayContaining([
          'fichamedico/fichamedico-normalization.js',
          'fichamedico/fichamedico-census-runtime.js',
          'fichamedico/fichamedico-main-census-bridge.js',
        ]),
      })
    );

    // Second RAYEN_READ sees the fallback already loaded and skips re-injection.
    await expect(runtime.handleSnapshotRequest()).resolves.toEqual({ snapshot: { encounters: [] } });
    expect(executeScript).toHaveBeenCalledTimes(3);
  });

  it('skips the redundant health pre-probe on single-tab getFetchInfo and enforces opt-in maxAgeMs cache invalidation', async () => {
    let now = 100_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const chrome = makeChrome();
      let tokenN = 0;
      chrome.tabs.query.mockResolvedValue([{ id: 12, active: true }]);
      chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) => {
        if (message.type === 'RAYEN_EXTENSION_HEALTH_PING') return { ready: true };
        tokenN += 1;
        return {
          info: {
            token: `tok-${tokenN}`,
            apiOrigin: 'https://fichamedicoback.rayensalud.cl',
            expiresAt: now + 60_000,
          },
        };
      });
      const { runtime } = createRuntime(chrome);

      // Single tab: RAYEN_FM_GET_FETCH_INFO goes directly without RAYEN_EXTENSION_HEALTH_PING.
      const first = await runtime.getFetchInfo({ maxAgeMs: 10_000 });
      expect(first.info?.token).toBe('tok-1');
      expect(
        chrome.tabs.sendMessage.mock.calls.some(([, msg]) => msg.type === 'RAYEN_EXTENSION_HEALTH_PING')
      ).toBe(false);

      // Inside 10 s lease, cached frozen copy is reused with zero extra tab messages.
      now += 4_000;
      const cached = await runtime.getFetchInfo({ maxAgeMs: 10_000 });
      expect(cached.info?.token).toBe('tok-1');
      expect(cached.info).not.toBe(first.info);
      expect(Object.isFrozen(cached.info)).toBe(true);
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);

      // Default caller (maxAgeMs = 0, e.g. census/writes) still forces a fresh read.
      const defaultFresh = await runtime.getFetchInfo();
      expect(defaultFresh.info?.token).toBe('tok-2');
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(2);

      // Explicit forceFresh and invalidateFetchInfoCache drop the cached entry immediately.
      const forced = await runtime.getFetchInfo({ maxAgeMs: 10_000, forceFresh: true });
      expect(forced.info?.token).toBe('tok-3');
      // Closing an unrelated tab (tabId 999) keeps the Ficha Médico 10 s lease intact.
      runtime.invalidateFetchInfoCache(999);
      const stillCached = await runtime.getFetchInfo({ maxAgeMs: 10_000 });
      expect(stillCached.info?.token).toBe('tok-3');
      // Closing the actual Ficha Médico tab (tabId 12) invalidates immediately.
      runtime.invalidateFetchInfoCache(12);
      const afterInvalidation = await runtime.getFetchInfo({ maxAgeMs: 10_000 });
      expect(afterInvalidation.info?.token).toBe('tok-4');

      // Expiring token (within 15 s of expiresAt) is never served from cache.
      now += 50_000;
      const afterNearExpiry = await runtime.getFetchInfo({ maxAgeMs: 100_000 });
      expect(afterNearExpiry.info?.token).toBe('tok-5');

      // Proactively protects a healthy Ficha tab during health() before any panel read runs.
      chrome.tabs.update.mockClear();
      chrome.tabs.query.mockResolvedValue([{ id: 12, active: true, autoDiscardable: true }]);
      await expect(runtime.health('gen-1')).resolves.toMatchObject({ status: 'ready' });
      expect(chrome.tabs.update).toHaveBeenCalledWith(12, { autoDiscardable: false });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('coalesces in-flight direct tab getFetchInfo and enforces opt-in maxAgeMs isolation per tab (DEC-186)', async () => {
    let now = 200_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const chrome = makeChrome();
      let seq = 0;
      const releases: Array<() => void> = [];
      chrome.tabs.sendMessage.mockImplementation((tabId, message) => {
        if (message.type !== 'RAYEN_FM_GET_FETCH_INFO') return Promise.resolve({ ready: true });
        seq += 1;
        const n = seq;
        return new Promise(resolve => {
          releases.push(() => resolve({
            info: {
              token: `tab-${tabId}-tok-${n}`,
              apiOrigin: 'https://fichamedicoback.rayensalud.cl',
              expiresAt: now + 60_000,
            },
          }));
        });
      });
      const { runtime } = createRuntime(chrome);
      const tab99 = { tab: { id: 99, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1' } };
      const tab100 = { tab: { id: 100, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/2' } };

      // 1. Concurrent reads from the same ficha tab coalesce into 1 tab message; another tab stays isolated.
      const p1 = runtime.getFetchInfo({ sender: tab99, maxAgeMs: 4_000 });
      const p2 = runtime.getFetchInfo({ sender: tab99, maxAgeMs: 4_000 });
      const p3 = runtime.getFetchInfo({ sender: tab100, maxAgeMs: 4_000 });
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(2);
      releases.splice(0).forEach(fn => fn());
      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
      expect(r1.info?.token).toBe('tab-99-tok-1');
      expect(r2.info?.token).toBe('tab-99-tok-1');
      expect(r2.info).not.toBe(r1.info);
      expect(Object.isFrozen(r2.info)).toBe(true);
      expect(r3.info?.token).toBe('tab-100-tok-2');

      // 2. Within 4 s lease, opt-in passive read reuses cached frozen copy; default (maxAgeMs=0) reads fresh.
      now += 2_000;
      const cached = await runtime.getFetchInfo({ sender: tab99, maxAgeMs: 4_000 });
      expect(cached.info?.token).toBe('tab-99-tok-1');
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(2);

      const freshP = runtime.getFetchInfo(tab99);
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(3);
      releases.splice(0).forEach(fn => fn());
      expect((await freshP).info?.token).toBe('tab-99-tok-3');

      // 3. Invalidating tab 99 clears only tab 99 without dropping tab 100's lease.
      runtime.invalidateFetchInfoCache(99);
      expect((await runtime.getFetchInfo({ sender: tab100, maxAgeMs: 4_000 })).info?.token).toBe('tab-100-tok-2');
      const afterInvP = runtime.getFetchInfo({ sender: tab99, maxAgeMs: 4_000 });
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(4);
      releases.splice(0).forEach(fn => fn());
      expect((await afterInvP).info?.token).toBe('tab-99-tok-4');

      // 4. forceFresh bypasses the direct lease immediately.
      const forcedP = runtime.getFetchInfo({ sender: tab99, maxAgeMs: 4_000, forceFresh: true });
      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(5);
      releases.splice(0).forEach(fn => fn());
      expect((await forcedP).info?.token).toBe('tab-99-tok-5');
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('keeps the owner loaded before background wiring and both files within budget', () => {
    const background = readFileSync(path.resolve('extension/background.js'), 'utf8');
    const owner = readFileSync(path.resolve('extension/fichamedico/fichamedico-transport-runtime.js'), 'utf8');
    // Loaded at startup and stopping the worker with its own words when missing: checked on the running
    // worker in workerRoutes.test.js.
    expect(background).not.toContain('const fichaSenderTabId');
    expect(background).not.toContain('const handleOpenEncounter = async');
    expect(background.split('\n').length).toBeLessThanOrEqual(3_850);
    expect(owner.split('\n').length).toBeLessThanOrEqual(230);
  });
});
