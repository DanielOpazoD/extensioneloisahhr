import { describe, expect, it, vi } from 'vitest';
import '../../../extension/clinico/clinical-assessment-clock.js';
import '../../../extension/clinico/clinical-checklist-note-format.js';
import '../../../extension/clinico/clinical-checklist-braden-templates.js';
import '../../../extension/clinico/clinical-checklist-braden.js';
import '../../../extension/clinico/clinical-braden-notes.js';
import '../../../extension/clinico/clinical-checklist-falls.js';
import '../../../extension/clinico/clinical-scale-history.js';
import '../../../extension/ficha/hhr-ficha-evolution-reader.js';

const { parse } = globalThis.HhrClinicalBradenNotes;
const { buildDraftEvolutionText } = globalThis.HhrChecklistBraden;
const { readable } = globalThis.HhrFichaEvolutionReader;

function note(index, points, fecha, piel = '') {
  const template = globalThis.HhrBradenTemplates[index];
  const dimensions = template.fields.filter(field => field.type === 'choice');
  const answers = { fecha, piel };
  let remaining = points - dimensions.length;
  for (const field of dimensions) {
    const option = Math.min(field.options.length - 1, remaining);
    answers[field.id] = field.options[option].label;
    remaining -= option;
  }
  return buildDraftEvolutionText(template, answers);
}
const datedWithTime = (text, time) => text.replace(/(\nFecha: [^\n]+)\n/, `$1\nHora: ${time}\n`);

describe('Scores de las evoluciones Braden', () => {
  it.each([
    [0, 'Braden adulto', 12, 23, 'Alto', '2026-11-28'],
    [0, 'Braden adulto', 15, 23, 'Moderado', '2026-11-30'],
    [0, 'Braden adulto', 16, 23, 'Bajo', '2026-12-04'],
    [1, 'Braden Q', 16, 28, 'Alto', '2026-11-28'],
    [1, 'Braden Q', 21, 28, 'Moderado', '2026-11-30'],
    [1, 'Braden Q', 22, 28, 'Bajo', '2026-12-04'],
  ])('lee %s %s y usa la fecha de valoración para %s puntos', (index, scale, points, maximum, risk, nextDay) => {
    const text = note(index, points, '2026-11-27');
    expect(parse(text, { day: '30-11-2026', time: '12:00' })).toEqual({
      scale, points, maximum, risk, valuation: { date: '2026-11-27', time: '' },
      nextDate: nextDay,
    });
  });

  it('combina los cuatro títulos con registros históricos en la misma evolución (DEC-172)', () => {
    const { partition } = globalThis.HhrScaleHistory;
    const { templates, buildEvolutionText } = globalThis.HhrChecklistFalls;
    const fecha = '2026-11-27';
    const forms = [
      [note(0, 12, fecha), '#Escala-Braden-adulto'],
      [note(1, 16, fecha), '#Escala-Braden-Q'],
      [buildEvolutionText(templates[0], { fecha, edad:'sin-puntos', factores:['ninguno'], farmacos:['ninguno'] }), '#Escala-Caídas-en-adultos'],
      [buildEvolutionText(templates[1], { fecha, edad:'escolar', caidas:'no', antecedentes:['ninguno'], conciencia:'no' }), '#Escala-Caídas-pediátricas'],
    ];
    for (const [text, old] of forms) {
      const title = text.split('\n')[0];
      expect(title).toMatch(/^Escala riesgo de /);
      const prior = text.replace(title, old);
      const formatted = text.replaceAll(' ', '&nbsp; ').normalize('NFD');
      const { scores } = partition([{ note: ['Evolución', prior, formatted].join('<br>') }]);
      expect(scores).toHaveLength(2);
      expect(scores[0]).toEqual(scores[1]);
      expect(partition([{ note: title }, { note: 'Se revisó ' + text }]).evolutions).toHaveLength(2);
    }
  });

  it('lee la nota formateada por el editor y conserva los caracteres clínicos', () => {
    const original = note(1, 7, '2026-11-27', 'Control de prueba\nPAM <65 durante la simulación.');
    const formatted = original.split('\n').map(line => '<p>' + line.replaceAll('<', '&lt;') + '</p>').join('\r\n');
    expect(parse(readable(formatted))).toMatchObject({ scale: 'Braden Q', points: 7, risk: 'Alto' });
  });

  it('exige el formato de la nota dedicada y rechaza valoraciones inconsistentes', () => {
    const valid = note(0, 6, '2026-11-27');
    for (const invalid of [
      'Evolución clínica\n' + valid,
      valid.replace('(Braden)', '(Braden) v1'),
      valid.replace('27-11-2026', '30-02-2026'),
      datedWithTime(valid, '24:00'),
      valid.replace('F 1', 'F 4'),
      valid.replace('· F 1', ''),
      valid.replace('Puntaje: 6 / 23', 'Puntaje: 7 / 23'),
      valid.replace('según escala: Alto', 'según escala: Moderado'),
      valid + '\nEvolución narrativa de la simulación.',
      valid.split('\n').slice(0, 5).join('\n'),
    ]) expect(parse(invalid)).toBeNull();
  });

  it('sigue leyendo Braden con el encabezado anterior y su fecha con evaluador', () => {
    const previous = [
      '#EscalaBraden', 'Braden adulto', '2026-11-27 16:00 · Evaluador de prueba',
      'Subpuntajes: PS 1 · H 1 · A 1 · M 1 · N 1 · F 1',
      'PS · Percepción sensorial: 1 · Completamente limitada',
      'H · Humedad: 1 · Constantemente húmeda', 'A · Actividad: 1 · Postrado en cama',
      'M · Movilidad: 1 · Completamente inmóvil', 'N · Nutrición: 1 · Muy deficiente',
      'F · Fricción y cizalla: 1 · Problema',
      'Puntaje: 6 / 23', 'Riesgo de LPP según escala: Alto (alto)',
      'Reevaluar: Cada 24 h (o antes ante cambios en la condición clínica).',
      'Cuidados planeados según riesgo:', '• Cuidados de prueba.',
    ].join('\n');
    expect(parse(previous)).toEqual({
      scale: 'Braden adulto', valuation: { date: '2026-11-27', time: '16:00' },
      points: 6, maximum: 23, risk: 'Alto', nextDate: '2026-11-28',
    });
  });

  it('reconstruye las notas tachadas y archivadas sin agendar otra valoración', () => {
    const text = note(1, 22, '2026-11-27');
    expect(parse(text, { crossedOut: true })).toMatchObject({ risk: 'Bajo', nextDate: null });
    expect(parse(text, { archived: true })).toMatchObject({ risk: 'Bajo', nextDate: null });
  });

  it('calcula el día de la próxima valoración incluso durante un cambio de hora en Rapa Nui', () => {
    const text = note(0, 6, '2026-09-05');
    for (const time of ['00:15', '20:30', '23:45']) {
      expect(parse(datedWithTime(text, time))).toMatchObject({ valuation: { time }, nextDate: '2026-09-06' });
    }
    expect(parse(note(0, 14, '2026-04-04')).nextDate).toBe('2026-04-07');
    expect(parse(note(1, 7, '2026-04-04')).nextDate).toBe('2026-04-05');
    expect(parse(note(1, 22, '2026-08-29')).nextDate).toBe('2026-09-05');
  });
});

