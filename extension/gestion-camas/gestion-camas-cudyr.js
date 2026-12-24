/** Captured CUDYR source versions, placements, and pure normalizer for Gestión de Camas. */
(function (root) {
  'use strict';
  const KNOWN_CUDYR_FORM_IDS = new Set([1, 2]);
  const CUDYR_CATEGORY_PATTERN = /^[A-D][1-3]$/i;
  const DEFAULT_DEFINITIONS_TTL_MS = 30 * 60 * 1000;
  const DEFAULT_PRACTITIONERS_TTL_MS = 5 * 60 * 1000;

  const compareIdDesc = (leftRaw, rightRaw) => {
    const left = String(leftRaw == null ? '' : leftRaw).trim();
    const right = String(rightRaw == null ? '' : rightRaw).trim();
    if (left === right) return 0;
    if (!left) return 1;
    if (!right) return -1;
    if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
      const normLeft = left.replace(/^0+/, '') || '0';
      const normRight = right.replace(/^0+/, '') || '0';
      if (normLeft.length !== normRight.length) return normRight.length - normLeft.length;
      if (normLeft !== normRight) return normRight > normLeft ? 1 : -1;
    }
    return right > left ? 1 : -1;
  };

  const compareStringsAsc = (leftRaw, rightRaw) => {
    const left = String(leftRaw == null ? '' : leftRaw);
    const right = String(rightRaw == null ? '' : rightRaw);
    return left === right ? 0 : left < right ? -1 : 1;
  };

  const compareNullableDesc = (leftRaw, rightRaw) => {
    const left = typeof leftRaw === 'number' && Number.isFinite(leftRaw) ? leftRaw : -Infinity;
    const right = typeof rightRaw === 'number' && Number.isFinite(rightRaw) ? rightRaw : -Infinity;
    return left === right ? 0 : right > left ? 1 : -1;
  };

  const compareCudyrEntries = (a, b) =>
    Date.parse(b.recordedAt) - Date.parse(a.recordedAt) ||
    compareIdDesc(a.id, b.id) ||
    compareStringsAsc(a.recordedAt, b.recordedAt) ||
    compareStringsAsc(a.category, b.category) ||
    compareStringsAsc(a.author, b.author) ||
    compareNullableDesc(a.dependencyScore, b.dependencyScore) ||
    compareNullableDesc(a.riskScore, b.riskScore);

  const readMetadata = async (result, label, warnings) => {
    if (result.status === 'rejected') {
      warnings.push(`No se pudo consultar ${label}; el historial se conserva sin esos metadatos.`);
      return [];
    }
    if (!result.value.ok) {
      warnings.push(
        `Gestión de Camas respondió HTTP ${result.value.status} al consultar ${label}; ` +
        'el historial se conserva sin esos metadatos.'
      );
      return [];
    }
    try {
      const rows = await result.value.json();
      if (!Array.isArray(rows)) throw new Error('Invalid metadata response');
      return rows;
    } catch (_error) {
      warnings.push(`Gestión de Camas entregó ${label} inválidos; el historial se conserva sin esos metadatos.`);
      return [];
    }
  };

  const createMetadataCache = ({
    definitionsTtlMs = DEFAULT_DEFINITIONS_TTL_MS,
    practitionersTtlMs = DEFAULT_PRACTITIONERS_TTL_MS,
    now = () => Date.now(),
  } = {}) => {
    const scopes = new Map();
    const ttlFor = kind => (kind === 'definitions' ? definitionsTtlMs : practitionersTtlMs);
    const entryFor = (scopeKey, kind) => {
      const bucket = scopes.get(scopeKey);
      return bucket ? bucket[kind] || null : null;
    };
    const getFresh = (scopeKey, kind) => {
      const entry = entryFor(scopeKey, kind);
      if (!entry || !Array.isArray(entry.rows) || !entry.rows.length) return null;
      const age = now() - entry.fetchedAt;
      return age >= 0 && age < ttlFor(kind) ? entry.rows : null;
    };
    const getFallback = (scopeKey, kind) => {
      const entry = entryFor(scopeKey, kind);
      return entry && Array.isArray(entry.rows) && entry.rows.length ? entry.rows : null;
    };
    const remember = (scopeKey, kind, rows) => {
      if (!scopeKey || !Array.isArray(rows) || !rows.length) return;
      const bucket = scopes.get(scopeKey) || {};
      bucket[kind] = { rows, fetchedAt: now() };
      scopes.set(scopeKey, bucket);
    };
    const clear = scopeKey => {
      if (scopeKey) scopes.delete(scopeKey);
      else scopes.clear();
    };
    return Object.freeze({ getFresh, getFallback, remember, clear });
  };

  const encountersFromBeds = beds => {
    const byId = new Map();
    for (const bed of Array.isArray(beds) ? beds : []) {
      const mapping = bed && bed.bedEncounterMapping;
      const encounter = mapping && mapping.encounterMapping && mapping.encounterMapping.encounter;
      if (!encounter || !encounter.id) continue;
      const id = String(encounter.id);
      const existing = byId.get(id) || { id, formRegistrationSummaryList: [] };
      if (Array.isArray(encounter.formRegistrationSummaryList)) {
        existing.formRegistrationSummaryList.push(...encounter.formRegistrationSummaryList);
      }
      byId.set(id, existing);
    }
    return [...byId.values()];
  };

  const hasMissingPractitioner = (beds, practitioners) => {
    if (!Array.isArray(practitioners) || !practitioners.length) return false;
    const knownIds = new Set(
      practitioners.map(row => String(row && row.id || '')).filter(Boolean)
    );
    for (const encounter of encountersFromBeds(beds)) {
      for (const summary of encounter.formRegistrationSummaryList) {
        if (!summary || !KNOWN_CUDYR_FORM_IDS.has(Number(summary.formId))) continue;
        const practitionerId = String(summary.healthCarePractitionerId || '').trim();
        if (practitionerId && !knownIds.has(practitionerId)) return true;
      }
    }
    return false;
  };

  const projectHistory = observations => {
    const byId = new Map();
    for (const entry of observations) {
      const versions = byId.get(entry.id) || [];
      versions.push(entry);
      byId.set(entry.id, versions);
    }
    // timeStamp is opaque and creationDate is not a revision timestamp. Never guess a winning
    // version: conflicting source versions (including any tombstone) stay in the archive only.
    return [...byId.values()].filter(versions => versions.length === 1 && !versions[0].isDeleted)
      .map(versions => versions[0]).sort(compareCudyrEntries);
  };

  const collectUnexpectedFormIds = rawSummaries => {
    const unexpected = new Set();
    for (const summary of rawSummaries) {
      if (!summary || summary.isDeleted === true || summary.deleted === true) continue;
      const formId = Number(summary.formId);
      if (KNOWN_CUDYR_FORM_IDS.has(formId)) continue;
      const value = String(summary.value == null ? '' : summary.value).trim();
      if (CUDYR_CATEGORY_PATTERN.test(value)) {
        unexpected.add(String(summary.formId == null || summary.formId === '' ? 'desconocido' : summary.formId));
      }
    }
    return [...unexpected].sort(compareStringsAsc);
  };

  const prepareHistory = (encounter, normalize) => {
    const rawSummaries = Array.isArray(encounter.formRegistrationSummaryList) ? encounter.formRegistrationSummaryList : [];
    const summaries = rawSummaries.filter(summary => summary && KNOWN_CUDYR_FORM_IDS.has(Number(summary.formId)));
    const unexpectedFormIds = collectUnexpectedFormIds(rawSummaries);
    const normalized = summaries.map(normalize);
    const observations = [...new Map(normalized.filter(Boolean).map(entry => [JSON.stringify(entry), entry])).values()]
      .sort(compareCudyrEntries);
    const completeEntry = entry =>
      entry.id && entry.authorId && entry.author &&
      entry.authorRoleId && entry.sourceVersion && entry.items.length === 14;
    const validSummary = (summary, index) => {
      const value = String(summary.value || '').trim();
      return !value || /^S\/?C$/i.test(value) || normalized[index];
    };
    return {
      observations,
      history: projectHistory(observations),
      unexpectedFormIds,
      metadataComplete: observations.every(completeEntry) && summaries.every(validSummary),
    };
  };

  root.HhrCudyrCaptureSupport = {
    readMetadata,
    createMetadataCache,
    hasMissingPractitioner,
    compareCudyrEntries,
    prepareHistory,
    encountersFromBeds,
  };
})(typeof self !== 'undefined' ? self : globalThis);

