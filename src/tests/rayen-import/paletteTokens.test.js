import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

// One palette (DEC-121): a tone that only stood in for a token of hhr-ficha-tokens.css is not written by hand
// again, and where a sheet reads one of those tokens with a fallback, the fallback is the token's own value.
const root = path.resolve('extension');
const tokens = readFileSync(path.join(root, 'ficha/hhr-ficha-tokens.css'), 'utf8');
const tokenValue = name => tokens.match(new RegExp(`--hhr-ficha-${name}\\s*:\\s*(#[0-9a-f]{3,8})\\s*;`, 'i'))?.[1].toLowerCase();
const sources = (function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : walk(file);
    return /\.(?:css|js|html)$/.test(entry.name) && !file.endsWith('hhr-ficha-tokens.css') ? [file] : [];
  });
})(root);
const read = file => readFileSync(file, 'utf8');

// The tone each one stood in for: hover, quiet band, skeleton, warm highlight, focus ring and side accent.
const retired = ['#edf4f1', '#edf5f2', '#e6eeec', '#fff4e0', '#704200', '#247c73'];
const roles = ['action-hover', 'table-band', 'line-soft', 'attention-band', 'attention-ink', 'focus', 'accent'];

describe('paleta única de la ficha y las listas (DEC-121)', () => {
  it('no vuelve a escribir a mano los tonos que hacían de un token', () => {
    const found = sources.flatMap(file => retired
      .filter(tone => new RegExp(`${tone}(?![0-9a-f])`, 'i').test(read(file)))
      .map(tone => `${path.relative(root, file)} ${tone}`));
    expect(found).toEqual([]);
  });

  it('el respaldo de cada token de esos papeles es el valor del token', () => {
    expect(roles.filter(name => !tokenValue(name))).toEqual([]);
    const stale = sources.flatMap(file => [...read(file).matchAll(/var\(--hhr-ficha-([a-z-]+),\s*(#[0-9a-f]{3,8})\)/gi)]
      .filter(([, name, fallback]) => roles.includes(name) && fallback.toLowerCase() !== tokenValue(name))
      .map(([call]) => `${path.relative(root, file)} ${call}`));
    expect(stale).toEqual([]);
  });
});
