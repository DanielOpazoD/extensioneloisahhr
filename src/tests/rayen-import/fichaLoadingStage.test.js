// One continuous loading state for a Compacto ficha (DEC-061):
// eliminates Eloísa's pulsing logo splash, tab skeletons, linear progress bar and intermediate card jumps.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-ficha-loading-dom.js';
import '../../../extension/ficha/hhr-ficha-loading-stage.js';

const themesSource = readFileSync(path.resolve('extension/ficha/hhr-ficha-themes.js'), 'utf8');

function fakeChrome(initial = {}) {
  const data = { ...initial };
  const listeners = new Set();
  return {
    data,
    storage: {
      local: {
        get: async keys => Object.fromEntries([].concat(keys).map(key => [key, data[key]])),
        set: async values => {
          const changes = Object.fromEntries(
            Object.entries(values).map(([key, value]) => [key, { oldValue: data[key], newValue: value }])
          );
          Object.assign(data, values);
          listeners.forEach(listener => listener(changes, 'local'));
        },
      },
      onChanged: {
        addListener: listener => listeners.add(listener),
        removeListener: listener => listeners.delete(listener),
      },
    },
  };
}

function installLocalStorage() {
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => (items.has(key) ? items.get(key) : null),
      setItem: (key, value) => items.set(key, String(value)),
      removeItem: key => items.delete(key),
      clear: () => items.clear(),
    },
  });
  return items;
}

const setPath = pathname => window.history.replaceState({}, '', pathname);

