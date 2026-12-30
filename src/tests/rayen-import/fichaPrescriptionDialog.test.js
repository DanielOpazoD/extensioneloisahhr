// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';
import '../../../extension/ficha/hhr-ficha-dialog-parts.js';
import '../../../extension/ficha/hhr-ficha-prescription-layout.js';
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
                  <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Tipo de prescripción</label><div class="MuiSelect-select" role="combobox">Estándar</div></div>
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

  it('conserva el contador y enfoca el siguiente campo editable si el medicamento está deshabilitado (DEC-175)', async () => {
    const mount = () => {
      document.body.insertAdjacentHTML('beforeend', buildRxModal());
      const drug = document.getElementById('rx-drug-input');
      drug.disabled = true;
      drug.insertAdjacentHTML('beforebegin', '<input class="MuiSelect-nativeInput" value="interno">');
      globalThis.HhrFichaDialogs.scan();
    };
    const submitAndClose = async () => {
      document.getElementById('rx-drug-input').form.dispatchEvent(new Event('submit', { bubbles: true }));
      document.querySelector('.MuiDialog-root').remove();
      globalThis.HhrFichaDialogs.scan();
      await vi.advanceTimersByTimeAsync(120);
    };
    buildSpeedDial(mount);
    mount();
    document.getElementById('rx-drug-input').value = 'Fármaco A';
    await submitAndClose();
    expect(document.querySelector('.hhr-rx-status').textContent).toBe('Agregado: Fármaco A');
    expect(document.activeElement).toBe(document.querySelector('textarea'));

    document.querySelector('textarea').value = '  Segunda   indicación  ';
    await submitAndClose();
    expect(document.querySelector('.hhr-rx-status').textContent).toBe('2 agregados · último: Segunda indicación');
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

  it('estabiliza clics simples en Select MUI 9 para que el menú no se cierre al soltar sobre el telón ni sobre una opción (DEC-176)', () => {
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Paracetamol 500 mg' }));
    globalThis.HhrFichaDialogs.scan();
    const combo = document.querySelector('.MuiSelect-select[role="combobox"]');
    expect(combo).not.toBeNull();

    // Escenario A: menú MUI 9 que registra un listener global mouseup en document y monta un telón sobre el combo.
    let openMenu = null;
    let docUpClosed = 0;
    let backdropClicks = 0;
    let chosenOption = '';
    const mountMenu = () => {
      openMenu?.remove();
      const pop = document.createElement('div');
      pop.className = 'MuiPopover-root MuiMenu-root MuiModal-root';
      pop.innerHTML = '<div class="MuiBackdrop-root MuiBackdrop-invisible"></div>' +
        '<div class="MuiPaper-root MuiPopover-paper MuiMenu-paper"><ul class="MuiMenu-list" role="listbox">' +
        '<li class="MuiMenuItem-root Mui-selected" role="option" data-val="estandar">Estándar</li>' +
        '<li class="MuiMenuItem-root" role="option" data-val="libre">Libre</li></ul></div>';
      pop.querySelector('.MuiBackdrop-root').addEventListener('click', () => { backdropClicks += 1; pop.remove(); openMenu = null; });
      for (const li of pop.querySelectorAll('[role="option"]')) {
        li.addEventListener('mouseup', () => { chosenOption = li.dataset.val; pop.remove(); openMenu = null; });
        li.addEventListener('click', () => { chosenOption = li.dataset.val; pop.remove(); openMenu = null; });
      }
      document.body.append(pop);
      openMenu = pop;
    };
    combo.addEventListener('mousedown', () => {
      mountMenu();
      const onDocUp = ev => {
        if (!combo.contains(ev.target) && !openMenu?.querySelector('[role="listbox"]')?.contains(ev.target)) {
          docUpClosed += 1;
          openMenu?.remove();
          openMenu = null;
        }
      };
      document.addEventListener('mouseup', onDocUp, { capture: true, once: true });
    });

    // Clic simple (apretar en combo, soltar en el telón recién montado en el mismo punto): el menú queda abierto.
    combo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 120, clientY: 220 }));
    expect(openMenu?.isConnected).toBe(true);
    const backdrop = openMenu.querySelector('.MuiBackdrop-root');
    backdrop.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 121, clientY: 221 }));
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 121, clientY: 221 }));
    expect(docUpClosed).toBe(0);
    expect(backdropClicks).toBe(0);
    expect(openMenu?.isConnected).toBe(true);

    // Segundo clic sobre la opción «Libre»: selecciona normalmente y cierra el menú.
    const libreOpt = openMenu.querySelector('[data-val="libre"]');
    libreOpt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 125, clientY: 260 }));
    libreOpt.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 125, clientY: 260 }));
    expect(chosenOption).toBe('libre');
    expect(openMenu).toBeNull();

    // Escenario B: menú abierto justo encima del combo donde el soltar estacionario cae sobre la opción ya seleccionada.
    chosenOption = '';
    combo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 120, clientY: 220 }));
    const selectedOpt = openMenu.querySelector('[data-val="estandar"]');
    selectedOpt.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 121, clientY: 220 }));
    selectedOpt.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 121, clientY: 220 }));
    expect(chosenOption).toBe('');
    expect(openMenu?.isConnected).toBe(true);

    // Un clic externo posterior sobre el telón del Popover cierra el menú normalmente.
    const nextBackdrop = openMenu.querySelector('.MuiBackdrop-root');
    nextBackdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
    nextBackdrop.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
    nextBackdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
    expect(openMenu).toBeNull();
  });

  it('pliega antropometría por defecto y marca la grilla densa completa sin scroll para dosis, frecuencia e interruptores (DEC-176)', () => {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
        <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
          <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Indicaciones - Fármacos</h2>
            <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="Cerrar">x</button></div>
          </div>
          <div class="MuiDialogContent-root"><div class="MuiStack-root">
            <div class="MuiStack-root">
              <p class="MuiTypography-root">Última actualización 02/12/2026</p>
              <form class="MuiStack-root">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Peso[kg]</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root Mui-disabled"><input value="74" disabled></div></div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Talla[cms]</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root Mui-disabled"><input value="168" disabled></div></div>
                <p class="MuiTypography-root">IMC: 26,2</p>
                <button type="button" class="MuiIconButton-root" aria-label="Editar antropometría"></button>
              </form>
            </div>
            <div class="MuiTabs-root"><div class="MuiTabs-flexContainer" role="tablist">
              <button class="MuiTab-root Mui-selected" role="tab" aria-selected="true">Medicamento</button>
              <button class="MuiTab-root" role="tab" aria-selected="false">Dilución</button>
              <button class="MuiTab-root" role="tab" aria-selected="false">Indicaciones Libres</button>
            </div></div>
            <div class="MuiStack-root"><form class="MuiStack-root" id="rx-full-form">
              <div class="MuiStack-root" id="row-type">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Tipo de prescripción</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><div class="MuiSelect-select" role="combobox">Estándar</div></div></div>
                <label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><input type="checkbox"></span>
                  <span class="MuiFormControlLabel-label">Todos</span></label>
              </div>
              <div class="MuiAutocomplete-root" id="row-drug">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Medicamento *</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><input value="Goserelina 10,8 mg"></div></div>
              </div>
              <div class="MuiStack-root" id="row-route">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Seleccionar vía de administración *</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><div class="MuiSelect-select" role="combobox">Subcutánea</div></div></div>
                <label class="MuiFormControlLabel-root"><span class="MuiCheckbox-root"><input type="checkbox"></span>
                  <span class="MuiFormControlLabel-label">Otra</span></label>
              </div>
              <div class="MuiStack-root" id="row-dose">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Dosis *</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><input value="1"></div>
                  <p class="MuiFormHelperText-root" id="h-dose">1/50</p></div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Unidad</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><div class="MuiSelect-select" role="combobox">Jeringa prellenada</div></div></div>
              </div>
              <div class="MuiStack-root" id="row-freq">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Cada *</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><input value="24"></div>
                  <p class="MuiFormHelperText-root" id="h-freq">0/2</p></div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Unidad del tiempo</label>
                  <div class="MuiInputBase-root MuiOutlinedInput-root"><div class="MuiSelect-select" role="combobox">Horas</div></div></div>
              </div>
              <label class="MuiFormControlLabel-root" id="sw-ext"><span class="MuiSwitch-root"><input type="checkbox"></span>
                <span class="MuiFormControlLabel-label">Medicamento externo al hospital</span></label>
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Indicaciones específicas</label>
                <div class="MuiInputBase-root MuiOutlinedInput-root MuiInputBase-multiline"><textarea></textarea></div>
                <p class="MuiFormHelperText-root" id="h-notes">0/4000</p></div>
              <label class="MuiFormControlLabel-root" id="sw-disp"><span class="MuiSwitch-root"><input type="checkbox"></span>
                <span class="MuiFormControlLabel-label">Dispensación Inmediata</span></label>
              <label class="MuiFormControlLabel-root" id="sw-sos"><span class="MuiSwitch-root"><input type="checkbox"></span>
                <span class="MuiFormControlLabel-label">SOS</span></label>
              <label class="MuiFormControlLabel-root" id="sw-perm"><span class="MuiSwitch-root"><input type="checkbox"></span>
                <span class="MuiFormControlLabel-label">Permanente</span></label>
              <label class="MuiFormControlLabel-root" id="sw-rep"><span class="MuiSwitch-root"><input type="checkbox"></span>
                <span class="MuiFormControlLabel-label">Repetir Receta</span></label>
              <div class="MuiBox-root"><button type="submit" class="MuiButton-root MuiButton-contained">Agregar</button></div>
            </form></div>
          </div></div>
        </div>
      </div></div>`);
    globalThis.HhrFichaDialogs.scan();

    // Antropometría colapsada por defecto, desplegable por clic y automática al editar.
    const anthro = document.querySelector('[data-hhr-dialog-part="anthropometry"]');
    const imc = document.querySelector('[data-hhr-dialog-part="anthro-imc"]');
    expect(anthro.getAttribute('data-hhr-rx-anthro-collapsed')).toBe('1');
    expect(imc.getAttribute('data-hhr-rx-anthro-summary')).toBe('Peso 74 kg · Talla 168 cm · ');
    imc.click();
    expect(anthro.hasAttribute('data-hhr-rx-anthro-collapsed')).toBe(false);
    imc.click();
    expect(anthro.getAttribute('data-hhr-rx-anthro-collapsed')).toBe('1');
    anthro.querySelector('input').disabled = false;
    globalThis.HhrFichaDialogs.scan();
    expect(anthro.getAttribute('data-hhr-rx-anthro-editing')).toBe('1');
    expect(anthro.hasAttribute('data-hhr-rx-anthro-collapsed')).toBe(false);

    // Grilla densa: Tipo+Medicamento, Dosis+Unidad junto a Cada+Unidad del tiempo, 4 interruptores en fila y contadores silenciosos.
    expect(document.getElementById('row-type').getAttribute('data-hhr-rx-slot')).toBe('type');
    expect(document.getElementById('row-drug').getAttribute('data-hhr-rx-slot')).toBe('drug');
    expect(document.getElementById('row-route').getAttribute('data-hhr-rx-row')).toBe('field-switch');
    expect(document.getElementById('row-dose').getAttribute('data-hhr-rx-slot')).toBe('pair-left');
    expect(document.getElementById('row-freq').getAttribute('data-hhr-rx-slot')).toBe('pair-right');
    expect(document.getElementById('sw-ext').hasAttribute('data-hhr-rx-switch-run')).toBe(false);
    expect(document.getElementById('sw-disp').getAttribute('data-hhr-rx-switch-run')).toBe('wide');
    expect(document.getElementById('sw-sos').getAttribute('data-hhr-rx-switch-run')).toBe('narrow');
    expect(document.getElementById('sw-perm').getAttribute('data-hhr-rx-switch-run')).toBe('med');
    expect(document.getElementById('sw-rep').getAttribute('data-hhr-rx-switch-run')).toBe('med');
    expect(document.getElementById('h-dose').getAttribute('data-hhr-rx-quiet-count')).toBe('1');
    expect(document.getElementById('h-freq').getAttribute('data-hhr-rx-quiet-count')).toBe('1');
    expect(document.getElementById('h-notes').hasAttribute('data-hhr-rx-quiet-count')).toBe(false);
  });

  it('omite consultar listboxes o getComputedStyle en clics fuera del modal de fármacos', () => {
    const plainButton = document.createElement('button');
    plainButton.textContent = 'Resumen';
    document.body.append(plainButton);
    globalThis.HhrFichaDialogs.scan();

    const styleSpy = vi.spyOn(globalThis, 'getComputedStyle');
    const qsaSpy = vi.spyOn(document, 'querySelectorAll');
    plainButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 20, clientY: 20 }));
    plainButton.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 20, clientY: 20 }));
    plainButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 20, clientY: 20 }));

    expect(styleSpy).not.toHaveBeenCalled();
    expect(qsaSpy).not.toHaveBeenCalled();
  });

  it('separa la envoltura del formulario de la grilla de 12 columnas en formularios anidados de uno o dos niveles (DEC-183)', () => {
    const buildNested = doubleWrapped => {
      const inner = `
        <div class="MuiStack-root" id="nested-host">
          <div class="MuiStack-root" id="nested-type">
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Tipo de prescripción</label><div class="MuiSelect-select" role="combobox">Estándar</div></div>
            <label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><input type="checkbox"></span><span class="MuiFormControlLabel-label">Todos</span></label>
          </div>
          <div class="MuiFormControl-root" id="nested-drug"><label class="MuiInputLabel-root">Medicamento *</label><div class="MuiOutlinedInput-root"><input value=""></div></div>
          <label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><input type="checkbox"></span><span class="MuiFormControlLabel-label">Medicamento externo al hospital</span></label>
          <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Indicaciones específicas</label><textarea></textarea></div>
        </div>`;
      const body = doubleWrapped ? `<div class="MuiBox-root" id="mid-shell">${inner}</div>` : inner;
      return `<div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
        <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
          <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Indicaciones - Fármacos</h2>
            <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button></div></div>
          <div class="MuiDialogContent-root"><div class="MuiStack-root">
            <div class="MuiTabs-root"><div role="tablist">
              <button class="MuiTab-root Mui-selected" role="tab" aria-selected="true">Medicamento</button>
              <button class="MuiTab-root" role="tab" aria-selected="false">Dilución</button>
              <button class="MuiTab-root" role="tab" aria-selected="false">Indicaciones Libres</button>
            </div></div>
            <form class="MuiBox-root" id="outer-form">${body}
              <div class="MuiBox-root" id="nested-footer"><button type="submit" class="MuiButton-root MuiButton-contained">Agregar</button></div>
            </form>
          </div></div>
        </div></div></div>`;
    };

    for (const doubleWrapped of [false, true]) {
      document.body.innerHTML = '<main><section id="medicationEntrySection"></section></main>' + buildNested(doubleWrapped);
      globalThis.HhrFichaDialogs.scan();

      const outerForm = document.getElementById('outer-form');
      const gridHost = document.getElementById('nested-host');
      const footer = document.getElementById('nested-footer');
      expect(outerForm.getAttribute('data-hhr-rx-form-shell')).toBe('1');
      expect(outerForm.hasAttribute('data-hhr-rx-form')).toBe(false);
      if (doubleWrapped) {
        const mid = document.getElementById('mid-shell');
        expect(mid.getAttribute('data-hhr-rx-form-shell')).toBe('1');
        expect(mid.hasAttribute('data-hhr-rx-form')).toBe(false);
      }
      expect(gridHost.getAttribute('data-hhr-rx-form')).toBe('1');
      expect(document.getElementById('nested-type').getAttribute('data-hhr-rx-slot')).toBe('type');
      expect(document.getElementById('nested-drug').getAttribute('data-hhr-rx-slot')).toBe('drug');
      expect(footer.hasAttribute('data-hhr-form-footer')).toBe(true);
      expect(gridHost.contains(footer)).toBe(false);
    }
  });

  it('mantiene el estilo compacto en modo edición/modificación sin montar «Seguir agregando» ni reabrir al guardar (DEC-183)', async () => {
    const reopenSpy = vi.fn();
    buildSpeedDial(reopenSpy);

    const buildEditModal = (title, action) => `
      <div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
        <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="edit-title">
          <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="edit-title">${title}</h2>
            <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button></div></div>
          <div class="MuiDialogContent-root"><div class="MuiStack-root">
            <form class="MuiStack-root" id="edit-form">
              <div class="MuiStack-root"><div class="MuiFormControl-root"><label class="MuiInputLabel-root">Tipo de prescripción</label><div class="MuiSelect-select" role="combobox">Estándar</div></div>
                <label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><input type="checkbox"></span><span class="MuiFormControlLabel-label">Todos</span></label></div>
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Medicamento *</label><div class="MuiOutlinedInput-root"><input value="Paracetamol 500 mg"></div></div>
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Indicaciones específicas</label><textarea>Cada 8 horas</textarea></div>
              <div class="MuiBox-root"><button type="submit" class="MuiButton-root MuiButton-contained">${action}</button></div>
            </form>
          </div></div>
        </div></div></div>`;

    for (const [title, action] of [['Indicaciones - Fármacos', 'Guardar'], ['Modificar medicamento', 'Modificar']]) {
      document.body.innerHTML = '<main><section id="medicationEntrySection"></section></main>';
      buildSpeedDial(reopenSpy);
      document.body.insertAdjacentHTML('beforeend', buildEditModal(title, action));
      globalThis.HhrFichaDialogs.scan();

      const paper = document.querySelector('.MuiDialog-paper');
      expect(paper.getAttribute('data-hhr-rx-dialog')).toBe('summary');
      expect(paper.querySelector('[data-hhr-rx-form="1"]')).not.toBeNull();
      expect(paper.querySelector('[data-hhr-rx-bar]')).toBeNull();

      document.getElementById('edit-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      paper.closest('.MuiDialog-root').remove();
      globalThis.HhrFichaDialogs.scan();
      await vi.advanceTimersByTimeAsync(500);
      expect(reopenSpy).not.toHaveBeenCalled();
    }
  });

  it('no aborta la reapertura ante avisos de éxito ni ante la barra de cambios pendientes (DEC-183)', async () => {
    let opens = 0;
    const mountModal = () => {
      opens += 1;
      document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Amoxicilina 500 mg' }));
      globalThis.HhrFichaDialogs.scan();
    };
    buildSpeedDial(mountModal);
    mountModal();

    document.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true }));
    document.querySelector('.MuiDialog-root').remove();

    const successToast = document.createElement('div');
    successToast.className = 'MuiSnackbar-root';
    successToast.innerHTML = '<div class="MuiAlert-root MuiAlert-standardSuccess" role="alert">Indicación completada correctamente</div>';
    successToast.firstElementChild.getClientRects = () => [{ width: 140, height: 32 }];
    const pendingBar = document.createElement('div');
    pendingBar.className = 'MuiSnackbar-root';
    pendingBar.innerHTML = '<div class="MuiSnackbarContent-root" role="alert" data-hhr-pending-changes="1">Cambios pendientes</div>';
    pendingBar.firstElementChild.getClientRects = () => [{ width: 220, height: 36 }];
    document.body.append(successToast, pendingBar);

    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(120);
    expect(opens).toBe(2);
    expect(document.querySelector('.MuiDialog-paper')).not.toBeNull();
  });

  it('abre el SpeedDial cerrado, reintenta si Eloísa remonta acciones y detecta portales reutilizados con MuiModal-hidden (DEC-183)', async () => {
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Ketoprofeno 100 mg' }));
    const dialogRoot = document.querySelector('.MuiDialog-root');
    globalThis.HhrFichaDialogs.scan();

    // Simula un SpeedDial inicialmente desmontado durante el refresco y luego montado cerrado,
    // abriendo el mismo portal .MuiDialog-root reutilizado (retirando .MuiModal-hidden).
    const mountClosedSpeedDial = () => {
      const wrap = document.createElement('div');
      wrap.className = 'MuiSpeedDial-root';
      wrap.innerHTML = `<button type="button" class="MuiSpeedDial-fab" aria-expanded="false">+</button>
        <div id="summarybuttonform-actions" class="MuiSpeedDial-actions MuiSpeedDial-actionsClosed" role="menu">
          <span id="summarybuttonform-action-9" class="MuiSpeedDialAction-staticTooltip">
            <span id="summarybuttonform-action-9-label" class="MuiSpeedDialAction-staticTooltipLabel">Indicaciones - Fármacos</span>
            <button type="button" role="menuitem" aria-labelledby="summarybuttonform-action-9-label">IF</button>
          </span></div>`;
      const fab = wrap.querySelector('.MuiSpeedDial-fab');
      const actions = wrap.querySelector('.MuiSpeedDial-actions');
      const actionBtn = wrap.querySelector('[role="menuitem"]');
      fab.addEventListener('click', () => {
        const nextOpen = fab.getAttribute('aria-expanded') !== 'true';
        fab.setAttribute('aria-expanded', String(nextOpen));
        actions.classList.toggle('MuiSpeedDial-actionsClosed', !nextOpen);
      });
      actionBtn.addEventListener('click', () => {
        if (actions.classList.contains('MuiSpeedDial-actionsClosed')) return;
        dialogRoot.classList.remove('MuiModal-hidden');
        dialogRoot.removeAttribute('aria-hidden');
        // Eloísa monta un nuevo paper dentro del mismo portal reutilizado sin agregar hijos a body.
        dialogRoot.innerHTML = buildRxModal({ drug: '' }).replace(/^[\s\S]*?<div class="MuiDialog-container">/, '<div class="MuiDialog-container">').replace(/<\/div>\s*$/, '');
        globalThis.HhrFichaDialogs.scan();
      });
      document.body.append(wrap);
    };

    dialogRoot.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true }));
    dialogRoot.classList.add('MuiModal-hidden');
    dialogRoot.setAttribute('aria-hidden', 'true');
    globalThis.HhrFichaDialogs.scan();

    // El SpeedDial vuelve a montarse tras el guardado (~150 ms) durante el reintento.
    setTimeout(mountClosedSpeedDial, 150);
    await vi.advanceTimersByTimeAsync(700);

    expect(dialogRoot.classList.contains('MuiModal-hidden')).toBe(false);
    const freshPaper = dialogRoot.querySelector('.MuiDialog-paper');
    expect(freshPaper).not.toBeNull();
    expect(freshPaper.querySelector('.hhr-rx-status').textContent).toContain('Agregado: Ketoprofeno 100 mg');
  });

  it('oculta alertas rojas prematuras en campos vacíos y el contador 0/50 aplastado, revelando errores reales al escribir o intentar agregar (DEC-188)', () => {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
        <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="rx-err-title">
          <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="rx-err-title">Indicaciones - Fármacos</h2>
            <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button></div>
          </div>
          <div class="MuiDialogContent-root"><div class="MuiStack-root">
            <form class="MuiStack-root" id="rx-err-form">
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Medicamento *</label>
                <div class="MuiOutlinedInput-root"><input value="Paracetamol 10 mg/ml"></div></div>
              <div class="MuiStack-root">
                <div class="MuiFormControl-root" id="fc-dose">
                  <label class="MuiInputLabel-root Mui-error">Dosis *</label>
                  <div class="MuiOutlinedInput-root Mui-error"><input id="in-dose" value=""></div>
                  <p class="MuiFormHelperText-root Mui-error" id="helper-dose">
                    <span>Formato inválido. Ej: 99999,99 o 1-2-3</span>
                    <span id="count-dose">0/50</span>
                  </p>
                </div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Unidad</label>
                  <div class="MuiOutlinedInput-root"><div class="MuiSelect-select" role="combobox">Ampolla</div></div></div>
              </div>
              <div class="MuiBox-root"><button type="submit" id="btn-add" class="MuiButton-root MuiButton-contained">Agregar</button></div>
            </form>
          </div></div>
        </div>
      </div></div>`);

    globalThis.HhrFichaDialogs.scan();

    const fcDose = document.getElementById('fc-dose');
    const inDose = document.getElementById('in-dose');
    const countDose = document.getElementById('count-dose');
    // 1. Campo vacío antes de escribir o enviar: marcado como pristine y contador 0/50 silenciado incluso en .Mui-error.
    expect(fcDose.getAttribute('data-hhr-rx-empty-pristine')).toBe('1');
    expect(countDose.getAttribute('data-hhr-rx-quiet-count')).toBe('1');

    // 2. Si el usuario escribe un formato inválido (no vacío), el error real aparece de inmediato.
    inDose.value = 'abc';
    inDose.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fcDose.hasAttribute('data-hhr-rx-empty-pristine')).toBe(false);

    // 3. Si vuelve a vaciar antes de enviar, retorna a pristine; al intentar enviar/Agregar, muestra el error requerido.
    inDose.value = '';
    inDose.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fcDose.getAttribute('data-hhr-rx-empty-pristine')).toBe('1');

    document.getElementById('rx-err-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(fcDose.hasAttribute('data-hhr-rx-empty-pristine')).toBe(false);
    expect(countDose.getAttribute('data-hhr-rx-quiet-count')).toBe('1');
  });

  it('extiende empty-pristine a textarea y Select vacíos y limpia attemptedForms al cambiar de pestaña en Rx (DEC-191)', () => {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
        <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="rx-tab-title">
          <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="rx-tab-title">Indicaciones - Fármacos</h2>
            <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button></div></div>
          <div class="MuiDialogContent-root"><div class="MuiStack-root">
            <div role="tablist">
              <button type="button" role="tab" id="tab-med" aria-selected="true">Medicamento</button>
              <button type="button" role="tab" id="tab-free" aria-selected="false">Indicaciones Libres</button>
            </div>
            <form class="MuiStack-root" id="rx-tab-form">
              <div class="MuiFormControl-root" id="fc-sel">
                <label class="MuiInputLabel-root Mui-error">Vía *</label>
                <div class="MuiOutlinedInput-root Mui-error">
                  <div class="MuiSelect-select" role="combobox">Seleccione una opción</div>
                  <input class="MuiSelect-nativeInput" value="">
                </div>
              </div>
              <div class="MuiFormControl-root" id="fc-ta">
                <label class="MuiInputLabel-root Mui-error">Indicación libre *</label>
                <div class="MuiOutlinedInput-root MuiInputBase-multiline Mui-error"><textarea id="ta-free"></textarea></div>
              </div>
              <div class="MuiBox-root"><button type="submit" class="MuiButton-root MuiButton-contained">Agregar</button></div>
            </form>
          </div></div>
        </div></div></div>`);

    globalThis.HhrFichaDialogs.scan();
    expect(document.getElementById('fc-sel').getAttribute('data-hhr-rx-empty-pristine')).toBe('1');
    expect(document.getElementById('fc-ta').getAttribute('data-hhr-rx-empty-pristine')).toBe('1');

    // Al enviar, ambos revelan sus errores.
    document.getElementById('rx-tab-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(document.getElementById('fc-sel').hasAttribute('data-hhr-rx-empty-pristine')).toBe(false);
    expect(document.getElementById('fc-ta').hasAttribute('data-hhr-rx-empty-pristine')).toBe(false);

    // Al cambiar de pestaña dentro del modal, vuelve a limpiar attemptedForms y al escribir en textarea revela estado real.
    document.getElementById('tab-free').click();
    expect(document.getElementById('fc-sel').getAttribute('data-hhr-rx-empty-pristine')).toBe('1');
    expect(document.getElementById('fc-ta').getAttribute('data-hhr-rx-empty-pristine')).toBe('1');
    const ta = document.getElementById('ta-free');
    ta.value = 'Reposo relativo';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.getElementById('fc-ta').hasAttribute('data-hhr-rx-empty-pristine')).toBe(false);
  });

  it('DEC-194 separa el reconocimiento y marcado estructural puro en HhrFichaPrescriptionLayout congelado', () => {
    const layout = globalThis.HhrFichaPrescriptionLayout;
    expect(Object.isFrozen(layout)).toBe(true);
    document.body.innerHTML = buildRxModal({ drug: 'Paracetamol 1 g' });
    globalThis.HhrFichaDialogs.scan();
    const paper = layout.findOpenRxDialog();
    expect(paper).not.toBeNull();
    expect(layout.isPrescriptionDialog(paper)).toBe(true);
    expect(layout.isEditDialog(paper)).toBe(false);
    expect(layout.readItemLabel(paper, 0)).toBe('Paracetamol 1 g');
  });

  it('DEC-204 reconoce close-form nativo, preserva sesión al minimizar o abrir un Select y evita reabrir al minimizar tras enviar', async () => {
    const reopenSpy = vi.fn();
    let openCount = 0;
    const mountRealModal = (drug = '') => {
      openCount += 1;
      const html = buildRxModal({ drug })
        .replace('aria-label="Minimizar"', 'aria-label="minimize-form"')
        .replace('aria-label="Maximizar"', 'aria-label="maximize-form" disabled')
        .replace('aria-label="Cerrar"', 'aria-label="close-form"');
      document.body.insertAdjacentHTML('beforeend', html);
      globalThis.HhrFichaDialogs.scan();
      return document.body.lastElementChild;
    };
    buildSpeedDial(() => { reopenSpy(); mountRealModal(''); });
    const first = mountRealModal('Ceftriaxona 1 g');
    const paper = first.querySelector('.MuiDialog-paper');
    expect(paper.parentElement.getAttribute('data-hhr-rx-container')).toBe('1');
    expect(globalThis.HhrFichaPrescriptionLayout.findCloseButton(paper)?.getAttribute('aria-label')).toBe('close-form');

    // 1. Al agregar y reabrir, «Listo» aparece porque close-form sí es reconocido.
    first.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    first.remove();
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(120);
    expect(openCount).toBe(2);
    const secondRoot = document.querySelector('.MuiDialog-root');
    const secondPaper = secondRoot.querySelector('.MuiDialog-paper');
    expect(secondPaper.querySelector('.hhr-rx-done').hidden).toBe(false);
    expect(secondPaper.querySelector('.hhr-rx-status').textContent).toBe('Agregado: Ceftriaxona 1 g');

    // 2. Un Popover/Select abierto que pone aria-hidden="true" en el diálogo no pierde el contador, antropometría ni dispara reapertura falsa.
    secondPaper.getClientRects = () => [{ width: 832, height: 520 }];
    secondPaper.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const pop = document.createElement('div');
    pop.className = 'MuiPopover-root';
    document.body.append(pop);
    secondRoot.setAttribute('aria-hidden', 'true');
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(160);
    expect(reopenSpy).toHaveBeenCalledTimes(1);
    expect(secondPaper.getAttribute('data-hhr-rx-dialog')).toBe('summary');
    expect(secondPaper.querySelector('[data-hhr-dialog-part="anthropometry"]')).not.toBeNull();
    expect(document.documentElement.hasAttribute('data-hhr-ficha-modal-open')).toBe(true);
    expect(secondPaper.querySelector('.hhr-rx-status').textContent).toBe('Agregado: Ceftriaxona 1 g');
    pop.remove();
    secondRoot.removeAttribute('aria-hidden');

    // 3. Minimizar tras armar envío cancela la reapertura, retira marcas/barra y conserva la sesión al restaurar.
    secondPaper.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const minBtn = secondPaper.querySelector('[aria-label="minimize-form"]');
    minBtn.disabled = true;
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(200);
    expect(reopenSpy).toHaveBeenCalledTimes(1);
    expect(secondPaper.hasAttribute('data-hhr-rx-dialog')).toBe(false);
    expect(secondPaper.parentElement.hasAttribute('data-hhr-rx-container')).toBe(false);
    expect(secondPaper.querySelector('[data-hhr-rx-bar]')).toBeNull();
    expect(document.documentElement.hasAttribute('data-hhr-ficha-modal-open')).toBe(false);

    // Restaurar conserva el contador «Agregado: Ceftriaxona 1 g» y el botón «Listo».
    minBtn.disabled = false;
    globalThis.HhrFichaDialogs.scan();
    expect(secondPaper.getAttribute('data-hhr-rx-dialog')).toBe('summary');
    expect(secondPaper.querySelector('.hhr-rx-status').textContent).toBe('Agregado: Ceftriaxona 1 g');
    expect(secondPaper.querySelector('.hhr-rx-done').hidden).toBe(false);

    // 4. Pulsar «Listo» dispara el botón nativo close-form.
    const closeSpy = vi.fn(() => secondRoot.remove());
    secondPaper.querySelector('[aria-label="close-form"]').addEventListener('click', closeSpy);
    secondPaper.querySelector('.hhr-rx-done').click();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('DEC-204 soporta Otra vía con 2 campos, Libres vertical, Dilución compacta con calculadora y contadores profundamente anidados', () => {
    // Caso A: Indicaciones Libres con textarea + Permanente no debe marcarse como field-switch.
    document.body.innerHTML = `<div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
      <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
        <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Indicaciones - Fármacos</h2>
          <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="close-form">×</button></div></div>
        <div class="MuiDialogContent-root"><div class="MuiStack-root">
          <div class="MuiTabs-root"><div role="tablist">
            <button role="tab" aria-selected="false">Medicamento</button>
            <button role="tab" aria-selected="false">Dilución</button>
            <button role="tab" aria-selected="true" class="Mui-selected">Indicaciones Libres</button>
          </div></div>
          <form class="MuiStack-root"><div class="MuiStack-root" id="free-stack">
            <div class="MuiFormControl-root" id="fc-free">
              <label class="MuiInputLabel-root Mui-error">Indicación libre *</label>
              <div class="MuiInputBase-root MuiOutlinedInput-root MuiInputBase-multiline Mui-error"><textarea id="ta-free"></textarea></div>
              <p class="MuiFormHelperText-root Mui-error" id="h-free"><span><span>0/4000</span></span></p>
            </div>
            <label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><input type="checkbox"></span><span>Permanente</span></label>
          </div><div><button type="submit" class="MuiButton-root MuiButton-contained" disabled>Agregar</button></div></form>
        </div></div>
      </div></div></div>`;
    globalThis.HhrFichaDialogs.scan();
    expect(document.getElementById('free-stack').hasAttribute('data-hhr-rx-row')).toBe(false);
    expect(document.getElementById('ta-free').getAttribute('data-hhr-rx-free-textarea')).toBe('1');
    expect(document.getElementById('h-free').getAttribute('data-hhr-rx-counter-only')).toBe('1');
    expect(document.querySelector('.hhr-rx-hint').hidden).toBe(true);

    // Caso B: Dilución con Volumen antes que Medicamento, calculadora en Dosis, contador anidado y Otra vía activa.
    document.body.innerHTML = `<div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
      <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
        <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Indicaciones - Fármacos</h2>
          <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="close-form">×</button></div></div>
        <div class="MuiDialogContent-root"><div class="MuiStack-root">
          <div class="MuiTabs-root"><div role="tablist">
            <button role="tab" aria-selected="false">Medicamento</button>
            <button role="tab" aria-selected="true" class="Mui-selected">Dilución</button>
            <button role="tab" aria-selected="false">Indicaciones Libres</button>
          </div></div>
          <form class="MuiStack-root"><div class="MuiStack-root">
            <div class="MuiStack-root" id="dil-vol">
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Volumen *</label><input value="125"></div>
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Unidad</label><div role="combobox">mL</div></div>
            </div>
            <div class="MuiFormControl-root" id="dil-drug"><label class="MuiInputLabel-root">Medicamento *</label><input value="Noradrenalina 4 mg"></div>
            <div class="MuiStack-root" id="dil-dose">
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root Mui-error">Dosis *</label>
                <div class="MuiOutlinedInput-root Mui-error"><input value=""><button type="button" class="MuiIconButton-root">calc</button></div>
                <div class="MuiFormHelperText-root Mui-error"><div><span>Formato inválido</span><span id="nested-count">0/50</span></div></div></div>
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Unidad</label><div role="combobox">mg</div></div>
            </div>
            <div class="MuiFormControl-root" id="dil-sol"><label class="MuiInputLabel-root">Diluyente / Solución *</label><input value="SG 5%"></div>
            <div class="MuiStack-root" id="otra-row">
              <div class="MuiFormControl-root" id="via-1"><label class="MuiInputLabel-root">Seleccionar vía de administración *</label><div role="combobox">EV</div></div>
              <div class="MuiFormControl-root" id="via-2"><label class="MuiInputLabel-root">Especificar vía *</label><input value="CVC"></div>
              <label class="MuiFormControlLabel-root"><input type="checkbox" checked><span>Otra</span></label>
            </div>
            <div><button type="submit" class="MuiButton-root MuiButton-contained" disabled>Agregar</button></div>
          </div></form>
        </div></div>
      </div></div></div>`;
    globalThis.HhrFichaDialogs.scan();
    const paper = document.querySelector('.MuiDialog-paper');
    expect(globalThis.HhrFichaPrescriptionLayout.readItemLabel(paper, 1)).toBe('Noradrenalina 4 mg');
    expect(document.getElementById('dil-dose').getAttribute('data-hhr-rx-pair')).toBe('1');
    expect(document.getElementById('dil-dose').getAttribute('data-hhr-rx-slot')).toBe('pair-left');
    expect(document.getElementById('dil-sol').getAttribute('data-hhr-rx-slot')).toBe('pair-right');
    expect(document.getElementById('nested-count').getAttribute('data-hhr-rx-quiet-count')).toBe('1');
    expect(document.getElementById('nested-count').getAttribute('data-hhr-rx-counter')).toBe('1');
    expect(document.getElementById('otra-row').getAttribute('data-hhr-rx-row')).toBe('field-switch');
    expect(document.getElementById('via-1').getAttribute('data-hhr-rx-row-field')).toBe('1');
    expect(document.getElementById('via-2').getAttribute('data-hhr-rx-row-field')).toBe('1');
  });

  it('DEC-204 actualiza empty-pristine y pista neutra en O(1) sin lecturas de geometría en 50 eventos input y cierra el SpeedDial que abrió', async () => {
    document.body.innerHTML = `<div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
      <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
        <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Indicaciones - Fármacos</h2>
          <div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="close-form">×</button></div></div>
        <div class="MuiDialogContent-root"><div class="MuiStack-root">
          <form class="MuiStack-root">
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Medicamento *</label><input value="Paracetamol 1 g"></div>
            <div class="MuiFormControl-root" id="fc-d"><label class="MuiInputLabel-root Mui-error">Dosis *</label><input id="in-d" value=""></div>
            <div class="MuiFormControl-root" id="fc-c"><label class="MuiInputLabel-root Mui-error">Cada *</label><input id="in-c" value=""></div>
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Indicaciones específicas</label><textarea id="ta-ind"></textarea></div>
            <div><button type="submit" class="MuiButton-root MuiButton-contained" disabled>Agregar</button></div>
          </form>
        </div></div>
      </div></div></div>`;
    globalThis.HhrFichaDialogs.scan();
    const paper = document.querySelector('.MuiDialog-paper');
    expect(paper.querySelector('.hhr-rx-hint').textContent).toBe('Faltan Dosis · Cada');
    expect(paper.querySelector('.hhr-rx-status').textContent).toBe('Queda abierto tras agregar');

    const rectSpy = vi.spyOn(paper, 'getClientRects');
    const ta = document.getElementById('ta-ind');
    for (let i = 0; i < 50; i += 1) {
      ta.value += 'a';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    expect(rectSpy).not.toHaveBeenCalled();

    const dose = document.getElementById('in-d');
    dose.value = '1';
    dose.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.getElementById('fc-d').hasAttribute('data-hhr-rx-empty-pristine')).toBe(false);
    expect(paper.querySelector('.hhr-rx-hint').textContent).toBe('Falta Cada');
    expect(rectSpy).not.toHaveBeenCalled();

    // Si se apaga en OFF durante los 120 ms tras abrir el SpeedDial propio, el SpeedDial queda cerrado.
    const wrap = document.createElement('div');
    wrap.innerHTML = '<button type="button" class="MuiSpeedDial-fab" aria-expanded="false">+</button>';
    const fab = wrap.firstElementChild;
    fab.addEventListener('click', () => fab.setAttribute('aria-expanded', String(fab.getAttribute('aria-expanded') !== 'true')));
    document.body.append(wrap);
    paper.querySelector('button[type="submit"]').disabled = false;
    paper.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true }));
    paper.closest('.MuiDialog-root').remove();
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(90);
    expect(fab.getAttribute('aria-expanded')).toBe('true');
    document.documentElement.dataset.hhrFichaTheme = 'off';
    globalThis.HhrFichaDialogs.scan();
    expect(fab.getAttribute('aria-expanded')).toBe('false');
  });

  it('no dispara reapertura cuando Fármacos solo queda cubierto con aria-hidden por otra confirmación (DEC-206)', async () => {
    document.body.insertAdjacentHTML('beforeend', buildRxModal({ drug: 'Paracetamol 500 mg' }));
    const root = document.querySelector('.MuiDialog-root');
    const fab = document.createElement('button');
    fab.className = 'MuiSpeedDial-fab';
    fab.setAttribute('aria-expanded', 'false');
    const fabClicks = vi.fn();
    fab.addEventListener('click', fabClicks);
    document.body.append(fab);
    globalThis.HhrFichaDialogs.scan();

    // Arma envío, pero el formulario sigue conectado y solo recibe aria-hidden al cubrirse por una confirmación.
    root.querySelectorAll('form')[1].dispatchEvent(new Event('submit', { bubbles: true }));
    root.setAttribute('aria-hidden', 'true');
    globalThis.HhrFichaDialogs.scan();
    await vi.advanceTimersByTimeAsync(250);
    expect(fabClicks).not.toHaveBeenCalled();
  });
});
