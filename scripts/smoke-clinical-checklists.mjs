import assert from 'node:assert/strict';
import { mockSavedChecklistScores } from './smoke-checklist-scores.mjs';

const actionsButton = scope => scope.getByRole('button', { name: 'Escalas HHR' });
const scaleNames = [
  'Escala de lesiones por presión en Adultos (Braden)',
  'Escala de lesiones por presión en Pediatría (Braden Q)',
  'Escala de caídas en Adultos (Downton)',
  'Escala de caídas en Pediatría',
];
const openChecklistAction = async (scope, name = scaleNames[0]) => {
  await actionsButton(scope).click();
  await scope.getByRole('menuitem', { name, exact: true }).click();
};

async function mockNewEvolutionMenu(native) {
  await native.evaluate(dialog => {
    dialog.close();
    const card = document.getElementById('observationEntrySection');
    [...card.querySelectorAll('button')].find(button => button.textContent === 'Nueva evolución')?.remove();
    const amendment = document.createElement('button');
    amendment.type = 'button';
    amendment.innerHTML = '<svg data-testid="EditNoteRoundedIcon" aria-label="Enmendar"></svg>';
    amendment.onclick = () => {
      card.dataset.openedAmendment = '';
      dialog.querySelector('textarea').value = 'Borrador de una evolución anterior de prueba.';
      dialog.showModal();
    };
    const actions = document.createElement('div');
    actions.className = 'MuiCardHeader-action';
    actions.innerHTML = '<button type="button" aria-label="Más opciones"><svg data-testid="MoreVertRoundedIcon"></svg></button>';
    actions.firstElementChild.onclick = () => {
      const menu = document.createElement('div');
      menu.className = 'MuiMenu-root';
      menu.innerHTML = '<ul role="menu"><li role="menuitem">Agregar notas</li></ul>';
      menu.querySelector('[role="menuitem"]').onclick = () => {
        menu.remove();
        dialog.querySelector('textarea').value = '';
        dialog.classList.add('MuiDialog-paper');
        dialog.insertAdjacentHTML('beforeend', '<label><input type="checkbox" checked>Protocolo de investigación</label>');
        const portal = document.createElement('div');
        portal.className = 'MuiModal-root';
        portal.append(dialog);
        document.body.append(portal);
        dialog.showModal();
      };
      document.body.append(menu);
    };
    card.append(amendment, actions);
  });
}

async function verifyVisibleAssessmentActions(page, modal) {
  const original = page.viewportSize();
  try {
    for (const size of [{ width: 1280, height: 520 }, { width: 390, height: 500 }]) {
      await page.setViewportSize(size);
      const bounds = await modal.evaluate(dialog => {
        const body = dialog.querySelector('.hhr-assessment-body');
        const selectors = ['.hhr-braden-total', '.hhr-braden-risk-pill', '.hhr-braden-reassess', '[type="submit"]', '.hhr-checklist-copy'];
        const visible = () => selectors.every(selector => {
          const control = dialog.querySelector(selector).getBoundingClientRect();
          const border = dialog.getBoundingClientRect();
          return control.width > 0 && control.height > 0 && control.top >= Math.max(0, border.top) &&
            control.bottom <= Math.min(innerHeight, border.bottom) && control.left >= 0 && control.right <= innerWidth;
        });
        body.scrollTop = 0;
        const top = visible();
        body.scrollTop = body.scrollHeight;
        return { top, bottom: visible(), reachedEnd: body.scrollTop > 0 && dialog.scrollTop === 0 };
      });
      assert.deepEqual(bounds, { top: true, bottom: true, reachedEnd: true }, 'El puntaje y ambos botones caben siempre (DEC-025)');
      if (process.env.RUNNER_TEMP) await page.screenshot({ path: process.env.RUNNER_TEMP + '/pauta-' + size.width + '.png' });
    }
  } finally {
    await page.setViewportSize(original);
  }
}

