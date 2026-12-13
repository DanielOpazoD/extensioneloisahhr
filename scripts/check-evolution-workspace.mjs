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
    await mountFicha(page, assets);
    await page.addStyleTag({content:`
      .fixture-writing { position:fixed; inset:0; z-index:1400 }
      .fixture-writing .MuiBackdrop-root { position:fixed; inset:0 }
      .fixture-writing .MuiDialog-container { display:flex; align-items:center; justify-content:center; height:100%; position:relative }
      .fixture-writing .MuiDialog-paper { margin:32px; max-width:720px; max-height:calc(100% - 64px); position:relative }
      .fixture-writing .MuiInputBase-root { position:relative; padding:12px; border:1px solid #bad4cf; border-radius:6px; display:flex }
      .fixture-writing .MuiInputBase-root textarea { padding:0; border:none; width:100%; outline:none }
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
      window.labs = HhrFichaLabs.create(async m => {
        window.labCalls.push(m.action);
        if (m.action === 'search') return {patient:{name:'Prueba',run:'TEST'},exams:[],batchId:'test'};
        return {reports};
      });
      window.labs.refresh('1', document.querySelector('main'));
    });
    await settle(page);
    await page.evaluate(() => {
      document.querySelector('main').setAttribute('aria-hidden','true');
      document.body.insertAdjacentHTML('beforeend', `<div class="MuiDialog-root MuiModal-root fixture-writing" role="presentation">
        <div class="MuiBackdrop-root"></div><div class="MuiDialog-container">
          <div class="MuiPaper-root MuiDialog-paper" role="dialog" aria-labelledby="form-dialog-title" style="width:720px">
            <div class="MuiStack-root"><h2 class="MuiDialogTitle-root" id="form-dialog-title">Evolución</h2>
              <div class="MuiStack-root"><button class="MuiIconButton-root" aria-label="close-form">×</button></div></div>
            <hr class="MuiDivider-root">
            <div class="MuiDialogContent-root"><form style="display:grid;gap:12px">
              <div class="MuiFormControl-root"><div class="MuiInputBase-root MuiInputBase-multiline">
                <textarea rows="10" style="height:220px;overflow:hidden"></textarea>
                <textarea aria-hidden="true" readonly style="position:absolute;visibility:hidden"></textarea>
              </div></div>
              <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="MuiButton-root">Cancelar</button>
                <button type="submit" class="MuiButton-root MuiButton-contained">Guardar</button></div>
            </form></div>
          </div>
        </div></div>`);
      const root = document.querySelector('.fixture-writing');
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
    const rail = page.locator('#hhr-evolution-reference');
    const note = page.locator('[data-hhr-writing-field]');
    const paper = page.locator('.fixture-writing .MuiDialog-paper');
    const measure = () => page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const card = rect('#evolution'), editor = rect('.fixture-writing .MuiDialog-paper'), side = rect('#hhr-evolution-reference');
      return {dx:editor.left-card.left, dw:editor.width-card.width, height:editor.height, old:card.height, right:side.right,
        gap:side.left-editor.right, bottom:editor.bottom, text:rect('[data-hhr-writing-field]').height,
        save:rect('.fixture-writing .MuiButton-contained').bottom};
    });
    await rail.waitFor();
    await settle(page);
    const box = await measure();
    assert.ok(Math.abs(box.dx) <= 1 && Math.abs(box.dw) <= 1 && box.gap > 0 && box.height > box.old && box.text > 310 &&
      box.save <= box.bottom && box.right <= 1488, JSON.stringify(box));
    assert.equal(await page.evaluate(() => HhrChecklistEvolution.editor() === originalNote), true);
    await rail.getByRole('button',{name:/Sodio/}).click();
    assert.equal(await rail.locator('.hhr-labs-chart').count(),1);
    await page.screenshot({path:path.join(directory,'evolucion-laboratorio.png')});
    await note.focus();
    await page.keyboard.press('Escape');
    assert.equal(await rail.locator('.hhr-labs-chart').count(),0);
    await rail.locator('.hhr-labs-copy').click();
    await rail.getByText('Na',{exact:true}).last().click();
    await rail.getByText('Creat',{exact:true}).last().click();
    await page.screenshot({path:path.join(directory,'evolucion-copia.png')});
    await rail.getByRole('button',{name:'Copiar',exact:true}).click();
    assert.deepEqual(await page.evaluate(() => [window.copied,document.activeElement===window.originalNote,originalNote.selectionStart,
      originalNote.value,!!window.saved,window.labCalls]), ['Na 138 > 139 > 140\nCreat 1,1 > 1,2 > 1,0',true,21,'Evolución de prueba.\n\nPlan de hoy.',false,['read']]);
    assert.equal(await page.evaluate(() => HhrChecklistEvolution.editor() === originalNote), true);
    await page.keyboard.insertText('Na 138 > 139 > 140');
    assert.ok((await note.inputValue()).includes('Na 138 > 139 > 140'));
    await page.evaluate(() => { window.labs.refresh('1',document.querySelector('main')); });
    await rail.getByRole('button',{name:'Por día'}).click();
    await rail.getByRole('button',{name:'Copiar',exact:true}).click();
    assert.match(await page.evaluate(() => window.copied),/^Lab HHR \(03-03-2026, 09:20\):/);
    await rail.locator('.hhr-labs-list').click();
    await rail.getByText('Sin informes desde siete días antes del ingreso.').waitFor();
    await page.keyboard.press('Escape');
    await rail.locator('dialog[open]').waitFor({state:'detached'});
    await paper.waitFor();
    for (const width of [1152, 960, 390]) {
      await page.setViewportSize({width,height:720});
      await settle(page);
      const m = await measure();
      assert.ok(m.right <= width && m.save <= m.bottom + 1, JSON.stringify(m));
      await page.screenshot({path:path.join(directory,'evolucion-'+width+'.png')});
    }
    await rail.locator('.hhr-labs-copy').click();
    await rail.getByText('Na',{exact:true}).last().click();
    await rail.getByRole('button',{name:'Copiar',exact:true}).click();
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
    await paper.locator('h2').evaluate(el => { el.textContent = 'Entrega de turno'; });
    await rail.waitFor({state:'detached'});
    await paper.locator('h2').evaluate(el => { el.textContent = 'Valoración'; });
    await rail.waitFor();
    await page.evaluate(() => {
      history.replaceState({}, '', '/dashboard/encounter-list-nurse/2');
      window.labs.refresh('2',document.querySelector('main'));
      HhrFichaDialogs.scan();
    });
    assert.equal(await rail.count(),0,'El formulario anterior no puede mostrar los datos de otro episodio');
    await page.evaluate(() => document.querySelector('.fixture-writing').remove());
    await page.locator('#vitalSignsEntry .hhr-episode-labs').waitFor();
    assert.equal(await page.locator('.hhr-episode-labs').count(),1);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
