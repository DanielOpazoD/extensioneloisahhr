// Verifies boundary contract parity with zero external runtime dependencies:
// 1. Every API interface & member declared in contracts/extension-contracts.d.ts exists on the live runtime global.
// 2. Every route constant M.<KEY> used in extension/salud/worker-routes.js exists in contratos/message-contract.js.
// 3. contracts/bridge-protocol.json matches background.js EXTENSION_PROTOCOL_VERSION.
// node scripts/check-contracts.mjs
import { access, readFile } from 'node:fs/promises';
import vm from 'node:vm';

const readText = rel => readFile(new URL('../' + rel, import.meta.url), 'utf8');
const errors = [];

const dts = await readText('contracts/extension-contracts.d.ts');

/** Extract property and method names from a named `export interface <Name> { ... }` block. */
const extractInterfaceMembers = name => {
  const start = dts.indexOf(`export interface ${name} {`);
  if (start < 0) {
    errors.push(`contracts/extension-contracts.d.ts no declara la interfaz ${name}.`);
    return [];
  }
  let depth = 0;
  let bodyStart = -1;
  let bodyEnd = -1;
  for (let i = start; i < dts.length; i += 1) {
    if (dts[i] === '{') {
      if (depth === 0) bodyStart = i + 1;
      depth += 1;
    } else if (dts[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        bodyEnd = i;
        break;
      }
    }
  }
  const body = bodyStart >= 0 && bodyEnd > bodyStart ? dts.slice(bodyStart, bodyEnd) : '';
  const members = [];
  let braceDepth = 0;
  let parenDepth = 0;
  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim();
    if (braceDepth === 0 && parenDepth === 0) {
      const match = line.match(/^(?:readonly\s+)?([A-Za-z_]\w*)\s*(?:\??[:(]|<)/);
      if (match) members.push(match[1]);
    }
    for (const ch of line) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth -= 1;
      else if (ch === '(') parenDepth += 1;
      else if (ch === ')') parenDepth -= 1;
    }
  }
  return members;
};

// 1. Load live boundary contract files in a clean VM sandbox and verify every declared member.
const sandbox = {
  console,
  Object,
  Array,
  Set,
  Map,
  Promise,
  Error,
  Number,
  String,
  Boolean,
  RegExp,
  Date,
  Math,
  URL,
  Intl,
  ArrayBuffer,
  Uint8Array,
  setTimeout,
  clearTimeout,
};
sandbox.self = sandbox;
sandbox.globalThis = sandbox;

const contractFiles = [
  'extension/contratos/clinical-read-error-contract.js',
  'extension/contratos/shared-text-dom.js',
  'extension/contratos/eloisa-map.js',
  'extension/contratos/clinical-formatters.js',
  'extension/contratos/center-bundle-contract.js',
  'extension/estado/build-identity.js',
  'extension/estado/extension-diagnostic-snapshot.js',
  'extension/contratos/hhr-origin-policy.js',
  'extension/contratos/offscreen-contract.js',
  'extension/contratos/message-contract.js',
  'extension/documentos/offscreen-document-client.js',
  'extension/ficha/hhr-dom-observer-hub.js',
  'extension/salud/worker-routes.js',
];
for (const file of contractFiles) {
  vm.runInNewContext(await readText(file), sandbox, { filename: file });
}

const checks = [
  ['HhrClinicalReadErrorsApi', sandbox.HhrClinicalReadErrors],
  ['HhrClinicalFormattersApi', sandbox.HhrClinicalFormatters],
  ['HhrCenterBundleContractApi', sandbox.HhrCenterBundleContract],
  ['HhrExtensionDiagnosticSnapshotApi', sandbox.HhrExtensionDiagnosticSnapshot],
  ['HhrSharedUtilsApi', sandbox.HhrSharedUtils],
  ['HhrAppOriginsApi', sandbox.HhrAppOrigins],
  ['HhrOffscreenContractConfig', sandbox.HhrOffscreenContract],
  ['HhrDomObserverHubApi', sandbox.HhrDomObserverHub],
];

