// A change of module in the compact ficha reads as one page (hhr-ficha-transitions.js). The fictional Resumen
// answers a click on «Plan de tratamiento» as Eloísa does: it selects the tab and draws the plan in the same
// task, unmarked; the presentation marks it later. Three browsers are checked: one with view transitions, one
// without them and one that asks for reduced motion. Each reads the rhythm of hhr-ficha-tokens.css (DEC-123).
// node scripts/capture-transitions.mjs <ref|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha } from './ficha-capture-harness.mjs';
import { carePlanPage } from './care-plan-visual-fixture.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-transitions.mjs <ref|WORKTREE> <directorio>');
const assets = await fichaAssets(revision);
await mkdir(directory, {recursive:true});

// The plan as Eloísa draws it under the tabs, and its styles.
const plan = carePlanPage();
const planMain = plan.match(/<main[^>]*>([\s\S]*)<\/main>/)[1];
const planStyle = plan.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\.MuiAppBar-root\{[^}]*\}/g, '');

// Eloísa's tab: selects itself and draws its module in the task of the click. The presentation is not told:
// `present()` stands for its next pass.
function answerTabs(html) {
  const tab = document.getElementById('encounter-event-tab-care-plan');
  tab.addEventListener('click', () => {
    window.fixtureClicks = (window.fixtureClicks || 0) + 1;
    for (const other of document.querySelectorAll('[role="tab"]')) other.setAttribute('aria-selected', String(other === tab));
    const main = document.querySelector('main'), header = main.querySelector(':scope > .MuiAppBar-root');
    const holder = document.createElement('div');
    holder.innerHTML = html;
    main.replaceChildren(header, ...holder.childNodes);
  });
  window.present = () => document.dispatchEvent(new Event('fixture-refresh'));
}

async function open(browser, {transitions, reduced = false}) {
  const page = await browser.newPage({viewport:{width:1440, height:900}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter', reducedMotion:reduced ? 'reduce' : 'no-preference'});
  await page.setContent(summaryPage({}));
  if (!transitions) await page.evaluate(() => { delete Document.prototype.startViewTransition; });
  // Each transition is recorded: when Eloísa's click arrives and what the page holds when the new view is taken.
  await page.evaluate(() => {
    window.transitionLog = [];
    const start = Document.prototype.startViewTransition;
    if (!start) return;
    Document.prototype.startViewTransition = function (update) {
      const entry = {startedSwitching:document.documentElement.hasAttribute('data-hhr-ficha-switching')};
      window.transitionLog.push(entry);
      const transition = start.call(this, async () => {
        entry.clicksBefore = window.fixtureClicks || 0;
        await update();
        entry.selected = document.getElementById('encounter-event-tab-care-plan').getAttribute('aria-selected');
        entry.tabsName = getComputedStyle(document.querySelector('main > .MuiAppBar-root')).viewTransitionName;
      });
      // How the old view leaves and the new one arrives, as the browser animates them.
      transition.ready.then(() => {
        const step = pseudo => {
          const style = getComputedStyle(document.documentElement, pseudo);
          return `${style.animationDuration} ${style.animationTimingFunction}`;
        };
        entry.leave = step('::view-transition-old(root)');
        entry.arrive = step('::view-transition-new(root)');
      }, () => {});
      return transition;
    };
  });
  await page.addStyleTag({content:planStyle.replace(/(^|\})\s*(body|main)\{[^}]*\}/g, '$1')});
  await mountFicha(page, assets, {theme:'compact'});
  await page.evaluate(answerTabs, planMain);
  return page;
}

