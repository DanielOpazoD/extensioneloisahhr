// The reader of evolutions on the fictional Resumen: every profession, in place, without Historial.
// The worker is stood in by the harness; its own projection is checked on the same invented history.
// node scripts/capture-evolution-reader.mjs <ref|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { extensionSource, fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { checkEvolutionWorkspace } from './check-evolution-workspace.mjs';
import { addPencilFixture } from './fixtures/summary-pencil.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';
import '../extension/clinico/clinical-assessment-clock.js';
import '../extension/clinico/clinical-checklist-note-format.js';
import '../extension/clinico/clinical-checklist-braden-templates.js';
import '../extension/clinico/clinical-checklist-braden.js';
import '../extension/clinico/clinical-checklist-falls.js';

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-evolution-reader.mjs <ref|WORKTREE> <directorio>');

// An invented history, as Eloísa's report writes it: naive wall clocks already in Rapa Nui time (DEC-072).
const entry = (id, at, role, [first, last], note, more = {}) => ({id, OBE_NOTES:note, OBE_PUBLISH_DATETIME:at, HCPR_NAME:role, HCP_FGN:first, HCP_FFN:last, ...more});
function assessment(index, points, fecha, piel = '') {
  const template = globalThis.HhrBradenTemplates[index];
  const fields = template.fields.filter(field => field.type === 'choice');
  const answers = {fecha, piel};
  let remaining = points - fields.length;
  for (const field of fields) {
    const option = Math.min(remaining, field.options.length - 1);
    answers[field.id] = field.options[option].label;
    remaining -= option;
  }
  return globalThis.HhrChecklistBraden.buildDraftEvolutionText(template, answers);
}
const long = 'Paciente de simulación en buenas condiciones generales. ' + 'Sin cambios respecto del control anterior de la simulación. '.repeat(9);
const falls = globalThis.HhrChecklistFalls;
const adultFalls = falls.buildEvolutionText(falls.templates[0], {
  fecha: '2026-04-15', edad: 'mayor-75', factores: ['neurologicas', 'conciencia'],
  farmacos: ['diureticos'], observaciones: 'Medida preventiva ficticia.',
});
const pediatricFalls = falls.buildEvolutionText(falls.templates[1], {
  fecha: '2026-04-14', edad: 'lactante-mayor-preescolar',
  caidas: 'si', antecedentes: ['ninguno'], conciencia: 'no',
});
const recent = [
  {publishDatetime:'2026-04-15T09:12:35', evolutionResume:[entry(41, '2026-04-15T09:12:35', 'Médico', ['Tomás', 'Ejemplo'], 'Evolución médica de prueba.\nPlan de la ronda: mantener conducta de la simulación.')]},
  {publishDatetime:'2026-04-15T07:40:00', evolutionResume:[entry(40, '2026-04-15T07:40:00', 'Enfermera(o)', ['Elena', 'Ejemplo'], '<p>Turno de noche de prueba sin incidentes.</p><p>PAM &lt;65 no registrada; diuresis conservada.</p>')]},
  {publishDatetime:'2026-04-14T16:05:00', evolutionResume:[entry(39, '2026-04-14T16:05:00', 'Kinesiólogo(a)', ['Rosa', 'Ejemplo'], 'Marcha asistida de prueba, tolera 20 m. Satura >94 % con FiO2 <30 %.')]},
  {publishDatetime:'2026-04-14T08:30:00', evolutionResume:[entry(38, '2026-04-14T08:30:00', 'Médico', ['Tomás', 'Ejemplo'], long, {OBE_AMENDED:true}),
    entry(37, '2026-04-14T08:10:00', 'Enfermera(o)', ['Elena', 'Ejemplo'], 'Nota de prueba anulada por su autora.', {IS_CROSSED_OUT:true})]},
  {publishDatetime:'2026-04-13T00:10:00', evolutionResume:[entry(36, '2026-04-13T00:10:00', 'Enfermera(o)', ['Marta', 'Ejemplo'], 'Ingreso de enfermería de prueba: paciente ficticio orientado.')]},
  {evolutionResume:[
    entry(51, '2026-04-15T11:00:00', 'Enfermera(o)', ['Elena', 'Ejemplo'],
      assessment(0, 15, '2026-04-14', 'Piel íntegra en la simulación.')),
    entry(52, '2026-04-15T09:45:00', 'Enfermera(o)', ['Elena', 'Ejemplo'], assessment(1, 7, '2026-04-15')),
    entry(53, '2026-04-15T08:15:00', 'Enfermera(o)', ['Marta', 'Ejemplo'],
      assessment(0, 16, '2026-04-14').replace('Fecha: 14-04-2026', 'Fecha: 14-04-2026\nHora: 08:00'), {ARCHIVED:true}),
    entry(54, '2026-04-15T10:10:00', 'Médico', ['Tomás', 'Ejemplo'],
      '<p>Texto de la nota médica con escala.</p>' + adultFalls.split('\n').map(line => '<p>' + line + '</p>').join('')),
    entry(55, '2026-04-15T09:00:00', 'Enfermera(o)', ['Marta', 'Ejemplo'], pediatricFalls),
    entry(56, '2026-04-15T09:05:00', 'Médico', ['Tomás', 'Ejemplo'],
      '#Escala-Caídas-en-adultos\nFecha: 13-04-2026\nPuntaje: 14 / 30\nRiesgo de caídas: Alto'),
  ]},
];
// Hit the row as a person does. A locator click on the native button would pass even if
// the invisible target were still only 46px wide and most of the caption did nothing.
async function verifyPencilTargets(page, menu, trigger) {
  const rows = menu.locator('.MuiSpeedDialAction-staticTooltip');
  await page.evaluate(() => { window.fixtureWrite = true; });
  for (const row of await rows.all()) {
    const name = await row.locator('.MuiSpeedDialAction-staticTooltipLabel').textContent();
    for (const at of ['bullet', 'label', 'end', 'keyboard']) {
      await trigger.click();
      const button = row.getByRole('menuitem', {name, exact:true});
      await button.scrollIntoViewIfNeeded();
      if (at === 'keyboard') {
        await button.press('Enter');
      } else {
        const panel = await menu.boundingBox(), line = await row.boundingBox();
        const x = at === 'bullet' ? 17 : at === 'end' ? panel.width - 10 : panel.width / 2;
        await page.mouse.click(panel.x + x, line.y + line.height / 2);
      }
      const dialog = page.getByRole('dialog', {name, exact:true});
      await dialog.waitFor({timeout:3000});
      assert.equal(await page.locator('dialog[open]').count(), 1);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
    }
  }
  await page.evaluate(() => { window.fixtureWrite = false; });
}