describe('estado único de carga en ficha Compacta (DEC-061)', () => {
  let stage;

  beforeEach(() => {
    installLocalStorage();
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    document.documentElement.style.removeProperty('--hhr-loading-bar');
    setPath('/dashboard/encounter-list/42');
  });

  afterEach(() => {
    stage?.dispose();
    stage = null;
    vi.useRealTimers();
    delete globalThis.chrome;
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    document.documentElement.style.removeProperty('--hhr-loading-bar');
  });

  it('ignora pistas tardías de otro episodio y limpia la pista al navegar', () => {
    stage = globalThis.HhrFichaLoadingStage.create({ themes:{cached:()=> 'compact'} });
    const hint = encId => window.dispatchEvent(new MessageEvent('message', {
      source:window, origin:location.origin, data:{type:'HHR_PATIENT_HEADER_HINT', encId, bed:'R1'},
    }));
    hint('42');
    hint('43');
    expect(stage.latestHeaderHint()?.encId).toBe('42');
    setPath('/dashboard/encounter-list/43');
    window.dispatchEvent(new Event('popstate'));
    hint('42');
    expect(stage.latestHeaderHint()).toBeNull();
  });

  it('cancela el guardado pendiente al salir y reconoce la ruta al restaurar', () => {
    vi.useFakeTimers();
    const root = document.documentElement;
    root.dataset.hhrFichaTheme = 'compact';
    stage = globalThis.HhrFichaLoadingStage.create({ themes:{cached:()=> 'compact'} });
    stage.afterWrite();
    expect(root.hasAttribute('data-hhr-tab-pending')).toBe(true);
    window.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(300);
    expect(stage.isActive()).toBe(false);
    expect(root.hasAttribute('data-hhr-tab-pending')).toBe(false);
    setPath('/dashboard/reports');
    window.dispatchEvent(Object.assign(new Event('pageshow'), {persisted:true}));
    expect(root.dataset.hhrDashboardView).toBe('reports');
  });

  it('presenta las rutas del menú antes de montar main y respeta el tema sin activar la ficha (DEC-078, DEC-117)', () => {
    const root = document.documentElement;
    setPath('/dashboard/reports/?tab=2');
    stage = globalThis.HhrFichaLoadingStage.create({ themes:{cached:()=> 'compact'} });
    expect(root.dataset.hhrDashboardView).toBe('reports');
    expect(root.hasAttribute('data-hhr-ficha-theme')).toBe(false);
    stage.syncDashboard('off');
    expect(root.hasAttribute('data-hhr-dashboard-view')).toBe(false);
    stage.syncDashboard('reading');
    expect(root.hasAttribute('data-hhr-dashboard-view')).toBe(false);
    setPath('/dashboard/care-plan-execute');
    window.dispatchEvent(new Event('popstate'));
    expect(root.dataset.hhrDashboardView).toBe('care-execution');
    setPath('/dashboard/reports/other');
    window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
    expect(root.hasAttribute('data-hhr-dashboard-view')).toBe(false);
  });

  it.each([true, false])('libera un Resumen organizado sin animación solo en un cambio directo, directo=%s (DEC-061)', direct => {
    vi.useFakeTimers();
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = '<header id="menu-app-bar-element"></header><main>' +
      '<header class="MuiAppBar-root"><button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></header>' +
      '<div data-hhr-round="frame" data-hhr-round-columns><div data-hhr-round="note">' +
      '<section data-hhr-ficha-summary-card="wide" class="MuiCard-root">Evolución</section></div>' +
      '<div data-hhr-reading="vital-grid"></div></div></main>';
    stage = globalThis.HhrFichaLoadingStage.create();
    const old = document.querySelector('[data-hhr-round="frame"]');
    expect(stage.start({routeChange:true})).toBe(true);
    const next = old.cloneNode(true);
    old.replaceWith(next);
    if (direct) {
      stage.sync();
      expect(stage.isActive()).toBe(false);
      expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
      return;
    }
    next.removeAttribute('data-hhr-round-columns');
    stage.sync();
    expect(stage.isActive()).toBe(true);
    next.setAttribute('aria-busy','true');
    next.setAttribute('data-hhr-round-columns','');
    stage.sync();
    expect(stage.isActive()).toBe(true);
    next.removeAttribute('aria-busy');
    stage.sync();
    expect(stage.isActive()).toBe(false);
    const veil = document.getElementById('hhr-ficha-loading-stage');
    expect(veil.style.animationDuration).toBe('32ms');
    vi.advanceTimersByTime(31);
    expect(veil.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(veil.isConnected).toBe(false);
  });

  function mountReadingRow() {
    document.body.innerHTML = `<header id="menu-app-bar-element"></header><main>
      <header class="MuiAppBar-root"><button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></header>
      <div data-hhr-round="frame" data-hhr-round-columns data-hhr-round-clinical>
        <div data-hhr-round="diagnosis">Diagnóstico</div>
        <div data-hhr-round="note"><section data-hhr-ficha-summary-card="wide" class="MuiCard-root"><div class="MuiCardContent-root">Nota</div></section></div>
        <div data-hhr-round="vitals"><div data-hhr-reading="vital-grid"><span>FC</span></div></div>
        <div data-hhr-round="peer"><div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></div>
      </div></main>`;
  }

  const states = ['lista', 'doble', 'otra ficha', 'ocupada', 'progreso', 'cabecera', 'sin zona', 'alertas',
    'vitales ocultos', 'cuadrícula vacía', 'diagnóstico oculto', 'estrecha', 'botón', 'error', 'cabecera tardía', 'solo cabecera'];
  it.each(states.flatMap(state => [['volver', state], ['guardar', state]]))(
    'al %s respeta el estado de la fila frente a tarjetas secundarias pendientes, caso %s (DEC-118)', async (action, scenario) => {
      vi.useFakeTimers();
      vi.stubGlobal('matchMedia', query => ({matches:scenario !== 'estrecha' && query.includes('min-width')}));
      try {
        document.documentElement.dataset.hhrFichaTheme = 'compact';
        mountReadingRow();
        const frame = document.querySelector('[data-hhr-round="frame"]');
        const tab = document.querySelector('[role=tab]');
        stage = globalThis.HhrFichaLoadingStage.create({themes:{cached:() => 'compact'}});
        if (action === 'guardar') stage.afterWrite();
        else {
          tab.setAttribute('aria-selected','false');
          tab.click();
          tab.setAttribute('aria-selected','true');
        }
        frame.setAttribute('data-hhr-round-arriving','');
        vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 1);
        const cover = document.getElementById('hhr-ficha-loading-stage');
        expect(stage.isActive()).toBe(true);
        const peer = frame.lastElementChild;
        // A pending card has a skeleton in its subtitle as well as in its content.
        peer.firstElementChild.insertAdjacentHTML('afterbegin','<div class="MuiCardHeader-root"><span class="MuiCardHeader-subheader"><span class="MuiSkeleton-root"></span></span></div>');
        if (scenario === 'doble') frame.after(frame.cloneNode(true));
        if (scenario === 'otra ficha') frame.replaceWith(frame.cloneNode(true));
        if (scenario === 'ocupada') frame.setAttribute('aria-busy','true');
        if (scenario === 'progreso') frame.insertAdjacentHTML('beforeend','<div class="MuiCircularProgress-root"></div>');
        if (scenario === 'cabecera') tab.after(Object.assign(document.createElement('span'), {className:'MuiSkeleton-root'}));
        if (scenario === 'sin zona') peer.removeAttribute('data-hhr-round');
        if (scenario === 'alertas') peer.dataset.hhrRound='alerts';
        if (scenario === 'cuadrícula vacía') frame.querySelector('[data-hhr-reading="vital-grid"]').replaceChildren();
        if (scenario === 'vitales ocultos') frame.querySelector('[data-hhr-round="vitals"]').hidden=true;
        if (scenario === 'diagnóstico oculto') frame.querySelector('[data-hhr-round="diagnosis"]').setAttribute('aria-hidden','true');
        if (scenario === 'botón') frame.insertAdjacentHTML('beforeend','<button aria-busy="true"><i class="MuiCircularProgress-root"></i></button>');
        if (scenario === 'error') frame.insertAdjacentHTML('beforeend','<div role="alert">Error de prueba</div>');
        const bar = Object.assign(document.createElement('span'), {className:'MuiSkeleton-root'});
        const delayed = scenario === 'cabecera tardía' || scenario === 'solo cabecera';
        if (scenario === 'solo cabecera') peer.remove();
        if (delayed) tab.after(bar);
        frame.removeAttribute('data-hhr-round-arriving');
        await Promise.resolve();
        if (delayed) {
          stage.sync();
          expect(stage.isActive()).toBe(true);
          bar.remove();
          await Promise.resolve();
          stage.sync();
        }
        const instant = delayed || ['lista', 'botón'].includes(scenario);
        const wait = !instant && scenario !== 'error' && !(action === 'guardar' && scenario === 'estrecha');
        expect(stage.isActive()).toBe(wait);
        if (instant) expect(cover.isConnected).toBe(false);
        vi.advanceTimersByTime(240);
        expect(cover.isConnected).toBe(wait);
        expect(peer.querySelector('.MuiSkeleton-root')).not.toBeNull();
        if (wait) {
          vi.advanceTimersByTime(2700);
          expect(cover.isConnected).toBe(false);
        }
      } finally { vi.unstubAllGlobals(); }
    }
  );

  it.each(['guardar', 'volver', 'recarga', 'error', 'límite', 'sin mediciones', 'vacía de inicio', 'vacía al guardar', 'vacía al volver', 'otra fila', 'oculta', 'ocupada'])(
    'protege la fila durante el recambio sin marcadores de carga, caso %s (DEC-118)', async scenario => {
      vi.useFakeTimers();
      vi.stubGlobal('matchMedia', query => ({ matches:query.includes('min-width') }));
      try {
        document.documentElement.dataset.hhrFichaTheme = 'compact';
        mountReadingRow();
        const frame = document.querySelector('[data-hhr-round="frame"]');
        frame.lastElementChild.remove();
        const grid = frame.querySelector('[data-hhr-reading="vital-grid"]');
        const card = grid.parentElement;
        if (scenario === 'sin mediciones') grid.remove();
        if (scenario === 'vacía de inicio') grid.replaceChildren();
        stage = globalThis.HhrFichaLoadingStage.create({themes:{cached:() => 'compact'}});
        frame.setAttribute('data-hhr-round-arriving', '');
        if (scenario === 'recarga') stage.onMutations([{type:'childList', addedNodes:[frame]}]);
        else if (scenario === 'volver' || scenario === 'vacía al volver') {
          const tab = document.querySelector('[role=tab]');
          tab.setAttribute('aria-selected','false');
          tab.click();
          tab.setAttribute('aria-selected','true');
        } else stage.afterWrite();
        vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 1);
        const cover = document.getElementById('hhr-ficha-loading-stage');
        expect(stage.isActive()).toBe(true);
        if (scenario === 'oculta') card.setAttribute('aria-hidden', 'true');
        else if (scenario === 'ocupada') card.setAttribute('aria-busy', 'true');
        else if (scenario.startsWith('vacía')) grid.replaceChildren();
        else grid.remove();
        if (scenario === 'otra fila') {
          const next = frame.cloneNode(true);
          frame.replaceWith(next);
          stage.sync();
          next.removeAttribute('data-hhr-round-arriving');
        } else frame.removeAttribute('data-hhr-round-arriving');
        await Promise.resolve();
        vi.advanceTimersByTime(400);
        if (['sin mediciones','vacía de inicio','otra fila'].includes(scenario)) return expect(cover.isConnected).toBe(false);
        expect(cover.isConnected).toBe(true);
        if (scenario === 'límite') vi.advanceTimersByTime(2600);
        else if (scenario === 'error') frame.insertAdjacentHTML('beforeend', '<div role="alert">Error</div>');
        else if (scenario === 'oculta') card.removeAttribute('aria-hidden');
        else if (scenario === 'ocupada') card.removeAttribute('aria-busy');
        else if (scenario.startsWith('vacía')) grid.append(document.createElement('span'));
        else card.append(grid);
        await Promise.resolve();
        vi.advanceTimersByTime(scenario === 'error' ? 220 : 32);
        expect(cover.isConnected).toBe(false);
      } finally { vi.unstubAllGlobals(); }
    }
  );

  it.each(['guardar', 'volver', 'otra fila', 'estrecha'])('acorta la salida solo para la fila asentada al %s (DEC-118)', async scenario => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', query => ({matches:scenario !== 'estrecha' && query.includes('min-width')}));
    try {
      document.documentElement.dataset.hhrFichaTheme = 'compact';
      mountReadingRow();
      const frame = document.querySelector('[data-hhr-round="frame"]');
      frame.lastElementChild.remove();
      stage = globalThis.HhrFichaLoadingStage.create({themes:{cached:() => 'compact'}});
      const tab = document.querySelector('[role=tab]');
      if (scenario === 'volver') {
        tab.setAttribute('aria-selected','false');
        tab.click();
        tab.setAttribute('aria-selected','true');
      } else stage.afterWrite();
      frame.setAttribute('data-hhr-round-arriving','');
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 1);
      const cover = document.getElementById('hhr-ficha-loading-stage');
      expect(stage.isActive()).toBe(true);
      frame.removeAttribute('data-hhr-round-arriving');
      if (scenario === 'otra fila') frame.replaceWith(frame.cloneNode(true));
      // The arrival mark was removed by the layout after measuring the same row across frames.
      await Promise.resolve();
      if (scenario === 'otra fila') stage.sync();
      expect(stage.isActive()).toBe(false);
      vi.advanceTimersByTime(32);
      expect(cover.isConnected).toBe(['otra fila','estrecha'].includes(scenario));
    } finally { vi.unstubAllGlobals(); }
  });

  it.each(['completa', 'intermedia', 'anterior', 'doble', 'pendiente', 'estrecha'])(
    'tras una barra sin ficha solo presenta el reemplazo directo y completo, caso %s (DEC-061)', scenario => {
      vi.useFakeTimers();
      vi.stubGlobal('matchMedia', query => ({ matches:scenario !== 'estrecha' && query.includes('min-width') }));
      try {
        document.documentElement.dataset.hhrFichaTheme = 'compact';
        mountReadingRow();
        const old = document.querySelector('[data-hhr-round="frame"]');
        old.lastElementChild.remove();
        stage = globalThis.HhrFichaLoadingStage.create();
        stage.start({routeChange:true});
        const bar = document.createElement('div');
        bar.className = 'MuiLinearProgress-root';
        old.replaceWith(bar);
        stage.sync();
        const veil = document.getElementById('hhr-ficha-loading-stage');
        vi.advanceTimersByTime(750);
        expect(veil.isConnected).toBe(true);
        const next = scenario === 'anterior' ? old : old.cloneNode(true);
        bar.replaceWith(next);
        if (scenario === 'doble') next.after(next.cloneNode(true));
        if (scenario === 'pendiente') next.setAttribute('aria-busy', 'true');
        if (scenario === 'intermedia') {
          next.setAttribute('data-hhr-round-arriving', '');
          stage.sync();
          expect(stage.isActive()).toBe(true);
          next.removeAttribute('data-hhr-round-arriving');
        }
        stage.sync();
        expect(veil.isConnected).toBe(scenario !== 'completa');
        if (scenario === 'pendiente') expect(stage.isActive()).toBe(true);
        if (scenario === 'intermedia') expect(veil.style.animationDuration).toBe('32ms');
      } finally {
        vi.unstubAllGlobals();
      }
    }
  );

  it('comprueba la llegada antes del siguiente fotograma sin adelantar una fila ocupada (DEC-061)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', query => ({ matches:query.includes('min-width') }));
    try {
      document.documentElement.dataset.hhrFichaTheme = 'compact';
      mountReadingRow();
      const frame = document.querySelector('[data-hhr-round="frame"]');
      frame.setAttribute('data-hhr-round-arriving', '');
      stage = globalThis.HhrFichaLoadingStage.create();
      stage.onMutations([{type:'childList', addedNodes:[frame]}]);
      frame.setAttribute('aria-busy', 'true');
      frame.removeAttribute('data-hhr-round-arriving');
      await Promise.resolve();
      expect(stage.isActive()).toBe(true);
      frame.setAttribute('data-hhr-round-arriving', '');
      frame.removeAttribute('aria-busy');
      stage.sync();
      frame.removeAttribute('data-hhr-round-arriving');
      await Promise.resolve();
      expect(stage.isActive()).toBe(false);
      expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['lista', 'enfermería', 'secundaria', 'otra fila', 'doble', 'otra pestaña', 'diagnosis', 'note', 'vitals',
    'oculta', 'ocupada', 'progreso', 'estrecha', 'sin cabecera', 'error', 'interrumpida'])(
    'al recargar sin marca de llegada comprueba la misma fila antes de omitir la animación, caso %s (DEC-118)', scenario => {
      vi.useFakeTimers();
      vi.stubGlobal('matchMedia', query => ({ matches:scenario !== 'estrecha' && query.includes('min-width') }));
      try {
        if (scenario === 'enfermería') setPath('/dashboard/encounter-list-nurse/42');
        document.documentElement.dataset.hhrFichaTheme = 'compact';
        mountReadingRow();
        const frame = document.querySelector('[data-hhr-round="frame"]');
        const placeholder = document.createElement('div');
        placeholder.className = 'MuiSkeleton-root';
        frame.replaceWith(placeholder);
        const { create, GRACE_MS, FADE_MS } = globalThis.HhrFichaLoadingStage;
        stage = create();
        stage.onMutations([{type:'childList', addedNodes:[placeholder]}]);
        const cover = document.getElementById('hhr-ficha-loading-stage');
        expect(cover?.hasAttribute('data-hhr-reload')).toBe(true);
        if (scenario !== 'secundaria') frame.lastElementChild.remove();
        placeholder.replaceWith(frame);
        stage.sync();
        vi.advanceTimersByTime(GRACE_MS - 1);
        expect(cover.isConnected).toBe(true);
        if (scenario === 'otra fila') frame.replaceWith(frame.cloneNode(true));
        if (scenario === 'doble') frame.after(frame.cloneNode(true));
        if (scenario === 'otra pestaña') document.querySelector('[role=tab]').setAttribute('aria-selected','false');
        if (['diagnosis','note','vitals'].includes(scenario)) {
          const part = frame.querySelector('[data-hhr-round="' + scenario + '"]');
          part.replaceWith(part.cloneNode(true));
        }
        if (scenario === 'oculta') frame.setAttribute('aria-hidden','true');
        if (scenario === 'ocupada') frame.firstElementChild.setAttribute('aria-busy','true');
        if (scenario === 'progreso') frame.insertAdjacentHTML('beforeend','<div class="MuiLinearProgress-root"></div>');
        if (scenario === 'sin cabecera') document.getElementById('menu-app-bar-element').remove();
        if (scenario === 'error') frame.insertAdjacentHTML('beforeend','<div role="alert">Error</div>');
        if (scenario === 'interrumpida') {
          frame.replaceWith(placeholder);
          stage.sync();
          placeholder.replaceWith(frame);
          stage.sync();
        }
        vi.advanceTimersByTime(1);
        expect(cover.isConnected).toBe(!['lista','enfermería','secundaria','error'].includes(scenario));
        vi.advanceTimersByTime(GRACE_MS + FADE_MS + 1);
        expect(cover.isConnected).toBe(false);
      } finally { vi.unstubAllGlobals(); }
    }
  );

  it.each(['estable', 'reemplazo', 'ocupada', 'doble', 'progreso', 'otra pestaña', 'estrecha', 'sin diagnóstico', 'oculta'])(
    'solo acorta la recarga del mismo Resumen al terminar su llegada, caso %s (DEC-061)', scenario => {
      vi.useFakeTimers();
      vi.stubGlobal('matchMedia', query => ({ matches:scenario !== 'estrecha' && query.includes('min-width') }));
      try {
        document.documentElement.dataset.hhrFichaTheme = 'compact';
        mountReadingRow();
        const frame = document.querySelector('[data-hhr-round="frame"]');
        frame.setAttribute('data-hhr-round-arriving', '');
        stage = globalThis.HhrFichaLoadingStage.create();
        stage.onMutations([{type:'childList', addedNodes:[frame]}]);
        const cover = document.getElementById('hhr-ficha-loading-stage');
        expect(cover.hasAttribute('data-hhr-reload')).toBe(true);
        vi.advanceTimersByTime(200);
        expect(stage.isActive()).toBe(true);
        frame.removeAttribute('data-hhr-round-arriving');
        if (scenario === 'reemplazo') frame.replaceWith(frame.cloneNode(true));
        if (scenario === 'doble') frame.after(frame.cloneNode(true));
        if (scenario === 'oculta') frame.setAttribute('aria-hidden', 'true');
        if (scenario === 'ocupada') frame.setAttribute('aria-busy', 'true');
        if (scenario === 'progreso') frame.insertAdjacentHTML('beforeend', '<div class="MuiLinearProgress-root"></div>');
        if (scenario === 'otra pestaña') document.querySelector('[role=tab]').setAttribute('aria-selected','false');
        if (scenario === 'sin diagnóstico') frame.firstElementChild.remove();
        stage.sync();
        expect(stage.isActive()).toBe(scenario !== 'estable');
        expect(cover.isConnected).toBe(scenario !== 'estable');
      } finally {
        vi.unstubAllGlobals();
      }
    }
  );

  it.each([false, true])('solo adelanta la fila estable de un Resumen nuevo con secciones inferiores pendientes, cambio=%s (DEC-061)', change => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', query => ({ matches:query.includes('min-width') }));
    try {
      document.documentElement.dataset.hhrFichaTheme = 'compact';
      mountReadingRow();
      const old = document.querySelector('[data-hhr-round="frame"]');
      old.setAttribute('data-hhr-round-arriving', '');
      stage = globalThis.HhrFichaLoadingStage.create();
      stage.start({routeChange:change, force:true});
      expect(stage.isActive()).toBe(true);
      const next = old.cloneNode(true);
      if (change) {
        old.removeAttribute('data-hhr-round-arriving');
        stage.sync();
        expect(stage.isActive()).toBe(true);
      }
      old.replaceWith(next);
      const pending = next.lastElementChild;
      next.removeAttribute('data-hhr-round-arriving');
      for (const role of ['diagnosis','before','note','vitals','handoff','alerts','unknown']) {
        pending.dataset.hhrRound = role;
        stage.sync();
        expect(stage.isActive()).toBe(true);
      }
      pending.dataset.hhrRound = 'peer';
      next.setAttribute('aria-busy','true');
      stage.sync();
      expect(stage.isActive()).toBe(true);
      next.removeAttribute('aria-busy');
      stage.sync();
      expect(stage.isActive()).toBe(false);
      expect(document.getElementById('hhr-ficha-loading-stage').style.animationDuration).toBe('32ms');
      vi.advanceTimersByTime(32);
      expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
      expect(pending.isConnected).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('mantiene cubierta una tarjeta intermedia que desaparece durante el cambio de ficha', () => {
    vi.useFakeTimers();
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = '<header id="menu-app-bar-element"></header><main>' +
      '<header class="MuiAppBar-root"><button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></header>' +
      '<div data-hhr-round="frame" data-hhr-round-columns><div data-hhr-round="note">' +
      '<section data-hhr-ficha-summary-card="wide" class="MuiCard-root">Evolución</section></div>' +
      '<div data-hhr-reading="vital-grid"></div></div></main>';
    stage = globalThis.HhrFichaLoadingStage.create();
    const old = document.querySelector('[data-hhr-round="frame"]');
    old.setAttribute('data-hhr-round-arriving', '');
    expect(stage.start({routeChange:true})).toBe(true);
    const veil = document.getElementById('hhr-ficha-loading-stage');
    const check = elapsed => {
      vi.advanceTimersByTime(elapsed);
      expect(stage.isActive()).toBe(true);
      expect(veil.isConnected).toBe(true);
    };
    check(388);
    const incoming = old.cloneNode(true);
    incoming.removeAttribute('data-hhr-round-arriving');
    incoming.removeAttribute('data-hhr-round-columns');
    old.replaceWith(incoming);
    stage.sync();
    check(59);
    incoming.remove();
    stage.sync();
    check(556);
    const final = incoming.cloneNode(true);
    final.setAttribute('aria-busy', 'true');
    document.querySelector('main').append(final);
    stage.sync();
    check(134);
    final.setAttribute('data-hhr-round-columns', '');
    stage.sync();
    check(65);
    final.removeAttribute('aria-busy');
    stage.sync();
    expect(stage.isActive()).toBe(false);
    vi.advanceTimersByTime(32);
    expect(veil.isConnected).toBe(false);
  });

  it('mantiene un único estado continuo desde el logo de Eloísa hasta el Resumen quieto sin saltos (DEC-061)', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    // 1. Eloísa monta su splash con logo-simple.png
    document.body.innerHTML =
      '<div class="MuiBox-root" id="splash-bg"><div class="MuiBox-root">' +
      '<img src="/_next/image?url=%2Fimages%2Flogo-simple.png&w=256&q=75" alt="Espere un momento por favor..." width="110" height="110">' +
      '</div></div>';

    stage = globalThis.HhrFichaLoadingStage.create();
    expect(stage.start()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');
    expect(document.getElementById('splash-bg').hasAttribute('data-hhr-ficha-splash')).toBe(true);
    const stageEl = document.getElementById('hhr-ficha-loading-stage');
    expect(stageEl).not.toBeNull();

    // 2. Eloísa reemplaza el splash por barra verde + 5 skeletons de pestañas + LinearProgress
    document.body.innerHTML =
      '<header id="menu-app-bar-element"></header>' +
      '<main><header class="MuiAppBar-root"><div class="MuiStack-root">' +
      '<span class="MuiSkeleton-root MuiSkeleton-rounded"></span>'.repeat(5) +
      '</div></header><span role="progressbar" class="MuiLinearProgress-root"></span></main>';
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');
    expect(document.getElementById('hhr-ficha-loading-stage')).not.toBeNull();

    // 3. Aparecen las pestañas reales pero sigue LinearProgress (y luego cuerpo vacío mientras carga patient)
    document.querySelector('main header.MuiAppBar-root').innerHTML =
      '<div role="tablist"><button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></div>';
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('body');
    const cover = () => document.getElementById('hhr-ficha-loading-stage');
    expect(document.documentElement.style.getPropertyValue('--hhr-loading-bar')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--hhr-loading-topbar')).toBe('');
    expect(cover().style.getPropertyValue('--hhr-loading-bar')).toBe('104px');
    expect(cover().style.getPropertyValue('--hhr-loading-topbar')).toBe('64px');
    cover().remove();
    stage.sync();
    expect(cover().style.getPropertyValue('--hhr-loading-bar')).toBe('104px');
    expect(cover().style.getPropertyValue('--hhr-loading-topbar')).toBe('64px');

    document.querySelector('.MuiLinearProgress-root').remove();
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('body');

    // 4. Monta el Resumen con marcadores y data-hhr-round-arriving (mientras secciones vacías van llegando)
    const frame = document.createElement('div');
    frame.setAttribute('data-hhr-round', 'frame');
    frame.setAttribute('data-hhr-round-arriving', '');
    frame.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
    document.querySelector('main').append(frame);
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('body');

    // 5. Desaparecen los marcadores y se levanta data-hhr-round-arriving: libera la interactividad al instante
    //    y disuelve la silueta suavemente en 120 ms antes de retirar el nodo del DOM.
    frame.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><p>Evolución</p></div></div>';
    frame.removeAttribute('data-hhr-round-arriving');
    stage.sync();
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')?.hasAttribute('data-hhr-loading-fading')).toBe(true);
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.FADE_MS);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();

    // No vuelve a aparecer en el mismo episodio ante refrescos posteriores
    expect(stage.start()).toBe(false);
  });

  it('se retira de inmediato en una página ya dibujada sin marcadores ni splash', () => {
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML = '<main><h2>Fármacos</h2><button>Validar</button></main>';
    stage = globalThis.HhrFichaLoadingStage.create();
    stage.start();
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
  });

  it('en Eloísa original o fuera de ficha no interviene ni oculta el splash nativo', () => {
    document.body.innerHTML =
      '<div class="MuiBox-root" id="splash-bg"><div class="MuiBox-root">' +
      '<img src="/_next/image?url=%2Fimages%2Flogo-simple.png" alt="Espere un momento por favor...">' +
      '</div></div>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'off' } });
    expect(stage.start()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    expect(document.getElementById('splash-bg').hasAttribute('data-hhr-ficha-splash')).toBe(false);

    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    setPath('/dashboard/reports');
    expect(stage.start()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
  });

  it('se activa al navegar desde la lista de pacientes a una ficha vía SPA y se retira si abre otra pestaña', () => {
    vi.useFakeTimers();
    setPath('/dashboard/encounter-list');
    document.body.innerHTML = '<main><table><tbody><tr><td>Lista</td></tr></tbody></table></main>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    expect(stage.start()).toBe(false);

    // Clic en un paciente: cambia la ruta antes de que React desmonte la lista
    setPath('/dashboard/encounter-list/99');
    window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
    expect(stage.isActive()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-theme')).toBe('compact');
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');

    // React monta el splash y luego cae directo a Historial (sin Resumen)
    document.body.innerHTML =
      '<div class="MuiBox-root" id="sp"><img src="/images/logo-simple.png" alt="Espere un momento por favor..."></div>';
    stage.sync();
    expect(document.getElementById('sp').hasAttribute('data-hhr-ficha-splash')).toBe(true);

    document.body.innerHTML =
      '<header id="menu-app-bar-element"></header>' +
      '<main><header class="MuiAppBar-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-history" aria-selected="true">Historial</button>' +
      '</div></header><section><div>Publicaciones</div></section></main>';
    stage.sync();
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.GRACE_MS + globalThis.HhrFichaLoadingStage.FADE_MS + 10);
    expect(stage.isActive()).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
  });

  it('reutiliza el contenedor vacío entre fichas y lo retira al desmontar (DEC-061)', () => {
    vi.useFakeTimers();
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    const { STAGE_ID, HOST_ID, isOnlyStageMutation } = globalThis.HhrFichaLoadingDom;
    stage = globalThis.HhrFichaLoadingStage.create();
    stage.start();
    const host = document.getElementById(HOST_ID);
    const first = document.getElementById(STAGE_ID);
    expect(first.parentElement).toBe(host);
    const changes = new MutationObserver(() => {});
    changes.observe(document.body, { childList:true, subtree:true });
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.MAX_TOTAL_MS + globalThis.HhrFichaLoadingStage.FADE_MS + 50);
    expect(host.isConnected).toBe(true);
    expect(host.childNodes).toHaveLength(0);
    setPath('/dashboard/encounter-list/43');
    stage.start({force:true});
    expect(document.getElementById(STAGE_ID).parentElement).toBe(host);
    expect(first.isConnected).toBe(false);
    const records = changes.takeRecords();
    changes.disconnect();
    expect(isOnlyStageMutation(records)).toBe(true);
    expect(records.some(record => record.target === document.body)).toBe(false);
    stage.dispose();
    expect(host.isConnected).toBe(false);
  });

  it('siempre libera la pantalla al cumplirse el tope máximo aunque Eloísa siga cargando', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML =
      '<div class="MuiBox-root"><img src="/images/logo-simple.png" alt="Espere un momento por favor..."></div>';
    stage = globalThis.HhrFichaLoadingStage.create();
    stage.start();
    expect(stage.isActive()).toBe(true);
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.MAX_TOTAL_MS + globalThis.HhrFichaLoadingStage.FADE_MS + 50);
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
  });

  it('hhr-ficha-themes aplica síncronamente Compacto en document_start sin esperar chrome.storage y respeta Eloísa original', async () => {
    const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'readyState');
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' });
    try {
      // Con Compacto guardado en caché local: se marca síncronamente antes del primer pintado.
      localStorage.setItem('hhr-ficha-theme-cache-v1', 'compact');
      globalThis.chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'compact' });
      new Function(themesSource)();
      expect(document.documentElement.getAttribute('data-hhr-ficha-theme')).toBe('compact');

      // Con Eloísa original en localStorage: no marca el tema.
      document.documentElement.removeAttribute('data-hhr-ficha-theme');
      localStorage.setItem('hhr-eloisa-original', '1');
      localStorage.removeItem('hhr-ficha-theme-cache-v1');
      globalThis.chrome = fakeChrome({ 'hhr-ficha-theme-v1': 'off' });
      new Function(themesSource)();
      expect(document.documentElement.hasAttribute('data-hhr-ficha-theme')).toBe(false);
    } finally {
      if (desc) Object.defineProperty(document, 'readyState', desc);
      else delete document.readyState;
    }
  });

  it('precalienta el bundle ficha-view en document_start y en pointerdown de enlaces de lista, y guarda la última pista cosmética', () => {
    const sendMessage = vi.fn(async () => ({ ok: true }));
    const runtimeMessages = { LOAD_CENTER_BUNDLE: 'RAYEN_LOAD_CENTER_BUNDLE' };

    // En ruta de ficha con Compacto: solicita ficha-view de inmediato una sola vez.
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    stage = globalThis.HhrFichaLoadingStage.create({
      themes: { cached: () => 'compact' },
      chromeApi: { runtime: { sendMessage } },
      runtimeMessages,
    });
    stage.start();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'ficha-view' });

    // Guarda en memoria la pista cosmética recibida antes de que el bundle termine de inyectar.
    window.dispatchEvent(new MessageEvent('message', {
      source: window,
      origin: window.location.origin,
      data: { type: 'HHR_PATIENT_HEADER_HINT', encId: '42', bed: 'H1C1', birthDate: '1989-06-15', estimatedAge: 37, ageUnit: 'años' },
    }));
    expect(stage.latestHeaderHint()).toEqual({
      encId: '42',
      bed: 'H1C1',
      birthDate: '1989-06-15',
      estimatedAge: 37,
      ageUnit: 'años',
    });

    // Al volver a lista de pacientes, limpia la pista, precalienta worklist en document_start y ficha-view en pointerdown (DEC-085).
    stage.dispose();
    const sendOnList = vi.fn(async () => ({ ok: true }));
    setPath('/dashboard/encounter-list');
    document.body.innerHTML = '<main><a id="go-chart" href="/dashboard/encounter-list/77">Abrir</a></main>';
    stage = globalThis.HhrFichaLoadingStage.create({
      themes: { cached: () => 'compact' },
      chromeApi: { runtime: { sendMessage: sendOnList } },
      runtimeMessages,
    });
    stage.start();
    expect(sendOnList).toHaveBeenCalledTimes(1);
    expect(sendOnList).toHaveBeenCalledWith({ type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'worklist' });
    document.getElementById('go-chart').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(sendOnList).toHaveBeenCalledTimes(2);
    expect(sendOnList).toHaveBeenLastCalledWith({ type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'ficha-view' });

    // En Eloísa original ('off') nunca precalienta los paquetes de ficha ni de lista de trabajo.
    stage.dispose();
    const sendOff = vi.fn(async () => ({ ok: true }));
    setPath('/dashboard/encounter-list');
    stage = globalThis.HhrFichaLoadingStage.create({
      themes: { cached: () => 'off' },
      chromeApi: { runtime: { sendMessage: sendOff } },
      runtimeMessages,
    });
    stage.start();
    setPath('/dashboard/encounter-list/77');
    stage.start();
    expect(sendOff).not.toHaveBeenCalled();
  });

  it('extiende el estado único de carga a recargas F5 de lista de trabajo y respeta Eloísa original', () => {
    vi.useFakeTimers();
    setPath('/dashboard/encounter-list');
    document.body.innerHTML =
      '<div class="MuiBox-root" id="wl-splash"><div class="MuiBox-root">' +
      '<img src="/images/logo-simple.png" alt="Espere un momento por favor...">' +
      '</div></div>';

    // En Eloísa original no interviene en la lista de trabajo.
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'off' } });
    expect(stage.start()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    stage.dispose();

    // En Compacto reemplaza el splash por la silueta calma de tabla hasta que lleguen filas reales.
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    expect(stage.start()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist');
    expect(document.getElementById('wl-splash').hasAttribute('data-hhr-ficha-splash')).toBe(true);
    expect(document.querySelector('#hhr-ficha-loading-stage .hhr-loading-worklist')).not.toBeNull();

    // Aparece la barra verde pero sigue el progreso de la tabla -> modo worklist-body.
    document.body.innerHTML =
      '<header id="menu-app-bar-element"></header>' +
      '<main><span role="progressbar" class="MuiLinearProgress-root"></span></main>';
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist-body');

    // Llegan las filas reales y desaparece el progreso -> libera interacción al instante y se disuelve en 120 ms.
    document.querySelector('main').innerHTML = '<table><tbody><tr><td>H1C1</td></tr></tbody></table>';
    stage.sync();
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')?.hasAttribute('data-hhr-loading-fading')).toBe(true);
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.FADE_MS);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
  });

  it('desactiva la disolución de 120 ms cuando prefers-reduced-motion está activo y al salir a Eloísa original', () => {
    vi.useFakeTimers();
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', matchMedia);
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML =
      '<div class="MuiBox-root"><img src="/images/logo-simple.png" alt="Espere un momento por favor..."></div>';
    stage = globalThis.HhrFichaLoadingStage.create();
    expect(stage.start()).toBe(true);
    document.body.innerHTML = '<header id="menu-app-bar-element"></header><main><div data-hhr-round="frame"><p>Listo</p></div></main>';
    stage.sync();
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.GRACE_MS);
    expect(stage.isActive()).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
    vi.unstubAllGlobals();
  });

  it.each([true, false])('revela Antecedentes al cargar su visor, antes del límite (carga rápida %s)', fast => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML = '<main><header class="MuiAppBar-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-antecedents" aria-selected="false">Antecedentes</button>' +
      '</div></header><div class="MuiStack-root"></div></main>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    const tab = document.querySelector('[role=tab]');
    tab.click();
    tab.setAttribute('aria-selected', 'true');
    const stack = document.querySelector('.MuiStack-root');
    stack.innerHTML = '<iframe src="https://visor.saludenred.cl/fixture"></iframe>';
    const viewer = stack.firstElementChild;
    if (fast) viewer.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 20);
    if (!fast) {
      expect(stage.isActive()).toBe(true);
      const other = document.createElement('iframe');
      stack.append(other);
      other.dispatchEvent(new Event('load'));
      vi.advanceTimersByTime(40);
      expect(stage.isActive()).toBe(true);
      stack.setAttribute('hidden', '');
      viewer.dispatchEvent(new Event('load'));
      vi.advanceTimersByTime(40);
      expect(stage.isActive()).toBe(true);
      stack.removeAttribute('hidden');
      stack.replaceChildren(viewer.cloneNode());
      stage.sync();
      expect(stage.isActive()).toBe(true);
      stack.firstElementChild.dispatchEvent(new Event('load'));
      vi.advanceTimersByTime(40);
    }
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
  });

  it('muestra silueta discreta en cambios lentos de pestaña secundaria (>180 ms) sin parpadear en cambios rápidos', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML =
      '<header id="menu-app-bar-element"></header>' +
      '<main><header class="MuiAppBar-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>' +
      '<button role="tab" id="encounter-event-tab-history" aria-selected="false">Historial</button>' +
      '</div></header><section id="summary-ok"><p>Listo</p></section></main>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    expect(stage.start()).toBe(false);

    // 1. Cambio rápido (sin loader pendiente a los 180 ms): nunca muestra silueta.
    const historyTab = document.getElementById('encounter-event-tab-history');
    historyTab.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 20);
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);

    // 2. Cambio lento (MuiLinearProgress sigue visible a los 180 ms): entra a tab-body y se retira al terminar.
    const prog = document.createElement('span');
    prog.className = 'MuiLinearProgress-root';
    document.querySelector('main').append(prog);
    historyTab.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS - 10);
    expect(stage.isActive()).toBe(false);
    vi.advanceTimersByTime(20);
    expect(stage.isActive()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('tab-body');

    prog.remove();
    stage.sync();
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
  });

  it('mantiene la barra verde visible y comportamiento equivalente en lista médica y Gestión de cuidados (DEC-070)', () => {
    vi.useFakeTimers();
    for (const worklistPath of ['/dashboard/encounter-list', '/dashboard/encounter-list-nurse']) {
      setPath(worklistPath);
      document.body.innerHTML =
        '<div class="MuiBox-root" id="wl-splash"><div class="MuiBox-root">' +
        '<img src="/images/logo-simple.png" alt="Espere un momento por favor...">' +
        '</div></div>';

      stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(stage.start()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(false);

      // Al montar la barra verde nativa (header.MuiAppBar-root sin id) y skeletons crudos en la tabla,
      // descubre la barra verde (worklist-body + data-hhr-loading-topbar) y NO trata filas skeleton como filas reales.
      document.body.innerHTML =
        '<header class="MuiAppBar-root">Eloísa</header>' +
        '<main><table><tbody><tr><td><span class="MuiSkeleton-root"></span></td></tr></tbody></table></main>';
      stage.sync();
      expect(stage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist-body');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);

      // Cuando aparece nuestra tabla compacta compartida de carga sin skeletons nativos, cede con disolución suave
      // preservando data-hhr-loading-topbar para que la barra verde nunca parpadee.
      document.querySelector('main').innerHTML =
        '<div class="hhr-worklist-loading hhr-care-loading" data-hhr-worklist-loading="" role="status">' +
        '<table><tbody><tr aria-hidden="true"><td><span class="hhr-worklist-placeholder"></span></td></tr></tbody></table></div>';
      stage.sync();
      expect(stage.isActive()).toBe(false);
      const fadingStage = document.getElementById('hhr-ficha-loading-stage');
      expect(fadingStage?.hasAttribute('data-hhr-loading-fading')).toBe(true);
      expect(fadingStage?.hasAttribute('data-hhr-loading-topbar')).toBe(true);
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.FADE_MS);
      expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();

      stage.dispose();
      stage = null;
    }
  });

  it('conserva la barra verde viva al abrir ficha médica o de enfermería desde la lista y al cargar pestañas (DEC-070)', () => {
    vi.useFakeTimers();
    for (const [listPath, fichaPath] of [
      ['/dashboard/encounter-list', '/dashboard/encounter-list/55'],
      ['/dashboard/encounter-list-nurse', '/dashboard/encounter-list-nurse/55'],
    ]) {
      setPath(listPath);
      document.body.innerHTML =
        '<header class="MuiAppBar-root">Eloísa</header>' +
        '<main><table><tbody><tr><td>Paciente sintético</td></tr></tbody></table></main>';
      stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(stage.start()).toBe(false);

      // Navegación SPA a ficha: la barra verde sigue viva desde el primer instante (data-hhr-loading-topbar).
      setPath(fichaPath);
      window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      expect(stage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);

      // Paso con #menu-app-bar-element + 5 skeletons de pestañas: barra verde sigue descubierta.
      document.body.innerHTML =
        '<header id="menu-app-bar-element"></header>' +
        '<main><header class="MuiAppBar-root"><span class="MuiSkeleton-root"></span></header>' +
        '<span role="progressbar" class="MuiLinearProgress-root"></span></main>';
      stage.sync();
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);

      // Paso con pestañas reales: cambia a body manteniendo barra verde y pestañas descubiertas.
      document.querySelector('main header.MuiAppBar-root').innerHTML =
        '<div role="tablist"><button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></div>';
      stage.sync();
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('body');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);

      stage.dispose();
      stage = null;
    }
  });

  it('agrupa ráfagas de mutaciones en un cuadro, evita cloneNode y cachea métricas de barras sin reflujos forzados (DEC-082)', async () => {
    const rafQueue = [];
    vi.stubGlobal('requestAnimationFrame', cb => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    try {
      document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
      document.body.innerHTML =
        '<div id="__next"><script>window.__noop = 1;</script>' +
        '<header id="menu-app-bar-element"></header>' +
        '<main><header class="MuiAppBar-root"><span class="MuiSkeleton-root"></span></header>' +
        '<span role="progressbar" class="MuiLinearProgress-root"></span></main></div>';

      const header = document.getElementById('menu-app-bar-element');
      const tabsBar = document.querySelector('main header.MuiAppBar-root');
      const headerRect = vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({ bottom: 64 });
      const tabsRect = vi.spyOn(tabsBar, 'getBoundingClientRect').mockReturnValue({ bottom: 96 });
      const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode');

      stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(stage.start()).toBe(true);
      expect(headerRect).toHaveBeenCalledTimes(1);
      expect(tabsRect).toHaveBeenCalledTimes(1);
      expect(cloneSpy).not.toHaveBeenCalled();

      // Ráfaga de 25 mutaciones seguidas durante hidratación: se agrupan en 1 sola ejecución por cuadro.
      const main = document.querySelector('main');
      for (let i = 0; i < 25; i++) {
        const card = document.createElement('div');
        card.className = 'MuiCard-root';
        card.innerHTML = '<div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div>';
        main.append(card);
      }
      await Promise.resolve();
      expect(rafQueue.length).toBe(1);
      rafQueue.shift()(16);

      // Las métricas medidas para los mismos elementos y ancho de ventana siguen cacheadas.
      stage.sync();
      stage.sync();
      expect(headerRect).toHaveBeenCalledTimes(1);
      expect(tabsRect).toHaveBeenCalledTimes(1);
      expect(cloneSpy).not.toHaveBeenCalled();

      // Al redimensionar la ventana se invalida la caché de alturas y se vuelve a medir una vez.
      const cover = () => document.getElementById('hhr-ficha-loading-stage'); headerRect.mockReturnValue({ bottom:72 });
      tabsRect.mockReturnValue({ bottom:56 });
      for (let i=0; i<10; i++) window.dispatchEvent(new Event('resize'));
      expect(rafQueue).toHaveLength(1);
      rafQueue.shift()(32);
      expect(headerRect).toHaveBeenCalledTimes(2);
      expect(tabsRect).toHaveBeenCalledTimes(2);
      expect(cover().style.getPropertyValue('--hhr-loading-bar')).toBe('112px');
      tabsRect.mockReturnValue({ bottom:108 });
      stage.sync();
      expect(cover().style.getPropertyValue('--hhr-loading-bar')).toBe('108px');

      // Si el usuario sale a Eloísa original, responde en el mismo microtask sin esperar un cuadro.
      document.documentElement.removeAttribute('data-hhr-ficha-theme');
      await Promise.resolve();
      expect(stage.isActive()).toBe(false);
      expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('detecta contenido visible fuera de scripts/estilos sin clonar el subárbol del documento (DEC-082)', () => {
    const cloneSpy = vi.spyOn(Node.prototype, 'cloneNode');
    try {
      document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
      document.body.innerHTML = '<div id="root"><script>const x = 1;</script><style>body{}</style><p>Listo</p></div>';
      stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(stage.start()).toBe(false);
      expect(cloneSpy).not.toHaveBeenCalled();
    } finally {
      cloneSpy.mockRestore();
    }
  });

  it('mantiene cubierta la barra verde y el stage vivo durante la brecha F5 hasta que Compacto estiliza barra y pestañas (DEC-094)', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML =
      '<div class="MuiBox-root"><img src="/images/logo-simple.png" alt="Espere un momento por favor..."></div>';
    stage = globalThis.HhrFichaLoadingStage.create();
    expect(stage.start()).toBe(true);

    // La silueta reproduce el Resumen completo (Diagnóstico, Evolución + Entrega/Alertas, Signos, Cuidados, Sin datos)
    // e incluye la silueta translúcida de la barra verde antes de revelarse (DEC-095).
    const stageEl = document.getElementById('hhr-ficha-loading-stage');
    expect(stageEl.querySelector('.hhr-loading-topbar-hint')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-diagnosis')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-note')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-handoff')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-alerts')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-vitals')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-care')).not.toBeNull();
    expect(stageEl.querySelector('.hhr-loading-quiet')).not.toBeNull();

    // 1. Eloísa monta #menu-app-bar-element crudo y SpeedDial ANTES de las pestañas de <main>.
    document.body.innerHTML =
      '<header id="menu-app-bar-element" class="MuiAppBar-root">' +
      '<div class="MuiToolbar-root"><div class="MuiStack-root"><p>Paciente</p></div>' +
      '<button aria-controls="menu-appbar">U</button></div></header>' +
      '<main><div class="MuiSpeedDial-root"><button>✎</button></div></main>';
    stage.sync();
    expect(stage.isActive()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');
    expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(false);

    // 2. Se aplica Compacto en la barra verde (patient-header + ops-header): descubre la barra verde
    //    pero mantiene vivo el stage > GRACE_MS esperando las pestañas sin caer en pantalla gris vacía.
    const header = document.getElementById('menu-app-bar-element');
    header.setAttribute('data-hhr-patient-header', '');
    header.setAttribute('data-hhr-ops-header', '');
    stage.sync();
    expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.GRACE_MS + 150);
    expect(stage.isActive()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');

    // 3. Aparecen pestañas MUI nativas sin data-hhr-ficha-primary: espera 1 cuadro hasta que Compacto las marque.
    const main = document.querySelector('main');
    const tabsHeader = document.createElement('header');
    tabsHeader.className = 'MuiAppBar-root';
    tabsHeader.innerHTML =
      '<div class="MuiTabs-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>' +
      '</div></div>';
    main.prepend(tabsHeader);
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('full');

    tabsHeader.querySelector('.MuiTabs-root').setAttribute('data-hhr-ficha-primary', '');
    stage.sync();
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('body');

    // 4. Al llegar la ronda asentada se disuelve en una sola transición suave.
    const frame = document.createElement('div');
    frame.setAttribute('data-hhr-round', 'frame');
    frame.setAttribute('data-hhr-round-arriving', '');
    frame.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
    main.append(frame);
    stage.sync();
    expect(stage.isActive()).toBe(true);
    frame.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><p>Evolución</p></div></div>';
    frame.removeAttribute('data-hhr-round-arriving');
    stage.sync();
    expect(stage.isActive()).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')?.hasAttribute('data-hhr-loading-fading')).toBe(true);
  });

  it('respeta el tope de seguridad de 900 ms si la cabecera o pestañas nunca reciben marcas Compacto (DEC-094)', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML =
      '<header id="menu-app-bar-element" class="MuiAppBar-root">' +
      '<div class="MuiToolbar-root"><div class="MuiStack-root"><p>Paciente</p></div>' +
      '<button aria-controls="menu-appbar">U</button></div></header>' +
      '<main><header class="MuiAppBar-root"><div class="MuiTabs-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>' +
      '</div></div></header><section id="diagnosisEntrySection"><p>Listo</p></section></main>';
    stage = globalThis.HhrFichaLoadingStage.create();
    expect(stage.start()).toBe(true);
    expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(false);
    vi.advanceTimersByTime(950);
    expect(stage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
  });

  it('tras guardar solo cubre una recarga completa, cede ante errores y cancela al salir de la ficha (DEC-118)', () => {
    vi.useFakeTimers();
    const root = document.documentElement;
    root.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = '<main><header class="MuiAppBar-root"><button id="encounter-event-tab-summary" ' +
      'role="tab" aria-selected="true">Resumen</button></header><section class="MuiCard-root">' +
      '<div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span><p>Contenido disponible</p></div></section></main>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes:{ cached:() => 'compact' } });
    const delay = globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS;
    stage.afterWrite();
    expect(root.hasAttribute('data-hhr-tab-pending')).toBe(true);
    vi.advanceTimersByTime(delay);
    expect(stage.isActive()).toBe(false);
    document.querySelector('main p').remove();
    stage.afterWrite();
    vi.advanceTimersByTime(delay);
    expect(root.dataset.hhrFichaLoading).toBe('tab-body');
    expect(document.querySelector('#hhr-ficha-loading-stage').dataset.hhrStageKind).toBe('ficha');
    document.querySelector('main').insertAdjacentHTML('beforeend','<div role="alert">Error de carga</div>');
    stage.sync();
    expect(stage.isActive()).toBe(false);
    stage.afterWrite();
    setPath('/auth/login');
    window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
    vi.advanceTimersByTime(delay);
    expect(root.hasAttribute('data-hhr-tab-pending')).toBe(false);
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
  });

  it.each([
    ['/dashboard/encounter-list/42', 'ficha'],
    ['/dashboard/encounter-list-nurse/42', 'tab'],
    ['/dashboard/encounter-list', 'worklist'],
    ['/dashboard/encounter-list-nurse', 'worklist'],
    ['/dashboard/care-plan-execute', 'tab'],
    ['/dashboard/reports', 'tab'],
  ])('recarga en la misma ruta %s sin tapar actualizaciones parciales ni diálogos (DEC-070, DEC-118)', (path, kind) => {
    vi.useFakeTimers();
    setPath(path);
    const root = document.documentElement;
    root.dataset.hhrFichaTheme = 'compact';
    const care = path.endsWith('execute');
    if (care) root.setAttribute('data-hhr-care-owns-view', '');
    const summary = '<button role="tab" id="encounter-event-tab-summary" aria-selected="' + (kind === 'ficha') + '">Resumen</button>';
    document.body.innerHTML = '<main><header class="MuiAppBar-root">' + summary + '</header><section></section></main>';
    const section = document.querySelector('section');
    stage = globalThis.HhrFichaLoadingStage.create({ themes:{ cached:() => 'compact' } });
    const notify = () => stage.onMutations([{type:'childList', addedNodes:[section]}]);
    const load = '<table><tbody><tr><td><span class="MuiSkeleton-root"></span></td></tr></tbody></table>';
    section.innerHTML = '<button><i class="MuiCircularProgress-root"></i></button><div role="dialog">' + load + '</div>';
    notify();
    expect(stage.isActive()).toBe(false);
    section.innerHTML = '<table><tbody><tr><td>Disponible</td></tr></tbody></table>' + load;
    notify();
    expect(stage.isActive()).toBe(false);
    section.innerHTML = load;
    notify();
    const layer = document.getElementById('hhr-ficha-loading-stage');
    expect(layer?.dataset.hhrStageKind).toBe(kind);
    stage.afterWrite();
    notify();
    expect(document.getElementById('hhr-ficha-loading-stage')).toBe(layer);
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.MAX_TAB_MS + 200);
    expect(stage.isActive()).toBe(false);
    expect(layer.isConnected).toBe(false);
    notify();
    expect(stage.isActive()).toBe(true);
    setPath('/auth/login');
    window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
    expect(document.getElementById('hhr-ficha-loading-stage')).toBeNull();
    root.removeAttribute('data-hhr-care-owns-view');
  });

  it.each(['pestaña', 'guardado'])('mantiene la misma cubierta si falta el panel tras un cambio de %s (DEC-118)', kind => {
    vi.useFakeTimers();
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    document.body.innerHTML = '<header id="menu-app-bar-element"></header>' +
      '<main><header class="MuiAppBar-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>' +
      '<button role="tab" id="encounter-event-tab-history" aria-selected="false">Historial</button>' +
      '</div></header><section id="summary-ok"><p>Listo</p></section></main>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    expect(stage.start()).toBe(false);
    if (kind === 'guardado') stage.afterWrite();
    else document.getElementById('encounter-event-tab-history').click();
    const panel = document.querySelector('section');
    panel.remove();
    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 1);
    const cover = document.getElementById('hhr-ficha-loading-stage');
    expect(cover).toBeTruthy();
    panel.innerHTML = '<span class="MuiSkeleton-root"></span>';
    document.querySelector('main').append(panel);
    stage.sync();
    expect(document.getElementById('hhr-ficha-loading-stage')).toBe(cover);
    panel.textContent = 'Módulo disponible';
    stage.sync();
    expect(stage.isActive()).toBe(false);
  });

  it('cubre el regreso lento a Resumen con silueta de ficha y silencia spinners durante el debounce (DEC-118)', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
    document.body.innerHTML =
      '<header id="menu-app-bar-element"></header>' +
      '<main><header class="MuiAppBar-root"><div role="tablist">' +
      '<button role="tab" id="encounter-event-tab-summary" aria-selected="false">Resumen</button>' +
      '<button role="tab" id="encounter-event-tab-history" aria-selected="true">Historial</button>' +
      '</div></header><section id="history-ok"><p>Eventos</p></section></main>';
    stage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    expect(stage.start()).toBe(false);

    const summaryTab = document.getElementById('encounter-event-tab-summary');
    summaryTab.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(document.documentElement.hasAttribute('data-hhr-tab-pending')).toBe(true);
    expect(stage.isActive()).toBe(false);

    const arriving = document.createElement('div');
    arriving.setAttribute('data-hhr-round', 'frame');
    arriving.setAttribute('data-hhr-round-arriving', '');
    document.querySelector('main').append(arriving);

    vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 10);
    expect(document.documentElement.hasAttribute('data-hhr-tab-pending')).toBe(false);
    expect(stage.isActive()).toBe(true);
    expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('tab-body');
    expect(document.getElementById('hhr-ficha-loading-stage')?.dataset.hhrStageKind).toBe('ficha');

    arriving.removeAttribute('data-hhr-round-arriving');
    stage.sync();
    expect(stage.isActive()).toBe(false);
  });
});

