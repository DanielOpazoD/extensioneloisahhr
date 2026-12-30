// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-loading-dom.js';
import '../../../extension/ficha/hhr-dom-observer-hub.js';
import '../../../extension/ficha/hhr-ficha-transitions.js';

const page = `<main><header class="MuiAppBar-root"><div role="tablist">
  <button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>
  <button role="tab" id="encounter-event-tab-care-plan" aria-selected="false">Plan de tratamiento</button>
</div></header><div class="content">Resumen</div></main>`;
// jsdom cannot make a trusted click: the person's click is the one this flag marks.
const person = new WeakSet();
const trusted = target => {
  const event = new MouseEvent('click', {bubbles:true, cancelable:true});
  person.add(event);
  target.dispatchEvent(event);
  return event;
};
// Each test's transitions listen on the one document of the file: they are taken down after it.
const made = [];
const create = () => { const transitions = globalThis.HhrFichaTransitions.create({trusted:event => person.has(event)}); made.push(transitions); return transitions; };
afterEach(() => { made.splice(0).forEach(transitions => transitions.dispose()); vi.useRealTimers(); document.body.innerHTML = ''; document.documentElement.removeAttribute('data-hhr-ficha-settling'); document.documentElement.removeAttribute('data-hhr-ficha-revealing'); });

it('vela el módulo nuevo hasta que la vista lo presenta, sin tocar el clic de Eloísa', () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const transitions = create();
  transitions.refresh(true);
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const eloisa = vi.fn();
  tab.addEventListener('click', eloisa);
  const event = trusted(tab);
  expect([event.defaultPrevented, eloisa.mock.calls.length]).toEqual([false, 1]);
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(true);
  transitions.presented('encounter-event-tab-summary');
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(true);
  transitions.presented('encounter-event-tab-care-plan');
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(false);
  expect(document.documentElement.hasAttribute('data-hhr-ficha-revealing')).toBe(true);
  vi.advanceTimersByTime(250);
  expect(document.documentElement.hasAttribute('data-hhr-ficha-revealing')).toBe(false);
});

it('levanta el velo solo al cumplirse la espera, e ignora la pestaña ya elegida y la vista apagada', () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const transitions = create();
  transitions.refresh(true);
  trusted(document.getElementById('encounter-event-tab-summary'));
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(false);
  trusted(document.getElementById('encounter-event-tab-care-plan'));
  vi.advanceTimersByTime(globalThis.HhrFichaTransitions.cap);
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(false);
  expect(document.documentElement.hasAttribute('data-hhr-ficha-revealing')).toBe(false);
  transitions.refresh(false);
  trusted(document.getElementById('encounter-event-tab-care-plan'));
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(false);
});

it('un segundo cambio rápido cancela el fundido anterior y espera al contenido, salvo cargadores locales (DEC-118)', () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const transitions = create();
  transitions.refresh(true);
  const root = document.documentElement, tab = document.getElementById('encounter-event-tab-care-plan');
  trusted(tab);
  transitions.presented(tab.id);
  trusted(tab);
  expect(root.hasAttribute('data-hhr-ficha-revealing')).toBe(false);
  const content = document.querySelector('.content');
  content.innerHTML = '<span class="MuiSkeleton-root"></span>';
  transitions.presented(tab.id);
  expect(root.hasAttribute('data-hhr-ficha-settling')).toBe(true);
  content.innerHTML = '<button>Guardar<span class="MuiCircularProgress-root"></span></button><div hidden><i class="MuiSkeleton-root"></i></div>';
  transitions.presented(tab.id);
  expect(root.hasAttribute('data-hhr-ficha-settling')).toBe(false);
});

it('no reproduce un clic tardío tras cambiar de ficha y limpia la transición inmediatamente', async () => {
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const eloisa = vi.fn(), skipTransition = vi.fn();
  tab.addEventListener('click', eloisa);
  let update;
  document.startViewTransition = callback => { update = callback; return { finished:Promise.resolve(), skipTransition }; };
  try {
    const transitions = create();
    transitions.refresh(true, '1');
    trusted(tab);
    transitions.refresh(true, '2');
    expect(document.documentElement.hasAttribute('data-hhr-ficha-switching')).toBe(false);
    await update();
    expect(eloisa).not.toHaveBeenCalled();
    expect(skipTransition).toHaveBeenCalledOnce();
  } finally { delete document.startViewTransition; }
});

it('con transiciones, el clic de Eloísa llega una vez, dentro de la transición', async () => {
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const eloisa = vi.fn(() => tab.setAttribute('aria-selected', 'true'));
  tab.addEventListener('click', eloisa);
  let update;
  document.startViewTransition = vi.fn(callback => { update = callback; return {finished:Promise.resolve()}; });
  try {
    const transitions = create();
    transitions.refresh(true);
    const event = trusted(tab);
    expect([event.defaultPrevented, eloisa.mock.calls.length, document.documentElement.hasAttribute('data-hhr-ficha-switching')]).toEqual([true, 0, true]);
    await update();
    expect(eloisa).toHaveBeenCalledTimes(1);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(false);
  } finally {
    delete document.startViewTransition;
  }
});

