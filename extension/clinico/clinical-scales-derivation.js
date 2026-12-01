/** Pure clinical scale (Braden/Downton/CUDYR), nutrition, and shift-change derivations (worker). */
(function (root) {
  'use strict';

  var fmt = root.HhrClinicalFormatters;
  var normalizeClinicalDateTime = fmt.normalizeClinicalDateTime;
  var isTrueFlag = fmt.isTrueFlag;
  var normalizedAuthor = fmt.normalizedAuthor;
  var authorKey = fmt.authorKey;

  var deriveScaleHistory = function (events, forms, scaleName) {
    var candidates = [];
    var isArchived = function (value) { return isTrueFlag(value); };
    var scalePattern = /downton/i.test(String(scaleName || '')) ? /downton/i : /braden/i;
    var isRequestedScale = function (value) { return scalePattern.test(String(value || '')); };
    var rowLabel = function (row) { return String(row && (row.LABEL || row.label || row.id) || ''); };
    var rowValue = function (row) {
      if (!row) return '';
      var value = row.VALUE != null ? row.VALUE : row.value != null ? row.value : row.valueName;
      return value == null ? '' : String(value).trim();
    };
    var findTotal = function (rows) {
      return rows.find(function (row) {
        var label = rowLabel(row);
        return /(^|_)puntaje$/i.test(label.trim()) || /^puntaje$/i.test(label.trim());
      });
    };
    var findSeverity = function (rows) {
      return rows.find(function (row) {
        return /severidad|resultadoscore/i.test(rowLabel(row));
      });
    };
    var addCandidate = function (rows, dateTime, author, source, tieBreaker) {
      var activeRows = (Array.isArray(rows) ? rows : []).filter(function (row) {
        return row && !isArchived(row.ARCHIVED || row.archived);
      });
      var totalRow = findTotal(activeRows);
      var totalText = rowValue(totalRow).replace(',', '.');
      var total = totalText === '' ? NaN : Number(totalText);
      if (!Number.isFinite(total)) return;
      var severityRow = findSeverity(activeRows);
      var sev = severityRow && (
        severityRow.VALUE_NAME || severityRow.valueName || severityRow.VALUE || severityRow.value
      );
      candidates.push({
        total: total,
        severity: String(sev || '').trim(),
        dateTime: normalizeClinicalDateTime(dateTime),
        author: normalizedAuthor(author),
        source: source,
        tieBreaker: Number(tieBreaker) || 0,
        eventId: /^\d+$/.test(String(tieBreaker || '')) ? String(tieBreaker) : '',
      });
    };

    for (var i = 0; i < (Array.isArray(events) ? events.length : 0); i += 1) {
      var event = events[i] || {};
      var eventRows = (Array.isArray(event.evaluationInstrumentsResume)
        ? event.evaluationInstrumentsResume
        : []).filter(function (row) { return row && isRequestedScale(row.FORM_NAME); });
      if (eventRows.length === 0) continue;
      var eventAuthorRow = eventRows.find(function (row) {
        return row.PUBLISH_DATE_HCP_NAME;
      }) || {};
      addCandidate(
        eventRows,
        event.publishDatetime,
        eventAuthorRow.PUBLISH_DATE_HCP_NAME || eventAuthorRow.HCP_NAME,
        'history',
        event.encounterEventId || event.id
      );
    }

    for (var j = 0; j < (Array.isArray(forms) ? forms.length : 0); j += 1) {
      var form = forms[j] || {};
      if (!isRequestedScale(form.nameForm || form.FORM_NAME)) continue;
      if (isArchived(form.archived || form.ARCHIVED) || isTrueFlag(form.deleted || form.DELETED)) {
        continue;
      }
      var formRows = Array.isArray(form.metaCampList) ? form.metaCampList : [];
      var formTotal = findTotal(formRows) || {};
      addCandidate(
        formRows,
        formTotal.createDatetime || form.createDateTime || form.startDateTime,
        form.authorHealthCarePractitionerName,
        'form',
        form.encounterEventId
      );
    }

    candidates.sort(function (a, b) {
      return b.dateTime.localeCompare(a.dateTime) || b.tieBreaker - a.tieBreaker;
    });
    var unique = [];
    candidates.forEach(function (candidate) {
      // History and form-summary endpoints can expose the same encounter event with
      // different timezone notation. Prefer the shared event id; otherwise compare
      // the clinical wall time so an offset-only difference does not duplicate it.
      var wallDateTime = String(candidate.dateTime || '').slice(0, 19);
      var currentIndex = unique.findIndex(function (existing) {
        if (candidate.eventId && existing.eventId) return candidate.eventId === existing.eventId;
        var sameWallTime = wallDateTime &&
          wallDateTime === String(existing.dateTime || '').slice(0, 19);
        if (!sameWallTime || candidate.total !== existing.total) return false;
        var compatibleSeverity = !candidate.severity || !existing.severity ||
          candidate.severity === existing.severity;
        var compatibleAuthor = !candidate.author || !existing.author ||
          authorKey(candidate.author) === authorKey(existing.author);
        return compatibleSeverity && compatibleAuthor;
      });
      var current = currentIndex >= 0 ? unique[currentIndex] : null;
      var completeness = Number(Boolean(candidate.severity)) + Number(Boolean(candidate.author));
      var currentCompleteness = current
        ? Number(Boolean(current.severity)) + Number(Boolean(current.author))
        : -1;
      if (!current) {
        unique.push(candidate);
      } else if (candidate.source === 'history' || current.source === 'history') {
        var authoritative = candidate.source === 'history' ? candidate : current;
        var complement = authoritative === candidate ? current : candidate;
        unique[currentIndex] = {
          ...authoritative,
          severity: authoritative.severity || complement.severity,
          author: authoritative.author || complement.author,
          eventId: authoritative.eventId || complement.eventId,
        };
      } else if (completeness > currentCompleteness) {
        unique[currentIndex] = candidate;
      }
    });
    return unique
      .sort(function (a, b) {
        return b.dateTime.localeCompare(a.dateTime) || b.tieBreaker - a.tieBreaker;
      })
      .map(function (candidate) {
        return {
          total: candidate.total,
          severity: candidate.severity,
          dateTime: candidate.dateTime,
          author: candidate.author,
          source: candidate.source,
        };
      });
  };

  var deriveLatestBraden = function (events, forms) {
    return deriveScaleHistory(events, forms, 'BRADEN')[0] || null;
  };

  var deriveLatestNutritionOrder = function (entry) {
    var rows = Array.isArray(entry) ? entry : entry && typeof entry === 'object' ? [entry] : [];
    var active = rows
      .filter(function (row) {
        return row && !isTrueFlag(row.archived || row.ARCHIVED) &&
          !isTrueFlag(row.deleted || row.DELETED);
      })
      .map(function (row) {
        return {
          diet: String(row.dietName || row.DIET_type || row.dietType || '').trim(),
          observation: String(row.observation || row.OBSERVATION || '').replace(/\s+/g, ' ').trim(),
          dateTime: normalizeClinicalDateTime(
            row.startDateTime || row.PUBLISH_DATETIME || row.createDateTime || ''
          ),
          author: normalizedAuthor(
            row.authorHealthCarePractitionerName || row.HCP_LEGAL || row.HCPR_NAME || ''
          ),
          id: String(row.guid || row.id || row.encounterEventId || ''),
        };
      })
      .filter(function (row) { return row.diet; })
      .sort(function (a, b) { return b.dateTime.localeCompare(a.dateTime); });
    return active[0] || null;
  };

  var resolveHandoffKind = function (role, practitionerRoleId) {
    var roleName = String(role || '').trim();
    var normalizedRole = roleName.toLowerCase().replace(/\s+/g, ' ');
    var nameKind = /^(m[eé]dico|m[eé]dico cirujano|cirujano)$/.test(normalizedRole)
      ? 'medical'
      : /^enfermer(?:a|o|a\(o\)|o\(a\))?$/.test(normalizedRole)
        ? 'nursing'
        : '';
    var rawRoleId = String(practitionerRoleId == null ? '' : practitionerRoleId).trim();
    var roleId = Number(rawRoleId);
    var idKind = roleId === 1 ? 'medical' : roleId === 2 ? 'nursing' : '';
    if (rawRoleId) return idKind && (!roleName || nameKind === idKind) ? idKind : '';
    return nameKind;
  };

  var handoffEncounterEventTypeId = function (kind) {
    if (kind === 'medical') return 1;
    if (kind === 'nursing') return 2;
    return 0;
  };

  var shiftChangeKind = function (row) {
    if (!row || typeof row !== 'object') return '';
    var rawEventTypeId = row.encounterEventTypeId;
    if (rawEventTypeId !== undefined && rawEventTypeId !== null && String(rawEventTypeId).trim()) {
      var eventTypeId = Number(rawEventTypeId);
      if (eventTypeId === 1) return 'medical';
      if (eventTypeId === 2) return 'nursing';
      return '';
    }
    var roleName = row.authorHealthCarePractitionerRoleName || row.healthCarePractitionerRoleName ||
      row.HCPR_NAME || row.roleName || '';
    var roleId = row.authorHealthCarePractitionerRoleId || row.healthCarePractitionerRoleId ||
      row.HCPR_ID || row.roleId || '';
    return resolveHandoffKind(roleName, roleId);
  };

  var entryMatchesHandoffKind = function (row, kind) {
    if (!kind) return true;
    return shiftChangeKind(row) === kind;
  };

  var deriveLatestShiftChange = function (entries, options) {
    var rows = Array.isArray(entries)
      ? entries
      : entries && typeof entries === 'object' ? [entries] : [];
    var kind = options && options.kind || 'nursing';
    var active = rows
      .filter(function (row) {
        return row && entryMatchesHandoffKind(row, kind) &&
          !isTrueFlag(row.archived || row.ARCHIVED) && !isTrueFlag(row.deleted || row.DELETED);
      })
      .map(function (row) {
        return {
          id: String(row.id || ''),
          guid: String(row.guid || ''),
          encounterEventId: String(row.encounterEventId || ''),
          observation: String(row.observation || row.OBSERVATION || '').replace(/\s+/g, ' ').trim(),
          dateTime: normalizeClinicalDateTime(
            row.startDateTime || row.PUBLISH_DATETIME || row.createDateTime || ''
          ),
          author: normalizedAuthor(
            row.authorHealthCarePractitionerName || row.HCP_LEGAL || row.HCP_NAME || ''
          ),
          authorRole: String(
            row.authorHealthCarePractitionerRoleName || row.healthCarePractitionerRoleName ||
              row.HCPR_NAME || ''
          ).replace(/\s+/g, ' ').trim(),
          handoffKind: shiftChangeKind(row),
          isSigned: isTrueFlag(row.isSigned),
          requiresValidation: isTrueFlag(row.requiresValidation),
        };
      })
      .filter(function (row) { return row.observation; })
      .sort(function (a, b) {
        return b.dateTime.localeCompare(a.dateTime) || Number(b.id || 0) - Number(a.id || 0);
      });
    return active[0] || null;
  };

  var calculateCudyrCategory = function (fields) {
    var rows = Array.isArray(fields) ? fields : [];
    var dependency = rows
      .filter(function (row) { return Number(row.typeId) === 1; })
      .reduce(function (sum, row) { return sum + Number(row.value || 0); }, 0);
    var risk = rows
      .filter(function (row) { return Number(row.typeId) === 2; })
      .reduce(function (sum, row) { return sum + Number(row.value || 0); }, 0);
    var dependencyClass = dependency <= 6 ? 3 : dependency <= 12 ? 2 : 1;
    var riskClass = risk <= 5 ? 'D' : risk <= 11 ? 'C' : risk <= 18 ? 'B' : 'A';
    return {
      dependency: dependency,
      risk: risk,
      value: riskClass + dependencyClass,
    };
  };

  var api = Object.freeze({
    deriveScaleHistory: deriveScaleHistory,
    deriveLatestBraden: deriveLatestBraden,
    deriveLatestNutritionOrder: deriveLatestNutritionOrder,
    resolveHandoffKind: resolveHandoffKind,
    handoffEncounterEventTypeId: handoffEncounterEventTypeId,
    shiftChangeKind: shiftChangeKind,
    entryMatchesHandoffKind: entryMatchesHandoffKind,
    deriveLatestShiftChange: deriveLatestShiftChange,
    calculateCudyrCategory: calculateCudyrCategory,
  });

  root.HhrClinicalScalesDerivation = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
