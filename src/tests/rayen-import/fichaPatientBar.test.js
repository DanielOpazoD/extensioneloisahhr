// Eloísa's green bar: the name first, the patient's data under it, and the RUN copied with a click.
// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/message-contract.js';
import '../../../extension/clinico/clinical-assessment-clock.js';
import '../../../extension/ficha/hhr-ficha-allergy-modal.js';
import '../../../extension/ficha/hhr-ficha-patient-bar.js';

const pair = (label, value) => `<div class="MuiStack-root"><span class="MuiTypography-caption">${label}</span><span class="MuiTypography-caption">: ${value}</span></div>`;
afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.useRealTimers(); });

it('marca el paciente y sus datos, copia el RUN con un clic y devuelve la barra como estaba', async () => {
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + pair('Diagnóstico', 'Dato de prueba') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI Neo 2 Neo2') + pair('Fecha de Ingreso', '12-11-2026') + '</div></div></div></header>';
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);
  const fields = [...document.querySelectorAll('[data-hhr-bar-field]')].map(el => el.getAttribute('data-hhr-bar-field'));
  expect(fields).toEqual(['run', 'location', 'admission']);
  const location = document.querySelector('[data-hhr-bar-field="location"]');
  expect(location.dataset.hhrBedCaption).toBe('Cama: Neo2');
  expect(location.textContent).toBe('Ubicación: AMQI Neo 2 Neo2');
  const run = document.querySelector('[data-hhr-copy-run]');
  expect([run.getAttribute('role'), run.getAttribute('tabindex'), run.title]).toEqual(['button', '0', 'Copiar RUN']);
  run.click();
  await vi.waitFor(() => expect(run.hasAttribute('data-hhr-copied')).toBe(true));
  expect(writeText).toHaveBeenCalledWith('11111111');
  bar.clear();
  expect(location.hasAttribute('data-hhr-bed-caption')).toBe(false);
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
  const readHeader = vi.fn(async () => ({ patient: { age: '71 años, 2 meses, 3 días', bed: 'R1' } }));
  // The count of documents goes through the ficha's way to the worker, only the number.
  const send = vi.fn(async () => ({ ok: true, count: 3 }));
  bar.useHeader(readHeader, send);
  bar.refresh(true);
  await vi.waitFor(() => expect(document.querySelector('p.MuiTypography-root').getAttribute('data-hhr-bar-age')).toBe('(71 años)'));
  bar.refresh(true);
  expect(readHeader).toHaveBeenCalledTimes(1);
  expect(readHeader).toHaveBeenCalledWith('7');
  expect(send).toHaveBeenCalledWith({ type: 'RAYEN_PATIENT_DOCUMENT_MANAGER_REQUEST', encId: '7', operation: 'count' });
  const location = document.querySelector('[data-hhr-bar-field="location"]');
  expect(location.dataset.hhrBedCaption).toBe('Cama: R1');
  location.lastElementChild.textContent = ': AMQI Nuevo H2C1';
  bar.refresh(true);
  expect(location.dataset.hhrBedCaption).toBe('Cama: H2C1');
  location.lastElementChild.textContent = ': Sin ubicación';
  bar.refresh(true);
  expect(location.hasAttribute('data-hhr-bed-caption')).toBe(false);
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

it('acorta la edad de la cabecera en los cortes de paciente pediátrico y recién nacido (DEC-055)', () => {
  const { formatAge } = globalThis.HhrFichaPatientBar;
  expect([
    '4 años, 0 meses, 1 día', '3 años, 10 meses, 24 días', '1 año, 1 mes, 2 días', '1 año, 0 meses, 0 días',
    '0 años, 8 meses, 1 día', '0 años, 2 meses, 0 días', '0 años, 0 meses, 12 días', '0 días', 'Sin dato',
  ].map(age => formatAge(age))).toEqual([
    '4 años', '3 años, 10 meses', '1 año, 1 mes', '1 año', '8 meses, 1 día', '2 meses', '12 días', '0 días', 'Sin dato',
  ]);
  expect(formatAge('0 años, 1 mes, 0 días', '2026-02-05', new Date('2026-03-06T02:00:00Z'))).toBe('28 días');
  expect(formatAge('0 años, 1 mes, -2 días', '2026-01-31', new Date('2026-03-01T13:00:00Z'))).toBe('29 días');
  expect(formatAge('0 años, 1 mes, 2 días', '2026-02-05', new Date('2026-03-07T13:00:00Z'))).toBe('1 mes, 2 días');
  // Sin texto de edad, calcula directo desde birthDate con los mismos cortes DEC-055.
  expect(formatAge('', '2026-02-15', new Date('2026-03-01T13:00:00Z'))).toBe('14 días');
  expect(formatAge('', '2025-10-05', new Date('2026-03-07T13:00:00Z'))).toBe('5 meses, 2 días');
  expect(formatAge('', '2024-01-05', new Date('2026-03-07T13:00:00Z'))).toBe('2 años, 2 meses');
  expect(formatAge('', '1989-06-15', new Date('2026-12-02T13:00:00Z'))).toBe('37 años');
});

it('reutiliza la pista cosmética HHR_PATIENT_HEADER_HINT para edad y cama sin duplicar readHeader', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-02T14:00:00Z'), toFake: ['Date'] });
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI H2C1') + '</div>' +
    '<button aria-label="Gestor documental"><svg></svg></button></div></div></header>';
  history.replaceState(null, '', '/dashboard/encounter-list/88');
  const readHeader = vi.fn(async () => ({ patient: { age: '99 años', bed: 'FALLBACK' } }));
  const send = vi.fn(async () => ({ ok: true, count: 2 }));
  const bar = globalThis.HhrFichaPatientBar;
  bar.useHeader(readHeader, send);

  window.dispatchEvent(new MessageEvent('message', {
    source: window,
    origin: window.location.origin,
    data: { type: 'HHR_PATIENT_HEADER_HINT', encId: '88', bed: 'H2C1', birthDate: '1989-06-15', estimatedAge: 37, ageUnit: 'años' },
  }));
  bar.refresh(true);

  expect(document.querySelector('p.MuiTypography-root').getAttribute('data-hhr-bar-age')).toBe('(37 años)');
  expect(document.querySelector('[data-hhr-bar-field="location"]').dataset.hhrBedCaption).toBe('Cama: H2C1');
  expect(readHeader).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-bar-tool="documents"]').getAttribute('data-hhr-bar-count')).toBe('2'));

  bar.clear();
  bar.useHeader(null);
  history.replaceState(null, '', '/');
});

