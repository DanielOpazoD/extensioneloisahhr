import { captureNavigation } from './capture-navigation.mjs';
import { captureCudyr } from './capture-worklist-cudyr.mjs';
// Render a fictional medical worklist with the presentation of a revision, and check what it promises.
// The rows go through the extension's own adapter, as Eloísa's table does. The patient column is as
// narrow as the page draws it (26-11-2026): a name was broken inside its words beside a native «Nuevo».
// node scripts/capture-medical-worklist.mjs <ref|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { extensionSource } from './ficha-capture-harness.mjs';
import path from 'node:path';

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-medical-worklist.mjs <ref|WORKTREE> <directorio>');
const readModule = extensionSource(revision);
const source = async name => {
  const code = await readModule(name);
  if (name !== 'listas/hhr-native-worklist-presentation.js' || !code.includes('HhrWorklistRows')) return code;
  return await readModule('listas/hhr-worklist-rows.js') + '\n' + code;
};
const eloisaMap = await source('contratos/eloisa-map.js');
const [adapter, presentation] = await Promise.all(['listas/hhr-worklist-print-column.js', 'listas/hhr-native-worklist-presentation.js'].map(source));

// Invented patients. The second and the fourth are new, as Eloísa marks them.
const patients = [['Paciente Sintético Ejemplo', false], ['Persona De Prueba Larga', true], ['Caso Ficticio', false],
  ['María Eugenia Villaficticia', true], ['Otro Paciente Simulado', false]];
const html = `<!doctype html><html lang="es"><meta charset="utf-8"><style>
  body{margin:0;background:#f1f1f1;color:rgba(0,0,0,.87);font:14px/1.43 Arial,"Liberation Sans",sans-serif}
  header.MuiAppBar-root{height:52px;background:#218b80}main{padding:8px 64px}
  table{width:100%;border-collapse:collapse;background:#fff}td,th{padding:16px;border-bottom:1px solid #e0e0e0;text-align:left;vertical-align:middle}
  /* The width Eloísa leaves the patient in this list. */
  .fixture-patient{width:110px;max-width:110px}
  .MuiStack-root{display:flex;flex-direction:column}.fixture-name{display:flex;align-items:center}.MuiTypography-root{margin:0}
  .MuiTooltip-tooltip .MuiTypography-root{font-size:16px}
  .MuiChip-root{display:inline-flex;align-items:center;height:24px;border-radius:16px;background:#ed6c02;color:#fff;font-size:13px}.MuiChip-label{padding:0 8px}
  .MuiPaper-root{background:#fff}a{color:inherit;text-decoration:none}
  header{display:flex;align-items:center;color:white;gap:20px;padding-inline:30px;font-size:19px}
  [role=tablist]{display:flex;overflow:auto}button,select,input{font:inherit;border:0;background:transparent;color:inherit}
  .MuiInputBase-root{display:flex;align-items:center;border:1px solid #c4d8d1;padding:0 10px;box-sizing:border-box}
  section{border-radius:12px;padding:16px}h6{font:400 16px/1.6 Arial;color:#009688;margin:0}
  .MuiBadge-root{display:inline-flex;position:relative;color:#757575}
  .MuiBadge-badge{position:absolute;top:0;right:0;transform:translate(50%,-50%);background:#e64a19;color:white;
    font:500 12px/1 Arial;display:grid;place-items:center;min-width:20px;height:20px;border-radius:20px}
</style><header class="MuiAppBar-root"><svg width="20" height="20" stroke="currentColor" stroke-width="2"><path d="M1 5h18M1 10h18M1 15h18"/></svg>Lista de trabajo Médico</header>
<main><div class="MuiBox-root" style="display:flex;flex-direction:column">
  <div role="tablist"><button role="tab" aria-selected="true">Pacientes sin médico</button>
    <button role="tab">Mis pacientes de interconsulta</button><button role="tab">Mis pacientes</button>
    <button role="tab">Pacientes egresados de alta</button></div>
  <div class="MuiPaper-root"><div class="MuiInputBase-root"><div class="MuiInputAdornment-root">
    <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-width="2" fill="none"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg>
  </div><input id="search-encounter-list"></div><select class="MuiInputBase-root"><option>Todos</option></select></div>
  <div role="tabpanel"><section class="MuiPaper-root"><div><h6>Resultados de búsqueda no asignados (${patients.length})</h6></div>
    <div><div class="MuiTableContainer-root"><table><thead><tr></tr></thead><tbody></tbody></table></div></div></section></div>
</div></main>`;

