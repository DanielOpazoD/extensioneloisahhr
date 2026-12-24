// Loads the Ficha Médico MAIN + isolated relay or HHR sync-bundle relay in a Node VM for behavioural tests.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const readExt = file => readFileSync(path.resolve('extension', file), 'utf8');
const RUNTIME_GENERATION = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const FICHA_ORIGIN = 'https://fichamedico.rayensalud.cl';

export function createFichaMainHarness(fetchHandler, pathname = '/dashboard/encounter-list/142070') {
  const listeners = new Map();
  const onRuntimeMessages = [];
  const addListener = (type, listener) => {
    const current = listeners.get(type) || [];
    current.push(listener);
    listeners.set(type, current);
  };
  const removeListener = (type, listener) => {
    listeners.set(type, (listeners.get(type) || []).filter(item => item !== listener));
  };
  const windowObject = {
    location: { href: `${FICHA_ORIGIN}${pathname}`, origin: FICHA_ORIGIN, pathname },
    fetch: (input, init) => fetchHandler(String(input), init),
    addEventListener: addListener,
    removeEventListener: removeListener,
    dispatchEvent: () => true,
    postMessage: data => {
      queueMicrotask(() => {
        for (const listener of [...(listeners.get('message') || [])]) {
          void listener({ source: windowObject, origin: FICHA_ORIGIN, data });
        }
      });
    },
  };
  Object.defineProperty(windowObject, '__hhrExtensionRuntimeGenerationV1__', {
    value: RUNTIME_GENERATION,
    configurable: false,
    writable: false,
  });
  function XMLHttpRequestMock() {}
  XMLHttpRequestMock.prototype.open = () => undefined;
  XMLHttpRequestMock.prototype.setRequestHeader = () => undefined;

  const mainContext = vm.createContext({
    AbortController, Date, console, URL, Headers, setTimeout, clearTimeout, performance,
    window: windowObject,
    sessionStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    document: { hidden: false, addEventListener: addListener },
    history: { pushState: () => undefined, replaceState: () => undefined },
    XMLHttpRequest: XMLHttpRequestMock,
    CustomEvent: class { constructor(type) { this.type = type; } },
  });
  for (const file of [
    'contratos/shared-text-dom.js',
    'contratos/eloisa-map.js',
    'fichamedico/fichamedico-session-dom-helpers.js',
    'fichamedico/fichamedico-isolation-normalization.js',
    'fichamedico/fichamedico-treating-physician-sources.js',
    'fichamedico/fichamedico-treating-physician-normalization.js',
    'fichamedico/fichamedico-diagnosis-coding.js',
    'fichamedico/fichamedico-normalization.js',
    'contratos/clinical-read-error-contract.js',
    'fichamedico/fichamedico-read-resilience.js',
    'fichamedico/fichamedico-capture-cache.js',
    'fichamedico/fichamedico-census-runtime.js',
    'fichamedico/fichamedico-main-census-bridge.js',
    'salud/bridge-generation-main.js',
    'salud/connection-relay-recovery.js',
    'fichamedico/inject-fichamedico.js',
  ]) {
    vm.runInContext(readExt(file), mainContext, { filename: file });
  }
  const manifest = JSON.parse(readExt('manifest.json'));
  const isolatedContext = vm.createContext({
    window: windowObject,
    document: { documentElement: { setAttribute: () => undefined } },
    chrome: {
      runtime: {
        id: 'eloisa-resilience-test',
        getManifest: () => ({ version: manifest.version }),
        onMessage: { addListener: fn => onRuntimeMessages.push(fn) },
        sendMessage: (_msg, cb) => cb({ version: manifest.version, runtimeGeneration: RUNTIME_GENERATION }),
        lastError: undefined,
      },
      storage: { local: { get: async () => ({}), set: async () => undefined } },
    },
    setTimeout, clearTimeout, Date, Math, String, Number, Boolean, Object, Array, Promise,
  });
  vm.runInContext('var globalThis = window; ' + readExt('contratos/message-contract.js'), isolatedContext);
  vm.runInContext(readExt('salud/bridge-generation.js'), isolatedContext);
  vm.runInContext(readExt('contenido/content-fichamedico.js'), isolatedContext);

  const sendRuntime = msg =>
    new Promise(resolve => {
      for (const listener of onRuntimeMessages) {
        listener(msg, {}, response => resolve(response));
      }
    });
  const triggerPageFetch = (url, auth) =>
    windowObject.fetch(url, { headers: { Authorization: auth } });
  return { sendRuntime, triggerPageFetch };
}

export function createSyncBundleRelayHarness(sendMessage) {
  const posted = [];
  const listeners = [];
  const win = {
    location: { origin: 'https://hhr-hospitalizados.app' },
    addEventListener: (_t, fn) => listeners.push(fn),
    removeEventListener: () => undefined,
    postMessage: msg => posted.push(msg),
  };
  const ctx = vm.createContext({
    window: win,
    globalThis: win,
    setTimeout,
    clearTimeout,
    chrome: { runtime: { id: 'ext-id', sendMessage } },
  });
  vm.runInContext(readExt('contratos/message-contract.js'), ctx);
  vm.runInContext(readExt('contratos/hhr-origin-policy.js'), ctx);
  vm.runInContext(readExt('contenido/content-hhr-sync-bundle.js'), ctx);
  const dispatch = data => listeners[0]({ source: win, origin: win.location.origin, data });
  return { posted, dispatch };
}

export function createHhrRelayHarness(sendMessage) {
  const posted = [];
  const listeners = new Map();
  const win = {
    location: { origin: 'https://hhr-hospitalizados.app' },
    addEventListener: (type, fn) => {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: () => undefined,
    postMessage: msg => posted.push(msg),
  };
  const ctx = vm.createContext({
    window: win,
    globalThis: win,
    document: { visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined },
    setTimeout,
    clearTimeout,
    console,
    Promise,
    Map,
    Object,
    Array,
    String,
    Date,
    chrome: {
      runtime: {
        id: 'ext-id',
        getManifest: () => ({ version: '0.48.925' }),
        onMessage: { addListener: () => undefined, removeListener: () => undefined },
        sendMessage,
      },
    },
  });
  vm.runInContext(readExt('contratos/message-contract.js'), ctx);
  vm.runInContext(readExt('contratos/hhr-origin-policy.js'), ctx);
  vm.runInContext(readExt('salud/bridge-generation.js'), ctx);
  vm.runInContext(readExt('salud/health-push-ordering-runtime.js'), ctx);
  vm.runInContext(readExt('salud/health-request-runtime.js'), ctx);
  vm.runInContext(readExt('contenido/content-hhr.js'), ctx);
  const dispatch = data => {
    for (const fn of listeners.get('message') || []) {
      fn({ source: win, origin: win.location.origin, data });
    }
  };
  return { posted, dispatch };
}
