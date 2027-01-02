// @vitest-environment jsdom
import * as React from 'react';
import * as runtime from 'react/jsx-runtime';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPageStorage, readExtensionAsset } from '../support/extensionAssets.js';
import { loadWorker } from '../support/workerHarness.js';

let root: Root | null = null;

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
    root = null;
  }
  document.body.replaceChildren();
  delete (self as unknown as Record<string, unknown>).webpackChunk_N_E;
  delete (globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const collectDegradations = () => {
  const events: string[] = [];
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ code?: string }>).detail;
    if (detail?.code) events.push(detail.code);
  };
  window.addEventListener('hhr-extension-degradation', listener);
  return {
    events,
    stop: () => window.removeEventListener('hhr-extension-degradation', listener),
  };
};

describe('Blindaje zero-crash en hooks MAIN, verificación Webpack y degradaciones 0-PHI', () => {
  it('HhrWorklistBoundary atrapa fallos en render de HhrSortedTable y cae a la tabla nativa sin tumbar React', async () => {
    (globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, String(value)),
    });
    const spyError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { events, stop } = collectDegradations();
    try {
      for (const file of ['contratos/eloisa-map.js', 'listas/hhr-worklist-print-column.js']) {
        Function(readExtensionAsset(file))();
      }
      const { sortedTable } = (globalThis as unknown as {
        HhrWorklistPrintColumn: {
          sortedTable: (r: typeof React, j: typeof runtime.jsx) => React.ComponentType<Record<string, unknown>>;
        };
      }).HhrWorklistPrintColumn;

      const Table = ({ columns, label }: { columns: Array<{ id: string; label: unknown }>; label?: string }) =>
        createElement('table', { 'data-fallback': label || 'adapted' },
          createElement('thead', null, createElement('tr', null, columns.map(c => createElement('th', { key: c.id }, String(c.label))))));

      // Provoca una excepción dentro de HhrSortedTable (getter que lanza al leer props.columns).
      const brokenProps = {};
      Object.defineProperty(brokenProps, 'columns', {
        enumerable: true,
        get() {
          throw new Error('simulated Rayen column shape drift');
        },
      });
      const rawProps = {
        label: 'native-safe',
        columns: [{ id: 'location', label: 'Ubicación' }, { id: 'stay', label: 'Estadía' }],
      };

      const host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
      await act(async () => {
        root!.render(runtime.jsx(sortedTable(React, runtime.jsx), {
          type: Table,
          props: brokenProps,
          rawProps,
        }));
      });

      expect(host.querySelector('table')?.getAttribute('data-fallback')).toBe('native-safe');
      expect(events).toContain('worklist_sorted_fallback');
    } finally {
      spyError.mockRestore();
      stop();
    }
  });

  it('withWorklistRows y HhrMedicationUnits degradan a render nativo ante excepciones o deriva de IDs Webpack', () => {
    const { events, stop } = collectDegradations();
    vi.stubGlobal('localStorage', createPageStorage());
    try {
      history.replaceState(null, '', '/dashboard/encounter-list');
      vi.stubGlobal('localStorage', createPageStorage());
      for (const file of [
        'contratos/eloisa-map.js',
        'listas/hhr-worklist-print-column.js',
        'ficha/hhr-medication-units-main.js',
        'listas/hhr-continuous-worklist-main.js',
      ]) {
        Function(readExtensionAsset(file))();
      }

      // 1. Deriva de React (require(12115) devuelve objeto sin useSyncExternalStore) en lista médica.
      const nativeJsx = vi.fn((type: unknown, props: unknown) => ({ type, props }));
      const req = Object.assign(
        (id: number) => {
          if (id === 95155) return { jsx: nativeJsx, jsxs: nativeJsx };
          if (id === 12115) return { drifted: true };
          return {};
        },
        { m: {} as Record<number, (m: unknown, e: unknown, r: unknown) => void> }
      );
      const chunks = (self as unknown as { webpackChunk_N_E: Array<[string[], Record<string, unknown>, (r: typeof req) => void]> }).webpackChunk_N_E;
      chunks.at(-1)![2](req);

      let capturedJsx: ((type: unknown, props: unknown) => unknown) | null = null;
      req.m[25587] = (_m, _e, localReq) => {
        const local = localReq as (id: number) => { jsx: (type: unknown, props: unknown) => unknown };
        capturedJsx = local(95155).jsx;
      };
      req.m[25587]({}, {}, req);

      const Table = () => null;
      const makeRow = (id: string) => ({
        type: 'tr',
        key: id,
        props: {
          children: [
            { type: 'td', props: { children: ['AMQI', { type: 'br', props: {} }, 'Sala', { type: 'br', props: {} }, 'R1'] } },
            { type: 'td', props: { children: { type: 'a', props: { href: '/dashboard/encounter-list/' + id, children: 'Pac ' + id } } } },
            { type: 'td', props: { children: 'GES' } },
            { type: 'td', props: { children: ['2 días', { type: 'br', props: {} }, '01-12-2026'] } },
          ],
        },
      });
      const rendered = capturedJsx!(Table, {
        listLenght: 1,
        columns: ['location', 'patient', 'ges', 'stay'].map(id => ({ id, label: id })),
        children: [makeRow('50')],
      }) as { type: unknown };
      expect(rendered.type).toBe(Table);
      expect(events).toContain('webpack_drift');

      // 2. Excepción inesperada dentro de withWorklistRows cae al render nativo intacto.
      const explodingProps = {
        columns: {
          [Symbol.isConcatSpreadable]: true,
        },
      };
      Object.defineProperty(explodingProps, 'columns', {
        get() {
          throw new Error('unexpected getter failure');
        },
      });
      const fallbackResult = capturedJsx!(Table, explodingProps) as { type: unknown; props: unknown };
      expect(fallbackResult.type).toBe(Table);
      expect(fallbackResult.props).toBe(explodingProps);
      expect(events).toContain('worklist_jsx_fallback');

      // 3. HhrMedicationUnits ante deriva de React / excepción devuelve el nodo nativo intacto.
      const nativeJsxs = vi.fn((type: unknown, props: unknown) => ({ type, props }));
      let capturedMedJsxs: ((type: unknown, props: unknown) => unknown) | null = null;
      req.m[39741] = (_m, _e, localReq) => {
        const local = localReq as (id: number) => { jsxs: (type: unknown, props: unknown) => unknown };
        capturedMedJsxs = local(95155).jsxs;
      };
      req.m[39741]({}, {}, req);

      const medProps = {
        hover: true,
        children: [
          null,
          { props: { children: { props: { children: [{ props: { variant: 'caption', children: 'Paracetamol 500 mg' } }] } } } },
          { props: { children: { props: { text: '500 mg cada 8 h', requiresValidation: false } } } },
          null,
          null,
          null,
        ],
      };
      const medResult = capturedMedJsxs!('tr', medProps) as { type: unknown; props: unknown };
      expect(medResult.type).toBe('tr');
      expect(medResult.props).toBe(medProps);

      const explodingMedProps = {};
      Object.defineProperty(explodingMedProps, 'children', {
        get() {
          throw new Error('med shape changed');
        },
      });
      const medFallback = capturedMedJsxs!('tr', explodingMedProps) as { type: unknown; props: unknown };
      expect(medFallback.type).toBe('tr');
      expect(medFallback.props).toBe(explodingMedProps);
      expect(events).toContain('medication_units_fallback');
    } finally {
      stop();
    }
  });

  it('registra degradaciones 0-PHI en el diagnóstico técnico, sobrevive reinicio en session y rechaza orígenes o textos arbitrarios', async () => {
    const store = new Map<string, unknown>();
    const session = {
      get: async (key: string) => (store.has(key) ? { [key]: store.get(key) } : {}),
      set: async (entries: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(entries)) store.set(k, v);
      },
    };
    const { context } = loadWorker();
    let clock = Date.UTC(2026, 11, 2, 1, 0, 0);
    const makeChrome = () => ({
      runtime: {
        id: 'ext-diag-1',
        getURL: (suffix: string) => `chrome-extension://ext-diag-1/${suffix}`,
        getManifest: () => ({ version: '0.48.341', version_name: `0.48.341+hhr1.${'c'.repeat(64)}` }),
      },
      storage: { session },
    });

    const tracker1 = context.HhrExtensionDiagnosticSnapshot.createTracker({
      chromeApi: makeChrome(),
      protocolVersion: 5,
      getRuntimeContext: async () => ({ runtimeGeneration: 'gen-1234567890' }),
      readHealth: async () => ({
        fichaMedico: { status: 'ready', reason: 'connected', tabCount: 1 },
        gestionCamas: { status: 'ready', reason: 'connected', tabCount: 1 },
        hhr: { status: 'ready', reason: 'connected', tabCount: 1 },
      }),
      getOffscreenDiagnostics: () => ({ ready: false, generation: 0, completed: 0, failed: 0, timedOut: 0, pending: 0, cancelled: 0 }),
      now: () => clock,
    });

    // Rechaza orígenes externos no autorizados.
    const denied = await tracker1.handleDegradationReport(
      { code: 'worklist_sorted_fallback' },
      { id: 'ext-diag-1', url: 'https://evil.example.com/' }
    );
    expect(denied).toEqual({ ok: false, recorded: false });

    // Rechaza cualquier cadena con PHI o código fuera de lista blanca.
    const phiAttempt = await tracker1.handleDegradationReport(
      { code: 'Juan Perez 12.345.678-9 https://fichamedico.rayensalud.cl/12345' },
      { id: 'ext-diag-1', url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
    );
    expect(phiAttempt).toEqual({ ok: true, recorded: false });

    // Registra códigos válidos y acumula contador sin duplicar entradas.
    await tracker1.handleDegradationReport(
      { code: 'worklist_sorted_fallback' },
      { id: 'ext-diag-1', url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
    );
    clock += 1000;
    await tracker1.handleDegradationReport(
      { code: 'worklist_sorted_fallback' },
      { id: 'ext-diag-1', url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
    );
    clock += 1000;
    tracker1.recordDegradation('tab_uninjectable');
    await Promise.resolve();

    // Simula nuevo worker hidratando desde chrome.storage.session.
    const worker2 = loadWorker();
    const tracker2 = worker2.context.HhrExtensionDiagnosticSnapshot.createTracker({
      chromeApi: makeChrome(),
      protocolVersion: 5,
      getRuntimeContext: async () => ({ runtimeGeneration: 'gen-1234567890' }),
      readHealth: async () => ({
        fichaMedico: { status: 'ready', reason: 'connected', tabCount: 1 },
        gestionCamas: { status: 'ready', reason: 'connected', tabCount: 1 },
        hhr: { status: 'ready', reason: 'connected', tabCount: 1 },
      }),
      getOffscreenDiagnostics: () => ({ ready: false, generation: 0, completed: 0, failed: 0, timedOut: 0, pending: 0, cancelled: 0 }),
      now: () => clock,
    });

    const response = await tracker2.handleRequest({
      id: 'ext-diag-1',
      url: 'chrome-extension://ext-diag-1/extension-status.html',
    });
    expect(response.ok).toBe(true);
    expect(response.diagnostic.phiFree).toBe(true);
    expect(response.diagnostic.degradations).toEqual([
      expect.objectContaining({ code: 'worklist_sorted_fallback', count: 2 }),
      expect.objectContaining({ code: 'tab_uninjectable', count: 1 }),
    ]);
    expect(String(response.text)).toContain('Degradaciones: worklist_sorted_fallback ×2');
    expect(String(response.text)).toContain('tab_uninjectable ×1');
    expect(String(response.text)).not.toContain('Juan Perez');
    expect(String(response.text)).not.toContain('12.345.678-9');
  });

  it('resuelve por firma estructural IDs Webpack rotados (ruta, jsx, React, unidades) y expone buildId 0-PHI (DEC-100)', () => {
    const driftEvents: Array<{ code?: string; target?: string; buildId?: string | null }> = [];
    const onDrift = (event: Event) => driftEvents.push((event as CustomEvent).detail || {});
    window.addEventListener('hhr-eloisa-drift', onDrift);
    (globalThis as unknown as { __NEXT_DATA__?: { buildId: string } }).__NEXT_DATA__ = { buildId: 'rayen_build_20261205' };
    try {
      history.replaceState(null, '', '/dashboard/encounter-list');
      vi.stubGlobal('localStorage', createPageStorage());
      for (const file of [
        'contratos/eloisa-map.js',
        'listas/hhr-worklist-print-column.js',
        'ficha/hhr-medication-units-main.js',
        'listas/hhr-continuous-worklist-main.js',
      ]) {
        Function(readExtensionAsset(file))();
      }
      const buildApi = (globalThis as unknown as { HhrEloisaBuildId: { read: () => string | null } }).HhrEloisaBuildId;
      expect(buildApi.read()).toBe('rayen_build_20261205');

      // Simula un build de Rayen donde TODOS los IDs numéricos rotaron: jsx=88101, React=88102, ruta=88103, medRow=88104.
      const nativeJsx = vi.fn((type: unknown, props: unknown) => ({ type, props }));
      const rotatedJsx = { jsx: nativeJsx, jsxs: nativeJsx };
      const req = Object.assign(
        (id: number) => {
          if (id === 88101) return rotatedJsx;
          if (id === 88102) return React;
          return {};
        },
        {
          m: {} as Record<number, (m: unknown, e: unknown, r: unknown) => void>,
          c: { 88102: { exports: React }, 88101: { exports: rotatedJsx } },
        }
      );

      let capturedJsx: ((type: unknown, props: unknown) => unknown) | null = null;
      let capturedMedJsxs: ((type: unknown, props: unknown) => unknown) | null = null;
      const chunkMap: Record<number, (m: unknown, e: unknown, r: unknown) => void> = {
        88103: (_m, _e, localReq) => {
          // Firma estructural de lista médica: encounterList + columns.
          const props = { encounterList: [], columns: [] };
          void props;
          capturedJsx = (localReq as (id: number) => typeof rotatedJsx)(88101).jsx;
        },
        88104: (_m, _e, localReq) => {
          // Firma estructural de fila de medicamentos: hover + requiresValidation.
          const shape = { hover: true, requiresValidation: false };
          void shape;
          capturedMedJsxs = (localReq as (id: number) => typeof rotatedJsx)(88101).jsxs;
        },
      };
      const chunks = (self as unknown as { webpackChunk_N_E: Array<[string[], Record<number, unknown>, (r: typeof req) => void]> }).webpackChunk_N_E;
      chunks.push([['chunk-rotated'], chunkMap, () => {}]);

      chunkMap[88103]({}, {}, req);
      chunkMap[88104]({}, {}, req);
      expect(typeof capturedJsx).toBe('function');
      expect(typeof capturedMedJsxs).toBe('function');

      // El hook de lista médica envuelve encounterList en WorklistRows (sin recorte de 10 filas) aunque cambió de ID.
      const bigList = Array.from({ length: 15 }, (_, i) => ({ id: i + 1 }));
      const listOut = capturedJsx!(() => null, { encounterList: bigList }) as { props: { encounterList: unknown[] } };
      expect(listOut.props.encounterList.slice(0, 10)).toHaveLength(15);

      // El hook de unidades de medicamentos resuelve React desde req.c[88102] y separa las dosis.
      const medProps = {
        hover: true,
        children: [
          null,
          { props: { children: { props: { children: [{ props: { variant: 'caption', children: 'Paracetamol 500 mg' } }] } } } },
          { props: { children: { props: { text: '500 mg cada 8 h', requiresValidation: false } } } },
          null, null, null,
        ],
      };
      const medOut = capturedMedJsxs!('tr', medProps) as { props: { children: unknown[] } };
      expect(medOut.props).not.toBe(medProps);
      expect(driftEvents).toHaveLength(0);
    } finally {
      window.removeEventListener('hhr-eloisa-drift', onDrift);
      delete (globalThis as unknown as { __NEXT_DATA__?: unknown }).__NEXT_DATA__;
    }
  });
});
