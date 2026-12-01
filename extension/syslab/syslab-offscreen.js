/** Shared hidden document composition root: Syslab iframe + on-demand Excel/PDF workers. */
(() => {
  'use strict';

  const transport = self.HhrSyslabOffscreenTransport.create({
    frame: document.getElementById('hhr-syslab-frame'),
    window,
  });
  const docHandlers = self.HhrOffscreenDocumentWorker
    ? self.HhrOffscreenDocumentWorker.createHandlers()
    : {};
  const router = self.HhrOffscreenRouter.create({
    chrome,
    handlers: {
      syslab: (message, context) => transport.request(message, context),
      ...docHandlers,
    },
  });
  window.addEventListener('pagehide', () => {
    router.dispose();
    transport.dispose();
  }, { once: true });
})();
