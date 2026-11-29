/**
 * Ejecución de cuidados read by hour. Eloísa lists one block per day and hour, each a card with a table of
 * patients, in a single long column (230 rows in the page read on 28-11-2026). This view lays the blocks out as
 * a grid of cards, says how many patients each hour has, marks the hour of now and the ones already past, and
 * offers «Ir a ahora». Every node stays Eloísa's: the view only marks them, and its own button floats outside
 * Eloísa's tree. Checkboxes and buttons keep doing what Eloísa does.
 *
 * Works on the menu page (/dashboard/care-plan-execute) and on the tab of the nursing ficha
 * (main[data-hhr-ficha-view="care-execution"]), with the compact theme only.
 */
(() => {
  'use strict';
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
    'noviembre', 'diciembre'];
  const NOW_MINUTES = 30;
  const ROUTE = /^\/dashboard\/care-plan-execute\/?$/;
  const plain = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

  /** «Mié, 28 de noviembre» and «14:00» → the Date of that hour, in the year nearest to `now`; otherwise null. */
  function slotDate(dayText, timeText, now) {
    const day = plain(dayText).match(/(\d{1,2})\s+de\s+([a-z]+)/), time = String(timeText || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    const month = day ? MONTHS.indexOf(day[2]) : -1;
    if (!day || !time || month < 0) return null;
    const at = year => new Date(year, month, Number(day[1]), Number(time[1]), Number(time[2]));
    const year = now.getFullYear();
    return [at(year - 1), at(year), at(year + 1)].sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
  }

  /** The blocks of the page: for each, its node, its Date, its hour text and how many patients it lists. */
  function readSlots(main) {
    const tables = [...main.querySelectorAll('table')].filter(table =>
      [...table.querySelectorAll('thead th')].some(th => plain(th.textContent) === 'paciente'));
    return tables.map(table => {
      const card = table.closest('.MuiPaper-root');
      const block = card?.parentElement;
      const day = block?.querySelector(':scope > p');
      const time = card?.querySelector(':scope > .MuiStack-root > p');
      if (!block || !day || !time) return null;
      return {block, card, time, dayText: day.textContent, timeText: time.textContent.trim(),
        count: table.querySelectorAll(':scope > tbody > tr').length};
    }).filter(Boolean);
  }

  /** past, now (within half an hour), next (the first after now when no hour is now) or later. */
  function states(slots, now) {
    const minutes = slot => slot.date ? (slot.date - now) / 60000 : null;
    const current = slots.filter(slot => slot.date && Math.abs(minutes(slot)) <= NOW_MINUTES);
    const next = current.length ? null : slots.filter(slot => slot.date && minutes(slot) > NOW_MINUTES)
      .sort((a, b) => a.date - b.date)[0];
    return slots.map(slot => !slot.date ? 'unknown' : current.includes(slot) ? 'now' : slot === next ? 'next' :
      minutes(slot) < -NOW_MINUTES ? 'past' : 'later');
  }

  const patients = count => count === 1 ? '1 paciente' : `${count} pacientes`;

  function create({documentRef = document, now = () => new Date(), setTimer = (callback, ms) => setInterval(callback, ms),
    clearTimer = id => clearInterval(id)} = {}) {
    let main = null, list = null, jump = null, timer = null, lastArgs = null;
    const marked = new Set();
    const mark = (element, name, value) => {
      if (element.getAttribute(name) !== value) element.setAttribute(name, value);
      marked.add(element);
    };
    const clearMarks = () => {
      for (const element of marked) {
        for (const name of [...element.attributes].map(attribute => attribute.name)) {
          if (name.startsWith('data-hhr-care-')) element.removeAttribute(name);
        }
      }
      marked.clear();
    };
    const releaseView = () => {
      if (main?.hasAttribute('data-hhr-care-owns-view')) {
        main.removeAttribute('data-hhr-ficha-view');
        main.removeAttribute('data-hhr-care-owns-view');
        documentRef.documentElement.removeAttribute('data-hhr-care-owns-view');
      }
    };
    const seen = () => { if (lastArgs && !documentRef.hidden) refresh(...lastArgs); };
    const clear = () => {
      documentRef.removeEventListener('visibilitychange', seen);
      releaseView();
      clearMarks();
      jump?.remove(); jump = null;
      if (timer !== null) { clearTimer(timer); timer = null; }
      main = null; list = null;
    };

    function ensureJump(target, label) {
      if (!target) { jump?.remove(); jump = null; return; }
      if (!jump) {
        // One «Ir a ahora»: a button an older copy of the extension left goes.
        documentRef.querySelectorAll('[data-hhr-care-jump]').forEach(node => node.remove());
        jump = documentRef.createElement('button');
        jump.type = 'button';
        jump.setAttribute('data-hhr-care-jump', '');
        jump.addEventListener('click', () => {
          const slot = list?.querySelector('[data-hhr-care-slot="now"],[data-hhr-care-slot="next"]');
          // Only scrolls: the focus stays here, so no key lands on a checkbox or button of Eloísa by surprise.
          slot?.scrollIntoView({block: 'start', behavior: 'smooth'});
        });
        documentRef.body.append(jump);
      }
      if (jump.textContent !== label) jump.textContent = label;
    }

    /** `page` is the page's main; `pathname` its route; `compact` whether the compact theme is on. */
    function refresh(page, {pathname = '', compact = false} = {}) {
      lastArgs = [page, {pathname, compact}];
      const onRoute = ROUTE.test(pathname);
      const inFicha = page?.getAttribute('data-hhr-ficha-view') === 'care-execution' && !page.hasAttribute('data-hhr-care-owns-view');
      if (!compact || !page || !(onRoute || inFicha)) { clear(); return; }
      if (main && main !== page) clear();
      main = page;
      if (onRoute && !page.hasAttribute('data-hhr-ficha-view')) {
        page.setAttribute('data-hhr-ficha-view', 'care-execution');
        page.setAttribute('data-hhr-care-owns-view', '');
        // Said on the root as well, which the sheets ask instead of looking through the page for main.
        documentRef.documentElement.setAttribute('data-hhr-care-owns-view', '');
      }
      const slots = readSlots(page);
      if (!slots.length) { clearMarks(); ensureJump(null); return; }
      const at = now();
      slots.forEach(slot => { slot.date = slotDate(slot.dayText, slot.timeText, at); });
      const nextList = slots[0].block.parentElement;
      if (list && list !== nextList) clearMarks();
      list = nextList;
      mark(list, 'data-hhr-care-slots', String(slots.length));
      const names = states(slots, at);
      slots.forEach((slot, index) => {
        mark(slot.block, 'data-hhr-care-slot', names[index]);
        mark(slot.time, 'data-hhr-care-count', patients(slot.count));
      });
      const target = slots.find((slot, index) => names[index] === 'now') || slots.find((slot, index) => names[index] === 'next');
      ensureJump(target, target ? `Ir a ${names[slots.indexOf(target)] === 'now' ? 'ahora' : 'la próxima'} · ${target.timeText}` : '');
      // The hour of now moves on; a hidden tab catches up when it is seen again.
      if (timer === null) {
        timer = setTimer(() => { if (lastArgs && !documentRef.hidden) refresh(...lastArgs); }, 60000);
        documentRef.addEventListener('visibilitychange', seen);
      }
    }

    return {refresh, clear};
  }

  globalThis.HhrCareExecution = Object.freeze({slotDate, readSlots, states, create});
})();