it('oculta Alergias y RAM pobladas del flujo inline, abre modal optimizado desde la barra verde, soporta pestañas/Escape/diálogo nativo y revierte en original (DEC-063, DEC-197)', () => {
  vi.useFakeTimers();
  const bar = globalThis.HhrFichaPatientBar;
  const headerHtml = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI R1') + pair('Fecha de Ingreso', '01-12-2026') + '</div></div></div></header>';
  history.replaceState(null, '', '/dashboard/encounter-list/501');

  // 1. Estados vacíos, negativos o en skeleton no muestran etiqueta ni ocultan la tarjeta inline.
  document.body.innerHTML = headerHtml + '<main>' +
    '<div class="MuiGrid-item" id="slot-allergy"><section id="allergyEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>No presenta alergias registradas</p></div></div></section></div>' +
    '<div class="MuiGrid-item" id="slot-ram"><section id="ramEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></section></div>' +
    '</main>';
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-allergy]')).toBeNull();
  expect(document.getElementById('slot-allergy')?.hasAttribute('data-hhr-allergy-dock')).toBe(false);
  expect(document.getElementById('allergyEntrySection')?.hasAttribute('data-hhr-allergy-modal')).toBe(false);

  // 2. Con Alergias y RAM en tabla, proyecta la píldora en la barra verde y oculta ambas tarjetas del flujo inline.
  const summaryHtml = '<button role="tab" id="encounter-event-tab-summary">Resumen</button>' +
    '<div class="MuiGrid-item" id="slot-allergy"><section id="allergyEntrySection"><div class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Alergias</span></div></div>' +
    '<div class="MuiCardContent-root">' +
    '<table><tbody><tr><td>01-12-2026</td><td>Penicilina</td><td>Rash cutáneo</td></tr>' +
    '<tr><td>01-12-2026</td><td>AINEs</td><td>Broncoespasmo</td></tr></tbody></table></div></div></section></div>' +
    '<div class="MuiGrid-item" id="slot-ram"><section id="ramEntrySection"><div class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">RAM</span></div></div>' +
    '<div class="MuiCardContent-root">' +
    '<table><tbody><tr><td>Dipirona</td><td>Hipotensión</td></tr></tbody></table></div></div></section></div>';
  document.body.innerHTML = headerHtml + '<main>' + summaryHtml + '</main>';
  bar.refresh(true);
  const pill = document.querySelector('[data-hhr-bar-allergy]');
  expect(pill).not.toBeNull();
  expect(pill.textContent).toBe('Alergias (2) · RAM');
  expect(pill.title).toContain('Penicilina, AINEs');
  expect(pill.title).toContain('Dipirona');
  expect(pill.getAttribute('aria-haspopup')).toBe('dialog');
  expect(pill.getAttribute('aria-expanded')).toBe('false');
  expect(pill.parentElement?.getAttribute('data-hhr-bar')).toBe('patient');
  expect(pill.previousElementSibling?.matches('div.MuiStack-root')).toBe(true);
  const allergySlot = document.getElementById('slot-allergy');
  const allergySection = document.getElementById('allergyEntrySection');
  const ramSlot = document.getElementById('slot-ram');
  const ramSection = document.getElementById('ramEntrySection');
  expect(allergySlot?.getAttribute('data-hhr-allergy-dock')).toBe('closed');
  expect(allergySection?.getAttribute('data-hhr-allergy-modal')).toBe('closed');
  expect(ramSlot?.getAttribute('data-hhr-allergy-dock')).toBe('closed');
  expect(ramSection?.getAttribute('data-hhr-allergy-modal')).toBe('closed');
  expect(document.querySelector('[data-hhr-allergy-backdrop]')).toBeNull();

  // 3. Clic en la píldora abre el modal con contexto del paciente, selector Alergias/RAM y foco en cerrar.
  pill.click();
  expect(pill.getAttribute('aria-expanded')).toBe('true');
  expect(allergySlot?.getAttribute('data-hhr-allergy-dock')).toBe('open');
  expect(allergySection?.getAttribute('data-hhr-allergy-modal')).toBe('open');
  expect(allergySection?.hasAttribute('data-hhr-allergy-modal-tabs')).toBe(true);
  expect(allergySection?.querySelector('[data-hhr-allergy-context]')?.getAttribute('data-hhr-allergy-context'))
    .toBe('Paciente Sintético · 2 registros');
  expect(ramSection?.getAttribute('data-hhr-allergy-modal')).toBe('closed');
  expect(document.querySelector('[data-hhr-allergy-backdrop]')).not.toBeNull();
  const closeBtn = document.querySelector('[data-hhr-allergy-close]');
  expect(document.activeElement).toBe(closeBtn);

  // 3b. Con ambos presentes, el selector en el encabezado cambia entre Alergias y RAM sin reparentar nodos.
  const ramTab = document.querySelector('[data-hhr-allergy-tab="ramEntrySection"]');
  expect(ramTab?.textContent).toBe('RAM');
  ramTab.click();
  expect(ramSection?.getAttribute('data-hhr-allergy-modal')).toBe('open');
  expect(ramSection?.querySelector('[data-hhr-allergy-context]')?.getAttribute('data-hhr-allergy-context'))
    .toBe('Paciente Sintético · 1 registro');
  expect(allergySection?.getAttribute('data-hhr-allergy-modal')).toBe('closed');

  // 3c. Mientras haya un diálogo nativo de Eloísa encima (Ver/Archivar), Escape y el velo no cierran el modal de alergias.
  const muiDialog = document.createElement('div');
  muiDialog.className = 'MuiModal-root';
  muiDialog.setAttribute('role', 'dialog');
  document.body.append(muiDialog);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  document.querySelector('[data-hhr-allergy-backdrop]').click();
  expect(ramSection?.getAttribute('data-hhr-allergy-modal')).toBe('open');
  muiDialog.remove();

  // 3d. Sin diálogo encima, Escape cierra el modal y devuelve el foco a la píldora roja.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(ramSection?.getAttribute('data-hhr-allergy-modal')).toBe('closed');
  expect(document.querySelector('[data-hhr-allergy-backdrop]')).toBeNull();
  expect(pill.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(pill);

  // 4. Al cambiar a Plan de tratamiento (sin #allergyEntrySection en DOM) en el mismo episodio, persiste la píldora;
  //    al hacer clic vuelve a Resumen y abre automáticamente el modal en cuanto se monta la sección.
  const tabClicks = vi.fn(() => {
    document.querySelector('main').innerHTML = summaryHtml;
  });
  document.querySelector('main').innerHTML = '<button role="tab" id="encounter-event-tab-summary">Resumen</button><div id="plan">Plan</div>';
  document.getElementById('encounter-event-tab-summary').addEventListener('click', tabClicks);
  bar.refresh(true);
  const persisted = document.querySelector('[data-hhr-bar-allergy]');
  expect(persisted?.textContent).toBe('Alergias (2) · RAM');
  persisted.click();
  expect(tabClicks).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(100);
  expect(document.getElementById('allergyEntrySection')?.getAttribute('data-hhr-allergy-modal')).toBe('open');
  expect(document.querySelector('[data-hhr-allergy-backdrop]')).not.toBeNull();

  // 5. Al navegar a otro episodio sin alergias, se cierra el modal y se limpia la píldora de inmediato.
  history.replaceState(null, '', '/dashboard/encounter-list/502');
  document.querySelector('main').innerHTML = '<div id="plan">Plan nuevo</div>';
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-allergy]')).toBeNull();
  expect(document.querySelector('[data-hhr-allergy-backdrop],[data-hhr-allergy-chrome]')).toBeNull();

  // 6. Al salir a Eloísa original se retira la píldora, el velo y los atributos de ocultamiento inline sin residuos.
  document.querySelector('main').innerHTML =
    '<div class="MuiGrid-item" id="slot-latex"><section id="allergyEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Látex</p></div></div></section></div>';
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-allergy]')?.textContent).toBe('Alergias');
  expect(document.getElementById('slot-latex')?.getAttribute('data-hhr-allergy-dock')).toBe('closed');
  document.querySelector('[data-hhr-bar-allergy]').click();
  expect(document.getElementById('allergyEntrySection')?.getAttribute('data-hhr-allergy-modal')).toBe('open');

  // 7. Si el usuario archiva la última alergia mientras el modal está abierto, el modal se cierra y la sección vuelve a su flujo vacío.
  document.querySelector('#allergyEntrySection .MuiCardContent-root').innerHTML = '<p>No presenta alergias registradas</p>';
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-allergy],[data-hhr-allergy-backdrop],[data-hhr-allergy-chrome]')).toBeNull();
  expect(document.getElementById('slot-latex')?.hasAttribute('data-hhr-allergy-dock')).toBe(false);
  expect(document.getElementById('allergyEntrySection')?.hasAttribute('data-hhr-allergy-modal')).toBe(false);

  // 8. Reversión completa en Eloísa original cuando el modal está abierto.
  document.querySelector('#allergyEntrySection .MuiCardContent-root').innerHTML = '<p>Látex</p>';
  bar.refresh(true);
  document.querySelector('[data-hhr-bar-allergy]').click();
  expect(document.getElementById('allergyEntrySection')?.getAttribute('data-hhr-allergy-modal')).toBe('open');
  bar.clear();
  expect(document.querySelector('[data-hhr-bar-allergy],[data-hhr-allergy-backdrop],[data-hhr-allergy-chrome]')).toBeNull();
  expect(document.getElementById('slot-latex')?.hasAttribute('data-hhr-allergy-dock')).toBe(false);
  expect(document.getElementById('allergyEntrySection')?.hasAttribute('data-hhr-allergy-modal')).toBe(false);
  history.replaceState(null, '', '/');
});

