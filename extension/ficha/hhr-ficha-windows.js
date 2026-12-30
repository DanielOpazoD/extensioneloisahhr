/**
 * Lightweight window manager for Ficha Médico (DEC-206):
 * - Universal drag for native MUI dialogs, Evolución workspace (editor + reference rail),
 *   Allergies/RAM modal, floating Centro HHR and extension <dialog> modals using left/top
 *   CSS custom properties (zero transform/translate so position:fixed descendants such as
 *   vital-history tooltips stay viewport-anchored).
 * - Bottom dock organizing 1..N minimized native forms (and minimized Centro HHR) in a
 *   clean horizontal tray that always preserves a clear lane and z-index below Eloísa's
 *   SpeedDial Actions button and expanded menu, above Cambios pendientes and off Recordatorios.
 * - Multi-window stacking order (bring-to-front on pointerdown + subtle cascade) without
 *   reparenting React nodes or bypassing native MUI modality/focus traps.
 *
 * Driven by HhrFichaDialogs.scan()/dispose() — 0 extra MutationObservers, 0 storage, 0 HTTP,
 * 0-PHI, 100 % reversible in «Eloísa original» (OFF).
 */
(() => {
  'use strict';
  globalThis.HhrFichaWindows?.dispose?.();

  const { select, words, isMinimizedDialog } = globalThis.HhrEloisaMap;
  const marks = globalThis.HhrFichaMarks.owner('ficha-windows');
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const styled = () => compact() ||
    document.documentElement.hasAttribute('data-hhr-worklist-page') ||
    document.documentElement.hasAttribute('data-hhr-care-owns-view');

  const INTERACTIVE = [
    'button', 'a[href]', 'input', 'select', 'textarea', 'label', '[tabindex]:not([tabindex="-1"])',
    '[role="button"]', '[role="tab"]', '[role="menuitem"]', '[role="option"]', '[role="combobox"]',
    '[role="checkbox"]', '[role="switch"]', '[contenteditable="true"]', '[data-hhr-allergy-tabs]',
    '.hhr-checklist-launcher', '.hhr-center-resize',
  ].join(',');
  const OPEN_POPUP = '.MuiPopover-root:not(.MuiModal-hidden), .MuiMenu-root:not(.MuiModal-hidden), .MuiAutocomplete-popper';
  const DIALOG_HEADER = [
    ':scope > .MuiStack-root:first-child', ':scope > .MuiDialogTitle-root',
    ':scope > form > .MuiDialogTitle-root', '[data-hhr-dialog-part="header"]',
    '[data-hhr-discharge-part="header"]', '[data-hhr-signature="header"]', '[data-hhr-plan-form="header"]',
  ].join(',');
  const NATIVE_DLG_HEADER = ':scope > header, :scope > .frame > header, :scope > .hhr-labs-head,' +
    ' :scope > .hhr-sv-head, :scope > .vh-head, [data-hhr-win-handle]';
  const CENTER_HEADER = '.hhr-rx-header, .hhr-center-header, .hhr-center-patientbar, .hhr-preview-header';
  const ALLERGY_OPEN = '#allergyEntrySection[data-hhr-allergy-modal="open"], #ramEntrySection[data-hhr-allergy-modal="open"]';
  const FOREIGN_MUI = '[data-hhr-templates-ui],#hhr-prescription-print-modal,.hhr-checklist-dialog,.MuiModal-hidden,[hidden]';
  const DRAG_THRESHOLD = 4, DOCK_GAP = 8, DOCK_MIN_W = 172, DOCK_MAX_W = 252, DOCK_ROW_H = 44;

  let dockOrder = new WeakMap(), movedState = new WeakMap(), stackRank = new WeakMap(), cascaded = new WeakSet();
  const styledNodes = new Set(), movedNodes = new Set(), stackedRoots = new Set(), shadowCleanups = new Set();
  let dockSeq = 0, stackSeq = 0, activeDrag = null, resizeFrame = 0, listening = false, disposed = false;

  const vp = () => {
    const v = globalThis.visualViewport;
    return { left: v ? Math.round(v.offsetLeft) : 0, top: v ? Math.round(v.offsetTop) : 0,
      width: v ? Math.round(v.width) : window.innerWidth, height: v ? Math.round(v.height) : window.innerHeight };
  };

  function setProp(el, name, value) {
    if (!el) return;
    if (value == null || value === '') el.style.removeProperty(name);
    else { el.style.setProperty(name, String(value)); styledNodes.add(el); }
  }
  const clearNodeProps = (el, names) => { if (el) for (const name of names) el.style.removeProperty(name); };
  const isVisibleRect = el => {
    if (!el?.isConnected || el.closest('.MuiModal-hidden,[hidden]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  function findMuiHeader(paper) {
    for (const sel of DIALOG_HEADER.split(',')) {
      const node = paper.querySelector(sel.trim());
      if (node && paper.contains(node)) return node;
    }
    return null;
  }

  function clampFixed(x, y, width, height, handleHeight = 40) {
    const { left, top, width: vw, height: vh } = vp();
    const keepVisibleX = Math.min(Math.max(120, Math.round(width * 0.45)), Math.max(120, vw - 24));
    const minX = left + 8 - Math.max(0, width - keepVisibleX), maxX = left + vw - keepVisibleX - 8;
    const minY = top + 4, maxY = Math.max(minY, top + vh - Math.min(Math.max(handleHeight, 36), Math.max(36, height)));
    return { x: Math.round(Math.min(maxX, Math.max(minX, x))), y: Math.round(Math.min(maxY, Math.max(minY, y))) };
  }

  function writingBounds(container) {
    const paper = container.querySelector(':scope > .MuiDialog-paper');
    const rail = container.querySelector(':scope > #hhr-evolution-reference');
    const rects = [paper, rail].filter(el => el && !el.hidden && isVisibleRect(el)).map(el => el.getBoundingClientRect());
    if (!rects.length) return null;
    const left = Math.min(...rects.map(r => r.left)), right = Math.max(...rects.map(r => r.right));
    const top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.bottom));
    return { left, top, width: right - left, height: bottom - top };
  }

  function applyMoved(node, state) {
    if (!node?.isConnected) return;
    if (state.mode === 'writing') {
      setProp(node, '--hhr-win-dx', `${state.dx}px`);
      setProp(node, '--hhr-win-dy', `${state.dy}px`);
      node.setAttribute('data-hhr-win-moved', '1');
      movedNodes.add(node);
      return;
    }
    setProp(node, '--hhr-win-x', `${state.x}px`);
    setProp(node, '--hhr-win-y', `${state.y}px`);
    if (state.w > 0) setProp(node, '--hhr-win-w', `${state.w}px`);
    node.setAttribute('data-hhr-win-moved', '1');
    movedNodes.add(node);
    if (state.mode === 'allergy') {
      const chrome = document.querySelector('[data-hhr-allergy-chrome]');
      if (chrome) {
        setProp(chrome, '--hhr-win-chrome-x', `${state.x + state.chromeOffsetX}px`);
        setProp(chrome, '--hhr-win-chrome-y', `${state.y + state.chromeOffsetY}px`);
        chrome.setAttribute('data-hhr-win-moved', '1');
        movedNodes.add(chrome);
      }
    }
  }

  function resetMoved(node, forget = true) {
    if (!node) return;
    node.removeAttribute('data-hhr-win-moved');
    clearNodeProps(node, ['--hhr-win-x', '--hhr-win-y', '--hhr-win-w', '--hhr-win-dx', '--hhr-win-dy']);
    movedNodes.delete(node);
    if (movedState.get(node)?.mode === 'allergy') {
      const chrome = document.querySelector('[data-hhr-allergy-chrome]');
      if (chrome) {
        chrome.removeAttribute('data-hhr-win-moved');
        clearNodeProps(chrome, ['--hhr-win-chrome-x', '--hhr-win-chrome-y']);
        movedNodes.delete(chrome);
      }
    }
    if (forget) movedState.delete(node);
  }

  function reclampMoved() {
    for (const node of [...movedNodes]) {
      if (!node.isConnected) { movedNodes.delete(node); continue; }
      const state = movedState.get(node);
      if (!state) continue;
      if (node.matches('.MuiDialog-paperFullScreen, [data-hhr-win-minimized="1"]')) {
        resetMoved(node, false);
        continue;
      }
      if (state.mode === 'writing') {
        const box = writingBounds(node);
        if (!box) continue;
        const clamped = clampFixed(box.left, box.top, box.width, box.height, 44);
        const adjX = clamped.x - box.left;
        const adjY = clamped.y - box.top;
        if (Math.abs(adjX) > 1 || Math.abs(adjY) > 1) {
          state.dx = Math.round(state.dx + adjX);
          state.dy = Math.round(state.dy + adjY);
          applyMoved(node, state);
        }
        continue;
      }
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const clamped = clampFixed(state.x, state.y, rect.width, rect.height, 42);
      if (clamped.x !== state.x || clamped.y !== state.y) {
        state.x = clamped.x;
        state.y = clamped.y;
        applyMoved(node, state);
      }
    }
  }

  function hasOpenPopup() {
    if (document.querySelector(OPEN_POPUP)) return true;
    try { return Boolean(document.querySelector('.hhr-checklist-action-menu:popover-open')); } catch { return false; }
  }

  function resolveDragTarget(eventTarget, clientY, shadowCtx = null) {
    if (!eventTarget || eventTarget.nodeType !== 1) return null;
    if (eventTarget.closest(INTERACTIVE)) return null;
    if (hasOpenPopup()) return null;

    if (shadowCtx) {
      const { dialog: shadowDialog, handle } = shadowCtx;
      if (!shadowDialog?.open || !handle?.isConnected || !handle.contains(eventTarget)) return null;
      return { node: shadowDialog, mode: 'dialog', handle };
    }

    const allergy = eventTarget.closest(ALLERGY_OPEN);
    if (allergy) {
      const header = eventTarget.closest('.MuiCardHeader-root');
      if (header && allergy.contains(header)) return { node: allergy, mode: 'allergy', handle: header };
      return null;
    }

    const centerModal = eventTarget.closest('#hhr-prescription-print-modal');
    if (centerModal) {
      if (centerModal.dataset.panelMode === 'docked' || centerModal.dataset.minimized === 'true' ||
          centerModal.dataset.expanded === 'true') return null;
      const dialog = eventTarget.closest('.hhr-rx-dialog, .hhr-center-dialog');
      if (!dialog) return null;
      const header = eventTarget.closest(CENTER_HEADER);
      const onHeader = Boolean(header && dialog.contains(header));
      const dRect = !onHeader ? dialog.getBoundingClientRect() : null;
      const onTopStrip = Boolean(dRect && clientY >= dRect.top && clientY <= dRect.top + 44);
      if (onHeader || onTopStrip) return { node: dialog, mode: 'fixed-paper', handle: header || dialog };
      return null;
    }

    const paper = eventTarget.closest(select.dialogPaper);
    if (paper && !paper.closest(FOREIGN_MUI) && !paper.classList.contains('MuiDialog-paperFullScreen') && !isMinimizedDialog(paper)) {
      const writing = paper.parentElement?.matches('.MuiDialog-container[data-hhr-writing]') ? paper.parentElement : null;
      const header = findMuiHeader(paper);
      const onHeader = Boolean(header && header.contains(eventTarget));
      const rect = !onHeader && !header ? paper.getBoundingClientRect() : null;
      const onTopStrip = Boolean(rect && clientY >= rect.top && clientY <= rect.top + 38);
      if (!onHeader && !onTopStrip) return null;
      if (writing) return { node: writing, mode: 'writing', handle: header || paper };
      return { node: paper, mode: 'fixed-paper', handle: header || paper };
    }

    const nativeDialog = eventTarget.closest('dialog[open]');
    if (nativeDialog && !nativeDialog.closest('#hhr-evolution-reference')) {
      const header = nativeDialog.querySelector(NATIVE_DLG_HEADER);
      const onHeader = Boolean(header && header.contains(eventTarget));
      const rect = !onHeader ? nativeDialog.getBoundingClientRect() : null;
      const onTopStrip = Boolean(!header && rect && clientY >= rect.top && clientY <= rect.top + 38);
      if (onHeader || onTopStrip) return { node: nativeDialog, mode: 'dialog', handle: header || nativeDialog };
    }
    return null;
  }

  function finishDrag(cancel = false) {
    if (!activeDrag) return;
    const drag = activeDrag;
    if (!cancel && drag.started && drag.frame) {
      cancelAnimationFrame(drag.frame);
      drag.frame = 0;
      paintDrag();
    } else if (drag.frame) {
      cancelAnimationFrame(drag.frame);
      drag.frame = 0;
    }
    activeDrag = null;
    drag.handle.removeAttribute('data-hhr-win-grabbing');
    document.documentElement.removeAttribute('data-hhr-win-dragging');
    try {
      if (drag.captured && drag.captureEl?.hasPointerCapture?.(drag.pointerId)) {
        drag.captureEl.releasePointerCapture(drag.pointerId);
      }
    } catch { /* Pointer capture already released. */ }
    drag.sourceRoot.removeEventListener('pointermove', onPointerMove, true);
    drag.sourceRoot.removeEventListener('pointerup', onPointerEnd, true);
    drag.sourceRoot.removeEventListener('pointercancel', onPointerCancel, true);
    if (cancel && drag.started && !drag.hadPrev) resetMoved(drag.node, true);
  }

  function paintDrag() {
    if (!activeDrag) return;
    activeDrag.frame = 0;
    const drag = activeDrag;
    const moveX = drag.lastX - drag.startX;
    const moveY = drag.lastY - drag.startY;
    if (drag.mode === 'writing') {
      const nextLeft = drag.originBox.left + moveX;
      const nextTop = drag.originBox.top + moveY;
      const clamped = clampFixed(nextLeft, nextTop, drag.originBox.width, drag.originBox.height, drag.handleH);
      const state = {
        mode: 'writing',
        dx: Math.round(drag.baseDx + (clamped.x - drag.originBox.left)),
        dy: Math.round(drag.baseDy + (clamped.y - drag.originBox.top)),
      };
      movedState.set(drag.node, state);
      applyMoved(drag.node, state);
      return;
    }
    const clamped = clampFixed(drag.originX + moveX, drag.originY + moveY, drag.width, drag.height, drag.handleH);
    const state = {
      mode: drag.mode,
      x: clamped.x,
      y: clamped.y,
      w: drag.lockWidth,
      chromeOffsetX: drag.chromeOffsetX,
      chromeOffsetY: drag.chromeOffsetY,
    };
    movedState.set(drag.node, state);
    applyMoved(drag.node, state);
  }

  function onPointerMove(event) {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    activeDrag.lastX = event.clientX;
    activeDrag.lastY = event.clientY;
    if (!activeDrag.started) {
      if (Math.hypot(activeDrag.lastX - activeDrag.startX, activeDrag.lastY - activeDrag.startY) < DRAG_THRESHOLD) return;
      activeDrag.started = true;
      activeDrag.handle.setAttribute('data-hhr-win-grabbing', '1');
      document.documentElement.setAttribute('data-hhr-win-dragging', '1');
      try {
        activeDrag.captureEl.setPointerCapture?.(activeDrag.pointerId);
        activeDrag.captured = true;
      } catch { /* Synthetic pointer events without active capture. */ }
    }
    event.preventDefault();
    if (!activeDrag.frame) activeDrag.frame = requestAnimationFrame(paintDrag);
  }

  const onPointerEnd = event => { if (activeDrag && event.pointerId === activeDrag.pointerId) finishDrag(false); };
  const onPointerCancel = event => { if (activeDrag && event.pointerId === activeDrag.pointerId) finishDrag(true); };

  function beginPointer(event, shadowCtx = null) {
    if (disposed || !styled() || event.button !== 0 || event.isPrimary === false) return;
    const root = event.target?.closest?.('.MuiDialog-root');
    if (root && !root.hasAttribute('data-hhr-win-minimized-root')) bringToFront(root);
    const target = resolveDragTarget(event.target, event.clientY, shadowCtx);
    if (!target) return;
    finishDrag(false);
    const prev = movedState.get(target.node);
    const rect = target.mode === 'writing' ? writingBounds(target.node) : target.node.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const handleRect = target.handle.getBoundingClientRect();
    let chromeOffsetX = 0, chromeOffsetY = 0;
    if (target.mode === 'allergy') {
      const chromeRect = document.querySelector('[data-hhr-allergy-chrome]')?.getBoundingClientRect();
      if (chromeRect) {
        chromeOffsetX = Math.round(chromeRect.left - rect.left);
        chromeOffsetY = Math.round(chromeRect.top - rect.top);
      }
    }
    const sourceRoot = shadowCtx ? shadowCtx.dialog.getRootNode() : document;
    activeDrag = {
      node: target.node, mode: target.mode, handle: target.handle, captureEl: target.handle, sourceRoot,
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY,
      originX: Math.round(rect.left), originY: Math.round(rect.top), originBox: rect,
      baseDx: prev?.mode === 'writing' ? prev.dx : 0, baseDy: prev?.mode === 'writing' ? prev.dy : 0,
      width: Math.round(rect.width), height: Math.round(rect.height),
      lockWidth: target.mode === 'fixed-paper' ? Math.round(rect.width) : 0, handleH: Math.round(handleRect.height || 40),
      chromeOffsetX, chromeOffsetY, hadPrev: Boolean(prev), started: false, captured: false, frame: 0,
    };
    sourceRoot.addEventListener('pointermove', onPointerMove, true);
    sourceRoot.addEventListener('pointerup', onPointerEnd, true);
    sourceRoot.addEventListener('pointercancel', onPointerCancel, true);
  }

  function onDoubleClick(event, shadowCtx = null) {
    if (disposed || !styled()) return;
    const target = resolveDragTarget(event.target, event.clientY, shadowCtx);
    if (!target) return;
    if (movedState.has(target.node) || target.node.hasAttribute('data-hhr-win-moved')) {
      event.preventDefault();
      resetMoved(target.node, true);
    }
  }

  function onMinimizedClick(event) {
    if (disposed || !compact() || event.button !== 0) return;
    const paper = event.target?.closest?.('.MuiDialog-paper[data-hhr-win-minimized="1"]');
    if (!paper || event.target.closest('button, a, input')) return;
    const restoreBtn = paper.querySelector(select.dialogMaximizeBtn);
    if (restoreBtn && !restoreBtn.disabled) {
      event.preventDefault();
      restoreBtn.click();
    }
  }

  function attachDialogDrag(dialog, handle) {
    if (!dialog || !handle || disposed || !styled()) return () => {};
    handle.setAttribute('data-hhr-win-handle', '1');
    const ctx = { dialog, handle };
    const down = event => beginPointer(event, ctx);
    const dbl = event => onDoubleClick(event, ctx);
    dialog.addEventListener('pointerdown', down, true);
    dialog.addEventListener('dblclick', dbl, true);
    const stop = () => {
      shadowCleanups.delete(stop);
      dialog.removeEventListener('pointerdown', down, true);
      dialog.removeEventListener('dblclick', dbl, true);
      handle.removeAttribute('data-hhr-win-handle');
      handle.removeAttribute('data-hhr-win-grabbing');
      resetMoved(dialog, true);
    };
    shadowCleanups.add(stop);
    return stop;
  }

  function cleanTitleText(paper) {
    const titleEl = paper.querySelector(select.dialogTitle);
    if (!titleEl) return 'Ventana';
    let text = '';
    for (const node of titleEl.childNodes) {
      if (node.nodeType === 3) text += node.data;
      else if (node.nodeType === 1 && !node.matches('button,[role="button"],.hhr-checklist-launcher')) text += node.textContent || '';
    }
    return text.replace(/\s+/g, ' ').trim() || words(titleEl) || 'Ventana';
  }

  const isInteractiveOpenRoot = r => {
    if (!r?.isConnected || r.hasAttribute('data-hhr-win-minimized-root') || r.closest(FOREIGN_MUI)) return false;
    if (r.closest('[aria-hidden="true"], [inert]')) return false;
    const paper = r.querySelector(select.dialogPaper);
    return Boolean(paper && !isMinimizedDialog(paper) && !paper.closest('[aria-hidden="true"], [inert]') && isVisibleRect(paper));
  };

  function clearRootStack(r) {
    if (!r) return;
    r.removeAttribute('data-hhr-win-stacked-root');
    r.removeAttribute('data-hhr-win-stack-upper');
    clearNodeProps(r, ['--hhr-win-stack']);
    r.querySelector(':scope > .MuiBackdrop-root')?.removeAttribute('data-hhr-win-quiet-backdrop');
    stackedRoots.delete(r);
  }

  function bringToFront(root) {
    const doc = document.documentElement;
    if (doc.hasAttribute('data-hhr-win-modal-lock') || doc.hasAttribute('data-hhr-signature-active')) return;
    if (!isInteractiveOpenRoot(root)) return;
    const openRoots = [...document.querySelectorAll('.MuiDialog-root')].filter(isInteractiveOpenRoot);
    if (openRoots.length < 2) return;
    stackSeq += 1;
    stackRank.set(root, stackSeq);
    applyOpenStack(openRoots, false);
  }

  function applyOpenStack(openRoots, modalLocked = false) {
    const doc = document.documentElement;
    const activeSet = new Set(openRoots);
    for (const prev of [...stackedRoots]) {
      if (!prev.isConnected || !activeSet.has(prev) || openRoots.length < 2) clearRootStack(prev);
    }
    if (openRoots.length < 2) {
      doc.removeAttribute('data-hhr-win-stacked');
      for (const r of openRoots) clearRootStack(r);
      return;
    }
    doc.setAttribute('data-hhr-win-stacked', '1');
    const ordered = [...openRoots].sort((a, b) => (stackRank.get(a) || 0) - (stackRank.get(b) || 0));
    ordered.forEach((r, idx) => {
      const rank = idx + 1;
      stackRank.set(r, rank);
      stackedRoots.add(r);
      r.setAttribute('data-hhr-win-stacked-root', '1');
      setProp(r, '--hhr-win-stack', String(rank));
      const isPassThrough = idx > 0 && !(modalLocked && idx === ordered.length - 1);
      if (isPassThrough) r.setAttribute('data-hhr-win-stack-upper', '1');
      else r.removeAttribute('data-hhr-win-stack-upper');
      const backdrop = r.querySelector(':scope > .MuiBackdrop-root');
      if (backdrop) {
        if (isPassThrough) backdrop.setAttribute('data-hhr-win-quiet-backdrop', '1');
        else backdrop.removeAttribute('data-hhr-win-quiet-backdrop');
      }
    });
    stackSeq = ordered.length;
  }

  function maybeCascade(openPapers) {
    if (openPapers.length < 2) return;
    const rects = openPapers.map(p => ({ paper: p, rect: p.getBoundingClientRect() }));
    for (let i = 1; i < rects.length; i += 1) {
      const { paper, rect } = rects[i];
      if (cascaded.has(paper) || movedState.has(paper) || paper.classList.contains('MuiDialog-paperFullScreen') ||
          paper.parentElement?.matches('.MuiDialog-container[data-hhr-writing]')) continue;
      const overlapsPrev = rects.slice(0, i).some(other =>
        Math.abs(other.rect.left - rect.left) <= 12 && Math.abs(other.rect.top - rect.top) <= 12
      );
      if (!overlapsPrev) continue;
      cascaded.add(paper);
      const step = Math.min(i, 4) * 20;
      const clamped = clampFixed(rect.left + step, rect.top + step, rect.width, rect.height, 42);
      const state = { mode: 'fixed-paper', x: clamped.x, y: clamped.y, w: Math.round(rect.width), chromeOffsetX: 0, chromeOffsetY: 0 };
      movedState.set(paper, state);
      applyMoved(paper, state);
    }
  }

  function collectDockItems(papers) {
    const items = [];
    for (const paper of papers || []) {
      if (!paper.isConnected || paper.closest(FOREIGN_MUI) || !isMinimizedDialog(paper)) continue;
      if (!dockOrder.has(paper)) dockOrder.set(paper, ++dockSeq);
      items.push({ kind: 'mui', el: paper, order: dockOrder.get(paper) });
    }
    const centerModal = document.getElementById('hhr-prescription-print-modal');
    const centerRestore = centerModal?.dataset.minimized === 'true' ? centerModal.querySelector('.hhr-center-restore') : null;
    if (centerRestore && centerRestore.isConnected) {
      if (!dockOrder.has(centerRestore)) dockOrder.set(centerRestore, ++dockSeq);
      items.push({ kind: 'center', el: centerRestore, root: centerModal, order: dockOrder.get(centerRestore) });
    }
    items.sort((a, b) => a.order - b.order);
    return items;
  }

  function layoutDock(items) {
    const doc = document.documentElement;
    if (!items.length || !compact()) {
      doc.removeAttribute('data-hhr-win-dock');
      clearNodeProps(doc, ['--hhr-dock-room']);
      return;
    }
    const { width: vw, height: vh } = vp();
    const centerDocked = doc.dataset.hhrCenterDocked
      ? parseFloat(getComputedStyle(doc).getPropertyValue('--hhr-center-reserved')) || 0 : 0;
    const pencil = document.querySelector('[data-hhr-summary-pencil] button.MuiSpeedDial-fab, .MuiSpeedDial-root button.MuiSpeedDial-fab');
    let rightSafe = 16;
    if (pencil && isVisibleRect(pencil)) {
      const fabRect = pencil.getBoundingClientRect();
      rightSafe = Math.max(78, Math.ceil(vw - fabRect.left + 14));
    }
    if (centerDocked > 0) rightSafe = Math.max(rightSafe, Math.ceil(centerDocked + 16));

    const pendingBar = document.querySelector('[data-hhr-pending-changes="host"]');
    let bottomBase = 12;
    if (pendingBar && isVisibleRect(pendingBar)) {
      const pr = pendingBar.getBoundingClientRect();
      bottomBase = Math.max(12, Math.ceil(vh - pr.top + 8));
    } else if (doc.hasAttribute('data-hhr-pending-room')) {
      bottomBase = 62;
    }

    const reminderShelf = document.querySelector('.hhr-reminder-shelf');
    let leftSafe = 16;
    let liftReminders = false;
    if (reminderShelf && isVisibleRect(reminderShelf)) {
      const rr = reminderShelf.getBoundingClientRect();
      if (vw - rightSafe - (rr.right + 12) >= DOCK_MIN_W + 24) leftSafe = Math.ceil(rr.right + 12);
      else liftReminders = true;
    }

    const availW = Math.max(DOCK_MIN_W, vw - rightSafe - leftSafe);
    const maxPerRow = Math.max(1, Math.floor((availW + DOCK_GAP) / (DOCK_MIN_W + DOCK_GAP)));
    const firstRowCount = Math.min(items.length, maxPerRow);
    const pillW = Math.min(DOCK_MAX_W, Math.max(DOCK_MIN_W, Math.floor((availW - DOCK_GAP * (firstRowCount - 1)) / firstRowCount)));
    const rows = Math.ceil(items.length / maxPerRow);

    items.forEach((item, idx) => {
      const row = Math.floor(idx / maxPerRow);
      const col = idx % maxPerRow;
      const rightPx = rightSafe + col * (pillW + DOCK_GAP);
      const bottomPx = bottomBase + row * (DOCK_ROW_H + DOCK_GAP);
      setProp(item.el, '--hhr-dock-right', `${rightPx}px`);
      setProp(item.el, '--hhr-dock-bottom', `${bottomPx}px`);
      setProp(item.el, '--hhr-dock-width', `${pillW}px`);
    });

    doc.setAttribute('data-hhr-win-dock', String(items.length));
    if (liftReminders) {
      setProp(doc, '--hhr-dock-room', `${rows * (DOCK_ROW_H + DOCK_GAP) + 8}px`);
    } else {
      clearNodeProps(doc, ['--hhr-dock-room']);
    }
  }

  function relayoutDock() {
    if (disposed || !compact()) return;
    const papers = document.querySelectorAll(select.dialogPaper);
    layoutDock(collectDockItems(papers));
    reclampMoved();
  }

  const onResize = () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (!disposed && styled()) relayoutDock();
    });
  };

  const onWindowBlur = () => finishDrag(false);

  function ensureListeners() {
    if (listening) return;
    listening = true;
    document.addEventListener('pointerdown', beginPointer, true);
    document.addEventListener('dblclick', onDoubleClick, true);
    document.addEventListener('click', onMinimizedClick, true);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('blur', onWindowBlur);
    globalThis.visualViewport?.addEventListener?.('resize', onResize, { passive: true });
  }

  function removeListeners() {
    if (!listening) return;
    listening = false;
    document.removeEventListener('pointerdown', beginPointer, true);
    document.removeEventListener('dblclick', onDoubleClick, true);
    document.removeEventListener('click', onMinimizedClick, true);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('blur', onWindowBlur);
    globalThis.visualViewport?.removeEventListener?.('resize', onResize);
  }

  function sync(papers, theme = document.documentElement.dataset.hhrFichaTheme) {
    if (disposed) return;
    if (!styled() || theme === 'off') { clear(); return; }
    ensureListeners();
    for (const node of [...styledNodes]) if (!node.isConnected) styledNodes.delete(node);
    for (const node of [...movedNodes]) if (!node.isConnected) movedNodes.delete(node);
    for (const r of [...stackedRoots]) if (!r.isConnected) stackedRoots.delete(r);
    marks.begin();

    const list = [...(papers || document.querySelectorAll(select.dialogPaper))];
    const openPapers = [];
    const openRoots = [];
    let hasModalLock = document.documentElement.hasAttribute('data-hhr-signature-active');

    for (const paper of list) {
      if (!paper.isConnected || paper.closest(FOREIGN_MUI)) continue;
      const root = paper.closest('.MuiDialog-root');
      const container = paper.parentElement?.matches('.MuiDialog-container') ? paper.parentElement : null;
      const minimized = isMinimizedDialog(paper);

      if (minimized && compact()) {
        if (root) { stackRank.delete(root); clearRootStack(root); }
        if (paper.hasAttribute('data-hhr-win-moved')) resetMoved(paper, false);
        if (container?.hasAttribute('data-hhr-win-moved')) resetMoved(container, false);
        marks.set(paper, 'data-hhr-win-minimized', '1');
        if (root) marks.set(root, 'data-hhr-win-minimized-root', '1');
        if (container) marks.set(container, 'data-hhr-win-minimized-container', '1');
        const hasError = Boolean(paper.querySelector('.Mui-error, [aria-invalid="true"]'));
        if (hasError) marks.set(paper, 'data-hhr-win-attention', '1');
        const header = findMuiHeader(paper);
        if (header) {
          const title = cleanTitleText(paper);
          marks.set(header, 'data-hhr-win-restore-hint', title);
          if (marks.original(header, 'title') === null) marks.set(header, 'title', `Restaurar ${title}`);
        }
        continue;
      }

      dockOrder.delete(paper);
      clearNodeProps(paper, ['--hhr-dock-right', '--hhr-dock-bottom', '--hhr-dock-width']);
      if (paper.classList.contains('MuiDialog-paperFullScreen')) {
        if (paper.hasAttribute('data-hhr-win-moved')) resetMoved(paper, false);
        if (container?.hasAttribute('data-hhr-win-moved')) resetMoved(container, false);
        continue;
      }

      if (paper.hasAttribute('data-hhr-confirm-dialog') || paper.hasAttribute('data-hhr-signature') ||
          paper.matches(select.pendingDiscardDialog)) {
        hasModalLock = true;
      }

      const dragTarget = container?.matches('[data-hhr-writing]') ? container : paper;
      const saved = movedState.get(dragTarget);
      if (saved && !dragTarget.hasAttribute('data-hhr-win-moved')) applyMoved(dragTarget, saved);

      const header = findMuiHeader(paper);
      if (header) marks.set(header, 'data-hhr-win-handle', '1');
      marks.set(paper, 'data-hhr-win-draggable', '1');

      if (isVisibleRect(paper) && !paper.closest('[aria-hidden="true"], [inert]')) {
        openPapers.push(paper);
        if (root && !root.closest('[aria-hidden="true"], [inert]') && !openRoots.includes(root)) {
          if (!stackRank.has(root)) stackRank.set(root, ++stackSeq);
          openRoots.push(root);
        }
      }
    }

    const allergy = document.querySelector(ALLERGY_OPEN);
    if (allergy) {
      const aHead = allergy.querySelector(':scope > .MuiCard-root > .MuiCardHeader-root');
      if (aHead) marks.set(aHead, 'data-hhr-win-handle', '1');
    }

    for (const dlg of document.querySelectorAll('dialog[open]')) {
      if (dlg.closest('#hhr-evolution-reference')) continue;
      const head = dlg.querySelector(NATIVE_DLG_HEADER);
      if (head) marks.set(head, 'data-hhr-win-handle', '1');
      marks.set(dlg, 'data-hhr-win-draggable', '1');
    }

    const centerModal = document.getElementById('hhr-prescription-print-modal');
    if (centerModal) {
      if (centerModal.dataset.minimized === 'true' && compact()) {
        marks.set(centerModal, 'data-hhr-win-minimized-center', '1');
        const restore = centerModal.querySelector('.hhr-center-restore');
        if (restore) marks.set(restore, 'data-hhr-win-dock-center', '1');
      } else {
        const restore = centerModal.querySelector('.hhr-center-restore');
        if (restore) {
          dockOrder.delete(restore);
          clearNodeProps(restore, ['--hhr-dock-right', '--hhr-dock-bottom', '--hhr-dock-width']);
        }
        const rxDlg = centerModal.querySelector('.hhr-rx-dialog');
        if (rxDlg && (centerModal.dataset.panelMode === 'docked' || centerModal.dataset.expanded === 'true')) {
          resetMoved(rxDlg, false);
        } else if (rxDlg) {
          const head = rxDlg.querySelector(CENTER_HEADER);
          if (head) marks.set(head, 'data-hhr-win-handle', '1');
        }
      }
    }

    marks.end();
    const doc = document.documentElement;
    if (compact()) {
      const dockItems = collectDockItems(list);
      if (hasModalLock) doc.setAttribute('data-hhr-win-modal-lock', '1');
      else doc.removeAttribute('data-hhr-win-modal-lock');
      if (dockItems.length && openPapers.length && !hasModalLock) doc.setAttribute('data-hhr-win-dock-interactive', '1');
      else doc.removeAttribute('data-hhr-win-dock-interactive');
      applyOpenStack(openRoots, hasModalLock);
      maybeCascade(openPapers);
      layoutDock(dockItems);
      reclampMoved();
    } else {
      doc.removeAttribute('data-hhr-win-modal-lock');
      doc.removeAttribute('data-hhr-win-dock-interactive');
      applyOpenStack([]);
      layoutDock([]);
    }
  }

  function clear() {
    finishDrag(true);
    if (resizeFrame) { cancelAnimationFrame(resizeFrame); resizeFrame = 0; }
    removeListeners();
    for (const stop of [...shadowCleanups]) stop();
    shadowCleanups.clear();
    marks.clear();
    for (const node of [...movedNodes]) resetMoved(node, true);
    movedNodes.clear();
    for (const r of [...stackedRoots]) clearRootStack(r);
    stackedRoots.clear();
    for (const node of [...styledNodes]) {
      clearNodeProps(node, [
        '--hhr-win-x', '--hhr-win-y', '--hhr-win-w', '--hhr-win-dx', '--hhr-win-dy',
        '--hhr-win-chrome-x', '--hhr-win-chrome-y', '--hhr-win-stack',
        '--hhr-dock-right', '--hhr-dock-bottom', '--hhr-dock-width', '--hhr-dock-room',
      ]);
      node.removeAttribute('data-hhr-win-stacked-root');
      node.removeAttribute('data-hhr-win-stack-upper');
      node.removeAttribute('data-hhr-win-quiet-backdrop');
    }
    styledNodes.clear();
    dockOrder = new WeakMap();
    movedState = new WeakMap();
    stackRank = new WeakMap();
    cascaded = new WeakSet();
    dockSeq = 0;
    stackSeq = 0;
    const doc = document.documentElement;
    for (const attr of ['data-hhr-win-dock', 'data-hhr-win-stacked', 'data-hhr-win-dragging',
      'data-hhr-win-modal-lock', 'data-hhr-win-dock-interactive']) doc.removeAttribute(attr);
    for (const r of document.querySelectorAll('[data-hhr-win-stacked-root]')) clearRootStack(r);
    for (const b of document.querySelectorAll('[data-hhr-win-quiet-backdrop]')) b.removeAttribute('data-hhr-win-quiet-backdrop');
  }

  function dispose() {
    disposed = true;
    clear();
  }

  globalThis.HhrFichaWindows = Object.freeze({
    sync, relayoutDock, attachDialogDrag, clear, dispose,
    resetPosition: node => resetMoved(node, true),
  });
})();
