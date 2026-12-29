/**
 * Read-only, 0-PHI frequency audit of Eloísa's Plan de tratamiento assigned cares (DEC-147, DEC-148).
 *
 * Scans active hospitalized episodes from Ficha Médico and historical discharged episodes
 * resolved locally via Gestión de Camas (Alta Administrativa report + RUN -> encounterId in RAM),
 * aggregates strictly anonymous counts per careId, and exports a 4-sheet Excel workbook via the
 * shared offscreen SheetJS worker.
 */
(function (root) {
  'use strict';

  const NURSING_LISTS = Object.freeze(['noveltyNurseList', 'uneventfulNurseList', 'incomeNurseList']);
  const DEFAULT_MAX_DISCHARGED = 400;
  const MAX_DISCHARGED_CAP = 1000;
  const CONCURRENCY = 5;
  const EPISODE_TIMEOUT_MS = 12_000;
  const HOSPITAL_ZONE = 'Pacific/Easter';
  const FICHAMEDICO_ORIGIN = 'https://fichamedico.rayensalud.cl';

  const NEAR_DUPLICATE_GROUPS = Object.freeze([
    ['Cama frenada', [45, 176, 189]],
    ['Brazalete de identificación', [37, 41, 169]],
    ['Cambio / revisión de pañal', [18, 158, 186]],
    ['Cambio de humidificador', [109, 183]],
    ['Permeabilizar SNG', [20, 83, 180]],
    ['Lubricación / hidratación de piel', [156, 172]],
  ]);

  const fold = value => {
    if (root.HhrSharedUtils && typeof root.HhrSharedUtils.plain === 'function') {
      return root.HhrSharedUtils.plain(value);
    }
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  const cleanText = value => String(value ?? '').replace(/\s+/g, ' ').trim();

  // Strip RUT-like patterns and long numeric identifiers (phones, IDs) from free-text otherText.
  const sanitizeOtherText = value => {
    const text = cleanText(value);
    if (!text) return '';
    return text
      .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, '[ID]')
      .replace(/\b\d{6,}\b/g, '[NUM]')
      .slice(0, 80);
  };

  const pct = (count, denom) => (denom > 0 ? Math.round((count / denom) * 1000) / 10 : 0);

  const stampSortValue = row => {
    if (!row || typeof row !== 'object') return 0;
    const raw = row.dateDischarge || row.endPeriod || row.dischargeDatetime ||
      row.endDateTime || row.endDatetime || row.admissionDatetime ||
      row.startDateTime || row.recordDatetime || '';
    const parsed = raw ? Date.parse(String(raw)) : NaN;
    if (Number.isFinite(parsed)) return parsed;
    const numericId = Number(row.id);
    return Number.isFinite(numericId) ? numericId : 0;
  };

  const extractEncounterIds = rows => {
    const out = [];
    if (!Array.isArray(rows)) return out;
    for (const row of rows) {
      const id = cleanText(row && (row.id ?? row.encounterId));
      if (/^\d+$/.test(id)) out.push({ id, sort: stampSortValue(row) });
    }
    return out;
  };

  const isTrustedFichaSender = sender => {
    if (!sender || typeof sender !== 'object') return false;
    if (sender.frameId != null && sender.frameId !== 0) return false;
    const url = String(sender.url || (sender.tab && sender.tab.url) || '');
    return url.startsWith(FICHAMEDICO_ORIGIN + '/') || url === FICHAMEDICO_ORIGIN;
  };

  let hospitalDateFmt = null;
  const hospitalDateStamp = date => {
    try {
      hospitalDateFmt ||= new Intl.DateTimeFormat('en-CA', {
        timeZone: HOSPITAL_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      });
      const parts = Object.fromEntries(hospitalDateFmt.formatToParts(date).map(part => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}`;
    } catch {
      return date.toISOString().slice(0, 10);
    }
  };

  let hospitalDateTimeFmt = null;
  const hospitalDateTimeLabel = date => {
    try {
      hospitalDateTimeFmt ||= new Intl.DateTimeFormat('es-CL', {
        timeZone: HOSPITAL_ZONE, dateStyle: 'short', timeStyle: 'short',
      });
      return hospitalDateTimeFmt.format(date);
    } catch {
      return date.toISOString();
    }
  };

  const shiftIsoDay = (isoDay, deltaDays) => {
    const [year, month, day] = String(isoDay || '').split('-').map(Number);
    if (!year || !month || !day) return '';
    return new Date(Date.UTC(year, month - 1, day + deltaDays)).toISOString().slice(0, 10);
  };

  const isoDayFromValue = value => {
    const raw = cleanText(value);
    if (!raw) return '';
    if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)) {
      const parsed = Date.parse(raw);
      return Number.isFinite(parsed) ? hospitalDateStamp(new Date(parsed)) : '';
    }
    const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
    if (iso) return iso[1];
    const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(raw);
    if (dmy) {
      return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
    }
    return '';
  };

  const resolvePeriodWindow = (period, currentDate) => {
    const key = cleanText(period) || '30d';
    if (key === '0d') {
      return { key: '0d', dateStart: '', dateEnd: '', lastDay: '', label: 'Solo hospitalizados actuales' };
    }
    const today = hospitalDateStamp(currentDate);
    if (key === 'prev-month') {
      const [year, month] = today.split('-').map(Number);
      const dateStart = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
      const dateEnd = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
      const lastDay = shiftIsoDay(dateEnd, -1);
      return {
        key: 'prev-month',
        dateStart,
        dateEnd,
        lastDay,
        label: `Mes anterior (${dateStart} a ${lastDay})`,
      };
    }
    const days = key === '90d' ? 90 : key === '60d' ? 60 : 30;
    const dateStart = shiftIsoDay(today, -days);
    const dateEnd = shiftIsoDay(today, 1);
    return {
      key: `${days}d`,
      dateStart,
      dateEnd,
      lastDay: today,
      label: `Últimos ${days} días (${dateStart} a ${today})`,
    };
  };

  const createEntry = (careId, name, inCatalog) => ({
    careId,
    name: cleanText(name) || `Cuidado #${careId}`,
    inCatalog: Boolean(inCatalog),
    activeEpisodes: 0,
    dischargedEpisodes: 0,
    totalEpisodes: 0,
    scheduledGroups: 0,
  });

  const aggregate = ({ catalog = [], episodeRecords = [], meta = {} }) => {
    const stats = new Map();
    const byFoldedName = new Map();

    for (const item of Array.isArray(catalog) ? catalog : []) {
      const careId = Number(item && (item.careId ?? item.id));
      if (!Number.isFinite(careId) || careId <= 0) continue;
      const name = cleanText(item.subCareName || item.name);
      if (!stats.has(careId)) stats.set(careId, createEntry(careId, name, true));
      const key = fold(name);
      if (key) {
        const list = byFoldedName.get(key) || [];
        if (!list.includes(careId)) list.push(careId);
        byFoldedName.set(key, list);
      }
    }

    const otherCounts = new Map();
    let activeAnalyzed = 0;
    let dischargedAnalyzed = 0;
    let episodesWithCares = 0;
    let episodesWithoutCares = 0;
    let totalOtherAssignments = 0;

    for (const record of Array.isArray(episodeRecords) ? episodeRecords : []) {
      const isActive = record && record.cohort === 'active';
      if (isActive) activeAnalyzed += 1;
      else dischargedAnalyzed += 1;

      const cares = Array.isArray(record && record.assignedCares)
        ? record.assignedCares.filter(item => item && !item.deleted)
        : [];
      if (!cares.length) {
        episodesWithoutCares += 1;
        continue;
      }
      episodesWithCares += 1;

      const seenCareIds = new Set();
      for (const care of cares) {
        const careId = Number(care.careId);
        if (!Number.isFinite(careId) || careId <= 0) continue;
        const fallbackName = cleanText(care.care && care.care.name);
        let entry = stats.get(careId);
        if (!entry) {
          entry = createEntry(careId, fallbackName, false);
          stats.set(careId, entry);
        } else if (!entry.name && fallbackName) {
          entry.name = fallbackName;
        }
        const groups = Array.isArray(care.assignedCareActivityGroup)
          ? care.assignedCareActivityGroup.filter(g => g && !g.deleted).length
          : 0;
        entry.scheduledGroups += groups;

        if (!seenCareIds.has(careId)) {
          seenCareIds.add(careId);
          entry.totalEpisodes += 1;
          if (isActive) entry.activeEpisodes += 1;
          else entry.dischargedEpisodes += 1;
        }

        if (careId === 999) {
          totalOtherAssignments += 1;
          const label = sanitizeOtherText(care.otherText) || '(sin texto en otherText)';
          const key = fold(label);
          const prev = otherCounts.get(key) || { label, total: 0, active: 0, discharged: 0 };
          prev.total += 1;
          if (isActive) prev.active += 1;
          else prev.discharged += 1;
          otherCounts.set(key, prev);
        }
      }
    }

    const totalAnalyzed = activeAnalyzed + dischargedAnalyzed;
    const exactDuplicateIds = new Set();
    for (const ids of byFoldedName.values()) {
      if (ids.length > 1) ids.forEach(id => exactDuplicateIds.add(id));
    }
    const nearDuplicateMap = new Map();
    for (const [label, ids] of NEAR_DUPLICATE_GROUPS) {
      ids.forEach(id => nearDuplicateMap.set(id, label));
    }

    const ranking = [...stats.values()].sort((a, b) =>
      (b.totalEpisodes - a.totalEpisodes) ||
      (b.scheduledGroups - a.scheduledGroups) ||
      a.name.localeCompare(b.name, 'es-CL', { sensitivity: 'base' })
    );

    const usedCount = ranking.filter(item => item.totalEpisodes > 0).length;
    const unusedCount = ranking.length - usedCount;
    const otherList = [...otherCounts.values()].sort((a, b) =>
      (b.total - a.total) || a.label.localeCompare(b.label, 'es-CL', { sensitivity: 'base' })
    );

    return {
      ranking,
      byFoldedName,
      exactDuplicateIds,
      nearDuplicateMap,
      otherList,
      summary: {
        generatedAt: meta.generatedAt || '',
        periodLabel: meta.periodLabel || '',
        dischargedSource: meta.dischargedSource || '',
        activeAvailable: Number(meta.activeAvailable) || activeAnalyzed,
        activeAnalyzed,
        dischargedAvailable: Number(meta.dischargedAvailable) || dischargedAnalyzed,
        dischargedAnalyzed,
        totalAnalyzed,
        episodesWithCares,
        episodesWithoutCares,
        readErrors: Number(meta.readErrors) || 0,
        catalogCount: stats.size,
        usedCount,
        unusedCount,
        totalOtherAssignments,
      },
    };
  };

  const buildSheets = aggregated => {
    const { ranking, byFoldedName, exactDuplicateIds, nearDuplicateMap, otherList, summary } = aggregated;
    const byId = new Map(ranking.map(item => [item.careId, item]));

    const rankingRows = [
      [
        'Posición', 'ID (careId)', 'Nombre del cuidado', 'Total episodios', '% Total',
        'Actuales', '% Actuales', 'Egresados', '% Egresados', 'Bloques programados',
        'Duplicado en catálogo',
      ],
      ...ranking.map((item, index) => {
        const dupNote = exactDuplicateIds.has(item.careId)
          ? 'Duplicado exacto'
          : (nearDuplicateMap.get(item.careId) ? `Similar: ${nearDuplicateMap.get(item.careId)}` : '');
        return [
          index + 1,
          item.careId,
          item.name,
          item.totalEpisodes,
          pct(item.totalEpisodes, summary.totalAnalyzed),
          item.activeEpisodes,
          pct(item.activeEpisodes, summary.activeAnalyzed),
          item.dischargedEpisodes,
          pct(item.dischargedEpisodes, summary.dischargedAnalyzed),
          item.scheduledGroups,
          dupNote,
        ];
      }),
    ];

    const duplicateRows = [[
      'Grupo de duplicados', 'Tipo', 'ID (careId)', 'Nombre exacto',
      'Total episodios', 'Actuales', 'Egresados', 'Bloques programados',
    ]];
    for (const [foldedKey, ids] of byFoldedName.entries()) {
      if (ids.length < 2) continue;
      ids.slice().sort((a, b) => a - b).forEach(id => {
        const item = byId.get(id);
        if (!item) return;
        duplicateRows.push([
          foldedKey, 'Duplicado exacto', item.careId, item.name,
          item.totalEpisodes, item.activeEpisodes, item.dischargedEpisodes, item.scheduledGroups,
        ]);
      });
    }
    for (const [label, ids] of NEAR_DUPLICATE_GROUPS) {
      ids.forEach(id => {
        const item = byId.get(id);
        if (!item) return;
        duplicateRows.push([
          label, 'Equivalente / similar', item.careId, item.name,
          item.totalEpisodes, item.activeEpisodes, item.dischargedEpisodes, item.scheduledGroups,
        ]);
      });
    }

    const otherRows = [
      ['Texto personalizado (otherText, 0-PHI)', 'Veces usado', 'Actuales', 'Egresados'],
      ...(otherList.length
        ? otherList.map(item => [item.label, item.total, item.active, item.discharged])
        : [['Sin registros de «Otro» (careId 999) en los episodios analizados', 0, 0, 0]]),
    ];

    const summaryRows = [
      ['Métrica', 'Valor'],
      ['Fecha y hora de análisis (Rapa Nui)', summary.generatedAt],
      ['Privacidad', '0-PHI: solo conteos agregados por careId, sin pacientes ni episodios'],
      ...(summary.periodLabel ? [['Período de egresados', summary.periodLabel]] : []),
      ...(summary.dischargedSource ? [['Fuente de egresados históricos', summary.dischargedSource]] : []),
      ['Hospitalizados actuales disponibles', summary.activeAvailable],
      ['Hospitalizados actuales analizados', summary.activeAnalyzed],
      ['Egresados históricos disponibles en Eloísa', summary.dischargedAvailable],
      ['Egresados históricos analizados', summary.dischargedAnalyzed],
      ['Total episodios analizados', summary.totalAnalyzed],
      ['Episodios con al menos 1 cuidado asignado', summary.episodesWithCares],
      ['Episodios sin cuidados asignados', summary.episodesWithoutCares],
      ['Episodios con error de lectura (omitidos)', summary.readErrors],
      ['Total cuidados en catálogo', summary.catalogCount],
      ['Cuidados usados al menos 1 vez', summary.usedCount],
      ['Cuidados con 0 usos', summary.unusedCount],
      ['Total usos de «Otro» (careId 999)', summary.totalOtherAssignments],
    ];

    return [
      {
        name: 'Ranking cuidados',
        rows: rankingRows,
        cols: [10, 13, 52, 16, 10, 11, 12, 12, 12, 20, 30],
        autofilter: true,
      },
      {
        name: 'Duplicados catálogo',
        rows: duplicateRows,
        cols: [34, 22, 13, 46, 16, 11, 12, 20],
        autofilter: true,
      },
      {
        name: 'Usos de Otro (999)',
        rows: otherRows,
        cols: [56, 14, 12, 12],
        autofilter: true,
      },
      {
        name: 'Resumen',
        rows: summaryRows,
        cols: [44, 62],
        autofilter: false,
      },
    ];
  };

  const create = deps => {
    const {
      resolveSession,
      readJson,
      buildWorkbook,
      mapWithConcurrency,
      readDischargeReport,
      resolveGestionCamasSession,
      fetchWithTimeout,
      markGestionCamasSessionVerified,
      egresoLookup,
      now = () => new Date(),
    } = deps || {};
    if (typeof resolveSession !== 'function' || typeof readJson !== 'function' ||
        typeof buildWorkbook !== 'function' || typeof mapWithConcurrency !== 'function') {
      throw new Error('Faltan dependencias para la estadística de cuidados.');
    }

    const filterQuery = (info, filterType) => ({
      facilityId: String(info.facId),
      healthCarePractitionerId: String(info.practitionerId),
      healthCarePractitionerRoleId: String(info.practitionerRoleId),
      encounterEventTypeId: '1',
      healthCarePractitionerTid: '0',
      filterType: String(filterType),
    });

    const safeReadArray = async options => {
      try {
        const result = await readJson(options);
        return Array.isArray(result && result.data) ? result.data : [];
      } catch {
        return [];
      }
    };

    const normalizeDischargeTarget = rawRun => {
      if (egresoLookup && typeof egresoLookup.normalizeTargets === 'function') {
        return egresoLookup.normalizeTargets([rawRun])[0] || null;
      }
      const run = String(rawRun || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      return run ? { run } : null;
    };

    const identifierTypesFor = target => (
      egresoLookup && typeof egresoLookup.identifierTypesForTarget === 'function'
        ? egresoLookup.identifierTypesForTarget(target)
        : [2, 4]
    );

    const encounterIdFromRow = row => (
      egresoLookup && typeof egresoLookup.encounterIdOf === 'function'
        ? egresoLookup.encounterIdOf(row, '')
        : cleanText(row && (row.id ?? row.encounterId))
    );

    const fetchHistoricalFromGestionCamas = async ({ periodWindow, maxDischarged, activeIds }) => {
      if (!periodWindow || periodWindow.key === '0d') {
        return { encounters: [], sourceNote: 'Solo hospitalizados actuales (sin egresados históricos).' };
      }
      if (typeof readDischargeReport !== 'function' ||
          typeof resolveGestionCamasSession !== 'function' ||
          typeof fetchWithTimeout !== 'function') {
        return { encounters: [], sourceNote: 'Solo Ficha Médico (sin integración de Gestión de Camas).' };
      }

      let report;
      try {
        report = await readDischargeReport({
          dateStart: periodWindow.dateStart,
          dateEnd: periodWindow.dateEnd,
        });
      } catch {
        report = { error: 'No se pudo consultar el reporte de altas administrativas.' };
      }
      if (!report || report.error) {
        const reason = cleanText(report && report.error) || 'sin sesión activa';
        return {
          encounters: [],
          sourceNote: `Gestión de Camas no conectada (${reason}). Abre Gestión de Camas para sumar egresados.`,
        };
      }
      const rows = Array.isArray(report.rows) ? report.rows : [];
      if (!rows.length) {
        return {
          encounters: [],
          sourceNote: 'Gestión de Camas: 0 altas administrativas en el período.',
        };
      }

      // Deduplicate patient RUNs in RAM; discard all identifiers before returning.
      const byRun = new Map();
      for (const row of rows) {
        if (!row || !row.run) continue;
        const normalized = normalizeDischargeTarget(row.run);
        if (!normalized || !normalized.run) continue;
        const day = isoDayFromValue(row.fechaEgreso);
        let entry = byRun.get(normalized.run);
        if (!entry) {
          if (byRun.size >= maxDischarged) continue;
          entry = { ...normalized, expectedDays: new Set() };
          byRun.set(normalized.run, entry);
        }
        if (day) entry.expectedDays.add(day);
      }

      let gcSession;
      try {
        gcSession = await resolveGestionCamasSession();
      } catch {
        gcSession = null;
      }
      const record = gcSession && gcSession.record;
      if (!record || !record.apiBase || !record.facId || !record.token) {
        return {
          encounters: [],
          sourceNote: 'Gestión de Camas sin sesión activa para resolver episodios históricos.',
        };
      }

      const minDay = shiftIsoDay(periodWindow.dateStart, -1);
      const maxDay = shiftIsoDay(periodWindow.lastDay, 1);
      const resolved = new Map();
      let verifiedAny = false;
      let sessionStopped = false;
      let unresolved = 0;

      await mapWithConcurrency([...byRun.values()], CONCURRENCY, async target => {
        if (sessionStopped) return;
        const idTypes = identifierTypesFor(target);
        let matched = false;
        for (const idType of idTypes) {
          if (sessionStopped) break;
          const url =
            `${record.apiBase}/facility/${encodeURIComponent(record.facId)}/encounter` +
            `?facId=0&prefferedIdentifierCode=${encodeURIComponent(target.run)}` +
            `&prefferedPeridentId=${idType}`;
          try {
            const response = await fetchWithTimeout(
              url,
              { headers: { Authorization: record.token }, credentials: 'omit', cache: 'no-store' },
              EPISODE_TIMEOUT_MS
            );
            if (!response || !response.ok) {
              if (response && (response.status === 401 || response.status === 403)) {
                sessionStopped = true;
              }
              continue;
            }
            verifiedAny = true;
            const payload = typeof root.HhrExtensionRuntime?.readBodyTimed === 'function'
              ? await root.HhrExtensionRuntime.readBodyTimed(response, 'json', EPISODE_TIMEOUT_MS)
              : await response.json();
            const list = Array.isArray(payload) ? payload : payload ? [payload] : [];
            for (const item of list) {
              const id = encounterIdFromRow(item);
              if (!/^\d+$/.test(id) || activeIds.has(id)) continue;
              const endDay = isoDayFromValue(item && (item.dateDischarge ?? item.endPeriod));
              if (!endDay) continue;
              const inWindow = (endDay >= minDay && endDay <= maxDay) || target.expectedDays.has(endDay);
              if (!inWindow) continue;
              if (!resolved.has(id)) resolved.set(id, { id, sort: stampSortValue(item) });
              matched = true;
            }
            if (matched) break;
          } catch {
            // Tolerate individual lookup timeout/error and continue with next target.
          }
        }
        if (!matched) unresolved += 1;
      });

      if (verifiedAny && typeof markGestionCamasSessionVerified === 'function') {
        try { await markGestionCamasSessionVerified(record); } catch { /* ignore */ }
      }

      const suffix = unresolved ? `, ${unresolved} sin coincidencia` : '';
      return {
        encounters: [...resolved.values()],
        sourceNote:
          `Gestión de Camas (${rows.length} altas en período · ${resolved.size} episodios resueltos${suffix})`,
      };
    };

    const handleRequest = async (message, sender) => {
      if (!isTrustedFichaSender(sender)) {
        return { error: 'La estadística de cuidados solo puede ejecutarse desde Ficha Médico.' };
      }
      const session = await resolveSession({
        sender,
        required: ['facId', 'practitionerId', 'practitionerRoleId'],
        invalidMessage: 'Abre Ficha Médico con sesión activa para generar la estadística de cuidados.',
      });
      if (session.error) return { error: session.error };
      const info = session.info;

      const requestedMax = Number(message && message.maxDischarged);
      const maxDischarged = Number.isFinite(requestedMax) && requestedMax > 0
        ? Math.min(Math.floor(requestedMax), MAX_DISCHARGED_CAP)
        : DEFAULT_MAX_DISCHARGED;
      const currentDate = now();
      const periodWindow = resolvePeriodWindow(message && message.period, currentDate);
      const includeDischarged = periodWindow.key !== '0d';

      const [catalog, activeFilterRows, dischargedFilterRows, ...nursingLists] = await Promise.all([
        safeReadArray({
          info,
          path: '/api/carePlan/careOfHealthcarePractitioner/getAll',
          cache: 'no-store',
          timeoutMs: EPISODE_TIMEOUT_MS,
        }),
        safeReadArray({
          info,
          path: '/api/encounter/list/filter',
          query: filterQuery(info, 3),
          cache: 'no-store',
          timeoutMs: EPISODE_TIMEOUT_MS,
        }),
        includeDischarged
          ? safeReadArray({
            info,
            path: '/api/encounter/list/filter',
            query: filterQuery(info, 2),
            cache: 'no-store',
            timeoutMs: EPISODE_TIMEOUT_MS,
          })
          : Promise.resolve([]),
        ...NURSING_LISTS.map(list => safeReadArray({
          info,
          path: `/api/encounter/${list}/${encodeURIComponent(info.facId)}`,
          cache: 'no-store',
          timeoutMs: EPISODE_TIMEOUT_MS,
        })),
      ]);

      const activeMap = new Map();
      for (const item of [
        ...extractEncounterIds(activeFilterRows),
        ...nursingLists.flatMap(extractEncounterIds),
      ]) {
        if (!activeMap.has(item.id)) activeMap.set(item.id, item);
      }

      const gcHistory = await fetchHistoricalFromGestionCamas({
        periodWindow,
        maxDischarged,
        activeIds: activeMap,
      });

      const dischargedMap = new Map();
      for (const item of [...extractEncounterIds(dischargedFilterRows), ...gcHistory.encounters]) {
        if (!activeMap.has(item.id) && !dischargedMap.has(item.id)) {
          dischargedMap.set(item.id, item);
        }
      }
      const dischargedOrdered = [...dischargedMap.values()].sort((a, b) => b.sort - a.sort);
      const dischargedSample = dischargedOrdered.slice(0, maxDischarged);

      const targets = [
        ...[...activeMap.values()].map(item => ({ id: item.id, cohort: 'active' })),
        ...dischargedSample.map(item => ({ id: item.id, cohort: 'discharged' })),
      ];

      if (!targets.length) {
        return {
          error: 'No se encontraron episodios hospitalizados ni egresados disponibles para tu sesión.',
        };
      }

      let readErrors = 0;
      const episodeRecords = [];
      await mapWithConcurrency(targets, CONCURRENCY, async target => {
        try {
          const response = await readJson({
            info,
            path: `/api/carePlanAssignedCare/${encodeURIComponent(target.id)}`,
            query: { page: '0', limit: '1', showAll: 'true' },
            cache: 'no-store',
            timeoutMs: EPISODE_TIMEOUT_MS,
          });
          const data = response && response.data;
          const assignedCares = Array.isArray(data && data.AssignedCare) ? data.AssignedCare : [];
          episodeRecords.push({ cohort: target.cohort, assignedCares });
        } catch {
          readErrors += 1;
        }
      });

      const aggregated = aggregate({
        catalog,
        episodeRecords,
        meta: {
          generatedAt: hospitalDateTimeLabel(currentDate),
          periodLabel: periodWindow.label,
          dischargedSource: gcHistory.sourceNote,
          activeAvailable: activeMap.size,
          dischargedAvailable: dischargedMap.size,
          readErrors,
        },
      });

      const sheets = buildSheets(aggregated);
      const base64 = await buildWorkbook(sheets);
      if (!base64) return { error: 'No se pudo generar el archivo Excel de estadística de cuidados.' };

      return {
        ok: true,
        filename: `estadistica-cuidados-hhr-${hospitalDateStamp(currentDate)}.xlsx`,
        base64,
        summary: aggregated.summary,
      };
    };

    return Object.freeze({ handleRequest });
  };

  const api = Object.freeze({ create, aggregate, buildSheets, sanitizeOtherText, resolvePeriodWindow });
  root.HhrCareUsageAuditRuntime = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
