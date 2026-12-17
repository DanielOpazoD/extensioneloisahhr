// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/fichamedico/fichamedico-read-resilience.js';
import '../../../extension/salud/hhr-connection-action-model.js';
import '../../../extension/salud/hhr-connection-repair-controls.js';
import '../../../extension/salud/hhr-connection-presentation.js';

describe('DEC-144: Eloísa outage diagnosis (5xx/offline vs session_expired) and save-failure draft protection', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('distinguishes server_unavailable and network_offline from session_expired across resilience, action model, diagnostics and summary', () => {
    const res = globalThis.HhrFichaMedicoReadResilience;
    expect(res.describeSessionStatus({ sessionReady: false, failureReason: 'server_unavailable' }).message)
      .toContain('servidor de Eloísa no responde');
    expect(res.describeSessionStatus({ sessionReady: false, failureReason: 'network_offline' }).message)
      .toContain('Sin conexión a la red local');

    const model = globalThis.HhrConnectionActionModel;
    const serverReport = {
      capabilities: ['clean-connection-repair'],
      fichaMedico: { status: 'stale', reason: 'server_unavailable' },
      gestionCamas: { status: 'ready', reason: 'connected' },
      hhr: { status: 'ready', reason: 'connected' },
    };
    expect(model.sourceLabel(serverReport.fichaMedico)).toBe('Eloísa sin respuesta');
    expect(model.derive(serverReport)).toMatchObject({
      tone: 'offline',
      summary: 'Servidor de Eloísa sin respuesta',
      action: 'refresh',
    });
    expect(globalThis.HhrConnectionPresentation.capabilities(serverReport).summary)
      .toBe('Servidor de Eloísa sin respuesta');
    expect(globalThis.HhrConnectionRepairControls.diagnosticText(serverReport))
      .toContain('esperar la recuperación del servidor de Eloísa');

    const offlineReport = {
      capabilities: ['clean-connection-repair'],
      fichaMedico: { status: 'stale', reason: 'network_offline' },
      gestionCamas: { status: 'ready', reason: 'connected' },
      hhr: { status: 'ready', reason: 'connected' },
    };
    expect(model.sourceLabel(offlineReport.fichaMedico)).toBe('Sin conexión de red');
    expect(model.derive(offlineReport)).toMatchObject({
      tone: 'offline',
      summary: 'Sin conexión de red',
      action: 'refresh',
    });
    expect(globalThis.HhrConnectionPresentation.capabilities(offlineReport).summary)
      .toBe('Sin conexión a red local');
    expect(globalThis.HhrConnectionRepairControls.diagnosticText(offlineReport))
      .toContain('revisar la conexión de red local');
  });

  it.each([true,false])('solo anuncia el respaldo de la interconsulta si fue confirmado (%s)', async confirmed => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/202');
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    const store = {};
    vi.stubGlobal('chrome', {
      runtime: {
        lastError: null,
        sendMessage: (msg, reply) => {
          const key = `${msg.encId}::${msg.scope}`;
          if (msg.action === 'keepContext') {
            if (!confirmed) return reply({ok:false});
            store[key] = msg.fields || { main: { text: msg.text } };
            reply({ ok: true });
          } else if (msg.action === 'forgetContext') {
            delete store[key];
            reply({ ok: true });
          } else {
            reply({ ok: true, draft: null });
          }
        },
      },
    });
    await import('../../../extension/ficha/hhr-dom-observer-hub.js');
    await import('../../../extension/ficha/hhr-ficha-drafts.js');
    const drafts = globalThis.HhrFichaDrafts;

    document.body.innerHTML = `
      <div class="MuiDialog-paper">
        <h2 id="form-dialog-title">Solicitud de interconsulta</h2>
        <hr class="MuiDivider-root">
        <div class="MuiDialogContent-root">
          <div class="MuiFormControl-root">
            <label class="MuiInputLabel-root">Motivo</label>
            <textarea id="ref-text"></textarea>
          </div>
        </div>
        <div class="MuiDialogActions-root"><button type="button" id="save-ref">Guardar</button></div>
      </div>
    `;
    drafts.scan();
    const ta = document.getElementById('ref-text');
    ta.value = 'Evaluación cardiológica ficticia por arritmia.';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('save-ref').click();
    await vi.waitFor(() => expect(store['202::referral']).toBeUndefined());

    // Simulate network drop / save failure while dialog is still on screen.
    window.dispatchEvent(new Event('offline'));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-draft-protected]')).toBeTruthy());
    if (!confirmed) {
      expect(document.querySelector('[data-hhr-draft-protected]').textContent).toContain('No se confirmó el respaldo');
      return;
    }
    await vi.waitFor(() => {
      expect(store['202::referral']?.['referral::motivo']?.text)
        .toBe('Evaluación cardiológica ficticia por arritmia.');
    });
    const notice = document.querySelector('[data-hhr-draft-protected="true"]');
    expect(notice?.textContent).toContain('Tu texto quedó resguardado');
    expect(notice?.querySelector('button')?.textContent).toBe('Copiar texto');
  });
});
