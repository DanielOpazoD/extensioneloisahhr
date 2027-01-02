// @vitest-environment node
import { createRequire } from 'node:module';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';

import '../../../extension/documentos/pdf-print.js';
import '../../../extension/centro/prescription-pdf.js';
import '../../../extension/centro/exam-request-pdf.js';
import '../../../extension/documentos/audit-day-annex.js';

const requireFromHere = createRequire(import.meta.url);
if (!('self' in globalThis)) (globalThis as Record<string, unknown>).self = globalThis;
requireFromHere('../../../extension/vendor/pdf-lib.min.js');
const VendoredPdfLib = (globalThis as Record<string, unknown>).PDFLib as Record<string, unknown>;

const extractPdfText = async (buf: ArrayBuffer) => {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buf), useSystemFonts: true, disableFontFace: true, verbosity: 0,
  }).promise;
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    pages.push(tc.items.map(item => ('str' in item ? item.str : '')).join(' '));
  }
  await doc.destroy();
  return { numPages: pages.length, text: pages.join('\n') };
};

type PrescriptionPdfApi = {
  generateProfessionalPrescriptionPdf: (data: Record<string, unknown>, PdfLibOrCtor?: unknown) => Promise<ArrayBuffer>;
};
type ExamRequestPdfApi = {
  generateIntegratedExamRequestPdf: (data: Record<string, unknown>, PdfLibOrCtor?: unknown) => Promise<ArrayBuffer>;
};
type AuditDayAnnexApi = {
  render: (args: Record<string, unknown>) => Promise<ArrayBuffer>;
};

const pdfApi = () => (globalThis as unknown as { HhrPrescriptionPdf: PrescriptionPdfApi }).HhrPrescriptionPdf;
const examApi = () => (globalThis as unknown as { HhrExamRequestPdf: ExamRequestPdfApi }).HhrExamRequestPdf;
const annexApi = () => (globalThis as unknown as { HhrAuditDayAnnex: AuditDayAnnexApi }).HhrAuditDayAnnex;

const createMockJsPdf = (pageWidth = 612, pageHeight = 792) => {
  const texts: Array<{ content: string; page: number }> = [];
  let pages = 1;
  let currentPage = 1;
  let optionsSeen: Record<string, unknown> | null = null;

  class MockJsPdf {
    internal = {
      pageSize: {
        getWidth: () => pageWidth,
        getHeight: () => pageHeight,
      },
    };
    constructor(opts: Record<string, unknown>) {
      optionsSeen = opts;
    }
    setTextColor() {}
    setFont() {}
    setFontSize() {}
    setFillColor() {}
    setDrawColor() {}
    rect() {}
    line() {}
    splitTextToSize(value: string, maxWidth: number) {
      const charsPerLine = Math.max(8, Math.floor(maxWidth / 5));
      const lines: string[] = [];
      for (const rawLine of String(value || '').split('\n')) {
        if (!rawLine) { lines.push(''); continue; }
        for (let i = 0; i < rawLine.length; i += charsPerLine) {
          lines.push(rawLine.slice(i, i + charsPerLine));
        }
      }
      return lines;
    }
    text(value: string | string[]) {
      const content = Array.isArray(value) ? value.join('\n') : String(value);
      texts.push({ content, page: currentPage });
    }
    addPage() {
      pages += 1;
      currentPage = pages;
    }
    getNumberOfPages() {
      return pages;
    }
    setPage(page: number) {
      currentPage = page;
    }
    output(kind: string) {
      expect(kind).toBe('arraybuffer');
      return new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer;
    }
  }

  return { MockJsPdf, texts, getPages: () => pages, getOptions: () => optionsSeen };
};

