/** Compose the three native nursing loaders into one table. Eloísa still owns
 * each row, its permissions, mutation handlers, filters and SWR invalidation. */
(() => {
  'use strict';
  const sources = ['Ingresos', 'Con novedad', 'Sin novedad'];
  const columnIds = ['location', 'patient', 'age', 'hhrPrint', 'diagnosisAdmission', 'crd',
    'assignesDoctor', 'isolated', 'activity', 'handoff', 'actions', 'link'];
  const handoffColumns = new Set(['location', 'patient', 'hhrPrint', 'diagnosisAdmission', 'handoff']);
  const loadingColumns = [
    ['location', 'Ubicación', { width: '8%', whiteSpace: 'nowrap' }],
    ['patient', 'Paciente', {}],
    ['hhrPrint', 'Imprimir', { width: '1%', whiteSpace: 'nowrap' }],
    ['diagnosisAdmission', 'Diagnóstico Ingreso', { width: 'auto' }],
    ['crd', 'CRD', { width: '5%', whiteSpace: 'nowrap' }],
    ['assignesDoctor', 'Médico tratante', { width: '136px' }],
    ['isolated', 'Aislado', { width: '6%', whiteSpace: 'nowrap' }],
    ['activity', 'Fecha ingreso', { width: '1%', whiteSpace: 'nowrap' }],
    ['handoff', 'Entrega de turno', { width: '10%' }],
    ['actions', '', { width: '1%' }],
    ['link', '', { width: '1%' }],
  ].map(([id, label, style]) => ({ id, label, style }));
  const loadingVisibleColumns = loadingColumns.filter(column => column.id !== 'handoff');
  const emptySource = { columns: [], children: [] };
  const unsupportedTable = Symbol('unsupported nursing table');

  // Count unique hospitalized episodes across the three nursing sources without building JSX rows or sorting.
  function countUniqueEpisodes(tables) {
    const episodes = new Set();
    let anonymous = 0;
    for (const source of [1, 2, 0]) {
      const table = tables[source];
      if (!table) continue;
      const printCol = table.columns.findIndex(col => col.id === 'hhrPrint');
      for (const row of table.children) {
        const episode = printCol >= 0 ? row.props.children[printCol]?.props?.['data-hhr-worklist-episode'] : '';
        if (episode) episodes.add(episode);
        else anonymous += 1;
      }
    }
    return episodes.size + anonymous;
  }

  function joinTables(jsx, tables, handoff = globalThis.HhrNursingHandoffDemo === true) {
    const headers = new Map();
    const children = [];
    const episodes = new Set();
    // When an admission also appears in follow-up, keep the whole follow-up row
    // with its CRD and assignment actions. Only the adapted native link identifies the episode.
    for (const source of [1, 2, 0]) {
      const table = tables[source];
      if (!table) continue;
      for (const col of table.columns) headers.set(col.id, col);
      headers.set('activity', { id:'activity', label:'Fecha ingreso', style:{ width:'1%', whiteSpace:'nowrap' } });
      if (handoff) headers.set('handoff', { id:'handoff', label:'Entrega de turno', style:{width:'10%'} });
      for (const [position, row] of table.children.entries()) {
        const cells = new Map();
        const native = row.props.children;
        table.columns.forEach(({ id }, index) => cells.set(id, native[index]));
        const episode = cells.get('hhrPrint')?.props['data-hhr-worklist-episode'];
        if (episode && episodes.has(episode)) continue;
        if (episode) episodes.add(episode);
        // The admissions renderer declares an Actions header but emits only
        // the final chart link. Keep that link in its own column.
        if (source === 0 && native.length + 1 === table.columns.length) {
          cells.delete('actions');
          cells.set('link', native.at(-1));
        }
        const detail = cells.get(['stay', 'lastNovelty', '"lastNursePublishDatetime"'][source]);
        const value = detail?.props?.children;
        cells.set('activity', jsx('td', { className:'hhr-worklist-activity',
          children:value?.props?.['data-hhr-stay'] === '' ? value : '—' }));
        if (handoff && episode) {
          cells.set('handoff', jsx('td', { className:'hhr-worklist-handoff', 'data-hhr-handoff-episode':episode }));
        }
        children.push({ row, cells, key: episode ? 'episode-' + episode : source + '-' + position + '-' + (row.key ?? '') });
      }
    }
    const columns = columnIds.map(id => headers.get(id)).filter(Boolean);
    const rows = children.map(({ row, cells, key }) =>
      jsx(row.type, { ...row.props, children: columns.map(({ id }) => {
        const cell = cells.get(id);
        return cell?.props ? jsx(cell.type, { ...cell.props }, id) : jsx('td', {}, id);
      }) }, key));
    const { orderRows, sectorRows } = globalThis.HhrWorklistPrintColumn;
    return { columns, listLenght: rows.length, children: sectorRows(jsx, orderRows(rows)) };
  }

  const loadMod = (require, id) => (typeof require === 'function' ? require(id) : typeof require?.i === 'function' ? require.i(id) : null);
  const unwrap = mod => mod?.A ?? mod?.default ?? (typeof mod === 'function' || typeof mod?.$$typeof === 'symbol' ? mod : null);
  const isComponent = value => typeof value === 'function' || typeof value?.$$typeof === 'symbol';
  const sourceOf = value => {
    try {
      const fn = typeof value === 'function' ? value : typeof value?.render === 'function' ? value.render : null;
      return fn ? Function.prototype.toString.call(fn) : '';
    } catch { return ''; }
  };
  const cacheCandidates = entry => (entry ? [entry.namespaceObject, entry.exports].filter(Boolean) : []);
  const factoryEntries = require => {
    if (typeof require?.M?.entries === 'function') return require.M.entries();
    if (require?.m && typeof require.m === 'object') return Object.entries(require.m);
    return [];
  };
  const resolveDep = (require, knownId, fastCheck, predicate, factoryCheck) => {
    try {
      const direct = loadMod(require, knownId);
      // Webpack's historical shortcuts are not stable IDs in Turbopack.
      // A function under a reused number need not be our table, store or request.
      const rotated = typeof require?.M?.entries === 'function';
      if ((rotated ? predicate : fastCheck)(direct)) return { id: knownId, mod: direct };
    } catch { /* Fallback to cached/registered module scan below. */ }
    const cache = require?.c;
    if (cache && typeof cache === 'object') {
      for (const [id, entry] of Object.entries(cache)) {
        for (const candidate of cacheCandidates(entry)) {
          if (predicate(candidate)) return { id, mod: candidate };
        }
      }
    }
    if (factoryCheck) {
      for (const [id, factory] of factoryEntries(require)) {
        if (typeof factory !== 'function' || !factoryCheck(sourceOf(factory))) continue;
        try {
          const loaded = loadMod(require, id);
          if (predicate(loaded)) return { id, mod: loaded };
        } catch { /* Skip unrelated or incomplete chunk factories. */ }
      }
    }
    return { id: null, mod: null };
  };
  const isReactMod = mod => Boolean(mod && typeof mod.useSyncExternalStore === 'function' &&
    typeof mod.createElement === 'function' && typeof mod.createContext === 'function');
  const isJsxMod = mod => Boolean(mod && typeof mod.jsx === 'function' && typeof mod.jsxs === 'function');
  const isNavMod = mod => Boolean(mod && typeof mod.useSearchParams === 'function' && typeof mod.useRouter === 'function');
  const isTableMod = mod => {
    const fn = unwrap(mod);
    const src = typeof fn === 'function' ? sourceOf(fn) : '';
    return Boolean(src && /\blistLenght\b/.test(src) && /\bcolumns\b/.test(src));
  };
  const isTabMod = mod => {
    const c = unwrap(mod);
    const src = isComponent(c) ? sourceOf(c) : '';
    return Boolean(src && /role:\s*["']tab["']/.test(src) && /aria-selected/.test(src));
  };
  const isTabsMod = mod => {
    const c = unwrap(mod);
    const src = isComponent(c) ? sourceOf(c) : '';
    return Boolean(src && /role:\s*["']tablist["']/.test(src));
  };
  const isNurseStoreMod = mod => {
    const fn = unwrap(mod);
    try {
      return typeof fn === 'function' && typeof fn.getState === 'function' &&
        Object.hasOwn(fn.getState() || {}, 'nurseStationIdQuery');
    } catch { return false; }
  };
  const isRequestMod = mod => {
    const fn = unwrap(mod);
    const src = typeof fn === 'function' ? sourceOf(fn) : '';
    return Boolean(src && /\bAPI_BASE_URL\b/.test(src) && /\bAuthorization\b/.test(src));
  };

  function create(require, getPage) {
    const React = resolveDep(require, 12115, isReactMod, isReactMod,
      src => /\buseSyncExternalStore\b/.test(src) && /\bcreateContext\b/.test(src)).mod;
    const jsxRuntime = resolveDep(require, 95155, isJsxMod, isJsxMod).mod || {};
    const { jsx, jsxs } = jsxRuntime;
    const navigation = resolveDep(require, 20063, isNavMod, isNavMod,
      src => /\buseSearchParams\b/.test(src) && /\buseRouter\b/.test(src)).mod;
    const tableHit = resolveDep(require, 65672, mod => isComponent(unwrap(mod)), isTableMod,
      src => /\blistLenght\b/.test(src) && /\bsetCurrentPage\b/.test(src) && !/\bencounterList\b/.test(src) && !/\bnoveltyEncounterList\b/.test(src));
    const tableModule = tableHit.mod;
    const Table = unwrap(tableModule);
    const Tab = unwrap(resolveDep(require, 26466, mod => isComponent(unwrap(mod)), isTabMod,
      src => /["']MuiTab["']/.test(src) && /role:\s*["']tab["']/.test(src)).mod);
    const Tabs = unwrap(resolveDep(require, 68175, mod => isComponent(unwrap(mod)), isTabsMod,
      src => /["']MuiTabs["']/.test(src) && /role:\s*["']tablist["']/.test(src)).mod);
    const usePageStore = unwrap(resolveDep(require, 575, mod => typeof unwrap(mod) === 'function', isNurseStoreMod,
      src => /\bnurseStationIdQuery\b/.test(src) && /\bsetCurrentPage\b/.test(src)).mod);
    const requestHit = resolveDep(require, 40767, mod => typeof unwrap(mod) === 'function', isRequestMod,
      src => /\bAPI_BASE_URL\b/.test(src) && /\bAuthorization\b/.test(src) && /\bfetch\b/.test(src));
    const request = unwrap(requestHit.mod);
    const { adapt, orderRows, renderNovelty, loadingTable } = globalThis.HhrWorklistPrintColumn || {};
    const hooks = ['createContext', 'useContext', 'useEffect', 'useLayoutEffect', 'useMemo',
      'useRef', 'useState', 'useSyncExternalStore', 'cloneElement', 'isValidElement', 'Component'];
    if (hooks.some(name => typeof React?.[name] !== 'function') || !React.Fragment || !React.Suspense ||
        ![Table, Tab, Tabs].every(isComponent) ||
        ![jsx, jsxs, navigation?.useSearchParams, navigation?.useRouter, usePageStore,
          request, adapt, orderRows, renderNovelty, loadingTable].every(value => typeof value === 'function')) return null;
    const Source = React.createContext(null);
    const Registry = React.createContext(null);
    const DischargeCountOnly = React.createContext(false);
    const Novelty = React.createContext(null);
    const ReadNovelty = React.createContext(null);
    let sharedNoveltyObserver = null;
    const noveltyCallbacks = new WeakMap();
    const observeNoveltyNode = (node, onIntersect) => {
      if (typeof IntersectionObserver !== 'function') return () => {};
      if (typeof IntersectionObserver.prototype?.unobserve !== 'function') {
        const local = new IntersectionObserver(entries => {
          onIntersect(entries.some(entry => entry.isIntersecting));
        });
        local.observe(node);
        return () => local.disconnect();
      }
      if (!sharedNoveltyObserver) {
        sharedNoveltyObserver = new IntersectionObserver(entries => {
          for (const entry of entries) {
            const fn = entry.target && noveltyCallbacks.get(entry.target);
            if (fn) fn(entry.isIntersecting);
          }
        });
      }
      noveltyCallbacks.set(node, onIntersect);
      sharedNoveltyObserver.observe(node);
      return () => {
        noveltyCallbacks.delete(node);
        sharedNoveltyObserver?.unobserve(node);
      };
    };
    function NoveltyLink({ episode, publication, publisher, ...marker }) {
      const read = React.useContext(ReadNovelty);
      const linkRef = React.useRef(null);
      const previewRef = React.useRef(null);
      const visibleRef = React.useRef(false);
      const requestedRef = React.useRef(false);
      const [expanded, setExpanded] = React.useState(false);
      const [resolved, setResolved] = React.useState();
      React.useEffect(() => {
        setExpanded(false);
        visibleRef.current = false;
        requestedRef.current = false;
        const link = linkRef.current;
        if (!read || !link || typeof IntersectionObserver !== 'function') return;
        let active = true;
        let unobserve = null;
        let retryTimer = 0;
        const current = () => active && link.isConnected &&
          location.pathname.replace(/\/$/, '') === '/dashboard/encounter-list-nurse';
        const attempt = () => {
          if (!visibleRef.current || requestedRef.current || !current()) return;
          requestedRef.current = true;
          const stillVisible = () => current() && visibleRef.current;
          void read(episode, publication, publisher, stillVisible).then(detail => {
            if (!active) return;
            if (detail !== undefined) {
              unobserve?.(); unobserve = null;
              if (current()) setResolved({ episode, publication, publisher, detail });
            } else {
              requestedRef.current = false;
              if (visibleRef.current && !retryTimer) {
                retryTimer = setTimeout(() => { retryTimer = 0; }, 1500);
              }
            }
          });
        };
        unobserve = observeNoveltyNode(link, seen => {
          visibleRef.current = seen;
          if (seen && !retryTimer) attempt();
        });
        return () => {
          active = false;
          visibleRef.current = false;
          if (retryTimer) { clearTimeout(retryTimer); retryTimer = 0; }
          unobserve?.(); unobserve = null;
        };
      }, [episode, publication, publisher, read]);
      const ready = resolved?.episode === episode && resolved.publication === publication && resolved.publisher === publisher;
      const detail = ready ? resolved.detail : undefined;
      const pending = !ready && read && typeof IntersectionObserver === 'function';
      const align = preview => {
        if (!linkRef.current?.isConnected || !preview.matches(':popover-open')) return;
        const anchor = linkRef.current.getBoundingClientRect();
        const { width, height } = preview.getBoundingClientRect();
        const above = anchor.top - height - 8;
        preview.style.left = Math.max(8, Math.min(innerWidth - width - 8, anchor.left)) + 'px';
        preview.style.top = Math.max(8, Math.min(innerHeight - height - 8, above >= 8 ? above : anchor.bottom + 8)) + 'px';
      };
      const open = event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const preview = previewRef.current;
        if (typeof preview?.showPopover !== 'function') return;
        event.preventDefault();
        if (preview.matches(':popover-open')) { preview.hidePopover(); return; }
        if (!ready && read && linkRef.current?.isConnected) {
          const link = linkRef.current;
          const current = () => link.isConnected &&
            location.pathname.replace(/\/$/, '') === '/dashboard/encounter-list-nurse';
          void read(episode, publication, publisher, current).then(nextDetail => {
            if (nextDetail !== undefined && current()) setResolved({ episode, publication, publisher, detail: nextDetail });
          });
        }
        preview.showPopover();
        align(preview);
        preview.querySelector('a').focus({ preventScroll: true });
      };
      React.useEffect(() => {
        if (!expanded) return;
        const preview = previewRef.current;
        const size = new ResizeObserver(() => align(preview));
        size.observe(preview);
        const close = event => {
          if (!(event.target instanceof Node) || !preview.contains(event.target)) preview.hidePopover();
        };
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => {
          size.disconnect();
          window.removeEventListener('scroll', close, true);
          window.removeEventListener('resize', close);
        };
      }, [expanded]);
      return jsx(React.Fragment, { children: [
        renderNovelty(jsx, { ...marker, kind: detail?.kind, section: detail?.section, pending, linkRef, onClick: open, expanded }),
        jsx('div', {
          ref: previewRef, popover: 'auto', className: 'hhr-novelty-preview', role: 'dialog', 'aria-label': 'Novedad médica',
          onToggle: event => setExpanded(event.currentTarget.matches(':popover-open')),
          onKeyDown: event => {
            if (event.key === 'Escape') {
              event.currentTarget.hidePopover();
              linkRef.current?.focus({ preventScroll: true });
            }
          },
          children: [
            jsx('strong', { children: detail?.section || 'Novedad médica' }, 'type'),
            jsx('span', { className: 'hhr-novelty-meta',
              // clinical-clock-allow raw-offset-clock: detail.minute is already converted to Pacific/Easter wall time (YYYY-MM-DDTHH:MM) by hhr-nursing-novelty.js.
              children: [detail?.minute.slice(11), detail?.author].filter(Boolean).join(' · ') || marker.title }, 'meta'),
            jsx('p', { children: detail?.excerpt || 'Abre el Historial para leer la publicación.' }, 'excerpt'),
            jsx('a', { href: detail ? marker.href + '=' + detail.minute : marker.href, children: 'Abrir en Historial ↗' }, 'history'),
          ],
        }, JSON.stringify([episode, publication, publisher])),
      ] });
    }
    function Capture(props) {
      const source = React.useContext(Source);
      const registry = React.useContext(Registry);
      const novelty = React.useContext(Novelty);
      const countOnly = React.useContext(DischargeCountOnly);
      const adapted = React.useMemo(() => {
        if (source === 3 && countOnly) {
          return { listLenght: Number.isInteger(props?.listLenght) ? props.listLenght : undefined };
        }
        const publications = novelty && new Map(novelty.flatMap(row => row?.lastPhysicianPublishDatetime
          ? [[String(row.id), { publication: row.lastPhysicianPublishDatetime, publisher: row.legalHcpName }]] : []));
        return adapt(jsx, props, '/dashboard/encounter-list-nurse', { publications, NoveltyLink });
      }, [props, novelty, source, countOnly]);
      React.useLayoutEffect(() => {
        if (!registry || source == null) return;
        registry.set(source, source !== 3 && adapted === props ? unsupportedTable : adapted);
        return () => registry.set(source, null);
      }, [registry, source, adapted, props]);
      return registry && source != null && (source !== 3 || countOnly) ? null : jsx(Table, adapted);
    }
    function NativeLoading({ type, props }) {
      const source = React.useContext(Source);
      const countOnly = React.useContext(DischargeCountOnly);
      if (source != null && (source !== 3 || countOnly)) return null;
      return loadingTable(jsx, type, props.columns, {
        label: source === 3 ? 'Cargando egresos' : 'Cargando pacientes hospitalizados',
        tableProps: props,
      }) || jsx(type, props);
    }
    function SourceFailure({ type, props } = {}) {
      const countOnly = React.useContext(DischargeCountOnly);
      const index = React.useContext(Source);
      const registry = React.useContext(Registry);
      React.useLayoutEffect(() => {
        if (index == null || !registry) return;
        registry.set(index, emptySource);
        return () => registry.set(index, null);
      }, [index, registry]);
      if (index === 3 && countOnly) return null;
      if (index == null || (index === 3 && type)) return jsx(type, props);
      // In the words of every notice of the extension (owner, 29-11-2026): what could not be read, and «Reintentar».
      return jsx('p', {
        role: 'alert', className: 'hhr-care-error', 'data-hhr-notice': '',
        children: ['No se pudo leer la lista de ' + (index === 3 ? 'egresos' : sources[index].toLowerCase()) + '. ',
          jsx('button', { type: 'button', 'data-hhr-notice-action': '', onClick: () => location.reload(), children: 'Reintentar' }, 'retry')],
      });
    }
    function makeRegistry() {
      let tables = [null, null, null, null];
      const listeners = new Set();
      return {
        get: () => tables,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        set(i, value) { tables = tables.slice(); tables[i] = value; listeners.forEach(fn => fn()); },
      };
    }
    const handoffEnabled = () => document.documentElement.hasAttribute('data-hhr-handoff-enabled');
    const observeHandoff = notify => {
      const observer = new MutationObserver(notify);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-hhr-handoff-enabled'] });
      return () => observer.disconnect();
    };
    function Combined({ registry, onIncompatible }) {
      const allTables = React.useSyncExternalStore(registry.subscribe, registry.get, registry.get);
      const t0 = allTables[0], t1 = allTables[1], t2 = allTables[2];
      const tables = React.useMemo(() => [t0, t1, t2], [t0, t1, t2]);
      const loading = !(t0 && t1 && t2);
      const incompatible = t0 === unsupportedTable || t1 === unsupportedTable || t2 === unsupportedTable;
      const [expanded, setExpanded] = React.useState(false);
      const [visited, setVisited] = React.useState(false);
      const enabled = React.useSyncExternalStore(observeHandoff, handoffEnabled, handoffEnabled);
      React.useLayoutEffect(() => {
        if (!enabled) { setExpanded(false); setVisited(false); }
      }, [enabled]);
      const lastSettled = React.useRef(null);
      React.useLayoutEffect(() => {
        if (incompatible) onIncompatible(true);
        else if (!loading) lastSettled.current = tables;
      }, [incompatible, loading, tables, onIncompatible]);
      // Keep open editors mounted during refresh, while exposing only the loading table.
      const settled = loading ? lastSettled.current : tables;
      const result = React.useMemo(() => (incompatible ? null : joinTables(jsx, settled || [], enabled)), [incompatible, settled, enabled]);
      if (incompatible) return null;
      const columns = !enabled ? result.columns : expanded ? result.columns.filter(column => handoffColumns.has(column.id)).map(column =>
        column.id === 'handoff' ? { ...column, style: { ...column.style, width: '52%' } } : column
      ) : (result.columns.length ? result.columns : loadingColumns).map(column =>
        column.id === 'handoff' ? { ...column, style: { ...column.style, display: 'none' } } : column);
      const rows = !enabled ? result.children : result.children.map(row => React.cloneElement(row, { children:
        result.columns.flatMap(({ id }, index) => {
          if (expanded && !handoffColumns.has(id)) return [];
          const cell = row.props.children[index];
          if (id !== 'handoff') return [cell];
          const episode = cell.props['data-hhr-handoff-episode'];
          return [React.cloneElement(cell, { hidden: !expanded, children:
            visited && episode
              ? jsx('div', { hidden: !expanded, 'data-hhr-handoff-inline': episode }, 'editor') : null })];
        }),
      }));
      return jsx(React.Fragment, { children: [
        enabled && jsx('div', { className: 'hhr-handoff-toolbar', children: [
          jsx('span', { 'data-hhr-handoff-pending': '', role: 'status', hidden: !expanded }, 'pending'),
          jsx('button', {
            type: 'button', 'data-hhr-handoff-toggle': '', 'aria-expanded': expanded,
            disabled: !expanded && (loading || !result.listLenght),
            onClick: event => {
              if (!event.isTrusted) return;
              setVisited(true);
              setExpanded(previous => !previous);
            },
            children: expanded ? 'Cerrar entrega' : 'Entrega de turno',
          }, 'toggle'),
        ] }, 'handoff-toolbar'),
          loading ? loadingTable(jsx, Table, loadingVisibleColumns, {
            label: 'Cargando pacientes hospitalizados',
          }) : null,
        settled && jsx('div', { className: 'hhr-care-results', hidden: loading, children:
          jsx(Table, { ...result, columns, children: rows, currentPage: 1, header: jsx('div', {
            hidden: true, children: 'Pacientes hospitalizados (' + result.listLenght + ')' }) }),
        }, 'patients'),
      ] });
    }
    function useSearchParams() {
      const params = navigation.useSearchParams();
      const index = React.useContext(Source);
      if (index == null) return params;
      const local = new URLSearchParams(params);
      local.set('tab', String(index));
      return local;
    }
    class SourceError extends React.Component {
      state = { failed: false };
      static getDerivedStateFromError() { return { failed: true }; }
      render() {
        return this.state.failed ? jsx(SourceFailure, {}) : this.props.children;
      }
    }
    class WorklistBoundary extends React.Component {
      state = { failed: false };
      static getDerivedStateFromError() { return { failed: true }; }
      componentDidCatch() { globalThis.HhrWorklistPrintColumn?.reportDegradation?.('worklist_nursing_fallback'); }
      render() {
        return this.state.failed ? this.props.fallback() : this.props.children;
      }
    }
    function SourcePanel({ registry, index, children }) {
      const tables = React.useSyncExternalStore(registry.subscribe, registry.get, registry.get);
      // Keep each native loader mounted for refreshes, but remove its empty layout from the table's flow.
      return jsx('div', { hidden: Boolean(tables[index] && tables[index] !== emptySource), className: 'hhr-care-source', children });
    }
    function Hospitalized({ active, loaded, registry, onIncompatible }) {
      const abortRef = React.useRef(null);
      React.useEffect(() => {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        abortRef.current = controller;
        return () => { controller?.abort(); if (abortRef.current === controller) abortRef.current = null; };
      }, []);
      const [readNovelty] = React.useState(() => globalThis.HhrNursingNovelty?.createReader(async episode => {
        const signal = abortRef.current?.signal;
        if (signal?.aborted) return undefined;
        const response = await request('/encounter/' + episode +
          '/getPatientEncounterHistoryReportServer/false/0/0/-14', {
          method: 'GET', headers: { 'Content-Type': 'application/json' },
          ...(signal ? { signal } : {}),
        });
        return response?.status === 'error' ? undefined : response?.data;
      }));
      const discharged = active === 3;
      const loaders = sources.map((_, index) => jsx(Source.Provider, { value: index,
        children: jsx(SourcePanel, { registry, index, children: jsx(SourceError, { children: jsx(React.Suspense, {
          fallback: null,
          children: index === active ? loaded : jsx(getPage(), {}),
        }) }) }) }, index));
      return discharged
        ? jsx('div', { hidden: true, children: loaders })
        : jsx('section', { role: 'tabpanel', id: 'hhr-care-panel-0', 'aria-labelledby': 'hhr-care-tab-0',
          className: 'hhr-hospitalized-panel', children: [
            ...loaders,
            jsx(ReadNovelty.Provider, { value: readNovelty,
              children: jsx(Combined, { registry, onIncompatible }) }, 'table'),
          ] });
    }
    function WorklistTabs({ registry, discharged, onChange }) {
      const tables = React.useSyncExternalStore(registry.subscribe, registry.get, registry.get);
      const hospitalized = tables.slice(0, 3);
      const hospitalizedCount = hospitalized.every(table => table && table !== emptySource && table !== unsupportedTable)
        ? countUniqueEpisodes(hospitalized) : undefined;
      const dischargeCount = tables[3]?.listLenght;
      return jsx(Tabs, {
        value: discharged ? 3 : 0, 'aria-label': 'Gestión de cuidados', onChange,
        children: [[0, 'Pacientes hospitalizados', hospitalizedCount], [3, 'Egresos', dischargeCount]].map(([value, label, total]) =>
          jsx(Tab, { value, label: Number.isSafeInteger(total) && total >= 0 ? label + ' (' + total + ')' : label,
            id: 'hhr-care-tab-' + value, 'aria-controls': 'hhr-care-panel-' + value,
            sx: { textTransform: 'none', paddingX: 0, mr: 2 } }, value)),
      });
    }
    function DeferredDischargeCount({ registry, children }) {
      const tables = React.useSyncExternalStore(registry.subscribe, registry.get, registry.get);
      const [armed, setArmed] = React.useState(false);
      const settled = Boolean(tables[0] && tables[1] && tables[2]);
      React.useEffect(() => {
        if (settled && !armed) setArmed(true);
      }, [settled, armed]);
      return armed ? children : null;
    }
    function Worklists({ type, props, dischargePanel, active, loaded, onChange, onIncompatible }) {
      const [registry] = React.useState(makeRegistry);
      const discharged = active === 3;
      const discharge = jsx(Source.Provider, { value: 3,
        children: jsx(DischargeCountOnly.Provider, { value: !discharged, children: jsx(SourceError, {
          children: jsx(React.Suspense, { fallback: null, children: discharged ? loaded : jsx(getPage(), {}) }),
        }) }) });
      const hospital = jsx(Hospitalized, { active, loaded, registry, onIncompatible }, 'hospitalized');
      const egresos = discharged
        ? React.cloneElement(dischargePanel, { key:'egresos', id: 'hhr-care-panel-3', 'aria-labelledby': 'hhr-care-tab-3', children: discharge })
        : jsx(DeferredDischargeCount, { registry, children: jsx('div', { hidden: true, children: discharge }) }, 'egresos-count');
      const items = props.children;
      return jsx(Registry.Provider, { value: registry, children: jsx(type, { ...props,
        children: [jsx(WorklistTabs, { registry, discharged, onChange }, 'tabs'), items[1], hospital, egresos, ...items.slice(6)],
      }) });
    }
    function Layout({ type, props, panels }) {
      const source = React.useContext(Source);
      const params = navigation.useSearchParams();
      const router = navigation.useRouter();
      const resetPage = usePageStore(state => state.setCurrentPage);
      const [useNative, setUseNative] = React.useState(false);
      if (source != null) return panels[source].props.children;
      if (typeof params?.get !== 'function') return jsx(type, props);
      const active = Number(params.get('tab')) || 0;
      if (useNative || active < 0 || active > 3 || !Number.isInteger(active)) return jsx(type, props);
      const discharged = active === 3;
      const loaded = panels[active].props.children;
      const session = loaded?.props?.session;
      if (typeof router?.replace !== 'function' || typeof resetPage !== 'function' ||
          (!discharged && !session?.facilityId)) return jsx(type, props);
      const scope = session?.facilityId
        ? [session.facilityId, session.healthCarePractitionerId, session.healthCarePractitionerRoleId].join('-')
        : 'discharge';
      return jsx(WorklistBoundary, {
        fallback: () => jsx(type, props),
        children: jsx(Worklists, { type, props, dischargePanel: panels[3], active, loaded, onIncompatible: setUseNative,
          onChange: (_, value) => {
            const query = new URLSearchParams(params);
            query.set('tab', String(value));
            query.delete('page');
            resetPage(1);
            router.replace(location.pathname + '?' + query);
          },
        }, scope),
      });
    }
    return {
      navigation: { ...navigation, useSearchParams },
      table: { ...tableModule, A: Capture, default: Capture },
      rawTable: tableModule,
      rawRequest: requestHit.mod,
      tableId: tableHit.id,
      requestId: requestHit.id,
      novelty: Novelty,
      loading: NativeLoading,
      failure: SourceFailure,
      layout(jsxs, type, props, ...rest) {
        const items = props?.children;
        if (!Array.isArray(items)) return jsxs(type, props, ...rest);
        const panels = items.slice(2, 6);
        if (panels.length !== 4 || !panels.every((panel, i) => React.isValidElement(panel) && panel.props.index === i)) {
          return jsxs(type, props, ...rest);
        }
        return jsx(Layout, { type, props, panels }, ...rest);
      },
    };
  }
  globalThis.HhrNursingWorklist = { create, joinTables };
})();
