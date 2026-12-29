import { act, createElement, useState } from 'react';
import * as React from 'react';
import * as runtime from 'react/jsx-runtime';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { readExtensionAsset } from '../support/extensionAssets.js';

const path = '/dashboard/encounter-list-nurse';
let root;
afterEach(async () => {
  if (root) await act(() => root.unmount());
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-hhr-handoff-enabled');
  delete self.webpackChunk_N_E;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  vi.unstubAllGlobals();
});

it('combina las tres fuentes por episodio, filtra, conserva acciones y abre Egresos desde enlaces anteriores', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.setAttribute('data-hhr-handoff-enabled', '');
  history.replaceState(null, '', path + '?tab=2');
  for (const file of ['listas/hhr-worklist-print-column.js','listas/hhr-nursing-novelty.js','listas/hhr-nursing-worklist.js','listas/hhr-continuous-worklist-main.js']) {
    Function(readExtensionAsset(file))();
  }
  let setUrl, setFilter, setReady, ready, filter = '', activeUrl;
  const action = vi.fn();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback) { this.callback = callback; }
    observe() { queueMicrotask(() => this.callback([{ isIntersecting: true }])); }
    disconnect() {}
  });
  const session = { facilityId: 8, healthCarePractitionerId: 2 };
  const jsx = runtime.jsx;
  const Table = ({ columns, children }) => jsx('table', { children: [
    jsx('thead', { children: jsx('tr', { children: columns.map(({ id, label }) => jsx('th', { children: label }, id)) }) }, 'head'),
    jsx('tbody', { children }, 'body'),
  ] });
  const Tab = ({ label, value, select }) => jsx('button', { onClick: () => select(null,value), children: label });
  const Tabs = ({ children, onChange }) => jsx('nav', { children: children.map(child => React.cloneElement(child, {select:onChange})) });
  const NativeChart = ({ LinkComponent, ...props }) => jsx(LinkComponent, props);
  const NativeSkeleton = () => jsx('table', { 'data-native-skeleton': '' });
  const keys = ['incomeEncounterList','noveltyEncounterList','uneventfulEncounterList','recoveredEncounterList'];
  const beds = { 20: 'R1', 21: 'B1UEA', 22: 'H6C2', 23: 'NEO 1', 30: 'H1C1' };
  const discharges = Array.from({ length:12 }, (_, index) => 30 + index);
  const lists = [[20,21], [21,22], [22,23], discharges];
  const publication = '2026-11-20T09:10:00-05:00';
  const historyRead = vi.fn(async path => ({ data: path.includes('/21/') ? [{
    publishDatetime: publication, evolutionResume: [{ HCPR_NAME: 'Médico', HCP_LEGAL: 'Profesional de prueba',
      OBE_NOTES: '<p>Texto de la evolución sintética</p>' }],
  }] : [{
    publishDatetime: publication, patientPharmaIndicationResume: [{ HCP_ROLE: 'Médica' }],
  }] }));
  const mocks = { 12115:React, 95155:runtime, 65672:{A:Table}, 26466:{A:Tab}, 68175:{A:Tabs}, 575:{A:()=>()=>{}},
    40767:{A:historyRead},
    20063:{useSearchParams:()=>new URLSearchParams(activeUrl.search), useRouter:()=>({replace: next=>setUrl(new URL(next,location.href))})} };
  const req = id => mocks[id];
  req.m = {};
  self.webpackChunk_N_E.at(-1)[2](req);
  req.m[61188] = (module, exports, local) => {
    const nav = local(20063), localJsx = local(95155), NativeTable = local(65672).A;
    const Panel = ({children})=>children;
    function Rows(props) {
      const { index } = props;
      const columns = ['location','patient','ges','diagnosisAdmission',...(index === 0 ? ['stay'] : ['crd', index === 1 ? 'lastNovelty' : '"lastNursePublishDatetime"']), 'assignesDoctor', 'isolated', 'actions','link'].map(id=>({id,label:id}));
      if (ready === 'unknown-table') columns[0].id = 'native-location';
      const visible = props[keys[index]].filter(row=>!filter || String(row.id ?? row).includes(filter)).slice(0,10);
      return localJsx.jsx(NativeTable, { columns, listLenght:visible.length, children:visible.map(entry => { const id = entry.id ?? entry; return jsx('tr', {children: columns.map(({id: column})=>jsx('td', {children: column === 'actions' ? jsx('button', {
          onClick:()=>action(index,id), children:'Acción '+id
        }) : column === 'location' ? ['AMQI', jsx('br', {}, 'a'), 'Sala', jsx('br', {}, 'b'), beds[id]]
          : column === 'lastNovelty' ? ['Hace 0 horas ', ' por Profesional de prueba']
          : column === '"lastNursePublishDatetime"' ? 'Hace 5 horas'
          : column === 'patient' ? jsx('a', {href:path+'/'+id, children:[jsx('strong', {children:'Paciente '+id},'name'),
          jsx(Chip,{size:'small',label:id === 20 ? 'Nuevo' : 'Pendiente'},'status'), jsx(Chip,{size:'small',label:'Alta médica'},'discharge'),
          jsx('span', {children:id === 23 ? 'RUN Materno/progenitor(a): 12345678-9' : 'Número de Identificación: DEMO'+id}, 'id')]})
          : column === 'link' ? jsx(NativeChart, { LinkComponent: 'a', href: path+'/'+id, children: '>' }) : column},column))},1000 * (index + 1) + id); }) });
    }
    function Chip({label, ...props}) {return jsx('span', {...props, children:label});}
    function Loader({index}) {
      const entries = index === 1 ? lists[index].slice(0, ready === 'novelty-only' ? 1 : undefined)
        .map(id => ({ id, startDatetime:'2026-12-17T02:30:00Z', lastPhysicianPublishDatetime: publication })) : lists[index];
      if (!ready || (ready === 'novelty-only' && index !== 1)) return localJsx.jsx(NativeSkeleton, { columns: [], isLoading: true });
      if (ready === 'error') return localJsx.jsx('div', { children: 'Error al cargar los datos' });
      return jsx('article', { style:{paddingBlock:12}, children:localJsx.jsx(Rows, {index,[keys[index]]:entries}) });
    }
    exports.default = function Page() {
      const index = Number(nav.useSearchParams().get('tab'));
      if (ready === 'unknown-layout') return localJsx.jsxs('main', { children:[
        jsx('h1',{children:'Gestión de cuidados nativa'}), jsx(Loader,{session,index}),
      ] });
      return localJsx.jsxs('main',{children:[jsx('nav',{}),jsx('input',{'aria-label':'Buscar'}),
        ...keys.map((_,i)=>jsx(Panel,{index:i,children:index === i && jsx(Loader,{session:i === 3 ? undefined : session,index:i})},i))]});
    };
  };
  const exports = {};
  req.m[61188]({},exports,req);
  function App() {
    [activeUrl,setUrl] = useState(new URL(location.href));
    [filter,setFilter] = useState('');
    [ready,setReady] = useState(false);
    return createElement(exports.default);
  }
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(() => root.render(createElement(App)));
  expect(document.querySelectorAll('table')).toHaveLength(1);
  expect(document.querySelector('[data-native-skeleton]')).toBeNull();
  expect(document.querySelector('.hhr-care-loading').textContent).not.toContain('Entrega de turno');
  expect(document.querySelector('.hhr-care-loading').textContent).toContain('Imprimir');
  expect(document.querySelector('.hhr-care-loading').textContent).not.toMatch(/GES|Acciones/);
  await act(() => setReady('novelty-only'));
  expect(document.querySelectorAll('table')).toHaveLength(1);
  expect(document.querySelector('.hhr-care-loading')).not.toBeNull();
  expect(document.body.textContent).not.toContain('Paciente 21');
  await act(() => setReady('error'));
  expect(document.querySelector('.hhr-care-loading')).toBeNull();
  expect(document.querySelectorAll('[role="alert"]')).toHaveLength(3);
  expect([...document.querySelectorAll('nav button')].map(button => button.textContent))
    .toEqual(['Pacientes hospitalizados', 'Egresos']);
  await act(() => setReady(true));
  const rows = () => [...document.querySelectorAll('tbody tr')].map(tr=>tr.querySelector('a').getAttribute('href').split('/').pop());
  const noveltyRows = () => [...document.querySelectorAll('[data-hhr-patient-novelty]')].map(marker =>
    marker.parentElement.querySelector('a').getAttribute('href').split('/').pop());
  const tabLabels = () => [...document.querySelectorAll('nav button')].map(button => button.textContent);
  expect(tabLabels()).toEqual(['Pacientes hospitalizados (4)', 'Egresos (12)']);
  expect(document.querySelectorAll('table')).toHaveLength(1);
  expect(document.querySelectorAll('.hhr-care-source[hidden]')).toHaveLength(3);
  expect(rows()).toEqual(['20','23','22','21']);
  expect([...document.querySelectorAll('[data-hhr-rongorongo-link]')].map(link=>link.getAttribute('href')))
    .toEqual(rows().map(episode=>path+'/'+episode));
  // The same native rows expose a single, opt-in check. It neither loads a chart nor writes a note.
  Function(readExtensionAsset('listas/hhr-worklist-scales.js'))();
  const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}]);
  const read = vi.fn(async id => id === '22' ? {status:'unavailable'} : {
    status:'verified', date:'2026-12-16', time:'10:20',
    braden:{status:'current',date:'2026-12-16',next:'2026-12-17'},
    falls:id === '20' ? {status:'due',next:'2026-12-16'} : id === '21' ? {status:'due',next:'2026-12-15'} : {status:'empty'},
  });
  const scales = globalThis.HhrWorklistScales.create(read);
  try {
    scales.refresh();
    scales.refresh();
    expect(read).not.toHaveBeenCalled();
    const tools = document.querySelector('.hhr-scale-tools');
    tools.querySelector('button').click();
    expect(read).not.toHaveBeenCalled();
    await tools.querySelector('button').onclick({isTrusted:true});
    await vi.waitFor(()=>expect(tools.textContent).toContain('3 registradas hoy'));
    expect(read.mock.calls.map(call=>call[0])).toEqual(rows());
    expect(tools.textContent).toContain('2 sin verificar');
    expect(document.querySelector('.hhr-scale-pair a').getAttribute('href')).toBe(path+'/20#hhr-escalas');
    const head = document.querySelector('th.hhr-scale-column');
    expect(head.textContent).toBe('Reevaluación');
    expect(document.querySelectorAll('td.hhr-scale-column')).toHaveLength(4);
    expect(document.querySelectorAll('td:nth-child(2) .hhr-scale-pair')).toHaveLength(0);
    expect([...document.querySelectorAll('tbody tr')].every(row => row.cells[head.cellIndex].matches('.hhr-scale-column'))).toBe(true);
    expect([...document.querySelectorAll('.hhr-scale-pair [data-status="due"] span')].map(el=>el.textContent)).toEqual(['Hoy','Venció 15/12']);
    expect(document.querySelector('.hhr-scale-pair [data-status="current"]').title).toContain('LPP (Braden) · Próxima evaluación 17-12-2026');
    expect(document.querySelectorAll('.hhr-scale-pair [data-status="unknown"]')).toHaveLength(2);
    let release;
    read.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
    tools.querySelectorAll('button')[1].onclick({isTrusted:true});
    tools.querySelector('button').onclick({isTrusted:true});
    release({status:'unavailable'});
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(5);
    expect(document.querySelector('.hhr-scale-pair')).toBeNull();
    expect(document.querySelector('.hhr-scale-column')).toBeNull();
    const revisit = document.querySelectorAll('td.hhr-worklist-documents')[2].closest('tr');
    expect(scales.isOpen(revisit)).toBe(false);
    read.mockResolvedValueOnce({status:'permission_denied'}).mockResolvedValueOnce({status:'source_unavailable'})
      .mockResolvedValueOnce({status:'source_timeout'}).mockResolvedValueOnce({status:'verified',date:'2026-12-16',time:'10:25',
        falls:{status:'empty'},braden:{status:'current',next:'2026-12-19'}});
    scales.resume(revisit);
    scales.resume(revisit);
    await vi.waitFor(()=>expect(document.querySelectorAll('.hhr-scale-pair a')).toHaveLength(8));
    expect(scales.isOpen(revisit)).toBe(true);
    expect(read.mock.calls.slice(5).map(call=>call[0])).toEqual(['22','20','23','21']);
    expect(rows()).toEqual(['20','23','22','21']);
    expect(revisit.querySelector('.hhr-scale-pair span').textContent).toBe('Sin permiso');
    expect(tools.textContent).toContain('4 con error de conexión');
    expect(tools.textContent).toContain('1 sin registro en 14 días');
    expect(document.querySelector('.hhr-scale-pair [data-status="current"] span').textContent).toBe('19/12');
    tools.querySelector('button').onclick({isTrusted:true});
    const cell = document.querySelector('td.hhr-worklist-documents');
    const episode = cell.dataset.hhrWorklistEpisode;
    cell.dataset.hhrWorklistEpisode = '999';
    tools.querySelector('button').onclick({isTrusted:true});
    scales.refresh();
    await vi.waitFor(()=>expect(document.querySelectorAll('.hhr-scale-pair a')).toHaveLength(6));
    expect(cell.closest('tr').textContent).toContain('Sin acceso verificable');
    cell.dataset.hhrWorklistEpisode = episode;
    scales.refresh();
    expect(document.querySelector('.hhr-scale-pair')).toBeNull();
  } finally {
    rects.mockRestore();
    scales.dispose();
  }
  expect(document.querySelector('[data-hhr-rongorongo-link] .hhr-rongorongo-icon')).not.toBeNull();
  // No «Agregar evolución» beside the ficha (the owner took it away, 29-11-2026).
  expect(document.querySelector('[data-hhr-add-evolution], a[href*="#hhr-agregar-evolucion"]')).toBeNull();
  expect(noveltyRows()).toEqual(['22','21']);
  expect([...document.querySelectorAll('a[data-hhr-patient-novelty]')].map(link=>link.getAttribute('href'))).toEqual([
    path + '/22#hhr-ultima-publicacion', path + '/21#hhr-ultima-publicacion',
  ]);
  expect([...document.querySelectorAll('a[data-hhr-patient-novelty]')].map(link=>link.dataset.hhrNoveltyKind))
    .toEqual(['indication', 'evolution']);
  const evolution = document.querySelector('a[data-hhr-novelty-kind="evolution"]');
  expect(evolution.dataset.hhrNoveltyHelp).toBe('Evolución\nÚltimo cambio médico hace 0 h');
  expect(evolution.getAttribute('aria-label')).toContain('Evolución');
  expect(document.querySelector('a[data-hhr-novelty-kind="indication"]').dataset.hhrNoveltyHelp)
    .toBe('Indicaciones de fármacos\nÚltimo cambio médico hace 0 h');
  const preview = evolution.nextElementSibling;
  expect(preview.getAttribute('popover')).toBe('auto');
  expect(preview.textContent).toContain('09:10 · Profesional de prueba');
  expect(preview.textContent).toContain('Texto de la evolución sintética');
  expect(preview.querySelector('a').getAttribute('href')).toBe(path + '/21#hhr-ultima-publicacion=2026-11-20T09:10');
  preview.showPopover = vi.fn();
  const activation = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  await act(() => evolution.dispatchEvent(activation));
  expect(activation.defaultPrevented).toBe(true);
  expect(preview.showPopover).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(preview.querySelector('a'));
  expect(historyRead.mock.calls.map(([url]) => url)).toEqual([
    '/encounter/22/getPatientEncounterHistoryReportServer/false/0/0/-14',
    '/encounter/21/getPatientEncounterHistoryReportServer/false/0/0/-14',
  ]);
  expect(document.querySelector('[data-hhr-new-patient-chip]')?.textContent).toBe('Nuevo');
  expect(document.body.textContent).not.toContain('Pendiente');
  expect(document.querySelector('[data-hhr-discharge-chip]')?.textContent).toBe('Alta médica');
  expect(document.querySelectorAll('button[data-hhr-handoff-episode]')).toHaveLength(0);
  expect(document.querySelectorAll('td[data-hhr-handoff-episode][hidden]')).toHaveLength(4);
  expect(document.body.textContent).not.toContain('Última novedad');
  expect(document.body.textContent).not.toContain('Última atención');
  expect(document.body.textContent).not.toMatch(/Hace |por Profesional|RUN Materno|Número de Identificación/);
  expect(document.body.textContent).toContain('DEMO22');
  const toggle = document.querySelector('[data-hhr-handoff-toggle]');
  const onToggle = toggle[Object.keys(toggle).find(key => key.startsWith('__reactProps'))].onClick;
  const operationalColumns = ['crd', 'assignesDoctor', 'isolated', 'actions', 'link'];
  const headings = () => [...document.querySelectorAll('thead th')].map(th => th.textContent);
  await act(() => onToggle({ isTrusted: false }));
  expect(document.querySelectorAll('[data-hhr-handoff-inline]')).toHaveLength(0);
  await act(() => onToggle({ isTrusted: true }));
  expect(headings().filter(heading => operationalColumns.includes(heading))).toEqual([]);
  expect([...document.querySelectorAll('[data-hhr-handoff-inline]')].map(host => host.dataset.hhrHandoffInline)).toEqual(rows());
  expect(rows()).toEqual(['20','23','22','21']);
  expect(noveltyRows()).toEqual(['22','21']);
  const editor = document.querySelector('[data-hhr-handoff-inline]');
  await act(() => setReady('novelty-only'));
  expect(document.querySelector('.hhr-care-loading')).not.toBeNull();
  expect(editor.closest('.hhr-care-results').hidden).toBe(true);
  await act(() => setReady(true));
  expect(document.querySelector('.hhr-care-loading')).toBeNull();
  expect(document.querySelector('[data-hhr-handoff-inline]')).toBe(editor);
  expect(editor.closest('.hhr-care-results').hidden).toBe(false);
  await act(() => onToggle({ isTrusted: true }));
  expect(headings()).toEqual(expect.arrayContaining(operationalColumns));
  expect(document.querySelector('[data-hhr-handoff-inline]')).toBe(editor);
  expect(editor.hidden).toBe(true);
  await act(() => onToggle({ isTrusted: true }));
  await act(() => document.documentElement.removeAttribute('data-hhr-handoff-enabled'));
  expect(document.querySelector('[data-hhr-handoff-toggle]')).toBeNull();
  expect(document.querySelector('[data-hhr-handoff-inline]')).toBeNull();
  expect(headings()).toContain('Fecha ingreso');
  expect([...document.querySelectorAll('.hhr-worklist-activity [data-hhr-stay]')].map(el=>[el.textContent,el.title]))
    .toContainEqual(['16-12-2026','Hora de ingreso: 21:30']);
  await act(() => document.documentElement.setAttribute('data-hhr-handoff-enabled', ''));
  expect(document.querySelector('[data-hhr-handoff-toggle]').getAttribute('aria-expanded')).toBe('false');
  const click = text => [...document.querySelectorAll('button')].find(b=>b.textContent===text).click();
  await act(()=>click('Acción 22'));
  expect(action).toHaveBeenCalledWith(1,22);
  await act(()=>setFilter('23'));
  expect(rows()).toEqual(['23']);
  expect(tabLabels()).toEqual(['Pacientes hospitalizados (1)', 'Egresos (0)']);
  expect(noveltyRows()).toEqual([]);
  await act(()=>setFilter(''));
  await act(()=>click('Egresos (12)'));
  expect(rows()).toEqual(discharges.map(String));
  expect(noveltyRows()).toEqual([]);
  expect(tabLabels()).toEqual(['Pacientes hospitalizados (4)', 'Egresos (12)']);
  await act(()=>click('Pacientes hospitalizados (4)'));
  expect(rows()).toEqual(['20','23','22','21']);
  await act(()=>setReady('unknown-table'));
  expect(document.querySelector('.hhr-hospitalized-panel')).toBeNull();
  expect(document.querySelector('thead th').textContent).toBe('location');
  expect(rows()).toEqual(['20','21']);
  await act(()=>click('Acción 20'));
  expect(action).toHaveBeenCalledWith(0,20);
  await act(()=>setReady('unknown-layout'));
  expect(document.querySelector('h1').textContent).toBe('Gestión de cuidados nativa');
  expect(rows()).toEqual(['20','21']);
});

