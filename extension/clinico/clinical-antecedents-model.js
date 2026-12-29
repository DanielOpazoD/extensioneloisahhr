/** Clinical antecedents pure model: attachment tokens, fields, session cache, and detail formatting. */

/** Builds HCC attachment URLs without exposing their temporary SAS tokens to HHR. */
(function (root) {
  'use strict';
  const create = ({ list, text, openTab }) => {
    const idFor = record =>
      btoa(encodeURIComponent(`${record.file.Cgd_Id || ''}\0${record.file.PathAzure}`))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const records = detail =>
      list(detail.Documentos).flatMap(container =>
        list(container?.Documento)
          .filter(file => text(container?.Uri) && text(container?.Sas) && text(file?.PathAzure))
          .map(file => ({ container, file }))
      );
    const summaries = detail =>
      records(detail).map((record, index) => ({
        id: idFor(record),
        label: text(record.file.NombreArchivo) || `Adjunto ${index + 1}`,
      }));
    const open = async (detail, attachmentId) => {
      if (!/^[A-Za-z0-9_-]+$/.test(attachmentId || ''))
        throw new Error('El adjunto ya no está disponible.');
      const record = records(detail).find(candidate => idFor(candidate) === attachmentId);
      if (!record) throw new Error('El adjunto ya no está disponible.');
      const url = new URL(text(record.container.Uri));
      if (
        url.protocol !== 'https:' ||
        url.hostname !== 'gestordocumentalrayen.blob.core.windows.net'
      )
        throw new Error('El adjunto tiene un destino no autorizado.');
      const segments = text(record.file.PathAzure).split('/');
      if (segments.some(segment => !segment || segment === '.' || segment === '..'))
        throw new Error('El adjunto tiene una ruta no autorizada.');
      url.pathname = `${url.pathname.replace(/\/+$/, '')}/${segments
        .map(segment => encodeURIComponent(segment))
        .join('/')}`;
      const signature = new URLSearchParams(text(record.container.Sas).replace(/^\?/, ''));
      if (!['sig', 'se', 'sp', 'sr'].every(key => signature.has(key)))
        throw new Error('El enlace del adjunto venció.');
      signature.forEach((value, key) => url.searchParams.set(key, value));
      await openTab({ url: url.href });
    };
    return { summaries, open };
  };
  root.HhrClinicalAntecedentsAttachment = { create };
})(typeof self !== 'undefined' ? self : globalThis);

/** Selected, read-only fields from an identity-verified HCC primary encounter. */
(function (root) {
  'use strict';
  const list = value => Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];
  const text = value => typeof value === 'string' ? value : '';
  const scalar = value => typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value);
  const strings = value => (Array.isArray(value) ? value : [value]).map(text).filter(value => value.trim());
  const normalized = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const emergencyForm = form => /^examen fisico(?: segmentario)? urgencia\s*:?$/.test(normalized(form?.Nombre));
  const categoryFields = category => {
    const own = list(category?.Campo?.TypeCampo).map(field => ({
      label: text(field?.Etiqueta), value: scalar(field?.Valor),
    })).filter(field => field.label.trim() && field.value.trim());
    return own.concat(list(category?.SubCategoria?.TypeCategoria).flatMap(categoryFields));
  };
  const examKey = exam => JSON.stringify([normalized(exam.name).replace(/\s*:$/, ''), exam.fields.map(field =>
    [normalized(field.label), field.value.trim()]).sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))]);
  const physicalExams = forms => [...new Map(forms.filter(emergencyForm).map(form => ({
    name: text(form.Nombre),
    fields: list(form.Categoria?.TypeCategoria).flatMap(categoryFields),
  })).filter(form => form.fields.length).map(exam => [examKey(exam), exam])).values()];
  const prescriptions = detail => list(detail.Recetas?.DetalleHistorialAtencionesReceta).map(recipe => ({
    id: scalar(recipe?.IdReceta),
    date: text(recipe?.FechaGeneracion),
    status: text(recipe?.Estado),
    type: text(recipe?.TipoReceta),
    items: list(recipe?.Prescripcion?.DetalleHistorialAtencionesRecetaPrescripcion)
      .map(item => text(item?.DescripcionPrescripcion)).filter(value => value.trim()),
  })).filter(recipe => recipe.id && recipe.items.length);
  const project = detail => {
    const forms = list(detail.Formularios?.TypeFormulario);
    const careType = forms.some(emergencyForm) ? 'emergency' : 'outpatient';
    return {
      careType,
      patientName: text(detail.Paciente?.NombreCompleto),
      diagnoses: list(detail.DiagnosticosAtencion?.DetalleHistorialAtencionesDiagnosticoAtencion)
        .map(diagnosis => text(diagnosis?.DescripcionDiagnostico)).filter(value => value.trim()),
      indications: strings(detail.Indicaciones?.string),
      physicalExams: careType === 'emergency' ? physicalExams(forms) : [],
      prescriptions: careType === 'outpatient' ? prescriptions(detail) : [],
    };
  };
  root.HhrClinicalAntecedentsFields = { project };
})(typeof self !== 'undefined' ? self : globalThis);

