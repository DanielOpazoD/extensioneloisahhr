// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { install } from '../../../scripts/sync-installed.mjs';
import { fingerprint } from '../../../scripts/package-extension.mjs';

const commit = 'a'.repeat(40);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let root, target;
function fixture(version, extras = {}) {
  const manifest = { version, key:'synthetic' };
  const files = { 'manifest.json':Buffer.from(JSON.stringify(manifest, null, 2) + '\n'), 'ui/main.js':Buffer.from(version), ...extras };
  const buildId = fingerprint(Object.keys(files), name => files[name]);
  files['manifest.json'] = Buffer.from(JSON.stringify({ ...manifest, version_name:version + '+hhr1.' + buildId }));
  const bytes = zipSync(files);
  const assetName = 'eloisa-extension-' + version + '-' + buildId.slice(0, 12) + '.zip';
  const metadata = Buffer.from(JSON.stringify({ sourceRepository:'DanielOpazoD/extensioneloisahhr', sourceCommit:commit,
    version, buildId, assetName, sha256:sha(bytes) }));
  const assets = ['release.json', assetName, 'eloisa-hhr.zip'].map(name => ({
    name, digest:'sha256:' + sha(name === 'release.json' ? metadata : bytes),
  }));
  return { files, args:[{ tagName:'v' + version, assets }, commit, metadata, bytes] };
}
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-synthetic-'));
  target = path.join(root, 'instalada');
  const { files } = fixture('1.0.0', { 'old.js':Buffer.from('old') });
  for (const [name, data] of Object.entries({ ...files, '_metadata/chrome':'saved' })) {
    fs.mkdirSync(path.dirname(path.join(target, name)), { recursive:true });
    fs.writeFileSync(path.join(target, name), data);
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive:true, force:true });
});

it('instala una vez, conserva la copia previa y los metadatos de Chrome', () => {
  const { args } = fixture('1.0.1');
  const { backup } = install(target, ...args);
  expect(fs.existsSync(path.join(backup, 'old.js'))).toBe(true);
  expect(fs.existsSync(path.join(target, 'old.js'))).toBe(false);
  expect(fs.readFileSync(path.join(target, '_metadata/chrome'), 'utf8')).toBe('saved');
  expect(install(target, ...args).changed).toBe(false);
  expect(() => install(target, ...fixture('1.0.0').args)).toThrow(/posterior/);
});

it('rechaza descargas alteradas, rutas externas, mezcla de versiones y cambios locales', () => {
  const { args } = fixture('1.0.1');
  const [github, , descriptor] = args;
  expect(() => install(target, github, commit, descriptor, Buffer.from('bad'))).toThrow(/huellas/);
  expect(() => install(target, { ...github, isPrerelease:true }, ...args.slice(1))).toThrow(/verificada/);
  expect(() => install(target, ...fixture('1.0.1', { '../file':Buffer.from('bad') }).args)).toThrow(/Ruta/);
  fs.appendFileSync(path.join(target, 'old.js'), 'local');
  expect(() => install(target, ...args)).toThrow(/locales/);
  expect(fs.readdirSync(root)).toEqual(['instalada']);
});

it('restaura la carpeta si falla la comprobación tras el reemplazo', () => {
  const read = fs.readFileSync;
  vi.spyOn(fs, 'readFileSync').mockImplementation((file, ...args) => {
    if (file === path.join(target, 'ui/main.js') && !fs.existsSync(path.join(target, 'old.js'))) throw Error('lectura');
    return read(file, ...args);
  });
  expect(() => install(target, ...fixture('1.0.1').args)).toThrow(/lectura/);
  expect(fs.readFileSync(path.join(target, 'ui/main.js'), 'utf8')).toBe('1.0.0');
  expect(fs.readdirSync(root)).toEqual(['instalada']);
});
