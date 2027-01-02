// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';

import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-center-styles.js';
import '../../../extension/centro/hhr-center-workspace-styles.js';
import '../../../extension/centro/hhr-center-modules-styles.js';
import '../../../extension/centro/hhr-center-primitives.js';
import '../../../extension/centro/hhr-document-preview-runtime.js';
import '../../../extension/centro/hhr-center-shell-runtime.js';
import '../../../extension/ficha/hhr-ficha-reminders.js';
import '../../../extension/ficha/hhr-ficha-patient-switcher.js';
import '../../../extension/ficha/hhr-ficha-care-picker.js';
import '../../../extension/listas/hhr-worklist-rows.js';
import '../../../extension/listas/hhr-native-worklist-presentation.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';
import '../../../extension/clinico/clinical-assessment-clock.js';
import '../../../extension/clinico/clinical-checklist-note-format.js';
import '../../../extension/clinico/clinical-checklist-braden-templates.js';
import '../../../extension/clinico/clinical-checklist-braden.js';
import '../../../extension/clinico/clinical-checklist-views.js';

// DEC-158 (docs/decisiones.md)
describe('Escape jerárquico, foco, cierre por ruta y navegación por teclado (DEC-158)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState(null, '', '/');
    delete window.__hhrExamRequestPrintInjected;
    delete globalThis.HhrExamRequestPrintUi;
    globalThis.HhrExamRequestPrint?.dispose?.();
    delete globalThis.HhrExamRequestPrint;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('Escape en la vista previa de Centro HHR vuelve al panel sin cerrar el centro y permite imprimir segunda copia', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Abrir vista previa';
    document.body.appendChild(opener);
    opener.focus();

    const shell = globalThis.HhrCenterShellRuntime.create({
      modalId: 'hhr-prescription-print-modal',
      ensureStyles: () => {},
      closeModal: () => true,
      currentRouteEncounterId: () => '101',
      normalizedText: value => String(value || '').toLowerCase(),
      sendMessage: vi.fn(async () => ({ ok: true })),
      runtimeMessages: { DOCUMENT_PREVIEW_REQUEST: 'PREVIEW_REQ' },
      runClinicalTransition: (_root, fn) => fn(),
      getClinicalGuard: () => ({}),
      trapModalFocus: () => {},
      openPrescriptionCenter: () => {},
      openHospitalizedDocuments: () => {},
      openOperationsCenter: () => {},
      setupCenterPatientContext: () => {},
    });

    const root = shell.prepareCenterModalRoot({
      activeModule: 'recipes',
      encId: '101',
      focusReturnTarget: opener,
    });
    const backTrigger = document.createElement('button');
    backTrigger.textContent = 'Vista previa';
    root.querySelector('.hhr-center-main').appendChild(backTrigger);
    backTrigger.focus();

    let loadCount = 0;
    const sendMessage = vi.fn(async () => ({ ok: true }));
    const library = {
      getDocument: () => ({
        promise: Promise.resolve({
          numPages: 1,
          getPage: async () => ({
            getViewport: () => ({ width: 100, height: 100 }),
            render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
          }),
        }),
        destroy: async () => {},
      }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({}));

    globalThis.HhrDocumentPreviewRuntime.open({
      root,
      title: 'Receta',
      load: async () => ({ jobId: `job-${++loadCount}`, pdfBase64: 'JVBERg==' }),
      loadPdfLibrary: async () => library,
      sendMessage,
      runtimeMessages: { DOCUMENT_PREVIEW_REQUEST: 'PREVIEW_REQ' },
    });

    const printBtn = root.querySelector('[data-preview="print"]');
    await vi.waitFor(() => expect(printBtn.disabled).toBe(false));

    // Primera impresión: el botón vuelve a quedar disponible para una segunda copia.
    printBtn.click();
    await vi.waitFor(() => expect(printBtn.textContent).toBe('Imprimir nuevamente'));
    expect(printBtn.disabled).toBe(false);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'PREVIEW_REQ', jobId: 'job-1', operation: 'print' });

    // Segunda copia: prepara nuevo jobId y vuelve a imprimir.
    printBtn.click();
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith({ type: 'PREVIEW_REQ', jobId: 'job-2', operation: 'print' }));

    // Escape cierra solo la vista previa y restaura foco sin cerrar Centro HHR.
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(root.isConnected).toBe(true);
    expect(root.querySelector('.hhr-document-preview')).toBeNull();
    expect(document.activeElement).toBe(backTrigger);

    // Un segundo Escape sí cierra Centro HHR.
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(root.isConnected).toBe(false);
  });

  it('el modal de órdenes de examen atrapa Tab, cierra con Escape/cambio de ruta, restaura foco y usa tokens', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    document.body.innerHTML = '<div id="wrap"><table id="orders"></table></div>';
    vi.stubGlobal('chrome', { runtime: { id: 'ext', sendMessage: (_m, cb) => cb({ ok: true }) } });
    globalThis.HhrExamRequestPrintUi = {
      resolveEncounterId: href => href.match(/encounter-list\/(\d+)/)?.[1] || '',
      findExamRequestTable: doc => doc.getElementById('orders'),
      collectExamRequests: () => [
        { orderId: '11', group: 'Química', date: '10-12-2026' },
        { orderId: '12', group: 'Hematología', date: '10-12-2026' },
      ],
      validateSelection: ids => ({ valid: ids.length >= 2 && ids.length <= 3, selected: ids, message: '' }),
    };

    await import('../../../extension/contenido/content-exam-request-print.js?dec158=' + Date.now());
    await vi.waitFor(() => expect(document.querySelector('#hhr-exam-request-print-control button')).not.toBeNull());

    const trigger = document.querySelector('#hhr-exam-request-print-control button');
    trigger.focus();
    trigger.click();

    const modal = document.getElementById('hhr-exam-request-print-modal');
    expect(modal).not.toBeNull();
    const firstCheck = modal.querySelector('input[type="checkbox"]');
    const submitBtn = modal.querySelector('.hhr-exam-submit');
    expect(document.activeElement).toBe(firstCheck);

    // Shift+Tab en el primero envuelve al último botón.
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(submitBtn);

    // Escape cierra el modal y restaura foco al botón disparador.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(document.getElementById('hhr-exam-request-print-modal')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Al cambiar de paciente por SPA, se cierra automáticamente.
    trigger.click();
    expect(document.getElementById('hhr-exam-request-print-modal')).not.toBeNull();
    window.history.replaceState(null, '', '/dashboard/encounter-list/202');
    window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
    expect(document.getElementById('hhr-exam-request-print-modal')).toBeNull();

    // Los estilos inyectados leen tokens clínicos y :focus-visible.
    const css = document.getElementById('hhr-exam-request-print-styles')?.textContent || '';
    expect(css).toContain('var(--hhr-ficha-action');
    expect(css).toContain('var(--hhr-ficha-focus');
    expect(css).toContain(':focus-visible');
  });

  it('Recordatorios añade ARIA, flechas en radiogroup, restaura foco y cierra al cambiar de paciente', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    vi.stubGlobal('localStorage', createPageStorage());
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    const trigger = document.createElement('button');
    trigger.textContent = 'Recordatorio';
    document.body.appendChild(trigger);
    trigger.focus();

    vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (_m, cb) => cb({ ok: true, reminders: [] }) } });
    globalThis.HhrFichaReminders?.dispose?.();
    delete globalThis.HhrFichaReminders;
    await import('../../../extension/ficha/hhr-ficha-reminders.js?dec158=' + Math.random());
    const origShowModal = HTMLDialogElement.prototype.showModal;
    const origClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    try {
      const dialog = globalThis.HhrFichaReminders.open();
      expect(dialog.getAttribute('aria-labelledby')).toBe('hhr-reminder-dialog-title');
      expect(dialog.querySelector('input[type="time"]').getAttribute('aria-label')).toBe('Hora del recordatorio');

      const radios = [...dialog.querySelectorAll('[role="radio"]')];
      expect(radios[1].getAttribute('aria-checked')).toBe('true');
      expect(radios[1].tabIndex).toBe(0);
      expect(radios[0].tabIndex).toBe(-1);

      radios[1].focus();
      radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(radios[2]);
      expect(radios[2].getAttribute('aria-checked')).toBe('true');
      expect(radios[2].tabIndex).toBe(0);
      expect(radios[1].tabIndex).toBe(-1);

      // Al cerrar, devuelve foco al disparador.
      dialog.close();
      expect(document.activeElement).toBe(trigger);

      // Si cambia el episodio por SPA, cierra el diálogo automáticamente.
      const dialog2 = globalThis.HhrFichaReminders.open();
      expect(dialog2.isConnected).toBe(true);
      window.history.replaceState(null, '', '/dashboard/encounter-list/102');
      window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      expect(dialog2.isConnected).toBe(false);
    } finally {
      globalThis.HhrFichaReminders?.dispose?.();
      HTMLDialogElement.prototype.showModal = origShowModal;
      HTMLDialogElement.prototype.close = origClose;
    }
  });

  it('el selector de pacientes y el resguardo de cambios sin firmar atrapan Tab', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    document.body.innerHTML = `<header id="menu-app-bar-element" class="MuiAppBar-root"><div class="MuiToolbar-root"><div class="MuiStack-root">
      <div class="MuiStack-root"><div class="MuiStack-root"><svg></svg><div class="MuiStack-root"><p class="MuiTypography-root">Paciente Actual</p></div></div></div>
    </div></div></header>`;

    const switcher = globalThis.HhrFichaPatientSwitcher.create({
      readRoster: async () => ({
        ok: true,
        patients: [
          { encounterId: '101', name: 'Paciente Actual', bed: 'H1C1' },
          { encounterId: '102', name: 'Paciente Dos', bed: 'H1C2' },
        ],
      }),
      navigate: vi.fn(),
    });
    switcher.refresh('101', true);

    document.querySelector('[data-hhr-patient-switch]').click();
    await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-switch-patient]')).toHaveLength(2));
    const popover = document.querySelector('[data-hhr-patient-switcher]');
    const search = popover.querySelector('input');
    const links = [...popover.querySelectorAll('a')];
    expect(document.activeElement).toBe(search);

    const backTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    popover.dispatchEvent(backTab);
    expect(backTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(links[1]);

    // Trampa de Tab en resguardo de firma.
    const snackbar = document.createElement('div');
    snackbar.className = 'MuiSnackbar-root';
    snackbar.innerHTML = '<div class="MuiSnackbarContent-root" role="alert">Tienes cambios pendientes</div>';
    document.body.appendChild(snackbar);
    links[1].click();
    const guard = document.querySelector('[data-hhr-pending-guard]');
    expect(guard).not.toBeNull();
    const review = guard.querySelector('[data-hhr-guard-action="review"]');
    const leave = guard.querySelector('[data-hhr-guard-action="leave"]');
    expect(document.activeElement).toBe(review);

    const fwdTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    guard.dispatchEvent(fwdTab);
    expect(fwdTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(leave);
    switcher.clear();
  });

  it('las pestañas de categoría del selector de cuidados navegan con flechas y tabindex rotativo', () => {
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML = `<div class="MuiDialog-paper" role="dialog">
      <h2 class="MuiDialogTitle-root">Agregar cuidados</h2>
      <form>
        <label class="MuiFormControlLabel-root"><input type="checkbox"><span>Aseo matinal</span></label>
        <label class="MuiFormControlLabel-root"><input type="checkbox"><span>Revisar cama frenada</span></label>
        <label class="MuiFormControlLabel-root"><input type="checkbox"><span>Evaluar dolor</span></label>
        <label class="MuiFormControlLabel-root"><input type="checkbox"><span>Otro</span></label>
      </form>
    </div>`;
    const paper = document.querySelector('.MuiDialog-paper');
    globalThis.HhrFichaCarePicker.syncDialog(paper);

    const visibleTabs = [...paper.querySelectorAll('[role="tab"]')].filter(t => !t.hidden);
    expect(visibleTabs.length).toBeGreaterThanOrEqual(2);
    const active = visibleTabs.find(t => t.getAttribute('aria-selected') === 'true');
    expect(active.getAttribute('tabindex')).toBe('0');
    const second = visibleTabs[(visibleTabs.indexOf(active) + 1) % visibleTabs.length];
    expect(second.getAttribute('tabindex')).toBe('-1');

    active.focus();
    active.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(second.getAttribute('tabindex')).toBe('0');
    expect(active.getAttribute('tabindex')).toBe('-1');
    globalThis.HhrFichaCarePicker.clear();
  });

  it('requestPageConfirmation atrapa Tab y devuelve foco al elemento previo al cerrar', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Continuar';
    document.body.appendChild(trigger);
    trigger.focus();

    const primitives = globalThis.HhrCenterPrimitives.create({
      closeModal: () => true,
      ensureCenterStyles: () => {},
    });
    const pending = primitives.requestPageConfirmation({
      title: 'Confirmar',
      message: '¿Descartar?',
      confirmLabel: 'Descartar',
    });
    const dialog = document.querySelector('.hhr-page-notice[role="dialog"]');
    const [cancel, confirm] = dialog.querySelectorAll('button');
    expect(dialog.getAttribute('aria-label')).toBe('Confirmar');
    expect(confirm.classList.contains('is-destructive')).toBe(true);
    expect(document.activeElement).toBe(cancel);

    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(confirm);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await expect(pending).resolves.toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('clinical-checklist-dialog restaura foco al cerrar y responde a hhr:fichamedico-locationchange', async () => {
    vi.stubGlobal('localStorage', createPageStorage());
    let activeEpisode = '101';
    const origResolve = globalThis.HhrClinicalFormatters.resolveEncounterId;
    globalThis.HhrClinicalFormatters = { ...globalThis.HhrClinicalFormatters, resolveEncounterId: () => activeEpisode };
    const trigger = document.createElement('button');
    trigger.textContent = 'Aplicar Braden';
    document.body.appendChild(trigger);
    trigger.focus();

    delete globalThis.hhrClinicalChecklistDialogInstalled;
    delete globalThis.HhrChecklistDialog;
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'ext-check',
        sendMessage: vi.fn(async () => ({ episode: '101', actor: 'a1', document: '1-9', patientName: 'Prueba' })),
      },
      storage: {
        local: { get: vi.fn(async () => ({ 'hhr-clinical-checklists-enabled': true })) },
        onChanged: { addListener: vi.fn() },
      },
    });
    const origShowModal = HTMLDialogElement.prototype.showModal;
    const origClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    try {
      await import('../../../extension/clinico/clinical-checklist-dialog.js?dec158=' + Date.now());
      await vi.waitFor(() => expect(globalThis.HhrChecklistDialog).toBeDefined());
      await Promise.resolve();
      await Promise.resolve();

      const bradenId = globalThis.HhrBradenTemplates[0].id;
      expect(globalThis.HhrChecklistDialog.openInstrument(bradenId, '101')).toBe('');
      await vi.waitFor(() => expect(document.querySelector('dialog.hhr-checklist-dialog')).not.toBeNull());
      const dlg = document.querySelector('dialog.hhr-checklist-dialog');
      dlg.querySelector('header button').click();
      expect(document.querySelector('dialog.hhr-checklist-dialog')).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Reabrir y cambiar episodio vía SPA cierra el diálogo.
      expect(globalThis.HhrChecklistDialog.openInstrument(bradenId, '101')).toBe('');
      await vi.waitFor(() => expect(document.querySelector('dialog.hhr-checklist-dialog')).not.toBeNull());
      activeEpisode = '202';
      window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      expect(document.querySelector('dialog.hhr-checklist-dialog')).toBeNull();
    } finally {
      globalThis.HhrClinicalFormatters = { ...globalThis.HhrClinicalFormatters, resolveEncounterId: origResolve };
      HTMLDialogElement.prototype.showModal = origShowModal;
      HTMLDialogElement.prototype.close = origClose;
    }
  });

  it('clinical-checklist-dialog retira la instancia previa al recargarse y nunca duplica «Escalas HHR» en Evolución (DEC-189)', async () => {
    const origResolve = globalThis.HhrClinicalFormatters.resolveEncounterId;
    globalThis.HhrClinicalFormatters = { ...globalThis.HhrClinicalFormatters, resolveEncounterId: () => '101' };
    const removeListener = vi.fn();
    vi.stubGlobal('chrome', {
      runtime: { id: 'ext-check', sendMessage: vi.fn(async () => ({})) },
      storage: {
        local: { get: vi.fn(async () => ({ 'hhr-clinical-checklists-enabled': true })) },
        onChanged: { addListener: vi.fn(), removeListener },
      },
    });
    const mountEvolutionDialog = () => {
      document.body.innerHTML =
        '<div class="MuiDialog-root"><div class="MuiDialog-paper" role="dialog" aria-labelledby="ev-title">' +
        '<h2 class="MuiDialogTitle-root" id="ev-title">Evolución</h2>' +
        '<div class="MuiDialogContent-root"><div class="MuiFormControl-root">' +
        '<div class="hhr-writing-actions">' +
        '<span class="hhr-checklist-launcher" data-hhr-checklist="stale-world"><button class="hhr-checklist-trigger">Escalas HHR</button></span>' +
        '<button type="button" class="hhr-writing-scales">Activar escalas</button>' +
        '</div><textarea></textarea></div></div></div></div>';
      for (const el of document.querySelectorAll('.MuiDialog-paper, .hhr-writing-actions, textarea')) {
        el.getClientRects = () => [{ width: 320, height: 120 }];
      }
    };
    try {
      // Primera instancia (mundo aislado 1).
      delete globalThis.hhrClinicalChecklistDialogInstalled;
      delete globalThis.HhrChecklistDialog;
      await import('../../../extension/clinico/clinical-checklist-dialog.js?owner1=' + Date.now());
      await Promise.resolve();
      await Promise.resolve();
      mountEvolutionDialog();
      window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      expect(document.querySelectorAll('.hhr-writing-actions .hhr-checklist-launcher')).toHaveLength(1);
      const firstToken = document.documentElement.dataset.hhrChecklistOwner;
      expect(firstToken).toBeTruthy();

      // Segunda instancia tras recargar la extensión (mundo aislado 2) en la misma pestaña abierta.
      removeListener.mockClear();
      delete globalThis.hhrClinicalChecklistDialogInstalled;
      delete globalThis.HhrChecklistDialog;
      await import('../../../extension/clinico/clinical-checklist-dialog.js?owner2=' + (Date.now() + 1));
      await Promise.resolve();
      await Promise.resolve();
      expect(document.documentElement.dataset.hhrChecklistOwner).not.toBe(firstToken);
      expect(removeListener).toHaveBeenCalledTimes(1);

      // Reabrir el modal de Evolución con un launcher huérfano: solo queda exactamente 1 «Escalas HHR».
      mountEvolutionDialog();
      window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      expect(document.querySelectorAll('.hhr-writing-actions .hhr-checklist-launcher')).toHaveLength(1);
      expect(document.querySelectorAll('.hhr-checklist-trigger')).toHaveLength(1);
    } finally {
      globalThis.HhrClinicalFormatters = { ...globalThis.HhrClinicalFormatters, resolveEncounterId: origResolve };
    }
  });

  it('mantiene anillos :focus-visible en Centro HHR, barra de cuenta y listas', () => {
    globalThis.HhrCenterStyles.ensureCenterStyles(document, globalThis.HhrUI);
    const centerCss = document.getElementById('hhr-prescription-print-styles')?.textContent || '';
    expect(globalThis.HhrCenterWorkspaceStyles.css).toMatch(/\.hhr-setting-row select:focus-visible/);
    expect(centerCss).toMatch(/\.hhr-patientbar-option:focus-visible[^}]*outline:\s*2px solid/);
    expect(globalThis.HhrCenterModulesStyles.css).toMatch(/\.hhr-lab-comparison-search:focus-visible/);
    expect(globalThis.HhrUiStyles.barCss).toMatch(/\.account-open-link:focus-visible/);
  });
});