it.each(['missing', 'changed'])('mantiene los imports nativos cuando la tabla interna de Rayen está %s', (kind) => {
  const context = { location:{ pathname:path } };
  context.self = context;
  for (const file of ['listas/hhr-worklist-print-column.js','listas/hhr-nursing-worklist.js','listas/hhr-continuous-worklist-main.js']) {
    runInNewContext(readExtensionAsset(file), context);
  }
  const navigation = { useSearchParams:() => new URLSearchParams(), useRouter:() => ({ replace() {} }) };
  const modules = {
    12115:React, 95155:runtime, 20063:navigation, 65673:{ A:() => 'Tabla nativa' },
    26466:{ A:() => null }, 68175:{ A:() => null }, 575:{ A:() => () => {} }, 40767:{ A:async () => ({data:[]}) },
  };
  if (kind === 'changed') modules[65672] = { A:'otro tipo de exportación' };
  const require = id => {
    if (!Object.hasOwn(modules, id)) throw new Error('Módulo de prueba ausente');
    return modules[id];
  };
  require.m = {};
  context.webpackChunk_N_E.at(-1)[2](require);
  require.m[61188] = (_module, exports, local) => {
    exports.navigation = local(20063);
    exports.jsx = local(95155);
    exports.default = local(65673).A;
  };
  const exports = {};
  require.m[61188]({}, exports, require);
  expect(exports.navigation).toBe(navigation);
  expect(exports.jsx).toBe(runtime);
  expect(exports.default()).toBe('Tabla nativa');
});