it('proyecta «No reanimación» y «Sin validar» en la barra verde, persiste entre pestañas, navega al hacer clic y limpia al salir (DEC-080)', () => {
  vi.useFakeTimers();
  const bar = globalThis.HhrFichaPatientBar;
  const headerHtml = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI H1C1') + pair('Fecha de Ingreso', '01-12-2026') + '</div></div></div></header>';
  history.replaceState(null, '', '/dashboard/encounter-list/601');

  // 1. Con DNR marcado, alergia y tratamiento sin validar, proyecta las 3 píldoras en orden al final de la fila 2 (DEC-095).
  document.body.innerHTML = headerHtml + '<main>' +
    '<button role="tab" id="encounter-event-tab-summary">Resumen</button>' +
    '<section id="allergyEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Látex</p></div></div></section>' +
    '<section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<label data-hhr-resuscitation-toggle=""><input type="checkbox" checked> No reanimación</label></div></div></section>' +
    '<section id="medicationEntrySection"><div class="MuiCard-root">' +
    '<div class="MuiCardHeader-root"><div class="MuiCardHeader-action"><button type="button" data-hhr-reading="order-validate">Validar tratamiento</button></div></div>' +
    '<div class="MuiCardContent-root"><div class="MuiBox-root" data-hhr-reading="order-validator" data-hhr-state="attention">' +
    '<span class="MuiTypography-caption">Médico validador:</span><span class="MuiTypography-caption"></span></div><table></table></div></div></section>' +
    '</main>';
  bar.refresh(true);

  const metaGroups = document.querySelectorAll('[data-hhr-bar="patient"] > div.MuiStack-root:not(:first-child)');
  const allergyPill = document.querySelector('[data-hhr-bar-allergy]');
  const dnrPill = document.querySelector('[data-hhr-bar-dnr]');
  const unvalPill = document.querySelector('[data-hhr-bar-unvalidated]');
  expect([allergyPill?.textContent, dnrPill?.textContent, unvalPill?.textContent]).toEqual(['Alergias', 'No reanimación', 'Sin validar']);
  expect(allergyPill.previousElementSibling).toBe(metaGroups[metaGroups.length - 1]);
  expect(dnrPill.previousElementSibling).toBe(allergyPill);
  expect(unvalPill.previousElementSibling).toBe(dnrPill);

  // 2. Clic en «No reanimación» desplaza a Alertas con realce de alarma.
  const alerts = document.getElementById('alertEntrySection');
  alerts.scrollIntoView = vi.fn();
  dnrPill.click();
  expect(alerts.scrollIntoView).toHaveBeenCalledTimes(1);
  expect(alerts.getAttribute('data-hhr-bar-flash')).toBe('alarm');

  // 3. Clic en «Sin validar» desplaza a Fármacos y enfoca «Validar tratamiento».
  const meds = document.getElementById('medicationEntrySection');
  meds.scrollIntoView = vi.fn();
  unvalPill.click();
  expect(meds.scrollIntoView).toHaveBeenCalledTimes(1);
  expect(meds.getAttribute('data-hhr-bar-flash')).toBe('attention');
  expect(document.activeElement?.getAttribute('data-hhr-reading')).toBe('order-validate');

  // 4. Persiste en Plan de tratamiento (sin Resumen en DOM) dentro del mismo episodio.
  const tabClicks = vi.fn();
  document.querySelector('main').innerHTML = '<button role="tab" id="encounter-event-tab-summary">Resumen</button><div id="plan">Plan</div>';
  document.getElementById('encounter-event-tab-summary').addEventListener('click', tabClicks);
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-dnr]')?.textContent).toBe('No reanimación');
  expect(document.querySelector('[data-hhr-bar-unvalidated]')?.textContent).toBe('Sin validar');
  document.querySelector('[data-hhr-bar-unvalidated]').click();
  expect(tabClicks).toHaveBeenCalledTimes(1);

  // 5. Al desmarcar DNR y validar tratamiento en Resumen, ambas píldoras desaparecen.
  document.querySelector('main').innerHTML =
    '<section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<label data-hhr-resuscitation-toggle=""><input type="checkbox"> No reanimación</label></div></div></section>' +
    '<section id="medicationEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<div class="MuiBox-root"><span class="MuiTypography-caption">Médico validador:</span>' +
    '<span class="MuiTypography-caption">Profesional Sintético - (04-12-2026)</span></div><table></table></div></div></section>';
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-bar-dnr]')).toBeNull();
  expect(document.querySelector('[data-hhr-bar-unvalidated]')).toBeNull();

  // 6. Al salir a Eloísa original limpia todo.
  bar.clear();
  expect(document.querySelector('[data-hhr-bar-allergy],[data-hhr-bar-dnr],[data-hhr-bar-unvalidated]')).toBeNull();
  history.replaceState(null, '', '/');
});

