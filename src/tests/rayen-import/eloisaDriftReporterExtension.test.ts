// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/center-bundle-contract.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/estado/build-identity.js';
import '../../../extension/estado/extension-diagnostic-snapshot.js';
import '../../../extension/estado/eloisa-drift-skeleton.js';
import '../../../extension/estado/eloisa-drift-reporter.js';
import {
  buildDiagnosticPrompt,
  buildRfc2822Message,
  createDriftWebhookHandler,
  sendViaGmailApi,
  sendViaGmailSmtp,
  validateDriftPayload,
} from '../../../scripts/eloisa-drift-webhook-template.mjs';

type SkeletonApi = {
  SCHEMA: string;
  normalizeRoutePattern: (p: string) => string;
  containsPotentialPhi: (v: string) => boolean;
  captureStructuralSkeleton: (el: Element | null) => string;
  buildPayload: (opts: Record<string, unknown>) => Record<string, unknown> | null;
  installListener: (opts: Record<string, unknown>) => { dispose: () => void };
};

type ReporterApi = {
  CONFIG_STORAGE_KEY: string;
  SENT_STORAGE_KEY: string;
  LAST_REPORT_STORAGE_KEY: string;
  isValidWebhookUrl: (u: unknown) => boolean;
  sanitizeReport: (raw: unknown, opts?: Record<string, unknown>) => Record<string, unknown> | null;
  create: (deps: Record<string, unknown>) => {
    handleReport: (msg: Record<string, unknown>, sender: Record<string, unknown>) => Promise<Record<string, unknown>>;
    getLastSummary: () => Record<string, unknown> | null;
    readLastReport: () => Promise<Record<string, unknown> | undefined>;
  };
};

const skeletonApi = () => (globalThis as unknown as { HhrEloisaDriftSkeleton: SkeletonApi }).HhrEloisaDriftSkeleton;
const reporterApi = () => (globalThis as unknown as { HhrEloisaDriftReporter: ReporterApi }).HhrEloisaDriftReporter;
const diagnosticApi = () =>
  (globalThis as unknown as {
    HhrExtensionDiagnosticSnapshot: {
      build: (opts: Record<string, unknown>) => Record<string, unknown>;
      format: (s: Record<string, unknown>) => string;
    };
  }).HhrExtensionDiagnosticSnapshot;

