'use strict';
// The Resumen sections Eloísa showed that the extension does not know yet. The ficha writes their ids
// (ficha/hhr-ficha-section-report.js); a new one means Eloísa changed and the view leaves it untouched.
(async () => {
  const KEY = 'hhr-eloisa-unknown-sections-v1';
  const element = document.getElementById('eloisa-sections');
  if (!element || !globalThis.chrome?.storage?.local) return;
  let saved;
  try {
    saved = (await chrome.storage.local.get(KEY))?.[KEY] || {};
  } catch {
    return;
  }
  const ids = Object.keys(saved).sort((a, b) => String(saved[b].last).localeCompare(String(saved[a].last)) || a.localeCompare(b));
  if (!ids.length) return;
  const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('-') : '';
  element.append(`Eloísa mostró ${ids.length === 1 ? 'una sección' : ids.length + ' secciones'} que la extensión aún no conoce: `);
  ids.forEach((id, index) => {
    const code = document.createElement('code');
    code.textContent = id;
    element.append(...(index ? [', ', code] : [code]));
  });
  const last = day(saved[ids[0]].last);
  element.append(last ? `. Vista por última vez el ${last}.` : '.');
  element.hidden = false;
})();
