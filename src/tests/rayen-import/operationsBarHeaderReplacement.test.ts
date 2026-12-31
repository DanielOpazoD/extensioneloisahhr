// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/salud/hhr-connection-labels.js';
import '../../../extension/salud/hhr-connection-presentation.js';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';
import '../../../extension/centro/hhr-operations-bar-runtime.js';

const mountNativeAppBar = ({ withMenu = true, withAddAccount = true } = {}) => {
  const header = document.createElement('header');
  header.className = 'MuiAppBar-root';
  header.id = 'menu-app-bar-element';
  header.innerHTML = `
    <div class="MuiToolbar-root">
      <div class="MuiStack-root fx-right-cluster">
        <button type="button" aria-label="add an alarm">Bell</button>
        <button type="button" class="MuiButton-root MuiButton-contained" aria-controls="menu-appbar" aria-haspopup="true">
          <div class="MuiAvatar-root">A</div>
          <div class="MuiStack-root">
            <span class="MuiTypography-root MuiTypography-caption">Ana Pérez Soto</span>
            <span class="MuiTypography-root MuiTypography-caption">Médico</span>
          </div>
        </button>
      </div>
    </div>
  `;
  document.body.append(header);
  const actions = { addAccount: 0, logout: 0 };
  const mountMenu = () => {
    document.getElementById('menu-appbar')?.remove();
    const menu = document.createElement('div');
    menu.id = 'menu-appbar';
    menu.className = 'MuiPopover-root MuiMenu-root MuiModal-root MuiModal-hidden';
    menu.innerHTML = `
      <div class="MuiPaper-root MuiPopover-paper MuiMenu-paper">
        <ul class="MuiMenu-list" role="menu">
          <div class="MuiBox-root">
            <p>Ana Pérez Soto</p>
            <p>Médico</p>
            <p>Hospital Hanga Roa (Isla De Pascua)</p>
          </div>
          <hr class="MuiDivider-root">
          <div class="MuiBox-root">
            ${withAddAccount ? `
              <li role="menuitem">
                <svg data-testid="PersonAddRoundedIcon"></svg>
                <p>Añadir cuenta</p>
              </li>
            ` : ''}
            <li role="menuitem">
              <svg data-testid="LogoutRoundedIcon"></svg>
              <p>Cerrar sesión</p>
            </li>
          </div>
        </ul>
      </div>
    `;
    const items = menu.querySelectorAll('[role="menuitem"]');
    if (withAddAccount) {
      items[0].addEventListener('click', () => { actions.addAccount += 1; });
      items[1].addEventListener('click', () => { actions.logout += 1; });
    } else {
      items[0].addEventListener('click', () => { actions.logout += 1; });
    }
    document.body.append(menu);
    return menu;
  };
  if (withMenu) mountMenu();
  const trigger = header.querySelector<HTMLButtonElement>('button[aria-controls="menu-appbar"]')!;
  if (!withMenu) {
    trigger.addEventListener('click', () => {
      if (!document.getElementById('menu-appbar')) mountMenu();
    });
  }
  return { header, trigger, slot: header.querySelector('.fx-right-cluster')!, actions };
};

const createRuntime = ({
  headerEnabled = () => true,
  isAdminSession = () => false,
  openCenterModule = vi.fn(),
  onAccountActionError = vi.fn(),
} = {}) => {
  const g = globalThis as Record<string, any>;
  const uiLifecycle = {
    takeBar: (id: string) => document.getElementById(id),
    markBar: () => {},
  };
  const report = {
    fichaMedico: { status: 'ready', identity: { fullName: 'Ana Pérez Soto', role: 'Médico' } },
    gestionCamas: { status: 'ready', remainingSeconds: 1800 },
  };
  const refreshOperationsConnectionBadge = vi.fn((bar: HTMLElement) => {
    g.HhrConnectionPresentation.renderBadgeReport(bar, report, {
      connectionInitials: g.HhrConnectionLabels.initials,
      connectionTimeLabel: g.HhrConnectionLabels.timeLabel,
    });
    return Promise.resolve(report);
  });
  const runtime = g.HhrOperationsBarRuntime.create({
    documentRef: document,
    windowRef: window,
    chromeApi: { runtime: { getURL: (file: string) => `chrome-extension://test/${file}` } },
    ui: g.HhrUI,
    uiLifecycle,
    runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
    sendMessage: vi.fn(async () => ({ available: false })),
    openCenterModule,
    refreshOperationsConnectionBadge,
    getLatestHealthPushReport: () => report,
    isHeaderReplacementEnabled: headerEnabled,
    isAdminSession,
    shortName: g.HhrConnectionLabels.shortName,
    initials: g.HhrConnectionLabels.initials,
    onAccountActionError,
  });
  return { runtime, openCenterModule, onAccountActionError, refreshOperationsConnectionBadge };
};

