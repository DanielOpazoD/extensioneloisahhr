// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/message-contract.js';
import '../../../extension/clinico/clinical-antecedents-model.js';
import '../../../extension/clinico/clinical-antecedents-runtime.js';

type AntecedentResult = {
  ok: boolean;
  source?: string;
  error?: string;
  entries?: Array<{ id: string; source: string; date: string; windowEnd?: string }>;
  warnings?: string[];
  unavailableSources?: string[];
  detail?: { history?: string; summary?: string };
  windowStart?: string;
  windowEnd?: string;
  nextBeforeDate?: string | null;
};

const runtime = (
  globalThis as typeof globalThis & {
    HhrClinicalAntecedents: {
      create: (deps: Record<string, unknown>) => {
        handleRequest: (input: Record<string, unknown>) => Promise<AntecedentResult>;
      };
    };
  }
).HhrClinicalAntecedents;

const messageContract = (
  globalThis as typeof globalThis & {
    HhrRayenMessageContract: {
      types: Record<string, string>;
      validateRuntimeMessage: (msg: unknown) => { ok: boolean };
    };
  }
).HhrRayenMessageContract;

const patientRun = '111111111';
const visorUrl = `https://visor.saludenred.cl/#/${btoa(patientRun)}/${btoa('1')}/${btoa('77')}/fixture-access`;

const createHarness = (instant = '2026-09-08T18:00:00Z') => {
  const getContext = vi.fn(async () => ({ patientId: '42', info: {} }));
  const readJson = vi.fn(async ({ path }: { path: string }) => ({
    data:
      path === '/api/visorHCC'
        ? { respuestaObtenerURLVisorHCC: { url: visorUrl } }
        : {
            id: '42',
            preferredIdentifierCode: patientRun,
            prefferedPeridentId: 2,
            patientIdentifier: [{ peridentId: 7, identifierCode: '77', deleted: false }],
          },
  }));
  const fetchImpl = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => {
      if (url.includes('ObtenerToken')) {
        return { ObtenerTokenSesionResult: { TokenSesion: 'fixture-session' } };
      }
      if (url.includes('DetalleHistorialClinicoSecundaria')) {
        return {
          ObtenerDetalleHistorialClinicoResult: {
            RespuestaBase: { Status: 0 },
            XMLDetalleHistoria: {
              DetalleEpisodio: {
                Paciente: { RUT: Number(patientRun), NombreCompleto: 'Paciente sintético' },
                Episodio: {
                  IdEpisodio: 'SEC-1',
                  TipoEpisodio: 'Hospitalizacion',
                  Resumen: 'Resumen secundario sintético',
                },
              },
            },
          },
        };
      }
      if (url.includes('DetalleHistorialClinicoPrimaria')) {
        return {
          ObtenerDetalleHistorialClinicoResult: {
            RespuestaBase: { Estatus: 0 },
            DetalleHistorial: {
              IdAtencion: 8,
              Paciente: { Rut: patientRun },
              Anamnesis: {
                HistoriaEnfermedadAnamnesis: 'Historia primaria sintética',
                MotivoConsultaAnamnesis: 'Consulta urgencia',
              },
            },
          },
        };
      }
      if (url.includes('ResumenHistorialClinicoSecundaria')) {
        return {
          ObtenerResumenHistorialClinicoResult: {
            RespuestaBase: { Status: 0 },
            Paciente: { IdentificacionPaciente: { Run: patientRun } },
            ResumenHistorial: {
              ResumenHistorial: [
                {
                  IdentificadorAtencion: 'SEC-1',
                  TipoAtencion: 'Hospitalizacion',
                  CodEstablecimientoAtencion: 'UA101',
                  FechaHoraAtencion: '2026-09-07 10:00',
                },
              ],
            },
          },
        };
      }
      return {
        ObtenerResumenHistorialClinicoResult: {
          RespuestaBase: { Estatus: 0 },
          Paciente: { IdentificacionPaciente: { Run: patientRun } },
          ResumenHistorial: {
            TypeResumenHistorial: {
              IdentificadorAtencion: 8,
              TipoAtencion: 'Urgencia',
              HistorialResumido: {
                ResumenHistorialAtenciones: { IdAtencion: 8, FechaHoraInicio: '2026-09-08 18:00' },
              },
            },
          },
        },
      };
    },
  }));
  const openTab = vi.fn(async () => ({}));
  const getAuthorizationKey = vi.fn(async () => 'tab:session-fixture');
  return {
    getContext,
    readJson,
    fetchImpl,
    openTab,
    getAuthorizationKey,
    api: runtime.create({
      getContext,
      readJson,
      fetchImpl,
      openTab,
      getAuthorizationKey,
      now: () => new Date(instant),
    }),
  };
};