async function checkCompactRound(page) {
  // The native Stack reserves another 16 px after the icon. Measure the button, not its wrapper.
  await page.addStyleTag({content:'.MuiCardHeader-action > .MuiStack-root[data-hhr-evo-more-box] { padding-right:16px; }'});
  const header = await page.locator('#evolution > .MuiCardHeader-root').evaluate(el => {
    const box = selector => el.querySelector(selector).getBoundingClientRect();
    const open = box('.hhr-evo-entry'), more = box('[data-hhr-evo-more-box] button'), rect = el.getBoundingClientRect();
    const tab = box('.hhr-evo-tabs button'), title = box('.MuiCardHeader-title');
    return {height:rect.height, title:title.height, offset:Math.abs(tab.top + tab.height / 2 - open.top - open.height / 2),
      gap:more.left - open.right, inset:rect.right - more.right,
      delta:Math.abs(open.top + open.height / 2 - more.top - more.height / 2)};
  });
  assert.ok(header.height <= 34 && header.title <= 1 && header.offset <= 1 && header.gap >= 0 && header.gap <= 2 && header.inset <= 10 && header.delta <= 1,
    'Cabecera compacta con expansión y menú juntos en la esquina (DEC-167) ' + JSON.stringify(header));

  const dates = await page.locator('#evolution .hhr-evo-day:visible').evaluateAll(days => days.map(day => getComputedStyle(day).fontSize));
  assert.ok(dates.length && dates.every(size => size === '10px'), 'Fecha discreta en Evolución clínica (DEC-167)');

  const overview = page.locator('.hhr-round-overview');
  const measure = () => page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const care = box('[data-hhr-round="care"]'), action = box('.hhr-round-overview');
    const tiles = [...document.querySelectorAll('[data-hhr-round-tile]')];
    const styles = getComputedStyle(document.querySelector('#medicationEntrySection'));
    const inherited = ['--hhr-empty-heading','--hhr-tile-position'].some(name => styles.getPropertyValue(name));
    return {inherited, careHeight:care.height, triggerTop:action.top + scrollY, medicationTop:box('#medicationEntrySection').top + scrollY,
      inside:action.left >= care.right && action.top >= care.top && action.bottom <= care.bottom,
      gap:Math.round(box('#medicationEntrySection').top - care.bottom),
      visible:tiles.filter(el => getComputedStyle(el).visibility === 'visible').length};
  });
  const closed = await measure();
  assert.equal(closed.inherited, false, 'Los estilos del detalle de secciones no se propagan a Fármacos');
  assert.deepEqual([closed.inside, closed.gap, closed.visible], [true, 12, 0], 'El resumen de secciones cabe junto a Régimen (DEC-168)');
  assert.match(await overview.textContent(), /Sin registros \(9\).*Sin permiso \(2\)/);
  await overview.press('Enter');
  await page.evaluate(() => window.fichaFixture.refresh());
  await settle(page);
  assert.equal(await overview.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await measure(), {...closed, visible:11}, 'El detalle no desplaza el contador, los cuidados ni Fármacos (DEC-168)');
  const anchored = await page.evaluate(() => {
    const trigger = document.querySelector('.hhr-round-overview').getBoundingClientRect();
    return [...document.querySelectorAll('[data-hhr-round-tile]')].every(tile => {
      const rect = tile.getBoundingClientRect();
      return rect.left >= trigger.left - 8 && rect.right <= innerWidth && (rect.top > trigger.bottom || rect.bottom < trigger.top)
        && tile.contains(document.elementFromPoint(rect.left + 5, rect.top + 5));
    });
  });
  assert.ok(anchored, 'Todas las secciones quedan visibles y accesibles sobre las tarjetas (DEC-168)');
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('[data-hhr-round-tile]'))),
    'El detalle abierto conserva los filtros nativos por teclado (DEC-168)');
  await page.keyboard.press('Tab');
  assert.deepEqual(await measure(), closed, 'Tab sale del último filtro y cierra el detalle');
  await overview.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  assert.ok(await overview.evaluate(el => document.activeElement === el));
  assert.deepEqual(await measure(), closed);
  await overview.click();
  await page.locator('[data-hhr-round="care"]').first().click({position:{x:6,y:6}});
  assert.deepEqual(await measure(), closed);
  await overview.press('Enter');
  await overview.press('Space');
  assert.deepEqual(await measure(), closed);
}

async function checkNursingScales(browser, assets, directory) {
  const page = await browser.newPage({viewport:{width:1280,height:800}});
  await page.route('**/*', route => route.fulfill({body:''}));
  await page.goto('https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/1#hhr-escalas');
  await page.setContent(summaryPage());
  await page.evaluate(() => {
    if (!document.getElementById('invasiveDeviceEntrySection')) {
      const devices = document.createElement('section');
      devices.id = 'invasiveDeviceEntrySection';
      document.querySelector('main')?.append(devices);
    }
  });
  await page.clock.setFixedTime(new Date('2026-12-16T18:00:00Z'));
  await mountFicha(page, assets, {notes:{14:[]}});
  const tools = page.locator('.hhr-nursing-scales');
  await tools.locator('button:focus').waitFor({timeout:3000});
  // DEC-173 (retirado 29-12-2026): en Escalas de la ficha se omiten los Dispositivos invasivos.
  assert.deepEqual(await tools.locator(':scope > button').allTextContents(), ['Braden', 'Caídas']);
  for (const name of ['Braden','Caídas']) {
    await tools.getByRole('button', { name:'Aplicar escala de ' + name }).click({timeout:3000});
  }
  assert.deepEqual(await page.evaluate(()=>window.fichaAppliedInstruments), [['braden','1'],['falls','1']]);
  await page.evaluate(notes=>{
    window.fichaInstrumentNotes = {14:notes};
    window.fichaFixture.instruments.reload();
  }, [
    {note:assessment(0,18,'2026-12-16'),crossedOut:true},
    {note:assessment(0,14,'2026-12-15'),author:'Enfermería A'},
    {note:assessment(0,10,'2026-12-14'),author:'Enfermería B'},
    {note:assessment(1,12,'2026-12-13'),archived:true},
  ]);
  await tools.locator('summary').click({timeout:3000});
  assert.deepEqual(await tools.locator('.hhr-scale-plot button').allTextContents(), ['1014-12','1415-12']);
  for (const width of [1280,390]) {
    await page.setViewportSize({width,height:800});
    await settle(page);
    assert.ok(await tools.evaluate(node=>node.scrollWidth <= node.clientWidth+1));
    await tools.screenshot({path:path.join(directory, width+'-escalas.png')});
  }
  await page.close();
}