it('ordena las camas visibles y mantiene ambos episodios cuando comparten ubicación', () => {
  Function(readExtensionAsset('listas/hhr-worklist-print-column.js'))();
  const { jsx } = runtime;
  const codes = ['R1', 'R2', 'R3', 'R4', 'Neo 1', 'NEO2', 'H1C1', 'H1C2',
    'H2C1', 'H2C2', 'H3C1', 'H3C2', 'H4C1', 'H4C2', 'H5C1', 'H5C2', 'H6C1', 'H6C2',
    'Sin cama', 'B2UEA', 'B10UEA'];
  const makeRow = (bed, id) => jsx('tr', { children: [
    jsx('td', { children: ['AMQI', jsx('br', {}), 'Sala', jsx('br', {}), bed] }),
    jsx('td', { children: jsx('a', { href: '/dashboard/encounter-list/' + id }) }),
    jsx('td', { children: 'GES' }),
  ] }, id);
  const children = codes.map((bed, i) => makeRow(bed, 100 + i)).reverse();
  children.unshift(makeRow('R2', 999));
  const ordered = globalThis.HhrWorklistPrintColumn.adapt(jsx, {
    children, listLenght: children.length, columns: ['location', 'patient', 'ges'].map(id => ({ id })),
  }, '/dashboard/encounter-list');
  const expected = codes.map((_, i) => String(100 + i));
  expected.splice(1, 0, '999');
  expect(ordered.children.map(row => row.props.children[2].props['data-hhr-worklist-episode'])).toEqual(expected);
});

