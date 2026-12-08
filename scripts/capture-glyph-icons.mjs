// The small controls that used to draw a character as their icon, each with the sheets of a revision: the pauta's
// pin and refresh, «Un día como hoy»'s close, the worklist's saved handoff and the handoff editor's close. On the
// change, each one draws the set's icon from the ficha's tokens and keeps its accessible name (DEC-128).
// node scripts/capture-glyph-icons.mjs <ref|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { extensionSource } from './ficha-capture-harness.mjs';

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-glyph-icons.mjs <ref|WORKTREE> <directorio>');
await mkdir(directory, { recursive: true });
const source = async name => String(await extensionSource(revision)(name));

// Each control's words as the revision's script writes them: the character, or nothing when CSS draws the icon.
const [checklistJs, drawerJs, presentationJs] = await Promise.all(['clinico/clinical-checklist-dialog.js',
  'listas/hhr-worklist-drawer.js', 'listas/hhr-native-worklist-presentation.js'].map(source));
const glyph = (script, character) => script.includes(`'${character}'`) ? character : '';
// The worklist writes its rules in a script; the saved handoff's are the ones between these two rules.
const handoffCss = presentationJs.slice(presentationJs.indexOf('.hhr-worklist-handoff { text-align:center; }'),
  presentationJs.indexOf('.hhr-hospitalized-panel .hhr-worklist-activity'));
const [tokens, checklistCss, worklistCss] = await Promise.all(['ficha/hhr-ficha-tokens.css', 'clinico/clinical-checklist.css',
  'listas/hhr-nursing-worklist.css'].map(source));

const html = `<!doctype html><html lang="es" data-hhr-ficha-theme="compacto"><meta charset="utf-8">
<style>${tokens}</style><style>${checklistCss}</style><style>${worklistCss}</style><style>${handoffCss}</style>
<style>
  body { margin:0; padding:16px; display:grid; gap:14px; justify-items:start; background:#f4f6f5; font:14px system-ui; }
  h1 { margin:0; font:600 12px system-ui; color:#50625e; }
  .sheet-row { display:flex; gap:24px; align-items:start; }
  dialog[open] { position:static; margin:0; }
  .hhr-checklist-dialog { inline-size:320px; padding:12px; border:1px solid #dce5e2; border-radius:8px; background:#fff; }
  /* In the page it floats over the list; here it stands in a row, so its height is its own. */
  [data-hhr-daily-births-dialog] { inline-size:300px; max-height:none; }
  table { border-collapse:collapse; background:#fff; } td { padding:6px 12px; border-bottom:1px solid #e0e0e0; }
  iframe { inline-size:420px; block-size:64px; border:1px solid #dce5e2; background:#fff; }
</style>
<h1>Pauta: fijar, fijada y actualizar</h1>
<dialog open class="hhr-checklist-dialog" aria-label="Aplicar pauta"><div class="hhr-checklist-template-row">
  <div class="hhr-checklist-template-caption"><label for="template">Plantilla</label><span class="hhr-checklist-version">v1</span></div>
  <select id="template"><option>Control de prueba</option></select>
  <button type="button" class="hhr-checklist-sync" data-hhr-checklist-tool="star" aria-pressed="false"
    aria-label="Fijar pauta favorita">${glyph(checklistJs, '☆')}</button>
  <button type="button" class="hhr-checklist-sync" data-hhr-checklist-tool="refresh"
    aria-label="Actualizar plantillas">${glyph(checklistJs, '↻')}</button>
</div><div class="hhr-checklist-template-row">
  <div class="hhr-checklist-template-caption"></div><select aria-label="Plantilla fijada"><option>Control de prueba</option></select>
  <button type="button" class="hhr-checklist-sync" data-hhr-checklist-tool="star" aria-pressed="true"
    aria-label="Quitar pauta favorita">${glyph(checklistJs, '★')}</button>
</div></dialog>
<div class="sheet-row">
  <dialog open data-hhr-daily-births-dialog aria-label="Un día como hoy"><header><h2>Un día como hoy</h2>
    <button type="button" aria-label="Cerrar">${glyph(drawerJs, '×')}</button></header>
    <div class="hhr-daily-body"><p>Una efeméride de prueba.</p></div></dialog>
  <table><tr><td>Paciente Sintetico Prueba</td><td class="hhr-worklist-handoff">
    <button type="button" data-hhr-handoff-episode="501" data-hhr-handoff-confirmed="1"
      aria-label="Guardado en HHR · Día · 08-12-2026. Abrir entrega de turno">Entrega</button></td></tr></table>
</div>
<h1>Editor de entrega de turno</h1>
<iframe title="Entrega de turno" src="https://hhr.test/nursing-handoff-editor.html"></iframe>`;