it('oculta contadores en cero o vacíos de Aislamiento y Notificaciones, manteniendo solo avisos activos >= 1 (DEC-081)', () => {
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + '</div>' +
    '<button aria-label="Aislamiento"><span class="MuiBadge-root"><svg></svg><span class="MuiBadge-badge">0</span></span></button>' +
    '<button aria-label="Add an alarm"><span class="MuiBadge-root"><svg></svg><span class="MuiBadge-badge"></span></span></button>' +
    '</div></div></header>';
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);
  const isoBadge = document.querySelector('[data-hhr-bar-tool="isolation"] .MuiBadge-badge');
  const alarmBadge = document.querySelector('[data-hhr-bar-tool="alarm"] .MuiBadge-badge');
  expect(isoBadge.hasAttribute('data-hhr-bar-badge-zero')).toBe(true);
  expect(alarmBadge.hasAttribute('data-hhr-bar-badge-zero')).toBe(true);

  isoBadge.textContent = '2';
  bar.refresh(true);
  expect(isoBadge.hasAttribute('data-hhr-bar-badge-zero')).toBe(false);

  bar.clear();
  expect(document.querySelector('[data-hhr-bar-badge-zero]')).toBeNull();
});

it('deduplica contenedores anidados al leer alergias sin escaneo cuadrático (DEC-089)', () => {
  history.replaceState(null, '', '/dashboard/encounter-list/777');
  document.body.innerHTML =
    '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + '</div>' +
    '</div></div></header>' +
    '<main><section id="allergyEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<ul><li class="MuiListItem-root"><p class="MuiTypography-root">Alérgeno Alfa</p></li>' +
    '<li class="MuiListItem-root"><div class="MuiTypography-root"><span class="MuiTypography-root">Alérgeno Beta</span></div></li></ul>' +
    '</div></div></section></main>';
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);
  const pill = document.querySelector('[data-hhr-bar-allergy]');
  expect(pill?.textContent).toContain('Alergias (2)');
  expect(pill?.getAttribute('title') || '').toContain('Alérgeno Alfa');
  expect(pill?.getAttribute('title') || '').toContain('Alérgeno Beta');
  bar.clear();
  history.replaceState(null, '', '/');
});

