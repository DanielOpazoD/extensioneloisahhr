import { readFileSync } from 'node:fs';
import path from 'node:path';

const EXTENSION_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../extension');

export const readExtensionAsset = relativePath =>
  readFileSync(path.join(EXTENSION_ROOT, relativePath), 'utf8');

export const readExtensionManifest = () => JSON.parse(readExtensionAsset('manifest.json'));

export const readPngDimensions = relativePath => {
  const bytes = readFileSync(path.join(EXTENSION_ROOT, relativePath));
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
};
