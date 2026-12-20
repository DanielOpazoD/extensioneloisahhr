import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import '../../../extension/centro/hhr-eloisa-speed.js';
import '../../../extension/centro/hhr-eloisa-speed-panel.js';

// DEC-010 (docs/decisiones.md)
it('llega apagado, guarda el ajuste desde Centro HHR y aplica cambios de otra pestaña aunque la primera lectura llegue tarde', async () => {
  const root = document.createElement('div');
  root.id = 'hhr-prescription-print-modal';
  root.innerHTML = '<main class="hhr-center-main"></main>';
  document.body.append(root);
  const key = 'hhr-nursing-handoff-enabled';
  const pending = Promise.withResolvers();
  let changed;
  const storage = { get:vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({}),
    set:vi.fn(async values => changed({ [key]:{ newValue:values[key] } }, 'local')) };
  vi.stubGlobal('chrome', {storage:{ local:storage, onChanged:{ addListener:cb => { changed = cb; } } }});
  vi.stubGlobal('HhrCenterPreferences', { get:()=>({}), load:async()=>{} });
  vi.stubGlobal('HhrFavoriteLinks', { create:()=>document.createElement('div') });
  const speedTiming = globalThis.HhrEloisaSpeed.watch();
  try {
    for (const file of ['entrega-enfermeria/nursing-handoff-preference.js','ficha/hhr-ficha-themes.js','centro/hhr-center-settings.js']) {
      Function(readFileSync('extension/' + file, 'utf8'))();
    }
    globalThis.HhrCenterSettings.render({ root, speedTiming });
    const input = root.querySelector('[data-setting="handoff"]');
    // Off until it is turned on: the list does not show «Entrega de turno» (owner, 29-11-2026).
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(input.checked).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-handoff-enabled')).toBe(false);
    input.click();
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(storage.set).toHaveBeenCalledWith({[key]:true});
    pending.resolve({});
    await Promise.resolve();
    expect(globalThis.HhrNursingHandoffPreference.get()).toBe(true);
    changed({[key]:{newValue:false}}, 'local');
    await vi.waitFor(() => expect(input.checked).toBe(false));
  } finally {
    speedTiming.stop();
    root.remove();
    document.documentElement.removeAttribute('data-hhr-handoff-enabled');
    vi.unstubAllGlobals();
  }
});
