// A control's icon is one of the set in the ficha's tokens, never a character of text (DEC-128).
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve('extension');
const tokens = readFileSync(path.join(root, 'ficha/hhr-ficha-tokens.css'), 'utf8');
// The icons, by name, with the SVG each one draws.
const icons = new Map([...tokens.slice(tokens.indexOf(':root {')).matchAll(
  /(--hhr-icon-[\w-]+):\s*url\("data:image\/svg\+xml,([\s\S]*?)"\);/g,
)].map(([, name, svg]) => [name, decodeURIComponent(svg.replace(/\\\n/g, ''))]));
// Every file of extension/ with code, but the bundled libraries and the centre's, which changes on its own (DEC-124).
const files = readdirSync(root, { recursive: true }).map(String)
  .filter(name => /\.(?:js|css|html)$/.test(name) && !/^(?:vendor|centro)[\\/]/.test(name));
const code = name => readFileSync(path.join(root, name), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');

describe('íconos del set en vez de caracteres (DEC-128)', () => {
  it('declara cada ícono en la raíz, con el trazo de los demás', () => {
    const wanted = ['close', 'check', 'star', 'star-filled', 'refresh', 'chevron-right', 'chevron-down']
      .map(name => '--hhr-icon-' + name);
    expect(wanted.filter(name => !icons.has(name))).toEqual([]);
    // One stroke for the family: a 24 px box, round ends, no fill but where the icon says so.
    const unlike = [...icons].filter(([, svg]) => !/viewBox='0 0 24 24'/.test(svg) ||
      !/stroke-linecap='round'/.test(svg) || !/stroke-linejoin='round'/.test(svg)).map(([name]) => name);
    expect(unlike).toEqual([]);
    const filled = [...icons].filter(([, svg]) => /<path[^>]*fill='black'/.test(svg)).map(([name]) => name);
    expect(filled).toEqual(['--hhr-icon-star-filled']);
  });

  it('no deja un ícono que una hoja use sin declarar', () => {
    const used = new Set(files.flatMap(name => [...code(name).matchAll(/var\((--hhr-icon-[\w-]+)/g)].map(match => match[1])));
    expect([...used].filter(name => !icons.has(name))).toEqual([]);
  });

  it('ningún control dibuja su ícono con un carácter', () => {
    // These only ever drew an icon; ✓ and × also live in sentences («✓ Guardado», «×2»), so a lone one is the icon.
    const iconOnly = /[⋮✕▾▼▸★☆↻]/;
    const lone = /(['"`>])\s*[✓×]\s*(['"`<])/;
    const offenders = files.flatMap(name => code(name).split('\n')
      .flatMap((line, index) => iconOnly.test(line) || lone.test(line) ? [name + ':' + (index + 1) + ' ' + line.trim()] : []));
    expect(offenders).toEqual([]);
  });
});
