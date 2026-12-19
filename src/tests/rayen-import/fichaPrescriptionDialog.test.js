// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';
import '../../../extension/ficha/hhr-ficha-dialog-parts.js';
import '../../../extension/ficha/hhr-ficha-prescription-dialog.js';
import '../../../extension/ficha/hhr-ficha-dialogs.js';

const buildRxModal = ({ drug = '', disabledAdd = false, tab = 0 } = {}) => `
  <div class="MuiDialog-root MuiModal-root" role="presentation">
    <div class="MuiBackdrop-root" aria-hidden="true"></div>
    <div class="MuiDialog-container">
      <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
        <div class="MuiStack-root">
          <h2 class="MuiDialogTitle-root MuiTypography-root" id="form-dialog-title">Indicaciones - Fármacos</h2>
          <div class="MuiStack-root">
            <button type="button" class="MuiIconButton-root" aria-label="Minimizar">−</button>
            <button type="button" class="MuiIconButton-root" aria-label="Maximizar">□</button>
            <button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button>
          </div>
        </div>
        <hr class="MuiDivider-root">
        <div class="MuiDialogContent-root">
          <div class="MuiStack-root">
            <div class="MuiStack-root">
              <form class="MuiStack-root">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Peso[kg]</label><div class="MuiOutlinedInput-root Mui-disabled"><input disabled value="-"></div></div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Talla[cms]</label><div class="MuiOutlinedInput-root Mui-disabled"><input disabled value="-"></div></div>
                <p class="MuiTypography-root">IMC: -</p>
                <button type="button" class="MuiIconButton-root" aria-label="Editar antropometría"></button>
              </form>
            </div>
            <div class="MuiTabs-root"><div role="tablist">
              <button type="button" class="MuiTab-root${tab === 0 ? ' Mui-selected' : ''}" role="tab" aria-selected="${tab === 0}">Medicamento</button>
              <button type="button" class="MuiTab-root${tab === 1 ? ' Mui-selected' : ''}" role="tab" aria-selected="${tab === 1}">Dilución</button>
              <button type="button" class="MuiTab-root${tab === 2 ? ' Mui-selected' : ''}" role="tab" aria-selected="${tab === 2}">Indicaciones Libres</button>
            </div></div>
            <div class="MuiStack-root">
              <form class="MuiStack-root">
                <div class="MuiStack-root" id="type-row">
                  <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Tipo de prescripción</label><div role="combobox">Estándar</div></div>
                  <label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><input type="checkbox"></span><span class="MuiFormControlLabel-label">Todos</span></label>
                </div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Medicamento *</label><div class="MuiOutlinedInput-root"><input id="rx-drug-input" value="${drug}"></div></div>
                <label class="MuiFormControlLabel-root" id="external-switch"><span class="MuiSwitch-root"><input type="checkbox"></span><span class="MuiFormControlLabel-label">Medicamento externo al hospital</span></label>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Indicaciones específicas</label><textarea></textarea></div>
                <div class="MuiBox-root"><button type="button" class="MuiButton-root MuiButton-contained"${disabledAdd ? ' disabled' : ''}>Agregar</button></div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>`;

const buildSpeedDial = onOpen => {
  const host = document.createElement('div');
  host.innerHTML = `<div id="summarybuttonform-actions" role="menu">
    <span id="summarybuttonform-action-9" class="MuiSpeedDialAction-staticTooltip">
      <span id="summarybuttonform-action-9-label" class="MuiSpeedDialAction-staticTooltipLabel">Indicaciones - Fármacos</span>
      <button type="button" role="menuitem" aria-labelledby="summarybuttonform-action-9-label">IF</button>
    </span></div>`;
  host.querySelector('button').addEventListener('click', onOpen);
  document.body.append(host);
  return host.querySelector('button');
};

