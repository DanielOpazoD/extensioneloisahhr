import { settle } from './ficha-capture-harness.mjs';

// Compare the first clinical text in each full-width table with the medication name after «Tiempo».
export const alignedTableStarts = tables => {
  const medication = tables.find(([, , , id]) => id === 'medicationEntrySection');
  return Boolean(medication && tables.every(([, heading, cell]) =>
    Math.abs(heading - medication[1]) <= 1 && Math.abs(cell - medication[1]) <= 1));
};
export const refresh = async page => {
  // The readers materialize each cut text with Eloísa's own disclosure: one refresh per commit of the host.
  for (let turn = 0; turn < 4; turn++) { await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh'))); await settle(page); }
};
export const theme = async (page, view) => { await page.evaluate(view => document.dispatchEvent(new CustomEvent('fixture-theme', {detail:view})), view); await refresh(page); };
// The border box of the ::after of each element a selector finds, as the browser lays it out: a pseudo-element has no
// box of its own in the DOM, so it is read through the DevTools protocol. Null where the element draws no ::after.
export const afterBoxes = async (page, selector) => {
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
export const read = page => page.evaluate(() => {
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
