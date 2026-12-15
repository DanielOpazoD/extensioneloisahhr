// Rank the actual sheets in the synthetic fixture. A trace changes timings, so compare
// attempts here and measure end-to-end latency separately with the extension installed.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { summaryPage } from '../summary-visual-fixture.mjs';
import { openSummary, option } from './page.mjs';
import { fichaAssets, settle } from '../ficha-capture-harness.mjs';

const revision = option('revision', 'WORKTREE');
const installed = option('installed');
const rebuild = option('rebuild');
assert(!rebuild || !(option('section') || option('check') || installed),
  'El reemplazo sin marcas requiere la maqueta completa y se mide fuera del presupuesto habitual');
const sources = new Map();
const viewport = {width:1488, height:833};
async function openFixture() {
  if (!installed) {
    const assets = await fichaAssets(revision);
    for (const path of assets.styles) sources.set((await assets.source(path)).trim(), path);
    return openSummary({revision, ...viewport});
  }
  assert(typeof installed === 'string' && !option('revision') && !option('check'), 'Indica solo --installed=carpeta');
  const dir = resolve(installed);
  for (const file of await readdir(dir,{recursive:true})) {
    if (file.endsWith('.css')) sources.set((await readFile(resolve(dir,file),'utf8')).trim(), file);
  }
  const browser = await chromium.launchPersistentContext('', {
    channel:'chromium', headless:true, viewport, locale:'es-CL', timezoneId:'Pacific/Easter',
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  try {
    const url = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/1';
    const page = browser.pages()[0];
    await browser.route('**/*', route => route.request().url() === url ?
      route.fulfill({contentType:'text/html',body:summaryPage()}) : route.abort());
    await page.goto(url);
    await page.locator('[data-hhr-reading="vital-grid"]').waitFor({timeout:8000});
    await settle(page);
    return {browser,page};
  } catch (error) { await browser.close(); throw error; }
}
const { browser, page } = await openFixture();
const timeout = setTimeout(() => browser.close(), 30000);
try {
  const cdp = await page.context().newCDPSession(page);
  const ids = new Set();
  const injected = new Set();
  cdp.on('CSS.styleSheetAdded', ({ header }) => {
    ids.add(header.styleSheetId);
    if (header.origin === 'injected') injected.add(header.styleSheetId);
  });
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const sheets = new Map();
  for (const styleSheetId of ids) {
    const { text } = await cdp.send('CSS.getStyleSheetText', {styleSheetId});
    const path = sources.get(text.trim());
    if (path) sheets.set(styleSheetId, path);
  }
  if (!installed) assert.equal(sheets.size, sources.size, 'No se identificaron todas las hojas de la ficha');
  const rows = [];
  cdp.on('Tracing.dataCollected', ({value}) => {
    for (const event of value) {
      if (event.name === 'SelectorStats') rows.push(...(event.args.selector_stats?.selector_timings || []));
    }
  });
  const complete = new Promise(resolve => {
    cdp.once('Tracing.tracingComplete', resolve);
    page.once('close', resolve);
  });
  const fresh = rebuild && await page.evaluateHandle(html => {
    const fixture = new DOMParser().parseFromString(html, 'text/html');
    return fixture.querySelector('main .frame');
  }, summaryPage());
  await cdp.send('Tracing.start', {
    categories:'devtools.timeline,disabled-by-default-blink.debug', transferMode:'ReportEvents',
  });
  if (fresh) {
    await page.evaluate(frame => {
      document.querySelector('main .frame').replaceWith(document.importNode(frame, true));
      window.fichaFixture.changeEncounter('2');
    }, fresh);
    await fresh.dispose();
  } else await page.evaluate(section => {
    const main = document.querySelector('main');
    const target = section ? main.querySelector(section) : main;
    if (!target) throw new Error('La sección solicitada no existe');
    target.replaceWith(target.cloneNode(true));
  }, option('section', ''));
  await settle(page);
  await cdp.send('Tracing.end');
  await complete;
  assert.equal(await page.locator('[data-hhr-reading="vital-grid"]').count(), 1);
  if (installed) {
    // Chrome hides the source of injected CSS. Estimate the name from distinct selectors.
    const unique = await page.evaluate(files => {
      const owner = new Map();
      function visit(rules, name) {
        for (const rule of rules) {
          const key = rule.selectorText;
          if (key) owner.set(key, !owner.has(key) || owner.get(key) === name ? name : null);
          if (rule.cssRules) visit(rule.cssRules, name);
        }
      }
      const sheet = new CSSStyleSheet();
      for (const [text,name] of files) {
        sheet.replaceSync(text);
        visit(sheet.cssRules,name);
      }
      return Object.fromEntries(owner);
    }, [...sources]);
    for (const [id, group] of Object.entries(Object.groupBy(rows, row => row.style_sheet_id))) {
      if (!injected.has(id) || sheets.has(id)) continue;
      const evidence = new Map();
      for (const key of new Set(group.map(row => row.selector))) {
        const name = unique[key];
        if (name) evidence.set(name, (evidence.get(name) || 0) + 1);
      }
      const [first, second] = [...evidence].sort((a,b) => b[1] - a[1]);
      const clear = first && (!second || first[1] >= 4 * second[1]);
      sheets.set(id, clear ? first[0] : 'inyectada sin identificar ' + id);
    }
    assert([...sheets.values()].includes('ficha/hhr-ficha-round-layout.css'), 'No se detectó el Resumen instalado');
  }
  const totals = new Map();
  for (const row of rows) {
    const name = sheets.get(row.style_sheet_id);
    if (!name) continue; // Omit fixture styles and anonymous style tags.
    const sum = totals.get(name) || { name, attempts:0, matches:0, microseconds:0 };
    sum.attempts += row.match_attempts;
    sum.matches += row.match_count;
    sum.microseconds += row['elapsed (us)'];
    totals.set(name, sum);
  }
  assert(totals.size && [...totals.values()].every(s => Number.isFinite(s.attempts + s.matches + s.microseconds)),
    'Chromium no entregó estadísticas de selectores válidas');
  const result = [...totals.values()].sort((a,b) => b.microseconds - a.microseconds);
  if (option('check')) {
    assert(!option('section'), 'El presupuesto se mide con el Resumen completo');
    // Use counts, not the timings of an instrumented browser on shared CI runners.
    const attempts = result.reduce((sum, row) => sum + row.attempts, 0);
    // Allow for browser variation while catching a regression hidden by gains elsewhere.
    const limits = { themes:42000, 'round-layout':35000, 'reading-labels':17500, chrome:24000, dialogs:15000,
      'order-details':7100, discharge:16500, views:3600, instruments:6700, 'care-plan':19000 };
    for (const [name, limit] of Object.entries(limits)) {
      const sheet = totals.get('ficha/hhr-ficha-' + name + '.css');
      assert(sheet?.attempts > 0, 'Falta la hoja de ' + name);
      if (['themes','round-layout','reading-labels'].includes(name)) assert(sheet.matches > 0, 'Sin coincidencias en ' + name);
      assert(sheet.attempts <= limit, name + ' supera su presupuesto CSS (' + sheet.attempts + ' / ' + limit + ')');
    }
    const budget = 250000;
    console.log('Resumen organizado, comprobaciones de selectores', attempts, '/', budget);
    assert(attempts <= budget, 'El Resumen supera el presupuesto CSS. Revisar scripts/inspect/summary-css.mjs');
  } else if (option('top')) {
    const metric = option('top') === 'time' ? 'microseconds' : 'attempts';
    const selectors = new Map();
    for (const row of rows) {
      const name = sheets.get(row.style_sheet_id);
      if (!name) continue;
      const selector = row.selector, key = name + '\n' + selector;
      const entry = selectors.get(key) || {name, selector, attempts:0, matches:0, microseconds:0};
      entry.attempts += row.match_attempts;
      entry.matches += row.match_count;
      entry.microseconds += row['elapsed (us)'];
      selectors.set(key, entry);
    }
    const top = [...selectors.values()].sort((a,b) => b[metric] - a[metric] || b.attempts - a.attempts).slice(0,20);
    if (option('json')) console.log(JSON.stringify(top));
    else console.table(top);
  } else if (option('json')) console.log(JSON.stringify(result));
  else {
    console.table(result);
    const file = option('file');
    if (file) {
      assert(totals.has(file), 'Hoja sin muestras en el Resumen');
      console.table(rows.filter(row => sheets.get(row.style_sheet_id) === file)
        .sort((a,b) => b['elapsed (us)'] - a['elapsed (us)']).slice(0, 15)
        .map(row => ({ attempts:row.match_attempts, matches:row.match_count,
          microseconds:row['elapsed (us)'], selector:row.selector.slice(-110) })));
    }
  }
} finally { clearTimeout(timeout); await browser.close(); }
