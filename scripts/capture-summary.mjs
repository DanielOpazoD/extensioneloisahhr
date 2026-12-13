// Render the fictional Resumen that follows the real structure with the presentation of a revision.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle, wideSans } from './ficha-capture-harness.mjs';
import { assertFigures, assertPalette, assertQuality, typeScale } from './visual-quality.mjs';
import { summaryAlerts, summaryDiagnoses, summaryFree, summaryMedications, summaryPage, summaryProcedures, summaryReferrals, summarySurgeries, summaryTests } from './summary-visual-fixture.mjs';

// Compare the first clinical text in each full-width table with the medication name after «Tiempo».
const alignedTableStarts = tables => {
  const medication = tables.find(([, , , id]) => id === 'medicationEntrySection');
  return Boolean(medication && tables.every(([, heading, cell]) =>
    Math.abs(heading - medication[1]) <= 1 && Math.abs(cell - medication[1]) <= 1));
};
const refresh = async page => {
  // The readers materialize each cut text with Eloísa's own disclosure: one refresh per commit of the host.
  for (let turn = 0; turn < 4; turn++) { await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh'))); await settle(page); }
};
const theme = async (page, view) => { await page.evaluate(view => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:view})), view); await refresh(page); };
// The border box of the ::after of each element a selector finds, as the browser lays it out: a pseudo-element has no
// box of its own in the DOM, so it is read through the DevTools protocol. Null where the element draws no ::after.
const afterBoxes = async (page, selector) => {
  const cdp = await page.context().newCDPSession(page);
  try {
    const {root} = await cdp.send('DOM.getDocument', {depth:-1});
    const {nodeIds} = await cdp.send('DOM.querySelectorAll', {nodeId:root.nodeId, selector});
    return await Promise.all(nodeIds.map(async nodeId => {
      const after = (await cdp.send('DOM.describeNode', {nodeId, depth:1})).node.pseudoElements?.find(node => node.pseudoType === 'after');
      if (!after) return null;
      const [left, top, , , right, bottom] = (await cdp.send('DOM.getBoxModel', {backendNodeId:after.backendNodeId})).model.border;
      return {left, top, right, bottom};
    }));
  } finally { await cdp.detach(); }
};

