// A ratchet for colours and pixel font sizes written by hand (owner, 08-12-2026). A view names a role and takes its
// value from ficha/hhr-ficha-tokens.css (docs/estilo-ficha.md, rule 38): a colour or a size written in a rule is one
// more value a change of palette or of scale has to find. Counted per file, in a stylesheet and in the CSS a script
// writes: hex colours, rgb()/hsl() colours and font sizes in px. A value inside var(--token, …), an rgb() or a shadow
// too, is the default of a named role and does not count. Today's counts are kept in
// scripts/style-literals-baseline.json; a change may lower them, never raise them, and a new file starts at zero. When
// a count goes down, keep the gain with `node scripts/check-style-literals.mjs --update`.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../extension/', import.meta.url);
const baselineUrl = new URL('./style-literals-baseline.json', import.meta.url);
// The tokens are where the values live; third-party libraries are not code to read.
const tokens = 'ficha/hhr-ficha-tokens.css';
const vendored = new Set(JSON.parse(await readFile(new URL('vendor-lock.json', dir), 'utf8')).vendors.map(vendor => vendor.file));
const files = (await readdir(dir, {recursive:true}))
  .map(name => name.split('\\').join('/'))
  .filter(name => /\.(js|css)$/.test(name) && name !== tokens && !vendored.has(name)).sort();

/** The text without comments and without the defaults of var(), innermost first. */
function readable(text, css) {
  let code = text.replace(/\/\*[\s\S]*?\*\//g, '');
  if (!css) code = code.replace(/^\s*\/\/.*$/gm, '');
  for (let before = ''; before !== code;) { before = code; code = code.replace(/var\((?:[^()]|\([^()]*\))*\)/g, 'var()'); }
  return code;
}

/** What a file writes by hand: colours and pixel font sizes. */
function count(text, css) {
  const code = readable(text, css);
  // `&#123;` is a character of HTML, not a colour.
  const colors = (code.match(/(?<![&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g) || []).length +
    (code.match(/\b(?:rgba?|hsla?)\(/g) || []).length;
  const sizes = (code.match(/\bfont-size\s*:\s*-?\d*\.?\d+px\b/g) || []).length +
    (code.match(/\bfont\s*:[^;{}'"`]*?\d*\.?\d+px\b/g) || []).length +
    (code.match(/\bfontSize\s*[:=]\s*['"`]\d*\.?\d+px\b/g) || []).length;
  return {colors, sizes};
}

const literals = {};
for (const name of files) {
  const found = count(await readFile(new URL(name, dir), 'utf8'), name.endsWith('.css'));
  if (found.colors || found.sizes) literals[name] = found;
}

if (process.argv.includes('--update')) {
  await writeFile(baselineUrl, JSON.stringify(literals, null, 1) + '\n');
  console.info('Línea base de colores y tamaños escritos a mano actualizada.');
  process.exit(0);
}
const baseline = JSON.parse(await readFile(baselineUrl, 'utf8'));
const worse = [], better = [];
for (const name of files) {
  const now = literals[name] || {colors:0, sizes:0}, before = baseline[name] || {colors:0, sizes:0};
  if (now.colors > before.colors) worse.push(`${name}: ${now.colors} colores escritos a mano (antes ${before.colors})`);
  if (now.sizes > before.sizes) worse.push(`${name}: ${now.sizes} tamaños de letra en px (antes ${before.sizes})`);
  if (now.colors < before.colors || now.sizes < before.sizes) better.push(name);
}
if (worse.length) {
  console.error('Subieron los colores o tamaños escritos a mano:\n' + worse.join('\n') +
    `\nUsa un token de ${tokens} (var(--hhr-ficha-…)); ver docs/estilo-ficha.md.`);
  process.exit(1);
}
const total = key => Object.values(literals).reduce((sum, item) => sum + item[key], 0);
console.info(`Estilos escritos a mano: ${total('colors')} colores y ${total('sizes')} tamaños en px en ${Object.keys(literals).length} archivos, ` +
  'ninguno más que la línea base.' + (better.length ? ` Bajaron en ${better.length}: actualiza la línea base con --update.` : ''));
