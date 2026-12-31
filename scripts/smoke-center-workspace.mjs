import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

// Capture the exact srcdoc handed to print(), even if afterprint immediately removes it.
// Playwright can print a page, not just one iframe, so replay that document in the test harness.
export async function printedLabPage(page, button) {
  const before = page.context().pages().length;
  await page.evaluate(() => {
    window.__labPrint = new Promise(resolve => {
      const observer = new MutationObserver(records => {
        for (const record of records) for (const frame of record.addedNodes) {
          if (frame.matches?.('iframe[title="Impresión"][srcdoc]')) {
            observer.disconnect();
            resolve(frame.srcdoc);
          }
        }
      });
      observer.observe(document.body, {childList:true});
    });
  });
  await button.click();
  const html = await page.evaluate(() => Promise.race([window.__labPrint, new Promise(resolve => setTimeout(() => resolve(null),5000))]));
  assert.ok(html);
  assert.equal(page.context().pages().length,before);
  const copy = await page.context().newPage();
  await copy.setContent(html);
  return copy;
}

const capture = async (page, name) => {
  if (!process.env.HHR_VISUAL_ARTIFACT_DIR) return;
  await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
  await page.locator('#hhr-prescription-print-modal .hhr-center-dialog').screenshot({ path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, name + '.png'), animations: 'disabled' });
};

export const selectPanelView = async (root, action) => {
  const view = root.getByRole('button', { name: 'Vista', exact: true });
  await view.click();
  await root.locator('[data-panel="' + action + '"]').click();
  assert.equal(await view.getAttribute('aria-expanded'), 'false');
};

