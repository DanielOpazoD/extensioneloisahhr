// Render the fictional Resumen while it loads, as Eloísa draws it, with the presentation of a revision.
// Eloísa opens a ficha with one placeholder card per section and replaces each as its data arrives
// (read on the page on 26-11-2026). The owner saw the page pass from Eloísa's form to this view: the
// checks below hold what makes it arrive in this view from its first card.
// node scripts/capture-loading.mjs <ref|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fichaAssets, mountFicha, settle } from './ficha-capture-harness.mjs';
import { summaryPage } from './summary-visual-fixture.mjs';

const [revision, directory] = process.argv.slice(2);
if (!revision || !directory) throw Error('Uso: node scripts/capture-loading.mjs <ref|WORKTREE> <directorio>');
const assets = await fichaAssets(revision);

// The placeholder Eloísa draws for a section: its title, a bar for its byline and two for its content, 176 px.
const skeleton = `<style>.MuiSkeleton-root{display:block;height:24px;background:rgba(0,0,0,.11);border-radius:4px/6.7px;transform:scale(1,.6);transform-origin:0 55%}
  .fixture-placeholder{height:auto}.fixture-placeholder>.MuiCardHeader-root{padding:16px}.fixture-placeholder>.MuiCardContent-root{padding:16px 16px 24px}</style>`;
// Puts the summary back in its loading state, keeping every section to give it back later.
function hold() {
  const bar = '<span class="MuiSkeleton-root MuiSkeleton-text MuiSkeleton-pulse"></span>';
  const held = window.fixtureHeld = [];
  const swap = (element, html) => {
    const template = document.createElement('template');
    template.innerHTML = html;
    const stand = template.content.firstElementChild;
    element.replaceWith(stand);
    held.push([stand, element]);
  };
  // The estimated discharge has no placeholder: its item, before the note, is empty until it loads.
  const discharge = document.querySelector('#estimatedDischargeSection'), vacant = document.createComment('alta');
  discharge.replaceWith(vacant);
  held.push([vacant, discharge]);
  for (const card of document.querySelectorAll('.frame section.MuiBox-root, .frame .MuiGrid-item > .MuiCard-root')) {
    swap(card, `<div class="MuiPaper-root MuiCard-root fixture-placeholder"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content">
      <span class="MuiTypography-root MuiTypography-h6 MuiCardHeader-title">${card.querySelector('.MuiCardHeader-title').textContent}</span>
      <span class="MuiTypography-root MuiTypography-body1 MuiCardHeader-subheader">${bar}</span></div></div><div class="MuiCardContent-root">${bar}${bar}</div></div>`);
  }
  swap(document.querySelector('.frame > .daily > p'), bar.replace('">', '" style="width:300px;height:14px">'));
  // The line of section links is there from the start, empty: Eloísa adds each link with its section.
  window.fixtureLinks = [...document.querySelector('.rail').children];
  document.querySelector('.rail').replaceChildren();
  // The fictional page had scrolled to the field it focuses when it opens; a ficha that loads is at its top.
  scrollTo(0, 0);
}
// Gives back the sections whose placeholder matches, as Eloísa does when their data arrives, and
// presents the page once, in the same task: what is read next is what the following paint shows.
function arrive(ids) {
  window.fixtureHeld = window.fixtureHeld.filter(([stand, element]) => {
    if (ids && !ids.some(id => id === 'byline' ? element.matches('p') : element.matches('#' + id) || element.querySelector('#' + id))) return true;
    stand.replaceWith(element);
    return false;
  });
  // The link of a section comes with it.
  const rail = document.querySelector('.rail'), arrived = ids ? window.fixtureLinks.filter(link => ids.includes('observationEntrySection') && /^(?:Evolución|Alertas|Signos vitales)$/.test(link.textContent.trim())) : window.fixtureLinks;
  rail.append(...arrived.filter(link => !link.isConnected));
  window.fichaFixture?.refresh();
}
const read = page => page.evaluate(() => {
  const box = el => { const {top, left, width, height} = el.getBoundingClientRect(); return [left, top + scrollY, width, height].map(Math.round); };
  const stands = [...document.querySelectorAll('.fixture-placeholder')], row = document.querySelector('.frame > .daily'), frame = document.querySelector('.frame');
  const title = stands[0]?.querySelector('.MuiCardHeader-title'), shown = el => Boolean(el.getClientRects().length);
  return {
    stands:stands.length, heights:[...new Set(stands.map(card => Math.round(card.getBoundingClientRect().height)))],
    bars:[...new Set(stands.map(card => [...card.querySelectorAll('.MuiSkeleton-root')].filter(shown).length))],
    title:title && [getComputedStyle(title).fontSize, getComputedStyle(title).fontWeight].join('/'),
    page:document.documentElement.scrollHeight, overflow:document.documentElement.scrollWidth > innerWidth,
    reports:!!document.getElementById('hhr-daily-reports'), row:shown(row), waiting:getComputedStyle(row).animationName, reportState:row.getAttribute('data-hhr-daily-report'), rowBox:box(row),
    rail:shown(document.querySelector('.rail')), margin:Math.round(document.querySelector('.fixture-placeholder, #evolution').getBoundingClientRect().left),
    frame:frame.getAttribute('data-hhr-round'), columns:frame.hasAttribute('data-hhr-round-columns'), top:Math.round(frame.getBoundingClientRect().top + scrollY),
    // While a ficha first arrives its round is not drawn: a still shape keeps its place (owner, 29-11-2026).
    arriving:frame.hasAttribute('data-hhr-round-arriving'), drawn:[...frame.children].filter(child => getComputedStyle(child).visibility === 'visible').length,
    shape:(() => {
      const note = frame.querySelector('[data-hhr-round="note"]');
      if (!note) return false;
      const surface = getComputedStyle(note, '::after');
      const rect = note.getBoundingClientRect();
      return getComputedStyle(note, '::before').borderInlineEndWidth === '0px' &&
        surface.visibility === 'visible' && surface.content === '""' && surface.inset === '0px' &&
        Math.abs(parseFloat(surface.width) - rect.width) <= 2 && Math.abs(parseFloat(surface.height) - rect.height) <= 2;
    })(),
    links:[...document.querySelectorAll('.rail .MuiTypography-caption')].filter(shown).length,
    note:(card => card && box(card))(document.querySelector('#evolution')), signs:(card => card && box(card))(document.querySelector('section#vitalSignsEntry')),
    // Where the round puts the note and the signs, loaded or not.
    noteSlot:(item => item && box(item))(document.querySelector('[data-hhr-round="note"]')), signsSlot:(item => item && box(item))(document.querySelector('[data-hhr-round="vitals"]')),
  };
});

