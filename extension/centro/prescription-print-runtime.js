/**
 * prescription-print-runtime.js (service worker)
 *
 * The worker's answers to the prescription menu of Centro HHR: which prescriptions an episode has (one per
 * prescriber, plus external ones), the PDF of the one chosen, and the official indications report.
 * Eloísa's official Jasper prescription stays the source of truth for the complete option and for the
 * emission metadata. A prescription of one prescriber is printed only when the prescriber's identity and a
 * date attributable to them are certain; otherwise the answer sends the user to the complete official one.
 */
(function (root) {
  'use strict';

  var create = function (deps) {
    var print = deps.prescriptionPrint;

    // One group per prescriber, with the current medication metadata and the validation dates applied,
    // and the external prescriptions apart.
    var prescriptionGroups = function (events, currentEntries, validation) {
      var reconciledEvents = print.applyCurrentMedicationMetadata(events, currentEntries);
      var groups = print.applyProfessionalValidationDates(
        print.deriveProfessionalPrescriptionGroups(reconciledEvents),
        reconciledEvents,
        validation
      );
      return { groups: groups, externalGroups: print.deriveExternalPrescriptionGroups(groups) };
    };

    // `extraReads` start after the three reads of the prescription, in the same Promise.all.
    var readPrescriptionGroups = async function (encId, info, extraReads) {
      var results = await Promise.all([
        deps.fetchPrescriptionEvents(encId, info),
        deps.fetchTreatmentValidation(encId, info),
        deps.fetchCurrentMedicationEntries(encId, info),
      ].concat((extraReads || []).map(function (read) { return read(); })));
      var history = results[0], validationResult = results[1], currentMedicationResult = results[2];
      if (history.error) return { error: history.error, result: history };
      var validation = validationResult.error ? null : validationResult.validation;
      var built = prescriptionGroups(
        history.events,
        currentMedicationResult.error ? [] : currentMedicationResult.entries,
        validation
      );
      return {
        groups: built.groups, externalGroups: built.externalGroups, validation: validation,
        medicationMetadataWarning: currentMedicationResult.error || '', extra: results.slice(3),
      };
    };

    var handlePrescriptionOptionsRequest = async function (request) {
      var encId = request.encId;
      var infoResult = await deps.resolveSession();
      if (infoResult.error) return infoResult;
      var read = await readPrescriptionGroups(encId, infoResult.info, [function () { return deps.getClinicalReportContext(encId, infoResult.info); }]);
      if (read.error) return read.result;
      var context = read.extra[0];
      var validation = read.validation;
      return {
        ok: true,
        groups: read.groups,
        externalGroups: read.externalGroups,
        patient: context.error ? null : context.patient,
        patientWarning: context.error || '',
        medicationMetadataWarning: read.medicationMetadataWarning,
        validation: validation
          ? {
              professional: validation.healthCarePractitionerName || '',
              date: print.toIsoDate(validation.creationDatetime),
              dateTime: print.toDateTime(validation.creationDatetime),
            }
          : null,
      };
    };

    // Every resulting PDF is opened with the standard /Print OpenAction. The native report accepts encounter,
    // practitioner and patient identifiers; it has no historical date parameter, so the extension does not
    // claim to produce past versions.
    var handlePrescriptionPrintRequest = async function (request) {
      var encId = request.encId, selectionKey = request.selectionKey, sender = request.sender;
      var preview = request.preview === undefined ? false : request.preview;
      deps.ensurePdf();
      var format = request.printFormat === 'compact' ? 'compact' : 'standard';
      if (!selectionKey || selectionKey === 'complete') {
        var complete = await deps.createCompletePrescriptionPdf({ encId: encId, printFormat: format });
        if (complete.error) return complete;
        return deps.openPdfPrintDialog({ buffer: complete.buffer, preview: preview, sender: sender, filename: complete.filename });
      }
      var infoResult = await deps.getFichaFetchInfo();
      if (infoResult.error) return infoResult;
      var officialResult = await deps.fetchPrescriptionReportBuffer({ encId: encId, info: infoResult.info });
      if (officialResult.error) return officialResult;
      if (!/^(?:professional(?:-run)?:[a-z0-9-]+|external:\d+)$/.test(String(selectionKey))) {
        return { error: 'La selección de receta no es válida.' };
      }
      var read = await readPrescriptionGroups(encId, infoResult.info);
      if (read.error) return read.result;
      var group = read.groups.concat(read.externalGroups).find(function (item) { return item.key === selectionKey; });
      if (!group) {
        return { error: 'No se encontraron fármacos activos para esa receta.' };
      }
      if (!group.prescriberVerified || !group.professionalRun) {
        return { error: 'La identidad del prescriptor no pudo verificarse. Usa la receta completa oficial.' };
      }
      if (!(group.printDateTime || group.validationDateTime)) {
        return { error: 'No se encontró una fecha atribuible con certeza a ese prescriptor. Usa la receta completa oficial.' };
      }
      var officialMetadata;
      try {
        officialMetadata = await print.extractOfficialPrescriptionMetadata(officialResult.buffer);
      } catch (error) {
        return { error: 'No se pudieron conservar los datos de emisión de la receta oficial: ' + String((error && error.message) || error) };
      }
      var groupDateTime = [group.printDateTime, group.validationDateTime].find(Boolean);
      var emissionDateTime = print.resolvePrescriptionEmissionDateTime(group, officialMetadata.emissionDateTime);
      if (!emissionDateTime) return { error: 'La receta no informó su fecha y hora de emisión.' };
      if (group.medications.length === 0) return { error: 'No se encontraron fármacos activos.' };
      var context = await deps.getClinicalReportContext(encId, infoResult.info, groupDateTime);
      if (context.error) return context;
      var buffer;
      try {
        buffer = await deps.getPrescriptionPdf().generateProfessionalPrescriptionPdf({
          patient: context.patient,
          professional: group.professional,
          professionalRun: group.professionalRun,
          medications: group.medications,
          validationDate: group.printDate || group.validationDate,
          validationDateTime: group.printDateTime || group.validationDateTime,
          dateSource: group.printDateSource || 'validation',
          emissionDateTime: print.formatDateTimeLabel(emissionDateTime),
          folio: '',
          printFormat: format,
          isExternalPrescription: Boolean(group.external),
        });
      } catch (error) {
        return { error: 'No se pudo generar la receta: ' + String((error && error.message) || error) };
      }
      return deps.openPdfPrintDialog({
        buffer: buffer, preview: preview, sender: sender,
        filename: print.buildPrescriptionFilename(
          encId,
          group.external ? 'externa-' + group.medication + '-' + group.professional :
            group.professional + '-' + emissionDateTime,
          format
        ),
      });
    };

    var handleIndicationsPrintRequest = async function (request) {
      var result = await deps.fetchIndicationsReportBuffer({ encId: request.encId });
      if (result.error) return result;
      return deps.downloadPdfBuffer({ buffer: result.buffer, filename: 'Indicaciones_' + request.encId + '.pdf' });
    };

    return {
      handlePrescriptionOptionsRequest: handlePrescriptionOptionsRequest,
      handlePrescriptionPrintRequest: handlePrescriptionPrintRequest,
      handleIndicationsPrintRequest: handleIndicationsPrintRequest,
    };
  };

  root.HhrPrescriptionPrintRuntime = { create: create };
})(typeof self !== 'undefined' ? self : globalThis);
