import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

// One geometry (DEC-125): the corners, the shadows and the layers of the ficha, the worklists, the nursing handoff and
// the clinical checklists read hhr-ficha-tokens.css. Centro HHR has a task of its own and is left out; vendors are
// not ours. Where a sheet reads one of these tokens with a fallback, anywhere in extension/, the fallback is the
// token's own value.
const root = path.resolve('extension');
const tokens = Object.fromEntries([...readFileSync(path.join(root, 'ficha/hhr-ficha-tokens.css'), 'utf8')
  .matchAll(/(--hhr-(?:ficha-[a-z-]+|layer-[a-z-]+))\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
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
// What a value writes by hand: without its !important and without every function that reads one of our tokens
// (a var() with its fallback, or a calc() built on one).
function byHand(value) {
  let rest = value.replace(/!\s*important/, '');
  for (let previous; previous !== rest;) {
    previous = rest;
    rest = rest.replace(/\b(?:var|calc)\((?:[^()]|\([^()]*\))*\)/g, call => (/--hhr-/.test(call) ? ' ' : call));
  }
  return rest.trim();
}
const values = (property, file) => declarations(readFileSync(file, 'utf8')).flatMap(declaration => {
  const [, , value] = declaration.match(new RegExp(`^(${property})\\s*:\\s*([\\s\\S]+)$`)) || [];
  return value ? [{ file: name(file), value: value.trim(), hand: byHand(value) }] : [];
});
const radii = scoped.flatMap(file => values('border(?:-[a-z]+)*-radius', file));
const shadows = scoped.flatMap(file => values('box-shadow', file));
const layers = scoped.flatMap(file => values('z-index', file));

describe('una geometría para la ficha y las listas (DEC-125)', () => {
  it('nombra cuatro esquinas, dos elevaciones y las capas de la página', () => {
    expect(Object.fromEntries(Object.entries(tokens).filter(([token]) => /radius|shadow|^--hhr-layer-/.test(token)))).toEqual({
      '--hhr-ficha-raised-shadow': '0 1px 2px rgb(17 38 34 / 10%)',
      '--hhr-ficha-floating-shadow': '0 12px 36px rgb(17 38 34 / 18%)',
      '--hhr-ficha-radius': '8px',
      '--hhr-ficha-radius-small': '4px',
      '--hhr-ficha-radius-pill': '999px',
      '--hhr-ficha-button-radius': '6px',
      '--hhr-layer-content': '1',
      '--hhr-layer-sticky': '3',
      '--hhr-layer-veil': '950',
      '--hhr-layer-menu': '1160',
      '--hhr-layer-notice': '1300',
      '--hhr-layer-veil-full': '10000',
      '--hhr-layer-top': '2147483100',
    });
  });

  it('cada esquina lee su token: a mano solo quedan 0 y los 2 px de una marca o de un anillo de foco', () => {
    // The loading silhouette copies the corner of Centro HHR's capsule (centro/hhr-ui-styles.js), which keeps its own.
    const copied = { 'ficha/hhr-ficha-loading.css': ['10px'] };
    const allowed = file => ['0', '2px', 'inherit', ...(copied[file] || [])];
    const loose = radii.filter(({ file, hand }) => hand.split(/[\s/]+/).filter(Boolean)
      .some(part => !allowed(file).includes(part)));
    expect(loose.map(({ file, value }) => `${file} border-radius:${value}`)).toEqual([]);
  });

  it('una superficie que proyecta sombra hacia abajo es elevada o flotante', () => {
    // A drop shadow: not inset, and with a vertical offset that throws it below the surface. A ring, a glow and the
    // shadow that the bar of pending changes throws upward, from the foot of the window, are not elevations.
    const drops = shadows.filter(({ hand }) => hand.split(/,(?![^(]*\))/).some(layer => {
      const [, y] = layer.trim().match(/^(?!inset)-?[\d.]+(?:px)?\s+([\d.]+)px\s+[\d.]+px/) || [];
      return Number(y) > 0;
    }));
    expect(drops.map(({ file, value }) => `${file} box-shadow:${value}`)).toEqual([]);
  });

  it('cada capa tiene nombre: ningún z-index se escribe a mano', () => {
    const loose = layers.filter(({ hand }) => hand !== '');
    expect(loose.map(({ file, value }) => `${file} z-index:${value}`)).toEqual([]);
  });

  it('el respaldo de cada token de forma es el valor del token, en toda la extensión', () => {
    const named = '--hhr-(?:ficha-(?:radius(?:-small|-pill)?|button-radius|raised-shadow|floating-shadow)|layer-[a-z-]+)';
    const shape = new RegExp(`var\\(\\s*(${named})\\s*,\\s*((?:[^()]|\\([^()]*\\))*)\\)`, 'g');
    const stale = walk(root).flatMap(file => [...readFileSync(file, 'utf8').matchAll(shape)]
      .filter(([, token, fallback]) => fallback.replace(/\s+/g, ' ').trim() !== tokens[token])
      .map(([call]) => `${name(file)} ${call}`));
    expect(stale).toEqual([]);
  });
});
