// Shared mounting for the visual captures of the ficha: the same synthetic page is decorated
// with the styles and content scripts that a given revision declares in its manifest.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

/** Reads one extension file from a git revision, or from the working tree with WORKTREE. A revision from
 * before the folders of 0.48.243 kept every file in the root of extension/: `ficha/x.css` is `x.css` there. */
export const extensionSource = revision => filename => {
  if (revision === 'WORKTREE') return readFile('extension/' + filename, 'utf8');
  const show = name => execFileSync('git', ['show', revision + ':extension/' + name], {encoding:'utf8', stdio:['ignore', 'pipe', 'ignore']});
  try { return show(filename); } catch (error) {
    if (!filename.includes('/')) throw error;
    return show(fileName(filename));
  }
};

/** The name of a file without its folder. The presentation of the ficha is chosen by name, so that a revision
 * from before the folders (every file in the root) and one after them (ficha/, clinico/) give the same files. */
const fileName = file => file.split('/').pop();

/** The presentation files of the ficha that the revision ships, in manifest order. */
export async function fichaAssets(revision) {
  const source = extensionSource(revision);
  const manifest = JSON.parse(await source('manifest.json'));
  const entry = manifest.content_scripts.find(group =>
    group.js?.some(name => /^(?:hhr-native-ficha-presentation|content-prescription-print)\.js$/.test(fileName(name)))
  );
  const startEntry = manifest.content_scripts.find(group =>
    group.world !== 'MAIN' && group.run_at === 'document_start' &&
    group.matches?.some(match => entry.matches?.includes(match))
  );
  let deferredFichaJs = [];
  let deferredFichaCss = [];
  try {
    const contractCode = await source('contratos/center-bundle-contract.js');
    const sandbox = { URL };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(contractCode, sandbox);
    const bundles = sandbox.HhrCenterBundleContract?.bundles || {};
    for (const key of ['ficha-view', 'ficha-reference', 'ficha-history', 'ficha-care-plan', 'ficha-discharge']) {
      deferredFichaJs.push(...(bundles[key]?.files || []));
      deferredFichaCss.push(...(bundles[key]?.css || []));
    }
  } catch {}
  const allCss = [...new Set([...(startEntry?.css || []), ...(entry.css || []), ...deferredFichaCss])];
  const allJs = [...new Set([...(startEntry?.js || []), ...(entry.js || []), ...deferredFichaJs])];
  const styles = allCss.filter(name => /^(hhr-ficha-|clinical-checklist\.css$)/.test(fileName(name)));
  if (!styles.some(name => fileName(name) === 'clinical-checklist.css')) {
    try {
      await source('clinico/clinical-checklist.css');
      styles.push('clinico/clinical-checklist.css');
    } catch {}
  }
  return {
    source, version:manifest.version,
    styles,
    // Shared utilities, Eloísa map, and observer hub first, in manifest order.
    scripts:allJs.filter(name => {
      const base = fileName(name);
      return !/^hhr-ficha-loading-(?:stage|dom)\.js$/.test(base) && base !== 'hhr-ficha-text-size.js' &&
        /^(shared-text-dom\.js$|eloisa-map\.js$|clinical-formatters\.js$|hhr-dom-observer-hub\.js$|hhr-ficha-|hhr-(history-date-navigation|native-ficha-presentation|eloisa-sections)\.js$|clinical-(assessment-clock|scale-history|braden-notes|checklist-(evolution|note-format|falls|braden(?:-templates)?))\.js$)/
          .test(base);
    }),
  };
}

/**
 * Injects the revision's presentation into a page that already holds a synthetic ficha and
 * starts its three readers. The page then answers two events, as the content script would
 * after a host update or a change of view: `fixture-refresh` and `fixture-theme` (detail: view id).
 * `sans` replaces the family of the views, to measure them with the text of another platform.
 * `notes` gives the reader of evolutions what the worker would answer, by window of days.
 * A promise in `window.fichaNotes` holds a reply until the test releases it.
 */
