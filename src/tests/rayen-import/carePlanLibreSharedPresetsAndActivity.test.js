// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-free-plan-presets.js';
import '../../../extension/ficha/hhr-ficha-free-plan-bar.js';
import '../../../extension/ficha/hhr-ficha-free-plan.js';
import '../../../extension/ficha/hhr-ficha-care-plan-ronda.js';
import '../../../extension/ficha/hhr-ficha-care-plan.js';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/nurse-templates-runtime.js';
import '../../../extension/listas/hhr-worklist-rows.js';
import '../../../extension/listas/hhr-native-worklist-presentation.js';
import '../../../extension/listas/hhr-worklist-print-column.js';
import '../../../extension/listas/hhr-nursing-worklist.js';

describe('DEC-149: Plan de tratamiento Única↔Libre swap, shared free-plan presets, and single-line Actividad column', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-plan-menu-silent');
    document.getElementById('hhr-native-worklist-styles')?.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const mountCardWithToolbar = () => {
    document.body.innerHTML = `<main><div class="MuiStack-root" id="view"><div class="MuiCard-root">
      <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Programación de medicamentos</span></div>
      <div class="MuiBox-root"><div class="MuiCollapse-root"><div class="MuiStack-root" id="tools-row">
        <button type="button" class="MuiIconButton-root" id="btn-std"><svg data-testid="AccessTimeRoundedIcon" aria-label="Planificación estandar"></svg></button>
        <button type="button" class="MuiIconButton-root" id="btn-unique"><svg data-testid="TouchAppIcon" aria-label="Planificación única"></svg></button>
        <button type="button" class="MuiIconButton-root" id="btn-more"><svg data-testid="MoreVertIcon"></svg></button>
      </div></div></div>
      <div class="MuiCardContent-root"><div class="MuiTableContainer-root"><table>
        <thead><tr><th><p>Indicación</p></th><th></th></tr></thead>
        <tbody><tr><td><p>Paracetamol 1 g</p></td><td></td></tr></tbody>
        <tfoot><tr><td></td></tr></tfoot>
      </table></div></div>
    </div></div></main>`;
    return document.querySelector('main');
  };

  it('promotes Libre beside Estándar, tucks Única into ⋮, triggers native actions cleanly, and reverts in Eloísa original', async () => {
    const main = mountCardWithToolbar();
    const plan = globalThis.HhrFichaCarePlan.create();
    const uniqueClicked = vi.fn();
    const freeClicked = vi.fn();
    const uniqueBtn = document.getElementById('btn-unique');
    const moreBtn = document.getElementById('btn-more');
    uniqueBtn.addEventListener('click', uniqueClicked);

    const openNativeMenu = () => {
      document.querySelectorAll('.MuiPopover-root').forEach(n => n.remove());
      const pop = document.createElement('div');
      pop.className = 'MuiPopover-root MuiMenu-root';
      pop.innerHTML = `<div class="MuiBackdrop-root"></div><div class="MuiPaper-root MuiMenu-paper MuiPopover-paper">
        <ul role="menu">
          <li class="MuiMenuItem-root" role="menuitem" id="native-free-item">Planificación libre</li>
          <li class="MuiMenuItem-root" role="menuitem" id="native-finish-item">Finalizar</li>
        </ul></div>`;
      pop.querySelector('.MuiBackdrop-root').addEventListener('click', () => pop.remove());
      pop.querySelector('#native-free-item').addEventListener('click', () => { freeClicked(); pop.remove(); });
      document.body.append(pop);
      plan.refresh(main);
    };
    moreBtn.addEventListener('click', openNativeMenu);

    plan.refresh(main);

    const freeBtn = document.querySelector('[data-hhr-plan-ui="free"]');
    expect(freeBtn).not.toBeNull();
    expect(freeBtn.getAttribute('data-hhr-plan-caption')).toBe('Libre');
    expect(freeBtn.previousElementSibling?.id).toBe('btn-std');
    expect(uniqueBtn.getAttribute('data-hhr-plan-tucked')).toBe('unique');

    // Clicking promoted «Libre» silently opens ⋮ and triggers Eloísa's native «Planificación libre».
    freeBtn.click();
    await vi.waitFor(() => expect(freeClicked).toHaveBeenCalledTimes(1));
    expect(document.documentElement.hasAttribute('data-hhr-plan-menu-silent')).toBe(false);

    // Opening ⋮ manually tucks «Planificación libre» and exposes «Planificación única» before «Finalizar».
    moreBtn.click();
    const nativeFreeItem = document.getElementById('native-free-item');
    const uniqueMenuItem = document.querySelector('[data-hhr-plan-ui="menu-unique"]');
    expect(nativeFreeItem.getAttribute('data-hhr-plan-menu-tucked')).toBe('free');
    expect(uniqueMenuItem).not.toBeNull();
    expect(uniqueMenuItem.textContent).toBe('Planificación única');

    uniqueMenuItem.click();
    await vi.waitFor(() => expect(uniqueClicked).toHaveBeenCalledTimes(1));

    // Eloísa original removes injected controls and restores native Única.
    plan.clear();
    expect(document.querySelector('[data-hhr-plan-ui]')).toBeNull();
    expect(uniqueBtn.hasAttribute('data-hhr-plan-tucked')).toBe(false);
  });

  it('removes Ronda enfermería (10 d) from Planificación libre and lets users save, edit, apply and delete shared schemes', async () => {
    const memory = new Map();
    const runtimeHandlers = new Map();
    const store = {
      get: vi.fn(async key => ({ [key]: memory.get(key) })),
      set: vi.fn(async obj => { Object.entries(obj).forEach(([k, v]) => memory.set(k, v)); }),
    };
    const remoteDocs = new Map();
    const fakeClient = {
      refresh: vi.fn(async () => ({ idToken: 'tok-1', refreshToken: 'rt-1', expiresIn: 3600 })),
      listSharedPresets: vi.fn(async () => [...remoteDocs.values()]),
      putSharedPreset: vi.fn(async (_token, item) => { remoteDocs.set(item.id, item); return {}; }),
      removeSharedPreset: vi.fn(async (_token, id) => { remoteDocs.delete(id); return {}; }),
    };

    // Pre-seed linked HHR accounts for two different Eloísa practitioners (User A and User B).
    let activePractitioner = 'prac-A';
    const runtime = globalThis.HhrNurseTemplatesRuntime.create({
      chrome: { storage: { local: store }, runtime: { getURL: p => `chrome-extension://ext/${p}` } },
      resolveSession: async () => ({ info: { practitionerId: activePractitioner } }),
      client: fakeClient,
      now: () => new Date('2026-12-09T14:00:00.000Z'),
    });
    const personA = await runtime.personOf({});
    activePractitioner = 'prac-B';
    const personB = await runtime.personOf({});
    memory.set(globalThis.HhrNurseTemplatesRuntime.STORE, {
      people: {
        [personA]: { account: { uid: 'hhrn_11111111-1111-4111-8111-111111111111', refreshToken: 'rt-A', name: 'Ana Enfermera' }, items: [], pending: [] },
        [personB]: { account: { uid: 'hhrn_22222222-2222-4222-8222-222222222222', refreshToken: 'rt-B', name: 'Carlos Médico' }, items: [], pending: [] },
      },
    });
    activePractitioner = 'prac-A';

    vi.stubGlobal('chrome', {
      storage: { local: store },
      runtime: {
        getURL: p => `chrome-extension://ext/${p}`,
        sendMessage: (msg, cb) => {
          void runtime.handle(msg, {}).then(res => cb({ ...res, ok: true }), err => cb({ ok: false, error: err.message }));
        },
      },
    });
    runtimeHandlers.set('ok', true);

    const mountFreeDlg = () => {
      document.body.innerHTML = `<div class="MuiDialog-paper">
        <h2 class="MuiDialogTitle-root">Planificación libre</h2>
        <div class="MuiDialogContent-root"><form>
          <div class="row">
            <div class="MuiFormControl-root"><label>Fecha</label><input type="text" value="10/12/2026"></div>
            <div class="MuiFormControl-root"><label>Hora</label><input type="text" value=""></div>
            <button type="button" class="remove">-</button>
          </div>
          <button type="button" class="add">AGREGAR PROGRAMACIÓN</button>
          <div class="MuiFormControl-root"><label>Observación</label><input type="text" maxlength="200" value=""></div>
        </form></div></div>`;
      const paper = document.querySelector('.MuiDialog-paper');
      const add = paper.querySelector('.add');
      add.addEventListener('click', () => {
        const clone = paper.querySelector('.row').cloneNode(true);
        clone.querySelectorAll('input').forEach(i => { i.value = ''; });
        add.before(clone);
      });
      return paper;
    };

    const paperA = mountFreeDlg();
    expect(globalThis.HhrFichaFreePlan.syncDialog(paperA)).toBe(true);
    // Fixed «Ronda enfermería (10 d)» button is gone from Planificación libre.
    expect(paperA.querySelector('[data-hhr-free-plan-action="preset"]')).toBeNull();
    expect(paperA.textContent).not.toContain('Ronda enfermería (10 d)');

    // User A opens Personalizar and saves a named shared scheme.
    paperA.querySelector('[data-hhr-free-plan-action="toggle-custom"]').click();
    paperA.querySelector('[data-hhr-free-plan-input="name"]').value = 'HGT preprandial';
    paperA.querySelector('[data-hhr-free-plan-input="days"]').value = '2';
    paperA.querySelector('[data-hhr-free-plan-input="times"]').value = '08:00, 12:00, 18:00';
    paperA.querySelector('[data-hhr-free-plan-input="observation"]').value = 'CONTROL HGT';
    paperA.querySelector('[data-hhr-free-plan-input="skip-past"]').checked = false;
    paperA.querySelector('[data-hhr-free-plan-input="times"]').dispatchEvent(new Event('input'));
    paperA.querySelector('[data-hhr-free-plan-action="save-preset"]').click();

    await vi.waitFor(() => {
      const btn = paperA.querySelector('[data-hhr-free-plan-action="shared-preset"]');
      expect(btn?.textContent).toBe('HGT preprandial');
    });
    expect(fakeClient.putSharedPreset).toHaveBeenCalledTimes(1);
    const savedDoc = [...remoteDocs.values()][0];
    expect(savedDoc).toMatchObject({
      name: 'HGT preprandial',
      days: 2,
      times: ['08:00', '12:00', '18:00'],
      observation: 'CONTROL HGT',
      skipPast: false,
      authorName: 'Ana Enfermera',
    });

    // Firestore REST serialization round-trip stays 0-PHI and lossless.
    const serialized = globalThis.HhrFreePlanPresetsModel.toFirestore(savedDoc);
    const roundTripped = globalThis.HhrFreePlanPresetsModel.fromFirestore({
      name: `projects/hhr-pruebas/databases/(default)/documents/shared_free_plan_presets/${savedDoc.id}`,
      fields: serialized.fields,
    });
    expect(roundTripped).toEqual(savedDoc);

    // User B on another workstation (empty local cache) sees User A's shared scheme and applies it in 1 click!
    memory.delete(globalThis.HhrFreePlanPresetsModel.STORAGE_KEY);
    activePractitioner = 'prac-B';
    const paperB = mountFreeDlg();
    expect(globalThis.HhrFichaFreePlan.syncDialog(paperB)).toBe(true);
    await vi.waitFor(() => {
      expect(paperB.querySelector('[data-hhr-free-plan-action="shared-preset"]')?.textContent).toBe('HGT preprandial');
    });
    paperB.querySelector('[data-hhr-free-plan-action="shared-preset"]').click();
    await vi.waitFor(() => {
      expect(paperB.querySelector('.hhr-free-plan-status')?.textContent).toContain('6 horarios cargados');
    }, { timeout: 4000 });
    expect(paperB.querySelectorAll('.row')).toHaveLength(6);

    // Inline 2-click delete removes the shared preset from Firestore without window.confirm().
    paperB.querySelector('[data-hhr-free-plan-action="toggle-custom"]').click();
    paperB.querySelector('[data-hhr-free-plan-action="delete-preset"]').click();
    const confirmBtn = paperB.querySelector('[data-hhr-free-plan-action="confirm-delete-preset"]');
    expect(confirmBtn?.textContent).toBe('¿Eliminar?');
    confirmBtn.click();
    await vi.waitFor(() => expect(remoteDocs.size).toBe(0));
    expect(paperB.querySelectorAll('[data-hhr-free-plan-action="shared-preset"]')).toHaveLength(0);
  });

  it('shrinks and single-lines the Actividad column in Gestión de cuidados without overriding it with body font size', () => {
    const jsx = (type, props, key) => ({ type, props: props || {}, key: key ?? null });
    const table = {
      columns: [
        { id: 'location', label: 'Ubicación' },
        { id: 'patient', label: 'Paciente' },
        { id: 'hhrPrint', label: 'Imprimir' },
        { id: 'lastNovelty', label: 'Última novedad' },
      ],
      children: [
        jsx('tr', {
          children: [
            jsx('td', { children: 'R1' }),
            jsx('td', { children: 'Paciente' }),
            jsx('td', { 'data-hhr-worklist-episode': '101' }),
            jsx('td', { children: '1 h' }),
          ],
        }, 'r1'),
      ],
    };
    const joined = globalThis.HhrNursingWorklist.joinTables(jsx, [null, table, null], false);
    const activityCol = joined.columns.find(col => col.id === 'activity');
    expect(activityCol?.label).toBe('Fecha ingreso');
    expect(activityCol?.style).toEqual({ width: '1%', whiteSpace: 'nowrap' });

    const presentation = globalThis.HhrNativeWorklistPresentation.create();
    const css = readExtensionAsset('listas/hhr-worklist-presentation.css');
    expect(css).toContain('td:not([data-hhr-doctor-unassigned], .hhr-worklist-activity)');
    expect(css).toContain('td.hhr-worklist-activity');
    expect(css).toContain('font-size:var(--hhr-ficha-text-tag)');
    expect(css).toContain('white-space:nowrap');
    presentation.dispose?.();
  });
});
