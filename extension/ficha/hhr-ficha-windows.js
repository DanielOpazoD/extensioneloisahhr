/**
 * Lightweight window manager for Ficha Médico (DEC-206 / DEC-207):
 * - Delegates pointer drag, left/right edge snap and keyboard move/snap to HhrFichaWindowDrag.
 * - Bottom dock organizing 1..N minimized native forms (and minimized Centro HHR) in a clean
 *   horizontal tray with strict SpeedDial clearance, subtle draft-dirty indicator and native
 *   validation attention badge, plus Ctrl+Alt+M / Ctrl+Alt+[ / ] keyboard switching.
 * - Multi-window open stacking order (bring-to-front + subtle cascade) preserving strict
 *   modality on confirmations and signature review.
 * - Exposes pendingDrafts() and focusForm() so patient navigation warns before losing unsent forms.
 *
 * Driven by HhrFichaDialogs.scan()/dispose() — 0 extra MutationObservers, 0 storage, 0 HTTP,
 * 0-PHI, 100 % reversible in «Eloísa original» (OFF).
 */
(() => {
  'use strict';
  globalThis.HhrFichaWindows?.dispose?.();

  const { select, words, isMinimizedDialog, episodeOf } = globalThis.HhrEloisaMap;
  const DragApi = globalThis.HhrFichaWindowDrag;
  const marks = globalThis.HhrFichaMarks.owner('ficha-windows');
  const compact = () => document.documentElement.dataset.hhrFichaTheme === 'compact';
  const styled = () => compact() ||
    document.documentElement.hasAttribute('data-hhr-worklist-page') ||
    document.documentElement.hasAttribute('data-hhr-care-owns-view');

  const NATIVE_DLG_HEADER = ':scope > header, :scope > .frame > header, :scope > .hhr-labs-head,' +
    ' :scope > .hhr-sv-head, :scope > .vh-head, [data-hhr-win-handle]';
  const CENTER_HEADER = '.hhr-rx-header, .hhr-center-header, .hhr-center-patientbar, .hhr-preview-header';
  const ALLERGY_OPEN = '#allergyEntrySection[data-hhr-allergy-modal="open"], #ramEntrySection[data-hhr-allergy-modal="open"]';
  const FOREIGN_MUI = '[data-hhr-templates-ui],#hhr-prescription-print-modal,.hhr-checklist-dialog,.MuiModal-hidden,[hidden]';
  const PENCIL_ROOT = '[data-hhr-summary-pencil], #summarybuttonform, main .MuiSpeedDial-root, .MuiSpeedDial-root';
  const PENCIL_FAB = '[data-hhr-summary-pencil] > button, #summarybuttonform > button,' +
    ' .MuiSpeedDial-root > button[aria-expanded], .MuiSpeedDial-root > button.MuiFab-root,' +
    ' .MuiSpeedDial-root button.MuiSpeedDial-fab';
  const PENCIL_MIN_SAFE = 88;
  const NON_DRAFT_INPUT = '.hhr-rx-keep-input, .vh-print-check, [type="hidden"]';
  const FORM_FIELD = 'textarea, input, select';
  const FIELD_INTERACT = 'textarea, input, select, [role="combobox"], [role="checkbox"], [role="radio"], [role="switch"]';
  const FORM_LABELS = [
    [/\bevoluci[oó]n\b/i, 'Evolución'],
    [/\b(f[aá]rmac|medicament|receta)/i, 'Fármacos'],
    [/\bindicaci[oó]n(?:es)?\s+libre/i, 'Indicaciones libres'],
    [/\bsignos?\s+vitales?\b/i, 'Signos vitales'],
    [/\bdiagn[oó]stic/i, 'Diagnóstico'],
    [/\breposo\b/i, 'Reposo'],
    [/\br[eé]gimen\b/i, 'Régimen'],
    [/\bprocedim/i, 'Procedimientos'],
    [/\binterconsulta|derivaci[oó]n/i, 'Interconsulta'],
    [/\bex[aá]men/i, 'Exámenes'],
    [/\bdiluci[oó]n|suero/i, 'Diluciones'],
    [/\bno\s+farmacol/i, 'No farmacológico'],
    [/\bdispositiv/i, 'Dispositivos'],
    [/\balergia/i, 'Alergias'],
    [/\bram\b|reacci[oó]n\s+adversa/i, 'RAM'],
    [/\bevento\s+adverso/i, 'Evento adverso'],
    [/\bbalance\s+h[ií]dric/i, 'Balance hídrico'],
    [/\bplan\s+de\s+cuidado/i, 'Plan de cuidados'],
    [/\balta\b|epicrisis/i, 'Alta'],
    [/\binstrumento|escala/i, 'Escalas'],
  ];
  const DOCK_GAP = 8, DOCK_MIN_W = 172, DOCK_MAX_W = 252, DOCK_ROW_H = 44;

  let dockOrder = new WeakMap(), stackRank = new WeakMap(), cascaded = new WeakSet();
  let dirtyPapers = new WeakSet(), baselines = new WeakMap();
  const styledNodes = new Set(), stackedRoots = new Set();
  let dockSeq = 0, stackSeq = 0, resizeFrame = 0, listening = false, disposed = false, lastEpisode = '';

  const vp = () => {
    const v = globalThis.visualViewport;
    return {
      width: v ? Math.round(v.width) : window.innerWidth,
      height: v ? Math.round(v.height) : window.innerHeight,
    };
  };

  function setProp(el, name, value) {
    if (!el) return;
    if (value == null || value === '') {
      if (el.style.getPropertyValue(name) !== '') el.style.removeProperty(name);
    } else {
      const next = String(value);
      if (el.style.getPropertyValue(name) !== next) el.style.setProperty(name, next);
      styledNodes.add(el);
    }
  }
  const clearNodeProps = (el, names) => {
    if (!el) return;
    for (const name of names) {
      if (el.style.getPropertyValue(name) !== '') el.style.removeProperty(name);
    }
  };
  const setAttr = (el, name, value) => {
    if (!el) return;
    if (value == null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== value) {
      el.setAttribute(name, value);
    }
  };

  const drag = DragApi.create({
    styled, compact, onBringToFront: root => bringToFront(root), setProp, clearNodeProps,
  });
  const { findMuiHeader, isVisibleRect, clampFixed, isSafeShortcut } = DragApi;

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

  function safeFormLabel(paper) {
    const raw = cleanTitleText(paper);
    for (const [pattern, label] of FORM_LABELS) {
      if (pattern.test(raw)) return label;
    }
    return 'Formulario';
  }

  function resetEpisodeState(nextEp) {
    lastEpisode = nextEp;
    dirtyPapers = new WeakSet();
    baselines = new WeakMap();
    dockOrder = new WeakMap();
    stackRank = new WeakMap();
    cascaded = new WeakSet();
    dockSeq = 0;
    stackSeq = 0;
    for (const r of [...stackedRoots]) clearRootStack(r);
    stackedRoots.clear();
    drag.resetPositions();
  }

  function checkEpisode() {
    const ep = episodeOf(location) || '';
    if (lastEpisode && ep !== lastEpisode) resetEpisodeState(ep);
    else if (!lastEpisode && ep) lastEpisode = ep;
    return ep;
  }

  function isDraftField(ctrl, paper) {
    if (!ctrl || ctrl.disabled || ctrl.readOnly || ctrl.closest('[data-hhr-rx-bar]')) return false;
    if (ctrl.classList.contains('MuiSelect-nativeInput')) return true;
    if (ctrl.matches(NON_DRAFT_INPUT) || ctrl.getAttribute('aria-hidden') === 'true') return false;
    for (let p = ctrl; p && p !== paper; p = p.parentElement) {
      if (p.hidden || p.hasAttribute('hidden')) return false;
    }
    return true;
  }

  function readFieldValue(ctrl) {
    if (ctrl.tagName === 'INPUT' && (ctrl.type === 'checkbox' || ctrl.type === 'radio')) return Boolean(ctrl.checked);
    if (ctrl.tagName === 'SELECT' || ctrl.classList.contains('MuiSelect-nativeInput')) return String(ctrl.value ?? '');
    return String(ctrl.value ?? '').trim();
  }

  function snapshotPaper(paper, forceRefresh = false, skipCtrl = null) {
    if (!paper?.isConnected || paper.closest(FOREIGN_MUI)) return null;
    let map = baselines.get(paper);
    if (!map) { map = new WeakMap(); baselines.set(paper, map); }
    for (const ctrl of paper.querySelectorAll(FORM_FIELD)) {
      if (ctrl === skipCtrl || !isDraftField(ctrl, paper)) continue;
      if (forceRefresh || !map.has(ctrl)) map.set(ctrl, readFieldValue(ctrl));
    }
    return map;
  }

  function hasFieldDiff(paper) {
    const map = baselines.get(paper);
    for (const ctrl of paper.querySelectorAll(FORM_FIELD)) {
      if (!isDraftField(ctrl, paper)) continue;
      const cur = readFieldValue(ctrl);
      const base = map?.has(ctrl) ? map.get(ctrl) : (typeof cur === 'boolean' ? false : '');
      if (cur !== base) return true;
    }
    return false;
  }

  function hasUnsavedDraft(paper) {
    if (!paper?.isConnected || paper.closest(FOREIGN_MUI) || !dirtyPapers.has(paper)) return false;
    if (paper.hasAttribute('data-hhr-confirm-dialog') || paper.hasAttribute('data-hhr-signature') ||
        paper.hasAttribute('data-hhr-vital-history') || paper.hasAttribute('data-hhr-patient-details')) return false;
    if (hasFieldDiff(paper)) return true;
    dirtyPapers.delete(paper);
    return false;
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
      setAttr(doc, 'data-hhr-win-stacked', null);
      for (const r of openRoots) clearRootStack(r);
      return;
    }
    setAttr(doc, 'data-hhr-win-stacked', '1');
    const ordered = [...openRoots].sort((a, b) => (stackRank.get(a) || 0) - (stackRank.get(b) || 0));
    ordered.forEach((r, idx) => {
      const rank = idx + 1;
      stackRank.set(r, rank);
      stackedRoots.add(r);
      setAttr(r, 'data-hhr-win-stacked-root', '1');
      setProp(r, '--hhr-win-stack', String(rank));
      const isPassThrough = idx > 0 && !(modalLocked && idx === ordered.length - 1);
      setAttr(r, 'data-hhr-win-stack-upper', isPassThrough ? '1' : null);
      const backdrop = r.querySelector(':scope > .MuiBackdrop-root');
      if (backdrop) setAttr(backdrop, 'data-hhr-win-quiet-backdrop', isPassThrough ? '1' : null);
    });
    stackSeq = ordered.length;
  }

  function maybeCascade(openPapers, preMeasuredRects = null) {
    if (openPapers.length < 2) return;
    const rects = openPapers.map(p => ({ paper: p, rect: preMeasuredRects?.get(p) || p.getBoundingClientRect() }));
    for (let i = 1; i < rects.length; i += 1) {
      const { paper, rect } = rects[i];
      if (cascaded.has(paper) || drag.hasMoved(paper) || paper.classList.contains('MuiDialog-paperFullScreen') ||
          paper.parentElement?.matches('.MuiDialog-container[data-hhr-writing]')) continue;
      const overlapsPrev = rects.slice(0, i).some(other =>
        Math.abs(other.rect.left - rect.left) <= 12 && Math.abs(other.rect.top - rect.top) <= 12
      );
      if (!overlapsPrev) continue;
      cascaded.add(paper);
      const step = Math.min(i, 4) * 20;
      const clamped = clampFixed(rect.left + step, rect.top + step, rect.width, rect.height, 42);
      drag.setMoved(paper, { mode: 'fixed-paper', snap: '', x: clamped.x, y: clamped.y,
        w: Math.round(rect.width), chromeOffsetX: 0, chromeOffsetY: 0 });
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

  function computePencilSafe(vw) {
    if (!compact()) return 16;
    const pencil = document.querySelector(PENCIL_FAB);
    if (pencil && isVisibleRect(pencil)) {
      const fabRect = pencil.getBoundingClientRect();
      return Math.max(PENCIL_MIN_SAFE, Math.ceil(vw - fabRect.left + 16));
    }
    if (episodeOf(location) || document.querySelector(PENCIL_ROOT)) return PENCIL_MIN_SAFE;
    return 16;
  }

  function layoutDock(items, preMeasured = null) {
    const doc = document.documentElement;
    if (!compact()) {
      setAttr(doc, 'data-hhr-win-dock', null);
      clearNodeProps(doc, ['--hhr-dock-room', '--hhr-dock-height', '--hhr-pencil-safe']);
      return;
    }
    const { width: vw, height: vh } = preMeasured ? preMeasured.viewport : vp();
    // Phase 1 (pure reads): read FAB, pending bar and reminder shelf before writing any root custom property (DEC-223).
    const rightSafe = preMeasured ? preMeasured.rightSafe : computePencilSafe(vw);
    let bottomBase = 12, leftSafe = 16, liftReminders = false;
    if (items.length) {
      if (preMeasured && preMeasured.hasDockMetrics) {
        bottomBase = preMeasured.bottomBase;
        leftSafe = preMeasured.leftSafe;
        liftReminders = preMeasured.liftReminders;
      } else {
        const pendingBar = document.querySelector('[data-hhr-pending-changes="host"]');
        if (pendingBar && isVisibleRect(pendingBar)) {
          bottomBase = Math.max(12, Math.ceil(vh - pendingBar.getBoundingClientRect().top + 8));
        } else if (doc.hasAttribute('data-hhr-pending-room')) {
          bottomBase = 62;
        }
        const reminderShelf = document.querySelector('.hhr-reminder-shelf');
        if (reminderShelf && isVisibleRect(reminderShelf)) {
          const rr = reminderShelf.getBoundingClientRect();
          if (vw - rightSafe - (rr.right + 12) >= DOCK_MIN_W + 24) leftSafe = Math.ceil(rr.right + 12);
          else liftReminders = true;
        }
      }
    }

    // Phase 2 (batched writes): update root custom properties and docked item geometry.
    setProp(doc, '--hhr-pencil-safe', `${rightSafe}px`);
    if (!items.length) {
      setAttr(doc, 'data-hhr-win-dock', null);
      clearNodeProps(doc, ['--hhr-dock-room', '--hhr-dock-height']);
      return;
    }

    const availW = Math.max(DOCK_MIN_W, vw - rightSafe - leftSafe);
    const maxPerRow = Math.max(1, Math.floor((availW + DOCK_GAP) / (DOCK_MIN_W + DOCK_GAP)));
    const firstRowCount = Math.min(items.length, maxPerRow);
    const pillW = Math.min(DOCK_MAX_W, Math.max(DOCK_MIN_W, Math.floor((availW - DOCK_GAP * (firstRowCount - 1)) / firstRowCount)));
    const rows = Math.ceil(items.length / maxPerRow);

    items.forEach((item, idx) => {
      const row = Math.floor(idx / maxPerRow), col = idx % maxPerRow;
      setProp(item.el, '--hhr-dock-right', `${rightSafe + col * (pillW + DOCK_GAP)}px`);
      setProp(item.el, '--hhr-dock-bottom', `${bottomBase + row * (DOCK_ROW_H + DOCK_GAP)}px`);
      setProp(item.el, '--hhr-dock-width', `${pillW}px`);
    });

    const dockBand = `${rows * (DOCK_ROW_H + DOCK_GAP) + 8}px`;
    setAttr(doc, 'data-hhr-win-dock', String(items.length));
    setProp(doc, '--hhr-dock-height', dockBand);
    if (liftReminders) setProp(doc, '--hhr-dock-room', dockBand);
    else clearNodeProps(doc, ['--hhr-dock-room']);
  }

  function focusVisibleField(paper) {
    if (!paper?.isConnected || isMinimizedDialog(paper)) return false;
    if (document.activeElement && paper.contains(document.activeElement) && document.activeElement !== paper) return true;
    const candidates = [...paper.querySelectorAll('textarea, input, select, [role="combobox"]')].filter(el =>
      !el.disabled && !el.readOnly && !el.classList.contains('MuiSelect-nativeInput') &&
      !el.matches(NON_DRAFT_INPUT) && el.getAttribute('aria-hidden') !== 'true' &&
      !el.closest('[data-hhr-rx-bar], [hidden]') && isVisibleRect(el)
    );
    const target = candidates[0] || paper.querySelector(select.dialogMaximizeBtn) || paper;
    target.focus?.({ preventScroll: true });
    return true;
  }

  function focusForm(paper) {
    if (!paper?.isConnected) return false;
    if (isMinimizedDialog(paper)) {
      const btn = paper.querySelector(select.dialogMaximizeBtn);
      if (!btn || btn.disabled) return false;
      btn.click();
      requestAnimationFrame(() => { if (!disposed && paper.isConnected) focusVisibleField(paper); });
      return true;
    }
    const root = paper.closest('.MuiDialog-root');
    if (root) bringToFront(root);
    return focusVisibleField(paper);
  }

  function pendingDrafts() {
    if (!compact() || !checkEpisode()) return [];
    const results = [];
    for (const paper of document.querySelectorAll(select.dialogPaper)) {
      if (!paper.isConnected || paper.closest(FOREIGN_MUI)) continue;
      if (paper.hasAttribute('data-hhr-confirm-dialog') || paper.hasAttribute('data-hhr-signature') ||
          paper.hasAttribute('data-hhr-vital-history') || paper.hasAttribute('data-hhr-patient-details')) continue;
      const minimized = isMinimizedDialog(paper);
      const dirty = hasUnsavedDraft(paper);
      if (!dirty) continue;
      const attention = Boolean(paper.querySelector('.Mui-error, [aria-invalid="true"]'));
      results.push({ title: safeFormLabel(paper), paper, minimized, dirty, attention });
    }
    return results;
  }

  function toggleMinimizeOrRestore() {
    const doc = document.documentElement;
    if (doc.hasAttribute('data-hhr-win-modal-lock') || doc.hasAttribute('data-hhr-signature-active')) return false;
    const openForms = [...document.querySelectorAll(select.dialogPaper)].filter(p =>
      p.isConnected && !p.closest(FOREIGN_MUI) && !p.closest('[aria-hidden="true"], [inert]') &&
      !isMinimizedDialog(p) && isVisibleRect(p) && Boolean(p.querySelector(`${select.dialogMinimizeBtn}:enabled`))
    );
    if (openForms.length) {
      const top = openForms.sort((a, b) =>
        (stackRank.get(a.closest('.MuiDialog-root')) || 0) - (stackRank.get(b.closest('.MuiDialog-root')) || 0)
      ).at(-1);
      if (top && document.activeElement && top.contains(document.activeElement)) document.activeElement.blur?.();
      top?.querySelector(`${select.dialogMinimizeBtn}:enabled`)?.click();
      return true;
    }
    const docked = collectDockItems(document.querySelectorAll(select.dialogPaper));
    if (!docked.length) return false;
    const pick = docked[0];
    if (pick.kind === 'center') { pick.el.click(); return true; }
    return focusForm(pick.el);
  }

  function cycleDock(dir) {
    const doc = document.documentElement;
    if (doc.hasAttribute('data-hhr-win-modal-lock') || doc.hasAttribute('data-hhr-signature-active')) return false;
    const docked = collectDockItems(document.querySelectorAll(select.dialogPaper));
    if (!docked.length) return false;
    const pick = dir < 0 ? docked[docked.length - 1] : docked[0];
    if (pick.kind === 'center') { pick.el.click(); return true; }
    return focusForm(pick.el);
  }

  function markPaperInteracted(paper, target) {
    if (!paper || paper.closest(FOREIGN_MUI)) return;
    if (target && !isDraftField(target, paper) && !target.closest?.('[role="combobox"]')) return;
    if (!dirtyPapers.has(paper)) snapshotPaper(paper, false, target);
    dirtyPapers.add(paper);
  }

  function onDirtyEvent(event) {
    if (disposed || !compact()) return;
    const t = event.target;
    if (!t || t.nodeType !== 1 || t.closest?.('[data-hhr-rx-bar]')) return;
    const paper = t.closest?.(select.dialogPaper);
    if (paper) markPaperInteracted(paper, t);
  }

  function onFieldInteract(event) {
    if (disposed || !compact()) return;
    const t = event.target;
    if (!t || t.nodeType !== 1 || t.closest?.('[data-hhr-rx-bar]')) return;
    const field = t.closest?.(FIELD_INTERACT);
    if (!field) return;
    const paper = field.closest?.(select.dialogPaper);
    if (!paper || paper.closest(FOREIGN_MUI)) return;
    if (!dirtyPapers.has(paper)) snapshotPaper(paper, true);
    if (field.matches('[role="combobox"], select')) dirtyPapers.add(paper);
  }

  function onMinimizedClick(event) {
    if (disposed || !compact() || event.button !== 0) return;
    const paper = event.target?.closest?.('.MuiDialog-paper[data-hhr-win-minimized="1"]');
    if (!paper || event.target.closest('button, a, input')) return;
    const restoreBtn = paper.querySelector(select.dialogMaximizeBtn);
    if (restoreBtn && !restoreBtn.disabled) { event.preventDefault(); restoreBtn.click(); }
  }

  function onDockKeyDown(event) {
    if (disposed || !compact()) return;
    const key = String(event.key || '').toLowerCase();
    if (event.code === 'KeyM' || key === 'm') {
      if (!isSafeShortcut(event, { allowEditable: true })) return;
      if (toggleMinimizeOrRestore()) { event.preventDefault(); event.stopPropagation(); }
    } else if (event.code === 'BracketRight' || key === ']') {
      if (!isSafeShortcut(event, { allowEditable: false })) return;
      if (cycleDock(1)) { event.preventDefault(); event.stopPropagation(); }
    } else if (event.code === 'BracketLeft' || key === '[') {
      if (!isSafeShortcut(event, { allowEditable: false })) return;
      if (cycleDock(-1)) { event.preventDefault(); event.stopPropagation(); }
    }
  }

  function relayoutDock() {
    if (disposed || !compact()) return;
    layoutDock(collectDockItems(document.querySelectorAll(select.dialogPaper)));
    drag.reclampMoved();
  }

  const onResize = () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; if (!disposed && styled()) relayoutDock(); });
  };

  function ensureListeners() {
    drag.ensureListeners();
    if (listening) return;
    listening = true;
    document.addEventListener('click', onMinimizedClick, true);
    document.addEventListener('input', onDirtyEvent, true);
    document.addEventListener('change', onDirtyEvent, true);
    document.addEventListener('focusin', onFieldInteract, true);
    document.addEventListener('pointerdown', onFieldInteract, true);
    document.addEventListener('keydown', onDockKeyDown, true);
    window.addEventListener('resize', onResize, { passive: true });
    globalThis.visualViewport?.addEventListener?.('resize', onResize, { passive: true });
  }

  function removeListeners() {
    drag.removeListeners();
    if (!listening) return;
    listening = false;
    document.removeEventListener('click', onMinimizedClick, true);
    document.removeEventListener('input', onDirtyEvent, true);
    document.removeEventListener('change', onDirtyEvent, true);
    document.removeEventListener('focusin', onFieldInteract, true);
    document.removeEventListener('pointerdown', onFieldInteract, true);
    document.removeEventListener('keydown', onDockKeyDown, true);
    window.removeEventListener('resize', onResize);
    globalThis.visualViewport?.removeEventListener?.('resize', onResize);
  }

  function sync(papers, theme = document.documentElement.dataset.hhrFichaTheme) {
    if (disposed) return;
    if (!styled() || theme === 'off') { clear(); return; }
    checkEpisode();
    ensureListeners();
    drag.prune();
    for (const node of [...styledNodes]) if (!node.isConnected) styledNodes.delete(node);
    for (const r of [...stackedRoots]) if (!r.isConnected) stackedRoots.delete(r);
    marks.begin();

    const list = [...(papers || document.querySelectorAll(select.dialogPaper))];
    const doc = document.documentElement;
    const isCompact = compact();
    // Phase 1 (pure reads): batch paper visibility, cascade boxes and dock anchor rects before any DOM writes (DEC-223).
    const paperRects = new Map();
    const visiblePapers = new Set();
    for (const paper of list) {
      if (!paper.isConnected || paper.closest(FOREIGN_MUI) || (isMinimizedDialog(paper) && isCompact)) continue;
      if (paper.closest('[aria-hidden="true"], [inert]')) continue;
      const r = paper.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        visiblePapers.add(paper);
        paperRects.set(paper, r);
      }
    }
    const dockItemsPre = isCompact ? collectDockItems(list) : [];
    let dockMetrics = null;
    if (isCompact) {
      const viewport = vp();
      const rightSafe = computePencilSafe(viewport.width);
      let bottomBase = 12, leftSafe = 16, liftReminders = false;
      if (dockItemsPre.length) {
        const pendingBar = document.querySelector('[data-hhr-pending-changes="host"]');
        if (pendingBar && isVisibleRect(pendingBar)) {
          bottomBase = Math.max(12, Math.ceil(viewport.height - pendingBar.getBoundingClientRect().top + 8));
        } else if (doc.hasAttribute('data-hhr-pending-room')) {
          bottomBase = 62;
        }
        const reminderShelf = document.querySelector('.hhr-reminder-shelf');
        if (reminderShelf && isVisibleRect(reminderShelf)) {
          const rr = reminderShelf.getBoundingClientRect();
          if (viewport.width - rightSafe - (rr.right + 12) >= DOCK_MIN_W + 24) leftSafe = Math.ceil(rr.right + 12);
          else liftReminders = true;
        }
      }
      dockMetrics = { viewport, rightSafe, hasDockMetrics: dockItemsPre.length > 0, bottomBase, leftSafe, liftReminders };
    }

    const openPapers = [], openRoots = [];
    let hasModalLock = doc.hasAttribute('data-hhr-signature-active');
    let hasFullscreen = false;

    for (const paper of list) {
      if (!paper.isConnected || paper.closest(FOREIGN_MUI)) continue;
      const root = paper.closest('.MuiDialog-root');
      const container = paper.parentElement?.matches('.MuiDialog-container') ? paper.parentElement : null;
      const minimized = isMinimizedDialog(paper);

      if (minimized && isCompact) {
        if (root) { stackRank.delete(root); clearRootStack(root); }
        if (paper.hasAttribute('data-hhr-win-moved') || paper.hasAttribute('data-hhr-win-snap')) drag.resetMoved(paper, false);
        if (container?.hasAttribute('data-hhr-win-moved') || container?.hasAttribute('data-hhr-win-snap')) drag.resetMoved(container, false);
        marks.set(paper, 'data-hhr-win-minimized', '1');
        if (root) marks.set(root, 'data-hhr-win-minimized-root', '1');
        if (container) marks.set(container, 'data-hhr-win-minimized-container', '1');
        const hasError = Boolean(paper.querySelector('.Mui-error, [aria-invalid="true"]'));
        const isDirty = hasUnsavedDraft(paper);
        if (hasError) marks.set(paper, 'data-hhr-win-attention', '1');
        if (isDirty) marks.set(paper, 'data-hhr-win-dirty', '1');
        const header = findMuiHeader(paper);
        if (header) {
          const title = safeFormLabel(paper);
          const suffix = hasError ? ' · Requiere revisión' : isDirty ? ' · Con borrador sin guardar' : '';
          marks.set(header, 'data-hhr-win-restore-hint', title);
          if (marks.original(header, 'title') === null) marks.set(header, 'title', `Restaurar ${title}${suffix}`);
        }
        continue;
      }

      dockOrder.delete(paper);
      clearNodeProps(paper, ['--hhr-dock-right', '--hhr-dock-bottom', '--hhr-dock-width']);
      if (paper.classList.contains('MuiDialog-paperFullScreen')) {
        if (visiblePapers.has(paper)) hasFullscreen = true;
        if (paper.hasAttribute('data-hhr-win-moved') || paper.hasAttribute('data-hhr-win-snap')) drag.resetMoved(paper, false);
        if (container?.hasAttribute('data-hhr-win-moved') || container?.hasAttribute('data-hhr-win-snap')) drag.resetMoved(container, false);
        continue;
      }

      if (paper.hasAttribute('data-hhr-confirm-dialog') || paper.hasAttribute('data-hhr-signature') ||
          paper.matches(select.pendingDiscardDialog)) hasModalLock = true;

      const dragTarget = container?.matches('[data-hhr-writing]') ? container : paper;
      if (!dirtyPapers.has(paper)) snapshotPaper(paper, true);
      drag.restoreSaved(dragTarget);

      const header = findMuiHeader(paper);
      if (header) marks.set(header, 'data-hhr-win-handle', '1');
      marks.set(paper, 'data-hhr-win-draggable', '1');

      if (visiblePapers.has(paper)) {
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
        if (restore) { dockOrder.delete(restore); clearNodeProps(restore, ['--hhr-dock-right', '--hhr-dock-bottom', '--hhr-dock-width']); }
        const rxDlg = centerModal.querySelector('.hhr-rx-dialog, .hhr-center-dialog');
        if (rxDlg && centerModal.dataset.expanded === 'true') {
          drag.resetMoved(rxDlg, false);
        } else if (rxDlg) {
          const head = rxDlg.querySelector(CENTER_HEADER);
          if (head) marks.set(head, 'data-hhr-win-handle', '1');
        }
      }
    }

    marks.end();
    if (isCompact) {
      setAttr(doc, 'data-hhr-win-modal-lock', hasModalLock ? '1' : null);
      setAttr(doc, 'data-hhr-win-fullscreen', hasFullscreen ? '1' : null);
      setAttr(doc, 'data-hhr-win-dock-interactive', dockItemsPre.length && openPapers.length && !hasModalLock ? '1' : null);
      applyOpenStack(openRoots, hasModalLock);
      maybeCascade(openPapers, paperRects);
      layoutDock(dockItemsPre, dockMetrics);
      drag.reclampMoved();
      drag.prune();
    } else {
      setAttr(doc, 'data-hhr-win-modal-lock', null);
      setAttr(doc, 'data-hhr-win-fullscreen', null);
      setAttr(doc, 'data-hhr-win-dock-interactive', null);
      applyOpenStack([]);
      layoutDock([]);
    }
  }

  function clear() {
    if (resizeFrame) { cancelAnimationFrame(resizeFrame); resizeFrame = 0; }
    removeListeners();
    drag.clear();
    marks.clear();
    for (const r of [...stackedRoots]) clearRootStack(r);
    stackedRoots.clear();
    for (const node of [...styledNodes]) {
      clearNodeProps(node, [
        '--hhr-win-x', '--hhr-win-y', '--hhr-win-w', '--hhr-win-dx', '--hhr-win-dy',
        '--hhr-win-chrome-x', '--hhr-win-chrome-y', '--hhr-win-stack',
        '--hhr-dock-right', '--hhr-dock-bottom', '--hhr-dock-width', '--hhr-dock-room', '--hhr-dock-height', '--hhr-pencil-safe',
      ]);
      node.removeAttribute('data-hhr-win-stacked-root');
      node.removeAttribute('data-hhr-win-stack-upper');
      node.removeAttribute('data-hhr-win-quiet-backdrop');
    }
    styledNodes.clear();
    dockOrder = new WeakMap(); stackRank = new WeakMap(); cascaded = new WeakSet();
    dirtyPapers = new WeakSet(); baselines = new WeakMap();
    dockSeq = 0; stackSeq = 0; lastEpisode = '';
    const doc = document.documentElement;
    for (const attr of ['data-hhr-win-dock', 'data-hhr-win-stacked', 'data-hhr-win-dragging',
      'data-hhr-win-modal-lock', 'data-hhr-win-fullscreen', 'data-hhr-win-dock-interactive']) doc.removeAttribute(attr);
    for (const r of document.querySelectorAll('[data-hhr-win-stacked-root]')) clearRootStack(r);
    for (const b of document.querySelectorAll('[data-hhr-win-quiet-backdrop]')) b.removeAttribute('data-hhr-win-quiet-backdrop');
  }

  function dispose() {
    disposed = true;
    drag.dispose();
    clear();
  }

  globalThis.HhrFichaWindows = Object.freeze({
    sync, relayoutDock, pendingDrafts, focusForm, clear, dispose,
    attachDialogDrag: drag.attachDialogDrag,
    resetPosition: node => drag.resetMoved(node, true),
    snapActive: drag.snapActive,
    toggleKbMove: drag.toggleKbMove,
    toggleMinimizeOrRestore,
  });
})();
