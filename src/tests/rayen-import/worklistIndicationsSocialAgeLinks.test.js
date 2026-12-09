// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/clinico/clinical-scales-derivation.js';
import '../../../extension/centro/official-pdf-reading.js';
import '../../../extension/centro/prescription-print.js';
import '../../../extension/documentos/pdf-print.js';
import '../../../extension/salud/hhr-connection-repair-controls.js';
import '../../../extension/salud/hhr-connection-action-model.js';
import '../../../extension/salud/hhr-connection-presentation.js';
import '../../../extension/salud/hhr-connection-center-runtime.js';
import '../../../extension/listas/hhr-worklist-print-column.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/ficha/hhr-ficha-patient-bar.js';
import '../../../extension/centro/hhr-discharge-actions-runtime.js';

const require = createRequire(import.meta.url);
const requiredPdfLib = require('../../../extension/vendor/pdf-lib.min.js');
const PDFLib = requiredPdfLib?.PDFDocument ? requiredPdfLib : globalThis.PDFLib;

const jsx = (type, props, key) => ({ type, props, key: key ?? null });
const normalizedText = value =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

describe('DEC-140: closed-page links, newborn age minutes, Nombre Social hiding & unified nursing indications PDF', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('shows quick-open hyperlinks only for closed/disconnected pages in the account menu and Conexiones modal', async () => {
    const bar = document.createElement('div');
    const root = document.createElement('div');
    root.innerHTML = `
      <button class="hhr-ops-session"><span class="hhr-ops-avatar"></span><span class="session-name"></span></button>
      <span class="hhr-account-conn-dot"></span>
      <span class="hhr-account-conn-status"></span>
      <div class="hhr-account-open-pages" hidden>
        <a data-open-page="ficha" href="https://fichamedico.rayensalud.cl/" target="_blank" rel="noopener noreferrer" hidden>Abrir Ficha</a>
        <a data-open-page="camas" href="https://hospitalizado.rayensalud.cl/" target="_blank" rel="noopener noreferrer" hidden>Abrir Camas</a>
        <a data-open-page="hhr" href="https://hhr-hospitalizados.app/" target="_blank" rel="noopener noreferrer" hidden>Abrir HHR</a>
      </div>
    `;
    bar.__hhrRoot = root;

    const presentation = globalThis.HhrConnectionPresentation;
    const helpers = { connectionInitials: () => 'DO', connectionTimeLabel: () => 'Vigente' };

    presentation.renderBadgeReport(bar, {
      fichaMedico: { status: 'ready', identity: { fullName: 'Dr. Prueba' } },
      gestionCamas: { status: 'missing' },
      hhr: { status: 'missing' },
    }, helpers);

    const openWrap = root.querySelector('.hhr-account-open-pages');
    expect(openWrap.hidden).toBe(false);
    expect(root.querySelector('[data-open-page="ficha"]').hidden).toBe(true);
    expect(root.querySelector('[data-open-page="camas"]').hidden).toBe(false);
    expect(root.querySelector('[data-open-page="hhr"]').hidden).toBe(false);

    presentation.renderBadgeReport(bar, {
      fichaMedico: { status: 'ready', identity: { fullName: 'Dr. Prueba' } },
      gestionCamas: { status: 'ready' },
      hhr: { status: 'ready' },
    }, helpers);
    expect(openWrap.hidden).toBe(true);
    expect(root.querySelector('[data-open-page="camas"]').hidden).toBe(true);
    expect(root.querySelector('[data-open-page="hhr"]').hidden).toBe(true);

    presentation.renderBadgeUnavailable(bar, true);
    expect(openWrap.hidden).toBe(true);

    const messages = {
      EXTENSION_HEALTH_REQUEST: 'EXTENSION_HEALTH_REQUEST',
      CONNECTION_REPAIR_REQUEST: 'CONNECTION_REPAIR_REQUEST',
      GC_CONNECT_REQUEST: 'GC_CONNECT_REQUEST',
      GC_DISCONNECT_REQUEST: 'GC_DISCONNECT_REQUEST',
    };
    const runtime = globalThis.HhrConnectionCenterRuntime.create({
      documentRef: document,
      windowRef: window,
      runtimeMessages: messages,
      sendMessage: vi.fn(async () => ({
        version: '0.48.434',
        fichaMedico: { status: 'ready', reason: 'connected', identity: { fullName: 'Dr. Prueba' } },
        gestionCamas: { status: 'missing', reason: 'session_expired', message: 'Pendiente.' },
        hhr: { status: 'missing', reason: 'tab_closed', message: 'Pestaña cerrada.' },
      })),
      setLiveRegion: (el, text) => { el.textContent = text; },
      connectionInitials: () => 'DP',
      connectionTimeLabel: () => 'Vigente',
      operationsBarId: 'hhr-clinical-operations-bar',
    });
    const modal = document.createElement('div');
    modal.dataset.activeModule = 'connection';
    modal.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.appendChild(modal);
    runtime.renderConnectionCenter(modal, '141121');

    await vi.waitFor(() => {
      const openCamas = modal.querySelector('[data-open-card="camas"]');
      expect(openCamas).toBeTruthy();
      expect(openCamas.hidden).toBe(false);
    });
    expect(modal.querySelector('[data-open-card="ficha"]').hidden).toBe(true);
    expect(modal.querySelector('[data-open-card="camas"]').getAttribute('href')).toBe('https://hospitalizado.rayensalud.cl/');
    expect(modal.querySelector('[data-open-card="hhr"]').hidden).toBe(false);
    expect(modal.querySelector('[data-open-card="hhr"]').getAttribute('href')).toBe('https://hhr-hospitalizados.app/');
    runtime.dispose();
  });

  it('strips newborn minutes from the medical worklist Age column and patient bar fallback', () => {
    const columns = [
      { id: 'location', label: 'Ubicación' },
      { id: 'patient', label: 'Paciente' },
      { id: 'age', label: 'Edad' },
      { id: 'ges', label: 'GES' },
      { id: 'link', label: 'Acciones' },
    ];
    const makeRow = (id, ageText) => jsx('tr', {
      children: [
        jsx('td', { children: ['AMQI', jsx('br', {}), '', jsx('br', {}), 'Neo1'] }),
        jsx('td', {
          children: [
            jsx('a', { href: `/dashboard/encounter-list/${id}`, children: 'RN Prueba' }),
            jsx('span', { children: ['Nombre social: ', 'Apodo'] }),
            jsx('div', { children: [jsx('span', { children: 'Nombre social' }), jsx('span', { children: ': Apodo 2' })] }),
          ],
        }),
        jsx('td', { children: ageText }),
        jsx('td', { children: 'No' }),
        jsx('td', { children: jsx('a', { href: `/dashboard/encounter-list/${id}`, LinkComponent: 'a', children: 'Ver' }) }),
      ],
    }, id);

    const adapted = globalThis.HhrWorklistPrintColumn.adapt(jsx, {
      columns,
      listLenght: 6,
      children: [
        makeRow('101', '5 Horas 37 min.'),
        makeRow('102', '0 Horas 42 min.'),
        makeRow('103', '1 Hora 10 min.'),
        makeRow('104', '42 min.'),
        makeRow('105', '1 d y 5 h'),
        makeRow('106', '64 a'),
      ],
    }, '/dashboard/encounter-list');

    const ages = adapted.children.map(row => row.props.children[2].props.children);
    expect(ages).toEqual(['5 h', '< 1 h', '1 h', '< 1 h', '1 d y 5 h', '64 a']);

    // Verify Nombre social lines are removed from patient cell too.
    const serializedPatient = JSON.stringify(adapted.children[0].props.children[1]);
    expect(serializedPatient).not.toContain('Nombre social');

    // Patient bar fallback without birthDate also strips minutes.
    expect(globalThis.HhrFichaPatientBar.formatAge('5 Horas 37 min.')).toBe('5 h');
    expect(globalThis.HhrFichaPatientBar.formatAge('0 Horas 42 min.')).toBe('< 1 h');
    expect(globalThis.HhrFichaPatientBar.formatAge('0 años, 0 meses, 0 días')).toBe('0 días');
  });

  it('marks the Eloísa MUI 9 Nombre Social stack inside the first header stack for both medical and nursing charts', () => {
    for (const route of ['/dashboard/encounter-list/141121', '/dashboard/encounter-list-nurse/141121']) {
      window.history.replaceState({}, '', route);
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
                <div class="MuiStack-root" id="social-name-stack">
                  <span class="MuiTypography-root MuiTypography-caption">Nombre Social</span>
                  <span class="MuiTypography-root MuiTypography-caption" aria-label="Alias">: Alias</span>
                </div>
              </div>
              <div class="MuiStack-root">
                <div class="MuiStack-root">
                  <span class="MuiTypography-caption">RUN</span>
                  <span class="MuiTypography-caption">: 11.111.111-1</span>
                </div>
              </div>
            </div>
          </div>
        </header>
      `;
      globalThis.HhrFichaPatientBar.refresh(true);
      const socialStack = document.getElementById('social-name-stack');
      expect(socialStack?.hasAttribute('data-hhr-bar-social-name')).toBe(true);
      const nameStack = document.querySelector('p.MuiTypography-root')?.parentElement;
      expect(nameStack?.hasAttribute('data-hhr-bar-social-name')).toBe(false);
    }
  });

  it('formats unified indications PDF filename in Rapa Nui wall time and embeds PDF /Title metadata', async () => {
    // 2026-12-09T23:35:00Z is 09-12-2026 18:35 in Pacific/Easter (UTC-5 in December summer time).
    const filename = globalThis.HhrPrescriptionPrint.buildBatchIndicationsFilename(17, '2026-12-09T23:35:00Z');
    expect(filename).toBe('Indicaciones médicas 09-12-2026 18-35.pdf');

    const source = await PDFLib.PDFDocument.create();
    source.addPage([595, 842]);
    const rawBytes = await source.save();
    const prepared = await globalThis.HhrPdfPrint.preparePdfForBrowserPrint(rawBytes, PDFLib, filename);
    const loaded = await PDFLib.PDFDocument.load(prepared);
    expect(loaded.getTitle()).toBe('Indicaciones médicas 09-12-2026 18-35');
    expect(loaded.catalog.get(PDFLib.PDFName.of('OpenAction'))).toBeTruthy();
  });

  it('adds Impresión de Indicaciones médicas to Gestión de cuidados print menu and prints all hospitalized patients in bed order', async () => {
    window.history.replaceState({}, '', '/dashboard/encounter-list-nurse');
    document.body.innerHTML = `
      <table><tbody>
        <tr><td class="hhr-worklist-documents" data-hhr-worklist-episode="302"></td></tr>
        <tr><td class="hhr-worklist-documents" data-hhr-worklist-episode="301"></td></tr>
      </tbody></table>
      <div class="MuiModal-root MuiMenu-root MuiModal-hidden" id="discharge-action-button">
        <div class="MuiBackdrop-root"></div>
        <ul role="menu" class="MuiMenu-list">
          <li role="menuitem" class="MuiMenuItem-root">Regímenes para servicios de Nutrición</li>
          <li role="menuitem" class="MuiMenuItem-root">Entrega de turno</li>
          <li role="menuitem" class="MuiMenuItem-root">Lista de Trabajo</li>
        </ul>
      </div>
    `;
    const backdropClick = vi.fn();
    document.querySelector('.MuiBackdrop-root').addEventListener('click', backdropClick);

    const sendMessage = vi.fn(async message => {
      if (message.type === 'RAYEN_HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST') {
        return {
          ok: true,
          batchId: '12345678-1234-1234-1234-123456789012',
          patients: [{ encounterId: '301' }, { encounterId: '302' }, { encounterId: '303' }],
        };
      }
      if (message.type === 'RAYEN_HOSPITALIZED_INDICATIONS_PRINT_REQUEST') {
        return { ok: true, count: message.encIds.length, skipped: [] };
      }
      return { ok: true };
    });
    const showPageNotice = vi.fn();
    const runtime = globalThis.HhrDischargeActionsRuntime.create({
      documentRef: document,
      windowRef: window,
      cryptoApi: { randomUUID: () => 'req-1' },
      normalizedText,
      resolveEncounterId: value => String(value || '').match(/encounter-list-nurse\/(\d+)/)?.[1] || '',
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
    expect(item).toBeTruthy();
    expect(item?.textContent).toBe('Impresión de Indicaciones médicas');

    // Calling again does not duplicate the menu item.
    runtime.ensureNursingIndicationsPrintItem(true);
    expect(document.querySelectorAll('[data-hhr-nursing-all-indications="true"]')).toHaveLength(1);

    item.click();
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({
        type: 'RAYEN_HOSPITALIZED_INDICATIONS_PRINT_REQUEST',
        batchId: '12345678-1234-1234-1234-123456789012',
        encIds: ['302', '301', '303'],
      });
    });
    expect(backdropClick).toHaveBeenCalledTimes(1);
    expect(showPageNotice).toHaveBeenCalledWith(
      'PDF unificado de indicaciones médicas listo (3 pacientes).',
      { title: 'Indicaciones médicas' }
    );

    // Turning off theme or leaving route removes the injected item cleanly.
    runtime.ensureNursingIndicationsPrintItem(false);
    expect(document.querySelector('[data-hhr-nursing-all-indications="true"]')).toBeNull();
    runtime.dispose();
  });
});
