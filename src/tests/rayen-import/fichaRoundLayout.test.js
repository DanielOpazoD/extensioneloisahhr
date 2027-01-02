// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-round-map.js';
import '../../../extension/ficha/hhr-ficha-loading-dom.js';
import '../../../extension/ficha/hhr-ficha-round-layout.js';

const slot = (id, content) => '<div class="MuiGrid-item MuiGrid-grid-xs-12"><section id="'+id+'">'+content+'</section></div>';
const layout = globalThis.HhrFichaRoundLayout.create();
afterEach(() => { layout.clear(); document.body.replaceChildren(); });

it('recognises the adjacent branches within the medical summary and restores the native controls in place', () => {
  const date = slot('estimatedDischargeSection','<div id="estimatedDischarge"><input type="date"></div>');
  const note = slot('observationEntrySection','<div id="evolution"><button>Leer más</button></div>');
  const handoff = slot('shiftChangeEntrySection','<div id="shiftChangeObservation"><textarea></textarea></div>');
  const unrelated = '<div class="MuiGrid-item">Otra sección</div>';
  document.body.innerHTML = '<main><div class="MuiGrid-container">'+unrelated+
    '<div class="MuiGrid-item"><div class="MuiGrid-container">'+date+note+'</div></div>'+
    handoff+unrelated.repeat(20)+'</div></main>';
  const main = document.querySelector('main');
  const field = main.querySelector('textarea');
  field.value = 'Borrador de prueba';
  field.focus();
  const original = main.innerHTML;
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="frame"]').children).toHaveLength(23);
  expect(main.querySelector('[data-hhr-round="date"] input[type=date]')).not.toBeNull();
  expect(main.querySelector('[data-hhr-round="handoff"] textarea')).toBe(field);
  expect(main.querySelector('[data-hhr-round="note"] #evolution')).not.toBeNull();

  const changes = new MutationObserver(() => {});
  changes.observe(main, {subtree:true, attributes:true, childList:true});
  layout.refresh(main);
  expect(changes.takeRecords()).toHaveLength(0);
  changes.disconnect();

  layout.clear();
  expect(main.innerHTML).toBe(original);
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe('Borrador de prueba');
  const extra = document.createElement('button');
  extra.textContent = 'Acción adicional';
  main.querySelector('#shiftChangeEntrySection').after(extra);
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="frame"]')).toBeNull();
  expect(main.querySelector('[data-hhr-round="date"] input')).not.toBeNull();
  expect(extra.closest('[data-hhr-round="date"]')).toBeNull();
});

it('hides the discharge card independently while retaining an adjacent native control', () => {
  document.body.innerHTML = '<main><div class="MuiGrid-item"><div id="estimatedDischarge">Fecha estimada de alta</div><button>Otra acción</button></div></main>';
  const main = document.querySelector('main');
  layout.refresh(main);
  expect(main.querySelector('#estimatedDischarge').dataset.hhrRound).toBe('date');
  expect(main.querySelector('button').closest('[data-hhr-round]')).toBeNull();
  layout.clear();
  expect(main.querySelector('[data-hhr-round]')).toBeNull();
});

it('pairs neighbouring note and handoff even when discharge was never mounted', () => {
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    slot('shiftChangeEntrySection','<input>') + slot('observationEntrySection','Evolución') +
    '<div class="MuiGrid-item">Más información</div></div></main>';
  const main = document.querySelector('main');
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="handoff"] input')).not.toBeNull();
  expect(main.querySelector('#observationEntrySection').parentElement.dataset.hhrRound).toBe('note');
  expect(main.querySelector('.MuiGrid-container > :last-child').hasAttribute('data-hhr-round')).toBe(false);
});

it('keeps controls and independent siblings in their own slots and accepts adjacent native columns', () => {
  const pair = '<div class="MuiGrid-container">' + slot('restEntrySection','Reposo') +
    slot('nutritionOrderEntrySection','Régimen') + '</div>';
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    slot('observationEntrySection','Evolución') + slot('shiftChangeEntrySection','<textarea></textarea>') +
    slot('vitalSignsEntry','Signos') + '<div class="MuiGrid-item MuiGrid-grid-xs-6">' + pair + '</div>' +
    slot('alertEntrySection','<button>Archivar</button>') + '</div></main>';
  const main = document.querySelector('main');
  const original = main.innerHTML;
  const field = main.querySelector('textarea');
  field.value = 'Texto en edición';
  field.focus();
  layout.refresh(main);
  const care = main.querySelector('[data-hhr-round="care"]');
  expect(care.querySelector('#nutritionOrderEntrySection')).not.toBeNull();
  expect(care.querySelector('#restEntrySection')).not.toBeNull();
  expect(main.querySelector('#alertEntrySection').closest('[data-hhr-round="care"]')).toBeNull();

  const control = document.createElement('button');
  care.querySelector('#restEntrySection').append(control);
  layout.refresh(main);
  expect(care.dataset.hhrRound).not.toBe('care');
  control.remove();
  const peer = document.createElement('article');
  care.firstElementChild.append(peer);
  layout.refresh(main);
  expect(care.dataset.hhrRound).not.toBe('care');
  peer.remove();
  const other = document.createElement('div');
  other.className = 'MuiGrid-item MuiGrid-grid-md-4';
  care.after(other);
  layout.refresh(main);
  expect(care.dataset.hhrRound).toBe('care');
  expect(other.dataset.hhrRound).toBe('peer');
  other.remove();
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="care"]')).toBe(care);

  layout.clear();
  expect(main.innerHTML).toBe(original);
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe('Texto en edición');
});

it('reads two instructions without sharing their bylines or dropping observations on refresh', () => {
  const care = (id, name, byline, body) => slot(id,
    '<div class="MuiCard-root"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content">' +
    '<span class="MuiCardHeader-title">' + name + '</span><span class="MuiCardHeader-subheader">' + byline +
    '</span></div></div><div class="MuiCardContent-root">' + body + '</div></div>');
  const rest = care('restEntrySection', 'Reposo', 'Firma A',
    '<p><strong>Reposo:</strong> Relativo</p><p>Movilización asistida.</p>');
  const diet = care('nutritionOrderEntrySection', 'Régimen', 'Firma B',
    '<div class="MuiStack-root"><div class="MuiStack-root"><span>Régimen:</span> <span class="MuiChip-root">Común</span></div>' +
    '<div class="MuiStack-root"><strong>Observación:</strong> Según tolerancia.</div></div>');
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    slot('observationEntrySection', 'Evolución') + slot('shiftChangeEntrySection', '<textarea></textarea>') +
    '<div class="MuiGrid-item"><div class="MuiGrid-container">' + rest + diet + '</div></div></div></main>';
  const main = document.querySelector('main');
  const original = main.innerHTML;
  layout.refresh(main);
  const rows = [...main.querySelectorAll('[data-hhr-round="care-row"]')];
  expect(rows.map(row => row.querySelector('.MuiCardHeader-subheader').textContent)).toEqual(['Firma A', 'Firma B']);
  expect(rows.map(row => row.querySelector('[data-hhr-round="care-observation"]').textContent))
    .toEqual(['Movilización asistida.', 'Observación: Según tolerancia.']);
  expect([...main.querySelectorAll('[data-hhr-round="care-label"]')].map(el => el.textContent))
    .toEqual(['Reposo:', 'Régimen:', 'Observación:']);

  const stamps = rows.map(row => row.querySelector('.MuiCardHeader-subheader'));
  const fullStamp = 'Última actualización: 15-04-2026, 09:12:35, Médico Tomás Ejemplo';
  for (const stamp of stamps) {
    stamp.textContent = fullStamp;
    stamp.dataset.hhrUpdateLabel = '15-04-2026 · 09:12 · Tomás Ejemplo';
  }
  layout.refresh(main);
  expect(stamps.map(el => el.dataset.hhrRound)).toEqual(['same-stamp', 'shared-stamp']);
  stamps[0].textContent = fullStamp.replace(':35,', ':59,');
  layout.refresh(main);
  expect(stamps.map(el => el.dataset.hhrRound)).toEqual([undefined, undefined]);
  stamps.forEach((stamp, index) => {
    stamp.textContent = index === 0 ? 'Firma A' : 'Firma B';
    delete stamp.dataset.hhrUpdateLabel;
  });

  const observation = rows[0].querySelector('[data-hhr-round="care-observation"]');
  const originalText = observation.textContent;
  observation.textContent = '-';
  layout.refresh(main);
  expect(observation.dataset.hhrRound).toBe('care-placeholder');
  observation.textContent = '- Control durante el turno';
  layout.refresh(main);
  expect(observation.dataset.hhrRound).toBe('care-observation');
  observation.textContent = originalText;
  const prefix = rows[0].querySelector('strong');
  prefix.textContent = 'Detalle especial:';
  layout.refresh(main);
  expect(rows[0].hasAttribute('data-hhr-round')).toBe(false);
  expect(rows[0].querySelector('[data-hhr-round="care-label"]')).toBeNull();
  expect(rows[1].dataset.hhrRound).toBe('care-row');
  prefix.textContent = 'Reposo:';
  layout.refresh(main);
  expect(main.querySelectorAll('[data-hhr-round="care-row"]')).toHaveLength(2);
  layout.clear();
  expect(main.innerHTML).toBe(original);
});

it('uses only isolated native branches for the two columns and returns populated requests to their original flow', () => {
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
    slot('vitalSignsEntry','Signos') + slot('alertEntrySection','<button>Archivar</button>') +
    slot('diagnosisTestEntrySection','Sin solicitudes') + slot('operationTheaterRequestEntrySection','Sin solicitudes') +
    '</div></main>';
  const main = document.querySelector('main');
  const exam = main.querySelector('#diagnosisTestEntrySection');
  const surgery = main.querySelector('#operationTheaterRequestEntrySection');
  exam.dataset.hhrEmptyRequest = 'exam';
  surgery.dataset.hhrEmptyRequest = 'surgery';
  layout.refresh(main);
  expect(main.querySelector('#vitalSignsEntry').parentElement.dataset.hhrRound).toBe('vitals');
  expect(main.querySelector('#alertEntrySection').parentElement.dataset.hhrRound).toBe('alerts');
  expect(exam.parentElement.dataset.hhrRound).toBe('empty-request');
  expect(surgery.parentElement.dataset.hhrRound).toBe('empty-request');
  delete exam.dataset.hhrEmptyRequest;
  exam.textContent = 'Solicitud vigente';
  surgery.after(document.createElement('button'));
  layout.refresh(main);
  expect(exam.parentElement.dataset.hhrRound).toBe('peer');
  expect(surgery.parentElement.dataset.hhrRound).toBe('peer');
});

