import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { verifyRoundReturn } from './smoke-worklist-return.mjs';
import { verifyEditShortcut } from './smoke-worklist-editor.mjs';
import { verifyWorklistOverlays } from './smoke-worklist-overlays.mjs';
import { nativeFichaFixture } from './smoke-native-ficha.mjs';

const routes = [
  { pathname: '/dashboard/encounter-list', module: 25587, other: 'Otra tabla', sections: [
    ['Pacientes sin médico', 'no asignados', 'encounterList', 'encounterApiTag', 'encounters-unassiged-list', 14],
    ['Mis pacientes', 'pacientes asignados', 'encounterList', 'encounterApiTag', 'encounters-my-assignees', 16],
    ['Mis pacientes de interconsulta', 'Interconsulta', 'encounterList', 'claims', {}, 11],
    ['Pacientes egresados de alta', 'pacientes con alta', 'encounterList', 'session', {}, 12],
  ] },
  { pathname: '/dashboard/encounter-list-nurse', module: 61188, other: 'Otra tabla', sections: [
    ['Ingresos', 'ingresos', 'incomeEncounterList', 'localClaims', {}, 11],
    ['Pacientes egresados', 'alta', 'recoveredEncounterList', 'tagName', 'nurse-encounters-recovered-list', 12],
    ['Pacientes con novedad', 'con novedad', 'noveltyEncounterList', 'tagName', 'noveltyEncounterListData', 24],
    ['Pacientes sin novedad', 'sin novedad', 'uneventfulEncounterList', 'tagName', 'nurse-encounters-uneventful-list', 13],
  ] },
];

function fixturePatientName(id, nursing, discharge) {
  const surname = nursing && id === 5 ? ' Apellido Compuesto Apellido de Ejemplo' : discharge && id === 2 ? ' Apellido Compuesto' : '';
  return 'Paciente sintético ' + id + surname;
}

// Mirrors the verified Eloísa contract: filter the input, slice ten, use the
// filtered count (independent of slice) for the heading and the MUI footer.
function startFixture(route, patientName) {
  const nativeJsx = (type, props, key) => typeof type === 'function' ? type(props) : ({ type, props, key });
  function renderElement(node, svg = false) {
    if (node == null || typeof node === 'boolean') return document.createTextNode('');
    if (typeof node !== 'object') return document.createTextNode(String(node));
    const { type, props } = node;
    const el = svg || type === 'svg' ? document.createElementNS('http://www.w3.org/2000/svg', type) : document.createElement(type);
    for (const [name, value] of Object.entries(props)) {
      if (name === 'children' || value == null || value === false) continue;
      el.setAttribute(name === 'className' ? 'class' : name, value);
    }
    for (const child of [props.children ?? []].flat()) el.append(renderElement(child, svg || type === 'svg'));
    return el;
  }
  const modules = {};
  function require(id) {
    if (id === 95155) return { jsx: nativeJsx };
    const module = { exports: {} };
    modules[id](module, module.exports, require);
    return module.exports;
  }
  require.m = modules;
  const queue = self.webpackChunk_N_E ||= [];
  const register = ([, factories, run]) => {
    Object.assign(modules, factories);
    run?.(require);
  };
  queue.forEach(register);
  queue.push = register;

  modules[route.module] = (module, exports, localRequire) => {
    const { jsx } = localRequire(95155);
    module.exports = (section, page, filter) => {
      const [, label, key, tag, value, count] = section;
      const rows = Array.from({ length: count }, (_, i) => ({ id: i + 1 }));
      const referral = label === 'Interconsulta';
      const discharge = label === 'pacientes con alta';
      const hasMedicalLink = !route.pathname.endsWith('-nurse') && !discharge;
      jsx(props => {
        const list = referral ? props[key][0].patientList : props[key];
        const query = document.getElementById('search-encounter-list').value.toLowerCase();
        const matches = list.filter(row => (!filter || row.id % 2 === 1) && ('paciente sintético ' + row.id).includes(query));
        const visible = matches.slice((page - 1) * 10, page * 10);
        document.querySelector('.heading').textContent = (referral ? 'Mis pacientes de interconsulta en Medicina' : 'Resultados de búsqueda ' + label) + ' (' + matches.length + ')';
        const body = document.querySelector('#worklist tbody');
        body.replaceChildren();
        const columns = [
          ['location', 'Ubicación'], ['patient', 'Paciente'], ...(referral ? [] : [['ges', 'GES']]),
          ['diagnosisAdmission', 'Diagnóstico'],
          ...(label === 'con novedad' ? [['lastNovelty', 'Última novedad']] : []),
          ...(discharge || referral ? [[discharge ? 'medicalDischargeDatetime' : 'referralReason', 'Detalle']] : []),
          ['assignment', 'Médico tratante'], ['actions', 'Acciones'],
        ].map(([id, label]) => ({ id, label }));
        const tr = (id) => {
          const encId = Number(sessionStorage.getItem('fixture-encounter-' + id)) || 2000 + id;
          const href = route.pathname + '/' + encId + (referral ? '/?referralGuid=demo' : '');
          const nursing = route.pathname.endsWith('-nurse');
          const chip = (label, small = true) => nativeJsx('span', {className:'MuiChip-root', ...(small ? {size:'small'} : {}), label,
            children:nativeJsx('span', {className:'MuiChip-label', children:label})});
          const nameParts = [
            nativeJsx('span', {administrativeSexId:1, 'aria-hidden':true, style:'width:20px;text-align:center', children:'♂'}),
            nativeJsx('strong', {className:'MuiTypography-root', fontWeight:'bold',
              children:patientName(id, nursing, discharge)}),
          ];
          if (discharge && (id === 2 || id === 5)) {
            for (const label of id === 5 ? ['Alta médica', 'Fallecimiento'] : ['Alta médica']) {
              nameParts.push(chip(label, false));
            }
          }
          const identifier = [
            ['RUN', '00.000.001-k'], ['RUN', '000000020'], ['Número de Identificación', '000000030'],
            ['RUN Materno/progenitor(a)', '000000040'], ['Pasaporte', '00000005-K'],
          ][id - 1] ?? ['Identificador', String(id)];
          const details = [
            nativeJsx('span', {children: nursing ? 'Nombre social: Nombre alternativo' : ['Nombre social: ', 'Nombre alternativo']}),
            nativeJsx('span', {children:'Género: Femenina'}),
            nativeJsx('span', {title:identifier[1], children:nativeJsx('span', {
              children:nursing ? identifier.join(': ') : [identifier[0], ' ', ': ' + identifier[1]],
            })}),
          ];
          const link = nativeJsx(discharge ? 'span' : 'a', {
            ...(discharge ? {} : {href}),
            children: nursing ? nameParts : nativeJsx('span', {className:'fixture-name-line', children:nameParts}),
            className: nursing ? 'fixture-name-line' : '',
          });
          const status = nursing && [2, 5].includes(id) ? [chip('Alta médica')] : [];
          const patient = nativeJsx('div', {className:'MuiStack-root', children:[link, ...status, ...details]});
          const nativeAction = hasMedicalLink ? nativeJsx('a', { LinkComponent: 'a', href, children: '>' })
            : nativeJsx('button', { ...(discharge ? {encId,patId:3000+id} : {}), children: 'Abrir ficha' });
          const location = ['AMQI', nativeJsx('br', {}), 'H1', nativeJsx('br', {}), sessionStorage.getItem('fixture-bed-' + encId) || (id > 8 ? 'H2C1' : 'H1C2')];
          const cells = [location, patient, ...(referral ? [] : ['No GES']), 'Diagnóstico (lateral) (Ingreso) (principal) (solicitud hospitalización)',
            ...(label === 'con novedad' ? ['Hace 1 hora por Profesional de prueba'] : []),
            ...(discharge || referral ? ['Detalle'] : []),
            nativeJsx('select', {'aria-label':'Asignación', children:['Sin asignación','Profesional de prueba'].map(text => nativeJsx('option',{children:text}))}),
            nativeAction].map((child, index) => nativeJsx('td', {className:discharge && index === 1 ? 'fixture-discharge-cell' : undefined, children:child}));
          return nativeJsx('tr', {children:cells}, id);
        };
        jsx(tableProps => {
          document.querySelector('#worklist thead tr').replaceChildren(...tableProps.columns.map(c => renderElement(nativeJsx('th',{children:c.label}))));
          body.replaceChildren(...tableProps.children.map(row => renderElement(row)));
        }, { columns, listLenght: matches.length, children: visible.map(row => tr(row.id)) });
        for (const [index, row] of [...body.rows].entries()) {
          const {id} = visible[index];
          if (route.pathname.endsWith('-nurse')) {
            const family = document.createElement('button');
            family.id = 'fade-button';
            family.setAttribute('aria-haspopup', 'true');
            family.innerHTML = '<svg><path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m-7 9h-2V5h2zm0 4h-2v-2h2z"/></svg>';
            row.lastElementChild.append(family);
            const crd = document.createElement('button');
            crd.textContent = 'CRD';
            row.lastElementChild.append(crd);
            crd.onclick = () => {
              const main = document.querySelector('main');
              const dialog = document.createElement('div');
              dialog.setAttribute('role', 'dialog');
              dialog.setAttribute('aria-modal', 'true');
              dialog.setAttribute('aria-label', 'CUDYR');
              const close = document.createElement('button');
              close.textContent = 'Cerrar';
              dialog.append(close);
              document.body.append(dialog);
              close.focus();
              main.setAttribute('aria-hidden', 'true');
              close.onclick = () => {
                dialog.remove();
                main.removeAttribute('aria-hidden');
                crd.focus();
              };
            };
          }
          const action = row.lastElementChild.querySelector('button');
          if (action) action.onclick = () => { document.querySelector('output').value = String(id); };
        }
      }, { [tag]: value, [key]: referral ? [{patientList:rows}] : rows });
    };
  };
  const renderList = require(route.module);
  const other = [route.other, 'otra lista', 'otherList', 'tagName', 'other', 24];
  const tabs = [...document.querySelectorAll('[role=tab]')];
  let current = other;
  let page = 1;
  const filter = document.getElementById('fixture-worklist-filter') || document.getElementById('select-nurse-station-list');
  const render = () => renderList(current, page, filter.value !== '');
  tabs.forEach((tab, index) => {
    tab.onclick = () => {
      current = index ? route.sections[index - 1] : other;
      page = 1;
      tabs.forEach(t => t.setAttribute('aria-selected', String(t === tab)));
      render();
    };
  });
  filter.onchange = render;
  document.getElementById('search-encounter-list').addEventListener('input', render);
  window.addEventListener('pageshow', event => { if (event.persisted) render(); });
  document.querySelector('[data-next]').onclick = () => { page = 2; render(); };
  render();
}

