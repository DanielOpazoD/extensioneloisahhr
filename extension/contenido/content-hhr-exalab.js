/** HHR page ↔ worker relay for Exalab connect and silent reconnection; replies carry booleans only. */
(() => {
  'use strict';
  if (!globalThis.HhrAppOrigins?.has(window.location.origin)) return;
  const AUTO_TYPES = new Set(['HHR_EXALAB_SESSION_STATUS', 'HHR_EXALAB_AUTO_CONNECT', 'HHR_EXALAB_FORGET']);
  window.removeEventListener('message', globalThis.__hhrExalabConnectListener);
  window.addEventListener('message', (globalThis.__hhrExalabConnectListener = async event => {
    if (event.source !== window || event.origin !== window.location.origin ||
        !chrome.runtime?.id || typeof event.data?.reqId !== 'string') return;
    if (event.data.type === 'HHR_EXALAB_CONNECT_REQUEST') {
      if (!/^[A-Za-z0-9_-]{43}$/.test(event.data.pair || '')) return;
      let opened = false;
      try {
        const response = await chrome.runtime.sendMessage({ type: 'HHR_EXALAB_OPEN_CONNECT', pair: event.data.pair });
        opened = response?.opened === true;
      } catch { /* An older/invalidated extension returns only a bounded connection error. */ }
      window.postMessage({ type: 'HHR_EXALAB_CONNECT_RESULT', reqId: event.data.reqId, opened }, window.location.origin);
      return;
    }
    if (!AUTO_TYPES.has(event.data.type)) return;
    let result = null;
    try {
      const send = globalThis.HhrRayenMessageContract?.sendWithWakeRetry ||
        (payload => chrome.runtime.sendMessage(payload));
      result = await send({ type: event.data.type, pair: event.data.pair });
    } catch { /* An older/invalidated extension answers null; HHR keeps the manual flow. */ }
    window.postMessage({ type: event.data.type + '_RESULT', reqId: event.data.reqId, result }, window.location.origin);
  }));
  if (globalThis.__hhrExalabAvailableListener) chrome.runtime.onMessage.removeListener(globalThis.__hhrExalabAvailableListener);
  chrome.runtime.onMessage.addListener((globalThis.__hhrExalabAvailableListener = message => {
    if (message?.type === 'HHR_EXALAB_SESSION_AVAILABLE') {
      window.postMessage({ type: 'HHR_EXALAB_SESSION_AVAILABLE' }, window.location.origin);
    }
  }));
})();
