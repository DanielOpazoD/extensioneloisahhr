// Eloísa's dialogs in the view's language: a form says the patient, the time and its characters; a question that
// deletes marks that action and leaves the focus on the way back.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';

beforeEach(async () => {
  vi.resetModules();
  document.documentElement.dataset.hhrFichaTheme = 'compact';
  document.body.innerHTML = '<div id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root"><div class="MuiStack-root">' +
    '<p class="MuiTypography-root">Paciente Sintético</p></div></div></div></div>';
  globalThis.requestAnimationFrame = callback => { callback(); return 1; };
  await import('../../../extension/ficha/hhr-ficha-dialogs.js?' + Math.random());
});
afterEach(() => { document.body.innerHTML = ''; delete document.documentElement.dataset.hhrFichaTheme; });

const dialogs = () => globalThis.HhrFichaDialogs;

describe('diálogos de Eloísa', () => {
  it('oculta Protocolo de investigación solo en el editor y conserva el valor de Eloísa (DEC-027)', () => {
    const checkbox = '<label class="MuiFormControlLabel-root"><input type="checkbox" checked>Protocolo de investigación</label>';
    document.body.insertAdjacentHTML('beforeend', `
      <div class="MuiDialog-paper" id="evo"><h2 class="MuiDialogTitle-root">Valoración</h2><textarea></textarea>
        ${checkbox}<label><input type="checkbox">Otra opción</label></div>
      <div class="MuiDialog-paper" id="other"><h2 class="MuiDialogTitle-root">Alergias</h2><textarea></textarea>${checkbox}</div>`);
    dialogs().scan();
    const hidden = [...document.querySelectorAll('[data-hhr-research-protocol]')];
    expect(hidden).toEqual([document.querySelector('#evo label')]);
    expect(hidden[0].querySelector('input').checked).toBe(true);
    delete document.documentElement.dataset.hhrFichaTheme;
    dialogs().scan();
    expect(document.querySelector('[data-hhr-research-protocol]')).toBeNull();
  });

  it('un formulario dice el paciente, la hora y cuántos caracteres lleva su texto', () => {
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
      <div class="MuiStack-root"><h2 id="form-dialog-title" class="MuiDialogTitle-root">Evolución</h2></div><hr class="MuiDivider-root">
      <div class="MuiDialogContent-root"><div class="MuiFormControl-root"><textarea>Paciente estable.</textarea></div></div></div>`);
    const paper = document.querySelector('.MuiDialog-paper');
    dialogs().mark(paper);
    expect(paper.hasAttribute('data-hhr-form-dialog')).toBe(true);
    expect(document.getElementById('form-dialog-title').dataset.hhrFormContext).toMatch(/^Paciente Sintético · \d{2}:\d{2}$/);
    expect(document.querySelector('.MuiFormControl-root').dataset.hhrChars).toBe('17 caracteres');
    const field = document.querySelector('textarea');
    field.maxLength = 2000;
    expect(dialogs().count(field)).toBe('17 / 2.000');
  });

  it('en una pregunta que elimina, marca esa acción y deja el foco en Cancelar', () => {
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper" role="dialog"><h2 class="MuiDialogTitle-root">¿Eliminar la indicación?</h2>
      <div class="MuiDialogContent-root"><p>Se eliminará.</p></div><div class="MuiDialogActions-root"><button>Eliminar</button><button>Cancelar</button></div></div>`);
    const paper = document.querySelector('.MuiDialog-paper');
    dialogs().mark(paper);
    const [remove, cancel] = paper.querySelectorAll('button');
    expect(remove.dataset.hhrConfirm).toBe('danger');
    expect(document.activeElement).toBe(cancel);
  });

  it('«Sí» a una pregunta que descarta también es la acción peligrosa; una que no borra no se marca', () => {
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper" id="a"><h2 class="MuiDialogTitle-root">¿Descartar Evolución?</h2>
      <div class="MuiDialogActions-root"><button>Sí</button><button>No</button></div></div>
      <div class="MuiDialog-paper" id="b"><h2 class="MuiDialogTitle-root">Validar tratamiento</h2>
      <div class="MuiDialogActions-root"><button>Continuar</button><button>Salir</button></div></div>`);
    dialogs().mark(document.getElementById('a'));
    dialogs().mark(document.getElementById('b'));
    expect(document.querySelector('#a button').dataset.hhrConfirm).toBe('danger');
    expect(document.querySelector('#b [data-hhr-confirm]')).toBeNull();
  });

  it('reclasifica el mismo cuadro de formulario a confirmación y de vuelta sin residuos (DEC-066)', () => {
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper" role="dialog">
      <h2 class="MuiDialogTitle-root">Evolución</h2><div class="MuiFormControl-root"><textarea>Prueba</textarea></div>
      <div class="MuiDialogActions-root"><button>Cancelar</button><button>Guardar</button></div></div>`);
    const paper = document.querySelector('.MuiDialog-paper');
    const title = paper.querySelector('h2'), action = paper.querySelector('button:last-child');
    const field = paper.querySelector('textarea');
    dialogs().scan();
    expect(title.dataset.hhrFormContext).toContain('Paciente Sintético');
    field.remove();
    title.textContent = '¿Descartar cambios?';
    action.textContent = 'Confirmar';
    dialogs().scan();
    expect(paper.hasAttribute('data-hhr-confirm-dialog')).toBe(true);
    expect(action.dataset.hhrConfirm).toBe('danger');
    expect(paper.hasAttribute('data-hhr-form-dialog')).toBe(false);
    expect(paper.querySelector('[data-hhr-form-context],[data-hhr-chars]')).toBeNull();
    title.textContent = 'Evolución';
    paper.querySelector('.MuiFormControl-root').append(field);
    action.textContent = 'Guardar';
    dialogs().scan();
    expect(paper.querySelector('[data-hhr-dialog-part="header"]')).toBe(title);
    expect(paper.hasAttribute('data-hhr-confirm-dialog')).toBe(false);
    expect(action.hasAttribute('data-hhr-confirm')).toBe(false);
    field.value = 'Cambio';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(field.parentElement.dataset.hhrChars).toBe('6 caracteres');
    delete document.documentElement.dataset.hhrFichaTheme;
    dialogs().scan();
    expect(document.querySelector('[data-hhr-form-dialog],[data-hhr-form-context],[data-hhr-chars]')).toBeNull();
    expect(field.value).toBe('Cambio');
  });

  it('no duplica el contador de caracteres si Eloísa ya muestra uno nativo como 0/4000 (DEC-065)', () => {
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title">
      <div class="MuiStack-root"><h2 id="form-dialog-title" class="MuiDialogTitle-root">Indicaciones - Fármacos</h2></div>
      <div class="MuiDialogContent-root">
        <div class="MuiFormControl-root" id="native-count"><textarea>Tomar con agua.</textarea><p class="MuiFormHelperText-root">15/4000</p></div>
        <div class="MuiFormControl-root" id="plain-hint"><textarea>Nota breve.</textarea><p class="MuiFormHelperText-root">Actualizado 02/12/2026</p></div>
      </div></div>`);
    const paper = document.querySelector('.MuiDialog-paper');
    dialogs().mark(paper);
    expect(document.getElementById('native-count').hasAttribute('data-hhr-chars')).toBe(false);
    expect(document.getElementById('plain-hint').dataset.hhrChars).toBe('11 caracteres');
    const nativeField = document.querySelector('#native-count textarea');
    nativeField.value = 'Tomar con agua tibia.';
    nativeField.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.getElementById('native-count').hasAttribute('data-hhr-chars')).toBe(false);
  });

  it('unifica todos los diálogos, confirmaciones y listas de Alta y limpia marcas al salir (DEC-065)', async () => {
    await import('../../../extension/ficha/hhr-ficha-discharge.js?' + Math.random());
    document.body.insertAdjacentHTML('beforeend', `
      <main data-hhr-ficha-view="discharge"><div class="MuiPaper-root"><div class="MuiStepper-root"></div></div><div class="MuiPaper-root"></div></main>
      <div class="MuiDialog-root" id="rx"><div class="MuiDialog-paper" role="dialog">
        <div class="MuiStack-root"><h2 id="form-dialog-title">Indicaciones - Fármacos</h2><div class="MuiStack-root"><button class="MuiIconButton-root">×</button></div></div>
        <div class="MuiDialogContent-root"><div class="MuiStack-root">
          <div class="MuiStack-root"><p>Última actualización 02/12/2026</p><form class="MuiStack-root">
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Peso[kg]</label><input value="74"></div>
            <p>IMC: 26,2</p><button class="MuiIconButton-root" aria-label="Editar">✎</button></form></div>
          <div class="MuiTabs-root"><button role="tab">Medicamento</button><button role="tab">Dilución</button><button role="tab">Indicaciones Libres</button></div>
          <form><textarea></textarea><div><button class="MuiButton-root">AGREGAR</button></div></form>
        </div></div></div></div>
      <div class="MuiDialog-root" id="nopharma"><div class="MuiDialog-paper" role="dialog">
        <h2 class="MuiDialogTitle-root">Producto no Farmacológico</h2><button class="MuiIconButton-root">×</button>
        <div class="MuiDialogContent-root"><form><input value="2"></form></div>
        <div class="MuiDialogActions-root"><button class="MuiButton-root">ELIMINAR</button><button class="MuiButton-root">GUARDAR</button></div></div></div>
      <div class="MuiDialog-root" id="confirm"><div class="MuiDialog-paper" role="dialog">
        <h2 class="MuiDialogTitle-root">¿Descartar alta médica?</h2>
        <div class="MuiDialogActions-root"><button class="MuiButton-root">DESCARTAR</button><button class="MuiButton-root">CANCELAR</button></div></div></div>
      <div class="MuiPopper-root MuiAutocomplete-popper"><div class="MuiAutocomplete-paper"><ul role="listbox"><li role="option">Ibuprofeno</li></ul></div></div>
      <div class="MuiDialog-root" id="sig"><div class="MuiDialog-paper" role="dialog">
        <div class="MuiStack-root"><h6 class="MuiTypography-root">Confirmar firma</h6><p>Fecha y hora: 02-12-2026</p></div>
        <div class="MuiDialogContent-root"><p>Evolución</p></div></div></div>`);
    globalThis.HhrFichaDischarge.refresh(document.querySelector('main'));
    expect(document.querySelector('#rx .MuiDialog-paper').getAttribute('data-hhr-discharge')).toBe('prescription-dialog');
    expect(document.querySelector('#rx [data-hhr-discharge-part="anthropometry"]')).not.toBeNull();
    expect(document.querySelector('#rx [data-hhr-discharge-part="anthro-meta"]')?.textContent).toContain('Última actualización');
    expect(document.querySelector('#rx [data-hhr-discharge-part="anthro-imc"]')?.textContent).toBe('IMC: 26,2');
    expect(document.querySelector('#rx [data-hhr-discharge-part="anthro-action"]')).not.toBeNull();
    expect(document.querySelector('#rx [data-hhr-discharge-has-footer]')).not.toBeNull();
    expect(document.querySelector('#rx .MuiButton-root').getAttribute('data-hhr-discharge-words')).toBe('Agregar');
    expect(document.querySelector('#nopharma .MuiDialog-paper').getAttribute('data-hhr-discharge')).toBe('dialog');
    expect(document.querySelector('#nopharma [data-hhr-discharge-part="close"]')).not.toBeNull();
    expect(document.querySelector('#nopharma .MuiDialogActions-root').hasAttribute('data-hhr-form-footer')).toBe(true);
    expect(document.querySelector('#nopharma button.MuiButton-root').hasAttribute('data-hhr-discharge-danger')).toBe(true);
    expect(document.querySelector('#confirm .MuiDialog-paper').getAttribute('data-hhr-discharge')).toBe('confirm-dialog');
    expect(document.querySelector('#confirm [data-hhr-discharge-words]')).toBeNull();
    expect(document.querySelector('.MuiAutocomplete-paper').getAttribute('data-hhr-discharge-menu')).toBe('list');
    expect(document.querySelector('#sig .MuiDialog-paper').getAttribute('data-hhr-discharge')).toBeNull();
    document.documentElement.dataset.hhrFichaTheme = 'off';
    globalThis.HhrFichaDischarge.refresh(null);
    expect(document.querySelector('[data-hhr-discharge],[data-hhr-discharge-part],[data-hhr-discharge-menu],[data-hhr-form-footer]')).toBeNull();
  });

  it('compacta la tabla de Receta de Alta (Indication, triángulo de Tiempo, chip Alta y LEER MÁS) y revierte al salir (DEC-068)', async () => {
    await import('../../../extension/ficha/hhr-ficha-order-details.js?' + Math.random());
    await import('../../../extension/ficha/hhr-ficha-discharge.js?' + Math.random());
    document.body.insertAdjacentHTML('beforeend', `
      <main data-hhr-ficha-view="discharge"><div>
        <div class="MuiPaper-root"><div class="MuiStepper-root"><div class="MuiStep-root"><span class="MuiStepLabel-label Mui-active">Tratamiento</span></div></div></div>
        <div class="MuiPaper-root"><form></form><div class="MuiGrid-container">
          <div class="MuiGrid-item"><h6>Receta de Alta</h6></div>
          <div class="MuiGrid-item"><section><div class="MuiCard-root">
            <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Fármacos</span></div>
            <div class="MuiCardContent-root"><table><thead><tr>
              <th><p>Tiempo</p></th><th><p>Indication</p></th><th><p>Posología</p></th><th><p>Acciones</p></th>
            </tr></thead><tbody>
              <tr>
                <td><div><svg data-testid="ChangeHistoryRoundedIcon"></svg><div><span>0</span></div></div></td>
                <td><div class="MuiStack-root"><span class="MuiTypography-root">Ibuprofeno 400 mg</span><div class="MuiStack-root"><div class="MuiChip-root"><span class="MuiChip-label">Alta</span></div></div></div></td>
                <td><div><span class="MuiTypography-root">1 cada 8 h...</span><div><button type="button" class="MuiButton-root">LEER MÁS</button></div></div></td>
                <td><button type="button" class="MuiIconButton-root">⋮</button></td>
              </tr>
              <tr>
                <td><div><svg data-testid="ChangeHistoryRoundedIcon"></svg><div><span>1</span></div></div></td>
                <td><div class="MuiStack-root"><span class="MuiTypography-root">Amoxicilina</span><div class="MuiStack-root"><div class="MuiChip-root"><span class="MuiChip-label">Antimic.</span></div></div></div></td>
                <td><span>1 cada 12 h</span></td>
                <td><button type="button" class="MuiIconButton-root">⋮</button></td>
              </tr>
            </tbody></table></div>
          </div></section></div>
          <div class="MuiGrid-item"><section><div class="MuiCard-root">
            <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Producto no Farmacológico</span></div>
          </div></section></div>
        </div></div></div></main>`);
    globalThis.HhrFichaDischarge.refresh(document.querySelector('main'));
    expect(document.querySelector('[data-hhr-discharge-head]')?.getAttribute('data-hhr-discharge-head')).toBe('Indicación');
    expect([...document.querySelectorAll('[data-hhr-discharge-time]')].map(el => el.getAttribute('data-hhr-discharge-time'))).toEqual(['days', 'one']);
    expect([...document.querySelectorAll('[data-hhr-discharge-chip]')].map(el => el.getAttribute('data-hhr-discharge-chip'))).toEqual(['alta', 'atb']);
    expect(document.querySelectorAll('[data-hhr-discharge-order="order-marker-stack"]').length).toBe(2);
    expect(document.querySelector('[data-hhr-discharge-disclosure]')?.getAttribute('data-hhr-discharge-words')).toBe('Leer más');
    expect(document.querySelector('[data-hhr-title-case]')?.textContent).toBe('Producto no Farmacológico');
    globalThis.HhrFichaDischarge.refresh(null);
    expect(document.querySelector('[data-hhr-discharge-head],[data-hhr-discharge-time],[data-hhr-discharge-chip],[data-hhr-discharge-disclosure],[data-hhr-title-case]')).toBeNull();
  });

  it('unifica formularios del Resumen, diálogos de detalle, menús, pickers y toasts en Compacto y limpia al salir (DEC-066)', () => {
    document.body.insertAdjacentHTML('beforeend', `
      <main></main>
      <div class="MuiDialog-root" id="rx-summary"><div class="MuiDialog-paper" role="dialog">
        <div class="MuiStack-root"><h2 id="form-dialog-title">Indicaciones - Fármacos</h2><div class="MuiStack-root"><button class="MuiIconButton-root">×</button></div></div>
        <div class="MuiDialogContent-root"><div class="MuiStack-root">
          <div class="MuiStack-root"><p>Última actualización 02/12/2026</p><form class="MuiStack-root">
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Peso[kg]</label><input value="70"></div>
            <p>IMC: 24,2</p><button class="MuiIconButton-root">✎</button></form></div>
          <div class="MuiTabs-root"><button role="tab">Medicamento</button><button role="tab">Dilución</button></div>
          <form><div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Dosis</label><input></div>
            <div><button class="MuiButton-root">AGREGAR</button></div></form>
        </div></div></div></div>
      <div class="MuiDialog-root" id="readonly"><div class="MuiDialog-paper" role="dialog">
        <h2 class="MuiDialogTitle-root">Detalle de indicación</h2><button class="MuiIconButton-root">×</button>
        <div class="MuiDialogContent-root"><p>Administrar con alimentos.</p></div>
        <div class="MuiDialogActions-root"><button class="MuiButton-root">CERRAR</button></div></div></div>
      <div class="MuiDialog-root" id="history-detail"><div class="MuiDialog-paper" role="dialog">
        <h2 class="MuiDialogTitle-root">Historial de signos vitales</h2><button class="MuiIconButton-root">×</button>
        <div class="MuiDialogContent-root"><table><thead><tr><th>Hora</th><th>FC</th></tr></thead><tbody><tr><td>08:00</td><td>76</td></tr></tbody></table></div></div></div>
      <div class="MuiModal-root"><div class="MuiMenu-paper"><ul role="menu"><li role="menuitem">Ver historial</li></ul></div></div>
      <div class="MuiPopper-root MuiPickersPopper-root"><div class="MuiPopover-paper"><div class="MuiPickersLayout-root"><div class="MuiDateCalendar-root"></div></div></div></div>
      <div class="MuiSnackbar-root"><div class="MuiAlert-root MuiAlert-standardSuccess" role="alert">Indicación guardada</div></div>`);
    dialogs().scan();
    expect(document.querySelector('#rx-summary [data-hhr-dialog-part="anthropometry"]')).not.toBeNull();
    expect(document.querySelector('#rx-summary [data-hhr-dialog-part="anthro-imc"]')?.textContent).toBe('IMC: 24,2');
    expect(document.querySelector('#rx-summary [data-hhr-form-footer]')).not.toBeNull();
    expect(document.querySelector('#rx-summary [data-hhr-dialog-has-footer]')).not.toBeNull();
    expect(document.querySelector('#rx-summary .MuiButton-root').getAttribute('data-hhr-dialog-words')).toBe('Agregar');
    expect(document.querySelector('#readonly .MuiDialog-paper').hasAttribute('data-hhr-confirm-dialog')).toBe(true);
    expect(document.querySelector('#history-detail .MuiDialog-paper').hasAttribute('data-hhr-detail-dialog')).toBe(true);
    expect(document.querySelector('#history-detail [data-hhr-dialog-part="close"]')).not.toBeNull();
    expect(document.querySelector('.MuiMenu-paper').getAttribute('data-hhr-ficha-menu')).toBe('menu');
    expect(document.querySelector('.MuiPopover-paper').hasAttribute('data-hhr-ficha-picker')).toBe(true);
    expect(document.querySelector('.MuiAlert-root').hasAttribute('data-hhr-ficha-toast')).toBe(true);
    document.body.insertAdjacentHTML('beforeend',
      '<div id="menu-appbar" class="MuiPopover-root MuiMenu-root MuiModal-root"><div class="MuiPaper-root MuiPopover-paper MuiMenu-paper">' +
      '<ul role="menu" class="MuiMenu-list"><div class="MuiBox-root"><p>Profesional Sintético</p><p>Médico</p><p>Hospital de Prueba</p></div>' +
      '<hr class="MuiDivider-root"><div class="MuiBox-root"><li role="menuitem"><p>Añadir cuenta</p></li>' +
      '<li role="menuitem"><p>Cerrar sesión</p></li></div></ul></div></div>');
    dialogs().scan();
    expect(document.querySelector('#menu-appbar .MuiMenu-paper').hasAttribute('data-hhr-ficha-menu')).toBe(false);
    document.documentElement.dataset.hhrFichaTheme = 'off';
    dialogs().scan();
    expect(document.querySelector('[data-hhr-detail-dialog],[data-hhr-dialog-part],[data-hhr-ficha-menu],[data-hhr-ficha-picker],[data-hhr-ficha-toast]')).toBeNull();
  });

  it('omite marcas genéricas de menú en #menu-appbar también dentro de Alta (DEC-075)', async () => {
    await import('../../../extension/ficha/hhr-ficha-discharge.js?' + Math.random());
    document.body.insertAdjacentHTML('beforeend', `
      <main data-hhr-ficha-view="discharge"><div class="MuiPaper-root"><div class="MuiStepper-root"></div></div><div class="MuiPaper-root"></div></main>
      <div id="menu-appbar" class="MuiPopover-root MuiMenu-root MuiModal-root"><div class="MuiPaper-root MuiPopover-paper MuiMenu-paper">
        <ul role="menu" class="MuiMenu-list"><div class="MuiBox-root"><p>Profesional Sintético</p></div>
        <hr class="MuiDivider-root"><div class="MuiBox-root"><li role="menuitem"><p>Cerrar sesión</p></li></div></ul></div></div>`);
    globalThis.HhrFichaDischarge.refresh(document.querySelector('main'));
    expect(document.querySelector('#menu-appbar .MuiMenu-paper').hasAttribute('data-hhr-discharge-menu')).toBe(false);
  });

  it('mantiene el cursor al editar texto preexistente en Alta aunque el formulario resincronice el valor o salte la selección (DEC-074)', async () => {
    vi.stubGlobal('localStorage', createPageStorage());
    onTestFinished(() => vi.unstubAllGlobals());
    delete globalThis.HhrFichaDischargeCaretMain;
    await import('../../../extension/ficha/hhr-ficha-discharge-caret-main.js?caret=' + Math.random());
    await import('../../../extension/ficha/hhr-ficha-discharge.js?' + Math.random());
    document.body.insertAdjacentHTML('beforeend', `
      <main data-hhr-ficha-view="discharge">
        <div class="MuiPaper-root"><div class="MuiStepper-root"><span class="MuiStepLabel-label Mui-active">Tratamiento</span></div></div>
        <div class="MuiPaper-root"><form>
          <div class="MuiFormControl-root"><label class="MuiInputLabel-root" for="alta-evo">Evolución*</label>
            <textarea id="alta-evo">Paciente de prueba evoluciona favorablemente.</textarea></div>
        </form></div>
      </main>`);
    globalThis.HhrFichaDischarge.refresh(document.querySelector('main'));
    const field = document.getElementById('alta-evo');
    field.focus();
    field.setSelectionRange(18, 18);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    // Capa 1 (MAIN): una resincronización programática de .value no desplaza el cursor al final.
    field.value = field.value;
    expect([field.selectionStart, field.selectionEnd]).toEqual([18, 18]);
    field.value = field.value + '  ';
    expect([field.selectionStart, field.selectionEnd]).toEqual([18, 18]);
    // Capa 2 (ISOLATED): un salto no solicitado de la selección hasta el final se revierte al instante.
    const len = field.value.length;
    field.setSelectionRange(len, len);
    document.dispatchEvent(new Event('selectionchange'));
    expect([field.selectionStart, field.selectionEnd]).toEqual([18, 18]);
    // Un salto explícito con tecla End sí se respeta.
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    field.setSelectionRange(len, len);
    document.dispatchEvent(new Event('selectionchange'));
    expect([field.selectionStart, field.selectionEnd]).toEqual([len, len]);
    // Al desactivar Compacto no interfiere con el comportamiento nativo.
    document.documentElement.dataset.hhrFichaTheme = 'off';
    globalThis.HhrFichaDischarge.refresh(null);
    field.setSelectionRange(10, 10);
    field.value = 'Texto reemplazado en modo original.';
    expect(field.selectionStart).toBe(field.value.length);
  });

  it('protege el cursor también en diálogos clínicos y campos inline de Entrega/Alertas, y se apaga en Eloísa original (DEC-079)', async () => {
    vi.stubGlobal('localStorage', createPageStorage());
    onTestFinished(() => vi.unstubAllGlobals());
    await import('../../../extension/ficha/hhr-ficha-discharge-caret-main.js');
    document.body.innerHTML =
      '<div class="MuiDialog-paper"><textarea id="dlg-note"></textarea></div>' +
      '<section id="shiftChangeEntrySection"><input id="handoff-note" type="text"></section>';
    const dlgNote = document.getElementById('dlg-note');
    dlgNote.value = 'Evolución ficticia de prueba en edición.';
    dlgNote.focus();
    dlgNote.setSelectionRange(12, 12);
    dlgNote.value = dlgNote.value;
    expect([dlgNote.selectionStart, dlgNote.selectionEnd]).toEqual([12, 12]);

    const handoffNote = document.getElementById('handoff-note');
    handoffNote.value = 'Observación de entrega de prueba.';
    handoffNote.focus();
    handoffNote.setSelectionRange(8, 8);
    handoffNote.value = handoffNote.value + ' ';
    expect([handoffNote.selectionStart, handoffNote.selectionEnd]).toEqual([8, 8]);

    document.documentElement.dataset.hhrFichaTheme = 'off';
    dlgNote.focus();
    dlgNote.setSelectionRange(6, 6);
    dlgNote.value = 'Texto reemplazado en modo original.';
    expect(dlgNote.selectionStart).toBe(dlgNote.value.length);
  });

  it('estiliza diálogos de confirmación en listas/cuidados y normaliza botones en mayúsculas (DEC-078)', () => {
    delete document.documentElement.dataset.hhrFichaTheme;
    document.documentElement.setAttribute('data-hhr-worklist-page', '');
    try {
      document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-paper" role="dialog">
        <form><h2 class="MuiDialogTitle-root">¿Descartar registro?</h2>
        <div class="MuiDialogContent-root"><p class="MuiDialogContentText-root">Se perderá el cambio.</p></div>
        <div class="MuiDialogActions-root"><button type="button" class="MuiButton-root">CANCELAR</button>
        <button type="submit" class="MuiButton-root MuiButton-contained">CONTINUAR</button></div></form></div></div>`);
      dialogs().scan();
      const paper = document.querySelector('.MuiDialog-paper');
      expect(paper.hasAttribute('data-hhr-confirm-dialog')).toBe(true);
      const buttons = [...paper.querySelectorAll('.MuiButton-root')];
      expect(buttons.map(btn => btn.getAttribute('data-hhr-dialog-words'))).toEqual(['Cancelar', 'Continuar']);
      expect(buttons[1].getAttribute('data-hhr-confirm')).toBe('danger');
    } finally {
      document.documentElement.removeAttribute('data-hhr-worklist-page');
    }
  });

  it('con la vista desactivada no marca nada', () => {
    document.documentElement.dataset.hhrFichaTheme = 'off';
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper"><h2 class="MuiDialogTitle-root">¿Eliminar?</h2>
      <div class="MuiDialogActions-root"><button>Eliminar</button><button>Cancelar</button></div></div>`);
    dialogs().mark(document.querySelector('.MuiDialog-paper'));
    expect(document.querySelector('[data-hhr-confirm]')).toBeNull();
  });

  it('ignora tooltips al entrar y salir de body, omite refreshDialogs ocioso y reutiliza formateadores (DEC-091)', async () => {
    const rafCalls = vi.fn(cb => { cb(); return 1; });
    const prevRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = rafCalls;
    const prevDischarge = globalThis.HhrFichaDischarge;
    const refreshDialogs = vi.fn();
    globalThis.HhrFichaDischarge = { ...prevDischarge, refreshDialogs };
    try {
      // Escaneo inicial sin diálogos no debe invocar refreshDialogs ocioso.
      dialogs().scan();
      expect(refreshDialogs).not.toHaveBeenCalled();

      // Agregar y quitar tooltips en document.body no programa ningún scan.
      rafCalls.mockClear();
      const tip = document.createElement('div');
      tip.className = 'MuiPopper-root MuiTooltip-popper';
      tip.setAttribute('role', 'tooltip');
      tip.textContent = 'Ayuda';
      document.body.append(tip);
      await Promise.resolve();
      tip.remove();
      await Promise.resolve();
      expect(rafCalls).not.toHaveBeenCalled();
      expect(refreshDialogs).not.toHaveBeenCalled();

      // La apertura se procesa antes de pintar. Solo el cierre solicita un cuadro de limpieza.
      const modal = document.createElement('div');
      modal.className = 'MuiDialog-root MuiModal-root';
      modal.innerHTML = `<div class="MuiDialog-paper"><h2 id="form-dialog-title" class="MuiDialogTitle-root">Evolución</h2>
        <div class="MuiDialogContent-root"><div class="MuiFormControl-root"><textarea maxlength="500"></textarea></div></div></div>`;
      document.body.append(modal);
      await Promise.resolve();
      expect(rafCalls).not.toHaveBeenCalled();
      expect(refreshDialogs).toHaveBeenCalledTimes(1);
      expect(modal.querySelector('.MuiDialog-paper').hasAttribute('data-hhr-form-dialog')).toBe(true);

      modal.remove();
      await Promise.resolve();
      expect(rafCalls).toHaveBeenCalledTimes(1);
      expect(refreshDialogs).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.HhrFichaDischarge = prevDischarge;
    }
  });

  it('traslada Trazabilidad del paciente al cuadro desplegable de «Ver más información» y revierte en Eloísa original (DEC-093)', () => {
    const submitted = vi.fn(event => event.preventDefault());
    const closed = vi.fn();
    document.body.innerHTML =
      '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
      '<form id="trace-form"><button type="submit" aria-label="Trazabilidad del paciente" data-hhr-bar-tool="trace"><svg></svg></button></form>' +
      '</div></div></header>' +
      '<div class="MuiModal-root"><div class="MuiDialog-paper" role="dialog">' +
      '<button type="button" class="MuiIconButton-root" aria-label="close">×</button>' +
      '<div class="MuiDialogContent-root">' +
      '<h6>Información General</h6><div class="MuiStack-root"><p>Nombre:</p><p>Paciente Sintético</p></div>' +
      '<h6>Información de contacto</h6><div class="MuiStack-root"><p>Teléfono fijo:</p><p>Sin información</p></div>' +
      '<h6>Información de hospitalización</h6><div class="MuiStack-root"><p>Ubicación:</p><p>AMQI Neo1</p></div>' +
      '</div></div></div>';
    document.getElementById('trace-form').addEventListener('submit', submitted);
    document.querySelector('.MuiDialog-paper > button.MuiIconButton-root').addEventListener('click', closed);

    dialogs().scan();
    const traceAction = document.querySelector('.MuiDialog-paper[data-hhr-patient-details] [data-hhr-detail-trace]');
    expect(traceAction?.textContent).toBe('Trazabilidad del paciente');

    traceAction.click();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(submitted).toHaveBeenCalledTimes(1);

    // Al volver a «Eloísa original» la acción trasladada desaparece del cuadro.
    document.documentElement.dataset.hhrFichaTheme = 'off';
    dialogs().scan();
    expect(document.querySelector('[data-hhr-detail-actions],[data-hhr-detail-trace]')).toBeNull();
  });

  it('marca menús, pickers y avisos también en listas de trabajo y Ejecución de cuidados sin afectar Eloísa original (DEC-117)', () => {
    delete document.documentElement.dataset.hhrFichaTheme;
    document.body.innerHTML =
      '<div class="MuiModal-root"><div class="MuiMenu-paper"><ul role="menu"><li role="menuitem">Ver detalle</li></ul></div></div>' +
      '<div class="MuiPopper-root"><div class="MuiPopover-paper"><div class="MuiPickersLayout-root"><div class="MuiDateCalendar-root"></div></div></div></div>' +
      '<div class="MuiSnackbar-root"><div class="MuiAlert-root MuiAlert-standardSuccess" role="alert">Guardado</div></div>';

    for (const rootAttr of ['data-hhr-worklist-page', 'data-hhr-care-owns-view']) {
      document.documentElement.removeAttribute('data-hhr-worklist-page');
      document.documentElement.removeAttribute('data-hhr-care-owns-view');
      document.documentElement.setAttribute(rootAttr, '');
      dialogs().scan();
      expect(document.querySelector('.MuiMenu-paper')?.getAttribute('data-hhr-ficha-menu')).toBe('menu');
      expect(document.querySelector('.MuiPopover-paper')?.hasAttribute('data-hhr-ficha-picker')).toBe(true);
      expect(document.querySelector('.MuiAlert-root')?.hasAttribute('data-hhr-ficha-toast')).toBe(true);
    }

    // Si el responsable elige «Eloísa original» (`theme = off`), no se marca ningún portal.
    document.documentElement.dataset.hhrFichaTheme = 'off';
    dialogs().scan();
    expect(document.querySelector('[data-hhr-ficha-menu],[data-hhr-ficha-picker],[data-hhr-ficha-toast]')).toBeNull();
    document.documentElement.removeAttribute('data-hhr-worklist-page');
    document.documentElement.removeAttribute('data-hhr-care-owns-view');
  });

  it('retira solo la entrega confirmada y deja de ocultarla si Rayen recicla su fila (DEC-018)', async () => {
    const originalPath = location.pathname;
    history.replaceState(null, '', '/dashboard/encounter-list/123');
    document.body.innerHTML = '<main><div id="shiftChangeObservation"><div data-hhr-entry-row>' +
      '<div>Observación de prueba</div><div><button aria-label="Archivar"></button></div></div></div></main>';
    const spy = vi.spyOn(document, 'addEventListener');
    await import('../../../extension/ficha/hhr-ficha-dialogs.js?archive=' + Math.random());
    const clicks = spy.mock.calls.filter(([type]) => type === 'click').map(([, fn]) => fn);
    spy.mockRestore();
    const row = document.querySelector('[data-hhr-entry-row]');
    const button = row.querySelector('button');
    const press = () => clicks.forEach(fn => fn({ type:'click', target:button, isTrusted:true }));
    const toast = (text, kind = 'Success') => {
      document.body.insertAdjacentHTML('beforeend', '<div class="MuiSnackbar-root"><div class="MuiAlert-root MuiAlert-standard' +
        kind + '">' + text + '</div></div>');
      dialogs().scan();
    };
    const refresh = vi.fn();
    row.addEventListener('hhr:handoff-archived', refresh);
    try {
      toast('Observación de entrega de turno archivada');
      press();
      toast('Guardado');
      toast('Error al archivar', 'Error');
      toast('Observación archivada');
      expect(refresh).not.toHaveBeenCalled();
      expect(dialogs().archivedHandoff(row)).toBe(false);
      press();
      toast('Se archivó la observación de entrega de turno');
      dialogs().scan();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(dialogs().archivedHandoff(row)).toBe(true);
      row.firstElementChild.textContent = 'Otra observación';
      expect(dialogs().archivedHandoff(row)).toBe(false);
      expect(row.querySelector('button')).toBe(button);
    } finally {
      history.replaceState(null, '', originalPath);
      dialogs().dispose();
    }
  });

  it.each(['aceptada','rechazada','verificada','agotada'])('resalta la evolución solo tras confirmación %s (DEC-118)', async result => {
    const accepted = result === 'aceptada';
    const checking = result === 'verificada' || result === 'agotada';
    let resolve;
    if (checking) vi.stubGlobal('HhrFichaDialogParts',{...globalThis.HhrFichaDialogParts,
      verifySignature:vi.fn(() => new Promise(done => { resolve = done; }))});
    vi.useFakeTimers();
    const afterWrite = vi.fn();
    vi.stubGlobal('HhrFichaLoadingStage', { live: { afterWrite } });
    onTestFinished(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
    history.replaceState(null, '', '/dashboard/encounter-list/141121');
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML =
      '<main><section id="evolution" class="MuiCard-root"><p>Evolución</p></section></main>' +
      '<div class="MuiModal-root"><div class="MuiDialog-paper" role="dialog">' +
      '<div class="MuiStack-root"><h6 class="MuiTypography-root">Confirmar firma</h6><p>Fecha y hora: 07-12-2026</p></div>' +
      '<div class="MuiDialogContent-root"><div class="MuiGrid-container"><p>Modificaste:</p><div><p>Evolución</p></div></div></div>' +
      '<div class="MuiStack-root"><div class="MuiStack-root"><button type="button">Volver</button><button type="submit">Firmar</button></div></div>' +
      '</div></div>';

    const clickHandlers = [];
    const origAdd = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'click' && typeof fn === 'function') clickHandlers.push(fn);
      return origAdd(type, fn, opts);
    });
    await import('../../../extension/ficha/hhr-ficha-dialogs.js?pulse=' + Math.random());
    vi.restoreAllMocks();
    dialogs().scan();

    const signBtn = document.querySelector('button[type="submit"]');
    for (const fn of clickHandlers) fn({ isTrusted: true, type: 'click', target: signBtn });
    const attempt = document.documentElement.getAttribute('data-hhr-pending-sign');
    expect(attempt).toBeTruthy();

    document.querySelector('.MuiModal-root').remove();
    dialogs().scan();
    window.dispatchEvent(new MessageEvent('message', {
      source: window,
      origin: window.location.origin,
      data: {
        type: globalThis.HhrEloisaMap.SIGNATURE_RESULT,
        operation: 'sign',
        episode: '141121',
        attempt,
        accepted,
        http: checking ? 504 : accepted ? 200 : 400,
      },
    }));
    if (checking) {
      await vi.advanceTimersByTimeAsync(700);
      expect(document.querySelector('.hhr-signature-result').textContent).toContain('Verificando la firma');
      expect(afterWrite).not.toHaveBeenCalled();
      if (result === 'verificada') resolve(true);
      await vi.advanceTimersByTimeAsync(result === 'agotada' ? 7400 : 1);
      expect(document.querySelector('.hhr-signature-result').textContent).toContain(
        result === 'verificada' ? 'Firma verificada' : 'Firma sin verificar');
      expect(afterWrite).toHaveBeenCalledTimes(result === 'verificada' ? 1 : 0);
      return;
    }
    await Promise.resolve();
    await Promise.resolve();

    expect(afterWrite).toHaveBeenCalledTimes(accepted ? 1 : 0);
    expect(document.getElementById('evolution')?.hasAttribute('data-hhr-just-saved')).toBe(accepted);
    if (!accepted) {
      expect(document.querySelector('.hhr-signature-result')?.textContent).toContain('No se pudo confirmar la firma.');
      return;
    }
    expect(document.querySelector('.hhr-signature-result')?.textContent).toBe('Evolución firmada.');

    const old = document.getElementById('evolution');
    const replacement = document.createElement('section');
    replacement.id = 'evolution';
    old.after(replacement);
    dialogs().scan();
    expect(document.querySelector('[data-hhr-just-saved]')).toBeNull();
    old.remove();
    vi.advanceTimersByTime(600);
    dialogs().scan();
    expect(replacement.hasAttribute('data-hhr-just-saved')).toBe(true);
    vi.advanceTimersByTime(360);
    expect(replacement.hasAttribute('data-hhr-just-saved')).toBe(false);

    // Un toast verde genérico de Eloísa queda marcado como superseded; un toast de error se mantiene visible.
    document.body.insertAdjacentHTML('beforeend',
      '<div class="MuiSnackbar-root"><div class="MuiAlert-root MuiAlert-standardSuccess" role="alert">Guardado</div></div>' +
      '<div class="MuiSnackbar-root"><div class="MuiAlert-root MuiAlert-standardError" role="alert">Error de red</div></div>' +
      '<div class="MuiSnackbar-root"><div class="MuiAlert-root MuiAlert-filledSuccess" role="alert">Informe listo</div></div>');
    dialogs().scan();
    expect(document.querySelector('.MuiAlert-standardSuccess')?.getAttribute('data-hhr-ficha-toast')).toBe('superseded');
    expect(document.querySelector('.MuiAlert-filledSuccess')?.getAttribute('data-hhr-ficha-toast')).toBe('');
    expect(document.querySelector('.MuiAlert-standardError')?.getAttribute('data-hhr-ficha-toast')).toBe('');

    vi.advanceTimersByTime(1000);
    expect(document.getElementById('evolution')?.hasAttribute('data-hhr-just-saved')).toBe(false);
  });
});

it('no deja que una réplica de tamaño reemplace el contador del texto visible', () => {
  document.body.insertAdjacentHTML('beforeend',
    '<div class="MuiDialog-paper"><h2 class="MuiDialogTitle-root">Nota</h2><div class="MuiFormControl-root">' +
    '<textarea>Texto</textarea><textarea aria-hidden="true"></textarea></div></div>');
  dialogs().scan();
  const host = document.querySelector('.MuiFormControl-root');
  expect(host.dataset.hhrChars).toBe('5 caracteres');
  host.lastElementChild.dispatchEvent(new Event('input', {bubbles:true}));
  expect(host.dataset.hhrChars).toBe('5 caracteres');
});

it.each(['Fecha Hora','Fecha/Hora','Fecha y hora'])('identifica %s tras reordenar el historial y rechaza duplicados', label => {
  document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root"><div class="MuiDialog-paper" role="dialog">
    <h2 class="MuiDialogTitle-root">Historial de signos vitales</h2><button class="MuiIconButton-root">×</button>
    <div class="MuiDialogContent-root"><table><thead><tr><th>FC</th><th>${label}</th><th>PA</th></tr></thead>
    <tbody><tr><td>72</td><td>14-12-2026 06:00</td><td>123/78</td></tr></tbody></table></div></div></div>`);
  const table = document.querySelector('table');
  dialogs().scan();
  expect(table.querySelector('[data-hhr-control-date]')?.cellIndex).toBe(1);
  expect(table.querySelector('[data-hhr-control-day]')?.dataset.hhrControlTime).toBe('06:00');
  const cell = table.tBodies[0].rows[0].cells[0];
  for (const span of ['colSpan','rowSpan']) {
    cell[span] = 2;
    dialogs().scan();
    expect(table.hasAttribute('data-hhr-control-table')).toBe(false);
    cell[span] = 1;
  }
  const duplicate = table.cloneNode(true);
  table.after(duplicate);
  dialogs().scan();
  expect(table.hasAttribute('data-hhr-control-table')).toBe(false);
  duplicate.hidden = true;
  dialogs().scan();
  expect(table.hasAttribute('data-hhr-control-table')).toBe(true);
  duplicate.remove();
  for (const name of ['Fecha Hora','FC']) {
    table.tHead.rows[0].cells[2].textContent = name;
    dialogs().scan();
    expect(table.hasAttribute('data-hhr-control-table')).toBe(false);
    expect(table.tBodies[0].textContent).toContain('123/78');
  }
});

