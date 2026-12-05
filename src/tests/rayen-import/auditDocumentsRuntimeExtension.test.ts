// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/documentos/audit-documents-runtime.js';

type AuditRuntimeApi = {
  CANCELLED_MESSAGE: string;
  FILE_CHUNK_BYTES: number;
  FILE_CHUNK_MESSAGE_TYPE: string;
  MAX_DOCUMENTS: number;
  MAX_PATIENTS: number;
  PROGRESS_MESSAGE_TYPE: string;
  buildFileName: (spec: Record<string, unknown>) => string;
  hospitalDate: (iso: string) => string;
  overlapsRange: (stay: { startDate: string; endDate: string }, range: { dateFrom: string; dateTo: string }) => boolean;
  validateRequest: (req: Record<string, unknown>) => { error?: string; patients?: unknown[]; documentTypes?: string[] };
  create: (deps: Record<string, unknown>) => {
    handleRequest: (req: Record<string, unknown>) => Promise<Record<string, unknown>>;
    cancel: (requestId: string) => { ok: boolean };
    cancelAll: () => { ok: boolean };
  };
};

const api = () => (globalThis as unknown as { HhrAuditDocumentsRuntime: AuditRuntimeApi }).HhrAuditDocumentsRuntime;

const createDeps = (overrides: Record<string, unknown> = {}) => {
  const sentMessages: Array<{ tabId: number; message: Record<string, unknown>; options?: Record<string, unknown> }> = [];
  const zipFiles: Array<{ name: string; data: Uint8Array }> = [];

  const deps: Record<string, unknown> = {
    chromeApi: {
      tabs: {
        sendMessage: vi.fn(async (tabId: number, message: Record<string, unknown>, options?: Record<string, unknown>) => {
          sentMessages.push({ tabId, message, options });
          return { ok: true };
        }),
      },
    },
    getFetchInfo: vi.fn(async () => ({
      info: { apiOrigin: 'https://fichamedicoback.rayensalud.cl', token: 'Bearer test', facId: '10' },
    })),
    fetchWithTimeout: vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [],
    })),
    fetchOfficialPdf: vi.fn(async () => ({ buffer: new Uint8Array([1, 2, 3, 4]).buffer })),
    mapWithConcurrency: async <T, R>(items: T[], _limit: number, fn: (item: T) => Promise<R>) => {
      const results: R[] = [];
      for (const item of items) results.push(await fn(item));
      return results;
    },
    bufferToBase64: (part: Uint8Array) => Buffer.from(part).toString('base64'),
    zipWriter: {
      build: vi.fn((entries: Array<{ name: string; data: Uint8Array }>) => {
        zipFiles.length = 0;
        zipFiles.push(...entries);
        return new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
      }),
    },
    now: () => Date.parse('2026-07-15T18:30:00Z'),
    isHhrTabUrl: (url: string) => url.startsWith('https://hhr-hospitalizados.app/'),
    historySegments: { segmentsAround: vi.fn(() => ({ skipped: [] })) },
    historyReconstruction: { create: vi.fn(() => ({ reconstruct: vi.fn() })) },
    retryDelayMs: 0,
    ...overrides,
  };

  return { deps, sentMessages, zipFiles };
};

const hhrSender = { tab: { id: 77, url: 'https://hhr-hospitalizados.app/auditoria' }, frameId: 0, documentId: 'doc-hhr-1' };

