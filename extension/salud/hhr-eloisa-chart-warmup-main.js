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

  const PRE_SYNC_TEMPLATE_PATTERNS = Object.freeze([
    /^\/api\/encounter\/dischargeStatus\/\{encId\}$/i,
    /^\/api\/encounter\/\{encId\}\/isolationEncounter\/\d+\/getAll$/i,
  ]);

  const POST_SYNC_TEMPLATE_PATTERNS = Object.freeze([
    /^\/api\/encounter\/entrySummary\/[a-zA-Z]+\/\{encId\}(?:\/[a-zA-Z0-9_]+)*$/i,
    /^\/api\/encounter\/\{encId\}\/encounterEvent\/(?:unsigned\/\d+\/\d+|\d+\/getFinishRegister)$/i,
    /^\/api\/encounter\/lastEncounterEvent\/\{encId\}$/i,
    /^\/api\/encounter\/hospitalAdmissionOrder\/getEstimatedDischarge\/\{encId\}$/i,
    /^\/api\/facility\/\d+\/patient\/getPatientMedicalProblem$/i,
  ]);

  const CARE_PLAN_TEMPLATE_PATTERNS = Object.freeze([
    /^\/api\/carePlan(?:Medication|Procedure|AssignedCare|FreeIndication)\/\{encId\}(?:\/\d+)*$/i,
  ]);

  const HISTORY_TEMPLATE_PATTERNS = Object.freeze([
    /^\/api\/encounter\/\{encId\}\/getPatientEncounterHistoryReportServer\/[^/?#]+(?:\/[^/?#]+)*$/i,
    /^\/api\/encounter\/(?:RolesHistoryEntry|categoryEntryListHistory)\/\{encId\}(?:\/\d+)*$/i,
  ]);

  const ANTECEDENTS_TEMPLATE_PATTERNS = Object.freeze([
    /^\/api\/encounter\/(?:antecedent|patientAntecedent|allergy|medicalHistory|personalHistory)[a-zA-Z]*\/\{encId\}(?:\/\d+)*$/i,
    /^\/api\/facility\/\d+\/patient\/(?:getPatientAntecedent|getPatientMedicalHistory|getAntecedent)[a-zA-Z]*$/i,
  ]);

  const CARE_EXECUTE_TEMPLATE_PATTERNS = Object.freeze([
    /^\/api\/carePlan(?:Execute|Execution|AssignedCareExecute|MedicationExecute)[a-zA-Z]*\/\{encId\}(?:\/\d+)*$/i,
  ]);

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

    if (PRE_SYNC_TEMPLATE_PATTERNS.some(re => re.test(pathTemplate))) {
      return { bucket: 'pre', template: fullTemplate };
    }
    if (POST_SYNC_TEMPLATE_PATTERNS.some(re => re.test(pathTemplate))) {
      return { bucket: 'post', template: fullTemplate };
    }
    if (CARE_PLAN_TEMPLATE_PATTERNS.some(re => re.test(pathTemplate))) {
      return { bucket: 'carePlan', pathKey: pathTemplate, template: fullTemplate };
    }
    if (HISTORY_TEMPLATE_PATTERNS.some(re => re.test(pathTemplate))) {
      return { bucket: 'history', pathKey: pathTemplate, template: fullTemplate };
    }
    if (ANTECEDENTS_TEMPLATE_PATTERNS.some(re => re.test(pathTemplate))) {
      return { bucket: 'antecedents', pathKey: pathTemplate, template: fullTemplate };
    }
    if (CARE_EXECUTE_TEMPLATE_PATTERNS.some(re => re.test(pathTemplate))) {
      return { bucket: 'careExecute', pathKey: pathTemplate, template: fullTemplate };
    }
    return null;
  }

  function materialize(template, encId) {
    return template.replace(/\{encId\}/g, encId);
  }

  /** High-impact post-sync seed list used only on the very first chart before live templates are learned. */
  function buildPostSyncSeed(encId, ctx, isNursing) {
    const urls = [
      `${BACK_ORIGIN}/api/encounter/lastEncounterEvent/${encId}`,
      `${BACK_ORIGIN}/api/encounter/hospitalAdmissionOrder/getEstimatedDischarge/${encId}`,
    ];
    if (ctx.facId) urls.push(`${BACK_ORIGIN}/api/facility/${ctx.facId}/patient/getPatientMedicalProblem?encId=${encId}`);
    if (ctx.tid) urls.push(`${BACK_ORIGIN}/api/encounter/${encId}/encounterEvent/${ctx.tid}/getFinishRegister`);
    if (ctx.roleId && ctx.hcpId) {
      const r = ctx.roleId;
      const h = ctx.hcpId;
      urls.push(
        `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/DOC_GENERAL/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/VITAL_SIGNS/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/DOC_SEGMENTARY/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/diagnosisEntry/${encId}/${r}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/${encId}/encounterEvent/unsigned/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/alertEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/medicationRequestEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/procedureOrderEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/diagnosisTestEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/nutritionOrderEntry/${encId}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/restEntry/${encId}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/shiftChangeObservationEntry/${encId}/${h}`
      );
      if (!isNursing) {
        urls.push(`${BACK_ORIGIN}/api/encounter/entrySummary/observationEntry/${encId}/${r}/${h}`);
        if (ctx.tid) {
          urls.push(
            `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/${ctx.tid}/${h}`,
            `${BACK_ORIGIN}/api/encounter/entrySummary/diagnosisEntry/${encId}/${ctx.tid}/${r}/${h}`
          );
        }
      }
    }
    return urls;
  }

  function validateStoredTemplate(expectedBucket, rawTemplate) {
    if (typeof rawTemplate !== 'string' || !rawTemplate.startsWith(BACK_ORIGIN + '/api/') ||
        !rawTemplate.includes('{encId}')) {
      return null;
    }
    let parsed;
    try { parsed = new URL(rawTemplate.replace(/\{encId\}/g, '1')); } catch { return null; }
    const learned = extractTemplate(parsed, '1');
    if (!learned || learned.bucket !== expectedBucket || learned.template !== rawTemplate) return null;
    return learned;
  }

  function extractHeaderHint(encId, rawText) {
    if (!POSITIVE_ID_RE.test(String(encId || '')) || typeof rawText !== 'string' || !rawText) return null;
    try {
      const parsed = JSON.parse(rawText);
      const header = parsed && typeof parsed === 'object'
        ? (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed)
        : null;
      if (!header) return null;
      const bed = String(header.bedShortName || header.bedName || '').trim().slice(0, 24);
      const birthDate = String(header.birthDate || '').trim().slice(0, 32);
      const est = Number(header.estimatedAge);
      const ageUnit = String(header.ageUnit || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      const estimatedAge = Number.isFinite(est) && est > 0 ? est : 0;
      if (!bed && !birthDate && !estimatedAge) return null;
      return { encId: String(encId), bed, birthDate, estimatedAge, ageUnit };
    } catch { return null; }
  }

  /** Creates an isolated chart warm-up controller attached to an optimizer instance. */
  function createWarmup({
    optimizer,
    eloisaMap,
    getLocation = () => globalThis.location,
    now = () => Date.now(),
    postMessage = null,
    sessionStorageRef = null,
    persistDebounceMs = 0,
  }) {
    const ctx = { facId: '', hcpId: '', roleId: '', tid: '' };
    const preSyncTemplates = new Set();
    const postSyncTemplates = new Set();
    const carePlanTemplates = new Map();
    const historyTemplates = new Map();
    const antecedentsTemplates = new Map();
    const careExecuteTemplates = new Map();
    let currentScope = '', restoredScope = '', activeEncId = '', syncCompletedForEnc = '';
    let lastPreSyncEnc = '', lastPreSyncAt = 0, lastPostSyncEnc = '', lastPostSyncAt = 0;
    let lastCarePlanEnc = '', lastCarePlanAt = 0, lastHistoryEnc = '', lastHistoryAt = 0;
    let lastAntecedentsEnc = '', lastAntecedentsAt = 0, lastCareExecuteEnc = '', lastCareExecuteAt = 0;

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
          v: 1,
          scope,
          savedAt: now(),
          ctx: { ...ctx },
          pre: [...preSyncTemplates],
          post: [...postSyncTemplates],
          carePlan: [...carePlanTemplates.values()],
          history: [...historyTemplates.values()],
          antecedents: [...antecedentsTemplates.values()],
          careExecute: [...careExecuteTemplates.values()],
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
      for (const tpl of Array.isArray(parsed.post) ? parsed.post : []) {
        if (postSyncTemplates.size >= MAX_POST_SYNC_TEMPLATES) break;
        const ok = validateStoredTemplate('post', tpl);
        if (ok) postSyncTemplates.add(ok.template);
      }
      for (const tpl of Array.isArray(parsed.carePlan) ? parsed.carePlan : []) {
        if (carePlanTemplates.size >= MAX_CARE_PLAN_TEMPLATES) break;
        const ok = validateStoredTemplate('carePlan', tpl);
        if (ok && !carePlanTemplates.has(ok.pathKey)) carePlanTemplates.set(ok.pathKey, ok.template);
      }
      for (const tpl of Array.isArray(parsed.history) ? parsed.history : []) {
        if (historyTemplates.size >= MAX_HISTORY_TEMPLATES) break;
        const ok = validateStoredTemplate('history', tpl);
        if (ok && !historyTemplates.has(ok.pathKey)) historyTemplates.set(ok.pathKey, ok.template);
      }
      for (const [key, mapRef] of [['antecedents', antecedentsTemplates], ['careExecute', careExecuteTemplates]]) {
        for (const tpl of Array.isArray(parsed[key]) ? parsed[key] : []) {
          if (mapRef.size >= MAX_EXTRA_TAB_TEMPLATES) break;
          const ok = validateStoredTemplate(key, tpl);
          if (ok && !mapRef.has(ok.pathKey)) mapRef.set(ok.pathKey, ok.template);
        }
      }
      restoredScope = scope;
      return true;
    };

    const resetSession = () => {
      ctx.facId = ctx.hcpId = ctx.roleId = ctx.tid = '';
      preSyncTemplates.clear();
      postSyncTemplates.clear();
      carePlanTemplates.clear();
      historyTemplates.clear();
      antecedentsTemplates.clear();
      careExecuteTemplates.clear();
      currentScope = restoredScope = activeEncId = syncCompletedForEnc = '';
      lastPreSyncEnc = lastPostSyncEnc = lastCarePlanEnc = lastHistoryEnc = lastAntecedentsEnc = lastCareExecuteEnc = '';
      lastPreSyncAt = lastPostSyncAt = lastCarePlanAt = lastHistoryAt = lastAntecedentsAt = lastCareExecuteAt = 0;
      clearStorage();
    };

    const ensureScopeHydrated = scope => {
      if (!scope) return;
      if (currentScope && currentScope !== scope) {
        resetSession();
      }
      currentScope = scope;
      restoreFromStorage(scope);
    };

    try { if (AUTH_ROUTE_RE.test(String(getLocation()?.pathname || ''))) clearStorage(); } catch { /* ignore */ }

    const emitHint = payload => {
      if (typeof postMessage !== 'function') return;
      try { postMessage(payload); } catch { /* never break fetch */ }
    };

    const currentRouteEncId = () => {
      try { return String(eloisaMap?.positiveEpisodeOf?.(getLocation()) || ''); } catch { return ''; }
    };

    const isActiveChart = encId => {
      if (!POSITIVE_ID_RE.test(String(encId || ''))) return false;
      const routeEnc = currentRouteEncId();
      return routeEnc === encId || activeEncId === encId;
    };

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
        if (val && ctx[key] !== val) {
          ctx[key] = val;
          changed = true;
        }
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
        if (syncCompletedForEnc !== encId || postSyncTemplates.has(learned.template) ||
            postSyncTemplates.size >= MAX_POST_SYNC_TEMPLATES) {
          return false;
        }
        postSyncTemplates.add(learned.template);
        return true;
      }
      if (learned.bucket === 'carePlan') {
        if (carePlanTemplates.get(learned.pathKey) === learned.template) return false;
        if (carePlanTemplates.has(learned.pathKey) || carePlanTemplates.size < MAX_CARE_PLAN_TEMPLATES) {
          carePlanTemplates.set(learned.pathKey, learned.template);
          return true;
        }
      } else if (learned.bucket === 'history') {
        if (historyTemplates.get(learned.pathKey) === learned.template) return false;
        if (historyTemplates.has(learned.pathKey) || historyTemplates.size < MAX_HISTORY_TEMPLATES) {
          historyTemplates.set(learned.pathKey, learned.template);
          return true;
        }
      } else if (learned.bucket === 'antecedents' || learned.bucket === 'careExecute') {
        const mapRef = learned.bucket === 'antecedents' ? antecedentsTemplates : careExecuteTemplates;
        if (mapRef.get(learned.pathKey) === learned.template) return false;
        if (mapRef.has(learned.pathKey) || mapRef.size < MAX_EXTRA_TAB_TEMPLATES) {
          mapRef.set(learned.pathKey, learned.template);
          return true;
        }
      }
      return false;
    };

    const warmPreSync = (encId, { includeHeader = true, speculative = false } = {}) => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled) return 0;
      const ts = now();
      if (speculative) {
        // Keep active chart reads intact; clear only unrelated speculative pre-warms.
        optimizer.clearWarm(encId, { speculativeOnly: true });
      } else if (activeEncId !== encId) {
        activeEncId = encId;
        syncCompletedForEnc = '';
        optimizer.clearWarm(encId);
      }
      if (lastPreSyncEnc === encId && ts - lastPreSyncAt < DEDUPE_TRIGGER_MS) return 0;
      const urls = new Set();
      if (includeHeader) urls.add(`${BACK_ORIGIN}/api/encounter/patientHeaderData/${encId}/false`);
      urls.add(`${BACK_ORIGIN}/api/encounter/dischargeStatus/${encId}`);
      if (ctx.tid) urls.add(`${BACK_ORIGIN}/api/encounter/${encId}/isolationEncounter/${ctx.tid}/getAll`);
      for (const tpl of preSyncTemplates) urls.add(materialize(tpl, encId));
      let launched = 0;
      for (const url of urls) { if (optimizer.warm(url, { tag: encId })) launched += 1; }
      if (launched > 0) { lastPreSyncEnc = encId; lastPreSyncAt = ts; }
      return launched;
    };

    const warmPostSync = encId => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled) return 0;
      const ts = now();
      if (lastPostSyncEnc === encId && ts - lastPostSyncAt < DEDUPE_TRIGGER_MS) return 0;
      const isNursing = Boolean(eloisaMap?.isNursingFicha?.(getLocation()));
      const urls = postSyncTemplates.size > 0
        ? [...postSyncTemplates].map(tpl => materialize(tpl, encId))
        : buildPostSyncSeed(encId, ctx, isNursing);
      let launched = 0;
      for (const url of urls) { if (optimizer.warm(url, { tag: encId })) launched += 1; }
      if (launched > 0) { lastPostSyncEnc = encId; lastPostSyncAt = ts; }
      return launched;
    };

    const warmTemplateMap = (encId, mapRef, getLast, setLast) => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled || !mapRef.size) return 0;
      const ts = now();
      const prev = getLast();
      if (prev.enc === encId && ts - prev.at < DEDUPE_TRIGGER_MS) return 0;
      let launched = 0;
      for (const tpl of mapRef.values()) { if (optimizer.warm(materialize(tpl, encId), { tag: encId })) launched += 1; }
      if (launched > 0) setLast(encId, ts);
      return launched;
    };
    const warmCarePlan = encId => warmTemplateMap(
      encId, carePlanTemplates,
      () => ({ enc: lastCarePlanEnc, at: lastCarePlanAt }),
      (enc, at) => { lastCarePlanEnc = enc; lastCarePlanAt = at; }
    );
    const warmAntecedents = encId => warmTemplateMap(
      encId, antecedentsTemplates,
      () => ({ enc: lastAntecedentsEnc, at: lastAntecedentsAt }),
      (enc, at) => { lastAntecedentsEnc = enc; lastAntecedentsAt = at; }
    );
    const warmCareExecute = encId => warmTemplateMap(
      encId, careExecuteTemplates,
      () => ({ enc: lastCareExecuteEnc, at: lastCareExecuteAt }),
      (enc, at) => { lastCareExecuteEnc = enc; lastCareExecuteAt = at; }
    );

    const warmHistory = encId => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled) return 0;
      const ts = now();
      if (lastHistoryEnc === encId && ts - lastHistoryAt < DEDUPE_TRIGGER_MS) return 0;
      const urls = historyTemplates.size > 0
        ? [...historyTemplates.values()].map(tpl => materialize(tpl, encId))
        : [
            `${BACK_ORIGIN}/api/encounter/RolesHistoryEntry/${encId}/7`,
            `${BACK_ORIGIN}/api/encounter/categoryEntryListHistory/${encId}/7`,
          ];
      let launched = 0;
      for (const url of urls) { if (optimizer.warm(url, { tag: encId })) launched += 1; }
      if (launched > 0) { lastHistoryEnc = encId; lastHistoryAt = ts; }
      return launched;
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
      const nextEnc = String(eloisaMap?.positiveEpisodeOf?.(place ?? getLocation()) || '');
      if (nextEnc) {
        warmPreSync(nextEnc, { includeHeader: true });
      } else if (activeEncId) {
        activeEncId = '';
        syncCompletedForEnc = '';
        optimizer.clearWarm();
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
            emitHint({ type: SYNC_OK_TYPE, encId });
          }
          return;
        }
        const encId = currentRouteEncId() || activeEncId;
        if (encId && isActiveChart(encId) && rememberTemplate(url, encId)) {
          persistToStorage();
        }
      }
    });

    const stats = () => Object.freeze({
      hasContext: Boolean(ctx.facId && ctx.hcpId && ctx.roleId),
      preTemplates: preSyncTemplates.size,
      postTemplates: postSyncTemplates.size,
      carePlanTemplates: carePlanTemplates.size,
      historyTemplates: historyTemplates.size,
      active: Boolean(activeEncId),
    });

    return Object.freeze({
      warmPreSync,
      warmPostSync,
      warmCarePlan,
      warmHistory,
      warmAntecedents,
      warmCareExecute,
      onRouteChange,
      reset: resetSession,
      flushPersist: () => { if (persistTimer) persistNow(); },
      stop: () => { cancelPersist(); unsubscribe(); },
      stats,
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

  if (page && optimizer && eloisaMap && String(page.location?.hostname || '') === FRONT_HOST) {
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
      if (encId) activeController[kind]?.(encId);
    };

    // Warm on primary pointerdown of worklist chart links or secondary ficha tabs (~80-120 ms before click).
    let hoverTimer = 0;
    let hoveredTab = null;
    const cancelHoverWarm = () => {
      if (hoverTimer) { page.clearTimeout(hoverTimer); hoverTimer = 0; }
      hoveredTab = null;
    };
    page.document?.addEventListener('pointerdown', event => {
      try {
        cancelHoverWarm();
        if (event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;
        const link = target.closest('a[href]');
        if (link) {
          const dest = eloisaMap.chartDestination(link.getAttribute('href') || '');
          if (dest?.[2]) {
            activeController.warmPreSync(dest[2], { includeHeader: true, speculative: true });
            return;
          }
        }
        const matched = matchSecondaryTab(target);
        if (matched) triggerTabWarm(matched.kind);
      } catch { /* never interfere with native pointer events */ }
    }, { capture: true, passive: true });

    // Gentle debounced hover warm-up on secondary ficha tabs (~300-500 ms lead time before click, DEC-096).
    page.document?.addEventListener('pointerover', event => {
      try {
        if (event?.pointerType === 'touch') return;
        const matched = matchSecondaryTab(event?.target);
        if (!matched) { cancelHoverWarm(); return; }
        if (matched.tab === hoveredTab) return;
        cancelHoverWarm();
        hoveredTab = matched.tab;
        const kind = matched.kind;
        hoverTimer = page.setTimeout(() => {
          hoverTimer = 0;
          if (hoveredTab?.isConnected && hoveredTab.getAttribute('aria-selected') !== 'true') {
            triggerTabWarm(kind);
          }
        }, TAB_HOVER_DEBOUNCE_MS);
      } catch { /* ignore */ }
    }, { capture: true, passive: true });
    page.document?.addEventListener('pointerout', event => {
      if (hoveredTab && !hoveredTab.contains(event?.relatedTarget)) cancelHoverWarm();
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
        const result = enabled
          ? attemptSpaNavigate({
              href: data.href, eloisaMap, router: findNextRouter(page), locationObj: page.location,
              onWarm: encId => activeController.warmPreSync(encId, { includeHeader: true }),
            })
          : { handled: false };
        try {
          page.postMessage({ type: SPA_NAVIGATE_ACK_TYPE, reqId: data.reqId, handled: Boolean(result.handled) }, page.location.origin);
        } catch { /* ignore */ }
      }
    });
    const hist = page.history;
    if (hist && typeof hist.pushState === 'function' && typeof hist.replaceState === 'function') {
      const origPush = hist.pushState, origReplace = hist.replaceState;
      hist.pushState = function (state, title, url) {
        const r = origPush.apply(this, arguments);
        try { activeController.onRouteChange(url ? String(url) : page.location); } catch { /* ignore */ }
        return r;
      };
      hist.replaceState = function (state, title, url) {
        const r = origReplace.apply(this, arguments);
        try { activeController.onRouteChange(url ? String(url) : page.location); } catch { /* ignore */ }
        return r;
      };
    }
    page.addEventListener('popstate', () => { try { activeController.onRouteChange(page.location); } catch { /* ignore */ } }, { passive: true });
  }
  globalThis.HhrEloisaChartWarmup = Object.freeze({
    extractTemplate, extractHeaderHint, buildPostSyncSeed, findNextRouter, attemptSpaNavigate, createWarmup,
    stats: () => activeController ? activeController.stats() : Object.freeze({
      hasContext: false, preTemplates: 0, postTemplates: 0, carePlanTemplates: 0, historyTemplates: 0, active: false,
    }),
  });
})();