// What the page looks like, read from the page itself.
const read = page => page.evaluate(() => {
  const box = el => { const {top, bottom, left, right, width, height} = el.getBoundingClientRect(); return {top:top + scrollY, bottom:bottom + scrollY, left, right, width, height}; };
  const one = selector => document.querySelector(selector);
  const frame = one('.frame'), item = id => one('#' + id).closest('.frame > .MuiGrid-item');
  const shown = el => Boolean(el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
  const medication = one('#medicationEntrySection'), diagnosis = one('#diagnosisEntrySection'), print = one('#fixture-print');
  const medicationHead = medication.querySelector('.MuiCardHeader-root'), validate = medicationHead.querySelector('.MuiButton-root');
  const rows = [...medication.querySelectorAll('tbody tr')].map(row => ({
    ...box(row), requester:box(row.cells[4].firstElementChild).height, posology:row.cells[2].querySelector('.MuiTypography-caption').textContent.trim(),
    disclosures:[...row.querySelectorAll('.MuiButton-text')].filter(shown).length,
    // A marker that did not fit after the last word starts a line of its own, as a word does.
    markerBelow:(chip => { if (!chip) return false; const name = document.createRange(); name.selectNodeContents(row.cells[1].querySelector('.MuiTypography-root'));
      return chip.getBoundingClientRect().top >= [...name.getClientRects()].at(-1).bottom - 2; })(row.cells[1].querySelector('.MuiChip-root')),
    days:(marker => ({text:marker.textContent.trim(), unit:getComputedStyle(marker, '::after').content, triangle:getComputedStyle(marker.querySelector('svg')).display,
      size:getComputedStyle(marker.querySelector('span')).fontSize, family:getComputedStyle(marker.querySelector('span')).fontFamily, zoom:getComputedStyle(marker).zoom,
      width:box(row.cells[0]).width, end:box(row.cells[0]).right - box(marker.querySelector('span')).right,
      // How far the number reads from the line of the medication's name.
      line:(name => { const text = document.createRange(); text.selectNodeContents(name); const first = text.getClientRects()[0], number = box(marker.querySelector('span'));
        return Math.round(Math.abs((number.top + number.bottom) / 2 - scrollY - (first.top + first.bottom) / 2)); })(row.cells[1].querySelector('.MuiTypography-root'))}))(row.cells[0].firstElementChild),
    actions:[...row.cells[5].querySelectorAll('button')].map(button => [button.querySelector('svg').getAttribute('aria-label'), Math.round(box(button).height), button.hasAttribute('aria-label') ? 'aria-label' : button.title]),
  }));
  const diagnoses = [...diagnosis.querySelectorAll('tbody tr')].map(row => ({...box(row), star:shown(row.cells[0].querySelector('svg') || row.cells[0]) && Boolean(row.cells[0].querySelector('svg')),
    state:box(row.querySelector('[role="combobox"]')).height, text:row.cells[1].textContent.replace(/\s+/g, ' ').trim(),
    icons:[...row.querySelectorAll('td > svg, td button')].map(el => Math.round(box(el).width) + '×' + Math.round(box(el).height))}));
  const care = name => { const card = one('#' + name); return {...box(card), mark:card.getAttribute('data-hhr-round')}; };
  return {
    pageWidth:document.documentElement.scrollWidth, viewport:innerHeight, columns:frame.hasAttribute('data-hhr-round-columns'),
    roles:Object.fromEntries(['estimatedDischargeSection', 'shiftChangeEntrySection', 'vitalSignsEntry', 'rest', 'alertEntrySection', 'diagnosisEntrySection', 'medicationEntrySection', 'fixture-print']
      .map(id => [id, item(id).getAttribute('data-hhr-round')])),
    note:box(one('#evolution')), signs:box(one('section#vitalSignsEntry')), handoff:box(one('#shiftChangeObservation')), alerts:box(one('#alertEntries')),
    tiles:[...document.querySelectorAll('.vitals-grid > .tile')].map(box),
    rest:{...care('rest'), hidden:(own => own ? Math.round(own.getBoundingClientRect().width) : null)(one('#rest').closest('[data-hhr-round="care-hidden"]')), native:one('#rest .MuiCardContent-root > p').textContent,
      tile:(proxy => proxy && {tile:proxy.getAttribute('data-hhr-round-tile'), name:proxy.textContent.trim(), aria:proxy.getAttribute('aria-hidden'), shown:proxy.getClientRects().length > 0})(one('[data-hhr-round-proxy="rest"]'))},
    // The last line of the round: the item of the care instructions and those of the requests without records.
    careLine:box(item('rest')), requests:[...document.querySelectorAll('.MuiGrid-item[data-hhr-round="empty-request"]')].map(box),
    alertList:(list => ({height:list.clientHeight, scroll:list.scrollHeight, overflow:getComputedStyle(list).overflowY}))(one('#alertEntries > .MuiCardContent-root > .MuiBox-root')),
    noteLines:(text => text && Math.round(text.clientHeight / parseFloat(getComputedStyle(text).lineHeight)))(one('#evolution [data-hhr-note-text]')),
    diet:{...care('nutritionOrder'), text:shown(one('#nutritionOrder .care > .MuiStack-root + .MuiStack-root span'))},
    diagnosis:{card:box(one('#diagnosisEntry')), rows:diagnoses, title:box(diagnosis.querySelector('.MuiCardHeader-title')), byline:box(diagnosis.querySelector('.MuiCardHeader-subheader')),
      // Without diagnoses Eloísa writes a sentence in place of the table.
      repeated:diagnosis.querySelector('thead') && getComputedStyle(diagnosis.querySelector('thead th:nth-child(2) p')).fontSize, heading:diagnosis.querySelector('thead th:nth-child(2)')?.textContent.trim()},
    medication:{card:box(one('#medicationEntry')), head:box(medicationHead), title:box(medicationHead.querySelector('.MuiCardHeader-title')), rows,
      validate:{...box(validate), text:validate.textContent, transform:getComputedStyle(validate).textTransform, initial:getComputedStyle(validate, '::first-letter').textTransform,
        display:getComputedStyle(validate).display},
      requester:getComputedStyle(medication.querySelector('tbody tr').cells[4]).color,
      filter:box(medicationHead.querySelector('.MuiSwitch-root')).height, actions:box(medicationHead.querySelector('.MuiCardHeader-action'))},
    print:{...box(print), position:getComputedStyle(print.parentElement).position, caption:getComputedStyle(print, '::after').content, name:print.querySelector('svg').getAttribute('aria-label'),
      named:print.hasAttribute('aria-label') || print.hasAttribute('title'), colour:getComputedStyle(print).color},
    switches:[...document.querySelectorAll('#alertEntries .MuiSwitch-root')].map(el => Math.round(box(el).height)),
    // Eloísa focuses the empty alert field when the summary opens.
    alertForm:(row => ({folded:row?.hasAttribute('data-hhr-entry-folded') ?? null, shown:shown(one('#fixture-alert')), focused:document.activeElement === one('#fixture-alert'),
      opener:Boolean(one('#alertEntrySection [data-hhr-entry-open]') && shown(one('#alertEntrySection [data-hhr-entry-open]')))}))(one('#alertEntrySection [data-hhr-entry-prompt]')),
    free:(card => ({disclosures:[...card.querySelectorAll('tbody .MuiButton-text')].filter(shown).length, last:card.querySelector('tbody tr:last-child td').textContent.trim(),
      widths:[...card.querySelectorAll('thead th')].map(th => Math.round(box(th).width))}))(one('#freeIndicationEntry')),
    balance:(card => ({...box(card), controls:[...card.querySelectorAll('.MuiCardContent-root :is(.MuiInputBase-root,.MuiButton-root)')].map(el => Math.round(box(el).height)),
      edge:Math.round(card.querySelector('.MuiCardHeader-title').getBoundingClientRect().left - box(card).left),
      filter:shown(card.querySelector('button[type="submit"]')), calendars:[...card.querySelectorAll('.MuiInputAdornment-root button')].filter(shown).length,
      fold:(opener => opener && {shown:shown(opener), expanded:opener.getAttribute('aria-expanded'), name:opener.getAttribute('aria-label'), size:[box(opener).width, box(opener).height],
        controls:opener.getAttribute('aria-controls') === opener.parentElement.querySelector(':scope > .MuiStack-root')?.id,
        icon:getComputedStyle(opener, '::before').maskImage !== 'none', afterState:box(opener).left > box(card.querySelector('[data-hhr-balance="empty"]')).left})(card.querySelector('[data-hhr-balance-filter]'))}))(one('#inputOutputHydricBalanceEntry')),
    // A section without permission, or empty, is one line: its name and Eloísa's sentence.
    lines:Object.fromEntries(['adverseEventEntry', 'obstetricGynecologicalExaminationEntry', 'operationTheaterRequestEntry', 'diagnosisEntry', 'procedureOrderEntry'].map(id => {
      const card = one('#' + id), title = card.querySelector('.MuiCardHeader-title'), text = card.querySelector('.MuiCardContent-root > p');
      const middle = el => (el.getBoundingClientRect().top + el.getBoundingClientRect().bottom) / 2;
      return [id, {mark:card.getAttribute('data-hhr-reading'), round:card.closest('.frame > .MuiGrid-item')?.getAttribute('data-hhr-round'), height:Math.round(box(card).height),
        title:getComputedStyle(title).fontSize + ' ' + getComputedStyle(title).fontWeight,
        left:Math.round(box(card).left), right:Math.round(innerWidth - box(card).right), oneLine:Boolean(text) && Math.abs(middle(title) - middle(text)) < 6}];
    })),
    // After validation this is the byline. While pending, the tag sits by the native action.
    validator:(line => line && {mark:line.getAttribute('data-hhr-reading'), says:getComputedStyle(line.firstElementChild, '::after').content,
      edge:Math.round(box(line).left + parseFloat(getComputedStyle(line).paddingLeft)), size:getComputedStyle(line).fontSize, colour:getComputedStyle(line).color,
      position:getComputedStyle(line).position, gap:box(validate).left - box(line).right,
      centers:Math.abs((box(line).top + box(line).bottom - box(validate).top - box(validate).bottom) / 2),
      afterTitle:Math.round(box(line).top - box(one('#medicationEntry .MuiCardHeader-title')).bottom), beforeTable:Math.round(box(one('#medicationEntry thead')).top - box(line).bottom)})(
      one('#medicationEntry > .MuiCardContent-root > .MuiBox-root:first-child:not(:only-child)')),
    archive:[...document.querySelectorAll('#alertEntries .alert-row button:has(svg)')].map(button => [Math.round(box(button.querySelector('svg')).width), Math.round(box(button).height), button.getAttribute('aria-label')]),
    tabs:getComputedStyle(one('[role="tab"]')).textTransform,
    // What good order asks of the whole page: its edges, its gaps, its type and its surfaces. Only in the compact view.
    look:!one('[data-hhr-ficha-sections] [data-hhr-ficha-link]') || !one('[data-hhr-round="frame"]') ? null : (() => {
      // The column of the ficha: where the line of section links was, and where every card starts and ends.
      const rail = one('[data-hhr-ficha-section-slot]').getBoundingClientRect();
      const cards = [...document.querySelectorAll('.frame section[id] > .MuiCard-root, .frame #rest.MuiCard-root')].filter(shown);
      const items = [...document.querySelectorAll('.frame > [data-hhr-round="peer"]')].filter(shown);
      // What has no records, or cannot be seen, is not one more card: it closes the summary as a group of short lines.
      const tiles = items.map(item => item.querySelector(':scope > section > [data-hhr-reading="status-card"]:only-child, :scope > [data-hhr-reading="status-card"]:only-child')).filter(Boolean);
      const peers = items
        // Eloísa can wrap a card in a second section, as it does with Fármacos.
        .map(item => item.querySelector(':scope > section > .MuiCard-root, :scope > section > section:only-child > .MuiCard-root')).filter(card => card && !tiles.includes(card)).sort((a, b) => box(a).top - box(b).top);
      const texts = [...document.querySelectorAll('.frame *, [data-hhr-ficha-sections] *')].filter(el => shown(el) &&
        [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) && getComputedStyle(el).fontSize !== '0px');
      const firstText = el => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects()[0]?.left; };
      const tabled = ['medicationEntrySection', 'freeIndicationEntrySection', 'procedureOrderEntrySection', 'procedureEntrySection', 'referralRequestEntrySection', 'diagnosisTestEntrySection',
        'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection'].map(id => document.getElementById(id)).filter(section => section?.querySelector('thead'));
      const tables = tabled.map(section => {
        // «Tiempo» belongs in the gutter. Compare the main reading column in Fármacos with the first in its peers.
        const table = section.querySelector('table'), column = section.id === 'medicationEntrySection' ? 1 : 0;
        const head = table.tHead.rows[0].cells[column], body = table.tBodies[0].rows[0].cells[column];
        const edge = cell => cell.getBoundingClientRect().left + parseFloat(getComputedStyle(cell).paddingLeft);
        const ink = [...body.querySelectorAll('*')].find(el => !el.childElementCount && shown(el) && el.textContent.trim());
        return [Math.round(firstText(section.querySelector('.MuiCardHeader-title'))), Math.round(edge(head)),
          Math.round((ink && firstText(ink)) ?? edge(body)), section.id];
      });
      const empty = ['ramEntry', 'allergyEntry', 'noPharmaEntry'].map(id => {
        const card = document.getElementById(id);
        return Math.round(card.querySelector('[data-hhr-reading="status-message"]').getBoundingClientRect().left - card.querySelector('.MuiCardHeader-title').getBoundingClientRect().right);
      });
      const tab = document.createRange(); tab.selectNodeContents(one('[role="tab"][aria-selected="true"]'));
      return {
        tabEdge:Math.round(tab.getClientRects()[0].left - firstText(one('#evolution .MuiCardHeader-title'))),
        rail:[Math.round(rail.left), Math.round(innerWidth - rail.right)],
        lefts:[...new Set(cards.map(card => Math.round(card.getBoundingClientRect().left)))].sort((a, b) => a - b),
        rights:[...new Set(cards.map(card => Math.round(innerWidth - card.getBoundingClientRect().right)))].sort((a, b) => a - b),
        gaps:peers.slice(1).map((card, at) => Math.round(box(card).top - box(peers[at]).bottom)),
        edges:[...new Set(peers.map(card => Math.round(card.getBoundingClientRect().left) + '/' + Math.round(innerWidth - card.getBoundingClientRect().right)))],
        dock:(row => {
          const button = one('#hhr-daily-reports'), last = [...document.querySelectorAll('[role="tab"]')].at(-1);
          const place = button?.getBoundingClientRect(), head = last.getBoundingClientRect();
          const bar = one('#hhr-clinical-operations-bar')?.getBoundingClientRect();
          return {line:row.dataset.hhrDailyReport || null, lead:frame.style.getPropertyValue('--hhr-round-line'),
            hidden:!row.getClientRects().length, onTabs:place && Math.abs(place.top + place.height/2 - head.top - head.height/2) < 3,
            afterTabs:place && Math.round(place.left - head.right), beforeBar:place && bar && Math.round(bar.left - place.right),
            reachable:place && button.contains(document.elementFromPoint(place.left + place.width/2,place.top + place.height/2)),
            links:Boolean(one('[data-hhr-ficha-sections]').getClientRects().length), slot:Math.round(one('[data-hhr-ficha-section-slot]').getBoundingClientRect().height)};
        })(one('.frame > .daily')),
        statusTitle:(title => getComputedStyle(title).fontSize + ' ' + getComputedStyle(title).fontWeight)(one('#ramEntry .MuiCardHeader-title')),
        families:[...new Set(texts.map(el => getComputedStyle(el).fontFamily.split(',')[0].trim()))],
        weights:[...new Set(texts.map(el => getComputedStyle(el).fontWeight))].sort(),
        sizes:[...new Set(texts.filter(el => !el.matches('#evolution .hhr-evo-day'))
          .map(el => parseFloat(getComputedStyle(el).fontSize)))].sort((a, b) => a - b),
        daySizes:texts.filter(el => el.matches('#evolution .hhr-evo-day')).map(el => getComputedStyle(el).fontSize),
        titles:[...new Set(peers.concat([one('#diagnosisEntry'), one('#evolution'), one('section#vitalSignsEntry > .MuiCard-root'), one('#alertEntries')])
          .filter(card => !card.matches('[data-hhr-reading="status-card"]'))
          .map(card => { const title = getComputedStyle(card.querySelector('.MuiCardHeader-title')); return title.fontSize + ' ' + title.fontWeight; }))],
        surfaces:[...new Set(peers.concat([one('#diagnosisEntry')]).map(card => { const look = getComputedStyle(card); return look.borderTopLeftRadius + ' ' + look.boxShadow; }))],
        tables, empty,
        // The rhythm of each table: the size of its headings and of its cells, the band of its headings and its tallest row.
        rhythm:tabled.map(section => {
          // The size a cell is read at is the one of the element that holds its text.
          const words = [...section.querySelectorAll('tbody td *')].find(el => [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize));
          return [getComputedStyle(section.querySelector('thead th')).fontSize, getComputedStyle(section.querySelector('thead th')).backgroundColor, getComputedStyle(words).fontSize,
            Math.round(Math.max(...[...section.querySelectorAll('tbody tr')].map(row => row.getBoundingClientRect().height)))];
        }),
        group:{count:tiles.length, heading:getComputedStyle(one('.frame'), '::before').content, headingSize:getComputedStyle(one('.frame'), '::before').fontSize,
          top:Math.min(...tiles.map(tile => box(tile).top)), bottom:Math.max(...tiles.map(tile => box(tile).bottom)), left:Math.min(...tiles.map(tile => tile.getBoundingClientRect().left)),
          rows:new Set(tiles.map(tile => Math.round(box(tile).top))).size,
          inside:tiles.every(tile => tile.getBoundingClientRect().left >= rail.left - 1 && tile.getBoundingClientRect().right <= rail.right + 1), heights:tiles.map(tile => Math.round(box(tile).height)),
          // No box inside a name paints either: the group stands on the page.
          surfaces:[...new Set(tiles.flatMap(tile => [tile, ...tile.querySelectorAll('*')]).filter(el => !el.closest('button, label, .MuiSwitch-root')).map(el => getComputedStyle(el).backgroundColor))],
          says:tiles.map(tile => (message => message && getComputedStyle(message, '::after').content)(tile.querySelector('[data-hhr-reading="status-message"],[data-hhr-reading="status-denied"]'))),
          // A group per state: its state once, then the names one after the other.
          leads:tiles.map(tile => tile.closest('[data-hhr-round-tile]')).filter(tile => tile?.getAttribute('data-hhr-round-tile') === 'lead').map(tile => [tile.getAttribute('data-hhr-round-state'), Math.round(box(tile).top)]),
          names:tiles.map(tile => { const title = tile.querySelector('.MuiCardHeader-title, h3'); return title && Math.round(title.getBoundingClientRect().left); }),
          wraps:tiles.map(tile => tile.closest('[data-hhr-round-tile]')).filter(tile => tile?.hasAttribute('data-hhr-round-wrap')).map(tile => Math.round(tile.getBoundingClientRect().left))},
        // The daily row: the name of its field before it, whole, and the byline out of sight.
        daily:(row => row && (name => ({name:box(name), field:box(row.querySelector('.MuiInputBase-root')), byline:box(row.querySelector('[data-hhr-update-label]')),
          clipped:name.scrollWidth > name.clientWidth + 1}))(row.querySelector('.MuiInputLabel-root')))(one('.frame > .daily')),
        // Eloísa's neutral inks: what is read, what names a column, what only explains.
        inks:[getComputedStyle(one('#medicationEntry .MuiCardHeader-title')).color, getComputedStyle(one('#medicationEntry thead th')).color,
          getComputedStyle(one('#ramEntry [data-hhr-reading="status-message"]')).color],
        // An empty section: its name on the reading edge, its filter closing the line on the other.
        emptyEdges:['ramEntry', 'allergyEntry', 'noPharmaEntry'].map(id => {
          const card = document.getElementById(id).getBoundingClientRect(), title = document.querySelector('#' + id + ' .MuiCardHeader-title').getBoundingClientRect();
          return Math.round(title.left - card.left);
        }),
        filter:(() => {
          const card = one('#noPharmaEntry').getBoundingClientRect(), label = one('#noPharmaEntry .MuiCardHeader-action label').getBoundingClientRect();
          const free = one('#freeIndicationEntry').getBoundingClientRect(), freeLabel = one('#freeIndicationEntry .MuiCardHeader-action label').getBoundingClientRect();
          const message = one('#noPharmaEntry [data-hhr-reading="status-message"]').getBoundingClientRect();
          // Beside it in the group, a section in the second column: the filter starts where its name does.
          const second = [...document.querySelectorAll('[data-hhr-round-tile="end"] :is(.MuiCardHeader-title,[data-hhr-reading="empty-section-title"])')][0]?.getBoundingClientRect();
          const track = one('#noPharmaEntry .MuiCardHeader-action .MuiSwitch-root').getBoundingClientRect();
          void second; void track;
          // «Mostrar suspendidos» is drawn as an icon: its box, the room it leaves after the state, its words and its hint.
          const filter = one('#noPharmaEntry .MuiCardHeader-action label'), words = filter.querySelector('.MuiFormControlLabel-label, .MuiTypography-root') || filter.lastElementChild;
          return {end:Math.round(card.right - label.right), gap:Math.round(label.left - message.right), box:[Math.round(label.width), Math.round(label.height)], icon:getComputedStyle(filter.querySelector('input')).maskImage !== 'none',
            words:Math.round(words.getBoundingClientRect().width), name:filter.textContent.trim(), hint:filter.title, head:(el => [Math.round(el.width), Math.round(el.height)])(freeLabel),
            freeEnd:Math.round(free.right - freeLabel.right), afterMessage:label.left > message.right,
            oneLine:Math.abs((label.top + label.bottom) / 2 - (message.top + message.bottom) / 2) < 6};
        })(),
        // The name of the diagnosis card starts at the top, beside the headings of its table.
        diagnosisTop:Math.round(one('#diagnosisEntry .MuiCardHeader-title').getBoundingClientRect().top - one('#diagnosisEntry').getBoundingClientRect().top),
        // A marker follows the last word of a name that takes two lines.
        marker:(() => {
          const cell = [...document.querySelectorAll('#medicationEntrySection tbody tr')][2].cells[1];
          const name = document.createRange(); name.selectNodeContents(cell.querySelector('.MuiTypography-root'));
          const lines = [...name.getClientRects()], last = lines.at(-1), chip = cell.querySelector('.MuiChip-root').getBoundingClientRect();
          return {lines:new Set(lines.map(rect => Math.round(rect.top))).size, gap:Math.round(chip.left - last.right), onLast:chip.top < last.bottom && chip.bottom > last.top,
            below:chip.top >= last.bottom - 2, start:Math.round(chip.left - lines[0].left)};
        })(),
      };
    })(),
    marks:document.querySelectorAll('[data-hhr-round],[data-hhr-reading]').length,
    scroll:Math.round(scrollY),
  };
});