// What a control shows: its words, its name, and the icon its pseudo-element draws.
const look = (element, pseudo) => {
  const style = getComputedStyle(element, pseudo);
  return { words: element.textContent.trim(), name: element.getAttribute('aria-label'), content: style.content,
    mask: style.maskImage.slice(0, 24), icon: style.maskImage, width: style.width, height: style.height };
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 420 }, deviceScaleFactor: 2, locale: 'es-CL' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // The editor is an extension page: its HTML and sheets from the revision, no script (it would ask the worker).
  await page.route('https://hhr.test/**', async route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (name.endsWith('.js')) return route.fulfill({ contentType: 'text/javascript', body: '' });
    const body = await source(name).catch(() => null);
    if (body === null) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: name.endsWith('.css') ? 'text/css' : 'text/html', body });
  });
  await page.setContent(html);
  const editor = page.frameLocator('iframe').locator('#close');
  await editor.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(directory, 'iconos.png'), fullPage: true });
  const shown = {
    pin: await page.locator('[aria-label="Fijar pauta favorita"]').evaluate(look, '::before'),
    pinned: await page.locator('[aria-label="Quitar pauta favorita"]').evaluate(look, '::before'),
    refresh: await page.locator('[aria-label="Actualizar plantillas"]').evaluate(look, '::before'),
    births: await page.locator('[data-hhr-daily-births-dialog] header button').evaluate(look, '::before'),
    saved: await page.locator('[data-hhr-handoff-confirmed]').evaluate(look, '::after'),
    editor: await editor.evaluate(look, '::before'),
  };
  console.info('Íconos de controles', revision, JSON.stringify(Object.fromEntries(Object.entries(shown)
    .map(([key, { words, content, mask, width }]) => [key, { words, content, mask, width }]))));
  assert.deepEqual(errors, []);
  if (revision === 'WORKTREE') {
    // Every control keeps its name, shows no character and draws an icon of the set, 16 px (DEC-128).
    for (const [key, control] of Object.entries(shown)) {
      assert.ok(control.name, key + ' conserva su nombre accesible');
      assert.equal(control.content, '""', key + ' no escribe un carácter');
      assert.equal(control.mask, 'url("data:image/svg+xml,', key + ' dibuja un ícono del set: ' + JSON.stringify(control));
      assert.deepEqual([control.width, control.height], ['16px', '16px'], key + ' mide lo que mide un ícono de la ficha');
    }
    assert.deepEqual(['pin', 'refresh', 'births', 'editor'].map(key => shown[key].words), ['', '', '', '']);
    // The saved handoff hides its words behind the check, as it hid them behind the character.
    assert.equal(shown.saved.words, 'Entrega');
    assert.notEqual(shown.pin.icon, shown.pinned.icon, 'Una pauta fijada rellena su estrella');
    assert.notEqual(shown.pin.icon, shown.refresh.icon, 'Fijar y actualizar no comparten ícono');
    assert.equal(shown.births.icon, shown.editor.icon, 'Cerrar es el mismo ícono en ambas ventanas');
  }
  console.info('Íconos de controles', revision, 'ok');
} finally {
  await browser.close();
}
