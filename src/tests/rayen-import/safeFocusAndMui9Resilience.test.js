// @vitest-environment jsdom
// Safe focus on destructive confirmations, skipPrereqs fix, and remaining MUI 9 / Turbopack fallbacks (DEC-153).
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';
import '../../../extension/centro/hhr-center-primitives.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';
import '../../../extension/ficha/hhr-ficha-dialogs.js';

afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.hhrFichaTheme;
  vi.unstubAllGlobals();
});

describe('foco seguro en confirmaciones y resiliencia MUI 9 (DEC-153)', () => {
  it('enfoca Cancelar (y nunca Cerrar sesión) al abrir confirmación de salida', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const header = document.createElement('header');
    header.className = 'MuiAppBar-root';
    header.innerHTML = '<div class="MuiToolbar-root"><div><button aria-controls="menu-appbar">' +
      '<div>P</div><div><span>Profesional Prueba</span><span>Médico</span></div></button></div></div>';
    document.body.append(header);

    const runtime = globalThis.HhrOperationsBarRuntime.create({
      documentRef: document,
      windowRef: window,
      chromeApi: { runtime: { getURL: p => 'chrome-extension://test/' + p }, storage: { local: { get: vi.fn(), set: vi.fn() } } },
      ui: globalThis.HhrUI,
      uiLifecycle: { takeBar: id => document.getElementById(id), markBar: () => {} },
      runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
      sendMessage: vi.fn(async () => ({ available: false })),
      openCenterModule: vi.fn(),
      refreshOperationsConnectionBadge: vi.fn(async () => {}),
    });
    const bar = runtime.ensureOperationsBar('141121');
    const shadow = bar.shadowRoot;
    const logoutBtn = shadow.querySelector('.hhr-ops-logout');
    logoutBtn.click();

    expect(shadow.querySelector('.logout-confirm').hidden).toBe(false);
    expect(shadow.activeElement).toBe(shadow.querySelector('.logout-cancel'));
    runtime.dispose();
  });

  it('requestPageConfirmation enfoca Cancelar por defecto y cierra con Escape', async () => {
    const primitives = globalThis.HhrCenterPrimitives.create({
      documentRef: document,
      windowRef: window,
      normalizedText: globalThis.HhrSharedUtils.plain,
      closeModal: () => {},
      ensureCenterStyles: () => {},
    });
    const pending = primitives.requestPageConfirmation({
      title: 'Cambios sin guardar',
      message: '¿Descartar los datos ingresados?',
      confirmLabel: 'Descartar y continuar',
    });

    const buttons = [...document.querySelectorAll('.hhr-page-notice-actions button')];
    expect(buttons).toHaveLength(2);
    expect(document.activeElement).toBe(buttons[0]);
    expect(buttons[0].textContent).toBe('Cancelar');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await pending).toBe(false);
    expect(document.querySelector('.hhr-page-notice')).toBeNull();
  });

  it('materialIconKind reconoce calendar, clock, person-add, logout y edit sin data-testid', () => {
    const makeSvg = d => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      svg.append(p);
      return svg;
    };
    const { materialIconKind } = globalThis.HhrSharedUtils;
    expect(materialIconKind(makeSvg('M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19'))).toBe('calendar');
    expect(materialIconKind(makeSvg('M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10'))).toBe('clock');
    expect(materialIconKind(makeSvg('M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4'))).toBe('person-add');
    expect(materialIconKind(makeSvg('M17 7l-1.41 1.41L18.17 11H8v2h10.17'))).toBe('logout');
    expect(materialIconKind(makeSvg('M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z'))).toBe('edit');
  });

  it('marca data-hhr-icon-kind en #menu-appbar sin aplicar data-hhr-ficha-menu cuando MUI 9 omite data-testid', () => {
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML =
      '<div id="menu-appbar"><div class="MuiPaper-root MuiMenu-paper"><ul role="menu">' +
      '<li role="menuitem"><svg><path d="M15 12c2.21 0 4-1.79 4-4"/></svg><p>Añadir cuenta</p></li>' +
      '<li role="menuitem"><svg><path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17"/></svg><p>Cerrar sesión</p></li>' +
      '</ul></div></div>';
    globalThis.HhrFichaDialogs.scan();
    const svgs = [...document.querySelectorAll('#menu-appbar [role="menuitem"] > svg')];
    expect(svgs.map(svg => svg.getAttribute('data-hhr-icon-kind'))).toEqual(['person-add', 'logout']);
    expect(document.querySelector('#menu-appbar .MuiMenu-paper').hasAttribute('data-hhr-ficha-menu')).toBe(false);
  });

  it('clinical-checklist-evolution abre el editor encontrando el botón único por trazado SVG sin data-testid', async () => {
    const section = document.createElement('section');
    section.id = 'observationEntrySection';
    section.innerHTML =
      '<div class="MuiCard-root"><div class="MuiCardHeader-root"><span>Evolución</span></div>' +
      '<div class="MuiCardContent-root"><button type="button"><svg><path d="M3 17.25V21h3.75L17.81 9.94"/></svg></button></div></div>';
    document.body.append(section);
    const btn = section.querySelector('button');
    const rect = () => [{ width: 32, height: 32 }];
    section.getClientRects = rect;
    btn.getClientRects = rect;
    const clicked = vi.fn(() => {
      const dlg = document.createElement('div');
      dlg.setAttribute('role', 'dialog');
      dlg.setAttribute('aria-label', 'Nueva evolución');
      dlg.innerHTML = '<textarea></textarea>';
      dlg.getClientRects = rect;
      dlg.querySelector('textarea').getClientRects = rect;
      document.body.append(dlg);
    });
    btn.addEventListener('click', clicked);
    const opened = await globalThis.HhrChecklistEvolution.openEditor(() => true);
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(opened).toBe(true);
  });
});
