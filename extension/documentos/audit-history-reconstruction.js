/**
 * audit-history-reconstruction.js (extension — importScripts in the SW, require() in tests)
 *
 * Segments a stay around mainland Chile DST midnight-skip days (America/Santiago) and rebuilds the
 * history by joining official segments, the official «Resumen diario del paciente», and an HHR
 * annex from Ficha Médico's clinical history JSON. Everything shown to people stays in Rapa Nui
 * time (TIME-02).
 */
(function (root) {
  'use strict';

  const SERVER_ZONE = 'America/Santiago';
  const MAX_DAYS = 4000;

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: SERVER_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', timeZoneName: 'longOffset',
  });
  const partsOf = instant => {
    const parts = {};
    formatter.formatToParts(instant).forEach(part => { parts[part.type] = part.value; });
    return parts;
  };
  const serverDay = instant => {
    const parts = partsOf(instant);
    return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
  };
  const addDays = (day, count) => {
    const next = new Date(Date.UTC(day.y, day.m - 1, day.d + count));
    return { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate() };
  };
  const dayKey = day => `${day.y}-${String(day.m).padStart(2, '0')}-${String(day.d).padStart(2, '0')}`;
  const compareDays = (left, right) => dayKey(left).localeCompare(dayKey(right));

  /** Mainland offset around midday of a day, written as ±HH:MM. */
  const offsetOn = day => {
    const match = /GMT([+-]\d{2}:\d{2})/.exec(partsOf(Date.UTC(day.y, day.m - 1, day.d, 16)).timeZoneName || '');
    return match ? match[1] : '+00:00';
  };
  const offsetMinutes = offset => {
    const [, sign, hours, minutes] = /([+-])(\d{2}):(\d{2})/.exec(offset);
    return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
  };

  /** A day whose midnight did not exist: the clock moved forward from the day before. */
  const skippedMidnight = day => offsetMinutes(offsetOn(day)) > offsetMinutes(offsetOn(addDays(day, -1)));

  const skippedDaysBetween = (first, last) => {
    const days = [];
    for (let day = first, steps = 0; compareDays(day, last) <= 0 && steps < MAX_DAYS; day = addDays(day, 1), steps += 1) {
      if (skippedMidnight(day)) days.push(day);
    }
    return days;
  };

  const wallClock = (day, time) => `${dayKey(day)}T${time}${offsetOn(day)}`;

  /**
   * Periods of a stay that avoid every day the report server cannot build.
   * Returns { skipped: ['YYYY-MM-DD'], segments: [{ start, end }], parts } where parts lists the
   * segments and the skipped days in time order; no skipped days means no split.
   */
  const segmentsAround = ({ start, end }) => {
    const startAt = Date.parse(start);
    const endAt = Date.parse(end);
    const none = { skipped: [], segments: [], parts: [] };
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || startAt > endAt) return none;
    const lastDay = serverDay(endAt);
    const skipped = skippedDaysBetween(serverDay(startAt), lastDay);
    if (skipped.length === 0) return none;
    const segments = [];
    const parts = [];
    let from = start;
    let fromDay = serverDay(startAt);
    const addSegment = segment => {
      segments.push(segment);
      parts.push({ segment });
    };
    skipped.forEach(day => {
      if (compareDays(fromDay, day) < 0) addSegment({ start: from, end: wallClock(addDays(day, -1), '23:59:59') });
      parts.push({ skippedDay: dayKey(day) });
      fromDay = addDays(day, 1);
      from = wallClock(fromDay, '00:00:00');
    });
    if (compareDays(fromDay, lastDay) <= 0) addSegment({ start: from, end });
    return { skipped: skipped.map(dayKey), segments, parts };
  };

  /** Two periods that split a segment at a mainland midnight, or null when it lies within one day. */
  const halves = ({ start, end }) => {
    const first = serverDay(Date.parse(start));
    const last = serverDay(Date.parse(end));
    const days = Math.round((Date.UTC(last.y, last.m - 1, last.d) - Date.UTC(first.y, first.m - 1, first.d)) / 86400000);
    if (!(days >= 1)) return null;
    const lastOfFirst = addDays(first, Math.floor((days - 1) / 2));
    return [
      { start, end: wallClock(lastOfFirst, '23:59:59') },
      { start: wallClock(addDays(lastOfFirst, 1), '00:00:00'), end },
    ];
  };

  /** The mainland day an instant falls on, as YYYY-MM-DD. */
  const dayOf = instant => dayKey(serverDay(Date.parse(instant)));

  root.HhrAuditHistorySegments = Object.freeze({ dayOf, halves, segmentsAround });
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  /*
   * Measured 2026-11-03: two stays across Sept 6 lost their whole history, run after run, because
   * Eloísa dropped the connection on one of its segments. A segment Eloísa does not serve is asked
   * for in halves, down to single days, and a day it still does not serve is rebuilt like the
   * skipped one. These limits keep an Eloísa that fails everything from multiplying the requests.
   */
  const MAX_SEGMENT_REQUESTS = 20;
  const MAX_UNSERVED_DAYS = 3;
  const unserved = result =>
    !result.buffer && !result.fatal && !result.permanent && (result.status == null || result.status >= 500);

  const create = dependencies => {
    const {
      fetchOfficialPdf, fetchWithTimeout, pdfLib, getJsPDF, dayAnnex, historySegments,
      mergePdfs: injectedMergePdfs, renderAnnex: injectedRenderAnnex,
    } = dependencies || {};
    const hasMerger = typeof injectedMergePdfs === 'function' || Boolean(pdfLib && pdfLib.PDFDocument);
    const hasRenderer = typeof injectedRenderAnnex === 'function' ||
      (typeof getJsPDF === 'function' && Boolean(dayAnnex && typeof dayAnnex.render === 'function'));
    if (
      typeof fetchOfficialPdf !== 'function' || typeof fetchWithTimeout !== 'function' ||
      !hasMerger || !hasRenderer ||
      !dayAnnex || typeof dayAnnex.buildModel !== 'function' ||
      !historySegments || typeof historySegments.halves !== 'function' || typeof historySegments.dayOf !== 'function'
    ) {
      throw new Error('No se pudo inicializar la reconstrucción del historial.');
    }

    const mergePdfs = async buffers => {
      if (typeof injectedMergePdfs === 'function') return injectedMergePdfs(buffers);
      const merged = await pdfLib.PDFDocument.create();
      for (const buffer of buffers) {
        const source = await pdfLib.PDFDocument.load(buffer, { ignoreEncryption: true });
        (await merged.copyPages(source, source.getPageIndices())).forEach(page => merged.addPage(page));
      }
      const bytes = await merged.save();
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    };

    const officialPdf = (info, path, params, label) => {
      const url = new URL(path, info.apiOrigin);
      Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
      return fetchOfficialPdf({ url: url.toString(), token: info.token, label });
    };

    /** The clinical history JSON looks back a number of days from today. */
    const readHistory = async ({ info, encId, earliestDay, nowMs }) => {
      const [y, m, d] = earliestDay.split('-').map(Number);
      const days = Math.max(1, Math.ceil((nowMs - Date.UTC(y, m - 1, d)) / DAY_MS) + 2);
      const url = new URL(
        `/api/encounter/${encodeURIComponent(encId)}/getPatientEncounterHistoryReportServer/false/0/0/-${days}`,
        info.apiOrigin
      );
      try {
        const response = await fetchWithTimeout(url.toString(), {
          headers: { Authorization: info.token, Accept: 'application/json' }, credentials: 'omit', cache: 'no-store',
        });
        if (response.status === 204) return { events: [] };
        if (!response.ok) return { error: 'Ficha Médico respondió HTTP ' + response.status + ' al leer los registros.' };
        const events = typeof root.HhrExtensionRuntime?.readBodyTimed === 'function'
          ? await root.HhrExtensionRuntime.readBodyTimed(response, 'json', 30000)
          : await response.json();
        return Array.isArray(events) ? { events } : { error: 'Ficha Médico entregó registros no válidos.' };
      } catch (error) {
        return { error: 'No se pudieron leer los registros de Ficha Médico: ' + String((error && error.message) || error) };
      }
    };

    const buildAnnex = async ({ history, day, patient, nowMs }) => {
      if (history.error) return { error: history.error };
      try {
        const model = dayAnnex.buildModel({ events: history.events, day });
        const records = model.sections.reduce((sum, section) => sum + section.entries.length, 0);
        if (typeof injectedRenderAnnex === 'function') {
          return { buffer: await injectedRenderAnnex({ model, patient, generatedAt: nowMs }), records };
        }
        const JsPDF = getJsPDF();
        if (typeof JsPDF !== 'function') return { error: 'No se pudo cargar el generador de PDF.' };
        return { buffer: await dayAnnex.render({ JsPDF, model, patient, generatedAt: nowMs }), records };
      } catch (error) {
        return { error: 'No se pudo armar el anexo: ' + String((error && error.message) || error) };
      }
    };

    /** The official daily summary and the HHR annex of one skipped day; each may be missing. */
    const reconstructDay = async ({ info, item, day, history, patient, nowMs }) => {
      const summary = await officialPdf(info, '/api/report/Resumen_diario_paciente.pdf', {
        enc_id: item.encId, fecha: day, fac_id: item.facilityId,
      }, 'el resumen diario del paciente');
      if (summary.fatal) return { fatal: true, error: summary.error };
      const annex = await buildAnnex({ history, day, patient, nowMs });
      return {
        buffers: [summary.buffer, annex.buffer].filter(Boolean),
        status: {
          day,
          dailySummary: Boolean(summary.buffer),
          ...(summary.buffer ? {} : { dailySummaryError: summary.error || 'Falló la descarga.' }),
          annex: Boolean(annex.buffer),
          ...(annex.buffer ? { annexRecords: annex.records } : { annexError: annex.error }),
        },
      };
    };

    const segmentPdf = (info, item, segment) => officialPdf(info, '/api/reportServer/GetHospitalizedEncounterHistory', {
      enc_id: item.encId, start_date: segment.start, end_date: segment.end,
    }, 'el informe historial de hospitalización');

    /** The official pieces of a segment in time order: { buffer } or { unservedDay }, or a failure. */
    const fetchSegment = async ({ info, item, segment, budget, keepAlive }) => {
      if (budget.requests >= MAX_SEGMENT_REQUESTS) return { failure: budget.firstFailure };
      budget.requests += 1;
      keepAlive();
      const result = await segmentPdf(info, item, segment);
      if (result.buffer) return { pieces: [{ buffer: result.buffer }] };
      if (!unserved(result)) return { failure: result };
      budget.firstFailure = budget.firstFailure || result;
      const halves = historySegments.halves(segment);
      if (!halves) {
        if (budget.unservedDays >= MAX_UNSERVED_DAYS) return { failure: budget.firstFailure };
        budget.unservedDays += 1;
        return { pieces: [{ unservedDay: historySegments.dayOf(segment.start) }] };
      }
      const pieces = [];
      for (const half of halves) {
        const part = await fetchSegment({ info, item, segment: half, budget, keepAlive });
        if (part.failure) return part;
        pieces.push(...part.pieces);
      }
      return { pieces };
    };

    /**
     * Returns { buffer, days: [status] } or the failure of an official segment, which the caller
     * may retry. A failed daily summary or annex is reported in days[] instead of failing the file.
     * keepAlive is called before each segment request, so a long split still shows progress.
     */
    const reconstruct = async ({ info, item, split, patient, nowMs, keepAlive = () => {} }) => {
      // Read once, back to the earliest day that needs an annex.
      let history = null;
      let historyFrom = '';
      const historyFor = async day => {
        if (!history || day < historyFrom) {
          historyFrom = day;
          history = await readHistory({ info, encId: item.encId, earliestDay: day, nowMs });
        }
        return history;
      };
      const budget = { requests: 0, unservedDays: 0, firstFailure: null };
      const buffers = [];
      const days = [];
      const addDay = async (day, extra) => {
        const rebuilt = await reconstructDay({ info, item, day, history: await historyFor(day), patient, nowMs });
        if (rebuilt.fatal) return rebuilt;
        buffers.push(...rebuilt.buffers);
        days.push({ ...rebuilt.status, ...extra });
        return null;
      };
      for (const part of split.parts) {
        if (part.segment) {
          const fetched = await fetchSegment({ info, item, segment: part.segment, budget, keepAlive });
          if (fetched.failure) return fetched.failure;
          for (const piece of fetched.pieces) {
            if (piece.buffer) buffers.push(piece.buffer);
            else {
              const fatal = await addDay(piece.unservedDay, { unserved: true });
              if (fatal) return fatal;
            }
          }
          continue;
        }
        const fatal = await addDay(part.skippedDay, {});
        if (fatal) return fatal;
      }
      if (buffers.length === 0) {
        return { permanent: true, error: `Eloísa no entregó nada para el ${split.skipped.join(' y ')} (cambio de hora)` };
      }
      try {
        return { buffer: await mergePdfs(buffers), days };
      } catch (error) {
        return { error: 'No se pudo unir el historial: ' + String((error && error.message) || error) };
      }
    };

    return Object.freeze({ reconstruct });
  };

  const api = Object.freeze({ create });
  root.HhrAuditHistoryReconstruction = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
