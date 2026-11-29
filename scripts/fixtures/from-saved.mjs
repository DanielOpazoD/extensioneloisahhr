// A test page with the structure of a real one and none of its words (owner, 29-11-2026).
//
// Reads a page of Eloísa the owner saved (Cmd+S) and writes the same tree with synthetic text: its tags, classes,
// ids, roles, column widths and icon names stay; Eloísa's own vocabulary stays (section titles, column headings,
// buttons, tabs, the labels of the green bar, states); every other text becomes letters and digits of the same shape.
// Attributes are kept from a short list only. What the extension added to the page is removed.
//
// Before writing, a leak check reads every word and number of the original page outside that vocabulary: if one of
// them is found in the result, nothing is written. The saved page is never copied; its name is never written.
//
// node scripts/fixtures/from-saved.mjs <saved.html> <out.html>
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const [source, target] = process.argv.slice(2);
if (!source || !target) throw new Error('Uso: node scripts/fixtures/from-saved.mjs <página-guardada.html> <salida.html>');
const doc = new JSDOM(fs.readFileSync(source, 'utf8')).window.document;
const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();

// Eloísa's vocabulary: words that name its interface, never a patient.
const STATES = /^(?:confirmad[oa]|sospecha|en estudio|descartad[oa]|solicitad[oa]|pendiente|realizad[oa]|suspendid[oa]|validad[oa]|activ[oa]|anulad[oa]|cancelad[oa]|ingresad[oa]|agendad[oa]|rechazad[oa])$/i;
const BAR = /^(?:run|rut|diagn[oó]stico|ubicaci[oó]n|fecha de ingreso|horas|edad)$/i;
const UI = /^(?:leer (?:más|menos)|ver (?:más|menos|notas|historial completo|enmendados)|agregar(?: \w+)?|imprimir(?: \w+){0,2}|validar tratamiento|archivar|suspender|eliminar|validar|enmendar|historial|resumen|antecedentes|plan de tratamiento|alta|sin datos|sin registros|no se presentan [\wáéíóú ]+|tratamiento sin validar|medico validador:|última actualización:|pam:|sos|antimic\.|ges|eno)$/i;
const vocabulary = new Set();
const keep = text => text && vocabulary.add(text);
for (const el of doc.querySelectorAll('[id$="EntrySection"] > .MuiCard-root > .MuiCardHeader-root .MuiCardHeader-title, [id$="EntrySection"] .MuiCardHeader-title, #evolution .MuiCardHeader-title')) {
  if (!el.closest('table') && words(el).length <= 48 && !/\d/.test(words(el))) keep(words(el));
}
// Buttons outside the green bar only: its user button carries the name of whoever is signed in.
for (const el of doc.querySelectorAll('[id$="EntrySection"] thead th, [role="tab"], button, [role="menuitem"]')) {
  if (!el.closest('#menu-app-bar-element') && words(el).length <= 32 && /^[A-Za-zÁÉÍÓÚáéíóúñÑ .:()¿?«»-]+$/.test(words(el))) keep(words(el));
}
for (const el of doc.querySelectorAll('#menu-app-bar-element span.MuiTypography-caption:first-child')) if (BAR.test(words(el))) keep(words(el));
const inVocabulary = text => vocabulary.has(text) || STATES.test(text) || UI.test(text);
// The names Eloísa gives its controls (aria-label, title): a closed list, never a value of the page.
const CONTROL = /^(?:archivar|suspender|eliminar|validar|ver notas|agregar notas|enmendar|ver enmendados|imprimir(?: [a-záéíóúñ]+){0,3}|más opciones|aislamiento|trazabilidad del paciente|gestor documental|ver más información|menu|open|choose date|close-form|minimize-form|maximize-form|summary button form|lista de problemas|add an alarm)$/i;

// What the extension added when the page was saved with it on.
for (const el of doc.querySelectorAll('script, style, link, noscript, iframe, img, video, canvas, [id^="hhr-"], [class*="hhr-"], dialog')) el.remove();

