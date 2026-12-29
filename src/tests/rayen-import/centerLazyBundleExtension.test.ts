// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/center-bundle-contract.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-center-primitives.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';

type BundleEntry = {
  files: readonly string[];
  css: readonly string[];
  isLoaded: (scope?: Record<string, unknown>) => boolean;
};

type BundleContract = {
  ALLOWED_ORIGIN: string;
  files: readonly string[];
  bundles: Readonly<Record<string, BundleEntry>>;
  getBundle: (name?: unknown) => BundleEntry | null;
  isLoaded: (scope?: Record<string, unknown>) => boolean;
  isAllowedSenderUrl: (url: unknown) => boolean;
};

type PrimitivesOwner = {
  create: (deps: Record<string, unknown>) => {
    showPageNotice: (msg: string, opts?: Record<string, unknown>) => HTMLElement;
    requestPageConfirmation: (opts: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>;
    attachPatientListFilter: (opts: {
      search: HTMLInputElement;
      list: HTMLElement;
      services: string[];
    }) => () => void;
    setLiveRegion: (el: HTMLElement, text: string, state?: string) => void;
    createFeedbackModal: (opts: { title: string; message: string; error?: boolean }) => void;
  };
};

type OperationsBarOwner = {
  create: (deps: Record<string, unknown>) => {
    ensureOperationsBar: (encId: string) => HTMLElement;
    renderHomeCenter: (root: HTMLElement, encId: string) => void;
  };
};

const contract = () =>
  (globalThis as unknown as { HhrCenterBundleContract: BundleContract }).HhrCenterBundleContract;
const primitivesOwner = () =>
  (globalThis as unknown as { HhrCenterPrimitives: PrimitivesOwner }).HhrCenterPrimitives;
const barOwner = () =>
  (globalThis as unknown as { HhrOperationsBarRuntime: OperationsBarOwner }).HhrOperationsBarRuntime;

describe('Centro HHR lazy bundle, primitives, and operations bar', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('enforces strict Ficha Médico origin on lazy bundle loading and keeps lazy files out of eager manifest', () => {
    const api = contract();
    expect(Object.isFrozen(api)).toBe(true);
    expect(api.isAllowedSenderUrl('https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/123')).toBe(true);
    expect(api.isAllowedSenderUrl('http://fichamedico.rayensalud.cl/dashboard')).toBe(false);
    expect(api.isAllowedSenderUrl('https://fichamedico.rayensalud.cl.evil.example/')).toBe(false);
    expect(api.isAllowedSenderUrl('https://hospitalizado.rayensalud.cl/')).toBe(false);
    expect(api.isAllowedSenderUrl('')).toBe(false);

    expect(api.isLoaded({})).toBe(false);
    expect(
      api.isLoaded({
        HhrClinicalWriteClientRuntime: {},
        HhrConnectionCenterRuntime: {},
        HhrCenterStyles: {},
        HhrCenterShellRuntime: {},
        HhrPrescriptionCenterRuntime: {},
        HhrHospitalizedDocumentsCenterRuntime: {},
        HhrLabCenterRuntime: {},
        HhrAntecedentsCenterRuntime: {},
        HhrRequestForms: {},
        HhrLabViewer: {},
      })
    ).toBe(true);

    const manifest = JSON.parse(readFileSync(path.resolve('extension/manifest.json'), 'utf8')) as {
      content_scripts?: Array<{ matches?: string[]; run_at?: string; js?: string[]; css?: string[] }>;
    };
    const fichaEntry = manifest.content_scripts?.find(
      entry =>
        entry.matches?.includes('https://fichamedico.rayensalud.cl/*') &&
        !entry.world &&
        entry.run_at === 'document_end'
    );
    expect(fichaEntry).toBeDefined();
    const fichaIdle = fichaEntry?.js || [];
    const fichaAllEagerCss = (manifest.content_scripts || [])
      .filter(entry => entry.matches?.includes('https://fichamedico.rayensalud.cl/*'))
      .flatMap(entry => entry.css || []);
    expect(fichaAllEagerCss).toEqual([
      'listas/hhr-worklist-boot.css',
      'ficha/hhr-ficha-tokens.css',
      'ficha/hhr-ficha-loading.css',
      'ficha/hhr-ficha-chrome.css',
      'ficha/hhr-ficha-views.css',
      'ficha/hhr-ficha-notices.css',
    ]);
    expect(Object.keys(api.bundles).sort()).toEqual([
      'care-execution', 'center', 'checklists', 'eloisa-drift', 'exam-request-print', 'ficha-care-plan',
      'ficha-discharge', 'ficha-history', 'ficha-reference', 'ficha-view', 'menu-actions', 'nursing-handoff',
      'reminders', 'templates', 'worklist',
    ]);
    expect(api.getBundle()).toBe(api.bundles.center);
    expect(api.getBundle('eloisa-drift')).toBe(api.bundles['eloisa-drift']);
    expect(api.getBundle('reminders')).toBe(api.bundles.reminders);
    expect(api.getBundle('templates')).toBe(api.bundles.templates);
    expect(api.getBundle('checklists')).toBe(api.bundles.checklists);
    expect(api.getBundle('nursing-handoff')).toBe(api.bundles['nursing-handoff']);
    expect(api.getBundle('worklist')).toBe(api.bundles.worklist);
    expect(api.getBundle('ficha-view')).toBe(api.bundles['ficha-view']);
    expect(api.getBundle('ficha-history')).toBe(api.bundles['ficha-history']);
    expect(api.getBundle('ficha-care-plan')).toBe(api.bundles['ficha-care-plan']);
    expect(api.getBundle('ficha-discharge')).toBe(api.bundles['ficha-discharge']);
    expect(api.getBundle('unknown-bundle')).toBeNull();
    expect(api.getBundle('__proto__')).toBeNull();

    for (const bundle of Object.values(api.bundles)) {
      for (const file of bundle.files) {
        expect(existsSync(path.resolve('extension', file))).toBe(true);
        expect(fichaIdle).not.toContain(file);
      }
      for (const sheet of bundle.css) {
        expect(existsSync(path.resolve('extension', sheet))).toBe(true);
        expect(fichaAllEagerCss).not.toContain(sheet);
      }
    }
    // DEC-101: hojas exclusivas de ficha y presentación de listas salen de manifest.json hacia sus bundles diferidos.
    expect(api.bundles.worklist.css).toEqual(['listas/hhr-nursing-worklist.css', 'listas/hhr-worklist-cudyr.css']);
    expect(api.bundles['ficha-view'].css.slice(0, 2)).toEqual([
      'ficha/hhr-ficha-themes.css',
      'ficha/hhr-ficha-controls.css',
    ]);
    expect(api.bundles.templates.isLoaded({})).toBe(false);
    expect(api.bundles.templates.isLoaded({ HhrNurseTemplatesPicker: {} })).toBe(true);
    expect(api.bundles.checklists.isLoaded({})).toBe(false);
    expect(api.bundles.checklists.isLoaded({ hhrClinicalChecklistDialogInstalled: true })).toBe(true);
    expect(api.bundles['nursing-handoff'].isLoaded({})).toBe(false);
    expect(api.bundles['nursing-handoff'].isLoaded({ __hhrNursingHandoffMounted: true })).toBe(true);
    expect(api.bundles.worklist.isLoaded({})).toBe(false);
    expect(api.bundles.worklist.isLoaded({ HhrNativeWorklistPresentation: {} })).toBe(true);
    // DEC-097: ficha-view ya no incluye los 3 módulos de pestañas secundarias (Historial, Plan de tratamiento, Alta).
    expect(api.bundles['ficha-view'].isLoaded({})).toBe(false);
    expect(api.bundles['ficha-view'].isLoaded({
      HhrNativeFichaPresentation: {},
      HhrFichaInstruments: {},
      HhrFichaDialogs: {},
    })).toBe(false);
    let ready = '';
    const scope = {
      HhrNativeFichaPresentation:{create:vi.fn()}, HhrFichaInstruments:{createPresentation:vi.fn()},
      HhrFichaDialogs:{observeForms:vi.fn()}, HhrFichaLabs:{create:vi.fn()},
      document:{documentElement:{}}, getComputedStyle:()=>({getPropertyValue:()=>ready}),
    };
    expect(api.bundles['ficha-view'].isLoaded(scope)).toBe(false);
    ready = '1';
    expect(api.bundles['ficha-view'].isLoaded(scope)).toBe(true);
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-history-date-navigation.js');
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-ficha-care-plan.js');
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-ficha-discharge.js');
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-ficha-evolution-workspace.js');
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-ficha-prescription-dialog.js');
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-ficha-care-picker.js');
    // DEC-179: drift y recordatorios salen de document_end hacia paquetes diferidos dedicados.
    expect(api.bundles['eloisa-drift'].isLoaded({})).toBe(false);
    expect(api.bundles['eloisa-drift'].isLoaded({ HhrEloisaDriftSkeleton: {} })).toBe(true);
    expect(api.bundles.reminders.isLoaded({})).toBe(false);
    expect(api.bundles.reminders.isLoaded({ HhrFichaReminders: { __lazy: true } })).toBe(false);
    expect(api.bundles.reminders.isLoaded({ HhrFichaReminders: { open: vi.fn() } })).toBe(true);
    expect(api.bundles['ficha-view'].files).not.toContain('ficha/hhr-ficha-surgical-protocol.js');
    expect(api.bundles['ficha-view'].css).not.toContain('ficha/hhr-ficha-surgical-protocol.css');
    expect(api.bundles['ficha-reference'].files.includes('ficha/hhr-ficha-surgical-protocol.js')).toBe(true);
    expect(api.bundles['ficha-reference'].css.includes('ficha/hhr-ficha-surgical-protocol.css')).toBe(true);
    expect(api.bundles['ficha-history'].isLoaded({})).toBe(false);
    expect(api.bundles['ficha-history'].isLoaded({ HhrHistoryDateNavigation: {} })).toBe(true);
    expect(api.bundles['ficha-care-plan'].isLoaded({})).toBe(false);
    expect(api.bundles['ficha-care-plan'].isLoaded({ HhrFichaCarePlan: {} })).toBe(false);
    expect(api.bundles['ficha-care-plan'].isLoaded({ HhrFichaCarePlan: {}, HhrFichaFreePlan: {}, HhrFichaCarePicker: {} })).toBe(true);
    expect(api.bundles['ficha-discharge'].isLoaded({})).toBe(false);
    expect(api.bundles['ficha-discharge'].isLoaded({ HhrFichaDischarge: {} })).toBe(true);
    // DEC-187: menu-actions y care-execution salen de document_end; exam-request-print sale de ficha-view.
    expect(api.bundles['care-execution'].isLoaded({})).toBe(false);
    expect(api.bundles['care-execution'].isLoaded({ HhrCareExecution: { create: vi.fn() } })).toBe(true);
    expect(api.bundles['menu-actions'].isLoaded({})).toBe(false);
    expect(api.bundles['menu-actions'].isLoaded({ HhrDischargeActionsRuntime: { create: vi.fn() } })).toBe(false);
    expect(api.bundles['menu-actions'].isLoaded({
      HhrDischargeActionsRuntime: { create: vi.fn() },
      HhrMedicationActionsRuntime: { create: vi.fn() },
    })).toBe(true);
    expect(api.bundles['exam-request-print'].isLoaded({})).toBe(false);
    expect(api.bundles['exam-request-print'].isLoaded({ HhrExamRequestPrintUi: {}, HhrExamRequestPrint: {} })).toBe(true);
    expect(api.bundles['ficha-view'].files).not.toContain('centro/exam-request-dom.js');
    expect(api.bundles['ficha-view'].files).not.toContain('contenido/content-exam-request-print.js');
  });

  it('renders notices, confirmations, patient filters, and async-styled feedback modals without eager center CSS', async () => {
    expect(() => primitivesOwner().create({})).toThrow(/primitivas del Centro HHR/);

    const ensureCenterStyles = vi.fn(async () => {});
    const primitives = primitivesOwner().create({
      documentRef: document,
      windowRef: window,
      closeModal: () => true,
      ensureCenterStyles,
    });

    primitives.showPageNotice('RUN copiado.', { title: 'Portapapeles', duration: 0 });
    expect(document.getElementById('hhr-clinical-page-notice-styles')).not.toBeNull();
    expect(document.getElementById('hhr-prescription-print-styles')).toBeNull();

    const confirmPromise = primitives.requestPageConfirmation({
      title: 'Confirmar',
      message: '¿Continuar?',
      confirmLabel: 'Sí',
    });
    document.querySelector<HTMLButtonElement>('#hhr-clinical-page-notices button.is-primary')!.click();
    await expect(confirmPromise).resolves.toBe(true);

    const toolbar = document.createElement('div');
    const search = document.createElement('input');
    const list = document.createElement('div');
    list.innerHTML =
      '<div data-search="ana cama 1" data-service="medicina"></div>' +
      '<div data-search="luis cama 2" data-service="cirugia"></div>';
    toolbar.appendChild(search);
    document.body.append(toolbar, list);
    primitives.attachPatientListFilter({ search, list, services: ['Medicina', 'Cirugía'] });
    const select = toolbar.querySelector<HTMLSelectElement>('select.hhr-rx-filter')!;
    select.value = 'cirugia';
    select.dispatchEvent(new Event('change'));
    expect((list.children[0] as HTMLElement).hidden).toBe(true);
    expect((list.children[1] as HTMLElement).hidden).toBe(false);

    primitives.createFeedbackModal({ title: 'Indicaciones', message: 'Descargado' });
    await vi.waitFor(() => {
      expect(document.getElementById('hhr-prescription-print-modal')).not.toBeNull();
    });
    expect(ensureCenterStyles).toHaveBeenCalledTimes(1);
  });

  it('mounts the floating operations bar without injecting modal stylesheets and routes clicks to openCenterModule', () => {
    expect(() => barOwner().create({})).toThrow(/barra de operaciones HHR/);

    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    const openCenterModule = vi.fn();
    const barRuntime = barOwner().create({
      documentRef: document,
      windowRef: window,
      chromeApi: { runtime: { getURL: (asset: string) => `chrome-extension://test/${asset}` } },
      ui: (globalThis as unknown as { HhrUI: unknown }).HhrUI,
      uiLifecycle: {
        takeBar: (id: string) => document.getElementById(id),
        markBar: (node: HTMLElement) => {
          node.dataset.hhrUiInstance = 'test-1';
        },
      },
      runtimeMessages: { EXTENSION_RELEASE_STATUS: 'RAYEN_EXTENSION_RELEASE_STATUS' },
      sendMessage: vi.fn(async () => ({ available: false })),
      openCenterModule,
      refreshOperationsConnectionBadge: vi.fn(async () => {}),
    });

    const bar = barRuntime.ensureOperationsBar('141121');
    expect(document.getElementById('hhr-prescription-print-styles')).toBeNull();
    expect(bar.shadowRoot?.querySelector('.hhr-ops-connection-dot')).not.toBeNull();

    bar.shadowRoot?.querySelector<HTMLButtonElement>('.hhr-ops-antecedents')?.click();
    bar.shadowRoot?.querySelector<HTMLButtonElement>('.hhr-ops-recipes')?.click();
    bar.shadowRoot?.querySelector<HTMLButtonElement>('.hhr-ops-session')?.click();
    expect(openCenterModule).toHaveBeenNthCalledWith(
      1,
      'antecedents',
      '141121',
      bar.shadowRoot?.querySelector('.hhr-ops-antecedents')
    );
    expect(openCenterModule).toHaveBeenNthCalledWith(
      2,
      'recipes',
      '141121',
      bar.shadowRoot?.querySelector('.hhr-ops-recipes')
    );
    expect(openCenterModule).toHaveBeenNthCalledWith(
      3,
      'connection',
      '141121',
      bar.shadowRoot?.querySelector('.hhr-ops-session')
    );

    const modalRoot = document.createElement('div');
    modalRoot.innerHTML = '<main class="hhr-center-main"></main>';
    barRuntime.renderHomeCenter(modalRoot, '141121');
    modalRoot.querySelector<HTMLButtonElement>('.hhr-home-card[data-module="imaging"]')?.click();
    expect(openCenterModule).toHaveBeenLastCalledWith('imaging', '141121', undefined, 'request');
  });

  it('DEC-193 exposes active UI icons without dead chevronsRight glyph in HhrUiStyles', () => {
    const uiStyles = (globalThis as unknown as {
      HhrUiStyles?: { icons?: Record<string, string> };
    }).HhrUiStyles;
    expect(typeof uiStyles?.icons?.center).toBe('string');
    expect(typeof uiStyles?.icons?.recipes).toBe('string');
    expect(typeof uiStyles?.icons?.antecedents).toBe('string');
    expect(uiStyles?.icons?.chevronsRight).toBeUndefined();
  });
});
