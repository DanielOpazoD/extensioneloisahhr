// @vitest-environment jsdom
import vm from 'node:vm';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';

import '../../../extension/estado/build-identity.js';
import '../../../extension/estado/extension-diagnostic-snapshot.js';

type DiagnosticSnapshotApi = {
  build: (options?: Record<string, unknown>) => Record<string, unknown>;
  format: (snapshot: Record<string, unknown>) => string;
  classifyCensusError: (result: Record<string, unknown> | null | undefined) => string | null;
  createTracker: (options?: Record<string, unknown>) => {
    trackCensus: <T>(readOp: () => Promise<T>) => Promise<T>;
    handleRequest: (sender?: Record<string, unknown>) => Promise<Record<string, unknown>>;
    getLastCensus: () => Record<string, unknown> | null;
  };
};

const api = () =>
  (globalThis as unknown as { HhrExtensionDiagnosticSnapshot: DiagnosticSnapshotApi })
    .HhrExtensionDiagnosticSnapshot;

describe('0-PHI technical diagnostic snapshot and popup action', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('allowlists only non-PHI technical fields and strips clinical/session data completely', () => {
    const forbiddenTokens = [
      'Juan Perez Paciente',
      '12.345.678-9',
      'Cama 4A',
      'Dra. Maria Clinica',
      'Bearer secret-jwt-token-xyz',
      'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/998877',
      '998877',
    ];
    const snapshot = api().build({
      manifest: {
        version: '0.48.337',
        version_name: `0.48.337+hhr1.${'a'.repeat(64)}`,
      },
      runtimeContext: { runtimeGeneration: 'gen-abc123456789' },
      protocolVersion: 5,
      health: {
        fichaMedico: {
          status: 'ready',
          reason: 'connected',
          tabCount: 2,
          practitionerName: 'Dra. Maria Clinica',
          patientName: 'Juan Perez Paciente',
          token: 'Bearer secret-jwt-token-xyz',
          url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/998877',
        },
        gestionCamas: {
          status: 'missing',
          reason: 'Paciente 12.345.678-9 en Cama 4A con espacios',
          tabCount: 0,
        },
        hhr: { status: 'ready', reason: 'relay_ready', tabCount: 1 },
      },
      offscreen: { ready: true, generation: 2, pending: 0, completed: 9, failed: 1, cancelled: 0, timedOut: 0 },
      lastCensus: {
        mode: 'worker-primary',
        outcome: 'error',
        errorCode: 'source_timeout',
        durationMs: 1420,
        at: Date.UTC(2026, 11, 1, 18, 0, 0),
        rawError: 'Paciente Juan Perez Paciente 12.345.678-9 Cama 4A',
      },
      now: () => Date.UTC(2026, 11, 1, 18, 5, 0),
    });
    const text = api().format(snapshot);
    const serialized = JSON.stringify(snapshot) + '\n' + text;

    expect(snapshot.phiFree).toBe(true);
    expect(snapshot.version).toBe('0.48.337');
    expect(snapshot.buildId).toBe('aaaaaaaaaaaa');
    expect(snapshot.protocolVersion).toBe(5);
    expect(text).toContain('Diagnóstico técnico Eloísa → HHR (0 PHI)');
    expect(text).toContain('Versión: v0.48.337 · Paquete: aaaaaaaaaaaa · Protocolo: v5');
    expect(text).toContain('Ficha Médico: ready (connected, pestañas=2)');
    expect(text).toContain('Gestión de Camas: missing (none, pestañas=0)');
    expect(text).toContain('Offscreen: activo (gen=2, ok=9, err=1, timeout=0, pend=0)');
    expect(text).toContain('Último censo: worker-primary · error (source_timeout) · 1420 ms');

    for (const secret of forbiddenTokens) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('tracks census mode/outcome and restricts diagnostic requests to own extension pages', async () => {
    let clock = Date.UTC(2026, 11, 1, 19, 0, 0);
    const tracker = api().createTracker({
      chromeApi: {
        runtime: {
          id: 'ext-id-1',
          getURL: (suffix: string) => `chrome-extension://ext-id-1/${suffix}`,
          getManifest: () => ({ version: '0.48.337', version_name: `0.48.337+hhr1.${'b'.repeat(64)}` }),
        },
      },
      protocolVersion: 5,
      getRuntimeContext: async () => ({ runtimeGeneration: 'gen-xyz987' }),
      readHealth: async () => ({
        fichaMedico: { status: 'ready', reason: 'connected', tabCount: 1 },
        gestionCamas: { status: 'ready', reason: 'verified', tabCount: 1 },
        hhr: { status: 'ready', reason: 'ok', tabCount: 1 },
      }),
      getOffscreenDiagnostics: () => ({ ready: false, generation: 1, completed: 3, failed: 0, timedOut: 0, pending: 0, cancelled: 0 }),
      now: () => clock,
    });

    await tracker.trackCensus(async () => {
      clock += 350;
      return { snapshot: { patients: [] }, fromWorkerFallback: true };
    });
    expect(tracker.getLastCensus()).toEqual(
      expect.objectContaining({ mode: 'worker-primary', outcome: 'ok', errorCode: null, durationMs: 350 })
    );

    // Content script on an external origin must be rejected fail-closed.
    const denied = await tracker.handleRequest({
      id: 'ext-id-1',
      url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/123',
    });
    expect(denied.ok).toBe(false);

    // Extension popup page succeeds.
    const allowed = await tracker.handleRequest({
      id: 'ext-id-1',
      url: 'chrome-extension://ext-id-1/extension-status.html',
    });
    expect(allowed.ok).toBe(true);
    expect(String(allowed.text)).toContain('Último censo: worker-primary · ok · 350 ms');
  });

  it('copies the 0-PHI diagnostic from the popup button and reports user feedback', async () => {
    document.body.innerHTML = `
      <button id="copy-diagnostic" type="button">Copiar diagnóstico técnico</button>
      <p id="diagnostic-feedback" hidden></p>
    `;
    const writeText = vi.fn(async () => {});
    const sendMessage = vi.fn(async () => ({
      ok: true,
      text: 'Diagnóstico técnico Eloísa → HHR (0 PHI)\nVersión: v0.48.337',
    }));
    const scriptSource = readExtensionAsset('estado/extension-diagnostic.js');
    vm.runInNewContext(scriptSource, {
      document,
      chrome: { runtime: { sendMessage } },
      navigator: { clipboard: { writeText } },
      setTimeout,
      clearTimeout,
    });

    document.getElementById('copy-diagnostic')!.click();
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('Diagnóstico técnico Eloísa → HHR (0 PHI)\nVersión: v0.48.337');
    });
    const feedback = document.getElementById('diagnostic-feedback')!;
    expect(feedback.hidden).toBe(false);
    expect(feedback.dataset.state).toBe('ok');
    expect(feedback.textContent).toContain('sin datos de pacientes');
  });
});
