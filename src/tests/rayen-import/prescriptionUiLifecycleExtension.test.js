// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/centro/hhr-prescription-ui-lifecycle.js';

const chromeApi = { runtime: { getManifest: () => ({ version: '9.9.9' }) } };
const copy = () => globalThis.HhrPrescriptionUiLifecycle.create(chromeApi);
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const bar = owner => {
  const element = document.createElement('aside');
  element.id = 'hhr-clinical-operations-bar';
  owner.markBar(element);
  document.body.append(element);
  return element;
};

afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.hhrUiActiveInstance;
  delete globalThis.__hhrPrescriptionPrintRuntime;
});

describe('Ficha UI copies after an extension update', () => {
  it('reclaims every stale ficha control only after the open clinical form closes', () => {
    const controls = '<button id="hhr-daily-reports"></button><div id="hhr-daily-reports-menu"></div>' +
      '<button id="hhr-summary-new-evolution"></button><span data-hhr-round-nav></span>' +
      '<button class="hhr-evo-entry"></button><button class="hhr-evo-print"></button>' +
      '<button class="hhr-round-overview"></button><button data-hhr-balance-filter></button>';
    document.body.innerHTML = '<main data-hhr-round="frame"><button>Acción nativa</button>' + controls.repeat(2) + '</main>' +
      '<div id="hhr-prescription-print-modal"><textarea>Edición pendiente</textarea></div>';
    const owner = copy();
    const previous = document.querySelector('.hhr-round-overview');
    expect(owner.preparePrevious()).toBe(false);
    expect(document.querySelector('textarea').value).toBe('Edición pendiente');
    expect(document.querySelectorAll('#hhr-daily-reports')).toHaveLength(2);
    document.getElementById('hhr-prescription-print-modal').remove();
    expect(owner.preparePrevious()).toBe(true);
    previous.remove();
    expect(owner.takeOverview()).toBe(previous);
    expect(owner.takeOverview()).toBeNull();
    const retire = vi.fn();
    copy().onFichaTakeover(retire);
    expect(retire).not.toHaveBeenCalled();
    owner.takeFicha();
    expect(document.querySelector('main').innerHTML).toBe('<button>Acción nativa</button>');
    document.querySelector('main').insertAdjacentHTML('beforeend', controls);
    owner.takeFicha();
    expect(document.querySelectorAll('#hhr-daily-reports')).toHaveLength(1);
    expect(retire).toHaveBeenCalledOnce();
  });

  it('bounds the lifetime of the previous layout if the replacement bundle never arrives', () => {
    vi.useFakeTimers();
    try {
      const release = vi.fn();
      copy().onFichaTakeover(release);
      vi.advanceTimersByTime(3000);
      expect(release).toHaveBeenCalledOnce();
      copy().takeFicha();
      expect(release).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it('only reuses a live owner, bar and listener in the same isolated world and version', () => {
    const owner = copy(), current = bar(owner), onRuntimeMessage = vi.fn();
    const hasListener = vi.fn(listener => listener === onRuntimeMessage);
    const next = globalThis.HhrPrescriptionUiLifecycle.create({runtime: {...chromeApi.runtime, onMessage: {hasListener}}});
    owner.claim();
    expect(next.canReuse(current)).toBe(false);
    const runtime = {owner, onRuntimeMessage, isActive: () => true};
    globalThis.__hhrPrescriptionPrintRuntime = runtime;
    expect(next.canReuse(current)).toBe(true);
    expect(next.canReuse(bar(next))).toBe(false);
    hasListener.mockReturnValueOnce(false);
    expect(next.canReuse(current)).toBe(false);
    runtime.isActive = () => false;
    expect(next.canReuse(current)).toBe(false);
    runtime.isActive = () => true;
    runtime.owner = {...owner, version:'9.9.8'};
    expect(next.canReuse(current)).toBe(false);
    runtime.owner = owner;
    next.claim();
    expect(next.canReuse(current)).toBe(false);
  });

  it('tells the copy that owned the page when a newer one claims it, once, and not for its own claim', async () => {
    const older = copy(), newer = copy();
    const superseded = vi.fn();
    older.claim();
    older.watchSupersession(superseded);
    older.claim();
    await settle();
    expect(superseded).not.toHaveBeenCalled();
    newer.claim();
    await settle();
    expect(superseded).toHaveBeenCalledTimes(1);
    expect(older.owns()).toBe(false);
    expect(newer.owns()).toBe(true);
    older.claim(); newer.claim();
    await settle();
    expect(superseded).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the copy leaves by itself', async () => {
    const older = copy(), newer = copy();
    const superseded = vi.fn();
    older.claim();
    const stop = older.watchSupersession(superseded);
    stop();
    newer.claim();
    await settle();
    expect(superseded).not.toHaveBeenCalled();
  });

  it('keeps its own bar and removes every bar another copy left, even one put back later', () => {
    const older = copy(), newer = copy();
    const stale = bar(older);
    const own = bar(newer);
    const late = bar(older);
    expect(newer.takeBar('hhr-clinical-operations-bar')).toBe(own);
    expect([stale.isConnected, own.isConnected, late.isConnected]).toEqual([false, true, false]);
    expect(newer.ownsBar(own)).toBe(true);
    expect(newer.ownsBar(stale)).toBe(false);
    expect(own.dataset.hhrUiBuildVersion).toBe('9.9.9');
  });

  it('returns no bar when only another copy had one', () => {
    const older = copy(), newer = copy();
    const stale = bar(older);
    expect(newer.takeBar('hhr-clinical-operations-bar')).toBeNull();
    expect(stale.isConnected).toBe(false);
  });

  it('on leaving removes only its own bars and runs every step even when one fails', () => {
    const older = copy(), newer = copy();
    const stale = bar(older), own = bar(newer);
    const after = vi.fn();
    older.runEach([() => { throw new Error('Extension context invalidated.'); }, () => older.removeOwnBars('hhr-clinical-operations-bar'), after]);
    expect([stale.isConnected, own.isConnected]).toEqual([false, true]);
    expect(after).toHaveBeenCalledTimes(1);
  });
});

it('separa renders internos de Centro y avisos sin perder cambios simultáneos de Rayen', () => {
  const owner = copy();
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, {childList:true, subtree:true, characterData:true, attributes:true});
  try {
    document.body.innerHTML = '<main></main><aside id="hhr-prescription-print-modal"><p>A</p></aside><div id="hhr-clinical-page-notices"></div>';
    expect(observer.takeRecords().some(owner.isLayerUpdate)).toBe(false);
    const panel = document.querySelector('aside');
    panel.firstChild.firstChild.data = 'B';
    panel.firstChild.hidden = true;
    document.getElementById('hhr-clinical-page-notices').textContent = 'Prueba';
    document.querySelector('main').append(document.createElement('table'));
    panel.remove();
    expect(observer.takeRecords().map(owner.isLayerUpdate)).toEqual([true, true, true, false, false]);
  } finally {
    observer.disconnect();
  }
});

it('keeps lab and TAC paints local while mounting, moving or removing the reference panel remains observable',()=>{
  const owner=copy();
  document.body.innerHTML='<main><section class="hhr-episode-labs"></section><article></article></main>';
  const observer=new MutationObserver(()=>{});
  observer.observe(document.body,{childList:true,subtree:true});
  try {
    const box=document.querySelector('section'), rail=document.createElement('aside');
    rail.id='hhr-evolution-reference';
    box.textContent='Laboratorio';
    document.body.append(rail);
    rail.append(box);
    rail.append(document.createElement('div'));
    document.querySelector('article').textContent='Cambio nativo';
    rail.remove();
    expect(observer.takeRecords().map(owner.isLayerUpdate)).toEqual([true,false,false,true,true,false,false]);
  } finally { observer.disconnect(); }
});

it('tracks one active main per injection and drops every subscription on abort', () => {
  const stopTree = vi.fn(), stopText = vi.fn(), refresh = vi.fn();
  const hub = {watchTree:vi.fn(()=>stopTree),watchElement:vi.fn(()=>stopText)};
  document.body.innerHTML = '<main></main>';
  for (let i=1;i<=2;i++) {
    const controller = new AbortController();
    const watch = copy().watchFicha({hub,signal:controller.signal,refresh,resize:vi.fn(),observe:vi.fn()});
    watch();
    document.body.innerHTML = '<main></main>';
    watch();
    window.dispatchEvent(new Event('popstate'));
    controller.abort();
    controller.abort();
    watch();
    window.dispatchEvent(new Event('popstate'));
    expect(refresh).toHaveBeenCalledTimes(i);
    expect(hub.watchElement).toHaveBeenCalledTimes(2*i);
    expect(stopText).toHaveBeenCalledTimes(2*i);
    expect(stopTree).toHaveBeenCalledTimes(i);
  }
});

it('filtra inserciones propias de la ficha y evita escrituras redundantes de hidden en informes diarios', async () => {
  await import('../../../extension/contratos/eloisa-map.js');
  await import('../../../extension/ficha/hhr-ficha-marks.js');
  await import('../../../extension/ficha/hhr-ficha-daily-reports.js');

  const owner = copy();
  const main = document.createElement('main');
  main.innerHTML = '<div class="MuiTabs-root"><button role="tab" aria-selected="true">Resumen</button></div>' +
    '<div class="MuiGrid-item"><form><label for="d1">Resumen diario del paciente</label>' +
    '<input id="d1"><button type="submit">Imprimir</button></form></div>';
  document.body.append(main);
  const tabs = main.querySelector('.MuiTabs-root');
  const reports = globalThis.HhrFichaDailyReports.create(() => {});

  const observer = new MutationObserver(() => {});
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  try {
    // 1. Inserciones propias conocidas de presentación quedan filtradas, mientras un nodo nativo sigue visible.
    const ownHead = document.createElement('div');
    ownHead.setAttribute('data-hhr-evo-native-head', '');
    const ownOpen = document.createElement('button');
    ownOpen.setAttribute('data-hhr-entry-open', '');
    const ownProxy = document.createElement('div');
    ownProxy.setAttribute('data-hhr-round-proxy', 'rest');
    const nativeCard = document.createElement('section');
    main.append(ownHead, ownOpen, ownProxy);
    expect(observer.takeRecords().every(owner.isLayerUpdate)).toBe(true);
    main.append(nativeCard);
    expect(observer.takeRecords().some(r => !owner.isLayerUpdate(r))).toBe(true);

    // 2. Con solo uno de los dos informes diarios, refrescos repetidos no generan mutaciones de hidden.
    reports.refresh(main, tabs, '1');
    observer.takeRecords();
    reports.refresh(main, tabs, '1');
    reports.refresh(main, tabs, '1');
    expect(observer.takeRecords()).toHaveLength(0);
  } finally {
    observer.disconnect();
    reports.clear();
  }
});

it('keeps the replacement and live edits when the old summary queues a final update', () => {
  const owner = copy();
  document.body.innerHTML = '<main><article>Old</article></main>';
  const observer = new MutationObserver(() => {});
  const main = document.querySelector('main');
  observer.observe(main, {subtree:true, childList:true, characterData:true});
  try {
    const previous = main.firstChild;
    previous.firstChild.data = 'Late';
    main.innerHTML = '<article>New</article>';
    main.firstChild.firstChild.data = 'Ready';
    expect(observer.takeRecords().map(owner.isLayerUpdate)).toEqual([true, false, false]);
    main.append(previous);
    previous.firstChild.data = 'Reused';
    expect(observer.takeRecords().map(owner.isLayerUpdate)).toEqual([false, false]);
  } finally { observer.disconnect(); }
});
