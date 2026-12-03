/** Presentation adapter for Eloísa's client-side, ten-row worklist renderers. */
(() => {
  'use strict';

  // These two Next route modules use the same JSX runtime. Bind only their
  // local import, leaving React, application stores and the API data untouched.
  const jsxModule = 95155;
  const routes = [
    { id: 25587, path: '/dashboard/encounter-list' },
    { id: 61188, path: '/dashboard/encounter-list-nurse' },
  ];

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

  const reportDegradation = code => globalThis.HhrWorklistPrintColumn?.reportDegradation?.(code);
  const isReactModule = mod =>
    typeof mod?.useSyncExternalStore === 'function' && typeof mod?.createElement === 'function';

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
            if (needsStaySort && react && !isReactModule(React)) reportDegradation('webpack_drift');
            const sorted = isReactModule(React) && globalThis.HhrWorklistPrintColumn.sortedTable?.(React, jsx);
            if (sorted) return jsx(sorted, { type, props, rawProps }, rest[0]);
          }
        } else if (route.id === 25587 && Array.isArray(props.encounterList)) {
          const list = props.encounterList;
          // Interconsultas groups its patients by service and paginates each group.
          const encounters = list.some(group => Array.isArray(group?.patientList))
            ? list.map(group => Array.isArray(group?.patientList)
              ? { ...group, patientList: WorklistRows.from(group.patientList) } : group)
            : WorklistRows.from(list);
          props = { ...props, encounterList: encounters };
        } else if (route.id === 61188) {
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
          if (!nurse && globalThis.HhrNursingWorklist) reportDegradation('webpack_drift');
        } catch {
          // Private modules can move between Rayen builds. Leave native imports intact.
          reportDegradation('webpack_drift');
          nurse = null;
        }
        return nurse;
      };
      const localRequire = new Proxy(require, {
        apply(target, receiver, args) {
          const result = Reflect.apply(target, receiver, args);
          const id = args[0];
          if (route.id === 61188 && (id !== jsxModule || typeof result?.jsxs === 'function')) {
            if (![40767, 20063, 65672, jsxModule].includes(id)) return result;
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
            if (id === 20063) return adapter.navigation;
            if (id === 65672) return adapter.table;
            return { ...result, jsx: withWorklistRows(result.jsx, route, adapter),
              jsxs: (...args) => {
                try { return adapter.layout(result.jsxs, ...args); }
                catch { reportDegradation('worklist_nursing_fallback'); return result.jsxs(...args); }
              } };
          }
          if (id === jsxModule && typeof result?.jsx !== 'function') {
            reportDegradation('webpack_drift');
            return result;
          }
          if (id !== jsxModule || typeof result?.jsx !== 'function' ||
              typeof globalThis.HhrWorklistPrintColumn?.adapt !== 'function') return result;
          // React, for the order by days: the module the nursing lists already take it from (listas/hhr-nursing-worklist.js).
          const react = () => { try { return require(12115); } catch { return null; } };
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
  chunks.push([['hhr-continuous-worklists-v1'], {}, require => {
    const modules = require.m;
    if (!modules || !Object.isExtensible(modules)) return;
    const units = globalThis.HhrMedicationUnits;
    for (const route of [...routes, ...(units?.modules || []).map(id => ({id}))]) {
      const wrap = factory => {
        if (typeof factory !== 'function') return factory;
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
  }]);
})();
