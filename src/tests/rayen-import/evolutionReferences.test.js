// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import '../../../extension/clinico/clinical-assessment-clock.js';
import '../../../extension/ficha/ficha-evolution-notes.js';
import '../../../extension/clinico/clinical-scale-history.js';
import '../../../extension/ficha/hhr-ficha-evolution-reader.js';

const sample = {ok:true,encId:'1',notes:[{note:'Texto de ejemplo',author:'Profesional',role:'Médico'}]};
function mount(readNotes) {
  const rail = document.createElement('aside'), panel = document.createElement('section');
  panel.innerHTML = '<button class="hhr-rail-back">Resumen</button>';
  rail.append(panel);
  document.body.append(rail);
  let id = '1';
  const copy = vi.fn();
  globalThis.HhrFichaEvolutionReader.references({
    panel,encounter:id,current:()=>id === '1',readNotes,groupOf:()=> 'medical',nursing:true,copy,
  });
  return {panel, change:()=>{ id = '2'; }, copy};
}
afterEach(()=>document.body.replaceChildren());

it('descarta respuestas tardías cuando se cambia de ficha',async () => {
  let finish;
  const {panel,change}=mount(()=>new Promise(resolve=>{finish=resolve;}));
  change();
  finish(sample);
  await Promise.resolve();
  expect(panel.querySelector('.hhr-note-row')).toBeNull();
  expect(panel.textContent).not.toContain('Profesional');
});

it('separa los fallos de una lista vacía y no copia si el episodio ya cambió',async () => {
  const read=vi.fn().mockResolvedValueOnce({...sample,encId:'2'}).mockResolvedValueOnce(sample);
  const {panel,change,copy}=mount(read);
  await Promise.resolve();
  expect(panel.textContent).not.toContain('Texto de ejemplo');
  panel.querySelector('.hhr-note-message button').click();
  await Promise.resolve();
  expect(panel.querySelector('[aria-pressed=true]').textContent).toBe('Medicina');
  panel.querySelector('.hhr-note-row').click();
  change();
  panel.querySelector('.hhr-note-copy').click();
  expect(copy).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(2);
});
