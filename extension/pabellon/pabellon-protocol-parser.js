/**
 * pabellon-protocol-parser.js (UMD: MV3 service worker + Vitest)
 *
 * Pure parser for Gestion Quirurgica (gestionquirurgica.eloisa.cl):
 * - Normalizes and strictly RUN-filters surgery rows from Discharge / Recovery / InPabellon APIs.
 * - Inflates and parses official Jasper Protocolo_Operatorio.pdf (FlateDecode pure text streams).
 * - Formats compact clinical summaries ready to paste into Evolucion or Epicrisis.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  root.HhrPabellonProtocolParser = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const STAGE_PRIORITY = Object.freeze({ discharge: 3, recovery: 2, pabellon: 1 });
  const CLEAN_SPACES = /\s+/g;
  const EASTER_ISO_DATE = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const EASTER_HM_TIME = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Pacific/Easter',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const TZ_ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i;
  const MAX_DICT_LOOKBACK = 4096;

  const text = value => (value == null ? '' : String(value).replace(CLEAN_SPACES, ' ').trim());

  const normalizeRun = value => {
    const clean = String(value || '').replace(/[^0-9kK]/g, '').toUpperCase();
    return clean.length >= 6 && clean.length <= 10 ? clean : '';
  };

  const positiveIntString = value => {
    const raw = String(value == null ? '' : value).trim();
    return /^[1-9]\d{0,15}$/.test(raw) ? raw : '';
  };

  const fold = value => text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const normalizeDateIso = value => {
    const raw = text(value);
    if (!raw) return '';
    // ISO instant with explicit timezone offset (Z or ±HH:MM): convert to Pacific/Easter calendar day.
    if (TZ_ISO_INSTANT_RE.test(raw)) {
      const ts = Date.parse(raw);
      if (Number.isFinite(ts)) return EASTER_ISO_DATE.format(new Date(ts));
    }
    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const dmy = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    return '';
  };

  const formatDateDisplay = iso => {
    const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
  };

  const normalizeTime = value => {
    const raw = text(value);
    if (!raw) return '';
    // ISO instant with explicit timezone offset: convert time jointly to Pacific/Easter HH:MM.
    if (TZ_ISO_INSTANT_RE.test(raw)) {
      const ts = Date.parse(raw);
      if (Number.isFinite(ts)) {
        const hm = EASTER_HM_TIME.format(new Date(ts));
        return hm.startsWith('24:') ? `00:${hm.slice(3)}` : hm;
      }
    }
    const match = raw.match(/(?:^|T|\s)(\d{2}:\d{2})(?::\d{2})?/);
    return match ? match[1] : '';
  };

  const firstNonEmpty = (...values) => {
    for (const value of values) {
      const cleaned = text(value);
      if (cleaned) return cleaned;
    }
    return '';
  };

  const normalizeSurgeryRow = (raw, stage, currentEncId, admissionDateIso = '') => {
    if (!raw || typeof raw !== 'object') return null;
    const patientRun = normalizeRun(raw.patientPreferredIdentifierCode || raw.patientRun || raw.run);
    if (!patientRun) return null;
    const opreId = positiveIntString(raw.operativeProtocolEntryId);
    const otreId = positiveIntString(raw.operationTheaterRequestEntryId);
    const patientId = positiveIntString(raw.patientId);
    const encounterId = positiveIntString(raw.encounterId);
    const inpatientId = positiveIntString(raw.inInpatientId);
    const cur = positiveIntString(currentEncId);
    const dateIso = normalizeDateIso(firstNonEmpty(
      raw.interventionDateOperativeProtocol,
      raw.operativeProtocolInterventionDate,
      raw.interventionDate,
      raw.subaInRecoveryDate,
      raw.assignedInterventionDate,
      raw.assignationDate,
      raw.checkInDate,
      raw.assignationStartTime
    ));
    const admission = normalizeDateIso(admissionDateIso);
    const isCurrentEpisode = Boolean(
      (cur && (encounterId === cur || inpatientId === cur)) ||
      (admission && dateIso && dateIso >= admission)
    );
    const baseIntervention = firstNonEmpty(raw.intervencion, raw.interventionName);
    const plane = firstNonEmpty(raw.plano, raw.interventionPlaneName);
    const extremity = firstNonEmpty(raw.extremidad, raw.interventionExtremitiesName);
    const extras = [plane, extremity].filter(part => part && !fold(baseIntervention).includes(fold(part)));
    const intervention = extras.length && baseIntervention
      ? `${baseIntervention} (${extras.join(', ')})`
      : baseIntervention;
    return {
      opreId: opreId || null,
      otreId: otreId || null,
      patientId: patientId || null,
      patientRun,
      encounterId: encounterId || inpatientId || null,
      isCurrentEpisode,
      stage: STAGE_PRIORITY[stage] ? stage : 'discharge',
      dateIso,
      dateDisplay: formatDateDisplay(dateIso),
      startTime: normalizeTime(firstNonEmpty(raw.startTime, raw.assignationStartTime)),
      endTime: normalizeTime(firstNonEmpty(raw.endTimeOperativeProtocol, raw.endTime, raw.assignationEndTime)),
      intervention,
      procedureCode: text(raw.procedureCode),
      postDiagnosis: firstNonEmpty(raw.postDiagnosisName, raw.diagnosisName),
      surgeon: firstNonEmpty(raw.healthCarePractitionerSurgeonName, raw.surgeonName),
      theater: text(raw.operationTheaterName),
      status: text(raw.operationTheaterRequestEntryStatus),
      hasBiopsy: Boolean(positiveIntString(raw.lastBiopsyEntryId)),
    };
  };

  const mergeSurgeries = (sources, expected) => {
    const expectedRun = normalizeRun(expected?.patientRun);
    const currentEncId = positiveIntString(expected?.currentEncId);
    const admissionDateIso = normalizeDateIso(expected?.admissionDateIso);
    if (!expectedRun) return [];
    const byKey = new Map();
    const batches = [
      { stage: 'discharge', rows: sources?.discharge },
      { stage: 'recovery', rows: sources?.recovery },
      { stage: 'pabellon', rows: sources?.pabellon },
    ];
    for (const batch of batches) {
      if (!Array.isArray(batch.rows)) continue;
      for (const raw of batch.rows) {
        const item = normalizeSurgeryRow(raw, batch.stage, currentEncId, admissionDateIso);
        if (!item) continue;
        // Fail-closed identity guard: strict Chilean RUN match (PDF RUN is verified again on download).
        if (item.patientRun !== expectedRun) continue;
        const key = item.opreId
          ? `opre:${item.opreId}`
          : item.otreId
            ? `otre:${item.otreId}`
            : `sig:${item.dateIso}:${fold(item.intervention)}:${item.startTime}`;
        const existing = byKey.get(key);
        if (!existing) {
          byKey.set(key, item);
          continue;
        }
        const existingRank = (existing.opreId ? 10 : 0) + (STAGE_PRIORITY[existing.stage] || 0);
        const nextRank = (item.opreId ? 10 : 0) + (STAGE_PRIORITY[item.stage] || 0);
        const winner = nextRank > existingRank ? item : existing;
        const other = winner === item ? existing : item;
        byKey.set(key, {
          ...winner,
          isCurrentEpisode: winner.isCurrentEpisode || other.isCurrentEpisode,
          postDiagnosis: winner.postDiagnosis || other.postDiagnosis,
          surgeon: winner.surgeon || other.surgeon,
          intervention: winner.intervention || other.intervention,
          theater: winner.theater || other.theater,
          hasBiopsy: winner.hasBiopsy || other.hasBiopsy,
        });
      }
    }
    return [...byKey.values()].sort((a, b) => {
      if (a.isCurrentEpisode !== b.isCurrentEpisode) return a.isCurrentEpisode ? -1 : 1;
      if (a.dateIso !== b.dateIso) return b.dateIso.localeCompare(a.dateIso);
      if (a.startTime !== b.startTime) return b.startTime.localeCompare(a.startTime);
      return Number(b.opreId || 0) - Number(a.opreId || 0);
    });
  };

  // --- Official Jasper Protocolo_Operatorio.pdf reader (pure FlateDecode) ---

  const hasPdfSignature = bytes =>
    bytes && bytes.length >= 5 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;

  const decodePdfLiteral = value => String(value || '')
    .replace(/\\([0-7]{1,3})/g, (_m, octal) => String.fromCharCode(parseInt(octal, 8)))
    .replace(/\\([nrtbf()\\])/g, (_m, esc) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[esc] || esc));

  const findMatchingDictStart = (source, closeIdx) => {
    const floor = Math.max(0, closeIdx - MAX_DICT_LOOKBACK);
    let depth = 1;
    for (let i = closeIdx - 2; i >= floor; i -= 1) {
      const a = source.charCodeAt(i);
      const b = source.charCodeAt(i + 1);
      if (a === 62 && b === 62) { depth += 1; i -= 1; continue; } // '>>'
      if (a === 60 && b === 60) {
        depth -= 1;
        if (depth === 0) return i;
        i -= 1;
      }
    }
    return -1;
  };

  const FLATE_FILTER_RE = /\/Filter\s*(?:\/FlateDecode|\[\s*\/FlateDecode\s*\])/;
  const IMAGE_SUBTYPE_RE = /\/Subtype\s*\/Image\b/;

  const inflateFlateStreams = async bytes => {
    if (typeof DecompressionStream === 'undefined') return [];
    const source = new TextDecoder('latin1').decode(bytes);
    const streams = [];
    // O(N) forward scan for dictionary-terminated stream markers avoids quadratic backtracking.
    const streamHeaderRe = />>\s*stream\r?\n/g;
    let match;
    while ((match = streamHeaderRe.exec(source))) {
      const start = match.index + match[0].length;
      let end = source.indexOf('endstream', start);
      if (end < 0) break;
      const dictStart = findMatchingDictStart(source, match.index);
      const dictSlice = dictStart >= 0 ? source.slice(dictStart, match.index + 2) : '';
      if (dictSlice && FLATE_FILTER_RE.test(dictSlice) && !IMAGE_SUBTYPE_RE.test(dictSlice)) {
        let trimEnd = end;
        while (trimEnd > start && (bytes[trimEnd - 1] === 10 || bytes[trimEnd - 1] === 13)) trimEnd -= 1;
        try {
          const inflated = await new Response(
            new Blob([bytes.slice(start, trimEnd)]).stream().pipeThrough(new DecompressionStream('deflate'))
          ).arrayBuffer();
          streams.push(new TextDecoder('windows-1252').decode(inflated));
        } catch (_error) {
          // Ignore non-Flate or image streams; page text lives in standard FlateDecode streams.
        }
      }
      streamHeaderRe.lastIndex = Math.max(streamHeaderRe.lastIndex, end + 9);
    }
    return streams;
  };

  const extractPdfItems = streams => {
    const pages = [];
    (Array.isArray(streams) ? streams : []).forEach((stream, index) => {
      const items = [];
      let x = 0;
      let y = 0;
      for (const rawLine of String(stream || '').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        const tm = line.match(/^[-0-9.]+\s+[-0-9.]+\s+[-0-9.]+\s+[-0-9.]+\s+(-?[0-9.]+)\s+(-?[0-9.]+)\s+Tm$/);
        if (tm) { x = Number(tm[1]); y = Number(tm[2]); continue; }
        const td = line.match(/^(-?[0-9.]+)\s+(-?[0-9.]+)\s+T[dD]$/);
        if (td) { x += Number(td[1]); y += Number(td[2]); continue; }
        const tj = line.match(/^\(((?:\\.|[^\\)])*)\)\s*Tj$/);
        if (tj) {
          const decoded = text(decodePdfLiteral(tj[1]));
          if (decoded) items.push({ page: index + 1, x, y, text: decoded });
          continue;
        }
        const tjArray = line.match(/^\[(.*)\]\s*TJ$/);
        if (tjArray) {
          const parts = [];
          const litRe = /\(((?:\\.|[^\\)])*)\)/g;
          let m;
          while ((m = litRe.exec(tjArray[1]))) parts.push(decodePdfLiteral(m[1]));
          const joined = text(parts.join(''));
          if (joined) items.push({ page: index + 1, x, y, text: joined });
        }
      }
      if (items.length) {
        items.sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x));
        pages.push(items);
      }
    });
    return pages;
  };

  const KNOWN_LABELS = new Set([
    'fecha de impresion:', 'servicio de salud:', 'establecimiento:', 'ubicacion:',
    'datos protocolo:', 'n° solicitud:', 'n solicitud:', 'tipo solicitud:', 'servicio:',
    'datos del paciente:', 'primer apellido:', 'segundo apellido:', 'nombres:',
    'run:', 'fecha de nacimiento:', 'edad:', 'sexo:', 'genero:',
    'datos pabellon:', 'pabellon:', 'secuencia:', 'fecha:', 'hora inicio:', 'hora termino:', 'duracion:',
    'diagnostico', 'preoperatorio:', 'post operatorio:', 'postoperatorio:',
    'equipo medico', '1° cirujano:', '2° cirujano:', '1° ayudante:', '2° ayudante:', '3° ayudante:',
    'enfermero(a) / matron(a):', 'arsenalero(a):', 'anestesista:', 'aux. anestesista:',
    'pabellonero(a):', 'auxiliar de servicio:',
    'datos operacion', 'anestesia:', 'tipo herida:', 'riesgo operatorio:', 'reintervencion:', 'biopsia:', 'destino:',
    'intervenciones', 'detalle operatorio', 'indicaciones', 'firma cirujano', 'protocolo operatorio',
  ]);

  const isKnownLabel = item => {
    const f = fold(item.text);
    return KNOWN_LABELS.has(f) || (f.endsWith(':') && f.length <= 30 && item.x < 600);
  };

  const findLabel = (items, candidates) => {
    const targets = candidates.map(fold);
    return items.find(item => targets.includes(fold(item.text))) || null;
  };

  const readSameRowField = (items, candidates) => {
    const label = findLabel(items, candidates);
    if (!label) return '';
    const rowItems = items.filter(item =>
      item.page === label.page && item !== label &&
      Math.abs(item.y - label.y) <= 3 && item.x > label.x + 5
    ).sort((a, b) => a.x - b.x);
    const nextLabel = rowItems.find(isKnownLabel);
    const ceilingX = nextLabel ? nextLabel.x - 3 : Infinity;
    return text(rowItems.filter(item => item.x < ceilingX && !isKnownLabel(item)).map(i => i.text).join(' '));
  };

  const readMultiLineAfterLabel = (items, candidates, stopHeadings) => {
    const label = findLabel(items, candidates);
    if (!label) return '';
    const stops = new Set(stopHeadings.map(fold));
    const stopItem = items.find(item =>
      item.page === label.page && item.y < label.y - 2 && stops.has(fold(item.text))
    );
    const floorY = stopItem ? stopItem.y + 2 : label.y - 35;
    const sameRow = readSameRowField(items, candidates);
    const wrapped = items.filter(item =>
      item.page === label.page && item.y < label.y - 3 && item.y > floorY &&
      item.x >= label.x + 40 && !isKnownLabel(item)
    ).sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x));
    return text([sameRow, ...wrapped.map(i => i.text)].filter(Boolean).join(' '));
  };

  const readSectionBlock = (pages, headingCandidates, stopCandidates) => {
    const allItems = pages.flat();
    const startItem = findLabel(allItems, headingCandidates);
    if (!startItem) return '';
    const stopSet = new Set(stopCandidates.map(fold));
    let endItem = null;
    for (const item of allItems) {
      const afterStart = item.page > startItem.page ||
        (item.page === startItem.page && item.y < startItem.y - 2);
      if (!afterStart) continue;
      if (stopSet.has(fold(item.text))) { endItem = item; break; }
    }
    const collected = allItems.filter(item => {
      if (item === startItem) return false;
      if (item.page < startItem.page) return false;
      if (item.page === startItem.page && item.y >= startItem.y - 2) return false;
      if (endItem) {
        if (item.page > endItem.page) return false;
        if (item.page === endItem.page && item.y <= endItem.y + 2) return false;
      }
      const f = fold(item.text);
      if (f === 'firma cirujano' || /^pagina\s+\d+/.test(f)) return false;
      return true;
    });
    // Group items on the same baseline into lines, preserving paragraph breaks.
    const lines = [];
    for (const item of collected) {
      const prev = lines[lines.length - 1];
      if (prev && prev.page === item.page && Math.abs(prev.y - item.y) <= 3) {
        prev.parts.push(item);
      } else {
        lines.push({ page: item.page, y: item.y, parts: [item] });
      }
    }
    return lines
      .map(line => text(line.parts.sort((a, b) => a.x - b.x).map(p => p.text).join(' ')))
      .filter(Boolean)
      .join('\n');
  };

  const parsePdfBuffer = async buffer => {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
    if (!hasPdfSignature(bytes)) {
      return { ok: false, error: 'El archivo recibido no es un PDF válido.' };
    }
    const streams = await inflateFlateStreams(bytes);
    const pages = extractPdfItems(streams);
    const items = pages.flat();
    if (!items.length) {
      return { ok: false, error: 'No se pudo leer texto desde el PDF del protocolo.' };
    }
    const recognized = Boolean(
      findLabel(items, ['Protocolo Operatorio', 'Datos Pabellón:', 'Detalle Operatorio'])
    );
    if (!recognized) {
      return { ok: false, error: 'El PDF descargado no corresponde a un Protocolo Operatorio.' };
    }
    const equipo = {
      cirujano1: readSameRowField(items, ['1° Cirujano:']),
      cirujano2: readSameRowField(items, ['2° Cirujano:']),
      ayudante1: readSameRowField(items, ['1° Ayudante:']),
      ayudante2: readSameRowField(items, ['2° Ayudante:']),
      ayudante3: readSameRowField(items, ['3° Ayudante:']),
      anestesista: readSameRowField(items, ['Anestesista:']),
      auxAnestesista: readSameRowField(items, ['Aux. Anestesista:']),
      enfermera: readSameRowField(items, ['Enfermero(a) / Matron(a):']),
      arsenalero: readSameRowField(items, ['Arsenalero(a):']),
      pabellonero: readSameRowField(items, ['Pabellonero(a):']),
      auxiliarServicio: readSameRowField(items, ['Auxiliar de Servicio:']),
    };
    const parsed = {
      solicitudId: readSameRowField(items, ['N° Solicitud:', 'N Solicitud:']),
      tipoSolicitud: readSameRowField(items, ['Tipo solicitud:']),
      servicio: readSameRowField(items, ['Servicio:']),
      run: normalizeRun(readSameRowField(items, ['RUN:'])),
      pabellon: readSameRowField(items, ['Pabellón:', 'Pabellon:']),
      fecha: readSameRowField(items, ['Fecha:']),
      horaInicio: readSameRowField(items, ['Hora inicio:']),
      horaTermino: readSameRowField(items, ['Hora término:', 'Hora termino:']),
      duracion: readSameRowField(items, ['Duración:', 'Duracion:']),
      diagnosticoPreop: readMultiLineAfterLabel(items, ['Preoperatorio:'], ['Post operatorio:', 'Postoperatorio:', 'Equipo médico']),
      diagnosticoPostop: readMultiLineAfterLabel(items, ['Post operatorio:', 'Postoperatorio:'], ['Equipo médico', '1° Cirujano:']),
      equipo,
      anestesia: readSameRowField(items, ['Anestesia:']),
      tipoHerida: readSameRowField(items, ['Tipo herida:']),
      riesgoOperatorio: readSameRowField(items, ['Riesgo operatorio:']),
      reintervencion: readSameRowField(items, ['Reintervención:', 'Reintervencion:']),
      biopsia: readSameRowField(items, ['Biopsia:']),
      destino: readSameRowField(items, ['Destino:']),
      intervenciones: readSectionBlock(pages, ['Intervenciones'], ['Detalle Operatorio', 'Indicaciones', 'Firma Cirujano']),
      detalleOperatorio: readSectionBlock(pages, ['Detalle Operatorio'], ['Indicaciones', 'Firma Cirujano']),
      indicaciones: readSectionBlock(pages, ['Indicaciones'], ['Firma Cirujano']),
    };
    return { ok: true, parsed };
  };

  const formatClinicalSummary = (surgery, parsed) => {
    const s = surgery || {};
    const p = parsed || {};
    const eq = p.equipo || {};
    const fecha = firstNonEmpty(p.fecha, s.dateDisplay);
    const start = firstNonEmpty(p.horaInicio, s.startTime);
    const end = firstNonEmpty(p.horaTermino, s.endTime);
    const horario = start && end ? `${start}-${end}` : start;
    const pabellon = firstNonEmpty(p.pabellon, s.theater);
    const headParts = [fecha, horario, pabellon].filter(Boolean);
    const lines = [headParts.length ? `Protocolo operatorio (${headParts.join(' · ')}):` : 'Protocolo operatorio:'];
    const intervencion = firstNonEmpty(p.intervenciones?.replace(/\n+/g, '; '), s.intervention);
    if (intervencion) lines.push(`- Intervención: ${intervencion}`);
    if (p.diagnosticoPreop) lines.push(`- Dx preoperatorio: ${p.diagnosticoPreop}`);
    const postop = firstNonEmpty(p.diagnosticoPostop, s.postDiagnosis);
    if (postop) lines.push(`- Dx postoperatorio: ${postop}`);
    const teamParts = [
      firstNonEmpty(eq.cirujano1, s.surgeon) ? `1° Cirujano: ${firstNonEmpty(eq.cirujano1, s.surgeon)}` : '',
      eq.cirujano2 ? `2° Cirujano: ${eq.cirujano2}` : '',
      eq.ayudante1 ? `1° Ayudante: ${eq.ayudante1}` : '',
      eq.anestesista ? `Anestesista: ${eq.anestesista}` : '',
    ].filter(Boolean);
    if (teamParts.length) lines.push(`- Equipo: ${teamParts.join(' · ')}`);
    const opMeta = [
      p.anestesia ? `Anestesia: ${p.anestesia}` : '',
      p.tipoHerida ? `Herida: ${p.tipoHerida}` : '',
      p.riesgoOperatorio ? `Riesgo: ${p.riesgoOperatorio}` : '',
      p.biopsia ? `Biopsia: ${p.biopsia}` : '',
      p.destino ? `Destino: ${p.destino}` : '',
    ].filter(Boolean);
    if (opMeta.length) lines.push(`- ${opMeta.join(' | ')}`);
    if (p.detalleOperatorio) lines.push(`- Detalle operatorio: ${p.detalleOperatorio.replace(/\n+/g, ' ')}`);
    if (p.indicaciones) lines.push(`- Indicaciones: ${p.indicaciones.replace(/\n+/g, ' ')}`);
    return lines.join('\n');
  };

  return Object.freeze({
    normalizeRun,
    normalizeDateIso,
    normalizeSurgeryRow,
    mergeSurgeries,
    parsePdfBuffer,
    formatClinicalSummary,
    hasPdfSignature,
  });
});
