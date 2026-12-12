// The extension has no module system: each file publishes an object on its world (`globalThis.HhrX = …`)
// and the manifest, the worker's importScripts, HTML <script src>, or relay reinjection decides what is
// loaded where and in what order. This check reads every world (worker, content scripts, HTML pages such
// as syslab-offscreen.html, and relay reinjection bundles) and fails if a file uses a member (`HhrX.y`)
// that no file in that world defines. Optional reads (`HhrX?.`, `HhrX ?? …`) do not count.
// node scripts/check-load-order.mjs
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { checkBindings } from './eager-dependencies.mjs';

const dir = new URL('../extension/', import.meta.url);
const source = async name => readFile(new URL(name, dir), 'utf8');
const manifest = JSON.parse(await source('manifest.json'));

const OWNER = String.raw`(?:globalThis|self|window|root|globalScope|global)`;
const defines = text => new Set([...text.matchAll(new RegExp(String.raw`\b${OWNER}\.(Hhr\w+)\s*=(?!=)`, 'g'))].map(match => match[1]));
const uses = text => new Set([...text.matchAll(new RegExp(String.raw`\b${OWNER}\.(Hhr\w+)\s*\.(?!\.)`, 'g'))].map(match => match[1]));
// Known and explained: a file shared by two worlds whose use of the object is only in a function that one
// world calls.
const explained = new Map([
  ['salud/health-request-runtime.js HhrHealthReportCacheRuntime', 'HHR pages use only runtimeRequest(); create() runs in the worker, which loads the cache.'],
  ['exalab/exalab-session-transport.js HhrExalabBackground', 'exalab-connect.html uses only the transport helpers; worker integration runs in the service worker.'],
]);

