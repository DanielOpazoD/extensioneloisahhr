import assert from 'node:assert/strict';
import path from 'node:path';
import { freeInstruction, lastAdmissionLine, medicationInstructions } from './admission-round-visual-fixture.mjs';

async function readLastLineWithKeyboard(page, target) {
  await page.keyboard.press('End');
  const source = await target.elementHandle();
  try {
    await page.waitForFunction(({source,last}) => {
      const text = source.firstChild;
      const line = document.createRange();
      line.setStart(text,text.length - last.length);
      line.setEnd(text,text.length);
      const end = [...line.getClientRects()].at(-1);
      const viewport = document.activeElement.getBoundingClientRect();
      return end.top >= viewport.top - 1 && end.bottom <= viewport.bottom + 1;
    }, {source,last:lastAdmissionLine}, {timeout:3000});
  } finally {
    await source.dispose();
  }
}

// The owner asked to drop «Nota completa» and its window (27-11-2026): the whole note is read in its card,
// which scrolls as a region the keyboard reaches right after «Ver evoluciones» and its tools.
async function verifyAdmissionReader(page, noteText) {
  assert.equal(await page.getByRole('button', {name:/nota completa/i}).count(), 0, 'Sin el botón «Nota completa»');
  assert.equal(await page.locator('dialog.hhr-note-dialog').count(), 0, 'Sin la ventana de la nota completa');
  assert.ok(await noteText.evaluate(el => el.getAttribute('role') === 'region' && el.tabIndex === 0 && el.scrollHeight > el.clientHeight + 1),
    'La nota larga se desplaza en su tarjeta, alcanzable con el teclado');
}

