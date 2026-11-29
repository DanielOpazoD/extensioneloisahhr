// The synthetic Resumen with this working tree's view, ready to be measured (owner, 29-11-2026). Shared by the
// inspection tools of this folder: they answer «what does the page look like now?» before and after a change, with
// fictional data only. See scripts/inspect/README.md.
import { chromium } from 'playwright';
import { fichaAssets, mountFicha, settle } from '../ficha-capture-harness.mjs';
import { summaryPage } from '../summary-visual-fixture.mjs';

// The widths Eloísa gives the columns of its tables (read on saved pages, 29-11-2026): the fixture draws them auto.
export const ELOISA_WIDTHS = {
  dilutionEntrySection: ['1%', '29%', '29%', '20%', '20%', '1%'],
  freeIndicationEntrySection: ['33%', '33%', '33%', '1%'],
  procedureOrderEntrySection: ['10%', '10%', '10%', '10%', '10%', '20%', '10%'],
};

/** Opens the Resumen at `width`, mounts the view and lets it settle; `eloisaWidths` gives the tables Eloísa's widths. */
export async function openSummary({ width = 1440, height = 900, eloisaWidths = false, revision = 'WORKTREE' } = {}) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'es-CL', timezoneId: 'Pacific/Easter' });
  await page.setContent(summaryPage());
  if (eloisaWidths) {
    await page.evaluate(widths => {
      for (const [id, list] of Object.entries(widths)) {
        const head = document.querySelector('#' + id + ' table')?.tHead?.rows[0];
        [...(head?.cells || [])].forEach((cell, at) => list[at] && cell.setAttribute('width', list[at]));
      }
    }, ELOISA_WIDTHS);
  }
  await settle(page);
  await mountFicha(page, await fichaAssets(revision), { theme: 'compact' });
  for (let turn = 0; turn < 4; turn++) {
    await page.evaluate(() => document.dispatchEvent(new Event('fixture-refresh')));
    await settle(page);
  }
  return { browser, page };
}

/** Reads the value of `--name=value` or the presence of `--name` from the command line. */
export function option(name, fallback) {
  const arg = process.argv.slice(2).find(item => item === '--' + name || item.startsWith('--' + name + '='));
  if (!arg) return fallback;
  return arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : true;
}
