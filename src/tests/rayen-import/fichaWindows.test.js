// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';
import '../../../extension/ficha/hhr-ficha-window-drag.js';
import '../../../extension/ficha/hhr-ficha-windows.js';

function rectOf(left, top, width, height) {
  return {
    left, top, width, height, right: left + width, bottom: top + height, x: left, y: top,
    toJSON() { return this; },
  };
}

function mockBox(el, left, top, width, height) {
  const r = rectOf(left, top, width, height);
  el.getBoundingClientRect = () => r;
  el.getClientRects = () => [r];
  return r;
}

function makeFormDialog(title, { minimized = false, withError = false, withTextarea = false, left = 240, top = 80, width = 620, height = 420 } = {}) {
  const root = document.createElement('div');
  root.className = 'MuiDialog-root MuiModal-root';
  const backdrop = document.createElement('div');
  backdrop.className = 'MuiBackdrop-root';
  const container = document.createElement('div');
  container.className = 'MuiDialog-container';
  const paper = document.createElement('div');
  paper.className = 'MuiPaper-root MuiDialog-paper custom-dialog-paper';
  paper.setAttribute('role', 'dialog');
  paper.setAttribute('aria-labelledby', 'form-dialog-title');

  const header = document.createElement('div');
  header.className = 'MuiStack-root';
  const h2 = document.createElement('h2');
  h2.id = 'form-dialog-title';
  h2.className = 'MuiDialogTitle-root';
  h2.textContent = title;
  const tools = document.createElement('div');
  tools.className = 'MuiStack-root';
  const minBtn = document.createElement('button');
  minBtn.type = 'button';
  minBtn.className = 'MuiIconButton-root';
  minBtn.setAttribute('aria-label', 'minimize-form');
  minBtn.disabled = minimized;
  const maxBtn = document.createElement('button');
  maxBtn.type = 'button';
  maxBtn.className = 'MuiIconButton-root';
  maxBtn.setAttribute('aria-label', 'maximize-form');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'MuiIconButton-root';
  closeBtn.setAttribute('aria-label', 'close-form');
  tools.append(minBtn, maxBtn, closeBtn);
  header.append(h2, tools);

  const content = document.createElement('div');
  content.className = 'MuiDialogContent-root';
  if (withTextarea) {
    const ta = document.createElement('textarea');
    mockBox(ta, left + 16, top + 60, width - 32, 160);
    content.append(ta);
  }
  if (withError) {
    const err = document.createElement('p');
    err.className = 'MuiFormHelperText-root Mui-error';
    err.textContent = 'Campo obligatorio';
    content.append(err);
  }

  paper.append(header, content);
  container.append(paper);
  root.append(backdrop, container);
  document.body.append(root);

  mockBox(paper, left, top, minimized ? 220 : width, minimized ? 44 : height);
  mockBox(header, left, top, minimized ? 220 : width, 44);
  return { root, backdrop, container, paper, header, minBtn, maxBtn, closeBtn, content };
}

function firePointer(target, type, clientX, clientY, extra = {}) {
  const Ctor = globalThis.PointerEvent || MouseEvent;
  const ev = new Ctor(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY, pointerId: 1, isPrimary: true, ...extra });
  if (ev.pointerId === undefined) Object.defineProperty(ev, 'pointerId', { value: 1 });
  if (ev.isPrimary === undefined) Object.defineProperty(ev, 'isPrimary', { value: true });
  target.dispatchEvent(ev);
}

