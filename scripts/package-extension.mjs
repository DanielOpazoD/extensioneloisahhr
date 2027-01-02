import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import { zipSync } from "fflate";

export const extensionDirectory = fileURLToPath(
  new URL("../extension/", import.meta.url),
);

// keepNames MUST stay false for classic Chrome MV3 scripts sharing one global scope:
// esbuild's keepNames helper emits top-level `var a=Object.defineProperty; var b=...` that
// collide across sequential content_scripts / importScripts in the same realm (DEC-222).
const ESBUILD_JS_OPTIONS = Object.freeze({
  loader: "js",
  target: "chrome118",
  minify: true,
  keepNames: false,
});
// Chrome 118+ natively supports CSS Nesting; without `supported: { nesting: true }`,
// esbuild expands nested rules and bloats first-party CSS by ~76% (DEC-222).
const ESBUILD_CSS_OPTIONS = Object.freeze({
  loader: "css",
  target: "chrome118",
  supported: { nesting: true },
  minify: true,
});

const unescapeTemplateText = text => text.replace(/\\(\\|`|\$)/g, "$1");
const escapeTemplateText = text =>
  text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

/** Minify CSS blocks embedded inside `*-styles.js` template literals without touching `${...}` expressions. */
function minifyCssTemplateLiterals(jsSource) {
  let out = "";
  let i = 0;
  while (i < jsSource.length) {
    const ch = jsSource[i];
    if (ch === "/" && jsSource[i + 1] === "/") {
      const nl = jsSource.indexOf("\n", i);
      const end = nl < 0 ? jsSource.length : nl + 1;
      out += jsSource.slice(i, end);
      i = end;
      continue;
    }
    if (ch === "/" && jsSource[i + 1] === "*") {
      const end = jsSource.indexOf("*/", i + 2);
      const stop = end < 0 ? jsSource.length : end + 2;
      out += jsSource.slice(i, stop);
      i = stop;
      continue;
    }
    if (ch === "\"" || ch === "'") {
      let j = i + 1;
      while (j < jsSource.length) {
        if (jsSource[j] === "\\") j += 2;
        else if (jsSource[j] === ch) { j += 1; break; }
        else j += 1;
      }
      out += jsSource.slice(i, j);
      i = j;
      continue;
    }
    if (ch !== "`") { out += ch; i += 1; continue; }
    let j = i + 1;
    let buf = "";
    const parts = [];
    while (j < jsSource.length && jsSource[j] !== "`") {
      if (jsSource[j] === "\\") { buf += jsSource.slice(j, j + 2); j += 2; continue; }
      if (jsSource[j] === "$" && jsSource[j + 1] === "{") {
        parts.push({ type: "text", value: buf });
        buf = "";
        let depth = 1;
        let k = j + 2;
        while (k < jsSource.length && depth > 0) {
          const inner = jsSource[k];
          if (inner === "\"" || inner === "'" || inner === "`") {
            k += 1;
            while (k < jsSource.length && jsSource[k] !== inner) {
              k += jsSource[k] === "\\" ? 2 : 1;
            }
            k += 1;
          } else {
            if (inner === "{") depth += 1;
            else if (inner === "}") depth -= 1;
            k += 1;
          }
        }
        parts.push({ type: "expr", value: jsSource.slice(j, k) });
        j = k;
        continue;
      }
      buf += jsSource[j];
      j += 1;
    }
    parts.push({ type: "text", value: buf });
    const end = j < jsSource.length ? j + 1 : j;
    const rawBody = jsSource.slice(i + 1, j);
    if (
      rawBody.length > 120 &&
      rawBody.includes("{") &&
      rawBody.includes(":") &&
      rawBody.includes("}") &&
      !/<[a-z]+[\s>]/i.test(rawBody)
    ) {
      const exprs = [];
      let css = "";
      for (const part of parts) {
        if (part.type === "text") css += unescapeTemplateText(part.value);
        else {
          const id = exprs.length;
          exprs.push(part.value);
          css += `var(--__hhr_e_${id}__)`;
        }
      }
      try {
        let minified = escapeTemplateText(
          esbuild.transformSync(css, ESBUILD_CSS_OPTIONS).code.trim(),
        );
        let restored = true;
        for (let id = 0; id < exprs.length; id += 1) {
          const token = `var(--__hhr_e_${id}__)`;
          if (!minified.includes(token)) { restored = false; break; }
          minified = minified.replace(token, () => exprs[id]);
        }
        if (restored && minified.length < rawBody.length) {
          out += "`" + minified + "`";
          i = end;
          continue;
        }
      } catch { /* Fall back to untouched template literal. */ }
    }
    out += jsSource.slice(i, end);
    i = end;
  }
  return out;
}

function transformPackageAsset(name, rawBytes, { minify = true } = {}) {
  if (!minify || name.startsWith("vendor/")) return rawBytes;
  if (name.endsWith(".js") || name.endsWith(".mjs")) {
    const source = rawBytes.toString("utf8");
    const prepared = name.endsWith("-styles.js") ? minifyCssTemplateLiterals(source) : source;
    const result = esbuild.transformSync(prepared, { ...ESBUILD_JS_OPTIONS, sourcefile: name });
    const out = Buffer.from(result.code, "utf8");
    return out.length < rawBytes.length ? out : rawBytes;
  }
  if (name.endsWith(".css")) {
    const source = rawBytes.toString("utf8");
    const result = esbuild.transformSync(source, { ...ESBUILD_CSS_OPTIONS, sourcefile: name });
    const out = Buffer.from(result.code, "utf8");
    return out.length < rawBytes.length ? out : rawBytes;
  }
  return rawBytes;
}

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
    const rawBytes =
      name === "manifest.json"
        ? Buffer.from(JSON.stringify(manifest, null, 2) + "\n")
        : fs.readFileSync(file);
    const bytes =
      name === "manifest.json"
        ? rawBytes
        : transformPackageAsset(name, rawBytes, options);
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
  const zip = zipSync(entries, { level: 9 });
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