describe('clinical antecedents progressive sources and session cache', () => {
  it('validates optional source in message-contract', () => {
    const type = messageContract.types.CLINICAL_ANTECEDENTS_REQUEST;
    expect(messageContract.validateRuntimeMessage({ type, encId: '12', operation: 'list' }).ok).toBe(true);
    expect(
      messageContract.validateRuntimeMessage({
        type,
        encId: '12',
        operation: 'list',
        source: 'Primaria',
      }).ok
    ).toBe(true);
    expect(
      messageContract.validateRuntimeMessage({
        type,
        encId: '12',
        operation: 'list',
        source: 123,
      }).ok
    ).toBe(false);
  });

  it('returns Primaria and its detail immediately while Secundaria takes 33s, sharing one HCC handshake', async () => {
    vi.useFakeTimers();
    try {
      const h = createHarness();
      const baseFetch = h.fetchImpl.getMockImplementation()!;
      h.fetchImpl.mockImplementation((url: string) =>
        url.includes('ResumenHistorialClinicoSecundaria')
          ? new Promise(resolve => setTimeout(() => resolve(baseFetch(url)), 33_000))
          : baseFetch(url)
      );

      const primaryPromise = h.api.handleRequest({
        encId: '12',
        operation: 'list',
        source: 'Primaria',
      });
      const secondaryPromise = h.api.handleRequest({
        encId: '12',
        operation: 'list',
        source: 'Secundaria',
      });

      const primary = await primaryPromise;
      expect(primary).toMatchObject({
        ok: true,
        source: 'Primaria',
        warnings: [],
        unavailableSources: [],
      });
      expect(primary.entries).toHaveLength(1);
      expect(primary.entries?.[0]).toMatchObject({ id: '8', source: 'Primaria' });

      // Primary detail must resolve immediately without waiting for Secundaria.
      const detail = await h.api.handleRequest({
        encId: '12',
        operation: 'detail',
        entryId: 'Primaria:8',
      });
      expect(detail).toMatchObject({
        ok: true,
        detail: { history: 'Historia primaria sintética' },
      });

      // Single coalesced handshake across parallel Primaria + Secundaria.
      expect(h.getContext).toHaveBeenCalledTimes(1);
      expect(h.readJson.mock.calls.filter(([input]) => input.path === '/api/visorHCC')).toHaveLength(1);
      expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ObtenerToken'))).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(33_001);
      const secondary = await secondaryPromise;
      expect(secondary).toMatchObject({
        ok: true,
        source: 'Secundaria',
        warnings: [],
        unavailableSources: [],
      });
      expect(secondary.entries).toHaveLength(1);
      expect(secondary.entries?.[0]).toMatchObject({ id: 'UA101~SEC-1', source: 'Secundaria' });
      expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ObtenerToken'))).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reuses cached HCC session and history for 3 minutes and expires cleanly afterwards', async () => {
    vi.useFakeTimers();
    try {
      const h = createHarness();
      const first = await h.api.handleRequest({
        encId: '12',
        operation: 'list',
        source: 'Primaria',
      });
      expect(first.ok).toBe(true);

      // At 90s (past old 30s TTL, within 3m TTL), cached history and session are reused.
      await vi.advanceTimersByTimeAsync(90_000);
      await h.api.handleRequest({ encId: '12', operation: 'list', source: 'Primaria' });
      expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ResumenHistorial'))).toHaveLength(1);

      // Older window reuses the cached HCC viewer session without repeating ObtenerToken.
      await h.api.handleRequest({
        encId: '12',
        operation: 'list',
        source: 'Primaria',
        beforeDate: first.nextBeforeDate!,
      });
      expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ObtenerToken'))).toHaveLength(1);
      expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ResumenHistorial'))).toHaveLength(2);

      // Past 3 minutes, caches expire and fetch live again.
      await vi.advanceTimersByTimeAsync(180_001);
      await h.api.handleRequest({ encId: '12', operation: 'list', source: 'Primaria' });
      expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ObtenerToken'))).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refreshes an expired cached VHCC-TICKET automatically on HTTP 401', async () => {
    const h = createHarness();
    const baseFetch = h.fetchImpl.getMockImplementation()!;
    let expiredOnce = false;
    h.fetchImpl.mockImplementation(async (url: string) => {
      if (url.includes('ResumenHistorialClinicoSecundaria') && !expiredOnce) {
        expiredOnce = true;
        return { ok: false, status: 401, json: async () => ({}) };
      }
      return baseFetch(url);
    });

    // Prime cached viewer session via Primaria.
    expect((await h.api.handleRequest({ encId: '12', operation: 'list', source: 'Primaria' })).ok).toBe(true);
    // Secundaria receives 401 on cached token -> invalidates session, fetches fresh token, retries and succeeds.
    const sec = await h.api.handleRequest({ encId: '12', operation: 'list', source: 'Secundaria' });
    expect(sec).toMatchObject({ ok: true, warnings: [], unavailableSources: [] });
    expect(sec.entries).toHaveLength(1);
    expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ObtenerToken'))).toHaveLength(2);
  });

  it('keeps Primaria and Secundaria detail concurrency pools isolated', async () => {
    const h = createHarness();
    const baseFetch = h.fetchImpl.getMockImplementation()!;
    const secondaryResolvers: Array<() => void> = [];
    h.fetchImpl.mockImplementation(async (url: string) => {
      if (url.includes('ResumenHistorialClinicoSecundaria')) {
        return {
          ok: true,
          json: async () => ({
            ObtenerResumenHistorialClinicoResult: {
              RespuestaBase: { Status: 0 },
              Paciente: { IdentificacionPaciente: { Run: patientRun } },
              ResumenHistorial: {
                ResumenHistorial: ['SEC-1', 'SEC-2'].map(id => ({
                  IdentificadorAtencion: id,
                  TipoAtencion: 'Hospitalizacion',
                  CodEstablecimientoAtencion: 'UA101',
                  FechaHoraAtencion: '2026-09-07 10:00',
                })),
              },
            },
          }),
        };
      }
      if (url.includes('DetalleHistorialClinicoSecundaria')) {
        await new Promise<void>(resolve => secondaryResolvers.push(resolve));
        return baseFetch(url);
      }
      return baseFetch(url);
    });

    await h.api.handleRequest({ encId: '12', operation: 'list' });
    // Saturate the 2-slot Secundaria detail pool.
    const sec1 = h.api.handleRequest({ encId: '12', operation: 'detail', entryId: 'Secundaria:UA101~SEC-1' });
    const sec2 = h.api.handleRequest({ encId: '12', operation: 'detail', entryId: 'Secundaria:UA101~SEC-2' });
    await vi.waitFor(() => expect(secondaryResolvers).toHaveLength(2));

    // Primaria detail must NOT be blocked by saturated Secundaria slots.
    const prim = await h.api.handleRequest({ encId: '12', operation: 'detail', entryId: 'Primaria:8' });
    expect(prim).toMatchObject({ ok: true, detail: { history: 'Historia primaria sintética' } });

    secondaryResolvers.forEach(resolve => resolve());
    await Promise.all([sec1, sec2]);
  });

  it('rejects invalid source and invalid cursor before touching Ficha Médico', async () => {
    const h = createHarness();
    expect(
      await h.api.handleRequest({ encId: '12', operation: 'list', source: 'Desconocida' })
    ).toMatchObject({ ok: false });
    expect(
      await h.api.handleRequest({ encId: '12', operation: 'list', beforeDate: '20990101' })
    ).toMatchObject({ ok: false });
    expect(h.getContext).not.toHaveBeenCalled();
    expect(h.fetchImpl).not.toHaveBeenCalled();
  });

  it('preserves backward-compatible combined list when source is omitted', async () => {
    const h = createHarness();
    const combined = await h.api.handleRequest({ encId: '12', operation: 'list' });
    expect(combined).toMatchObject({ ok: true, warnings: [], unavailableSources: [] });
    expect(combined.entries).toHaveLength(2);
    expect(h.fetchImpl.mock.calls.filter(([url]) => url.includes('ObtenerToken'))).toHaveLength(1);
  });
});
