/** Offscreen spreadsheet and PDF worker handlers for the shared hidden HHR document. */
(function (root) {
  'use strict';

  const bytesToBase64 = input => {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };

  const base64ToBytes = encoded => {
    const clean = String(encoded || '').replace(/\s/g, '');
    if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
      throw new Error('Los datos binarios recibidos no son válidos.');
    }
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  const toArrayBuffer = bytes =>
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

  const safeError = error => String((error && error.message) || error || 'Error procesando documento.');

  const createHandlers = (deps = {}) => {
    const xlsx = deps.XLSX || root.XLSX;
    const reportParser = deps.RayenReportParser || root.RayenReportParser;
    const pdfLib = deps.PDFLib || root.PDFLib;
    const getJsPDF = () => deps.JsPDF || (root.jspdf && root.jspdf.jsPDF);
    const pdfPrint = deps.pdfPrint || root.HhrPdfPrint;
    const epicrisisPdf = deps.epicrisisPdf || root.HhrEpicrisisPdf;
    const prescriptionPdf = deps.prescriptionPdf || root.HhrPrescriptionPdf;
    const examRequestPdf = deps.examRequestPdf || root.HhrExamRequestPdf;
    const imagingPrint = deps.imagingPrint || root.HhrImagingPrint;
    const dayAnnex = deps.dayAnnex || root.HhrAuditDayAnnex;

    const writeWorkbook = sheets => {
      if (!xlsx || !xlsx.utils || typeof xlsx.write !== 'function') {
        return { error: 'El generador de planillas Excel no está disponible.' };
      }
      if (!Array.isArray(sheets) || !sheets.length) {
        return { error: 'No hay hojas válidas para generar el archivo Excel.' };
      }
      const wb = xlsx.utils.book_new();
      sheets.forEach((spec, index) => {
        const rawName = String(spec && spec.name || `Hoja ${index + 1}`)
          .replace(/[\\/*?:[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || `Hoja ${index + 1}`;
        const rows = Array.isArray(spec && spec.rows) ? spec.rows : [];
        const ws = xlsx.utils.aoa_to_sheet(rows);
        if (Array.isArray(spec && spec.cols)) {
          ws['!cols'] = spec.cols.map(wch => ({ wch: Number(wch) || 14 }));
        }
        if (spec && spec.autofilter && rows.length > 0 && Array.isArray(rows[0]) && rows[0].length > 0) {
          const lastCol = xlsx.utils.encode_col(rows[0].length - 1);
          ws['!autofilter'] = { ref: `A1:${lastCol}${rows.length}` };
        }
        xlsx.utils.book_append_sheet(wb, ws, rawName);
      });
      const bytes = new Uint8Array(xlsx.write(wb, { type: 'array', bookType: 'xlsx' }));
      return { base64: bytesToBase64(bytes) };
    };

    const spreadsheet = async payload => {
      try {
        if (payload && payload.op === 'write-workbook') return writeWorkbook(payload.sheets);
        if (!xlsx || !reportParser || typeof reportParser.parseWorkbook !== 'function') {
          return { error: 'El lector de planillas XLS no está disponible.' };
        }
        const rows = reportParser.parseWorkbook(xlsx, base64ToBytes(payload && payload.base64));
        return { rows };
      } catch (error) {
        return { error: safeError(error) };
      }
    };

    const mergeBase64Pdfs = async (buffersBase64, ignoreEncryption = true) => {
      if (!pdfLib || !pdfLib.PDFDocument) throw new Error('pdf-lib no está disponible.');
      const merged = await pdfLib.PDFDocument.create();
      for (const encoded of buffersBase64) {
        const source = await pdfLib.PDFDocument.load(base64ToBytes(encoded), { ignoreEncryption });
        const pages = await merged.copyPages(source, source.getPageIndices());
        pages.forEach(page => merged.addPage(page));
      }
      return { base64: bytesToBase64(await merged.save()), pageCount: merged.getPageCount() };
    };

    const pdf = async payload => {
      try {
        const op = String(payload && payload.op || '');
        if (op === 'pdf-autoprint') {
          const out = await pdfPrint.preparePdfForBrowserPrint(base64ToBytes(payload.base64), pdfLib, payload.title);
          return { base64: bytesToBase64(out) };
        }
        if (op === 'pdf-merge') {
          const buffers = (Array.isArray(payload.buffersBase64) ? payload.buffersBase64 : []).map(base64ToBytes);
          const out = await pdfPrint.mergePdfBuffers(buffers, pdfLib);
          return { base64: bytesToBase64(out) };
        }
        if (op === 'pdf-merge-raw') {
          const list = Array.isArray(payload.buffersBase64) ? payload.buffersBase64 : [];
          return await mergeBase64Pdfs(list, payload.ignoreEncryption !== false);
        }
        if (op === 'pdf-count-pages') {
          if (!pdfLib || !pdfLib.PDFDocument) throw new Error('pdf-lib no está disponible.');
          const doc = await pdfLib.PDFDocument.load(base64ToBytes(payload.base64));
          return { pageCount: doc.getPageCount() };
        }
        if (op === 'epicrisis-correct') {
          const helper = { extractOfficialEpicrisisLayout: () => Promise.resolve(payload.layout) };
          const out = await epicrisisPdf.correctEpicrisisPrescriptionPages(
            base64ToBytes(payload.base64), helper, pdfLib, payload.options
          );
          return { base64: bytesToBase64(out) };
        }
        if (op === 'imaging-fill') {
          const fields = Array.isArray(payload.fields) ? payload.fields : [];
          const out = await imagingPrint.fill(
            { pdfFields: () => fields },
            toArrayBuffer(base64ToBytes(payload.templateBase64)),
            {},
            payload.physician,
            payload.marks
          );
          return { base64: bytesToBase64(out) };
        }
        if (op === 'prescription-professional') {
          const out = prescriptionPdf.generateProfessionalPrescriptionPdf(payload.options, getJsPDF());
          return { base64: bytesToBase64(out) };
        }
        if (op === 'prescription-regimen') {
          const out = prescriptionPdf.generateIntegratedRegimenPdf(payload.options, getJsPDF());
          return { base64: bytesToBase64(out) };
        }
        if (op === 'exam-request-integrated') {
          const out = examRequestPdf.generateIntegratedExamRequestPdf(payload.options, getJsPDF());
          return { base64: bytesToBase64(out) };
        }
        if (op === 'audit-day-annex') {
          const JsPDF = getJsPDF();
          if (typeof JsPDF !== 'function') return { error: 'No se pudo cargar el generador de PDF.' };
          const out = dayAnnex.render({
            JsPDF,
            model: payload.model,
            patient: payload.patient,
            generatedAt: payload.generatedAt,
          });
          return { base64: bytesToBase64(out) };
        }
        return { error: 'Operación de documento offscreen no soportada.' };
      } catch (error) {
        return { error: safeError(error) };
      }
    };

    return Object.freeze({ spreadsheet, pdf });
  };

  const api = Object.freeze({ createHandlers, bytesToBase64, base64ToBytes });
  root.HhrOffscreenDocumentWorker = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
