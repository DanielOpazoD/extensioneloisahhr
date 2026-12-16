// What the ficha notes about Resumen sections the catalogue does not know, and what the status window says.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-eloisa-sections.js';
import '../../../extension/ficha/hhr-ficha-section-report.js';

const report = globalThis.HhrFichaSectionReport;
const KEY = report.KEY;

function fakeStorage(initial = {}, {failing = false} = {}) {
  const data = {...initial};
  let writes = 0;
  return {
    data, writes: () => writes,
    get: async key => { if (failing) throw new Error('Extension context invalidated.'); return {[key]: data[key]}; },
    set: async value => { writes++; Object.assign(data, value); },
  };
}

function resumen(ids) {
  const main = document.createElement('main');
  for (const id of ids) {
    const section = document.createElement('section');
    section.id = id;
    section.textContent = 'Paciente Ejemplo · contenido clínico';
    main.append(section);
  }
  return main;
}

const at = iso => () => Date.parse(iso);

describe('aviso de secciones que el catálogo no conoce', () => {
  it('anota solo los ids nuevos, ni las conocidas ni las que el catálogo marca sin tocar', () => {
    const main = resumen(['alertEntrySection', 'vitalSignsEntry', 'allergyEntrySection', 'futureEntrySection', 'futureEntrySection',
      'otherEntry', 'notASection', 'Bad-idEntrySection']);
    expect(report.unknownIds(main, globalThis.HhrEloisaSections)).toEqual(['futureEntrySection', 'otherEntry']);
  });

  it('guarda el primer y el último día, y nada del contenido', async () => {
    const storage = fakeStorage();
    const reporter = report.create({storage, now: at('2026-11-28T12:00:00Z')});
    await reporter.note(resumen(['futureEntrySection']));
    expect(storage.data[KEY]).toEqual({futureEntrySection: {first:'2026-11-28', last:'2026-11-28'}});
    expect(JSON.stringify(storage.data)).not.toMatch(/Paciente|clínico/);
  });

  it('escribe una vez por página y conserva el primer día ya guardado', async () => {
    const storage = fakeStorage({[KEY]: {futureEntrySection: {first:'2026-11-01', last:'2026-11-02'}}});
    const reporter = report.create({storage, now: at('2026-11-28T12:00:00Z')});
    await reporter.note(resumen(['futureEntrySection']));
    await reporter.note(resumen(['futureEntrySection']));
    expect(storage.writes()).toBe(1);
    expect(storage.data[KEY].futureEntrySection).toEqual({first:'2026-11-01', last:'2026-11-28'});
  });

  it('guarda a lo más 40, las vistas más recientemente', async () => {
    const old = Object.fromEntries(Array.from({length: 40}, (_, index) =>
      ['old' + index, {first:'2026-01-01', last:'2026-01-' + String(10 + (index % 18))}]));
    const storage = fakeStorage({[KEY]: old});
    await report.create({storage, now: at('2026-11-28T12:00:00Z')}).note(resumen(['futureEntrySection']));
    const kept = storage.data[KEY];
    expect(Object.keys(kept)).toHaveLength(40);
    expect(kept.futureEntrySection.last).toBe('2026-11-28');
  });

  it('no hace nada sin Resumen, sin almacenamiento o si Chrome lo rechaza', async () => {
    const storage = fakeStorage({}, {failing: true});
    await expect(report.create({storage}).note(resumen(['futureEntrySection']))).resolves.toBeUndefined();
    await expect(report.create({storage: undefined}).note(resumen(['futureEntrySection']))).resolves.toBeUndefined();
    await expect(report.create({storage: fakeStorage()}).note(null)).resolves.toBeUndefined();
  });
});

describe('ventana de estado', () => {
  afterEach(() => { delete globalThis.chrome; document.body.innerHTML = ''; });
  const source = readFileSync(path.resolve('extension/estado/eloisa-sections-status.js'), 'utf8');
  async function show(saved) {
    document.body.innerHTML = '<p id="eloisa-sections" hidden></p>';
    globalThis.chrome = {storage: {local: {get: async key => ({[key]: saved})}}};
    // The script is one async function called at once: run it and wait for it.
    await new Function(`return (\n${source.replace(/^'use strict';\n/, '').trim().replace(/;$/, '')}\n);`)();
    return document.getElementById('eloisa-sections');
  }

  it('dice qué secciones nuevas vio y cuándo', async () => {
    const element = await show({
      futureEntrySection: {first:'2026-11-20', last:'2026-11-28'},
      otherEntry: {first:'2026-11-01', last:'2026-11-03'},
    });
    expect(element.hidden).toBe(false);
    expect(element.textContent).toBe('Eloísa mostró 2 secciones que la extensión aún no conoce: futureEntrySection, otherEntry. ' +
      'Vista por última vez el 28-11-2026.');
    expect([...element.querySelectorAll('code')].map(code => code.textContent)).toEqual(['futureEntrySection', 'otherEntry']);
  });

  it('queda oculta cuando no hay ninguna', async () => {
    expect((await show(undefined)).hidden).toBe(true);
  });
});