// Synthetic text of the same shape: letters from a fixed stream, the case kept; digits shifted; dates and hours fixed.
// Letters that form no word of Spanish, so that no synthetic word can stand for, nor be taken for, a real one.
const LETTERS = 'xqzkwvjxyqkzwvxjqkzyxwvkjq';
let cursor = 0;
const letter = upper => { const ch = LETTERS[cursor++ % LETTERS.length]; return upper ? ch.toUpperCase() : ch; };
// What stays on purpose: Eloísa's words and the names of its controls. The leak check does not count them.
const kept = new Set();
// Eloísa's own labels at the start of a text stay («Última actualización:», «Medico Validador:», «PAM:»): only what follows
// them is a value.
const LABEL = /^(?:última actualización:|medico validador:|pam:)\s*/i;
const synthetic = text => { const label = LABEL.exec(text)?.[0] || ''; if (label) kept.add(label.trim()); return label + shape(text.replace(LABEL, '')); };
// Dates and hours read as real ones (a fixed day and hour); any other digit is shifted.
const shape = text => text
  .replace(/\b\d{2}[-/]\d{2}[-/]\d{4}\b/g, '\u0001').replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '\u0002')
  .replace(/[0-9]/g, digit => String((Number(digit) * 7 + 3) % 10))
  .replace(/\u0001/g, '15-04-2026').replace(/\u0002/g, '09:12')
  .replace(/[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]/g, ch => letter(ch === ch.toUpperCase() && ch !== ch.toLowerCase()));
const walker = doc.createTreeWalker(doc.body, 4);
for (let node = walker.nextNode(); node; node = walker.nextNode()) {
  const text = node.nodeValue.replace(/\s+/g, ' ').trim();
  if (text && inVocabulary(text)) kept.add(text);
  if (text && !inVocabulary(text)) node.nodeValue = node.nodeValue.replace(text.length ? /\S[\s\S]*\S|\S/ : /$^/, match => synthetic(match));
}

// Attributes from a short list; ids keep their letters; links lead nowhere; a style keeps only its widths.
const SAFE = new Set(['class', 'role', 'type', 'tabindex', 'width', 'colspan', 'rowspan', 'scope', 'data-testid', 'aria-expanded', 'aria-haspopup',
  'aria-hidden', 'aria-labelledby', 'aria-controls', 'aria-checked', 'aria-selected', 'aria-disabled', 'viewbox', 'disabled', 'checked', 'for', 'id', 'href', 'style']);
const NAMED = new Set(['aria-label', 'title', 'placeholder']);
for (const el of doc.body.querySelectorAll('*')) {
  // A node the extension marked (the page was saved with it on) loses the hint it gave it.
  if ([...el.attributes].some(({ name }) => name.startsWith('data-hhr'))) el.removeAttribute('title');
  for (const { name, value } of [...el.attributes]) {
    const lower = name.toLowerCase();
    if (lower.startsWith('data-hhr') || (!SAFE.has(lower) && !NAMED.has(lower))) { el.removeAttribute(name); continue; }
    if (NAMED.has(lower)) { if (!CONTROL.test(value.trim()) && !UI.test(value.trim())) el.removeAttribute(name); else kept.add(value.trim()); continue; }
    if (lower === 'class') el.setAttribute(name, value.split(/\s+/).filter(item => item && !item.startsWith('hhr-')).join(' '));
    else if (lower === 'id' || lower === 'for' || lower.startsWith('aria-') && /controls|labelledby/.test(lower)) el.setAttribute(name, value.replace(/\d/g, '0'));
    else if (lower === 'href') el.setAttribute(name, '#');
    else if (lower === 'style') {
      const widths = value.split(';').filter(rule => /^\s*(?:min-|max-)?width\s*:\s*[\d.]+(?:px|%|rem)\s*$/i.test(rule)).join(';');
      if (widths) el.setAttribute(name, widths); else el.removeAttribute(name);
    }
  }
  if (el.localName === 'svg') el.replaceChildren();
  if (el.localName === 'input' || el.localName === 'textarea') { el.removeAttribute('value'); el.textContent = ''; }
}
const html = doc.body.innerHTML.replace(/\n\s*\n/g, '\n');

