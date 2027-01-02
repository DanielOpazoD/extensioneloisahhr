// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/ficha/hhr-ficha-dialog-parts.js';
import '../../../extension/ficha/hhr-ficha-dialogs.js';
import '../../../extension/ficha/hhr-ficha-drafts.js';
import '../../../extension/centro/hhr-prescription-content-runtime.js';
import '../../../extension/centro/hhr-prescription-ui-lifecycle.js';

describe('Wave 7A — stability, OFF->ON parity, retry contract and Plan portal gating (DEC-228)', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    document.documentElement.removeAttribute('data-hhr-worklist-page');
    document.documentElement.removeAttribute('data-hhr-mod-evolution');
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('HhrFichaDrafts.scanInline coalesces in-flight contextDraft IPCs and preserves typed text', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/7712');
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = `<section id="shiftChangeEntrySection"><textarea></textarea></section>`;
    const field = document.querySelector('#shiftChangeEntrySection textarea');

    const pendingCallbacks = [];
    const sent = [];
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test-ext',
        sendMessage: (msg, cb) => {
          sent.push(msg);
          pendingCallbacks.push(cb);
        },
      },
    });

    // Simulate 3 consecutive frames while MV3 SW is waking up (~65 ms).
    globalThis.HhrFichaDrafts.scanInline();
    globalThis.HhrFichaDrafts.scanInline();
    globalThis.HhrFichaDrafts.scanInline();
    await Promise.resolve();

    const contextReads = sent.filter(m => m.action === 'contextDraft' && m.scope === 'handoff');
    expect(contextReads).toHaveLength(1);

    // Clinician types before the first SW reply settles.
    field.value = 'Paciente estable en turno';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    globalThis.HhrFichaDrafts.scanInline();
    expect(sent.filter(m => m.action === 'contextDraft' && m.scope === 'handoff')).toHaveLength(1);

    // Resolve the single in-flight read cleanly; no offer overwrites the user's text.
    pendingCallbacks.forEach(cb => cb?.({ ok: true, draft: { at: Date.now() - 5000, fields: { main: 'Viejo' } } }));
    await Promise.resolve();
    expect(field.value).toBe('Paciente estable en turno');
    expect(document.querySelector('.hhr-draft-offer')).toBeNull();
  });

  it('retries SURGICAL_PROTOCOL_REQUEST and EXTENSION_RELEASE_STATUS on transient cold-SW errors', async () => {
    const types = globalThis.HhrRayenMessageContract.types;
    for (const type of [types.SURGICAL_PROTOCOL_REQUEST, types.EXTENSION_RELEASE_STATUS]) {
      let attempts = 0;
      const chromeApi = {
        runtime: {
          lastError: null,
          sendMessage: (_msg, cb) => {
            attempts += 1;
            if (attempts === 1) {
              chromeApi.runtime.lastError = { message: 'The message channel closed before a response was received.' };
              cb(undefined);
              chromeApi.runtime.lastError = null;
            } else {
              cb({ ok: true, retried: true });
            }
          },
        },
      };
      const send = globalThis.HhrPrescriptionContentRuntime.createSendMessage({
        runtimeMessages: types,
        chromeApi,
        windowRef: window,
      });
      const res = await send({ type });
      expect(attempts).toBe(2);
      expect(res).toEqual({ ok: true, retried: true });
    }
  });

  it('keeps inject-fichamedico sniffer outermost and warmup before locationchange on OFF->ON without F5', async () => {
    const offStore = new Map([['hhr-eloisa-original', '1']]);
    const listeners = new Map();
    const order = [];
    const baseFetch = vi.fn(async url => new Response(JSON.stringify({
      ok: true,
      session: {
        token: 'HSP test-token-7a',
        facilityId: '10',
        healthCarePractitionerId: '20',
        healthCarePractitionerRoleId: '30',
        role: 'Médico',
        fullName: 'Dr. Prueba',
        expirationDate: new Date(Date.now() + 3600_000).toISOString(),
      },
    }), { status: 200, headers: { 'content-type': 'application/json' } }));

    const fakeHistory = {
      pushState: vi.fn((_s, _t, url) => { fakeWin.location.pathname = String(url || '/'); }),
      replaceState: vi.fn((_s, _t, url) => { fakeWin.location.pathname = String(url || '/'); }),
    };
    const fakeWin = {
      fetch: baseFetch,
      history: fakeHistory,
      Response,
      Request,
      AbortController,
      location: {
        origin: 'https://fichamedico.rayensalud.cl',
        hostname: 'fichamedico.rayensalud.cl',
        pathname: '/dashboard/encounter-list/100',
        href: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/100',
      },
      localStorage: { getItem: k => (offStore.has(k) ? offStore.get(k) : null) },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      setTimeout,
      clearTimeout,
      postMessage: vi.fn(),
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
      dispatchEvent: ev => {
        order.push(ev.type);
        for (const fn of listeners.get(ev.type) || []) fn(ev);
      },
    };
    const fakeDoc = {
      documentElement: { dataset: {} },
      head: { querySelector: () => null, appendChild: () => {} },
      hidden: false,
      addEventListener: () => {},
    };
    fakeWin.document = fakeDoc;
    const fakeRoot = {
      ...fakeWin,
      window: fakeWin,
      document: fakeDoc,
      HhrEloisaMap: globalThis.HhrEloisaMap,
      HhrBridgeGeneration: { createMain: () => ({ metadata: () => ({ bridgeProtocolVersion: 1, bridgeGeneration: 'g1' }), accept: () => null, post: () => {} }) },
      HhrConnectionRelayRecovery: {
        reactivateMain: () => false,
        installMain: (win, key, handler) => { win[key] = { reactivate: () => {}, handler }; },
      },
      HhrFichaMedicoSessionDomHelpers: {
        normalizeSessionExpiry: () => Date.now() + 3600_000,
        normalizeSessionRole: () => 'Médico',
      },
      HhrFichaMedicoReadResilience: {
        readSession: fn => fn(new AbortController().signal),
        isNetworkFailure: () => false,
        describeSessionStatus: ({ sessionReady }) => ({ ready: sessionReady, message: '' }),
      },
    };

    const mapSrc = readExtensionAsset('contratos/eloisa-map-main.js');
    const summaryReadSrc = readExtensionAsset('salud/hhr-summary-read-main.js');
    const optSrc = readExtensionAsset('salud/hhr-eloisa-net-optimizer-main.js');
    const injectSrc = readExtensionAsset('fichamedico/inject-fichamedico.js');
    const runInMain = src => Function(
      'window', 'document', 'globalThis', 'self', 'history', 'URL', 'XMLHttpRequest', 'HTMLAnchorElement', 'CustomEvent', src
    )(fakeWin, fakeDoc, fakeRoot, fakeRoot, fakeHistory, URL, { prototype: { open() {}, setRequestHeader() {} } }, undefined, CustomEvent);

    // Load in manifest order while OFF: optimizer stays dormant, inject wraps fetch/history.
    runInMain(mapSrc);
    runInMain(summaryReadSrc);
    runInMain(optSrc);
    runInMain(injectSrc);

    expect(fakeRoot.HhrEloisaNetOptimizer.isEnabled()).toBe(false);
    expect(typeof fakeWin.fetch.__hhrWrapDownstream).toBe('function');
    expect(typeof fakeHistory.pushState.__hhrAddBeforeDispatch).toBe('function');

    // Register a pre-dispatch route observer (as chart-warmup does on OFF->ON) and flip OFF -> ON.
    fakeHistory.pushState.__hhrAddBeforeDispatch(() => order.push('warmup:before-locationchange'));
    offStore.set('hhr-eloisa-original', '0');
    offStore.set('hhr-ficha-theme-cache-v1', 'compact');
    for (const fn of [...(listeners.get('message') || [])]) {
      fn({ source: fakeWin, origin: fakeWin.location.origin, data: { type: 'HHR_ORIGINAL_MODE_CHANGED', off: false } });
    }

    expect(fakeRoot.HhrEloisaNetOptimizer.isEnabled()).toBe(true);
    // Outermost fetch must STILL be inject-fichamedico's sniffer, NOT replaced by optimizer!
    expect(typeof fakeWin.fetch.__hhrWrapDownstream).toBe('function');

    // Concurrent and subsequent /api/auth/session fetches coalesce and cache through optimizer (only 1 baseFetch call!).
    await Promise.all([fakeWin.fetch('/api/auth/session'), fakeWin.fetch('/api/auth/session')]);
    await new Promise(resolve => setTimeout(resolve, 0));
    await fakeWin.fetch('/api/auth/session');
    expect(baseFetch).toHaveBeenCalledTimes(1);
    expect(fakeRoot.HhrEloisaNetOptimizer.stats().coalesced).toBeGreaterThanOrEqual(1);
    expect(fakeRoot.HhrEloisaNetOptimizer.stats().sessionHits).toBeGreaterThanOrEqual(1);

    // pushState runs pre-dispatch hook BEFORE hhr:fichamedico-locationchange.
    order.length = 0;
    fakeHistory.pushState(null, '', '/dashboard/encounter-list/200');
    expect(order).toEqual(['warmup:before-locationchange', 'hhr:fichamedico-locationchange']);
  });

  it('HhrPrescriptionUiLifecycle ignores typing inside marked Plan dialogs while waking on unmarked portals', () => {
    const lifecycle = globalThis.HhrPrescriptionUiLifecycle.create({
      root: window,
      chromeApi: { runtime: { getManifest: () => ({ version: '0.48.996' }) } },
      version: '0.48.996',
      handoffEvent: 'hhr-test-handoff',
      controlOwnerAttr: 'data-hhr-owner',
    });
    const modal = document.createElement('div');
    modal.className = 'MuiModal-root MuiDialog-root';
    const paper = document.createElement('div');
    paper.className = 'MuiDialog-paper';
    const input = document.createElement('input');
    paper.append(input);
    modal.append(paper);
    document.body.append(modal);

    // Unmarked Plan dialog mounting child -> must NOT be ignored when onPlan=true.
    expect(lifecycle.isNativePortalInternal({ type: 'childList', target: paper, addedNodes: [input], removedNodes: [] }, { onPlan: true })).toBe(false);

    // Already-marked Plan dialog typing/characterData or normal child update -> ignored!
    paper.setAttribute('data-hhr-plan-dialog', 'form');
    expect(lifecycle.isNativePortalInternal({ type: 'characterData', target: input, addedNodes: [], removedNodes: [] }, { onPlan: true })).toBe(true);
    expect(lifecycle.isNativePortalInternal({ type: 'childList', target: paper, addedNodes: [document.createElement('span')], removedNodes: [] }, { onPlan: true })).toBe(true);

    // Mounting a listbox inside a marked Plan dialog -> wakes Plan to mark the listbox!
    const listbox = document.createElement('ul');
    listbox.setAttribute('role', 'listbox');
    expect(lifecycle.isNativePortalInternal({ type: 'childList', target: paper, addedNodes: [listbox], removedNodes: [] }, { onPlan: true })).toBe(false);
  });

  it('HhrSharedUtils.bytesToBase64 / base64ToBytes round-trips arbitrary binary buffers', () => {
    const input = new Uint8Array([0, 1, 37, 80, 68, 70, 45, 255, 128, 64]);
    const encoded = globalThis.HhrSharedUtils.bytesToBase64(input);
    const decoded = globalThis.HhrSharedUtils.base64ToBytes(encoded);
    expect([...decoded]).toEqual([...input]);
  });
});
