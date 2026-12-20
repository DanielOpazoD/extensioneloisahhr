/**
 * prescription-print.js (UMD: service worker + Vitest)
 *
 * Prescription grouping, clinical report URLs, and hospitalized batch summaries.
 * Shared formatters live in contratos/clinical-formatters.js; scale/handoff/CUDYR
 * derivations live in clinico/clinical-scales-derivation.js; official PDF parsing
 * lives in centro/official-pdf-reading.js.
 */
(function (root) {
  'use strict';

  var INDICATIONS_REPORT_FILE = 'Reporte_Indicaciones_Paciente.pdf';
  var PRESCRIPTION_REPORT_FILE = 'Reporte_Receta_Medica.pdf';
  var REGIMEN_REPORT_FILE = 'Reporte_Regimen.pdf';

  var fmt = root.HhrClinicalFormatters;
  var scales = root.HhrClinicalScalesDerivation;
  var toIsoDate = fmt.toIsoDate;
  var toDateTime = fmt.toDateTime;
  var normalizeClinicalDateTime = fmt.normalizeClinicalDateTime;
  var formatDateLabel = fmt.formatDateLabel;
  var toPrescriptionDate = fmt.toPrescriptionDate;
  var formatRun = fmt.formatRun;
  var isTrueFlag = fmt.isTrueFlag;
  var normalizedAuthor = fmt.normalizedAuthor;
  var authorKey = fmt.authorKey;

  var prescriptionEmissionKey = function (value) {
    var normalized = String(normalizeClinicalDateTime(value) || value || 'sin-fecha');
    var epoch = Date.parse(normalized);
    return Number.isNaN(epoch) ? encodeURIComponent(normalized) : String(epoch);
  };

  var resolvePrescriptionEmissionDateTime = function (group, officialDateTime) {
    return group && group.printDateSource === 'indication' && group.printDateTime
      ? group.printDateTime
      : officialDateTime || '';
  };

  // Pharmacy ISO stamps without offsets are UTC; clinical display labels keep their local clock.
  var prescriptionPublishDateTime = function (value) {
    var stamp = String(value || '').trim();
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(stamp) ? stamp + 'Z' : stamp;
  };

  var deriveProfessionalPrescriptionGroups = function (events) {
    var latestRows = new Map();
    for (var i = 0; i < (Array.isArray(events) ? events.length : 0); i += 1) {
      var event = events[i] || {};
      var rows = Array.isArray(event.patientPharmaIndicationResume)
        ? event.patientPharmaIndicationResume
        : [];
      for (var j = 0; j < rows.length; j += 1) {
        var row = rows[j] || {};
        var dateTime = prescriptionPublishDateTime(row.PUBLISH_DATETIME || event.publishDatetime);
        var medicationName = String(row.DESCRIPTOR || row.VIRTUAL_MEDICAL_PRODUCT || '').trim();
        if (!medicationName) continue;
        var sourceAuthor = normalizedAuthor(row.HCP_NAME);
        var author = sourceAuthor || 'Profesional no informado';
        var stableId = String(row.MRE_ID || '').trim();
        var identity = stableId
          ? 'id:' + stableId
          : 'row:' + [
              author,
              medicationName,
              row.POSOLOGY || '',
              row.ROUTE_ADMINISTRATION || '',
              row.MRE_ADMINISTRATION_NOTE || '',
              dateTime,
            ].join('|').toLowerCase();
        var current = latestRows.get(identity);
        var inactive = isTrueFlag(row.ARCHIVED) || isTrueFlag(row.SUSPENDED);
        var hasExternalFlag = ['IS_EXTERNAL', 'is_external', 'ALL_MEDICATION', 'allMedication']
          .some(function (key) { return Object.prototype.hasOwnProperty.call(row, key); });
        var external = hasExternalFlag
          ? isTrueFlag(row.IS_EXTERNAL) || isTrueFlag(row.is_external) ||
            isTrueFlag(row.ALL_MEDICATION) || isTrueFlag(row.allMedication)
          : Boolean(current && current.external);
        var sortDateTime = normalizeClinicalDateTime(dateTime) || dateTime;
        var eventDateTime = normalizeClinicalDateTime(event.publishDatetime || '') ||
          String(event.publishDatetime || '');
        var eventSequence = Number(event.encounterEventId || event.id || 0);
        var shouldReplace = !current || sortDateTime > current.sortDateTime ||
          (sortDateTime === current.sortDateTime && (
            eventDateTime > current.eventDateTime ||
            (eventDateTime === current.eventDateTime && eventSequence > current.eventSequence) ||
            (eventDateTime === current.eventDateTime && eventSequence === current.eventSequence &&
              inactive && !current.inactive)
          ));
        if (shouldReplace) {
          latestRows.set(identity, {
            id: stableId || identity,
            author: author,
            authorVerified: Boolean(sourceAuthor),
            professionalRun: formatRun(
              row.PREFERRED_IDENTIFIER_CODE || row.HCP_IDENTIFIER_CODE || ''
            ),
            medication: medicationName,
            posology: String(row.POSOLOGY || '').trim(),
            route: String(row.ROUTE_ADMINISTRATION || '').trim(),
            note: String(row.MRE_ADMINISTRATION_NOTE || '').trim(),
            date: toPrescriptionDate(dateTime),
            dateTime: dateTime,
            sortDateTime: sortDateTime,
            eventDateTime: eventDateTime,
            eventSequence: eventSequence,
            inactive: inactive,
            external: external,
          });
        }
      }
    }

    var groupsByKey = new Map();
    latestRows.forEach(function (row) {
      if (row.inactive) return;
      var normalizedName = authorKey(row.author);
      var resolvedRun = row.professionalRun || '';
      var runIdentity = String(resolvedRun || '').replace(/[^0-9kK]/g, '').toUpperCase();
      var baseKey = runIdentity
        ? 'professional-run:' + runIdentity.toLowerCase()
        : 'professional:' + normalizedName;
      var key = baseKey + '-emission-' + prescriptionEmissionKey(row.dateTime);
      var group = groupsByKey.get(key) || {
        key: key,
        professional: row.author,
        professionalRun: resolvedRun,
        prescriberVerified: Boolean(row.authorVerified && resolvedRun),
        medications: [],
        latestDate: '',
        latestDateTime: '',
      };
      if (!group.professionalRun && resolvedRun) group.professionalRun = resolvedRun;
      if (!group.prescriberVerified && row.authorVerified && resolvedRun) {
        group.professional = row.author;
        group.prescriberVerified = true;
      }
      group.medications.push({
        id: row.id,
        medication: row.medication,
        posology: row.posology,
        route: row.route,
        note: row.note,
        date: row.date,
        dateTime: row.dateTime,
        external: row.external,
      });
      if (row.date > group.latestDate) group.latestDate = row.date;
      if (row.dateTime > group.latestDateTime) group.latestDateTime = row.dateTime;
      groupsByKey.set(key, group);
    });

    return Array.from(groupsByKey.values())
      .map(function (group) {
        group.medications.sort(function (a, b) {
          return (a.date || '').localeCompare(b.date || '') ||
            a.medication.localeCompare(b.medication);
        });
        return {
          key: group.key,
          professional: group.professional,
          professionalRun: group.professionalRun,
          prescriberVerified: group.prescriberVerified,
          count: group.medications.length,
          externalCount: group.medications.filter(function (med) { return med.external; }).length,
          latestDate: group.latestDate,
          latestDateTime: group.latestDateTime,
          medications: group.medications,
        };
      })
      .sort(function (a, b) {
        return (
          (Date.parse(normalizeClinicalDateTime(b.latestDateTime)) || 0) -
          (Date.parse(normalizeClinicalDateTime(a.latestDateTime)) || 0) ||
          a.professional.localeCompare(b.professional)
        );
      });
  };

  // The history report is the best source for authorship and validation chronology, but some
  // Eloisa deployments omit `is_external` from that report. The active medication endpoint used
  // by the visible table keeps the flag. Reconcile both sources strictly by the stable MRE id so
  // an external label can never be inferred from a similar drug name.
  var applyCurrentMedicationMetadata = function (events, currentEntries) {
    var metadataById = new Map();
    (Array.isArray(currentEntries) ? currentEntries : []).forEach(function (entry) {
      var id = String(entry && (entry.id || entry.MRE_ID || entry.mreId) || '').trim();
      if (!/^\d+$/.test(id)) return;
      metadataById.set(id, {
        external: isTrueFlag(entry.is_external) || isTrueFlag(entry.IS_EXTERNAL),
      });
    });
    if (!metadataById.size) return Array.isArray(events) ? events : [];
    return (Array.isArray(events) ? events : []).map(function (event) {
      var rows = Array.isArray(event && event.patientPharmaIndicationResume)
        ? event.patientPharmaIndicationResume
        : null;
      if (!rows) return event;
      return {
        ...event,
        patientPharmaIndicationResume: rows.map(function (row) {
          var id = String(row && (row.MRE_ID || row.id || row.mreId) || '').trim();
          var metadata = metadataById.get(id);
          return metadata ? { ...row, IS_EXTERNAL: metadata.external } : row;
        }),
      };
    });
  };

  var deriveExternalPrescriptionGroups = function (professionalGroups) {
    var seenIds = new Set();
    var externalGroups = [];
    (Array.isArray(professionalGroups) ? professionalGroups : []).forEach(function (group) {
      (Array.isArray(group.medications) ? group.medications : []).forEach(function (medication) {
        var medicationId = String(medication && medication.id || '').trim();
        if (!medication || !medication.external ||
            !/^\d+$/.test(medicationId) || seenIds.has(medicationId)) return;
        seenIds.add(medicationId);
        externalGroups.push({
          key: 'external:' + medicationId,
          external: true,
          medication: medication.medication,
          professional: group.professional,
          professionalRun: group.professionalRun,
          prescriberVerified: group.prescriberVerified,
          count: 1,
          latestDate: medication.date || group.latestDate || '',
          latestDateTime: medication.dateTime || group.latestDateTime || '',
          validationDate: group.validationDate || '',
          validationDateTime: group.validationDateTime || '',
          printDate: medication.date || group.latestDate || group.validationDate || '',
          printDateTime: medication.dateTime || group.latestDateTime ||
            group.validationDateTime || '',
          printDateSource: medication.dateTime || group.latestDateTime
            ? 'indication'
            : 'validation',
          medications: [{ ...medication }],
        });
      });
    });
    return externalGroups.sort(function (a, b) {
      return String(a.medication || '').localeCompare(String(b.medication || ''));
    });
  };

  var applyProfessionalValidationDates = function (groups, events, currentValidation) {
    var latestByProfessional = new Map();
    var latestByRun = new Map();
    var remember = function (name, value, run) {
      var normalizedName = normalizedAuthor(name);
      var dateTime = toDateTime(value);
      if (!normalizedName || !dateTime) return;
      var key = authorKey(normalizedName);
      if (dateTime > (latestByProfessional.get(key) || '')) {
        latestByProfessional.set(key, dateTime);
      }
      var runKey = String(formatRun(run || '') || '').replace(/[^0-9kK]/g, '').toUpperCase();
      if (runKey && dateTime > (latestByRun.get(runKey) || '')) latestByRun.set(runKey, dateTime);
    };

    for (var i = 0; i < (Array.isArray(events) ? events.length : 0); i += 1) {
      var event = events[i] || {};
      var validator = event.healthCarePractitionerValidator;
      if (validator && typeof validator === 'object') {
        remember(
          validator.healthCarePractitionerName || validator.fullName ||
            validator.HCP_NAME || validator.name,
          validator.creationDatetime || validator.stringTimestamp ||
            validator.timestamp || event.publishDatetime,
          validator.preferredIdentifierCode || validator.healthCarePractitionerIdentifierCode ||
            validator.PREFERRED_IDENTIFIER_CODE || validator.HCP_IDENTIFIER_CODE
        );
      } else if (typeof validator === 'string') {
        remember(validator, event.publishDatetime);
      }
    }

    if (currentValidation && typeof currentValidation === 'object') {
      remember(
        currentValidation.healthCarePractitionerName || currentValidation.fullName ||
          currentValidation.name,
        currentValidation.creationDatetime || currentValidation.stringTimestamp ||
          currentValidation.timestamp,
        currentValidation.preferredIdentifierCode ||
          currentValidation.healthCarePractitionerIdentifierCode ||
          currentValidation.PREFERRED_IDENTIFIER_CODE ||
          currentValidation.HCP_IDENTIFIER_CODE
      );
    }

    var safeGroups = Array.isArray(groups) ? groups : [];
    var nameCounts = new Map();
    safeGroups.forEach(function (group) {
      var key = authorKey(group.professional);
      nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
    });
    return safeGroups.map(function (group) {
      var nameKey = authorKey(group.professional);
      var runKey = String(formatRun(group.professionalRun || '') || '')
        .replace(/[^0-9kK]/g, '').toUpperCase();
      var identityValidation = runKey ? latestByRun.get(runKey) : '';
      var unambiguousNameValidation = nameCounts.get(nameKey) === 1
        ? latestByProfessional.get(nameKey)
        : '';
      // Prefer RUN match; fall back to exact unambiguous name when Eloisa omits validator RUN.
      var validationDateTime = identityValidation || unambiguousNameValidation || '';
      var indicationDateTime = normalizeClinicalDateTime(group.latestDateTime) || '';
      var printDateTime = indicationDateTime || validationDateTime || '';
      return {
        ...group,
        validationDateTime: validationDateTime,
        validationDate: toPrescriptionDate(validationDateTime) || '',
        printDateTime: printDateTime,
        printDate: toPrescriptionDate(printDateTime) || group.latestDate || '',
        printDateSource: indicationDateTime ? 'indication' : validationDateTime ? 'validation' : '',
      };
    });
  };

  var derivePrescriptionDates = function (events) {
    var byDate = new Map();
    for (var i = 0; i < (Array.isArray(events) ? events.length : 0); i += 1) {
      var event = events[i] || {};
      var rows = Array.isArray(event.patientPharmaIndicationResume)
        ? event.patientPharmaIndicationResume
        : [];
      for (var j = 0; j < rows.length; j += 1) {
        var row = rows[j] || {};
        if (row.ARCHIVED === true || String(row.ARCHIVED).toLowerCase() === 'true') continue;
        var date = toIsoDate(row.PUBLISH_DATETIME || event.publishDatetime);
        if (!date) continue;
        var current = byDate.get(date) || { date: date, count: 0, prescribers: new Set() };
        current.count += 1;
        var prescriber = String(row.HCP_NAME || '').trim();
        if (prescriber) current.prescribers.add(prescriber);
        byDate.set(date, current);
      }
    }
    return Array.from(byDate.values())
      .map(function (item) {
        return {
          date: item.date,
          label: formatDateLabel(item.date),
          count: item.count,
          prescribers: Array.from(item.prescribers).sort(),
        };
      })
      .sort(function (a, b) { return b.date.localeCompare(a.date); });
  };

  var buildClinicalReportUrl = function (apiOrigin, reportName, encId, hcpId, patientId, date) {
    var safeEncounter = /^\d+$/.test(String(encId || '')) ? String(encId) : '';
    var safePractitioner = /^\d+$/.test(String(hcpId || '')) ? String(hcpId) : '';
    var safePatient = /^\d+$/.test(String(patientId || '')) ? String(patientId) : '';
    var safeReport = /^[A-Za-z0-9_-]+\.pdf$/.test(String(reportName || ''))
      ? String(reportName)
      : '';
    if (!safeEncounter || !safePractitioner || !safePatient || !safeReport) return '';
    var origin;
    try {
      origin = new URL(String(apiOrigin || '')).origin;
    } catch (_error) {
      return '';
    }
    var url = new URL('/api/report/' + safeReport, origin);
    url.searchParams.set('enc_id', safeEncounter);
    url.searchParams.set('hcp_id', safePractitioner);
    url.searchParams.set('pat_id', safePatient);
    var safeDate = toIsoDate(date);
    if (safeDate) url.searchParams.set('fecha', safeDate);
    return url.toString();
  };

  var buildPrescriptionReportUrl = function (apiOrigin, encId, hcpId, patientId) {
    return buildClinicalReportUrl(
      apiOrigin, PRESCRIPTION_REPORT_FILE, encId, hcpId, patientId, ''
    );
  };

  var buildIndicationsReportUrl = function (apiOrigin, encId, hcpId, patientId) {
    return buildClinicalReportUrl(
      apiOrigin, INDICATIONS_REPORT_FILE, encId, hcpId, patientId, ''
    );
  };

  var buildRegimenReportUrl = function (apiOrigin, facilityId) {
    var safeFacility = /^\d+$/.test(String(facilityId || '')) ? String(facilityId) : '';
    if (!safeFacility) return '';
    var origin;
    try {
      origin = new URL(String(apiOrigin || '')).origin;
    } catch (_error) {
      return '';
    }
    var url = new URL('/api/report/' + REGIMEN_REPORT_FILE, origin);
    url.searchParams.set('fac_id', safeFacility);
    return url.toString();
  };

  var buildPrescriptionFilename = function (encId, professional, printFormat) {
    var safeEncounter = /^\d+$/.test(String(encId || '')) ? String(encId) : 'episodio';
    return 'Receta_medica_' + safeEncounter + '_' +
      (professional ? authorKey(professional) : 'vigente') +
      (printFormat === 'compact' ? '_compacta' : '') + '.pdf';
  };

  var activeHospitalizedEncounters = function (snapshot) {
    var encounters = snapshot && Array.isArray(snapshot.encounters) ? snapshot.encounters : [];
    return encounters
      .filter(function (encounter) {
        return encounter && /^\d+$/.test(String(encounter.encounterId || '')) &&
          !encounter.hasMedicalDischarge && !encounter.dischargeDatetime && !encounter.isDead;
      })
      .map(function (encounter) {
        var name = [
          encounter.firstGivenName,
          encounter.nextGivenNames,
          encounter.firstFamilyName,
          encounter.secondFamilyName,
        ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
        var item = {
          encounterId: String(encounter.encounterId),
          name: ((encounter.firstFamilyName || encounter.secondFamilyName) && name) ||
            encounter.patientName || name || 'Paciente sin nombre',
          run: String(encounter.run || '').trim(),
          service: String(encounter.service || '').trim(),
          room: String(encounter.room || '').trim(),
          bed: String(encounter.bed || '').trim(),
          birthDate: String(encounter.birthDate || '').trim(),
          administrativeSexId: String(encounter.administrativeSexId || '').trim(),
          hospitalDepartmentId: String(encounter.hospitalDepartmentId || '').trim(),
          nurseStationId: String(encounter.nurseStationId || '').trim(),
          patientId: String(encounter.patientId || '').trim(),
          diagnosis: String(encounter.diagnosis || '').replace(/\s+/g, ' ').trim(),
        };
        if (encounter.documentType === 'Pasaporte') item.documentType = 'Pasaporte';
        return item;
      })
      .sort(function (a, b) {
        return a.service.localeCompare(b.service) || a.room.localeCompare(b.room) ||
          a.bed.localeCompare(b.bed, undefined, { numeric: true }) || a.name.localeCompare(b.name);
      });
  };

  var buildHospitalizedPrescriptionSummary = function (patient, groups, currentEncounterId) {
    var safeGroups = Array.isArray(groups) ? groups : [];
    var prescribers = safeGroups.map(function (group) {
      return {
        professional: normalizedAuthor(group.professional) || 'Profesional no informado',
        professionalRun: formatRun(group.professionalRun || ''),
        count: Number(group.count) || 0,
        validationDateTime: toDateTime(group.validationDateTime || group.latestDateTime),
      };
    });
    return {
      encounterId: String(patient && patient.encounterId || ''),
      name: String(patient && patient.name || 'Paciente sin nombre'),
      run: String(patient && patient.run || ''),
      service: String(patient && patient.service || ''),
      room: String(patient && patient.room || ''),
      bed: String(patient && patient.bed || ''),
      medicationCount: prescribers.reduce(function (sum, item) { return sum + item.count; }, 0),
      prescribers: prescribers,
      isCurrent: String(patient && patient.encounterId || '') === String(currentEncounterId || ''),
    };
  };

  var isPrescriptionBatchSessionValid = function (batch, sessionKey, now) {
    if (!batch || !sessionKey || String(batch.sessionKey || '') !== String(sessionKey)) {
      return false;
    }
    var expiresAt = Number(batch.expiresAt || 0);
    return !(expiresAt > 0 && Number(now == null ? Date.now() : now) >= expiresAt);
  };

  var hospitalIsoDateFmt = null;
  var toHospitalIsoDate = function (date) {
    var raw = typeof date === 'string' ? date.trim() : '';
    if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    var hasTz = raw && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    if (raw && !hasTz) {
      var parsed = toIsoDate(raw);
      if (parsed) return parsed;
    }
    var instant = date instanceof Date ? date : (raw ? new Date(raw) : new Date());
    if (Number.isNaN(instant.getTime())) instant = new Date();
    try {
      hospitalIsoDateFmt = hospitalIsoDateFmt || new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
      });
      return hospitalIsoDateFmt.format(instant);
    } catch (_error) {
      return toIsoDate(instant.toISOString()) || instant.toISOString().slice(0, 10);
    }
  };

  var buildBatchPrescriptionFilename = function (count, printFormat, date) {
    var safeCount = Math.max(1, Number(count) || 1);
    var safeDate = toHospitalIsoDate(date);
    return 'Recetas_hospitalizados_' + safeDate + '_' + safeCount + '_pacientes' +
      (printFormat === 'compact' ? '_compactas' : '') + '.pdf';
  };

  var hospitalStampFmt = null;
  var formatHospitalDateTimeStamp = function (date) {
    var dateOnly = typeof date === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    var instant = !date || dateOnly ? new Date() : (date instanceof Date ? date : new Date(date));
    if (Number.isNaN(instant.getTime())) instant = new Date();
    var parts = {};
    try {
      hospitalStampFmt = hospitalStampFmt || new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Pacific/Easter',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      });
      hospitalStampFmt.formatToParts(instant).forEach(function (part) {
        if (part.type !== 'literal') parts[part.type] = part.value;
      });
    } catch (_error) {}
    var dd = dateOnly ? dateOnly[3] : (parts.day || String(instant.getDate()).padStart(2, '0'));
    var mm = dateOnly ? dateOnly[2] : (parts.month || String(instant.getMonth() + 1).padStart(2, '0'));
    var yyyy = dateOnly ? dateOnly[1] : (parts.year || String(instant.getFullYear()));
    var hh = parts.hour === '24' ? '00' : (parts.hour || String(instant.getHours()).padStart(2, '0'));
    var min = parts.minute || String(instant.getMinutes()).padStart(2, '0');
    return dd + '-' + mm + '-' + yyyy + ' ' + hh + '-' + min;
  };

  var buildBatchIndicationsFilename = function (_count, date) {
    return 'Indicaciones médicas ' + formatHospitalDateTimeStamp(date) + '.pdf';
  };

  var buildRegimenFilename = function (date) {
    var safeDate = toHospitalIsoDate(date);
    return 'Regimenes_hospitalizados_BRADEN_' + safeDate + '.pdf';
  };

  // Official PDF parsing lives in centro/official-pdf-reading.js, loaded before this file.
  var officialPdf = root.HhrOfficialPdfReading.create({ formatRun: formatRun });

  var api = {
    INDICATIONS_REPORT_FILE: INDICATIONS_REPORT_FILE,
    PRESCRIPTION_REPORT_FILE: PRESCRIPTION_REPORT_FILE,
    REGIMEN_REPORT_FILE: REGIMEN_REPORT_FILE,
    resolveNursingEncounterId: fmt.resolveNursingEncounterId,
    resolveEncounterId: fmt.resolveEncounterId,
    isNursingRouteUrl: fmt.isNursingRouteUrl,
    toIsoDate: toIsoDate,
    toDateTime: toDateTime,
    formatDateLabel: formatDateLabel,
    formatDateTimeLabel: fmt.formatDateTimeLabel,
    formatAgeLabel: fmt.formatAgeLabel,
    formatRun: formatRun,
    derivePrescriptionDates: derivePrescriptionDates,
    deriveProfessionalPrescriptionGroups: deriveProfessionalPrescriptionGroups,
    resolvePrescriptionEmissionDateTime: resolvePrescriptionEmissionDateTime,
    applyCurrentMedicationMetadata: applyCurrentMedicationMetadata,
    deriveExternalPrescriptionGroups: deriveExternalPrescriptionGroups,
    applyProfessionalValidationDates: applyProfessionalValidationDates,
    extractOfficialPrescriptionMetadata: officialPdf.extractOfficialPrescriptionMetadata,
    extractOfficialPrescriptionContent: officialPdf.extractOfficialPrescriptionContent,
    extractOfficialEpicrisisLayout: officialPdf.extractOfficialEpicrisisLayout,
    buildClinicalReportUrl: buildClinicalReportUrl,
    buildPrescriptionReportUrl: buildPrescriptionReportUrl,
    buildIndicationsReportUrl: buildIndicationsReportUrl,
    buildRegimenReportUrl: buildRegimenReportUrl,
    deriveScaleHistory: scales.deriveScaleHistory,
    deriveLatestBraden: scales.deriveLatestBraden,
    deriveLatestNutritionOrder: scales.deriveLatestNutritionOrder,
    resolveHandoffKind: scales.resolveHandoffKind,
    handoffEncounterEventTypeId: scales.handoffEncounterEventTypeId,
    entryMatchesHandoffKind: scales.entryMatchesHandoffKind,
    deriveLatestShiftChange: scales.deriveLatestShiftChange,
    calculateCudyrCategory: scales.calculateCudyrCategory,
    buildPrescriptionFilename: buildPrescriptionFilename,
    activeHospitalizedEncounters: activeHospitalizedEncounters,
    buildHospitalizedPrescriptionSummary: buildHospitalizedPrescriptionSummary,
    isPrescriptionBatchSessionValid: isPrescriptionBatchSessionValid,
    buildBatchPrescriptionFilename: buildBatchPrescriptionFilename,
    buildBatchIndicationsFilename: buildBatchIndicationsFilename,
    buildRegimenFilename: buildRegimenFilename,
  };

  root.HhrPrescriptionPrint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
