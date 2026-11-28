// @vitest-environment node
// The worker's answers to the prescription menu of Centro HHR, with every read of Eloísa replaced by a fake.
import { describe, expect, it, vi } from 'vitest';
import '../../../extension/centro/prescription-print-runtime.js';

const verified = {key:'professional:ana', prescriberVerified:true, professionalRun:'11.111.111-1', professional:'Ana Ejemplo',
  printDateTime:'2026-04-15T09:00:00', printDate:'2026-04-15', medications:[{medication:'Paracetamol'}]};

function setup({groups = [verified], external = [], history = {events:['e']}} = {}) {
  const calls = [];
  const read = (name, value) => vi.fn(async () => { calls.push(name); return value; });
  const deps = {
    prescriptionPrint: {
      applyCurrentMedicationMetadata: vi.fn(events => events),
      deriveProfessionalPrescriptionGroups: vi.fn(() => groups),
      applyProfessionalValidationDates: vi.fn(found => found),
      deriveExternalPrescriptionGroups: vi.fn(() => external),
      extractOfficialPrescriptionMetadata: vi.fn(async () => ({emissionDateTime:'15-04-2026 10:00'})),
      resolvePrescriptionEmissionDateTime: vi.fn(() => '2026-04-15T10:00:00'),
      formatDateTimeLabel: vi.fn(() => '15-04-2026 10:00'),
      buildPrescriptionFilename: vi.fn(() => 'receta.pdf'),
      toIsoDate: vi.fn(() => '2026-04-15'), toDateTime: vi.fn(() => '2026-04-15T08:00:00'),
    },
    getPrescriptionPdf: () => ({generateProfessionalPrescriptionPdf: vi.fn(() => new ArrayBuffer(2))}),
    ensurePdf: vi.fn(),
    resolveSession: read('session', {info:{}}),
    getFichaFetchInfo: read('info', {info:{}}),
    fetchPrescriptionEvents: read('events', history),
    fetchTreatmentValidation: read('validation', {validation:{healthCarePractitionerName:'Ana Ejemplo', creationDatetime:'x'}}),
    fetchCurrentMedicationEntries: read('current', {entries:[]}),
    getClinicalReportContext: read('context', {patient:{name:'Paciente Ejemplo'}}),
    fetchPrescriptionReportBuffer: read('official', {buffer:new ArrayBuffer(4)}),
    fetchIndicationsReportBuffer: read('indications', {buffer:new ArrayBuffer(3)}),
    createCompletePrescriptionPdf: read('complete', {buffer:new ArrayBuffer(5), filename:'completa.pdf'}),
    openPdfPrintDialog: vi.fn(async options => ({ok:true, opened:options.filename})),
    downloadPdfBuffer: vi.fn(async options => ({ok:true, saved:options.filename})),
  };
  return {deps, calls, runtime: globalThis.HhrPrescriptionPrintRuntime.create(deps)};
}

describe('menú de recetas del worker', () => {
  it('ofrece una receta por prescriptor, con el paciente y la validación', async () => {
    const {runtime, calls} = setup({external:[{key:'external:1'}]});
    const options = await runtime.handlePrescriptionOptionsRequest({encId:'1'});
    expect(options).toMatchObject({ok:true, groups:[verified], externalGroups:[{key:'external:1'}],
      patient:{name:'Paciente Ejemplo'}, patientWarning:'', medicationMetadataWarning:'',
      validation:{professional:'Ana Ejemplo', date:'2026-04-15', dateTime:'2026-04-15T08:00:00'}});
    expect(calls).toEqual(['session', 'events', 'validation', 'current', 'context']);
  });

  it('imprime la receta completa oficial sin leer las de cada prescriptor', async () => {
    const {runtime, calls, deps} = setup();
    expect(await runtime.handlePrescriptionPrintRequest({encId:'1', selectionKey:'complete'})).toEqual({ok:true, opened:'completa.pdf'});
    expect(calls).toEqual(['complete']);
    expect(deps.openPdfPrintDialog).toHaveBeenCalledWith(expect.objectContaining({preview:false}));
  });

  it('imprime la receta de un prescriptor verificado', async () => {
    const {runtime} = setup();
    expect(await runtime.handlePrescriptionPrintRequest({encId:'1', selectionKey:'professional:ana', printFormat:'compact'}))
      .toEqual({ok:true, opened:'receta.pdf'});
  });

  it('manda a la receta completa cuando no puede atribuirla con certeza', async () => {
    const unverified = setup({groups:[{...verified, prescriberVerified:false}]});
    expect(await unverified.runtime.handlePrescriptionPrintRequest({encId:'1', selectionKey:'professional:ana'}))
      .toEqual({error:'La identidad del prescriptor no pudo verificarse. Usa la receta completa oficial.'});
    const undated = setup({groups:[{...verified, printDateTime:'', validationDateTime:''}]});
    expect((await undated.runtime.handlePrescriptionPrintRequest({encId:'1', selectionKey:'professional:ana'})).error)
      .toMatch(/fecha atribuible con certeza/);
    expect(unverified.deps.openPdfPrintDialog).not.toHaveBeenCalled();
  });

  it('rechaza una selección que no tiene la forma de una receta', async () => {
    const {runtime, calls} = setup();
    expect(await runtime.handlePrescriptionPrintRequest({encId:'1', selectionKey:'../otra'}))
      .toEqual({error:'La selección de receta no es válida.'});
    expect(calls).not.toContain('events');
  });

  it('devuelve el error de Eloísa al leer el historial', async () => {
    const {runtime} = setup({history:{error:'Sin sesión.'}});
    expect(await runtime.handlePrescriptionOptionsRequest({encId:'1'})).toEqual({error:'Sin sesión.'});
    expect(await runtime.handlePrescriptionPrintRequest({encId:'1', selectionKey:'professional:ana'})).toEqual({error:'Sin sesión.'});
  });

  it('descarga el informe oficial de indicaciones', async () => {
    const {runtime} = setup();
    expect(await runtime.handleIndicationsPrintRequest({encId:'7'})).toEqual({ok:true, saved:'Indicaciones_7.pdf'});
  });
});
