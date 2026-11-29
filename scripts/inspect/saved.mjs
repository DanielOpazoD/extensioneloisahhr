// What Eloísa draws, read on pages the owner saved (Cmd+S), and never what it says about a patient (owner,
// 29-11-2026). Each report shows structure: ids, classes, icons, column names and widths, and words only when they
// belong to Eloísa's own vocabulary (section titles, column names, states). Any other text is masked: letters read W,
// digits 9. The saved pages stay where they are, outside the repository.
// node scripts/inspect/saved.mjs <sections|columns|icons|states|times|bar> <page.html ...>
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const [kind, ...files] = process.argv.slice(2);
const KINDS = ['sections', 'columns', 'icons', 'states', 'times', 'bar'];
if (!KINDS.includes(kind) || !files.length) throw new Error('Uso: node scripts/inspect/saved.mjs <' + KINDS.join('|') + '> <página.html ...>');
const STATES = /^(?:confirmad[oa]|sospecha|en estudio|descartad[oa]|solicitad[oa]|pendiente|realizad[oa]|suspendid[oa]|validad[oa]|activ[oa]|anulad[oa]|cancelad[oa]|ingresad[oa]|agendad[oa]|rechazad[oa]|en proceso)$/i;
const BAR_LABELS = /^(?:run|rut|diagn[oó]stico|ubicaci[oó]n|fecha de ingreso|horas|edad|pasaporte)$/i;
const mask = text => text.replace(/[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]+/g, 'W').replace(/\d/g, '9').replace(/(?:W[ .,()-]*)+/g, 'W ').trim();
const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const section = el => el.closest('[id$="EntrySection"]')?.id.replace('EntrySection', '') || '(fuera)';
const seen = new Map();
const note = line => seen.set(line, (seen.get(line) || 0) + 1);

for (const file of files) {
  const doc = new JSDOM(fs.readFileSync(file, 'utf8')).window.document;
  if (kind === 'sections') {
    for (const el of doc.querySelectorAll('[id$="EntrySection"]')) {
      const content = words(el.querySelector('.MuiCardContent-root'));
      note(`${section(el)} · «${words(el.querySelector('.MuiCardHeader-title')).slice(0, 40)}» · ${el.querySelectorAll('tbody tr').length} filas${/^(?:sin|no se presentan)/i.test(content) ? ' · vacía' : ''}`);
    }
  } else if (kind === 'columns') {
    for (const table of doc.querySelectorAll('[id$="EntrySection"] table')) {
      note(section(table) + ': ' + [...(table.tHead?.rows[0]?.cells || [])].map(cell => `${words(cell).slice(0, 24) || '·'}[${cell.getAttribute('width') || ''}]`).join(' | '));
    }
  } else if (kind === 'icons') {
    for (const svg of doc.querySelectorAll('button svg[data-testid], a svg[data-testid]')) {
      const button = svg.closest('button,a');
      note(`${section(button)} · ${svg.dataset.testid} · nombre: ${button.getAttribute('aria-label') || svg.getAttribute('aria-label') || button.getAttribute('title') || '(ninguno)'}`);
    }
  } else if (kind === 'states') {
    for (const table of doc.querySelectorAll('[id$="EntrySection"] table')) {
      const at = [...(table.tHead?.rows[0]?.cells || [])].findIndex(cell => /^estado(?: orden)?$/i.test(words(cell)));
      if (at < 0) continue;
      for (const row of table.tBodies[0]?.rows || []) {
        const cell = row.cells[at], said = words(cell?.querySelector('[role="combobox"]') || cell);
        note(`${section(table)} · ${cell?.querySelector('[role="combobox"]') ? 'selector' : 'texto'} · ${STATES.test(said) ? said : '(otro: ' + mask(said) + ')'}`);
      }
    }
  } else if (kind === 'times') {
    for (const el of doc.querySelectorAll('[id$="EntrySection"] *, [id$="Entry"] *')) {
      const text = el.children.length ? '' : words(el);
      if (text && text.length <= 60 && /\d/.test(text) && /\b(?:hace|min|minutos?|h|horas?|d[ií]as?)\b|\d{1,2}:\d{2}|\d{2}-\d{2}-\d{4}/i.test(text)) {
        note(`${section(el)} · ${text.replace(/[A-Za-zÁÉÍÓÚáéíóúÑñ]+/g, word => /^(?:hace|min|minutos?|h|horas?|d[ií]as?|ayer|hoy)$/i.test(word) ? word : 'W').replace(/\d/g, '9')}`);
      }
    }
  } else if (kind === 'bar') {
    const bar = doc.getElementById('menu-app-bar-element');
    for (const label of bar?.querySelectorAll('span.MuiTypography-caption:first-child') || []) {
      const said = words(label);
      if (BAR_LABELS.test(said)) note(`${said} → ${mask(words(label.nextElementSibling))}`);
    }
    for (const svg of bar?.querySelectorAll('svg[data-testid]') || []) note(`ícono ${svg.dataset.testid} · nombre: ${svg.closest('button')?.getAttribute('aria-label') || '(ninguno)'}`);
  }
}
for (const [line, count] of [...seen].sort()) console.log(`${String(count).padStart(3)}× ${line}`);
