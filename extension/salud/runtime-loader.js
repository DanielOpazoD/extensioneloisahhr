/**
 * Verifies runtimes registered during the initial MV3 service-worker evaluation.
 * Heavy Excel/PDF vendors live in the shared offscreen document; the worker verifies either
 * its offscreen client or direct modules (unit tests).
 */
(function (root) {
  'use strict';

  var requireGroup = function (name, ready) {
    if (!ready()) {
      throw new Error(
        'No se pudo inicializar el módulo ' + name + '. Recarga la extensión y vuelve a intentarlo.'
      );
    }
  };

  var hasOffscreenClient = function () {
    return Boolean(root.HhrOffscreenDocumentClient && typeof root.HhrOffscreenDocumentClient.create === 'function');
  };

  var ensurePdf = function () {
    requireGroup(
      'PDF',
      function () {
        return hasOffscreenClient() || Boolean(
          root.HhrPrescriptionPdf &&
          root.HhrPdfPrint &&
          root.HhrExamRequestPrintUi &&
          root.HhrExamRequestPdf
        );
      }
    );
  };

  var ensureSpreadsheet = function () {
    requireGroup(
      'XLS',
      function () { return hasOffscreenClient() || Boolean(root.XLSX && root.RayenReportParser); }
    );
  };

  var withTimeout = function (promise, timeoutMs, message) {
    return new Promise(function (resolve, reject) {
      var timeout = setTimeout(function () {
        reject(Object.assign(new Error(message), { code: 'HHR_TIMEOUT' }));
      }, timeoutMs);
      Promise.resolve(promise).then(
        function (value) { clearTimeout(timeout); resolve(value); },
        function (error) { clearTimeout(timeout); reject(error); }
      );
    });
  };

  var fetchWithTimeout = async function (
    url,
    options,
    timeoutMs,
    timeoutMessage
  ) {
    var ms = timeoutMs == null ? 45000 : timeoutMs;
    var msg = timeoutMessage || 'Tiempo de espera agotado consultando Eloísa. Reintenta la operación.';
    var controller = new AbortController();
    var callerSignal = options && options.signal;
    var onCallerAbort = function () { controller.abort(callerSignal.reason); };
    var detachCaller = function () {
      if (callerSignal && typeof callerSignal.removeEventListener === 'function') {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    };
    if (callerSignal) {
      if (callerSignal.aborted) controller.abort(callerSignal.reason);
      else if (typeof callerSignal.addEventListener === 'function') {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }
    var timeout = setTimeout(function () { controller.abort(); }, ms);
    try {
      var res = await fetch(url, Object.assign({}, options || {}, { signal: controller.signal }));
      // Keep controller + callerSignal cleanup attached until body-read settles so caller aborts cancel locked streams too.
      try {
        if (res && typeof res === 'object') {
          Object.defineProperty(res, '__hhrAbortController', { value: controller, configurable: true });
          Object.defineProperty(res, '__hhrAbortCleanup', { value: detachCaller, configurable: true });
        } else {
          detachCaller();
        }
      } catch (_e) {
        detachCaller();
      }
      return res;
    } catch (error) {
      detachCaller();
      if (controller.signal.aborted && !(callerSignal && callerSignal.aborted)) {
        throw Object.assign(new Error(msg), { code: 'source_timeout' });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  };

  var readBodyTimed = function (response, mode, remainingMs, timeoutMessage) {
    var ms = remainingMs == null ? 45000 : remainingMs;
    var msg = timeoutMessage || 'Tiempo de espera agotado consultando Eloísa. Reintenta la operación.';
    var abortCtrl = response && response.__hhrAbortController;
    var cleanup = response && response.__hhrAbortCleanup;
    var finishCleanup = function () {
      if (typeof cleanup === 'function') {
        try { cleanup(); } catch (_e) {}
      }
    };
    var cancelUnlockedBody = function () {
      try {
        if (response && response.body && !response.body.locked && typeof response.body.cancel === 'function') {
          Promise.resolve(response.body.cancel()).catch(function () {});
        }
      } catch (_e) {}
    };
    var abortBody = function () {
      if (abortCtrl && typeof abortCtrl.abort === 'function') {
        try { abortCtrl.abort(); } catch (_e) {}
      } else {
        cancelUnlockedBody();
      }
      finishCleanup();
    };
    if (ms <= 0) {
      abortBody();
      return Promise.reject(Object.assign(new Error(msg), { code: 'source_timeout' }));
    }
    var ctrlSignal = abortCtrl && abortCtrl.signal;
    if (ctrlSignal && ctrlSignal.aborted) {
      finishCleanup();
      return Promise.reject(ctrlSignal.reason || Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    }
    var reading = mode === 'arrayBuffer' ? response.arrayBuffer() : mode === 'text' ? response.text() : response.json();
    return new Promise(function (resolve, reject) {
      var settled = false;
      var done = function (fn, arg) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ctrlSignal && typeof ctrlSignal.removeEventListener === 'function') {
          ctrlSignal.removeEventListener('abort', onCtrlAbort);
        }
        finishCleanup();
        fn(arg);
      };
      var onCtrlAbort = function () {
        cancelUnlockedBody();
        done(reject, (ctrlSignal && ctrlSignal.reason) || Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      };
      if (ctrlSignal && typeof ctrlSignal.addEventListener === 'function') {
        ctrlSignal.addEventListener('abort', onCtrlAbort, { once: true });
      }
      var timer = setTimeout(function () {
        if (ctrlSignal && typeof ctrlSignal.removeEventListener === 'function') {
          ctrlSignal.removeEventListener('abort', onCtrlAbort);
        }
        abortBody();
        done(reject, Object.assign(new Error(msg), { code: 'source_timeout' }));
      }, ms);
      Promise.resolve(reading).then(
        function (val) { done(resolve, val); },
        function (err) { done(reject, err); }
      );
    });
  };

  // Base64-encode an ArrayBuffer in chunks (btoa chokes on huge apply() arg lists).
  var bufferToBase64 = function (buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };

  var base64ToArrayBuffer = function (value) {
    var text = String(value || '').replace(/\s/g, '');
    if (!text || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
      throw new Error('El PDF de alta recibido no es válido.');
    }
    var binary = atob(text);
    var bytes = new Uint8Array(binary.length);
    for (var index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes.buffer;
  };

  var createDeferredBundleLoader = function (options) {
    var getChrome = options.getChrome;
    var getContract = options.getContract;
    var onDegradation = options.onDegradation;
    var pendingBundleLoads = new Map();
    return async function (message, sender) {
      var chromeApi = getChrome();
      var contract = getContract();
      var tabId = sender && sender.tab && sender.tab.id;
      var senderUrl = (sender && sender.url) || (sender && sender.tab && sender.tab.url);
      if (
        !contract ||
        (sender && sender.id) !== (chromeApi && chromeApi.runtime && chromeApi.runtime.id) ||
        !Number.isInteger(tabId) ||
        !contract.isAllowedSenderUrl(senderUrl)
      ) {
        return { ok: false, error: 'Origen no autorizado para cargar paquetes diferidos.' };
      }
      var bundleName = typeof (message && message.bundle) === 'string' && message.bundle.trim()
        ? message.bundle.trim()
        : 'center';
      var bundle = contract.getBundle(bundleName);
      if (!bundle) return { ok: false, error: 'Paquete diferido no reconocido.' };
      var frameId = Number.isInteger(sender && sender.frameId) ? sender.frameId : 0;
      var documentId = sender && sender.documentId;
      var target = documentId ? { tabId: tabId, documentIds: [documentId] } :
        Number.isInteger(sender && sender.frameId) ? { tabId: tabId, frameIds: [sender.frameId] } : { tabId: tabId };
      var key = JSON.stringify([tabId, frameId, documentId, bundleName]);
      if (pendingBundleLoads.has(key)) return pendingBundleLoads.get(key);
      var task = (async function () {
        try {
          var ops = [];
          if (bundle.css.length) ops.push(chromeApi.scripting.insertCSS({ target: target, files: bundle.css.slice() }));
          var skipPrereqs = Boolean(message && message.skipPrereqs === true);
          var prereqs = !skipPrereqs && Array.isArray(bundle.prereqs) ? bundle.prereqs : [];
          var files = prereqs.length ? prereqs.concat(bundle.files) : bundle.files.slice();
          ops.push(chromeApi.scripting.executeScript({ target: target, world: 'ISOLATED', files: files }));
          await Promise.all(ops);
          return { ok: true, bundle: bundleName, count: bundle.files.length };
        } catch (error) {
          var msg = String((error && error.message) || error || '');
          if (/no tab with id|tab was closed|frame was removed|no document with id|showing error page|cannot access contents/i.test(msg)) {
            return { ok: false, reason: 'tab_uninjectable' };
          }
          if (typeof onDegradation === 'function') onDegradation('lazy_bundle_failed');
          return { ok: false, error: 'No se pudo cargar el paquete solicitado.' };
        }
      })().finally(function () {
        if (pendingBundleLoads.get(key) === task) pendingBundleLoads.delete(key);
      });
      pendingBundleLoads.set(key, task);
      return task;
    };
  };

  root.HhrExtensionRuntime = {
    ensurePdf: ensurePdf,
    ensureSpreadsheet: ensureSpreadsheet,
    withTimeout: withTimeout,
    fetchWithTimeout: fetchWithTimeout,
    readBodyTimed: readBodyTimed,
    bufferToBase64: bufferToBase64,
    base64ToArrayBuffer: base64ToArrayBuffer,
    createDeferredBundleLoader: createDeferredBundleLoader,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = root.HhrExtensionRuntime;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