it('solo espera una ronda nueva en Resumen, sin ocultar errores ni cambios parciales (DEC-118)', () => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = '<main data-hhr-ficha-framed><button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>' +
    '<div class="MuiGrid-container"><section id="diagnosisEntrySection">Datos de prueba</section><div id="evolution">Nota</div></div></main>';
  const main = doc.querySelector('main');
  const grid = main.querySelector('div');
  const { tabPending, readReload, mayReload } = globalThis.HhrFichaLoadingDom;
  expect(mayReload([{ type:'childList', addedNodes:[grid] }])).toBe(true);
  expect(tabPending(main)).toBe(true);
  expect(readReload(main, false)).toBe('loading');
  grid.setAttribute('data-hhr-round', 'frame');
  expect(tabPending(main)).toBe(false);
  expect(readReload(main, false)).toBe('ready');
  grid.removeAttribute('data-hhr-round');
  main.querySelector('button').setAttribute('aria-selected', 'false');
  expect(tabPending(main)).toBe(false);
  main.querySelector('button').setAttribute('aria-selected', 'true');
  grid.insertAdjacentHTML('beforeend', '<span role="alert">Falló la consulta</span>');
  expect(readReload(main, false)).toBe('alert');
  expect(tabPending(main)).toBe(false);
});

