// Render the fictional Alta and Ejecución de cuidados with the presentation declared by a revision.
// With WORKTREE it also checks that both read in the language of the summary (docs/estilo-ficha.md).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { date, dischargeDialog, nativeConfirmationStyle, otherViewPage, pendingChangesBar, signaturePatient, signaturePatientBar,
  signatureReview, signingLabel, unchangedSections } from './other-views-visual-fixture.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';
import { assertPalette, assertQuality } from './visual-quality.mjs';

// What makes a view read like the summary, measured as it is painted.
const read = page => page.evaluate(() => {
  const main = document.querySelector('main'), look = el => getComputedStyle(el), box = el => el.getBoundingClientRect();
  const shown = el => el.getClientRects().length && look(el).visibility !== 'hidden';
  const cards = [...main.querySelectorAll('.MuiPaper-root')].filter(el => shown(el) && box(el).width > 200 && !el.parentElement.closest('.MuiPaper-root'));
  const buttons = [...main.querySelectorAll('.MuiButton-contained,.MuiButton-outlined')].filter(shown).map(button => {
    const style = look(button);
    return [button.textContent.trim(), [style.backgroundColor, style.borderTopWidth, style.borderTopLeftRadius, Math.round(box(button).height), style.fontSize, style.textTransform].join(' | ')];
  });
  return {view:main.getAttribute('data-hhr-ficha-view'), title:(title => title && look(title).fontSize + '/' + look(title).fontWeight)(main.querySelector('h6')),
    corners:[...new Set(cards.map(card => look(card).borderTopLeftRadius))], shadows:cards.filter(card => look(card).boxShadow !== 'none').length,
    buttons, switches:[...main.querySelectorAll('.MuiSwitch-root')].filter(shown).map(el => Math.round(box(el).height)),
    fields:[...main.querySelectorAll('.MuiOutlinedInput-root')].filter(shown).map(el => Math.round(box(el).height)),
    cells:[...new Set([...main.querySelectorAll('td')].filter(shown).map(cell => look(cell).fontSize))],
    upper:[...main.querySelectorAll('*')].filter(el => shown(el) && look(el).textTransform === 'uppercase').length,
    labels:[...main.querySelectorAll('.MuiInputLabel-root')].filter(shown).map(label => {
      const field = label.parentElement.querySelector('.MuiOutlinedInput-root'); const a = box(label), b = box(field);
      if (main.getAttribute('data-hhr-ficha-view') === 'discharge') return a.bottom <= b.top && a.left === b.left;
      return a.top >= b.top - 10 && a.bottom <= b.bottom + 2 && a.left >= b.left;
    })};
});

async function verify(page, view) {
  const shown = await read(page);
  const name = view === 'discharge' ? 'Alta' : 'Ejecución de cuidados';
  assert.equal(shown.view, view === 'discharge' ? 'discharge' : 'care-execution', `${name}: la presentación nombra la vista`);
  assert.equal(shown.title, '15px/600', `${name}: su título mide como los del Resumen`);
  assert.deepEqual([shown.corners, shown.shadows], [['8px'], 0], `${name}: sus tarjetas tienen la esquina de la vista y no flotan: ` + JSON.stringify(shown.corners));
  assert.deepEqual([...new Set(shown.buttons.map(([, look]) => look))], ['rgba(0, 0, 0, 0) | 1px | 6px | 26 | 12px | none'], `${name}: un solo botón: ` + JSON.stringify(shown.buttons));
  assert.equal(shown.upper, 0, `${name}: nada en mayúsculas`);
  assert.ok(shown.switches.every(height => height <= 29), `${name}: los interruptores miden como los del Resumen: ` + shown.switches);
  assert.ok(shown.fields.every(height => height <= 34), `${name}: los campos tienen la altura de una línea: ` + shown.fields);
  assert.ok(shown.labels.every(Boolean), `${name}: el nombre de cada campo queda sobre su campo: ` + JSON.stringify(shown.labels));
  if (view === 'care-plan-execute') assert.deepEqual(shown.cells, ['13px'], 'Ejecución de cuidados: las celdas a la letra del Resumen: ' + shown.cells);
  else {
    assert.equal(await page.getByRole('checkbox', {name:'Traslado en ambulancia*'}).count(), 1, 'El interruptor conserva su etiqueta');
    assert.equal(await page.locator('main').getByText('Traslado en ambulancia*', {exact:true}).evaluateAll(labels =>
      labels.filter(label => label.getClientRects().length).length), 1, 'El traslado se rotula una sola vez (DEC-035)');
    const transport = page.getByRole('checkbox', {name:'Traslado en ambulancia*'});
    await transport.press('Space');
    assert.ok(await transport.isChecked(), 'El interruptor original responde al teclado');
  }
  await assertQuality(page, name, assert);
  await assertPalette(page, name, assert);
  // Outside the compact view, Eloísa's look comes back.
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'off'})));
  await settle(page);
  const native = await read(page);
  assert.ok(native.view === null && native.corners.includes('12px'), `${name}: al desactivar la vista vuelve el aspecto de Eloísa`);
}