export async function captureAdmissionRound(page, directory, width, verify) {
  const noteText = page.locator('#evolution .MuiBox-root > .MuiTypography-caption');
  await page.waitForFunction(last => document.querySelector('#evolution .MuiTypography-caption').textContent.endsWith(last), lastAdmissionLine);
  assert.ok((await noteText.textContent()).split('\n').length > 40);
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await settle();
  const measured = await page.evaluate(() => {
    const box = selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return {x:r.x, y:r.y, width:r.width, height:r.height};
    };
    return {
      viewport:[innerWidth, innerHeight], pageWidth:document.documentElement.scrollWidth,
      note:box('#evolution'), signs:box('section#vitalSignsEntry'), observations:box('#shiftChangeObservation'),
      alerts:box('#alerts'), exam:box('#diagnosisTestEntry'), surgery:box('#operationTheaterRequest'),
      rest:box('#rest'), diet:box('#diet'), medication:box('#medication'), print:box('#fixture-print'),
      indications:[...document.querySelectorAll('[data-fixture-text]')].map(el => el.textContent.length),
    };
  });
  console.info('Ingreso sintético', JSON.stringify(measured));
  await page.screenshot({path:path.join(directory, width + '-ingreso.png')});
  // Folded into its pill, the floating bar leaves the end of the section line free in the smaller window.
  if (width === 1280) {
    const floating = page.locator('#hhr-clinical-operations-bar');
    const resize = () => page.evaluate(() => { window.dispatchEvent(new Event('resize')); });
    await floating.evaluate(el => { el.style.width = '36px'; });
    await resize(); await settle(); await settle();
    await page.screenshot({path:path.join(directory, width + '-barra-plegada.png')});
    console.info('Ingreso sintético con la barra plegada', JSON.stringify(await page.evaluate(() =>
      Object.fromEntries(['#evolution', '#medication'].map(id => [id, Math.round(document.querySelector(id).getBoundingClientRect().top)])))));
    await floating.evaluate(el => { el.style.removeProperty('width'); });
    await resize(); await settle(); await settle();
  }
  await page.locator('#medication').evaluate(card => window.scrollBy(0, card.getBoundingClientRect().top - 40));
  await settle();
  await page.screenshot({path:path.join(directory, width + '-indicaciones.png')});
  if (!verify) return;

  for (const [index, expected] of [...medicationInstructions, freeInstruction].entries()) {
    const text = page.locator('[data-fixture-text]').nth(index);
    assert.equal(await text.innerText(), expected);
    assert.ok(await text.evaluate(el => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const cell = el.closest('td').getBoundingClientRect();
      return [...r.getClientRects()].every(rect => rect.left >= cell.left - 1 && rect.right <= cell.right + 1 &&
        rect.top >= cell.top - 1 && rect.bottom <= cell.bottom + 1);
    }), 'La última palabra debe caber dentro de su propia celda');
  }

  const reports = page.getByRole('button', {name:'Informes del día'});
  await page.evaluate(() => window.scrollTo(0,0));
  await reports.click();
  await page.getByRole('menuitem', {name:'Imprimir indicaciones del día'}).press('Enter');
  assert.equal(await page.locator('#fixture-print').getAttribute('data-fixture-print'),'clicked');
  const chips = page.locator('#medication .MuiChip-root');
  assert.deepEqual(await chips.allTextContents(),['SOS',width === 1280 ? 'Antimicrobiano' : 'Antimic.']);
  for (const chip of await chips.all()) {
    const metrics = await chip.evaluate(marker => {
      const luminance = color => {
        const linear = color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(value => {
          const channel = Number(value) / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
      };
      const medication = document.createRange();
      medication.selectNodeContents(marker.previousElementSibling);
      const mark = marker.getBoundingClientRect();
      const name = [...medication.getClientRects()].at(-1);
      const style = getComputedStyle(marker);
      const ink = luminance(style.color), surface = luminance(style.backgroundColor);
      return {height:mark.height, inline:mark.top < name.bottom - 2 && mark.bottom > name.top + 2,
        gap:mark.left - name.right, rule:[style.borderTopWidth, style.borderInlineStartWidth].join(' '), contrast:(surface + .05) / (ink + .05)};
    });
    assert.ok(metrics.height > 0 && metrics.height <= 22, 'El marcador tiene altura de texto');
    assert.ok(!metrics.inline || (metrics.gap >= 5 && metrics.gap <= 7), 'La marca deja entre 5 y 7 px desde el nombre');
    // A marker is a quiet tag with a whole border (owner, 28-11-2026), not a rule at its start.
    assert.equal(metrics.rule,'1px 1px');
    assert.ok(metrics.contrast >= 4.5, 'El texto de cada marca mantiene contraste con su propia superficie');
  }

  await page.evaluate(() => window.scrollTo(0,0));
  // On the read-only Evolución card, only «Ver evoluciones» and Eloísa's ⋮ share the heading (no checklist button, DEC-133).
  const toolbar = await page.locator('#evolution').evaluate(card => {
    const box = el => el.getBoundingClientRect();
    const tools = ['.hhr-evo-entry','.MuiCardHeader-action .MuiIconButton-root'].map(selector => card.querySelector(selector));
    return {
      lefts:tools.map(tool => box(tool).left), tops:tools.map(tool => Math.round(box(tool).top)),
      sizes:tools.map(tool => [box(tool).width, box(tool).height]),
      captions:tools.map(tool => getComputedStyle(tool,'::after').content),
      checklistButtons:card.querySelectorAll('.hhr-checklist-trigger').length,
      inside:box(tools.at(-1)).right <= box(card).right + 1,
      heading:box(card.querySelector('.MuiCardHeader-title')), byline:box(card.querySelector('[data-hhr-update-label]')),
      nativeHead:(head => head && {box:box(head), day:head.querySelector('.hhr-evo-day')?.textContent,
        role:head.querySelector('strong')?.textContent, meta:head.querySelector('header > span')?.textContent})(card.querySelector('[data-hhr-evo-native-head]')),
      tucked:['Enmendar','Ver enmendados'].map(name => card.querySelector(`button:has(> svg[aria-label="${name}"])`).getClientRects().length),
    };
  });
  assert.equal(toolbar.checklistButtons, 0, 'La tarjeta de Evolución en lectura no muestra el botón de hoja con ticket (DEC-133)');
  assert.deepEqual(toolbar.lefts, [...toolbar.lefts].sort((a,b) => a - b), 'Las acciones se leen de las evoluciones al menú');
  assert.equal(new Set(toolbar.tops).size, 1, 'Las acciones de la nota comparten una línea');
  assert.ok(toolbar.sizes.every(([w,h]) => w >= 28 && h >= 28) && toolbar.inside, 'Cada acción conserva su área activa dentro de la tarjeta');
  assert.deepEqual(toolbar.captions.slice(1), ['none'], 'El menú es un icono solo: solo lo que abre una lectura lleva una palabra');
  // Amend and the amended ones are items of Eloísa's ⋮ (owner, 28-11-2026).
  assert.deepEqual(toolbar.tucked, [0, 0], 'Enmendar y Ver enmendados van en el menú ⋮, no en la tarjeta');
  assert.ok(toolbar.byline.width === 0 && toolbar.nativeHead && toolbar.nativeHead.box.top >= toolbar.heading.bottom - 1 &&
    toolbar.nativeHead.day && toolbar.nativeHead.role === 'Médico' && /\d{2}:\d{2} · /.test(toolbar.nativeHead.meta),
  'El título muestra solo «Evolución» y la fecha, hora y autoría de la primera evolución usan el formato unificado (DEC-073)');
  const focusStart = page.getByRole('button',{name:'Ver evoluciones',exact:true});
  await focusStart.focus();
  const noteOwnsFocusedScroller = () => noteText.evaluate(text => {
    const el = document.activeElement;
    return (el === text || el.contains(text)) && el.closest('#evolution') &&
      /^(auto|scroll)$/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight;
  });
  let keyboardScroll = false;
  for (let step = 0; step < 16; step++) {
    await page.keyboard.press('Tab');
    if (await noteOwnsFocusedScroller()) { keyboardScroll = true; break; }
  }
  assert.ok(keyboardScroll, 'Tab debe llegar al texto desplazable de la evolución');
  await readLastLineWithKeyboard(page, noteText);
  await verifyAdmissionReader(page, noteText);
  const {note, signs, observations, alerts, exam, surgery, diet} = measured;
  const right = r => r.x + r.width;
  const bottom = r => r.y + r.height;
  const aligned = (a,b) => Math.abs(a.x - b.x) < 2 && Math.abs(right(a) - right(b)) < 2;
  assert.equal(measured.pageWidth,width);
  assert.ok(note.height < measured.viewport[1] * 0.62, 'El ingreso largo deja espacio para Signos en el primer pantallazo');
  // The space between two blocks of the ficha.
  const gap = 12, middle = r => r.y + r.height / 2;
  assert.ok(Math.abs(signs.x - note.x) < 2 && Math.abs(signs.y - bottom(note) - gap) < 2 && right(signs) <= exam.x + 2, 'Signos sigue a la nota, en la primera mitad de la línea');
  assert.ok(Math.abs(bottom(alerts) - bottom(note)) < 2, 'Alertas termina donde termina la nota');
  assert.ok(aligned(observations,alerts) && Math.abs(alerts.y - bottom(observations)) < 2, 'Alertas sigue a Observaciones sin hueco');
  for (const request of [exam,surgery]) {
    assert.ok(request.x >= right(signs) - 1 && right(request) <= right(alerts) + 1 && request.height > 0 && request.height <= 36, 'La solicitud vacía se lee en una fila junto a Signos');
  }
  // Every section without records is read in that group, two to a row in Eloísa's order: a request takes the half that comes to it.
  assert.ok([exam, surgery].every(request => request.y >= signs.y && request.x >= right(signs) - 1 && right(request) <= right(alerts) + 1) &&
    Math.abs(exam.height - surgery.height) < 1, 'Las dos solicitudes se leen junto a Signos, bajo el rótulo «Sin datos», cada una en una mitad de su línea');
  // Without a rest order Reposo is read under «Sin datos», with the sections without records (asked 27-11-2026):
  // its card keeps its place out of sight, with Eloísa's sentence, and Régimen takes the line under the measurements.
  assert.ok(Math.abs(diet.x - signs.x) < 2 && Math.abs(right(diet) - right(signs)) <= 2 && Math.abs(diet.y - bottom(signs) - gap) < 2, 'Régimen ocupa la línea bajo Signos');
  assert.ok(diet.height > 0 && diet.height <= 60, 'Régimen con observación y firma es compacto');
  const emptyRest = await page.evaluate(() => ({hidden:Math.round(document.querySelector('#rest').closest('[data-hhr-round="care-hidden"]')?.getBoundingClientRect().width ?? -1),
    tile:document.querySelector('[data-hhr-round-proxy="rest"]')?.getAttribute('data-hhr-round-tile'), name:document.querySelector('[data-hhr-round-proxy="rest"]')?.textContent.trim()}));
  assert.ok(emptyRest.hidden >= 0 && emptyRest.hidden <= 1 && emptyRest.tile && emptyRest.name === 'Reposo', 'Un reposo sin registro se lee bajo «Sin datos»: ' + JSON.stringify(emptyRest));
  assert.ok(await page.getByText('No se presenta un Reposo registrado para este paciente').isVisible());
  assert.ok(await page.getByText('Preferir porciones pequeñas.').isVisible());

  // Three prescription cards signed in one act say so once. A different byline is shown in full.
  const bylines = () => page.evaluate(() => ['#medication','#freeIndication','#procedureOrder'].map(id => {
    const byline = document.querySelector(id + ' .MuiCardHeader-subheader');
    return [byline.getAttribute('data-hhr-update-repeat'), getComputedStyle(byline,'::after').content.split('"')[1], byline.title];
  }));
  const signature = '15-04-2026 · 09:12 · Tomás Ejemplo';
  assert.deepEqual(await bylines(), [[null,signature,''],['above',undefined,signature],['above',undefined,signature]]);
  const free = page.locator('#freeIndication .MuiCardHeader-subheader');
  const nativeByline = await free.textContent();
  await free.evaluate(el => {
    el.textContent = 'Última actualización: 15-04-2026, 12:05:10, Enfermera Elena Ejemplo';
    document.dispatchEvent(new Event('fixture-refresh'));
  });
  assert.deepEqual(await bylines(), [[null,signature,''],[null,'15-04-2026 · 12:05 · Elena Ejemplo',''],[null,signature,'']],
    'Una firma distinta separa las tarjetas de arriba y de abajo');
  await free.evaluate((el, text) => { el.textContent = text; document.dispatchEvent(new Event('fixture-refresh')); }, nativeByline);
  const actions = page.locator('#medication').getByRole('columnheader',{name:'Acciones',exact:true});
  assert.equal(await actions.count(), 1, 'La columna de acciones conserva su nombre para los lectores de pantalla');
  assert.equal(await actions.evaluate(el => getComputedStyle(el).fontSize), '0px');
  assert.ok((await actions.boundingBox()).width < 60, 'Sin su rótulo, la columna de acciones cede ancho a las indicaciones');

  const viewport = page.viewportSize();
  await page.setViewportSize({width:1100, height:viewport.height});
  await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
  await settle();
  await settle();
  const halves = await page.evaluate(() => ['exam','surgery'].map(kind => {
    const half = document.querySelector('[data-hhr-round-half] [data-hhr-empty-request="' + kind + '"]').closest('[data-hhr-round-half]');
    const card = half.querySelector('[data-hhr-reading="status-card"]');
    const box = half.getBoundingClientRect();
    return {top:box.top, bottom:box.bottom, clipped:card.scrollWidth - card.clientWidth};
  }));
  assert.ok(halves.every(half => half.clipped <= 0), 'Con letra más grande, ninguna solicitud vacía queda recortada');
  // With every empty section in the group, a request shares its row with whatever comes beside it: no row runs into the next.
  const rows = await page.evaluate(() => { const tiles = [...document.querySelectorAll('[data-hhr-round-tile]')].map(tile => tile.getBoundingClientRect()).filter(box => box.height);
    return tiles.some((a, i) => tiles.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); });
  assert.equal(rows, false, 'Con letra más grande, ninguna sección de «Sin datos» pisa a otra aunque salte de renglón');
  void halves;
  await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
  await page.setViewportSize(viewport);
  await settle();
}