export async function mountFicha(page, assets, {encounter = '1', theme = 'compact', sans = '', notes = null, beforeMount} = {}) {
  await page.evaluate(mode => {
    try {
      if (mode === 'off') {
        localStorage.setItem('hhr-eloisa-original', '1');
        localStorage.removeItem('hhr-ficha-theme-cache-v1');
      } else {
        localStorage.removeItem('hhr-eloisa-original');
        localStorage.setItem('hhr-ficha-theme-cache-v1', mode);
      }
    } catch {}
  }, theme);
  for (const name of assets.styles) await page.addStyleTag({content:await assets.source(name)});
  if (sans) await page.addStyleTag({content:`html[data-hhr-ficha-theme]{--hhr-ficha-sans:${sans}}`});
  for (const name of assets.scripts) await page.addScriptTag({content:await assets.source(name)});
  if (beforeMount) await page.evaluate(beforeMount);
  await page.evaluate(({encounter, theme, notes}) => {
    const summary = window.HhrNativeFichaPresentation.create();
    const dates = window.HhrHistoryDateNavigation.create();
    // `notes` stands for the worker: what it would answer for each window of days, or an error.
    window.fichaNoteRequests = [];
    window.fichaNoteResponses = [];
    const authors = window.HhrFichaEvolutionAuthors?.create(notes ? {readNotes:async (encId, days = 14) => {
      window.fichaNoteRequests.push([encId, days]);
      const answer = await (window.fichaNotes || notes)[days];
      window.fichaNoteResponses.push([encId, days]);
      return typeof answer === 'string' ? {error:answer} : {ok:true, encId, days, older:{14:60, 60:365}[days] || null, notes:answer || []};
    }} : undefined);
    // The stack of notes under the card reads the same notes, apart from the reader's own reads.
    window.fichaStackRequests = [];
    const stack = notes && window.HhrFichaEvolutionStack?.create({
      currentEpisode: () => encounter,
      readNotes:async (encId, days = 14) => {
        window.fichaStackRequests.push([encId, days]);
        const answer = await notes[days];
        return typeof answer === 'string' ? {error:answer} : {ok:true, encId, days, notes:answer || []};
      },
    });
    window.fichaInstrumentRequests = [];
    window.fichaInstrumentResponses = [];
    window.fichaAppliedInstruments = [];
    let view = theme, instrumentEpisode = encounter;
    const instruments = notes && window.HhrFichaInstruments?.create({
      currentEpisode: () => instrumentEpisode,
      openInstrument: (id, encId) => { window.fichaAppliedInstruments.push([id, encId]); return ''; },
      readNotes: async (encId, days) => {
        window.fichaInstrumentRequests.push([encId, days]);
        const answer = await (window.fichaInstrumentNotes || notes)[days];
        window.fichaInstrumentResponses.push([encId, days]);
        return typeof answer === 'string' ? {error:answer} : {ok:true, encId, days, notes:answer || []};
      },
    });
    const refreshInstruments = () => instruments?.refresh(view === 'off' ? null : instrumentEpisode, document.querySelector('main'));
    const refresh = (mark = null) => {
      refreshInstruments();
      mark?.('instruments');
      const compact = view === 'compact' ? encounter : null;
      let prepared;
      summary.refresh(encounter, view, () => { prepared = stack?.prepareColumns(compact); });
      mark?.('summary');
      dates.refresh(encounter);
      mark?.('dates');
      authors?.refresh(encounter);
      mark?.('authors');
      stack?.refresh(compact, prepared);
      mark?.('evolution');
    };
    window.fichaFixture = {
      refresh, authors, stack, instruments,
      changeEncounter(id, mark) { encounter = instrumentEpisode = id; refresh(mark); },
      openInstruments(next) { instrumentEpisode = next; refreshInstruments(); },
    };
    document.addEventListener('fixture-refresh', () => refresh());
    document.addEventListener('fixture-theme', event => {
      view = event.detail;
      try {
        if (view === 'off') {
          localStorage.setItem('hhr-eloisa-original', '1');
          localStorage.removeItem('hhr-ficha-theme-cache-v1');
        } else {
          localStorage.removeItem('hhr-eloisa-original');
          localStorage.setItem('hhr-ficha-theme-cache-v1', view);
        }
      } catch {}
      refresh();
    });
    refresh();
  }, {encounter, theme, notes});
  await settle(page);
}

/** A wide family present on macOS (Verdana) or on Linux (DejaVu Sans): what a threshold tuned with one system font misses. */
export const wideSans = 'Verdana,"DejaVu Sans",sans-serif';

/** Waits for fonts and for two frames, the time the readers take to measure and repack. */
export const settle = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
});