async function verifyCompactBraden(page, modal) {
  const original = page.viewportSize();
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const copy = modal.getByRole('button', { name: 'Copiar borrador', exact: true });
    const preview = modal.locator('details').filter({ hasText: 'Borrador de evolución' });
    assert.equal(await preview.evaluate(el => el.open), false);
    await preview.locator('pre').waitFor({ state: 'hidden' });
    const layout = await modal.evaluate(dialog => {
      const body = dialog.querySelector('.hhr-assessment-body');
      const elements = ['.hhr-braden-table', '.hhr-braden-meta', '.hhr-braden-copy-inline', '.hhr-assessment-footer'];
      const bounds = elements.map(selector => {
        const rect = dialog.querySelector(selector).getBoundingClientRect();
        return [selector, rect.height, rect.top, rect.bottom, rect.left, rect.right];
      });
      return { scrollHeight: body.scrollHeight, clientHeight: body.clientHeight, bounds };
    });
    if (process.env.RUNNER_TEMP) {
      const title = await modal.locator('h3').first().textContent();
      await page.screenshot({ path: process.env.RUNNER_TEMP + '/' + title.toLowerCase().replaceAll(' ', '-') + '.png', animations: 'disabled' });
    }
    assert.ok(layout.scrollHeight <= layout.clientHeight + 1 && layout.bounds.every(([,height,top,bottom,left,right]) =>
      height > 0 && top >= 0 && bottom <= 720 && left >= 0 && right <= 1280),
    'Braden muestra la matriz, las observaciones y las acciones sin desplazamiento en 1280 × 720 (DEC-053): ' + JSON.stringify(layout));
    const checklistLook = await modal.evaluate(dialog => {
      const s = getComputedStyle(dialog), h = getComputedStyle(dialog.querySelector('h2'));
      return [s.borderTopLeftRadius, s.borderTopWidth, h.fontSize + '/' + h.fontWeight];
    });
    assert.deepEqual(checklistLook, ['8px', '1px', '15px/600'], 'Pautas clínicas comparten borde, radio y título de Compacto (DEC-067): ' + JSON.stringify(checklistLook));
    const expected = await preview.locator('pre').textContent();
    await copy.press('Enter');
    await modal.getByRole('status').filter({ hasText: 'Texto copiado' }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected);
    assert.equal(await preview.evaluate(el => el.open), false);
    const toggle = preview.locator('summary');
    await toggle.press('Enter');
    await preview.locator('pre').waitFor();
    await toggle.press('Space');
    await preview.locator('pre').waitFor({ state: 'hidden' });
  } finally {
    await page.setViewportSize(original);
  }
}

