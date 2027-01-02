import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/centro/hhr-eloisa-speed.js';
import '../../../extension/centro/hhr-eloisa-speed-panel.js';

it('en OFF solo lee a petición de Ajustes y descarta respuestas de activaciones anteriores (DEC-010, DEC-178)', async () => {
  const key = 'hhr-nursing-handoff-enabled';
  const mark = 'data-hhr-handoff-enabled';
  const doc = document.implementation.createHTMLDocument();
  doc.documentElement.setAttribute(mark, '');
  const toggle = vi.spyOn(doc.documentElement, 'toggleAttribute');
  const saved = { [key]: true };
  const local = { get: vi.fn(async () => ({ ...saved })), set: vi.fn(async values => { Object.assign(saved, values); }) };
  const listeners = new Set();
  const onChanged = { addListener: vi.fn(fn => listeners.add(fn)), removeListener: fn => listeners.delete(fn) };
  const storage = vi.fn(() => ({ local, onChanged }));
  const chrome = Object.defineProperty({}, 'storage', { get: storage });
  const world = { HhrFichaThemes: { cached: () => 'off' } };
  const install = Function('globalThis', 'chrome', 'document', readFileSync('extension/entrega-enfermeria/nursing-handoff-preference.js', 'utf8'));
  install(world, chrome, doc);
  const pref = world.HhrNursingHandoffPreference;
  expect(storage).not.toHaveBeenCalled();
  expect(doc.documentElement.hasAttribute(mark)).toBe(false);
  await pref.load();
  expect(pref.get()).toBe(true);
  await pref.set(false);
  expect(pref.get()).toBe(false);
  expect(saved[key]).toBe(false);
  expect(onChanged.addListener).not.toHaveBeenCalled();
  expect(toggle).not.toHaveBeenCalled();

  const late = Promise.withResolvers();
  local.get.mockReturnValueOnce(late.promise);
  pref.setActive(true);
  pref.setActive(true);
  expect(local.get).toHaveBeenCalledTimes(2);
  expect(listeners.size).toBe(1);
  pref.setActive(false);
  expect(listeners.size).toBe(0);
  saved[key] = true;
  pref.setActive(true);
  await Promise.resolve();
  late.resolve({ [key]: false });
  await Promise.resolve();
  expect(pref.get()).toBe(true);
  expect(doc.documentElement.hasAttribute(mark)).toBe(true);
  expect(listeners.size).toBe(1);

  const pending = pref.load();
  pref.setActive(false);
  await pending;
  expect(doc.documentElement.hasAttribute(mark)).toBe(false);
  expect(listeners.size).toBe(0);
  expect(local.set).toHaveBeenCalledTimes(1);
  expect(saved[key]).toBe(true);
});

// DEC-010 (docs/decisiones.md)
it('llega apagado, guarda el ajuste desde Centro HHR y aplica cambios de otra pestaña aunque la primera lectura llegue tarde', async () => {
  const root = document.createElement('div');
  root.id = 'hhr-prescription-print-modal';
  root.innerHTML = '<main class="hhr-center-main"></main>';
  document.body.append(root);
  const key = 'hhr-nursing-handoff-enabled';
  const pending = Promise.withResolvers();
  let changed;
  const storage = { get:vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ 'hhr-ficha-theme-v1': 'compact' }),
    set:vi.fn(async values => changed({ [key]:{ newValue:values[key] } }, 'local')) };
  vi.stubGlobal('localStorage', createPageStorage());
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