export const verifyCompactOperationsBar = async page => {
  const viewport = page.viewportSize();
  const bar = page.locator('#hhr-clinical-operations-bar');
  for (const width of [1680, 840, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry = await bar.evaluate(host => {
      const root = host.shadowRoot, rect = host.getBoundingClientRect();
      const brandDot = root.querySelector('.brand-status');
      return { width: rect.width, height: rect.height,
        retired: ['.hhr-ops-antecedents', '.hhr-ops-recipes', '.hhr-ops-exams', '.exams-menu'].every(s => !root.querySelector(s)),
        brandDotHidden: !brandDot || getComputedStyle(brandDot).display === 'none',
        subtitle: Boolean(root.querySelector('.session-state')) };
    });
    assert.ok(geometry.width <= 320 && geometry.height <= 40);
    assert.equal(geometry.retired, true); assert.equal(geometry.brandDotHidden, true); assert.equal(geometry.subtitle, false);
    assert.equal(await bar.locator('.brand,.hhr-ops-view-toggle,.hhr-ops-session').filter({ visible: true }).count(), 3);
    assert.equal(await bar.locator('.hhr-ops-favorites,.collapse').count(), 0);
  }
  await page.setViewportSize(viewport);
  await bar.locator('.brand').hover();
  const tip = bar.locator('.tip.is-visible');
  await tip.waitFor();
  const session = bar.getByRole('button', { name: /^Abrir conexiones/ });
  await session.hover();
  await tip.waitFor({ state: 'hidden' });
  await session.focus();
  assert.equal(await session.evaluate(button => Boolean(button.closest('[data-tip],[data-tip-note],[title]'))), false);
  await session.press('Enter');
  const panel = page.locator('#hhr-prescription-print-modal[data-active-module="connection"]');
  await panel.locator('.hhr-connection-capabilities').waitFor();
  assert.equal(await panel.locator('.hhr-center-patientbar').count(), 0);
  await panel.locator('[data-module="home"]').click();
  await page.locator('#hhr-prescription-print-modal .hhr-rx-close').click();
};

/** In real Eloísa headers with a native account trigger, the bar replaces that user pill and exposes native logout (DEC-076). */
export const verifyHeaderAccountReplacement = async page => {
  const viewport = page.viewportSize();
  const bar = page.locator('#hhr-clinical-operations-bar');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'fx-header-replacement-style';
    style.textContent = `
      body { margin:0; background:#f2f5f3; font-family:Inter,system-ui,sans-serif; }
      .fx-eloisa-header {
        position:sticky; top:0; z-index:1100; background:#247f75; color:#fff;
        box-shadow:inset 0 -1px 0 rgba(32,94,89,.22);
      }
      .fx-eloisa-header .MuiToolbar-root {
        display:flex; align-items:center; justify-content:space-between;
        height:56px; padding:0 18px; gap:12px; box-sizing:border-box;
      }
      .fx-eloisa-header .fx-title { font-size:18px; font-weight:500; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .fx-eloisa-header .fx-bell {
        display:grid; place-items:center; width:36px; height:36px; border:0; border-radius:8px;
        background:transparent; color:#fff; cursor:pointer;
      }
      .fx-eloisa-header .fx-native-account {
        display:inline-flex; align-items:center; gap:8px; padding:4px 10px; border:0;
        border-radius:10px; background:rgba(255,255,255,.14); color:#fff;
      }
      #menu-appbar.MuiModal-hidden { display:none; }
    `;
    document.head.append(style);
    window.__fxAccountActions = { addAccount: 0, logout: 0 };
    document.body.insertAdjacentHTML('afterbegin', `
      <header class="MuiAppBar-root fx-eloisa-header" id="menu-app-bar-element">
        <div class="MuiToolbar-root">
          <span class="fx-title">Lista de trabajo Médico</span>
          <div class="MuiStack-root fx-right-cluster" style="display:flex;align-items:center;gap:8px">
            <button type="button" class="fx-bell" aria-label="add an alarm">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2m6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1z"/>
              </svg>
            </button>
            <button type="button" class="MuiButton-root MuiButton-contained fx-native-account" aria-controls="menu-appbar" aria-haspopup="true">
              <div class="MuiAvatar-root">P</div>
              <div class="MuiStack-root">
                <span class="MuiTypography-root MuiTypography-caption">Profesional Sintético Ejemplo</span>
                <span class="MuiTypography-root MuiTypography-caption">Médico</span>
              </div>
            </button>
          </div>
        </div>
      </header>
      <div role="presentation" id="menu-appbar" class="MuiPopover-root MuiMenu-root MuiModal-root MuiModal-hidden" aria-hidden="true">
        <div class="MuiPaper-root MuiPopover-paper MuiMenu-paper">
          <ul class="MuiList-root MuiMenu-list" role="menu">
            <div class="MuiBox-root">
              <p>Profesional Sintético Ejemplo</p>
              <p>Médico</p>
              <p>Hospital Hanga Roa (Isla De Pascua)</p>
            </div>
            <hr class="MuiDivider-root">
            <div class="MuiBox-root">
              <li role="menuitem">
                <svg viewBox="0 0 24 24" data-testid="PersonAddRoundedIcon"></svg>
                <p>Añadir cuenta</p>
              </li>
              <li role="menuitem">
                <svg viewBox="0 0 24 24" data-testid="LogoutRoundedIcon"></svg>
                <p>Cerrar sesión</p>
              </li>
            </div>
          </ul>
        </div>
      </div>
    `);
    const items = document.querySelectorAll('#menu-appbar [role="menuitem"]');
    items[0].addEventListener('click', () => { window.__fxAccountActions.addAccount += 1; });
    items[1].addEventListener('click', () => { window.__fxAccountActions.logout += 1; });
  });
  try {
    await page.waitForFunction(() => document.getElementById('hhr-clinical-operations-bar')?.dataset.hhrOpsSlot === 'appbar');
    const layout1440 = await page.evaluate(() => {
      const header = document.getElementById('menu-app-bar-element');
      const bell = header.querySelector('.fx-bell');
      const nativeBtn = header.querySelector('button[aria-controls="menu-appbar"]');
      const ops = document.getElementById('hhr-clinical-operations-bar');
      const shadow = ops.shadowRoot;
      const bellRect = bell.getBoundingClientRect();
      const opsRect = ops.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      const nameEl = shadow.querySelector('.session-name');
      return {
        slot: ops.dataset.hhrOpsSlot,
        nativeHidden: getComputedStyle(nativeBtn).display === 'none',
        nativeConnected: nativeBtn.isConnected,
        headerZ: Number(getComputedStyle(header).zIndex),
        opacity: Number(getComputedStyle(ops).opacity),
        bellLeftOfBar: bellRect.right <= opsRect.left,
        insideHeader: opsRect.top >= headerRect.top && opsRect.bottom <= headerRect.bottom && opsRect.right <= headerRect.right,
        shortName: nameEl.textContent.trim(),
        nameVisible: getComputedStyle(shadow.querySelector('.session-copy')).display !== 'none',
        logoutVisible: !shadow.querySelector('.hhr-ops-logout').hidden,
      };
    });
    assert.deepEqual(layout1440, {
      slot: 'appbar',
      nativeHidden: true,
      nativeConnected: true,
      headerZ: 1160,
      opacity: 1,
      bellLeftOfBar: true,
      insideHeader: true,
      shortName: 'Profesional Sintético',
      nameVisible: true,
      logoutVisible: true,
    }, 'La barra reemplaza el botón de cuenta en el AppBar sin solapar la campana ni superar al Drawer (DEC-076)');

    if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
      await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'header-barra-reemplazo-1440.png'),
        clip: { x: 0, y: 0, width: 1440, height: 110 },
        animations: 'disabled',
      });
    }

    // Open unified Account & Connections menu and verify identity, Conexiones, Añadir cuenta and Cerrar sesión.
    await bar.locator('.hhr-ops-session').click();
    await bar.locator('.account-menu').waitFor();
    const menuState = await bar.evaluate(host => {
      const root = host.shadowRoot;
      const menu = root.querySelector('.account-menu');
      const rect = menu.getBoundingClientRect();
      return {
        fullName: root.querySelector('.account-fullname').textContent.trim(),
        role: root.querySelector('.account-role').textContent.trim(),
        facility: root.querySelector('.account-facility').textContent.trim(),
        fitsViewport: rect.left >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight,
        logoutColor: getComputedStyle(root.querySelector('.hhr-account-logout')).color,
      };
    });
    assert.deepEqual(menuState, {
      fullName: 'Profesional Sintético Ejemplo',
      role: 'Médico',
      facility: 'Hospital Hanga Roa (Isla De Pascua)',
      fitsViewport: true,
      logoutColor: 'rgb(198, 40, 40)',
    }, 'Menú unificado de cuenta con identidad completa y «Cerrar sesión» en tinta de alarma (DEC-076)');

    if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
      await page.screenshot({
        path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'header-menu-cuenta-1440.png'),
        clip: { x: 960, y: 0, width: 480, height: 340 },
        animations: 'disabled',
      });
    }

    await bar.locator('.hhr-account-add').click();
    assert.equal(await page.evaluate(() => window.__fxAccountActions.addAccount), 1, 'Delega «Añadir cuenta» al menú nativo');
    await bar.locator('.hhr-ops-session').click();
    await bar.locator('.hhr-account-logout').click();
    assert.equal(await page.evaluate(() => window.__fxAccountActions.logout), 1, 'Delega «Cerrar sesión» al menú nativo');

    // Direct logout icon button opens quiet confirmation popover and triggers native logout on confirmation.
    await bar.locator('.hhr-ops-logout').click();
    await bar.locator('.logout-confirm').waitFor();
    if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
      await page.screenshot({
        path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'header-confirmar-salida-1440.png'),
        clip: { x: 1000, y: 0, width: 440, height: 220 },
        animations: 'disabled',
      });
    }
    await page.keyboard.press('Escape');
    assert.equal(await bar.locator('.logout-confirm').isVisible(), false, 'Escape cancela la confirmación de salida');
    assert.equal(await page.evaluate(() => window.__fxAccountActions.logout), 1);
    await bar.locator('.hhr-ops-logout').click();
    await bar.locator('.logout-proceed').click();
    assert.equal(await page.evaluate(() => window.__fxAccountActions.logout), 2, 'Confirmar salida ejecuta el cierre nativo');

    // Narrow mobile viewport (390px): bar stays inside AppBar, collapses name, zero overflow.
    await page.setViewportSize({ width: 390, height: 844 });
    await bar.locator('.hhr-ops-session').click();
    const mobile = await page.evaluate(() => {
      const header = document.getElementById('menu-app-bar-element');
      const ops = document.getElementById('hhr-clinical-operations-bar');
      const menu = ops.shadowRoot.querySelector('.account-menu');
      const hRect = header.getBoundingClientRect();
      const oRect = ops.getBoundingClientRect();
      const mRect = menu.getBoundingClientRect();
      return {
        inHeader: oRect.top >= hRect.top && oRect.bottom <= hRect.bottom && oRect.right <= 390,
        nameHidden: getComputedStyle(ops.shadowRoot.querySelector('.session-copy')).display === 'none',
        menuFits: mRect.left >= 0 && mRect.right <= 390 && mRect.top >= oRect.bottom,
        noOverflow: document.documentElement.scrollWidth <= 390,
      };
    });
    assert.deepEqual(mobile, { inHeader: true, nameHidden: true, menuFits: true, noOverflow: true },
      'En 390 px la barra queda en la cabecera sin desbordar y su menú cabe íntegro (DEC-076)');
    if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
      await page.screenshot({
        path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'header-barra-reemplazo-390.png'),
        clip: { x: 0, y: 0, width: 390, height: 340 },
        animations: 'disabled',
      });
    }
    await page.keyboard.press('Escape');
  } finally {
    await page.evaluate(() => {
      document.getElementById('menu-app-bar-element')?.remove();
      document.getElementById('menu-appbar')?.remove();
      document.getElementById('fx-header-replacement-style')?.remove();
      delete window.__fxAccountActions;
    });
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => !document.getElementById('hhr-clinical-operations-bar')?.dataset.hhrOpsSlot);
  }
};

