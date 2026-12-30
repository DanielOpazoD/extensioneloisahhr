// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/ficha/hhr-ficha-patient-switcher.js';

const bar = `<header id="menu-app-bar-element" class="MuiAppBar-root"><div class="MuiToolbar-root"><div class="MuiStack-root">
  <div class="MuiStack-root"><div class="MuiStack-root"><svg></svg><div class="MuiStack-root"><p class="MuiTypography-root">Paciente Actual</p></div></div></div>
  <div class="MuiStack-root"><div class="MuiStack-root"><span class="MuiTypography-root">Diagnóstico</span><span class="MuiTypography-root">: ficticio</span></div></div>
</div></div></header>`;
const roster = [
  {encounterId:'101', name:'Paciente Actual', room:'Sala 1', bed:'Cama 1'},
  {encounterId:'102', name:'Otra Persona Ficticia', room:'Sala 2', bed:'Cama 4'},
  {encounterId:'x', name:'Sin episodio', room:'', bed:''},
];
afterEach(() => { document.body.innerHTML = ''; window.history.replaceState(null, '', '/'); });

it('lleva a la misma vista de otro episodio', () => {
  const { hrefFor } = globalThis.HhrFichaPatientSwitcher;
  expect(hrefFor('102', '/dashboard/encounter-list/101')).toBe('/dashboard/encounter-list/102');
  expect(hrefFor('102', '/dashboard/encounter-list-nurse/101/')).toBe('/dashboard/encounter-list-nurse/102/');
  expect(hrefFor('102', '/dashboard/encounter-list')).toBeNull();
});

it('abre con el nombre del paciente la lista de hospitalizados, la filtra y la cierra con Escape', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list-nurse/101');
  document.body.innerHTML = bar;
  const readRoster = vi.fn(async () => ({ok:true, patients:roster}));
  const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster });
  switcher.refresh('101', true);
  const name = document.querySelector('[data-hhr-patient-switch]');
  expect(name.textContent).toBe('Paciente Actual');
  expect([name.getAttribute('role'), name.getAttribute('aria-haspopup'), name.getAttribute('aria-expanded')]).toEqual(['button', 'dialog', 'false']);
  // Pointing at the name reads the list before it is pressed.
  name.dispatchEvent(new Event('pointerenter'));
  expect(readRoster).toHaveBeenCalledTimes(1);
  name.click();
  await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-patient-switcher] a')).toHaveLength(2));
  const links = [...document.querySelectorAll('[data-hhr-patient-switcher] a')];
  // The bed alone places a patient: its code already names the room.
  expect(links.map(link => link.querySelector('.hhr-switch-place').textContent)).toEqual(['Cama 1', 'Cama 4']);
  expect(links.map(link => [link.getAttribute('href'), link.getAttribute('aria-current')])).toEqual([
    ['/dashboard/encounter-list-nurse/101', 'page'], ['/dashboard/encounter-list-nurse/102', null]]);
  const search = document.querySelector('[data-hhr-patient-switcher] input');
  expect(document.activeElement).toBe(search);
  const status = document.querySelector('.hhr-switch-status');
  expect(status.textContent).toBe('Actual · 1 de 2');
  search.value = 'cama 1';
  search.dispatchEvent(new Event('input'));
  expect(status.textContent).toBe('Actual · 1 de 1');
  search.value = 'cama 4';
  search.dispatchEvent(new Event('input'));
  expect([...document.querySelectorAll('[data-hhr-patient-switcher] a .hhr-switch-name')].map(el => el.textContent)).toEqual(['Otra Persona Ficticia']);
  expect(status.textContent).toBe('1 paciente');
  expect(document.querySelector('[data-hhr-switch-patient]')).toBe(links[1]);
  search.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true}));
  expect(document.activeElement).toBe(links[1]);
  links[1].dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
  expect(document.querySelector('[data-hhr-patient-switcher]')).toBeNull();
  expect(document.activeElement).toBe(name);
  // The roster is read once a minute, not on every opening.
  name.click();
  await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-patient-switcher] a')).toHaveLength(2));
  expect(readRoster).toHaveBeenCalledTimes(1);
  switcher.clear();
  expect(document.querySelector('[data-hhr-patient-switcher],[data-hhr-patient-switch],[role="button"]')).toBeNull();
});