it('oculta ícono DNR duplicado y Trazabilidad en barra verde, cambia Fecha de Ingreso por FI y agrupa herramientas (DEC-093)', () => {
  history.replaceState(null, '', '/dashboard/encounter-list/808');
  document.body.innerHTML =
    '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI Neo 1 Neo1') + pair('Fecha de Ingreso', '28-11-2026') + '</div>' +
    '<div class="MuiStack-root">' + pair('Días', '05') + '</div>' +
    '<button type="button" aria-label="Ver más información"><svg></svg></button>' +
    '<button type="button" aria-label="Aislamiento"><svg></svg></button>' +
    '<form class="MuiStack-root"><button type="submit" aria-label="Trazabilidad del paciente"><svg></svg></button></form>' +
    '<span class="MuiBox-root"><svg aria-label="Orden de no reanimación" data-testid="WarningAmberIcon"></svg></span>' +
    '<button type="button" aria-label="Gestor documental"><svg></svg></button>' +
    '</div></div></header><main></main>';
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);

  // 1. «Fecha de Ingreso» se abrevia visualmente a «FI» conservando el texto nativo y tooltip descriptivo.
  const admission = document.querySelector('[data-hhr-bar-field="admission"]');
  expect(admission?.firstElementChild?.getAttribute('data-hhr-bar-label')).toBe('FI');
  expect(admission?.firstElementChild?.textContent).toBe('Fecha de Ingreso');
  expect(admission?.title).toBe('Fecha de ingreso');

  // 2. El ícono nativo duplicado «Orden de no reanimación» queda marcado para ocultarse y activa la píldora roja.
  const nativeDnrWrapper = document.querySelector('[data-hhr-bar-native-dnr]');
  expect(nativeDnrWrapper?.matches('span.MuiBox-root')).toBe(true);
  expect(document.querySelector('[data-hhr-bar-dnr]')?.textContent).toBe('No reanimación');

  // 3. Trazabilidad y su <form> quedan marcados para ocultarse de la barra; «Ver más información» inicia el grupo de herramientas.
  expect(document.querySelector('[data-hhr-bar-tool="trace"]')).not.toBeNull();
  expect(document.querySelector('form[data-hhr-bar-tool-host="trace"]')).not.toBeNull();
  const moreBtn = document.querySelector('[data-hhr-bar-tool="more"]');
  expect(moreBtn?.hasAttribute('data-hhr-bar-tools-start')).toBe(true);
  expect(moreBtn?.title).toBe('Ver más información y trazabilidad');
  // 5 elementos visibles en fila 2: RUN, Cama, píldora No reanimación, FI, Días.
  expect(document.querySelector('[data-hhr-bar="patient"]')?.style.getPropertyValue('--hhr-bar-cols')).toBe('5');

  // 4. Al salir a «Eloísa original» se limpia cada atributo, estilo y píldora sin residuos.
  bar.clear();
  expect(document.querySelector(
    '[data-hhr-bar-native-dnr],[data-hhr-bar-tool-host],[data-hhr-bar-tools-start],[data-hhr-bar-label],[data-hhr-bar-dnr]'
  )).toBeNull();
  expect(document.querySelector('#menu-app-bar-element .MuiToolbar-root > .MuiStack-root')?.getAttribute('style')).toBeNull();
  history.replaceState(null, '', '/');
});

