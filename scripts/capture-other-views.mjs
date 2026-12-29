// Render the fictional Alta and Ejecución de cuidados with the presentation declared by a revision.
// With WORKTREE it also checks that both read in the language of the summary (docs/estilo-ficha.md).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { date, dischargeAutocompletePopper, dischargeDialog, dischargeSecondaryDialog, nativeConfirmationStyle, otherViewPage, pendingChangesBar,
  signaturePatient, signaturePatientBar, signatureReview, signingLabel, unchangedSections } from './other-views-visual-fixture.mjs';
import { addPencilFixture } from './fixtures/summary-pencil.mjs';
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
  const names = {discharge:'Alta', antecedents:'Antecedentes', 'care-plan-execute':'Ejecución de cuidados'};
  const expectedView = {discharge:'discharge', antecedents:'antecedents', 'care-plan-execute':'care-execution'};
  const name = names[view];
  assert.equal(shown.view, expectedView[view], `${name}: la presentación nombra la vista`);
  assert.equal(shown.title, '15px/600', `${name}: su título mide como los del Resumen`);
  assert.deepEqual([shown.corners, shown.shadows], [['8px'], 0], `${name}: sus tarjetas tienen la esquina de la vista y no flotan: ` + JSON.stringify(shown.corners));
  assert.deepEqual([...new Set(shown.buttons.map(([, look]) => look))], ['rgba(0, 0, 0, 0) | 1px | 6px | 26 | 12px | none'], `${name}: un solo botón: ` + JSON.stringify(shown.buttons));
  assert.equal(shown.upper, 0, `${name}: nada en mayúsculas`);
  assert.ok(shown.switches.every(height => height <= 29), `${name}: los interruptores miden como los del Resumen: ` + shown.switches);
  assert.ok(shown.fields.every(height => height <= 34), `${name}: los campos tienen la altura de una línea: ` + shown.fields);
  assert.ok(shown.labels.every(Boolean), `${name}: el nombre de cada campo queda sobre su campo: ` + JSON.stringify(shown.labels));
  if (view === 'care-plan-execute' || view === 'antecedents') {
    assert.deepEqual(shown.cells, ['13px'], `${name}: las celdas a la letra del Resumen: ` + shown.cells);
  } else {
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
  const shown = el => el.getClientRects().length > 0;
  return { scope:paper.getAttribute('data-hhr-discharge'),
    viewport:innerWidth, bounds:[rect.left, rect.top, rect.right, rect.bottom],
    overflow:content.scrollWidth - content.clientWidth,
    fits:rect.x >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && content.scrollWidth <= content.clientWidth + 1,
    labels:[...paper.querySelectorAll('.MuiInputLabel-root')].filter(shown).every(label =>
      label.getBoundingClientRect().bottom <= label.nextElementSibling.getBoundingClientRect().top) };
});

