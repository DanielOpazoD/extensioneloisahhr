import { afterEach, describe, expect, it, vi } from 'vitest';

import manifest from '../../../extension/manifest.json';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import { loadWorker } from '../support/workerHarness.js';

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const flushFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

describe('Ola 3: HhrSharedUtils, HhrDomObserverHub y salud consolidada', () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length) {
      try {
        cleanups.pop()?.();
      } catch {
        // ignore cleanup errors
      }
    }
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-test-a');
    document.documentElement.removeAttribute('data-test-b');
  });

  it('normalizes Spanish clinical labels and builds DOM elements via HhrSharedUtils', () => {
    const utils = (globalThis as unknown as {
      HhrSharedUtils: {
        stripAccents: (value: unknown) => string;
        collapseSpace: (value: unknown) => string;
        plain: (value: unknown) => string;
        foldLower: (value: unknown) => string;
        alnumUpper: (value: unknown) => string;
        el: (tag: string, attrs?: Record<string, unknown>, text?: string) => HTMLElement;
      };
    }).HhrSharedUtils;

    expect(utils.stripAccents('Evolución Médica · Diagnóstico')).toBe('Evolucion Medica · Diagnostico');
    expect(utils.collapseSpace('  Presión   Arterial \n Media  ')).toBe('Presión Arterial Media');
    expect(utils.plain('  Médico   Tratante  ')).toBe('medico tratante');
    expect(utils.foldLower('  Órdenes   Clínicas ')).toBe('ordenes   clinicas');
    expect(utils.alnumUpper('Cama H1-C2 (Pediatría)')).toBe('CAMAH1C2PEDIATRIA');
    expect(utils.plain(null)).toBe('');

    const node = utils.el('button', { type: 'button', 'data-k': 42, 'data-skip': undefined }, 'Guardar');
    expect(node.tagName).toBe('BUTTON');
    expect(node.getAttribute('type')).toBe('button');
    expect(node.getAttribute('data-k')).toBe('42');
    expect(node.hasAttribute('data-skip')).toBe(false);
    expect(node.textContent).toBe('Guardar');
  });

  it('copies text via Clipboard API and falls back cleanly to textarea execCommand (DEC-113)', async () => {
    const utils = (globalThis as unknown as {
      HhrSharedUtils: {
        copyText: (
          text: unknown,
          options?: { documentRef?: Document | null; windowRef?: Window | typeof globalThis | null }
        ) => Promise<boolean>;
      };
    }).HhrSharedUtils;

    const written: string[] = [];
    const okWin = { navigator: { clipboard: { writeText: vi.fn(async (t: string) => { written.push(t); }) } } } as unknown as Window;
    expect(await utils.copyText('Lab 07/12: K 5,9↑', { windowRef: okWin, documentRef: document })).toBe(true);
    expect(written).toEqual(['Lab 07/12: K 5,9↑']);

    // Falls back cleanly when Clipboard API throws and removes the offscreen textarea in finally.
    const execSpy = vi.fn(() => true);
    const fakeDoc = {
      body: document.body,
      createElement: (tag: string) => document.createElement(tag),
      execCommand: execSpy,
    } as unknown as Document;
    const deniedWin = {
      navigator: { clipboard: { writeText: vi.fn(async () => { throw new Error('NotAllowedError'); }) } },
    } as unknown as Window;
    expect(await utils.copyText('12.345.678-9', { windowRef: deniedWin, documentRef: fakeDoc })).toBe(true);
    expect(execSpy).toHaveBeenCalledWith('copy');
    expect(document.body.querySelector('textarea')).toBeNull();

    // Propagates failure and still cleans up textarea when execCommand returns false.
    const failDoc = {
      body: document.body,
      createElement: (tag: string) => document.createElement(tag),
      execCommand: vi.fn(() => false),
    } as unknown as Document;
    await expect(utils.copyText('x', { windowRef: {} as Window, documentRef: failDoc })).rejects.toThrow();
    expect(document.body.querySelector('textarea')).toBeNull();
  });

  it('multiplexes tree, body, and root-attribute watchers on shared observers and disconnects at zero', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchTree: (cb: (records?: MutationRecord[]) => void, opts?: { childList?: boolean; attributes?: string[]; coalesce?: 'none' | 'raf' }) => () => void;
        watchBodyChildren: (cb: (records?: MutationRecord[]) => void, opts?: { coalesce?: 'none' | 'raf' }) => () => void;
        watchRootAttribute: (attr: string, cb: (records?: MutationRecord[]) => void, opts?: { coalesce?: 'none' | 'raf' }) => () => void;
        stats: () => { tree: number; body: number; rootAttributes: number; activeObservers: number };
      };
    }).HhrDomObserverHub;

    const baseline = hub.stats();
    const seenA: string[] = [];
    const seenB: string[] = [];
    let rafCount = 0;

    const stopA = hub.watchTree(
      records => {
        for (const r of records || []) seenA.push(`${r.type}:${r.attributeName || ''}`);
      },
      { childList: false, attributes: ['data-attr-a'] },
    );
    const stopB = hub.watchTree(
      records => {
        for (const r of records || []) seenB.push(`${r.type}:${r.attributeName || ''}`);
      },
      { childList: true, attributes: ['data-attr-b'] },
    );
    const stopRaf = hub.watchTree(
      () => {
        rafCount += 1;
      },
      { childList: true, coalesce: 'raf' },
    );
    cleanups.push(stopA, stopB, stopRaf);

    expect(hub.stats().tree).toBe(baseline.tree + 3);
    // All 3 tree subscribers share the single tree observer (at most +1 active observer).
    expect(hub.stats().activeObservers).toBeLessThanOrEqual(baseline.activeObservers + 1);

    const host = document.createElement('div');
    document.body.append(host);
    host.setAttribute('data-attr-a', '1');
    host.setAttribute('data-attr-b', '2');
    host.append(document.createElement('span'));
    host.append(document.createElement('span'));
    await flushMicrotasks();

    expect(seenA).toEqual(['attributes:data-attr-a']);
    expect(seenB).toContain('childList:');
    expect(seenB).toContain('attributes:data-attr-b');
    expect(seenB).not.toContain('attributes:data-attr-a');

    await flushFrame();
    expect(rafCount).toBe(1);

    // Body channel + root attribute channel
    let bodyHits = 0;
    const stopBody1 = hub.watchBodyChildren(() => { bodyHits += 1; });
    const stopBody2 = hub.watchBodyChildren(() => { bodyHits += 10; });
    cleanups.push(stopBody1, stopBody2);

    const attrEvents: Array<{ name: string | null; old: string | null; next: string | null }> = [];
    const stopRootA = hub.watchRootAttribute('data-test-a', records => {
      for (const r of records || []) {
        attrEvents.push({
          name: r.attributeName,
          old: r.oldValue,
          next: document.documentElement.getAttribute('data-test-a'),
        });
      }
    });
    const stopRootB = hub.watchRootAttribute('data-test-b', () => {
      attrEvents.push({ name: 'data-test-b', old: null, next: 'hit' });
    });
    cleanups.push(stopRootA, stopRootB);

    document.body.append(document.createElement('section'));
    document.documentElement.setAttribute('data-test-a', 'dark');
    await flushMicrotasks();

    expect(bodyHits).toBe(11);
    expect(attrEvents).toEqual([{ name: 'data-test-a', old: null, next: 'dark' }]);

    // Stop all subscribers created in this test and verify counts return cleanly to baseline.
    while (cleanups.length) cleanups.pop()?.();
    expect(hub.stats()).toEqual(baseline);
  });

  it('cancela solo el suscriptor retirado antes de pintar', async () => {
    const hub = (globalThis as any).HhrDomObserverHub;
    const element = document.createElement('div');
    const released = vi.fn(), live = vi.fn();
    const opts = { childList:true, coalesce:'raf' };
    const before = hub.stats();
    const stop = hub.watchElement(element, released, opts);
    const keep = hub.watchElement(element, live, opts);
    cleanups.push(stop, keep);
    element.append('uno');
    await flushMicrotasks();
    stop();
    stop();
    element.append('dos');
    await flushMicrotasks();
    await flushFrame();
    expect(released).not.toHaveBeenCalled();
    expect(live).toHaveBeenCalledOnce();
    keep();
    expect(hub.stats()).toEqual(before);
  });

  it('tracks observer callback latency and resets budget counters cleanly', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchBodyChildren: (cb: () => void) => () => void;
        perf: () => { callbacks: number; totalMs: number; maxMs: number };
        resetPerf: () => void;
      };
    }).HhrDomObserverHub;

    hub.resetPerf();
    expect(hub.perf()).toEqual({ callbacks: 0, totalMs: 0, maxMs: 0 });

    cleanups.push(hub.watchBodyChildren(() => {}));
    document.body.append(document.createElement('section'));
    await flushMicrotasks();

    const measured = hub.perf();
    expect(measured.callbacks).toBeGreaterThanOrEqual(1);
    expect(measured.totalMs).toBeGreaterThanOrEqual(0);
    expect(measured.maxMs).toBeLessThan(200);

    hub.resetPerf();
    expect(hub.perf()).toEqual({ callbacks: 0, totalMs: 0, maxMs: 0 });
  });

  it('isolates subscriber errors on shared channels so sibling watchers keep running', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchBodyChildren: (cb: () => void) => () => void;
      };
    }).HhrDomObserverHub;

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let siblingRan = false;
    const stopBad = hub.watchBodyChildren(() => {
      throw new Error('boom');
    });
    const stopGood = hub.watchBodyChildren(() => {
      siblingRan = true;
    });
    cleanups.push(stopBad, stopGood);

    document.body.append(document.createElement('div'));
    await flushMicrotasks();

    expect(siblingRan).toBe(true);
    expect(consoleSpy).toHaveBeenCalledWith('[HHR] Error en observador DOM');
  });

  it('multiplexes scoped element observers and Rapa Nui midnight rollover watchers via HhrDomObserverHub', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchElement: (
          target: Node,
          cb: (records?: MutationRecord[]) => void,
          opts?: Record<string, unknown>
        ) => () => void;
        watchDayChange: (cb: (dayKey?: string) => void) => () => void;
        stats: () => {
          tree: number;
          body: number;
          rootAttributes: number;
          scoped: number;
          dayWatchers: number;
          activeObservers: number;
        };
      };
    }).HhrDomObserverHub;

    const baseline = hub.stats();
    const host = document.createElement('section');
    document.body.append(host);
    let hitsA = 0;
    let hitsB = 0;
    const stopA = hub.watchElement(host, () => { hitsA += 1; }, { childList: true, subtree: true });
    const stopB = hub.watchElement(host, () => { hitsB += 1; }, { childList: true, subtree: true });
    cleanups.push(stopA, stopB);

    expect(hub.stats().scoped).toBe(baseline.scoped + 2);
    // Both subscribers targeting the same node and options share a single MutationObserver.
    expect(hub.stats().activeObservers).toBe(baseline.activeObservers + 1);

    host.append(document.createElement('p'));
    await flushMicrotasks();
    expect(hitsA).toBe(1);
    expect(hitsB).toBe(1);

    stopA();
    expect(hub.stats().scoped).toBe(baseline.scoped + 1);
    expect(hub.stats().activeObservers).toBe(baseline.activeObservers + 1);
    stopB();
    expect(hub.stats().scoped).toBe(baseline.scoped);
    expect(hub.stats().activeObservers).toBe(baseline.activeObservers);

    // Day-rollover watcher shares a single timer across subscribers and cleans up cleanly at zero.
    const stopDay1 = hub.watchDayChange(() => {});
    const stopDay2 = hub.watchDayChange(() => {});
    cleanups.push(stopDay1, stopDay2);
    expect(hub.stats().dayWatchers).toBe(baseline.dayWatchers + 2);
    stopDay1();
    stopDay2();
    expect(hub.stats().dayWatchers).toBe(baseline.dayWatchers);

    // No duplicate scripts between document_start and document_idle for Ficha Médico ISOLATED world.
    const fichaIsolated = (manifest.content_scripts || []).filter(
      entry => !entry.world && (entry.matches || []).includes('https://fichamedico.rayensalud.cl/*')
    );
    const allFiles = fichaIsolated.flatMap(entry => entry.js || []);
    expect(new Set(allFiles).size).toBe(allFiles.length);
  });

  it('pauses the clock while hidden and catches up once when visible', () => {
    const hub = (globalThis as unknown as { HhrDomObserverHub: {
      watchDayChange: (cb: (key: string) => void) => () => void
    }}).HhrDomObserverHub;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T04:59:59Z'));
    const hidden = vi.spyOn(document,'hidden','get').mockReturnValue(false);
    const changed = vi.fn();
    const stop = hub.watchDayChange(changed);
    try {
      hidden.mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(5000);
      expect(changed).not.toHaveBeenCalled();
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      expect(changed).toHaveBeenCalledExactlyOnceWith('2026-12-15');
      expect(vi.getTimerCount()).toBe(1);
    } finally { stop(); hidden.mockRestore(); vi.useRealTimers(); }
  });

  it('advances once across island midnight even if the tab also regains focus', async () => {
    const hub = (globalThis as unknown as { HhrDomObserverHub: {
      watchDayChange: (cb: (key: string) => void) => () => void
    }}).HhrDomObserverHub;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T04:59:59Z'));
    const changed = vi.fn();
    const stop = hub.watchDayChange(changed);
    try {
      expect(changed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2200);
      window.dispatchEvent(new Event('focus'));
      expect(changed).toHaveBeenCalledExactlyOnceWith('2026-12-15');
    } finally { stop(); vi.useRealTimers(); }
  });

  it('releases every scoped observer and frame across 200 remounts', async () => {
    const hub = (globalThis as unknown as { HhrDomObserverHub: {
      watchElement: (target: Node, cb: () => void, options: object) => () => void;
      stats: () => { activeObservers: number };
    }}).HhrDomObserverHub;
    const before = hub.stats();
    const stale = vi.fn();
    for (let i = 0; i < 200; i++) {
      const node = document.createElement('section');
      const stop = hub.watchElement(node, stale, { childList:true, coalesce:'raf' });
      node.append(document.createElement('p'));
      const later = hub.watchElement(node, stale, { childList:true });
      expect(hub.stats().activeObservers).toBe(before.activeObservers + 1);
      if (i % 2) await flushMicrotasks();
      later();
      stop();
      stop();
    }
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(stale).not.toHaveBeenCalled();
    expect(hub.stats()).toEqual(before);
  });

  it('resumes after several days away without replaying missed dates', () => {
    const hub = (globalThis as unknown as { HhrDomObserverHub: {
      watchDayChange: (fn: (key: string) => void) => () => void
    }}).HhrDomObserverHub;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    const changed = vi.fn();
    const stop = hub.watchDayChange(changed);
    try {
      vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
      window.dispatchEvent(new Event('pageshow'));
      window.dispatchEvent(new Event('pageshow'));
      expect(changed).toHaveBeenCalledExactlyOnceWith('2026-12-18');
      stop();
      expect(vi.getTimerCount()).toBe(0);
      vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
      window.dispatchEvent(new Event('pageshow'));
      expect(changed).toHaveBeenCalledTimes(1);
    } finally { stop(); vi.useRealTimers(); }
  });

  it('keeps queued changes with the original view when a second view mounts in the same tick', async () => {
    type Listen = (fn: (records: MutationRecord[]) => void, opts?: object) => () => void;
    const hub = (globalThis as unknown as {HhrDomObserverHub: {
      watchTree: Listen; watchBodyChildren: Listen;
      watchElement: (target: Element, fn: Parameters<Listen>[0], opts: object) => () => void;
    }}).HhrDomObserverHub;
    for (const watch of [hub.watchTree, hub.watchBodyChildren,
      (fn: Parameters<Listen>[0]) => hub.watchElement(document.body, fn, {childList:true})]) {
      const old = vi.fn(), fresh = vi.fn();
      const stop = watch(old);
      document.body.append(document.createElement('div'));
      const close = watch(fresh, {attributes:['aria-selected']});
      cleanups.push(stop, close);
      await flushMicrotasks();
      expect(old).toHaveBeenCalledOnce();
      expect(fresh).not.toHaveBeenCalled();
      document.body.append(document.createElement('div'));
      stop();
      await flushMicrotasks();
      expect(old).toHaveBeenCalledOnce();
      expect(fresh).toHaveBeenCalledOnce();
      fresh.mockClear();
      const first = document.createElement('p');
      const second = document.createElement('span');
      document.body.append(first);
      const unsubscribe = watch(() => {});
      document.body.append(second);
      await flushMicrotasks();
      expect(fresh.mock.calls.flatMap(([records]) => records.map((r: MutationRecord) => r.addedNodes[0]))).toEqual([first, second]);
      unsubscribe();
      close();
    }
  });

  it('preserves pending mutations across dynamic attributeFilter reconfigurations and routes lifecycle watchers through the hub', async () => {
    await import('../../../extension/centro/hhr-prescription-ui-lifecycle.js');
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchTree: (cb: (records?: MutationRecord[]) => void, opts?: Record<string, unknown>) => () => void;
        stats: () => { tree: number; body: number; rootAttributes: number; activeObservers: number };
      };
      HhrPrescriptionUiLifecycle: {
        create: (chromeApi: unknown) => {
          waitForModalClosure: (cb: () => void) => void;
          watchSupersession: (cb: () => void) => () => void;
          claim: () => void;
        };
      };
    }).HhrDomObserverHub;
    const lifecycleFactory = (globalThis as unknown as {
      HhrPrescriptionUiLifecycle: {
        create: (chromeApi: unknown) => {
          waitForModalClosure: (cb: () => void) => void;
          watchSupersession: (cb: () => void) => () => void;
          claim: () => void;
        };
      };
    }).HhrPrescriptionUiLifecycle;

    const baseline = hub.stats();
    let seenChildMutation = 0;
    cleanups.push(hub.watchTree(() => { seenChildMutation += 1; }, { childList: true }));

    // Mutate synchronously, then immediately attach a subscriber with a new attributeFilter
    // (which reconfigures the shared MutationObserver via syncTree): the in-flight mutation must not be lost.
    const marker = document.createElement('div');
    document.body.append(marker);
    cleanups.push(hub.watchTree(() => {}, { childList: false, attributes: ['aria-selected'] }));
    await flushMicrotasks();
    expect(seenChildMutation).toBeGreaterThanOrEqual(1);

    // Lifecycle watchers subscribe to the shared hub and clean up back to zero.
    const modal = document.createElement('div');
    modal.id = 'hhr-prescription-print-modal';
    document.body.append(modal);
    const chromeMock = { runtime: { getManifest: () => ({ version: '0.48.345' }) } };
    const lifecycle = lifecycleFactory.create(chromeMock);
    let modalClosed = false;
    let superseded = false;
    lifecycle.claim();
    lifecycle.waitForModalClosure(() => { modalClosed = true; });
    const stopSupersession = lifecycle.watchSupersession(() => { superseded = true; });
    cleanups.push(stopSupersession);

    expect(hub.stats().rootAttributes).toBe(baseline.rootAttributes + 1);
    modal.remove();
    document.documentElement.setAttribute('data-hhr-ui-active-instance', 'newer-copy');
    await flushMicrotasks();
    expect(modalClosed).toBe(true);
    expect(superseded).toBe(true);

    while (cleanups.length) cleanups.pop()?.();
    document.documentElement.removeAttribute('data-hhr-ui-active-instance');
    expect(hub.stats()).toEqual(baseline);
  });

  it('loads consolidated salud runtimes in worker and reinjects Ficha Médico MAIN with shared contracts', async () => {
    const executed: Array<{ world?: string; files?: string[] }> = [];
    const { context } = loadWorker();

    expect(context.HhrSharedUtils).toBeDefined();
    expect(context.HhrRuntimeGeneration).toBeDefined();
    expect(context.HhrRuntimeGenerationRecovery).toBeDefined();
    expect(context.HhrHealthReportCacheRuntime).toBeDefined();
    expect(context.HhrHealthRelaySelfRepair).toBeDefined();
    expect(context.HhrHealthTabEventsRuntime).toBeDefined();
    expect(context.HhrHealthHeartbeatRuntime).toBeDefined();
    expect(context.HhrRelayReinjectionRuntime).toBeDefined();

    const mockChrome = {
      runtime: { getManifest: () => manifest },
      tabs: {
        get: async () => ({ id: 7, url: 'https://fichamedico.rayensalud.cl/clinical' }),
        sendMessage: async (_tabId: number, msg: { type: string }) => {
          if (msg.type === 'RAYEN_EXTENSION_RELAY_PING') return { relayReady: 'fichamedico' };
          if (msg.type === 'RAYEN_EXTENSION_FICHA_UI_PING') {
            return { uiReady: true, uiBuildVersion: manifest.version };
          }
          if (msg.type === 'RAYEN_EXTENSION_MAIN_PING') return { mainReady: true };
          return {};
        },
      },
      scripting: {
        executeScript: async (spec: { world?: string; files?: string[] }) => {
          executed.push(spec);
          return [];
        },
      },
    };

    const reinjection = context.HhrRelayReinjectionRuntime.create({
      chromeApi: mockChrome,
      withTimeout: <T>(promise: Promise<T>) => promise,
      timeoutMs: 2000,
    });
    const result = await reinjection.reinjectTab({
      tabId: 7,
      requiredFile: 'contenido/content-fichamedico.js',
    });

    expect(result).toEqual({ injected: true });
    const mainCall = executed.find(call => call.world === 'MAIN');
    expect(mainCall?.files).toContain('contratos/shared-text-dom.js');
    expect(mainCall?.files).toContain('contratos/clinical-read-error-contract.js');
  });

  it('omite pestañas en página de error de Chrome sin saturar la consola ni bloquear la sesión', async () => {
    const { context } = loadWorker();
    const warnings: unknown[][] = [];
    const mockChrome = {
      runtime: { getManifest: () => manifest },
      tabs: {
        get: async (tabId: number) => ({
          id: tabId,
          url: tabId === 99
            ? 'http://localhost:3000/'
            : 'https://fichamedico.rayensalud.cl/clinical',
        }),
        query: async ({ url }: { url: string[] }) => (
          url.some(pattern => pattern.includes('localhost:3000'))
            ? [{ id: 99, url: 'http://localhost:3000/' }]
            : []
        ),
        sendMessage: async () => {
          throw new Error('Could not establish connection. Receiving end does not exist.');
        },
      },
      scripting: {
        executeScript: async ({ target }: { target: { tabId: number } }) => {
          if (target.tabId === 99) {
            throw new Error('Frame with ID 0 is showing error page');
          }
          throw new Error('Unexpected scripting failure');
        },
      },
    };

    const runtime = context.HhrRelayReinjectionRuntime.create({
      chromeApi: mockChrome,
      withTimeout: <T>(promise: Promise<T>) => promise,
      timeoutMs: 2000,
      log: (...args: unknown[]) => warnings.push(args),
    });

    const skipped = await runtime.reinjectTab({
      tabId: 99,
      requiredFile: 'contenido/content-hhr.js',
    });
    expect(skipped).toEqual({ injected: false, reason: 'tab_uninjectable' });
    expect(warnings).toHaveLength(0);

    const repair = await runtime.repairMissingRelay('contenido/content-hhr.js');
    expect(repair).toEqual({ injectedTabs: 0, failedTabs: 0, complete: true });
    expect(warnings).toHaveLength(0);

    // Genuine scripting errors still warn and surface as failed.
    const failed = await runtime.reinjectTab({
      tabId: 7,
      requiredFile: 'contenido/content-fichamedico.js',
    });
    expect(failed).toEqual({ injected: false, reason: 'injection_failed' });
    expect(warnings).toHaveLength(1);
  });

  it('filtra ruido efímero de MUI (ripples/tooltips) y evita trabajo duplicado en suscriptores RAF activos (DEC-088)', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchTree: (cb: (records?: MutationRecord[]) => void, opts?: { childList?: boolean; attributes?: string[]; coalesce?: 'none' | 'raf' }) => () => void;
        isEphemeralNoiseRecord: (record: MutationRecord) => boolean;
      };
    }).HhrDomObserverHub;

    const captured: MutationRecord[] = [];
    let rafHits = 0;
    cleanups.push(
      hub.watchTree(recs => { if (recs) captured.push(...recs); }, { childList: true, attributes: ['class'] }),
      hub.watchTree(() => { rafHits += 1; }, { childList: true, coalesce: 'raf' }),
    );

    const btn = document.createElement('button');
    const rippleRoot = document.createElement('span');
    rippleRoot.className = 'MuiTouchRipple-root';
    btn.append(rippleRoot);
    document.body.append(btn);
    await flushMicrotasks();
    captured.length = 0;

    // 1. Mutaciones puras de ripple y tooltip se clasifican como ruido efímero.
    const ripple = document.createElement('span');
    ripple.className = 'MuiTouchRipple-ripple';
    rippleRoot.append(ripple);
    ripple.remove();
    const tooltip = document.createElement('div');
    tooltip.className = 'MuiTooltip-popper';
    document.body.append(tooltip);
    tooltip.remove();
    await flushMicrotasks();

    expect(captured.length).toBeGreaterThanOrEqual(4);
    expect(captured.every(rec => hub.isEphemeralNoiseRecord(rec))).toBe(true);

    // 2. Mutaciones clínicas reales nunca se descartan como ruido.
    captured.length = 0;
    const card = document.createElement('div');
    card.className = 'MuiCard-root';
    document.body.append(card);
    await flushMicrotasks();
    expect(captured.some(rec => !hub.isEphemeralNoiseRecord(rec))).toBe(true);

    await flushFrame();
    expect(rafHits).toBe(1);
  });

  it('omite ruido efímero MUI en la fuente cuando ignoreNoise es true en watchTree y watchElement', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchTree: (cb: (records?: MutationRecord[]) => void, opts?: Record<string, unknown>) => () => void;
        watchElement: (target: Element, cb: (records?: MutationRecord[]) => void, opts?: Record<string, unknown>) => () => void;
      };
    }).HhrDomObserverHub;

    const treeHits: number[] = [];
    const scopedHits: number[] = [];
    const host = document.createElement('section');
    const rippleRoot = document.createElement('span');
    rippleRoot.className = 'MuiTouchRipple-root';
    host.append(rippleRoot);
    document.body.append(host);

    cleanups.push(
      hub.watchTree(recs => { treeHits.push(recs?.length || 0); }, { childList: true, ignoreNoise: true }),
      hub.watchElement(host, recs => { scopedHits.push(recs?.length || 0); }, { childList: true, subtree: true, ignoreNoise: true }),
    );

    // Ripple & tooltip mutations never wake ignoreNoise subscribers.
    const ripple = document.createElement('span');
    ripple.className = 'MuiTouchRipple-ripple';
    rippleRoot.append(ripple);
    ripple.remove();
    const tooltip = document.createElement('div');
    tooltip.className = 'MuiTooltip-popper';
    document.body.append(tooltip);
    tooltip.remove();
    await flushMicrotasks();

    expect(treeHits).toEqual([]);
    expect(scopedHits).toEqual([]);

    // Real clinical DOM mutation wakes both subscribers immediately.
    const note = document.createElement('p');
    note.textContent = 'Evolución';
    host.append(note);
    await flushMicrotasks();

    expect(treeHits).toEqual([1]);
    expect(scopedHits).toEqual([1]);
  });

  it('coalesce: microtask agrupa ráfagas de mutaciones en una sola entrega y materialIconKind cachea por nodo SVG (DEC-220)', async () => {
    const hub = (globalThis as unknown as {
      HhrDomObserverHub: {
        watchTree: (cb: () => void, opts?: Record<string, unknown>) => () => void;
      };
    }).HhrDomObserverHub;
    let calls = 0;
    cleanups.push(hub.watchTree(() => { calls += 1; }, { childList: true, coalesce: 'microtask' }));

    const box = document.createElement('div');
    document.body.append(box);
    box.append(document.createElement('span'));
    box.append(document.createElement('span'));
    expect(calls).toBe(0);
    await flushMicrotasks();
    await flushMicrotasks();
    expect(calls).toBe(1);

    const shared = (globalThis as unknown as {
      HhrSharedUtils: { materialIconKind: (svg: Element) => string };
    }).HhrSharedUtils;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('data-testid', 'EditOutlinedIcon');
    expect(shared.materialIconKind(svg)).toBe('edit');
    expect(shared.materialIconKind(svg)).toBe('edit');
  });
});
