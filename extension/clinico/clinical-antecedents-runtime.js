/** Clinical antecedents worker runtime: window, transport, sources, and route orchestration. */

/** Bounded HCC date windows. The service rejects requests spanning three full years. */
(function (root) {
  'use strict';
  const EARLIEST_DAY = '19000101';
  const localDayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const localDay = instant => localDayFmt.format(instant).replace(/-/g, '');
  const utcDay = instant => instant.toISOString().slice(0, 10).replace(/-/g, '');
  const parsedDay = value => {
    if (!/^\d{8}$/.test(value || '')) return null;
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(4, 6));
    const day = Number(value.slice(6, 8));
    const instant = new Date(Date.UTC(year, month - 1, day, 12));
    return utcDay(instant) === value ? instant : null;
  };
  const create = (instant, beforeDate) => {
    const today = localDay(instant);
    if (beforeDate && (!parsedDay(beforeDate) || beforeDate > today || beforeDate < EARLIEST_DAY))
      throw new Error('El período de antecedentes solicitado no es válido.');
    const endDate = beforeDate || today;
    const year = Number(endDate.slice(0, 4));
    const month = Number(endDate.slice(4, 6));
    const day = Number(endDate.slice(6, 8));
    const start = new Date(Date.UTC(year, month - 1 - 35, 1, 12));
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0))
      .getUTCDate();
    start.setUTCDate(Math.min(day, lastDay));
    const startDate = utcDay(start) < EARLIEST_DAY ? EARLIEST_DAY : utcDay(start);
    const priorDay = parsedDay(startDate);
    priorDay.setUTCDate(priorDay.getUTCDate() - 1);
    return {
      startDate,
      endDate,
      nextBeforeDate: startDate === EARLIEST_DAY ? null : utcDay(priorDay),
    };
  };
  root.HhrClinicalAntecedentsWindow = { create, localDay };
})(typeof self !== 'undefined' ? self : globalThis);

/** Each authenticated HCC reader closes over its own ephemeral viewer token. */
(function (root) {
  'use strict';
  const API = 'https://saludteintegrachileapi.rayensalud.cl';
  const TRANSIENT_STATUS = new Set([429, 502, 503, 504]);
  const TRANSIENT_NET_RE = /failed to fetch|networkerror|load failed/i;
  const create = ({ fetchImpl, retryDelayMs = 300 }) => {
    const externalJsonOnce = async (path, parameter, value, timeoutMs = 15000, sessionToken) => {
      const url = new URL(path, API);
      url.searchParams.set(parameter, JSON.stringify(value));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(url.href, {
          headers: {
            Accept: 'application/json, text/plain, */*',
            ...(sessionToken ? { Authorization: `VHCC-TICKET ${sessionToken}` } : {}),
          },
          credentials: 'omit',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw Object.assign(new Error(`Visor de antecedentes: HTTP ${response.status}`), {
            status: response.status,
          });
        }
        try { return await response.json(); }
        catch { throw new Error('El visor devolvió una respuesta no JSON.'); }
      } finally {
        clearTimeout(timer);
      }
    };
    const externalJson = async (path, parameter, value, timeoutMs = 15000, sessionToken) => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          return await externalJsonOnce(path, parameter, value, timeoutMs, sessionToken);
        } catch (error) {
          const transient = TRANSIENT_STATUS.has(Number(error && error.status)) ||
            (error?.name !== 'AbortError' && TRANSIENT_NET_RE.test(String(error?.message || error || '')));
          if (attempt > 0 || !transient) throw error;
          if (retryDelayMs > 0) await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
      }
    };
    return async accessToken => {
      const token = await externalJson('/api/ObtenerToken', 'Parametro', { TokenAcceso: accessToken });
      const sessionToken = token?.ObtenerTokenSesionResult?.TokenSesion;
      if (typeof sessionToken !== 'string' || !sessionToken.trim())
        throw new Error('La sesión del visor de antecedentes venció.');
      return (path, parameter, value, timeoutMs) =>
        externalJson(path, parameter, value, timeoutMs, sessionToken);
    };
  };
  root.HhrClinicalAntecedentsTransport = { create };
})(typeof self !== 'undefined' ? self : globalThis);

