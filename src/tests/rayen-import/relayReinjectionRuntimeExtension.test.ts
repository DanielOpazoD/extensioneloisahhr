// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/hhr-origin-policy.js';
import '../../../extension/salud/relay-reinjection-runtime.js';

type RelayRuntimeApi = {
  STORAGE_KEY: string;
  create: (deps: Record<string, unknown>) => {
    start: () => boolean;
    repairMissingRelay: (file?: string) => Promise<{ injectedTabs: number; failedTabs: number; complete: boolean }>;
    reinjectRelay: (file: string) => Promise<{ injectedTabs: number; failedTabs: number; complete: boolean }>;
    reinjectRelays: () => Promise<{ injectedTabs: number; failedTabs: number; complete: boolean }>;
    reinjectTab: (target: { tabId: unknown; requiredFile: unknown }) => Promise<{ injected: boolean; reason?: string }>;
    ensureReinjected: (opts?: { force?: boolean }) => Promise<Record<string, unknown>>;
    repairActivatedTab: (tabId: number) => Promise<Record<string, unknown>>;
  };
};

const api = () => (globalThis as unknown as { HhrRelayReinjectionRuntime: RelayRuntimeApi }).HhrRelayReinjectionRuntime;

const realManifest = JSON.parse(readFileSync(path.resolve('extension/manifest.json'), 'utf8')) as {
  version: string;
  content_scripts: Array<{ matches?: string[]; world?: string; js?: string[] }>;
};

const createHarness = (overrides: {
  tabs?: Array<{ id: number; url: string }>;
  sendMessage?: (tabId: number, msg: Record<string, unknown>, opts?: Record<string, unknown>) => unknown;
  executeScript?: (spec: Record<string, unknown>) => unknown;
  sessionInitial?: Record<string, unknown>;
} = {}) => {
  const tabs = new Map<number, { id: number; url: string }>(
    (overrides.tabs || []).map(tab => [tab.id, tab])
  );
  const sessionStore: Record<string, unknown> = { ...(overrides.sessionInitial || {}) };
  const executed: Array<Record<string, unknown>> = [];
  const listeners = {
    onInstalled: [] as Array<() => void>,
    onStartup: [] as Array<() => void>,
    onActivated: [] as Array<(info: { tabId: number }) => void>,
    onUpdated: [] as Array<(tabId: number, info: { status?: string }, tab?: { id: number; url?: string }) => void>,
  };

  const chromeApi = {
    runtime: {
      getManifest: () => realManifest,
      onInstalled: { addListener: vi.fn((fn: () => void) => listeners.onInstalled.push(fn)) },
      onStartup: { addListener: vi.fn((fn: () => void) => listeners.onStartup.push(fn)) },
    },
    storage: {
      session: {
        get: vi.fn(async (key: string) => ({ [key]: sessionStore[key] })),
        set: vi.fn(async (entries: Record<string, unknown>) => { Object.assign(sessionStore, entries); }),
      },
    },
    tabs: {
      get: vi.fn(async (tabId: number) => {
        const tab = tabs.get(tabId);
        if (!tab) throw new Error('No tab with id: ' + tabId);
        return tab;
      }),
      query: vi.fn(async ({ url }: { url: string[] }) =>
        [...tabs.values()].filter(tab =>
          url.some(pattern => (globalThis as unknown as { HhrAppOrigins: { matchesPattern: (u: string, p: string) => boolean } })
            .HhrAppOrigins.matchesPattern(tab.url, pattern))
        )
      ),
      sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>, opts?: Record<string, unknown>) => {
        if (overrides.sendMessage) return overrides.sendMessage(tabId, msg, opts);
        return { ok: true };
      }),
      onActivated: { addListener: vi.fn((fn: (info: { tabId: number }) => void) => listeners.onActivated.push(fn)) },
      onUpdated: { addListener: vi.fn((fn: (tabId: number, info: { status?: string }, tab?: { id: number; url?: string }) => void) => listeners.onUpdated.push(fn)) },
    },
    scripting: {
      executeScript: vi.fn(async (spec: Record<string, unknown>) => {
        executed.push(spec);
        if (overrides.executeScript) return overrides.executeScript(spec);
        return [];
      }),
    },
  };

  const onReinjected = vi.fn();
  const onDegradation = vi.fn();
  const runtime = api().create({
    chromeApi,
    withTimeout: <T,>(promise: Promise<T>) => promise,
    timeoutMs: 1000,
    onReinjected,
    onDegradation,
    log: vi.fn(),
  });

  return { runtime, chromeApi, executed, sessionStore, listeners, onReinjected, onDegradation, tabs };
};

