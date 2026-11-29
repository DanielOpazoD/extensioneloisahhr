// Nursing templates: their shape, their search, the fields filled from the ficha and their form in Firestore.
import { describe, expect, it } from 'vitest';
import '../../../extension/plantillas/nurse-templates-model.js';

const model = globalThis.HhrNurseTemplatesModel;
const at = '2026-11-28T12:00:00.000Z';
const item = (id, title, body, updatedAt = at) => ({ id, title, body, updatedAt, createdAt: updatedAt });

describe('plantillas de enfermería: modelo', () => {
  it('guarda solo una plantilla con nombre, texto e identificador válidos', () => {
    expect(model.normalize({ id: 'abcDEF123', title: '  Ingreso   de turno ', body: 'Paciente {PA}\r\nSin novedades  \n\n' }))
      .toMatchObject({ id: 'abcDEF123', title: 'Ingreso de turno', body: 'Paciente {PA}\nSin novedades' });
    expect(model.normalize({ id: 'abcDEF123', title: '', body: 'x' })).toBeNull();
    expect(model.normalize({ id: 'abcDEF123', title: 'Vacía', body: '   ' })).toBeNull();
    expect(model.normalize({ id: '../otro', title: 'Ruta', body: 'x' })).toBeNull();
    expect(model.normalize({ id: 'abcDEF123', title: 'Larga', body: 'x'.repeat(model.LIMITS.body + 1) })).toBeNull();
    expect(model.newId({ getRandomValues: bytes => bytes.fill(1) })).toMatch(/^[A-Za-z0-9_-]{20}$/);
  });

  it('busca primero por el comienzo del nombre, sin tildes, y luego en el texto', () => {
    const items = [item('aaaaaaaa1', 'Valoración de ingreso', 'Ingresa paciente'), item('aaaaaaaa2', 'Curación', 'Se realiza curación de herida'),
      item('aaaaaaaa3', 'Ingreso nocturno', 'Paciente tranquilo')];
    expect(model.search(items, 'ingreso').map(entry => entry.id)).toEqual(['aaaaaaaa3', 'aaaaaaaa1']);
    expect(model.search(items, 'curacion').map(entry => entry.id)).toEqual(['aaaaaaaa2']);
    expect(model.search(items, 'herida').map(entry => entry.id)).toEqual(['aaaaaaaa2']);
    expect(model.search(items, 'nada')).toEqual([]);
    // Without a query, the most used first.
    expect(model.search(items, '', { aaaaaaaa2: { count: 5 } })[0].id).toBe('aaaaaaaa2');
  });

  it('rellena los campos conocidos y deja seleccionables los que la ficha no muestra', () => {
    const { text, pending } = model.fill('PA {PA}, FC {fc}. Dolor {EVA}. {fecha} {hora}', { PA: '118/72', FC: '78', fecha: '28-11-2026', hora: '09:15' });
    expect(text).toBe('PA 118/72, FC 78. Dolor {EVA}. 28-11-2026 09:15');
    expect(pending).toEqual([{ start: text.indexOf('{EVA}'), end: text.indexOf('{EVA}') + 5 }]);
    expect(text.slice(pending[0].start, pending[0].end)).toBe('{EVA}');
    expect(model.fill('Sin campos', {}).text).toBe('Sin campos');
  });

  it('la fecha y la hora son las de Rapa Nui', () => {
    // 28-11-2026 02:30 UTC is still 27-11 at 21:30 on Easter Island (UTC−5 in summer).
    expect(model.clock(new Date('2026-11-28T02:30:00Z'))).toEqual({ fecha: '27-11-2026', hora: '21:30' });
  });

  it('se lee igual que se escribe en Firestore', () => {
    const original = item('abcDEF1234', 'Alta', 'Se entrega epicrisis.\nEducación al alta.');
    const doc = { name: 'projects/p/databases/(default)/documents/nurse_templates/u/items/abcDEF1234', ...model.toFirestore(original) };
    expect(model.fromFirestore(doc)).toEqual(original);
  });
});
