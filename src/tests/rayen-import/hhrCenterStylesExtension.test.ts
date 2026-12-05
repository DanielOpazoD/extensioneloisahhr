// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import '../../../extension/centro/hhr-center-styles.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';

describe('Centro HHR style owner', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('installs notice styles once with the established scoped host', () => {
    globalThis.HhrCenterStyles.ensureNoticeStyles(document);
    globalThis.HhrCenterStyles.ensureNoticeStyles(document);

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
});

declare global {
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
  var HhrCenterStyles: {
    ensureNoticeStyles: (document: Document) => void;
    ensureCenterStyles: (
      document: Document,
      ui: { tokenRule: (selector: string) => string }
    ) => void;
  };
}
