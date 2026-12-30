// How many hours a page of Plan de tratamiento asks for (hhr-plan-page-size-main.js reads it from the page).
// «Automática» fits the window: each hour is 5 rem and the indication keeps about 27 rem, from 7 to 14 hours.
// The owner may fix it between 7 and 14 in Ajustes (27-11-2026). The choice is stored in this profile.
(() => {
  'use strict';
  const key = 'hhr-plan-hours-v1';
  const choices = Object.freeze(['auto', 7, 8, 9, 10, 11, 12, 13, 14]);
  const normalize = value => choices.includes(value) ? value : 'auto';
  /** The hours that fit a window of `width` CSS pixels. */
  // An hour is 60 px since it reads «20:00» (it was 80 px for «08:00 p. m.»).
  const fit = width => Math.max(7, Math.min(14, Math.floor((Number(width) - 440) / 60) || 7));
  const hoursFor = (choice, width) => choice === 'auto' ? fit(width) : choice;

  const OWNER = 'hhrPlanHoursOwner';
  const token = Math.random().toString(36).slice(2);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const rootEl = globalThis.document?.documentElement;
  if (rootEl) rootEl.dataset[OWNER] = token;
  const owned = () => (!rootEl || rootEl.dataset[OWNER] === token) &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));

  let choice = 'auto';
  const apply = () => {
    const root = globalThis.document?.documentElement;
    if (!root) return;
    const hours = String(hoursFor(choice, globalThis.innerWidth));
    if (root.dataset.hhrPlanHours !== hours) root.dataset.hhrPlanHours = hours;
  };

  const themeKey = 'hhr-ficha-theme-v1';
  const storage = globalThis.chrome?.storage;
  let originalOff = false;
  try { originalOff = globalThis.localStorage?.getItem('hhr-eloisa-original') === '1'; } catch { originalOff = false; }
  let resizeBound = false;
  const clearMark = () => { delete globalThis.document?.documentElement?.dataset?.hhrPlanHours; };
  const bindResize = () => {
    if (resizeBound) return;
    resizeBound = true;
    globalThis.addEventListener?.('resize', onResize);
  };
  const unbindResize = () => {
    if (!resizeBound) return;
    resizeBound = false;
    globalThis.removeEventListener?.('resize', onResize);
  };
  const cleanup = () => {
    try { storage?.onChanged?.removeListener?.(onStorage); } catch { /* invalidated context */ }
    unbindResize();
  };
  const onStorage = (changes, area) => {
    if (!owned()) { cleanup(); return; }
    if (area !== 'local') return;
    if (Object.hasOwn(changes, themeKey)) {
      originalOff = changes[themeKey].newValue === 'off';
      if (originalOff) { unbindResize(); clearMark(); return; }
      bindResize();
      apply();
    }
    if (Object.hasOwn(changes, key)) { choice = normalize(changes[key].newValue); if (!originalOff) apply(); }
  };
  const onResize = () => {
    if (!owned()) { cleanup(); return; }
    if (!originalOff && choice === 'auto') apply();
  };
  if (!originalOff && storage?.local && /^\/dashboard\//.test(globalThis.location?.pathname || '')) {
    Promise.resolve().then(() => storage.local.get(key)).then(stored => {
      if (owned() && !originalOff) { choice = normalize(stored[key]); apply(); }
    }).catch(() => { if (!originalOff) apply(); });
    storage.onChanged?.addListener(onStorage);
    bindResize();
    apply();
  }

  globalThis.HhrPlanHours = Object.freeze({
    key, choices, fit, hoursFor,
    load: async () => normalize((await storage.local.get(key))[key]),
    save: async value => storage.local.set({ [key]: normalize(value) }),
  });
})();