it('un aviso flotante de guardado no da por listo el siguiente panel (DEC-061)', () => {
  const main = document.createElement('main');
  main.innerHTML = '<div class="MuiSnackbar-root"><p role="alert">Guardado</p></div><div role="tabpanel" aria-busy="true"></div>';
  const loading = globalThis.HhrFichaLoadingDom;
  expect(loading.tabPending(main)).toBe(true);
  expect(loading.readReload(main, false)).toBe('loading');
  main.querySelector('[role="tabpanel"]').innerHTML = '<span role="alert">Error de carga</span>';
  expect(loading.tabPending(main)).toBe(false);
  expect(loading.readReload(main, false)).toBe('alert');
});

it('detecta el retiro del contenedor del panel, pero no un traslado ni el cierre de un menú (DEC-118)', () => {
  const host = document.createElement('main');
  document.body.append(host);
  try {
    host.innerHTML = '<div><section role="tabpanel">Listo</section></div><div role="menu"><p>Opciones</p></div>';
    const [wrapper, menu] = host.children;
    const removed = node => globalThis.HhrFichaLoadingDom.mayReload([{ type:'childList', removedNodes:[node] }]);
    menu.remove();
    expect(removed(menu)).toBe(false);
    wrapper.remove();
    expect(removed(wrapper)).toBe(true);
    host.append(wrapper);
    expect(removed(wrapper)).toBe(false);
  } finally { host.remove(); }
});