it('pairs two empty requests on the last line, stacks the alerts under the handoff and lets them fill the line of the note', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  const heights = {observationEntrySection:200, vitalSignsEntry:90, shiftChangeEntrySection:30, alertEntrySection:120,
    diagnosisTestEntrySection:27, operationTheaterRequestEntrySection:45};
  vi.spyOn(Element.prototype,'getBoundingClientRect').mockImplementation(function () {
    return {height:heights[this.firstElementChild?.id] ?? 0};
  });
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry','Signos') + slot('alertEntrySection','<button>Archivar</button>') +
      slot('diagnosisTestEntrySection','Sin solicitudes') + slot('operationTheaterRequestEntrySection','Sin solicitudes') +
      '</div></main>';
    const main = document.querySelector('main'), original = main.innerHTML;
    const item = id => main.querySelector('#' + id).parentElement;
    const offset = id => item(id).style.getPropertyValue('--hhr-round-offset');
    const exam = main.querySelector('#diagnosisTestEntrySection'), surgery = main.querySelector('#operationTheaterRequestEntrySection');
    exam.dataset.hhrEmptyRequest = 'exam';
    surgery.dataset.hhrEmptyRequest = 'surgery';
    desktop.refresh(main);
    expect(main.firstElementChild.hasAttribute('data-hhr-round-columns')).toBe(true);
    expect([exam,surgery].map(el => el.parentElement.dataset.hhrRoundHalf)).toEqual(['start','end']);
    // The signs and the requests take a line of the grid each: only what shares a line and a column stacks.
    expect(['observationEntrySection','vitalSignsEntry'].map(offset)).toEqual(['','']);
    expect(['shiftChangeEntrySection','alertEntrySection','diagnosisTestEntrySection','operationTheaterRequestEntrySection'].map(offset))
      .toEqual(['','30px','','']);
    // The alerts end where the note ends: they take the height the handoff leaves beside it.
    const fill = id => item(id).hasAttribute('data-hhr-alert-fill');
    expect(['observationEntrySection','shiftChangeEntrySection','alertEntrySection'].map(fill)).toEqual([false,false,true]);
    // A collapsed handoff must clear the old alert offset, including on re-open.
    heights.shiftChangeEntrySection = 0;
    desktop.repack();
    expect(offset('alertEntrySection')).toBe('');
    expect(fill('alertEntrySection')).toBe(true);
    expect(item('alertEntrySection').style.getPropertyValue('--hhr-round-fill')).toBe('');
    heights.shiftChangeEntrySection = 30;
    desktop.repack();
    expect(offset('alertEntrySection')).toBe('30px');
    // A taller note gives them its height on the next packing. Their own height is never read back.
    heights.observationEntrySection = 260;
    heights.alertEntrySection = 400;
    desktop.repack();
    expect(fill('alertEntrySection')).toBe(true);
    expect(item('alertEntrySection').style.getPropertyValue('--hhr-round-fill')).toBe('');
    heights.observationEntrySection = 200;
    desktop.repack();
    expect(fill('alertEntrySection')).toBe(true);
    expect(item('alertEntrySection').style.getPropertyValue('--hhr-round-fill')).toBe('');

    // A request with a record leaves the pair. The remaining notice takes the whole line.
    delete exam.dataset.hhrEmptyRequest;
    desktop.refresh(main);
    expect(exam.parentElement.dataset.hhrRound).toBe('peer');
    expect(main.querySelector('[data-hhr-round-half]')).toBeNull();
    expect(offset('operationTheaterRequestEntrySection')).toBe('');
    expect(offset('diagnosisTestEntrySection')).toBe('');
    expect(fill('alertEntrySection')).toBe(true);
    expect(item('alertEntrySection').style.getPropertyValue('--hhr-round-fill')).toBe('');

    exam.dataset.hhrEmptyRequest = 'exam';
    desktop.refresh(main);
    expect([exam,surgery].map(el => el.parentElement.dataset.hhrRoundHalf)).toEqual(['start','end']);
    delete exam.dataset.hhrEmptyRequest;
    delete surgery.dataset.hhrEmptyRequest;
    desktop.clear();
    for (const el of main.querySelectorAll('[style=""]')) el.removeAttribute('style');
    expect(main.innerHTML).toBe(original);
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('packs the prepared grid once and retains column observers as an empty peer fills', () => {
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() { disconnect(); } });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  vi.spyOn(Element.prototype,'getClientRects').mockReturnValue([{width:10,height:10}]);
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('extra','<div data-hhr-reading="status-card"></div>') +
      slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry','Signos') + '</div></main>';
    const main = document.querySelector('main'), frame = main.firstElementChild;
    const content = document.querySelector('#extra > div');
    const line = () => frame.style.getPropertyValue('--hhr-round-line');
    const prepare = vi.fn(() => {
      expect(frame.dataset.hhrRound).toBe('frame');
      expect(line()).toBe('');
    });
    desktop.refresh(main, prepare);
    expect(prepare).toHaveBeenCalledOnce();
    expect(line()).toBe('1');
    disconnect.mockClear();
    frame.insertAdjacentHTML('afterbegin', slot('estimatedDischargeSection', '<input type="date">'));
    desktop.refresh(main);
    expect(frame.firstElementChild.dataset.hhrRound).toBe('date');
    frame.firstElementChild.remove();
    desktop.refresh(main);
    expect(disconnect).not.toHaveBeenCalled();
    content.removeAttribute('data-hhr-reading');
    desktop.refresh(main);
    expect(line()).toBe(''); // One leading row uses the CSS default.
    content.dataset.hhrReading = 'status-card';
    desktop.refresh(main);
    expect(line()).toBe('1');
    expect(disconnect).not.toHaveBeenCalled();
    document.querySelector('#vitalSignsEntry').parentElement.remove();
    desktop.refresh(main);
    expect(disconnect).toHaveBeenCalled();
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('does not reserve a line of the round for a daily report hidden behind the reports menu', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  vi.spyOn(Element.prototype,'getClientRects').mockReturnValue([{width:10,height:10}]);
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container"><div class="MuiGrid-item MuiGrid-grid-xs-12"><input type="date"></div>' +
      slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry','Signos') + '</div></main>';
    const main = document.querySelector('main'), frame = main.firstElementChild, daily = frame.firstElementChild;
    desktop.refresh(main);
    expect(daily.dataset.hhrRound).toBe('before');
    expect(frame.style.getPropertyValue('--hhr-round-line')).toBe('');
    const mutations = new MutationObserver(() => {});
    mutations.observe(frame, {attributeFilter:['style','data-hhr-round-columns','data-hhr-round-side']});
    frame.lastElementChild.replaceWith(frame.lastElementChild.cloneNode(true));
    desktop.refresh(main);
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();
    expect(frame.hasAttribute('data-hhr-round-columns')).toBe(true);
    vi.stubGlobal('innerWidth', 1100);
    daily.className = 'MuiGrid-item MuiGrid-grid-xl-2 MuiGrid-grid-md-5 MuiGrid-grid-xs-12';
    desktop.repack();
    expect(daily.style.getPropertyValue('--hhr-round-span')).toBe('5');
    vi.stubGlobal('innerWidth', 530);
    desktop.repack();
    expect(daily.style.getPropertyValue('--hhr-round-span')).toBe('');
    vi.stubGlobal('innerWidth', 1100);
    daily.className = 'MuiGrid-item MuiGrid-grid-xs-12';
    // The menu hides the original row and reveals it again to choose a date.
    const rects = vi.spyOn(daily, 'getClientRects').mockReturnValue([]);
    desktop.repack();
    expect(frame.style.getPropertyValue('--hhr-round-line')).toBe('1');
    rects.mockReturnValue([{width:10,height:10}]);
    desktop.repack();
    expect(frame.style.getPropertyValue('--hhr-round-line')).toBe('');
    desktop.clear();
    daily.dataset.hhrDailyReport = 'closed';
    const initialLines = [];
    rects.mockImplementation(() => {
      if (frame.hasAttribute('data-hhr-round-columns')) initialLines.push(frame.style.getPropertyValue('--hhr-round-line'));
      return [];
    });
    desktop.refresh(main);
    expect(initialLines[0]).toBe('1');
    expect(frame.style.getPropertyValue('--hhr-round-line')).toBe('1');
    // A host override may make the row visible despite the mark.
    rects.mockReturnValue([{width:10,height:10}]);
    desktop.repack();
    expect(frame.style.getPropertyValue('--hhr-round-line')).toBe('');
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('exposes nested MUI layout slots and preserves the sibling print action, draft and hidden print copy', () => {
  const group = body => '<section class="MuiBox-root"><div class="MuiGrid-container">' + body + '</div></section>';
  const printCopy = '<div style="display:none">' + slot('vitalSignsEntry', 'Impresión') + '</div>';
  document.body.innerHTML = '<main><div class="MuiGrid-container">' + printCopy +
    group(slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>')) +
    group(slot('vitalSignsEntry','Signos') + '<div class="MuiGrid-item"><button>Imprimir</button></div>') +
    group(slot('alertEntrySection','Alertas') + slot('diagnosisTestEntrySection','Vacío')) + '</div></main>';
  const main = document.querySelector('main');
  const draft = main.querySelector('textarea'), print = main.querySelector('button');
  const originalParent = print.parentElement, original = main.innerHTML;
  const request = main.querySelector('#diagnosisTestEntrySection');
  request.dataset.hhrEmptyRequest = 'exam';
  draft.focus();
  draft.value = 'Borrador de prueba';
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="frame"]')).toBe(main.firstElementChild);
  expect(main.querySelector('[data-hhr-round="vitals"]').textContent).toBe('Signos');
  expect(main.querySelector('[style="display:none"] [data-hhr-round]')).toBeNull();
  expect(getComputedStyle(main.querySelector('[style="display:none"]')).display).toBe('none');
  expect(main.querySelector('[data-hhr-round="alerts"]').textContent).toBe('Alertas');
  expect(request.parentElement.dataset.hhrRound).toBe('empty-request');
  expect(print.parentElement).toBe(originalParent);
  expect(print.closest('[data-hhr-round="vitals"],[data-hhr-round="empty-request"]')).toBeNull();
  expect(document.activeElement).toBe(draft);
  delete request.dataset.hhrEmptyRequest;
  layout.clear();
  expect(main.innerHTML).toBe(original);
  expect(draft.value).toBe('Borrador de prueba');
});

it.each([
  ['restEntrySection','Reposo','No se presenta un Reposo registrado para este paciente'],
  ['nutritionOrderEntrySection','Régimen','<b>Régimen:</b> Según tolerancia'],
])('compacts a single read-only instruction in its native section (%s)', (id,title,body) => {
  const card = '<div class="MuiCard-root"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content">' +
    '<span class="MuiCardHeader-title">' + title + '</span></div></div><div class="MuiCardContent-root"><p>' + body +
    '</p></div></div>';
  document.body.innerHTML = '<main><div class="MuiGrid-container">' + slot('observationEntrySection','Nota') +
    slot('shiftChangeEntrySection','Entrega') + slot('vitalSignsEntry','Signos') + slot(id,card) + '</div></main>';
  const main = document.querySelector('main');
  layout.refresh(main);
  const care = main.querySelector('#' + id);
  expect(care.parentElement.dataset.hhrRound).toBe('care');
  expect(care.firstElementChild.dataset.hhrRound).toBe('care-row');
  expect(care.querySelector('[data-hhr-round="care-empty"],[data-hhr-round="care-value"]').textContent).toBe(
    id === 'restEntrySection' ? body : 'Régimen: Según tolerancia');
  const button = document.createElement('button');
  button.textContent = 'Acción de la indicación';
  care.append(button);
  layout.refresh(main);
  expect(care.closest('[data-hhr-round="care"]')).toBeNull();
  expect(care.querySelector('[data-hhr-round="care-row"]')).toBeNull();
});

// The shapes read in Eloísa (docs/estructura-eloisa.md): an empty rest is a card without its section,
// «Imprimir indicaciones» is an icon alone on its line, and the diagnosis is a table after the prescriptions.
const realCard = (id, title, body) => '<div class="MuiPaper-root MuiCard-root" id="'+id+'"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content">' +
  '<span class="MuiCardHeader-title">'+title+'</span><span class="MuiCardHeader-subheader"></span></div><div class="MuiCardHeader-action"><div class="MuiStack-root"></div></div></div>' +
  '<div class="MuiCardContent-root">'+body+'</div></div>';
const realItem = (content, attributes = '') => '<div class="MuiGrid-item MuiGrid-grid-xs-12"'+attributes+'>'+content+'</div>';
const realSection = (id, cardId, title, body) => '<section class="MuiBox-root" id="'+id+'">'+realCard(cardId, title, body)+'</section>';
const realTable = headings => '<table><thead><tr>'+headings.map(heading => '<th><p>'+heading+'</p></th>').join('')+'</tr></thead><tbody><tr>'+headings.map(() => '<td></td>').join('')+'</tr></tbody></table>';
function realSummary({second = 'Diagnóstico', printName = 'Imprimir indicaciones', folded = ''} = {}) {
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    '<div class="MuiGrid-item MuiGrid-grid-xs-6"><div class="MuiGrid-container">'+realItem(realSection('observationEntrySection','evolution','Evolución','Nota'))+'</div></div>' +
    realItem(realSection('shiftChangeEntrySection','shiftChangeObservation','Observaciones de entrega de turno','<input>')) +
    realItem(realSection('vitalSignsEntry','vitals','Signos vitales','')) +
    '<div class="MuiGrid-item MuiGrid-grid-xs-12" id="print-line"><button type="button" class="MuiIconButton-root"><svg aria-label="'+printName+'"></svg></button></div>' +
    '<div class="MuiGrid-item MuiGrid-grid-xs-6" id="care-item"><div class="MuiGrid-container">' +
      realItem(realCard('rest','Reposo','<p class="MuiTypography-body2">No se presenta un Reposo registrado para este paciente</p>')) +
      realItem(realSection('nutritionOrderEntrySection','nutritionOrder','Régimen','<div class="MuiStack-root"><div class="MuiStack-root"><p>Régimen:</p>' +
        '<div class="MuiChip-root"><span class="MuiChip-label">Común</span></div><div class="MuiBox-root"><span class="MuiTypography-caption"></span></div></div>' +
        '<div class="MuiStack-root"><p>Observación:</p><div class="MuiBox-root"><span class="MuiTypography-caption">Porciones pequeñas.</span></div></div></div>')) + '</div></div>' +
    realItem(realSection('alertEntrySection','alertEntries','Alertas','')) +
    realItem(realSection('encounterFormEntrySection','encounterForm','Instrumentos','Vacío'), folded) +
    realItem(realSection('medicationEntrySection','medicationEntry','Fármacos',realTable(['Tiempo','Indication']))) +
    realItem(realSection('diagnosisEntrySection','diagnosisEntry','Diagnóstico',realTable(['',second,'Estado']))) + '</div></main>';
  return document.querySelector('main');
}
const role = selector => document.querySelector(selector).closest('.MuiGrid-container > .MuiGrid-item:not(.MuiGrid-container .MuiGrid-container *)')?.getAttribute('data-hhr-round') ?? null;

it('reads an empty rest without its section, marks the diagnosis that opens the round and docks the print icon on Fármacos', () => {
  const main = realSummary({folded:' hidden'}), original = main.innerHTML;
  layout.refresh(main);
  expect(document.getElementById('rest').dataset.hhrRound).toBe('care-row');
  expect(document.querySelector('#rest p').dataset.hhrRound).toBe('care-empty');
  expect(document.querySelector('#nutritionOrder [data-hhr-round="care-value"] .MuiChip-label').textContent).toBe('Común');
  expect(document.querySelector('#nutritionOrder [data-hhr-round="care-observation"]').textContent).toContain('Porciones pequeñas.');
  expect([role('#rest'), role('#diagnosisEntrySection'), role('#medicationEntrySection'), document.getElementById('print-line').dataset.hhrRound])
    .toEqual(['care', 'diagnosis', 'peer', 'print']);

  const changes = new MutationObserver(() => {});
  changes.observe(main, {subtree:true, attributes:true, childList:true});
  layout.refresh(main);
  expect(changes.takeRecords()).toHaveLength(0);
  changes.disconnect();
  layout.clear();
  expect(main.innerHTML).toBe(original);
});

it('reads an empty rest under «Sin datos» and leaves its card in the block it shares with Régimen', () => {
  const main = realSummary({folded:' hidden'}), original = main.innerHTML;
  // The reading surfaces mark Eloísa's sentence of an empty rest as the state of an empty section.
  document.getElementById('rest').setAttribute('data-hhr-reading', 'status-card');
  const marked = main.innerHTML;
  layout.refresh(main);
  const restItem = document.getElementById('rest').parentElement;
  expect(restItem.dataset.hhrRound).toBe('care-hidden');
  expect(document.querySelector('#rest [data-hhr-round]')).toBeNull();
  const proxy = document.querySelector('[data-hhr-round-proxy="rest"]');
  expect([proxy.previousElementSibling.id, proxy.dataset.hhrRound, proxy.getAttribute('aria-hidden'), proxy.textContent]).toEqual(['care-item', 'peer', 'true', 'Reposo']);
  expect(document.querySelector('#nutritionOrder [data-hhr-round="care-value"] .MuiChip-label').textContent).toBe('Común');
  // The print line still finds Fármacos past the name of the view.
  expect(document.getElementById('print-line').dataset.hhrRound).toBe('print');
  layout.clear();
  expect(main.innerHTML).toBe(marked);
  document.getElementById('rest').removeAttribute('data-hhr-reading');
  expect(main.innerHTML).toBe(original);
});

it('docks the print icon on Fármacos also when Eloísa wraps its card in a second section', () => {
  const main = realSummary({folded:' hidden'});
  const section = document.getElementById('medicationEntrySection');
  section.innerHTML = '<section class="MuiBox-root" id="dilutionEntrySection">' + section.innerHTML + '</section>';
  layout.refresh(main);
  expect([role('#medicationEntrySection'), document.getElementById('print-line').dataset.hhrRound]).toEqual(['peer', 'print']);
  expect(section.parentElement.hasAttribute('data-hhr-round-medication')).toBe(true);
  // Anything else beside the card in that section is not the shape that was read.
  document.getElementById('dilutionEntrySection').after(document.createElement('div'));
  layout.refresh(main);
  expect(document.getElementById('print-line').dataset.hhrRound).toBe('peer');
  layout.clear();
});

it('leaves a table of another kind, an icon of another name and a line followed by another card where they are', () => {
  layout.refresh(realSummary({second:'Problema', folded:' hidden'}));
  expect([role('#diagnosisEntrySection'), document.getElementById('print-line').dataset.hhrRound]).toEqual(['peer', 'print']);
  layout.refresh(realSummary({printName:'Imprimir resumen', folded:' hidden'}));
  expect([role('#diagnosisEntrySection'), document.getElementById('print-line').dataset.hhrRound]).toEqual(['diagnosis', 'peer']);
  // A card drawn between the line and Fármacos: the line keeps its place above it.
  layout.refresh(realSummary());
  expect(document.getElementById('print-line').dataset.hhrRound).toBe('peer');
  // A rest card with a control of its own is not a line to read.
  const main = realSummary({folded:' hidden'});
  document.querySelector('#rest .MuiCardHeader-action > .MuiStack-root').append(document.createElement('button'));
  layout.refresh(main);
  expect([document.getElementById('rest').dataset.hhrRound, document.getElementById('print-line').dataset.hhrRound]).toEqual([undefined, 'peer']);
  // The icon button with a second control beside it is not the line that was recognized.
  const busy = realSummary({folded:' hidden'});
  document.getElementById('print-line').append(document.createElement('button'));
  layout.refresh(busy);
  expect(document.getElementById('print-line').dataset.hhrRound).toBe('peer');
});

it('asks for the whole shape before it moves the diagnosis or docks the print icon', () => {
  const printRole = () => document.getElementById('print-line').dataset.hhrRound;
  const diagnosisRole = () => role('#diagnosisEntrySection');
  const withShape = change => { const main = realSummary({folded:' hidden'}); change(main); layout.refresh(main); };
  const card = () => document.querySelector('#diagnosisEntry'), table = () => card().querySelector('table');

  // The diagnosis: one table, one line of headings, a title, and nothing else in the card.
  withShape(() => table().after(table().cloneNode(true)));
  expect(diagnosisRole()).toBe('peer');
  withShape(() => { table().tBodies[0].rows[0].cells[0].innerHTML = '<table><tbody><tr><td></td></tr></tbody></table>'; });
  expect(diagnosisRole()).toBe('peer');
  withShape(() => table().tHead.append(table().tHead.rows[0].cloneNode(true)));
  expect(diagnosisRole()).toBe('peer');
  withShape(() => { table().tHead.rows[0].cells[2].textContent = 'Diagnóstico'; });
  expect(diagnosisRole()).toBe('peer');
  withShape(() => { table().tHead.rows[0].cells[1].colSpan = 2; });
  expect(diagnosisRole()).toBe('peer');
  withShape(() => table().tHead.rows[0].cells[2].remove());
  expect(diagnosisRole()).toBe('peer');
  withShape(() => card().append(document.createElement('footer')));
  expect(diagnosisRole()).toBe('peer');
  withShape(() => card().querySelector('.MuiCardHeader-title').remove());
  expect(diagnosisRole()).toBe('peer');
  withShape(() => { card().querySelector('.MuiCardContent-root').innerHTML = '<p>No presenta diagnósticos registrados</p>'; });
  expect(diagnosisRole()).toBe('peer');
  // Beside another card in a nested row, or outside the grid of the round, it stays where it is.
  withShape(() => {
    const item = document.getElementById('diagnosisEntrySection').parentElement, row = document.createElement('div');
    row.className = 'MuiGrid-container';
    item.before(row);
    row.append(item, Object.assign(document.createElement('div'), {className:'MuiGrid-item', textContent:'Otra tarjeta'}));
    const outer = document.createElement('div');
    outer.className = 'MuiGrid-item';
    row.before(outer);
    outer.append(row);
  });
  expect(document.querySelector('[data-hhr-round="diagnosis"]')).toBeNull();
  withShape(main => main.append(document.getElementById('diagnosisEntrySection')));
  expect(document.querySelector('[data-hhr-round="diagnosis"]')).toBeNull();
  // A table without records is still the table of diagnoses.
  withShape(() => table().tBodies[0].replaceChildren());
  expect(diagnosisRole()).toBe('diagnosis');

  // The print line: an enabled icon button alone in its grid item, with nothing written beside it.
  const line = () => document.getElementById('print-line');
  withShape(() => { line().firstElementChild.disabled = true; });
  expect(printRole()).toBe('peer');
  withShape(() => line().append('Imprimir'));
  expect(printRole()).toBe('peer');
  withShape(() => line().append(document.createElement('img')));
  expect(printRole()).toBe('peer');
  withShape(() => line().classList.remove('MuiGrid-item'));
  expect(printRole()).toBe('peer');
  // Fármacos must be the card that follows, with a title and no byline beside it.
  withShape(() => document.querySelector('#medicationEntry .MuiCardHeader-title').remove());
  expect(printRole()).toBe('peer');
  withShape(() => { document.querySelector('#medicationEntry .MuiCardHeader-subheader').textContent = 'Última actualización: hoy'; });
  expect(printRole()).toBe('peer');
  // A section folded with a style, as the compact view folds an empty one, is not drawn between them.
  const main = realSummary();
  document.getElementById('encounterFormEntrySection').parentElement.style.display = 'none';
  layout.refresh(main);
  expect(printRole()).toBe('print');
});

it('says on the frame, on the line before it and on main what the sheet of the round asks of them, and takes it back', () => {
  const main = realSummary({folded:' hidden'});
  // Eloísa's line of section links: an item that holds only a grid, right before the round.
  main.insertAdjacentHTML('afterbegin', '<div class="MuiGrid-item" id="links"><div class="MuiGrid-container"><span>Evolución</span></div></div>');
  const stack = document.createElement('div');
  stack.className = 'MuiStack-root';
  stack.append(...main.children);
  main.append(stack);
  const original = main.innerHTML;
  layout.refresh(main);
  const frame = main.querySelector('[data-hhr-round="frame"]');
  const holds = () => frame.getAttribute('data-hhr-round-holds').split(' ').sort();
  // What each name stands for, read from the marks the layout has just written.
  const asked = {
    'care-item': ':scope > :is([data-hhr-round="care"],[data-hhr-round="care-card"])',
    'care-rows': ':scope > :is([data-hhr-round="care"],[data-hhr-round="care-card"]) :is([data-hhr-round="care-row"],[data-hhr-round="care-card"])',
    'diagnosis': ':scope > [data-hhr-round="diagnosis"]', 'print': ':scope > [data-hhr-round="print"]',
    'lead-first': ':scope > :first-child:is([data-hhr-round="note"],[data-hhr-round="handoff"])',
    'lead-second': ':scope > :first-child:not([data-hhr-round]) + :is([data-hhr-round="note"],[data-hhr-round="handoff"])',
    'empty-peer': ':scope > [data-hhr-round="peer"] [data-hhr-reading="status-card"]',
    'vitals': '[data-hhr-round="vitals"]', 'alerts': '[data-hhr-round="alerts"]',
    'care': ':is([data-hhr-round="care"],[data-hhr-round="care-card"])', 'empty-request': '[data-hhr-round="empty-request"]',
  };
  expect(holds()).toEqual(['alerts', 'care', 'care-item', 'care-rows', 'diagnosis', 'handoff', 'lead-first', 'print', 'vitals']);
  for (const [name, selector] of Object.entries(asked)) expect(holds().includes(name)).toBe(Boolean(frame.querySelector(selector)));
  expect(document.getElementById('links').hasAttribute('data-hhr-round-rail')).toBe(true);
  expect(main.hasAttribute('data-hhr-round-page')).toBe(true);

  // Without the signs the round says so, the next time it is laid out.
  document.getElementById('vitalSignsEntry').parentElement.remove();
  layout.refresh(main);
  expect(holds()).not.toContain('vitals');
  expect(holds()).toContain('alerts');

  // Something more beside the links: it is not the line of links any more.
  document.getElementById('links').append(document.createElement('span'));
  layout.refresh(main);
  expect(document.getElementById('links').hasAttribute('data-hhr-round-rail')).toBe(false);

  layout.clear();
  expect(main.querySelector('[data-hhr-round-holds],[data-hhr-round-rail]')).toBeNull();
  expect(main.hasAttribute('data-hhr-round-page')).toBe(false);
  expect(original).toContain('id="vitalSignsEntry"');
});

it('arma la ronda de una ficha de cuidados sin Valoración, cuyo #evolution viene sin su sección (28-11-2026)', () => {
  // Read on the page: before its first note, the nursing ficha draws the card #evolution alone in its column, with
  // Alertas beside it and the handoff further down. Without it the round was not built and the view said so.
  const card = '<div id="evolution" class="MuiPaper-root"><div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Valoración</span>' +
    '</div><div class="MuiCardContent-root"><span class="MuiTypography-caption">Sin valoración registrada</span></div></div>';
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    '<div class="MuiGrid-item MuiGrid-grid-md-6">' + card + '</div>' +
    slot('alertEntrySection', '<div class="MuiPaper-root">Alertas</div>') +
    slot('shiftChangeEntrySection', '<div class="MuiPaper-root">Entrega</div>') + '</div></main>';
  const main = document.querySelector('main');
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="frame"]')).not.toBeNull();
  expect(main.querySelector('[data-hhr-round="note"] #evolution')).not.toBeNull();
  expect(main.querySelector('[data-hhr-round="handoff"] #shiftChangeEntrySection')).not.toBeNull();
});

it.each([true, false])('mantiene Instrumentos debajo de la nota antes y después de recibir el panel, vacío=%s (DEC-030)', empty => {
  const main = realSummary();
  const card = main.querySelector('#encounterForm');
  card.id = 'encounterFormEntry';
  const item = card.closest('.MuiGrid-item');
  item.parentElement.prepend(item);
  if (empty) card.setAttribute('data-hhr-reading', 'status-card');
  else card.querySelector('.MuiCardContent-root').textContent = 'Valoración de prueba';
  layout.refresh(main);
  expect(item.dataset.hhrRound).toBe('peer');
  card.insertAdjacentHTML('afterend', '<div data-hhr-instrument-scores><button>Reintentar</button></div>');
  layout.refresh(main);
  expect(item.dataset.hhrRound).toBe('peer');
  expect(item.hasAttribute('data-hhr-round-lead-before')).toBe(false);
  expect(item.hasAttribute('data-hhr-round-tile')).toBe(false);
  card.nextElementSibling.remove();
  layout.refresh(main);
  expect(item.dataset.hhrRound).toBe('peer');
  if (!empty) {
    card.id = 'anotherCard';
    layout.refresh(main);
    expect(item.dataset.hhrRound).toBe('before');
  }
});

// Asked by the owner (28-11-2026): signs without a measurement and Instrumentos de evaluación without records read
// under «Sin datos», like any other empty section, even when Eloísa wraps the empty card once more.
it('reads empty signs and a wrapped empty Instrumentos under «Sin datos»', () => {
  const main = realSummary(), original = main.innerHTML;
  document.getElementById('vitals').setAttribute('data-hhr-reading', 'status-card');
  const instruments = document.getElementById('encounterFormEntrySection').parentElement;
  instruments.outerHTML = '<div class="MuiGrid-item MuiGrid-grid-xs-12" id="wrapped">' +
    realItem(realCard('encounterForm', 'Instrumentos de evaluación', '<p>No presentan instrumentos de evaluación registrados</p>')) + '</div>';
  document.getElementById('encounterForm').setAttribute('data-hhr-reading', 'status-card');
  const marked = main.innerHTML;
  layout.refresh(main);
  expect(main.querySelector('[data-hhr-round="vitals"]')).toBeNull();
  expect(role('#vitals')).toBe('peer');
  const wrapped = document.getElementById('wrapped');
  expect(wrapped.dataset.hhrRound).toBe('peer');
  expect(wrapped.firstElementChild.dataset.hhrRound).toBe('bridge');
  expect(wrapped.matches('[data-hhr-round="peer"]:has(> [data-hhr-round="bridge"] > [data-hhr-reading="status-card"]:only-child)')).toBe(true);
  layout.clear();
  expect(main.innerHTML).toBe(marked);
  expect(original).not.toBe(marked);
});

it('agrupa «Sin datos» junto a Reposo/Régimen incluso cuando Signos vitales está vacío (y a ancho completo sin cuidados)', () => {
  const realMatch = window.matchMedia, realResize = globalThis.ResizeObserver;
  const realRect = HTMLElement.prototype.getBoundingClientRect;
  let localLayout = null;
  try {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    globalThis.ResizeObserver = class { observe() {} disconnect() {} };
    localLayout = globalThis.HhrFichaRoundLayout.create();
    let firstSide;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.dataset?.hhrRound === 'care') firstSide ??= this.parentElement.getAttribute('data-hhr-round-side') || '';
      if (this.dataset?.hhrRound === 'frame') return { top: 0, left: 40, right: 1400, bottom: 800, width: 1360, height: 800 };
      if (this.dataset?.hhrRound === 'care') return { top: 400, left: 40, right: 719, bottom: 440, width: 679, height: 40 };
      if (this.dataset?.hhrRoundTile || this.querySelector?.('[data-hhr-reading="status-card"]')) {
        return { top: 420, left: 736, right: 860, bottom: 442, width: 124, height: 22 };
      }
      return { top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40 };
    };
    const main = realSummary();
    main.firstElementChild.setAttribute('data-hhr-round-clinical', '');
    document.getElementById('vitals').setAttribute('data-hhr-reading', 'status-card');
    document.getElementById('encounterFormEntrySection').querySelector('.MuiCard-root').setAttribute('data-hhr-reading', 'status-card');
    localLayout.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(firstSide).toBe('care tiles');
    expect(frame.getAttribute('data-hhr-round-side')).toBe('care tiles');
    expect(frame.style.getPropertyValue('--hhr-round-under')).toBe('');
    const careOffsetBox = frame.querySelector('[data-hhr-round="care"]');
    expect(careOffsetBox.style.getPropertyValue('--hhr-round-under')).toBe('');
    document.getElementById('vitals').removeAttribute('data-hhr-reading');
    localLayout.refresh(main);
    expect(frame.style.getPropertyValue('--hhr-round-under')).toBe('');
    expect(careOffsetBox.style.getPropertyValue('--hhr-round-under')).toBe('40px');
    document.getElementById('vitals').setAttribute('data-hhr-reading', 'status-card');
    localLayout.refresh(main);
    expect(careOffsetBox.style.getPropertyValue('--hhr-round-under')).toBe('');
    expect(document.getElementById('vitals').closest('[data-hhr-round-tile]')?.getAttribute('data-hhr-round-tile')).toBe('lead');
    expect(document.getElementById('encounterFormEntrySection').closest('[data-hhr-round-tile]')?.getAttribute('data-hhr-round-tile')).toBe('item');

    // Sin signos ni bloque de cuidados, «Sin datos» ocupa la fila completa arriba de Fármacos.
    main.querySelector('[data-hhr-round="care"]').remove();
    localLayout.refresh(main);
    expect(frame.getAttribute('data-hhr-round-side')).toBe('tiles full');
    expect(frame.style.getPropertyValue('--hhr-round-under')).toBe('');
  } finally {
    localLayout?.clear();
    HTMLElement.prototype.getBoundingClientRect = realRect;
    window.matchMedia = realMatch;
    globalThis.ResizeObserver = realResize;
  }
});

