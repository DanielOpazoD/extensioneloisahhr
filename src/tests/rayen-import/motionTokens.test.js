import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

// One rhythm (DEC-123): the motion of the ficha, the worklists and their dialogs reads its durations and its curve
// from hhr-ficha-tokens.css. Centro HHR comes in one sheet at a time: its window is in (DEC-129); the bar, the
// workspace and the view switch keep their own pace for now. Vendors are not ours.
const root = path.resolve('extension');
const centroIn = ['hhr-center-styles.js'];
const tokens = Object.fromEntries([...readFileSync(path.join(root, 'ficha/hhr-ficha-tokens.css'), 'utf8')
  .matchAll(/--hhr-motion-([a-z-]+)\s*:\s*([^;]+);/g)].map(([, token, value]) => [token, value.trim()]));
const sources = (function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return dir === root && entry.name === 'vendor' ? [] : walk(file);
    if (path.basename(dir) === 'centro' && !centroIn.includes(entry.name)) return [];
    return /\.(?:css|js|html)$/.test(entry.name) ? [file] : [];
  });
})(root);

// Every declaration with the blocks around it (selectors and at-rules, outermost first). In a script the sheet
// lives in a template: the script's own braces only add blocks that name no media.
function declarations(text) {
  const found = [], within = [];
  let buffer = '';
  const flush = () => { const declaration = buffer.trim(); buffer = ''; if (declaration) found.push({ declaration, within: [...within] }); };
  for (const char of text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')) {
    if (char === '{') { within.push(buffer.trim()); buffer = ''; }
    else if (char === '}') { flush(); within.pop(); }
    else if (char === ';') flush();
    else buffer += char;
  }
  return found;
}
// The parts of a list, split at its own commas and not at those inside a var() or a cubic-bezier().
function parts(value) {
  const list = [''];
  let depth = 0;
  for (const char of value) {
    depth += char === '(' ? 1 : char === ')' ? -1 : 0;
    if (char === ',' && depth === 0) list.push(''); else list[list.length - 1] += char;
  }
  return list.map(part => part.trim());
}
const tokenCall = /var\(\s*--hhr-motion-([a-z-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g;
const durations = value => value.match(/(?<![\w.#-])\d*\.?\d+m?s\b/g) || [];
const curves = value => value.match(/\b(?:ease(?:-in-out|-in|-out)?|linear|step-start|step-end)\b|steps\([^)]*\)|cubic-bezier\([^)]*\)/g) || [];
const media = (rule, query) => rule.within.some(block => new RegExp(`prefers-reduced-motion\\s*:\\s*${query}`).test(block));

const sheets = sources.map(file => ({
  file: path.relative(root, file).split(path.sep).join('/'),
  rules: declarations(readFileSync(file, 'utf8')).flatMap(({ declaration, within }) => {
    const [, property, value] = declaration.match(/^((?:transition|animation)(?:-duration|-timing-function|-delay)?)\s*:\s*([\s\S]*)$/) || [];
    return property ? [{ property, value: value.replace(/!\s*important/, '').trim(), within }] : [];
  }),
})).filter(sheet => sheet.rules.length);
// What moves: not `none`, and not the guard that stops or slows a motion for whoever asks for less of it.
const moving = rule => !/^none\b/.test(rule.value) && !media(rule, 'reduce');
// Endless turns and glows (a spinner, the breath of a loading placeholder) keep their own pace.
const endless = rule => /\binfinite\b/.test(rule.value);
// A wait written as an animation jumps at its end: nothing glides.
const wait = rule => /\bstep-end\b/.test(rule.value);

describe('un solo ritmo para el movimiento de la ficha y las listas (DEC-123)', () => {
  it('nombra los pasos ya decididos con su valor de siempre', () => {
    expect(tokens).toEqual({
      fast: '120ms',
      fade: '150ms', // DEC-094
      standard: '160ms', // DEC-070
      view: '170ms', // regla 44 de docs/estilo-ficha.md
      veil: '300ms', // regla 44
      highlight: '900ms', // DEC-118
      ease: 'cubic-bezier(.2, 0, 0, 1)', // DEC-070
      'ease-exit': 'ease-in',
    });
  });

  it('cada token que se lee existe y su respaldo, si lo hay, es el valor del token', () => {
    const wrong = sheets.flatMap(({ file, rules }) => rules.flatMap(({ value }) => [...value.matchAll(tokenCall)]
      .filter(([, token, fallback]) => !(token in tokens) ||
        (fallback !== undefined && fallback.replace(/\s+/g, '') !== tokens[token].replace(/\s+/g, '')))
      .map(([call]) => `${file} ${call}`)));
    expect(wrong).toEqual([]);
  });

  it('fuera de los tokens quedan solo las dos esperas de la carga y los giros continuos', () => {
    const loose = sheets.flatMap(({ file, rules }) => rules.filter(rule => moving(rule) && !endless(rule))
      .map(({ value }) => value.replace(tokenCall, ''))
      .flatMap(value => [...durations(value), ...curves(value)].map(literal => `${file} ${literal}`)));
    // hhr-ficha-loading.css: the round's lines wait 1.2 s for their card and the loading stage gives up at 4.5 s.
    expect(loose).toEqual([
      'ficha/hhr-ficha-loading.css 1.2s',
      'ficha/hhr-ficha-loading.css step-end',
      'ficha/hhr-ficha-loading.css 4.5s',
      'ficha/hhr-ficha-loading.css step-end',
    ]);
  });

  it('lo que responde a la mano (fondo, color, borde) cambia en el paso rápido y la curva única', () => {
    const slow = sheets.flatMap(({ file, rules }) => rules
      .filter(rule => moving(rule) && rule.property === 'transition')
      .flatMap(({ value }) => parts(value).filter(part => /^(?:background|color|border|outline)/.test(part)))
      .filter(part => [...part.matchAll(tokenCall)].map(([, token]) => token).join(' ') !== 'fast ease')
      .map(part => `${file} ${part}`));
    expect(slow).toEqual([]);
  });

  it('cada hoja animada respeta prefers-reduced-motion', () => {
    // Each motion waits for no-preference, or the sheet stops or slows it under reduce.
    const unguarded = sheets.filter(({ rules }) => !rules.some(rule => media(rule, 'reduce')) &&
      rules.some(rule => moving(rule) && !wait(rule) && !media(rule, 'no-preference'))).map(({ file }) => file);
    expect(unguarded).toEqual([]);
  });

  it('el recorrido ve las hojas que se mueven', () => {
    // A walk that found nothing would pass every check above.
    expect(sheets.filter(({ rules }) => rules.some(moving)).map(({ file }) => file).sort()).toEqual([
      'centro/hhr-center-styles.js',
      'clinico/clinical-checklist.css',
      'ficha/hhr-ficha-chrome.css',
      'ficha/hhr-ficha-dialogs.css',
      'ficha/hhr-ficha-evolution-stack.css',
      'ficha/hhr-ficha-evolution-workspace.css',
      'ficha/hhr-ficha-instruments.css',
      'ficha/hhr-ficha-loading.css',
      'ficha/hhr-ficha-patient-bar.css',
      'ficha/hhr-ficha-summary-actions.css',
      'ficha/hhr-ficha-transitions.css',
      'gestion-camas/gestion-camas-connection-indicator.js',
      'listas/hhr-native-worklist-presentation.js',
      'listas/hhr-nursing-worklist.css',
      'listas/hhr-worklist-boot.css',
    ]);
  });
});
