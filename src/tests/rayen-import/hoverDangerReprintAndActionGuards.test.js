// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/salud/runtime-loader.js';
import '../../../extension/centro/hhr-center-modules-styles.js';
import '../../../extension/clinico/clinical-batch-print-runtime.js';
import '../../../extension/centro/hhr-hospitalized-documents-center.js';
import '../../../extension/ficha/hhr-ficha-free-plan-presets.js';
import '../../../extension/ficha/hhr-ficha-free-plan-bar.js';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/hhr-nurse-templates-tokens.js';
import '../../../extension/plantillas/nurse-templates-clinical.js';
import '../../../extension/plantillas/hhr-nurse-templates-fields.js';
import '../../../extension/plantillas/hhr-nurse-templates-confirm.js';
import '../../../extension/plantillas/hhr-nurse-templates-insert.js';
import '../../../extension/plantillas/hhr-nurse-templates-styles.js';
import '../../../extension/plantillas/hhr-nurse-templates-manager.js';
import '../../../extension/ficha/hhr-ficha-patient-switcher.js';
import '../../../extension/centro/hhr-lab-request-patient.js';
import '../../../extension/centro/hhr-imaging-request-view.js';
import '../../../extension/centro/hhr-imaging-center.js';
import '../../../extension/ficha/hhr-ficha-reminders.js';

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

