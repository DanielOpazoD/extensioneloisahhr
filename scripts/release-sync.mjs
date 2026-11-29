// Bring a branch up to date with main without fighting over the version (owner, 29-11-2026).
//
// Every PR carries its own version (main + 1) and its notes at the top of CHANGELOG.md, so two PRs that run side by
// side always collide in the same six places once the first one merges. This merges origin/main; when the only
// conflicts are those files, it takes main's copies, prepares the next version over it (scripts/next-version.mjs)
// and puts this branch's notes back under it. Any other conflict stops the merge for a person to resolve.
//
// node scripts/release-sync.mjs            (or: npm run release:sync)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const VERSIONED = ['CHANGELOG.md', 'package.json', 'package-lock.json', 'extension/manifest.json',
  'extension/fichamedico/inject-fichamedico.js', 'extension/gestion-camas/inject-gestioncamas.js'];
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const tryGit = (...args) => { try { return { ok: true, out: git(...args) }; } catch (error) { return { ok: false, out: String(error.stdout || error.message) }; } };

if (git('status', '--porcelain')) throw new Error('Guarda o descarta los cambios pendientes antes de sincronizar.');
// This branch's notes: the section of its own version, as it stands before the merge.
const ownVersion = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8')).version;
const sectionOf = (text, version) => text.split(/^## /m).find(entry => entry.split('\n')[0].trim() === version);
const ownNotes = sectionOf(fs.readFileSync('CHANGELOG.md', 'utf8'), ownVersion)?.split('\n').slice(1).join('\n').trim();

git('fetch', '-q', 'origin', 'main');
const mainVersion = JSON.parse(git('show', 'origin/main:extension/manifest.json')).version;
const merge = tryGit('merge', '--no-edit', 'origin/main');
const conflicted = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
const others = conflicted.filter(file => !VERSIONED.includes(file));
if (!merge.ok && !conflicted.length) throw new Error('La fusión con main falló: ' + merge.out);
if (others.length) {
  console.error('Conflictos que no son de versión; resuélvelos a mano y luego corre npm run release:prepare:\n  ' + others.join('\n  '));
  process.exit(1);
}
if (conflicted.length) git('checkout', '--theirs', '--', ...conflicted);
// The notes of main's own version may sit under this branch's number after an automatic merge: start from main's.
git('checkout', 'origin/main', '--', 'CHANGELOG.md');
execFileSync('node', ['scripts/next-version.mjs'], { stdio: 'inherit' });
const version = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8')).version;
// They are this branch's when main does not say the same under that number (two PRs often carry the same one).
const mainNotes = sectionOf(git('show', 'origin/main:CHANGELOG.md'), ownVersion)?.split('\n').slice(1).join('\n').trim();
if (ownNotes && ownNotes !== mainNotes) {
  const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
  fs.writeFileSync('CHANGELOG.md', changelog.replace(/^(## [^\n]+\n\n)- CAMBIOS_PENDIENTES[^\n]*\n/m, `$1${ownNotes}\n`));
}
git('add', '--', ...VERSIONED);
const merging = fs.existsSync(git('rev-parse', '--git-path', 'MERGE_HEAD'));
if (merging || tryGit('diff', '--cached', '--quiet').ok === false) {
  git('commit', '-q', '--no-edit', '-m', `chore: merge main and prepare ${version} over ${mainVersion}`);
}
console.log(`Rama al día con main (${mainVersion}); esta rama publica ${version}` + (ownNotes ? ' con sus notas.' : '. Escribe sus notas en CHANGELOG.md.'));