it('cancels the pending breakpoint measurement when an immediate refresh already packed the columns', () => {
  const callbacks = new Map();
  let change;
  vi.stubGlobal('requestAnimationFrame', fn => { callbacks.set(42, fn); return 42; });
  vi.stubGlobal('cancelAnimationFrame', id => callbacks.delete(id));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener(_, fn) { change = fn; }, removeEventListener() {}}));
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry','Signos') + '</div></main>';
    const main = document.querySelector('main');
    desktop.refresh(main);
    change();
    expect(callbacks.size).toBe(1);
    desktop.refresh(main);
    expect(callbacks.size).toBe(0);
    change();
    expect(callbacks.size).toBe(1);
    desktop.clear();
    expect(callbacks.size).toBe(0);
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
  }
});

it('skips full-frame geometry while waiting for unknown sections and stops on detach', () => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry','Signos') + slot('waiting','<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>') + '</div></main>';
    const main = document.querySelector('main'), grid = main.firstElementChild;
    const measure = vi.spyOn(grid, 'getBoundingClientRect');
    desktop.refresh(main);
    expect(grid.hasAttribute('data-hhr-round-arriving')).toBe(true);
    expect(measure).not.toHaveBeenCalled();
    desktop.refresh(main);
    expect(measure).not.toHaveBeenCalled();
    main.remove();
    vi.advanceTimersByTime(600);
    expect(measure).not.toHaveBeenCalled();
    document.body.append(main);
    document.querySelector('#waiting').textContent = 'Listo';
    desktop.refresh(main);
    expect(measure).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(200);
    expect(grid.hasAttribute('data-hhr-round-arriving')).toBe(false);
  } finally {
    desktop.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it.each(['mediciones', 'error de recuperación'])('espera si los signos se desplazan y libera la fila con %s (DEC-022)', scenario => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection','<div data-hhr-ficha-summary-card="wide">Nota</div>') +
      slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry',scenario === 'mediciones' ? '<div data-hhr-reading="vital-grid"><span>FC</span></div>' :
        '<section data-hhr-vitals-rescued><div data-hhr-reading="vital-grid"></div><p data-hhr-vitals-rescue-meta role="alert">Error</p><button>Reintentar</button></section>') +
      slot('diagnosisEntrySection','<div data-hhr-diagnosis-empty>Sin registro</div>') +
      slot('waiting','<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>') +
      '</div></main>';
    const main = document.querySelector('main'), frame = main.firstElementChild;
    frame.setAttribute('data-hhr-round-clinical','');
    const rect = {left:20, top:120, width:250, height:200};
    vi.spyOn(main.querySelector('[data-hhr-ficha-summary-card]'), 'getBoundingClientRect').mockReturnValue(rect);
    const surface = main.querySelector('[data-hhr-vitals-rescued]') || main.querySelector('[data-hhr-reading]');
    const vital = vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect);
    const height = vi.spyOn(frame, 'getBoundingClientRect');
    desktop.refresh(main);
    expect(vital).toHaveBeenCalled();
    vital.mockReturnValue({...rect, top:150});
    vi.advanceTimersByTime(32);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    vi.advanceTimersByTime(32);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(false);
    expect(height).not.toHaveBeenCalled();
  } finally {
    desktop.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('a ficha that opens loading is drawn once it is still, never piece by piece (owner, 29-11-2026; DEC-022)', () => {
  vi.useFakeTimers();
  try {
    const loading = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
    document.body.innerHTML = '<main><div class="MuiGrid-container">' + slot('shiftChangeEntrySection','<input>') +
      slot('observationEntrySection','Evolución') + '<div class="MuiGrid-item" id="waiting">' + loading + '</div></div></main>';
    const main = document.querySelector('main');
    layout.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    // Still loading after a second: the round waits.
    vi.advanceTimersByTime(1000);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    main.insertAdjacentHTML('beforeend', loading); // A separate panel can keep loading after the round is ready.
    // The last section arrives: the round is drawn once it has not changed for 200 ms.
    main.querySelector('#waiting').innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root">Sin registros</div></div>';
    layout.refresh(main);
    vi.advanceTimersByTime(120);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    vi.advanceTimersByTime(200);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(false);
    // Drawn, it never waits again for this ficha.
    main.querySelector('#waiting').innerHTML = loading;
    layout.refresh(main);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('a ficha still loading after two seconds and a half is drawn as it is', () => {
  vi.useFakeTimers();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' + slot('shiftChangeEntrySection','<input>') + slot('observationEntrySection','Evolución') +
      '<div class="MuiGrid-item"><div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></div></div></main>';
    const main = document.querySelector('main');
    layout.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    vi.advanceTimersByTime(2600);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('libera la ronda exactamente al cumplirse los 200 ms de quietud sin sobreespera de sondeo', () => {
  vi.useFakeTimers();
  try {
    const loading = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
    document.body.innerHTML = '<main><div class="MuiGrid-container">' + slot('shiftChangeEntrySection','<input>') +
      slot('observationEntrySection','Evolución') + '<div class="MuiGrid-item" id="waiting">' + loading + '</div></div></main>';
    const main = document.querySelector('main');
    layout.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    main.querySelector('#waiting').innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root">Sin registros</div></div>';
    layout.refresh(main);
    vi.advanceTimersByTime(199);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('marca el par de diagnóstico para lectura compacta en una línea con separador solo cuando ambos campos tienen texto (DEC-077)', () => {
  const main = realSummary();
  const tbody = main.querySelector('#diagnosisEntrySection tbody');
  const row = (first, second) => '<tr><td></td><td><div class="MuiStack-root">' + first + second + '</div></td><td>Confirmado</td></tr>';
  tbody.innerHTML =
    row('<div class="MuiBox-root"><span class="MuiTypography-root">Descriptor ficticio</span></div>', '<span class="MuiTypography-root">Z00.0: Diagnóstico de prueba</span>') +
    row('<div class="MuiBox-root"><span class="MuiTypography-root">   </span></div>', '<span class="MuiTypography-root">Z00.1: Solo código ficticio</span>');
  layout.refresh(main);
  const stacks = [...main.querySelectorAll('#diagnosisEntrySection td:nth-child(2) > .MuiStack-root')];
  expect(stacks.map(el => el.getAttribute('data-hhr-round-diag-stack'))).toEqual(['pair', '']);
  layout.clear();
  expect(main.querySelector('[data-hhr-round-diag-stack]')).toBeNull();
});

it('marca tarjetas marcador de carga con data-hhr-round-placeholder sin :has() y lo limpia al llegar contenido (DEC-086)', () => {
  const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 10, height: 10 }]);
  try {
    const skelCard = title =>
      `<div class="MuiGrid-item"><div class="MuiCard-root">` +
      `<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">${title}</span></div>` +
      `<div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></div>`;
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      skelCard('Evolución') + skelCard('Observaciones de entrega de turno') +
      skelCard('Signos vitales') + skelCard('Alertas') + skelCard('Diagnóstico') +
      '</div></main>';
    const main = document.querySelector('main');
    layout.refresh(main);
    const cards = [...main.querySelectorAll('.MuiCard-root')];
    expect(cards.map(c => c.hasAttribute('data-hhr-round-placeholder'))).toEqual([true, false, true, true, true]);

    cards[0].parentElement.innerHTML =
      '<section id="observationEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Evolución real</p></div></div></section>';
    layout.refresh(main);
    expect([...main.querySelectorAll('.MuiCard-root')].map(c => c.hasAttribute('data-hhr-round-placeholder')))
      .toEqual([false, false, true, true, true]);

    layout.clear();
    expect(main.querySelector('[data-hhr-round-placeholder]')).toBeNull();
  } finally {
    rects.mockRestore();
  }
});

it('agrupa lecturas geométricas antes de escrituras en pack() y coalesca watchContent por cuadro (DEC-087)', () => {
  const watchCalls = [];
  const origHub = globalThis.HhrDomObserverHub;
  vi.stubGlobal('HhrDomObserverHub', {
    watchElement: (target, cb, opts) => {
      watchCalls.push({ target, opts, cb });
      return () => {};
    },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection', 'Nota') +
      slot('shiftChangeEntrySection', '<textarea></textarea>') +
      slot('vitalSignsEntry', 'Signos') +
      slot('alertEntrySection', '<button>Archivar</button>') +
      '<div class="MuiGrid-item" id="t1"><section><div data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></div></section></div>' +
      '<div class="MuiGrid-item" id="t2"><section><div data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></div></section></div>' +
      '<div class="MuiGrid-item" id="t3"><section><div data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></div></section></div>' +
      '</div></main>';
    const main = document.querySelector('main');
    const ops = [];
    const tileEls = ['t1', 't2', 't3'].map(id => document.getElementById(id));
    const tileIds = new Set(['t1', 't2', 't3']);
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (tileIds.has(this.id)) ops.push('read:' + this.id);
      return { left: 0, right: 600, top: 0, bottom: 24, width: 120, height: 24 };
    });
    for (const tile of tileEls) {
      const origSet = tile.style.setProperty.bind(tile.style);
      vi.spyOn(tile.style, 'setProperty').mockImplementation((name, value, prio) => {
        if (name === '--hhr-round-tile' || name === '--hhr-round-tile-x') ops.push('write:' + tile.id + ':' + name);
        return origSet(name, value, prio);
      });
    }
    desktop.refresh(main);

    // Todas las lecturas de ancho/alto de tiles ocurren antes de la primera escritura de posición de tile.
    expect(tileEls.map(t => t.getAttribute('data-hhr-round-tile'))).toEqual(['lead', 'item', 'item']);
    const firstWriteIdx = ops.findIndex(item => item.startsWith('write:'));
    const lastReadIdx = ops.map((item, idx) => (item.startsWith('read:') ? idx : -1)).reduce((a, b) => Math.max(a, b), -1);
    expect(firstWriteIdx).toBeGreaterThan(0);
    expect(lastReadIdx).toBeLessThan(firstWriteIdx);

    // watchContent delega al hub con coalesce: 'raf'.
    expect(watchCalls.length).toBeGreaterThan(0);
    expect(watchCalls.every(call => call.opts?.coalesce === 'raf')).toBe(true);
    const timeline = Object.getOwnPropertyDescriptor(document, 'timeline');
    try {
      Object.defineProperty(document, 'timeline', { configurable:true, value:{currentTime:1} });
      ops.length = 0;
      watchCalls[0].cb();
      const once = ops.length;
      expect(once).toBeGreaterThan(0);
      for (const {cb} of watchCalls) cb();
      expect(ops.length).toBe(once);
      document.timeline.currentTime++;
      watchCalls[0].cb();
      expect(ops.length).toBeGreaterThan(once);
    } finally {
      rectSpy.mockRestore();
      if (timeline) Object.defineProperty(document, 'timeline', timeline);
      else delete document.timeline;
    }
  } finally {
    desktop.clear();
    if (origHub) vi.stubGlobal('HhrDomObserverHub', origHub);
    else delete globalThis.HhrDomObserverHub;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('DEC-168 separa la distribución de la pantalla y conserva las sangrías al abrir arriba o abajo', () => {
  const items = [{width:170, height:20, lead:true, labelOffset:90}, {width:150, height:24}, {width:120, height:20, lead:true, labelOffset:90}];
  const plan = (viewport, trigger = {top:400, bottom:428, height:28}) =>
    globalThis.HhrFichaRoundLayout.planTiles(items, 300, 16, 10, trigger, viewport);
  const down = plan(800), up = plan(450);
  expect(down.placements[1]).toEqual({x:106, top:32, wrap:true});
  expect(down.placements[2]).toEqual({x:16, top:62, wrap:false});
  expect(up.placements).toEqual(down.placements);
  expect(up.panel.offset + up.panel.height).toBe(-down.panel.offset);
  expect(plan(800, null).panel).toBeNull();
});

it('scopes sticky offsets to the current treatment sections and releases detached ones', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches:true, addEventListener() {}, removeEventListener() {} }));
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection','Nota') + slot('shiftChangeEntrySection','<textarea></textarea>') +
      slot('vitalSignsEntry','Signos') + slot('medicationEntrySection','A') +
      slot('procedureEntrySection','B') + '</div></main>';
    const main = document.querySelector('main');
    const offset = el => el.style.getPropertyValue('--hhr-table-top');
    const meds = main.querySelector('#medicationEntrySection');
    const procedures = main.querySelector('#procedureEntrySection');
    desktop.refresh(main);
    desktop.placeTableHeads(87);
    expect(offset(main.querySelector('[data-hhr-round="frame"]'))).toBe('');
    expect(offset(meds)).toBe('87px');
    expect(offset(procedures)).toBe('87px');
    const replacement = meds.cloneNode(false);
    replacement.removeAttribute('style');
    meds.replaceWith(replacement);
    desktop.refresh(main);
    expect(offset(replacement)).toBe('87px');
    desktop.placeTableHeads(64);
    expect(offset(meds)).toBe('');
    expect(offset(replacement)).toBe('64px');
    desktop.clear({keepTableTop:true});
    expect(offset(replacement)).toBe('');
    expect(offset(procedures)).toBe('');
    const nextMain = main.cloneNode(true);
    main.replaceWith(nextMain);
    const nextMeds = nextMain.querySelector('#medicationEntrySection');
    desktop.refresh(nextMain);
    expect(offset(nextMeds)).toBe('64px');
    desktop.placeTableHeads(76);
    expect(offset(nextMeds)).toBe('76px');
    desktop.clear();
    expect(offset(nextMeds)).toBe('');
    expect(offset(replacement)).toBe('');
    expect(offset(procedures)).toBe('');
    desktop.refresh(nextMain);
    expect(offset(nextMeds)).toBe('');
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
  }
});

it('no vuelve a medir el marco para ubicar detalles cuando solo hay cuidados y signos', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({matches:true, addEventListener() {}, removeEventListener() {}}));
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue({height:40});
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    const main = realSummary();
    desktop.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(frame.dataset.hhrRoundSide).toBe('care');
    const measure = vi.fn(() => ({height:40}));
    frame.getBoundingClientRect = measure;
    desktop.repack();
    expect(measure).not.toHaveBeenCalled();
  } finally {
    desktop.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it.each(['complete','navigate','leave','dismiss','off','mixed'])('only offers a guarded refresh for a delayed summary (%s)',scenario => {
  vi.useFakeTimers();
  const path = location.pathname;
  const html = document.documentElement;
  try {
    history.replaceState(null,'','/dashboard/encounter-list-nurse/7');
    html.dataset.hhrFichaTheme = 'compact';
    const main = realSummary();
    main.insertAdjacentHTML('afterbegin','<button role="tab" aria-selected="true" id="encounter-event-tab-summary">Resumen</button>');
    const frame = main.querySelector('.MuiGrid-container');
    const placeholder = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
    frame.insertAdjacentHTML('beforeend',realItem(placeholder));
    const marker = frame.querySelector('.MuiSkeleton-root');
    if (scenario === 'mixed') marker.insertAdjacentHTML('afterend','<p>Disponible</p>');
    layout.refresh(main);
    const notice = () => document.querySelector('.hhr-round-wait');
    vi.advanceTimersByTime(11999);
    expect(notice()).toBeNull();
    layout.refresh(main);
    if (scenario === 'navigate') history.replaceState(null,'','/dashboard/encounter-list-nurse/8');
    if (scenario === 'leave') main.querySelector('[role=tab]').setAttribute('aria-selected','false');
    if (scenario === 'off') html.dataset.hhrFichaTheme = 'off';
    vi.advanceTimersByTime(1);
    if (scenario === 'complete' || scenario === 'dismiss') {
      expect(notice().querySelector('[role=status]').textContent).toContain('siguen cargando');
      const button = notice().querySelector('button');
      const picker = '<span class="MuiPickersSectionList-sectionContent MuiPickersInputBase-sectionContent" contenteditable="true" tabindex="0"></span>';
      main.insertAdjacentHTML('beforeend','<form hidden>'+picker.repeat(16)+'</form>');
      button.click(); // An untrusted event must never navigate.
      expect(notice().textContent).toContain('siguen cargando');
      const field = main.querySelector('.MuiPickersSectionList-sectionContent');
      field.parentElement.hidden = false;
      if (scenario === 'complete') field.focus();
      else field.getClientRects = () => [{}];
      button.click();
      expect(notice().textContent).toContain('pendientes');
      field.parentElement.remove();
      notice().querySelector('[role=status]').textContent = '';
      html.dataset.hhrPendingSign = 'demo';
      button.click();
      expect(notice().textContent).toContain('pendientes');
      delete html.dataset.hhrPendingSign;
      notice().querySelector('[role=status]').textContent = '';
      main.insertAdjacentHTML('beforeend','<textarea hidden>Borrador</textarea>');
      button.click();
      expect(notice().textContent).toContain('pendientes');
      expect(main.querySelector('textarea').value).toBe('Borrador');
      if (scenario === 'complete') marker.remove();
      else notice().lastElementChild.click();
      layout.refresh(main);
      vi.advanceTimersByTime(15000);
    }
    expect(notice()).toBeNull();
  } finally {
    layout.clear();
    delete html.dataset.hhrFichaTheme;
    delete html.dataset.hhrPendingSign;
    history.replaceState(null,'',path);
    vi.useRealTimers();
  }
});

it.each(['overlap','swap','same card','hidden','late click','dismiss','dismiss overlapping'])(
  'times the wait per pending card, never per page (%s)', scenario => {
    vi.useFakeTimers();
    const path = location.pathname, html = document.documentElement;
    try {
      history.replaceState(null,'','/dashboard/encounter-list/7');
      html.dataset.hhrFichaTheme = 'compact';
      const main = realSummary();
      main.insertAdjacentHTML('afterbegin','<button role="tab" aria-selected="true" id="encounter-event-tab-summary">Resumen</button>');
      const frame = main.querySelector('.MuiGrid-container');
      const add = () => {
        frame.insertAdjacentHTML('beforeend',realItem('<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>'));
        return frame.lastElementChild;
      };
      const notice = () => document.querySelector('.hhr-round-wait');
      const first = add();
      layout.refresh(main);
      vi.advanceTimersByTime(7000);
      if (scenario === 'same card') {
        const bar = first.querySelector('.MuiSkeleton-root');
        bar.replaceWith(bar.cloneNode(true));
      } else if (scenario !== 'late click') add();
      if (scenario === 'hidden') first.setAttribute('aria-hidden','true');
      layout.refresh(main);
      vi.advanceTimersByTime(4000);
      if (scenario === 'swap') {
        first.remove();
        layout.refresh(main);
      }
      vi.advanceTimersByTime(1000);
      if (scenario === 'same card') {
        expect(notice()).not.toBeNull();
        return;
      }
      if (scenario === 'late click') {
        const reload = notice().querySelector('button');
        first.remove();
        add();
        reload.click();
        expect(notice()).toBeNull();
        return;
      }
      if (scenario === 'dismiss overlapping') {
        notice().lastElementChild.click();
        layout.refresh(main);
        vi.advanceTimersByTime(6999);
        expect(notice()).toBeNull();
        vi.advanceTimersByTime(1);
        expect(notice()).not.toBeNull();
        frame.lastElementChild.remove();
        layout.refresh(main);
        expect(notice()).toBeNull();
        vi.advanceTimersByTime(13000);
        expect(notice()).toBeNull();
        return;
      }
      if (scenario === 'overlap' || scenario === 'dismiss') {
        expect(notice()).not.toBeNull();
        if (scenario === 'dismiss') notice().lastElementChild.click();
        first.remove();
        layout.refresh(main);
      }
      expect(notice()).toBeNull();
      vi.advanceTimersByTime(6999);
      expect(notice()).toBeNull();
      vi.advanceTimersByTime(1);
      expect(document.querySelectorAll('.hhr-round-wait')).toHaveLength(1);
      layout.clear();
      expect(notice()).toBeNull();
    } finally {
      layout.clear();
      delete html.dataset.hhrFichaTheme;
      history.replaceState(null,'',path);
      vi.useRealTimers();
    }
  }
);

it('reuses pre-measured section visibility without extra layout queries during round mapping', () => {
  const main = realSummary();
  const realNote = main.querySelector('#observationEntrySection');
  const hiddenClone = realNote.cloneNode(true);
  hiddenClone.style.display = 'none';
  main.querySelector('.MuiGrid-container').prepend(hiddenClone);
  const visibility = globalThis.HhrFichaRoundMap.measureVisibility(main);
  const rectSpy = vi.spyOn(Element.prototype, 'getClientRects');
  const styleSpy = vi.spyOn(globalThis, 'getComputedStyle');
  try {
    const marks = globalThis.HhrFichaRoundMap.layout(main, visibility);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(styleSpy).not.toHaveBeenCalled();
    expect(marks.get(main.querySelector('.MuiGrid-container'))).toBe('frame');
    const noteSlot = [...marks].find(([, role]) => role === 'note')?.[0];
    expect(noteSlot?.contains(realNote)).toBe(true);
    expect(noteSlot?.contains(hiddenClone)).toBe(false);
  } finally {
    rectSpy.mockRestore();
    styleSpy.mockRestore();
  }
});

it('scopes --hhr-round-floor directly to #evolution without inheriting on the note wrapper and clears it on exit', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 10, height: 10 }]);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 400, bottom: 120, width: 400, height: 120 });
  const layout = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection', '<div class="MuiCard-root" id="evolution"><div class="MuiCardContent-root">Nota</div></div>') +
      slot('shiftChangeEntrySection', '<div class="MuiCard-root" id="shiftChangeObservation"><div class="MuiCardContent-root">Turno</div></div>') +
      slot('alertEntrySection', '<div class="MuiCard-root"><div class="MuiCardContent-root"><div class="MuiBox-root"><div>A</div></div></div></div>') +
      slot('vitalSignsEntry', '<div class="MuiCard-root">Signos</div>') + '</div></main>';
    const main = document.querySelector('main');
    const noteSlot = main.querySelector('#observationEntrySection').parentElement;
    const evoCard = main.querySelector('#evolution');
    const alertSlot = main.querySelector('#alertEntrySection').parentElement;
    layout.refresh(main);
    expect(noteSlot.style.getPropertyValue('--hhr-round-floor')).toBe('');
    expect(noteSlot.style.getPropertyValue('--hhr-round-need')).toBe('');
    expect(evoCard.style.getPropertyValue('--hhr-round-floor')).toContain('clamp(9rem');
    expect(alertSlot.style.getPropertyValue('--hhr-round-need')).not.toBe('');
    layout.clear();
    expect(evoCard.style.getPropertyValue('--hhr-round-floor')).toBe('');
    expect(alertSlot.style.getPropertyValue('--hhr-round-need')).toBe('');
  } finally {
    layout.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('recognizes a nursing MUI 9 Resumen whose core round cards render without EntrySection wrappers', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 100, height: 24 }]);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 400, bottom: 120, width: 400, height: 120 });
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    const gridItem = body => '<div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12">' + body + '</div>';
    document.body.innerHTML = '<main><div class="MuiStack-root">' +
      '<div class="MuiGrid-root MuiGrid-container MuiGrid-direction-xs-row MuiGrid-spacing-xs-2">' +
        gridItem('<section id="diagnosisEntrySection"><div id="diagnosisEntry" class="MuiPaper-root MuiCard-root" data-hhr-diagnosis-empty="">' +
          '<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Diagnóstico</span></div>' +
          '<div class="MuiCardContent-root"><p>Sin registros</p></div></div></section>') +
        gridItem('<section id="vitalSignEntryForm"><div class="MuiPaper-root MuiCard-root" data-hhr-reading="status-card">' +
          '<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Signos vitales</span></div>' +
          '<div class="MuiCardContent-root"><p>Sin signos</p></div></div></section>') +
        gridItem(realCard('evolution', 'Valoración', '<span class="MuiTypography-caption">Sin valoración registrada</span>')) +
        gridItem(realCard('alertEntries', 'Alertas', '<div class="MuiBox-root"><div>Alerta</div></div><div class="MuiStack-root">' +
          '<label data-hhr-reading-toggle="alert"><input type="checkbox">No reanimación</label></div>')) +
        gridItem('<div class="MuiGrid-root MuiGrid-container MuiGrid-direction-xs-row">' +
          gridItem(realCard('rest', 'Reposo', '<p>No se presenta un Reposo registrado para este paciente</p>')) +
          gridItem(realCard('nutritionOrder', 'Régimen', '<p><strong>Régimen:</strong> Común</p>')) + '</div>') +
        gridItem(realCard('shiftChangeObservation', 'Observaciones de entrega de turno', '<div class="MuiBox-root"></div>')) +
        gridItem(realSection('medicationEntrySection', 'medicationEntry', 'Fármacos', '<table><tbody><tr><td>A</td></tr></tbody></table>')) +
      '</div></div></main>';
    const main = document.querySelector('main');
    const original = main.innerHTML;
    desktop.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(frame).not.toBeNull();
    expect(frame.hasAttribute('data-hhr-round-columns')).toBe(true);
    expect(main.querySelector('[data-hhr-round="note"] #evolution')).not.toBeNull();
    expect(main.querySelector('[data-hhr-round="handoff"] #shiftChangeObservation')).not.toBeNull();
    expect(main.querySelector('[data-hhr-round="alerts"] #alertEntries')).not.toBeNull();
    expect(main.querySelector('[data-hhr-round="care"] #nutritionOrder')).not.toBeNull();
    expect(main.querySelector('#alertEntries [data-hhr-round-alert-toggle]')).not.toBeNull();
    expect(main.querySelector('[data-hhr-round="alerts"]').style.getPropertyValue('--hhr-round-need')).not.toBe('');
    expect(main.querySelector('#evolution').style.getPropertyValue('--hhr-round-floor')).toContain('clamp(9rem');

    desktop.clear();
    for (const el of main.querySelectorAll('[style=""]')) el.removeAttribute('style');
    expect(main.innerHTML).toBe(original);
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('falls back to unique settled card titles without extra layout reads and rejects ambiguous duplicates', () => {
  const card = (title, body) => '<div class="MuiGrid-root MuiGrid-direction-xs-row MuiGrid-grid-xs-12">' +
    '<section class="MuiBox-root"><div class="MuiPaper-root MuiCard-root">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">' + title +
    '</span></div></div><div class="MuiCardContent-root">' + body + '</div></div></section></div>';
  document.body.innerHTML = '<main><div class="MuiGrid-root MuiGrid-container">' +
    card('Valoración', '<p>Nota sin id</p>') +
    card('Observaciones de entrega de turno', '<p>Entrega sin id</p>') +
    card('Alertas', '<p>Alerta sin id</p>') +
    card('Signos vitales', '<p>PA 120/70</p>') +
    card('Reposo', '<p><strong>Reposo:</strong> Relativo</p>') +
    card('Régimen', '<p><strong>Régimen:</strong> Común</p>') + '</div></main>';
  const main = document.querySelector('main');
  const visibility = globalThis.HhrFichaRoundMap.measureVisibility(main);
  const rectSpy = vi.spyOn(Element.prototype, 'getClientRects');
  const styleSpy = vi.spyOn(globalThis, 'getComputedStyle');
  try {
    const marks = globalThis.HhrFichaRoundMap.layout(main, visibility);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(styleSpy).not.toHaveBeenCalled();
    expect(marks.get(main.querySelector('.MuiGrid-container'))).toBe('frame');
    expect([...marks.values()]).toEqual(expect.arrayContaining(['note', 'handoff', 'alerts', 'vitals', 'care']));

    // Duplicate visible card with the same title must fail closed rather than guessing.
    main.querySelector('.MuiGrid-container').insertAdjacentHTML('beforeend', card('Observaciones de entrega de turno', '<p>Duplicada</p>'));
    const duplicateMarks = globalThis.HhrFichaRoundMap.layout(main, globalThis.HhrFichaRoundMap.measureVisibility(main));
    expect(duplicateMarks.size).toBe(0);
  } finally {
    rectSpy.mockRestore();
    styleSpy.mockRestore();
  }
});

