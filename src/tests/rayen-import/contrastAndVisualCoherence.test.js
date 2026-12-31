// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';
import '../../../extension/centro/hhr-center-modules-styles.js';
import '../../../extension/centro/hhr-center-styles.js';
import '../../../extension/centro/hhr-center-workspace-styles.js';
import '../../../extension/centro/hhr-lab-request-styles.js';
import '../../../extension/plantillas/hhr-nurse-templates-styles.js';

// DEC-156 (docs/decisiones.md)
describe('contraste WCAG AA y coherencia visual unificada (DEC-156)', () => {
  afterEach(() => {
    document.getElementById('hhr-clinical-operations-bar')?.remove();
    document.getElementById('hhr-center-workspace-styles')?.remove();
    document.getElementById('hhr-prescription-print-styles')?.remove();
  });

  it('usa el ícono de resultados (gráfico) en «Resultados de laboratorio» de Inicio', () => {
    const runtime = globalThis.HhrOperationsBarRuntime.create({
      ui: globalThis.HhrUI,
      uiLifecycle: { takeBar: id => document.getElementById(id), markBar: () => {} },
      chromeApi: { runtime: { getURL: () => '' }, storage: { local: { get: (_k, done) => done({}), set: () => {} } } },
      runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
      sendMessage: async () => ({}),
      openCenterModule: () => {},
      refreshOperationsConnectionBadge: async () => {},
    });
    const modal = document.createElement('div');
    modal.innerHTML = '<main class="hhr-center-main"></main>';
    runtime.renderHomeCenter(modal, '101');
    const resultsIcon = modal.querySelector('[data-module="lab"][data-flow="results"] svg')?.outerHTML || '';
    const labIcon = modal.querySelector('[data-module="lab"][data-flow="request"] svg')?.outerHTML || '';
    expect(resultsIcon).toContain('M8 13h2l2-4 2 6 1-2h1');
    expect(resultsIcon).not.toBe(labIcon);
  });

  it('elimina sobrescrituras de cascada en hhr-center-workspace-styles y sombras navy legadas', () => {
    const css = globalThis.HhrCenterWorkspaceStyles.css;
    expect(css).not.toMatch(/\.hhr-rx-subtitle\b/);
    expect(css).not.toMatch(/\.hhr-rx-meta\b/);
    expect(css).not.toMatch(/\.hhr-center-action\s*\{\s*font-size:\s*12px/);
    expect(css).not.toMatch(/#102a43/i);
    expect(css).not.toMatch(/rgba\(\s*16\s*,\s*42\s*,\s*67/i);
    expect(css).not.toMatch(/border-radius:\s*12px/);
  });

  it('corrige contraste/tamaño en laboratorio y aplica tabular-nums a tablas numéricas', () => {
    const css = globalThis.HhrCenterModulesStyles.css;
    expect(css).not.toMatch(/font-size:\s*(?:8\.5|9)px/);
    expect(css).not.toMatch(/#7b8784/i);
    expect(css).toMatch(/\.hhr-lab-ref\s*\{[^}]*var\(--hhr-ink-500\)[^}]*var\(--hhr-ficha-text-tag/);
    expect(css).toMatch(/\.hhr-lab-trend-labels\s*\{[^}]*var\(--hhr-ink-500\)[^}]*var\(--hhr-ficha-text-tag/);
    expect(css).toMatch(/\.hhr-lab-comparison\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
    expect(css).toMatch(/\.hhr-lab-value\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
    expect(css).toMatch(/\.hhr-lab-delta\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
    expect(css).toMatch(/\.hhr-lab-report table\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  });

  it('corrige contraste WCAG AA y tokeniza Plantillas de enfermería', () => {
    const styles = `${globalThis.HhrNurseTemplatesStyles.picker}\n${globalThis.HhrNurseTemplatesStyles.manager}`;
    expect(styles).not.toMatch(/#9b6a12|#6b7a76|#8a9894/i);
    expect(styles).toContain('var(--hhr-ficha-attention-ink, #7a4510)');
    expect(styles).toContain('var(--hhr-ficha-muted, #666)');
    expect(styles).toContain('var(--hhr-ficha-flag, #b5793f)');
  });
});
