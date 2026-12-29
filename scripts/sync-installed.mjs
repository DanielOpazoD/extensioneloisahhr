// Update the existing unpacked copy from the official release, never from this checkout.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { fingerprint } from './package-extension.mjs';

const repo = 'DanielOpazoD/extensioneloisahhr';
const archive = 'eloisa-hhr.zip';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const requireValid = (ok, message) => { if (!ok) throw new Error(message); };
const version = text => {
  requireValid(/^\d+\.\d+\.\d+$/.test(text), 'Versión inválida');
  return text.split('.').map(Number);
};

function inspect(directory) {
  const names = [];
  function visit(relative) {
    const file = path.join(directory, relative);
    const stat = fs.lstatSync(file);
    requireValid(stat.isDirectory() || stat.isFile(), 'Hay un enlace o archivo especial en la instalación');
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(file)) visit(relative ? relative + '/' + entry : entry);
    } else if (!relative.startsWith('_metadata/')) names.push(relative);
  }
  visit('');
  const read = name => fs.readFileSync(path.join(directory, name));
  const { version_name, ...manifest } = JSON.parse(read('manifest.json'));
  const id = fingerprint(names, name => name === 'manifest.json'
    ? Buffer.from(JSON.stringify(manifest, null, 2) + '\n') : read(name));
  requireValid(version_name === manifest.version + '+hhr1.' + id, 'La carpeta contiene cambios locales o una huella inválida');
  return { manifest, id, names };
}

function unpack(folder, bytes) {
  const paths = new Set();
  const files = unzipSync(bytes, { filter({ name }) {
    const key = name.toLowerCase();
    requireValid(name.split('/').every(part => /^[\w-][\w.-]*$/.test(part)) &&
      !key.startsWith('_metadata/') && !paths.has(key), 'Ruta no válida o repetida en el ZIP');
    paths.add(key);
    return true;
  } });
  requireValid(Object.keys(files).length === paths.size, 'Entradas ambiguas en el ZIP');
  for (const [name, data] of Object.entries(files)) {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive:true });
    fs.writeFileSync(file, data, { flag:'wx' });
  }
  return files;
}

export function pruneBackups(parentDir, keepPath = '', maxKeep = 3) {
  const limit = Math.max(1, Number(maxKeep) || 3);
  const keepResolved = keepPath ? path.resolve(keepPath) : '';
  const entries = [];
  for (const name of fs.readdirSync(parentDir)) {
    if (!name.startsWith('.hhr-sync-')) continue;
    const full = path.join(parentDir, name);
    try {
      const stat = fs.lstatSync(full);
      if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
      if (!fs.existsSync(path.join(full, 'anterior', 'manifest.json'))) continue;
      entries.push({ full: path.resolve(full), mtimeMs: stat.mtimeMs });
    } catch { /* ignore concurrent or unreadable entries */ }
  }
  entries.sort((a, b) => {
    if (a.full === keepResolved) return -1;
    if (b.full === keepResolved) return 1;
    return b.mtimeMs - a.mtimeMs;
  });
  const removed = [];
  for (const item of entries.slice(limit)) {
    try { fs.rmSync(item.full, { recursive: true, force: true }); removed.push(item.full); } catch { /* ignore */ }
  }
  return removed;
}

export function install(target, github, commit, descriptor, bytes) {
  const assets = new Map(github.assets.map(a => [a.name, a.digest]));
  const hash = digest(bytes);
  requireValid(assets.get('release.json') === 'sha256:' + digest(descriptor) &&
    assets.get(archive) === 'sha256:' + hash, 'La descarga no coincide con las huellas de GitHub');
  const release = JSON.parse(descriptor);
  const { buildId, assetName, version: next } = release;
  requireValid(!github.isDraft && !github.isPrerelease && github.tagName === 'v' + next &&
    release.sourceRepository === repo && release.sourceCommit === commit && /^[a-f0-9]{40}$/.test(commit) &&
    release.sha256 === hash && assets.get(assetName) === assets.get(archive) &&
    assetName === 'eloisa-extension-' + next + '-' + buildId.slice(0, 12) + '.zip', 'Publicación no verificada');
  const old = inspect(target);
  const before = version(old.manifest.version);
  const delta = version(next).map((n, i) => n - before[i]).find(Boolean);
  requireValid(delta > 0 || (!delta && old.id === buildId), 'La versión instalada es posterior o tiene otra huella');

  const work = fs.mkdtempSync(path.join(path.dirname(target), '.hhr-sync-'));
  const stage = path.join(work, 'nueva');
  const backup = path.join(work, 'anterior');
  try {
    const files = unpack(stage, bytes);
    const check = folder => {
      const { manifest, id, names } = inspect(folder);
      requireValid(manifest.version === next && id === buildId && manifest.key && manifest.key === old.manifest.key &&
        names.length === Object.keys(files).length &&
        names.every(name => files[name] && fs.readFileSync(path.join(folder, name)).equals(files[name])),
      'El contenido instalado no coincide con el ZIP o la identidad de la extensión');
    };
    check(stage);
    if (!delta) {
      check(target);
      return { version:next, changed:false, pruned:pruneBackups(path.dirname(target), '', 3).length };
    }
    const metadata = path.join(target, '_metadata');
    if (fs.existsSync(metadata)) fs.cpSync(metadata, path.join(stage, '_metadata'), { recursive:true });
    requireValid(inspect(target).id === old.id, 'La instalación cambió durante la actualización');
    fs.renameSync(target, backup);
    try {
      fs.renameSync(stage, target);
      check(target);
    } catch (error) {
      if (!fs.existsSync(stage)) fs.renameSync(target, stage);
      fs.renameSync(backup, target);
      throw error;
    }
    const pruned = pruneBackups(path.dirname(target), work, 3).length;
    return { version:next, changed:true, backup, pruned };
  } finally {
    fs.rmSync(stage, { recursive:true, force:true });
    if (!fs.existsSync(backup)) fs.rmdirSync(work);
  }
}

function sync() {
  const target = path.join(os.homedir(), 'Documents', 'Extensión HHR Hospitalizados');
  const gh = (...args) => execFileSync('gh', args, { encoding:'utf8' }).trim();
  const release = JSON.parse(gh('release', 'view', '--repo', repo, '--json', 'tagName,isDraft,isPrerelease,assets'));
  requireValid(/^v\d+\.\d+\.\d+$/.test(release.tagName), 'Etiqueta de publicación inválida');
  const commit = gh('api', 'repos/' + repo + '/commits/' + release.tagName, '--jq', '.sha');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hhr-release-'));
  try {
    gh('release', 'download', release.tagName, '--repo', repo, '--dir', tmp, '--pattern', archive, '--pattern', 'release.json');
    const read = name => fs.readFileSync(path.join(tmp, name));
    const result = install(target, release, commit, read('release.json'), read(archive));
    console.log('Extensión HHR v' + result.version + ' verificada en ' + target);
    if (result.changed) console.log('Copia anterior en ' + result.backup + '. Pulsa Actualizar en chrome://extensions.');
    else console.log('La carpeta ya coincide con la publicación oficial.');
    if (result.pruned) console.log('Se limpiaron ' + result.pruned + ' respaldos antiguos (.hhr-sync-*).');
  } finally {
    fs.rmSync(tmp, { recursive:true, force:true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) sync();
