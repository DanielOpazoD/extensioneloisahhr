// @vitest-environment jsdom
// Verifies DEC-139:
// 1. MUI 9 worklist patient cell (`sx: { fontWeight: 'bold' }`), compact independent «Nuevo» chip,
//    wider «Paciente» column, and RUN/Passport alignment with patient name start.
// 2. `@mui/x-date-pickers` v9 atomic paste & single-input fallback in «Planificación libre» (no 09/02/0006 or hh:00).
// 3. 1-click «Ronda enfermería» button in «Programación de cuidados» (card header & selection bar) without clicking «Listo».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset } from '../support/extensionAssets.js';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/listas/hhr-worklist-print-column.js';
import '../../../extension/listas/hhr-worklist-rows.js';
import '../../../extension/listas/hhr-native-worklist-presentation.js';
import '../../../extension/ficha/hhr-ficha-free-plan-presets.js';
import '../../../extension/ficha/hhr-ficha-free-plan-bar.js';
import '../../../extension/ficha/hhr-ficha-free-plan.js';
import '../../../extension/ficha/hhr-ficha-care-plan-ronda.js';
import '../../../extension/ficha/hhr-ficha-care-plan.js';

const jsx = (type, props, key) => ({ $$typeof: Symbol.for('react.transitional.element'), type, key: key ?? null, props: props || {} });
const MORE_VERT_PATH = 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2m0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2';

const renderTreeToDom = node => {
  if (node == null || typeof node === 'boolean') return document.createTextNode('');
  if (typeof node === 'string' || typeof node === 'number') return document.createTextNode(String(node));
  if (Array.isArray(node)) {
    const frag = document.createDocumentFragment();
    node.forEach(item => frag.append(renderTreeToDom(item)));
    return frag;
  }
  const tag = typeof node.type === 'string' ? node.type : 'div';
  const el = document.createElement(tag);
  const props = node.props || {};
  for (const [k, v] of Object.entries(props)) {
    if (k === 'children' || v == null || typeof v === 'function' || typeof v === 'object') continue;
    if (k === 'className') el.className = String(v);
    else if (k === 'disabled' && v) el.setAttribute('disabled', '');
    else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'href' || k === 'id' || k === 'type' || k === 'title') {
      el.setAttribute(k, String(v));
    }
  }
  if (props.children !== undefined) el.append(renderTreeToDom(props.children));
  return el;
};

function installJsdomClipboardPolyfill() {
  const prevDT = globalThis.DataTransfer;
  const prevCE = globalThis.ClipboardEvent;
  class FakeDataTransfer {
    constructor() { this.map = new Map(); }
    setData(type, value) { this.map.set(type, String(value)); }
    getData(type) { return this.map.get(type) || ''; }
  }
  class FakeClipboardEvent extends Event {
    constructor(type, init = {}) {
      super(type, init);
      this.clipboardData = init.clipboardData || new FakeDataTransfer();
    }
  }
  globalThis.DataTransfer = FakeDataTransfer;
  globalThis.ClipboardEvent = FakeClipboardEvent;
  return () => {
    if (prevDT === undefined) delete globalThis.DataTransfer;
    else globalThis.DataTransfer = prevDT;
    if (prevCE === undefined) delete globalThis.ClipboardEvent;
    else globalThis.ClipboardEvent = prevCE;
  };
}