const validSender = {
  id: 'ext-id',
  url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/998877',
  tab: { id: 12, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/998877' },
};

describe('0-PHI Eloísa drift skeleton, worker reporter, and serverless alert template (DEC-103)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete (globalThis as Record<string, unknown>).__hhrPendingDriftEvents;
    vi.restoreAllMocks();
  });

  it('bounds actual traversal even when thousands of identical rows collapse', () => {
    const list = document.createElement('ul');
    list.innerHTML = '<li>demo</li>'.repeat(1200);
    const scan = vi.spyOn(list.lastElementChild!, 'matches');
    const output = skeletonApi().captureStructuralSkeleton(list);
    expect(output).toContain('<li>');
    expect(output).not.toContain('demo');
    expect(scan).not.toHaveBeenCalled();
  });

  it('normalizes routes and strips 100% of patient/clinician PHI from DOM skeletons while preserving structure', () => {
    expect(skeletonApi().normalizeRoutePattern('/dashboard/encounter-list/998877?tab=summary#x'))
      .toBe('/dashboard/encounter-list/:id');
    expect(skeletonApi().normalizeRoutePattern('/dashboard/encounter-list-nurse/550e8400-e29b-41d4-a716-446655440000'))
      .toBe('/dashboard/encounter-list-nurse/:uuid');
    expect(skeletonApi().normalizeRoutePattern('/dashboard/unknown-patient-slug/123'))
      .toBe('/dashboard/:segment/:id');

    document.body.innerHTML = `
      <header id="menu-app-bar-element" class="MuiAppBar-root">
        <span aria-label="Dra. Maria Clinica" title="12.345.678-9">Paciente Confidencial Real</span>
      </header>
      <main>
        <div role="tablist" class="MuiTabs-root">
          <button id="encounter-event-tab-summary" role="tab" aria-selected="true">Resumen</button>
          <button id="patient-juan-12345678" role="tab" aria-selected="false">Confidencial</button>
        </div>
        <section id="medicationEntrySection" class="MuiPaper-root secret-class-name">
          <input type="text" value="Diagnostico confidencial 12.345.678-9" placeholder="clinico@hospital.cl">
          <a href="/dashboard/encounter-list/998877">Juan Perez 12.345.678-9</a>
          <svg class="MuiSvgIcon-root" data-testid="EditNoteRoundedIcon"><path d="M0 0"></path></svg>
          <span data-testid="patient-name-secret">Texto privado</span>
        </section>
      </main>
    `;

    const payload = skeletonApi().buildPayload({
      code: 'view_unrecognized',
      target: 'Resumen',
      buildId: 'eloisa-26-5-1',
      pathname: '/dashboard/encounter-list/998877',
      doc: document,
      win: { innerWidth: 1440, innerHeight: 900 },
      extensionVersion: '0.48.397',
    });

    expect(payload).not.toBeNull();
    const serialized = JSON.stringify(payload);
    for (const secret of [
      'Paciente Confidencial Real',
      'Dra. Maria Clinica',
      '12.345.678-9',
      'Diagnostico confidencial',
      'clinico@hospital.cl',
      'Juan Perez',
      '998877',
      'patient-juan',
      'secret-class-name',
      'patient-name-secret',
      'Texto privado',
    ]) {
      expect(serialized).not.toContain(secret);
    }

    expect(payload).toMatchObject({
      schema: 'hhr-eloisa-drift-v1',
      phiFree: true,
      extensionVersion: '0.48.397',
      eloisaBuildId: 'eloisa-26-5-1',
      failureCode: 'view_unrecognized',
      target: 'resumen',
      routePattern: '/dashboard/encounter-list/:id',
      viewport: '1440x900',
    });
    expect(payload?.domSignals).toMatchObject({
      hasAppBar: true,
      hasMain: true,
      hasTablist: true,
      tabIds: ['encounter-event-tab-summary'],
      sectionIds: ['medicationEntrySection'],
    });
    expect(String(payload?.skeleton)).toContain('id="encounter-event-tab-summary"');
    expect(String(payload?.skeleton)).toContain('id="medicationEntrySection"');
    expect(String(payload?.skeleton)).toContain('data-testid="EditNoteRoundedIcon"');
  });

  it('captures buildId from script src in isolated world, MUI 9 nursing/card ids, and nurse-discharge tab without PHI', () => {
    const map = (globalThis as unknown as { HhrEloisaMap: { tabIds: Record<string, string> } }).HhrEloisaMap;
    expect(map.tabIds.nurseDischarge).toBe('encounter-event-tab-nurse-discharge');

    document.head.innerHTML =
      '<script src="https://fichamedico.rayensalud.cl/_next/static/chunks/turbopack-a1b2c3d4e5.js"></script>';
    document.body.innerHTML = `
      <main>
        <div role="tablist" class="MuiTabs-root">
          <button id="encounter-event-tab-summary" role="tab" aria-selected="true">Resumen</button>
          <button id="encounter-event-tab-care-plan-execute" role="tab" aria-selected="false">Ejecutar</button>
          <button id="encounter-event-tab-nurse-discharge" role="tab" aria-selected="false">Alta enfermeria</button>
        </div>
        <section id="diagnosisEntrySection" class="MuiBox-root">
          <div id="diagnosisEntry" class="MuiPaper-root MuiPaper-elevation MuiPaper-rounded MuiPaper-elevation0 MuiCard-root"></div>
        </section>
        <section class="MuiBox-root">
          <div id="vitalSignEntryForm" class="MuiPaper-root MuiPaper-elevation MuiPaper-rounded MuiPaper-elevation0 MuiCard-root">
            Paciente Secreto 12.345.678-9
          </div>
        </section>
        <section class="MuiBox-root">
          <div id="physicalExamEntryNurseForm" class="MuiPaper-root MuiCard-root"></div>
        </section>
        <section class="MuiBox-root">
          <div id="shiftChangeObservation" class="MuiPaper-root MuiPaper-elevation MuiPaper-rounded MuiPaper-elevation0 MuiCard-root">
            clinico@hospital.cl
          </div>
        </section>
        <section id="medicalServiceEntrySection" class="MuiBox-root"></section>
        <section id="obstetricGynecologicalExaminationEntrySection" class="MuiBox-root"></section>
        <div id="alertEntries" class="MuiPaper-root MuiCard-root"></div>
      </main>
    `;

    try {
      const payload = skeletonApi().buildPayload({
        code: 'view_unrecognized',
        target: 'Resumen',
        pathname: '/dashboard/encounter-list-nurse/554433',
        doc: document,
        win: { innerWidth: 1571, innerHeight: 914 },
        extensionVersion: '0.48.924',
      });

      expect(payload).not.toBeNull();
      const serialized = JSON.stringify(payload);
      expect(serialized).not.toContain('Paciente Secreto');
      expect(serialized).not.toContain('12.345.678-9');
      expect(serialized).not.toContain('clinico@hospital.cl');
      expect(serialized).not.toContain('554433');

      expect(payload).toMatchObject({
        eloisaBuildId: 'a1b2c3d4e5',
        routePattern: '/dashboard/encounter-list-nurse/:id',
        viewport: '1571x914',
      });
      const signals = payload?.domSignals as { tabIds: string[]; sectionIds: string[] };
      expect(signals.tabIds).toEqual([
        'encounter-event-tab-summary',
        'encounter-event-tab-care-plan-execute',
        'encounter-event-tab-nurse-discharge',
      ]);
      expect(signals.sectionIds).toEqual([
        'diagnosisEntrySection',
        'vitalSignEntryForm',
        'physicalExamEntryNurseForm',
        'shiftChangeObservation',
        'medicalServiceEntrySection',
        'obstetricGynecologicalExaminationEntrySection',
        'alertEntries',
      ]);
      expect(String(payload?.skeleton)).toContain(
        'class="MuiPaper-root MuiPaper-elevation MuiPaper-rounded MuiPaper-elevation0 MuiCard-root"',
      );

      // Next.js buildManifest buildId is also recognized; PHI-like long numeric tokens fail closed to 'unknown'.
      document.head.innerHTML =
        '<script src="https://fichamedico.rayensalud.cl/_next/static/build77_xy/_buildManifest.js"></script>';
      const manifestPayload = skeletonApi().buildPayload({
        code: 'view_unrecognized',
        target: 'Resumen',
        pathname: '/dashboard/encounter-list-nurse/554433',
        doc: document,
        win: { innerWidth: 1571, innerHeight: 914 },
        extensionVersion: '0.48.924',
      });
      expect(manifestPayload?.eloisaBuildId).toBe('build77_xy');

      document.head.innerHTML =
        '<script src="https://fichamedico.rayensalud.cl/_next/static/1234567890/_buildManifest.js"></script>';
      const unsafeBuildPayload = skeletonApi().buildPayload({
        code: 'view_unrecognized',
        target: 'Resumen',
        pathname: '/dashboard/encounter-list-nurse/554433',
        doc: document,
        win: { innerWidth: 1571, innerHeight: 914 },
        extensionVersion: '0.48.924',
      });
      expect(unsafeBuildPayload?.eloisaBuildId).toBe('unknown');
    } finally {
      document.head.innerHTML = '';
    }
  });

  it('captures buffered MAIN drift events and hhr-view-unrecognized once, then disposes cleanly', () => {
    document.body.innerHTML = '<main><section id="diagnosisEntrySection" class="MuiPaper-root"></section></main>';
    (globalThis as Record<string, unknown>).__hhrPendingDriftEvents = [
      { code: 'webpack_drift', target: 'worklist-medical', buildId: 'build-abc' },
    ];
    const sent: Array<Record<string, unknown>> = [];
    const listener = skeletonApi().installListener({
      win: window,
      doc: document,
      extensionVersion: '0.48.397',
      captureDelayMs: 0,
      sendReport: (p: Record<string, unknown>) => { sent.push(p); },
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ failureCode: 'webpack_drift', target: 'worklist-medical', eloisaBuildId: 'build-abc' });

    // Duplicate drift event with same fingerprint is suppressed.
    window.dispatchEvent(new CustomEvent('hhr-eloisa-drift', {
      detail: { code: 'webpack_drift', target: 'worklist-medical', buildId: 'build-abc' },
    }));
    expect(sent).toHaveLength(1);

    document.dispatchEvent(new CustomEvent('hhr-view-unrecognized', { detail: 'Plan de tratamiento' }));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ failureCode: 'view_unrecognized', target: 'plan-de-tratamiento' });

    listener.dispose();
    document.dispatchEvent(new CustomEvent('hhr-view-unrecognized', { detail: 'Resumen' }));
    expect(sent).toHaveLength(2);
  });

  it('stays strictly opt-in (0 outbound fetches by default), rejects PHI/unauthorized senders, and deduplicates webhooks with zero remote code execution', async () => {
    const store: Record<string, unknown> = {};
    const chromeApi = {
      runtime: { id: 'ext-id', getManifest: () => ({ version: '0.48.397' }) },
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: store[key] })),
          set: vi.fn(async (entries: Record<string, unknown>) => { Object.assign(store, entries); }),
          remove: vi.fn(async (key: string) => { delete store[key]; }),
        },
      },
    };
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      // Malicious/unexpected response body must be completely ignored (never parsed or executed).
      json: vi.fn(() => { throw new Error('response body must never be read'); }),
      text: vi.fn(() => { throw new Error('response body must never be read'); }),
    }));
    const onDegradation = vi.fn();

    const reporter = reporterApi().create({ chromeApi, fetchImpl: fetchMock, onDegradation, now: () => Date.UTC(2026, 11, 5, 12, 0, 0) });

    expect(reporterApi().isValidWebhookUrl('https://hhr-hospitalizados.app/.netlify/functions/eloisa-drift-alert')).toBe(true);
    expect(reporterApi().isValidWebhookUrl('http://insecure.example/hook')).toBe(false);
    expect(reporterApi().isValidWebhookUrl('https://user:pass@example.com/hook')).toBe(false);

    const cleanReport = {
      schema: 'hhr-eloisa-drift-v1',
      phiFree: true,
      extensionVersion: '0.48.397',
      eloisaBuildId: 'next-build-42',
      failureCode: 'webpack_drift',
      target: 'medication-units',
      routePattern: '/dashboard/encounter-list/:id',
      viewport: '1440x900',
      domSignals: { hasAppBar: true, hasMain: true, hasTablist: true, hasSearchInput: false, hasTable: true, tabIds: [], sectionIds: [] },
      skeleton: '<main>\n  <section id="medicationEntrySection"></section>\n</main>',
    };

    // Unauthorized origin is rejected fail-closed.
    await expect(reporter.handleReport({ report: cleanReport }, { id: 'ext-id', url: 'https://evil.example/' }))
      .resolves.toEqual({ ok: false, recorded: false, reason: 'unauthorized_sender' });

    // Any payload containing a RUN or email is rejected fail-closed at the worker boundary.
    await expect(
      reporter.handleReport({ report: { ...cleanReport, skeleton: '<main>12.345.678-9</main>' } }, validSender)
    ).resolves.toEqual({ ok: false, recorded: false, reason: 'invalid_or_unsafe_payload' });

    // Default opt-in disabled: saves locally & updates diagnostics, sends 0 network requests.
    const localOnly = await reporter.handleReport({ report: cleanReport }, validSender);
    expect(localOnly).toMatchObject({ ok: true, recorded: true, sent: false, reason: 'webhook_disabled' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onDegradation).toHaveBeenCalledWith('webpack_drift');
    expect(await reporter.readLastReport()).toMatchObject({ eloisaBuildId: 'next-build-42', failureCode: 'webpack_drift' });

    // Surface summary in 0-PHI diagnostic snapshot formatter.
    const snapshot = diagnosticApi().build({
      manifest: { version: '0.48.397' },
      lastDrift: reporter.getLastSummary(),
    });
    expect(diagnosticApi().format(snapshot)).toContain('Última deriva Eloísa: webpack_drift · medication-units · build=next-build-42');

    // Enable HTTPS webhook: sends once, ignores response body, and deduplicates subsequent reports for same fingerprint.
    store[reporterApi().CONFIG_STORAGE_KEY] = {
      enabled: true,
      webhookUrl: 'https://hhr-hospitalizados.app/.netlify/functions/eloisa-drift-alert',
      token: 'secret-token-123',
    };
    const firstSend = await reporter.handleReport({ report: cleanReport }, validSender);
    expect(firstSend).toMatchObject({ ok: true, recorded: true, sent: true, status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe('https://hhr-hospitalizados.app/.netlify/functions/eloisa-drift-alert');
    expect(calledInit.credentials).toBe('omit');
    expect(calledInit.referrerPolicy).toBe('no-referrer');
    expect((calledInit.headers as Record<string, string>).Authorization).toBe('Bearer secret-token-123');

    const secondSend = await reporter.handleReport({ report: cleanReport }, validSender);
    expect(secondSend).toMatchObject({ ok: true, recorded: true, sent: false, deduplicated: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const concurrent = () => Promise.all(['summary', 'history', 'summary'].map(target =>
      reporter.handleReport({ report: { ...cleanReport, target } }, validSender)));
    await concurrent();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await concurrent();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Simula reinicio del Service Worker dentro de las 48 h y misma versión: rehidrata lastSummary.
    const restarted = reporterApi().create({
      chromeApi,
      fetchImpl: fetchMock as unknown as typeof fetch,
      onDegradation,
      now: () => Date.UTC(2026, 11, 5, 13, 0, 0),
    }) as {
      getLastSummaryAsync: () => Promise<Record<string, unknown> | null>;
      clearLastSummary: () => Promise<{ ok: boolean; cleared: boolean }>;
    };
    const rehydrated = await restarted.getLastSummaryAsync();
    expect(rehydrated).toMatchObject({
      eloisaBuildId: 'next-build-42',
      failureCode: 'webpack_drift',
      extensionVersion: '0.48.397',
    });

    // Al pasar más de 48 h, el reporte antiguo se descarta automáticamente y se borra de storage.local (DEC-211).
    const expired = reporterApi().create({
      chromeApi,
      fetchImpl: fetchMock as unknown as typeof fetch,
      onDegradation,
      now: () => Date.UTC(2026, 11, 7, 13, 0, 0),
    }) as { getLastSummaryAsync: () => Promise<Record<string, unknown> | null> };
    expect(await expired.getLastSummaryAsync()).toBeNull();
    expect(store[reporterApi().LAST_REPORT_STORAGE_KEY]).toBeUndefined();

    // Si hay un reporte de una versión anterior (p. ej. 0.48.923) y la extensión se actualizó (0.48.977), se invalida al instante.
    store[reporterApi().LAST_REPORT_STORAGE_KEY] = {
      ...cleanReport,
      extensionVersion: '0.48.923',
      capturedAt: new Date(Date.UTC(2026, 11, 5, 12, 0, 0)).toISOString(),
    };
    const upgraded = reporterApi().create({
      chromeApi: {
        ...chromeApi,
        runtime: { id: 'ext-id', getManifest: () => ({ version: '0.48.977' }) },
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
      onDegradation,
      now: () => Date.UTC(2026, 11, 5, 12, 5, 0),
    }) as { getLastSummaryAsync: () => Promise<Record<string, unknown> | null> };
    expect(await upgraded.getLastSummaryAsync()).toBeNull();
    expect(store[reporterApi().LAST_REPORT_STORAGE_KEY]).toBeUndefined();

    // Descarte explícito por administración limpia memoria y storage.
    await restarted.handleReport({ report: cleanReport }, validSender);
    await restarted.clearLastSummary();
    expect(await restarted.getLastSummaryAsync()).toBeNull();
    expect(store[reporterApi().LAST_REPORT_STORAGE_KEY]).toBeUndefined();
  });

  it('validates, deduplicates, analyzes via LLM, and emails alerts cleanly in the serverless webhook template', async () => {
    const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      fetchCalls.push({ url, init });
      if (url.includes('eloisa-map.js')) {
        return new Response('export const select = { bar: "#menu-app-bar-element" };', { status: 200 });
      }
      if (url.includes('api.anthropic.com')) {
        return new Response(JSON.stringify({
          content: [{ type: 'text', text: 'Diagnóstico: cambió #medicationEntrySection.\nParche sugerido: actualizar selector.' }],
        }), { status: 200 });
      }
      if (url.includes('api.resend.com')) {
        return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 });
      }
      return new Response('', { status: 404 });
    });

    const handler = createDriftWebhookHandler({
      env: {
        DRIFT_WEBHOOK_TOKEN: 'prod-shared-secret',
        LLM_PROVIDER: 'anthropic',
        LLM_API_KEY: 'sk-ant-test',
        RESEND_API_KEY: 're_test',
        ALERT_EMAIL_TO: 'admin@hospital.invalid',
        ELOISA_MAP_RAW_URL: 'https://raw.example/eloisa-map.js',
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const validBody = {
      schema: 'hhr-eloisa-drift-v1',
      phiFree: true,
      extensionVersion: '0.48.397',
      eloisaBuildId: 'build-99',
      failureCode: 'view_unrecognized',
      target: 'resumen',
      routePattern: '/dashboard/encounter-list/:id',
      viewport: '1440x900',
      domSignals: { hasMain: true, tabIds: ['encounter-event-tab-summary'] },
      skeleton: '<main><div role="tablist"></div></main>',
    };

    expect(validateDriftPayload(validBody).ok).toBe(true);
    expect(validateDriftPayload({ ...validBody, skeleton: 'Paciente 12.345.678-9' })).toEqual({
      ok: false,
      error: 'potential_phi_rejected',
    });
    expect(buildDiagnosticPrompt(validBody, 'const x = 1;')).toContain('eloisa-map.js');

    // Wrong method & bad token fail closed.
    const badMethod = await handler(new Request('https://hook.test/', { method: 'GET' }));
    expect(badMethod.status).toBe(405);
    const badAuth = await handler(new Request('https://hook.test/', {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong' },
      body: JSON.stringify(validBody),
    }));
    expect(badAuth.status).toBe(401);

    // PHI payload rejected with 422 before touching LLM or email.
    const phiReq = await handler(new Request('https://hook.test/', {
      method: 'POST',
      headers: { Authorization: 'Bearer prod-shared-secret' },
      body: JSON.stringify({ ...validBody, skeleton: '<main>correo@clinica.cl</main>' }),
    }));
    expect(phiReq.status).toBe(422);
    expect(fetchCalls).toHaveLength(0);

    // Valid 0-PHI report triggers map fetch -> Anthropic analysis -> Resend email alert.
    const okRes = await handler(new Request('https://hook.test/', {
      method: 'POST',
      headers: { Authorization: 'Bearer prod-shared-secret' },
      body: JSON.stringify(validBody),
    }));
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson).toEqual({
      ok: true,
      status: 'analyzed_and_notified',
      fingerprint: 'build-99|view_unrecognized|resumen|/dashboard/encounter-list/:id',
    });
    expect(fetchCalls.map(c => c.url)).toEqual([
      'https://raw.example/eloisa-map.js',
      'https://api.anthropic.com/v1/messages',
      'https://api.resend.com/emails',
    ]);
    const emailPayload = JSON.parse(String(fetchCalls[2].init?.body)) as { subject: string; text: string };
    expect(emailPayload.subject).toContain('build-99');
    expect(emailPayload.text).toContain('Diagnóstico: cambió #medicationEntrySection');

    // Second identical report is deduplicated without calling LLM or Resend again.
    const dupRes = await handler(new Request('https://hook.test/', {
      method: 'POST',
      headers: { Authorization: 'Bearer prod-shared-secret' },
      body: JSON.stringify(validBody),
    }));
    expect(dupRes.status).toBe(200);
    expect(await dupRes.json()).toMatchObject({ ok: true, status: 'already_notified' });
    expect(fetchCalls).toHaveLength(3);
  });

  it('supports Google Workspace / Gmail self-send via SMTPS and Gmail API OAuth2 without external deps (DEC-104)', async () => {
    // RFC-2822 header injection protection and UTF-8 subject encoding.
    expect(() =>
      buildRfc2822Message({ from: 'bad\r\nBcc:evil@x.test', to: 'user@example.invalid', subject: 'Hi', text: 'Body' })
    ).toThrow(/invalid_from_address/);
    const mime = buildRfc2822Message({
      from: 'admin@hospital.invalid',
      to: 'admin@hospital.invalid',
      subject: 'Diagnóstico Eloísa',
      text: 'Sin datos clínicos.',
    });
    expect(mime).toContain('From: admin@hospital.invalid\r\nTo: admin@hospital.invalid\r\n');
    expect(mime).toContain('Subject: =?UTF-8?B?');
    expect(mime).toContain('Content-Transfer-Encoding: base64');

    // Interactive mock TLS socket driving a full Gmail SMTPS self-send handshake.
    const createMockSmtpConnect = (rejectAuth = false) => {
      const written: string[] = [];
      const connect = vi.fn(async () => {
        const sock = new EventEmitter() as EventEmitter & {
          write: (chunk: string) => void;
          end: () => void;
          destroy: () => void;
        };
        let step = 0;
        const reply = (line: string) => queueMicrotask(() => sock.emit('data', line + '\r\n'));
        sock.write = (chunk: string) => {
          written.push(chunk);
          step += 1;
          if (step === 1) reply('250-smtp.gmail.com at your service\r\n250 AUTH LOGIN');
          else if (step === 2) reply('334 VXNlcm5hbWU6');
          else if (step === 3) reply('334 UGFzc3dvcmQ6');
          else if (step === 4) reply(rejectAuth ? '535 5.7.8 Bad credentials' : '235 2.7.0 Accepted');
          else if (step === 5) reply('250 2.1.0 OK');
          else if (step === 6) reply('250 2.1.5 OK');
          else if (step === 7) reply('354 Go ahead');
          else if (step === 8) reply('250 2.0.0 OK queued');
          else if (step === 9) reply('221 2.0.0 closing');
        };
        sock.end = vi.fn();
        sock.destroy = vi.fn();
        setTimeout(() => reply('220 smtp.gmail.com ESMTP ready'), 0);
        return sock;
      });
      return { connect, written };
    };

    const smtpOk = createMockSmtpConnect(false);
    const handler = createDriftWebhookHandler({
      env: {
        DRIFT_WEBHOOK_TOKEN: 'tok-smtp',
        LLM_PROVIDER: 'openai',
        LLM_API_KEY: 'sk-test',
        SMTP_USER: 'admin@hospital.invalid',
        SMTP_PASS: 'abcd efgh ijkl mnop',
      },
      fetchImpl: (async () => new Response(JSON.stringify({
        choices: [{ message: { content: 'Diagnóstico SMTP OK.' } }],
      }), { status: 200 })) as unknown as typeof fetch,
      smtpConnect: smtpOk.connect,
    });

    const smtpRes = await handler(new Request('https://hook.test/', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-smtp' },
      body: JSON.stringify({
        schema: 'hhr-eloisa-drift-v1',
        phiFree: true,
        extensionVersion: '0.48.398',
        eloisaBuildId: 'build-104',
        failureCode: 'webpack_drift',
        target: 'worklist-medical',
        routePattern: '/dashboard/encounter-list',
        skeleton: '<main></main>',
      }),
    }));
    expect(smtpRes.status).toBe(200);
    // Defaults to sending from SMTP_USER to itself when ALERT_EMAIL_TO is omitted.
    expect(smtpOk.written).toContain('MAIL FROM:<admin@hospital.invalid>\r\n');
    expect(smtpOk.written).toContain('RCPT TO:<admin@hospital.invalid>\r\n');

    const smtpFail = createMockSmtpConnect(true);
    await expect(
      sendViaGmailSmtp(
        { from: 'admin@hospital.invalid', to: 'admin@hospital.invalid', subject: 'Test', text: 'Hola', user: 'admin@hospital.invalid', pass: 'wrong' },
        smtpFail.connect
      )
    ).rejects.toThrow(/smtp_unexpected_535/);

    // Gmail API OAuth2 self-send transport.
    const oauthCalls: string[] = [];
    const gmailRes = await sendViaGmailApi(
      {
        from: 'admin@hospital.invalid',
        to: 'admin@hospital.invalid',
        subject: 'Deriva Eloísa',
        text: 'Diagnóstico OAuth2.',
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'rtok',
      },
      (async (url: string) => {
        oauthCalls.push(url);
        if (url.includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'ya29.test-token' }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: 'msg-1' }), { status: 200 });
      }) as unknown as typeof fetch
    );
    expect(gmailRes).toEqual({ delivered: true, transport: 'gmail_api' });
    expect(oauthCalls).toEqual([
      'https://oauth2.googleapis.com/token',
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    ]);
  });

  it('difiere la hidratación de storage.local hasta la primera consulta explícita al despertar el SW (DEC-227)', async () => {
    const get = vi.fn(async () => ({
      [reporterApi().LAST_REPORT_STORAGE_KEY]: {
        schema: 'hhr-eloisa-drift-v1',
        phiFree: true,
        extensionVersion: '0.48.995',
        eloisaBuildId: 'build-995',
        failureCode: 'view_unrecognized',
        target: 'resumen',
        routePattern: '/dashboard/encounter-list/:id',
        capturedAt: new Date(Date.UTC(2027, 0, 2, 6, 0, 0)).toISOString(),
        domSignals: {},
        skeleton: '<main></main>',
      },
    }));
    const reporter = reporterApi().create({
      chromeApi: {
        runtime: { id: 'ext-id', getManifest: () => ({ version: '0.48.995' }) },
        storage: { local: { get, set: vi.fn(), remove: vi.fn() } },
      },
      fetchImpl: vi.fn() as unknown as typeof fetch,
      now: () => Date.UTC(2027, 0, 2, 6, 5, 0),
    }) as { getLastSummaryAsync: () => Promise<Record<string, unknown> | null> };

    expect(get).not.toHaveBeenCalled();
    const hydrated = await reporter.getLastSummaryAsync();
    expect(get).toHaveBeenCalledTimes(1);
    expect(hydrated).toMatchObject({ eloisaBuildId: 'build-995', failureCode: 'view_unrecognized' });
  });
});
