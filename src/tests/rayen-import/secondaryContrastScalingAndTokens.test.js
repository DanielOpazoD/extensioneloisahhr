// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';

import '../../../extension/contratos/message-contract.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-center-styles.js';
import '../../../extension/centro/hhr-center-workspace-styles.js';
import '../../../extension/centro/hhr-center-modules-styles.js';
import '../../../extension/centro/hhr-lab-request-styles.js';
import '../../../extension/listas/hhr-worklist-rows.js';
import '../../../extension/listas/hhr-native-worklist-presentation.js';
import '../../../extension/salud/hhr-connection-action-model.js';
import '../../../extension/salud/hhr-connection-presentation.js';
import '../../../extension/salud/health-push-ordering-runtime.js';
import '../../../extension/gestion-camas/gestion-camas-connection-indicator.js';

describe('pulido visual, contraste secundario, escalado, blancos táctiles y forced-colors (DEC-160)', () => {
  let worklistView = null;

  afterEach(() => {
    worklistView?.dispose();
    worklistView = null;
    const host = document.getElementById(globalThis.HhrGestionCamasConnectionIndicator.HOST_ID);
    host?.__hhrDispose?.();
    document.head.replaceChildren();
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('refuerza contraste de pistas OFF, estado guardado, delta en alerta y prefers-reduced-motion en Centro HHR', () => {
    const { roles, barCss } = globalThis.HhrUiStyles;
    expect(barCss).toContain(`.view-toggle-track {`);
    expect(barCss).toMatch(/\.view-toggle-track\s*\{[^}]*background:var\(--hhr-ficha-muted,\s*#666\)/);
    expect(barCss).not.toMatch(/\.view-toggle-track\s*\{[^}]*--hhr-ficha-disabled/);
    expect(barCss).toMatch(/@media\(prefers-reduced-motion:reduce\)\s*\{[^}]*\.brand/);

    globalThis.HhrCenterStyles.ensureCenterStyles(document, globalThis.HhrUiStyles);
    const centerCss = [...document.head.querySelectorAll('style')].map(el => el.textContent).join('\n');
    expect(centerCss).toContain(`.hhr-route-change-state.is-synced { color: ${roles.completeInk}; }`);

    const workspaceCss = globalThis.HhrCenterWorkspaceStyles.css;
    expect(workspaceCss).toMatch(/input\.hhr-switch\s*\{[^}]*border:\s*1px solid var\(--hhr-ink-500\)[^}]*background:\s*var\(--hhr-ink-500\)/);
    expect(workspaceCss).toMatch(/input\.hhr-switch:checked\s*\{[^}]*background:\s*var\(--hhr-teal-700\)/);

    const modulesCss = globalThis.HhrCenterModulesStyles.css;
    expect(modulesCss).toMatch(/\.hhr-lab-value\.is-alert\s+\.hhr-lab-delta\.is-up\s*\{[^}]*background:\s*var\(--hhr-surface\)/);

    const labReqCss = globalThis.HhrLabRequestStyles.css;
    expect(labReqCss).toMatch(/\.hhr-labreq-exam\s*\{[^}]*min-height:\s*var\(--hhr-ficha-control-small,\s*24px\)/);
  });

  it('usa tinta legible en médico sin asignar, blanco de 24 px en novedad y forced-colors en iconos de listas', () => {
    document.body.innerHTML = `<main><div class="MuiBox-root"><div role="tablist"><button role="tab">Pacientes</button></div>
      <div class="MuiPaper-root"><input id="search-encounter-list"></div>
      <div role="tabpanel"><div class="MuiTableContainer-root"><table><tbody>
        <tr><td>Paciente sintético</td></tr>
      </tbody></table></div></div></div></main>`;
    worklistView = globalThis.HhrNativeWorklistPresentation.create();
    worklistView.refresh('/dashboard/encounter-list');

    const sheet = readExtensionAsset('listas/hhr-worklist-presentation.css');
    expect(sheet).toMatch(/select\[data-hhr-doctor-unassigned\]:not\(:hover,:focus\)\s*\{\s*color:var\(--hhr-ficha-muted,\s*#666\)/);
    expect(sheet).not.toMatch(/select\[data-hhr-doctor-unassigned\][^{]*\{\s*color:var\(--hhr-ficha-disabled/);
    expect(sheet).toMatch(/\[data-hhr-patient-novelty\]\s*\{[^}]*width:var\(--hhr-ficha-control-small,\s*24px\);\s*height:var\(--hhr-ficha-control-small,\s*24px\)/);
    expect(sheet).toMatch(/@media \(forced-colors:active\)\s*\{\s*\[data-hhr-menu-icon\]::before\s*\{\s*forced-color-adjust:none;\s*background:CanvasText;/);
  });

  it('migra el indicador de Gestión de Camas a tokens clínicos con punto ámbar y versión legibles', () => {
    const runtime = globalThis.HhrGestionCamasConnectionIndicator.create({
      documentRef: document,
      windowRef: window,
      chromeApi: {
        runtime: {
          sendMessage: vi.fn(async () => ({})),
          getURL: vi.fn(p => `chrome-extension://test/${p}`),
          onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
        },
      },
      runtimeMessages: globalThis.HhrRayenMessageContract.types,
      actionModel: globalThis.HhrConnectionActionModel,
      isUserActivationAllowed: () => true,
    });
    runtime.mount();

    const host = document.getElementById(globalThis.HhrGestionCamasConnectionIndicator.HOST_ID);
    const style = host?.shadowRoot?.querySelector('style')?.textContent || '';
    expect(style).toContain('--stale: var(--hhr-ficha-flag, #b5793f)');
    expect(style).toContain('--action: var(--hhr-ficha-action, #285f59)');
    expect(style).toMatch(/\.version\s*\{[^}]*color:\s*var\(--muted\)[^}]*font-size:\s*var\(--hhr-ficha-text-tag,\s*\.6875rem\)/);
    expect(style).not.toMatch(/#d8a72e|#8a9896|#007c83|9\.5px/);
  });

  it('usa dataset.tone en syslab-login.js sin sobrescribir style.color con literales hex', async () => {
    document.body.innerHTML = `<form id="syslab-login-form">
      <input name="username" value="usuario.prueba">
      <input name="password" value="clave-sintetica">
      <button type="submit">Conectar</button>
      <output role="status"></output>
    </form>`;
    let calls = 0;
    globalThis.chrome = {
      runtime: {
        lastError: null,
        sendMessage: vi.fn((msg, cb) => {
          calls += 1;
          if (msg.type === globalThis.HhrRayenMessageContract.types.SYSLAB_STATUS_REQUEST) {
            cb({ connected: false });
            return;
          }
          cb(calls === 2 ? { connected: false, error: 'Credenciales inválidas' } : { connected: true });
        }),
      },
    };
    await import('../../../extension/syslab/syslab-login.js');
    const form = document.getElementById('syslab-login-form');
    const output = form.querySelector('output');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(output.dataset.tone).toBe('warn'));
    expect(output.style.color).toBe('');

    form.querySelector('input[name="password"]').value = 'clave-valida';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(output.dataset.tone).toBe('ok'));
    expect(output.style.color).toBe('');
  });
});