// What the compact summary promises on the shapes Eloísa draws, checked on the page itself.
async function verifySummary(page, width, native, off, sans) {
  const shown = await read(page);
  const near = (a, b, slack = 2) => Math.abs(a - b) <= slack;
  assert.equal(shown.pageWidth, width, 'El resumen cabe en la ventana');
  // Eloísa focuses the empty alert field while the page loads, and the page follows it far down its own layout.
  assert.equal(shown.scroll, 0, 'El resumen se abre arriba aunque Eloísa dé el foco al campo de alertas');
  assert.ok(shown.columns, 'La ronda ocupa sus dos columnas');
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
  assert.deepEqual([naming.diagnosis, naming.note, naming.diet], ['15-04-2026 · Tomás Ejemplo', '15-04-2026 · 09:12 · Tomás Ejemplo', '15-04-2026 · 10:45 · Tomás Ejemplo'],
    'Cada firma dice un nombre y un apellido, y la del diagnóstico no lleva hora');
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
      under: frame?.style.getPropertyValue('--hhr-round-under'),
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

async function verifyFixedTableHeads(page, directory) {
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
async function verifyQuietLines(page, width) {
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

// The other shapes Eloísa draws, each in a page of its own at 1440 px.
async function verifyDailyMenu(page) {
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
}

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
  // A summary the view recognizes says nothing. One it does not, here without Observaciones de entrega, says so once,
  // after the page has been still, and is shown as Eloísa draws it.
  page = await open({});
  const quiet = await page.evaluate(() => new Promise(resolve => setTimeout(() => resolve(document.documentElement.getAttribute('data-hhr-view-unrecognized')), 4500)));
  assert.equal(quiet, null, 'Un Resumen reconocido no avisa nada');
  const unknown = await page.evaluate(() => new Promise(resolve => {
    let count = 0;
    document.addEventListener('hhr-view-unrecognized', event => { count += event.detail === 'Resumen' ? 1 : 100; });
    document.querySelector('#shiftChangeEntrySection').closest('.MuiGrid-item').remove();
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
  const receton = page.locator('#medicationEntrySection [data-hhr-print-caption="Imprimir recetón"]');
  assert.ok(await receton.isVisible(), 'El recetón conserva su acceso en Fármacos');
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
    return [Math.round(box.width), Math.round(box.height), label.textContent, title.textContent, title.getAttribute('data-hhr-title-words'),
      getComputedStyle(title).webkitTextFillColor, getComputedStyle(title, '::after').webkitTextFillColor !== getComputedStyle(title).webkitTextFillColor]; });
  // The card reads «Evolución», as the physician's (owner, 29-11-2026); Eloísa's «Valoración» stays for a screen reader.
  assert.deepEqual(naming, [1, 1, 'Evolución:', 'Valoración', 'Evolución', 'rgba(0, 0, 0, 0)', true],
    'El párrafo que repite el nombre de la nota queda solo para el lector de pantalla y la tarjeta se titula «Evolución» (DEC-009)');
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
          '<tr><td></td><td></td><td>Total Ingresos y egresos</td><td>0</td><td>-600</td><td>Balance Neto</td><td>-600</td></tr>' +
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
  if (revision === 'WORKTREE') await verifyShapes(browser, assets, directory);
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
