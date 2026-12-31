/** Domain-grouped MV3 service worker message routes table. */
(function (root) {
  'use strict';

  const runtimeRoute = (handle, fallback) => Object.freeze({ handle, fallback });

  const create = ctx => {
    const M = ctx.messages;
    const hb = ctx.healthHeartbeat;
    return Object.freeze({
      // --- Ficha UI, worklists, templates & utility routes ---
      [M.LOAD_CENTER_BUNDLE]: runtimeRoute(
        (message, sender) => ctx.handleLoadCenterBundle(message, sender),
        'No se pudo cargar el paquete solicitado.'
      ),
      [M.HOSPITALIZED_ROSTER_REQUEST]: runtimeRoute(ctx.hospitalizedRoster, 'No se pudo leer la lista de hospitalizados.'),
      [M.EVOLUTION_REFERENCE]: runtimeRoute(ctx.evolutionReference, 'No se pudo consultar la ficha.'),
      [M.EVOLUTION_NOTES_REQUEST]: runtimeRoute(ctx.evolutionNotes.handle, 'No se pudieron leer las evoluciones.'),
      [M.CLINICAL_CHECKLIST]: runtimeRoute(ctx.clinicalChecklists.handle, 'No se pudo conectar la pauta con HHR.'),
      [M.TREATMENT_VALIDATION]: runtimeRoute(ctx.treatmentValidator.handle, 'No se pudo leer la validación.'),
      [M.NURSE_TEMPLATES]: runtimeRoute(ctx.nurseTemplates, 'Sin plantillas.'),
      [M.FICHA_MEMORY]: runtimeRoute(ctx.fichaMemory, 'Sin memoria.'),
      [M.RAPA_NUI_WEATHER]: runtimeRoute(ctx.fetchForecast, 'Pronóstico no disponible.'),
      [M.DAILY_BIRTHS]: runtimeRoute(ctx.readDailyBirths, 'Nacimientos no disponibles.'),
      [M.EXTENSION_RELEASE_STATUS]: runtimeRoute(ctx.releaseCheck.status, 'Versión publicada no disponible.'),
      [M.NURSING_HANDOFF_TABLE]: runtimeRoute(ctx.nursingHandoffPilot.table, 'No se pudo comprobar la conexión a HHR.'),
      [M.NURSING_HANDOFF_OPEN]: runtimeRoute(ctx.nursingHandoffPilot.start, 'No se pudo abrir la entrega.'),
      [M.NURSING_HANDOFF_EDITOR]: runtimeRoute(ctx.nursingHandoffPilot.operate, 'No se pudo acceder a la entrega.'),
      [M.WORKLIST_RETURN_CONTEXT]: runtimeRoute(ctx.worklistReturnHandle, 'No se pudo recuperar la posición de la lista.'),
      [M.WORKLIST_CUDYR_LAST]: runtimeRoute(ctx.worklistCudyrLast, 'No se pudo verificar el último CUDYR.'),
      [M.WORKLIST_PATIENT_EDIT]: runtimeRoute(ctx.worklistPatientEditor.start, 'No se pudo abrir Gestión de Camas.'),
      [M.WORKLIST_EDITOR_READY]: runtimeRoute(ctx.worklistPatientEditor.resume, 'No se pudo abrir el editor de Gestión de Camas.'),
      [M.WORKLIST_DOCUMENT_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.clinicalReportRuntime.printWorklistDocument({ ...message, sender }),
        'No se pudo imprimir el documento de este episodio.'
      ),

      // --- Health, runtime generation & connection repair ---
      [M.EXTENSION_HEALTH_REQUEST]: runtimeRoute(
        message => (message?.push === true ? hb.pushNow('hhr-resumed') : ctx.handleExtensionHealth(message)),
        'No se pudo verificar el estado de la extensión.'
      ),
      [M.EXTENSION_RUNTIME_CONTEXT_REQUEST]: runtimeRoute(
        (_message, sender) => ctx.getRuntimeContextForSender(sender),
        'No se pudo identificar la generación vigente de la extensión.'
      ),
      [M.EXTENSION_DIAGNOSTIC_REQUEST]: runtimeRoute(
        (_message, sender) => ctx.handleExtensionDiagnostic(sender),
        'No se pudo generar el diagnóstico técnico.'
      ),
      [M.REPORT_DEGRADATION]: runtimeRoute(
        (message, sender) => ctx.handleReportDegradation(message, sender),
        'No se pudo registrar el evento de degradación.'
      ),
      [M.ELOISA_DRIFT_REPORT]: runtimeRoute(
        (message, sender) => ctx.handleEloisaDriftReport(message, sender),
        'No se pudo registrar el reporte estructural de Eloísa.'
      ),
      [M.EXTENSION_POLICY_SYNC]: runtimeRoute(
        message => ctx.featurePolicy.syncFromHhr({
          policy: message.policy,
          adminPilot: message.adminPilot === true,
          ...(typeof message.adminSession === 'boolean' ? { adminSession: message.adminSession } : {}),
        }),
        'No se pudo actualizar la política de módulos de la extensión.'
      ),
      [M.EXTENSION_POLICY_STATUS]: runtimeRoute(async (message, sender) => {
        if (message?.clearDrift === true) {
          await ctx.featurePolicy.ready;
          if (ctx.featurePolicy.isAdminSession?.()) await ctx.clearEloisaDrift?.();
        }
        return ctx.featurePolicy.getStatus(message, sender);
      }, 'No se pudo leer la política de módulos de la extensión.'),
      [M.EXTENSION_ROLE_REPORT]: runtimeRoute(
        (message, sender) => ctx.featurePolicy.reportTabRole(sender?.tab?.id, message.role),
        'No se pudo registrar el rol clínico de la pestaña.'
      ),
      [M.CARE_USAGE_AUDIT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.careUsageAuditRuntime.handleRequest(message, sender),
        'No se pudo generar la estadística de cuidados.'
      ),
      [M.CONNECTION_REPAIR_REQUEST]: runtimeRoute(
        hb.pushAfter(() => ctx.connectionRepairRuntime.repair(), 'connection-repair', result => result?.report),
        'No se pudo preparar una conexión limpia con Eloísa.'
      ),
      [M.OPEN_PAGE_REQUEST]: runtimeRoute(
        message => ctx.connectionRepairRuntime.openOrFocusPage(message.target),
        'No se pudo abrir la página solicitada.'
      ),
      [M.GC_SESSION_CAPTURED]: runtimeRoute(
        hb.pushAfter((message, sender) => ctx.captureGestionCamasSession(message.info, sender), 'gc-captured'),
        'No se pudo conservar la sesión temporal de Gestión de Camas.'
      ),
      [M.GC_DOCUMENT_READY]: runtimeRoute(
        hb.pushAfter((_message, sender) => ctx.handleGestionCamasDocumentReady(sender), 'gc-document-ready'),
        'No se pudo restaurar el intento de conexión de Gestión de Camas.'
      ),
      [M.GC_CONNECT_REQUEST]: runtimeRoute(
        message => ctx.handleConnectGestionCamas({ renew: message.renew === true }),
        'No se pudo abrir Gestión de Camas.'
      ),
      [M.GC_DISCONNECT_REQUEST]: runtimeRoute(
        hb.pushAfter(() => { ctx.recentBedsSlot.clear(); return ctx.handleDisconnectGestionCamas(); }, 'gc-disconnected'),
        'No se pudo olvidar la conexión de Gestión de Camas.'
      ),
      [M.HHR_SESSION_CHANGED]: runtimeRoute(hb.pushAfter(async (_message, sender) => {
        ctx.invalidateFetchInfoCache?.();
        ctx.clearClaimsCache?.();
        ctx.clearPatientContextCaches?.();
        ctx.auditDocumentsRuntime.cancelAll();
        await ctx.featurePolicy?.clearAdminPilot?.();
        try { return await ctx.patientFlowRuntime.revokeAuthorization(sender); }
        finally {
          await ctx.urgencyAuth.revoke(sender);
          await ctx.pabellonAuth?.revoke?.();
          ctx.pabellonClient?.clearCaches?.();
        }
      }, 'hhr-session-changed'), ''),

      // --- Census sync, Gestão de Camas & discharge reports ---
      [M.SNAPSHOT_REQUEST]: runtimeRoute(
        hb.pushAfter((_message, sender) => ctx.readAuthorizedSnapshot(sender), 'snapshot-read'),
        'No se pudo leer el censo de Ficha Médico.'
      ),
      [M.SYNC_BUNDLE_REQUEST]: runtimeRoute(
        hb.pushAfter((message, sender) => ctx.handleSyncBundleRequest(message, sender), 'sync-bundle'),
        'No se pudo capturar Ficha Médico y Gestión de Camas en una misma sincronización.'
      ),
      [M.SYNC_BUNDLE_CANCEL]: runtimeRoute(
        message => ctx.syncBundleCancellation.cancel(message.requestId),
        'No se pudo cancelar la captura sincronizada.'
      ),
      [M.OPEN_ENCOUNTER_REQUEST]: runtimeRoute(
        message => ctx.handleOpenEncounter(message.encId, message.routeHint),
        'No se pudo abrir el episodio clínico.'
      ),
      [M.EGRESO_LOOKUP_REQUEST]: runtimeRoute(
        async (message, sender) => ({ ...(await ctx.handleEgresoLookup(message.runs, message.targets, sender)), reqId: message.reqId }),
        'No se pudo consultar el egreso.'
      ),
      ...ctx.monthlyCudyrRoutes(runtimeRoute),
      [M.STATISTICAL_DISCHARGE_REPORT_REQUEST]: runtimeRoute(
        message => ctx.handleStatisticalDischargeReportDownload({ encId: message.encId }),
        'No se pudo descargar el informe estadístico de egreso.'
      ),
      [M.STATISTICAL_DISCHARGE_EVIDENCE_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleStatisticalDischargeEvidenceRead({ encId: message.encId, sender }),
        'No se pudo leer el informe estadístico de egreso.'
      ),
      [M.CUDYR_CATEGORIES_REQUEST]: runtimeRoute(
        message => ctx.handleCudyrCategoriesRequest({ expectedEncounterIds: message?.expectedEncounterIds }),
        'No se pudo consultar CUDYR.'
      ),

      // --- Clinical reads, panels, devices, scales & antecedents ---
      [M.PATIENT_DOCUMENT_MANAGER_REQUEST]: runtimeRoute(
        (message, sender) => ctx.patientDocumentManagerRuntime.handleRequest({ ...message, sender }),
        'No se pudo consultar el Gestor documental.'
      ),
      [M.DEVICE_REPORT_REQUEST]: runtimeRoute(
        message => ctx.clinicalHandlers.handleDeviceReportRequest({
          encId: message.encId, fecha: message.fecha, acceptEntries: message.acceptEntries === true,
        }),
        'No se pudo leer el reporte de dispositivos.'
      ),
      [M.PATIENT_FLOW_REPORT_REQUEST]: ctx.patientFlowRuntime.route,
      [M.DEVICE_REPORT_SAVE]: runtimeRoute(
        message => ctx.clinicalHandlers.handleDeviceReportSave({ encId: message.encId, fecha: message.fecha }),
        'No se pudo guardar el reporte de dispositivos.'
      ),
      [M.SCALES_REPORT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.clinicalHandlers.handleScalesReportRequest({ encId: message.encId, sender }),
        'No se pudo leer el reporte de escalas.'
      ),
      [M.PATIENT_HEADER_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handlePatientHeaderRequest({ encId: message.encId, sender }),
        'No se pudo identificar al paciente.'
      ),
      [M.MANUAL_PATIENT_CODE_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleManualPatientCodeRequest({ encId: message.encId, sender }),
        'No se pudo preparar el código manual del paciente.'
      ),
      [M.CENSUS_LIST_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleCensusListRequest({ currentEncId: message.currentEncId, sender }),
        'No se pudo leer el censo de hospitalizados.'
      ),
      [M.VITALS_CENSUS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleVitalsCensusRequest({ currentEncId: message.currentEncId, sender }),
        'No se pudieron leer los signos vitales del censo.'
      ),
      [M.HISTORY_SCALES_REQUEST]: runtimeRoute(
        message => ctx.clinicalHandlers.handleHistoryScalesRequest({
          encId: message.encId, censusDate: message.censusDate, lookbackDays: message.lookbackDays,
        }),
        'No se pudo leer el historial de escalas.'
      ),
      [M.PATIENT_CLINICAL_BUNDLE_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handlePatientClinicalBundleRequest({ ...message, sender }),
        'No se pudo leer el paquete clínico del paciente.'
      ),
      [M.CLINICAL_PANEL_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleClinicalPanelRequest({ ...message, sender }),
        'No se pudo cargar el panel clínico.'
      ),
      [M.CLINICAL_ANTECEDENTS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.clinicalAntecedentsRuntime.handleRequest({ ...message, sender }),
        'No se pudieron consultar los antecedentes.'
      ),

      // --- Surgical operative protocols (Gestion Quirurgica / Pabellon) ---
      [M.SURGICAL_PROTOCOL_REQUEST]: runtimeRoute(
        (message, sender) => ctx.pabellonClient.handleRequest(message, sender),
        'No se pudo consultar el protocolo operatorio.'
      ),
      [M.PABELLON_AUTH_REQUEST]: runtimeRoute(
        (message, sender) => ctx.pabellonAuth.handle(message, sender),
        'No se pudo completar el acceso a Gestión Quirúrgica.'
      ),

      // --- Syslab external integration ---
      [M.EPISODE_LABS_REQUEST]: runtimeRoute(ctx.episodeLabs, 'No se pudo consultar el resumen de laboratorio.'),
      [M.LAB_SEARCH_REQUEST]: runtimeRoute(
        (message, sender) => ctx.syslabRuntime.search({ ...message, sender }),
        'No se pudieron buscar los exámenes de laboratorio.'
      ),
      [M.SYSLAB_STATUS_REQUEST]: runtimeRoute(
        message => ctx.syslabRuntime.currentSession({ verifyNetwork: message.verifyNetwork === true }),
        'No se pudo comprobar la conexión con Syslab.'
      ),
      [M.SYSLAB_LOGIN_REQUEST]: runtimeRoute(
        message => ctx.syslabRuntime.login({ username: message.username, password: message.password }),
        'No se pudo iniciar sesión en Syslab.'
      ),
      [M.LAB_DETAILS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.syslabRuntime.details({ batchId: message.batchId, examIds: message.examIds, sender }),
        'No se pudieron analizar los informes de laboratorio.'
      ),
      [M.LAB_PDF_OPEN_REQUEST]: runtimeRoute(
        (message, sender) => ctx.syslabRuntime.openPdf({ ...message, sender }),
        'No se pudo abrir el informe de laboratorio.'
      ),
      [M.LAB_PDF_BUNDLE_DOWNLOAD_REQUEST]: runtimeRoute(
        (message, sender) => ctx.syslabRuntime.downloadPdfBundle({ ...message, sender }),
        'No se pudieron descargar los informes de laboratorio.'
      ),

      // --- Documents, prescriptions, imaging & audit printing ---
      [M.DOCUMENT_PREVIEW_REQUEST]: runtimeRoute(
        (message, sender) => ctx.documentPreviewJobs.handle(message, sender),
        'No se pudo abrir el documento preparado.'
      ),
      [M.LOCAL_IMAGING_FORM_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.clinicalHandlers.handleImagingFormPrintRequest({
          localOrder: { source: message.source, patient: message.patient },
          doc: message.doc, physician: message.physician, marks: message.marks, sender,
        }),
        'No se pudo imprimir el formulario de imagenología.'
      ),
      [M.IMAGING_FORM_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.clinicalHandlers.handleImagingFormPrintRequest({
          encId: message.encId, doc: message.doc, physician: message.physician,
          diagnosis: message.diagnosis, marks: message.marks, sender, preview: message.preview,
        }),
        'No se pudo imprimir el formulario de imagenología.'
      ),
      [M.PRESCRIPTION_OPTIONS_REQUEST]: runtimeRoute(
        message => ctx.handlePrescriptionOptionsRequest({ encId: message.encId }),
        'No se pudieron preparar las opciones de receta.'
      ),
      [M.PRESCRIPTION_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handlePrescriptionPrintRequest({
          encId: message.encId, selectionKey: message.selectionKey,
          printFormat: message.printFormat, preview: message.preview, sender,
        }),
        'No se pudo generar la receta.'
      ),
      [M.EPICRISIS_CORRECTED_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleCorrectedEpicrisisPrintRequest({ sender, pdfBase64: message.pdfBase64, patientRun: message.patientRun }),
        'No se pudo preparar el alta médica corregida.'
      ),
      [M.NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleNursingMedicalEpicrisisPrintRequest({ ...message, sender }),
        'No se pudo imprimir la epicrisis médica.'
      ),
      [M.AUDIT_DOCUMENTS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.auditDocumentsRuntime.handleRequest({ ...message, sender }),
        'No se pudieron descargar los documentos para auditoría.'
      ),
      [M.AUDIT_DOCUMENTS_CANCEL]: runtimeRoute(
        message => ctx.auditDocumentsRuntime.cancel(message.requestId),
        'No se pudo cancelar la descarga para auditoría.'
      ),
      [M.EXAM_REQUEST_COMBINE_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleExamRequestCombinePrint({
          encId: message.encId, diteIds: message.diteIds, requests: message.requests, sender,
        }),
        'No se pudieron combinar las solicitudes de laboratorio.'
      ),
      [M.HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleHospitalizedPrescriptionOptionsRequest({ currentEncId: message.currentEncId, sender }),
        'No se pudieron revisar las recetas de pacientes hospitalizados.'
      ),
      [M.HOSPITALIZED_PRESCRIPTION_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleHospitalizedPrescriptionPrintRequest({
          batchId: message.batchId, encIds: message.encIds, printFormat: message.printFormat, preview: message.preview, sender,
        }),
        'No se pudo generar la impresión de pacientes hospitalizados.'
      ),
      [M.INDICATIONS_PRINT_REQUEST]: runtimeRoute(
        message => ctx.handleIndicationsPrintRequest({ encId: message.encId }),
        'No se pudieron preparar las indicaciones.'
      ),
      [M.HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleHospitalizedIndicationsOptionsRequest({
          currentEncId: message.currentEncId, sender,
        }),
        'No se pudieron revisar las indicaciones de pacientes hospitalizados.'
      ),
      [M.HOSPITALIZED_INDICATIONS_PRINT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleHospitalizedIndicationsPrintRequest({
          batchId: message.batchId, encIds: message.encIds, sender,
        }),
        'No se pudo generar la impresión de indicaciones.'
      ),
      [M.HOSPITALIZED_REGIMEN_OPTIONS_REQUEST]: runtimeRoute(
        message => ctx.handleHospitalizedRegimenOptionsRequest({ currentEncId: message.currentEncId }),
        'No se pudieron revisar los regímenes hospitalizados.'
      ),
      [M.HOSPITALIZED_REGIMEN_PRINT_REQUEST]: runtimeRoute(
        (_message, sender) => ctx.handleHospitalizedRegimenPrintRequest(sender),
        'No se pudo generar el reporte de regímenes.'
      ),

      // --- Clinical writes (handoff, scores & write recovery) ---
      [M.HANDOFF_OPTIONS_REQUEST]: runtimeRoute(
        message => ctx.handleHandoffOptionsRequest({ currentEncId: message.currentEncId }),
        'No se pudo cargar la entrega de turno.'
      ),
      [M.HANDOFF_SAVE_REQUEST]: runtimeRoute(
        message => ctx.handleHandoffSaveRequest({ batchId: message.batchId, encId: message.encId, observation: message.observation }),
        'No se pudo completar el guardado de la entrega de turno.'
      ),
      [M.HANDOFF_REPORT_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleHandoffReportRequest({ sender, nurseStationId: message.nurseStationId }),
        'No se pudo preparar el reporte de turno.'
      ),
      [M.SCORES_OPTIONS_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleScoresOptionsRequest({ currentEncId: message.currentEncId, sender }),
        'No se pudieron cargar los instrumentos clínicos.'
      ),
      [M.SCORE_FORM_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleScoreFormRequest({
          batchId: message.batchId, encId: message.encId, instrument: message.instrument, sender,
        }),
        'No se pudo cargar el formulario clínico.'
      ),
      [M.SCORE_SAVE_REQUEST]: runtimeRoute(
        (message, sender) => ctx.handleScoreSaveRequest({
          batchId: message.batchId, encId: message.encId, instrument: message.instrument, answers: message.answers, sender,
        }),
        'No se pudo completar el guardado del instrumento.'
      ),
      [M.CLINICAL_WRITE_ACK]: runtimeRoute(
        message => ctx.acknowledgeClinicalWrite({
          key: message.key, generationId: message.generationId, receiptId: message.receiptId,
        }),
        'No se pudo confirmar localmente el guardado clínico.'
      ),
      [M.CLINICAL_WRITE_RECOVERY_REQUEST]: runtimeRoute(
        message => ctx.handleClinicalWriteRecoveryRequest({
          key: message.key, generationId: message.generationId, phase: message.phase, recoveryToken: message.recoveryToken,
        }),
        'No se pudo revisar el estado del guardado clínico.'
      ),
    });
  };

  const api = Object.freeze({ create, runtimeRoute });
  root.HhrWorkerRoutes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
