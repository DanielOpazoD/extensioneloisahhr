import assert from 'node:assert/strict';
import path from 'node:path';
import { mountFicha, settle } from './ficha-capture-harness.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';

// Native MUI portal with a focus boundary, a shadow measuring textarea and a synthetic Syslab response.
export async function checkEvolutionWorkspace(browser, assets, directory) {
  const page = await browser.newPage({viewport:{width:1488, height:833}, locale:'es-CL', timezoneId:'Pacific/Easter'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  try {
    await page.route('**/*', r => r.fulfill({body:''}));
    await page.goto('https://fichamedico.rayensalud.cl/dashboard/encounter-list/1');
    await page.setContent(summaryPage());
    await page.evaluate(() => {
      const grid = document.querySelector('.vitals-grid');
      const ear = grid.children[3].cloneNode(true);
      ear.querySelector('.MuiTypography-root').firstChild.nodeValue = 'Tº oído';
      grid.append(ear);
      const insulin = grid.children[8].cloneNode(true);
      insulin.querySelector('.MuiTypography-root').firstChild.nodeValue = 'Insulina / Cuadrante';
      insulin.querySelector('h5').textContent = '8UIC/bi';
      grid.append(insulin);
    });
    await mountFicha(page, assets);
    await page.addScriptTag({content:await assets.source('contratos/message-contract.js')});
    await page.addScriptTag({content:await assets.source('clinico/clinical-checklist-actions.js')});
    await page.evaluate(() => {
      window.chrome ||= {}; window.chrome.runtime ||= {id:'test'};
      window.chrome.runtime.getURL = () => 'about:blank';
      window.chrome.storage = {
        onChanged:{addListener(){}},
        local:{get:async key => ({[key]:window.scalesEnabled}), set:async data => { window.scalesEnabled = data['hhr-clinical-checklists-enabled']; }},
      };
      window.scaleRequests = [];
      window.chrome.runtime.sendMessage = async ({request,encId,type}) => {
        if (type !== 'RAYEN_CLINICAL_CHECKLIST') return;
        window.scaleRequests.push(request.action);
        return {episode:encId,actor:'test',document:'TEST-X',patientName:'Persona de prueba',patientBirthDate:window.fixtureBirthDate || '1950-01-01'};
      };
      window.HhrChecklistDialog = {};
      window.HhrNurseTemplatesChannel = {ask:async () => ({items:[{title:'Control',body:'Texto de prueba',id:'abc123456'}]})};
    });
    for (const part of ['nurse-templates-model','nurse-templates-clinical','hhr-nurse-templates-fields',
      'hhr-nurse-templates-styles','hhr-nurse-templates-tokens','hhr-nurse-templates-insert',
      'hhr-nurse-templates-confirm','hhr-nurse-templates-manager','hhr-nurse-templates-picker','hhr-nurse-templates-entry']) {
      await page.addScriptTag({content:await assets.source('plantillas/'+part+'.js')});
    }
    await page.addStyleTag({content:`
      .fixture-writing { position:fixed; inset:0; z-index:1300; pointer-events:none }
      .fixture-writing .MuiBackdrop-root { position:fixed; inset:0 }
      .fixture-writing .MuiDialog-container { display:flex; align-items:center; justify-content:center; height:100% }
      .fixture-writing .custom-dialog-paper { position:fixed; right:0; bottom:0; pointer-events:auto; z-index:1301;
        margin:16px 32px; width:720px; height:80%; max-width:900px }
      .fixture-writing .MuiDialogContent-root { display:flex; flex-direction:column }
      .fixture-writing form.MuiStack-root { display:flex; flex-direction:column; flex:1; justify-content:space-between }
      .fixture-writing .MuiSkeleton-root { display:block; height:80%; background:#eee }
      .fixture-writing .MuiFormControl-root:focus-within > label { position:relative; z-index:1; pointer-events:auto; width:100%; box-sizing:border-box }
      .fixture-writing .fixture-tools { display:flex; flex-direction:row; align-items:center; justify-content:flex-end; height:42px; gap:12px }
      .fixture-writing .fixture-minimized .MuiDialogContent-root { display:none }
      .fixture-writing .fixture-minimized.custom-dialog-paper { height:60px }
      .fixture-writing .MuiInputBase-root { position:relative; padding:12px; border:0; border-radius:6px; display:flex }
      .fixture-writing .MuiInputBase-root textarea { padding:0; border:none; width:100%; outline:none }
      .fixture-writing .MuiOutlinedInput-notchedOutline { position:absolute; inset:-5px 0 0; margin:0; padding:0 8px;
        pointer-events:none; border:1px solid #bad4cf; border-radius:inherit; overflow:hidden; min-width:0; text-align:left }
      .fixture-writing .MuiOutlinedInput-notchedOutline legend { float:unset; width:auto; overflow:hidden; display:block;
        padding:0; height:11px; font-size:.75em; visibility:hidden; max-width:100%; white-space:nowrap }
      .fixture-writing .MuiOutlinedInput-notchedOutline legend > span { padding-inline:5px; display:inline-block; opacity:0; visibility:visible }
    `});
    await page.evaluate(() => {
      window.labCalls = [];
      Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text => { window.copied = text; }}});
      const reports = [138, 139, 140].map((n,i) => ({
        at:i+1, label:'0'+(i+1)+'/03/2026 09:20:00', values:[
          ['Hemograma','Hemoglobina','g/dL','13,5'], ['Hemograma','Recuento Leucocitos','10^3/uL','8,2'],
          ['Bioquímica','Sodio','mmol/L',String(n)], ['Bioquímica','Potasio','mmol/L','4,2'],
          ['Bioquímica','Creatinina','mg/dL',['1,1','1,2','1,0'][i]], ['Bioquímica','BUN','mg/dL','21'],
          ['Bioquímica','Proteína C reactiva','mg/L','5,1'], ['Bioquímica','Troponina I','ng/L','< 5'],
          ['Bioquímica','HCO3','mmol/L','24'], ['Bioquímica','Cloro','mmol/L','101'],
        ],
      }));
      window.makeSurgical = () => HhrFichaSurgicalProtocol.create({
        send: async m => {
          if (m.action === 'list') {
            return {
              ok: true,
              connected: true,
              surgeries: [{
                opreId: '4077',
                isCurrentEpisode: true,
                dateDisplay: '15-04-2026',
                intervention: 'Apendicectomía laparoscópica',
                postDiagnosis: 'Apendicitis aguda',
                surgeon: 'Dra. Prueba',
              }],
            };
          }
          if (m.action === 'read') {
            return {
              ok: true,
              opreId: m.opreId,
              pdfBase64: btoa('%PDF-1.7\n%%EOF'),
              parsed: { fecha: '15-04-2026', intervenciones: 'Apendicectomía laparoscópica', detalleOperatorio: 'Sin incidentes.' },
              summaryText: 'Protocolo operatorio (15-04-2026): Apendicectomía laparoscópica sin incidentes.',
            };
          }
          return { ok: true };
        },
      });
      window.surgical = window.makeSurgical();
      window.makeLabs = () => HhrFichaLabs.create(async m => {
        if (m.action?.startsWith('mmrad-')) (window.scanCalls ||= []).push(m.action);
        if (m.action === 'mmrad-list') return {patient:{name:'Paciente de prueba',run:'TEST'},studies:[
          {id:'a',date:'15-04-2026 07:45',name:'TAC de tórax',text:true,pdf:true},
          {id:'b',date:'14-04-2026 10:30',name:'TAC de abdomen',text:true,pdf:false},
          ...Array.from({length:8},(_,i) => ({id:'c'+i,date:String(13-i).padStart(2,'0')+'-04-2026 09:15',
            name:i%2 ? 'TAC de tórax, abdomen y pelvis' : 'TAC de cerebro',text:true,pdf:true})),
        ]};
        if (m.action === 'mmrad-text') return {report:{technique:'Técnica de prueba.',
          findings:m.examId === 'b' ? 'Descripción extensa del estudio de prueba. '.repeat(60) : 'Descripción del estudio de ejemplo.',
          impression:m.examId === 'a' ? 'Conclusión de prueba.' : ''}};
        if (m.action === 'mmrad-pdf') return {pdfBase64:btoa('%PDF-1.7\n%%EOF')};
        if (m.vitalControls) {
          window.vitalReads = (window.vitalReads || 0) + 1;
          if (window.delayNext) {
            window.delayNext = false;
            await new Promise(resolve => { window.resolveOldControl = resolve; });
          }
          if (window.failVitals) return {ok:false};
          if (window.brokenControl) return {ok:true,encId:m.encId,controls:[{instant:2,values:[null]}]};
          const hgt = window.historySigns ? 112 : 104;
          const first = {instant:3,day:'15-04-2026',time:'08:15'};
          const second = {instant:2,day:'14-04-2026',time:window.historySigns ? '23:35' : '06:03'};
          const full = ['PA','FC','SatO2','Tax','FR','Glasgow','O2','EVA'].map((key,i) => ({
            key, label:['PA','FC','SatO₂','T° ax.','FR','Glasgow','O₂','EVA'][i],
            value:['118/72',window.historySigns ? '82' : '78','96%','38.1 °C','17','15','21','2'][i], pam:i === 0 ? 87 : null,
          }));
          const single = [{key:'HGT',label:'HGT',value:hgt + ' mg/dL'}];
          const controls = [{...first,values:window.historySigns ? single : full},{...second,values:window.historySigns ? full : single}];
          if (window.newControl) controls.unshift({instant:4,day:first.day,time:'09:15',values:[{key:'FC',label:'FC',value:'95'}]});
          if (m.lookbackDays === 60) controls.push({instant:1,day:'15-03-2026',time:'12:00',values:[{key:'FC',label:'FC',value:'70'}]});
          return {ok:true,encId:m.encId,controls,older:m.lookbackDays === 14 ? 60 : null};
        }
        if (m.vitalAnalysis) {
          return { ok:true, encId:m.encId, now:{day:'12-03-2026', time:'17:00'}, rows:[
            {stamp:'2026-03-12T06:20',PAS:132,PAM:92,HGT:96,estimated:true},
            {stamp:'2026-03-11T13:00',PAS:116,PAM:84,HGT:112},
            {stamp:'2026-03-10T21:00',PAS:120,PAM:86.7,HGT:134,estimated:true},
          ] };
        }
        if (m.section) return window.fixture(m);
        window.labCalls.push(m.action);
        if (m.action === 'search') return {patient:{name:'Prueba',run:'TEST'},exams:[],batchId:'test'};
        return {reports};
      },async (encId,days) => {
        window.notesOpened = (window.notesOpened || 0) + 1;
        const base = {day:'15-04-2026',time:'09:20'};
        return {ok:true,encId,days,notes:[
          {...base,role:'Médico',author:'Andrea Prado',note:'Evolución de prueba<br>Plan<br>Continuar seguimiento.'},
          {...base,role:'Médico',author:'Tachada',note:'Excluir',crossedOut:true},
          {...base,role:'Enfermería',author:'Pablo Soto',note:'Ingreso de prueba',amended:true},
          {...base,role:'Kinesiólogo',author:'Alex Ríos',note:'Control de prueba'}, ...(window.extraNotes || []),
        ]};
      }, window.surgical);
      window.labs = window.makeLabs();
      window.labs.refresh('1', document.querySelector('main'));
    });
    await settle(page);
    assert.equal(await page.locator('main .hhr-labs-copy').isVisible(),false);
    assert.equal(await page.locator('main [data-hhr-reading="vital-ear"]').count(),1);
    assert.equal(await page.locator('main [data-hhr-reading="vital-ear"]').isVisible(),false);
    await page.locator('main [data-hhr-reading="vital-ear"]').evaluate(node => node.remove());
    await page.evaluate(() => {
      document.querySelector('main').setAttribute('aria-hidden','true');
      document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root MuiModal-root fixture-writing" role="presentation">
        <div class="MuiBackdrop-root"></div><div class="MuiDialog-container">
          <div class="MuiPaper-root MuiDialog-paper custom-dialog-paper" role="dialog" aria-labelledby="form-dialog-title" style="width:720px">
            <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Evolución</h2>
              <div class="MuiStack-root" style="display:flex;flex-direction:row"><button class="MuiIconButton-root" aria-label="minimize-form">−</button>
                <button class="MuiIconButton-root" aria-label="maximize-form" disabled>□</button>
                <button class="MuiIconButton-root" aria-label="close-form">×</button></div></div>
            <hr class="MuiDivider-root">
            <div class="MuiDialogContent-root"><span class="MuiSkeleton-root"></span></div>
          </div>
        </div></div>`);
      window.oldVitals = document.querySelector('#vitalSignsEntry');
      window.oldVitals.remove();
      window.labs.refresh('1', document.querySelector('main'));
    });
    const paper = page.locator('.fixture-writing .MuiDialog-paper');
    const rail = page.locator('#hhr-evolution-reference');
    await rail.waitFor();
    const signs = rail.locator('.hhr-vitals-copy');
    await signs.waitFor();
    assert.equal(await rail.locator('.hhr-labs-head [data-label]').count(),4);
    const initial = await paper.boundingBox();
    assert.equal(await page.locator('.hhr-episode-labs').count(),1);
    // DEC-177: centered horizontally and vertically in viewport (not slumped at the bottom).
    assert.ok(initial.x > 100 && initial.width >= 440 && initial.width <= 700 && initial.y >= 48 && initial.y <= 110, JSON.stringify(initial));
    await rail.getByRole('button',{name:/Sodio/}).click();
    await page.evaluate(() => {
      const root = document.querySelector('.fixture-writing');
      const paper = root.querySelector('.MuiDialog-paper');
      const minimize = root.querySelector('[aria-label=minimize-form]');
      const restore = root.querySelector('[aria-label=maximize-form]');
      const toggle = minimized => {
        minimize.disabled = minimized;
        restore.disabled = !minimized;
        paper.classList.toggle('fixture-minimized',minimized);
      };
      minimize.onclick = () => toggle(true);
      restore.onclick = () => toggle(false);
      root.querySelector('.MuiDialogContent-root').innerHTML = `<form class="MuiStack-root">
        <div class="MuiStack-root" style="flex-direction:column;gap:16px">
          <div class="MuiFormControl-root"><label class="MuiFormLabel-root MuiInputLabel-root MuiInputLabel-outlined MuiInputLabel-shrink"
            >Evolución *</label><div class="MuiInputBase-root MuiOutlinedInput-root MuiInputBase-multiline">
            <textarea rows="10" style="height:220px;overflow:hidden"></textarea>
            <textarea aria-hidden="true" readonly style="position:absolute;visibility:hidden"></textarea>
            <fieldset aria-hidden="true" class="MuiOutlinedInput-notchedOutline"><legend><span>Evolución *</span></legend></fieldset>
          </div><p class="MuiFormHelperText-root" style="margin:0">0 / 8.000</p>
          <p class="MuiFormHelperText-root fixture-error">Debe tener al menos 5 caracteres</p></div>
          <div class="MuiStack-root fixture-tools"><button class="MuiIconButton-root" type="button" aria-label="Plantillas">☷</button>
            <button class="MuiIconButton-root" type="button" aria-label="Editar" disabled>✎</button>
            <button class="MuiIconButton-root" type="button" aria-label="Eliminar" disabled>×</button></div>
        </div>
        <div class="MuiStack-root" style="display:flex;flex-direction:row;justify-content:flex-end;gap:8px">
          <button type="submit" class="MuiButton-root MuiButton-contained">Agregar</button>
        </div>
      </form>`;
      document.querySelector('main').append(window.oldVitals.cloneNode(true));
      window.labs.refresh('1', document.querySelector('main'));
      const field = window.originalNote = root.querySelector('textarea');
      root.querySelector('form').onsubmit = e => { e.preventDefault(); window.saved = true; };
      root.addEventListener('keydown', e => { if (e.key === 'Escape') root.remove(); });
      document.addEventListener('focusin', e => {
        if (root.isConnected && !root.querySelector('.MuiDialog-container').contains(e.target)) field.focus();
      });
      field.value = 'Evolución de prueba.\n\nPlan de hoy.';
      field.focus();
      field.setSelectionRange(21,21);
    });
    await settle(page);
    const note = page.locator('[data-hhr-writing-field]');
    await note.waitFor();
    const measure = () => page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const card = rect('#evolution'), editor = rect('.fixture-writing .MuiDialog-paper'), side = rect('#hhr-evolution-reference');
      const labs = document.querySelector('#hhr-evolution-reference .hhr-episode-labs');
      const results = labs.querySelector('.hhr-labs-grid').shadowRoot;
      const headButtons = [...labs.querySelectorAll('.hhr-labs-head button')].filter(b => b.getClientRects().length);
      const headTops = headButtons.map(b => Math.round(b.getBoundingClientRect().top));
      const labsSingleRow = headTops.length > 0 && (Math.max(...headTops) - Math.min(...headTops)) <= 4;
      const clickable = [...labs.querySelectorAll('button'), ...results.querySelectorAll('button')].every(button => {
        const r = button.getBoundingClientRect();
        return button.contains(button.getRootNode().elementFromPoint(r.x + r.width/2, r.y + r.height/2));
      });
      return {clickable, labsSingleRow, left:editor.left, top:editor.top, height:editor.height, old:card.height, right:side.right,
        gap:side.left-editor.right, bottom:editor.bottom, text:rect('[data-hhr-writing-field]').height,
        save:rect('.fixture-writing .MuiButton-contained').bottom};
    });
    await rail.waitFor();
    await settle(page);
    // DEC-177. As on the page, the writing tools sit between Eloísa's label and its field: MUI's <legend> would cut a
    // notch in the top line of Evolución. The whole line stays drawn, at the top of the field.
    assert.equal(await paper.locator('.MuiFormControl-root > .MuiInputLabel-root + .hhr-writing-actions + .MuiInputBase-root').count(),1);
    const outline = await paper.locator('[data-hhr-templates-control] .MuiOutlinedInput-notchedOutline').evaluate(line => {
      const legend = line.querySelector('legend'), style = getComputedStyle(line);
      return {legend:getComputedStyle(legend).display, width:legend.getBoundingClientRect().width,
        top:Math.round(line.getBoundingClientRect().top - line.parentElement.getBoundingClientRect().top),
        edge:[style.borderTopWidth, style.borderTopStyle, style.borderTopColor === style.borderLeftColor]};
    });
    assert.deepEqual(outline,{legend:'none',width:0,top:0,edge:['1px','solid',true]},'Sin hueco en el borde superior de Evolución');
    assert.equal(await paper.locator('.MuiFormHelperText-root:visible').count(),0);
    const error = paper.locator('.fixture-error');
    await error.evaluate(el => { el.textContent = 'No se pudo guardar'; });
    await error.waitFor();
    await error.evaluate(el => { el.textContent = 'Debe tener al menos 5 caracteres'; });
    await error.waitFor({state:'hidden'});
    // Hiding the validation message resizes the textarea. Compare both controls in the same frame.
    await settle(page);
    const conflict = await page.addStyleTag({content:'.hhr-labs-grid button { display:none !important }'});
    const box = await measure();
    await conflict.evaluate(node => node.remove());
    const [loaded,controls,submit] = await paper.evaluate(node =>
      [node,node.querySelector('.fixture-tools'),node.querySelector('button[type=submit]')].map(el => el.getBoundingClientRect().toJSON()));
    assert.equal(controls.width,0,'Oculta las plantillas nativas');
    if (await paper.locator('.hhr-writing-templates[aria-expanded]').count()) {
      const tools = paper.locator('.fixture-tools');
      await tools.evaluate(node => {
        const next = node.cloneNode(true);
        next.lastElementChild.setAttribute('aria-label','Escalas');
        node.replaceWith(next);
      });
      await tools.getByLabel('Escalas').waitFor();
      assert.equal(await tools.locator('button:visible').count(),1,'Un redibujo conserva las acciones ajenas a plantillas');
      await tools.evaluate(node => {
        node.lastElementChild.setAttribute('aria-label','Eliminar');
        node.firstElementChild.removeAttribute('aria-label');
        node.firstElementChild.innerHTML = '<svg><path d="M19 3h-4.18"/></svg>';
      });
      await tools.waitFor({state:'hidden'});
      await tools.evaluate(node => {
        const next = node.cloneNode(true);
        [...next.children].forEach((button,i) => {
          const tip = document.createElement('span');
          tip.setAttribute('aria-label',['Ver plantillas','Crear plantilla','Descartar cambios'][i]);
          button.replaceWith(tip);
          tip.append(button);
          button.innerHTML = '<svg></svg>';
          button.removeAttribute('aria-label');
          if (!i) button.setAttribute('aria-label','more');
        });
        node.replaceWith(next);
      });
      await settle(page);
      assert.equal(await tools.isVisible(),false,'Reconoce los tres tooltips de Eloísa');
      await tools.locator('span').last().evaluate(node => node.setAttribute('aria-label','Escalas'));
      await tools.locator('button').last().waitFor();
      assert.equal(await tools.locator('button:visible').count(),1);
      await tools.locator('span').last().evaluate(node => node.setAttribute('aria-label','Descartar cambios'));
      await tools.waitFor({state:'hidden'});
    }
    // MUI can lock the textarea while a save resolves, then unlock it after a rejection.
    const beforeSaving = await note.inputValue();
    const saving = await page.evaluate(async () => {
      const field = window.originalNote, rail = document.querySelector('#hhr-evolution-reference');
      const observed = [];
      for (const state of ['disabled','readOnly','ready']) {
        field.disabled = state === 'disabled';
        field.readOnly = state === 'readOnly';
        HhrFichaDialogs.scan();
        for (let i = 0; i < 2; i++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          observed.push([document.querySelector('.fixture-tools').getClientRects().length, rail.isConnected, field.value]);
        }
      }
      field.focus();
      return observed;
    });
    assert.deepEqual(saving, Array(6).fill([0,true,beforeSaving]),'Guardar conserva el editor y mantiene ocultas las plantillas nativas');
    assert.ok(submit.width > 0 && submit.x > loaded.x+loaded.width/2);
    assert.equal(await paper.locator('.hhr-writing-templates').count(),1);
    assert.ok(box.text > 425, 'El espacio recuperado debe quedar disponible para escribir');
    assert.ok(Math.abs(initial.x-loaded.x) < 1 && Math.abs(initial.y-loaded.y) < 1 && Math.abs(initial.width-loaded.width) < 1);
    const rightMargin = 1488 - box.right;
    const bottomMargin = 833 - box.bottom;
    assert.ok(box.clickable && box.labsSingleRow && Math.abs(box.left - rightMargin) <= 2 && box.top >= 48 && box.top <= 110 &&
      bottomMargin >= 20 && box.gap > 0 && box.height > box.old && box.text > 310 &&
      box.save <= box.bottom && box.right <= 1488, JSON.stringify({box, rightMargin, bottomMargin}));
    assert.equal(await page.evaluate(() => HhrChecklistEvolution.editor() === originalNote), true);
    assert.equal(await rail.locator('.hhr-labs-chart').count(),1,'La tendencia sigue abierta tras cargar la nota');
    await rail.getByRole('button',{name:/Creatinina/}).click();
    assert.equal(await rail.locator('section').getAttribute('aria-label'),'Creatinina');
    await rail.getByRole('button',{name:/Sodio/}).click();
    const detailReady = () => rail.locator('section').evaluate(async el => {
      const opacity = Number(getComputedStyle(el).opacity);
      await Promise.all(el.getAnimations().map(animation => animation.finished));
      return opacity >= .75 && Number(getComputedStyle(el).opacity) === 1;
    });
    assert.ok(await detailReady(),'El detalle no debe empezar en blanco');
    await page.screenshot({path:path.join(directory,'evolucion-laboratorio.png')});
    await note.focus();
    await page.keyboard.press('Escape');
    assert.equal(await rail.locator('.hhr-labs-chart').count(),0);
    await signs.waitFor();
    assert.equal(await page.evaluate(() => window.notesOpened),undefined);
    // DEC-177: surgical protocol starts collapsed in annotation rail; expands on demand with direct reversible insertion.
    const surgicalSection = rail.locator('.hhr-surgical-inline');
    const surgicalDisclosure = surgicalSection.locator('details.hhr-surgical-disclosure');
    assert.equal(await surgicalDisclosure.evaluate(el => el.open), false);
    assert.equal(await surgicalSection.locator('button').count(), 0);
    await page.screenshot({path:path.join(directory,'evolucion-escritorio.png')});
    await surgicalDisclosure.locator('> summary').click();
    await surgicalSection.getByText('Apendicectomía laparoscópica').waitFor();
    const beforeSurgical = await note.inputValue();
    await surgicalSection.getByRole('button', { name: 'Insertar protocolo operatorio en evolución' }).click();
    await page.waitForFunction(() => document.querySelector('[data-hhr-writing-field]')?.value.includes('Apendicectomía laparoscópica'));
    await surgicalSection.getByRole('button', { name: 'Deshacer inserción' }).click();
    assert.equal(await note.inputValue(), beforeSurgical);
    await surgicalDisclosure.locator('> summary').click();
    assert.equal(await surgicalDisclosure.evaluate(el => el.open), false);
    await (await import('./check-evolution-references.mjs')).checkReferences({page,rail,note,directory,settle});
    await rail.locator('.hhr-labs-copy').click();
    await rail.locator('.hhr-labs-copy-dialog').getByText('Na',{exact:true}).click();
    await rail.locator('.hhr-labs-copy-dialog').getByText('Creat',{exact:true}).click();
    assert.ok(await detailReady());
    await page.screenshot({path:path.join(directory,'evolucion-copia.png')});
    await rail.getByRole('button',{name:'Copiar',exact:true}).click();
    await rail.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(() => [window.copied,document.activeElement===window.originalNote,originalNote.selectionStart,
      originalNote.value,!!window.saved,window.labCalls]), ['Na 138 > 139 > 140\nCreat 1,1 > 1,2 > 1,0',true,21,'Evolución de prueba.\n\nPlan de hoy.',false,['read']]);
    assert.equal(await page.evaluate(() => HhrChecklistEvolution.editor() === originalNote), true);
    const insertLab = rail.getByRole('button',{name:'Insertar laboratorio en evolución'});
    const undoDraft = rail.getByRole('button',{name:'Deshacer inserción'});
    const labDraft = await note.inputValue();
    const labPreview = await rail.locator('section.hhr-labs-copy-dialog textarea').inputValue();
    await note.evaluate(n => { n.maxLength = n.value.length; });
    await insertLab.click();
    await rail.getByText(/supera el límite/).waitFor();
    assert.equal(await note.inputValue(),labDraft);
    await note.evaluate(n => { n.maxLength = 8000; });
    await insertLab.click();
    assert.equal(await note.inputValue(),labDraft.slice(0,21)+labPreview+labDraft.slice(21));
    await undoDraft.click();
    assert.equal(await note.inputValue(),labDraft);
    assert.equal(await note.evaluate(el => el.selectionStart),21);
    await insertLab.click();
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await note.inputValue(),labDraft);
    await insertLab.waitFor();
    await note.evaluate(n => n.setSelectionRange(0,0));
    await insertLab.click();
    assert.equal(await note.inputValue(),labDraft);
    await rail.getByText(/Revisa el borrador/).waitFor();
    await note.evaluate(n => n.setSelectionRange(21,21));
    await note.focus();
    await page.keyboard.insertText(await page.evaluate(() => window.copied));
    assert.equal(await note.inputValue(),'Evolución de prueba.\nNa 138 > 139 > 140\nCreat 1,1 > 1,2 > 1,0\nPlan de hoy.');
    await page.evaluate(() => { window.labs.refresh('1',document.querySelector('main')); });
    await rail.getByRole('button',{name:'Por día'}).click();
    const beforeDay = await note.inputValue();
    await insertLab.click();
    assert.match(await note.inputValue(),/Lab HHR \(03-03-2026/);
    await undoDraft.click();
    assert.equal(await note.inputValue(),beforeDay);
    assert.equal(await page.evaluate(() => !!window.saved),false);
    await rail.getByRole('button',{name:'Copiar',exact:true}).click();
    await rail.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    assert.match(await page.evaluate(() => window.copied),/^Lab HHR \(03-03-2026, 09:20\):/);
    await page.keyboard.press('Escape');
    await signs.waitFor();
    const preview = signs.locator('textarea');
    const picker = signs.getByRole('combobox',{name:'Fecha y hora del control de signos vitales'});
    assert.equal(await picker.inputValue(),'3');
    assert.equal(await signs.locator('input:checked').count(),8);
    // A new MUI rule must not resize or hide the component's controls.
    const drift = await page.addStyleTag({content:'.hhr-vitals-copy label { display:none !important; }'});
    assert.equal(await signs.getByRole('checkbox').count(),8);
    await drift.evaluate(node => node.remove());
    assert.equal(await page.locator('[data-hhr-reading="vital-value"]').filter({hasText:'8UIC/bi'}).count(),1);
    assert.doesNotMatch(await preview.inputValue(),/HGT|UIC|Cuadrante/);
    await note.focus();
    await page.mouse.move(120,300);
    await settle(page);
    const original = await note.inputValue();
    const history = rail.locator('dialog.hhr-vh-reader');
    await note.evaluate(n => n.setSelectionRange(0,0));
    await signs.getByRole('button',{name:'Historial de signos vitales'}).click();
    await history.waitFor();
    // DEC-169. Copying belongs to the main signs panel. The editor history only inserts into this draft.
    assert.equal(await signs.getByRole('button',{name:'Copiar signos vitales',includeHidden:true}).count(),1);
    assert.equal(await history.getByRole('button',{name:/Copiar/,includeHidden:true}).count(),0);
    await history.locator('tbody tr').first().locator('td').nth(1).click();
    await history.locator('tbody tr').nth(1).locator('td').nth(1).click({modifiers:['Shift']});
    assert.equal(await history.locator('tr[data-vh-picked]').count(),2);
    await history.getByRole('button',{name:'Preparar para Evolución'}).click();
    const prepared = await history.locator('pre').textContent();
    assert.match(prepared,/PAS 118.*PAM 87.*HGT 104/);
    assert.doesNotMatch(prepared,/\bn\s*=|\(\d+\)/i);
    assert.equal(await note.inputValue(),original);
    await history.screenshot({path:path.join(directory,'historial-evolucion.png')});
    const mode = history.getByRole('button',{name:'Por control'});
    await mode.click();
    assert.equal((await history.locator('pre').textContent()).split('\n').length,2);
    await mode.click();
    assert.equal(await history.locator('pre').textContent(),prepared);
    assert.equal(await history.getByRole('button',{name:/Copiar/,includeHidden:true}).count(),0);
    await history.getByRole('button',{name:'Insertar en evolución'}).click();
    await history.waitFor({state:'detached'});
    assert.equal(await note.inputValue(),prepared+'\n'+original);
    await note.fill(original);
    await note.evaluate(n => n.setSelectionRange(2,2));
    await signs.getByRole('button',{name:'Historial de signos vitales'}).click();
    await history.getByLabel('Seleccionar todo el intervalo').check();
    await history.getByRole('button',{name:'Preparar para Evolución'}).click();
    const position = await note.evaluate(n => {
      const caret = n.selectionEnd;
      n.setSelectionRange(0,caret);
      return caret;
    });
    assert.ok(position > 0);
    await history.getByRole('button',{name:'Insertar en evolución'}).click();
    await history.getByText(/Revisa el borrador/).waitFor();
    assert.equal(await note.inputValue(),original);
    await note.evaluate((n,end) => {
      n.setSelectionRange(end,end);
      n.setAttribute('maxlength',String(n.value.length));
    },position);
    await history.getByRole('button',{name:'Insertar en evolución'}).click();
    await history.getByText(/supera el límite/).waitFor();
    assert.equal(await note.inputValue(),original);
    await note.evaluate(n => { n.setAttribute('maxlength','8000'); n.value += ' Nuevo'; });
    await history.getByRole('button',{name:'Insertar en evolución'}).click();
    await history.getByText(/Revisa el borrador/).waitFor();
    assert.equal(await note.inputValue(),original+' Nuevo');
    await note.evaluate((n,v) => { n.value = v; },original);
    await page.keyboard.press('Escape');
    await history.waitFor({state:'detached'});
    assert.equal(await note.inputValue(),original);
    const panelStyle = await rail.evaluate(root => {
      const style = selector => getComputedStyle(root.querySelector(selector));
      const result = getComputedStyle(root.querySelector('.hhr-labs-grid').shadowRoot.querySelector('strong'));
      const study = getComputedStyle(root.querySelector('.hhr-scan-list').shadowRoot.querySelector('.hhr-scan-row span'));
      const controls = root.querySelector('.hhr-sv-groups').shadowRoot;
      const vital = getComputedStyle(controls.querySelector('.hhr-sv-set label'));
      const copy = style('.hhr-labs-copy');
      const colors = css => [css.color,css.backgroundColor];
      return {
        sizes:[result,study,vital].map(css => parseFloat(css.fontSize)),
        families:[result,study,vital].map(css => css.fontFamily),
        lab:colors(copy), signs:colors(style('.hhr-copy-signs')), ink:style('.hhr-labs-list').color
      };
    });
    assert.ok(panelStyle.sizes[0] > panelStyle.sizes[1]);
    assert.equal(panelStyle.sizes[1],panelStyle.sizes[2]);
    assert.equal(new Set(panelStyle.families).size,1);
    assert.deepEqual(panelStyle.lab,panelStyle.signs);
    assert.equal(panelStyle.lab[0],panelStyle.ink);
    await page.screenshot({path:path.join(directory,'evolucion-signos.png')});
    await picker.selectOption('2');
    assert.equal(await preview.inputValue(),'SV (14-04-2026, 06:03): HGT 104 mg/dL');
    await picker.selectOption('older');
    await picker.locator('option[value="1"]').waitFor({state:'attached'});
    assert.equal(await picker.inputValue(),'2');
    await picker.selectOption('1');
    assert.equal(await preview.inputValue(),'SV (15-03-2026, 12:00): FC 70');
    await signs.getByRole('button',{name:'Copiar signos vitales'}).click();
    await signs.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    assert.equal(await page.evaluate(() => window.copied),'SV (15-03-2026, 12:00): FC 70');
    await picker.selectOption('summary');
    assert.equal(await signs.locator('input:checked').count(),9);
    await signs.getByText('Varios horarios · 2',{exact:true}).waitFor();
    const firstControl = await signs.getByRole('checkbox').first().elementHandle();
    await signs.getByRole('button',{name:'Limpiar'}).click();
    assert.equal(await firstControl.evaluate(n => n.isConnected && !n.checked),true);
    assert.equal(await signs.locator('input:checked').count(),0);
    assert.ok(await signs.getByRole('button',{name:'Copiar signos vitales'}).isDisabled());
    await signs.getByRole('button',{name:'Seleccionar todos'}).click();
    assert.match(await preview.inputValue(), /PA 118\/72 PAM 87\b/);
    await signs.locator('label').filter({hasText:'Glasgow'}).click();
    const sv = await preview.inputValue();
    assert.ok(sv.startsWith('SV (15-04-2026, 08:15): PA') && sv.includes('FC 78') && sv.includes('SV (14-04-2026, 06:03): HGT 104'),sv);
    assert.doesNotMatch(sv, /Glasgow|hace |06:03:22/i);
    await signs.getByRole('button',{name:'Copiar signos vitales'}).click();
    await signs.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    assert.equal(await page.evaluate(() => window.copied),sv);
    assert.equal(await page.evaluate(() => document.activeElement === originalNote && !window.saved),true);
    const savedNote = await note.inputValue();
    await page.locator('[data-hhr-vital-older]').first().evaluate(el => {
      el.closest('[data-hhr-reading="vital-tile"]').querySelector('[data-hhr-reading="vital-value"]').textContent = '112';
      el.removeAttribute('title');
      el.closest('[data-hhr-vital-source]')?.removeAttribute('data-hhr-vital-source');
    });
    await page.locator('[data-hhr-reading="vital-value"]').nth(1).evaluate(node => { node.textContent = '82'; });
    await signs.getByRole('button',{name:'Copiar signos vitales'}).click();
    await signs.getByText(/Cambió el resumen/).waitFor();
    const changedControl = signs.getByRole('checkbox').first();
    await changedControl.click();
    await changedControl.click();
    await signs.getByText('Hay horarios sin confirmar',{exact:true}).waitFor();
    assert.match(await preview.inputValue(), /SV \(Fecha y hora sin confirmar\): FC 82 · HGT 112/);
    assert.equal(await page.evaluate(() => window.copied),sv);
    assert.equal(await note.inputValue(),savedNote);
    await signs.getByRole('button',{name:'Promedios'}).click();
    const analysis = rail.locator('.hhr-sv-summary');
    await analysis.locator('table').first().waitFor();
    assert.deepEqual(await analysis.locator('table').first().locator('tbody tr').nth(1).locator('td').allTextContents(),['PAM','88','84–92']);
    assert.deepEqual(await analysis.locator('table').first().locator('th').allTextContents(),['Control','Promedio','Rango']);
    assert.doesNotMatch(await analysis.locator('table').last().textContent(),/\(N\)|\(\d+\)/);
    await page.screenshot({path:path.join(directory,'evolucion-promedios.png')});
    await analysis.locator('input').first().fill('2026-03-12T00:00');
    await analysis.getByRole('button',{name:'Copiar promedios'}).click();
    await analysis.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    const averages = await page.evaluate(() => window.copied);
    assert.match(averages,/HGT 96 mg\/dL/);
    assert.doesNotMatch(averages,/\bn\s*=|\(\d+\)/i);
    assert.equal(await note.inputValue(),savedNote);
    await rail.getByText('Mediciones',{exact:true}).click();
    await signs.waitFor();
    await rail.locator('.hhr-labs-list').click();
    await rail.getByText('Sin informes desde siete días antes del ingreso.').waitFor();
    await page.keyboard.press('Escape');
    await rail.locator('dialog[open]').waitFor({state:'detached'});
    await paper.waitFor();
    const draft = await note.inputValue();
    const scan = rail.locator('.hhr-scan-row').first();
    const scans = rail.locator('.hhr-scan-list');
    const bounds = await rail.boundingBox();
    assert.ok(Math.abs(bounds.height-loaded.height)<1 && Math.abs(bounds.y-loaded.y)<1,JSON.stringify({bounds,loaded}));
    assert.deepEqual(await page.evaluate(() => window.scanCalls),['mmrad-list']);
    assert.equal(await scans.getByRole('button').count(),10);
    assert.ok(await scans.evaluate(list => list.scrollHeight > list.clientHeight && list.clientHeight > 40));
    await scans.evaluate(list => { list.scrollTop = list.scrollHeight; });
    const scrolled = await scans.evaluate(list => list.scrollTop);
    assert.ok(scrolled > 0);
    const originalRow = await scan.elementHandle();
    const scanConflict = await page.addStyleTag({content:'.hhr-scan-list button { display:none !important }'});
    await rail.getByRole('button',{name:'Actualizar lista de TAC'}).click();
    await scan.waitFor();
    assert.ok(await originalRow.evaluate(row => row.isConnected));
    assert.equal(await scans.evaluate(list => list.scrollTop),scrolled);
    await originalRow.dispose();
    await scanConflict.evaluate(node => node.remove());
    assert.deepEqual(await paper.evaluate(node => node.getBoundingClientRect().toJSON()),loaded);
    await scans.getByRole('button').last().click();
    await rail.getByRole('button',{name:'Copiar informe'}).waitFor();
    assert.equal(await rail.locator('.hhr-radiology select').inputValue(),'c7');
    await note.focus();
    await page.keyboard.press('Escape');
    await scans.waitFor();
    assert.equal(await note.inputValue(),draft);
    await scans.evaluate(list => { list.scrollTop = 0; });
    await scan.click();
    const tac = rail.locator('section.hhr-radiology');
    await tac.getByRole('button',{name:'Copiar informe'}).waitFor();
    // The scan row can be replaced under the pointer. Compare all buttons at rest.
    await page.mouse.move(120,300);
    await settle(page);
    assert.equal(await tac.locator('.hhr-scan-conclusion p').textContent(),'Conclusión de prueba.');
    assert.deepEqual(await tac.locator('.hhr-copy-report').evaluateAll(buttons =>
      buttons.map(b => getComputedStyle(b).backgroundColor)),[panelStyle.lab[1],panelStyle.lab[1]]);
    await page.screenshot({path:path.join(directory,'evolucion-tac.png')});
    await note.focus();
    assert.ok(await tac.isVisible());
    assert.equal(await paper.locator('textarea').first().inputValue(),draft);
    const insertScan = tac.getByRole('button',{name:'Insertar conclusión del TAC en evolución'});
    const scanCaret = await note.evaluate(n => n.selectionEnd);
    const before = draft.slice(0,scanCaret), after = draft.slice(scanCaret);
    await insertScan.click();
    const inserted = before && !before.endsWith('\n') ? '\n' : '';
    const separator = after && !after.startsWith('\n') ? '\n' : '';
    assert.equal(await note.inputValue(),before + inserted + 'Conclusión de prueba.' + separator + after);
    await undoDraft.click();
    assert.equal(await note.inputValue(),draft);
    const obsolete = await insertScan.elementHandle();
    // The headless shell ships without Chrome's PDF plugin.
    await page.evaluate(() => Object.defineProperty(navigator,'pdfViewerEnabled',{value:true,configurable:true}));
    await tac.getByText('Ver e imprimir PDF').click();
    await tac.locator('iframe[title="PDF de radiología"]').waitFor();
    assert.equal(page.context().pages().length,1);
    await tac.getByRole('button',{name:'Cerrar PDF'}).click();
    await tac.locator('select').selectOption('b');
    const reader = tac.locator('.hhr-scan-reading');
    assert.ok(await reader.evaluate(node => node.clientHeight > 300 && node.scrollHeight > node.clientHeight));
    await reader.evaluate(node => { node.scrollTop = node.scrollHeight; });
    assert.ok(await reader.evaluate(node => node.scrollTop > 0));
    assert.deepEqual(await paper.evaluate(node => node.getBoundingClientRect().toJSON()),loaded);
    assert.equal(await tac.locator('.hhr-scan-conclusion').count(),0);
    assert.equal(await insertScan.count(),0);
    await obsolete.evaluate(button => button.click());
    await obsolete.dispose();
    assert.equal(await note.inputValue(),draft);
    assert.equal(await tac.getByRole('button',{name:'Copiar conclusiones'}).isDisabled(),true);
    assert.equal(await tac.getByText('Ver e imprimir PDF').count(),0);
    await tac.locator('select').selectOption('a');
    await tac.getByRole('button',{name:'Copiar conclusiones'}).click();
    assert.equal(await page.evaluate(() => window.copied),'Conclusión de prueba.');
    await scan.click();
    await tac.getByRole('button',{name:'Copiar informe'}).click();
    assert.match(await page.evaluate(() => window.copied),/TAC de tórax.*Técnica.*Hallazgos.*Conclusión de prueba\./s);
    assert.equal(await note.inputValue(),draft);
    assert.ok(await page.evaluate(() => !window.saved && document.activeElement === originalNote));
    const trigger = paper.getByRole('button',{name:'Mis plantillas'});
    const actions = paper.locator('.hhr-writing-actions');
    const activate = actions.getByRole('button',{name:'Activar escalas'});
    await activate.click();
    for (const part of ['assessment-view','falls-view','dialog']) {
      await page.addScriptTag({content:await assets.source('clinico/clinical-checklist-'+part+'.js')});
    }
    await actions.getByRole('button',{name:'Escalas HHR'}).waitFor();
    assert.equal(await activate.count(),0);
    assert.equal(await note.inputValue(),draft);
    await note.focus();
    if (await actions.count()) assert.ok(await actions.evaluate(row =>
      [...row.querySelectorAll('button')].filter(b => b.getClientRects().length).every(button => {
        const r = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
      })), 'La etiqueta enfocada deja pulsar ambos botones al primer clic');
    const chip = await (await actions.count() ? actions : trigger).boundingBox();
    assert.equal(await page.locator('.chip:visible').count(),0);
    const inputBounds = await paper.locator('.MuiInputBase-root').boundingBox();
    assert.ok(chip && chip.y+chip.height <= inputBounds.y+1 && Math.abs(chip.x+chip.width-inputBounds.x-inputBounds.width)<1,JSON.stringify({chip,inputBounds}));
    await page.screenshot({path:path.join(directory,'evolucion-plantillas.png')});
    const scaleMenu = actions.getByRole('button',{name:'Escalas HHR'});
    const scale = rail.locator('dialog.hhr-checklist-dialog');
    const openScale = async name => {
      await scaleMenu.click();
      const menu = actions.getByRole('menu',{name:'Escalas HHR'});
      await menu.waitFor();
      assert.ok(await menu.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth + 1));
      await menu.getByRole('menuitem',{name,exact:true}).click();
      await scale.getByLabel('Fecha de valoración').waitFor();
      // DEC-171, DEC-177: the scale is the one card on the tray of the panel and takes all of its height.
      assert.ok(await scale.evaluate(el => {
        const tray = getComputedStyle(el.parentElement);
        const inner = el.parentElement.clientHeight - parseFloat(tray.paddingTop) - parseFloat(tray.paddingBottom);
        return !el.matches(':modal') && el.scrollWidth <= el.clientWidth + 1 && Math.abs(el.offsetHeight - inner) <= 2;
      }));
      assert.equal(await signs.isVisible(),false);
    };
    await scaleMenu.click();
    await actions.getByRole('menu',{name:'Escalas HHR'}).waitFor();
    await page.screenshot({path:path.join(directory,'evolucion-selector-escalas.png')});
    await page.keyboard.press('Escape');
    await openScale('Escala de lesiones por presión en Adultos (Braden)');
    const selected = scale.locator('[data-points="2"]').first();
    await selected.click();
    await selected.hover();
    await selected.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    assert.ok(await selected.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor));
    assert.equal(await selected.getAttribute('aria-pressed'),'true');
    await page.screenshot({path:path.join(directory,'evolucion-braden.png')});
    await note.focus();
    assert.ok(await note.evaluate(el => el === document.activeElement));
    await note.press('Escape');
    await signs.waitFor();
    await actions.getByRole('button',{name:'Ocultar panel de consulta'}).click();
    await openScale('Escala de caídas en Adultos (Downton)');
    await page.screenshot({path:path.join(directory,'evolucion-caidas.png')});
    await scale.getByLabel('Fecha de valoración').press('Escape');
    await signs.waitFor();
    await rail.getByRole('button',{name:/Sodio/}).click();
    const trend = rail.locator('.hhr-labs-chart');
    await trend.waitFor();
    await openScale('Escala de lesiones por presión en Pediatría (Braden Q)');
    await scale.getByText('Para esta fecha corresponde Braden adulto.',{exact:true}).waitFor();
    assert.equal(await scale.locator('[aria-pressed=true][data-points]').count(),0);
    await scale.getByRole('button',{name:'Volver'}).click();
    await openScale('Escala de lesiones por presión en Adultos (Braden)');
    assert.equal(await trend.isVisible(),false);
    assert.equal(await scale.locator('[aria-pressed=true][data-points="2"]').count(),1);
    await scale.getByRole('button',{name:'Volver'}).click();
    assert.equal(await note.inputValue(),draft);
    await trend.waitFor();
    await note.press('Escape');
    await signs.waitFor();
    await page.evaluate(() => { window.fixtureBirthDate = '2020-01-01'; });
    await openScale('Escala de caídas en Pediatría');
    await scale.getByRole('radio',{name:/^Escolar/}).check();
    await scale.getByRole('checkbox',{name:/^Sin antecedentes/}).check();
    for (const option of await scale.getByRole('radio',{name:/^No /}).all()) await option.check();
    const reference = scale.locator('.hhr-falls-prevention');
    await reference.locator('summary').click();
    await reference.evaluate(el => el.scrollIntoView({block:'center'}));
    assert.ok(await scale.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.screenshot({path:path.join(directory,'evolucion-caidas-pediatria.png')});
    await scale.getByRole('button',{name:'Volver'}).click();
    assert.equal(await note.inputValue(), draft);
    await signs.waitFor();
    assert.deepEqual(await page.evaluate(() => scaleRequests),Array(5).fill('assessmentIdentity'));

    await trigger.click();
    await page.getByRole('option',{name:/Control Texto de prueba/}).waitFor();
    assert.equal(await page.locator('.panel.simple .more:visible').count(),0);
    await page.screenshot({path:path.join(directory,'plantillas-lista.png')});
    const manager = page.locator('[data-hhr-templates-ui="manager"]');
    if (await page.locator('[data-act="link"]').count()) {
      await page.getByText('Solo en este equipo',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Vincular HHR'}).click();
      await manager.getByText('Volver a Mis plantillas').waitFor();
      assert.equal(await manager.locator('iframe.login').count(),0);
      await manager.getByText('Volver a abrir').waitFor();
      assert.equal(await manager.locator('aside:visible,.link-account:visible').count(),0);
      await manager.locator('.close').click();
      assert.equal(await note.inputValue(),draft);
      await trigger.click();
    }
    await page.getByRole('button',{name:'Administrar',exact:true}).click();
    if (await trigger.getAttribute('aria-expanded') !== null) {
      await manager.locator('.templates button[aria-current="true"]').waitFor();
      assert.equal(await manager.locator('.text').innerText(),'Texto de prueba');
      await page.screenshot({path:path.join(directory,'plantillas-personal.png')});
    }
    await manager.locator('.new').click();
    assert.equal(await manager.locator('.text').innerText(),'');
    assert.equal(await manager.locator('.toolbar:visible,.preview:visible,.own:visible').count(),0);
    await page.screenshot({path:path.join(directory,'plantillas-editar.png')});
    await manager.locator('.close').click();
    await trigger.click();
    await page.getByRole('option',{name:/Control Texto de prueba/}).waitFor();
    if (await trigger.getAttribute('aria-expanded') !== null) {
      assert.equal(await trigger.getAttribute('aria-expanded'),'true');
      await trigger.click();
      assert.equal(await trigger.getAttribute('aria-expanded'),'false');
      await trigger.click();
      await page.getByRole('option',{name:/Control Texto de prueba/}).waitFor();
    }
    await note.press('Escape');
    assert.equal(await note.inputValue(),draft);
    await (await import('./check-evolution-references.mjs')).deviceActions(page,rail,note,settle,directory);
    // DEC-206: drag Evolución workspace (paper + reference rail move jointly without transform) and double-click resets.
    const evoHeader = paper.locator(':scope > .MuiStack-root').first();
    const beforeDrag = await Promise.all([paper.boundingBox(), rail.boundingBox()]);
    await page.mouse.move(beforeDrag[0].x + 80, beforeDrag[0].y + 18);
    await page.mouse.down();
    await page.mouse.move(beforeDrag[0].x + 40, beforeDrag[0].y + 38, { steps: 4 });
    await page.mouse.up();
    await settle(page);
    const afterDrag = await Promise.all([paper.boundingBox(), rail.boundingBox()]);
    assert.ok(Math.abs((afterDrag[0].x - beforeDrag[0].x) - (afterDrag[1].x - beforeDrag[1].x)) <= 2);
    assert.ok(Math.abs(afterDrag[0].x - beforeDrag[0].x) >= 20);
    await evoHeader.dblclick({ position: { x: 80, y: 18 } });
    await settle(page);
    assert.equal(await page.locator('.MuiDialog-container[data-hhr-writing]').getAttribute('data-hhr-win-moved'), null);
    await note.evaluate(n => n.setSelectionRange(12, 12));
    await paper.getByRole('button',{name:'minimize-form'}).click();
    await rail.waitFor({state:'detached'});
    assert.equal(await paper.getAttribute('data-hhr-win-minimized'), '1');
    assert.equal(await paper.locator('.hhr-checklist-launcher:visible').count(), 0);
    assert.equal(await paper.locator('button[aria-label="minimize-form"]').isVisible(), false);
    await page.locator('#vitalSignsEntry .hhr-episode-labs').waitFor();
    // A newer HGT is the sole control in the heading. Other measurements belong to a different day.
    await page.evaluate(() => {
      window.historySigns = true;
      for (const [i,age] of document.querySelectorAll('[data-hhr-reading="vital-time"]').entries()) {
        age.removeAttribute('data-hhr-vital-shared');
        age.toggleAttribute('data-hhr-vital-older',i !== 7);
        age.textContent = i === 7 ? '1 hora' : '10 horas';
      }
    });
    await paper.getByRole('button',{name:'maximize-form'}).click();
    await rail.waitFor();
    await settle(page);
    assert.equal(await note.inputValue(),draft);
    assert.equal(await note.evaluate(n => n.selectionStart), 12);
    assert.ok((await measure()).clickable);
    assert.deepEqual(await page.evaluate(() => window.labCalls),['read','search']);
    await signs.waitFor();
    assert.equal(await picker.inputValue(),'3');
    assert.equal(await preview.inputValue(),'SV (15-04-2026, 08:15): HGT 112 mg/dL');
    const revisit = async (fail = false) => {
      const reads = await page.evaluate(fail => {
        const before = window.vitalReads;
        window.newControl = !fail && !window.failVitals;
        window.failVitals = fail;
        window.dispatchEvent(new Event('blur'));
        for (const value of [true,false]) {
          Object.defineProperty(document,'hidden',{configurable:true,value});
          document.dispatchEvent(new Event('visibilitychange'));
        }
        window.dispatchEvent(new Event('focus'));
        delete document.hidden;
        return before;
      },fail);
      await settle(page);
      assert.equal(await page.evaluate(() => window.vitalReads),reads + 1);
    };
    const caret = await note.evaluate(n => n.selectionStart);
    await revisit();
    assert.equal(await picker.inputValue(),'4');
    assert.equal(await preview.inputValue(),'SV (15-04-2026, 09:15): FC 95');
    assert.equal(await note.inputValue(),draft);
    assert.equal(await note.evaluate(n => n.selectionStart),caret);
    await picker.selectOption('2');
    await revisit();
    assert.equal(await picker.inputValue(),'2');
    // Force only the reference timeout. A late reply cannot displace the successful retry.
    await page.evaluate(() => {
      window.delayNext = true;
      const original = window.setTimeout;
      window.setTimeout = (fn,ms,...args) => {
        if (ms === 20000) window.setTimeout = original;
        return original(fn,ms === 20000 ? 5 : ms,...args);
      };
    });
    await revisit();
    await signs.getByText('No se pudo verificar el historial.',{exact:true}).waitFor();
    await signs.getByRole('button',{name:'Reintentar'}).click();
    await signs.getByText('No se pudo verificar el historial.',{exact:true}).waitFor({state:'detached'});
    await page.evaluate(() => { window.resolveOldControl(); delete window.resolveOldControl; });
    await settle(page);
    assert.equal(await picker.inputValue(),'2');
    assert.equal(await note.inputValue(),draft);
    await page.evaluate(() => { window.brokenControl = true; });
    await revisit();
    await signs.getByText('No se pudo verificar el historial.',{exact:true}).waitFor();
    assert.equal(await preview.inputValue(),'');
    assert.ok(await signs.getByRole('button',{name:'Copiar signos vitales'}).isDisabled());
    await page.evaluate(() => { window.brokenControl = false; });
    await signs.getByRole('button',{name:'Reintentar'}).click();
    await signs.getByText('No se pudo verificar el historial.',{exact:true}).waitFor({state:'detached'});
    assert.equal(await picker.inputValue(),'2');
    await page.context().setOffline(true);
    await revisit(true);
    assert.doesNotMatch(await picker.textContent(),/Más reciente/);
    await signs.getByText('No se pudo verificar el historial.',{exact:true}).waitFor();
    assert.equal(await preview.inputValue(),'');
    await page.evaluate(() => { window.failVitals = false; });
    await page.context().setOffline(false);
    await signs.getByText('No se pudo verificar el historial.',{exact:true}).waitFor({state:'detached'});
    assert.equal(await picker.inputValue(),'2');
    assert.doesNotMatch(await preview.inputValue(),/HGT/);
    await page.screenshot({path:path.join(directory,'evolucion-control.png')});
    await picker.selectOption('summary');
    assert.deepEqual(await signs.locator('.hhr-sv-stamp').allTextContents(),['14-04-2026, 23:35','15-04-2026, 08:15']);
    assert.match(await preview.inputValue(),/SV \(14-04-2026, 23:35\): PA .+\nSV \(15-04-2026, 08:15\): HGT 112$/);
    await signs.locator('summary').click();
    await page.screenshot({path:path.join(directory,'evolucion-hgt.png')});
    await signs.locator('summary').click();
    await page.evaluate(() => {
      window.originalWrite = navigator.clipboard.writeText;
      navigator.clipboard.writeText = async () => { throw new Error('Sin permiso'); };
      window.originalCommand = document.execCommand;
      document.execCommand = command => command === 'copy' && document.activeElement === document.querySelector('.hhr-vitals-copy textarea');
    });
    await signs.getByRole('button',{name:'Copiar signos vitales'}).click();
    await signs.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    assert.equal(await preview.isVisible(),true);
    await page.evaluate(() => {
      navigator.clipboard.writeText = window.originalWrite;
      document.execCommand = window.originalCommand;
    });
    await signs.locator('summary').click();
    for (const width of [1152, 960, 390]) {
      await page.setViewportSize({width,height:720});
      await settle(page);
      const m = await measure();
      assert.ok(m.right <= width && m.save <= m.bottom + 1, JSON.stringify(m));
      if (width >= 820) assert.ok(Math.abs((await rail.boundingBox()).height-m.height)<1);
      assert.ok(await rail.evaluate(node => node.scrollWidth <= node.clientWidth));
      await page.screenshot({path:path.join(directory,'evolucion-'+width+'.png')});
      const hide = paper.getByRole('button',{name:'Ocultar panel de consulta'});
      if (await hide.count()) {
        const draft = await note.inputValue(), before = await note.boundingBox();
        await note.evaluate(el => el.setSelectionRange(4,7));
        await hide.click();
        await rail.waitFor({state:'hidden'});
        await settle(page);
        const after = await note.boundingBox();
        assert.ok(width >= 820 ? after.width > before.width + 200 : after.height > before.height + 80);
        assert.ok(after.x >= 0 && after.x + after.width <= width);
        if (width === 1152) await page.screenshot({path:path.join(directory,'evolucion-solo.png')});
        await paper.getByRole('button',{name:'Mostrar panel de consulta'}).click();
        await rail.waitFor();
        await settle(page);
        assert.deepEqual(await note.evaluate(el => [el.selectionStart,el.selectionEnd,el === document.activeElement]),[4,7,true]);
        assert.equal(await note.inputValue(),draft);
        assert.ok(Math.abs((await note.boundingBox()).width - before.width) < 1);
      }
    }
    await rail.locator('.hhr-labs-copy').click();
    await rail.locator('.hhr-labs-copy-dialog').getByText('Na',{exact:true}).click();
    await rail.getByRole('button',{name:'Copiar',exact:true}).click();
    await rail.getByText('Copiado al portapapeles',{exact:true}).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement === originalNote),true);
    await page.keyboard.press('Escape');
    await note.fill('Nota sintética con muchas líneas.\n'.repeat(70));
    await note.evaluate(el => { el.style.overflow = 'hidden'; });
    await settle(page);
    assert.equal(await note.evaluate(el => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === 'auto'), true);
    await paper.evaluate(el => el.classList.add('MuiDialog-paperFullScreen'));
    await rail.waitFor({state:'detached'});
    assert.equal(await page.evaluate(() => originalNote.style.overflowY), 'hidden');
    await paper.evaluate(el => el.classList.remove('MuiDialog-paperFullScreen'));
    await rail.waitFor();
    await checkRoundTrips(page);
    await page.evaluate(() => { window.delayNext = true; });
    await picker.selectOption('older');
    await page.waitForFunction(() => !!window.resolveOldControl);
    await paper.locator('h2').evaluate(el => { el.textContent = 'Entrega de turno'; });
    await rail.waitFor({state:'detached'});
    await paper.locator('h2').evaluate(el => { el.textContent = 'Valoración'; });
    await rail.waitFor();
    await signs.getByRole('button',{name:'Historial de signos vitales'}).click();
    await history.waitFor();
    await history.getByLabel('Seleccionar todo el intervalo').check();
    await history.getByRole('button',{name:'Preparar para Evolución'}).click();
    const preserved = await note.inputValue();
    await page.evaluate(() => {
      history.replaceState({}, '', '/dashboard/encounter-list-nurse/2');
      document.querySelector('.hhr-vh-reader [aria-label="Insertar en evolución"]')?.click();
      window.labs.refresh('2',document.querySelector('main'));
      HhrFichaDialogs.scan();
    });
    await page.evaluate(() => window.resolveOldControl());
    await settle(page);
    assert.equal(await page.evaluate(() => window.originalNote.value),preserved);
    assert.equal(await history.count(),0);
    assert.equal(await rail.count(),0,'El formulario anterior no puede mostrar los datos de otro episodio');
    await page.evaluate(() => document.querySelector('.fixture-writing').remove());
    await page.locator('#vitalSignsEntry .hhr-episode-labs').waitFor();
    assert.equal(await page.locator('.hhr-episode-labs').count(),1);
    // Re-enter the very same episode: id checks alone cannot reject its first, now stale request.
    const switches = await page.evaluate(async () => {
      window.labs.clear();
      const pending = [];
      const labs = HhrFichaLabs.create(message => new Promise(resolve => {
        pending.push({id:message.encId,reply:n => resolve({reports:[{
          at:1,label:'01/04/2026 09:00',values:[['Bioquímica','Sodio','mmol/L',String(n)]],
        }]})});
      }));
      const failures = [];
      const sample = async (phase, expected = '') => {
        for (let i = 0; i < 4; i++) {
          await new Promise(requestAnimationFrame);
          const panels = document.querySelectorAll('.hhr-episode-labs');
          const value = panels[0]?.querySelector('.hhr-labs-grid')?.shadowRoot.querySelector('strong')?.textContent ?? '';
          if (panels.length !== 1 || value !== expected || document.querySelector('#hhr-evolution-reference,.hhr-labs-dialog,[data-hhr-writing-field]')) {
            failures.push([phase,i,panels.length,value]);
          }
        }
      };
      const visit = id => {
        const base = id === '1' ? 'encounter-list' : 'encounter-list-nurse';
        history.replaceState({}, '', '/dashboard/' + base + '/' + id);
        labs.refresh(id,document.querySelector('main'));
      };
      try {
        visit('1');
        await sample('primera lectura');
        visit('2');
        visit('1');
        pending[1].reply(135);
        await sample('segunda lectura tardía');
        pending[2].reply(141);
        await sample('retorno al inicio','141');
        pending[0].reply(129);
        await sample('primera lectura tardía','141');
        return {calls:pending.map(p => p.id),failures};
      } finally { labs.clear(); }
    });
    assert.deepEqual(switches,{calls:['1','2','1'],failures:[]});
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

// Reuse the synthetic portal. Time the first usable frame, excluding Playwright's
// actionability waits. The real extension reload is covered in test:runtime.
async function checkRoundTrips(page) {
  const stats = await page.evaluate(async () => {
    const main = document.querySelector('main');
    const editor = document.querySelector('.fixture-writing');
    const draft = originalNote.value;
    const list = document.createElement('button');
    list.textContent = 'Abrir ficha de prueba';
    const route = location.pathname;
    const samples = {};
    const frame = () => new Promise(done => requestAnimationFrame(done));
    const rail = () => document.querySelector('#hhr-evolution-reference');
    const theme = detail => document.dispatchEvent(new CustomEvent('fixture-theme',{detail}));
    const step = async (label,start,ready) => {
      const t = performance.now();
      start();
      do {
        await frame();
        if (performance.now()-t > 3000) throw Error('No se completó ' + label);
      } while (!ready());
      (samples[label] ||= []).push(performance.now()-t);
    };
    const leave = () => {
      labs.clear();
      editor.remove();
      theme('off');
      main.hidden = true;
      history.replaceState({},'','/dashboard/encounter-list');
      document.body.append(list);
    };
    list.onclick = () => {
      list.remove();
      history.replaceState({},'',route);
      main.hidden = false;
      theme('compact');
      window.labs = window.makeLabs();
      labs.refresh('1',main);
    };
    let observers;
    for (let i=0;i<6;i++) {
      await step('lista',leave,()=>list.offsetWidth && !rail());
      const active = HhrDomObserverHub.stats().activeObservers;
      observers ??= active;
      if (active > observers) throw Error('Observadores acumulados al cerrar Evolución');
      if (document.querySelector('.hhr-episode-labs, .fixture-writing, dialog[open]')) throw Error('Quedó una consulta al volver');
      await step('ficha',()=>list.click(),()=>main.querySelector('.hhr-labs-grid')?.offsetWidth);
      await step('editor',()=>{
        document.body.append(editor);
        HhrFichaDialogs.scan();
      },()=>rail()?.querySelector('.hhr-vitals-copy select')?.value === '3');
      if (document.querySelectorAll('#hhr-evolution-reference').length !== 1 || originalNote.value !== draft) throw Error('Editor duplicado o borrador perdido');
      const picker = rail().querySelector('.hhr-vitals-copy select');
      await step('control',()=>{
        picker.value = '2';
        picker.dispatchEvent(new Event('change'));
      },()=>rail().querySelector('.hhr-vitals-copy textarea').value.includes('23:35'));
      await step('tac',()=>rail().querySelector('.hhr-scan-list').shadowRoot.querySelector('button').click(),()=>rail().querySelector('.hhr-scan-conclusion')?.offsetWidth);
      const print = [...rail().querySelectorAll('button')].find(node=>node.textContent==='Ver e imprimir PDF');
      await step('pdf',()=>print.click(),()=>rail().querySelector('iframe[title="PDF de radiología"]')?.offsetWidth);
      [...rail().querySelectorAll('button')].find(node=>node.getAttribute('aria-label')==='Cerrar PDF').click();
      originalNote.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      await frame();
      if (originalNote.value !== draft || rail().querySelector('iframe')) throw Error('No se recuperó el editor');
    }
    return Object.fromEntries(Object.entries(samples).map(([name,all])=>{
      const values = all.slice(1).sort((a,b)=>a-b);
      const ms = p => Math.round(values[Math.ceil(p*values.length)-1]*10)/10;
      return [name,{p50:ms(.5),p95:ms(.95)}];
    }));
  });
  console.log('Recorrido sintético en ms (5 rondas tras calentamiento)',stats);
}
