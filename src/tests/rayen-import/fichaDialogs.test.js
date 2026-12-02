// Eloísa's dialogs in the view's language: a form says the patient, the time and its characters; a question that
// deletes marks that action and leaves the focus on the way back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('con la vista desactivada no marca nada', () => {
    document.documentElement.dataset.hhrFichaTheme = 'off';
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper"><h2 class="MuiDialogTitle-root">¿Eliminar?</h2>
      <div class="MuiDialogActions-root"><button>Eliminar</button><button>Cancelar</button></div></div>`);
    dialogs().mark(document.querySelector('.MuiDialog-paper'));
    expect(document.querySelector('[data-hhr-confirm]')).toBeNull();
  });
});
