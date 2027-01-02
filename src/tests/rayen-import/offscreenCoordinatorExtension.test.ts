// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/offscreen-contract.js';
import '../../../extension/syslab/offscreen-coordinator.js';

type OffscreenContract = {
  version: number;
  target: string;
  documentPath: string;
  maxPending: number;
  minTimeoutMs: number;
  maxTimeoutMs: number;
  handshakeTimeoutMs: number;
};

type Coordinator = {
  ensure: () => Promise<{ documentId: string; contextId: string; generation: number }>;
  request: (channel: string, payload: unknown, opts?: { timeoutMs?: number; signal?: AbortSignal }) => Promise<unknown>;
  close: (opts?: { force?: boolean }) => Promise<void>;
  getDiagnostics: () => {
    completed: number;
    failed: number;
    cancelled: number;
    timedOut: number;
    pending: number;
    generation: number;
    ready: boolean;
    ensuring: boolean;
    closing: boolean;
  };
};

const contract = () => (globalThis as unknown as { HhrOffscreenContract: OffscreenContract }).HhrOffscreenContract;
const coordinatorApi = () =>
  (globalThis as unknown as { HhrOffscreenCoordinator: { create: (deps: Record<string, unknown>) => Coordinator } })
    .HhrOffscreenCoordinator;

const DOC_URL = 'chrome-extension://ext-id/syslab-offscreen.html';

const createMockChrome = (opts: {
  initialContexts?: Array<{ contextId: string; documentUrl: string; frameId?: number }>;
  onSendMessage?: (msg: Record<string, unknown>) => unknown;
  createDocument?: () => Promise<void>;
  closeDocument?: () => Promise<void>;
} = {}) => {
  let contexts = [...(opts.initialContexts || [])];
  const sent: Array<Record<string, unknown>> = [];
  let createdCount = 0;

  const chrome = {
    runtime: {
      getURL: (p: string) => `chrome-extension://ext-id/${p}`,
      getContexts: vi.fn(async () => contexts),
      sendMessage: vi.fn(async (msg: Record<string, unknown>) => {
        sent.push(msg);
        if (opts.onSendMessage) return opts.onSendMessage(msg);
        if (msg.action === 'probe') {
          return { version: contract().version, requestId: msg.requestId, documentId: 'doc-1', ok: true, result: { ready: true } };
        }
        if (msg.action === 'request') {
          return { version: contract().version, requestId: msg.requestId, documentId: msg.documentId, ok: true, result: { echo: msg.channel } };
        }
        return { ok: true };
      }),
    },
    offscreen: {
      createDocument: vi.fn(async () => {
        createdCount += 1;
        if (opts.createDocument) await opts.createDocument();
        contexts = [{ contextId: 'ctx-' + createdCount, documentUrl: DOC_URL, frameId: 0 }];
      }),
      closeDocument: vi.fn(async () => {
        if (opts.closeDocument) await opts.closeDocument();
        contexts = [];
      }),
    },
  };

  return {
    chrome,
    sent,
    setContexts: (next: Array<{ contextId: string; documentUrl: string; frameId?: number }>) => { contexts = next; },
  };
};