describe('HhrAuditDocumentsRuntime direct unit coverage (DEC-102)', () => {
  it('validates Chilean RUNs, duplicate entries, patient limits, date ranges, and document types', () => {
    expect(api().validateRequest({ patients: [], documentTypes: ['history'] }).error).toMatch(/al menos un RUT/);
    expect(api().validateRequest({ patients: [{ run: 'P1234567' }], documentTypes: ['history'] }).error).toMatch(/no es válido/);
    expect(api().validateRequest({ patients: [{ run: '11111111-9' }], documentTypes: ['history'] }).error).toMatch(/no es válido/);
    expect(api().validateRequest({
      patients: [{ run: '11.111.111-1' }, { run: '111111111' }],
      documentTypes: ['history'],
    }).error).toMatch(/repite un RUT/);
    expect(api().validateRequest({
      patients: [{ run: '11111111-1', dateFrom: '2026-08-10', dateTo: '2026-08-01' }],
      documentTypes: ['history'],
    }).error).toMatch(/posterior/);
    expect(api().validateRequest({
      patients: [{ run: '11111111-1' }],
      documentTypes: ['unknown-type'],
    }).error).toMatch(/tipo de documento/);
    expect(api().validateRequest({
      patients: Array.from({ length: api().MAX_PATIENTS + 1 }, () => ({ run: '11111111-1' })),
      documentTypes: ['history'],
    }).error).toMatch(/máximo 20/);

    const ok = api().validateRequest({
      patients: [{ run: '11.111.111-1', dateFrom: '2026-07-01', dateTo: '2026-07-31' }],
      documentTypes: ['history', 'history', 'pharmacological'],
    });
    expect(ok.error).toBeUndefined();
    expect(ok.documentTypes).toEqual(['history', 'pharmacological']);
  });

  it('converts timestamps to Pacific/Easter hospital calendar dates (TIME-02) and sanitizes file names', () => {
    // 2026-07-16 04:30 UTC is still 2026-07-15 22:30 in Rapa Nui (UTC-6 winter).
    expect(api().hospitalDate('2026-07-16T04:30:00Z')).toBe('2026-07-15');
    expect(api().hospitalDate('2026-07-16T04:30:00')).toBe('');

    expect(api().overlapsRange({ startDate: '2026-07-01', endDate: '2026-07-10' }, { dateFrom: '2026-07-05', dateTo: '2026-07-20' })).toBe(true);
    expect(api().overlapsRange({ startDate: '2026-07-01', endDate: '2026-07-04' }, { dateFrom: '2026-07-05', dateTo: '2026-07-20' })).toBe(false);

    expect(api().buildFileName({
      patientName: 'Paciente Árbol / #1',
      run: '111111111',
      documentType: 'history',
      startDate: '2026-07-01',
      reconstructedDays: [
        { day: '2026-09-06', dailySummary: true, annex: true },
        { day: '2026-09-07', dailySummary: false, annex: false },
      ],
    })).toBe('Paciente Arbol 1 - 11111111-1 - Historial hospitalizacion - ingreso 2026-07-01 - 2026-09-06 con resumen diario y anexo HHR - sin 2026-09-07.pdf');
  });

  it('enforces HHR-origin and single-flight concurrency fail-closed', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const { deps } = createDeps({
      getFetchInfo: vi.fn(async () => {
        await gate;
        return { error: 'Sin sesión' };
      }),
    });
    const runtime = api().create(deps);

    await expect(runtime.handleRequest({ requestId: '', patients: [], documentTypes: ['history'], sender: hhrSender }))
      .resolves.toMatchObject({ error: 'La solicitud no es válida.' });
    await expect(runtime.handleRequest({
      requestId: 'r-bad-origin',
      patients: [{ run: '11111111-1' }],
      documentTypes: ['history'],
      sender: { tab: { id: 1, url: 'https://fichamedico.rayensalud.cl/' } },
    })).resolves.toMatchObject({ error: /solo se puede pedir desde HHR/ });

    const first = runtime.handleRequest({
      requestId: 'req-1',
      patients: [{ run: '11111111-1' }],
      documentTypes: ['history'],
      sender: hhrSender,
    });
    await expect(runtime.handleRequest({
      requestId: 'req-2',
      patients: [{ run: '11111111-1' }],
      documentTypes: ['history'],
      sender: hhrSender,
    })).resolves.toMatchObject({ error: /Ya hay una descarga para auditoría en curso/ });

    runtime.cancel('req-1');
    await expect(runtime.handleRequest({
      requestId: 'req-3',
      patients: [{ run: '11111111-1' }],
      documentTypes: ['history'],
      sender: hhrSender,
    })).resolves.toMatchObject({ error: /se está deteniendo/ });

    release();
    await first;
  });

  it('enforces row identity safety (ID-03), retries transient HTTP 500 PDFs, escapes CSV formulas, and delivers ZIP chunks', async () => {
    let pdfCalls = 0;
    const { deps, sentMessages, zipFiles } = createDeps({
      fetchWithTimeout: vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => url.includes('getEncounterHistoryReport')
          ? [
              // Valid matching encounter with formula-like patient name to verify CSV injection neutralization.
              {
                encounterId: 5001,
                patientIdentifierTypeId: 2,
                patientIdentifier: '11.111.111-1',
                patientName: '=SUM(A1:A2)',
                startPeriod: '2026-07-01T15:00:00Z',
                endPeriod: '2026-07-05T15:00:00Z',
                facilityId: 10,
              },
              // Newborn under mother's RUN (patientIdentifierTypeId !== 2) must be excluded (ID-03).
              {
                encounterId: 5002,
                patientIdentifierTypeId: 99,
                patientIdentifier: '11.111.111-1',
                patientName: 'RN Madre',
                startPeriod: '2026-07-01T15:00:00Z',
                endPeriod: '2026-07-02T15:00:00Z',
              },
              // Different patient RUN returned by Eloísa must be excluded.
              {
                encounterId: 5003,
                patientIdentifierTypeId: 2,
                patientIdentifier: '22.222.222-2',
                patientName: 'Otro Paciente',
                startPeriod: '2026-07-01T15:00:00Z',
              },
              // Row without any verifiable identifier is counted as unverified, never silently downloaded.
              {
                encounterId: 5004,
                patientIdentifierTypeId: 2,
                startPeriod: '2026-07-01T15:00:00Z',
              },
            ]
          : [],
      })),
      fetchOfficialPdf: vi.fn(async () => {
        pdfCalls += 1;
        if (pdfCalls === 1) return { status: 500, error: 'HTTP 500 temporal' };
        return { buffer: new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer };
      }),
    });

    const runtime = api().create(deps);
    const result = await runtime.handleRequest({
      requestId: 'req-happy',
      patients: [{ run: '11111111-1', dateFrom: '2026-07-01', dateTo: '2026-07-31' }],
      documentTypes: ['history'],
      sender: hhrSender,
    });

    expect(result).toMatchObject({
      ok: true,
      documentCount: 1,
      failedCount: 0,
      filename: 'Auditoria_Eloisa_2026-07-15_1230.zip',
    });
    expect(pdfCalls).toBe(2);
    expect((result.summary as Array<Record<string, unknown>>)[0]).toMatchObject({
      run: '111111111',
      hospitalizations: 1,
      unverified: 1,
      downloaded: 1,
      failed: 0,
    });

    // Verify CSV summary neutralizes leading '=' formula injection and flags the unverified hospitalization.
    const csvEntry = zipFiles.find(entry => entry.name === '00 Resumen.csv')!;
    const csvText = new TextDecoder().decode(csvEntry.data);
    expect(csvText).toContain("'=SUM(A1:A2)");
    expect(csvText).toContain('1 hospitalización(es) que Eloísa entregó sin fecha o RUT verificable');

    // Verify chunk delivery targeted exact requesting document (frameId + documentId).
    const chunkCall = sentMessages.find(m => m.message.type === api().FILE_CHUNK_MESSAGE_TYPE)!;
    expect(chunkCall.tabId).toBe(77);
    expect(chunkCall.options).toEqual({ frameId: 0, documentId: 'doc-hhr-1' });
    expect(chunkCall.message).toMatchObject({ requestId: 'req-happy', index: 0, total: 1 });
  });

  it('never reports HTTP 401/500 Eloísa index failures as zero hospitalizations and supports cancelAll() mid-chunk', async () => {
    const { deps: authFailDeps } = createDeps({
      fetchWithTimeout: vi.fn(async () => ({ ok: false, status: 401 })),
    });
    const authFailRuntime = api().create(authFailDeps);
    await expect(authFailRuntime.handleRequest({
      requestId: 'req-401',
      patients: [{ run: '11111111-1' }],
      documentTypes: ['history'],
      sender: hhrSender,
    })).resolves.toEqual({ error: 'Eloísa no autorizó la búsqueda de informes para la sesión actual.' });

    // Multi-chunk delivery cancelled via cancelAll() after chunk 0 sends discard:true and stops before saving.
    let runtimeRef!: ReturnType<AuditRuntimeApi['create']>;
    const { deps: cancelDeps, sentMessages } = createDeps({
      fetchWithTimeout: vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => url.includes('getEncounterHistoryReport')
          ? [{
              encounterId: 6001,
              patientIdentifierTypeId: 2,
              patientIdentifier: '11111111-1',
              patientName: 'Paciente Sintético',
              startPeriod: '2026-07-01T15:00:00Z',
              endPeriod: '2026-07-03T15:00:00Z',
            }]
          : [],
      })),
      zipWriter: {
        build: () => new Uint8Array(api().FILE_CHUNK_BYTES + 128),
      },
      chromeApi: {
        tabs: {
          sendMessage: vi.fn(async (tabId: number, message: Record<string, unknown>, options?: Record<string, unknown>) => {
            sentMessages.push({ tabId, message, options });
            if (message.type === api().FILE_CHUNK_MESSAGE_TYPE && message.index === 0) {
              runtimeRef.cancelAll();
            }
            return { ok: true };
          }),
        },
      },
    });
    runtimeRef = api().create(cancelDeps);
    const cancelledRes = await runtimeRef.handleRequest({
      requestId: 'req-cancel-chunk',
      patients: [{ run: '11111111-1' }],
      documentTypes: ['history'],
      sender: hhrSender,
    });
    expect(cancelledRes).toEqual({ cancelled: true, error: api().CANCELLED_MESSAGE });
    expect(sentMessages.some(m => m.message.type === api().FILE_CHUNK_MESSAGE_TYPE && m.message.discard === true)).toBe(true);
  });
});