it('comparte el plazo local, respeta los cambios de escala y nunca entrega el texto al listado', () => {
  vi.useFakeTimers();
  try {
    const {summary, current, partition} = globalThis.HhrScaleHistory;
    const patient = {birthDate:'2011-11-28'};
    const notes = [
      {note:note(0, 18, '2026-11-28'),crossedOut:true},
      {note:note(0, 17, '2026-11-28'),archived:true},
      {note:note(0, 12, '2026-11-28', 'Detalle reservado'),author:'Autor de prueba'},
      {note:note(1, 20, '2026-11-27')},
    ];
    vi.setSystemTime(new Date('2026-11-28T04:59:00Z'));
    expect(summary(notes,patient).braden.date).toBe('2026-11-27');
    vi.setSystemTime(new Date('2026-11-28T05:01:00Z'));
    const checked = summary(notes,patient);
    expect(checked.braden).toEqual({status:'current', date:'2026-11-28', next:'2026-11-29'});
    expect(JSON.stringify(checked)).not.toMatch(/reservado|Autor|Puntaje/);
    expect(current(partition(notes).scores,globalThis.HhrBradenTemplates[0].id,checked.date)).toHaveLength(1);
    expect(summary([], {birthDate:'2026-10-30'}).braden.status).toBe('na');
    expect(summary([], {birthDate:'2026-10-29'}).braden.status).toBe('empty');
    vi.setSystemTime(new Date('2026-11-29T05:01:00Z'));
    expect(summary(notes,patient).braden.status).toBe('due');
    expect(summary(notes,{}).braden.status).toBe('unknown');
  } finally { vi.useRealTimers(); }
});
