// Render the fictional Plan de tratamiento with the presentation declared by a revision.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle, wideSans } from './ficha-capture-harness.mjs';
import { carePlanPage, careFichaChosenCards, careFichaPlanCards, planActionMenu, planCards, planDays, planDays14, planDetailDialog, planDialog, planFreeDialog, planSeriesDeleteDialog } from './care-plan-visual-fixture.mjs';
import { assertPalette, assertQuality } from './visual-quality.mjs';

const hours = planDays.flatMap(([, list]) => list);
const refresh = async page => { await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh'))); await settle(page); };
const theme = async (page, view) => { await page.evaluate(view => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:view})), view); await settle(page); };

// What the page looks like, read from the page itself.
const read = page => page.evaluate(() => {
  const box = el => { const {top, bottom, left, right, width, height} = el.getBoundingClientRect(); return {top, bottom, left, right, width, height}; };
  const middle = el => { const {left, width} = el.getBoundingClientRect(); return left + width / 2; };
  const cards = [...document.querySelectorAll('.plan > .MuiCard-root')].map(card => {
    const header = card.querySelector(':scope > .MuiCardHeader-root'), tools = card.children[1], table = card.querySelector('table');
    const captions = [...table.querySelectorAll('thead .hours span')];
    return {
      mark:card.getAttribute('data-hhr-plan'), tools:tools.getAttribute('data-hhr-plan'), empty:table.hasAttribute('data-hhr-plan-empty'),
      box:box(card), header:box(header), headerPadding:getComputedStyle(header).paddingTop, toolsBox:box(tools.querySelector('.tools')),
      filter:(label => ({height:Math.round(box(label).height), width:Math.round(box(label).width), size:getComputedStyle(header.querySelector('.MuiFormControlLabel-label')).fontSize,
        icon:getComputedStyle(label.querySelector('input')).maskImage !== 'none', hint:label.title}))(header.querySelector('.MuiFormControlLabel-root')),
      title:{text:header.querySelector('.MuiCardHeader-title').textContent, size:getComputedStyle(header.querySelector('.MuiCardHeader-title')).fontSize},
      buttons:[...tools.querySelectorAll('button:not([data-hhr-plan-tucked])')].map(button => ({
        name:button.querySelector('svg').getAttribute('aria-label'), label:button.getAttribute('aria-label'), title:button.getAttribute('title'),
        caption:getComputedStyle(button, '::after').content, box:box(button), icon:box(button.querySelector('svg')).width})),
      heading:{sticky:getComputedStyle(table.querySelector('th')).position, size:getComputedStyle(table.querySelector('th p')).fontSize,
        box:box(table.tHead), indication:box(table.tHead.rows[0].cells[0]).width, hours:captions.map(caption => caption.textContent), page:box(table.querySelector('th .MuiStack-root > p')).height, controls:[...table.querySelectorAll('th:first-child button')].map(button => box(button).height)},
      foot:getComputedStyle(table.tFoot).display,
      rows:[...table.tBodies[0].rows].map(row => {
        const texts = [...row.cells[0].querySelectorAll('p')], chips = [...row.querySelectorAll('.MuiChip-root')];
        const written = texts.reduce((sum, p) => sum + box(p).height, 0);
        return {height:box(row).height, top:box(row).top, bottom:box(row).bottom, text:texts.map(p => p.textContent),
          // A free indication that repeats its name: two boxes with the same text (checked on its own).
          repeat:row.cells[row.cells.length - 2]?.querySelectorAll(':scope > .MuiBox-root > p').length === 2,
          block:box(row.cells[0].firstElementChild).height, lines:texts.map(p => parseFloat(getComputedStyle(p).lineHeight)),
          // What the block measures beyond its two texts, and whether a marker went to a line of its own under the name.
          spare:box(row.cells[0].firstElementChild).height - written, markersBelow:chips.some(chip => box(chip).top >= box(texts[0]).bottom - 1),
          sizes:texts.map(p => getComputedStyle(p).fontSize), weights:texts.map(p => getComputedStyle(p).fontWeight),
          chips:chips.map(chip => box(chip).height),
          marks:[...row.querySelectorAll('.slots > .MuiStack-root')].map((slot, index) => {
            const button = slot.querySelector('button');
            return button ? {icon:button.querySelector('svg').dataset.testid, size:box(button).height, colour:getComputedStyle(button).color,
              named:button.hasAttribute('aria-label') || button.hasAttribute('title'), offset:Math.abs(middle(button) - middle(captions[index]))} : null;
          })};
      }),
    };
  });
  const rows = cards.flatMap(card => card.rows);
  return {pageWidth:document.documentElement.scrollWidth, view:document.querySelector('.plan').getAttribute('data-hhr-plan'),
    filter:document.querySelector('.plan > .MuiBox-root').getAttribute('data-hhr-plan'), cards,
    summary:{cards:cards.length, rows:rows.length, visibleRows:rows.filter(row => row.bottom <= innerHeight).length,
      visibleCards:cards.filter(card => card.header.bottom <= innerHeight).length, end:Math.round(cards.at(-1).box.bottom)}};
});

