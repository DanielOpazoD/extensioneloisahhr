/**
 * Eloísa chart-open & Care Plan parallel warm-up (MAIN world, document_start).
 *
 * Breaks the 5-stage serial waterfall observed when opening a patient chart without
 * ever compromising post-sync clinical freshness:
 *  - Pre-sync (t = 0 on pointerdown / pushState / patientHeaderData start): warms
 *    read-only pre-sync metadata (`patientHeaderData`, `dischargeStatus`,
 *    `isolationEncounter`) in parallel before `encounter/sync/<id>` starts.
 *  - Post-sync (triggered the exact millisecond `GET /api/encounter/sync/<id>`
 *    resolves 200 OK): warms read-only `entrySummary/*`, `encounterFormEntry/*`,
 *    `lastEncounterEvent`, `getEstimatedDischarge`, `getFinishRegister` and
 *    `getPatientMedicalProblem` in parallel during Eloísa's ~600 ms Stage 4 React gap.
 *  - Self-learning per session: learns the exact read-only GET templates for the
 *    active clinician's role (Médico or Enfermería) from live 200 OK responses.
 *  - Strict one-shot consumption via HhrEloisaNetOptimizer.warm() (12 s TTL,
 *    consumed once and deleted, immediately invalidated on any write, 401/403,
 *    auth change, or route exit). Reversible via «Eloísa original».
 */
