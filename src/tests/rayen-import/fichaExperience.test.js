import { expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-ficha-experience.js';

const { create } = globalThis.HhrFichaExperience;

it('separa la respuesta de firma de la transición, descarta datos ajenos y termina una sola vez', () => {
  let t = 10;
  const watch = create(() => t);
  expect(watch.start('texto no permitido')).toBeUndefined();
  const finish = watch.start('note');
  t += 250;
  finish();
  finish('rejected');
  const close = watch.start('refresh');
  t += 900;
  close('limit');
  watch.start('orders')('rejected');
  watch.start('summary')('dato no permitido');
  expect(watch.snapshot()).toMatchObject({
    note:[{ms:250, state:'complete'}], orders:[{ms:0,state:'rejected'}],
    refresh:[{ms:900,state:'limit'}], summary:[{ms:0,state:'interrupted'}]
  });
  expect(JSON.stringify(watch.snapshot())).not.toContain('permitido');
});

it('limita las muestras por acción, aísla las copias y omite inicios sin visibilidad', () => {
  const watch = create();
  for (let i=0;i<105;i++) watch.start('open')();
  watch.snapshot().open.length = 0;
  expect(watch.snapshot().open).toHaveLength(100);
  const finish = watch.start('tab');
  const hidden = vi.spyOn(document,'hidden','get').mockReturnValue(true);
  try {
    expect(watch.start('tab')).toBeUndefined();
    finish();
    expect(watch.snapshot().tab.map(row=>row.state)).toEqual(['interrupted']);
  } finally { hidden.mockRestore(); }
});
