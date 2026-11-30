// Eloísa's green bar: the name first, the patient's data under it, and the RUN copied with a click.
// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/ficha/hhr-ficha-patient-bar.js';

const pair = (label, value) => `<div class="MuiStack-root"><span class="MuiTypography-caption">${label}</span><span class="MuiTypography-caption">: ${value}</span></div>`;
afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.useRealTimers(); });

it('marca el paciente y sus datos, copia el RUN con un clic y devuelve la barra como estaba', async () => {
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + pair('Diagnóstico', 'Dato de prueba') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI R1') + pair('Fecha de Ingreso', '12-11-2026') + '</div></div></div></header>';
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);
  const fields = [...document.querySelectorAll('[data-hhr-bar-field]')].map(el => el.getAttribute('data-hhr-bar-field'));
  expect(fields).toEqual(['run', 'location', 'admission']);
  const run = document.querySelector('[data-hhr-copy-run]');
  expect([run.getAttribute('role'), run.getAttribute('tabindex'), run.title]).toEqual(['button', '0', 'Copiar RUN']);
  run.click();
  await vi.waitFor(() => expect(run.hasAttribute('data-hhr-copied')).toBe(true));
  expect(writeText).toHaveBeenCalledWith('11111111');
  bar.clear();
  expect(document.querySelector('[data-hhr-bar],[data-hhr-bar-field],[data-hhr-copy-run],[role],[tabindex],[title]')).toBeNull();
});

it('en Gestión de cuidados reconoce «Número de Identificación» y «Días», y copia la identificación tal como está escrita', async () => {
  // A passport is never read as a RUN (AGENTS.md): it is copied as written, and the button says «identificación».
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('Número de Identificación', 'XQ12K34ZW') + pair('Diagnóstico', 'Dato de prueba') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI R1') + pair('Fecha de Ingreso', '12-11-2026') + pair('Días', '17') + '</div></div></div></header>';
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);
  expect([...document.querySelectorAll('[data-hhr-bar-field]')].map(el => el.getAttribute('data-hhr-bar-field'))).toEqual(['id', 'location', 'admission', 'days']);
  const id = document.querySelector('[data-hhr-copy-run]');
  expect(id.title).toBe('Copiar identificación');
  id.click();
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('XQ12K34ZW'));
  bar.clear();
  expect(document.querySelector('[data-hhr-bar],[data-hhr-bar-field],[data-hhr-copy-run],[role],[tabindex],[title]')).toBeNull();
});

it('dibuja la identificación sin su rótulo, nombra la fecha de la sala, pone la edad junto al nombre y marca las herramientas', async () => {
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><div class="MuiStack-root"><div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div></div></div>' +
    '<div class="MuiStack-root">' + pair('Número de Identificación', 'XQ12K34ZW') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI R1') + pair('Fecha de Ingreso', '12-11-2026') + '</div>' +
    '<div class="MuiStack-root">' + pair('Días', '17') + '<span class="MuiTypography-caption"><label>14-11-2026</label></span></div>' +
    '<button aria-label="Ver más información"><svg></svg></button><button aria-label="Gestor documental"><svg></svg></button><button aria-label="Aislamiento"><svg></svg></button></div></div></header>';
  const bar = globalThis.HhrFichaPatientBar;
  // The age comes from the patient's header, read once for the episode of the page.
  history.replaceState(null, '', '/dashboard/encounter-list-nurse/7');
  const readHeader = vi.fn(async () => ({ patient: { age: '71 años' } }));
  // The count of documents goes through the ficha's way to the worker, only the number.
  const send = vi.fn(async () => ({ ok: true, count: 3 }));
  bar.useHeader(readHeader, send);
  bar.refresh(true);
  await vi.waitFor(() => expect(document.querySelector('p.MuiTypography-root').getAttribute('data-hhr-bar-age')).toBe('(71 años)'));
  bar.refresh(true);
  expect(readHeader).toHaveBeenCalledTimes(1);
  expect(readHeader).toHaveBeenCalledWith('7');
  expect(send).toHaveBeenCalledWith({ type: 'RAYEN_PATIENT_DOCUMENT_MANAGER_REQUEST', encId: '7', operation: 'count' });
  expect(document.querySelector('[data-hhr-bar-tool="documents"]').getAttribute('data-hhr-bar-count')).toBe('3');
  expect(document.querySelector('[data-hhr-copy-run]').getAttribute('data-hhr-bar-text')).toBe('XQ12K34ZW');
  const since = document.querySelector('[data-hhr-bar-field="since"]');
  expect([since?.textContent, since?.hasAttribute('data-hhr-bar-same')]).toEqual(['14-11-2026', false]);
  expect([...document.querySelectorAll('[data-hhr-bar-tool]')].map(el => el.getAttribute('data-hhr-bar-tool'))).toEqual(['more', 'documents', 'isolation']);
  // The same day as the admission says nothing more.
  document.querySelector('label').textContent = '12-11-2026';
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-field="since"]').hasAttribute('data-hhr-bar-same')).toBe(true);
  bar.clear();
  expect(document.querySelector('[data-hhr-bar-text],[data-hhr-bar-age],[data-hhr-bar-tool],[data-hhr-bar-field]')).toBeNull();
  bar.useHeader(null);
  history.replaceState(null, '', '/');
});
