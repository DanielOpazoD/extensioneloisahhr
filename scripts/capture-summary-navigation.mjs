import assert from 'node:assert/strict';
import path from 'node:path';
import { settle } from './ficha-capture-harness.mjs';
import { refresh } from './capture-summary-reading.mjs';

export async function verifyFixedTableHeads(page, directory) {
  // Give even the last table enough room to go past the tabs in this short fixture.
  const previousPadding = await page.evaluate(() => {
    const previous = document.body.style.paddingBlockEnd;
    document.body.style.paddingBlockEnd = '100vh';
    return previous;
  });
  for (const [id, name] of [['medicationEntrySection', 'farmacos'], ['procedureEntrySection', 'procedimientos']]) {
    const head = page.locator(`#${id} thead`).first();
    const readHead = () => head.evaluate(el => {
      const tabs = document.querySelector('[data-hhr-ficha-primary]');
      const edge = (tabs.closest('.MuiAppBar-root') || tabs).getBoundingClientRect().bottom;
      const box = el.getBoundingClientRect();
      return {position:getComputedStyle(el).position, shadow:getComputedStyle(el, '::after').opacity,
        top:box.top - edge, bottom:box.bottom - edge};
    });
    await page.evaluate(() => scrollTo(0, 0));
    await settle(page);
    const before = await readHead();
    assert.ok(before.position === 'sticky' && before.shadow === '0' && before.top > 50,
      `El encabezado de ${name} empieza en su tabla (DEC-048): ${JSON.stringify(before)}`);
    await head.evaluate(el => {
      const edge = parseFloat(getComputedStyle(el).insetBlockStart), box = el.getBoundingClientRect();
      const distance = Math.min(28, el.closest('table').getBoundingClientRect().bottom - box.bottom - 3);
      scrollTo({top:scrollY + box.top - edge + distance, behavior:'instant'});
    });
    await settle(page);
    const pinned = await readHead();
    assert.ok(Math.abs(pinned.top) <= 1 && pinned.shadow === '1',
      `El encabezado de ${name} se fija bajo las pestañas y dibuja su sombra (DEC-048): ${JSON.stringify(pinned)}`);
    await page.screenshot({path:path.join(directory, `1440-encabezado-${name}.png`), animations:'disabled'});
    const restored = await page.locator(`#${id} tbody tr:first-child button:enabled`).first().evaluate(button => {
      const header = button.closest('table').tHead;
      const gap = () => button.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
      const before = gap();
      button.focus();
      const after = gap();
      button.blur();
      return {before, after};
    });
    assert.ok(restored.before < 0 && restored.after >= 0,
      `El foco de ${name} queda visible debajo del encabezado (DEC-048): ${JSON.stringify(restored)}`);
    await head.evaluate(el => scrollTo({top:scrollY + el.closest('table').getBoundingClientRect().bottom + 25, behavior:'instant'}));
    await settle(page);
    const after = await readHead();
    assert.ok(after.bottom < -5, `Al terminar ${name}, su encabezado y sombra salen de la franja visible (DEC-048): ${JSON.stringify(after)}`);
  }
  await page.evaluate(value => { document.body.style.paddingBlockEnd = value; scrollTo(0, 0); }, previousPadding);
  await settle(page);
}

// One ⋮ for every menu of the ficha, and «Sin datos» read on the line of the heading of the signs (DEC-120).
export async function verifyQuietLines(page, width) {
  const look = await page.evaluate(() => {
    const box = el => el.getBoundingClientRect(), center = el => box(el).top + box(el).height / 2;
    const icon = el => (style => [style.maskImage || style.webkitMaskImage, style.width, style.height])(getComputedStyle(el, '::before'));
    const reports = document.querySelector('#hhr-daily-reports'), more = document.querySelector('#evolution [data-hhr-evo-action="more"]');
    const frame = document.querySelector('[data-hhr-round="frame"]'), signs = frame.querySelector(':scope > [data-hhr-round="vitals"]');
    const heading = getComputedStyle(frame, '::before'), lead = frame.querySelector('[data-hhr-round-tile="lead"]');
    // «Sin datos» is drawn by the frame on the row of the signs: its box starts at the top of that row plus its margin.
    const top = box(signs).top + parseFloat(heading.marginTop), bottom = top + parseFloat(heading.height);
    return {
      reports:{text:reports.textContent, border:getComputedStyle(reports).borderTopColor, icon:icon(reports), more:more && icon(more)},
      heading:{content:heading.content, center:Math.round((top + bottom) / 2), title:Math.round(center(signs.querySelector('.MuiCardHeader-title'))),
        leadTop:lead && Math.round(box(lead).top), bottom:Math.round(bottom)},
    };
  });
  const {reports, heading} = look;
  assert.ok(reports.text === '' && reports.border === 'rgba(0, 0, 0, 0)' && reports.more && reports.icon[0] === reports.more[0] && reports.icon[0] !== 'none' &&
    reports.icon[1] === '16px' && reports.icon[2] === '16px',
    `A ${width} px el menú que sigue a las pestañas es el mismo ⋮ de Evolución, de 16 px y sin borde (DEC-016, DEC-120): ` + JSON.stringify(reports));
  assert.ok(heading.content === '"Sin datos"' && Math.abs(heading.center - heading.title) <= 1 && heading.leadTop !== null && Math.abs(heading.leadTop - heading.bottom) <= 1,
    `A ${width} px «Sin datos» se lee en la línea del título de Signos vitales y su primer grupo sigue debajo (DEC-120): ` + JSON.stringify(heading));
}