// What is seen under the tabs right after the click, and once the presentation has passed.
const under = page => page.evaluate(() => {
  const first = document.querySelector('main > :not(.MuiAppBar-root)');
  return {opacity:Number(getComputedStyle(first).opacity), settling:document.documentElement.hasAttribute('data-hhr-ficha-settling'),
    switching:document.documentElement.hasAttribute('data-hhr-ficha-switching'), marked:Boolean(document.querySelector('[data-hhr-plan="card"]')),
    tabs:Math.round(document.querySelector('main > .MuiAppBar-root').getBoundingClientRect().top)};
});
// One rhythm (DEC-123): what answers the hand (a line of the pencil's menu) and a layer that dims by itself (the stack
// of notes while it reloads), as the browser resolves their tokens. Without the view, nothing of this is drawn.
const rhythm = page => page.evaluate(() => {
  const probe = document.createElement('div');
  probe.innerHTML = '<div data-hhr-summary-actions="open" class="MuiSpeedDial-actions"><div class="MuiSpeedDialAction-staticTooltip">' +
    '<span class="MuiSpeedDialAction-staticTooltipLabel">Agregar</span></div></div><div data-hhr-evo-stack></div>';
  document.body.append(probe);
  const step = selector => {
    const style = getComputedStyle(probe.querySelector(selector));
    return `${style.transitionDuration} ${style.transitionTimingFunction}`;
  };
  // The whole row responds to the pointer. The label keeps MUI's inline delay but never animates.
  const panel = getComputedStyle(probe.querySelector('.MuiSpeedDial-actions'));
  const seen = {
    hand:step('.MuiSpeedDialAction-staticTooltip'), layer:step('[data-hhr-evo-stack]'),
    menu:panel.animationDuration + ' ' + panel.animationTimingFunction,
  };
  probe.remove();
  return seen;
});
// The veil's own way out, should nothing lift it: its delay, then the reveal.
const veil = page => page.evaluate(() => {
  const style = getComputedStyle(document.querySelector('main > :not(.MuiAppBar-root)'));
  return `${style.animationDelay} ${style.animationDuration} ${style.animationTimingFunction}`;
});
// Sample across a delayed render, including the frame immediately before presentation.
// When the browser owns a transition its outgoing snapshot covers the new DOM.
async function presentAfterFrames(page) {
  const frames = await page.evaluate(async () => {
    const log = [];
    for (let i = 0; i < 5; i++) {
      await new Promise(resolve => requestAnimationFrame(() => {
        if (i === 3) window.present();
        const panels = [...document.querySelectorAll('main > :not(.MuiAppBar-root)')];
        const visible = panels.some(el => el.getClientRects().length &&
          getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > 0);
        log.push({
          visible, clicks:window.fixtureClicks,
          ready:Boolean(document.querySelector('[data-hhr-plan="card"]')),
          tabs:Math.round(document.querySelector('main > .MuiAppBar-root').getBoundingClientRect().top),
        });
        resolve();
      }));
    }
    return log;
  });
  assert.ok(frames.every(frame => frame.clicks === 1 && (!frame.visible || frame.ready) && frame.tabs === frames[0].tabs),
    'El plan nativo no aparece entre dos pasadas y las pestañas no saltan (DEC-123) ' + JSON.stringify(frames));
  assert.ok(!frames[0].ready && frames.at(-1).ready, 'Se probaron ambos lados del cambio de vista');
}
const curve = 'cubic-bezier(0.2, 0, 0, 1)';

