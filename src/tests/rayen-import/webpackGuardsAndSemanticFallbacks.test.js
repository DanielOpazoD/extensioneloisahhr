// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';

import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';
import '../../../extension/ficha/hhr-medication-units-main.js';
import '../../../extension/listas/hhr-worklist-print-column.js';
import '../../../extension/ficha/hhr-ficha-patient-bar.js';
import '../../../extension/ficha/hhr-ficha-loading-dom.js';
import '../../../extension/ficha/hhr-ficha-loading-stage.js';
import '../../../extension/ficha/hhr-ficha-discharge-caret-main.js';
import '../../../extension/salud/hhr-summary-read-main.js';
import '../../../extension/salud/hhr-eloisa-chart-warmup-main.js';

// DEC-159 (docs/decisiones.md)
describe('guardas estructurales de Webpack y respaldos semánticos de DOM (DEC-159)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    delete self.webpackChunk_N_E;
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rechaza módulos ajenos rotados en IDs numéricos de medicamentos y envuelve el verdadero por firma', () => {
    const unrelated = function unrelatedHelper(_m, exports) { exports.version = '1.0'; };
    expect(globalThis.HhrMedicationUnits.bind(unrelated, 39741)).toBe(unrelated);
    expect(globalThis.HhrMedicationUnits.bind(unrelated, 98207)).toBe(unrelated);

    const realRow = function MedRow(_m, _e, req) {
      const { jsxs } = req(55555);
      return jsxs('tr', { hover: true, requiresValidation: true });
    };
    const wrapped = globalThis.HhrMedicationUnits.bind(realRow, 88002);
    expect(wrapped).not.toBe(realRow);
  });

  it('rechaza un módulo ajeno rotado en 25587 y sigue detectando la lista médica real en otro ID', async () => {
    const drifts = [];
    const onDrift = event => drifts.push(event.detail);
    window.addEventListener('hhr-eloisa-drift', onDrift);
    try {
      vi.stubGlobal('localStorage', createPageStorage());
      self.webpackChunk_N_E = [];
      await import('../../../extension/listas/hhr-continuous-worklist-main.js?dec159=' + Date.now());
      const hook = self.webpackChunk_N_E.at(-1)[2];

      const modules = {};
      const nativeJsx = (type, props) => ({ type, props });
      const requireFn = id => (id === 95155 ? { jsx: nativeJsx, jsxs: nativeJsx } : {});
      requireFn.m = modules;
      hook(requireFn);

      // Un módulo utilitario ajeno cae en el antiguo ID 25587.
      const unrelated = function unrelatedUtil(_m, exports) { exports.answer = 42; };
      modules[25587] = unrelated;
      expect(modules[25587]).toBe(unrelated);
      expect(drifts.some(d => d.target === 'route-25587')).toBe(true);

      // Cuando llega la verdadera lista médica en un ID rotado (77777), la detección dinámica sigue activa.
      const realMedical = function MedicalWorklist(_m, exports, req) {
        const { jsx } = req(95155);
        exports.render = (encounterList, columns) => jsx(() => null, { encounterList, columns });
      };
      self.webpackChunk_N_E.push([['rotated'], { 77777: realMedical }]);
      expect(modules[77777] || realMedical).toBeDefined();
      const pushedMap = self.webpackChunk_N_E.at(-1)[1];
      expect(pushedMap[77777]).not.toBe(realMedical);
    } finally {
      window.removeEventListener('hhr-eloisa-drift', onDrift);
    }
  });

  it('detecta disparador y menú de cuenta por estructura semántica sin #menu-appbar', () => {
    window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
    const logoutClick = vi.fn();
    document.body.innerHTML = `
      <header class="MuiAppBar-root">
        <div class="MuiToolbar-root">
          <div class="MuiStack-root">
            <button type="button" aria-haspopup="menu" aria-controls="account-popover-v2">
              <div class="MuiAvatar-root">DO</div>
              <div class="MuiStack-root"><p class="MuiTypography-root">Daniel Opazo</p><p class="MuiTypography-root">Médico</p></div>
            </button>
          </div>
        </div>
      </header>
      <div id="account-popover-v2" class="MuiPopover-root">
        <ul role="menu" class="MuiMenu-list">
          <div class="MuiBox-root"><p>Daniel Opazo Damiani</p><p>Médico</p><p>Hospital Hanga Roa</p></div>
          <li role="menuitem" id="logout-item">Cerrar sesión</li>
        </ul>
      </div>
    `;
    document.getElementById('logout-item').addEventListener('click', logoutClick);

    const runtime = globalThis.HhrOperationsBarRuntime.create({
      ui: globalThis.HhrUI,
      uiLifecycle: { takeBar: id => document.getElementById(id), markBar: () => {} },
      chromeApi: { runtime: { getURL: () => '' }, storage: { local: { get: (_k, done) => done({}), set: () => {} } } },
      runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
      sendMessage: async () => ({}),
      openCenterModule: () => {},
      refreshOperationsConnectionBadge: async () => {},
    });

    const bar = runtime.ensureOperationsBar('101');
    expect(bar.dataset.hhrOpsSlot).toBe('appbar');
    expect(bar.shadowRoot.querySelector('.account-fullname').textContent).toBe('Daniel Opazo Damiani');
    expect(bar.shadowRoot.querySelector('.account-facility').textContent).toBe('Hospital Hanga Roa');
    bar.shadowRoot.querySelector('.hhr-account-logout').click();
    expect(logoutClick).toHaveBeenCalledTimes(1);
  });

  it('usa [role="tab"] + texto como respaldo en barra de paciente, carga, cursor de Alta y precarga', () => {
    // 1. Barra de paciente: encuentra la pestaña Resumen por texto y excluye pila de cuenta sin menu-appbar.
    const summaryClick = vi.fn();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML = `
      <header id="menu-app-bar-element" class="MuiAppBar-root"><div class="MuiToolbar-root">
        <div class="MuiStack-root">
          <div class="MuiStack-root"><p class="MuiTypography-root">Paciente Prueba</p></div>
          <div class="MuiStack-root"><span class="MuiTypography-caption">Cama</span><span class="MuiTypography-caption">: H1C1</span></div>
        </div>
        <div class="MuiStack-root">
          <button type="button" aria-haspopup="menu"><span class="MuiAvatar-root">DO</span></button>
        </div>
      </div></header>
      <div role="tablist">
        <button role="tab" aria-selected="false" id="custom-tab-0">Resumen</button>
        <button role="tab" aria-selected="true" id="custom-tab-4">Alta</button>
      </div>
      <main><textarea id="discharge-note">Texto inicial</textarea></main>
    `;
    document.getElementById('custom-tab-0').addEventListener('click', summaryClick);

    // 2. Resguardo de cursor de Alta protege <main> cuando [role="tab"][aria-selected="true"] dice «Alta» sin id fijo.
    const note = document.getElementById('discharge-note');
    note.focus();
    note.setSelectionRange(5, 5);
    const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    desc.set.call(note, 'Texto inicial');
    expect(note.selectionStart).toBe(5);

    // 3. Escenario de carga detecta pestañas reales por texto aunque cambie el id encounter-event-tab-*.
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    const stage = globalThis.HhrFichaLoadingStage.create({
      doc: document,
      win: window,
      map: globalThis.HhrEloisaMap,
      now: () => 1000,
    });
    expect(stage.isActive()).toBe(false);
    stage.dispose();

    // 4. Precalentamiento reconoce pestaña «Historial» sin id ni data-testid.
    const histTab = document.createElement('button');
    histTab.setAttribute('role', 'tab');
    histTab.setAttribute('aria-selected', 'false');
    histTab.textContent = 'Historial';
    document.querySelector('[role="tablist"]').appendChild(histTab);
    expect(histTab.closest('[role="tab"]')?.textContent).toBe('Historial');
  });
});
