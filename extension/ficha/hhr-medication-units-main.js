// Eloísa renders the medication row and its expandable text in two lazy modules.
// Give the renderer inline spans so selection, copying, printing and native disclosure keep its exact text.
(() => {
  'use strict';
  const rowModule = 39741, textModule = 98207, jsxModule = 95155, reactModule = 12115;
  const token = /(?<![\p{L}\d.,])(?:cada[ \t]+)?\d+(?:[.,]\d+)?[ \t]+(?:mg|mcg|µg|μg|g|kg|ml|dl|l|mmol|mEq|UI|%|h|horas?|minutos?|días?)(?![\p{L}\d])/giu;
  let context;
  const isJsxRuntime = mod => Boolean(mod && typeof mod.jsx === 'function' && typeof mod.jsxs === 'function');
  const isReact = mod => Boolean(mod && typeof mod.cloneElement === 'function' && typeof mod.createContext === 'function');
  const resolveReact = require => {
    const load = typeof require === 'function' ? require : typeof require?.i === 'function' ? id => require.i(id) : null;
    try {
      const direct = load?.(reactModule);
      if (isReact(direct)) return direct;
    } catch { /* Fallback to cached Webpack/Turbopack module scan below. */ }
    const cache = require?.c;
    if (cache && typeof cache === 'object') {
      for (const entry of Object.values(cache)) {
        if (isReact(entry?.namespaceObject)) return entry.namespaceObject;
        if (isReact(entry?.exports)) return entry.exports;
      }
    }
    return null;
  };
  const classifyFactory = (factory, knownSrc = null) => {
    if (typeof factory !== 'function') return null;
    try {
      const src = typeof knownSrc === 'string' ? knownSrc : Function.prototype.toString.call(factory);
      if (src.includes('requiresValidation') && /\brequiresValidation\b/.test(src) && /\bhover\b/.test(src)) return 'row';
      if (src.includes('caption') && /Leer\s+m[aá]s/i.test(src) && /Leer\s+menos/i.test(src) && /\bcaption\b/.test(src)) return 'text';
    } catch { /* Native or non-inspectable factory. */ }
    return null;
  };

  function parts(jsx, text) {
    const matches = [...text.matchAll(token)];
    if (!matches.length) return text;
    const children = [];
    let at = 0;
    for (const match of matches) {
      children.push(text.slice(at, match.index), jsx('span', { 'data-hhr-dose-token':'', children:match[0] }, match.index));
      at = match.index + match[0].length;
    }
    children.push(text.slice(at));
    return jsx('span', { children });
  }

  const reportDegradation = code => {
    const shared = globalThis.HhrWorklistPrintColumn?.reportDegradation;
    if (typeof shared === 'function') { shared(code); return; }
    try {
      globalThis.window?.dispatchEvent?.(new CustomEvent('hhr-extension-degradation', { detail: { code } }));
    } catch { /* Non-DOM contexts ignore event dispatch. */ }
  };

  const isOriginalOff = () => {
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };

  function runtime(role, native, require) {
    return { ...native, jsxs(type, props, ...rest) {
      if (isOriginalOff()) return native.jsxs(type, props, ...rest);
      try {
        const cells = props?.children;
        if (!Array.isArray(cells)) return native.jsxs(type, props, ...rest);
        if (role === 'row' && props.hover) {
          let nameIndex = -1, doseIndex = -1;
          for (let i = 0; i < cells.length; i++) {
            const child = cells[i]?.props?.children?.props;
            const first = child?.children?.[0]?.props;
            if (first?.variant === 'caption' && typeof first.children === 'string') {
              if (nameIndex !== -1) return native.jsxs(type, props, ...rest);
              nameIndex = i;
            }
            if (typeof child?.text === 'string' && Object.hasOwn(child, 'requiresValidation')) {
              if (doseIndex !== -1) return native.jsxs(type, props, ...rest);
              doseIndex = i;
            }
          }
          if (nameIndex !== -1 && doseIndex !== -1 && nameIndex !== doseIndex) {
            const stack = cells[nameIndex].props.children;
            const name = stack.props.children[0];
            const dose = cells[doseIndex].props.children;
            const React = resolveReact(require);
            if (!React) {
              reportDegradation('webpack_drift');
              return native.jsxs(type, props, ...rest);
            }
            const clone = React.cloneElement;
            const children = cells.slice();
            const formatted = parts(native.jsx, name.props.children);
            if (formatted !== name.props.children) {
              const names = [clone(name, { children:formatted }), ...stack.props.children.slice(1)];
              children[nameIndex] = clone(cells[nameIndex], { children:clone(stack, { children:names }) });
            }
            context ||= React.createContext(false);
            children[doseIndex] = clone(cells[doseIndex], { children:native.jsx(context.Provider, { value:true, children:dose }) });
            props = { ...props, children };
          }
        } else if (role === 'text' && context && props.variant === 'caption' && typeof cells[0] === 'string') {
          const text = cells[0];
          if (text.search(token) >= 0) {
            const value = native.jsx(context.Consumer, { children:active => active ? parts(native.jsx, text) : text }, 'units');
            props = { ...props, children:[value, ...cells.slice(1)] };
          }
        }
        return native.jsxs(type, props, ...rest);
      } catch {
        reportDegradation('medication_units_fallback');
        return native.jsxs(type, props, ...rest);
      }
    } };
  }

  const looksLikeMedicationFactory = (factory, knownSrc = null) => {
    if (typeof factory !== 'function') return false;
    try {
      const src = typeof knownSrc === 'string' ? knownSrc : Function.prototype.toString.call(factory);
      if (/\b(?:noveltyEncounterList|uneventfulEncounterList|encounterList)\b/.test(src)) return false;
      return /\b95155\b|\bjsx(?:s)?\b|createElement/.test(src);
    } catch { return false; }
  };

  function bind(factory, id, explicitRole = null, knownSrc = null) {
    if (typeof factory !== 'function') return factory;
    let role = explicitRole || classifyFactory(factory, knownSrc);
    if (!role && (id === rowModule || id === textModule)) {
      if (!looksLikeMedicationFactory(factory, knownSrc)) return factory;
      role = id === rowModule ? 'row' : 'text';
    }
    if (!role) return factory;
    const intercept = (depId, value, source) => (
      (isJsxRuntime(value) || (depId === jsxModule && typeof value?.jsxs === 'function' && typeof value?.jsx === 'function'))
        ? runtime(role, value, source) : value
    );
    return function(...args) {
      if (typeof args[0]?.i === 'function') {
        const ctx = args[0];
        const scoped = Object.create(ctx);
        scoped.i = depId => intercept(depId, ctx.i(depId), ctx);
        scoped.r = depId => intercept(depId, ctx.r(depId), ctx);
        return factory.call(this, scoped, ...args.slice(1));
      }
      const [module, exports, require] = args;
      const scoped = new Proxy(require, { apply(target, receiver, callArgs) {
        return intercept(callArgs[0], Reflect.apply(target, receiver, callArgs), require);
      } });
      return factory.call(this, module, exports, scoped);
    };
  }
  globalThis.HhrMedicationUnits = Object.freeze({ modules:[rowModule, textModule], bind, classifyFactory });
})();