async function capturePencil(browser, assets, directory) {
  for (const [width, height] of [[1440,900], [390,380]]) {
    const page = await browser.newPage({viewport:{width,height}, deviceScaleFactor:1});
    const evolutionName = width === 1440 ? 'Evolución' : 'Valoración';
    const route = width === 1440 ? 'encounter-list' : 'encounter-list-nurse';
    await page.route('https://fichamedico.rayensalud.cl/**', request => request.fulfill({body:''}));
    await page.goto('https://fichamedico.rayensalud.cl/dashboard/' + route + '/1');
    await page.setContent(summaryPage());
    await page.evaluate(() => {
      const card = document.getElementById('evolution'), body = card.querySelector('.MuiCardContent-root');
      body.insertAdjacentHTML('afterbegin', '<p class="MuiTypography-root MuiTypography-body2">Evolución:</p>');
      const alternate = Object.assign(document.createElement('button'), {textContent:'Acción de prueba', hidden:true});
      alternate.dataset.fixtureToolbar = '';
      card.querySelector('.MuiCardHeader-action').append(alternate);
      body.querySelector('.MuiTypography-caption').textContent = 'Evolución: texto escrito en una nota ficticia.';
    });
    const actionCount = await addPencilFixture(page, evolutionName);
    if (revision === 'WORKTREE' && width === 1440) {
      await page.locator('.fixture-pencil .MuiSpeedDial-fab').evaluate(el => el.setAttribute('aria-label', 'summary button form'));
    }
    await mountFicha(page, assets, {});
    await settle(page);
    const note = page.locator('#evolution');
    if (revision === 'WORKTREE') {
      const shortcut = page.getByRole('button', {name:'Nueva evolución', exact:true});
      await note.evaluate(card => card.scrollIntoView({block:'end'}));
      await shortcut.waitFor();
      if (width < 560) {
        assert.ok(await shortcut.evaluate(el => {
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }), 'El lápiz y Centro HHR dejan accesible el centro del botón');
        await page.evaluate(() => scrollBy(0, 100));
        await settle(page);
      }
      const round = note.locator('xpath=ancestor::*[@data-hhr-round="frame"][1]');
      await round.evaluate(el => el.setAttribute('data-hhr-round-arriving', ''));
      if (width === 1440) await shortcut.waitFor({state:'hidden'});
      else assert.ok(await shortcut.isVisible(), 'En una columna la nota ya visible conserva su acción');
      await round.evaluate(el => el.removeAttribute('data-hhr-round-arriving'));
      await shortcut.waitFor();
      const drift = await note.evaluate(card => {
        const button = document.getElementById('hhr-summary-new-evolution');
        const gap = () => card.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom;
        const before = gap(), originalTop = card.getBoundingClientRect().top;
        const position = card.style.position, top = card.style.top;
        card.style.position = 'relative';
        card.style.top = '15px';
        const result = {distance:card.getBoundingClientRect().top - originalTop, drift:Math.abs(gap() - before)};
        card.style.top = top;
        card.style.position = position;
        return result;
      });
      assert.equal(drift.distance, 15, 'La tarjeta de prueba se desplazó 15 px');
      assert.ok(drift.drift <= 1, 'El botón acompaña a la tarjeta antes del siguiente fotograma');
      const [card, button] = await Promise.all([note.boundingBox(), shortcut.boundingBox()]);
      assert.ok(button.x + button.width <= card.x + card.width && card.x + card.width - (button.x + button.width) <= 24
        && card.y + card.height - (button.y + button.height) <= 8 && button.y + button.height < card.y + card.height,
      'Nueva evolución se alinea en el pie, a la derecha de la tarjeta (DEC-052)');
      const overlapping = await note.evaluate(card => {
        const corner = document.getElementById('hhr-summary-new-evolution').getBoundingClientRect();
        return [...card.querySelectorAll('button')].some(button => {
          const box = button.getBoundingClientRect();
          return box.width && box.height && box.left < corner.right && box.right > corner.left &&
            box.top < corner.bottom && box.bottom > corner.top;
        });
      });
      assert.equal(overlapping, false, 'El botón de nueva evolución deja libres los controles nativos');
      const corner = await shortcut.evaluate(el => [el.textContent.trim(), getComputedStyle(el).borderRadius,
        parseFloat(getComputedStyle(document.querySelector('#evolution')).borderBottomWidth)]);
      // A circle: a square box whose corner, the pill of DEC-125, reaches half its side.
      const circle = corner[1].endsWith('px') && parseFloat(corner[1]) >= button.width / 2;
      assert.ok(corner[0] === '+' && circle && corner[2] < 2 && Math.abs(button.width - button.height) < 1,
        'Nueva evolución es un círculo con + sin pie horizontal (DEC-052, DEC-125)');
      const plus = await shortcut.locator('span').boundingBox();
      assert.ok(Math.abs(plus.x + plus.width / 2 - button.x - button.width / 2) < .5
        && Math.abs(plus.y + plus.height / 2 - button.y - button.height / 2) < .5,
      'Los dos trazos del + comparten el centro del círculo (DEC-167)');
      await page.evaluate(() => { window.fixtureWrite = true; });
      await shortcut.press('Enter');
      const editor = page.getByRole('dialog', {name:evolutionName, exact:true});
      await editor.waitFor();
      assert.equal(await editor.locator('textarea').inputValue(), '');
      assert.ok(await editor.locator('textarea').evaluate(field => document.activeElement === field));
      await page.keyboard.press('Escape');
      await editor.waitFor({state:'detached'});
      assert.ok(await shortcut.evaluate(button => document.activeElement === button));
      await page.evaluate(() => {
        window.fixtureWrite = false;
        history.pushState({}, '', location.pathname.replace(/1$/, '2'));
        window.fixturePencilAction = null;
        document.getElementById('hhr-summary-new-evolution').click();
      });
      assert.equal(await page.evaluate(() => window.fixturePencilAction), null, 'El acceso espera al nuevo episodio');
      await page.evaluate(() => {
        history.back();
      });
      await page.waitForURL('**/1');
    }
    const trigger = page.getByRole('button', {name:'Acciones del resumen'});
    const bar = page.locator('#hhr-clinical-operations-bar');
    const menu = page.locator('#summarybuttonform-actions');
    const shade = page.locator('.fixture-pencil-shade');
    if (revision === 'WORKTREE') {
      const shape = await note.evaluate(card => {
        const duplicate = card.querySelector('.MuiCardContent-root > p');
        const text = card.querySelector('.MuiCardContent-root .MuiTypography-caption');
        return [card.hasAttribute('data-hhr-evo-toolbar'), duplicate.getBoundingClientRect().height, text.textContent];
      });
      assert.deepEqual(shape, [false, 1, 'Evolución: texto escrito en una nota ficticia.'],
        'Solo el rótulo nativo se retira de la vista, también con otra estructura de herramientas (DEC-037)');
    }
    await note.evaluate(card => {
      card.querySelector('[data-fixture-toolbar]').remove();
      card.querySelector('.MuiCardContent-root .MuiTypography-caption').textContent =
        'Nota de prueba para revisar la presentación.\nLa ficha conserva el contenido y la firma de la evolución.';
      window.fichaFixture.refresh();
    });
    await settle(page);
    if (width === 1440 && revision === 'WORKTREE') await note.screenshot({path:path.join(directory, 'evolucion-sin-rotulo-duplicado.png')});
    const originalWidth = await bar.evaluate(element => element.offsetWidth);
    await trigger.click();
    await shade.evaluate(element => new Promise(resolve => {
      if (getComputedStyle(element).opacity === '1') resolve();
      else element.addEventListener('transitionend', resolve, {once:true});
    }));
    await page.screenshot({path:path.join(directory, width + '-menu-del-lapiz.png')});
    if (revision === 'WORKTREE') {
      const limits = await menu.evaluate(element => {
        const panel = element.getBoundingClientRect(), trigger = element.previousElementSibling.getBoundingClientRect();
        const axis = [...element.querySelectorAll('.MuiSpeedDialAction-staticTooltipLabel')].map(label => label.getBoundingClientRect().left);
        return [panel.left >= 0 && panel.right <= innerWidth, panel.top >= 0 && Math.abs(panel.bottom - trigger.top) <= 1,
          element.scrollHeight > element.clientHeight, Math.max(...axis) - Math.min(...axis) <= 1];
      });
      assert.deepEqual(limits, [true, true, width < 500, true], 'El menú se mantiene junto al lápiz y sus rótulos comparten un eje (DEC-038)');
      assert.ok(await menu.evaluate(panel => [...panel.children].every(row =>
        row.offsetHeight === Math.max(32, row.firstElementChild.offsetHeight) &&
        getComputedStyle(row).transitionDelay.split(',').every(delay => parseFloat(delay) === 0) &&
        [...row.children].every(child => getComputedStyle(child).transitionProperty === 'none'))),
        'Las filas se adaptan al texto y responden sin las demoras escalonadas del lápiz (DEC-038)');
      assert.equal(await menu.getByRole('menuitem').count(), actionCount);
      assert.ok(await bar.evaluate((element, width) => {
        const box = element.getBoundingClientRect();
        element.querySelector('button').focus();
        const target = document.elementFromPoint(box.left + 5, box.top + 5);
        return element.offsetWidth === width && getComputedStyle(element).visibility === 'hidden' &&
          !element.contains(document.activeElement) && Boolean(target?.closest('.fixture-pencil-shade,.fixture-pencil'));
      }, originalWidth), 'La barra queda fuera del puntero y del teclado mientras se muestra el fondo');
      await trigger.press('ArrowUp');
      const evolution = menu.getByRole('menuitem', {name:evolutionName, exact:true});
      assert.ok(await evolution.evaluate(element => document.activeElement === element));
      assert.equal(await evolution.evaluate(element => getComputedStyle(element).outlineStyle), 'solid');
      await page.keyboard.press('Escape');
      assert.ok(await trigger.evaluate(element => document.activeElement === element && element.getAttribute('aria-expanded') === 'false'));
      assert.equal(await bar.evaluate(element => getComputedStyle(element).visibility), 'hidden', 'La barra espera el fin del desvanecimiento');
      await bar.waitFor({state:'visible'});
      // Rayen can also move focus back to the pencil without closing the controlled menu.
      await trigger.click();
      await trigger.press('ArrowUp');
      await menu.evaluate(panel => panel.addEventListener('keydown', event => {
        event.stopPropagation();
        panel.previousElementSibling.focus({preventScroll:true});
      }, {once:true}));
      await page.keyboard.press('Escape');
      await menu.waitFor({state:'hidden'});
      assert.ok(await trigger.evaluate(el => document.activeElement === el && el.getAttribute('aria-expanded') === 'false'),
        'Escape cierra también el lápiz controlado y conserva el foco en su botón');
      await bar.waitFor({state:'visible'});
      await trigger.click();
      const label = menu.getByText(evolutionName, {exact:true});
      await label.scrollIntoViewIfNeeded();
      const point = await label.boundingBox();
      await page.mouse.move(point.x + point.width - 12, point.y + point.height / 2);
      const hovered = await evolution.evaluate(element => {
        const dot = getComputedStyle(element.parentElement, '::before');
        return [element.matches(':hover'), getComputedStyle(element).backgroundColor, dot.width, dot.backgroundColor === dot.color];
      });
      assert.deepEqual(hovered, [true, 'rgba(0, 0, 0, 0)', '6px', true], 'La viñeta responde al cursor sin cubrir el rótulo (DEC-038)');
      await page.mouse.down();
      await page.mouse.up();
      assert.equal(await page.evaluate(() => window.fixturePencilAction), evolutionName, 'Pulsar al final de la fila activa el botón de Eloísa');
      await bar.waitFor({state:'visible'});
      await verifyPencilTargets(page, menu, trigger);
      if (width === 1440) {
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:'off'})));
        const originalTrigger = page.getByRole('button', {name:'summary button form'});
        await originalTrigger.click();
        assert.equal(await bar.evaluate(element => getComputedStyle(element).visibility), 'hidden', 'La barra también espera con Eloísa original');
        await shade.click({position:{x:5,y:5}});
        await bar.waitFor({state:'visible'});
        await originalTrigger.click();
        await page.evaluate(() => {
          document.querySelector('.fixture-pencil').remove();
          document.querySelector('.fixture-pencil-shade').remove();
          window.fichaFixture.refresh();
        });
        await bar.waitFor({state:'visible'});
      }
    }
    await page.close();
  }
}

