// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/salud/connection-repair-runtime.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/ficha/hhr-ficha-patient-bar.js';
import '../../../extension/ficha/hhr-ficha-summary-density.js';
import '../../../extension/centro/hhr-discharge-actions-runtime.js';

const normalizedText = value =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const makeSvg = (d, testId = '') => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (testId) svg.setAttribute('data-testid', testId);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  return svg;
};

describe('DEC-142: MUI 9 icon recognition without data-testid, focus-or-open page, medical worklist unified indications', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('recognizes Material SVG icons from path signatures even when MUI 9 strips data-testid', () => {
    const kind = globalThis.HhrSharedUtils.materialIconKind;
    expect(kind(makeSvg('M3 17.46v3.04c0 .28.22.5.5.5h3.04'))).toBe('edit');
    expect(kind(makeSvg('M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6z'))).toBe('delete');
    expect(kind(makeSvg('M12 8c1.1 0 2-.9 2-2s-.9-2-2-2'))).toBe('more');
    expect(kind(makeSvg('M18 7V4c0-.55-.45-1-1-1H7c-.55 0-1 .45-1 1v3'))).toBe('print');
    expect(kind(makeSvg('m20.54 5.23-1.39-1.68C18.88 3.21'))).toBe('archive');
    expect(kind(makeSvg('M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10'))).toBe('cancel');
    expect(kind(makeSvg('M20 2H4c-1.1 0-1.99.9-1.99 2L2 22'))).toBe('notes');
    expect(kind(makeSvg('M14 2H6c-1.1 0-1.99.9-1.99 2L4 20'))).toBe('note-add');
    expect(kind(makeSvg('M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4'))).toBe('person');
    expect(kind(makeSvg('M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4'))).toBe('person-add');
    expect(kind(makeSvg('M5 5h6c.55 0 1-.45 1-1s-.45-1-1-1H5'))).toBe('logout');
    expect(kind(makeSvg('M12 5.99 19.53 19H4.47zM2.74 18'))).toBe('warning');
    expect(kind(makeSvg('M18.3 5.71a.996.996 0 0 0-1.41 0L12 10.59'))).toBe('close');
    expect(kind(makeSvg('M9.29 6.71a.996.996 0 0 0 0 1.41L13.17 12'))).toBe('chevron-right');
    // Still honors legacy data-testid when present.
    expect(kind(makeSvg('M0 0', 'ModeEditOutlinedIcon'))).toBe('edit');
  });

  it('detects native DNR warning SVG in patient bar without data-testid or aria-label', () => {
    window.history.replaceState({}, '', '/dashboard/encounter-list/141121');
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML = `
      <header id="menu-app-bar-element" class="MuiAppBar-root">
        <div class="MuiToolbar-root">
          <button type="button" aria-label="menu"><svg></svg></button>
          <div class="MuiStack-root">
            <div class="MuiStack-root">
              <div class="MuiStack-root">
                <svg class="MuiSvgIcon-root"></svg>
                <p class="MuiTypography-root">Paciente Prueba</p>
              </div>
            </div>
            <div class="MuiStack-root" id="dnr-wrap">
              <svg class="MuiSvgIcon-root"><path d="M12 5.99 19.53 19H4.47zM2.74 18"></path></svg>
            </div>
          </div>
        </div>
      </header>
    `;
    globalThis.HhrFichaPatientBar.refresh(true);
    expect(document.getElementById('dnr-wrap')?.hasAttribute('data-hhr-bar-native-dnr')).toBe(true);
  });

  it('focuses an existing matching tab instead of opening duplicates via openOrFocusPage, and creates one when absent', async () => {
    const query = vi.fn(async () => [
      { id: 10, windowId: 2, lastAccessed: 100 },
      { id: 22, windowId: 5, lastAccessed: 500 },
    ]);
    const updateTab = vi.fn(async () => ({}));
    const updateWin = vi.fn(async () => ({}));
    const createTab = vi.fn(async () => ({ id: 99 }));

    const runtime = globalThis.HhrConnectionRepairRuntime.create({
      chromeApi: {
        tabs: { query, update: updateTab, create: createTab },
        windows: { update: updateWin },
      },
      readHealth: vi.fn(),
    });

    const focused = await runtime.openOrFocusPage('camas');
    expect(focused).toEqual({ ok: true, focused: true, tabId: 22 });
    expect(query).toHaveBeenCalledWith({ url: ['https://hospitalizado.rayensalud.cl/*'] });
    expect(updateWin).toHaveBeenCalledWith(5, { focused: true });
    expect(updateTab).toHaveBeenCalledWith(22, { active: true });
    expect(createTab).not.toHaveBeenCalled();

    query.mockResolvedValueOnce([]);
    const created = await runtime.openOrFocusPage('hhr');
    expect(created).toEqual({ ok: true, focused: false, tabId: 99 });
    expect(createTab).toHaveBeenCalledWith({ url: 'https://hhr-hospitalizados.app/', active: true });

    const invalid = await runtime.openOrFocusPage('https://evil.example/');
    expect(invalid).toEqual({ error: 'Página no reconocida.' });
  });

  it('injects Impresión de Indicaciones médicas into the medical worklist print menu too', async () => {
    window.history.replaceState({}, '', '/dashboard/encounter-list');
    document.body.innerHTML = `
      <table><tbody>
        <tr><td class="hhr-worklist-documents" data-hhr-worklist-episode="501"></td></tr>
        <tr><td class="hhr-worklist-documents" data-hhr-worklist-episode="502"></td></tr>
      </tbody></table>
      <div class="MuiModal-root MuiMenu-root MuiModal-hidden" id="discharge-action-button">
        <div class="MuiBackdrop-root"></div>
        <ul role="menu" class="MuiMenu-list">
          <li role="menuitem">Regímenes para servicios de Nutrición</li>
          <li role="menuitem">Entrega de turno</li>
          <li role="menuitem">Lista de Trabajo</li>
        </ul>
      </div>
    `;
    const sendMessage = vi.fn(async msg => {
      if (msg.type === 'RAYEN_HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST') {
        return {
          ok: true,
          batchId: '12345678-1234-1234-1234-123456789012',
          patients: [{ encounterId: '502' }, { encounterId: '501' }],
        };
      }
      return { ok: true, count: 2, skipped: [] };
    });
    const showPageNotice = vi.fn();
    const runtime = globalThis.HhrDischargeActionsRuntime.create({
      documentRef: document,
      windowRef: window,
      cryptoApi: { randomUUID: () => 'req-med' },
      normalizedText,
      resolveEncounterId: value => String(value || '').match(/encounter-list\/(\d+)/)?.[1] || '',
      showPageNotice,
      sendMessage,
      runtimeMessages: {
        EPICRISIS_CORRECTED_PRINT_REQUEST: 'RAYEN_EPICRISIS_CORRECTED_PRINT_REQUEST',
        NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST: 'RAYEN_NURSING_MEDICAL_EPICRISIS_PRINT_REQUEST',
        HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST: 'RAYEN_HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST',
        HOSPITALIZED_INDICATIONS_PRINT_REQUEST: 'RAYEN_HOSPITALIZED_INDICATIONS_PRINT_REQUEST',
      },
    });

    runtime.ensureNursingIndicationsPrintItem(true);
    const item = document.querySelector('[data-hhr-nursing-all-indications="true"]');
    expect(item?.textContent).toBe('Impresión de Indicaciones médicas');
    item.click();

    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({
        type: 'RAYEN_HOSPITALIZED_INDICATIONS_PRINT_REQUEST',
        batchId: '12345678-1234-1234-1234-123456789012',
        encIds: ['501', '502'],
      });
    });
    runtime.dispose();
  });
});
