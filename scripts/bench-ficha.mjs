// Chromium, datos sintéticos. El tiempo de refresh excluye la espera entre fotogramas.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';

// node scripts/bench-ficha.mjs WORKTREE 300
const changes = Number(process.argv[3] ?? 30);
assert.ok(Number.isInteger(changes) && changes >= 10 && changes <= 1000, 'Usa entre 10 y 1000 cambios');
const assets = await fichaAssets(process.argv[2] || 'WORKTREE');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:1488, height:833}, timezoneId:'Pacific/Easter'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.fulfill({body:''}));
  await page.goto('https://fichamedico.rayensalud.cl/dashboard/encounter-list/1');
  await page.setContent(summaryPage());
  await mountFicha(page, assets, {notes:{14:[]}});
  const session = await page.context().newCDPSession(page);
  async function sample() {
    await settle(page);
    await session.send('HeapProfiler.collectGarbage');
    const {nodes, jsEventListeners} = await session.send('Memory.getDOMCounters');
    const {usedSize} = await session.send('Runtime.getHeapUsage');
    const hub = await page.evaluate(() => window.HhrDomObserverHub.stats());
    return {nodes, jsEventListeners, heapKiB:Math.round(usedSize / 1024), hub};
  }
  const durations = [];
  async function cycle(id) {
    const duration = await page.evaluate(id => {
      history.replaceState(null, '', '/dashboard/encounter-list/' + id);
      const start = performance.now();
      window.fichaFixture.changeEncounter(String(id));
      return performance.now() - start;
    }, id);
    await settle(page);
    assert.equal(await page.locator('[data-hhr-round="frame"]:visible').count(), 1);
    return duration;
  }
  for (let i = 1; i <= 5; i++) await cycle(i);
  const before = await sample();
  await page.evaluate(() => window.HhrDomObserverHub.resetPerf());
  for (let i = 6; i <= changes + 5; i++) durations.push(await cycle(i));
  const after = await sample();
  const observers = await page.evaluate(() => window.HhrDomObserverHub.perf());
  const mean = values => +(values.reduce((a,b) => a+b,0) / values.length).toFixed(2);
  const blocks = { first10:mean(durations.slice(0,10)), last10:mean(durations.slice(-10)) };
  durations.sort((a,b) => a - b);
  const ms = p => +durations[Math.ceil(p * durations.length) - 1].toFixed(2);
  console.log(JSON.stringify({version:assets.version, changes:durations.length, refreshMs:{blocks, p50:ms(.5), p95:ms(.95)}, before, after, observers}, null, 2));
  assert.deepEqual(errors, []);
  assert.ok(after.jsEventListeners <= before.jsEventListeners, 'Eventos acumulados tras la ronda');
  assert.deepEqual(after.hub, before.hub, 'Suscripciones acumuladas tras cambiar de episodio');
} finally {
  await browser.close();
}
