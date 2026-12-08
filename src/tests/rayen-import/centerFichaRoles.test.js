// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import '../../../extension/centro/hhr-ui-styles.js';

// Centro HHR draws in the vocabulary of the ficha (docs/estilo-ficha.md, rule 38; DEC-124). The operations bar and
// the names the other sheets of Centro still read take each colour and size from a role of
// ficha/hhr-ficha-tokens.css, and where the tokens are not in scope the fallback is the token's own value.
const tokenFile = readFileSync(path.resolve('extension/ficha/hhr-ficha-tokens.css'), 'utf8');
const token = name => tokenFile.match(new RegExp(`--hhr-ficha-${name}\\s*:\\s*([^;]+);`))?.[1];
const same = value => String(value).trim().replace(/\s*,\s*/g, ',').toLowerCase();
/** Each var(--hhr-ficha-…, fallback) written in a text, with its fallback. */
const calls = text => [...text.matchAll(/var\(--hhr-ficha-([a-z-]+),\s*((?:[^()]|\([^()]*\))*)\)/g)].map(([, name, fallback]) => [name, fallback]);
/** A text without its var() calls: what is left was written by hand. */
const outside = text => text.replace(/var\((?:[^()]|\([^()]*\))*\)/g, 'var()');

const { roles, tokens, tokenRule, barCss } = globalThis.HhrUiStyles;

describe('Centro HHR lee los papeles de la ficha (DEC-124)', () => {
  it('cada respaldo es el valor de su token, en la barra y en los nombres que leen las otras hojas', () => {
    const written = [...Object.values(roles), barCss, tokenRule('#hhr-prescription-print-modal')].flatMap(calls);
    expect(written.length).toBeGreaterThan(100);
    const missing = [...new Set(written.map(([name]) => name))].filter(name => !token(name));
    expect(missing).toEqual([]);
    const stale = written.filter(([name, fallback]) => same(fallback) !== same(token(name)));
    expect(stale).toEqual([]);
  });

  it('los nombres de siempre valen un papel: la conexión en orden es el acento, la degradada la bandera y la caída la alarma', () => {
    const roleOf = Object.fromEntries(Object.entries(roles).map(([name, value]) => [value, name]));
    expect(Object.fromEntries(Object.entries(tokens).map(([name, value]) => [name, roleOf[value]]))).toEqual({
      navy950:'tip', navy900:'tip', teal700:'action', teal600:'accent', teal500:'action', tealInk:'action', teal050:'actionHover',
      ink900:'ink', ink700:'inkSoft', ink500:'muted', line200:'line', surface:'surface',
      green600:'accent', greenInk:'completeInk', amber600:'flag', amberInk:'attentionInk', red600:'alarm', redInk:'alarm',
    });
  });

  it('la barra no escribe a mano colores ni tamaños: tamaños 11/12/13/15 px y pesos 400 y 600 de la ficha', () => {
    const css = outside(barCss);
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) || []).toEqual([]);
    const sizes = [...barCss.matchAll(/font-size:\s*([^;}]+)/g)].map(([, value]) => value.trim());
    expect(sizes.filter(value => !/^var\(--hhr-ficha-text-(?:tag|meta|body|title|lead),/.test(value))).toEqual([]);
    const weights = [...barCss.matchAll(/font-weight:\s*([^;}]+)/g)].map(([, value]) => value.trim());
    expect([...new Set(weights)].sort()).toEqual(['400', roles.strong]);
  });
});