async function verifyTemplateDialogs(page, evolution) {
  await evolution.evaluate(editor => {
    const draft = document.createElement('textarea');
    draft.rows = 14;
    draft.cols = 56;
    draft.value = 'Borrador nativo de prueba';
    const templates = document.createElement('button');
    templates.textContent = 'Plantillas';
    templates.onclick = () => {
      const picker = document.createElement('dialog');
      picker.setAttribute('aria-label', 'Plantillas de evolución');
      picker.innerHTML = '<button>Cerrar plantillas</button>';
      document.body.append(picker);
      editor.setAttribute('aria-hidden', 'true');
      picker.showModal();
      picker.firstChild.onclick = () => {
        picker.close();
        picker.remove();
        editor.removeAttribute('aria-hidden');
      };
    };
    editor.append(draft, templates);
  });
  await evolution.getByRole('button', { name: 'Plantillas', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Plantillas de evolución' });
  await picker.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await picker.locator('[data-hhr-checklist]').count(), 0, 'Los accesos HHR invadieron el selector nativo');
  assert.equal(await evolution.locator('.hhr-checklist-trigger').count(), 1, 'El editor perdió su acceso bajo el selector');
  await picker.getByRole('button', { name: 'Cerrar plantillas' }).click();

  await evolution.evaluate(editor => {
    editor.dataset.focusEscapes = '0';
    const guard = event => {
      if (!editor.contains(event.target)) editor.dataset.focusEscapes = String(Number(editor.dataset.focusEscapes) + 1);
    };
    const escape = event => { if (event.key === 'Escape') editor.close(); };
    document.addEventListener('focusin', guard);
    editor.addEventListener('keydown', escape);
    editor.stopTestListeners = () => {
      document.removeEventListener('focusin', guard);
      editor.removeEventListener('keydown', escape);
    };
  });
  const actions = actionsButton(evolution);
  await actions.press('ArrowDown');
  const menu = evolution.getByRole('menu', { name: 'Escalas HHR' });
  const braden = menu.getByRole('menuitem', { name: scaleNames[0], exact:true });
  await braden.waitFor();
  assert.equal(await braden.evaluate(el => el === document.activeElement), true);
  // DEC-171, DEC-174. No remote checklist, saved favorite or cloud template in the menu.
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(),scaleNames);
  assert.deepEqual(await menu.locator('strong').allTextContents(), scaleNames.map(label => label.split(' (')[0]));
  assert.ok(await menu.locator('strong').evaluateAll(nodes => nodes.every(node =>
    Number(getComputedStyle(node).fontWeight) > Number(getComputedStyle(node.parentElement).fontWeight))));
  const anchorBox = await actions.boundingBox();
  const menuBox = await menu.boundingBox();
  assert.ok(Math.abs(anchorBox.x - menuBox.x) < 2 && Math.abs(anchorBox.y + anchorBox.height - menuBox.y) <= 6);
  await braden.press('ArrowDown');
  const pediatric = menu.getByRole('menuitem', { name:scaleNames[1], exact:true });
  assert.equal(await pediatric.evaluate(el => el === document.activeElement), true);
  await pediatric.press('ArrowDown');
  const adult = menu.getByRole('menuitem', { name:scaleNames[2], exact:true });
  assert.equal(await adult.evaluate(el => el === document.activeElement), true);
  await adult.press('Escape');
  assert.equal(await actions.evaluate(el => el === document.activeElement), true);
  await actions.click();
  // Click below the taller four-item menu to verify native outside dismissal.
  const draft = evolution.locator('textarea');
  const draftBox = await draft.boundingBox();
  await draft.click({position:{x:12, y:draftBox.height - 12}});
  await menu.waitFor({ state: 'hidden' });
  await openChecklistAction(evolution);
  const checklist = page.locator('dialog.hhr-checklist-dialog');
  await checklist.getByLabel('Fecha de valoración').waitFor();
  assert.equal(await checklist.locator('#hhr-checklist-template').count(),0);
  assert.equal(await evolution.getAttribute('data-focus-escapes'), '0');
  await checklist.getByLabel('Fecha de valoración').press('Escape');
  await checklist.waitFor({ state: 'detached' });
  assert.equal(await evolution.evaluate(el => el.open), true);
  assert.equal(await evolution.locator('textarea').inputValue(), 'Borrador nativo de prueba');
  await evolution.evaluate(editor => { editor.stopTestListeners(); editor.querySelector('textarea').remove(); });
}

