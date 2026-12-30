// One recovery per shared, authenticated chart or worklist GET (Resumen, header, Plan de tratamiento, Historial, listas).
// Never replay sync/commands, writes, or speculative warm-up work.
(() => {
  'use strict';
  const es = 'encounter/entrySummary/';
  const forms = new RegExp(`^${es}encounterFormEntry/(\\d+)/\\d+/(?:VITAL_SIGNS|DOC_GENERAL|DOC_SEGMENTARY|0)/\\d+$`);
  const sections = new RegExp(
    `^${es}(?:alertEntry|observationEntry|diagnosisTestEntry|medicationRequestEntry|procedureOrderEntry|invasiveDeviceEntry)` +
    '/(\\d+)(?:/(?:true|false))?/\\d+/\\d+$'
  );
  const otherSections = new RegExp(
    `^${es}(?:medicationDilutionRequestEntry|procedureEntry|referralRequestEntry|ramEntry|allergyEntry|adverseEventEntry)` +
    '/(\\d+)(?:/(?:true|false))?/\\d+/\\d+$'
  );
  const freeOrders = new RegExp(`^${es}(?:freeIndicationEntry|noPharmaEntry)/(\\d+)(?:/(?:true|false))?(?:/\\d+)?/\\d+$`);
  const exams = new RegExp(`^${es}(?:diagnosisEntry|physicalExamEntry)/(\\d+)/\\d+/\\d+/\\d+$`);
  const orders = new RegExp(`^${es}(?:nutritionOrderEntry|restEntry|operationTheaterRequestEntry)/(\\d+)/\\d+$`);
  const vitals = new RegExp(`^${es}vitalSignEntry/(\\d+)/\\d+/VITAL_SIGN_ENTRY/\\d+$`);
  const alternative = new RegExp(`^${es}alternativeMedicationRequestEntry/(\\d+)/(?:true|false)/\\d+/\\d+$`);
  const handoff = new RegExp(`^${es}shiftChangeObservationEntry/(\\d+)/(?:\\d+/)?\\d+$`);
  // Balance reads have a date window. Never extend retry to unrelated query parameters.
  const dateTime = String.raw`\d{4}-\d{2}-\d{2}T\d{2}(?::|%3A)\d{2}(?::|%3A)\d{2}`;
  const balance = new RegExp(
    String.raw`^${es}inputOutputHydricBalanceEntry/(\d+)/\d+/\d+\?dateTimeFrom=${dateTime}&dateTimeTo=${dateTime}&type=&itemId=$`
  );
  const header = /^encounter\/patientHeaderData\/([1-9]\d{0,15})\/false$/;
  const meta = /^encounter\/(?:dischargeStatus|lastEncounterEvent|hospitalAdmissionOrder\/getEstimatedDischarge)\/([1-9]\d{0,15})$/;
  const isolation = /^encounter\/([1-9]\d{0,15})\/isolationEncounter\/\d+\/getAll$/;
  const problem = /^facility\/\d+\/patient\/getPatientMedicalProblem\?encId=([1-9]\d{0,15})$/;
  const cpParam = '(?:isSuspended=(?:true|false)|showAll=(?:true|false)|page=\\d+|limit=\\d+|pageSize=\\d+|size=\\d+|status=[a-zA-Z0-9_-]+)';
  const carePlan = new RegExp(`^carePlan(?:AssignedCare|Medication|Procedure|FreeIndication)/([1-9]\\d{0,15})(?:/\\d+)*(?:\\?${cpParam}(?:&${cpParam})*)?$`);
  const historyReport = /^encounter\/([1-9]\d{0,15})\/getPatientEncounterHistoryReportServer\/(?:true|false)\/\d+\/\d+\/-?\d+$/;
  const historyAux = /^encounter\/(?:RolesHistoryEntry|categoryEntryListHistory)\/([1-9]\d{0,15})(?:\/\d+)*$/;
  const reads = [
    forms, sections, otherSections, freeOrders, exams, orders, vitals, alternative, handoff, balance,
    header, meta, isolation, problem, carePlan, historyReport, historyAux,
  ];
  const worklistMed = /^encounter\/list\/filter(?:\?.*)?$/i;
  const worklistNurse = /^encounter\/(?:novelty|uneventful|income|recovered)NurseList\/\d+(?:\?.*)?$/i;
  const prefix = 'https://fichamedicoback.rayensalud.cl/api/';
  const episodeOf = location => globalThis.HhrEloisaMap?.episodeOf(location);
  const worklistRouteOf = location => {
    const clean = String(location?.pathname || '').replace(/\/+$/, '');
    return clean === '/dashboard/encounter-list' ? 'worklist:medical'
      : clean === '/dashboard/encounter-list-nurse' ? 'worklist:nursing' : '';
  };
  function scopeOf(path, location, pendingEnc = '') {
    for (const pattern of reads) {
      const episode = pattern.exec(path)?.[1];
      if (episode) {
        if (episodeOf(location) === episode || (pendingEnc && pendingEnc === episode)) return 'chart:' + episode;
        return '';
      }
    }
    if (worklistMed.test(path)) return worklistRouteOf(location) === 'worklist:medical' ? 'worklist:medical' : '';
    if (worklistNurse.test(path)) return worklistRouteOf(location) === 'worklist:nursing' ? 'worklist:nursing' : '';
    return '';
  }
  const errors = globalThis.HhrClinicalReadErrors;

  // No payload, listener or retained request in MAIN. Diagnostics cannot veto a read.
  function signalCount(name) {
    try { globalThis.document?.dispatchEvent(new Event('hhr:summary-' + name)); } catch { /* optional */ }
  }

  function untilOnline(signal, remaining) {
    return new Promise(resolve => {
      function finish() {
        clearTimeout(timer);
        globalThis.removeEventListener('online', finish);
        signal.removeEventListener('abort', finish);
        resolve();
      }
      const timer = setTimeout(finish, remaining);
      globalThis.addEventListener('online', finish);
      signal.addEventListener('abort', finish, {once:true});
    });
  }

  // Only failed reads pay for this wait. A disconnect can also happen during Retry-After.
  async function waitForRecovery(entry, backoff, valid) {
    const wait = entry.recovery = new AbortController();
    const signal = AbortSignal.any([entry.controller.signal, wait.signal]);
    const end = performance.now() + 12_000;
    const offline = () => globalThis.navigator?.onLine === false;
    try {
      if (backoff || !offline()) await errors.waitAbortable(backoff || 350 + Math.random() * 250, signal);
      while (offline() && valid() && !signal.aborted) {
        const left = end - performance.now();
        if (left <= 0) return false;
        await untilOnline(signal, Math.ceil(left));
        if (!offline() && valid()) await errors.waitAbortable(Math.min(end - performance.now(), Math.random() * 250), signal);
      }
      return !signal.aborted && performance.now() < end;
    } finally { delete entry.recovery; }
  }

  function start(fetcher, args, entry, current, getLocation, metrics, sameSession, getPendingEnc) {
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || args[0]?.href;
    if (!url?.startsWith(prefix) || !errors || !entry.controller) return fetcher(...args);
    const path = url.slice(prefix.length);
    const pendingEnc = () => (typeof getPendingEnc === 'function' ? String(getPendingEnc() || '') : '');
    const scope = scopeOf(path, getLocation(), pendingEnc());
    if (!scope) return fetcher(...args);
    let request;
    try { request = new Request(...args); } catch { return fetcher(...args); }
    if (request.method !== 'GET' || !request.headers.has('Authorization')) return fetcher(...args);
    const signal = entry.controller.signal;
    const sameScope = () => scopeOf(path, getLocation(), pendingEnc()) === scope;
    const valid = () => !signal.aborted && current() && sameSession() && sameScope();
    const attempt = async (timeout = 12_000) => {
      const deadline = new AbortController();
      const timer = setTimeout(() => deadline.abort(new DOMException('Tiempo de espera agotado', 'TimeoutError')), timeout);
      try {
        return await fetcher(request, {signal:AbortSignal.any([signal, deadline.signal])});
      } finally { clearTimeout(timer); }
    };
    const nav = globalThis.navigation;
    const onEntry = () => {
      if (!sameScope()) entry.controller.abort();
    };
    nav?.addEventListener?.('currententrychange', onEntry);
    return (async () => {
      let response, failure, backoff = 0;
      try {
        // Leave time for one foreground recovery before the manual reload notice at 12 s.
        response = await attempt(entry.warmOnly || globalThis.document?.hidden ? 12_000 : 9_000);
        if (signal.aborted || !sameSession() || !sameScope()) throw new DOMException('Cambió la vista', 'AbortError');
        if (!errors.isTransientHttpStatus(response.status) || response.status === 429) return response;
        const hint = response.headers?.get('Retry-After');
        if (hint != null) {
          if (!/^[12]$/.test(hint)) return response;
          backoff = Number(hint) * 1000;
        }
      } catch (error) {
        if (error?.name !== 'TimeoutError' && !errors.isTransientNetworkError(error)) throw error;
        failure = error;
      }
      if (!entry.warmOnly && valid()) {
        const ready = await waitForRecovery(entry, backoff, valid);
        if (ready && valid() && !globalThis.document?.hidden && globalThis.navigator?.onLine !== false) {
          metrics.retries++;
          entry.recovery = entry.controller;
          let result;
          try { result = await attempt(); } finally { delete entry.recovery; }
          if (!valid()) throw new DOMException('Lectura sustituida', 'AbortError');
          if (result.ok) {
            metrics.recovered++;
            signalCount('recovered');
          }
          return result;
        }
      }
      if (signal.aborted) throw signal.reason;
      if (!entry.warmOnly && valid() && globalThis.navigator?.onLine === false) signalCount('expired');
      if (failure) throw failure;
      return response;
    })().finally(() => nav?.removeEventListener?.('currententrychange', onEntry));
  }

  // Share the remaining lifetime of the speculative response, including time since headers.
  // Abort only the old stream at timeout, leaving the shared GET controller usable.
  function waitForBody(slot, entry, remaining) {
    entry.pendingWarm = true;
    entry.tag = slot.tag;
    const signal = entry.controller?.signal;
    return new Promise(resolve => {
      const cancel = () => { finish(null); slot.controller?.abort(); };
      const timer = setTimeout(cancel, remaining);
      function finish(text) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        resolve(text);
      }
      signal?.addEventListener('abort', cancel, {once:true});
      slot.pending.then(finish, () => finish(null));
    });
  }

  // --- Pure HTTP, cache-classification and storage helpers for HhrEloisaNetOptimizer (DEC-194) ---
  const RAYEN_HOST_RE = /(^|\.)rayensalud\.cl$/i;
  const FRONT_HOST = 'fichamedico.rayensalud.cl';
  const BACK_HOST = 'fichamedicoback.rayensalud.cl';
  const BACK_ORIGIN = 'https://' + BACK_HOST;
  const AUTH_ROUTE_RE = /^\/auth(?:\/|$)/i;
  const POSITIVE_ID_RE = /^[1-9]\d{0,15}$/;
  const DIGIT_PARAM_RE = /^\d{1,12}$/;
  const SIDE_EFFECT_PATH_RE =
    /\/(?:sync|discard\w*|save\w*|confirm\w*|update\w*|delete\w*|create\w*|logout|signout)(?:\/|$)/i;
  const SETTER_PATH_RE = /\/set[A-Z]\w*(?:\/|$)/;
  const BINARY_PATH_RE = /(?:\/(?:pdf|download|report|ReportServer)\b|\.pdf$)/i;
  const SYNC_ENC_PATH_RE = /^\/api\/encounter\/sync\/([1-9]\d{0,15})$/i;
  const CARE_PLAN_ENC_RE = /^\/api\/carePlan(?:Medication|Procedure|AssignedCare|FreeIndication)\/([1-9]\d{0,15})(?:\/|$)/i;
  const POST_SYNC_PATH_RES = [
    /^\/api\/encounter\/entrySummary\/[a-zA-Z0-9_-]+\/([1-9]\d{0,15})(?:\/|$)/i,
    CARE_PLAN_ENC_RE,
    /^\/api\/encounter\/([1-9]\d{0,15})\/(?:encounterEvent\/(?:unsigned|\d+\/getFinishRegister)|getPatientEncounterHistoryReportServer\/)/i,
    /^\/api\/encounter\/(?:lastEncounterEvent|validateTreatment|hospitalAdmissionOrder\/getEstimatedDischarge)\/([1-9]\d{0,15})(?:\/|$)/i,
  ];
  const TARGET_ENC_PATH_RES = [
    /^\/api\/encounter\/patientHeaderData\/([1-9]\d{0,15})(?:\/|$)/i,
    /^\/api\/encounter\/dischargeStatus\/([1-9]\d{0,15})(?:\/|$)/i,
    /^\/api\/encounter\/([1-9]\d{0,15})\/isolationEncounter\//i,
    /^\/api\/encounter\/(?:RolesHistoryEntry|categoryEntryListHistory)\/([1-9]\d{0,15})(?:\/|$)/i,
  ];
  const MED_PROBLEM_RE = /^\/api\/facility\/\d+\/patient\/getPatientMedicalProblem$/i;
  const SUMMARY_META_KEYS = new Set([
    'ok', 'isSuccess', 'success', 'status', 'statusCode', 'code', 'message', 'msg',
    'total', 'totalCount', 'count', 'totalItems', 'totalElements', 'totalPages',
    'page', 'pageNumber', 'pageSize', 'limit', 'size', 'offset', 'hasMore', 'hasNext',
  ]);
  const SUMMARY_EMPTY_WRAPPER_KEYS = new Set([
    'data', 'result', 'results', 'items', 'entries', 'rows', 'list', 'records', 'content',
    'medications', 'procedures', 'assignedCares', 'freeIndications', 'indications',
  ]);
  const STATIC_METADATA_PATHS = Object.freeze([
    /^\/api\/core\/setting$/i,
    /^\/api\/login\/claim\/getAllInApp$/i,
    /^\/api\/core\/hospitalDepartment\/facility$/i,
    /^\/api\/core\/healthCarePractitioner\/healthCarePractitionerRole$/i,
    /^\/api\/core\/periodicitySchemaFacility$/i,
    /^\/api\/core\/(?:allergies|cgal_allergies|sgal_allergies|adverseReaction|severity|adverseEvent|virtualMedicalProduct)(?:\/|$)/i,
    /^\/api\/bedManagement\/nurseStation(?:\/|$)/i,
    /^\/api\/encounter\/informedConsent\/\d+$/i,
  ]);
  const QUOTA_PATH_RE = /^\/api\/evolutionaryfileblob\/getTotalUsed$/i;
  const SYNC_WAIT_CAP_MS = 6_000;
  const STORAGE_PREFIX = 'hhr-eloisa-static-v1:';
  const STATIC_TTL_MS = 10 * 60 * 1000;
  const MAX_STORAGE_STATIC = 24;

  const postSyncEncOf = url => {
    if (!url || url.hostname !== BACK_HOST) return '';
    const path = url.pathname || '';
    for (const re of POST_SYNC_PATH_RES) { const m = re.exec(path); if (m) return m[1]; }
    if (MED_PROBLEM_RE.test(path)) {
      const id = url.searchParams?.get('encId') || '';
      return POSITIVE_ID_RE.test(id) ? id : '';
    }
    return '';
  };
  const targetEncOf = url => {
    const post = postSyncEncOf(url);
    if (post) return post;
    if (!url || url.hostname !== BACK_HOST) return '';
    const path = url.pathname || '';
    for (const re of TARGET_ENC_PATH_RES) { const m = re.exec(path); if (m) return m[1]; }
    return '';
  };
  const pathEpisodeOf = pathname => {
    const cur = String(pathname || '');
    const mapped = episodeOf({ pathname: cur });
    if (mapped) return mapped;
    const seg = cur.replace(/\/+$/, '').split('/').pop() || '';
    return POSITIVE_ID_RE.test(seg) ? seg : '';
  };
  const routeStillMatches = (initialPath, targetEnc, nextPath) => {
    const cur = String(nextPath || '');
    if (AUTH_ROUTE_RE.test(cur)) return false;
    if (cur === String(initialPath || '')) return true;
    if (!targetEnc) return false;
    const nextEnc = pathEpisodeOf(cur);
    return Boolean(nextEnc && nextEnc === String(targetEnc));
  };
  const isSummaryWarmPath = pathname =>
    POST_SYNC_PATH_RES[0].test(pathname || '') || CARE_PLAN_ENC_RE.test(pathname || '');
  function isEmptySummaryPayload(parsed, depth = 0) {
    if (parsed == null) return true;
    if (Array.isArray(parsed)) return parsed.length === 0;
    if (typeof parsed !== 'object') return false;
    const keys = Object.keys(parsed);
    if (!keys.length) return true;
    let hasEmptyContainer = false, hasMeaningfulValue = false;
    for (const key of keys) {
      const val = parsed[key];
      if (Array.isArray(val)) {
        if (val.length > 0) return false;
        hasEmptyContainer = true;
        continue;
      }
      if (val == null || val === '') {
        if (SUMMARY_EMPTY_WRAPPER_KEYS.has(key)) hasEmptyContainer = true;
        continue;
      }
      if (typeof val === 'object') {
        if (depth < 2 && SUMMARY_EMPTY_WRAPPER_KEYS.has(key) && isEmptySummaryPayload(val, depth + 1)) {
          hasEmptyContainer = true;
          continue;
        }
        if (Object.keys(val).length > 0) return false;
        if (SUMMARY_EMPTY_WRAPPER_KEYS.has(key)) hasEmptyContainer = true;
        continue;
      }
      if (!SUMMARY_META_KEYS.has(key)) hasMeaningfulValue = true;
    }
    return hasEmptyContainer && !hasMeaningfulValue;
  }
  const isEmptySummaryWarm = (pathname, text) => {
    if (!isSummaryWarmPath(pathname)) return false;
    const trimmed = String(text || '').trim();
    if (!trimmed) return true;
    try { return isEmptySummaryPayload(JSON.parse(trimmed)); } catch { return true; }
  };
  function abortError(signal) {
    if (signal && signal.reason !== undefined) return signal.reason;
    try { return new DOMException('The operation was aborted.', 'AbortError'); }
    catch { return Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }); }
  }
  const waitSync = (pending, signal) => new Promise((resolve, reject) => {
    let done = false;
    const end = fn => { if (done) return; done = true; clearTimeout(t); signal?.removeEventListener?.('abort', onAbort); fn(); };
    const onAbort = () => end(() => reject(abortError(signal)));
    const t = setTimeout(() => end(resolve), SYNC_WAIT_CAP_MS);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    pending.then(() => end(resolve), () => end(resolve));
  });
  function hashScope(value) {
    const str = String(value || '');
    if (!str) return 'anon';
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) { hash ^= str.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
    return 's' + (hash >>> 0).toString(36);
  }
  function readHeader(headers, name) {
    if (!headers) return '';
    const target = name.toLowerCase();
    try {
      if (typeof headers.get === 'function') return headers.get(target) || '';
      if (Array.isArray(headers)) {
        const hit = headers.find(p => Array.isArray(p) && String(p[0] || '').toLowerCase() === target);
        return hit ? String(hit[1] || '') : '';
      }
      const key = typeof headers === 'object' ? Object.keys(headers).find(k => k.toLowerCase() === target) : '';
      return key ? String(headers[key] || '') : '';
    } catch { return ''; }
  }
  function clonePlainHeaders(headers) {
    const out = {};
    if (!headers) return out;
    try {
      if (typeof headers.forEach === 'function') headers.forEach((v, k) => { out[String(k)] = String(v); });
      else if (Array.isArray(headers)) {
        for (const p of headers) if (Array.isArray(p) && p[0]) out[String(p[0])] = String(p[1] ?? '');
      } else if (typeof headers === 'object') {
        for (const k of Object.keys(headers)) out[k] = String(headers[k] ?? '');
      }
    } catch { /* ignore unreadable header bags */ }
    return out;
  }
  const pickOption = (input, init, key, fallback = '') => {
    if (init && key in init && init[key] !== undefined) return init[key];
    if (input && typeof input === 'object' && key in input && input[key] !== undefined) return input[key];
    return fallback;
  };
  const resolveRawUrl = input =>
    typeof input === 'string' ? input : (input instanceof URL ? input.href : String(input?.url || ''));
  const isJsonAccept = accept => !accept || accept.includes('json') || accept.includes('*/*');
  const normalizeAcceptKey = accept => (isJsonAccept(accept) ? 'json' : accept);
  const normalizeCredsKey = creds => creds || 'same-origin';
  const isJsonContentType = headers => {
    const ct = readHeader(headers, 'content-type').toLowerCase();
    return ct.includes('application/json') || ct.includes('+json');
  };
  function ensureBackendPreconnect(doc) {
    const host = doc?.head || doc?.documentElement;
    if (!host || doc.querySelector?.('link[data-hhr-preconnect="back"]')) return false;
    for (const [rel, cross] of [['preconnect', 'anonymous'], ['dns-prefetch', '']]) {
      const link = doc.createElement('link');
      link.rel = rel; link.href = BACK_ORIGIN;
      if (cross) link.crossOrigin = cross;
      link.setAttribute('data-hhr-preconnect', 'back');
      host.appendChild(link);
    }
    return true;
  }
  const safeClone = res => (res && typeof res.clone === 'function' ? (() => { try { return res.clone(); } catch { return res; } })() : res);
  const buildCachedResponse = (entry, ResponseCtor) => new ResponseCtor(entry.body, {
    status: entry.status, statusText: entry.statusText || 'OK', headers: entry.headers || { 'content-type': 'application/json' },
  });
  function classifyRequest(input, init, baseOrigin = 'https://' + FRONT_HOST) {
    const rawUrl = resolveRawUrl(input);
    if (!rawUrl) return { kind: 'passthrough' };
    let parsed;
    try { parsed = new URL(rawUrl, baseOrigin); } catch { return { kind: 'passthrough' }; }
    if (!RAYEN_HOST_RE.test(parsed.hostname)) return { kind: 'passthrough' };
    const method = String(pickOption(input, init, 'method', 'GET')).toUpperCase();
    if (method !== 'GET') return { kind: 'mutation', url: parsed, method };
    const cacheMode = String(pickOption(input, init, 'cache', '')).toLowerCase();
    if (cacheMode === 'no-store' || cacheMode === 'reload') return { kind: 'bypass', url: parsed, reason: cacheMode };
    if (SIDE_EFFECT_PATH_RE.test(parsed.pathname) || SETTER_PATH_RE.test(parsed.pathname) || BINARY_PATH_RE.test(parsed.pathname)) {
      return { kind: 'bypass', url: parsed, reason: 'unsafe_path' };
    }
    const key = parsed.origin + parsed.pathname + parsed.search;
    if (parsed.hostname === FRONT_HOST && parsed.pathname === '/api/auth/session') return { kind: 'session', url: parsed, key };
    if (parsed.hostname === BACK_HOST && STATIC_METADATA_PATHS.some(re => re.test(parsed.pathname))) {
      return { kind: 'static', url: parsed, key };
    }
    if (parsed.hostname === BACK_HOST && QUOTA_PATH_RE.test(parsed.pathname)) return { kind: 'quota', url: parsed, key };
    if (/^\/api\//i.test(parsed.pathname)) return { kind: 'coalesce', url: parsed, key };
    return { kind: 'passthrough', url: parsed };
  }
  const withSharedSignal = (init, sharedSignal) => {
    const nextInit = init ? { ...init } : {};
    if (sharedSignal) nextInit.signal = sharedSignal;
    else delete nextInit.signal;
    return nextInit;
  };
  function buildSharedFetchArgs(input, init, sharedSignal, RequestCtor) {
    if (typeof input === 'string' || input instanceof URL) {
      return !init && !sharedSignal ? [input] : [input, withSharedSignal(init, sharedSignal)];
    }
    if (input && typeof input === 'object' && typeof RequestCtor === 'function' && input instanceof RequestCtor) {
      if (!sharedSignal && !init?.signal && !input.signal) return init ? [input, init] : [input];
      const nextInit = withSharedSignal(init, sharedSignal);
      try { return [new RequestCtor(input, nextInit)]; } catch { return [input.url, nextInit]; }
    }
    return init !== undefined ? [input, init] : [input];
  }
  const buildJsonMeta = (response, savedAt, extra) => {
    const ct = readHeader(response.headers, 'content-type');
    return { status: response.status, statusText: response.statusText || 'OK', headers: ct ? { 'content-type': ct } : {}, savedAt, ...extra };
  };
  const emptyMetrics = () => ({
    coalesced: 0, staticHits: 0, sessionHits: 0, warmedLaunched: 0,
    warmedHits: 0, warmEmptyDropped: 0, warmFallbacks: 0,
    retries: 0, recovered: 0, bypassed: 0, writesInvalidated: 0,
  });
  const addListener = set => fn => (typeof fn !== 'function' ? () => {} : (set.add(fn), () => set.delete(fn)));
  function createStaticStorage(sessionStorageRef, now) {
    const storageKeys = () => {
      const keys = [];
      if (!sessionStorageRef) return keys;
      try {
        for (let i = 0; i < sessionStorageRef.length; i += 1) {
          const key = sessionStorageRef.key(i);
          if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
        }
      } catch { /* ignore */ }
      return keys;
    };
    const clear = () => { for (const k of storageKeys()) { try { sessionStorageRef.removeItem(k); } catch { /* ignore */ } } };
    const read = (urlKey, scope) => {
      if (!sessionStorageRef || !scope) return null;
      const fullKey = STORAGE_PREFIX + urlKey;
      try {
        const raw = sessionStorageRef.getItem(fullKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== 2 || parsed.scope !== scope || typeof parsed.body !== 'string' ||
            !Number.isFinite(parsed.savedAt) || now() - parsed.savedAt >= STATIC_TTL_MS) {
          sessionStorageRef.removeItem(fullKey);
          return null;
        }
        return parsed;
      } catch {
        try { sessionStorageRef.removeItem(fullKey); } catch { /* ignore */ }
        return null;
      }
    };
    const write = (urlKey, scope, entry) => {
      if (!sessionStorageRef || !scope) return;
      const fullKey = STORAGE_PREFIX + urlKey;
      try {
        const existing = storageKeys();
        if (existing.length >= MAX_STORAGE_STATIC && !existing.includes(fullKey)) {
          let oldestKey = existing[0], oldestAt = Infinity;
          for (const key of existing) {
            try {
              const ts = Number(JSON.parse(sessionStorageRef.getItem(key) || '{}').savedAt) || 0;
              if (ts < oldestAt) { oldestAt = ts; oldestKey = key; }
            } catch { oldestKey = key; break; }
          }
          if (oldestKey) sessionStorageRef.removeItem(oldestKey);
        }
        sessionStorageRef.setItem(fullKey, JSON.stringify({ v: 2, scope, ...entry }));
      } catch { /* QuotaExceededError or disabled storage: memory cache stays active */ }
    };
    return { clear, read, write };
  }

  // --- Pure template, header-hint and Next.js SPA router helpers for HhrEloisaChartWarmup (DEC-194) ---
  const TEMPLATE_BUCKETS = Object.freeze([
    ['pre', false, [
      /^\/api\/encounter\/dischargeStatus\/\{encId\}$/i,
      /^\/api\/encounter\/\{encId\}\/isolationEncounter\/\d+\/getAll$/i,
    ]],
    ['post', false, [
      /^\/api\/encounter\/entrySummary\/[a-zA-Z]+\/\{encId\}(?:\/[a-zA-Z0-9_]+)*$/i,
      /^\/api\/encounter\/\{encId\}\/encounterEvent\/(?:unsigned\/\d+\/\d+|\d+\/getFinishRegister)$/i,
      /^\/api\/encounter\/lastEncounterEvent\/\{encId\}$/i,
      /^\/api\/encounter\/hospitalAdmissionOrder\/getEstimatedDischarge\/\{encId\}$/i,
      /^\/api\/facility\/\d+\/patient\/getPatientMedicalProblem$/i,
    ]],
    ['carePlan', true, [
      /^\/api\/carePlan(?:Medication|Procedure|AssignedCare|FreeIndication)\/\{encId\}(?:\/\d+)*$/i,
    ]],
    ['history', true, [
      /^\/api\/encounter\/\{encId\}\/getPatientEncounterHistoryReportServer\/[^/?#]+(?:\/[^/?#]+)*$/i,
      /^\/api\/encounter\/(?:RolesHistoryEntry|categoryEntryListHistory)\/\{encId\}(?:\/\d+)*$/i,
    ]],
    ['antecedents', true, [
      /^\/api\/encounter\/(?:antecedent|patientAntecedent|allergy|medicalHistory|personalHistory)[a-zA-Z]*\/\{encId\}(?:\/\d+)*$/i,
      /^\/api\/facility\/\d+\/patient\/(?:getPatientAntecedent|getPatientMedicalHistory|getAntecedent)[a-zA-Z]*$/i,
    ]],
    ['careExecute', true, [
      /^\/api\/carePlan(?:Execute|Execution|AssignedCareExecute|MedicationExecute)[a-zA-Z]*\/\{encId\}(?:\/\d+)*$/i,
    ]],
  ]);
  const WORKLIST_GET_PATTERNS = Object.freeze([
    /^\/api\/encounter\/list\/filter$/i,
    /^\/api\/encounter\/(?:novelty|uneventful|income|recovered)NurseList\/\d+$/i,
  ]);
  const SAFE_WORKLIST_QUERY_KEYS = new Set([
    'facilityId', 'facId', 'hcpId', 'healthCarePractitionerId', 'roleId',
    'healthCarePractitionerRoleId', 'healthCarePractitionerTid', 'tid',
    'filterType', 'nurseStationId', 'page', 'pageSize', 'limit', 'size', 'status', 'type', 'active',
  ]);
  const SAFE_WORKLIST_VAL_RE = /^[A-Za-z0-9_-]{0,32}$/;
  const SAFE_TEMPLATE_QUERY_KEYS = new Set([
    'encId', 'facId', 'facilityId', 'hcpId', 'healthCarePractitionerId',
    'roleId', 'healthCarePractitionerRoleId', 'healthCarePractitionerTid',
    'isSuspended', 'days', 'limit', 'page', 'pageSize', 'size', 'status', 'type', 'active',
  ]);

  function extractTemplate(url, encId) {
    if (!url || url.hostname !== BACK_HOST || !POSITIVE_ID_RE.test(String(encId || ''))) return null;
    const sp = url.searchParams;
    if (sp.has('dateTimeFrom') || sp.has('dateTimeTo')) return null;
    let replaced = false;
    const pathTemplate = url.pathname.split('/').map(seg => (seg === encId ? ((replaced = true), '{encId}') : seg)).join('/');
    const queryParts = [];
    for (const [key, val] of sp.entries()) {
      if (!SAFE_TEMPLATE_QUERY_KEYS.has(key)) return null;
      if (key === 'encId' && val === encId) { replaced = true; queryParts.push(`${key}={encId}`); }
      else queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
    }
    if (!replaced) return null;
    const fullTemplate = BACK_ORIGIN + pathTemplate + (queryParts.length ? '?' + queryParts.join('&') : '');
    for (const [bucket, withKey, patterns] of TEMPLATE_BUCKETS) {
      if (patterns.some(re => re.test(pathTemplate))) {
        return withKey ? { bucket, pathKey: pathTemplate, template: fullTemplate } : { bucket, template: fullTemplate };
      }
    }
    return null;
  }
  const POST_SYNC_PRIORITY = [
    /\/(?:observationEntry|shiftChangeObservationEntry|vitalSignEntry|encounterFormEntry\/[^/]+\/\d+\/VITAL_SIGNS)\b/i,
    /\/(?:medicationRequestEntry|medicationDilutionRequestEntry|alternativeMedicationRequestEntry|freeIndicationEntry|diagnosisEntry|alertEntry)\b/i,
    /\/(?:restEntry|nutritionOrderEntry|procedureOrderEntry|lastEncounterEvent|unsigned|getEstimatedDischarge|getPatientMedicalProblem)\b/i,
  ];
  const postSyncRank = url => {
    const idx = POST_SYNC_PRIORITY.findIndex(re => re.test(url));
    return idx >= 0 ? idx : POST_SYNC_PRIORITY.length;
  };
  const prioritizePostSyncUrls = urls => [...urls].sort((a, b) => postSyncRank(a) - postSyncRank(b));
  const materialize = (template, encId) => template.replace(/\{encId\}/g, encId);
  function buildPostSyncSeed(encId, ctx, isNursing) {
    const base = `${BACK_ORIGIN}/api/encounter`, es = `${base}/entrySummary`;
    const urls = [`${base}/lastEncounterEvent/${encId}`, `${base}/hospitalAdmissionOrder/getEstimatedDischarge/${encId}`];
    if (ctx.facId) urls.push(`${BACK_ORIGIN}/api/facility/${ctx.facId}/patient/getPatientMedicalProblem?encId=${encId}`);
    if (ctx.tid) urls.push(`${base}/${encId}/encounterEvent/${ctx.tid}/getFinishRegister`);
    if (ctx.roleId && ctx.hcpId) {
      const r = ctx.roleId, h = ctx.hcpId;
      for (const form of ['DOC_GENERAL', 'VITAL_SIGNS', 'DOC_SEGMENTARY']) urls.push(`${es}/encounterFormEntry/${encId}/${r}/${form}/${h}`);
      urls.push(`${es}/diagnosisEntry/${encId}/${r}/${r}/${h}`, `${base}/${encId}/encounterEvent/unsigned/${r}/${h}`);
      for (const ep of ['/alertEntry/', '/medicationRequestEntry/', '/procedureOrderEntry/', '/diagnosisTestEntry/']) {
        urls.push(`${es}${ep}${encId}/${r}/${h}`);
      }
      for (const ep of ['/nutritionOrderEntry/', '/restEntry/', '/shiftChangeObservationEntry/']) {
        urls.push(`${es}${ep}${encId}/${h}`);
      }
      if (!isNursing) {
        urls.push(`${es}/observationEntry/${encId}/${r}/${h}`);
        if (ctx.tid) urls.push(`${es}/encounterFormEntry/${encId}/${r}/${ctx.tid}/${h}`, `${es}/diagnosisEntry/${encId}/${ctx.tid}/${r}/${h}`);
      }
    }
    return urls;
  }
  function validateStoredTemplate(expectedBucket, rawTemplate) {
    if (typeof rawTemplate !== 'string' || !rawTemplate.startsWith(BACK_ORIGIN + '/api/') || !rawTemplate.includes('{encId}')) return null;
    let parsed;
    try { parsed = new URL(rawTemplate.replace(/\{encId\}/g, '1')); } catch { return null; }
    const learned = extractTemplate(parsed, '1');
    return learned && learned.bucket === expectedBucket && learned.template === rawTemplate ? learned : null;
  }
  function extractWorklistTemplate(url, routePath) {
    if (!url || url.hostname !== BACK_HOST || !WORKLIST_GET_PATTERNS.some(re => re.test(url.pathname))) return null;
    const sp = url.searchParams;
    if (sp.has('dateTimeFrom') || sp.has('dateTimeTo')) return null;
    const queryParts = [];
    for (const [key, val] of sp.entries()) {
      if (!SAFE_WORKLIST_QUERY_KEYS.has(key) || !SAFE_WORKLIST_VAL_RE.test(val)) return null;
      queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
    }
    const cleanRoute = String(routePath || '').replace(/\/+$/, '');
    const isNurseApi = /NurseList\/\d+$/i.test(url.pathname);
    const kind = isNurseApi || cleanRoute === '/dashboard/encounter-list-nurse' ? 'nursing'
      : cleanRoute === '/dashboard/encounter-list' ? 'medical' : '';
    if (!kind) return null;
    const pathKey = url.pathname + '|' + (sp.get('filterType') || '');
    return { kind, pathKey, url: BACK_ORIGIN + url.pathname + (queryParts.length ? '?' + queryParts.join('&') : '') };
  }
  function validateStoredWorklistUrl(kind, rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl.startsWith(BACK_ORIGIN + '/api/')) return null;
    let parsed;
    try { parsed = new URL(rawUrl); } catch { return null; }
    const routePath = kind === 'nursing' ? '/dashboard/encounter-list-nurse' : '/dashboard/encounter-list';
    const hit = extractWorklistTemplate(parsed, routePath);
    return hit && hit.kind === kind && hit.url === rawUrl ? hit : null;
  }
  function worklistKindOf(place, eloisaMap) {
    if (!place || !eloisaMap?.isWorklist?.(place)) return '';
    const pathname = typeof place === 'string'
      ? (() => { try { return new URL(place, 'https://' + FRONT_HOST).pathname; } catch { return ''; } })() : String(place.pathname || '');
    const clean = pathname.replace(/\/+$/, '');
    return clean === '/dashboard/encounter-list-nurse' ? 'nursing' : clean === '/dashboard/encounter-list' ? 'medical' : '';
  }
  function extractHeaderHint(encId, rawText) {
    if (!POSITIVE_ID_RE.test(String(encId || '')) || typeof rawText !== 'string' || !rawText) return null;
    try {
      const parsed = JSON.parse(rawText);
      const header = parsed && typeof parsed === 'object' ? (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed) : null;
      if (!header) return null;
      const bed = String(header.bedShortName || header.bedName || '').trim().slice(0, 24);
      const birthDate = String(header.birthDate || '').trim().slice(0, 32);
      const est = Number(header.estimatedAge), estimatedAge = Number.isFinite(est) && est > 0 ? est : 0;
      const ageUnit = String(header.ageUnit || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      return bed || birthDate || estimatedAge ? { encId: String(encId), bed, birthDate, estimatedAge, ageUnit } : null;
    } catch { return null; }
  }
  function findNextRouter(win) {
    if (typeof win?.next?.router?.push === 'function') return win.next.router;
    const doc = win?.document;
    if (!doc) return null;
    const seeds = [doc.querySelector('main'), doc.querySelector('header'), doc.body?.firstElementChild, doc.body].filter(Boolean);
    for (const seed of seeds) {
      const key = Object.keys(seed).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
      for (let f = key ? seed[key] : null, d = 0; f && d < 120; d += 1, f = f.return) {
        const v = f.memoizedProps?.value;
        if (v && typeof v.push === 'function' && typeof v.replace === 'function' &&
            typeof v.refresh === 'function' && typeof v.back === 'function') return v;
      }
    }
    return null;
  }
  let spaNavGen = 0;
  function attemptSpaNavigate({ href, eloisaMap: mapRef, router, locationObj, onWarm, onWarmWorklist } = {}) {
    const cleanHref = typeof href === 'string' ? href.trim() : '';
    const dest = mapRef?.chartDestination?.(cleanHref);
    const isSafeWorklist = !dest?.[2] && cleanHref.startsWith('/') && !cleanHref.startsWith('//') &&
      !/[?#]/.test(cleanHref) && Boolean(mapRef?.isWorklist?.(cleanHref));
    const listKind = isSafeWorklist ? worklistKindOf(cleanHref, mapRef) : '';
    if (!dest?.[2] && !listKind) return { handled: false, encId: '' };
    const encId = dest?.[2] ? String(dest[2]) : '';
    if (encId && typeof onWarm === 'function') { try { onWarm(encId); } catch { /* ignore */ } }
    else if (listKind && typeof onWarmWorklist === 'function') { try { onWarmWorklist(listKind); } catch { /* ignore */ } }
    if (typeof router?.push !== 'function') return { handled: false, encId };
    const navGen = ++spaNavGen;
    const startPath = typeof locationObj?.pathname === 'string' ? locationObj.pathname : null;
    const canFallback = () => navGen === spaNavGen && (startPath === null || locationObj?.pathname === startPath);
    try {
      const pushed = router.push(cleanHref);
      if (pushed && typeof pushed.then === 'function') {
        pushed
          .then(ok => { if (ok === false && canFallback()) locationObj?.assign?.(cleanHref); })
          .catch(() => { if (canFallback()) locationObj?.assign?.(cleanHref); });
      }
      return { handled: true, encId };
    } catch { return { handled: false, encId }; }
  }

  globalThis.HhrSummaryRead = Object.freeze({
    start, waitForBody,
    net: Object.freeze({
      RAYEN_HOST_RE, FRONT_HOST, BACK_HOST, AUTH_ROUTE_RE, SYNC_ENC_PATH_RE, SYNC_WAIT_CAP_MS, STATIC_TTL_MS,
      postSyncEncOf, targetEncOf, pathEpisodeOf, routeStillMatches, isSummaryWarmPath, isEmptySummaryWarm, waitSync, hashScope,
      readHeader, clonePlainHeaders, pickOption, isJsonAccept, normalizeAcceptKey, normalizeCredsKey,
      isJsonContentType, ensureBackendPreconnect, safeClone, buildCachedResponse, abortError, classifyRequest,
      buildSharedFetchArgs, buildJsonMeta, emptyMetrics, addListener, createStaticStorage,
    }),
    warmup: Object.freeze({
      BACK_ORIGIN, BACK_HOST, FRONT_HOST, POSITIVE_ID_RE, DIGIT_PARAM_RE, AUTH_ROUTE_RE,
      extractTemplate, materialize, prioritizePostSyncUrls, buildPostSyncSeed, validateStoredTemplate,
      extractWorklistTemplate, validateStoredWorklistUrl, worklistKindOf, extractHeaderHint,
      findNextRouter, attemptSpaNavigate,
    }),
  });
})();
