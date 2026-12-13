// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-patient-switcher.js';
import '../../../extension/ficha/hhr-ficha-free-plan-presets.js';
import '../../../extension/ficha/hhr-ficha-free-plan-bar.js';
import '../../../extension/ficha/hhr-ficha-free-plan.js';

describe('DEC-145: preserve active ficha tab across round navigation & 1-click saved custom free-plan preset', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
  });

  const mountChartDom = (activeTab = 'Resumen') => {
    document.body.innerHTML = `
      <header id="menu-app-bar-element">
        <div class="MuiToolbar-root">
          <button type="button"></button>
          <div class="MuiStack-root">
            <div class="MuiStack-root">
              <div class="MuiStack-root">
                <svg class="MuiSvgIcon-root"></svg>
                <p class="MuiTypography-root">Paciente Prueba</p>
              </div>
            </div>
          </div>
        </div>
      </header>
      <div role="tablist">
        <button role="tab" aria-selected="${activeTab === 'Resumen'}">Resumen</button>
        <button role="tab" aria-selected="${activeTab === 'Plan de tratamiento'}">Plan de tratamiento</button>
        <button role="tab" aria-selected="${activeTab === 'Historial'}">Historial</button>
      </div>
    `;
  };

  it('remembers the active ficha tab when stepping to the next patient and restores it once on the next episode', async () => {
    window.history.replaceState({}, '', '/dashboard/encounter-list/101');
    mountChartDom('Plan de tratamiento');
    const navigated = [];
    const switcher = globalThis.HhrFichaPatientSwitcher.create({
      readRoster: async () => ({
        ok: true,
        patients: [
          { encounterId: '101', bed: 'R1', name: 'Paciente Uno' },
          { encounterId: '102', bed: 'R2', name: 'Paciente Dos' },
        ],
      }),
      navigate: href => { navigated.push(href); },
    });

    switcher.refresh('101', true);
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-patient-switch]')).toBeTruthy());

    // Step to next patient while on "Plan de tratamiento".
    document.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', shiftKey:true, altKey:true, bubbles:true }));
    await vi.waitFor(() => expect(navigated).toEqual(['/dashboard/encounter-list/102']));

    // Next patient loads back on default "Resumen"; switcher should click "Plan de tratamiento" once.
    window.history.replaceState({}, '', '/dashboard/encounter-list/102');
    mountChartDom('Resumen');
    const planTab = [...document.querySelectorAll('[role="tab"]')].find(t => t.textContent === 'Plan de tratamiento');
    const clickSpy = vi.spyOn(planTab, 'click');
    switcher.refresh('102', true);

    await vi.waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem('hhr-ficha-round-tab-v1')).toBeNull();
    switcher.clear();
  });

  it('surfaces a 1-click button for a saved shared custom preset in Planificación libre without fixed Ronda button', async () => {
    const preset = {
      id: 'presetCsv00001',
      name: 'Control csv (5 d)',
      days: 5,
      times: ['08:00', '14:00', '20:00'],
      observation: 'CONTROL CSV',
      skipPast: false,
      createdAt: '2026-12-09T12:00:00.000Z',
      updatedAt: '2026-12-09T12:00:00.000Z',
    };
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async () => ({ [globalThis.HhrFreePlanPresetsModel.STORAGE_KEY]: { items: [preset] } })),
          set: vi.fn(async () => undefined),
        },
      },
    });
    document.body.innerHTML = `
      <div class="MuiDialog-paper">
        <div class="MuiDialogTitle-root">Planificación libre</div>
        <div class="MuiDialogContent-root">
          <button type="button">AGREGAR PROGRAMACIÓN</button>
        </div>
      </div>
    `;
    const paper = document.querySelector('.MuiDialog-paper');
    expect(globalThis.HhrFichaFreePlan.syncDialog(paper)).toBe(true);
    expect(paper.querySelector('[data-hhr-free-plan-action="preset"]')).toBeNull();

    await vi.waitFor(() => {
      const btn = paper.querySelector('[data-hhr-free-plan-action="shared-preset"]');
      expect(btn).toBeTruthy();
      expect(btn.textContent).toBe('Control csv (5 d)');
      expect(btn.title).toContain('5 días · 08:00, 14:00, 20:00 · CONTROL CSV');
    });
  });
});