describe('HhrOffscreenCoordinator direct unit coverage (DEC-102)', () => {
  it('coalesces concurrent ensure() calls, creates one offscreen document, and completes requests', async () => {
    const { chrome } = createMockChrome();
    const coord = coordinatorApi().create({ chrome });

    const [a, b] = await Promise.all([coord.ensure(), coord.ensure()]);
    expect(a).toEqual({ documentId: 'doc-1', contextId: 'ctx-1', generation: 0 });
    expect(b).toEqual(a);
    expect(chrome.offscreen.createDocument).toHaveBeenCalledTimes(1);

    const res = await coord.request('pdf-parse', { bytes: 4 });
    expect(res).toEqual({ echo: 'pdf-parse' });
    expect(coord.getDiagnostics()).toMatchObject({ completed: 1, failed: 0, pending: 0, ready: true });
  });

  it('rejects unsupported environments and foreign offscreen documents fail-closed', async () => {
    const noContexts = coordinatorApi().create({ chrome: { runtime: {} } });
    await expect(noContexts.ensure()).rejects.toMatchObject({ code: 'OFFSCREEN_UNSUPPORTED' });

    const { chrome } = createMockChrome({
      initialContexts: [{ contextId: 'foreign', documentUrl: 'chrome-extension://ext-id/other.html', frameId: 0 }],
    });
    const foreign = coordinatorApi().create({ chrome });
    await expect(foreign.ensure()).rejects.toMatchObject({ code: 'OFFSCREEN_FOREIGN_DOCUMENT' });
  });

  it('enforces handshake timeout and rejects invalid handshake payloads', async () => {
    vi.useFakeTimers();
    try {
      const { chrome } = createMockChrome({
        initialContexts: [{ contextId: 'ctx-1', documentUrl: DOC_URL, frameId: 0 }],
        onSendMessage: () => new Promise(() => {}),
      });
      const coord = coordinatorApi().create({ chrome, setTimeout, clearTimeout });
      const pending = coord.ensure();
      const caught = pending.catch(err => err);
      await vi.advanceTimersByTimeAsync(contract().handshakeTimeoutMs + 10);
      expect(await caught).toMatchObject({ code: 'OFFSCREEN_HANDSHAKE_TIMEOUT' });
    } finally {
      vi.useRealTimers();
    }

    const { chrome: badHandshakeChrome } = createMockChrome({
      initialContexts: [{ contextId: 'ctx-1', documentUrl: DOC_URL, frameId: 0 }],
      onSendMessage: msg => ({ version: 999, requestId: msg.requestId, documentId: 'doc-1', ok: true, result: { ready: true } }),
    });
    const bad = coordinatorApi().create({ chrome: badHandshakeChrome });
    await expect(bad.ensure()).rejects.toMatchObject({ code: 'OFFSCREEN_INVALID_HANDSHAKE' });
  });

  it('enforces admission bounds (OFFSCREEN_BUSY, invalid requests, pre-aborted and in-flight abort with cancel)', async () => {
    let releaseRequest!: (v: unknown) => void;
    const { chrome, sent } = createMockChrome({
      initialContexts: [{ contextId: 'ctx-1', documentUrl: DOC_URL, frameId: 0 }],
      onSendMessage: msg => {
        if (msg.action === 'probe') {
          return { version: contract().version, requestId: msg.requestId, documentId: 'doc-1', ok: true, result: { ready: true } };
        }
        if (msg.action === 'request') {
          return new Promise(resolve => { releaseRequest = resolve; });
        }
        return { ok: true };
      },
    });
    const coord = coordinatorApi().create({ chrome });

    await expect(coord.request('', {})).rejects.toMatchObject({ code: 'OFFSCREEN_INVALID_REQUEST' });
    await expect(coord.request('ch', {}, { timeoutMs: Number.NaN })).rejects.toMatchObject({ code: 'OFFSCREEN_INVALID_REQUEST' });

    const preAborted = new AbortController();
    preAborted.abort();
    await expect(coord.request('ch', {}, { signal: preAborted.signal })).rejects.toMatchObject({ code: 'OFFSCREEN_ABORTED' });

    const inflightAbort = new AbortController();
    const p = coord.request('slow', { a: 1 }, { signal: inflightAbort.signal });
    await vi.waitFor(() => expect(sent.some(m => m.action === 'request')).toBe(true));
    inflightAbort.abort();
    await expect(p).rejects.toMatchObject({ code: 'OFFSCREEN_ABORTED' });
    expect(sent.some(m => m.action === 'cancel')).toBe(true);
    expect(coord.getDiagnostics()).toMatchObject({ cancelled: 1, failed: 1, pending: 0 });
    releaseRequest({ ok: true });

    // Fill maxPending slots to verify OFFSCREEN_BUSY.
    const { chrome: busyChrome } = createMockChrome({
      initialContexts: [{ contextId: 'ctx-1', documentUrl: DOC_URL, frameId: 0 }],
      onSendMessage: msg => msg.action === 'probe'
        ? { version: contract().version, requestId: msg.requestId, documentId: 'doc-1', ok: true, result: { ready: true } }
        : new Promise(() => {}),
    });
    const busyCoord = coordinatorApi().create({ chrome: busyChrome });
    const slots = Array.from({ length: contract().maxPending }, (_, i) => busyCoord.request('ch-' + i, {}));
    await expect(busyCoord.request('overflow', {})).rejects.toMatchObject({ code: 'OFFSCREEN_BUSY' });
    await busyCoord.close({ force: true });
    await expect(Promise.allSettled(slots)).resolves.toHaveLength(contract().maxPending);
  });

  it('tracks request timeouts, structured handler errors, malformed responses, and safe vs forced close()', async () => {
    vi.useFakeTimers();
    try {
      const { chrome, sent } = createMockChrome({
        initialContexts: [{ contextId: 'ctx-1', documentUrl: DOC_URL, frameId: 0 }],
        onSendMessage: msg => {
          if (msg.action === 'probe') {
            return { version: contract().version, requestId: msg.requestId, documentId: 'doc-1', ok: true, result: { ready: true } };
          }
          if (msg.channel === 'hang') return new Promise(() => {});
          if (msg.channel === 'structured-err') {
            return {
              version: contract().version, requestId: msg.requestId, documentId: msg.documentId,
              ok: false, error: { code: 'SYSLAB_PARSE_ERR', message: 'Formato inválido' },
            };
          }
          return { version: contract().version, requestId: msg.requestId, documentId: msg.documentId, ok: 'nope' };
        },
      });
      const coord = coordinatorApi().create({ chrome, setTimeout, clearTimeout });

      const timedOut = coord.request('hang', {}, { timeoutMs: 250 });
      const caughtTimeout = timedOut.catch(err => err);
      // Wait for probe + request dispatch, then refuse non-forced close while active.
      await vi.advanceTimersByTimeAsync(10);
      await expect(coord.close({ force: false })).rejects.toMatchObject({ code: 'OFFSCREEN_ACTIVE_REQUESTS' });

      await vi.advanceTimersByTimeAsync(250);
      expect(await caughtTimeout).toMatchObject({ code: 'OFFSCREEN_TIMEOUT' });
      expect(sent.some(m => m.action === 'cancel')).toBe(true);
      expect(coord.getDiagnostics()).toMatchObject({ timedOut: 1, failed: 1 });

      await expect(coord.request('structured-err', {})).rejects.toMatchObject({
        code: 'SYSLAB_PARSE_ERR',
        message: 'Formato inválido',
      });
      await expect(coord.request('malformed', {})).rejects.toMatchObject({ code: 'OFFSCREEN_INVALID_RESPONSE' });

      await coord.close();
      expect(chrome.offscreen.closeDocument).toHaveBeenCalledTimes(1);
      expect(coord.getDiagnostics()).toMatchObject({ ready: false, pending: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('invalidates stale generation when offscreen context changes between calls', async () => {
    let docSeq = 0;
    const { chrome, setContexts } = createMockChrome({
      initialContexts: [{ contextId: 'ctx-a', documentUrl: DOC_URL, frameId: 0 }],
      onSendMessage: msg => {
        if (msg.action === 'probe') {
          docSeq += 1;
          return { version: contract().version, requestId: msg.requestId, documentId: 'doc-' + docSeq, ok: true, result: { ready: true } };
        }
        return { version: contract().version, requestId: msg.requestId, documentId: msg.documentId, ok: true, result: 'ok' };
      },
    });
    const coord = coordinatorApi().create({ chrome });
    expect((await coord.ensure()).generation).toBe(0);

    setContexts([{ contextId: 'ctx-b', documentUrl: DOC_URL, frameId: 0 }]);
    const second = await coord.ensure();
    expect(second.contextId).toBe('ctx-b');
    expect(second.generation).toBe(1);
  });

  it('cierra automáticamente el documento offscreen tras inactividad vía alarma MV3 sin interrumpir solicitudes en curso (DEC-223)', async () => {
    const alarmListeners: Array<(alarm: { name: string }) => void> = [];
    const createdAlarms: Array<{ name: string; info: Record<string, unknown> }> = [];
    const clearedAlarms: string[] = [];
    const { chrome } = createMockChrome({
      initialContexts: [{ contextId: 'ctx-idle', documentUrl: DOC_URL, frameId: 0 }],
      onSendMessage: msg => ({
        version: contract().version,
        requestId: msg.requestId,
        documentId: 'doc-idle',
        ok: true,
        result: msg.action === 'probe' ? { ready: true } : { done: true },
      }),
    });
    (chrome as Record<string, unknown>).alarms = {
      create: vi.fn((name: string, info: Record<string, unknown>) => createdAlarms.push({ name, info })),
      clear: vi.fn(async (name: string) => { clearedAlarms.push(name); return true; }),
      onAlarm: { addListener: vi.fn((fn: (alarm: { name: string }) => void) => alarmListeners.push(fn)) },
    };

    const coord = coordinatorApi().create({ chrome, idleTimeoutMinutes: 5 });
    await expect(coord.request('pdf', { op: 'pdf-count-pages' })).resolves.toEqual({ done: true });
    expect(createdAlarms.at(-1)).toEqual({ name: 'hhr-offscreen-idle-close', info: { delayInMinutes: 5 } });

    // Disparar la alarma ociosa cierra el documento offscreen y limpia el estado.
    alarmListeners.forEach(fn => fn({ name: 'hhr-offscreen-idle-close' }));
    await vi.waitFor(() => expect(chrome.offscreen.closeDocument).toHaveBeenCalledTimes(1));
    expect(clearedAlarms).toContain('hhr-offscreen-idle-close');
    expect(coord.getDiagnostics().ready).toBe(false);
  });
});
