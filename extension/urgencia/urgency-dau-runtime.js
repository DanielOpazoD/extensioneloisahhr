/** Urgencia DAU reader runtime: page adapter, source, session page, API, and workflow. */

(function (root) {
  'use strict';
  // Self-contained: chrome.scripting serializes this function into the native page.
  const readPdfInPage = async ({ patientRun, attentionId }) => {
    const fail = code => { throw { dauCode: code }; };
    const cleanRun = value => String(value || '').replace(/[^0-9k]/gi, '').toUpperCase();
    const positiveId = value => /^[1-9]\d*$/.test(String(value));
    const sameId = (left, right) => positiveId(left) && String(left) === String(right);
    try {
      if (location.origin !== 'https://urgencia.saludenred.cl' ||
          !location.pathname.startsWith('/Emergency/')) fail('LOGIN');
      const injector = window.angular?.element(document.body).injector();
      if (!injector) fail('LOGIN');
      const login = injector.get('loginService');
      const owner = () => `${login.getCurrentFacility()?.Id}:${login.getCurrentStaffMember()?.Id}`;
      const initialOwner = owner();
      if (!/^[1-9]\d*:[1-9]\d*$/.test(initialOwner)) fail('LOGIN');
      const assertOwner = () => { if (owner() !== initialOwner) fail('SESSION'); };
      const deadline = Date.now() + 60000;
      const http = injector.get('$http');
      const read = async (url, options = {}) => {
        assertOwner();
        const target = new URL(url, location.href);
        if (target.origin !== 'https://api.saludenred.cl' || !target.pathname.startsWith('/api/'))
          fail('CONTRACT');
        const remaining = deadline - Date.now();
        if (remaining <= 0) fail('READ');
        const response = await http.get(target.href, { ...options, timeout: remaining });
        assertOwner();
        if (response.status !== 200) fail('READ');
        return response;
      };
      const searchUrl = injector.get('API').ADMISSIONS.BY_IDENT('Rut', patientRun, 0, null);
      const withinDeadline = async work => {
        const remaining = deadline - Date.now();
        if (remaining <= 0) fail('READ');
        let timer;
        try {
          return await Promise.race([work(), new Promise((_, reject) => {
            timer = setTimeout(() => reject({ dauCode: 'READ' }), remaining);
          })]);
        } finally { clearTimeout(timer); }
      };
      const verifyLoaded = (admission, expected) => {
        const patient = admission.Patient, care = admission.PatientCare;
        if (!patient || !care) fail('IDENTITY');
        if (admission.IsDeleted || patient.IsDeleted || care.IsDeleted || care.IsEmergency !== true ||
            cleanRun(patient.Rut) !== patientRun || !sameId(care.Id, attentionId) ||
            !sameId(patient.Id, expected.patientId) || !sameId(admission.Id, expected.admissionId) ||
            !sameId(care.IdPatient, expected.patientId) || !sameId(care.IdEmergencyAdmission, expected.admissionId))
          fail('IDENTITY');
        if (!sameId(care.IdHealthCareCenter, initialOwner.split(':')[0])) fail('FACILITY');
      };
      const verifiedAdmission = async rows => {
        if (!Array.isArray(rows)) fail('IDENTITY');
        const matches = rows.filter(row => {
          const patient = row?.Patient, care = row?.PatientCare;
          if (!patient || !care) return false;
          return !row.IsDeleted && !care.IsDeleted && !patient.IsDeleted &&
            positiveId(row.Id) && positiveId(patient.Id) && sameId(care.Id, attentionId) &&
            cleanRun(patient.Rut) === patientRun;
        });
        if (matches.length !== 1) fail('IDENTITY');
        if (!sameId(matches[0].IdFacility, initialOwner.split(':')[0])) fail('FACILITY');
        const expected = { patientId: matches[0].Patient.Id, admissionId: matches[0].Id };
        const admission = injector.get('EmergencyAdmissionService').newResource(matches[0]);
        assertOwner();
        // Historical summaries have default care fields; the official report modal hydrates them first.
        await withinDeadline(() => injector.get('PatientCareService').loadFull(admission, true));
        assertOwner();
        verifyLoaded(admission, expected);
        return admission;
      };
      const officialReport = admission => {
        const reportUrl = injector.get('$filter')('DAUReport')(admission.PatientCare);
        const report = new URL(reportUrl, location.href);
        const expected = { nodId: admission.PatientCare.IdHealthCareCenter,
          iurgId: admission.Id, atenId: admission.PatientCare.Id };
        if (report.origin !== 'https://api.saludenred.cl' || report.pathname !== '/api/reportes/DAU_C.pdf')
          fail('CONTRACT');
        for (const [key, value] of Object.entries(expected))
          if (!/^\d+$/.test(String(value)) || report.searchParams.getAll(key).length !== 1 ||
              report.searchParams.get(key) !== String(value)) fail('CONTRACT');
        // Rayen's DAU filter passes PatientCare.IdPatient as uspId, not the active staff ID.
        if (report.searchParams.getAll('uspId').length !== 1 ||
            !sameId(report.searchParams.get('uspId'), admission.Patient.Id)) fail('CONTRACT');
        return report.href;
      };
      const encodePdf = pdf => {
        const bytes = new Uint8Array(pdf.data);
        if (bytes.length < 5 || bytes.length > 15000000 ||
            String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-' ||
            !/^application\/pdf(?:;|$)/i.test(pdf.headers('content-type') || '')) fail('PDF');
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192)
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(binary);
      };
      const response = await read(searchUrl);
      const admission = await verifiedAdmission(response.data);
      const pdf = await read(officialReport(admission), { responseType: 'arraybuffer' });
      const base64 = encodePdf(pdf);
      assertOwner();
      return { ok: true, base64 };
    } catch (error) {
      return { ok: false, code: error?.dauCode || ([401, 403].includes(error?.status) ? 'LOGIN' : 'READ') };
    }
  };
  root.HhrUrgencyDauPage = { readPdfInPage };
})(typeof self !== 'undefined' ? self : globalThis);