it('muestra solo días cuando hay cero meses en ambas listas y conserva la edad al reunir los controles', () => {
  Function(readExtensionAsset('listas/hhr-worklist-print-column.js'))();
  Function(readExtensionAsset('listas/hhr-nursing-worklist.js'))();
  const { jsx } = runtime;
  const ages = ['0 m y 5 d', [0, ' m y ', 1, ' d'], '0 meses y 23 días', '1 m y 5 d', '0 m y 5 h', '1 a y 0 m'];
  const columns = ['location', 'patient', 'age', 'ges', 'origin', 'link'].map(id => ({ id }));
  const rows = ages.map((value, key) => jsx('tr', {
    children: ['R1', 'Ejemplo', value, 'GES', 'Servicio', 'Ficha'].map((children, i) => jsx('td', { children }, i)),
  }, key));
  const props = { columns, children:rows, listLenght:rows.length };
  const { adapt } = globalThis.HhrWorklistPrintColumn;
  const medical = adapt(jsx, props, '/dashboard/encounter-list');
  const nursing = adapt(jsx, props, path);
  expect(medical.columns.map(col => col.id)).toEqual(['location', 'patient', 'age', 'hhrPrint', 'link']);
  expect(nursing.columns[4].id).toBe('origin');
  expect(nursing.children[0].props.children[4].props.children).toBe('Servicio');
  const joined = globalThis.HhrNursingWorklist.joinTables(jsx, [nursing]);
  for (const table of [medical, joined]) {
    expect(table.columns[2].id).toBe('age');
    expect(table.children.map(row => row.props.children[2].props.children))
      .toEqual(['5 d', '1 d', '23 d', '1 m y 5 d', '0 m y 5 h', '1 a y 0 m']);
  }
  expect(rows[0].props.children[2].props.children).toBe('0 m y 5 d');
});