const browser = await chromium.launch();
try {
  // 1. With view transitions: Eloísa's click arrives inside the transition, the tabs keep their place, nothing is veiled.
  let page = await open(browser, {transitions:true});
  const tabsTop = (await under(page)).tabs;
  await page.click('#encounter-event-tab-care-plan');
  // The presentation passes once Eloísa has drawn the plan, as the next frame of the page does.
  await page.waitForFunction(() => window.fixtureClicks === 1, null, {timeout:3000});
  await page.evaluate(() => window.present());
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-hhr-ficha-switching'), null, {timeout:3000});
  const log = await page.evaluate(() => window.transitionLog);
  assert.equal(log.length, 1, 'Un clic en una pestaña abre una transición: ' + JSON.stringify(log));
  assert.ok(log[0].startedSwitching && log[0].clicksBefore === 0 && log[0].selected === 'true' && log[0].tabsName === 'hhr-ficha-tabs',
    'El clic llega a Eloísa dentro de la transición y la línea de pestañas no se mueve: ' + JSON.stringify(log[0]));
  let seen = await under(page);
  assert.ok(seen.marked && seen.opacity === 1 && !seen.settling && seen.tabs === tabsTop && await page.evaluate(() => window.fixtureClicks) === 1,
    'Tras la transición el plan está presentado, a la vista, y Eloísa recibió un solo clic: ' + JSON.stringify(seen));
  assert.deepEqual({leave:log[0].leave, arrive:log[0].arrive}, {leave:'0.12s ease-in', arrive:'0.17s ' + curve},
    'La vista vieja se va en el paso rápido y la nueva llega en 170 ms con la curva única (DEC-123, regla 44)');
  await page.screenshot({path:path.join(directory, '1440-plan-tras-transicion.png')});
  assert.deepEqual(await rhythm(page), {hand:'0.12s ' + curve, menu:'0.12s ' + curve, layer:'0.15s ' + curve},
    'Lo que responde a la mano cambia en 120 ms y una capa se atenúa en 150 ms, con la curva única (DEC-123)');
  await page.close();

  // The loading surface has its own exit fade. While it is up, do not add
  // another snapshot animation that would swallow the next click on a tab.
  page = await open(browser, {transitions:true});
  await page.evaluate(async () => {
    const root = document.documentElement;
    root.setAttribute('data-hhr-ficha-switching', '');
    root.dataset.hhrFichaLoading = 'tab-body';
    await document.startViewTransition(() => {}).finished;
  });
  const [covered] = await page.evaluate(() => window.transitionLog);
  assert.ok(covered.leave.startsWith('0s ') && covered.arrive.startsWith('0s '), 'Sin doble animación al pasar a la cubierta (DEC-118)');
  await page.close();

  // 2. Without view transitions: the content under the tabs is veiled until the presentation marks the plan.
  page = await open(browser, {transitions:false});
  await page.click('#encounter-event-tab-care-plan');
  seen = await under(page);
  assert.ok(seen.settling && seen.opacity === 0 && !seen.marked, 'Sin transiciones, lo nuevo espera velado a la vista: ' + JSON.stringify(seen));
  assert.equal(await veil(page), `0.3s 0.16s ${curve}`, 'El velo se levanta solo a los 300 ms, en el paso estándar (DEC-123, regla 44)');
  await presentAfterFrames(page);
  // The veil goes with the pass and the module fades in: wait for what is seen, not for a time.
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-hhr-ficha-settling') &&
    getComputedStyle(document.querySelector('main > :not(.MuiAppBar-root)')).opacity === '1', null, {timeout:2000});
  seen = await under(page);
  assert.ok(!seen.settling && seen.marked && seen.opacity === 1, 'Presentado el plan, el velo se va: ' + JSON.stringify(seen));
  await page.close();

  // 3. Without view transitions and without a pass of the presentation, the veil lifts by itself.
  page = await open(browser, {transitions:false});
  await page.evaluate(() => document.removeEventListener('fixture-refresh', window.fichaFixture.refresh));
  await page.click('#encounter-event-tab-care-plan');
  // It lifts by itself within the cap of the script (450 ms) and the stylesheet's own delay (300 ms + 160 ms).
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-hhr-ficha-settling') &&
    getComputedStyle(document.querySelector('main > :not(.MuiAppBar-root)')).opacity === '1', null, {timeout:1500});
  seen = await under(page);
  assert.ok(!seen.settling && seen.opacity === 1, 'Sin la pasada de la vista, el velo se levanta solo: ' + JSON.stringify(seen));
  await page.close();

  // 4. Reduced motion: no transition, the veil alone.
  page = await open(browser, {transitions:true, reduced:true});
  await page.click('#encounter-event-tab-care-plan');
  seen = await under(page);
  assert.ok(seen.settling && await page.evaluate(() => window.transitionLog.length) === 0, 'Con movimiento reducido no hay transición: ' + JSON.stringify(seen));
  await presentAfterFrames(page);
  assert.deepEqual(await rhythm(page), {hand:'0s ease', menu:'0s ease', layer:'0s ease'}, 'Con movimiento reducido nada se desliza (DEC-123)');
  await page.close();
  console.info('Transiciones', assets.version, 'comprobadas');
} finally {
  await browser.close();
}
