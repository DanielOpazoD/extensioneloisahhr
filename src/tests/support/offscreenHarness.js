import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const extRoot = path.resolve('extension');
const readExt = rel => readFileSync(path.join(extRoot, rel), 'utf8');

/** Loads the real offscreen document's Excel/PDF worker stack in a Node VM context. */
export function loadOffscreenDocumentStack() {
  const context = vm.createContext({
    console, URL, URLSearchParams, TextEncoder, TextDecoder, atob, btoa,
    setTimeout, clearTimeout, queueMicrotask, structuredClone, performance,
    Uint8Array, Int32Array, Uint16Array, Uint32Array, Float32Array, Float64Array,
    ArrayBuffer, DataView, crypto: globalThis.crypto,
    navigator: { userAgent: 'node' },
  });
  context.self = context;
  context.globalThis = context;
  context.window = context;

  for (const file of [
    'vendor/xlsx.full.min.js',
    'documentos/report-parser.js',
    'vendor/jspdf.umd.min.js',
    'vendor/pdf-lib.min.js',
    'documentos/pdf-print.js',
    'documentos/epicrisis-pdf.js',
    'centro/prescription-pdf.js',
    'centro/exam-request-pdf.js',
    'centro/hhr-imaging-print.js',
    'documentos/audit-day-annex.js',
    'documentos/offscreen-document-worker.js',
    'documentos/offscreen-document-client.js',
  ]) {
    vm.runInContext(readExt(file), context, { filename: file });
  }
  return context;
}