it('en View Transitions espera a presented(tabId) antes de capturar el cuadro nuevo (DEC-118)', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  tab.addEventListener('click', () => tab.setAttribute('aria-selected', 'true'));
  let update;
  document.startViewTransition = vi.fn(callback => { update = callback; return { finished: Promise.resolve() }; });
  try {
    const transitions = create();
    transitions.refresh(true);
    trusted(tab);
    let resolved = false;
    const pending = update().then(() => { resolved = true; });
    await Promise.resolve();
    vi.advanceTimersByTime(50);
    await Promise.resolve();
    expect(resolved).toBe(false);
    transitions.presented('encounter-event-tab-care-plan');
    await pending;
    expect(resolved).toBe(true);
  } finally {
    delete document.startViewTransition;
  }
});

it('el temporizador de Chrome no captura un esqueleto si el módulo sigue cargando (DEC-118)', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const content = document.querySelector('.content');
  tab.onclick = () => {
    tab.setAttribute('aria-selected', 'true');
    content.innerHTML = '<span class="MuiSkeleton-root"></span>';
  };
  let finished;
  document.startViewTransition = callback => ({ finished: callback().then(() => { finished = true; }) });
  try {
    const transitions = create();
    transitions.refresh(true);
    trusted(tab);
    transitions.presented(tab.id);
    await vi.advanceTimersByTimeAsync(220);
    expect(finished).toBeFalsy();
    content.firstChild.hidden = true;
    content.append('Contenido disponible');
    transitions.presented(tab.id);
    await vi.advanceTimersByTimeAsync(0);
    expect(finished).toBe(true);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-switching')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  } finally { delete document.startViewTransition; }
});

it('conserva un único clic al reemplazar pestañas y no captura el intervalo vacío (DEC-118)', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const content = document.querySelector('.content');
  let update;
  document.startViewTransition = callback => {
    update = callback;
    return { finished: new Promise(() => {}) };
  };
  try {
    const transitions = create();
    transitions.refresh(true);
    trusted(tab);
    const next = tab.cloneNode(true);
    tab.replaceWith(next);
    const click = vi.fn(() => {
      next.setAttribute('aria-selected', 'true');
      content.replaceChildren();
    });
    next.addEventListener('click', click);
    const done = vi.fn();
    const pending = update().then(done);
    expect(click).toHaveBeenCalledOnce();
    transitions.presented(next.id);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).not.toHaveBeenCalled();
    content.textContent = 'Plan disponible';
    transitions.presented(next.id);
    await pending;
    expect(done).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally { delete document.startViewTransition; }
});

it('espera al panel ocupado aunque conserve texto y cede a los errores o menús locales (DEC-118)', () => {
  document.body.innerHTML = page;
  const transitions = create();
  transitions.refresh(true);
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const panel = document.querySelector('.content');
  panel.setAttribute('role', 'tabpanel');
  const covered = () => document.documentElement.hasAttribute('data-hhr-ficha-settling');
  for (const next of ['<div role="menu"><i class="MuiSkeleton-root"></i></div>', '<p role="alert">Error</p>']) {
    trusted(tab);
    panel.setAttribute('aria-busy', 'true');
    transitions.presented(tab.id);
    expect(covered()).toBe(true);
    panel.innerHTML = 'Contenido' + next;
    if (!panel.querySelector('[role="alert"]')) panel.removeAttribute('aria-busy');
    transitions.presented(tab.id);
    expect(covered()).toBe(false);
  }
});

it('descarta una captura pendiente al volver a pulsar la pestaña seleccionada', async () => {
  document.body.innerHTML = page;
  let update;
  const skipTransition = vi.fn();
  document.startViewTransition = callback => { update = callback; return { finished:Promise.resolve(), skipTransition }; };
  try {
    const transitions = create();
    transitions.refresh(true, '1');
    const [summary, plan] = document.querySelectorAll('[role="tab"]');
    const openPlan = vi.fn();
    plan.addEventListener('click', openPlan);
    trusted(plan);
    trusted(summary);
    await update();
    expect(skipTransition).toHaveBeenCalledOnce();
    expect(openPlan).not.toHaveBeenCalled();
    expect(document.documentElement.hasAttribute('data-hhr-ficha-switching')).toBe(false);
  } finally { delete document.startViewTransition; }
});