const readDischargeDialog = dialog => dialog.evaluate(paper => {
  const rect = paper.getBoundingClientRect(), content = paper.querySelector('.MuiDialogContent-root');
  return { scope:paper.getAttribute('data-hhr-discharge'),
    viewport:innerWidth, bounds:[rect.left, rect.top, rect.right, rect.bottom],
    overflow:content.scrollWidth - content.clientWidth,
    fits:rect.x >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && content.scrollWidth <= content.clientWidth + 1,
    labels:[...paper.querySelectorAll('.MuiInputLabel-root')].every(label =>
      label.getBoundingClientRect().bottom <= label.nextElementSibling.getBoundingClientRect().top) };
});

const readCompactForm = dialog => dialog.evaluate(paper => {
  const style = el => getComputedStyle(el), footer = paper.querySelector('[data-hhr-form-footer]');
  const button = footer?.querySelector('.MuiButton-root');
  const metrics = el => Math.round(el.getBoundingClientRect().height);
  return {surface:[style(paper).borderRadius, style(paper).boxShadow, style(paper.querySelector('.MuiDialogContent-root')).paddingInlineStart],
    footer:footer && [style(footer).paddingBlockStart, style(footer).borderBlockStartWidth, style(footer).justifyContent, metrics(button)],
    fields:[...paper.querySelectorAll('.MuiOutlinedInput-root:not(.MuiInputBase-multiline)')].map(metrics),
    icons:[...paper.querySelectorAll('.MuiSelect-icon,.MuiInputAdornment-root .MuiIconButton-root svg')].map(metrics)};
});
const formSurface = ['8px', 'rgba(17, 38, 34, 0.18) 0px 12px 36px 0px', '16px'];