/** Chooses a native API session or an already-open Urgencias tab with the same delivery fences. */
(function (root) {
  'use strict';
  const messages = {
    LOGIN: 'Inicia sesión en Urgencias aquí para descargar el DAU oficial.',
    SESSION: 'La sesión clínica cambió. Reintenta la descarga.',
    IDENTITY: 'Urgencias no permite verificar el DAU de esta atención y paciente.',
    FACILITY: 'La atención corresponde a otro establecimiento de Urgencias.',
    CONTRACT: 'Rayen Urgencias no entregó un enlace de DAU válido.',
    PDF: 'Rayen Urgencias no entregó un PDF válido. Reintenta.',
    READ: 'No se pudo descargar el DAU oficial desde Rayen Urgencias. Reintenta.',
  };
  const fail = code => { throw Object.assign(new Error(messages[code] || messages.READ), { dauCode: code }); };
  const pdfBytesFor = result => {
    if (!result?.ok) fail(result?.code || 'READ');
    if (typeof result.base64 !== 'string' || result.base64.length > 20000000 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(result.base64)) fail('PDF');
    const bytes = root.HhrExtensionRuntime?.base64ToArrayBuffer
      ? new Uint8Array(root.HhrExtensionRuntime.base64ToArrayBuffer(result.base64))
      : Uint8Array.from(atob(result.base64), char => char.charCodeAt(0));
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') fail('PDF');
    return bytes;
  };
  const create = ({ chrome, native }) => {
    const nativeTab = async () => (await chrome.tabs.query({ url: 'https://urgencia.saludenred.cl/Emergency/*' }))
      .filter(t => t.id && /^https:\/\/urgencia\.saludenred\.cl\/Emergency\//.test(t.url || ''))
      .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    const readTab = async ({ patientRun, attentionId, assertAuthorization }) => {
      const tab = await nativeTab();
      if (!tab) fail('LOGIN');
      await assertAuthorization();
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id },
        world: 'MAIN', func: root.HhrUrgencyDauPage.readPdfInPage, args: [{ patientRun, attentionId }] });
      await assertAuthorization();
      return pdfBytesFor(results?.[0]?.result);
    };
    const read = async ({ patientRun, attentionId, assertAuthorization, sender }) => {
      const session = await native?.sessionFor(sender);
      const assertCurrent = async () => {
        try { await assertAuthorization(); } catch { fail('SESSION'); }
        if (session) await session.assertCurrent();
      };
      await assertCurrent();
      try {
        const bytes = session
          ? await native.readDau({ patientRun, attentionId, session, assertCurrent })
          : await readTab({ patientRun, attentionId, assertAuthorization: assertCurrent });
        return { bytes, assertCurrent };
      } catch (error) {
        const code = error?.dauCode;
        if (!native || !['LOGIN', 'FACILITY', 'IDENTITY'].includes(code)) throw new Error(messages[code] || messages.READ);
        await assertAuthorization();
        if (session) await native.remove(session.id);
        const result = await native.begin(sender);
        return { ...result, error: messages[code],
          auth: { ...result.auth, ...(code === 'LOGIN' ? {} : { reason: 'profile' }) } };
      }
    };
    return { read, nativeTab };
  };
  root.HhrUrgencyDauSource = { create, messages };
})(typeof self !== 'undefined' ? self : globalThis);

