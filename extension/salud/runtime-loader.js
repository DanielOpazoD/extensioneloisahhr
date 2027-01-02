/**
 * Shared MV3 service-worker helpers: bounded HTTP/body timeouts, Base64/JWT utilities,
 * session storage sweeps, and deferred bundle loading.
 */
(function (root) {
  'use strict';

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

  // Base64-encode an ArrayBuffer with native Uint8Array.prototype.toBase64 fast path.
  var bufferToBase64 = function (buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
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
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(text).buffer;
    var binary = atob(text);
    var bytes = new Uint8Array(binary.length);
    for (var index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes.buffer;
  };

  var decodeJwtPayload = function (token) {
    try {
      var clean = String(token || '').trim().replace(/^Bearer\s+/i, '');
      var parts = clean.split('.');
      if (parts.length !== 3 || !parts[1]) return null;
      var base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      var padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      var raw = atob(padded);
      var bytes = Uint8Array.from(raw, function (ch) { return ch.charCodeAt(0); });
      var parsed = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_error) {
      return null;
    }
  };

  var sweepSessionPrefix = async function (storage, prefix, maxAgeMs, options) {
    if (!storage || typeof storage.get !== 'function' || typeof storage.remove !== 'function') return 0;
    var opts = options || {};
    var nowMs = typeof opts.now === 'function' ? opts.now() : Date.now();
    var limit = Number(opts.limit) || 0;
    var removeAll = opts.removeAll === true;
    var isExpired = typeof opts.isExpired === 'function'
      ? opts.isExpired
      : function (val) {
          var ts = Number(val && val.createdAt);
          return !val || !Number.isFinite(ts) || nowMs - ts > maxAgeMs;
        };
    try {
      var stored;
      if (typeof storage.getKeys === 'function') {
        var matchedKeys = (await storage.getKeys()).filter(function (key) { return key.startsWith(prefix); });
        if (!matchedKeys.length) return 0;
        if (removeAll) {
          await storage.remove(matchedKeys);
          return matchedKeys.length;
        }
        stored = await storage.get(matchedKeys);
      } else {
        stored = await storage.get(null);
      }
      var entries = Object.entries(stored || {}).filter(function (entry) { return entry[0].startsWith(prefix); });
      if (!entries.length) return 0;
      var expiredKeys = entries
        .filter(function (entry) { return removeAll || isExpired(entry[1], nowMs); })
        .map(function (entry) { return entry[0]; });
      var removable = expiredKeys;
      if (limit > 0 && !removeAll) {
        var expiredSet = new Set(expiredKeys);
        var overflow = entries
          .filter(function (entry) { return !expiredSet.has(entry[0]); })
          .sort(function (a, b) {
            return Number((b[1] && (b[1].lastUsedAt || b[1].createdAt)) || 0) -
              Number((a[1] && (a[1].lastUsedAt || a[1].createdAt)) || 0);
          })
          .slice(limit)
          .map(function (entry) { return entry[0]; });
        removable = expiredKeys.concat(overflow);
      }
      if (removable.length) await storage.remove(removable);
      return removable.length;
    } catch (_error) {
      return 0;
    }
  };

  var createDeferredBundleLoader = function (options) {
    var getChrome = options.getChrome;
    var getContract = options.getContract;
    var onDegradation = options.onDegradation;
    var isBundleAllowed = options.isBundleAllowed;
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
      if (typeof isBundleAllowed === 'function') {
        var rawDecision = isBundleAllowed(bundleName, sender);
        var decision = rawDecision && typeof rawDecision.then === 'function' ? await rawDecision : rawDecision;
        var allowed = typeof decision === 'object' && decision !== null ? decision.allowed !== false : Boolean(decision);
        if (!allowed) {
          var reason = (typeof decision === 'object' && decision && decision.reason) || 'original_mode_off';
          return {
            ok: false,
            reason: reason,
            error: reason === 'module_disabled'
              ? 'Módulo desactivado por configuración de administración.'
              : 'Extensión en modo solo sincronización (OFF).',
          };
        }
      }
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

  var lazy = function (factory) {
    var value;
    var get = function () { return (value !== undefined ? value : (value = factory())); };
    get.peek = function () { return value; };
    return get;
  };

  var lazyApi = function (get) {
    return new Proxy({}, {
      get: function (_t, prop) {
        return function () { return get()[prop].apply(get(), arguments); };
      },
    });
  };

  var createChartEpisodeAuthorizer = function (options) {
    var authorizeEpisode = options.authorizeEpisode;
    var map = options.map;
    var chromeTabs = options.chromeTabs;
    var matchesRoute = function (url, clean) {
      var openEnc = map.episodeOf(url);
      if (openEnc === clean) return true;
      return Boolean(url && !openEnc && !map.isFichaMedico(url));
    };
    return async function (sender, encId) {
      if (!(await authorizeEpisode(sender, encId))) return false;
      var clean = String(encId || '');
      var openUrl = (sender && sender.tab && sender.tab.url) || (sender && sender.url) || '';
      if (matchesRoute(openUrl, clean)) return true;
      if (Number.isInteger(sender && sender.tab && sender.tab.id) && chromeTabs && typeof chromeTabs.get === 'function') {
        try {
          var liveTab = await chromeTabs.get(sender.tab.id);
          if (matchesRoute((liveTab && liveTab.url) || '', clean)) return true;
        } catch (_e) { /* fail closed */ }
      }
      return false;
    };
  };

  var ALLOWED_NON_HHR_ORIGINS = new Set([
    'https://fichamedico.rayensalud.cl', 'https://hospitalizado.rayensalud.cl',
    'https://gestionquirurgica.eloisa.cl', 'https://urgencia.saludenred.cl', 'http://10.4.69.90',
  ]);
  var createNonHhrOriginMatcher = function (getRuntimeId) {
    return function (url) {
      var raw = String(url || '');
      var runtimeId = typeof getRuntimeId === 'function' ? getRuntimeId() : '';
      if (runtimeId && (raw === 'chrome-extension://' + runtimeId || raw.startsWith('chrome-extension://' + runtimeId + '/'))) return true;
      try { return ALLOWED_NON_HHR_ORIGINS.has(new URL(raw).origin); } catch (_e) { return false; }
    };
  };

  root.HhrExtensionRuntime = {
    withTimeout: withTimeout,
    fetchWithTimeout: fetchWithTimeout,
    readBodyTimed: readBodyTimed,
    bufferToBase64: bufferToBase64,
    base64ToArrayBuffer: base64ToArrayBuffer,
    decodeJwtPayload: decodeJwtPayload,
    sweepSessionPrefix: sweepSessionPrefix,
    createDeferredBundleLoader: createDeferredBundleLoader,
    lazy: lazy,
    lazyApi: lazyApi,
    createChartEpisodeAuthorizer: createChartEpisodeAuthorizer,
    createNonHhrOriginMatcher: createNonHhrOriginMatcher,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = root.HhrExtensionRuntime;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