it('ignora un clúster de cuenta derecho sin datos de paciente dentro de #menu-app-bar-element (DEC-094)', () => {
  document.body.innerHTML =
    '<header id="menu-app-bar-element" class="MuiAppBar-root"><div class="MuiToolbar-root">' +
    '<span>Lista de trabajo</span>' +
    '<div class="MuiStack-root"><button type="button" aria-label="add an alarm"></button>' +
    '<button type="button" aria-controls="menu-appbar"><span>Cuenta</span></button></div>' +
    '</div></header>';
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);
  expect(document.querySelector('[data-hhr-patient-header],[data-hhr-bar="patient"]')).toBeNull();
  bar.clear();
});

it('oculta «Nombre Social» en la barra verde sin tocar el nombre legal ni reservar columnas y revierte en Eloísa original (DEC-119)', () => {
  // Forma 1: línea independiente bajo el nombre dentro del primer MuiStack-root (como la barra real).
  document.body.innerHTML =
    '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root">' +
    '<div class="MuiStack-root"><svg data-testid="MaleIcon"></svg><div class="MuiStack-root"><p class="MuiTypography-root">Paciente Legal Sintético</p></div></div>' +
    '<span class="MuiTypography-caption" id="social-inline">Nombre Social: Alias</span>' +
    '</div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + pair('Nombre Social', 'Alias Dos') + '</div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI R2') + pair('Fecha de Ingreso', '07-12-2026') + '</div>' +
    '</div></div></header>';
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);

  expect(document.getElementById('social-inline')?.hasAttribute('data-hhr-bar-social-name')).toBe(true);
  const socialPair = [...document.querySelectorAll('[data-hhr-bar-social-name]')].find(el => el.id !== 'social-inline');
  expect(socialPair?.textContent).toBe('Nombre Social: Alias Dos');
  // Nunca oculta el nombre legal ni su contenedor, ni cuenta «Nombre Social» en --hhr-bar-cols (RUN, Ubicación, FI = 3).
  expect(document.querySelector('p.MuiTypography-root')?.closest('[data-hhr-bar-social-name]')).toBeNull();
  expect(document.querySelector('[data-hhr-bar="patient"]')?.style.getPropertyValue('--hhr-bar-cols')).toBe('3');

  // Reversión limpia en «Eloísa original».
  bar.clear();
  expect(document.querySelector('[data-hhr-bar-social-name]')).toBeNull();
});