it('dice cuando la lista no está disponible y no toma el nombre fuera de una ficha', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar;
  const readRoster = vi.fn(async () => ({error:'Sin sesión de Eloísa.'}));
  const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster });
  switcher.refresh('101', true);
  document.querySelector('[data-hhr-patient-switch]').click();
  await vi.waitFor(() => expect(document.querySelector('.hhr-switch-status').textContent).toBe('Sin sesión de Eloísa. Reintentar'));
  // It reads as every notice of the extension: its reason in words, then «Reintentar».
  expect([document.querySelector('.hhr-switch-status').hasAttribute('data-hhr-notice'),
    document.querySelector('[data-hhr-switch-retry]').hasAttribute('data-hhr-notice-action')]).toEqual([true, true]);
  const search = document.querySelector('[data-hhr-patient-switcher] input');
  search.value = 'abc';
  search.dispatchEvent(new Event('input'));
  document.querySelector('[data-hhr-switch-retry]').click();
  expect(document.activeElement).toBe(search);
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-switch-retry]')).not.toBeNull());
  expect(readRoster).toHaveBeenCalledTimes(2);
  switcher.clear();
  window.history.replaceState(null, '', '/dashboard/encounter-list');
  switcher.refresh('', true);
  expect(document.querySelector('[data-hhr-patient-switch]')).toBeNull();
});

it('solo muestra el selector por nombre y precalienta el destino al apuntar', async () => {
  const three = [
    { encounterId: '101', name: 'Primero', room: 'H1', bed: 'H1C1' },
    { encounterId: '102', name: 'Segundo', room: 'H1', bed: 'H1C2' },
    { encounterId: '103', name: 'Tercero', room: 'H2', bed: 'H2C1' },
  ];
  window.history.replaceState(null, '', '/dashboard/encounter-list/102');
  document.body.innerHTML = bar;
  const readRoster = vi.fn(async () => ({ ok: true, patients: three }));
  const postWarmup = vi.fn();
  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster, postWarmup, navigate });
  switcher.refresh('102', true);

  expect(document.querySelector('[data-hhr-round-nav],[data-hhr-round-step],.hhr-round-position')).toBeNull();
  expect(readRoster).not.toHaveBeenCalled();
  window.history.replaceState(null, '', '/dashboard/encounter-list/103');
  switcher.refresh('103', true);

  // Al apuntar a un paciente en la lista desplegable también precalienta ese episodio, nunca el actual.
  postWarmup.mockClear();
  document.querySelector('[data-hhr-patient-switch]').click();
  await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-switch-patient]')).toHaveLength(3));
  const items = [...document.querySelectorAll('[data-hhr-switch-patient]')];
  items[2].dispatchEvent(new Event('pointerenter'));
  expect(postWarmup).not.toHaveBeenCalled();
  items[0].dispatchEvent(new Event('pointerenter'));
  expect(postWarmup).toHaveBeenCalledWith({ type: 'HHR_WARMUP_ENCOUNTER', encId: '101' });

  switcher.clear();
  expect(document.querySelector('[data-hhr-round-nav],[data-hhr-round-nav-host]')).toBeNull();
});

it('permite Alt+Shift+Flechas entre camas y se bloquea en campos de texto, diálogos o cambios pendientes sin firmar', async () => {
  const three = [
    { encounterId: '101', name: 'Primero', room: 'H1', bed: 'H1C1' },
    { encounterId: '102', name: 'Segundo', room: 'H1', bed: 'H1C2' },
    { encounterId: '103', name: 'Tercero', room: 'H2', bed: 'H2C1' },
  ];
  window.history.replaceState(null, '', '/dashboard/encounter-list/102');
  document.body.innerHTML = bar + '<main><textarea id="draft"></textarea></main>';
  const readRoster = vi.fn(async () => ({ ok: true, patients: three }));
  const postWarmup = vi.fn();
  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster, postWarmup, navigate });
  switcher.refresh('102', true);

  // 1. Bloqueado cuando el foco está en un textarea.
  const draft = document.getElementById('draft');
  draft.focus();
  draft.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await Promise.resolve();
  expect(navigate).not.toHaveBeenCalled();
  draft.blur();

  // 2. Con snackbar de cambios pendientes sin firmar, Alt+Shift+Flecha no navega y abre el resguardo con foco en «Revisar firma».
  const snackbar = document.createElement('div');
  snackbar.className = 'MuiSnackbar-root';
  snackbar.innerHTML = '<div class="MuiSnackbarContent-root" role="alert">Tienes cambios pendientes</div>';
  document.body.append(snackbar);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-pending-guard]')).not.toBeNull());
  expect(navigate).not.toHaveBeenCalled();
  expect(document.activeElement?.getAttribute('data-hhr-guard-action')).toBe('review');
  snackbar.remove();
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-pending-guard]')).toBeNull());

  // 3. Bloqueado cuando hay un diálogo abierto.
  const dlg = document.createElement('div');
  dlg.setAttribute('role', 'dialog');
  document.body.append(dlg);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await Promise.resolve();
  expect(navigate).not.toHaveBeenCalled();
  dlg.remove();

  // 4. Libre: Alt+Shift+ArrowRight avanza al episodio 103 y Alt+Shift+ArrowLeft retrocede al 101.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/103'));
  expect(postWarmup).toHaveBeenCalledWith({ type: 'HHR_WARMUP_ENCOUNTER', encId: '103' });

  navigate.mockClear();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/101'));

  switcher.clear();
});

