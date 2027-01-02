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
  const emptyVitalsMessage = /^no (?:se )?presentan? signos vitales registrados(?: para este paciente)?\.?$/i;
  const hasDirectText = node => [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  const decorators = new WeakMap();
  const vitalsDecorators = new WeakMap();
  globalThis.HhrFichaMarks.pass('evolution-instruments', main => {
    globalThis.HhrFichaInstruments.markSummary(main);
    vitalsDecorators.get(main)?.();
  });

  // The summary, note stack and dialogs can ask during the same frame or right after sync warm-up.
  // Share pending reads and keep a short memory-only warm slot (10 s) invalidated on reload/episode switch.
  const WARM_NOTES_TTL_MS = 10_000;
  function shareReads(readNotes) {
    const pending = new Map();
    const pendingFallback = new Map();
    let warmed = null;
    const callRead = async (encounter, days, slot, opts = null) => {
      let timer;
      try {
        const answer = opts ? readNotes(encounter, days, opts)
          : (days === DAYS ? readNotes(encounter, days, { includeVitals:true }) : readNotes(encounter, days));
        return await Promise.race([answer, new Promise(resolve => {
          slot.cancel = () => resolve({error:'Consulta sustituida.'});
          timer = setTimeout(() => resolve({error:'Eloísa tardó en responder. Vuelve a consultar el historial.'}), 30_000);
        })]);
      } finally { clearTimeout(timer); }
    };
    const read = (encounter, days) => {
      const key = encounter + ':' + days;
      const age = warmed ? Date.now() - warmed.at : -1;
      if (warmed?.key === key && age >= 0 && age < WARM_NOTES_TTL_MS) {
        return warmed.promise;
      }
      if (!pending.has(key)) {
        const at = Date.now();
        const slot = {};
        slot.promise = Promise.resolve().then(() => {
          if (pending.get(key) !== slot) return {error:'Consulta sustituida.'};
          return callRead(encounter, days, slot);
        }).then(result => {
          if (pending.get(key) !== slot) return {error:'Consulta sustituida.'};
          if (result?.ok && result.encId != null && String(result.encId) !== String(encounter)) {
            return {error:'El historial recibido no corresponde a la ficha abierta.'};
          }
          // A normal open and a preload share one slot. Never extend its original deadline.
          if (days === DAYS && result?.ok && !result.error &&
              String(result.encId) === String(encounter) && Array.isArray(result.notes)) {
            warmed = {key, at, promise:slot.promise};
          }
          return result;
        }).finally(() => {
          if (pending.get(key) === slot) pending.delete(key);
        });
        pending.set(key, slot);
      }
      return pending.get(key).promise;
    };
    read.warm = (encounter, days = DAYS) => {
      if (!encounter || typeof readNotes !== 'function') return;
      void read(encounter, days).catch(() => {});
    };
    read.readVitalFallback = encounter => {
      const key = String(encounter);
      if (!pendingFallback.has(key)) {
        const slot = {};
        slot.promise = Promise.resolve().then(() => {
          if (pendingFallback.get(key) !== slot) return {error:'Consulta sustituida.'};
          return callRead(encounter, DAYS, slot, { vitalFallback:true });
        }).finally(() => {
          if (pendingFallback.get(key) === slot) pendingFallback.delete(key);
        });
        pendingFallback.set(key, slot);
      }
      return pendingFallback.get(key).promise;
    };
    read.invalidate = (signedEpisode, keepPending = false) => {
      warmed = null;
      if (!signedEpisode && keepPending) return;
      for (const [key,slot] of pending) {
        if (signedEpisode && !key.startsWith(signedEpisode + ':')) continue;
        pending.delete(key);
        slot.cancel?.();
      }
      for (const [key,slot] of pendingFallback) {
        if (signedEpisode && key !== String(signedEpisode)) continue;
        pendingFallback.delete(key);
        slot.cancel?.();
      }
    };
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

  function nursingScales(rows, today, apply, open, failure) {
    const tools = document.createElement('div');
    tools.className = 'hhr-nursing-scales';
    const title = document.createElement('strong');
    title.textContent = 'Escalas';
    tools.append(title);
    for (const [id, name] of [['braden', 'Braden'], ['falls', 'Caídas']]) {
      const action = button(name);
      action.setAttribute('aria-label', 'Aplicar escala de ' + name);
      action.setAttribute('aria-haspopup', 'dialog');
      action.addEventListener('click', () => apply(id));
      tools.append(action);
    }
    if (failure) return tools;
    const groups = new Set(rows.map(row => row.templateId));
    for (const id of groups) {
      const series = globalThis.HhrScaleHistory.current(rows, id, today);
      const last = series[0];
      if (!last) continue;
      const trend = document.createElement('details');
      const summary = document.createElement('summary');
      const date = last.nextDate.split('-').reverse().slice(0, 2).join('/');
      const due = last.nextDate === today ? 'Reevaluar hoy' : (last.nextDate < today ? 'Reevaluar · ' : 'Próxima · ') + date;
      summary.textContent = last.scale + ' · ' + last.points + '/' + last.maximum + ' · ' + due;
      summary.title = 'Próxima evaluación · ' + last.nextDate.split('-').reverse().join('-');
      trend.append(summary);
      const plot = document.createElement('div');
      plot.className = 'hhr-scale-plot';
      for (const score of series.reverse()) {
        const day = score.valuation.date.split('-').reverse().join('-');
        const point = button(String(score.points));
        const caption = document.createElement('span');
        caption.textContent = day.slice(0, 5);
        point.append(caption);
        point.style.setProperty('--level', (100 * score.points / score.maximum) + '%');
        point.title = score.scale + ' · ' + day + ' · ' + score.points + '/' + score.maximum + ' · ' + score.risk;
        point.setAttribute('aria-label', 'Ver evolución · ' + point.title);
        point.addEventListener('click', () => open(score, rows.indexOf(score), point));
        plot.append(point);
      }
      trend.append(plot);
      tools.append(trend);
    }
    return tools;
  }

  function create({ readNotes, currentEpisode = () => episodeOf(location),
    openInstrument = (id, encounter) => globalThis.HhrChecklistDialog?.openInstrument(id, encounter) ?? 'La escala no está disponible.',
  }) {
    const panel = document.createElement('section');
    let actions, jumped = false;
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
    let modal;
    const marks = globalThis.HhrFichaMarks.owner('evolution-instruments');
    let main = null, card = null, episode = null, key = null, turn = 0;
    let rows = [], sources = new Map(), failure = false, painted = null, paintedDay = '';

    const isCurrent = () => panel.isConnected && String(currentEpisode()) === String(episode);
    const openScore = (score, _index, from) => {
      if (!isCurrent()) return;
      modal ??= reader.create({ readNotes, showingScores: true });
      modal.open(episode, from, score);
    };
    const applyInstrument = templateId => {
      if (!isCurrent()) return;
      const message = openInstrument(templateId, episode);
      feedback.textContent = message;
      feedback.toggleAttribute('hidden', !message);
      if (message && globalThis.HhrChecklistDialog?.enabled === false) {
        const enable = button('Activar escalas');
        enable.addEventListener('click', async event => {
          if (!event.isTrusted || !isCurrent() || !enable.isConnected) return;
          enable.disabled = true;
          try {
            await chrome.storage.local.set({ 'hhr-clinical-checklists-enabled':true });
            if (enable.isConnected) feedback.textContent = 'Selecciona la escala.';
          } catch { enable.disabled = false; }
        });
        feedback.append(' ', enable);
      }
    };

    function markSummary() {
      marks.begin();
      const content = card?.isConnected ? card.querySelector(':scope > .MuiCardContent-root') : null;
      markNutrition(content, marks);
      if (card?.isConnected && (rows.length || failure || globalThis.HhrEloisaMap.isNursingFicha(location))) marks.set(card, 'data-hhr-instrument-card', '');
      if (card?.isConnected && rows.length) {
        const message = content?.querySelector(':scope > p:only-child');
        if (message && !message.childElementCount && emptyMessage.test(message.textContent.trim())) marks.set(content, empty, '');

        const evolution = globalThis.HhrEloisaMap.evolutionCardOf(main);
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

    function paint(loaded = false) {
      markSummary();
      const nursing = globalThis.HhrEloisaMap.isNursingFicha(location);
      if (!(rows.length || failure || nursing)) { panel.remove(); return; }
      const today = reader.hospitalDay();
      if (rows !== painted || today !== paintedDay || Boolean(actions) !== nursing || status.hidden === failure) {
        actions?.remove();
        actions = nursing ? nursingScales(rows, today, applyInstrument, openScore, failure) : null;
        if (actions) panel.prepend(actions);
        painted = rows; paintedDay = today;
        table.tBodies[0].replaceChildren(...rows.map((score, index) => reader.scoreRow(score, index, openScore, today, applyInstrument)));
        table.toggleAttribute('hidden', !rows.length);
      }
      status.toggleAttribute('hidden', !failure);
      retry.toggleAttribute('hidden', !failure);
      if (panel.previousElementSibling !== card) card.after(panel);
      if (loaded && actions && !jumped && location.hash === '#hhr-escalas' && isCurrent()) {
        jumped = true;
        actions.scrollIntoView({ block:'center' });
        actions.querySelector('button').focus({ preventScroll:true });
      }
    }

    async function load(signature) {
      key = signature;
      const request = ++turn, target = episode;
      let answer;
      try { answer = await readNotes(target, DAYS); } catch { answer = null; }
      if (request !== turn || String(currentEpisode()) !== String(target) || !card?.isConnected) return;
      failure = !answer?.ok || String(answer.encId) !== String(target) || !Array.isArray(answer.notes);
      if (!failure) {
        sources = new Map();
        ({ scores: rows } = reader.partition(answer.notes, sources));
      }
      paint(true);
    }

    function detach() {
      turn++;
      if (main) decorators.delete(main);
      main = card = key = null;
      panel.remove();
      feedback.textContent = '';
      feedback.hidden = true;
      marks.clear();
      modal?.close();
    }

    function refresh(encounter, page) {
      if (episode !== encounter) {
        detach();
        episode = encounter;
        rows = []; sources = new Map(); failure = false;
        jumped = false;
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
      const evolution = globalThis.HhrEloisaMap.evolutionCardOf(main);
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

  function relativeAge(instant, now = Date.now()) {
    if (!Number.isFinite(instant)) return '';
    const diffMin = Math.max(0, Math.round((now - instant) / 60_000));
    if (diffMin < 2) return 'ahora';
    if (diffMin < 60) return `hace ${diffMin} min`;
    const hours = Math.round(diffMin / 60);
    if (hours < 24) return `hace ${hours} h`;
    const days = Math.round(hours / 24);
    return `hace ${days} d`;
  }

  // Rescue latest vital signs into an empty native #vitalSignEntryForm / #vitalSignsEntry card (DEC-136).
  // Automatically defers whenever Eloísa populates its own native vital signs.
  function createVitalsRescue({ readNotes, currentEpisode = () => episodeOf(location) } = {}) {
    const panel = document.createElement('section');
    panel.setAttribute('data-hhr-vitals-rescued', '');
    panel.setAttribute('aria-label', 'Signos vitales rescatados desde Historial');
    const grid = document.createElement('div');
    grid.setAttribute('data-hhr-reading', 'vital-grid');
    const meta = document.createElement('p');
    meta.setAttribute('data-hhr-vitals-rescue-meta', '');
    meta.setAttribute('role', 'alert');
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'hhr-score-apply';
    retryBtn.setAttribute('data-hhr-vitals-rescue-retry', '');
    retryBtn.textContent = 'Reintentar';
    retryBtn.hidden = true;
    retryBtn.addEventListener('click', () => {
      if (retryBtn.disabled || !card?.isConnected || !loadFailed || String(currentEpisode()) !== String(episode)) return;
      readNotes.invalidate?.(episode);
      void load(episode);
    });
    panel.append(grid, retryBtn);
    const marks = globalThis.HhrFichaMarks.owner('vitals-rescue');
    let main = null, card = null, episode = null, loadedEpisode = null, turn = 0;
    let vitals = [], painted, paintedMinute, loadFailed = false;
    const tileKeys = new WeakMap();

    function emptyContent(target) {
      if (!target?.isConnected) return null;
      const blocks = target.querySelectorAll(':scope > .MuiCardContent-root');
      const content = blocks[0];
      if (blocks.length !== 1 || hasDirectText(content) ||
          content.querySelector('table,form,input,.MuiSkeleton-root,.MuiCardContent-root')) return null;
      const p = content.querySelector(':scope > p:only-child');
      return p && !p.childElementCount && emptyVitalsMessage.test(p.textContent.trim()) ? content : null;
    }

    function markVitals(content = emptyContent(card)) {
      marks.begin();
      if (content && !vitals.length) marks.set(content, 'data-hhr-vitals-idle', '');
      if (content && vitals.length) {
        marks.set(content, 'data-hhr-vitals-empty', '');
        marks.set(card, 'data-hhr-vitals-has-rescue', '');
      }
      marks.end();
    }

    function paint(content = emptyContent(card)) {
      markVitals(content);
      if (!content || (!vitals.length && !loadFailed)) {
        panel.remove();
        return;
      }
      if (loadFailed) {
        const warning = vitals.length ? 'Mediciones previas sin actualizar.' : 'No se pudieron rescatar los signos vitales desde Eloísa.';
        if (!vitals.length && grid.childElementCount) grid.replaceChildren();
        if (meta.textContent !== warning) meta.textContent = warning;
        if (!meta.parentNode) retryBtn.before(meta);
        if (retryBtn.hidden) retryBtn.hidden = false;
        if (panel.previousElementSibling !== content) content.after(panel);
        return;
      }
      if (!retryBtn.hidden) retryBtn.hidden = true;
      const now = Date.now();
      const minute = Math.floor(now / 60_000);
      // A fresh API array or a new minute are the only reasons to touch these tiles.
      if (vitals !== painted || minute !== paintedMinute) {
        const newest = vitals.reduce((max, item) => (item.instant ?? -Infinity) > max ? item.instant : max, -Infinity);
        vitals.forEach((item,index) => {
          const current = grid.children[index];
          const age = relativeAge(item.instant, now);
          const older = Number.isFinite(item.instant) && newest - item.instant > 3_600_000;
          const key = JSON.stringify([item,older]);
          if (current && tileKeys.get(current) === key) {
            const time = current.querySelector('[data-hhr-reading="vital-time"]');
            if (time && time.textContent !== age) time.textContent = age;
            return;
          }
          const tile = document.createElement('div');
          tile.setAttribute('data-hhr-reading', 'vital-tile');
          tile.setAttribute('data-hhr-vital-cell', Number.isFinite(item.pam) ? 'label whole pam' : 'label whole');
          const lbl = document.createElement('span');
          lbl.setAttribute('data-hhr-reading', 'vital-label');
          lbl.textContent = item.label;
          lbl.title = item.full || item.label;
          lbl.setAttribute('aria-label', lbl.title);
          const val = document.createElement('strong');
          val.setAttribute('data-hhr-reading', 'vital-value');
          val.textContent = item.value;
          tile.append(lbl, val);
          if (Number.isFinite(item.pam)) {
            const pamEl = document.createElement('span');
            pamEl.setAttribute('data-hhr-reading', 'vital-pam');
            pamEl.textContent = 'PAM: ' + item.pam;
            tile.append(pamEl);
          }
          if (age) {
            const timeEl = document.createElement('span');
            timeEl.setAttribute('data-hhr-reading', 'vital-time');
            timeEl.textContent = age;
            // The shared age may be visually folded into the heading. Keep the source on hover.
            tile.title = timeEl.title = [item.day, item.time, item.author].filter(Boolean).join(' · ');
            if (older) {
              timeEl.setAttribute('data-hhr-vital-older', '');
            }
            tile.append(timeEl);
          }
          tileKeys.set(tile,key);
          if (current) current.replaceWith(tile);
          else grid.append(tile);
        });
        while (grid.childElementCount > vitals.length) grid.lastElementChild.remove();
        meta.remove();
        painted = vitals;
        paintedMinute = minute;
      }
      if (panel.previousElementSibling !== content) content.after(panel);
    }

    async function load(target) {
      loadedEpisode = target;
      retryBtn.disabled = true;
      const req = ++turn;
      let answer;
      try { answer = await readNotes(target, DAYS); } catch { answer = null; }
      if (req !== turn || String(currentEpisode()) !== String(target) || !card?.isConnected) return;
      if (answer?.ok && !answer.error && String(answer.encId) === String(target) &&
          Array.isArray(answer.vitals) && !answer.vitals.length &&
          answer.vitalsFallbackPending && typeof readNotes.readVitalFallback === 'function') {
        try { answer = await readNotes.readVitalFallback(target); } catch { answer = null; }
        if (req !== turn || String(currentEpisode()) !== String(target) || !card?.isConnected) return;
      }
      if (!answer?.ok || answer.error || String(answer.encId) !== String(target) ||
          !Array.isArray(answer.vitals) || answer.vitals.some(item =>
            !item?.label?.trim?.() || !String(item.value ?? '').trim())) {
        retryBtn.disabled = false;
        if (answer?.errorCode === 'invalid_response' || answer?.ok || (answer?.encId != null && String(answer.encId) !== String(target))) vitals = [];
        painted = null;
        loadFailed = true;
        paint();
        return;
      }
      retryBtn.disabled = false;
      loadFailed = false;
      vitals = answer.vitals;
      paint();
    }

    function detach() {
      turn++;
      if (main) vitalsDecorators.delete(main);
      main = card = loadedEpisode = null;
      panel.remove();
      marks.clear();
    }

    function refresh(encounter, page) {
      if (episode !== encounter) {
        detach();
        episode = encounter;
        grid.replaceChildren();
        vitals = [];
        painted = null;
        loadFailed = false;
      }
      const nextCard = encounter && page && globalThis.HhrEloisaMap.vitalCardOf(page);
      const content = emptyContent(nextCard);
      if (!content) {
        if (card) detach();
        return;
      }
      if (nextCard !== card || page !== main) {
        detach();
        main = page;
        card = nextCard;
        vitalsDecorators.set(main, markVitals);
      }
      if (loadedEpisode !== encounter) void load(encounter);
      paint(content);
    }

    const reload = () => {
      if (card?.isConnected && String(currentEpisode()) === String(episode)) void load(episode);
    };
    return { refresh, reload, clear: () => refresh(null, null) };
  }

  function createHistoryAccess(readNotes, prepare) {
    const trigger = button('Ver historial completo');
    trigger.dataset.hhrSummaryHistory = '';
    trigger.dataset.hhrReading = 'vital-history';
    trigger.title = 'Ver historial completo';
    const notice = document.createElement('p');
    notice.className = 'hhr-vital-history-status';
    notice.setAttribute('role','status');
    let episode, card, revision = 0, close;
    const clear = () => {
      revision++;
      close?.();
      close = null;
      trigger.remove();
      trigger.disabled = false;
      notice.remove();
      card = episode = null;
    };
    trigger.addEventListener('click', async () => {
      if (trigger.disabled || !trigger.isConnected || episodeOf(location) !== episode) return;
      const ticket = ++revision;
      const live = () => ticket === revision && trigger.isConnected && episodeOf(location) === episode;
      trigger.disabled = true;
      notice.remove();
      notice.removeAttribute('data-empty');
      try {
        const [ready, result] = await Promise.all([prepare(),readNotes(episode,DAYS,{vitalControls:true})]);
        if (!live() || document.hidden) return;
        if (!ready || !globalThis.HhrFichaEvolutionWorkspace?.verifiedControls(result,episode)) throw new Error();
        if (result.controls.length) {
          close = globalThis.HhrFichaVitalHistory?.open(document.body,result.controls,null,live);
          if (!close) throw new Error();
          return;
        }
        notice.dataset.empty = '';
        notice.textContent = 'Sin controles en los últimos 14 días.';
      } catch {
        notice.textContent = 'No se pudo consultar el historial. Vuelve a intentarlo.';
      } finally {
        if (ticket === revision) trigger.disabled = false;
      }
      if (live()) trigger.parentElement.after(notice);
    });
    function refresh(encounter, main) {
      const target = encounter && main && globalThis.HhrEloisaMap.vitalCardOf(main);
      const heading = target && target.querySelector(':scope > .MuiCardHeader-root');
      const native = heading && [...target.querySelectorAll('button')].some(b => b !== trigger &&
        /^(ver )?historial( completo)?$/i.test((b.getAttribute('aria-label') || b.textContent).trim()));
      if (!heading || native || target.querySelector('.MuiSkeleton-root') || !prepare) {
        if (card) clear();
        return;
      }
      if (target !== card || String(encounter) !== episode) clear();
      card = target;
      episode = String(encounter);
      if (notice.isConnected && notice.hasAttribute('data-empty') && !target.querySelector(':scope > [data-hhr-vitals-idle]')) notice.remove();
      if (trigger.parentElement !== heading) heading.append(trigger);
    }
    return { refresh, clear };
  }

  function createPresentation(readNotes, prepare) {
    const { SIGNATURE_RESULT } = globalThis.HhrEloisaMap;
    const shared = shareReads(readNotes);
    // Only isolate presentation work. Never replay an action or a clinical write.
    const isolate = (view, run) => {
      try { return run(); }
      catch {
        try { view?.clear(); } catch { /* A missing native node can also prevent cleanup. */ }
        window.dispatchEvent(new CustomEvent('hhr-extension-degradation', {detail:{code:'view_unrecognized'}}));
      }
    };
    const authors = isolate(null, () => globalThis.HhrFichaEvolutionAuthors.create({ readNotes: shared }));
    const createSurgicalProxy = () => {
      let real = null, countCb = null, lastArgs = null, loading = false, disposed = false;
      const materialize = () => {
        if (disposed || real || typeof globalThis.HhrFichaSurgicalProtocol?.create !== 'function') return real;
        real = globalThis.HhrFichaSurgicalProtocol?.create();
        if (countCb) real?.onCurrentCount?.(countCb);
        return real;
      };
      materialize();
      return {
        onCurrentCount(cb) { countCb = cb; real?.onCurrentCount?.(cb); },
        refresh(compact, main, host) {
          lastArgs = compact ? [compact, main, host] : null;
          materialize()?.refresh?.(compact, main, host);
        },
        ensureLoaded() {
          const inst = materialize();
          if (inst) { if (lastArgs) inst.refresh?.(...lastArgs); inst.ensureLoaded?.(); return; }
          if (loading || typeof prepare !== 'function') return;
          loading = true;
          Promise.resolve(prepare()).finally(() => {
            loading = false;
            const ready = materialize();
            if (!ready || !lastArgs) return;
            ready.refresh?.(...lastArgs);
            ready.ensureLoaded?.();
          });
        },
        mountInline(options) { return materialize()?.mountInline?.(options) || null; },
        clear() { disposed = false; lastArgs = null; real?.clear?.(); },
        dispose() { disposed = true; lastArgs = null; real?.clear?.(); },
      };
    };
    const surgical = isolate(null, createSurgicalProxy);
    const labs = isolate(null, () => globalThis.HhrFichaLabs?.create(undefined, shared, surgical));
    const stack = isolate(null, () => globalThis.HhrFichaEvolutionStack.create({
      readNotes: shared,
      onOtherVisible: () => isolate(surgical, () => surgical?.ensureLoaded?.()),
    }));
    surgical?.onCurrentCount?.(count => stack?.setOtherBadge?.(count > 0));
    const instruments = isolate(null, () => create({ readNotes: shared }));
    const historyAccess = createHistoryAccess(readNotes, prepare);
    const vitalsRescue = isolate(null, () => createVitalsRescue({ readNotes: shared }));
    const FOCUS_COOLDOWN_MS = 8_000;
    let lastEpisode = null, reconnect = false;
    let lastVisibleReloadAt = 0;
    const reloadReaders = includeNotes => {
      isolate(instruments, () => instruments?.reload());
      isolate(vitalsRescue, () => vitalsRescue?.reload());
      if (includeNotes) isolate(stack, () => stack?.reload?.(lastEpisode));
    };
    const onVisible = () => {
      if (document.hidden || navigator.onLine === false) return;
      if (!lastEpisode || episodeOf(location) !== String(lastEpisode)) {
        reconnect = false;
        return;
      }
      const now = Date.now();
      if (!reconnect && now - lastVisibleReloadAt < FOCUS_COOLDOWN_MS) return;
      lastVisibleReloadAt = now;
      shared.invalidate(null, !reconnect);
      reloadReaders(reconnect);
      reconnect = false;
    };
    const onOnline = () => {
      if (!lastEpisode || episodeOf(location) !== String(lastEpisode)) return;
      reconnect = true;
      onVisible();
    };
    const onSignature = event => {
      if (event.source !== window || event.origin !== location.origin) return;
      const data = event.data;
      if (data?.type !== SIGNATURE_RESULT || data.operation !== 'sign' || data.accepted !== true) return;
      if (!lastEpisode || String(data.episode) !== String(lastEpisode)) return;
      shared.invalidate(lastEpisode);
      reloadReaders(true);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', onVisible);
    window.addEventListener('message', onSignature);
    document.addEventListener('visibilitychange', onVisible);
    return {
      warm(encounter) {
        if (!encounter) return;
        if (lastEpisode && lastEpisode !== encounter) {
          reconnect = false;
          shared.invalidate();
        }
        lastEpisode = encounter;
        shared.warm(encounter, DAYS);
      },
      refresh(encounter, theme, main, layoutSummary) {
        if (encounter !== lastEpisode) {
          reconnect = false;
          if (lastEpisode) shared.invalidate();
          lastEpisode = encounter;
        }
        const compact = theme === 'compact' ? encounter : null;
        const policyApi = globalThis.HhrEloisaFeaturePolicy || null;
        const evoCompact = compact && (!policyApi || policyApi.isModuleEnabledInPage('evolution')) ? compact : null;
        const examsCompact = compact && (!policyApi || policyApi.isModuleEnabledInPage('exams')) ? compact : null;
        isolate(instruments, () => instruments?.refresh(theme && theme !== 'off' ? encounter : null, main));
        // Read author toolbar geometry once right before nativePresentation's read phase (DEC-186).
        const authorSnapshot = evoCompact ? isolate(authors, () => authors?.measure?.(evoCompact)) : null;
        // Mount header controls before round.refresh() attaches watchContent/ResizeObserver and runs measurePack (DEC-226).
        let prepared;
        let mountedInColumns = false;
        isolate(stack, () => layoutSummary?.(() => {
          prepared = stack?.prepareColumns(evoCompact);
          mountedInColumns = true;
          isolate(historyAccess, () => historyAccess.refresh(compact, main));
          isolate(authors, () => authors?.refresh(evoCompact, authorSnapshot));
        }));
        isolate(vitalsRescue, () => vitalsRescue?.refresh(theme && theme !== 'off' ? encounter : null, main));
        if (!mountedInColumns) {
          isolate(historyAccess, () => historyAccess.refresh(compact, main));
          isolate(authors, () => authors?.refresh(evoCompact, authorSnapshot));
        }
        const surgicalHost = evoCompact && (stack?.otherSlot?.() || globalThis.HhrEloisaMap?.evolutionCardOf?.(main));
        isolate(surgical, () => surgical?.refresh(evoCompact, main, surgicalHost));
        isolate(stack, () => stack?.refresh(evoCompact, prepared));
        isolate(labs, () => labs?.refresh(examsCompact, main));
      },
      dispose(superseded) {
        lastEpisode = null;
        reconnect = false;
        window.removeEventListener('online', onOnline);
        window.removeEventListener('focus', onVisible);
        window.removeEventListener('pageshow', onVisible);
        window.removeEventListener('message', onSignature);
        document.removeEventListener('visibilitychange', onVisible);
        shared.invalidate();
        for (const view of [instruments, vitalsRescue, historyAccess, labs, stack]) isolate(null, () => view?.clear());
        isolate(null, () => surgical?.dispose?.());
        isolate(null, () => authors?.dispose(superseded));
      },
    };
  }

  globalThis.HhrFichaInstruments = Object.freeze({
    create, createVitalsRescue, createHistoryAccess, createPresentation, markSummary: main => decorators.get(main)?.(),
  });
})();
