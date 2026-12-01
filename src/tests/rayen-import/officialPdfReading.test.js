// @vitest-environment node
// What the extension reads from Eloísa's official PDF reports (prescription, discharge summary, exam request),
// and when it gives up and leaves the official PDF untouched. Every PDF here is synthetic.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { buildPdf } from '../support/syntheticPdf.js';

const require = createRequire(import.meta.url);
// The readers are shared with the worker, where they publish themselves on `self`.
globalThis.self ??= globalThis;
require('../../../extension/centro/official-pdf-reading.js');
require('../../../extension/clinico/clinical-scales-derivation.js');
require('../../../extension/centro/prescription-print.js');
require('../../../extension/centro/exam-request-print.js');
const prescriptions = globalThis.HhrPrescriptionPrint;
const exams = globalThis.HhrExamRequestPrintUi;

// A one-page official prescription with two medication rows. Rows are told apart by the table borders.
const prescriptionTexts = () => [
  [450, 790, 'Folio: 123-A'],
  [400, 775, 'Fecha emisión:'], [480, 775, '15-04-2026 10:00'],
  [40, 760, 'Nombres:'], [100, 760, 'Paciente Ejemplo'], [300, 760, 'Edad:'], [340, 760, '60 años'],
  [40, 745, 'RUN:'], [100, 745, '11.111.111-1'], [300, 745, 'Sexo:'], [340, 745, 'Masculino'],
  [40, 730, 'Cama:'], [100, 730, 'H1C1'], [200, 730, 'Sala:'], [240, 730, 'Sala 1'],
  [350, 730, 'Servicio:'], [400, 730, 'Medicina'],
  [40, 715, 'Dirección'], [120, 715, 'Calle Ejemplo 123'],
  [40, 690, 'Diagnóstico(s):'], [120, 690, 'Neumonía adquirida en la comunidad'],
  [40, 660, 'Medicamento'], [300, 660, 'Posología e indicaciones'], [480, 660, 'Despacho Farmacia'],
  [40, 648, 'Paracetamol 500 mg comprimido'], [300, 645, 'Cada 8 horas vía oral'], [480, 645, 'Despachado'],
  [40, 640, '15-04-2026 09:00'],
  [40, 608, 'Omeprazol 20 mg cápsula'], [300, 605, 'Cada 24 horas vía oral'],
  [40, 600, '15-04-2026 09:05'],
  [40, 200, 'Prescriptor:'], [120, 200, 'Dra. Ejemplo'], [300, 200, 'Fecha:'], [340, 200, '15-04-2026'],
  [40, 185, 'RUN:'], [120, 185, '22.222.222-2'],
  [40, 170, 'Impreso por'], [120, 170, 'Usuario Ejemplo'],
];
const prescriptionLines = () => [[35, 560, 655], [35, 560, 615], [35, 560, 575]];
const prescription = (edit = {}) => buildPdf([{
  texts: (edit.texts || (texts => texts))(prescriptionTexts()),
  lines: (edit.lines || (lines => lines))(prescriptionLines()),
}]);