/** Ephemeral HCC reads: coalesce synchronously and expire 3m after settlement. */
(function (root) {
  'use strict';
  const DEFAULT_TTL_MS = 180000;
  const remember = (cache, key, value, fallback, ttlMs = DEFAULT_TTL_MS) => {
    const entry = { value, result: undefined, expiresAt: Infinity, fallback, timer: null };
    cache.set(key, entry);
    void Promise.resolve(value).then(result => {
      if (cache.get(key) !== entry) return;
      if (fallback?.timer) clearTimeout(fallback.timer);
      entry.result = result;
      entry.fallback = undefined;
      entry.expiresAt = Date.now() + ttlMs;
      entry.timer = setTimeout(() => {
        if (cache.get(key) === entry) cache.delete(key);
      }, ttlMs);
    }, () => {
      if (cache.get(key) !== entry) return;
      if (fallback?.expiresAt > Date.now()) cache.set(key, fallback);
      else cache.delete(key);
    });
  };
  const evict = (cache, key) => {
    const entry = cache.get(key);
    if (entry?.timer) clearTimeout(entry.timer);
    cache.delete(key);
  };
  const readHistory = (cache, key, retryPartial) => {
    const entry = cache.get(key);
    if (!entry || entry.expiresAt <= Date.now()) return;
    if (!retryPartial && entry.fallback?.expiresAt > Date.now()) return entry.fallback.value;
    if (entry.expiresAt === Infinity || !retryPartial || !entry.result?.warnings?.length)
      return entry.value;
  };
  root.HhrClinicalAntecedentsCache = { DEFAULT_TTL_MS, remember, evict, readHistory };
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';
  const createPool = limit => {
    const waiters = [];
    let active = 0;
    return async work => {
      if (active >= limit) await new Promise(resolve => waiters.push(resolve));
      active += 1;
      try { return await work(); }
      finally {
        active -= 1;
        waiters.shift()?.();
      }
    };
  };
  const create = ({ openTab, getAuthorizationKey, sources, list, text }) => {
    const attachmentSupport = root.HhrClinicalAntecedentsAttachment.create({ list, text, openTab });
    const { remember, evict, readHistory } = root.HhrClinicalAntecedentsCache;
    const recentSessions = new Map(), recentHistory = new Map(), recentDetails = new Map();
    const detailPools = {
      Primaria: createPool(3),
      Secundaria: createPool(2),
    };
    const withDetailSlot = (source, work) => (detailPools[source] || detailPools.Primaria)(work);
    const cachedSessionFor = async (sessionFor, encId, sender, forceFresh = false) => {
      const authorizationKey = await getAuthorizationKey(sender);
      const key = `${authorizationKey}:${encId}`;
      if (forceFresh) evict(recentSessions, key);
      const cached = recentSessions.get(key);
      if (cached && cached.expiresAt > Date.now()) {
        const wasSettled = cached.expiresAt !== Infinity;
        const session = await cached.value;
        if (await getAuthorizationKey(sender) !== authorizationKey)
          throw new Error('La sesión clínica cambió durante la consulta de antecedentes.');
        return {
          session,
          fromCache: wasSettled,
          invalidate: () => evict(recentSessions, key),
        };
      }
      const pending = sessionFor(encId, sender).then(async value => {
        if (await getAuthorizationKey(sender) !== authorizationKey)
          throw new Error('La sesión clínica cambió durante la consulta de antecedentes.');
        return { ...value, authorizationKey };
      });
      remember(recentSessions, key, pending);
      const session = await pending;
      return { session, fromCache: false, invalidate: () => evict(recentSessions, key) };
    };
    const cachedHistoryFor = async (
      historyFor,
      encId,
      sender,
      beforeDate,
      retryPartial = false,
      source = 'all'
    ) => {
      const authorizationKey = await getAuthorizationKey(sender);
      const key = `${authorizationKey}:${encId}:${beforeDate || 'latest'}:${source}`;
      const cached = readHistory(recentHistory, key, retryPartial);
      if (cached) {
        const value = await cached;
        if (await getAuthorizationKey(sender) !== authorizationKey)
          throw new Error('La sesión clínica cambió durante la consulta de antecedentes.');
        return value;
      }
      const previous = recentHistory.get(key)?.result;
      const pending = historyFor(encId, sender, beforeDate, source).then(async value => {
        const currentAuthorizationKey = await getAuthorizationKey(sender);
        if (currentAuthorizationKey !== authorizationKey)
          throw new Error('La sesión clínica cambió durante la consulta de antecedentes.');
        const retained = previous?.patientRun === value.patientRun
          ? previous.rows.filter(row => value.unavailableSources?.includes(row.source)) : [];
        return { ...value, rows: [...retained, ...value.rows], authorizationKey };
      });
      remember(recentHistory, key, pending, recentHistory.get(key));
      return await pending;
    };
    const detailFor = async (history, selected, sender, refreshReader) => {
      const assertCurrentAuthorization = async () => {
        if (await getAuthorizationKey(sender) !== history.authorizationKey)
          throw new Error('La sesión clínica cambió durante la consulta de antecedentes.');
      };
      const key = [
        history.authorizationKey,
        history.patientRun,
        selected.source,
        selected.facilityCode || '',
        selected.id,
      ].join(':');
      const cached = recentDetails.get(key);
      if (cached?.expiresAt > Date.now()) {
        const detail = await cached.value;
        await assertCurrentAuthorization();
        return detail;
      }
      const pending = withDetailSlot(selected.source, async () => {
        try {
          return await sources.detailFor(history, selected);
        } catch (error) {
          const code = Number(error && error.status);
          if ((code === 401 || code === 403) && typeof refreshReader === 'function') {
            const freshReader = await refreshReader();
            if (freshReader) {
              history.readHistoryJson = freshReader;
              return await sources.detailFor(history, selected);
            }
          }
          throw error;
        }
      });
      remember(recentDetails, key, pending);
      try {
        const detail = await pending;
        await assertCurrentAuthorization();
        return detail;
      } catch (error) {
        evict(recentDetails, key);
        throw error;
      }
    };
    const slim = detail => detail.secondaryDetail || ({
      ...root.HhrClinicalAntecedentsFields.project(detail),
      reason: text(detail.Anamnesis?.MotivoConsultaAnamnesis),
      history: text(detail.Anamnesis?.HistoriaEnfermedadAnamnesis),
      professional: text(detail.ProfesionalPrestador?.Nombre),
      attachments: attachmentSupport.summaries(detail),
    });
    const KNOWN_VIEWER_ERR_RE = new RegExp(
      '^(Visor de antecedentes: HTTP \\d{3}|El visor devolvió una respuesta no JSON\\.|' +
      'El visor no pudo consultar esta fuente\\.|La respuesta corresponde a otro paciente\\.)$'
    );
    const sourceWarning = (source, index) => index === 1 && source.reason?.name === 'AbortError'
      ? 'El historial de atención secundaria no respondió dentro de 45 segundos. Los antecedentes cargados siguen disponibles.'
      : `No se pudo consultar la fuente ${index === 0 ? 'ambulatoria' : 'secundaria'}. ${
        source.reason?.name === 'AbortError'
          ? 'El visor tardó demasiado en responder.'
          : KNOWN_VIEWER_ERR_RE.test(source.reason?.message || '')
            ? source.reason.message
            : 'No se pudo establecer la conexión con el visor.'
      }`;
    return {
      cachedSessionFor,
      cachedHistoryFor,
      detailFor,
      slim,
      sourceWarning,
      openAttachment: attachmentSupport.open,
    };
  };
  root.HhrClinicalAntecedentsDetail = { create };
})(typeof self !== 'undefined' ? self : globalThis);