it('muestra aviso «Sin firmar» en la barra superior y pide confirmación antes de cambiar de paciente con cambios pendientes (DEC-079)', async () => {
  const two = [
    { encounterId: '101', name: 'Paciente A', room: 'H1', bed: 'H1C1' },
    { encounterId: '102', name: 'Paciente B', room: 'H1', bed: 'H1C2' },
  ];
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  const reviewClicked = vi.fn();
  document.body.innerHTML = bar +
    '<main><div class="MuiSnackbar-root"><div class="MuiSnackbarContent-root" data-hhr-pending-changes="bar" role="alert">' +
    '<div data-hhr-pending-changes="actions"><button type="button" data-hhr-confirm-action="continue">Terminar</button></div></div></div></main>';
  document.querySelector('[data-hhr-confirm-action="continue"]').addEventListener('click', reviewClicked);
  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: two }),
    navigate,
  });
  switcher.refresh('101', true);

  // Aparece el aviso compacto «Sin firmar» y al pulsarlo lleva a revisar firma.
  const pill = document.querySelector('[data-hhr-round-pending]');
  expect(pill?.textContent).toBe('Sin firmar');
  pill.click();
  expect(reviewClicked).toHaveBeenCalledTimes(1);

  document.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', shiftKey:true, altKey:true, bubbles:true }));
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-pending-guard]')).not.toBeNull());
  expect(navigate).not.toHaveBeenCalled();
  expect(document.activeElement?.getAttribute('data-hhr-guard-action')).toBe('review');

  // Pulsar «Revisar firma» cierra el resguardo y abre la firma nativa.
  document.querySelector('[data-hhr-guard-action="review"]').click();
  expect(document.querySelector('[data-hhr-pending-guard]')).toBeNull();
  expect(reviewClicked).toHaveBeenCalledTimes(2);
  expect(navigate).not.toHaveBeenCalled();

  // Desde la lista desplegable también resguarda y permite «Cambiar igual» explícitamente.
  document.querySelector('[data-hhr-patient-switch]').click();
  await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-switch-patient]')).toHaveLength(2));
  document.querySelectorAll('[data-hhr-switch-patient]')[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-pending-guard]')).not.toBeNull());
  expect(navigate).not.toHaveBeenCalled();
  document.querySelector('[data-hhr-guard-action="leave"]').click();
  expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/102');

  // Al desaparecer los cambios pendientes, desaparece la píldora «Sin firmar».
  document.querySelector('[data-hhr-pending-changes="bar"]').closest('.MuiSnackbar-root').remove();
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-round-pending]')).toBeNull());

  switcher.clear();
});

