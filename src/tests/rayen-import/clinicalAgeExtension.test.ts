// @vitest-environment node
import vm from 'node:vm';

import { describe, expect, it } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';

type BuildClinicalAge = (birthDate: string, referenceDate: Date) => string;

const loadBuildClinicalAge = (): BuildClinicalAge => {
  const source = readExtensionAsset('clinico/clinical-score-write-runtime.js');
  const context = vm.createContext({});
  vm.runInContext(source, context, { filename: 'clinico/clinical-score-write-runtime.js' });
  return (
    context as unknown as {
      HhrClinicalScoreWriteRuntime: { buildClinicalAge: BuildClinicalAge };
    }
  ).HhrClinicalScoreWriteRuntime.buildClinicalAge;
};

describe('extension clinical age encoding', () => {
  const buildClinicalAge = loadBuildClinicalAge();

  it('keeps calendar-age components non-negative across a short month', () => {
    const age = buildClinicalAge('2025-01-31', new Date(2025, 2, 1, 0, 0, 0));

    expect(age).toBe('0010100');
    expect(age).toMatch(/^\d+$/);
    expect(age).not.toContain('-');
  });

  it('rejects future and malformed birth dates', () => {
    const reference = new Date(2025, 2, 1, 0, 0, 0);

    expect(buildClinicalAge('2026-01-01', reference)).toBe('');
    expect(buildClinicalAge('fecha inválida', reference)).toBe('');
    expect(buildClinicalAge('2025-02-31', reference)).toBe('');
  });
});