function createMui9FreePlanDialog({ initialDate = '08/12/2026', mode = 'paste' } = {}) {
  const root = document.createElement('div');
  root.className = 'MuiDialog-root';
  const paper = document.createElement('div');
  paper.className = 'MuiDialog-paper';
  paper.setAttribute('role', 'dialog');

  const title = document.createElement('h2');
  title.className = 'MuiDialogTitle-root';
  title.textContent = 'Planificación libre';
  const content = document.createElement('div');
  content.className = 'MuiDialogContent-root';
  const form = document.createElement('form');
  form.addEventListener('submit', e => e.preventDefault());
  const rowsHost = document.createElement('div');

  let listoClicked = false;
  let pasteCount = 0;
  let inputCount = 0;

  const wireSpinSection = (span, sections, idx, isDate) => {
    const syncSection = (s, val) => {
      s.textContent = val;
      if (/^\d+$/.test(val)) s.setAttribute('aria-valuenow', String(Number(val)));
      else s.removeAttribute('aria-valuenow');
    };
    span.addEventListener('mousedown', () => {
      sections.forEach(s => { s.dataset.selected = '0'; });
      span.dataset.selected = '1';
      span.focus();
    });
    if (mode === 'paste') {
      span.addEventListener('paste', event => {
        if (span.dataset.selected !== '1') return;
        const pasted = String(event.clipboardData?.getData('text/plain') || event.clipboardData?.getData('text') || '').trim();
        if (!pasted) return;
        pasteCount += 1;
        event.preventDefault();
        if (isDate) {
          const full = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(pasted);
          if (full) {
            syncSection(sections[0], full[1]);
            syncSection(sections[1], full[2]);
            syncSection(sections[2], full[3]);
            return;
          }
          if (/^\d+$/.test(pasted)) syncSection(span, pasted.padStart(idx === 2 ? 4 : 2, '0'));
        } else {
          const full = /^(\d{2}):(\d{2})$/.exec(pasted);
          if (full) {
            syncSection(sections[0], full[1]);
            syncSection(sections[1], full[2]);
            return;
          }
          if (/^\d+$/.test(pasted)) syncSection(span, pasted.padStart(2, '0'));
        }
      });
    } else {
      // Simulates MUI X v9 handleInput (reads 1-char textContent per input event and updates section state).
      let buf = '';
      span.addEventListener('mousedown', () => { buf = ''; });
      span.addEventListener('input', () => {
        const ch = (span.textContent || '').trim();
        if (!/^\d$/.test(ch)) return;
        inputCount += 1;
        const maxLen = isDate && idx === 2 ? 4 : 2;
        buf = (buf + ch).slice(-maxLen);
        syncSection(span, buf.padStart(maxLen, '0'));
      });
    }
  };

  const makeRow = (dateVal = '') => {
    const row = document.createElement('div');
    row.className = 'MuiStack-root free-plan-row';

    const dateCtrl = document.createElement('div');
    dateCtrl.className = 'MuiFormControl-root MuiPickersTextField-root';
    dateCtrl.innerHTML = `<label class="MuiFormLabel-root MuiInputLabel-root">Fecha</label>
      <div class="MuiPickersInputBase-root MuiPickersOutlinedInput-root" role="group">
        <div class="MuiPickersInputBase-sectionsContainer">
          <span role="spinbutton" contenteditable="true" aria-label="Día">${dateVal ? dateVal.slice(0, 2) : 'DD'}</span>/
          <span role="spinbutton" contenteditable="true" aria-label="Mes">${dateVal ? dateVal.slice(3, 5) : 'MM'}</span>/
          <span role="spinbutton" contenteditable="true" aria-label="Año">${dateVal ? dateVal.slice(6, 10) : 'YYYY'}</span>
        </div>
      </div>`;
    const dateSpins = [...dateCtrl.querySelectorAll('[role="spinbutton"]')];
    dateSpins.forEach((s, i) => {
      if (dateVal) s.setAttribute('aria-valuenow', String(Number(s.textContent)));
      wireSpinSection(s, dateSpins, i, true);
    });

    const timeCtrl = document.createElement('div');
    timeCtrl.className = 'MuiFormControl-root MuiPickersTextField-root';
    timeCtrl.innerHTML = `<label class="MuiFormLabel-root MuiInputLabel-root">Hora</label>
      <div class="MuiPickersInputBase-root MuiPickersOutlinedInput-root" role="group">
        <div class="MuiPickersInputBase-sectionsContainer">
          <span role="spinbutton" contenteditable="true" aria-label="Horas">hh</span>:
          <span role="spinbutton" contenteditable="true" aria-label="Minutos">mm</span>
        </div>
      </div>`;
    const timeSpins = [...timeCtrl.querySelectorAll('[role="spinbutton"]')];
    timeSpins.forEach((s, i) => wireSpinSection(s, timeSpins, i, false));

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'MuiIconButton-root';
    removeBtn.addEventListener('click', () => row.remove());

    row.append(dateCtrl, timeCtrl, removeBtn);
    rowsHost.append(row);
    return row;
  };

  makeRow(initialDate);

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'MuiButton-root';
  addBtn.textContent = 'AGREGAR PROGRAMACIÓN';
  addBtn.addEventListener('click', () => makeRow(''));

  const obsCtrl = document.createElement('div');
  obsCtrl.className = 'MuiFormControl-root MuiTextField-root';
  obsCtrl.innerHTML = `<label class="MuiInputLabel-root">Observación</label>
    <div class="MuiInputBase-root"><textarea maxlength="200"></textarea></div>`;

  const submitBox = document.createElement('div');
  submitBox.className = 'MuiBox-root';
  const listoBtn = document.createElement('button');
  listoBtn.type = 'submit';
  listoBtn.className = 'MuiButton-root';
  listoBtn.textContent = 'Listo';
  listoBtn.addEventListener('click', () => { listoClicked = true; });
  submitBox.append(listoBtn);

  form.append(rowsHost, addBtn, obsCtrl, submitBox);
  content.append(form);
  paper.append(title, content);
  root.append(paper);
  document.body.append(root);

  return {
    root,
    paper,
    readSlots: () => [...rowsHost.querySelectorAll('.free-plan-row')].map(r => {
      const [dc, tc] = r.querySelectorAll('.MuiFormControl-root');
      return {
        date: [...dc.querySelectorAll('[role="spinbutton"]')].map(s => s.textContent.trim()).join('/'),
        time: [...tc.querySelectorAll('[role="spinbutton"]')].map(s => s.textContent.trim()).join(':'),
      };
    }),
    obsValue: () => obsCtrl.querySelector('textarea').value,
    wasListoClicked: () => listoClicked,
    getPasteCount: () => pasteCount,
    getInputCount: () => inputCount,
  };
}

let worklistView = null;
let carePlanView = null;
let restoreClipboard = null;

beforeEach(() => {
  restoreClipboard = installJsdomClipboardPolyfill();
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 40, height: 24 }]);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { cb(0); return 1; });
});

afterEach(() => {
  worklistView?.dispose();
  worklistView = null;
  carePlanView?.clear();
  carePlanView = null;
  globalThis.HhrFichaFreePlan?.clearAll(new Set());
  restoreClipboard?.();
  restoreClipboard = null;
  document.body.replaceChildren();
  document.getElementById('hhr-native-worklist-styles')?.remove();
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  vi.restoreAllMocks();
});

