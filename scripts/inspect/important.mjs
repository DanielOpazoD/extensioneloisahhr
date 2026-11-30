// Which `!important` of the view's sheets change what is drawn (owner, 29-11-2026: measure before removing any).
//
// For each sheet of the ficha, the pages are drawn with its `!important` and without some of them, and every element
// is compared: its box (rounded to the pixel), whether it is shown, its colours and its type. A `!important` whose
// removal changes nothing on any page is a candidate to remove; one that changes something is kept, with what changed.
// Group testing: a sheet is tried without all of its `!important` at once; when something changes, the group is split
// in halves until each needed one is found. At the end the candidates of a sheet are removed together and checked again.
//
// What it measures against: the synthetic Resumen and the two Resúmenes with the structure of real ones, with the
// stand-in of MUI's styles, and also with Eloísa's own styles (--eloisa-css). Those are not in any saved page (MUI injects
// them in memory): the owner saves them from the open page. A candidate is not drawn differently here, which is
// necessary and not enough: confirm against the real page.
//
// node scripts/inspect/important.mjs [--files=hhr-ficha-table-axes.css,…] [--eloisa-css=eloisa-estilos.css] [--json=out.json] [--apply]
// --apply removes from a sheet's file the largest group of its candidates that, together, changes nothing on any page.
import fs from 'node:fs';
import { chromium } from 'playwright';
import { fichaAssets, mountFicha, settle } from '../ficha-capture-harness.mjs';
import { summaryPage } from '../summary-visual-fixture.mjs';
import { option } from './page.mjs';

const assets = await fichaAssets('WORKTREE');
const only = String(option('files', '') || '').split(',').filter(Boolean);
const sheets = assets.styles.filter(name => /\.css$/.test(name) && (!only.length || only.some(file => name.endsWith(file))));
const standIn = summaryPage().match(/<style>[\s\S]*?<\/style>/)[0];
const mui = `<style>.MuiInputBase-root{position:relative;display:inline-flex;align-items:center;box-sizing:border-box}
  .MuiSelect-nativeInput{position:absolute;bottom:0;left:0;width:100%;box-sizing:border-box;opacity:0;pointer-events:none}
  .MuiSelect-icon{position:absolute;right:7px;top:calc(50% - .5em);pointer-events:none}</style>`;
// With --eloisa-css=<file>, the two real structures are drawn a second time with Eloísa's own styles as the page had
// them (read from the CSSOM of a signed-in page and saved by the owner; kept outside the repository): their classes are
// Eloísa's, so her rules reach them. A candidate must change nothing with the stand-in, that the captures use, and with
// Eloísa's styles.
const eloisaCss = option('eloisa-css', '');
const page = (styles, file) => `<!doctype html><html lang="es"><meta charset="utf-8">${styles}<body>${fs.readFileSync(new URL('../fixtures/eloisa/' + file, import.meta.url), 'utf8')}</body></html>`;
const medical = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/101', nursing = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/101';
const PAGES = [
  { name: 'resumen sintético', html: summaryPage(), url: null },
  { name: 'resumen médico real', html: page(standIn + mui, 'resumen-medico.html'), url: medical },
  { name: 'resumen de enfermería real', html: page(standIn + mui, 'resumen-enfermeria.html'), url: nursing },
];
if (eloisaCss) {
  const own = `<style>${fs.readFileSync(eloisaCss, 'utf8').replace(/@font-face\s*{[^}]*}/g, '')}</style>`;
  PAGES.push({ name: 'resumen médico real con estilos de Eloísa', html: page(own, 'resumen-medico.html'), url: medical },
    { name: 'resumen de enfermería real con estilos de Eloísa', html: page(own, 'resumen-enfermeria.html'), url: nursing });
}

// The `!important` of a sheet, each with its place, and the sheet without a chosen set of them.
const marks = text => [...text.matchAll(/\s*!important/g)].map(match => match.index);
const without = (text, positions) => {
  let out = text;
  for (const at of [...positions].sort((a, b) => b - a)) out = out.slice(0, at) + out.slice(at).replace(/^\s*!important/, '');
  return out;
};
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