// The leak check: no word nor number of the original page, outside the vocabulary, is in the result.
const original = new JSDOM(fs.readFileSync(source, 'utf8')).window.document;
for (const el of original.querySelectorAll('script, style, link, noscript')) el.remove();
const tokens = new Set();
const collect = text => {
  for (const token of String(text).match(/[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]{4,}|\d{3,}/g) || []) tokens.add(token.toLowerCase());
};
const plainWalker = original.createTreeWalker(original.body, 4);
for (let node = plainWalker.nextNode(); node; node = plainWalker.nextNode()) if (!inVocabulary(node.nodeValue.replace(/\s+/g, ' ').trim())) collect(node.nodeValue);
const STRUCTURE = ['class', 'data-testid', 'role', 'type', 'id', 'for', 'aria-labelledby', 'aria-controls', 'tabindex', 'width', 'viewbox'];
for (const el of original.body.querySelectorAll('*')) for (const { name, value } of el.attributes) if (!STRUCTURE.includes(name.toLowerCase())) collect(value);
for (const word of [...vocabulary, ...kept].join(' ').toLowerCase().match(/[a-záéíóúüñ]{4,}|\d{3,}/g) || []) tokens.delete(word);
// The fixed day every date reads (15-04-2026) is the result's own, whatever year the page shows. ARIA's own words
// (aria-haspopup="dialog") are a closed list, never a value of the page.
tokens.delete('2026');
for (const word of ['dialog', 'listbox', 'menu', 'tree', 'grid', 'true', 'false', 'page', 'step', 'location']) tokens.delete(word);
// Ids keep their letters (their digits read 0): a word of an id is structure, as the id of a section.
for (const word of (html.match(/\s(?:id|for|aria-labelledby|aria-controls)="[^"]*"/g) || []).join(' ').toLowerCase().match(/[a-záéíóúüñ]{4,}/g) || []) {
  if (![...original.body.querySelectorAll('*')].some(el => [...el.childNodes].some(node => node.nodeType === 3 && node.nodeValue.toLowerCase().includes(word)))) tokens.delete(word);
}
// Only what the result says: its texts and the values of its attributes, not the names of its tags.
const result = new JSDOM(html).window.document;
const said = [];
const resultWalker = result.createTreeWalker(result.body, 4);
for (let node = resultWalker.nextNode(); node; node = resultWalker.nextNode()) said.push(node.nodeValue);
for (const el of result.body.querySelectorAll('*')) for (const { name, value } of el.attributes) if (name !== 'class' && name !== 'style') said.push(value);
for (const el of result.body.querySelectorAll('[style]')) said.push(el.getAttribute('style').replace(/(?:min-|max-)?width/gi, ''));
const outputText = said.join(' ').toLowerCase();
const leaks = [...tokens].filter(token => new RegExp('(?<![a-z0-9áéíóúüñ])' + token + '(?![a-z0-9áéíóúüñ])').test(outputText)
  && !['true', 'false', 'none', 'button', 'presentation', 'listbox', 'menuitem', 'combobox', 'small', 'medium', 'large', 'inherit', 'mui'].includes(token)
  && !new RegExp('(?:^|[\\s."\'=-])' + token + '(?:[\\s."\'=-]|$)').test(html.match(/class="[^"]*"/g)?.join(' ').toLowerCase() || ''));
if (leaks.length) {
  console.error(`Fuga: ${leaks.length} palabras o cifras de la página original aparecen en el resultado; no se escribe nada.`);
  // --why says where each one reappears, never the word: the kind of node or attribute and the length.
  if (process.argv.includes('--why')) {
    const out = new JSDOM(html).window.document;
    const places = new Map();
    for (const token of leaks) {
      const hit = new RegExp('(?<![a-z0-9áéíóúüñ])' + token + '(?![a-z0-9áéíóúüñ])', 'i');
      let where = 'otro';
      for (const el of out.body.querySelectorAll('*')) {
        const attr = [...el.attributes].find(({ value }) => hit.test(value));
        if (attr) { where = `atributo ${attr.name} de <${el.localName}>`; break; }
        const own = [...el.childNodes].some(node => node.nodeType === 3 && hit.test(node.nodeValue));
        if (own) { where = `texto de <${el.localName} class="${(el.getAttribute('class') || '').split(' ').filter(c => /^Mui/.test(c)).slice(0, 2).join(' ')}">`; break; }
      }
      const key = `${where} · ${/^\d+$/.test(token) ? 'cifra' : 'palabra'} de ${token.length}`;
      places.set(key, (places.get(key) || 0) + 1);
    }
    for (const [key, count] of [...places].sort((a, b) => b[1] - a[1])) console.error(`  ${count}× ${key}`);
  }
  process.exit(1);
}
fs.writeFileSync(target, `<!-- Generado por scripts/fixtures/from-saved.mjs a partir de una página guardada de Eloísa: su estructura, con texto sintético. No contiene datos de pacientes. -->\n${html}\n`);
console.log(`Escrito ${target}: ${doc.body.querySelectorAll('*').length} nodos, ${vocabulary.size} palabras del vocabulario de Eloísa, sin fugas.`);