it('usa el episodio del enlace nativo para imprimir y editar la entrega, incluso si cambia la clave de React', () => {
  Function(readExtensionAsset('listas/hhr-worklist-print-column.js'))();
  Function(readExtensionAsset('listas/hhr-nursing-worklist.js'))();
  const { jsx } = runtime;
  const columns = ['location', 'patient', 'ges', 'link'].map(id => ({ id, label:id }));
  const row = (key, patient, chart = patient) => jsx('tr', { children: [
    jsx('td', { children:['AMQI', jsx('br', {}), 'Sala', jsx('br', {}), 'R1'] }),
    jsx('td', { children:jsx('a', { href:path + '/' + patient, children:'Paciente ' + patient }) }),
    jsx('td', { children:'GES' }),
    jsx('td', { children:jsx('a', { href:path + '/' + chart, children:'Ficha' }) }),
  ] }, key);
  const table = rows => globalThis.HhrWorklistPrintColumn.adapt(jsx, {
    columns, listLenght:rows.length, children:rows,
  }, path);
  const { children } = globalThis.HhrNursingWorklist.joinTables(jsx, [
    table([row('80', 200)]), table([row('123', 200), row('456', 300), row('789', 400, 500)]),
  ], true);
  expect(children).toHaveLength(3);
  const projected = children.map(row => {
    const cells = row.props.children.map(cell => cell.props);
    return {
      print:cells.find(cell => cell.className === 'hhr-worklist-documents')['data-hhr-worklist-episode'],
      handoff:cells.find(cell => cell.className === 'hhr-worklist-handoff')?.['data-hhr-handoff-episode'],
      href:cells.at(-1).children.props.href,
    };
  });
  expect(projected).toEqual([
    { print:'200', handoff:'200', href:path + '/200' },
    { print:'300', handoff:'300', href:path + '/300' },
    { print:undefined, handoff:undefined, href:path + '/500' },
  ]);
});

