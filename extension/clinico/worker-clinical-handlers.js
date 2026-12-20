/** Extracted clinical handlers and write-recovery authorization for the MV3 service worker. */
(function (root) {
  'use strict';

  const create = deps => {
    const {
      chromeApi,
      fetchWithTimeout,
      bufferToBase64,
      fetchDeviceEvidence,
      fetchDeviceReportBuffer,
      fetchScalesReportWithInfo,
      fetchHistoryScales,
      resolveFichaClinicalSession,
      getClinicalReportContext,
      getFichaFetchInfo,
      verifyEncounterStillHospitalized,
      fetchFichaClaims,
      hasFichaClaim,
      resolveSessionHandoffKind,
      patientFlowRuntime,
      requestForms,
      prescriptionPrint,
      imagingPrint,
      openPdfPrintDialog,
      getClinicalHandoffRuntime,
      getClinicalScoreWriteRuntime,
    } = deps || {};

    const handleDeviceReportRequest = async args => {
      const result = await fetchDeviceEvidence(args);
      if (result.error) return { error: result.error, ...(result.errorCode && { errorCode: result.errorCode }) };
      if (Array.isArray(result.entries)) return { ok: true, entries: result.entries, source: 'json' };
      const bytes = new Uint8Array(result.buffer);
      const firstHex = Array.from(bytes.slice(0, 8))
        .map(b => b.toString(16).padStart(2, '0'))
        .join(' ');
      return {
        ok: true,
        length: result.buffer.byteLength,
        firstHex,
        base64: bufferToBase64(result.buffer),
        source: 'pdf',
      };
    };

    const handleDeviceReportSave = async args => {
      const result = await fetchDeviceReportBuffer(args);
      if (result.error) return { error: result.error };
      const dataUrl = 'data:application/pdf;base64,' + bufferToBase64(result.buffer);
      const filename = `Resumen_diario_${args.encId}_${args.fecha}.pdf`;
      try {
        const id = await chromeApi.downloads.download({
          url: dataUrl,
          filename,
          saveAs: false,
          conflictAction: 'overwrite',
        });
        const downloadOutcome = await new Promise(resolve => {
          const deadline = Date.now() + 30_000;
          let missingTicks = 0;
          const poll = () =>
            chromeApi.downloads.search({ id }, items => {
              if (chromeApi.runtime?.lastError) {
                resolve({ error: chromeApi.runtime.lastError.message || 'Error al consultar la descarga.' });
                return;
              }
              const item = items && items[0];
              if (item && item.state === 'complete') {
                resolve({ ok: true, path: item.filename });
                return;
              }
              if (item && item.state === 'interrupted') {
                resolve({ error: 'La descarga del PDF fue interrumpida.' });
                return;
              }
              if (!item) missingTicks += 1;
              if (missingTicks >= 10 || Date.now() >= deadline) {
                resolve({ error: 'La descarga del PDF excedió el tiempo de espera.' });
                return;
              }
              setTimeout(poll, 200);
            });
          poll();
        });
        if (!downloadOutcome.ok) return { error: downloadOutcome.error };
        return { ok: true, id, path: downloadOutcome.path, length: result.buffer.byteLength };
      } catch (error) {
        return { error: 'No se pudo guardar el PDF: ' + String((error && error.message) || error) };
      }
    };

    const handleScalesReportRequest = async ({ encId, sender }) => {
      await patientFlowRuntime.authorizationReady;
      if (!patientFlowRuntime.canRequestClinicalEpisode(sender, encId)) {
        return {
          error: 'Las escalas no fueron autorizadas para el episodio de esta pestaña.',
          errorCode: 'episode_not_authorized',
        };
      }
      const infoResult = await resolveFichaClinicalSession({ sender });
      return infoResult.error
        ? { error: infoResult.error, errorCode: 'session_required' }
        : fetchScalesReportWithInfo(encId, infoResult.info);
    };

    const handleImagingFormPrintRequest = async ({ encId, localOrder, doc, physician, diagnosis, marks, sender, preview = false }) => {
      const template = requestForms && requestForms.IMAGING_DOCUMENTS[String(doc || '')];
      if (!requestForms || !Object.hasOwn(requestForms.IMAGING_DOCUMENTS, doc)) {
        return { error: 'Documento de imagenología desconocido.' };
      }
      let patient = {};
      let formattedRun;
      if (localOrder) {
        if (
          sender?.id !== chromeApi.runtime.id || sender.frameId !== 0 ||
          !sender.url?.startsWith('https://fichamedico.rayensalud.cl/') ||
          !['blank', 'manual'].includes(localOrder.source)
        ) {
          return { error: 'Origen de orden no válido.' };
        }
        if (localOrder.source === 'manual') {
          for (const [key, limit] of Object.entries({ name: 160, run: 16, birthDate: 10, diagnosis: 180 })) {
            const value = localOrder.patient?.[key];
            if (value != null && (typeof value !== 'string' || value.length > limit)) {
              return { error: 'Datos personalizados no válidos.' };
            }
            patient[key] = value?.trim() || '';
          }
          if (!Object.values(patient).some(Boolean)) {
            return { error: 'Completa un dato o elige Sin identificación.' };
          }
        }
      } else {
        if (diagnosis != null && (typeof diagnosis !== 'string' || diagnosis.length > 180)) {
          return { error: 'Diagnóstico no válido.' };
        }
        const context = await getClinicalReportContext(encId, null, null, sender);
        if (context.error) return context;
        patient = {
          ...(context.patient || {}),
          ...(typeof diagnosis === 'string' ? { diagnosis: diagnosis.trim() } : {}),
        };
        formattedRun = (patient.documentType !== 'Pasaporte' && prescriptionPrint.formatRun(patient.run)) ||
          String(patient.run || '');
      }
      const view = requestForms.buildPatientView(patient, formattedRun);
      try {
        const templateResponse = await fetchWithTimeout(chromeApi.runtime.getURL(template.pdf));
        if (!templateResponse.ok) return { error: 'No se pudo leer la plantilla del formulario.' };
        const bytes = await imagingPrint.fill(template, await templateResponse.arrayBuffer(), view, physician, marks);
        return openPdfPrintDialog({
          buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          preview,
          sender,
          filename: template.id + '-imagenologia.pdf',
        });
      } catch (error) {
        return { error: 'No se pudo generar el formulario: ' + String((error && error.message) || error) };
      }
    };

    const handleHistoryScalesRequest = async ({ encId, censusDate, lookbackDays }) => {
      const infoResult = await resolveFichaClinicalSession();
      if (infoResult.error) return infoResult;
      return fetchHistoryScales({ encId, censusDate, lookbackDays, info: infoResult.info });
    };

    const authorizeClinicalWriteRecovery = async ({ kind, encId, requiredHandoffKind }) => {
      const infoResult = await getFichaFetchInfo();
      if (infoResult.error) return infoResult;
      const info = infoResult.info;
      const sessionHandoffKind = resolveSessionHandoffKind(info);
      const roleMatchesRecovery = kind === 'handoff'
        ? sessionHandoffKind === requiredHandoffKind
        : sessionHandoffKind === 'nursing';
      if (!info.identityVerified || !/^\d+$/.test(String(info.practitionerRoleId || '')) || !roleMatchesRecovery) {
        return {
          error: kind === 'handoff'
            ? 'No se pudo verificar una sesión médica o de enfermería.'
            : 'No se pudo verificar una sesión activa de enfermería.',
        };
      }
      const activeEncounter = await verifyEncounterStillHospitalized(encId, info);
      if (activeEncounter.error) return activeEncounter;
      const claimsResult = await fetchFichaClaims(info);
      if (claimsResult.error) return claimsResult;
      if (kind === 'handoff') {
        if (!hasFichaClaim(claimsResult, 'Ver_Cambio_Turno')) {
          return { error: 'El perfil no tiene permiso para verificar entregas de turno.' };
        }
      } else if (!hasFichaClaim(claimsResult, 'Ver_Instrumento_Evaluacion')) {
        return { error: 'El perfil no tiene permiso para verificar instrumentos.' };
      }
      return { info };
    };

    const readClinicalWriteRecoveryReview = async ({ kind, encId, instrument, info }) => {
      if (kind === 'handoff') {
        return getClinicalHandoffRuntime().readRecoveryReview({ encId, info });
      }
      return getClinicalScoreWriteRuntime().readRecoveryReview({ encId, instrument, info });
    };

    return Object.freeze({
      handleDeviceReportRequest,
      handleDeviceReportSave,
      handleScalesReportRequest,
      handleImagingFormPrintRequest,
      handleHistoryScalesRequest,
      authorizeClinicalWriteRecovery,
      readClinicalWriteRecoveryReview,
    });
  };

  const api = Object.freeze({ create });
  root.HhrWorkerClinicalHandlers = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