it('themes options arriving in an existing portal without waiting for a second frame', async () => {
  const previous = globalThis.requestAnimationFrame;
  const portal = document.createElement('div');
  portal.className = 'MuiModal-root';
  document.body.append(portal);
  await Promise.resolve();
  const frames = [];
  globalThis.requestAnimationFrame = cb => frames.push(cb);
  try {
    portal.innerHTML = '<div class="MuiMenu-paper"><ul role="menu"></ul></div>';
    await Promise.resolve();
    const paper = portal.firstChild;
    expect(paper.hasAttribute('data-hhr-ficha-menu')).toBe(false);
    paper.firstChild.innerHTML = '<li role="menuitem">Ver detalle</li>';
    await Promise.resolve();
    expect(paper.dataset.hhrFichaMenu).toBe('menu');
    portal.innerHTML = '<div><div class="MuiAutocomplete-paper"><ul role="listbox"></ul></div></div>';
    await Promise.resolve();
    expect(portal.querySelector('.MuiAutocomplete-paper').dataset.hhrFichaMenu).toBe('list');
  } finally {
    globalThis.requestAnimationFrame = previous;
    for (const frame of frames) frame();
    dialogs().dispose();
  }
});

describe('confirmación y verificación de firma en respuestas reales de Eloísa', () => {
  it('acepta respuestas 2xx reales de confirmedEncounterEvent y rechaza errores o conflictos', async () => {
    const originalPath = location.pathname;
    const origFetch = window.fetch;
    const posted = [];
    const onMessage = event => {
      if (event.data?.type === globalThis.HhrEloisaMap.SIGNATURE_RESULT) posted.push(event.data);
    };
    window.addEventListener('message', onMessage);
    const makeResponse = (body, { status = 200, redirected = false, contentType = 'application/json' } = {}) => ({
      ok: status >= 200 && status < 300,
      status,
      redirected,
      headers: { get: name => (String(name).toLowerCase() === 'content-type' ? contentType : '') },
      clone() {
        return {
          json: async () => {
            if (typeof body === 'string') return JSON.parse(body);
            return body;
          },
        };
      },
    });
    let nextResponse = null;
    window.fetch = vi.fn(async () => nextResponse);
    vi.stubGlobal('localStorage', createPageStorage());
    onTestFinished(() => vi.unstubAllGlobals());
    delete globalThis.HhrFichaSignatureMain;
    try {
      await import('../../../extension/ficha/hhr-ficha-signature-main.js?sig=' + Math.random());
      history.replaceState(null, '', '/dashboard/encounter-list/141121');
      const signUrl = 'https://fichamedicoback.rayensalud.cl/api/encounter/141121/encounterEvent/54/confirmedEncounterEvent?healthCarePractitionerRoleId=1';
      const stageUrl = 'https://fichamedicoback.rayensalud.cl/api/encounter/entrySummary/observationEntry/141121';
      const runSign = async (body, opts) => {
        posted.length = 0;
        nextResponse = makeResponse(body, opts);
        document.documentElement.setAttribute('data-hhr-pending-sign', 'att-1');
        await window.fetch(signUrl, { method: 'PUT' });
        await new Promise(resolve => setTimeout(resolve, 10));
        return posted[0];
      };

      expect((await runSign({ id: 54, encounterId: 141121 }))?.accepted).toBe(true);
      expect((await runSign({ enceId: 54 }))?.accepted).toBe(true);
      expect((await runSign({ data: { id: 54 } }))?.accepted).toBe(true);
      expect((await runSign({ confirmed: true }))?.accepted).toBe(true);
      expect((await runSign(54))?.accepted).toBe(true);
      expect((await runSign('', { status: 204 }))?.accepted).toBe(true);
      expect((await runSign({ id: 55, encounterId: 141121 }))?.accepted).toBe(false);
      expect((await runSign({ id: 54, encounterId: 999999 }))?.accepted).toBe(false);
      expect((await runSign({ status: 'error', id: 54 }))?.accepted).toBe(false);
      expect((await runSign({ id: 54 }, { redirected: true }))?.accepted).toBe(false);
      expect((await runSign('<html>login</html>', { contentType: 'text/html' }))?.accepted).toBe(false);
      expect((await runSign({}))?.accepted).toBe(false);

      // Stage extrae enceId o data.encounterEventId sin confundir observationEntry.id con el evento.
      posted.length = 0;
      nextResponse = makeResponse({ id: 999, enceId: 54 });
      document.documentElement.removeAttribute('data-hhr-pending-sign');
      document.documentElement.setAttribute('data-hhr-pending-stage', 'st-1');
      await window.fetch(stageUrl, { method: 'POST' });
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(posted[0]).toMatchObject({ operation: 'stage', accepted: true, event: '54' });
    } finally {
      document.documentElement.removeAttribute('data-hhr-pending-sign');
      document.documentElement.removeAttribute('data-hhr-pending-stage');
      window.removeEventListener('message', onMessage);
      window.fetch = origFetch;
      history.replaceState(null, '', originalPath);
      delete globalThis.HhrFichaSignatureMain;
    }
  });

  it('verifySignature normaliza saltos de línea, tolera un breve retraso y soporta eventos sin evolución', async () => {
    await import('../../../extension/contratos/message-contract.js');
    const types = globalThis.HhrRayenMessageContract.types;
    vi.useFakeTimers();
    const sendMessage = vi.fn();
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    onTestFinished(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

    sendMessage
      .mockResolvedValueOnce({ ok: true, draft: { id: 'd1', text: 'Línea 1\r\nLínea 2  ' } })
      .mockResolvedValueOnce({ verified: false })
      .mockResolvedValueOnce({ verified: true, encId: '141121', event: '54', note: 'Línea 1\nLínea 2' });
    const intent = {
      episode: '141121',
      hasEvolution: true,
      snapshot: { names: { modified: ['Evolución'] } },
      draft: { id: 'd1', event: '', owner: 'p1', ready: Promise.resolve({ ok: true }) },
    };
    const pending = globalThis.HhrFichaDialogParts.verifySignature(intent, '54');
    await vi.advanceTimersByTimeAsync(900);
    expect(await pending).toBe(true);
    expect(sendMessage).toHaveBeenNthCalledWith(2, {
      type: types.EVOLUTION_NOTES_REQUEST, encId: '141121', verifyEvent: '54',
    });

    sendMessage.mockReset();
    sendMessage.mockResolvedValueOnce({ verified: true, encId: '141121', event: '55', note: '' });
    expect(await globalThis.HhrFichaDialogParts.verifySignature({
      episode: '141121', hasEvolution: false, snapshot: { names: { modified: ['Fármacos'] } }, draft: null,
    }, '55')).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith({
      type: types.EVOLUTION_NOTES_REQUEST, encId: '141121', verifyEvent: '55', requireNote: false,
    });
  });

  it('ancla el scroll en suspender/validar/firmar, resetea HhrFichaValidator y acorta el recibo aceptado a 3.5 s (DEC-188)', async () => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    history.replaceState(null, '', '/dashboard/encounter-list/141121');
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    const validatorReset = vi.fn();
    globalThis.HhrFichaValidator = { reset: validatorReset };
    document.body.innerHTML =
      '<main><section id="medicationEntrySection"><div class="MuiCard-root">' +
      '<button type="button" id="btn-validate">Validar tratamiento</button>' +
      '<button type="button" id="btn-suspend" aria-label="Suspender">x</button>' +
      '</div></section></main>' +
      '<div class="MuiModal-root"><div class="MuiDialog-paper" role="dialog">' +
      '<div class="MuiStack-root"><h6 class="MuiTypography-root">Confirmar firma</h6><p>Fecha y hora: 29-12-2026</p></div>' +
      '<div class="MuiDialogContent-root"><div class="MuiGrid-container"><p>Modificaste:</p><div><p>Fármacos</p></div></div></div>' +
      '<div class="MuiStack-root"><div class="MuiStack-root"><button type="button">Volver</button><button type="submit" id="btn-sign">Firmar</button></div></div>' +
      '</div></div>';

    const clickHandlers = [];
    const origAdd = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'click' && typeof fn === 'function') clickHandlers.push(fn);
      return origAdd(type, fn, opts);
    });
    await import('../../../extension/ficha/hhr-ficha-dialogs.js?scroll=' + Math.random());
    vi.restoreAllMocks();
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2400 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 });
    dialogs().scan();

    const trustedClick = target => {
      for (const fn of clickHandlers) fn({ isTrusted: true, type: 'click', target });
    };
    try {
      // 1. Validar tratamiento ancla el scroll y resetea el caché del validador.
      trustedClick(document.getElementById('btn-validate'));
      expect(document.documentElement.hasAttribute('data-hhr-keep-scroll')).toBe(true);
      expect(validatorReset).toHaveBeenCalledTimes(1);

      // Simula que Eloísa saltó el scroll a 0 durante el remontaje; al asentarse el velo, lo restaura ANTES de levantar el velo.
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
      document.dispatchEvent(new CustomEvent('hhr:ficha-stage-settled', { detail: { kind: 'tab' } }));
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 640, behavior: 'instant' });
      expect(document.documentElement.hasAttribute('data-hhr-keep-scroll')).toBe(false);

      // 2. Suspender (⊗) dentro de #medicationEntrySection también ancla el scroll.
      trustedClick(document.getElementById('btn-suspend'));
      expect(document.documentElement.hasAttribute('data-hhr-keep-scroll')).toBe(true);

      // 3. Firmar -> recibo aceptado dura 3500 ms (no 8500 ms) y también limpia HhrFichaValidator.
      trustedClick(document.getElementById('btn-sign'));
      const attempt = document.documentElement.getAttribute('data-hhr-pending-sign');
      expect(attempt).toBeTruthy();
      document.querySelector('.MuiModal-root').remove();
      dialogs().scan();
      window.dispatchEvent(new MessageEvent('message', {
        source: window,
        origin: window.location.origin,
        data: {
          type: globalThis.HhrEloisaMap.SIGNATURE_RESULT,
          operation: 'sign',
          episode: '141121',
          attempt,
          accepted: true,
          http: 200,
        },
      }));
      await Promise.resolve();
      await Promise.resolve();
      expect(validatorReset).toHaveBeenCalledTimes(2);
      const notice = document.querySelector('.hhr-signature-result');
      expect(notice?.dataset.kind).toBe('accepted');
      vi.advanceTimersByTime(3400);
      expect(notice?.dataset.kind).toBe('accepted');
      vi.advanceTimersByTime(200);
      expect(notice?.dataset.kind).toBeUndefined();
    } finally {
      dialogs().dispose();
      delete globalThis.HhrFichaValidator;
      delete document.documentElement.dataset.hhrFichaTheme;
      history.replaceState(null, '', prevPath);
      vi.useRealTimers();
    }
  });

  it('DEC-204 marca antropometría en Modificar medicamento sin pestañas, excluye minimizados de modal-open y clasifica Modificar en Alta', async () => {
    const prevPath = location.pathname;
    history.replaceState(null, '', '/dashboard/encounter-list/141121');
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = `
      <main data-hhr-ficha-view="discharge"><section></section></main>
      <div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container">
        <div class="MuiPaper-root MuiDialog-paper" id="mod-paper" role="dialog" aria-labelledby="form-dialog-title">
          <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Modificar medicamento</h2>
            <div class="MuiStack-root">
              <button type="button" class="MuiIconButton-root" aria-label="minimize-form">−</button>
              <button type="button" class="MuiIconButton-root" aria-label="close-form">×</button>
            </div>
          </div>
          <div class="MuiDialogContent-root"><div class="MuiStack-root">
            <div class="MuiStack-root" id="anthro-wrap">
              <p class="MuiTypography-root">Última actualización 30/12/2026</p>
              <form class="MuiStack-root" id="anthro-form">
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Peso[kg]</label><input value="72" disabled></div>
                <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Talla[cms]</label><input value="170" disabled></div>
                <p class="MuiTypography-root">IMC: 24,9</p>
                <button type="button" class="MuiIconButton-root" aria-label="Editar"></button>
              </form>
            </div>
            <form class="MuiStack-root" id="rx-mod-form">
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Medicamento *</label><input value="Losartán 50 mg"></div>
              <div class="MuiFormControl-root"><label class="MuiInputLabel-root MuiInputLabel-outlined">Dosis *</label><input value="1"></div>
              <div><button type="submit" class="MuiButton-root MuiButton-contained">Guardar</button></div>
            </form>
          </div></div>
        </div>
      </div></div>`;
    await import('../../../extension/ficha/hhr-ficha-discharge.js?rx204=' + Math.random());
    await import('../../../extension/ficha/hhr-ficha-dialogs.js?rx204=' + Math.random());
    const paper = document.getElementById('mod-paper');
    paper.getClientRects = () => [{ width: 832, height: 520 }];
    try {
      dialogs().scan();
      expect(document.getElementById('anthro-wrap').getAttribute('data-hhr-discharge-part')).toBe('anthropometry');
      expect(document.getElementById('anthro-wrap').contains(document.getElementById('rx-mod-form'))).toBe(false);
      expect(paper.getAttribute('data-hhr-discharge')).toBe('prescription-dialog');
      expect(document.documentElement.hasAttribute('data-hhr-ficha-modal-open')).toBe(true);

      // Al minimizar el único diálogo abierto, se libera data-hhr-ficha-modal-open y Alta retira su marca de diálogo.
      paper.querySelector('[aria-label="minimize-form"]').disabled = true;
      dialogs().scan();
      expect(document.documentElement.hasAttribute('data-hhr-ficha-modal-open')).toBe(false);
      expect(paper.hasAttribute('data-hhr-discharge')).toBe(false);
    } finally {
      dialogs().dispose();
      delete document.documentElement.dataset.hhrFichaTheme;
      history.replaceState(null, '', prevPath);
    }
  });
});
