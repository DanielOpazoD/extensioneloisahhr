/** Pure normalizer for the official CUDYR history exposed by Gestión de Camas. */
(function (root) {
  'use strict';

  const cleanText = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();

  const roleLabel = roleId => {
    if (Number(roleId) === 1) return 'Médico';
    if (Number(roleId) === 2) return 'Enfermería';
    if (Number(roleId) === 8) return 'Matrona';
    return '';
  };

  const validCategory = value => {
    const category = cleanText(value).toUpperCase();
    return category && !/^S\/?C$/.test(category) ? category : '';
  };

  const timestampValue = value => {
    const epoch = Date.parse(cleanText(value));
    return Number.isNaN(epoch) ? 0 : epoch;
  };

  const definitionMap = rows => {
    const result = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
      const formId = String(row && row.formId || '');
      const fieldId = String(row && (row.formFieldId || row.fieldFormId) || '');
      if (!formId || !fieldId) continue;
      const key = formId + ':' + fieldId;
      if (!result.has(key)) {
        result.set(key, {
          label: cleanText(row.formFieldLabel || row.fieldFormLabel || row.label),
          typeId: Number(row.typeId || 0),
        });
      }
    }
    return result;
  };

  const practitionerMap = rows => {
    const result = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
      const id = String(row && row.id || '');
      if (id) result.set(id, cleanText(row.fullName || row.name));
    }
    return result;
  };

  const fallbackTypeId = (formId, fieldId) => {
    const numeric = Number(fieldId);
    if (Number(formId) === 1) return numeric >= 1 && numeric <= 6 ? 1 : numeric >= 7 && numeric <= 14 ? 2 : 0;
    if (Number(formId) === 2) return numeric >= 15 && numeric <= 20 ? 1 : numeric >= 21 && numeric <= 28 ? 2 : 0;
    return 0;
  };

  const normalizeHistoryEntry = (summary, definitions, practitioners) => {
    const category = validCategory(summary && summary.value);
    const recordedAt = cleanText(summary && summary.creationDate);
    if (!category || !timestampValue(recordedAt)) return null;
    const formId = String(summary.formId || '');
    const dependencyValues = new Map();
    const riskValues = new Map();
    const items = (Array.isArray(summary.formRegistrationDetailList)
      ? summary.formRegistrationDetailList
      : []).map(detail => {
      const fieldId = String(detail && (detail.fieldFormId || detail.formFieldId) || '');
      const definition = definitions.get(formId + ':' + fieldId) || {};
      const typeId = Number(definition.typeId || fallbackTypeId(formId, fieldId));
      const rawValue = cleanText(detail && detail.value);
      const numericValue = rawValue ? Number(rawValue) : Number.NaN;
      if (Number.isFinite(numericValue)) {
        if (typeId === 1) dependencyValues.set(fieldId, numericValue);
        if (typeId === 2) riskValues.set(fieldId, numericValue);
      }
      return {
        fieldId,
        label: cleanText(definition.label),
        typeId,
        value: rawValue,
      };
    }).filter(item => item.fieldId && item.value);
    const dependencyScore = dependencyValues.size === 6
      ? [...dependencyValues.values()].reduce((total, value) => total + value, 0)
      : null;
    const riskScore = riskValues.size === 8
      ? [...riskValues.values()].reduce((total, value) => total + value, 0)
      : null;
    const practitionerId = String(summary.healthCarePractitionerId || '');
    const practitionerRoleId = String(summary.healthCarePractitionerRoleId || '');
    return {
      id: String(summary.id || ''),
      category,
      recordedAt,
      author: practitioners.get(practitionerId) || '',
      authorId: practitionerId,
      authorRoleId: practitionerRoleId,
      authorRole: roleLabel(practitionerRoleId),
      sourceVersion: cleanText(summary.timeStamp),
      isDeleted: summary.isDeleted === true || summary.deleted === true,
      dependencyScore,
      riskScore,
      items,
    };
  };

  const appendUnexpectedFormWarning = (warnings, unexpectedFormIds) => {
    if (!Array.isArray(warnings) || !unexpectedFormIds.size) return;
    warnings.push(
      `Gestión de Camas informó registros CUDYR con formId no reconocido (${[...unexpectedFormIds].sort().join(', ')}).`
    );
  };

  const buildSnapshot = ({ beds, practitioners, definitions, includeObservations = false, warnings }) => {
    const definitionById = definitionMap(definitions);
    const practitionerById = practitionerMap(practitioners);
    const placements = includeObservations ? root.HhrCudyrPlacementSupport.buildPlacements(beds) : [];
    const unexpectedFormIds = new Set();
    const items = [];
    for (const encounter of root.HhrCudyrCaptureSupport.encountersFromBeds(beds)) {
      const encId = String(encounter && encounter.id || '');
      if (!encId) continue;
      const prepared = root.HhrCudyrCaptureSupport.prepareHistory(
        encounter, summary => normalizeHistoryEntry(summary, definitionById, practitionerById)
      );
      (prepared.unexpectedFormIds || []).forEach(formId => unexpectedFormIds.add(formId));
      const { history, observations, metadataComplete } = prepared;
      const latest = history[0];
      if (!latest && !includeObservations) continue;
      items.push({
        encId,
        crdValue: latest ? latest.category : '',
        crdDateTime: latest ? latest.recordedAt : '',
        author: latest ? latest.author : '',
        authorRole: latest ? latest.authorRole : '',
        source: 'gestion_camas',
        history,
        ...(includeObservations ? { observations, metadataComplete,
          sourcePlacements: placements.filter(value => value.clinicalEpisodeId === encId) } : {}),
      });
    }
    appendUnexpectedFormWarning(warnings, unexpectedFormIds);
    return items;
  };

  const mergeEncounterSnapshots = (officialItems, fallbackItems) => {
    const official = Array.isArray(officialItems) ? officialItems : [];
    const fallback = Array.isArray(fallbackItems) ? fallbackItems : [];
    const officialEncounterIds = new Set(
      official.map(item => String(item && item.encId || '')).filter(Boolean)
    );
    return official.concat(
      fallback.filter(item => {
        const encId = String(item && item.encId || '');
        return encId && !officialEncounterIds.has(encId);
      })
    );
  };

  // Require a single current mapping, with the same patient as the verified Ficha header.
  const forActiveEpisode = (beds, { encId, patientId }) => {
    const candidates = beds.filter(bed => {
      const mapping = bed?.bedEncounterMapping;
      return !bed?.isDeleted && !mapping?.isDeleted && !mapping?.endDateTime &&
        !mapping?.encounterMapping?.isDeleted && String(bed?.encounterId) === String(encId) &&
        String(mapping?.encounterMapping?.encounter?.id) === String(encId);
    });
    if (candidates.length !== 1) return [];
    const encounter = candidates[0].bedEncounterMapping.encounterMapping.encounter;
    const ids = [encounter.patientId, encounter.patient?.id, encounter.patient?.patID].filter(id => id != null);
    return !encounter.isDeleted && ids.length && ids.every(id => String(id) === patientId) &&
      Array.isArray(encounter.formRegistrationSummaryList) ? candidates : [];
  };

  // Never combine the author of an older assessment with a newer category reported by Ficha.
  const latestForWorklist = (row, official) => {
    const format = root.HhrClinicalFormatters;
    const record = (value, date, source, author) => {
      const category = validCategory(value);
      if (!/^[A-D][1-3]$/.test(category)) return null;
      const raw = cleanText(date);
      const stamp = format.normalizeClinicalDateTime(raw);
      const day = format.toIsoDate(stamp || raw);
      const validDay = day && new Date(day).toISOString().startsWith(day);
      if (raw && (!validDay || (stamp ? !Number.isFinite(Date.parse(stamp)) : day !== raw))) return null;
      const recordedAt = stamp ? format.formatDateTimeLabel(stamp) : format.formatDateLabel(day);
      return { category, recordedAt, author: cleanText(author), source };
    };
    // Preserve seconds and offsets for ordering, including the repeated hour in Rapa Nui.
    const compare = (a, b) => {
      const offset = /(?:Z|[+-]\d{2}:?\d{2})$/i;
      if (offset.test(a) && offset.test(b)) return Date.parse(a) - Date.parse(b);
      const clock = raw => {
        const stamp = format.normalizeClinicalDateTime(raw);
        if (!stamp) return format.toIsoDate(raw);
        const instant = new Date(offset.test(stamp) ? stamp : stamp + 'Z');
        const ms = instant.getUTCSeconds() * 1000 + instant.getUTCMilliseconds();
        const time = format.formatDateTimeLabel(stamp).split(' ')[1];
        return format.toPrescriptionDate(stamp) + 'T' + time + ':' + String(ms).padStart(5, '0');
      };
      return clock(a).localeCompare(clock(b));
    };
    const local = record(row.crdValue, row.crdDateTime, 'ficha_medico');
    if (validCategory(row.crdValue) && row.crdDateTime && !local) return { status: 'unavailable' };
    const history = official?.history || [];
    const last = history[0];
    const verified = last && record(last.category, last.recordedAt, 'gestion_camas', last.author);
    if (last && (!verified || !last.id)) return { status: 'unavailable' };
    if (verified && official.observations?.some(other => {
      if (other === last || other.isDeleted) return false;
      const order = compare(other.recordedAt, last.recordedAt);
      return order > 0 || (order === 0 && (other.authorId !== last.authorId || other.category !== last.category));
    })) return { status: 'unavailable' };
    if (verified && local) {
      const a = cleanText(row.crdDateTime), b = cleanText(last.recordedAt);
      const precise = format.normalizeClinicalDateTime(a) && format.normalizeClinicalDateTime(b);
      // A day without a time is not midnight. Only compare days when precision differs.
      const day = raw => format.toPrescriptionDate(raw) || format.toIsoDate(raw);
      const order = !a || !b ? 0 : precise ? compare(a, b) : day(a).localeCompare(day(b));
      if (order > 0) return { status: 'found', ...local };
      if (order === 0 && local.category !== verified.category) return { status: 'unavailable' };
    }
    if (verified) return { status: 'found', ...verified };
    if (official?.observations?.length || official?.metadataComplete === false) return { status: 'unavailable' };
    if (local) return { status: 'found', ...local };
    const empty = official && !validCategory(row.crdValue) && !row.crdDateTime;
    return { status: empty ? 'empty' : 'unavailable' };
  };

  root.HhrGestionCamasCudyr = { buildSnapshot, mergeEncounterSnapshots, roleLabel, forActiveEpisode, latestForWorklist };
})(typeof self !== 'undefined' ? self : globalThis);
