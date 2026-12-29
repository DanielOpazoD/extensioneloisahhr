import assert from 'node:assert/strict';
import { desktopMedicalRound } from './medical-round-visual-fixture.mjs';
import { verifyNursingSummary } from './smoke-nursing-summary-density.mjs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const event = (id, role, category) => `<div id="${id}" class="MuiCard-root" style="background:white;border-radius:10px;margin-bottom:12px;padding:16px">
  <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">${id === 'nurse' ? 'Autora de prueba' : 'Profesional de prueba'}</span><span class="MuiCardHeader-subheader">${role}</span>
    <span class="MuiCardHeader-action">${id === 'medical-today' ? '09:10 hrs' : '10:07 hrs'}</span></div>
  <div class="MuiCardContent-root"><p class="MuiTypography-root">${category}</p><div class="MuiStack-root"><div class="MuiStack-root" style="display:flex;gap:8px">
    <p class="MuiTypography-root" style="flex:1;margin:0">${'Texto sintético para verificar el ancho de lectura de una evolución. '.repeat(8)}</p>
    <div class="MuiChip-root" style="flex:none">Etiqueta</div></div></div></div></div>`;
const group = (date, cards) => `<div class="MuiBox-root"><div class="MuiStack-root"><div class="MuiChip-root"><span class="MuiChip-label">${date}</span></div></div>${cards}</div>`;
const fixture = `
  <style>
    main { font:14px/1.5 system-ui,sans-serif; }
    .MuiCardHeader-root,.MuiCardContent-root { padding:16px; }
    .MuiCardHeader-root { display:flex;gap:12px;align-items:center;margin-bottom:10px; }
    .MuiCardHeader-subheader { font-size:12px;color:#526762; }
    .MuiCardContent-root > p { color:#0b6e66; }
    #native-summary { display:grid;grid-template-columns:1fr 1fr;gap:16px; }
    #native-summary > section { min-width:0;min-height:260px;padding:16px;background:white;border-radius:10px;box-sizing:border-box; }
    #native-history-layout { display:grid;grid-template-columns:220px minmax(0,1fr);gap:16px; }
    #native-history-layout > aside { padding:16px;background:white;align-self:start; }
    [hidden] { display:none !important; }
    @media(max-width:800px) { #native-summary,#native-history-layout { grid-template-columns:minmax(0,1fr); } }
  </style>
  <header class="MuiAppBar-root" style="position:fixed;top:48px;left:0;width:100%;height:48px;z-index:1100;background:white">
    <div class="MuiTabs-root"><div class="MuiTabs-scroller" style="overflow:hidden"><div role="tablist" style="display:flex;white-space:nowrap">
      ${[['summary','Resumen'],['antecedents','Antecedentes'],['care-plan','Plan de tratamiento'],['history','Historial'],['discharge','Alta']].map(([id,label])=>
        `<button role="tab" id="encounter-event-tab-${id}" aria-selected="${id==='summary'}">${label}</button>`).join('')}
    </div></div></div>
  </header>
  <div id="native-summary-view" style="padding-top:104px">
    <div><div class="MuiGrid-root MuiGrid-container" style="position:fixed;top:94px;width:1500px;display:flex">
      ${['Alertas','Diagnóstico','Indicaciones (Medicamento)','Procedimientos','Signos vitales','Evolución'].map(label=>
        `<div class="MuiGrid-item"><span class="MuiBadge-root"><span class="MuiTypography-caption">${label}</span></span></div>`).join('')}
    </div></div>
    <div id="native-summary">
      ${[['alertEntrySection','Alertas'],['diagnosisEntrySection','Diagnóstico'],['procedureEntrySection','Procedimientos'],['vitalSignsEntry','Signos vitales'],['nutritionOrderEntrySection','Régimen'],['restEntrySection','Reposo']].map(([id,label])=>`<section id="${id}"><h2>${label}</h2>Contenido sintético</section>`).join('')}
      <section id="freeIndicationEntrySection"><h2>Indicaciones</h2><p>Primera indicación de prueba.</p><p>Segunda indicación de prueba.</p></section>
      <section id="physicalExaminationEntry"><h2>Examen físico</h2><p>Primer registro.</p><p>Segundo registro.</p></section>
      <section id="medicationEntrySection"><div class="MuiCard-root"><div class="MuiCardHeader-root"><h2 class="MuiCardHeader-title">Fármacos</h2></div>
        <div class="MuiCardContent-root"><table><tbody><tr><td>Preparación A</td><td>Registro 1</td></tr><tr><td>Preparación B</td><td>Registro 2</td></tr></tbody></table></div>
        <div class="MuiCardActions-root"><button aria-label="Imprimir fármacos" type="button">Imprimir</button></div></div></section>
      <section id="observationEntrySection"><div id="evolution" class="MuiCard-root"><span class="MuiCardHeader-title">Evolución</span><div class="MuiCardHeader-action"></div>
        <div class="MuiCardContent-root"><div class="MuiStack-root"><div class="MuiStack-root" style="width:100%;display:flex">
          <div class="MuiBox-root" style="width:350px"><span class="MuiTypography-caption">Profesional de prueba</span><div class="MuiBox-root">${'Texto sintético de evolución que debe aprovechar todo el ancho disponible. '.repeat(28)}</div></div>
        </div></div></div></div></section>
    </div><div style="height:600px"></div>
  </div>
  <div id="native-history-view" style="padding-top:104px" hidden><div id="native-history-layout">
    <aside>Filtros nativos</aside><div id="native-timeline">
      ${group('Hoy',event('nurse','Enfermera(o)','Evolución')+event('medication','Médico','Fármacos')+event('medical-today','Médico','Evolución')+event('administration','Paramédico','Administrador de medicamentos')+event('procedure-today','Médico','Procedimientos'))}
      ${group('Ayer',event('procedure-yesterday','Médico','Procedimientos'))}
      ${group('01-01-2025',event('medical-old','Médico','Evolución'))}
    </div></div></div>`;

function bindNativeTabs(main) {
  main.querySelectorAll('[role="tab"]').forEach(tab=>tab.addEventListener('click',()=>{
    main.querySelectorAll('[role="tab"]').forEach(other=>other.setAttribute('aria-selected',String(other===tab)));
    main.querySelector('#native-summary-view').hidden=tab.id!=='encounter-event-tab-summary';
    main.querySelector('#native-history-view').hidden=tab.id!=='encounter-event-tab-history';
    window.scrollTo(0,0);
  }));
}

export const nativeFichaFixture = () =>
  `<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body><main>${fixture}</main><script>(${bindNativeTabs.toString()})(document.querySelector('main'));</script></body></html>`;

const screenshot = async (page, name) => {
  if (!process.env.HHR_VISUAL_ARTIFACT_DIR) return;
  await mkdir(process.env.HHR_VISUAL_ARTIFACT_DIR, { recursive: true });
  await page.screenshot({ path:path.join(process.env.HHR_VISUAL_ARTIFACT_DIR,name+'.png') });
};

// DEC-059, DEC-185. Use the installed extension with an intercepted medical chart and native React-style actions.
export async function verifyChartPrinter(context, origin, worker) {
  const page = await context.newPage();
  try {
    await page.goto(origin + '/dashboard/encounter-list/141121');
    await page.locator('main').evaluate((main, html) => {
      main.innerHTML = html;
      const header = main.querySelector('#medicationEntrySection .MuiCardHeader-root');
      header.insertAdjacentHTML('beforeend', '<div class="MuiCardHeader-action"><div class="MuiStack-root">' +
        '<button id="validate">Validar tratamiento</button><button class="MuiIconButton-root" aria-label="Imprimir recetón">' +
        '<svg data-testid="LocalPrintshopRoundedIcon" width="20" height="20"></svg></button></div></div>');
      header.addEventListener('click', event => { header.dataset.action = event.target.id || 'native'; });
    }, fixture);
    const meds = page.locator('#medicationEntrySection');
    const printer = meds.getByRole('button', { name:'Impresora', exact:true });
    await printer.waitFor({ timeout:6000 });
    const count = context.pages().length;
    await meds.locator('#validate').click();
    await printer.click();
    const modal = page.locator('#hhr-prescription-print-modal');
    await modal.locator('[data-rx-module="recipes"][aria-selected="true"]').waitFor({ timeout:6000 });
    assert.equal(await modal.getAttribute('data-encounter-id'), '141121');
    assert.equal(await modal.locator('#hhr-rx-tab-current').getAttribute('aria-selected'), 'true');
    assert.equal(await meds.locator('.MuiCardHeader-root').getAttribute('data-action'), 'validate');
    assert.equal(context.pages().length, count);
    await modal.locator('.hhr-rx-cancel').click();
    await modal.waitFor({ state:'detached', timeout:3000 });
    await printer.press('Enter');
    await modal.locator('#hhr-rx-tab-current[aria-selected="true"]').waitFor({ timeout:3000 });
    await modal.locator('.hhr-rx-cancel').click();
    await modal.waitFor({ state:'detached', timeout:3000 });
    if (worker) {
      // DEC-185: after SPA navigation to another episode, Chrome keeps sender.url frozen on /141121
      // while sender.tab.url tracks /289999; sendPrint must still open the viewer in /289999 and
      // refuse delivery once the tab moves away to /390000.
      await page.evaluate(() => history.pushState(null, '', '/dashboard/encounter-list/289999'));
      const spaSender = await worker.evaluate(async expectedPath => {
        const tabs = await chrome.tabs.query({ url: 'https://fichamedico.rayensalud.cl/*' });
        const tab = tabs.find(t => new URL(t.url).pathname === expectedPath);
        if (!tab) return null;
        let captured = null;
        const onProbe = (msg, sender, sendResponse) => {
          if (msg?.type !== '__HHR_SPA_PRINT_PROBE__') return;
          captured = { tab: sender.tab, frameId: sender.frameId, url: sender.url, documentId: sender.documentId };
          sendResponse({ ok: true });
          return false;
        };
        chrome.runtime.onMessage.addListener(onProbe);
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            world: 'ISOLATED',
            func: () => new Promise(res => chrome.runtime.sendMessage({ type: '__HHR_SPA_PRINT_PROBE__' }, res)),
          });
        } finally {
          chrome.runtime.onMessage.removeListener(onProbe);
        }
        return captured;
      }, '/dashboard/encounter-list/289999');
      assert.ok(spaSender && new URL(spaSender.tab.url).pathname === '/dashboard/encounter-list/289999',
        'DEC-185 · El sender MV3 refleja la ruta SPA en sender.tab.url: ' + JSON.stringify(spaSender));
      const delivered = await worker.evaluate(sender =>
        globalThis.HhrSharedUtils.sendPrint(chrome, sender, btoa('%PDF-1.4\n%%EOF')), spaSender);
      assert.equal(delivered?.ok, true, 'DEC-185 · sendPrint abre la receta tras navegar por SPA sin F5: ' + JSON.stringify(delivered));
      await page.locator('dialog[open][aria-label="Documento para imprimir"]').waitFor({ timeout: 3000 });
      await page.evaluate(() => history.pushState(null, '', '/dashboard/encounter-list/390000'));
      await page.locator('dialog[open][aria-label="Documento para imprimir"]').waitFor({ state: 'detached', timeout: 3000 });
      const blocked = await worker.evaluate(sender =>
        globalThis.HhrSharedUtils.sendPrint(chrome, sender, btoa('%PDF-1.4\n%%EOF')), spaSender);
      assert.ok(blocked?.error, 'DEC-185 · Un PDF cuya ficha ya cambió a otro episodio sigue bloqueado: ' + JSON.stringify(blocked));
      assert.equal(await page.locator('dialog[open][aria-label="Documento para imprimir"]').count(), 0);
    }
  } finally {
    await page.close();
  }
}

export const verifyNativeFicha = async (page, worker) => {
  const original = await page.locator('main').innerHTML();
  const viewport = page.viewportSize();
  await page.locator('main').evaluate((main, html) => {
    main.innerHTML=html; main.style.background='#f3f5f4';
  },fixture);
  await page.locator('main').evaluate(bindNativeTabs);
  for(const width of [1366,1280,840,707,390]) {
    await page.setViewportSize({width,height:width === 1366 ? 768 : 900});
    await page.getByRole('tab',{name:'Resumen',exact:true}).click();
    await page.locator('[data-hhr-ficha-sections]').waitFor();
    const link=page.locator('[data-hhr-ficha-link]').filter({hasText:'Evolución'});
    if (width === 1280) {
      // What Eloísa draws takes this view in the frame that paints it: a section is never seen first as
      // Eloísa drew it. Read once that frame is over, long before the slower pass of the bar would run.
      const presented = await page.locator('#procedureEntrySection').evaluate(el => new Promise(done => {
        const drawn = el.cloneNode(true);
        drawn.removeAttribute('data-hhr-ficha-summary-card');
        el.replaceWith(drawn);
        requestAnimationFrame(() => {
          const after = new MessageChannel();
          after.port1.onmessage = () => done(drawn.hasAttribute('data-hhr-ficha-summary-card'));
          after.port2.postMessage(0);
        });
      }));
      assert.equal(presented, true, 'Un apartado recién dibujado toma la forma de la vista en el mismo cuadro');
      // Eloísa also draws inside the frame itself, after this view's turn in it. The section then changes the
      // size of the page, and it is presented before that frame is painted, not in the next one.
      const late = await page.locator('#procedureEntrySection').evaluate(el => new Promise(done => {
        requestAnimationFrame(() => {
          const drawn = el.cloneNode(true);
          drawn.removeAttribute('data-hhr-ficha-summary-card');
          const record = Object.assign(document.createElement('p'), {textContent:'Registro de prueba que llega dentro del cuadro.'});
          drawn.append(record);
          el.replaceWith(drawn);
          const after = new MessageChannel();
          // The section goes back to the content the checks below read.
          after.port1.onmessage = () => { const presented = drawn.hasAttribute('data-hhr-ficha-summary-card'); record.remove(); done(presented); };
          after.port2.postMessage(0);
        });
      }));
      assert.equal(late, true, 'Un apartado que Eloísa dibuja dentro del cuadro también toma la forma de la vista antes de pintarse');
      // A replacement inside a fixed-height row does not trigger a normal resize. Queue the
      // next sample before the mutation observer can request its next animation frame.
      const sameSize = await page.locator('#procedureEntrySection').evaluate(el => new Promise(done => {
        const drawn = el.cloneNode(true);
        drawn.removeAttribute('data-hhr-ficha-summary-card');
        const main = el.closest('main');
        const height = main.style.height;
        main.style.height = getComputedStyle(main).height;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          el.replaceWith(drawn);
          requestAnimationFrame(() => {
            const ready = drawn.hasAttribute('data-hhr-ficha-summary-card');
            main.style.height = height;
            done(ready);
          });
        }));
      }));
      assert.equal(sameSize, true, 'La tarjeta repuesta se pinta en Compacto aunque la ficha conserve su altura');
      // Replace the entire grid, then mount an already expanded pencil outside it.
      // Neither operation resizes the fixed viewport or inserts a card in the old grid.
      const redraw = await page.locator('#native-summary').evaluate(async grid => {
        const frame = () => new Promise(requestAnimationFrame);
        const main = grid.closest('main');
        const height = main.style.height;
        main.style.height = getComputedStyle(main).height;
        const next = grid.cloneNode(false);
        next.removeAttribute('data-hhr-ficha-summary-grid');
        const pencil = document.createElement('div');
        pencil.className = 'MuiSpeedDial-root';
        pencil.innerHTML = '<button aria-controls="summarybuttonform-actions" aria-expanded="true">Acciones</button>' +
          '<div id="summarybuttonform-actions" role="menu" class="MuiSpeedDial-actions"></div>';
        await frame();
        await frame();
        next.append(...grid.childNodes);
        grid.replaceWith(next);
        await frame();
        const ready = next.hasAttribute('data-hhr-ficha-summary-grid');
        await frame();
        main.append(pencil);
        await frame();
        const state = pencil.lastElementChild.dataset.hhrSummaryActions;
        pencil.remove();
        main.style.height = height;
        return [ready, state];
      });
      assert.deepEqual(redraw, [true, 'open'], 'Resumen y lápiz conservan el formato desde el primer cuadro');
      // A section left without records stays in view: nothing folds it and no button unfolds it.
      const optional = page.locator('#procedureEntrySection');
      await optional.evaluate(el => el.lastChild.textContent = 'Sin registros');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await optional.isVisible(), true);
      assert.equal(await page.getByRole('button', { name:/vacías/i }).count(), 0);
      await optional.evaluate(el => el.lastChild.textContent = 'Procedimiento de prueba');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    // The optional count arrives via IntersectionObserver, after layout. Do not race it
    // on a busy runner. The frame-by-frame checks above still run without this wait.
    await page.locator('#medicationEntrySection h2[data-hhr-visible-medications]').waitFor({ state:'attached', timeout:2000 });
    const summaryLayout = await page.evaluate(() => {
      const grid = document.querySelector('[data-hhr-ficha-summary-grid]');
      const section = document.getElementById('observationEntrySection');
      const firstTop = grid.firstElementChild.getBoundingClientRect().top;
      const firstRow = [...grid.children].filter(item => Math.abs(item.getBoundingClientRect().top - firstTop) < 1);
      const medium = document.getElementById('freeIndicationEntrySection');
      const meds = document.getElementById('medicationEntrySection');
      const print = meds.querySelector('button').getBoundingClientRect();
      const heading = meds.querySelector('h2').getBoundingClientRect();
      return { columns:firstRow.length, width:grid.clientWidth, gap:parseFloat(getComputedStyle(grid).columnGap), mediumWidth:medium.offsetWidth,
        sameHeader:print.top < heading.bottom && print.bottom > heading.top,
        count:meds.querySelector('h2').dataset.hhrVisibleMedications, medsWidth:meds.offsetWidth,
        evolutionWidth:section.getBoundingClientRect().width, cardHeight:document.getElementById('diagnosisEntrySection').offsetHeight };
    });
    assert.equal(summaryLayout.columns, width >= 1100 ? 3 : width >= 800 ? 2 : 1);
    assert.ok(Math.abs(summaryLayout.medsWidth-summaryLayout.width)<2);
    assert.equal(summaryLayout.count,'2');
    assert.equal(summaryLayout.sameHeader,true);
    if (width >= 1100) assert.ok(Math.abs(summaryLayout.mediumWidth - (summaryLayout.width - summaryLayout.gap) / 2) < 2);
    assert.ok(summaryLayout.cardHeight < 180, 'La tarjeta breve sigue reservando altura vacía');
    assert.ok(Math.abs(summaryLayout.evolutionWidth-summaryLayout.width) < 2);
    await link.focus();
    if (width === 707) {
      // Resizing or returning from Historial can move the native header before our next animation frame.
      const result = await link.evaluate(async el => {
        const header = document.querySelector('.MuiAppBar-root');
        const original = header.style.top;
        try {
          header.style.top = '18px';
          window.dispatchEvent(new Event('resize'));
          el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const node = document.getElementById(el.dataset.hhrFichaLink);
          const rail = el.closest('[data-hhr-ficha-sections]');
          return { gap:node.getBoundingClientRect().top-rail.getBoundingClientRect().bottom, active:el.getAttribute('aria-current') };
        } finally {
          header.style.top = original;
          window.dispatchEvent(new Event('resize'));
        }
      });
      assert.equal(result.active,'location');
      assert.ok(Math.abs(result.gap - 12) < 2, 'El salto debe alinearse con el borde actual de la barra');
    }
    await link.press('Enter');
    await page.waitForFunction(()=>document.querySelector('[data-hhr-ficha-link][aria-current="location"]')?.textContent==='Evolución');
    const geometry=await page.evaluate(()=>{
      const row=document.querySelector('[data-hhr-ficha-sections]').getBoundingClientRect();
      const block=document.querySelector('[data-hhr-evolution-block]'), rect=block.getBoundingClientRect();
      const target=document.querySelector('#observationEntrySection').getBoundingClientRect();
      return {rowRight:row.right,rowBottom:row.bottom,rowTop:row.top,targetTop:target.top,width:rect.width,parentWidth:block.parentElement.getBoundingClientRect().width,bodyWidth:document.documentElement.scrollWidth};
    });
    assert.ok(Math.abs(geometry.width-geometry.parentWidth)<2,`Unused evolution width at ${width}px`);
    assert.ok(geometry.rowRight<=width+1 && geometry.bodyWidth<=width+1,`Native navigation overflows at ${width}px`);
    assert.ok(geometry.targetTop>=geometry.rowBottom-1,`Section hidden under navigation at ${width}px`);
    if(width===1280) {
      await page.locator('[data-hhr-ficha-section-slot]').evaluate(e=>{e.style.width='70%';});
      await page.waitForFunction(()=>document.querySelector('[data-hhr-ficha-sections]').getBoundingClientRect().width<innerWidth*.75);
      await page.locator('[data-hhr-ficha-section-slot]').evaluate(e=>{e.style.removeProperty('width');});
      await page.waitForFunction(()=>document.querySelector('[data-hhr-ficha-sections]').getBoundingClientRect().width>innerWidth*.9);
    }
    await screenshot(page,'ficha-evolucion-'+width);
    if (width === 1366) {
      await page.locator('#evolution').getByRole('button',{name:'Ver evoluciones'}).click();
      // On the Resumen the button opens the reader of evolutions. Historial stays one step away.
      await page.getByRole('dialog',{name:'Evoluciones del episodio'}).getByRole('button',{name:'Ver en Historial',exact:true}).click();
      const authors = page.getByRole('group',{name:'Evoluciones por profesional'});
      const visibleCards = page.locator('#native-timeline .MuiCard-root:visible');
      await authors.getByRole('button',{name:'Todos'}).waitFor();
      assert.equal(await visibleCards.count(),3);
      await authors.getByRole('button',{name:'Autora de prueba'}).click();
      assert.deepEqual(await visibleCards.evaluateAll(cards => cards.map(card => card.id)),['nurse']);
      await page.getByRole('button',{name:'Historial completo',exact:true}).click();
      assert.equal(await visibleCards.count(),7);
    } else {
      await page.getByRole('tab',{name:'Historial',exact:true}).click();
    }
    const toolbar=page.locator('#hhr-history-date-navigation');
    const date=toolbar.getByRole('combobox',{name:'Fecha del historial'});
    await date.waitFor();
    const inline = await toolbar.evaluate(host => {
      const row = host.parentElement;
      const history = row.querySelector('#encounter-event-tab-history').getBoundingClientRect();
      const discharge = row.querySelector('#encounter-event-tab-discharge').getBoundingClientRect();
      const scroller = row.closest('.MuiTabs-scroller').getBoundingClientRect();
      const dates = host.getBoundingClientRect();
      return dates.left >= history.right && dates.left - history.right <= 10 && dates.right <= discharge.left &&
        dates.top >= history.top - 1 && dates.bottom <= history.bottom + 1 &&
        dates.left >= scroller.left && dates.right <= scroller.right + 1;
    });
    assert.ok(inline, `Date controls not visible next to Historial at ${width}px`);
    const layout = await page.locator('#medical-today').evaluate(card => {
      const bounds = selector => card.querySelector(selector).getBoundingClientRect();
      const clock = bounds('.MuiCardHeader-action'), category = bounds('.MuiCardContent-root > p'), who = bounds('.MuiCardHeader-title');
      return { compact:card.hasAttribute('data-hhr-history-inline'), inline:clock.left < category.left && category.left < who.left &&
        clock.bottom > category.top && category.bottom > who.top };
    });
    assert.ok(layout.compact);
    if(width >= 800) assert.ok(layout.inline);
    assert.equal(await date.locator('option').count(),3);
    if (width === 1366) {
      const divider = page.locator('#native-timeline > .MuiBox-root').first().locator(':scope > :first-child');
      await page.evaluate(() => window.scrollBy(0,180));
      await page.waitForFunction(() => {
        const divider=document.querySelector('#native-timeline > .MuiBox-root > :first-child').getBoundingClientRect();
        // The date stays under the fixed bar that holds the tabs, not under the bar's own padding.
        const rail=document.querySelector('[data-hhr-history-rail]');
        const bar=rail.closest('.MuiAppBar-root') || rail;
        return Math.abs(divider.top-Math.max(rail.getBoundingClientRect().bottom,bar.getBoundingClientRect().bottom))<2;
      }).catch(async error => {
        const geometry = await page.evaluate(() => {
          const divider=document.querySelector('#native-timeline > .MuiBox-root > :first-child'), rail=document.querySelector('[data-hhr-history-rail]');
          return { divider:divider.getBoundingClientRect().top, rail:rail.getBoundingClientRect().bottom, bar:rail.closest('.MuiAppBar-root')?.getBoundingClientRect().bottom,
            position:getComputedStyle(divider).position, top:getComputedStyle(divider).top, scrollY };
        });
        throw new Error('The date of the day did not stay under the tabs: '+JSON.stringify(geometry),{cause:error});
      });
      assert.equal(await divider.innerText(),'Hoy');
      await page.evaluate(() => window.scrollTo(0,0));
    }
    assert.equal(await toolbar.getByRole('button').count(),2);
    assert.equal(await toolbar.locator('[data-filter],[role="status"]').count(),0);
    assert.equal(await page.locator('#native-timeline .MuiCard-root').count(),7);
    await date.selectOption('2');
    await page.waitForFunction(()=>document.querySelector('#hhr-history-date-navigation')?.shadowRoot?.querySelector('select')?.value==='2').catch(async error=>{
      const geometry=await page.evaluate(()=>({ width:innerWidth,height:innerHeight,scrollY,scrollHeight:document.scrollingElement.scrollHeight,
        selected:document.querySelector('#hhr-history-date-navigation')?.shadowRoot?.querySelector('select')?.value,
        groups:[...document.querySelectorAll('#native-timeline > .MuiBox-root')].map(e=>({top:e.getBoundingClientRect().top,height:e.getBoundingClientRect().height})),
        toolbar:document.querySelector('#hhr-history-date-navigation')?.getBoundingClientRect().toJSON() }));
      throw new Error('Date jump did not settle: '+JSON.stringify(geometry),{cause:error});
    });
    await page.waitForFunction(()=>{
      const host=document.querySelector('#hhr-history-date-navigation'),r=host.getBoundingClientRect();
      const controls=host.shadowRoot.querySelector('nav').getBoundingClientRect();
      const operations=document.querySelector('#hhr-clinical-operations-bar').getBoundingClientRect();
      const overlaps=controls.left<operations.right && controls.right>operations.left &&
        controls.top<operations.bottom && controls.bottom>operations.top;
      return r.top>=0 && r.bottom<=innerHeight && r.height<=44 && r.width<=270 && host.scrollWidth<=host.clientWidth+1 && !overlaps;
    });
    await screenshot(page,'ficha-historial-'+width);
    const text=page.locator('#medical-today [data-hhr-evolution-text]');
    assert.ok(await text.evaluate(e=>Math.abs(e.getBoundingClientRect().width-e.parentElement.getBoundingClientRect().width)<2));
  }
  await page.getByRole('tab',{name:'Resumen',exact:true}).click();
  await page.locator('#native-summary').evaluate(grid => {
    const pair = document.createElement('div');
    const left = document.createElement('div'), right = document.createElement('div');
    grid.before(pair);
    pair.append(left, right);
    left.append(document.getElementById('alertEntrySection'));
    right.append(document.getElementById('observationEntrySection'));
    const table = grid.querySelector('#medicationEntrySection table');
    table.innerHTML = '<tbody><tr><td style="padding:16px">Registro de prueba</td><td style="padding:16px"><button class="MuiIconButton-root" aria-label="Abrir" style="padding:12px"><svg width="24" height="24"></svg></button></td></tr></tbody>';
    document.getElementById('freeIndicationEntrySection').append(table.cloneNode(true));
  });
  const pair = page.locator('[data-hhr-ficha-reading-pair]');
  await pair.waitFor();
  for (const width of [1366,390]) {
    await page.setViewportSize({width,height:768});
    const [alerts, evolution] = await pair.locator(':scope > *').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert.ok(evolution.top >= alerts.bottom && evolution.right <= width && Math.abs(evolution.width - alerts.width) < 2);
    for (const id of ['medicationEntrySection','freeIndicationEntrySection']) {
      const row = page.locator('#'+id+' tbody tr').first();
      assert.ok((await row.boundingBox()).height <= 34);
      assert.equal((await row.locator('.MuiIconButton-root').boundingBox()).height,24);
      assert.equal((await row.locator('svg').boundingBox()).height,16, 'Un ícono de fila mide 16 px, como todos los de la ficha');
    }
  }
  await page.setViewportSize({width:1366,height:768});
  await page.locator('#alertEntrySection').evaluate(section => {
    section.innerHTML = '<h2>Alertas</h2><div role="alert">Alerta A</div><div role="alert">Alerta B</div>';
  });
  await page.waitForFunction(() => {
    const [a,e] = [...document.querySelector('[data-hhr-ficha-reading-pair]').children].map(el => el.getBoundingClientRect());
    return e.width > a.width*2 && Math.abs(e.top-a.top)<1;
  });
  await page.locator('#vitalSignsEntry').evaluate(el => {
    el.innerHTML = '<h2>Signos vitales</h2><table><thead><tr><th>Signo</th><th>Valor</th><th>Unidad</th><th>Hora</th></tr></thead>' +
      '<tbody><tr><td>FC</td><td>74</td><td>lpm</td><td>09:45</td></tr><tr><td>FR</td><td>16</td><td>rpm</td><td>08:25</td></tr></tbody></table>';
  });
  const strip = page.locator('.hhr-ficha-vitals');
  await strip.waitFor();
  assert.deepEqual(await strip.locator('dd').allTextContents(),['74 lpm09:45','16 rpm08:25']);
  const nativeVitals = page.locator('#vitalSignsEntry table');
  assert.equal(await nativeVitals.isVisible(),false);
  await strip.getByRole('button',{name:'Ver registros'}).press('Enter');
  assert.equal(await nativeVitals.isVisible(),true);
  await nativeVitals.evaluate(table => {
    table.insertAdjacentHTML('beforebegin','<style>#vitalSignsEntry tr[data-filtered]{display:none}' +
      '#vitalSignsEntry tbody tr:nth-child(3){visibility:hidden}' +
      '#vitalSignsEntry tbody tr:first-child td:nth-child(2){color:rgb(151, 12, 44)}' +
      '#vitalSignsEntry tbody tr:first-child td:nth-child(2)::before{content:"!"}' +
      '#vitalSignsEntry tbody tr:first-child td:nth-child(2)::after{content:"↑"}</style>');
    table.innerHTML = '<thead><tr><th>Signo</th><th>Valor</th><th>Fecha y hora</th><th>Autor</th></tr></thead><tbody>' +
      '<tr><td>FC</td><td>81</td><td>25-11-2026 09:00</td><td>Profesional A</td></tr>' +
      '<tr data-filtered><td>FC</td><td>110</td><td>25-11-2026 22:00</td><td>Profesional B</td></tr>' +
      '<tr><td>FR</td><td>21</td><td>25-11-2026 18:00</td><td>Profesional C</td></tr>' +
      '<tr><td>FR</td><td>17</td><td>25-11-2026 09:10</td><td>Profesional D</td></tr></tbody>';
  });
  await nativeVitals.locator('[data-hhr-vital-older]').waitFor();
  assert.deepEqual(await nativeVitals.locator('[data-hhr-vital-older]').allTextContents(), ['25-11-2026 09:00']);
  assert.equal(await strip.count(),0);
  const result = nativeVitals.locator('tbody tr:first-child td:nth-child(2)');
  assert.deepEqual(await result.evaluate(el => [getComputedStyle(el).color,
    getComputedStyle(el,'::before').content,getComputedStyle(el,'::after').content]), ['rgb(151, 12, 44)','"!"','"↑"']);
  assert.equal(await nativeVitals.locator('tbody tr:visible').count(),2);
  await page.locator('#medicationEntrySection table').evaluate(table => {
    table.innerHTML = '<thead><tr><th>Hora</th><th>Fármaco</th><th>Posología</th><th>Indicaciones específicas</th><th>Acciones</th></tr></thead>' +
      '<tbody><tr><td>09:00</td><td>Preparación sintética</td><td>Texto de prueba</td><td>Instrucciones de prueba con espacio para la lectura</td><td><button>Abrir</button></td></tr></tbody>';
  });
  const narrow = page.locator('#medicationEntrySection th[data-hhr-reading="narrow"]');
  await narrow.first().waitFor();
  assert.deepEqual(await narrow.allTextContents(),['Hora','Acciones']);
  const widths = await page.locator('#medicationEntrySection tbody td').evaluateAll(cells => cells.map(cell => cell.offsetWidth));
  assert.ok(widths[3] > widths[0] && widths[3] > widths[4]);
  await page.getByRole('tab',{name:'Historial',exact:true}).click();
  const firstNote = page.locator('#nurse');
  await firstNote.evaluate(note => {
    const other = note.cloneNode(true); other.id = 'second-evolution';
    note.after(other);
  });
  const second = page.locator('#second-evolution[data-hhr-history-inline="evolution"]');
  await second.waitFor();
  assert.equal(await second.evaluate(el => getComputedStyle(el).borderTopWidth),'1px');
  for (const note of [firstNote,second]) {
    const geometry = await note.evaluate(el => {
      const top = sel => el.querySelector(sel).getBoundingClientRect().top;
      return [top('.MuiCardHeader-action'),top('.MuiCardHeader-title'),top('.MuiCardHeader-subheader'),top('.MuiCardContent-root > .MuiStack-root')];
    });
    assert.ok(Math.max(...geometry.slice(0,3))-Math.min(...geometry.slice(0,3)) < 6);
    assert.ok(geometry[3] > Math.max(...geometry.slice(0,3)));
  }
  // Native filtering still controls the available dates and events.
  const toolbar=page.locator('#hhr-history-date-navigation');
  await page.locator('#native-timeline').evaluate((node,html)=>{node.innerHTML=html;},group('Hoy',event('only-procedure','Médico','Procedimientos')));
  await page.waitForFunction(()=>document.querySelector('#hhr-history-date-navigation')?.shadowRoot?.querySelector('select')?.options.length===1);
  assert.equal(await page.locator('#only-procedure').isVisible(),true);
  await page.getByRole('tab',{name:'Resumen',exact:true}).click();
  await toolbar.waitFor({state:'detached'});
  assert.equal(await page.locator('[data-hhr-history-filtered]').count(),0);
  await verifyNursingSummary(page, worker);
  // Load the native-shaped medical cards through the installed extension, including
  // their text-node labels and empty React caption boxes.
  const medical = await page.context().newPage();
  try {
    await medical.setViewportSize({width:1280,height:800});
    const longNote = 'Se revisaron las observaciones del turno de prueba. '.repeat(30) + 'Referencia' + 'ABC'.repeat(46);
    const medicalWithLongNote = desktopMedicalRound.replace('Paciente de simulación en control de ronda.',longNote);
    await medical.route(page.url(), route => route.fulfill({contentType:'text/html',body:medicalWithLongNote}));
    await medical.goto(page.url());
    const measurements = medical.locator('section#vitalSignsEntry [data-hhr-reading="vital-value"]');
    await measurements.nth(8).waitFor();
    assert.equal(await measurements.count(),9);
    const tops = await medical.locator('.vitals-grid > *').evaluateAll(tiles =>
      tiles.map(tile => Math.round(tile.getBoundingClientRect().top)));
    assert.deepEqual([...new Set(tops)].map(top => tops.filter(t => t === top).length), [1,2,2,2,2],
      'Los signos vitales ocupan dos columnas bajo la presión, sin dejar una medición aislada al final (DEC-163)');
    assert.equal(await medical.locator('#estimatedDischargeSection').isVisible(),false);
    const handoff = medical.locator('#shiftChangeObservation');
    const disclosure = medical.locator('#evolution button[data-hhr-note-disclosure]');
    const noteBody = medical.locator('#evolution .MuiBox-root > .MuiTypography-caption');
    await medical.waitForFunction(() => document.querySelector('#evolution button[data-hhr-note-disclosure]')?.getAttribute('aria-expanded') === 'true');
    assert.ok((await noteBody.textContent()).includes(longNote), 'La nota íntegra debe quedar visible al entrar');
    let closed;
    for (const expanded of [false,true]) {
      // The view does not draw the control that folds the note. Eloísa's own is pressed as the host would.
      if (!expanded) await medical.waitForFunction(() => getComputedStyle(document.querySelector('#evolution button[data-hhr-note-disclosure]')).visibility === 'hidden');
      await disclosure.evaluate(el => el.click());
      await medical.waitForFunction(open => document.querySelector('#evolution [data-hhr-note-disclosure]')?.getAttribute('aria-expanded') === String(open),expanded);
      assert.equal((await noteBody.textContent()).includes(longNote),expanded);
      const boxes = await medical.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
        return {note:box('#evolution'),vitals:box('section#vitalSignsEntry'),handoff:box('#shiftChangeObservation'),alerts:box('#alerts')};
      });
      assert.ok(boxes.note.width > boxes.handoff.width && boxes.note.right <= boxes.handoff.left + 1);
      assert.ok(Math.abs(boxes.handoff.left-boxes.alerts.left) < 2 && Math.abs(boxes.handoff.right-boxes.alerts.right) < 2 &&
        boxes.alerts.top >= boxes.handoff.bottom - 1, JSON.stringify({expanded, boxes}));
      // DEC-163. Even when history is unavailable the three cards keep their edges on native disclosure.
      assert.ok(Math.abs(boxes.note.right-boxes.vitals.left) < 2 && Math.abs(boxes.vitals.right-boxes.alerts.left) < 3 &&
        Math.abs(boxes.vitals.top-boxes.note.top) < 2 && Math.abs(boxes.vitals.bottom-boxes.note.bottom) < 2, JSON.stringify({expanded, boxes}));
      if (!expanded) closed = boxes;
      else {
        for (const key of Object.keys(boxes)) {
          assert.equal(boxes[key].x,closed[key].x);
          assert.equal(boxes[key].width,closed[key].width);
        }
        // Beside the side column the note keeps one height, whatever the length of its text.
        assert.ok(boxes.note.height >= closed.note.height);
        assert.ok(await noteBody.evaluate(text => {
          const view = text.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(text);
          return [...range.getClientRects()].every(line => line.left >= view.left - 1 && line.right <= view.right + 1 &&
            line.bottom <= view.top + text.scrollHeight + 1);
        }), 'Cada línea debe caber en el área de lectura, incluida la referencia sin espacios');
        await noteBody.focus();
        await noteBody.press('End');
        await medical.waitForFunction(() => {
          const note = document.querySelector('#evolution [data-hhr-note-text]');
          return note && note.scrollHeight - note.clientHeight - note.scrollTop < 2;
        });
      }
    }
    const notices = await medical.locator('#alerts .alerts-list').boundingBox();
    const alertForm = await medical.locator('#alerts form').boundingBox();
    assert.ok(alertForm.y >= notices.y + notices.height - 1,
      'En el lateral estrecho las acciones de Alertas deben quedar debajo de los avisos');
    const openHandoff = handoff.locator('[data-hhr-entry-open]');
    assert.ok(await openHandoff.isVisible());
    await openHandoff.click();
    const draft = handoff.getByRole('textbox');
    assert.ok(await draft.evaluate(el => el === document.activeElement));
    await draft.fill('Borrador ficticio');
    const history = medical.getByRole('button',{name:/ver historial completo/i});
    await history.press('Enter');
    await medical.getByRole('dialog',{name:'Historial de signos'}).waitFor();
    await medical.keyboard.press('Escape');
    assert.equal(await history.evaluate(el => document.activeElement === el),true);
    assert.equal(await draft.inputValue(),'Borrador ficticio');
    const alertSection = medical.locator('#alertEntrySection');
    const openAlert = alertSection.locator('[data-hhr-entry-open]');
    assert.ok(await openAlert.isVisible());
    await openAlert.press('Enter');
    const alertDraft = alertSection.getByRole('textbox',{name:'Nueva alerta'});
    assert.ok(await alertDraft.evaluate(el => el === document.activeElement));
    await alertDraft.fill('Alerta ficticia');
    const toggle = alertSection.getByRole('checkbox',{name:'No reanimación',exact:true});
    const visits = alertSection.getByRole('checkbox', {name:'Gestión de Visitas'});
    const toggleCaption = () => toggle.evaluate(box => getComputedStyle(box.closest('label'),'::after').content);
    assert.equal(await toggle.isChecked(),false);
    assert.equal(await toggleCaption(),'none','Sin leyenda adicional cuando está desactivado (DEC-166)');
    await toggle.press('Space');
    assert.equal(await toggle.isChecked(),true);
    assert.match(await toggleCaption(),/Marcado/);
    assert.equal(await visits.isChecked(),false);
    await visits.press('Space');
    const visitDraft = alertSection.getByRole('textbox',{name:'Observación de visita'});
    assert.equal(await visitDraft.inputValue(),'Alerta ficticia');
    assert.ok(await visitDraft.evaluate(el => document.activeElement === el));
    await visits.press('Space');
    assert.equal(await visits.isVisible(),true);
    assert.equal(await draft.inputValue(),'Borrador ficticio');
    assert.equal(await alertDraft.inputValue(),'Alerta ficticia');
    assert.equal(await handoff.getByRole('textbox',{name:'Observación de entrega'}).count(),1);
    for (const [section, action] of [[handoff,'Agregar a entrega'],[alertSection,'Agregar alerta']]) {
      const button = section.getByRole('button',{name:action,exact:true});
      assert.ok(await button.evaluate(el => el.form && el.textContent.trim() === 'Agregar' && el.disabled));
      // Enable the fixture's native submit and observe its destination locally.
      await button.evaluate(el => {
        el.form.addEventListener('submit', event => {
          event.preventDefault();
          if (event.submitter === el) el.form.dataset.submitted = el.form.querySelector('input:not([type=checkbox])').value;
        }, {once:true});
        el.disabled = false;
      });
      await button.press('Enter');
      assert.equal(await section.locator('form').getAttribute('data-submitted'),await section.getByRole('textbox').inputValue());
    }
    const older = medical.locator('.tile [data-hhr-vital-older]');
    assert.equal(await older.count(),1);
    assert.equal(await older.innerText(),'4 horas');
    const ageWeight = locator => locator.evaluate(el => Number(getComputedStyle(el,'::after').fontWeight));
    const recent = medical.locator('.tile [data-hhr-vital-elapsed]').first();
    // The age of a measurement reads regular, the older one too (owner, 28-11-2026).
    assert.ok(await ageWeight(older) < 600 && await ageWeight(recent) < 600);
    // A value out of range reads in the ink of every value: the owner asked for the signs without red.
    assert.equal(await medical.locator('.vitals-grid [style*="color"]').evaluate(el => getComputedStyle(el).color),'rgb(33, 33, 33)');
    // A nursing round can lack the section rail. The round itself is then the only
    // reliable marker, including when React replaces the outer stack (DEC-118).
    const nursing = await readFile(new URL('./fixtures/eloisa/resumen-enfermeria.html', import.meta.url), 'utf8');
    const layout = await medical.locator('main').evaluate(async (main, html) => {
      const frame = () => new Promise(requestAnimationFrame);
      const stack = new DOMParser().parseFromString(html, 'text/html').querySelector('main > .MuiStack-root');
      const grid = parent => parent.querySelector('#evolution').closest('.MuiGrid-container');
      const measure = () => {
        const card = main.querySelector('#evolution');
        return [grid(main).dataset.hhrRound,card.offsetWidth,card.offsetHeight];
      };
      main.style.height = '720px';
      main.style.overflow = 'auto';
      main.replaceChildren(stack.cloneNode(true));
      const samples = [];
      for (const outer of [false,true]) {
        for (let i=0; i<6; i++) await frame();
        samples.push(measure());
        if (outer) main.replaceChildren(stack.cloneNode(true));
        else grid(main).replaceWith(grid(stack).cloneNode(true));
        await frame();
        samples.push(measure());
      }
      return samples;
    },nursing.match(/<main\b[\s\S]*?<\/main>/)[0]);
    assert.equal(layout[0][0],'frame');
    for (const sample of layout) assert.deepEqual(sample,layout[0],'La ronda de Enfermería conserva sus columnas desde el primer cuadro');
  } finally {
    await medical.close();
  }
  await page.locator('main').evaluate((main,html)=>{main.innerHTML=html;main.style.removeProperty('background');},original);
  await page.setViewportSize(viewport);await page.evaluate(()=>window.scrollTo(0,0));
};
