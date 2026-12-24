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
  const { readable, comparePlain, partition } = globalThis.HhrScaleHistory;
  const comparable = text => comparePlain(readable(text));
  // Match whole heading lines only. Keep all text, punctuation and whitespace selectable.
  function noteBody(text) {
    const body = el('p');
    const headings = /^[ \t]*(?:diagn[oó]sticos?|evoluci[oó]n(?: cl[ií]nica)?|examen f[ií]sico|plan)[ \t]*:?[ \t]*$/gim;
    let start = 0;
    for (const match of text.matchAll(headings)) {
      body.append(text.slice(start, match.index), el('b', 'hhr-evo-heading', match[0]));
      start = match.index + match[0].length;
    }
    body.append(text.slice(start));
    return body;
  }

  function previewOf(node) {
    const rendered = comparable(node.innerHTML), plain = comparable(node.textContent);
    const ellipsis = /(?:\.{3}|…)$/;
    const cutText = ellipsis.test(rendered) ? rendered : ellipsis.test(plain) ? plain : '';
    const prefix = cutText ? cutText.replace(ellipsis, '').trimEnd() : '';
    return { rendered, plain, prefix: prefix.length >= 30 ? prefix : '' };
  }
  const roleOf = note => note.role || 'Sin profesión';
  // An archived note reads like any other: no tag, no paler text (owner, 28-11-2026). Crossed out still says so.
  const flagsOf = note => [[note.crossedOut, 'Tachada'], [note.amended, 'Enmendada']];
  const scoreColumns = ['Escala', 'Fecha de valoración', 'Puntaje', 'Riesgo', 'Próxima valoración'];
  const instrumentColumns = [...scoreColumns, 'Profesional', 'Acciones'];
  const hospitalDay = () => globalThis.HhrClinicalAssessmentClock.hospitalDateTimeNow().date;
  const localDate = iso => iso.split('-').reverse().join('-');
  function dayLabels(today = hospitalDay()) {
    const yesterday = globalThis.HhrClinicalAssessmentClock.nextValuationDate(today, -1);
    return new Map([[localDate(today), 'Hoy'], [localDate(yesterday), 'Ayer']]);
  }
  function datedRows(notes, render, today) {
    const labels = dayLabels(today);
    const result = [];
    let previous;
    for (const note of [...notes].sort((a, b) => (b.instant ?? -Infinity) - (a.instant ?? -Infinity))) {
      const day = note.day || '';
      if (previous !== day) {
        const label = labels.get(day);
        result.push(el('h3', 'hhr-evo-day', label ? label + ' · ' + day : day || 'Fecha sin registrar'));
        previous = day;
      }
      result.push(render(note));
    }
    return result;
  }
  const asTime = ({date, time}) => {
    const node = Object.assign(el('time'), {dateTime: date + (time ? 'T' + time : '')});
    node.append(el('span', 'hhr-score-date', date.split('-').reverse().join('-')));
    if (time) node.append(el('span', 'hhr-score-time-separator', ' · '), el('span', 'hhr-score-hour', time));
    return node;
  };

  function scoresTable({ instruments = false } = {}) {
    const table = el('table', 'hhr-scores-table');
    table.setAttribute('role', 'table');
    if (instruments) table.setAttribute('aria-label', 'Instrumentos de evaluación');
    else table.createCaption().textContent = 'Valoraciones del episodio';
    const head = table.createTHead();
    head.setAttribute('role', 'rowgroup');
    const header = head.insertRow();
    header.setAttribute('role', 'row');
    const columns = instruments ? instrumentColumns : scoreColumns;
    for (const label of columns) {
      const column = Object.assign(el('th', '', label), { scope: 'col' });
      column.setAttribute('role', 'columnheader');
      header.append(column);
    }
    table.createTBody().setAttribute('role', 'rowgroup');
    return table;
  }

  function scoreRow(score, index, openNote, today, applyInstrument) {
    const row = el('tr');
    row.setAttribute('role', 'row');
    const name = Object.assign(el('th'), { scope: 'row' });
    name.setAttribute('role', 'rowheader');
    const date = asTime(score.valuation);
    if (openNote) {
      const show = button(score.scale, 'hhr-score-note-link');
      show.dataset.scoreIndex = index;
      show.title = 'Ver nota completa de la valoración';
      show.setAttribute('aria-label', score.scale + ', nota del ' + date.textContent);
      show.setAttribute('aria-haspopup', 'dialog');
      show.addEventListener('click', () => openNote(score, index, show));
      name.append(show);
    } else name.textContent = score.scale;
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
    if (applyInstrument) {
      row.insertCell().textContent = score.note.author || '—';
      const apply = button('Aplicar', 'hhr-score-apply');
      apply.setAttribute('aria-label', 'Aplicar ' + score.scale);
      apply.setAttribute('aria-haspopup', 'dialog');
      apply.addEventListener('click', () => applyInstrument(score.templateId));
      row.insertCell().append(apply);
    }
    for (const [column, cell] of [...row.cells].slice(1).entries()) {
      cell.setAttribute('role', 'cell');
      if (applyInstrument) cell.dataset.label = instrumentColumns[column + 1];
    }
    return row;
  }

  function sameAssessment(score, selected) {
    if (score.templateId !== selected.templateId || score.valuation.date !== selected.valuation.date ||
        score.valuation.time !== selected.valuation.time) return false;
    if (selected.note.id) return score.note.id === selected.note.id;
    return score.note.instant === selected.note.instant && score.note.author === selected.note.author && score.text === selected.text;
  }

  function create({ readNotes, openHistory, showingScores = false } = {}) {
    let dialog = null, episode = null, opener = null, request = 0;
    let notes = [], scores = [], days = 14, selected = '', state = 'idle', failure = '';
    const title = showingScores ? 'Scores' : 'Evoluciones';
    let pendingDays = 14, initialScore = null;
    let scope, filters, feed, scoreFeed, status, retry, footer;
    let scoreList, scorePager, scoreRange, earlierPage, laterPage;
    let scoreDetail, detailTitle, detailAuthor, detailText, detailBack, detailIndex;
    let firstScore = 0, pastLastScore = 0;
    let scoresDay = '', notesDay = '', stopDayWatch = null, resizeFrame = 0;

    const scoresVisible = () => dialog && !scoreFeed.hidden && scoreDetail.hidden && scores.length;
    const resizeScores = () => {
      if (!scoresVisible() || resizeFrame) return;
      resizeFrame = window.requestAnimationFrame(() => { resizeFrame = 0; if (scoresVisible()) drawScorePage(); });
    };
    const refreshDay = () => {
      if (scoresVisible() && scoresDay !== hospitalDay()) drawScorePage();
      if (dialog && !showingScores && !feed.hidden && notesDay !== hospitalDay()) drawEvolutions();
    };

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
      initialScore = null;
      feed.replaceChildren();
      window.cancelAnimationFrame(resizeFrame);
      resizeFrame = 0;
      window.removeEventListener('resize', resizeScores);
      window.removeEventListener('focus', refreshDay);
      stopDayWatch?.();
      stopDayWatch = null;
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
      const hasMore = () => (backwards ? firstScore > 0 : pastLastScore < scores.length);
      const stepOne = () => {
        const index = backwards ? firstScore - 1 : pastLastScore;
        const row = scoreRow(scores[index], index, openScoreNote, scoresDay);
        if (backwards) rows.prepend(row); else rows.append(row);
        if (rows.rows.length > 1 && overflow()) { row.remove(); return false; }
        if (backwards) firstScore--; else pastLastScore++;
        return true;
      };
      // Batch-estimate using the first row height to avoid O(N) synchronous reflows per page.
      let full = !hasMore() || !stepOne();
      if (!full && hasMore()) {
        const avail = scoreList.clientHeight, tableH = table.offsetHeight, rowH = rows.rows[0]?.offsetHeight || 0;
        const remaining = backwards ? firstScore : scores.length - pastLastScore;
        const est = avail > tableH && rowH > 0 ? Math.min(remaining, Math.floor((avail - tableH) / rowH)) : 0;
        if (est > 1) {
          const frag = document.createDocumentFragment();
          const start = backwards ? firstScore - est : pastLastScore;
          for (let i = 0; i < est; i++) frag.append(scoreRow(scores[start + i], start + i, openScoreNote, scoresDay));
          if (backwards) { rows.prepend(frag); firstScore -= est; }
          else { rows.append(frag); pastLastScore += est; }
          if (overflow()) {
            while (rows.rows.length > 1 && overflow()) {
              rows.deleteRow(backwards ? 0 : -1);
              if (backwards) firstScore++; else pastLastScore--;
            }
            full = true;
          }
        }
      }
      while (!full && hasMore()) if (!stepOne()) break;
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

    function buildFilters() {
      const roles = new Map();
      for (const note of notes) roles.set(roleOf(note), (roles.get(roleOf(note)) || 0) + 1);
      if (selected && !roles.has(selected)) selected = '';
      const choices = [['', 'Todas', notes.length], ...[...roles].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([role, count]) => [role, role, count])];
      filters.replaceChildren(...(notes.length ? choices : []).map(([role, label, count]) => {
        const choice = button(label, 'hhr-evo-reader-filter');
        choice.dataset.role = role;
        choice.setAttribute('aria-pressed', String(role === selected));
        choice.append(el('span', '', String(count)));
        return choice;
      }));
    }

    function drawEvolutions() {
      const shown = notes.filter(note => !selected || roleOf(note) === selected);
      notesDay = hospitalDay();
      feed.replaceChildren(...datedRows(shown, note => {
        const item = el('article', 'hhr-evo-reader-note');
        if (note.crossedOut) item.dataset.state = 'void';
        const head = el('header');
        head.append(el('strong', '', roleOf(note)));
        head.append(el('time', '', note.time || 'Sin hora legible'));
        if (note.author) head.append(el('span', '', note.author));
        for (const [on, label] of flagsOf(note)) {
          if (on) head.append(el('mark', '', label));
        }
        item.append(head, noteBody(note.text));
        return item;
      }, notesDay));
      feed.hidden = !shown.length;
    }
    function draw() {
      if (!dialog) return;
      scope.textContent = (WINDOW_LABELS.get(days) || '') + ' · hora de Rapa Nui';
      // DEC-030. Keep the complete clinical text in Instrumentos, including narrative beside a score.
      if (!showingScores && scores.length) scope.textContent += ' · Notas con escalas en Instrumentos de evaluación';
      filters.hidden = showingScores;
      scoreFeed.hidden = !showingScores || !scores.length;
      const hasResults = showingScores ? scores.length : notes.length;
      const subject = showingScores ? 'valoraciones' : 'evoluciones';
      const period = (WINDOW_LABELS.get(days) || '').toLowerCase();
      const message = state === 'loading' ? 'Cargando ' + subject + '…' : state === 'failed' ? failure :
        hasResults ? '' : !showingScores && scores.length ? 'Solo hay notas con escalas en este período.' :
        'Sin ' + subject + ' en ' + (days === 365 ? 'el ' : 'los ') + period + '.';
      if (status.textContent !== message) status.textContent = message;
      status.hidden = !message;
      // A failure reads as every notice of the extension (owner, 29-11-2026): its words, then «Reintentar».
      status.toggleAttribute('data-hhr-notice', state === 'failed');
      retry.hidden = state !== 'failed';
      // The window reads the last 14 days: «Ver más antiguas» is not offered (owner, 29-11-2026). With nothing to say,
      // the footer is not drawn and the notes reach the bottom edge of the window.
      footer.hidden = status.hidden && retry.hidden;
      if (showingScores) {
        feed.hidden = true;
        if (scores.length) drawScorePage();
        else clearScores();
      } else {
        buildFilters();
        drawEvolutions();
      }
      dialog.toggleAttribute('data-hhr-evo-reader-empty', feed.hidden && scoreFeed.hidden);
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
      if (state === 'ready') {
        feed.scrollTop = scoreFeed.scrollTop = 0;
        if (initialScore) {
          const index = scores.findIndex(score => sameAssessment(score, initialScore));
          initialScore = null;
          if (index >= pastLastScore) firstScore = index;
          if (index >= 0) openScoreNote(scores[index], index);
        }
      }
    }
    function open(encounter, from, score = null) {
      if (dialog || !encounter || typeof readNotes !== 'function') return false;
      episode = encounter; opener = from || null;
      initialScore = score;
      notes = []; scores = []; days = 14; selected = ''; state = 'idle';
      dialog = el('dialog', 'hhr-evo-reader');
      dialog.setAttribute('aria-label', title + ' del episodio');
      dialog.toggleAttribute('data-hhr-scores-view', showingScores);
      const header = el('header');
      scope = el('small');
      const history = button('Ver en Historial', 'hhr-evo-reader-history');
      history.hidden = showingScores;
      const leave = button('Cerrar', 'hhr-evo-reader-close');
      header.append(el('h2', '', title), scope, history, leave);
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
      dialog.append(header, filters, feed, scoreFeed, footer);
      leave.addEventListener('click', close);
      history.addEventListener('click', () => { close(); openHistory?.(); });
      retry.addEventListener('click', () => load(pendingDays));
      filters.addEventListener('click', event => {
        const choice = event.target.closest?.('.hhr-evo-reader-filter');
        if (!choice || choice.dataset.role === selected) return;
        filters.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        selected = choice.dataset.role;
        choice.setAttribute('aria-pressed', 'true');
        drawEvolutions();
        feed.scrollTop = 0;
      });
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
      document.body.append(dialog);
      if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
      window.addEventListener('resize', resizeScores);
      window.addEventListener('focus', refreshDay);
      stopDayWatch?.();
      stopDayWatch = globalThis.HhrDomObserverHub?.watchDayChange
        ? globalThis.HhrDomObserverHub.watchDayChange(refreshDay)
        : (() => {
          const id = setInterval(() => { if (!document.hidden) refreshDay(); }, 60_000);
          return () => clearInterval(id);
        })();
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
  // The right pane stays inside the native focus boundary. No access to the draft or to save.
  function references({ panel, encounter, current, readNotes, groupOf, nursing, copy, resume, mountSurgical }) {
    panel.classList.add('hhr-note-library');
    panel.parentElement.setAttribute('data-hhr-reading-notes','');
    const tabs = el('div','hhr-note-tabs');
    const list = el('div','hhr-note-list');
    const status = el('div','hhr-note-message','Consultando evoluciones…');
    status.setAttribute('role','status');
    panel.append(tabs, status, list);
    let group = nursing ? 'nursing' : 'medical';
    let notes, turn = 0, mountedSurgical = null;
    const unmountSurgical = () => { mountedSurgical?.unmount?.(); mountedSurgical = null; };
    const groups = {nursing:'Enfermería',medical:'Medicina',other:'Otros'};
    const meta = note => [note.day,note.time,note.role,note.author,note.amended && 'Enmendada'].filter(Boolean).join(' · ');
    const action = (label, style, click) => {
      const control = button(label,style);
      control.addEventListener('click', click);
      return control;
    };
    function open(note, trigger) {
      if (!current()) return;
      const view = el('div','hhr-note-view');
      const head = el('div','hhr-note-source');
      const home = panel.querySelector('.hhr-rail-back');
      const top = list.scrollTop;
      const back = action('Lista', 'hhr-rail-back', () => {
        if (!current()) return;
        view.remove();
        back.replaceWith(home);
        tabs.hidden = list.hidden = false;
        list.scrollTop = top;
        trigger.focus({preventScroll:true});
      });
      back.setAttribute('aria-label','Volver a la lista de evoluciones');
      back.classList.add('hhr-note-return');
      home.replaceWith(back);
      head.append(el('strong','',note.author || note.role || 'Sin autor'),
        el('span','',[note.author && note.role,note.day,note.time,note.amended && 'Enmendada'].filter(Boolean).join(' · ')));
      const body = noteBody(note.text);
      body.tabIndex = 0;
      const rows = [...list.querySelectorAll('.hhr-note-row')], index = rows.indexOf(trigger);
      const arrows = el('div','hhr-note-arrows');
      function move(direction) {
        const target = rows[index+direction];
        if (!current() || !target) return;
        back.click();
        target.scrollIntoView?.({block:'nearest'});
        target.click();
      }
      for (const [offset,label,name] of [[-1,'←','Más reciente'],[1,'→','Más antigua']]) {
        const control = action(label,'',()=>move(offset));
        control.setAttribute('aria-label',control.title = name);
        control.disabled = !rows[index+offset];
        arrows.append(control);
      }
      if (rows.length > 1) head.append(arrows);
      body.addEventListener('keydown',event=>{
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
            !['ArrowLeft','ArrowRight'].includes(event.key) || !window.getSelection()?.isCollapsed) return;
        event.preventDefault();
        event.stopPropagation();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      });
      const foot = el('div','hhr-note-foot');
      const feedback = el('span');
      feedback.setAttribute('role','status');
      const valid = () => current() && view.isConnected;
      const selection = () => {
        const range = window.getSelection();
        return range && body.contains(range.anchorNode) && body.contains(range.focusNode) ? range.toString() : '';
      };
      const copyNote = action('Copiar evolución','hhr-note-copy', async () => {
        if (!valid()) return;
        const part = selection();
        if (copyNote.textContent === 'Copiar selección' && !part.trim()) {
          updateSelection();
          feedback.textContent = 'Vuelve a seleccionar el fragmento.';
          return;
        }
        copyNote.disabled = true;
        try {
          await copy([meta(note),part.trim() ? part : note.text].filter(Boolean).join('\n'));
          if (!valid()) return;
          feedback.textContent = part.trim() ? 'Selección copiada' : 'Evolución copiada';
          if (view.contains(document.activeElement) || document.activeElement === document.body) resume?.();
          copyNote.textContent = 'Copiar evolución';
        } catch {
          if (valid()) feedback.textContent = 'Selecciona el texto y usa Ctrl+C o ⌘C.';
        } finally { copyNote.disabled = false; }
      });
      // A mouse press on the button must not collapse the selection before the click.
      copyNote.addEventListener('mousedown', event => event.preventDefault());
      function updateSelection() {
        feedback.textContent = '';
        copyNote.textContent = selection().trim() ? 'Copiar selección' : 'Copiar evolución';
      }
      body.addEventListener('pointerup',updateSelection);
      body.addEventListener('keyup',updateSelection);
      foot.append(feedback,copyNote);
      view.append(head,body,foot);
      tabs.hidden = list.hidden = true;
      panel.append(view);
      body.focus({preventScroll:true});
    }
    function render() {
      unmountSurgical();
      list.replaceChildren();
      list.scrollTop = 0;
      for (const control of tabs.children) control.setAttribute('aria-pressed',String(control.value === group));
      if (group === 'other' && typeof mountSurgical === 'function') {
        mountedSurgical = mountSurgical(list);
      }
      let day;
      let noteCount = 0;
      for (const note of notes) {
        if (groupOf(note) !== group) continue;
        noteCount += 1;
        if (day !== note.day) {
          day = note.day;
          list.append(el('div','hhr-note-day',day || 'Sin fecha'));
        }
        const row = action('','hhr-note-row',() => open(note,row));
        const line = el('span','hhr-note-byline');
        line.append(el('time','',note.time),el('strong','',note.author || note.role || 'Sin autor'));
        if (group === 'other' && note.role && note.author) line.append(el('span','',note.role));
        if (note.amended) line.append(el('span','','Enmendada'));
        row.append(line,el('span','hhr-note-snippet',note.text.slice(0,180)));
        list.append(row);
      }
      status.textContent = noteCount ? '' : mountedSurgical
        ? 'Sin evoluciones de otros profesionales en los últimos 14 días.'
        : 'Sin evoluciones de este grupo en los últimos 14 días.';
    }
    async function load() {
      if (!current()) return;
      const token = ++turn;
      status.textContent = 'Consultando evoluciones…';
      let result;
      try { result = await readNotes(encounter,14); } catch { result = null; }
      if (!current() || turn !== token) return;
      if (!result?.ok || result.error || String(result.encId) !== String(encounter) || !Array.isArray(result.notes)) {
        status.replaceChildren('No se pudieron consultar las evoluciones. ',action('Reintentar','',load));
        return;
      }
      notes = partition(result.notes).evolutions.filter(note => !note.crossedOut && note.text);
      if (notes.length && !notes.some(note => groupOf(note) === group)) group = groupOf(notes[0]);
      for (const [key,label] of Object.entries(groups)) {
        const control = action(label,'',() => {
          if (!current() || group === key) return;
          group = key;
          render();
        });
        control.value = key;
        tabs.append(control);
      }
      render();
    }
    void load();
  }

  globalThis.HhrFichaEvolutionReader = Object.freeze({
    create, references, readable, noteBody, comparable, comparePlain, previewOf, partition, scoresTable, scoreRow, hospitalDay, dayLabels, datedRows,
  });
})();
