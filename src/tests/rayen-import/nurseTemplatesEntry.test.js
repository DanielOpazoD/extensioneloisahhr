import { afterEach, expect, it, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  document.body.replaceChildren();
});

async function setup(sendMessage) {
  vi.stubGlobal('localStorage', createPageStorage());
  const count = vi.fn();
  vi.stubGlobal('chrome', { runtime:{ sendMessage } });
  vi.stubGlobal('HhrFichaExperience', { count });
  const field = document.createElement('textarea');
  document.body.append(field);
  await import('../../../extension/plantillas/hhr-nurse-templates-entry.js');
  field.value = 'Borrador de prueba';
  field.focus();
  return { field, count };
}

it.each(['throw','reject'])('retira solo la escucha obsoleta de plantillas ante invalidación (%s)', async mode => {
  const send = vi.fn(() => {
    const error = new Error('Extension context invalidated.');
    if (mode === 'throw') throw error;
    return Promise.reject(error);
  });
  const { field, count } = await setup(send);
  await vi.waitFor(() => expect(count).toHaveBeenCalledWith('invalidated'));
  for (let i=0;i<5;i++) field.dispatchEvent(new Event('input', {bubbles:true}));
  expect(send).toHaveBeenCalledTimes(1);
  expect(count).toHaveBeenCalledTimes(1);
  expect(field.value).toBe('Borrador de prueba');
  expect(document.activeElement).toBe(field);
});

it('permite reanudar tras fallo transitorio y agrupa entradas durante la carga', async () => {
  const syncField = vi.fn();
  const send = vi.fn().mockRejectedValueOnce(new Error('Worker starting')).mockImplementationOnce(async () => {
    await Promise.resolve();
    vi.stubGlobal('HhrNurseTemplatesPicker', { create:() => ({ syncField }) });
    return {ok:true};
  });
  const {field,count} = await setup(send);
  await new Promise(resolve => setTimeout(resolve,0));
  for (let i=0;i<4;i++) field.dispatchEvent(new Event('input', {bubbles:true}));
  await vi.waitFor(() => expect(syncField).toHaveBeenCalledWith(field,true));
  expect(send).toHaveBeenCalledTimes(2);
  expect(syncField).toHaveBeenCalledTimes(1);
  expect(count).not.toHaveBeenCalled();
});

it('sin TDZ en open() al arrancar en OFF y activar ON sin recargar (DEC-191)', async () => {
  const open = vi.fn();
  const dispose = vi.fn();
  let listener = null;
  vi.stubGlobal('HhrFichaThemes', {
    cached: () => 'off',
    observe: fn => { listener = fn; fn('off'); return () => { listener = null; }; },
  });
  const send = vi.fn(async () => {
    vi.stubGlobal('HhrNurseTemplatesPicker', { create: () => ({ open, dispose, syncField: vi.fn() }) });
    return { ok: true };
  });
  vi.stubGlobal('chrome', { runtime: { id: 'ext-1', sendMessage: send } });
  const field = document.createElement('textarea');
  document.body.append(field);
  await import('../../../extension/plantillas/hhr-nurse-templates-entry.js');

  // En OFF no carga ni abre.
  expect(await globalThis.HhrNurseTemplatesEntry.open(field)).toBeUndefined();
  expect(send).not.toHaveBeenCalled();

  // Al pasar a ON sin F5, open() carga y abre sin ReferenceError (TDZ), y volver a OFF desmonta limpio.
  listener('compact');
  expect(await globalThis.HhrNurseTemplatesEntry.open(field)).toBe(true);
  expect(open).toHaveBeenCalledWith(field, null, true);
  listener('off');
  expect(dispose).toHaveBeenCalledTimes(1);
  globalThis.HhrNurseTemplatesEntry.dispose();
});

it('no inyecta el paquete templates al enfocar campos fuera de una ficha clínica (login o listas, DEC-220)', async () => {
  vi.stubGlobal('localStorage', createPageStorage());
  const send = vi.fn(async () => ({ ok: true }));
  vi.stubGlobal('chrome', { runtime: { id: 'ext-1', sendMessage: send } });
  vi.stubGlobal('HhrEloisaMap', { isWorklist: path => /^\/dashboard\/encounter-list(?:-nurse)?\/?$/.test(path) });
  window.history.replaceState(null, '', '/dashboard/encounter-list');
  const search = document.createElement('input');
  search.type = 'text';
  document.body.append(search);
  await import('../../../extension/plantillas/hhr-nurse-templates-entry.js');

  search.focus();
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await Promise.resolve();
  expect(send).not.toHaveBeenCalled();

  window.history.replaceState(null, '', '/auth/login');
  const loginNote = document.createElement('textarea');
  document.body.append(loginNote);
  loginNote.focus();
  await Promise.resolve();
  expect(send).not.toHaveBeenCalled();

  window.history.replaceState(null, '', '/dashboard/encounter-list/12345');
  const note = document.createElement('textarea');
  document.body.append(note);
  note.focus();
  await Promise.resolve();
  expect(send).toHaveBeenCalledTimes(1);
  globalThis.HhrNurseTemplatesEntry.dispose();
  window.history.replaceState(null, '', '/');
});