// Stand-in for React: the adapter only needs elements it can read and rebuild.
function draw(patients, route) {
  const jsx = (type, props, key) => ({type, props, key});
  const render = (node, svg = false) => {
    if (node == null || typeof node === 'boolean') return document.createTextNode('');
    if (typeof node !== 'object') return document.createTextNode(String(node));
    if (Array.isArray(node)) { const group = document.createDocumentFragment(); group.append(...node.map(child => render(child, svg))); return group; }
    const {type, props} = node, vector = svg || type === 'svg';
    const el = vector ? document.createElementNS('http://www.w3.org/2000/svg', type) : document.createElement(type);
    for (const [name, value] of Object.entries(props)) {
      // A style object, as React applies it.
      if (name === 'style' && value && typeof value === 'object') { Object.assign(el.style, value); continue; }
      if (name === 'children' || value == null || value === false || typeof value === 'object' || typeof value === 'function') continue;
      el.setAttribute(name === 'className' ? 'class' : name, value);
    }
    el.append(render(props.children ?? [], vector));
    return el;
  };
  const columns = [['location', 'Ubicación'], ['patient', 'Paciente'], ['age', 'Edad'], ['ges', 'GES'], ['diagnosisAdmission', 'Diagnóstico Ingreso'],
    ['origin', 'Origen'], ['stay', 'Estadía'], ['isolated', 'Aislado'],
    ['assignment', 'Asignación'], ['visits', 'Visita'], ['link', '']].map(([id, label]) => ({id, label}));
  const rows = patients.map(([name, isNew], at) => {
    const href = route + '/' + (9001 + at);
    const patient = jsx('div', {className:'MuiStack-root', children:[
      jsx('a', {href, children:jsx('span', {className:'fixture-name', children:[
        jsx('span', {administrativeSexId:2, 'aria-hidden':true, style:{width:'20px', textAlign:'center'}, children:'♀'}),
        jsx('strong', {className:'MuiTypography-root', fontWeight:'bold', children:name}),
        ...(isNew ? [jsx('span', {className:'MuiChip-root', label:'Nuevo', color:'warning', children:jsx('span', {className:'MuiChip-label', children:'Nuevo'})})] : []),
      ]})}),
      at === 1 ? jsx('span', {children:['Número de identificación: ', 'PAS0000X']})
        : jsx('span', {title:'0000000' + at + '-0', children:jsx('span', {children:['RUN', ' ', ': 0.000.00' + at + '-0']})}),
    ]});
    const age = at === 0 ? '0 m y 5 d' : '5' + at + ' a';
    const cells = [['AMQI', jsx('br', {}), 'Sala de prueba', jsx('br', {}), 'R' + (at + 1)], patient, age, 'No GES', 'Diagnóstico de prueba de la simulación',
      'AMQI', ['0' + at + ' días', jsx('br', {}), '26-11-2026'],
      at > 1 ? '' : jsx('span', {className:'MuiBadge-root', children:[
        jsx('svg', {viewBox:'0 0 24 24', width:24, height:24, children:jsx('circle', {cx:12, cy:12, r:10})}),
        jsx('span', {className:'MuiBadge-badge', children:at + 1}),
      ]}),
      jsx('select', {'aria-label':'Asignación', children:jsx('option', {children:'Sin asignación'})}),
      at > 1 ? '' : jsx('span', {className:'MuiBadge-root', children:[
        jsx('svg', {viewBox:'0 0 24 24', width:24, height:24, fill:'currentColor', children:[
          jsx('circle', {cx:9, cy:7, r:4}), jsx('circle', {cx:17, cy:8, r:3}),
          jsx('path', {d:'M1 19v-2c0-6 16-6 16 0v2zM16 13q7 0 7 4v2h-4v-2q0-2-3-4'}),
        ]}),
        jsx('span', {className:'MuiBadge-badge', children:at ? 12 : 1}),
      ]}),
      jsx('a', {LinkComponent:'a', href, children:'>'})];
    return jsx('tr', {children:cells.map((child, index) => jsx('td', {className:index === 1 ? 'fixture-patient' : undefined, children:child}))}, at);
  });
  const adapted = globalThis.HhrWorklistPrintColumn.adapt(jsx, {columns, listLenght:rows.length, children:rows}, route);
  document.querySelector('thead tr').replaceChildren(...adapted.columns.map(column => render(jsx('th', {children:column.label}))));
  document.querySelector('tbody').replaceChildren(...adapted.children.map(row => render(row)));
}

