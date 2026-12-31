// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/listas/hhr-favorite-links.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-eloisa-speed.js';
import '../../../extension/centro/hhr-eloisa-speed-panel.js';
import '../../../extension/centro/hhr-center-settings.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('Centro HHR Ajustes, Velocidad e Inicio (DEC-106)', () => {
  it('groups Ajustes into three cards with switches, horizontal Favoritos and contextual release bar', async () => {
    const root = document.createElement('div');
    root.id = 'hhr-prescription-print-modal';
    root.dataset.fichaTheme = 'compact';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.append(root);

    const sendMessage = vi.fn(async () => ({ published: '0.99.0', available: true, ahead: false }));
    vi.stubGlobal('chrome', {
      runtime: {
        getManifest: () => ({ version: '0.48.400' }),
        getURL: path => 'chrome-extension://test/' + path,
        sendMessage,
      },
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
    });
    vi.stubGlobal('HhrRayenMessageContract', {
      types: {
        EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS',
        CARE_USAGE_AUDIT_REQUEST: 'RAYEN_CARE_USAGE_AUDIT_REQUEST',
      },
    });
    vi.stubGlobal('HhrCenterPreferences', { get: () => ({ mode: 'floating', density: 'normal' }), load: async () => {} });
    vi.stubGlobal('HhrFichaThemes', { choices: () => [['compact', 'Compacto'], ['off', 'Eloísa original']], save: async () => {} });
    vi.stubGlobal('HhrNursingHandoffPreference', { get: () => false, load: async () => {}, set: async () => {} });

    const speedTiming = globalThis.HhrEloisaSpeed.watch();
    try {
      globalThis.HhrCenterSettings.render({ root, speedTiming });
      const titles = [...root.querySelectorAll('.hhr-settings-card-title')].map(node => node.textContent);
      expect(titles).toEqual(['Ficha clínica', 'Módulos clínicos', 'Ventana y barra HHR']);
      // Presentación y Densidad de Centro HHR fueron retiradas para mantener la vista uniforme predeterminada (DEC-212).
      expect(root.querySelector('[data-setting="mode"]')).toBeNull();
      expect(root.querySelector('[data-setting="density"]')).toBeNull();

      // Ajustes solo elige densidad activa; el único encendido/apagado visual vive en la barra principal (DEC-151).
      const themeSelect = root.querySelector('#hhr-setting-ficha-theme');
      expect([...themeSelect.options].map(o => o.value)).toEqual(['compact']);
      expect(themeSelect.disabled).toBe(false);

      const switches = [...root.querySelectorAll('input.hhr-switch[type="checkbox"]')];
      expect(switches).toHaveLength(3);
      switches.forEach(input => {
        expect(input.getAttribute('aria-describedby')).toBeTruthy();
        expect(root.querySelector('#' + input.getAttribute('aria-describedby'))).not.toBeNull();
      });

      const bar = root.querySelector('[data-release-bar]');
      const line = root.querySelector('[data-release-status]');
      expect(bar.querySelector('a.hhr-settings-download')?.textContent).toBe('Descargar ZIP');
      await vi.waitFor(() => expect(line.dataset.state).toBe('available'));
      expect(bar.dataset.state).toBe('available');

      const favNav = root.querySelector('.hhr-settings-grid nav.hhr-favorite-links');
      expect(favNav?.getAttribute('aria-label')).toBe('Favoritos');
      expect([...favNav.querySelectorAll('a')].map(link => link.textContent)).toEqual(['SysLab', 'MMRAD', 'Gmail']);

      const shortcutsRef = root.querySelector('.hhr-shortcuts-ref');
      expect(shortcutsRef?.getAttribute('aria-label')).toBe('Atajos de teclado');
      expect(shortcutsRef?.querySelectorAll('.hhr-shortcuts-list > div')).toHaveLength(5);
      expect(shortcutsRef?.textContent).toContain('Alt+Shift+P');
      expect(shortcutsRef?.textContent).not.toContain('Alt+Shift+A');
      expect(shortcutsRef?.textContent).toContain('Alt+Shift+L');
      expect(shortcutsRef?.textContent).toContain('Alt+Shift+R');
      expect(shortcutsRef?.textContent).toContain('Alt+Shift+M');

      // Care usage audit button + period selector sit in Ficha clínica card without adding cards or switches (DEC-147, DEC-148).
      const auditPeriod = root.querySelector('[data-care-usage-days]');
      const auditBtn = root.querySelector('[data-care-usage-export]');
      expect(auditBtn?.textContent).toBe('Exportar Excel (0-PHI)');
      expect([...auditPeriod.options].map(o => o.value)).toEqual(['30d', 'prev-month', '60d', '90d', '0d']);
      expect(auditPeriod.value).toBe('30d');
      auditPeriod.value = 'prev-month';
      auditBtn.click();
      await vi.waitFor(() => expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        type: 'RAYEN_CARE_USAGE_AUDIT_REQUEST',
        period: 'prev-month',
      }));

      // Speed tab renders inline legend and primary CTA hierarchy.
      const speedPanel = root.querySelector('[aria-labelledby="hhr-settings-speed-tab"]');
      expect(speedPanel.querySelector('.speed-head h3')?.textContent).toBe('Última hora');
      expect(speedPanel.querySelectorAll('.speed-legend-item')).toHaveLength(3);
      expect(speedPanel.querySelector('.speed-copy')?.classList.contains('hhr-center-action-primary')).toBe(true);
      expect(speedPanel.querySelector('.speed-copy-profile')?.classList.contains('hhr-center-action-primary')).toBe(false);
    } finally {
      speedTiming.stop();
    }
  });

  it('keeps release bar neutral when installed version matches latest published', async () => {
    const root = document.createElement('div');
    root.id = 'hhr-prescription-print-modal';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.append(root);

    vi.stubGlobal('chrome', {
      runtime: {
        getManifest: () => ({ version: '0.48.400' }),
        getURL: path => 'chrome-extension://test/' + path,
        sendMessage: vi.fn(async () => ({ published: '0.48.400', available: false, ahead: false })),
      },
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
    });
    vi.stubGlobal('HhrRayenMessageContract', {
      types: {
        EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS',
        CARE_USAGE_AUDIT_REQUEST: 'RAYEN_CARE_USAGE_AUDIT_REQUEST',
      },
    });
    vi.stubGlobal('HhrCenterPreferences', { get: () => ({ mode: 'floating', density: 'normal' }), load: async () => {} });
    vi.stubGlobal('HhrFichaThemes', { choices: () => [['compact', 'Compacto']], save: async () => {} });
    vi.stubGlobal('HhrNursingHandoffPreference', { get: () => false, load: async () => {}, set: async () => {} });

    const speedTiming = globalThis.HhrEloisaSpeed.watch();
    try {
      globalThis.HhrCenterSettings.render({ root, speedTiming });
      const bar = root.querySelector('[data-release-bar]');
      const line = root.querySelector('[data-release-status]');
      await vi.waitFor(() =>
        expect(line.textContent).toBe('Versión instalada: 0.48.400, la misma que la última publicada.')
      );
      expect(line.getAttribute('data-state')).toBeNull();
      expect(bar.getAttribute('data-state')).toBeNull();
    } finally {
      speedTiming.stop();
    }
  });

  it('deshabilita el selector de densidad en Ajustes cuando los cambios visuales están apagados desde la barra (DEC-151)', () => {
    const root = document.createElement('div');
    root.id = 'hhr-prescription-print-modal';
    root.dataset.fichaTheme = 'off';
    root.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.append(root);

    vi.stubGlobal('chrome', {
      runtime: {
        getManifest: () => ({ version: '0.48.445' }),
        getURL: path => 'chrome-extension://test/' + path,
        sendMessage: vi.fn(async () => ({ published: '0.48.445', available: false, ahead: false })),
      },
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
    });
    vi.stubGlobal('HhrRayenMessageContract', {
      types: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
    });
    vi.stubGlobal('HhrCenterPreferences', { get: () => ({ mode: 'floating', density: 'normal' }), load: async () => {} });
    vi.stubGlobal('HhrFichaThemes', {
      choices: () => [['off', 'Desactivado · Eloísa original'], ['compact', 'Modo 1 · Compacto'], ['balanced', 'Modo 2 · Equilibrado']],
      save: async () => {},
    });
    vi.stubGlobal('HhrNursingHandoffPreference', { get: () => false, load: async () => {}, set: async () => {} });

    const speedTiming = globalThis.HhrEloisaSpeed.watch();
    try {
      globalThis.HhrCenterSettings.render({ root, speedTiming });
      const themeSelect = root.querySelector('#hhr-setting-ficha-theme');
      const themeStatus = root.querySelector('[data-ficha-theme-status]');
      expect([...themeSelect.options].map(o => o.value)).toEqual(['compact', 'balanced']);
      expect(themeSelect.disabled).toBe(true);
      expect(themeStatus?.textContent).toContain('barra principal');
    } finally {
      speedTiming.stop();
    }
  });

  it('renders Home with 4 balanced cards and external shortcuts (DEC-211)', () => {
    const openCenterModule = vi.fn();
    const runtime = globalThis.HhrOperationsBarRuntime.create({
      ui: globalThis.HhrUI,
      uiLifecycle: { isContextInvalidated: () => false },
      runtimeMessages: {},
      sendMessage: vi.fn(),
      openCenterModule,
      refreshOperationsConnectionBadge: vi.fn(),
    });
    const modalRoot = document.createElement('div');
    modalRoot.innerHTML = '<main class="hhr-center-main"></main>';
    document.body.append(modalRoot);

    runtime.renderHomeCenter(modalRoot, '141121');

    const cards = [...modalRoot.querySelectorAll('.hhr-home-card')];
    expect(cards.map(card => card.querySelector('strong')?.textContent)).toEqual([
      'Recetas',
      'Resultados de laboratorio',
      'Solicitar laboratorio',
      'Solicitar imágenes',
    ]);
    expect(cards.map(card => card.getAttribute('aria-label'))).toEqual([
      'Recetas',
      'Resultados de laboratorio',
      'Solicitar laboratorio',
      'Solicitar imágenes',
    ]);
    expect(cards.every(card => card.querySelector('.hhr-home-card-desc')?.getAttribute('aria-hidden') === 'true')).toBe(true);

    const shortcuts = [...modalRoot.querySelectorAll('.hhr-home-shortcut')];
    expect(shortcuts.map(link => link.textContent.replace('↗', '').trim())).toEqual(['SysLab', 'MMRAD', 'Gmail']);
    expect(modalRoot.querySelector('[data-home-module="connection"]')).toBeNull();
  });

  it('binds Alt+Shift+L and Alt+Shift+R outside inputs/dialogs and ignores retired Alt+Shift+A (DEC-110, DEC-211)', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const openCenterModule = vi.fn();
    let labAvailable = true;
    const runtime = globalThis.HhrOperationsBarRuntime.create({
      ui: globalThis.HhrUI,
      uiLifecycle: { takeBar: id => document.getElementById(id), markBar: () => {} },
      chromeApi: {
        runtime: { getURL: path => 'chrome-extension://test/' + path },
        storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
      },
      runtimeMessages: {},
      sendMessage: vi.fn(async () => null),
      openCenterModule,
      refreshOperationsConnectionBadge: vi.fn(async () => null),
      isLabAvailable: () => labAvailable,
      isHeaderReplacementEnabled: () => false,
    });
    runtime.ensureOperationsBar('141121');

    // Alt+Shift+A is retired in Eloísa (DEC-211).
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Å', code: 'KeyA', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).not.toHaveBeenCalled();

    // Alt+Shift+L (macOS KeyL) opens Lab results.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Ò', code: 'KeyL', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).toHaveBeenLastCalledWith('lab', '141121', expect.anything(), 'results');

    // Alt+Shift+R (macOS KeyR) opens Recipes/Documents.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '‰', code: 'KeyR', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).toHaveBeenLastCalledWith('recipes', '141121', expect.anything());

    // Alt+Shift+M (macOS KeyM) opens personal shift reminders (DEC-111).
    const openReminders = vi.fn();
    globalThis.HhrFichaReminders = { open: openReminders };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Â', code: 'KeyM', altKey: true, shiftKey: true, bubbles: true }));
    expect(openReminders).toHaveBeenCalledTimes(1);

    // Blocked when typing inside an input.
    openCenterModule.mockClear();
    openReminders.mockClear();
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', code: 'KeyL', altKey: true, shiftKey: true, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', code: 'KeyM', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).not.toHaveBeenCalled();
    expect(openReminders).not.toHaveBeenCalled();
    input.remove();

    // Blocked when lab is unavailable.
    labAvailable = false;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', code: 'KeyL', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).not.toHaveBeenCalled();

    // Cleaned up completely on dispose (DEC-099).
    labAvailable = true;
    runtime.dispose();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'R', code: 'KeyR', altKey: true, shiftKey: true, bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', code: 'KeyM', altKey: true, shiftKey: true, bubbles: true }));
    expect(openCenterModule).not.toHaveBeenCalled();
    expect(openReminders).not.toHaveBeenCalled();
    delete globalThis.HhrFichaReminders;
  });
});