// DEC-157 (docs/decisiones.md)
describe('contraste en hover/peligro, reimpresión de indicaciones y guardas de doble clic (DEC-157)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState(null, '', '/');
    delete globalThis.HhrReadRecovery;
    delete globalThis.HhrNurseTemplatesChannel;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mantiene estilo rojo estable en hover sobre el filtro activo Solo alterados', () => {
    expect(globalThis.HhrCenterModulesStyles.css).toMatch(
      /\.hhr-lab-filter-toggle\[aria-pressed="true"\]:hover:not\(:disabled\)[^}]*--hhr-red-600/
    );
  });

  it('purga lotes de indicaciones vencidos o excedentes y mantiene vivo el lote para reimprimir', async () => {
    const stored = Object.fromEntries(Array.from({ length: 27 }, (_, index) => [
      `hhr-indications-batch-${index}`,
      index === 0
        ? { allowedEncounterIds: ['901'], createdAt: 100 }
        : { allowedEncounterIds: ['901'], createdAt: 1_900_000 + index, lastUsedAt: 1_900_000 + index },
    ]));
    const remove = vi.fn(async () => undefined);
    const runtime = globalThis.HhrClinicalBatchPrintRuntime.create({
      chrome: { storage: { session: { get: vi.fn(async () => stored), set: vi.fn(async () => undefined), remove } } },
      crypto: { randomUUID: () => '12345678-1234-1234-1234-123456789012' },
      getFichaFetchInfo: vi.fn(async () => ({ info: {} })),
      fetchActiveHospitalizedPatients: vi.fn(async () => ({ patients: [{ encounterId: '901' }] })),
      handleSnapshotRequest: vi.fn(async () => ({ snapshot: null })),
      mapWithConcurrency: async (items, _limit, worker) => Promise.all(items.map(worker)),
      fetchPrescriptionEvents: vi.fn(async () => ({ events: [] })),
      fetchBradenHistoryEvents: vi.fn(async () => ({ events: [] })),
      fetchEvaluationForms: vi.fn(async () => ({ forms: [] })),
      fetchNutritionOrderEntry: vi.fn(async () => ({})),
      verifySelectedEncountersStillHospitalized: vi.fn(async () => ({ ok: true })),
      fichaSessionCacheKey: () => 'session',
      createCompletePrescriptionPdf: vi.fn(async () => ({ buffer: new Uint8Array([1]) })),
      fetchIndicationsReportBuffer: vi.fn(async () => ({ buffer: new Uint8Array([1]) })),
      openPdfPrintDialog: vi.fn(async () => ({ ok: true })),
      extensionRuntime: { ensurePdf: vi.fn() },
      pdfPrint: { mergePdfBuffers: vi.fn(async () => new Uint8Array([1])) },
      prescriptionPrint: {
        activeHospitalizedEncounters: () => [],
        deriveLatestBraden: () => null,
        deriveLatestNutritionOrder: () => null,
        applyProfessionalValidationDates: v => v,
        deriveProfessionalPrescriptionGroups: () => [],
        buildHospitalizedPrescriptionSummary: () => ({}),
        isPrescriptionBatchSessionValid: () => true,
        buildBatchPrescriptionFilename: () => 'recetas.pdf',
        buildBatchIndicationsFilename: () => 'indicaciones.pdf',
        buildRegimenFilename: () => 'regimen.pdf',
      },
      prescriptionPdf: { generateIntegratedRegimenPdf: vi.fn(async () => new Uint8Array([1])) },
      now: () => 2_000_000,
    });

    await runtime.sweepIndicationsBatches(2_000_000);
    expect(remove).toHaveBeenCalledWith([
      'hhr-indications-batch-0',
      'hhr-indications-batch-2',
      'hhr-indications-batch-1',
    ]);
  });

  it('conserva la lista de pacientes al fallar la impresión de Indicaciones y renueva lote vencido al reintentar', async () => {
    const root = document.createElement('div');
    root.innerHTML = '<main class="hhr-center-main"></main>';
    root.__hhrDismiss = vi.fn();
    document.body.appendChild(root);

    let optionsCount = 0;
    let printCount = 0;
    const sendMessage = vi.fn(async msg => {
      if (msg.type === 'OPTIONS') {
        optionsCount += 1;
        return {
          ok: true,
          batchId: `batch-${optionsCount}`,
          patients: [{ encounterId: '901', name: 'Paciente Uno', bed: 'H1C1', room: 'H1', service: 'Medicina', isCurrent: true }],
        };
      }
      if (msg.type === 'PRINT') {
        printCount += 1;
        if (printCount === 1) return { error: 'La selección de pacientes expiró. Actualiza la lista y vuelve a intentarlo.' };
        return { ok: true, count: 1, skipped: [] };
      }
      return { ok: true };
    });

    const center = globalThis.HhrHospitalizedDocumentsCenterRuntime.create({
      helper: { formatPatientMeta: () => 'H1C1' },
      runtimeMessages: {
        HOSPITALIZED_INDICATIONS_OPTIONS_REQUEST: 'OPTIONS',
        HOSPITALIZED_INDICATIONS_PRINT_REQUEST: 'PRINT',
      },
      prepareCenterModalRoot: () => root,
      runClinicalTransition: (_root, fn) => fn(),
      normalizedText: value => String(value || '').toLowerCase(),
      sendMessage,
      setLiveRegion: (node, text, state = '') => { node.textContent = text; node.dataset.state = state; },
      attachPatientListFilter: () => {},
      openPrescriptionCenter: () => {},
    });

    center.open('indications', '901', root);
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-rx-patient input')).toHaveLength(1));

    const submit = root.querySelector('.hhr-rx-submit');
    submit.click();
    await vi.waitFor(() => expect(root.querySelector('.hhr-rx-error.hhr-rx-print-feedback')?.textContent).toContain('expiró'));
    // La lista y casillas siguen intactas tras el error.
    expect(root.querySelectorAll('.hhr-rx-patient input')).toHaveLength(1);
    expect(submit.textContent).toBe('Reintentar impresión');

    // Al reintentar tras expiración, renueva el lote y completa la impresión con el nuevo batchId.
    submit.click();
    await vi.waitFor(() => expect(root.querySelector('.hhr-rx-status.hhr-rx-print-feedback')?.textContent).toContain('PDF abierto con indicaciones'));
    expect(optionsCount).toBe(2);
    expect(sendMessage).toHaveBeenLastCalledWith({ type: 'PRINT', batchId: 'batch-2', encIds: ['901'] });
  });

  it('bloquea doble clic en Guardar de Planificación libre mientras la escritura está en curso', async () => {
    const saveReply = deferred();
    const sent = [];
    vi.stubGlobal('chrome', {
      runtime: {
        lastError: null,
        sendMessage: (message, cb) => {
          sent.push(message);
          if (message.action === 'freePlanList') { cb({ ok: true, items: [], linked: true }); return; }
          if (message.action === 'freePlanSave') { void saveReply.promise.then(cb); return; }
          cb({ ok: true });
        },
      },
      storage: { local: { get: async () => ({}), set: async () => {} } },
    });
    const paper = document.createElement('div');
    paper.innerHTML = '<h2>Planificación libre</h2><div class="MuiDialogContent-root"></div>';
    document.body.appendChild(paper);
    const created = globalThis.HhrFichaFreePlanBar.createBar(paper, {
      BAR_ATTR: 'data-hhr-free-plan-bar',
      MAX_DAYS: 30,
      parseTimesList: () => ({ times: [{ hhmm: '08:00' }], invalid: [] }),
      buildSchedule: () => ({ slots: [{ date: '2026-12-10', hhmm: '08:00' }] }),
      readStartDateFromDialog: () => '2026-12-10',
      fillFreePlanDialog: async () => ({ ok: true, filled: 1, requested: 1 }),
    });
    paper.appendChild(created.element);
    const bar = created.element;
    const times = bar.querySelector('[data-hhr-free-plan-input="times"]');
    times.value = '08:00';
    times.dispatchEvent(new Event('input', { bubbles: true }));
    const saveBtn = bar.querySelector('[data-hhr-free-plan-action="save-preset"]');
    saveBtn.click();
    saveBtn.click();
    expect(saveBtn.disabled).toBe(true);
    expect(sent.filter(m => m.action === 'freePlanSave')).toHaveLength(1);
    saveReply.resolve({ ok: true, items: [{ id: 'p1', name: 'Esquema', days: 5, times: ['08:00'], observation: '', skipPast: true }], linked: true });
    await vi.waitFor(() => expect(saveBtn.disabled).toBe(false));
    created.abort();
  });

  it('evita doble guardado y pide confirmación al descartar cambios sin guardar en Mis plantillas', async () => {
    const saveReply = deferred();
    const calls = [];
    globalThis.HhrNurseTemplatesChannel = {
      ask: (action, extra) => {
        calls.push({ action, extra });
        if (action === 'status' || action === 'list') {
          return Promise.resolve({
            linked: false,
            items: [{ id: 't1', title: 'Ingreso', body: 'Texto original' }],
          });
        }
        if (action === 'save') return saveReply.promise;
        return Promise.resolve({ linked: false, items: [] });
      },
    };
    const origShowModal = HTMLDialogElement.prototype.showModal;
    const origClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    try {
      const api = globalThis.HhrNurseTemplatesManager.open({});
      const host = document.querySelector('[data-hhr-templates-ui="manager"]');
      const shadow = host.shadowRoot;
      await vi.waitFor(() => expect(shadow.querySelectorAll('.templates button')).toHaveLength(1));

      // Seleccionar plantilla limpia no pide confirmación.
      shadow.querySelector('.templates button').click();
      await vi.waitFor(() => expect(shadow.querySelector('[name="title"]').value).toBe('Ingreso'));
      expect(shadow.querySelector('dialog.confirm')).toBeNull();

      // Editar y pulsar + Nueva plantilla pide confirmación de descarte.
      shadow.querySelector('[name="title"]').value = 'Ingreso editado';
      shadow.querySelector('.new').click();
      await vi.waitFor(() => expect(shadow.querySelector('dialog.confirm')).not.toBeNull());
      shadow.querySelector('dialog.confirm .confirm-back').click();
      await vi.waitFor(() => expect(shadow.querySelector('dialog.confirm')).toBeNull());
      expect(shadow.querySelector('[name="title"]').value).toBe('Ingreso editado');

      // Guardar bloquea doble clic mientras está en vuelo.
      const saveBtn = shadow.querySelector('.save');
      saveBtn.click();
      saveBtn.click();
      expect(saveBtn.disabled).toBe(true);
      expect(calls.filter(c => c.action === 'save')).toHaveLength(1);
      saveReply.resolve({
        saved: 't1',
        linked: false,
        items: [{ id: 't1', title: 'Ingreso editado', body: 'Texto original' }],
      });
      await vi.waitFor(() => expect(saveBtn.disabled).toBe(false));
      api.close();
    } finally {
      HTMLDialogElement.prototype.showModal = origShowModal;
      HTMLDialogElement.prototype.close = origClose;
    }
  });

  it('evita recargar al clicar paciente actual y muestra aviso con Reintentar si falla ‹ / ›', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    document.body.innerHTML = `<header id="menu-app-bar-element" class="MuiAppBar-root"><div class="MuiToolbar-root"><div class="MuiStack-root">
      <div class="MuiStack-root"><div class="MuiStack-root"><svg></svg><div class="MuiStack-root"><p class="MuiTypography-root">Paciente Actual</p></div></div></div>
    </div></div></header>`;

    let shouldFail = false;
    const navigate = vi.fn();
    const readRoster = vi.fn(async () => (
      shouldFail
        ? { error: 'Error temporal del censo.' }
        : { ok: true, patients: [{ encounterId: '101', name: 'Paciente Actual', bed: 'H1C1' }, { encounterId: '102', name: 'Segundo', bed: 'H1C2' }] }
    ));
    const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster, navigate });
    switcher.refresh('101', true);

    // Clic en el paciente actual previene navegación y cierra el selector.
    document.querySelector('[data-hhr-patient-switch]').click();
    await vi.waitFor(() => expect(document.querySelector('[aria-current="page"]')).not.toBeNull());
    const currentLink = document.querySelector('[aria-current="page"]');
    const clickEv = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    currentLink.dispatchEvent(clickEv);
    expect(clickEv.defaultPrevented).toBe(true);
    expect(document.querySelector('[data-hhr-patient-switcher]')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    // Si falla leer el censo al usar el atajo, muestra el popover con aviso y Reintentar.
    switcher.clear();
    shouldFail = true;
    const switcher2 = globalThis.HhrFichaPatientSwitcher.create({ readRoster, navigate });
    switcher2.refresh('101', true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', shiftKey:true, altKey:true, bubbles:true }));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-switch-retry]')).not.toBeNull());
    expect(document.querySelector('.hhr-switch-status').textContent).toContain('Error temporal del censo.');
    switcher2.clear();
  });

  it('al reconectar tras error de impresión en Imagenología avisa que ya puede imprimir sin auto-imprimir', async () => {
    const root = document.createElement('div');
    root.dataset.activeModule = 'imaging';
    root.dataset.selectedEncounterId = '141121';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.appendChild(root);

    let capturedRetry = null;
    globalThis.HhrReadRecovery = { attach: ({ retry }) => { capturedRetry = retry; } };
    const fetchPatientHeaderView = vi.fn(async () => ({ patient: { name: 'Ana Riroroko' }, view: { name: 'Ana Riroroko' } }));
    const sendMessage = vi.fn(async () => ({ error: 'Sesión vencida (HTTP 401)' }));

    const runtime = globalThis.HhrImagingCenterRuntime.create({
      requestForms: {
        buildPatientView: p => ({ name: p.name || '' }),
        IMAGING_DOCUMENTS: {
          solicitud: { id: 'solicitud', title: 'Solicitud', image: 'x.png', aspectRatio: '1 / 1.4', overlays: () => [] },
          encuesta: { id: 'encuesta', title: 'Encuesta', image: 'y.png', aspectRatio: '1 / 1.4', overlays: () => [] },
          consentimiento: { id: 'consentimiento', title: 'Consentimiento', image: 'z.png', aspectRatio: '1 / 1.4', overlays: () => [] },
        },
      },
      runtimeMessages: { IMAGING_FORM_PRINT_REQUEST: 'IMAGING_PRINT', LOCAL_IMAGING_FORM_PRINT_REQUEST: 'LOCAL_PRINT' },
      sendMessage,
      setLiveRegion: (el, text) => { el.textContent = text; },
      fetchPatientHeaderView,
    });

    runtime.renderImagingCenter(root, '141121');
    await vi.waitFor(() => expect(root.querySelector('.hhr-imaging-print').disabled).toBe(false));
    root.querySelector('.hhr-imaging-print').click();
    await vi.waitFor(() => expect(capturedRetry).toBeTypeOf('function'));
    expect(fetchPatientHeaderView).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);

    await capturedRetry();
    expect(fetchPatientHeaderView).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.hhr-imaging-feedback').textContent).toBe('Conexión restablecida. Puedes imprimir.');
  });

  it('muestra error en recordatorios cuando falla Quitar y bloquea doble envío mientras está en vuelo', async () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    const doneReply = deferred();
    const calls = [];
    vi.stubGlobal('chrome', {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          calls.push(msg);
          if (msg.action === 'allReminders') {
            cb({ ok: true, reminders: [{ id: 'r1', encId: '101', bed: 'H1C1', text: 'Potasio', at: Date.now() + 3600e3, path: '/dashboard/encounter-list/101' }] });
            return;
          }
          if (msg.action === 'done') { void doneReply.promise.then(cb); return; }
          cb({ ok: true, reminders: [] });
        },
      },
    });
    const origShowModal = HTMLDialogElement.prototype.showModal;
    const origClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    try {
      const dialog = globalThis.HhrFichaReminders.open();
      await vi.waitFor(() => expect(dialog.querySelectorAll('.hhr-reminder-list li button')).toHaveLength(1));
      const doneBtn = dialog.querySelector('.hhr-reminder-list li button');
      doneBtn.click();
      doneBtn.click();
      expect(doneBtn.disabled).toBe(true);
      expect(calls.filter(c => c.action === 'done')).toHaveLength(1);
      doneReply.resolve({ ok: false, error: 'Sin conexión al almacenamiento.' });
      await vi.waitFor(() => expect(dialog.querySelector('.hhr-reminder-status').textContent).toBe('Sin conexión al almacenamiento.'));
      expect(doneBtn.disabled).toBe(false);
      dialog.close();
    } finally {
      HTMLDialogElement.prototype.showModal = origShowModal;
      HTMLDialogElement.prototype.close = origClose;
    }
  });
});