// The fallback note must not move the following row when the history becomes available (DEC-163).
async function checkLongPreview(browser, assets) {
  const page = await browser.newPage({viewport:{width:1451, height:833}});
  await page.setContent(summaryPage());
  await page.locator('#evolution .MuiTypography-caption').first().evaluate(el => { el.textContent = el.textContent.repeat(16); });
  await mountFicha(page, assets, {theme:'compact', notes:{14:'unavailable'}});
  const card = page.locator('#evolution');
  const initial = await card.evaluate(el => el.offsetHeight);
  for (const height of [897, 1080]) {
    await page.setViewportSize({width:1451, height});
    await page.evaluate(() => window.fichaFixture.refresh());
    await settle(page);
    assert.equal(await card.evaluate(el => el.offsetHeight), initial, 'La nota larga conserva la altura de la ronda');
    assert.ok(await card.locator('[data-hhr-note-text]').evaluate(el => {
      el.scrollTop = el.scrollHeight;
      return getComputedStyle(el).overflowY === 'auto' && el.scrollTop > 0 &&
        el.scrollHeight - el.scrollTop - el.clientHeight <= 1 && el.getBoundingClientRect().bottom <= el.closest('#evolution').getBoundingClientRect().bottom;
    }), 'Se puede llegar al final de la nota dentro de la tarjeta');
  }
  await page.close();
}