it('marca «Nuevo» también en la lista médica, sea cual sea su tamaño, y el pequeño o sin tamaño explícito en Gestión de cuidados', () => {
  Function(readExtensionAsset('listas/hhr-worklist-print-column.js'))();
  const jsx = (type, props, key) => ({ type, props, key });
  const Chip = () => null;
  const marked = (route, size) => {
    const row = jsx('tr', { children: [
      jsx('td', { children: ['AMQI', jsx('br', {}), 'R1'] }),
      jsx('td', { children: jsx('div', { children: [jsx('a', { href: route + '/7', children: jsx('span', { children: [
        jsx('span', { administrativeSexId: 1 }), jsx('strong', { fontWeight: 'bold', children: 'Paciente sintético' }),
        jsx(Chip, { label: 'Nuevo', size }),
      ] }) })] }) }),
      jsx('td', { children: 'GES' }),
    ] }, 7);
    const adapted = globalThis.HhrWorklistPrintColumn.adapt(jsx, {
      children: [row], listLenght: 1, columns: ['location', 'patient', 'ges'].map(id => ({ id })),
    }, route);
    // The care list wraps the link with its tools: look the name row up wherever the adapter leaves it.
    const find = node => Array.isArray(node) ? node.map(find).find(Boolean) :
      !node?.props ? undefined : Object.hasOwn(node.props, 'data-hhr-patient-name-row') ? node : find(node.props.children);
    const nameRow = find(adapted.children[0].props.children[1]);
    expect(nameRow.props['data-hhr-patient-name-row']).toBe('');
    return Object.hasOwn(nameRow.props.children.at(-1).props, 'data-hhr-new-patient-chip');
  };
  expect(['small', undefined, 'medium'].map(size => marked('/dashboard/encounter-list', size))).toEqual([true, true, true]);
  expect(['small', undefined, 'medium'].map(size => marked(path, size))).toEqual([true, true, false]);
});

