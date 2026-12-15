// Rank the actual sheets in the synthetic fixture. A trace changes timings, so compare
// attempts here and measure end-to-end latency separately with the extension installed.
import assert from 'node:assert/strict';
import { openSummary, option } from './page.mjs';
import { fichaAssets, settle } from '../ficha-capture-harness.mjs';

const revision = option('revision', 'WORKTREE');
const assets = await fichaAssets(revision);
const sources = new Map();
for (const path of assets.styles) sources.set((await assets.source(path)).trim(), path);
const { browser, page } = await openSummary({ revision, width:1488, height:833 });
const timeout = setTimeout(() => browser.close(), 30000);
try {
  const cdp = await page.context().newCDPSession(page);
  const ids = new Set();
  cdp.on('CSS.styleSheetAdded', ({ header }) => ids.add(header.styleSheetId));
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const sheets = new Map();
  for (const styleSheetId of ids) {
    const { text } = await cdp.send('CSS.getStyleSheetText', {styleSheetId});
    const path = sources.get(text.trim());
    if (path) sheets.set(styleSheetId, path);
  }
  assert.equal(sheets.size, sources.size, 'No se identificaron todas las hojas de la ficha');
  const rows = [];
  cdp.on('Tracing.dataCollected', ({value}) => {
    for (const event of value) {
      if (event.name === 'SelectorStats') rows.push(...event.args.selector_stats.selector_timings);
    }
  });
  const complete = new Promise(resolve => {
    cdp.once('Tracing.tracingComplete', resolve);
    page.once('close', resolve);
  });
  await cdp.send('Tracing.start', {
    categories:'devtools.timeline,disabled-by-default-blink.debug', transferMode:'ReportEvents',
  });
  // Keep the finished marks, without profiling the JS readers or intermediate layouts.
  await page.evaluate(section => {
    const main = document.querySelector('main');
    const target = section ? main.querySelector(section) : main;
    if (!target) throw new Error('La sección solicitada no existe');
    target.replaceWith(target.cloneNode(true));
  }, option('section', ''));
  await settle(page);
  await cdp.send('Tracing.end');
  await complete;
  assert.equal(await page.locator('[data-hhr-reading="vital-grid"]').count(), 1);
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
