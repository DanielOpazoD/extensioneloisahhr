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

  const BACK_ORIGIN = 'https://fichamedicoback.rayensalud.cl';
  const BACK_HOST = 'fichamedicoback.rayensalud.cl';
  const FRONT_HOST = 'fichamedico.rayensalud.cl';
  const MAX_POST_SYNC_TEMPLATES = 32;
  const MAX_PRE_SYNC_TEMPLATES = 8;
  const MAX_CARE_PLAN_TEMPLATES = 8;
  const DEDUPE_TRIGGER_MS = 4_000;

  const POSITIVE_ID_RE = /^[1-9]\d{0,15}$/;
  const DIGIT_PARAM_RE = /^\d{1,12}$/;
  const HEADER_PATH_RE = /^\/api\/encounter\/patientHeaderData\/([1-9]\d{0,15})\/false$/i;
  const SYNC_PATH_RE = /^\/api\/encounter\/sync\/([1-9]\d{0,15})$/i;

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
  const MAX_WORKLIST_TEMPLATES = 6;
  const LINK_HOVER_DEBOUNCE_MS = 90;
  const LINK_FOCUS_DEBOUNCE_MS = 120;

  const CARE_EXECUTE_TAB_SELECTOR = '[data-testid="encounter-event-tab-care-plan-execute"], #encounter-event-tab-care-plan-execute';
  const CARE_PLAN_TAB_SELECTOR = '[data-testid="encounter-event-tab-care-plan"], #encounter-event-tab-care-plan, [role="tab"][id*="care-plan"]';
  const HISTORY_TAB_SELECTOR = '[data-testid="encounter-event-tab-history"], #encounter-event-tab-history';
  const ANTECEDENTS_TAB_SELECTOR = '[data-testid="encounter-event-tab-antecedents"], #encounter-event-tab-antecedents';
  const SAFE_TEMPLATE_QUERY_KEYS = new Set([
    'encId', 'facId', 'facilityId', 'hcpId', 'healthCarePractitionerId',
    'roleId', 'healthCarePractitionerRoleId', 'healthCarePractitionerTid',
    'isSuspended', 'days', 'limit', 'page', 'pageSize', 'size', 'status', 'type', 'active',
  ]);
  const TAB_HOVER_DEBOUNCE_MS = 80;
  const MAX_HISTORY_TEMPLATES = 6;
  const MAX_EXTRA_TAB_TEMPLATES = 8;
  const STORAGE_KEY = 'hhr-eloisa-warmup-v1';
  const STORAGE_TTL_MS = 4 * 60 * 60 * 1000;
  const AUTH_ROUTE_RE = /^\/auth(?:\/|$)/i;
  const HEADER_HINT_TYPE = 'HHR_PATIENT_HEADER_HINT';
  const SYNC_OK_TYPE = 'HHR_ENCOUNTER_SYNC_OK';
  const WARMUP_ENCOUNTER_TYPE = 'HHR_WARMUP_ENCOUNTER';
  const SPA_NAVIGATE_TYPE = 'HHR_SPA_NAVIGATE';
  const SPA_NAVIGATE_ACK_TYPE = 'HHR_SPA_NAVIGATE_ACK';

  /** Converts a concrete episode URL into an `{encId}` template if it matches an allowlisted read-only route. */
  function extractTemplate(url, encId) {
    if (!url || url.hostname !== BACK_HOST || !POSITIVE_ID_RE.test(String(encId || ''))) return null;
    const sp = url.searchParams;
    if (sp.has('dateTimeFrom') || sp.has('dateTimeTo')) return null;

    let replaced = false;
    const segments = url.pathname.split('/').map(seg => {
      if (seg === encId) { replaced = true; return '{encId}'; }
      return seg;
    });
    const pathTemplate = segments.join('/');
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

  const materialize = (template, encId) => template.replace(/\{encId\}/g, encId);

  /** High-impact post-sync seed list used only on the very first chart before live templates are learned. */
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
    if (!url || url.hostname !== BACK_HOST) return null;
    if (!WORKLIST_GET_PATTERNS.some(re => re.test(url.pathname))) return null;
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
    const fullUrl = BACK_ORIGIN + url.pathname + (queryParts.length ? '?' + queryParts.join('&') : '');
    return { kind, pathKey, url: fullUrl };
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

  /** Creates an isolated chart warm-up controller attached to an optimizer instance. */
  function createWarmup({
    optimizer, eloisaMap, getLocation = () => globalThis.location, now = () => Date.now(),
    postMessage = null, sessionStorageRef = null, persistDebounceMs = 0,
  }) {
    const ctx = { facId: '', hcpId: '', roleId: '', tid: '' };
    const preSyncTemplates = new Set();
    const postSyncByRole = { medical: new Set(), nursing: new Set() };
    const postSetFor = nursing => postSyncByRole[nursing ? 'nursing' : 'medical'];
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
    const preStamp = { lastEnc: '', lastAt: 0 }, postStamp = { lastEnc: '', lastAt: 0 };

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
          pre: [...preSyncTemplates], post: [...postSyncByRole.medical], postNursing: [...postSyncByRole.nursing],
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
      for (const [prop, bucketKey, setRef, max] of [
        ['pre', 'pre', preSyncTemplates, MAX_PRE_SYNC_TEMPLATES],
        ['post', 'post', postSyncByRole.medical, MAX_POST_SYNC_TEMPLATES],
        ['postNursing', 'post', postSyncByRole.nursing, MAX_POST_SYNC_TEMPLATES],
      ]) {
        for (const tpl of Array.isArray(parsed[prop]) ? parsed[prop] : []) {
          if (setRef.size >= max) break;
          const ok = validateStoredTemplate(bucketKey, tpl);
          if (ok) setRef.add(ok.template);
        }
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
      preSyncTemplates.clear(); postSyncByRole.medical.clear(); postSyncByRole.nursing.clear();
      for (const bucket of [...Object.values(tabBuckets), ...Object.values(worklistBuckets)]) {
        bucket.map.clear(); bucket.lastEnc = ''; bucket.lastAt = 0;
      }
      currentScope = restoredScope = activeEncId = syncCompletedForEnc = lastRouteKey = '';
      pendingTabEnc = pendingTabKind = '';
      preStamp.lastEnc = postStamp.lastEnc = ''; preStamp.lastAt = postStamp.lastAt = 0;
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
      if (learned.bucket === 'post') {
        const postSet = postSetFor(Boolean(eloisaMap?.isNursingFicha?.(getLocation())));
        if (syncCompletedForEnc !== encId || postSet.has(learned.template) || postSet.size >= MAX_POST_SYNC_TEMPLATES) return false;
        postSet.add(learned.template);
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
      }
      const urls = new Set();
      if (includeHeader) urls.add(`${BACK_ORIGIN}/api/encounter/patientHeaderData/${encId}/false`);
      urls.add(`${BACK_ORIGIN}/api/encounter/dischargeStatus/${encId}`);
      if (ctx.tid) urls.add(`${BACK_ORIGIN}/api/encounter/${encId}/isolationEncounter/${ctx.tid}/getAll`);
      for (const tpl of preSyncTemplates) urls.add(materialize(tpl, encId));
      return runDedupeWarm(preStamp, encId, urls, { tag: encId, speculative });
    };

    const warmPostSync = encId => {
      if (!canWarmEnc(encId)) return 0;
      const isNursing = Boolean(eloisaMap?.isNursingFicha?.(getLocation()));
      const postSet = postSetFor(isNursing);
      const urls = postSet.size > 0 ? [...postSet].map(tpl => materialize(tpl, encId)) : buildPostSyncSeed(encId, ctx, isNursing);
      return runDedupeWarm(postStamp, encId, urls, { tag: encId });
    };

    const warmBucket = (encId, name, fallbackUrls = null) => {
      const bucket = tabBuckets[name];
      if (!bucket || !canWarmEnc(encId)) return 0;
      const urls = bucket.map.size ? [...bucket.map.values()].map(tpl => materialize(tpl, encId)) : fallbackUrls;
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
        if (lastRouteKey !== 'chart:' + nextEnc) optimizer.armSyncGate?.(nextEnc);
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
            warmPostSync(encId);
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
      postTemplates: postSyncByRole.medical.size + postSyncByRole.nursing.size,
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

  /** Resolves Next.js Pages Router (`window.next.router`) or App Router (`AppRouterContext` fiber value, DEC-154). */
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

  /** Routes an allowlisted chart path through Eloísa's Next.js SPA router so in-memory warm-ups survive (DEC-096). */
  function attemptSpaNavigate({ href, eloisaMap: mapRef, router, locationObj, onWarm } = {}) {
    const cleanHref = typeof href === 'string' ? href.trim() : '';
    const dest = mapRef?.chartDestination?.(cleanHref);
    if (!dest?.[2]) return { handled: false, encId: '' };
    const encId = String(dest[2]);
    if (typeof onWarm === 'function') {
      try { onWarm(encId); } catch { /* ignore */ }
    }
    if (typeof router?.push !== 'function') return { handled: false, encId };
    try {
      const pushed = router.push(cleanHref);
      if (pushed && typeof pushed.then === 'function') {
        pushed
          .then(ok => { if (ok === false) locationObj?.assign?.(cleanHref); })
          .catch(() => { locationObj?.assign?.(cleanHref); });
      }
      return { handled: true, encId };
    } catch {
      return { handled: false, encId };
    }
  }

  let activeController = null;
  const page = globalThis.window;
  const optimizer = globalThis.HhrEloisaNetOptimizer;
  const eloisaMap = globalThis.HhrEloisaMap;
  let originalOff = false;
  try { originalOff = page?.localStorage?.getItem('hhr-eloisa-original') === '1'; } catch { originalOff = false; }

  if (!originalOff && page && optimizer && eloisaMap && String(page.location?.hostname || '') === FRONT_HOST) {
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
        if (!speculative) optimizer.armSyncGate?.(dest[2]);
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
    page.document?.addEventListener('pointerdown', event => {
      try {
        cancelHoverWarm();
        if (event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const linkHit = matchLinkWarm(event.target, false);
        if (linkHit) { linkHit.run(); return; }
        const matched = matchSecondaryTab(event.target);
        if (matched) triggerTabWarm(matched.kind);
      } catch { /* never interfere with native pointer events */ }
    }, { capture: true, passive: true });

    page.document?.addEventListener('pointerover', event => {
      try {
        if (event?.pointerType === 'touch') return;
        scheduleHoverOrFocus(event?.target, LINK_HOVER_DEBOUNCE_MS, true);
      } catch { /* ignore */ }
    }, { capture: true, passive: true });
    page.document?.addEventListener('pointerout', event => {
      if (hoveredNode && !hoveredNode.contains(event?.relatedTarget)) cancelHoverWarm();
    }, { capture: true, passive: true });
    page.document?.addEventListener('focusin', event => {
      try { scheduleHoverOrFocus(event?.target, LINK_FOCUS_DEBOUNCE_MS, false); } catch { /* ignore */ }
    }, { capture: true, passive: true });

    // Allow ISOLATED-world navigation aids (bedside prev/next switcher) to hint warm-ups and navigate via SPA router.
    page.addEventListener('message', event => {
      if (event.source !== page || event.origin !== page.location.origin) return;
      const data = event.data;
      if (!data) return;
      if (data.type === WARMUP_ENCOUNTER_TYPE) {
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
                optimizer.armSyncGate?.(encId);
                if (tabKey) activeController.setPendingTab(encId, tabKey);
                activeController.warmPreSync(encId, { includeHeader: true });
              },
            })
          : { handled: false };
        try {
          page.postMessage({ type: SPA_NAVIGATE_ACK_TYPE, reqId: data.reqId, handled: Boolean(result.handled) }, page.location.origin);
        } catch { /* ignore */ }
      }
    });
    const hist = page.history;
    if (hist && typeof hist.pushState === 'function' && typeof hist.replaceState === 'function') {
      for (const method of ['pushState', 'replaceState']) {
        const orig = hist[method];
        hist[method] = function (_state, _title, url) {
          const r = orig.apply(this, arguments);
          try { activeController.onRouteChange(url ? String(url) : page.location); } catch { /* ignore */ }
          return r;
        };
      }
    }
    page.addEventListener('popstate', () => { try { activeController.onRouteChange(page.location); } catch { /* ignore */ } }, { passive: true });
  }
  globalThis.HhrEloisaChartWarmup = Object.freeze({
    extractTemplate, extractWorklistTemplate, extractHeaderHint, buildPostSyncSeed, findNextRouter, attemptSpaNavigate, createWarmup,
    stats: () => activeController ? activeController.stats() : Object.freeze({
      hasContext: false, preTemplates: 0, postTemplates: 0, carePlanTemplates: 0, historyTemplates: 0,
      worklistMedicalTemplates: 0, worklistNursingTemplates: 0, active: false,
    }),
  });
})();