it('mantiene el DNR nativo envuelto en MuiStack oculto y ancla «No reanimación» junto a los metadatos, nunca entre herramientas (DEC-131)', () => {
  history.replaceState(null, '', '/dashboard/encounter-list/912');
  document.body.innerHTML =
    '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><div class="MuiStack-root"><svg data-testid="FemaleIcon"></svg>' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético Dos</p></div></div></div>' +
    '<div class="MuiStack-root" id="meta-run">' + pair('RUN', '22222222') +
    '<div class="MuiStack-root" data-hhr-bar-diagnosis=""><span class="MuiTypography-caption">Diagnóstico</span>' +
    '<span class="MuiTypography-caption">: Diagnóstico sintético</span></div></div>' +
    '<div class="MuiStack-root" id="meta-stay">' + pair('Ubicación', 'AMQI H1C2') + pair('Fecha de Ingreso', '28-11-2026') + '</div>' +
    '<div class="MuiStack-root" id="meta-days">' + pair('Días', '10') + '</div>' +
    '<button type="button" aria-label="Ver más información"><svg></svg></button>' +
    '<button type="button" id="isolation-button" aria-label="Aislamiento"><svg></svg></button>' +
    '<form class="MuiStack-root"><button type="submit" aria-label="Trazabilidad del paciente"><svg></svg></button></form>' +
    '<div class="MuiStack-root" id="native-dnr-stack"><svg aria-label="Paciente con orden de no reanimación" data-testid="WarningAmberIcon"></svg></div>' +
    '<button type="button" id="gestor-documental-button" aria-label="Gestor documental"><svg></svg></button>' +
    '</div></div></header><main></main>';
  const bar = globalThis.HhrFichaPatientBar;
  bar.refresh(true);

  // 1. El MuiStack nativo del ícono DNR se marca para ocultarse y NO se marca como bloque de metadatos.
  const nativeDnrStack = document.getElementById('native-dnr-stack');
  expect(nativeDnrStack?.hasAttribute('data-hhr-bar-native-dnr')).toBe(true);
  expect(nativeDnrStack?.hasAttribute('data-hhr-bar-meta')).toBe(false);
  expect([...document.querySelectorAll('[data-hhr-bar-meta]')].map(el => el.id)).toEqual(['meta-run', 'meta-stay', 'meta-days']);

  // 2. La píldora «No reanimación» queda justo tras «Días», ANTES de «Ver más información» (nunca entre Aislamiento y Documentos).
  const dnrPill = document.querySelector('[data-hhr-bar-dnr]');
  const metaDays = document.getElementById('meta-days');
  const moreBtn = document.querySelector('[data-hhr-bar-tool="more"]');
  expect(dnrPill?.textContent).toBe('No reanimación');
  expect(dnrPill?.previousElementSibling).toBe(metaDays);
  expect(dnrPill?.nextElementSibling).toBe(moreBtn);
  // 5 columnas en fila 2: RUN, Cama, FI, Días, píldora No reanimación (sin contar Diagnóstico ni DNR nativo).
  expect(document.querySelector('[data-hhr-bar="patient"]')?.style.getPropertyValue('--hhr-bar-cols')).toBe('5');

  // 3. Fallback: si el ícono DNR en la zona de herramientas no trae aria-label ni data-testid pero Alertas marca DNR, también se oculta.
  history.replaceState(null, '', '/dashboard/encounter-list/913');
  nativeDnrStack.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2L1 21h22z"></path></svg>';
  document.querySelector('main').innerHTML =
    '<section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<label data-hhr-resuscitation-toggle=""><input type="checkbox" checked> No reanimación</label></div></div></section>';
  bar.refresh(true);
  expect(nativeDnrStack?.hasAttribute('data-hhr-bar-native-dnr')).toBe(true);
  expect(nativeDnrStack?.hasAttribute('data-hhr-bar-meta')).toBe(false);
  expect(document.querySelector('[data-hhr-bar-dnr]')?.previousElementSibling).toBe(metaDays);

  // 4. Reversión limpia al volver a Eloísa original.
  bar.clear();
  expect(document.querySelector('[data-hhr-bar-meta],[data-hhr-bar-native-dnr],[data-hhr-bar-dnr]')).toBeNull();
  history.replaceState(null, '', '/');
});

it('ignora respuestas de la primera visita en una vuelta A-B-A', async () => {
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Prueba</p></div>' +
    '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI R1') + '</div>' +
    '<button aria-label="Gestor documental"><svg></svg></button></div></div></header>';
  const bar = globalThis.HhrFichaPatientBar, headers = [], counts = [];
  bar.useHeader(() => new Promise(done => headers.push(done)), () => new Promise(done => counts.push(done)));
  try {
    for (const id of [901,902,901]) {
      history.replaceState(null, '', '/dashboard/encounter-list/' + id);
      bar.refresh(true);
    }
    headers[2]({patient:{age:'31 años'}});
    counts[2]({count:2});
    await Promise.resolve();
    headers[0]({patient:{age:'30 años'}});
    counts[0]({count:1});
    await Promise.resolve();
    expect(document.querySelector('[data-hhr-bar-age]')?.dataset.hhrBarAge).toBe('(31 años)');
    expect(document.querySelector('[data-hhr-bar-count]')?.dataset.hhrBarCount).toBe('2');
  } finally { bar.clear(); bar.useHeader(null, null); }
});

it('detecta No reanimación en tarjeta directa #alertEntries sin contenedor #alertEntrySection', () => {
  history.replaceState(null, '', '/dashboard/encounter-list-nurse/905');
  document.body.innerHTML =
    '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
    '<div class="MuiStack-root">' + pair('RUN', '11111111') + '</div>' +
    '</div></div></header><main><div id="alertEntries" class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<label><input type="checkbox" checked> No reanimación</label></div></div></main>';
  const bar = globalThis.HhrFichaPatientBar;
  try {
    bar.refresh(true);
    expect(document.querySelector('[data-hhr-bar-dnr]')?.textContent).toBe('No reanimación');
    bar.clear();
    expect(document.querySelector('[data-hhr-bar-dnr]')).toBeNull();
  } finally { bar.clear(); history.replaceState(null, '', '/'); }
});

