import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  document.body.replaceChildren();
});

async function setup(sendMessage) {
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