// 1. Service worker world.
const worker = await source(manifest.background.service_worker);
const imported = [...worker.matchAll(/importScripts\(([\s\S]*?)\);/g)].flatMap(match => [...match[1].matchAll(/'([^']+\.js)'/g)].map(name => name[1]));
const worlds = [{ name: 'service worker', files: [...imported, manifest.background.service_worker] }];

// 2. Manifest content-script worlds.
const order = ['document_start', 'document_end', 'document_idle'];
const groups = new Map();
for (const entry of manifest.content_scripts) {
  const key = (entry.world || 'ISOLATED') + ' · ' + entry.matches.join(' ');
  const group = groups.get(key) || [];
  group.push(...(entry.js || []).map(file => ({ file, at: order.indexOf(entry.run_at || 'document_idle') })));
  groups.set(key, group);
}
for (const [name, files] of groups) worlds.push({ name, files: files.sort((a, b) => a.at - b.at).map(item => item.file) });

// 3. Extension HTML page worlds (including syslab-offscreen.html and popup/login pages).
const rootEntries = await readdir(dir);
for (const htmlName of rootEntries.filter(name => /\.html$/i.test(name)).sort()) {
  const html = await source(htmlName);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+\.js)["']/gi)]
    .map(match => path.posix.normalize(match[1]))
    .filter(file => !file.startsWith('vendor/'));
  if (scripts.length) worlds.push({ name: `html · ${htmlName}`, files: scripts });
}

// 4. Relay reinjection bundles declared in salud/relay-reinjection-runtime.js.
const reinjectionSource = await source('salud/relay-reinjection-runtime.js');
const sandbox = {
  HhrAppOrigins: { matchesPattern: () => false },
};
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(reinjectionSource, sandbox, { filename: 'salud/relay-reinjection-runtime.js' });
const entryFor = (requiredFile, world) =>
  (manifest.content_scripts || []).find(entry =>
    (world === 'MAIN' ? entry.world === 'MAIN' : entry.world !== 'MAIN') &&
    Array.isArray(entry.js) && entry.js.includes(requiredFile)
  );
// Inspect each declared relay by triggering reinjectTab against a lightweight mock.
const declaredRelayKeys = [...reinjectionSource.matchAll(/'((?:contenido|syslab)\/[^']+\.js)':\s*Object\.freeze\(\{/g)].map(m => m[1]);
const problems = [];
for (const relayKey of declaredRelayKeys) {
  const injected = [];
  const runtime = sandbox.HhrRelayReinjectionRuntime.create({
    chromeApi: {
      runtime: { getManifest: () => manifest },
      tabs: {
        get: async () => ({ id: 1, url: 'https://test.invalid/' }),
        sendMessage: async () => ({ relayReady: 'ok', uiReady: true, uiBuildVersion: manifest.version, mainReady: true, indicatorReady: true, ok: true, bridgeId: '1' }),
      },
      scripting: {
        executeScript: async spec => {
          if (spec.files) injected.push({ world: spec.world || 'ISOLATED', files: spec.files });
          return [];
        },
      },
    },
    withTimeout: p => p,
    timeoutMs: 1000,
  });
  // Temporarily match any URL so injectRelay records exact MAIN/ISOLATED/companion bundles.
  sandbox.HhrAppOrigins.matchesPattern = () => true;
  await runtime.reinjectTab({ tabId: 1, requiredFile: relayKey });
  sandbox.HhrAppOrigins.matchesPattern = () => false;
  if (!injected.length) {
    problems.push(`reinyección · ${relayKey}: no coincide con ninguna entrada válida en manifest.json`);
    continue;
  }
  const isolatedFiles = [];
  for (const step of injected) {
    const expectedEntry = entryFor(step.files.at(-1), step.world);
    if (!expectedEntry || !step.files.every(file => expectedEntry.js.includes(file))) {
      problems.push(`reinyección · ${relayKey} (${step.world}): archivos fuera de manifest.json`);
    }
    if (step.world === 'MAIN') {
      worlds.push({ name: `reinyección MAIN · ${relayKey}`, files: step.files });
    } else {
      isolatedFiles.push(...step.files);
    }
  }
  if (isolatedFiles.length) {
    worlds.push({ name: `reinyección ISOLATED · ${relayKey}`, files: [...new Set(isolatedFiles)] });
  }
}

// 5. Lazy on-demand Ficha Médico bundles injected into ISOLATED on first interaction.
const centerBundleSandbox = { URL };
centerBundleSandbox.self = centerBundleSandbox;
centerBundleSandbox.globalThis = centerBundleSandbox;
vm.runInNewContext(await source('contratos/center-bundle-contract.js'), centerBundleSandbox, {
  filename: 'contratos/center-bundle-contract.js',
});
const fichaIsolated = worlds.find(world => world.name === 'ISOLATED · https://fichamedico.rayensalud.cl/*');
const fichaMain = worlds.find(world => world.name === 'MAIN · https://fichamedico.rayensalud.cl/*');
const deferredBundles = centerBundleSandbox.HhrCenterBundleContract?.bundles || {};
if (fichaIsolated) {
  const fichaViewFiles = deferredBundles['ficha-view']?.files || [];
  for (const [bundleName, bundle] of Object.entries(deferredBundles)) {
    const lazyFiles = bundle?.files || [];
    if (lazyFiles.length) {
      const prereqs = bundleName === 'checklists' || (bundleName.startsWith('ficha-') && bundleName !== 'ficha-view')
        ? fichaViewFiles
        : [];
      worlds.push({
        name: `diferido (${bundleName}) · https://fichamedico.rayensalud.cl/*`,
        files: [...fichaIsolated.files, ...prereqs, ...lazyFiles],
      });
    }
  }
}
const mainCensusFallback = centerBundleSandbox.HhrCenterBundleContract?.mainCensusFallbackFiles || [];
if (fichaMain && mainCensusFallback.length) {
  worlds.push({
    name: 'diferido MAIN (fichamedico-census-fallback) · https://fichamedico.rayensalud.cl/*',
    files: [...fichaMain.files, ...mainCensusFallback],
  });
}

// 2b. Guard against Chromium's cross-world run_at deduplication quirk (crbug/1457040):
// the same JS path listed in both MAIN and ISOLATED entries with the same run_at is silently skipped in ISOLATED.
const byRunAt = new Map();
for (const entry of manifest.content_scripts) {
  const world = entry.world || 'ISOLATED';
  const at = entry.run_at || 'document_idle';
  for (const match of entry.matches || []) {
    const key = `${match}|${at}`;
    const seen = byRunAt.get(key) || new Map();
    for (const file of entry.js || []) {
      const prev = seen.get(file);
      if (prev && prev !== world) {
        problems.push(`manifest (${match}, ${at}): ${file} aparece en ${prev} y ${world}; Chromium omite el segundo mundo.`);
      }
      seen.set(file, world);
    }
    byRunAt.set(key, seen);
  }
}

for (const world of worlds) {
  const texts = new Map();
  for (const file of world.files) texts.set(file, await source(file).catch(() => { problems.push(`${world.name}: ${file} no existe`); return ''; }));
  const defined = new Map();
  for (const [file, text] of texts) for (const name of defines(text)) defined.set(name, [...(defined.get(name) || []), file]);
  for (const error of checkBindings(texts, defined)) problems.push(world.name + ': ' + error);
  for (const [file, text] of texts) {
    for (const name of uses(text)) if (!defined.has(name) && !explained.has(file + ' ' + name)) problems.push(`${world.name}: ${file} usa ${name}, que ningún archivo de ese mundo define`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.info(`Orden de carga: ${worlds.length} mundos, ${worlds.reduce((sum, world) => sum + world.files.length, 0)} archivos, sin objetos que falten.`);
