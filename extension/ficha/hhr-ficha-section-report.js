/**
 * Notes, for the extension's status window, the Resumen sections Eloísa shows that the catalogue
 * (ficha/hhr-eloisa-sections.js) does not know. A new one means Eloísa changed: the compact view leaves it as
 * Eloísa draws it, and someone should decide what to do with it.
 *
 * Only the element id is kept (`…EntrySection`), with the first and last day it was seen. Never a word of
 * the section, the patient or the episode.
 */
(() => {
  'use strict';
  const KEY = 'hhr-eloisa-unknown-sections-v1';
  const LIMIT = 40;
  const SECTIONS = 'section[id$="Entry"],[id$="EntrySection"],section[id$="EntryForm"]';
  const ID = /^[a-z][A-Za-z]{1,60}Entry(?:Section|Form)?$/;

  /** The ids of the sections in `main` that `catalog` does not name, without repeats. */
  function unknownIds(main, catalog) {
    const known = new Set(catalog.all.map(section => section.id));
    const fresh = new Set();
    for (const section of main.querySelectorAll(SECTIONS)) {
      const {id} = section;
      if (known.has(id) || !ID.test(id) || fresh.has(id)) continue;
      if (section.closest('dialog,[role="dialog"],[hidden],[inert],[aria-hidden="true"],[aria-busy="true"]')) continue;
      if (!section.childNodes.length || section.querySelector('.MuiSkeleton-root,[role="progressbar"]')) continue;
      fresh.add(id);
    }
    return [...fresh];
  }

  // The day in Rapa Nui, as YYYY-MM-DD.
  const todayFmt = new Intl.DateTimeFormat('en-CA', {timeZone:'Pacific/Easter'});
  const today = now => todayFmt.format(new Date(now()));

  function create({storage = globalThis.chrome?.storage?.local, catalog = globalThis.HhrEloisaSections, now = () => Date.now()} = {}) {
    const noted = new Set();
    let writing = Promise.resolve();
    let pending = null, target = null, frame = null;
    const idle = typeof requestIdleCallback === 'function';
    return {
      schedule(main) {
        if (!main || !storage || (pending !== null && target !== main)) {
          if (frame !== null) cancelAnimationFrame(frame);
          if (pending !== null) {
            if (idle) cancelIdleCallback(pending);
            else clearTimeout(pending);
          }
          frame = pending = target = null;
          if (!main || !storage) return;
        }
        target = main;
        if (pending !== null || frame !== null) return;
        const run = () => {
          const current = target;
          target = pending = null;
          if (current?.isConnected) this.note(current);
        };
        frame = requestAnimationFrame(() => {
          frame = null;
          pending = idle ? requestIdleCallback(run, {timeout:1000}) : setTimeout(run, 0);
        });
      },
      /** Called on each refresh of the Resumen; writes only when this page meets an id for the first time. */
      note(main) {
        if (!main || !storage) return writing;
        const fresh = unknownIds(main, catalog).filter(id => !noted.has(id));
        if (!fresh.length) return writing;
        fresh.forEach(id => noted.add(id));
        const day = today(now);
        writing = writing.then(async () => {
          const saved = (await storage.get(KEY))?.[KEY] || {};
          const next = {...saved};
          for (const id of fresh) next[id] = {first: saved[id]?.first || day, last: day};
          const kept = Object.entries(next).sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, LIMIT);
          await storage.set({[KEY]: Object.fromEntries(kept)});
        }).catch(() => {});
        return writing;
      },
    };
  }

  globalThis.HhrFichaSectionReport = Object.freeze({KEY, unknownIds, create});
})();
