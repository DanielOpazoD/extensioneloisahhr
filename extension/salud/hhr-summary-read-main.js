// One recovery per shared, authenticated chart or worklist GET (Resumen, header, Plan de tratamiento, Historial, listas).
// Never replay sync/commands, writes, or speculative warm-up work.
(() => {
  'use strict';
  const es = 'encounter/entrySummary/';
  const forms = new RegExp(`^${es}encounterFormEntry/(\\d+)/\\d+/(?:VITAL_SIGNS|DOC_GENERAL|DOC_SEGMENTARY|0)/\\d+$`);
  const sections = new RegExp(
    `^${es}(?:alertEntry|observationEntry|diagnosisTestEntry|medicationRequestEntry|procedureOrderEntry|invasiveDeviceEntry)/(\\d+)/\\d+/\\d+$`
  );
  const otherSections = new RegExp(
    `^${es}(?:medicationDilutionRequestEntry|procedureEntry|referralRequestEntry|ramEntry|allergyEntry|adverseEventEntry)/(\\d+)/\\d+/\\d+$`
  );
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
    forms, sections, otherSections, exams, orders, vitals, alternative, handoff, balance,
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
  function scopeOf(path, location) {
    for (const pattern of reads) {
      const episode = pattern.exec(path)?.[1];
      if (episode) return episodeOf(location) === episode ? 'chart:' + episode : '';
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

  function start(fetcher, args, entry, current, getLocation, metrics, sameSession) {
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || args[0]?.href;
    if (!url?.startsWith(prefix) || !errors || !entry.controller) return fetcher(...args);
    const path = url.slice(prefix.length);
    const scope = scopeOf(path, getLocation());
    if (!scope) return fetcher(...args);
    let request;
    try { request = new Request(...args); } catch { return fetcher(...args); }
    if (request.method !== 'GET' || !request.headers.has('Authorization')) return fetcher(...args);
    const signal = entry.controller.signal;
    const sameScope = () => scopeOf(path, getLocation()) === scope;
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

  globalThis.HhrSummaryRead = Object.freeze({ start, waitForBody });
})();
