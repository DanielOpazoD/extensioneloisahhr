// @vitest-environment jsdom
// Verifies DEC-135: dual compatibility with Eloísa's Next.js 16 Turbopack + MUI 9.4 Grid v2 + DatePicker v9 build.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';

const extPath = rel => path.resolve('extension', rel);
const loadInWindow = rel => {
  const code = readFileSync(extPath(rel), 'utf8');
  window.eval(code);
};

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  vi.restoreAllMocks();
});

describe('DEC-135 — MUI 9 Grid v2, DatePicker v9 e IDs renombrados en ficha', () => {
  function setupFichaGlobals() {
    loadInWindow('contratos/shared-text-dom.js');
    loadInWindow('contratos/eloisa-map.js');
    loadInWindow('ficha/hhr-eloisa-sections.js');
    loadInWindow('ficha/hhr-ficha-marks.js');
    loadInWindow('ficha/hhr-ficha-vital-strip.js');
    loadInWindow('ficha/hhr-ficha-order-details.js');
    loadInWindow('ficha/hhr-ficha-reading-surfaces.js');
    loadInWindow('ficha/hhr-ficha-professional-name.js');
    loadInWindow('ficha/hhr-ficha-reading-labels.js');
    loadInWindow('ficha/hhr-ficha-daily-reports.js');
    loadInWindow('ficha/hhr-ficha-round-map.js');
    loadInWindow('ficha/hhr-ficha-round-layout.js');
    loadInWindow('ficha/hhr-history-date-navigation.js');
    loadInWindow('plantillas/nurse-templates-model.js');
    loadInWindow('plantillas/hhr-nurse-templates-context.js');
  }

  it('reconoce la ronda, oculta el riel superior, pliega reportes DatePicker v9 y diagnostica #vitalSignEntryForm sin .MuiGrid-item', () => {
    setupFichaGlobals();
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    // jsdom has empty rects by default; mock non-zero client rects and bounding box for visible elements.
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 100, height: 20 }]);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 40, top: 40, left: 0, right: 900, bottom: 80, width: 900, height: 40,
    });
    if (!globalThis.CSS) globalThis.CSS = { supports: () => false };
    else if (!globalThis.CSS.supports) globalThis.CSS.supports = () => false;

    document.body.innerHTML = `
      <header>
        <div role="tablist">
          <button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>
          <button role="tab" id="encounter-event-tab-history" aria-selected="false">Historial</button>
        </div>
      </header>
      <main>
        <div class="MuiStack-root">
          <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="rail-wrap">
            <div class="MuiGrid-root MuiGrid-container MuiGrid-direction-xs-row">
              <div class="MuiGrid-root MuiGrid-direction-xs-row"><span class="MuiTypography-caption">Signos vitales</span></div>
              <div class="MuiGrid-root MuiGrid-direction-xs-row"><span class="MuiTypography-caption">Examen físico</span></div>
            </div>
          </div>
          <div class="MuiGrid-root MuiGrid-container MuiGrid-direction-xs-row MuiGrid-spacing-xs-2" id="summary-frame">
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="daily-row">
              <p class="MuiTypography-root MuiTypography-body2">Última actualización: 09-12-2026 10:15 - Dra. Demo</p>
              <div class="MuiStack-root">
                <form class="MuiStack-root">
                  <div class="MuiFormControl-root MuiPickersTextField-root">
                    <label id="r1-label" class="MuiInputLabel-root">Resumen diario del paciente</label>
                    <div class="MuiPickersInputBase-root MuiPickersOutlinedInput-root" role="group">
                      <div class="MuiPickersSectionList-root">
                        <span role="spinbutton" aria-label="Day" tabindex="0">09</span>
                      </div>
                      <input type="text" class="MuiPickersInputBase-input" aria-hidden="true" tabindex="-1" value="09/12/2026">
                    </div>
                  </div>
                  <button type="submit" class="MuiButton-root MuiButton-contained">Imprimir</button>
                </form>
                <div role="separator" class="MuiDivider-root MuiDivider-vertical"></div>
                <button type="button" class="MuiIconButton-root">
                  <svg data-testid="LocalPrintshopRoundedIcon" aria-label="Imprimir"></svg>
                </button>
              </div>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-6" id="note-col">
              <div class="MuiGrid-root MuiGrid-container MuiGrid-direction-xs-row">
                <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="note-cell">
                  <section id="observationEntrySection" class="MuiBox-root">
                    <div id="evolution" class="MuiPaper-root MuiCard-root">
                      <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Evolución</span></div></div>
                      <div class="MuiCardContent-root"><p>Paciente estable.</p></div>
                    </div>
                  </section>
                </div>
              </div>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-md-6" id="handoff-col">
              <section id="shiftChangeEntrySection" class="MuiBox-root">
                <div id="shiftChangeObservation" class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Observaciones de entrega de turno</span></div></div>
                  <div class="MuiCardContent-root"><p>Sin pendientes.</p></div>
                </div>
              </section>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="vitals-col">
              <section id="vitalSignEntryForm" class="MuiBox-root">
                <div id="vitalSignEntryForm" class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Signos vitales</span></div></div>
                  <div class="MuiCardContent-root">
                    <div class="MuiCardContent-root"><p>PA</p><h5>120/78</h5></div>
                  </div>
                </div>
              </section>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="exam-col">
              <section id="physicalExamEntryForm" class="MuiBox-root">
                <div id="physicalExamEntryForm" class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiTypography-root MuiTypography-h6 MuiCardHeader-title">Exámenes Físicos</span></div></div>
                  <div class="MuiCardContent-root"><p>No presenta exámenes físicos registrados</p></div>
                </div>
              </section>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="nurse-exam-col">
              <section id="physicalExamEntryNurseForm" class="MuiBox-root">
                <div id="physicalExamEntryNurseForm" class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiTypography-root MuiTypography-h6 MuiCardHeader-title">Exámenes Físicos Enfermera</span></div></div>
                  <div class="MuiCardContent-root"><p>No presenta exámenes físicos registrados</p></div>
                </div>
              </section>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="alerts-col">
              <section id="alertEntrySection" class="MuiBox-root">
                <div class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Alertas</span></div></div>
                  <div class="MuiCardContent-root"><p>Vigilar glicemia.</p></div>
                </div>
              </section>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="orders-print-row">
              <button type="button" class="MuiIconButton-root">
                <svg aria-label="Imprimir indicaciones"></svg>
              </button>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="meds-col">
              <section id="medicationEntrySection" class="MuiBox-root">
                <div class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Fármacos</span></div></div>
                  <div class="MuiCardContent-root"><table><tbody><tr><td>Paracetamol</td></tr></tbody></table></div>
                </div>
              </section>
            </div>
            <div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12" id="diag-col">
              <section id="diagnosisEntrySection" class="MuiBox-root">
                <div class="MuiPaper-root MuiCard-root">
                  <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Diagnóstico</span></div></div>
                  <div class="MuiCardContent-root">
                    <table>
                      <thead><tr><th></th><th>Diagnóstico</th><th>Estado</th></tr></thead>
                      <tbody><tr><td>*</td><td>Neumonía adquirida</td><td>Confirmado</td></tr></tbody>
                    </table>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </main>
    `;

    expect(document.querySelectorAll('.MuiGrid-item')).toHaveLength(0);

    const main = document.querySelector('main');
    const tabs = document.querySelector('[role="tablist"]');
    const surfaces = globalThis.HhrFichaReadingSurfaces.create();
    const labels = globalThis.HhrFichaReadingLabels.create();
    const round = globalThis.HhrFichaRoundLayout.create();
    const reports = globalThis.HhrFichaDailyReports.create(() => {});
    surfaces.refresh(main, true);
    labels.refresh(main);
    round.refresh(main);
    reports.refresh(main, tabs, '999');

    expect(document.getElementById('summary-frame').getAttribute('data-hhr-round')).toBe('frame');
    expect(document.getElementById('rail-wrap').hasAttribute('data-hhr-round-rail')).toBe(true);
    expect(document.getElementById('diag-col').getAttribute('data-hhr-round')).toBe('diagnosis');
    expect(document.getElementById('vitals-col').getAttribute('data-hhr-round')).toBe('vitals');
    expect(document.getElementById('note-cell').hasAttribute('data-hhr-round-note-cell')).toBe(true);
    expect(document.getElementById('daily-row').getAttribute('data-hhr-round-before')).toBe('daily-form');
    expect(document.getElementById('daily-row').hasAttribute('data-hhr-daily-row-item')).toBe(true);
    expect(document.getElementById('daily-row').getAttribute('data-hhr-daily-report')).toBe('closed');
    expect(document.getElementById('orders-print-row').hasAttribute('data-hhr-orders-report')).toBe(true);
    expect(document.getElementById('orders-print-row').getAttribute('data-hhr-round')).toBe('print');
    const trigger = document.getElementById('hhr-daily-reports');
    const popup = document.getElementById('hhr-daily-reports-menu');
    let open = true;
    popup.matches = selector => selector === ':popover-open' && open;
    popup.hidePopover = vi.fn(() => { open = false; });
    tabs.style.setProperty('--hhr-reports-space', '48px');
    reports.refresh(main, tabs, '999');
    expect(popup.hidePopover).not.toHaveBeenCalled();
    const changed = tabs.cloneNode(true);
    tabs.after(changed);
    reports.refresh(main, changed, '999');
    expect(popup.hidePopover).toHaveBeenCalledOnce();
    expect(tabs.style.getPropertyValue('--hhr-reports-space')).toBe('');
    trigger.remove();
    reports.clear();
    expect(popup.isConnected).toBe(false);
    changed.remove();
    reports.refresh(main, tabs, '999');
    expect(document.getElementById('exam-col').hasAttribute('data-hhr-round-empty')).toBe(true);
    expect(document.getElementById('nurse-exam-col').hasAttribute('data-hhr-round-empty')).toBe(true);

    const exam = document.getElementById('nurse-exam-col');
    const content = exam.querySelector('.MuiCardContent-root');
    const empty = content.innerHTML;
    const rows = '<table><thead><tr><th></th><th>Detalle</th><th>Acciones</th></tr></thead>' +
      '<tbody><tr><td></td><td>Examen de ejemplo</td><td><button>Más</button></td></tr></tbody></table>';
    content.innerHTML = rows;
    document.querySelector('#exam-col .MuiCardContent-root').innerHTML = rows;
    const button = content.querySelector('button');
    surfaces.refresh(main, true);
    round.refresh(main);
    expect(exam.dataset.hhrRound).toBe('nurse-exam');
    expect(exam.hasAttribute('data-hhr-round-empty')).toBe(false);
    expect(document.getElementById('exam-col').dataset.hhrRound).toBe('physical-exam');
    expect(content.querySelector('button')).toBe(button);
    content.innerHTML = empty;
    surfaces.refresh(main, true);
    round.refresh(main);
    expect(exam.hasAttribute('data-hhr-round-empty')).toBe(true);
    expect(main.querySelector('[data-hhr-nurse-exam],[data-hhr-round="nurse-exam"]')).toBeNull();
    expect(document.getElementById('exam-col').dataset.hhrRound).toBe('physical-exam');

    // Catalog alias resolution + nurse template vital reading on renamed #vitalSignEntryForm
    expect(globalThis.HhrEloisaSections.resolveTarget('signos vitales', document)).toBe('vitalSignEntryForm');
    expect(globalThis.HhrEloisaSections.resolveTarget('examen fisico', document)).toBe('physicalExamEntryForm');
    expect(globalThis.HhrNurseTemplatesFields.vitals(document).PA).toBe('120/78');
  });

  it('marca el grid de Historial y sus filtros sin .MuiGrid-item', () => {
    setupFichaGlobals();
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 100, height: 20 }]);
    document.body.innerHTML = `
      <header>
        <div role="tablist" id="tabs">
          <button role="tab" id="encounter-event-tab-history" aria-selected="true">Historial</button>
        </div>
      </header>
      <main>
        <div class="MuiGrid-root MuiGrid-container" id="history-grid">
          <div class="MuiGrid-root MuiGrid-direction-xs-row" id="history-filters">
            <form><div class="MuiFormControl-root"><label class="MuiInputLabel-root">Tipo</label></div></form>
          </div>
          <div class="MuiGrid-root MuiGrid-direction-xs-row" id="history-timeline-item">
            <div class="MuiStack-root" id="history-timeline">
              <div class="MuiBox-root">
                <div class="MuiDivider-root"><span class="MuiChip-root"><span class="MuiChip-label">09-12-2026</span></span></div>
                <div class="MuiCard-root"><div class="MuiCardContent-root"><p>Evolución</p></div></div>
              </div>
            </div>
          </div>
        </div>
      </main>
    `;
    const historyNav = globalThis.HhrHistoryDateNavigation.create();
    historyNav.refresh({
      main: document.querySelector('main'),
      tabList: document.getElementById('tabs'),
      encounterId: '999',
    });
    expect(document.getElementById('history-grid').hasAttribute('data-hhr-history-grid')).toBe(true);
    expect(document.getElementById('history-filters').hasAttribute('data-hhr-history-filters')).toBe(true);
    expect(document.getElementById('history-timeline-item').hasAttribute('data-hhr-history-item')).toBe(true);
    historyNav.dispose();
  });
});

