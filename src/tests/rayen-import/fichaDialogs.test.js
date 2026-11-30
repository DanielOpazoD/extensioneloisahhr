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

  it('con la vista desactivada no marca nada', () => {
    document.documentElement.dataset.hhrFichaTheme = 'off';
    document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-paper"><h2 class="MuiDialogTitle-root">¿Eliminar?</h2>
      <div class="MuiDialogActions-root"><button>Eliminar</button><button>Cancelar</button></div></div>`);
    dialogs().mark(document.querySelector('.MuiDialog-paper'));
    expect(document.querySelector('[data-hhr-confirm]')).toBeNull();
  });
});