export async function verifyDailyMenu(page) {
  const reports = page.getByRole('button',{name:'Informes del día'});
  const daily = page.locator('.daily form input');
  const medication = page.locator('#fixture-print');
  const menu = page.getByRole('menu', {name:'Informes del día'});
  assert.ok(await reports.isVisible() && await daily.isHidden() && await medication.isHidden());
  // MUI can leave a detached body portal hidden when it closes while React remounts the summary.
  const coveredButton = await reports.elementHandle();
  await page.evaluate(() => {
    document.querySelector('main').setAttribute('inert', '');
    for (const id of ['hhr-daily-reports', 'hhr-daily-reports-menu']) document.getElementById(id).setAttribute('aria-hidden', 'true');
  });
  await refresh(page);
  assert.ok(await reports.isHidden());
  assert.equal(await coveredButton.getAttribute('aria-hidden'), 'true');
  await coveredButton.dispose();
  await page.evaluate(() => document.querySelector('main').removeAttribute('inert'));
  await refresh(page);
  assert.ok(await reports.isVisible(), 'Informes vuelve al árbol de accesibilidad al cerrar la capa de Rayen');
  const shift = await reports.evaluate(button => {
    const rail = document.querySelector('[data-hhr-report-tabs]');
    const last = [...rail.querySelectorAll('[role="tab"]')].at(-1);
    const center = el => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; };
    const padding = rail.style.paddingBottom;
    rail.style.setProperty('padding-bottom', '30px', 'important');
    const error = Math.abs(center(button) - center(last));
    rail.style.paddingBottom = padding;
    return error;
  });
  assert.ok(shift < 2, 'Informes del día permanece centrado al cambiar la altura de la barra (DEC-120)');
  await page.evaluate(() => {
    window.fixtureReports = [];
    const push = name => () => window.fixtureReports.push(name);
    document.querySelector('#fixture-print').addEventListener('click',push('indicaciones'));
    document.querySelector('[data-hhr-print-caption="Imprimir recetón"]').addEventListener('click',push('recetón'));
    document.querySelector('.daily form').addEventListener('submit', event => {
      event.preventDefault();
      window.fixtureReports.push(event.target.querySelector('input').value);
    });
  });
  const popup = page.locator('#hhr-daily-reports-menu');
  const checkPosition = async () => {
    const [button, box] = await Promise.all([reports.boundingBox(), popup.boundingBox()]);
    const viewport = page.viewportSize();
    const left = Math.min(button.x, viewport.width - box.width - 6);
    assert.ok(Math.abs(box.y - button.y - button.height - 4) < 1 && Math.abs(box.x - left) < 1,
      'El menú se abre junto al botón visible de informes (DEC-059): ' + JSON.stringify({button,box}));
    assert.ok(box.x >= 6 && box.x + box.width <= viewport.width - 6 && box.y + box.height <= viewport.height - 6);
  };
  // No implicit CSS anchor, as on hosts where the browser cannot resolve the invoker.
  await popup.evaluate(el => el.showPopover());
  await checkPosition();
  await popup.evaluate(el => el.hidePopover());
  await reports.click();
  await menu.waitFor();
  await checkPosition();
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Resumen diario del paciente','Imprimir indicaciones del día']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.fixtureReports), ['indicaciones']);
  await reports.press('ArrowDown');
  await checkPosition();
  await page.keyboard.press('Enter');
  await daily.waitFor();
  assert.ok(await daily.evaluate(el => el === document.activeElement));
  await daily.fill('14/04/2026');
  await page.locator('.daily form button[type="submit"]').click();
  await daily.press('Escape');
  assert.ok(await daily.isHidden());
  assert.ok(await reports.evaluate(el => el === document.activeElement));
  assert.deepEqual(await page.evaluate(() => window.fixtureReports), ['indicaciones','14/04/2026']);
  await reports.click();
  await page.keyboard.press('Escape');
  assert.ok(await menu.isHidden() && await reports.evaluate(el => el === document.activeElement));

  // A tab replacement must close the previous menu without detaching the static controls.
  await reports.click();
  await menu.waitFor();
  await page.evaluate(() => {
    const tabs = document.querySelector('[data-hhr-report-tabs]');
    const button = document.querySelector('#fixture-print');
    const replacement = button.cloneNode(true);
    replacement.addEventListener('click', () => window.fixtureReports.push('actual'));
    const observer = new MutationObserver(records => {
      for (const record of records) for (const node of record.removedNodes) {
        if (node.id?.startsWith('hhr-daily-reports')) window.fixtureReports.push('desmontado');
      }
    });
    observer.observe(document.body, {childList:true});
    tabs.replaceWith(tabs.cloneNode(true));
    button.replaceWith(replacement);
  });
  await refresh(page);
  assert.ok(await menu.isHidden() && await reports.isVisible());
  await reports.click();
  await menu.getByRole('menuitem', {name:'Imprimir indicaciones del día'}).click();
  assert.deepEqual(await page.evaluate(() => window.fixtureReports), ['indicaciones','14/04/2026','actual']);
}
