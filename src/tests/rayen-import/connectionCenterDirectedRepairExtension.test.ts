// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/salud/hhr-connection-repair-controls.js';
import '../../../extension/salud/hhr-connection-action-model.js';
import '../../../extension/salud/hhr-connection-presentation.js';
import '../../../extension/salud/hhr-connection-center-runtime.js';

type Message = { type?: string };
type Runtime = {
  renderConnectionCenter: (root: HTMLElement, encId: string) => void;
  dispose: () => void;
};
type RuntimeOwner = { create: (dependencies: Record<string, unknown>) => Runtime };

const owner = () =>
  (globalThis as unknown as { HhrConnectionCenterRuntime: RuntimeOwner })
    .HhrConnectionCenterRuntime;
const messages = {
  EXTENSION_HEALTH_REQUEST: 'EXTENSION_HEALTH_REQUEST',
  CONNECTION_REPAIR_REQUEST: 'CONNECTION_REPAIR_REQUEST',
  GC_CONNECT_REQUEST: 'GC_CONNECT_REQUEST',
  GC_DISCONNECT_REQUEST: 'GC_DISCONNECT_REQUEST',
};
const report = (status: 'ready' | 'missing', name: string) => ({
  version: '0.48.10',
  capabilities: ['clean-connection-repair'],
  fichaMedico: {
    status,
    reason: status === 'ready' ? 'connected' : 'session_expired',
    identity: { fullName: name, role: 'Médico' },
  },
  gestionCamas: {
    status,
    reason: status === 'ready' ? 'connected' : 'session_expired',
    remainingSeconds: 3_600,
    message: status === 'ready' ? '' : 'Inicia sesión para continuar.',
  },
  hhr: { status: 'ready', reason: 'connected', message: 'HHR enlazado.' },
});

describe('Centro HHR directed repair report', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('keeps the repaired tabs visible instead of reloading stale global health', async () => {
    const expired = report('missing', 'Sesión anterior');
    const repaired = report('ready', 'Sesión reparada');
    const sendMessage = vi.fn(async (message: Message) =>
      message.type === messages.CONNECTION_REPAIR_REQUEST ? { ok: true, report: repaired } : expired
    );
    const runtime = owner().create({
      documentRef: document,
      windowRef: window,
      runtimeMessages: messages,
      sendMessage,
      setLiveRegion: (element: HTMLElement, text: string) => {
        element.textContent = text;
      },
      connectionInitials: () => 'SR',
      connectionTimeLabel: () => 'Vence en 1 h',
      operationsBarId: 'operations-bar',
    });
    const root = document.createElement('div');
    root.dataset.activeModule = 'connection';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.appendChild(root);
    runtime.renderConnectionCenter(root, '141121');
    await vi.waitFor(() => expect(root.querySelector('.hhr-connection-repair')).toBeTruthy());

    root.querySelector<HTMLButtonElement>('.hhr-connection-repair')?.click();
    await vi.waitFor(() =>
      expect(root.querySelector('.hhr-connection-ficha .hhr-connection-status')?.textContent).toBe(
        'Conectado'
      )
    );

    expect(
      sendMessage.mock.calls.filter(
        ([message]) => message.type === messages.EXTENSION_HEALTH_REQUEST
      )
    ).toHaveLength(1);
    expect(
      root.querySelector('.hhr-connection-ficha .hhr-connection-user')?.firstChild?.nodeValue
    ).toBe('Sesión reparada');
    expect(root.querySelectorAll('.hhr-connection-icon svg')).toHaveLength(4);
    expect(root.querySelector('[data-connection-drift]')).toBeNull();
    expect((root.querySelector('.hhr-connection-details') as HTMLDetailsElement)?.open).toBe(false);

    sendMessage.mockRejectedValueOnce(new Error('Sin enlace'));
    root.querySelector<HTMLButtonElement>('.hhr-connection-refresh')?.click();
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-connection-card.is-missing')).toHaveLength(4));
    expect((root.querySelector('.hhr-connection-details') as HTMLDetailsElement)?.open).toBe(true);
    expect(root.querySelector('.hhr-connection-extension .hhr-connection-status')?.textContent).toBe('Sin respuesta');
    expect(root.querySelector('.hhr-connection-ficha .hhr-connection-user')?.firstChild?.nodeValue).toBe('Sesión clínica');
    expect(root.querySelector('.hhr-connection-forget:not([hidden])')).toBeNull();
    runtime.dispose();
  });

  it('keeps clinical Connections calm with Ficha Hospitalizados / Gestión de Camas labels and admin-only diagnostics (DEC-115, DEC-211)', async () => {
    const sendMessage = vi.fn(async () => ({
      ...report('ready', 'Dra. Prueba'),
      eloisaDrift: {
        failureCode: 'webpack_drift',
        target: 'medication_units',
        eloisaBuildId: 'next-9988',
      },
    }));
    let isAdmin = false;
    const runtime = (globalThis as Record<string, any>).HhrConnectionCenterRuntime.create({
      documentRef: document,
      windowRef: window,
      runtimeMessages: messages,
      sendMessage,
      setLiveRegion: (node: Element, message: string) => {
        node.textContent = message;
      },
      connectionInitials: () => 'DP',
      connectionTimeLabel: () => 'vigente',
      operationsBarId: 'hhr-clinical-operations-bar',
      isAdminSession: () => isAdmin,
    });
    const root = document.createElement('div');
    root.dataset.activeModule = 'connection';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.appendChild(root);
    runtime.renderConnectionCenter(root, '141121');

    await vi.waitFor(() =>
      expect(root.querySelector('.hhr-connection-capabilities strong')?.textContent).toBe('Todo conectado')
    );
    expect(root.querySelector('[data-connection-drift]')).toBeNull();
    expect(root.querySelector('.hhr-connection-capabilities')?.classList.contains('is-ready')).toBe(true);
    expect((root.querySelector('.hhr-connection-details') as HTMLDetailsElement)?.open).toBe(false);
    expect((root.querySelector('.hhr-connection-tools') as HTMLElement)?.hidden).toBe(true);
    expect(root.querySelector('.hhr-connection-ficha h3')?.textContent).toBe('Ficha Hospitalizados');

    isAdmin = true;
    root.querySelector<HTMLButtonElement>('.hhr-connection-refresh')?.click();
    await vi.waitFor(() => expect((root.querySelector('.hhr-connection-tools') as HTMLElement)?.hidden).toBe(false));
    runtime.dispose();
  });
});