await mkdir(directory, {recursive:true});
const assets = await fichaAssets(revision);
const browser = await chromium.launch();
try {
  if (revision === 'WORKTREE') {
    await checkLongPreview(browser, assets);
    await checkEvolutionWorkspace(browser, assets, directory);
  }
  if (revision === 'WORKTREE') await checkNursingScales(browser, assets, directory);
  await capturePencil(browser, assets, directory);
  const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent(summaryPage());
  await settle(page);
  // What the worker would answer: its own projection of the invented history.
  await page.addScriptTag({content:await extensionSource(revision)('ficha/ficha-evolution-notes.js')});
  const notes = await page.evaluate(recent => ({14:window.HhrFichaEvolutionNotes.project(recent)}), recent);
  assert.deepEqual(notes[14].filter(note => Number(note.id) < 50).map(note => [note.id, note.day, note.time, note.role, note.author]), [
    ['41', '15-04-2026', '09:12', 'Médico', 'Tomás Ejemplo'], ['40', '15-04-2026', '07:40', 'Enfermera(o)', 'Elena Ejemplo'],
    ['39', '14-04-2026', '16:05', 'Kinesiólogo(a)', 'Rosa Ejemplo'], ['38', '14-04-2026', '08:30', 'Médico', 'Tomás Ejemplo'],
    ['37', '14-04-2026', '08:10', 'Enfermera(o)', 'Elena Ejemplo'], ['36', '13-04-2026', '00:10', 'Enfermera(o)', 'Marta Ejemplo'],
  ], 'El historial se lee de la más reciente a la más antigua, conservando la hora local de Rapa Nui sin desfase de -2 h (DEC-072)');
  await mountFicha(page, assets, {notes});
  for (let turn = 0; turn < 4; turn++) { await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh'))); await settle(page); }

  if (revision === 'WORKTREE') await checkCompactRound(page);

  // The card as a stack of notes (owner, 29-11-2026): under Eloísa's note, the nurse's last one in the medical ficha,
  // then the earlier ones. A long note leaves them no room; a brief one shows them, and the card keeps its height.
  const stacked = () => page.evaluate(() => {
    const stack = document.querySelector('[data-hhr-evo-stack]'), card = document.getElementById('evolution');
    const bottom = el => Math.round(el.getBoundingClientRect().bottom);
    // Eloísa's note ends where its text ends, and the earlier ones follow it: no empty lines between them.
    const text = card.querySelector('[data-hhr-note-text], .MuiCardContent-root > p');
    return { gap: stack && text ? Math.round(stack.getBoundingClientRect().top - text.getBoundingClientRect().bottom) : null,
      // The tools of the note stay in the ⋮ of its heading, the stack beside them or not.
      toolbar: card.hasAttribute('data-hhr-evo-toolbar'), toolsInLine: [...card.querySelectorAll('.MuiCardContent-root button.MuiIconButton-root')].filter(el => el.getClientRects().length).length,
      height: stack ? Math.round(stack.getBoundingClientRect().height) : null, card: bottom(card), alerts: bottom(document.querySelector('[data-hhr-round="alerts"]')),
      first: stack?.querySelector('article strong')?.textContent, shown: stack ? [...stack.querySelectorAll('article')].filter(item => item.getBoundingClientRect().top < stack.getBoundingClientRect().bottom).length : 0 };
  });
  await page.waitForFunction(() => document.querySelector('[data-hhr-evo-stack] article'));
  const longNote = await stacked();
  const content = page.locator('#evolution > .MuiCardContent-root');
  await content.evaluate(block => { window.fixtureNote = [...block.childNodes];
    block.replaceChildren(Object.assign(document.createElement('p'), {className:'MuiTypography-root MuiTypography-body2', textContent:'Nota breve de prueba.'})); });
  await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
  await page.waitForTimeout(300);
  const briefNote = await stacked();
  // Many long notes, as on a long stay (read on the page 30-11-2026): the card keeps its height and scrolls inside.
  const crowded = await page.evaluate(async () => {
    const card = document.getElementById('evolution'), stack = card.querySelector('[data-hhr-evo-stack]');
    const before = Math.round(card.getBoundingClientRect().height);
    const items = [...stack.children];
    for (let copy = 0; copy < 6; copy++) for (const item of items) stack.append(item.cloneNode(true));
    for (const text of [...stack.querySelectorAll('p')].slice(items.length)) text.textContent = text.textContent.repeat(4);
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => setTimeout(resolve, 400));
    const after = Math.round(card.getBoundingClientRect().height);
    const scrolls = card.scrollHeight > card.clientHeight + 20 && getComputedStyle(card).overflowY === 'auto' &&
      getComputedStyle(card.querySelector(':scope > .MuiCardHeader-root')).position === 'sticky';
    const opacity = () => getComputedStyle(card, '::after').opacity;
    const initialShadow = opacity();
    const clip = {
      borderBottom: parseFloat(getComputedStyle(card).borderBottomWidth) || 0,
      afterHeight: parseFloat(getComputedStyle(card, '::after').height) || 0,
      insetClip: card.clientHeight < card.offsetHeight,
    };
    card.scrollTop = card.scrollHeight;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const finalShadow = opacity();
    const head = card.querySelector(':scope > .MuiCardHeader-root');
    const pinned = Math.abs(head.getBoundingClientRect().top - card.getBoundingClientRect().top) <= 2;
    const reachesEnd = card.scrollTop > 0 && Math.abs(card.scrollTop + card.clientHeight - card.scrollHeight) <= 1;
    stack.replaceChildren(...items);
    card.scrollTop = 0;
    return { before, after, scrolls, pinned, reachesEnd, shadows:[initialShadow, finalShadow], clip };
  });
  assert.ok(crowded.pinned && crowded.reachesEnd, 'Al llegar al final de Evolución, sus acciones siguen visibles');
  assert.ok(Math.abs(crowded.after - crowded.before) <= 1 && crowded.scrolls,
    'Con muchas evoluciones, la tarjeta conserva su altura y se recorre por dentro, con su encabezado fijo (DEC-023): ' + JSON.stringify(crowded));
  assert.deepEqual(crowded.shadows, ['1','0'], 'La pista de Evolución desaparece al leer la última nota (DEC-049)');
  assert.ok(crowded.clip.borderBottom >= 6 && crowded.clip.insetClip && crowded.clip.afterHeight >= 16,
    'El texto de Evolución se recorta antes del borde inferior y se atenúa con la pista de desplazamiento: ' + JSON.stringify(crowded.clip));
  await page.locator('[data-hhr-round="note"]').screenshot({path:path.join(directory, 'evolucion-con-pila.png')});
  await content.evaluate(block => { block.replaceChildren(...window.fixtureNote); delete window.fixtureNote; });
  await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
  await settle(page);
  assert.ok(longNote.toolbar && longNote.toolsInLine === 0 && longNote.gap !== null && longNote.gap <= 60 && Math.abs(longNote.card - longNote.alerts) <= 1,
    'Con la pila, las herramientas de la nota siguen en su ⋮, la pila sigue a la nota sin líneas vacías y la tarjeta conserva su altura: ' + JSON.stringify(longNote));
  assert.ok(briefNote.first === 'Médico' && briefNote.height > 150 && briefNote.shown >= 2 && Math.abs(briefNote.card - briefNote.alerts) <= 1,
    'Con una nota breve, la pila llena la tarjeta, que termina donde terminan Alertas, y muestra las seleccionadas por hora (DEC-060): ' + JSON.stringify(briefNote));
  const minimum = await page.evaluate(async () => {
    const clear = [...document.querySelectorAll('#alertEntrySection .MuiCardContent-root > .MuiBox-root:first-child, #shiftChangeObservation .MuiCardContent-root > .MuiBox-root:first-child')];
    const saved = clear.map(list => [...list.childNodes]);
    const paint = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    clear.forEach(list => list.replaceChildren());
    document.dispatchEvent(new Event('fixture-refresh')); await paint();
    const card = document.querySelector('#evolution');
    const height = card.getBoundingClientRect().height;
    const handoff = document.querySelector('#shiftChangeObservation');
    const handoffHeight = handoff.getBoundingClientRect().height;
    clear.forEach((list,i) => list.replaceChildren(...saved[i]));
    document.dispatchEvent(new Event('fixture-refresh')); await paint();
    const title = handoff.querySelector(".MuiCardHeader-title");
    const alert = document.querySelector('#alertEntrySection [data-hhr-entry-row]');
    const observation = alert.cloneNode(true);
    handoff.querySelector('.MuiCardContent-root > .MuiBox-root').append(observation);
    const messageSize = row => getComputedStyle(row.querySelector(':scope > :first-child > :last-child > .MuiTypography-body2')).fontSize;
    const sizes = [getComputedStyle(title).fontSize, messageSize(observation), messageSize(alert)];
    observation.remove();
    return {height, handoffHeight, titleHeight:title.getBoundingClientRect().height, sizes};
  });
  assert.deepEqual(minimum.sizes, ['13px','12px','13px'], 'Observaciones más pequeñas sin reducir las alertas (DEC-165)');
  assert.ok(minimum.handoffHeight >= 32 && minimum.handoffHeight <= Math.max(42, minimum.titleHeight + 14) && minimum.titleHeight <= 42, 'Entrega vacía: ' + minimum.handoffHeight);
  assert.ok(minimum.height >= 460, 'La pila de Evolución conserva su mínimo con ambas listas vacías (DEC-058): ' + minimum);
  const open = page.locator('#evolution').getByRole('button', {name:'Ver evoluciones', exact:true});
  const preview = page.locator('#evolution [data-hhr-evolution-block] > .MuiTypography-caption');
  const current = notes[14].find(note => note.id === '41');
  await preview.evaluate((el, note) => {
    el.textContent = note;
    window.fichaFixture.refresh();
  }, current.note);
  await page.waitForFunction(() => document.querySelector('[data-hhr-evo-current-content]'));
  assert.ok(await preview.isHidden(), 'La nota de origen queda representada por la primera fila');
  // DEC-163. The profession tabs are local to the note, never another native tab strip around the round.
  const professionBar = page.getByRole('tablist', {name:'Evoluciones por profesión'});
  const stackReads = await page.evaluate(() => window.fichaStackRequests.length);
  assert.deepEqual(await professionBar.getByRole('tab').allTextContents(), ['Enfermería','Medicina','Otros']);
  for (const [name, role] of [['Enfermería','nursing'], ['Otros','other'], ['Medicina','medical']]) {
    await professionBar.getByRole('tab', {name, exact:true}).click();
    await page.evaluate(() => window.fichaFixture.refresh());
    assert.equal(await professionBar.getByRole('tab', {selected:true}).textContent(), name);
    const roles = await page.locator('[data-hhr-evo-stack-note]').evaluateAll(list => list.map(el => el.dataset.hhrEvoStackNote));
    assert.ok(roles.length && roles.every(value => value === role));
    const [left, center, right] = await Promise.all(['note','vitals','handoff'].map(part =>
      page.locator('[data-hhr-round="' + part + '"]').first().boundingBox()));
    assert.ok(left.height >= 460 && left.x + left.width <= center.x && center.x + center.width <= right.x &&
      Math.abs(left.y - center.y) <= 1 && Math.abs(center.y - right.y) <= 1, 'La fila mantiene las tres columnas al cambiar de profesión');
  }
  assert.equal(await page.evaluate(() => window.fichaStackRequests.length), stackReads, 'Cambiar de profesión reutiliza la lectura del episodio');
  assert.ok(await open.evaluate(button => getComputedStyle(button).fontSize === '0px' &&
    getComputedStyle(button,'::before').maskImage !== 'none' && button.title === 'Ver evoluciones'), 'Acceso de expansión sin texto visible');

  const uniformRows = await page.locator('[data-hhr-evo-stack] > article').evaluateAll(rows => rows.slice(0, 2).map(row => {
    const article = getComputedStyle(row), header = getComputedStyle(row.firstElementChild), body = row.lastElementChild, text = getComputedStyle(body);
    const inset = parseFloat(article.paddingLeft) + parseFloat(article.paddingRight);
    return {role:row.querySelector('strong').textContent, display:header.display,
      width:body.getBoundingClientRect().width, availableWidth:row.getBoundingClientRect().width - inset, measure:text.maxInlineSize,
      style:[text.fontFamily, text.fontSize, text.lineHeight, text.color, article.paddingBlock]};
  }));
  assert.deepEqual(uniformRows.map(row => row.role), ['Médico', 'Médico']);
  assert.equal(uniformRows[0].display, 'flex');
  assert.deepEqual(uniformRows[0].style, uniformRows[1].style, 'La nota actual y las anteriores tienen el mismo formato (DEC-031)');
  assert.ok(uniformRows[0].width === uniformRows[1].width && uniformRows.every(row => row.measure === 'none' &&
    Math.abs(row.width - row.availableWidth) <= 1), 'Las notas ocupan todo el ancho disponible de la tarjeta (DEC-047): ' + JSON.stringify(uniformRows));
  const instruments = page.getByRole('region', {name:'Valoraciones de las evoluciones'});
  const instrumentsTable = instruments.getByRole('table', {name:'Instrumentos de evaluación'});
  const instrumentRows = instrumentsTable.locator('tbody tr');
  const openScore = instrumentRows.first().getByRole('button', {name:/, nota del /});
  await instrumentsTable.waitFor();
  assert.equal(await instrumentsTable.locator('caption').count(), 0);
  assert.equal(await instrumentsTable.getByRole('columnheader', {name:'Profesional', exact:true}).count(), 1);
  assert.equal(await instruments.getByRole('button', {name:'Ver Scores', exact:true}).count(), 0);
  assert.equal(await instrumentsTable.getByRole('columnheader', {name:'Acciones', exact:true}).count(), 1);
  await instrumentRows.first().getByRole('button', {name:'Aplicar Caídas en adultos', exact:true}).press('Enter');
  await instrumentsTable.getByRole('button', {name:'Aplicar Braden Q', exact:true}).click();
  assert.deepEqual(await page.evaluate(() => window.fichaAppliedInstruments),
    [['hhr-caidas-adulto','1'], ['hhr-lpp-braden-q','1']], 'Cada fila abre su pauta en el episodio activo (DEC-033)');
  assert.deepEqual(await instrumentRows.evaluateAll(rows => rows
    .filter(row => row.cells[0].textContent.startsWith('Caídas'))
    .map(row => [row.cells[0].textContent, row.cells[2].textContent, row.cells[5].textContent])), [
    ['Caídas en adultos', '8 / 30', 'Tomás Ejemplo'],
    ['Caídas pediátricas', '4 / 10', 'Marta Ejemplo'],
    ['Caídas en adultos', '14 / 30', 'Tomás Ejemplo'],
  ], 'Instrumentos muestra el nombre de cada profesional (DEC-030, DEC-032)');
  const nearInstruments = await instruments.evaluate(panel => {
    const native = document.getElementById('encounterFormEntry');
    return [panel.previousElementSibling === native, getComputedStyle(native.querySelector('.MuiCardContent-root')).display];
  });
  assert.deepEqual(nearInstruments, [true, 'none'], 'La tabla acompaña al instrumento nativo y ocupa el espacio de una sección con datos');
  const instrumentBody = page.locator('#encounterFormEntry > .MuiCardContent-root');
  await instrumentBody.evaluate(body => {
    // Native populated nutrition alongside a second native evaluation.
    const makeForm = (title, record, fixture) => {
      const section = document.createElement('section');
      section.dataset.fixture = fixture;
      const card = document.createElement('div');
      card.className = 'MuiCard-root';
      const heading = document.createElement('span');
      heading.className = 'MuiCardHeader-title';
      heading.textContent = title;
      const table = document.createElement('table');
      table.createTBody().insertRow().insertCell().textContent = record;
      card.append(heading, table);
      section.append(card);
      return section;
    };
    body.replaceChildren(makeForm('Formularios Nutrición', 'Datos alimentarios ficticios', 'nutrition'),
      makeForm('Otro instrumento', 'Valoración nativa ficticia', 'other'));
    window.fichaFixture.refresh();
  });
  const nutrition = instrumentBody.locator('[data-fixture="nutrition"]');
  const otherInstrument = instrumentBody.locator('[data-fixture="other"]');
  assert.ok(await nutrition.isHidden(), 'Se oculta Nutrición incluso con registros (DEC-032)');
  assert.ok(await otherInstrument.isVisible(), 'Los demás instrumentos nativos siguen en la sección');
  await otherInstrument.evaluate(el => { el.remove(); window.fichaFixture.refresh(); });
  assert.ok(await instrumentBody.isHidden(), 'El espacio del formulario oculto también se retira');
  await page.clock.setFixedTime(new Date('2026-04-17T04:30:00Z'));
  await page.evaluate(() => window.fichaFixture.refresh());
  await instruments.locator('..').screenshot({path:path.join(directory, 'instrumentos-evaluacion.png')});
  // If Eloísa shows a scored evolution as the current note, hide its entire read-only card body.
  const noteWithScore = notes[14].find(note => note.id === '54');
  await preview.evaluate((el, note) => {
    window.originalEvolutionPreview = el.innerHTML;
    el.innerHTML = note;
    window.fichaFixture.refresh();
  }, noteWithScore.note);
  assert.ok(await content.isHidden(), 'La tarjeta omite la evolución completa que contiene el instrumento (DEC-030)');
  assert.ok(await open.isVisible(), 'Ver evoluciones permanece accesible');
  const geometry = await page.locator('#evolution').evaluate(card => {
    const header = card.querySelector('.MuiCardHeader-root'), tabs = header.querySelector('.hhr-evo-tabs');
    const stack = card.querySelector('[data-hhr-evo-stack]');
    card.scrollTop = 0;
    const before = header.getBoundingClientRect(), name = tabs.getBoundingClientRect();
    const list = stack.getBoundingClientRect();
    // Three separate filters can fit within the card. Exercise sticky positioning with a long list.
    const extra = card.scrollHeight <= card.clientHeight ? [...stack.cloneNode(true).children] : [];
    stack.append(...extra);
    card.scrollTop = 120;
    const stays = card.scrollTop > 0 && Math.abs(header.getBoundingClientRect().top - before.top) < 1;
    card.scrollTop = 0;
    extra.forEach(el => el.remove());
    return {headerAbove:before.bottom <= list.top + 1, full:Math.abs(before.width - list.width) < 2,
      horizontal:name.width > name.height * 2, stays};
  });
  assert.deepEqual(geometry, {headerAbove:true, full:true, horizontal:true, stays:true},
    'Encabezado horizontal y fijo sobre la lista cuando la nota actual es un instrumento (DEC-031)');
  await preview.evaluate(el => {
    el.innerHTML = window.originalEvolutionPreview;
    delete window.originalEvolutionPreview;
    window.fichaFixture.refresh();
  });
  assert.ok((await page.locator('[data-hhr-evo-stack] > article p').first().textContent()).startsWith('Evolución médica de prueba.'));
  await page.locator('[data-hhr-round="note"]').screenshot({path:path.join(directory, 'evolucion-formato-unificado.png')});
  await page.evaluate(() => {
    window.fichaInstrumentNotes = {14:'Fallo simulado'};
    window.fichaFixture.instruments.reload();
  });
  await instruments.getByRole('button', {name:'Reintentar', exact:true}).waitFor();
  assert.equal(await instrumentRows.count(), 6, 'Ante un fallo de lectura se conservan las valoraciones del episodio');
  await page.evaluate(() => { delete window.fichaInstrumentNotes; });
  await instruments.getByRole('button', {name:'Reintentar', exact:true}).click();
  await instruments.getByRole('button', {name:'Reintentar', exact:true}).waitFor({state:'hidden'});

  const reader = page.getByRole('dialog', {name:'Evoluciones del episodio'});
  const filters = reader.getByRole('group', {name:'Evoluciones por profesión'});
  const shown = reader.locator('.hhr-evo-reader-note');
  const dayHeads = reader.locator('.hhr-evo-day');
  const heads = () => shown.locator('header').evaluateAll(list => list.map(head => [...head.children].map(part => part.textContent).join(' | ')));
  await open.focus();
  await page.keyboard.press('Enter');
  await shown.first().waitFor();
  // The owner asked to read the evolutions of other professionals without going to Historial.
  assert.equal(await page.getByRole('tab', {name:'Resumen', exact:true}).getAttribute('aria-selected'), 'true', 'El lector se abre sobre el Resumen: no cambia de pestaña');
  assert.deepEqual(await page.evaluate(() => window.fichaNoteRequests), [['1', 14]], 'Lee una vez los últimos 14 días del episodio abierto');
  assert.deepEqual((await dayHeads.allTextContents()).map(day => day.split(' · ').at(-1)),
    ['15-04-2026', '14-04-2026', '13-04-2026'], 'Cada fecha encabeza una sola vez sus notas (DEC-060)');
  assert.deepEqual(await heads(), ['Médico | 09:12 | Tomás Ejemplo', 'Enfermera(o) | 07:40 | Elena Ejemplo', 'Kinesiólogo(a) | 16:05 | Rosa Ejemplo',
    'Médico | 08:30 | Tomás Ejemplo | Enmendada', 'Enfermera(o) | 08:10 | Elena Ejemplo | Tachada', 'Enfermera(o) | 00:10 | Marta Ejemplo'],
    'Cada evolución dice su profesión, su autor, su día y su hora, y si fue enmendada o tachada');
  assert.deepEqual(await filters.getByRole('button').evaluateAll(list => list.map(choice => choice.textContent + ' ' + choice.getAttribute('aria-pressed'))),
    ['Todas6 true', 'Enfermera(o)3 false', 'Kinesiólogo(a)1 false', 'Médico2 false'], 'Las profesiones presentes se eligen en una línea, con su número de notas');
  const texts = await shown.locator('p').allTextContents();
  assert.ok(texts.every(text => !/Texto de la nota médica con escala|#Escala/.test(text)), 'Una evolución con escala se omite completa (DEC-030)');
  assert.equal(await reader.getByRole('button', {name:/Scores/}).count(), 0);
  assert.equal(texts[1], 'Turno de noche de prueba sin incidentes.\nPAM <65 no registrada; diuresis conservada.', 'Las marcas del editor de Eloísa se quitan y el texto queda');
  assert.equal(texts[2], 'Marcha asistida de prueba, tolera 20 m. Satura >94 % con FiO2 <30 %.', 'Un «<» que escribió el autor no se confunde con una marca');
  assert.ok(texts[0].includes('\nPlan de la ronda'), 'Los saltos de línea de la nota se conservan');
  const look = await reader.evaluate(dialog => {
    const box = el => el.getBoundingClientRect(), feed = dialog.querySelector('.hhr-evo-reader-feed'), note = dialog.querySelector('.hhr-evo-reader-note p');
    return {width:Math.round(box(dialog).width), height:Math.round(box(dialog).height), inside:box(dialog).bottom <= innerHeight && box(dialog).right <= innerWidth,
      overflow:getComputedStyle(feed).overflowY, size:getComputedStyle(note).fontSize, wrap:getComputedStyle(note).whiteSpace,
      muted:getComputedStyle(dialog.querySelector('[data-state="void"] p')).color !== getComputedStyle(note).color, modal:dialog.matches(':modal')};
  });
  // The window takes most of the screen (26-11-2026: the owner asked for more room to read); its text, a step
  // smaller than a line of the desk (27-11-2026: the owner asked for it a little smaller).
  assert.deepEqual(look, {width:1216, height:846, inside:true, overflow:'auto', size:'14px', wrap:'pre-wrap', muted:true, modal:true},
    'El lector ocupa la ventana de la nota completa, se desplaza dentro y atenúa la nota tachada: ' + JSON.stringify(look));
  await page.screenshot({path:path.join(directory, '1440-evoluciones-todas.png')});

  // One profession, with the keyboard.
  await filters.getByRole('button', {name:/^Enfermera\(o\)/}).press('Enter');
  assert.deepEqual((await heads()).map(head => head.split(' | ')[0]), ['Enfermera(o)', 'Enfermera(o)', 'Enfermera(o)'], 'Una profesión deja solo sus evoluciones');
  assert.equal(await filters.getByRole('button', {name:/^Enfermera\(o\)/}).evaluate(choice => choice === document.activeElement && choice.getAttribute('aria-pressed')), 'true', 'y el foco sigue en la profesión elegida');
  await page.screenshot({path:path.join(directory, '1440-evoluciones-enfermeria.png')});
  await reader.getByRole('button', {name:'Cerrar', exact:true}).click();

  // In Rapa Nui it is still April 16, even though UTC and mainland Chile are already on April 17.
  await page.clock.setFixedTime(new Date('2026-04-17T04:30:00Z'));
  const scoresDialog = page.getByRole('dialog', {name:'Scores del episodio'});
  const detail = scoresDialog.getByRole('region', {name:'Nota de la valoración'});
  const returnToScores = detail.getByRole('button', {name:'Volver a Scores'});
  await openScore.press('Enter');
  await detail.getByText('Medida preventiva ficticia.', {exact:false}).waitFor();
  await returnToScores.click();
  const table = scoresDialog.getByRole('table', {name:'Valoraciones del episodio'});
  await table.waitFor();
  const scoreRows = table.locator('tbody tr');
  assert.deepEqual(await scoresDialog.locator('.hhr-evo-reader-filters, .hhr-evo-reader-feed').evaluateAll(
    elements => elements.map(element => [element.hidden, element.childElementCount])
  ), [[true, 0], [true, 0]], 'Scores solo construye su tabla. Evoluciones queda vacía');
  assert.deepEqual(await table.getByRole('columnheader').allTextContents(),
    ['Escala', 'Fecha de valoración', 'Puntaje', 'Riesgo', 'Próxima valoración']);
  const cells = () => scoreRows.evaluateAll(rows => rows.map(row => [...row.cells].map((cell, index) =>
    (index === 4 ? cell.querySelector('time') || cell : cell).innerText.trim())));
  assert.deepEqual(await cells(), [
    ['Caídas en adultos', '15-04-2026', '8 / 30', 'Alto', '16-04-2026'],
    ['Braden Q', '15-04-2026', '7 / 28', 'Alto', '16-04-2026'],
    ['Braden adulto', '14-04-2026', '15 / 23', 'Moderado', '17-04-2026'],
    ['Caídas pediátricas', '14-04-2026', '4 / 10', 'Medio', '17-04-2026'],
    // An archived note reads like any other (owner, 28-11-2026); it still schedules nothing.
    ['Braden adulto', '14-04-2026 · 08:00', '16 / 23', 'Bajo', '—'],
    ['Caídas en adultos', '13-04-2026', '14 / 30', 'Alto', '14-04-2026'],
  ], 'La próxima valoración muestra solo la fecha del turno de día');
  assert.deepEqual(await scoreRows.locator('td:last-child time').evaluateAll(times => times.map(time => time.dateTime)),
    ['2026-04-16', '2026-04-16', '2026-04-17', '2026-04-17', '2026-04-14'], 'Las fechas de reevaluación se marcan sin hora');
  const reevaluateToday = table.getByText('Reevaluar hoy', {exact:true});
  const datesMarkedToday = () => reevaluateToday.evaluateAll(list => list.map(mark => mark.parentElement.querySelector('time').dateTime));
  assert.deepEqual(await datesMarkedToday(), ['2026-04-16', '2026-04-16'], 'Reevaluar hoy usa el día de Rapa Nui (DEC-029)');
  const compact = await table.evaluate(element => {
    const dialog = element.closest('dialog').getBoundingClientRect();
    return {height:dialog.height, gap:dialog.bottom - element.getBoundingClientRect().bottom};
  });
  assert.ok(compact.height < 500 && compact.gap < 24, 'La altura de Scores sigue a las filas (DEC-029): ' + JSON.stringify(compact));
  assert.deepEqual(await page.evaluate(() => window.fichaNoteRequests), [['1', 14]], 'Scores se abre desde Instrumentos');
  const noteLink = table.getByRole('button', {name:'Braden adulto, nota del 14-04-2026', exact:true});
  assert.equal(await noteLink.getAttribute('title'), 'Ver nota completa de la valoración');
  await noteLink.press('Enter');
  await detail.getByText('Observaciones de piel e intervenciones: Piel íntegra en la simulación.', {exact:false}).waitFor();
  await returnToScores.press('Enter');
  assert.equal(await noteLink.evaluate(button => document.activeElement === button), true);
  const fallNoteLink = table.getByRole('button', {name:'Caídas en adultos, nota del 15-04-2026', exact:true});
  await fallNoteLink.click();
  await detail.getByText('Observaciones y medidas preventivas aplicadas: Medida preventiva ficticia.', {exact:false}).waitFor();
  await detail.getByText('Texto de la nota médica con escala.', {exact:false}).waitFor();
  await returnToScores.click();
  await page.screenshot({path:path.join(directory, '1440-scores.png')});
  await page.setViewportSize({width:390, height:844});
  const scroll = scoresDialog.getByRole('region', {name:'Historial de Scores'});
  const narrow = await scroll.evaluate(el => ({ tabIndex:el.tabIndex, scroll:el.scrollWidth, width:el.clientWidth,
    inViewport:el.closest('dialog').getBoundingClientRect().right <= innerWidth }));
  assert.ok(narrow.tabIndex === 0 && narrow.scroll <= narrow.width + 1 && narrow.inViewport,
    'Las cinco columnas caben en una pantalla estrecha: ' + JSON.stringify(narrow));
  await page.screenshot({path:path.join(directory, '390-scores.png')});
  await page.clock.setFixedTime(new Date('2026-04-17T06:30:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  assert.deepEqual(await datesMarkedToday(), ['2026-04-17', '2026-04-17'], 'La marca cambia cuando empieza otro día en Rapa Nui');
  await page.setViewportSize({width:1440, height:900});
  await scoresDialog.getByRole('button', {name:'Cerrar', exact:true}).click();
  assert.ok(await openScore.evaluate(button => button === document.activeElement));
  await open.click();
  await shown.first().waitFor();
  assert.equal(await reader.locator('.hhr-evo-reader-scores').evaluate(element => element.childElementCount), 0);
  assert.equal(await shown.count(), 6, 'Las valoraciones válidas no aparecen en Evoluciones');

  // The window reads the last 14 days (owner, 29-11-2026: no «Ver más antiguas»). With nothing to say, its footer is
  // not drawn: the notes reach the bottom edge of the window.
  assert.equal(await reader.getByRole('button', {name:/^Ver más antiguas/}).count(), 0, 'Sin «Ver más antiguas» (DEC-020)');
  const edge = await reader.evaluate(dialog => [dialog.querySelector(':scope > footer').getClientRects().length,
    Math.round(dialog.getBoundingClientRect().bottom - dialog.querySelector('.hhr-evo-reader-feed').getBoundingClientRect().bottom)]);
  assert.deepEqual(edge, [0, 0], 'Sin pie vacío: las evoluciones llegan al borde inferior de la ventana: ' + JSON.stringify(edge));
  assert.ok(await page.evaluate(() => window.fichaNoteRequests.every(([, days]) => days === 14)), 'Nunca pide más de 14 días');
  // A score not yet confirmed, or without answers, is an evolution, not a row of Scores.
  assert.deepEqual(await page.evaluate(() => ['#EscalaBraden\nPuntaje pendiente de confirmar.', '#EscalaCaidas\nCaídas sin respuestas.']
    .map(text => Boolean(window.HhrClinicalBradenNotes.parse(text, {}) || window.HhrChecklistFalls.parse(text, {})))), [false, false]);

  // Escape closes it and gives the focus back. Nothing of the notes stays in the page.
  await page.keyboard.press('Escape');
  await reader.waitFor({state:'detached'});
  assert.ok(await open.evaluate(button => button === document.activeElement), 'Al cerrar, el foco vuelve a «Ver evoluciones»');
  assert.equal(await page.locator('.hhr-evo-reader, .hhr-evo-reader-note').count(), 0);

  // DEC-030. A period with a narrative attached to a score is not an empty period.
  await page.evaluate(note => { window.fichaNotes = {14:[note]}; }, noteWithScore);
  await open.click();
  await reader.getByText('Solo hay notas con escalas en este período.', {exact:true}).waitFor();
  assert.ok(await reader.getByText(/Notas con escalas en Instrumentos de evaluación/).isVisible());
  assert.equal(await shown.count(), 0);
  await page.keyboard.press('Escape');
  await reader.waitFor({state:'detached'});

  // A failed read says so, with «Reintentar»: it is not «no evolutions».
  await page.evaluate(() => { window.fichaNotes = {14:'El servidor de Ficha Médico respondió HTTP 500.'}; });
  await open.click();
  await reader.getByRole('button', {name:'Reintentar', exact:true}).waitFor();
  assert.equal(await reader.getByRole('status').textContent(), 'El servidor de Ficha Médico respondió HTTP 500.');
  await page.evaluate(() => { window.fichaNotes = {14:[]}; });
  await reader.getByRole('button', {name:'Reintentar', exact:true}).click();
  await reader.getByText('Sin evoluciones en los últimos 14 días.', {exact:true}).waitFor();
  await page.evaluate(() => { delete window.fichaNotes; });
  await page.keyboard.press('Escape');
  await reader.waitFor({state:'detached'});

  // Historial keeps its own filter by author, one step away.
  await page.getByRole('tab', {name:'Historial', exact:true}).evaluate(tab => { tab.addEventListener('click', () => { window.historyOpened = (window.historyOpened || 0) + 1; }); });
  await open.click();
  await shown.first().waitFor();
  await reader.getByRole('button', {name:'Ver en Historial', exact:true}).click();
  await reader.waitFor({state:'detached'});
  assert.equal(await page.evaluate(() => window.historyOpened), 1, '«Ver en Historial» abre la pestaña Historial, como hacía el botón');

  // The ficha moves to another episode with the reader open: the notes of the first leave the page.
  await page.evaluate(() => { window.fichaFixture.authors.refresh('1'); });
  await open.click();
  await shown.first().waitFor();
  await page.evaluate(() => { window.fichaFixture.authors.refresh('2'); });
  await reader.waitFor({state:'detached'});
  assert.equal(await page.locator('.hhr-evo-reader-note').count(), 0, 'Al cambiar de episodio no queda ninguna nota del anterior');
  // Hold A's report until B has already opened its own instruments in the same tab.
  const notesA = notes[14].filter(note => ['41', '51'].includes(note.id));
  const notesB = notes[14].filter(note => ['36', '55'].includes(note.id));
  await page.evaluate(first => {
    window.fichaNoteRequests = [];
    window.fichaNoteResponses = [];
    window.fichaInstrumentResponses = [];
    window.fichaNotes = window.fichaInstrumentNotes = {14: new Promise(resolve => { window.releaseFichaA = () => resolve(first); })};
    window.fichaFixture.authors.refresh('1');
    window.fichaFixture.instruments.reload();
  }, notesA);
  await open.click();
  await page.waitForFunction(() => window.fichaNoteRequests.length > 0);
  assert.deepEqual(await page.evaluate(() => window.fichaNoteRequests), [['1', 14]]);
  assert.deepEqual(await page.evaluate(() => window.fichaNoteResponses), [], 'A sigue esperando el historial');
  await page.evaluate(second => {
    window.fichaNotes = window.fichaInstrumentNotes = {14: second};
    window.fichaFixture.authors.refresh('2');
    window.fichaFixture.openInstruments('2');
  }, notesB);
  await reader.waitFor({state:'detached'});
  await openScore.click();
  await returnToScores.click();
  await table.waitFor();
  const secondScores = [['Caídas pediátricas', '14-04-2026', '4 / 10', 'Medio', '17-04-2026']];
  assert.deepEqual(await cells(), secondScores);
  assert.ok((await scoresDialog.boundingBox()).height < compact.height, 'Una valoración ocupa menos altura que cinco');
  assert.deepEqual(await page.evaluate(() => window.fichaInstrumentResponses), [['2', 14], ['2', 14]]);

  await page.evaluate(() => {
    const isFromA = node => /Braden adulto|Evolución médica de prueba\./.test(node.textContent || '');
    let contentFromA = false;
    const observer = new MutationObserver(changes => {
      for (const { type, target, addedNodes } of changes) {
        if (type === 'characterData' ? isFromA(target) : Array.from(addedNodes).some(isFromA)) contentFromA = true;
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.stopObservingLateA = () => {
      observer.disconnect();
      return contentFromA;
    };
    window.releaseFichaA();
  });
  await page.waitForFunction(() => window.fichaNoteResponses.length && window.fichaInstrumentResponses.length >= 3);
  await settle(page);
  assert.deepEqual(await page.evaluate(() => window.fichaNoteRequests), [['1', 14]]);
  assert.deepEqual(await page.evaluate(() => window.fichaInstrumentResponses), [['2', 14], ['2', 14], ['1', 14]]);
  assert.equal(await page.evaluate(() => window.stopObservingLateA()), false, 'Durante la respuesta tardía solo se dibujó B');
  assert.deepEqual(await cells(), secondScores, 'Al llegar el historial de A, Scores conserva las filas de B');
  assert.equal(await instrumentRows.count(), 1, 'Instrumentos conserva solo las filas de B');
  await scoresDialog.getByRole('button', {name:'Cerrar', exact:true}).click();
  await open.click();
  await shown.first().waitFor();
  assert.deepEqual(await shown.locator('p').allTextContents(), [notesB.find(note => note.id === '36').note]);
  console.info('Cambio A → B comprobado. La respuesta de A llegó después y B conservó sus Scores y Evoluciones.');
  await page.keyboard.press('Escape');
  await reader.waitFor({state:'detached'});
  await page.setViewportSize({width:390, height:480});
  await page.evaluate(() => window.fichaFixture.refresh());
  await page.evaluate(record => {
    const rows = Array.from({length:25}, (_, index) => ({...record, id:String(index + 100)}));
    rows[0].note += '\nObservaciones y medidas preventivas aplicadas: Nota de prueba.\n' +
      'Otra línea de prueba.\n'.repeat(45);
    window.fichaInstrumentNotes = {14: rows};
  }, notesB.find(note => note.id === '55'));
  await openScore.evaluate(button => button.scrollIntoView({block:'center'}));
  const mobileEntry = await openScore.evaluate(button => {
    const {x, y, width, height} = button.getBoundingClientRect();
    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
    const panel = button.closest('[data-hhr-instrument-scores]');
    return { readable:button.contains(hit), fits:panel.scrollWidth <= panel.clientWidth + 1 };
  });
  assert.deepEqual(mobileEntry, {readable:true, fits:true}, 'Instrumentos se puede leer y abrir en pantalla estrecha');
  await openScore.click();
  const pager = scoresDialog.getByRole('navigation', {name:'Páginas de Scores'});
  await pager.waitFor();
  const next = pager.getByRole('button', {name:'Siguiente'});
  const prev = pager.getByRole('button', {name:'Anterior'});
  const indices = () => scoreRows.getByRole('button').evaluateAll(list => list.map(el => Number(el.dataset.scoreIndex)));
  const first = await indices();
  await page.setViewportSize({width:390, height:760});
  await page.waitForFunction(count => document.querySelectorAll('.hhr-score-list tbody tr').length > count, first.length);
  await page.setViewportSize({width:390, height:480});
  await page.waitForFunction(count => document.querySelectorAll('.hhr-score-list tbody tr').length === count, first.length);
  const walked = [];
  for (;;) {
    const bounds = await table.evaluate(element => {
      const list = element.parentElement, limit = list.getBoundingClientRect(), actual = element.getBoundingClientRect();
      return {fits:actual.bottom <= limit.bottom + 1 && list.scrollWidth <= list.clientWidth + 1, scrollTop:list.scrollTop};
    });
    assert.deepEqual(bounds, {fits:true, scrollTop:0}, 'La página muestra filas completas sin desplazamiento (DEC-025)');
    walked.push(...await indices());
    if (await next.isDisabled()) break;
    await next.click();
  }
  assert.deepEqual(walked, Array.from({length:25}, (_, index) => index), 'Cada valoración aparece una vez al avanzar');
  while (await prev.isEnabled()) await prev.click();
  assert.deepEqual(await indices(), first, 'Al retroceder llegan otra vez las primeras valoraciones');
  await page.screenshot({path:path.join(directory, '390-scores-paginados.png')});
  await scoreRows.first().getByRole('button').click();
  const noteFits = await detail.locator('.hhr-score-text').evaluate(element => {
    element.scrollTop = element.scrollHeight;
    return element.scrollTop > 0 && element.getBoundingClientRect().bottom <= innerHeight;
  });
  assert.ok(noteFits, 'Una nota larga se puede leer completa dentro del diálogo');
  await returnToScores.click();
  assert.deepEqual(await indices(), first);
  const observerPerf = await page.evaluate(() => window.HhrDomObserverHub?.perf?.() || null);
  if (observerPerf) {
    assert.ok(observerPerf.maxMs < 250 && observerPerf.totalMs < 1500,
      'Presupuesto de latencia del observador DOM excedido: ' + JSON.stringify(observerPerf));
  }
  if (errors.length) throw Error(errors.join('\n'));
  await page.close();
} finally {
  await browser.close();
}
console.info('Lector de evoluciones', assets.version, 'comprobado');
