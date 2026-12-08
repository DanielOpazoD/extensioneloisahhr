// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-center-styles.js';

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

// The window draws in the same roles (DEC-129). What is still written by hand is listed here on purpose, each with
// its reason; docs/decisiones.md, DEC-129, holds the measure. A new literal has to be added here with its own.
const windowCss = () => {
  document.head.innerHTML = '';
  globalThis.HhrCenterStyles.ensureCenterStyles(document, globalThis.HhrUiStyles);
  return document.getElementById('hhr-prescription-print-styles').textContent;
};
const literals = text => (outside(text).match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi) || []).map(value => value.toLowerCase());

describe('la ventana de Centro HHR lee los papeles de la ficha (DEC-129)', () => {
  it('cada respaldo es el valor de su token', () => {
    const written = calls(windowCss());
    expect(written.length).toBeGreaterThan(150);
    const stale = written.filter(([name, fallback]) => !token(name) || same(fallback) !== same(token(name)));
    expect(stale).toEqual([]);
  });

  it('a mano quedan solo los tonos que la ficha tampoco tiene como papel', () => {
    // Each text takes the role the ficha gives the same job (DEC-129): secondary text muted, a table's cells ink and its
    // head ink-soft, a state that asks for attention attention-ink, a doubt alarm. What stays has no role in the ficha
    // either: the ficha writes the filled hover, the hover line, the veil and its shadow tint by hand too.
    expect(literals(windowCss())).toEqual([
      '#1f4d48', // --hhr-teal-700, the filled action under the pointer: the ficha's own hand-written value
      '#c8d4d1', '#a9bab5', // scrollbar thumb and its hover: no role; the ficha's thin scrollbars are by hand too
      'rgba(17,38,34,.32)', // the veil behind the window: the ficha's veil, by hand in each of its dialogs
      'rgba(17,38,34,.08)', // checked format shadow: the ficha's shadow tint
      '#9dbfb5', // centre action hover border: the ficha's hover line, by hand in its own buttons
    ]);
  });

  it('la única variable propia con valor escrito a mano es el verde oscuro del botón principal', () => {
    const own = [...windowCss().matchAll(/(--hhr-[a-z0-9-]+)\s*:\s*([^;]+);/g)]
      .filter(([, , value]) => literals(value).length).map(([, name, value]) => `${name}: ${value.trim()}`);
    expect(own).toEqual(['--hhr-teal-700: #1f4d48']);
  });

  it('tamaños de la escala de la ficha y pesos 400 y 600; el × de la ventana de aviso es un ícono', () => {
    const css = windowCss();
    const sizes = [...css.matchAll(/font-size:\s*([^;}]+)/g)].map(([, value]) => value.trim());
    expect(sizes.filter(value => !/^var\(--hhr-ficha-text-(?:tag|meta|body|title|lead),/.test(value))).toEqual(['20px']);
    const weights = [...css.matchAll(/font-weight:\s*([^;}]+)/g)].map(([, value]) => value.trim());
    expect([...new Set(weights)].sort()).toEqual(['400', roles.strong]);
  });
});
