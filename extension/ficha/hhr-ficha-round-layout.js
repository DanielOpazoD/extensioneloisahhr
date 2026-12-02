// Mark native layout branches without moving React-owned controls.
(() => {
  'use strict';
  // A card Eloísa drew with nothing in it: its section holds only the status of the read.
  // An empty card Eloísa wraps once more (Instrumentos de evaluación, read 28-11-2026) loses that wrapper, a bridge.
  const EMPTY_CARD = ':scope > section > [data-hhr-reading="status-card"]:only-child, :scope > [data-hhr-reading="status-card"]:only-child, ' +
    ':scope > [data-hhr-round="bridge"] > [data-hhr-reading="status-card"]:only-child, ' +
    ':scope > [data-hhr-round="bridge"] > section > [data-hhr-reading="status-card"]:only-child';
  const wrappedEmpty = item => {
    const wrapper = item.children.length === 1 ? item.firstElementChild : null;
    if (!wrapper?.matches('.MuiGrid-item') || wrapper.children.length !== 1) return null;
    const inner = wrapper.firstElementChild, card = inner.matches('section') && inner.children.length === 1 ? inner.firstElementChild : inner;
    return card.matches('[data-hhr-reading="status-card"]') ? wrapper : null;
  };
  const attribute = 'data-hhr-round';
  // What the sheet of the round asks about these marks, answered once per refresh on the frame itself. Asked
  // with :has() of the frame, Chrome looked through the whole round, Fármacos and its tables, each time the
  // style of the frame changed, which the packing does on every resize. Each name stands for one :has().
  const HOLDS = 'data-hhr-round-holds';
  const CARE = ':is([data-hhr-round="care"],[data-hhr-round="care-card"])';
  const LEAD = ':is([data-hhr-round="note"],[data-hhr-round="handoff"])';
  const FRAME_HOLDS = [
    ['care-item', ':scope > ' + CARE],
    ['lead-first', ':scope > :first-child' + LEAD],
    ['lead-second', ':scope > :first-child:not([data-hhr-round]) + ' + LEAD],
    ['care-rows', ':scope > ' + CARE + ' :is([data-hhr-round="care-row"],[data-hhr-round="care-card"])'],
    ['empty-peer', ':scope > [data-hhr-round="peer"] [data-hhr-reading="status-card"]'],
    ['diagnosis', ':scope > [data-hhr-round="diagnosis"]'],
    ['print', ':scope > [data-hhr-round="print"]'],
  ];
  // Marks the round reads anywhere inside it: every one of them is a mark of the layout, inside the frame.
  const FRAME_ROLES = [['vitals', ['vitals']], ['alerts', ['alerts']], ['care', ['care', 'care-card']], ['empty-request', ['empty-request']]];
  // The item right before the round that holds nothing but a grid: Eloísa's line of section links.
  const RAIL = 'data-hhr-round-rail';
  // main, when the round opens it: the frame in the first Stack of the page.
  const PAGE = 'data-hhr-round-page';
  const isLayout = node => node.matches(':is(div,section):not(.MuiCard-root,.MuiPaper-root,[role],[tabindex],[contenteditable],[hidden],[aria-hidden],[aria-label],[aria-labelledby])');
  const hasOwnText = node => [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  const controls = 'a,button,input,select,textarea,summary,[tabindex],[contenteditable],[onclick],[role=button],[role=link]';
  // A hidden part of the summary is not a section of the round. The whole page hidden from a screen reader is
  // another matter: Eloísa's menu, or any of its windows, marks everything behind it `aria-hidden` while
  // it is open, and the round behind stays as it was. Only what is hidden inside `main` counts.
  function surface(main, selector) {
    const matches = [...main.querySelectorAll(selector)].filter(el => !el.closest('dialog,[role=dialog],[hidden],main [inert],main [aria-hidden=true]'));
    const painted = matches.find(el => el.getClientRects().length);
    if (painted) return painted;
    // A duplicate for printing or a hidden panel must not become visible when
    // its wrapper takes part in the grid. A folded HHR request may be reopened.
    return matches.find(node => {
      for (let el = node; el !== main; el = el.parentElement) {
        if (!el.matches('[data-hhr-round="date"]') && getComputedStyle(el).display === 'none') return false;
      }
      return true;
    });
  }

  // While a section loads, Eloísa draws a card in its place: its title and grey bars (read 26-11-2026).
  // It stands for the section in the round, so the page is laid out before its data arrives and
  // each section then appears where it is read.
  const plain = globalThis.HhrSharedUtils.plain;
  function stand(main, ...titles) {
    for (const bar of main.querySelectorAll('.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child')) {
      const body = bar.parentElement, card = body.parentElement;
      if ([...body.children].some(el => !el.matches('.MuiSkeleton-root')) || !card.getClientRects().length ||
          card.closest('dialog,[role=dialog],[hidden],main [inert],main [aria-hidden=true]')) continue;
      const title = card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title');
      if (title && titles.includes(plain(title.textContent))) return card;
    }
    return null;
  }

  // A wrapper is disposable for layout only if every other child is the hidden
  // discharge card. Stop at independent content, actions or the edge of main.
  function branchOf(section, main, hidden) {
    const branch = [section];
    let node = section;
    while (node.parentElement && node.parentElement !== main) {
      const parent = node.parentElement;
      if (!isLayout(parent) || [...parent.children].some(child => child !== node && child !== hidden) ||
          hasOwnText(parent)) break;
      branch.push(parent);
      node = parent;
    }
    return branch;
  }

  // A nested MUI row sometimes contains both a reading card and an independent
  // printing control. Expose its layout slots to CSS, keeping the control and its
  // React parents intact. Never flatten an arbitrary card, form or text block.
  function placement(section, frame, hidden) {
    if (!section || section === frame || !frame.contains(section)) return null;
    const branch = branchOf(section, frame, hidden);
    const item = branch.at(-1), bridges = [];
    for (let el = item.parentElement; el !== frame; el = el.parentElement) {
      if (!isLayout(el) || hasOwnText(el) || (el.children.length > 1 &&
          ![...el.children].every(child => child === hidden || child.matches('.MuiGrid-item,.MuiGrid-container,section.MuiBox-root')))) return null;
      bridges.push(el);
    }
    return {item, branch, bridges};
  }

  // Keep two adjacent read-only instructions together. Each instruction can
  // also be rendered alone or in its own full-width MUI slot.
  function careSections(frame, rest, diet) {
    const sections = [rest,diet].filter(el => el && !el.querySelector(controls));
    if (sections.length === 2) {
      const parents = sections.map(el => branchOf(el, frame).at(-1).parentElement);
      if (parents[0] === parents[1] && parents[0] !== frame && isLayout(parents[0]) && parents[0].children.length === 2) {
        return [parents[0]];
      }
    }
    return sections;
  }

  function leadingLabel(row, text) {
    const label = row?.firstElementChild;
    return label?.matches('strong,b,span,p') && !label.childElementCount &&
      label.textContent.trim() === text && row.textContent.trim() !== text &&
      [...row.childNodes].find(n => n.textContent.trim()) === label ? label : null;
  }

  // Keep each instruction, its free text and its own byline in the native card.
  function careRow(section, name) {
    const card = section.matches('.MuiCard-root') ? section : section.querySelector('.MuiCard-root');
    if (!card || (card !== section && branchOf(card, section).at(-1).parentElement !== section)) return null;
    const heading = card?.querySelector(':scope > .MuiCardHeader-root > .MuiCardHeader-content > .MuiCardHeader-title');
    const body = card?.querySelector(':scope > .MuiCardContent-root');
    if (heading?.textContent.trim() !== name || !body || card.children.length !== 2) return null;
    const header = heading.parentElement.parentElement;
    if ([...header.children].some(el => el !== heading.parentElement &&
        (!el.matches('.MuiCardHeader-action') || el.textContent.trim() ||
         [...el.querySelectorAll('*')].some(child => !isLayout(child) || child.hasAttribute('aria-label')))) ||
        [...heading.parentElement.children].some(el => el !== heading && !el.matches('.MuiCardHeader-subheader'))) return null;

    // Eloísa can put its two label/value lines inside an extra Stack.
    let lines = body;
    while (lines.children.length === 1 && lines.firstElementChild.matches('div.MuiStack-root,div.MuiBox-root') &&
        ![...lines.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) {
      if (lines.firstElementChild.firstElementChild?.textContent.trim() === name + ':') break;
      lines = lines.firstElementChild;
    }
    const [value, observation] = lines.children;
    if (!value || lines.children.length > 2 ||
        [...lines.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) return null;
    const label = leadingLabel(value, name + ':');
    if (!label) {
      // A solitary read-only status needs the same compact row as an instruction.
      if (observation || value.querySelector(controls + ',img,svg,[role],[aria-live],[aria-busy=true],table') ||
          !/^no (?:se )?presenta(?:n)? .+registrad[oa]s?(?: para este paciente)?\.?$/i.test(value.textContent.trim())) return null;
      return [[card, 'care-row'], [value, 'care-empty']];
    }
    const marks = [[card, 'care-row'], [value, 'care-value'], [label, 'care-label']];
    if (observation?.textContent.trim()) {
      const prefix = leadingLabel(observation, 'Observación:');
      const valueText = observation.textContent.slice(prefix ? observation.textContent.indexOf(prefix.textContent) + prefix.textContent.length : 0).trim();
      const isPlaceholder = valueText === '-' && !observation.matches('[title],[aria-label]') &&
        !observation.querySelector('img,svg,[title],[aria-label],time');
      marks.push([observation, isPlaceholder ? 'care-placeholder' : 'care-observation']);
      if (prefix) marks.push([prefix, 'care-label']);
    }
    return marks;
  }

  // The line that holds nothing but the icon «Imprimir indicaciones», when the card of Fármacos is
  // the next thing drawn after it. With anything else in between, the line stays where Eloísa put it.
  function printLine(frame, marks) {
    const flow = parent => [...parent.children].flatMap(child => marks.get(child) === 'bridge' ? flow(child) : [child]);
    const items = flow(frame);
    const at = items.findIndex(item => {
      const button = item.children.length === 1 && item.firstElementChild;
      return button && item.matches('.MuiGrid-item') && !marks.has(item) && button.matches('button.MuiIconButton-root:enabled') &&
        !hasOwnText(item) && item.querySelectorAll(controls).length === 1 &&
        button.querySelector(':scope > svg[aria-label]')?.getAttribute('aria-label').trim().toLowerCase() === 'imprimir indicaciones';
    });
    if (at < 0) return null;
    // A folded empty section is not drawn. Anything else between the line and the card is.
    // The name of an empty Reposo under «Sin datos» is the view's own and is not drawn in the flow.
    const next = items.slice(at + 1).find(item => !marks.has(item) && !item.hasAttribute('data-hhr-round-proxy') && getComputedStyle(item).display !== 'none');
    // The button takes the room after the title. A byline there, which Eloísa does not write today, keeps it.
    // Eloísa can wrap the card in a second section of its own, #dilutionEntrySection.
    const heading = next?.querySelector(':scope > #medicationEntrySection > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-content,' +
      ':scope > #medicationEntrySection > #dilutionEntrySection:only-child > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-content');
    return heading?.querySelector(':scope > .MuiCardHeader-title') && !heading.querySelector(':scope > .MuiCardHeader-subheader')?.textContent.trim() ? items[at] : null;
  }

  function diagnosisTable(section) {
    const card = section.querySelector(':scope > .MuiCard-root');
    const tables = card?.querySelectorAll(':scope > .MuiCardContent-root table') || [];
    const headings = tables.length === 1 && tables[0].tHead?.rows.length === 1 ? [...tables[0].tHead.rows[0].cells] : [];
    return Boolean(card?.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title')) && card.children.length === 2 &&
      headings.length > 2 && headings[1].textContent.trim() === 'Diagnóstico';
  }

  function layout(main) {
    const marks = new Map();
    if (!main) return marks;
    // The discharge card also occurs on its own or before the note finishes loading.
    const date = surface(main, '#estimatedDischargeSection') || surface(main, '#estimatedDischarge');
    // Without a note yet (a nursing ficha before its first Valoración, read 28-11-2026) Eloísa draws the card
    // #evolution alone, without its section.
    const note = surface(main, '#observationEntrySection') || surface(main, '#evolution.MuiPaper-root') || stand(main, 'evolucion', 'valoracion');
    let hidden = date && branchOf(date, main).at(-1);
    // The discharge card shares the column of the note. Until it loads its place is an empty item.
    const vacant = !hidden && note?.closest('.MuiGrid-item')?.previousElementSibling;
    if (vacant && vacant.matches('.MuiGrid-item') && !vacant.childElementCount && !vacant.textContent.trim()) hidden = vacant;
    if (hidden) marks.set(hidden, 'date');
    const handoff = surface(main, '#shiftChangeEntrySection') || stand(main, 'observaciones de entrega de turno');
    if (!note || !handoff) return marks;
    const vitals = surface(main, '#vitalSignsEntry') || stand(main, 'signos vitales'), alerts = surface(main, '#alertEntrySection') || stand(main, 'alertas');
    // Without an order, Reposo is its card alone: Eloísa adds the section once there is one.
    const rest = surface(main, '#restEntrySection') || surface(main, '#rest.MuiCard-root') || stand(main, 'reposo');
    const diet = surface(main, '#nutritionOrderEntrySection') || stand(main, 'regimen');
    const requests = ['exam','surgery'].map(kind => surface(main, '[data-hhr-empty-request="' + kind + '"]')).filter(Boolean);
    const nodes = [note, handoff, vitals, alerts, rest, diet, ...requests].filter(Boolean);
    // Find the smallest shared native grid that can expose these cards. An
    // optional section inside a different view cannot invalidate a usable grid.
    let frame, left, right, score = 0;
    for (let grid = note.parentElement.closest('.MuiGrid-container'); grid && main.contains(grid);
         grid = grid.parentElement.closest('.MuiGrid-container')) {
      if (!grid.contains(handoff)) continue;
      const noteSlot = placement(note, grid, hidden), handoffSlot = placement(handoff, grid, hidden);
      if (!noteSlot || !handoffSlot || noteSlot.item === handoffSlot.item) continue;
      if (grid.querySelector('[data-hhr-ficha-sections],[role=tablist]')) continue;
      const count = nodes.filter(node => grid.contains(node)).length;
      if (count > score) {
        frame = grid; left = noteSlot; right = handoffSlot; score = count;
      }
      if (count === nodes.length) break;
    }
    if (!frame) return marks;
    function markSlot(slot, role) {
      for (const wrapper of slot.bridges) marks.set(wrapper, 'bridge');
      for (const wrapper of slot.branch.slice(1, -1)) marks.set(wrapper, role === 'note' || role === 'handoff' ? 'spacer' : 'inner');
      marks.set(slot.item, role);
    }
    marks.set(frame, 'frame');
    markSlot(left, 'note'); markSlot(right, 'handoff');
    // Signs without a measurement are an empty section: they read under «Sin datos», not as the band of signs.
    const signsEmpty = vitals?.matches('[data-hhr-reading="status-card"]') || vitals?.querySelector(':scope > [data-hhr-reading="status-card"]');
    const signs = !signsEmpty && placement(vitals, frame, hidden), notices = placement(alerts, frame, hidden);
    if (signs) markSlot(signs, 'vitals');
    if (notices) markSlot(notices, 'alerts');
    // Reposo without an order says so in a sentence (marked a status card). It keeps its place in the block
    // it shares with Régimen, out of sight, and is read under «Sin datos» with the other empty sections.
    const restEmpty = Boolean(rest && (rest.matches('[data-hhr-reading="status-card"]') || rest.querySelector('[data-hhr-reading="status-card"]')));
    const grouped = careSections(frame, frame.contains(rest) ? rest : null, frame.contains(diet) ? diet : null);
    for (const section of grouped) {
      const slot = placement(section, frame, hidden);
      if (!slot) continue;
      markSlot(slot, 'care');
      const rows = [];
      for (const [node, name] of [[rest, 'Reposo'], [diet, 'Régimen']]) {
        if (!node || !section.contains(node)) continue;
        if (node === rest && restEmpty) {
          const own = branchOf(rest, section).at(-1);
          if (own !== section) marks.set(own, 'care-hidden');
          continue;
        }
        const row = careRow(node, name);
        if (row) {
          rows.push(node);
          for (const [el, role] of row) marks.set(el, el === slot.item ? 'care-card' : role);
        }
      }
      if (rows.length === 2) {
        const stamps = rows.map(node => node.querySelector('.MuiCardHeader-subheader[data-hhr-update-label]'));
        if (stamps.every(el => el && !el.childElementCount) && stamps[0].textContent && stamps[0].textContent === stamps[1].textContent) {
          marks.set(stamps[0], 'same-stamp');
          marks.set(stamps[1], 'shared-stamp');
        }
      }
    }
    for (const request of requests) {
      const slot = placement(request, frame, hidden);
      if (slot) markSlot(slot, 'empty-request');
    }
    if (signs || notices) {
      // The diagnosis says why the patient is here. Its card opens the ones under the round when it
      // is the table Eloísa draws: a heading and one table whose second column is «Diagnóstico».
      const diagnosis = surface(main, '#diagnosisEntrySection'), loading = !diagnosis && stand(main, 'diagnostico');
      const reason = loading ? placement(loading, frame, hidden) : diagnosis && diagnosisTable(diagnosis) && placement(diagnosis, frame, hidden);
      if (reason && !reason.bridges.length) markSlot(reason, 'diagnosis');
      const printing = printLine(frame, marks);
      if (printing) marks.set(printing, 'print');
      // These are the actual CSS grid items after display:contents. Preserve
      // unrelated MUI columns, including controls next to a promoted section.
      const pendingInstruments = stand(frame, 'instrumentos de evaluacion');
      let leading = true;
      function markPeers(parent) {
        for (const child of parent.children) {
          const role = marks.get(child);
          if (role === 'bridge') markPeers(child);
          else if (role === 'note' || role === 'handoff') leading = false;
          // An empty card goes with the others under «Sin datos», wherever Eloísa draws it
          // (Instrumentos de evaluación comes before the note).
          else if (!role) {
            const wrapper = wrappedEmpty(child);
            if (wrapper) marks.set(wrapper, 'bridge');
            const placeholder = pendingInstruments && child.childElementCount === 1 && child.firstElementChild === pendingInstruments;
            marks.set(child, leading && !placeholder && !wrapper && !child.querySelector(EMPTY_CARD) ? 'before' : 'peer');
          }
        }
      }
      markPeers(frame);
    }
    return marks;
  }

  // Sibling cards belong to React. Keep them in place on the lines of a shared CSS grid: the
  // note with the handoff and the alerts beside it, the signs, the care instructions with the
  // empty requests. Cards that share a line and a column stack by their intrinsic heights.
  // A ficha arrives without jumps (owner, 29-11-2026). Eloísa fills the Resumen section by section over two or three
  // seconds, and each arrival moved what was already drawn (measured on the page 29-11-2026: alerts 235 px down, the
  // signs 192, the empty sections 800 up). The first time a ficha opens loading, its round is laid out as always but
  // not drawn: a still shape of the Resumen holds its place until no placeholder of Eloísa is left and the round has
  // not changed for STILL ms, or ARRIVAL_MOST ms have passed (2.5 s: the owner found 3 s long). Then all of it is drawn
  // at once, where it stays.
  const ARRIVING = 'data-hhr-round-arriving', STILL = 200, ARRIVAL_MOST = 2500;
  const LOADING = '.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child';
  function create() {
    let previous = new Map(), frame, stacks = [], halves = [], peers = [], requests = [], placed = [], signs = null, lead = null, fill = null, pending = 0;
    let arrival = null;
    function settleArrival() {
      if (!arrival || arrival.done) return;
      if (arrival.timer) { clearTimeout(arrival.timer); arrival.timer = 0; }
      const held = arrival.round;
      const loading = Boolean(held.querySelector(LOADING));
      const shape = loading + ' ' + held.childElementCount + ' ' + Math.round(held.getBoundingClientRect().height);
      const now = Date.now();
      if (shape !== arrival.shape) { arrival.shape = shape; arrival.still = now; }
      const capLeft = ARRIVAL_MOST - (now - arrival.since);
      const stillLeft = STILL - (now - arrival.still);
      if ((!loading && stillLeft <= 0) || capLeft <= 0) {
        arrival.done = true;
        held.removeAttribute(ARRIVING);
        return;
      }
      const nextWait = loading ? Math.min(200, capLeft) : Math.max(16, Math.min(stillLeft, capLeft));
      arrival.timer = setTimeout(settleArrival, nextWait);
    }
    function arrive(round) {
      if (!round || arrival?.round !== round || arrival.page !== location.pathname) {
        if (arrival) { clearTimeout(arrival.timer); arrival.round.removeAttribute(ARRIVING); }
        // Only a ficha that opens loading waits: one already drawn (a return, another tab) is shown as it is.
        arrival = round ? { round, page:location.pathname, since:Date.now(), shape:'', still:0, done:!round.querySelector(LOADING), timer:0 } : null;
        if (!arrival || arrival.done) return;
        round.setAttribute(ARRIVING, '');
      }
      if (!arrival.done) settleArrival();
    }
    const desktop = globalThis.matchMedia?.('(min-width:1100px)');
    // Updating margins does not resize the observed border boxes. Repack before paint.
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(pack) : null;
    // A card can insert another control from its own ResizeObserver, after this observer measured it.
    let stopContent = [];
    const clearContentWatches = () => { while (stopContent.length) stopContent.pop()(); };
    const watchContent = item => {
      const opts = { childList: true, subtree: true };
      const hub = globalThis.HhrDomObserverHub?.watchElement;
      if (hub) { stopContent.push(hub(item, pack, opts)); return; }
      const fb = new MutationObserver(pack); fb.observe(item, opts); stopContent.push(() => fb.disconnect());
    };
    function schedule() {
      if (frame && !pending) pending = requestAnimationFrame(() => { pending = 0; pack(); });
    }
    function set(el, name, value) {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    }
    function pack() {
      if (!frame?.isConnected || !desktop?.matches) return;
      let leadingRows = 0, used = 0;
      for (const [peer, role] of peers) {
        let span = 12;
        const fraction = getComputedStyle(peer).flexBasis;
        if (/^\d+(?:\.\d+)?%$/.test(fraction)) span = Math.max(1, Math.min(12, Math.round(parseFloat(fraction) * 12 / 100)));
        else {
          for (const [size,min] of [['xs',0],['sm',600],['md',900],['lg',1200],['xl',1536]]) {
            const width = [...peer.classList].find(name => name.startsWith('MuiGrid-grid-' + size + '-'))?.split('-').at(-1);
            if (+width >= 1 && +width <= 12 && innerWidth >= min) span = +width;
          }
        }
        if (span !== 12 || peer.style.getPropertyValue('--hhr-round-span')) set(peer, '--hhr-round-span', String(span));
        // A leading row docked on the section links takes no line of the round.
        if (role === 'before' && peer.getClientRects().length) {
          if (!used || used + span > 12) { leadingRows++; used = 0; }
          used = (used + span) % 12;
        }
      }
      set(frame, '--hhr-round-line', String(leadingRows + 1));
      const offsets = new Map();
      for (const stack of stacks) {
        let top = 0;
        for (const item of stack) {
          offsets.set(item, top);
          top += item.getBoundingClientRect().height;
        }
      }
      for (const [el, top] of offsets) set(el, '--hhr-round-offset', top + 'px');
      // A brief note still ends where the cards beside it end: it takes at least the handoff and the least
      // the alerts can be. It reads the height of neither as they are drawn, so they cannot chase each other.
      // What the list of alerts needs to be read whole: the card around it and its rows, read from the rows
      // themselves, never from the height the list has been given.
      const list = fill?.querySelector('#alertEntrySection > .MuiCard-root > .MuiCardContent-root > .MuiBox-root:first-child');
      const listed = list && list.childElementCount ? list.lastElementChild.getBoundingClientRect().bottom - list.firstElementChild.getBoundingClientRect().top : 0;
      if (list) set(fill, '--hhr-round-need', Math.ceil(fill.getBoundingClientRect().height - list.getBoundingClientRect().height + listed) + 'px');
      else fill?.style.removeProperty('--hhr-round-need');
      const beside = stacks[1].filter(item => item !== fill).reduce((sum, item) => sum + item.getBoundingClientRect().height, 0);
      const floor = beside + (fill ? parseFloat(getComputedStyle(fill).minBlockSize) || 0 : 0);
      // The card of the note sits inside its item: what the item adds around it is not asked of the card.
      const card = lead && [...lead.querySelectorAll('.MuiCard-root')].find(el => el.getClientRects().length);
      const around = card ? lead.getBoundingClientRect().height - card.getBoundingClientRect().height : 0;
      if (lead) set(lead, '--hhr-round-floor', Math.max(0, floor - around) + 'px');
      // The side column ends where the note ends: its last card takes the height the handoff leaves.
      // The note never reads the height of that card, so the two cannot chase each other.
      if (fill) set(fill, '--hhr-round-fill', Math.max(0, lead.getBoundingClientRect().height - offsets.get(fill)) + 'px');
      // With signs, two columns on their line. At the start the signs and, under them, the care
      // instructions. At the end a heading and the sections without records or without permission, two
      // to a row, in the order Eloísa gives them. Every item sits on the same line of the grid: this
      // stacks each column, so that neither card is stretched to the height of the other column.
      const drawn = el => el.getBoundingClientRect().height > 0;
      const hasSigns = Boolean(signs && drawn(signs));
      const tiles = [...requests, ...peers.filter(([, role]) => role === 'peer').map(([el]) => el).filter(el =>
        el.querySelector(EMPTY_CARD))]
        .filter(drawn).sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      const hasCare = stacks[2].some(drawn);
      const fullTiles = !hasSigns && !hasCare && tiles.length > 0;
      const care = hasCare && (hasSigns || tiles.length > 0) ? 1 : 0;
      const side = [care && 'care', tiles.length && 'tiles', fullTiles && 'full'].filter(Boolean).join(' ');
      const release = tile => {
        for (const name of ['data-hhr-round-tile', 'data-hhr-round-state', 'data-hhr-round-wrap']) tile.removeAttribute(name);
        for (const name of ['--hhr-round-tile', '--hhr-round-tile-x']) tile.style.removeProperty(name);
      };
      for (const tile of placed) if (!tiles.includes(tile)) release(tile);
      placed = tiles;
      if (!side) { frame.removeAttribute('data-hhr-round-side'); frame.style.removeProperty('--hhr-round-under'); return; }
      if (frame.getAttribute('data-hhr-round-side') !== side) frame.setAttribute('data-hhr-round-side', side);
      // The sections are read by their state, one group per state: first those without records (or without
      // requests), then those that cannot be seen. A group is its state once, then the names of its sections
      // one after the other, wrapping under the first name. The owner asked for the group in two lines.
      const denied = tile => Boolean(tile.querySelector('[data-hhr-reading="status-denied"]'));
      const ordered = [...tiles.filter(tile => !denied(tile)), ...tiles.filter(denied)];
      const attr = (el, name, value) => { if (value === null) el.removeAttribute(name); else if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
      ordered.forEach((tile, at) => {
        const state = denied(tile) ? 'denied' : 'none';
        attr(tile, 'data-hhr-round-tile', !at || denied(ordered[at - 1]) !== denied(tile) ? 'lead' : 'item');
        attr(tile, 'data-hhr-round-state', state);
      });
      // Positions are read once every tile has its own width. The first line starts under the heading.
      const gap = parseFloat(getComputedStyle(frame).rowGap) || 0;
      const colGap = parseFloat(getComputedStyle(frame).columnGap) || 0;
      const inset = parseFloat(getComputedStyle(frame).getPropertyValue('--hhr-round-inset')) || 16;
      const frameBox = frame.getBoundingClientRect();
      const start = hasSigns
        ? signs.getBoundingClientRect().right + colGap
        : (fullTiles ? frameBox.left : frameBox.left + (frameBox.width + colGap) / 2);
      const end = frameBox.right - inset;
      const step = 16;
      let top = tiles.length ? parseFloat(getComputedStyle(frame, '::before').height) || 20 : 0;
      let x = 0, line = 0, indent = inset;
      for (const tile of ordered) {
        const box = tile.getBoundingClientRect();
        let wrap = false;
        if (tile.getAttribute('data-hhr-round-tile') === 'lead') {
          if (line) top += line + 2;
          x = inset; line = 0;
          // Its state is read first, in a column of its own: every name of the group starts after it.
          const label = tile.querySelector(':is([data-hhr-reading="status-message"],[data-hhr-reading="status-denied"])');
          indent = inset + (label ? label.getBoundingClientRect().right - box.left + 10 : 0);
        } else if (start + x + step + box.width > end && x > indent) {
          top += line + 2; x = indent; line = 0; wrap = true;
        } else x += step;
        attr(tile, 'data-hhr-round-wrap', wrap ? '' : null);
        set(tile, '--hhr-round-tile', top + 'px');
        set(tile, '--hhr-round-tile-x', x + 'px');
        x += box.width; line = Math.max(line, box.height);
      }
      set(frame, '--hhr-round-under', hasSigns ? signs.getBoundingClientRect().height + gap + 'px' : '0px');
      if (arrival && !arrival.done) settleArrival();
    }
    function resetColumns() {
      if (pending) cancelAnimationFrame(pending);
      pending = 0;
      resize?.disconnect();
      clearContentWatches();
      if (frame) {
        desktop?.removeEventListener('change', schedule);
        frame.removeAttribute('data-hhr-round-columns');
        frame.removeAttribute('data-hhr-round-side');
        frame.style.removeProperty('--hhr-round-line');
        frame.style.removeProperty('--hhr-round-under');
      }
      for (const tile of placed) {
        for (const name of ['data-hhr-round-tile', 'data-hhr-round-state', 'data-hhr-round-wrap']) tile.removeAttribute(name);
        for (const name of ['--hhr-round-tile', '--hhr-round-tile-x']) tile.style.removeProperty(name);
      }
      placed = [];
      for (const item of stacks.flat()) item.style.removeProperty('--hhr-round-offset');
      lead?.style.removeProperty('--hhr-round-floor');
      fill?.style.removeProperty('--hhr-round-fill');
      fill?.style.removeProperty('--hhr-round-need');
      for (const item of halves) item.removeAttribute('data-hhr-round-half');
      for (const [peer] of peers) peer.style.removeProperty('--hhr-round-span');
      stacks = []; halves = []; peers = []; requests = []; signs = lead = fill = frame = null;
    }
    // The name of an empty Reposo under «Sin datos»: a tile of the view, hidden from a screen reader, which
    // reads Eloísa's own sentence where it stays. It follows the block of Reposo and Régimen in the page.
    const proxy = document.createElement('div');
    proxy.setAttribute('data-hhr-round-proxy', 'rest');
    proxy.setAttribute('aria-hidden', 'true');
    proxy.innerHTML =
      '<div data-hhr-reading="status-card" data-hhr-status-layout="inline">' +
      '<span class="MuiCardHeader-title">Reposo</span><p data-hhr-reading="status-message"></p></div>';
    const ROUND_SECTION_IDS = new Set([
      'vitalSignsEntry', 'alertEntrySection', 'medicationEntrySection',
      'freeIndicationEntrySection', 'diagnosisEntrySection', 'procedureOrderEntrySection',
      'inputOutputHydricBalanceEntrySection', 'procedureEntrySection', 'referralRequestEntrySection',
      'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection',
    ]);
    const ORDER_BLEED_IDS = new Set([
      'medicationEntrySection', 'dilutionEntrySection',
      'freeIndicationEntrySection', 'procedureOrderEntrySection',
    ]);
    const TABLE_BLEED_IDS = new Set([
      'procedureEntrySection', 'referralRequestEntrySection', 'diagnosisTestEntrySection',
      'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection',
    ]);
    const isTableNode = el => Boolean(
      el && (
        el.matches('table,.MuiTableContainer-root') ||
        (el.matches('.MuiPaper-root') && el.childElementCount === 1 &&
          el.firstElementChild.matches('.MuiTableContainer-root') &&
          el.firstElementChild.querySelector(':scope > table'))
      )
    );
    const isOrderBleedBody = body => {
      const kids = body ? [...body.children] : [];
      if (!kids.length) return false;
      let start = 0;
      let end = kids.length;
      if (kids[start].matches('[data-hhr-reading="order-validator"]')) start += 1;
      if (end - start > 1 && kids[end - 1].matches('form')) end -= 1;
      return end - start === 1 && isTableNode(kids[start]);
    };
    const setSurfaceAttr = (map, el, name, value) => {
      if (!el) return;
      let attrs = map.get(el);
      if (!attrs) {
        attrs = new Map();
        map.set(el, attrs);
      }
      attrs.set(name, value);
    };
    let held = null, railed = null, paged = null, previousSurfaceAttrs = new Map();
    function markRoundSurfaces(round) {
      const attrs = new Map();
      if (round) {
        const directChildren = [...round.children];
        const noteIdx = directChildren.findIndex(el => el.getAttribute(attribute) === 'note');
        const handoffIdx = directChildren.findIndex(el => el.getAttribute(attribute) === 'handoff');
        const leadStop = noteIdx >= 0 && handoffIdx >= 0 ? Math.min(noteIdx, handoffIdx) : -1;
        for (let i = 0; i < directChildren.length; i += 1) {
          const child = directChildren[i];
          if (i < leadStop) setSurfaceAttr(attrs, child, 'data-hhr-round-lead-before', '');
          if (child.matches('.MuiGrid-item') && child.childElementCount === 1 &&
              ROUND_SECTION_IDS.has(child.firstElementChild.id)) {
            setSurfaceAttr(attrs, child, 'data-hhr-round-item', 'section');
          }
          const role = child.getAttribute(attribute);
          if (role === 'before' && child.matches('.MuiGrid-item') &&
              child.querySelector(':scope > [data-hhr-update-label]') && child.querySelector('form input')) {
            setSurfaceAttr(attrs, child, 'data-hhr-round-before', 'daily-form');
          }
          if ((role === 'peer' || role === 'empty-request') && child.querySelector(EMPTY_CARD)) {
            setSurfaceAttr(attrs, child, 'data-hhr-round-empty', child.querySelector('label') ? 'filtered' : '');
          }
          if (role === 'note') {
            for (const cell of child.querySelectorAll('.MuiGrid-item')) {
              if (cell.querySelector('#observationEntrySection')) setSurfaceAttr(attrs, cell, 'data-hhr-round-note-cell', '');
            }
          }
        }
        for (const care of round.querySelectorAll(CARE)) {
          if (care.querySelector('[data-hhr-round="care-row"]')) setSurfaceAttr(attrs, care, 'data-hhr-round-care', 'rows');
          for (const grid of care.querySelectorAll('.MuiGrid-container')) {
            const tokens = [];
            if (grid.querySelector(':scope > .MuiGrid-item [data-hhr-round="care-row"]')) {
              tokens.push('rows');
              for (const item of grid.children) {
                if (item.matches('.MuiGrid-item') && item.querySelector('[data-hhr-round="care-empty"]')) {
                  setSurfaceAttr(attrs, item, 'data-hhr-round-care-item', 'empty');
                }
              }
            }
            if (grid.querySelector(':scope > [data-hhr-round="care-hidden"]')) tokens.push('hidden');
            if (tokens.length) setSurfaceAttr(attrs, grid, 'data-hhr-round-care-grid', tokens.join(' '));
          }
        }
        for (const grid of round.querySelectorAll('.MuiGrid-container')) {
          if (!attrs.get(grid)?.has('data-hhr-round-care-grid') && grid.querySelector(':scope > [data-hhr-round="care-hidden"]')) {
            setSurfaceAttr(attrs, grid, 'data-hhr-round-care-grid', 'hidden');
          }
        }
        for (const card of round.querySelectorAll('[data-hhr-round="care-card"], [data-hhr-round="care-row"]')) {
          if (card.querySelector('.MuiCardHeader-subheader[data-hhr-update-label]:not([data-hhr-round="same-stamp"])')) {
            setSurfaceAttr(attrs, card, 'data-hhr-round-care-stamp', '');
          }
          for (const wrap of card.querySelectorAll('.MuiCardContent-root :is(.MuiStack-root,.MuiBox-root)')) {
            if (wrap.querySelector(':scope > [data-hhr-round="care-value"]')) {
              setSurfaceAttr(attrs, wrap, 'data-hhr-round-care-wrap', 'value');
            }
          }
          for (const box of card.querySelectorAll(':is([data-hhr-round="care-value"],[data-hhr-round="care-observation"]) > .MuiBox-root')) {
            if (box.childElementCount === 1 && box.firstElementChild.matches('.MuiTypography-root')) {
              setSurfaceAttr(attrs, box, 'data-hhr-round-care-wrap', 'inline-text');
            }
          }
        }
        for (const statusCard of round.querySelectorAll('[data-hhr-reading="status-card"]')) {
          const action = statusCard.querySelector(':scope > .MuiCardHeader-root > .MuiCardHeader-action');
          if (action?.querySelector('[data-hhr-reading-toggle="suspended"]')) {
            setSurfaceAttr(attrs, action, 'data-hhr-round-action', 'suspended');
          }
          for (const kid of statusCard.children) {
            if (kid.querySelector('[data-hhr-reading="status-message"],[data-hhr-reading="status-denied"]')) {
              setSurfaceAttr(attrs, kid, 'data-hhr-round-status-slot', '');
            }
          }
        }
        const vitalGrid = round.querySelector('[data-hhr-round="vitals"] #vitalSignsEntry [data-hhr-reading="vital-grid"]');
        if (vitalGrid) {
          const tiles = [...vitalGrid.children].filter(el => el.matches('[data-hhr-reading="vital-tile"]'));
          const tokens = [];
          if (tiles.length >= 9) tokens.push('ge9');
          if (tiles.length === 9 && tiles[0]?.querySelector('[data-hhr-reading="vital-pam"]')) tokens.push('pam9');
          if (tokens.length) setSurfaceAttr(attrs, vitalGrid, 'data-hhr-round-vital-grid', tokens.join(' '));
        }
        for (const block of round.querySelectorAll('[data-hhr-round="note"] #evolution [data-hhr-evolution-block]:not([data-hhr-evo-duplicate])')) {
          if (block.querySelector(':scope > [data-hhr-note-text]')) {
            setSurfaceAttr(attrs, block, 'data-hhr-round-note-block', '');
            for (const box of block.children) {
              if (box.matches('.MuiBox-root') && box.childElementCount === 1 && box.firstElementChild.matches('button[data-hhr-note-disclosure]')) {
                setSurfaceAttr(attrs, box, 'data-hhr-round-note-toggle', '');
              }
            }
          }
        }
        for (const stack of round.querySelectorAll('[data-hhr-round="diagnosis"] #diagnosisEntrySection > .MuiCard-root td > .MuiStack-root')) {
          if (stack.querySelector(':scope > .MuiBox-root + .MuiTypography-root')) setSurfaceAttr(attrs, stack, 'data-hhr-round-diag-stack', '');
        }
        for (const stack of round.querySelectorAll('[data-hhr-round="alerts"] #alertEntrySection > .MuiCard-root > .MuiCardContent-root > .MuiStack-root')) {
          if (stack.querySelector('[data-hhr-reading-toggle="alert"]')) setSurfaceAttr(attrs, stack, 'data-hhr-round-alert-toggle', '');
        }
        const med = round.querySelector('#medicationEntrySection');
        if (med && med.childElementCount === 1 && med.firstElementChild.id === 'dilutionEntrySection' &&
            med.firstElementChild.childElementCount === 1 &&
            med.firstElementChild.firstElementChild.matches('.MuiCard-root')) {
          setSurfaceAttr(attrs, med, 'data-hhr-round-section', 'wrap');
        }
        for (const id of [...ROUND_SECTION_IDS, 'dilutionEntrySection']) {
          for (const sec of round.querySelectorAll('#' + id)) {
            if (sec.childElementCount !== 1) continue;
            const only = sec.firstElementChild;
            if (only.matches('.MuiCard-root:not([data-hhr-reading="status-card"])')) {
              setSurfaceAttr(attrs, sec, 'data-hhr-round-section', 'card');
              const heading = only.querySelector(':scope > .MuiCardHeader-root > .MuiCardHeader-content');
              if (heading?.querySelector(':scope > [data-hhr-update-label]')) {
                setSurfaceAttr(attrs, heading, 'data-hhr-round-heading', 'updated');
              }
              if (TABLE_BLEED_IDS.has(id)) {
                const body = only.querySelector(':scope > .MuiCardContent-root');
                if (body?.querySelector('table')) {
                  setSurfaceAttr(attrs, body, 'data-hhr-round-bleed', 'table');
                  for (const part of body.children) {
                    if (!part.matches('table,.MuiTableContainer-root') && !part.querySelector('table')) {
                      setSurfaceAttr(attrs, part, 'data-hhr-round-inset', '');
                    }
                  }
                }
              }
            }
            if (ORDER_BLEED_IDS.has(id) && only.matches('.MuiCard-root')) {
              const body = only.querySelector(':scope > .MuiCardContent-root');
              if (isOrderBleedBody(body)) setSurfaceAttr(attrs, body, 'data-hhr-round-bleed', 'orders');
            }
            if ((id === 'diagnosisEntrySection' || id === 'procedureOrderEntrySection') &&
                only.matches('[data-hhr-reading="status-card"]')) {
              setSurfaceAttr(attrs, sec, 'data-hhr-round-section', 'empty');
            }
          }
        }
      }
      for (const [el, prevMap] of previousSurfaceAttrs) {
        const nextMap = attrs.get(el);
        for (const name of prevMap.keys()) {
          if (!nextMap || !nextMap.has(name)) el.removeAttribute(name);
        }
      }
      for (const [el, nextMap] of attrs) {
        const prevMap = previousSurfaceAttrs.get(el);
        for (const [name, value] of nextMap) {
          if (!prevMap || prevMap.get(name) !== value) el.setAttribute(name, value);
        }
      }
      previousSurfaceAttrs = attrs;
    }
    function hold(next) {
      const round = [...next].find(([, role]) => role === 'frame')?.[0] || null;
      if (held && held !== round) {
        held.removeAttribute(HOLDS);
        held.style.removeProperty('--hhr-table-top');
      }
      held = round;
      const stack = round?.parentElement;
      const page = stack?.matches('.MuiStack-root:first-child') && stack.parentElement?.matches('main') ? stack.parentElement : null;
      if (paged && paged !== page) paged.removeAttribute(PAGE);
      if (page && page !== paged) page.setAttribute(PAGE, '');
      paged = page;
      const before = round?.previousElementSibling;
      const rail = before?.matches('.MuiGrid-item') && before.childElementCount === 1 && before.firstElementChild.matches('.MuiGrid-container') ? before : null;
      if (railed && railed !== rail) railed.removeAttribute(RAIL);
      if (rail && rail !== railed) rail.setAttribute(RAIL, '');
      railed = rail;
      markRoundSurfaces(round);
      if (!round) return;
      const roles = new Set(next.values());
      const names = [...FRAME_HOLDS.filter(([, selector]) => round.querySelector(selector)),
        ...FRAME_ROLES.filter(([, values]) => values.some(value => roles.has(value)))].map(([name]) => name).join(' ');
      if (round.getAttribute(HOLDS) !== names) round.setAttribute(HOLDS, names);
    }
    function refresh(main) {
      const next = layout(main);
      const empty = [...next].find(([, role]) => role === 'care-hidden')?.[0];
      const holder = empty && [...next].find(([el, role]) => (role === 'care' || role === 'care-card') && el.contains(empty))?.[0];
      if (holder?.parentElement && next.get(holder.parentElement) === 'frame') {
        if (proxy.previousElementSibling !== holder) holder.after(proxy);
        next.set(proxy, 'peer');
      } else proxy.remove();
      for (const el of previous.keys()) if (!next.has(el)) el.removeAttribute(attribute);
      for (const [el, value] of next) if (previous.get(el) !== value) el.setAttribute(attribute, value);
      hold(next);
      arrive([...next].find(([, role]) => role === 'frame')?.[0] || null);
      const changed = previous.size !== next.size || [...next].some(([el, role]) => previous.get(el) !== role);
      previous = next;
      // Packed now: the caller runs before the paint, and a frame later a card would be seen out of place.
      if (!changed && frame) { pack(); return; }
      resetColumns();
      const roles = new Map([...next].map(([el, role]) => [role, el]));
      if ((!roles.has('vitals') && !roles.has('alerts')) || !resize || !desktop) return;
      frame = roles.get('frame');
      const note = roles.get('note'), handoff = roles.get('handoff');
      const items = (...roles) => [...next].filter(([,value]) => roles.includes(value)).map(([el]) => el);
      peers = [...next].filter(([,role]) => role === 'peer' || role === 'before');
      // Two requests without records share their end of the last line of the round.
      requests = items('empty-request');
      signs = roles.get('vitals') || null;
      halves = requests.length === 2 ? requests : [];
      halves.forEach((item, index) => item.setAttribute('data-hhr-round-half', index ? 'end' : 'start'));
      // The signs and the requests take a line of the grid each. The handoff and the alerts share the
      // line of the note, and two care instructions drawn apart share theirs.
      const alerts = items('alerts');
      stacks = [[note], [handoff, ...alerts], items('care', 'care-card')];
      lead = note; fill = alerts.at(-1) || null;
      frame.setAttribute('data-hhr-round-columns','');
      desktop.addEventListener('change', schedule);
      // The signs head a column of their own: what is under them follows their height.
      for (const item of [...stacks.flat(), ...(signs ? [signs] : [])]) {
        resize.observe(item, {box:'border-box'});
        watchContent(item);
      }
      pack();
    }
    function tableScrollPort() {
      for (let parent = held.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (/^(auto|scroll|hidden)$/.test(getComputedStyle(parent).overflowY)) return parent;
      }
      return null;
    }
    function placeTableHeads(edge) {
      if (!held?.isConnected || !desktop?.matches) return;
      const scrollPort = tableScrollPort();
      const top = scrollPort ? edge - scrollPort.getBoundingClientRect().top - scrollPort.clientTop : edge;
      set(held, '--hhr-table-top', Math.max(0, top) + 'px');
    }
    function revealTableControl(control) {
      if (!held?.contains(control) || !desktop?.matches) return;
      const head = control.closest?.('tbody')?.closest('table')?.tHead;
      if (!head || getComputedStyle(head).containerName !== 'hhr-treatment-head') return;
      // A control under a sticky heading can be inside the viewport, so native focus scrolling leaves it hidden.
      const room = control.getBoundingClientRect().top - head.getBoundingClientRect().bottom;
      if (room < 0) (tableScrollPort() || window).scrollBy({top:room - 4, behavior:'instant'});
    }
    // For a caller that changes the position of the tabs or which leading rows take a line.
    return {refresh, clear:() => refresh(null), repack:pack, placeTableHeads, revealTableControl};
  }
  globalThis.HhrFichaRoundLayout = Object.freeze({create});
})();