/** HCC source contracts. Secondary identifiers are opaque, never navigation URLs. */
(function (root) {
  'use strict';
  const create = ({ run, list, text }) => {
    const scalar = value => value == null ? '' : String(value);
    const facility = value => /^[A-Za-z0-9-]{1,32}$/.test(value || '');
    const entry = (row, item, source, windowEnd) => {
      const id = scalar(item.IdAtencion ?? row.IdentificadorAtencion);
      const facilityCode = scalar(row.CodEstablecimientoAtencion);
      const secondary = source === 'Secundaria';
      return {
        id: secondary ? `${facilityCode}~${id}` : id, source,
        date: text(item.FechaHoraInicio || row.FechaHoraAtencion), windowEnd,
        diagnosis: text(row.DiagnosticoPrincipal), facility: text(row.EstablecimientoAtencion),
        type: text(row.TipoAtencion),
        ...(secondary ? { facilityCode, attentionId: id } : {}),
      };
    };
    const summaryRows = (result, source, windowEnd) => {
      const history = result.ResumenHistorial;
      const secondary = source === 'Secundaria';
      return list(secondary ? history?.ResumenHistorial ?? history?.TypeResumenHistorial
        : history?.TypeResumenHistorial).flatMap(row => {
        if (secondary && !facility(scalar(row.CodEstablecimientoAtencion)))
          throw new Error('El visor no pudo consultar esta fuente.');
        const details = secondary ? [] : list(row.HistorialResumido?.ResumenHistorialAtenciones);
        return (details.length ? details : [row]).map(item => entry(row, item, source, windowEnd))
          .filter(value => (secondary ? /^[A-Za-z0-9-]{1,128}$/ : /^\d+$/)
            .test(secondary ? value.attentionId : value.id));
      });
    };
    const status = result => Number(result?.RespuestaBase?.Estatus ?? result?.RespuestaBase?.Status);
    const verifiedPrimary = (result, history, selected) => {
      const detail = result?.DetalleHistorial;
      if (status(result) !== 0 || scalar(detail?.IdAtencion) !== selected.id)
        throw new Error('El visor no pudo verificar el detalle de la atención.');
      if (!detail.Paciente?.Rut || run(detail.Paciente.Rut) !== run(history.patientRun))
        throw new Error('El detalle no permite verificar al paciente.');
      return detail;
    };
    const verifiedSecondary = (result, history, selected) => {
      if (!result) throw new Error('La fuente secundaria no entregó detalle para esta atención.');
      const xml = result?.XMLDetalleHistoria;
      const detail = xml?.DetalleEpisodio || xml?.DetalleEpisodioCC;
      const episode = detail?.Episodio;
      const patient = detail?.Paciente;
      if (status(result) !== 0 || !episode || scalar(episode.IdEpisodio) !== selected.attentionId)
        throw new Error('El visor no pudo verificar el detalle de la atención.');
      if (!patient?.RUT || run(patient.RUT) !== run(history.patientRun))
        throw new Error('El detalle no permite verificar al paciente.');
      return { episode, patient };
    };
    const secondaryDetail = (result, history, selected) => {
      const { episode, patient } = verifiedSecondary(result, history, selected);
      const type = text(episode.TipoEpisodio || selected.type).normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const anamnesis = list(episode.Anamnesis);
      const join = key => anamnesis.map(value => text(value[key])).filter(Boolean).join('\n\n');
      return { secondaryDetail: {
        careType: /^urgencia/.test(type) ? 'emergency' : /^hospital/.test(type) ? 'hospitalization' : 'outpatient',
        patientName: text(patient.NombreCompleto), reason: join('MotivoConsultaAnamnesis'),
        history: join('EnfermedadActual'), summary: text(episode.Resumen),
        professional: list(episode.ProfesionalPrestador).map(p => text(p.NombreCompleto))
          .filter(Boolean).join(' · '),
        diagnoses: list(episode.Diagnosticos).map(d => text(d.DescripcionDiagnostico)).filter(Boolean),
        indications: anamnesis.map(value => text(value.Indicacion)).filter(Boolean),
        attachments: [], physicalExams: [], prescriptions: [],
      } };
    };
    const detailFor = async (history, selected) => {
      const secondary = selected.source === 'Secundaria';
      if (secondary && !facility(selected.facilityCode))
        throw new Error('El visor no pudo verificar el establecimiento de la atención.');
      const params = secondary ? { IdAtencion: selected.attentionId,
        ParametroBase: { ...history.base, CodigoEstablecimientoConsulta: selected.facilityCode, Key: '1' },
      } : { IdentificacionAtencion: selected.id, ParametroBase: history.base };
      const data = await history.readHistoryJson(
        `/api/ObtenerDetalleHistorialClinico${secondary ? 'Secundaria' : 'Primaria'}`,
        'ParametroFUC', params, secondary ? 45000 : 15000
      );
      const result = data?.ObtenerDetalleHistorialClinicoResult;
      if (secondary) return secondaryDetail(result, history, selected);
      return verifiedPrimary(result, history, selected);
    };
    return { summaryRows, detailFor };
  };
  root.HhrClinicalAntecedentsSources = { create };
})(typeof self !== 'undefined' ? self : globalThis);