describe('DEC-139 — Lista de trabajo MUI 9: Paciente más ancho, chip «Nuevo» independiente y RUN/Pasaporte alineados', () => {
  it('reconoce nombres con sx.fontWeight bold/700, limpia espacios junto a «Nuevo» y alinea RUN y Pasaporte', () => {
    const SexIcon = function SexIcon() {};
    const Typography = function Typography() {};
    const Chip = function Chip() {};
    const Stack = function Stack() {};
    const makePatientCell = (name, weightProp, idLine, withSpace) => jsx('td', {
      children: [
        jsx(Stack, {
          direction: 'row',
          children: [
            jsx(SexIcon, { administrativeSexId: 2 }),
            jsx(Typography, { variant: 'body2', sx: { fontWeight: weightProp }, children: name }),
            ...(withSpace ? [' '] : []),
            jsx(Chip, { label: 'Nuevo', size: 'small' }),
          ],
        }),
        jsx(Typography, { variant: 'caption', children: idLine }),
      ],
    });
    const makeRow = (bed, id, name, weightProp, idLine, withSpace) => jsx('tr', {
      children: [
        jsx('td', { children: ['AMQI', jsx('br', {}), 'Sala', jsx('br', {}), bed] }),
        makePatientCell(name, weightProp, idLine, withSpace),
        jsx('td', { children: 'GES' }),
        jsx('td', { children: jsx('a', { href: `/dashboard/encounter-list/${id}`, children: 'Ficha' }) }),
      ],
    }, String(id));

    const adapted = globalThis.HhrWorklistPrintColumn.adapt(jsx, {
      columns: ['location', 'patient', 'ges', 'link'].map(id => ({ id })),
      listLenght: 2,
      children: [
        makeRow('R1', 101, 'Paciente Ejemplo Uno', 'bold', 'RUN: 11.111.111-1', true),
        makeRow('R2', 102, 'Paciente Pasaporte Dos', '700', 'Número de identificación: P0000001', false),
      ],
    }, '/dashboard/encounter-list');

    const tbody = document.createElement('tbody');
    adapted.children.forEach(row => tbody.append(renderTreeToDom(row)));
    document.body.innerHTML = `<main><div class="MuiBox-root">
      <div role="tablist"><button role="tab">Pacientes sin médico</button></div>
      <div class="MuiPaper-root"><div class="MuiFormControl-root"><input id="search-encounter-list"></div></div>
      <div role="tabpanel"><p>Resultados de búsqueda no asignados (2)</p>
        <div><div class="MuiTableContainer-root"><table>
          <thead><tr><th>Ubicación</th><th>Paciente</th><th>Imprimir</th><th>GES</th><th>Ficha</th></tr></thead>
        </table></div></div></div></div></main>`;
    document.querySelector('table').append(tbody);

    worklistView = globalThis.HhrNativeWorklistPresentation.create();
    worklistView.refresh('/dashboard/encounter-list');

    const nameRows = [...document.querySelectorAll('[data-hhr-patient-name-row]')];
    const patientCells = [...document.querySelectorAll('td[data-hhr-patient-cell]')];
    const newChips = [...document.querySelectorAll('[data-hhr-new-patient-chip]')];
    const copyBtns = [...document.querySelectorAll('td[data-hhr-patient-cell] button[data-hhr-copy-run]')];
    const identifiers = [...document.querySelectorAll('td[data-hhr-patient-cell] [data-hhr-patient-identifier]')];

    expect(nameRows).toHaveLength(2);
    expect(patientCells.map(td => td.getAttribute('data-hhr-patient-cell'))).toEqual(['plain', 'plain']);
    expect(newChips).toHaveLength(2);
    expect(copyBtns.map(btn => btn.getAttribute('data-hhr-copy-run'))).toEqual(['11111111-1']);
    expect(identifiers.map(el => el.textContent.trim())).toEqual(['P0000001']);

    const css = readExtensionAsset('listas/hhr-worklist-presentation.css');
    expect(css).toContain('width:clamp(16.5rem,22vw,22rem); min-width:16.5rem; max-width:none;');
    expect(css).toContain('block-size:var(--hhr-ficha-tag-height,18px)');
    expect(css).toContain('flex:none; white-space:nowrap;');
    expect(css).toContain('[data-hhr-patient-name-row] [data-hhr-discharge-chip]');
    expect(css).toContain('[data-hhr-patient-name-row] [data-hhr-new-patient-chip] { align-self:center; }');
    // The boot sheet targets the native row before the table decorator marks its cells.
    expect([...document.querySelectorAll('td button[data-hhr-copy-run]')]).toEqual(copyBtns);
    expect([...document.querySelectorAll('td [data-hhr-patient-identifier]')]).toEqual(identifiers);
  });
});

describe('DEC-139 — @mui/x-date-pickers v9 en Planificación libre', () => {
  it('llena 38/38 horarios válidos con paste atómico, acota fecha inicial a hoy y no pulsa Listo', async () => {
    const dlg = createMui9FreePlanDialog({ initialDate: '08/12/2026', mode: 'paste' });
    const now = { date: '2026-12-09', time: '18:00', key: '2026-12-09 18:00' };

    const result = await globalThis.HhrFichaFreePlan.fillFreePlanDialog(dlg.paper, {
      days: 10,
      times: ['10:00', '17:00', '01:00', '03:00'],
      observation: 'RONDA DE ENFERMERÍA',
      now,
    });

    expect(result.ok).toBe(true);
    expect(result.requested).toBe(38);
    expect(result.filled).toBe(38);
    expect(result.skippedPast).toBe(2);
    expect(dlg.getPasteCount()).toBeGreaterThanOrEqual(76);
    expect(dlg.wasListoClicked()).toBe(false);
    expect(dlg.obsValue()).toBe('RONDA DE ENFERMERÍA');

    const slots = dlg.readSlots();
    expect(slots).toHaveLength(38);
    expect(slots[0]).toEqual({ date: '10/12/2026', time: '01:00' });
    expect(slots[1]).toEqual({ date: '10/12/2026', time: '03:00' });
    expect(slots[2]).toEqual({ date: '10/12/2026', time: '10:00' });
    expect(slots[3]).toEqual({ date: '10/12/2026', time: '17:00' });
    expect(slots.at(-1)).toEqual({ date: '19/12/2026', time: '03:00' });
    expect(slots.every(s => /^\d{2}\/\d{2}\/2026$/.test(s.date) && /^\d{2}:\d{2}$/.test(s.time))).toBe(true);
  });

  it('usa respaldo de un solo evento sin duplicar dígitos cuando el spinbutton no maneja paste', async () => {
    const dlg = createMui9FreePlanDialog({ initialDate: '09/12/2026', mode: 'input' });
    const now = { date: '2026-12-09', time: '08:00', key: '2026-12-09 08:00' };

    const result = await globalThis.HhrFichaFreePlan.fillFreePlanDialog(dlg.paper, {
      days: 1,
      times: ['10:00', '17:00'],
      observation: 'RONDA DE ENFERMERÍA',
      now,
    });

    expect(result.ok).toBe(true);
    expect(result.filled).toBe(2);
    expect(dlg.getInputCount()).toBeGreaterThan(0);
    expect(dlg.readSlots()).toEqual([
      { date: '09/12/2026', time: '10:00' },
      { date: '09/12/2026', time: '17:00' },
    ]);
    expect(dlg.wasListoClicked()).toBe(false);
  });
});

