// @vitest-environment node
import { expect, it } from 'vitest';
import { checkBindings } from '../../../scripts/eager-dependencies.mjs';

it('rechaza dependencias de arranque ausentes o tardías y admite lecturas diferidas', () => {
  const view = ['vista.js', [
    '  const { tabIds } = globalThis.HhrMap;',
    '  const model = root.HhrModel;',
    '  const optional = root.HhrLazy?.create();',
    '  const later = () => root.HhrLazy.create();',
  ].join('\n')];
  const providers = new Map([['HhrMap', ['map.js']], ['HhrModel', ['model.js']]]);
  const map = ['map.js', ''], model = ['model.js', ''];
  expect(checkBindings(new Map([view, map]), providers)).toHaveLength(2);
  expect(checkBindings(new Map([map, model, view]), providers)).toEqual([]);
  expect(checkBindings(new Map([map, view, model]), providers)).toHaveLength(1);
});