it('resguarda cierre o recarga de pestaña (beforeunload) solo con cambios pendientes y sin doble confirmación al elegir «Cambiar igual» (DEC-080)', async () => {
  const two = [
    { encounterId: '101', name: 'Paciente A', room: 'H1', bed: 'H1C1' },
    { encounterId: '102', name: 'Paciente B', room: 'H1', bed: 'H1C2' },
  ];
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar + '<main></main>';
  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: two }),
    navigate,
  });
  switcher.refresh('101', true);

  // Sin cambios pendientes, beforeunload no interrumpe la salida.
  const cleanUnload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(cleanUnload);
  expect(cleanUnload.defaultPrevented).toBe(false);

  // Con cambios pendientes activos, beforeunload solicita confirmación nativa del navegador.
  const snackbar = document.createElement('div');
  snackbar.className = 'MuiSnackbar-root';
  snackbar.innerHTML = '<div class="MuiSnackbarContent-root" data-hhr-pending-changes="bar" role="alert">Cambios pendientes</div>';
  document.querySelector('main').append(snackbar);
  const guardedUnload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(guardedUnload);
  expect(guardedUnload.defaultPrevented).toBe(true);

  // Al confirmar explícitamente «Cambiar igual» desde Alt+Shift+→, omite el segundo aviso de beforeunload.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-pending-guard]')).not.toBeNull());
  document.querySelector('[data-hhr-guard-action="leave"]').click();
  expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/102');
  const confirmedUnload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(confirmedUnload);
  expect(confirmedUnload.defaultPrevented).toBe(false);

  // Al apagar la vista (Eloísa original), retira el resguardo de beforeunload.
  switcher.clear();
  const offUnload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(offUnload);
  expect(offUnload.defaultPrevented).toBe(false);
});

it('usa navegación SPA con confirmación y respaldo a location.assign, tanto en ‹/› como en la lista desplegable (DEC-096)', async () => {
  vi.useFakeTimers();
  try {
    const { spaNavigate } = globalThis.HhrFichaPatientSwitcher;
    const fallback = vi.fn();
    const posted = [];

    // 1. Con ACK handled:true del mundo MAIN, no invoca fallback de recarga dura.
    spaNavigate('/dashboard/encounter-list/202', {
      fallback,
      post: payload => {
        posted.push(payload);
        window.dispatchEvent(new MessageEvent('message', {
          source: window,
          origin: window.location.origin,
          data: { type: 'HHR_SPA_NAVIGATE_ACK', reqId: payload.reqId, handled: true },
        }));
      },
    });
    vi.advanceTimersByTime(200);
    expect(posted[0]).toMatchObject({ type: 'HHR_SPA_NAVIGATE', href: '/dashboard/encounter-list/202' });
    expect(fallback).not.toHaveBeenCalled();

    // 2. Con ACK handled:false o sin respuesta (timeout 120 ms), cae al respaldo location.assign.
    spaNavigate('/dashboard/encounter-list/203', {
      fallback,
      post: payload => {
        window.dispatchEvent(new MessageEvent('message', {
          source: window,
          origin: window.location.origin,
          data: { type: 'HHR_SPA_NAVIGATE_ACK', reqId: payload.reqId, handled: false },
        }));
      },
    });
    expect(fallback).toHaveBeenCalledWith('/dashboard/encounter-list/203');

    fallback.mockClear();
    spaNavigate('/dashboard/encounter-list/204', { fallback, post: () => {} });
    vi.advanceTimersByTime(130);
    expect(fallback).toHaveBeenCalledWith('/dashboard/encounter-list/204');
  } finally {
    vi.useRealTimers();
  }

  // 3. Clic izquierdo normal en un paciente del desplegable precalienta, navega vía SPA y cierra el diálogo.
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar;
  const navigate = vi.fn();
  const postWarmup = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: roster }),
    postWarmup,
    navigate,
  });
  switcher.refresh('101', true);
  document.querySelector('[data-hhr-patient-switch]').click();
  await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-switch-patient]')).toHaveLength(2));
  const second = document.querySelectorAll('[data-hhr-switch-patient]')[1];
  second.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  expect(postWarmup).toHaveBeenCalledWith({ type: 'HHR_WARMUP_ENCOUNTER', encId: '102' });
  expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/102');
  expect(document.querySelector('[data-hhr-patient-switcher]')).toBeNull();
  switcher.clear();
});

