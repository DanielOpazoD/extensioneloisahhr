export const extensionDirectory: string;
export function packageRayenExtension(
  root: string,
  options?: { store?: boolean; stripKey?: boolean; minify?: boolean },
): {
  zip: Uint8Array;
  fileName: string;
  version: string;
  buildId: string;
};
export function fingerprint(names: Iterable<string>, read: (name: string) => Uint8Array): string;
