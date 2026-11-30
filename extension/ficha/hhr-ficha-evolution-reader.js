// The evolutions of the episode, of every profession, read without leaving the Resumen.
// The window belongs to the extension: Eloísa's own note and its Historial stay as they are.
(() => {
  'use strict';
  const WINDOW_LABELS = new Map([[14, 'Últimos 14 días'], [60, 'Últimos 60 días'], [365, 'Último año']]);
  const el = (tag, className, textContent) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (textContent) node.textContent = textContent;
    return node;
  };
  const button = (label, className) => Object.assign(el('button', className, label), { type: 'button' });
  // Eloísa may keep a note with the marks of its editor. Only those marks are removed: a «<» the
  // author wrote, as in «PAM <65», is text and stays.
  const MARKUP = /<\/?(?:p|div|span|br|strong|b|em|i|u|ul|ol|li|h[1-6]|font|table|tbody|tr|td)(?:\s[^<>]*)?\/?>/gi;
  const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
  const readable = note => String(note || '')
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n').replace(MARKUP, '')
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, entity => ENTITIES[entity])
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const roleOf = note => note.role || 'Sin profesión';
  // An archived note reads like any other: no tag, no paler text (owner, 28-11-2026). Crossed out still says so.
  const flagsOf = note => [[note.crossedOut, 'Tachada'], [note.amended, 'Enmendada']];
  const views = ['Evoluciones', 'Scores'];
  const scoreColumns = ['Escala', 'Fecha de valoración', 'Puntaje', 'Riesgo', 'Próxima valoración'];
  const hospitalDay = () => globalThis.HhrClinicalAssessmentClock.hospitalDateTimeNow().date;
  const asTime = ({date, time}) => {
    const node = Object.assign(el('time'), {dateTime: date + (time ? 'T' + time : '')});
    node.append(el('span', 'hhr-score-date', date.split('-').reverse().join('-')));
    if (time) node.append(el('span', 'hhr-score-time-separator', ' · '), el('span', 'hhr-score-hour', time));
    return node;
  };

  function partition(notes) {
    const evolutions = [], scores = [];
    const dateOnly = new Set();
    for (const note of notes) {
      const text = readable(note.note);
      const value = globalThis.HhrClinicalBradenNotes?.parse(text, note) || globalThis.HhrChecklistFalls?.parse(text, note);
      if (value) {
        scores.push({ ...value, note, text });
        if (!value.valuation.time) dateOnly.add(value.valuation.date);
      } else evolutions.push({ ...note, text });
    }
    // When a day includes a date-only assessment, keep Eloísa's publication order for that day.
    scores.sort((a, b) => b.valuation.date.localeCompare(a.valuation.date) ||
      (dateOnly.has(a.valuation.date) ? 0 : b.valuation.time.localeCompare(a.valuation.time)));
    return { evolutions, scores };
  }

  function scoresTable() {
    const table = el('table', 'hhr-scores-table');
    table.setAttribute('role', 'table');
    table.createCaption().textContent = 'Valoraciones del episodio';
    const head = table.createTHead();
    head.setAttribute('role', 'rowgroup');
    const header = head.insertRow();
    header.setAttribute('role', 'row');
    for (const label of scoreColumns) {
      const column = Object.assign(el('th', '', label), { scope: 'col' });
      column.setAttribute('role', 'columnheader');
      header.append(column);
    }
    table.createTBody().setAttribute('role', 'rowgroup');
    return table;
  }

  function scoreRow(score, index, openNote, today) {
    const row = el('tr');
    row.setAttribute('role', 'row');
    const name = Object.assign(el('th'), { scope: 'row' });
    name.setAttribute('role', 'rowheader');
    const show = button(score.scale, 'hhr-score-note-link');
    show.dataset.scoreIndex = index;
    const date = asTime(score.valuation);
    show.setAttribute('aria-label', score.scale + ', nota del ' + date.textContent);
    show.addEventListener('click', () => openNote(score, index));
    name.append(show);
    for (const [on, label] of flagsOf(score.note)) {
      if (on) name.append(el('span', 'hhr-score-flag', label));
    }
    row.append(name);
    row.insertCell().append(date);
    row.insertCell().textContent = score.points + ' / ' + score.maximum;
    row.insertCell().textContent = score.risk;
    const due = row.insertCell();
    due.append(score.nextDate ? asTime({date: score.nextDate}) : '—');
    if (score.nextDate === today) due.append(' ', el('span', 'hhr-score-today', 'Reevaluar hoy'));
    for (const cell of [...row.cells].slice(1)) cell.setAttribute('role', 'cell');
    return row;
  }

  function create({ readNotes, openHistory } = {}) {
    let dialog = null, episode = null, opener = null, request = 0;
    let notes = [], scores = [], days = 14, selected = '', state = 'idle', failure = '';
    let chosenView = views[0], pendingDays = 14;
    let heading, scope, viewButtons, filters, feed, scoreFeed, history, status, retry, footer;
    let scoreList, scorePager, scoreRange, earlierPage, laterPage;
    let scoreDetail, detailTitle, detailAuthor, detailText, detailBack, detailIndex;
    let firstScore = 0, pastLastScore = 0;
    let scoresDay = '', dayTimer = null;

    const scoresVisible = () => dialog && !scoreFeed.hidden && scoreDetail.hidden && scores.length;
    const resizeScores = () => { if (scoresVisible()) drawScorePage(); };
    const refreshScoresDay = () => { if (scoresVisible() && scoresDay !== hospitalDay()) drawScorePage(); };

    function clearScores() {
      scoreList.replaceChildren();
      detailText.textContent = detailAuthor.textContent = detailTitle.textContent = '';
      scoreFeed.replaceChildren();
    }

    const close = () => {
      if (!dialog) return;
      request += 1;
      if (typeof dialog.close === 'function') dialog.close();
      dialog.remove();
      dialog = null;
      notes = []; scores = [];
      feed.replaceChildren();
      window.removeEventListener('resize', resizeScores);
      window.removeEventListener('focus', refreshScoresDay);
      clearInterval(dayTimer);
      clearScores();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      opener = null;
    };

    function openScoreNote(score, index) {
      detailIndex = index;
      scoreList.hidden = scorePager.hidden = true;
      scoreDetail.hidden = false;
      detailTitle.textContent = score.scale;
      detailAuthor.textContent = [score.note.role, score.note.author].filter(Boolean).join(' · ');
      detailAuthor.hidden = !detailAuthor.textContent;
      detailText.textContent = score.text;
      detailText.scrollTop = 0;
      detailBack.focus({ preventScroll: true });
    }

    function drawScorePage(edge = firstScore, backwards = false) {
      const focusedScore = document.activeElement?.dataset.scoreIndex;
      const table = scoresTable();
      const rows = table.tBodies[0];
      if (!scoreFeed.contains(scoreList)) scoreFeed.append(scoreList, scorePager, scoreDetail);
      scoreDetail.hidden = true;
      scoreList.hidden = false;
      scorePager.hidden = edge === 0;
      scoreList.replaceChildren(table);
      firstScore = pastLastScore = edge;
      scoresDay = hospitalDay();

      // Fit whole rows to the space left by the header and the page controls at the current zoom.
      const overflow = () => table.offsetHeight > scoreList.clientHeight;
      while (backwards ? firstScore > 0 : pastLastScore < scores.length) {
        const index = backwards ? firstScore - 1 : pastLastScore;
        const row = scoreRow(scores[index], index, openScoreNote, scoresDay);
        if (backwards) rows.prepend(row);
        else rows.append(row);
        if (rows.rows.length > 1 && overflow()) { row.remove(); break; }
        if (backwards) firstScore--;
        else pastLastScore++;
      }
      // One page does not need controls. If there is another, make room for them before showing this page.
      if (scorePager.hidden && pastLastScore < scores.length) {
        scorePager.hidden = false;
        while (rows.rows.length > 1 && overflow()) { rows.deleteRow(-1); pastLastScore--; }
      }
      scoreRange.textContent = `${firstScore + 1}–${pastLastScore} de ${scores.length}`;
      earlierPage.disabled = firstScore === 0;
      laterPage.disabled = pastLastScore === scores.length;
      if (focusedScore !== undefined) scoreList.querySelector(`[data-score-index="${focusedScore}"]`)?.focus({ preventScroll: true });
    }

    function mountScores() {
      scoreList = el('div', 'hhr-score-list');
      scorePager = el('nav', 'hhr-score-pager');
      scorePager.setAttribute('aria-label', 'Páginas de Scores');
      earlierPage = button('Anterior', 'hhr-evo-reader-filter');
      laterPage = button('Siguiente', 'hhr-evo-reader-filter');
      scoreRange = el('span');
      scoreRange.setAttribute('aria-live', 'polite');
      scorePager.append(earlierPage, scoreRange, laterPage);
      earlierPage.addEventListener('click', () => {
        drawScorePage(firstScore, true);
        if (earlierPage.disabled) laterPage.focus();
      });
      laterPage.addEventListener('click', () => {
        drawScorePage(pastLastScore);
        if (laterPage.disabled) earlierPage.focus();
      });

      scoreDetail = el('section', 'hhr-score-detail');
      scoreDetail.setAttribute('aria-label', 'Nota de la valoración');
      detailBack = button('Volver a Scores', 'hhr-evo-reader-filter');
      detailTitle = el('h3');
      detailAuthor = el('p', 'hhr-score-author');
      detailText = el('p', 'hhr-score-text');
      detailText.tabIndex = 0;
      scoreDetail.append(detailBack, detailTitle, detailAuthor, detailText);
      detailBack.addEventListener('click', () => {
        drawScorePage();
        (scoreList.querySelector(`[data-score-index="${detailIndex}"]`) || scoreFeed).focus({ preventScroll: true });
      });
    }

    function drawEvolutions() {
      const roles = new Map();
      for (const note of notes) roles.set(roleOf(note), (roles.get(roleOf(note)) || 0) + 1);
      if (selected && !roles.has(selected)) selected = '';
      const choices = [['', 'Todas', notes.length], ...[...roles].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([role, count]) => [role, role, count])];
      const focused = filters.contains(document.activeElement) ? document.activeElement.dataset.role : null;
      filters.replaceChildren(...(notes.length ? choices : []).map(([role, label, count]) => {
        const choice = button(label, 'hhr-evo-reader-filter');
        choice.dataset.role = role;
        choice.setAttribute('aria-pressed', String(role === selected));
        choice.append(el('span', '', String(count)));
        return choice;
      }));
      if (focused !== null) [...filters.children].find(choice => choice.dataset.role === focused)?.focus({ preventScroll: true });
      const shown = notes.filter(note => !selected || roleOf(note) === selected);
      feed.replaceChildren(...shown.map(note => {
        const item = el('article', 'hhr-evo-reader-note');
        if (note.crossedOut) item.dataset.state = 'void';
        const head = el('header');
        head.append(el('strong', '', roleOf(note)));
        if (note.author) head.append(el('span', '', note.author));
        head.append(el('time', '', note.day ? note.day + ' · ' + note.time : 'Sin hora legible'));
        for (const [on, label] of flagsOf(note)) {
          if (on) head.append(el('mark', '', label));
        }
        item.append(head, el('p', '', note.text));
        return item;
      }));
      feed.hidden = !shown.length;
    }
    function draw() {
      if (!dialog) return;
      const showingScores = chosenView === 'Scores';
      heading.textContent = chosenView;
      dialog.setAttribute('aria-label', chosenView + ' del episodio');
      dialog.toggleAttribute('data-hhr-scores-view', showingScores);
      for (const choice of viewButtons.children) choice.setAttribute('aria-pressed', String(choice.textContent === chosenView));
      history.hidden = showingScores;
      scope.textContent = (WINDOW_LABELS.get(days) || '') + ' · hora de Rapa Nui';
      filters.hidden = showingScores;
      scoreFeed.hidden = !showingScores || !scores.length;
      if (showingScores) {
        feed.hidden = true;
        filters.replaceChildren();
        feed.replaceChildren();
        if (scores.length) drawScorePage();
        else clearScores();
      } else {
        clearScores();
        drawEvolutions();
      }
      const hasResults = showingScores ? scores.length : notes.length;
      const subject = showingScores ? 'valoraciones' : 'evoluciones';
      const period = (WINDOW_LABELS.get(days) || '').toLowerCase();
      const message = state === 'loading' ? 'Cargando ' + subject + '…' : state === 'failed' ? failure :
        hasResults ? '' : 'Sin ' + subject + ' en ' + (days === 365 ? 'el ' : 'los ') + period + '.';
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
      // A failure reads as every notice of the extension (owner, 29-11-2026): its words, then «Reintentar».
      status.toggleAttribute('data-hhr-notice', state === 'failed');
      retry.hidden = state !== 'failed';
      // The window reads the last 14 days: «Ver más antiguas» is not offered (owner, 29-11-2026). With nothing to say,
      // the footer is not drawn and the notes reach the bottom edge of the window.
      footer.hidden = status.hidden && retry.hidden;
    }
    async function load(window) {
      const turn = ++request, target = episode;
      pendingDays = window;
      state = 'loading';
      draw();
      let answer;
      try { answer = await readNotes(target, window); } catch { answer = null; }
      // The window was closed, or the ficha moved to another episode, while Eloísa answered.
      if (turn !== request || !dialog || target !== episode) return;
      if (!answer?.ok || !Array.isArray(answer.notes) || String(answer.encId) !== String(target)) {
        state = 'failed';
        failure = answer?.error || 'No se pudieron leer las evoluciones.';
      } else {
        state = 'ready';
        ({ days } = answer);
        ({ evolutions: notes, scores } = partition(answer.notes));
        firstScore = 0;
      }
      draw();
      if (state === 'ready') feed.scrollTop = scoreFeed.scrollTop = 0;
    }
    function open(encounter, from) {
      if (dialog || !encounter || typeof readNotes !== 'function') return false;
      episode = encounter; opener = from || null;
      notes = []; scores = []; days = 14; selected = ''; state = 'idle'; chosenView = views[0];
      dialog = el('dialog', 'hhr-evo-reader');
      dialog.setAttribute('aria-label', chosenView + ' del episodio');
      const header = el('header');
      heading = el('h2', '', chosenView);
      scope = el('small');
      history = button('Ver en Historial', 'hhr-evo-reader-history');
      const leave = button('Cerrar', 'hhr-evo-reader-close');
      header.append(heading, scope, history, leave);
      viewButtons = el('div', 'hhr-evo-reader-views');
      viewButtons.setAttribute('role', 'group');
      viewButtons.setAttribute('aria-label', 'Vista de la ficha');
      for (const view of views) {
        const choice = button(view, 'hhr-evo-reader-filter');
        choice.addEventListener('click', () => {
          if (chosenView === view) return;
          chosenView = view;
          draw();
        });
        viewButtons.append(choice);
      }
      filters = el('div', 'hhr-evo-reader-filters');
      filters.setAttribute('role', 'group');
      filters.setAttribute('aria-label', 'Evoluciones por profesión');
      feed = el('div', 'hhr-evo-reader-feed');
      feed.tabIndex = 0;
      feed.setAttribute('role', 'region');
      feed.setAttribute('aria-label', 'Evoluciones, de la más reciente a la más antigua');
      scoreFeed = el('div', 'hhr-evo-reader-scores');
      scoreFeed.tabIndex = 0;
      scoreFeed.setAttribute('role', 'region');
      scoreFeed.setAttribute('aria-label', 'Historial de Scores');
      mountScores();
      footer = el('footer');
      status = el('span');
      status.setAttribute('role', 'status');
      retry = button('Reintentar', 'hhr-evo-reader-retry');
      retry.setAttribute('data-hhr-notice-action', '');
      footer.append(status, retry);
      dialog.append(header, viewButtons, filters, feed, scoreFeed, footer);
      leave.addEventListener('click', close);
      history.addEventListener('click', () => { close(); openHistory?.(); });
      retry.addEventListener('click', () => load(pendingDays));
      filters.addEventListener('click', event => {
        const choice = event.target.closest?.('.hhr-evo-reader-filter');
        if (!choice) return;
        selected = choice.dataset.role;
        draw();
        feed.scrollTop = 0;
      });
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
      document.body.append(dialog);
      if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
      window.addEventListener('resize', resizeScores);
      window.addEventListener('focus', refreshScoresDay);
      dayTimer = setInterval(refreshScoresDay, 60_000);
      leave.focus({ preventScroll: true });
      load(days);
      return true;
    }
    return {
      open, close,
      get isOpen() { return Boolean(dialog); },
      // Another episode, or the view turned off: the notes of the previous one leave the page.
      refresh(encounter) { if (dialog && encounter !== episode) close(); },
    };
  }
  globalThis.HhrFichaEvolutionReader = Object.freeze({ create, readable, partition });
})();