it('abre el buscador de pacientes con Alt+Shift+P (incluyendo macOS KeyP) y se ignora en campos editables (DEC-110)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar + '<textarea id="clinical-note"></textarea>';
  const switcher = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: roster }),
    navigate: vi.fn(),
  });
  switcher.refresh('101', true);

  // Dentro de un textarea editable, Alt+Shift+P no interfiere.
  const note = document.getElementById('clinical-note');
  note.focus();
  note.dispatchEvent(new KeyboardEvent('keydown', { key: '∏', code: 'KeyP', altKey: true, shiftKey: true, bubbles: true }));
  expect(document.querySelector('[data-hhr-patient-switcher]')).toBeNull();

  // Fuera de campos editables, Alt+Shift+P abre el buscador y enfoca la búsqueda.
  note.blur();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '∏', code: 'KeyP', altKey: true, shiftKey: true, bubbles: true }));
  await vi.waitFor(() => expect(document.querySelectorAll('[data-hhr-switch-patient]')).toHaveLength(2));
  const search = document.querySelector('[data-hhr-patient-switcher] input');
  expect(document.activeElement).toBe(search);

  // Navegación con ArrowDown / End / Home dentro de la lista.
  const links = [...document.querySelectorAll('[data-hhr-switch-patient]')];
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(document.activeElement).toBe(links[0]);
  links[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(document.activeElement).toBe(links[1]);
  links[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(document.activeElement).toBe(links[0]);

  switcher.clear();
});

it('ignora pasos en espera si cambia el episodio aunque Rayen reutilice la barra', async () => {
  document.body.innerHTML = bar;
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  let resolve;
  const navigate = vi.fn();
  const picker = globalThis.HhrFichaPatientSwitcher.create({readRoster: () => new Promise(done => { resolve = done; }), navigate});
  picker.refresh('101');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', shiftKey:true, altKey:true, bubbles:true }));
  picker.refresh('102');
  resolve({ok:true, patients:[...roster, {encounterId:'103'}]});
  await new Promise(done => setTimeout(done, 0));
  expect(navigate).not.toHaveBeenCalled();
  picker.clear();
});

it('un error tardío no abre el selector después de salir de la ficha', async () => {
  document.body.innerHTML = bar;
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  let resolve;
  const picker = globalThis.HhrFichaPatientSwitcher.create({readRoster: () => new Promise(done => { resolve = done; })});
  picker.refresh('101');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', shiftKey:true, altKey:true, bubbles:true }));
  picker.clear();
  resolve({error:'Sin sesión'});
  await new Promise(done => setTimeout(done, 0));
  expect(document.querySelector('[data-hhr-patient-switcher]')).toBeNull();
});

it('does not rewrite identical switcher offsets on resize', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/101');
  document.body.innerHTML = bar;
  const view = globalThis.HhrFichaPatientSwitcher.create({readRoster:async()=>({ok:true,patients:roster})});
  view.refresh('101',true);
  const name = document.querySelector('[data-hhr-patient-switch]');
  name.click();
  try {
    await vi.waitFor(()=>expect(document.querySelector('[data-hhr-patient-switcher] a')).toBeTruthy());
    const style = document.querySelector('[data-hhr-patient-switcher]').style;
    const write = vi.spyOn(style,'setProperty');
    window.dispatchEvent(new Event('resize'));
    expect(write).not.toHaveBeenCalled();
    name.getBoundingClientRect = () => ({bottom:40,left:80});
    window.dispatchEvent(new Event('resize'));
    expect(style.getPropertyValue('--hhr-switch-top')).toBe('46px');
    expect(write).toHaveBeenCalledTimes(2);
  } finally { view.refresh(null,false); }
});

it('shares the pending and body observers once, releasing both on exit', () => {
  history.replaceState(null,'','/dashboard/encounter-list/101');
  document.body.innerHTML = bar;
  const stopRoot = vi.fn(), stopBody = vi.fn();
  const hub = {watchRootAttribute:vi.fn(()=>stopRoot),watchBodyChildren:vi.fn(()=>stopBody)};
  vi.stubGlobal('HhrDomObserverHub',hub);
  try {
    const view = globalThis.HhrFichaPatientSwitcher.create({readRoster:vi.fn()});
    view.refresh('101',true);
    view.refresh('101',true);
    expect(hub.watchRootAttribute).toHaveBeenCalledExactlyOnceWith('data-hhr-pending-room',expect.any(Function));
    expect(hub.watchBodyChildren).toHaveBeenCalledOnce();
    view.refresh(null,false);
    view.refresh(null,false);
    expect(stopRoot).toHaveBeenCalledOnce();
    expect(stopBody).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});

it('cerrar un error con Escape no reintenta la lectura al restaurar el foco', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar;
  const readRoster = vi.fn(async () => ({error:'Sin sesión de Eloísa.'}));
  const picker = globalThis.HhrFichaPatientSwitcher.create({readRoster});
  try {
    picker.refresh('101');
    const name = document.querySelector('[data-hhr-patient-switch]');
    name.click();
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-switch-retry]')).not.toBeNull());
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    expect(document.activeElement).toBe(name);
    expect(readRoster).toHaveBeenCalledTimes(1);
    name.blur();
    name.focus();
    expect(readRoster).toHaveBeenCalledTimes(2);
  } finally { picker.clear(); }
});

