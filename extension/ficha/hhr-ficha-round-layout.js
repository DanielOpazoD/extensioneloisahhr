// Apply native round layout marks, desktop column packing, and arrival settling without moving React-owned controls.
(() => {
  'use strict';
  const attribute = 'data-hhr-round';
  const byId = (root, id) => {
    const el = root.isConnected ? document.getElementById(id) : null;
    return el && root.contains(el) ? el : (el || !root.isConnected ? root.querySelector('#' + id) : null);
  };
  const cardOf = el => el?.matches('.MuiCard-root') ? el : el?.querySelector('.MuiCard-root');
  const breakpoints = { xs:0, sm:600, md:900, lg:1200, xl:1536 };
  function gridSpan(peer) {
    const fraction = getComputedStyle(peer).flexBasis;
    if (/^\d+(?:\.\d+)?%$/.test(fraction)) return Math.max(1, Math.min(12, Math.round(parseFloat(fraction) * 12 / 100)));
    let min = -1, span = 12;
    for (const name of peer.classList) {
      const match = /^MuiGrid-grid-(xs|sm|md|lg|xl)-([1-9]|1[0-2])$/.exec(name);
      if (!match) continue;
      const width = breakpoints[match[1]];
      if (width > min && width <= innerWidth) { min = width; span = Number(match[2]); }
    }
    return span;
  }
  const { EMPTY_CARD, HOLDS, CARE, FRAME_HOLDS, FRAME_ROLES, RAIL, PAGE, layout } = globalThis.HhrFichaRoundMap;

  // Sibling cards belong to React. Keep them in place on the lines of a shared CSS grid: the
  // note with the handoff and the alerts beside it, the signs, the care instructions with the
  // empty requests. Cards that share a line and a column stack by their intrinsic heights.
  // On desktop the packed note anchors the reading row. When its structure is unknown,
  // wait for the whole frame as before (DEC-022). Neither path extends the arrival deadline.
  const ROW_STILL = 32;
  const ARRIVING = 'data-hhr-round-arriving', STILL = 200, ARRIVAL_MOST = 2500;
  const LOADING = '.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child';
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
    if (!trigger) return { placements, panel:null };
    const height = top + line + padding;
    const below = viewport - trigger.bottom;
    const above = below < height + 8 && trigger.top > below;
    const gap = trigger.height / 2 + 5;
    return { placements, panel:{ width, height, offset:above ? -gap - height : gap } };
  }
  // Reuse the round refresh cycle. No polling, no automatic page reload or replay of a command.
  function pendingSections() {
    let timer, notice, watched, path, due, stalled, deadlines = new Map();
    const reset = (cleared = false) => {
      if (stalled && cleared && current()) globalThis.HhrFichaExperience?.count('cleared');
      stalled = false;
      clearTimeout(timer);
      notice?.remove();
      deadlines.clear(); watched = notice = timer = path = due = null;
    };
    const tab = () => globalThis.HhrFichaLoadingDom?.findSummaryTab(document) ||
      document.getElementById(globalThis.HhrEloisaMap.tabIds.summary);
    const current = () => watched?.isConnected && path === location.pathname &&
      document.documentElement.dataset.hhrFichaTheme === 'compact' &&
      tab()?.getAttribute('aria-selected') === 'true';
    function show() {
      due = null;
      if (!current()) { reset(); return; }
      if (!check(watched) || notice) return;
      if (!stalled) globalThis.HhrFichaExperience?.count('stalls');
      stalled = true;
      notice = document.createElement('div');
      notice.className = 'hhr-round-wait';
      const status = document.createElement('span');
      status.setAttribute('role', 'status');
      status.textContent = 'Hay secciones que siguen cargando.';
      const reload = document.createElement('button');
      reload.type = 'button';
      reload.textContent = 'Recargar ficha';
      reload.onclick = event => {
        if (!current()) { reset(); return; }
        if (!check(watched) || !notice?.contains(reload)) return;
        const busy = document.documentElement.matches(
          '[data-hhr-pending-room],[data-hhr-pending-sign],[data-hhr-pending-stage],[data-hhr-pending-discard],[data-hhr-pending-handoff]');
        const { pendingChanges, datePickerSegment } = globalThis.HhrEloisaMap.select;
        // Only check geometry on a reload click. Hidden date segments are not draft editors.
        const blocked = pendingChanges + ',[data-hhr-pending-changes="bar"],[role="dialog"],dialog[open],main textarea';
        if (busy || document.querySelector(blocked) || Array.from(document.querySelectorAll('main [contenteditable="true"]')).some(
          el => !el.matches(datePickerSegment) || el.contains(document.activeElement) || el.getClientRects().length)) {
          status.textContent = 'Revisa los cambios pendientes antes de recargar.';
          return;
        }
        if (navigator.onLine === false) { status.textContent = 'Sin conexión. Espera a que vuelva la red.'; return; }
        if (event.isTrusted) location.reload();
      };
      const close = document.createElement('button');
      close.type = 'button';
      close.setAttribute('aria-label', 'Cerrar aviso');
      close.onclick = () => check(watched, true);
      notice.append(status, reload, close);
      document.body.append(notice);
    }
    function check(round, dismiss = false) {
      if (watched && (watched !== round || path !== location.pathname)) reset();
      if (!round?.getElementsByClassName('MuiSkeleton-root')[0]) { if (watched) reset(true); return false; }
      const next = new Map(), now = performance.now();
      for (const bar of round.querySelectorAll(LOADING)) {
        const card = bar.parentElement;
        if (card.closest('dialog,[role="dialog"],[hidden],[aria-hidden="true"]') || card.querySelector(':scope > :not(.MuiSkeleton-root)')) continue;
        const deadline = deadlines.get(card) ?? now + 12_000;
        next.set(card, dismiss && deadline <= now ? Infinity : deadline);
      }
      if (!next.size || !globalThis.HhrEloisaMap.episodeOf(location)) { reset(!next.size); return false; }
      deadlines = next;
      watched = round;
      path = location.pathname;
      const first = Math.min(...next.values());
      if (first <= now) return true;
      if (due !== first) {
        clearTimeout(timer);
        notice?.remove();
        notice = null;
        due = first;
        if (Number.isFinite(first)) timer = setTimeout(show, Math.ceil(first - now));
      }
      return false;
    }
    return check;
  }

  function create(previousOverview) {
    const checkPending = pendingSections();
    let previous = new Map(), frame, stacks = [], halves = [], peers = [], requests = [], placed = [];
    let signs = null, lead = null, leadCard = null, fill = null, pending = 0, arrival = null;
    function settleArrival() {
      if (!arrival || arrival.done) return;
      if (arrival.timer) { clearTimeout(arrival.timer); arrival.timer = 0; }
      const held = arrival.round;
      if (!held.isConnected || arrival.page !== location.pathname) return;
      // Measure only after the current column layout, including the narrow fallback.
      const row = desktop?.matches && globalThis.HhrFichaLoadingDom?.readingRow(held);
      // Pending placeholders cannot settle. Avoid forcing layout after each new section.
      let loading = !row && Boolean(held.querySelector(LOADING));
      let shape = '';
      if (row) {
        const boxes = [row.note.getBoundingClientRect(), row.vitals.getBoundingClientRect()];
        loading = boxes.some(box => !box.width || !box.height);
        if (!loading) shape = boxes.flatMap(b => [b.left, b.top, b.width, b.height]).map(Math.round).join(' ');
      } else if (!loading) {
        shape = held.childElementCount + ' ' + Math.round(held.getBoundingClientRect().height);
      }
      const now = Date.now();
      if (shape !== arrival.shape) { arrival.shape = shape; arrival.still = now; }
      const capLeft = ARRIVAL_MOST - (now - arrival.since);
      const stillLeft = (row ? ROW_STILL : STILL) - (now - arrival.still);
      if ((!loading && stillLeft <= 0) || capLeft <= 0) {
        arrival.done = true;
        held.removeAttribute(ARRIVING);
        return;
      }
      const nextWait = loading ? Math.min(200, capLeft) : Math.max(16, Math.min(stillLeft, capLeft));
      arrival.timer = setTimeout(settleArrival, nextWait);
    }
    function arrive(round) {
      checkPending(round);
      if (!round || arrival?.round !== round || arrival.page !== location.pathname) {
        if (arrival) {
          clearTimeout(arrival.timer);
          arrival.round.removeAttribute(ARRIVING);
          // The closed control owns no clinical data. pack() always updates the counts, or removes it.
          if (!round || arrival.round !== round || dismiss) clearOverview();
        }
        // Only a ficha that opens loading waits: one already drawn (a return, another tab) is shown as it is.
        arrival = round ? { round, page:location.pathname, since:Date.now(), shape:'', still:0, done:!round.querySelector(LOADING), timer:0 } : null;
        if (!arrival || arrival.done) return;
        round.setAttribute(ARRIVING, '');
      }
    }
    const desktop = globalThis.matchMedia?.('(min-width:1100px)');
    // Updating margins does not resize the observed border boxes. Repack before paint.
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(pack) : null;
    // A card can insert another control from its own ResizeObserver, after this observer measured it.
    let stopContent = [];
    const clearContentWatches = () => { while (stopContent.length) stopContent.pop()(); };
    // The hub coalesces per card. Multiple cards can still request the same layout in one frame.
    let lastContentFrame = null;
    const packContent = () => {
      const stamp = document.timeline?.currentTime;
      if (stamp != null && stamp === lastContentFrame) return;
      lastContentFrame = stamp;
      pack();
    };
    const watchContent = item => {
      const opts = { childList: true, subtree: true, coalesce: 'raf' };
      const hub = globalThis.HhrDomObserverHub?.watchElement;
      if (hub) { stopContent.push(hub(item, packContent, opts)); return; }
      const fb = new MutationObserver(schedule); fb.observe(item, { childList: true, subtree: true }); stopContent.push(() => fb.disconnect());
    };
    function schedule() {
      if (frame?.isConnected && !pending) pending = requestAnimationFrame(() => { pending = 0; pack(); });
    }
    function set(el, name, value) {
      if (el.style.getPropertyValue(name) === value) return false;
      el.style.setProperty(name, value); return true;
    }
    // In the narrow row beside care orders, only the counts contribute to layout, even with the detail open.
    // Keep the original sections in place, including their switches for suspended orders.
    const overview = previousOverview || document.createElement('button');
    overview.type = 'button';
    overview.className = 'hhr-round-overview';
    let dismiss;
    function closeOverview() {
      dismiss?.abort();
      dismiss = null;
      overview.setAttribute('aria-expanded', 'false');
      if (frame?.hasAttribute('data-hhr-round-overview')) frame.setAttribute('data-hhr-round-overview', 'closed');
      overview.title = 'Ver detalle de secciones';
    }
    function toggleOverview(event) {
      if (previousOverview) event.stopImmediatePropagation();
      if (dismiss) { closeOverview(); return; }
      dismiss = new AbortController();
      const options = { capture:true, signal:dismiss.signal };
      const outside = e => {
        if (!overview.contains(e.target) && !placed.some(tile => tile.contains(e.target))) closeOverview();
      };
      document.addEventListener('pointerdown', outside, options);
      document.addEventListener('focusin', outside, options);
      document.addEventListener('keydown', e => {
        // Absolute grid items no longer follow the trigger in Chrome's reading flow.
        if (e.key === 'Tab') {
          const controls = placed.flatMap(tile => [...tile.querySelectorAll('button,input,a[href],[tabindex]')])
            .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
          const at = controls.indexOf(e.target);
          if (at < 0 && (e.target !== overview || e.shiftKey || !controls.length)) return;
          const next = controls[at + (e.shiftKey ? -1 : 1)];
          if (next || e.shiftKey) e.preventDefault();
          else closeOverview();
          (next || overview).focus({preventScroll:true});
          return;
        }
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        closeOverview();
        overview.focus({preventScroll:true});
      }, options);
      overview.setAttribute('aria-expanded', 'true');
      pack();
    }
    function clearOverview() {
      if (!dismiss && !overview.parentNode && !frame?.hasAttribute('data-hhr-round-overview')) return;
      if (dismiss) closeOverview();
      frame?.removeAttribute('data-hhr-round-overview');
      for (const name of ['--hhr-detail-top', '--hhr-detail-height', '--hhr-detail-width']) frame?.style.removeProperty(name);
      overview.removeEventListener('click', toggleOverview, true);
      overview.remove();
    }
    function showOverview(missing, denied) {
      if (overview.parentElement !== frame) {
        overview.addEventListener('click', toggleOverview, true);
        overview.setAttribute('aria-expanded', 'false');
        frame.append(overview);
      }
      const label = [missing && 'Sin registros (' + missing + ')', denied && 'Sin permiso (' + denied + ')'].filter(Boolean).join('  ·  ');
      if (overview.textContent !== label) overview.textContent = label;
      const open = overview.getAttribute('aria-expanded') === 'true';
      const state = open ? 'open' : 'closed';
      if (frame.getAttribute('data-hhr-round-overview') !== state) {
        frame.setAttribute('data-hhr-round-overview', state);
        overview.title = open ? 'Ocultar detalle de secciones' : 'Ver detalle de secciones';
      }
      return !open;
    }
    const attr = (el, name, value) => {
      if (value === null) { if (!el.hasAttribute(name)) return false; el.removeAttribute(name); return true; }
      if (el.getAttribute(name) === value) return false;
      el.setAttribute(name, value); return true;
    };
    const collectTiles = () => [...requests, ...peers.filter(([, role]) => role === 'peer').map(([el]) => el).filter(el =>
      !el.hasAttribute('data-hhr-round-medication') && el.querySelector(EMPTY_CARD))]
      .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    const orderTiles = list => {
      const deniedSet = new Set();
      for (const tile of list) if (tile.querySelector('[data-hhr-reading="status-denied"]')) deniedSet.add(tile);
      const ordered = [...list.filter(t => !deniedSet.has(t)), ...list.filter(t => deniedSet.has(t))];
      const tileRoles = ordered.map((tile, at) => (!at || deniedSet.has(ordered[at - 1]) !== deniedSet.has(tile) ? 'lead' : 'item'));
      return { ordered, deniedSet, tileRoles };
    };
    const applyTileRoles = (ordered, deniedSet, tileRoles) => {
      let changed = false;
      ordered.forEach((tile, at) => {
        if (attr(tile, 'data-hhr-round-tile', tileRoles[at])) changed = true;
        if (attr(tile, 'data-hhr-round-state', deniedSet.has(tile) ? 'denied' : 'none')) changed = true;
      });
      return changed;
    };
    const release = tile => {
      for (const name of ['data-hhr-round-tile', 'data-hhr-round-state', 'data-hhr-round-wrap']) tile.removeAttribute(name);
      for (const name of ['--hhr-round-tile', '--hhr-round-tile-x']) tile.style.removeProperty(name);
    };
    function pack() {
      // A synchronous refresh or resize supersedes a queued fallback measurement.
      if (pending) { cancelAnimationFrame(pending); pending = 0; }
      if (arrival && arrival.page !== location.pathname) return;
      if (!frame?.isConnected || !desktop?.matches) { clearOverview(); settleArrival(); return; }
      // Phase 1 (pure reads): collect peer spans, stack heights, note/alert metrics and visible tiles
      // before touching any attribute or custom property (DEC-087).
      const peerPlans = [];
      let leadingRows = 0, used = 0;
      for (const [peer, role] of peers) {
        const span = peer.hasAttribute('data-hhr-round-medication') ? 12 : gridSpan(peer);
        peerPlans.push([peer, span]);
        // A leading row docked on the section links takes no line of the round.
        if (role === 'before' && peer.getClientRects().length) {
          if (!used || used + span > 12) { leadingRows++; used = 0; }
          used = (used + span) % 12;
        }
      }
      const heights = new Map(), offsets = new Map();
      for (const stack of stacks) {
        let top = 0;
        for (const item of stack) {
          offsets.set(item, top);
          const h = item.getBoundingClientRect().height;
          heights.set(item, h);
          top += h;
        }
      }
      const list = cardOf(fill)?.querySelector(':scope > .MuiCardContent-root > .MuiBox-root:first-child');
      const listed = list?.childElementCount ? list.lastElementChild.getBoundingClientRect().bottom - list.firstElementChild.getBoundingClientRect().top : 0;
      const nextNeed = list ? Math.ceil(heights.get(fill) - list.getBoundingClientRect().height + listed) + 'px' : null;
      // Alerts are last in the handoff stack. Their offset already includes every preceding item.
      const beside = fill ? offsets.get(fill) : heights.get(stacks[1][0]);
      const leadHeight = heights.get(lead);
      const evoCard = lead ? byId(lead, 'evolution') : null;
      const card = evoCard?.getClientRects().length ? evoCard : (lead && [...lead.querySelectorAll('.MuiCard-root')].find(el => el.getClientRects().length));
      const around = card ? leadHeight - card.getBoundingClientRect().height : 0;
      // Only the traditional second row reserves space below the vital signs for the care orders.
      const signsBox = signs ? signs.getBoundingClientRect() : null;
      const hasSigns = Boolean(signsBox && signsBox.height > 0 && !getComputedStyle(signs).getPropertyValue('--hhr-signs-beside'));
      const hasCare = stacks[2].some(el => (heights.get(el) ?? 0) > 0);
      const tileRects = new Map(), leadOffsets = new Map();
      const tiles = collectTiles().filter(el => { const r = el.getBoundingClientRect(); return r.height > 0 && (tileRects.set(el, r), true); });
      const fullTiles = !hasSigns && !hasCare && tiles.length > 0;
      const side = [hasCare && (hasSigns || tiles.length > 0) && 'care', tiles.length && 'tiles', fullTiles && 'full'].filter(Boolean).join(' ');
      const { ordered, deniedSet, tileRoles } = orderTiles(tiles);
      const compact = hasCare && !hasSigns && tiles.length > 0 && frame.hasAttribute('data-hhr-round-clinical');
      let gap = 0, colGap = 0, inset = 16, frameBox = null, beforeHeight = 10;
      if (ordered.length) {
        const frameStyle = getComputedStyle(frame);
        gap = parseFloat(frameStyle.rowGap) || 0;
        colGap = parseFloat(frameStyle.columnGap) || 0;
        inset = parseFloat(frameStyle.getPropertyValue('--hhr-round-inset')) || 16;
        if (!compact || overview.getAttribute('aria-expanded') === 'true') {
          frameBox = frame.getBoundingClientRect();
          if (!compact) beforeHeight = parseFloat(getComputedStyle(frame, '::before').height) || 20;
          ordered.forEach((tile, at) => {
            if (tileRoles[at] !== 'lead') return;
            const label = tile.querySelector('[data-hhr-reading="status-message"],[data-hhr-reading="status-denied"]');
            if (label) leadOffsets.set(tile, label.getBoundingClientRect().right - tileRects.get(tile).left + 10);
          });
        }
      }

      // Phase 1 (batched writes): apply grid spans, offsets, alert need, side & tile role attributes together.
      // Track only mutations that can invalidate frameBox, signsBox, ::before, or tile dimensions.
      let tilesMutated = false;
      for (const [peer, span] of peerPlans) set(peer, '--hhr-round-span', span === 12 ? '' : String(span));
      // Leave CSS defaults alone. Empty values clear a previous override without
      // propagating a redundant inherited property through the entire summary.
      if (set(frame, '--hhr-round-line', leadingRows === 1 ? '' : String(leadingRows + 1))) tilesMutated = true;
      for (const [el, top] of offsets) set(el, '--hhr-round-offset', top ? top + 'px' : '');
      if (fill) set(fill, '--hhr-round-need', nextNeed || '');
      if (leadCard && leadCard !== card) leadCard.style.removeProperty('--hhr-round-floor');
      leadCard = card || null;
      if (leadCard) set(leadCard, '--hhr-round-floor',
        fill ? 'max(0px, clamp(9rem, ' + (nextNeed || '9rem') + ', 21rem) + ' + (beside - around) + 'px)' : Math.max(0, beside - around) + 'px');
      const overviewState = () => overview.parentElement === frame && frame.getAttribute('data-hhr-round-overview') + ':' + overview.textContent;
      const prevOverview = overviewState();
      if (!compact) clearOverview();
      const folded = compact && showOverview(tiles.length - deniedSet.size, deniedSet.size);
      if (overviewState() !== prevOverview) tilesMutated = true;
      const tileSet = new Set(tiles);
      for (const tile of placed) if (!tileSet.has(tile)) { release(tile); tilesMutated = true; }
      placed = tiles;
      if (attr(frame, 'data-hhr-round-side', side || null)) tilesMutated = true;
      if (applyTileRoles(ordered, deniedSet, tileRoles)) tilesMutated = true;
      // Only the care items below signs consume this offset. Never invalidate the entire frame.
      const belowSigns = hasSigns && tiles.length && !frame.matches('[data-hhr-round-holds~="exam"]');
      if (!belowSigns) for (const item of stacks[2]) set(item, '--hhr-round-under', '');

      // A folded detail has no visible tiles or signs underneath. Keep the column sizing below.
      if (ordered.length && !folded) {
        const fresh = tilesMutated || compact || !frameBox;
        const fBox = fresh ? frame.getBoundingClientRect() : frameBox;
        const signsRect = hasSigns ? (fresh ? signs.getBoundingClientRect() : signsBox) : null;
        const trigger = compact ? overview.getBoundingClientRect() : null;
        const padTop = compact ? 10 : (fresh ? parseFloat(getComputedStyle(frame, '::before').height) || 20 : beforeHeight);
        const tileBoxes = ordered.map((tile, at) => {
          const box = fresh ? tile.getBoundingClientRect() : tileRects.get(tile);
          let labelOffset = 0;
          if (tileRoles[at] === 'lead') {
            if (!fresh) labelOffset = leadOffsets.get(tile) || 0;
            else {
              const label = tile.querySelector('[data-hhr-reading="status-message"],[data-hhr-reading="status-denied"]');
              if (label) labelOffset = label.getBoundingClientRect().right - box.left + 10;
            }
          }
          return { width:box.width, height:box.height, lead:tileRoles[at] === 'lead', labelOffset };
        });
        const start = hasSigns ? signsRect.right + colGap : (fullTiles ? fBox.left : fBox.left + (fBox.width + colGap) / 2);
        const { placements, panel } = planTiles(tileBoxes, fBox.right - start, inset, padTop, trigger, innerHeight);
        placements.forEach(({ top, x, wrap }, at) => {
          const tile = ordered[at];
          attr(tile, 'data-hhr-round-wrap', wrap ? '' : null);
          set(tile, '--hhr-round-tile', top + 'px');
          set(tile, '--hhr-round-tile-x', x + 'px');
        });
        if (panel) {
          set(frame, '--hhr-detail-top', panel.offset + 'px'); set(frame, '--hhr-detail-height', panel.height + 'px');
          set(frame, '--hhr-detail-width', panel.width + 'px');
        }
        if (belowSigns) for (const item of stacks[2]) set(item, '--hhr-round-under', signsRect.height + gap + 'px');
      }
      settleArrival();
    }
    function stopWatching() {
      lastContentFrame = null;
      if (pending) { cancelAnimationFrame(pending); pending = 0; }
      resize?.disconnect(); clearContentWatches();
      if (frame) desktop?.removeEventListener('change', schedule);
    }
    function resetColumns(nextFrame) {
      if (nextFrame !== frame) clearOverview();
      stopWatching();
      // A surviving desktop frame is repacked synchronously. Keep inherited styles until then.
      if (frame && (nextFrame !== frame || !desktop.matches)) {
        frame.removeAttribute('data-hhr-round-columns'); frame.removeAttribute('data-hhr-round-side');
        frame.style.removeProperty('--hhr-round-line');
        for (const item of stacks[2] || []) item.style.removeProperty('--hhr-round-under');
      }
      for (const tile of placed) release(tile);
      placed = [];
      for (const item of stacks.flat()) item.style.removeProperty('--hhr-round-offset');
      leadCard?.style.removeProperty('--hhr-round-floor');
      fill?.removeAttribute('data-hhr-alert-fill'); fill?.style.removeProperty('--hhr-round-need');
      for (const item of halves) item.removeAttribute('data-hhr-round-half');
      for (const [peer] of peers) peer.style.removeProperty('--hhr-round-span');
      stacks = []; halves = []; peers = []; requests = []; signs = lead = leadCard = fill = frame = null;
    }
    // The name of an empty Reposo under «Sin datos»: a tile of the view, hidden from a screen reader, which
    // reads Eloísa's own sentence where it stays. It follows the block of Reposo and Régimen in the page.
    const proxy = document.createElement('div');
    proxy.setAttribute('data-hhr-round-proxy', 'rest');
    proxy.setAttribute('aria-hidden', 'true');
    proxy.innerHTML =
      '<div data-hhr-reading="status-card" data-hhr-status-layout="inline">' +
      '<span class="MuiCardHeader-title">Reposo</span><p data-hhr-reading="status-message"></p></div>';
    const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
    const ROUND_SECTION_IDS = new Set([
      'vitalSignsEntry', 'vitalSignEntryForm', 'alertEntrySection', 'medicationEntrySection', 'freeIndicationEntrySection',
      'diagnosisEntrySection', 'procedureOrderEntrySection', 'inputOutputHydricBalanceEntrySection', 'procedureEntrySection',
      'referralRequestEntrySection', 'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection',
    ]);
    const ALL_SECTION_IDS = [...ROUND_SECTION_IDS, 'dilutionEntrySection'];
    const ORDER_BLEED_IDS = new Set(['medicationEntrySection', 'dilutionEntrySection', 'freeIndicationEntrySection', 'procedureOrderEntrySection']);
    const TABLE_BLEED_IDS = new Set([
      'inputOutputHydricBalanceEntrySection', 'procedureEntrySection', 'referralRequestEntrySection',
      'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection',
    ]);
    const isTableNode = el => Boolean(el && (el.matches('table,.MuiTableContainer-root') || (el.matches('.MuiPaper-root') &&
      el.childElementCount === 1 && el.firstElementChild.matches('.MuiTableContainer-root') && el.firstElementChild.querySelector(':scope > table'))));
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
          const role = child.getAttribute(attribute);
          if (i < leadStop && role !== 'peer') setSurfaceAttr(attrs, child, 'data-hhr-round-lead-before', '');
          if (child.matches(GRID_ITEM) && child.childElementCount === 1 && ROUND_SECTION_IDS.has(child.firstElementChild.id)) {
            setSurfaceAttr(attrs, child, 'data-hhr-round-item', 'section');
          }
          if (role === 'before' && child.matches(GRID_ITEM) && child.querySelector(':scope > [data-hhr-update-label]') &&
              child.querySelector('form :is(input,.MuiPickersTextField-root)')) setSurfaceAttr(attrs, child, 'data-hhr-round-before', 'daily-form');
          if (role === 'peer') {
            if (!byId(child, 'medicationEntrySection') && child.querySelector(EMPTY_CARD)) {
              setSurfaceAttr(attrs, child, 'data-hhr-round-empty', child.querySelector('label') ? 'filtered' : '');
            }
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
                if (item.matches(GRID_ITEM) && item.querySelector('[data-hhr-round="care-empty"]'))
                  setSurfaceAttr(attrs, item, 'data-hhr-round-care-item', 'empty');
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
            if (wrap.querySelector(':scope > [data-hhr-round="care-value"]')) setSurfaceAttr(attrs, wrap, 'data-hhr-round-care-wrap', 'value');
          }
          for (const box of card.querySelectorAll(':is([data-hhr-round="care-value"],[data-hhr-round="care-observation"]) > .MuiBox-root')) {
            if (box.childElementCount === 1 && box.firstElementChild.matches('.MuiTypography-root'))
              setSurfaceAttr(attrs, box, 'data-hhr-round-care-wrap', 'inline-text');
          }
        }
        for (const statusCard of round.querySelectorAll('[data-hhr-reading="status-card"]')) {
          const action = statusCard.querySelector(':scope > .MuiCardHeader-root > .MuiCardHeader-action');
          if (action?.querySelector('[data-hhr-reading-toggle="suspended"]')) setSurfaceAttr(attrs, action, 'data-hhr-round-action', 'suspended');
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
          if (stack.querySelector('[data-hhr-reading-toggle="alert"]')) setSurfaceAttr(attrs, stack, 'data-hhr-round-alert-toggle', '');
        }
        const med = byId(round, 'medicationEntrySection');
        if (med?.parentElement.matches('[data-hhr-round="peer"]')) setSurfaceAttr(attrs, med.parentElement, 'data-hhr-round-medication', '');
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
      }
      for (const [el, prevMap] of previousSurfaceAttrs) {
        const nextMap = attrs.get(el);
        for (const name of prevMap.keys()) if (!nextMap?.has(name)) el.removeAttribute(name);
      }
      for (const [el, nextMap] of attrs) {
        const prevMap = previousSurfaceAttrs.get(el);
        for (const [name, value] of nextMap) if (!prevMap || prevMap.get(name) !== value) el.setAttribute(name, value);
      }
      previousSurfaceAttrs = attrs;
    }
    let tableSections = [], tableTop = '';
    function hold(next) {
      const round = [...next].find(([, role]) => role === 'frame')?.[0] || null;
      if (held && held !== round) held.removeAttribute(HOLDS);
      // Scope the inherited sticky offset to its consumers and keep scroll free of selectors.
      const sections = round ? ['medicationEntrySection', 'procedureEntrySection'].map(id => byId(round, id)).filter(Boolean) : [];
      for (const section of tableSections) {
        if (!sections.includes(section)) section.style.removeProperty('--hhr-table-top');
      }
      // Seed only a pixel offset. placeTableHeads checks the actual scrollport before paint.
      if (!round || !desktop?.matches) tableTop = '';
      if (tableTop) for (const section of sections) {
        if (!tableSections.includes(section)) set(section, '--hhr-table-top', tableTop);
      }
      tableSections = sections;
      held = round;
      const stack = round?.parentElement;
      const page = stack?.matches('.MuiStack-root:first-child') && stack.parentElement?.matches('main') ? stack.parentElement : null;
      if (paged && paged !== page) paged.removeAttribute(PAGE);
      if (page && page !== paged) page.setAttribute(PAGE, '');
      paged = page;
      const before = round?.previousElementSibling;
      const rail = before?.matches(GRID_ITEM) && before.childElementCount === 1 && before.firstElementChild.matches('.MuiGrid-container') ? before : null;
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
    const packedRoles = new Set(['frame','note','handoff','alerts','vitals','care','care-card','empty-request','peer','before']);
    function refresh(main, prepareColumns, visibility) {
      const next = layout(main, visibility);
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
      prepareColumns?.();
      // A peer can move above the note as its content arrives. It does not own any
      // column observers, so keep their measurements and only recompute positions.
      const isPeer = role => role === 'before' || role === 'peer';
      // Auxiliary wrappers and stamps have no column subscriptions of their own.
      const changed = [...next].some(([el, role]) => {
        const old = previous.get(el);
        return packedRoles.has(role) && old !== role && !(isPeer(old) && isPeer(role));
      }) || [...previous].some(([el, role]) => packedRoles.has(role) && !packedRoles.has(next.get(el)));
      previous = next;
      // Packed now: the caller runs before the paint, and a frame later a card would be seen out of place.
      if (!changed && frame) {
        for (const peer of peers) peer[1] = next.get(peer[0]);
        pack();
        return;
      }
      const roles = new Map([...next].map(([el, role]) => [role, el]));
      const nextFrame = (roles.has('vitals') || roles.has('alerts')) && resize && desktop ? roles.get('frame') : null;
      resetColumns(nextFrame);
      if (!nextFrame) { settleArrival(); return; }
      frame = nextFrame;
      const note = roles.get('note'), handoff = roles.get('handoff');
      const items = (...roles) => [...next].filter(([,value]) => roles.includes(value)).map(([el]) => el);
      peers = [...next].filter(([,role]) => isPeer(role));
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
      if (lead && fill) fill.setAttribute('data-hhr-alert-fill', '');
      const initial = !frame.hasAttribute('data-hhr-round-columns');
      if (initial) frame.setAttribute('data-hhr-round-columns','');
      // Seed the common desktop case before measuring. pack() still checks actual visibility.
      if (initial && desktop.matches && !peers.some(([item, role]) => role === 'before' && !item.matches('[data-hhr-daily-report=closed]')))
        set(frame, '--hhr-round-line', '1');
      // Seed the side layout, tile roles and closed overview before the first grid read. pack() confirms visibility.
      if (initial && desktop.matches && (signs || frame.hasAttribute('data-hhr-round-clinical')) &&
          frame.matches('[data-hhr-round-holds~="empty-peer"],[data-hhr-round-holds~="empty-request"]'))
        frame.setAttribute('data-hhr-round-side', stacks[2].length ? 'care tiles' : signs ? 'tiles' : 'tiles full');
      if (desktop.matches && frame.hasAttribute('data-hhr-round-side')) {
        const { ordered, deniedSet, tileRoles } = orderTiles(collectTiles());
        if (ordered.length) {
          applyTileRoles(ordered, deniedSet, tileRoles); placed = ordered;
          if (initial && stacks[2].length && frame.hasAttribute('data-hhr-round-clinical')) showOverview(ordered.length - deniedSet.size, deniedSet.size);
        }
      }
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
      if (!tableSections.length || !held?.isConnected || !desktop?.matches) return;
      const scrollPort = tableScrollPort();
      const top = scrollPort ? edge - scrollPort.getBoundingClientRect().top - scrollPort.clientTop : edge;
      tableTop = Math.max(0, top) + 'px';
      for (const section of tableSections) set(section, '--hhr-table-top', tableTop);
    }
    function revealTableControl(control) {
      if (!held?.contains(control) || !desktop?.matches) return;
      const head = control.closest?.('tbody')?.closest('table')?.tHead;
      if (!head || getComputedStyle(head).containerName !== 'hhr-treatment-head') return;
      // A control under a sticky heading can be inside the viewport, so native focus scrolling leaves it hidden.
      const room = control.getBoundingClientRect().top - head.getBoundingClientRect().bottom;
      if (room < 0) (tableScrollPort() || window).scrollBy({top:room - 4, behavior:'instant'});
    }
    function clear({keepTableTop = false} = {}) {
      // A replacement tab bar can reuse the offset on the first layout pass.
      // Release every old node. placeTableHeads still measures the new scrollport before paint.
      const seed = keepTableTop ? tableTop : '';
      refresh(null);
      tableTop = seed;
    }
    // For a caller that changes the position of the tabs or which leading rows take a line.
    return {refresh, stopWatching, clear, repack:pack, placeTableHeads, revealTableControl};
  }
  globalThis.HhrFichaRoundLayout = Object.freeze({create, planTiles});
})();