// What the compact plan promises, checked on the page itself.
async function verifyPlan(page, width, native) {
  const shown = await read(page);
  assert.equal(shown.pageWidth, width, 'El plan cabe en la ventana');
  assert.deepEqual([shown.view, shown.filter], ['view', 'filter']);
  assert.deepEqual(shown.cards.map(card => [card.mark, card.tools, card.empty]), planCards.map(card => ['card', 'tools', !card.rows.length]), 'Las cuatro tarjetas se reconocen');
  assert.deepEqual(shown.cards.map(card => card.title.text), planCards.map(card => card.title));
  assert.ok(shown.summary.end < native.summary.end * .62, `El plan ocupa bastante menos alto: ${native.summary.end} → ${shown.summary.end}`);
  // One row under what this machine measures (6 and 9 or 10): a wider font of another platform wraps one name more.
  assert.ok(shown.summary.visibleRows >= (width < 1400 ? 5 : 8), 'La primera pantalla muestra la mayoría de las indicaciones: ' + shown.summary.visibleRows);

  // Narrow indication column, expanded schedule grid (owner, 02-12-2026): every hour stays >= 60 px on one
  // line («20:00»), aligned to its slot within 1 px, and the scheduling column owns the majority of the card.
  const grid = await page.evaluate(() => [...document.querySelectorAll('[data-hhr-plan="card"]')].filter(card => card.querySelector('[data-hhr-plan-slot]')).map(card => {
    const at = el => el.getBoundingClientRect(), hours = [...card.querySelectorAll('[data-hhr-plan-hour]')], slots = [...card.querySelector('tbody tr').querySelectorAll('[data-hhr-plan-slot]')];
    const marks = [...card.querySelectorAll('[data-hhr-plan-mark]')].map(mark => getComputedStyle(mark).backgroundColor);
    const column = at(card.querySelector('thead th:last-child')), indication = at(card.querySelector('[data-hhr-plan-indication="head"]'));
    return {kind:card.getAttribute('data-hhr-plan-kind') || '', widths:[...new Set(hours.map(hour => Math.round(at(hour).width)))], lines:[...new Set(hours.map(hour => Math.round(at(hour).height)))],
      column:Math.round(column.width), indication:Math.round(indication.width), cardWidth:Math.round(at(card).width), count:hours.length,
      padding:getComputedStyle(card).paddingLeft, aligned:hours.every((hour, i) => Math.abs(at(hour).left - at(slots[i]).left) <= 1 && Math.abs(at(hour).width - at(slots[i]).width) <= 1),
      marks:[...new Set(marks)], days:[...card.querySelectorAll('[data-hhr-plan-day-label]')].map(label => getComputedStyle(label, '::after').content),
      clock:[...card.querySelectorAll('[data-hhr-plan-hour-24]')].map(label => getComputedStyle(label, '::after').content.split(' / ')[0])};
  }));
  assert.ok(grid.length >= 3 && grid.every(card => card.widths.length === 1 && card.widths[0] >= 60 && card.lines.every(h => h <= 20) &&
    card.indication >= 224 && card.indication <= (card.kind === 'medication' ? 340 : 272) && card.column >= Math.round(card.cardWidth * .72) &&
    card.clock.length === card.count && card.clock.every(time => /^"([01]\d|2[0-3]):\d{2}"$/.test(time)) &&
    card.padding === '0px' && card.aligned && card.marks.join() === 'rgb(242, 246, 244)' && card.days.map(day => day.split(' / ')[0]).join() === '"Ayer 14/04","Hoy 15/04"'),
    'La columna de indicación es angosta (224–272 px; 256–340 px en medicamentos, DEC-062/DEC-141) y la programación prioriza las horas alineadas: ' + JSON.stringify(grid));
  // A free indication that repeats its name on its second line reads it once.
  const repeat = await page.evaluate(() => { const again = document.querySelector('[data-hhr-plan-repeat]'); return again && [again.getClientRects().length, again.previousElementSibling.getClientRects().length]; });
  assert.deepEqual(repeat, [0, 1], 'El nombre repetido de una indicación libre se lee una vez');

  shown.cards.forEach((card, index) => {
    const before = native.cards[index];
    // Title, switch and tools share the first line of the card.
    assert.ok(card.header.height <= 36, 'La cabecera es una línea: ' + card.header.height);
    assert.equal(card.title.size, '15px');
    // The owner asked for an icon in place of the switch and its words, as in the Resumen.
    assert.ok(card.filter.height < before.filter.height && card.filter.icon && card.filter.width <= 28 && card.filter.hint, 'El interruptor de la tarjeta es un icono con su nombre: ' + JSON.stringify(card.filter));
    assert.ok(card.toolsBox.top >= card.header.top - 1 && card.toolsBox.bottom <= card.header.bottom + 1 && card.toolsBox.left >= card.header.right - 1,
      'Las herramientas cierran la línea del título');
    assert.ok(card.buttons.every(button => button.box.height === 28 && button.icon === 16 && button.box.right <= card.box.right),
      'Las herramientas miden lo que un control de la ficha, con el ícono de 16 px de toda la ficha: ' + JSON.stringify(card.buttons));
    // DEC-149: «Libre» sits beside «Estándar»; native «Única» stays tucked in the DOM and moves into ⋮.
    assert.deepEqual(card.buttons.map(button => button.name), ['Planificación estandar', null, null], 'El nombre nativo sigue en el icono de Estándar');
    assert.deepEqual(card.buttons.map(button => button.label), [null, 'Planificación libre', null], 'Libre tiene nombre accesible y los nativos no se duplican');
    assert.deepEqual(card.buttons.map(button => button.title), ['Planificación estandar', 'Planificación libre', 'Más opciones'], 'Cada herramienta dice su nombre al pasar el cursor');
    const captions = card.buttons.map(button => button.caption.split('"')[1] || '');
    // With room, «Planificar» names both plannings («Estándar» and «Libre», DEC-149).
    assert.deepEqual(captions, card.box.width >= 992 ? ['Estándar', 'Libre', ''] : ['', '', ''], 'Con sitio, la herramienta muestra su nombre corto');
    assert.ok(card.buttons.every((button, at) => !at || button.box.left >= card.buttons[at - 1].box.right), 'Las herramientas no se montan');

    // The table keeps its sticky heading, its hours and its page controls.
    assert.equal(card.heading.sticky, 'sticky');
    assert.deepEqual(card.heading.hours, hours);
    assert.equal(card.heading.size, '12px');
    assert.ok(card.heading.box.height <= 50 && card.heading.box.height < before.heading.box.height * .6, 'La cabecera de horas pierde alto: ' + card.heading.box.height);
    assert.ok(card.heading.controls.every(height => height >= 22), 'Los controles de página conservan un tamaño pulsable');
    assert.ok(card.heading.page <= 18, 'El número de página no se parte entre sus flechas: ' + card.heading.page);
    assert.equal(card.foot, 'none', 'El pie vacío no ocupa una fila');
    // The page controls no longer hold the first column open: the indication keeps its width in a narrow window.
    assert.ok(card.heading.indication >= 224, 'La indicación conserva su ancho: ' + card.heading.indication);
    card.rows.forEach((row, at) => {
      const earlier = before.rows[at];
      assert.deepEqual(row.text, earlier.text, 'El texto de la indicación no cambia');
      if (row.repeat) return;
      if (card.empty) {
        assert.ok(row.height <= 30, 'Una tarjeta sin plan lo dice en una línea: ' + row.height);
        return;
      }
      assert.deepEqual([row.sizes, row.weights], [['13px', '12px'], ['600', '400']], 'La indicación manda y la posología la explica');
      // A row is as tall as its text, in lines of the compact view. How many lines the text takes depends on
      // the font of each platform, so the row is not compared with a share of the native one.
      assert.ok(row.lines[0] <= 19 && row.lines[1] <= 17, 'Las líneas de una indicación son las de la vista compacta: ' + row.lines);
      assert.ok(row.height <= Math.max(row.block, 28) + 8 && row.height < earlier.height,
        `La fila ${at} mide lo que su texto: ${earlier.height} → ${row.height}, texto ${row.block}`);
      // The block is its name and its posology. Only markers that did not fit beside the name add a line of their own.
      assert.ok(row.spare <= (row.markersBelow ? 19 : 1), `Nada separa el nombre de su posología: fila ${at}, ${row.spare}`);
      assert.ok(row.chips.every(height => height === 16), 'Las marcas SOS y Externo son etiquetas pequeñas');
      row.marks.forEach((mark, slot) => {
        const old = earlier.marks[slot];
        assert.equal(Boolean(mark), Boolean(old));
        if (!mark) return;
        // A status keeps its drawing, its colour and its hour. Its meaning is Eloísa's.
        assert.deepEqual([mark.icon, mark.colour, mark.named], [old.icon, old.colour, false], 'El estado conserva su icono y su color, sin un nombre inventado');
        assert.equal(mark.size, 28);
        assert.ok(mark.offset <= 1, `La marca queda bajo su hora: fila ${at}, hora ${slot}, ${mark.offset}`);
      });
    });
  });

  // Keyboard: the switch of the card, its tools and the page controls, in the order they are seen.
  await page.locator('.plan > .MuiCard-root').nth(2).locator('.MuiCardHeader-action input').focus();
  const order = [];
  for (let step = 0; step < 4; step++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => [document.activeElement.getAttribute('data-hhr-plan-ui') || document.activeElement.querySelector('svg')?.dataset.testid || document.activeElement.textContent.trim(),
      getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth]));
  }
  assert.deepEqual(order.map(([name]) => name), ['AccessTimeRoundedIcon', 'free', 'MoreVertIcon', 'Ir a Hoy']);
  assert.ok(order.every(([, outline]) => outline === 'solid 2px'), 'Cada control muestra dónde está el foco del teclado: ' + order.map(([, outline]) => outline));
  await page.evaluate(() => document.activeElement.blur());

  // A foot that says something keeps its row.
  await page.evaluate(() => { document.querySelector('.plan table tfoot td').textContent = 'Total de prueba'; });
  assert.notEqual(await page.locator('.plan table tfoot').first().evaluate(foot => getComputedStyle(foot).display), 'none');
  await page.evaluate(() => { document.querySelector('.plan table tfoot td').textContent = ''; });

  // A card with another shape keeps the look Eloísa gives it.
  const first = page.locator('.plan > .MuiCard-root').first();
  await first.locator('th p').first().evaluate(heading => { heading.textContent = 'Prestación'; });
  await refresh(page);
  const unknown = (await read(page)).cards[0];
  assert.deepEqual([unknown.mark, unknown.tools, unknown.headerPadding, unknown.title.size, unknown.filter, unknown.buttons.map(button => button.title)],
    [null, null, native.cards[0].headerPadding, native.cards[0].title.size, native.cards[0].filter, [null, null, null]], 'Una tabla que no es de programación no se toca');
  await first.locator('th p').first().evaluate(heading => { heading.textContent = 'Indicación'; });
  // A tool with a tooltip of its own keeps it.
  await first.locator('.tools button').first().evaluate(button => { button.title = 'Ayuda nativa'; });
  await refresh(page);
  assert.deepEqual((await read(page)).cards[0].buttons.map(button => button.title), ['Ayuda nativa', 'Planificación libre', 'Más opciones']);
  await first.locator('.tools button').first().evaluate(button => button.removeAttribute('title'));
  await refresh(page);

  // Tools with something that is not an icon button keep the row Eloísa gives them, under the title.
  await first.locator('.tools').evaluate(tools => { tools.insertAdjacentHTML('beforeend', '<input type="text" aria-label="Buscar" data-fixture-extra>'); });
  await refresh(page);
  const mixed = (await read(page)).cards[0];
  assert.deepEqual([mixed.mark, mixed.tools], ['card', null]);
  assert.ok(mixed.toolsBox.top >= mixed.header.bottom - 1 && mixed.toolsBox.height === native.cards[0].toolsBox.height,
    `Las herramientas que no se reconocen conservan su fila: ${mixed.header.bottom} → ${mixed.toolsBox.top}`);
  await page.evaluate(() => document.querySelector('[data-fixture-extra]').remove());
  await refresh(page);

  // With anything else among the cards, the stack keeps its spacing and that block keeps its look.
  await page.evaluate(() => {
    const block = document.createElement('div');
    block.className = 'MuiBox-root'; block.dataset.fixtureExtra = '';
    block.innerHTML = document.querySelector('.plan > .MuiBox-root').innerHTML + document.querySelector('.plan > .MuiCard-root').outerHTML;
    // The copy is a block Eloísa would draw: without the marks the reader put on the original.
    for (const element of block.querySelectorAll('*')) {
      for (const {name} of [...element.attributes]) if (name.startsWith('data-hhr-') || name === 'title') element.removeAttribute(name);
    }
    block.querySelector('th p').textContent = 'Prestación';
    document.querySelector('.plan').append(block);
  });
  await refresh(page);
  const foreign = await page.evaluate(() => {
    const block = document.querySelector('.plan > [data-fixture-extra]'), known = document.querySelector('.plan > .MuiCard-root + .MuiCard-root');
    return {view:document.querySelector('.plan').getAttribute('data-hhr-plan'), filter:document.querySelector('.plan > .MuiBox-root').getAttribute('data-hhr-plan'),
      marks:block.querySelectorAll('[data-hhr-plan],[data-hhr-plan-caption],[title]').length, gap:getComputedStyle(known).marginTop, blockGap:getComputedStyle(block).marginTop,
      switches:[...block.querySelectorAll('.MuiSwitch-root')].map(element => Math.round(element.getBoundingClientRect().height)),
      labels:[...block.querySelectorAll('.MuiFormControlLabel-label')].map(element => getComputedStyle(element).fontSize)};
  });
  assert.deepEqual(foreign, {view:null, filter:null, marks:0, gap:'16px', blockGap:'16px', switches:[38, 38], labels:['16px', '16px']},
    'Un bloque que no se reconoce conserva su aspecto y la pila su separación');
  assert.equal((await read(page)).cards[1].mark, 'card', 'Las tarjetas reconocidas siguen compactas');
  await page.evaluate(() => document.querySelector('.plan > [data-fixture-extra]').remove());
  await refresh(page);
  assert.equal((await read(page)).view, 'view');

  // Without the compact view the page is the one Eloísa drew.
  await theme(page, 'off');
  const restored = await read(page);
  assert.deepEqual([restored.view ?? restored.filter, restored.cards.map(card => [card.mark, card.tools, card.empty, card.buttons.map(button => button.title)])],
    [null, planCards.map(() => [null, null, false, [null, null, null]])], 'Al apagar la vista no queda ninguna marca');
  assert.deepEqual(restored.summary, native.summary, 'Al apagar la vista el plan mide lo mismo que sin la extensión');
  await theme(page, 'compact');
  assert.deepEqual((await read(page)).summary, shown.summary, 'Al volver a la vista compacta el plan queda igual');
}

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-care-plan.mjs <ref|WORKTREE> <directorio>');
const assets = await fichaAssets(revision);
await mkdir(directory, {recursive:true});
const browser = await chromium.launch();
try {
  // 1000 px is narrower than the hours of a card: the table scrolls inside it and the tools lose their captions.
  // Each width is checked twice: with the text of this machine and with a wider family, as on another platform.
  for (const [width, height] of [[1000,800],[1280,800],[1440,900],[1920,1080]]) for (const sans of ['', wideSans]) {
    const page = await browser.newPage({viewport:{width,height}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(carePlanPage());
    await settle(page);
    const native = await read(page);
    await mountFicha(page, assets, {sans});
    await settle(page);
    // Without a wider family on this machine the second pass repeats the first. Say so.
    if (sans && await page.evaluate(() => {
      const probe = family => { const span = document.body.appendChild(document.createElement('span')); span.style.cssText = 'position:absolute;white-space:nowrap;font:13px ' + family;
        span.textContent = 'Preparación de prueba 500 mg'; const {width} = span.getBoundingClientRect(); span.remove(); return width; };
      return probe(getComputedStyle(document.documentElement).getPropertyValue('--hhr-ficha-sans')) <= probe('system-ui,sans-serif');
    })) console.info('  Aviso: este equipo no tiene una letra más ancha que la del sistema; la pasada «con letra ancha» repite la anterior.');
    const measured = await read(page);
    console.info('Plan de tratamiento sintético', assets.version, width, sans ? 'con letra ancha' : '', JSON.stringify(measured.summary), 'sin extensión', JSON.stringify(native.summary));
    if (!sans) await page.screenshot({path:path.join(directory, width + '-plan.png')});
    if (revision === 'WORKTREE') {
      await verifyPlan(page, width, native);
      const status = page.locator('[data-hhr-plan-filter="hidden"] input').first();
      const icon = () => status.evaluate(el => getComputedStyle(el).maskImage);
      const closed = await icon();
      await status.press('Space');
      assert.ok(await status.isChecked() && await icon() !== closed, 'El ojo del Plan cambia al mostrar los registros ocultos');
      await status.press('Space');
      assert.equal(await icon(), closed);
    }
    if (revision === 'WORKTREE' && !sans) { await assertQuality(page, `Plan ${width}`, assert); await assertPalette(page, `Plan ${width}`, assert); }
    if (errors.length) throw Error(errors.join('\n'));
    await page.close();
  }
  // The ficha of Gestión de cuidados draws the same cards with a column of checkboxes before the indication.
  // The owner asked for every change in both fichas: its plan reads as the medical one.
  if (revision === 'WORKTREE') {
    const read = async cards => {
      const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
      await page.setContent(carePlanPage(cards));
      await settle(page);
      await mountFicha(page, assets, {});
      await settle(page);
      const shape = await page.evaluate(() => {
        const box = el => el.getBoundingClientRect();
        return [...document.querySelectorAll('main .MuiCard-root')].map(card => {
          const head = card.querySelector('thead tr'), first = card.querySelector('tbody tr td p');
          const select = card.querySelector('table')?.hasAttribute('data-hhr-plan-select');
          const indication = head.cells[select ? 1 : 0];
          return {mark:card.getAttribute('data-hhr-plan'), select, title:Math.round(box(card.querySelector('.MuiCardHeader-title')).height),
            edge:Math.round(box(card.querySelector('.MuiCardHeader-title')).left - box(card).left),
            box:select ? Math.round(box(head.cells[0]).width) : 0, heading:Math.round(box(indication).height),
            text:first ? getComputedStyle(first).fontSize : null, filter:card.querySelector('.MuiCardHeader-action label')?.getAttribute('data-hhr-plan-filter')};
        });
      });
      return {page, shape};
    };
    // Fourteen hours a page, as the compact view asks for when the window has room: the grid stays one line,
    // each hour over its box, and the card within the window.
    {
      const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
      await page.setContent(carePlanPage(careFichaPlanCards, planDays14));
      await settle(page);
      await mountFicha(page, assets, {});
      await settle(page);
      const wide = await page.evaluate(() => [...document.querySelectorAll('[data-hhr-plan="card"]')].filter(card => card.querySelector('[data-hhr-plan-slot]')).map(card => {
        const at = el => el.getBoundingClientRect(), hours = [...card.querySelectorAll('[data-hhr-plan-hour]')], slots = [...card.querySelector('tbody tr').querySelectorAll('[data-hhr-plan-slot]')];
        return {kind:card.getAttribute('data-hhr-plan-kind') || '', count:hours.length, right:Math.round(at(hours.at(-1)).right - at(card).right), lines:Math.max(...hours.map(hour => Math.round(at(hour).height))),
          aligned:hours.every((hour, i) => Math.abs(at(hour).left - at(slots[i]).left) <= 1),
          indication:Math.round(at(card.querySelector('thead th:nth-last-child(2)')).width),
          schedule:Math.round(at(card.querySelector('thead th:last-child')).width),
          hourWidth:Math.round(at(hours[0]).width)};
      }).concat([{page:document.documentElement.scrollWidth}]));
      const cards = wide.filter(card => card.count);
      assert.ok(cards.length >= 3 && cards.every(card => card.count === 14 && card.right <= 1 && card.lines <= 20 && card.aligned &&
        card.indication >= 224 && card.indication <= (card.kind === 'medication' ? 340 : 272) && card.schedule >= 1000 && card.hourWidth >= 70) && wide.at(-1).page === 1440,
        'Con catorce horas la indicación queda angosta (224–272 px; 256–340 px en medicamentos) y la programación ocupa el resto alineada: ' + JSON.stringify(wide));
      // DEC-141: even with Eloísa's fixed 600 px posology box (ey.A) and long medication text, nothing spills past the cell.
      const medContainment = await page.evaluate(() => {
        const medCard = document.querySelector('[data-hhr-plan-kind="medication"]');
        const cell = medCard?.querySelector('[data-hhr-plan-indication="cell"]');
        const box = cell?.querySelector('.MuiBox-root');
        const posology = box?.querySelector('p');
        if (!cell || !box || !posology) return null;
        box.style.width = '600px';
        posology.style.display = 'inline-flex';
        posology.textContent = '1000 mg diluido en 100 ml suero fisiológico 0,9 % pasar en 60 minutos por vía endovenosa cada 8 horas con monitoreo estricto';
        const cellRect = cell.getBoundingClientRect();
        const descendants = [...cell.querySelectorAll('.MuiBox-root, .MuiStack-root, p, .MuiChip-root')];
        const maxOverflow = Math.max(0, ...descendants.map(el => Math.round(el.getBoundingClientRect().right - cellRect.right)));
        return { cellWidth: Math.round(cellRect.width), boxWidth: Math.round(box.getBoundingClientRect().width), maxOverflow };
      });
      assert.ok(medContainment && medContainment.cellWidth >= 256 && medContainment.maxOverflow <= 1,
        'El texto de Programación de medicamentos calza dentro de su columna sin desbordar (DEC-141): ' + JSON.stringify(medContainment));
      await page.screenshot({path:path.join(directory, '1440-plan-14-horas.png')});
      // Desktop hospital view has two fixed bars above the plan. Check both sticky controls after scrolling.
      await page.setViewportSize({width:1152, height:630});
      await page.addStyleTag({content:'.banner,body > .MuiAppBar-root{position:fixed;inset-inline:0;top:0;height:65px;z-index:20}body > .MuiAppBar-root{top:65px;height:32px}main{padding-top:135px}'});
      await page.evaluate(() => window.scrollTo(0, 420));
      await settle(page);
      const pinned = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const range = rect('.hhr-shift-bar'), toggle = rect('[data-hhr-plan="filter"]');
        const tabs = rect('body > .MuiAppBar-root');
        const buttons = document.querySelectorAll('.hhr-shift-bar button');
        return window.scrollY > 120 && Math.abs(tabs.bottom - range.top) < 2 &&
          Math.abs(toggle.top - range.top) < 2 && range.right <= toggle.left + 1 &&
          [...buttons].every(b => {
            const r = b.getBoundingClientRect();
            return b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
          });
      });
      assert.ok(pinned, 'El selector y el interruptor quedan bajo las pestañas y se pueden usar al bajar a Cuidados');
      await page.close();
    }
    const medical = await read(planCards), care = await read(careFichaPlanCards);
    assert.deepEqual(care.shape.map(card => [card.mark, card.select]), [['card', false], ['card', true], ['card', true], ['card', true]],
      'En la ficha de Gestión de cuidados se reconocen las cuatro tarjetas, con su columna de selección: ' + JSON.stringify(care.shape));
    assert.deepEqual(care.shape.map(({title, edge, heading, text, filter}) => [title, edge, heading, text, filter]),
      medical.shape.map(({title, edge, heading, text, filter}) => [title, edge, heading, text, filter]), 'y se leen como en la ficha médica: ' + JSON.stringify(care.shape));
    assert.ok(care.shape.filter(card => card.select).every(card => card.box > 0 && card.box <= 44), 'La columna de selección mide lo que su casilla: ' + JSON.stringify(care.shape.map(card => card.box)));
    await assertQuality(care.page, 'Plan de la ficha de cuidados', assert);
    await care.page.screenshot({path:path.join(directory, '1440-plan-cuidados.png')});
    await Promise.all([medical.page.close(), care.page.close()]);
    // A chosen row opens a quiet bar across the card: how many, «Cancelar» in words and the plannings with their
    // names, on one line under the title; and the window of a planning reads like the view (27-11-2026).
    const chosen = await read(careFichaChosenCards);
    await chosen.page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), planDialog);
    await chosen.page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
    await settle(chosen.page);
    const bar = await chosen.page.evaluate(() => {
      const tools = document.querySelector('[data-hhr-plan-selection]'), band = tools?.querySelector('.MuiCollapse-wrapperInner > .MuiStack-root');
      const card = tools?.closest('.MuiCard-root'), at = el => el.getBoundingClientRect();
      return tools && {height:Math.round(at(band).height), band:getComputedStyle(band).backgroundColor, count:[getComputedStyle(tools.querySelector('[data-hhr-plan-count]')).fontSize, getComputedStyle(tools.querySelector('[data-hhr-plan-count]')).color],
        cancel:getComputedStyle(tools.querySelector('[data-hhr-plan-cancel]')).textTransform, width:Math.round(at(band).width - at(card).width),
        buttons:[...tools.querySelectorAll('button[data-hhr-plan-caption]:not([data-hhr-plan-tucked])')].map(button => button.getAttribute('data-hhr-plan-caption'))};
    });
    assert.ok(bar && bar.height <= 40 && bar.band === 'rgb(232, 242, 239)' && bar.count.join() === '13px,rgb(33, 33, 33)' && bar.cancel === 'none' && Math.abs(bar.width) <= 2 &&
      bar.buttons.join() === 'Estándar,Libre', 'La barra de una fila elegida es una banda sobria con sus botones con nombre: ' + JSON.stringify(bar));
    const dialog = await chosen.page.evaluate(() => {
      const paper = document.querySelector('[data-hhr-plan-dialog]'), title = paper?.querySelector('.MuiDialogTitle-root'), field = paper?.querySelector('.MuiInputBase-root');
      const label = paper?.querySelector('.MuiInputLabel-root'), done = paper?.querySelector('.MuiButton-contained');
      return paper && {title:[getComputedStyle(title).backgroundColor, getComputedStyle(title).fontSize], field:Math.round(field.getBoundingClientRect().height),
        label:Math.round(field.getBoundingClientRect().top - label.getBoundingClientRect().bottom), done:[getComputedStyle(done, '::after').content, getComputedStyle(done).textTransform]};
    });
    assert.ok(dialog && dialog.title.join() === 'rgb(255, 255, 255),15px' && dialog.field === 32 && dialog.label >= 0 && dialog.label <= 6 && dialog.done[0].startsWith('"Listo"'),
      'La ventana de planificación se lee como la vista: título blanco de 15 px, campos de 32 px con su nombre encima, «Listo»: ' + JSON.stringify(dialog));
    await chosen.page.screenshot({path:path.join(directory, '1440-plan-planificacion.png')});
    await chosen.page.close();

    // Schedule-mark detail popup (owner, 02-12-2026): white header, 15 px title, 12 px timestamp,
    // 28 px quiet outline tools (16 px icons, destructive delete hover), and 13/12 px body rows + menu.
    {
      const detail = await read(careFichaPlanCards);
      await detail.page.evaluate(([d, m]) => { document.body.insertAdjacentHTML('beforeend', d + m); }, [planDetailDialog, planActionMenu]);
      await detail.page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
      await settle(detail.page);
      const shownDetail = await detail.page.evaluate(() => {
        const paper = document.querySelector('[data-hhr-plan-dialog="detail"]');
        const header = paper?.querySelector('[data-hhr-plan-detail="header"]');
        const title = paper?.querySelector('[data-hhr-plan-detail="title"]');
        const subtitle = paper?.querySelector('[data-hhr-plan-detail="subtitle"]');
        const buttons = [...(paper?.querySelectorAll('[data-hhr-plan-detail="action"]') || [])];
        const primary = paper?.querySelector('[data-hhr-plan-detail="primary"]');
        const secondary = paper?.querySelector('[data-hhr-plan-detail="secondary"]');
        const icons = [...(paper?.querySelectorAll('[data-hhr-plan-detail="icon"]') || [])];
        const menu = document.querySelector('[data-hhr-plan-menu="menu"]');
        const menuItem = menu?.querySelector('[role="menuitem"]');
        const at = el => el.getBoundingClientRect();
        return paper && {
          radius:getComputedStyle(paper).borderRadius, border:getComputedStyle(paper).borderTopColor,
          header:[getComputedStyle(header).backgroundColor, getComputedStyle(header).borderBottomWidth],
          title:[getComputedStyle(title).color, getComputedStyle(title).fontSize, getComputedStyle(title).fontWeight],
          subtitle:[getComputedStyle(subtitle).color, getComputedStyle(subtitle).fontSize],
          buttons:buttons.map(btn => [Math.round(at(btn).width), Math.round(at(btn).height), Math.round(at(btn.querySelector('svg')).width), btn.getAttribute('data-hhr-plan-detail-role')]),
          body:[getComputedStyle(primary).fontSize, getComputedStyle(primary).color, getComputedStyle(secondary).fontSize],
          rowIcons:icons.map(svg => Math.round(at(svg).width)),
          menu:menu && [getComputedStyle(menu).borderRadius, getComputedStyle(menuItem).fontSize, Math.round(at(menuItem).height)],
        };
      });
      assert.ok(shownDetail && shownDetail.radius === '8px' && shownDetail.header.join() === 'rgb(255, 255, 255),1px' &&
        shownDetail.title.join() === 'rgb(33, 33, 33),15px,600' && shownDetail.subtitle.join() === 'rgb(102, 102, 102),12px' &&
        shownDetail.buttons.length === 4 && shownDetail.buttons.every(([w, h, icon]) => w === 28 && h === 28 && icon === 16) &&
        shownDetail.buttons.map(([, , , role]) => role).join() === 'edit,delete,more,close' &&
        shownDetail.body.join() === '13px,rgb(33, 33, 33),12px' && shownDetail.rowIcons.join() === '16,16' &&
        shownDetail.menu && shownDetail.menu[0] === '8px' && shownDetail.menu[1] === '13px' && shownDetail.menu[2] <= 34,
        'El cuadro de detalle de una hora programada y su menú adoptan el estilo compacto (DEC-062): ' + JSON.stringify(shownDetail));
      await detail.page.screenshot({path:path.join(directory, '1440-plan-detalle.png')});
      await detail.page.close();
    }

    // Secondary Plan de tratamiento form dialog (e.g. Eliminar programación with radio scope).
    {
      const series = await read(careFichaPlanCards);
      await series.page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), planSeriesDeleteDialog);
      await series.page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
      await settle(series.page);
      const shownSeries = await series.page.evaluate(() => {
        const paper = document.querySelector('[data-hhr-plan-dialog="form"]');
        const title = paper?.querySelector('.MuiDialogTitle-root');
        const danger = paper?.querySelector('[data-hhr-plan-danger]');
        const cancel = paper?.querySelector('.MuiButton-text');
        return paper && {
          header:[getComputedStyle(title).backgroundColor, getComputedStyle(title).fontSize],
          cancel:getComputedStyle(cancel, '::after').content.split(' / ')[0],
          danger:[getComputedStyle(danger, '::after').content.split(' / ')[0], getComputedStyle(danger).color],
        };
      });
      assert.ok(shownSeries && shownSeries.header.join() === 'rgb(255, 255, 255),15px' &&
        shownSeries.cancel === '"Cancelar"' && shownSeries.danger.join() === '"Eliminar",rgb(198, 40, 40)',
        'Los cuadros secundarios del Plan (eliminar serie con radios) adoptan el estilo compacto: ' + JSON.stringify(shownSeries));
      await series.page.screenshot({path:path.join(directory, '1440-plan-eliminar-serie.png')});
      await series.page.close();
    }

    // Planificación libre quick-fill toolbar (DEC-134): 1-click «Ronda enfermería (10 d)» fills 40 rows + observation,
    // never auto-clicks «Listo», and removes itself cleanly in «Eloísa original».
    {
      const free = await read(careFichaPlanCards);
      await free.page.evaluate(html => {
        document.body.insertAdjacentHTML('beforeend', html);
        const rowsHost = document.querySelector('.free-plan-rows');
        const addBtn = document.querySelector('.free-plan-add');
        const obsInput = document.querySelector('.free-plan-dialog input[maxlength="200"]');
        const counter = document.querySelector('.free-plan-counter');
        const doneBtn = document.querySelector('.free-plan-dialog button[type="submit"]');
        window.__freePlanSubmitted = false;
        doneBtn.addEventListener('click', () => { window.__freePlanSubmitted = true; });
        const sync = () => {
          const rows = [...rowsHost.querySelectorAll('.free-plan-row')];
          for (const row of rows) row.querySelector('.free-plan-remove').disabled = rows.length <= 1;
          const valid = rows.length > 0 && rows.every(row => {
            const inputs = row.querySelectorAll('input');
            return /^\d{2}\/\d{2}\/\d{4}$/.test(inputs[0].value.trim()) && /^\d{2}:\d{2}$/.test(inputs[1].value.trim());
          });
          doneBtn.disabled = !valid;
          doneBtn.classList.toggle('Mui-disabled', !valid);
          counter.textContent = `${obsInput.value.length} / 200`;
        };
        const bindRow = row => {
          for (const inp of row.querySelectorAll('input')) inp.addEventListener('input', sync);
          row.querySelector('.free-plan-remove').addEventListener('click', () => {
            if (rowsHost.querySelectorAll('.free-plan-row').length > 1) { row.remove(); sync(); }
          });
        };
        bindRow(rowsHost.querySelector('.free-plan-row'));
        obsInput.addEventListener('input', sync);
        addBtn.addEventListener('click', () => {
          const clone = rowsHost.querySelector('.free-plan-row').cloneNode(true);
          for (const inp of clone.querySelectorAll('input')) inp.value = '';
          bindRow(clone);
          rowsHost.append(clone);
          sync();
        });
      }, planFreeDialog);
      await free.page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
      await settle(free.page);
      const beforeFill = await free.page.evaluate(() => {
        const bar = document.querySelector('[data-hhr-free-plan-ui]');
        const toggle = bar?.querySelector('[data-hhr-free-plan-action="toggle-custom"]');
        const fixedRonda = bar?.querySelector('[data-hhr-free-plan-action="preset"]');
        const at = el => el.getBoundingClientRect();
        return bar && {
          outsideForm: !bar.closest('form'),
          fixedRondaGone: fixedRonda === null,
          toggleText: toggle?.textContent,
          btnHeight: Math.round(at(toggle).height),
          barBg: getComputedStyle(bar).backgroundColor,
        };
      });
      assert.ok(beforeFill && beforeFill.outsideForm && beforeFill.fixedRondaGone && beforeFill.toggleText === 'Personalizar' &&
        beforeFill.btnHeight === 28 && beforeFill.barBg === 'rgb(242, 246, 244)',
        'La barra de esquemas compartidos de Planificación libre se monta fuera del formulario sin el botón fijo de Ronda (DEC-149): ' + JSON.stringify(beforeFill));
      await free.page.click('[data-hhr-free-plan-action="toggle-custom"]');
      await free.page.fill('[data-hhr-free-plan-input="name"]', 'Ronda enfermería');
      await free.page.fill('[data-hhr-free-plan-input="days"]', '10');
      await free.page.fill('[data-hhr-free-plan-input="times"]', '10:00, 17:00, 01:00, 03:00');
      await free.page.fill('[data-hhr-free-plan-input="observation"]', 'RONDA DE ENFERMERÍA');
      await free.page.click('[data-hhr-free-plan-action="save-preset"]');
      await free.page.waitForSelector('[data-hhr-free-plan-action="shared-preset"]');
      await free.page.click('[data-hhr-free-plan-action="shared-preset"]');
      await free.page.waitForFunction(() => document.querySelector('.hhr-free-plan-status')?.dataset.tone === 'ok', null, { timeout: 10000 });
      const afterFill = await free.page.evaluate(() => {
        const rows = [...document.querySelectorAll('.free-plan-row')].map(r => [...r.querySelectorAll('input')].map(i => i.value));
        return {
          count: rows.length,
          first4: rows.slice(0, 4),
          last: rows.at(-1),
          obs: document.querySelector('.free-plan-dialog input[maxlength="200"]').value,
          doneDisabled: document.querySelector('.free-plan-dialog button[type="submit"]').disabled,
          stopHidden: getComputedStyle(document.querySelector('[data-hhr-free-plan-action="stop"]')).display === 'none',
          submitted: window.__freePlanSubmitted,
          status: document.querySelector('.hhr-free-plan-status').textContent,
        };
      });
      assert.equal(afterFill.count, 40, 'Rellena las 40 filas (10 días × 4 horarios): ' + JSON.stringify(afterFill));
      assert.deepEqual(afterFill.first4, [
        ['20/12/2026', '10:00'], ['20/12/2026', '17:00'], ['21/12/2026', '01:00'], ['21/12/2026', '03:00'],
      ]);
      assert.deepEqual(afterFill.last, ['30/12/2026', '03:00']);
      assert.equal(afterFill.obs, 'RONDA DE ENFERMERÍA');
      assert.equal(afterFill.doneDisabled, false);
      assert.equal(afterFill.stopHidden, true, 'El botón Detener se oculta al terminar');
      assert.equal(afterFill.submitted, false, 'Nunca pulsa Listo automáticamente');
      await free.page.screenshot({path:path.join(directory, '1440-plan-libre.png')});
      await theme(free.page, 'off');
      const afterOff = await free.page.evaluate(() => document.querySelector('[data-hhr-free-plan-ui]') === null);
      assert.equal(afterOff, true, 'En Eloísa original se retira la barra rápida');
      await free.page.close();
    }
  }
} finally {
  await browser.close();
}
