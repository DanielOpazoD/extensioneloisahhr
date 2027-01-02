import { readFileSync } from 'node:fs';
import path from 'node:path';

const EXTENSION_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../extension');

export const readExtensionAsset = relativePath =>
  readFileSync(path.join(EXTENSION_ROOT, relativePath), 'utf8');

export const readExtensionManifest = () => JSON.parse(readExtensionAsset('manifest.json'));

export const readImageDimensions = relativePath => {
  const bytes = readFileSync(path.join(EXTENSION_ROOT, relativePath));
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') {
    const chunk = bytes.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8L') {
      const bits = bytes.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width, height };
    }
    if (chunk === 'VP8 ') {
      return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    }
  }
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
};

export const readPngDimensions = readImageDimensions;

export const createPageStorage = (initial = { 'hhr-ficha-theme-cache-v1': 'compact' }) => {
  const map = new Map(Object.entries(initial || {}));
  return {
    getItem: key => (map.has(String(key)) ? map.get(String(key)) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: key => { map.delete(String(key)); },
    clear: () => { map.clear(); },
  };
};
