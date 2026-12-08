// Centro HHR's operations bar, before and after (docs/estilo-ficha.md, rule 38; DEC-124): the bar as Eloísa's header
// holds it at 1440 and at 400 px, and floating where there is no header, with its menus, its confirmation and its
// tooltip open. A synthetic page and a synthetic professional; the bar comes from the revision given.
// From DEC-124 on (the revision's HhrUiStyles names its roles) it also checks that every text of the bar takes a size
// and a weight of the ficha, that its inks are tokens of ficha/hhr-ficha-tokens.css, and that it draws the same with
// the tokens in scope (Compacto) and without them (Eloísa original, other pages): the fallback of each var() is the
// value of its token.
// Usage: node scripts/capture-center.mjs <revision|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { extensionSource } from './ficha-capture-harness.mjs';
import { TYPE_SIZES, TYPE_WEIGHTS } from './visual-quality.mjs';

const [revision = 'WORKTREE', directory = 'centro-barra'] = process.argv.slice(2);
const source = extensionSource(revision);
await mkdir(directory, {recursive:true});

const header = `
  <header class="MuiAppBar-root fx-header" id="menu-app-bar-element">
    <div class="MuiToolbar-root">
      <span class="fx-title">Ficha clínica</span>
      <div class="MuiStack-root fx-right">
        <button type="button" class="fx-bell" aria-label="add an alarm">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2m6-6v-5
            c0-3.1-1.6-5.6-4.5-6.3V4a1.5 1.5 0 0 0-3 0v.7C7.6 5.4 6 7.9 6 11v5l-2 2v1h16v-1z"/></svg>
        </button>
        <button type="button" class="MuiButton-root fx-account" aria-controls="menu-appbar" aria-haspopup="true">
          <div class="MuiAvatar-root">P</div>
          <div class="MuiStack-root">
            <span class="MuiTypography-root">Profesional Sintético Ejemplo</span>
            <span class="MuiTypography-root">Médico</span>
          </div>
        </button>
      </div>
    </div>
  </header>
  <div role="presentation" id="menu-appbar" class="MuiPopover-root MuiMenu-root MuiModal-hidden" aria-hidden="true">
    <ul class="MuiList-root MuiMenu-list" role="menu">
      <div class="MuiBox-root"><p>Profesional Sintético Ejemplo</p><p>Médico</p><p>Hospital Hanga Roa (Isla De Pascua)</p></div>
      <div class="MuiBox-root">
        <li role="menuitem"><svg data-testid="PersonAddRoundedIcon"></svg><p>Añadir cuenta</p></li>
        <li role="menuitem"><svg data-testid="LogoutRoundedIcon"></svg><p>Cerrar sesión</p></li>
      </div>
    </ul>
  </div>`;
