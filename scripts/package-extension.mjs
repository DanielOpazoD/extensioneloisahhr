import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

export const extensionDirectory = fileURLToPath(
  new URL("../extension/", import.meta.url),
);

const isStoreExcludedOrigin = pattern =>
  /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(pattern) ||
  pattern === "https://*.netlify.app/*";

function prepareManifest(rawManifest, { store = false, stripKey = false } = {}) {
  const manifest = structuredClone(rawManifest);
  // Derived metadata must never survive a source edit or change the input fingerprint.
  delete manifest.version_name;
  if (!store) return manifest;
  if (Array.isArray(manifest.host_permissions)) {
    manifest.host_permissions = manifest.host_permissions.filter(p => !isStoreExcludedOrigin(p));
  }
  if (Array.isArray(manifest.content_scripts)) {
    manifest.content_scripts = manifest.content_scripts.map(entry => (
      Array.isArray(entry.matches)
        ? { ...entry, matches: entry.matches.filter(p => !isStoreExcludedOrigin(p)) }
        : entry
    ));
  }
  if (stripKey) delete manifest.key;
  return manifest;
}

/** Package runtime code plus explicitly declared assets, never arbitrary local files. */
export function packageRayenExtension(root, options = {}) {
  const directory = path.join(root, "extension");
  const manifest = prepareManifest(
    JSON.parse(fs.readFileSync(path.join(directory, "manifest.json"), "utf8")),
    options,
  );
  const files = new Set([
    "manifest.json",
    "vendor-lock.json",
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {}),
    // Every page, script and stylesheet of the root and of its folders (`ficha/…`), named as the
    // manifest names them; never a hidden file or folder.
    ...fs
      .readdirSync(directory, { recursive: true })
      .map((name) => name.split(path.sep).join("/"))
      .filter((name) =>
        /^(?:(?!\.)[\w-]+\/)*(?!\.)[\w.-]+\.(?:js|mjs|html|css)$/.test(name),
      ),
    ...manifest.web_accessible_resources.flatMap((group) => group.resources),
    // The network rules the manifest declares (salud/eloisa-preflight-rules.json): Chrome refuses the package without them.
    ...(manifest.declarative_net_request?.rule_resources || []).map((ruleset) => ruleset.path),
  ]);
  if (files.has("installation.html")) {
    files.add("installation/carpeta-extraida.png");
    files.add("installation/chrome-extensions.png");
  }
  const entries = {};
  for (const name of [...files].sort()) {
    if (
      !/^[\w./-]+$/.test(name) ||
      name.split("/").some((part) => part === ".." || part === ".")
    ) {
      throw new Error(`Unsafe extension package path: ${name}`);
    }
    const file = path.join(directory, name);
    if (
      path.isAbsolute(name) ||
      !fs
        .realpathSync(file)
        .startsWith(`${fs.realpathSync(directory)}${path.sep}`)
    ) {
      throw new Error(
        `Extension package file escapes its source directory: ${name}`,
      );
    }
    const bytes =
      name === "manifest.json"
        ? Buffer.from(JSON.stringify(manifest, null, 2) + "\n")
        : fs.readFileSync(file);
    entries[name] = [bytes, { mtime: new Date(2020, 0, 1) }];
  }
  const buildId = fingerprint(Object.keys(entries), name => entries[name][0]);
  entries["manifest.json"] = [
    Buffer.from(
      JSON.stringify(
        { ...manifest, version_name: `${manifest.version}+hhr1.${buildId}` },
        null,
        2,
      ) + "\n",
    ),
    { mtime: new Date(2020, 0, 1) },
  ];
  const zip = zipSync(entries, { level: 6 });
  const fileName = `downloads/eloisa-extension-${manifest.version}-${buildId.slice(0, 12)}.zip`;
  return { zip, fileName, version: manifest.version, buildId };
}

// The unpacked installer checks the same ordered bytes as the release packager.
export function fingerprint(names, read) {
  const identity = createHash("sha256");
  for (const name of [...names].sort()) {
    const bytes = read(name);
    identity.update(JSON.stringify([name, bytes.length]) + "\n").update(bytes);
  }
  return identity.digest("hex");
}