it.each([
  '<div class="MuiCard-root"><div class="MuiCardContent-root"></div></div>',
  '<table><tbody></tbody></table>',
  '<form><input type="hidden"></form>',
  '<div role="menu">Opciones</div>',
  '<div class="MuiSnackbar-root"><span role="alert">Guardado</span></div>',
  '<div role="tablist"><button role="tab">Resumen</button></div>',
  '<div class="MuiPopover-root"><table><tr><td>Filtro</td></tr></table></div>',
])('una estructura vacía o flotante no adelanta el primer cuadro del panel %s (DEC-118)', html => {
  const main = document.createElement('main');
  main.innerHTML = '<div>' + html + '<section role="tabpanel"></section></div>';
  const { tabPending, readReload } = globalThis.HhrFichaLoadingDom;
  expect(tabPending(main)).toBe(true);
  expect(readReload(main, false)).toBe('gap');
  main.querySelector('section').textContent = 'Sin registros';
  expect(tabPending(main)).toBe(false);
  expect(readReload(main, false)).toBe('ready');
});

it('distingue un marcador anidado de una tarjeta con datos utilizables (DEC-061)', () => {
  const main = document.createElement('main');
  main.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><div><i class="MuiSkeleton-root"></i></div></div></div>';
  main.prepend(document.createElement('form'));
  const { readReload, mayReload } = globalThis.HhrFichaLoadingDom;
  const target = main.lastElementChild;
  target.hidden = true;
  const record = { type:'attributes', attributeName:'hidden', target };
  expect(mayReload([record])).toBe(false);
  target.hidden = false;
  expect(mayReload([record])).toBe(true);
  expect(readReload(main, false)).toBe('loading');
  main.querySelector('.MuiCardContent-root').append('Disponible');
  expect(readReload(main, false)).toBe('ready');
});

