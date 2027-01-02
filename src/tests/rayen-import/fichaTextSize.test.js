// «Tamaño de letra de la ficha» in Centro HHR · Ajustes: «Compacta» or «Cómoda», one mark on the root of the page.
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/centro/hhr-eloisa-speed.js';
import '../../../extension/centro/hhr-eloisa-speed-panel.js';

// DEC-017 (docs/decisiones.md)
it('llega en Compacta, guarda Cómoda desde Ajustes, marca la página y sigue el cambio hecho en otra pestaña', async () => {
  const root = document.createElement('div');
  root.id = 'hhr-prescription-print-modal';
  root.innerHTML = '<main class="hhr-center-main"></main>';
  document.body.append(root);
  const key = 'hhr-ficha-text-size-v1';
  let changed;
  const saved = { 'hhr-ficha-theme-v1': 'compact' };
  const storage = { get:vi.fn(async keys => {
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.map(k => [k, saved[k]]));
  }),
    set:vi.fn(async values => { Object.assign(saved, values); changed({ [key]:{ newValue:values[key] } }, 'local'); }) };
  vi.stubGlobal('localStorage', createPageStorage());
  vi.stubGlobal('chrome', { storage:{ local:storage, onChanged:{ addListener:cb => { changed = cb; } } } });
  vi.stubGlobal('HhrCenterPreferences', { get:() => ({}), load:async () => {} });
  vi.stubGlobal('HhrFavoriteLinks', { create:() => document.createElement('div') });
  vi.stubGlobal('HhrNursingHandoffPreference', { get:() => false, load:async () => {}, set:async () => {} });
  const marked = () => document.documentElement.hasAttribute('data-hhr-text-comfortable');
  const speedTiming = globalThis.HhrEloisaSpeed.watch();
  try {
    for (const file of ['ficha/hhr-ficha-text-size.js', 'ficha/hhr-ficha-themes.js', 'centro/hhr-center-settings.js']) {
      Function(readFileSync('extension/' + file, 'utf8'))();
    }
    globalThis.HhrCenterSettings.render({ root, speedTiming });
    const select = root.querySelector('#hhr-setting-text-size');
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    expect([[...select.options].map(option => option.textContent), select.value, marked()]).toEqual([['Compacta', 'Cómoda'], 'compact', false]);
    select.value = 'comfortable';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    expect(storage.set).toHaveBeenCalledWith({ [key]:'comfortable' });
    expect(marked()).toBe(true);
    // Another tab goes back to Compacta: this page follows. An unknown value is Compacta.
    changed({ [key]:{ newValue:'enorme' } }, 'local');
    expect([globalThis.HhrFichaTextSize.get(), marked()]).toEqual(['compact', false]);
  } finally {
    speedTiming.stop();
    root.remove();
    document.documentElement.removeAttribute('data-hhr-text-comfortable');
    delete globalThis.HhrFichaTextSize;
    vi.unstubAllGlobals();
  }
});