export async function verifyClinicalChecklists(context, original, worker) {
  // Each step says when it starts: in CI this phase took 48 s against 6 s on a desk (27-11-2026).
  const started = Date.now();
  const mark = name => console.info(`[pautas] ${((Date.now() - started) / 1000).toFixed(1)} s · ${name}`);
  const ficha = await context.newPage();
  await ficha.goto('https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/661733');
  await ficha.waitForFunction(() => document.documentElement.dataset.hhrPrescriptionPrintState === 'ready');
  try {
    await ficha.evaluate(() => {
      const section = document.createElement('section'); section.id = 'observationEntrySection';
      section.innerHTML = '<h2>Evolución</h2><textarea>Texto previo</textarea><button type="button">Firmar evolución</button>';
      document.querySelector('main').append(section);
      section.querySelector('button').onclick = () => { throw new Error('La extensión intentó firmar'); };
    });
    assert.equal(await actionsButton(ficha).count(), 0);
    await worker.evaluate(async () => {
      globalThis.__checklistFetch = globalThis.fetch;
      globalThis.fetch = (input, init) => {
        const url = String(input);
        const header = /\/api\/encounter\/patientHeaderData\/(\d+)\//.exec(url);
        if (header) {
          const pediatric = header[1] === '661735';
          return Promise.resolve(Response.json({
            patID: pediatric ? 92 : 91,
            preferredIdentifierCode: pediatric ? 'TEST-PEDS' : globalThis.__checklistDocument || 'TEST-X',
            firstGivenName: 'Persona', firstFamilyName: 'Sintética',
            birthDate: pediatric ? '2024-06-01' : globalThis.__checklistBirthDate || '2000-01-01',
          }));
        }
        const history = /\/api\/encounter\/(\d+)\/getPatientEncounterHistoryReportServer\//.exec(url);
        if (history && globalThis.__checklistHistory) {
          const evolutionResume = globalThis.__checklistHistory[history[1]] || [];
          return Promise.resolve(Response.json([{ evolutionResume }]));
        }
        return globalThis.__checklistFetch(input, init);
      };
      await chrome.storage.local.set({ 'hhr-clinical-checklists-enabled': true });
    });
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/661733' });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['clinico/clinical-checklist-dialog.js'] });
    });
    const native = ficha.locator('#test-evolution-dialog');
    await ficha.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.id = 'test-evolution-dialog'; dialog.setAttribute('aria-labelledby', 'test-evolution-title');
      dialog.innerHTML = '<h2 class="MuiDialogTitle-root" id="test-evolution-title">Evolución</h2>';
      document.body.append(dialog);
      const pencil = document.createElement('button');
      pencil.setAttribute('aria-label', 'Editar evolución');
      pencil.onclick = () => dialog.showModal();
      document.querySelector('#observationEntrySection').append(pencil);
    });
    await ficha.bringToFront(); mark('acceso con el lápiz');
    await actionsButton(ficha).waitFor();
    await ficha.getByRole('button', { name: 'Editar evolución' }).click();
    const samples = await native.evaluate(async dialog => {
      const counts = [];
      for (let frame = 0; frame < 24; frame++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        counts.push(dialog.querySelectorAll('.MuiDialogTitle-root .hhr-checklist-trigger').length);
      }
      return counts.slice(2);
    });
    assert.ok(samples.every(count => count === 1), 'Acceso inestable al abrir con el lápiz: ' + samples.join(''));
    await ficha.locator('#observationEntrySection [aria-label="Editar evolución"]').evaluate(el => el.remove());
    await actionsButton(native).waitFor();
    await native.evaluate(dialog => dialog.insertAdjacentHTML('beforeend',
      '<div class="hhr-writing-actions"><button type="button">Mis plantillas</button></div>'));
    await actionsButton(native.locator('.hhr-writing-actions')).waitFor();
    assert.equal(await actionsButton(native).count(), 1);
    await ficha.bringToFront(); mark('ventanas de pautas');
    await verifyTemplateDialogs(ficha, native);
    const modal = ficha.locator('dialog.hhr-checklist-dialog');
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(ficha.url()).origin });
    await native.evaluate(dialog => dialog.close());
    await ficha.evaluate(() => {
      history.pushState({}, '', '/dashboard/encounter-list-nurse/661734');
      document.querySelector('#observationEntrySection textarea').remove();
    });
    await actionsButton(ficha).waitFor({ state: 'detached' });
    assert.equal(await actionsButton(ficha).count(), 0, 'La tarjeta en lectura no monta escalas (DEC-133)');
    await native.evaluate(dialog => {
      const note = document.createElement('textarea');
      note.value = 'Seguimiento diferido de prueba';
      dialog.append(note);
      dialog.showModal();
    });
    await ficha.bringToFront(); mark('escala Braden');
    const scores = await mockSavedChecklistScores(ficha, worker);
    const assessmentDate = async () => {
      await modal.getByLabel('Fecha de valoración').fill('2026-11-27');
      assert.equal(await modal.locator('input[type="time"]').count(), 0, 'La pauta configura solo la fecha (DEC-028)');
    };
    await worker.evaluate(() => { globalThis.__checklistBirthDate = '1950-01-01'; });
    // The bundled scale works with only Eloísa open, and never uses a narrative draft as its destination.
    await openChecklistAction(native);
    await modal.getByRole('heading', { name: 'Braden adulto', exact: true }).waitFor();
    await assessmentDate();
    const insert = modal.getByRole('button', { name: 'Insertar en evolución', exact: true });
    await insert.click();
    await modal.getByRole('status').filter({ hasText: 'Completa primero' }).waitFor();
    for (const option of await modal.locator('button[data-points="1"]').all()) await option.click();
    await modal.getByText('Total: 6 / 23', { exact: true }).waitFor();
    await verifyCompactBraden(ficha, modal);
    await insert.click();
    await modal.getByRole('status').filter({ hasText: 'nueva y vacía' }).waitFor();
    await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
    assert.match(await native.locator('textarea').inputValue(), /Seguimiento diferido de prueba/);
    await native.locator('textarea').fill('');
    await openChecklistAction(native);
    await modal.getByRole('button', { name: 'Copiar texto', exact: true }).click();
    await modal.getByRole('status').filter({ hasText: 'Texto copiado' }).waitFor();
    const bradenText = await ficha.evaluate(() => navigator.clipboard.readText());
    assert.match(bradenText, /^Escala riesgo de lesiones por presión en Adultos \(Braden\)\nFecha: 27-11-2026\nSubpuntajes:/);
    assert.match(bradenText, /PS 1 · H 1 · A 1 · M 1 · N 1 · F 1/);
    assert.match(bradenText, /Puntaje: 6 \/ 23/);
    await insert.press('Enter');
    await ficha.locator('dialog.hhr-checklist-dialog').waitFor({ state: 'detached' });
    assert.equal(await native.locator('textarea').inputValue(), bradenText);
    await scores.save(native);

    await openChecklistAction(native);
    await modal.getByRole('heading', { name: 'Braden adulto', exact: true }).waitFor();
    for (const option of await modal.locator('button[data-points="1"]').all()) await option.click();
    await modal.getByLabel('Observaciones de piel e intervenciones').fill('Otro borrador sintético');
    await worker.evaluate(() => { globalThis.__checklistDocument = 'TEST-Y'; });
    await modal.getByRole('button', { name: 'Copiar texto', exact: true }).click();
    await modal.getByRole('status').filter({ hasText: 'Reabre la ficha del mismo paciente' }).waitFor();
    assert.equal(await ficha.evaluate(() => navigator.clipboard.readText()), bradenText);
    await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await openChecklistAction(native);
    await modal.locator('.identity').filter({ hasText: 'TEST-Y' }).waitFor();
    await modal.getByText('0 de 6 dimensiones completas', { exact: true }).waitFor();
    await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();

    await worker.evaluate(() => { delete globalThis.__checklistDocument; });
    await mockNewEvolutionMenu(native);
    await actionsButton(ficha).waitFor({ state: 'detached' });
    assert.equal(await actionsButton(ficha).count(), 0, 'La tarjeta con ⋮ tampoco muestra el botón de pautas en lectura (DEC-133)');
    const openScale = id => worker.evaluate(async id => {
      const [tab] = await chrome.tabs.query({ url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/661734' });
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: key => globalThis.HhrChecklistDialog.openInstrument(key, '661734'), args:[id],
      });
      if (result) throw new Error(result);
    }, id);
    await openScale('hhr-caidas-adulto');
    await ficha.bringToFront(); mark('caídas en adultos');
    await modal.getByRole('heading', { name: 'Caídas en adultos', exact: true }).waitFor();
    await assessmentDate();
    await modal.getByText('Mayor de 75 años (3 pts)', { exact: true }).waitFor();
    await modal.getByRole('checkbox', { name: /^Ningún tratamiento/ }).check();
    await insert.click();
    await modal.getByRole('status').filter({ hasText: 'Completa primero: Factores de riesgo' }).waitFor();
    const noFactors = modal.getByRole('checkbox', { name: /^Ningún factor/ });
    await noFactors.check();
    await modal.getByText('Total: 3 / 30', { exact: true }).waitFor();
    await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await openScale('falls');
    await modal.getByText('Total: 3 / 30', { exact: true }).waitFor();
    assert.equal(await modal.locator('.hhr-falls-prevention').count(), 0);
    assert.ok(await noFactors.isChecked(), 'Caídas retoma la pauta iniciada desde el historial');
    await modal.getByRole('checkbox', { name: /^Historia de caídas anteriores/ }).check();
    assert.equal(await noFactors.isChecked(), false);
    await modal.getByText('Total: 4 / 30', { exact: true }).waitFor();
    await modal.getByText('Riesgo Medio', { exact: true }).waitFor();
    await verifyVisibleAssessmentActions(ficha, modal);
    await insert.press('Enter');
    await ficha.locator('dialog.hhr-checklist-dialog').waitFor({ state: 'detached' });
    assert.equal(await ficha.locator('#observationEntrySection[data-opened-amendment]').count(), 0, 'La pauta no abrió una enmienda (DEC-026)');
    const research = native.locator('input[type="checkbox"]');
    await research.waitFor({ state: 'hidden' });
    assert.equal(await research.isChecked(), true, 'La casilla oculta conserva el valor nativo (DEC-027)');
    const adultFalls = await native.locator('textarea').inputValue();
    assert.match(adultFalls, /^Escala riesgo de caídas en Adultos \(Downton\)\nFecha: 27-11-2026\nEdad:/);
    assert.match(adultFalls, /\n\nPuntaje: 4 \/ 30\nRiesgo de caídas según escala: Medio\n\nReevaluar: Cada 3 días/);
    await scores.save(native);

    await ficha.evaluate(() => {
      history.pushState({}, '', '/dashboard/encounter-list-nurse/661735');
      document.querySelector('#observationEntrySection').append(document.createElement('span'));
    });
    await native.locator('textarea').fill('');
    await openChecklistAction(native, scaleNames[1]);
    await modal.getByRole('heading', { name: 'Braden Q', exact: true }).waitFor();
    await assessmentDate();
    for (const option of await modal.locator('button[data-points="1"]').all()) await option.click();
    await modal.getByText('Total: 7 / 28', { exact: true }).waitFor();
    await verifyCompactBraden(ficha, modal);
    await insert.press('Enter');
    await ficha.locator('dialog.hhr-checklist-dialog').waitFor({ state: 'detached' });
    assert.match(await native.locator('textarea').inputValue(), /^Escala riesgo de lesiones por presión en Pediatría \(Braden Q\)\nFecha: 27-11-2026\nSubpuntajes:/);
    await scores.save(native);

    await native.locator('textarea').fill('');
    await openChecklistAction(native, scaleNames[3]);
    await ficha.bringToFront(); mark('caídas pediátricas');
    await modal.getByRole('heading', { name: 'Caídas pediátricas', exact: true }).waitFor();
    await assessmentDate();
    await modal.getByRole('radio', { name: /^Lactante mayor o preescolar/ }).check();
    for (const label of ['Antecedentes de caídas previas', 'Compromiso de conciencia']) {
      await modal.getByRole('group', { name: label, exact: true }).getByRole('radio', { name: /^Sí/ }).check();
    }
    const prevention = modal.locator('.hhr-falls-prevention');
    assert.equal(await prevention.isVisible(), false);
    const history = modal.getByRole('group', { name: 'Antecedentes', exact: true });
    const none = history.getByRole('checkbox', { name: /^Sin antecedentes/ });
    const present = await history.getByRole('checkbox', { name: /^(?!Sin antecedentes)/ }).all();
    for (const box of present) await box.check();
    await modal.getByText('Total: 10 / 10', { exact: true }).waitFor();
    await prevention.getByText('Medidas de prevención · Riesgo alto (≥ 8 pts)').click();
    assert.deepEqual(await prevention.locator('dd').allTextContents(), ['24 h', 'Sí', 'Baja', 'Sí', 'Sí', 'Al alcance del paciente']);
    await none.check();
    assert.ok((await Promise.all(present.map(box => box.isChecked()))).every(selected => !selected));
    await modal.getByText('Total: 5 / 10', { exact: true }).waitFor();
    assert.deepEqual(await prevention.locator('dd').allTextContents(), ['24 h', 'No', 'Baja', 'Sí', 'Sí', 'Al alcance del paciente']);
    await modal.getByRole('radio', { name: /^Escolar/ }).check();
    assert.deepEqual(await prevention.locator('dd').allTextContents(), ['24 h', 'No', 'Baja', 'No', 'Sí', 'Al alcance del paciente']);
    await modal.getByRole('radio', { name: /^Lactante mayor o preescolar/ }).check();
    for (const box of present) await box.check();
    assert.equal(await none.isChecked(), false);
    await modal.getByLabel('Observaciones y medidas preventivas aplicadas').fill('Observación ficticia de la prueba.');
    await modal.getByRole('button', { name: 'Copiar texto', exact: true }).click();
    await modal.getByRole('status').filter({ hasText: 'Texto copiado' }).waitFor();
    const pediatricFalls = await ficha.evaluate(() => navigator.clipboard.readText());
    assert.doesNotMatch(pediatricFalls, /Barandas|contención|Timbre de llamado/);
    assert.match(pediatricFalls, /^Escala riesgo de caídas en Pediatría\nFecha: 27-11-2026\nEdad:/);
    assert.match(pediatricFalls, /\n\nPuntaje: 10 \/ 10\nRiesgo de caídas según escala: Alto\n\nReevaluar: Cada día/);
    await insert.press('Enter');
    await ficha.locator('dialog.hhr-checklist-dialog').waitFor({ state: 'detached' });
    assert.equal(await native.locator('textarea').inputValue(), pediatricFalls);
    await scores.save(native);

    mark('Scores tras guardar y recargar');
    await scores.verify('661735', [
      ['Caídas pediátricas', '27-11-2026', '10 / 10', 'Alto', '28-11-2026'],
      ['Braden Q', '27-11-2026', '7 / 28', 'Alto', '28-11-2026'],
    ], 'pediatrico');
    await scores.verify('661734', [
      ['Caídas en adultos', '27-11-2026', '4 / 30', 'Medio', '30-11-2026'],
      ['Braden adulto', '27-11-2026', '6 / 23', 'Alto', '28-11-2026'],
    ], 'adulto', {nursing:false, birthDate:'1950-01-01'});
    mark('Braden, Braden Q y ambas pautas de caídas verificadas en Scores');
  } finally {
    await worker.evaluate(async () => {
      if (globalThis.__checklistFetch) { globalThis.fetch = globalThis.__checklistFetch; delete globalThis.__checklistFetch; }
      delete globalThis.__checklistDocument;
      delete globalThis.__checklistBirthDate;
      delete globalThis.__checklistHistory;
      await chrome.storage.local.remove('hhr-clinical-checklists-enabled');
    });
    await ficha.evaluate(() => document.getElementById('observationEntrySection')?.remove());
    await ficha.close();
    await original.bringToFront();
  }
}