/** Read-only HCC history. Patient identity and access URLs never come from the HHR DOM. */
(function (root) {
  'use strict';
  const hospitalTimeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Pacific/Easter', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const list = value => Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];
  const text = value => (typeof value === 'string' ? value : '');
  const run = value => String(value || '').replace(/[^0-9k]/gi, '').toUpperCase();
  const create = ({ getContext, readJson, fetchImpl, openTab, getAuthorizationKey, downloadDau, prepareDauLogin, now = () => new Date() }) => {
    const authorize = root.HhrClinicalAntecedentsTransport.create({ fetchImpl });
    const sourceSupport = root.HhrClinicalAntecedentsSources.create({ run, list, text });
    const detailSupport = root.HhrClinicalAntecedentsDetail.create({
      openTab,
      getAuthorizationKey,
      sources: sourceSupport,
      list,
      text,
    });
    const contextFor = async (encId, sender) => {
      const context = await getContext(encId, null, null, sender);
      if (context.error) throw new Error(context.error);
      const { data: patient } = await readJson({
        info: context.info,
        path: `/api/visorHCC/getPatientUniversalIdentifier/${encodeURIComponent(context.patientId)}`,
        cache: 'no-store',
      });
      if (String(patient?.id) !== String(context.patientId))
        throw new Error('No se pudo verificar la identidad del paciente en Antecedentes.');
      return { context, patient };
    };
    const sessionFor = async (encId, sender) => {
      const { context, patient } = await contextFor(encId, sender);
      const universal = list(patient.patientIdentifier).find(
        row => Number(row.peridentId) === 7 && !row.deleted
      )?.identifierCode;
      if (!universal)
        throw new Error('Eloísa no informó el identificador del paciente para Antecedentes.');
      const { data } = await readJson({
        info: context.info,
        path: '/api/visorHCC',
        query: {
          identifier: patient.preferredIdentifierCode,
          identifierType: patient.prefferedPeridentId,
          universalIdentifier: universal,
        },
        cache: 'no-store',
      });
      const url = new URL(data?.respuestaObtenerURLVisorHCC?.url);
      if (url.origin !== 'https://visor.saludenred.cl')
        throw new Error('Eloísa entregó un visor de antecedentes desconocido.');
      const parts = url.hash.split('/');
      const patientRun = atob(parts[1] || '');
      const id = atob(parts[3] || '');
      if (
        run(patientRun) !== run(patient.preferredIdentifierCode) ||
        !/^\d+$/.test(id) ||
        String(id) !== String(universal) ||
        !parts[4]
      )
        throw new Error('El visor de antecedentes no corresponde al paciente seleccionado.');
      const readHistoryJson = await authorize(parts[4]);
      return { patientRun, universalId: id, readHistoryJson };
    };
    const VALID_SOURCES = new Set(['Primaria', 'Secundaria']);
    const stripInternalEntry = ({ facilityCode: _f, attentionId: _a, ...entry }) => entry;
    const readSourceSummary = async (session, source, params, windowEnd) => {
      const data = await session.readHistoryJson(
        `/api/ObtenerResumenHistorialClinico${source}`,
        'ParametroFUC',
        params,
        source === 'Secundaria' ? 45000 : 15000
      );
      const result = data?.ObtenerResumenHistorialClinicoResult;
      if (!result || Number(result.RespuestaBase?.Estatus ?? result.RespuestaBase?.Status) !== 0)
        throw new Error('El visor no pudo consultar esta fuente.');
      if (
        !result.Paciente?.IdentificacionPaciente?.Run ||
        run(result.Paciente.IdentificacionPaciente.Run) !== run(session.patientRun)
      )
        throw new Error('La respuesta corresponde a otro paciente.');
      return sourceSupport.summaryRows(result, source, windowEnd);
    };
    const sourceHistoryFor = async (encId, sender, beforeDate, source) => {
      const end = now();
      const window = root.HhrClinicalAntecedentsWindow.create(end, beforeDate);
      let { session, fromCache, invalidate } = await detailSupport.cachedSessionFor(
        sessionFor,
        encId,
        sender
      );
      // The viewer accepts bounded windows, including older ones requested on demand.
      const time = hospitalTimeFmt.format(end);
      const base = {
        CodigoEstablecimientoConsulta: '99-991',
        FechaHoraMensaje: `${root.HhrClinicalAntecedentsWindow.localDay(end)} ${time}`,
        IdSitioSoftware: '1',
        IdSoftwareInforma: '1',
        TipoMensaje: '1',
        VersionSoftwareInforma: '1',
      };
      const paramsFor = activeSession => ({
        FechaInicio: window.startDate,
        FechaTermino: window.endDate,
        IdRyF: activeSession.universalId,
        IdentificacionPaciente: {
          OtraIdentificacion: '1',
          Run: activeSession.patientRun,
          TipoIdentificacion: '1',
        },
        ParametroBase: base,
      });
      const sourceIndex = source === 'Secundaria' ? 1 : 0;
      try {
        const rows = await readSourceSummary(session, source, paramsFor(session), window.endDate);
        return {
          base,
          patientRun: session.patientRun,
          readHistoryJson: session.readHistoryJson,
          ...window,
          rows,
          warnings: [],
          unavailableSources: [],
        };
      } catch (error) {
        const code = Number(error && error.status);
        if ((code === 401 || code === 403) && fromCache) {
          invalidate();
          const refreshed = await detailSupport.cachedSessionFor(sessionFor, encId, sender, true);
          session = refreshed.session;
          try {
            const rows = await readSourceSummary(
              session,
              source,
              paramsFor(session),
              window.endDate
            );
            return {
              base,
              patientRun: session.patientRun,
              readHistoryJson: session.readHistoryJson,
              ...window,
              rows,
              warnings: [],
              unavailableSources: [],
            };
          } catch (retryError) {
            error = retryError;
          }
        }
        return {
          base,
          patientRun: session.patientRun,
          readHistoryJson: session.readHistoryJson,
          ...window,
          rows: [],
          warnings: [detailSupport.sourceWarning({ reason: error }, sourceIndex)],
          unavailableSources: [source],
        };
      }
    };
    const officialDauFor = async (history, selected, detail, sender) => {
      if (selected.source !== 'Primaria' || detailSupport.slim(detail).careType !== 'emergency' || !downloadDau)
        throw new Error('El DAU oficial no está disponible para esta atención.');
      return await downloadDau({ patientRun: run(history.patientRun), attentionId: selected.id, sender,
        assertAuthorization: async () => {
          if (await getAuthorizationKey(sender) !== history.authorizationKey)
            throw new Error('La sesión clínica cambió durante la descarga del DAU.');
        },
      });
    };
    const prepareDauAccess = async ({ operation, entryId, sender }) => {
      if (operation !== 'dau') return null;
      if (!/^Primaria:\d+$/.test(String(entryId)))
        throw new Error('El DAU oficial no está disponible para esta atención.');
      // Credentials UI contains no clinical data; selection is still verified before download.
      return await prepareDauLogin?.(sender);
    };
    const handleRequest = async ({ encId, operation, entryId, beforeDate, source, sender }) => {
      try {
        if (operation === 'urgency') {
          const { context, patient } = await contextFor(encId, sender);
          const { data } = await readJson({
            info: context.info,
            path: '/api/viau',
            query: { identifier: patient.preferredIdentifierCode },
            cache: 'no-store',
          });
          const url = new URL(data?.url);
          if (url.origin !== 'https://viau.ssmso.cl' || !url.pathname.startsWith('/visor/'))
            throw new Error('No se recibió un visor de urgencias válido.');
          await openTab({ url: url.href });
          return { ok: true, opened: true };
        }
        if (!['list', 'detail', 'attachment', 'dau'].includes(operation))
          throw new Error('La consulta de antecedentes no es válida.');
        if (source !== undefined && !VALID_SOURCES.has(source))
          throw new Error('La fuente de antecedentes solicitada no es válida.');
        const access = await prepareDauAccess({ operation, entryId, sender });
        if (access) return access;
        // Validate cursor before accessing Ficha Médico or HCC.
        root.HhrClinicalAntecedentsWindow.create(now(), beforeDate);
        if (operation === 'list') {
          if (source) {
            const part = await detailSupport.cachedHistoryFor(
              sourceHistoryFor,
              encId,
              sender,
              beforeDate,
              true,
              source
            );
            return {
              ok: true,
              source,
              entries: part.rows.map(stripInternalEntry),
              warnings: part.warnings,
              unavailableSources: part.unavailableSources,
              windowStart: part.startDate,
              windowEnd: part.endDate,
              nextBeforeDate: part.nextBeforeDate,
            };
          }
          const [primary, secondary] = await Promise.all([
            detailSupport.cachedHistoryFor(sourceHistoryFor, encId, sender, beforeDate, true, 'Primaria'),
            detailSupport.cachedHistoryFor(sourceHistoryFor, encId, sender, beforeDate, true, 'Secundaria'),
          ]);
          return {
            ok: true,
            entries: [...primary.rows, ...secondary.rows].map(stripInternalEntry),
            warnings: [...primary.warnings, ...secondary.warnings],
            unavailableSources: [...primary.unavailableSources, ...secondary.unavailableSources],
            windowStart: primary.startDate,
            windowEnd: primary.endDate,
            nextBeforeDate: primary.nextBeforeDate,
          };
        }
        const [entrySource, id, attachmentId] = String(entryId || '').split(':');
        if (!VALID_SOURCES.has(entrySource))
          throw new Error('La atención ya no está disponible para este paciente.');
        const history = await detailSupport.cachedHistoryFor(
          sourceHistoryFor,
          encId,
          sender,
          beforeDate,
          false,
          entrySource
        );
        const selected = history.rows.find(row => row.source === entrySource && row.id === id);
        if (!selected) throw new Error('La atención ya no está disponible para este paciente.');
        const refreshReader = async () => {
          const refreshed = await detailSupport.cachedSessionFor(sessionFor, encId, sender, true);
          return refreshed.session.readHistoryJson;
        };
        const detail = await detailSupport.detailFor(history, selected, sender, refreshReader);
        if (operation === 'dau') return await officialDauFor(history, selected, detail, sender);
        if (operation === 'attachment') {
          if (await getAuthorizationKey(sender) !== history.authorizationKey)
            throw new Error('La sesión clínica cambió durante la consulta de antecedentes.');
          await detailSupport.openAttachment(detail, attachmentId);
          return { ok: true, opened: true };
        }
        return {
          ok: true,
          detail: detailSupport.slim(detail),
        };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error ? error.message : 'No se pudieron consultar los antecedentes.',
        };
      }
    };
    return { handleRequest };
  };
  root.HhrClinicalAntecedents = { create };
})(typeof self !== 'undefined' ? self : globalThis);
