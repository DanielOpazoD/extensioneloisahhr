// The nursing templates in a fictional ficha, in Chromium: «/» in Eloísa's evolution editor, the list, the
// insertion with the signs filled from the card, and «Mis plantillas». The service worker's runtime runs in the page
// with a fictional HHR account; nothing reaches Firebase.
// node scripts/capture-nurse-templates.mjs <ref|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { extensionSource } from './ficha-capture-harness.mjs';
import path from 'node:path';

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-nurse-templates.mjs <ref|WORKTREE> <directorio>');
await mkdir(directory, { recursive: true });
const source = extensionSource(revision);
const files = ['plantillas/nurse-templates-model.js', 'plantillas/nurse-templates-clinical.js', 'plantillas/nurse-templates-runtime.js',
  'plantillas/hhr-nurse-templates-fields.js', 'plantillas/hhr-nurse-templates-channel.js', 'plantillas/hhr-nurse-templates-styles.js',
  'plantillas/hhr-nurse-templates-patient.js', 'plantillas/hhr-nurse-templates-manager.js', 'plantillas/hhr-nurse-templates-picker.js'];

const tile = (name, value) => `<div class="MuiPaper-root"><div class="MuiCardContent-root"><p>${name}</p>${value}<p>15-04-2026 08:15</p></div></div>`;
const html = `<!doctype html><html lang="es"><body style="margin:0;font:14px system-ui;background:#f4f6f5">
  <div id="vitalSignsEntry" class="MuiPaper-root" style="margin:16px;padding:8px;background:#fff"><span class="MuiCardHeader-title">Signos vitales</span>
    <div class="MuiCardContent-root"><div class="MuiStack-root" style="display:flex;gap:16px">
      ${tile('Presión', '<div class="MuiStack-root"><h5>118</h5><h5>/</h5><h5>72</h5></div>')}${tile('Fre. Cardíaca', '<h5>78</h5>')}
      ${tile('Saturación O2', '<h5>96</h5>')}${tile('Tº axilar', '<h5>36,8</h5>')}</div></div></div>
  <div class="MuiModal-root" role="presentation" style="position:fixed;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.3)">
    <div class="MuiDialog-paper" role="dialog" aria-label="Nueva evolución" style="background:#fff;padding:20px;border-radius:8px;inline-size:640px">
      <h2 style="margin:0 0 10px;font-size:18px">Nueva evolución</h2>
      <textarea id="evolution-text" rows="10" style="inline-size:100%;box-sizing:border-box;font:14px/1.5 system-ui;padding:10px"></textarea>
    </div></div></body></html>`;