(() => {
  'use strict';
  if (globalThis.HhrEloisaChartWarmup) return;

  const {
    BACK_ORIGIN, BACK_HOST, FRONT_HOST, POSITIVE_ID_RE, DIGIT_PARAM_RE, AUTH_ROUTE_RE,
    extractTemplate, materialize, validateStoredTemplate,
    extractWorklistTemplate, validateStoredWorklistUrl, worklistKindOf, extractHeaderHint,
    findNextRouter, attemptSpaNavigate,
  } = globalThis.HhrSummaryRead.warmup;
  const MAX_PRE_SYNC_TEMPLATES = 8;
  const MAX_CARE_PLAN_TEMPLATES = 8;
  const DEDUPE_TRIGGER_MS = 4_000;

  const HEADER_PATH_RE = /^\/api\/encounter\/patientHeaderData\/([1-9]\d{0,15})\/false$/i;
  const SYNC_PATH_RE = /^\/api\/encounter\/sync\/([1-9]\d{0,15})$/i;
  const MAX_WORKLIST_TEMPLATES = 6;
  const LINK_HOVER_DEBOUNCE_MS = 90;
  const LINK_FOCUS_DEBOUNCE_MS = 120;

  const CARE_EXECUTE_TAB_SELECTOR = '[data-testid="encounter-event-tab-care-plan-execute"], #encounter-event-tab-care-plan-execute';
  const CARE_PLAN_TAB_SELECTOR = '[data-testid="encounter-event-tab-care-plan"], #encounter-event-tab-care-plan, [role="tab"][id*="care-plan"]';
  const HISTORY_TAB_SELECTOR = '[data-testid="encounter-event-tab-history"], #encounter-event-tab-history';
  const ANTECEDENTS_TAB_SELECTOR = '[data-testid="encounter-event-tab-antecedents"], #encounter-event-tab-antecedents';
  const TAB_HOVER_DEBOUNCE_MS = 80;
  const MAX_HISTORY_TEMPLATES = 6;
  const MAX_EXTRA_TAB_TEMPLATES = 8;
  const STORAGE_KEY = 'hhr-eloisa-warmup-v1';
  const STORAGE_TTL_MS = 4 * 60 * 60 * 1000;
  const HEADER_HINT_TYPE = 'HHR_PATIENT_HEADER_HINT';
  const SYNC_OK_TYPE = 'HHR_ENCOUNTER_SYNC_OK';
  const WARMUP_ENCOUNTER_TYPE = 'HHR_WARMUP_ENCOUNTER';
  const SPA_NAVIGATE_TYPE = 'HHR_SPA_NAVIGATE';
  const SPA_NAVIGATE_ACK_TYPE = 'HHR_SPA_NAVIGATE_ACK';

  /** Creates an isolated chart warm-up controller attached to an optimizer instance. */
  function createWarmup({
    optimizer, eloisaMap, getLocation = () => globalThis.location, now = () => Date.now(),
    postMessage = null, sessionStorageRef = null, persistDebounceMs = 0,
  }) {
    const ctx = { facId: '', hcpId: '', roleId: '', tid: '' };
    const preSyncTemplates = new Set();
    const tabBuckets = {
      carePlan: { map: new Map(), limit: MAX_CARE_PLAN_TEMPLATES, lastEnc: '', lastAt: 0 },
      history: { map: new Map(), limit: MAX_HISTORY_TEMPLATES, lastEnc: '', lastAt: 0 },
      antecedents: { map: new Map(), limit: MAX_EXTRA_TAB_TEMPLATES, lastEnc: '', lastAt: 0 },
      careExecute: { map: new Map(), limit: MAX_EXTRA_TAB_TEMPLATES, lastEnc: '', lastAt: 0 },
    };
    const worklistBuckets = {
      medical: { map: new Map(), lastEnc: '', lastAt: 0 },
      nursing: { map: new Map(), lastEnc: '', lastAt: 0 },
    };
    const routeKeyOf = place => {
      const enc = String(eloisaMap?.positiveEpisodeOf?.(place) || '');
      if (enc) return 'chart:' + enc;
      const list = worklistKindOf(place, eloisaMap);
      return list ? 'worklist:' + list : '';
    };
    let currentScope = '', restoredScope = '', activeEncId = '', syncCompletedForEnc = '', lastRouteKey = '';
    try { lastRouteKey = routeKeyOf(getLocation()); } catch { lastRouteKey = ''; }
    let pendingTabEnc = '', pendingTabKind = '';
    const preStamp = { lastEnc: '', lastAt: 0 };

    let persistTimer = 0;
    const cancelPersist = () => { if (persistTimer) { clearTimeout(persistTimer); persistTimer = 0; } };
    const clearStorage = () => {
      cancelPersist();
      if (!sessionStorageRef) return;
      try { sessionStorageRef.removeItem(STORAGE_KEY); } catch { /* ignore inaccessible storage */ }
    };

    const persistNow = () => {
      cancelPersist();
      if (!sessionStorageRef || !optimizer?.stats?.().enabled) return;
      const scope = currentScope || optimizer?.authScope?.() || '';
      if (!scope || AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) return;
      try {
        sessionStorageRef.setItem(STORAGE_KEY, JSON.stringify({
          v: 1, scope, savedAt: now(), ctx: { ...ctx },
          pre: [...preSyncTemplates],
          carePlan: [...tabBuckets.carePlan.map.values()], history: [...tabBuckets.history.map.values()],
          antecedents: [...tabBuckets.antecedents.map.values()], careExecute: [...tabBuckets.careExecute.map.values()],
          worklistMedical: [...worklistBuckets.medical.map.values()], worklistNursing: [...worklistBuckets.nursing.map.values()],
        }));
      } catch { /* QuotaExceededError or disabled storage: RAM warm-up stays active */ }
    };
    const persistToStorage = () => {
      if (!sessionStorageRef || !optimizer?.stats?.().enabled) return;
      if (!(persistDebounceMs > 0)) { persistNow(); return; }
      cancelPersist();
      persistTimer = setTimeout(persistNow, persistDebounceMs);
    };

    const restoreFromStorage = scope => {
      if (!sessionStorageRef || !scope || restoredScope === scope || !optimizer?.stats?.().enabled) return false;
      if (AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) { clearStorage(); return false; }
      let parsed;
      try {
        const raw = sessionStorageRef.getItem(STORAGE_KEY);
        if (!raw) { restoredScope = scope; return false; }
        parsed = JSON.parse(raw);
      } catch { clearStorage(); restoredScope = scope; return false; }
      if (!parsed || parsed.v !== 1 || parsed.scope !== scope ||
          !Number.isFinite(parsed.savedAt) || now() - parsed.savedAt >= STORAGE_TTL_MS) {
        clearStorage();
        restoredScope = scope;
        return false;
      }
      const savedCtx = parsed.ctx && typeof parsed.ctx === 'object' ? parsed.ctx : {};
      for (const key of ['facId', 'hcpId', 'roleId', 'tid']) {
        const val = String(savedCtx[key] ?? '');
        if (!ctx[key] && DIGIT_PARAM_RE.test(val)) ctx[key] = val;
      }
      for (const tpl of Array.isArray(parsed.pre) ? parsed.pre : []) {
        if (preSyncTemplates.size >= MAX_PRE_SYNC_TEMPLATES) break;
        const ok = validateStoredTemplate('pre', tpl);
        if (ok) preSyncTemplates.add(ok.template);
      }
      for (const [key, bucket] of Object.entries(tabBuckets)) {
        for (const tpl of Array.isArray(parsed[key]) ? parsed[key] : []) {
          if (bucket.map.size >= bucket.limit) break;
          const ok = validateStoredTemplate(key, tpl);
          if (ok && !bucket.map.has(ok.pathKey)) bucket.map.set(ok.pathKey, ok.template);
        }
      }
      for (const [prop, kind] of [['worklistMedical', 'medical'], ['worklistNursing', 'nursing']]) {
        const mapRef = worklistBuckets[kind].map;
        for (const rawUrl of Array.isArray(parsed[prop]) ? parsed[prop] : []) {
          if (mapRef.size >= MAX_WORKLIST_TEMPLATES) break;
          const ok = validateStoredWorklistUrl(kind, rawUrl);
          if (ok && !mapRef.has(ok.pathKey)) mapRef.set(ok.pathKey, ok.url);
        }
      }
      restoredScope = scope;
      return true;
    };

    const resetSession = () => {
      ctx.facId = ctx.hcpId = ctx.roleId = ctx.tid = '';
      preSyncTemplates.clear();
      for (const bucket of [...Object.values(tabBuckets), ...Object.values(worklistBuckets)]) {
        bucket.map.clear(); bucket.lastEnc = ''; bucket.lastAt = 0;
      }
      currentScope = restoredScope = activeEncId = syncCompletedForEnc = lastRouteKey = '';
      pendingTabEnc = pendingTabKind = '';
      preStamp.lastEnc = ''; preStamp.lastAt = 0;
      clearStorage();
    };

    const ensureScopeHydrated = scope => {
      if (!scope) return;
      if (currentScope && currentScope !== scope) resetSession();
      currentScope = scope;
      restoreFromStorage(scope);
    };
    try { if (AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) clearStorage(); } catch { /* ignore */ }
    const emitHint = payload => { if (typeof postMessage === 'function') { try { postMessage(payload); } catch { /* never break fetch */ } } };
    const currentRouteEncId = () => { try { return String(eloisaMap?.positiveEpisodeOf?.(getLocation()) || ''); } catch { return ''; } };
    const isActiveChart = encId => POSITIVE_ID_RE.test(String(encId || '')) && (currentRouteEncId() === encId || activeEncId === encId);

    const harvestContext = url => {
      if (!url || url.hostname !== BACK_HOST) return false;
      const sp = url.searchParams;
      const pick = (...names) => {
        for (const name of names) {
          const val = sp.get(name);
          if (val && DIGIT_PARAM_RE.test(val)) return val;
        }
        return '';
      };
      let changed = false;
      const updates = [
        ['facId', pick('facilityId', 'fac_id')],
        ['hcpId', pick('healthCarePractitionerId', 'hcpId', 'hcpIdOrigin')],
        ['roleId', pick('healthCarePractitionerRoleId', 'healthCarePratitionerRole')],
        ['tid', pick('healthCarePractitionerTid', 'tid')],
      ];
      for (const [key, val] of updates) {
        if (val && ctx[key] !== val) { ctx[key] = val; changed = true; }
      }
      return changed;
    };

    const rememberTemplate = (url, encId) => {
      const learned = extractTemplate(url, encId);
      if (!learned) return false;
      if (learned.bucket === 'pre') {
        if (preSyncTemplates.has(learned.template) || preSyncTemplates.size >= MAX_PRE_SYNC_TEMPLATES) return false;
        preSyncTemplates.add(learned.template);
        return true;
      }
      const bucket = tabBuckets[learned.bucket];
      if (!bucket || bucket.map.get(learned.pathKey) === learned.template) return false;
      if (bucket.map.has(learned.pathKey) || bucket.map.size < bucket.limit) {
        bucket.map.set(learned.pathKey, learned.template);
        return true;
      }
      return false;
    };

    const rememberWorklist = url => {
      const hit = extractWorklistTemplate(url, getLocation()?.pathname);
      if (!hit) return false;
      const mapRef = worklistBuckets[hit.kind].map;
      if (hit.kind === 'medical') {
        if (mapRef.size === 1 && mapRef.get(hit.pathKey) === hit.url) return false;
        mapRef.clear();
        mapRef.set(hit.pathKey, hit.url);
        return true;
      }
      if (mapRef.get(hit.pathKey) === hit.url) return false;
      if (mapRef.has(hit.pathKey) || mapRef.size < MAX_WORKLIST_TEMPLATES) { mapRef.set(hit.pathKey, hit.url); return true; }
      return false;
    };

    const runDedupeWarm = (stamp, encId, urls, opts) => {
      const ts = now();
      if (stamp.lastEnc === encId && ts - stamp.lastAt < DEDUPE_TRIGGER_MS) return 0;
      let launched = 0;
      for (const url of urls) if (optimizer.warm(url, opts)) launched += 1;
      if (launched > 0) { stamp.lastEnc = encId; stamp.lastAt = ts; }
      return launched;
    };
    const canWarmEnc = encId => POSITIVE_ID_RE.test(String(encId || '')) && Boolean(optimizer?.stats?.().enabled);
    const warmPreSync = (encId, { includeHeader = true, speculative = false } = {}) => {
      if (!canWarmEnc(encId)) return 0;
      if (speculative) {
        // Keep active chart reads intact; clear only unrelated speculative pre-warms.
        optimizer.clearWarm(encId, { speculativeOnly: true });
      } else if (activeEncId !== encId) {
        activeEncId = encId; syncCompletedForEnc = '';
        optimizer.clearWarm(encId);
        optimizer.armSyncGate?.(encId);
      }
      const urls = new Set();
      if (includeHeader) urls.add(`${BACK_ORIGIN}/api/encounter/patientHeaderData/${encId}/false`);
      urls.add(`${BACK_ORIGIN}/api/encounter/dischargeStatus/${encId}`);
      if (ctx.tid) urls.add(`${BACK_ORIGIN}/api/encounter/${encId}/isolationEncounter/${ctx.tid}/getAll`);
      for (const tpl of preSyncTemplates) urls.add(materialize(tpl, encId));
      return runDedupeWarm(preStamp, encId, urls, { tag: encId, speculative });
    };

    // Speculative post-sync entrySummary/* warming retired in DEC-218; React fetches Resumen cards directly.
    const warmPostSync = () => 0;

    const alignCarePlanUrl = url => {
      const hours = globalThis.HhrPlanPageSize?.chosen?.();
      if (!hours) return url;
      try {
        const parsed = new URL(url);
        if (parsed.searchParams.has('limit')) {
          parsed.searchParams.set('limit', String(hours));
          return parsed.toString();
        }
      } catch { /* keep template URL */ }
      return url;
    };
    const warmBucket = (encId, name, fallbackUrls = null) => {
      const bucket = tabBuckets[name];
      if (!bucket || !canWarmEnc(encId)) return 0;
      const rawUrls = bucket.map.size ? [...bucket.map.values()].map(tpl => materialize(tpl, encId)) : fallbackUrls;
      const urls = name === 'carePlan' && rawUrls ? rawUrls.map(alignCarePlanUrl) : rawUrls;
      return urls?.length ? runDedupeWarm(bucket, encId, urls, { tag: encId }) : 0;
    };
    const warmCarePlan = encId => warmBucket(encId, 'carePlan');
    const warmAntecedents = encId => warmBucket(encId, 'antecedents');
    const warmCareExecute = encId => warmBucket(encId, 'careExecute');
    const warmHistory = encId => warmBucket(encId, 'history', [
      `${BACK_ORIGIN}/api/encounter/RolesHistoryEntry/${encId}/7`,
      `${BACK_ORIGIN}/api/encounter/categoryEntryListHistory/${encId}/7`,
    ]);

    const setPendingTab = (encId, tabKind) => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !tabKind) { pendingTabEnc = pendingTabKind = ''; return; }
      pendingTabEnc = String(encId);
      pendingTabKind = String(tabKind);
    };
    const warmPendingTab = encId => {
      if (!pendingTabEnc || pendingTabEnc !== encId || !pendingTabKind) return 0;
      const kind = pendingTabKind;
      pendingTabEnc = pendingTabKind = '';
      return kind === 'carePlan' ? warmCarePlan(encId)
        : kind === 'history' ? warmHistory(encId)
        : kind === 'antecedents' ? warmAntecedents(encId)
        : kind === 'careExecute' ? warmCareExecute(encId) : 0;
    };
    const warmWorklist = (kind, { speculative = false } = {}) => {
      const bucket = worklistBuckets[kind];
      if (!bucket || !bucket.map.size || !optimizer?.stats?.().enabled) return 0;
      const tag = 'worklist:' + kind;
      if (speculative) optimizer.clearWarm(tag, { speculativeOnly: true });
      return runDedupeWarm(bucket, kind, bucket.map.values(), { tag, speculative });
    };

    const publishHeaderHint = (encId, event) => {
      if (typeof postMessage !== 'function') return;
      const deliver = text => {
        const hint = extractHeaderHint(encId, text);
        if (hint) emitHint({ type: HEADER_HINT_TYPE, ...hint });
      };
      if (typeof event.bodyText === 'string') {
        deliver(event.bodyText);
      } else if (typeof event.readText === 'function') {
        Promise.resolve(event.readText()).then(deliver).catch(() => {});
      }
    };

    const onRouteChange = place => {
      const target = place ?? getLocation();
      const nextEnc = String(eloisaMap?.positiveEpisodeOf?.(target) || '');
      if (nextEnc) {
        lastRouteKey = 'chart:' + nextEnc;
        warmPreSync(nextEnc, { includeHeader: true });
        return;
      }
      const listKind = worklistKindOf(target, eloisaMap);
      if (listKind) {
        const nextKey = 'worklist:' + listKind;
        const enteredList = lastRouteKey !== nextKey;
        lastRouteKey = nextKey;
        activeEncId = syncCompletedForEnc = '';
        if (enteredList) { optimizer.clearWarm(nextKey); warmWorklist(listKind); }
      } else {
        const prev = lastRouteKey;
        lastRouteKey = '';
        if (activeEncId || prev.startsWith('worklist:')) {
          activeEncId = syncCompletedForEnc = '';
          optimizer.clearWarm();
        }
      }
    };

    const unsubscribe = optimizer.onRequestEvent(event => {
      if (!event) return;
      if (event.phase === 'clear') {
        resetSession();
        return;
      }
      if (event.phase === 'session') {
        ensureScopeHydrated(String(event.scope || optimizer?.authScope?.() || ''));
        let changed = false;
        for (const [key, val] of [['facId', event.facId], ['hcpId', event.hcpId], ['roleId', event.roleId]]) {
          const text = String(val ?? '');
          if (DIGIT_PARAM_RE.test(text) && ctx[key] !== text) {
            ctx[key] = text;
            changed = true;
          }
        }
        if (changed) persistToStorage();
        const routeEnc = currentRouteEncId();
        if (routeEnc) warmPreSync(routeEnc, { includeHeader: true });
        else {
          const listKind = worklistKindOf(getLocation(), eloisaMap);
          if (listKind) warmWorklist(listKind);
        }
        return;
      }
      const url = event.url;
      if (!url || url.hostname !== BACK_HOST) return;
      ensureScopeHydrated(String(optimizer?.authScope?.() || ''));
      if (harvestContext(url)) persistToStorage();

      if (event.phase === 'start') {
        const headerMatch = HEADER_PATH_RE.exec(url.pathname);
        if (headerMatch) {
          const encId = headerMatch[1];
          // Only warm the chart actually being opened; ignore background census sweeps on the worklist.
          if (isActiveChart(encId)) warmPreSync(encId, { includeHeader: false });
        }
        return;
      }

      if (event.phase === 'ok') {
        const headerOk = HEADER_PATH_RE.exec(url.pathname);
        if (headerOk && isActiveChart(headerOk[1])) {
          publishHeaderHint(headerOk[1], event);
        }
        const syncMatch = SYNC_PATH_RE.exec(url.pathname);
        if (syncMatch) {
          const encId = syncMatch[1];
          if (isActiveChart(encId)) {
            activeEncId = encId;
            syncCompletedForEnc = encId;
            warmPendingTab(encId);
            emitHint({ type: SYNC_OK_TYPE, encId });
          }
          return;
        }
        const encId = currentRouteEncId() || activeEncId;
        if (encId && isActiveChart(encId)) {
          if (rememberTemplate(url, encId)) persistToStorage();
        } else if (rememberWorklist(url)) {
          persistToStorage();
        }
      }
    });

    const stats = () => Object.freeze({
      hasContext: Boolean(ctx.facId && ctx.hcpId && ctx.roleId),
      preTemplates: preSyncTemplates.size,
      postTemplates: 0,
      carePlanTemplates: tabBuckets.carePlan.map.size,
      historyTemplates: tabBuckets.history.map.size,
      worklistMedicalTemplates: worklistBuckets.medical.map.size,
      worklistNursingTemplates: worklistBuckets.nursing.map.size,
      active: Boolean(activeEncId),
    });

    return Object.freeze({
      warmPreSync, warmPostSync, warmCarePlan, warmHistory, warmAntecedents, warmCareExecute, warmWorklist,
      setPendingTab, isSyncComplete: encId => Boolean(encId && syncCompletedForEnc === String(encId)),
      onRouteChange, reset: resetSession, flushPersist: () => { if (persistTimer) persistNow(); },
      stop: () => { cancelPersist(); unsubscribe(); }, stats,
    });
  }

  let activeController = null;
  const page = globalThis.window;
  const optimizer = globalThis.HhrEloisaNetOptimizer;
  const eloisaMap = globalThis.HhrEloisaMap;
  const isPageOff = () => (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage
    ? globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage(page?.localStorage)
    : (() => {
        try {
          if (page?.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
          const c = page?.localStorage?.getItem('hhr-ficha-theme-cache-v1');
          return c !== 'compact' && c !== 'balanced' && c !== 'reading';
        } catch { return true; }
      })());

  const activateWarmup = () => {
    if (activeController || isPageOff() || !page || !optimizer || !eloisaMap || String(page.location?.hostname || '') !== FRONT_HOST) return;
    activeController = createWarmup({
      optimizer,
      eloisaMap,
      getLocation: () => page.location,
      postMessage: payload => page.postMessage(payload, page.location.origin),
      sessionStorageRef: (() => { try { return page.sessionStorage; } catch { return null; } })(),
      persistDebounceMs: 350,
    });
    page.addEventListener('pagehide', () => activeController?.flushPersist?.(), { passive: true });

    const TAB_SPECS = [
      [CARE_EXECUTE_TAB_SELECTOR, 'ejecucion de cuidados', 'warmCareExecute'],
      [CARE_PLAN_TAB_SELECTOR, 'plan de tratamiento', 'warmCarePlan'],
      [HISTORY_TAB_SELECTOR, 'historial', 'warmHistory'],
      [ANTECEDENTS_TAB_SELECTOR, 'antecedentes', 'warmAntecedents'],
    ];
    const matchSecondaryTab = target => {
      if (!target || typeof target.closest !== 'function') return null;
      for (const [sel, _label, kind] of TAB_SPECS) {
        const tab = target.closest(sel);
        if (tab) return tab.getAttribute('aria-selected') === 'true' ? null : { tab, kind };
      }
      const roleTab = target.closest('[role="tab"]');
      if (!roleTab || roleTab.getAttribute('aria-selected') === 'true') return null;
      const text = globalThis.HhrSharedUtils.plain(roleTab.textContent || '');
      const spec = TAB_SPECS.find(([, label]) => label === text);
      return spec ? { tab: roleTab, kind: spec[2] } : null;
    };
    const triggerTabWarm = kind => {
      const encId = eloisaMap.positiveEpisodeOf(page.location);
      if (!encId) return;
      if (activeController.isSyncComplete?.(encId)) activeController[kind]?.(encId);
      else activeController.setPendingTab?.(encId, kind.replace(/^warm/, '').replace(/^./, c => c.toLowerCase()));
    };

    // Warm on primary pointerdown, gentle hover or keyboard focus of chart/worklist links and secondary tabs.
    let hoverTimer = 0;
    let hoveredNode = null;
    const cancelHoverWarm = () => {
      if (hoverTimer) { page.clearTimeout(hoverTimer); hoverTimer = 0; }
      hoveredNode = null;
    };
    const matchLinkWarm = (target, speculative) => {
      const link = target?.closest?.('a[href]');
      if (!link) return null;
      const href = link.getAttribute('href') || '';
      const dest = eloisaMap.chartDestination(href);
      if (dest?.[2]) return { node: link, run: () => {
        activeController.warmPreSync(dest[2], { includeHeader: true, speculative });
      } };
      const listKind = worklistKindOf(href, eloisaMap);
      if (listKind) return { node: link, run: () => activeController.warmWorklist(listKind, { speculative }) };
      return null;
    };
    const scheduleHoverOrFocus = (target, linkDelayMs, allowTab) => {
      const linkHit = matchLinkWarm(target, true);
      const tabHit = !linkHit && allowTab ? matchSecondaryTab(target) : null;
      const node = linkHit?.node || tabHit?.tab || null;
      if (!node) { if (allowTab) cancelHoverWarm(); return; }
      if (node === hoveredNode) return;
      cancelHoverWarm();
      hoveredNode = node;
      const delay = linkHit ? linkDelayMs : TAB_HOVER_DEBOUNCE_MS;
      hoverTimer = page.setTimeout(() => {
        hoverTimer = 0;
        if (hoveredNode !== node || !node.isConnected) return;
        if (linkHit) linkHit.run();
        else if (tabHit && node.getAttribute('aria-selected') !== 'true') triggerTabWarm(tabHit.kind);
      }, delay);
    };
    let modeOff = false;
    const isWarmEnabled = () => !modeOff && (
      typeof optimizer?.isEnabled === 'function' ? optimizer.isEnabled() : Boolean(optimizer?.stats?.().enabled)
    );
    page.document?.addEventListener('pointerdown', event => {
      try {
        cancelHoverWarm();
        if (!isWarmEnabled()) return;
        if (event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const linkHit = matchLinkWarm(event.target, false);
        if (linkHit) { linkHit.run(); return; }
        const matched = matchSecondaryTab(event.target);
        if (matched) triggerTabWarm(matched.kind);
      } catch { /* never interfere with native pointer events */ }
    }, { capture: true, passive: true });

    page.document?.addEventListener('pointerover', event => {
      try {
        if (!isWarmEnabled() || event?.pointerType === 'touch') return;
        scheduleHoverOrFocus(event?.target, LINK_HOVER_DEBOUNCE_MS, true);
      } catch { /* ignore */ }
    }, { capture: true, passive: true });
    page.document?.addEventListener('pointerout', event => {
      if (hoveredNode && !hoveredNode.contains(event?.relatedTarget)) cancelHoverWarm();
    }, { capture: true, passive: true });
    page.document?.addEventListener('focusin', event => {
      try {
        if (!isWarmEnabled()) return;
        scheduleHoverOrFocus(event?.target, LINK_FOCUS_DEBOUNCE_MS, false);
      } catch { /* ignore */ }
    }, { capture: true, passive: true });

    // Allow ISOLATED-world navigation aids (bedside prev/next switcher) to hint warm-ups and navigate via SPA router.
    page.addEventListener('message', event => {
      if (event.source !== page || event.origin !== page.location.origin) return;
      const data = event.data;
      if (!data) return;
      if (data.type === 'HHR_ORIGINAL_MODE_CHANGED') {
        modeOff = data.off === true;
        if (modeOff) {
          cancelHoverWarm();
          activeController?.reset?.();
        }
        return;
      }
      if (data.type === WARMUP_ENCOUNTER_TYPE) {
        if (!isWarmEnabled()) return;
        const encId = String(data.encId || '');
        if (POSITIVE_ID_RE.test(encId)) {
          activeController.warmPreSync(encId, { includeHeader: true, speculative: data.speculative !== false });
        }
        return;
      }
      if (data.type === SPA_NAVIGATE_TYPE && typeof data.reqId === 'string') {
        const enabled = Boolean(optimizer?.stats?.().enabled);
        const tabSpec = typeof data.tab === 'string' && data.tab
          ? TAB_SPECS.find(([, label]) => label === data.tab) : null;
        const tabKey = tabSpec ? tabSpec[2].replace(/^warm/, '').replace(/^./, c => c.toLowerCase()) : '';
        const result = enabled
          ? attemptSpaNavigate({
              href: data.href, eloisaMap, router: findNextRouter(page), locationObj: page.location,
              onWarm: encId => {
                if (tabKey) activeController.setPendingTab(encId, tabKey);
                activeController.warmPreSync(encId, { includeHeader: true });
              },
              onWarmWorklist: listKind => activeController.warmWorklist(listKind),
            })
          : { handled: false };
        try {
          page.postMessage({ type: SPA_NAVIGATE_ACK_TYPE, reqId: data.reqId, handled: Boolean(result.handled) }, page.location.origin);
        } catch { /* ignore */ }
      }
    });
    const hist = page.history;
    const onHistoryUrl = url => {
      try { if (optimizer?.stats?.().enabled) activeController.onRouteChange(url ? String(url) : page.location); } catch { /* ignore */ }
    };
    if (hist && typeof hist.pushState === 'function' && typeof hist.replaceState === 'function') {
      if (typeof hist.pushState.__hhrAddBeforeDispatch === 'function') {
        hist.pushState.__hhrAddBeforeDispatch(onHistoryUrl);
      } else {
        for (const method of ['pushState', 'replaceState']) {
          const orig = hist[method];
          hist[method] = function (_state, _title, url) {
            const r = orig.apply(this, arguments);
            onHistoryUrl(url);
            return r;
          };
        }
      }
    }
    page.addEventListener('popstate', () => {
      try { if (optimizer?.stats?.().enabled) activeController.onRouteChange(page.location); } catch { /* ignore */ }
    }, { passive: true });
  };
  if (!isPageOff()) {
    activateWarmup();
  } else if (page?.addEventListener && String(page.location?.hostname || '') === FRONT_HOST) {
    const onEarlyEnable = event => {
      if (event.source === page && event.origin === page.location.origin &&
          event.data?.type === 'HHR_ORIGINAL_MODE_CHANGED' && event.data.off === false) {
        page.removeEventListener('message', onEarlyEnable);
        activateWarmup();
      }
    };
    page.addEventListener('message', onEarlyEnable);
  }
  globalThis.HhrEloisaChartWarmup = Object.freeze({
    extractTemplate, extractWorklistTemplate, extractHeaderHint, findNextRouter, attemptSpaNavigate, createWarmup,
    stats: () => activeController ? activeController.stats() : Object.freeze({
      hasContext: false, preTemplates: 0, postTemplates: 0, carePlanTemplates: 0, historyTemplates: 0,
      worklistMedicalTemplates: 0, worklistNursingTemplates: 0, active: false,
    }),
  });
})();
