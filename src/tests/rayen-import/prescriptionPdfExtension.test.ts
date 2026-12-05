// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import '../../../extension/centro/prescription-pdf.js';

const requireFromHere = createRequire(import.meta.url);
const { jsPDF: VendoredJsPdf } = requireFromHere('../../../extension/vendor/jspdf.umd.min.js') as { jsPDF: unknown };

type PrescriptionPdfApi = {
  generateProfessionalPrescriptionPdf: (data: Record<string, unknown>, JsPdfOverride?: unknown) => ArrayBuffer;
  generateBradenSummaryPdf: (data: Record<string, unknown>, JsPdfOverride?: unknown) => ArrayBuffer;
  generateIntegratedRegimenPdf: (data: Record<string, unknown>, JsPdfOverride?: unknown) => ArrayBuffer;
};

const pdfApi = () => (globalThis as unknown as { HhrPrescriptionPdf: PrescriptionPdfApi }).HhrPrescriptionPdf;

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
  it('fails closed when jsPDF is missing or input lists are empty', () => {
    const saved = (globalThis as Record<string, unknown>).jspdf;
    (globalThis as Record<string, unknown>).jspdf = undefined;
    try {
      expect(() => pdfApi().generateProfessionalPrescriptionPdf({ medications: [{}] })).toThrow(/jsPDF no está disponible/);
      expect(() => pdfApi().generateBradenSummaryPdf({ patients: [{}] })).toThrow(/jsPDF no está disponible/);
      expect(() => pdfApi().generateIntegratedRegimenPdf({ patients: [{}] })).toThrow(/jsPDF no está disponible/);
    } finally {
      (globalThis as Record<string, unknown>).jspdf = saved;
    }

    const { MockJsPdf } = createMockJsPdf();
    expect(() => pdfApi().generateProfessionalPrescriptionPdf({ medications: [] }, MockJsPdf)).toThrow(/No hay fármacos/);
    expect(() => pdfApi().generateBradenSummaryPdf({ patients: [] }, MockJsPdf)).toThrow(/No hay pacientes/);
    expect(() => pdfApi().generateIntegratedRegimenPdf({ patients: [] }, MockJsPdf)).toThrow(/No hay pacientes/);
  });

  it('renders official-equivalent compact prescription with folio, Rapa Nui timezone conversion, and footer', () => {
    const { MockJsPdf, texts, getPages } = createMockJsPdf();
    const out = pdfApi().generateProfessionalPrescriptionPdf(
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

  it('paginates compact prescriptions past 22 rows and rejects indications too tall for one page', () => {
    const { MockJsPdf, texts, getPages } = createMockJsPdf();
    const medications = Array.from({ length: 24 }, (_, idx) => ({
      medication: `Fármaco sintético ${idx + 1}`,
      posology: '1 dosis al día',
      dateTime: '15-07-2026 09:00',
    }));
    pdfApi().generateProfessionalPrescriptionPdf(
      { printFormat: 'compact', patient: { name: 'Paciente Sintético' }, medications },
      MockJsPdf
    );
    expect(getPages()).toBe(2);
    expect(texts.some(t => t.page === 1 && t.content === 'Pagina 1 de 2')).toBe(true);
    expect(texts.some(t => t.page === 2 && t.content === 'Pagina 2 de 2')).toBe(true);

    const { MockJsPdf: TinyPdf } = createMockJsPdf(612, 260);
    expect(() =>
      pdfApi().generateProfessionalPrescriptionPdf(
        {
          patient: { name: 'Paciente Sintético' },
          medications: [{ medication: 'Fármaco', posology: 'Línea extensa '.repeat(200) }],
        },
        TinyPdf
      )
    ).toThrow(/demasiado extensa para imprimirse sin pérdida de contenido/);
  });

  it('generates valid real %PDF- binaries via vendored jsPDF for prescriptions, Braden, and integrated regimens', () => {
    const rxBuf = pdfApi().generateProfessionalPrescriptionPdf({
      patient: { name: 'Paciente Sintético', run: '11111111-1' },
      medications: [{ medication: 'Amoxicilina 500 mg', posology: 'Cada 8 h' }],
    }, VendoredJsPdf);
    expect(new TextDecoder().decode(new Uint8Array(rxBuf).slice(0, 5))).toBe('%PDF-');

    const bradenBuf = pdfApi().generateBradenSummaryPdf({
      generatedAt: '2026-07-15T18:00:00Z',
      patients: [
        {
          bed: 'H1C1',
          name: 'Paciente Sintético Uno',
          run: '11111111-1',
          braden: { total: '18', severity: 'Riesgo bajo', dateTime: '2026-07-15T17:00:00Z', author: 'Enfermería' },
        },
        { bed: 'H1C2', name: 'Paciente Sintético Dos', run: '22222222-2', braden: null },
      ],
    }, VendoredJsPdf);
    expect(new TextDecoder().decode(new Uint8Array(bradenBuf).slice(0, 5))).toBe('%PDF-');

    const regimenBuf = pdfApi().generateIntegratedRegimenPdf({
      generatedAt: '2026-07-15T18:00:00Z',
      patients: [
        {
          service: 'Medicina',
          bed: 'H1C1',
          name: 'Paciente Sintético Uno',
          run: '11111111-1',
          regimen: { diet: 'Liviano', observation: 'Sin sal', dateTime: '2026-07-15T16:00:00Z' },
          braden: { total: '15', severity: 'Riesgo moderado', dateTime: '2026-07-15T15:00:00Z' },
        },
        { service: 'Cirugía', room: 'H2', name: 'Paciente Sintético Dos', run: '22222222-2', regimen: null, braden: null },
      ],
    }, VendoredJsPdf);
    expect(new TextDecoder().decode(new Uint8Array(regimenBuf).slice(0, 5))).toBe('%PDF-');
  });

  it('paginates Braden and integrated regimen tables and throws on unprintable oversized rows', () => {
    const manyPatients = Array.from({ length: 30 }, (_, i) => ({
      service: 'Medicina',
      bed: `H1C${i + 1}`,
      name: `Paciente Sintético ${i + 1}`,
      run: '11111111-1',
      regimen: i % 2 === 0 ? { diet: 'Común', observation: 'Normal', dateTime: '15-07-2026 08:00' } : null,
      braden: i % 2 === 0 ? { total: '19', severity: 'Sin riesgo', dateTime: '15-07-2026 08:00', author: 'Prof' } : null,
    }));

    const bradenMock = createMockJsPdf(792, 612);
    pdfApi().generateBradenSummaryPdf({ generatedAt: '15-07-2026 10:00', patients: manyPatients }, bradenMock.MockJsPdf);
    expect(bradenMock.getPages()).toBeGreaterThan(1);
    expect(bradenMock.texts.some(t => t.content === 'Resumen BRADEN - continuación')).toBe(true);

    const regimenMock = createMockJsPdf(842, 595);
    pdfApi().generateIntegratedRegimenPdf({ generatedAt: '15-07-2026 10:00', patients: manyPatients }, regimenMock.MockJsPdf);
    expect(regimenMock.getPages()).toBeGreaterThan(1);
    expect(regimenMock.texts.some(t => t.content.includes('continuación'))).toBe(true);

    const tinyBraden = createMockJsPdf(792, 120);
    expect(() =>
      pdfApi().generateBradenSummaryPdf(
        { patients: [{ name: 'Paciente '.repeat(120), run: '11111111-1' }] },
        tinyBraden.MockJsPdf
      )
    ).toThrow(/fila de BRADEN es demasiado extensa/);

    const tinyRegimen = createMockJsPdf(842, 140);
    expect(() =>
      pdfApi().generateIntegratedRegimenPdf(
        { patients: [{ name: 'Paciente', run: '11111111-1', regimen: { diet: 'X', observation: 'Obs '.repeat(180) } }] },
        tinyRegimen.MockJsPdf
      )
    ).toThrow(/fila de régimen es demasiado extensa/);
  });
});