const browser = await chromium.launch();
const snapshot = async (page) => page.evaluate(() => [...document.querySelectorAll('body *')].map(el => {
  const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), s.display, s.visibility, s.color, s.backgroundColor,
    s.fontSize, s.fontWeight, s.borderTopColor, s.opacity].join(' ');
}));
// Which rules of each sheet were applied to some element (Chrome's CSS coverage), by the text of the sheet.
const used = new Map();
async function draw(target, sheetName, text, { coverage = false } = {}) {
  const results = [];
  for (const entry of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'es-CL', timezoneId: 'Pacific/Easter' });
    const cdp = coverage ? await page.context().newCDPSession(page) : null;
    const sheetsById = new Map();
    if (cdp) {
      cdp.on('CSS.styleSheetAdded', ({ header }) => sheetsById.set(header.styleSheetId, header));
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      await cdp.send('CSS.startRuleUsageTracking');
    }
    if (entry.url) {
      await page.route(entry.url, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: entry.html }));
      await page.goto(entry.url);
    } else await page.setContent(entry.html);
    await settle(page);
    const source = name => (name === sheetName && text !== null ? Promise.resolve(text) : assets.source(name));
    await mountFicha(page, { ...assets, source }, { theme: 'compact' });
    for (let turn = 0; turn < 3; turn++) { await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh'))); await settle(page); }
    results.push(await snapshot(page));
    if (cdp) {
      const { ruleUsage } = await cdp.send('CSS.stopRuleUsageTracking');
      for (const rule of ruleUsage.filter(item => item.used)) {
        const { text: sheetText } = await cdp.send('CSS.getStyleSheetText', { styleSheetId: rule.styleSheetId }).catch(() => ({ text: '' }));
        if (!used.has(sheetText)) used.set(sheetText, []);
        used.get(sheetText).push([rule.startOffset, rule.endOffset]);
      }
    }
    await page.close();
  }
  return results;
}
const report = [];
const base = await draw(null, null, null, { coverage: true });
// A control: the same pages drawn again with nothing removed. What differs between two equal draws (an animation, a
// font that arrives late) is noise, not the effect of a `!important`, and is left out of every comparison.
const again = await draw(null, null, null);
const noisy = base.map((page, at) => new Set(page.flatMap((line, i) => (line !== again[at][i] ? [i] : []))));
const changed = (first, other) => first.reduce((count, page, at) =>
  count + page.filter((line, i) => !noisy[at].has(i) && line !== other[at][i]).length + Math.abs(page.length - other[at].length), 0);
console.log('Control: ' + noisy.map((set, at) => `${PAGES[at].name} ${set.size} de ${base[at].length} elementos varían solos`).join(' · '));
// A `!important` is measured when the rule that holds it was applied somewhere: the innermost rule around it.
const exercised = (text, at) => (used.get(text) || []).some(([start, end]) => start <= at && at < end);
for (const name of sheets) {
  const text = await assets.source(name);
  const found = marks(text);
  if (!found.length) continue;
  const all = found.filter(at => exercised(text, at));
  const untested = found.filter(at => !exercised(text, at));
  const needed = [];
  const test = async positions => changed(base, await draw(null, name, without(text, positions)));
  // Group testing: a group that changes nothing is removable as a whole; one that does is split.
  const search = async group => {
    const effect = await test(group);
    if (!effect) return;
    if (group.length === 1) { needed.push([group[0], effect]); return; }
    const half = Math.ceil(group.length / 2);
    await search(group.slice(0, half));
    await search(group.slice(half));
  };
  if (all.length) await search(all);
  const removable = all.filter(at => !needed.some(([position]) => position === at));
  const together = removable.length ? await test(removable) : 0;
  const entry = { sheet: name, total: found.length, untested: untested.length, needed: needed.length, removable: removable.length, together,
    untestedLines: untested.map(at => lineOf(text, at)),
    neededLines: needed.map(([at, effect]) => `${lineOf(text, at)} (${effect})`), removableLines: removable.map(at => lineOf(text, at)) };
  report.push(entry);
  // --apply writes the sheet without the candidates that, together, change nothing on any page. When all of them
  // together change something (two rules that stand in for each other), the largest group that does not is kept:
  // halves are added while the whole stays unchanged.
  if (option('apply', '') && removable.length) {
    let chosen = removable;
    if (together) {
      chosen = [];
      const grow = async group => {
        if (!(await test([...chosen, ...group]))) { chosen.push(...group); return; }
        if (group.length === 1) return;
        const half = Math.ceil(group.length / 2);
        await grow(group.slice(0, half));
        await grow(group.slice(half));
      };
      await grow(removable);
    }
    if (chosen.length) fs.writeFileSync(new URL('../../extension/' + name, import.meta.url), without(text, chosen));
    console.log(`${name}: ${chosen.length} !important quitados`);
  }
  console.log(`${name}: ${found.length} !important · ${untested.length} sin probar (su regla no se aplica en estas páginas) · ${needed.length} cambian el dibujo · ${removable.length} candidatos a quitar` +
    (removable.length ? (together ? ` · juntos cambian ${together} elementos: revisar` : ' · juntos no cambian nada') : ''));
}
await browser.close();
const json = option('json', '');
if (json) fs.writeFileSync(json, JSON.stringify(report, null, 2));