async function captureDischarge(browser, assets, directory, verifyWorktree) {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width, height:900}, hasTouch:width === 390, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    await page.setContent(otherViewPage('discharge', {step:1}));
    await settle(page);
    await mountFicha(page, assets, {});
    await settle(page);
    // A full-page capture resizes the viewport and resets Chromium's touch emulation.
    await page.screenshot({path:path.join(directory, width + '-alta-tratamiento.png'), fullPage:width === 1440});
    if (verifyWorktree) {
      const layout = await page.locator('[data-hhr-discharge="fields"]').evaluate(grid => {
        const pos = element => { const {left, top, width} = element.getBoundingClientRect(); return [left, top, width]; };
        return { fields:[...grid.children].map(pos), grid:pos(grid), overflow:document.documentElement.scrollWidth > innerWidth,
          labels:[...grid.querySelectorAll('label')].every(label => label.getBoundingClientRect().bottom <= label.nextElementSibling.getBoundingClientRect().top) };
      });
      const [admission, diagnosis, associated, evolution] = layout.fields;
      assert.ok(!layout.overflow && layout.labels && layout.fields.length === 8 && associated[2] === layout.grid[2] && evolution[2] === layout.grid[2],
        'Alta mantiene los rótulos visibles y toda la línea de evolución (DEC-035): ' + JSON.stringify(layout));
      assert.equal(admission[1] === diagnosis[1], width === 1440, 'Los campos pasan de dos columnas a una cuando falta ancho');
      assert.equal(await page.locator('[aria-current="step"]').textContent().then(text => text.replace(/^\s*2\s*/, '').trim()), 'Tratamiento');
      const associatedField = page.getByRole('textbox', {name:'Diagnósticos asociados*'});
      await associatedField.fill('Diagnóstico asociado de prueba.');
      await associatedField.press('Tab');
      assert.ok(await page.getByRole('textbox', {name:'Evolución*'}).evaluate(field => field === document.activeElement),
        'Las columnas conservan el orden de escritura con el teclado');
      await page.getByRole('textbox', {name:'Evolución*'}).press('Shift+Tab');
      assert.equal(await associatedField.inputValue(), 'Diagnóstico asociado de prueba.');
      assert.ok(await associatedField.locator('..').locator('fieldset').evaluate(outline =>
        getComputedStyle(outline).borderTopColor === 'rgb(8, 107, 99)'), 'El campo conserva el anillo de foco');
    }

    await page.getByRole('button', {name:'Generar receta de alta'}).focus();
    await page.evaluate(html => {
      document.body.insertAdjacentHTML('beforeend', html);
      document.querySelector('.fixture-rx [aria-label="Cerrar"]').focus();
    }, dischargeDialog());
    await settle(page);
    await page.screenshot({path:path.join(directory, width + '-alta-indicaciones.png')});
    if (verifyWorktree) {
      const dialog = page.getByRole('dialog');
      const layout = await readDischargeDialog(dialog);
      assert.ok(layout.scope === 'prescription-dialog' && layout.fits && layout.labels,
        'En Alta, Indicaciones cabe con sus rótulos visibles (DEC-035): ' + JSON.stringify(layout));
      const calendar = date('fixture-form-date', 'Fecha de prueba', '30/11/2026');
      await dialog.locator('[data-hhr-form-footer]').evaluate((footer, html) => footer.insertAdjacentHTML('beforebegin', html), calendar);
      const form = await readCompactForm(dialog), control = width === 1440 ? 32 : 44;
      assert.deepEqual(form.surface, formSurface, 'Indicaciones de Alta comparte borde, sombra e inset con la firma (DEC-045)');
      assert.deepEqual(form.footer, ['9px', '1px', 'flex-end', control], 'El pie de Alta se lee como el de Confirmar firma (DEC-045)');
      assert.ok(form.icons.join() === '16,16' && form.fields.length > 0 && form.fields.every(height => height === control),
        'Los campos de una línea, el calendario y el selector comparten tamaño (DEC-045): ' + JSON.stringify(form));
      await dialog.locator('#fixture-form-date').evaluate(field => field.closest('.MuiTextField-root').remove());
      assert.equal(await dialog.getByRole('tab').count(), 3);
      if (width === 390) {
        await dialog.evaluate(paper => paper.style.setProperty('--hhr-ficha-sans', 'monospace'));
        const wide = await readDischargeDialog(dialog);
        assert.ok(wide.fits && wide.labels, 'Indicaciones cabe con una letra más ancha: ' + JSON.stringify(wide));
      }
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'off'})));
      await settle(page);
      assert.equal(await page.locator('[data-hhr-discharge]').count(), 0, 'Al desactivar Compacto se retiran las marcas de Alta');
      assert.equal(await page.locator('[data-hhr-form-footer]').count(), 0, 'El pie de Alta recupera su estilo nativo al salir de Compacto (DEC-045)');
      if (width === 1440) {
        await page.evaluate(html => {
          document.querySelector('.fixture-rx').remove();
          document.body.insertAdjacentHTML('beforeend', html);
          document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'compact'}));
        }, dischargeDialog('Observaciones'));
        await settle(page);
        assert.equal(await page.getByRole('dialog').getAttribute('data-hhr-discharge'), null, 'Los demás diálogos mantienen su aspecto');
      }
    }
    await page.close();
  }
}