/** Preserve the source bed interval without confusing stale nested mappings with occupancy. */
(function (root) {
  'use strict';
  const text = value => String(value == null ? '' : value).trim();
  const fold = value => root.HhrSharedUtils.stripAccents(text(value)).toUpperCase();
  const modality = (bed, parentBedId, bedId) => {
    if (parentBedId) return 'cuna';
    const label = fold([bed.name, bed.shortName, bed.hospitalDepartmentName].join(' / '));
    if (/(?:^|[^A-Z])CMA/.test(label) ||
      label.includes('QUIRURGICA INDIFERENCIADA') && !label.includes('MEDICO')) return 'cma';
    return bedId ? 'hospitalizacion' : 'desconocida';
  };
  const buildPlacements = beds => {
    const placements = [];
    for (const bed of Array.isArray(beds) ? beds : []) {
      const mapping = bed && bed.bedEncounterMapping;
      const encounter = mapping && mapping.encounterMapping && mapping.encounterMapping.encounter;
      const clinicalEpisodeId = text(encounter && encounter.id);
      if (!clinicalEpisodeId || clinicalEpisodeId === '0') continue;
      const parentBedId = root.HhrGestionCamasClinicalCribs.parentBedIdFromRecord(bed);
      const bedId = parentBedId || root.HhrGestionCamasActiveBeds.bedIdFromLabel(bed.shortName) ||
        root.HhrGestionCamasActiveBeds.bedIdFromLabel(bed.name) || '';
      const isDeleted = bed.isDeleted === true || mapping.isDeleted === true;
      placements.push({
        clinicalEpisodeId,
        sourceMappingId: text(mapping.id), sourceBedId: text(bed.id),
        sourceBedLabel: text(bed.name || bed.shortName),
        sourceDepartmentId: text(mapping.hospitalDepartmentId || bed.hospitalDepartmentId),
        sourceDepartmentLabel: text(bed.hospitalDepartmentName),
        sourceVersion: text(mapping.timeStamp),
        sourceStartAt: text(mapping.startDateTime), sourceEndAt: text(mapping.endDateTime),
        currentAssignment: !isDeleted && text(bed.encounterId) === clinicalEpisodeId,
        isDeleted, bedId, modality: modality(bed, parentBedId, bedId),
      });
    }
    return [...new Map(placements.map(value => [JSON.stringify(value), value])).values()];
  };
  root.HhrCudyrPlacementSupport = Object.freeze({ buildPlacements });
})(typeof self !== 'undefined' ? self : globalThis);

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