describe('Header user bar replacement and native logout (DEC-076)', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    });
  });

  it('replaces Eloísa native account pill in header.MuiAppBar-root without removing React node (DEC-076)', async () => {
    const { header, trigger, slot } = mountNativeAppBar();
    const { runtime } = createRuntime();
    const bar = runtime.ensureOperationsBar('141121');

    expect(bar.parentElement).toBe(slot);
    expect(bar.dataset.hhrOpsSlot).toBe('appbar');
    expect(trigger.isConnected).toBe(true);
    expect(trigger.hasAttribute('data-hhr-ops-replaced-account')).toBe(true);
    expect(header.hasAttribute('data-hhr-ops-header')).toBe(true);
    expect(slot.hasAttribute('data-hhr-ops-account-slot')).toBe(true);

    const shadow = bar.shadowRoot!;
    expect(shadow.querySelector('.session-name')?.textContent).toBe('Ana Pérez');
    expect(shadow.querySelector('.hhr-ops-avatar')?.textContent).toBe('AS');
    expect(shadow.querySelector<HTMLButtonElement>('.hhr-ops-logout')?.hidden).toBe(false);
    expect(shadow.querySelector('.account-fullname')?.textContent).toBe('Ana Pérez Soto');
    expect(shadow.querySelector('.account-role')?.textContent).toBe('Médico');
    expect(shadow.querySelector('.account-facility')?.textContent).toBe('Hospital Hanga Roa (Isla De Pascua)');

    runtime.dispose();
    expect(trigger.hasAttribute('data-hhr-ops-replaced-account')).toBe(false);
    expect(header.hasAttribute('data-hhr-ops-header')).toBe(false);
    expect(slot.hasAttribute('data-hhr-ops-account-slot')).toBe(false);
  });

  it('keeps a settled header quiet and still reflects native identity changes (DEC-076)', async () => {
    const { header, trigger } = mountNativeAppBar();
    const { runtime } = createRuntime();
    const bar = runtime.ensureOperationsBar('1');
    await Promise.resolve();
    runtime.updateOperationsBarPosition(bar);
    const observer = new MutationObserver(() => {});
    const opts = { attributes:true, childList:true, subtree:true, characterData:true };
    observer.observe(header, opts);
    observer.observe(bar.shadowRoot!, opts);
    for (let i = 0; i < 10; i++) runtime.updateOperationsBarPosition(bar);
    expect(observer.takeRecords().map(r => r.attributeName || r.type)).toEqual([]);
    observer.disconnect();
    document.getElementById('menu-appbar')?.remove();
    trigger.querySelector('.MuiStack-root > .MuiTypography-root')!.textContent = 'Nombre Ejemplo';
    runtime.updateOperationsBarPosition(bar);
    expect(bar.shadowRoot!.querySelector('.account-fullname')?.textContent).toBe('Nombre Ejemplo');
    expect(bar.shadowRoot!.querySelector('.session-name')?.textContent).toContain('Nombre');
    runtime.dispose();
  });

  it('opens unified account menu for connections, admin-only settings, add account and native logout (DEC-076, DEC-211)', () => {
    const { actions } = mountNativeAppBar();
    let adminSession = false;
    const { runtime, openCenterModule } = createRuntime({ isAdminSession: () => adminSession });
    const bar = runtime.ensureOperationsBar('141121');
    const shadow = bar.shadowRoot!;
    const session = shadow.querySelector<HTMLButtonElement>('.hhr-ops-session')!;
    const menu = shadow.querySelector<HTMLElement>('.account-menu')!;

    expect(menu.hidden).toBe(true);
    session.click();
    expect(menu.hidden).toBe(false);
    expect(session.getAttribute('aria-expanded')).toBe('true');
    expect(shadow.querySelector<HTMLButtonElement>('.hhr-account-settings')!.hidden).toBe(true);

    shadow.querySelector<HTMLButtonElement>('.hhr-account-connections')!.click();
    expect(menu.hidden).toBe(true);
    expect(openCenterModule).toHaveBeenCalledWith('connection', '141121', session);

    adminSession = true;
    session.click();
    expect(shadow.querySelector<HTMLButtonElement>('.hhr-account-settings')!.hidden).toBe(false);
    shadow.querySelector<HTMLButtonElement>('.hhr-account-settings')!.click();
    expect(openCenterModule).toHaveBeenCalledWith('settings', '141121', session);

    const openReminders = vi.fn();
    (globalThis as Record<string, unknown>).HhrFichaReminders = { open: openReminders };
    session.click();
    shadow.querySelector<HTMLButtonElement>('.hhr-account-reminders')!.click();
    expect(menu.hidden).toBe(true);
    expect(openReminders).toHaveBeenCalledTimes(1);
    delete (globalThis as Record<string, unknown>).HhrFichaReminders;

    session.click();
    shadow.querySelector<HTMLButtonElement>('.hhr-account-add')!.click();
    expect(actions.addAccount).toBe(1);

    session.click();
    shadow.querySelector<HTMLButtonElement>('.hhr-account-logout')!.click();
    expect(actions.logout).toBe(1);

    runtime.dispose();
  });

  it('abre el menú de cuenta por el último elemento habilitado y devuelve el foco al pulsar Escape', () => {
    mountNativeAppBar();
    const { runtime } = createRuntime();
    const root = runtime.ensureOperationsBar('1').shadowRoot!;
    const key = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles:true, cancelable:true}));
    const button = root.querySelector<HTMLButtonElement>('.hhr-ops-session')!;
    const panel = root.querySelector<HTMLElement>('.account-menu')!;
    key(button, 'ArrowUp');
    const items = [...panel.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .filter(el => !el.closest('[hidden], [inert]') && !el.matches(':disabled,[aria-disabled="true"]'));
    expect(items.length).toBeGreaterThan(0);
    expect(root.activeElement).toBe(items.at(-1));
    key(root.activeElement!, 'Home');
    expect(root.activeElement).toBe(items[0]);
    key(root.activeElement!, 'Escape');
    expect(panel.hidden).toBe(true);
    expect(root.activeElement).toBe(button);
    runtime.dispose();
  });

  it('guards the direct logout icon with a quiet confirm popover before invoking native logout (DEC-076)', () => {
    const { actions } = mountNativeAppBar();
    const { runtime } = createRuntime();
    const bar = runtime.ensureOperationsBar('141121');
    const shadow = bar.shadowRoot!;
    const logoutBtn = shadow.querySelector<HTMLButtonElement>('.hhr-ops-logout')!;
    const confirm = shadow.querySelector<HTMLElement>('.logout-confirm')!;

    logoutBtn.click();
    expect(confirm.hidden).toBe(false);
    expect(actions.logout).toBe(0);

    shadow.querySelector<HTMLButtonElement>('.logout-cancel')!.click();
    expect(confirm.hidden).toBe(true);
    expect(actions.logout).toBe(0);

    logoutBtn.click();
    shadow.querySelector<HTMLButtonElement>('.logout-proceed')!.click();
    expect(confirm.hidden).toBe(true);
    expect(actions.logout).toBe(1);

    runtime.dispose();
  });

  it('triggers lazy-mounted #menu-appbar cleanly and hides Añadir cuenta when absent (DEC-076)', () => {
    const { actions } = mountNativeAppBar({ withMenu: false, withAddAccount: false });
    const { runtime } = createRuntime();
    const bar = runtime.ensureOperationsBar('141121');
    const shadow = bar.shadowRoot!;

    shadow.querySelector<HTMLButtonElement>('.hhr-ops-session')!.click();
    shadow.querySelector<HTMLButtonElement>('.hhr-account-logout')!.click();
    expect(actions.logout).toBe(1);

    // Once #menu-appbar is mounted without «Añadir cuenta», opening the menu reflects that absence.
    shadow.querySelector<HTMLButtonElement>('.hhr-ops-session')!.click();
    expect(shadow.querySelector<HTMLButtonElement>('.hhr-account-add')?.hidden).toBe(true);

    runtime.dispose();
  });

  it('restores Eloísa native account pill when switching to Eloísa original (DEC-076)', () => {
    const { header, trigger } = mountNativeAppBar();
    let enabled = true;
    const { runtime, openCenterModule } = createRuntime({ headerEnabled: () => enabled });
    const bar = runtime.ensureOperationsBar('141121');
    const shadow = bar.shadowRoot!;

    expect(bar.dataset.hhrOpsSlot).toBe('appbar');
    expect(trigger.hasAttribute('data-hhr-ops-replaced-account')).toBe(true);

    enabled = false;
    runtime.updateOperationsBarPosition(bar);

    expect(bar.dataset.hhrOpsSlot).toBeUndefined();
    expect(bar.parentElement).toBe(document.body);
    expect(trigger.hasAttribute('data-hhr-ops-replaced-account')).toBe(false);
    expect(header.hasAttribute('data-hhr-ops-header')).toBe(false);
    expect(shadow.querySelector<HTMLButtonElement>('.hhr-ops-logout')?.hidden).toBe(true);

    // In fallback mode, clicking session directly opens Conexiones as before.
    shadow.querySelector<HTMLButtonElement>('.hhr-ops-session')!.click();
    expect(openCenterModule).toHaveBeenCalledWith('connection', '141121', shadow.querySelector('.hhr-ops-session'));

    runtime.dispose();
  });

  it('waits briefly for the green AppBar on worklists before docking into worklistLayout, then fails open (DEC-181)', () => {
    vi.useFakeTimers();
    try {
      const worklistLayout = document.createElement('div');
      worklistLayout.setAttribute('data-hhr-worklist-layout', 'medical');
      document.body.append(worklistLayout);

      const g = globalThis as Record<string, any>;
      const runtime = g.HhrOperationsBarRuntime.create({
        documentRef: document,
        windowRef: window,
        chromeApi: { runtime: { getURL: (file: string) => `chrome-extension://test/${file}` } },
        ui: g.HhrUI,
        uiLifecycle: { takeBar: (id: string) => document.getElementById(id), markBar: () => {} },
        runtimeMessages: { EXTENSION_RELEASE_STATUS: 'EXTENSION_RELEASE_STATUS' },
        sendMessage: vi.fn(async () => ({ available: false })),
        openCenterModule: vi.fn(),
        refreshOperationsConnectionBadge: vi.fn(async () => null),
        isWorklistPath: () => true,
        isHeaderReplacementEnabled: () => true,
      });

      // Worklist layout arrives before <header>: bar stays hidden awaiting AppBar instead of jumping into toolbar.
      const bar = runtime.ensureOperationsBar('');
      expect(bar.hasAttribute('data-hhr-ops-awaiting-layout')).toBe(true);
      expect(bar.parentElement).toBe(document.body);

      // Once <header> arrives within the cap, bar mounts directly in AppBar with zero toolbar jump.
      const { slot } = mountNativeAppBar();
      runtime.updateOperationsBarPosition(bar);
      expect(bar.hasAttribute('data-hhr-ops-awaiting-layout')).toBe(false);
      expect(bar.parentElement).toBe(slot);
      expect(bar.dataset.hhrOpsSlot).toBe('appbar');

      // If a worklist header mounts without an account button, dock into worklistLayout immediately (no wait).
      document.querySelector('header.MuiAppBar-root')?.remove();
      const plainHeader = document.createElement('header');
      plainHeader.className = 'MuiAppBar-root';
      plainHeader.textContent = 'Eloísa';
      document.body.prepend(plainHeader);
      runtime.updateOperationsBarPosition(bar);
      expect(bar.hasAttribute('data-hhr-ops-awaiting-layout')).toBe(false);
      expect(bar.parentElement).toBe(worklistLayout);

      // If no header exists at all on a worklist page, the 900 ms cap fails open into worklistLayout.
      plainHeader.remove();
      runtime.updateOperationsBarPosition(bar);
      expect(bar.hasAttribute('data-hhr-ops-awaiting-layout')).toBe(true);
      vi.advanceTimersByTime(910);
      expect(bar.hasAttribute('data-hhr-ops-awaiting-layout')).toBe(false);
      expect(bar.parentElement).toBe(worklistLayout);

      runtime.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
