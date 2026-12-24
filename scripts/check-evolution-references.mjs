import assert from 'node:assert/strict';
import path from 'node:path';

export async function checkReferences({page,rail,note,directory,settle}) {
    await rail.getByRole('button',{name:'Consultar evoluciones'}).click();
    const library = rail.locator('.hhr-note-library');
    await library.getByText('Andrea Prado').waitFor();
    assert.equal(await library.locator('.hhr-note-row').count(),1);
    await settle(page);
    await page.screenshot({path:path.join(directory,'evolucion-lista.png')});
    await library.getByText('Otros',{exact:true}).click();
    await library.getByText('Apendicectomía laparoscópica').waitFor();
    await library.getByText('Alex Ríos').waitFor();
    await settle(page);
    await page.screenshot({path:path.join(directory,'evolucion-otros.png')});
    await library.getByText('Enfermería',{exact:true}).click();
    await library.getByText('Pablo Soto').click();
    await library.getByText('Copiar evolución').click();
    assert.match(await page.evaluate(() => window.copied),/Pablo Soto · Enmendada\nIngreso de prueba$/);
    assert.equal(await page.evaluate(()=>document.activeElement === originalNote),true);
    await library.getByRole('button',{name:'Volver a la lista de evoluciones'}).click();
    await library.getByText('Medicina',{exact:true}).click();
    await library.getByText('Andrea Prado').click();
    await settle(page);
    await page.screenshot({path:path.join(directory,'evolucion-anterior.png')});
    const text = library.locator('.hhr-note-view > p');
    await text.evaluate(node => {
      getSelection().setBaseAndExtent(node.firstChild,0,node.firstChild,9);
      node.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
    });
    await library.getByText('Copiar selección').click();
    assert.match(await page.evaluate(() => window.copied),/Andrea Prado\nEvolución$/);
    await page.keyboard.press('Escape');
    await library.getByText('Andrea Prado').waitFor();
    await library.getByRole('button',{name:'Volver al resumen'}).click();
    assert.deepEqual(await page.evaluate(()=>[window.notesOpened,originalNote.selectionStart,!!window.saved]),[1,21,false]);
    await page.evaluate(()=>{
      window.extraNotes = [{role:'Médico',author:'Prueba',day:'14-04-2026',time:'10:00',note:'Nota anterior'}];
      window.fixture = ({encId,section})=>{
        const end = Date.UTC(2026,2,3,12);
        const data = section === 'devices' ? {rows:[{at:end,name:'VVP',location:'Brazo'}]} : {
          rows:[{at:end,name:'Oral',type:'IN',ml:250},{at:end-60000,name:'Diuresis',type:'EG',ml:125}],
          intake:250,output:125,net:125,start:end-86400000,end,
        };
        return {ok:true,encId,section,data};
      };
    });
    const back = rail.getByRole('button',{name:'Volver al resumen'});
    await rail.getByRole('button',{name:'Consultar evoluciones'}).click();
    await library.getByText('Andrea Prado').click();
    await page.keyboard.press('ArrowRight');
    await library.locator('.hhr-note-view').getByText('Nota anterior').waitFor();
    await page.keyboard.press('ArrowLeft');
    await library.locator('.hhr-note-view').getByText(/Continuar seguimiento/).waitFor();
    await page.keyboard.press('Escape');
    await back.click();
    await page.context().setOffline(true);
    await page.evaluate(() => {
      const read = window.fixture;
      window.balanceAttempts = 0;
      window.fixture = m => ++window.balanceAttempts === 1 ? null : read(m);
    });
    await rail.getByRole('button',{name:'Balance · 24 h'}).click();
    await rail.getByText('Reintentar',{exact:true}).waitFor();
    await page.context().setOffline(false);
    await rail.getByText('Diuresis').waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    assert.equal(await page.evaluate(() => window.balanceAttempts),2);
    assert.match(await rail.locator('.hhr-volume-summary').innerText(),/Saldo\s*125 mL/);
    const hide = page.getByRole('button',{name:'Ocultar panel de consulta'});
    if (await hide.count()) {
      await hide.click();
      await rail.waitFor({state:'hidden'});
      await page.getByRole('button',{name:'Mostrar panel de consulta'}).click();
      await rail.getByText('Diuresis').waitFor();
    }
    await page.screenshot({path:path.join(directory,'evolucion-balance.png')});
    await back.click();
    await rail.getByRole('button',{name:'Dispositivos'}).click();
    await rail.getByText('Brazo',{exact:true}).waitFor();
    await rail.getByText('Instalación',{exact:true}).waitFor();
    await page.screenshot({path:path.join(directory,'evolucion-dispositivos.png')});
    await back.click();
    await checkLateRead(page,rail,back);
    const before = await note.inputValue();
    await rail.getByRole('button',{name:'Seleccionar resultados visibles'}).click();
    for (const name of [/Sodio/,/Creatinina/]) {
      const cell = rail.getByRole('button',{name});
      await cell.click();
      assert.equal(await cell.getAttribute('aria-pressed'),'true');
      assert.match(await cell.getAttribute('title'),/Quitar de la selección$/);
    }
    // A background redraw must not move a target under the pointer or reset the selection.
    const anchor = page.locator('#evolution');
    const initial = await rail.boundingBox();
    const original = await anchor.elementHandle();
    const size = await anchor.evaluate(node=>node.getBoundingClientRect().width);
    const resize = await page.addStyleTag({content:'#evolution { min-width:'+(size+116)+'px !important; }'});
    await settle(page);
    assert.ok(await anchor.evaluate(node=>node.getBoundingClientRect().width) > size+100);
    const offset = (await rail.boundingBox()).x - initial.x;
    await resize.evaluate(node=>node.remove());
    await anchor.evaluate(node=>{ node.replaceWith(node.cloneNode(true)); HhrFichaDialogs.scan(); });
    await settle(page);
    const selected = await rail.locator('.hhr-labs-grid button[aria-pressed="true"]').count();
    await original.evaluate(node=>{ document.querySelector('#evolution').replaceWith(node); HhrFichaDialogs.scan(); });
    await settle(page);
    assert.deepEqual({offset,selected},{offset:0,selected:2});
    const preview = await rail.getByLabel('Vista previa de resultados').inputValue();
    assert.match(preview,/Na 140/);
    assert.match(preview,/Creat 1,0/);
    assert.doesNotMatch(preview,/139|138/);
    await page.screenshot({path:path.join(directory,'evolucion-seleccion.png')});
    await rail.getByRole('button',{name:'Insertar resultados seleccionados'}).click();
    assert.equal(await note.inputValue(),before.slice(0,21)+preview+before.slice(21));
    await rail.getByRole('button',{name:'Deshacer inserción'}).click();
    await back.click();
    assert.equal(await note.inputValue(),before);
    assert.match(await rail.getByRole('button',{name:/Sodio/}).getAttribute('title'),/Ver tendencia$/);
    assert.equal(await rail.locator('.hhr-labs-grid [aria-pressed]').count(),0);
    assert.deepEqual(await page.evaluate(()=>[originalNote.selectionStart,!!window.saved]),[21,false]);
}

