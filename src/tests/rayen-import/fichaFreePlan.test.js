// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/ficha/hhr-ficha-free-plan-presets.js';
import '../../../extension/ficha/hhr-ficha-free-plan-bar.js';
import '../../../extension/ficha/hhr-ficha-free-plan.js';
import '../../../extension/ficha/hhr-ficha-care-plan.js';

const {
  DEFAULT_PRESET,
  parseDateValue,
  parseTimeToken,
  parseTimesList,
  formatTime,
  buildSchedule,
  isFreePlanDialog,
  inspectDialog,
  fillFreePlanDialog,
  clearAll,
} = globalThis.HhrFichaFreePlan;

const planCardHtml = () => `<main><div class="MuiStack-root" id="view"><div class="MuiCard-root">
  <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Programación de cuidados</span></div>
  <div class="MuiCardContent-root"><div class="MuiTableContainer-root"><table>
    <thead><tr><th><p>Indicación</p><button>Ir a Hoy</button></th><th></th></tr></thead>
    <tbody><tr><td><p>Ronda</p></td><td></td></tr></tbody>
    <tfoot><tr><td></td></tr></tfoot>
  </table></div></div>
</div></div></main>`;

function createFreePlanDialog({
  initialDate = '09/12/2026',
  timeMode = '24h',
  maxRows = 100,
  readOnlyTime = false,
  spinbuttons = false,
} = {}) {
  const root = document.createElement('div');
  root.className = 'MuiDialog-root';
  const paper = document.createElement('div');
  paper.className = 'MuiDialog-paper';
  paper.setAttribute('role', 'dialog');

  const title = document.createElement('h2');
  title.className = 'MuiDialogTitle-root';
  title.textContent = 'Planificación libre';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'MuiIconButton-root';
  closeBtn.setAttribute('aria-label', 'Cerrar');

  const content = document.createElement('div');
  content.className = 'MuiDialogContent-root';

  const form = document.createElement('form');
  form.addEventListener('submit', event => event.preventDefault());

  const rowsHost = document.createElement('div');
  rowsHost.className = 'free-plan-rows';

  let listSubmitted = false;

  const validateTimeForMode = (value, mode) => {
    if (!value) return false;
    if (mode === '12h-es') return /^\d{2}:\d{2}\s+[ap]\.\s*m\.$/i.test(value.trim());
    if (mode === '12h-upper') return /^\d{2}:\d{2}\s+(?:AM|PM)$/.test(value.trim());
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
  };

  const makeRow = (dateVal = '') => {
    const row = document.createElement('div');
    row.className = 'MuiStack-root free-plan-row';

    const dateCtrl = document.createElement('div');
    dateCtrl.className = 'MuiFormControl-root MuiTextField-root';
    if (spinbuttons) {
      dateCtrl.innerHTML = `<label class="MuiInputLabel-root">Fecha</label>
        <div class="MuiInputBase-root" role="group">
          <span role="spinbutton" contenteditable="true" aria-label="Día">${dateVal ? dateVal.slice(0, 2) : 'DD'}</span>/
          <span role="spinbutton" contenteditable="true" aria-label="Mes">${dateVal ? dateVal.slice(3, 5) : 'MM'}</span>/
          <span role="spinbutton" contenteditable="true" aria-label="Año">${dateVal ? dateVal.slice(6, 10) : 'YYYY'}</span>
        </div>`;
    } else {
      dateCtrl.innerHTML = `<label class="MuiInputLabel-root">Fecha</label>
        <div class="MuiInputBase-root MuiOutlinedInput-root">
          <input type="text" placeholder="DD/MM/YYYY" value="${dateVal}">
          <div class="MuiInputAdornment-root"><button type="button" aria-label="Elegir fecha">
            <svg data-testid="CalendarIcon"></svg></button></div>
        </div>`;
    }

    const timeCtrl = document.createElement('div');
    timeCtrl.className = 'MuiFormControl-root MuiTextField-root';
    if (spinbuttons) {
      timeCtrl.innerHTML = `<label class="MuiInputLabel-root">Hora</label>
        <div class="MuiInputBase-root" role="group">
          <span role="spinbutton" contenteditable="true" aria-label="Hora">hh</span>:
          <span role="spinbutton" contenteditable="true" aria-label="Minuto">mm</span>
          ${timeMode === '12h-es' ? '<span role="spinbutton" contenteditable="true" aria-label="Meridiem">aa</span>' : ''}
        </div>`;
    } else {
      const placeholder = timeMode === '12h-es' ? 'hh:mm a. m.' : (timeMode === '12h-upper' ? 'hh:mm aa' : 'HH:mm');
      timeCtrl.innerHTML = `<label class="MuiInputLabel-root">Hora</label>
        <div class="MuiInputBase-root MuiOutlinedInput-root">
          <input type="text" placeholder="${placeholder}" value=""${readOnlyTime ? ' readonly' : ''}>
          <div class="MuiInputAdornment-root"><button type="button" aria-label="Elegir hora">
            <svg data-testid="AccessTimeIcon"></svg></button></div>
        </div>`;
      const input = timeCtrl.querySelector('input');
      input.addEventListener('input', () => {
        const ok = validateTimeForMode(input.value, timeMode);
        timeCtrl.classList.toggle('Mui-error', Boolean(input.value) && !ok);
        updateSubmitState();
      });
      if (readOnlyTime) {
        const clockBtn = timeCtrl.querySelector('.MuiInputAdornment-root button');
        clockBtn.addEventListener('click', () => {
          document.querySelectorAll('.mock-time-popper').forEach(el => el.remove());
          const popper = document.createElement('div');
          popper.className = 'MuiPopover-paper mock-time-popper';
          const clock = document.createElement('div');
          clock.className = 'MuiMultiSectionDigitalClock-root';
          const hoursUl = document.createElement('ul');
          hoursUl.setAttribute('role', 'listbox');
          let chosenH = '00', chosenM = '00';
          for (let h = 0; h < 24; h += 1) {
            const li = document.createElement('li');
            li.setAttribute('role', 'option');
            li.textContent = String(h).padStart(2, '0');
            li.addEventListener('click', () => { chosenH = li.textContent; });
            hoursUl.append(li);
          }
          const minsUl = document.createElement('ul');
          minsUl.setAttribute('role', 'listbox');
          for (const m of ['00', '15', '30', '45']) {
            const li = document.createElement('li');
            li.setAttribute('role', 'option');
            li.textContent = m;
            li.addEventListener('click', () => { chosenM = li.textContent; });
            minsUl.append(li);
          }
          const okBtn = document.createElement('button');
          okBtn.type = 'button';
          okBtn.textContent = 'OK';
          okBtn.addEventListener('click', () => {
            input.value = `${chosenH}:${chosenM}`;
            popper.remove();
            updateSubmitState();
          });
          clock.append(hoursUl, minsUl, okBtn);
          popper.append(clock);
          document.body.append(popper);
        });
      }
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'MuiIconButton-root';
    removeBtn.innerHTML = '<svg data-testid="RemoveCircleIcon"></svg>';
    removeBtn.addEventListener('click', () => {
      if (rowsHost.children.length > 1) {
        row.remove();
        syncRowButtons();
        updateSubmitState();
      }
    });

    row.append(dateCtrl, timeCtrl, removeBtn);
    return row;
  };

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'MuiButton-root MuiButton-text';
  addBtn.textContent = 'AGREGAR PROGRAMACIÓN';

  const obsCtrl = document.createElement('div');
  obsCtrl.className = 'MuiFormControl-root MuiTextField-root';
  obsCtrl.innerHTML = `<label class="MuiInputLabel-root">Observación</label>
    <div class="MuiInputBase-root MuiOutlinedInput-root"><input type="text" maxlength="200" value=""></div>
    <p class="MuiFormHelperText-root">0 / 200</p>`;

  const submitBox = document.createElement('div');
  submitBox.className = 'MuiBox-root';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'submit';
  doneBtn.className = 'MuiButton-root MuiButton-contained';
  doneBtn.textContent = 'Listo';
  doneBtn.disabled = true;
  doneBtn.addEventListener('click', () => { listSubmitted = true; });
  submitBox.append(doneBtn);

  const syncRowButtons = () => {
    const rows = [...rowsHost.children];
    for (const row of rows) {
      const btn = row.querySelector('button.MuiIconButton-root');
      if (btn) btn.disabled = rows.length <= 1;
    }
    addBtn.disabled = rows.length >= maxRows;
  };

  const updateSubmitState = () => {
    const rows = [...rowsHost.children];
    const valid = rows.length > 0 && rows.every(row => {
      const inputs = row.querySelectorAll('input');
      if (inputs.length < 2) return true;
      return Boolean(inputs[0].value.trim()) && validateTimeForMode(inputs[1].value, timeMode);
    });
    doneBtn.disabled = !valid;
  };

  addBtn.addEventListener('click', () => {
    if (rowsHost.children.length >= maxRows) return;
    rowsHost.append(makeRow(''));
    syncRowButtons();
    updateSubmitState();
  });

  rowsHost.append(makeRow(initialDate));
  syncRowButtons();

  form.append(rowsHost, addBtn, obsCtrl, submitBox);
  content.append(form);
  paper.append(title, closeBtn, content);
  root.append(paper);
  document.body.append(root);

  return {
    root,
    paper,
    doneBtn,
    wasSubmitted: () => listSubmitted,
    readValues: () => [...rowsHost.children].map(row => {
      const inputs = row.querySelectorAll('input');
      if (inputs.length >= 2) return [inputs[0].value, inputs[1].value];
      const spins = [...row.querySelectorAll('[role="spinbutton"]')].map(el => el.textContent.trim());
      return [spins.slice(0, 3).join('/'), spins.slice(3).join(':')];
    }),
    readObservation: () => obsCtrl.querySelector('input').value,
  };
}

let carePlan;
beforeEach(() => {
  document.body.innerHTML = '';
  carePlan = globalThis.HhrFichaCarePlan.create();
});
afterEach(() => {
  carePlan?.clear();
  clearAll();
  document.body.innerHTML = '';
});

describe('Planificación libre — generación de horarios y llenado rápido (DEC-134)', () => {
  it('interpreta horarios 24 h y 12 h (am/pm, a. m./p. m.) y reporta tokens inválidos', () => {
    expect(parseTimeToken('10:00')?.hhmm).toBe('10:00');
    expect(parseTimeToken('17:00')?.hhmm).toBe('17:00');
    expect(parseTimeToken('1:00 am')?.hhmm).toBe('01:00');
    expect(parseTimeToken('3:00 am')?.hhmm).toBe('03:00');
    expect(parseTimeToken('05:00 p. m.')?.hhmm).toBe('17:00');
    expect(parseTimeToken('12:00 am')?.hhmm).toBe('00:00');
    expect(parseTimeToken('12:00 pm')?.hhmm).toBe('12:00');
    expect(parseTimeToken('hh:mm aa')).toBeNull();
    expect(parseTimeToken('25:00')).toBeNull();

    const parsed = parseTimesList('10:00, 17:00, 1:00 am, 3:00 am');
    expect(parsed.invalid).toEqual([]);
    expect(parsed.times.map(t => t.hhmm)).toEqual(['10:00', '17:00', '01:00', '03:00']);

    const withBad = parseTimesList('10:00, xx:yy, 17:00');
    expect(withBad.times.map(t => t.hhmm)).toEqual(['10:00', '17:00']);
    expect(withBad.invalid).toEqual(['xx:yy']);

    expect(formatTime(parseTimeToken('17:00'), '12h-es')).toBe('05:00 p. m.');
    expect(formatTime(parseTimeToken('01:00'), '12h-es')).toBe('01:00 a. m.');
  });

  it('genera 10 días con ciclo día→madrugada (10:00, 17:00, 01:00, 03:00) y omite horas pasadas hoy', () => {
    const morning = buildSchedule({
      startDate: '09/12/2026',
      days: 10,
      times: DEFAULT_PRESET.times,
      skipPast: true,
      now: { date: '2026-12-09', time: '08:00', key: '2026-12-09 08:00' },
    });
    expect(morning.slots).toHaveLength(40);
    expect(morning.skippedPast).toBe(0);
    expect(morning.slots.slice(0, 4).map(s => `${s.dmy} ${s.hhmm}`)).toEqual([
      '09/12/2026 10:00',
      '09/12/2026 17:00',
      '10/12/2026 01:00',
      '10/12/2026 03:00',
    ]);
    expect(morning.slots.slice(-4).map(s => `${s.dmy} ${s.hhmm}`)).toEqual([
      '18/12/2026 10:00',
      '18/12/2026 17:00',
      '19/12/2026 01:00',
      '19/12/2026 03:00',
    ]);

    const midday = buildSchedule({
      startDate: '09/12/2026',
      days: 10,
      times: DEFAULT_PRESET.times,
      skipPast: true,
      now: { date: '2026-12-09', time: '12:40', key: '2026-12-09 12:40' },
    });
    expect(midday.skippedPast).toBe(1);
    expect(midday.slots).toHaveLength(39);
    expect(`${midday.slots[0].dmy} ${midday.slots[0].hhmm}`).toBe('09/12/2026 17:00');

    const keepPast = buildSchedule({
      startDate: '09/12/2026',
      days: 10,
      times: DEFAULT_PRESET.times,
      skipPast: false,
      now: { date: '2026-12-09', time: '12:40', key: '2026-12-09 12:40' },
    });
    expect(keepPast.slots).toHaveLength(40);
    expect(keepPast.skippedPast).toBe(0);

    // Cruce de año calendario y horarios ascendentes sin cruce de medianoche.
    const yearRollover = buildSchedule({
      startDate: parseDateValue('28/12/2026'),
      days: 5,
      times: ['08:00', '14:00', '20:00'],
      skipPast: false,
    });
    expect(yearRollover.slots).toHaveLength(15);
    expect(yearRollover.slots.at(-1)?.dmy).toBe('01/01/2027');
  });

  it('rellena 10 días (40 filas) en el diálogo Planificación libre 24 h sin pulsar Listo', async () => {
    const dlg = createFreePlanDialog({ initialDate: '09/12/2026', timeMode: '24h' });
    expect(isFreePlanDialog(dlg.paper)).toBe(true);
    expect(inspectDialog(dlg.paper).rows).toHaveLength(1);

    const result = await fillFreePlanDialog(dlg.paper, {
      days: 10,
      times: DEFAULT_PRESET.times,
      observation: DEFAULT_PRESET.observation,
      skipPast: true,
      now: { date: '2026-12-09', time: '08:30', key: '2026-12-09 08:30' },
    });

    expect(result.ok).toBe(true);
    expect(result.filled).toBe(40);
    expect(result.observationOk).toBe(true);
    const values = dlg.readValues();
    expect(values).toHaveLength(40);
    expect(values.slice(0, 4)).toEqual([
      ['09/12/2026', '10:00'],
      ['09/12/2026', '17:00'],
      ['10/12/2026', '01:00'],
      ['10/12/2026', '03:00'],
    ]);
    expect(values.at(-1)).toEqual(['19/12/2026', '03:00']);
    expect(dlg.readObservation()).toBe('RONDA DE ENFERMERÍA');
    expect(dlg.doneBtn.disabled).toBe(false);
    expect(dlg.wasSubmitted()).toBe(false);
  });

  it('negocia automáticamente formato 12 h (a. m. / p. m.) cuando Eloísa rechaza 24 h', async () => {
    const dlg = createFreePlanDialog({ initialDate: '09/12/2026', timeMode: '12h-es' });
    const result = await fillFreePlanDialog(dlg.paper, {
      days: 2,
      times: ['10:00', '17:00', '01:00', '03:00'],
      observation: 'RONDA DE ENFERMERÍA',
      skipPast: false,
      now: { date: '2026-12-09', time: '08:30', key: '2026-12-09 08:30' },
    });

    expect(result.ok).toBe(true);
    expect(result.filled).toBe(8);
    expect(dlg.readValues().slice(0, 4)).toEqual([
      ['09/12/2026', '10:00 a. m.'],
      ['09/12/2026', '05:00 p. m.'],
      ['10/12/2026', '01:00 a. m.'],
      ['10/12/2026', '03:00 a. m.'],
    ]);
    expect(dlg.doneBtn.disabled).toBe(false);
  });

  it('soporta secciones accesibles spinbutton y respaldo por reloj emergente en inputs readOnly', async () => {
    const fixedNow = { date: '2026-12-09', time: '08:30', key: '2026-12-09 08:30' };
    const spinDlg = createFreePlanDialog({ initialDate: '09/12/2026', spinbuttons: true });
    const spinResult = await fillFreePlanDialog(spinDlg.paper, {
      days: 1,
      times: ['10:00', '17:00'],
      observation: 'RONDA DE ENFERMERÍA',
      skipPast: false,
      now: fixedNow,
    });
    expect(spinResult.ok).toBe(true);
    expect(spinDlg.readValues()).toEqual([
      ['09/12/2026', '10:00'],
      ['09/12/2026', '17:00'],
    ]);
    spinDlg.root.remove();

    const roDlg = createFreePlanDialog({ initialDate: '09/12/2026', readOnlyTime: true });
    const roResult = await fillFreePlanDialog(roDlg.paper, {
      days: 1,
      times: ['10:00', '17:00'],
      observation: 'RONDA DE ENFERMERÍA',
      skipPast: false,
      now: fixedNow,
    });
    expect(roResult.ok).toBe(true);
    expect(roDlg.readValues()).toEqual([
      ['09/12/2026', '10:00'],
      ['09/12/2026', '17:00'],
    ]);
  });

  it('recorta filas sobrantes, respeta límite de Eloísa y permite cancelar sin fallar', async () => {
    const dlg = createFreePlanDialog({ initialDate: '09/12/2026', maxRows: 5 });
    const capped = await fillFreePlanDialog(dlg.paper, {
      days: 2,
      times: ['10:00', '17:00', '01:00', '03:00'],
      observation: 'RONDA DE ENFERMERÍA',
      skipPast: false,
    });
    expect(capped.ok).toBe(false);
    expect(capped.reason).toBe('row-cap');
    expect(capped.cappedAt).toBe(5);
    expect(capped.filled).toBe(5);

    const trimmed = await fillFreePlanDialog(dlg.paper, {
      days: 1,
      times: ['10:00', '17:00'],
      observation: 'RONDA DE ENFERMERÍA',
      skipPast: false,
    });
    expect(trimmed.ok).toBe(true);
    expect(dlg.readValues()).toHaveLength(2);

    const controller = { aborted: true };
    const cancelled = await fillFreePlanDialog(dlg.paper, {
      days: 2,
      times: ['10:00', '17:00'],
      skipPast: false,
      signal: controller,
    });
    expect(cancelled.ok).toBe(false);
    expect(cancelled.reason).toBe('cancelled');
  });

  it('se monta solo en Planificación libre desde HhrFichaCarePlan, sin mutar en refrescos repetidos y limpiando en Eloísa original', async () => {
    document.body.innerHTML = planCardHtml();
    const main = document.querySelector('main');
    const freeDlg = createFreePlanDialog({ initialDate: '09/12/2026' });

    // Otro diálogo del Plan (Planificación estandar) NO debe recibir la barra.
    const stdRoot = document.createElement('div');
    stdRoot.className = 'MuiDialog-root';
    stdRoot.innerHTML = `<div class="MuiDialog-paper" id="std-dlg">
      <h2 class="MuiDialogTitle-root">Planificación estandar</h2>
      <div class="MuiDialogContent-root"><form><div class="MuiFormControl-root">
        <label class="MuiInputLabel-root">Periodicidad</label><input type="text">
      </div></form></div></div>`;
    document.body.append(stdRoot);

    carePlan.refresh(main);
    expect(freeDlg.paper.querySelector('[data-hhr-free-plan-ui]')).not.toBeNull();
    expect(document.querySelector('#std-dlg [data-hhr-free-plan-ui]')).toBeNull();
    // La barra va fuera del <form> nativo.
    expect(freeDlg.paper.querySelector('form [data-hhr-free-plan-ui]')).toBeNull();

    // Segundo refresh sin cambios no genera mutaciones.
    const mutations = [];
    const observer = new MutationObserver(list => mutations.push(...list));
    observer.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true });
    carePlan.refresh(main);
    await Promise.resolve();
    observer.disconnect();
    expect(mutations).toHaveLength(0);

    // Al hacer clic en «Personalizar» y «Aplicar», rellena con los valores ingresados.
    freeDlg.paper.querySelector('[data-hhr-free-plan-action="toggle-custom"]').click();
    freeDlg.paper.querySelector('[data-hhr-free-plan-input="days"]').value = '2';
    freeDlg.paper.querySelector('[data-hhr-free-plan-input="times"]').value = '10:00, 17:00, 1:00 am, 3:00 am';
    freeDlg.paper.querySelector('[data-hhr-free-plan-input="skip-past"]').checked = false;
    freeDlg.paper.querySelector('[data-hhr-free-plan-input="observation"]').value = 'RONDA DE ENFERMERÍA';
    freeDlg.paper.querySelector('[data-hhr-free-plan-action="apply"]').click();

    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const txt = freeDlg.paper.querySelector('.hhr-free-plan-status')?.textContent || '';
      if (txt.includes('8 horarios cargados')) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    expect(freeDlg.readValues()).toHaveLength(8);
    expect(freeDlg.readObservation()).toBe('RONDA DE ENFERMERÍA');
    expect(freeDlg.paper.querySelector('.hhr-free-plan-status')?.textContent).toContain('8 horarios cargados');

    // Al apagar la vista (Eloísa original), retira por completo la barra.
    carePlan.clear();
    expect(document.querySelector('[data-hhr-free-plan-ui]')).toBeNull();
  });
});