const page = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
  body { margin:0; min-height:100vh; background:#f2f5f3; font-family:Inter,system-ui,sans-serif; }
  /* Eloísa's own header (DEC-094): its green, not the extension's. */
  .fx-header { position:sticky; top:0; background:linear-gradient(90deg, #0f7b6e, #12887b); color:#fff; }
  .fx-header .MuiToolbar-root { display:flex; align-items:center; justify-content:space-between; height:64px; padding:0 24px; box-sizing:border-box; }
  .fx-title { font-size:18px; font-weight:500; }
  .fx-right { display:flex; align-items:center; gap:8px; }
  .fx-bell { display:grid; place-items:center; width:36px; height:36px; border:0; border-radius:8px; background:transparent; color:#fff; }
  .fx-account { display:inline-flex; align-items:center; gap:8px; border:0; background:transparent; color:#fff; }
  #menu-appbar.MuiModal-hidden { display:none; }
  main { padding:24px 32px; color:#212121; font-size:13px; }
</style></head><body>{{header}}<main><p>Paciente Sintetico Prueba · 12345678-5</p></main></body></html>`;

const logo = 'data:image/svg+xml;base64,' + Buffer.from(await source('icons/hhr-logo.svg')).toString('base64');
const files = ['centro/hhr-ui-styles.js', 'centro/hhr-ui.js', 'centro/hhr-operations-bar-runtime.js'];

/** The page with or without Eloísa's header, the bar of the revision mounted on it and its connections ready. */
async function mount(browser, width, {withHeader = true, theme = 'compact'} = {}) {
  const context = await browser.newContext({viewport:{width, height:width < 600 ? 760 : 720}, reducedMotion:'reduce'});
  const tab = await context.newPage();
  await tab.setContent(page.replace('{{header}}', withHeader ? header : ''));
  for (const name of ['ficha/hhr-ficha-tokens.css', 'ficha/hhr-ficha-chrome.css']) {
    await tab.addStyleTag({content:await source(name)}).catch(() => {});
  }
  for (const name of files) await tab.addScriptTag({content:await source(name)});
  await tab.evaluate(({logo, theme}) => {
    if (theme) document.documentElement.dataset.hhrFichaTheme = theme;
    const runtime = window.HhrOperationsBarRuntime.create({
      ui:window.HhrUI,
      uiLifecycle:{takeBar:id => document.getElementById(id), markBar:() => {}},
      chromeApi:{runtime:{getURL:() => logo}, storage:{local:{get:(key, done) => done({}), set:() => {}}}},
      runtimeMessages:{EXTENSION_RELEASE_STATUS:'EXTENSION_RELEASE_STATUS'},
      sendMessage:async () => ({available:true, installed:'0.48.414', published:'0.48.415'}),
      openCenterModule:() => {},
      refreshOperationsConnectionBadge:async bar => {
        const session = bar.shadowRoot.querySelector('.hhr-ops-session');
        session.classList.remove('is-degraded');
        session.classList.add('is-ready');
        bar.shadowRoot.querySelector('.hhr-account-conn-dot')?.classList.add('is-ready');
        const status = bar.shadowRoot.querySelector('.hhr-account-conn-status');
        if (status) status.textContent = 'Todo conectado';
      },
    });
    runtime.ensureOperationsBar('1');
  }, {logo, theme});
  const bar = tab.locator('#hhr-clinical-operations-bar');
  await tab.waitForFunction(() => {
    const host = document.getElementById('hhr-clinical-operations-bar');
    return host && !host.hasAttribute('data-hhr-ops-awaiting-preference') && host.dataset.connectionState === 'ready';
  });
  await tab.evaluate(async () => { await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); });
  return {context, tab, bar};
}

/** The region of the page that holds the bar and whatever it opened. */
async function region(tab, bar) {
  const box = await bar.evaluate(host => {
    const parts = [host, ...host.shadowRoot.querySelectorAll('.exams-menu,.account-menu,.logout-confirm,.tip')]
      .filter(node => node === host || (!node.hidden && getComputedStyle(node).display !== 'none' && getComputedStyle(node).opacity !== '0'))
      .map(node => node.getBoundingClientRect());
    return {left:Math.min(...parts.map(r => r.left)), top:Math.min(...parts.map(r => r.top)),
      right:Math.max(...parts.map(r => r.right)), bottom:Math.max(...parts.map(r => r.bottom))};
  });
  const {width, height} = tab.viewportSize();
  const x = Math.max(0, Math.floor(box.left - 24)), y = Math.max(0, Math.floor(box.top - 12));
  return {x, y, width:Math.min(width, Math.ceil(box.right + 24)) - x, height:Math.min(height, Math.ceil(box.bottom + 16)) - y};
}
const shot = async (tab, bar, name) => tab.screenshot({path:path.join(directory, name + '.png'), clip:await region(tab, bar), animations:'disabled'});

/** What the bar draws: for every element of its shadow root, its inks, surfaces, size and weight. */
const drawn = bar => bar.evaluate(host => [...host.shadowRoot.querySelectorAll('*')].filter(el => el.tagName !== 'STYLE').map(el => {
  const look = getComputedStyle(el);
  return [el.className?.baseVal ?? el.className, look.color, look.backgroundColor, look.borderTopColor, look.boxShadow,
    look.fontSize, look.fontWeight].join(' | ');
}));

/** Every text of the bar, open or folded: its size, its weight and its ink. */
const texts = bar => bar.evaluate(host => {
  const out = [], walker = document.createTreeWalker(host.shadowRoot, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.textContent.trim() || !el || el.tagName === 'STYLE') continue;
    const look = getComputedStyle(el);
    out.push({name:el.className || el.tagName.toLowerCase(), size:look.fontSize, weight:look.fontWeight, ink:look.color});
  }
  return out;
});

/** The inks a text of the extension may take, read from the tokens as the page computes them. */
const tokenInks = tab => tab.evaluate(() => ['ink', 'ink-soft', 'muted', 'action', 'alarm', 'attention-ink', 'tip-ink'].map(name => {
  const probe = document.createElement('span');
  probe.style.color = `var(--hhr-ficha-${name})`;
  document.body.append(probe);
  const ink = getComputedStyle(probe).color;
  probe.remove();
  return ink;
}));

const browser = await chromium.launch();
try {
  // 1440: the bar in Eloísa's header, then each of what it opens.
  const wide = await mount(browser, 1440);
  const measured = await wide.tab.evaluate(() => Boolean(window.HhrUiStyles?.roles));
  await shot(wide.tab, wide.bar, '1440-barra-encabezado');
  await wide.bar.locator('.brand').hover();
  await wide.bar.locator('.tip.is-visible').waitFor();
  await shot(wide.tab, wide.bar, '1440-barra-ayuda');
  await wide.tab.mouse.move(0, 400);
  await wide.bar.getByRole('button', {name:'Exámenes: laboratorio e imágenes', exact:true}).click();
  await wide.bar.getByRole('menu', {name:'Tipos de exámenes'}).waitFor();
  await wide.tab.mouse.move(0, 400);
  await shot(wide.tab, wide.bar, '1440-barra-examenes');
  await wide.tab.keyboard.press('Escape');
  await wide.bar.locator('.hhr-ops-session').click();
  await wide.bar.locator('.account-menu').waitFor();
  await wide.tab.mouse.move(0, 400);
  await shot(wide.tab, wide.bar, '1440-barra-cuenta');
  await wide.tab.keyboard.press('Escape');
  await wide.bar.locator('.hhr-ops-logout').click();
  await wide.bar.locator('.logout-confirm').waitFor();
  await wide.tab.mouse.move(0, 400);
  await shot(wide.tab, wide.bar, '1440-barra-cerrar-sesion');

  if (measured) {
    // One scale and one set of inks: every text of the bar, its menus and its confirmation included.
    const all = await texts(wide.bar), inks = await tokenInks(wide.tab);
    const odd = all.filter(text => !TYPE_SIZES.includes(text.size) || !TYPE_WEIGHTS.includes(text.weight));
    assert.deepEqual(odd, [], 'Todo texto de Centro HHR toma un tamaño y un peso de la ficha (DEC-124)');
    const stray = all.filter(text => !inks.includes(text.ink));
    assert.deepEqual(stray, [], 'Todo texto de Centro HHR usa una tinta de la ficha (DEC-124)');
    // The same bar where the tokens are out of scope (Eloísa original, a page of its own): the fallbacks are the tokens.
    await wide.tab.keyboard.press('Escape');
    await wide.tab.mouse.move(0, 400);
    const themed = await drawn(wide.bar);
    await wide.tab.evaluate(() => delete document.documentElement.dataset.hhrFichaTheme);
    assert.deepEqual(await drawn(wide.bar), themed, 'Sin los tokens en alcance, Centro HHR dibuja igual: cada respaldo es el valor de su token (DEC-124)');
  }
  await wide.context.close();

  // 400: the bar in the header of a narrow window, without its name, and its account menu.
  const narrow = await mount(browser, 400);
  await shot(narrow.tab, narrow.bar, '400-barra-encabezado');
  await narrow.bar.locator('.hhr-ops-session').click();
  await narrow.bar.locator('.account-menu').waitFor();
  await narrow.tab.mouse.move(0, 600);
  await shot(narrow.tab, narrow.bar, '400-barra-cuenta');
  await narrow.context.close();

  // 400 without a header: the floating bar at the foot of the window, and its menu of exams.
  const floating = await mount(browser, 400, {withHeader:false});
  await shot(floating.tab, floating.bar, '400-barra-flotante');
  await floating.bar.getByRole('button', {name:'Exámenes: laboratorio e imágenes', exact:true}).click();
  await floating.bar.getByRole('menu', {name:'Tipos de exámenes'}).waitFor();
  await floating.tab.mouse.move(200, 100);
  await shot(floating.tab, floating.bar, '400-barra-flotante-examenes');
  await floating.context.close();
} finally {
  await browser.close();
}
console.info(`Centro HHR (${revision}): capturas en ${directory}`);
