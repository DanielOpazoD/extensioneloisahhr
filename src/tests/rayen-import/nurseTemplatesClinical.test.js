// The clinical fields of the nursing templates, from synthetic answers shaped like Eloísa's (HAR 28-11-2026).
import { describe, expect, it } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';
import '../../../extension/plantillas/nurse-templates-clinical.js';

const clinical = globalThis.HhrNurseTemplatesClinical, model = globalThis.HhrNurseTemplatesModel;
const camp = (id, value) => ({ id, value, valueName: null, sectionId: 1, label: id, createDatetime: '' });
const form = (time, camps, extra = {}) => ({ formCodigo: 'VITAL_SIGNS', deleted: false, archived: false, createDateTime: '',
  metaCampList: [camp('SIGNS_FechaHora', time), ...camps], ...extra });
const NOW = new Date('2026-11-28T17:00:00Z'); // 12:00 on Rapa Nui.

const vitals = clinical.vitalsFromForms([
  form('28-11-2026 08:15', [camp('global_PresArtSent', '118/72'), camp('global_Pulso', '78'), camp('exa_Fisic_G_SaturacionO2', '96')]),
  form('28-11-2026 11:40', [camp('global_PASSent', '130'), camp('global_PADSent', '80'), camp('global_Pulso', '92'), camp('global_TempAxilar', '37,9')]),
  form('27-11-2026 20:00', [camp('global_Pulso', '70')]),
  form('28-11-2026 12:30', [camp('global_Pulso', '99')], { deleted: true }),
  { formCodigo: 'BRADEN', metaCampList: [camp('global_Pulso', '1')] },
]);
const ids = { Ceftriaxona: 101, Paracetamol: 102, Metronidazol: 103 };
const drug = (name, start, extra = {}) => ({ virtualMedicalProductId: ids[name], virtualMedicalProductName: name, posology: '', dose: '2',
  unitShortName: 'g', administrationRoute: 'EV', isAntimic: false, startDateTime: start, suspended: false, finalized: false, deleted: false,
  archived: false, ...extra });
const medications = clinical.medicationsFrom([
  drug('Ceftriaxona', '2026-11-25T10:00:00-05:00', { isAntimic: true, posology: '2 g cada 24 horas EV' }),
  drug('Ceftriaxona', '2026-11-28T09:00:00-05:00', { isAntimic: true, posology: '2 g cada 24 horas EV', finalized: true }),
  drug('Paracetamol', '2026-11-28T08:00:00-05:00'),
  drug('Metronidazol', '2026-11-20T10:00:00-05:00', { isAntimic: true, suspended: true }),
]);
const diagnoses = clinical.diagnosesFrom([
  { name: 'Hipertensión esencial', internalCode: 'I10', isPrincipal: false, deleted: false, archived: false },
  { name: 'Neumonía adquirida en la comunidad', internalCode: 'J18.9', isPrincipal: true, deleted: false, archived: false },
  { name: 'Diagnóstico borrado', internalCode: 'Z00', isPrincipal: false, deleted: true },
]);
const fill = (body, options = {}) => model.fill(body, clinical.resolver({ data: { vitals, medications, diagnoses }, now: NOW, ...options })).text;

