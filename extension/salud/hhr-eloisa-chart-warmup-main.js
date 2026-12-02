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

  const CARE_PLAN_TAB_SELECTOR = '[data-testid="encounter-event-tab-care-plan"], [id*="care-plan"]';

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
      if (key === 'encId' && val === encId) {
        replaced = true;
        queryParts.push(`${key}={encId}`);
      } else {
        queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
      }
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
    if (!isNursing && ctx.roleId && ctx.hcpId) {
      const r = ctx.roleId;
      const h = ctx.hcpId;
      urls.push(
        `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/DOC_GENERAL/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/VITAL_SIGNS/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/DOC_SEGMENTARY/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/diagnosisEntry/${encId}/${r}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/${encId}/encounterEvent/unsigned/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/observationEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/alertEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/medicationRequestEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/procedureOrderEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/diagnosisTestEntry/${encId}/${r}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/nutritionOrderEntry/${encId}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/restEntry/${encId}/${h}`,
        `${BACK_ORIGIN}/api/encounter/entrySummary/shiftChangeObservationEntry/${encId}/${h}`
      );
      if (ctx.tid) {
        urls.push(
          `${BACK_ORIGIN}/api/encounter/entrySummary/encounterFormEntry/${encId}/${r}/${ctx.tid}/${h}`,
          `${BACK_ORIGIN}/api/encounter/entrySummary/diagnosisEntry/${encId}/${ctx.tid}/${r}/${h}`
        );
      }
    }
    return urls;
  }

  /** Creates an isolated chart warm-up controller attached to an optimizer instance. */
  function createWarmup({
    optimizer,
    eloisaMap,
    getLocation = () => globalThis.location,
    now = () => Date.now(),
  }) {
    const ctx = { facId: '', hcpId: '', roleId: '', tid: '' };
    const preSyncTemplates = new Set();
    const postSyncTemplates = new Set();
    const carePlanTemplates = new Map();
    let activeEncId = '';
    let syncCompletedForEnc = '';
    let lastPreSyncEnc = '';
    let lastPreSyncAt = 0;
    let lastPostSyncEnc = '';
    let lastPostSyncAt = 0;
    let lastCarePlanEnc = '';
    let lastCarePlanAt = 0;

    const resetSession = () => {
      ctx.facId = '';
      ctx.hcpId = '';
      ctx.roleId = '';
      ctx.tid = '';
      preSyncTemplates.clear();
      postSyncTemplates.clear();
      carePlanTemplates.clear();
      activeEncId = '';
      syncCompletedForEnc = '';
      lastPreSyncEnc = '';
      lastPreSyncAt = 0;
      lastPostSyncEnc = '';
      lastPostSyncAt = 0;
      lastCarePlanEnc = '';
      lastCarePlanAt = 0;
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
      if (!url || url.hostname !== BACK_HOST) return;
      const sp = url.searchParams;
      const pick = (...names) => {
        for (const name of names) {
          const val = sp.get(name);
          if (val && DIGIT_PARAM_RE.test(val)) return val;
        }
        return '';
      };
      const fac = pick('facilityId', 'fac_id');
      const hcp = pick('healthCarePractitionerId', 'hcpId', 'hcpIdOrigin');
      const role = pick('healthCarePractitionerRoleId', 'healthCarePratitionerRole');
      const tid = pick('healthCarePractitionerTid', 'tid');
      if (fac) ctx.facId = fac;
      if (hcp) ctx.hcpId = hcp;
      if (role) ctx.roleId = role;
      if (tid) ctx.tid = tid;
    };

    const rememberTemplate = (url, encId) => {
      const learned = extractTemplate(url, encId);
      if (!learned) return;
      if (learned.bucket === 'pre') {
        if (preSyncTemplates.size < MAX_PRE_SYNC_TEMPLATES) preSyncTemplates.add(learned.template);
      } else if (learned.bucket === 'post') {
        if (syncCompletedForEnc === encId && postSyncTemplates.size < MAX_POST_SYNC_TEMPLATES) {
          postSyncTemplates.add(learned.template);
        }
      } else if (learned.bucket === 'carePlan') {
        if (carePlanTemplates.has(learned.pathKey) || carePlanTemplates.size < MAX_CARE_PLAN_TEMPLATES) {
          carePlanTemplates.set(learned.pathKey, learned.template);
        }
      }
    };

    const warmPreSync = (encId, { includeHeader = true } = {}) => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled) return 0;
      const ts = now();
      if (activeEncId !== encId) {
        activeEncId = encId;
        syncCompletedForEnc = '';
        optimizer.clearWarm(encId);
      }
      if (lastPreSyncEnc === encId && ts - lastPreSyncAt < DEDUPE_TRIGGER_MS) return 0;
      lastPreSyncEnc = encId;
      lastPreSyncAt = ts;

      const urls = new Set();
      if (includeHeader) urls.add(`${BACK_ORIGIN}/api/encounter/patientHeaderData/${encId}/false`);
      urls.add(`${BACK_ORIGIN}/api/encounter/dischargeStatus/${encId}`);
      if (ctx.tid) urls.add(`${BACK_ORIGIN}/api/encounter/${encId}/isolationEncounter/${ctx.tid}/getAll`);
      for (const tpl of preSyncTemplates) urls.add(materialize(tpl, encId));

      let launched = 0;
      for (const url of urls) {
        if (optimizer.warm(url, { tag: encId })) launched += 1;
      }
      return launched;
    };

    const warmPostSync = encId => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled) return 0;
      const ts = now();
      if (lastPostSyncEnc === encId && ts - lastPostSyncAt < DEDUPE_TRIGGER_MS) return 0;
      lastPostSyncEnc = encId;
      lastPostSyncAt = ts;

      const isNursing = Boolean(eloisaMap?.isNursingFicha?.(getLocation()));
      const urls = postSyncTemplates.size > 0
        ? [...postSyncTemplates].map(tpl => materialize(tpl, encId))
        : buildPostSyncSeed(encId, ctx, isNursing);

      let launched = 0;
      for (const url of urls) {
        if (optimizer.warm(url, { tag: encId })) launched += 1;
      }
      return launched;
    };

    const warmCarePlan = encId => {
      if (!POSITIVE_ID_RE.test(String(encId || '')) || !optimizer?.stats?.().enabled) return 0;
      if (!carePlanTemplates.size) return 0;
      const ts = now();
      if (lastCarePlanEnc === encId && ts - lastCarePlanAt < DEDUPE_TRIGGER_MS) return 0;
      lastCarePlanEnc = encId;
      lastCarePlanAt = ts;

      let launched = 0;
      for (const tpl of carePlanTemplates.values()) {
        if (optimizer.warm(materialize(tpl, encId), { tag: encId })) launched += 1;
      }
      return launched;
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
      const url = event.url;
      if (!url || url.hostname !== BACK_HOST) return;
      harvestContext(url);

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
        const syncMatch = SYNC_PATH_RE.exec(url.pathname);
        if (syncMatch) {
          const encId = syncMatch[1];
          if (isActiveChart(encId)) {
            activeEncId = encId;
            syncCompletedForEnc = encId;
            warmPostSync(encId);
          }
          return;
        }
        const encId = currentRouteEncId() || activeEncId;
        if (encId && isActiveChart(encId)) {
          rememberTemplate(url, encId);
        }
      }
    });

    const stats = () => Object.freeze({
      hasContext: Boolean(ctx.facId && ctx.hcpId && ctx.roleId),
      preTemplates: preSyncTemplates.size,
      postTemplates: postSyncTemplates.size,
      carePlanTemplates: carePlanTemplates.size,
      active: Boolean(activeEncId),
    });

    return Object.freeze({
      warmPreSync,
      warmPostSync,
      warmCarePlan,
      onRouteChange,
      reset: resetSession,
      stop: unsubscribe,
      stats,
    });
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
    });

    // Warm on primary pointerdown of worklist chart links or the Care Plan tab (~80-120 ms before click).
    page.document?.addEventListener('pointerdown', event => {
      try {
        if (event?.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;
        const link = target.closest('a[href]');
        if (link) {
          const dest = eloisaMap.chartDestination(link.getAttribute('href') || '');
          if (dest?.[2]) {
            activeController.warmPreSync(dest[2], { includeHeader: true });
            return;
          }
        }
        if (target.closest(CARE_PLAN_TAB_SELECTOR)) {
          const encId = eloisaMap.positiveEpisodeOf(page.location);
          if (encId) activeController.warmCarePlan(encId);
        }
      } catch { /* never interfere with native pointer events */ }
    }, { capture: true, passive: true });

    // Observe SPA transitions into/out of a ficha cleanly without altering History behavior.
    const hist = page.history;
    if (hist && typeof hist.pushState === 'function' && typeof hist.replaceState === 'function') {
      const origPush = hist.pushState;
      const origReplace = hist.replaceState;
      hist.pushState = function (state, title, url) {
        const result = origPush.apply(this, arguments);
        try { activeController.onRouteChange(url ? String(url) : page.location); } catch { /* ignore */ }
        return result;
      };
      hist.replaceState = function (state, title, url) {
        const result = origReplace.apply(this, arguments);
        try { activeController.onRouteChange(url ? String(url) : page.location); } catch { /* ignore */ }
        return result;
      };
    }
    page.addEventListener('popstate', () => {
      try { activeController.onRouteChange(page.location); } catch { /* ignore */ }
    }, { passive: true });
  }

  globalThis.HhrEloisaChartWarmup = Object.freeze({
    extractTemplate,
    buildPostSyncSeed,
    createWarmup,
    stats: () => activeController ? activeController.stats() : Object.freeze({
      hasContext: false, preTemplates: 0, postTemplates: 0, carePlanTemplates: 0, active: false,
    }),
  });
})();