const readCompactForm = dialog => dialog.evaluate(paper => {
  const style = el => getComputedStyle(el), footer = paper.querySelector('[data-hhr-form-footer]');
  const button = footer?.querySelector('.MuiButton-root');
  const metrics = el => Math.round(el.getBoundingClientRect().height);
  const shown = el => el.getClientRects().length > 0;
  return {surface:[style(paper).borderRadius, style(paper).boxShadow, style(paper.querySelector('.MuiDialogContent-root')).paddingInlineStart],
    footer:footer && [style(footer).paddingBlockStart, style(footer).borderBlockStartWidth, style(footer).justifyContent, metrics(button)],
    fields:[...paper.querySelectorAll('.MuiOutlinedInput-root:not(.MuiInputBase-multiline)')].filter(shown).map(metrics),
    icons:[...paper.querySelectorAll('.MuiSelect-icon,.MuiInputAdornment-root .MuiIconButton-root svg')].filter(shown).map(metrics)};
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
      const rxTable = await page.locator('[data-hhr-discharge="prescriptions"]').evaluate(section => {
        const style = el => getComputedStyle(el), box = el => el.getBoundingClientRect();
        const head = section.querySelector('[data-hhr-discharge-head]');
        const times = [...section.querySelectorAll('[data-hhr-discharge-time]')];
        const chip = section.querySelector('[data-hhr-discharge-chip="alta"]');
        const disclosure = section.querySelector('[data-hhr-discharge-disclosure]');
        return {
          head: head && [head.getAttribute('data-hhr-discharge-head'), style(head).fontSize],
          times: times.map(el => [el.getAttribute('data-hhr-discharge-time'), style(el.querySelector('svg')).display]),
          chip: chip && [Math.round(box(chip).height), style(chip).borderTopLeftRadius, style(chip).fontSize, style(chip).backgroundColor],
          disclosure: disclosure && [disclosure.getAttribute('data-hhr-discharge-words'), style(disclosure).fontSize, style(disclosure).textTransform],
        };
      });
      assert.deepEqual(rxTable, {
        head:['Indicación', '0px'],
        times:[['days', 'none'], ['one', 'none']],
        chip:[18, '4px', '11px', 'rgb(232, 243, 238)'],
        disclosure:['Leer más', '0px', 'none'],
      }, 'La tabla Receta de Alta sigue el ritmo de Fármacos del Resumen (DEC-068): ' + JSON.stringify(rxTable));

      if (width === 1440) {
        for (const file of ['ficha/hhr-ficha-discharge-caret-main.js', 'ficha/ficha-memory-runtime.js']) {
          await page.addScriptTag({content:await assets.source(file)});
        }
        await page.evaluate(() => {
          const saved = {};
          const chrome = {storage:{local:{get:async key => ({[key]:saved[key]}), set:async val => Object.assign(saved, val)}}};
          const { handle } = window.HhrFichaMemoryRuntime.create({chrome, authorize:async () => true,
            crypto:{subtle:{digest:async (_alg, data) => new Uint8Array(data).slice(0, 16).buffer}},
            resolveSession:async () => ({info:{practitionerId:'Profesional ficticio'}})});
          const tabUrl = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1';
          window.HhrEloisaMap = Object.freeze({...window.HhrEloisaMap, episodeOf:() => '1'});
          const sender = () => ({tab:{id:1, url:tabUrl}});
          window.chrome ||= {};
          window.chrome.runtime = {id:'fixture', sendMessage:async (message, reply) => {
          if (message?.type && message.type !== 'RAYEN_FICHA_MEMORY') return reply({ok:false});
          return reply({ok:true, ...await handle(message, sender())});
        }};
          window.fixtureReadDischargeDraft = () => handle({action:'dischargeDraft', encId:'1'}, sender());
        });
        // Caret preservation on pre-filled Alta textareas after pause / programmatic value resync (DEC-074).
        const evoField = page.getByRole('textbox', {name:'Evolución*'});
        await evoField.focus();
        await evoField.evaluate(el => el.setSelectionRange(16, 16));
        await page.keyboard.type(' agregado');
        const midPos = await evoField.evaluate(el => [el.selectionStart, el.selectionEnd, el.value.length]);
        assert.ok(midPos[0] === 25 && midPos[1] === 25 && midPos[0] < midPos[2], 'Cursor en medio del texto antes de pausar: ' + JSON.stringify(midPos));
        // Simula resincronización tras pausa: Capa 1 (.value = ...) y Capa 2 (salto nativo setSelectionRange al final).
        await evoField.evaluate(el => { el.value = el.value; });
        assert.deepEqual(await evoField.evaluate(el => [el.selectionStart, el.selectionEnd]), [25, 25],
          'Capa 1 conserva el cursor tras resincronizar .value (DEC-074)');
        await evoField.evaluate(el => { el.setSelectionRange(el.value.length, el.value.length); });
        await settle(page);
        const afterPause = await evoField.evaluate(el => [el.selectionStart, el.selectionEnd]);
        assert.deepEqual(afterPause, [25, 25], 'Capa 2 revierte el salto no solicitado del cursor al final (DEC-074)');
        await page.keyboard.type(' continuo');
        assert.ok((await evoField.inputValue()).includes('agregado continuo'), 'La escritura continúa exactamente donde estaba el cursor (DEC-074)');
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
        const atEnd = await evoField.evaluate(el => [el.selectionStart, el.value.length]);
        assert.equal(atEnd[0], atEnd[1], 'La navegación al final del campo sí mueve el cursor al final del texto');

        // Local draft persistence for all Alta text fields on accidental close / Back navigation (DEC-074).
        const examField = page.getByRole('textbox', {name:'Tratamiento/Examen*'});
        const indField = page.getByRole('textbox', {name:'Indicaciones al alta*'});
        await examField.fill('Tratamiento sintético local.');
        await indField.fill('Control sintético en 7 días.');
        await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
        await page.waitForFunction(async () => Object.keys((await window.fixtureReadDischargeDraft()).draft?.fields || {}).length >= 3);
        const savedEvo = await evoField.inputValue();
        // Simula reapertura de Alta con los campos vacíos / sin guardar.
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('main[data-hhr-ficha-view="discharge"] textarea:not([aria-hidden="true"])')) {
            el.dataset.hhrDraftApplying = '1';
            el.value = '';
            delete el.dataset.hhrDraftApplying;
          }
          const panel = document.querySelector('[data-hhr-discharge="panel"]');
          const clone = panel.cloneNode(true);
          for (const node of [clone, ...clone.querySelectorAll('*')]) {
            for (const attr of [...node.attributes]) if (attr.name.startsWith('data-hhr-')) node.removeAttribute(attr.name);
          }
          panel.replaceWith(clone);
          window.fichaFixture.refresh();
        });
        await page.locator('[data-hhr-discharge-draft="ready"]').waitFor();
        await settle(page);
        await page.screenshot({path:path.join(directory, '1440-alta-borrador.png')});
        const offerText = await page.locator('[data-hhr-discharge-draft="ready"]').innerText();
        assert.match(offerText, /Tienes un borrador de Alta sin guardar \(3 campos\)/, 'Muestra la oferta de recuperación de Alta (DEC-074)');
        await page.locator('[data-hhr-discharge-draft="ready"]').getByRole('button', {name:'Recuperar borrador'}).click();
        assert.equal(await page.getByRole('textbox', {name:'Evolución*'}).inputValue(), savedEvo, 'Recupera Evolución desde datos locales (DEC-074)');
        assert.equal(await page.getByRole('textbox', {name:'Tratamiento/Examen*'}).inputValue(), 'Tratamiento sintético local.');
        assert.equal(await page.getByRole('textbox', {name:'Indicaciones al alta*'}).inputValue(), 'Control sintético en 7 días.');
      }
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
      const rxPolish = await dialog.evaluate(paper => {
        const style = el => getComputedStyle(el), box = el => el.getBoundingClientRect();
        const header = paper.querySelector('[data-hhr-discharge-part="header"]');
        const anthro = paper.querySelector('[data-hhr-discharge-part="anthropometry"]');
        const footer = paper.querySelector('[data-hhr-form-footer]');
        return {
          headerBg: style(header).backgroundColor,
          anthroBg: anthro && style(anthro).backgroundColor,
          anthroImc: style(paper.querySelector('[data-hhr-discharge-part="anthro-imc"]')).fontSize,
          anthroBtn: Math.round(box(paper.querySelector('[data-hhr-discharge-part="anthro-action"]')).height),
          switches: [...paper.querySelectorAll('.MuiSwitch-root')].map(el => Math.round(box(el).height)),
          switchLabels: [...new Set([...paper.querySelectorAll('.MuiFormControlLabel-label')].map(el => style(el).fontSize))],
          duplicateChars: paper.querySelectorAll('[data-hhr-chars]').length,
          footerVisible: box(footer).bottom <= innerHeight,
        };
      });
      assert.equal(rxPolish.headerBg, 'rgb(255, 255, 255)', 'El encabezado de Indicaciones es blanco compacto (DEC-065)');
      assert.equal(rxPolish.anthroBg, 'rgb(242, 246, 244)', 'La franja antropométrica usa la banda suave de Compacto (DEC-065)');
      assert.equal(rxPolish.anthroImc, '13px', 'IMC usa la escala del cuerpo de Compacto (DEC-065)');
      assert.equal(rxPolish.anthroBtn, 28, 'El icono de edición antropométrica mide 28 px (DEC-065)');
      assert.ok(rxPolish.switches.every(height => height <= 29) && rxPolish.switchLabels.join() === '13px',
        'Los interruptores dentro del cuadro son compactos y de 13 px (DEC-065): ' + JSON.stringify(rxPolish));
      assert.equal(rxPolish.duplicateChars, 0, 'No duplica el contador de caracteres cuando Eloísa ya muestra 0/4000 (DEC-065)');
      assert.ok(rxPolish.footerVisible, 'El pie con el botón Agregar cabe visible dentro de la ventana (DEC-065)');
      const anthroState = await dialog.evaluate(paper => {
        const anthro = paper.querySelector('[data-hhr-discharge-part="anthropometry"]');
        const imc = paper.querySelector('[data-hhr-discharge-part="anthro-imc"]');
        return {
          collapsed: anthro?.getAttribute('data-hhr-rx-anthro-collapsed'),
          height: anthro ? Math.round(anthro.getBoundingClientRect().height) : 0,
          summary: imc?.getAttribute('data-hhr-rx-anthro-summary'),
        };
      });
      assert.equal(anthroState.collapsed, '1', 'Peso y talla empiezan plegados en una franja discreta (DEC-176)');
      assert.ok(anthroState.height <= 36 && anthroState.summary?.includes('74 kg'), 'Franja antropométrica colapsada compacta (DEC-176): ' + JSON.stringify(anthroState));
      await dialog.locator('[data-hhr-discharge-part="anthro-imc"]').click();
      await settle(page);
      const expandedForm = await readCompactForm(dialog);
      assert.ok(expandedForm.fields.length >= 5 && expandedForm.fields.every(height => height === control),
        'Al desplegar antropometría, Peso y Talla conservan el tamaño uniforme (DEC-176): ' + JSON.stringify(expandedForm));
      await dialog.locator('[data-hhr-discharge-part="anthro-imc"]').click();
      await settle(page);
      if (width === 390) {
        await dialog.evaluate(paper => paper.style.setProperty('--hhr-ficha-sans', 'monospace'));
        const wide = await readDischargeDialog(dialog);
        assert.ok(wide.fits && wide.labels, 'Indicaciones cabe con una letra más ancha: ' + JSON.stringify(wide));
      }
      if (width === 1440) {
        // Verifica el mismo modal con campos anidados dentro de un MuiStack-root separado del pie (estructura real de Eloísa, DEC-183).
        await page.evaluate(html => {
          document.querySelector('.fixture-rx').remove();
          document.body.insertAdjacentHTML('beforeend', html);
          window.fichaFixture.refresh();
        }, dischargeDialog('Indicaciones Libres', { nested: true }));
        await settle(page);
        await page.screenshot({path:path.join(directory, '1440-alta-indicaciones-anidado.png')});
        const nestedGeom = await page.getByRole('dialog').evaluate(paper => {
          const box = el => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }; };
          const form = paper.querySelector('#drug')?.closest('form');
          const typeSlot = paper.querySelector('[data-hhr-rx-slot="type"]');
          const drugSlot = paper.querySelector('[data-hhr-rx-slot="drug"]');
          const notes = paper.querySelector('#comments')?.closest('.MuiFormControl-root');
          const footer = paper.querySelector('[data-hhr-form-footer]');
          const addBtn = footer?.querySelector('button');
          return {
            shell: form?.getAttribute('data-hhr-rx-form-shell'),
            formGrid: form?.hasAttribute('data-hhr-rx-form'),
            type: typeSlot && box(typeSlot),
            drug: drugSlot && box(drugSlot),
            notes: notes && box(notes),
            footer: footer && box(footer),
            addBtn: addBtn && box(addBtn),
          };
        });
        assert.ok(
          nestedGeom.shell === '1' && !nestedGeom.formGrid &&
          nestedGeom.type?.width >= 200 && nestedGeom.drug?.width >= 300 &&
          nestedGeom.drug.left >= nestedGeom.type.right - 2 &&
          nestedGeom.notes?.width >= 550 && nestedGeom.footer?.width >= 550 &&
          nestedGeom.footer.top >= nestedGeom.notes.bottom &&
          nestedGeom.addBtn.top >= nestedGeom.drug.bottom,
          'Indicaciones - Fármacos con formulario anidado conserva todo el ancho y nunca superpone Agregar sobre Medicamento (DEC-183): ' + JSON.stringify(nestedGeom)
        );

        await page.evaluate(({secondary, popper}) => {
          document.querySelector('.fixture-rx').remove();
          document.body.insertAdjacentHTML('beforeend', secondary + popper);
        }, {secondary: dischargeSecondaryDialog(), popper: dischargeAutocompletePopper()});
        await settle(page);
        await page.screenshot({path:path.join(directory, '1440-alta-dialogo-secundario.png')});
        const secondary = page.getByRole('dialog');
        const secLayout = await readDischargeDialog(secondary);
        assert.ok(secLayout.scope === 'dialog' && secLayout.fits && secLayout.labels,
          'Los demás diálogos de Alta siguen el mismo estilo compacto (DEC-065): ' + JSON.stringify(secLayout));
        const secForm = await readCompactForm(secondary);
        assert.deepEqual(secForm.surface, formSurface, 'Diálogo secundario de Alta comparte borde, sombra e inset (DEC-065)');
        assert.deepEqual(secForm.footer, ['9px', '1px', 'flex-end', control], 'Diálogo secundario de Alta comparte el pie (DEC-065)');
        const secExtras = await page.evaluate(() => {
          const paper = document.querySelector('.fixture-secondary .MuiDialog-paper');
          const menu = document.querySelector('.fixture-rx-popper .MuiAutocomplete-paper');
          const style = el => getComputedStyle(el);
          return {
            titleInset:style(paper.querySelector('.MuiDialogTitle-root')).paddingInlineStart,
            headerBg: style(paper.querySelector('[data-hhr-discharge-part="header"]')).backgroundColor,
            words: [...paper.querySelectorAll('[data-hhr-discharge-words]')].map(b => b.getAttribute('data-hhr-discharge-words')),
            menuAttr: menu.getAttribute('data-hhr-discharge-menu'),
            menuRadius: style(menu).borderTopLeftRadius,
            optionHeight: Math.round(menu.querySelector('[role="option"]').getBoundingClientRect().height),
            optionSize: style(menu.querySelector('[role="option"]')).fontSize,
          };
        });
        assert.deepEqual(secExtras, {titleInset:'16px', headerBg:'rgb(255, 255, 255)', words:['Cancelar', 'Guardar'], menuAttr:'list',
          menuRadius:'8px', optionHeight:32, optionSize:'13px'}, 'Diálogo secundario y lista desplegable de Alta usan estilo Compacto (DEC-065)');
        await page.evaluate(() => {
          document.querySelector('.fixture-secondary').remove();
          document.querySelector('.fixture-rx-popper').remove();
          document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root MuiModal-root fixture-rx"><div class="MuiDialog-container">
            <div class="MuiPaper-root MuiDialog-paper" role="dialog"><div class="MuiStack-root"><h6 class="MuiTypography-root">Confirmar firma</h6>
            <p class="MuiTypography-root">Fecha y hora: 02-12-2026</p></div><div class="MuiDialogContent-root"><p>Resumen</p></div></div></div></div>`);
        });
        await settle(page);
        assert.equal(await page.getByRole('dialog').getAttribute('data-hhr-discharge'), null,
          'Confirmar firma mantiene su propia presentación y no toma marcas de Alta (DEC-065)');
      }
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'off'})));
      await settle(page);
      assert.equal(await page.locator('[data-hhr-discharge],[data-hhr-discharge-part],[data-hhr-discharge-menu],[data-hhr-discharge-head],[data-hhr-discharge-time],[data-hhr-discharge-chip],[data-hhr-discharge-disclosure]').count(), 0,
        'Al desactivar Compacto se retiran todas las marcas de Alta');
      assert.equal(await page.locator('[data-hhr-form-footer]').count(), 0, 'El pie de Alta recupera su estilo nativo al salir de Compacto (DEC-045)');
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
    const origin = new URL(fixtureUrl).origin;
    const stageUrl = 'https://fichamedicoback.rayensalud.cl/api/encounter/entrySummary/observationEntry/1';
    const signatureUrl = 'https://fichamedicoback.rayensalud.cl/api/encounter/1/encounterEvent/54/confirmedEncounterEvent?healthCarePractitionerRoleId=1&facilityId=1';
    const headers = {'access-control-allow-origin':origin, 'access-control-allow-methods':'POST, PUT', 'access-control-allow-headers':'Content-Type'};
    let deliverResponse;
    const nextSignature = () => new Promise(resolve => { deliverResponse = resolve; });
    await page.route('**/*', route => {
      const request = route.request();
      if (request.url() === fixtureUrl) return route.fulfill({contentType:'text/html; charset=utf-8', body:summaryPage()});
      if (![signatureUrl, stageUrl].includes(request.url())) return route.abort();
      if (request.method() === 'OPTIONS') return route.fulfill({status:204, headers});
      if (request.url() === stageUrl) return route.fulfill({status:200, headers, json:{status:'success', encounterEventId:54}});
      return new Promise(done => deliverResponse(async status => {
        await route.fulfill({status, headers, json:{status:status === 200 ? 'success' : 'error'}});
        done();
      }));
    });
    await page.goto(fixtureUrl);
    await page.evaluate(html => document.getElementById('menu-app-bar-element').insertAdjacentHTML('afterbegin', html), signaturePatientBar);
    await page.addStyleTag({content:nativeConfirmationStyle});
    const editorTitle = hasTouch ? 'Valoración' : 'Evolución';
    if (verifyWorktree) await addPencilFixture(page, editorTitle);
    await mountFicha(page, assets);
    if (verifyWorktree) {
      for (const file of ['ficha/hhr-ficha-signature-main.js', 'ficha/ficha-memory-runtime.js']) {
        await page.addScriptTag({content:await assets.source(file)});
      }
      await page.evaluate(() => {
        const saved = {};
        const chrome = {storage:{local:{get:async key => ({[key]:saved[key]}), set:async value => Object.assign(saved, value)}}};
        const { handle } = window.HhrFichaMemoryRuntime.create({chrome, authorize:async () => true,
          resolveSession:async () => ({info:{practitionerId:'Profesional ficticio'}})});
        const sender = () => ({tab:{id:1,url:location.href}});
        window.chrome ||= {};
        window.chrome.runtime = {id:'fixture', sendMessage:async (message, reply) => {
          if (message?.type && message.type !== 'RAYEN_FICHA_MEMORY') return reply({ok:false});
          return reply({ok:true, ...await handle(message, sender())});
        }};
        window.fixtureReadDraft = () => handle({action:'draft',encId:'1'}, sender());
      });
    }
    await page.evaluate(({bar, review, signing, stageUrl, signatureUrl, editorTitle, remount, initialPending}) => {
      const stack = document.querySelector('main > .MuiStack-root');
      const actions = window.fixtureConfirmActions = [];
      let nativeBar;
      function showPending() {
        if (nativeBar?.isConnected) return;
        stack.insertAdjacentHTML('beforeend', bar);
        nativeBar = stack.lastElementChild;
        const [discard, finish] = nativeBar.querySelectorAll('button');
        window.fixturePendingButtons = [discard, finish];
        discard.onclick = () => {
          actions.push('descartar');
          document.body.insertAdjacentHTML('beforeend', '<div class="MuiModal-root"><div class="MuiDialog-paper" role="dialog" aria-labelledby="alert-dialog-discard-ence-title">' +
            '<h2 id="alert-dialog-discard-ence-title">¿Cancelar registro?</h2><div class="MuiDialogActions-root"><button>Cancelar</button><button>Confirmar</button></div></div></div>');
          const portal = document.body.lastElementChild;
          portal.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;z-index:1500';
          portal.querySelector('button').onclick = () => portal.remove();
        };
        finish.onclick = () => {
          actions.push('terminar');
          document.body.insertAdjacentHTML('beforeend', review);
          const portal = document.body.lastElementChild;
          const [back, sign] = portal.querySelectorAll('button');
          back.onclick = () => {
            actions.push('volver');
            portal.remove();
            // MUI restores focus before Compacto removes the overlay marks. The next render may replace the bar.
            finish.focus();
            if (remount) {
              nativeBar.remove();
              requestAnimationFrame(showPending);
            }
          };
          sign.onclick = async () => {
            actions.push('firmar');
            const [modified, unchanged] = [...portal.querySelector('.MuiDialogContent-root').children].map(group => group.lastElementChild);
            unchanged.prepend(...modified.children);
            sign.disabled = true;
            sign.innerHTML = signing;
            let accepted = false;
            try {
              const response = await fetch(signatureUrl, {method:'PUT'});
              if (response.ok) { await response.json(); accepted = true; }
            } catch { /* The native confirmation reports a failed request. */ }
            // Observed native resetStore closes the modal in finally, for both server outcomes.
            portal.remove();
            if (accepted) {
              actions.push('firmada');
              nativeBar.remove();
            } else {
              actions.push('rechazada');
              const toast = document.createElement('div');
              toast.setAttribute('role','alert');
              toast.textContent = 'Ha ocurrido un error';
              toast.className = 'fixture-native-signature-error';
              document.body.append(toast);
            }
          };
          portal.querySelector('[role="dialog"]').focus();
        };
        window.fichaFixture.refresh();
      }
      window.fixtureOpenCount = 0;
      window.fixtureOpenNote = () => {
        window.fixtureOpenCount++;
        document.body.insertAdjacentHTML('beforeend', '<div class="MuiModal-root"><div class="MuiDialog-paper fixture-draft" role="dialog">' +
          '<div class="MuiStack-root"><h2 class="MuiDialogTitle-root">' + editorTitle + '</h2></div><hr class="MuiDivider-root">' +
          '<form class="MuiDialogContent-root"><textarea aria-label="Texto de la nota"></textarea><button type="submit">Agregar</button></form></div></div>');
        const portal = document.body.lastElementChild;
        portal.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;z-index:1500';
        portal.querySelector('form').onsubmit = async event => {
          event.preventDefault();
          const response = await fetch(stageUrl, {method:'POST'});
          await response.json();
          portal.querySelector('textarea').value = '';
          portal.remove();
          showPending();
        };
      };
      if (initialPending) showPending();
    }, {bar:pendingChangesBar(), review:signatureReview(), signing:signingLabel, stageUrl, signatureUrl, editorTitle,
      remount:hasTouch, initialPending:!verifyWorktree});
    const draftText = 'Borrador ficticio para la prueba de firma.\nÚltima línea antes del envío.';
    const editor = page.locator('.fixture-draft');
    const field = editor.getByRole('textbox', {name:'Texto de la nota'});
    const storedDraft = () => page.evaluate(() => window.fixtureReadDraft());
    const openNote = async (fromPencil, expectedCount) => {
      if (fromPencil) {
        await page.getByRole('button', {name:'Acciones del resumen'}).click();
        await page.getByRole('menuitem', {name:editorTitle, exact:true}).click();
      } else {
        await page.locator('#evolution').evaluate(el => el.scrollIntoView({block:'end'}));
        await page.getByRole('button', {name:'Nueva evolución', exact:true}).click();
      }
      await field.waitFor();
      assert.equal(await editor.count(), 1);
      assert.equal(await page.evaluate(() => window.fixtureOpenCount), expectedCount);
      assert.equal(await field.inputValue(), '', 'El borrador anterior solo se recupera a petición');
    };
    const stageNote = async () => {
      await editor.getByRole('button', {name:'Agregar',exact:true}).click();
      await editor.waitFor({state:'hidden'});
      await page.waitForFunction(async text => {
        const {draft} = await window.fixtureReadDraft();
        return draft?.text === text && draft.id === window.HhrFichaDrafts.stagedFor('1')?.id;
      }, draftText);
    };
    if (verifyWorktree) {
      await openNote(!hasTouch, 1);
      await field.fill(draftText);
      await stageNote();
    }
    await settle(page);
    const bar = page.locator('.fixture-pending .MuiSnackbarContent-root');
    const finish = bar.getByRole('button', {name:verifyWorktree ? 'Revisar firma' : 'Terminar', exact:true});
    if (verifyWorktree) {
      const fit = await bar.evaluate((el, touch) => {
        const bounds = el.getBoundingClientRect(), host = el.parentElement.getBoundingClientRect();
        const buttons = [...el.querySelectorAll('button')];
        const message = el.querySelector('.MuiSnackbarContent-message');
        const target = touch ? 44 : 32;
        const reserved = parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom);
        return {fits:bounds.left >= 0 && bounds.right <= innerWidth && Math.abs(host.bottom - innerHeight) <= 1 && reserved >= host.height,
          target:buttons.every(button => button.getBoundingClientRect().height >= target),
          horizontal:buttons.every(button => Math.abs(button.getBoundingClientRect().top - buttons[0].getBoundingClientRect().top) < 1),
          copy:[el.getAttribute('aria-label'), getComputedStyle(message, '::before').content],
          review:getComputedStyle(buttons[1], '::before').content,
          native:buttons.every((button, index) => button === window.fixturePendingButtons[index])};
      }, hasTouch);
      assert.ok(fit.fits && fit.target && fit.horizontal && fit.native && /Cambios pendientes/.test(fit.copy[1]) &&
        fit.copy[0] === 'Cambios pendientes' && /Revisar firma/.test(fit.review),
      'La barra de cambios reserva su sitio y anuncia la acción de revisión (DEC-039): ' + JSON.stringify(fit));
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
      await page.keyboard.press('Tab');
      assert.equal(await back.evaluate(el => el === document.activeElement), true, 'Volver se alcanza desde el detalle con Tab');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Revisar firma');
      assert.equal(await finish.evaluate(el => el.matches(':focus-visible')), true, 'Volver recupera el foco visible en la barra (DEC-051)');
      assert.ok(await page.locator('#hhr-clinical-operations-bar').isVisible(), 'Centro HHR reaparece al cerrar la firma');
      assert.equal((await storedDraft()).draft.text, draftText, 'Volver conserva el borrador');

      await page.keyboard.press('Enter');
      await settle(page);
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false', 'Una nueva firma vuelve a abrir con el detalle plegado');
      assert.equal(await sign.getAttribute('type'), 'submit');
      const before = await paper.boundingBox(), beforeBack = await back.boundingBox();
      const request = nextSignature();
      await sign.click();
      const respond = await request;
      await settle(page);
      const signing = dialog.getByRole('button', {name:'Firmando', exact:true});
      assert.ok(await signing.isDisabled() && await signing.getByRole('progressbar', {name:'Firmando'}).isVisible());
      assert.equal(await paper.getAttribute('data-hhr-signature'), 'paper', 'La firma mantiene la vista compacta en «Firmando» (DEC-041)');
      assert.equal(await dialog.getAttribute('aria-description'), contextText, 'El contexto sigue visible durante la firma');
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
      const reviewed = dialog.getByRole('group', {name:'Evolución', exact:true});
      assert.equal(await reviewed.evaluate(el => getComputedStyle(el, '::before').content.includes('Evolución')), true,
        'El resumen visible y su nombre accesible conservan lo revisado (DEC-041)');
      const busy = await paper.boundingBox(), busyBack = await back.boundingBox();
      assert.ok(Math.abs(before.y - busy.y) <= 1 && Math.abs(before.height - busy.height) <= 1 &&
        Math.abs(beforeBack.x - busyBack.x) <= 1, 'El envío conserva el cuadro y las acciones en sus posiciones ' +
          JSON.stringify({before, busy, beforeBack, busyBack}));
      assert.equal(await bar.isVisible(), false, 'El aviso anterior sigue oculto durante la firma');
      assert.equal((await storedDraft()).draft.text, draftText, 'El borrador sigue intacto mientras se espera la respuesta');
      await paper.screenshot({path:path.join(directory, width + '-firmando.png')});
      await disclosure.press('Space');
      assert.deepEqual((await entries.getByRole('listitem').allTextContents()).map(name => name.trim()), unchangedSections,
        'Durante el envío, Evolución sigue fuera de la lista sin cambios');
      await disclosure.press('Space');
      await page.addScriptTag({content:await assets.source('ficha/hhr-ficha-dialogs.js')});
      await settle(page);
      assert.equal(await dialog.getAttribute('aria-description'), contextText, 'Una reinyección anuncia el contexto una vez (DEC-042)');
      assert.ok(await signing.isDisabled() && await reviewed.isVisible(), 'La reinyección conserva el estado de firma y el resumen');
      await respond(409);
      await dialog.waitFor({state:'hidden'});
      await page.locator('.hhr-signature-result').filter({hasText:'No se pudo confirmar la firma.'}).waitFor();
      assert.equal((await storedDraft()).draft.text, draftText, 'Cerrar por un rechazo deja el borrador guardado (DEC-051)');
      assert.ok((await page.locator('.hhr-signature-result').innerText()).includes('Puedes recuperar el borrador al abrir ' + editorTitle));
      await bar.getByRole('button', {name:'Descartar cambios',exact:true}).click();
      await page.getByRole('button', {name:'Cancelar',exact:true}).click();
      assert.equal((await storedDraft()).draft.text, draftText, 'Cancelar el descarte deja el borrador guardado');

      await openNote(hasTouch, 2);
      await editor.getByRole('button', {name:'Recuperar borrador'}).click();
      assert.equal(await field.inputValue(), draftText, 'La recuperación devuelve el texto íntegro al editor');
      await stageNote();
      await finish.click();
      await settle(page);
      const retry = nextSignature();
      await sign.click();
      const accept = await retry;
      await accept(200);
      await dialog.waitFor({state:'hidden'});
      await page.locator('.hhr-signature-result').filter({hasText:'Evolución firmada.'}).waitFor();
      await page.waitForFunction(async () => !(await window.fixtureReadDraft()).draft);
      assert.deepEqual(await page.evaluate(() => window.fixtureConfirmActions),
        ['terminar', 'volver', 'terminar', 'firmar', 'rechazada', 'descartar', 'terminar', 'firmar', 'firmada'],
        'Eloísa ejecuta sus acciones una vez por intento y la respuesta de éxito retira el borrador enviado');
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
      assert.equal(await paper.getAttribute('aria-description'), null, 'Un cuadro abierto no toma el contexto del siguiente episodio (DEC-042)');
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
  for (const view of ['discharge', 'antecedents', 'care-plan-execute']) {
    const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(otherViewPage(view));
    await settle(page);
    await mountFicha(page, assets, {});
    await settle(page);
    const file = {discharge:'1440-alta.png', antecedents:'1440-antecedentes.png', 'care-plan-execute':'1440-ejecucion.png'}[view];
    await page.screenshot({path:path.join(directory, file)});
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
    const captions = await page.locator('#confirm .MuiButton-root').evaluateAll(buttons => buttons.map(button => [
      getComputedStyle(button).fontSize, getComputedStyle(button, '::after').content.split(' / ')[0], button.textContent
    ]));
    assert.deepEqual(captions, [['0px','"Continuar"','CONTINUAR'],['0px','"Salir"','SALIR']],
      'La etiqueta visual se normaliza aunque el botón traiga una fuente en línea, preservando su texto nativo (DEC-078)');
    assert.deepEqual([confirm.corner, confirm.title, confirm.text], ['8px', '15px/600', '13px'], 'Una confirmación de Eloísa se lee como el Resumen: ' + JSON.stringify(confirm));
    assert.ok(confirm.width <= 480, 'y no ocupa más que su pregunta: ' + confirm.width);
    assert.deepEqual(confirm.buttons, ['none | rgba(0, 0, 0, 0) | rgb(196, 216, 209) | rgb(40, 95, 89)', 'none | rgba(0, 0, 0, 0) | rgba(0, 0, 0, 0) | rgb(74, 74, 74)'],
      'Lo que pide lleva una línea; volver, solo sus palabras; ninguna en mayúsculas (DEC-078): ' + JSON.stringify(confirm.buttons));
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
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.MuiModal-root')) el.remove();
      const pair = (label, value) => `<div class="MuiStack-root"><p>${label}:</p><p>${value}</p></div>`;
      const group = (name, rows) => `<h6 class="MuiTypography-root">${name}</h6>` + rows.map(args => pair(...args)).join('');
      document.body.insertAdjacentHTML('beforeend', `<div class="MuiModal-root"><div class="MuiDialog-paper" role="dialog">
        <button class="MuiIconButton-root" aria-label="close">×</button><div class="MuiDialogContent-root">` +
        group('Información General', [['Nombre','Paciente de prueba'],['Pasaporte','TEST-7'],['Edad','37 años'],['Género','Desconocido']]) +
        group('Información de contacto', [['Teléfono fijo','Sin información'],['Teléfono movil','Sin información']]) +
        group('Información de hospitalización', [['Diagnóstico','Diagnóstico ficticio para verificar el ajuste de una línea larga'],['Discapacidad','Sin discapacidad'],['Ubicación','AMQI Neo2']]) +
        '</div></div></div>');
    });
    const info = page.getByRole('dialog', {name:'Datos del paciente'});
    await info.waitFor();
    const top = async locator => (await locator.boundingBox()).y;
    const patient = info.getByRole('heading',{name:'Paciente de prueba'});
    const diagnosis = info.locator('[data-hhr-detail-row="diagnosis"]');
    const bed = info.locator('[data-hhr-detail-row="bed"]');
    assert.ok(await top(patient) < await top(info.getByText('TEST-7')));
    assert.equal(await top(info.getByText('TEST-7')), await top(info.getByText('37 años')));
    assert.ok(await top(diagnosis) < await top(bed) && await top(bed) < await top(info.getByText('Sin discapacidad')));
    assert.ok(await top(info.getByText('Sin discapacidad')) < await top(info.getByRole('heading',{name:'Contacto'})));
    assert.ok((await info.ariaSnapshot()).includes('Sin teléfonos registrados'));
    await info.getByRole('button',{name:'Cerrar datos del paciente'}).focus();
    await info.screenshot({path:path.join(directory,'datos-del-paciente.png')});
    await info.getByText('Sin información', {exact:true}).first().evaluate(el => { el.textContent = '555 0100'; });
    await info.getByText('555 0100').waitFor();
    assert.equal(await info.locator('[data-hhr-detail-row="empty-phones"]').count(), 0);
    // Global Compacto overlays outside Alta/Plan (Resumen/Historial): detail dialog, menu, picker & toast (DEC-066).
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.MuiModal-root')) el.remove();
      document.querySelector('main').removeAttribute('data-hhr-ficha-view');
      document.querySelector('main').innerHTML = '';
      document.body.insertAdjacentHTML('beforeend', `
        <div class="MuiDialog-root MuiModal-root" id="global-detail"><div class="MuiDialog-container" style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center">
          <div class="MuiPaper-root MuiDialog-paper" role="dialog" style="position:relative;width:540px">
            <h2 class="MuiDialogTitle-root">Historial de signos vitales</h2>
            <button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button>
            <div class="MuiDialogContent-root"><table><thead><tr><th>Hora</th><th>FC</th></tr></thead><tbody><tr><td>08:00</td><td>74</td></tr></tbody></table></div>
          </div></div></div>
        <div class="MuiModal-root" id="global-menu"><div class="MuiPaper-root MuiMenu-paper"><ul role="menu"><li role="menuitem">Ver historial</li></ul></div></div>
        <div class="MuiPopper-root MuiPickersPopper-root" id="global-picker"><div class="MuiPaper-root MuiPopover-paper"><div class="MuiPickersLayout-root">
          <div class="MuiDateCalendar-root"><div class="MuiPickersCalendarHeader-root"><div class="MuiPickersCalendarHeader-label">diciembre 2026</div></div>
          <button type="button" class="MuiPickersDay-root Mui-selected">2</button></div></div></div></div>
        <div class="MuiSnackbar-root" id="global-toast"><div class="MuiAlert-root MuiAlert-standardSuccess" role="alert">Registro guardado</div></div>`);
    });
    await settle(page);
    const globalLook = await page.evaluate(() => {
      const style = el => getComputedStyle(el);
      const detail = document.querySelector('#global-detail .MuiDialog-paper');
      const menu = document.querySelector('#global-menu .MuiMenu-paper');
      const picker = document.querySelector('#global-picker .MuiPopover-paper');
      const toast = document.querySelector('#global-toast .MuiAlert-root');
      return {
        detail: detail.hasAttribute('data-hhr-detail-dialog') && [style(detail).borderTopLeftRadius, style(detail).borderTopWidth,
          style(detail.querySelector('[data-hhr-dialog-part="header"]')).backgroundColor],
        menu: [menu.getAttribute('data-hhr-ficha-menu'), style(menu).borderTopLeftRadius, Math.round(menu.querySelector('[role="menuitem"]').getBoundingClientRect().height)],
        picker: [picker.hasAttribute('data-hhr-ficha-picker'), style(picker).borderTopLeftRadius, style(picker.querySelector('.MuiPickersDay-root.Mui-selected')).backgroundColor],
        toast: [toast.hasAttribute('data-hhr-ficha-toast'), style(toast).borderTopLeftRadius, style(toast).borderInlineStartColor],
      };
    });
    assert.deepEqual(globalLook, {
      detail: ['8px', '1px', 'rgb(255, 255, 255)'],
      menu: ['menu', '8px', 32],
      picker: [true, '8px', 'rgb(40, 95, 89)'],
      toast: [true, '8px', 'rgb(49, 135, 124)'],
    }, 'Diálogos de detalle, menús, pickers y toasts globales comparten el estilo Compacto (DEC-066): ' + JSON.stringify(globalLook));
    // DEC-066. MUI portals may mount in separate tasks. Look at every frame, before settling.
    const layers = await page.evaluate(async () => {
      const dialog = document.querySelector('#global-detail');
      const menu = document.querySelector('#global-menu');
      const picker = document.querySelector('#global-picker');
      const toast = document.querySelector('#global-toast');
      const item = '[role="menuitem"]';
      const compact = getComputedStyle(menu.querySelector(item)).fontSize;
      const submenu = document.createElement('div');
      submenu.className = 'MuiModal-root';
      submenu.innerHTML = '<div class="MuiPaper-root MuiMenu-paper"><ul role="menu">' +
        '<li role="menuitem">Abrir informe</li></ul></div>';
      const problems = [];
      const sample = async phase => {
        for (let i = 0; i < 5; i++) {
          await new Promise(requestAnimationFrame);
          const check = (node, name, matches) => {
            if (node.isConnected && !matches) problems.push([phase,i,name]);
          };
          const panel = dialog.querySelector('.MuiDialog-paper');
          check(dialog, 'detalle', panel.hasAttribute('data-hhr-detail-dialog') && getComputedStyle(panel).borderRadius === '8px');
          for (const layer of [menu,submenu]) {
            const text = layer.querySelector(item);
            check(layer, layer === menu ? 'menú' : 'submenú', layer.querySelector('[data-hhr-ficha-menu="menu"]') &&
              getComputedStyle(text).fontSize === compact && text.offsetHeight === 32);
          }
          check(picker, 'calendario', picker.querySelector('[data-hhr-ficha-picker]'));
          check(toast, 'aviso', getComputedStyle(toast.querySelector('[role="alert"]')).borderTopLeftRadius === '8px');
        }
      };
      for (const root of [toast,picker,menu,dialog]) root.remove();
      await new Promise(requestAnimationFrame);
      // Fresh nodes must not carry any previous presentation marks.
      for (const root of [dialog,menu,picker,toast]) {
        for (const el of root.querySelectorAll('*')) {
          for (const key of el.getAttributeNames()) if (key.startsWith('data-hhr-')) el.removeAttribute(key);
        }
      }
      document.body.append(dialog);
      await sample('abrir diálogo');
      document.body.append(menu,picker);
      await sample('abrir controles');
      document.body.append(submenu);
      await sample('segundo nivel');
      submenu.remove();
      document.body.append(toast);
      await sample('volver');
      menu.remove();
      picker.remove();
      await sample('cerrar controles');
      dialog.remove();
      await sample('cerrar diálogo');
      return problems;
    });
    assert.deepEqual(layers, [], 'Los portales conservan el estilo desde el primer cuadro (DEC-066)');
    const secondary = await page.evaluate(async () => {
      const root = document.createElement('div');
      root.innerHTML = '<style>.fixture-type { font: bold 22px/2 serif; white-space:nowrap; }</style>' +
        '<div class="MuiModal-root MuiDialog-root"><div class="MuiDialog-container"><div class="MuiDialog-paper" role="dialog">' +
        '<h2 class="MuiDialogTitle-root">Detalle</h2><div class="MuiDialogContent-root">' +
        '<p class="MuiDialogContentText-root"><span class="MuiTypography-body2 fixture-type">Texto de prueba</span></p>' +
        '<div class="MuiInputBase-root"><div class="MuiSelect-select" role="combobox">' +
        '<p class="MuiTypography-body1 fixture-type">Opción de prueba</p></div></div></div></div></div></div>' +
        '<div class="MuiPopper-root"><div class="MuiAutocomplete-paper"><ul role="listbox">' +
        '<li role="option" aria-selected="true"><div class="MuiStack-root"><p class="MuiTypography-body2 fixture-type">' +
        'Descripción de prueba</p></div></li></ul></div></div>' +
        '<div class="MuiTooltip-popper"><div class="MuiTooltip-tooltip"><div class="MuiBox-root fixture-type">' +
        'Ayuda de prueba</div></div></div>';
      document.body.append(root);
      await new Promise(requestAnimationFrame);
      const look = selector => getComputedStyle(root.querySelector(selector));
      const type = selector => [look(selector).fontFamily,look(selector).fontSize,look(selector).lineHeight];
      const controls = ['.MuiDialogContentText-root','.MuiSelect-select','[role=option]'];
      const reference = type('[role=option]');
      const same = controls.every(s => JSON.stringify(type(s+' .fixture-type')) === JSON.stringify(reference));
      const help = look('.MuiTooltip-tooltip .fixture-type');
      const wraps = help.whiteSpace === 'normal' && help.fontSize === look('.MuiTooltip-tooltip').fontSize;
      const selection = look('[role=option]').boxShadow !== 'none';
      root.remove();
      return {same,wraps,selection};
    });
    assert.deepEqual(secondary,{same:true,wraps:true,selection:true}, 'Tipografía y selección coherentes (DEC-066)');
    // DEC-078: Standalone /dashboard/care-plan-execute (html[data-hhr-care-owns-view] without ficha theme) keeps
    // compact table/button/focus styles, and confirm dialogs normalize ALL-CAPS buttons to sentence case.
    const standaloneCare = await page.evaluate(async () => {
      for (const el of document.querySelectorAll('.MuiModal-root, .MuiPopper-root, .MuiSnackbar-root')) el.remove();
      const savedTheme = document.documentElement.getAttribute('data-hhr-ficha-theme');
      document.documentElement.removeAttribute('data-hhr-ficha-theme');
      document.documentElement.setAttribute('data-hhr-care-owns-view', '');
      const main = document.querySelector('main');
      main.setAttribute('data-hhr-ficha-view', 'care-execution');
      main.innerHTML = '<div class="MuiPaper-root"><form class="MuiStack-root" data-hhr-care-form>' +
        '<h6>Filtros</h6><div class="MuiOutlinedInput-root"><input id="dec078-care-in" class="MuiInputBase-input MuiOutlinedInput-input">' +
        '<fieldset class="MuiOutlinedInput-notchedOutline"></fieldset></div>' +
        '<button type="button" class="MuiButton-root MuiButton-contained">Buscar</button></form></div>' +
        '<div class="MuiCard-root"><div class="MuiCardContent-root"><table><thead><tr><th>Ubicación</th></tr></thead>' +
        '<tbody><tr><td>H1C1</td></tr></tbody></table></div></div>';
      document.body.insertAdjacentHTML('beforeend',
        '<div class="MuiDialog-root MuiModal-root" id="dec078-confirm"><div class="MuiDialog-paper" role="dialog">' +
        '<h2 class="MuiDialogTitle-root">¿Confirmar acción?</h2>' +
        '<div class="MuiDialogActions-root"><button type="button" class="MuiButton-root">CANCELAR</button>' +
        '<button type="button" class="MuiButton-root MuiButton-contained">CONTINUAR</button></div></div></div>');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const input = document.getElementById('dec078-care-in');
      input.focus();
      const th = main.querySelector('th'), td = main.querySelector('td'), btn = main.querySelector('.MuiButton-root');
      const outline = main.querySelector('.MuiOutlinedInput-notchedOutline');
      const confirmBtns = [...document.querySelectorAll('#dec078-confirm .MuiButton-root')];
      const result = {
        thBg: getComputedStyle(th).backgroundColor,
        tdPad: getComputedStyle(td).paddingTop,
        btnBg: getComputedStyle(btn).backgroundColor,
        inputOutline: getComputedStyle(input).outlineStyle,
        focusColor: getComputedStyle(outline).borderTopColor,
        confirmWords: confirmBtns.map(b => b.getAttribute('data-hhr-dialog-words')),
      };
      document.getElementById('dec078-confirm')?.remove();
      document.documentElement.removeAttribute('data-hhr-care-owns-view');
      if (savedTheme) document.documentElement.setAttribute('data-hhr-ficha-theme', savedTheme);
      main.removeAttribute('data-hhr-ficha-view');
      return result;
    });
    assert.deepEqual(standaloneCare, {
      thBg: 'rgb(242, 246, 244)',
      tdPad: '3px',
      btnBg: 'rgba(0, 0, 0, 0)',
      inputOutline: 'none',
      focusColor: 'rgb(8, 107, 99)',
      confirmWords: ['Cancelar', 'Continuar'],
    }, 'Ejecución de cuidados independiente conserva Compacto y los diálogos de confirmación normalizan botones (DEC-078): ' + JSON.stringify(standaloneCare));

    // User account header pill and #menu-appbar popover across ficha and worklists (DEC-075).
    await page.addStyleTag({content: `
      .fx-account-header { display:flex; align-items:center; justify-content:flex-end; gap:10px; height:52px; padding:0 16px; background:#218b80; }
      .fx-account-btn { display:inline-flex; align-items:center; border:0; border-radius:12px; padding:6px 10px; background:#149184; color:#fff; cursor:pointer; }
      .fx-account-btn .MuiAvatar-root { display:grid; place-items:center; width:36px; height:36px; margin-right:10px; border-radius:8px; background:#f05223; color:#fff; font-size:18px; }
      .fx-account-btn .MuiStack-root { display:flex; flex-direction:column; }
      .fx-account-btn .fx-role { color:#000; font-size:13px; }
      #menu-appbar { position:fixed; top:52px; right:16px; z-index:1300; }
      #menu-appbar .MuiMenu-paper { border-radius:16px; box-shadow:0 5px 15px rgba(0,0,0,.2); background:#fff; }
      #menu-appbar .MuiMenu-list { list-style:none; padding:8px 0; margin:0; }
      #menu-appbar .fx-user-id { padding:20px 24px; }
      #menu-appbar .fx-user-name { font-size:20px; font-weight:700; margin:0 0 6px; }
      #menu-appbar .fx-user-meta { font-size:15px; color:#666; margin:0 0 4px; }
      #menu-appbar .fx-user-actions { padding:8px 0; }
      #menu-appbar [role="menuitem"] { display:flex; align-items:center; min-height:48px; padding:8px 24px; font-size:16px; cursor:pointer; }
      #menu-appbar [role="menuitem"] svg { width:22px; height:22px; margin-right:16px; fill:#666; }
      #menu-appbar .MuiDivider-root { border:0; border-top:1px solid #ccc; margin:4px 0; }
    `});
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.MuiModal-root, .MuiPopper-root, .MuiSnackbar-root')) el.remove();
      document.querySelector('header')?.remove();
      document.querySelector('.MuiAppBar-root')?.remove();
      document.body.insertAdjacentHTML('afterbegin', `
        <header class="MuiAppBar-root fx-account-header">
          <button type="button" class="MuiButton-root MuiButton-contained fx-account-btn" aria-controls="menu-appbar" aria-haspopup="true">
            <div class="MuiAvatar-root">P</div>
            <div class="MuiStack-root">
              <span class="MuiTypography-root MuiTypography-caption">Profesional Sintético Ejemplo</span>
              <span class="MuiTypography-root MuiTypography-caption fx-role">Médico</span>
            </div>
            <span class="MuiButton-endIcon"><svg viewBox="0 0 24 24" data-testid="KeyboardArrowDownIcon"><path d="m7 10 5 5 5-5z" fill="currentColor"/></svg></span>
          </button>
        </header>
        <div role="presentation" id="menu-appbar" class="MuiPopover-root MuiMenu-root MuiModal-root">
          <div class="MuiPaper-root MuiPopover-paper MuiMenu-paper" tabindex="-1">
            <ul class="MuiList-root MuiMenu-list" role="menu" tabindex="-1">
              <div class="MuiBox-root fx-user-id" tabindex="0">
                <p class="MuiTypography-root MuiTypography-body1 fx-user-name">Profesional Sintético Ejemplo</p>
                <p class="MuiTypography-root MuiTypography-body2 fx-user-meta">Médico</p>
                <p class="MuiTypography-root MuiTypography-body2 fx-user-meta">Hospital Hanga Roa (Isla De Pascua)</p>
              </div>
              <hr class="MuiDivider-root MuiDivider-fullWidth">
              <div class="MuiBox-root fx-user-actions">
                <li class="MuiButtonBase-root MuiMenuItem-root" role="menuitem">
                  <svg class="MuiSvgIcon-root" viewBox="0 0 24 24" data-testid="PersonAddRoundedIcon"><circle cx="12" cy="12" r="10"/></svg>
                  <p class="MuiTypography-root MuiTypography-body2">Añadir cuenta</p>
                </li>
                <li class="MuiButtonBase-root MuiMenuItem-root" role="menuitem">
                  <svg class="MuiSvgIcon-root" viewBox="0 0 24 24" data-testid="LogoutRoundedIcon"><circle cx="12" cy="12" r="10"/></svg>
                  <p class="MuiTypography-root MuiTypography-body2">Cerrar sesión</p>
                </li>
              </div>
            </ul>
          </div>
        </div>`);
    });
    await settle(page);
    const paperMotion = await page.locator('#menu-appbar .MuiMenu-paper').evaluate(el => getComputedStyle(el).animationName);
    assert.equal(paperMotion, 'none', 'El fondo del menú de usuario permanece opaco mientras aparecen sus opciones');
    await page.screenshot({path:path.join(directory, '1440-menu-usuario.png'), clip:{x:1080, y:0, width:360, height:320}});
    await assertQuality(page, 'Menú de usuario', assert, '#menu-appbar .MuiMenu-paper');
    await assertPalette(page, 'Menú de usuario', assert, '#menu-appbar .MuiMenu-paper');
    const readAccountMenu = () => page.evaluate(() => {
      const style = el => getComputedStyle(el), box = el => el.getBoundingClientRect();
      const paper = document.querySelector('#menu-appbar .MuiMenu-paper');
      const idBox = paper.querySelector('.fx-user-id');
      const [name, role, facility] = idBox.querySelectorAll('p');
      const items = [...paper.querySelectorAll('[role="menuitem"]')];
      const icons = items.map(item => item.querySelector('svg'));
      const btn = document.querySelector('header.MuiAppBar-root button[aria-controls="menu-appbar"]');
      const avatar = btn.querySelector('.MuiAvatar-root');
      const btnRole = btn.querySelector('.fx-role');
      return {
        markedGeneric: paper.hasAttribute('data-hhr-ficha-menu'),
        card: [style(paper).borderTopLeftRadius, style(paper).borderTopWidth, Math.round(box(paper).width)],
        headerBg: style(idBox).backgroundColor,
        textSizes: [style(name).fontSize + '/' + style(name).fontWeight, style(role).fontSize + '/' + style(role).fontWeight, style(facility).fontSize],
        alignedEdge: Math.abs(box(name).left - box(icons[0]).left) <= 1,
        items: items.map(el => [Math.round(box(el).height), style(el).fontSize, style(el).color, style(el).borderTopLeftRadius]),
        icons: icons.map(el => [Math.round(box(el).width), style(el).maskImage !== 'none']),
        trigger: [Math.round(box(avatar).width), style(avatar).backgroundColor, style(btnRole).color],
      };
    });
    const compactAccount = await readAccountMenu();
    assert.equal(compactAccount.markedGeneric, false, 'El menú #menu-appbar no toma marcas genéricas de ficha (DEC-075)');
    assert.deepEqual(compactAccount.card.slice(0, 2), ['8px', '1px'], 'Tarjeta compacta de usuario con borde fino y radio de 8 px (DEC-075)');
    assert.ok(compactAccount.card[2] <= 296, 'Ancho acotado del cuadro de usuario: ' + compactAccount.card[2]);
    assert.equal(compactAccount.headerBg, 'rgb(247, 249, 248)', 'Cabecera de identidad con banda suave (DEC-075)');
    assert.deepEqual(compactAccount.textSizes, ['15px/600', '12px/600', '12px'], 'Jerarquía tipográfica Compacto en identidad (DEC-075)');
    assert.ok(compactAccount.alignedEdge, 'Los iconos de acción se alinean en el mismo margen de lectura de 16 px que el nombre (DEC-075)');
    assert.deepEqual(compactAccount.items, [
      [32, '13px', 'rgb(33, 33, 33)', '6px'],
      [32, '13px', 'rgb(198, 40, 40)', '6px'],
    ], 'Filas compactas de 32 px y «Cerrar sesión» en tinta de alarma (DEC-075): ' + JSON.stringify(compactAccount.items));
    assert.deepEqual(compactAccount.icons, [[16, true], [16, true]], 'Iconos de contorno unificados de 16 px (DEC-075)');
    assert.deepEqual(compactAccount.trigger, [26, 'rgba(255, 255, 255, 0.22)', 'rgba(255, 255, 255, 0.84)'],
      'Botón superior de cuenta legible y armónico sobre la barra verde (DEC-075): ' + JSON.stringify(compactAccount.trigger));
    // Also applies identically on worklists (data-hhr-worklist-page without data-hhr-ficha-theme) and reverts in Eloísa original.
    await page.evaluate(() => {
      delete document.documentElement.dataset.hhrFichaTheme;
      document.documentElement.setAttribute('data-hhr-worklist-page', 'layout');
    });
    const worklistAccount = await readAccountMenu();
    assert.deepEqual([worklistAccount.card[0], worklistAccount.headerBg, worklistAccount.items[1][2]],
      ['8px', 'rgb(247, 249, 248)', 'rgb(198, 40, 40)'], 'Aplica igual en listas de trabajo (DEC-075)');
    await page.evaluate(() => { document.documentElement.removeAttribute('data-hhr-worklist-page'); });
    const nativeAccount = await readAccountMenu();
    assert.equal(nativeAccount.card[0], '16px', 'En «Eloísa original» vuelve el aspecto nativo (DEC-075)');
    await page.close();
  }
} finally {
  await browser.close();
}