describe('plantillas de enfermería: campos clínicos', () => {
  it('lee cada toma con la hora que escribió el enfermero, la más reciente primero, sin borradas ni otros formularios', () => {
    expect(vitals.map(row => [row.date, row.time])).toEqual([['28-11-2026', '11:40'], ['28-11-2026', '08:15'], ['27-11-2026', '20:00']]);
    expect(vitals[0]).toMatchObject({ PA: '130/80', FC: '92', T: '37,9' });
  });

  it('los signos salen de la última toma, de la elegida al insertar o de la más cercana a una hora', () => {
    expect(fill('PA {PA}, FC {FC} ({hora-signos})')).toBe('PA 130/80, FC 92 (11:40)');
    expect(fill('PA {PA}, FC {FC} ({hora-signos})', { chosen: vitals[1].order })).toBe('PA 118/72, FC 78 (08:15)');
    expect(fill('Mañana: PA {PA@08:00}, SatO2 {SatO2@8}')).toBe('Mañana: PA 118/72, SatO2 96');
    // No measurement within two hours of that time today: the field stays for the nurse.
    expect(fill('Noche: FC {FC@22:00}')).toBe('Noche: FC {FC@22:00}');
    expect(fill('{signos}')).toBe('PA 130/80 · FC 92 · T° 37,9');
  });

  it('cuenta los días de cada fármaco desde su primera indicación, en el calendario de Rapa Nui', () => {
    expect(clinical.daysOn('25-11-2026', '28-11-2026')).toBe(4);
    expect(clinical.daysOn('28-11-2026', '28-11-2026')).toBe(1);
    expect(fill('{ATB}')).toBe('Ceftriaxona 2 g cada 24 horas EV (día 4)');
    expect(fill('Día {dias-atb} de ATB')).toBe('Día 4 de ATB');
    expect(fill('{farmaco:ceftriaxona} / día {dias:ceftri}')).toBe('Ceftriaxona 2 g cada 24 horas EV (día 4) / día 4');
    expect(fill('{farmacos}')).toBe('Ceftriaxona 2 g cada 24 horas EV (día 4); Paracetamol 2 g EV (día 1)');
    // A suspended drug is not active; an unknown one stays for the nurse.
    expect(fill('{farmaco:metronidazol}')).toBe('{farmaco:metronidazol}');
    expect(model.fill('{ATB}', clinical.resolver({ data: { medications: [] }, now: NOW })).text).toBe('sin antimicrobianos activos');
    // Without the drugs' answer there is no «sin antimicrobianos»: the field stays.
    expect(model.fill('{ATB}', clinical.resolver({ data: {}, now: NOW })).text).toBe('{ATB}');
  });

  it('el diagnóstico principal con su CIE-10, y todos', () => {
    expect(fill('{diagnostico} · {cie10} · {diagnostico-cie10}')).toBe('Neumonía adquirida en la comunidad · J18.9 · Neumonía adquirida en la comunidad (J18.9)');
    expect(fill('{diagnosticos}')).toBe('Neumonía adquirida en la comunidad (J18.9); Hipertensión esencial (I10)');
  });

  it('un valor que el enfermero cambió para este paciente manda sobre el de la ficha', () => {
    const overrides = { 'diagnostico-cie10': 'NAC grave en tratamiento', 'dias:ceftriaxona': '6' };
    expect(fill('{diagnostico-cie10}; día {dias:ceftriaxona}; {cie10}', { overrides })).toBe('NAC grave en tratamiento; día 6; J18.9');
  });

  it('los campos propios del enfermero se escriben donde van, y pueden llevar campos de la ficha', () => {
    const own = clinical.ownFields([{ title: '{firma}', body: 'EU Ana Ejemplo · {hora}' }, { title: 'Ingreso', body: 'x' }]);
    expect([...own.keys()]).toEqual(['firma']);
    expect(fill(clinical.expandOwn('Evaluada. {firma}', own))).toBe('Evaluada. EU Ana Ejemplo · 12:00');
  });

  it('pregunta la hora solo si la plantilla lee signos sin decir de cuándo', () => {
    expect(clinical.asksForTime('PA {PA}')).toBe(true);
    expect(clinical.asksForTime('PA {PA@08:00}')).toBe(false);
    expect(clinical.asksForTime('{diagnostico}')).toBe(false);
  });

  it('una hora sin desfase no es un instante: no se adivina la zona', () => {
    expect(clinical.wall('28-11-2026 8:15:00')).toBeNull();
    expect(clinical.wall('28-11-2026 8:15:00 -03:00')).toMatchObject({ date: '28-11-2026', time: '06:15' });
  });
});
