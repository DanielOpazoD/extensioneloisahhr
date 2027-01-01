// Pure read-only DOM recognizer for the native clinical summary round.
// Classifies native layout branches without moving React-owned controls or writing attributes.
(() => {
  'use strict';
  // A card Eloísa drew with nothing in it: its section holds only the status of the read.
  // An empty card Eloísa wraps once more (Instrumentos de evaluación, read 28-11-2026) loses that wrapper, a bridge.
  const EMPTY_CARD = ':scope > section > [data-hhr-reading="status-card"]:only-child, :scope > [data-hhr-reading="status-card"]:only-child, ' +
    ':scope > [data-hhr-round="bridge"] > [data-hhr-reading="status-card"]:only-child, ' +
    ':scope > [data-hhr-round="bridge"] > section > [data-hhr-reading="status-card"]:only-child';
  const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
  const wrappedEmpty = item => {
    const wrapper = item.children.length === 1 ? item.firstElementChild : null;
    if (!wrapper?.matches(GRID_ITEM) || wrapper.children.length !== 1) return null;
    const inner = wrapper.firstElementChild, card = inner.matches('section') && inner.children.length === 1 ? inner.firstElementChild : inner;
    return card.matches('[data-hhr-reading="status-card"]') ? wrapper : null;
  };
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
  const FRAME_ROLES = [
    ['handoff', ['handoff']], ['vitals', ['vitals']], ['alerts', ['alerts']],
    ['exam', ['physical-exam', 'nurse-exam']],
    ['nurse-exam', ['nurse-exam']], ['physical-exam', ['physical-exam']],
    ['care', ['care', 'care-card']], ['empty-request', ['empty-request']],
  ];
  // The item right before the round that holds nothing but a grid: Eloísa's line of section links.
  const RAIL = 'data-hhr-round-rail';
  // main, when the round opens it: the frame in the first Stack of the page.
  const PAGE = 'data-hhr-round-page';
  const NON_LAYOUT = '.MuiCard-root,.MuiPaper-root,[role],[tabindex],[contenteditable],[hidden],[aria-hidden],[aria-label],[aria-labelledby]';
  const isLayout = node => node.matches(':is(div,section):not(' + NON_LAYOUT + ')');
  const hasOwnText = node => [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  const controls = 'a,button,input,select,textarea,summary,[tabindex],[contenteditable],[onclick],[role=button],[role=link]';
  // Read-only visibility snapshot taken before summary writes to avoid forcing layout mid-refresh.
  // 2 = painted (getClientRects > 0), 1 = collapsed only by data-hhr-round="date", 0 = hidden.
  function surfaceState(node, main) {
    if (node.getClientRects().length) return 2;
    for (let el = node; el && el !== main; el = el.parentElement) {
      if (!el.matches('[data-hhr-round="date"]') && getComputedStyle(el).display === 'none') return 0;
    }
    return 1;
  }
  function measureVisibility(main) {
    const states = new WeakMap();
    if (!main) return states;
    const selector = 'section[id],.MuiCard-root,.MuiPaper-root[id],' +
      '.MuiGrid-container > .MuiGrid-item,.MuiGrid-container > .MuiGrid-root:not(.MuiGrid-container)';
    for (const node of main.querySelectorAll(selector)) {
      states.set(node, surfaceState(node, main));
    }
    for (const title of main.querySelectorAll('.MuiCardHeader-root .MuiCardHeader-title')) {
      const card = title.closest('.MuiCardHeader-root')?.parentElement;
      if (card?.matches('.MuiPaper-root') && !states.has(card)) states.set(card, surfaceState(card, main));
    }
    return states;
  }
  // A hidden part of the summary is not a section of the round. The whole page hidden from a screen reader is
  // another matter: Eloísa's menu, or any of its windows, marks everything behind it `aria-hidden` while
  // it is open, and the round behind stays as it was. Only what is hidden inside `main` counts.
  const SIMPLE_ID = /^#[\w-]+$/;
  const EXCLUDED = 'dialog,[role=dialog],[hidden],main [inert],main [aria-hidden=true]';
  function surface(main, selector, visibility, root = main) {
    const state = el => (visibility?.has(el) ? visibility.get(el) : surfaceState(el, root));
    if (SIMPLE_ID.test(selector)) {
      const fast = document.getElementById(selector.slice(1));
      if (fast && main.contains(fast) && !fast.closest(EXCLUDED) && state(fast) === 2) return fast;
    }
    const matches = [...main.querySelectorAll(selector)].filter(el => !el.closest(EXCLUDED));
    const painted = matches.find(el => state(el) === 2);
    if (painted) return painted;
    // A duplicate for printing or a hidden panel must not become visible when
    // its wrapper takes part in the grid. A folded HHR request may be reopened.
    return matches.find(node => state(node) > 0);
  }

  // While a section loads, Eloísa draws a card in its place: its title and grey bars (read 26-11-2026).
  // It stands for the section in the round, so the page is laid out before its data arrives and
  // each section then appears where it is read.
  const CARD_SURFACE = '.MuiCard-root,.MuiPaper-root';
  const plain = globalThis.HhrSharedUtils.plain;
  function buildStandIndex(scope, visibility) {
    const map = new Map();
    if (!scope?.getElementsByClassName('MuiSkeleton-root')[0]) return map;
    const standSel = ':is(.MuiCard-root,.MuiPaper-root) > .MuiCardContent-root > .MuiSkeleton-root:first-child';
    for (const bar of scope.querySelectorAll(standSel)) {
      const body = bar.parentElement, card = body.parentElement;
      const painted = visibility?.has(card) ? visibility.get(card) === 2 : card.getClientRects().length > 0;
      if ([...body.children].some(el => !el.matches('.MuiSkeleton-root')) || !painted ||
          card.closest('dialog,[role=dialog],[hidden],main [inert],main [aria-hidden=true]')) continue;
      const title = card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title');
      if (!title) continue;
      const key = plain(title.textContent);
      if (key && !map.has(key)) map.set(key, card);
    }
    return map;
  }
  function buildTitledIndex(main, visibility) {
    const map = new Map();
    for (const title of main.querySelectorAll('.MuiCardHeader-root .MuiCardHeader-title')) {
      const header = title.closest('.MuiCardHeader-root');
      const card = header?.parentElement;
      if (!card?.matches(CARD_SURFACE) || card.parentElement?.closest('.MuiCard-root') || card.closest('table')) continue;
      const state = visibility?.has(card) ? visibility.get(card) : surfaceState(card, main);
      if (state <= 0 || card.closest(EXCLUDED + ',#hhr-prescription-print-modal,[data-hhr-instrument-scores]')) continue;
      const key = plain(title.textContent);
      if (!key) continue;
      map.set(key, map.has(key) ? false : card);
    }
    return map;
  }
  function pickIndexed(index, titles) {
    let match = null;
    for (const key of titles) {
      if (!index.has(key)) continue;
      const card = index.get(key);
      if (card === false || match) return null;
      match = card;
    }
    return match;
  }

  // A wrapper is disposable for layout only if every other child is the hidden
  // discharge card. Stop at independent content, actions or the edge of main.
  function branchOf(section, main, hidden, stopAtContainer = false) {
    const branch = [section];
    let node = section;
    while (node.parentElement && node.parentElement !== main) {
      const parent = node.parentElement;
      if (stopAtContainer && parent.matches('.MuiGrid-container,.MuiStack-root')) break;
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
          ![...el.children].every(child =>
            child === hidden || child.matches('.MuiGrid-item,.MuiGrid-container,.MuiGrid-root,section.MuiBox-root')))) return null;
      bridges.push(el);
    }
    return {item, branch, bridges};
  }

  // Keep two adjacent read-only instructions together. Each instruction can
  // also be rendered alone or in its own full-width MUI slot.
  function careSections(frame, rest, diet) {
    const sections = [rest, diet].filter(el => el && !el.querySelector(controls));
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
          !globalThis.HhrEloisaMap.isEmptyCare(value, name)) return null;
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
  function printLine(frame, marks, visibility) {
    const flow = parent => [...parent.children].flatMap(child => marks.get(child) === 'bridge' ? flow(child) : [child]);
    const items = flow(frame);
    const at = items.findIndex(item => {
      const button = item.children.length === 1 && item.firstElementChild;
      return button && item.matches(GRID_ITEM) && !marks.has(item) && button.matches('button.MuiIconButton-root:enabled') &&
        !hasOwnText(item) && item.querySelectorAll(controls).length === 1 &&
        button.querySelector(':scope > svg[aria-label]')?.getAttribute('aria-label').trim().toLowerCase() === 'imprimir indicaciones';
    });
    if (at < 0) return null;
    // A folded empty section is not drawn. Anything else between the line and the card is.
    // The name of an empty Reposo under «Sin datos» is the view's own and is not drawn in the flow.
    const next = items.slice(at + 1).find(item => !marks.has(item) && !item.hasAttribute('data-hhr-round-proxy') &&
      item.getAttribute('data-hhr-daily-report') !== 'closed' && !item.hasAttribute('data-hhr-orders-report') &&
      (visibility?.has(item) ? visibility.get(item) > 0 : getComputedStyle(item).display !== 'none'));
    // The button takes the room after the title. A byline there, which Eloísa does not write today, keeps it.
    // Eloísa can wrap the card in a second section of its own, #dilutionEntrySection.
    const heading = next?.querySelector(':scope > #medicationEntrySection > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-content,' +
      ':scope > #medicationEntrySection > #dilutionEntrySection:only-child > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-content');
    const hasTitle = Boolean(heading?.querySelector(':scope > .MuiCardHeader-title'));
    const hasSubheader = Boolean(heading?.querySelector(':scope > .MuiCardHeader-subheader')?.textContent.trim());
    return hasTitle && !hasSubheader ? items[at] : null;
  }

  function layout(main, visibility) {
    const marks = new Map();
    if (!main) return marks;
    let mainStands = null, mainTitled = null;
    const stand = (scope, ...titles) => {
      const index = scope === main ? (mainStands ||= buildStandIndex(main, visibility)) : buildStandIndex(scope, visibility);
      for (const key of titles) { if (index.has(key)) return index.get(key); }
      return null;
    };
    const titledCard = (...titles) => pickIndexed((mainTitled ||= buildTitledIndex(main, visibility)), titles);
    // The discharge card also occurs on its own or before the note finishes loading.
    const date = surface(main, '#estimatedDischargeSection', visibility) || surface(main, '#estimatedDischarge', visibility);
    // Without a note yet (a nursing ficha before its first Valoración, read 28-11-2026) Eloísa draws the card
    // #evolution alone, without its section. The same unwrapped or title-only shape can occur on other round cards.
    const note = surface(main, '#observationEntrySection', visibility) ||
      surface(main, '#evolution.MuiCard-root,#evolution.MuiPaper-root', visibility) ||
      stand(main, 'evolucion', 'valoracion') || titledCard('evolucion', 'valoracion');
    let hidden = date && branchOf(date, main, null, true).at(-1);
    // The discharge card shares the column of the note on medical charts. Nursing charts have no discharge card,
    // and the item before Valoración is Signos vitales — never mark it as hidden discharge (DEC-218).
    const isNursing = Boolean(globalThis.HhrEloisaMap?.isNursingFicha?.(globalThis.location));
    const vacant = !hidden && !isNursing && note?.closest(GRID_ITEM)?.previousElementSibling;
    if (vacant && vacant.matches(GRID_ITEM) && !vacant.childElementCount && !vacant.textContent.trim()) hidden = vacant;
    if (hidden) marks.set(hidden, 'date');
    const handoff = surface(main, '#shiftChangeEntrySection', visibility) ||
      surface(main, '#shiftChangeObservation.MuiCard-root,#shiftChangeObservation.MuiPaper-root', visibility) ||
      stand(main, 'observaciones de entrega de turno') || titledCard('observaciones de entrega de turno');
    // Keep duplicate/ambiguous titled handoff cards fail-closed; recover only when handoff is genuinely absent.
    const handoffAmbiguous = !handoff && mainTitled?.get('observaciones de entrega de turno') === false;
    if (!note || handoffAmbiguous) return marks;
    const vitals = surface(main, '#vitalSignsEntry,section#vitalSignEntryForm,#vitalSignEntryForm', visibility) ||
      stand(main, 'signos vitales') || titledCard('signos vitales');
    const alerts = surface(main, '#alertEntrySection', visibility) ||
      surface(main, '#alertEntries.MuiCard-root,#alertEntries.MuiPaper-root', visibility) ||
      stand(main, 'alertas') || titledCard('alertas');
    // Without an order, Reposo/Régimen can render as bare cards: Eloísa adds the section once there is one.
    const rest = surface(main, '#restEntrySection', visibility) ||
      surface(main, '#rest.MuiCard-root,#rest.MuiPaper-root', visibility) ||
      stand(main, 'reposo') || titledCard('reposo');
    const diet = surface(main, '#nutritionOrderEntrySection', visibility) ||
      surface(main, '#nutritionOrder.MuiCard-root,#nutritionOrder.MuiPaper-root', visibility) ||
      stand(main, 'regimen') || titledCard('regimen');
    const requests = ['exam', 'surgery'].map(kind => surface(main, '[data-hhr-empty-request="' + kind + '"]', visibility)).filter(Boolean);
    const diagnosisSection = surface(main, '#diagnosisEntrySection', visibility);
    // An explicit empty message keeps the diagnosis slot. Never infer it from a missing table.
    const diagnosis = diagnosisSection && globalThis.HhrEloisaMap.diagnosisTableOf(diagnosisSection) ? diagnosisSection :
      surface(main, '[data-hhr-diagnosis-empty]', visibility) || (!diagnosisSection && stand(main, 'diagnostico'));
    // Signs without a measurement are an empty section: they read under «Sin datos», not as the band of signs.
    const signsEmpty = Boolean(vitals && (vitals.matches('[data-hhr-reading="status-card"]') ||
      vitals.querySelector(':scope > [data-hhr-reading="status-card"]')));
    const activeVitals = signsEmpty ? null : vitals;
    if (!handoff && !activeVitals && !alerts) return marks;
    const fallbackPeers = [alerts, vitals, rest, diet, diagnosis, ...requests].filter(Boolean);
    const nodes = [note, handoff, ...fallbackPeers].filter(Boolean);
    const topSlot = slot => (slot.bridges.length ? slot.bridges.at(-1) : slot.item);
    // Find the smallest shared native grid that can expose these cards. An
    // optional section inside a different view cannot invalidate a usable grid.
    let frame, left, right, score = 0;
    for (let grid = note.parentElement.closest('.MuiGrid-container'); grid && main.contains(grid);
         grid = grid.parentElement.closest('.MuiGrid-container')) {
      if (grid.querySelector('[data-hhr-ficha-sections],[role=tablist]:not(.hhr-evo-tabs)')) continue;
      const noteSlot = placement(note, grid, hidden);
      if (!noteSlot) continue;
      let handoffSlot = null;
      if (handoff) {
        if (!grid.contains(handoff)) continue;
        handoffSlot = placement(handoff, grid, hidden);
        if (!handoffSlot || noteSlot.item === handoffSlot.item) continue;
      } else {
        const noteTop = topSlot(noteSlot);
        const sideAnchor = [activeVitals, alerts].some(anchor => {
          const slot = anchor && grid.contains(anchor) ? placement(anchor, grid, hidden) : null;
          return Boolean(slot && topSlot(slot) !== noteTop);
        });
        if (!sideAnchor) continue;
        const distinctPeers = new Set();
        for (const peer of fallbackPeers) {
          if (!grid.contains(peer)) continue;
          const slot = placement(peer, grid, hidden);
          if (slot && topSlot(slot) !== noteTop) distinctPeers.add(topSlot(slot));
        }
        if (distinctPeers.size < 2) continue;
      }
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
    markSlot(left, 'note');
    if (right) markSlot(right, 'handoff');
    const signs = activeVitals && placement(activeVitals, frame, hidden), notices = placement(alerts, frame, hidden);
    if (signs) markSlot(signs, 'vitals');
    if (notices) markSlot(notices, 'alerts');
    if (signs || notices) {
      for (const [role, selector] of [
        ['nurse-exam', '[data-hhr-nurse-exam]'],
        ['physical-exam', '[data-hhr-reading="physical-exam"]:not([data-hhr-nurse-exam])'],
      ]) {
        const card = surface(frame, selector, visibility, main);
        if (!card?.querySelector('tbody tr')) continue;
        const exam = placement(card, frame, hidden);
        if (exam && !marks.has(exam.item)) markSlot(exam, role);
      }
    }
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
      const slot = placement(diagnosis, frame, hidden);
      if (slot && !slot.bridges.length) markSlot(slot, 'diagnosis');
      const printing = printLine(frame, marks, visibility);
      if (printing) marks.set(printing, 'print');
      // These are the actual CSS grid items after display:contents. Preserve
      // unrelated MUI columns, including controls next to a promoted section.
      const pendingInstruments = stand(frame, 'instrumentos de evaluacion');
      // Native records, late scores and a retry share one slot below the clinical block.
      const instruments = frame.querySelector(globalThis.HhrEloisaMap.select.evaluationInstruments);
      let leading = true;
      function markPeers(parent) {
        for (const child of parent.children) {
          if (child.classList.contains('hhr-round-overview')) continue;
          const role = marks.get(child);
          if (role === 'bridge') markPeers(child);
          else if (role === 'note' || role === 'handoff') leading = false;
          // An empty card goes with the others under «Sin datos», wherever Eloísa draws it
          // (Instrumentos de evaluación comes before the note).
          else if (!role) {
            const wrapper = wrappedEmpty(child);
            if (wrapper) marks.set(wrapper, 'bridge');
            const placeholder = pendingInstruments && child.childElementCount === 1 && child.firstElementChild === pendingInstruments;
            const above = leading && !placeholder && !wrapper && !child.contains(instruments) && !isEmptyPeer(child);
            marks.set(child, above ? 'before' : 'peer');
          }
        }
      }
      markPeers(frame);
    }
    return marks;
  }

  const byId = (root, id) => {
    const el = root.isConnected ? document.getElementById(id) : null;
    return el && root.contains(el) ? el : (el || !root.isConnected ? root.querySelector('#' + id) : null);
  };
  const POPULATED_EMPTY_BLOCKER =
    'table,tbody tr,.MuiSkeleton-root,[role="progressbar"],[aria-busy="true"],.MuiCard-root:not([data-hhr-reading="status-card"])';
  function isEmptyPeer(item) {
    if (!item || item.hasAttribute('data-hhr-round-medication') || byId(item, 'medicationEntrySection')) return false;
    if (item.querySelector(POPULATED_EMPTY_BLOCKER)) return false;
    let node = item;
    for (let depth = 0; depth < 3; depth += 1) {
      if (node.childElementCount !== 1 || hasOwnText(node)) return false;
      const only = node.firstElementChild;
      if (only.matches('[data-hhr-reading="status-card"]')) return true;
      if (!only.matches('section,[data-hhr-round="bridge"]')) return false;
      node = only;
    }
    return false;
  }
  const cardOf = el => el?.matches('.MuiCard-root') ? el : el?.querySelector('.MuiCard-root');
  const breakpoints = { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 };
  function gridSpan(peer) {
    let min = -1, span = 12;
    for (const name of peer.classList) {
      const match = /^MuiGrid-grid-(xs|sm|md|lg|xl)-([1-9]|1[0-2])$/.exec(name);
      if (!match) continue;
      const width = breakpoints[match[1]];
      if (width > min && width <= innerWidth) { min = width; span = Number(match[2]); }
    }
    if (min >= 0) return span;
    const fraction = getComputedStyle(peer).flexBasis;
    if (/^\d+(?:\.\d+)?%$/.test(fraction)) return Math.max(1, Math.min(12, Math.round(parseFloat(fraction) * 12 / 100)));
    return span;
  }
  // Pure geometry. The native sections stay in DOM order, even when the panel opens upwards.
  function planTiles(items, available, inset, padding, trigger, viewport) {
    const width = trigger ? Math.min(560, available) : available;
    const step = 16;
    let top = padding, x = 0, line = 0, indent = inset;
    const placements = items.map(item => {
      let wrap = false;
      if (item.lead) {
        if (line) top += line + (trigger ? 6 : 2);
        x = inset; line = 0; indent = inset + item.labelOffset;
      } else if (x + step + item.width > width - inset && x > indent) {
        top += line + 2; x = indent; line = 0; wrap = true;
      } else x += step;
      const result = { top, x, wrap };
      x += item.width; line = Math.max(line, item.height);
      return result;
    });
    if (!trigger) return { placements, panel: null };
    const height = top + line + padding;
    const below = viewport - trigger.bottom;
    const above = below < height + 8 && trigger.top > below;
    const gap = trigger.height / 2 + 5;
    return { placements, panel: { width, height, offset: above ? -gap - height : gap } };
  }
  const ROUND_SECTION_IDS = new Set([
    'vitalSignsEntry', 'vitalSignEntryForm', 'alertEntrySection', 'medicationEntrySection', 'noPharmaEntrySection',
    'freeIndicationEntrySection', 'diagnosisEntrySection', 'procedureOrderEntrySection', 'inputOutputHydricBalanceEntrySection',
    'procedureEntrySection', 'referralRequestEntrySection', 'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection',
    'invasiveDeviceEntrySection',
  ]);
  const ALL_SECTION_IDS = [...ROUND_SECTION_IDS, 'dilutionEntrySection'];
  const ORDER_BLEED_IDS = new Set([
    'medicationEntrySection', 'dilutionEntrySection', 'freeIndicationEntrySection', 'procedureOrderEntrySection',
  ]);
  const TABLE_BLEED_IDS = new Set([
    'noPharmaEntrySection', 'inputOutputHydricBalanceEntrySection', 'procedureEntrySection', 'referralRequestEntrySection',
    'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection',
  ]);
  const isTableNode = el => Boolean(el && (el.matches('table,.MuiTableContainer-root') || (el.matches('.MuiPaper-root') &&
    el.childElementCount === 1 && el.firstElementChild.matches('.MuiTableContainer-root') &&
    el.firstElementChild.querySelector(':scope > table'))));
  const isOrderBleedBody = body => {
    const kids = body ? [...body.children] : [];
    if (!kids.length) return false;
    const start = kids[0].matches('[data-hhr-reading="order-validator"]') ? 1 : 0;
    const end = kids.length - start > 1 && kids.at(-1).matches('form') ? kids.length - 1 : kids.length;
    return end - start === 1 && isTableNode(kids[start]);
  };
  const setSurfaceAttr = (map, el, name, value) => {
    if (!el) return;
    let attrs = map.get(el);
    if (!attrs) map.set(el, attrs = new Map());
    attrs.set(name, value);
  };
  function computeSurfaceMarks(round, attribute = 'data-hhr-round') {
    const attrs = new Map();
    if (!round) return attrs;
    const directChildren = [...round.children];
    const noteIdx = directChildren.findIndex(el => el.getAttribute(attribute) === 'note');
    const handoffIdx = directChildren.findIndex(el => el.getAttribute(attribute) === 'handoff');
    const leadStop = noteIdx >= 0 && handoffIdx >= 0 ? Math.min(noteIdx, handoffIdx) : noteIdx;
    for (let i = 0; i < directChildren.length; i += 1) {
      const child = directChildren[i];
      const role = child.getAttribute(attribute);
      if (i < leadStop && role !== 'peer') setSurfaceAttr(attrs, child, 'data-hhr-round-lead-before', '');
      if (child.matches(GRID_ITEM) && child.childElementCount === 1 && ROUND_SECTION_IDS.has(child.firstElementChild.id)) {
        setSurfaceAttr(attrs, child, 'data-hhr-round-item', 'section');
      }
      if (role === 'before' && child.matches(GRID_ITEM) && child.querySelector(':scope > [data-hhr-update-label]') &&
          child.querySelector('form :is(input,.MuiPickersTextField-root)')) {
        setSurfaceAttr(attrs, child, 'data-hhr-round-before', 'daily-form');
      }
      if (role === 'peer') {
        for (const kid of child.children) {
          const cards = (kid.id === 'restEntrySection' || kid.id === 'nutritionOrderEntrySection')
            ? [...kid.children] : (kid.id === 'rest' || kid.id === 'nutritionOrder') ? [kid] : [];
          for (const c of cards) if (c.matches('.MuiCard-root')) setSurfaceAttr(attrs, c, 'data-hhr-round-care-pending', '');
        }
      }
      if (role === 'note') {
        for (let cell = byId(child, 'observationEntrySection')?.parentElement; cell && cell !== child; cell = cell.parentElement) {
          if (cell.matches(GRID_ITEM)) setSurfaceAttr(attrs, cell, 'data-hhr-round-note-cell', '');
        }
      }
      if (role === 'note' || role === 'vitals' || role === 'alerts' || role === 'diagnosis') {
        for (const card of child.querySelectorAll('.MuiCard-root')) {
          const content = card.querySelector(':scope > .MuiCardContent-root');
          if (content?.firstElementChild?.matches('.MuiSkeleton-root') && !content.querySelector(':scope > :not(.MuiSkeleton-root)')) {
            setSurfaceAttr(attrs, card, 'data-hhr-round-placeholder', '');
          }
        }
      }
    }
    const markFlowEmptyPeers = parent => {
      for (const child of parent.children) {
        const role = child.getAttribute(attribute);
        if (role === 'bridge') markFlowEmptyPeers(child);
        else if (role === 'peer' && isEmptyPeer(child)) {
          setSurfaceAttr(attrs, child, 'data-hhr-round-empty', child.querySelector('label') ? 'filtered' : '');
        }
      }
    };
    markFlowEmptyPeers(round);
    for (const req of round.querySelectorAll('[data-hhr-round="empty-request"]')) {
      setSurfaceAttr(attrs, req, 'data-hhr-round-empty', req.querySelector('label') ? 'filtered' : '');
    }
    for (const care of round.querySelectorAll(CARE)) {
      const careState = care.querySelector('[data-hhr-round="care-row"]')
        ? 'rows compact' : care.getAttribute(attribute) === 'care-card' ? 'card compact' : 'plain';
      setSurfaceAttr(attrs, care, 'data-hhr-round-care', careState);
      for (const grid of care.querySelectorAll('.MuiGrid-container')) {
        const tokens = [];
        if (grid.querySelector(`:scope > :is(${GRID_ITEM}) [data-hhr-round="care-row"]`)) {
          tokens.push('rows');
          for (const item of grid.children) {
            if (item.matches(GRID_ITEM) && item.querySelector('[data-hhr-round="care-empty"]')) {
              setSurfaceAttr(attrs, item, 'data-hhr-round-care-item', 'empty');
            }
          }
        }
        if (grid.querySelector(':scope > [data-hhr-round="care-hidden"]')) tokens.push('hidden');
        if (tokens.length) setSurfaceAttr(attrs, grid, 'data-hhr-round-care-grid', tokens.join(' '));
      }
    }
    for (const hidden of round.querySelectorAll('[data-hhr-round="care-hidden"]')) {
      const grid = hidden.parentElement;
      if (grid?.matches('.MuiGrid-container') && !attrs.get(grid)?.has('data-hhr-round-care-grid')) {
        setSurfaceAttr(attrs, grid, 'data-hhr-round-care-grid', 'hidden');
      }
    }
    for (const card of round.querySelectorAll('[data-hhr-round="care-card"], [data-hhr-round="care-row"]')) {
      setSurfaceAttr(attrs, card, 'data-hhr-round-care-entry', '');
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
    const vitalGrid = ['vitalSignsEntry', 'vitalSignEntryForm'].map(id => byId(round, id))
      .find(el => el?.closest('[data-hhr-round="vitals"]'))?.querySelector('[data-hhr-reading="vital-grid"]');
    if (vitalGrid) {
      const tiles = [...vitalGrid.children].filter(el => el.matches('[data-hhr-reading="vital-tile"]'));
      const tokens = [];
      if (tiles.length >= 9) tokens.push('ge9');
      if (tiles.length === 9 && tiles[0]?.querySelector('[data-hhr-reading="vital-pam"]')) tokens.push('pam9');
      if (tokens.length) setSurfaceAttr(attrs, vitalGrid, 'data-hhr-round-vital-grid', tokens.join(' '));
    }
    const qIn = (id, role, sel, el = byId(round, id)) =>
      el?.closest('[data-hhr-round="' + role + '"]') ? el.querySelectorAll(sel) : [];
    for (const block of qIn('evolution', 'note', '[data-hhr-evolution-block]:not([data-hhr-evo-duplicate])')) {
      if (!block.querySelector(':scope > [data-hhr-note-text]')) continue;
      setSurfaceAttr(attrs, block, 'data-hhr-round-note-block', '');
      for (const box of block.children) {
        if (box.matches('.MuiBox-root') && box.childElementCount === 1 && box.firstElementChild.matches('button[data-hhr-note-disclosure]')) {
          setSurfaceAttr(attrs, box, 'data-hhr-round-note-toggle', '');
        }
      }
    }
    for (const stack of qIn('diagnosisEntrySection', 'diagnosis', ':scope > .MuiCard-root td:nth-child(2) > .MuiStack-root')) {
      const pair = stack.children.length >= 2 && stack.firstElementChild.matches('.MuiBox-root,.MuiTypography-root') &&
        stack.children[1].matches('.MuiBox-root,.MuiTypography-root');
      if (!pair) continue;
      const both = Boolean(stack.firstElementChild.textContent.trim() && stack.children[1].textContent.trim());
      setSurfaceAttr(attrs, stack, 'data-hhr-round-diag-stack', both ? 'pair' : '');
    }
    const alertCard = cardOf(directChildren.find(el => el.getAttribute(attribute) === 'alerts'));
    for (const stack of alertCard?.querySelectorAll(':scope > .MuiCardContent-root > .MuiStack-root') || []) {
      if (stack.querySelector('[data-hhr-reading-toggle="alert"]')) {
        setSurfaceAttr(attrs, stack, 'data-hhr-round-alert-toggle', '');
      }
    }
    const med = byId(round, 'medicationEntrySection');
    const medPeer = med?.closest('[data-hhr-round="peer"]');
    if (medPeer && round.contains(medPeer)) setSurfaceAttr(attrs, medPeer, 'data-hhr-round-medication', '');
    if (med?.childElementCount === 1 && med.firstElementChild.id === 'dilutionEntrySection' &&
        med.firstElementChild.childElementCount === 1 && med.firstElementChild.firstElementChild.matches('.MuiCard-root')) {
      setSurfaceAttr(attrs, med, 'data-hhr-round-section', 'wrap');
    }
    for (const id of ALL_SECTION_IDS) {
      const sec = byId(round, id);
      if (!sec || sec.childElementCount !== 1) continue;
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
    return attrs;
  }

  globalThis.HhrFichaRoundMap = Object.freeze({
    EMPTY_CARD,
    GRID_ITEM,
    HOLDS,
    CARE,
    FRAME_HOLDS,
    FRAME_ROLES,
    RAIL,
    PAGE,
    byId,
    isEmptyPeer,
    cardOf,
    gridSpan,
    planTiles,
    computeSurfaceMarks,
    layout,
    measureVisibility,
  });
})();
