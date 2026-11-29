// Where each column of each table of the Resumen starts and ends, and where the last icon of its first row falls.
// node scripts/inspect/axes.mjs [--width=1440] [--eloisa-widths]
import { openSummary, option } from './page.mjs';

const { browser, page } = await openSummary({ width: Number(option('width', 1440)), eloisaWidths: Boolean(option('eloisa-widths', false)) });
const tables = await page.evaluate(() => [...document.querySelectorAll('[id$="EntrySection"] table')].filter(table => table.getClientRects().length)
  .map(table => {
    const box = el => el.getBoundingClientRect();
    const heads = [...table.tHead.rows[0].cells].map(cell => {
      const style = getComputedStyle(cell), r = box(cell);
      const align = style.textAlign === 'center' ? ' centro' : /right|end/.test(style.textAlign) ? ' fin' : '';
      return `${cell.textContent.trim().slice(0, 16) || '·'} ${Math.round(r.left + parseFloat(style.paddingLeft))}–${Math.round(r.right - parseFloat(style.paddingRight))}${align}`;
    });
    const icons = [...table.querySelectorAll('tbody tr:first-child td:last-child :is(button,svg)')].map(el => Math.round(box(el).right));
    const row = table.tBodies[0]?.rows[0];
    return { section: table.closest('[id$="EntrySection"]').id.replace('EntrySection', ''), heads,
      lastIcon: icons.length ? Math.max(...icons) : null, rowHeight: row ? Math.round(box(row).height) : null };
  }));
for (const table of tables) console.log(`${table.section} · fila ${table.rowHeight} px · último ícono ${table.lastIcon}\n  ${table.heads.join(' | ')}`);
await browser.close();
