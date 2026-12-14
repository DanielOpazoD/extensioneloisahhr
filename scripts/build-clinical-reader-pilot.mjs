// Produce an opt-in unpacked build, never part of the public release workflow.
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packageRayenExtension } from './package-extension.mjs';

const root = mkdtempSync(join(tmpdir(), 'hhr-reader-'));
const dir = join(root, 'extension');
function replaceOnce(name, marker, replacement) {
  const file = join(dir, name);
  const source = readFileSync(file, 'utf8');
  if (source.split(marker).length !== 2) throw new Error('Revisar punto de integración de ' + name);
  writeFileSync(file, source.replace(marker, replacement));
}
try {
  cpSync('extension', dir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  manifest.name += ' · Piloto API';
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  cpSync('scripts/clinical-reader-pilot', join(dir, 'pilot'), { recursive: true });
  replaceOnce('background.js', 'const readerPilot = null;',
    "importScripts('pilot/reader.js');\nconst readerPilot = self.HhrReaderPilot;");
  replaceOnce('extension-status.html', '</body>', '<script src="pilot/status.js"></script>\n</body>');
  replaceOnce('estado/extension-release-status.js', 'El paquete publicado es distinto',
    'Piloto activo · Versión oficial disponible');
  replaceOnce('extension-status.html', '>Descargar</a>', '>Descargar oficial</a>');
  const { zip, version, buildId } = packageRayenExtension(root);
  const target = 'dist/eloisa-hhr-piloto-api.zip';
  mkdirSync('dist', { recursive: true });
  writeFileSync(target, zip, { mode: 0o600 });
  console.log(target, version, buildId);
} finally {
  rmSync(root, { recursive: true, force: true });
}
