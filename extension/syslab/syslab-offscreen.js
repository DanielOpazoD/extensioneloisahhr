/** Shared hidden document composition root: lazy Syslab iframe + on-demand Excel/PDF workers. */
(() => {
  'use strict';

  const SYSLAB_URL = 'http://10.4.69.90/syslab/';
  let transport = null;
  const ensureSyslabTransport = () => {
    if (transport) return transport;
    let frame = document.getElementById('hhr-syslab-frame');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = 'hhr-syslab-frame';
      frame.title = 'Sesión interna Syslab';
      frame.setAttribute('sandbox', 'allow-forms allow-same-origin allow-scripts');
      frame.src = SYSLAB_URL;
      document.body.appendChild(frame);
    }
    transport = self.HhrSyslabOffscreenTransport.create({ frame, window });
    return transport;
  };
  const docHandlers = self.HhrOffscreenDocumentWorker
    ? self.HhrOffscreenDocumentWorker.createHandlers()
    : {};
  const router = self.HhrOffscreenRouter.create({
    chrome,
    handlers: {
      syslab: (message, context) => ensureSyslabTransport().request(message, context),
      ...docHandlers,
    },
  });
  window.addEventListener('pagehide', () => {
    router.dispose();
    if (transport) transport.dispose();
  }, { once: true });
})();