const read = page => page.evaluate(() => {
  const lines = el => { const range = new Range(); range.selectNodeContents(el); return new Set([...range.getClientRects()].map(box => Math.round(box.top))).size; };
  const names = [...document.querySelectorAll('tbody td:nth-child(2) strong')];
  // A word drawn in more than one piece was broken inside.
  const broken = names.flatMap(name => [...name.textContent.matchAll(/\S+/g)].filter(match => {
    const range = new Range(); range.setStart(name.firstChild, match.index); range.setEnd(name.firstChild, match.index + match[0].length);
    return range.getClientRects().length !== 1;
  }).map(match => match[0]));
  const chips = [...document.querySelectorAll('tbody .MuiChip-root')].map(chip => { const look = getComputedStyle(chip), box = chip.getBoundingClientRect(), cell = chip.closest('td').getBoundingClientRect();
    return {marked:chip.hasAttribute('data-hhr-new-patient-chip'), surface:look.backgroundColor, ink:look.color, height:Math.round(box.height),
      size:look.fontSize, weight:look.fontWeight, radius:look.borderTopLeftRadius, inside:box.left >= cell.left && box.right <= cell.right + 1}; });
  return {marked:document.querySelector('table').hasAttribute('data-hhr-compact-worklist'), layout:document.querySelector('[data-hhr-worklist-layout]')?.getAttribute('data-hhr-worklist-layout'),
    patient:Math.round(document.querySelector('tbody td:nth-child(2)').getBoundingClientRect().width), rows:[...document.querySelectorAll('tbody tr')].map(row => Math.round(row.getBoundingClientRect().height)),
    nameLines:names.map(lines), broken, chips, runs:document.querySelectorAll('tbody button[data-hhr-copy-run]').length,
    overflow:document.documentElement.scrollWidth > innerWidth};
});

async function mount(page, route) {
  await page.addStyleTag({content:await source('listas/hhr-worklist-boot.css')});
  // The worklist pages load the ficha's tokens too (manifest), and the lists read in them.
  await page.addStyleTag({content:await source('ficha/hhr-ficha-tokens.css')});
  await page.addStyleTag({content:await source('listas/hhr-nursing-worklist.css')});
  const presentationCss = await source('listas/hhr-worklist-presentation.css').catch(() => '');
  if (presentationCss) await page.addStyleTag({content:presentationCss});
  if (eloisaMap) await page.addScriptTag({content:eloisaMap});
  await page.addScriptTag({content:adapter});
  await page.addScriptTag({content:presentation});
  await page.evaluate(`(${draw})(${JSON.stringify(patients)}, ${JSON.stringify(route)})`);
  const aligned = () => page.evaluate(() => [...document.querySelectorAll('tbody tr')].every(row => {
    const name = row.querySelector('[data-hhr-patient-name-row] strong');
    const identifier = row.querySelector('[data-hhr-copy-run],[data-hhr-patient-identifier]');
    return name && identifier && Math.abs(name.getBoundingClientRect().left - identifier.getBoundingClientRect().left) < 0.1;
  }));
  if (revision === 'WORKTREE') assert.ok(await aligned(), 'El documento se alinea desde el primer dibujo, antes de marcar la tabla');
  await page.evaluate(path => {
    globalThis.worklist = globalThis.HhrNativeWorklistPresentation.create({});
    globalThis.worklist.refresh(path);
  }, route);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  if (revision === 'WORKTREE') assert.ok(await aligned(), 'La tabla compacta conserva la alineación inicial');
}

