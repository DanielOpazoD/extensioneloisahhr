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

  function create({ chrome, authorize, encounterOf, resolveSession, getContext, syslab, gateway }) {
    return async (message, sender) => {
      const encId = String(message.encId || '');
      const { action } = message;
      if (sender?.frameId !== 0 || !sender.tab?.id || !/^\d+$/.test(encId) ||
          !['search', 'pdf', 'read', 'sync', 'select', 'connect'].includes(action) || !await authorize(sender, encId)) return unverified();
      const current = async () => {
        const tab = await chrome.tabs.get(sender.tab.id);
        return new URL(tab.url).origin === 'https://fichamedico.rayensalud.cl' && encounterOf(tab.url) === encId;
      };
      const { info, error } = await resolveSession({ sender });
      if (error || !info?.practitionerId || !info.facId || !info.identityVerified) return unverified();
      const owner = professional(info.professionalRun);
      if (action !== 'search' && !await current()) return unverified();
      if (action !== 'search' && !owner) return fail('Eloísa no confirmó el RUN profesional.');
      if (action === 'connect') return gateway.connect(owner, sender.tab.id);
      const access = owner && action !== 'search' && await gateway.access(owner);
      if (action !== 'search' && !access) return { link: true };
      const context = await getContext(encId, info, undefined, sender);
      const patient = context.patient;
      const run = String(patient?.run || '').replace(/[.\s]/g, '').toUpperCase();
      if (context.error || !context.patientId || patient?.documentType === 'Pasaporte' || !/^[1-9]\d{5,7}-?[\dK]$/.test(run)) {
        return unverified();
      }
      const rutBody = root.HhrLabViewer.normalizePatientRutBody(run);
      const since = admissionDay(context.admissionDatetime) - 7;
      if (!Number.isFinite(since)) return fail('No se pudo verificar la fecha de ingreso en Eloísa.');
      const inWindow = report => reportDay(report.label) >= since;
      const search = async () => {
        const result = await syslab.search({ rutBody, rutDisplay: rutBody, sender });
        if (result.error) return result;
        if (result.rutBody !== rutBody) return unverified();
        return { ...result, exams: result.exams.filter(exam => reportDay(exam.date) >= since) };
      };
      if (action === 'search') {
        const result = await search();
        return result.error ? result : { ...result, patient };
      }
      const sameUser = async () => {
        if (!await current()) return false;
        const latest = await resolveSession({ sender });
        return !latest.error && latest.info?.identityVerified && latest.info.practitionerId === info.practitionerId &&
          latest.info.facId === info.facId && professional(latest.info.professionalRun) === owner;
      };
      if (action === 'pdf') {
        const { batchId, examId } = message;
        if (!batchId || !examId) return unverified();
        const result = await syslab.readPdf({ batchId, examId, sender },
          (batchRun, date) => batchRun === rutBody && reportDay(date) >= since);
        if (!await sameUser()) return unverified();
        return result.error ? fail(result.error) : { pdfBase64: result.pdfBase64 };
      }
      const episode = await digest(JSON.stringify(['eloisa-v1', info.facId, encId, context.patientId, rutBody]));
      const data = { episode, action: 'labs-' + action };
      if (action === 'select') data.selected = message.selected;
      // Syslab and HHR accept 24 reports per call. HHR retains the 48 newest
      // validated reports, so pending orders must not consume a slot.
      const batchSize = 24, capacity = 48;
      let reports = [];
      if (action === 'sync') {
        const batch = await search();
        if (batch.error) return fail('Verifica tu conexión a Syslab en el Centro HHR.');
        if (!batch.exams.length) return fail('Sin informes desde siete días antes del ingreso.');
        for (let i = 0; i < batch.exams.length && reports.length < capacity; i += batchSize) {
          if (!await sameUser()) return unverified();
          const examIds = batch.exams.slice(i, i + batchSize).map(exam => exam.id);
          const response = await syslab.details({ batchId: batch.batchId, examIds, sender });
          if (response.error) return fail('No se pudieron validar los informes en Syslab.');
          const rows = await compact(response.analysis?.reports);
          reports.push(...rows.filter(inWindow).sort((a, b) => b.at - a.at));
        }
        if (!reports.length) return fail('Sin resultados validados para este resumen.');
        reports = reports.slice(0, capacity);
      }
      let result;
      do {
        if (action !== 'read' && !await sameUser()) return unverified();
        if (action === 'sync') data.reports = reports.splice(0, batchSize);
        result = await gateway.send({ ...data, ...access });
        if (!await sameUser()) return unverified();
        if (['UNAUTHENTICATED', 'PERMISSION_DENIED'].includes(result.code)) return { link: true };
        if (!Array.isArray(result.reports)) return fail('Sin conexión con HHR. Intenta de nuevo.');
      } while (reports.length);
      return { ...result, reports: result.reports.filter(inWindow) };
    };
  }
  root.HhrEpisodeLabs = Object.freeze({ create, professional });
})(globalThis);
