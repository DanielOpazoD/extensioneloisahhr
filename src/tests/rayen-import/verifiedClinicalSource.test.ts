// @vitest-environment node
import { describe, expect, it } from 'vitest';
import '../../../extension/fichamedico/fichamedico-clinical-source.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';

const source = Reflect.get(globalThis, 'HhrClinicalSource');
const { project } = Reflect.get(globalThis, 'HhrFichaMedicoHistoryReadModel');
const vital = { LABEL: 'FC', VALUE: '72' };
const scale = { FORM_NAME: 'Braden', VALUE: '17' };
const event = { vitalSignObsResume: [vital], evaluationInstrumentsResume: [scale] };
const history = (data: unknown) => source.history({ status: 200, data }, '1', project);

describe('API HHR-ELOISA · source before projection', () => {
  it('preserves valid history exactly, including empty results', () => {
    expect(history([])).toEqual(project([]));
    expect(history([event])).toEqual(project([event]));
  });
  it('refuses an unknown shape or an explicitly different episode', () => {
    for (const data of [null, {}, [[]], [{}], [null], [{ ...event, encounterId: 2 }]]) {
      expect(history(data)).toMatchObject({ errorCode: 'invalid_response' });
    }
  });
  it('keeps only independent data for inspection and refuses staffing', () => {
    for (const row of [null, [], { LABEL: 'FC' }, { VALUE: '72' }, { ...vital, VALUE: {} }]) {
      const result = history([{ ...event, vitalSignObsResume: [vital, row] }]);
      expect(result).toMatchObject({ errorCode: 'invalid_response', intactSeries: 'events',
        events: project([event]).events, vitalEvents: [] });
      expect(result).not.toHaveProperty('nursingActivity');
    }
    expect(history([{ ...event, evaluationInstrumentsResume: [null] }]))
      .toMatchObject({ intactSeries: 'vitalEvents', events: [], vitalEvents: project([event]).vitalEvents });
    expect(history([{ ...event, shiftChangeResume: [null] }])).toMatchObject({ errorCode: 'invalid_response' });
    expect(history([{ vitalSignObsResume: [null], evaluationInstrumentsResume: [null] }]))
      .not.toHaveProperty('intactSeries');
  });
});
