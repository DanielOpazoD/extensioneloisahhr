/** Service-worker client that dispatches heavy Excel/PDF work to the shared offscreen document. */
(function (root) {
  'use strict';

  const DEFAULT_TIMEOUT_MS = 60_000;

  const toArrayBuffer = data => {
    if (data instanceof ArrayBuffer) return data;
    if (ArrayBuffer.isView(data)) {
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    }
    throw new Error('Los datos binarios no tienen un formato compatible.');
  };

  const create = dependencies => {
    const {
      offscreenCoordinator,
      bufferToBase64,
      base64ToArrayBuffer,
      timeoutMs = DEFAULT_TIMEOUT_MS,
    } = dependencies || {};
    if (
      !offscreenCoordinator || typeof offscreenCoordinator.request !== 'function' ||
      typeof bufferToBase64 !== 'function' || typeof base64ToArrayBuffer !== 'function'
    ) {
      throw new Error('No se pudo inicializar el cliente de documentos offscreen.');
    }

    const dispatch = async (channel, payload, customTimeoutMs = timeoutMs) => {
      const result = await offscreenCoordinator.request(channel, payload, { timeoutMs: customTimeoutMs });
      if (!result || typeof result !== 'object') {
        throw new Error('El documento interno no devolvió un resultado válido.');
      }
      if (result.error) throw new Error(String(result.error));
      return result;
    };

    const dispatchPdfBuffer = async payload => {
      const result = await dispatch('pdf', payload);
      return base64ToArrayBuffer(result.base64);
    };

    const parseWorkbook = async (_unusedSpreadsheet, data) => {
      const base64 = bufferToBase64(toArrayBuffer(data));
      const result = await dispatch('spreadsheet', { base64 });
      return Array.isArray(result.rows) ? result.rows : [];
    };

    const buildWorkbook = async sheets => {
      const result = await dispatch('spreadsheet', { op: 'write-workbook', sheets });
      return String(result.base64 || '');
    };

    const pdfPrint = Object.freeze({
      preparePdfForBrowserPrint: (buffer, title) =>
        dispatchPdfBuffer({ op: 'pdf-autoprint', base64: bufferToBase64(toArrayBuffer(buffer)), title }),
      mergePdfBuffers: buffers =>
        dispatchPdfBuffer({
          op: 'pdf-merge',
          buffersBase64: (Array.isArray(buffers) ? buffers : []).map(b => bufferToBase64(toArrayBuffer(b))),
        }),
    });

    const epicrisisPdf = Object.freeze({
      correctEpicrisisPrescriptionPages: async (buffer, helper, _pdfLib, options) => {
        if (!helper || typeof helper.extractOfficialEpicrisisLayout !== 'function') {
          throw new Error('No está disponible el analizador del alta médica.');
        }
        const layout = await helper.extractOfficialEpicrisisLayout(buffer);
        if (!layout) throw new Error('No se encontró una receta de alta separable en el PDF oficial.');
        return dispatchPdfBuffer({
          op: 'epicrisis-correct',
          base64: bufferToBase64(toArrayBuffer(buffer)),
          layout,
          options,
        });
      },
    });

    const prescriptionPdf = Object.freeze({
      generateProfessionalPrescriptionPdf: options =>
        dispatchPdfBuffer({ op: 'prescription-professional', options }),
      generateIntegratedRegimenPdf: options =>
        dispatchPdfBuffer({ op: 'prescription-regimen', options }),
    });

    const examRequestPdf = Object.freeze({
      generateIntegratedExamRequestPdf: options =>
        dispatchPdfBuffer({ op: 'exam-request-integrated', options }),
    });

    const imagingPrint = Object.freeze({
      fill: async (template, templateBuffer, view, physician, marks) => {
        const physicianName = String(physician || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const fields = typeof template?.pdfFields === 'function'
          ? template.pdfFields(view, physicianName)
          : [];
        const buffer = await dispatchPdfBuffer({
          op: 'imaging-fill',
          fields,
          templateBase64: bufferToBase64(toArrayBuffer(templateBuffer)),
          physician: physicianName,
          marks,
        });
        return new Uint8Array(buffer);
      },
    });

    const renderDayAnnex = ({ model, patient, generatedAt }) =>
      dispatchPdfBuffer({ op: 'audit-day-annex', model, patient, generatedAt });

    const mergeRawPdfs = async (buffers, ignoreEncryption = true) => {
      const result = await dispatch('pdf', {
        op: 'pdf-merge-raw',
        buffersBase64: (Array.isArray(buffers) ? buffers : []).map(b => bufferToBase64(toArrayBuffer(b))),
        ignoreEncryption,
      });
      return base64ToArrayBuffer(result.base64);
    };

    const syslabPdfOps = Object.freeze({
      countPages: async base64 => {
        const result = await dispatch('pdf', { op: 'pdf-count-pages', base64 });
        return Number(result.pageCount) || 0;
      },
      mergeBase64Pdfs: async buffersBase64 => {
        const result = await dispatch('pdf', {
          op: 'pdf-merge-raw',
          buffersBase64,
          ignoreEncryption: false,
        });
        return {
          buffer: new Uint8Array(base64ToArrayBuffer(result.base64)),
          pageCount: Number(result.pageCount) || 0,
        };
      },
    });

    return Object.freeze({
      parseWorkbook,
      buildWorkbook,
      pdfPrint,
      epicrisisPdf,
      prescriptionPdf,
      examRequestPdf,
      imagingPrint,
      renderDayAnnex,
      mergeRawPdfs,
      syslabPdfOps,
    });
  };

  const api = Object.freeze({ create });
  root.HhrOffscreenDocumentClient = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