describe('DEC-135 — Soporte Next.js 16 Turbopack en mundo MAIN', () => {
  function bootTurbopackSandbox(pathname = '/dashboard/encounter-list') {
    const sandbox = {
      console,
      setTimeout,
      clearTimeout,
      Promise,
      URL,
      URLSearchParams,
      CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
      location: { pathname, search: '', reload: () => {} },
      document: {
        documentElement: { hasAttribute: () => false },
        scripts: [{ src: 'https://fichamedico.rayensalud.cl/_next/static/chunks/turbopack-0hhsy7z6wk_ee.js' }],
        querySelectorAll: () => [],
      },
      window: { dispatchEvent: () => {}, addEventListener: () => {} },
      localStorage: { getItem: key => (key === 'hhr-ficha-theme-cache-v1' ? 'compact' : null), setItem: () => {} },
      addEventListener: () => {},
    };
    sandbox.globalThis = sandbox;
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    for (const rel of [
      'contratos/shared-text-dom.js',
      'contratos/eloisa-map-main.js',
      'listas/hhr-worklist-print-column.js',
      'listas/hhr-nursing-novelty.js',
      'listas/hhr-nursing-worklist.js',
      'ficha/hhr-medication-units-main.js',
      'listas/hhr-continuous-worklist-main.js',
    ]) {
      vm.runInContext(readFileSync(extPath(rel), 'utf8'), sandbox, { filename: rel });
    }
    return sandbox;
  }

  it('mantiene Array.isArray antes del runtime, intercepta reemplazo { push } y envuelve lista médica en 1 página', () => {
    const sb = bootTurbopackSandbox('/dashboard/encounter-list');
    expect(sb.HhrEloisaBuildId.read()).toBe('0hhsy7z6wk_ee');
    expect(vm.runInContext('Array.isArray(globalThis.TURBOPACK)', sb)).toBe(true);

    // Simulate turbopack-*.js replacing globalThis.TURBOPACK = { push: B } and draining pre-runtime queue.
    const modules = new Map();
    const register = entry => {
      if (!Array.isArray(entry) || entry.length < 3) return;
      let r = 1;
      while (r < entry.length) {
        let o = r + 1;
        while (o < entry.length && typeof entry[o] !== 'function') o += 1;
        for (let k = r; k < o; k += 1) modules.set(entry[k], entry[o]);
        r = o + 1;
      }
    };
    const preQueue = sb.TURBOPACK;
    sb.TURBOPACK = { push: register };
    preQueue.forEach(register);

    const seenRows = [];
    const Table = ({ children, listLenght, columns }) => {
      seenRows.push({ count: children.length, listLenght, colIds: columns.map(c => c.id) });
      return null;
    };
    const cache = {
      843476: { exports: jsxRuntime, namespaceObject: jsxRuntime },
      271645: { exports: React, namespaceObject: React },
      156288: { exports: { default: Table }, namespaceObject: { default: Table } },
    };
    const ctx = {
      m: { id: 144198, exports: {} },
      c: cache,
      M: modules,
      i: id => cache[id]?.namespaceObject,
      r: id => cache[id]?.exports,
    };

    // Push lazy Turbopack worklist chunk AFTER runtime booted.
    const medicalFactory = e => {
      const t = e.i(843476);
      const O = e.i(156288);
      const Inner = ({ encounterList }) => {
        const sliced = encounterList.slice(0, 10);
        const columns = [{ id: 'location', label: 'Ubicación' }, { id: 'patient', label: 'Paciente' }];
        return t.jsx(O.default, { listLenght: encounterList.length, columns, children: sliced });
      };
      e.m.exports = {
        default: items => t.jsx(Inner, { encounterList: items }),
      };
    };
    sb.TURBOPACK.push(['18oivms-3mk6y.js', 144198, medicalFactory]);

    const registered = modules.get(144198);
    expect(registered).not.toBe(medicalFactory);
    registered(ctx, ctx.m, ctx.m.exports);

    // Invoke with 15 encounters; WorklistRows must bypass .slice(0, 10) and keep all 15 rows!
    const fifteen = Array.from({ length: 15 }, (_, idx) => ({ id: idx + 1 }));
    const outerEl = ctx.m.exports.default(fifteen);
    const tableEl = outerEl.type(outerEl.props);
    tableEl.type(tableEl.props);
    expect(seenRows[0].count).toBe(15);
  });

  it('resuelve dependencias de enfermería estructuralmente desde ctx.M en Turbopack y expone table.default', () => {
    const sb = bootTurbopackSandbox('/dashboard/encounter-list-nurse');
    const modules = new Map();
    const cache = {};
    const makeNs = fn => ({ default: fn });

    const TableComp = ({ children, listLenght, columns, setCurrentPage }) => ({ children, listLenght, columns, setCurrentPage });
    const TabComp = function MuiTab(props) { return { role: 'tab', 'aria-selected': props.selected }; };
    const TabsComp = function MuiTabs(props) { return { role: 'tablist', value: props.value }; };
    const useNurseStore = selector => selector({ nurseStationIdQuery: 0, setCurrentPage: () => {} });
    useNurseStore.getState = () => ({ nurseStationIdQuery: 0, setCurrentPage: () => {} });
    const apiRequest = async function req(path) {
      const API_BASE_URL = 'https://fichamedicoback.rayensalud.cl/api';
      return fetch(API_BASE_URL + path, { headers: { Authorization: 't' } });
    };
    const navMod = { useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: () => {} }) };

    // Register all with completely rotated Turbopack IDs (none match Webpack IDs!).
    const factories = {
      843476: () => jsxRuntime,
      271645: () => React,
      618566: () => { const _sig = 'useSearchParams useRouter'; void _sig; return navMod; },
      156288: () => { const _sig = 'listLenght setCurrentPage columns'; void _sig; return makeNs(TableComp); },
      572465: () => { const _sig = '"MuiTab" role:"tab"'; void _sig; return makeNs(TabComp); },
      645244: () => { const _sig = '"MuiTabs" role:"tablist"'; void _sig; return makeNs(TabsComp); },
      148528: () => { const _sig = 'nurseStationIdQuery setCurrentPage'; void _sig; return makeNs(useNurseStore); },
      804500: () => { const _sig = 'API_BASE_URL Authorization fetch'; void _sig; return makeNs(apiRequest); },
    };
    for (const [id, fn] of Object.entries(factories)) modules.set(Number(id), fn);
    // Valid function exports under the former Webpack numbers are unrelated.
    for (const id of [65672,40767]) {
      const unrelated = makeNs(() => null);
      cache[id] = { exports: unrelated, namespaceObject: unrelated };
    }
    cache[843476] = { exports: jsxRuntime, namespaceObject: jsxRuntime };
    cache[271645] = { exports: React, namespaceObject: React };

    const ctx = {
      m: { id: 900001, exports: {} },
      c: cache,
      M: modules,
      i(id) {
        if (!cache[id]) {
          const out = modules.get(Number(id))?.();
          if (!out) throw new Error('missing ' + id);
          cache[id] = { exports: out, namespaceObject: out };
        }
        return cache[id].namespaceObject;
      },
      r(id) { return this.i(id); },
    };

    const adapter = sb.HhrNursingWorklist.create(ctx, () => () => null);
    expect(adapter).not.toBeNull();
    expect(typeof adapter.table.default).toBe('function');
    expect(adapter.table.default).toBe(adapter.table.A);
    expect(String(adapter.tableId)).toBe('156288');
    expect(String(adapter.requestId)).toBe('804500');
  });

  it('envuelve HhrMedicationUnits en factories Turbopack usando ctx.i y ctx.c.namespaceObject', () => {
    const sb = bootTurbopackSandbox('/dashboard/encounter-list/123');
    const rowFactory = e => {
      const t = e.i(843476);
      // Matches classifyFactory('row') via requiresValidation + hover
      e.m.exports = {
        renderRow: () => t.jsxs('tr', {
          hover: true,
          children: [
            t.jsx('td', { children: '0' }),
            t.jsx('td', {
              children: t.jsx('div', {
                children: [t.jsx('span', { variant: 'caption', children: 'Paracetamol 500 mg' })],
              }),
            }),
            t.jsx('td', { children: t.jsx('div', { text: '1 g cada 8 h', requiresValidation: false }) }),
            t.jsx('td', { children: '3' }),
            t.jsx('td', { children: '4' }),
            t.jsx('td', { children: '5' }),
          ],
        }),
      };
    };
    const wrapped = sb.HhrMedicationUnits.bind(rowFactory, 777001, 'row');
    const ctx = {
      m: { id: 777001, exports: {} },
      c: { 271645: { exports: {}, namespaceObject: React } },
      i: id => (id === 843476 ? jsxRuntime : null),
      r: id => (id === 843476 ? jsxRuntime : null),
    };
    wrapped(ctx, ctx.m, ctx.m.exports);
    const rowEl = ctx.m.exports.renderRow();
    const formattedSpan = rowEl.props.children[1].props.children.props.children[0].props.children;
    expect(JSON.stringify(formattedSpan)).toContain('data-hhr-dose-token');
    expect(JSON.stringify(formattedSpan)).toContain('500 mg');
  });
});
