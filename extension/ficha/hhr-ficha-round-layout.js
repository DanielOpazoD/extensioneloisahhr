// Apply native round layout marks, desktop column packing, and arrival settling without moving React-owned controls.
(() => {
  'use strict';
  const attribute = 'data-hhr-round';
  const {
    GRID_ITEM, HOLDS, FRAME_HOLDS, FRAME_ROLES, RAIL, PAGE,
    byId, isEmptyPeer, cardOf, gridSpan, planTiles, computeSurfaceMarks, layout,
  } = globalThis.HhrFichaRoundMap;

  // Sibling cards belong to React. Keep them in place on the lines of a shared CSS grid: the
  // note with the handoff and the alerts beside it, the signs, the care instructions with the
  // empty requests. Cards that share a line and a column stack by their intrinsic heights.
  // On desktop the packed note anchors the reading row. When its structure is unknown,
  // wait for the whole frame as before (DEC-022). Neither path extends the arrival deadline.
  const ROW_STILL = 32;
  const ARRIVING = 'data-hhr-round-arriving', STILL = 200, ARRIVAL_MOST = 2500;
  const LOADING = '.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child';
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
      const row = desktop
        ? globalThis.HhrFichaLoadingDom?.readingRow(held, held, false, !desktop.matches)
        : null;
      // Pending placeholders cannot settle. Avoid forcing layout after each new section.
      let loading = !row && Boolean(held.querySelector(LOADING));
      let shape = '';
      if (row) {
        const second = row.vitals.closest('[data-hhr-round="peer"]') ? row.diagnosis : row.vitals;
        const boxes = [row.note.getBoundingClientRect(), second.getBoundingClientRect()];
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
      const routeChanged = Boolean(arrival && arrival.page !== location.pathname);
      if (!round || arrival?.round !== round || routeChanged) {
        const reusedSameRound = Boolean(round && arrival?.round === round && routeChanged);
        if (arrival) {
          clearTimeout(arrival.timer);
          arrival.round.removeAttribute(ARRIVING);
          if (!round || arrival.round !== round) clearOverview();
          else if (dismiss) closeOverview();
        }
        // Only a ficha that opens loading waits; a reused frame across an SPA switch also waits while loading stage is active.
        const stillLoading = Boolean(
          round && (round.querySelector(LOADING) || (reusedSameRound && document.documentElement.hasAttribute('data-hhr-ficha-loading')))
        );
        arrival = round ? { round, page:location.pathname, since:Date.now(), shape:'', still:0, done:!stillLoading, timer:0 } : null;
        if (!arrival || arrival.done) return;
        round.setAttribute(ARRIVING, '');
      }
    }
    const desktop = globalThis.matchMedia?.('(min-width:1100px)');
    const sizeKey = (w, h) => `${Math.round(w * 2)}x${Math.round(h * 2)}`;
    let observedSizes = new WeakMap();
    const recordObservedSize = (el, rect) => {
      if (el && rect) observedSizes.set(el, sizeKey(rect.width, rect.height));
    };
    // Updating margins does not resize the observed border boxes. Repack before paint,
    // ignoring spec-mandated initial ResizeObserver echoes that match the just-measured box.
    const onResize = entries => {
      if (!Array.isArray(entries) || !entries.length) { pack(); return; }
      let changed = false;
      for (const entry of entries) {
        const target = entry.target;
        const box = entry.borderBoxSize?.[0];
        const w = box ? box.inlineSize : entry.contentRect?.width;
        const h = box ? box.blockSize : entry.contentRect?.height;
        if (!Number.isFinite(w) || !Number.isFinite(h)) { changed = true; break; }
        const nextKey = sizeKey(w, h);
        if (observedSizes.get(target) !== nextKey) {
          observedSizes.set(target, nextKey);
          changed = true;
        }
      }
      if (changed) pack();
    };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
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
    const collectTiles = () => [...requests, ...peers.filter(([, role]) => role === 'peer').map(([el]) => el).filter(isEmptyPeer)]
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
    const pruneStaleTiles = () => {
      if (!frame) return;
      const valid = new Set(collectTiles());
      const nextPlaced = [];
      for (const tile of new Set([...placed, ...frame.querySelectorAll('[data-hhr-round-tile]')])) {
        if (!valid.has(tile)) release(tile);
        else nextPlaced.push(tile);
      }
      placed = nextPlaced;
      if (!nextPlaced.length && (overview || frame.hasAttribute('data-hhr-round-overview'))) clearOverview();
    };
    function measurePack() {
      // A synchronous refresh or resize supersedes a queued fallback measurement.
      if (pending) { cancelAnimationFrame(pending); pending = 0; }
      if (arrival && arrival.page !== location.pathname) return { action: 'noop' };
      if (!frame?.isConnected || !desktop?.matches) return { action: 'clear-overview' };
      // While the loading stage veils the page and the reading row is still loading, skip
      // intermediate column/tile geometry passes until the clinical row is ready to measure.
      if (arrival && !arrival.done && document.documentElement.hasAttribute('data-hhr-ficha-loading') &&
          !globalThis.HhrFichaLoadingDom?.readingRow(frame)) {
        return { action: 'veiled' };
      }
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
          const rect = item.getBoundingClientRect();
          recordObservedSize(item, rect);
          heights.set(item, rect.height);
          top += rect.height;
        }
      }
      const list = cardOf(fill)?.querySelector(':scope > .MuiCardContent-root > .MuiBox-root:first-child');
      const listed = list?.childElementCount ? list.lastElementChild.getBoundingClientRect().bottom - list.firstElementChild.getBoundingClientRect().top : 0;
      const nextNeed = list ? Math.ceil(heights.get(fill) - list.getBoundingClientRect().height + listed) + 'px' : null;
      // Only the traditional second row reserves space below the vital signs for the care orders.
      const signsBox = signs ? signs.getBoundingClientRect() : null;
      if (signs && signsBox) recordObservedSize(signs, signsBox);
      const signsBeside = Boolean(signsBox && signsBox.height > 0 && getComputedStyle(signs).getPropertyValue('--hhr-signs-beside'));
      // Alerts are last in the handoff stack. Their offset already includes every preceding item.
      const beside = fill
        ? (offsets.get(fill) ?? 0)
        : (heights.get(stacks[1][0]) ?? (signsBeside ? signsBox.height : 0));
      const leadHeight = heights.get(lead);
      const evoCard = lead ? byId(lead, 'evolution') : null;
      const card = evoCard?.getClientRects().length ? evoCard : (lead && [...lead.querySelectorAll('.MuiCard-root')].find(el => el.getClientRects().length));
      const around = card ? leadHeight - card.getBoundingClientRect().height : 0;
      const hasSigns = Boolean(signsBox && signsBox.height > 0 && !signsBeside);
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
      return {
        action: 'apply',
        peerPlans, leadingRows, offsets, nextNeed, signsBox, beside, card, around,
        hasSigns, tiles, fullTiles, side, ordered, deniedSet, tileRoles, compact,
        gap, colGap, inset, frameBox, beforeHeight, tileRects, leadOffsets,
      };
    }
    function applyPack(plan) {
      if (!plan || plan.action === 'noop') return { floorChanged: false };
      if (plan.action === 'clear-overview') { clearOverview(); settleArrival(); return { floorChanged: false }; }
      if (plan.action === 'veiled') {
        pruneStaleTiles();
        settleArrival();
        if (arrival && !arrival.done) return { floorChanged: false };
        return applyPack(measurePack());
      }
      const {
        peerPlans, leadingRows, offsets, nextNeed, signsBox, beside, card, around,
        hasSigns, tiles, fullTiles, side, ordered, deniedSet, tileRoles, compact,
        gap, colGap, inset, frameBox, beforeHeight, tileRects, leadOffsets,
      } = plan;
      // Phase 1 (batched writes): apply grid spans, offsets, alert need, side & tile role attributes together.
      // Track only mutations that can invalidate frameBox, signsBox, ::before, or tile dimensions.
      let tilesMutated = false;
      for (const [peer, span] of peerPlans) set(peer, '--hhr-round-span', span === 12 ? '' : String(span));
      // Leave CSS defaults alone. Empty values clear a previous override without
      // propagating a redundant inherited property through the entire summary.
      if (set(frame, '--hhr-round-line', leadingRows === 1 ? '' : String(leadingRows + 1))) tilesMutated = true;
      for (const [el, top] of offsets) set(el, '--hhr-round-offset', top ? top + 'px' : '');
      if (fill) set(fill, '--hhr-round-need', nextNeed || '');
      let floorChanged = false;
      if (leadCard && leadCard !== card) { leadCard.style.removeProperty('--hhr-round-floor'); floorChanged = true; }
      leadCard = card || null;
      if (leadCard && set(leadCard, '--hhr-round-floor',
        fill ? 'max(0px, clamp(9rem, ' + (nextNeed || '9rem') + ', 21rem) + ' + (beside - around) + 'px)' : Math.max(0, beside - around) + 'px')) {
        floorChanged = true;
      }
      const overviewState = () => overview.parentElement === frame && frame.getAttribute('data-hhr-round-overview') + ':' + overview.textContent;
      const prevOverview = overviewState();
      if (!compact) clearOverview();
      const folded = compact && showOverview(tiles.length - deniedSet.size, deniedSet.size);
      if (overviewState() !== prevOverview) tilesMutated = true;
      const tileSet = new Set(tiles);
      for (const tile of new Set([...placed, ...frame.querySelectorAll('[data-hhr-round-tile]')])) {
        if (!tileSet.has(tile)) { release(tile); tilesMutated = true; }
      }
      placed = tiles;
      if (attr(frame, 'data-hhr-round-side', side || null)) tilesMutated = true;
      if (applyTileRoles(ordered, deniedSet, tileRoles)) tilesMutated = true;
      // Only the care items below signs consume this offset. Never invalidate the entire frame.
      const belowSigns = hasSigns && tiles.length && !frame.matches('[data-hhr-round-holds~="exam"]');
      if (!belowSigns) for (const item of stacks[2]) set(item, '--hhr-round-under', '');

      // A folded detail has no visible tiles or signs underneath. Keep the column sizing below.
      if (ordered.length && !folded) {
        const fresh = tilesMutated || !frameBox;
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
      return { floorChanged };
    }
    function pack() {
      return applyPack(measurePack());
    }
    function stopWatching() {
      lastContentFrame = null;
      observedSizes = new WeakMap();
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
      for (const tile of new Set([...placed, ...(frame ? frame.querySelectorAll('[data-hhr-round-tile]') : [])])) release(tile);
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
    let held = null, railed = null, paged = null, previousSurfaceAttrs = new Map();
    function markRoundSurfaces(round) {
      const attrs = computeSurfaceMarks(round, attribute);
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
      const rail = before?.matches(GRID_ITEM) && before.childElementCount === 1 &&
        before.firstElementChild.matches('.MuiGrid-container') &&
        !before.querySelector('section[id],.MuiCard-root,.MuiPaper-root,table,form') ? before : null;
      if (railed && railed !== rail) {
        railed.removeAttribute(RAIL);
        if (railed.isConnected && round) schedule();
      }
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
    function refresh(main, prepareColumns, visibility, options) {
      const deferPack = Boolean(options?.deferPack);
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
        if (!deferPack) pack();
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
      stacks = [[note], [...(handoff ? [handoff] : []), ...alerts], items('care', 'care-card')];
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
      if (!deferPack) pack();
    }
    let cachedScrollHeld = null, cachedScrollPort = null;
    function tableScrollPort() {
      if (cachedScrollHeld === held && (!cachedScrollPort || cachedScrollPort.isConnected)) return cachedScrollPort;
      cachedScrollHeld = held;
      cachedScrollPort = null;
      for (let parent = held.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (/^(auto|scroll|hidden)$/.test(getComputedStyle(parent).overflowY)) { cachedScrollPort = parent; break; }
      }
      return cachedScrollPort;
    }
    function measureTableHeads(edge) {
      if (!tableSections.length || !held?.isConnected || !desktop?.matches) return null;
      const scrollPort = tableScrollPort();
      const top = scrollPort ? edge - scrollPort.getBoundingClientRect().top - scrollPort.clientTop : edge;
      return Math.max(0, top) + 'px';
    }
    function applyTableHeads(nextTop) {
      if (nextTop == null) return;
      tableTop = nextTop;
      for (const section of tableSections) set(section, '--hhr-table-top', tableTop);
    }
    function placeTableHeads(edge) {
      applyTableHeads(measureTableHeads(edge));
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
    return {refresh, stopWatching, clear, repack:pack, measurePack, applyPack, placeTableHeads, measureTableHeads, applyTableHeads, revealTableControl};
  }
  globalThis.HhrFichaRoundLayout = Object.freeze({create, planTiles});
})();