it('detecta el vaciado de un panel persistente y libera los controles sin texto (DEC-118)', () => {
  const main = document.createElement('main');
  main.innerHTML = '<section role="tabpanel"><p>Listo</p></section>';
  document.body.append(main);
  try {
    const target = main.firstElementChild;
    const record = { type:'childList', target, removedNodes:[target.firstElementChild] };
    const { mayReload, readReload, tabPending } = globalThis.HhrFichaLoadingDom;
    target.replaceChildren();
    expect(mayReload([record])).toBe(true);
    expect(readReload(main, false)).toBe('gap');
    target.innerHTML = '<form></form>';
    expect(mayReload([record])).toBe(true);
    expect(tabPending(main)).toBe(true);
    target.firstElementChild.append(document.createElement('textarea'));
    expect(readReload(main, false)).toBe('ready');
    expect(tabPending(main)).toBe(false);
  } finally { main.remove(); }
});

it('precalienta los paquetes diferidos de Plan de tratamiento, Historial y Egreso en pointerdown', () => {
  const sendMessage = vi.fn(() => Promise.resolve({ ok: true }));
  const stage = globalThis.HhrFichaLoadingStage.create({
    chromeApi: { runtime: { sendMessage } },
    runtimeMessages: { LOAD_CENTER_BUNDLE: 'RAYEN_LOAD_CENTER_BUNDLE' },
    themes: { cached: () => 'compact' },
  });
  const wrap = document.createElement('div');
  wrap.innerHTML =
    '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button>' +
    '<button role="tab" id="encounter-event-tab-care-plan" aria-selected="false">Plan</button>' +
    '<button role="tab" id="encounter-event-tab-history" aria-selected="false">Historial</button>' +
    '<button role="tab" id="encounter-event-tab-discharge" aria-selected="false">Egreso</button>';
  document.body.append(wrap);
  try {
    for (const id of ['encounter-event-tab-summary', 'encounter-event-tab-care-plan', 'encounter-event-tab-history', 'encounter-event-tab-discharge']) {
      wrap.querySelector('#' + id).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    }
    expect(sendMessage.mock.calls.map(([msg]) => msg)).toEqual([
      { type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'ficha-care-plan' },
      { type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'ficha-history' },
      { type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'ficha-discharge' },
    ]);
  } finally {
    stage.dispose();
    wrap.remove();
  }
});

