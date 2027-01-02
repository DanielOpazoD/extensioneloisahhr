/** Shared hidden document composition root: lazy Syslab iframe + on-demand Excel/PDF workers. */
(() => {
  'use strict';

  const SYSLAB_URL = 'http://10.4.69.90/syslab/';
  const FRAME_LOAD_TIMEOUT_MS = 4_000;
  let transport = null;
  let frameReady = Promise.resolve();
  const ensureSyslabTransport = () => {
    if (transport) return { transport, frameReady };
    let frame = document.getElementById('hhr-syslab-frame');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = 'hhr-syslab-frame';
      frame.title = 'Sesión interna Syslab';
      frame.setAttribute('sandbox', 'allow-forms allow-same-origin allow-scripts');
      // Wait for the initial Syslab document load before first postMessage so about:blank never drops it (DEC-227).
      frameReady = new Promise(resolve => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          frame.removeEventListener('load', done);
          frame.removeEventListener('error', done);
          resolve();
        };
        const timer = setTimeout(done, FRAME_LOAD_TIMEOUT_MS);
        frame.addEventListener('load', done, { once: true });
        frame.addEventListener('error', done, { once: true });
      });
      frame.src = SYSLAB_URL;
      document.body.appendChild(frame);
    }
    transport = self.HhrSyslabOffscreenTransport.create({ frame, window });
    return { transport, frameReady };
  };
  const docHandlers = self.HhrOffscreenDocumentWorker
    ? self.HhrOffscreenDocumentWorker.createHandlers()
    : {};
  const router = self.HhrOffscreenRouter.create({
    chrome,
    handlers: {
      syslab: async (message, context) => {
        const entry = ensureSyslabTransport();
        await entry.frameReady;
        return entry.transport.request(message, context);
      },
      ...docHandlers,
    },
  });
  window.addEventListener('pagehide', () => {
    router.dispose();
    if (transport) transport.dispose();
  }, { once: true });
})();