describe('HhrFichaWindows & multi-window clinical guards (DEC-206)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    vi.stubGlobal('requestAnimationFrame', cb => { cb(0); return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });

  afterEach(() => {
    globalThis.HhrFichaWindows?.clear?.();
    delete document.documentElement.dataset.hhrFichaTheme;
    delete document.documentElement.dataset.hhrPendingRoom;
    delete document.documentElement.dataset.hhrCenterDocked;
    vi.unstubAllGlobals();
  });

  it('organizes multiple minimized forms + minimized Centro HHR into bottom dock clear of SpeedDial and Cambios pendientes', () => {
    const pencil = document.createElement('div');
    pencil.setAttribute('data-hhr-summary-pencil', '');
    const fab = document.createElement('button');
    fab.className = 'MuiSpeedDial-fab';
    pencil.append(fab);
    document.body.append(pencil);
    mockBox(fab, 1220, 740, 44, 44);

    const pending = document.createElement('div');
    pending.setAttribute('data-hhr-pending-changes', 'host');
    document.body.append(pending);
    mockBox(pending, 0, 746, 1280, 54);

    const evo = makeFormDialog('Evolución', { minimized: true, withError: true });
    const rx = makeFormDialog('Indicaciones - Fármacos', { minimized: true });
    const vitals = makeFormDialog('Signos vitales', { minimized: true });

    const center = document.createElement('div');
    center.id = 'hhr-prescription-print-modal';
    center.dataset.minimized = 'true';
    const restoreCenter = document.createElement('button');
    restoreCenter.className = 'hhr-center-restore';
    restoreCenter.textContent = 'Centro HHR';
    center.append(restoreCenter);
    document.body.append(center);
    mockBox(restoreCenter, 1000, 740, 180, 44);

    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');

    expect(document.documentElement.getAttribute('data-hhr-win-dock')).toBe('4');
    expect(evo.paper.getAttribute('data-hhr-win-minimized')).toBe('1');
    expect(evo.root.getAttribute('data-hhr-win-minimized-root')).toBe('1');
    expect(evo.paper.getAttribute('data-hhr-win-attention')).toBe('1');
    expect(rx.paper.hasAttribute('data-hhr-win-attention')).toBe(false);
    expect(center.getAttribute('data-hhr-win-minimized-center')).toBe('1');

    const rights = [evo.paper, rx.paper, vitals.paper, restoreCenter].map(el => parseFloat(el.style.getPropertyValue('--hhr-dock-right')));
    const widths = [evo.paper, rx.paper, vitals.paper, restoreCenter].map(el => parseFloat(el.style.getPropertyValue('--hhr-dock-width')));
    const bottoms = [evo.paper, rx.paper, vitals.paper, restoreCenter].map(el => parseFloat(el.style.getPropertyValue('--hhr-dock-bottom')));

    // Strictly to the left of SpeedDial FAB (1280 - 1220 + 14 = 74, floor 78).
    expect(rights[0]).toBeGreaterThanOrEqual(78);
    // Strictly non-overlapping horizontally in order.
    for (let i = 1; i < rights.length; i += 1) {
      expect(rights[i]).toBeGreaterThanOrEqual(rights[i - 1] + widths[i - 1] + 8);
    }
    // Strictly above Cambios pendientes bar (800 - 746 + 8 = 62).
    for (const b of bottoms) expect(b).toBeGreaterThanOrEqual(62);

    // Clicking minimized pill body restores via native maximize-form.
    const onRestore = vi.fn();
    evo.maxBtn.addEventListener('click', onRestore);
    evo.header.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('drags any dialog via left/top CSS vars (never transform), clamps to viewport, remembers position and resets on dblclick', () => {
    const dlg = makeFormDialog('Diagnóstico', { left: 300, top: 120, width: 520, height: 340 });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(dlg.header.getAttribute('data-hhr-win-handle')).toBe('1');

    // Dragging starting on a header button must NOT move the dialog.
    firePointer(dlg.closeBtn, 'pointerdown', 800, 130);
    firePointer(document, 'pointermove', 600, 200);
    firePointer(document, 'pointerup', 600, 200);
    expect(dlg.paper.hasAttribute('data-hhr-win-moved')).toBe(false);

    // Dragging by header moves via CSS vars and clamps against top edge (< 4 px).
    firePointer(dlg.header, 'pointerdown', 400, 140);
    firePointer(document, 'pointermove', 250, -80);
    firePointer(document, 'pointerup', 250, -80);
    expect(dlg.paper.getAttribute('data-hhr-win-moved')).toBe('1');
    expect(dlg.paper.style.getPropertyValue('--hhr-win-x')).toBe('150px');
    expect(dlg.paper.style.getPropertyValue('--hhr-win-y')).toBe('4px');
    expect(dlg.paper.style.transform).toBe('');

    // Double-click on header resets position cleanly.
    dlg.header.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    expect(dlg.paper.hasAttribute('data-hhr-win-moved')).toBe(false);
    expect(dlg.paper.style.getPropertyValue('--hhr-win-x')).toBe('');
  });

  it('scopes aria-labelledby locally per dialog and excludes minimized Evolución from checklists/insertions', () => {
    const minimizedEvo = makeFormDialog('Evolución', { minimized: true, withTextarea: true });
    const openRx = makeFormDialog('Indicaciones - Fármacos', { minimized: false, withTextarea: true });

    const evo = globalThis.HhrChecklistEvolution;
    // Duplicate #form-dialog-title must never misidentify Fármacos as Evolución.
    expect(evo.dialogTitle(minimizedEvo.paper)).toBe('evolucion');
    expect(evo.dialogTitle(openRx.paper)).toBe('indicaciones - farmacos');
    expect(evo.evolutionDialog(openRx.paper)).toBe(false);
    expect(evo.dialogs()).toEqual([openRx.paper]);
    expect(evo.resolveTriggerHost(minimizedEvo.paper)).toBeNull();
    expect(evo.minimizedEvolutionDialog()).toBe(minimizedEvo.paper);
    expect(evo.editor()).toBeNull();
  });

  it('cleans all window marks and inline custom properties when switching to OFF', () => {
    const a = makeFormDialog('Evolución', { minimized: true });
    const b = makeFormDialog('Signos vitales', { left: 200, top: 100 });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    firePointer(b.header, 'pointerdown', 260, 115);
    firePointer(document, 'pointermove', 340, 195);
    firePointer(document, 'pointerup', 340, 195);
    expect(b.paper.getAttribute('data-hhr-win-moved')).toBe('1');

    document.documentElement.dataset.hhrFichaTheme = 'off';
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'off');

    expect(document.documentElement.hasAttribute('data-hhr-win-dock')).toBe(false);
    expect(document.querySelectorAll('[data-hhr-win-moved],[data-hhr-win-minimized],[data-hhr-win-handle]').length).toBe(0);
    expect(a.paper.style.getPropertyValue('--hhr-dock-right')).toBe('');
    expect(b.paper.style.getPropertyValue('--hhr-win-x')).toBe('');
  });

  it('keeps minimized dock interactive alongside floating forms, locks under confirmations/signature, and drags writing workspace + <dialog>', () => {
    const minEvo = makeFormDialog('Evolución', { minimized: true });
    const openDx = makeFormDialog('Diagnóstico', { left: 260, top: 90, width: 500, height: 340 });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(document.documentElement.getAttribute('data-hhr-win-dock-interactive')).toBe('1');
    expect(document.documentElement.hasAttribute('data-hhr-win-modal-lock')).toBe(false);

    // Adding a confirmation dialog locks the dock beneath the modal.
    openDx.paper.setAttribute('data-hhr-confirm-dialog', '');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(document.documentElement.getAttribute('data-hhr-win-modal-lock')).toBe('1');
    expect(document.documentElement.hasAttribute('data-hhr-win-dock-interactive')).toBe(false);
    openDx.paper.removeAttribute('data-hhr-confirm-dialog');

    // Evolución writing container moves jointly via --hhr-win-dx/--hhr-win-dy.
    openDx.container.setAttribute('data-hhr-writing', 'ready');
    const rail = document.createElement('aside');
    rail.id = 'hhr-evolution-reference';
    openDx.container.append(rail);
    mockBox(rail, 772, 90, 380, 340);
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    firePointer(openDx.header, 'pointerdown', 320, 105);
    firePointer(document, 'pointermove', 260, 145);
    firePointer(document, 'pointerup', 260, 145);
    expect(openDx.container.getAttribute('data-hhr-win-moved')).toBe('1');
    expect(openDx.container.style.getPropertyValue('--hhr-win-dx')).toBe('-60px');
    expect(openDx.container.style.getPropertyValue('--hhr-win-dy')).toBe('40px');
    expect(minEvo.paper.getAttribute('data-hhr-win-minimized')).toBe('1');

    // Extension <dialog open> drags cleanly via --hhr-win-x/--hhr-win-y.
    const nativeDlg = document.createElement('dialog');
    nativeDlg.setAttribute('open', '');
    nativeDlg.open = true;
    const head = document.createElement('header');
    head.textContent = 'Escalas HHR';
    nativeDlg.append(head);
    document.body.append(nativeDlg);
    mockBox(nativeDlg, 300, 120, 480, 320);
    mockBox(head, 300, 120, 480, 40);
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    firePointer(head, 'pointerdown', 360, 136);
    firePointer(document, 'pointermove', 440, 186);
    firePointer(document, 'pointerup', 440, 186);
    expect(nativeDlg.getAttribute('data-hhr-win-moved')).toBe('1');
    expect(nativeDlg.style.getPropertyValue('--hhr-win-x')).toBe('380px');
    expect(nativeDlg.style.getPropertyValue('--hhr-win-y')).toBe('170px');
  });

  it('strips stacking marks on minimize, blocks bringToFront under modal-lock/aria-hidden, resets position after minimize→OFF→ON, scopes Shadow drag to handle, and flushes pending rAF on pointerup', () => {
    // 1. Two open dialogs -> stack, then minimize top dialog -> must drop stacked-root and --hhr-win-stack immediately.
    const d1 = makeFormDialog('Diagnóstico', { left: 100, top: 80, width: 420, height: 300 });
    const d2 = makeFormDialog('Signos vitales', { left: 560, top: 80, width: 420, height: 300 });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(d2.root.getAttribute('data-hhr-win-stacked-root')).toBe('1');
    expect(d2.root.style.getPropertyValue('--hhr-win-stack')).toBe('2');

    // Drag d2 then minimize it -> stacked marks must be gone immediately.
    firePointer(d2.header, 'pointerdown', 600, 95);
    firePointer(document, 'pointermove', 420, 145);
    firePointer(document, 'pointerup', 420, 145);
    expect(d2.paper.style.getPropertyValue('--hhr-win-x')).toBe('380px');

    d2.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(d2.paper.getAttribute('data-hhr-win-minimized')).toBe('1');
    expect(d2.root.hasAttribute('data-hhr-win-stacked-root')).toBe(false);
    expect(d2.root.style.getPropertyValue('--hhr-win-stack')).toBe('');

    // 2. Minimize -> OFF -> ON must NOT resurrect stale 380px moved position when restored.
    document.documentElement.dataset.hhrFichaTheme = 'off';
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'off');
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    d2.minBtn.disabled = false;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(d2.paper.hasAttribute('data-hhr-win-moved')).toBe(false);
    expect(d2.paper.style.getPropertyValue('--hhr-win-x')).toBe('');

    // 3. modal-lock prevents promoting lower dialog via pointerdown.
    d2.paper.setAttribute('data-hhr-confirm-dialog', '');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    const rankBefore = d1.root.style.getPropertyValue('--hhr-win-stack');
    firePointer(d1.paper, 'pointerdown', 120, 120);
    expect(d1.root.style.getPropertyValue('--hhr-win-stack')).toBe(rankBefore);
    d2.paper.removeAttribute('data-hhr-confirm-dialog');

    // 4. Shadow DOM drag only triggers from handle (never body paragraph) and cleans handle/listeners on clear().
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<dialog open><header>Plantillas</header><p class="body-p">Texto</p></dialog>';
    const sDlg = shadow.querySelector('dialog');
    const sHdr = shadow.querySelector('header');
    const sBody = shadow.querySelector('.body-p');
    sDlg.open = true;
    mockBox(sDlg, 200, 100, 500, 320);
    mockBox(sHdr, 200, 100, 500, 40);
    mockBox(sBody, 200, 150, 500, 40);
    globalThis.HhrFichaWindows.attachDialogDrag(sDlg, sHdr);
    expect(sHdr.getAttribute('data-hhr-win-handle')).toBe('1');
    firePointer(sBody, 'pointerdown', 240, 160);
    firePointer(shadow, 'pointermove', 340, 200);
    firePointer(shadow, 'pointerup', 340, 200);
    expect(sDlg.hasAttribute('data-hhr-win-moved')).toBe(false);

    // 5. Pending async rAF is flushed on pointerup (never dropped).
    let pendingCb = null;
    vi.stubGlobal('requestAnimationFrame', cb => { pendingCb = cb; return 99; });
    vi.stubGlobal('cancelAnimationFrame', () => { pendingCb = null; });
    firePointer(sHdr, 'pointerdown', 240, 115);
    firePointer(shadow, 'pointermove', 340, 165);
    expect(pendingCb).not.toBeNull();
    firePointer(shadow, 'pointerup', 340, 165);
    expect(sDlg.getAttribute('data-hhr-win-moved')).toBe('1');
    expect(sDlg.style.getPropertyValue('--hhr-win-x')).toBe('300px');

    globalThis.HhrFichaWindows.clear();
    expect(sHdr.hasAttribute('data-hhr-win-handle')).toBe(false);
    expect(sDlg.hasAttribute('data-hhr-win-moved')).toBe(false);
  });

  it('snaps left/right near viewport edge with preview, unsnaps on drag-away or dblclick, and supports Ctrl+Alt snap/move shortcuts without Escape closing the dialog (DEC-207)', () => {
    const dlg = makeFormDialog('Indicaciones - Fármacos', { left: 300, top: 100, width: 620, height: 400, withTextarea: true });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');

    // Drag within 24 px of left viewport edge -> shows calm #hhr-win-snap-preview, commits snap="left" on pointerup.
    firePointer(dlg.header, 'pointerdown', 400, 120);
    firePointer(document, 'pointermove', 12, 140);
    const preview = document.getElementById('hhr-win-snap-preview');
    expect(preview).not.toBeNull();
    expect(preview.dataset.side).toBe('left');
    firePointer(document, 'pointerup', 12, 140);
    expect(document.getElementById('hhr-win-snap-preview')).toBeNull();
    expect(dlg.paper.getAttribute('data-hhr-win-snap')).toBe('left');
    expect(dlg.paper.hasAttribute('data-hhr-win-moved')).toBe(false);
    expect(dlg.paper.style.transform).toBe('');

    // Dragging away from snapped edge unsnaps smoothly into free floating position.
    firePointer(dlg.header, 'pointerdown', 80, 75);
    firePointer(document, 'pointermove', 420, 160);
    firePointer(document, 'pointerup', 420, 160);
    expect(dlg.paper.hasAttribute('data-hhr-win-snap')).toBe(false);
    expect(dlg.paper.getAttribute('data-hhr-win-moved')).toBe('1');

    // Ctrl+Alt+ArrowRight snaps right; pressing it again centers; Ctrl+Alt+ArrowLeft snaps left; Ctrl+Alt+0 centers.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(dlg.paper.getAttribute('data-hhr-win-snap')).toBe('right');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(dlg.paper.hasAttribute('data-hhr-win-snap')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(dlg.paper.getAttribute('data-hhr-win-snap')).toBe('left');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(dlg.paper.hasAttribute('data-hhr-win-snap')).toBe(false);

    // Ctrl+Alt+G enters keyboard move mode, arrows move 16px, Shift+Arrow moves 48px, Escape fixes without bubbling to dialog.
    const onDialogEsc = vi.fn();
    dlg.paper.addEventListener('keydown', onDialogEsc);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(dlg.paper.getAttribute('data-hhr-win-kb-move')).toBe('1');
    const ta = dlg.content.querySelector('textarea');
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(dlg.paper.style.getPropertyValue('--hhr-win-x')).toBe('316px');
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true }));
    expect(dlg.paper.style.getPropertyValue('--hhr-win-y')).toBe('148px');
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(dlg.paper.hasAttribute('data-hhr-win-kb-move')).toBe(false);
    expect(onDialogEsc).not.toHaveBeenCalled();

    // Confirmation dialog (modal-lock) blocks snapping background dialogs.
    dlg.paper.setAttribute('data-hhr-confirm-dialog', '');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(globalThis.HhrFichaWindows.snapActive('left')).toBe(false);
    expect(dlg.paper.hasAttribute('data-hhr-win-snap')).toBe(false);
  });

  it('tracks dirty unsaved drafts (zero false positive on untouched forms), clears when emptied, exposes pendingDrafts/focusForm, and cycles dock via Ctrl+Alt+M / [ / ] (DEC-207)', () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    const evo = makeFormDialog('Evolución', { minimized: false, withTextarea: true });
    const rx = makeFormDialog('Indicaciones - Fármacos', { minimized: false, withTextarea: true });
    const rxTa = rx.content.querySelector('textarea');
    rxTa.defaultValue = 'Prellenado sin editar';
    rxTa.value = 'Prellenado sin editar';

    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');

    // Untouched forms (including pre-filled edit dialogs) must NOT be flagged dirty.
    expect(globalThis.HhrFichaWindows.pendingDrafts()).toEqual([]);

    // User types into Evolución -> dirty; minimize -> subtle dirty indicator + 0-PHI tooltip.
    const evoTa = evo.content.querySelector('textarea');
    evoTa.value = 'Evolución en curso';
    evoTa.dispatchEvent(new Event('input', { bubbles: true }));
    expect(globalThis.HhrFichaWindows.pendingDrafts().map(d => ({ title: d.title, dirty: d.dirty, minimized: d.minimized }))).toEqual([
      { title: 'Evolución', dirty: true, minimized: false },
    ]);

    evo.minBtn.disabled = true;
    rx.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(evo.paper.getAttribute('data-hhr-win-dirty')).toBe('1');
    expect(evo.header.getAttribute('title')).toBe('Restaurar Evolución · Con borrador sin guardar');
    expect(rx.paper.hasAttribute('data-hhr-win-dirty')).toBe(false);
    expect(rx.header.getAttribute('title')).toBe('Restaurar Fármacos');

    // focusForm restores minimized Evolución via native maximize-form; Ctrl+Alt+M toggles minimize/restore; Ctrl+Alt+] cycles dock.
    const onEvoMax = vi.fn(() => { evo.minBtn.disabled = false; });
    const onRxMax = vi.fn(() => { rx.minBtn.disabled = false; });
    const onEvoMin = vi.fn(() => { evo.minBtn.disabled = true; });
    evo.maxBtn.addEventListener('click', onEvoMax);
    rx.maxBtn.addEventListener('click', onRxMax);
    evo.minBtn.addEventListener('click', onEvoMin);

    expect(globalThis.HhrFichaWindows.focusForm(evo.paper)).toBe(true);
    expect(onEvoMax).toHaveBeenCalledTimes(1);

    // Now Evolución is open -> Ctrl+Alt+M minimizes it.
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(onEvoMin).toHaveBeenCalledTimes(1);

    // Now dock order is [rx, evo]: Ctrl+Alt+] restores oldest (rx), then re-minimizing rx places it last; Ctrl+Alt+[ restores newest (rx), and Ctrl+Alt+] restores evo.
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', code: 'BracketRight', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(onRxMax).toHaveBeenCalledTimes(1);
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    rx.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '[', code: 'BracketLeft', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(onRxMax).toHaveBeenCalledTimes(2);
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    rx.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', code: 'BracketRight', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
    expect(onEvoMax).toHaveBeenCalledTimes(2);

    // Clearing Evolución text back to empty removes dirty flag and clears pendingDrafts().
    evoTa.value = '   ';
    evoTa.dispatchEvent(new Event('input', { bubbles: true }));
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(evo.paper.hasAttribute('data-hhr-win-dirty')).toBe(false);
    expect(globalThis.HhrFichaWindows.pendingDrafts()).toEqual([]);

    window.history.replaceState(null, '', '/');
  });

  it('closes all Astra 6.3 P0/P1 regressions: React 19 defaultValue sync, covered aria-hidden preservation, MUI Select, implicit <select>, episode isolation, Evolución unsnap, snap restore, AltGr, kbMove cancel, Shadow non-snap, detached OFF cleanup, and 0-PHI labels (DEC-207)', () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');

    // 1. P0-1: React 19 controlled textarea updates BOTH value AND defaultValue -> draft must stay protected!
    const evo = makeFormDialog('Evolución', { minimized: false, withTextarea: true });
    const evoTa = evo.content.querySelector('textarea');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    evoTa.value = 'editado';
    evoTa.defaultValue = 'editado';
    evoTa.dispatchEvent(new Event('input', { bubbles: true }));
    expect(globalThis.HhrFichaWindows.pendingDrafts().map(d => d.title)).toEqual(['Evolución']);

    // 2. P0-2: Covering a minimized dialog with MUI aria-hidden="true" must NEVER erase its draft!
    evo.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    evo.root.setAttribute('aria-hidden', 'true');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    evo.root.removeAttribute('aria-hidden');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(evo.paper.getAttribute('data-hhr-win-dirty')).toBe('1');
    expect(globalThis.HhrFichaWindows.pendingDrafts().map(d => d.title)).toEqual(['Evolución']);

    // 3. P1-3 & P1-4: MUI Select (.MuiSelect-nativeInput with aria-hidden) detected; implicit <select> + untouched .Mui-error do NOT trigger false positives!
    const rx = makeFormDialog('Indicaciones - Fármacos', { minimized: false, withError: true });
    rx.content.innerHTML += '<div role="combobox" tabindex="0">Oral</div><input class="MuiSelect-nativeInput" aria-hidden="true" value="oral">' +
      '<select><option value="a">A</option><option value="b">B</option></select>';
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(globalThis.HhrFichaWindows.pendingDrafts().map(d => d.title)).toEqual(['Evolución']);
    const combo = rx.content.querySelector('[role="combobox"]');
    const nativeSel = rx.content.querySelector('.MuiSelect-nativeInput');
    combo.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    nativeSel.value = 'ev';
    nativeSel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(globalThis.HhrFichaWindows.pendingDrafts().map(d => d.title)).toEqual(['Evolución', 'Fármacos']);

    // 4. 0-PHI strict static labels: unknown heading with patient-like string falls back to 'Formulario'.
    const custom = makeFormDialog('Nombre Paciente Ficticio 12345678-9', { minimized: false, withTextarea: true });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    const cTa = custom.content.querySelector('textarea');
    cTa.value = 'nota';
    cTa.dispatchEvent(new Event('input', { bubbles: true }));
    expect(globalThis.HhrFichaWindows.pendingDrafts().map(d => d.title)).toEqual(['Evolución', 'Fármacos', 'Formulario']);
    custom.root.remove();

    // 5. P1-6: Changing episode isolates and clears previous episode's drafts even if portal DOM persists.
    window.history.replaceState(null, '', '/dashboard/encounter-list/102');
    expect(globalThis.HhrFichaWindows.pendingDrafts()).toEqual([]);

    // 6. P1-7 & P1-8: Evolución solo unsnap produces finite dx/dy (never NaNpx) and snap survives minimize -> restore!
    rx.root.remove();
    evo.minBtn.disabled = false;
    evo.container.setAttribute('data-hhr-writing', 'ready');
    evo.container.setAttribute('data-hhr-writing-solo', '1');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(globalThis.HhrFichaWindows.snapActive('left')).toBe(true);
    expect(evo.container.getAttribute('data-hhr-win-snap')).toBe('left');
    // Minimize -> restore preserves snap='left'.
    evo.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(evo.container.hasAttribute('data-hhr-win-snap')).toBe(false);
    evo.minBtn.disabled = false;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(evo.container.getAttribute('data-hhr-win-snap')).toBe('left');
    // Drag away unsnaps with valid finite px (never NaNpx).
    firePointer(evo.header, 'pointerdown', 120, 90);
    firePointer(document, 'pointermove', 340, 140);
    firePointer(document, 'pointerup', 340, 140);
    expect(evo.container.style.getPropertyValue('--hhr-win-dx')).not.toContain('NaN');
    expect(evo.container.style.getPropertyValue('--hhr-win-dy')).not.toContain('NaN');

    // 7. P1-9 & P1-10: AltGraph ignored; kbMove cancels immediately on minimize so Escape is NOT swallowed!
    const onMin = vi.fn();
    evo.minBtn.addEventListener('click', onMin);
    const altGrEv = new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', ctrlKey: true, altKey: true, bubbles: true, cancelable: true });
    altGrEv.getModifierState = mod => mod === 'AltGraph';
    document.dispatchEvent(altGrEv);
    expect(onMin).not.toHaveBeenCalled();

    expect(globalThis.HhrFichaWindows.toggleKbMove()).toBe(true);
    expect(evo.container.getAttribute('data-hhr-win-kb-move')).toBe('1');
    evo.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(evo.container.hasAttribute('data-hhr-win-kb-move')).toBe(false);

    // 8. P1-12: Shadow DOM dialog drags freely but never snaps; P1-13: detached node is cleaned before OFF!
    evo.minBtn.disabled = false;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    globalThis.HhrFichaWindows.snapActive('right');
    expect(evo.container.getAttribute('data-hhr-win-snap')).toBe('right');
    evo.root.remove();
    globalThis.HhrFichaWindows.sync([], 'compact');
    expect(evo.container.hasAttribute('data-hhr-win-snap')).toBe(false);

    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<dialog open><header>Plantillas</header></dialog>';
    const sDlg = shadow.querySelector('dialog'), sHdr = shadow.querySelector('header');
    sDlg.open = true;
    mockBox(sDlg, 200, 100, 480, 300);
    mockBox(sHdr, 200, 100, 480, 40);
    globalThis.HhrFichaWindows.attachDialogDrag(sDlg, sHdr);
    firePointer(sHdr, 'pointerdown', 240, 115);
    firePointer(shadow, 'pointermove', 8, 125);
    firePointer(shadow, 'pointerup', 8, 125);
    expect(sDlg.hasAttribute('data-hhr-win-snap')).toBe(false);
    expect(sDlg.getAttribute('data-hhr-win-moved')).toBe('1');

    window.history.replaceState(null, '', '/');
  });

  it('keeps >= 88px right clearance for MUI 9 pencil FAB (even without .MuiSpeedDial-fab) and open floating modals, and tracks fullscreen state (DEC-208)', () => {
    window.history.replaceState(null, '', '/dashboard/encounter-list/101');
    // Real MUI 9 SpeedDial without .MuiSpeedDial-fab class.
    const sd = document.createElement('div');
    sd.className = 'MuiSpeedDial-root MuiSpeedDial-directionUp';
    const fab = document.createElement('button');
    fab.className = 'MuiButtonBase-root MuiFab-root MuiFab-circular MuiFab-sizeSmall';
    fab.setAttribute('aria-expanded', 'false');
    sd.append(fab);
    document.body.append(sd);
    mockBox(fab, 1212, 742, 46, 46);

    // 1. Even with 0 minimized pills, --hhr-pencil-safe reserves room so open .custom-dialog-paper clears the pencil FAB.
    const openDisp = makeFormDialog('Dispositivos invasivos', { minimized: false });
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(parseFloat(document.documentElement.style.getPropertyValue('--hhr-pencil-safe'))).toBeGreaterThanOrEqual(88);

    // 2. Minimized pill sits strictly to the left of the MUI 9 FAB (1280 - 1212 + 16 = 84 -> floor 88px).
    openDisp.minBtn.disabled = true;
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(parseFloat(openDisp.paper.style.getPropertyValue('--hhr-dock-right'))).toBeGreaterThanOrEqual(88);

    // 3. Even if the SpeedDial FAB temporarily disappears mid-render on a ficha, rightSafe stays >= 88px (never drops to 16px).
    sd.remove();
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(parseFloat(openDisp.paper.style.getPropertyValue('--hhr-dock-right'))).toBeGreaterThanOrEqual(88);

    // 4. Fullscreen modal marks data-hhr-win-fullscreen="1" and cleans up on OFF.
    const full = makeFormDialog('Evolución', { minimized: false });
    full.paper.classList.add('MuiDialog-paperFullScreen');
    globalThis.HhrFichaWindows.sync(document.querySelectorAll('.MuiDialog-paper'), 'compact');
    expect(document.documentElement.getAttribute('data-hhr-win-fullscreen')).toBe('1');

    globalThis.HhrFichaWindows.sync([], 'off');
    expect(document.documentElement.hasAttribute('data-hhr-win-fullscreen')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--hhr-pencil-safe')).toBe('');
    window.history.replaceState(null, '', '/');
  });
});
