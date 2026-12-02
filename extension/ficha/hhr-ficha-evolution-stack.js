/** One reading format for the current evolution and the earlier evolutions on the compact summary. */
(() => {
  'use strict';
  const { select, episodeOf, isNursingFicha } = globalThis.HhrEloisaMap;
  const reader = globalThis.HhrFichaEvolutionReader;
  const DAYS = 14, MOST = 8;
  const MEDICAL = /^m[eé]dic/i, NURSING = /enfermer/i;
  const roleWord = role => MEDICAL.test(role) ? 'Médico' : NURSING.test(role) ? 'Enfermería' : String(role || '').replace(/\([oa]\)/gi, '').trim();
  const plain = globalThis.HhrSharedUtils.plain;

  /** Keep the current note first, then the latest from the other profession and the earlier notes. */
  function choose(notes, { nursing, primary = null }) {
    const other = nursing ? MEDICAL : NURSING;
    const rest = notes.filter(note => note !== primary);
    const first = rest.find(note => other.test(note.role));
    const earlier = first ? [first, ...rest.filter(note => note !== first)] : rest;
    return [...(primary ? [primary] : []), ...earlier.slice(0, MOST)];
  }

  function shownOf(byline) {
    const label = byline?.getAttribute('data-hhr-update-label') || '';
    const [day, time, ...names] = label.split(' · ');
    return names.length && /^\d{1,2}:\d{2}$/.test(time) ? { day, time:time.padStart(5, '0'), author:names.join(' · ') } : null;
  }

  function currentNote(preview, byline, notes) {
    if (!preview) return null;
    const { rendered, plain: literal, prefix } = reader.previewOf(preview);
    const full = notes.filter(note => note.comparable === rendered || note.comparable === literal);
    const cut = preview.parentElement.querySelector('[data-hhr-note-disclosure="more"]');
    const candidates = full.length || !cut || !prefix ? full : notes.filter(note => note.comparable.startsWith(prefix));
    // Eloísa can reuse the same wording in separate notes. Use its visible signature when available.
    const shown = shownOf(byline);
    const matches = shown ? candidates.filter(note => note.time === shown.time && plain(note.author) === plain(shown.author) &&
      (note.day === shown.day || reader.dayLabels().get(note.day)?.toLowerCase() === shown.day)) : candidates;
    return matches.length === 1 ? matches[0] : null;
  }

  function noteRow(note) {
    const item = document.createElement('article');
    item.setAttribute('data-hhr-evo-stack-note', MEDICAL.test(note.role) ? 'medical' : NURSING.test(note.role) ? 'nursing' : 'other');
    const head = document.createElement('header');
    const role = document.createElement('strong');
    role.textContent = roleWord(note.role);
    const when = document.createElement('span');
    when.textContent = [note.time, note.author].filter(Boolean).join(' · ');
    if (note.day) when.title = note.day + ' ' + note.time;
    head.append(role, when);
    const text = document.createElement('p');
    text.textContent = note.text;
    item.append(head, text);
    return item;
  }

  function create({ readNotes, currentEpisode = () => episodeOf(location) } = {}) {
    const stack = document.createElement('section');
    stack.setAttribute('data-hhr-evo-stack', '');
    stack.setAttribute('aria-label', 'Evoluciones del resumen');
    stack.tabIndex = 0;
    const marks = globalThis.HhrFichaMarks.owner('evolution-stack');
    const desktop = globalThis.matchMedia?.('(min-width:1100px)');
    let episode = null, key = '', request = 0, notes = null, drawn = [], drawnDay = '';

    let stopDayWatch = null;
    const updateDay = () => {
      if (episode && stack.isConnected && drawnDay !== reader.hospitalDay()) refresh(episode);
    };

    function detach() {
      stopDayWatch?.();
      stopDayWatch = null;
      window.removeEventListener('focus', updateDay);
      stack.remove();
      marks.clear();
      drawn = [];
    }

    function clear() {
      detach();
      request++;
      episode = null; key = ''; notes = null;
    }

    async function read(encounter) {
      const turn = ++request;
      let answer;
      try { answer = await readNotes(encounter, DAYS); } catch { answer = null; }
      if (turn !== request || encounter !== episode || String(currentEpisode()) !== String(encounter)) return;
      if (answer?.ok && String(answer.encId) === String(encounter) && Array.isArray(answer.notes)) {
        notes = reader.partition(answer.notes).evolutions.filter(note => !note.crossedOut && note.text).map(note => (
          { ...note, comparable: reader.comparable(note.note) }
        ));
      }
      refresh(encounter);
    }

    function refresh(encounter) {
      if (encounter !== episode) { clear(); episode = encounter; }
      const summary = encounter && desktop?.matches !== false && typeof readNotes === 'function' ? document.querySelector(select.evolutionCard) : null;
      const content = summary?.querySelector(':scope > .MuiCardContent-root');
      if (!content || !summary.closest('[data-hhr-round="note"]')) { detach(); return; }
      const caption = summary.querySelector(select.evolutionCaption);
      const preview = caption || summary.querySelector(select.evolutionStandaloneText);
      const byline = summary.querySelector(select.cardByline);
      const wanted = JSON.stringify([byline?.textContent, preview?.innerHTML]);
      if (wanted !== key) { key = wanted; void read(encounter); }
      if (!notes?.length) { detach(); return; }

      const editing = content.querySelector('form,input,textarea,[contenteditable],[role="textbox"]');
      const primary = editing || summary.hasAttribute('data-hhr-instrument-current') ? null : currentNote(preview, byline, notes);
      const chosen = choose(notes, { nursing: isNursingFicha(location), primary });
      const today = reader.hospitalDay();
      if (drawnDay !== today || chosen.length !== drawn.length || chosen.some((note, index) => note !== drawn[index])) {
        stack.replaceChildren(...reader.datedRows(chosen, noteRow, today));
        drawnDay = today;
        drawn = chosen;
      }
      if (stack.previousElementSibling !== content) content.after(stack);
      if (!stopDayWatch) {
        stopDayWatch = globalThis.HhrDomObserverHub?.watchDayChange
          ? globalThis.HhrDomObserverHub.watchDayChange(updateDay)
          : (() => {
            const id = setInterval(() => { if (!document.hidden) updateDay(); }, 60_000);
            return () => clearInterval(id);
          })();
        window.addEventListener('focus', updateDay);
      }

      marks.begin();
      marks.set(summary, 'data-hhr-evo-stacked', '');
      if (primary) {
        const duplicate = 'data-hhr-evo-duplicate';
        marks.set(content, 'data-hhr-evo-current-content', '');
        marks.set(caption ? caption.parentElement : preview, duplicate, '');
        marks.set(byline, duplicate, '');
        const label = content.querySelector(':scope > p.MuiTypography-root:first-child');
        if (label !== preview && /^evoluci[oó]n:?$/i.test(label?.textContent.trim() || '')) marks.set(label, duplicate, '');
      }
      marks.end();
    }

    return { refresh, clear };
  }

  globalThis.HhrFichaEvolutionStack = Object.freeze({ create, choose });
})();
