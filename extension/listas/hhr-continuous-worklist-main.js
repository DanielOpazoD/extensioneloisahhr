/** Presentation adapter for Eloísa's client-side, ten-row worklist renderers. */
(() => {
  'use strict';

  // Known Webpack IDs act as an O(1) fast path; structural signatures resolve rotated IDs across Next.js builds (DEC-100).
  const jsxModule = 95155;
  const reactModule = 12115;
  const routes = [
    { id: 25587, path: '/dashboard/encounter-list', kind: 'medical' },
    { id: 61188, path: '/dashboard/encounter-list-nurse', kind: 'nursing' },
  ];
  const BUILD_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
  const readEloisaBuildId = () => {
    try {
      const nextId = String(globalThis.__NEXT_DATA__?.buildId || '').trim();
      if (BUILD_ID_RE.test(nextId)) return nextId;
      const scripts = globalThis.document?.scripts || [];
      for (let i = 0; i < scripts.length; i += 1) {
        const match = /\/_next\/static\/([A-Za-z0-9_-]{4,64})\/_(?:build|ssg)Manifest\.js/.exec(scripts[i]?.src || '');
        if (match && BUILD_ID_RE.test(match[1])) return match[1];
      }
    } catch { /* Non-DOM or restricted context. */ }
    return null;
  };
  globalThis.HhrEloisaBuildId = Object.freeze({ read: readEloisaBuildId });

  // Each native renderer filters this private view, then takes a ten-row
  // slice and maps it into native rows. Keep filtering, order and row objects.
  // Array.filter preserves the subclass on its result via Symbol.species.
  class WorklistRows extends Array {
    slice(start, end) {
      if (Number.isSafeInteger(start) && start >= 0 && start % 10 === 0 && end === start + 10) {
        return Array.from(this);
      }
      return super.slice(...arguments);
    }
  }

  const reportDegradation = (code, target = '') => {
    const buildId = readEloisaBuildId();
    try {
      if (code === 'webpack_drift' && globalThis.window?.dispatchEvent) {
        globalThis.window.dispatchEvent(new CustomEvent('hhr-eloisa-drift', {
          detail: { code, target: String(target || ''), buildId },
        }));
      }
    } catch { /* Non-DOM contexts ignore custom drift telemetry. */ }
    globalThis.HhrWorklistPrintColumn?.reportDegradation?.(code);
  };
  const isReactModule = mod =>
    typeof mod?.useSyncExternalStore === 'function' && typeof mod?.createElement === 'function';
  const isJsxModule = mod =>
    Boolean(mod && typeof mod.jsx === 'function' && typeof mod.jsxs === 'function');
  const isNavModule = mod =>
    Boolean(mod && typeof mod.useSearchParams === 'function' && typeof mod.useRouter === 'function');
  const resolveReact = require => {
    try {
      const direct = require(reactModule);
      if (isReactModule(direct)) return direct;
    } catch { /* Fallback to cached Webpack module scan below. */ }
    const cache = require?.c;
    if (cache && typeof cache === 'object') {
      for (const entry of Object.values(cache)) {
        if (isReactModule(entry?.exports)) return entry.exports;
      }
    }
    return null;
  };
  const classifyRouteFactory = factory => {
    if (typeof factory !== 'function') return null;
    try {
      const src = Function.prototype.toString.call(factory);
      if (/\bnoveltyEncounterList\b/.test(src) && /\buneventfulEncounterList\b/.test(src)) {
        return { path: '/dashboard/encounter-list-nurse', kind: 'nursing' };
      }
      if (/\bencounterList\b/.test(src) && !/\bnoveltyEncounterList\b/.test(src) && /\bcolumns\b/.test(src)) {
        return { path: '/dashboard/encounter-list', kind: 'medical' };
      }
    } catch { /* Native or non-inspectable factory. */ }
    return null;
  };

  const withWorklistRows = (jsx, route, nurse, react) => (type, props, ...rest) => {
    try {
      if (nurse && type === 'div' && props?.children === 'Error al cargar los datos') {
        return jsx(nurse.failure, { type, props }, rest[0]);
      }
      if (typeof type === 'function' && props && location.pathname.replace(/\/$/, '') === route.path) {
        if (Array.isArray(props.columns)) {
          if (props.isLoading === true) {
            if (nurse) return jsx(nurse.loading, { type, props }, rest[0]);
            const sharedLoading = globalThis.HhrWorklistPrintColumn.loadingTable?.(jsx, type, props.columns, {
              label: 'Cargando lista de pacientes',
              tableProps: props,
              key: rest[0],
            });
            if (sharedLoading) return sharedLoading;
          }
          if (type !== nurse?.table.A) {
            const rawProps = props;
            const adapted = globalThis.HhrWorklistPrintColumn.adapt(jsx, props, route.path);
            const wasAdapted = adapted !== props;
            props = adapted;
            // A list with «Estadía» can be ordered by days (owner, 29-11-2026): its table is drawn by a small component.
            const needsStaySort = wasAdapted && Array.isArray(props.children) &&
              props.columns.some(column => column.id === 'stay');
            const React = needsStaySort && react?.();
            if (needsStaySort && react && !isReactModule(React)) reportDegradation('webpack_drift', 'react');
            const sorted = isReactModule(React) && globalThis.HhrWorklistPrintColumn.sortedTable?.(React, jsx);
            if (sorted) return jsx(sorted, { type, props, rawProps }, rest[0]);
          }
        } else if (route.kind === 'medical' && Array.isArray(props.encounterList)) {
          const list = props.encounterList;
          // Interconsultas groups its patients by service and paginates each group.
          const encounters = list.some(group => Array.isArray(group?.patientList))
            ? list.map(group => Array.isArray(group?.patientList)
              ? { ...group, patientList: WorklistRows.from(group.patientList) } : group)
            : WorklistRows.from(list);
          props = { ...props, encounterList: encounters };
        } else if (route.kind === 'nursing') {
          const key = ['incomeEncounterList', 'noveltyEncounterList', 'uneventfulEncounterList', 'recoveredEncounterList']
            .find(name => Array.isArray(props[name]));
          if (key) {
            props = { ...props, [key]: WorklistRows.from(props[key]) };
            if (key === 'noveltyEncounterList' && nurse) {
              return jsx(nurse.novelty.Provider, { value: props[key], children: jsx(type, props, ...rest) }, rest[0]);
            }
          }
        }
      }
      return jsx(type, props, ...rest);
    } catch {
      reportDegradation('worklist_jsx_fallback');
      return jsx(type, props, ...rest);
    }
  };

  function bindRoute(factory, route) {
    return function(module, exports, require) {
      let nurse;
      const nursing = () => {
        if (nurse !== undefined) return nurse;
        try {
          nurse = globalThis.HhrNursingWorklist?.create(require, () => exports.default) || null;
          if (!nurse && globalThis.HhrNursingWorklist) reportDegradation('webpack_drift', 'nursing-deps');
        } catch {
          // Private modules can move between Rayen builds. Leave native imports intact.
          reportDegradation('webpack_drift', 'nursing-deps');
          nurse = null;
        }
        return nurse;
      };
      const localRequire = new Proxy(require, {
        apply(target, receiver, args) {
          const result = Reflect.apply(target, receiver, args);
          const id = args[0];
          const matchedJsx = id === jsxModule || isJsxModule(result);
          const matchedNav = id === 20063 || isNavModule(result);
          if (route.kind === 'nursing' && (!matchedJsx || typeof result?.jsxs === 'function')) {
            if (![40767, 65672].includes(id) && !matchedNav && !matchedJsx) return result;
            const adapter = nursing();
            if (!adapter) return result;
            // The native loaders turn an API error into an empty array. Let SWR
            // surface an unavailable source alongside the other nursing rows.
            if (id === 40767) return { ...result, A: async (path, ...options) => {
              const response = await result.A(path, ...options);
              if (/^\/encounter\/(?:novelty|uneventful)NurseList\//.test(path) && !Array.isArray(response?.data)) {
                throw new Error('Lista de cuidados no disponible.');
              }
              return response;
            } };
            if (matchedNav) return adapter.navigation;
            if (id === 65672) return adapter.table;
            return { ...result, jsx: withWorklistRows(result.jsx, route, adapter),
              jsxs: (...args) => {
                try { return adapter.layout(result.jsxs, ...args); }
                catch { reportDegradation('worklist_nursing_fallback'); return result.jsxs(...args); }
              } };
          }
          if (id === jsxModule && typeof result?.jsx !== 'function') {
            reportDegradation('webpack_drift', 'jsx');
            return result;
          }
          if (!matchedJsx || typeof result?.jsx !== 'function' ||
              typeof globalThis.HhrWorklistPrintColumn?.adapt !== 'function') return result;
          // React, for the order by days: fast path on known ID, structural scan on require.c if rotated.
          const react = () => resolveReact(require);
          return { ...result, jsx: withWorklistRows(result.jsx, route, undefined, react) };
        },
      });
      return factory.call(this, module, exports, localRequire);
    };
  }

  // «Eloísa original» (the switch on the page, ficha/hhr-ficha-themes.js): the lists load as Eloísa draws them.
  try { if (localStorage.getItem('hhr-eloisa-original') === '1') return; } catch (_error) { /* Install as usual. */ }

  // The initial script can load on the login screen or directly on a list.
  // Install before Next executes either route, including later SPA navigation.
  const chunks = self.webpackChunk_N_E ||= [];
  const wrappedIds = new Set();
  const resolvedRoles = new Set();
  const units = globalThis.HhrMedicationUnits;
  const knownIds = new Set([...routes.map(r => r.id), ...(units?.modules || [])]);
  const maybeWrapDynamic = (modules, id, factory) => {
    const key = String(id);
    if (wrappedIds.has(key) || knownIds.has(Number(id)) || typeof factory !== 'function') return factory;
    const matchedRoute = (!resolvedRoles.has('medical') || !resolvedRoles.has('nursing')) && classifyRouteFactory(factory);
    if (matchedRoute && !resolvedRoles.has(matchedRoute.kind)) {
      resolvedRoles.add(matchedRoute.kind);
      wrappedIds.add(key);
      return bindRoute(factory, { id, ...matchedRoute });
    }
    const unitRole = (!resolvedRoles.has('med-row') || !resolvedRoles.has('med-text')) && units?.classifyFactory?.(factory);
    if (unitRole && !resolvedRoles.has('med-' + unitRole)) {
      resolvedRoles.add('med-' + unitRole);
      wrappedIds.add(key);
      return units.bind(factory, id, unitRole);
    }
    return factory;
  };
  const scanModuleMap = map => {
    if (!map || typeof map !== 'object') return;
    for (const id of Object.keys(map)) {
      const next = maybeWrapDynamic(map, id, map[id]);
      if (next !== map[id]) map[id] = next;
    }
  };
  const nativePush = chunks.push.bind(chunks);
  chunks.push = function(...entries) {
    for (const chunk of entries) {
      if (Array.isArray(chunk) && chunk[1] && typeof chunk[1] === 'object') scanModuleMap(chunk[1]);
    }
    return nativePush(...entries);
  };
  nativePush([['hhr-continuous-worklists-v1'], {}, require => {
    const modules = require.m;
    if (!modules || !Object.isExtensible(modules)) return;
    for (const route of [...routes, ...(units?.modules || []).map(id => ({id}))]) {
      const wrap = factory => {
        if (typeof factory !== 'function') return factory;
        wrappedIds.add(String(route.id));
        if (route.kind) resolvedRoles.add(route.kind);
        else if (route.id === units?.modules?.[0]) resolvedRoles.add('med-row');
        else if (route.id === units?.modules?.[1]) resolvedRoles.add('med-text');
        return route.path ? bindRoute(factory, route) : units.bind(factory, route.id);
      };
      if (Object.hasOwn(modules, route.id)) {
        modules[route.id] = wrap(modules[route.id]);
      } else {
        // Once this lazy module arrives, restore a regular registry entry.
        Object.defineProperty(modules, route.id, {
          configurable: true,
          set(factory) {
            Object.defineProperty(modules, route.id, {
              configurable: true, enumerable: true, writable: true, value: wrap(factory),
            });
          },
        });
      }
    }
    scanModuleMap(modules);
  }]);
})();
