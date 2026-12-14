import assert from 'node:assert/strict';
import path from 'node:path';
import { mountFicha, settle } from './ficha-capture-harness.mjs';
import { summaryPage, summaryTests } from './summary-visual-fixture.mjs';

export async function checkVitalHistory(browser, assets, directory) {
  const page = await browser.newPage({viewport:{width:1440,height:900}, locale:'es-CL', timezoneId:'Pacific/Easter'});
  try {
    await page.setContent(summaryPage({testList:summaryTests,withNursingExam:true}));
    await page.evaluate(() => {
      const section = document.querySelector('section#physicalExaminationEntry');
      section.innerHTML = document.querySelector('section#physicalExamEntryNurseForm').innerHTML
        .replace('physicalExamEntryNurseForm','medicalExam').replace('Exámenes Físicos Enfermera','Exámenes Físicos');
      document.querySelector('#diagnosisEntry tbody tr td:nth-child(4) span').textContent = '5/2/2026';
    });
    await mountFicha(page,assets,{notes:{14:[]}});
    for (const width of [1440,1100,960,390]) {
      await page.setViewportSize({width,height:900});
      for (let i = 0; i < 3; i++) {
        await page.evaluate(() => window.fichaFixture.refresh());
        await settle(page);
      }
      const result = await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        const titles = document.querySelectorAll('[data-hhr-exam-heading], [data-hhr-fold-title="diagnosisTestEntrySection"]');
        return {
          positions:['section#vitalSignsEntry','[data-hhr-nurse-exam]','#medicalExam','#rest'].map(s => [box(s).top, box(s).bottom]),
          counters:[...titles].map(title => getComputedStyle(title,'::after').fontSize),
        };
      });
      assert.deepEqual(result.counters,['11px','11px','11px']);
      const [vitals,nurse,medical,rest] = result.positions;
      assert.ok(vitals[1] <= nurse[0] && nurse[1] <= medical[0] && medical[1] <= rest[0], JSON.stringify({width,result}));
      if (width === 1440) await page.screenshot({path:path.join(directory,'orden-examenes.png')});
    }
    // DEC-007. Only the diagnosis table uses absolute dates, without changing the native stamp or the source value.
    const date = page.locator('#diagnosisEntry tbody tr').first().locator('td:nth-child(4) span');
    assert.equal(await date.textContent(),'5/2/2026');
    assert.match(await date.evaluate(el => getComputedStyle(el,'::after').content),/05-02-2026/);
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(() => {
      document.querySelector('section#physicalExamEntryNurseForm').closest('[data-hhr-round="nurse-exam"]').remove();
      window.fichaFixture.refresh();
    });
    await settle(page);
    const heading = page.locator('#medicalExam [data-hhr-fold-title]');
    await heading.click();
    await settle(page);
    const exam = await page.locator('#medicalExam').boundingBox();
    const signs = await page.locator('section#vitalSignsEntry').boundingBox();
    assert.ok(await page.locator('#medicalExam table').isVisible());
    assert.ok(Math.abs(exam.y - signs.y - signs.height - 12) < 2);
    assert.ok(exam.y + exam.height <= (await page.locator('#rest').boundingBox()).y);
    await heading.click();
    await page.evaluate(() => {
      const titles = ['Fecha Hora','Presión','PAM','Fre. Cardíaca','Saturación O2','Tº axilar','Tº rectal','Tº oído',
        'Frec. respiratoria','Glasgow','Peso','Talla','Hemoglucotest','EVA','Ins/Cuad','Sup. Oxígeno','Obs.'];
      const chart = '<svg width="60" height="40" viewBox="0 0 60 40"><path stroke="black" fill="none" d="M4 25L24 6L55 16"/>' +
        '<circle cx="4" cy="25" r="3"/><circle cx="24" cy="6" r="3"/><circle cx="55" cy="16" r="3"/></svg>';
      // Rayen also puts a bare text node next to the graph, not always a separate paragraph.
      const head = titles.map((name,i) => {
        const graph = [0,6,7,10,11,14,16].includes(i) ? '' :
          '<div class="MuiChartsSurface-root" style="width:60px;height:50px">' + chart + '</div>';
        const label = i === 8 ? '<p class="MuiTypography-root">' + name + '</p>' : name;
        return '<th><div class="MuiStack-root" style="display:flex;flex-direction:column;align-items:center">' +
          graph + label + '</div></th>';
      }).join('');
      const rows = Array.from({length:30},(_,i) => {
        const day = i < 8 ? 'Hoy, 15-04-2026' : i < 24 ? 'Ayer, 14-04-2026' : '13-04-2026';
        const time = String(23 - ((i+16)%24)).padStart(2,'0') + ':15:' + (i === 1 ? '23' : '00');
        const values = ['118/74',i ? '89,42' : '98.67',74,98,'36,6','37,1','36,4',16,15,72,169,105+i,0,4,21,'-'];
        return '<tr><td style="min-width:170px"><div class="MuiStack-root"><p class="MuiTypography-root">' + day + '</p><p>' + time + '</p></div></td>' +
          values.map((v,j) => '<td>' + (i%3 && j !== 11 ? '-' : v) + '</td>').join('') + '</tr>';
      }).join('');
      document.body.insertAdjacentHTML('beforeend',
        '<div class="MuiModal-root MuiDialog-root" style="position:fixed;inset:0;z-index:1500;display:grid;place-items:center;background:#6788">' +
        '<div class="MuiPaper-root MuiDialog-paper" role="dialog" style="position:relative">' +
        '<h2 class="MuiDialogTitle-root">Historial de signos vitales (últimos 7 días)</h2>' +
        '<button class="MuiIconButton-root" aria-label="Cerrar">×</button><div class="MuiDialogContent-root">' +
        '<div class="MuiTableContainer-root"><table><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div></div></div></div>');
      window.HhrFichaDialogs.scan();
    });
    await settle(page);
    const dialog = page.locator('[data-hhr-vital-history]');
    await dialog.waitFor({timeout:2000});
    const columns = await dialog.locator('thead th').evaluateAll(heads => heads
      .filter(h => h.offsetWidth).map(h => h.querySelector('[data-hhr-control-label]')?.dataset.hhrControlLabel || h.textContent));
    assert.deepEqual(columns,['Fecha Hora','PA','PAM','FC','SatO₂','Tº oído','FR','Glasgow','Peso','Talla','HGT','EVA','INS','FiO₂','Obs.']);
    const firstRow = dialog.locator('tbody tr').first();
    assert.deepEqual(await firstRow.locator('td').evaluateAll(cells => cells.filter(c => c.offsetWidth)
      .slice(1).map(c => c.dataset.hhrControlPam || c.textContent)),
      ['118/74','99','74','98','36,4','16','15','72','169','105','0','4','21','-']);
    const pam = firstRow.locator('td').nth(2);
    assert.equal(await pam.textContent(),'98.67');
    assert.equal(await pam.getAttribute('title'),'98.67');
    assert.match(await pam.evaluate(el => getComputedStyle(el,'::after').content),/^"99"/);
    assert.equal(await dialog.locator('tbody tr').nth(3).locator('td').nth(2).getAttribute('data-hhr-control-pam'),'89');
    assert.equal(await dialog.locator('tbody tr').nth(1).locator('[data-hhr-control-pam]').count(),0);
    assert.equal(await dialog.locator('[data-hhr-control-label="FC"]').count(),1);
    assert.equal(await dialog.locator('[data-hhr-control-time="06:15:23"]').count(),1);
    assert.equal(await dialog.locator('tbody tr').count(),30);
    assert.equal(await dialog.locator('[data-hhr-day-change]').count(),2);
    assert.equal(await dialog.locator('tbody td').first().textContent(),'Hoy, 15-04-202607:15:00');
    assert.ok((await dialog.locator('tbody tr').first().boundingBox()).height < 36);
    await dialog.screenshot({path:path.join(directory,'historial-signos.png')});
    for (const width of [1440,1167,1024,960]) {
      await page.setViewportSize({width,height:833});
      await settle(page);
      const fits = await dialog.locator('.MuiTableContainer-root').evaluate(el => ({
        overflow:el.scrollWidth - el.clientWidth,
        clipped:[...el.querySelectorAll('th,tbody tr:first-child td')].some(cell => cell.scrollWidth > cell.clientWidth + 1),
      }));
      assert.deepEqual(fits,{overflow:0,clipped:false}, 'Ancho ' + width + ' ' + JSON.stringify(fits));
    }
    await page.setViewportSize({width:480,height:640});
    await settle(page);
    const fixed = await dialog.locator('.MuiTableContainer-root').evaluate(scroller => {
      const xy = () => [scroller.querySelector('td').getBoundingClientRect().x, scroller.querySelector('th').getBoundingClientRect().y];
      const initial = xy();
      scroller.scrollTo(scroller.querySelectorAll('th')[4].offsetLeft - scroller.querySelector('th').offsetWidth,
        scroller.querySelectorAll('tbody tr')[7].offsetTop - scroller.querySelector('thead').offsetHeight);
      return {initial, after:xy(), scrolled:scroller.scrollLeft > 0 && scroller.scrollTop > 0};
    });
    assert.ok(fixed.scrolled);
    assert.deepEqual(fixed.initial,fixed.after);
    await dialog.screenshot({path:path.join(directory,'historial-estrecho.png')});
    // Reuse the native table with a flow column and a missing PAM. Neither keeps a stale alias.
    await dialog.locator('table').evaluate(table => {
      table.tHead.rows[0].cells[15].textContent = 'Flujo de oxígeno';
      table.tBodies[0].rows[0].cells[2].textContent = '-';
      window.HhrFichaDialogs.scan();
    });
    assert.equal(await pam.getAttribute('data-hhr-control-pam'),null);
    assert.equal(await pam.getAttribute('title'),null);
    assert.equal(await dialog.locator('[data-hhr-control-label="FiO₂"]').count(),0);
    await page.evaluate(() => {
      document.querySelector('.MuiDialogTitle-root').textContent = 'Otro historial';
      window.HhrFichaDialogs.scan();
    });
    assert.equal(await dialog.count(),0);
    assert.equal(await page.locator('[data-hhr-control-pam],[data-hhr-control-hidden],[data-hhr-control-table],[data-hhr-control-time],[data-hhr-control-label]').count(),0);
  } finally { await page.close(); }
}