it('protege #medicationEntrySection envuelto y libera data-hhr-round-tile huérfano al poblarse Indicaciones Libres (DEC-183)', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 120, height: 24 }]);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 600, bottom: 24, width: 120, height: 24 });
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection', 'Nota') +
      slot('shiftChangeEntrySection', '<textarea></textarea>') +
      slot('vitalSignsEntry', 'Signos') +
      '<div class="MuiGrid-item"><div class="bridge-wrapper"><section id="medicationEntrySection"><div data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></div></section></div></div>' +
      '<div class="MuiGrid-item" id="free-slot" data-hhr-round-tile="item"><section id="freeIndicationEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><table><tbody><tr><td>Control cada 4 h</td></tr></tbody></table></div></div></section></div>' +
      '</div></main>';
    const main = document.querySelector('main');
    desktop.refresh(main);

    const medPeer = main.querySelector('#medicationEntrySection').closest('[data-hhr-round="peer"]');
    expect(medPeer).not.toBeNull();
    expect(medPeer.hasAttribute('data-hhr-round-medication')).toBe(true);
    expect(medPeer.hasAttribute('data-hhr-round-tile')).toBe(false);

    const freeSlot = document.getElementById('free-slot');
    expect(freeSlot.hasAttribute('data-hhr-round-tile')).toBe(false);
    expect(freeSlot.style.getPropertyValue('--hhr-round-tile')).toBe('');
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('asienta llegada en 32 ms en viewport estrecho y omite pack() intermedio mientras el stage vela skeletons (DEC-186)', () => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  let narrow = true;
  vi.stubGlobal('matchMedia', () => ({ get matches() { return !narrow; }, addEventListener() {}, removeEventListener() {} }));
  const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 16, top: 80, right: 600, bottom: 260, width: 584, height: 180,
  });
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 584, height: 180 }]);
  const layout = globalThis.HhrFichaRoundLayout.create();
  try {
    // 1. Viewport estrecho + paciente sin signos vitales (status-card): asienta en 32 ms aunque haya peers con skeleton.
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      '<div class="MuiGrid-item"><section id="diagnosisEntrySection"><div class="MuiCard-root"><div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Diagnóstico</span></div><div class="MuiCardContent-root"><table><thead><tr><th></th><th>Diagnóstico</th><th>Estado</th></tr></thead><tbody><tr><td></td><td>Dx</td><td>Confirmado</td></tr></tbody></table></div></div></section></div>' +
      '<div class="MuiGrid-item"><section id="observationEntrySection" data-hhr-ficha-summary-card="wide"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Nota</p></div></div></section></div>' +
      '<div class="MuiGrid-item"><section id="shiftChangeEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><textarea></textarea></div></div></section></div>' +
      '<div class="MuiGrid-item"><section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Sin alertas</p></div></div></section></div>' +
      '<div class="MuiGrid-item"><section id="vitalSignsEntry"><div data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></div></section></div>' +
      '<div class="MuiGrid-item"><section id="medicationEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></section></div>' +
      '</div></main>';
    const main = document.querySelector('main');
    layout.refresh(main);
    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
    vi.advanceTimersByTime(40);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(false);

    // 2. En desktop con stage activo (data-hhr-ficha-loading) y vitals aún en skeleton, pack() no fuerza lecturas de tiles.
    layout.clear();
    narrow = false;
    document.documentElement.setAttribute('data-hhr-ficha-loading', 'body');
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection', 'Nota') +
      slot('shiftChangeEntrySection', '<textarea></textarea>') +
      '<div class="MuiGrid-item"><section id="vitalSignsEntry"><div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></section></div>' +
      slot('alertEntrySection', '<p>Alerta</p>') +
      '</div></main>';
    rectSpy.mockClear();
    layout.refresh(document.querySelector('main'));
    expect(document.querySelector('[data-hhr-round="frame"]').hasAttribute('data-hhr-round-columns')).toBe(true);
    expect(rectSpy).not.toHaveBeenCalled();
  } finally {
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    layout.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('mantiene la ronda Compacta si faltan Entrega de turno y Alertas tras recargar con diagnóstico descartado (DEC-196)', () => {
  const observed = [];
  vi.stubGlobal('ResizeObserver', class {
    observe(el) { observed.push(el); }
    disconnect() {}
  });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 320, height: 120 }]);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, right: 320, bottom: 120, width: 320, height: 120,
  });
  const desktop = globalThis.HhrFichaRoundLayout.create();
  try {
    document.body.innerHTML = '<main><div class="MuiStack-root">' +
      '<div class="MuiGrid-item" id="rail"><div class="MuiGrid-container"><span>Evolución</span></div></div>' +
      '<div class="MuiGrid-container">' +
        '<div class="MuiGrid-item"><div class="MuiGrid-container">' +
          slot('estimatedDischargeSection', '<div id="estimatedDischarge">Alta</div>') +
          slot('observationEntrySection', '<div id="evolution" class="MuiCard-root"><div class="MuiCardHeader-root">' +
            '<span class="MuiCardHeader-title">Evolución</span></div><div class="MuiCardContent-root"><p>Nota</p></div></div>') +
        '</div></div>' +
        slot('vitalSignEntryForm', '<div class="MuiCard-root"><div class="MuiCardHeader-root">' +
          '<span class="MuiCardHeader-title">Signos vitales</span></div><div class="MuiCardContent-root"><p>PA 110/70</p></div></div>') +
        '<div class="MuiGrid-item"><div class="MuiGrid-container">' +
          slot('restEntrySection', '<div class="MuiCard-root"><div class="MuiCardContent-root"><p>Relativo</p></div></div>') +
          slot('nutritionOrderEntrySection', '<div class="MuiCard-root"><div class="MuiCardContent-root"><p>Común</p></div></div>') +
        '</div></div>' +
        slot('diagnosisEntrySection', '<div id="diagnosisEntry" class="MuiPaper-root" data-hhr-reading="status-card" data-hhr-diagnosis-empty="">' +
          '<div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Diagnóstico</span></div>' +
          '<div class="MuiCardContent-root"><p>Sin registros</p></div></div>') +
      '</div></div></main>';
    const main = document.querySelector('main');
    const original = main.innerHTML;
    desktop.refresh(main);

    const frame = main.querySelector('[data-hhr-round="frame"]');
    expect(frame).not.toBeNull();
    expect(frame.hasAttribute('data-hhr-round-columns')).toBe(true);
    const holds = frame.getAttribute('data-hhr-round-holds').split(' ');
    expect(holds).toContain('vitals');
    expect(holds).toContain('diagnosis');
    expect(holds).not.toContain('handoff');
    expect(holds).not.toContain('alerts');
    expect(document.getElementById('rail').hasAttribute('data-hhr-round-rail')).toBe(true);
    expect(observed.every(Boolean)).toBe(true);
    expect(document.getElementById('evolution').style.getPropertyValue('--hhr-round-floor')).not.toContain('NaN');

    // Llegada tardía de Alertas (aún sin Entrega) coloca Alertas en el tope derecho (offset vacío).
    frame.insertAdjacentHTML('beforeend', slot('alertEntrySection',
      '<div id="alertEntries" class="MuiCard-root"><div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Alertas</span></div>' +
      '<div class="MuiCardContent-root"><div class="MuiBox-root"><div>Alerta</div></div></div></div>'));
    desktop.refresh(main);
    expect(frame.getAttribute('data-hhr-round-holds').split(' ')).toContain('alerts');
    expect(frame.getAttribute('data-hhr-round-holds').split(' ')).not.toContain('handoff');
    expect(main.querySelector('[data-hhr-round="alerts"]').style.getPropertyValue('--hhr-round-offset')).toBe('');

    // Llegada tardía de Entrega completa la ronda normal con handoff.
    frame.insertAdjacentHTML('beforeend', slot('shiftChangeEntrySection',
      '<div id="shiftChangeObservation" class="MuiCard-root"><div class="MuiCardHeader-root">' +
      '<span class="MuiCardHeader-title">Observaciones de entrega de turno</span></div>' +
      '<div class="MuiCardContent-root"><textarea></textarea></div></div>'));
    desktop.refresh(main);
    expect(frame.getAttribute('data-hhr-round-holds').split(' ')).toContain('handoff');
    expect(main.querySelector('[data-hhr-round="handoff"] #shiftChangeObservation')).not.toBeNull();

    // Limpieza total al volver a Eloísa original.
    main.querySelector('#alertEntrySection').parentElement.remove();
    main.querySelector('#shiftChangeEntrySection').parentElement.remove();
    desktop.clear();
    for (const el of main.querySelectorAll('[style=""]')) el.removeAttribute('style');
    expect(main.innerHTML).toBe(original);
  } finally {
    desktop.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('falla cerrado sin nota o con un solo par insuficiente, y reconoce tarjetas MuiPaper-root sin lecturas extra (DEC-196)', () => {
  // Sin Evolución sigue sin reconocer la ronda.
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    slot('vitalSignEntryForm', '<div class="MuiCard-root">Signos</div>') +
    slot('alertEntrySection', '<div class="MuiCard-root">Alertas</div>') +
    slot('restEntrySection', '<div class="MuiCard-root">Reposo</div>') + '</div></main>';
  expect(globalThis.HhrFichaRoundMap.layout(document.querySelector('main')).size).toBe(0);

  // Nota acompañada de una sola sección (sin Entrega) no basta para inferir el marco.
  document.body.innerHTML = '<main><div class="MuiGrid-container">' +
    slot('observationEntrySection', '<div id="evolution" class="MuiCard-root">Nota</div>') +
    slot('vitalSignEntryForm', '<div class="MuiCard-root">Signos</div>') + '</div></main>';
  expect(globalThis.HhrFichaRoundMap.layout(document.querySelector('main')).size).toBe(0);

  // Tarjetas MuiPaper-root sin clase MuiCard-root (MUI 7/9) se reconocen por título con 0 lecturas de layout.
  const paperCard = (title, body) => '<div class="MuiGrid-root MuiGrid-grid-xs-12">' +
    '<section class="MuiBox-root"><div class="MuiPaper-root MuiPaper-elevation0">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">' + title +
    '</span></div></div><div class="MuiCardContent-root">' + body + '</div></div></section></div>';
  document.body.innerHTML = '<main><div class="MuiGrid-root MuiGrid-container">' +
    paperCard('Evolución', '<p>Nota sin MuiCard-root</p>') +
    paperCard('Signos vitales', '<p>PA 120/80</p>') +
    paperCard('Reposo', '<p><strong>Reposo:</strong> Relativo</p>') +
    paperCard('Régimen', '<p><strong>Régimen:</strong> Común</p>') + '</div></main>';
  const main = document.querySelector('main');
  const visibility = globalThis.HhrFichaRoundMap.measureVisibility(main);
  const rectSpy = vi.spyOn(Element.prototype, 'getClientRects');
  const styleSpy = vi.spyOn(globalThis, 'getComputedStyle');
  try {
    const marks = globalThis.HhrFichaRoundMap.layout(main, visibility);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(styleSpy).not.toHaveBeenCalled();
    expect(marks.get(main.querySelector('.MuiGrid-container'))).toBe('frame');
    expect([...marks.values()]).toEqual(expect.arrayContaining(['note', 'vitals', 'care']));
  } finally {
    rectSpy.mockRestore();
    styleSpy.mockRestore();
  }
});

it('jamás oculta un contenedor mixto con secciones pobladas, poda tiles obsoletos bajo velo de carga y blinda data-hhr-round-rail (DEC-202)', () => {
  const realMatch = window.matchMedia, realResize = globalThis.ResizeObserver;
  let localLayout = null;
  try {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    globalThis.ResizeObserver = class { observe() {} disconnect() {} };
    localLayout = globalThis.HhrFichaRoundLayout.create();

    const main = realSummary();
    const frame = main.querySelector('.MuiGrid-container');
    // 1. Un .MuiGrid-item que comparte una sección vacía con Indicaciones Libres pobladas jamás es data-hhr-round-empty ni tile.
    frame.insertAdjacentHTML('beforeend',
      '<div class="MuiGrid-item MuiGrid-grid-xs-12" id="mixed-peer">' +
        '<section id="ramEntrySection"><div class="MuiCard-root" data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></div></section>' +
        '<section id="freeIndicationEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><table><tbody><tr><td>Reposo absoluto</td></tr></tbody></table></div></div></section>' +
      '</div>' +
      '<div class="MuiGrid-item MuiGrid-grid-xs-12" id="recycled-slot" data-hhr-round-tile="item" data-hhr-round-state="none">' +
        '<section id="procedureOrderEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><table><tbody><tr><td>Curación diaria</td></tr></tbody></table></div></div></section>' +
      '</div>'
    );
    // 2. Un .MuiGrid-item > .MuiGrid-container clínico antes del frame JAMÁS se clasifica como data-hhr-round-rail.
    frame.insertAdjacentHTML('beforebegin',
      '<div class="MuiGrid-item" id="clinical-before"><div class="MuiGrid-container">' +
        '<section id="medicationEntrySection"><div class="MuiCard-root"><table><tbody><tr><td>Paracetamol</td></tr></tbody></table></div></section>' +
      '</div></div>'
    );

    // Simula velo activo de carga durante transición SPA: pack() omite geometría pero DEBE podar tiles obsoletos.
    document.documentElement.setAttribute('data-hhr-ficha-loading', 'body');
    const noteBody = main.querySelector('#observationEntrySection .MuiCardContent-root');
    noteBody.innerHTML = '<span class="MuiSkeleton-root"></span>';
    localLayout.refresh(main);

    const mixedPeer = document.getElementById('mixed-peer');
    const recycledSlot = document.getElementById('recycled-slot');
    const clinicalBefore = document.getElementById('clinical-before');
    expect(globalThis.HhrFichaRoundMap.isEmptyPeer(mixedPeer)).toBe(false);
    expect(mixedPeer.hasAttribute('data-hhr-round-empty')).toBe(false);
    expect(mixedPeer.hasAttribute('data-hhr-round-tile')).toBe(false);
    expect(recycledSlot.hasAttribute('data-hhr-round-tile')).toBe(false);
    expect(recycledSlot.hasAttribute('data-hhr-round-empty')).toBe(false);
    expect(clinicalBefore.hasAttribute('data-hhr-round-rail')).toBe(false);
  } finally {
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    localLayout?.clear();
    window.matchMedia = realMatch;
    globalThis.ResizeObserver = realResize;
  }
});

it('limpia overview/arrival en frame reutilizado SPA, protege Signos vitales en Gestión de cuidados y no oculta el grid con #estimatedDischargeSection solo (DEC-218)', () => {
  const realMatch = window.matchMedia, realResize = globalThis.ResizeObserver;
  const origPath = location.pathname;
  let localLayout = null;
  try {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    globalThis.ResizeObserver = class { observe() {} disconnect() {} };
    localLayout = globalThis.HhrFichaRoundLayout.create();

    // 1. Gestión de cuidados (/dashboard/encounter-list-nurse/:id): un ítem vacío previo a Valoración
    // corresponde al lugar de Signos vitales y JAMÁS debe marcarse como data-hhr-round="date" (display:none).
    window.history.replaceState(null, '', '/dashboard/encounter-list-nurse/101');
    document.body.innerHTML = '<main><div class="MuiGrid-container" id="nurse-grid">' +
      '<div class="MuiGrid-item MuiGrid-grid-xs-12" id="vitals-slot"></div>' +
      slot('observationEntrySection', 'Valoración de enfermería') +
      slot('shiftChangeEntrySection', 'Entrega de turno') +
      '</div></main>';
    const nurseMarks = globalThis.HhrFichaRoundMap.layout(document.querySelector('main'));
    expect(nurseMarks.get(document.getElementById('vitals-slot'))).not.toBe('date');

    // 2. Ficha médica: si #estimatedDischargeSection monta momentáneamente solo dentro de .MuiGrid-container,
    // branchOf debe frenar antes de .MuiGrid-container y jamás ocultar el contenedor entero.
    window.history.replaceState(null, '', '/dashboard/encounter-list/102');
    document.body.innerHTML = '<main><div class="MuiGrid-container" id="solo-date-grid">' +
      '<div class="MuiGrid-item MuiGrid-grid-xs-12" id="date-item"><section id="estimatedDischargeSection"></section></div>' +
      '</div></main>';
    const soloMarks = globalThis.HhrFichaRoundMap.layout(document.querySelector('main'));
    expect(soloMarks.get(document.getElementById('solo-date-grid'))).toBeUndefined();
    expect(soloMarks.get(document.getElementById('date-item'))).toBe('date');

    // 3. Reutilización del mismo frame entre paciente A (102) y paciente B (103):
    // debe limpiar data-hhr-round-overview="closed" de A y esperar mientras data-hhr-ficha-loading esté activo.
    const main = realSummary();
    const frame = main.querySelector('.MuiGrid-container');
    frame.setAttribute('data-hhr-round-overview', 'closed');
    localLayout.refresh(main);
    window.history.replaceState(null, '', '/dashboard/encounter-list/103');
    document.documentElement.setAttribute('data-hhr-ficha-loading', 'body');
    localLayout.refresh(main);
    expect(frame.hasAttribute('data-hhr-round-overview')).toBe(false);
    expect(frame.hasAttribute('data-hhr-round-arriving')).toBe(true);
  } finally {
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    window.history.replaceState(null, '', origPath);
    localLayout?.clear();
    window.matchMedia = realMatch;
    globalThis.ResizeObserver = realResize;
  }
});

it('omite ecos redundantes de ResizeObserver cuando borderBoxSize coincide con la geometría recién medida (DEC-226)', () => {
  let roCb = null;
  let localLayout = null;
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb) { roCb = cb; }
    observe() {}
    disconnect() {}
  });
  try {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, right: 500, bottom: 200, width: 500, height: 200,
    });
    document.body.innerHTML = '<main><div class="MuiGrid-container">' +
      slot('observationEntrySection', 'Nota') + slot('shiftChangeEntrySection', '<textarea></textarea>') +
      slot('vitalSignsEntry', 'Signos') + slot('alertEntrySection', '<button>Archivar</button>') +
      '</div></main>';
    const main = document.querySelector('main');
    const noteItem = document.getElementById('observationEntrySection').parentElement;
    localLayout = globalThis.HhrFichaRoundLayout.create();
    localLayout.refresh(main);
    expect(roCb).toBeTypeOf('function');
    expect(main.firstElementChild.hasAttribute('data-hhr-round-columns')).toBe(true);
    rectSpy.mockClear();

    // Spec-mandated initial ResizeObserver callback matching just-measured dimensions must NOT re-run pack().
    roCb([{ target: noteItem, borderBoxSize: [{ inlineSize: 500, blockSize: 200 }] }]);
    expect(rectSpy).not.toHaveBeenCalled();

    // Genuine height growth triggers a synchronous pack() pass.
    roCb([{ target: noteItem, borderBoxSize: [{ inlineSize: 500, blockSize: 248 }] }]);
    expect(rectSpy).toHaveBeenCalled();
  } finally {
    localLayout?.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