// The service worker, in the page: the real runtime, a fictional account and this page's storage.
const worker = `(() => {
  const data = {}, docs = new Map();
  const client = {
    signIn: async () => ({ uid: 'hhrn_demo', idToken: 'id', refreshToken: 'r', expiresIn: 3600, name: 'Enfermera Ejemplo' }),
    refresh: async () => ({ idToken: 'id', expiresIn: 3600 }), list: async () => [...docs.values()],
    put: async (_u, _t, item) => { docs.set(item.id, item); }, remove: async (_u, _t, id) => { docs.delete(id); },
  };
  // Eloísa's answers for episode 501, shaped like the HAR of 28-11-2026: two measurements today, an antibiotic since
  // three days ago, a principal diagnosis.
  const today = HhrNurseTemplatesModel.clock().fecha, [d, m, y] = today.split('-');
  const ago = days => new Date(Date.UTC(+y, +m - 1, +d - days, 15)).toISOString().replace('.000Z', '-05:00').replace('T15', 'T10');
  const camp = (id, value) => ({ id, value });
  const clinical = {
    resolveSession: async () => ({ info: { practitionerId: 'demo' } }),
    fetchEvaluationForms: async () => ({ forms: [
      { formCodigo: 'VITAL_SIGNS', metaCampList: [camp('SIGNS_FechaHora', today + ' 08:15'), camp('global_PresArtSent', '118/72'), camp('global_Pulso', '78')] },
      { formCodigo: 'VITAL_SIGNS', metaCampList: [camp('SIGNS_FechaHora', today + ' 11:40'), camp('global_PresArtSent', '130/80'), camp('global_Pulso', '92')] },
    ] }),
    fetchCurrentMedicationEntries: async () => ({ entries: [{ virtualMedicalProductId: 1, virtualMedicalProductName: 'Ceftriaxona',
      posology: '2 g cada 24 horas EV', isAntimic: true, startDateTime: ago(3) }] }),
    readJson: async () => ({ data: [{ name: 'Neumonía adquirida en la comunidad', internalCode: 'J18.9', isPrincipal: true }] }),
  };
  const runtime = HhrNurseTemplatesRuntime.create({ client, clinical, authorize: async () => true, resolveSession: async () => ({ info: { practitionerId: 'demo' } }),
    chrome: { runtime: { getURL: p => 'chrome-extension://demo/' + p }, storage: { local: {
      get: async key => ({ [key]: data[key] && structuredClone(data[key]) }), set: async values => Object.assign(data, structuredClone(values)) } } } });
  window.chrome = { runtime: { id: 'demo', getURL: p => 'chrome-extension://demo/' + p, lastError: null,
    sendMessage: (message, reply) => runtime.handle(message, { tab: { id: 1, url: location.href } }).then(view => reply({ ...view, ok: true }), error => reply({ ok: false, error: error.message })) } };
})();`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'es-CL', timezoneId: 'Pacific/Easter' });
  // A secure page, as Eloísa's is: the runtime hashes the Eloísa user with crypto.subtle.
  await page.route('https://ficha.example.test/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto('https://ficha.example.test/dashboard/encounter-list-nurse/501');
  for (const file of files.slice(0, 3)) await page.addScriptTag({ content: await source(file) });
  await page.addScriptTag({ content: worker });
  for (const file of files.slice(3)) await page.addScriptTag({ content: await source(file) });
  await page.evaluate(() => globalThis.HhrNurseTemplatesPicker.create());
  // Two templates saved before, as «Mis plantillas» would.
  await page.evaluate(() => Promise.all([
    globalThis.HhrNurseTemplatesChannel.ask('save', { item: { title: 'Ingreso de turno', body: 'Recibo paciente vigil, orientado.\nSignos: {signos}.\nDolor EVA {EVA}.' } }),
    globalThis.HhrNurseTemplatesChannel.ask('save', { item: { title: 'Curación', body: 'Se realiza curación de {zona}. Sin signos de infección.' } }),
  ]));

  const editor = page.locator('#evolution-text');
  await editor.click();
  const chip = page.locator('[data-hhr-templates-ui="picker"] >> .chip');
  assert.equal(await chip.isVisible(), true, 'Con el campo enfocado aparece el botón de plantillas');
  await editor.pressSequentially('Turno de día. /ingr');
  const panel = page.locator('[data-hhr-templates-ui="picker"] >> .panel');
  await panel.waitFor();
  const options = page.locator('[data-hhr-templates-ui="picker"] >> li[role="option"]');
  assert.deepEqual(await options.locator('strong').allTextContents(), ['Ingreso de turno'], 'La búsqueda filtra por el nombre');
  const [box, field] = await Promise.all([panel.boundingBox(), editor.boundingBox()]);
  assert.ok(box.y > field.y && box.y < field.y + field.height && box.x >= field.x, 'La lista se abre junto al cursor, dentro del editor: ' + JSON.stringify([box, field]));
  await page.screenshot({ path: path.join(directory, 'buscar.png') });

  await editor.press('Enter');
  // Two measurements today: it asks which one, the latest first.
  await page.locator('[data-hhr-templates-ui="picker"] >> .head').filter({ hasText: '¿De qué toma' }).waitFor();
  assert.deepEqual(await options.locator('strong').allTextContents(), ['11:40 · la última', '08:15']);
  await page.screenshot({ path: path.join(directory, 'elegir-toma.png') });
  await editor.press('Enter');
  await panel.waitFor({ state: 'hidden' });
  const value = await editor.inputValue();
  // The measurement's own signs, and the card's for what the form does not carry (SatO₂, T°).
  assert.equal(value, 'Turno de día. Recibo paciente vigil, orientado.\nSignos: PA 130/80 · FC 92 · SatO₂ 96 · T° 36,8.\nDolor EVA {EVA}.');
  assert.equal(await editor.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '{EVA}', 'Queda seleccionado el campo pendiente');
  assert.equal(await panel.isHidden(), true);
  await page.keyboard.type('2');
  assert.match(await editor.inputValue(), /Dolor EVA 2\.$/, 'Se escribe sobre el campo pendiente');
  await page.keyboard.press('ControlOrMeta+z');
  assert.match(await editor.inputValue(), /Dolor EVA \{EVA\}\.$/, 'Deshacer funciona como al escribir');

  // Escape leaves the «/» as typed; a date does not open the list.
  await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
  await editor.pressSequentially(' 28/11 ');
  assert.equal(await panel.isHidden(), true, 'Una fecha no abre la lista');
  await editor.pressSequentially('/');
  await panel.waitFor();
  await editor.press('Escape');
  assert.equal(await panel.isHidden(), true);
  assert.match(await editor.inputValue(), /28\/11 \/$/);

  // «Mis plantillas» from the list, inside Eloísa's dialog.
  await editor.pressSequentially('x');
  await editor.press('Backspace');
  await editor.press('Backspace');
  await editor.pressSequentially(' /');
  await page.locator('[data-hhr-templates-ui="picker"] >> [data-act="manage"]').dispatchEvent('mousedown');
  const manager = page.locator('[data-hhr-templates-ui="manager"] >> dialog');
  await manager.waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('[data-hhr-templates-ui="manager"]').closest('.MuiModal-root') !== null), true,
    'El administrador vive dentro del diálogo de Eloísa');
  await page.locator('[data-hhr-templates-ui="manager"] >> .state').filter({ hasText: 'este equipo' }).waitFor();
  assert.deepEqual(await page.locator('[data-hhr-templates-ui="manager"] >> aside li button').allTextContents(), ['Curación', 'Ingreso de turno']);
  await page.locator('[data-hhr-templates-ui="manager"] >> [name="title"]').fill('Alta');
  await page.locator('[data-hhr-templates-ui="manager"] >> [name="body"]').fill('Se entrega epicrisis el ');
  await page.locator('[data-hhr-templates-ui="manager"] >> .fields button', { hasText: '{fecha}' }).click();
  await page.locator('[data-hhr-templates-ui="manager"] >> .save').click();
  await page.locator('[data-hhr-templates-ui="manager"] >> .message').filter({ hasText: 'Guardada.' }).waitFor();
  assert.deepEqual(await page.locator('[data-hhr-templates-ui="manager"] >> aside li button').allTextContents(), ['Alta', 'Curación', 'Ingreso de turno']);
  assert.equal(await page.locator('[data-hhr-templates-ui="manager"] >> [name="body"]').inputValue(), 'Se entrega epicrisis el {fecha}');
  await page.screenshot({ path: path.join(directory, 'mis-plantillas.png') });

  // An own field, a template that reads drugs, diagnosis and the 08:15 signs, and a value of this patient.
  const manage = selector => page.locator('[data-hhr-templates-ui="manager"] >> ' + selector);
  await manage('.new-field').click();
  assert.equal(await manage('[name="title"]').inputValue(), '{firma}');
  await manage('[name="body"]').fill('EU Ana Ejemplo');
  await manage('.save').click();
  await manage('.message').filter({ hasText: 'Guardada.' }).waitFor();
  await manage('.fields button[data-own]', { hasText: '{firma}' }).waitFor();
  await manage('.new').click();
  await manage('[name="title"]').fill('Control ATB');
  await manage('[name="body"]').fill('Día {dias-atb} de ATB: {ATB}. Dx: {diagnostico-cie10}. 8 h: PA {PA@08:00}. {firma}');
  await manage('.save').click();
  await manage('.message').filter({ hasText: 'Guardada.' }).waitFor();
  await manage('.patient-fields').click();
  const dx = manage('.patient-field').filter({ hasText: '{diagnostico-cie10}' });
  await dx.locator('.original').filter({ hasText: 'J18.9' }).waitFor();
  assert.equal(await dx.locator('.original').textContent(), 'Neumonía adquirida en la comunidad (J18.9)');
  assert.equal(await manage('.patient-field').filter({ hasText: '{dias:ceftriaxona}' }).locator('.original').textContent(), '4');
  await dx.locator('input').fill('NAC grave, en tratamiento');
  await dx.locator('button').click();
  await dx.locator('.saved').filter({ hasText: 'Usa tu valor' }).waitFor();
  await page.screenshot({ path: path.join(directory, 'campos-del-paciente.png') });
  await manage('.close').click();

  await editor.fill('');
  await editor.pressSequentially('/control');
  await options.first().waitFor();
  await editor.press('Enter');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await editor.inputValue(),
    'Día 4 de ATB: Ceftriaxona 2 g cada 24 horas EV (día 4). Dx: NAC grave, en tratamiento. 8 h: PA 118/72. EU Ana Ejemplo');
  console.log('Plantillas de enfermería', revision, 'ok');
} finally {
  await browser.close();
}