it('ordena una lista con Estadía por cama, como siempre, o por días de estadía al pulsar su encabezado, y lo recuerda', async () => {
  const kept = new Map();
  vi.stubGlobal('localStorage', { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) });
  Function(readExtensionAsset('listas/hhr-worklist-print-column.js'))();
  const { adapt, sortedTable, order } = globalThis.HhrWorklistPrintColumn;
  const jsx = runtime.jsx;
  const row = (id, bed, stay) => jsx('tr', { children: [
    jsx('td', { children: ['AMQI', jsx('br', {}), 'Sala', jsx('br', {}), bed] }),
    jsx('td', { children: jsx('a', { href: '/dashboard/encounter-list/' + id, children: 'Paciente ' + id }) }),
    jsx('td', { children: 'GES' }),
    jsx('td', { children: [stay, jsx('br', {}), '01-11-2026'] }),
  ] }, id);
  const props = adapt(jsx, { listLenght: 3, columns: ['location', 'patient', 'ges', 'stay'].map(id => ({ id, label: id === 'stay' ? 'Estadía' : id })),
    children: [row('1', 'R1', '3 días'), row('2', 'Neo1', '12 días'), row('3', 'H3C1', '5 horas')] }, '/dashboard/encounter-list');
  function Table({ columns, children }) {
    return createElement('table', null, createElement('thead', null, createElement('tr', null, columns.map(column => createElement('th', { key: column.id }, column.label)))),
      createElement('tbody', null, children));
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(jsx(sortedTable(React, jsx), { type: Table, props })));
  const names = () => [...host.querySelectorAll('tbody a')].map(link => link.textContent);
  expect(names()).toEqual(['Paciente 1', 'Paciente 2', 'Paciente 3']);
  expect(host.querySelector('[data-hhr-sort="bed"]').getAttribute('aria-pressed')).toBe('true');
  await act(async () => host.querySelector('[data-hhr-sort="stay"]').click());
  expect(names()).toEqual(['Paciente 2', 'Paciente 1', 'Paciente 3']);
  expect(host.querySelectorAll('[data-hhr-sector-start]')).toHaveLength(0);
  expect([order.get(), localStorage.getItem('hhr-worklist-order-v1')]).toEqual(['stay', 'stay']);
  await act(async () => host.querySelector('[data-hhr-sort="bed"]').click());
  expect(names()).toEqual(['Paciente 1', 'Paciente 2', 'Paciente 3']);
  expect(host.querySelectorAll('[data-hhr-sector-start]')).toHaveLength(2);
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('no lanza TypeError cuando la lista médica con Estadía renderiza cargando o sin arreglo de filas', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const kept = new Map();
  vi.stubGlobal('localStorage', { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) });
  history.replaceState(null, '', '/dashboard/encounter-list');
  for (const file of ['contratos/eloisa-map.js', 'listas/hhr-worklist-print-column.js', 'listas/hhr-continuous-worklist-main.js']) {
    Function(readExtensionAsset(file))();
  }
  const { sortedTable, sectorRows, byStay, orderRows, order } = globalThis.HhrWorklistPrintColumn;
  const jsx = runtime.jsx;

  expect(sectorRows(jsx, undefined)).toBeUndefined();
  expect(byStay(undefined)).toBeUndefined();
  expect(orderRows(undefined)).toBeUndefined();

  const columns = ['location', 'patient', 'ges', 'Origen', 'stay'].map(id => ({ id, label: id === 'stay' ? 'Estadía' : id }));
  const Table = ({ columns: cols, children, isLoading }) => createElement(
    'table',
    { 'data-loading': isLoading ? '1' : '0' },
    createElement('thead', null, createElement('tr', null, cols.map(column => createElement('th', { key: column.id }, column.label)))),
    createElement('tbody', null, children ?? createElement('tr', { 'data-empty': '1' }, createElement('td', null, 'Cargando'))),
  );

  // Direct HhrSortedTable invocation with undefined children must not crash in either sort mode.
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  for (const mode of ['bed', 'stay']) {
    await act(async () => {
      order.set(mode);
      root.render(jsx(sortedTable(React, jsx), { type: Table, props: { columns, isLoading: true } }));
    });
    expect(host.querySelector('tbody [data-empty="1"]')).not.toBeNull();
  }

  // End-to-end through hhr-continuous-worklist-main.js on /dashboard/encounter-list:
  // loading table (children: undefined) -> populated rows -> sort toggle works cleanly.
  const mocks = { 12115: React, 95155: runtime };
  const req = id => mocks[id];
  req.m = {};
  self.webpackChunk_N_E.at(-1)[2](req);
  let setLoadingState;
  req.m[25587] = (_module, exports, local) => {
    const localJsx = local(95155);
    exports.default = function MedicalWorklist() {
      const [loading, setLoading] = useState(true);
      setLoadingState = setLoading;
      if (loading) {
        return localJsx.jsx(Table, { columns, isLoading: true });
      }
      const makeRow = (id, bed, stay) => jsx('tr', { children: [
        jsx('td', { children: ['AMQI', jsx('br', {}), 'Sala', jsx('br', {}), bed] }),
        jsx('td', { children: jsx('a', { href: '/dashboard/encounter-list/' + id, children: 'Paciente ' + id }) }),
        jsx('td', { children: 'GES' }),
        jsx('td', { children: 'Servicio de prueba' }),
        jsx('td', { children: [stay, jsx('br', {}), '01-11-2026'] }),
      ] }, id);
      return localJsx.jsx(Table, {
        columns,
        listLenght: 2,
        children: [makeRow('10', 'R1', '2 días'), makeRow('11', 'H2C1', '9 días')],
      });
    };
  };
  const mod = { exports: {} };
  req.m[25587](mod, mod.exports, req);
  order.set('bed');
  await act(async () => root.render(createElement(mod.exports.default)));
  // La lista médica comparte el mismo estado compacto de carga que Gestión de cuidados (DEC-070):
  // sin skeletons nativos (isLoading: false), con columnas ya adaptadas (Imprimir, sin GES) y 5 filas calmas.
  const sharedLoading = host.querySelector('[data-hhr-worklist-loading]');
  expect(sharedLoading).not.toBeNull();
  expect(sharedLoading.classList.contains('hhr-worklist-loading')).toBe(true);
  expect(sharedLoading.classList.contains('hhr-care-loading')).toBe(true);
  expect(host.querySelector('table')?.getAttribute('data-loading')).toBe('0');
  expect([...host.querySelectorAll('thead th')].map(th => th.textContent)).toEqual(['location', 'patient', 'Imprimir', 'Fecha ingreso']);
  expect(host.querySelectorAll('tbody tr')).toHaveLength(5);
  expect(host.querySelectorAll('.hhr-worklist-placeholder.hhr-care-placeholder').length).toBe(20);
  expect(host.querySelector('[data-hhr-sort]')).toBeNull();

  await act(async () => setLoadingState(false));
  expect(host.querySelector('[data-hhr-worklist-loading]')).toBeNull();
  expect(host.querySelector('table')?.getAttribute('data-loading')).toBe('0');
  expect([...host.querySelectorAll('tbody a')].map(link => link.textContent)).toEqual(['Paciente 10', 'Paciente 11']);
  await act(async () => host.querySelector('[data-hhr-sort="stay"]').click());
  expect([...host.querySelectorAll('tbody a')].map(link => link.textContent)).toEqual(['Paciente 11', 'Paciente 10']);

  // Una tabla no perteneciente a la lista (sin location/patient) mantiene su carga nativa sin alteraciones.
  const { loadingTable } = globalThis.HhrWorklistPrintColumn;
  expect(loadingTable(jsx, Table, [{ id: 'other', label: 'Otro' }])).toBeNull();
  // Interconsultas (sin GES, con referralReason) también comparten exactamente el mismo estado compacto.
  const referralCols = ['location', 'patient', 'referralReason', 'actions'].map(id => ({ id, label: id === 'actions' ? 'Acciones' : id }));
  const referralLoading = loadingTable(jsx, Table, referralCols, { label: 'Cargando interconsultas' });
  await act(async () => root.render(referralLoading));
  expect([...host.querySelectorAll('thead th')].map(th => th.textContent)).toEqual(['location', 'patient', 'Imprimir', 'referralReason', '']);

  // En Lista de trabajo Médico (Pacientes egresados de alta), «Alta médica» recibe el mismo
  // marcador compacto que en Gestión de cuidados, incluso sin size="small" ni con estilo en línea (DEC-074).
  const medicalDischargeCols = ['location', 'patient', 'ges', 'diagnosisAdmission', 'medicalDischargeDatetime', 'actions']
    .map(id => ({ id, label: id }));
  const medicalDischargeRow = jsx('tr', { children: [
    jsx('td', { children: ['AMQI', jsx('br', {}), 'H2C1'] }),
    jsx('td', { children: jsx('div', { className: 'MuiStack-root', children: [
      jsx('span', { children: [
        jsx('span', { administrativeSexId: 1, children: '♂' }),
        jsx('strong', { fontWeight: 'bold', children: 'Paciente Sintético Alta' }),
        jsx('span', {
          className: 'MuiChip-root', label: 'Alta médica',
          style: { backgroundColor: '#d85a2a', color: '#ffffff', borderRadius: '6px' },
          children: jsx('span', { className: 'MuiChip-label', children: 'Alta médica' }),
        }),
      ] }),
    ] }) }),
    jsx('td', { children: 'No GES' }),
    jsx('td', { children: 'Diagnóstico sintético' }),
    jsx('td', { children: '03/12/2026' }),
    jsx('td', { children: jsx('button', { encId: 4001, patId: 5001, children: '⋮' }) }),
  ] }, '4001');
  const adaptedMedicalDischarge = globalThis.HhrWorklistPrintColumn.adapt(
    jsx, { columns: medicalDischargeCols, listLenght: 1, children: [medicalDischargeRow] }, '/dashboard/encounter-list'
  );
  await act(async () => root.render(createElement('table', null, createElement('tbody', null, adaptedMedicalDischarge.children))));
  const medicalChip = host.querySelector('[data-hhr-discharge-chip]');
  expect(medicalChip?.textContent).toBe('Alta médica');
  expect(medicalChip?.style.backgroundColor).toBe('');
  expect(medicalChip?.style.color).toBe('');
});