it('precalienta ficha-view y worklist al pasar el puntero o enfocar enlaces, omite prerrequisitos ya cargados y revela listas compactas al instante', () => {
  vi.useFakeTimers();
  const sendMessage = vi.fn(() => Promise.resolve({ ok: true }));
  const prevPrintFlag = document.documentElement.dataset.hhrPrescriptionPrintScript;
  const prevUtils = globalThis.HhrSharedUtils;
  const prevHub = globalThis.HhrDomObserverHub;
  const prevPath = location.pathname;
  globalThis.HhrSharedUtils = globalThis.HhrSharedUtils || {};
  globalThis.HhrDomObserverHub = globalThis.HhrDomObserverHub || {};
  document.documentElement.dataset.hhrPrescriptionPrintScript = '1';
  history.replaceState({}, '', '/dashboard/encounter-list');
  document.body.innerHTML =
    '<main><a id="chart-link" href="/dashboard/encounter-list/88">Paciente</a>' +
    '<a id="nurse-link" href="/dashboard/encounter-list-nurse">Enfermería</a></main>';
  let localStage = globalThis.HhrFichaLoadingStage.create({
    themes: { cached: () => 'compact' },
    chromeApi: { runtime: { sendMessage } },
    runtimeMessages: { LOAD_CENTER_BUNDLE: 'RAYEN_LOAD_CENTER_BUNDLE' },
  });
  try {
    localStage.start();
    sendMessage.mockClear();

    // Un hover táctil o menor a 80 ms no dispara precalentamiento.
    const chartLink = document.getElementById('chart-link');
    const touchOver = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(touchOver, 'pointerType', { value: 'touch' });
    chartLink.dispatchEvent(touchOver);
    vi.advanceTimersByTime(100);
    expect(sendMessage).not.toHaveBeenCalled();

    const mouseOver = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(mouseOver, 'pointerType', { value: 'mouse' });
    chartLink.dispatchEvent(mouseOver);
    vi.advanceTimersByTime(40);
    chartLink.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }));
    vi.advanceTimersByTime(100);
    expect(sendMessage).not.toHaveBeenCalled();

    // Hover sostenido >= 80 ms precalienta ficha-view con skipPrereqs cuando document_end ya está presente.
    chartLink.dispatchEvent(mouseOver);
    vi.advanceTimersByTime(85);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'ficha-view', skipPrereqs: true });

    // En foco por teclado (>= 120 ms) sobre enlace de listado desde una ficha, precalienta el paquete worklist.
    localStage.dispose();
    sendMessage.mockClear();
    history.replaceState({}, '', '/dashboard/encounter-list/88');
    document.body.innerHTML = '<nav><a id="nurse-link" href="/dashboard/encounter-list-nurse">Enfermería</a></nav>';
    localStage = globalThis.HhrFichaLoadingStage.create({
      themes: { cached: () => 'compact' },
      chromeApi: { runtime: { sendMessage } },
      runtimeMessages: { LOAD_CENTER_BUNDLE: 'RAYEN_LOAD_CENTER_BUNDLE' },
    });
    localStage.start();
    sendMessage.mockClear();
    const nurseLink = document.getElementById('nurse-link');
    nurseLink.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(125);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'RAYEN_LOAD_CENTER_BUNDLE', bundle: 'worklist' });

    // Al volver a una lista ya compactada en DOM, levanta el velo inmediatamente sin esperar GRACE_MS.
    localStage.dispose();
    history.replaceState({}, '', '/dashboard/encounter-list-nurse');
    document.body.innerHTML =
      '<header id="menu-app-bar-element"></header>' +
      '<main><table data-hhr-compact-worklist="results"><tbody><tr><td>R1</td></tr></tbody></table></main>';
    localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
    localStage.start({ settlingRoute: true });
    expect(localStage.isActive()).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
  } finally {
    localStage?.dispose();
    document.body.replaceChildren();
    history.replaceState({}, '', prevPath);
    if (prevPrintFlag === undefined) delete document.documentElement.dataset.hhrPrescriptionPrintScript;
    else document.documentElement.dataset.hhrPrescriptionPrintScript = prevPrintFlag;
    globalThis.HhrSharedUtils = prevUtils;
    globalThis.HhrDomObserverHub = prevHub;
    vi.useRealTimers();
  }
});

it.each(['/dashboard/encounter-list', '/dashboard/encounter-list-nurse'])(
  'retiene el velo F5 en %s mientras la cabecera tiene skeleton o falta data-hhr-worklist-layout, y cede ante errores o tope de 900 ms',
  async routePath => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    history.replaceState({}, '', routePath);
    let localStage = null;
    try {
      document.body.innerHTML =
        '<div class="MuiBox-root"><img src="/images/logo-simple.png" alt="Espere un momento por favor..."></div>';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist');

      // 1. Cabecera con skeleton interno no descubre la barra verde todavía.
      document.body.innerHTML =
        '<header class="MuiAppBar-root"><span class="MuiSkeleton-root"></span></header>' +
        '<main><div class="MuiBox-root" id="wl-box">' +
        '<div role="tablist"><button role="tab">Pacientes</button></div>' +
        '<div class="MuiPaper-root"><input id="search-encounter-list"></div>' +
        '<div role="tabpanel"><div data-hhr-worklist-loading=""><table><tbody><tr><td></td></tr></tbody></table></div></div>' +
        '</div></main>';
      localStage.sync();
      expect(localStage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist');

      // 2. Cabecera lista, pero el shell de filtros aún no recibe data-hhr-worklist-layout -> mantiene worklist-body.
      document.querySelector('header .MuiSkeleton-root').remove();
      localStage.sync();
      expect(localStage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist-body');

      // 3. Al marcar data-hhr-worklist-layout, el observador suelta el velo en el mismo ciclo sin esperar un cuadro extra.
      document.getElementById('wl-box').setAttribute('data-hhr-worklist-layout', routePath.endsWith('-nurse') ? 'care' : 'medical');
      await Promise.resolve();
      expect(localStage.isActive()).toBe(false);
      expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);

      // 4. Si llega un error visible antes del marcado de layout, el velo cede de inmediato (fail-closed).
      localStage.dispose();
      document.getElementById('wl-box').removeAttribute('data-hhr-worklist-layout');
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start({ force: true })).toBe(true);
      expect(localStage.isActive()).toBe(true);
      document.querySelector('[role="tabpanel"]').insertAdjacentHTML('beforeend', '<div role="alert">Error de carga</div>');
      localStage.sync();
      expect(localStage.isActive()).toBe(false);

      // 5. Si data-hhr-worklist-layout nunca llega, el tope de seguridad de 900 ms libera el velo.
      localStage.dispose();
      document.querySelector('[role="alert"]').remove();
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start({ force: true })).toBe(true);
      expect(localStage.isActive()).toBe(true);
      vi.advanceTimersByTime(950);
      expect(localStage.isActive()).toBe(false);
    } finally {
      localStage?.dispose();
      document.body.replaceChildren();
      document.documentElement.removeAttribute('data-hhr-ficha-loading');
      document.documentElement.removeAttribute('data-hhr-loading-topbar');
      history.replaceState({}, '', prevPath);
      vi.useRealTimers();
    }
  }
);

