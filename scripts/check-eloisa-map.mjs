// What the map of Eloísa knows (extension/contratos/eloisa-map.js) is not written again in a module (owner,
// 29-11-2026). The files that still carry their own copy are listed in scripts/eloisa-map-baseline.json, from before
// the map; the list can only shrink. A new copy fails: read it from HhrEloisaMap instead.
//
// node scripts/check-eloisa-map.mjs [--update]      (or: npm run check:eloisa-map)
import fs from 'node:fs';
import path from 'node:path';

const COPIES = [
  ['el selector de pestañas de ficha', /'\[role="tab"\]\[id\^="encounter-event-tab-"/],
  ['la ruta de una ficha', /encounter-list\(\?:-nurse\)\?/],
  ['la barra verde', /#menu-app-bar-element \.MuiToolbar-root/],
];
const MAPS = new Set(['extension/contratos/eloisa-map.js', 'extension/contratos/eloisa-map-main.js']);
const BASELINE = 'scripts/eloisa-map-baseline.json';
const files = (function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? (entry.name === 'vendor' ? [] : walk(file)) : /\.(?:js|css)$/.test(entry.name) ? [file] : [];
  });
})('extension').filter(file => !MAPS.has(file));
const found = {};
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const kinds = COPIES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  if (kinds.length) found[file] = kinds;
}
if (process.argv.includes('--update')) {
  fs.writeFileSync(BASELINE, JSON.stringify(found, null, 2) + '\n');
  console.log(`Línea base del mapa de Eloísa: ${Object.keys(found).length} archivos con copias propias.`);
  process.exit(0);
}
const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const added = Object.entries(found).flatMap(([file, kinds]) => kinds.filter(kind => !baseline[file]?.includes(kind)).map(kind => `${file}: ${kind}`));
const gone = Object.entries(baseline).flatMap(([file, kinds]) => kinds.filter(kind => !found[file]?.includes(kind)).map(kind => `${file}: ${kind}`));
if (added.length) {
  console.error('Copias nuevas de lo que sabe el mapa de Eloísa; léelas de HhrEloisaMap (extension/contratos/eloisa-map.js):\n  ' + added.join('\n  '));
  process.exit(1);
}
console.log(`Mapa de Eloísa: ${Object.keys(found).length} archivos aún con copias propias, ninguno nuevo.` +
  (gone.length ? ` Mejoraron ${gone.length}: actualiza la línea base con --update.` : ''));