// The service worker answers from its last check, so the smoke decides what «published» is and nothing leaves the machine.
const publish = (serviceWorker, published) => serviceWorker.evaluate(published =>
  chrome.storage.local.set({ 'hhr-release-check-v1': { published, checkedAt: Date.now() } }), published);
const ready = page => page.waitForFunction(() => document.documentElement.dataset.hhrPrescriptionPrintState === 'ready');

/** With a later version published the bar says so and Ajustes explains it. With the installed one, the bar is the usual one. */
export const verifyReleaseNotice = async (page, serviceWorker, installed) => {
  const bar = page.locator('#hhr-clinical-operations-bar'), update = bar.locator('.hhr-ops-update');
  const setAdmin = enabled => serviceWorker.evaluate(on => (on
    ? featurePolicyRuntime.syncFromHhr({ policy: self.HhrEloisaFeaturePolicy.DEFAULT_POLICY, adminSession: true, adminPilot: false })
    : featurePolicyRuntime.clearAdminPilot()), enabled);
  try {
    await publish(serviceWorker, '99.0.0');
    await setAdmin(false);
    await page.reload();
    await ready(page);
    await bar.locator('.hhr-ops-session').waitFor();
    assert.equal(await update.isVisible(), false, 'Sin sesión admin, la barra no muestra el aviso técnico de ZIP (DEC-211)');
    await setAdmin(true);
    await update.waitFor();
  assert.deepEqual([await update.textContent(), await update.getAttribute('aria-label'), await bar.getAttribute('data-update')],
    ['', 'Actualizar extensión en Ajustes', '99.0.0']);
  assert.ok(await update.locator('svg[aria-hidden="true"]').isVisible());
  assert.equal(await update.getAttribute('data-tip'), 'Actualizar extensión');
  assert.match(await update.getAttribute('data-tip-note'), new RegExp('^Tienes la ' + installed.replaceAll('.', '\\.') + ' y está publicada la 99\\.0\\.0\\.'));
  // With the notice and the ON/OFF visual toggle (DEC-151) the bar stays compact and never overflows any viewport.
  const viewport = page.viewportSize();
  for (const width of [1680, 840, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const frame = await bar.boundingBox(), pill = await update.boundingBox();
    assert.ok(frame.width <= 416 && frame.height <= 40 && frame.x >= 0 && frame.x + frame.width <= width &&
      pill.x >= frame.x && pill.x + pill.width <= frame.x + frame.width && pill.height >= 24, `Con el aviso, la barra cabe a ${width} px: ${Math.round(frame.width)}`);
  }
  await page.setViewportSize(viewport);
  const box = await bar.boundingBox();
  // The arrow keys move through the bar and reach the notice, after Conexiones and before Centro HHR.
  const focused = () => bar.evaluate(host => host.shadowRoot.activeElement?.className.split(' ')[0] ?? null);
  await bar.locator('.hhr-ops-session').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(), 'update', 'La flecha derecha lleva de Conexiones al aviso');
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(), 'brand', 'y del aviso vuelve a Centro HHR');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await focused(), 'update');
  if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
    await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
    await update.hover();
    await bar.locator('.tip.is-visible').waitFor();
    await page.screenshot({ path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'aviso-version-barra.png'), animations: 'disabled',
      clip: { x: Math.max(0, box.x - 260), y: 0, width: Math.min(page.viewportSize().width - Math.max(0, box.x - 260), box.width + 280), height: 240 } });
  }
  await update.focus();
  await page.keyboard.press('Enter');
  const settings = page.locator('#hhr-prescription-print-modal[data-active-module="settings"]');
  const line = settings.locator('[data-release-status]');
  await line.getByRole('link', { name: 'Cómo actualizar', exact: true }).waitFor();
  assert.equal(await line.getAttribute('data-state'), 'available');
  assert.match(await line.textContent(), new RegExp('^Tienes la versión ' + installed.replaceAll('.', '\\.') + ' y está publicada la 99\\.0\\.0\\. Descarga el ZIP'));
  assert.match(await line.getByRole('link').getAttribute('href'), /^https:\/\/github\.com\/DanielOpazoD\/extensioneloisahhr\/blob\/main\/docs\/instalacion\/README\.md#/);
  assert.deepEqual([await line.getByRole('link').getAttribute('target'), await line.getByRole('link').getAttribute('rel')], ['_blank', 'noopener noreferrer'],
    'La guía se abre aparte, sin acceso a la ficha');
  if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
    await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'aviso-version-ajustes.png'), animations: 'disabled' });
  }
  // Contracted, the bar keeps the notice as an amber dot on its logo. Opening it shows the button again.
  await settings.locator('[data-setting="collapsed"]').check();
  await page.locator('#hhr-prescription-print-modal .hhr-rx-close').click();
  const collapsed = await bar.evaluate(host => {
    const brand = host.shadowRoot.querySelector('.brand'), dot = getComputedStyle(brand, '::after');
    return [host.classList.contains('is-collapsed'), getComputedStyle(host.shadowRoot.querySelector('.hhr-ops-update')).display, dot.content, dot.backgroundColor];
  });
  assert.deepEqual(collapsed, [true, 'none', '""', 'rgb(181, 121, 63)'], 'Contraída, la barra avisa con un punto ámbar, la bandera de la ficha (DEC-124): ' + collapsed);
  await bar.getByRole('button', { name: 'Expandir barra HHR', exact: true }).click();
  await update.waitFor();

  // A local version later than the published one is said as such, not as the latest.
  await publish(serviceWorker, '0.0.1');
  await page.reload();
  await ready(page);
  await bar.locator('.hhr-ops-session').waitFor();
  assert.equal(await update.isVisible(), false, 'Con una versión local posterior la barra no avisa');
  await bar.locator('.brand').click();
  await page.locator('#hhr-prescription-print-modal [data-module="settings"]').click();
  await settings.locator('[data-release-status]').getByText('Versión instalada: ' + installed + '. Última versión consultada en GitHub: 0.0.1.', { exact: true }).waitFor();
  await page.locator('#hhr-prescription-print-modal .hhr-rx-close').click();

  await publish(serviceWorker, installed);
  await page.reload();
  await ready(page);
  await bar.locator('.hhr-ops-session').waitFor();
  assert.deepEqual([await update.isVisible(), await bar.getAttribute('data-update')], [false, null], 'Con la versión al día la barra no avisa');
  await bar.locator('.brand').click();
  await page.locator('#hhr-prescription-print-modal [data-module="settings"]').click();
  await settings.locator('[data-release-status]').getByText('Versión instalada: ' + installed + ', la misma que la última publicada.', { exact: true }).waitFor();
  assert.equal(await settings.locator('[data-release-status]').getAttribute('data-state'), null);
  await page.locator('#hhr-prescription-print-modal .hhr-rx-close').click();
  } finally {
    await setAdmin(false);
  }
};