it('salta lecturas de novedades en cola cuando la fila sale de pantalla antes de su turno', async () => {
  Function(readExtensionAsset('listas/hhr-nursing-novelty.js'))();
  const fetched = [];
  const gates = [];
  const read = globalThis.HhrNursingNovelty.createReader(episode => {
    fetched.push(episode);
    return new Promise(resolve => gates.push(() => resolve([])));
  });
  const visible = new Set(['101', '102', '103', '104']);
  const p1 = read('101', '2026-12-16T10:00:00Z', 'Dr. A', () => visible.has('101'));
  const p2 = read('102', '2026-12-16T10:00:00Z', 'Dr. A', () => visible.has('102'));
  const p3 = read('103', '2026-12-16T10:00:00Z', 'Dr. A', () => visible.has('103'));
  const p4 = read('104', '2026-12-16T10:00:00Z', 'Dr. A', () => visible.has('104'));
  await Promise.resolve();
  expect(fetched).toEqual(['101', '102']);
  // Las filas 103 y 104 salen del viewport antes de liberar los carriles -> nunca se piden al backend.
  visible.delete('103');
  visible.delete('104');
  while (gates.length) gates.shift()();
  await Promise.all([p1, p2, p3, p4]);
  expect(fetched).toEqual(['101', '102']);
});

it('reserva la barra de Escalas durante la carga en Gestión de cuidados para no desplazar la tabla al llegar filas', () => {
  history.replaceState(null, '', path);
  Function(readExtensionAsset('contratos/eloisa-map.js'))();
  Function(readExtensionAsset('listas/hhr-worklist-scales.js'))();
  const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}]);
  const read = vi.fn(async () => ({ status: 'empty' }));
  const scales = globalThis.HhrWorklistScales.create(read);
  try {
    document.body.innerHTML =
      '<section class="hhr-hospitalized-panel">' +
      '<div class="hhr-worklist-loading hhr-care-loading" data-hhr-worklist-loading=""><table><tbody><tr><td></td></tr></tbody></table></div>' +
      '</section>';
    scales.refresh();
    const tools = document.querySelector('.hhr-scale-tools');
    expect(tools).not.toBeNull();
    expect(tools.nextElementSibling?.hasAttribute('data-hhr-worklist-loading')).toBe(true);
    const btn = tools.querySelector('button');
    expect(btn.disabled).toBe(true);
    btn.onclick({ isTrusted: true });
    expect(read).not.toHaveBeenCalled();

    // Al llegar las filas reales, conserva el mismo nodo .hhr-scale-tools y habilita el botón sin desplazar la tabla.
    document.querySelector('[data-hhr-worklist-loading]').outerHTML =
      '<div class="hhr-care-results"><table><thead><tr><th>Imprimir</th></tr></thead>' +
      '<tbody><tr><td class="hhr-worklist-documents" data-hhr-worklist-episode="50"><a data-hhr-rongorongo-link="" href="/dashboard/encounter-list-nurse/50"></a></td></tr></tbody></table></div>';
    scales.refresh();
    expect(document.querySelector('.hhr-scale-tools')).toBe(tools);
    expect(tools.nextElementSibling?.className).toBe('hhr-care-results');
    expect(btn.disabled).toBe(false);
  } finally {
    rects.mockRestore();
    scales.dispose();
  }
});
