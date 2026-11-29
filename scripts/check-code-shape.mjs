// A ratchet for what makes the code hard to read: lines wider than 160 characters, files longer than
// 800 lines and, in a stylesheet, `!important` and ids written only to outweigh another rule; in a stylesheet or
// in the CSS a script writes, `:has()`, which Chrome rechecks as the page changes (a mark the view sets is read for
// free). Today's counts are kept in scripts/code-shape-baseline.json; a change may lower them, never
// raise them (a long file may grow only while its wide lines go down), and a new file starts at zero.
// When a change lowers a count, refresh the baseline with
// `node scripts/check-code-shape.mjs --update`, so that the gain is kept.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const WIDE = 160, LONG = 800;
const dir = new URL('../extension/', import.meta.url);
const baselineUrl = new URL('./code-shape-baseline.json', import.meta.url);
// Third-party libraries, minified and pinned in vendor-lock.json, are not code to read.
const vendored = new Set(JSON.parse(await readFile(new URL('vendor-lock.json', dir), 'utf8')).vendors.map(vendor => vendor.file));
// Paths are relative to extension/ (`ficha/hhr-ficha-themes.css`), as the manifest names them.
const files = (await readdir(dir, {recursive:true})).filter(name => /\.(js|css)$/.test(name) && !vendored.has(name)).sort();

const shape = {};
for (const name of files) {
  const lines = (await readFile(new URL(name, dir), 'utf8')).split('\n');
  const wide = lines.filter(line => line.length > WIDE).length;
  // In a stylesheet, what fights the cascade: `!important`, and ids written only to outweigh another rule.
  const text = lines.join('\n');
  const important = name.endsWith('.css') ? (text.match(/!important/g) || []).length : 0;
  const fakeIds = name.endsWith('.css') ? (text.match(/:not\(#hhr-[a-z]\)/g) || []).length : 0;
  // A comment that names :has() is not one.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(name.endsWith('.js') ? /^\s*\/\/.*$/gm : /$^/, '');
  const has = (code.match(/:has\(/g) || []).length;
  if (wide || lines.length > LONG || important || fakeIds || has) {
    shape[name] = {wide, ...(lines.length > LONG ? {lines:lines.length} : {}), ...(important ? {important} : {}), ...(fakeIds ? {fakeIds} : {}),
      ...(has ? {has} : {})};
  }
}

if (process.argv.includes('--update')) {
  await writeFile(baselineUrl, JSON.stringify(shape, null, 1) + '\n');
  console.info('Línea base de la forma del código actualizada.');
  process.exit(0);
}
const baseline = JSON.parse(await readFile(baselineUrl, 'utf8'));
const worse = [], better = [];
for (const name of files) {
  const now = shape[name] || {wide:0}, before = baseline[name] || {wide:0};
  if (now.wide > before.wide) worse.push(`${name}: ${now.wide} líneas de más de ${WIDE} caracteres (antes ${before.wide})`);
  // Splitting wide lines adds lines: a long file may grow when its wide lines went down in the same change.
  if ((now.lines || 0) > Math.max(before.lines || 0, LONG) && now.wide >= before.wide) worse.push(`${name}: ${now.lines} líneas (antes ${before.lines || 'menos de ' + LONG})`);
  for (const [key, words] of [['important', '!important'], ['fakeIds', 'ids ficticios (:not(#hhr-…))'], ['has', ':has()']]) {
    if ((now[key] || 0) > (before[key] || 0)) worse.push(`${name}: ${now[key]} ${words} (antes ${before[key] || 0})`);
  }
  if (now.wide < before.wide || (now.lines || 0) < (before.lines || 0) || (now.important || 0) < (before.important || 0) ||
      (now.fakeIds || 0) < (before.fakeIds || 0) || (now.has || 0) < (before.has || 0)) better.push(name);
}
if (worse.length) {
  console.error('La forma del código empeoró:\n' + worse.join('\n') + '\nParte la línea o el archivo; ver docs/arquitectura.md.');
  process.exit(1);
}
const total = Object.values(shape).reduce((sum, item) => sum + item.wide, 0);
const hasTotal = Object.values(shape).reduce((sum, item) => sum + (item.has || 0), 0);
console.info(`Forma del código: ${total} líneas anchas en ${Object.keys(shape).length} archivos y ${hasTotal} :has(), ninguno peor que la línea base.` +
  (better.length ? ` Mejoraron ${better.length}: actualiza la línea base con --update.` : ''));
