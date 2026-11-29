// The owner's decisions (docs/decisiones.md) and the checks that keep them, one with the other (owner, 29-11-2026).
// Each decision of the register is cited (DEC-nnn) by at least one test or capture; each citation names a decision
// of the register. A decision nobody checks is a wish; a citation of nothing misleads whoever reads the check.
//
// node scripts/check-decisions.mjs            (or: npm run check:decisions)
import fs from 'node:fs';
import path from 'node:path';

const register = fs.readFileSync('docs/decisiones.md', 'utf8');
const decided = new Set(register.match(/^\| (DEC-\d{3}) \|/gm)?.map(row => row.slice(2, 9)) || []);
const sources = ['src/tests', 'scripts'].flatMap(function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : /\.(?:m?js|ts)$/.test(entry.name) && entry.name !== 'check-decisions.mjs' ? [file] : [];
  });
});
const cited = new Map();
for (const file of sources) {
  for (const id of fs.readFileSync(file, 'utf8').match(/DEC-\d{3}/g) || []) cited.set(id, (cited.get(id) || new Set()).add(file));
}
const unchecked = [...decided].filter(id => !cited.has(id));
const unknown = [...cited.keys()].filter(id => !decided.has(id)).map(id => id + ' en ' + [...cited.get(id)].join(', '));
if (unchecked.length || unknown.length) {
  if (unchecked.length) console.error('Decisiones sin una prueba que las cite: ' + unchecked.join(', '));
  if (unknown.length) console.error('Citas de decisiones que no están en docs/decisiones.md: ' + unknown.join('; '));
  process.exit(1);
}
console.log(`Decisiones: ${decided.size} en docs/decisiones.md, cada una citada por una prueba.`);
