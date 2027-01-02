// Native CRD dialog with fictional controls. No Rayen connection, scores or writes.
import assert from 'node:assert/strict';
import path from 'node:path';

const questions = ['Cuidados de Confort. Cambio de ropa','Cuidados de Confort. Movilización','Cuidados de Alimentación',
  'Cuidador de Eliminación','Apoyo Psicosocial y Emocional','Vigilancia','Medición de Signos Vitales','Intervenciones Profesionales',
  'Cuidados de la Piel y Curaciones','Administración Tto. Farmacológico','Presencia de Elementos Invasivos',
  'Cuidados de Oxigenoterapia','Balance Hídrico','Cuidados de la Vía aérea'];
const text = (label, value) => `<div class="MuiFormControl-root"><label class="MuiFormLabel-root">${label}</label>
  <div class="MuiInputBase-root Mui-disabled"><input class="MuiInputBase-input Mui-disabled" disabled value="${value}"></div></div>`;
const cells = questions.map((label, i) => `<div class="MuiGrid-container"><div><p class="MuiTypography-root">${i+1}.- ${label}:</p>
  <div class="MuiFormControl-root"><label class="MuiFormLabel-root MuiInputLabel-root MuiInputLabel-outlined" id="label-${i}"
    data-shrink="false">Seleccione una opción</label>
  <div class="MuiInputBase-root MuiOutlinedInput-root MuiSelect-root">
  <div class="MuiSelect-select MuiInputBase-input" role="combobox" aria-labelledby="label-${i}" aria-expanded="false" tabindex="0">
  <span></span></div><svg class="MuiSelect-icon" viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z"/></svg>
  <fieldset class="MuiOutlinedInput-notchedOutline"><legend></legend></fieldset></div></div></div></div>`);
