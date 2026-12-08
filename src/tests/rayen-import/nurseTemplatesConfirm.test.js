// «Mis plantillas» asks before deleting or signing out in a dialog of its own, never the browser's (DEC-127).
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/plantillas/hhr-nurse-templates-confirm.js';

const confirmDialog = globalThis.HhrNurseTemplatesConfirm;
afterEach(() => { document.body.innerHTML = ''; });
const frame = () => {
  document.body.innerHTML = '<div class="MuiModal-root"><div class="frame"></div></div>';
  return document.querySelector('.frame');
};
const named = (dialog, attribute) => document.getElementById(dialog.getAttribute(attribute))?.textContent;

describe('plantillas de enfermería: la confirmación propia', () => {
  it('pregunta con nombre y frase accesibles, y cada botón dice su verbo', async () => {
    const container = frame();
    const answer = confirmDialog.ask({ container, question: '¿Eliminar la plantilla «Ingreso»?',
      detail: 'Se elimina también de tu cuenta HHR.', action: 'Eliminar plantilla' });
    const dialog = container.querySelector('dialog');
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(named(dialog, 'aria-labelledby')).toBe('¿Eliminar la plantilla «Ingreso»?');
    expect(named(dialog, 'aria-describedby')).toBe('Se elimina también de tu cuenta HHR.');
    expect([...dialog.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Cancelar', 'Eliminar plantilla']);
    expect(dialog.querySelector('.confirm-go').dataset.tone).toBe('danger');
    // Enter never deletes: the way back holds the focus.
    expect(document.activeElement).toBe(dialog.querySelector('.confirm-back'));
    dialog.querySelector('.confirm-go').click();
    await expect(answer).resolves.toBe(true);
    expect(container.querySelector('dialog')).toBeNull();
  });

  it('Esc es «Cancelar» y no llega al diálogo de Eloísa que está detrás', async () => {
    const container = frame();
    const eloisa = vi.fn();
    document.querySelector('.MuiModal-root').addEventListener('keydown', eloisa);
    const answer = confirmDialog.ask({ container, question: '¿Eliminar el campo «firma»?', detail: 'Se elimina de este equipo.',
      action: 'Eliminar campo' });
    const back = container.querySelector('.confirm-back');
    back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }));
    await expect(answer).resolves.toBe(false);
    expect(eloisa).not.toHaveBeenCalled();
    expect(container.querySelector('dialog')).toBeNull();
  });

  it('«Cancelar» no hace la acción; una acción que no pierde nada recibe el foco y no va en rojo', async () => {
    const container = frame();
    const answer = confirmDialog.ask({ container, question: '¿Cerrar tu sesión de plantillas en este equipo?',
      detail: 'Tus plantillas siguen en tu cuenta HHR.', action: 'Cerrar sesión', danger: false });
    const go = container.querySelector('.confirm-go');
    expect(go.dataset.tone).toBeUndefined();
    expect(document.activeElement).toBe(go);
    container.querySelector('.confirm-back').click();
    await expect(answer).resolves.toBe(false);
  });

  it('ningún archivo de plantillas vuelve al confirm() del navegador', () => {
    const dir = path.resolve('extension/plantillas');
    for (const name of readdirSync(dir).filter(file => file.endsWith('.js'))) {
      const code = readFileSync(path.join(dir, name), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
      expect(code, name).not.toMatch(/(?<![\w.$])(?:window\.|globalThis\.|self\.)?confirm\s*\(/);
    }
  });
});
