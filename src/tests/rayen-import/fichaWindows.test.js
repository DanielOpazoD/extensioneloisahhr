// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-marks.js';
import '../../../extension/clinico/clinical-checklist-evolution.js';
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
});
