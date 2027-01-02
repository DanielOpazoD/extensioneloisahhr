// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { loadOffscreenDocumentStack } from '../support/offscreenHarness.js';
import { loadWorker } from '../support/workerHarness.js';

const bufferToBase64 = (buffer: ArrayBuffer) => Buffer.from(new Uint8Array(buffer)).toString('base64');
const base64ToArrayBuffer = (encoded: string) => {
  const buf = Buffer.from(encoded, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};

describe('Pipeline offscreen de Excel y PDFs (Ola 2)', () => {
  const stack = loadOffscreenDocumentStack() as Record<string, any>;

  const createWiredClient = () => {
    const handlers = stack.HhrOffscreenDocumentWorker.createHandlers();
    const request = vi.fn(async (channel: string, payload: Record<string, unknown>) => {
      if (channel === 'spreadsheet') return handlers.spreadsheet(payload);
      if (channel === 'pdf') return handlers.pdf(payload);
      throw new Error(`Canal desconocido: ${channel}`);
    });
    const client = stack.HhrOffscreenDocumentClient.create({
      offscreenCoordinator: { request },
      bufferToBase64,
      base64ToArrayBuffer,
    });
    return { client, request };
  };

  it('el service worker arranca sin cargar xlsx, jspdf ni pdf-lib en su evaluación inicial', () => {
    const worker = loadWorker();
    expect(worker.context.XLSX).toBeUndefined();
    expect(worker.context.jspdf).toBeUndefined();
    expect(worker.context.PDFLib).toBeUndefined();
    expect(worker.context.HhrOffscreenDocumentClient).toBeDefined();
  });

  it('parsea planillas XLS de egresos a través del canal spreadsheet del documento offscreen', async () => {
    const { client, request } = createWiredClient();
    const wb = stack.XLSX.utils.book_new();
    stack.XLSX.utils.book_append_sheet(
      wb,
      stack.XLSX.utils.aoa_to_sheet([
        ['N° Ident.', 'Nombre paciente', 'Destino de alta', 'Diagnóstico Principal'],
        ['10000000-8', 'José Ñúñez Peña', 'Domicilio', 'Neumonía — crónica'],
      ]),
      'Altas'
    );
    const xlsBytes = new Uint8Array(stack.XLSX.write(wb, { type: 'array', bookType: 'biff8' }));
    const rows = await client.parseWorkbook(null, xlsBytes);
    expect(request).toHaveBeenCalledWith(
      'spreadsheet',
      expect.objectContaining({ base64: expect.any(String) }),
      expect.any(Object)
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      run: '10000000-8',
      patientName: 'José Ñúñez Peña',
      destino: 'Domicilio',
      diagnostico: 'Neumonía — crónica',
    });

    const outBase64 = await client.buildWorkbook([
      { name: 'Ranking', rows: [['ID', 'Nombre'], [3, 'Aseo Bucal']], cols: [8, 30], autofilter: true },
    ]);
    const written = stack.XLSX.read(Buffer.from(outBase64, 'base64'), { type: 'buffer' });
    expect(written.SheetNames).toEqual(['Ranking']);
    expect(stack.XLSX.utils.sheet_to_json(written.Sheets.Ranking)).toEqual([{ ID: 3, Nombre: 'Aseo Bucal' }]);
  });

  it('ejecuta autoimpresión, fusión, conteo de páginas, anexo diario y formularios de imagenología en offscreen', async () => {
    const { client } = createWiredClient();
    const docA = await stack.PDFLib.PDFDocument.create();
    docA.addPage();
    const bytesA = await docA.save();
    const docB = await stack.PDFLib.PDFDocument.create();
    docB.addPage();
    docB.addPage();
    const bytesB = await docB.save();

    const printable = await client.pdfPrint.preparePdfForBrowserPrint(bytesA);
    expect(new TextDecoder('latin1').decode(new Uint8Array(printable).slice(0, 5))).toBe('%PDF-');

    const merged = await client.pdfPrint.mergePdfBuffers([bytesA, bytesB]);
    const loadedMerged = await stack.PDFLib.PDFDocument.load(new Uint8Array(merged));
    expect(loadedMerged.getPageCount()).toBe(3);

    const b64A = bufferToBase64(bytesA.buffer.slice(bytesA.byteOffset, bytesA.byteOffset + bytesA.byteLength));
    const b64B = bufferToBase64(bytesB.buffer.slice(bytesB.byteOffset, bytesB.byteOffset + bytesB.byteLength));
    expect(await client.syslabPdfOps.countPages(b64B)).toBe(2);
    const syslabMerged = await client.syslabPdfOps.mergeBase64Pdfs([b64A, b64B]);
    expect(syslabMerged.pageCount).toBe(3);
    expect(syslabMerged.buffer).toBeInstanceOf(Uint8Array);

    const filled = await client.imagingPrint.fill(
      { pdfFields: (view: { name?: string }) => [{ coord: { x: 20, y: 20 }, text: view.name || 'SINTETICO' }] },
      bytesA,
      { name: 'PACIENTE PRUEBA' },
      'Dr. Prueba',
      [{ x: 50, y: 50, text: '' }]
    );
    expect(filled).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder('latin1').decode(filled.slice(0, 5))).toBe('%PDF-');

    const annex = await client.renderDayAnnex({
      model: { day: '2026-09-06', sections: [] },
      patient: { name: 'Paciente Prueba', run: '10.000.000-8', encId: '101' },
      generatedAt: Date.UTC(2026, 8, 6, 15, 0, 0),
    });
    expect(new TextDecoder('latin1').decode(new Uint8Array(annex).slice(0, 5))).toBe('%PDF-');
  });

  it('propaga errores de dominio limpios desde el canal offscreen sin envolverlos en éxito', async () => {
    const { client } = createWiredClient();
    await expect(client.parseWorkbook(null, new Uint8Array([]))).rejects.toThrow(/válid/i);
    await expect(
      client.epicrisisPdf.correctEpicrisisPrescriptionPages(
        new Uint8Array([1, 2, 3]),
        { extractOfficialEpicrisisLayout: async () => null },
        null,
        { expectedPatientRun: '10000000-8' }
      )
    ).rejects.toThrow(/receta de alta separable/i);
  });

  it('offscreenCoordinator ignora iframes hijos (frameId > 0) sin confundirlos con documentos ajenos', async () => {
    const worker = loadWorker();
    const docUrl = 'chrome-extension://ext-id/syslab-offscreen.html';
    const coordinator = worker.context.HhrOffscreenCoordinator.create({
      chrome: {
        runtime: {
          getURL: (p: string) => `chrome-extension://ext-id/${p}`,
          getContexts: async () => [
            { contextId: 'child-iframe', documentUrl: 'about:blank', frameId: 3 },
            { contextId: 'top-doc', documentUrl: docUrl, frameId: 0 },
          ],
          sendMessage: async (msg: { requestId: string }) => ({
            version: 1,
            requestId: msg.requestId,
            documentId: 'doc-1',
            ok: true,
            result: { ready: true },
          }),
        },
        offscreen: { createDocument: async () => undefined },
      },
    });
    await expect(coordinator.ensure()).resolves.toMatchObject({ documentId: 'doc-1', contextId: 'top-doc' });
  });

  it('carga vendor/xlsx y vendor/pdf-lib bajo demanda en offscreen-document-worker sin cruzar librerías (DEC-223)', async () => {
    const vm = await import('node:vm');
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const loadedSrcs: string[] = [];
    const context = vm.createContext({
      console, atob, btoa, Uint8Array, ArrayBuffer, Promise, Map, Error, String, Array, Number, Object,
      document: {
        head: {
          appendChild: (node: { src: string; onload?: () => void }) => {
            loadedSrcs.push(node.src);
            if (node.src.includes('xlsx')) context.XLSX = stack.XLSX;
            if (node.src.includes('pdf-lib')) context.PDFLib = stack.PDFLib;
            queueMicrotask(() => node.onload?.());
          },
        },
        createElement: () => ({ src: '', async: false, onload: null, onerror: null }),
      },
      RayenReportParser: stack.RayenReportParser,
      HhrPdfPrint: stack.HhrPdfPrint,
    });
    context.self = context;
    context.globalThis = context;
    vm.runInContext(
      readFileSync(path.resolve('extension/documentos/offscreen-document-worker.js'), 'utf8'),
      context,
      { filename: 'documentos/offscreen-document-worker.js' }
    );
    const handlers = context.HhrOffscreenDocumentWorker.createHandlers();
    expect(loadedSrcs).toEqual([]);

    const out = await handlers.spreadsheet({
      op: 'write-workbook',
      sheets: [{ name: 'Hoja', rows: [['A'], [1]] }],
    });
    expect(out.base64).toBeTruthy();
    expect(loadedSrcs).toEqual(['vendor/xlsx.core.min.js']);

    const doc = await stack.PDFLib.PDFDocument.create();
    doc.addPage();
    const pdfBase64 = Buffer.from(await doc.save()).toString('base64');
    const counted = await handlers.pdf({ op: 'pdf-count-pages', base64: pdfBase64 });
    expect(counted).toEqual({ pageCount: 1 });
    expect(loadedSrcs).toEqual(['vendor/xlsx.core.min.js', 'vendor/pdf-lib.min.js']);
  });
});
