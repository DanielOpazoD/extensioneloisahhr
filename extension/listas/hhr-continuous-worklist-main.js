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
        const src = scripts[i]?.src || '';
        const match = /\/_next\/static\/([A-Za-z0-9_-]{4,64})\/_(?:build|ssg)Manifest\.js/.exec(src) ||
          /\/_next\/static\/chunks\/turbopack-([A-Za-z0-9_-]{4,64})\.js/.exec(src);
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
    map(render, context) {
      return super.map((item, index, rows) => {
        const row = render.call(context, item, index, rows);
        if (row?.props && item?.startDatetime) globalThis.HhrWorklistPrintColumn?.trackAdmission?.(row, item);
        return row;
      });
    }
    slice(start, end) {
      if (Number.isSafeInteger(start) && start >= 0 && start % 10 === 0 && end === start + 10) {
        return super.slice();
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
    const load = typeof require === 'function' ? require : typeof require?.i === 'function' ? id => require.i(id) : null;
    try {
      const direct = load?.(reactModule);
      if (isReactModule(direct)) return direct;
    } catch { /* Fallback to cached Webpack/Turbopack module scan below. */ }
    const cache = require?.c;
    if (cache && typeof cache === 'object') {
      for (const entry of Object.values(cache)) {
        if (isReactModule(entry?.namespaceObject)) return entry.namespaceObject;
        if (isReactModule(entry?.exports)) return entry.exports;
      }
    }
    return null;
  };
  const classifyRouteFactory = (factory, knownSrc = null) => {
    if (typeof factory !== 'function') return null;
    try {
      const src = typeof knownSrc === 'string' ? knownSrc : Function.prototype.toString.call(factory);
      if (src.includes('noveltyEncounterList') && /\bnoveltyEncounterList\b/.test(src) && /\buneventfulEncounterList\b/.test(src)) {
        return { path: '/dashboard/encounter-list-nurse', kind: 'nursing' };
      }
      if (src.includes('encounterList') && /\bencounterList\b/.test(src) && !/\bnoveltyEncounterList\b/.test(src) && /\bcolumns\b/.test(src)) {
        return { path: '/dashboard/encounter-list', kind: 'medical' };
      }
    } catch { /* Native or non-inspectable factory. */ }
    return null;
  };

  const looksLikeRouteFactory = (factory, expectedKind) => {
    if (typeof factory !== 'function') return false;
    let src = '';
    try { src = Function.prototype.toString.call(factory); } catch { return false; }
    const detected = classifyRouteFactory(factory, src);
    if (detected) return detected.kind === expectedKind ? 'exact' : false;
    if (globalThis.HhrMedicationUnits?.classifyFactory?.(factory, src)) return false;
    if (/\b95155\b|\bjsx(?:s)?\b|\b20063\b|\b65673\b/.test(src)) return 'candidate';
    return false;
  };

  const isOriginalOff = () => {
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (localStorage.getItem('hhr-eloisa-original') === '1') return true;
      const cached = localStorage.getItem('hhr-ficha-theme-cache-v1');
      return cached !== 'compact' && cached !== 'balanced' && cached !== 'reading';
    } catch { return true; }
  };

  const withWorklistRows = (jsx, route, nurse, react) => (type, props, ...rest) => {
    if (isOriginalOff()) return jsx(type, props, ...rest);
    try {
      if (nurse && type === 'div' && props?.children === 'Error al cargar los datos') {
        return jsx(nurse.failure, { type, props }, rest[0]);
      }
      if (typeof type === 'function' && props && location.pathname.replace(/\/$/, '') === route.path) {
        if (Array.isArray(props.columns)) {
          if (props.isLoading === true) {
            if (nurse) return jsx(nurse.loading, { type, props }, rest[0]);
            const sharedLoading = globalThis.HhrWorklistPrintColumn.loadingTable?.(jsx, type, props.columns, {
              route: route.path,
              label: 'Cargando lista de pacientes',
              tableProps: props,
              key: rest[0],
            });
            if (sharedLoading) return sharedLoading;
          }
          if (type !== nurse?.table.A && type !== nurse?.table.default) {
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

  const wrapNursingRequest = result => {
    const native = result?.A || result?.default;
    if (typeof native !== 'function') return result;
    const wrapped = async (path, ...options) => {
      const response = await native(path, ...options);
      if (/^\/encounter\/(?:novelty|uneventful)NurseList\//.test(path) && !Array.isArray(response?.data)) {
        throw new Error('Lista de cuidados no disponible.');
      }
      return response;
    };
    return { ...result, ...(result?.A ? { A: wrapped } : {}), ...(result?.default ? { default: wrapped } : {}) };
  };
  const isNursingRequestResult = mod => {
    const fn = mod?.A || mod?.default;
    try {
      const src = typeof fn === 'function' ? Function.prototype.toString.call(fn) : '';
      return Boolean(src && /\bAPI_BASE_URL\b/.test(src) && /\bAuthorization\b/.test(src));
    } catch { return false; }
  };
  const isNursingTableResult = mod => {
    const fn = mod?.A || mod?.default;
    try {
      const src = typeof fn === 'function' ? Function.prototype.toString.call(fn) : '';
      return Boolean(src && /\blistLenght\b/.test(src) && /\bcolumns\b/.test(src));
    } catch { return false; }
  };

  function bindRoute(factory, route) {
    return function(...args) {
      const isTurbopack = typeof args[0]?.i === 'function';
      const source = isTurbopack ? args[0] : args[2];
      const getExports = () => (isTurbopack ? args[0].m?.exports || args[2] : args[1]);
      let nurse;
      const nursing = () => {
        if (nurse !== undefined) return nurse;
        try {
          nurse = globalThis.HhrNursingWorklist?.create(source, () => getExports()?.default) || null;
          if (!nurse && globalThis.HhrNursingWorklist) reportDegradation('webpack_drift', 'nursing-deps');
        } catch {
          // Private modules can move between Rayen builds. Leave native imports intact.
          reportDegradation('webpack_drift', 'nursing-deps');
          nurse = null;
        }
        return nurse;
      };
      const intercept = (id, result) => {
        const hasJsx = typeof result?.jsx === 'function';
        if (id === jsxModule && !hasJsx) {
          reportDegradation('webpack_drift', 'jsx');
          return result;
        }
        const matchedJsx = hasJsx && (id === jsxModule || isJsxModule(result));
        const matchedNav = isNavModule(result);
        if (id === 20063 && !matchedNav) reportDegradation('webpack_drift', 'nav');
        if (route.kind === 'nursing' && (!matchedJsx || typeof result?.jsxs === 'function')) {
          const hasFnExport = typeof (result?.A || result?.default) === 'function';
          const candidateReq = isNursingRequestResult(result) ||
            (nurse && (String(id) === String(nurse.requestId) || result === nurse.rawRequest)) ||
            (id === 40767 && hasFnExport && !matchedJsx && !matchedNav && !isNursingTableResult(result));
          const candidateTab = isNursingTableResult(result) ||
            (nurse && (String(id) === String(nurse.tableId) || result === nurse.rawTable)) ||
            (id === 65672 && hasFnExport && !matchedJsx && !matchedNav && !isNursingRequestResult(result));
          if (id === 40767 && !candidateReq) reportDegradation('webpack_drift', 'nursing-req');
          if (id === 65672 && !candidateTab) reportDegradation('webpack_drift', 'nursing-table');
          if (candidateReq || candidateTab || matchedNav || matchedJsx) {
            const adapter = nursing();
            if (!adapter) return result;
            // The native loaders turn an API error into an empty array. Let SWR
            // surface an unavailable source alongside the other nursing rows.
            if (String(id) === String(adapter.requestId) || result === adapter.rawRequest || isNursingRequestResult(result)) {
              return wrapNursingRequest(result);
            }
            if (matchedNav) return adapter.navigation;
            if (String(id) === String(adapter.tableId) || result === adapter.rawTable || isNursingTableResult(result)) {
              return adapter.table;
            }
            if (!matchedJsx) return result;
            return { ...result, jsx: withWorklistRows(result.jsx, route, adapter),
              jsxs: (...jsxsArgs) => {
                if (isOriginalOff()) return result.jsxs(...jsxsArgs);
                try { return adapter.layout(result.jsxs, ...jsxsArgs); }
                catch { reportDegradation('worklist_nursing_fallback'); return result.jsxs(...jsxsArgs); }
              } };
          }
          return result;
        }
        if (!matchedJsx || typeof globalThis.HhrWorklistPrintColumn?.adapt !== 'function') return result;
        // React, for the order by days: fast path on known ID, structural scan on cache if rotated.
        const react = () => resolveReact(source);
        return { ...result, jsx: withWorklistRows(result.jsx, route, undefined, react) };
      };
      if (isTurbopack) {
        const ctx = args[0];
        const scoped = Object.create(ctx);
        scoped.i = id => intercept(id, ctx.i(id));
        scoped.r = id => intercept(id, ctx.r(id));
        return factory.call(this, scoped, ...args.slice(1));
      }
      const [module, exports, require] = args;
      const localRequire = new Proxy(require, {
        apply(target, receiver, callArgs) {
          return intercept(callArgs[0], Reflect.apply(target, receiver, callArgs));
        },
      });
      return factory.call(this, module, exports, localRequire);
    };
  }

  // «Eloísa original» (default OFF; the switch on the page, ficha/hhr-ficha-themes.js): the lists load as Eloísa draws them.
  // Keep hooks uninstalled while OFF; activate lazily if storage hydration enables ON on a fresh tab (DEC-226).
  let activated = false;
  const activate = () => {
    if (activated || isOriginalOff()) return;
    const policyApi = globalThis.HhrEloisaFeaturePolicy || null;
    const worklistsOn = !policyApi || policyApi.isModuleEnabledInPage('worklists');
    const treatmentOn = !policyApi || policyApi.isModuleEnabledInPage('treatment');
    if (!worklistsOn && !treatmentOn) return;
    activated = true;

    // The initial script can load on the login screen or directly on a list.
    // Install before Next executes either route, including later SPA navigation.
    const chunks = self.webpackChunk_N_E ||= [];
    const wrappedIds = new Set();
    const resolvedRoles = new Set();
    const units = treatmentOn ? globalThis.HhrMedicationUnits : null;
    const activeRoutes = worklistsOn ? routes : [];
    const knownIds = new Set([...activeRoutes.map(r => r.id), ...(units?.modules || [])]);
    const allRolesResolved = () =>
      (!worklistsOn || (resolvedRoles.has('medical') && resolvedRoles.has('nursing'))) &&
      (!treatmentOn || !units || (resolvedRoles.has('med-row') && resolvedRoles.has('med-text')));
    const maybeWrapDynamic = (modules, id, factory, allowKnown = false) => {
      if (allRolesResolved()) return factory;
      if (typeof id === 'string' && id.includes('node_modules')) return factory;
      const key = (allowKnown ? 'tp:' : '') + String(id);
      if (wrappedIds.has(key) || (!allowKnown && knownIds.has(Number(id))) || typeof factory !== 'function') return factory;
      let src = '';
      try { src = Function.prototype.toString.call(factory); } catch { return factory; }
      if (!src || src.length > 160_000) return factory;
      const needRoutes = worklistsOn && (!resolvedRoles.has('medical') || !resolvedRoles.has('nursing'));
      const matchedRoute = needRoutes && classifyRouteFactory(factory, src);
      if (matchedRoute && !resolvedRoles.has(matchedRoute.kind)) {
        resolvedRoles.add(matchedRoute.kind);
        wrappedIds.add(key);
        return bindRoute(factory, { id, ...matchedRoute });
      }
      const needUnits = treatmentOn && units && (!resolvedRoles.has('med-row') || !resolvedRoles.has('med-text'));
      const unitRole = needUnits && units.classifyFactory?.(factory, src);
      if (unitRole && !resolvedRoles.has('med-' + unitRole)) {
        resolvedRoles.add('med-' + unitRole);
        wrappedIds.add(key);
        return units.bind(factory, id, unitRole, src);
      }
      return factory;
    };
    const scanModuleMap = map => {
      if (!map || typeof map !== 'object' || allRolesResolved()) return;
      for (const id of Object.keys(map)) {
        if (allRolesResolved()) break;
        const next = maybeWrapDynamic(map, id, map[id]);
        if (next !== map[id]) map[id] = next;
      }
    };
    // Next.js 16 Turbopack publishes chunks via globalThis.TURBOPACK (initially an Array, then replaced with { push }).
    const scanTurbopackEntry = entry => {
      if (!Array.isArray(entry) || entry.length < 3 || allRolesResolved()) return;
      let idx = 1;
      while (idx < entry.length && !allRolesResolved()) {
        let fnAt = idx + 1;
        while (fnAt < entry.length && typeof entry[fnAt] !== 'function') fnAt += 1;
        if (fnAt >= entry.length) break;
        const factory = entry[fnAt];
        const wrapped = maybeWrapDynamic(null, entry[idx], factory, true);
        if (wrapped !== factory) entry[fnAt] = wrapped;
        idx = fnAt + 1;
      }
    };
    const hookTurbopackTarget = target => {
      if (!target || typeof target !== 'object') return target;
      if (Array.isArray(target)) target.forEach(scanTurbopackEntry);
      if (typeof target.push === 'function' && !target.push.__hhrWrapped) {
        const origPush = target.push.bind(target);
        const wrappedPush = function(...entries) {
          if (!allRolesResolved()) for (const entry of entries) scanTurbopackEntry(entry);
          return origPush(...entries);
        };
        wrappedPush.__hhrWrapped = true;
        try { target.push = wrappedPush; } catch { /* Read-only target; keep native push. */ }
      }
      return target;
    };
    let turbopackValue = hookTurbopackTarget(globalThis.TURBOPACK ?? []);
    try {
      Object.defineProperty(globalThis, 'TURBOPACK', {
        configurable: true,
        enumerable: true,
        get() { return turbopackValue; },
        set(next) { turbopackValue = hookTurbopackTarget(next); },
      });
    } catch { /* Non-configurable global; initial target already hooked. */ }
    const nativePush = chunks.push.bind(chunks);
    chunks.push = function(...entries) {
      if (!allRolesResolved()) {
        for (const chunk of entries) {
          if (Array.isArray(chunk) && chunk[1] && typeof chunk[1] === 'object') scanModuleMap(chunk[1]);
        }
      }
      return nativePush(...entries);
    };
    nativePush([['hhr-continuous-worklists-v1'], {}, require => {
      const modules = require.m;
      if (!modules || !Object.isExtensible(modules)) return;
      for (const route of [...activeRoutes, ...(units?.modules || []).map(id => ({id}))]) {
        const wrap = factory => {
          if (typeof factory !== 'function') return factory;
          if (route.path) {
            const shape = looksLikeRouteFactory(factory, route.kind);
            if (!shape) {
              reportDegradation('webpack_drift', 'route-' + route.id);
              return maybeWrapDynamic(modules, route.id, factory, true);
            }
            wrappedIds.add(String(route.id));
            if (shape === 'exact') resolvedRoles.add(route.kind);
            return bindRoute(factory, route);
          }
          let medSrc = '';
          try { medSrc = Function.prototype.toString.call(factory); } catch { /* ignore */ }
          const detectedMed = units?.classifyFactory?.(factory, medSrc);
          const bound = units.bind(factory, route.id, detectedMed, medSrc);
          if (bound === factory) {
            reportDegradation('webpack_drift', 'med-' + route.id);
            return maybeWrapDynamic(modules, route.id, factory, true);
          }
          wrappedIds.add(String(route.id));
          if (detectedMed) resolvedRoles.add('med-' + detectedMed);
          return bound;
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
  };
  if (!isOriginalOff()) {
    activate();
  } else if (globalThis.window?.addEventListener) {
    const onEarlyEnable = event => {
      if (event.source === globalThis.window && event.origin === globalThis.window.location?.origin &&
          event.data?.type === 'HHR_ORIGINAL_MODE_CHANGED' && event.data.off === false) {
        globalThis.window.removeEventListener('message', onEarlyEnable);
        activate();
      }
    };
    globalThis.window.addEventListener('message', onEarlyEnable);
  }
})();