describe('armonía de transiciones en listas de trabajo: F5 sin destello gris, worklist-table y SPA sin borrar barra verde (DEC-181)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
    document.documentElement.removeAttribute('data-hhr-loading-topbar');
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
  });

  it('mantiene el velo verde en F5 ante shell SSR vacío y cuando filtros montan antes que header, y usa worklist-table durante fetch médico vacío (DEC-181)', async () => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    history.replaceState({}, '', '/dashboard/encounter-list');
    let localStage = null;
    try {
      // 1. F5 con shell SSR vacío de Next.js (readyState=complete sin header ni texto): no libera a gris vacío.
      document.body.innerHTML = '<div class="MuiBox-root"></div>';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(false);

      // 2. Filtros y pestañas montan antes que <header>: sigue reteniendo la barra verde (sin exponer pantalla sin header).
      document.body.innerHTML =
        '<main><div class="MuiBox-root" id="wl-box" data-hhr-worklist-layout="medical">' +
        '<div data-hhr-worklist-rail="" role="tablist"><button role="tab" aria-selected="true">Pacientes sin médico</button></div>' +
        '<div data-hhr-worklist-filterbar="" class="MuiPaper-root"><input id="search-encounter-list"></div>' +
        '<div role="tabpanel"></div></div></main>';
      localStage.sync();
      expect(localStage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist');

      // 3. Aparece <header> ya adoptado mientras [role="tabpanel"] sigue vacío -> pasa a worklist-table bajo el riel real.
      const header = document.createElement('header');
      header.className = 'MuiAppBar-root';
      header.setAttribute('data-hhr-ops-header', '');
      header.innerHTML = '<button aria-controls="menu-appbar">U</button>';
      document.body.prepend(header);
      localStage.sync();
      expect(localStage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist-table');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);

      // 4. Al llegar estado vacío explícito («No hay pacientes asignados»), cede de inmediato sin esperar límite.
      document.querySelector('[role="tabpanel"]').innerHTML = '<p>No hay pacientes asignados</p>';
      localStage.sync();
      expect(localStage.isActive()).toBe(false);
      expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);
      expect(document.getElementById('hhr-ficha-loading-stage')?.dataset.hhrStageMode).toBe('worklist-table');
    } finally {
      localStage?.dispose();
      history.replaceState({}, '', prevPath);
    }
  });

  it('no cubre la barra verde viva con velo provisional al navegar por SPA entre lista médica y Gestión de cuidados (DEC-181)', () => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    history.replaceState({}, '', '/dashboard/encounter-list');
    let localStage = null;
    try {
      document.body.innerHTML =
        '<header class="MuiAppBar-root" data-hhr-ops-header=""><button aria-controls="menu-appbar">U</button></header>' +
        '<main><table data-hhr-compact-worklist="results"><tbody><tr><td>R1</td></tr></tbody></table></main>';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start()).toBe(false);

      const seenModes = [];
      const origSet = document.documentElement.setAttribute.bind(document.documentElement);
      const spy = vi.spyOn(document.documentElement, 'setAttribute').mockImplementation((name, val) => {
        if (name === 'data-hhr-ficha-loading') seenModes.push(val);
        return origSet(name, val);
      });
      history.replaceState({}, '', '/dashboard/encounter-list-nurse');
      document.querySelector('main').innerHTML = '<div class="MuiBox-root"></div>';
      window.dispatchEvent(new Event('hhr:fichamedico-locationchange'));
      spy.mockRestore();

      expect(seenModes).not.toContain('worklist');
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist-body');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);
    } finally {
      localStage?.dispose();
      history.replaceState({}, '', prevPath);
    }
  });

  it('usa worklist-table con debounce de 180 ms al cambiar pestañas lentas en lista médica y omite cambios rápidos o en OFF (DEC-182)', () => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    history.replaceState({}, '', '/dashboard/encounter-list');
    let localStage = null;
    try {
      document.body.innerHTML =
        '<header class="MuiAppBar-root" data-hhr-ops-header=""><button aria-controls="menu-appbar">U</button></header>' +
        '<main><div class="MuiBox-root" data-hhr-worklist-layout="medical">' +
        '<div data-hhr-worklist-rail="" role="tablist">' +
        '<button role="tab" id="t0" aria-selected="true">Pacientes sin médico</button>' +
        '<button role="tab" id="t1" aria-selected="false">Mis pacientes</button>' +
        '</div>' +
        '<div data-hhr-worklist-filterbar="" class="MuiPaper-root"><input id="search-encounter-list"></div>' +
        '<div role="tabpanel"><table><tbody><tr><td>H1C1</td></tr></tbody></table></div>' +
        '</div></main>';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start()).toBe(false);

      // 1. Cambio rápido (<180 ms, el panel ya tiene filas): nunca activa worklist-table.
      const tab1 = document.getElementById('t1');
      tab1.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
      expect(document.documentElement.hasAttribute('data-hhr-tab-pending')).toBe(true);
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 20);
      expect(localStage.isActive()).toBe(false);
      expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);

      // 2. Cambio lento (>180 ms, [role="tabpanel"] queda vacío esperando red): activa worklist-table bajo el riel real.
      const panel = document.querySelector('[role="tabpanel"]');
      panel.innerHTML = '';
      tab1.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS - 10);
      expect(localStage.isActive()).toBe(false);
      vi.advanceTimersByTime(20);
      expect(localStage.isActive()).toBe(true);
      expect(document.documentElement.getAttribute('data-hhr-ficha-loading')).toBe('worklist-table');
      expect(document.documentElement.hasAttribute('data-hhr-loading-topbar')).toBe(true);

      // Al llegar «No hay pacientes asignados» (o filas reales), cede suavemente.
      panel.innerHTML = '<p>No hay pacientes asignados</p>';
      localStage.sync();
      expect(localStage.isActive()).toBe(false);
      expect(document.documentElement.hasAttribute('data-hhr-ficha-loading')).toBe(false);

      // 3. Si existe la tabla compacta de carga de Gestión de cuidados, nunca se superpone.
      panel.innerHTML = '<div data-hhr-worklist-loading=""><table><tbody><tr aria-hidden="true"><td></td></tr></tbody></table></div>';
      tab1.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 20);
      expect(localStage.isActive()).toBe(false);

      // 4. En Eloísa original (OFF), nunca se activa.
      localStage.dispose();
      panel.innerHTML = '';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'off' } });
      tab1.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 20);
      expect(localStage.isActive()).toBe(false);
    } finally {
      localStage?.dispose();
      history.replaceState({}, '', prevPath);
    }
  });

  it('libera la llegada inicial en viewport estrecho y en fichas sin signos vitales con status-card asentada, manteniendo fail-closed ante vital-grid vacía (DEC-186)', async () => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    let localStage;
    try {
      // 1. Viewport estrecho (<1100 px): readingRow(..., narrow=true) libera mientras peers inferiores aún muestran skeletons.
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      history.replaceState({}, '', '/dashboard/encounter-list/860');
      document.documentElement.dataset.hhrFichaTheme = 'compact';
      document.body.innerHTML =
        '<header id="menu-app-bar-element" data-hhr-patient-header="" data-hhr-ops-header="">' +
        '<div class="MuiToolbar-root"><div class="MuiStack-root"><p>Paciente Sintético</p></div></div></header>' +
        '<main><header class="MuiAppBar-root"><div class="MuiTabs-root" data-hhr-ficha-primary="">' +
        '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></div></header>' +
        '<div data-hhr-round="frame" data-hhr-round-arriving="">' +
        '<div data-hhr-round="diagnosis"><section id="diagnosisEntrySection"><p>Diagnóstico</p></section></div>' +
        '<div data-hhr-round="note"><section id="observationEntrySection" data-hhr-ficha-summary-card="wide"><p>Evolución</p></section></div>' +
        '<div data-hhr-round="peer"><section id="vitalSignsEntry" data-hhr-reading="status-card"><p data-hhr-reading="status-message">Sin registros</p></section></div>' +
        '<div data-hhr-round="peer"><div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div></div>' +
        '</div></main>';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      expect(localStage.start()).toBe(true);
      expect(localStage.isActive()).toBe(true);

      // Al retirar data-hhr-round-arriving, el observador en routeKind === 'ficha' ejecuta sync() de inmediato.
      const frame = document.querySelector('[data-hhr-round="frame"]');
      frame.removeAttribute('data-hhr-round-arriving');
      await Promise.resolve();
      expect(localStage.isActive()).toBe(false);

      // 2. Fail-closed: vital-grid vacío (re-montaje) nunca cuenta como settled empty.
      frame.innerHTML =
        '<div data-hhr-round="diagnosis"><section id="diagnosisEntrySection"><p>Diagnóstico</p></section></div>' +
        '<div data-hhr-round="note"><section id="observationEntrySection" data-hhr-ficha-summary-card="wide"><p>Evolución</p></section></div>' +
        '<div data-hhr-round="vitals"><div data-hhr-reading="vital-grid"></div></div>';
      expect(globalThis.HhrFichaLoadingDom.readingRow(frame, document.querySelector('main'), false, true)).toBeNull();
      expect(globalThis.HhrFichaLoadingDom.vitalSurface(frame)).toBeNull();

      // 3. Hover en pestañas secundarias (incluyendo alta de enfermería) resuelve paquete diferido (DEC-187).
      const nurseTab = document.createElement('button');
      nurseTab.setAttribute('role', 'tab');
      nurseTab.id = 'encounter-event-tab-nurse-discharge';
      nurseTab.setAttribute('aria-selected', 'false');
      expect(globalThis.HhrFichaLoadingDom.linkWarmTarget(nurseTab, globalThis.HhrEloisaMap)?.[0]).toBe('ficha-discharge');
    } finally {
      localStage?.dispose();
      vi.unstubAllGlobals();
      history.replaceState({}, '', prevPath);
    }
  });

  it('cubre recarga masiva post-firma cuando hay >=2 tarjetas skeleton aunque Observaciones ya tenga textarea y dispara hhr:ficha-stage-settled (DEC-188)', () => {
    vi.useFakeTimers();
    const prevPath = location.pathname;
    history.replaceState({}, '', '/dashboard/encounter-list/880');
    let localStage = null;
    const settledEvents = [];
    const onSettled = event => settledEvents.push({
      detail: event.detail,
      loadingAttrDuringEvent: document.documentElement.getAttribute('data-hhr-ficha-loading'),
    });
    document.addEventListener('hhr:ficha-stage-settled', onSettled);
    try {
      document.documentElement.dataset.hhrFichaTheme = 'compact';
      document.body.innerHTML =
        '<header id="menu-app-bar-element" data-hhr-patient-header="" data-hhr-ops-header="">' +
        '<div class="MuiToolbar-root"><div class="MuiStack-root"><p>Paciente Sintético</p></div></div></header>' +
        '<main><header class="MuiAppBar-root"><div class="MuiTabs-root" data-hhr-ficha-primary="">' +
        '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></div></header>' +
        '<section id="observationEntrySection"><div class="MuiCard-root"><textarea>Nota</textarea></div></section>' +
        '<section id="diagnosisEntrySection"><div class="MuiCard-root"><span class="MuiSkeleton-root"></span></div></section>' +
        '<section id="medicationEntrySection"><div class="MuiCard-root"><span class="MuiSkeleton-root"></span></div></section>' +
        '</main>';

      const main = document.querySelector('main');
      // Con >=2 tarjetas en skeleton, readReload retorna 'loading' sin ser engañado por el textarea de Observaciones.
      expect(globalThis.HhrFichaLoadingDom.readReload(main, false, null)).toBe('loading');

      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      localStage.afterWrite();
      vi.advanceTimersByTime(globalThis.HhrFichaLoadingStage.TAB_DEBOUNCE_MS + 20);
      expect(localStage.isActive()).toBe(true);

      // Al asentarse las tarjetas (0-1 skeletons), libera y emite hhr:ficha-stage-settled ANTES de levantar el velo.
      document.querySelectorAll('.MuiSkeleton-root').forEach(el => el.remove());
      expect(globalThis.HhrFichaLoadingDom.readReload(main, false, null)).toBe('ready');
      localStage.sync();
      expect(localStage.isActive()).toBe(false);
      expect(settledEvents).toHaveLength(1);
      expect(settledEvents[0].detail).toEqual({ kind: 'tab' });
      expect(settledEvents[0].loadingAttrDuringEvent).toBe('tab-body');

      // Con solo 1 tarjeta skeleton (ej. suspender un fármaco puntual), readReload permanece en calma sin velo global.
      document.querySelector('#medicationEntrySection .MuiCard-root').innerHTML = '<span class="MuiSkeleton-root"></span>';
      expect(globalThis.HhrFichaLoadingDom.readReload(main, false, null)).toBe('ready');
    } finally {
      document.removeEventListener('hhr:ficha-stage-settled', onSettled);
      localStage?.dispose();
      history.replaceState({}, '', prevPath);
    }
  });

  it('emite hhr:ficha-stage-settled al asentarse la apertura o cambio SPA de ficha, pero no al abortar en OFF (DEC-202)', () => {
    const prevPath = location.pathname;
    history.replaceState({}, '', '/dashboard/encounter-list/881');
    let localStage = null;
    const events = [];
    const onSettled = event => events.push(event.detail?.kind);
    document.addEventListener('hhr:ficha-stage-settled', onSettled);
    try {
      document.documentElement.dataset.hhrFichaTheme = 'compact';
      document.body.innerHTML =
        '<header id="menu-app-bar-element" data-hhr-patient-header="" data-hhr-ops-header="">' +
        '<div class="MuiToolbar-root"><div class="MuiStack-root"><p>Paciente Sintético</p></div></div></header>' +
        '<main><header class="MuiAppBar-root"><div class="MuiTabs-root" data-hhr-ficha-primary="">' +
        '<button role="tab" id="encounter-event-tab-summary" aria-selected="true">Resumen</button></div></header>' +
        '<div data-hhr-round="frame"><section id="observationEntrySection"><div class="MuiCard-root">Nota</div></section></div></main>';
      localStage = globalThis.HhrFichaLoadingStage.create({ themes: { cached: () => 'compact' } });
      localStage.start({ force: true, routeChange: false });
      expect(events).toEqual(['ficha']);

      // Al interrumpir en OFF no debe emitir hhr:ficha-stage-settled espurio.
      events.length = 0;
      document.querySelector('#observationEntrySection .MuiCard-root').innerHTML = '<span class="MuiSkeleton-root"></span>';
      localStage.start({ force: true, routeChange: true });
      expect(localStage.isActive()).toBe(true);
      localStage.syncDashboard('off');
      expect(events).toEqual([]);
    } finally {
      document.removeEventListener('hhr:ficha-stage-settled', onSettled);
      localStage?.dispose();
      history.replaceState({}, '', prevPath);
    }
  });
});