describe('receta oficial', () => {
  it('lee el paciente, el diagnóstico, cada fármaco y la firma', async () => {
    const content = await prescriptions.extractOfficialPrescriptionContent(prescription());
    expect(content).toEqual({
      patient: {
        name: 'Paciente Ejemplo', run: '11.111.111-1', sex: 'Masculino', age: '60 años', bed: 'H1C1', room: 'Sala 1',
        service: 'Medicina', diagnosis: 'Neumonía adquirida en la comunidad',
      },
      professional: 'Dra. Ejemplo', professionalRun: '22.222.222-2', prescriptionDate: '15-04-2026',
      printedBy: 'Usuario Ejemplo', address: 'Calle Ejemplo 123', emissionDateTime: '15-04-2026 10:00', folio: '123-A',
      medications: [
        {medication:'Paracetamol 500 mg comprimido', posology:'Cada 8 horas vía oral', dispatch:'Despachado',
          route:'', note:'', date:'', dateTime:'15-04-2026 09:00'},
        {medication:'Omeprazol 20 mg cápsula', posology:'Cada 24 horas vía oral', dispatch:'',
          route:'', note:'', date:'', dateTime:'15-04-2026 09:05'},
      ],
    });
  });

  it('lee el folio, la emisión y el prescriptor sin exigir la tabla', async () => {
    const metadata = await prescriptions.extractOfficialPrescriptionMetadata(prescription({lines: () => []}));
    expect(metadata).toEqual({folio:'123-A', emissionDateTime:'15-04-2026 10:00', professional:'Dra. Ejemplo',
      professionalRun:'22.222.222-2'});
  });

  it('se rinde cuando no puede saber a qué fármaco pertenece cada línea', async () => {
    // Without the lower border of the second row, its owner is unknown.
    expect(await prescriptions.extractOfficialPrescriptionContent(prescription({lines: lines => lines.slice(0, 2)}))).toBeNull();
    // A label of the patient header inside a row means a false border.
    expect(await prescriptions.extractOfficialPrescriptionContent(prescription({
      texts: texts => [...texts, [40, 625, 'Cama:']],
    }))).toBeNull();
  });

  it('se rinde cuando un fármaco no dice su vía o falta un dato obligatorio', async () => {
    expect(await prescriptions.extractOfficialPrescriptionContent(prescription({
      texts: texts => texts.map(([x, y, text]) => [x, y, text.replace('Cada 24 horas vía oral', 'Cada 24 horas')]),
    }))).toBeNull();
    expect(await prescriptions.extractOfficialPrescriptionContent(prescription({
      texts: texts => texts.filter(([, , text]) => text !== 'Folio: 123-A'),
    }))).toBeNull();
  });

  it('no lee nada de un archivo que no es un PDF', async () => {
    expect(await prescriptions.extractOfficialPrescriptionContent(new TextEncoder().encode('no es un pdf').buffer)).toBeNull();
  });
});

// A discharge summary whose recipe starts on page 1 and continues on page 2, where the next control follows.
const epicrisisPages = ({secondRun = '11.111.111-1'} = {}) => [
  {texts: [
    [250, 780, 'EPICRISIS'], [40, 750, 'RUN:'], [100, 750, '11.111.111-1'], [40, 740, 'Fecha Ingreso:'], [120, 740, '01-04-2026'],
    [40, 560, 'Indicación libre de alta'],
    [250, 500, 'RECETA DE ALTA'], [40, 450, '(*) Paracetamol 500 mg'], [500, 60, 'Página 1 de 2'],
  ], lines: [[40, 560, 440]]},
  {texts: [
    [250, 780, 'EPICRISIS'], [40, 750, 'RUN:'], [100, 750, secondRun], [40, 740, 'Fecha Ingreso:'], [120, 740, '01-04-2026'],
    [40, 700, 'Medicamento'], [300, 700, 'Posología e indicaciones'], [40, 650, '(*) Omeprazol 20 mg'],
    [250, 400, 'PROXIMO CONTROL'], [40, 380, 'Control en policlínico'], [500, 60, 'Página 2 de 2'],
  ], lines: [[40, 560, 640]]},
];

describe('epicrisis oficial', () => {
  it('ubica la receta de alta, su continuación y el próximo control', async () => {
    const layout = await prescriptions.extractOfficialEpicrisisLayout(buildPdf(epicrisisPages()));
    expect(layout).toMatchObject({pageCount:2, recipePageIndex:0, recipeTitleY:500, headerBottomY:718, recipeEndPageIndex:1,
      titleItems:[{x:250, y:780}, {x:250, y:780}]});
    // Page 1 from the title down; page 2 between its patient header and the next control. The free-text
    // indication just above the title stays out.
    expect(layout.recipeParts.map(part => part.items.map(item => item.text))).toEqual([
      ['RECETA DE ALTA', '(*) Paracetamol 500 mg'],
      ['Medicamento', 'Posología e indicaciones', '(*) Omeprazol 20 mg'],
    ]);
    expect(layout.recipeParts[0].lines).toEqual([{x0:40, x1:560, y:440}]);
    expect(layout.control.pageIndex).toBe(1);
    // Like the recipe, the control part starts at its own title.
    expect(layout.control.items.map(item => item.text)).toEqual(['PROXIMO CONTROL', 'Control en policlínico']);
    // The page number never travels with the content.
    expect(JSON.stringify(layout)).not.toContain('Página');
  });

  it('no continúa la receta en una página de otro paciente', async () => {
    const layout = await prescriptions.extractOfficialEpicrisisLayout(buildPdf(epicrisisPages({secondRun:'22.222.222-2'})));
    expect(layout.recipeEndPageIndex).toBe(0);
    expect(layout.recipeParts).toHaveLength(1);
    expect(layout.control).toBeNull();
  });

  it('no devuelve nada sin «Receta de alta»', async () => {
    const pages = epicrisisPages().map(page => ({...page, texts: page.texts.filter(([, , text]) => text !== 'RECETA DE ALTA')}));
    expect(await prescriptions.extractOfficialEpicrisisLayout(buildPdf(pages))).toBeNull();
  });
});

