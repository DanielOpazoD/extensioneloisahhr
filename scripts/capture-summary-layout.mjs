import assert from 'node:assert/strict';
import { settle } from './ficha-capture-harness.mjs';
import { typeScale } from './visual-quality.mjs';
import { summaryAlerts, summaryDiagnoses, summaryFree, summaryMedications } from './summary-visual-fixture.mjs';
import { alignedTableStarts, read, refresh, theme } from './capture-summary-reading.mjs';

// What the compact summary promises on the shapes Eloísa draws, checked on the page itself.
export async function verifySummary(page, width, native, off, sans) {
  const shown = await read(page);
  const near = (a, b, slack = 2) => Math.abs(a - b) <= slack;
  assert.equal(shown.pageWidth, width, 'El resumen cabe en la ventana');
  // Eloísa focuses the empty alert field while the page loads, and the page follows it far down its own layout.
  assert.equal(shown.scroll, 0, 'El resumen se abre arriba aunque Eloísa dé el foco al campo de alertas');
  assert.ok(shown.columns, 'La ronda ocupa sus dos columnas');
  const hiddenRail = page.locator('[data-hhr-ficha-section-slot="round"] > [data-hhr-ficha-sections]');
  if (await hiddenRail.count()) {
    assert.equal(await hiddenRail.isVisible(), false);
    assert.equal(await hiddenRail.evaluate(row => row.style.getPropertyValue('--hhr-section-width')), '');
  }
  assert.deepEqual(shown.roles, {estimatedDischargeSection:'note', shiftChangeEntrySection:'handoff', vitalSignsEntry:'vitals', rest:'care', alertEntrySection:'alerts',
    diagnosisEntrySection:'diagnosis', medicationEntrySection:'peer', 'fixture-print':'print'});

  // The edges of the page: the round, every card and the section links keep the same margin on both sides.
  const {look} = shown;
  // The steps of the view: the space between two blocks and the reading edge inside a card.
  const gap0 = 12, inset = 16;
  assert.equal(look.rail[0], look.rail[1], 'La columna de la ficha deja el mismo margen a cada lado: ' + look.rail);
  assert.ok(look.rail[0] >= 32, 'El margen nunca es menor que el de Eloísa: ' + look.rail[0]);
  assert.equal(look.tabEdge, 0, 'Las pestañas empiezan donde empiezan los títulos de las tarjetas');
  assert.ok(look.lefts[0] === look.rail[0] && look.rights[0] === look.rail[1], `Las tarjetas empiezan y terminan en los bordes de esa columna: ${look.lefts[0]}/${look.rights[0]} frente a ${look.rail}`);
  // Standard headings, with a smaller title for the handoff (DEC-165).
  assert.ok(look.gaps.length >= 3 && look.gaps.every(gap => gap === gap0), `Los bloques bajo la ronda se separan siempre ${gap0} px: ` + look.gaps);
  assert.deepEqual(look.edges, [look.rail.join('/')], 'Cada tarjeta bajo la ronda, Fármacos en su segunda sección incluida, termina en los bordes de la columna: ' + look.edges);
  // The wide pass swaps only the view's family, to measure another platform: there two are expected.
  if (!sans) assert.equal(look.families.length, 1, 'Una sola tipografía en toda la ficha: ' + look.families);
  assert.deepEqual(look.weights, ['400', '600'], 'Dos pesos de letra');
  // The tag (11 px) joins the scale since a value of Régimen reads as the other tags (27-11-2026).
  assert.ok(look.sizes.every(size => [11, 12, 13, 15, 16].includes(size)), 'Los tamaños de letra de la vista: ' + look.sizes);
  assert.ok(look.daySizes.every(size => size === '10px'), 'Solo la fecha de Evolución clínica usa 10 px (DEC-167)');
  assert.deepEqual(look.titles, ['15px 600'], 'Todas las tarjetas salvo la entrega de turno comparten título de 15 px');
  assert.deepEqual(look.surfaces, ['8px none'], 'Diagnóstico y las tarjetas bajo la ronda tienen la misma superficie');
  assert.ok(alignedTableStarts(look.tables), 'Las tablas comparten el eje de lectura de Fármacos (DEC-034): ' + JSON.stringify(look.tables));
  // Under «Sin datos» a section is its name alone: the state is said once by its group.
  void look.empty;
  assert.deepEqual(look.inks, ['rgb(33, 33, 33)', 'rgb(74, 74, 74)', 'rgb(102, 102, 102)'], 'El texto usa las tintas neutras de Eloísa');
  void look.emptyEdges;
  // The owner asked for an icon in place of the switch and its words, wherever a section shows what is suspended.
  assert.ok(look.filter.afterMessage && look.filter.oneLine && look.filter.gap >= 4 && look.filter.gap <= 16 && look.filter.box.join() === '20,20' && look.filter.head.join() === '26,26' &&
    look.filter.icon && look.filter.words <= 1 && /^Mostrar Suspendidos$/i.test(look.filter.name) && look.filter.hint === look.filter.name,
    '«Mostrar suspendidos» es un icono tras el estado de su sección, con sus palabras como nombre y como ayuda: ' + JSON.stringify(look.filter));
  assert.equal(look.filter.freeEnd, inset, 'Un filtro que cierra la cabecera termina en el borde de lectura');
  assert.ok(look.diagnosisTop <= 10, 'El nombre de Diagnóstico queda arriba: ' + look.diagnosisTop);
  // Like a word: after the last word of the name, or, when that line is full, at the start of the next one. Never in a column of its own.
  const {marker} = look;
  assert.ok(marker.lines === 2 && ((marker.onLast && marker.gap >= 4 && marker.gap <= 10) || (marker.below && marker.start >= 0 && marker.start <= 10)),
    'La etiqueta sigue al nombre como una palabra: ' + JSON.stringify(marker));

  const {validator, alertForm, free, balance, lines} = shown;
  assert.ok(validator?.mark === 'order-validator' && validator.position === 'absolute' && near(validator.gap, 8, 1) && validator.centers <= 1,
    'El estado pendiente acompaña al botón Validar tratamiento (DEC-050): ' + JSON.stringify(validator));
  // Waiting for its validation it is a state that asks for attention: the warm tag of the states (owner, 29-11-2026).
  assert.deepEqual([validator.says, validator.size, validator.colour], ['"Tratamiento sin validar" / "Tratamiento sin validar"', '11px', 'rgb(122, 69, 16)'],
    'Sin validar, la línea lo dice como la etiqueta cálida de un estado que pide atención, y también al lector de pantalla');
  // Its words are drawn, not an empty tag: Eloísa's own words before it are at size 0 (seen 29-11-2026).
  const unvalidated = await page.evaluate(() => Math.round(document.querySelector('[data-hhr-reading="order-validator"] > .MuiTypography-root').getBoundingClientRect().width));
  assert.ok(unvalidated >= 100, 'La etiqueta «Tratamiento sin validar» se lee entera: ' + unvalidated);
  // Eloísa gives the empty alert field the focus when the summary opens. The form still folds, and the next key does not go into an alert.
  assert.deepEqual(alertForm, {folded:true, shown:false, focused:false, opener:true}, 'El formulario de alertas se pliega aunque Eloísa le dé el foco: ' + JSON.stringify(alertForm));
  assert.ok(free.disclosures === 0 && free.last.startsWith(summaryFree.at(-1)[0]) && free.widths[0] === Math.max(...free.widths),
    'Una indicación libre se lee entera, en la columna más ancha (DEC-004): ' + JSON.stringify(free));
  // Without records its filter for another period waits behind an icon, after «Sin registros». The icon opens it.
  // A tool of a card heading: 28 px with its icon of 16 (one set of icons, owner 29-11-2026).
  assert.ok(balance.fold?.shown && balance.fold.expanded === 'false' && balance.fold.name === 'Filtrar otro periodo' && balance.fold.icon && balance.fold.controls &&
    balance.fold.afterState && balance.fold.size.every(side => side === 28) && !balance.filter && balance.calendars === 0,
    'Balance Hídrico sin registros guarda su filtro tras un icono: ' + JSON.stringify(balance));
  await page.click('[data-hhr-balance-filter]');
  await page.waitForFunction(() => document.querySelector('[data-hhr-balance-filter]')?.getAttribute('aria-expanded') === 'true');
  const opened = (await read(page)).balance;
  assert.ok(opened.fold.shown && opened.fold.expanded === 'true', 'El icono queda junto al filtro abierto: ' + JSON.stringify(opened.fold));
  assert.equal(await page.evaluate(() => document.activeElement?.closest('#inputOutputHydricBalanceEntry .MuiCardContent-root > .MuiStack-root') !== null), true, 'Abierto, el foco pasa al filtro');
  Object.assign(balance, opened);
  assert.ok(balance.height <= native.balance.height - 40 && balance.controls.length === 5 && balance.controls.every(height => height === 24) && balance.filter && balance.calendars === 2 && balance.edge === inset,
    `Balance hídrico filtra en una línea de 24 px (DEC-162), con sus campos, su calendario y «Filtrar»: ${native.balance.height} → ${balance.height}, ${balance.controls}`);
  for (const id of ['adverseEventEntry', 'obstetricGynecologicalExaminationEntry']) {
    const line = lines[id];
    // In half of half the line a long name with a wide letter may take two lines.
    assert.ok(line.mark === 'status-card' && line.height <= 44 && line.title === look.statusTitle, `Una sección sin permiso es una línea breve, como RAM: ${id} ${JSON.stringify(line)}`);
  }
  // The owner asked for the summary without the line of section links, and for the daily row not to be a line of it.
  // The reports trigger sits between the last native tab and Centro HHR.
  const {group, dock} = look;
  assert.ok(!dock.links && dock.slot === 0, 'La línea de enlaces de sección no se muestra ni deja su hueco: ' + JSON.stringify([dock.links, dock.slot]));
  assert.ok(dock.line === 'closed' && dock.hidden && dock.onTabs && dock.afterTabs >= 2 && dock.beforeBar >= 8 && dock.reachable,
    'Informes del día queda después de Alta y antes de Centro HHR (DEC-059): ' + JSON.stringify(dock));
  // Names, as the owner asked: a first name and a first surname for every professional, and the diagnosis without its hour.
  // Eloísa's own text, with the whole name, stays in the page.
  const naming = await page.evaluate(() => {
    const label = selector => document.querySelector(selector)?.getAttribute('data-hhr-update-label'), shown = el => getComputedStyle(el, '::after').content;
    const alert = document.querySelector('#alertEntries [data-hhr-author]'), asked = document.querySelector('#medicationEntrySection td[data-hhr-reading="order-requester"] [data-hhr-author]');
    const heading = document.querySelector('#medicationEntrySection th[data-hhr-reading="order-indication"] > *');
    return {diagnosis:label('#diagnosisEntry .MuiCardHeader-subheader'), note:label('#evolution .MuiCardHeader-subheader'), diet:label('#nutritionOrder .MuiCardHeader-subheader'),
      native:document.querySelector('#diagnosisEntry .MuiCardHeader-subheader').textContent, alert:[alert?.textContent, shown(alert), getComputedStyle(alert).fontSize],
      asked:[asked?.textContent.trim(), shown(asked)], heading:[heading?.textContent.trim(), shown(heading), getComputedStyle(heading).fontSize]};
  });
  assert.deepEqual([naming.diagnosis, naming.note, naming.diet], ['Tomás Ejemplo', '15-04-2026 · 09:12 · Tomás Ejemplo', '15-04-2026 · 10:45 · Tomás Ejemplo'],
    'Cada firma dice un nombre y un apellido, y la de diagnóstico deja la fecha en la tabla');
  assert.match(naming.native, /09:05:10, Médico Tomás {2}Ejemplo Prueba$/, 'La firma de Eloísa sigue entera en la página');
  assert.deepEqual([naming.alert, naming.asked], [['Enfermera(o) Elena  Ejemplo Prueba', '"Elena Ejemplo" / ""', '0px'], ['Tomás Ejemplo Prueba', '"Tomás Ejemplo" / ""']],
    'Quien escribió una alerta y quien pidió un fármaco se leen con un nombre y un apellido, sin el cargo (pedido el 27-11-2026)');
  assert.deepEqual(naming.heading, ['Indication', '"Indicación" / ""', '0px'], 'La columna «Indication» de Eloísa se lee «Indicación»');
  // Balance Hídrico without records: one line, with its filter whole and two words for its state.
  const idle = await page.evaluate(() => { const card = document.querySelector('#inputOutputHydricBalanceEntry'), box = el => el.getBoundingClientRect(), state = card.querySelector('[data-hhr-balance="empty"]');
    const fields = [...card.querySelectorAll('.MuiCardContent-root input:not(.MuiSelect-nativeInput), .MuiSelect-select')].filter(el => el.getClientRects().length);
    return {height:Math.round(box(card).height), says:getComputedStyle(state, '::after').content, native:state.textContent, tops:new Set([...card.querySelectorAll('.MuiCardHeader-title, .MuiCardContent-root button, .MuiSwitch-root')].map(el => Math.round((box(el).top + box(el).bottom) / 2 / 6))).size,
      whole:fields.filter(el => el.matches('input')).every(el => el.scrollWidth <= el.clientWidth + 1), count:fields.length, inside:[...card.querySelectorAll('*')].every(el => !el.getClientRects().length || box(el).bottom <= box(card).bottom + 1)}; });
  // In the narrower window its switch takes a second line.
  assert.ok(idle.height <= (width >= 1440 ? 48 : 84) && idle.says === '"Sin registros" / ""' && /^No se presentan registros de balance hídrico/.test(idle.native) && idle.tops <= 2 && idle.count === 4 && idle.inside,
    'Balance Hídrico sin registros es una línea, con su filtro y «Sin registros»: ' + JSON.stringify(idle));
  assert.ok(idle.whole, 'Cada fecha de su filtro se lee entera');
  // Every section without records is read under «Sin datos»: the owner asked for no control that folds or unfolds them.
  const grouped = await page.evaluate(() => ({toggle:document.querySelectorAll('.hhr-ficha-empty-toggle, [data-hhr-ficha-folded]').length,
    shown:['#physicalExaminationEntry', '#encounterFormEntry', '#noPharmaEntrySection', '#referralRequestEntrySection'].map(id => Boolean(document.querySelector(id)?.closest('[data-hhr-round-tile]')?.getClientRects().length)),
    // Two tiles of a row read on one line, whatever kind of empty section each is.
    rows:(tiles => tiles.every(([top, title], at) => at % 2 === 0 || tiles[at - 1][2] === 'whole' || tiles[at][2] !== 'end' || (top === tiles[at - 1][0] && title === tiles[at - 1][1])))(
      [...document.querySelectorAll('[data-hhr-round-tile]')].map(tile => [Math.round(tile.getBoundingClientRect().top), Math.round((tile.querySelector('.MuiCardHeader-title,[data-hhr-reading="empty-section-title"]') || tile).getBoundingClientRect().top), tile.getAttribute('data-hhr-round-tile')]))}));
  assert.ok(grouped.toggle === 0 && grouped.shown.every(Boolean), 'Toda sección vacía se lee bajo «Sin datos», sin botón que la pliegue: ' + JSON.stringify(grouped));
  // Eloísa gives the field 180 px: «Imprimir» was drawn over the date. Each control follows the one before.
  assert.equal(dock.lead, '1', 'El menú libera la fila del informe diario');
  // What has no records, or cannot be seen, closes the summary together: a heading and a short line for each section.
  // The owner asked for «Sin datos» in as few lines as can hold it: one group per state, its state said once,
  // then the names of its sections one after the other, wrapping under the first name.
  assert.ok(group.count === 10 && group.inside && group.rows <= 4 && group.heights.every(height => height <= 24) && group.top >= shown.signs.top && group.left >= shown.signs.right - 1,
    'Las secciones sin datos se leen junto a Signos, en pocas líneas: ' + JSON.stringify(group));
  assert.deepEqual([group.heading, group.headingSize, group.surfaces], ['"Sin datos"', '12px', ['rgba(0, 0, 0, 0)']], 'El grupo tiene su rótulo y no dibuja una tarjeta por sección');
  assert.deepEqual(group.leads.map(([state]) => state), ['none', 'denied'], 'Un grupo sin registros y otro sin permiso, en ese orden: ' + JSON.stringify(group.leads));
  assert.deepEqual(group.says.filter(state => state !== 'none'), ['"Sin registros" / ""', '"Sin permiso" / ""'], 'Cada grupo dice su estado una vez: ' + group.says);
  const leadNames = group.names.filter((left, at) => at === 0 || at === group.names.length - 2);
  assert.ok(group.wraps.every(left => Math.abs(left - leadNames[0]) <= 1) && Math.abs(leadNames[0] - leadNames[1]) <= 1,
    'Los nombres de cada grupo empiezan en una misma columna, también al saltar de línea: ' + JSON.stringify([leadNames, group.wraps]));
  // Its sentence is three text nodes. Read whole, it is an empty request like Exámenes, beside it on the last line of the round.
  assert.deepEqual([lines.operationTheaterRequestEntry.mark, lines.operationTheaterRequestEntry.round], ['status-card', 'empty-request'], 'Cirugía sin solicitudes acompaña a Exámenes');

  // The round: the note with the handoff and the alerts beside it, all three ending on one line; then the signs across the page.
  assert.ok(near(shown.handoff.left, shown.alerts.left) && near(shown.alerts.top, shown.handoff.bottom) && shown.handoff.left >= shown.note.right - 1, 'Alertas sigue a la entrega de turno');
  // From 1360 px the handoff and the alerts take five twelfths of the line; narrower, four.
  const lined = await page.evaluate(() => {
    const at = el => el && el.getBoundingClientRect();
    const starts = [...new Set([...document.querySelectorAll('td[data-hhr-reading="order-requester"]')].map(td => td.closest('table'))
      .map(table => Math.round(at(table.querySelector('td[data-hhr-reading="order-requester"]')).left)))];
    // «+ Agregar» in the top right corner of the handoff and of the alerts, one small button on each title line (owner, 29-11-2026).
    const corner = id => { const card = document.querySelector(id + ' > .MuiCard-root'), add = card?.querySelector('[data-hhr-entry-open]'),
      title = card?.querySelector('.MuiCardHeader-title');
      return add && [Math.round(at(card).right - at(add).right), Math.round(Math.abs((at(title).top + at(title).bottom) / 2 - (at(add).top + at(add).bottom) / 2)),
        Math.round(at(add).height), getComputedStyle(add, '::after').content]; };
    // Where the indication of each table starts to be read: the content box of its first heading, or of the one after «Tiempo».
    const indication = id => { const th = [...(document.querySelector('#' + id + ' table')?.tHead?.rows[0]?.cells || [])].find(cell => /^indicaci[oó]n|^indication/i.test(cell.textContent.trim()));
      return th ? Math.round(th.getBoundingClientRect().left + parseFloat(getComputedStyle(th).paddingLeft)) : null; };
    const indications = ['medicationEntrySection', 'freeIndicationEntrySection'].map(indication);
    const alerts = document.querySelector('#alertEntrySection');
    return {starts, indications, corners:['#shiftChangeEntrySection', '#alertEntrySection'].map(corner),
      whole:alerts.textContent.includes('con su pauta de seguimiento completa.'),
      disclosures:[...alerts.querySelectorAll('button')].filter(button => /leer (más|menos)/i.test(button.textContent) && button.getClientRects().length).length};
  });
  assert.ok(lined.whole && lined.disclosures === 0, 'Una alerta se lee entera, sin «Ver más» ni flecha (DEC-001): ' + JSON.stringify(lined));
  assert.ok(lined.indications.every(Number.isFinite) && Math.abs(lined.indications[0] - lined.indications[1]) <= 2, 'La indicación de Indicaciones libres empieza donde la de Fármacos: ' + lined.indications);
  assert.equal(lined.starts.length, 1, '«Solicitante» empieza en el mismo lugar en Fármacos e Indicaciones libres: ' + lined.starts);
  assert.ok(lined.corners.every(corner => corner && corner[1] <= 1 && corner[2] === 32 && corner[3] === '"Agregar" / ""') &&
    lined.corners[0][0] === lined.corners[1][0], '«+ Agregar» en la esquina superior derecha de ambas tarjetas, igual y pequeño (DEC-018): ' + JSON.stringify(lined.corners));
  const share = shown.handoff.width / (shown.handoff.width + shown.note.width);
  assert.ok(Math.abs(share - (page.viewportSize().width >= 1360 ? 5 / 12 : 4 / 12)) < .02, 'La entrega de turno y Alertas tienen su ancho: ' + share.toFixed(3));
  assert.ok(near(shown.note.top, shown.handoff.top) && near(shown.alerts.bottom, shown.note.bottom, 1), `La nota y las tarjetas a su lado empiezan y terminan en la misma línea: ${shown.note.bottom} y ${shown.alerts.bottom}`);
  // A brief note keeps the height of the handoff and the alerts beside it (owner, 29-11-2026): one lower edge for the block.
  const brief = await page.evaluate(async () => {
    // As a nurse writes it, short and without Eloísa's «Leer más» (read on the page 29-11-2026).
    const block = document.querySelector('#evolution .MuiCardContent-root');
    const kept = [...block.childNodes], brief = Object.assign(document.createElement('p'), {className:'MuiTypography-root MuiTypography-body2', textContent:'Nota breve de prueba.'});
    block.replaceChildren(brief);
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => setTimeout(resolve, 300));
    const bottom = selector => Math.round(document.querySelector(selector).getBoundingClientRect().bottom);
    const edges = [bottom('#evolution'), bottom('[data-hhr-round="alerts"]')];
    block.replaceChildren(...kept);
    document.dispatchEvent(new Event('fixture-refresh'));
    return edges;
  });
  await settle(page);
  assert.ok(Math.abs(brief[0] - brief[1]) <= 1, 'Una nota breve termina donde terminan la entrega de turno y Alertas: ' + JSON.stringify(brief));
  assert.ok(shown.alertList.overflow === 'auto' && shown.alertList.scroll <= shown.alertList.height + 1, 'Tres alertas caben en su lista sin desplazarla: ' + JSON.stringify(shown.alertList));
  // Alertas reads like the rest of the summary: a row is its text in the ink and weight of what is read, with who
  // wrote it and when in the ink of what situates, and no rule of its own. One mark beside the title flags the card.
  const alertLook = await page.evaluate(() => { const card = document.querySelector('#alertEntries'), look = (el, pseudo) => getComputedStyle(el, pseudo);
    const rows = [...card.querySelectorAll('.alerts-list > .alert-row')], toggle = card.querySelector('[data-hhr-resuscitation-toggle]');
    const flag = () => [look(toggle).backgroundColor, look(toggle).boxShadow === 'none', look(toggle.querySelector('.MuiFormControlLabel-label')).fontWeight, Math.round(toggle.getBoundingClientRect().left), Math.round(toggle.getBoundingClientRect().width),
      look(toggle.querySelector('.MuiFormControlLabel-label')).color];
    const idle = flag();
    toggle.querySelector('input').click();
    const on = flag();
    toggle.querySelector('input').click();
    return {rows:rows.map(row => { const message = row.querySelector(':scope > .MuiStack-root > div > .MuiTypography-body2'), author = row.querySelector('[data-hhr-author]'), time = row.querySelector('.MuiTypography-caption');
        // A name already short is read as Eloísa writes it; a longer one, by its short form.
        const signed = author || row.querySelector(':scope > .MuiStack-root > p');
        return [look(row).borderInlineStartWidth, look(message).fontWeight, look(message).color, author ? look(author, '::after').color : look(signed).color, look(time).color].join(' | '); }),
      heights:rows.map(row => Math.round(row.getBoundingClientRect().height)), mark:[look(card.querySelector('.MuiCardHeader-title'), '::before').backgroundColor, look(card.querySelector('.MuiCardHeader-title'), '::before').width], idle, on}; });
  assert.deepEqual([...new Set(alertLook.rows)], ['0px | 400 | rgb(33, 33, 33) | rgb(102, 102, 102) | rgb(102, 102, 102)'], 'Una alerta se lee como una fila del resumen, sin su propia regla: ' + JSON.stringify(alertLook.rows));
  // A short alert is one row; the long one, read whole, adds its second line and no more.
  assert.ok(alertLook.heights.every((height, at) => height <= (summaryAlerts[at]?.[1].length > 60 ? 84 : 64)) && alertLook.mark.join() === 'rgb(181, 121, 63),7px', 'y la tarjeta lleva una sola marca, junto a su título: ' + JSON.stringify([alertLook.heights, alertLook.mark]));
  // Marked, it has no box of its own: its name takes the alarm ink and the weight of a title (27-11-2026).
  assert.ok(alertLook.idle[0] === 'rgba(0, 0, 0, 0)' && alertLook.idle[1] && alertLook.idle[2] === '400' && alertLook.on[0] === 'rgba(0, 0, 0, 0)' && alertLook.on[1] &&
    alertLook.on[2] === '600' && alertLook.on[5] === 'rgb(198, 40, 40)' && alertLook.on[3] === alertLook.idle[3],
    '«No reanimación» se lee como un interruptor más; marcada, su nombre en la tinta de alarma, sin caja, y no se mueve: ' + JSON.stringify([alertLook.idle, alertLook.on]));
  assert.equal(shown.noteLines, 14, 'La nota muestra catorce líneas a la vez');
  // Under the note, the signs take the first half of the line and the care instructions follow under them: what has no
  // data sits beside both. The owner saw the signs stretched to the height of that column, with a blank band under
  // their measurements: each column is as high as what it carries.
  const middle = rect => (rect.top + rect.bottom) / 2, {careLine, requests} = shown;
  assert.ok(near(shown.signs.left, shown.note.left) && near(shown.signs.top, shown.note.bottom + gap0) && near(careLine.left, shown.signs.left) && near(careLine.right, shown.signs.right, 2) &&
    near(careLine.top, shown.signs.bottom + gap0), `Signos ocupa la mitad de la línea bajo la nota, con Reposo y Régimen debajo: ${shown.signs.bottom} y ${careLine.top}`);
  const blank = await page.evaluate(() => { const card = document.querySelector('#vitalSignsEntry.MuiCard-root'), content = card.querySelector('.MuiCardContent-root');
    const last = Math.max(...[...content.children].filter(el => el.getClientRects().length && getComputedStyle(el).position !== 'absolute').map(el => el.getBoundingClientRect().bottom));
    return Math.round(card.getBoundingClientRect().bottom - last); });
  assert.ok(blank >= 0 && blank <= 12, 'La tarjeta de Signos termina con sus mediciones, sin una franja en blanco: ' + blank);
  assert.ok(new Set(shown.tiles.map(tile => Math.round(tile.top))).size <= 3, 'Las nueve mediciones ocupan tres filas a lo más en su mitad de la línea');
  // Name, value and what details it (the PAM and the time share a line): three lines, as compact as before.
  assert.ok(shown.tiles.every(tile => tile.height < 52), 'Una medición sin unidad no deja una línea vacía: ' + shown.tiles.map(tile => Math.round(tile.height)));
  const reading = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('#vitalSignsEntry [data-hhr-reading="vital-tile"]')].filter(tile => tile.querySelector('[data-hhr-reading="vital-value"]'));
    const at = (tile, role) => tile.querySelector('[data-hhr-reading="' + role + '"]')?.getBoundingClientRect();
    const pressure = tiles.find(tile => tile.querySelector('[data-hhr-reading="vital-pam"]'));
    const value = at(pressure, 'vital-value'), pam = at(pressure, 'vital-pam'), name = at(pressure, 'vital-label');
    const rows = Object.values(Object.groupBy(tiles, tile => Math.round(tile.getBoundingClientRect().top)));
    return {pam:{under:Math.round(pam.top - value.bottom), start:Math.round(pam.left - value.left), name:Math.round(value.top - name.bottom)},
      tops:rows.map(row => new Set(row.map(tile => Math.round(at(tile, 'vital-value').top))).size),
      starts:tiles.map(tile => Math.round(at(tile, 'vital-value').left - at(tile, 'vital-label').left))};
  });
  assert.ok(reading.pam.under >= -1 && reading.pam.under <= 4 && Math.abs(reading.pam.start) <= 1 && reading.pam.name >= -1,
    'La PAM va bajo el valor de la presión, al mismo comienzo: ' + JSON.stringify(reading.pam));
  assert.ok(reading.tops.every(size => size === 1), 'Los valores de una fila de mediciones están en la misma línea: ' + reading.tops);
  assert.ok(reading.starts.every(start => Math.abs(start) <= 1), 'Cada valor empieza donde su nombre: ' + reading.starts);

  // An empty rest is a card without its section. The owner asked for every empty section under «Sin datos»: it
  // keeps its place in the block it shares with Régimen, out of sight with Eloísa's sentence, and its name is read
  // there with the sections without records. Régimen takes the line under Signos.
  assert.ok(shown.rest.hidden !== null && shown.rest.hidden <= 1, 'El reposo sin registro deja su lugar, fuera de la vista: ' + JSON.stringify(shown.rest));
  assert.equal(shown.rest.native, 'No se presenta un Reposo registrado para este paciente', 'La frase de Eloísa sigue en la página');
  assert.deepEqual(shown.rest.tile, {tile:'item', name:'Reposo', aria:'true', shown:true}, 'y su nombre se lee bajo «Sin datos», con las secciones sin registros');
  assert.ok(near(shown.diet.left, shown.signs.left, 2) && near(shown.diet.right, shown.signs.right, 2), 'Régimen ocupa la línea bajo Signos: ' + JSON.stringify([shown.diet.left, shown.diet.right]));
  assert.ok(shown.diet.height <= 60 && shown.diet.text, `El régimen se lee en dos líneas a lo más: ${shown.diet.height}`);
  // Exámenes and Cirugía without requests are two more sections without data, in their group.
  assert.ok(requests.length === 2 && requests.every(request => request.top >= shown.signs.top && request.left >= shown.signs.right - 1 && request.right <= shown.alerts.right + 1 && request.height <= 30),
    'Las solicitudes sin registros se leen con las demás secciones sin datos: ' + JSON.stringify(requests));

  // A newly admitted patient without vital signs yet still reads «Sin datos» beside Reposo/Régimen, above Fármacos,
  // never dropped to the bottom of the page with ungrouped cards.
  const withoutVitals = await page.evaluate(async () => {
    const vitals = document.querySelector('#vitalSignsEntry.MuiCard-root'), content = vitals?.querySelector('.MuiCardContent-root');
    const subheader = vitals?.querySelector('.MuiCardHeader-subheader');
    const savedNodes = [...(content?.childNodes || [])], savedSub = subheader?.textContent || '';
    const paint = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const emptyMsg = document.createElement('p');
    emptyMsg.className = 'MuiTypography-root MuiTypography-body2';
    emptyMsg.textContent = 'No se presentan signos vitales registrados para este paciente';
    if (subheader) subheader.textContent = '';
    content.replaceChildren(emptyMsg);
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => setTimeout(resolve, 160));
    await paint();
    const frame = document.querySelector('[data-hhr-round="frame"]');
    const care = document.querySelector('[data-hhr-round="care"],[data-hhr-round="care-card"]');
    const meds = document.querySelector('#medicationEntrySection');
    const tiles = [...document.querySelectorAll('[data-hhr-round-tile]')];
    const boxes = tiles.map(el => el.getBoundingClientRect());
    const result = {
      side: frame?.getAttribute('data-hhr-round-side'),
      hasSigns: Boolean(document.querySelector('[data-hhr-round="vitals"]')),
      under: getComputedStyle(care).marginBlockStart,
      vitalsTiled: Boolean(vitals?.closest('[data-hhr-round-tile]')),
      requestsTiled: [...document.querySelectorAll('[data-hhr-round="empty-request"]')].every(el => el.hasAttribute('data-hhr-round-tile')),
      count: tiles.length,
      aboveMeds: boxes.length > 0 && Math.max(...boxes.map(b => b.bottom)) < meds.getBoundingClientRect().top,
      rightOfCare: boxes.length > 0 && Math.min(...boxes.map(b => b.left)) >= care.getBoundingClientRect().right - 1,
      surfaces: [...new Set(tiles.map(el => getComputedStyle(el.querySelector('[data-hhr-reading="status-card"]') || el).backgroundColor))],
    };
    if (subheader) subheader.textContent = savedSub;
    content.replaceChildren(...savedNodes);
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => setTimeout(resolve, 160));
    await paint();
    return result;
  });
  assert.ok(
    withoutVitals.side === 'care tiles' && !withoutVitals.hasSigns && withoutVitals.under === '0px' &&
      withoutVitals.vitalsTiled && withoutVitals.requestsTiled &&
      withoutVitals.aboveMeds && withoutVitals.rightOfCare && withoutVitals.surfaces.length === 1 &&
      withoutVitals.surfaces[0] === 'rgba(0, 0, 0, 0)',
    'Sin signos vitales registrados, «Sin datos» sigue junto a Reposo/Régimen y arriba de Fármacos sin tarjetas blancas: ' +
      JSON.stringify(withoutVitals)
  );

  // The diagnosis says why the patient is here: it opens the round, above the note, one line each.
  const roundEnd = Math.max(careLine.bottom, group.bottom), {diagnosis, medication, print} = shown;
  assert.ok(near(shown.note.top - diagnosis.card.bottom, gap0) && diagnosis.card.top < shown.note.top, `Diagnóstico abre la ronda: ${diagnosis.card.bottom} y ${shown.note.top}`);
  assert.ok(diagnosis.card.bottom <= shown.viewport, `Diagnóstico se lee en la primera pantalla: ${diagnosis.card.bottom}`);
  assert.ok(diagnosis.card.top < native.diagnosis.card.top - 600, 'Diagnóstico deja de estar tras las indicaciones');
  assert.ok(diagnosis.rows.length === summaryDiagnoses.length && diagnosis.rows.every((row, at) => row.text.includes(summaryDiagnoses[at][1])), 'Cada diagnóstico conserva su texto');
  assert.ok(diagnosis.rows.every(row => row.height <= 36 && row.state >= 24), 'Un diagnóstico es una línea y su estado sigue siendo pulsable: ' + diagnosis.rows.map(row => row.height));
  // The owner asked for the state read as text: no box nor arrow at rest, both again on the row pointed at, the word in place.
  const quiet = async () => page.evaluate(() => [...document.querySelectorAll('#diagnosisEntrySection tbody tr')].map(row => { const root = row.querySelector('[role="combobox"]').parentElement, cell = root.closest('td');
    return [getComputedStyle(root.querySelector('.MuiOutlinedInput-notchedOutline')).borderTopColor, getComputedStyle(root.querySelector('.MuiSelect-icon')).visibility,
      Math.round(root.querySelector('[role="combobox"] .MuiTypography-root').getBoundingClientRect().left - cell.getBoundingClientRect().left - parseFloat(getComputedStyle(cell).paddingLeft))]; }));
  await page.mouse.move(0, 0);
  const rest = await quiet();
  await page.locator('#diagnosisEntrySection tbody tr').first().hover();
  const pointed = await quiet();
  await page.mouse.move(0, 0);
  // A state is a tag (owner, 29-11-2026): the tag starts on the reading edge, its word 6 px inside it.
  assert.ok(rest.every(([line, arrow, edge]) => line === 'rgba(0, 0, 0, 0)' && arrow === 'hidden' && Math.abs(edge - 6) <= 1) && pointed[0][0] !== rest[0][0] && pointed[0][1] === 'visible' && pointed[0][2] === rest[0][2] &&
    pointed.slice(1).every(([line, arrow]) => line === 'rgba(0, 0, 0, 0)' && arrow === 'hidden'), 'El estado se lee como texto y muestra su caja y su flecha al apuntar su fila, sin moverse: ' + JSON.stringify([rest, pointed]));
  assert.deepEqual(diagnosis.rows.map(row => row.icons), [['16×16', '24×24', '24×24'], ['24×24', '24×24']], 'La estrella y las notas de un diagnóstico miden lo que una línea');
  assert.deepEqual(diagnosis.rows.map(row => row.star), [true, false], 'La estrella marca el diagnóstico principal');
  // DEC-077: Diagnóstico stars align on one vertical axis, multi-diagnosis rows stay single-line compact even with
  // MUI's 100 % MuiBox-root / fullWidth select rules, and the hovered Estado box fits snugly without leftover gap.
  const diagPolish = await page.evaluate(async () => {
    const rows = [...document.querySelectorAll('#diagnosisEntrySection tbody tr')];
    const savedStar = rows[1].cells[0].innerHTML;
    const style = document.createElement('style');
    style.textContent =
      '.MuiFormControl-fullWidth{width:100%}' +
      '#diagnosisEntrySection .MuiSelect-select, #diagnosisEntrySection .MuiSelect-select > span' +
      '{max-width:42px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.MuiSelect-select.MuiInputBase-input.MuiOutlinedInput-input{padding:16.5px 14px;padding-right:32px}' +
      '#diagnosisEntrySection td:nth-child(2)>.MuiStack-root>.MuiBox-root{width:100%}';
    document.head.append(style);
    rows[1].cells[0].innerHTML =
      '<button type="button" class="MuiButtonBase-root MuiIconButton-root MuiIconButton-sizeSmall">' +
      '<svg class="MuiSvgIcon-root" data-testid="StarOutlineRoundedIcon" viewBox="0 0 24 24"><path d="M12 2l3 7h7l-5.5 4 2 7L12 16l-6.5 4 2-7L2 9h7z"/></svg></button>';
    const fc = rows[0].querySelector('.MuiFormControl-root');
    const combo = rows[0].querySelector('[role="combobox"]');
    fc.classList.add('MuiFormControl-fullWidth');
    combo.classList.add('MuiInputBase-input', 'MuiOutlinedInput-input');
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const center = el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
    const stars = rows.map(r => center(r.cells[0].querySelector('svg')));
    const box = rows[0].querySelector('[data-hhr-state-box]').getBoundingClientRect();
    const outline = rows[0].querySelector('.MuiOutlinedInput-notchedOutline').getBoundingClientRect();
    const result = {
      starDiff: Math.round(Math.abs(stars[0] - stars[1]) * 10) / 10,
      heights: rows.map(r => Math.round(r.getBoundingClientRect().height)),
      wholeState: [combo, combo.firstElementChild].every(el => el.scrollWidth <= el.clientWidth + 1),
      boxWidth: Math.round(box.width),
      boxHeight: Math.round(box.height),
      outlineTopDiff: Math.round(Math.abs(outline.top - box.top)),
    };
    fc.classList.remove('MuiFormControl-fullWidth');
    combo.classList.remove('MuiInputBase-input', 'MuiOutlinedInput-input');
    rows[1].cells[0].innerHTML = savedStar;
    style.remove();
    document.dispatchEvent(new Event('fixture-refresh'));
    return result;
  });
  assert.ok(
    diagPolish.wholeState && diagPolish.starDiff <= 1 && diagPolish.heights.every(h => h <= 34) &&
      diagPolish.boxWidth <= 105 && diagPolish.boxHeight <= 28 && diagPolish.outlineTopDiff <= 1,
    'Diagnóstico alinea estrellas, compacta filas y ciñe el selector de Estado (DEC-077): ' + JSON.stringify(diagPolish)
  );
  assert.ok(diagnosis.title.right <= diagnosis.rows[0].left + 1 && near(diagnosis.byline.height, 16, 3), 'El nombre y la firma de la tarjeta ocupan su columna, la firma en una línea');
  assert.ok(diagnosis.rows[0].left - diagnosis.card.left <= diagnosis.byline.width + 2 * inset + 4, `La columna del nombre mide lo que su firma: ${diagnosis.rows[0].left - diagnosis.card.left} para ${diagnosis.byline.width}`);
  assert.deepEqual([diagnosis.repeated, diagnosis.heading], ['0px', 'Diagnóstico'], 'La columna no repite el nombre de la tarjeta y lo conserva para un lector de pantalla');
  assert.equal(await page.locator('#diagnosisEntrySection').getByRole('columnheader', {name:'Diagnóstico', exact:true}).count(), 1);

  // The cards under the round start and end on its edges.
  for (const card of [diagnosis.card, medication.card]) assert.ok(near(card.left, shown.note.left) && near(card.right, shown.alerts.right), 'Las tarjetas bajo la ronda comparten sus bordes');

  assert.equal(print.width, 0, 'La impresión nativa del día está en el menú');
  assert.equal(print.name, 'Imprimir indicaciones');
  assert.ok(near(medication.card.top - roundEnd, gap0), 'La línea del icono no deja un hueco sobre Fármacos: ' + (medication.card.top - roundEnd));

  // The controls of Eloísa at the height of a line, with their words.
  // The capital is drawn only on a block: the same rule on a flex button would leave the phrase in lower case.
  assert.deepEqual([medication.validate.text, medication.validate.transform, medication.validate.initial, medication.validate.display], ['validar tratamiento', 'none', 'uppercase', 'block'],
    '«Validar tratamiento» se escribe como una frase');
  assert.equal(medication.requester, 'rgb(102, 102, 102)', 'El solicitante se lee en el gris de lo que explica, el de Eloísa, no en un color que parezca un enlace');
  assert.ok(medication.validate.height <= 28 && medication.filter <= 30 && medication.head.height <= 36, 'La cabecera de Fármacos es una línea: ' + medication.head.height);
  assert.ok(shown.switches.every(height => height <= 30) && shown.switches.every((height, at) => height < native.switches[at]), 'Los interruptores miden lo que una línea');
  assert.equal(shown.tabs, 'none', 'Las pestañas se escriben como su nombre');
  assert.ok(shown.archive.length === 3 && shown.archive.every(([icon, height, name]) => icon === 16 && height >= 24 && name === 'Archivar'), 'Archivar una alerta es un icono discreto y pulsable: ' + shown.archive);
  // «Cómoda» (Centro HHR · Ajustes): every text a point larger, rows a little taller, and back (owner, 29-11-2026).
  // The texts of the views are in rem, as MUI writes Eloísa's: the alert's message is one. The rows take the room of a table.
  const sizeOf = () => page.evaluate(() => { const cell = document.querySelector('#medicationEntrySection tbody td:nth-child(2)'), row = cell.closest('tr');
    const message = [...document.querySelectorAll('#alertEntrySection .MuiTypography-body2')].find(el => el.textContent.startsWith('Pauta de seguimiento'));
    return [parseFloat(getComputedStyle(message).fontSize), Math.round(row.getBoundingClientRect().height), parseFloat(getComputedStyle(cell).paddingTop)]; });
  const compactSize = await sizeOf();
  await page.evaluate(() => document.documentElement.toggleAttribute('data-hhr-text-comfortable', true));
  const comfortableSize = await sizeOf();
  await page.evaluate(() => document.documentElement.removeAttribute('data-hhr-text-comfortable'));
  assert.ok(comfortableSize[0] >= compactSize[0] + 0.9 && comfortableSize[0] <= compactSize[0] + 1.3 && comfortableSize[2] > compactSize[2] &&
    comfortableSize[1] > compactSize[1], 'La letra cómoda sube un punto y da más aire a las filas (DEC-017): ' + JSON.stringify([compactSize, comfortableSize]));
  assert.deepEqual(await sizeOf(), compactSize, 'Y vuelve a la compacta sin dejar rastro');
  // One harmony for the tables (owner, 29-11-2026), with the widths Eloísa gives Órdenes de atención (read on saved
  // pages: 10 % a column, 20 % «Indicaciones»): its «Acciones» on the axis of Fármacos, its indications at 40 % or
  // more, and the last icon of Diagnóstico on the vertical line of every other table.
  const axes = await page.evaluate(() => {
    const orders = document.querySelector('#procedureOrderEntrySection table');
    ['10%', '10%', '10%', '10%', '10%', '20%', '10%'].forEach((width, at) => orders.tHead.rows[0].cells[at]?.setAttribute('width', width));
    const box = el => el.getBoundingClientRect();
    const head = (table, name) => [...table.tHead.rows[0].cells].find(cell => cell.textContent.trim() === name);
    const meds = document.querySelector('#medicationEntrySection table');
    const lastIcon = table => Math.round(Math.max(...[...table.querySelectorAll('tbody tr:first-child td:last-child :is(button,svg)')].map(el => box(el).right)));
    // «Acciones» reads at the end of its cell: its right edge is where it is seen.
    return { actions: [Math.round(box(head(meds, 'Acciones')).right), Math.round(box(head(orders, 'Acciones')).right)],
      share: box(head(orders, 'Indicaciones')).width / box(orders).width,
      icons: [lastIcon(meds), lastIcon(orders), lastIcon(document.querySelector('#diagnosisEntrySection table'))] };
  });
  assert.ok(Math.abs(axes.actions[0] - axes.actions[1]) <= 2 && axes.share >= 0.4 && Math.max(...axes.icons) - Math.min(...axes.icons) <= 1,
    'Las tablas comparten sus ejes (DEC-005, DEC-006): ' + JSON.stringify(axes));
  // Open, a title shows its arrow only when pointed at (owner, 29-11-2026): at rest the titles read clean.
  const arrow = () => page.evaluate(() => getComputedStyle(document.querySelector('#freeIndicationEntrySection [data-hhr-fold-title]'), '::after').opacity);
  const restArrow = await arrow();
  await page.hover('#freeIndicationEntrySection [data-hhr-fold-title]');
  const pointedArrow = await arrow();
  await page.mouse.move(0, 0);
  assert.deepEqual([restArrow, pointedArrow], ['0', '1'], 'La flecha de plegar aparece solo al apuntar el título (DEC-015)');
  // An empty card says one short word, never Eloísa's sentence (owner, 29-11-2026).
  // A card the round only keeps for a screen reader (care-hidden: Reposo, Régimen, read on their own line) is not drawn.
  const empties = await page.evaluate(() => [...document.querySelectorAll('[data-hhr-reading="status-message"]')]
    .filter(el => el.getClientRects().length && !el.closest('[data-hhr-round="care-hidden"]'))
    .map(el => { const range = new Range(); range.selectNodeContents(el); return [getComputedStyle(el, '::after').content, Math.round(range.getBoundingClientRect().width), el.closest('[id]')?.id, getComputedStyle(el).fontSize, el.children.length]; }));
  assert.ok(empties.length > 0 && empties.every(([says, width]) => ['"Sin registros" / ""', 'none'].includes(says) && width === 0),
    'Una tarjeta vacía dice «Sin registros», sin la frase de Eloísa a la vista: ' + JSON.stringify(empties));
  // One type scale (owner, 29-11-2026): the sizes and the two weights of the view, nothing else.
  const oddType = await typeScale(page);
  assert.deepEqual(oddType, [], 'Cada texto con un tamaño y un peso de la vista (DEC-021): ' + JSON.stringify(oddType));
  // One line, one corner, no shadow in the round (owner, 29-11-2026): the rows of a table take the soft grey and the
  // last one draws none; the surface of a table takes the corner of its card; no card of the round casts a shadow.
  const audit = await page.evaluate(() => {
    const tables = [...document.querySelectorAll('[id$="EntrySection"] table')].filter(table => table.getClientRects().length && !table.closest('dialog,[role=dialog]'));
    const rows = tables.flatMap(table => [...table.tBodies[0].rows].map((row, at, all) => [at === all.length - 1, getComputedStyle(row.cells[0]).borderBottomStyle, getComputedStyle(row.cells[0]).borderBottomColor]));
    const corners = [...document.querySelectorAll('[id$="EntrySection"] .MuiPaper-root:not([id])')].filter(el => el.getClientRects().length).map(el => getComputedStyle(el).borderTopLeftRadius);
    const shadows = [...document.querySelectorAll('[data-hhr-round="frame"] :is(.MuiPaper-root,.MuiCard-root,section)')].filter(el => el.getClientRects().length && getComputedStyle(el).boxShadow !== 'none').map(el => el.id || el.className.slice(0, 30));
    return {rows:[...new Set(rows.map(row => row.join(' ')))], corners:[...new Set(corners)], shadows};
  });
  assert.ok(audit.rows.every(row => /^true none/.test(row) || /^false (solid|none) rgb\(225, 233, 230\)$/.test(row)) && audit.corners.every(corner => corner === '8px') && !audit.shadows.length,
    'Una línea, una esquina y sin sombras en la ronda: ' + JSON.stringify(audit));
  // A long card folds to its title and how many it holds (owner, 29-11-2026), and opens again.
  const folding = () => page.evaluate(() => { const section = document.querySelector('#freeIndicationEntrySection'), title = section.querySelector('[data-hhr-fold-title]');
    return [Math.round(section.getBoundingClientRect().height), title && getComputedStyle(title, '::after').content, title?.getAttribute('role'),
      title && getComputedStyle(title, '::after').maskImage.slice(0, 24)]; });
  const open = await folding();
  await page.evaluate(() => document.querySelector('#freeIndicationEntrySection').toggleAttribute('data-hhr-folded', true));
  const shut = await folding();
  await page.evaluate(() => document.querySelector('#freeIndicationEntrySection').removeAttribute('data-hhr-folded'));
  assert.ok(open[2] === 'button' && shut[0] <= 48 && shut[0] < open[0] / 2 && /^"· \d+" \/ ""$/.test(shut[1]),
    'Plegada, una tarjeta es su título y cuántas tiene (DEC-015): ' + JSON.stringify([open, shut]));
  // The arrow is an icon of the family, not a character of the font (DEC-128): open and folded, a mask is drawn.
  assert.ok(open[3] === 'url("data:image/svg+xml,' && shut[3] === 'url("data:image/svg+xml,',
    'La flecha de plegar es el chevrón del set de íconos (DEC-128): ' + JSON.stringify([open[3], shut[3]]));
  assert.deepEqual(await folding(), open, 'Y se despliega como estaba');
  // Every age in the words of the ficha (owner, 29-11-2026): Eloísa's «2 horas» is not drawn beside it.
  const alertAges = await page.evaluate(() => [...document.querySelectorAll('#alertEntrySection [data-hhr-age]')].map(el =>
    [el.getAttribute('data-hhr-age'), getComputedStyle(el).fontSize, (() => { const range = new Range(); range.selectNodeContents(el);
      return Math.round(range.getBoundingClientRect().width); })()]));
  assert.deepEqual(alertAges.map(([said, size]) => [said, size]), [['hace 2 h', '0px'], ['hace 4 h', '0px'], ['hace 3 d', '0px']],
    'Una alerta dice hace cuánto con las palabras de la ficha (DEC-007): ' + JSON.stringify(alertAges));
  assert.ok(alertAges.every(([, , width]) => width === 0), 'Sin las palabras de Eloísa al lado: ' + JSON.stringify(alertAges));

  // Each prescription: its requester on one line, its cut texts whole, its three actions with their names.
  assert.equal(medication.rows.length, summaryMedications.length);
  medication.rows.forEach((row, at) => {
    // «Tiempo» counts days of treatment: the number says its unit, and one day is read in the singular.
    const [count] = summaryMedications[at];
    assert.deepEqual([row.days.text, row.days.triangle, row.days.size, row.days.zoom], [String(count), 'none', '12px', '1'], `Los días de la fila ${at} se leen como un número`);
    assert.match(row.days.unit, count === 1 ? /^"\s?d" \/ " día"$/ : /^"\s?d" \/ " días"$/, `El número dice su unidad: ${row.days.unit}`);
    // Compared with Eloísa's own column in the same run: a fixed number of pixels depends on the font of each platform.
    assert.ok(row.days.width <= native.medication.rows[at].days.width + 1 && !/^Arial/.test(row.days.family),
      `La columna de días no pide más ancho que la de Eloísa: ${native.medication.rows[at].days.width} → ${row.days.width}`);
    assert.ok(row.requester <= 20, `El solicitante de la fila ${at} ocupa una línea: ${row.requester}`);
    assert.equal(row.posology, summaryMedications[at][3], 'La posología se lee entera');
    assert.equal(row.disclosures, 0, 'Con el texto entero, «Leer menos» no ocupa una línea');
    // The icon keeps its own name; the pointer reads it (one set of icons, owner 29-11-2026), «Más opciones» on the ⋮.
    assert.deepEqual(row.actions.map(([name, , named]) => [name, named]), [['Suspender', 'Suspender'], ['Ver notas', 'Ver notas'], [null, 'Más opciones']],
      'Las acciones conservan el nombre de su icono y lo dicen al pasar el mouse (DEC-016)');
    // Two lines at most, or three when a marker that did not fit after the last word took a line of its own.
    assert.ok(row.actions.every(([, height]) => height >= 24) && row.height <= (row.markerBelow ? 68 : 48) && row.height < native.medication.rows[at].height,
      `La fila ${at} es más baja: ${native.medication.rows[at].height} → ${row.height}`);
  });
  assert.equal(new Set(medication.rows.map(row => Math.round(row.days.end))).size, 1, 'Las unidades de los días caen en una línea: ' + medication.rows.map(row => Math.round(row.days.end)));
  // Eloísa hangs the number under a triangle the view does not draw: it read 4 px under the name.
  assert.ok(medication.rows.filter(row => row.height <= 32).every(row => row.days.line <= 2), 'El número de días se lee en la línea de su medicamento: ' + medication.rows.map(row => row.days.line));
  const single = medication.rows.filter(row => row.height <= 32).length, visible = medication.rows.filter(row => row.bottom <= shown.viewport).length;
  // The columns that are read keep the width they had before the reading edge grew: the same rows fit on a line.
  assert.ok(single >= 6, `La mayoría de las indicaciones cabe en una línea: ${single} de ${medication.rows.length}`);
  // The first screen is the round: why the patient is here, the note and what goes with it, and the signs.
  const lastTile = Math.max(...shown.tiles.map(tile => tile.bottom));
  assert.ok(lastTile <= shown.viewport, `La primera pantalla llega a las mediciones de los signos vitales: ${lastTile} de ${shown.viewport}`);
  void visible;

  // The note keeps its height whatever its length, so every card under it keeps its place. Eloísa's own
  // disclosure leaves here a note of two lines.
  await page.locator('#evolution button[data-hhr-note-disclosure]').evaluate(button => button.click());
  await refresh(page);
  const short = await read(page);
  assert.ok(short.noteLines === 14 && near(short.note.height, shown.note.height, 1) && near(short.alerts.bottom, short.note.bottom, 1) &&
    near(short.medication.card.top, medication.card.top, 1), `Una nota corta ocupa lo mismo que una larga: ${shown.note.height} → ${short.note.height}, Fármacos ${medication.card.top} → ${short.medication.card.top}`);
  // Cut, the note shows Eloísa's «Leer más» with its other actions. Read whole again, nothing folds it.
  const more = page.locator('#evolution button[data-hhr-note-disclosure="more"]');
  assert.ok(await more.isVisible() && await more.evaluate(button => { const box = button.getBoundingClientRect(), entry = document.querySelector('#evolution .hhr-evo-entry').getBoundingClientRect();
    return Math.abs(box.top - entry.top) <= 2 && box.height >= 28; }), 'Una nota cortada muestra «Leer más» en la línea de acciones de la tarjeta');
  await more.click();
  await refresh(page);
  assert.ok(await page.locator('#evolution button[data-hhr-note-disclosure="less"]').evaluate(button => getComputedStyle(button).visibility === 'hidden'), 'Con la nota entera no se dibuja el control que la contrae');

  // At the narrowest width of the two columns a diagnosis may wrap its text, never its state or its date.
  const viewport = page.viewportSize();
  await page.setViewportSize({width:1100, height:viewport.height});
  await refresh(page);
  const narrow = await page.evaluate(() => [...document.querySelectorAll('#diagnosisEntrySection tbody tr')].map(row =>
    [row.querySelector('[role="combobox"]'), row.cells[3]].map(cell => { const range = document.createRange(); range.selectNodeContents(cell); return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size; })));
  assert.ok(narrow.every(lines => lines.every(count => count === 1)), 'A 1100 px el estado y la fecha de un diagnóstico ocupan una línea: ' + JSON.stringify(narrow));
  await page.setViewportSize(viewport);
  await refresh(page);

  // On a wide screen the content stops at 1600 px and stays at the centre, tabs included.
  await page.setViewportSize({width:1990, height:viewport.height});
  await refresh(page);
  const wide = (await read(page)).look;
  assert.ok(wide.rail[0] === wide.rail[1] && Math.abs(1990 - wide.rail[0] * 2 - 1440) <= 1 && wide.tabEdge === 0,
    'En una pantalla ancha el contenido mide 1440 px y queda centrado: ' + wide.rail);
  await page.setViewportSize(viewport);
  await refresh(page);

  // Keyboard, as it is seen: from the diagnosis into the note; and from the end of the round to «Imprimir
  // indicaciones» and the tools of Fármacos.
  await page.locator('#diagnosisEntrySection tbody tr').last().locator('button:enabled').last().focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#evolution'))), true, 'Tras el diagnóstico, Tab entra en la evolución');
  await page.locator('#vitalSignsEntry [data-hhr-reading="vital-history"]').focus();
  // Beside the signs, the filter of a section without data is the next stop: it belongs to the round.
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#noPharmaEntrySection')) && document.activeElement.type), 'checkbox', 'Tras los signos, Tab llega al filtro de una sección sin datos');
  const order = [];
  for (let step = 0; step < 4; step++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => [document.activeElement.querySelector('svg')?.getAttribute('aria-label') || document.activeElement.textContent.trim() || document.activeElement.type,
      getComputedStyle(document.activeElement).outlineStyle]));
  }
  // After the group «Sin datos», which has no control of its own, the cards under the round. The title of Fármacos folds
  // its card (owner, 29-11-2026): it is a stop of its own, where it is seen, after «Imprimir indicaciones».
  assert.deepEqual(order.slice(0, 4).map(([name]) => name), ['Fármacos', 'validar tratamiento', 'checkbox', 'Imprimir recetón'],
    'Tab sigue el orden en que se ven (DEC-015): ' + order.map(([name]) => name));
  assert.equal(order[0][1], 'solid', 'El botón muestra el foco del teclado');
  await page.getByRole('button',{name:'Informes del día'}).click();
  await page.getByRole('menuitem',{name:'Imprimir indicaciones del día'}).press('Enter');
  assert.equal(await page.locator('#fixture-print').getAttribute('data-fixture-print'), 'clicked', 'El botón sigue imprimiendo');
  await page.evaluate(() => document.activeElement.blur());
  // «Agregar alerta» opens the field that was folded and gives it the focus; leaving it empty folds it again.
  await page.locator('#alertEntrySection [data-hhr-entry-open]').click();
  assert.deepEqual((await read(page)).alertForm, {folded:false, shown:true, focused:true, opener:false}, '«Agregar alerta» abre el campo con el foco');
  await page.evaluate(() => document.activeElement.blur());
  await refresh(page);
  assert.equal((await read(page)).alertForm.folded, true, 'Vacío y sin foco, vuelve a plegarse');

  // A section that Eloísa fills with something unknown keeps its content and takes the title of every card.
  await page.evaluate(() => { document.querySelector('#adverseEventEntry .MuiCardContent-root > p').textContent = 'Evento de prueba registrado el 14-04-2026'; });
  await refresh(page);
  assert.deepEqual(await page.evaluate(() => { const title = getComputedStyle(document.querySelector('#adverseEventEntry .MuiCardHeader-title'));
    return [document.getElementById('adverseEventEntry').hasAttribute('data-hhr-reading'), title.fontSize + ' ' + title.fontWeight]; }), [false, '15px 600'], 'Una tarjeta con registros se titula como las demás');
  await page.evaluate(() => { document.querySelector('#adverseEventEntry .MuiCardContent-root > p').textContent = 'No tiene permiso para visualizar'; });
  await refresh(page);

  // What has another shape stays where Eloísa put it.
  const roles = async () => (await read(page)).roles;
  await page.evaluate(() => { document.querySelector('#diagnosisEntrySection thead th:nth-child(2) p').textContent = 'Problema'; });
  await refresh(page);
  assert.equal((await roles()).diagnosisEntrySection, 'peer', 'Una tabla que no es la de diagnósticos no cambia de lugar');
  assert.ok((await read(page)).diagnosis.card.top > shown.medication.card.bottom, 'y sigue tras las indicaciones');
  await page.evaluate(() => { document.querySelector('#diagnosisEntrySection thead th:nth-child(2) p').textContent = 'Diagnóstico'; });
  await page.evaluate(() => { document.querySelector('#fixture-print svg').setAttribute('aria-label', 'Imprimir resumen'); });
  await refresh(page);
  const renamed = await read(page);
  assert.deepEqual([renamed.roles['fixture-print'], renamed.print.position === 'absolute', renamed.print.caption], ['peer', false, 'none'], 'Un botón con otro nombre conserva su línea y no recibe rótulo');
  await page.evaluate(() => { document.querySelector('#fixture-print svg').setAttribute('aria-label', 'Imprimir indicaciones'); });
  // With a control of its own, Reposo is not a line to read: it keeps its card, and the icon its line above it.
  await page.evaluate(() => {
    const extra = Object.assign(document.createElement('button'), {type:'button', textContent:'Indicar'});
    extra.dataset.fixtureExtra = '';
    document.querySelector('#rest .MuiCardHeader-action > .MuiStack-root').append(extra);
  });
  await refresh(page);
  const busy = await read(page);
  assert.deepEqual([busy.roles['fixture-print'], busy.rest.mark], ['peer', null], 'Con otra tarjeta entre el icono y Fármacos, el icono conserva su línea');
  await page.evaluate(() => document.querySelector('[data-fixture-extra]').remove());
  // Eloísa does not sign the card of Fármacos. If it did, the byline would take the room of the button.
  await page.evaluate(() => { document.querySelector('#medicationEntrySection .MuiCardHeader-subheader').textContent = 'Última actualización: 15-04-2026, 09:12:35, Médico Tomás Ejemplo'; });
  await refresh(page);
  assert.equal((await roles())['fixture-print'], 'peer', 'Con una firma junto al título de Fármacos, el icono conserva su línea');
  await page.evaluate(() => { document.querySelector('#medicationEntrySection .MuiCardHeader-subheader').textContent = ''; });
  await refresh(page);
  assert.deepEqual(await roles(), shown.roles, 'Al volver la forma conocida, todo vuelve a su sitio');

  // A refresh that finds nothing new writes nothing.
  const writes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver(records => { count += records.length; });
    observer.observe(document.querySelector('main'), {attributes:true, subtree:true, attributeFilter:['data-hhr-round', 'data-hhr-reading', 'title']});
    document.dispatchEvent(new Event('fixture-refresh'));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    observer.disconnect();
    return count;
  });
  assert.equal(writes, 0, 'Un refresco idéntico no reescribe marcas');

  // In the other views the days keep the triangle of Eloísa, one day like the rest.
  await theme(page, 'balanced');
  const elsewhere = (await read(page)).medication.rows.map(row => [row.days.zoom, row.days.triangle !== 'none', row.days.unit]);
  assert.ok(elsewhere.every(([zoom, triangle, unit]) => zoom === '0.68' && triangle && unit === 'none'), 'Fuera de la vista compacta los días conservan su símbolo: ' + elsewhere.at(-1));
  await theme(page, 'compact');
  // Without the compact view the page is the one Eloísa drew, with «Ver evoluciones» as in every view.
  await theme(page, 'off');
  const restored = await read(page);
  assert.equal(restored.marks, 0, 'Al apagar la vista no queda ninguna marca');
  assert.deepEqual([restored.print.position, restored.print.caption, Math.round(restored.diagnosis.card.top), Math.round(restored.medication.card.top), Math.round(restored.medication.card.bottom)],
    [native.print.position, native.print.caption, Math.round(off.diagnosis.card.top), Math.round(off.medication.card.top), Math.round(off.medication.card.bottom)], 'y cada tarjeta vuelve a su lugar');
  await theme(page, 'compact');
  const again = await read(page);
  assert.deepEqual([again.roles, Math.round(again.medication.card.top)], [shown.roles, Math.round(shown.medication.card.top)], 'Al volver a la vista compacta el resumen queda igual');
  // Eloísa's menu, like every window it opens, hides the whole page from a screen reader while it is open
  // (`aria-hidden` on what lies behind). The owner saw the summary lose its shape under it: it must stay as it is.
  await page.evaluate(() => { document.querySelector('main').setAttribute('aria-hidden', 'true'); document.body.setAttribute('aria-hidden', 'true'); });
  await refresh(page);
  const veiled = await read(page);
  assert.deepEqual([veiled.columns, veiled.roles, veiled.marks, veiled.look.dock.line, veiled.look.dock.lead, Math.round(veiled.medication.card.top), veiled.pageWidth],
    [true, shown.roles, again.marks, 'closed', '1', Math.round(shown.medication.card.top), width], 'Con el menú de Eloísa abierto el resumen conserva su forma, sus marcas y su fila diaria');
  await page.evaluate(() => { document.querySelector('main').removeAttribute('aria-hidden'); document.body.removeAttribute('aria-hidden'); });
  await refresh(page);
}
