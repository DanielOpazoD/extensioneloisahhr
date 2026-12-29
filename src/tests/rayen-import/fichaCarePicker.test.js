// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/ficha/hhr-ficha-care-picker.js';

const picker = () => globalThis.HhrFichaCarePicker;

function createAddCareDialog({ preload = false, names = [], slowSwrMs = 0 } = {}) {
  const dlgRoot = document.createElement('div');
  dlgRoot.className = 'MuiDialog-root MuiModal-root';
  const paper = document.createElement('div');
  paper.className = 'MuiPaper-root MuiDialog-paper';
  paper.setAttribute('role', 'dialog');
  paper.innerHTML =
    '<div class="MuiStack-root"><h2 id="form-dialog-title" class="MuiDialogTitle-root">Agregar cuidados</h2></div>' +
    '<div class="MuiDialogContent-root"><form class="MuiStack-root">' +
    '<div class="MuiFormControl-root"><label class="MuiFormLabel-root MuiInputLabel-root">Grupo de cuidados</label>' +
    `<div class="MuiInputBase-root"><div role="combobox" tabindex="0">${preload ? 'Todos los cuidados' : '<em>Seleccione una opción</em>'}</div></div></div>` +
    '<div class="MuiFormControl-root"><label class="MuiFormLabel-root MuiInputLabel-root">Buscar cuidado</label>' +
    '<div class="MuiInputBase-root"><input type="text" value=""></div></div>' +
    '<div id="care-opts"></div><div id="other-wrap"></div>' +
    '<button type="submit">Agregar</button></form></div>';
  dlgRoot.append(paper);
  document.body.append(dlgRoot);

  const combo = paper.querySelector('[role="combobox"]');
  const search = paper.querySelector('input[type="text"]');
  const opts = paper.querySelector('#care-opts');
  const otherWrap = paper.querySelector('#other-wrap');

  const mountCheckboxes = list => {
    opts.innerHTML = '';
    for (const name of list) {
      const wrap = document.createElement('div');
      wrap.className = 'care-item-row';
      wrap.innerHTML =
        `<label class="MuiFormControlLabel-root">` +
        `<span class="MuiCheckbox-root"><input type="checkbox"></span>` +
        `<span class="MuiTypography-root">${name}</span></label>`;
      if (name === 'Otro') {
        wrap.querySelector('input').addEventListener('change', ev => {
          otherWrap.innerHTML = ev.target.checked
            ? '<div class="MuiFormControl-root"><label class="MuiInputLabel-root">Otro *</label>' +
              '<textarea maxlength="50"></textarea></div>'
            : '';
        });
      }
      opts.append(wrap);
    }
  };

  if (preload) mountCheckboxes(names);

  let lb = null;
  let swrReady = slowSwrMs === 0;
  let listboxOpens = 0;

  const renderOptions = () => {
    if (!lb) return;
    lb.innerHTML = '<li role="option" aria-disabled="true"><em>Seleccione una opción</em></li>' +
      (swrReady ? '<li role="option" tabindex="-1" data-value="-1">Todos los cuidados</li>' : '');
    lb.querySelector('[data-value="-1"]')?.addEventListener('click', () => {
      lb?.remove();
      lb = null;
      combo.textContent = 'Todos los cuidados';
      mountCheckboxes(names);
    });
  };

  combo.addEventListener('mousedown', () => {
    listboxOpens += 1;
    lb?.remove();
    lb = document.createElement('ul');
    lb.setAttribute('role', 'listbox');
    document.body.append(lb);
    renderOptions();
  });

  if (slowSwrMs > 0) {
    setTimeout(() => {
      swrReady = true;
      renderOptions();
    }, slowSwrMs);
  }

  const visibleNames = () => [...opts.querySelectorAll('.care-item-row')]
    .filter(row => !row.hasAttribute('data-hhr-care-hidden'))
    .map(row => row.textContent.trim());

  return { dlgRoot, paper, combo, search, opts, otherWrap, visibleNames, getListboxOpens: () => listboxOpens };
}