const examTexts = () => [
  [450, 800, 'ELO-4567'],
  [40, 780, 'Fecha Solicitud:'], [100, 780, '15'], [115, 780, '04'], [130, 780, '2026'],
  [320, 780, 'Fecha requerida de toma:'], [380, 780, '16'], [395, 780, '04'], [410, 780, '2026'],
  [40, 760, '1. Servicio de Salud'], [40, 745, 'Servicio de Salud Ejemplo'],
  [300, 760, '2. Establecimiento'], [300, 745, 'Hospital Ejemplo'],
  [40, 712, 'Ejemplo'], [140, 712, 'Prueba'], [240, 712, 'Ana'], [340, 712, '11.111.111-1'], [440, 712, 'FONASA'],
  [40, 700, 'Primer Apellido'], [140, 700, 'Segundo Apellido'], [240, 700, 'Nombres'], [340, 700, 'RUN'], [440, 700, 'Previsión'],
  [40, 682, 'Femenino'], [140, 682, '01-01-1960'], [300, 682, '66 años'],
  [40, 670, 'Sexo'], [140, 670, 'Fecha de Nacimiento'], [300, 670, 'Edad'],
  [40, 640, 'Hipótesis diagnóstica:'], [200, 640, 'Neumonía'],
  [40, 620, '¿Es GES?'], [120, 620, 'NO'], [135, 620, 'X'], [160, 620, 'SI'],
  [40, 600, 'Problema de Salud:'], [200, 600, 'Sin problema GES'],
  [40, 580, 'Observaciones Clínicas:'], [40, 570, 'Control de rutina'],
  [40, 550, 'Se solicitan las siguientes pruebas de Laboratorio:'],
  [40, 530, '301045 - Hemograma - Prueba de laboratorio'],
  [40, 515, '302023 - Perfil'], [50, 505, 'bioquímico - Prueba de laboratorio'],
  [40, 312, 'Doctora'], [140, 312, 'Ejemplar'], [240, 312, 'Carla'], [340, 312, '22.222.222-2'],
  [40, 300, 'Primer Apellido'], [140, 300, 'Segundo Apellido'], [240, 300, 'Nombres'], [340, 300, 'RUN'],
];

describe('solicitud de examen oficial', () => {
  it('lee la orden, el paciente, la clínica, el profesional y los exámenes', async () => {
    const content = await exams.extractOfficialExamRequestContent(buildPdf([{texts: examTexts()}]));
    expect(content).toEqual({
      folio:'ELO-4567', orderId:'4567', requestDate:'15-04-2026', requiredDate:'16-04-2026',
      healthService:'Servicio de Salud Ejemplo', establishment:'Hospital Ejemplo',
      patient: {firstFamilyName:'Ejemplo', secondFamilyName:'Prueba', givenNames:'Ana', name:'Ana Ejemplo Prueba',
        run:'11.111.111-1', insurance:'FONASA', sex:'Femenino', birthDate:'01-01-1960', age:'66 años'},
      clinical: {diagnosis:'Neumonía', ges:'NO', healthProblem:'Sin problema GES', observations:'Control de rutina'},
      professional: {firstFamilyName:'Doctora', secondFamilyName:'Ejemplar', givenNames:'Carla', name:'Carla Doctora Ejemplar',
        run:'22.222.222-2'},
      tests: [{code:'301045', name:'Hemograma'}, {code:'302023', name:'Perfil bioquímico'}],
      sourcePageCount: 1,
    });
  });

  it('se rinde si un examen queda cortado', async () => {
    const texts = examTexts().map(([x, y, text]) => [x, y, text === 'bioquímico - Prueba de laboratorio' ? 'bioquímico' : text]);
    expect(await exams.extractOfficialExamRequestContent(buildPdf([{texts}]))).toBeNull();
  });
});