it('restaura la pestaña recordada reactivamente vía HhrDomObserverHub sin polling y envía tab en navigate (DEC-187)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar +
    '<div role="tablist"><button role="tab" aria-selected="false">Resumen</button><button role="tab" aria-selected="true">Historial</button></div>';
  let onMutate = null;
  const stopWatch = vi.fn();
  vi.stubGlobal('HhrDomObserverHub', {
    watchRootAttribute: () => () => {},
    watchBodyChildren: () => () => {},
    watchElement: (_target, cb) => { onMutate = cb; return stopWatch; },
  });
  const navigate = vi.fn();
  const picker = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: [{ encounterId: '101', name: 'A' }, { encounterId: '102', name: 'B' }] }),
    navigate,
  });
  try {
    picker.refresh('101');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/102', { tab: 'historial' }));

    // Al llegar al nuevo paciente aún sin tablist, observa vía hub y hace clic apenas aparece Historial.
    window.history.replaceState(null, '', '/dashboard/encounter-list/102');
    document.body.innerHTML = bar;
    picker.refresh('102');
    expect(typeof onMutate).toBe('function');
    const histClick = vi.fn();
    const list = document.createElement('div');
    list.setAttribute('role', 'tablist');
    const histTab = document.createElement('button');
    histTab.setAttribute('role', 'tab');
    histTab.setAttribute('aria-selected', 'false');
    histTab.textContent = 'Historial';
    histTab.addEventListener('click', histClick);
    list.append(histTab);
    document.body.append(list);
    onMutate();
    expect(histClick).toHaveBeenCalledOnce();
    expect(stopWatch).toHaveBeenCalledOnce();
  } finally {
    picker.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  }
});

it('muestra flecha volver a Lista médica o Gestión de cuidados según origen, respeta cambios sin firmar y se retira al salir (DEC-195)', () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar;
  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({ readRoster: async () => ({ ok: true, patients: roster }), navigate });
  try {
    switcher.refresh('101', true);
    const back = document.querySelector('#menu-app-bar-element .MuiToolbar-root > a[data-hhr-worklist-back]');
    expect(back).not.toBeNull();
    expect(back.getAttribute('href')).toBe('/dashboard/encounter-list');
    expect(back.getAttribute('title')).toBe('Volver a Lista de trabajo médico');
    expect(back.getAttribute('aria-label')).toBe('Volver a Lista de trabajo médico');
    expect(back.nextElementSibling).toBe(document.querySelector('#menu-app-bar-element .MuiToolbar-root > .MuiStack-root'));

    // Clic primario navega vía SPA a la lista médica y no memoriza pestaña de ficha.
    back.click();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list');

    // Clic con modificador (⌘/Ctrl) delega en el navegador para abrir en nueva pestaña sin interceptar.
    navigate.mockClear();
    const metaClick = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true, button: 0 });
    back.dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();

    // En ficha de Gestión de cuidados actualiza destino y etiqueta al vuelo.
    window.history.replaceState(null, '', '/dashboard/encounter-list-nurse/202');
    switcher.refresh('202', true);
    expect(document.querySelectorAll('a[data-hhr-worklist-back]')).toHaveLength(1);
    expect(back.getAttribute('href')).toBe('/dashboard/encounter-list-nurse');
    expect(back.getAttribute('title')).toBe('Volver a Gestión de cuidados');

    // Con cambios sin firmar abre la guarda de confirmación con etiqueta de retorno.
    document.documentElement.setAttribute('data-hhr-pending-room', '1');
    back.click();
    expect(navigate).not.toHaveBeenCalled();
    const guard = document.querySelector('[data-hhr-pending-guard]');
    expect(guard).not.toBeNull();
    expect(guard.querySelector('.hhr-guard-body').textContent).toContain('Si vuelves a Gestión de cuidados sin firmar');
    const leaveBtn = guard.querySelector('[data-hhr-guard-action="leave"]');
    expect(leaveBtn.textContent).toBe('Volver igual');
    leaveBtn.click();
    expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list-nurse');

    // Modo OFF / clear retira completamente el botón sin dejar rastros.
    switcher.refresh('202', false);
    expect(document.querySelector('a[data-hhr-worklist-back]')).toBeNull();
  } finally {
    document.documentElement.removeAttribute('data-hhr-pending-room');
    switcher.clear();
  }
});