const SAMPLE_CATALOG = [
  'Cambio Ropa de Cama',
  'Verificar Brazalete',
  'Revisión Unidad De Paciente Revisión Brazalete',
  'Revisar cama en nivel más bajo',
  'Revisar Barandas En Alto/Cerradas',
  'Aseo matinal',
  'Revisar cama frenada',
  'Frenado Cama',
  'Revisar cama frenada', // duplicate #189
  'Aseo Bucal',
  'Aseo bucal', // duplicate #182
  'Lubricación Piel',
  'Hidratación de la piel', // duplicate #172
  'Cuidados vía venosa',
  'Cuidado de Sonda FOLEY',
  'Control obstétrico',
  'Monitorización cardiofetal',
  'Asistencia en la alimentación',
  'Asistencia en la alimentación', // duplicate #187
  'Hemoglucotest',
  'Otro',
];

beforeEach(() => {
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 40, height: 24 }]);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { cb(0); return 1; });
});

afterEach(() => {
  picker().setAutomated(false);
  picker().clear();
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  vi.restoreAllMocks();
});

describe('Selector categorizado de cuidados en «Agregar cuidados» (DEC-150)', () => {
  it('clasifica correctamente cuidados clínicos en las 7 categorías y «Otro»', () => {
    const { classifyCare } = picker();
    expect(classifyCare('Aseo Bucal')).toBe('higiene');
    expect(classifyCare('Verificar Brazalete')).toBe('seguridad');
    expect(classifyCare('Lubricación Piel')).toBe('piel');
    expect(classifyCare('Hemoglucotest')).toBe('signos');
    expect(classifyCare('Cuidado de Sonda FOLEY')).toBe('dispositivos');
    expect(classifyCare('Cuidados Sonda Alimentación Cambio Fijación')).toBe('dispositivos');
    expect(classifyCare('Asistencia en la alimentación')).toBe('alimentacion');
    expect(classifyCare('Control obstétrico')).toBe('obstetricia');
    expect(classifyCare('Otro')).toBe('otro');
  });

  it('auto-carga «Todos los cuidados» al abrir, filtra «Más frecuentes» sin duplicados y mantiene búsqueda global', async () => {
    const dlg = createAddCareDialog({ preload: false, names: SAMPLE_CATALOG, slowSwrMs: 120 });

    expect(picker().syncDialog(dlg.paper)).toBe(true);
    expect(dlg.paper.querySelector('[data-hhr-care-picker-status]')?.textContent).toBe('Cargando cuidados…');

    await vi.waitFor(() => {
      expect(dlg.combo.textContent).toBe('Todos los cuidados');
      expect(dlg.visibleNames().length).toBeGreaterThan(0);
    }, { timeout: 3000 });

    expect(dlg.getListboxOpens()).toBe(1);

    // Default tab is «Más frecuentes»: shows canonical top items + Otro, suppresses duplicates and rare items.
    const visibleFreq = dlg.visibleNames();
    expect(visibleFreq).toContain('Cambio Ropa de Cama');
    expect(visibleFreq).toContain('Verificar Brazalete');
    expect(visibleFreq).toContain('Aseo Bucal');
    expect(visibleFreq).toContain('Revisar cama frenada');
    expect(visibleFreq).toContain('Otro');
    expect(visibleFreq.filter(n => n === 'Revisar cama frenada')).toHaveLength(1);
    expect(visibleFreq).not.toContain('Aseo bucal');
    expect(visibleFreq).not.toContain('Frenado Cama');
    expect(visibleFreq).not.toContain('Revisión Unidad De Paciente Revisión Brazalete');
    expect(visibleFreq).not.toContain('Hidratación de la piel');
    expect(visibleFreq).not.toContain('Control obstétrico');

    // Switching to Obstetricia shows obstetric cares cleanly.
    dlg.paper.querySelector('[data-hhr-care-cat="obstetricia"]').click();
    expect(dlg.visibleNames()).toEqual(['Control obstétrico', 'Monitorización cardiofetal']);

    // Switching to Todos exposes the full catalog including duplicates.
    dlg.paper.querySelector('[data-hhr-care-cat="todos"]').click();
    expect(dlg.visibleNames()).toHaveLength(SAMPLE_CATALOG.length);

    // Back to Seguridad y caídas: hides non-safety and duplicates; typing in search unlocks ALL items.
    dlg.paper.querySelector('[data-hhr-care-cat="seguridad"]').click();
    expect(dlg.visibleNames()).not.toContain('Frenado Cama');
    expect(dlg.visibleNames()).not.toContain('Control obstétrico');

    dlg.search.value = 'frenado';
    dlg.search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(dlg.visibleNames()).toHaveLength(SAMPLE_CATALOG.length);
    expect(dlg.paper.querySelector('[data-hhr-care-picker-status]')?.textContent).toContain('Buscando en todos');

    // Clearing search restores active category filtering.
    dlg.search.value = '';
    dlg.search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(dlg.visibleNames()).not.toContain('Frenado Cama');
  });

  it('ofrece acceso rápido «+ Otro», contador de seleccionados entre categorías y revierte limpio al desactivar', async () => {
    const dlg = createAddCareDialog({ preload: true, names: SAMPLE_CATALOG });
    picker().syncDialog(dlg.paper);

    // Check one care in Más frecuentes and one in Obstetricia.
    const rows = [...dlg.opts.querySelectorAll('.care-item-row')];
    rows.find(r => r.textContent.trim() === 'Aseo Bucal').querySelector('input').click();
    dlg.paper.querySelector('[data-hhr-care-cat="obstetricia"]').click();
    rows.find(r => r.textContent.trim() === 'Control obstétrico').querySelector('input').click();

    const selectedPill = dlg.paper.querySelector('[data-hhr-care-picker-selected]');
    expect(selectedPill.hidden).toBe(false);
    expect(selectedPill.textContent).toBe('2 seleccionados');

    // Clicking selected pill filters to the 2 selected cares across categories.
    selectedPill.click();
    expect(dlg.visibleNames()).toEqual(['Aseo Bucal', 'Control obstétrico']);

    // Clicking «+ Otro (texto libre)» checks Otro and focuses its textarea.
    const otroBtn = dlg.paper.querySelector('[data-hhr-care-picker-otro]');
    otroBtn.click();
    await vi.waitFor(() => {
      const ta = dlg.otherWrap.querySelector('textarea');
      expect(ta).not.toBeNull();
      expect(document.activeElement).toBe(ta);
    });
    expect(otroBtn.getAttribute('aria-pressed')).toBe('true');

    // Automated mode (1-click Ronda) removes hidden marks and stands aside.
    picker().setAutomated(true);
    expect(dlg.paper.querySelectorAll('[data-hhr-care-hidden]')).toHaveLength(0);
    picker().setAutomated(false);

    // Reverting to Eloísa original removes bar and all hidden marks cleanly.
    picker().syncDialog(dlg.paper);
    expect(dlg.paper.querySelector('[data-hhr-care-picker-ui]')).not.toBeNull();
    picker().clear();
    expect(dlg.paper.querySelector('[data-hhr-care-picker-ui]')).toBeNull();
    expect(dlg.paper.querySelectorAll('[data-hhr-care-hidden]')).toHaveLength(0);
  });

  it('reintenta autoSelectAllCares cuando el combobox pasa de deshabilitado a habilitado (DEC-191)', async () => {
    const dlg = createAddCareDialog({ preload: false, names: SAMPLE_CATALOG });
    dlg.combo.setAttribute('aria-disabled', 'true');
    picker().syncDialog(dlg.paper);
    expect(dlg.getListboxOpens()).toBe(0);

    dlg.combo.removeAttribute('aria-disabled');
    picker().syncDialog(dlg.paper);
    await vi.waitFor(() => {
      expect(dlg.combo.textContent).toBe('Todos los cuidados');
      expect(dlg.visibleNames().length).toBeGreaterThan(0);
    }, { timeout: 3000 });
  });
});
