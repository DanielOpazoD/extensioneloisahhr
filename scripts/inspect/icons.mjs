// Every icon button of the Resumen: where it is, its name on hover, its box, the size and ink of its drawing.
// Same rows are counted once. node scripts/inspect/icons.mjs [--width=1440]
import { openSummary, option } from './page.mjs';

const { browser, page } = await openSummary({ width: Number(option('width', 1440)) });
const rows = await page.evaluate(() => [...document.querySelectorAll('button, [role=button]')].flatMap(button => {
  if (!button.getClientRects().length || getComputedStyle(button).visibility === 'hidden') return [];
  const svg = button.querySelector('svg'), before = getComputedStyle(button, '::before');
  const mask = before.maskImage && before.maskImage !== 'none';
  if (!svg && !mask) return [];
  const box = button.getBoundingClientRect(), drawn = svg?.getClientRects().length ? svg.getBoundingClientRect() : null;
  const where = button.closest('[id$="EntrySection"],[id$="Entry"],#evolution')?.id || button.closest('header,[role=tablist],nav')?.tagName.toLowerCase() || '?';
  return [[where, button.getAttribute('aria-label') || button.title || button.textContent.trim().slice(0, 24) || svg?.dataset.testid || '(sin nombre)',
    button.title || button.getAttribute('aria-label') || button.textContent.trim() ? 'nombre' : 'SIN NOMBRE', `${Math.round(box.width)}×${Math.round(box.height)}`,
    drawn ? `${Math.round(drawn.width)}×${Math.round(drawn.height)}` : `${before.width} máscara`, getComputedStyle(svg || button).color].join(' · ')];
}));
const counts = new Map();
for (const row of rows) counts.set(row, (counts.get(row) || 0) + 1);
for (const [row, count] of counts) console.log(`${String(count).padStart(3)}× ${row}`);
await browser.close();
