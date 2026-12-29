/** Render the document column with the same React rows and keys as Eloísa. */
(() => {
  'use strict';
  const chartDestination = href => globalThis.HhrEloisaMap.chartDestination(href);

  function encounterForRow(cells, discharge, route) {
    // Medical discharges have no chart link. Their native discharge actions
    // explicitly receive both patId and encId; the React row key is not an ID.
    if (discharge) {
      const action = cells.at(-1)?.props?.children?.props;
      if (!/^[1-9]\d*$/.test(action?.patId) || !/^[1-9]\d*$/.test(action?.encId)) return {};
      return { encId: String(action.encId), patientId: String(action.patId) };
    }
    const ids = new Set();
    function visit(child) {
      if (Array.isArray(child)) return child.forEach(visit);
      const props = child?.props;
      if (!props) return;
      if (props.component !== 'div') {
        const match = chartDestination(props.href);
        if (match?.[1] === route) ids.add(match[2]);
      }
      visit(props.children);
    }
    visit(cells[1]);
    visit(cells.at(-1));
    const [encId] = ids;
    return ids.size === 1 && /^[1-9]\d{0,15}$/.test(encId) ? { encId } : {};
  }

  function withChildren(jsx, element, children) {
    return jsx(element.type, { ...element.props, children }, element.key ?? undefined);
  }

  // Rows sharing a bed retain their native order and episode keys.
  function bedOrder(service, bed) {
    const code = String(bed ?? '').toUpperCase().replace(/[\s_-]+/g, '');
    const box = /^(?:B(\d+)UEA|BOX(\d+))$/.exec(code);
    if (box) return 20 + Number(box[1] || box[2]);
    if (/urgencia|\bUEA\b/i.test(String(service))) return Number.MAX_SAFE_INTEGER;
    const recovery = /^R([1-4])$/.exec(code);
    if (recovery) return Number(recovery[1]);
    const neo = /^N(?:EO)?([12])$/.exec(code);
    if (neo) return 4 + Number(neo[1]);
    const ward = /^H([1-6])C([12])$/.exec(code);
    return ward ? 6 + (Number(ward[1]) - 1) * 2 + Number(ward[2]) : 19;
  }

  function orderRows(rows) {
    if (!Array.isArray(rows)) return rows;
    const rank = row => row?.props?.children?.[0]?.props?.['data-hhr-bed-order'] ?? 19;
    return rows.sort((a, b) => rank(a) - rank(b));
  }

  function sectorRows(jsx, rows) {
    if (!Array.isArray(rows)) return rows;
    let previous;
    return rows.map(row => {
      const rank = row?.props?.children?.[0]?.props?.['data-hhr-bed-order'];
      // The existing bed order reserves 19 for an unrecognized location. Do not infer its neighbours' sector.
      const sector = !rank || rank === 19 ? null : [4, 6, 18, Infinity].find(limit => rank <= limit);
      const boundary = sector && previous && sector !== previous;
      previous = sector;
      return boundary && row?.type ? jsx(row.type, { ...row.props, 'data-hhr-sector-start': '' }, row.key ?? undefined) : row;
    });
  }

  function compactLocation(jsx, cell) {
    const parts = cell.props.children;
    if (!Array.isArray(parts)) return cell;
    let service, bed;
    if (parts.length === 5 && parts[1]?.type === 'br' && parts[3]?.type === 'br') {
      [service, , , , bed] = parts;
    } else if (parts.length === 3 && parts.every(part => typeof part?.props?.children === 'string')) {
      service = parts[0].props.children;
      bed = parts[2].props.children;
    } else return cell;
    return jsx(cell.type, { ...cell.props, 'data-hhr-bed-order': bedOrder(service, bed), children: [
      jsx('span', { className: 'hhr-location-service', children: service }, 'service'),
      jsx('strong', { className: 'hhr-location-bed', children: bed }, 'bed'),
    ] }, cell.key ?? undefined);
  }

  function compactDiagnosis(jsx, cell) {
    if (!cell?.props) return cell;
    const content = cell.props.children;
    const text = typeof content === 'string' ? content : content?.props?.children;
    if (typeof text !== 'string') return cell;
    const cleaned = text.replace(/(?:\s*\((?:principal|ingreso|solicitud hospitalizaci[oó]n)\))+\s*$/i, '').trimEnd();
    if (!cleaned || text === cleaned) return cell;
    return withChildren(jsx, cell, typeof content === 'string' ? cleaned : withChildren(jsx, content, cleaned));
  }

  function formatAge(text) {
    const trimmed = text.trim();
    const days = /^0+\s*m(?:es(?:es)?)?\.?(?:\s*[y,]\s*|\s+)(\d+)\s*d(?:[ií]as?)?\.?$/i.exec(trimmed);
    if (days) return days[1] + ' d';
    const hoursAndMins = /^(\d+)\s*(?:horas?|h)\s*(?:y\s*)?\d+\s*(?:min\.?|minutos?)$/i.exec(trimmed);
    if (hoursAndMins) {
      const hours = Number(hoursAndMins[1]);
      return hours > 0 ? hours + ' h' : '< 1 h';
    }
    if (/^\d+\s*(?:min\.?|minutos?)$/i.test(trimmed)) return '< 1 h';
    return trimmed.replace(/(?:,?\s*(?:y\s+)?)?\b\d+\s*(?:min\.?|minutos?)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  }

  function compactAge(jsx, cell) {
    if (!cell?.props) return cell;
    const content = cell.props.children;
    const text = typeof content === 'string'
      ? content
      : Array.isArray(content) && content.every(part => typeof part === 'string' || typeof part === 'number')
        ? content.join('')
        : typeof content?.props?.children === 'string'
          ? content.props.children
          : null;
    if (typeof text !== 'string') return cell;
    const cleaned = formatAge(text);
    if (!cleaned || cleaned === text) return cell;
    if (typeof content === 'string' || Array.isArray(content)) return withChildren(jsx, cell, cleaned);
    return withChildren(jsx, cell, withChildren(jsx, content, cleaned));
  }

  function compactActivity(jsx, cell) {
    const children = cell?.props?.children;
    const value = Array.isArray(children) && children.every(part => typeof part === 'string')
      ? children.join('') : children;
    if (typeof value !== 'string' || !/^\s*Hace\s+/i.test(value)) return cell;
    const elapsed = value.trim().replace(/^Hace\s+/i, '').split(/\s+por\s+/i)[0].trim();
    return withChildren(jsx, cell, elapsed.replace(/(\d+)\s+horas?\b/gi, '$1 h'));
  }

  // Tie the instant to this particular render, never to a bed, index or previous list.
  const admissions = new WeakMap();
  const trackAdmission = (row, item) => admissions.set(row, { id:String(item.id), start:item.startDatetime });
  function admissionCell(jsx, row, cell, encId) {
    const item = admissions.get(row);
    const raw = encId && item?.id === encId ? item.start : '';
    const minute = globalThis.HhrNursingNovelty?.admissionMinute(raw) || '';
    const parts = cell?.props?.children;
    const native = Array.isArray(parts) && parts[1]?.type === 'br' ? parts[2] : parts;
    const day = minute || (/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '');
    const date = day ? day.split('T')[0].split('-').reverse().join('-')
      : /^\d{2}-\d{2}-\d{4}$/.test(native) ? native : '—';
    const title = minute ? 'Hora de ingreso: ' + minute.split('T')[1] : 'Hora de ingreso no informada';
    const length = Array.isArray(parts) && /^\s*(\d+)\s+(horas?|d[ií]as?)\s*$/i.exec(parts[0]);
    const hours = length ? Number(length[1]) * (/^h/i.test(length[2]) ? 1 : 24) : undefined;
    return jsx(cell?.type || 'td', { ...cell?.props, 'data-hhr-stay-hours':hours,
      children:jsx('span', { 'data-hhr-stay':'', title, tabIndex:0, 'aria-label':date + ', ' + title,
        style:{whiteSpace:'nowrap'}, children:date }) }, cell?.key ?? undefined);
  }

  // The order of a list with «Estadía» (owner, 29-11-2026): by bed, as it always was, or by days of stay, the longest
  // first. Pressing the heading of «Ubicación» or of «Estadía» chooses it; this computer remembers it (localStorage:
  // the page's own world, where the lists are drawn). Rows with the same stay keep their order by bed.
  const ORDER_KEY = 'hhr-worklist-order-v1';
  const order = (() => {
    const listeners = new Set();
    const read = () => { try { return globalThis.localStorage?.getItem(ORDER_KEY) === 'stay' ? 'stay' : 'bed'; } catch { return 'bed'; } };
    let value = read();
    const tell = () => listeners.forEach(listener => listener());
    let originalOff = false;
    try { originalOff = globalThis.localStorage?.getItem('hhr-eloisa-original') === '1'; } catch { /* ignore */ }
    if (!originalOff) {
      globalThis.addEventListener?.('storage', event => { if (event.key === ORDER_KEY) { value = read(); tell(); } });
    }
    return Object.freeze({
      get: () => value,
      subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
      set: next => {
        value = next === 'stay' ? 'stay' : 'bed';
        try { globalThis.localStorage?.setItem(ORDER_KEY, value); } catch { /* Kept for this page only. */ }
        tell();
      },
    });
  })();
  const reportedDegradations = new Set();
  function reportDegradation(code) {
    if (typeof code !== 'string' || !code || reportedDegradations.has(code)) return;
    reportedDegradations.add(code);
    try {
      globalThis.window?.dispatchEvent?.(new CustomEvent('hhr-extension-degradation', { detail: { code } }));
    } catch { /* Non-DOM test contexts ignore event dispatch. */ }
  }

  const stayOf = row => (Array.isArray(row?.props?.children)
    ? row.props.children.find(cell => Number.isFinite(cell?.props?.['data-hhr-stay-hours']))?.props['data-hhr-stay-hours']
    : undefined) ?? -1;
  const byStay = rows => Array.isArray(rows)
    ? rows.map((row, at) => [row, at]).sort(([a, i], [b, j]) => stayOf(b) - stayOf(a) || i - j).map(([row]) => row)
    : rows;
  const sortable = new WeakMap();
  function sortedTable(React, jsx) {
    if (!sortable.has(React)) {
      function HhrSortedTable({ type, props }) {
        const chosen = React.useSyncExternalStore(order.subscribe, order.get, order.get);
        const head = (kind, label) => jsx('button', {
          type: 'button', className: 'hhr-worklist-sort', 'data-hhr-sort': kind, 'aria-pressed': String(chosen === kind),
          title: kind === 'stay' ? 'Ordenar por días de estadía, la más larga primero' : 'Ordenar por cama', onClick: () => order.set(kind),
          children: label,
        }, 'sort-' + kind);
        const columns = Array.isArray(props.columns)
          ? props.columns.map(column => column.id === 'location' ? { ...column, label: head('bed', column.label) }
            : column.id === 'stay' ? { ...column, label: head('stay', column.label) } : column)
          : props.columns;
        const children = Array.isArray(props.children)
          ? (chosen === 'stay' ? byStay(props.children) : sectorRows(jsx, props.children))
          : props.children;
        return jsx(type, { ...props, columns, children });
      }
      if (typeof React?.Component === 'function') {
        class HhrWorklistBoundary extends React.Component {
          constructor(props) { super(props); this.state = { failed: false }; }
          static getDerivedStateFromError() { return { failed: true }; }
          componentDidCatch() { reportDegradation('worklist_sorted_fallback'); }
          render() {
            const { type, props, rawProps } = this.props;
            return this.state.failed ? jsx(type, rawProps || props) : jsx(HhrSortedTable, { type, props });
          }
        }
        sortable.set(React, HhrWorklistBoundary);
      } else {
        sortable.set(React, HhrSortedTable);
      }
    }
    return sortable.get(React);
  }

  function renderNovelty(jsx, { linkType, href, title, kind, section, pending, linkRef, onClick, expanded }) {
    const heading = section || (pending ? 'Consultando Historial…' : 'Sección sin confirmar');
    const label = section ? 'Ver novedad médica de ' + section : 'Ver novedad médica';
    const path = kind === 'indication' ? 'M3 2h10v12H3z M5 5h6m-6 3h6m-6 3h3'
      : kind === 'evolution' ? 'M3 2h7l3 3v9H3z M10 2v3h3 M5 10l2 2 4-4' : 'M2 8h3l2-4 2 8 2-4h3';
    return jsx(href ? linkType || 'a' : 'span', {
      'data-hhr-patient-novelty': '', 'data-hhr-novelty-kind': kind,
      ...(href ? { href, ref: linkRef, onClick, 'aria-expanded': expanded,
        'aria-haspopup': onClick ? 'dialog' : undefined,
        'aria-label': onClick ? label : 'Abrir última publicación médica en Historial' }
        : { role: 'img', 'aria-label': 'Con novedad' }),
      'data-hhr-novelty-help': heading + '\n' + title,
      children: jsx('svg', { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        children: jsx('path', { d: path }) }),
    }, 'novelty');
  }

  // The ficha of a row opens from its glyph. «Agregar evolución» beside it (28-11-2026) was taken away by the owner
  // on 29-11-2026.
  function chartAction(jsx, cell, route, episode) {
    const link = cell?.props?.children;
    const destination = chartDestination(link?.props?.href);
    if (!link?.props?.LinkComponent || link.props.component === 'div' ||
        destination?.[1] !== route || destination[2] !== episode) return cell;
    return withChildren(jsx, cell, [jsx(link.type, {
      ...link.props, 'aria-label': 'Abrir ficha clínica', 'data-hhr-rongorongo-link': '',
      children: jsx('span', { className: 'hhr-rongorongo-icon', 'aria-hidden': true }),
    }, link.key ?? 'chart')]);
  }

  function patientCell(jsx, cell, nursing, discharge, editId, noveltyTitle, publication, NoveltyLink) {
    let run;
    function present(node) {
      if (Array.isArray(node)) {
        const next = node.map(present);
        return next.some((child, i) => child !== node[i]) ? next : node;
      }
      if (!node?.props) return node;
      if (node.props.size === 'small' && node.props.label?.toString().trim().toLowerCase() === 'pendiente') return null;
      // MUI may omit size on either list. Keep the native label and behaviour, with shared tag styling.
      const label = String(node.props.label || '').trim();
      const badge = label === 'Nuevo' ? 'data-hhr-new-patient-chip'
        : /^alta m[eé]dica$/i.test(label) ? 'data-hhr-discharge-chip' : null;
      if (badge && (!nursing || node.props.size == null || node.props.size === 'small')) {
        const rawStyle = node.props.style;
        const style = rawStyle && typeof rawStyle === 'object'
          ? (({ background, backgroundColor, color, borderColor, borderRadius, height, fontSize, ...rest }) => rest)(rawStyle)
          : rawStyle;
        return jsx(node.type, { ...node.props, ...(rawStyle ? { style } : {}), [badge]: '' }, node.key ?? undefined);
      }
      const text = node.props.children;
      // The medical worklist renders identifier and nickname labels as separate text children.
      const line = Array.isArray(text) && text.every(part => typeof part === 'string') ? text.join('') : text;
      if (typeof line === 'string') {
        if (/^\s*(?:g[eé]nero|nombre social)\s*:/i.test(line)) return null;
        if (/^\s*RUN\s+materno\s*\/\s*progenitor(?:\(a\))?\s*:/i.test(line)) return null;
        if (/^\s*(?:RUN|RUT)\s*:?\s*$/i.test(line)) return null;
        const labeledRun = /^\s*(?:RUN|RUT)\s*:\s*(\d{1,3}(?:\.\d{3}){1,2}|\d{1,9})\s*-?\s*([\dk])\s*$/i.exec(line);
        if (labeledRun && !run) {
          run = labeledRun[1].replace(/\./g, '') + '-' + labeledRun[2].toUpperCase();
          return null;
        }
        const id = line.match(/^\s*n[uú]mero de identificaci[oó]n\s*:\s*(\S.*)$/i);
        if (id || /^\s*pasaporte\s*:\s*\S/i.test(line)) {
          return jsx(node.type, { ...node.props, 'data-hhr-patient-identifier': '',
            children: id ? id[1].trim() : text }, node.key ?? undefined);
        }
      }
      if (Array.isArray(text) && text.length === 2 &&
          typeof text[0]?.props?.children === 'string' &&
          /^\s*(?:g[eé]nero|nombre social)\s*:?\s*$/i.test(text[0].props.children)) {
        return null;
      }
      const children = present(text);
      if (children === null && text?.props && typeof node.props.title === 'string') return null;
      const isBoldName = props => props?.fontWeight === 'bold' || props?.sx?.fontWeight === 'bold' ||
        String(props?.fontWeight || props?.sx?.fontWeight || '') === '700';
      const nameRow = Array.isArray(text) && text[0]?.props &&
        Object.hasOwn(text[0].props, 'administrativeSexId') && isBoldName(text[1]?.props);
      const restRow = nameRow ? children.slice(1).filter(child => !(typeof child === 'string' && !child.trim())) : null;
      const current = nameRow ? jsx(node.type, { ...node.props, 'data-hhr-patient-name-row': discharge ? 'discharge' : '',
        children: [jsx('span', { className: 'hhr-patient-sex-icon', children: children[0] }, 'sex'), ...restRow],
      }, node.key ?? undefined) : children === text ? node : withChildren(jsx, node, children);
      if (!nursing || !node.props.href) return current;
      const edit = editId && node.props.component !== 'div';
      const novelty = noveltyTitle && /^\/dashboard\/encounter-list-nurse\/([1-9]\d*)\/?$/.exec(node.props.href);
      if (!edit && !novelty) return current;
      const canOpenHistory = novelty && edit && novelty[1] === editId;
      const marker = {
        linkType: node.props.component, title: noveltyTitle,
        href: canOpenHistory ? node.props.href + '#hhr-ultima-publicacion' : undefined,
      };
      return jsx('span', { className: 'hhr-patient-name-line', children: [current,
        novelty && (canOpenHistory && publication && NoveltyLink
          ? jsx(NoveltyLink, { ...marker, episode: editId, ...publication }, 'novelty')
          : renderNovelty(jsx, marker)),
        edit && jsx('button', { type: 'button', 'data-hhr-edit-episode': editId, title: 'Modificar paciente en Gestión de Camas',
          'aria-label': 'Modificar paciente en Gestión de Camas', children: jsx('svg', { viewBox: '0 0 24 24',
            width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true,
            children: jsx('path', { d: 'M4 20l4-1 12-12-3-3L5 16z M14 7l3 3' }) }) }, 'edit'),
      ] }, node.key ?? 'name');
    }
    const children = present(cell.props.children);
    if (!run) return withChildren(jsx, cell, children);
    return withChildren(jsx, cell, [children, jsx('button', {
      type: 'button', 'data-hhr-copy-run': run, 'aria-label': 'Copiar RUN ' + run, title: 'Copiar RUN', children: run,
    }, 'copy-run')]);
  }

  function adaptColumns(columns, route) {
    if (!Array.isArray(columns) || columns[0]?.id !== 'location' || columns[1]?.id !== 'patient') return null;
    if (columns.some(column => column.id === 'hhrPrint')) {
      return { columns, index: -1, referral: false, alreadyAdapted: true };
    }
    const ges = columns.findIndex(column => column.id === 'ges');
    const referral = ges < 0 && columns.some(column => column.id === 'referralReason');
    if (ges < 0 && !referral) return null;
    const index = referral ? 2 : ges;
    const origin = route === '/dashboard/encounter-list' ? columns.findIndex(column =>
      column.id === 'origin' || (typeof column.label === 'string' && /^origen$/i.test(column.label.trim()))) : -1;
    // Transform header and rows together, after all lookups by native column index.
    const project = (items, print) => {
      items.splice(index, referral ? 0 : 1, print);
      if (origin >= 2) items.splice(origin + (referral ? 1 : 0), 1);
    };
    const doctor = columns.findIndex(column => ['assignment', 'assignesDoctor'].includes(column.id));
    const nextColumns = columns.map(column => {
      if (column.id === 'stay') return { ...column, label:'Fecha ingreso', style:{ ...column.style, width:'1%', whiteSpace:'nowrap' } };
      if (column.id === 'age') return { ...column, style:{ ...column.style, width:'1%', whiteSpace:'nowrap' } };
      if (column.id === 'diagnosisAdmission') return { ...column, width:'auto', style:{ ...column.style, width:'auto' } };
      if (column.id === 'actions' || column.id === 'link') {
        return { ...column, label:column.label === 'Acciones' ? '' : column.label, width:'1%', style:{ ...column.style, width:'1%' } };
      }
      return column;
    });
    if (doctor >= 0) {
      const column = nextColumns[doctor];
      nextColumns[doctor] = { ...column, width: '136px', style: { ...column.style, width: '136px' } };
    }
    project(nextColumns, { id: 'hhrPrint', label: 'Imprimir', style: { width: '1%' } });
    return { columns: nextColumns, index, referral, doctor, project, alreadyAdapted: false };
  }

  // One shared compact loading table for both medical and nursing worklists (DEC-070).
  function loadingTable(jsx, Table, rawColumns, {
    route,
    label = 'Cargando lista de pacientes',
    rows = 5,
    tableProps = {},
    key = 'loading',
  } = {}) {
    const adaptedCols = adaptColumns(rawColumns, route);
    if (!adaptedCols) return null;
    const columns = adaptedCols.columns;
    const placeholderRows = Array.from({ length: rows }, (_, rowIndex) => jsx('tr', {
      'aria-hidden': true,
      children: columns.map(({ id }, colIndex) => jsx('td', {
        'data-hhr-col': id || String(colIndex),
        children: jsx('span', {
          className: 'hhr-worklist-placeholder hhr-care-placeholder',
          'data-hhr-placeholder-col': id || String(colIndex),
        }),
      }, id || colIndex)),
    }, rowIndex));
    return jsx('div', {
      className: 'hhr-worklist-loading hhr-care-loading',
      'data-hhr-worklist-loading': '',
      role: 'status',
      'aria-label': label,
      children: jsx(Table, {
        ...tableProps,
        columns,
        isLoading: false,
        listLenght: rows,
        currentPage: 1,
        children: placeholderRows,
      }),
    }, key ?? 'loading');
  }

  const adapt = (jsx, props, route, { publications, NoveltyLink } = {}) => {
    const { columns, children: rows } = props;
    if (!Array.isArray(columns) || !Array.isArray(rows) || !Number.isInteger(props.listLenght)) return props;
    const adaptedCols = adaptColumns(columns, route);
    if (!adaptedCols || adaptedCols.alreadyAdapted) return props;
    const { columns: nextColumns, index, project, doctor } = adaptedCols;
    if (rows.some(row => !Array.isArray(row?.props?.children) ||
        [0, 1, index].some(column => !row.props.children[column]?.type || !row.props.children[column].props))) return props;
    const discharge = route === '/dashboard/encounter-list' && columns.some(col => col.id === 'medicalDischargeDatetime');
    const diagnosis = columns.findIndex(column => column.id === 'diagnosisAdmission');
    const age = columns.findIndex(column => column.id === 'age' || /^edad$/i.test(String(column.label).trim()));
    const stay = columns.findIndex(column => column.id === 'stay');
    const nursing = route.endsWith('-nurse');
    const crd = nursing ? columns.findIndex(column => column.id === 'crd') : -1;
    const activity = nursing ? columns.findIndex(col => col.id === 'lastNovelty' ||
      col.id === '"lastNursePublishDatetime"' || /última atención/i.test(col.label)) : -1;
    const hasNovelty = columns[activity]?.id === 'lastNovelty';
    const adaptedRows = rows.map(row => {
      const cells = row.props.children.slice();
      const { encId, patientId } = encounterForRow(cells, discharge, route);
      if (encId) cells[cells.length - 1] = chartAction(jsx, cells.at(-1), route, encId);
      cells[0] = compactLocation(jsx, cells[0]);
      if (cells[crd]?.props) {
        const cell = cells[crd];
        cells[crd] = jsx(cell.type, { ...cell.props, 'data-hhr-crd-cell': '' }, cell.key ?? undefined);
      }
      if (activity >= 0) cells[activity] = compactActivity(jsx, cells[activity]);
      let noveltyTitle;
      if (hasNovelty) {
        const elapsed = cells[activity]?.props?.children;
        noveltyTitle = typeof elapsed === 'string' && /^\d+\s+(?:h|días?|semanas?)$/.test(elapsed)
          ? 'Último cambio médico hace ' + elapsed.replace(/\s+/g, ' ')
          : 'Último cambio médico';
      }
      cells[1] = patientCell(jsx, cells[1], nursing, discharge, encId, noveltyTitle, publications?.get(encId), NoveltyLink);
      if (diagnosis >= 0) cells[diagnosis] = compactDiagnosis(jsx, cells[diagnosis]);
      if (age >= 0) cells[age] = compactAge(jsx, cells[age]);
      if (stay >= 0) cells[stay] = admissionCell(jsx, row, cells[stay], encId);
      if (nursing && activity >= 0) cells[activity] = admissionCell(jsx, row, null, encId);
      if (cells[doctor]?.props) {
        const cell = cells[doctor];
        cells[doctor] = jsx(cell.type, { ...cell.props, width: '136px', 'data-hhr-worklist-doctor': '' }, cell.key ?? undefined);
      }
      const printer = jsx('button', {
        type:'button', 'data-hhr-print-menu':'', 'aria-haspopup':'menu', 'aria-expanded':'false', disabled:!encId,
        'aria-label':'Imprimir documentos', title:encId ? 'Imprimir receta o indicaciones' : 'Episodio sin acceso verificable',
        children:jsx('svg', {viewBox:'0 0 24 24', width:17, height:17, fill:'none', stroke:'currentColor',
          strokeWidth:1.8, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true,
          children:jsx('path', {d:'M6 9V3h12v6 M6 17H3V9h18v8h-3 M6 14h12v7H6z M17 11.5h1'})}),
      }, 'print-' + encId);
      project(cells, jsx('td', { className: 'hhr-worklist-documents',
        'data-hhr-worklist-episode': encId, 'data-hhr-worklist-patient': patientId, children: printer }, 'hhrPrint'));
      return jsx(row.type, { ...row.props, children: cells }, row.key ?? undefined);
    });
    return { ...props, columns: nextColumns, children: orderRows(adaptedRows) };
  };
  globalThis.HhrWorklistPrintColumn = Object.freeze({
    trackAdmission, adapt, adaptColumns, loadingTable, orderRows, sectorRows, renderNovelty, sortedTable, order, byStay, reportDegradation,
  });
})();