export const verifyDockedPanel = async page => {
  const root = page.locator('#hhr-prescription-print-modal');
  assert.equal(await root.getAttribute('data-panel-mode'), 'floating');
  assert.equal(await root.getByRole('dialog').getAttribute('aria-modal'), 'true');
  const initial = await root.getByRole('dialog').boundingBox();
  assert.ok(Math.abs(initial.x + initial.width / 2 - page.viewportSize().width / 2) < 2);
  const view = root.getByRole('button', { name: 'Vista', exact: true });
  const dock = root.locator('[data-panel="dock"]');
  const focusedPanel = () => page.evaluate(() => document.activeElement?.dataset.panel);
  await view.press('ArrowUp');
  assert.equal(await focusedPanel(), 'expand');
  for (const [key, choice] of [['ArrowDown','density'], ['ArrowDown','dock'], ['End','expand'], ['Home','density']]) {
    await page.keyboard.press(key);
    assert.equal(await focusedPanel(), choice);
  }
  await page.keyboard.press('Escape');
  assert.equal(await focusedPanel(), 'view');
  assert.deepEqual(await root.getByRole('dialog').boundingBox(), initial);
  await view.press('Enter');
  await dock.waitFor();
  assert.equal(await view.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await dock.isVisible(), false);
  assert.equal(await view.evaluate(node => node === document.activeElement), true);
  await view.click();
  await root.locator('.hhr-center-content').click({ position: { x: 2, y: 2 } });
  assert.equal(await dock.isVisible(), false);
  await capture(page, 'workspace-default-dialog');
  await selectPanelView(root, 'dock');
  assert.equal(await root.getAttribute('data-panel-mode'), 'docked');
  await page.evaluate(() => {
    const style = document.createElement('style'); style.id = 'workspace-native-header-style';
    style.textContent = '.MuiAppBar-root{position:fixed;top:0;left:0;width:100%;height:48px;background:#128e86;color:white;z-index:4}';
    document.head.append(style);
    const header = document.createElement('header'); header.id = 'workspace-native-header';
    header.className = 'MuiAppBar-root'; header.textContent = 'Ficha clínica sintética'; document.body.prepend(header);
  });
  const available = await page.evaluate(() => innerWidth - Number.parseFloat(document.documentElement.style.getPropertyValue('--hhr-center-reserved')));
  assert.ok(Math.abs((await page.locator('#workspace-native-header').boundingBox()).width - available) < 2);
  await page.locator('#native-validate').evaluate(button => button.onclick = () => { button.dataset.clicked = 'true'; });
  await page.locator('#native-validate').click();
  assert.equal(await page.locator('#native-validate').getAttribute('data-clicked'), 'true');
  assert.equal(await root.isVisible(), true);
  await selectPanelView(root, 'dock');
  assert.equal(await root.getAttribute('data-panel-mode'), 'floating');
  assert.ok(Math.abs((await page.locator('#workspace-native-header').boundingBox()).width - page.viewportSize().width) < 2);
  assert.equal(await root.getByRole('dialog').getAttribute('aria-modal'), 'true');
  await root.locator('[data-panel="minimize"]').click();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.querySelector('#hhr-prescription-print-modal').contains(document.activeElement)), false);
  await root.getByRole('button', { name: 'Restaurar Centro HHR', exact: true }).click();
  await selectPanelView(root, 'expand');
  assert.equal(await root.getAttribute('data-expanded'), 'true');
  await selectPanelView(root, 'dock');
  assert.equal(await root.getAttribute('data-panel-mode'), 'docked');
  await selectPanelView(root, 'density');
  assert.equal(await root.getAttribute('data-density'), 'compact');
  await selectPanelView(root, 'density');
  await page.locator('#workspace-native-header').evaluate(node => node.remove());
  await page.locator('#workspace-native-header-style').evaluate(node => node.remove());
};

