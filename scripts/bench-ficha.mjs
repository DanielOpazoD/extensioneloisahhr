// Chromium, datos sintéticos. El tiempo de refresh excluye la espera entre fotogramas.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';

// node scripts/bench-ficha.mjs WORKTREE 500 --replace
// Añade --compare para contrastar sustituciones completas de la misma ficha sintética con y sin extensión.
const changes = Number(process.argv[3] ?? 30);
assert.ok(Number.isInteger(changes) && changes >= 10 && changes <= 1000, 'Usa entre 10 y 1000 cambios');
const budget = process.env.HHR_FICHA_P95_MS;
if (budget !== undefined) assert.ok(Number.isFinite(+budget) && +budget > 0, 'Presupuesto p95 inválido');
const replace = process.argv.includes('--replace');
const frameBudget = process.env.HHR_FICHA_FRAME_P95_MS;
if (frameBudget !== undefined) assert.ok(Number.isFinite(+frameBudget) && +frameBudget > 0, 'Presupuesto de cuadro inválido');
const assets = await fichaAssets(process.argv[2] || 'WORKTREE');
const browser = await chromium.launch();
try {
  const viewport = {viewport:{width:1488, height:833}, timezoneId:'Pacific/Easter'};
  const page = await browser.newPage(viewport);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.fulfill({body:''}));
  await page.goto('https://fichamedico.rayensalud.cl/dashboard/encounter-list/1');
  await page.setContent(summaryPage());
  const freshFrame = await page.locator('main .frame').evaluateHandle(frame => frame.cloneNode(true));
  // Instrument the synthetic page only. Inclusive times can overlap (round layout calls density).
  function profileModules() {
    window.moduleTimes = {};
    for (const key of ['ReadingSurfaces','ReadingLabels','SummaryActions','NoteReader','RoundLayout','SummaryDensity','DailyReports','Transitions']) {
      const name = 'HhrFicha' + key;
      const api = window[name];
      if (!api?.create) continue;
      window[name] = {...api, create(...args) {
        const instance = api.create(...args);
        const wrapped = {...instance};
        for (const method of ['refresh','setIndex','setNewEvolution','presented']) {
          if (typeof instance[method] !== 'function') continue;
          wrapped[method] = (...params) => {
            const start = performance.now();
            try { return instance[method](...params); }
            finally {
              const id = key + '.' + method;
              const times = window.moduleTimes;
              times[id] = (times[id] || 0) + performance.now() - start;
            }
          };
        }
        return wrapped;
      }};
    }
  }
  const profile = process.argv.includes('--modules');
  await mountFicha(page, assets, {notes:{14:[]}, beforeMount:profile ? profileModules : null});
  const opening = profile ? await page.evaluate(() => window.moduleTimes) : undefined;
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  async function sample() {
    await settle(page);
    // Fixture-only logs would otherwise retain every simulated episode.
    await page.evaluate(() => {
      for (const list of [window.fichaNoteRequests, window.fichaNoteResponses, window.fichaStackRequests,
        window.fichaInstrumentRequests, window.fichaInstrumentResponses]) {
        if (Array.isArray(list)) list.length = 0;
      }
    });
    await session.send('HeapProfiler.collectGarbage');
    const {nodes, jsEventListeners} = await session.send('Memory.getDOMCounters');
    const {usedSize} = await session.send('Runtime.getHeapUsage');
    const hub = await page.evaluate(() => window.HhrDomObserverHub.stats());
    const {metrics} = await session.send('Performance.getMetrics');
    const rendering = {};
    for (const key of ['RecalcStyleCount', 'LayoutCount', 'RecalcStyleDuration', 'LayoutDuration']) {
      const value = metrics.find(metric => metric.name === key)?.value;
      assert.ok(Number.isFinite(value), 'Missing Chromium metric ' + key);
      rendering[key] = value;
    }
    return {nodes, jsEventListeners, rendering, heapKiB:Math.round(usedSize / 1024), hub};
  }
  const durations = [], frames = [], phases = [];
  const trackWrites = process.argv.includes('--writes');
  const writes = {update:{}, replace:{}};

  async function cycle(id, countWrites = trackWrites) {
    const duration = await page.evaluate(async ({id, trackWrites}) => {
      history.replaceState(null, '', '/dashboard/encounter-list/' + id);
      const observer = trackWrites && new MutationObserver(() => {});
      if (observer) observer.observe(document.querySelector('main'), {subtree:true, childList:true, attributes:true});
      if (window.moduleTimes) window.moduleTimes = {};
      const start = performance.now();
      let previous = start;
      const sections = {};
      window.fichaFixture.changeEncounter(String(id), key => {
        const now = performance.now();
        sections[key] = now - previous;
        previous = now;
      });
      const refresh = performance.now() - start;
      if (window.moduleTimes) Object.assign(sections,window.moduleTimes);
      const counts = {};
      if (observer) {
        const records = observer.takeRecords();
        observer.disconnect();
        for (const record of records) {
          const key = record.attributeName || record.type;
          counts[key] = (counts[key] || 0) + 1;
        }
      }
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      return {refresh, frame:performance.now() - start, sections, counts};
    }, {id, trackWrites:countWrites});
    await settle(page);
    assert.equal(await page.locator('[data-hhr-round="frame"]:visible').count(), 1);
    return duration;
  }
  for (let i = 1; i <= 5; i++) await cycle(i);
  if ((process.argv[2] || 'WORKTREE') === 'WORKTREE') {
    const result = await page.evaluate(() => {
      const trigger = document.querySelector('.hhr-round-overview');
      const entry = document.querySelector('#evolution .hhr-evo-entry');
      const watch = new MutationObserver(() => {});
      watch.observe(trigger.parentElement, {childList:true});
      watch.observe(entry.parentElement, {childList:true});
      const visit = id => {
        history.replaceState(null, '', '/dashboard/encounter-list/' + id);
        window.fichaFixture.changeEncounter(String(id));
      };
      visit(6);
      const removed = watch.takeRecords().some(record => [...record.removedNodes].some(node => node === trigger || node === entry));
      watch.disconnect();
      trigger.click();
      const expanded = trigger.getAttribute('aria-expanded');
      visit(5);
      return [removed,expanded,document.querySelector('.hhr-round-overview').getAttribute('aria-expanded')];
    });
    assert.deepEqual(result,[false,'true','false'],'Los accesos se conservan y el detalle abierto se cierra al cambiar de ficha');
  }
  // React can also replace the full container while the detail is open.
  for (const width of [1280,1488]) {
    await page.setViewportSize({width, height:833});
    await page.evaluate(frame => {
      document.querySelector('.hhr-round-overview').click();
      document.querySelector('main .frame').replaceWith(frame.cloneNode(true));
    }, freshFrame);
    await cycle(width);
    assert.equal(await page.locator('.hhr-round-overview').count(), 1);
    assert.equal(await page.locator('#evolution .hhr-evo-entry').count(), 1);
    assert.equal(await page.locator('.hhr-round-overview').getAttribute('aria-expanded'), 'false');
  }
  const before = await sample();
  await page.evaluate(() => window.HhrDomObserverHub.resetPerf());
  let midpoint;
  const checkpoints = [];
  for (let step = 1; step <= changes; step++) {
    if (replace && step % 5 === 0) {
      await page.evaluate(frame => document.querySelector('main .frame').replaceWith(frame.cloneNode(true)), freshFrame);
    }
    const {refresh, frame, sections, counts} = await cycle(step + 5);
    if (trackWrites) {
      const group = replace && step % 5 === 0 ? writes.replace : writes.update;
      for (const [key, n] of Object.entries(counts)) group[key] = (group[key] || 0) + n;
    }
    phases.push(sections);
    durations.push(refresh);
    frames.push(frame);
    if (step === Math.floor(changes / 2)) midpoint = await sample();
    else if (replace && step % 50 === 0 && step !== changes) checkpoints.push({step,...await sample()});
  }
  const after = await sample();
  const observers = await page.evaluate(() => window.HhrDomObserverHub.perf());
  const mean = values => +(values.reduce((a,b) => a+b,0) / values.length).toFixed(2);
  const blocks = { first10:mean(durations.slice(0,10)), last10:mean(durations.slice(-10)) };
  // Compare the same workload after warm-up. Leave machine-specific timing budgets opt-in.
  function segment(values) {
    const sorted = [...values].sort((a,b) => a - b);
    const at = fraction => +sorted[Math.ceil(fraction * sorted.length) - 1].toFixed(2);
    return {p50:at(.5), p95:at(.95), over50:values.filter(t => t >= 50).length};
  }
  const half = Math.floor(changes / 2);
  const byHalf = [0,changes-half].map(i => ({
    refresh:segment(durations.slice(i,i+half)),frame:segment(frames.slice(i,i+half)),
  }));
  // Cumulative Chromium counters include asynchronous work between frames.
  function renderingPerChange(start, end, size) {
    const rate = (key, scale = 1) => +((end.rendering[key] - start.rendering[key]) * scale / size).toFixed(3);
    return {size, styles:rate('RecalcStyleCount'), layouts:rate('LayoutCount'),
      styleMs:rate('RecalcStyleDuration',1000), layoutMs:rate('LayoutDuration',1000)};
  }
  const rendering = [renderingPerChange(before, midpoint, half), renderingPerChange(midpoint, after, changes-half)];
  const scenarios = [];
  for (const replaced of (replace ? [false,true] : [false])) {
    const include = (_,i) => (replace && (i+1)%5 === 0) === replaced;
    const times = durations.filter(include);
    const rows = phases.filter(include);
    const sections = Object.fromEntries([...new Set(rows.flatMap(Object.keys))].map(key => [key, segment(rows.map(row => row[key] ?? 0))]));
    scenarios.push({action:replaced ? 'Reemplazo' : 'Actualización', samples:times.length, sections,
      refresh:segment(times), frame:segment(frames.filter(include))});
  }
  // Both pages start from identical, undecorated DOM. Include replacement and a layout read in both.
  // The frame interval is a rendering opportunity, not a measurement of Eloísa's network or React.
  async function compare() {
    const off = await browser.newPage(viewport);
    off.on('pageerror', error => errors.push(error.message));
    await off.route('**/*', route => route.fulfill({body:''}));
    await off.goto('https://fichamedico.rayensalud.cl/dashboard/encounter-list/1');
    await off.setContent(summaryPage());
    const original = await off.locator('main .frame').evaluateHandle(frame => frame.cloneNode(true));
    const rows = {ON:[], OFF:[]};
    for (let i = -4; i < changes; i++) {
      for (const mode of i % 2 ? ['ON','OFF'] : ['OFF','ON']) {
        const on = mode === 'ON';
        const timing = await (on ? page : off).evaluate(async ({id,on,frame}) => {
          const next = () => new Promise(resolve => requestAnimationFrame(resolve));
          const copy = frame.cloneNode(true);
          const old = document.querySelector('main .frame');
          await next();
          const start = performance.now();
          history.replaceState(null,'','/dashboard/encounter-list/' + id);
          old.replaceWith(copy);
          if (on) window.fichaFixture.changeEncounter(String(id));
          if (!copy.offsetHeight) throw Error('Resumen no visible');
          const layout = performance.now() - start;
          await next();
          if (!!document.querySelector('[data-hhr-round="frame"]') !== on) throw Error('Modo inesperado');
          return {layout, frame:performance.now() - start};
        }, {id:changes + i + 20, on, frame:on ? freshFrame : original});
        if (i >= 0) rows[mode].push(timing);
      }
    }
    await off.close();
    return Object.fromEntries(Object.entries(rows).map(([mode,list]) => [mode,{
      samples:list.length, layoutMs:segment(list.map(r => r.layout)), nextFrameMs:segment(list.map(r => r.frame)),
    }]));
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = ['### Resumen sintético ' + assets.version + ' · milisegundos', '',
      '| Escenario | Cambios | Refresco p50 | p95 | Siguiente cuadro p50 | p95 |', '|---|---:|---:|---:|---:|---:|'];
    for (const {action,samples,refresh,frame} of scenarios) {
      lines.push(`| ${action} | ${samples} | ${refresh.p50} | ${refresh.p95} | ${frame.p50} | ${frame.p95} |`);
    }
    lines.push('', '| Tramo | Cambios | Estilos/cambio | Layouts/cambio | Estilos ms/cambio | Layout ms/cambio |',
      '|---|---:|---:|---:|---:|---:|');
    rendering.forEach(({size,styles,layouts,styleMs,layoutMs},i) => {
      lines.push(['', i+1, size, styles, layouts, styleMs, layoutMs, ''].join('|'));
    });
    if (process.env.HHR_FICHA_BASELINE) {
      const base = JSON.parse(readFileSync(process.env.HHR_FICHA_BASELINE,'utf8'));
      const delta = (now, then) => (now-then).toFixed(2);
      lines.push('', 'Comparación con ' + base.version + ' en el mismo corredor. Una diferencia negativa indica menos tiempo.',
        '', '| Escenario | Refresco p95 base | Diferencia | Cuadro p95 base | Diferencia |', '|---|---:|---:|---:|---:|');
      for (const {action,samples,refresh,frame} of scenarios) {
        const ref = base.scenarios.find(row => row.action === action);
        assert.equal(ref?.samples, samples, 'La base debe medir la misma cantidad de cambios en ' + action);
        lines.push(`| ${action} | ${ref.refresh.p95} | ${delta(refresh.p95, ref.refresh.p95)} | ${ref.frame.p95} | ${delta(frame.p95, ref.frame.p95)} |`);
      }
    }
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [...lines,'',''].join('\n'));
  }
  durations.sort((a,b) => a - b);
  frames.sort((a,b) => a - b);
  const ms = (p, values = durations) => +values[Math.ceil(p * values.length) - 1].toFixed(2);
  const refreshMs = {blocks, p50:ms(.5), p95:ms(.95), p99:ms(.99), max:ms(1), over50:durations.filter(t => t >= 50).length};
  const nextFrameMs = {p50:ms(.5,frames), p95:ms(.95,frames)};
  const comparison = process.argv.includes('--compare') ? await compare() : undefined;
  await freshFrame.dispose();
  console.log(JSON.stringify({version:assets.version, comparison, changes:durations.length, replacements:replace ? Math.floor(changes/5) : 0, checkpoints,
    refreshMs, nextFrameMs, opening, scenarios, byHalf, rendering, writes:trackWrites ? writes : undefined, before, midpoint, after, observers}, null, 2));
  for (const check of [midpoint, ...checkpoints, after]) {
    if (replace) assert.ok(check.nodes <= before.nodes, 'Nodos acumulados al reemplazar el Resumen');
    assert.ok(check.jsEventListeners <= before.jsEventListeners, 'Eventos acumulados tras la ronda');
    assert.deepEqual(check.hub, before.hub, 'Suscripciones acumuladas tras cambiar de episodio');
  }
  assert.ok(after.nodes <= before.nodes, 'Nodos retenidos al terminar la misma vista');

  if (budget !== undefined) assert.ok(refreshMs.p95 <= +budget, 'El p95 de refresco supera el presupuesto local');
  if (frameBudget !== undefined) assert.ok(nextFrameMs.p95 <= +frameBudget, 'El p95 del siguiente cuadro supera el presupuesto local');
  // Sample after the timing and listener measurements. Ignore historical baselines.
  if ((process.argv[2] || 'WORKTREE') === 'WORKTREE') {
    for (let i = 1; i <= 3; i++) {
      const {counts} = await cycle(changes + 5 + i, true);
      const {childList = 0, ...attributes} = counts;
      const total = Object.values(attributes).reduce((sum, n) => sum + n, 0);
      assert.ok(childList <= 6, 'Demasiados cambios de nodos en la misma grilla: ' + childList);
      assert.ok(total <= 24, 'Demasiados cambios de atributos en la misma grilla: ' + total);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
