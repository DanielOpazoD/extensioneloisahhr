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
// Shared utilities and Eloísa map first, as the manifest and the worker load them.
const files = ['contratos/shared-text-dom.js', 'contratos/eloisa-map.js', 'plantillas/nurse-templates-model.js', 'plantillas/nurse-templates-clinical.js', 'plantillas/nurse-templates-runtime.js',
  'plantillas/hhr-nurse-templates-fields.js', 'plantillas/hhr-nurse-templates-channel.js', 'plantillas/hhr-nurse-templates-styles.js',
  'plantillas/hhr-nurse-templates-tokens.js', 'plantillas/hhr-nurse-templates-insert.js', 'plantillas/hhr-nurse-templates-patient.js',
  'plantillas/hhr-nurse-templates-confirm.js', 'plantillas/hhr-nurse-templates-manager.js', 'plantillas/hhr-nurse-templates-picker.js'];
// A revision from before the extension's own confirmation (DEC-127) has no confirm file, and asks with the browser's.
const CONFIRM = 'plantillas/hhr-nurse-templates-confirm.js';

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
    // Offline on demand: a change then waits on this computer, as it does without a connection to HHR.
    put: async (_u, _t, item) => { if (window.hhrOffline) throw Error('sin conexión'); docs.set(item.id, item); },
    remove: async (_u, _t, id) => { docs.delete(id); },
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
  // Her HHR account linked as the sign-in page does it (plantillas-login.html), with a fictional RUT.
  window.hhrSignIn = () => runtime.handle({ action: 'signIn', rut: '12345678-5', password: 'clave-ficticia' },
    { url: 'chrome-extension://demo/plantillas-login.html', tab: { id: 1, url: location.href } });
  window.chrome = { runtime: { id: 'demo', getURL: p => 'chrome-extension://demo/' + p, lastError: null,
    sendMessage: (message, reply) => runtime.handle(message, { tab: { id: 1, url: location.href } }).then(view => reply({ ...view, ok: true }), error => reply({ ok: false, error: error.message })) } };
})();`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'es-CL', timezoneId: 'Pacific/Easter' });
  // A secure page, as Eloísa's is: the runtime hashes the Eloísa user with crypto.subtle.
  await page.route('https://ficha.example.test/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto('https://ficha.example.test/dashboard/encounter-list-nurse/501');
  // The tokens every page of the ficha loads (manifest, document_start), with no mark of the view: «Eloísa original».
  await page.addStyleTag({ content: await source('ficha/hhr-ficha-tokens.css') });
  for (const file of files.slice(0, 5)) {
    try { await page.addScriptTag({ content: await source(file) }); } catch (error) {
      if (file !== 'contratos/shared-text-dom.js') throw error;
    }
  }
  await page.addScriptTag({ content: worker });
  for (const file of files.slice(5)) {
    try { await page.addScriptTag({ content: await source(file) }); } catch (error) { if (file !== CONFIRM) throw error; }
  }
  await page.evaluate(() => globalThis.HhrNurseTemplatesPicker.create());
  const picker = selector => page.locator('[data-hhr-templates-ui="picker"] >> ' + selector);
  const manage = selector => page.locator('[data-hhr-templates-ui="manager"] >> ' + selector);
  const panel = picker('.panel'), options = picker('li[role="option"]');
  const editor = page.locator('#evolution-text');
  const press = async selector => { await picker(selector).dispatchEvent('mousedown'); };
  const insertData = async (group, item) => {
    await manage('.insert').click();
    await manage('.insert-menu summary').filter({ hasText: group }).click();
    await manage('.insert-menu .insert-item').filter({ hasText: item }).click();
  };

  // A field that is empty shows the discreet icon; with text, only under the pointer.
  await editor.click();
  assert.equal(await picker('.chip').isVisible(), true, 'Un campo vacío muestra el ícono de plantillas');

  // First time: only the list, empty, and ⋯ with the rest. Only the professional’s own templates are listed.
  await editor.pressSequentially('/');
  await panel.waitFor();
  assert.equal(await picker('.status').textContent(), '', 'Sin problemas, el «/» no dice nada del estado');
  assert.equal(await picker('.more-menu').isHidden(), true, 'Lo demás espera detrás de ⋯');
  await press('.more');
  assert.equal(await picker('.more-menu').isVisible(), true);
  await press('[data-act="manage"]');
  await manage('dialog').waitFor();
  const tplLook = await manage('dialog').evaluate(dialog => {
    const s = getComputedStyle(dialog), h = getComputedStyle(dialog.querySelector('header h2'));
    return [s.borderTopLeftRadius, s.borderTopWidth, h.fontSize + '/' + h.fontWeight];
  });
  assert.deepEqual(tplLook, ['8px', '1px', '15px/600'], 'El gestor de plantillas usa el lenguaje compacto (DEC-067): ' + JSON.stringify(tplLook));
  // Close and the arrows are icons of the family, drawn by a mask with no character of the font (DEC-128). This page has
  // no mark of the view, as in «Eloísa original»: the icons reach the shadow root from the page's :root.
  if (revision === 'WORKTREE') {
    const drawn = await manage('dialog').evaluate(dialog => {
      const icon = (selector, pseudo) => {
        const el = dialog.querySelector(selector), style = getComputedStyle(el, pseudo);
        return [el.textContent.trim(), style.content, style.maskImage.slice(0, 24), style.width];
      };
      return [icon('.close', '::before'), icon('.insert', '::after'), icon('.own summary', '::before')];
    });
    const svg = 'url("data:image/svg+xml,';
    assert.deepEqual(drawn, [['', '""', svg, '16px'], ['Insertar dato', '""', svg, '14px'], ['Mis campos', '""', svg, '14px']],
      'Cerrar y las flechas de «Mis plantillas» son íconos del set, sin caracteres de la fuente (DEC-128): ' + JSON.stringify(drawn));
  }
  await manage('.sync[data-state="local"]').waitFor();
  if (revision === 'WORKTREE') {
    assert.equal(await manage('.templates button').count(), 0);
    assert.equal(await manage('.text').innerText(), '');
  }
  assert.equal(await manage('.sync').getAttribute('data-state'), 'local');
  assert.equal(await manage('.sync .state').textContent(), '', 'El punto dice el estado; las palabras, solo si algo la necesita');
  await page.screenshot({ path: path.join(directory, 'bienvenida.png') });

  // A user-created template with two fields. Leaving the text converts the codes to pills.
  await manage('[name="title"]').fill('Ingreso de turno');
  await manage('.text').fill('Recibo paciente vigil y orientado. Signos: {signos}. Dolor EVA {EVA}.');
  await manage('[name="title"]').focus();
  assert.deepEqual(await manage('.text .pill').allTextContents(), ['Signos vitales', 'Dolor (EVA)']);
  await manage('.save').click();
  await manage('.message').filter({ hasText: 'Guardada.' }).waitFor();

  // Her own field, from «Mis campos», folded at the foot of the list.
  await manage('.own summary').click();
  await manage('.own-list .link').click();
  await manage('[name="title"]').fill('firma');
  await manage('.text').fill('EU Ana Ejemplo');
  await manage('.save').click();
  await manage('.message').filter({ hasText: 'Guardada.' }).waitFor();
  assert.deepEqual(await manage('.own-list li button:not(.link)').allTextContents(), ['firma']);
  assert.deepEqual(await manage('.templates li button').allTextContents(), ['Ingreso de turno'], 'Los campos no se mezclan con las plantillas');

  // A template written with «Insertar dato»: no braces, no codes.
  await manage('.new').click();
  await manage('[name="title"]').fill('Control ATB');
  await manage('.text').click();
  await page.keyboard.type('Día ');
  await insertData('Medicamentos', 'Día del antibiótico');
  await page.keyboard.type(' de ATB: ');
  await insertData('Medicamentos', 'Antibióticos con su día');
  await page.keyboard.type('. Dx: ');
  await insertData('Diagnóstico', 'Diagnóstico y CIE-10');
  await page.keyboard.type('. 8 h: PA ');
  await manage('.insert').click();
  await manage('.insert-menu summary').filter({ hasText: 'Signos vitales' }).click();
  await manage('.insert-menu .insert-form select').selectOption('PA');
  await page.screenshot({ path: path.join(directory, 'insertar-dato.png') });
  await manage('.insert-menu .insert-form button').filter({ hasText: 'Insertar' }).click();
  await page.keyboard.type('. ');
  await insertData('Mis campos', 'firma');
  assert.deepEqual(await manage('.text .pill').allTextContents(),
    ['Día de antibiótico', 'Antibióticos', 'Diagnóstico y CIE-10', 'Presión · 08:00', 'Firma']);
  await manage('.preview summary').click();
  await manage('.preview-text').filter({ hasText: 'Ceftriaxona' }).waitFor();
  assert.equal(await manage('.preview-text').textContent(),
    'Día 4 de ATB: Ceftriaxona 2 g cada 24 horas EV (día 4). Dx: Neumonía adquirida en la comunidad (J18.9). 8 h: PA 118/72. EU Ana Ejemplo');
  await manage('.save').click();
  await manage('.message').filter({ hasText: 'Guardada.' }).waitFor();
  await page.screenshot({ path: path.join(directory, 'mis-plantillas.png') });

  // Deleting asks in the extension's own dialog (DEC-127), never the browser's: the question and its sentence, the way
  // back with the focus and the verb in red. Esc and «Cancelar» keep the template, and «Mis plantillas» stays open.
  const ownConfirm = await page.evaluate(() => Boolean(globalThis.HhrNurseTemplatesConfirm));
  const confirmDialog = manage('dialog.confirm');
  const asked = () => confirmDialog.evaluate(dialog => {
    const root = dialog.getRootNode(), named = attribute => root.getElementById(dialog.getAttribute(attribute))?.textContent;
    const go = dialog.querySelector('.confirm-go');
    return { role: dialog.getAttribute('role'), modal: dialog.matches(':modal'), name: named('aria-labelledby'), detail: named('aria-describedby'),
      buttons: [...dialog.querySelectorAll('button')].map(button => button.textContent), focus: root.activeElement?.textContent,
      tone: go.dataset.tone || '', ink: getComputedStyle(go).color, question: getComputedStyle(dialog.querySelector('.confirm-question')).fontSize,
      // As tall as what it says: a modal <dialog> with a height of its own stretched to the window.
      fits: dialog.getBoundingClientRect().height < 160 };
  });
  if (ownConfirm) {
    await manage('.remove').click();
    await confirmDialog.waitFor();
    assert.deepEqual(await asked(), { role: 'alertdialog', modal: true, name: '¿Eliminar la plantilla «Control ATB»?',
      detail: 'Se elimina de este equipo.', buttons: ['Cancelar', 'Eliminar plantilla'], focus: 'Cancelar', tone: 'danger',
      ink: 'rgb(198, 40, 40)', question: '15px', fits: true }, 'La pregunta de eliminar es la de la extensión');
    await page.screenshot({ path: path.join(directory, 'eliminar.png') });
    await page.keyboard.press('Escape');
    await confirmDialog.waitFor({ state: 'detached' });
    assert.equal(await manage('dialog:not(.confirm)').evaluate(dialog => dialog.open), true, 'Esc cierra la pregunta, no «Mis plantillas»');
    await manage('.remove').click();
    await manage('dialog.confirm .confirm-back').click();
    await confirmDialog.waitFor({ state: 'detached' });
    assert.deepEqual(await manage('.templates li button').allTextContents(), ['Control ATB', 'Ingreso de turno'], 'Cancelar no elimina');
    // A template made to be deleted goes when the verb is pressed.
    await manage('.new').click();
    await manage('[name="title"]').fill('Borrador de prueba');
    await manage('.text').fill('Texto de prueba');
    await manage('.save').click();
    await manage('.message').filter({ hasText: 'Guardada.' }).waitFor();
    await manage('.remove').click();
    await manage('dialog.confirm .confirm-go').click();
    await confirmDialog.waitFor({ state: 'detached' });
    await manage('.templates li button').filter({ hasText: 'Borrador de prueba' }).waitFor({ state: 'detached' });
    assert.deepEqual(await manage('.templates li button').allTextContents(), ['Control ATB', 'Ingreso de turno']);
  }
  await manage('.close').click();

  // «Datos de este paciente», from ⋯: change the diagnosis for this patient only.
  await editor.fill('');
  await editor.pressSequentially('/');
  await panel.waitFor();
  await press('.more');
  await press('[data-act="patient"]');
  await manage('.patient-field').first().waitFor();
  assert.equal(await manage('#title').textContent(), 'Datos de este paciente');
  const dx = manage('.patient-field').filter({ hasText: 'Diagnóstico con CIE-10' });
  assert.equal(await dx.locator('.original').textContent(), 'Neumonía adquirida en la comunidad (J18.9)');
  assert.equal(await manage('.patient-field').filter({ hasText: 'Días de ceftriaxona' }).locator('.original').textContent(), '4');
  assert.equal(await manage('.patient-field input').count(), 0, 'Sin campos de texto hasta pedir «Cambiar»');
  await dx.locator('.link', { hasText: 'Cambiar' }).click();
  await dx.locator('input').fill('NAC grave, en tratamiento');
  await dx.locator('input').press('Enter');
  await dx.locator('.mine').waitFor();
  assert.equal(await dx.locator('.original').textContent(), 'NAC grave, en tratamientotuyo');
  await page.screenshot({ path: path.join(directory, 'datos-del-paciente.png') });
  await manage('.close').click();

  // The «/»: search, the measurement asked (two today), and the template with the patient's value.
  await editor.fill('');
  await editor.pressSequentially('Turno de día. /ingr');
  await options.first().waitFor();
  assert.deepEqual(await options.locator('strong').allTextContents(), ['Ingreso de turno']);
  const [box, field] = await Promise.all([panel.boundingBox(), editor.boundingBox()]);
  assert.ok(box.y > field.y && box.y < field.y + field.height && box.x >= field.x, 'La lista se abre junto al cursor: ' + JSON.stringify([box, field]));
  await page.screenshot({ path: path.join(directory, 'buscar.png') });
  await editor.press('Enter');
  await picker('.status').filter({ hasText: '¿De qué toma' }).waitFor();
  assert.deepEqual(await options.locator('strong').allTextContents(), ['11:40 · la última', '08:15']);
  await page.screenshot({ path: path.join(directory, 'elegir-toma.png') });
  await editor.press('ArrowDown');
  await editor.press('Enter');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await editor.inputValue(), 'Turno de día. Recibo paciente vigil y orientado. Signos: PA 118/72 · FC 78 · SatO₂ 96 · T° 36,8. Dolor EVA {EVA}.');
  assert.equal(await editor.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '{EVA}', 'Queda seleccionado el dato que falta');
  await page.keyboard.type('2');
  await page.keyboard.press('ControlOrMeta+z');
  assert.match(await editor.inputValue(), /Dolor EVA \{EVA\}\.$/, 'Deshacer funciona como al escribir');
  // A date does not open the list; Escape leaves the «/».
  await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
  await editor.pressSequentially(' 28/11 ');
  assert.equal(await panel.isHidden(), true, 'Una fecha no abre la lista');
  await editor.pressSequentially('/');
  await panel.waitFor();
  await editor.press('Escape');
  assert.equal(await panel.isHidden(), true);

  await editor.fill('');
  await editor.pressSequentially('/control');
  await options.first().waitFor();
  await editor.press('Enter');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await editor.inputValue(),
    'Día 4 de ATB: Ceftriaxona 2 g cada 24 horas EV (día 4). Dx: NAC grave, en tratamiento. 8 h: PA 118/72. EU Ana Ejemplo');
  // With text in it, the field's icon waits for the pointer.
  await page.mouse.move(5, 5);
  assert.equal(await picker('.chip').isHidden(), true, 'Con texto y sin el puntero encima, el ícono no aparece');
  await editor.hover();
  await picker('.chip').waitFor();
  // Signing out of her HHR account: with nothing waiting, the verb has the focus and no red; with a change that has
  // not reached the account, the sentence says it is lost, the verb is red and the way back has the focus (DEC-127).
  if (ownConfirm) {
    await page.evaluate(() => window.hhrSignIn());
    await editor.fill('');
    await editor.pressSequentially('/');
    await panel.waitFor();
    await press('.more');
    await press('[data-act="manage"]');
    await manage('.unlink-account').waitFor();
    await manage('.unlink-account').click();
    await confirmDialog.waitFor();
    const { detail, buttons, focus, tone } = await asked();
    assert.deepEqual({ detail, buttons, focus, tone }, { detail: 'Tus plantillas siguen en tu cuenta HHR.', buttons: ['Cancelar', 'Cerrar sesión'],
      focus: 'Cerrar sesión', tone: '' }, 'Cerrar sesión sin nada pendiente no pierde nada');
    await page.keyboard.press('Escape');
    await confirmDialog.waitFor({ state: 'detached' });
    await page.evaluate(() => { window.hhrOffline = true; });
    await manage('.templates li button').filter({ hasText: 'Ingreso de turno' }).click();
    await page.keyboard.type('Sin novedades. ');
    await manage('.save').click();
    await manage('.sync[data-state="pending"]').waitFor();
    if (revision === 'WORKTREE') {
      // The template is saved locally. Only a further change should ask for confirmation.
      await manage('.new').click();
      assert.equal(await confirmDialog.count(), 0);
      assert.equal(await manage('[name="title"]').inputValue(), '');
      await manage('[name="title"]').fill('Sin guardar');
      await manage('.close').click();
      assert.equal((await asked()).name, '¿Descartar los cambios sin guardar?');
      await manage('dialog.confirm .confirm-go').click();
      await manage('dialog').waitFor({ state: 'detached' });
      await editor.fill('');
      await editor.pressSequentially('/');
      await panel.waitFor();
      await press('.more');
      await press('[data-act="manage"]');
      await manage('.sync[data-state="pending"]').waitFor();
      await manage('.templates li button').filter({ hasText: 'Ingreso de turno' }).click();
    }
    await manage('.unlink-account').click();
    await confirmDialog.waitFor();
    const waiting = await asked();
    assert.deepEqual({ detail: waiting.detail, focus: waiting.focus, tone: waiting.tone }, { focus: 'Cancelar', tone: 'danger',
      detail: 'Un cambio aún no llega a tu cuenta HHR: se pierde al cerrar la sesión.' }, 'Cerrar sesión con un cambio pendiente lo dice');
    await page.screenshot({ path: path.join(directory, 'cerrar-sesion.png') });
    await manage('dialog.confirm .confirm-go').click();
    await manage('.sync[data-state="local"]').waitFor();
    assert.equal(await manage('.unlink-account').isHidden(), true, 'La sesión se cerró en este equipo');
  }
  console.log('Plantillas de enfermería', revision, 'ok');
} finally {
  await browser.close();
}