async function captureConfirmations(browser, assets, directory, verifyWorktree) {
  for (const [width, height, hasTouch] of [[1440, 900, false], [320, 360, true]]) {
    const page = await browser.newPage({viewport:{width, height}, hasTouch, deviceScaleFactor:1, locale:'es-CL'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const fixtureUrl = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' + (hasTouch ? '-nurse' : '') + '/1';
    await page.route('**/*', route => route.request().url() === fixtureUrl
      ? route.fulfill({contentType:'text/html; charset=utf-8', body:summaryPage()}) : route.abort());
    await page.goto(fixtureUrl);
    await page.evaluate(html => document.getElementById('menu-app-bar-element').insertAdjacentHTML('afterbegin', html), signaturePatientBar);
    await page.addStyleTag({content:nativeConfirmationStyle});
    await mountFicha(page, assets);
    await page.evaluate(({bar, review, signing}) => {
      const stack = document.querySelector('main > .MuiStack-root');
      stack.insertAdjacentHTML('beforeend', bar);
      const nativeBar = stack.lastElementChild;
      const [discard, finish] = nativeBar.querySelectorAll('button');
      const actions = window.fixtureConfirmActions = [];
      window.fixturePendingButtons = [discard, finish];
      discard.onclick = () => { actions.push('descartar'); nativeBar.remove(); };
      finish.onclick = () => {
        actions.push('terminar');
        document.body.insertAdjacentHTML('beforeend', review);
        const portal = document.body.lastElementChild;
        const [back, sign] = portal.querySelectorAll('button');
        const close = action => { actions.push(action); portal.remove(); finish.focus(); };
        back.onclick = () => close('volver');
        sign.onclick = () => {
          actions.push('firmar');
          const [modified, unchanged] = [...portal.querySelector('.MuiDialogContent-root').children].map(group => group.lastElementChild);
          const entries = [...modified.children];
          unchanged.prepend(...entries);
          sign.disabled = true;
          sign.innerHTML = signing;
          window.fixtureSignatureResult = accepted => {
            if (accepted) close('firmada');
            else {
              modified.append(...entries);
              sign.textContent = 'Firmar';
              sign.disabled = false;
            }
          };
        };
        portal.querySelector('[role="dialog"]').focus();
      };
      // The app refreshes the summary after a native update and the dialog observer sees its portal independently.
      window.fichaFixture.refresh();
    }, {bar:pendingChangesBar(), review:signatureReview(), signing:signingLabel});
    await settle(page);
    const bar = page.locator('.fixture-pending .MuiSnackbarContent-root');
    const finish = bar.getByRole('button', {name:'Terminar', exact:true});
    if (verifyWorktree) {
      const fit = await bar.evaluate((el, touch) => {
        const bounds = el.getBoundingClientRect();
        const buttons = [...el.querySelectorAll('button')];
        const message = el.querySelector('.MuiSnackbarContent-message');
        const target = touch ? 44 : 32;
        return { fits:bounds.left >= 0 && bounds.right <= innerWidth && bounds.height <= (touch ? 95 : 50),
          target:buttons.every(button => button.getBoundingClientRect().height >= target),
          horizontal:buttons.every(button => Math.abs(button.getBoundingClientRect().top - buttons[0].getBoundingClientRect().top) < 1),
          copy:getComputedStyle(message, '::before').content,
          native:buttons.every((button, index) => button === window.fixturePendingButtons[index]) };
      }, hasTouch);
      assert.ok(fit.fits && fit.target && fit.horizontal && fit.native && /¿Confirmar los cambios\?/.test(fit.copy),
        'La pregunta breve deja sitio para Descartar y Terminar en la barra nativa (DEC-039): ' + JSON.stringify(fit));
    }
    await bar.screenshot({path:path.join(directory, width + '-confirmar-cambios.png')});
    await finish.press('Enter');
    await settle(page);
    const paper = page.locator('.fixture-signature .MuiDialog-paper');
    await paper.screenshot({path:path.join(directory, width + '-confirmar-firma.png')});
    if (verifyWorktree) {
      const dialog = page.getByRole('dialog', {name:'Confirmar firma', exact:true});
      const sign = dialog.getByRole('button', {name:'Firmar', exact:true});
      const back = dialog.getByRole('button', {name:'Volver', exact:true});
      const disclosure = dialog.getByRole('button', {name:`${unchangedSections.length} secciones sin cambios`});
      const entries = dialog.locator('[data-hhr-signature="unchanged"] [role="list"]');
      const date = 'Fecha y hora: 15-04-2026, 09:12:35';
      const signatureDate = dialog.getByText(date, {exact:true});
      const contextText = `Paciente ${signaturePatient.name}. Diagnóstico ${signaturePatient.diagnosis}.`;
      assert.ok(await signatureDate.isVisible() && await dialog.getByText('Evolución', {exact:true}).isVisible());
      assert.equal(await dialog.getAttribute('aria-description'), contextText, 'La firma identifica al paciente y su diagnóstico (DEC-042)');
      const painted = await dialog.evaluate(el => [getComputedStyle(el.querySelector('h6'), '::after').content,
        getComputedStyle(el.querySelector('[data-hhr-signature="date"]'), '::before').content]);
      assert.ok(painted[0].includes(signaturePatient.name) && painted[1].includes(signaturePatient.diagnosis), 'El contexto se lee en la cabecera');
      assert.equal(await bar.isVisible(), false, 'La pregunta anterior se aparta mientras se revisa la firma');
      assert.equal(await page.locator('#hhr-clinical-operations-bar').isVisible(), false, 'Centro HHR cede el paso a la firma');
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
      assert.equal(await disclosure.getAttribute('aria-controls'), await entries.getAttribute('id'));
      assert.equal(await entries.getByRole('listitem').count(), 0, 'Las secciones sin cambios empiezan plegadas (DEC-040)');
      const scrollport = dialog.locator('[data-hhr-signature="content"]');
      const hint = () => scrollport.evaluate(el => getComputedStyle(el, '::after').opacity);
      assert.equal(await hint(), '0', 'La firma breve se ve sin pista de desplazamiento (DEC-049)');
      const shown = await paper.evaluate(el => ({height:el.getBoundingClientRect().height, overflows:el.scrollHeight > el.clientHeight}));
      assert.ok(!shown.overflows && shown.height <= (hasTouch ? 320 : 290), 'La firma cabe sin desplazarse al abrirla: ' + JSON.stringify(shown));
      await page.keyboard.press('Tab');
      assert.equal(await disclosure.evaluate(el => el === document.activeElement), true, 'Se llega al detalle con Tab');
      await page.keyboard.press('Space');
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'true');
      assert.deepEqual((await entries.getByRole('listitem').allTextContents()).map(name => name.trim()), unchangedSections);
      assert.equal(await entries.evaluate(el => el.scrollWidth <= el.clientWidth), true, 'Los nombres largos caben sin recortes');
      const signBounds = await sign.boundingBox();
      assert.ok(signBounds.y + signBounds.height < height && signBounds.height >= (hasTouch ? 44 : 32),
        'Firmar sigue en pantalla con un área pulsable al abrir todo el detalle (DEC-040)');
      if (hasTouch) {
        await settle(page);
        assert.equal(await hint(), '1', 'La firma indica que quedan secciones debajo (DEC-049)');
        await scrollport.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await settle(page);
        assert.equal(await hint(), '0', 'La firma llega al final con el pie a la vista (DEC-049)');
        await scrollport.evaluate(el => { el.scrollTop = 0; });
      }
      await page.keyboard.press('Enter');
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
      await disclosure.click();
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'true');
      await paper.screenshot({path:path.join(directory, width + '-confirmar-firma-detalle.png')});
      await back.click();
      await settle(page);
      assert.ok(await bar.isVisible(), 'Volver devuelve la barra de cambios a su lugar');
      assert.ok(await page.locator('#hhr-clinical-operations-bar').isVisible(), 'Centro HHR reaparece al cerrar la firma');
      await finish.click();
      await settle(page);
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false', 'Una nueva firma vuelve a abrir con el detalle plegado');
      assert.equal(await sign.getAttribute('type'), 'submit');
      await sign.click();
      await settle(page);
      const signing = dialog.getByRole('button', {name:'Firmando', exact:true});
      const unchangedWhileSigning = dialog.getByRole('button', {name:`${unchangedSections.length + 1} secciones sin cambios`});
      assert.ok(await signing.isDisabled() && await signing.getByRole('progressbar').isVisible());
      assert.equal(await paper.getAttribute('data-hhr-signature'), 'paper', 'La firma mantiene la vista compacta en «Firmando» (DEC-041)');
      assert.equal(await dialog.getAttribute('aria-description'), contextText, 'El contexto sigue visible durante la firma');
      assert.equal(await unchangedWhileSigning.getAttribute('aria-expanded'), 'false');
      assert.equal(await dialog.getByText('Modificaste:', {exact:true}).isVisible(), false, 'El bloque vacío cede su espacio');
      assert.equal(await bar.isVisible(), false, 'El aviso anterior sigue oculto durante la firma');
      await paper.screenshot({path:path.join(directory, width + '-firmando.png')});
      await page.addScriptTag({content:await assets.source('ficha/hhr-ficha-dialogs.js')});
      await settle(page);
      assert.equal(await dialog.getAttribute('aria-description'), contextText, 'Una reinyección anuncia el contexto una vez (DEC-042)');
      assert.ok(await signing.isDisabled(), 'La reinyección conserva el estado nativo en curso');
      await page.evaluate(() => window.fixtureSignatureResult(false));
      await settle(page);
      assert.ok(await sign.isEnabled() && await disclosure.isVisible(), 'Si Eloísa vuelve a permitir firmar, conserva la confirmación');
      await sign.click();
      await settle(page);
      await page.evaluate(() => window.fixtureSignatureResult(true));
      await settle(page);
      assert.equal(await paper.count(), 0, 'El cierre nativo deja la ficha a la vista');
      assert.equal(await page.locator('html').getAttribute('data-hhr-signature-active'), null);
      await bar.getByRole('button', {name:'Descartar'}).click();
      assert.deepEqual(await page.evaluate(() => window.fixtureConfirmActions), ['terminar', 'volver', 'terminar', 'firmar', 'firmar', 'firmada', 'descartar'],
        'Eloísa conserva cada acción del flujo, incluido un reintento tras su respuesta');
      await page.evaluate(({review, other}) => {
        document.querySelector('main > .MuiStack-root').insertAdjacentHTML('beforeend', other);
        document.body.insertAdjacentHTML('beforeend', review);
        window.fichaFixture.refresh();
      }, {review:signatureReview({modified:['Evolución', 'Signos vitales'], unchanged:['Examen físico']}), other:pendingChangesBar('Otro aviso')});
      await settle(page);
      assert.equal(await dialog.getByRole('button', {name:'1 sección sin cambios'}).count(), 1, 'La cantidad se toma de cada firma');
      assert.ok(await dialog.getByText('Signos vitales', {exact:true}).isVisible(), 'Cada sección modificada queda a la vista');
      assert.equal(await bar.getAttribute('data-hhr-pending-changes'), null, 'Los otros avisos de Eloísa conservan su presentación');
      await page.evaluate(() => {
        const map = window.HhrEloisaMap;
        map.barDiagnosisLabel(document).nextElementSibling.textContent = ': —';
      });
      await settle(page);
      assert.equal(await signatureDate.getAttribute('data-hhr-signature-diagnosis'), null, 'Una cabecera sin diagnóstico queda sin ese rótulo');
      await page.evaluate(() => {
        history.replaceState(null, '', location.pathname.replace(/\/1$/, '/2'));
        document.querySelector(window.HhrEloisaMap.select.barName).textContent = 'Paciente de otro episodio';
        window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      });
      await settle(page);
      assert.equal(await dialog.getAttribute('aria-description'), null, 'Un cuadro abierto no toma el contexto del siguiente episodio (DEC-042)');
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'off'})));
      await settle(page);
      assert.equal(await paper.getAttribute('aria-labelledby'), 'fixture-native-dialog-id');
      assert.ok(await paper.getByText('Examen físico', {exact:true}).isVisible(), 'Eloísa original muestra su lista entera');
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
}

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-other-views.mjs <ref|WORKTREE> <directorio>');
const assets = await fichaAssets(revision);
await mkdir(directory, {recursive:true});
const browser = await chromium.launch();
try {
  for (const view of ['discharge', 'care-plan-execute']) {
    const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(otherViewPage(view));
    await settle(page);
    await mountFicha(page, assets, {});
    await settle(page);
    await page.screenshot({path:path.join(directory, '1440-' + (view === 'discharge' ? 'alta' : 'ejecucion') + '.png')});
    if (revision === 'WORKTREE') await verify(page, view);
    if (errors.length) throw Error(errors.join('\n'));
    await page.close();
  }
  await captureDischarge(browser, assets, directory, revision === 'WORKTREE');
  await captureConfirmations(browser, assets, directory, revision === 'WORKTREE');
  // Eloísa's confirmations, with the structure read in its code (27-11-2026): one MUI dialog with a title, a
  // sentence and its actions, the action contained and «SALIR» in words. A dialog with a field is a form.
  if (revision === 'WORKTREE') {
    const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    await page.setContent(otherViewPage('discharge'));
    await settle(page);
    await mountFicha(page, assets, {});
    await page.evaluate(() => {
      const dialog = (id, body, actions) => `<div class="MuiDialog-root MuiModal-root" role="presentation" id="${id}"><div class="MuiBackdrop-root" style="position:fixed;inset:0;background:rgba(0,0,0,.5)"></div>
        <div class="MuiDialog-container" style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center"><div class="MuiPaper-root MuiDialog-paper fx-paper" role="dialog" aria-labelledby="${id}-title">
          <h2 class="MuiTypography-root MuiDialogTitle-root fx-title" id="${id}-title"><p class="MuiTypography-root" style="margin:0">Validar tratamiento</p></h2>
          <div class="MuiDialogContent-root" style="padding:20px 24px">${body}</div>
          <div class="MuiDialogActions-root" style="display:flex;justify-content:flex-end;padding:8px">${actions}</div></div></div></div>`;
      // MUI's look comes from its classes (emotion), not from style attributes: so here, for the view to meet it as on the page.
      document.head.insertAdjacentHTML('beforeend', '<style>.fx-paper{max-width:600px;margin:32px;border-radius:16px;background:#fff;' +
        'box-shadow:0 11px 15px rgba(0,0,0,.2)}.fx-title{margin:0;padding:16px 24px;font:500 20px/1.6 Arial}' +
        '.fx-paper .MuiOutlinedInput-notchedOutline{position:absolute;inset:0;margin:0;border:1px solid #ccc;pointer-events:none}</style>');
      const button = (text, kind) => `<button type="${kind === 'contained' ? 'submit' : 'button'}" class="MuiButtonBase-root MuiButton-root MuiButton-${kind}" style="padding:6px 16px;border:0;border-radius:6px;font:500 14px Arial;${kind === 'contained' ? 'background:#3f9184;color:#fff' : 'background:none;color:#3f9184'}">${text}</button>`;
      document.body.insertAdjacentHTML('beforeend', dialog('confirm', '<p class="MuiTypography-root MuiDialogContentText-root" style="margin:0;font:16px/1.5 Arial;color:rgba(0,0,0,.6)">Declaro haber revisado el tratamiento de prueba.</p>',
        button('CONTINUAR', 'contained') + button('SALIR', 'text')) + dialog('form', '<label>Motivo <input type="text"></label>', button('GUARDAR', 'contained') + button('CANCELAR', 'text')));
    });
    await settle(page);
    // A question that deletes: its action in red, and the focus on the way back.
    await page.evaluate(() => {
      const paper = document.querySelector('#confirm .MuiDialog-paper').cloneNode(true);
      paper.querySelector('.MuiDialogTitle-root p').textContent = '¿Eliminar la indicación?';
      paper.querySelector('.MuiDialogContentText-root').textContent = 'La indicación de prueba se eliminará.';
      const [first, second] = paper.querySelectorAll('.MuiButton-root');
      first.textContent = 'ELIMINAR'; second.textContent = 'CANCELAR';
      const root = document.getElementById('confirm').cloneNode(false);
      root.id = 'delete';
      root.append(paper);
      document.body.append(root);
    });
    await settle(page);
    const look = await page.evaluate(() => [...document.querySelectorAll('.MuiDialog-paper')].map(paper => {
      const style = el => getComputedStyle(el), title = paper.querySelector('.MuiDialogTitle-root'), text = paper.querySelector('.MuiDialogContentText-root,label');
      return {corner:style(paper).borderTopLeftRadius, width:Math.round(paper.getBoundingClientRect().width), title:style(title).fontSize + '/' + style(title).fontWeight, text:style(text).fontSize,
        buttons:[...paper.querySelectorAll('.MuiButton-root')].map(button => [style(button).textTransform, style(button).backgroundColor, style(button).borderTopColor, style(button).color].join(' | '))};
    }));
    const [confirm, form] = look;
    assert.deepEqual([confirm.corner, confirm.title, confirm.text], ['8px', '15px/600', '13px'], 'Una confirmación de Eloísa se lee como el Resumen: ' + JSON.stringify(confirm));
    assert.ok(confirm.width <= 480, 'y no ocupa más que su pregunta: ' + confirm.width);
    assert.deepEqual(confirm.buttons, ['lowercase | rgba(0, 0, 0, 0) | rgb(196, 216, 209) | rgb(40, 95, 89)', 'lowercase | rgba(0, 0, 0, 0) | rgba(0, 0, 0, 0) | rgb(74, 74, 74)'],
      'Lo que pide lleva una línea; volver, solo sus palabras; ninguna en mayúsculas: ' + JSON.stringify(confirm.buttons));
    // A form reads in the view's language (owner, 29-11-2026): its corner, its title, its buttons in words.
    assert.deepEqual([form.corner, form.title], ['8px', '15px/600'], 'Un formulario de Eloísa toma el lenguaje de la vista: ' + JSON.stringify(form));
    assert.deepEqual(form.buttons.map(button => button.split(' | ')[0]), ['none', 'none'], 'Sus botones, en palabras: ' + JSON.stringify(form.buttons));
    const danger = await page.evaluate(() => {
      const paper = document.querySelector('#delete .MuiDialog-paper'), [remove, cancel] = paper.querySelectorAll('.MuiButton-root');
      return {marked:remove.dataset.hhrConfirm, ink:getComputedStyle(remove).color, focus:document.activeElement === cancel};
    });
    assert.deepEqual(danger, {marked:'danger', ink:'rgb(198, 40, 40)', focus:true}, 'Eliminar va en rojo y el foco queda en Cancelar: ' + JSON.stringify(danger));
    await page.evaluate(() => document.getElementById('delete').remove());
    // Eloísa's form, as saved pages draw it (29-11-2026): a heading stack with its title and three tools, a divider,
    // the content with its field and its buttons.
    await page.evaluate(() => {
      document.getElementById('form').hidden = true;
      const tool = name => `<button type="button" aria-label="${name}" class="MuiButtonBase-root MuiIconButton-root"><svg class="MuiSvgIcon-root" viewBox="0 0 24 24" width="24" height="24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor"/></svg></button>`;
      document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root MuiModal-root" role="presentation" id="note">
        <div class="MuiDialog-container" style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.4)">
        <div class="MuiPaper-root MuiDialog-paper fx-paper" role="dialog" aria-labelledby="form-dialog-title" style="width:720px">
          <div class="MuiStack-root" style="display:flex;justify-content:space-between"><h2 class="MuiTypography-root MuiDialogTitle-root fx-title" id="form-dialog-title">Evolución</h2>
            <div class="MuiStack-root" style="display:flex">${tool('minimize-form')}${tool('maximize-form')}${tool('close-form')}</div></div>
          <hr class="MuiDivider-root">
          <div class="MuiDialogContent-root"><form class="MuiStack-root" style="display:grid;gap:12px">
            <div class="MuiFormControl-root MuiTextField-root"><div class="MuiInputBase-root MuiOutlinedInput-root MuiInputBase-multiline" style="position:relative;padding:12px">
              <textarea class="MuiInputBase-input MuiOutlinedInput-input" rows="10" style="width:100%;border:0;resize:none"></textarea><fieldset class="MuiOutlinedInput-notchedOutline"></fieldset></div></div>
            <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-text">Cancelar</button>
              <button type="submit" class="MuiButtonBase-root MuiButton-root MuiButton-contained">Guardar</button></div></form></div></div></div></div>`);
    });
    await settle(page);
    const note = page.locator('#note textarea');
    await note.click();
    await note.pressSequentially('Paciente estable.');
    const heading = await page.evaluate(() => {
      const title = document.getElementById('form-dialog-title'), counter = document.querySelector('#note [data-hhr-chars]');
      return {context:title.dataset.hhrFormContext, after:getComputedStyle(title, '::after').content, chars:counter?.dataset.hhrChars,
        save:getComputedStyle(document.querySelector('#note .MuiButton-contained')).backgroundColor};
    });
    assert.match(heading.context, /^\d{2}:\d{2}$/, 'El encabezado dice la hora en que se abrió (y el paciente, si la barra lo muestra): ' + JSON.stringify(heading));
    assert.equal(heading.chars, '17 caracteres', 'El texto dice cuántos caracteres tiene: ' + JSON.stringify(heading));
    assert.equal(heading.save, 'rgb(40, 95, 89)', 'Guardar es el único botón en verde');
    const formLook = await readCompactForm(page.locator('#note .MuiDialog-paper'));
    assert.deepEqual(formLook.surface, formSurface, 'Evolución comparte borde, sombra e inset con la firma (DEC-045)');
    assert.deepEqual(formLook.footer, ['9px', '1px', 'flex-end', 32], 'El guardado de Evolución se ubica en el pie de acciones (DEC-045)');
    await page.screenshot({path:path.join(directory, '1440-formulario.png')});
    await page.evaluate(() => { document.getElementById('note').remove(); document.getElementById('form').hidden = false; });
    await assertQuality(page, 'Confirmación de Eloísa', assert, '#confirm .MuiDialog-paper');
    await page.evaluate(() => document.getElementById('form').remove());
    await page.screenshot({path:path.join(directory, '1440-confirmacion.png')});
    await page.close();
  }
} finally {
  await browser.close();
}
