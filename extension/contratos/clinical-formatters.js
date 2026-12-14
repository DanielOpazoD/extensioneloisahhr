/** Pure clinical URL, RUN, date/time, age, and author formatters shared across worlds. */
(function (root) {
  'use strict';
  if (root.HhrClinicalFormatters) return;

  var FICHA_ORIGIN = 'https://fichamedico.rayensalud.cl';
  var NURSE_ROUTE_RE = /^\/dashboard\/encounter-list-nurse\/(\d+)\/?$/;
  var EASTER_TIME_ZONE = 'Pacific/Easter';

  var resolveNursingEncounterId = function (value) {
    try {
      var url = new URL(String(value || ''), FICHA_ORIGIN);
      if (url.origin !== FICHA_ORIGIN) return '';
      var match = url.pathname.match(NURSE_ROUTE_RE);
      return match ? match[1] : '';
    } catch (_error) {
      return '';
    }
  };

  // Nursing profiles are not guaranteed to keep the `-nurse` route after every internal
  // navigation. Resolve the clinical episode from either supported work-list route via HhrEloisaMap.
  var resolveEncounterId = function (value) {
    try {
      var url = new URL(String(value || ''), FICHA_ORIGIN);
      if (url.origin !== FICHA_ORIGIN) return '';
      var map = root.HhrEloisaMap;
      var queryId =
        url.searchParams.get('encId') ||
        url.searchParams.get('enc_id') ||
        url.searchParams.get('encounterId');
      if (map.isFicha(url.pathname)) {
        var pathId = url.pathname.split('/')[3] || '';
        return /^\d+$/.test(String(queryId || '')) && String(queryId) !== pathId
          ? ''
          : pathId;
      }
      if (!map.isWorklist(url.pathname)) return '';
      if (/^\d+$/.test(String(queryId || ''))) return String(queryId);
      return '';
    } catch (_error) {
      return '';
    }
  };

  var isNursingRouteUrl = function (value) {
    try {
      var url = new URL(String(value || ''), FICHA_ORIGIN);
      return (
        url.origin === FICHA_ORIGIN &&
        /\/dashboard\/encounter-list-nurse(?:\/|$)/.test(url.pathname)
      );
    } catch (_error) {
      return false;
    }
  };

  var toIsoDate = function (value) {
    var text = String(value || '').trim();
    var match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return '';
    var date = new Date(match[1] + '-' + match[2] + '-' + match[3] + 'T12:00:00Z');
    return Number.isNaN(date.getTime()) ? '' : match[1] + '-' + match[2] + '-' + match[3];
  };

  var toDateTime = function (value) {
    var normalized = String(value || '').trim();
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(normalized) ? normalized : '';
  };

  var normalizeClinicalDateTime = function (value) {
    var normalized = String(value || '').trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(normalized)) return normalized;
    var display = normalized.match(
      /^(\d{1,2})-(\d{1,2})-(\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/
    );
    if (!display) return '';
    return display[3] + '-' + display[2].padStart(2, '0') + '-' + display[1].padStart(2, '0') +
      'T' + display[4].padStart(2, '0') + ':' + display[5] + ':' + (display[6] || '00');
  };

  var formatDateLabel = function (isoDate) {
    var normalized = toIsoDate(isoDate);
    if (!normalized) return '';
    var parts = normalized.split('-');
    return parts[2] + '-' + parts[1] + '-' + parts[0];
  };

  var formatDateTimeLabel = function (value) {
    var normalized = toDateTime(value);
    if (!normalized) return formatDateLabel(value);
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
      var instant = new Date(normalized);
      if (!Number.isNaN(instant.getTime())) {
        var parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: EASTER_TIME_ZONE,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).formatToParts(instant);
        var part = function (type) {
          var found = parts.find(function (item) { return item.type === type; });
          return found ? found.value : '';
        };
        return part('day') + '-' + part('month') + '-' + part('year') +
          ' ' + part('hour') + ':' + part('minute');
      }
    }
    // clinical-clock-allow raw-offset-clock: Offset-bearing values return through Intl above; remaining text is local wall time.
    return formatDateLabel(normalized) + ' ' + normalized.slice(11, 16);
  };

  // One easy-to-read interior tick. Only the axis is rounded, never the samples.
  function trendScale(low, high, counts) {
    if (low === high) return [low];
    const span = high - low;
    const power = 10 ** Math.floor(Math.log10(span));
    for (const step of [power, power / 2, power / 5]) {
      if (counts && step < 1) break;
      const mid = Number((Math.round((low + span / 2) / step) * step).toPrecision(12));
      if (mid - low >= span * .3 && high - mid >= span * .3) return [high, mid, low];
    }
    return [high, low];
  }

  // Report labels are local days, independent of the browser's zone.
  function trendDays(first, last) {
    const months = 'ene feb mar abr may jun jul ago sept oct nov dic'.split(' ');
    const read = label => /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(label);
    const a = read(first), b = read(last);
    const valid = m => m && months[m[2] - 1] && Number(m[1]) >= 1 && Number(m[1]) <= 31;
    if (!valid(a) || !valid(b)) return [];
    const format = m => Number(m[1]) + ' ' + months[m[2] - 1] + (a[3] === b[3] ? '' : ' ' + m[3]);
    return [...new Set([format(a),format(b)])];
  }

  var toPrescriptionDate = function (value) {
    var normalized = normalizeClinicalDateTime(value);
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) return toIsoDate(normalized);
    var instant = new Date(normalized);
    if (Number.isNaN(instant.getTime())) return '';
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: EASTER_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(instant);
    return ['year', 'month', 'day'].map(function (type) {
      return parts.find(function (part) { return part.type === type; }).value;
    }).join('-');
  };

  var formatAgeLabel = function (birthDate, referenceValue) {
    var birthMatch = String(birthDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!birthMatch) return '';
    var birthYear = Number(birthMatch[1]);
    var birthMonth = Number(birthMatch[2]);
    var birthDay = Number(birthMatch[3]);
    if (birthMonth < 1 || birthMonth > 12 || birthDay < 1 ||
        birthDay > new Date(Date.UTC(birthYear, birthMonth, 0)).getUTCDate()) return '';

    var referenceParts = null;
    var referenceText = String(referenceValue || '').trim();
    var localReference = referenceText.match(
      /^(\d{4})-(\d{2})-(\d{2})(?!.*(?:Z|[+-]\d{2}:?\d{2})$)/i
    );
    if (localReference) {
      referenceParts = [
        Number(localReference[1]), Number(localReference[2]), Number(localReference[3]),
      ];
    } else {
      var referenceDate = referenceValue instanceof Date
        ? referenceValue
        : referenceText ? new Date(referenceText) : new Date();
      if (Number.isNaN(referenceDate.getTime())) return '';
      var dateParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: EASTER_TIME_ZONE,
        year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(referenceDate);
      var datePart = function (type) {
        var found = dateParts.find(function (item) { return item.type === type; });
        return found ? Number(found.value) : 0;
      };
      referenceParts = [datePart('year'), datePart('month'), datePart('day')];
    }
    var year = referenceParts[0];
    var month = referenceParts[1];
    var day = referenceParts[2];
    if (!year || !month || !day) return '';
    var years = year - birthYear;
    var months = month - birthMonth;
    var days = day - birthDay;
    if (days < 0) {
      months -= 1;
      days += new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    if (years < 0) return '';
    return years + (years === 1 ? ' año, ' : ' años, ') +
      months + (months === 1 ? ' mes, ' : ' meses, ') +
      days + (days === 1 ? ' día' : ' días');
  };

  var formatRun = function (value) {
    var raw = String(value || '').trim();
    if (!raw || /[^0-9kK.\-\s]/.test(raw)) return '';
    var normalized = raw.replace(/[^0-9kK]/g, '').toUpperCase();
    if (normalized.length < 2 || normalized.length > 9) return '';
    var body = normalized.slice(0, -1);
    var verifier = normalized.slice(-1);
    if (!/^\d{1,8}$/.test(body) || !/^(?:\d|K)$/.test(verifier)) return '';
    var sum = 0;
    var multiplier = 2;
    for (var index = body.length - 1; index >= 0; index -= 1) {
      sum += Number(body[index]) * multiplier;
      multiplier = multiplier === 7 ? 2 : multiplier + 1;
    }
    var remainder = 11 - (sum % 11);
    var expectedVerifier = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
    if (verifier !== expectedVerifier) return '';
    var grouped = '';
    while (body.length > 3) {
      grouped = '.' + body.slice(-3) + grouped;
      body = body.slice(0, -3);
    }
    return body + grouped + '-' + verifier;
  };

  var isTrueFlag = function (value) {
    var normalized = String(value == null ? '' : value).trim().toLowerCase();
    return value === true || value === 1 ||
      normalized === 'true' || normalized === '1' || normalized === 's';
  };

  var normalizedAuthor = function (value) {
    return String(value || '')
      .replace(/\s+/g, ' ')
      .trim()
      // Some Downton history rows prepend the publication timestamp to the professional name.
      .replace(
        /^(?:(?:\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\s*(?:[·|,;–—-]\s*)?)+/,
        ''
      )
      .trim();
  };

  var authorKey = function (name) {
    return normalizedAuthor(name)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sin-profesional';
  };

  var api = Object.freeze({
    resolveNursingEncounterId: resolveNursingEncounterId,
    resolveEncounterId: resolveEncounterId,
    isNursingRouteUrl: isNursingRouteUrl,
    toIsoDate: toIsoDate,
    toDateTime: toDateTime,
    normalizeClinicalDateTime: normalizeClinicalDateTime,
    trendScale: trendScale,
    trendDays: trendDays,
    formatDateLabel: formatDateLabel,
    formatDateTimeLabel: formatDateTimeLabel,
    toPrescriptionDate: toPrescriptionDate,
    formatAgeLabel: formatAgeLabel,
    formatRun: formatRun,
    isTrueFlag: isTrueFlag,
    normalizedAuthor: normalizedAuthor,
    authorKey: authorKey,
  });

  root.HhrClinicalFormatters = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