it('notes a new EntryForm only after loading, outside hidden panels and editors (DEC-135)',async () => {
  const storage = fakeStorage();
  const reporter = report.create({storage, now: at('2026-11-28T12:00:00Z')});
  const main = resumen(['vitalSignEntryForm','futureEntryForm','otherEntryForm','invalid42EntryForm']);
  const future = main.querySelector('#futureEntryForm');
  const other = main.querySelector('#otherEntryForm');
  other.setAttribute('role','dialog');
  future.innerHTML = '<span class="MuiSkeleton-root"></span>';
  await reporter.note(main);
  future.setAttribute('aria-busy','true');
  future.textContent = 'Contenido privado';
  await reporter.note(main);
  expect(storage.writes()).toBe(0);
  future.removeAttribute('aria-busy');
  await reporter.note(main);
  await reporter.note(main);
  expect(storage.writes()).toBe(1);
  expect(storage.data[KEY]).toEqual({futureEntryForm:{first:'2026-11-28',last:'2026-11-28'}});
});

it('agrupa el inventario fuera del primer dibujo y omite fichas retiradas', async () => {
  const queue = new Map(), frames = new Map();
  vi.stubGlobal('requestAnimationFrame', callback => { frames.set(frames.size,callback); return frames.size - 1; });
  vi.stubGlobal('cancelAnimationFrame', id => frames.delete(id));
  vi.stubGlobal('requestIdleCallback', callback => { queue.set(queue.size,callback); return queue.size - 1; });
  vi.stubGlobal('cancelIdleCallback', id => queue.delete(id));
  const storage = fakeStorage(), reporter = report.create({storage});
  const first = resumen(['oldEntrySection']), last = resumen(['newEntrySection']);
  document.body.append(first,last);
  try {
    reporter.schedule(first);
    reporter.schedule(last);
    expect(queue.size).toBe(0);
    expect(frames.size).toBe(1);
    frames.get(0)();
    expect(queue.size).toBe(1);
    expect(storage.writes()).toBe(0);
    queue.get(0)();
    await reporter.note(null);
    expect(Object.keys(storage.data[KEY])).toEqual(['newEntrySection']);
    first.remove();
    reporter.schedule(first);
    frames.get(1)();
    queue.get(1)();
    await reporter.note(null);
    expect(storage.writes()).toBe(1);
    reporter.schedule(last);
    frames.get(2)();
    reporter.schedule(null);
    reporter.schedule(last);
    reporter.schedule(null);
    expect(frames.has(3)).toBe(false);
    expect(queue.has(2)).toBe(false);
  } finally {
    first.remove(); last.remove(); vi.unstubAllGlobals();
  }
});

it('al reemplazar la ficha durante la espera ociosa deja dibujar primero el nuevo resumen', async () => {
  const frames = [], tasks = new Map();
  vi.stubGlobal('requestAnimationFrame', callback => frames.push(callback));
  vi.stubGlobal('requestIdleCallback', callback => { tasks.set(0, callback); return 0; });
  vi.stubGlobal('cancelIdleCallback', id => tasks.delete(id));
  const storage = fakeStorage(), reporter = report.create({storage});
  const a = resumen(['firstEntry']), b = resumen(['secondEntry']);
  document.body.append(a, b);
  try {
    reporter.schedule(a);
    frames.shift()();
    reporter.schedule(a);
    expect(tasks.size).toBe(1);
    reporter.schedule(b);
    expect(tasks.size).toBe(0);
    expect(frames).toHaveLength(1);
    frames.shift()();
    tasks.get(0)();
    await reporter.note(null);
    expect(Object.keys(storage.data[KEY])).toEqual(['secondEntry']);
  } finally {
    a.remove(); b.remove(); vi.unstubAllGlobals();
  }
});
