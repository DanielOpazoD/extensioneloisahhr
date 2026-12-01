import vm from 'node:vm';
import { TextDecoder, TextEncoder } from 'node:util';
import { readExtensionAsset } from './extensionAssets.js';

const bridgeSource = readExtensionAsset('syslab/syslab-bridge.js');

export const loadSyslabBridge = (pages = [], page = globalThis.document) => {
  let listener;
  const context = {
    HhrLabViewer: globalThis.HhrLabViewer,
    document: page,
    DOMParser: globalThis.DOMParser,
    location: { href: 'http://10.4.69.90/syslab/' },
    URL,
    TextDecoder,
    Uint8Array,
    AbortController,
    setTimeout,
    clearTimeout,
    addEventListener: () => {},
    chrome: {
      runtime: {
        getURL: () => 'chrome-extension://test/',
        onMessage: {
          addListener: callback => {
            listener = callback;
          },
        },
      },
    },
    fetch: async url => ({
      ok: true,
      url: 'http://10.4.69.90/syslab/detalleexamenes.php?id=123',
      headers: { get: key => (key === 'content-type' ? 'text/html' : null) },
      arrayBuffer: async () =>
        new TextEncoder().encode(pages[Number(new URL(url).searchParams.get('id')) - 123]).buffer,
    }),
  };
  context.window = context;
  context.self = context;
  context.parent = context;
  vm.runInNewContext(bridgeSource, context, { filename: 'syslab/syslab-bridge.js' });
  return message => new Promise(resolve => listener(message, {}, value => resolve(value)));
};