it('spaNavigate permite listas canónicas y rechaza orígenes externos fail-closed (DEC-195)', () => {
  const posted = [];
  const fallback = vi.fn();
  const ok = globalThis.HhrFichaPatientSwitcher.spaNavigate('/dashboard/encounter-list-nurse', {
    post: payload => posted.push(payload),
    fallback,
    timeoutMs: 5000,
  });
  expect(ok).toBe(true);
  expect(posted[0]).toMatchObject({ type: 'HHR_SPA_NAVIGATE', href: '/dashboard/encounter-list-nurse' });

  const bad = globalThis.HhrFichaPatientSwitcher.spaNavigate('https://evil.example/dashboard/encounter-list', {
    post: payload => posted.push(payload),
    fallback,
  });
  expect(bad).toBe(false);
  expect(posted).toHaveLength(1);
});

it('vincula la pestaña recordada al episodio destino y reacciona al levantarse data-hhr-ficha-loading (DEC-202)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar +
    '<div role="tablist" id="reused-tabs"><button role="tab" aria-selected="false">Resumen</button><button role="tab" aria-selected="true">Historial</button></div>';
  let onRootAttr = null;
  const stopRoot = vi.fn(), stopEl = vi.fn();
  vi.stubGlobal('HhrDomObserverHub', {
    watchRootAttribute: (attr, cb) => {
      if (attr === 'data-hhr-ficha-loading') { onRootAttr = cb; return stopRoot; }
      return () => {};
    },
    watchBodyChildren: () => () => {},
    watchElement: () => stopEl,
  });
  const navigate = vi.fn();
  const picker = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: [{ encounterId: '101', name: 'A' }, { encounterId: '102', name: 'B' }] }),
    navigate,
  });
  try {
    picker.refresh('101');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list/102', { tab: 'historial' }));

    // Llegar a otro episodio no destinado (103) NO debe disparar cambio de pestaña.
    window.history.replaceState(null, '', '/dashboard/encounter-list/103');
    const otherClick = vi.fn();
    document.querySelectorAll('[role="tab"]')[1].setAttribute('aria-selected', 'false');
    document.querySelectorAll('[role="tab"]')[1].addEventListener('click', otherClick);
    picker.refresh('103');
    expect(otherClick).not.toHaveBeenCalled();

    // Llegar al episodio destino (102) con tablist reutilizado y velo activo espera al retiro de data-hhr-ficha-loading.
    window.history.replaceState(null, '', '/dashboard/encounter-list/102');
    document.documentElement.setAttribute('data-hhr-ficha-loading', 'body');
    picker.refresh('102');
    expect(otherClick).not.toHaveBeenCalled();
    expect(typeof onRootAttr).toBe('function');
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    onRootAttr();
    expect(otherClick).toHaveBeenCalledOnce();
    expect(stopRoot).toHaveBeenCalledOnce();
    expect(stopEl).toHaveBeenCalledOnce();
  } finally {
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    picker.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  }
});