describe('HhrPrescriptionPdf direct unit coverage (DEC-102)', () => {
  it('fails closed when pdf-lib is missing or input lists are empty', async () => {
    const saved = (globalThis as Record<string, unknown>).PDFLib;
    (globalThis as Record<string, unknown>).PDFLib = undefined;
    try {
      await expect(pdfApi().generateProfessionalPrescriptionPdf({ medications: [{}] }))
        .rejects.toThrow(/pdf-lib no está disponible/);
    } finally {
      (globalThis as Record<string, unknown>).PDFLib = saved;
    }

    const { MockJsPdf } = createMockJsPdf();
    await expect(pdfApi().generateProfessionalPrescriptionPdf({ medications: [] }, MockJsPdf))
      .rejects.toThrow(/No hay fármacos/);
  });

  it('renders official-equivalent compact prescription with folio, Rapa Nui timezone conversion, and footer', async () => {
    const { MockJsPdf, texts, getPages } = createMockJsPdf();
    const out = await pdfApi().generateProfessionalPrescriptionPdf(
      {
        printFormat: 'compact',
        officialEquivalent: true,
        isExternalPrescription: true,
        folio: 'FOL-9901',
        address: 'Simón Paoa s/n',
        emissionDateTime: '15-07-2026 12:30',
        professional: 'Profesional Sintético',
        professionalRun: '11111111-1',
        printedBy: 'Usuario Sintético',
        validationDateTime: '2026-07-15T18:30:00Z', // UTC-6 in Rapa Nui winter -> 12:30
        patient: {
          name: 'Paciente Sintético Uno',
          run: '22222222-2',
          sex: 'F',
          age: '42 años',
          bed: 'H1C2',
          room: 'H1',
          service: 'Medicina',
          diagnosis: 'Diagnóstico sintético de prueba',
        },
        medications: [
          {
            medication: 'Paracetamol 500 mg',
            route: 'Oral',
            posology: '1 comprimido cada 8 horas',
            note: 'SOS fiebre',
            dispatch: '6 comp',
            dateTime: '2026-01-15T18:30:00Z', // UTC-5 in Rapa Nui summer -> 13:30
          },
        ],
      },
      MockJsPdf
    );

    expect(out.byteLength).toBe(4);
    expect(getPages()).toBe(1);
    const joined = texts.map(t => t.content);
    expect(joined).toContain('Receta médica externa');
    expect(joined).toContain('Folio: FOL-9901');
    expect(joined).toContain('Despacho Farmacia');
    expect(joined).toContain('15-07-2026 12:30');
    expect(joined).toContain('15-01-2026 13:30');
    expect(joined).toContain('Impreso por Usuario Sintético');
    expect(joined).toContain('Pagina 1 de 1');
  });

  it('paginates compact prescriptions past 22 rows and rejects indications too tall for one page', async () => {
    const { MockJsPdf, texts, getPages } = createMockJsPdf();
    const medications = Array.from({ length: 24 }, (_, idx) => ({
      medication: `Fármaco sintético ${idx + 1}`,
      posology: '1 dosis al día',
      dateTime: '15-07-2026 09:00',
    }));
    await pdfApi().generateProfessionalPrescriptionPdf(
      { printFormat: 'compact', patient: { name: 'Paciente Sintético' }, medications },
      MockJsPdf
    );
    expect(getPages()).toBe(2);
    expect(texts.some(t => t.page === 1 && t.content === 'Pagina 1 de 2')).toBe(true);
    expect(texts.some(t => t.page === 2 && t.content === 'Pagina 2 de 2')).toBe(true);

    const { MockJsPdf: TinyPdf } = createMockJsPdf(612, 260);
    await expect(
      pdfApi().generateProfessionalPrescriptionPdf(
        {
          patient: { name: 'Paciente Sintético' },
          medications: [{ medication: 'Fármaco', posology: 'Línea extensa '.repeat(200) }],
        },
        TinyPdf
      )
    ).rejects.toThrow(/demasiado extensa para imprimirse sin pérdida de contenido/);
  });

  it('generates valid real %PDF- binaries with readable Spanish text via pdf-lib for prescription, exam request and day annex (DEC-222)', async () => {
    const rxBuf = await pdfApi().generateProfessionalPrescriptionPdf({
      patient: { name: 'Paciente Sintético', run: '11111111-1', diagnosis: 'Neumonía ≥ 48 h — control' },
      professional: 'Dra. Prueba',
      medications: [{ medication: 'Amoxicilina 500 mg', route: 'Oral', posology: 'Cada 8 h por 7 días' }],
    }, VendoredPdfLib);
    expect(new TextDecoder().decode(new Uint8Array(rxBuf).slice(0, 5))).toBe('%PDF-');
    const rxExtracted = await extractPdfText(rxBuf);
    expect(rxExtracted.numPages).toBe(1);
    expect(rxExtracted.text).toContain('Amoxicilina 500 mg');
    expect(rxExtracted.text).toContain('Paciente Sintético');
    expect(rxExtracted.text).toContain('Pagina 1 de 1');

    const baseReq = {
      healthService: 'SSMO',
      establishment: 'Hospital Hanga Roa',
      patient: { name: 'Paciente Sintético', run: '11111111-1', birthDate: '01-01-1990', sex: 'F', insurance: 'FONASA', age: '36 años' },
      clinical: { diagnosis: 'Control', ges: 'No', healthProblem: '', observations: '' },
      professional: { name: 'Dra. Prueba', run: '22222222-2' },
    };
    const examBuf = await examApi().generateIntegratedExamRequestPdf({
      requests: [
        { ...baseReq, folio: 'F-101', orderId: '1', group: 'Bioquímica', requestDate: '01-01-2027', requiredDate: '01-01-2027', tests: [{ code: '0302023', name: 'Creatinina en sangre' }] },
        { ...baseReq, folio: 'F-102', orderId: '2', group: 'Hematología', requestDate: '01-01-2027', requiredDate: '01-01-2027', tests: [{ code: '0301045', name: 'Hemograma completo' }] },
      ],
    }, VendoredPdfLib);
    expect(new TextDecoder().decode(new Uint8Array(examBuf).slice(0, 5))).toBe('%PDF-');
    const examExtracted = await extractPdfText(examBuf);
    expect(examExtracted.numPages).toBe(1);
    expect(examExtracted.text).toContain('Creatinina en sangre');
    expect(examExtracted.text).toContain('Hemograma completo');
    expect(examExtracted.text).toContain('Página 1 de 1');

    const createDocument = (globalThis as unknown as { HhrPdfPrint: { createDocument: unknown } }).HhrPdfPrint.createDocument;
    const annexBuf = await annexApi().render({
      createDocument,
      pdfLib: VendoredPdfLib,
      model: { day: '2026-09-06', sections: [{ title: 'Evoluciones', entries: [{ time: '06-09-2026 09:00', author: 'Dra. Prueba', role: 'Médico', heading: '', flags: [], lines: ['Paciente estable ≥ 24 h.'] }] }] },
      patient: { name: 'Paciente Sintético', run: '11111111-1', encId: '42' },
      generatedAt: Date.UTC(2026, 8, 6, 15, 0, 0),
    });
    expect(new TextDecoder().decode(new Uint8Array(annexBuf).slice(0, 5))).toBe('%PDF-');
    const annexExtracted = await extractPdfText(annexBuf);
    expect(annexExtracted.numPages).toBe(1);
    expect(annexExtracted.text).toContain('Anexo HHR');
    expect(annexExtracted.text).toContain('Paciente estable >= 24 h.');
  });
});
