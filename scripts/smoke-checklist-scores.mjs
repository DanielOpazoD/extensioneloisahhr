import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { summaryPage } from './summary-visual-fixture.mjs';

const chartOrigin = 'https://fichamedico.rayensalud.cl';
const savePath = '/__fixture/evoluciones';
const narrative = 'Seguimiento narrativo de la ficha ficticia.';
const entry = (id, OBE_NOTES) => ({
  id, OBE_NOTES, OBE_PUBLISH_DATETIME: '2026-11-28T02:00:' + String(id).padStart(2, '0'),
  HCPR_NAME: id % 2 === 0 ? 'Médico' : 'Enfermera(o)', HCP_FGN: 'Profesional', HCP_FFN: 'Ejemplo',
});

export async function mockSavedChecklistScores(page, worker) {
  const history = {};
  await page.route(chartOrigin + savePath, async route => {
    const request = route.request();
    assert.equal(request.method(), 'POST');
    const { episode, note } = request.postDataJSON();
    assert.match(episode, /^\d+$/);
    const [heading, date] = note.split('\n');
    assert.ok([
      'Escala riesgo de lesiones por presión en Adultos (Braden)',
      'Escala riesgo de lesiones por presión en Pediatría (Braden Q)',
      'Escala riesgo de caídas en Adultos (Downton)',
      'Escala riesgo de caídas en Pediatría',
    ].includes(heading));
    assert.match(date, /^Fecha: \d{2}-\d{2}-\d{4}$/);
    assert.doesNotMatch(note, /^Hora:/m, 'La evolución guardada lleva solo la fecha de valoración (DEC-028)');
    const notes = history[episode] ??= [entry(1, narrative)];
    notes.push(entry(notes.length + 1, note));
    await route.fulfill({ status: 201, json: { saved: true } });
  });

  async function save(dialog) {
    await dialog.evaluate((native, url) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Guardar evolución de prueba';
      button.addEventListener('click', () => fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episode: location.pathname.split('/').at(-1), note: native.querySelector('textarea').value }),
      }));
      native.append(button);
    }, savePath);
    const button = dialog.getByRole('button', { name: 'Guardar evolución de prueba', exact: true });
    const [response] = await Promise.all([page.waitForResponse(chartOrigin + savePath), button.click()]);
    assert.equal(response.status(), 201);
    await button.evaluate(el => el.remove());
  }

  async function verify(episode, expected, screenshotName, {nursing = true, birthDate = '2024-01-01'} = {}) {
    assert.equal(history[episode]?.length, expected.length + 1);
    await worker.evaluate(({history, birthDate}) => {
      globalThis.__checklistHistory = history;
      globalThis.__checklistBirthDate = birthDate;
    }, {history, birthDate});
    const chart = chartOrigin + '/dashboard/encounter-list' + (nursing ? '-nurse/' : '/') + episode;
    await page.route(chart, route => route.fulfill({ contentType: 'text/html', body: summaryPage() }));
    await page.goto(chart);
    await page.reload();
    if (!nursing) await page.locator('#encounterFormEntry .MuiCardContent-root').evaluate(content => {
      const native = document.createElement('table');
      native.createTBody().insertRow().insertCell().textContent = 'Instrumento nativo de prueba';
      content.replaceChildren(native);
    });
    await page.locator('#evolution').getByRole('button', { name: 'Ver evoluciones', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Evoluciones del episodio' });
    await dialog.getByText(narrative, { exact: true }).waitFor();
    assert.deepEqual(await dialog.locator('.hhr-evo-reader-note p').allTextContents(), [narrative]);
    assert.equal(await dialog.getByRole('button', { name: 'Scores', exact: true }).count(), 0);
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
    const instruments = page.getByRole('region', { name: 'Valoraciones de las evoluciones' });
    const instrumentsTable = instruments.getByRole('table', { name: 'Instrumentos de evaluación' });
    await instrumentsTable.waitFor();
    assert.equal(await instrumentsTable.locator('tbody tr').count(), expected.length);
    if (!nursing) assert.ok(await page.locator('#encounterFormEntry').getByText('Instrumento nativo de prueba').isVisible());
    assert.deepEqual((await instrumentsTable.locator('tbody tr td:nth-child(6)').allTextContents()).sort(),
      history[episode].slice(1).map(note => `${note.HCP_FGN} ${note.HCP_FFN}`).sort());
    assert.equal(await instruments.getByRole('button', { name: 'Ver Scores', exact: true }).count(), 0);
    const application = page.getByRole('dialog', { name: 'Escalas HHR', exact: true });
    for (const [scale] of expected) {
      const apply = instrumentsTable.getByRole('button', { name: 'Aplicar ' + scale, exact: true });
      await apply.press('Enter');
      await application.getByRole('heading', { name: scale, exact: true }).waitFor();
      await application.getByLabel('Fecha de valoración').waitFor();
      await application.getByRole('button', { name: 'Cerrar', exact: true }).click();
      assert.ok(await apply.evaluate(button => button === document.activeElement), 'Al cerrar vuelve a «Aplicar» (DEC-033)');
    }
    const note = page.getByRole('region', { name: 'Nota de la valoración' });
    await instrumentsTable.locator('tbody tr').first().getByRole('button', {name:/, nota del /}).click();
    await note.getByText(history[episode].at(-1).OBE_NOTES, { exact: true }).waitFor();
    await note.getByRole('button', { name: 'Volver a Scores', exact: true }).click();
    const scores = page.getByRole('table', { name: 'Valoraciones del episodio' });
    await scores.waitFor();
    const rows = scores.locator('tbody tr');
    const visibleCells = await rows.evaluateAll(items => items.map(row => Array.from(row.cells, (cell, index) =>
      (index === 4 ? cell.querySelector('time') || cell : cell).textContent)));
    assert.deepEqual(visibleCells, expected);
    assert.deepEqual(await rows.locator('td:last-child time').evaluateAll(items => items.map(time => time.dateTime)),
      expected.map(row => row.at(-1).split('-').reverse().join('-')));
    const show = rows.first().getByRole('button');
    await show.click();
    await note.getByText(history[episode].at(-1).OBE_NOTES, { exact: true }).waitFor();
    await note.getByRole('button', { name: 'Volver a Scores', exact: true }).click();
    assert.equal(await rows.first().getByRole('button').evaluate(button => document.activeElement === button), true);
    if (process.env.RUNNER_TEMP) {
      const images = path.join(process.env.RUNNER_TEMP, 'pautas-scores');
      await mkdir(images, { recursive: true });
      await page.screenshot({ path: path.join(images, screenshotName + '.png') });
    }
  }

  return { save, verify };
}
