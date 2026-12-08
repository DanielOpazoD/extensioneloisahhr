import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

// Three control heights (DEC-126): a tag, a row tool or a small link (24 px), a control (28 px) and a primary one
// (32 px), in the ficha, the worklists, the nursing handoff and the clinical checklists. The line of Eloísa's buttons
// in Compacto (26 px, rule 25) keeps its own token, and what lines up with it reads that token. Touch targets of 44 px
// are not control heights. Centro HHR has a task of its own and is left out; vendors are not ours.
const root = path.resolve('extension');
const sheet = readFileSync(path.join(root, 'ficha/hhr-ficha-tokens.css'), 'utf8');
const tokens = {};
for (const [, token, value] of sheet.matchAll(/(--hhr-ficha-[a-z-]+)\s*:\s*([^;]+);/g)) tokens[token] ??= value.trim();
const resolve = value => value.replace(/var\((--hhr-ficha-[a-z-]+)\)/g, (call, token) => (tokens[token] ? resolve(tokens[token]) : call));
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === 'vendor' ? [] : walk(file);
  return /\.(?:css|js|html)$/.test(entry.name) && !file.endsWith('hhr-ficha-tokens.css') ? [file] : [];
});
const name = file => path.relative(root, file).split(path.sep).join('/');
const scoped = ['ficha', 'listas', 'entrega-enfermeria', 'clinico'].flatMap(dir => walk(path.join(root, dir)));

// Every declaration of a sheet, or of the CSS a script writes in a template.
function declarations(text) {
  const found = [];
  let buffer = '';
  for (const char of text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')) {
    if (char === '{' || char === '}' || char === ';') { found.push(buffer.trim()); buffer = ''; } else buffer += char;
  }
  return found.concat(buffer.trim()).filter(Boolean);
}
const heights = scoped.flatMap(file => declarations(readFileSync(file, 'utf8')).flatMap(declaration => {
  const [, property, value] = declaration.match(/^((?:min-|max-)?(?:height|block-size))\s*:\s*([\s\S]+)$/) || [];
  return property ? [{ file: name(file), declaration: `${property}:${value.trim()}`, value: value.replace(/!\s*important/, '').trim() }] : [];
}));

describe('tres alturas de control para la ficha y las listas (DEC-126)', () => {
  it('nombra las tres alturas, la línea de botones de Eloísa y el campo de un formulario', () => {
    expect(Object.fromEntries(['--hhr-ficha-control-small', '--hhr-ficha-control', '--hhr-ficha-control-large', '--hhr-ficha-form-control',
      '--hhr-ficha-button'].map(token => [token, resolve(tokens[token])]))).toEqual({
      '--hhr-ficha-control-small': '24px',
      '--hhr-ficha-control': '28px',
      '--hhr-ficha-control-large': '32px',
      '--hhr-ficha-form-control': '32px',
      '--hhr-ficha-button': '26px',
    });
    // With a touch pointer, a field of a form is a target of 44 px.
    expect(sheet.match(/@media screen and \(pointer:coarse\) \{[^}]*--hhr-ficha-form-control:\s*([^;]+);/)?.[1]).toBe('44px');
  });

  it('ninguna altura de control se escribe a mano: ni 24, 26, 28, 30 ni 32 px', () => {
    // Two pictures keep their size: the avatar of the account in the green bar and the Rongorongo icon of the worklists.
    const pictures = ['ficha/hhr-ficha-chrome.css block-size:26px', 'listas/hhr-worklist-boot.css height:24px'];
    const loose = heights.filter(({ value }) => /^(?:24|26|28|30|32)px$/.test(value))
      .map(({ file, declaration }) => `${file} ${declaration}`).filter(entry => !pictures.includes(entry));
    expect(loose).toEqual([]);
  });

  it('el respaldo de cada altura es el valor de su token, en toda la extensión', () => {
    const shape = /var\(\s*(--hhr-ficha-(?:control(?:-small|-large)?|form-control|button))\s*,\s*([^()]*)\)/g;
    const stale = walk(root).flatMap(file => [...readFileSync(file, 'utf8').matchAll(shape)]
      .filter(([, token, fallback]) => fallback.trim() !== resolve(tokens[token]))
      .map(([call]) => `${name(file)} ${call}`));
    expect(stale).toEqual([]);
  });
});