describe('rediseño compacto y modo continuo de «Indicaciones - Fármacos» (DEC-175)', () => {
  const originalPath = location.pathname;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    history.replaceState(null, '', '/dashboard/encounter-list/141121');
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = '<main><section id="medicationEntrySection"></section></main>';
    globalThis.HhrFichaPrescriptionDialog.setKeepOpen(true);
    globalThis.HhrFichaPrescriptionDialog.clearAll();
  });

  afterEach(() => {
    globalThis.HhrFichaPrescriptionDialog.clearAll();
    document.body.innerHTML = '';
    delete document.documentElement.dataset.hhrFichaTheme;
    history.replaceState(null, '', originalPath);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('marca la estructura compacta, evita cortes en filas campo+interruptor y limpia todo en Eloísa original (DEC-175)', () => {
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Paracetamol 500 mg' }));
    globalThis.HhrFichaDialogs.scan();

    const paper = document.querySelector('.MuiDialog-paper');
    expect(paper.getAttribute('data-hhr-rx-dialog')).toBe('summary');
    expect(document.getElementById('type-row').getAttribute('data-hhr-rx-row')).toBe('field-switch');
    expect(document.querySelector('[data-hhr-rx-row-field="1"]')).not.toBeNull();
    expect(document.querySelector('[data-hhr-rx-row-switch="1"]')).not.toBeNull();
    expect(document.getElementById('external-switch').getAttribute('data-hhr-rx-standalone-switch')).toBe('1');
    expect(paper.querySelectorAll('[data-hhr-rx-anthro-field="1"]').length).toBe(2);
    expect(paper.querySelector('[data-hhr-rx-bar="1"]')).not.toBeNull();
    expect(paper.querySelector('.hhr-rx-keep-input').checked).toBe(true);
    expect(paper.querySelector('.hhr-rx-done').hidden).toBe(true);

    document.documentElement.dataset.hhrFichaTheme = 'off';
    globalThis.HhrFichaDialogs.scan();
    expect(paper.hasAttribute('data-hhr-rx-dialog')).toBe(false);
    expect(document.getElementById('type-row').hasAttribute('data-hhr-rx-row')).toBe(false);
    expect(paper.querySelector('[data-hhr-rx-bar]')).toBeNull();
  });

  it('reabre automáticamente en la misma pestaña, informa el fármaco agregado y enfoca el campo siguiente (DEC-175)', async () => {
    let openCount = 0;
    const mountModal = (tab = 0, drug = '') => {
      openCount += 1;
      document.body.insertAdjacentHTML('beforeend', buildRxModal({ tab, drug }));
      const modal = document.body.lastElementChild;
      const tabs = [...modal.querySelectorAll('[role="tab"]')];
      tabs.forEach((btn, idx) => btn.addEventListener('click', () => {
        tabs.forEach((t, j) => t.setAttribute('aria-selected', String(j === idx)));
      }));
      globalThis.HhrFichaDialogs.scan();
      return modal;
    };
    buildSpeedDial(() => mountModal(0, ''));
    const firstModal = mountModal(1, 'Solución fisiológica 0,9% 500 mL');
    const addBtn = [...firstModal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Agregar');

    // Simula clic confiable en Agregar y cierre nativo de Eloísa tras guardar.
    addBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    // En jsdom MouseEvent es isTrusted=false; también armamos por submit nativo del formulario.
    firstModal.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    firstModal.remove();
    globalThis.HhrFichaDialogs.scan();

    await vi.advanceTimersByTimeAsync(120);
    expect(openCount).toBe(2);
    const secondPaper = document.querySelector('.MuiDialog-paper');
    expect(secondPaper).not.toBeNull();
    const tabs = [...secondPaper.querySelectorAll('[role="tab"]')];
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(secondPaper.querySelector('.hhr-rx-status').textContent).toContain('Agregado: Solución fisiológica 0,9% 500 mL');
    expect(secondPaper.querySelector('.hhr-rx-done').hidden).toBe(false);
    expect(document.activeElement).toBe(secondPaper.querySelector('#rx-drug-input'));

    // Pulsar «Listo» desarma y cierra limpiamente mediante el botón nativo Cerrar.
    const closeSpy = vi.fn(() => secondPaper.closest('.MuiDialog-root').remove());
    secondPaper.querySelector('[aria-label="Cerrar"]').addEventListener('click', closeSpy);
    secondPaper.querySelector('.hhr-rx-done').click();
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(200);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(openCount).toBe(2);
  });

  it('no reabre si «Seguir agregando» está desactivado, si aparece un error o si cambia el episodio (DEC-175)', async () => {
    const reopenSpy = vi.fn();
    buildSpeedDial(reopenSpy);

    // 1. Con «Seguir agregando» apagado.
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Ibuprofeno 400 mg' }));
    globalThis.HhrFichaDialogs.scan();
    const checkbox = document.querySelector('.hhr-rx-keep-input');
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    expect(sessionStorage.getItem('hhr-rx-keep-open-v1')).toBe('0');
    document.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true }));
    document.querySelector('.MuiDialog-root').remove();
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(200);
    expect(reopenSpy).not.toHaveBeenCalled();

    // 2. Con error de Eloísa visible al cerrar.
    globalThis.HhrFichaPrescriptionDialog.setKeepOpen(true);
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Omeprazol 20 mg' }));
    globalThis.HhrFichaDialogs.scan();
    document.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true }));
    document.querySelector('.MuiDialog-root').remove();
    const errToast = document.createElement('div');
    errToast.className = 'MuiAlert-standardError';
    errToast.textContent = 'No se pudo guardar la indicación';
    errToast.getClientRects = () => [{ width: 100, height: 30 }];
    document.body.append(errToast);
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(200);
    expect(reopenSpy).not.toHaveBeenCalled();
    errToast.remove();

    // 3. Con cambio de episodio antes de reabrir.
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Losartán 50 mg' }));
    globalThis.HhrFichaDialogs.scan();
    document.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true }));
    document.querySelector('.MuiDialog-root').remove();
    history.replaceState(null, '', '/dashboard/encounter-list/999999');
    window.dispatchEvent(new Event('popstate'));
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(200);
    expect(reopenSpy).not.toHaveBeenCalled();
  });
});
