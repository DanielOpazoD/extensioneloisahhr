// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';

import '../../../extension/clinico/clinical-day-runtime.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';
import '../../../extension/fichamedico/fichamedico-clinical-source.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/fichamedico/fichamedico-clinical-client.js';

type SessionInfo = {
  [key: string]: string | undefined;
  apiOrigin: string;
  facId?: string;
  practitionerId?: string;
  role?: string;
};

type ClinicalClient = {
  resolveSession: (input?: {
    info?: Partial<SessionInfo>;
    sender?: unknown;
    required?: string[];
    invalidMessage?: string;
  }) => Promise<{ info?: SessionInfo; error?: string }>;
  buildUrl: (input: {
    info: Partial<SessionInfo>;
    path: string;
    query?: Record<string, unknown>;
  }) => string;
  readJson: (input: Record<string, unknown>) => Promise<{ data: unknown; status: number }>;
  readBuffer: (input: Record<string, unknown>) => Promise<{ data: ArrayBuffer; status: number }>;
  fetchDeviceReportBuffer: (input: {
    encId: string;
    fecha: string;
    info?: SessionInfo;
  }) => Promise<{ buffer?: ArrayBuffer; error?: string }>;
  fetchHistoryScales: (input: {
    encId: string;
    censusDate?: string;
    lookbackDays?: number;
    info?: SessionInfo;
  }) => Promise<{
    events?: unknown[];
    nursingActivity?: unknown[];
    vitalEvents?: unknown[];
    effectiveLookbackDays?: number;
    coverageWindowStartIsoDay?: string;
    coverageWindowEndIsoDay?: string;
    error?: string;
  }>;
  fetchScalesReportWithInfo: (
    encId: string,
    info?: SessionInfo
  ) => Promise<{ ok?: boolean; forms?: unknown[]; error?: string }>;
  fetchScaleHistoryEvents: (
    encId: string,
    info: SessionInfo,
    days?: number
  ) => Promise<{ events?: unknown[]; error?: string }>;
  fetchPatientHeader: (encId: string, info: SessionInfo) => Promise<unknown>;
};

type ClinicalClientFactory = {
  create: (dependencies: {
    resolveFetchInfo: (sender?: unknown) => Promise<unknown>;
    fetchWithTimeout: (...args: unknown[]) => Promise<unknown>;
    defaultTimeoutMs: number;
    clinicalSource?: unknown;
  }) => ClinicalClient;
};

const factory = (
  globalThis as typeof globalThis & { HhrFichaMedicoClinicalClient: ClinicalClientFactory }
).HhrFichaMedicoClinicalClient;

const sessionKey = ['to', 'ken'].join('');
const sessionValue = ['synthetic', 'test', 'value'].join(':');
const session = {
  [sessionKey]: sessionValue,
  apiOrigin: 'https://fichamedicoback.rayensalud.cl',
  facId: '9',
  practitionerId: '81',
  role: 'Médico',
} as SessionInfo;

const response = ({
  status = 200,
  json = async () => ({}),
  arrayBuffer = async () => new ArrayBuffer(0),
}: {
  status?: number;
  json?: () => Promise<unknown>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
} = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json,
  arrayBuffer,
});