await mkdir(directory, {recursive:true});
const browser = await chromium.launch();
try {
  for (const [width, height] of [[1280, 800], [1440, 900]]) {
    const errors = [];
    const open = async () => {
      const page = await browser.newPage({viewport:{width, height}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://ficha.example.test/**', route => route.fulfill({
        contentType:'text/html', body:summaryPage({}) + skeleton,
      }));
      await page.goto('https://ficha.example.test/dashboard/encounter-list/1');
      await page.evaluate(hold);
      return page;
    };
    const style = async page => {
      for (const name of assets.styles) await page.addStyleTag({content:await assets.source(name)});
      await page.evaluate(() => document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact'));
      await settle(page);
    };
    // Before any script of the view has run: the saved view is named on the page before Eloísa draws,
    // and the styles are there from the start.
    const bare = await open();
    // What Eloísa draws by itself: the measure the view is compared with.
    const native = await read(bare);
    await style(bare);
    const first = await read(bare);
    // The wait of the daily row ends by itself, with nothing of the view running.
    // A placeholder breathes without end (hhr-ficha-breath): it is stopped, the others run to their end.
    await bare.evaluate(() => document.getAnimations().forEach(animation =>
      animation.effect?.getTiming().iterations === Infinity ? animation.cancel() : animation.finish()));
    const patient = await read(bare);
    await bare.close();

    // The ficha as it opens: the view is at work before Eloísa has any data.
    const page = await open();
    await style(page);
    await mountFicha(page, assets, {theme:'compact'});
    const mounted = await read(page);
    await page.screenshot({path:path.join(directory, width + '-cargando.png')});
    // The byline of the day, the note, the handoff, the signs and the alerts arrive first; the rest, later.
    await page.evaluate(arrive, ['byline', 'observationEntrySection', 'estimatedDischargeSection', 'shiftChangeEntrySection', 'vitalSignsEntry', 'alertEntrySection']);
    const partial = await read(page);
    await settle(page);
    const partialSettled = await read(page);
    if (revision === 'WORKTREE') {
      const waiting = await page.locator('[data-hhr-round="peer"] .fixture-placeholder').evaluateAll(cards => cards.map(card => {
        const title = card.querySelector('.MuiCardHeader-title').getBoundingClientRect();
        const bar = card.querySelector('.MuiCardContent-root .MuiSkeleton-root').getBoundingClientRect();
        return bar.width > 0 && bar.left >= title.right && bar.top < title.bottom && bar.bottom > title.top;
      }));
      assert.ok(waiting.length && waiting.every(Boolean), 'Los apartados pendientes ocupan una sola fila junto al título');
    }
    await page.screenshot({path:path.join(directory, width + '-cargando-parcial.png')});
    await page.evaluate(arrive, null);
    const whole = await read(page);
    await settle(page);
    const wholeSettled = await read(page);
    // Still for 200 ms, the round is drawn, all of it at once.
    await page.waitForTimeout(450);
    const drawn = await read(page);
    console.info('Carga sintética', revision, width, JSON.stringify({nativa:native.page, estilos:first.page, ronda:mounted.page, parcial:partial.page, final:wholeSettled.page, nota:[mounted.noteSlot, wholeSettled.noteSlot], signos:[mounted.signsSlot, wholeSettled.signsSlot]}));

    if (revision === 'WORKTREE') {
      assert.ok(native.stands >= 20 && native.heights[0] === 176 && native.page > 3000, 'La página ficticia carga como Eloísa: un marcador de 176 px por apartado: ' + JSON.stringify(native));
      assert.ok(first.stands === native.stands && first.heights.every(size => size <= 56) && first.bars.join() === '1' && first.title === '15px/600',
        'Sin ningún script, cada marcador de carga ocupa una línea, con su título escrito como en la vista y una sola barra (DEC-012): ' + JSON.stringify(first));
      assert.ok(first.page < native.page * .5, `La página en carga mide menos de la mitad de la de Eloísa: ${first.page} de ${native.page}`);
      assert.ok(!first.row && !first.rail && first.waiting !== 'none', 'Ni la fila del resumen diario ni la línea de enlaces se dibujan donde Eloísa las pone mientras la ronda no se reconoce: ' + JSON.stringify([first.row, first.rail, first.waiting]));
      assert.ok(patient.row && patient.rail, 'Si la ronda no llega a formarse, la fila del resumen diario y la línea de enlaces aparecen por sí solas');
      assert.equal(first.margin, wholeSettled.margin, 'Los marcadores de carga empiezan en el margen de la vista, antes de que Eloísa dibuje las pestañas');
      // The round is laid out from the placeholders: each section then arrives where it is read.
      assert.ok(mounted.frame === 'frame' && mounted.columns && mounted.stands === native.stands && !mounted.row && !mounted.rail && !mounted.overflow,
        'Con todo en carga, la ronda ya está armada con los marcadores, sin la fila diaria ni la línea de enlaces: ' + JSON.stringify(mounted));
      // Eloísa fills the line of section links while the ficha loads, and the view knows that line by the link
      // of the note: the round starts in its place before any of that, and no link is ever drawn.
      assert.ok(mounted.top === wholeSettled.top && partial.top === wholeSettled.top && [mounted, partial, partialSettled, whole, wholeSettled].every(step => step.links === 0),
        'La ronda empieza en su lugar desde el primer cuadro y la línea de enlaces no se llega a dibujar: ' + JSON.stringify([mounted.top, partial.top, wholeSettled.top, mounted.links, partial.links, whole.links]));
      const near = (a, b, slack) => a && b && a.every((value, at) => Math.abs(value - b[at]) <= slack[at]);
      // In this fictional page the daily row keeps a line of its own once it arrives (30 px), and a diagnosis with
      // two rows is 24 px taller than its placeholder: the note is that much lower, in the same column and size.
      assert.ok(near(mounted.noteSlot, wholeSettled.noteSlot, [1, 25, 1, 40]), 'La nota llega al lugar y con el tamaño que su marcador le guardaba: ' + JSON.stringify([mounted.noteSlot, wholeSettled.noteSlot]));
      assert.ok(near(mounted.signsSlot, wholeSettled.signsSlot, [1, 80, 1, 30]), 'Los signos llegan al lugar que su marcador les guardaba: ' + JSON.stringify([mounted.signsSlot, wholeSettled.signsSlot]));
      // One pass, in the task that drew the cards: the frame that paints them already shows them in place.
      assert.ok(partial.frame === 'frame' && partial.columns && partial.waiting === 'none' && !partial.row && partial.reports && !partial.rail && !partial.overflow,
        'El informe diario llega al menú en el mismo pase: ' + JSON.stringify(partial));
      assert.deepEqual([partial.reportState, partial.rowBox, partial.note, partial.signs], [partialSettled.reportState, partialSettled.rowBox, partialSettled.note, partialSettled.signs],
        'Nada cambia de lugar un cuadro después: la fecha, la nota y los signos quedan puestos en el pase que los dibuja');
      assert.ok(partial.stands > 0 && partial.heights.every(size => size <= 82), 'Lo que aún carga sigue en una línea dentro de la ronda, y Diagnóstico guarda dos de sus filas: ' + JSON.stringify(partial.heights));
      assert.ok(whole.stands === 0 && whole.frame === 'frame' && !whole.overflow, 'Al llegar el resto no queda ningún marcador');
      assert.deepEqual([whole.reportState, whole.rowBox, whole.note, whole.signs], [wholeSettled.reportState, wholeSettled.rowBox, wholeSettled.note, wholeSettled.signs],
        'La página completa tampoco se mueve un cuadro después de dibujarse');
      // No jumps (owner, 29-11-2026): from its first card to its last, the round is a still shape; then it is drawn whole.
      assert.ok([mounted, partial, partialSettled].every(step => step.arriving && step.shape && step.drawn === 0),
        'Mientras la ficha llega, la ronda no se dibuja por partes: una forma quieta guarda su lugar (DEC-022): ' + JSON.stringify([mounted, partial].map(step => [step.arriving, step.shape, step.drawn])));
      assert.ok(!drawn.arriving && !drawn.shape && drawn.drawn > 10, 'Quieta, la ronda se dibuja entera de una vez: ' + JSON.stringify([drawn.arriving, drawn.shape, drawn.drawn]));
      // The page never grows past what Eloísa would draw, and it ends close to where it started.
      assert.ok(Math.max(first.page, mounted.page, partialSettled.page, wholeSettled.page) < native.page * .62, 'La página no pasa por la altura de Eloísa en ningún momento de la carga: ' +
        JSON.stringify([first.page, mounted.page, partialSettled.page, wholeSettled.page, native.page]));
    }
    if (revision === 'WORKTREE') {
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.reload();
      await page.evaluate(hold);
      await mountFicha(page, assets, {theme:'compact'});
      const refreshing = await read(page);
      assert.ok(refreshing.arriving && refreshing.shape && refreshing.drawn === 0);
      assert.equal(await page.locator('[data-hhr-round="note"]').evaluate(slot =>
        getComputedStyle(slot, '::after').animationName), 'none');
      await page.evaluate(arrive, null);
      await page.waitForFunction(() => !document.querySelector('[data-hhr-round-arriving]'));
      const reloaded = await read(page);
      assert.deepEqual(reloaded.note, drawn.note, 'Recargar devuelve la tarjeta al mismo tamaño y posición');
    }
    if (errors.length) throw Error(errors.join('\n'));
    await page.close();
  }
  if (revision === 'WORKTREE') {
    const page = await browser.newPage({viewport:{width:1280, height:800}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://ficha.example.test/**', route => route.fulfill({
      contentType:'text/html',
      body:'<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body>' +
        '<div class="MuiBox-root" id="splash-wrap" style="position:absolute;inset:0;z-index:9999;background:#f1f1f1;display:flex;align-items:center;justify-content:center">' +
        '<div class="MuiBox-root"><img id="eloisa-logo" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" ' +
        'alt="Espere un momento por favor..." width="110" height="110"></div></div></body></html>',
    }));
    await page.goto('https://ficha.example.test/dashboard/encounter-list/1');
    await page.addStyleTag({content:await assets.source('ficha/hhr-ficha-tokens.css')});
    await page.addStyleTag({content:await assets.source('ficha/hhr-ficha-loading.css')});
    await page.evaluate(() => document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact'));
    await page.addScriptTag({content:await assets.source('contratos/eloisa-map.js')});
    await page.addScriptTag({content:await assets.source('ficha/hhr-ficha-loading-dom.js')});
    await page.addScriptTag({content:await assets.source('ficha/hhr-ficha-loading-stage.js')});
    await settle(page);

    const readStage = () => page.evaluate(() => {
      const logo = document.getElementById('eloisa-logo');
      const splash = document.getElementById('splash-wrap');
      const stage = document.getElementById('hhr-ficha-loading-stage');
      const grid = stage?.querySelector('.hhr-loading-grid');
      const note = stage?.querySelector('.hhr-loading-note');
      const hint = stage?.querySelector('.hhr-loading-topbar-hint');
      const tabSkel = document.querySelector('main header.MuiAppBar-root .MuiSkeleton-root');
      const prog = document.querySelector('main .MuiLinearProgress-root');
      const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
      const stageStyle = stage ? getComputedStyle(stage) : null;
      return {
        mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
        topbarLive: document.documentElement.hasAttribute('data-hhr-loading-topbar'),
        stageVisible: Boolean(stage && stageStyle.display === 'block'),
        stageContain: stageStyle?.contain || '',
        stageTop: stage ? Math.round(stage.getBoundingClientRect().top) : null,
        stageBgImage: stageStyle?.backgroundImage || '',
        hintVisible: Boolean(hint && getComputedStyle(hint).display === 'block'),
        sweepAnim: grid ? getComputedStyle(grid, '::after').animationName : null,
        noteBox: rect(note),
        noteAnim: note ? getComputedStyle(note).animationName : null,
        logoDisplay: logo ? getComputedStyle(logo).display : null,
        splashHidden: splash ? getComputedStyle(splash).visibility === 'hidden' : null,
        tabSkelHidden: tabSkel ? getComputedStyle(tabSkel).visibility === 'hidden' : null,
        progDisplay: prog ? getComputedStyle(prog).display : null,
      };
    });

    const stepSplash = await readStage();
    await page.screenshot({path:path.join(directory, '1280-estado-unico-splash.png')});
    assert.ok(stepSplash.mode === 'full' && !stepSplash.topbarLive && stepSplash.stageVisible &&
      stepSplash.stageContain === 'strict' && stepSplash.hintVisible && stepSplash.sweepAnim === 'hhr-loading-sweep' &&
      stepSplash.stageTop === 0 && stepSplash.stageBgImage.includes('rgb(15, 123, 110)') &&
      stepSplash.logoDisplay === 'none' && stepSplash.splashHidden,
      'Con el splash de Eloísa el logo queda oculto, la barra verde permanece pintada con silueta sutil y barrido GPU (DEC-061, DEC-070, DEC-094, DEC-095): ' + JSON.stringify(stepSplash));

    // Paso 2: barra verde real + 5 skeletons de pestañas (40 px Compacto) + barra lineal de progreso (0 px de salto)
    await page.evaluate(() => {
      document.body.innerHTML =
        '<style>.MuiLinearProgress-root{display:block;height:4px;background:#159588}</style>' +
        '<header id="menu-app-bar-element" style="position:fixed;inset:0 0 auto;height:64px;background:linear-gradient(105deg,#0f7b6e,#12887b);z-index:900"></header>' +
        '<main><header class="MuiAppBar-root" style="position:fixed;inset:64px 0 auto;height:40px;background:#fff;z-index:900">' +
        '<span class="MuiSkeleton-root" style="display:inline-block;width:130px;height:24px;background:#ccc"></span></header>' +
        '<span role="progressbar" class="MuiLinearProgress-root"></span></main>';
      window.HhrFichaLoadingStage.live.sync();
    });
    await settle(page);
    const stepTabsLoading = await readStage();
    await page.screenshot({path:path.join(directory, '1280-estado-unico-barra-verde.png')});
    assert.ok(stepTabsLoading.mode === 'full' && stepTabsLoading.topbarLive && stepTabsLoading.stageVisible &&
      !stepTabsLoading.hintVisible && stepTabsLoading.stageTop === 64 && stepTabsLoading.tabSkelHidden &&
      stepTabsLoading.progDisplay === 'none' && stepTabsLoading.noteBox.join() === stepSplash.noteBox.join(),
      'La barra verde real queda descubierta y los skeletons de pestañas ocultos sin mover la silueta (DEC-061, DEC-070, DEC-095): ' + JSON.stringify([stepSplash.noteBox, stepTabsLoading]));

    // Paso 3: pestañas reales (40 px Compacto) + LinearProgress + ronda llegando (misma posición exacta, sin saltos)
    await page.evaluate(() => {
      document.querySelector('main header.MuiAppBar-root').innerHTML =
        '<div role="tablist"><button role="tab" id="encounter-event-tab-summary" aria-selected="true" style="height:40px;border:0;background:none">Resumen</button></div>';
      const frame = document.createElement('div');
      frame.setAttribute('data-hhr-round', 'frame');
      frame.setAttribute('data-hhr-round-arriving', '');
      frame.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
      document.querySelector('main').append(frame);
      window.HhrFichaLoadingStage.live.sync();
    });
    await settle(page);
    const stepBody = await readStage();
    await page.screenshot({path:path.join(directory, '1280-estado-unico-cuerpo.png')});
    assert.ok(stepBody.mode === 'body' && stepBody.topbarLive && stepBody.stageVisible &&
      stepBody.stageTop === 104 && stepBody.progDisplay === 'none' &&
      stepBody.noteBox.join() === stepSplash.noteBox.join(),
      'Al aparecer cabecera y pestañas (104 px), la silueta de carga mantiene su posición exacta (0 px de salto) mientras llegan las tarjetas (DEC-061, DEC-070, DEC-095): ' +
        JSON.stringify([stepSplash.noteBox, stepBody]));

    await page.emulateMedia({reducedMotion:'reduce'});
    const stepReduced = await readStage();
    assert.ok(stepReduced.noteAnim === 'none' && stepReduced.sweepAnim === 'none',
      'Con movimiento reducido la silueta única y su barrido GPU quedan quietos (DEC-061, DEC-095): ' + JSON.stringify(stepReduced));

    // Paso 4: con movimiento normal, al asentarse se disuelve en 160 ms sin bloquear puntero y luego se retira.
    await page.emulateMedia({reducedMotion:'no-preference'});
    const fading = await page.evaluate(() => {
      const frame = document.querySelector('[data-hhr-round="frame"]');
      frame.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><p>Evolución lista</p></div></div>';
      frame.removeAttribute('data-hhr-round-arriving');
      document.querySelector('main .MuiLinearProgress-root')?.remove();
      window.HhrFichaLoadingStage.live.sync();
      const stage = document.getElementById('hhr-ficha-loading-stage');
      const style = stage ? getComputedStyle(stage) : null;
      return {
        mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
        fading: Boolean(stage?.hasAttribute('data-hhr-loading-fading')),
        topbarLive: Boolean(stage?.hasAttribute('data-hhr-loading-topbar')),
        pointerEvents: style?.pointerEvents || null,
        animName: style?.animationName || null,
        animDuration: style?.animationDuration || null,
      };
    });
    assert.deepEqual(fading, {
      mode: null,
      fading: true,
      topbarLive: true,
      pointerEvents: 'none',
      animName: 'hhr-loading-stage-fade',
      animDuration: '0.16s',
    }, 'Al asentarse el Resumen, la silueta se disuelve en 160 ms sin cubrir la barra verde ni retrasar la interactividad (DEC-061, DEC-070)');
    await page.waitForTimeout(220);
    await settle(page);
    const stepDone = await readStage();
    assert.ok(stepDone.mode === null && !stepDone.stageVisible,
      'Tras la disolución de 160 ms, el estado único de carga desaparece por completo (DEC-061, DEC-070): ' + JSON.stringify(stepDone));

    // A save can replace the page twice without navigating. The first replacement precedes the
    // reply and the other comes after it. Sample the very first frame, including a scrolled gap.
    await page.addScriptTag({content:await assets.source('ficha/hhr-dom-observer-hub.js')});
    await page.evaluate(() => {
      const stage = window.HhrFichaLoadingStage.live;
      window.stopReloadTest = window.HhrDomObserverHub.watchTree(stage.onMutations);
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.style.cssText = 'position:fixed;inset:0;background:rgb(17 38 34 / 32%);z-index:1300';
      document.body.append(dialog);
      document.querySelector('main').style.minHeight = '2500px';
      window.scrollTo(0, 660);
    });
    const framesDuring = action => page.evaluate(async step => {
      const main = document.querySelector('main');
      const slot = main.querySelector('[data-hhr-round]');
      const header = document.getElementById('menu-app-bar-element');
      if (step === 'reload') {
        header.innerHTML = '<span class="MuiSkeleton-root">Cargando</span>';
        slot.innerHTML = '<div class="MuiCard-root"><div class="MuiCardContent-root"><span class="MuiSkeleton-root"></span></div></div>';
      } else if (step === 'gap') {
        header.replaceChildren();
        slot.replaceChildren();
        document.querySelector('[role="dialog"]')?.remove();
      } else if (step === 'round') {
        slot.setAttribute('data-hhr-round-arriving', '');
        slot.innerHTML = '<table><tbody><tr><td>Datos ficticios</td></tr></tbody></table>';
      } else if (step === 'ready') {
        slot.removeAttribute('data-hhr-round-arriving');
      } else if (step === 'error') {
        main.insertAdjacentHTML('beforeend', '<div role="alert">No se pudo cargar</div>');
      }
      const frames = [];
      const count = step === 'gap' ? 14 : 4;
      for (let i = 0; i < count; i++) {
        await new Promise(requestAnimationFrame);
        const layer = document.querySelector('#hhr-ficha-loading-stage');
        const rect = layer?.getBoundingClientRect();
        const style = layer && getComputedStyle(layer);
        frames.push({
          covered: !!style && style.opacity === '1' && style.visibility === 'visible' && rect.y <= 104 &&
            rect.left <= 0 && rect.right >= document.documentElement.clientWidth && rect.bottom >= innerHeight,
          dialog: document.elementFromPoint(50, 50)?.getAttribute('role') === 'dialog',
          scrolled: scrollY > 500,
        });
      }
      return frames;
    }, action);
    const verifySave = async (stage, dialog = false) => {
      const frames = await framesDuring(stage);
      for (const [index, frame] of frames.entries()) {
        assert.deepEqual(frame, {covered:true,dialog,scrolled:true}, 'Guardado ' + stage + ', cuadro ' + index + ' (DEC-061, DEC-118)');
      }
    };
    await verifySave('reload', true);
    await verifySave('gap');
    await verifySave('round');
    await framesDuring('ready');
    await page.waitForFunction(() => !document.getElementById('hhr-ficha-loading-stage'), null, {timeout:1500});
    // React can return a populated round after the transition has ended, without a spinner.
    const first = await page.evaluate(async () => {
      const main = document.querySelector('main');
      main.setAttribute('data-hhr-ficha-framed', '');
      main.querySelector('[role="tab"]').setAttribute('aria-selected', 'true');
      const grid = document.createElement('div');
      grid.className = 'MuiGrid-root MuiGrid-container';
      grid.innerHTML = '<div id="evolution">Evolución</div><section id="diagnosisEntrySection"><table><tr><td>Prueba</td></tr></table></section>';
      main.querySelector('[data-hhr-round="frame"]').replaceWith(grid);
      await new Promise(requestAnimationFrame);
      const stage = document.getElementById('hhr-ficha-loading-stage');
      const covered = stage && getComputedStyle(stage).opacity === '1' && stage.getBoundingClientRect().bottom >= innerHeight;
      grid.setAttribute('data-hhr-round', 'frame');
      return covered;
    });
    assert.ok(first, 'El segundo montaje sin indicador queda cubierto desde el primer cuadro (DEC-118)');
    await page.waitForFunction(() => !document.getElementById('hhr-ficha-loading-stage'), null, {timeout:1500});
    await page.evaluate(() => window.HhrFichaLoadingStage.live.afterWrite());
    await page.waitForTimeout(220);
    // A confirmed action can replace main itself, losing the marks on the previous panel.
    const saved = await page.evaluate(async () => {
      const previous = document.querySelector('main');
      const main = previous.cloneNode(true);
      main.removeAttribute('data-hhr-ficha-framed');
      const grid = main.querySelector('[data-hhr-round="frame"]');
      grid.removeAttribute('data-hhr-round');
      previous.replaceWith(main);
      await new Promise(requestAnimationFrame);
      const layer = document.getElementById('hhr-ficha-loading-stage');
      const covered = layer && getComputedStyle(layer).opacity === '1' && layer.getBoundingClientRect().bottom >= innerHeight;
      grid.setAttribute('data-hhr-round', 'frame');
      return covered;
    });
    assert.ok(saved, 'Una acción que reemplaza main sin indicador no expone el Resumen nativo (DEC-118)');
    await page.waitForFunction(() => !document.getElementById('hhr-ficha-loading-stage'), null, {timeout:1500});
    await verifySave('reload');
    const failed = await framesDuring('error');
    assert.equal(failed.at(-1).covered, false, 'El error libera la pantalla (DEC-118)');
    assert.ok(await page.getByText('No se pudo cargar',{exact:true}).isVisible());
    await settle(page);
    assert.ok(!(await readStage()).stageVisible, 'Los errores de carga siguen visibles (DEC-118)');
    await page.evaluate(() => window.stopReloadTest());

    // Paso 5: equivalencia compartida en listas de trabajo (médica y Gestión de cuidados, DEC-070).
    for (const [kind, routePath] of [['medica', '/dashboard/encounter-list'], ['enfermeria', '/dashboard/encounter-list-nurse']]) {
      const wl = await browser.newPage({viewport:{width:1280, height:800}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
      wl.on('pageerror', error => errors.push(error.message));
      await wl.route('https://ficha.example.test/**', route => route.fulfill({
        contentType:'text/html',
        body:'<!doctype html><html lang="es"><head><meta charset="utf-8"><style>body{margin:0;font:14px/1.4 system-ui,sans-serif}table{width:100%;border-collapse:collapse;background:#fff}td,th{border-bottom:1px solid #e1e9e6;text-align:left}</style></head><body>' +
          '<div class="MuiBox-root" id="wl-splash"><div class="MuiBox-root">' +
          '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" alt="Espere un momento por favor..."></div></div></body></html>',
      }));
      await wl.goto('https://ficha.example.test' + routePath);
      await wl.evaluate(() => localStorage.setItem('hhr-ficha-theme-cache-v1', 'compact'));
      await wl.addStyleTag({content:await assets.source('ficha/hhr-ficha-tokens.css')});
      await wl.addStyleTag({content:await assets.source('ficha/hhr-ficha-loading.css')});
      await wl.addStyleTag({content:await assets.source('listas/hhr-worklist-boot.css').catch(() => assets.source('listas/hhr-nursing-worklist.css'))});
      await wl.addScriptTag({content:await assets.source('contratos/eloisa-map.js')});
      await wl.addScriptTag({content:await assets.source('ficha/hhr-ficha-themes.js')});
      await wl.addScriptTag({content:await assets.source('ficha/hhr-ficha-loading-dom.js')});
      await wl.addScriptTag({content:await assets.source('ficha/hhr-ficha-loading-stage.js')});
      await wl.addScriptTag({content:await assets.source('listas/hhr-worklist-print-column.js')});
      await settle(wl);

      const wlSplash = await wl.evaluate(() => {
        const stage = document.getElementById('hhr-ficha-loading-stage');
        const box = stage?.querySelector('.hhr-loading-worklist')?.getBoundingClientRect();
        return {
          mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
          bg: stage ? getComputedStyle(stage).backgroundImage : '',
          top: box ? Math.round(box.top) : null,
        };
      });
      assert.ok(wlSplash.mode === 'worklist' && wlSplash.bg.includes('rgb(15, 123, 110)'),
        `En recarga de lista (${kind}), la barra verde se pinta desde el cuadro 0 (DEC-070, DEC-094): ` + JSON.stringify(wlSplash));

      await wl.evaluate(() => {
        document.body.innerHTML =
          '<header class="MuiAppBar-root" style="position:fixed;inset:0 0 auto;height:64px;background:linear-gradient(105deg,#0f7b6e,#12887b);color:#fff;display:flex;align-items:center;padding-inline:16px">Eloísa</header>' +
          '<main style="padding:80px 32px 16px"><div id="slot"></div><table><tbody><tr><td><span class="MuiSkeleton-root"></span></td></tr></tbody></table></main>';
        window.HhrFichaLoadingStage.live.sync();
      });
      await settle(wl);
      const wlBody = await wl.evaluate(() => {
        const stage = document.getElementById('hhr-ficha-loading-stage');
        const box = stage?.querySelector('.hhr-loading-worklist')?.getBoundingClientRect();
        return {
          mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
          topbarLive: document.documentElement.hasAttribute('data-hhr-loading-topbar'),
          stageTop: stage ? Math.round(stage.getBoundingClientRect().top) : null,
          worklistTop: box ? Math.round(box.top) : null,
        };
      });
      assert.ok(wlBody.mode === 'worklist-body' && wlBody.topbarLive && wlBody.stageTop === 64 && wlBody.worklistTop === wlSplash.top,
        `Al montar la barra verde en lista (${kind}), la silueta no salta y descubre la barra real (DEC-070): ` + JSON.stringify([wlSplash, wlBody]));
      const wlVeilTable = await wl.evaluate(() => {
        const b = document.querySelector('#hhr-ficha-loading-stage .hhr-loading-table')?.getBoundingClientRect();
        return b ? { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width) } : null;
      });
      assert.deepEqual(wlVeilTable, { x: 32, y: 103, w: 1216 },
        `La silueta F5 de lista (${kind}) alinea con la geometría real de la tabla en 1280 px (DEC-181): ` + JSON.stringify(wlVeilTable));

      if (kind === 'medica') {
        await wl.addStyleTag({content:await assets.source('ficha/hhr-ficha-chrome.css')});
        await wl.addStyleTag({content:await assets.source('listas/hhr-nursing-worklist.css')});
        await wl.evaluate(() => {
          document.body.innerHTML =
            '<header class="MuiAppBar-root" data-hhr-ops-header="" style="position:fixed;inset:0 0 auto;height:64px;background:linear-gradient(105deg,#0f7b6e,#12887b);color:#fff;display:flex;align-items:center;padding-inline:16px">Lista de trabajo Médico</header>' +
            '<main style="padding:68px 32px 16px"><div data-hhr-worklist-layout="medical">' +
            '<div data-hhr-worklist-rail="" role="tablist"><button role="tab" aria-selected="true">Pacientes sin médico</button><button role="tab" aria-selected="false">Mis pacientes</button></div>' +
            '<div data-hhr-worklist-filterbar="" class="MuiPaper-root" style="height:28px"><input id="search-encounter-list"></div>' +
            '<div role="tabpanel"></div></div></main>';
          window.HhrFichaLoadingStage.live.sync();
        });
        await settle(wl);
        const wlEmptyPanel = await wl.evaluate(() => {
          const stage = document.getElementById('hhr-ficha-loading-stage');
          const toolbar = document.querySelector('[data-hhr-worklist-filterbar]');
          const tab = document.querySelector('[data-hhr-worklist-rail] [role="tab"]');
          const fakeToolbar = stage?.querySelector('.hhr-loading-toolbar');
          const fakeTable = stage?.querySelector('.hhr-loading-table');
          return {
            mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
            topbarLive: document.documentElement.hasAttribute('data-hhr-loading-topbar'),
            stageTop: stage ? Math.round(stage.getBoundingClientRect().top) : null,
            toolbarBottom: toolbar ? Math.round(toolbar.getBoundingClientRect().bottom) : null,
            fakeToolbarDisplay: fakeToolbar ? getComputedStyle(fakeToolbar).display : null,
            fakeTableTop: fakeTable ? Math.round(fakeTable.getBoundingClientRect().top) : null,
            tabBorderWidth: tab ? getComputedStyle(tab).borderTopWidth : null,
            tabTransitionProp: tab ? getComputedStyle(tab).transitionProperty : null,
          };
        });
        assert.ok(
          wlEmptyPanel.mode === 'worklist-table' && wlEmptyPanel.topbarLive &&
          wlEmptyPanel.stageTop === wlEmptyPanel.toolbarBottom &&
          wlEmptyPanel.fakeToolbarDisplay === 'none' &&
          wlEmptyPanel.fakeTableTop === wlEmptyPanel.toolbarBottom + 7 &&
          wlEmptyPanel.tabBorderWidth === '0px' &&
          !String(wlEmptyPanel.tabTransitionProp || '').includes('border-color'),
          'En Lista de trabajo Médico con panel vacío durante fetch, muestra solo la silueta de tabla bajo la barra real sin bordes ni transición border-color en pestañas (DEC-181, DEC-182): ' +
            JSON.stringify(wlEmptyPanel)
        );
      }

      await wl.evaluate(() => {
        const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
        const render = node => {
          if (node == null || typeof node === 'boolean') return document.createTextNode('');
          if (typeof node !== 'object') return document.createTextNode(String(node));
          if (Array.isArray(node)) { const f = document.createDocumentFragment(); f.append(...node.map(render)); return f; }
          const el = document.createElement(node.type);
          for (const [k, v] of Object.entries(node.props || {})) {
            if (k === 'children' || v == null || v === false || typeof v === 'object') continue;
            el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : String(v));
          }
          el.append(render(node.props?.children));
          return el;
        };
        // MUI can insert a body-sized label after the boot sheet, including inside sortable headers.
        const mui = document.createElement('style');
        mui.textContent = 'th .MuiTypography-root { margin:0; font:400 14px/1.45 serif; letter-spacing:.2px }';
        document.head.append(mui);
        const Table = ({ columns, children }) => jsx('table', { children: [
          jsx('thead', { children: jsx('tr', { children: columns.map(c => jsx('th', {
            children: jsx('span', {className:'MuiTableSortLabel-root', children:jsx('p', {className:'MuiTypography-root', children:c.label})}),
          })) }) }),
          jsx('tbody', { children }),
          jsx('tfoot', { children: jsx('tr', { children: jsx('td', { children: 'Paginación' }) }) }),
        ] });
        const cols = [
          ['location', 'Ubicación'], ['patient', 'Paciente'], ['ges', 'GES'],
          ['diagnosisAdmission', 'Diagnóstico Ingreso'], ['assignment', 'Asignación'], ['actions', 'Acciones'],
        ].map(([id, label]) => ({ id, label }));
        const tree = window.HhrWorklistPrintColumn.loadingTable(jsx, Table, cols);
        document.querySelector('main').replaceChildren(render(tree));
        window.HhrFichaLoadingStage.live.sync();
      });
      await wl.waitForTimeout(220);
      await settle(wl);
      const wlShared = await wl.evaluate(() => {
        const wrap = document.querySelector('[data-hhr-worklist-loading]');
        const th = wrap?.querySelector('thead th');
        const td = wrap?.querySelector('tbody td');
        const tfoot = wrap?.querySelector('tfoot');
        return {
          stageActive: document.documentElement.hasAttribute('data-hhr-ficha-loading'),
          headers: [...(wrap?.querySelectorAll('thead th') || [])].map(el => el.textContent),
          rows: wrap?.querySelectorAll('tbody tr').length || 0,
          thBg: th ? getComputedStyle(th).backgroundColor : '',
          tdHeight: td ? Math.round(td.getBoundingClientRect().height) : 0,
          tfootDisplay: tfoot ? getComputedStyle(tfoot).display : '',
        };
      });
      assert.deepEqual(wlShared, {
        stageActive: false,
        headers: ['Ubicación', 'Paciente', 'Imprimir', 'Diagnóstico Ingreso', 'Asignación', ''],
        rows: 5,
        thBg: 'rgb(234, 241, 238)',
        tdHeight: 34,
        tfootDisplay: 'none',
      }, `La tabla compacta compartida de carga (${kind}) coincide exactamente entre lista médica y Gestión de cuidados (DEC-070)`);
      if (kind === 'medica') {
        await wl.screenshot({path:path.join(directory, '1280-lista-cargando-compartida.png')});
      }
      const headers = await wl.evaluate(() => {
        const wrap = document.querySelector('[data-hhr-worklist-loading]');
        const table = wrap.querySelector('table');
        const read = () => {
          const th = table.querySelector('th');
          const label = getComputedStyle(th.querySelector('p'));
          return [label.fontFamily, label.fontSize, label.fontWeight, label.lineHeight, label.letterSpacing, th.getBoundingClientRect().height];
        };
        const loading = read();
        const panel = document.createElement('div');
        panel.setAttribute('role', 'tabpanel');
        panel.innerHTML = '<div class="MuiTableContainer-root"></div>';
        wrap.replaceWith(panel);
        panel.firstChild.append(table);
        document.documentElement.setAttribute('data-hhr-worklist-page', '');
        const mounted = read();
        table.setAttribute('data-hhr-compact-worklist', 'results');
        return {loading, mounted, ready:read(), family:getComputedStyle(table.querySelector('th')).fontFamily};
      });
      assert.deepEqual(headers.mounted, headers.ready, 'La tabla nativa recién montada conserva la cabecera en ' + kind);
      assert.deepEqual(headers.loading, headers.ready, 'El encabezado conserva tipografía y alto al llegar los pacientes en ' + kind);
      assert.deepEqual(headers.ready.slice(0, 4), [headers.family, '12px', '600', '15px'], 'Cabecera compacta en ' + kind);
      await wl.close();
    }
    // Paso 6: secuencia F5 real (DEC-094): cabecera cruda antes de pestañas + FAB oculto + revelación sólo al aplicar Compacto.
    {
      const f5 = await browser.newPage({viewport:{width:1280, height:800}, deviceScaleFactor:1, locale:'es-CL', timezoneId:'Pacific/Easter'});
      f5.on('pageerror', error => errors.push(error.message));
      await f5.route('https://ficha.example.test/**', route => route.fulfill({
        contentType:'text/html',
        body:'<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body>' +
          '<div class="MuiBox-root"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" alt="Espere un momento por favor..."></div></body></html>',
      }));
      await f5.goto('https://ficha.example.test/dashboard/encounter-list/1');
      await f5.addStyleTag({content:await assets.source('ficha/hhr-ficha-tokens.css')});
      await f5.addStyleTag({content:await assets.source('ficha/hhr-ficha-loading.css')});
      await f5.evaluate(() => document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact'));
      await f5.addScriptTag({content:await assets.source('contratos/eloisa-map.js')});
      await f5.addScriptTag({content:await assets.source('ficha/hhr-ficha-loading-dom.js')});
      await f5.addScriptTag({content:await assets.source('ficha/hhr-ficha-loading-stage.js')});
      await settle(f5);
      // Eloísa monta #menu-app-bar-element crudo SIN pestañas ni tarjetas todavía (brecha F5 de ~400 ms).
      await f5.evaluate(() => {
        document.body.innerHTML =
          '<header id="menu-app-bar-element" class="MuiAppBar-root" style="position:fixed;inset:0 0 auto;height:64px;background:linear-gradient(105deg,#0f7b6e,#12887b);z-index:1160">' +
          '<div class="MuiToolbar-root"><div class="MuiStack-root"><p>Paciente sintético</p></div><button aria-controls="menu-appbar">U</button></div></header>' +
          '<main><div class="MuiSpeedDial-root" style="position:fixed;right:24px;bottom:24px;z-index:1050"><button>✎</button></div></main>';
        window.HhrFichaLoadingStage.live.sync();
      });
      await f5.waitForTimeout(220);
      const rawGap = await f5.evaluate(() => {
        const fab = document.querySelector('.MuiSpeedDial-root');
        const toolbar = document.querySelector('#menu-app-bar-element > .MuiToolbar-root');
        return {
          mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
          topbarLive: document.documentElement.hasAttribute('data-hhr-loading-topbar'),
          toolbarOpacity: toolbar ? getComputedStyle(toolbar).opacity : null,
          fabVisibility: fab ? getComputedStyle(fab).visibility : null,
          hasDiag: Boolean(document.querySelector('#hhr-ficha-loading-stage .hhr-loading-diagnosis')),
          hasVitals: Boolean(document.querySelector('#hhr-ficha-loading-stage .hhr-loading-vitals')),
        };
      });
      assert.deepEqual(rawGap, {
        mode: 'full',
        topbarLive: false,
        toolbarOpacity: '0',
        fabVisibility: 'hidden',
        hasDiag: true,
        hasVitals: true,
      }, 'Durante la brecha F5 con cabecera cruda sin pestañas, la barra verde permanece cubierta y el FAB oculto (DEC-094)');
      // Al aplicar data-hhr-patient-header y data-hhr-ops-header descubre la barra verde ya estilizada sin desmontar el stage,
      // y resiste > GRACE_MS esperando las pestañas aunque ya exista .MuiSpeedDial-root en <main>.
      await f5.evaluate(() => {
        const header = document.getElementById('menu-app-bar-element');
        header.setAttribute('data-hhr-patient-header', '');
        header.setAttribute('data-hhr-ops-header', '');
        window.HhrFichaLoadingStage.live.sync();
      });
      await f5.waitForTimeout(220);
      const styledBar = await f5.evaluate(() => ({
        mode: document.documentElement.getAttribute('data-hhr-ficha-loading'),
        topbarLive: document.documentElement.hasAttribute('data-hhr-loading-topbar'),
      }));
      assert.deepEqual(styledBar, { mode: 'full', topbarLive: true },
        'Al marcar Compacto en la barra verde se descubre sin desmontar la silueta de carga mientras llegan las pestañas (DEC-094)');
      await f5.close();
    }
    if (errors.length) throw Error(errors.join('\n'));
    await page.close();
  }
} finally {
  await browser.close();
}
