import { expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-ficha-experience.js';

globalThis.HhrFichaExperienceLifecycle.setActive(true);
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

it('compara con el P95 previo de la misma acción, sin contaminar la referencia con topes o interrupciones', () => {
  let t = 0;
  const watch = create(() => t);
  const sample = (kind, ms, outcome) => {
    const finish = watch.start(kind);
    t += ms;
    finish(outcome);
  };
  for (let i=0;i<19;i++) sample('open',500);
  for (let i=0;i<10;i++) sample('open',9000,'limit');
  sample('open',4000);
  sample('open',1600);
  sample('tab',3000);
  expect(watch.snapshot().open.filter(r=>r.slow).map(r=>r.ms)).toEqual([1600]);
  expect(watch.snapshot().tab[0].slow).toBeUndefined();
});

it('ignora intervalos en segundo plano y conserva solo contadores permitidos', () => {
  const watch = create();
  const finish = watch.start('sign');
  watch.interrupt();
  finish();
  expect(watch.snapshot().sign[0].state).toBe('interrupted');
  for (const key of ['stalls','cleared','__proto__','dato']) watch.count(key);
  expect(watch.counters()).toMatchObject({stalls:1,cleared:1});
  expect(Object.hasOwn(watch.counters(),'dato')).toBe(false);
});

it('muestra la firma sin respuesta sin marcarla como guardada ni iniciar un temporizador', () => {
  let t = 0;
  const watch = create(() => t);
  const finish = watch.start('note');
  t = 15000;
  expect(watch.snapshot().note).toEqual([{ ms:15000, state:'pending' }]);
  finish('rejected');
  expect(watch.snapshot().note).toEqual([{ ms:15000, state:'rejected' }]);
});

it('cuenta una sola vuelta por corte prolongado sin conservar las consultas ni repetirlas', () => {
  let t=0;
  const watch=create(()=>t);
  watch.offline();
  t=6000;
  watch.offline();
  t=12000;
  watch.count('expired');
  watch.count('expired');
  expect(watch.counters().offline).toBe(true);
  t=14000;
  watch.online();
  watch.online();
  watch.offline();
  t=15000;
  watch.online();
  expect(watch.counters()).toMatchObject({cuts:2,lateReturns:1,offlineMs:15000,expired:2,offline:false});
});

it('las señales de la página solo incrementan contadores cerrados, sin aceptar contenido', () => {
  const page=globalThis.HhrFichaExperience;
  const before=page.counters().recovered;
  document.dispatchEvent(new CustomEvent('hhr:summary-recovered',{detail:'ignorar'}));
  expect(page.counters().recovered).toBe(before+1);
  expect(JSON.stringify(page.counters())).not.toContain('ignorar');
});