export const nativeWorklistFixture = pathname => {
  const route = routes.find(entry => entry.pathname === pathname);
  if (!route) return null;
  const nursing = pathname.endsWith('-nurse');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
    body { font:14px/1.5 system-ui,sans-serif; }
    header.MuiAppBar-root { height:56px; margin:-8px -8px 0; padding-inline:16px; display:flex; align-items:center; }
    main { margin:6px 16px 16px; display:flex; flex-direction:column; gap:32px; }
    #filters { height:70px; padding-block:16px; box-sizing:border-box; display:flex; align-items:center; }
    .fixture-search { display:flex; align-items:center; min-width:0; flex:1; }
    .fixture-search input, #filters select { width:100%; }
    .heading { margin:0; padding-block:16px; }
    .MuiTableContainer-root { overflow:auto; max-height:400px; }
    table { border-collapse:collapse; width:100%; min-width:550px; text-align:left; }
    td,th { padding:13px 16px; border-bottom:1px solid #ddd; }
    .fixture-name-line { display:flex; align-items:center; }
    .fixture-name-line > strong { margin-inline-start:8px; }
    .fixture-discharge-cell { width:150px; max-width:150px; }
    .fixture-discharge-cell .MuiChip-root { display:inline-flex; align-items:center; height:28px; white-space:nowrap; border-radius:6px; padding:0 10px; background:#d85a2a; color:#fff; font-size:13px; }
    .MuiStack-root { display:flex; flex-direction:column; }
    .MuiStack-root > * + * { margin-top:3px; }
  </style></head><body><header class="MuiAppBar-root">Eloísa</header><main class="MuiBox-root"><div role="tablist">
    ${[route.other, ...route.sections.map(s => s[0])].map((tab, i) => `<button role="tab" aria-selected="${i === 0}" aria-controls="worklist">${tab}</button>`).join('')}
  </div><div class="MuiPaper-root" id="filters">
  <label for="search-encounter-list">Nombre del Paciente / RUN</label>
  <div class="MuiInputBase-root fixture-search">
    <svg class="MuiSvgIcon-root" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2">
      <circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/>
    </svg>
    <input id="search-encounter-list" aria-label="Buscar paciente">
  </div>
  <div class="MuiFormControl-root">
    <label id="select-label-hcp" for="${nursing ? 'select-nurse-station-list' : 'fixture-worklist-filter'}">${nursing ? 'Estaciones de enfermería' : 'Servicio'}</label>
    <div class="MuiInputBase-root"><select id="${nursing ? 'select-nurse-station-list' : 'fixture-worklist-filter'}" role="combobox"
      aria-labelledby="${nursing ? 'select-label-nurse-station select-nurse-station-list' : 'select-label-hcp'}">
      <option value="">Todos</option><option value="1">Sector de prueba</option>
    </select></div>
  </div>
  <button id="long-button" aria-label="more">⎙</button><output></output></div>
  <div id="worklist" role="tabpanel"><p class="heading"></p><div><div class="MuiTableContainer-root"><table>
  <thead><tr><th>Ubicación</th><th>Paciente</th><th>Diagnóstico de ingreso</th><th>Médico tratante</th><th>Acciones</th></tr></thead>
  <tbody></tbody><tfoot><tr><td colspan="5"><nav class="MuiPagination-root"><button data-next>Página 2</button></nav></td></tr></tfoot>
  </table></div></div></div></main><script>(${startFixture.toString()})(${JSON.stringify(route)},${fixturePatientName.toString()});</script></body></html>`;
};

export const verifyNativeWorklists = async (context, origin, worker) => {
  const pdfSandbox = { Uint8Array, ArrayBuffer, DataView, TextEncoder, TextDecoder, console };
  pdfSandbox.self = pdfSandbox;
  pdfSandbox.globalThis = pdfSandbox;
  vm.runInNewContext(await readFile(path.resolve('extension/vendor/pdf-lib.min.js'), 'utf8'), pdfSandbox);
  const fixturePdf = await pdfSandbox.PDFLib.PDFDocument.create();
  fixturePdf.addPage();
  const fixturePdfBytes = Array.from(await fixturePdf.save());
  await worker.evaluate(async rawPdfBytes => {
    self.HhrExtensionRuntime.ensurePdf();
    const bytes = new Uint8Array(rawPdfBytes);
    self.__worklistOriginalFetch = self.fetch;
    self.__worklistReports = [];
    self.__worklistBirthsRequests = 0;
    self.__worklistHistoryRequests = 0;
    self.__worklistEventsRequests = 0;
    self.fetch = async (input, init) => {
      const url = new URL(input);
      if (url.hostname === 'es.wikipedia.org') {
        if (!/^\/api\/rest_v1\/feed\/onthisday\/(births|selected)\/\d{2}\/\d{2}$/.test(url.pathname) ||
            init?.credentials !== 'omit' || init?.referrerPolicy !== 'no-referrer' || init?.body) return Response.json({}, { status:400 });
        if (url.pathname.includes('/selected/')) {
          self.__worklistHistoryRequests++;
          return Response.json({ selected:[
            { year:1969, text:'Alcanza su meta el proyecto de prueba.', pages:[{ titles:{ normalized:'Proyecto de prueba' } }] },
          ] });
        }
        self.__worklistBirthsRequests++;
        return Response.json({births:[
          {year:1901, pages:[{titles:{ normalized:'Figura de prueba' }, description:'Descripción en español'}]},
          {year:2002, pages:[{titles:{ normalized:'Otra figura de prueba' }}]},
          {year:1920, pages:[{titles:{ normalized:'Tercera figura de prueba' }}]},
          {year:1940, pages:[{titles:{ normalized:'Cuarta figura de prueba' }}]},
        ]});
      }
      if (url.hostname === 'www.efemerides.cl') {
        const dateParts = new Intl.DateTimeFormat('es', {
          timeZone:'Pacific/Easter', year:'numeric', month:'long', day:'2-digit',
        }).formatToParts(new Date());
        const date = Object.fromEntries(dateParts.map(({type,value}) => [type,value]));
        if (url.pathname !== '/index.php' || !/^\d{1,2}$/.test(url.searchParams.get('mesConsulta')) ||
            init?.credentials !== 'omit' || init?.referrerPolicy !== 'no-referrer' || init?.body) return new Response('', {status:400});
        self.__worklistEventsRequests++;
        return new Response('<title>Efemérides de Chile - ' + date.month + ' ' + date.year + '</title>' +
          '<table><tr><td class="t2">' + date.day + ' ' + date.month + '</td><td><details>' +
          '<summary>Conmemoración de prueba</summary><p>Texto largo que no se replica.</p></details></td></tr></table>');
      }
      if (url.hostname === 'api.open-meteo.com') {
        if (init?.credentials !== 'omit' || init?.referrerPolicy !== 'no-referrer' || url.searchParams.get('forecast_hours') !== '73') return new Response('', { status: 400 });
        const hour = 1795226400;
        const sequence = callback => Array.from({ length: 73 }, (_, i) => callback(i));
        return Response.json({
          current: { time: hour + 600, temperature_2m: 20, weather_code: 1, wind_speed_10m: 30, is_day: 0 },
          hourly: { time: sequence(i => hour + i * 3600), temperature_2m: sequence(() => 20),
            precipitation_probability: sequence(() => 25), wind_gusts_10m: sequence(() => 39) },
        });
      }
      if (url.origin !== 'https://fichamedicoback.rayensalud.cl') return self.__worklistOriginalFetch(input, init);
      if (url.pathname.endsWith('/claim/getAllInApp')) return Response.json([{claim:'Acceso_Ficha_Clinica', moduleId:6}]);
      const patient = url.pathname.match(/\/patientHeaderData\/(\d+)\/false$/);
      if (['901001', '901002'].includes(patient?.[1])) return Response.json({
        patID:Number(patient[1]) + 1000, preferredIdentifierCode:patient[1] === '901001' ? '11111111-1' : '22222222-2',
        firstGivenName:'Paciente', firstFamilyName:'Sintético',
      });
      if (patient) return Response.json({patID: Number(patient[1]) + 1000});
      if (url.pathname.startsWith('/api/report/')) {
        self.__worklistReports.push([url.pathname.split('/').pop(), url.searchParams.get('enc_id'), url.searchParams.get('pat_id')]);
        return new Response(bytes, {headers:{'Content-Type':'application/pdf'}});
      }
      return new Response('', {status:404});
    };
  }, fixturePdfBytes);
  try {
    await verifyLists(context, origin, worker);
    await verifyRoundReturn(context, origin);
    await verifyTableConnection(context, origin, worker);
  } finally {
    await worker.evaluate(() => { self.fetch = self.__worklistOriginalFetch; delete self.__worklistOriginalFetch; });
  }
};

async function printAndCheck(context, worker, row, name, filename, encId) {
  const trigger = row.getByRole('button',{name:'Imprimir documentos'});
  await trigger.click();
  const button = row.getByRole('menuitem',{name});
  assert.equal(await row.getByRole('menuitem').count(),2);
  assert.equal(await trigger.getAttribute('aria-expanded'),'true');
  const tabs = context.pages().length;
  const dialog = button.page().getByRole('dialog', {name:'Documento para imprimir'});
  await button.click();
  assert.equal(await trigger.getAttribute('aria-expanded'),'false');
  await dialog.locator('iframe[src^="blob:"]').waitFor({timeout:15000});
  await dialog.locator('button:enabled').filter({hasText:'Imprimir'}).waitFor({timeout:15000});
  assert.equal(context.pages().length,tabs);
  assert.deepEqual(await worker.evaluate(() => self.__worklistReports.at(-1)), [filename, String(encId), String(encId + 1000)]);
  await dialog.getByRole('button',{name:'Cerrar'}).click();
  await dialog.waitFor({state:'detached'});
}

// DEC-164. The native select portals its options to body, outside the table and its font rules.
async function verifyAssignmentOptions(page) {
  const result = await page.evaluate(() => {
    const paper = document.createElement('div');
    paper.className = 'MuiPaper-root MuiPopover-paper MuiMenu-paper';
    paper.style.cssText = 'position:fixed;inset:8px auto auto 8px;width:216px';
    paper.innerHTML = '<style>.fixture-assignment .MuiTypography-body1{font:400 1rem/1.5 sans-serif;white-space:nowrap}</style>' +
      '<ul role="listbox" class="MuiMenu-list fixture-assignment">' +
      '<li role="option" class="MuiMenuItem-root">Sin asignación</li>' +
      '<li role="option" class="MuiMenuItem-root"><p class="MuiTypography-root MuiTypography-body1">Dra. A. Ejemplo</p></li>' +
      '<li role="option" class="MuiMenuItem-root Mui-selected" aria-selected="true">' +
      '<p class="MuiTypography-root MuiTypography-body1">Dr. Profesional de prueba con dos apellidos largos</p></li></ul>';
    document.body.append(paper);
    try {
      const reference = getComputedStyle(paper.querySelector('li'));
      return [...paper.querySelectorAll('p')].map(label => {
        const style = getComputedStyle(label);
        return style.fontSize === reference.fontSize && style.fontFamily === reference.fontFamily &&
          style.lineHeight === reference.lineHeight && style.fontWeight === getComputedStyle(label.parentElement).fontWeight &&
          label.scrollWidth <= label.clientWidth + 1 && label.scrollHeight <= label.clientHeight + 1;
      });
    } finally { paper.remove(); }
  });
  assert.deepEqual(result, [true,true], 'La asignación respeta la tipografía del menú, incluso al seleccionar un nombre largo');
}

async function verifyWorklistWidth(page) {
  for (const width of [1800, 390, 1100]) {
    await page.setViewportSize({ width, height: 450 });
    const bounds = await page.evaluate(() => {
      const rect = selector => {
        const { left, right, width, height, top, bottom } = document.querySelector(selector).getBoundingClientRect();
        return { left, right, width, height, top, bottom };
      };
      return { main: rect('main'), filters: rect('#filters'), tabs: rect('[role=tablist]'),
        operations: rect('#hhr-clinical-operations-bar'),
        panel: rect('#worklist'), table: rect('#worklist table'), tab: rect('[role=tab][aria-selected=true]'),
        search: rect('#search-encounter-list'), searchBox: rect('.fixture-search'), icon: rect('.fixture-search svg'),
        hint: document.querySelector('#search-encounter-list').placeholder,
        station: rect('#filters select'), stationBox: rect('#filters .MuiFormControl-root .MuiInputBase-root'), print: rect('#long-button') };
    });
    const left = bounds.panel.left - bounds.main.left;
    const right = bounds.main.right - bounds.panel.right;
    assert.ok(Math.abs(left - right) < 1, 'The worklist must stay centered');
    assert.ok(bounds.filters.top < bounds.panel.top && bounds.filters.right <= bounds.main.right + 1);
    assert.ok(bounds.operations.bottom <= bounds.panel.top + 1 && bounds.operations.right <= bounds.main.right + 1,
      `The HHR toolbar must stay above the patient panel at ${width}px`);
    assert.ok(bounds.operations.left >= bounds.filters.right || bounds.operations.top >= bounds.filters.bottom);
    assert.ok(bounds.search.width >= 44 && bounds.search.right <= bounds.station.left + 1 && bounds.station.right <= bounds.print.left + 1,
      `Filter controls overlap at ${width}px: ${JSON.stringify(bounds)}`);
    assert.equal(bounds.hint, 'Nombre o RUN');
    assert.equal(bounds.icon.width, 16);
    assert.ok(Math.abs(bounds.icon.top + bounds.icon.bottom - bounds.searchBox.top - bounds.searchBox.bottom) < 2);
    assert.ok(bounds.filters.width <= 278 && bounds.searchBox.width <= 138 && bounds.stationBox.width <= 95 && bounds.print.width <= 35);
    assert.deepEqual([bounds.tab, bounds.searchBox, bounds.stationBox, bounds.print].map(rect => Math.round(rect.height)),
      [28, 28, 28, 28], 'Tabs and filters use the same control height');
    if (width === 390) {
      assert.ok(bounds.filters.top >= bounds.tabs.bottom);
      const scrollable = await page.locator('.MuiTableContainer-root').evaluate(el => el.scrollWidth > el.clientWidth);
      assert.ok(scrollable, 'Small screens retain native horizontal scrolling');
    } else {
      assert.equal(bounds.table.width, bounds.panel.width);
    }
    if (width === 1800) {
      assert.ok(bounds.filters.left >= bounds.tabs.right && bounds.filters.top < bounds.tabs.bottom);
      assert.ok(left >= 70 && left <= 125, 'Wide worklists need moderate side margins');
      const doctor = page.locator('td[data-hhr-worklist-doctor]').first();
      assert.ok((await doctor.getByRole('combobox').boundingBox()).width <= 137, 'Compact assignment selector');
      const matchingSizes = await doctor.evaluate(cell => {
        const sample = cell.cloneNode(false);
        const activity = document.createElement('td');
        activity.className = 'hhr-worklist-activity';
        activity.textContent = 'Última atención 1 h';
        sample.innerHTML = '<div class="MuiSelect-select" role="combobox">Nombre breve</div>' +
          '<div class="MuiSelect-select" role="combobox"><p data-hhr-doctor-name="Nombre breve">Nombre de prueba</p></div>';
        cell.after(sample, activity);
        const name = sample.querySelector('p');
        const size = getComputedStyle(activity).fontSize;
        const ok = parseFloat(size) > 0 && getComputedStyle(sample.firstChild).fontSize === size &&
          getComputedStyle(name, '::after').fontSize === size && getComputedStyle(name).fontSize === '0px';
        sample.remove();
        activity.remove();
        return ok;
      });
      assert.ok(matchingSizes, 'El nombre del tratante y la abreviación de MUI usan la escala de Actividad');
    }
    else assert.ok(Math.abs(left) < 1, 'Narrow worklists need all the available width');
  }
}

async function verifyTableHeader(page, table) {
  const banner = page.locator('header.MuiAppBar-root');
  const panel = page.locator('#worklist');
  const header = table.locator('thead th').first();
  await banner.evaluate(element => {
    Object.assign(element.style, { position:'sticky', top:'0px', zIndex:'10' });
    element.append(document.createComment('Exercise the fixed native app bar'));
  });
  try {
    await table.locator('tbody tr').last().scrollIntoViewIfNeeded();
    const [afterPageScroll, bar] = await Promise.all([header.boundingBox(), banner.boundingBox()]);
    assert.ok(Math.abs(afterPageScroll.y - (bar.y + bar.height)) <= 1, 'Page scroll keeps the title below the fixed bar');
    await page.evaluate(() => window.scrollTo(0, 0));
    await panel.evaluate(element => {
      Object.assign(element.style, { overflow:'auto', maxHeight:'170px' });
      element.append(document.createComment('Exercise the native nested scrollport'));
    });
    const bounds = await table.evaluate(node => {
      const th = node.querySelector('thead th').getBoundingClientRect();
      const first = node.tBodies[0].rows[0].getBoundingClientRect();
      return { headerTop:th.top, headerBottom:th.bottom, firstRowTop:first.top };
    });
    assert.ok(bounds.headerBottom <= bounds.firstRowTop + 1,
      `The heading must precede the first patient in a nested scroller: ${JSON.stringify(bounds)}`);
    await panel.evaluate(element => { element.scrollTop = 85; });
    const [pinned, scrollport] = await Promise.all([header.boundingBox(), panel.boundingBox()]);
    assert.ok(Math.abs(pinned.y - scrollport.y) <= 1, 'Nested scroll keeps the title at the top of its own scrollport');
    await panel.evaluate(element => {
      element.scrollTop = 0;
      document.querySelector('header.MuiAppBar-root').style.position = 'fixed';
      element.append(document.createComment('Fixed banner outside the results scrollport'));
    });
    const offset = await table.evaluate(node => node.style.getPropertyValue('--hhr-worklist-sticky-top'));
    assert.equal(offset, '0px');
  } finally {
    await panel.evaluate(element => {
      element.scrollTop = 0;
      element.style.removeProperty('overflow');
      element.style.removeProperty('max-height');
      if (element.lastChild?.nodeType === Node.COMMENT_NODE) element.lastChild.remove();
    });
    await banner.evaluate(element => {
      element.removeAttribute('style');
      element.lastChild.remove();
    });
  }
}

async function verifyTableConnection(context, origin, worker) {
  const page = await context.newPage();
  const portalUrl = 'https://hhr-hospitalizados.app/conectar-entrega-turno';
  const mockPortal = route => route.fulfill({ contentType:'text/html', body:'<title>Conexión HHR sintética</title>' });
  const url = origin + '/dashboard/encounter-list-nurse?handoffConnectionFixture=1';
  await context.route(portalUrl, mockPortal);
  try {
    // The handoff is off until a nurse turns it on in Centro HHR · Ajustes (owner, 29-11-2026): here it is on.
    await worker.evaluate(() => {
      self.__worklistHandoffFixture = { batches:[], singles:0, rejectSecond:'UNAVAILABLE', writes:[], saved:{} };
      return chrome.storage.local.set({ 'hhr-nursing-handoff-enabled': true });
    });
    await page.route(url, route => route.fulfill({ contentType:'text/html', body:`<!doctype html>
      <meta charset="utf-8"><style>body{font:14px system-ui,sans-serif} th,td{padding:4px 8px;text-align:left}</style>
      <header class="MuiAppBar-root">Gestión de cuidados</header><main>
      <nav role="tablist"><button role="tab" aria-selected="true">Pacientes hospitalizados</button></nav>
      <div class="MuiPaper-root"><input id="search-encounter-list" type="search"></div>
      <section role="tabpanel" class="hhr-hospitalized-panel">
        <div class="hhr-handoff-toolbar"><button data-hhr-handoff-toggle aria-expanded="false">Entrega de turno</button></div>
        <table style="width:100%"><thead><tr><th>Paciente</th><th>Entrega de turno</th></tr></thead>
        <tbody>${['901001','901002'].map(id => `<tr><th>Paciente sintético</th>
          <td data-hhr-handoff-episode="${id}"><div data-hhr-handoff-inline="${id}" hidden></div></td></tr>`).join('')}</tbody></table>
      </section></main>` }));
    await page.goto(url);
    await page.waitForFunction(() => !!document.documentElement.dataset.hhrPrescriptionPrintScript);
    const toggle = page.getByRole('button', { name:'Entrega de turno' });
    await toggle.evaluate(button => button.addEventListener('click', () => {
      const wasExpanded = button.ariaExpanded === 'true';
      button.ariaExpanded = String(!wasExpanded);
      for (const host of document.querySelectorAll('[data-hhr-handoff-inline]')) host.hidden = wasExpanded;
    }));
    await worker.evaluate(async url => {
      const [tab] = await chrome.tabs.query({ url });
      await chrome.scripting.executeScript({ target:{ tabId:tab.id }, files:['entrega-enfermeria/nursing-handoff-dialog.js'] });
      await chrome.scripting.executeScript({ target:{ tabId:tab.id }, func:() => {
        const original = chrome.runtime.sendMessage.bind(chrome.runtime);
        self.__handoffOpens = 0;
        self.__handoffChecks = 0;
        chrome.runtime.sendMessage = async (...args) => {
          if (args[0]?.type === 'RAYEN_NURSING_HANDOFF_OPEN') self.__handoffOpens++;
          if (args[0]?.type === 'RAYEN_NURSING_HANDOFF_TABLE' && args[0].action === 'status') {
            self.__handoffChecks++;
            if (self.__handoffChecks === 1) await new Promise(resolve => { self.__finishHandoffCheck = resolve; });
          }
          return original(...args);
        };
      } });
    }, url);
    const released = () => worker.evaluate(async url => {
      const [tab] = await chrome.tabs.query({ url });
      const [state] = await chrome.scripting.executeScript({ target:{ tabId:tab.id },
        func:() => [self.__handoffOpens, self.__handoffChecks, Boolean(self.__finishHandoffCheck)] });
      return state.result;
    }, url);
    const release = () => worker.evaluate(async url => {
      const [tab] = await chrome.tabs.query({ url });
      await chrome.scripting.executeScript({ target:{ tabId:tab.id }, func:() => self.__finishHandoffCheck?.() });
    }, url);
    await toggle.click();
    await page.waitForFunction(() => Boolean(document.querySelector('[data-hhr-handoff-state="checking"], .hhr-handoff-connection:not([hidden])')));
    const before = await released();
    assert.deepEqual(before, [0, 1, true], 'Check access once, without opening an editor');
    assert.equal(await page.locator('[data-hhr-handoff-inline] > *').count(), 0);
    await release();
    const connect = page.getByRole('button', { name:'Registrar equipo', exact:true });
    await connect.waitFor();
    assert.equal(await connect.count(), 1);
    assert.equal(await page.locator('[data-hhr-handoff-inline] > *').count(), 0);
    assert.equal((await released())[0], 0);
    await toggle.click();
    await connect.waitFor({ state:'hidden' });
    await toggle.click();
    await connect.waitFor();
    assert.equal(await connect.count(), 1);
    assert.equal(await page.locator('[data-hhr-handoff-inline] > *').count(), 0);
    if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
      await page.locator('main').screenshot({ path:path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'Conexión HHR.png') });
    }
    const opened = context.waitForEvent('page');
    await connect.click();
    const portal = await opened;
    await portal.waitForURL(portalUrl + '#*');
    const closed = portal.waitForEvent('close');
    const registration = new URLSearchParams(new URL(portal.url()).hash.slice(1));
    assert.equal(registration.get('registerDevice'), '1', 'The public build uses durable registration');
    await portal.evaluate(() => {
      const requestId = new URLSearchParams(location.hash.slice(1)).get('requestId');
      window.postMessage({ type:'HHR_NURSING_HANDOFF_LINK_RESULT', requestId, registered:true }, location.origin);
    });
    await closed;
    await connect.waitFor({ state:'hidden' });
    for (const id of ['901001','901002']) {
      const editor = page.frameLocator(`[data-hhr-handoff-inline="${id}"] iframe`);
      const note = editor.getByLabel('Nota del turno');
      await note.waitFor();
      assert.equal(await note.inputValue(), 'Nota sintética en HHR');
    }
    const heights = await page.locator('tbody tr').evaluateAll(rows =>
      rows.map(row => row.getBoundingClientRect().height));
    assert.ok(heights.every(height => height <= 56), `Clean editor rows should fit within 56 px: ${heights}`);
    if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
      await page.locator('main').screenshot({ path:path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'Entrega de turno.png') });
    }
    const firstLoad = await worker.evaluate(() => self.__worklistHandoffFixture);
    assert.deepEqual(firstLoad.batches, [2], 'Both visible patients use one HHR lookup');
    assert.equal(firstLoad.singles, 0, 'No follow-up request is needed for initial notes');
    const editors = ['901001','901002'].map(id =>
      page.frameLocator(`[data-hhr-handoff-inline="${id}"] iframe`));
    assert.equal(await page.locator('.hhr-handoff-date').count(), 1);
    assert.equal(await editors[0].locator('#slot').isVisible(), false);
    assert.equal(await editors[0].locator('#save').isVisible(), false);
    const save = page.getByRole('button', { name:'Guardar cambios', exact:true });
    const first = editors[0].getByLabel('Nota del turno');
    const second = editors[1].getByLabel('Nota del turno');
    await first.fill('Primera entrega sintética');
    await second.fill('Segunda entrega sintética');
    await page.getByRole('tab', { name:'Día', exact:true }).click();
    assert.equal(await editors[0].getByLabel('Nota del otro turno').inputValue(), 'Nota sintética diurna');
    assert.equal(await save.isDisabled(), true);
    await page.getByRole('tab', { name:'Noche', exact:true }).click();
    assert.equal(await first.inputValue(), 'Primera entrega sintética');
    assert.equal(await second.inputValue(), 'Segunda entrega sintética');
    const times = page.locator('.hhr-handoff-timings');
    await times.locator('summary').click();
    assert.match(await times.innerText(), /Primera nota editable: [\d,]+ s/);
    // Release each real editor response separately to exercise intermediate progress.
    for (const editor of editors) await editor.locator('body').evaluate(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      const gate = Promise.withResolvers();
      window.releaseSaveReceipt = gate.resolve;
      chrome.runtime.sendMessage = async (...args) => {
        const result = await send(...args);
        if (args[0]?.action === 'save') await gate.promise;
        return result;
      };
    });
    await save.click();
    await page.getByText('0 de 2 confirmadas', { exact:true }).waitFor();
    await editors[0].locator('body').evaluate(() => window.releaseSaveReceipt());
    await page.getByText('1 de 2 confirmadas', { exact:true }).waitFor();
    await editors[1].locator('body').evaluate(() => window.releaseSaveReceipt());
    await page.getByText('1 entrega guardada · 1 por reintentar', { exact:true }).waitFor();
    assert.match(await times.innerText(), /1\/2 confirmadas.*Última confirmación:/);
    assert.equal(await second.inputValue(), 'Segunda entrega sintética');
    await first.fill('Borrador ajeno al reintento');
    await page.getByRole('button', {name:'Reintentar (1)', exact:true}).click();
    await page.getByText('1 entrega guardada', { exact:true }).waitFor();
    const persisted = await worker.evaluate(() => self.__worklistHandoffFixture);
    assert.deepEqual(persisted.saved, {
      '901001':'Primera entrega sintética', '901002':'Segunda entrega sintética',
    });
    assert.deepEqual(persisted.writes.slice().sort(), ['901001','901002','901002']);
    assert.equal(await first.inputValue(), 'Borrador ajeno al reintento');
    await first.fill('Primera entrega sintética');
    await worker.evaluate(() => { self.__worklistHandoffFixture.rejectSecond = 'ABORTED'; });
    await second.fill('Borrador en conflicto');
    await save.click();
    await page.getByText('0 entregas guardadas · 1 por revisar', { exact:true }).waitFor();
    await editors[1].locator('#remote').waitFor();
    await page.getByRole('button', {name:'Revisar (1)', exact:true}).click();
    await editors[1].locator('#remote:focus').waitFor();
    assert.equal(await second.inputValue(), 'Borrador en conflicto');
    assert.equal(await editors[1].locator('#remote').inputValue(), 'Actualización remota sintética');
    assert.equal((await page.locator('table').innerText()).includes('entrega sintética'), false,
      'Clinical notes stay inside extension-owned frames');
  } finally {
    await context.unroute(portalUrl, mockPortal);
    await page.close();
    await worker.evaluate(() => {
      delete self.__worklistHandoffFixture;
      return Promise.all([chrome.storage.session.remove('hhr-nursing-handoff-connecting'), chrome.storage.local.remove('hhr-nursing-handoff-enabled')]);
    });
  }
  console.log('[entrega] 0 editores antes de validar el acceso, 1 aviso tras reinyección y 2 pacientes en una lectura inicial, guardado parcial y reintento del pendiente');
}

async function verifyToolbarReload(page, url) {
  await page.addInitScript(() => {
    if (!new URL(location.href).searchParams.has('toolbarReloadFixture')) return;
    const frames = [];
    self.toolbarFrames = frames;
    addEventListener('DOMContentLoaded', () => {
      const filters = document.getElementById('filters');
      const placeholder = document.createComment('Delayed Rayen controls');
      filters.replaceWith(placeholder);
      self.mountToolbarFilters = () => placeholder.replaceWith(filters);
    }, { once:true });
    const record = () => {
      const bar = document.getElementById('hhr-clinical-operations-bar');
      if (bar?.getClientRects().length && getComputedStyle(bar).visibility === 'visible' && Number(getComputedStyle(bar).opacity)) {
        const { x, y } = bar.getBoundingClientRect();
        frames.push({ x, y, docked: bar.parentElement.hasAttribute('data-hhr-worklist-layout') });
      }
      if (frames.length < 120) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  await page.goto(url + '?toolbarReloadFixture=1');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.hhrPrescriptionPrintState === 'operations-ready');
  await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    self.mountToolbarFilters();
  });
  await page.waitForFunction(() => self.toolbarFrames.some(frame => frame.docked));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const frames = await page.evaluate(() => self.toolbarFrames);
  assert.ok(frames.length >= 2, 'Capture the first visible frames and the final toolbar position');
  const last = frames.at(-1);
  assert.ok(frames.every(({ x, y, docked }) => docked && Math.abs(x - last.x) < 1 && Math.abs(y - last.y) < 1),
    `The bar must be docked and at its final position from the first visible frame: ${JSON.stringify(frames.slice(0, 6))}`);
}

const verifyLists = async (context, origin, worker) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  for (const route of routes) {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1100, height: 450 });
      await verifyToolbarReload(page, origin + route.pathname);
      await page.goto(origin + route.pathname);
      await page.waitForFunction(() => document.documentElement.dataset.hhrPrescriptionPrintState === 'operations-ready');
      if (!route.pathname.endsWith('-nurse')) {
        await page.setViewportSize({ width: 1100, height: 660 });
        await page.evaluate(() => {
          const drawer = document.createElement('nav');
          drawer.className = 'MuiDrawer-paper MuiDrawer-paperAnchorLeft';
          drawer.id = 'fixture-drawer-tools';
          drawer.tabIndex = -1;
          drawer.style.cssText = 'position:fixed; inset:0 auto 0 0; z-index:1300; width:216px; background:white;';
          const demoLogo = '<svg xmlns="http://www.w3.org/2000/svg" width="135" height="42"><text x="4" y="27" fill="#19695f" font-family="sans-serif" font-size="21">Eloísa demo</text></svg>';
          drawer.innerHTML = '<header style="width:188px;max-width:188px;overflow:hidden;border-bottom:2px solid #bbcfc8"><a href="#home" style="width:165px">' +
            '<img alt="Rayen Eloísa" width="135" height="42" src="data:image/svg+xml,' + encodeURIComponent(demoLogo) + '"></a><span hidden></span></header><hr style="width:188px;margin:0;border:1px solid #bbcfc8">' +
            '<ul>' + ['Lista de trabajo médico', 'Gestión de cuidados', 'Ejecución plan de cuidados', 'Informes']
              .map(label => '<li style="padding-inline:15px"><button type="button" style="padding-inline:16px"><span>' +
                label + '</span></button></li>').join('') + '</ul>' +
            '<footer style="border-top:1px solid #ddd"><hr><p>20-11-2026, 21:35:27</p><p>Versión: 26.4.7</p></footer>';
          document.body.append(drawer);
          const keepFocus = event => { if (!drawer.contains(event.target)) drawer.focus(); };
          document.addEventListener('focusin', keepFocus);
          drawer.releaseFocus = () => document.removeEventListener('focusin', keepFocus);
        });
        const drawer = page.locator('#fixture-drawer-tools');
        await drawer.locator('[data-hhr-drawer-tools]').waitFor();
        assert.equal(await drawer.locator('time').count(), 0);
        assert.equal(await drawer.getByText('20-11-2026, 21:35:27', { exact:true }).isVisible(), false);
        assert.equal(await drawer.getByText('Versión: 26.4.7', { exact: true }).isVisible(), false);
        assert.equal(await drawer.getByRole('button', { name: 'Información de versiones' }).count(), 0);
        await drawer.getByText('48–72 h', { exact: true }).waitFor();
        assert.equal(await drawer.getByText('Lluvia 25%', { exact: true }).count(), 3);
        const cloud = drawer.locator('[data-night] .hhr-sky-cloud');
        assert.equal(await cloud.evaluate(node => getComputedStyle(node).animationName), 'hhr-sky-drift');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await cloud.evaluate(node => getComputedStyle(node).animationName), 'none');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const logo = drawer.locator('img[data-hhr-drawer-logo]');
        assert.ok((await logo.boundingBox()).width >= 100);
        const [brandBox, menuBox, reportsBox, bedsBox, weatherBox] = await Promise.all(
          ['[data-hhr-drawer-brand]', '[data-hhr-menu-icon="worklist"]', '[data-hhr-menu-icon="reports"]',
            '[data-hhr-bed-link]', '[data-hhr-drawer-weather]']
            .map(selector => drawer.locator(selector).boundingBox()));
        assert.ok(menuBox.y >= brandBox.y + brandBox.height && bedsBox.y >= reportsBox.y + reportsBox.height);
        assert.ok(Math.abs(reportsBox.x - bedsBox.x) <= 1 && Math.abs(reportsBox.height - bedsBox.height) <= 1);
        const alignments = await drawer.locator('[data-hhr-menu-icon="reports"],[data-hhr-menu-icon="beds"]').evaluateAll(items =>
          items.map(item => {
            const label = document.createRange();
            label.selectNodeContents(item);
            return [label.getBoundingClientRect().x, getComputedStyle(item).paddingInlineStart,
              getComputedStyle(item, '::before').width];
          }));
        assert.deepEqual(alignments[0], alignments[1], 'Beds matches the text and icon in the native menu');
        const drawerBox = await drawer.boundingBox();
        const image = await drawer.screenshot();
        const colors = await drawer.evaluate(async (node, png) => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + png;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          const panel = node.getBoundingClientRect();
          const brand = node.querySelector('[data-hhr-drawer-brand]').getBoundingClientRect();
          const y = Math.round(brand.bottom - panel.top);
          const pixel = (x, row) => [...ctx.getImageData(x, row, 1, 1).data];
          return [4, canvas.width - 4].map(x => [y - 3, y - 2, y - 1, y].map(row => pixel(x, row)));
        }, image.toString('base64'));
        const rule = [[242, 246, 244, 255], [225, 233, 230, 255], [225, 233, 230, 255], [255, 255, 255, 255]];
        assert.deepEqual(colors, [rule, rule], 'The drawer paints one rule of equal thickness on both sides');
        const footer = drawer.locator('footer');
        assert.equal(await footer.isVisible(), false);
        await footer.evaluate(node => {
          const button = document.createElement('button');
          button.setAttribute('aria-label', 'Control nativo');
          const version = document.createElement('span');
          version.textContent = 'Versión: 26.4.8';
          button.append(version);
          node.append(button);
        });
        const nativeControl = footer.getByRole('button', { name:'Control nativo' });
        await nativeControl.waitFor();
        assert.equal(await nativeControl.getByText('Versión: 26.4.8', { exact:true }).isVisible(), true);
        assert.equal(await drawer.getByText('Versión: 26.4.7', { exact:true }).isVisible(), false);
        await nativeControl.evaluate(node => node.remove());
        await footer.waitFor({ state:'hidden' });
        assert.equal(await drawer.locator('[data-hhr-drawer-tools]').evaluate(node => getComputedStyle(node).borderTopWidth), '0px');

        assert.ok(Math.abs(drawerBox.y + drawerBox.height - weatherBox.y - weatherBox.height - 10) <= 1);
        assert.ok(await drawer.locator('[data-hhr-drawer-brand]').evaluate(node => {
          const mascot = getComputedStyle(node, '::after');
          return parseFloat(mascot.height) >= 40 && mascot.backgroundImage.startsWith('url("data:image/png;base64,');
        }));
        const source = drawer.getByRole('link', { name: 'Abrir Open-Meteo' });
        assert.equal(await source.getAttribute('href'), 'https://open-meteo.com/');
        assert.equal(await source.textContent(), '↗');
        assert.equal((await source.boundingBox()).width, 24);
        assert.equal(await source.evaluate(link => link.closest('.hhr-weather-place').querySelector('strong').textContent), 'Rapa Nui');
        const navigation = drawer.locator('[data-hhr-menu-icon="worklist"]');
        assert.equal(await navigation.evaluate(node => getComputedStyle(node, '::before').width), '16px');
        if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
          await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
          await drawer.screenshot({ path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'Menú de Eloísa.png') });
        }
        const today = drawer.getByRole('button', { name: 'Un día como hoy' });
        const existingTabs = context.pages().length;
        await today.click();
        const births = drawer.getByRole('dialog', { name: 'Un día como hoy' });
        await births.getByText('Figura de prueba', { exact:true }).waitFor();
        await births.getByText('1901', { exact:true }).waitFor();
        await births.getByText('Conmemoración de prueba', { exact:true }).waitFor();
        assert.equal(await births.getByText('Texto largo que no se replica.').count(), 0);
        assert.match(await births.getByRole('link', { name: /Efemerides\.cl/ }).getAttribute('href'),
          /^https:\/\/www\.efemerides\.cl\/index\.php\?mesConsulta=\d{1,2}$/);
        const wiki = births.getByRole('link', { name: 'Abrir nacimientos en Wikipedia' });
        assert.match(await wiki.getAttribute('href'), /^https:\/\/es\.wikipedia\.org\/wiki\/.+#Nacimientos$/);
        assert.equal(await wiki.textContent(), '↗');
        assert.equal(await births.getByRole('link', { name:'Abrir calendario en Efemerides.cl' }).textContent(), '↗');
        const biography = births.getByRole('link', { name:'Figura de prueba', exact:true });
        assert.equal(await biography.getAttribute('href'), 'https://es.wikipedia.org/wiki/Figura_de_prueba');
        assert.equal(await biography.getAttribute('target'), '_blank');
        const history = births.getByRole('link', { name:'Alcanza su meta el proyecto de prueba.' });
        assert.equal(await history.getAttribute('href'), 'https://es.wikipedia.org/wiki/Proyecto_de_prueba');
        assert.match(await births.getByRole('link', { name:'Abrir acontecimientos en Wikipedia' }).getAttribute('href'),
          /#Acontecimientos$/);
        const additional = births.getByRole('link', { name:'Cuarta figura de prueba' });
        assert.equal(await additional.isVisible(), false);
        if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
          await births.screenshot({ path:path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'Un día como hoy.png') });
        }
        await births.getByText('Más nacimientos (1)', { exact:true }).click();
        await additional.waitFor();
        assert.equal(context.pages().length, existingTabs);
        await births.getByRole('button', {name:'Cerrar', exact:true}).click();
        await births.waitFor({state:'detached'});
        assert.equal(await today.evaluate(button => button === document.activeElement), true);
        await today.press('Enter');
        await births.getByText('Figura de prueba', {exact:true}).waitFor();
        await page.keyboard.press('Escape');
        await births.waitFor({state:'detached'});
        assert.deepEqual(await worker.evaluate(() => [self.__worklistBirthsRequests, self.__worklistEventsRequests,
          self.__worklistHistoryRequests]), [1,1,1]);
        const favorites = drawer.getByRole('navigation', { name: 'Favoritos' });
        await favorites.waitFor();
        assert.equal(await favorites.getByRole('textbox').count(), 0);
        assert.equal(await favorites.getByRole('button').count(), 0);
        assert.deepEqual(await favorites.getByRole('link').allTextContents(), ['SysLab', 'MMRAD', 'Gmail']);
        assert.equal(await drawer.locator('dialog[open]').count(), 0);
        for (const [name, href] of [
          ['SysLab', 'http://10.4.69.90/syslab/'],
          ['MMRAD', 'https://ris.mmrad.cl/web/guest'],
          ['Gmail', 'https://mail.google.com/'],
        ]) {
          const shortcut = favorites.getByRole('link', { name, exact: true });
          assert.ok(await shortcut.locator('img').evaluate(async img => {
            await img.decode();
            return img.naturalWidth === 32 && img.src.startsWith('chrome-extension:');
          }));
          assert.equal(await shortcut.getAttribute('href'), href);
          const serveShortcut = route => route.fulfill({ contentType: 'text/html', body: '<title>' + name + '</title>' });
          await context.route(href, serveShortcut);
          try {
            const [tab] = await Promise.all([context.waitForEvent('page'), shortcut.press('Enter')]);
            try {
              await tab.waitForURL(href);
              assert.equal(await tab.title(), name);
              assert.equal(await tab.evaluate(() => !!window.opener || !!document.referrer), false);
            } finally { await tab.close(); }
          } finally { await context.unroute(href, serveShortcut); }
        }
        if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
          await drawer.screenshot({ path:path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, 'Favoritos.png') });
        }
        await page.setViewportSize({ width:390, height:450 });
        const lastShortcut = favorites.getByRole('link', { name: 'Gmail' });
        await lastShortcut.focus();
        assert.equal(await lastShortcut.evaluate(link => document.activeElement === link), true);
        await drawer.evaluate(async element => {
          element.remove();
          await new Promise(resolve => requestAnimationFrame(resolve));
          document.body.append(element);
        });
        await favorites.waitFor();
        assert.equal(await favorites.count(), 1);
        assert.equal(await drawer.locator('[data-hhr-drawer-weather]').count(), 1);
        await drawer.evaluate(element => { element.releaseFocus(); element.remove(); });
        await page.setViewportSize({ width:1100, height:450 });
      }
      const table = page.locator('#worklist table');
      const rows = table.locator('tbody tr');
      const pager = page.locator('[data-next]');
      const nativeHeight = await rows.first().evaluate(tr => tr.offsetHeight);
      assert.equal(await rows.count(), 10);
      await pager.click();
      assert.match(await rows.first().innerText(), /Paciente sintético 11\b/);

      for (const [name, , , , , total] of route.sections) {
        await page.getByRole('tab', { name, exact: true }).click();
        await page.locator('table[data-hhr-complete-worklist]').waitFor();
        await verifyWorklistWidth(page);
        assert.equal(await page.locator('[data-hhr-bed-index]').count(), 0);
        if (name === route.sections[0][0]) {
          await verifyAssignmentOptions(page);
          await verifyTableHeader(page, table);
        }
        const first = rows.first();
        if (name === 'Pacientes egresados de alta') {
          for (const [index, expectedLabels] of [[1, ['Alta médica']], [4, ['Alta médica', 'Fallecimiento']]]) {
            const row = rows.nth(index);
            const layout = await row.locator('td:nth-child(2)').evaluate(td => {
              const name = td.querySelector('strong').firstChild;
              const clippedWords = [...name.textContent.matchAll(/\S+/g)].filter(match => {
                const range = new Range();
                range.setStart(name, match.index);
                range.setEnd(name, match.index + match[0].length);
                return range.getClientRects().length !== 1;
              }).map(match => match[0]);
              const bounds = td.getBoundingClientRect();
              const chips = [...td.querySelectorAll('.MuiChip-root')];
              const dischargeChip = td.querySelector('[data-hhr-discharge-chip]');
              const tagLook = dischargeChip && getComputedStyle(dischargeChip);
              const tagBox = dischargeChip?.getBoundingClientRect();
              return { clippedWords, labels:chips.map(chip => chip.textContent),
                dischargeTag: dischargeChip && [Math.round(tagBox.height), tagLook.fontSize, tagLook.fontWeight,
                  tagLook.borderTopLeftRadius, tagLook.backgroundColor, tagLook.color, tagLook.borderTopColor],
                inside:chips.every(chip => {
                  const rect = chip.getBoundingClientRect();
                  return rect.width > 0 && rect.left >= bounds.left && rect.right <= bounds.right + 1;
                }) };
            });
            assert.deepEqual(layout.clippedWords, [], 'Discharge status chips must leave room for every word of the name');
            assert.deepEqual(layout.labels, expectedLabels);
            assert.deepEqual(layout.dischargeTag,
              [18, '11px', '600', '4px', 'rgb(232, 243, 238)', 'rgb(34, 90, 69)', 'rgb(185, 214, 200)'],
              'Lista de trabajo Médico usa la misma etiqueta compacta «Alta médica» (DEC-074): ' + JSON.stringify(layout.dischargeTag));
            assert.ok(layout.inside, 'All discharge statuses must remain inside the patient cell');
          }
        }
        assert.equal(await first.locator('td').first().innerText(), 'AMQI\nH1C2');
        assert.equal(await first.getByText('Diagnóstico (lateral)', {exact:true}).count(), 1);
        assert.equal(await rows.getByText(/^Género:/).count(), 0);
        assert.equal(await rows.nth(2).getByText('000000030', { exact: true }).count(), 1);
        assert.equal(await rows.nth(2).locator('[data-hhr-copy-run]').count(), 0);
        assert.equal(await rows.nth(3).locator('[data-hhr-copy-run]').count(), 0);
        const run = first.getByRole('button', { name: 'Copiar RUN 00000001-K' });
        assert.equal(await run.count(), 1, 'The displayed RUN must be a single copy button');
        assert.equal(await run.textContent(), '00000001-K');
        assert.equal(await run.evaluate(node => node.closest('a')), null);
        const alignment = await first.evaluate(row => {
          const name = row.querySelector('td:nth-child(2) strong').getBoundingClientRect();
          const run = row.querySelector('button[data-hhr-copy-run]').getBoundingClientRect();
          return { left:run.left - name.left, top:run.top - name.bottom };
        });
        assert.ok(Math.abs(alignment.left) <= 1 && alignment.top >= -1,
          `${name}: RUN must start directly below the patient name (${JSON.stringify(alignment)})`);
        assert.equal(await rows.getByText(/^Nombre social:/).count(), 0);
        assert.equal(await table.getByRole('columnheader', { name:'Acciones' }).count(), 0);
        assert.equal(await rows.nth(4).getByText(/Pasaporte.*00000005-K/).count(), 1);
        assert.equal(await rows.nth(4).locator('[data-hhr-copy-run]').count(), 0);
        for (const row of [rows.nth(2), rows.nth(4)]) {
          const offset = await row.evaluate(tr => {
            const name = tr.querySelector('[data-hhr-patient-name-row] strong').getBoundingClientRect();
            const identifier = tr.querySelector('[data-hhr-patient-identifier]').getBoundingClientRect();
            return identifier.left - name.left;
          });
          assert.ok(Math.abs(offset) <= 1, 'Passport and alternative ID use the name indent');
        }
        if (name === route.sections[0][0]) {
          if (route.pathname.endsWith('-nurse')) {
            const aligned = await rows.locator('[data-hhr-discharge-chip]').evaluateAll(chips => chips.map(chip => {
              const name = chip.closest('td').querySelector('[data-hhr-patient-name-row] strong');
              const range = new Range(); range.selectNodeContents(name);
              const paint = range.getClientRects(), tag = chip.getBoundingClientRect();
              const look = getComputedStyle(chip);
              return { horizontal:tag.left - paint[0].left, below:tag.top >= name.getBoundingClientRect().bottom - 1, lines:paint.length,
                tag:[tag.height, look.fontSize, look.fontWeight, look.borderTopLeftRadius, look.backgroundColor] };
            }));
            assert.ok(aligned.length === 2 && aligned.every(item => Math.abs(item.horizontal) <= 1 && item.below) &&
              aligned.some(item => item.lines > 1), 'Alta médica empieza bajo el nombre, también con dos líneas (DEC-036): ' + JSON.stringify(aligned));
            assert.deepEqual(aligned.map(item => item.tag), Array(2).fill([18, '11px', '600', '4px', 'rgb(232, 243, 238)']),
              'Alta médica comparte las dimensiones de las etiquetas (DEC-044)');
          }
          const copy = route.pathname.endsWith('-nurse') ? rows.nth(1).getByRole('button', { name: 'Copiar RUN 00000002-0' }) : run;
          if (route.pathname.endsWith('-nurse')) await copy.click();
          else await copy.press('Enter');
          const expected = await copy.textContent();
          await page.waitForFunction(async value => (await navigator.clipboard.readText()) === value, expected);
          assert.equal(new URL(page.url()).pathname, route.pathname);
          assert.match(await page.locator('header.MuiAppBar-root').evaluate(header => getComputedStyle(header).backgroundImage), /linear-gradient/);
        }
        await first.hover();
        assert.equal(await first.locator('td').last().evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(232, 242, 239)');
        assert.equal(await first.locator('[data-hhr-edit-episode]').count(), route.pathname.endsWith('-nurse') ? 1 : 0);
        if (name === 'Pacientes sin novedad') await verifyEditShortcut(context, page, rows.nth(2), worker);
        const referral = name === 'Mis pacientes de interconsulta';
        assert.equal(await page.locator('.heading').isVisible(), referral);
        assert.equal(await page.getByRole('button', { name: 'Imprimir', exact: true }).count(), 1);
        if (route.pathname.endsWith('-nurse')) {
          const filter = page.locator('#filters').getByRole('combobox', { name: /Estaciones de enfermería/ });
          assert.equal(await filter.count(), 1);
          assert.equal(await page.locator('#select-label-hcp').evaluate(label => getComputedStyle(label).clipPath), 'inset(50%)');
          const markers = rows.getByRole('link', { name: 'Abrir última publicación médica en Historial' });
          assert.equal(await markers.count(), name === 'Pacientes con novedad' ? total : 0);
          if (name === 'Pacientes con novedad') {
            const marker = markers.first();
            assert.equal((await marker.boundingBox()).height, 24);
            await marker.hover();
            const tooltip = page.locator('#hhr-worklist-novelty-tooltip');
            await tooltip.waitFor();
            assert.equal(await tooltip.textContent(), 'Sección sin confirmar\nÚltimo cambio médico hace 1 h');
            // A history answer arrives while the pointer remains over the same marker.
            await marker.evaluate(el => { el.dataset.hhrNoveltyHelp = 'Diagnóstico\nÚltimo cambio médico hace 1 h'; });
            assert.equal(await tooltip.textContent(), 'Diagnóstico\nÚltimo cambio médico hace 1 h');
            const target = await marker.boundingBox();
            const bubble = await tooltip.boundingBox();
            assert.ok(Math.abs(Math.max(target.y - bubble.y - bubble.height, bubble.y - target.y - target.height) - 6) < 2);
            assert.ok(bubble.x < target.x + target.width && bubble.x + bubble.width > target.x);
            await marker.focus();
            await marker.press('Escape');
            await tooltip.waitFor({ state: 'detached' });
          }
          assert.equal(await rows.locator('button[id="fade-button"]').count(), total);
          assert.equal(await rows.locator('button[id="fade-button"]:visible').count(), 0);
        }
        assert.equal(await rows.count(), total);
        assert.equal(await pager.isVisible(), false);
        assert.equal(await table.evaluate(t => getComputedStyle(t.parentElement).maxHeight), 'none');
        assert.ok(await rows.first().evaluate(tr => tr.offsetHeight) < nativeHeight * .8);
        if (route.pathname.endsWith('-nurse')) {
          const heights = () => rows.evaluateAll(elements => elements.map(row => row.offsetHeight));
          const before = await heights();
          const dialog = page.getByRole('dialog', { name: 'CUDYR' });
          // Wait for the extension's DOM refresh after each portal transition.
          const ready = page.locator('html[data-hhr-prescription-print-state="operations-ready"]');
          await ready.evaluate(root => root.removeAttribute('data-hhr-prescription-print-state'));
          await rows.first().getByRole('button', { name: 'CRD' }).click();
          await dialog.waitFor();
          await ready.waitFor();
          const cudyrStyle = await dialog.evaluate(el => {
            const look = getComputedStyle(el);
            return [look.borderTopLeftRadius, look.borderTopWidth, look.boxShadow];
          });
          assert.deepEqual(cudyrStyle, ['8px', '1px', 'rgba(17, 38, 34, 0.18) 0px 12px 36px 0px'],
            'El modal CUDYR adopta la superficie compacta de 8 px y borde de 1 px (DEC-069): ' + JSON.stringify(cudyrStyle));
          assert.deepEqual(await heights(), before, 'Opening CUDYR changed the background row heights');
          assert.equal(await table.evaluate(t => t.closest('main').getAttribute('aria-hidden')), 'true');
          assert.equal(await pager.isVisible(), false);
          await ready.evaluate(root => root.removeAttribute('data-hhr-prescription-print-state'));
          await dialog.getByRole('button', { name: 'Cerrar' }).click();
          await dialog.waitFor({ state: 'detached' });
          await ready.waitFor();
          assert.deepEqual(await heights(), before, 'Closing CUDYR changed the background row heights');
          console.log(`[CUDYR] ${name}: ${total} rows remain ${before[0]} px before, during and after the dialog`);
        }
        await verifyWorklistOverlays(page, total);
        assert.equal(await table.getByRole('columnheader', {name:'GES', exact:true}).count(), 0);
        assert.equal(await table.getByRole('columnheader', {name:'Imprimir', exact:true}).count(), 1);
        const printers = rows.locator('button[data-hhr-print-menu]');
        assert.equal(await printers.count(), total);
        assert.equal(await printers.last().isEnabled(), true);
        assert.equal(await printers.last().evaluate(b => b.closest('td').dataset.hhrWorklistEpisode), String(2000 + total));
        await printers.last().click();
        await printers.last().click();
        assert.equal(await printers.last().getAttribute('aria-expanded'), 'false');
        await printers.last().press('Enter');
        const firstPrintOption = rows.last().getByRole('menuitem',{name:'Última receta'});
        await firstPrintOption.press('ArrowDown');
        await rows.last().getByRole('menuitem',{name:'Indicaciones de hoy'}).press('Escape');
        await firstPrintOption.waitFor({state:'hidden'});
        await printAndCheck(context, worker, rows.last(), 'Indicaciones de hoy', 'Reporte_Indicaciones_Paciente.pdf', 2000 + total);
        const identities = await rows.locator('td:nth-child(2) strong').allTextContents();
        const nursing = route.pathname.endsWith('-nurse'), discharge = name === 'Pacientes egresados de alta';
        assert.deepEqual(identities, Array.from({ length: total }, (_, i) => fixturePatientName(i + 1, nursing, discharge)));
        await rows.last().getByRole('combobox').selectOption('Profesional de prueba');
        const chartLinks = rows.locator('[data-hhr-rongorongo-link]');
        if (!route.pathname.endsWith('-nurse') && name !== 'Pacientes egresados de alta') {
          assert.equal(await chartLinks.count(), total);
          const chart = rows.last().getByRole('link', { name: 'Abrir ficha clínica' });
          assert.equal(await chart.getAttribute('href'), route.pathname + '/' + (2000 + total) + (referral ? '/?referralGuid=demo' : ''));
          assert.ok(await chart.locator('.hhr-rongorongo-icon').evaluate(icon =>
            getComputedStyle(icon).maskImage.startsWith('url("data:image/png;base64,')));
          // No «Agregar evolución» beside the ficha (the owner took it away, 29-11-2026).
          assert.equal(await rows.locator('[data-hhr-add-evolution]').count(), 0);
        } else {
          assert.equal(await chartLinks.count(), 0);
          await rows.last().getByRole('button', { name: 'Abrir ficha' }).click();
          assert.equal(await page.locator('output').textContent(), String(total));
        }
        await page.locator('#filters select').selectOption('1');
        assert.equal(await rows.count(), Math.ceil(total / 2));
        assert.equal(await rows.nth(1).locator('td:nth-child(2) strong').textContent(), 'Paciente sintético 3');
        await printAndCheck(context, worker, rows.nth(1), 'Última receta', 'Reporte_Receta_Medica.pdf', 2003);
        await page.locator('#filters select').selectOption('');
        await rows.last().evaluate(tr => tr.remove());
        await pager.waitFor({ state: 'visible' }); // partial source: native pages remain reachable
        await page.locator('#filters select').selectOption('1');
        await page.locator('#filters select').selectOption('');
        await page.locator('table[data-hhr-complete-worklist]').waitFor();
        const stale = await rows.first().locator('td').last().evaluate(cell => {
          const button = document.createElement('button');
          button.dataset.hhrPatientCodeAction = '1';
          cell.append(button);
          return getComputedStyle(button).display;
        });
        assert.equal(stale, 'none');
        if (process.env.HHR_VISUAL_ARTIFACT_DIR) {
          await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
          await page.screenshot({ path: path.join(process.env.HHR_VISUAL_ARTIFACT_DIR, name + '.png') });
        }
        console.log(`[worklist] ${name}: ${total}/${total} compact rows, final action and station filter verified`);
      }
      await page.getByRole('tab', { name: route.other }).click();
      await page.locator('[data-hhr-compact-worklist]').waitFor({ state: 'detached' });
      assert.equal(await rows.count(), 10);
      assert.equal(await pager.isVisible(), true);
      assert.equal(await rows.first().evaluate(tr => tr.offsetHeight), nativeHeight);
      if (route.pathname.endsWith('-nurse')) {
        const chart = route.pathname + '/2001';
        await page.route(origin + chart, request => request.fulfill({ contentType: 'text/html', body: nativeFichaFixture() }));
        await page.getByRole('tab', { name: 'Pacientes con novedad', exact: true }).click();
        const marker = rows.first().getByRole('link', { name: 'Abrir última publicación médica en Historial' });
        await marker.focus();
        await marker.press('Enter');
        await page.waitForURL(origin + chart);
        const focused = page.locator('#medication[data-hhr-history-novelty-target]');
        await focused.waitFor();
        assert.equal(await focused.evaluate(card => document.activeElement === card), true);
        assert.ok(await focused.evaluate(card => {
          const tabs = document.querySelector('[role="tablist"]').getBoundingClientRect();
          const target = card.getBoundingClientRect();
          return target.top >= tabs.bottom && target.top < innerHeight;
        }));
        assert.equal(await page.getByRole('tab', { name: 'Historial', selected: true }).count(), 1);
        assert.equal(new URL(page.url()).hash, '');
        const islandDate = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', {
          timeZone:'Pacific/Easter', year:'numeric', month:'2-digit', day:'2-digit',
        }).format(new Date()));
        await page.goto(origin + chart + '#hhr-ultima-publicacion=' + islandDate + 'T09:10');
        await page.locator('#medical-today[data-hhr-history-novelty-target]').waitFor();
        assert.equal(await page.locator('#medication[data-hhr-history-novelty-target]').count(), 0);
        await page.goto(origin + route.pathname);
      } else {
        const chart = origin + route.pathname + '/2001/?referralGuid=demo';
        await page.route(url => url.href === chart, request => request.fulfill({ contentType: 'text/html', body: nativeFichaFixture() }));
        await page.getByRole('tab', { name: 'Mis pacientes de interconsulta', exact: true }).click();
        await rows.first().getByRole('link', { name: 'Abrir ficha clínica' }).press('Enter');
        await page.waitForURL(chart);
        await page.getByRole('tab', { name: 'Resumen', selected: true }).waitFor();
        await page.goto(origin + route.pathname);
      }
      await page.getByRole('tab', { name: route.sections[0][0] }).click();
      await page.locator('[data-hhr-complete-worklist]').waitFor();
      await page.evaluate(() => history.pushState({}, '', location.pathname + '/141121'));
      await page.locator('[data-hhr-compact-worklist]').waitFor({ state: 'detached' });
    } finally { await page.close(); }
  }
};