const offscreenClient = sandbox.HhrOffscreenDocumentClient?.create({
  offscreenCoordinator: { request: async () => ({}) },
  bufferToBase64: () => '',
  base64ToArrayBuffer: () => new ArrayBuffer(0),
});
checks.push(['HhrOffscreenDocumentClientInstance', offscreenClient]);

let verifiedMembers = 0;
for (const [iface, runtimeObj] of checks) {
  const declared = extractInterfaceMembers(iface);
  if (!runtimeObj || typeof runtimeObj !== 'object') {
    errors.push(`El objeto de runtime para ${iface} no se publicó.`);
    continue;
  }
  for (const member of declared) {
    if (!(member in runtimeObj)) {
      errors.push(`${iface}.${member} está declarado en contracts/extension-contracts.d.ts pero falta en el runtime.`);
    } else {
      verifiedMembers += 1;
    }
  }
  for (const actualKey of Object.keys(runtimeObj)) {
    if (!declared.includes(actualKey)) {
      errors.push(`${iface}.${actualKey} existe en el runtime pero falta documentarlo en contracts/extension-contracts.d.ts.`);
    }
  }
}

// 1b. Verify MAIN-world mirrors stay byte-for-byte identical to their canonical sources.
if (await readText('extension/contratos/eloisa-map.js') !== await readText('extension/contratos/eloisa-map-main.js')) {
  errors.push('extension/contratos/eloisa-map-main.js debe ser copia exacta de extension/contratos/eloisa-map.js.');
}
if (await readText('extension/contratos/eloisa-feature-policy.js') !== await readText('extension/contratos/eloisa-feature-policy-main.js')) {
  errors.push('extension/contratos/eloisa-feature-policy-main.js debe ser copia exacta de extension/contratos/eloisa-feature-policy.js.');
}

// 2. Verify every route constant M.<KEY> referenced in worker-routes.js exists in message-contract.js.
const routesSource = await readText('extension/salud/worker-routes.js');
const messageTypes = sandbox.HhrRayenMessageContract?.types || {};
const routeKeys = [...new Set([...routesSource.matchAll(/\[M\.([A-Z0-9_]+)\]/g)].map(match => match[1]))];
for (const key of routeKeys) {
  if (!messageTypes[key]) {
    errors.push(`worker-routes.js registra M.${key}, que no existe en HhrRayenMessageContract.types.`);
  }
}

// 3. Verify bridge-protocol.json matches background.js EXTENSION_PROTOCOL_VERSION.
const bridge = JSON.parse(await readText('contracts/bridge-protocol.json'));
const backgroundSource = await readText('extension/background.js');
const bgProtocol = Number(backgroundSource.match(/\bEXTENSION_PROTOCOL_VERSION\s*=\s*(\d+)/)?.[1]);
if (bridge.protocolVersion !== bgProtocol) {
  errors.push(`bridge-protocol.json (${bridge.protocolVersion}) difiere de background.js (${bgProtocol}).`);
}

// Keep the navigation map useful when moving an owner or its tests.
const guide = 'docs/arquitectura.md';
const links = new Set(Array.from((await readText(guide)).matchAll(/\]\((\.\.?\/[^)#\s]+)/g), match => match[1]));
for (const target of links) {
  try { await access(new URL(target, new URL('../' + guide, import.meta.url))); }
  catch { errors.push(guide + ' enlaza a una ruta inexistente ' + target); }
}

if (errors.length) {
  console.error(`Contratos de frontera (${errors.length} falla(s)):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.info(
  `Contratos verificados: ${checks.length} interfaces (${verifiedMembers} miembros en paridad exacta), ` +
    `${routeKeys.length} rutas del worker, protocolo v${bgProtocol}.`
);
