// Render the fictional Alta and Ejecución de cuidados with the presentation declared by a revision.
// With WORKTREE it also checks that both read in the language of the summary (docs/estilo-ficha.md).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { dischargeDialog, otherViewPage } from './other-views-visual-fixture.mjs';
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

async function captureDischarge(browser, assets, directory, verifyWorktree) {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    await page.setContent(otherViewPage('discharge', {step:1}));
    await settle(page);
    await mountFicha(page, assets, {});
    await settle(page);
    await page.screenshot({path:path.join(directory, width + '-alta-tratamiento.png'), fullPage:true});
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
      assert.equal(await dialog.getByRole('tab').count(), 3);
      if (width === 390) {
        await dialog.evaluate(paper => paper.style.setProperty('--hhr-ficha-sans', 'monospace'));
        const wide = await readDischargeDialog(dialog);
        assert.ok(wide.fits && wide.labels, 'Indicaciones cabe con una letra más ancha: ' + JSON.stringify(wide));
      }
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'off'})));
      await settle(page);
      assert.equal(await page.locator('[data-hhr-discharge]').count(), 0, 'Al desactivar Compacto se retiran las marcas de Alta');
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
        'box-shadow:0 11px 15px rgba(0,0,0,.2)}.fx-title{margin:0;padding:16px 24px;font:500 20px/1.6 Arial}</style>');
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
    assert.deepEqual([form.corner, form.title], ['12px', '15px/600'], 'Un formulario de Eloísa toma el lenguaje de la vista: ' + JSON.stringify(form));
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
              <textarea class="MuiInputBase-input" rows="10" style="width:100%;border:0;resize:none"></textarea><fieldset class="MuiOutlinedInput-notchedOutline" style="position:absolute;inset:0;margin:0;border:1px solid #ccc"></fieldset></div></div>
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