/** Read-only authentication check for an already-open native page; returns no credentials. */
(function (root) {
  'use strict';
  // Self-contained because chrome.scripting serializes this function into the native page.
  const isUsable = async () => {
    let timer;
    try {
      if (location.origin !== 'https://urgencia.saludenred.cl' ||
          !location.pathname.startsWith('/Emergency/')) return false;
      const login = window.angular?.element(document.body).injector()?.get('loginService');
      const owner = () => `${login.getCurrentFacility()?.Id}:${login.getCurrentStaffMember()?.Id}`;
      const initialOwner = owner();
      if (!/^[1-9]\d*:[1-9]\d*$/.test(initialOwner) || !login.isStaffMemberLogged()) return false;
      const [facilityId, staffId] = initialOwner.split(':');
      // Native validToken checks /api/verifyToken; it does not read patients or reports.
      const valid = await Promise.race([
        login.validToken(staffId, facilityId),
        new Promise(resolve => { timer = setTimeout(() => resolve(false), 2500); }),
      ]);
      return valid === true && owner() === initialOwner;
    } catch { return false; }
    finally { clearTimeout(timer); }
  };
  root.HhrUrgencySessionPage = { isUsable };
})(typeof self !== 'undefined' ? self : globalThis);

/** Resolve the selected native care before constructing the five official report parameters. */
(function (root) {
  'use strict';
  const { fail, positiveId, sameId } = root.HhrUrgencyApi;
  const assertCare = (care, { attentionId, row, facilityId }) => {
    if (care?.IsDeleted || care?.IsEmergency !== true || !sameId(care?.Id, attentionId) ||
        !sameId(care?.IdPatient, row.Patient.Id) || !sameId(care?.IdEmergencyAdmission, row.Id) ||
        !sameId(care?.IdHealthCareCenter, facilityId)) fail('IDENTITY');
  };
  const create = ({ api, normalizeRun }) => {
    const read = async ({ patientRun, attentionId, session: auth, assertCurrent }) => {
      const options = { token: auth.token, assertCurrent };
      const query = new URLSearchParams({ Rut: patientRun, IdIdentificationType: '0' });
      const rows = await api.read(`/api/emergencyAdmissionsByPatient/?${query}`, options);
      if (!Array.isArray(rows)) fail('IDENTITY');
      const matches = rows.filter(row => !row?.IsDeleted && !row?.Patient?.IsDeleted &&
        !row?.PatientCare?.IsDeleted && normalizeRun(row?.Patient?.Rut) === patientRun &&
        sameId(row?.PatientCare?.Id, attentionId));
      if (matches.length !== 1) fail('IDENTITY');
      const row = matches[0];
      if (!sameId(row.IdFacility, auth.facilityId)) fail('FACILITY');
      if (!positiveId(row.Id) || !positiveId(row.Patient.Id)) fail('IDENTITY');
      const care = await api.read(`/api/healthCareCenter/${auth.facilityId}/emergencyAdmissions/${row.Id}/encounters/${attentionId}`, options);
      assertCare(care, { attentionId, row, facilityId: auth.facilityId });
      // Rayen's public report configuration uses TIME_DIFFERENCE=0; no date is inferred here.
      const report = new URLSearchParams({ timeDifference: '0', nodId: auth.facilityId,
        iurgId: String(row.Id), atenId: String(care.Id), uspId: String(row.Patient.Id) });
      return await api.read(`/api/reportes/DAU_C.pdf?${report}`, { ...options, pdf: true });
    };
    return { read };
  };
  root.HhrUrgencyDauApi = { create };
})(typeof self !== 'undefined' ? self : globalThis);

/** Official DAU reads use an existing native tab or the extension's isolated login. */
(function (root) {
  'use strict';
  const messages = root.HhrUrgencyDauSource.messages;
  const readPdfInPage = root.HhrUrgencyDauPage.readPdfInPage;
  const create = ({ chrome, downloadPdfBuffer, native }) => {
    const source = root.HhrUrgencyDauSource.create({ chrome, native });
    const hasUsableNativeTab = async () => {
      const tab = await source.nativeTab();
      if (!tab) return false;
      try {
        const results = await chrome.scripting.executeScript({ target: { tabId: tab.id },
          world: 'MAIN', func: root.HhrUrgencySessionPage.isUsable });
        return results?.[0]?.result === true;
      } catch { return false; }
    };
    const prepareLogin = async sender => {
      if (!native || await native.sessionFor(sender) || await hasUsableNativeTab()) return null;
      return await native.begin(sender);
    };
    const download = async ({ patientRun, attentionId, assertAuthorization, sender }) => {
      if (!/^[0-9]+[0-9K]$/.test(patientRun || '') || !/^\d+$/.test(attentionId || ''))
        throw new Error(messages.IDENTITY);
      const result = await source.read({ patientRun, attentionId, assertAuthorization, sender });
      if (result.auth) return result;
      const bytes = result.bytes;
      await result.assertCurrent();
      const downloaded = await downloadPdfBuffer({ buffer: bytes.buffer, filename: `DAU_${attentionId}.pdf`, saveAs: true });
      if (downloaded?.ok !== true || !Number.isInteger(downloaded.downloadId)) throw new Error(messages.READ);
      return { ok: true, opened: true };
    };
    return { download, prepareLogin };
  };
  root.HhrUrgencyDau = { create, readPdfInPage };
})(typeof self !== 'undefined' ? self : globalThis);
