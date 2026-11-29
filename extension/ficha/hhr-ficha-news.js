/**
 * What is new since your last visit (owner, 29-11-2026): opening a ficha marks, with a small dot, what was not there
 * the last time you opened it on this computer: a prescription, a free indication, an alert, the evolution.
 * The mark goes once it is seen (pointed at or reached with the keyboard), and the next visit starts from this one.
 *
 * What is remembered, and only for you (ficha/ficha-memory-runtime.js): short fingerprints of what was shown, never
 * its text. The first visit to a ficha marks nothing. Without an answer from the worker, nothing is marked.
 * ficha/hhr-ficha-reading-labels.js asks it on each of its passes; the mark is one attribute, data-hhr-new, drawn by
 * ficha/hhr-ficha-reading-labels.css.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaNews) return;
  const TYPE = globalThis.HhrRayenMessageContract?.types?.FICHA_MEMORY || 'RAYEN_FICHA_MEMORY';
  const EPISODE = /\/dashboard\/encounter-list(?:-nurse)?\/(\d{1,16})(?:[/?#]|$)/;
  const SETTLE_MS = 15_000;
  const words = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  // A short fingerprint of a text (cyrb53): enough to tell two rows apart, not to read them back.
  function print(text) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36).padStart(6, '0');
  }

  // What a visit shows, each with its fingerprint: the rows of Fármacos and Indicaciones libres (indication and
  // dose, not the days, which change every day), each alert (who and what, not how long ago) and the evolution.
  function items(main) {
    const found = [];
    for (const id of ['medicationEntrySection', 'freeIndicationEntrySection']) {
      for (const table of main.querySelectorAll('#' + id + ' table')) {
        const heads = [...(table.tHead?.rows[0]?.cells || [])].map(words);
        const what = heads.findIndex(head => /^indicaci[oó]n$/i.test(head));
        const how = heads.findIndex(head => /^(?:posolog[ií]a|programaci[oó]n)$/i.test(head));
        if (what < 0) continue;
        for (const row of table.tBodies[0]?.rows || []) {
          const text = words(row.cells[what]) + '|' + (how < 0 ? '' : words(row.cells[how]));
          if (text.length > 1) found.push([row, print(id + '|' + text)]);
        }
      }
    }
    for (const row of main.querySelectorAll('#alertEntrySection .MuiCardContent-root > .MuiBox-root > .MuiStack-root')) {
      const said = words(row.querySelector(':scope > .MuiStack-root:first-child'));
      if (said) found.push([row, print('alert|' + said)]);
    }
    const note = main.querySelector('#evolution'), byline = words(note?.querySelector('.MuiCardHeader-subheader'));
    if (note && byline) found.push([note, print('evolution|' + byline)]);
    return found;
  }

  const ask = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError || !answer?.ok ? null : answer));
    } catch (_error) { resolve(null); }
  });

  let visit = null, lastMain = null, marked = new Set();
  // The mark follows what is new now: a row that is no longer new, or no longer there, gives it back.
  function draw(elements) {
    const next = new Set(elements);
    for (const el of marked) if (!next.has(el)) el.removeAttribute('data-hhr-new');
    for (const el of next) if (!el.hasAttribute('data-hhr-new')) el.setAttribute('data-hhr-new', '');
    marked = next;
  }
  // The fingerprints of what this visit shows are written once the page settles, when it is left and when another
  // ficha is opened: what was written while you looked at it is not new the next time.
  function remember(current = visit) {
    if (!current?.shown?.size) return;
    clearTimeout(current.timer);
    void ask({ action: 'seen', encId: current.encId, prints: [...current.shown] });
  }
  addEventListener('pagehide', () => remember());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') remember(); });
  // Pointed at or reached with the keyboard, a mark has been seen.
  const seen = event => {
    const mark = event.target.closest?.('[data-hhr-new]');
    if (!mark || !visit) return;
    for (const [el, fingerprint] of visit.marks) if (el === mark) visit.viewed.add(fingerprint);
    draw([...visit.marks].filter(([, fingerprint]) => !visit.viewed.has(fingerprint)).map(([el]) => el));
  };
  document.addEventListener('pointerover', seen, true);
  document.addEventListener('focusin', seen, true);

  /** Marks what is new in this visit, and returns it; nothing while the last visit is not known. */
  function read(main, place = location) {
    const encId = EPISODE.exec(place.pathname)?.[1] || '';
    if (visit && visit.encId !== encId) { remember(); visit = null; }
    lastMain = main;
    if (!encId || !main) { draw([]); return []; }
    if (!visit) {
      visit = { encId, previous: undefined, shown: new Set(), viewed: new Set(), marks: [], timer: 0 };
      const current = visit;
      ask({ action: 'peek', encId }).then(answer => {
        current.previous = answer?.previous ?? null;
        if (visit === current && lastMain?.isConnected) read(lastMain, place);
      });
    }
    const found = items(main);
    const before = visit.shown.size;
    for (const [, fingerprint] of found) visit.shown.add(fingerprint);
    if (visit.shown.size !== before) {
      clearTimeout(visit.timer);
      const current = visit;
      visit.timer = setTimeout(() => remember(current), SETTLE_MS);
    }
    const old = visit.previous && new Set(visit.previous.prints);
    visit.marks = old ? found.filter(([, fingerprint]) => !old.has(fingerprint) && !visit.viewed.has(fingerprint)) : [];
    const elements = visit.marks.map(([el]) => el);
    draw(elements);
    return elements;
  }
  // Leaving the view gives every mark back; the visit is still remembered when the page is left.
  const clear = () => { draw([]); lastMain = null; };

  globalThis.HhrFichaNews = Object.freeze({ read, clear, items, print, reset: () => { clear(); visit = null; } });
})();