export const verifyLabWorkspace = async (page, worker) => {
  const root = page.locator('#hhr-prescription-print-modal');
  await root.locator('[name="hhr-labreq-patient-source"][value="manual"]').check();
  const name = root.locator('[data-manual="name"]');
  await name.fill('Paciente de prueba');
  assert.equal(await root.locator('.hhr-request-source').isVisible(), false);
  assert.equal(await root.locator('.hhr-center-patientbar').count(), 0);
  await root.locator('[data-panel="minimize"]').click();
  assert.equal(await root.getByRole('dialog').isVisible(), false);
  assert.equal(await page.evaluate(() => Boolean(document.documentElement.dataset.hhrCenterDocked)), false);
  await root.getByRole('button', { name: 'Restaurar Centro HHR', exact: true }).click();
  assert.equal(await name.inputValue(), 'Paciente de prueba');
  const resize = root.getByRole('separator');
  const beforeWidth = Number(await resize.getAttribute('aria-valuenow'));
  const rect = await resize.boundingBox();
  await page.mouse.move(rect.x + 3, rect.y + 180);
  await page.mouse.down();
  await page.mouse.move(rect.x - 37, rect.y + 180);
  await page.mouse.up();
  assert.ok(Number(await resize.getAttribute('aria-valuenow')) > beforeWidth + 30);
  const search = root.getByRole('searchbox', { name: 'Buscar exámenes para solicitar' });
  assert.equal(await root.locator('.hhr-labreq-group-editor').isVisible(), false);
  assert.equal(await root.locator('.hhr-labreq-selection-tools').getByRole('button').count(), 0);
  assert.equal(await root.locator('.hhr-labreq-count').isVisible(), false);
  await search.fill('pcr');
  assert.equal(await root.locator('.hhr-labreq-section:visible').count(), 1);
  assert.equal(await root.getByRole('checkbox', { name: 'CREATININA', exact: true }).isVisible(), false);
  await root.getByRole('checkbox', { name: 'PROTEINA C REACTIVA', exact: true }).check();
  assert.equal(await root.locator('.hhr-labreq-count:visible').innerText(), '1 examen');
  await search.fill('creat');
  await root.getByRole('checkbox', { name: 'CREATININA', exact: true }).check();
  assert.equal(await root.locator('.hhr-labreq-selected button').count(), 2);
  await root.getByRole('button', { name: 'Guardar selección', exact: true }).click();
  assert.equal(await root.locator('.hhr-labreq-group-editor').isVisible(), true);
  await root.getByRole('button', { name: 'Cancelar', exact: true }).press('Enter');
  assert.equal(await root.locator('.hhr-labreq-group-editor').isVisible(), false);
  assert.equal(await root.getByRole('button', { name: 'Guardar selección' }).evaluate(button => button === document.activeElement), true);
  await root.getByRole('button', { name: 'Guardar selección', exact: true }).click();
  const groupName = root.getByRole('textbox', { name: 'Nombre del grupo', exact: true });
  await groupName.fill('Grupo de prueba');
  await groupName.press('Enter');
  await page.waitForFunction(() => document.querySelector('.hhr-labreq-search-summary')?.textContent === 'Grupo guardado en este navegador.');
  const stored = await worker.evaluate(() => chrome.storage.local.get(null));
  assert.equal(JSON.stringify(stored).includes('Paciente de prueba'), false);
  assert.deepEqual(Object.entries(stored).find(([key]) => key.startsWith('hhr-center-lab-group-v1:'))[1].keys.sort(), [
    'bioquimica|CREATININA', 'inmunologia|PROTEINA C REACTIVA',
  ]);
  await search.fill('no-existe-ningun-examen');
  assert.equal(await root.locator('.hhr-labreq-section:visible').count(), 0);
  assert.match(await root.locator('.hhr-labreq-search-summary').textContent(), /No hay coincidencias/);
  await root.getByRole('button', { name: 'Quitar PROTEINA C REACTIVA', exact: true }).click();
  assert.equal(await root.locator('.hhr-labreq-selected button').count(), 1);
  await root.getByRole('combobox', { name: 'Grupos de exámenes guardados' }).selectOption({ label: 'Grupo de prueba' });
  await root.getByRole('button', { name: 'Añadir grupo', exact: true }).click();
  await root.getByRole('button', { name: 'Añadir grupo', exact: true }).click();
  assert.equal(await root.locator('.hhr-labreq-selected button').count(), 2);
  await search.fill('');
  await capture(page, 'workspace-laboratorio');
  const popup = await printedLabPage(page, root.getByRole('button', { name: 'Imprimir', exact: true }));
  await popup.getByText('Paciente de prueba', { exact: false }).first().waitFor();
  for (const exam of ['CREATININA', 'PROTEINA C REACTIVA']) {
    assert.equal(await popup.locator('.exam').filter({ hasText: exam }).locator('.box.on').count(), 1);
  }
  assert.equal(await root.locator('.hhr-document-preview').count(), 0);
  await popup.close();
  assert.equal(await name.inputValue(), 'Paciente de prueba');
  assert.equal(await root.locator('.hhr-labreq-selected button').count(), 2);
  await root.locator('.hhr-rx-close').click();
  await page.locator('#hhr-clinical-operations-bar .brand').click();
  await page.locator('.hhr-labreq-print').waitFor();
  assert.equal(await page.locator('.hhr-labreq-selected button').count(), 0);
  assert.equal(await page.getByRole('combobox', { name: 'Grupos de exámenes guardados' }).locator('option').filter({ hasText: 'Grupo de prueba' }).count(), 1);
};
