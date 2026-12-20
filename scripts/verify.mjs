// One command before a PR (owner, 29-11-2026): the unit tests and every check at once, then the captures of what the
// branch touches, a few at a time, with one line per result. What CI runs stays in CI; this only gives the answer
// sooner on the desk.
//
// node scripts/verify.mjs [--all] [--runtime] [--base=origin/main]      (or: npm run verify)
//   --all       every capture, whatever changed;   --runtime   also the runtime smoke (minutes).
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = name => args.includes('--' + name);
const base = args.find(arg => arg.startsWith('--base='))?.slice(7) || 'origin/main';
const out = mkdtempSync(path.join(os.tmpdir(), 'hhr-verify-'));

const checks = ['shape', 'style', 'load-order', 'contracts', 'source-tests', 'decisions', 'eloisa-map', 'version'].map(name => ['check:' + name, 'npm', ['run', '-s', 'check:' + name]]);
// The unit tests and the release check both build the package: one after the other, they do not trip on each other.
const builds = [['pruebas', 'npx', ['vitest', 'run']], ['check:release', 'npm', ['run', '-s', 'check:release']]];
const ficha = ['capture-summary', 'capture-history', 'capture-nursing-summary', 'capture-care-plan', 'capture-other-views',
  'capture-loading', 'capture-transitions', 'capture-evolution-reader', 'capture-real-structure'].map(name => [name, [name]])
  .concat(['escritorio', 'lectura', 'ingreso'].map(mode => ['capture-medical-round ' + mode, ['capture-medical-round', mode]]));
const areas = [
  [/^extension\/ficha\/|^scripts\/(?:inspect\/(?:summary-css|page)|ficha-capture-harness|summary-visual-fixture)/,
    [['presupuesto CSS del Resumen', ['inspect/summary-css', '--check']]]],
  [/^extension\/(?:ficha|clinico|centro)\/|^scripts\/(?:check-evolution-workspace|summary-visual-fixture|ficha-capture-harness|capture-(?:summary|history|nursing-summary|care-plan|other-views|loading|transitions|evolution-reader|medical-round|desktop-round|real-structure)|fixtures\/)/, ficha],
  [/^extension\/listas\/|^scripts\/capture-medical-worklist/, [['capture-medical-worklist', ['capture-medical-worklist']]]],
  [/^extension\/plantillas\/|^scripts\/capture-nurse-templates/, [['capture-nurse-templates', ['capture-nurse-templates']]]],
  [/^extension\/(?:centro\/|ficha\/hhr-ficha-(?:tokens|chrome)\.css)|^scripts\/capture-center/, [['capture-center', ['capture-center']]]],
  [/^extension\/(?:clinico\/clinical-checklist|listas\/|(?:entrega-enfermeria\/)?nursing-handoff-editor|ficha\/hhr-ficha-tokens)|^scripts\/capture-glyph-icons/,
    [['capture-glyph-icons', ['capture-glyph-icons']]]],
];
let changed = [];
try { changed = execFileSync('git', ['diff', '--name-only', base + '...HEAD'], { encoding: 'utf8' }).split('\n').concat(
  execFileSync('git', ['diff', '--name-only'], { encoding: 'utf8' }).split('\n')).filter(Boolean); } catch { changed = []; }
const captures = new Map();
for (const [pattern, list] of areas) if (flag('all') || changed.some(file => pattern.test(file))) for (const [name, run] of list) captures.set(name, run);

function run(label, command, commandArgs) {
  const started = Date.now();
  return new Promise(resolve => {
    const child = spawn(command, commandArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', chunk => { text += chunk; });
    child.stderr.on('data', chunk => { text += chunk; });
    child.on('close', code => {
      const seconds = Math.round((Date.now() - started) / 1000);
      const why = code ? (text.match(/AssertionError[^\n]*|Error: [^\n]*|FAIL[^\n]*|La forma del código empeoró[^\n]*|Decisiones sin[^\n]*/)?.[0] || text.trim().split('\n').at(-1) || '') : '';
      console.log(`${code ? '✗' : '✓'} ${label} · ${seconds} s${why ? '\n    ' + why.slice(0, 300) : ''}`);
      resolve(code === 0);
    });
  });
}
async function pool(tasks, size) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, async () => {
    while (next < tasks.length) results.push(await tasks[next++]());
  }));
  return results;
}

console.log(`Verificando contra ${base}: ${changed.length} archivos cambiados, ${captures.size} capturas.`);
const quick = await Promise.all(checks.map(([label, command, commandArgs]) => run(label, command, commandArgs)));
for (const [label, command, commandArgs] of builds) quick.push(await run(label, command, commandArgs));
const slow = await pool([...captures].map(([label, [script, ...rest]]) => () =>
  run(label, 'node', [path.join('scripts', script + '.mjs'), 'WORKTREE', path.join(out, label.replace(/\s+/g, '-')), ...rest])), 3);
const runtime = flag('runtime')
  ? [
      await run('smoke runtime', 'node', ['scripts/smoke-rayen-extension-runtime.mjs']),
      await run('smoke exalab', 'node', ['scripts/smoke-exalab-connect-runtime.mjs']),
    ]
  : [];
const failed = [...quick, ...slow, ...runtime].filter(ok => !ok).length;
console.log(failed ? `${failed} con fallas. Imágenes de las capturas en ${out}` : `Todo en verde. Imágenes de las capturas en ${out}`);
process.exit(failed ? 1 : 0);