const fixture = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;font:14px Arial;color:#222;background:#f1f1f1}header{background:#12887b;padding:20px;color:#fff;font-size:19px}
  main{padding:10px}table{background:white;width:100%}td,th{text-align:left;padding:14px}button{font:inherit;cursor:pointer}
  .MuiDialog-root{z-index:1300;display:grid;grid-template-rows:minmax(0,1fr);place-items:center;position:fixed;inset:0}.MuiBackdrop-root{background:#0003;position:absolute;inset:0}
  .MuiDialog-paper{position:relative;background:#fff;border-radius:12px;max-height:calc(100% - 32px);width:calc(100% - 32px);max-width:1200px;display:flex;flex-direction:column}
  .MuiDialogTitle-root,.MuiDialogActions-root{display:flex;align-items:center;justify-content:space-between}.MuiDialogContent-root{overflow:auto}
  .MuiGrid-root{display:grid;grid-template-columns:1fr 1fr minmax(220px,.65fr);gap:24px;align-items:start}
  .MuiStack-root{display:flex;flex-direction:column;gap:16px}aside{padding:16px;border-radius:7px;background:#f1f1f1}
  .MuiGrid-root>aside{width:calc(25% - 16px);max-width:25%;flex-direction:row}
  .MuiFormControl-root{position:relative;min-width:0;width:100%;display:grid;gap:8px}p{font:14px/1.4 Arial;margin:0}
  .MuiFormLabel-root{font:16px/1.4 Arial;color:#666}.MuiInputBase-root{position:relative;color:#777;display:flex;align-items:center}
  .MuiSelect-select{font-size:16px;width:100%;padding:9px 30px 9px 12px;cursor:pointer}.MuiSelect-select span{font:16px Arial;color:#666}
  .MuiSelect-icon{position:absolute;right:7px;fill:#666;width:24px;height:24px}
  fieldset{position:absolute;inset:0;border-radius:6px;border:1px solid #adc6be;margin:0;pointer-events:none;min-width:0}
  input{font:14px Arial;width:100%;min-width:0;border:0;background:none;padding:5px 0}
  .MuiInputBase-root.Mui-disabled:before{content:"";position:absolute;inset:0;border-bottom:1px dotted #888}
  .MuiButton-contained{text-transform:uppercase;white-space:nowrap}h2 button{border:none;background:transparent}
  .MuiInputLabel-root{position:absolute;left:0;top:0;transform:translate(14px,9px);z-index:1;pointer-events:none}
  .MuiInputLabel-root[data-shrink=true]{transform:translate(14px,-9px) scale(.75);transform-origin:top left}
  .MuiMenu-root{position:fixed;inset:0;z-index:1300}.MuiMenu-paper{position:absolute;background:white;overflow:auto}
  [role=listbox]{list-style:none;margin:0;padding:8px 0}.MuiMenuItem-root{white-space:nowrap;font:16px Arial;padding:8px 16px}
</style><header class="MuiAppBar-root">Gestión de cuidados</header>
<main><table><thead><tr><th>Paciente</th><th>CRD</th></tr></thead><tbody>
${[91,92].map(id=>`<tr><td data-hhr-worklist-episode="${id}">Caso de prueba ${id}</td><td data-hhr-crd-cell><button>CRD</button></td></tr>`).join('')}
</tbody></table></main>
<template><div class="MuiDialog-root"><div class="MuiBackdrop-root"></div>
<div class="MuiDialog-paper" role="dialog" aria-labelledby="title">
<h2 id="title" class="MuiDialogTitle-root">Categorización de riesgo dependencia<button class="MuiIconButton-root" aria-label="Cerrar">×</button></h2>
<div class="MuiDialogContent-root"><div class="MuiGrid-root">
<div class="MuiStack-root">${cells.slice(0,6).join('')}</div><div class="MuiStack-root">${cells.slice(6).join('')}</div>
<aside class="MuiStack-root">${text('Paciente:', 'Paciente de simulación')}${text('Nombre social:', '')}${text('Edad:', '50 a')}
${text('Días hospitalizado:', '2 días')}${text('Sexo:', 'Mujer')}${text('Género:', 'Desconocido')}${text('Diagnóstico de ingreso:', 'Diagnóstico de prueba')}</aside>
</div></div><div class="MuiDialogActions-root">${text('Total dependencia','')}${text('Total riesgo','')}${text('CDR','')}
<button class="MuiButton-root MuiButton-contained Mui-disabled" disabled>Guardar y cerrar</button></div></div></div></template></html>`;

function openOptions(control) {
  control.focus();
  const {width, bottom} = control.getBoundingClientRect();
  control.closest('.MuiFormControl-root').querySelector('label').dataset.shrink = 'true';
  control.setAttribute('aria-expanded','true');
  control.setAttribute('aria-controls','opts');
  const entries = ['Opción de demostración con un texto largo para comprobar el ajuste a varias líneas sin ocultar ninguna palabra.',
    'Segunda opción para comprobar la separación entre respuestas.', 'Otra opción de prueba.', 'Última opción de prueba.'];
  const items = entries.map((label,i)=>`<li role="option" class="MuiMenuItem-root">[${3-i}] ${label}</li>`).join('');
  document.body.insertAdjacentHTML('beforeend',`<div class="MuiMenu-root">
    <div class="MuiPaper-root MuiMenu-paper MuiPopover-paper" style="top:${bottom}px;left:16px;min-width:${width}px">
      <ul class="MuiMenu-list" role="listbox" id="opts">${items}</ul>
    </div></div>`);
}

export async function captureCudyr(browser, source, directory, current) {
  const page = await browser.newPage({viewport:{width:1280,height:740}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent(fixture);
  for (const file of ['ficha/hhr-ficha-tokens.css','ficha/hhr-ficha-chrome.css','listas/hhr-nursing-worklist.css',
      ...(current?['listas/hhr-worklist-presentation.css','listas/hhr-worklist-cudyr.css']:[])]) {
    const content = await source(file).catch(() => '');
    if (content) await page.addStyleTag({content});
  }
  for (const file of ['contratos/eloisa-map.js','ficha/hhr-ficha-marks.js',...(current?['listas/hhr-worklist-cudyr.js']:[]),
    'listas/hhr-native-worklist-presentation.js']) await page.addScriptTag({content:await source(file)});
  await page.evaluate(() => {
    const path = '/dashboard/encounter-list-nurse';
    window.reads = [];
    const presentation = window.presentation = HhrNativeWorklistPresentation.create({
      readLastCudyr:(encId,refresh)=>new Promise(resolve=>window.reads.push({encId,refresh,resolve})),
    });
    presentation.refresh(path);
    document.documentElement.dataset.hhrWorklistPage='layout';
    window.refresh = () => presentation.refresh(path);
    window.fixtureObserver = new MutationObserver(records=>presentation.refresh(path, records));
    window.fixtureObserver.observe(document.body,{childList:true,subtree:true});
    for (const button of document.querySelectorAll('td button')) button.onclick=()=>{
      document.body.append(document.querySelector('template').content.cloneNode(true));
      document.querySelector('h2 button').onclick=()=>document.querySelector('.MuiDialog-root').remove();
    };
  });
  const buttons = page.getByRole('button',{name:'CRD',exact:true});
  const shot = name => page.screenshot({path:path.join(directory,name+'.png')});
  await buttons.first().click();
  if (!current) { await shot('1280-cudyr'); await page.close(); return; }
  const panel = page.locator('.hhr-crd-last');
  await panel.waitFor({timeout:2500});
  const result = {status:'found',category:'B2',author:'Profesional de prueba',recordedAt:'07-01-2026 22:15',source:'gestion_camas'};
  const recovery = panel.getByRole('link', {name:/Gestión de Camas/});
  assert.equal(await recovery.count(),0);
  await page.evaluate(record=>window.reads[0].resolve(record),result);
  assert.equal(await recovery.count(),0);
  assert.match(await panel.innerText(),/Profesional de prueba/);
  const controls = page.getByRole('combobox');
  for (const [width,height] of [[1488,833],[1280,740],[1024,650],[820,740],[390,680]]) {
    await page.setViewportSize({width,height});
    await controls.last().evaluate(el => el.blur());
    const dims = await page.evaluate(()=>{
      const body = document.querySelector('.MuiDialogContent-root');
      body.scrollTop=0;
      const bounds = body.getBoundingClientRect();
      const fields = [...document.querySelectorAll('[role=combobox]')];
      const first = fields[0].parentElement.previousElementSibling.getBoundingClientRect();
      const button = document.querySelector('.MuiDialogActions-root button');
      return [fields.length, first.top >= bounds.top,
        fields.every(el => el.clientWidth >= 200 && el.scrollWidth <= el.clientWidth+1),
        innerWidth < 900 || fields.at(-1).getBoundingClientRect().bottom <= bounds.bottom, body.scrollWidth <= body.clientWidth + 1,
        button.disabled, button.getBoundingClientRect().bottom <= innerHeight, fields.every(el=>!el.textContent.trim() && el.getAttribute('aria-expanded')==='false')];
    });
    await shot(width+'-cudyr');
    assert.deepEqual(dims,[14,true,true,true,true,true,true,true], 'Los 14 campos y Guardar conservan su estado a '+width);
    const layout = await panel.evaluate(status => {
      const rail = status.parentElement;
      const body = rail.closest('.MuiDialogContent-root');
      const title = status.querySelector('strong');
      const field = body.querySelector('[role=combobox]');
      const label = body.querySelector('.MuiInputLabel-root');
      return {
        fillsColumn:rail.clientWidth >= 200 && status.clientWidth >= rail.clientWidth - 30,
        horizontal:title.clientHeight < parseFloat(getComputedStyle(title).lineHeight) * 1.5,
        separate:status.getBoundingClientRect().bottom <= rail.querySelector('label').getBoundingClientRect().top,
        compact:getComputedStyle(field).fontSize === '12px' && getComputedStyle(label).fontSize === '12px' &&
          field.offsetHeight === 28 && label.getBoundingClientRect().top >= field.getBoundingClientRect().top,
        fits:rail.scrollWidth <= rail.clientWidth + 1,
      };
    });
    assert.deepEqual(layout, { fillsColumn:true, horizontal:true, separate:true, compact:true, fits:true }, 'Panel del paciente a '+width);
    await controls.last().focus();
    assert.ok(await controls.last().evaluate(el => el.getBoundingClientRect().bottom <=
      document.querySelector('.MuiDialogActions-root').getBoundingClientRect().top+1), 'Última pregunta accesible a '+width);
  }
  await page.setViewportSize({width:1280,height:740});
  for (const control of [controls.first(), controls.last()]) {
    await control.evaluate(openOptions);
    const list = page.getByRole('listbox');
    assert.equal(await list.getAttribute('data-hhr-crd'),'options');
    const aligned = () => list.evaluate(el => {
      const paper = el.parentElement.getBoundingClientRect();
      const anchor = document.querySelector('[aria-controls="opts"]');
      const field = anchor.getBoundingClientRect();
      const label = anchor.closest('[data-hhr-crd="field"]').getBoundingClientRect();
      return Math.abs(paper.width - field.width) < 1 && Math.abs(paper.left - field.left) < 1 &&
        (paper.top >= field.bottom || paper.bottom <= label.top) && paper.top >= 0 &&
        paper.bottom <= document.querySelector('.MuiDialogActions-root').getBoundingClientRect().top;
    });
    assert.ok(await aligned(), 'El menú sigue el ancho del control y abre donde hay espacio');
    assert.ok(await page.getByRole('option').first().evaluate(el =>
      getComputedStyle(el).fontSize === '12px' && el.clientHeight > 35 && el.scrollWidth <= el.clientWidth));
    await list.evaluate(el => Promise.all(el.parentElement.getAnimations().map(a => a.finished)));
    await shot('options-' + await control.getAttribute('aria-labelledby'));
    await list.evaluate(el => { el.parentElement.style.left = '32px'; });
    assert.ok(await aligned(), 'Otro cálculo de posición de Rayen no desplaza el menú');
    await page.setViewportSize({width:980,height:650});
    await control.evaluate(el => el.scrollIntoView({block:'center'}));
    await list.evaluate(el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await aligned(), 'El menú abierto se adapta al estrechar la pantalla sin tapar el pie ni la etiqueta');
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.setViewportSize({width:1280,height:740});
    await control.evaluate(el => {
      el.removeAttribute('aria-controls');
      el.setAttribute('aria-expanded','false');
      el.closest('.MuiFormControl-root').querySelector('label').dataset.shrink = 'false';
      document.querySelector('.MuiMenu-root').remove();
    });
  }
  const close = page.getByRole('button',{name:'Cerrar',exact:true});
  await close.click();
  await buttons.first().click();
  await close.click();
  await buttons.last().click();
  await page.evaluate(record=>window.reads[1].resolve(record),result);
  assert.doesNotMatch(await panel.innerText(),/Profesional de prueba/);
  await page.evaluate(()=>window.reads[2].resolve({status:'unavailable'}));
  assert.match(await panel.innerText(),/No se pudo verificar/);
  assert.equal(await recovery.getAttribute('href'),'https://hospitalizado.rayensalud.cl/#/bed');
  assert.equal(await recovery.getAttribute('target'),'_blank');
  assert.equal(await recovery.getAttribute('rel'),'noopener noreferrer');
  await shot('cudyr-recovery');
  const retry = panel.getByRole('button',{name:'Reintentar'});
  assert.equal(await retry.getAttribute('type'),'button');
  await retry.click();
  assert.deepEqual(await page.evaluate(()=>window.reads.map(x=>x.encId)),['91','91','92','92']);
  await page.evaluate(()=>window.reads[3].resolve({status:'empty'}));
  assert.match(await panel.innerText(),/Sin registros/);
  assert.equal(await recovery.count(),0);
  assert.equal(await retry.count(),0);
  await close.click();
  // A nested grid and an unmarked native cell still require a trusted CRD action.
  await page.evaluate(()=>{
    const template = document.querySelector('template').content;
    for (const group of template.querySelectorAll('.MuiGrid-root > div')) {
      const wrapper = document.createElement('div');
      group.before(wrapper);
      wrapper.append(group);
    }
    document.querySelector('td[data-hhr-crd-cell]').removeAttribute('data-hhr-crd-cell');
  });
  await buttons.first().click();
  await page.evaluate(()=>window.reads[4].resolve({status:'found', source:'ficha_medico', category:'A2', recordedAt:'07-01-2026'}));
  assert.match(await panel.innerText(), /Profesional sin confirmar/);
  assert.match(await panel.innerText(), /Ficha Médica/);
  assert.equal(await page.locator('[data-hhr-crd="field"]').count(), 14);
  await page.evaluate(()=>document.querySelector('td[data-hhr-worklist-episode]').closest('tr').remove());
  assert.equal(await panel.count(), 0);
  if (await page.evaluate(() => !!window.presentation.camasReady)) {
    assert.equal(await page.evaluate(() => window.reads[3].refresh),true);
    await close.click();
    await buttons.last().click();
    await page.evaluate(() => window.reads.at(-1).resolve({status:'unavailable'}));
    await retry.waitFor();
    const wake = () => {
      window.presentation.camasReady();
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      return window.reads.map(r => [r.encId,r.refresh]);
    };
    const reads = await page.evaluate(wake);
    assert.equal(reads.length,7);
    assert.deepEqual(reads.slice(-2),[['92',false],['92',true]]);
    await page.evaluate(record => window.reads.at(-1).resolve(record),result);
    assert.match(await panel.innerText(),/Profesional de prueba/);
    assert.deepEqual(await page.evaluate(wake),reads,'Una lectura resuelta no dispara otras');
    await close.click();
    await buttons.last().click();
    await page.evaluate(() => window.reads.at(-1).resolve({status:'unavailable'}));
    await retry.waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    assert.equal(await page.evaluate(() => window.reads.length),9);
    await close.click();
    await page.evaluate(record => window.reads.at(-1).resolve(record),result);
    assert.equal(await panel.count(),0);
    assert.equal((await page.evaluate(wake)).length,9);
    await buttons.last().click();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.reads.at(-1).resolve({status:'unavailable',reason:'session'});
    });
    assert.deepEqual(await page.evaluate(() => window.reads.slice(9).map(r => r.refresh)),[false,true]);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      window.reads.at(-1).resolve({status:'unavailable',reason:'episode'});
    });
    await retry.waitFor();
    assert.match(await panel.innerText(),/este episodio/);
    assert.equal(await recovery.count(),0);
    assert.equal(await page.evaluate(() => window.reads.length),11);
    await close.click();
    await buttons.last().click();
    const partial = {...result,source:'ficha_medico',author:'',reason:'session'};
    await page.evaluate(record => window.reads.at(-1).resolve(record),partial);
    const verify = panel.getByRole('button',{name:'Verificar profesional'});
    assert.match(await panel.innerText(), /Verificando/);
    assert.match(await panel.innerText(), /B2/);
    assert.deepEqual(await page.evaluate(() => window.reads.slice(11).map(r=>r.refresh)), [false,true]);
    await page.evaluate(record => window.reads.at(-1).resolve(record),partial);
    await verify.waitFor();
    assert.equal(await recovery.count(),1);
    assert.equal((await page.evaluate(wake)).length,14);
    await page.evaluate(record => window.reads.at(-1).resolve(record),result);
    assert.match(await panel.innerText(),/Profesional de prueba/);
    assert.equal(await verify.count(),0);
    assert.equal((await page.evaluate(wake)).length,14);
    await close.click();
    await buttons.last().click();
    await page.evaluate(record => window.reads.at(-1).resolve(record),{...partial,reason:'newer'});
    await verify.click();
    assert.equal(await page.evaluate(() => window.reads.at(-1).refresh),true);
    await page.evaluate(record => window.reads.at(-1).resolve(record),result);
    assert.match(await panel.innerText(),/Profesional de prueba/);
    assert.equal(await recovery.count(),0);
    await close.click();
  }
  await page.evaluate(()=>{ window.fixtureObserver.disconnect(); window.presentation.dispose(); });
  assert.equal(await page.locator('[data-hhr-cudyr], [data-hhr-crd], .hhr-crd-last').count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
}
