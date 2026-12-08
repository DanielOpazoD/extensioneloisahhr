// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import '../../../extension/centro/hhr-ui-styles.js';

// A filled action under the pointer, the line of a button under the pointer and the veil under a window each have a
// token in ficha/hhr-ficha-tokens.css (DEC-130). No sheet writes them by hand again: one in the scope of the tokens
// reads the token, one that is not (a worklist, a page of the extension, a ::backdrop before Chrome 122) reads it with
// the token's own value as its fallback, and Centro HHR reads the role of HhrUiStyles.
const root = path.resolve('extension');
const tokenFile = readFileSync(path.join(root, 'ficha/hhr-ficha-tokens.css'), 'utf8');
const token = name => tokenFile.match(new RegExp(`--hhr-ficha-${name}\\s*:\\s*([^;]+);`))?.[1].trim();
const same = value => String(value).trim().replace(/\s+/g, ' ').toLowerCase();
const sources = (function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : walk(file);
    return /\.(?:css|js|html)$/.test(entry.name) && !file.endsWith('hhr-ficha-tokens.css') ? [file] : [];
  });
})(root);
const read = file => readFileSync(file, 'utf8');
/** A text without its var() calls, innermost first: what is left was written by hand. */
const outside = text => {
  let code = text;
  for (let before = ''; before !== code;) { before = code; code = code.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, 'var()'); }
  return code;
};

const roles = ['action-fill-hover', 'button-line-hover', 'veil'];
// The three values, in every notation a sheet has used for them.
const written = [
  ['action-fill-hover', /#1f4d48(?![0-9a-f])/gi],
  ['button-line-hover', /#9dbfb5(?![0-9a-f])/gi],
  ['veil', /rgba?\(\s*17[\s,]+38[\s,]+34\s*[,/]\s*(?:0?\.32|32%)\s*\)/gi],
];
// The window of Centro HHR moves to the roles of the ficha in PR #361, which is not merged yet: until then
// it keeps its own copies. Remove this exception with that change.
const pending = new Set(['centro/hhr-center-styles.js']);

describe('acción llena y línea bajo el puntero, y velo de las ventanas, con token (DEC-130)', () => {
  it('cada uno es un token de la ficha, con el valor que las hojas escribían a mano', () => {
    expect(Object.fromEntries(roles.map(name => [name, token(name)]))).toEqual({
      'action-fill-hover':'#1f4d48', 'button-line-hover':'#9dbfb5', veil:'rgb(17 38 34 / 32%)',
    });
  });

  it('ninguna hoja vuelve a escribir los tres valores a mano', () => {
    const found = sources.flatMap(file => {
      const name = path.relative(root, file).split(path.sep).join('/');
      if (pending.has(name)) return [];
      const code = outside(read(file));
      return written.flatMap(([role, pattern]) => (code.match(pattern) || []).map(value => `${name} ${value} (${role})`));
    });
    expect(found).toEqual([]);
  });

  it('el respaldo de cada lectura es el valor del token', () => {
    const calls = sources.flatMap(file => [...read(file).matchAll(/var\(--hhr-ficha-([a-z-]+),\s*((?:[^()]|\([^()]*\))*)\)/g)]
      .filter(([, name]) => roles.includes(name))
      .map(([call, name, fallback]) => ({ call, name, fallback, file: path.relative(root, file) })));
    expect(calls.length).toBeGreaterThan(10);
    expect(calls.filter(({ name, fallback }) => same(fallback) !== same(token(name))).map(({ file, call }) => `${file} ${call}`)).toEqual([]);
  });

  it('un ::backdrop lee el velo con su respaldo: antes de Chrome 122 no hereda nada de la página', () => {
    const bare = sources.flatMap(file => [...read(file).matchAll(/::backdrop\s*\{[^}]*\}/g)]
      .filter(([rule]) => /var\(--hhr-ficha-veil\)/.test(rule))
      .map(([rule]) => `${path.relative(root, file)} ${rule}`));
    expect(bare).toEqual([]);
  });

  it('Centro HHR los lee como papeles de HhrUiStyles', () => {
    const { roles: centro } = globalThis.HhrUiStyles;
    expect({ actionFillHover: centro.actionFillHover, buttonLineHover: centro.buttonLineHover, veil: centro.veil }).toEqual({
      actionFillHover:'var(--hhr-ficha-action-fill-hover, #1f4d48)',
      buttonLineHover:'var(--hhr-ficha-button-line-hover, #9dbfb5)',
      veil:'var(--hhr-ficha-veil, rgb(17 38 34 / 32%))',
    });
  });
});
