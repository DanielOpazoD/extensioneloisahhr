// The MUI 9 presentation wrapper has its own width and colour. Exercise real drawer
// decoration and both native portals without an encounter or a network connection.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const menu = (role, labels) => `<div class="MuiMenu-paper MuiPopover-paper" style="transition:opacity 260ms ease,transform 173ms ease">
  <ul class="MuiMenu-list" role="${role}">${labels.map((label, i) => `<li class="MuiMenuItem-root" tabindex="-1"
    ${role === 'menu' ? 'role="menuitem"' : 'role="option" aria-selected="' + (i === 0) + '"'}>${label}</li>`).join('')}</ul></div>`;
const tabs = ['Pacientes sin médico', 'Mis pacientes de interconsulta', 'Mis pacientes', 'Pacientes egresados de alta'];
const entries = ['Lista de trabajo Médico', 'Gestión de cuidados', 'Ejecución de cuidados', 'Informes'];
const html = `<!doctype html><html lang="es"><meta charset="utf-8"><style>
 body { margin:0; display:flex; background:#f2f5f3; font:14px Arial,sans-serif }
 .MuiDrawer-paper { background:white; height:100vh; width:max-content }
 .MuiBox-root[role=presentation] { width:240px; border-bottom:1px solid #dce5e2 }
 .MuiListItemButton-root .MuiBox-root { color:rgb(128,128,128) }
 main { flex:1; padding:24px }
 h2 { margin:0 0 12px; font:600 15px var(--hhr-ficha-sans); color:var(--hhr-ficha-ink) }
 [role=tablist] { display:flex; --hhr-worklist-control-height:28px }
 article { display:flex; gap:28px; margin-top:36px }
 .MuiMenu-paper { background:white; border-radius:12px; box-shadow:0 5px 12px #0003; width:max-content }
 .MuiMenuItem-root { box-sizing:border-box; display:flex; align-items:center; white-space:nowrap; min-width:150px }
 ul { margin:0; padding:0; list-style:none }
</style><div class="MuiDrawer-root MuiDrawer-anchorLeft">
  <div class="MuiBackdrop-root" style="transition:opacity 225ms ease"></div><div role="dialog" class="MuiDrawer-paper" style="transition:transform 225ms ease">
  <div class="MuiBox-root" role="presentation"><ul>${entries.map((label, i) => `<li>
    <div role="button" class="MuiListItemButton-root ${i ? '' : 'Mui-disabled'}"><div class="MuiBox-root"><div class="MuiListItemText-root">
    <span class="MuiTypography-root">${label}</span></div></div></div></li>`).join('')}</ul></div>
</div></div><main>
  <h2>Lista de trabajo Médico</h2>
  <div role="tablist" data-hhr-worklist-rail>${tabs.map((label, i) => `<button role="tab" aria-selected="${!i}">${label}</button>`).join('')}</div>
  <article><div id="discharge-action-button"><h2>Imprimir</h2>${menu('menu', ['Regímenes para servicios de Nutrición', 'Entrega de turno', 'Lista de trabajo'])}</div>
  <div><h2>Servicio</h2>${menu('listbox', ['Todos', '<p class="MuiTypography-root MuiTypography-body1">Medicina Interna</p>', 'Cirugía'])}</div></article>
</main>`;

export async function captureNavigation(browser, source, directory, current) {
  const page = await browser.newPage({ viewport:{width:1060, height:520}, reducedMotion:'no-preference' });
  await page.setContent(html);
  for (const css of ['ficha/hhr-ficha-tokens', 'ficha/hhr-ficha-loading', 'ficha/hhr-ficha-chrome', 'listas/hhr-nursing-worklist']) {
    await page.addStyleTag({ content:await source(css + '.css') });
  }
  for (const file of ['contratos/eloisa-map','ficha/hhr-ficha-marks','listas/hhr-favorite-links','listas/hhr-worklist-drawer','listas/hhr-native-worklist-presentation']) {
    await page.addScriptTag({ content:await source(file + '.js') });
  }
  const icons = {};
  for (const file of await page.evaluate(() => HhrFavoriteLinks.items.map(item => item.icon))) {
    icons[file] = 'data:image/png;base64,' + await readFile(path.join('extension', file), 'base64');
  }
  await page.evaluate(icons => {
    window.chrome ??= {}; window.chrome.runtime = {getURL:file => icons[file]};
    window.worklist = HhrNativeWorklistPresentation.create({fetchWeather:() => new Promise(resolve => { window.forecast = resolve; })});
    window.worklist.refresh('/dashboard/encounter-list');
    document.documentElement.dataset.hhrWorklistPage = 'layout';
  }, icons);
  const bounds = () => page.locator('[data-hhr-menu-active]').boundingBox();
  const before = await bounds();
  await page.waitForFunction(() => window.forecast !== undefined);
  await page.evaluate(() => window.forecast({current:22, wind:12, code:0, updatedAt:Date.now(), isDay:true,
    bands:Array(3).fill({min:18, max:23, rain:5, gust:22})}));
  await page.locator('.hhr-weather-temperature').waitFor();
  const after = await bounds();
  await page.screenshot({path:path.join(directory, 'nav.png'), animations:'disabled'});
  if (current) {
    assert.deepEqual(after, before, 'El pronóstico no desplaza el menú');
    const links = await page.locator('.hhr-favorite-links').boundingBox();
    assert.equal(after.width, links.width);
    assert.equal(after.x, links.x);
    const active = page.locator('[data-hhr-menu-active]');
    const ink = el => getComputedStyle(el).color;
    assert.equal(await active.evaluate(ink), await active.locator('span').evaluate(ink));
    const tabBoxes = () => page.getByRole('tab').evaluateAll(items => items.map(el => el.getBoundingClientRect().x));
    const initial = await tabBoxes();
    await page.getByRole('tab').evaluateAll(items => items.forEach((el, i) => el.ariaSelected = String(i === 1)));
    assert.deepEqual(await tabBoxes(), initial, 'Cambiar la selección no desplaza las pestañas');
    // Date/time lists open in a separate Popper. Only its paper scales, the outer translation anchors it.
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', `<div class="MuiPickerPopper-root" style="transform:translate(8px,12px)">
      <div class="MuiPaper-root MuiPickerPopper-paper" style="transition:opacity 334ms,transform 222ms">
        <span class="MuiPickersCalendarHeader-label">Mes</span><ul><li class="MuiMultiSectionDigitalClockSection-item">00</li></ul>
      </div></div>`));
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root">
      <div class="MuiBackdrop-root" style="transition:opacity 225ms ease"></div>
      <div class="MuiDialog-container" style="transition:opacity 225ms ease"></div>
    </div>`));
    const motion = () => page.locator(
      '.MuiPickerPopper-paper,.MuiMenu-paper,.MuiDrawer-paper,[aria-selected=true][role=tab],.MuiBackdrop-root,.MuiDialog-container')
      .evaluateAll(els => els.map(el => [getComputedStyle(el).transitionDuration,getComputedStyle(el).animationName]));
    assert.deepEqual(await motion(), Array(8).fill(['0.12s','none']), 'Sin doble fundido sobre la transición de MUI');
    // MUI Grow starts and ends with a non-uniform scale. Text must keep its final size throughout.
    const menuSize = async () => page.locator('.MuiMenu-paper,.MuiPickerPopper-paper').evaluateAll(async panels => {
      const boxes = () => panels.map(panel => panel.querySelector('li').getBoundingClientRect());
      const initial = boxes();
      for (const transform of ['scale(0.75, 0.5625)', 'scale(1, 1)', 'scale(0.75, 0.5625)', 'none']) {
        for (const panel of panels) panel.style.transform = transform;
        for (let i = 0; i < 3; i++) {
          await new Promise(requestAnimationFrame);
          if (boxes().some(({width,height}, j) => width !== initial[j].width || height !== initial[j].height)) return false;
        }
      }
      return true;
    });
    assert.ok(await menuSize(), 'El texto de menús y selectores conserva su tamaño al abrir y cerrar (DEC-123)');
    const picker = page.locator('.MuiPickerPopper-paper');
    assert.deepEqual(await picker.evaluate(el => [getComputedStyle(el.parentElement).transform, getComputedStyle(el).borderRadius,
      getComputedStyle(el.firstElementChild).fontSize, getComputedStyle(el.querySelector('li')).fontSize]),
      ['matrix(1, 0, 0, 1, 8, 12)', '8px', '13px', '13px']);
    const papers = await page.locator('.MuiMenu-paper').evaluateAll(els => els.map(el => {
      const style = getComputedStyle(el);
      return [style.borderTopWidth,style.borderRadius,style.boxShadow,el.scrollWidth <= el.clientWidth];
    }));
    assert.deepEqual(papers[0], papers[1]);
    assert.equal(papers[0][0], '1px');
    assert.ok(papers[0][3]);
    const selected = page.locator('[role="option"][aria-selected="true"]');
    const nested = page.locator('.MuiMenu-paper [role="option"] > p');
    assert.deepEqual(await nested.evaluate(el => {
      const label = getComputedStyle(el), option = getComputedStyle(el.parentElement);
      return [label.fontSize, label.lineHeight === option.lineHeight, label.marginBlockStart, option.overflowWrap];
    }), ['13px', true, '0px', 'anywhere']);
    await selected.focus();
    assert.equal(await selected.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
    await page.evaluate(() => document.documentElement.removeAttribute('data-hhr-worklist-page'));
    assert.equal(await page.locator('.MuiMenu-paper').first().evaluate(el => getComputedStyle(el).borderRadius), '12px');
    assert.equal(await page.locator('.MuiDialog-container').evaluate(el => getComputedStyle(el).transitionDuration), '0.225s');
    await page.evaluate(() => { document.documentElement.dataset.hhrWorklistPage = 'layout'; });
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.deepEqual(await motion(), Array(8).fill(['0s','none']));
    assert.ok(await menuSize());
    await page.setViewportSize({width:280, height:320});
    assert.ok(await page.getByRole('dialog').evaluate(el => el.clientWidth <= innerWidth - 24 &&
      el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight));
    await page.evaluate(() => window.worklist.dispose());
    assert.equal(await page.locator('[data-hhr-menu-list],[data-hhr-menu-item],[data-hhr-drawer-tools]').count(), 0);
  }
  await page.close();
}
