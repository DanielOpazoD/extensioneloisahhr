// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import '../../../extension/centro/hhr-center-modules-styles.js';
import '../../../extension/centro/hhr-center-styles.js';
import '../../../extension/centro/hhr-center-workspace-styles.js';
import '../../../extension/centro/hhr-lab-request-styles.js';
import '../../../extension/centro/hhr-prescription-center.js';
import '../../../extension/centro/hhr-hospitalized-documents-center.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-center-primitives.js';

describe('Centro HHR style owner', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  // The page notices have one owner, which needs no bundle (DEC-129): the window's sheet no longer carries a copy.
  it('installs notice styles once with the established scoped host', () => {
    expect(Object.keys(globalThis.HhrCenterStyles)).toEqual(['ensureCenterStyles']);
    globalThis.HhrCenterPrimitives.ensureNoticeStyles(document);
    globalThis.HhrCenterPrimitives.ensureNoticeStyles(document);

    const styles = document.querySelectorAll('#hhr-clinical-page-notice-styles');
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toContain('#hhr-clinical-page-notices .hhr-page-notice');
  });

  it('installs center styles once and obtains design tokens from HhrUI', () => {
    const tokenRule = (selector: string) => `${selector} { --hhr-test-token: #15978b; }`;

    globalThis.HhrCenterStyles.ensureCenterStyles(document, { tokenRule });
    globalThis.HhrCenterStyles.ensureCenterStyles(document, { tokenRule });

    const styles = document.querySelectorAll('#hhr-prescription-print-styles');
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toContain(
      '#hhr-prescription-print-modal { --hhr-test-token: #15978b; }'
    );
    expect(styles[0].textContent).toContain('#hhr-prescription-print-modal .hhr-center-dialog');
  });

  it('keeps the floating operations bar above MUI AppBar (1100) and behind MUI Drawer (1200) (DEC-073)', () => {
    const match = globalThis.HhrUI.barCss.match(/:host\s*\{[^}]*z-index\s*:\s*(\d+)/);
    const zIndex = match ? Number(match[1]) : NaN;
    expect(zIndex).toBeGreaterThan(1100);
    expect(zIndex).toBeLessThan(1200);
  });

  it('re-exports tokens, icons, tokenRule and barCss cleanly from centro/hhr-ui-styles.js (DEC-098)', () => {
    expect(Object.isFrozen(globalThis.HhrUiStyles)).toBe(true);
    expect(globalThis.HhrUI.tokens).toBe(globalThis.HhrUiStyles.tokens);
    expect(globalThis.HhrUI.icons).toBe(globalThis.HhrUiStyles.icons);
    expect(globalThis.HhrUI.tokenRule).toBe(globalThis.HhrUiStyles.tokenRule);
    expect(globalThis.HhrUI.barCss).toBe(globalThis.HhrUiStyles.barCss);
  });

  it('aligns Centro HHR modal and workspace styles with the clinical ficha palette and uniform floating layout (DEC-105, DEC-212)', () => {
    globalThis.HhrCenterStyles.ensureCenterStyles(document, globalThis.HhrUI);
    const centerCss = document.getElementById('hhr-prescription-print-styles')?.textContent || '';
    // The names the window reads are the roles of the ficha (DEC-124, DEC-129); it no longer writes them again by hand.
    expect(centerCss).toContain('--hhr-teal-500: var(--hhr-ficha-action, #285f59);');
    expect(centerCss).toContain('--hhr-line-200: var(--hhr-ficha-line, #dce5e2);');
    expect(centerCss).toContain('.hhr-rx-action-primary');
    expect(centerCss).not.toContain('[data-active-module="home"] .hhr-center-dialog');

    const workspaceCss = globalThis.HhrCenterWorkspaceStyles.css;
    expect(workspaceCss).not.toContain('.hhr-window-sep');
    expect(workspaceCss).not.toContain('.hhr-view-options');
    expect(workspaceCss).not.toContain('[data-panel-mode="docked"]');
    expect(workspaceCss).toContain('linear-gradient(90deg, var(--hhr-ficha-rail, #f7f9f8)');
  });

  it('unifies Recipes, Lab and Imaging controls into Antigravity pill style and avoids duplicated Recetas heading (DEC-107, DEC-213)', () => {
    globalThis.HhrCenterStyles.ensureCenterStyles(document, globalThis.HhrUI);
    const centerCss = document.getElementById('hhr-prescription-print-styles')?.textContent || '';
    expect(centerCss).toContain('border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);');
    expect(centerCss).toContain('border-radius: var(--hhr-ficha-radius-pill, 999px); background: var(--hhr-ficha-band, #f2f6f4);');
    expect(centerCss).toContain('.hhr-imaging-tool-group');
    expect(centerCss).not.toContain('.hhr-home-grid');

    const labCss = globalThis.HhrLabRequestStyles.css;
    expect(labCss).toContain('.hhr-source-group');
    expect(labCss).toContain('border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius);');

    const root = document.createElement('div');
    root.innerHTML = '<main class="hhr-center-main"></main>';
    root.__hhrDismiss = () => {};
    document.body.append(root);

    const commonDeps = {
      helper: {},
      runtimeMessages: { PRESCRIPTION_OPTIONS_REQUEST: 'REQ', HOSPITALIZED_INDICATIONS_REQUEST: 'IND' },
      currentRouteEncounterId: () => '',
      prepareCenterModalRoot: () => root,
      runClinicalTransition: (_root: Element, fn: () => void) => fn(),
      normalizedText: (value: unknown) => String(value || ''),
      sendMessage: () => new Promise(() => {}),
      setLiveRegion: () => {},
      attachPatientListFilter: () => {},
      openHospitalizedDocuments: () => {},
      openPrescriptionCenter: () => {},
    };

    globalThis.HhrPrescriptionCenterRuntime.create(commonDeps).open('');
    expect(root.querySelector('#hhr-rx-title')?.textContent).toBe('Documentos');
    expect(
      [...root.querySelectorAll('.hhr-rx-module-tabs .hhr-rx-tab')].map(el => el.textContent)
    ).toEqual(['Recetas', 'Indicaciones']);

    globalThis.HhrHospitalizedDocumentsCenterRuntime.create(commonDeps).open('indications', '');
    expect(root.querySelector('#hhr-rx-title')?.textContent).toBe('Documentos');
  });

  it('modularizes Lab/Connections/Imaging CSS and aligns HhrUiStyles tokens with the ficha dialect (DEC-108)', () => {
    expect(Object.isFrozen(globalThis.HhrCenterModulesStyles)).toBe(true);
    globalThis.HhrCenterStyles.ensureCenterStyles(document, globalThis.HhrUI);
    const centerCss = document.getElementById('hhr-prescription-print-styles')?.textContent || '';
    expect(centerCss).toContain('.hhr-connection-details');
    expect(centerCss).toContain('.hhr-admin-drift');
    expect(centerCss).toContain('.hhr-imaging-fit');
    expect(centerCss).toContain('.hhr-lab-comparison');

    // The names of DEC-108 now read the roles of the ficha (DEC-124); the amber of a degraded state is its flag.
    expect(globalThis.HhrUiStyles.tokens.teal500).toBe('var(--hhr-ficha-action, #285f59)');
    expect(globalThis.HhrUiStyles.tokens.teal050).toBe('var(--hhr-ficha-action-hover, #e8f2ef)');
    expect(globalThis.HhrUiStyles.tokens.line200).toBe('var(--hhr-ficha-line, #dce5e2)');
    expect(globalThis.HhrUiStyles.tokens.amber600).toBe('var(--hhr-ficha-flag, #b5793f)');
  });
});

declare global {
  var HhrCenterModulesStyles: {
    css: string;
  };
  var HhrCenterWorkspaceStyles: {
    css: string;
  };
  var HhrLabRequestStyles: {
    css: string;
  };
  var HhrPrescriptionCenterRuntime: {
    create: (deps: Record<string, unknown>) => { open: (...args: unknown[]) => void };
  };
  var HhrHospitalizedDocumentsCenterRuntime: {
    create: (deps: Record<string, unknown>) => { open: (...args: unknown[]) => void };
  };
  var HhrUiStyles: {
    tokens: Record<string, string>;
    icons: Record<string, string>;
    tokenRule: (selector: string) => string;
    barCss: string;
  };
  var HhrUI: {
    tokens: Record<string, string>;
    icons: Record<string, string>;
    tokenRule: (selector: string) => string;
    barCss: string;
  };
  var HhrCenterPrimitives: {
    ensureNoticeStyles: (document: Document) => void;
  };
  var HhrCenterStyles: {
    ensureCenterStyles: (
      document: Document,
      ui: { tokenRule: (selector: string) => string }
    ) => void;
  };
}
