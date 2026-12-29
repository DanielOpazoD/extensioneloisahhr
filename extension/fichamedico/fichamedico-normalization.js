/**
 * Pure Ficha Medico normalization helpers shared by the MAIN-world reader and unit tests.
 * This file never performs network or storage operations.
 */
(function (root, factory) {
  const api = factory();
  root.HhrFichaMedicoNormalization = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
  'use strict';
  const text = value => (value == null ? '' : String(value).trim());
  const record = value => value && typeof value === 'object' ? value : {};
  const sessionDomHelpers = globalThis.HhrFichaMedicoSessionDomHelpers;
  const isolationNormalization = globalThis.HhrFichaMedicoIsolationNormalization;
  const treatingPhysicianFields = (item, physicianById, physicianByEncounterId) =>
    globalThis.HhrFichaMedicoTreatingPhysicianNormalization?.toEncounterFields(item, physicianById, physicianByEncounterId) || {};
  const normalizeSessionRole = session => sessionDomHelpers.normalizeSessionRole(session);
  const normalizeSessionExpiry = (session, payload) => sessionDomHelpers.normalizeSessionExpiry(session, payload);

  const validClinicalDate = value => {
    const candidate = text(value);
    if (!candidate || Number(candidate.slice(0, 4)) <= 1) return undefined;
    return Number.isFinite(Date.parse(candidate)) ? candidate : undefined;
  };

  const diagnosisCoding = globalThis.HhrFichaMedicoDiagnosisCoding;
  const DOCUMENT_TYPE_LABEL_KEYS = [
    'preferredIdentifierTypeName',
    'prefferedIdentifierTypeName',
    'preferredIdentifierName',
    'prefferedIdentifierName',
    'identifierTypeName',
    'patientIdentifierTypeName',
    'peridentName',
    'preferredPeridentName',
    'prefferedPeridentName',
    'patPrefferedPeridentName',
    'patPreferredPeridentName',
    'documentType',
    'tipoIdentificador',
    'tipoDocumento',
  ];
  const DOCUMENT_TYPE_OBJECT_KEYS = [
    'preferredIdentifierType',
    'prefferedIdentifierType',
    'identifierType',
    'patientIdentifierType',
    'perident',
  ];
  const DOCUMENT_TYPE_ID_KEYS = [
    'patientIdentifierTypeId',
    'prefferedPeridentId',
    'preferredPeridentId',
    'peridentId',
  ];
  const canonicalIdentifier = value => sessionDomHelpers.canonicalIdentifier(value);
  const hasNonRutLetter = value => {
    const id = canonicalIdentifier(value);
    return /[A-ZÁÉÍÓÚÜÑ]/i.test(id) && !/^\d+K$/.test(id);
  };
  const foldedLabel = globalThis.HhrSharedUtils.plain;
  // Verified against Eloísa PrefferedPeridentEnum: 2 = CL_RUN; 3 = OTRO_NUMERO_IDENTIFICADOR,
  // 9 = NUMERO_PASAPORTE, 10 = NUMERO_DOCUMENTO_IDENTIFICADOR_PAIS_ORIGEN, 11 = NUMERO_IDENTIFICADOR_FONASA.
  // Maternal/auxiliary types (1=NN, 4=RUN responsable, 5=Otro responsable, 6=Ficha, 7=RYF, 8=Folio parto)
  // never imply a personal documentType.
  const FOREIGN_PERIDENT_IDS = new Set([3, 9, 10, 11]);
  const classifyDocumentTypeLabel = value => {
    const label = foldedLabel(value);
    if (!label) return undefined;
    if (
      /^(?:pasaporte|passport|documento identificador pais de origen|numero documento identificador pais de origen|numero identificador fonasa)\b/.test(
        label
      )
    ) {
      return 'Pasaporte';
    }
    if (/^(?:run|rut)$/.test(label)) return 'RUT';
    return undefined;
  };
  const labelFromSource = source => {
    const obj = record(source);
    for (const key of DOCUMENT_TYPE_LABEL_KEYS) {
      if (typeof obj[key] === 'string' && obj[key].trim()) {
        return classifyDocumentTypeLabel(obj[key]);
      }
    }
    for (const key of DOCUMENT_TYPE_OBJECT_KEYS) {
      const candidate = obj[key];
      const raw =
        typeof candidate === 'string'
          ? candidate
          : candidate && typeof candidate === 'object'
            ? candidate.name || candidate.description || candidate.label
            : '';
      if (typeof raw === 'string' && raw.trim()) {
        return classifyDocumentTypeLabel(raw);
      }
    }
    return undefined;
  };
  const resolveDocumentTypeFromApi = (item, header, run) => {
    const safeItem = record(item);
    const patient = record(safeItem.patient);
    const safeHeader = record(header);
    const sources = [safeHeader, patient, safeItem];
    for (const source of sources) {
      const explicit = labelFromSource(source);
      if (explicit === 'Pasaporte') return 'Pasaporte';
      if (explicit === 'RUT') return hasNonRutLetter(run) ? undefined : 'RUT';
    }
    for (const source of sources) {
      for (const key of DOCUMENT_TYPE_ID_KEYS) {
        const raw = source[key];
        if (raw === '' || raw == null || typeof raw === 'boolean') continue;
        const id = Number(raw);
        if (id === 2) return hasNonRutLetter(run) ? undefined : 'RUT';
        if (FOREIGN_PERIDENT_IDS.has(id)) return 'Pasaporte';
      }
    }
    return undefined;
  };
  const documentTypesByEncounterFromDocument = root =>
    sessionDomHelpers.documentTypesByEncounterFromDocument(root);
  const resolveDocumentType = (item, header, run, documentTypesByEncounterId) => {
    const apiType = resolveDocumentTypeFromApi(item, header, run);
    if (apiType) return apiType;
    const encounterId = item && item.id != null ? String(item.id) : '';
    const rendered = encounterId ? record(documentTypesByEncounterId)[encounterId] : undefined;
    if (!rendered || rendered.documentType !== 'Pasaporte') return undefined;
    const expected = canonicalIdentifier(run);
    if (!expected || canonicalIdentifier(rendered.identifier) !== expected) return undefined;
    return 'Pasaporte';
  };

  const normalizeEncounter = (
    item,
    header,
    principalDiagnosis,
    discharged,
    physicianById,
    physicianByEncounterId,
    documentTypesByEncounterId
  ) => {
    const safeItem = record(item);
    const patient = record(safeItem.patient);
    const safeHeader = record(header);
    const diagnosis = record(principalDiagnosis);
    const fullName = text(safeItem.patientName || patient.patientName).replace(/\s+/g, ' ');
    const run = safeHeader.preferredIdentifierCode || patient.identifier || safeItem.patientIdentifier || '';
    const documentType = resolveDocumentType(safeItem, safeHeader, run, documentTypesByEncounterId);
    return {
      encounterId: safeItem.id == null ? '' : String(safeItem.id),
      run,
      ...(documentType ? { documentType } : {}),
      firstGivenName: safeHeader.firstGivenName || fullName || '',
      nextGivenNames: safeHeader.nextGivenNames || '',
      firstFamilyName: safeHeader.firstFamilyName || '',
      secondFamilyName: safeHeader.secondFamilyName || '',
      birthDate: safeHeader.birthDate || patient.birthDate || safeItem.birthDate || '',
      administrativeSexId: safeHeader.adseId || safeItem.patientAdministrativeSexId || '',
      administrativeSex: safeHeader.adseName || '',
      gender: safeHeader.gendName || patient.genero || '',
      service: safeItem.hospitalDepartmentShortName || safeItem.hospitalDepartmentName || safeItem.serviceName || '',
      room: safeItem.roomShortName || safeItem.roomName || '',
      bed: safeItem.bedShortName || safeItem.bedName || '',
      hospitalDepartmentId: safeItem.hospitalDepartmentId || safeHeader.hospitalDepartmentId || '',
      nurseStationId: safeItem.nurseStationId || '',
      patientId: safeHeader.patID || safeItem.patientId || patient.id || '',
      admissionDatetime: safeHeader.encStartPeriod || safeItem.startDatetime || '',
      diagnosis: text(diagnosis.name),
      diagnosisCode: text(diagnosis.code) || undefined,
      diagnosisDescription: text(diagnosis.code) ? text(diagnosis.name) : undefined,
      hasMedicalDischarge: Boolean(discharged || safeItem.hasMedicalDischarge || safeItem.medicalDischarge),
      hasNurseDischarge: Boolean(safeItem.hasNurseDischarge),
      dischargeDatetime: validClinicalDate(safeHeader.encEndPeriod) ||
        validClinicalDate(safeItem.medicalDischargeDateTime),
      isDead: Boolean(safeItem.isDead),
      ...isolationNormalization.toEncounterFields(safeItem),
      isGes: Boolean(safeItem.isGes), ...treatingPhysicianFields(safeItem, physicianById, physicianByEncounterId),
    };
  };

  return {
    requiresIsolationDetails: isolationNormalization.requiresIsolationDetails,
    documentTypesByEncounterFromDocument,
    normalizeEncounter,
    normalizeSessionExpiry,
    normalizeSessionRole,
    resolveDocumentType,
    selectPrincipalDiagnosis: diagnosisCoding.selectPrincipalDiagnosis,
    indexDiagnosisCatalog: diagnosisCoding.indexDiagnosisCatalog,
    validClinicalDate,
  };
});
