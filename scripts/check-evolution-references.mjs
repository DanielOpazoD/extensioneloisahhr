import assert from 'node:assert/strict';
import path from 'node:path';

export async function checkReferences({page,rail,note,directory,settle}) {
    await rail.getByRole('button',{name:'Consultar evoluciones'}).click();
    const library = rail.locator('.hhr-note-library');
    await library.getByText('Andrea Prado').waitFor();
    assert.equal(await library.locator('.hhr-note-row').count(),1);
    await settle(page);
    await page.screenshot({path:path.join(directory,'evolucion-lista.png')});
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
    await rail.getByRole('button',{name:'Balance · 24 h'}).click();
    await rail.getByText('Diuresis').waitFor();
    assert.match(await rail.locator('.hhr-volume-summary').innerText(),/Saldo\s*125 mL/);
    await page.screenshot({path:path.join(directory,'evolucion-balance.png')});
    await back.click();
    await rail.getByRole('button',{name:'Dispositivos'}).click();
    await rail.getByText('Brazo',{exact:true}).waitFor();
    await back.click();
    const before = await note.inputValue();
    await rail.getByRole('button',{name:'Seleccionar resultados visibles'}).click();
    for (const name of [/Sodio/,/Creatinina/]) {
      const cell = rail.getByRole('button',{name});
      await cell.click();
      assert.equal(await cell.getAttribute('aria-pressed'),'true');
    }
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
    assert.deepEqual(await page.evaluate(()=>[originalNote.selectionStart,!!window.saved]),[21,false]);
}