await mkdir(directory, {recursive:true});
const browser = await chromium.launch();
try {
  for (const [width, height] of [[1280, 520], [1440, 520]]) {
    const page = await browser.newPage({viewport:{width, height}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(html);
    await mount(page, '/dashboard/encounter-list');
    const shown = await read(page);
    // Native fallback has a day but no admission time.
    const stay = await page.evaluate(() => [...document.querySelectorAll('[data-hhr-stay]')].map(cell => [cell.firstChild.textContent, cell.title,
        cell.getClientRects().length]));
    assert.deepEqual(stay.map(([words]) => words), Array(5).fill('26-11-2026'));
    assert.ok(stay.every(([, title, lines]) => title === 'Hora de ingreso no informada' && lines === 1), 'Una línea, con la fecha al pasar el mouse: ' + JSON.stringify(stay));
    console.info('Lista médica sintética', revision, width, JSON.stringify({paciente:shown.patient, filas:shown.rows, lineasDelNombre:shown.nameLines, nuevo:shown.chips[0]?.surface}));
    await page.screenshot({path:path.join(directory, width + '-lista-medica.png')});
    if (revision === 'WORKTREE') {
      assert.ok(shown.marked && shown.layout === 'medical' && shown.runs === patients.length - 1, 'La lista médica ficticia se reconoce como la de Eloísa: ' + JSON.stringify(shown));
      assert.equal(await page.locator('tbody [data-hhr-patient-identifier]').textContent(), 'PAS0000X');
      // The owner asked for the medical list to read like the care list.
      assert.equal(await page.getByRole('columnheader', {name:'Origen', exact:true}).count(), 0);
      assert.equal(await page.getByRole('cell', {name:'5 d', exact:true}).count(), 1);
      assert.ok(await page.locator('table').evaluate(table => [...table.tBodies[0].rows].every(row =>
        row.cells.length === table.tHead.rows[0].cells.length &&
        row.cells[5].querySelector('[data-hhr-stay]'))), 'Estadía sigue al diagnóstico en todas las filas');
      assert.deepEqual(shown.broken, [], 'Ningún nombre se parte dentro de una palabra');
      assert.ok(shown.nameLines.every(count => count === 1) && shown.patient >= 240, 'Cada nombre de la ficha de prueba cabe en una línea de su columna: ' + JSON.stringify([shown.patient, shown.nameLines]));
      assert.ok(Math.max(...shown.rows) - Math.min(...shown.rows) <= 1 && shown.rows[0] <= 56, 'Todas las filas miden lo mismo, un nombre y su RUN: ' + shown.rows);
      assert.ok(shown.chips.length === 2 && shown.chips.every(chip => chip.marked && chip.surface === 'rgb(232, 243, 238)' && chip.ink === 'rgb(34, 90, 69)' &&
        chip.height === 18 && chip.size === '11px' && chip.weight === '600' && chip.radius === '4px' && chip.inside),
      '«Nuevo» comparte el tamaño de las etiquetas de la ficha (DEC-044): ' + JSON.stringify(shown.chips));
      assert.ok(!shown.overflow, 'La lista cabe en la ventana');
      // A small screen keeps Eloísa's widths and its sideways scroll.
      await page.setViewportSize({width:800, height});
      const small = await read(page);
      assert.ok(small.patient < 240 && small.chips.every(chip => chip.marked), 'Bajo 900 px la columna conserva el ancho de Eloísa: ' + small.patient);
      if (width === 1280) {
        await page.setViewportSize({width, height});
        await page.evaluate(() => {
          document.querySelector('[role="tab"]').textContent = 'Pacientes egresados de alta';
          document.querySelector('h6').textContent = 'Resultados de búsqueda pacientes con alta (2)';
          const jsx = (type, props, key) => ({type, props, key});
          const render = (node, svg = false) => {
            if (node == null || typeof node === 'boolean') return document.createTextNode('');
            if (typeof node !== 'object') return document.createTextNode(String(node));
            if (Array.isArray(node)) { const g = document.createDocumentFragment(); g.append(...node.map(c => render(c, svg))); return g; }
            const {type, props} = node, vector = svg || type === 'svg';
            const el = vector ? document.createElementNS('http://www.w3.org/2000/svg', type) : document.createElement(type);
            for (const [k, v] of Object.entries(props)) {
              if (k === 'style' && v && typeof v === 'object') { Object.assign(el.style, v); continue; }
              if (k === 'children' || v == null || v === false || typeof v === 'object' || typeof v === 'function') continue;
              el.setAttribute(k === 'className' ? 'class' : k, v);
            }
            el.append(render(props.children ?? [], vector));
            return el;
          };
          const cols = [['location', 'Ubicación'], ['patient', 'Paciente'], ['age', 'Edad'], ['ges', 'GES'], ['diagnosisAdmission', 'Diagnóstico Ingreso'],
            ['origin', 'Origen'], ['stay', 'Estadía'], ['medicalDischargeDatetime', 'Fecha Alta'], ['actions', 'Acciones']].map(([id, label]) => ({id, label}));
          const rows = [['Persona Sintética Extensa', '0000001-0', '21 horas'], ['Caso Corto', '0000002-1', '9 días']].map(([name, run, stay], at) => {
            const patient = jsx('div', {className:'MuiStack-root', children:[
              jsx('span', {className:'fixture-name', children:[
                jsx('span', {administrativeSexId:1, 'aria-hidden':true, children:'♂'}),
                jsx('strong', {className:'MuiTypography-root', fontWeight:'bold', children:name}),
                jsx('span', {className:'MuiChip-root', label:'Alta médica', style:{backgroundColor:'#d85a2a', color:'#fff', height:'28px', borderRadius:'6px'},
                  children:jsx('span', {className:'MuiChip-label', children:'Alta médica'})}),
              ]}),
              jsx('span', {title:run, children:jsx('span', {children:['RUN', ' ', ': ' + run]})}),
            ]});
            const cells = [['AMQI', jsx('br', {}), 'H2C' + (at + 1)], patient, '4' + at + ' a', 'No GES', 'Diagnóstico sintético de egreso',
              'AMQI', stay, '03/12/2026', jsx('button', {encId:9100 + at, patId:8100 + at, children:'⋮'})];
            return jsx('tr', {children:cells.map((c, idx) => jsx('td', {className:idx === 1 ? 'fixture-patient' : undefined, children:c}))}, at);
          });
          const adapted = globalThis.HhrWorklistPrintColumn.adapt(jsx, {columns:cols, listLenght:rows.length, children:rows}, '/dashboard/encounter-list');
          document.querySelector('thead tr').replaceChildren(...adapted.columns.map(c => render(jsx('th', {children:c.label}))));
          document.querySelector('tbody').replaceChildren(...adapted.children.map(r => render(r)));
          globalThis.worklist.refresh('/dashboard/encounter-list');
        });
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const dischargeChips = await page.evaluate(() => [...document.querySelectorAll('tbody [data-hhr-discharge-chip]')].map(chip => {
          const look = getComputedStyle(chip), box = chip.getBoundingClientRect();
          return [Math.round(box.height), look.fontSize, look.fontWeight, look.borderTopLeftRadius, look.backgroundColor, look.color, look.borderTopColor];
        }));
        assert.deepEqual(dischargeChips,
          Array(2).fill([18, '11px', '600', '4px', 'rgb(232, 243, 238)', 'rgb(34, 90, 69)', 'rgb(185, 214, 200)']),
          '«Alta médica» en Lista de trabajo Médico comparte el estilo minimalista (DEC-074): ' + JSON.stringify(dischargeChips));
        await page.screenshot({path:path.join(directory, '1280-lista-medica-altas.png')});
      }
    }
    if (width === 1440) {
      await page.setViewportSize({width, height});
      for (const [index, name] of [[1,'interconsultas'], [2,'asignados'], [3,'egresados']]) {
        await page.evaluate(index => {
          document.querySelectorAll('[role="tab"]').forEach((tab, i) => tab.setAttribute('aria-selected', String(i === index)));
          if (index === 1) {
            document.querySelector('h6').textContent = 'Mis pacientes de interconsulta en Medicina Interna (1)';
            document.querySelectorAll('tbody tr:not(:first-child)').forEach(row => row.remove());
          } else {
            const message = document.createElement('p');
            message.textContent = 'No hay pacientes asignados';
            document.querySelector('[role="tabpanel"]').replaceChildren(message);
          }
          globalThis.worklist.refresh('/dashboard/encounter-list');
        }, index);
        await page.screenshot({path:path.join(directory, width + '-' + name + '.png')});
        if (revision !== 'WORKTREE') continue;
        const tab = page.getByRole('tab', {name:'Mis pacientes de interconsulta', exact:true});
        assert.equal(await tab.getAttribute('aria-description'), 'Total de interconsultas (1)');
        assert.match(await tab.evaluate(el => getComputedStyle(el, '::after').content), /\(1\)/);
        if (index === 1) {
          assert.equal(await page.locator('h6').evaluate(el => getComputedStyle(el).fontSize), '13px');
          const visit = await page.locator('[data-hhr-worklist-visit] .MuiBadge-badge').evaluate(el => {
            const icon = el.previousElementSibling.getBoundingClientRect(), box = el.getBoundingClientRect();
            return [getComputedStyle(el).fontSize, box.height, icon.width, box.left >= icon.right];
          });
          const isolation = await page.locator('[data-hhr-worklist-isolation] .MuiBadge-badge').evaluate(el => {
            const icon = el.previousElementSibling, box = el.getBoundingClientRect();
            return [el.textContent, getComputedStyle(icon).maskImage !== 'none', box.left >= icon.getBoundingClientRect().right];
          });
          assert.deepEqual(isolation, ['1', true, true], 'El escudo conserva la cantidad al lado, sin superponerla');
          assert.deepEqual(visit, ['11px', 16, 16, true], 'El contador queda al lado del icono de visita');
        } else {
          assert.ok(await page.locator('[data-hhr-worklist-empty]').evaluate(el =>
            el.offsetHeight >= 48 && getComputedStyle(el, '::before').maskImage !== 'none'));
        }
      }
    }
    if (width === 1440) {
      await page.evaluate(() => globalThis.worklist.dispose());
      await page.setContent(html);
      await page.evaluate(() => {
        document.querySelector('header').lastChild.data = 'Gestión de cuidados';
        // In the combined nursing list the rail is the MUI root itself, unlike the medical wrapper.
        document.querySelector('[role="tablist"]').outerHTML = `<div class="MuiTabs-root"><div class="MuiTabs-scroller">
          <div role="tablist"><button role="tab" aria-selected="true">Pacientes hospitalizados (5)</button>
          <button role="tab" aria-selected="false">Egresos (0)</button></div></div></div>`;
        document.querySelector('select.MuiInputBase-root').insertAdjacentHTML('afterend',
          `<button id="long-button" aria-label="Imprimir"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M6 3h12v4H6zM4 8h16a2 2 0 0 1 2 2v7h-4v4H6v-4H2v-7a2 2 0 0 1 2-2m4 7v4h8v-4z"/></svg>
            <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 4l3 3 3-3" fill="none" stroke="currentColor"/></svg></button>`);
        document.querySelector('h6').textContent = 'Resultados de búsqueda ingresos (5)';
      });
      await mount(page, '/dashboard/encounter-list-nurse');
      // MUI can insert its native minimum after the extension sheet.
      await page.addStyleTag({content:`
        .MuiTabs-root { display:flex; min-height:48px }
        .MuiInputAdornment-root, #long-button { display:flex; align-items:center; justify-content:center }
      `});
      await page.screenshot({path:path.join(directory, width + '-cuidados.png')});
      if (revision === 'WORKTREE') {
        const centers = await page.locator('[role="tab"], [data-hhr-worklist-filterbar] :is(.MuiInputBase-root, #long-button)')
          .evaluateAll(nodes => nodes.map(node => {
            const { top, height } = node.getBoundingClientRect();
            return top + height / 2;
          }));
        assert.equal(centers.length, 5);
        assert.ok(Math.max(...centers) - Math.min(...centers) < 1, 'Pestañas, búsqueda, selector e impresión desalineados: ' + centers);
        const nursing = await read(page);
        assert.equal(nursing.layout, 'care');
        assert.deepEqual(nursing.chips, shown.chips, '«Nuevo» se presenta igual en ambas listas');
        assert.deepEqual(nursing.rows, shown.rows, 'Ambas listas conservan la misma altura con los mismos datos');
        assert.ok(!nursing.overflow && nursing.marked && !nursing.broken.length);
        await page.addStyleTag({content:await source('ficha/hhr-ficha-chrome.css')});
        const detail = await page.evaluate(() => {
          const popper = document.createElement('div');
          popper.className = 'MuiTooltip-popper';
          popper.innerHTML = '<div class="MuiTooltip-tooltip"><p class="MuiTypography-root">1° - Aislamiento Gotas</p></div>';
          document.body.append(popper);
          const text = popper.querySelector('p');
          const compact = getComputedStyle(text).fontSize === getComputedStyle(text.parentElement).fontSize;
          return [document.querySelector('[data-hhr-worklist-isolation] .MuiBadge-badge')?.textContent, compact];
        });
        assert.deepEqual(detail, ['1', true], 'Gestión de cuidados mantiene el contador y la tipografía compacta del detalle');
      }
    }
    if (errors.length) throw Error(errors.join('\n'));
    await page.close();
  }
  await captureNavigation(browser, source, directory, revision === 'WORKTREE');
  await captureCudyr(browser, source, directory, revision === 'WORKTREE');
} finally {
  await browser.close();
}