it('avisa antes de cambiar de paciente o volver a lista si hay formularios en curso sin enviar, permite retomarlos y mantiene atajos con diálogos minimizados (DEC-207)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar + '<main></main>';

  // Simular un diálogo minimizado (no debe bloquear Alt+Shift+P ni Alt+Shift+Flechas).
  const minPaper = document.createElement('div');
  minPaper.className = 'MuiDialog-paper';
  minPaper.setAttribute('role', 'dialog');
  minPaper.innerHTML = '<button aria-label="minimize-form" disabled></button>';
  document.body.append(minPaper);

  const focusForm = vi.fn(() => true);
  let activeDrafts = [{ title: 'Evolución', paper: minPaper, minimized: true, dirty: true, attention: false }];
  vi.stubGlobal('HhrFichaWindows', { pendingDrafts: () => activeDrafts, focusForm });

  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: async () => ({ ok: true, patients: roster }),
    navigate,
  });

  try {
    switcher.refresh('101', true);

    // 1. Alt+Shift+P sigue funcionando cuando el único diálogo presente está minimizado, y muestra franja de borradores.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'P', code: 'KeyP', altKey: true, shiftKey: true, bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-patient-switcher]')).not.toBeNull());
    const banner = document.querySelector('.hhr-switch-drafts');
    expect(banner?.textContent).toContain('En curso sin enviar: Evolución');
    banner.querySelector('.hhr-switch-resume').click();
    expect(focusForm).toHaveBeenCalledWith(minPaper);
    expect(document.querySelector('[data-hhr-patient-switcher]')).toBeNull();

    // 2. Intentar cambiar de paciente con Alt+Shift+→ abre el resguardo preventivo (y NO se autocierra tras mutación del body).
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('[data-hhr-pending-guard]')).not.toBeNull());
    await new Promise(done => setTimeout(done, 10));
    const guard = document.querySelector('[data-hhr-pending-guard]');
    expect(guard).not.toBeNull();
    expect(guard.querySelector('.hhr-guard-title').textContent).toBe('Formulario en curso sin enviar');
    expect(guard.querySelector('[data-hhr-guard-action="review"]').textContent).toBe('Retomar Evolución');
    expect(navigate).not.toHaveBeenCalled();

    // Pulsar «Retomar Evolución» restaura el formulario sin navegar.
    guard.querySelector('[data-hhr-guard-action="review"]').click();
    expect(focusForm).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();

    // 3. beforeunload también protege mientras existan borradores sin enviar.
    const unloadEv = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEv);
    expect(unloadEv.defaultPrevented).toBe(true);

    // 4. Volver a Lista de trabajo médico también resguarda y permite «Volver igual».
    document.querySelector('a[data-hhr-worklist-back]').click();
    const worklistGuard = document.querySelector('[data-hhr-pending-guard]');
    expect(worklistGuard).not.toBeNull();
    expect(worklistGuard.querySelector('[data-hhr-guard-action="leave"]').textContent).toBe('Volver igual');
    worklistGuard.querySelector('[data-hhr-guard-action="leave"]').click();
    expect(navigate).toHaveBeenCalledWith('/dashboard/encounter-list');

    // Al elegir «Volver igual», beforeunload no pide segunda confirmación.
    const afterLeaveUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(afterLeaveUnload);
    expect(afterLeaveUnload.defaultPrevented).toBe(false);

    // Esperar a que venza el bypass (500 ms) y verificar que con borrador vuelve a proteger y al limpiarlo queda libre.
    await new Promise(done => setTimeout(done, 520));
    const rearmedUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(rearmedUnload);
    expect(rearmedUnload.defaultPrevented).toBe(true);

    activeDrafts = [];
    const cleanUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);

    // Con 4 borradores, pluraliza correctamente y muestra «y 1 más» (P2).
    activeDrafts = [
      { title: 'Evolución', paper: minPaper },
      { title: 'Fármacos', paper: minPaper },
      { title: 'Signos vitales', paper: minPaper },
      { title: 'Diagnóstico', paper: minPaper },
    ];
    document.querySelector('a[data-hhr-worklist-back]').click();
    const multiGuard = document.querySelector('[data-hhr-pending-guard]');
    expect(multiGuard.querySelector('.hhr-guard-body').textContent).toContain('Evolución, Fármacos, Signos vitales y 1 más');
    expect(multiGuard.querySelector('.hhr-guard-body').textContent).toContain('esos borradores sin enviar se perderán');
  } finally {
    switcher.clear();
    vi.unstubAllGlobals();
  }
});

it('revalida el bloqueo de diálogos/edición tras resolver el censo en Alt+Shift+Flechas (P1-5, DEC-207)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.body.innerHTML = bar + '<main><textarea id="late-edit"></textarea></main>';
  let resolveRoster;
  const navigate = vi.fn();
  const switcher = globalThis.HhrFichaPatientSwitcher.create({
    readRoster: () => new Promise(done => { resolveRoster = done; }),
    navigate,
  });
  try {
    switcher.refresh('101', true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true }));
    // Mientras el censo está en vuelo, el usuario enfoca un campo editable (o se abre un formulario).
    document.getElementById('late-edit').focus();
    resolveRoster({ ok: true, patients: roster });
    await new Promise(done => setTimeout(done, 10));
    expect(navigate).not.toHaveBeenCalled();
  } finally {
    switcher.clear();
  }
});
