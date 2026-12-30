/**
 * Universal pointer drag, left/right edge snap and keyboard move/snap engine for
 * Ficha Médico windows (DEC-206 / DEC-207).
 *
 * Uses left/top CSS custom properties (never transform/translate) so position:fixed
 * descendants (such as vital-history tooltips) stay viewport-anchored. Zero storage,
 * zero HTTP, 0-PHI, 100 % reversible in «Eloísa original» (OFF).
 */
(() => {
  'use strict';

  const { select, isMinimizedDialog } = globalThis.HhrEloisaMap;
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
  const EDITABLE = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
  const BLOCKED_UI = '[data-hhr-pending-guard], [data-hhr-patient-switcher]';
  const DRAG_THRESHOLD = 4;
  const SNAP_EDGE = 24;
  const SNAP_MIN_VW = 840;
  const MOVE_PROPS = ['--hhr-win-x', '--hhr-win-y', '--hhr-win-w', '--hhr-win-dx', '--hhr-win-dy'];

  const isEditableEl = node => Boolean(
    node && node.nodeType === 1 && node.closest?.(EDITABLE) && !node.closest?.('[data-hhr-win-minimized="1"]')
  );
  const hasModalLock = () => Boolean(
    document.documentElement.hasAttribute('data-hhr-win-modal-lock') ||
    document.documentElement.hasAttribute('data-hhr-signature-active') ||
    document.querySelector(BLOCKED_UI)
  );

  function isSafeShortcut(event, { allowEditable = false } = {}) {
    if (!event || event.isComposing || event.repeat) return false;
    if (!event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) return false;
    if (event.getModifierState?.('AltGraph')) return false;
    if (hasModalLock() || hasOpenPopup()) return false;
    if (!allowEditable && (isEditableEl(event.target) || isEditableEl(document.activeElement))) return false;
    return true;
  }

  const vp = () => {
    const v = globalThis.visualViewport;
    return {
      left: v ? Math.round(v.offsetLeft) : 0,
      top: v ? Math.round(v.offsetTop) : 0,
      width: v ? Math.round(v.width) : window.innerWidth,
      height: v ? Math.round(v.height) : window.innerHeight,
    };
  };

  function hasOpenPopup() {
    if (document.querySelector(OPEN_POPUP)) return true;
    try { return Boolean(document.querySelector('.hhr-checklist-action-menu:popover-open')); } catch { return false; }
  }

  function isVisibleRect(el) {
    if (!el?.isConnected || el.closest('.MuiModal-hidden,[hidden]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function findMuiHeader(paper) {
    for (const sel of DIALOG_HEADER.split(',')) {
      const node = paper.querySelector(sel.trim());
      if (node && paper.contains(node)) return node;
    }
    return null;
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

  function clampFixed(x, y, width, height, handleHeight = 40) {
    const { left, top, width: vw, height: vh } = vp();
    const keepVisibleX = Math.min(Math.max(120, Math.round(width * 0.45)), Math.max(120, vw - 24));
    const minX = left + 8 - Math.max(0, width - keepVisibleX), maxX = left + vw - keepVisibleX - 8;
    const minY = top + 4, maxY = Math.max(minY, top + vh - Math.min(Math.max(handleHeight, 36), Math.max(36, height)));
    return { x: Math.round(Math.min(maxX, Math.max(minX, x))), y: Math.round(Math.min(maxY, Math.max(minY, y))) };
  }

  function canSnapNode(node, mode) {
    if (!node?.isConnected || node.getRootNode() !== document) return false;
    if (vp().width < SNAP_MIN_VW || (globalThis.visualViewport?.scale || 1) > 1.05) return false;
    if (mode === 'allergy') return false;
    if (mode === 'writing') {
      const paper = node.querySelector(':scope > .MuiDialog-paper');
      if (!paper || isMinimizedDialog(paper) || paper.classList.contains('MuiDialog-paperFullScreen')) return false;
      return node.hasAttribute('data-hhr-writing-solo');
    }
    if (isMinimizedDialog(node)) return false;
    if (node.matches('.MuiDialog-paperFullScreen, [data-hhr-confirm-dialog], [data-hhr-signature]')) return false;
    if (node.matches(select.pendingDiscardDialog)) return false;
    return true;
  }

  function create({ styled, compact, onBringToFront, setProp, clearNodeProps }) {
    let movedState = new WeakMap();
    const movedNodes = new Set();
    const shadowCleanups = new Set();
    let activeDrag = null;
    let kbMove = null;
    let snapPreview = null;
    let liveStatus = null;
    let listening = false;
    let disposed = false;

    function announce(text) {
      if (!text) return;
      if (!liveStatus || !liveStatus.isConnected) {
        liveStatus = Object.assign(document.createElement('div'), { className: 'hhr-win-sr-status' });
        liveStatus.setAttribute('role', 'status');
        liveStatus.setAttribute('aria-live', 'polite');
        document.body?.append(liveStatus);
      }
      liveStatus.textContent = '';
      liveStatus.textContent = text;
    }

    function showSnapPreview(side) {
      if (!side) { snapPreview?.remove(); snapPreview = null; return; }
      if (!snapPreview || !snapPreview.isConnected) {
        snapPreview = Object.assign(document.createElement('div'), { id: 'hhr-win-snap-preview', className: 'hhr-win-snap-preview' });
        snapPreview.setAttribute('aria-hidden', 'true');
        document.body?.append(snapPreview);
      }
      snapPreview.dataset.side = side;
    }

    function clearSnapAttr(node) {
      if (!node) return;
      node.removeAttribute('data-hhr-win-snap');
      clearNodeProps(node, ['--hhr-snap-top', '--hhr-snap-bottom']);
    }

    function applyMoved(node, state) {
      if (!node?.isConnected) return;
      if (state.snap) {
        clearNodeProps(node, MOVE_PROPS);
        node.removeAttribute('data-hhr-win-moved');
        node.setAttribute('data-hhr-win-snap', state.snap);
        movedNodes.add(node);
        return;
      }
      clearSnapAttr(node);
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
      clearSnapAttr(node);
      clearNodeProps(node, MOVE_PROPS);
      movedNodes.delete(node);
      if (movedState.get(node)?.mode === 'allergy') {
        const chrome = document.querySelector('[data-hhr-allergy-chrome]');
        if (chrome) {
          chrome.removeAttribute('data-hhr-win-moved');
          clearNodeProps(chrome, ['--hhr-win-chrome-x', '--hhr-win-chrome-y']);
          movedNodes.delete(chrome);
        }
      }
      if (kbMove?.node === node) exitKbMove(false);
      if (forget) movedState.delete(node);
    }

    function restoreSaved(node) {
      const saved = movedState.get(node);
      if (!saved) return;
      if (saved.snap) {
        if (canSnapNode(node, saved.mode)) applyMoved(node, saved);
        else resetMoved(node, true);
        return;
      }
      if (!node.hasAttribute('data-hhr-win-moved')) applyMoved(node, saved);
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
        if (state.snap) {
          if (!canSnapNode(node, state.mode)) resetMoved(node, true);
          continue;
        }
        if (state.mode === 'writing') {
          const box = writingBounds(node);
          if (!box) continue;
          const clamped = clampFixed(box.left, box.top, box.width, box.height, 44);
          const adjX = clamped.x - box.left, adjY = clamped.y - box.top;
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

    function detectEdgeSnap(drag) {
      if (!drag.canSnap) return '';
      const { left, width } = vp();
      if (drag.lastX <= left + SNAP_EDGE) return 'left';
      if (drag.lastX >= left + width - SNAP_EDGE) return 'right';
      return '';
    }

    function paintDrag() {
      if (!activeDrag) return;
      activeDrag.frame = 0;
      const drag = activeDrag;
      const moveX = drag.lastX - drag.startX;
      const moveY = drag.lastY - drag.startY;
      drag.pendingSnap = detectEdgeSnap(drag);
      showSnapPreview(drag.pendingSnap);
      if (drag.mode === 'writing') {
        const clamped = clampFixed(drag.originBox.left + moveX, drag.originBox.top + moveY,
          drag.originBox.width, drag.originBox.height, drag.handleH);
        const state = { mode: 'writing', snap: '', dx: Math.round(drag.baseDx + (clamped.x - drag.originBox.left)),
          dy: Math.round(drag.baseDy + (clamped.y - drag.originBox.top)) };
        movedState.set(drag.node, state);
        applyMoved(drag.node, state);
        return;
      }
      const clamped = clampFixed(drag.originX + moveX, drag.originY + moveY, drag.width, drag.height, drag.handleH);
      const state = { mode: drag.mode, snap: '', x: clamped.x, y: clamped.y, w: drag.lockWidth,
        chromeOffsetX: drag.chromeOffsetX, chromeOffsetY: drag.chromeOffsetY };
      movedState.set(drag.node, state);
      applyMoved(drag.node, state);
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
      showSnapPreview('');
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
      if (cancel && drag.started && !drag.hadPrev) {
        resetMoved(drag.node, true);
        return;
      }
      if (!cancel && drag.started && drag.pendingSnap && canSnapNode(drag.node, drag.mode)) {
        const snapState = { mode: drag.mode, snap: drag.pendingSnap, w: drag.lockWidth };
        movedState.set(drag.node, snapState);
        applyMoved(drag.node, snapState);
      }
    }

    function onPointerMove(event) {
      if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
      activeDrag.lastX = event.clientX;
      activeDrag.lastY = event.clientY;
      if (!activeDrag.started) {
        if (Math.hypot(activeDrag.lastX - activeDrag.startX, activeDrag.lastY - activeDrag.startY) < DRAG_THRESHOLD) return;
        activeDrag.started = true;
        if (activeDrag.wasSnapped) {
          clearSnapAttr(activeDrag.node);
          if (activeDrag.mode === 'writing') {
            const box = writingBounds(activeDrag.node);
            if (box) activeDrag.originBox = box;
            activeDrag.baseDx = 0;
            activeDrag.baseDy = 0;
          } else {
            const fresh = activeDrag.node.getBoundingClientRect();
            if (fresh.width > 0 && fresh.height > 0) {
              activeDrag.width = Math.round(fresh.width);
              activeDrag.height = Math.round(fresh.height);
              activeDrag.lockWidth = activeDrag.mode === 'fixed-paper' ? activeDrag.width : 0;
              activeDrag.originX = Math.round(
                activeDrag.startX - Math.min(activeDrag.width * 0.5, Math.max(40, activeDrag.startX - activeDrag.originX))
              );
            }
          }
        }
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
      if (kbMove && !kbMove.node.contains(event.target)) exitKbMove(false);
      const root = event.target?.closest?.('.MuiDialog-root');
      if (root && !root.hasAttribute('data-hhr-win-minimized-root')) onBringToFront?.(root);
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
        baseDx: prev?.mode === 'writing' && Number.isFinite(prev.dx) ? prev.dx : 0,
        baseDy: prev?.mode === 'writing' && Number.isFinite(prev.dy) ? prev.dy : 0,
        width: Math.round(rect.width), height: Math.round(rect.height),
        lockWidth: target.mode === 'fixed-paper' ? Math.round(rect.width) : 0, handleH: Math.round(handleRect.height || 40),
        chromeOffsetX, chromeOffsetY, hadPrev: Boolean(prev), wasSnapped: Boolean(prev?.snap),
        canSnap: canSnapNode(target.node, target.mode), pendingSnap: '', started: false, captured: false, frame: 0,
      };
      sourceRoot.addEventListener('pointermove', onPointerMove, true);
      sourceRoot.addEventListener('pointerup', onPointerEnd, true);
      sourceRoot.addEventListener('pointercancel', onPointerCancel, true);
    }

    function onDoubleClick(event, shadowCtx = null) {
      if (disposed || !styled()) return;
      const target = resolveDragTarget(event.target, event.clientY, shadowCtx);
      if (!target) return;
      if (movedState.has(target.node) || target.node.hasAttribute('data-hhr-win-moved') || target.node.hasAttribute('data-hhr-win-snap')) {
        event.preventDefault();
        resetMoved(target.node, true);
      }
    }

    function findActiveDraggable() {
      if (hasModalLock()) return null;
      const ae = document.activeElement;
      const centerModal = document.getElementById('hhr-prescription-print-modal');
      const floatingCenter = centerModal && centerModal.dataset.panelMode !== 'docked' &&
        centerModal.dataset.minimized !== 'true' && centerModal.dataset.expanded !== 'true'
        ? centerModal.querySelector('.hhr-rx-dialog, .hhr-center-dialog') : null;
      const fromFocus = ae?.closest?.(select.dialogPaper) || ae?.closest?.('dialog[open]') ||
        ae?.closest?.(ALLERGY_OPEN) || (floatingCenter?.contains(ae) ? floatingCenter : null);
      const papers = [...document.querySelectorAll(select.dialogPaper)].reverse().sort((a, b) => {
        const ra = Number(a.closest('.MuiDialog-root')?.style.getPropertyValue('--hhr-win-stack') || 0);
        const rb = Number(b.closest('.MuiDialog-root')?.style.getPropertyValue('--hhr-win-stack') || 0);
        return rb - ra;
      });
      const candidates = [
        ...(fromFocus ? [fromFocus] : []),
        ...document.querySelectorAll('dialog[open]'),
        ...(floatingCenter ? [floatingCenter] : []),
        ...document.querySelectorAll(ALLERGY_OPEN),
        ...papers,
      ];
      for (const el of candidates) {
        if (!el?.isConnected || el.closest('[aria-hidden="true"], [inert]')) continue;
        if (el === floatingCenter && isVisibleRect(el)) return { node: el, mode: 'fixed-paper' };
        if (el.closest(FOREIGN_MUI)) continue;
        if (el.matches('dialog[open]') && !el.closest('#hhr-evolution-reference') && isVisibleRect(el)) {
          return { node: el, mode: 'dialog' };
        }
        if (el.matches(ALLERGY_OPEN) && isVisibleRect(el)) return { node: el, mode: 'allergy' };
        if (el.matches(select.dialogPaper) && !isMinimizedDialog(el) && !el.classList.contains('MuiDialog-paperFullScreen') && isVisibleRect(el)) {
          const writing = el.parentElement?.matches('.MuiDialog-container[data-hhr-writing]') ? el.parentElement : null;
          return writing ? { node: writing, mode: 'writing' } : { node: el, mode: 'fixed-paper' };
        }
      }
      return null;
    }

    function snapActive(side) {
      const active = findActiveDraggable();
      if (!active) return false;
      const prev = movedState.get(active.node);
      if (!side || prev?.snap === side) {
        resetMoved(active.node, true);
        announce('Ventana centrada.');
        return true;
      }
      if (!canSnapNode(active.node, active.mode)) return false;
      const rect = active.node.getBoundingClientRect();
      const snapState = { mode: active.mode, snap: side, w: active.mode === 'fixed-paper' ? Math.round(rect.width) : 0 };
      movedState.set(active.node, snapState);
      applyMoved(active.node, snapState);
      announce(side === 'left' ? 'Ventana acoplada a la izquierda.' : 'Ventana acoplada a la derecha.');
      return true;
    }

    function exitKbMove(say = true) {
      if (!kbMove) return;
      kbMove.node.removeAttribute('data-hhr-win-kb-move');
      kbMove = null;
      if (say) announce('Posición de ventana fijada.');
    }

    function toggleKbMove() {
      if (kbMove) { exitKbMove(true); return true; }
      const active = findActiveDraggable();
      if (!active) return false;
      if (movedState.get(active.node)?.snap) resetMoved(active.node, true);
      active.node.setAttribute('data-hhr-win-kb-move', '1');
      kbMove = active;
      announce('Modo mover ventana: flechas para mover, Shift más rápido, 0 para centrar, Enter o Esc para fijar.');
      return true;
    }

    function isKbMoveValid() {
      if (!kbMove?.node?.isConnected || hasModalLock()) return false;
      const { node, mode } = kbMove;
      if (node.closest('[aria-hidden="true"], [inert]')) return false;
      if (mode === 'writing') {
        const paper = node.querySelector(':scope > .MuiDialog-paper');
        return Boolean(paper && !isMinimizedDialog(paper) && !paper.classList.contains('MuiDialog-paperFullScreen') && isVisibleRect(paper));
      }
      if (node.matches(select.dialogPaper) && (isMinimizedDialog(node) || node.classList.contains('MuiDialog-paperFullScreen'))) return false;
      return isVisibleRect(node);
    }

    function nudgeKbMove(dx, dy) {
      if (!isKbMoveValid()) { exitKbMove(false); return false; }
      const { node, mode } = kbMove;
      const prev = movedState.get(node);
      if (mode === 'writing') {
        const box = writingBounds(node);
        if (!box) return false;
        const baseDx = prev?.mode === 'writing' && Number.isFinite(prev.dx) ? prev.dx : 0;
        const baseDy = prev?.mode === 'writing' && Number.isFinite(prev.dy) ? prev.dy : 0;
        const clamped = clampFixed(box.left + dx, box.top + dy, box.width, box.height, 44);
        const state = { mode: 'writing', snap: '', dx: Math.round(baseDx + (clamped.x - box.left)),
          dy: Math.round(baseDy + (clamped.y - box.top)) };
        movedState.set(node, state);
        applyMoved(node, state);
        return true;
      }
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      let chromeOffsetX = prev?.chromeOffsetX || 0, chromeOffsetY = prev?.chromeOffsetY || 0;
      if (mode === 'allergy' && !prev) {
        const cr = document.querySelector('[data-hhr-allergy-chrome]')?.getBoundingClientRect();
        if (cr) { chromeOffsetX = Math.round(cr.left - rect.left); chromeOffsetY = Math.round(cr.top - rect.top); }
      }
      const clamped = clampFixed(rect.left + dx, rect.top + dy, rect.width, rect.height, 42);
      const state = { mode, snap: '', x: clamped.x, y: clamped.y,
        w: mode === 'fixed-paper' ? (prev?.w || Math.round(rect.width)) : 0, chromeOffsetX, chromeOffsetY };
      movedState.set(node, state);
      applyMoved(node, state);
      return true;
    }

    function onFocusIn(event) {
      if (!kbMove) return;
      if (!isKbMoveValid() || (event.target?.nodeType === 1 && !kbMove.node.contains(event.target))) exitKbMove(false);
    }

    function onKeyDown(event) {
      if (disposed || !styled() || event.isComposing) return;
      if (kbMove) {
        if (!isKbMoveValid()) { exitKbMove(false); }
        else {
          if (event.key === 'Escape' || event.key === 'Enter') {
            event.preventDefault(); event.stopPropagation(); exitKbMove(true); return;
          }
          if (event.key === '0') {
            event.preventDefault(); event.stopPropagation();
            resetMoved(kbMove.node, true);
            announce('Ventana centrada.');
            return;
          }
          const step = event.shiftKey ? 48 : 16;
          const deltas = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
          const delta = deltas[event.key];
          if (delta) { event.preventDefault(); event.stopPropagation(); nudgeKbMove(delta[0], delta[1]); return; }
        }
      }
      if (!compact()) return;
      // Arrows are non-printable (safe inside form textareas unless AltGr); 0 and G exclude editable inputs too.
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp') {
        if (!isSafeShortcut(event, { allowEditable: true })) return;
        const side = event.key === 'ArrowLeft' ? 'left' : event.key === 'ArrowRight' ? 'right' : '';
        if (snapActive(side)) { event.preventDefault(); event.stopPropagation(); }
      } else if (event.key === '0') {
        if (!isSafeShortcut(event, { allowEditable: false })) return;
        if (snapActive('')) { event.preventDefault(); event.stopPropagation(); }
      } else if (event.code === 'KeyG' || String(event.key || '').toLowerCase() === 'g') {
        if (!isSafeShortcut(event, { allowEditable: true })) return;
        if (toggleKbMove()) { event.preventDefault(); event.stopPropagation(); }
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

    const onWindowBlur = () => { finishDrag(false); exitKbMove(false); };

    function ensureListeners() {
      if (listening) return;
      listening = true;
      document.addEventListener('pointerdown', beginPointer, true);
      document.addEventListener('dblclick', onDoubleClick, true);
      document.addEventListener('keydown', onKeyDown, true);
      document.addEventListener('focusin', onFocusIn, true);
      window.addEventListener('blur', onWindowBlur);
    }

    function removeListeners() {
      if (!listening) return;
      listening = false;
      document.removeEventListener('pointerdown', beginPointer, true);
      document.removeEventListener('dblclick', onDoubleClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('blur', onWindowBlur);
    }

    function prune() {
      for (const node of [...movedNodes]) {
        if (!node.isConnected) resetMoved(node, true);
      }
      if (kbMove && !isKbMoveValid()) exitKbMove(false);
    }

    function resetPositions() {
      finishDrag(true);
      exitKbMove(false);
      showSnapPreview('');
      for (const node of [...movedNodes]) resetMoved(node, true);
      movedNodes.clear();
      movedState = new WeakMap();
    }

    function clear() {
      resetPositions();
      liveStatus?.remove();
      liveStatus = null;
      removeListeners();
      for (const stop of [...shadowCleanups]) stop();
      shadowCleanups.clear();
    }

    function dispose() {
      disposed = true;
      clear();
    }

    return Object.freeze({
      ensureListeners, removeListeners, prune, restoreSaved, reclampMoved, applyMoved, resetMoved,
      resetPositions, attachDialogDrag, snapActive, toggleKbMove, findMuiHeader, isVisibleRect, clampFixed,
      hasMoved: node => movedState.has(node),
      setMoved: (node, state) => { movedState.set(node, state); applyMoved(node, state); },
      clear, dispose,
    });
  }

  globalThis.HhrFichaWindowDrag = Object.freeze({ create, findMuiHeader, isVisibleRect, clampFixed, isSafeShortcut });
})();
