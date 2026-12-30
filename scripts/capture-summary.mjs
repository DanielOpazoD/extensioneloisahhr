// Render the fictional Resumen that follows the real structure with the presentation of a revision.
import { checkVitalHistory } from './check-vital-history.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle, wideSans } from './ficha-capture-harness.mjs';
import { assertFigures, assertPalette, assertQuality } from './visual-quality.mjs';
import { summaryPage, summaryProcedures, summaryReferrals, summarySurgeries, summaryTests } from './summary-visual-fixture.mjs';
import { read, afterBoxes, alignedTableStarts, refresh, theme } from './capture-summary-reading.mjs';
import { verifySummary } from './capture-summary-layout.mjs';
import { verifyDailyMenu, verifyFixedTableHeads, verifyQuietLines } from './capture-summary-navigation.mjs';

// The other shapes Eloísa draws, each in a page of its own at 1440 px.
async function verifyShapes(browser, assets, directory) {
  const open = async options => {
    const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    await page.setContent(summaryPage(options));
    await settle(page);
    await mountFicha(page, assets, {theme:'compact'});
    await refresh(page);
    return page;
  };
  // The empty diagnosis keeps the same slot as a populated one. Other empty orders stay in the legend.
  let page = await open({diagnoses:[], careOrders:[], withNursingExam:true});
  let shown = await read(page);
  const orders = shown.lines.procedureOrderEntry, diagnosis = shown.lines.diagnosisEntry;
  assert.ok(orders.mark === 'status-card' && orders.round === 'peer' && orders.height <= 30 && orders.oneLine && orders.title === shown.look.statusTitle,
    'Órdenes sin registros conserva su línea en Sin datos ' + JSON.stringify(orders));
  assert.ok(diagnosis.mark === 'status-card' && diagnosis.round === 'diagnosis' && diagnosis.height <= 30 && diagnosis.oneLine,
    'Diagnóstico vacío conserva su propia línea ' + JSON.stringify(diagnosis));
  const dx = shown.diagnosis.card;
  assert.ok(dx.left === shown.note.left && dx.right === shown.alerts.right && Math.round(shown.note.top - dx.bottom) === 12);
  const message = page.locator('#diagnosisEntry [data-hhr-reading="status-message"]');
  assert.match(await message.evaluate(el => getComputedStyle(el, '::after').content), /Sin registrar/);
  assert.equal(await message.textContent(), 'No se presentan diagnosticos registrados para este paciente');
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({width, height:900});
    await refresh(page);
    const sequence = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const exam = rect('[data-hhr-nurse-exam]'), signs = rect('section#vitalSignsEntry > .MuiCard-root');
      return {gap:Math.round(exam.top - signs.bottom), width:Math.round(exam.width - rect('#diagnosisEntry').width),
        before:exam.bottom <= rect('#medicationEntry').top, tools:document.querySelectorAll('[data-hhr-nurse-exam] td button').length};
    });
    assert.ok(sequence.gap >= 0 && sequence.gap <= 24 && !sequence.width && sequence.before && sequence.tools === 2,
      'El examen de enfermería sigue a Signos vitales a ' + width + ' px ' + JSON.stringify(sequence));
  }
  assert.ok(shown.look.gaps.every(gap => gap === 12) && shown.look.edges.length === 1, 'Los bloques conservan su separación y sus bordes: ' + shown.look.gaps + ' ' + shown.look.edges);
  assert.equal(await page.locator('[data-hhr-ficha-folded] #diagnosisEntry, [data-hhr-ficha-folded]#diagnosisEntry').count(), 0, 'Un diagnóstico ausente no se pliega con las secciones vacías');
  await page.close();
  // A summary without Observaciones de entrega (and even without Alertas, e.g. partial reload after discarding diagnoses)
  // keeps its compact round frame cleanly without a blank void or false unrecognized toast (DEC-196).
  page = await open({diagnoses:[]});
  const partialRound = await page.evaluate(() => {
    document.querySelector('#shiftChangeEntrySection').closest('.MuiGrid-item').remove();
    document.dispatchEvent(new Event('fixture-refresh'));
    const frame = document.querySelector('[data-hhr-round="frame"]');
    const alerts = document.querySelector('#alertEntries');
    const note = document.querySelector('#evolution');
    const withAlertsOnly = {
      frame: Boolean(frame && frame.hasAttribute('data-hhr-round-columns')),
      holdsHandoff: frame?.getAttribute('data-hhr-round-holds')?.split(' ').includes('handoff'),
      alertsTopBorder: alerts && getComputedStyle(alerts).borderTopWidth,
      alignedTop: alerts && note && Math.abs(alerts.getBoundingClientRect().top - note.getBoundingClientRect().top) <= 2,
    };
    document.querySelector('#alertEntrySection').closest('.MuiGrid-item').remove();
    document.dispatchEvent(new Event('fixture-refresh'));
    const frameRect = frame.getBoundingClientRect();
    const noteRect = note.getBoundingClientRect();
    const withoutBoth = {
      frame: Boolean(document.querySelector('[data-hhr-round="frame"][data-hhr-round-columns]')),
      railHidden: getComputedStyle(document.querySelector('[data-hhr-ficha-sections]')).display === 'none',
      noteFillsRow: Math.abs(noteRect.left - frameRect.left) <= 2 && Math.abs(noteRect.right - frameRect.right) <= 2,
      seamHidden: getComputedStyle(document.querySelector('[data-hhr-round="note"]'), '::before').display === 'none',
      dxTop: Math.round(document.querySelector('#diagnosisEntry').getBoundingClientRect().bottom - noteRect.top),
    };
    frame.setAttribute('data-hhr-round-clinical', '');
    document.dispatchEvent(new Event('fixture-refresh'));
    const clinNote = note.getBoundingClientRect();
    const clinVitals = document.querySelector('#vitalSignsEntry > .MuiCard-root').getBoundingClientRect();
    const clinicalTwoCol = {
      sameRow: Math.abs(clinNote.top - clinVitals.top) <= 2 && Math.abs(clinNote.bottom - clinVitals.bottom) <= 2,
      fillsFrame: Math.abs(clinNote.left - frameRect.left) <= 2 && Math.abs(clinVitals.right - frameRect.right) <= 2,
      noDoubleRightBorder: getComputedStyle(document.querySelector('[data-hhr-round="vitals"]')).borderRightWidth === '0px',
    };
    return {withAlertsOnly, withoutBoth, clinicalTwoCol};
  });
  assert.deepEqual(partialRound.withAlertsOnly, {frame:true, holdsHandoff:false, alertsTopBorder:'0px', alignedTop:true},
    'Sin Entrega de turno, Alertas ocupa el tope derecho sin borde superior doble (DEC-196): ' + JSON.stringify(partialRound.withAlertsOnly));
  assert.deepEqual(partialRound.withoutBoth, {frame:true, railHidden:true, noteFillsRow:true, seamHidden:true, dxTop:-12},
    'Sin Entrega ni Alertas, el Resumen conserva la ronda Compacta sin hueco derecho (DEC-196): ' + JSON.stringify(partialRound.withoutBoth));
  assert.deepEqual(partialRound.clinicalTwoCol, {sameRow:true, fillsFrame:true, noDoubleRightBorder:true},
    'En modo clínico sin Entrega ni Alertas, Evolución y Signos vitales cubren las 12 columnas (DEC-196): ' + JSON.stringify(partialRound.clinicalTwoCol));
  await page.close();
  // A summary the view recognizes says nothing. One it does not, here without Evolución, says so once,
  // after the page has been still, and is shown as Eloísa draws it.
  page = await open({});
  const quiet = await page.evaluate(() => new Promise(resolve => setTimeout(() => resolve(document.documentElement.getAttribute('data-hhr-view-unrecognized')), 4500)));
  assert.equal(quiet, null, 'Un Resumen reconocido no avisa nada');
  const unknown = await page.evaluate(() => new Promise(resolve => {
    let count = 0;
    document.addEventListener('hhr-view-unrecognized', event => { count += event.detail === 'Resumen' ? 1 : 100; });
    document.querySelector('#observationEntrySection').closest('.MuiGrid-item').remove();
    document.dispatchEvent(new Event('fixture-refresh'));
    setTimeout(() => resolve({count, view:document.documentElement.getAttribute('data-hhr-view-unrecognized'), frame:Boolean(document.querySelector('[data-hhr-round="frame"]'))}), 5500);
  }));
  assert.deepEqual(unknown, {count:1, view:'Resumen', frame:false}, 'Un Resumen que la vista no reconoce lo avisa una vez: ' + JSON.stringify(unknown));
  await page.close();
  // Procedimientos, Solicitud interconsulta, Solicitud de examen and Solicitudes de intervención quirúrgica with records
  // read like the other tables: the title, the headings and the first cell on one edge, and the same rhythm.
  page = await open({procedureList:summaryProcedures, referralList:summaryReferrals, testList:summaryTests, surgeryList:summarySurgeries});
  const request = page.locator('#diagnosisTestEntrySection');
  assert.equal(await request.locator('[data-hhr-fold-title]').getAttribute('aria-expanded'), 'false');
  assert.ok(!await request.locator('table').isVisible(), 'Solicitud de examen empieza plegada');
  await request.locator('[data-hhr-fold-title]').press('Enter');
  await refresh(page);
  assert.ok(await request.locator('table').isVisible(), 'La solicitud sigue abierta al refrescar el resumen');
  shown = await read(page);
  assert.equal(shown.look.tables.length, 7, 'Las cuatro secciones dibujan su tabla: ' + shown.look.tables.length);
  assert.ok(alignedTableStarts(shown.look.tables), 'Procedimientos y las demás tablas empiezan en el mismo eje (DEC-034): ' +
    JSON.stringify(shown.look.tables));
  assert.ok(shown.look.rhythm.every(([heading, band, cell]) => heading === '12px' && band === shown.look.rhythm[0][1] && cell === shown.look.rhythm[0][2]),
    'Las tablas comparten el tamaño de sus cabeceras y de sus celdas y su banda: ' + JSON.stringify(shown.look.rhythm));
  const polish = await page.evaluate(() => {
    const find = selector => document.querySelector(selector), style = element => getComputedStyle(element);
    const center = element => { const {top, height} = element.getBoundingClientRect(); return top + height / 2; };
    const cardIds = ['#evolution', '#shiftChangeObservation', '#alertEntries'];
    const titles = cardIds.map(id => find(id + ' > .MuiCardHeader-root .MuiCardHeader-title'));
    const cards = cardIds.map(id => [style(find(id)).backgroundColor, style(find(id)).outlineWidth]);
    const round = find('[data-hhr-round-columns]'), frame = getComputedStyle(round, '::after');
    const vertical = getComputedStyle(round.querySelector('[data-hhr-round="note"]'), '::before');
    const horizontal = style(find('#alertEntries'));
    const tables = [['medicationEntrySection', 2], ['freeIndicationEntrySection', 1], ['procedureEntrySection', 1]].map(([id, column]) => {
      const head = style(find(`#${id} thead th`)), body = find(`#${id} tbody tr:first-child`);
      const lead = style(body.cells[column - 1].firstElementChild.querySelector('.MuiTypography-root') ?? body.cells[column - 1].firstElementChild);
      return [head.backgroundColor, head.borderBottomWidth, style(body.cells[0]).borderBottomColor, lead.color, style(body.cells[column]).color];
    });
    // The fixture uses a stand-in for the extension bar. Give it the measurements of the desktop dock.
    const bar = find('#hhr-clinical-operations-bar'), line = find('[data-hhr-ficha-primary]').getBoundingClientRect();
    Object.assign(bar.style, {top:`${line.top}px`, height:`${line.height}px`, right:`${innerWidth - line.right}px`, boxShadow:'none'});
    bar.setAttribute('data-hhr-ops-docked', '');
    const divider = getComputedStyle(bar, '::before'), reports = find('#hhr-daily-reports');
    return { page:style(document.body).backgroundColor, cards, tables,
      frame:[frame.borderTopWidth, frame.borderTopColor, frame.gridColumn, frame.pointerEvents],
      seams:[vertical.borderRightWidth, horizontal.borderTopWidth],
      pair:Math.abs(center(titles[0]) - center(titles[1])), headings:titles.map(el => style(el).fontSize + '/' + style(el).fontWeight),
      controls:[reports].map(el => Math.round(el.getBoundingClientRect().height)), toolbar:[reports, bar].map(center),
      divider:[divider.borderLeftWidth, divider.blockSize, divider.borderLeftColor] };
  });
  assert.ok(polish.page === 'rgb(242, 245, 243)' && polish.cards.every(([surface]) => surface === 'rgb(255, 255, 255)') &&
    polish.pair <= 1, 'Las cabeceras comparten eje (DEC-043): ' + JSON.stringify(polish));
  assert.deepEqual(polish.headings, ['15px/600', '13px/600', '15px/600'], 'Solo se reduce el título de entrega de turno (DEC-165)');
  assert.ok(polish.cards.every(([, edge]) => edge === '0px') && polish.seams.every(edge => edge === '1px'),
    'La ronda tiene dos separadores interiores y ninguna tarjeta repite el borde (DEC-046): ' + JSON.stringify(polish));
  assert.deepEqual(polish.frame, ['1px', 'rgb(220, 229, 226)', '1 / -1', 'none'], 'Un contorno común cubre toda la fila (DEC-046)');
  assert.deepEqual(polish.tables, Array(3).fill(['rgb(237, 243, 240)', '1px', 'rgb(225, 233, 230)', 'rgb(33, 33, 33)', 'rgb(74, 74, 74)']),
    'Fármacos, Indicaciones libres y Procedimientos comparten banda, reglas y contraste (DEC-043)');
  assert.ok(polish.controls.every(height => height === 28) && Math.max(...polish.toolbar) - Math.min(...polish.toolbar) <= 1 &&
    polish.divider.join('|') === '1px|16px|rgb(220, 229, 226)', 'El acceso a informes y Centro HHR comparten eje y separador (DEC-043): ' + JSON.stringify(polish));
  const wrapped = await page.locator('#shiftChangeObservation').evaluate(card => {
    const title = card.querySelector('.MuiCardHeader-title'), button = card.querySelector('[data-hhr-entry-open]');
    title.style.maxInlineSize = '11rem';
    const head = title.getBoundingClientRect(), action = button.getBoundingClientRect();
    title.style.removeProperty('max-inline-size');
    return {height:head.height, centerGap:Math.abs(head.top + head.height / 2 - action.top - action.height / 2)};
  });
  assert.ok(wrapped.height > 30 && wrapped.centerGap <= 1, 'Agregar se centra también junto a un título de dos líneas (DEC-043): ' + JSON.stringify(wrapped));
  const badges = await page.locator('[data-hhr-reading="order-marker-sos"], #procedureEntrySection [data-hhr-state]').evaluateAll(elements => elements.map(el => {
    const look = getComputedStyle(el), visibleHeight = el.getBoundingClientRect().height - parseFloat(look.borderTopWidth) - parseFloat(look.borderBottomWidth);
    return {text:el.textContent.trim(), height:el.matches('[role="combobox"]') ? visibleHeight : el.getBoundingClientRect().height,
      font:look.fontSize + '/' + look.fontWeight, radius:look.borderTopLeftRadius.split(' ')[0], surface:look.backgroundColor };
  }));
  assert.deepEqual(badges.map(({text, surface}) => [text, surface]), [['SOS', 'rgb(242, 246, 244)'], ['Solicitada', 'rgb(242, 246, 244)'], ['Realizada', 'rgb(232, 243, 238)']],
    'SOS usa tono neutro para ceder jerarquía a ATB, y Procedimientos distingue Solicitada y Realizada (DEC-044, DEC-064)');
  assert.ok(badges.length === 3 &&
    badges.every(badge => Math.abs(badge.height - 18) <= .5 && badge.font === '11px/600' && badge.radius === '4px'),
  'SOS y los estados de Procedimientos tienen las mismas medidas (DEC-044): ' + JSON.stringify(badges));
  const stewardship = await page.evaluate(() => {
    const atbChip = document.querySelector('[data-hhr-reading="order-marker-antimicrobial"]');
    const sosChip = document.querySelector('[data-hhr-reading="order-marker-sos"]');
    const prolonged = [...document.querySelectorAll('[data-hhr-atb-days="prolonged"]')];
    return {
      atbSurface: atbChip && getComputedStyle(atbChip).backgroundColor,
      atbInk: atbChip && getComputedStyle(atbChip).color,
      sosSurface: sosChip && getComputedStyle(sosChip).backgroundColor,
      prolongedDays: prolonged.map(el => el.textContent.trim()),
      prolongedSurface: prolonged[0] && getComputedStyle(prolonged[0]).backgroundColor,
      prolongedInk: prolonged[0] && getComputedStyle(prolonged[0]).color,
    };
  });
  assert.deepEqual(stewardship, {
    atbSurface: 'rgb(226, 243, 239)',
    atbInk: 'rgb(21, 87, 84)',
    sosSurface: 'rgb(242, 246, 244)',
    prolongedDays: ['9'],
    prolongedSurface: 'rgb(251, 238, 221)',
    prolongedInk: 'rgb(122, 69, 16)',
  }, 'Micro-jerarquía de stewardship en Fármacos: ATB teal vs SOS neutro y realce en antimicrobiano >= 7 d en los tokens de atención (DEC-064, DEC-121)');
  const externalChip = await page.locator('[data-hhr-reading="order-marker-external"]').evaluate(el => {
    const look = getComputedStyle(el);
    return {
      text: el.textContent.trim(),
      height: Math.round(el.getBoundingClientRect().height),
      font: look.fontSize + '/' + look.fontWeight,
      radius: look.borderTopLeftRadius.split(' ')[0],
      surface: look.backgroundColor,
      ink: look.color,
    };
  });
  assert.deepEqual(externalChip, {
    text: 'Externo',
    height: 18,
    font: '11px/600',
    radius: '4px',
    surface: 'rgb(237, 243, 249)',
    ink: 'rgb(74, 74, 74)',
  }, 'La etiqueta Externo en Fármacos usa tamaño compacto minimalista de 18 px (DEC-073)');
  await page.screenshot({path:path.join(directory, '1440-resumen-compacto.png'), animations:'disabled'});
  const procedureCells = page.locator('#procedureEntrySection table').first().locator('tbody > tr').first().locator('td');
  const alignment = await procedureCells.evaluateAll(cells => cells.map(cell => getComputedStyle(cell).verticalAlign));
  assert.ok(alignment.length >= 7 && alignment.every(value => value === 'top'), 'Procedimientos comienza cada celda en el primer renglón');
  await verifyFixedTableHeads(page, directory);
  await page.locator('#freeIndicationEntrySection').evaluate(section => section.scrollIntoView({block:'center'}));
  await page.screenshot({path:path.join(directory, '1440-tablas-compactas.png'), animations:'disabled'});
  await page.evaluate(() => {
    const bar = document.getElementById('hhr-clinical-operations-bar');
    bar.removeAttribute('data-hhr-ops-docked'); bar.removeAttribute('style');
    window.scrollTo(0, 0);
  });
  const hint = await page.locator('#alertEntries .alerts-list').evaluate(async list => {
    const opacity = () => getComputedStyle(list, '::after').opacity;
    const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const items = [...list.children], short = opacity();
    for (let i = 0; i < 6; i++) list.append(...items.map(item => item.cloneNode(true)));
    await paint();
    const start = opacity(), overflow = list.scrollHeight > list.clientHeight;
    list.scrollTop = list.scrollHeight;
    await paint();
    const end = opacity();
    list.replaceChildren(...items);
    list.scrollTop = 0;
    return {short, start, end, overflow};
  });
  assert.deepEqual(hint, {short:'0', start:'1', end:'0', overflow:true}, 'Alertas muestra la pista solo mientras queden filas debajo (DEC-049)');
  for (const selector of ['#alertEntries .alerts-list', '#shiftChangeObservation > .MuiCardContent-root > .MuiBox-root:first-child']) {
    const list = page.locator(selector);
    await list.evaluate(el => {
      const row = document.querySelector('#alertEntries .alert-row'), copy = row.cloneNode(true);
      el.style.cssText = 'max-height:150px; overflow-y:auto';
      // Use the printed scroller structure, with enough entries to overflow and a native control in each row.
      for (let i = 0; i < 10; i++) {
        const entry = copy.cloneNode(true);
        entry.dataset.extraScrollFixture = '';
        el.append(entry);
      }
    });
    assert.equal(await list.evaluate(el => getComputedStyle(el).scrollbarWidth), 'none', 'La lista conserva el desplazamiento con su barra oculta (DEC-054)');
    await list.scrollIntoViewIfNeeded();
    await list.hover();
    await page.mouse.wheel(0, 120);
    const scrolled = selector => document.querySelector(selector).scrollTop > 0;
    await page.waitForFunction(scrolled, selector, {timeout:3000});
    await list.evaluate(el => { el.scrollTop = 0; el.querySelector('button').focus({preventScroll:true}); });
    await page.keyboard.press('PageDown');
    await page.waitForFunction(scrolled, selector, {timeout:3000});
    await list.evaluate(el => {
      el.querySelectorAll('[data-extra-scroll-fixture]').forEach(entry => entry.remove());
      el.removeAttribute('style');
      el.scrollTop = 0;
      document.activeElement?.blur();
    });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  // As Órdenes de atención (owner, 29-11-2026): states, dates and short values centered; Quirúrgica's headings on one line.
  const aligned = await page.evaluate(() => {
    const align = (id, column) => [...document.querySelectorAll(`#${id} :is(th,td):nth-child(${column})`)].map(cell => getComputedStyle(cell).textAlign);
    const lines = [...document.querySelectorAll('#operationTheaterRequestEntrySection th')].map(cell => cell.getClientRects().length && Math.round(cell.getBoundingClientRect().height));
    const center = el => { const rect = el.getBoundingClientRect(); return rect.left + rect.width / 2; };
    const state = document.querySelector('#procedureEntrySection thead th:nth-child(2)');
    const stateOffsets = [...document.querySelectorAll('#procedureEntrySection td:nth-child(2) [data-hhr-state]')]
      .map(tag => Math.round(center(tag) - center(state)));
    return {procedureState:align('procedureEntrySection', 2), stateOffsets, referralDate:align('referralRequestEntrySection', 4), surgeryDate:align('operationTheaterRequestEntrySection', 5),
      surgeryHeadings:new Set(lines).size, procedureName:align('procedureEntrySection', 1)};
  });
  assert.ok([aligned.procedureState, aligned.referralDate, aligned.surgeryDate].every(cells => cells.length && cells.every(value => value === 'center')) &&
    aligned.stateOffsets.length === 2 && aligned.stateOffsets.every(value => Math.abs(value) <= 1) &&
    aligned.procedureName.every(value => value !== 'center') && aligned.surgeryHeadings === 1,
    'Estados y fechas centrados como en Órdenes de atención, y los encabezados de Quirúrgica en una línea (DEC-003): ' + JSON.stringify(aligned));
  // Eloísa's «Medico Validador:» is her last validation, whoever made it (owner, 29-11-2026: it named a nurse). With
  // the role from the service worker, a validation that was not a physician's reads «Última validación» and its role.
  // Solicitud de examen says its state once, «Estado Orden» (owner, 29-11-2026), as a tag of the size of every state.
  const exams = await page.evaluate(() => {
    const table = document.querySelector('#diagnosisTestEntrySection table'), shown = el => el.getClientRects().length > 0;
    const size = el => { const style = getComputedStyle(el); return style.fontSize + ' ' + Math.round(el.getBoundingClientRect().height); };
    return { heads: [...table.tHead.rows[0].cells].filter(shown).map(cell => cell.textContent.trim()),
      cells: [...table.tBodies[0].rows].map(row => [...row.cells].filter(shown).length),
      tags: [...table.querySelectorAll('[data-hhr-state]')].filter(shown).map(size),
      other: [...document.querySelectorAll('#diagnosisEntrySection [data-hhr-state]')].filter(shown).map(size)[0] };
  });
  assert.ok(exams.heads.includes('Estado Orden') && !exams.heads.includes('Estado') && exams.cells.every(count => count === exams.heads.length),
    'Solicitud de examen muestra «Estado Orden» y no su repetición «Estado»: ' + JSON.stringify(exams));
  assert.ok(exams.tags.length === summaryTests.length && exams.tags.every(tag => tag === exams.other),
    'El estado de una orden de examen es una etiqueta del tamaño de las demás (DEC-008): ' + JSON.stringify(exams));
  // On the axes of Indicaciones libres (owner, 29-11-2026), with the widths Eloísa gives both tables (read on the page:
  // thirds for Indicaciones libres; 20, 5, 10, 10, 30, 20, 5 and 1 % for the exams): «Examen(es)» starts where
  // «Programación» starts, «Observaciones» where «Solicitante» starts, and the first tool of a row falls on the vertical
  // of «suspender» of Fármacos. Within 12 px: the shortest width of a group, an order's tag and the date push the columns
  // after them (5 px on the real page, 29-11-2026; 117 px before).
  // A date of a table says how long ago (DEC-007): the exams are asked for today, as Eloísa writes the day.
  await page.evaluate(() => {
    const today = new Intl.DateTimeFormat('es-CL', { timeZone:'Pacific/Easter', day:'2-digit', month:'2-digit', year:'numeric' }).format(new Date()).replace(/\//g, '-');
    for (const row of document.querySelector('#diagnosisTestEntrySection table').tBodies[0].rows) {
      const leaf = [...row.cells[3].querySelectorAll('*')].find(el => !el.children.length) || row.cells[3];
      leaf.textContent = today;
    }
    document.dispatchEvent(new Event('fixture-refresh'));
  });
  await settle(page);
  const ages = await page.evaluate(() => [...document.querySelectorAll('#diagnosisTestEntrySection [data-hhr-date-age]')].map(el => {
    const range = new Range(); range.selectNodeContents(el);
    return [getComputedStyle(el, '::after').content, Math.round(range.getBoundingClientRect().width), /^\d{2}-\d{2}-\d{4}$/.test(el.title)]; }));
  assert.ok(ages.length === summaryTests.length && ages.every(([says, width, title]) => says === '"hoy" / ""' && width === 0 && title),
    'Una fecha de una tabla dice hace cuánto, con la fecha al pasar el mouse (DEC-007): ' + JSON.stringify(ages));
  // In every table, not only the exams: Eloísa's figures are not drawn beside the words.
  const everyAge = await page.evaluate(() => [...document.querySelectorAll('[data-hhr-date-age]')].filter(el => el.getClientRects().length).map(el => {
    const range = new Range(); range.selectNodeContents(el); return [el.closest('[id$="EntrySection"]')?.id, Math.round(range.getBoundingClientRect().width)]; }));
  assert.ok(everyAge.every(([, width]) => width === 0), 'Sin las cifras de Eloísa al lado de «hace»: ' + JSON.stringify(everyAge));
  // An antimicrobial reads «ATB», its days are read in «Tiempo» (owner, 29-11-2026).
  const atb = await page.evaluate(() => [...document.querySelectorAll('[data-hhr-reading="order-marker-antimicrobial"] > .MuiChip-label')]
    .map(label => {
      const letters = getComputedStyle(label, '::after'), box = label.getBoundingClientRect();
      return {text:letters.content, size:letters.fontSize, width:box.width, height:box.height};
    }));
  assert.ok(atb.length > 0 && atb.every(tag => tag.text === '"ATB" / ""' && tag.size === '11px' && tag.width > 19 && tag.height >= 11),
    'La etiqueta tiene espacio y tamaño legible para «ATB»: ' + JSON.stringify(atb));
  const examAxes = await page.evaluate(() => {
    const exam = document.querySelector('#diagnosisTestEntrySection table'), free = document.querySelector('#freeIndicationEntrySection table');
    ['33%', '33%', '33%', '1%'].forEach((width, at) => free.tHead.rows[0].cells[at]?.setAttribute('width', width));
    ['20%', '5%', '10%', '10%', '30%', '20%', '5%', '1%'].forEach((width, at) => exam.tHead.rows[0].cells[at]?.setAttribute('width', width));
    const left = el => Math.round(el.getBoundingClientRect().left);
    const firstTool = table => left([...table.querySelectorAll('tbody tr:first-child td:last-child button')].find(button => button.getClientRects().length));
    return { exam: [4, 5].map(at => left(exam.tHead.rows[0].cells[at])), free: [1, 2].map(at => left(free.tHead.rows[0].cells[at])),
      tools: [firstTool(exam), firstTool(document.querySelector('#medicationEntrySection table')), firstTool(free)],
      headings: [...exam.tHead.rows[0].cells].slice(0, -1).map(cell => getComputedStyle(cell).textAlign),
      // An indication starts with a capital, as written or not.
      capital: [...free.querySelectorAll('tbody td:first-child [data-hhr-reading="order-text"]')].map(text => getComputedStyle(text, '::first-letter').textTransform),
      // A date or an order number reads with its own widths and no added spacing (owner, 29-11-2026).
      figures: [...exam.querySelectorAll('[data-hhr-figure]')].map(el => [el.textContent.trim().replace(/\d/g, '9'), getComputedStyle(el).fontVariantNumeric, getComputedStyle(el).letterSpacing]),
      // A shortened name keeps no width of its hidden letters: every «Solicitante» starts on one edge.
      hidden: [...document.querySelectorAll('[data-hhr-author]')].filter(el => el.getClientRects().length).map(el => {
        const range = new Range(); range.selectNodeContents(el); return Math.round(range.getBoundingClientRect().width); }) };
  });
  assert.ok(examAxes.exam.every((at, i) => Math.abs(at - examAxes.free[i]) <= 12) && Math.abs(examAxes.tools[0] - examAxes.tools[1]) <= 1 &&
    examAxes.headings.every(align => align === 'start') && examAxes.capital.length > 0 && examAxes.capital.every(value => value === 'uppercase') &&
    examAxes.figures.length >= summaryTests.length * 2 && examAxes.figures.every(([, variant, spacing]) => variant === 'proportional-nums' && /^(?:normal|0px)$/.test(spacing)) &&
    examAxes.hidden.length > 0 && examAxes.hidden.every(width => width === 0),
    'Solicitud de examen sobre los ejes de Indicaciones libres y de Fármacos (DEC-019): ' + JSON.stringify(examAxes));
  // One ring for the keyboard (owner, 29-11-2026), on the tools of a row as on Eloísa's own switches.
  await page.keyboard.press('Shift');
  const rings = await page.evaluate(() => ['#medicationEntrySection tbody td:last-child button', '#freeIndicationEntrySection .MuiCardHeader-root button, #freeIndicationEntrySection .MuiCardHeader-root input']
    .map(selector => { const control = document.querySelector(selector); control.focus();
      const surface = control.closest('label[data-hhr-reading-toggle="suspended"]') || control;
      if (surface !== control && getComputedStyle(control).outlineStyle !== 'none') return 'doble';
      const look = getComputedStyle(surface);
      const ring = [look.outlineStyle, look.outlineWidth, look.outlineColor].join(' '); control.blur(); return ring; }));
  assert.ok(rings.every(ring => ring === rings[0]) && /^solid 2px rgb\(8, 107, 99\)$/.test(rings[0]), 'Un solo anillo de foco: ' + JSON.stringify(rings));
  const validator = await page.evaluate(async () => {
    const row = document.querySelector('[data-hhr-reading="order-validator"]');
    row.children[1].textContent = 'Enfermera Ejemplo - (28-11-2026)';
    window.chrome = { runtime: { lastError: null, sendMessage: (_m, reply) => reply({ ok: true,
      validation: { name: 'Enfermera Ejemplo Prueba', role: 'Enfermera(o)', physician: false } }) } };
    globalThis.HhrFichaValidator.reset();
    await globalThis.HhrFichaValidator.check(row, { location: { pathname: '/dashboard/encounter-list/501' } });
    const after = (el, pseudo = '::after') => getComputedStyle(el, pseudo).content;
    return [after(row.children[0]), after(row.children[1])];
  });
  assert.match(validator[0], /Última validación/, 'La línea dice «Última validación»: ' + JSON.stringify(validator));
  assert.match(validator[1], /Enfermera\(o\)/, 'y el rol de quien validó: ' + JSON.stringify(validator));
  // One edge for the tools (owner, 29-11-2026): in every table of the summary the last icon of a row ends on one line.
  const edges = await page.evaluate(() => [...document.querySelectorAll('[id$="EntrySection"]')].flatMap(section => {
    const tools = [...section.querySelectorAll('tbody tr:first-child td:last-child button')].filter(button => button.getClientRects().length);
    return tools.length && section.querySelector('thead th') ? [[section.id, Math.round(tools.at(-1).getBoundingClientRect().right)]] : [];
  }));
  assert.ok(edges.length >= 8 && new Set(edges.map(([, right]) => right)).size === 1, 'El último ícono de cada tabla cae en un mismo eje: ' + JSON.stringify(edges));
  // The owner asked for Procedimientos as dense as the rest: these sections read at the rhythm of Fármacos. A row is one
  // line high, also with the selector of its state and with a text Eloísa cuts, whose «Ver más» ends its own line.
  const dense = await page.evaluate(() => {
    const rows = id => [...document.querySelectorAll('#' + id + ' tbody tr')].map(row => Math.round(row.getBoundingClientRect().height));
    const cut = document.querySelector('#procedureEntrySection td button[data-hhr-note-disclosure="more"]'), text = cut.closest('td').querySelector('.MuiTypography-root');
    const select = document.querySelector('#procedureEntrySection td .MuiInputBase-root').getBoundingClientRect();
    return {orders:rows('medicationEntrySection').filter(height => height <= 32)[0], rows:['procedureEntrySection', 'referralRequestEntrySection', 'procedureOrderEntrySection', 'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection'].map(rows),
      sameLine:Math.abs((cut.getBoundingClientRect().top + cut.getBoundingClientRect().bottom) / 2 - (text.getBoundingClientRect().top + text.getBoundingClientRect().bottom) / 2) <= 3 && cut.getBoundingClientRect().left >= text.getBoundingClientRect().right,
      select:[Math.round(select.width), Math.round(select.height)], tool:(button => [Math.round(button.getBoundingClientRect().width), Math.round(button.getBoundingClientRect().height)])(document.querySelector('#procedureEntrySection td .MuiIconButton-root'))};
  });
  assert.ok(dense.rows.flat().every(height => height <= dense.orders + 5) && dense.sameLine && dense.select[0] <= 140 && dense.select[1] <= 28 && dense.tool[0] >= 24 && dense.tool[1] >= 24,
    'Procedimientos y las demás secciones con registros se leen al ritmo de Fármacos, una línea por fila: ' + JSON.stringify(dense));
  // Open, the whole text is read and its disclosure closes it.
  // DEC-077: Procedimientos «Ver más» is a subtle icon-only chevron, Estado stays centered even under fullWidth MUI
  // selects, and the hovered Solicitada box stays snug without wasted lateral padding.
  const procPolish = await page.evaluate(async () => {
    const fc = document.querySelector('#procedureEntrySection td:nth-child(2) .MuiFormControl-root');
    const combo = fc.querySelector('[role="combobox"]');
    const style = document.createElement('style');
    style.textContent = '.MuiFormControl-fullWidth{width:100%}.MuiSelect-select.MuiInputBase-input.MuiOutlinedInput-input{padding:16.5px 14px;padding-right:32px}';
    document.head.append(style);
    fc.classList.add('MuiFormControl-fullWidth');
    combo.classList.add('MuiInputBase-input', 'MuiOutlinedInput-input');
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const center = el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
    const head = document.querySelector('#procedureEntrySection thead th:nth-child(2)');
    const offsets = [...document.querySelectorAll('#procedureEntrySection td:nth-child(2) [data-hhr-state]')]
      .map(tag => Math.round(Math.abs(center(tag) - center(head)) * 10) / 10);
    const box = fc.querySelector('[data-hhr-state-box]').getBoundingClientRect();
    const cut = document.querySelector('#procedureEntrySection td button[data-hhr-note-disclosure="more"]');
    const result = {
      offsets,
      boxWidth: Math.round(box.width),
      boxHeight: Math.round(box.height),
      before: getComputedStyle(cut, '::before').content,
      title: cut.title,
      color: getComputedStyle(cut).color,
    };
    fc.classList.remove('MuiFormControl-fullWidth');
    combo.classList.remove('MuiInputBase-input', 'MuiOutlinedInput-input');
    style.remove();
    document.dispatchEvent(new Event('fixture-refresh'));
    return result;
  });
  assert.ok(
    procPolish.offsets.length === 2 && procPolish.offsets.every(v => v <= 1) &&
      procPolish.boxWidth <= 105 && procPolish.boxHeight <= 28 &&
      procPolish.before === 'none' && procPolish.title === 'Ver más' && procPolish.color === 'rgb(138, 150, 146)',
    'Procedimientos muestra solo chevron discreto en «Ver más» y alinea/ciñe «Estado» (DEC-077): ' + JSON.stringify(procPolish)
  );
  // DEC-077: Alertas inline forms («No reanimación» and «Gestión de Visitas») stay compact (30 px), hide the
  // colliding floating label, align input and submit button flush, and keep a single focus border.
  const alertFormPolish = await page.evaluate(async () => {
    const section = document.querySelector('#alertEntrySection');
    const visits = section.querySelector('[data-hhr-visits-toggle] input');
    const root = section.querySelector('.MuiOutlinedInput-root');
    const input = root.querySelector('input');
    const btn = section.querySelector('button[type="submit"]');
    const style = document.createElement('style');
    style.textContent = '#alertEntrySection .MuiOutlinedInput-root{position:relative;border:0;min-height:56px;font-size:16px}' +
      '#alertEntrySection .MuiOutlinedInput-input{height:auto;padding:16.5px 14px;font-size:16px}' +
      '#alertEntrySection form .MuiButton-root{min-height:56px}';
    document.head.append(style);
    const fs = document.createElement('fieldset');
    fs.setAttribute('aria-hidden', 'true');
    fs.className = 'MuiOutlinedInput-notchedOutline';
    fs.innerHTML = '<legend><span>Observaciones</span></legend>';
    root.append(fs);
    visits.click();
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    input.focus();
    root.classList.add('Mui-focused');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const labelRect = section.querySelector('[data-hhr-entry-prompt] .MuiInputLabel-root').getBoundingClientRect();
    const rootRect = root.getBoundingClientRect(), btnRect = btn.getBoundingClientRect();
    const result = {
      rootH: Math.round(rootRect.height),
      btnH: Math.round(btnRect.height),
      topDiff: Math.round(Math.abs(rootRect.top - btnRect.top)),
      font: getComputedStyle(input).fontSize,
      labelHidden: labelRect.height <= 2,
      legendDisplay: getComputedStyle(fs.querySelector('legend')).display,
      inputOutline: getComputedStyle(input).outlineStyle,
      focusColor: getComputedStyle(fs).borderTopColor,
    };
    input.blur();
    root.classList.remove('Mui-focused');
    visits.click();
    fs.remove();
    style.remove();
    document.dispatchEvent(new Event('fixture-refresh'));
    return result;
  });
  assert.ok(
    alertFormPolish.rootH <= 32 && alertFormPolish.btnH <= 32 && alertFormPolish.topDiff <= 1 &&
      alertFormPolish.font === '13px' && alertFormPolish.labelHidden && alertFormPolish.legendDisplay === 'none' &&
      alertFormPolish.inputOutline === 'none' && alertFormPolish.focusColor === 'rgb(8, 107, 99)',
    'Los formularios de Alertas y Gestión de visitas son compactos, alineados y con un solo borde de foco (DEC-077): ' +
      JSON.stringify(alertFormPolish)
  );
  await page.locator('#procedureEntrySection td button[data-hhr-note-disclosure="more"]').first().click();
  await refresh(page);
  const opened = await page.evaluate(() => { const cell = document.querySelector('#procedureEntrySection tbody tr td:nth-child(6)'), text = cell.querySelector('.MuiTypography-root');
    const toggle = cell.querySelector('button[data-hhr-note-disclosure="less"]');
    return {whole:text.scrollWidth <= text.clientWidth + 1 && getComputedStyle(text).whiteSpace !== 'nowrap', less:Boolean(toggle), title:toggle?.title || '', inside:cell.scrollWidth <= cell.clientWidth + 1}; });
  assert.deepEqual(opened, {whole:true, less:true, title:'Ver menos', inside:true}, 'Al abrir un fundamento se lee entero dentro de su celda, con «Ver menos»: ' + JSON.stringify(opened));
  assert.deepEqual([shown.look.titles, shown.look.surfaces, shown.look.edges], [['15px 600'], ['8px none'], [shown.look.rail.join('/')]], 'Sus tarjetas se titulan y terminan como las demás');
  assert.ok(shown.look.gaps.length >= 7 && shown.look.gaps.every(gap => gap === 12), 'y se separan como las demás: ' + shown.look.gaps);
  // The owner asked for the exam requests without «Imprimir selección»: the button is not drawn, nor the line
  // that only held it, and each order keeps the print action of its row.
  const printTests = await page.evaluate(() => { const button = document.getElementById('fixture-print-tests'), card = button.closest('.MuiCard-root');
    return [button.getClientRects().length, button.parentElement.getClientRects().length, card.querySelectorAll('tbody svg[aria-label="Imprimir"]').length, card.querySelectorAll('tbody tr').length]; });
  assert.ok(printTests[0] === 0 && printTests[1] === 0 && printTests[2] === printTests[3] && printTests[3] > 0, '«Imprimir selección» no se dibuja y cada orden conserva su «Imprimir»: ' + printTests);
  // One button: Eloísa fills «Imprimir» and «Filtrar» in green and «Validar tratamiento» in orange, and the view
  // adds outlined ones. The owner asked for a single look: a line around the words, in the ink of what is pressed.
  // Each print says what it prints, in the look of «Imprimir indicaciones»: the icon of the daily row prints the
  // evolution and the one at the end of Fármacos the recetón (read on the page 27-11-2026).
  // PAM reads as a whole number (asked 27-11-2026): Eloísa's figure, with two decimals, stays in the page out of sight.
  const pam = await page.evaluate(() => { const value = document.querySelector('[data-hhr-vital-rounded]');
    return value && {says:getComputedStyle(value, '::after').content, native:value.textContent, size:getComputedStyle(value).fontSize, width:Math.round(value.getBoundingClientRect().width)}; });
  assert.ok(pam && pam.says === '"87" / ""' && pam.native === '87.33' && pam.size === '0px' && pam.width <= 20, 'La PAM se lee como número entero: ' + JSON.stringify(pam));
  // The print of the evolution belongs to its card and presses Eloísa's icon, which leaves the daily row (asked
  // by the owner on 27-11-2026). With Eloísa's ⋮ on the card it is an item of that menu, not an icon (28-11-2026).
  const evolutionPrint = await page.evaluate(() => {
    const proxy = document.querySelector('#evolution .MuiCardHeader-action > .hhr-evo-entry + .hhr-evo-print'), native = document.querySelector('.frame > .daily hr + button');
    let pressed = 0; native.addEventListener('click', () => { pressed++; }, {once:true}); proxy?.click();
    return {proxy:Boolean(proxy), name:proxy?.getAttribute('aria-label'), drawn:proxy?.getClientRects().length, native:native.getClientRects().length,
      rule:document.querySelector('.frame > .daily hr').getClientRects().length, pressed,
      menu:document.querySelector('#evolution[data-hhr-evo-menu] [data-hhr-evo-action="more"]')?.getClientRects().length};
  });
  assert.deepEqual(evolutionPrint, {proxy:true, name:'Imprimir evolución', drawn:0, native:0, rule:0, pressed:1, menu:1},
    'La impresión de la evolución va en el menú ⋮ de su tarjeta y pulsa el icono de Eloísa, que deja la fila diaria: ' + JSON.stringify(evolutionPrint));
  const receton = page.locator('#medicationEntrySection [data-hhr-print-caption="Impresora"]');
  assert.ok(await receton.isVisible(), 'Impresora abre Recetas desde Fármacos (DEC-059)');
  assert.equal(await receton.getAttribute('aria-label'), 'Impresora');
  assert.equal(await receton.getAttribute('aria-haspopup'), 'dialog');
  assert.ok(await page.locator('#fixture-print').isHidden(), 'La impresión de indicaciones del día se abre desde el menú');
  // «Filtrar» of Balance Hídrico is measured with its filter open.
  if (await page.getAttribute('[data-hhr-balance-filter]', 'aria-expanded') === 'false') await page.click('[data-hhr-balance-filter]');
  const buttons = await page.evaluate(() => [['Validar tratamiento', '#medicationEntrySection .MuiCardHeader-action .MuiButton-root'],
    ['Filtrar', '#inputOutputHydricBalanceEntrySection .MuiButton-root'], ['Agregar', '#shiftChangeObservation [data-hhr-entry-open]'], ['Agregar alerta', '#alertEntrySection [data-hhr-entry-open]']].map(([name, selector]) => {
    const button = document.querySelector(selector), look = getComputedStyle(button), box = button.getBoundingClientRect();
    // A button whose words are shortened is read by the words it draws.
    const type = look.fontSize === '0px' ? getComputedStyle(button, '::after') : look;
    return [name, [look.backgroundColor, look.color, look.borderTopWidth + ' ' + look.borderTopColor, look.borderTopLeftRadius, type.fontSize + '/' + type.fontWeight, look.boxShadow, look.textTransform].join(' | '), Math.round(box.height), button.scrollWidth <= button.clientWidth + 1]; }));
  for (const [name, look] of buttons) {
    const border = name.startsWith('Agregar') ? '0px rgb(40, 95, 89)' : '1px rgb(196, 216, 209)';
    assert.equal(look, 'rgba(0, 0, 0, 0) | rgb(40, 95, 89) | ' + border + ' | 6px | 12px/600 | none | none', name);
  }
  const heights = {'Filtrar':24, 'Agregar':32, 'Agregar alerta':32, 'Imprimir':28, 'Validar tratamiento':26};
  assert.ok(buttons.every(([name, , height, whole]) => whole && height === heights[name]),
    'y medidas que mantienen cada acción alineada con su fila: ' + JSON.stringify(buttons.map(([name, , height]) => [name, height])));
  // The filter of what is suspended answers a click and the keyboard, and reads pressed while it is on.
  const filter = page.locator('#medicationEntrySection .MuiCardHeader-action label[data-hhr-reading-toggle="suspended"]');
  const pressed = () => filter.evaluate(label => [label.querySelector('input').checked, getComputedStyle(label.querySelector('input')).maskImage]);
  const idle = await pressed();
  await filter.click();
  const on = await pressed();
  await filter.locator('input').press('Space');
  assert.ok(!idle[0] && on[0] && on[1] !== idle[1] && !(await pressed())[0], 'El icono de suspendidos se activa con un clic, se lee pulsado y se apaga con el teclado: ' + JSON.stringify([idle, on]));
  await page.close();
  // The reports remain reachable with a narrower screen and a host stacking context behind the tab bar.
  for (const width of [1150, 768, 390]) {
    page = await open();
    await page.setViewportSize({width, height:800});
    await page.addStyleTag({content:'main > .MuiStack-root { position:relative; z-index:1; }'});
    await refresh(page);
    await verifyDailyMenu(page);
    await page.close();
  }
  // The ficha opened from Gestión de cuidados, as read on the page on 26-11-2026: the note card is titled «Valoración»,
  // a paragraph «Evolución:» names the note before it, it has one tool, and Dispositivos invasivos has its own table.
  // The owner asked for the same note card as the medical ficha, and for a clean, compact table of devices.
  const noteLook = () => page.evaluate(() => { const card = document.querySelector('#evolution'), box = el => el.getBoundingClientRect(), text = card.querySelector('[data-hhr-note-text]');
    return {toolbar:card.hasAttribute('data-hhr-evo-toolbar'), width:Math.round(box(card).width), height:Math.round(box(card).height), text:text && Math.round(box(text).height), lines:text && Math.round(box(text).height / parseFloat(getComputedStyle(text).lineHeight)),
      entry:Boolean(card.querySelector('.hhr-evo-entry')), captions:[...card.querySelectorAll('[data-hhr-evo-caption]')].map(tool => tool.getAttribute('data-hhr-evo-caption')),
      beside:[document.querySelector('#shiftChangeObservation'), document.querySelector('#alertEntries')].map(el => Math.round(box(el).left - box(card).right)), ends:Math.round(box(document.querySelector('#alertEntries')).bottom - box(card).bottom)}; });
  page = await open();
  const medicalNote = await noteLook();
  // Simulate a late change in handoff height without asking the extension to refresh.
  const resize = await page.evaluate(async () => {
    const handoff = document.querySelector('#shiftChangeObservation');
    const alerts = document.querySelector('#alertEntries');
    const note = document.querySelector('#evolution');
    const measure = async () => {
      for (let i = 0; i < 3; i++) await new Promise(resolve => requestAnimationFrame(resolve));
      const box = alerts.getBoundingClientRect();
      return {top:box.top, end:box.bottom - note.getBoundingClientRect().bottom};
    };
    const before = await measure();
    const extra = document.createElement('div');
    extra.style.cssText = 'height:40px;flex:none';
    handoff.append(extra);
    const during = await measure();
    extra.remove();
    const after = await measure();
    return {before, during, after, connected:alerts.isConnected && note.isConnected && handoff.isConnected};
  });
  // On save React may mount the action strip before the refreshed note. Sample before the next full pass.
  const saveFrames = await page.evaluate(async () => {
    const card = document.querySelector('#evolution');
    const stack = card.querySelector('.MuiCardContent-root > .MuiStack-root');
    const caption = stack.firstElementChild.firstElementChild;
    const actions = stack.lastElementChild;
    const fresh = actions.cloneNode(true);
    for (const el of [fresh, ...fresh.querySelectorAll('*')]) {
      for (const name of el.getAttributeNames()) if (name.startsWith('data-hhr-')) el.removeAttribute(name);
      el.style.removeProperty('display');
    }
    const sample = async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      return [...fresh.querySelectorAll('button')].filter(el => el.getClientRects().length).length;
    };
    const pending = document.createElement('span');
    pending.className = 'MuiSkeleton-root';
    caption.remove();
    actions.replaceWith(fresh);
    const frames = [await sample()];
    stack.firstElementChild.append(pending);
    window.fichaFixture.refresh();
    frames.push(await sample());
    pending.replaceWith(caption);
    frames.push(await sample());
    window.fichaFixture.refresh();
    frames.push(await sample());
    card.querySelector('[data-hhr-evo-action="more"]').remove();
    window.fichaFixture.refresh();
    return {frames, withoutMenu:await sample()};
  });
  assert.deepEqual(saveFrames,{frames:[0,0,0,0],withoutMenu:2},'Sin iconos de enmienda fugaces al guardar. Sin ⋮ quedan accesibles.');
  assert.ok(resize.connected && resize.during.top > resize.before.top && Math.abs(resize.after.top - resize.before.top) <= 1 &&
    [resize.before, resize.during, resize.after].every(box => Math.abs(box.end) <= 1), JSON.stringify(resize));
  await page.close();
  page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
  await page.setContent(summaryPage());
  await page.evaluate(() => {
    const card = document.querySelector('#evolution'), content = card.querySelector('.MuiCardContent-root');
    card.querySelector('.MuiCardHeader-title').textContent = 'Valoración';
    content.insertAdjacentHTML('afterbegin', '<p class="MuiTypography-root MuiTypography-body2">Evolución:</p>');
    content.querySelector('.MuiStack-root > .MuiStack-root + .MuiStack-root button').remove();
    // Dispositivos invasivos: the table Eloísa draws, with dates in columns as wide as a day.
    const item = document.querySelector('#procedureOrderEntrySection').closest('.MuiGrid-item').cloneNode(true);
    item.querySelector('section').id = 'invasiveDeviceEntrySection';
    item.querySelector('.MuiCard-root').id = 'invasiveDeviceEntry';
    item.querySelector('.MuiCardHeader-title').textContent = 'Dispositivos invasivos';
    const names = ['Dispositivo', 'Nº', 'Fecha instalación', 'Fecha de caducidad', 'Localización', 'Procedencia', 'Observación'];
    item.querySelectorAll('thead th').forEach((heading, at) => { heading.querySelector('p').textContent = names[at] || 'Acciones'; });
    item.querySelectorAll('tbody tr').forEach(row => { ['Vía venosa periférica', '20', '12-04-2026 20:00', '16-04-2026', 'Sitio ficticio', 'Interna'].forEach((value, at) => {
      row.cells[at].innerHTML = '<span class="MuiTypography-root MuiTypography-caption">' + value + '</span>'; });
      for (const at of [2, 3]) { row.cells[at].style.width = '103px'; row.cells[at].style.maxWidth = '103px'; } });
    document.querySelector('#procedureOrderEntrySection').closest('.MuiGrid-item').after(item);
  });
  await settle(page);
  await mountFicha(page, assets, {theme:'compact'});
  await refresh(page);
  const careNote = await noteLook();
  assert.deepEqual({...careNote, captions:null}, {...medicalNote, captions:null}, 'La nota de la ficha de Gestión de cuidados mide y se ordena como la de la ficha médica: ' + JSON.stringify([careNote, medicalNote]));
  assert.ok(careNote.toolbar && careNote.lines === 14 && careNote.entry && careNote.captions.length === 1 && medicalNote.captions.length === 2, 'con sus catorce líneas, «Ver evoluciones» y la herramienta que Eloísa le da: ' + JSON.stringify(careNote));
  const naming = await page.evaluate(() => { const label = document.querySelector('#evolution .MuiCardContent-root > p'), box = label.getBoundingClientRect();
    const title = document.querySelector('#evolution .MuiCardHeader-title');
    const heading = title.getBoundingClientRect();
    return [Math.round(box.width), Math.round(box.height), label.textContent, title.textContent, heading.width, heading.height,
      getComputedStyle(title).clipPath, getComputedStyle(title, '::after').content]; });
  assert.deepEqual(naming, [1, 1, 'Evolución:', 'Valoración', 1, 1, 'inset(50%)', 'none'],
    'La nota de enfermería conserva los rótulos originales para lectores de pantalla sin repetir el título (DEC-009)');
  const menuEdge = await page.evaluate(() => { const card = document.querySelector('#evolution'), more = card.querySelector('[data-hhr-evo-more-box]');
    return more && Math.round(card.getBoundingClientRect().right - more.getBoundingClientRect().right); });
  assert.ok(menuEdge !== null && menuEdge <= 12, 'El ⋮ de la nota queda en el borde derecho de la tarjeta: ' + menuEdge);
  const devices = await page.evaluate(() => { const section = document.querySelector('#invasiveDeviceEntrySection'), box = el => el.getBoundingClientRect(), table = section.querySelector('table');
    const lines = el => { const range = new Range(); range.selectNodeContents(el); return new Set([...range.getClientRects()].map(r => Math.round(r.top))).size; };
    return {rows:[...section.querySelectorAll('tbody tr')].map(row => Math.round(box(row).height)), orders:Math.round(box(document.querySelector('#medicationEntrySection tbody tr')).height), head:Math.round(box(section.querySelector('thead tr')).height),
      headings:[...section.querySelectorAll('thead th p')].map(lines), date:lines(section.querySelector('tbody td:nth-child(3) span')), fits:table.scrollWidth <= section.querySelector('.MuiTableContainer-root').clientWidth + 1,
      size:[getComputedStyle(section.querySelector('thead th')).fontSize, getComputedStyle(section.querySelector('tbody td span')).fontSize === getComputedStyle(document.querySelector('#procedureOrderEntrySection tbody td span')).fontSize]}; });
  assert.ok(devices.rows.every(height => height <= devices.orders + 2) && devices.head <= 24 && devices.headings.every(count => count === 1) && devices.date === 1 && devices.fits,
    'Dispositivos invasivos se lee como Fármacos: una línea por fila y por encabezado, la fecha con su hora en una línea y la tabla dentro de su tarjeta: ' + JSON.stringify(devices));
  assert.deepEqual(devices.size, ['12px', true], 'con la letra de las demás tablas');
  const careTables = (await read(page)).look.tables;
  assert.ok(careTables.some(([, , , id]) => id === 'invasiveDeviceEntrySection') && alignedTableStarts(careTables),
    'Dispositivos invasivos comparte el eje de la primera columna de Fármacos (DEC-034): ' + JSON.stringify(careTables));
  await assertQuality(page, 'Resumen de la ficha de cuidados', assert);
  await assertPalette(page, 'Resumen de la ficha de cuidados', assert);
  // DEC-078: Dispositivos invasivos marks recent/prolonged (>= 7 d) installation days and expiry badges, populated
  // Alergias adopts the red marker + compact table rhythm, and .MuiOutlinedInput-root keeps one focus ring globally.
  const dec078 = await page.evaluate(async () => {
    const fmt = new Intl.DateTimeFormat('es-CL', { timeZone: 'Pacific/Easter', day: '2-digit', month: '2-digit', year: 'numeric' });
    const dayStr = delta => fmt.format(new Date(Date.now() - delta * 864e5)).replace(/\//g, '-');
    const devRows = [...document.querySelectorAll('#invasiveDeviceEntrySection tbody tr')];
    devRows[0].cells[2].querySelector('span').textContent = dayStr(9) + ' 08:30';
    devRows[0].cells[3].querySelector('span').textContent = dayStr(0);
    if (devRows[1]) {
      devRows[1].cells[2].querySelector('span').textContent = dayStr(2) + ' 10:00';
      devRows[1].cells[3].querySelector('span').textContent = dayStr(1);
    }
    const allergyBody = document.querySelector('#allergyEntrySection .MuiCardContent-root');
    allergyBody.innerHTML = '<table><thead><tr><th>Alérgeno</th><th>Gravedad</th><th>Estado</th></tr></thead>' +
      '<tbody><tr><td><span>Alérgeno prueba</span></td><td><span>Grave</span></td><td><span>Activa</span></td></tr></tbody></table>';
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const balanceToggle = document.querySelector('#inputOutputHydricBalanceEntry [data-hhr-balance-filter]');
    if (balanceToggle?.getAttribute('aria-expanded') === 'false') balanceToggle.click();
    const balanceInput = document.querySelector('#fixture-balance-from');
    balanceInput.focus();
    const prolonged = devRows[0].cells[2].querySelector('[data-hhr-device-days]');
    const due = devRows[0].cells[3].querySelector('[data-hhr-device-expiry]');
    const overdue = devRows[1]?.cells[3].querySelector('[data-hhr-device-expiry]');
    const allergyCard = document.querySelector('#allergyEntrySection > .MuiCard-root');
    const activeFlag = document.querySelector('#allergyEntrySection [data-hhr-allergy-flag="active"]');
    const result = {
      prolonged: [prolonged?.getAttribute('data-hhr-device-days'), prolonged?.getAttribute('data-hhr-device-age'),
        prolonged ? getComputedStyle(prolonged, '::after').backgroundColor : ''],
      expiry: [due?.getAttribute('data-hhr-device-expiry'), overdue?.getAttribute('data-hhr-device-expiry')],
      allergy: [allergyCard?.hasAttribute('data-hhr-allergy-card'), activeFlag ? getComputedStyle(activeFlag).color : ''],
      dailyFocus: [getComputedStyle(balanceInput).outlineStyle, getComputedStyle(balanceInput.closest('.MuiOutlinedInput-root')).borderTopColor],
    };
    balanceInput.blur();
    if (balanceToggle?.getAttribute('aria-expanded') === 'true') balanceToggle.click();
    return result;
  });
  assert.deepEqual(dec078, {
    prolonged: ['9 d', 'prolonged', 'rgb(251, 238, 221)'],
    expiry: ['due', 'overdue'],
    allergy: [true, 'rgb(198, 40, 40)'],
    dailyFocus: ['none', 'rgb(8, 107, 99)'],
  }, 'Dispositivos invasivos (IAAS), Alergias pobladas y foco único global en OutlinedInput (DEC-078): ' + JSON.stringify(dec078));
  // DEC-122: Eloísa's date columns (~103 px) are narrower than an installation date with its hour and its days tag. The
  // tag goes under its date, inside its own column, and no tag covers another («9 d» lay under «vence hoy», 08-12-2026).
  const deviceColumns = await page.evaluate(() => [...document.querySelectorAll('#invasiveDeviceEntrySection thead th')].slice(2, 4)
    .map(cell => { const {left, right} = cell.getBoundingClientRect(); return {left, right}; }));
  const deviceTags = {days:await afterBoxes(page, '#invasiveDeviceEntrySection tbody td:nth-child(3) [data-hhr-device-days]'),
    expiry:await afterBoxes(page, '#invasiveDeviceEntrySection tbody td:nth-child(4) [data-hhr-device-expiry]')};
  const meets = (one, other) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;
  const within = (tag, column) => tag.left >= column.left - 0.5 && tag.right <= column.right + 0.5;
  assert.ok(deviceTags.days.length === 2 && deviceTags.expiry.length === 2 && [...deviceTags.days, ...deviceTags.expiry].every(Boolean)
    && deviceTags.days.every(tag => within(tag, deviceColumns[0]) && deviceTags.expiry.every(other => !meets(tag, other)))
    && deviceTags.expiry.every(tag => within(tag, deviceColumns[1])),
    'En Dispositivos invasivos cada etiqueta queda en su columna, los días bajo su fecha si no caben a su lado, y ninguna tapa a otra (DEC-122): '
    + JSON.stringify({deviceColumns, deviceTags}));
  await page.screenshot({path:path.join(directory, '1440-ficha-de-cuidados.png')});
  // DEC-122: a direct text date must not turn the native table cell into a flex item.
  const directDate = await page.evaluate(async () => {
    const row = document.querySelector('#invasiveDeviceEntrySection tbody tr');
    const cell = row.cells[2];
    cell.textContent = cell.querySelector('span').textContent;
    row.cells[0].textContent = 'Sonda';
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [getComputedStyle(cell).display,cell.dataset.hhrDeviceDays,row.cells[3].hasAttribute('data-hhr-expiry-dash')];
  });
  assert.deepEqual(directDate,['table-cell','9 d',true]);
  await page.close();
  // The older shape of Fármacos, its card straight in its section, without the line of its validator.
  page = await open({nested:false});
  shown = await read(page);
  assert.ok(shown.roles['fixture-print'] === 'print' && shown.validator === null && shown.look.edges.length === 1 && alignedTableStarts(shown.look.tables),
    'Fármacos sin su segunda sección conserva su forma: ' + JSON.stringify([shown.roles['fixture-print'], shown.look.edges, shown.look.tables]));
  await page.close();
  // Validated: the line names who did it, in the ink of what is read.
  page = await open({validator:'Tomás Ejemplo 15-04-2026 08:40'});
  shown = await read(page);
  const value = await page.evaluate(() => getComputedStyle(document.querySelector('[data-hhr-reading="order-validator"] > :last-child')).color);
  assert.deepEqual([shown.validator.says, value, shown.validator.position], ['"Médico validador:" / ""', 'rgb(74, 74, 74)', 'static'],
    'Con un validador, la línea lo nombra debajo del título (DEC-050)');
  await page.close();

  // DEC-071: sin Reposo/Régimen, «Exámenes» y «Cirugía» quedan bajo «Sin datos» sin invadir Signos vitales;
  // y tanto Examen Físico Enfermera como Balance Hídrico poblado adoptan el estilo compacto limpio.
  page = await open({});
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-hhr-round="care"], [data-hhr-round="care-card"]')) el.remove();
    const examItem = document.createElement('div');
    examItem.className = 'MuiGrid-root MuiGrid-item MuiGrid-grid-xs-12';
    examItem.innerHTML =
      '<div class="MuiPaper-root MuiCard-root" id="fixture-nurse-exam">' +
        '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content">' +
          '<span class="MuiTypography-root MuiCardHeader-title">Examen Físico Enfermera</span></div></div>' +
        '<div class="MuiCardContent-root"><div class="MuiPaper-root"><div class="MuiTableContainer-root"><table>' +
          '<thead><tr><th>Detalle</th><th>Fecha realización</th><th>Acciones</th></tr></thead>' +
          '<tbody><tr><td><p>Examen fisico segmentario (cuidados)</p>' +
            '<p><strong>Examen general:</strong> Paciente sintético orientado y estable. <strong>Tórax:</strong> Expansión simétrica sin ruidos agregados. ' +
            '<strong>Abdomen:</strong> Blando, depresible e indoloro.</p></td>' +
            '<td>7 horas</td><td><div class="MuiStack-root" style="flex-direction:row">' +
              '<button class="MuiIconButton-root" aria-label="Responder"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/></svg></button>' +
              '<button class="MuiIconButton-root" aria-label="Historial"><svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="9"/></svg></button>' +
              '<button class="MuiIconButton-root" aria-label="Más opciones"><svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg></button>' +
            '</div></td></tr></tbody></table></div></div></div></div>';
    const balanceCard = document.getElementById('inputOutputHydricBalanceEntry');
    balanceCard.closest('.MuiGrid-item').before(examItem);
    const balanceBody = balanceCard.querySelector('.MuiCardContent-root');
    balanceBody.querySelector('p')?.remove();
    // Exercise segmented dates here. The empty state above covers the classic text inputs.
    for (const input of balanceBody.querySelectorAll('input.MuiOutlinedInput-input')) {
      const picker = input.parentElement;
      picker.parentElement.className = 'MuiFormControl-root MuiPickersTextField-root';
      picker.className = 'MuiPickersInputBase-root MuiPickersOutlinedInput-root';
      picker.style.display = 'flex';
      const parts = document.createElement('div');
      parts.className = 'MuiPickersSectionList-root MuiPickersInputBase-sectionsContainer';
      const [date, time] = input.value.split(' ');
      parts.innerHTML = '<span role="spinbutton">' + date + '</span><span class="MuiPickersInputBase-sectionAfter"> </span>' +
        '<span role="spinbutton">' + time + '</span>';
      input.replaceWith(parts);
    }
    const wrap = document.createElement('div');
    wrap.className = 'MuiPaper-root';
    wrap.innerHTML =
      '<div class="MuiTableContainer-root"><table>' +
        '<thead><tr><th>Fecha/hora registro</th><th>Item</th><th>Observaciones</th><th>Ingreso</th><th>Egreso</th><th>Funcionario</th><th>Acciones</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>02-12-2026 16:30:00</td><td>Diuresis</td><td>Registro sintético</td><td>0</td><td>-600</td><td>Profesional Ejemplo</td>' +
            '<td><button class="MuiIconButton-root" aria-label="Editar"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></td></tr>' +
          '<tr><td><div class="MuiStack-root"><p>28-12-2026</p><p>22:47:19</p></div></td><td>Diuresis</td><td>Segundo registro</td><td>0</td><td>-200</td><td>Profesional Ejemplo</td>' +
            '<td><button class="MuiIconButton-root" aria-label="Editar"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></td></tr>' +
          '<tr><td></td><td></td><td>Total Ingresos y egresos</td><td>0</td><td>-800</td><td>Balance Neto</td><td>-800</td></tr>' +
        '</tbody></table></div>';
    balanceBody.append(wrap);
  });
  await refresh(page);
  const nurse = page.locator('#fixture-nurse-exam');
  assert.ok(!await nurse.locator('table').isVisible());
  await nurse.locator('[data-hhr-fold-title]').click();
  assert.ok(await nurse.locator('table').isVisible());
  const dec071 = await page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; };
    const signs = box(document.querySelector('[data-hhr-round="vitals"]'));
    const examReq = box(document.querySelector('#diagnosisTestEntrySection').closest('[data-hhr-round="empty-request"]'));
    const surgReq = box(document.querySelector('#operationTheaterRequestEntrySection').closest('[data-hhr-round="empty-request"]'));
    const nurseExam = document.getElementById('fixture-nurse-exam');
    const examHead = nurseExam.querySelector('thead th');
    const examActTh = nurseExam.querySelector('thead th:last-child');
    const balance = document.getElementById('inputOutputHydricBalanceEntrySection');
    const balHead = balance.querySelector('thead th');
    const balTotal = balance.querySelector('tr[data-hhr-balance-total]');
    const balNet = balance.querySelector('td[data-hhr-balance-net]');
    return {
      holdsCare: document.querySelector('[data-hhr-round="frame"]')?.getAttribute('data-hhr-round-holds')?.includes('care') ?? false,
      signs, examReq, surgReq,
      examMark: nurseExam.dataset.hhrReading,
      examHeadBg: getComputedStyle(examHead).backgroundColor,
      examHeadHeight: Math.round(examHead.getBoundingClientRect().height),
      examHeadPadLeft: Math.round(parseFloat(getComputedStyle(examHead).paddingLeft)),
      examActionsFont: getComputedStyle(examActTh).fontSize,
      balanceBleed: balance.querySelector('.MuiCardContent-root')?.getAttribute('data-hhr-round-bleed'),
      balanceHeadBg: getComputedStyle(balHead).backgroundColor,
      balanceHeadHeight: Math.round(balHead.getBoundingClientRect().height),
      balanceItemHeadAlign: getComputedStyle(balance.querySelector('thead th:nth-child(2)')).textAlign,
      balanceTotalBg: balTotal ? getComputedStyle(balTotal).backgroundColor : '',
      balanceNetColor: balNet ? getComputedStyle(balNet).color : '',
      balanceNetAlign: balNet ? getComputedStyle(balNet).textAlign : '',
      balanceStamps: [...balance.querySelectorAll('tbody td[data-hhr-balance-stamp]')].map(td => ({
        attr: td.getAttribute('data-hhr-balance-stamp'),
        cellFont: getComputedStyle(td).fontSize,
        afterContent: getComputedStyle(td, '::after').content,
        afterFont: getComputedStyle(td, '::after').fontSize,
        height: Math.round(td.getBoundingClientRect().height),
      })),
    };
  });
  assert.ok(!dec071.holdsCare && dec071.examReq.left >= dec071.signs.right - 1 && dec071.surgReq.left >= dec071.signs.right - 1,
    'Sin Reposo ni Régimen, «Exámenes» y «Cirugía» quedan bajo «Sin datos» sin superponerse a Signos vitales (DEC-071): ' +
    JSON.stringify({ holdsCare: dec071.holdsCare, signs: dec071.signs, examReq: dec071.examReq, surgReq: dec071.surgReq }));
  assert.ok(dec071.examMark === 'physical-exam' && dec071.examHeadBg === 'rgb(237, 243, 240)' &&
    dec071.examHeadHeight <= 30 && dec071.examHeadPadLeft >= 60 && dec071.examActionsFont === '0px',
    'Examen Físico Enfermera adopta encabezado, eje de lectura y tabla compactos de la extensión (DEC-071): ' + JSON.stringify(dec071));
  assert.ok(dec071.balanceBleed === 'table' && dec071.balanceHeadBg === 'rgb(237, 243, 240)' &&
    dec071.balanceHeadHeight <= 30 && dec071.balanceItemHeadAlign === 'start' && dec071.balanceTotalBg === 'rgb(242, 246, 244)' &&
    dec071.balanceNetColor === 'rgb(40, 95, 89)' && (dec071.balanceNetAlign === 'right' || dec071.balanceNetAlign === 'end'),
    'Balance Hídrico con registros adopta tabla full-bleed minimalista con fila de totales limpia (DEC-071): ' + JSON.stringify(dec071));
  assert.ok(dec071.balanceStamps.length === 2 &&
    dec071.balanceStamps[0].attr === '02-12-2026 16:30' &&
    dec071.balanceStamps[1].attr === '28-12-2026 22:47' &&
    dec071.balanceStamps[0].height === dec071.balanceStamps[1].height &&
    dec071.balanceStamps.every(s => s.cellFont === '0px' && s.afterFont === '12px' && s.afterContent.includes(s.attr) && s.height <= 40),
    'Balance Hídrico omite segundos y mantiene fecha y hora en una línea compacta (DEC-184): ' + JSON.stringify(dec071.balanceStamps));
  await page.locator('[data-hhr-round="vitals"]').scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(directory, '1440-signos-sin-solapamiento.png')});
  await page.locator('#fixture-nurse-exam').scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(directory, '1440-examen-fisico-y-balance.png')});
  // Same React card, now showing the medical exam with its two free-text rows.
  await nurse.evaluate(card => {
    card.querySelector('.MuiCardHeader-title').textContent = 'Exámenes Físicos';
    card.querySelector('tbody').innerHTML = ['segmentario','general:'].map(kind =>
      '<tr><td><div class="MuiStack-root"><p class="MuiTypography-root">Examen físico ' + kind + '</p>' +
      '<p class="MuiTypography-root"><strong>Observaciones:</strong> Texto de simulación. <b>Detalle:</b> Otro dato.</p></div></td>' +
      '<td>1 día</td><td><button>Acciones</button></td></tr>').join('');
  });
  await refresh(page);
  const medicalTitle = nurse.locator('[data-hhr-fold-title]');
  assert.equal(await medicalTitle.getAttribute('aria-expanded'), 'false');
  await medicalTitle.click();
  await refresh(page);
  assert.equal(await nurse.locator('tbody button:visible').count(), 2);
  assert.equal(await nurse.locator('tbody b:visible').count(), 2);
  assert.equal(await nurse.locator('tbody strong:visible').count(), 0);
  const lines = await nurse.locator('tbody tr').evaluateAll(rows => rows.map(row => {
    const [name, text] = row.querySelectorAll('p');
    return [getComputedStyle(name).fontWeight, getComputedStyle(text).fontSize, getComputedStyle(text).fontWeight,
      Math.abs(name.getBoundingClientRect().top - text.getBoundingClientRect().top) < 2,
      name.textContent.endsWith(':') ? getComputedStyle(name, '::after').content === 'none' : getComputedStyle(name, '::after').content === '":"'];
  }));
  assert.deepEqual(lines, Array(2).fill(['600','13px','400',true,true]));
  await nurse.screenshot({path:path.join(directory, '1440-examen-medico.png')});
  await medicalTitle.press('Space');
  assert.ok(!await nurse.locator('table').isVisible());
  for (const width of [1440, 680]) {
    await page.setViewportSize({ width, height:900 });
    await settle(page);
    const filters = await page.locator('#inputOutputHydricBalanceEntry .balance').evaluate(bar => {
      const box = el => el.getBoundingClientRect();
      const fields = [...bar.children].map(box);
      const dates = [...bar.querySelectorAll('.MuiPickersInputBase-sectionsContainer')];
      return {
        height:box(bar).height, span:fields.at(-1).right - fields[0].left,
        aligned:fields.slice(2).every(r => r.top === fields[2].top),
        inside:fields.every(r => r.height === 24 && r.left >= box(bar).left && r.right <= box(bar).right + 1),
        complete:dates.length === 2 && dates.every(el => {
          const calendar = box(el.parentElement.querySelector('button'));
          return box(el.lastElementChild).right <= calendar.left && calendar.width >= 24 && calendar.height >= 24;
        }),
      };
    });
    assert.ok(filters.aligned && filters.inside && filters.complete &&
      (width === 1440 ? filters.height <= 38 && filters.span <= 630 : filters.height <= 60),
      'DEC-162 · Balance con las dos fechas y sus calendarios en la misma línea a ' + width + ' px. ' + JSON.stringify(filters));
  }
  await page.close();
}

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-summary.mjs <ref|WORKTREE> <directorio>');
const assets = await fichaAssets(revision);
await mkdir(directory, {recursive:true});
const browser = await chromium.launch();
try {
  // Each window is checked with the text of this machine and with a wider family, as on another platform.
  for (const [width, height] of [[1280,800],[1440,900]]) for (const sans of ['', wideSans]) {
    const page = await browser.newPage({viewport:{width,height}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(summaryPage());
    await settle(page);
    const native = await read(page);
    // First with the view off: what the page measures with the extension and without its compact view.
    await mountFicha(page, assets, {sans, theme:'off'});
    await refresh(page);
    const off = await read(page);
    await theme(page, 'compact');
    const measured = await read(page);
    const visible = measured.medication.rows.filter(row => row.bottom <= height).length;
    console.info('Resumen sintético', assets.version, width, sans ? 'con letra ancha' : '', JSON.stringify({
      diagnostico:Math.round(measured.diagnosis.card.top), farmacos:Math.round(measured.medication.card.top), filasVisibles:visible,
      filasDeUnaLinea:measured.medication.rows.filter(row => row.height <= 32).length, finDeFarmacos:Math.round(measured.medication.card.bottom)}),
      'sin extensión', JSON.stringify({diagnostico:Math.round(native.diagnosis.card.top), farmacos:Math.round(native.medication.card.top)}));
    if (!sans) {
      await page.screenshot({path:path.join(directory, width + '-resumen.png')});
      await page.screenshot({path:path.join(directory, width + '-resumen-completo.png'), fullPage:true});
    }
    if (revision === 'WORKTREE') { await verifySummary(page, width, native, off, sans); await verifyQuietLines(page, width); }
    if (revision === 'WORKTREE' && !sans) { await assertQuality(page, `Resumen ${width}`, assert); await assertPalette(page, `Resumen ${width}`, assert); await assertFigures(page, `Resumen ${width}`, assert); }
    if (!sans && width === 1440) {
      // Last, as it scrolls the page: a folded card, its title, how many it holds and its arrow (DEC-015, DEC-128).
      const card = page.locator('#freeIndicationEntrySection'), title = card.locator('.MuiCardHeader-title');
      await title.click();
      await card.locator('xpath=self::*[@data-hhr-folded]').waitFor();
      await card.screenshot({path:path.join(directory, '1440-tarjeta-plegada.png'), animations:'disabled'});
      await title.click();
    }
    if (errors.length) throw Error(errors.join('\n'));
    await page.close();
  }
  if (revision === 'WORKTREE') {
    await verifyShapes(browser, assets, directory);
    await checkVitalHistory(browser, assets, directory);
  }
  // A narrow window, as a small notebook or a tablet at the bedside: the summary keeps Eloísa's order, with no
  // sideways scroll, and reads and is pressed as on the desk.
  if (revision === 'WORKTREE') {
    const page = await browser.newPage({viewport:{width:1024, height:768}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    await page.setContent(summaryPage());
    await settle(page);
    await mountFicha(page, assets, {});
    await refresh(page);
    const narrow = await page.evaluate(() => ({page:document.documentElement.scrollWidth, window:innerWidth, top:Math.round(document.scrollingElement.scrollTop),
      cards:[...document.querySelectorAll('main .MuiCard-root')].filter(card => card.getClientRects().length).every(card => card.getBoundingClientRect().right <= innerWidth + 1),
      proxy:[...document.querySelectorAll('[data-hhr-round-proxy]')].filter(el => el.getClientRects().length).length}));
    assert.ok(narrow.page <= narrow.window + 1 && narrow.cards && narrow.proxy === 0, 'A 1024 px el resumen no se desborda a lo ancho: ' + JSON.stringify(narrow));
    assert.equal(narrow.top, 0, 'A 1024 px el resumen se abre arriba aunque Eloísa dé el foco al campo de alertas');
    // One column read in the order of the desk (asked 27-11-2026): each block takes the line.
    const column = await page.evaluate(() => {
      const frame = document.querySelector('[data-hhr-round="frame"]'), box = el => el.getBoundingClientRect();
      const of = role => frame.querySelector(':scope > [data-hhr-round="' + role + '"]');
      const order = ['diagnosis', 'note', 'handoff', 'alerts', 'vitals', 'care'].map(role => [role, of(role) && Math.round(box(of(role)).top)]);
      const width = Math.round(box(frame).width);
      return {order, full:['diagnosis', 'note', 'handoff', 'alerts', 'vitals', 'care'].every(role => of(role) && Math.abs(box(of(role)).width - width) <= 2),
        titles:[...new Set(['#diagnosisEntry', '#evolution', '#vitalSignsEntry', '#medicationEntry'].map(id => getComputedStyle(document.querySelector(id + ' .MuiCardHeader-title')).fontSize))]};
    });
    assert.ok(column.order.every(([, top], at) => top !== null && (!at || top > column.order[at - 1][1])) && column.full,
      'A 1024 px el resumen es una columna en el orden del escritorio: ' + JSON.stringify(column));
    assert.deepEqual(column.titles, ['15px'], 'y sus tarjetas se titulan como en el escritorio: ' + column.titles);
    await assertQuality(page, 'Resumen a 1024 px', assert);
    await page.screenshot({path:path.join(directory, '1024-resumen.png')});
    await page.close();
  }
} finally {
  await browser.close();
}
