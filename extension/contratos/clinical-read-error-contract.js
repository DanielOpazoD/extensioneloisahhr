/** Stable source codes and canonical transient network/HTTP retry policy across worlds. */
(function (root) {
  'use strict';

  const TRANSIENT_HTTP_STATUS_LIST = Object.freeze([429, 502, 503, 504]);
  const TRANSIENT_HTTP_STATUS = new Set(TRANSIENT_HTTP_STATUS_LIST);
  // Chrome «Failed to fetch», Firefox «NetworkError...», Safari «Load failed».
  const NETWORK_FAILURE_RE = /failed to fetch|networkerror|load failed/i;
  const TRANSIENT_HTTP_RE = /\bhttp\s*(?:429|502|503|504)\b/i;
  const NON_TRANSIENT_DETAIL_RE =
    /401|403|permission|unauthor|forbidden|sesion|identidad|invalido|cancel|abort|tiempo de espera|timeout/;
  const TRANSIENT_DETAIL_RE =
    /failed to fetch|networkerror|load failed|fallo de red|http\s*(?:429|502|503|504)\b|(?:^|\s)(?:429|502|503|504)\s+en\b/;

  const errorMessage = error => String((error && error.message) || error || 'error desconocido');
  const normalizeText = value =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const create = (kind, message, details = {}) => {
    const error = new Error(message);
    error.kind = kind;
    return Object.assign(error, details);
  };

  const classify = error => {
    if (error.kind === 'session' || error.status === 401) return 'session_required';
    if (error.status === 403) return 'permission_denied';
    if (error.kind === 'invalid-json' || error.kind === 'invalid-buffer') return 'invalid_response';
    if (error.cause?.name === 'AbortError' || error.cause?.name === 'TimeoutError' ||
        error.cause?.code === 'source_timeout') return 'source_timeout';
    return error.kind === 'network' || error.kind === 'http' ? 'source_unavailable' : 'unexpected';
  };

  const isAbortLike = error => Boolean(
    error && (
      error.name === 'AbortError' ||
      error.code === 'HHR_CAPTURE_ABORTED' ||
      error.code === 'source_timeout'
    )
  );

  const isTransientHttpStatus = status => TRANSIENT_HTTP_STATUS.has(Number(status));

  const isTransientNetworkError = error =>
    !isAbortLike(error) && NETWORK_FAILURE_RE.test(errorMessage(error));

  const isTransientHttpError = error => {
    if (isAbortLike(error)) return false;
    if (isTransientHttpStatus(error && error.status)) return true;
    return TRANSIENT_HTTP_RE.test(errorMessage(error));
  };

  const isTransientReadError = error =>
    isTransientNetworkError(error) || isTransientHttpError(error);

  const isTransientErrorMessage = message => {
    const detail = normalizeText(String(message || '').split('Detalle:').pop());
    if (!detail || NON_TRANSIENT_DETAIL_RE.test(detail)) return false;
    return TRANSIENT_DETAIL_RE.test(detail);
  };

  const formatHttpErrorMessage = (status, url) => {
    const code = Number(status) || 0;
    const cleanUrl = String(url || '').replace(/\?.*/, '');
    const prefix = isTransientHttpStatus(code) ? `HTTP ${code}` : String(code);
    return `${prefix} en ${cleanUrl}`;
  };

  const parseRetryAfterMs = response => {
    const raw = response && response.headers && typeof response.headers.get === 'function'
      ? response.headers.get('retry-after') : '';
    if (!raw) return 0;
    const seconds = Number(String(raw).trim());
    if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
    const at = Date.parse(raw);
    return Number.isFinite(at) ? Math.max(0, at - Date.now()) : 0;
  };

  const retryDelayFor = (baseMs, response = null, maxMs = 4000) => {
    const base = Number(baseMs);
    if (!Number.isFinite(base) || base <= 0) return 0;
    const cap = Math.max(base, Number(maxMs) || 4000);
    if (Number(response && response.status) === 429) {
      const headerMs = parseRetryAfterMs(response);
      if (headerMs > 0) return Math.min(cap, Math.max(base, headerMs));
      return Math.min(cap, base + Math.floor(Math.random() * Math.max(1, Math.floor(base * 0.5))));
    }
    return Math.min(cap, base + Math.floor(Math.random() * Math.max(1, Math.floor(base * 0.35))));
  };

  const waitAbortable = (ms, signal = null) => {
    if (!Number.isFinite(ms) || ms <= 0 || typeof setTimeout !== 'function') return Promise.resolve();
    if (signal && signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      const finish = () => {
        if (signal && typeof signal.removeEventListener === 'function') {
          signal.removeEventListener('abort', onAbort);
        }
        resolve();
      };
      const onAbort = () => {
        clearTimeout(timer);
        finish();
      };
      const timer = setTimeout(finish, ms);
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  };

  const retryTransient = async (
    read,
    { signal = null, delayMs = 350, maxRetries = 1, shouldRetry = isTransientReadError } = {}
  ) => {
    let attempt = 0;
    while (true) {
      try {
        return await read();
      } catch (error) {
        if (attempt >= maxRetries || (signal && signal.aborted) || !shouldRetry(error)) {
          throw error;
        }
        attempt += 1;
        await waitAbortable(delayMs, signal);
        if (signal && signal.aborted) throw error;
      }
    }
  };

  root.HhrClinicalReadErrors = Object.freeze({
    TRANSIENT_HTTP_STATUSES: TRANSIENT_HTTP_STATUS_LIST,
    create,
    classify,
    errorMessage,
    isAbortLike,
    isTransientHttpStatus,
    isTransientNetworkError,
    isTransientHttpError,
    isTransientReadError,
    isTransientErrorMessage,
    formatHttpErrorMessage,
    retryDelayFor,
    waitAbortable,
    retryTransient,
  });
})(typeof self !== 'undefined' ? self : globalThis);
