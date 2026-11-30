/**
 * The sections of Eloísa's Resumen that this extension knows, in one place.
 *
 * `id` is the element id Eloísa gives the section. `view` says what the compact view does with it:
 * - 'round': it has its own reading and place in the round;
 * - 'shared': it is recognised by id and takes the view's common style («Sin datos» when empty);
 * - 'native': Eloísa has it, and no file of the extension names its id (what is not recognised is not touched).
 * `links` are the captions of the native section bar (lower case, without accents) that jump to it.
 *
 * src/tests/rayen-import/eloisaSectionsCatalog.test.js keeps this list true: every section id written in the
 * extension must be here, and a 'native' one must not be written anywhere else. docs/mapa-eloisa.md describes
 * the same sections for people.
 */
(() => {
  'use strict';
  const SECTIONS = Object.freeze([
    {id:'alertEntrySection', name:'Alertas', view:'round', links:['alertas']},
    {id:'diagnosisEntrySection', name:'Diagnóstico', view:'round', links:['diagnostico']},
    {id:'diagnosisTestEntrySection', name:'Solicitud de examen', view:'round', links:['solicitud de examen']},
    {id:'freeIndicationEntrySection', name:'Indicaciones libres', view:'round', links:['indicaciones (indicacion libre)']},
    {id:'medicationEntrySection', name:'Fármacos', view:'round', links:['indicaciones (medicamento)']},
    {id:'nutritionOrderEntrySection', name:'Régimen', view:'round', links:['indicaciones (regimen)']},
    {id:'observationEntrySection', name:'Evolución', view:'round', links:['evolucion']},
    {id:'physicalExaminationEntry', name:'Examen físico', view:'shared', links:['examen fisico']},
    {id:'procedureEntrySection', name:'Procedimientos', view:'shared', links:['procedimientos']},
    {id:'procedureOrderEntrySection', name:'Órdenes de procedimiento', view:'round', links:['ordenes de atencion']},
    // The section bar jumps to the inner id; the stylesheets read the outer one.
    {id:'invasiveDeviceEntry', name:'Dispositivos invasivos', view:'shared', links:['dispositivos invasivos']},
    {id:'referralRequestEntrySection', name:'Solicitud de interconsulta', view:'shared',
      links:['solicitud de interconsulta', 'solicitud interconsulta']},
    {id:'restEntrySection', name:'Reposo', view:'round', links:['indicaciones (reposo)']},
    {id:'operationTheaterRequestEntrySection', name:'Intervención quirúrgica', view:'shared',
      links:['solicitudes de intervencion quirurgica']},
    {id:'vitalSignsEntry', name:'Signos vitales', view:'round', links:['signos vitales']},
    {id:'shiftChangeEntrySection', name:'Observaciones de entrega', view:'round', links:[]},
    // Eloísa can wrap the Fármacos card in a second section of its own.
    {id:'dilutionEntrySection', name:'Diluciones', view:'round', links:[]},
    {id:'encounterFormEntry', name:'Instrumentos de evaluación', view:'shared', links:[]},
    {id:'invasiveDeviceEntrySection', name:'Dispositivos invasivos (sección)', view:'shared', links:[]},
    {id:'inputOutputHydricBalanceEntrySection', name:'Balance hídrico', view:'shared', links:[]},
    {id:'noPharmaEntrySection', name:'No farmacológico', view:'shared', links:[]},
    // Read from Eloísa's code. The view keeps Alergias, RAM and Eventos adversos in sight when empty, by their
    // title; none has a presentation of its own yet.
    {id:'allergyEntrySection', name:'Alergias', view:'native', links:[]},
    {id:'ramEntrySection', name:'RAM', view:'native', links:[]},
    {id:'adverseEventEntrySection', name:'Eventos adversos', view:'native', links:[]},
    {id:'obstetricGynecologicalExaminationEntrySection', name:'Examen gíneco-obstétrico', view:'native', links:[]},
    {id:'medicalServiceEntrySection', name:'Servicio médico', view:'native', links:[]},
    {id:'encounterFormEntrySection', name:'Formulario de atención', view:'native', links:[]},
  ].map(Object.freeze));

  const byLink = new Map(SECTIONS.flatMap(section => section.links.map(link => [link, section.id])));

  globalThis.HhrEloisaSections = Object.freeze({
    all: SECTIONS,
    /** The id a caption of the section bar jumps to, or undefined. */
    linkTarget: caption => byLink.get(caption),
    /** The ids the section bar can jump to, in the order of the bar's captions. */
    linkedIds: () => [...new Set(byLink.values())],
  });
})();