it('clears fallback state on departure and on a return to the current tab', () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const transitions = create();
  transitions.refresh(true);
  const [summary, plan] = document.querySelectorAll('[role=tab]');
  const settling = () => document.documentElement.hasAttribute('data-hhr-ficha-settling');
  trusted(plan);
  expect(settling()).toBe(true);
  window.dispatchEvent(new Event('pagehide'));
  expect(settling()).toBe(false);
  trusted(plan);
  expect(settling()).toBe(true);
  trusted(summary);
  expect(settling()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('no descubre una pestaña vacía por textos o tablas de paneles ocultos', () => {
  document.body.innerHTML = page;
  const main = document.querySelector('main'), body = main.querySelector('.content');
  body.innerHTML = '<div hidden><table></table>Anterior</div><div role="dialog">Otro</div>';
  expect(globalThis.HhrFichaLoadingDom.tabPending(main)).toBe(true);
  body.append('Actual');
  expect(globalThis.HhrFichaLoadingDom.tabPending(main)).toBe(false);
});

it('respeta los controles locales aun con nombres de pestañas de ficha', () => {
  document.body.innerHTML = '<main><dialog open><button role="tab" id="encounter-event-tab-summary">Resumen</button></dialog></main>';
  const tab = document.querySelector('button');
  const dom = globalThis.HhrFichaLoadingDom;
  expect(dom.findSummaryTab(document)).toBeNull();
  expect(dom.findRealTab(document)).toBeNull();
  create().refresh(true);
  expect(trusted(tab).defaultPrevented).toBe(false);
  expect(document.documentElement.hasAttribute('data-hhr-ficha-settling')).toBe(false);
});

it('limpia la transición incluso si el motor aborta después de ejecutar el clic', () => {
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const click = vi.fn();
  tab.addEventListener('click', click);
  document.startViewTransition = callback => { callback(); throw new Error('interrupted'); };
  try {
    const transitions = create();
    transitions.refresh(true);
    trusted(tab);
    expect(click).toHaveBeenCalledOnce();
    expect(document.documentElement.hasAttribute('data-hhr-ficha-switching')).toBe(false);
    transitions.dispose();
  } finally { delete document.startViewTransition; }
});

it('distingue el indicador indeterminado de los progresos locales o con valor', () => {
  document.body.innerHTML = page;
  const main = document.querySelector('main'), body = main.querySelector('.content');
  body.innerHTML = 'Cargando <span role="progressbar"></span>';
  const { tabPending, readReload } = globalThis.HhrFichaLoadingDom;
  expect(tabPending(main)).toBe(true);
  expect(readReload(main, false)).toBe('loading');
  body.innerHTML = 'Listo <span role="progressbar" aria-valuenow="12"></span><button><i role="progressbar"></i></button>';
  expect(tabPending(main)).toBe(false);
});

it('un menú abierto no suplanta al panel al guardar y un error real sí se muestra', () => {
  document.body.innerHTML = page;
  const main = document.querySelector('main'), body = main.querySelector('.content');
  body.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><i class="MuiSkeleton-root"></i></div></div>' +
    '<div role="menu"><div class="MuiCardContent-root"><span>Texto</span></div><table><tr><td>Dato</td></tr></table></div>';
  const { readReload } = globalThis.HhrFichaLoadingDom;
  expect(readReload(main, false)).toBe('loading');
  body.insertAdjacentHTML('afterbegin', '<div role="alert">Error al guardar</div>');
  expect(readReload(main, false)).toBe('alert');
});

it('devuelve la navegación cuando la pestaña elegida ya tiene cubierta compacta (DEC-118)', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const root = document.documentElement;
  const stats = globalThis.HhrDomObserverHub.stats;
  const before = stats().rootAttributes;
  const finished = vi.fn();
  document.startViewTransition = callback => ({ finished: callback().then(finished) });
  const clicked = vi.fn(() => {
    tab.ariaSelected = 'true';
    document.querySelector('.content').replaceChildren();
  });
  tab.addEventListener('click', clicked);
  try {
    const transitions = create();
    transitions.refresh(true);
    trusted(tab);
    root.dataset.hhrFichaLoading = 'tab-body';
    await vi.advanceTimersByTimeAsync(180);
    expect(finished).not.toHaveBeenCalled();
    document.body.append(globalThis.HhrFichaLoadingDom.createStageElement(document, 'tab'));
    root.dataset.hhrFichaLoading = 'tab-body';
    await vi.advanceTimersByTimeAsync(0);
    expect(finished).toHaveBeenCalledOnce();
    expect(clicked).toHaveBeenCalledOnce();
    expect(root.hasAttribute('data-hhr-ficha-switching')).toBe(false);
    expect(stats().rootAttributes).toBe(before);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    delete root.dataset.hhrFichaLoading;
    delete document.startViewTransition;
  }
});

it.each([false,true])('revisa la cubierta al confirmar selección aunque se montara antes, en retirada %s',async fading => {
  vi.useFakeTimers();
  document.body.innerHTML = page;
  const tab = document.getElementById('encounter-event-tab-care-plan');
  const root = document.documentElement;
  const finished = vi.fn();
  const transitions = create();
  document.startViewTransition = callback => ({finished:callback().then(finished)});
  try {
    transitions.refresh(true);
    trusted(tab);
    const stage = globalThis.HhrFichaLoadingDom.createStageElement(document,'tab');
    if (fading) stage.setAttribute('data-hhr-loading-fading','');
    document.body.append(stage);
    root.dataset.hhrFichaLoading = 'tab-body';
    await vi.advanceTimersByTimeAsync(10);
    expect(finished).not.toHaveBeenCalled();
    tab.ariaSelected = 'true';
    await vi.advanceTimersByTimeAsync(1);
    expect(finished).toHaveBeenCalledTimes(fading ? 0 : 1);
  } finally {
    transitions.refresh(false);
    delete root.dataset.hhrFichaLoading;
    delete document.startViewTransition;
  }
});
