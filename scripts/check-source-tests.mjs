// A ratchet for tests that read the source of extension/ and look for words in it
// (`expect(source).toContain('…')`, `toMatch(/…/)`). They break on a rewrite that changes nothing and do not
// test what the code does. Today's count per test file is kept in scripts/source-tests-baseline.json; a change
// may lower it, never raise it, and a new test file starts at zero. Negative guards (`.not.toContain`) do not
// count: they keep logic out of a file and are cheap. To test behaviour instead, load the module and call it
// (see src/tests/support/workerHarness.js). When a count goes down, keep the gain with
// `node scripts/check-source-tests.mjs --update`.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../src/tests/', import.meta.url);
const baselineUrl = new URL('./source-tests-baseline.json', import.meta.url);
const files = (await readdir(dir, {recursive:true})).filter(name => /\.test\.[jt]sx?$/.test(name)).sort();
// A test reads the extension's source when it reads a file and names extension/.
const readsSource = text => /readFileSync|readFile\(/.test(text) && /['"`/]extension\//.test(text);
const positive = /(?<!\.not)\.(?:toContain\(\s*['"`]|toMatch\(\s*\/)/g;

const counts = {};
for (const name of files) {
  const text = await readFile(new URL(name, dir), 'utf8');
  if (!readsSource(text)) continue;
  const count = (text.match(positive) || []).length;
  if (count) counts[name.split('\\').join('/')] = count;
}

if (process.argv.includes('--update')) {
  await writeFile(baselineUrl, JSON.stringify(counts, null, 1) + '\n');
  console.info('Línea base de las pruebas que buscan texto actualizada.');
  process.exit(0);
}
const baseline = JSON.parse(await readFile(baselineUrl, 'utf8'));
const worse = Object.entries(counts).filter(([name, count]) => count > (baseline[name] || 0))
  .map(([name, count]) => `${name}: ${count} búsquedas de texto en el código (antes ${baseline[name] || 0})`);
if (worse.length) {
  console.error('Subieron las pruebas que buscan texto en el código de extension/:\n' + worse.join('\n') +
    '\nPrueba lo que el módulo hace (cárgalo y llama a su API) en vez de buscar texto en su fuente.');
  process.exit(1);
}
const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
const before = Object.values(baseline).reduce((sum, count) => sum + count, 0);
console.info(`Pruebas que buscan texto: ${total} en ${Object.keys(counts).length} archivos, ninguna más que la línea base.` +
  (total < before ? ` Bajaron de ${before}: actualiza la línea base con --update.` : ''));