// Drive only the read deadline. A late result must not overwrite a retry or change the draft.
async function checkLateRead(page,rail,back) {
  await page.evaluate(()=>{
    const original = window.fixture;
    const timer = window.setTimeout;
    window.setTimeout = (fn,ms,...args)=>{
      if (ms !== 20_000) return timer(fn,ms,...args);
      window.setTimeout = timer;
      return timer(fn,0,...args);
    };
    window.fixture = m => {
      window.fixture = original;
      return new Promise(resolve=>{ window.finishSlowRead = ()=>resolve({...original(m),data:{rows:[]}}); });
    };
  });
  await rail.getByRole('button',{name:'Balance · 24 h'}).click();
  await rail.getByRole('button',{name:'Reintentar'}).click();
  await rail.getByText('Diuresis').waitFor();
  await page.evaluate(()=>window.finishSlowRead());
  assert.equal(await rail.locator('.hhr-reference-line').count(),2);
  await back.click();
}

// Only the synthetic Eloísa controls below handle writes. This test must never click them for the user.
export async function deviceActions(page,rail,note,settle,directory) {
  const open = async () => {
    await rail.getByRole('button',{name:'Dispositivos'}).click();
    await rail.getByText('Brazo',{exact:true}).waitFor();
  };
  const draft = await note.inputValue();
  await open();
  assert.equal(await rail.locator('.hhr-device-actions').count(),0);
  await rail.getByRole('button',{name:'Volver al resumen'}).click();
  await page.evaluate(()=>{
    const fixture = document.createElement('div');
    fixture.id = 'device-fixture';
    fixture.innerHTML = `<div id="summarybuttonform-actions" role="menu"><span>
      <span id="summarybuttonform-action-2-label">Dispositivos invasivos</span>
      <button type="button" role="menuitem" aria-labelledby="summarybuttonform-action-2-label">DI</button></span></div>
      <section id="invasiveDeviceEntrySection"><table><tbody><tr><td>VVP</td><td>
        <button type="button" aria-haspopup="menu">Acciones</button><button type="button">Retirar</button>
      </td></tr></tbody></table></section>`;
    document.querySelector('main').append(fixture);
    window.deviceEvents = [];
    fixture.querySelector('section').scrollIntoView = ()=>deviceEvents.push('tabla');
    fixture.addEventListener('click',e=>deviceEvents.push(e.target.textContent));
  });
  for (const action of ['Agregar dispositivo','Editar o retirar']) {
    await open();
    if (action === 'Agregar dispositivo') await page.screenshot({path:path.join(directory,'dispositivos-acciones.png')});
    await rail.getByRole('button',{name:action,exact:true}).click();
    await rail.waitFor({state:'detached'});
    await settle(page);
    await page.getByRole('button',{name:'maximize-form'}).click();
    await rail.waitFor();
    assert.equal(await note.inputValue(),draft);
  }
  assert.deepEqual(await page.evaluate(()=>[deviceEvents,!!window.saved]),[['DI','tabla'],false]);
  await open();
  await page.evaluate(()=>{document.querySelector('#device-fixture [role=menuitem]').disabled = true;});
  await rail.getByRole('button',{name:'Agregar dispositivo',exact:true}).click();
  await rail.getByText('Vuelve a consultar Dispositivos.').waitFor();
  assert.deepEqual(await page.evaluate(()=>deviceEvents),['DI','tabla']);
  await page.evaluate(()=>{document.querySelector('#device-fixture [role=menuitem]').disabled = false;});
  await rail.getByRole('button',{name:'Volver al resumen'}).click();
  await page.evaluate(()=>document.getElementById('device-fixture').remove());
}