describe('DEC-139 — Botón 1 clic «Ronda enfermería» en Programación de cuidados', () => {
  function mountCarePlanWorkspace({ hasOtroAlready = false, paginatedOtro = false } = {}) {
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    let page = 1;
    let otroAdded = hasOtroAlready;
    let freePlanDlg = null;
    let addCareOpened = 0;

    const main = document.createElement('main');
    main.innerHTML = `<div class="MuiStack-root" id="plan-view">
      <div class="MuiCard-root" id="med-card">
        <div class="MuiCardHeader-root">
          <div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Programación de medicamentos</span></div>
          <div class="MuiCardHeader-action"><label><input type="checkbox"><span>Mostrar Finalizados</span></label></div>
        </div>
        <div class="MuiCardContent-root"><div class="MuiTableContainer-root"><table>
          <thead><tr><th><span><input type="checkbox"></span></th><th><p>Indicación</p><button type="button">Ir a Hoy</button></th><th></th></tr></thead>
          <tbody><tr><td><span><input type="checkbox"></span></td><td><p>Paracetamol</p></td><td></td></tr></tbody>
        </table></div></div>
      </div>
      <div class="MuiCard-root" id="care-card">
        <div class="MuiCardHeader-root">
          <div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Programación de cuidados</span></div>
          <div class="MuiCardHeader-action"><label><input type="checkbox"><span>Mostrar Finalizados</span></label></div>
        </div>
        <div class="MuiCardContent-root">
          <div class="MuiTableContainer-root"><table id="care-table">
            <thead><tr>
              <th><span><input type="checkbox" id="check-all"></span></th>
              <th id="care-head"><p>Indicación</p><div id="care-pager"></div><button type="button">Ir a Hoy</button></th>
              <th></th>
            </tr></thead>
            <tbody id="care-tbody"></tbody>
          </table></div>
        </div>
      </div>
      <div id="summarybuttonform" class="MuiSpeedDial-root">
        <button type="button" class="MuiSpeedDial-fab" aria-label="summary button form">+</button>
        <div id="summarybuttonform-actions" role="menu" class="MuiSpeedDial-actions MuiSpeedDial-actionsClosed">
          <span id="summarybuttonform-action-0" class="MuiSpeedDialAction-staticTooltip">
            <span id="summarybuttonform-action-0-label" class="MuiSpeedDialAction-staticTooltipLabel">Agregar cuidados</span>
            <button type="button" class="MuiSpeedDialAction-fab" aria-labelledby="summarybuttonform-action-0-label"></button>
          </span>
        </div>
      </div>
    </div>`;
    document.body.append(main);

    const careCard = document.getElementById('care-card');
    const careContent = careCard.querySelector(':scope > .MuiCardContent-root');
    const careTbody = document.getElementById('care-tbody');
    const carePager = document.getElementById('care-pager');

    const renderTools = () => {
      const checked = [...careTbody.querySelectorAll('td:first-child input[type="checkbox"]:checked')].length;
      careCard.querySelector(':scope > #care-tools')?.remove();
      if (checked > 0) {
        const tools = document.createElement('div');
        tools.id = 'care-tools';
        tools.className = 'MuiStack-root';
        const left = document.createElement('div');
        left.className = 'MuiStack-root';
        const right = document.createElement('div');
        right.className = 'MuiStack-root';

        const count = document.createElement('h6');
        count.textContent = `${checked} item(s) seleccionado(s)`;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'MuiButton-root MuiButton-text';
        cancel.textContent = 'Cancelar';
        cancel.addEventListener('click', () => {
          careTbody.querySelectorAll('input[type="checkbox"]').forEach(c => { c.checked = false; });
          renderTools();
        });
        left.append(count, cancel);

        const stdBtn = document.createElement('button');
        stdBtn.type = 'button';
        stdBtn.className = 'MuiIconButton-root';
        stdBtn.setAttribute('aria-label', 'Planificación estándar');
        stdBtn.innerHTML = '<svg data-testid="AccessTimeIcon"></svg>';

        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'MuiIconButton-root';
        moreBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="${MORE_VERT_PATH}"></path></svg>`;
        moreBtn.addEventListener('click', () => {
          document.getElementById('care-more-menu')?.remove();
          const menuPaper = document.createElement('div');
          menuPaper.id = 'care-more-menu';
          menuPaper.className = 'MuiMenu-paper MuiPopover-paper';
          menuPaper.innerHTML = '<ul role="menu"><li role="menuitem">Planificación libre</li><li role="menuitem">Finalizar</li></ul>';
          menuPaper.querySelector('[role="menuitem"]').addEventListener('click', () => {
            menuPaper.remove();
            freePlanDlg = createMui9FreePlanDialog({ initialDate: '09/12/2026', mode: 'paste' });
            carePlanView?.refresh(main);
          });
          document.body.append(menuPaper);
        });
        right.append(stdBtn, moreBtn);
        tools.append(left, right);
        careContent.before(tools);
      }
      carePlanView?.refresh(main);
    };

    const renderRows = () => {
      careTbody.innerHTML = '';
      const totalPages = paginatedOtro && otroAdded ? 2 : 1;
      carePager.innerHTML = totalPages > 1
        ? `<p>${page} / ${totalPages}</p><button type="button" id="pager-next"><svg data-testid="ChevronRightRoundedIcon"></svg></button>`
        : '';
      carePager.querySelector('#pager-next')?.addEventListener('click', () => {
        page = 2;
        renderRows();
        carePlanView?.refresh(main);
      });
      const names = page === 1
        ? (otroAdded && !paginatedOtro ? ['Aseo Bucal', 'Otro'] : ['Aseo Bucal'])
        : (otroAdded ? ['Otro'] : []);
      for (const name of names) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><span><input type="checkbox"></span></td><td><p>${name}</p></td><td></td>`;
        tr.querySelector('input[type="checkbox"]').addEventListener('change', renderTools);
        careTbody.append(tr);
      }
    };

    const openAddCareDialog = () => {
      addCareOpened += 1;
      const dlgRoot = document.createElement('div');
      dlgRoot.className = 'MuiDialog-root';
      const paper = document.createElement('div');
      paper.className = 'MuiDialog-paper';
      paper.setAttribute('role', 'dialog');
      paper.innerHTML = `<h2>Agregar cuidados</h2><form>
        <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Grupo de cuidados</label>
          <div role="combobox" aria-expanded="false">Seleccione una opción</div>
        </div>
        <div class="MuiFormControl-root"><label class="MuiInputLabel-root">Buscar cuidado</label>
          <input type="text" value="">
        </div>
        <div id="care-options"></div>
        <div id="other-host"></div>
        <button type="submit" disabled>Agregar</button>
      </form>`;
      const form = paper.querySelector('form');
      const combo = paper.querySelector('[role="combobox"]');
      const optsHost = paper.querySelector('#care-options');
      const otherHost = paper.querySelector('#other-host');
      const submitBtn = paper.querySelector('button[type="submit"]');
      let otherValue = '';
      let otroChecked = false;
      const syncSubmit = () => { submitBtn.disabled = !(otroChecked && otherValue.trim().length > 0); };

      combo.addEventListener('mousedown', () => {
        const lb = document.createElement('ul');
        lb.setAttribute('role', 'listbox');
        lb.innerHTML = '<li role="option">Todos los cuidados</li><li role="option">Grupo personalizado</li>';
        lb.querySelector('[role="option"]').addEventListener('click', () => {
          lb.remove();
          combo.textContent = 'Todos los cuidados';
          optsHost.innerHTML = `<span class="MuiCheckbox-root"><input type="checkbox" id="opt-otro"></span><label>Otro</label>`;
          optsHost.querySelector('#opt-otro').addEventListener('change', e => {
            otroChecked = e.target.checked;
            otherHost.innerHTML = otroChecked
              ? `<div class="MuiFormControl-root"><label class="MuiInputLabel-root">Otro</label><textarea maxlength="50"></textarea></div>`
              : '';
            otherHost.querySelector('textarea')?.addEventListener('input', ev => {
              otherValue = ev.target.value;
              syncSubmit();
            });
            syncSubmit();
          });
        });
        document.body.append(lb);
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        otroAdded = true;
        page = 1;
        dlgRoot.remove();
        renderRows();
        carePlanView?.refresh(main);
      });
      dlgRoot.append(paper);
      document.body.append(dlgRoot);
    };

    document.querySelector('#summarybuttonform-action-0 button').addEventListener('click', openAddCareDialog);
    renderRows();
    carePlanView = globalThis.HhrFichaCarePlan.create();
    carePlanView.refresh(main);

    return {
      main,
      careCard,
      getFreePlanDlg: () => freePlanDlg,
      getAddCareOpened: () => addCareOpened,
    };
  }

  it.each(['duplicado', 'paginador', 'columna'])('detiene Ronda si el destino es dudoso (%s)', async kind => {
    const { careCard } = mountCarePlanWorkspace({ hasOtroAlready: true, paginatedOtro: kind === 'paginador' });
    const body = careCard.querySelector('tbody');
    const wrong = vi.fn();
    if (kind === 'duplicado') body.append(body.lastElementChild.cloneNode(true));
    if (kind === 'columna') careCard.querySelector('#care-head p').textContent = 'Detalle';
    if (kind === 'paginador') {
      const btn = document.getElementById('pager-next');
      btn.textContent = 'Eliminar';
      btn.addEventListener('click', wrong);
    }
    const trigger = careCard.querySelector('[data-hhr-ronda-ui="card"]');
    trigger.click();
    await vi.waitFor(() => expect(trigger.textContent).toBe('Revisar ronda'));
    expect(wrong).not.toHaveBeenCalled();
    expect(body.querySelector(':checked')).toBeNull();
  });

  it('libera la espera al salir del episodio con el paginador pendiente (DEC-146)', async () => {
    const {careCard} = mountCarePlanWorkspace({ hasOtroAlready:true, paginatedOtro:true });
    const next = document.getElementById('pager-next');
    next.replaceWith(next.cloneNode(true));
    const watch = globalThis.HhrDomObserverHub.watchElement;
    const stopped = vi.fn();
    vi.stubGlobal('HhrDomObserverHub', {...globalThis.HhrDomObserverHub, watchElement(...args) {
      const stop = watch(...args);
      return () => { stopped(); stop(); };
    }});
    try {
      const trigger = careCard.querySelector('[data-hhr-ronda-ui="card"]');
      trigger.click();
      careCard.remove();
      careCard.querySelector('tbody').replaceChildren();
      await vi.waitFor(() => expect(stopped).toHaveBeenCalledTimes(1));
      expect(document.querySelector('.MuiDialog-paper')).toBeNull();
    } finally { vi.unstubAllGlobals(); }
  });

  it('monta «Ronda enfermería» en el encabezado de Programación de cuidados y ejecuta todo el flujo en 1 clic sin pulsar Listo', async () => {
    const ws = mountCarePlanWorkspace({ hasOtroAlready: false, paginatedOtro: true });

    // Only on Programación de cuidados, never on Programación de medicamentos.
    expect(document.querySelectorAll('#med-card [data-hhr-ronda-ui]')).toHaveLength(0);
    const headerBtns = ws.careCard.querySelectorAll('.MuiCardHeader-action [data-hhr-ronda-ui="card"]');
    expect(headerBtns).toHaveLength(1);

    headerBtns[0].click();

    await vi.waitFor(() => {
      const dlg = ws.getFreePlanDlg();
      expect(dlg).not.toBeNull();
      expect(dlg.obsValue()).toBe('RONDA DE ENFERMERÍA');
      expect(dlg.readSlots().length).toBeGreaterThanOrEqual(36);
    }, { timeout: 6000 });

    const dlg = ws.getFreePlanDlg();
    expect(ws.getAddCareOpened()).toBe(1);
    expect(dlg.wasListoClicked()).toBe(false);
    expect(dlg.readSlots().every(s => /^\d{2}\/\d{2}\/\d{4}$/.test(s.date) && /^\d{2}:\d{2}$/.test(s.time))).toBe(true);
    const otroLabel = [...ws.careCard.querySelectorAll('tbody tr td:nth-child(2) p')].find(p => p.textContent.trim() === 'Otro');
    expect(otroLabel?.getAttribute('data-hhr-plan-other-detail')).toBe(' (Ronda de enfermería)');
  });

  it('muestra (Ronda de enfermería) junto a Otro al recibir hhr:care-other-labels y marca la tarjeta de medicamentos (DEC-141)', () => {
    const ws = mountCarePlanWorkspace({ hasOtroAlready: true, paginatedOtro: false });

    // Programación de medicamentos gets data-hhr-plan-kind="medication"; Programación de cuidados does not.
    expect(document.getElementById('med-card').getAttribute('data-hhr-plan-kind')).toBe('medication');
    expect(ws.careCard.hasAttribute('data-hhr-plan-kind')).toBe(false);

    // Add a finalized (line-through) Otro row alongside the active Otro row.
    const finalizedRow = document.createElement('tr');
    finalizedRow.innerHTML = '<td><span><input type="checkbox" disabled></span></td><td><p style="text-decoration:line-through">Otro</p></td><td></td>';
    ws.careCard.querySelector('tbody').append(finalizedRow);

    window.dispatchEvent(new CustomEvent('hhr:care-other-labels', {
      detail: { encId: '', active: ['RONDA DE ENFERMERIA'], finalized: ['CONTROL PUPILAR'] },
    }));

    const otroParagraphs = [...ws.careCard.querySelectorAll('tbody tr td:nth-child(2) p')].filter(p => p.textContent.trim() === 'Otro');
    expect(otroParagraphs).toHaveLength(2);
    expect(otroParagraphs[0].getAttribute('data-hhr-plan-other-detail')).toBe(' (Ronda de enfermería)');
    expect(otroParagraphs[1].getAttribute('data-hhr-plan-other-detail')).toBe(' (Control pupilar)');

    // Reverting to Eloísa original removes all marks cleanly.
    carePlanView.clear();
    expect(document.querySelectorAll('[data-hhr-plan-other-detail],[data-hhr-plan-kind]')).toHaveLength(0);
  });

  it('mueve el botón junto a Planificación estándar cuando hay una fila seleccionada y lo limpia al desactivar la vista', async () => {
    const ws = mountCarePlanWorkspace({ hasOtroAlready: true, paginatedOtro: false });

    const rows = [...ws.careCard.querySelectorAll('tbody tr')];
    expect(rows.length, ws.careCard.innerHTML).toBe(2);
    const rowCheck = rows[1].querySelector('input[type="checkbox"]');
    rowCheck.click();

    // Header button is removed; a single toolbar button appears next to Planificación estándar before ⋮.
    expect(ws.careCard.querySelectorAll('[data-hhr-ronda-ui="card"]')).toHaveLength(0);
    const toolbarBtns = ws.careCard.querySelectorAll('[data-hhr-plan="tools"] [data-hhr-ronda-ui="toolbar"]');
    expect(toolbarBtns).toHaveLength(1);
    expect(toolbarBtns[0].previousElementSibling?.getAttribute('aria-label')).toBe('Planificación estándar');

    toolbarBtns[0].click();

    await vi.waitFor(() => {
      const dlg = ws.getFreePlanDlg();
      expect(dlg).not.toBeNull();
      expect(dlg.obsValue()).toBe('RONDA DE ENFERMERÍA');
      expect(dlg.readSlots().length).toBeGreaterThanOrEqual(36);
    }, { timeout: 6000 });

    expect(ws.getAddCareOpened()).toBe(0);
    expect(ws.getFreePlanDlg().wasListoClicked()).toBe(false);

    carePlanView.clear();
    expect(document.querySelectorAll('[data-hhr-ronda-ui]')).toHaveLength(0);
  });

  it('reconoce «Agregar cuidados» en JSX sin espacios, espera SWR lento en MUI 9 Select y no aborta al refrescar (DEC-146)', async () => {
    const ws = mountCarePlanWorkspace({ hasOtroAlready: false, paginatedOtro: false });
    const oldAction = document.querySelector('#summarybuttonform-action-0 button');
    const actionBtn = oldAction.cloneNode(true);
    oldAction.replaceWith(actionBtn);

    let addCareOpens = 0;
    let docMouseUpClosed = false;
    let reopenCount = 0;
    let submittedText = '';

    actionBtn.addEventListener('click', () => {
      addCareOpens += 1;
      const dlgRoot = document.createElement('div');
      dlgRoot.id = 'encounter-event-form-dialog';
      dlgRoot.className = 'MuiDialog-root MuiModal-root';
      const paper = document.createElement('div');
      paper.className = 'MuiPaper-root MuiDialog-paper custom-dialog-paper';
      paper.setAttribute('role', 'dialog');
      // Exact React JSX shape: zero whitespace between <h2>Agregar cuidados</h2> and <label>Grupo de cuidados</label>.
      paper.innerHTML = '<div class="MuiStack-root"><h2 id="form-dialog-title" class="MuiDialogTitle-root">Agregar cuidados</h2></div>' +
        '<div class="MuiDialogContent-root"><form class="MuiStack-root">' +
        '<div class="MuiFormControl-root"><label class="MuiFormLabel-root MuiInputLabel-root">Grupo de cuidados</label>' +
        '<div class="MuiInputBase-root"><div role="combobox" tabindex="0" aria-expanded="false"><em>Seleccione una opción</em></div></div></div>' +
        '<div class="MuiFormControl-root"><label class="MuiFormLabel-root MuiInputLabel-root">Buscar cuidado</label>' +
        '<div class="MuiInputBase-root"><input type="text" value=""></div></div>' +
        '<div id="care-opts"></div><div id="other-wrap"></div>' +
        '<button type="submit" disabled>Agregar</button></form></div>';
      dlgRoot.append(paper);
      document.body.append(dlgRoot);

      // Verify el.textContent indeed has no space between title and label (reproduces the real React JSX bug).
      expect(paper.textContent).toContain('Agregar cuidadosGrupo de cuidados');

      const combo = paper.querySelector('[role="combobox"]');
      const opts = paper.querySelector('#care-opts');
      const otherWrap = paper.querySelector('#other-wrap');
      const submitBtn = paper.querySelector('button[type="submit"]');
      let swrReady = false;
      let lb = null;
      let otroChecked = false;
      const syncSubmit = () => {
        const ta = otherWrap.querySelector('textarea:not([aria-hidden="true"])');
        submitBtn.disabled = !(otroChecked && ta && ta.value.trim().length > 0);
      };

      const renderOptions = () => {
        if (!lb) return;
        lb.innerHTML = '<li role="option" aria-disabled="true"><em>Seleccione una opción</em></li>' +
          (swrReady ? '<li role="option" tabindex="-1" data-value="-1">Todos los cuidados</li>' : '');
        const allOpt = lb.querySelector('[data-value="-1"]');
        allOpt?.addEventListener('click', () => {
          lb?.remove();
          lb = null;
          combo.textContent = 'Todos los cuidados';
          // Inner span around input + sibling svg inside .MuiCheckbox-root tests .MuiCheckbox-root sibling priority.
          opts.innerHTML = '<span class="MuiCheckbox-root"><span class="inner"><input type="checkbox" id="opt-otro-jsx"></span>' +
            '<svg class="MuiSvgIcon-root"></svg></span><label>Otro</label>';
          opts.querySelector('#opt-otro-jsx').addEventListener('change', ev => {
            otroChecked = ev.target.checked;
            otherWrap.innerHTML = otroChecked
              ? '<div class="MuiFormControl-root"><label class="MuiInputLabel-root">Otro *</label>' +
                '<textarea maxlength="50"></textarea><textarea aria-hidden="true" readonly tabindex="-1"></textarea></div>'
              : '';
            otherWrap.querySelector('textarea:not([aria-hidden="true"])')?.addEventListener('input', syncSubmit);
            syncSubmit();
          });
        });
      };

      const openListbox = () => {
        reopenCount += 1;
        lb?.remove();
        lb = document.createElement('ul');
        lb.setAttribute('role', 'listbox');
        document.body.append(lb);
        renderOptions();
      };

      // Mimic MUI 9 SelectInput: mousedown opens menu & registers a capture mouseup listener on document.
      combo.addEventListener('mousedown', () => {
        const onDocUp = ev => {
          if (!combo.contains(ev.target) && !lb?.contains(ev.target)) {
            docMouseUpClosed = true;
            lb?.remove();
            lb = null;
          }
        };
        document.addEventListener('mouseup', onDocUp, { capture: true, once: true });
        openListbox();
      });

      // Simulate slow Rapa Nui SWR response arriving 180 ms after the dialog opens, plus transient card refresh.
      setTimeout(() => {
        carePlanView.refresh(document.createElement('main'));
        swrReady = true;
        renderOptions();
      }, 180);

      paper.querySelector('form').addEventListener('submit', ev => {
        ev.preventDefault();
        submittedText = otherWrap.querySelector('textarea:not([aria-hidden="true"])')?.value || '';
        dlgRoot.remove();
        // Simulate delayed post-save GET /api/carePlanAssignedCare adding the new Otro row 150 ms after close.
        setTimeout(() => {
          const tbody = ws.careCard.querySelector('tbody');
          const tr = document.createElement('tr');
          tr.innerHTML = '<td><span><input type="checkbox"></span></td><td><p>Otro</p></td><td></td>';
          tr.querySelector('input[type="checkbox"]').addEventListener('change', () => {
            ws.careCard.querySelector('#care-tools')?.remove();
            const tools = document.createElement('div');
            tools.id = 'care-tools';
            tools.className = 'MuiStack-root';
            tools.innerHTML = '<div class="MuiStack-root"><h6>1 item(s) seleccionado(s)</h6>' +
              '<button type="button" class="MuiButton-root MuiButton-text">Cancelar</button></div>' +
              '<div class="MuiStack-root"><button type="button" class="MuiIconButton-root" aria-label="Planificación estándar">' +
              '<svg data-testid="AccessTimeIcon"></svg></button>' +
              `<button type="button" class="MuiIconButton-root" id="jsx-more"><svg viewBox="0 0 24 24"><path d="${MORE_VERT_PATH}"></path></svg></button></div>`;
            tools.querySelector('#jsx-more').addEventListener('click', () => {
              const menu = document.createElement('div');
              menu.className = 'MuiMenu-paper MuiPopover-paper';
              menu.innerHTML = '<ul role="menu"><li role="menuitem">Planificación libre</li></ul>';
              menu.querySelector('[role="menuitem"]').addEventListener('click', () => {
                menu.remove();
                createMui9FreePlanDialog({ initialDate: '09/12/2026', mode: 'paste' });
                carePlanView.refresh(ws.main);
              });
              document.body.append(menu);
            });
            ws.careCard.querySelector(':scope > .MuiCardContent-root').before(tools);
            carePlanView.refresh(ws.main);
          });
          tbody.append(tr);
          carePlanView.refresh(ws.main);
        }, 150);
      });
    });

    const headerBtn = ws.careCard.querySelector('.MuiCardHeader-action [data-hhr-ronda-ui="card"]');
    headerBtn.click();

    await vi.waitFor(() => {
      const freeTitle = [...document.querySelectorAll('.MuiDialog-paper .MuiDialogTitle-root')]
        .find(el => el.textContent.trim() === 'Planificación libre');
      expect(freeTitle).toBeTruthy();
      const freePaper = freeTitle.closest('.MuiDialog-paper');
      expect(freePaper.querySelector('textarea').value).toBe('RONDA DE ENFERMERÍA');
      expect(freePaper.querySelectorAll('.free-plan-row').length).toBeGreaterThanOrEqual(36);
    }, { timeout: 6000 });

    expect(addCareOpens).toBe(1);
    expect(docMouseUpClosed).toBe(false);
    expect(reopenCount).toBe(1);
    expect(submittedText).toBe('RONDA DE ENFERMERÍA');
  });

  it('usa respaldo ArrowDown y reabre el combo si la lista se cierra durante carga SWR (DEC-146)', async () => {
    const ws = mountCarePlanWorkspace({ hasOtroAlready: false, paginatedOtro: false });
    const oldAction = document.querySelector('#summarybuttonform-action-0 button');
    const actionBtn = oldAction.cloneNode(true);
    oldAction.replaceWith(actionBtn);

    let keyOpens = 0;
    let submitted = false;
    actionBtn.addEventListener('click', () => {
      const dlgRoot = document.createElement('div');
      dlgRoot.className = 'MuiDialog-root';
      const paper = document.createElement('div');
      paper.className = 'MuiDialog-paper';
      paper.setAttribute('role', 'dialog');
      paper.innerHTML = '<h2 id="form-dialog-title">Agregar cuidados</h2><form>' +
        '<div class="MuiFormControl-root"><label>Grupo de cuidados</label><div role="combobox" tabindex="0">Seleccione una opción</div></div>' +
        '<div id="opts-k"></div><div id="other-k"></div><button type="submit" disabled>Agregar</button></form>';
      dlgRoot.append(paper);
      document.body.append(dlgRoot);

      const combo = paper.querySelector('[role="combobox"]');
      const opts = paper.querySelector('#opts-k');
      const otherWrap = paper.querySelector('#other-k');
      const submitBtn = paper.querySelector('button[type="submit"]');
      let ready = false;
      setTimeout(() => { ready = true; }, 220);

      // Only opens on ArrowDown (ignores mousedown) and closes once before SWR finishes to test retry.
      combo.addEventListener('keydown', ev => {
        if (ev.key !== 'ArrowDown') return;
        keyOpens += 1;
        const lb = document.createElement('ul');
        lb.setAttribute('role', 'listbox');
        lb.innerHTML = ready
          ? '<li role="option" tabindex="-1">Todos los cuidados</li>'
          : '<li role="option" aria-disabled="true">Seleccione una opción</li>';
        if (!ready) setTimeout(() => lb.remove(), 80);
        lb.querySelector('[tabindex]')?.addEventListener('click', () => {
          lb.remove();
          opts.innerHTML = '<span class="MuiCheckbox-root"><input type="checkbox"></span><label>Otro</label>';
          opts.querySelector('input').addEventListener('change', () => {
            otherWrap.innerHTML = '<div class="MuiFormControl-root"><label>Otro</label><textarea></textarea></div>';
            otherWrap.querySelector('textarea').addEventListener('input', e => { submitBtn.disabled = !e.target.value.trim(); });
          });
        });
        document.body.append(lb);
      });

      paper.querySelector('form').addEventListener('submit', ev => {
        ev.preventDefault();
        submitted = true;
        dlgRoot.remove();
        const tr = document.createElement('tr');
        tr.innerHTML = '<td><span><input type="checkbox"></span></td><td><p>Otro</p></td><td></td>';
        tr.querySelector('input').addEventListener('change', () => {
          const tools = document.createElement('div');
          tools.className = 'MuiStack-root';
          tools.innerHTML = '<div class="MuiStack-root"><h6>1 item(s) seleccionado(s)</h6>' +
            '<button type="button" class="MuiButton-root MuiButton-text">Cancelar</button></div>' +
            `<div class="MuiStack-root"><button type="button" class="MuiIconButton-root" id="k-more"><svg viewBox="0 0 24 24"><path d="${MORE_VERT_PATH}"></path></svg></button></div>`;
          tools.querySelector('#k-more').addEventListener('click', () => {
            const menu = document.createElement('div');
            menu.className = 'MuiMenu-paper';
            menu.innerHTML = '<ul role="menu"><li role="menuitem">Planificación libre</li></ul>';
            menu.querySelector('[role="menuitem"]').addEventListener('click', () => {
              menu.remove();
              createMui9FreePlanDialog({ initialDate: '09/12/2026', mode: 'paste' });
              carePlanView.refresh(ws.main);
            });
            document.body.append(menu);
          });
          ws.careCard.querySelector(':scope > .MuiCardContent-root').before(tools);
          carePlanView.refresh(ws.main);
        });
        ws.careCard.querySelector('tbody').append(tr);
        carePlanView.refresh(ws.main);
      });
    });

    ws.careCard.querySelector('.MuiCardHeader-action [data-hhr-ronda-ui="card"]').click();

    await vi.waitFor(() => {
      expect(submitted).toBe(true);
      expect(keyOpens).toBeGreaterThanOrEqual(2);
      expect([...document.querySelectorAll('.MuiDialog-paper .MuiDialogTitle-root')].some(el => el.textContent.trim() === 'Planificación libre')).toBe(true);
    }, { timeout: 6000 });
  });
});