it('no dispara readHeader ni readCount mientras la cabecera está en skeleton y aprovecha HHR_PATIENT_HEADER_HINT al montar (DEC-186)', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-02T14:00:00Z'), toFake: ['Date'] });
  history.replaceState(null, '', '/dashboard/encounter-list/920');
  document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root">' +
    '<span class="MuiSkeleton-root"></span></div></header>';
  const readHeader = vi.fn(async () => ({ patient: { age: '99 años', bed: 'FALLBACK' } }));
  const send = vi.fn(async () => ({ ok: true, count: 4 }));
  const bar = globalThis.HhrFichaPatientBar;
  bar.useHeader(readHeader, send);
  try {
    // 1. Mientras la barra muestra skeleton (sin stack de paciente), no duplica peticiones.
    bar.refresh(true);
    expect(readHeader).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    // 2. Eloísa entrega patientHeaderData (hint) y luego monta la barra real -> 0 readHeader extra, 1 solo count.
    window.dispatchEvent(new MessageEvent('message', {
      source: window,
      origin: window.location.origin,
      data: { type: 'HHR_PATIENT_HEADER_HINT', encId: '920', bed: 'H1C1', birthDate: '1986-06-15', estimatedAge: 40, ageUnit: 'años' },
    }));
    document.body.innerHTML = '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
      '<div class="MuiStack-root"><p class="MuiTypography-root">Paciente Sintético</p></div>' +
      '<div class="MuiStack-root">' + pair('Ubicación', 'AMQI H1C1') + '</div>' +
      '<button aria-label="Gestor documental"><svg></svg></button></div></div></header>';
    bar.refresh(true);
    expect(readHeader).not.toHaveBeenCalled();
    expect(document.querySelector('p.MuiTypography-root')?.getAttribute('data-hhr-bar-age')).toBe('(40 años)');
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-bar-tool="documents"]')?.getAttribute('data-hhr-bar-count')).toBe('4'));
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    bar.clear();
    bar.useHeader(null, null);
    history.replaceState(null, '', '/');
  }
});

it('impide contaminación A->B bajo data-hhr-ficha-loading o relevo de cabecera, limpia DNR nativo y salta a Resumen por texto (DEC-190)', () => {
  vi.useFakeTimers();
  const bar = globalThis.HhrFichaPatientBar;
  const makeHeader = (name, run, withNativeDnr = false) =>
    '<header id="menu-app-bar-element"><div class="MuiToolbar-root"><div class="MuiStack-root">' +
    `<div class="MuiStack-root"><p class="MuiTypography-root">${name}</p></div>` +
    `<div class="MuiStack-root">${pair('RUN', run)}</div>` +
    (withNativeDnr ? '<span class="MuiBox-root"><svg aria-label="Orden de no reanimación" data-testid="WarningAmberIcon"></svg></span>' : '') +
    '</div></div></header>';
  try {
    // 1. Paciente A (930) con Alergia y DNR nativo.
    history.replaceState(null, '', '/dashboard/encounter-list/930');
    document.body.innerHTML = makeHeader('Paciente Alfa', '11111111', true) + '<main>' +
      '<section id="allergyEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><p>Penicilina</p></div></div></section></main>';
    bar.refresh(true);
    expect(document.querySelector('[data-hhr-bar-allergy]')?.textContent).toBe('Alergias');
    expect(document.querySelector('[data-hhr-bar-dnr]')?.textContent).toBe('No reanimación');

    // 2. Navega a Paciente B (931) mientras data-hhr-ficha-loading sigue activo y el DOM aún tiene a Paciente A: 0 píldoras heredadas.
    document.documentElement.setAttribute('data-hhr-ficha-loading', '');
    history.replaceState(null, '', '/dashboard/encounter-list/931');
    bar.refresh(true);
    expect(document.querySelector('[data-hhr-bar-allergy]')).toBeNull();
    expect(document.querySelector('[data-hhr-bar-dnr]')).toBeNull();
    document.documentElement.removeAttribute('data-hhr-ficha-loading');

    // 3. Aun si un tick leyera DOM previo antes del relevo de cabecera, al cambiar nombre/RUN a Paciente B se purga la caché.
    bar.refresh(true);
    expect(document.querySelector('[data-hhr-bar-allergy]')?.textContent).toBe('Alergias');
    document.body.innerHTML = makeHeader('Paciente Beta', '22222222', false) +
      '<main><button role="tab">Resumen</button><div id="plan">Plan</div></main>';
    bar.refresh(true);
    expect(document.querySelector('[data-hhr-bar-allergy]')).toBeNull();
    expect(document.querySelector('[data-hhr-bar-dnr]')).toBeNull();

    // 4. DNR derivado solo del ícono nativo se limpia al desaparecer dicho ícono; clic sin id en tab Resumen usa plain() sin ReferenceError.
    document.body.innerHTML = makeHeader('Paciente Beta', '22222222', true) +
      '<main><button role="tab" id="tab-no-id">Resumen</button><div id="plan">Plan</div></main>';
    const tabClicks = vi.fn();
    document.getElementById('tab-no-id').addEventListener('click', tabClicks);
    bar.refresh(true);
    const dnrPill = document.querySelector('[data-hhr-bar-dnr]');
    expect(dnrPill?.textContent).toBe('No reanimación');
    dnrPill.click();
    expect(tabClicks).toHaveBeenCalledTimes(1);
    document.body.innerHTML = makeHeader('Paciente Beta', '22222222', false) + '<main><div id="plan">Plan</div></main>';
    bar.refresh(true);
    expect(document.querySelector('[data-hhr-bar-dnr]')).toBeNull();
  } finally {
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    bar.clear();
    history.replaceState(null, '', '/');
  }
});