describe('HhrRelayReinjectionRuntime direct unit coverage (DEC-102)', () => {
  it('rejects invalid targets, unknown relays, and mismatched tab URLs fail-closed', async () => {
    const { runtime, executed } = createHarness({
      tabs: [{ id: 10, url: 'https://example.invalid/outside' }],
    });

    await expect(runtime.reinjectTab({ tabId: 'bad', requiredFile: 'contenido/content-fichamedico.js' }))
      .resolves.toEqual({ injected: false, reason: 'invalid_target' });
    await expect(runtime.reinjectTab({ tabId: 10, requiredFile: '' }))
      .resolves.toEqual({ injected: false, reason: 'invalid_target' });
    await expect(runtime.reinjectTab({ tabId: 10, requiredFile: 'contenido/unknown-relay.js' }))
      .resolves.toEqual({ injected: false, reason: 'manifest_entry_missing' });
    await expect(runtime.reinjectTab({ tabId: 10, requiredFile: 'contenido/content-fichamedico.js' }))
      .resolves.toEqual({ injected: false, reason: 'tab_url_mismatch' });
    expect(executed).toHaveLength(0);
  });

  it('injects Ficha Médico MAIN, ISOLATED, and companion scripts in order and verifies all pings', async () => {
    const pings: string[] = [];
    const { runtime, executed, onReinjected } = createHarness({
      tabs: [{ id: 7, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1234' }],
      sendMessage: (_tabId, msg) => {
        pings.push(String(msg.type));
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'fichamedico' };
        if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') {
          return { uiReady: true, uiBuildVersion: realManifest.version };
        }
        if (msg.type === 'RAYEN_EXTENSION_MAIN_PING') return { mainReady: true };
        return {};
      },
    });

    const result = await runtime.reinjectTab({ tabId: 7, requiredFile: 'contenido/content-fichamedico.js' });
    expect(result).toEqual({ injected: true });
    expect(executed).toHaveLength(3);
    expect(executed[0].world).toBe('MAIN');
    expect(executed[1].world).toBeUndefined();
    expect((executed[2].files as string[]).includes('contenido/content-prescription-print.js')).toBe(true);
    expect(pings).toEqual([
      'RAYEN_EXTENSION_RELAY_PING',
      'RAYEN_EXTENSION_FICHA_UI_PING',
      'RAYEN_EXTENSION_MAIN_PING',
    ]);
    expect(onReinjected).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('fails reinjection when UI build version mismatches manifest version', async () => {
    const { runtime, onReinjected } = createHarness({
      tabs: [{ id: 8, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }],
      sendMessage: (_tabId, msg) => {
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'fichamedico' };
        if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') return { uiReady: true, uiBuildVersion: '0.0.1-old' };
        return { mainReady: true };
      },
    });

    await expect(runtime.reinjectTab({ tabId: 8, requiredFile: 'contenido/content-fichamedico.js' }))
      .resolves.toEqual({ injected: false, reason: 'injection_failed' });
    expect(onReinjected).not.toHaveBeenCalled();
  });

  it('reports tab_uninjectable degradation without counting uninjectable tabs as failures', async () => {
    const { runtime, onDegradation } = createHarness({
      tabs: [{ id: 12, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }],
      executeScript: () => { throw new Error('Frame with ID 0 is showing error page'); },
    });

    const result = await runtime.reinjectRelay('contenido/content-fichamedico.js');
    expect(result).toEqual({ injectedTabs: 0, failedTabs: 0, complete: true });
    expect(onDegradation).toHaveBeenCalledWith('tab_uninjectable');
  });

  it('skips reinjection on healthy tabs and refuses blind reinjection on incompatible_reader', async () => {
    let readerReason: string | null = null;
    const { runtime, executed } = createHarness({
      tabs: [{ id: 21, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42' }],
      sendMessage: (_tabId, msg) => {
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'fichamedico' };
        if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') {
          return { uiReady: true, uiBuildVersion: realManifest.version };
        }
        if (msg.type === 'RAYEN_EXTENSION_MAIN_PING') {
          return readerReason ? { mainReady: false, reason: readerReason } : { mainReady: true };
        }
        return {};
      },
    });

    await expect(runtime.repairActivatedTab(21)).resolves.toEqual({ injected: false, healthy: true });
    expect(executed).toHaveLength(0);

    readerReason = 'incompatible_reader';
    await expect(runtime.repairActivatedTab(21)).resolves.toEqual({
      injected: false,
      healthy: false,
      reason: 'incompatible_reader',
    });
    expect(executed).toHaveLength(0);
  });

  it('verifies every matching frame on syslab/syslab-bridge.js reinjection', async () => {
    const { runtime } = createHarness({
      tabs: [{ id: 30, url: 'http://10.4.69.90/syslab/index.php' }],
      executeScript: spec => {
        if (typeof spec.func === 'function') {
          return [
            { frameId: 0, result: 'http://10.4.69.90/syslab/index.php' },
            { frameId: 5, result: 'http://10.4.69.90/syslab/resultados.php' },
            { frameId: 6, result: 'about:blank' },
          ];
        }
        return [];
      },
      sendMessage: (_tabId, msg, opts) => {
        if (msg.type === 'RAYEN_SYSLAB_STATUS') {
          return { ok: true, bridgeId: 'syslab-frame-' + String(opts?.frameId) };
        }
        return {};
      },
    });

    await expect(runtime.reinjectTab({ tabId: 30, requiredFile: 'syslab/syslab-bridge.js' }))
      .resolves.toEqual({ injected: true });
  });

  it('serializes ensureReinjected and queues force:true updates behind an in-flight startup pass', async () => {
    let releaseQuery!: () => void;
    const gate = new Promise<void>(resolve => { releaseQuery = resolve; });
    let queryCount = 0;

    const { runtime, chromeApi, sessionStore } = createHarness({
      tabs: [{ id: 40, url: 'https://hospitalizado.rayensalud.cl/' }],
      sendMessage: (_tabId, msg) => {
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'gestioncamas' };
        if (msg.type === 'RAYEN_EXTENSION_INDICATOR_PING') return { indicatorReady: true };
        return {};
      },
    });
    const baseQuery = chromeApi.tabs.query;
    chromeApi.tabs.query = vi.fn(async (arg: { url: string[] }) => {
      queryCount += 1;
      if (queryCount === 1) await gate;
      return baseQuery(arg);
    });

    const first = runtime.ensureReinjected();
    const coalesced = runtime.ensureReinjected();
    const forced = runtime.ensureReinjected({ force: true });
    expect(coalesced).toBe(first);
    expect(forced).not.toBe(first);

    releaseQuery();
    const [firstResult, forcedResult] = await Promise.all([first, forced]);
    expect(firstResult).toMatchObject({ injectedTabs: 1, failedTabs: 0, complete: true, skipped: false });
    expect(forcedResult).toMatchObject({ injectedTabs: 1, failedTabs: 0, complete: true, skipped: false });
    expect(sessionStore[api().STORAGE_KEY]).toBe(realManifest.version);

    // Subsequent non-forced call sees matching version in session and runs lightweight repair (skipped: true).
    const cached = await runtime.ensureReinjected();
    expect(cached).toMatchObject({ injectedTabs: 0, failedTabs: 0, complete: true, skipped: true });
  });

  it('coalesces concurrent repairActivatedTab calls per tabId and wires lifecycle listeners on start()', async () => {
    const { runtime, listeners, chromeApi } = createHarness({
      tabs: [{ id: 55, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }],
      sendMessage: (_tabId, msg) => {
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'fichamedico' };
        if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') {
          return { uiReady: true, uiBuildVersion: realManifest.version };
        }
        if (msg.type === 'RAYEN_EXTENSION_MAIN_PING') return { mainReady: true };
        return {};
      },
    });

    const p1 = runtime.repairActivatedTab(55);
    const p2 = runtime.repairActivatedTab(55);
    expect(p1).toBe(p2);
    await expect(p1).resolves.toEqual({ injected: false, healthy: true });

    expect(runtime.start()).toBe(true);
    await runtime.ensureReinjected();
    expect(listeners.onInstalled).toHaveLength(1);
    expect(listeners.onStartup).toHaveLength(1);
    expect(listeners.onActivated).toHaveLength(1);
    expect(listeners.onUpdated).toHaveLength(1);

    // Non-complete updates or unrelated URLs are ignored without calling tabs.get.
    const beforeGets = chromeApi.tabs.get.mock.calls.length;
    listeners.onUpdated[0](55, { status: 'loading' }, { id: 55, url: 'https://fichamedico.rayensalud.cl/' });
    listeners.onUpdated[0](99, { status: 'complete' }, { id: 99, url: 'https://unrelated.example/' });
    await Promise.resolve();
    expect(chromeApi.tabs.get.mock.calls.length).toBe(beforeGets);

    // Activating a known unrelated tab skips chrome.tabs.get in O(1) until it navigates to Eloísa.
    listeners.onActivated[0]({ tabId: 99 });
    await Promise.resolve();
    expect(chromeApi.tabs.get.mock.calls.length).toBe(beforeGets);

    // Title/favicon-only updates (no url, status !== complete) are ignored completely without unmarking or querying.
    listeners.onUpdated[0](99, {}, { id: 99, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' });
    listeners.onActivated[0]({ tabId: 99 });
    await Promise.resolve();
    expect(chromeApi.tabs.get).not.toHaveBeenCalledWith(99);

    // A genuine URL navigation to Eloísa clears the irrelevant cache and lets activation/complete inspect the tab.
    listeners.onUpdated[0](
      99,
      { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' } as unknown as { status?: string },
      { id: 99, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
    );
    listeners.onActivated[0]({ tabId: 99 });
    await vi.waitFor(() => expect(chromeApi.tabs.get).toHaveBeenCalledWith(99));
  });

  it('reinyecta los 5 módulos document_start omitidos de Ficha Médico para preservar Ajustes y loading-stage sin F5 (DEC-191)', async () => {
    const { runtime, executed } = createHarness({
      tabs: [{ id: 70, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42' }],
      sendMessage: (_tabId, msg) => {
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'fichamedico' };
        if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') return { uiReady: true, uiBuildVersion: realManifest.version };
        if (msg.type === 'RAYEN_EXTENSION_MAIN_PING') return { mainReady: true };
        return {};
      },
    });
    const res = await runtime.reinjectTab({ tabId: 70, requiredFile: 'contenido/content-fichamedico.js' });
    expect(res).toEqual({ injected: true });
    const isolatedFiles = executed[1].files as string[];
    expect(isolatedFiles).toEqual(expect.arrayContaining([
      'ficha/hhr-ficha-loading-dom.js',
      'ficha/hhr-ficha-experience.js',
      'ficha/hhr-ficha-loading-stage.js',
      'ficha/hhr-plan-hours.js',
      'ficha/hhr-ficha-text-size.js',
    ]));
  });

  it('evita tormenta de sondas al despertar el SW si la versión ya fue verificada, omite pestañas loading y deduplica reinyecciones internas (DEC-219)', async () => {
    const { runtime, chromeApi, executed } = createHarness({
      tabs: [{ id: 81, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/42', status: 'loading' } as unknown as { id: number; url: string }],
      sessionInitial: { [api().STORAGE_KEY]: realManifest.version },
    });
    const ensure = runtime.ensureReinjected as (opts?: { force?: boolean; fromWakeup?: boolean }) => Promise<Record<string, unknown>>;
    const wake = await ensure({ fromWakeup: true });
    expect(wake).toEqual({ injectedTabs: 0, failedTabs: 0, complete: true, skipped: true });
    expect(chromeApi.tabs.query).not.toHaveBeenCalled();
    expect(chromeApi.tabs.sendMessage).not.toHaveBeenCalled();

    // Una pestaña aún en status='loading' no se sondea ni reinyecta en mitad de document_start/document_end.
    const loadingCheck = await runtime.repairActivatedTab(81);
    expect(loadingCheck).toEqual({ injected: false, healthy: true, pendingLoad: true });
    expect(executed).toHaveLength(0);
    expect(chromeApi.tabs.sendMessage).not.toHaveBeenCalled();

    // Dos reinyecciones simultáneas (externa + repairMissingRelay) comparten el mismo lock single-flight.
    let releaseInject!: () => void;
    const gate = new Promise<void>(resolve => { releaseInject = resolve; });
    const h2 = createHarness({
      tabs: [{ id: 82, url: 'https://hospitalizado.rayensalud.cl/' }],
      executeScript: async () => { await gate; return []; },
      sendMessage: (_tabId, msg) => {
        if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return h2.executed.length ? { relayReady: 'gestioncamas' } : Promise.reject(new Error('missing'));
        if (msg.type === 'RAYEN_EXTENSION_INDICATOR_PING') return { indicatorReady: true };
        return {};
      },
    });
    const a = h2.runtime.reinjectTab({ tabId: 82, requiredFile: 'contenido/content-gestioncamas.js' });
    const b = h2.runtime.repairMissingRelay('contenido/content-gestioncamas.js');
    await Promise.resolve();
    releaseInject();
    const [resA, resB] = await Promise.all([a, b]);
    expect(resA).toEqual({ injected: true });
    expect(resB).toMatchObject({ complete: true });
    // MAIN + ISOLATED ejecutados una sola vez (2 llamadas), nunca duplicados (4).
    expect(h2.executed).toHaveLength(2);
  });

  it('cachea pestañas SysLab verificadas en storage.session (0 executeScript en Alt-Tab) y paraleliza pings de Ficha Médico en 1 RTT (DEC-221)', async () => {
    const hSyslab = createHarness({
      tabs: [{ id: 91, url: 'http://10.4.69.90/syslab/index.php' }],
      sessionInitial: { [api().STORAGE_KEY]: realManifest.version },
      executeScript: spec => (typeof spec.func === 'function' ? [{ frameId: 0, result: 'http://10.4.69.90/syslab/index.php' }] : []),
      sendMessage: (_tabId, msg) => (msg.type === 'RAYEN_SYSLAB_STATUS' ? { ok: true, bridgeId: 'sys-1' } : {}),
    });
    hSyslab.runtime.start();
    // Primera activación verifica SysLab y guarda la pestaña en storage.session.
    hSyslab.listeners.onActivated[0]({ tabId: 91 });
    await vi.waitFor(() => expect(hSyslab.sessionStore['hhrVerifiedRelayTabsV1']).toBeTruthy());
    expect(hSyslab.executed).toHaveLength(1);

    // Segunda activación en la misma vida del SW: 0 tabs.get y 0 executeScript.
    const getsBefore = hSyslab.chromeApi.tabs.get.mock.calls.length;
    hSyslab.listeners.onActivated[0]({ tabId: 91 });
    await Promise.resolve();
    expect(hSyslab.chromeApi.tabs.get.mock.calls.length).toBe(getsBefore);
    expect(hSyslab.executed).toHaveLength(1);

    // Tras despertar un SW nuevo (memoria limpia, misma storage.session), valida origen con 1 tabs.get y 0 executeScript.
    const hSyslabWake = createHarness({
      tabs: [{ id: 91, url: 'http://10.4.69.90/syslab/resultados.php' }],
      sessionInitial: { ...hSyslab.sessionStore },
      executeScript: spec => (typeof spec.func === 'function' ? [{ frameId: 0, result: 'http://10.4.69.90/syslab/resultados.php' }] : []),
      sendMessage: (_tabId, msg) => (msg.type === 'RAYEN_SYSLAB_STATUS' ? { ok: true, bridgeId: 'sys-1' } : {}),
    });
    hSyslabWake.runtime.start();
    hSyslabWake.listeners.onActivated[0]({ tabId: 91 });
    await vi.waitFor(() => expect(hSyslabWake.chromeApi.tabs.get).toHaveBeenCalledWith(91));
    await Promise.resolve();
    expect(hSyslabWake.executed).toHaveLength(0);

    // En Ficha Médico, los 3 pings de verificación se despachan en paralelo en 1 RTT (sin cascada secuencial).
    let inFlight = 0, maxInFlight = 0;
    const releases: Array<() => void> = [];
    const hFicha = createHarness({
      tabs: [{ id: 92, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/101' }],
      sendMessage: (_tabId, msg) => new Promise(resolve => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        releases.push(() => {
          inFlight -= 1;
          if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') resolve({ relayReady: 'fichamedico' });
          else if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') resolve({ uiReady: true, uiBuildVersion: realManifest.version });
          else resolve({ mainReady: true });
        });
      }),
    });
    const check = hFicha.runtime.repairActivatedTab(92);
    await vi.waitFor(() => expect(releases).toHaveLength(3));
    expect(maxInFlight).toBe(3);
    releases.forEach(fn => fn());
    await expect(check).resolves.toEqual({ injected: false, healthy: true });
  });
});
