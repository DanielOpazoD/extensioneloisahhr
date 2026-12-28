// @vitest-environment node
// The service worker as it runs: every file it imports, its router and its routes. These tests send it the
// messages a page sends and check what it answers, where other tests read its source.
import { describe, expect, it, vi } from 'vitest';
import { fichaSender, loadWorker } from '../support/workerHarness.js';

describe('service worker', () => {
  const worker = loadWorker();

  it('resuelve campos de Enfermería en el orden de carga real del worker', () => {
    const templates = worker.context.HhrNurseTemplatesClinical;
    const fields = templates.ownFields([{ title:'{Campo}', body:'prueba' }]);
    expect(templates.expandOwn('{campo} {otro}', fields)).toBe('prueba {otro}');
  });

  it('carga sus módulos y registra su enrutador', () => {
    expect(worker.listeners.filter(([route]) => route === 'chrome.runtime.onMessage').length).toBeGreaterThan(0);
    expect(typeof worker.context.HhrClinicalPanelRuntime.create).toBe('function');
  });

  it('no responde un mensaje que el contrato no conoce y rechaza uno mal formado antes de su ruta', async () => {
    expect(await worker.send({ type: 'X_DESCONOCIDO' })).toBe('sin respuesta');
    expect(await worker.send({ type: worker.types.CLINICAL_PANEL_REQUEST }, fichaSender())).toEqual({
      code: 'INVALID_MESSAGE', error: 'El campo encId no es válido para RAYEN_CLINICAL_PANEL_REQUEST.',
    });
  });

  it('responde la lista de hospitalizados solo a la propia ficha', async () => {
    expect(await worker.send({ type: worker.types.HOSPITALIZED_ROSTER_REQUEST }, { frameId: 0, url: 'https://example.test/dashboard/' }))
      .toEqual({ code: 'SOURCE_NOT_ALLOWED', error: 'Origen no autorizado para esta operación de la extensión.' });
    // From the ficha, it asks that tab for its session: with no relay answering, it says so.
    expect(await worker.send({ type: worker.types.HOSPITALIZED_ROSTER_REQUEST }, fichaSender()))
      .toEqual({ error: 'La pestaña emisora no entregó una sesión clínica válida.' });
  });

  it('entrega la primera evolución mientras el listado anterior espera y lee documentos a pedido', async () => {
    vi.useFakeTimers();
    try {
      const events = [{ evolutionResume: [{ text: 'Evolución de prueba' }] }];
      const documents = [{ id: 'synthetic-doc' }];
      const readPanel = vi.fn().mockResolvedValue({ ok: true, events });
      const readDocuments = vi.fn().mockImplementation(() => new Promise(resolve => {
        setTimeout(() => resolve({ ok: true, documents }), 1500);
      }));
      const runtime = loadWorker({ afterImport(name, context) {
        if (name === 'clinico/clinical-panel-runtime.js')
          context.HhrClinicalPanelRuntime.create = () => ({ handleRequest: readPanel });
        if (name === 'documentos/patient-document-manager-runtime.js')
          context.HhrPatientDocumentManagerRuntime = { create: () => ({ list: readDocuments }) };
      } });
      const request = { type: runtime.types.CLINICAL_PANEL_REQUEST, encId: '141336' };
      const sender = fichaSender();
      const startedAt = Date.now();
      let firstEvolution;
      let legacyReadyAt;
      const legacy = runtime.send(request, sender).then(result => {
        legacyReadyAt = Date.now() - startedAt;
        return result;
      });
      void runtime.send({ ...request, section: 'clinical' }, sender).then(result => {
        firstEvolution = { result, time: Date.now() - startedAt };
      });

      await vi.advanceTimersByTimeAsync(0);
      expect(firstEvolution).toEqual({
        result: { ok: true, events, documentsDeferred: true },
        time: 0,
      });
      expect(legacyReadyAt).toBeUndefined();
      expect(readDocuments).toHaveBeenCalledExactlyOnceWith({ encId: '141336', sender });
      await vi.advanceTimersByTimeAsync(1500);
      expect(await legacy).toMatchObject({ events, documents });
      expect(legacyReadyAt).toBe(1500);

      const requestedDocuments = runtime.send({ ...request, section: 'documents' }, sender);
      await vi.advanceTimersByTimeAsync(1500);
      expect(await requestedDocuments).toEqual({ documents });
      // Both concurrent reads from the same tab for the same episode coalesce onto one panel read,
      // and the on-demand documents request does not trigger an extra panel read.
      expect(readPanel).toHaveBeenCalledTimes(1);
      expect(readDocuments).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lee el panel clínico con la sesión de la ficha abierta y los documentos con la de la pestaña que pregunta', async () => {
    // No ficha open: the panel, which reads any open ficha, says so; the documents ask the sender's own tab.
    expect(await worker.send({ type: worker.types.CLINICAL_PANEL_REQUEST, encId: '141336' }, fichaSender())).toEqual({
      error: 'No hay una pestaña de Ficha Médico abierta. Ábrela e inicia sesión.',
      documentError: 'La pestaña emisora no entregó una sesión clínica válida.',
    });
    expect(await worker.send({
      type: worker.types.CLINICAL_PANEL_REQUEST, encId: '141336', section: 'documents',
    }, fichaSender())).toEqual({
      documentError: 'La pestaña emisora no entregó una sesión clínica válida.',
    });
  });

  it('informa el tiempo de espera de documentos sin convertir el fallo en una lista vacía', async () => {
    vi.useFakeTimers();
    try {
      const runtime = loadWorker({ afterImport(name, context) {
        if (name === 'documentos/patient-document-manager-runtime.js') {
          context.HhrPatientDocumentManagerRuntime = {
            create: () => ({ list: () => new Promise(() => {}) }),
          };
        }
      } });
      const response = runtime.send({
        type: runtime.types.CLINICAL_PANEL_REQUEST, encId: '141336', section: 'documents',
      }, fichaSender());
      await vi.advanceTimersByTimeAsync(8000);
      expect(await response).toEqual({ documentError: 'Tiempo de espera agotado consultando documentos.' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('cachea permisos 0-PHI por sesión, deduplica en vuelo, reintenta 1 fallo transitorio y limpia al cambiar sesión', async () => {
    let now = 100_000;
    const fetchWithTimeout = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ claim: 'Ver_Cambio_Turno', moduleId: 6 }] })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ claim: 'Otro_Permiso', moduleId: 6 }] });
    const claimsApi = worker.context.HhrFichaMedicoClaims.create({
      fetchWithTimeout,
      now: () => now,
      ttlMs: 180_000,
      retryDelayMs: 0,
    });
    const sessionA = { apiOrigin: 'https://fichamedicoback.rayensalud.cl', token: 'HSP a', practitionerId: '81', facId: '9' };
    const sessionB = { ...sessionA, token: 'HSP b' };

    const [first, concurrent] = await Promise.all([
      claimsApi.fetchFichaClaims(sessionA),
      claimsApi.fetchFichaClaims(sessionA),
    ]);
    expect(first).toEqual({ claims: [{ claim: 'Ver_Cambio_Turno', moduleId: 6 }] });
    expect(concurrent).toEqual(first);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2); // 503 + 1 retry, deduplicated across both callers.

    // Cached copy is isolated from caller mutations and isolated across sessions.
    first.claims.push({ claim: 'Mutado', moduleId: 6 });
    expect(await claimsApi.fetchFichaClaims(sessionA)).toEqual({ claims: [{ claim: 'Ver_Cambio_Turno', moduleId: 6 }] });
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);

    expect(await claimsApi.fetchFichaClaims(sessionB)).toEqual({ claims: [{ claim: 'Otro_Permiso', moduleId: 6 }] });
    expect(fetchWithTimeout).toHaveBeenCalledTimes(3);

    // Explicit clearCache() forces a fresh read on the original session.
    claimsApi.clearCache();
    fetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
    expect(await claimsApi.fetchFichaClaims(sessionA)).toEqual({ claims: [] });
    expect(fetchWithTimeout).toHaveBeenCalledTimes(4);

    // Errors are never cached (401 does not populate cache; next call retries and succeeds).
    const sessionC = { ...sessionA, token: 'HSP c' };
    fetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401 });
    expect(await claimsApi.fetchFichaClaims(sessionC)).toMatchObject({ errorCode: 'session_required' });
    fetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ claim: 'Recuperado', moduleId: 6 }] });
    expect(await claimsApi.fetchFichaClaims(sessionC)).toEqual({ claims: [{ claim: 'Recuperado', moduleId: 6 }] });
    now += 181_000;
    fetchWithTimeout.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
    expect(await claimsApi.fetchFichaClaims(sessionC)).toEqual({ claims: [] });
  });

  it('conserva la caché de fetchInfo en navegación SPA de Ficha Médico y la invalida en recarga, /auth/ u otro origen', () => {
    const invalidate = vi.fn();
    const runtime = loadWorker({
      afterImport(name, context) {
        if (name === 'fichamedico/fichamedico-transport-runtime.js') {
          const orig = context.HhrFichaMedicoTransportRuntime.create;
          context.HhrFichaMedicoTransportRuntime = {
            ...context.HhrFichaMedicoTransportRuntime,
            create: deps => ({ ...orig(deps), invalidateFetchInfoCache: invalidate }),
          };
        }
      },
    });
    const onUpdatedListeners = runtime.listeners
      .filter(([route]) => route === 'chrome.tabs.onUpdated')
      .map(([, fn]) => fn);
    expect(onUpdatedListeners.length).toBeGreaterThan(0);
    const fireUpdated = (tabId, changeInfo, tab) => onUpdatedListeners.forEach(fn => fn(tabId, changeInfo, tab));

    // Same-origin SPA chart switch keeps the session lease warm.
    fireUpdated(12, { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/141336' }, { id: 12 });
    expect(invalidate).not.toHaveBeenCalled();

    // Entering /auth/, navigating off-origin, or reloading invalidates immediately.
    fireUpdated(12, { url: 'https://fichamedico.rayensalud.cl/auth/login' }, { id: 12 });
    fireUpdated(12, { url: 'https://example.test/' }, { id: 12 });
    fireUpdated(12, { status: 'loading' }, { id: 12, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' });
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it('difiere la instanciación de runtimes poco frecuentes hasta su primer uso y mantiene limpias las cancelaciones', async () => {
    const created = [];
    const lazyModules = [
      ['documentos/audit-documents-runtime.js', 'HhrAuditDocumentsRuntime'],
      ['clinico/care-usage-audit-runtime.js', 'HhrCareUsageAuditRuntime'],
      ['gestion-camas/gestion-camas-monthly-cudyr-runtime.js', 'HhrGestionCamasMonthlyCudyrRuntime'],
      ['clinico/clinical-batch-print-runtime.js', 'HhrClinicalBatchPrintRuntime'],
      ['clinico/clinical-score-runtime.js', 'HhrClinicalScoreRuntime'],
      ['clinico/clinical-handoff-runtime.js', 'HhrClinicalHandoffRuntime'],
      ['pabellon/pabellon-client.js', 'HhrPabellonClient'],
    ];
    const runtime = loadWorker({
      afterImport(name, context) {
        const hit = lazyModules.find(([file]) => file === name);
        if (!hit) return;
        const [, globalName] = hit;
        const orig = context[globalName].create;
        context[globalName] = {
          ...context[globalName],
          create: (...args) => { created.push(globalName); return orig(...args); },
        };
      },
    });
    expect(created).toEqual([]);

    // Session change clears caches without instantiating unused audit/pabellon runtimes.
    await runtime.send({ type: runtime.types.HHR_SESSION_CHANGED }, fichaSender());
    expect(created).toEqual([]);
  });
});

// Each runtime the worker needs is checked when it starts: a package without it stops with its own words,
// instead of answering clinical requests half wired.
const required = [
  ['clinico/clinical-write-recovery-policy.js', 'No se pudo cargar el runtime de escrituras clínicas.'],
  ['gestion-camas/gestion-camas-egreso-lookup.js', 'No se pudo cargar la política de verificación de egresos.'],
  ['gestion-camas/gestion-camas-egreso-report-runtime.js', 'No se pudo cargar el runtime del reporte de egresos.'],
  ['gestion-camas/gestion-camas-clinical-cribs.js', 'No se pudo cargar el mapeo de cunas RN.'],
  ['gestion-camas/gestion-camas-discharge-report-runtime.js', 'No se pudo cargar el runtime del informe estadístico de egreso.'],
  ['fichamedico/fichamedico-worker-census-runtime.js', 'No se pudo cargar el lector de respaldo del censo de Ficha Médico.'],
  ['clinico/clinical-handoff-runtime.js', 'No se pudo cargar el runtime clínico de entrega de turno.'],
  ['clinico/clinical-panel-runtime.js', 'No se pudo cargar el runtime de lectura del panel clínico.'],
  ['documentos/patient-document-manager-runtime.js', 'No se pudo cargar el runtime del Gestor documental.'],
  ['clinico/clinical-report-runtime.js', 'No se pudo cargar el runtime de informes clínicos.'],
  ['clinico/clinical-batch-print-runtime.js', 'No se pudo cargar el runtime batch de documentos hospitalizados.'],
  ['clinico/clinical-score-runtime.js', 'No se pudo cargar el runtime de lectura de Scores.'],
  ['clinico/clinical-score-write-model.js', 'No se pudo cargar el runtime de escritura de Scores.'],
  ['fichamedico/fichamedico-transport-runtime.js', 'No se pudo cargar el runtime de transporte de Ficha Médico.'],
  ['fichamedico/fichamedico-history-read-model.js', 'No se pudieron cargar los modelos de lectura clínica de Ficha Médico.'],
  ['fichamedico/fichamedico-clinical-client.js', 'No se pudo cargar el cliente clínico de lectura de Ficha Médico.'],
  ['fichamedico/fichamedico-patient-flow-runtime.js', 'No se pudo cargar el runtime de trazabilidad de pacientes.'],
  ['fichamedico/fichamedico-patient-context.js', 'No se pudo cargar el contexto clínico de pacientes de Ficha Médico.'],
  ['censo/rayen-sync-bundle-runtime.js', 'No se pudo cargar el coordinador de sincronización Rayen.'],
  ['salud/runtime-generation.js', 'No se pudo cargar la generación de ejecución de la extensión.'],
  ['salud/connection-repair-runtime.js', 'No se pudo cargar la reparación limpia de conexiones.'],
];
describe('arranque del service worker', () => {
  it.each(required)('sin %s se detiene y lo dice', (file, words) => {
    expect(() => loadWorker({ without: [file] })).toThrow(words);
  });
});

