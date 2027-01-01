/**
 * What is new since your last visit (owner, 29-11-2026): opening a ficha marks, with a small dot, what was not there
 * the last time you opened it on this computer: a prescription or a free indication. Evolutions, alerts and
 * handoff observations are never marked (DEC-133, DEC-163).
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

  const byId = (root, id) => {
    const el = root.isConnected ? document.getElementById(id) : null;
    return el && root.contains(el) ? el : (el || !root.isConnected ? root.querySelector('#' + id) : null);
  };
  // What a visit shows, each with its fingerprint: the rows of Fármacos and Indicaciones libres (indication and
  // dose, not the days, which change every day).
  function items(main) {
    const found = [];
    for (const id of ['medicationEntrySection', 'freeIndicationEntrySection']) {
      const section = byId(main, id);
      for (const table of section ? section.querySelectorAll('table') : []) {
        const map = globalThis.HhrEloisaMap;
        const what = map.columnIndex(table, /^indicaci[oó]n$/i);
        const how = map.columnIndex(table, /^(?:posolog[ií]a|programaci[oó]n)$/i);
        if (what < 0) continue;
        for (const row of map.rowsOf(table)) {
          const text = words(row.cells[what]) + '|' + (how < 0 ? '' : words(row.cells[how]));
          if (text.length > 1) found.push([row, print(id + '|' + text)]);
        }
      }
    }
    return found;
  }

  const ask = message => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: TYPE, ...message }, answer => resolve(chrome.runtime.lastError || !answer?.ok ? null : answer));
    } catch (_error) { resolve(null); }
  });

  let visit = null, lastMain = null, disposed = false;
  // Read dates only on demand. Keep neither clinical text nor values in the visit history.
  const dated = new WeakMap();
  function register(node, encId, instant) {
    dated.set(node,{encId:String(encId),instant});
  }
  function since(encId, stamp, now = Date.now()) {
    const at = visit?.previous?.at;
    if (!Number.isSafeInteger(at) || at < 1 || String(encId) !== visit.encId || at >= now) return false;
    if (Number.isFinite(stamp)) return stamp > at && stamp <= now;
    // Syslab and TAC show Rapa Nui wall time. Ignore missing times and ambiguous day-only reports.
    const key = value => {
      const m = /^(\d{2})[-/](\d{2})[-/](\d{4})[ ,]+([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
      if (!m || !globalThis.HhrFichaLabModel?.validVitalDay([m[1],m[2],m[3]].join('-'))) return '';
      return m[3]+m[2]+m[1]+m[4]+m[5];
    };
    const value = key(stamp);
    if (!value) return false;
    const local = t => key(globalThis.HhrClinicalFormatters?.formatDateTimeLabel?.(new Date(t).toISOString()));
    const start = local(at);
    return !!start && value > start && value <= local(now);
  }
  function recent(main,encId) {
    if (!visit?.previous || lastMain !== main || visit.encId !== String(encId)) return [];
    return [...main.querySelectorAll('[data-hhr-evo-stack-note],.hhr-labs-grid')].filter(node => {
      const item = dated.get(node);
      return item?.encId === visit.encId && since(encId,item.instant);
    });
  }
  const OWNER = 'hhrNewsOwner';
  const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  document.documentElement.dataset[OWNER] = token;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const sig = (capture = false) => (controller ? { capture, signal: controller.signal } : capture);
  const owned = () => !disposed && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  const marks = globalThis.HhrFichaMarks.owner('news');
  // The mark follows what is new now: a row that is no longer new, or no longer there, gives it back.
  function draw(elements) {
    marks.begin();
    for (const el of elements) marks.set(el, 'data-hhr-new', '');
    marks.end();
  }
  // The fingerprints of what this visit shows are written once the page settles, when it is left and when another
  // ficha is opened: what was written while you looked at it is not new the next time.
  function remember(current = visit) {
    if (!current?.shown?.size && !current?.hasDated) return;
    clearTimeout(current.timer);
    void ask({ action: 'seen', encId: current.encId, prints: [...current.shown] });
  }
  const dispose = (superseded = false) => {
    if (disposed) return;
    disposed = true;
    controller?.abort();
    if (visit?.timer) clearTimeout(visit.timer);
    if (!superseded) draw([]);
    lastMain = null;
  };
  addEventListener('pagehide', () => { if (!owned()) { dispose(true); return; } remember(); }, sig(false));
  document.addEventListener('visibilitychange', () => {
    if (!owned()) { dispose(true); return; }
    if (document.visibilityState === 'hidden') remember();
  }, sig(false));
  // Pointed at or reached with the keyboard, a mark has been seen.
  const seen = event => {
    if (!visit?.marks.length) return;
    if (!owned()) { dispose(true); return; }
    const mark = event.target.closest?.('[data-hhr-new]');
    if (!mark) return;
    for (const [el, fingerprint] of visit.marks) if (el === mark) visit.viewed.add(fingerprint);
    draw([...visit.marks].filter(([, fingerprint]) => !visit.viewed.has(fingerprint)).map(([el]) => el));
  };
  document.addEventListener('pointerover', seen, sig(true));
  document.addEventListener('focusin', seen, sig(true));

  /** Marks what is new in this visit, and returns it; nothing while the last visit is not known. */
  function read(main, place = location) {
    const encId = globalThis.HhrEloisaMap.episodeOf(place);
    if (visit && visit.encId !== encId) { remember(); visit = null; }
    lastMain = main;
    if (!encId || !main || document.documentElement?.hasAttribute('data-hhr-ficha-loading')) { draw([]); return []; }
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
    const firstDated = !visit.hasDated && !!main.querySelector('[data-hhr-evo-stack-note],.hhr-labs-grid');
    if (firstDated) visit.hasDated = true;
    if (firstDated || visit.shown.size !== before) {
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

  globalThis.HhrFichaNews = Object.freeze({ read, clear, items, print, dispose, register, recent, since, reset: () => { clear(); visit = null; } });
  globalThis.HhrFichaMarks.pass('news', main => read(main), clear);
})();
