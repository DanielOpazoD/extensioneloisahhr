import { describe, expect, it } from 'vitest';
import { shouldRunVisualCaptures } from '../../../scripts/ci-captures-scope.mjs';

describe('ci-captures-scope', () => {
  it('always runs visual captures on push to main and non-PR events', () => {
    expect(shouldRunVisualCaptures({ eventName: 'push', changedFiles: ['docs/arquitectura.md'] })).toEqual({
      run: true,
      reason: 'non-pr-event',
      matched: [],
    });
    expect(shouldRunVisualCaptures({ eventName: 'workflow_dispatch', changedFiles: [] }).run).toBe(true);
  });

  it('fails closed when git diff fails or returns empty on a pull request', () => {
    expect(shouldRunVisualCaptures({ eventName: 'pull_request', changedFiles: [], diffFailed: true }).run).toBe(true);
    expect(shouldRunVisualCaptures({ eventName: 'pull_request', changedFiles: [] }).run).toBe(true);
  });

  it('skips visual captures for PRs touching only tests, docs, or non-UI modules', () => {
    const decision = shouldRunVisualCaptures({
      eventName: 'pull_request',
      changedFiles: [
        'src/tests/rayen-import/codeRabbitHardeningExtension.test.ts',
        'scripts/source-tests-baseline.json',
        'docs/arquitectura.md',
        'CHANGELOG.md',
        'extension/urgencia/urgency-dau-login.js',
        'extension/syslab/lab-result-parser.js',
        'extension/estado/extension-diagnostic-snapshot.js',
      ],
    });
    expect(decision).toEqual({
      run: false,
      reason: 'no-ui-files-changed',
      matched: [],
    });
  });

  it('runs visual captures whenever UI, manifest, capture scripts, or CI workflow change', () => {
    const cases = [
      'extension/ficha/hhr-ficha-themes.css',
      'extension/listas/hhr-nursing-worklist.css',
      'extension/centro/hhr-operations-bar-runtime.js',
      'extension/clinico/clinical-checklist-dialog.js',
      'extension/plantillas/hhr-nurse-templates-picker.js',
      'extension/entrega-enfermeria/nursing-handoff-dialog.js',
      'extension/contratos/center-bundle-contract.js',
      'extension/manifest.json',
      'scripts/capture-summary.mjs',
      'scripts/ficha-capture-harness.mjs',
      'scripts/fixtures/summary.html',
      '.github/workflows/ci.yml',
      'package-lock.json',
    ];
    for (const file of cases) {
      const decision = shouldRunVisualCaptures({ eventName: 'pull_request', changedFiles: ['docs/arquitectura.md', file] });
      expect(decision.run, file).toBe(true);
      expect(decision.matched).toEqual([file]);
    }
  });
});
