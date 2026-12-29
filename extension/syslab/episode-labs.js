/* Only the worker resolves patient and staff identities. The page cannot submit results or a RUN. */
(root => {
  'use strict';
  const fail = error => ({ error });
  const unverified = () => fail('No se pudo verificar el episodio en Eloísa.');
  const digest = async value => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  };
  // Eloísa may send the login body. The existing equipment registration uses canonical RUN.
  function professional(value) {
    const raw = String(value || '').replace(/[.\s]/g, '').toUpperCase();
    const match = raw.match(/^([1-9]\d{6,7})(?:-([0-9K]))?$/) || raw.match(/^([1-9]\d{6,7})([0-9K])$/);
    if (!match) return '';
    const sum = [...match[1]].reverse().reduce((n, d, i) => n + Number(d) * (2 + i % 6), 0);
    const dv = '0K987654321'[sum % 11];
    return match[2] && match[2] !== dv ? '' : match[1] + '-' + dv;
  }

  // Count island calendar days, including the whole seventh day. Syslab
  // uses the same local date in search rows and saved report labels.
  function dayNumber(iso) {
    const stamp = Date.parse(iso + 'T00:00:00Z');
    return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(iso) ? stamp / 86400000 : NaN;
  }
  function admissionDay(raw) {
    const value = String(raw || '').trim().replace(/^(\d{4}-\d\d-\d\d) /, '$1T');
    if (/^\d{4}-\d\d-\d\d$/.test(value)) return dayNumber(value);
    const dt = root.HhrClinicalFormatters.normalizeClinicalDateTime(value);
    if (!dt || !Number.isFinite(dayNumber(dt.split('T')[0])) || !Number.isFinite(Date.parse(dt))) return NaN;
    return dayNumber(root.HhrClinicalFormatters.toPrescriptionDate(dt));
  }
  function reportDay(label) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/.exec(label);
    return match ? dayNumber([match[3], match[2].padStart(2,'0'), match[1].padStart(2,'0')].join('-')) : NaN;
  }

  async function compact(reports) {
    const rows = [];
    for (const report of reports || []) {
      if (report.error || !report.examId || !(report.timestamp > 0)) continue;
      const values = report.findings.filter(f => f.analysis && f.result && f.result.length <= 100 &&
        root.HhrLabResultParser.isSystemicTrendEligible(f))
        .map(f => [f.section || '', f.analysis, f.unit || '', f.result]);
      if (values.length) rows.push({
        id: await digest(String(report.examId)), at: report.timestamp, label: report.label, values,
      });
    }
    return rows;
  }

  // Use the same fresh, patient-free probe as HHR's automatic transport. A tab
  // displaying an old Syslab page is not proof of LAN access.
  async function localReady(syslab) {
    let timer;
    try {
      const status = await Promise.race([
        syslab.currentSession({ verifyNetwork: true }),
        new Promise(resolve => { timer = setTimeout(resolve, 4500); }),
      ]);
      return status?.connected === true && status.networkVerified === true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  const noOrders = () => fail('Sin informes desde siete días antes del ingreso.');
  const bridgeError = () => fail('No se pudo completar la consulta por el puente de HHR. Vuelve a sincronizar.');
  const needsLink = response => ['UNAUTHENTICATED', 'PERMISSION_DENIED'].includes(response?.code);

  // A completed Mac mini job returns indices into its original, ordered selection.
  // Pending orders are explicit omissions. Never import a missing or repeated index.
  function readPage(page, exams, offset, details) {
    const { rows, omittedIndices, nextOffset } = page;
    const end = nextOffset === null ? exams.length : nextOffset;
    if (!Number.isInteger(end) || end <= offset || end > exams.length ||
        (nextOffset !== null && end === exams.length) ||
        !Array.isArray(rows) || !Array.isArray(omittedIndices) || rows.length + omittedIndices.length !== end - offset) return false;
    const indices = new Set([...rows.map(row => row?.index), ...omittedIndices]);
    if (indices.size !== end - offset) return false;
    for (let i = offset; i < end; i++) if (!indices.has(i)) return false;
    for (const row of rows) {
      if (!Array.isArray(row.findings) || row.findings.length > 500 || row.findings.some(f =>
        typeof f?.analysis !== 'string' || typeof f.result !== 'string' || !f.analysis.trim() || !f.result.trim())) return false;
      details.push({ examId: exams[row.index].id, findings: row.findings });
    }
    return true;
  }

  async function remoteReports({ episode, run, admission, since, sameUser, gateway, access }) {
    const request = async fields => {
      if (!await sameUser()) return unverified();
      const result = await gateway.send({ ...access, episode, ...fields });
      if (needsLink(result)) return { link: true };
      return !result || result.error ? bridgeError() : result;
    };
    const batch = await request({ action: 'labs-remote-start', patientRun: run, admission });
    if (batch.link || batch.error) return batch;
    const { exams, jobId } = batch;
    if (!Array.isArray(exams) || exams.length > 100) return bridgeError();
    if (!exams.length) return noOrders();
    if (!jobId || exams.some(exam => !/^\d+$/.test(exam?.id) || !(reportDay(exam.date) >= since)) ||
        new Set(exams.map(exam => exam.id)).size !== exams.length) return bridgeError();
    const deadline = Date.now() + 180_000;
    const details = [];
    let offset = 0;
    do {
      if (Date.now() > deadline) return fail('El puente sigue ocupado. Vuelve a sincronizar en unos minutos.');
      const page = await request({ action: 'labs-remote-poll', jobId, offset });
      if (page.link || page.error) return page;
      if (page.pending === true) {
        await new Promise(resolve => setTimeout(resolve, 4000));
        continue;
      }
      if (page.jobId !== jobId || page.total !== exams.length || !readPage(page, exams, offset, details)) return bridgeError();
      offset = page.nextOffset;
    } while (offset !== null);
    if (!await sameUser()) return unverified();
    const analysis = root.HhrLabViewer.buildAnalysis(details, exams);
    return { reports: await compact(analysis.reports) };
  }

  const listError = () => fail('No se pudo obtener la lista por el puente de HHR. Vuelve a intentarlo.');
  const viewError = () => fail('No se pudo verificar el informe. Actualiza la lista y vuelve a intentarlo.');
  const matchesOrder = (row, exam) => row?.id === exam.id && row.date === exam.date && (row.time || '') === exam.time;

  async function viewReports({ message, sender, syslab, search, sameUser, requestReport, patient, rutBody, since, scope, center }) {
    const listing = message.action === 'search' || message.action === 'center-search';
    const { batchId, examId } = message;
    let exam, remote;
    if (!listing) {
      if (!batchId || !examId) return unverified();
      const selected = await syslab.listedExam({ batchId, examId: String(examId), sender, rutBody, scope });
      if (selected.error) return selected;
      if (!(reportDay(selected.exam?.date) >= since)) return unverified();
      exam = { id: selected.exam.id, date: selected.exam.date, time: selected.exam.time || '' };
      remote = selected.remote;
    }
    const local = await localReady(syslab);
    if (!await sameUser()) return unverified();
    const viaBridge = async () => {
      const operation = listing ? { action: 'labs-remote-list' } :
        { action: 'labs-remote-pdf', examId: exam.id, date: exam.date, time: exam.time };
      const result = await requestReport(operation);
      if (!await sameUser()) return unverified();
      if (result?.link === true || needsLink(result)) return { link: true };
      if (!result || result.error) return listing ? listError() : viewError();
      if (listing) {
        const { exams } = result;
        if (!Array.isArray(exams) || exams.length > 100 || new Set(exams.map(row => row?.id)).size !== exams.length ||
            exams.some(row => !/^\d+$/.test(row?.id) || !(reportDay(row.date) >= since))) return listError();
        const list = await syslab.remoteList({ sender, scope, rutBody, exams });
        return await sameUser() ? { ...list, patient } : unverified();
      }
      if (!matchesOrder(result, exam) || typeof result.pdfBase64 !== 'string' || !result.pdfBase64.startsWith('JVBERi0')) return viewError();
      const pdf = { pdfBase64: result.pdfBase64 };
      return center ? syslab.showPdf({ ...pdf, exams: [{ ...exam, patientName: patient.name }], rutDisplay: rutBody }, sender) : pdf;
    };
    if (!local) return viaBridge();
    // When the LAN returns, only a fresh local match can supply a local link.
    let localBatch = batchId;
    if (listing || remote) {
      const list = await search(scope);
      if (!await sameUser()) return unverified();
      if (list.error) return list.localUnavailable === true ? viaBridge() : list;
      if (listing) return { ...list, patient };
      const rows = list.exams.filter(row => row.id === exam.id);
      if (rows.length !== 1 || !matchesOrder(rows[0], exam)) return viewError();
      localBatch = list.batchId;
    }
    const result = await syslab.readPdf({ batchId: localBatch, examId: exam.id, sender },
      (batchRun, date) => batchRun === rutBody && date === exam.date && reportDay(date) >= since);
    if (!await sameUser()) return unverified();
    if (result.error) return result.localUnavailable === true ? viaBridge() : fail(result.error);
    return center ? syslab.showPdf(result, sender) : { pdfBase64: result.pdfBase64 };
  }

  const batchSize = 24, capacity = 48;
  async function localReports({ search, sameUser, syslab, sender, inWindow }) {
    if (!await sameUser()) return unverified();
    const batch = await search();
    if (batch.error) return batch.localUnavailable === true ? batch : fail('No se pudo verificar la búsqueda de este paciente en Syslab.');
    if (!batch.exams.length) return noOrders();
    const reports = [];
    for (let i = 0; i < batch.exams.length && reports.length < capacity; i += batchSize) {
      if (!await sameUser()) return unverified();
      const examIds = batch.exams.slice(i, i + batchSize).map(exam => exam.id);
      const response = await syslab.details({ batchId: batch.batchId, examIds, sender });
      if (response.error) return response.localUnavailable === true ? response : fail('No se pudieron validar los informes en Syslab.');
      const rows = await compact(response.analysis?.reports);
      reports.push(...rows.filter(inWindow).sort((a, b) => b.at - a.at));
    }
    return { reports };
  }

  function create({ chrome, authorize, encounterOf, resolveSession, getContext, syslab, gateway }) {
    return async (message, sender) => {
      const encId = String(message.encId || '');
      const { action } = message;
      const center = action === 'center-search' || action === 'center-pdf';
      const radiology = ['mmrad-list','mmrad-text','mmrad-pdf'].includes(action);
      const view = radiology || center || action === 'search' || action === 'pdf';
      if (sender?.frameId !== 0 || !sender.tab?.id || !/^\d+$/.test(encId) ||
          (!view && !['read', 'sync', 'select', 'connect'].includes(action)) || !await authorize(sender, encId)) return unverified();
      const current = async () => {
        const tab = await chrome.tabs.get(sender.tab.id);
        return new URL(tab.url).origin === 'https://fichamedico.rayensalud.cl' &&
          (center ? tab.url === sender.tab.url : encounterOf(tab.url) === encId);
      };
      const { info, error } = await resolveSession({ sender, ...(action === 'read' ? { maxAgeMs: 4_000 } : {}) });
      if (error || !info?.practitionerId || !info.facId || !info.identityVerified) return unverified();
      const owner = professional(info.professionalRun);
      if (!await current()) return unverified();
      if (!center && !owner) return fail('Eloísa no confirmó el RUN profesional.');
      if (action === 'connect') return gateway.connect(owner, sender.tab.id);
      const requiresLink = !center && action !== 'search';
      const access = requiresLink && await gateway.access(owner);
      if (requiresLink && !access) return { link: true };
      const context = await getContext(encId, info, undefined, sender);
      const patient = context.patient;
      const run = String(patient?.run || '').replace(/[.\s]/g, '').toUpperCase();
      if (context.error || !context.patientId || patient?.documentType === 'Pasaporte' || !/^[1-9]\d{5,7}-?[\dK]$/.test(run)) {
        return unverified();
      }
      const rutBody = root.HhrLabViewer.normalizePatientRutBody(run);
      const admitted = admissionDay(context.admissionDatetime);
      const since = admitted - 7;
      if (!Number.isFinite(since)) return fail('No se pudo verificar la fecha de ingreso en Eloísa.');
      const inWindow = report => reportDay(report.label) >= since;
      const search = async scope => {
        const result = await syslab.search({ rutBody, rutDisplay: rutBody, sender }, scope);
        if (result.error) return result;
        if (result.rutBody !== rutBody) return unverified();
        return { ...result, exams: result.exams.filter(exam => reportDay(exam.date) >= since) };
      };
      const sameUser = async () => {
        if (!await current()) return false;
        const latest = await resolveSession({ sender });
        return !latest.error && latest.info?.identityVerified && latest.info.practitionerId === info.practitionerId &&
          latest.info.facId === info.facId && professional(latest.info.professionalRun) === owner && current();
      };
      const episode = await digest(JSON.stringify(['eloisa-v1', info.facId, encId, context.patientId, rutBody]));
      const admission = new Date(admitted * 86400000).toISOString().split('T')[0];
      if (view) {
        const scope = await digest(JSON.stringify([episode, admission, owner, info.practitionerId, sender.documentId, center]));
        const requestReport = async operation => {
          const grant = access || (owner && await gateway.access(owner));
          if (!grant) return { link: true };
          return gateway.send({ ...grant, ...operation, episode, patientRun: run, admission });
        };
        if (radiology) {
          const list = action === 'mmrad-list';
          const examId = message.examId;
          if (!list && (typeof examId !== 'string' || !/^[a-f0-9]{64}$/.test(examId))) return unverified();
          if (!await sameUser()) return unverified();
          const result = await requestReport(list ? {action} : {action,examId});
          if (!await sameUser()) return unverified();
          if (result?.link) return {link:true};
          if (!result || result.error) return fail('No se pudo verificar el informe. Revisa tu acceso a MMRAD e inténtalo de nuevo.');
          if (list) return Array.isArray(result.studies) ? {studies:result.studies,patient:{name:patient.name,run}} : unverified();
          if (result.examId !== examId) return unverified();
          if (action === 'mmrad-text') return result.report ? {report:result.report} : unverified();
          return typeof result.pdfBase64 === 'string' ? {pdfBase64:result.pdfBase64} : unverified();
        }
        return viewReports({ message, sender, syslab, search, sameUser, requestReport, patient, rutBody, since, scope, center });
      }
      const data = { episode, action: 'labs-' + action };
      if (action === 'select') data.selected = message.selected;
      let reports = [];
      if (action === 'sync') {
        // A successful probe does not guarantee that the next read can finish.
        // Restart once before any write. Never combine sources or retry a validation failure.
        let batch = await localReady(syslab)
          ? await localReports({ search, sameUser, syslab, sender, inWindow })
          : { localUnavailable: true };
        if (batch.localUnavailable === true) {
          batch = await remoteReports({ episode, run, admission, since, sameUser, gateway, access });
        }
        if (batch.link || batch.error) return batch;
        reports = batch.reports.sort((a, b) => b.at - a.at);
        if (!reports.length) return fail('Sin resultados validados para este resumen.');
        reports = reports.slice(0, capacity);
      }
      let result;
      do {
        if (action !== 'read' && !await sameUser()) return unverified();
        if (action === 'sync') data.reports = reports.splice(0, batchSize);
        try {
          result = await gateway.send({ ...data, ...access });
        } catch { result = null; }
        if (!await sameUser()) return unverified();
        if (needsLink(result)) return { link: true };
        if (action === 'sync' && (!Array.isArray(result?.reports) || result.error)) {
          // One transaction per batch. Reconcile once by reading, never by repeating a write.
          const warning = 'Sincronización sin confirmar.';
          let snapshot;
          try { snapshot = await gateway.send({ ...access, episode, action: 'labs-read' }); }
          catch { snapshot = null; }
          if (!await sameUser()) return unverified();
          if (needsLink(snapshot)) return { link:true };
          if (!Array.isArray(snapshot?.reports) || snapshot.error) return fail(warning + ' No se pudo consultar HHR.');
          return { ...snapshot, reports:snapshot.reports.filter(inWindow), warning:warning + ' Se muestra lo guardado en HHR.' };
        }
        if (!Array.isArray(result?.reports) || result.error) {
          const failure = fail('Sin conexión con HHR. Intenta de nuevo.');
          if (action === 'read' && (!result || ['UNAVAILABLE','DEADLINE_EXCEEDED'].includes(result.code))) failure.transient = true;
          return failure;
        }
      } while (reports.length);
      return { ...result, reports: result.reports.filter(inWindow) };
    };
  }
  root.HhrEpisodeLabs = Object.freeze({ create, professional });
})(globalThis);