describe('Ficha Médico read-only clinical client', () => {
  let resolveFetchInfo: ReturnType<typeof vi.fn>;
  let fetchWithTimeout: ReturnType<typeof vi.fn>;
  let client: ClinicalClient;

  beforeEach(() => {
    resolveFetchInfo = vi.fn().mockResolvedValue({ info: session });
    fetchWithTimeout = vi.fn().mockResolvedValue(response());
    client = factory.create({
      resolveFetchInfo: resolveFetchInfo as (sender?: unknown) => Promise<unknown>,
      fetchWithTimeout: fetchWithTimeout as (...args: unknown[]) => Promise<unknown>,
      defaultTimeoutMs: 45_000,
    });
  });

  it('uses the metric-guided history window in the authenticated endpoint', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-28T18:00:00.000Z'));
    try {
      fetchWithTimeout.mockResolvedValueOnce(response({ json: async () => [] }));

      const result = await client.fetchHistoryScales({
        encId: '141336',
        censusDate: '2026-07-28',
        lookbackDays: 14,
        info: session,
      });

      expect(fetchWithTimeout.mock.calls[0][0]).toContain(
        'getPatientEncounterHistoryReportServer/false/0/0/-14'
      );
      expect(result.effectiveLookbackDays).toBe(14);
      expect(result).toMatchObject({
        coverageWindowStartIsoDay: '2026-07-16',
        coverageWindowEndIsoDay: '2026-07-27',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves the effective window when history returns an empty 204 response', async () => {
    const parseBody = vi.fn().mockRejectedValue(new Error('204 responses have no body'));
    fetchWithTimeout.mockResolvedValueOnce(response({ status: 204, json: parseBody }));

    const result = await client.fetchHistoryScales({
      encId: '141336',
      censusDate: '2026-07-28',
      lookbackDays: 14,
      info: session,
    });

    expect(result).toMatchObject({
      ok: true,
      events: [],
      nursingActivity: [],
      vitalEvents: [],
      effectiveLookbackDays: 14,
    });
    expect(parseBody).not.toHaveBeenCalled();
  });

  it('requests historical windows beyond 180 days without truncation', async () => {
    fetchWithTimeout.mockResolvedValueOnce(response({ json: async () => [] }));
    const result = await client.fetchHistoryScales({
      encId: '101',
      censusDate: '2025-10-15',
      lookbackDays: 367,
      info: session,
    });
    expect(fetchWithTimeout.mock.calls[0][0]).toContain('/false/0/0/-367');
    expect(result.effectiveLookbackDays).toBe(367);
  });

  it.each([{}, null, { error: 'Fuente no disponible' }, { events: [] }])(
    'does not certify a malformed successful response as an absence of clinical data: %j',
    async payload => {
      fetchWithTimeout.mockResolvedValueOnce(response({ json: async () => payload }));
      const result = await client.fetchHistoryScales({
        encId: '101',
        lookbackDays: 14,
        info: session,
      });
      expect(result.error).toBeTruthy();
      expect(result).not.toHaveProperty('effectiveLookbackDays');
      expect(result).not.toHaveProperty('coverageWindowStartIsoDay');
      fetchWithTimeout.mockResolvedValueOnce(response({ json: async () => payload }));
      expect((await client.fetchScaleHistoryEvents('101', session)).error).toBeTruthy();
    }
  );

  it('fails closed when required dependencies or timeout are invalid', () => {
    expect(() => factory.create({} as never)).toThrow('Falta la dependencia resolveFetchInfo.');
    expect(() =>
      factory.create({
        resolveFetchInfo: resolveFetchInfo as (sender?: unknown) => Promise<unknown>,
        fetchWithTimeout: fetchWithTimeout as (...args: unknown[]) => Promise<unknown>,
        defaultTimeoutMs: 0,
      })
    ).toThrow('El timeout defaultTimeoutMs no es válido.');
  });

  it('owns session lookup and validates base, facility and practitioner fields', async () => {
    const sender = { tab: { id: 17 } };
    await expect(client.resolveSession({ sender })).resolves.toEqual({ info: session });
    expect(resolveFetchInfo).toHaveBeenCalledWith(sender);

    resolveFetchInfo.mockResolvedValueOnce({ error: 'No hay una pestaña abierta.' });
    await expect(client.resolveSession()).resolves.toEqual({
      error: 'No hay una pestaña abierta.',
    });
    await expect(
      client.resolveSession({
        info: { [sessionKey]: session[sessionKey], apiOrigin: session.apiOrigin },
        required: ['facId', 'practitionerId'],
        invalidMessage: 'Sesión clínica incompleta.',
      })
    ).resolves.toEqual({ error: 'Sesión clínica incompleta.' });
  });

  it('constructs encoded same-origin URLs and rejects absolute or cross-origin paths', () => {
    expect(
      client.buildUrl({
        info: session,
        path: '/api/encounter/141%20336/history',
        query: { page: 0, showAll: false, label: 'día actual' },
      })
    ).toBe(
      'https://fichamedicoback.rayensalud.cl/api/encounter/141%20336/history' +
        '?page=0&showAll=false&label=d%C3%ADa+actual'
    );
    expect(() =>
      client.buildUrl({ info: session, path: 'https://example.test/api', query: {} })
    ).toThrow('La ruta clínica debe ser relativa al origen autorizado.');
    expect(() => client.buildUrl({ info: session, path: '//example.test/api', query: {} })).toThrow(
      'La ruta clínica debe ser relativa al origen autorizado.'
    );
  });

  it.each([401, 403, 500])('normalizes HTTP %s without losing the status', async status => {
    fetchWithTimeout.mockResolvedValueOnce(response({ status }));
    await expect(client.readJson({ info: session, path: '/api/test' })).rejects.toMatchObject({
      kind: 'http',
      status,
      message: `HTTP ${status}`,
    });
  });

  it('preserves bounded timeout failures as a normalized network error', async () => {
    fetchWithTimeout.mockRejectedValueOnce(
      new Error('Tiempo de espera agotado consultando Ficha Médico.')
    );
    await expect(
      client.readJson({ info: session, path: '/api/test', timeoutMs: 15_000 })
    ).rejects.toMatchObject({
      kind: 'network',
      message: 'Tiempo de espera agotado consultando Ficha Médico.',
    });
  });

  it('classifies invalid JSON while preserving the parser diagnostic', async () => {
    fetchWithTimeout.mockResolvedValueOnce(
      response({ json: async () => Promise.reject(new SyntaxError('JSON incompleto')) })
    );
    await expect(client.readJson({ info: session, path: '/api/test' })).rejects.toMatchObject({
      kind: 'invalid-json',
      message: 'JSON incompleto',
    });
  });

  it('executes authenticated PDF reads with the shared timeout and omit credentials', async () => {
    const buffer = Uint8Array.from([0x25, 0x50, 0x44, 0x46]).buffer;
    fetchWithTimeout.mockResolvedValueOnce(response({ arrayBuffer: async () => buffer }));

    await expect(
      client.readBuffer({ info: session, path: '/api/report/resumen.pdf' })
    ).resolves.toEqual({ data: buffer, status: 200 });
    expect(fetchWithTimeout).toHaveBeenCalledWith(
      'https://fichamedicoback.rayensalud.cl/api/report/resumen.pdf',
      {
        headers: { Authorization: session[sessionKey], Accept: 'application/pdf' },
        credentials: 'omit',
      },
      45_000,
      'Tiempo de espera agotado consultando Ficha Médico.'
    );
  });

  it('keeps the device PDF contract and validates the facility before fetching', async () => {
    const buffer = Uint8Array.from([1, 2, 3]).buffer;
    fetchWithTimeout.mockResolvedValueOnce(response({ arrayBuffer: async () => buffer }));
    await expect(
      client.fetchDeviceReportBuffer({ encId: '141336', fecha: '2026-07-19', info: session })
    ).resolves.toEqual({ buffer });
    expect(fetchWithTimeout.mock.calls[0][0]).toBe(
      'https://fichamedicoback.rayensalud.cl/api/report/Resumen_diario_paciente.pdf' +
        '?enc_id=141336&fac_id=9&fecha=2026-07-19'
    );

    await expect(
      client.fetchDeviceReportBuffer({
        encId: '141336',
        fecha: '2026-07-19',
        info: { ...session, facId: '' },
      })
    ).resolves.toEqual({
      error: 'Sin token de Ficha Médico. Recarga la lista de pacientes e inicia sesión.',
    });
  });

  it('reads nursing and medical scale forms for a medical session and deduplicates the union', async () => {
    const nursingBraden = {
      guid: 'braden-today',
      formCodigo: 'INSTRUMENTO',
      nameForm: 'Escala de riesgo UPP (Braden)',
    };
    const repeatedDownton = {
      guid: 'downton-shared',
      formCodigo: 'INSTRUMENTO',
      nameForm: 'Escala de Riesgo de caídas (J. H. DOWNTON)',
    };
    fetchWithTimeout
      .mockResolvedValueOnce(
        response({ json: async () => [nursingBraden, repeatedDownton, { formCodigo: 'OTRO' }] })
      )
      .mockResolvedValueOnce(response({ json: async () => [repeatedDownton] }));

    const result = await client.fetchScalesReportWithInfo('142040', session);

    expect(result).toEqual({ ok: true, forms: [nursingBraden, repeatedDownton] });
    expect(fetchWithTimeout.mock.calls.map(call => call[0])).toEqual([
      'https://fichamedicoback.rayensalud.cl/api/encounter/entrySummary/' +
        'encounterFormEntry/142040/2/0/81',
      'https://fichamedicoback.rayensalud.cl/api/encounter/entrySummary/' +
        'encounterFormEntry/142040/1/0/81',
    ]);
  });

  it('uses only the nursing event type when the authenticated role is Enfermería', async () => {
    fetchWithTimeout.mockResolvedValueOnce(response({ json: async () => [] }));

    await expect(
      client.fetchScalesReportWithInfo('142040', { ...session, role: 'Enfermera(o)' })
    ).resolves.toEqual({ ok: true, forms: [] });

    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(fetchWithTimeout.mock.calls[0][0]).toContain('encounterFormEntry/142040/2/0/81');
  });

  it('returns text-free nursing activity together with scale history', async () => {
    fetchWithTimeout.mockResolvedValueOnce(
      response({
        json: async () => [
          {
            publishDatetime: '2026-07-20T10:15:00',
            evolutionResume: [
              {
                OBE_NOTES: 'texto clínico que no debe cruzar',
                OBE_PUBLISH_DATETIME: '2026-07-20T10:15:00',
                HCPR_NAME: 'Enfermera(o)',
                HCP_FGN: 'ANA',
                HCP_NGN: 'MARIA',
                HCP_FFN: 'PEREZ',
                HCP_SFN: 'SOTO',
                HCP_LEGAL: '11.111.111-1',
                HCP_ID: 17,
              },
            ],
            shiftChangeResume: [],
            evaluationInstrumentsResume: [
              {
                FORM_NAME: 'Escala de riesgo UPP (Braden)',
                LABEL: 'Puntaje',
                VALUE: '16',
                PUBLISH_DATE_HCP_NAME: '20-07-2026 - 10:15:00 - Ana Perez - Enfermera(o)',
                PRACTITIONER_ROLE: 'Enfermera(o)',
              },
              {
                FORM_NAME: 'Escala de riesgo de caídas (Downton)',
                LABEL: 'Puntaje',
                VALUE: '2',
                PUBLISH_DATE_HCP_NAME: '20-07-2026 - 10:18:00 - Beatriz Soto - Enfermera(o)',
                PRACTITIONER_ROLE: 'Enfermera(o)',
              },
            ],
          },
        ],
      })
    );

    const result = await client.fetchHistoryScales({ encId: '141336', info: session });

    expect(result.events).toHaveLength(1);
    expect(result.nursingActivity).toEqual([
      {
        author: 'ANA MARIA PEREZ SOTO',
        practitionerId: '17',
        authorIdentity: { firstGivenName: 'ANA', firstSurname: 'PEREZ' },
        role: 'Enfermera(o)',
        recordedAt: '2026-07-20T10:15:00',
        source: 'evolution',
        archived: false,
        crossedOut: false,
      },
      {
        author: 'Ana Perez',
        role: 'Enfermera(o)',
        recordedAt: '2026-07-20T10:15:00',
        source: 'evaluation-scale',
        archived: false,
        crossedOut: false,
      },
      {
        author: 'Beatriz Soto',
        role: 'Enfermera(o)',
        recordedAt: '2026-07-20T10:18:00',
        source: 'evaluation-scale',
        archived: false,
        crossedOut: false,
      },
    ]);
    expect(JSON.stringify(result.nursingActivity)).not.toContain('texto clínico');
    expect(JSON.stringify(result.nursingActivity)).not.toContain('11.111.111-1');
  });

  it('projects Paramédico medication and vital-sign metadata without clinical content', async () => {
    fetchWithTimeout.mockResolvedValueOnce(
      response({
        json: async () => [
          {
            publishDatetime: '2026-07-25T19:20:48.38',
            pharmaPerformedActivityResume: [
              {
                HCP_NAME: 'Francisca Orellana',
                HCP_ROLE: 'Paramédico',
                PUBLISH_DATETIME: '2026-07-25T19:17:08.89',
                PERF_ACTIVITY_NAME: 'contenido clínico privado',
              },
            ],
            vitalSignObsResume: [
              {
                HCP_NAME: 'Jimena Yañez',
                HCPR_ROLE: 'Paramédico',
                PUBLISH_DATE: '2026-07-25T19:20:48.38',
                VALUE: 'dato clínico privado',
              },
            ],
          },
        ],
      })
    );

    const result = await client.fetchHistoryScales({ encId: '142070', info: session });

    expect(result.nursingActivity).toEqual([
      {
        author: 'Francisca Orellana',
        role: 'Paramédico',
        recordedAt: '2026-07-25T19:17:08.89',
        source: 'medication-administration',
        archived: false,
        crossedOut: false,
      },
      {
        author: 'Jimena Yañez',
        role: 'Paramédico',
        recordedAt: '2026-07-25T19:20:48.38',
        source: 'vital-signs',
        archived: false,
        crossedOut: false,
      },
    ]);
    expect(JSON.stringify(result.nursingActivity)).not.toContain('contenido clínico privado');
    expect(JSON.stringify(result.nursingActivity)).not.toContain('dato clínico privado');
  });

  it('projects active vital-sign readings from history without polluting scale events or staffing metadata (DEC-161)', async () => {
    fetchWithTimeout.mockResolvedValueOnce(
      response({
        json: async () => [
          {
            encounterEventId: 8812,
            publishDatetime: '2026-12-09T11:45:00',
            vitalSignObsResume: [
              {
                LABEL: 'Presión',
                VALUE: '124/76.',
                PUBLISH_DATE: '2026-12-09T10:00:00',
                HCP_NAME: 'Enf. Demo',
                HCPR_NAME: 'Enfermera(o)',
                OBSERVATIONS: 'Paciente tranquilo',
                EXTRA_UNRELATED: 'omit-me',
              },
              {
                LABEL: 'T° Axilar (°C)',
                VALUE: '37.9',
                PUBLISH_DATE: '2026-12-09T10:00:00',
                ARCHIVED: true,
              },
              {
                LABEL: 'Saturación (%)',
                VALUE: '92',
                PUBLISH_DATE: '2026-12-09T10:00:00',
                IS_CROSSED_OUT: 1,
              },
            ],
            evaluationInstrumentsResume: [
              {
                FORM_NAME: 'Control de signos vitales',
                LABEL: 'T° Axilar (°C)',
                VALUE: '36.5',
                MCAM_ID: 'global_TempAxilar',
                PUBLISH_DATE_HCP_NAME: '09-12-2026 - 11:45 - Enf. Demo - Enfermera(o)',
                PRACTITIONER_ROLE: 'Enfermera(o)',
              },
              {
                FORM_NAME: 'Control de signos vitales',
                LABEL: 'Pulso',
                VALUE: '80',
                ARCHIVED: 'S',
              },
              {
                FORM_NAME: 'Escala de Braden',
                LABEL: 'Puntaje Total',
                VALUE: '18',
                PUBLISH_DATE_HCP_NAME: '09-12-2026 - 11:45 - Enf. Demo - Enfermera(o)',
                PRACTITIONER_ROLE: 'Enfermera(o)',
              },
            ],
          },
        ],
      })
    );

    const result = await client.fetchHistoryScales({ encId: '142071', info: session });

    expect(result.events).toHaveLength(1);
    expect(result.vitalEvents).toEqual([
      {
        encounterEventId: '8812',
        publishDatetime: '2026-12-09T11:45:00',
        vitalSignObsResume: [
          {
            LABEL: 'Presión',
            VALUE: '124/76.',
            PUBLISH_DATE: '2026-12-09T10:00:00',
            HCP_NAME: 'Enf. Demo',
            PRACTITIONER_ROLE: 'Enfermera(o)',
            OBSERVATIONS: 'Paciente tranquilo',
          },
        ],
        evaluationInstrumentsResume: [
          {
            FORM_NAME: 'Control de signos vitales',
            LABEL: 'T° Axilar (°C)',
            VALUE: '36.5',
            MCAM_ID: 'global_TempAxilar',
            PUBLISH_DATE_HCP_NAME: '09-12-2026 - 11:45 - Enf. Demo - Enfermera(o)',
            PRACTITIONER_ROLE: 'Enfermera(o)',
          },
        ],
      },
    ]);
    expect(JSON.stringify(result.vitalEvents)).not.toContain('omit-me');
    expect(JSON.stringify(result.nursingActivity)).not.toContain('124/76');
    expect(JSON.stringify(result.nursingActivity)).not.toContain('Paciente tranquilo');
  });

  it('falls back to patientHeaderData/{encId}/true when /false returns 204 for a discharged episode', async () => {
    fetchWithTimeout
      .mockResolvedValueOnce(response({ status: 204 }))
      .mockResolvedValueOnce(
        response({
          status: 200,
          json: async () => ({ patID: 4321, preferredIdentifierCode: '887766554', preferredPeridentId: 3 }),
        })
      );

    await expect(client.fetchPatientHeader('910700', session)).resolves.toEqual({
      patID: 4321,
      preferredIdentifierCode: '887766554',
      preferredPeridentId: 3,
    });
    expect(fetchWithTimeout.mock.calls.map(call => call[0])).toEqual([
      'https://fichamedicoback.rayensalud.cl/api/encounter/patientHeaderData/910700/false',
      'https://fichamedicoback.rayensalud.cl/api/encounter/patientHeaderData/910700/true',
    ]);
  });

  it('enforces concurrency cap and timeout through body read, and skips cloning for single-consumer reads', async () => {
    const payload = { nested: { ok: true } };
    const fetchWithTimeout = vi.fn(async () => response({ json: async () => payload }));
    const client = factory.create({
      resolveFetchInfo: async () => ({ info: session }),
      fetchWithTimeout,
      defaultTimeoutMs: 500,
      maxConcurrent: 2,
    });

    // Single consumer receives the parsed object without an unnecessary structuredClone.
    const single = await client.readJson({ info: session, path: '/api/encounter/single' });
    expect(single.data).toBe(payload);

    // Two concurrent consumers share one fetch and receive isolated copies.
    let resolveJson!: (v: unknown) => void;
    fetchWithTimeout.mockImplementationOnce(async () => response({
      json: () => new Promise(resolve => { resolveJson = resolve; }),
    }));
    const p1 = client.readJson({ info: session, path: '/api/encounter/shared' });
    const p2 = client.readJson({ info: session, path: '/api/encounter/shared' });
    await vi.waitFor(() => expect(typeof resolveJson).toBe('function'));
    resolveJson({ items: [1] });
    const [r1, r2] = await Promise.all([p1, p2]);
    (r1.data as { items: number[] }).items.push(2);
    expect((r2.data as { items: number[] }).items).toEqual([1]);

    // A stalled JSON body times out inside the concurrency slot and releases it cleanly.
    const clientFastTimeout = factory.create({
      resolveFetchInfo: async () => ({ info: session }),
      fetchWithTimeout: vi.fn(async () => response({ json: () => new Promise(() => {}) })),
      defaultTimeoutMs: 40,
      retryDelayMs: 0,
      maxConcurrent: 1,
    });
    await expect(clientFastTimeout.readJson({ info: session, path: '/api/encounter/stalled' }))
      .rejects.toMatchObject({ kind: 'network' });
  });

  it('shares in-flight GETs across abortable callers and aborts upstream only when all waiters abort', async () => {
    let seenSignal: AbortSignal | undefined;
    let resolveJson!: (v: unknown) => void;
    const fetchWithTimeout = vi.fn(async (_url: string, opts: { signal?: AbortSignal }) => {
      seenSignal = opts?.signal;
      return response({
        json: () => new Promise((resolve, reject) => {
          resolveJson = resolve;
          opts?.signal?.addEventListener('abort', () => reject(opts.signal?.reason || new Error('Aborted')), { once: true });
        }),
      });
    });
    const sharedClient = factory.create({
      resolveFetchInfo: async () => ({ info: session }),
      fetchWithTimeout: fetchWithTimeout as (...args: unknown[]) => Promise<unknown>,
      defaultTimeoutMs: 5_000,
    });

    // Already-aborted caller rejects fast without issuing a fetch.
    const preAborted = new AbortController();
    preAborted.abort(new DOMException('cancelled', 'AbortError'));
    await expect(sharedClient.readJson({ info: session, path: '/api/panel/pre', signal: preAborted.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchWithTimeout).not.toHaveBeenCalled();

    // Two concurrent abortable callers share 1 upstream request; aborting one keeps the other alive.
    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = sharedClient.readJson({ info: session, path: '/api/panel/evo', signal: c1.signal });
    const p2 = sharedClient.readJson({ info: session, path: '/api/panel/evo', signal: c2.signal });
    await vi.waitFor(() => expect(fetchWithTimeout).toHaveBeenCalledTimes(1));
    c1.abort(new DOMException('panel switched', 'AbortError'));
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    expect(seenSignal?.aborted).toBe(false);
    resolveJson({ items: ['ok'] });
    await expect(p2).resolves.toEqual({ data: { items: ['ok'] }, status: 200 });

    // When every waiter aborts, the upstream AbortController aborts immediately.
    const c3 = new AbortController();
    const c4 = new AbortController();
    const p3 = sharedClient.readJson({ info: session, path: '/api/panel/cancel-all', signal: c3.signal });
    const p4 = sharedClient.readJson({ info: session, path: '/api/panel/cancel-all', signal: c4.signal });
    await vi.waitFor(() => expect(fetchWithTimeout).toHaveBeenCalledTimes(2));
    c3.abort(new DOMException('first', 'AbortError'));
    expect(seenSignal?.aborted).toBe(false);
    c4.abort(new DOMException('last', 'AbortError'));
    await expect(p3).rejects.toMatchObject({ name: 'AbortError' });
    await expect(p4).rejects.toMatchObject({ name: 'AbortError' });
    expect(seenSignal?.aborted).toBe(true);
  });

  it('keeps background as wiring and the read client free of writes or persistence', () => {
    const background = readExtensionAsset('background.js');
    const source = readExtensionAsset('fichamedico/fichamedico-clinical-client.js');

    // Loaded at startup and stopping the worker with its own words when missing: checked on the running
    // worker in workerRoutes.test.js.
    expect(background).not.toContain('const fetchEvaluationForms = async');
    expect(background).not.toContain('const fetchScaleHistoryEvents = async');
    expect(background).not.toContain('const fetchActiveEncounterRows = async');
    expect(source).not.toMatch(/clinicalWrite|chrome\.storage|localStorage|sessionStorage/);
    expect(source).not.toMatch(/method:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/);
    expect(background.split('\n').length).toBeLessThanOrEqual(1_700);
    expect(source.split('\n').length).toBeLessThanOrEqual(600);
  });
});


describe('API HHR-ELOISA · census forms', () => {
  const form = { encounterEventId: 'event', formCodigo: 'INSTRUMENTO' };
  const read = (data: unknown[]) => factory.create({
    clinicalSource: Reflect.get(globalThis, 'HhrClinicalSource'),
    resolveFetchInfo: async () => ({ info: session }),
    defaultTimeoutMs: 1000,
    fetchWithTimeout: async () => response({ json: async () => data }),
  }).fetchScalesReportWithInfo('1');
  it('keeps separate forms in one event and deduplicates exact copies from both roles', async () => {
    const second = { ...form, formCodigo: 'VITAL_SIGNS' };
    expect(await read([form, second])).toEqual({ ok: true, forms: [form, second] });
  });
  it('never silently selects one conflicting form or discards a malformed row', async () => {
    for (const data of [[form, {}], [{ ...form, id: 1 }, { ...form, id: 1, archived: true }]]) {
      expect(await read(data)).toMatchObject({ errorCode: 'invalid_response' });
    }
  });
});

describe('API HHR-ELOISA · vital history integrity', () => {
  const detail = { LABEL: ' ', VALUE: 'Texto sin asignar', ORDER: 4, DATA_NRO: 7,
    PUBLISH_DATE: '15-01-2026 11:00', HCP_NAME: 'Profesional', HCPR_ROLE: 'Enfermería' };
  const vital = { LABEL: 'EVA', VALUE: 0 };
  const read = (data: unknown[], candidate = true, lookbackDays = 14) => factory.create({
    clinicalSource: candidate ? Reflect.get(globalThis, 'HhrClinicalSource') : null,
    resolveFetchInfo: async () => ({ info: session }),
    defaultTimeoutMs: 1000,
    fetchWithTimeout: async () => response({ json: async () => data }),
  }).fetchHistoryScales({ encId: '1', lookbackDays });

  it.each([true, false])('retains zero in both vital sources (candidate %s)', async candidate => {
    const result = await read([{
      vitalSignObsResume: [vital, { LABEL: 'EVA', VALUE: '0' }, { ...vital, ARCHIVED: true }],
      evaluationInstrumentsResume: [{ FORM_NAME: 'Signos vitales', ...vital }],
    }], candidate);
    expect(result).toMatchObject({ ok: true, effectiveLookbackDays: 14, vitalEvents: [{
      vitalSignObsResume: [{ LABEL: 'EVA', VALUE: '0' }, { LABEL: 'EVA', VALUE: '0' }],
      evaluationInstrumentsResume: [{ LABEL: 'EVA', VALUE: '0' }],
    }] });
  });

  const control = { HCP_NAME: 'Profesional', HCPR_ROLE: 'Enfermería', PUBLISH_DATE: '2026-01-15T11:00:00' };
  const note = { ...detail, ...control };
  const pair = [{ ...control, ...vital }, { ...control, LABEL: 'FC', VALUE: '72' }];

  it.each(['Braden', 'Downton'])('accepts a two-day update with %s and one attached text', async FORM_NAME => {
    const input = [{ encId: '1', vitalSignObsResume: [pair[0], note, pair[1]],
      evaluationInstrumentsResume: [{ FORM_NAME, VALUE: 0 }] }];
    const result = await read(input, true, 2);
    expect(result).toMatchObject({ ok: true, incrementalOnly: true, effectiveLookbackDays: 2,
      events: [{ evaluationInstrumentsResume: [{ FORM_NAME, VALUE: 0 }] }] });
    expect(result.vitalEvents).toEqual((await read(input, false, 2)).vitalEvents);
    expect(result.nursingActivity).toHaveLength(2);
    expect(result).not.toHaveProperty('partialVitals');
    expect(JSON.stringify(result)).not.toContain(note.VALUE);
    const long = await read(input);
    expect(long).toMatchObject({ ok: true, incrementalOnly: true });
    expect(long).not.toHaveProperty('effectiveLookbackDays');
    for (const output of [result, long]) {
      expect(output).not.toHaveProperty('coverageWindowStartIsoDay');
      expect(output).not.toHaveProperty('coverageWindowEndIsoDay');
    }
  });

  it.each(['Braden', 'Downton'])('keeps vitals independent of incomplete %s scores', async FORM_NAME => {
    const blank = { FORM_NAME, VALUE: ' ', HCP_NAME: 'Demo', HCPR_ROLE: 'Test' };
    const input = { publishDatetime: '2026-01-15T11:00:00', evaluationInstrumentsResume: [
      { ...blank, VALUE: '7' }, blank, { FORM_NAME: 'Signos vitales', ...vital },
    ] };
    for (const days of [2, 14]) {
      const result = await read([input], true, days);
      expect(result).toMatchObject({ ok: true, incrementalOnly: true, events: [], nursingActivity: [],
        vitalEvents: [{ evaluationInstrumentsResume: [{ LABEL: 'EVA', VALUE: '0' }] }] });
      expect(result).not.toHaveProperty('coverageWindowStartIsoDay');
      expect(result).not.toHaveProperty('coverageWindowEndIsoDay');
      expect(input.evaluationInstrumentsResume).toHaveLength(3);
    }
    expect(await read([{ evaluationInstrumentsResume: [blank] }])).toMatchObject({ errorCode: 'invalid_response' });
    for (const row of [{ ...blank, encId: '2' }, { ...blank, FORM_NAME: 'Signos vitales' }]) {
      expect(await read([{ vitalSignObsResume: [vital], evaluationInstrumentsResume: [row] }]))
        .toMatchObject({ errorCode: 'invalid_response' });
    }
  });

  it('keeps ambiguous text partial and never joins across observations', async () => {
    for (const extra of [{ HCP_NAME: 'Otro' }, { HCPR_ROLE: 'Otro' },
      { PUBLISH_DATE: '2026-01-15T11:01:00' }, { VALUE: '120 mmHg' }]) {
      expect(await read([{ vitalSignObsResume: [...pair, { ...note, ...extra }] }]))
        .toMatchObject({ partialVitals: true });
    }
    for (const rows of [[note, note, ...pair], [note, pair[0], pair[0]],
      [note, pair[0], { ...pair[1], ARCHIVED: true }], [note]]) {
      expect(await read([{ vitalSignObsResume: rows }, { vitalSignObsResume: pair }]))
        .toMatchObject({ partialVitals: true });
    }
    expect(await read([{ vitalSignObsResume: pair,
      evaluationInstrumentsResume: [{ FORM_NAME: 'Braden', VALUE: '12', encId: '2' }] }]))
      .toMatchObject({ errorCode: 'invalid_response', events: [] });
  });

  it('isolates untitled text without inventing labels, staffing or coverage', async () => {
    const input = [{ vitalSignObsResume: [detail, vital],
      evaluationInstrumentsResume: [{ FORM_NAME: 'Braden', VALUE: '17' }] },
      { vitalSignObsResume: [detail] }];
    const result = await read(input);
    expect(result).toMatchObject({ partialVitals: true, nursingActivity: [],
      vitalEvents: [{ vitalSignObsResume: [{ LABEL: 'EVA', VALUE: '0' }] }] });
    expect(result.events).toHaveLength(1);
    expect(result).not.toHaveProperty('error');
    expect(result).not.toHaveProperty('coverageWindowStartIsoDay');
    expect(result).not.toHaveProperty('coverageWindowEndIsoDay');
    expect(JSON.stringify(result)).not.toContain(detail.VALUE);
    expect(input[0].vitalSignObsResume).toHaveLength(2);
  });

  it('does not mark partial observations intact when instruments also fail', async () => {
    const result = await read([{ vitalSignObsResume: [vital, detail], evaluationInstrumentsResume: [null] }]);
    expect(result).toMatchObject({ errorCode: 'invalid_response', events: [], vitalEvents: [] });
    expect(result).not.toHaveProperty('intactSeries');
  });

  it('never certifies an empty series or accepts unidentifiable numbers and damaged rows', async () => {
    for (const rows of [[detail], [detail, null, vital], [vital, { ...detail, VALUE: 0 }],
      [vital, { ...detail, VALUE: '12,3' }], [vital, { ...detail, LABEL: undefined }],
      [vital, { ...detail, DATA_NRO: undefined }], [vital, { ...detail, encId: '2' }]]) {
      expect(await read([{ vitalSignObsResume: rows }])).toMatchObject({
        errorCode: 'invalid_response', vitalEvents: [],
      });
    }
  });

  it('uses nonblank aliases and keeps malformed measurements out of the projection', async () => {
    const rows = [{ ...vital, LABEL: ' ', PARAMETER: 'FC' }, { ...vital, LABEL: '', NAME: 'FR' }];
    expect((await read([{ vitalSignObsResume: rows }])).vitalEvents).toMatchObject([{
      vitalSignObsResume: [{ LABEL: 'FC', VALUE: '0' }, { LABEL: 'FR', VALUE: '0' }],
    }]);
    const empty = [null, undefined, '', ' ', false, NaN, Infinity].map(VALUE => ({ ...vital, VALUE }));
    expect((await read([{ vitalSignObsResume: empty }], false)).vitalEvents).toEqual([]);
  });
});
