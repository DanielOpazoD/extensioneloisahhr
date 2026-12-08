// Project the scored evolutions next to the native instruments, using the authorized episode history.
(() => {
  'use strict';
  const { select, episodeOf, isNutritionFormTitle } = globalThis.HhrEloisaMap;
  const reader = globalThis.HhrFichaEvolutionReader;
  const DAYS = 14;
  const button = label => Object.assign(document.createElement('button'), { type: 'button', textContent: label });
  const notePreview = card => card?.querySelector(select.evolutionCaption) || card?.querySelector(select.evolutionStandaloneText);
  const unavailable = '[hidden],[aria-hidden="true"],[inert],dialog,[role="dialog"]';
  const omitted = 'data-hhr-instrument-note';
  const empty = 'data-hhr-instrument-empty';
  const emptyMessage = /^no (?:se )?presentan? instrumentos de evaluación registrados(?: para este paciente)?\.?$/i;
  const hasDirectText = node => [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  const decorators = new WeakMap();
  globalThis.HhrFichaMarks.pass('evolution-instruments', main => globalThis.HhrFichaInstruments.markSummary(main));

  // The summary, note stack and dialogs can ask during the same frame or right after sync warm-up.
  // Share pending reads and keep a short memory-only warm slot (10 s) invalidated on reload/episode switch.
  const WARM_NOTES_TTL_MS = 10_000;
  function shareReads(readNotes) {
    const pending = new Map();
    let warmed = null;
    const read = (encounter, days) => {
      const key = encounter + ':' + days;
      if (warmed && warmed.key === key && Date.now() - warmed.at < WARM_NOTES_TTL_MS) {
        return warmed.promise;
      }
      if (!pending.has(key)) {
        const request = Promise.resolve().then(() => readNotes(encounter, days)).finally(() => pending.delete(key));
        pending.set(key, request);
      }
      return pending.get(key);
    };
    read.warm = (encounter, days = DAYS) => {
      if (!encounter || typeof readNotes !== 'function') return;
      const key = encounter + ':' + days;
      if (warmed && warmed.key === key && Date.now() - warmed.at < WARM_NOTES_TTL_MS) return;
      if (pending.has(key)) return;
      const promise = Promise.resolve().then(() => readNotes(encounter, days))
        .then(result => {
          if (!result || result.error || result.ok === false) {
            if (warmed?.promise === promise) warmed = null;
          }
          return result;
        })
        .catch(error => {
          if (warmed?.promise === promise) warmed = null;
          throw error;
        });
      warmed = { key, at: Date.now(), promise };
      void promise.catch(() => {});
    };
    read.invalidate = () => { warmed = null; };
    return read;
  }

  function classifiedPreview(preview, sources) {
    const { rendered, plain, prefix } = reader.previewOf(preview);
    if (sources.has(rendered)) return sources.get(rendered);
    if (sources.has(plain)) return sources.get(plain);
    if (!prefix) return false;
    const candidates = [...sources].filter(([text]) => text.startsWith(prefix));
    return candidates.length > 0 && candidates.every(([, instrument]) => instrument);
  }

  function markNutrition(content, marks) {
    if (!content) return;
    const hidden = new Set();
    for (const title of content.querySelectorAll(select.cardTitle)) {
      if (!isNutritionFormTitle(title)) continue;
      const form = title.closest('.MuiCard-root');
      if (!form || !content.contains(form)) continue;
      const parent = form.parentElement;
      const wrapper = parent.matches('section') && parent.children.length === 1 && !hasDirectText(parent) ? parent : form;
      hidden.add(wrapper);
      marks.set(wrapper, 'data-hhr-instrument-nutrition', '');
    }
    if (hidden.size && !hasDirectText(content) && [...content.children].every(child => hidden.has(child))) marks.set(content, empty, '');
  }

  function create({ readNotes, currentEpisode = () => episodeOf(location),
    openInstrument = (id, encounter) => globalThis.HhrChecklistDialog?.openInstrument(id, encounter) ?? 'La pauta no está disponible.',
  }) {
    const panel = document.createElement('section');
    panel.setAttribute('data-hhr-instrument-scores', '');
    panel.setAttribute('aria-label', 'Valoraciones de las evoluciones');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'No se pudieron leer las valoraciones de las evoluciones.';
    const retry = button('Reintentar');
    const table = reader.scoresTable({ instruments: true });
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    feedback.hidden = true;
    panel.append(table, feedback, status, retry);
    const modal = reader.create({ readNotes, showingScores: true });
    const marks = globalThis.HhrFichaMarks.owner('evolution-instruments');
    let main = null, card = null, episode = null, key = null, turn = 0;
    let rows = [], sources = new Map(), failure = false, painted = null, paintedDay = '';

    const isCurrent = () => panel.isConnected && String(currentEpisode()) === String(episode);
    const openScore = (score, _index, from) => {
      if (isCurrent()) modal.open(episode, from, score);
    };
    const applyInstrument = templateId => {
      if (!isCurrent()) return;
      const message = openInstrument(templateId, episode);
      feedback.textContent = message;
      feedback.toggleAttribute('hidden', !message);
    };

    function markSummary() {
      marks.begin();
      const content = card?.isConnected ? card.querySelector(':scope > .MuiCardContent-root') : null;
      markNutrition(content, marks);
      if (card?.isConnected && (rows.length || failure)) marks.set(card, 'data-hhr-instrument-card', '');
      if (card?.isConnected && rows.length) {
        const message = content?.querySelector(':scope > p:only-child');
        if (message && !message.childElementCount && emptyMessage.test(message.textContent.trim())) marks.set(content, empty, '');

        const evolution = main.querySelector(select.evolutionCard);
        const preview = notePreview(evolution);
        if (preview && classifiedPreview(preview, sources)) {
          const body = preview.closest('.MuiCardContent-root');
          const editing = 'form,input,textarea,[contenteditable],[role="textbox"]';
          if (!body.querySelector(editing)) {
            marks.set(evolution, 'data-hhr-instrument-current', '');
            marks.set(body, omitted, '');
            marks.set(evolution.querySelector(select.cardByline), omitted, '');
          }
        }
      }
      marks.end();
    }

    function paint() {
      markSummary();
      if (!(rows.length || failure)) { panel.remove(); return; }
      const today = reader.hospitalDay();
      if (rows !== painted || today !== paintedDay) {
        painted = rows; paintedDay = today;
        table.tBodies[0].replaceChildren(...rows.map((score, index) => reader.scoreRow(score, index, openScore, today, applyInstrument)));
        table.toggleAttribute('hidden', !rows.length);
      }
      status.toggleAttribute('hidden', !failure);
      retry.toggleAttribute('hidden', !failure);
      if (panel.previousElementSibling !== card) card.after(panel);
    }

    async function load(signature) {
      key = signature;
      const request = ++turn, target = episode;
      let answer;
      try { answer = await readNotes(target, DAYS); } catch { answer = null; }
      if (request !== turn || String(currentEpisode()) !== String(target) || !card?.isConnected) return;
      failure = !answer?.ok || String(answer.encId) !== String(target) || !Array.isArray(answer.notes);
      if (!failure) {
        ({ scores: rows } = reader.partition(answer.notes));
        const scored = new Set(rows.map(row => row.note));
        sources = new Map(answer.notes.map(note => [reader.comparable(note.note), scored.has(note)]));
      }
      paint();
    }

    function detach() {
      turn++;
      if (main) decorators.delete(main);
      main = card = key = null;
      panel.remove();
      feedback.textContent = '';
      feedback.hidden = true;
      marks.clear();
      modal.close();
    }

    function refresh(encounter, page) {
      if (episode !== encounter) {
        detach();
        episode = encounter;
        rows = []; sources = new Map(); failure = false;
        painted = null;
        table.tBodies[0].replaceChildren();
      }
      const next = encounter && page?.querySelector(select.evaluationInstruments);
      if (!next || next.closest(unavailable)) { if (card) detach(); return; }
      if (next !== card || page !== main) {
        detach();
        main = page; card = next;
        decorators.set(main, markSummary);
      }
      const evolution = main.querySelector(select.evolutionCard);
      const signature = JSON.stringify([
        evolution?.querySelector(select.cardByline)?.textContent,
        notePreview(evolution)?.innerHTML,
      ]);
      if (signature !== key) void load(signature);
      paint();
    }

    const reload = () => {
      if (card?.isConnected && String(currentEpisode()) === String(episode)) void load(key);
    };
    retry.addEventListener('click', reload);
    return { refresh, reload, clear: () => refresh(null, null) };
  }

  function createPresentation(readNotes) {
    const { SIGNATURE_RESULT } = globalThis.HhrEloisaMap;
    const shared = shareReads(readNotes);
    const authors = globalThis.HhrFichaEvolutionAuthors.create({ readNotes: shared });
    const stack = globalThis.HhrFichaEvolutionStack.create({ readNotes: shared });
    const instruments = create({ readNotes: shared });
    let lastEpisode = null;
    const onVisible = () => { if (!document.hidden) { shared.invalidate(); instruments.reload(); } };
    const onSignature = event => {
      if (event.source !== window || event.origin !== location.origin) return;
      const data = event.data;
      if (data?.type !== SIGNATURE_RESULT || data.operation !== 'sign' || data.accepted !== true) return;
      shared.invalidate();
      instruments.reload();
      if (lastEpisode && String(data.episode) === String(lastEpisode)) stack.reload?.(lastEpisode);
    };
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', onVisible);
    window.addEventListener('message', onSignature);
    document.addEventListener('visibilitychange', onVisible);
    return {
      warm(encounter) {
        if (!encounter) return;
        if (lastEpisode && lastEpisode !== encounter) shared.invalidate();
        lastEpisode = encounter;
        shared.warm(encounter, DAYS);
      },
      refresh(encounter, theme, main) {
        if (encounter !== lastEpisode) {
          if (lastEpisode) shared.invalidate();
          lastEpisode = encounter;
        }
        instruments.refresh(theme && theme !== 'off' ? encounter : null, main);
        const compact = theme === 'compact' ? encounter : null;
        authors.refresh(compact);
        stack.refresh(compact);
      },
      dispose(superseded) {
        window.removeEventListener('focus', onVisible);
        window.removeEventListener('pageshow', onVisible);
        window.removeEventListener('message', onSignature);
        document.removeEventListener('visibilitychange', onVisible);
        shared.invalidate();
        instruments.clear();
        stack.clear();
        authors.dispose(superseded);
      },
    };
  }

  globalThis.HhrFichaInstruments = Object.freeze({ create, createPresentation, markSummary: main => decorators.get(main)?.() });
})();
