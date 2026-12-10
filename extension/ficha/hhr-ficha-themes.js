// A Chrome profile stores just the preset ID. CSS and the existing reader own the layout.
(() => {
  'use strict';
  const key = 'hhr-ficha-theme-v1';
  const choices = new Map([
    ['off', 'Desactivado · Eloísa original'],
    ['compact', 'Modo 1 · Compacto'],
    ['balanced', 'Modo 2 · Equilibrado'],
    ['reading', 'Modo 3 · Lectura'],
  ]);
  const normalize = value => choices.has(value) ? value : 'compact';
  // «Eloísa original» from the ON/OFF switch in the main bar (centro/hhr-operations-bar-runtime.js): the view it leaves is kept here to
  // come back to. The page's own localStorage says it too, for the script that runs in the page before Eloísa
  // (listas/hhr-continuous-worklist-main.js), which cannot read the extension's storage.
  const beforeKey = 'hhr-ficha-theme-before-original-v1';
  const ORIGINAL_FLAG = 'hhr-eloisa-original';
  const THEME_CACHE = 'hhr-ficha-theme-cache-v1';
  const mirror = theme => {
    try {
      if (theme === 'off') {
        globalThis.localStorage?.setItem(ORIGINAL_FLAG, '1');
        globalThis.localStorage?.removeItem(THEME_CACHE);
      } else {
        globalThis.localStorage?.removeItem(ORIGINAL_FLAG);
        globalThis.localStorage?.setItem(THEME_CACHE, theme);
      }
    } catch (_error) { /* A page without storage keeps the lists as they load. */ }
  };
  const readCachedTheme = () => {
    try {
      if (globalThis.localStorage?.getItem(ORIGINAL_FLAG) === '1') return 'off';
      const cached = globalThis.localStorage?.getItem(THEME_CACHE);
      return cached && choices.has(cached) ? cached : 'compact';
    } catch (_error) { return 'compact'; }
  };

  function observe(listener) {
    let revision = 0;
    let active = true;
    const changed = (changes, area) => {
      if (area === 'local' && Object.hasOwn(changes, key)) {
        revision++;
        mirror(normalize(changes[key].newValue));
        listener(normalize(changes[key].newValue));
      }
    };
    const storage = chrome.storage;
    storage.onChanged.addListener(changed);
    const initial = revision;
    storage.local.get(key).then(result => {
      mirror(normalize(result[key]));
      if (active && revision === initial) listener(normalize(result[key]));
    }).catch(() => { if (active && revision === initial) listener('off'); });
    return () => { active = false; storage.onChanged.removeListener(changed); };
  }
  // A reload opens in the saved view: this file also runs before Eloísa draws anything, and names the
  // view on the page so that its first card is already drawn in it. The route is the one of a ficha;
  // the presentation, which starts later, keeps or removes the name from then on.
  // Read when the route is asked, from the map of Eloísa. A copy of this file can run where the map is not loaded
  // (seen in smoke-rayen-extension-runtime, the cause still to find): then the view is not named early, and the
  // presentation names it when it starts, as it always did.
  const ficha = { test: path => Boolean(globalThis.HhrEloisaMap?.isFicha(path)) };
  const page = globalThis.document;
  if (page?.readyState === 'loading' && ficha.test(globalThis.location?.pathname || '')) {
    const root = page.documentElement;
    const early = readCachedTheme();
    if (early !== 'off' && !root.hasAttribute('data-hhr-ficha-theme')) {
      root.setAttribute('data-hhr-ficha-theme', early);
    }
    chrome.storage.local.get(key).then(result => {
      const theme = normalize(result[key]);
      mirror(theme);
      if (!ficha.test(location.pathname)) return;
      if (theme === 'off') root.removeAttribute('data-hhr-ficha-theme');
      else if (root.getAttribute('data-hhr-ficha-theme') !== theme) root.setAttribute('data-hhr-ficha-theme', theme);
    }).catch(() => {});
  }
  const save = async value => {
    const next = normalize(value);
    await chrome.storage.local.set({ [key]: next });
    mirror(next);
  };
  /** On: Eloísa as Rayen draws it, remembering the view it leaves. Off: back to that view (Compacto if none). */
  async function setOriginal(on) {
    const stored = await chrome.storage.local.get([key, beforeKey]);
    const current = normalize(stored[key]);
    if (on) {
      if (current !== 'off') await chrome.storage.local.set({ [beforeKey]: current });
      return save('off');
    }
    const before = normalize(stored[beforeKey]);
    return save(before === 'off' ? 'compact' : before);
  }
  globalThis.HhrFichaThemes = Object.freeze({ choices: () => [...choices], observe, save, setOriginal, cached: readCachedTheme });
})();
