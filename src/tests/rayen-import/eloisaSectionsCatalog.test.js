import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../../extension/ficha/hhr-eloisa-sections.js';

const catalog = globalThis.HhrEloisaSections;
const root = path.resolve('extension');
const CATALOG_FILE = 'ficha/hhr-eloisa-sections.js';

// Where the extension writes an element id of a Resumen section: any `…EntrySection`, and a `…Entry` id used as a
// selector (`#vitalSignsEntry`) or as a whole string ('invasiveDeviceEntry'). The worker and fichamedico/ name
// Eloísa's API routes (`entrySummary/alertEntry/`), which are not element ids.
const idPattern = /\b[a-z][A-Za-z]*Entry(?:Section|(?:Nurse)?Form)\b|#[a-z][A-Za-z]*Entry\b|(?<=['"])[a-z][A-Za-z]*Entry(?=['"])/g;
const sources = readdirSync(root, {recursive:true}).map(name => name.split(path.sep).join('/'))
  .filter(name => /\.(js|css)$/.test(name) && !name.startsWith('vendor/') && !name.startsWith('fichamedico/') &&
    name !== 'background.js' && name !== CATALOG_FILE);
const written = new Map();
for (const name of sources) {
  for (const match of readFileSync(path.join(root, name), 'utf8').matchAll(idPattern)) {
    const id = match[0].replace(/^#/, '');
    written.set(id, [...new Set([...(written.get(id) || []), name])]);
  }
}

describe('catálogo de secciones de Eloísa', () => {
  it('nombra cada sección una sola vez', () => {
    const ids = catalog.all.map(section => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of catalog.all) expect(['round', 'shared', 'native']).toContain(section.view);
  });

  it('tiene cada id de sección que escribe la extensión', () => {
    const known = new Set(catalog.all.map(section => section.id));
    const missing = [...written.keys()].filter(id => !known.has(id)).map(id => `${id} (${written.get(id).join(', ')})`);
    expect(missing, 'agrega estas secciones a ' + CATALOG_FILE).toEqual([]);
  });

  it('dice la verdad sobre lo que la vista toca', () => {
    for (const section of catalog.all) {
      const files = written.get(section.id) || [];
      // A caption of the section bar is a use too: the presentation links it and lays the section out.
      if (section.view === 'native') {
        expect([...files, ...section.links], `${section.id} ya tiene presentación: cambia su view en ${CATALOG_FILE}`).toEqual([]);
      } else {
        const aliased = section.aliasOf ? 1 : 0;
        expect(files.length + section.links.length + aliased, `${section.id} no se usa: márcala 'native'`).toBeGreaterThan(0);
      }
    }
  });

  it('lleva cada leyenda de la barra de secciones a su sección', () => {
    expect(catalog.linkTarget('signos vitales')).toBe('vitalSignsEntry');
    expect(catalog.linkTarget('solicitud interconsulta')).toBe('referralRequestEntrySection');
    expect(catalog.linkTarget('solicitud de interconsulta')).toBe('referralRequestEntrySection');
    expect(catalog.linkTarget('alergias')).toBeUndefined();
    const linked = catalog.linkedIds();
    expect(new Set(linked).size).toBe(linked.length);
    expect(linked[0]).toBe('alertEntrySection');
    expect(linked).toHaveLength(15);
  });
});
