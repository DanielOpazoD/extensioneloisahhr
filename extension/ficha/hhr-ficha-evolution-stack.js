/** One reading format for the current evolution and the earlier evolutions on the compact summary. */
(() => {
  'use strict';
  const { select, episodeOf, isNursingFicha } = globalThis.HhrEloisaMap;
  const reader = globalThis.HhrFichaEvolutionReader;
  const DAYS = 14, MOST = 8;
  const MEDICAL = /^m[eé]dic/i, NURSING = /enfermer/i;
  const roleWord = role => MEDICAL.test(role) ? 'Médico' : NURSING.test(role) ? 'Enfermería' : String(role || '').replace(/\([oa]\)/gi, '').trim();
  const plain = globalThis.HhrSharedUtils.plain;
  const shortName = raw => globalThis.HhrFichaProfessionalName?.short(raw) ?? String(raw || '').trim().replace(/\s+/g, ' ');
  const EXACT_DAY = /^(\d{2}-\d{2}-\d{4})\b/;
  const CLOCK_MINUTE = /^(\d{2}):(\d{2})$/;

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
    if (!names.length || !/^\d{1,2}:\d{2}$/.test(time)) return null;
    const titleDay = EXACT_DAY.exec(byline?.getAttribute('title') || '')?.[1] || '';
    const exactDay = EXACT_DAY.test(day) ? day : titleDay;
    return { day, exactDay, time: time.padStart(5, '0'), author: names.join(' · ') };
  }

  function sameAuthor(noteAuthor, shownAuthor) {
    const a = plain(noteAuthor), b = plain(shownAuthor);
    if (!a || !b) return false;
    if (a === b || plain(shortName(noteAuthor)) === b) return true;
    const at = a.split(' '), bt = b.split(' ');
    return at.length > bt.length && bt.length >= 2 && at[0] === bt[0] &&
      at.slice(-bt.length + 1).join(' ') === bt.slice(1).join(' ');
  }

  function minuteStamp(day, time) {
    const dm = EXACT_DAY.exec(day || ''), tm = CLOCK_MINUTE.exec(time || '');
    if (!dm || !tm) return null;
    const [dd, mm, yyyy] = dm[1].split('-').map(Number);
    return Math.floor(Date.UTC(yyyy, mm - 1, dd, Number(tm[1]), Number(tm[2])) / 60_000);
  }

  function resolvedDay(shown, labels) {
    if (shown.exactDay) return shown.exactDay;
    for (const [day, word] of labels) {
      if (word.toLowerCase() === shown.day) return day;
    }
    return '';
  }

  function sameDay(note, shown, labels) {
    return Boolean(note.day) && (
      note.day === shown.day ||
      (shown.exactDay && note.day === shown.exactDay) ||
      labels.get(note.day)?.toLowerCase() === shown.day
    );
  }

  function withinOneMinute(note, shown, labels) {
    const noteMin = minuteStamp(note.day, note.time);
    const shownMin = minuteStamp(resolvedDay(shown, labels), shown.time);
    return noteMin !== null && shownMin !== null && Math.abs(noteMin - shownMin) <= 1;
  }

  function hasCutControl(preview) {
    const host = preview.parentElement;
    if (!host) return false;
    if (host.querySelector('[data-hhr-note-disclosure="more"]')) return true;
    return [...host.querySelectorAll('button')].some(btn => /^(?:leer|ver)\s+m[aá]s$/i.test(btn.textContent.trim()));
  }

  // Only the complete native message is a placeholder. A longer note is clinical text.
  const emptyPreview = /^no (?:se )?presenta una (?:evolucion|valoracion) registrada para este paciente[.]?$/;

  function currentNote(preview, byline, notes) {
    if (!preview) return null;
    const { rendered, plain: literal, prefix } = reader.previewOf(preview);
    const full = notes.filter(note => note.comparable === rendered || note.comparable === literal);
    const candidates = full.length || !prefix || !hasCutControl(preview)
      ? full
      : notes.filter(note => note.comparable.startsWith(prefix));
    // Eloísa can reuse the same wording in separate notes. Use its visible signature when available.
    const shown = shownOf(byline);
    if (!shown) return candidates.length === 1 ? candidates[0] : null;
    const labels = reader.dayLabels();
    const byAuthor = candidates.filter(note => sameAuthor(note.author, shown.author));
    const exact = byAuthor.filter(note => note.time === shown.time && sameDay(note, shown, labels));
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;
    const near = byAuthor.filter(note => withinOneMinute(note, shown, labels));
    return near.length === 1 ? near[0] : null;
  }

  const profession = note => MEDICAL.test(note.role) ? 'medical' : NURSING.test(note.role) ? 'nursing' : 'other';
  const filters = { nursing:'Enfermería', medical:'Medicina', other:'Otros' };

  function professionTabs(panel, selectTab) {
    const bar = document.createElement('div');
    bar.className = 'hhr-evo-tabs';
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Evoluciones por profesión');
    const tabs = Object.entries(filters).map(([key, label], index) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.id = 'hhr-evo-tab-' + key;
      tab.textContent = label;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      tab.addEventListener('click', () => selectTab(key));
      tab.addEventListener('keydown', event => {
        const last = tabs.length - 1;
        const target = { ArrowLeft:index ? index - 1 : last, ArrowRight:index === last ? 0 : index + 1, Home:0, End:last }[event.key];
        if (!Number.isInteger(target)) return;
        event.preventDefault();
        tabs[target].focus({ preventScroll:true });
        tabs[target].click();
      });
      bar.append(tab);
      return tab;
    });
    const otherTab = tabs.find(tab => tab.id === 'hhr-evo-tab-other');
    function update(key) {
      for (const tab of tabs) {
        const active = tab.id === 'hhr-evo-tab-' + key;
        tab.tabIndex = active ? 0 : -1;
        tab.setAttribute('aria-selected', String(active));
        if (active) panel.setAttribute('aria-labelledby', tab.id);
      }
    }
    function setOtherBadge(hasProtocol) {
      if (!otherTab) return;
      otherTab.toggleAttribute('data-hhr-has-protocol', Boolean(hasProtocol));
      if (hasProtocol) otherTab.title = 'Otros profesionales y protocolo operatorio del episodio';
      else otherTab.removeAttribute('title');
    }
    return { bar, update, setOtherBadge };
  }

  // Keep text selection and scroll anchors on identical background refreshes.
  function sameRow(a, b) {
    return a === b || (a.id === b.id && a.instant === b.instant && a.day === b.day && a.time === b.time &&
      a.role === b.role && a.author === b.author && a.text === b.text);
  }

  function noteRow(note,episode) {
    const item = document.createElement('article');
    item.setAttribute('data-hhr-evo-stack-note', profession(note));
    globalThis.HhrFichaNews?.register?.(item,episode,note.instant);
    const head = document.createElement('header');
    const role = document.createElement('strong');
    role.textContent = roleWord(note.role);
    const when = document.createElement('span');
    when.textContent = [note.time, note.author].filter(Boolean).join(' · ');
    if (note.day) when.title = note.day + ' ' + note.time;
    head.append(role, when);
    item.append(head, reader.noteBody(note.text));
    return item;
  }

  function create({ readNotes, currentEpisode = () => episodeOf(location), onOtherVisible } = {}) {
    const stack = document.createElement('section');
    stack.setAttribute('data-hhr-evo-stack', '');
    stack.setAttribute('aria-label', 'Evoluciones del resumen');
    stack.id = 'hhr-evo-panel';
    stack.tabIndex = 0;
    stack.title = '↑ y ↓ recorren las notas · Intro amplía la lectura · Escape restaura el tamaño';
    stack.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown Enter Escape');
    let expandedCard;
    const collapse = () => {
      expandedCard?.removeAttribute('data-hhr-evo-tall');
      expandedCard = null;
    };
    stack.addEventListener('keydown', event => {
      if (event.target !== stack || event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;

      const card = stack.parentElement;
      if (!card || String(currentEpisode()) !== String(episode)) return;
      if (event.key === 'Enter' || (event.key === 'Escape' && expandedCard)) {
        event.preventDefault();
        event.stopPropagation();
        if (expandedCard) collapse();
        else {
          expandedCard = card;
          card.setAttribute('data-hhr-evo-tall', '');
        }
        return;
      }
      if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
      const edge = card.querySelector(':scope > .MuiCardHeader-root')?.getBoundingClientRect().bottom ??
        card.getBoundingClientRect().top;
      const forward = event.key === 'ArrowDown';
      const target = boundaryNote(rect => forward ? rect.top > edge + 2 : rect.top >= edge - 2, forward);
      event.preventDefault();
      if (target) card.scrollTop += target.top - edge;
      else card.scrollTop = forward ? card.scrollHeight : 0;
    });
    const otherHost = document.createElement('div');
    otherHost.className = 'hhr-evo-other-slot';
    const layout = globalThis.HhrFichaMarks.owner('evolution-layout');
    let filter = '', drawnFilter = '';
    const scroll = new Map();
    const articles = new Map();
    // The reader inserts articles in chronological display order, even for unsorted input.
    function boundaryNote(isPast, forward = true) {
      const ordered = [...articles.keys()];
      let low = 0, high = ordered.length, target = null;
      while (low < high) {
        const mid = (low + high) >>> 1;
        const note = ordered[mid];
        const rect = articles.get(note).getBoundingClientRect();
        const past = isPast(rect);
        if (past === forward) target = {note, top:rect.top};
        if (past) high = mid;
        else low = mid + 1;
      }
      return target;
    }
    function renderRows(rows) {
      const all = filter === 'other' && otherHost.childElementCount ? [otherHost, ...rows] : rows;
      if (!stack.childElementCount) { stack.replaceChildren(...all); return; }
      const retained = new Set(all);
      for (const child of [...stack.children]) if (!retained.has(child)) child.remove();
      let next = stack.firstElementChild;
      for (const row of all) {
        if (row === next) next = next.nextElementSibling;
        else stack.insertBefore(row, next);
      }
    }
    function readingAnchor(card, header) {
      if (stack.parentElement !== card || drawnFilter !== filter || !card.scrollTop || !articles.size) return null;
      const edge = (header || card).getBoundingClientRect()[header ? 'bottom' : 'top'];
      return boundaryNote(rect => rect.bottom > edge);
    }
    const tabs = professionTabs(stack, next => {
      if (filter === next || !episode || !stack.isConnected || String(currentEpisode()) !== String(episode)) return;
      const card = stack.parentElement;
      scroll.set(filter, card.scrollTop);
      filter = next;
      refresh(episode);
      card.scrollTop = scroll.get(next) || 0;
    });
    const marks = globalThis.HhrFichaMarks.owner('evolution-stack');
    const desktop = globalThis.matchMedia?.('(min-width:1100px)');
    let episode = null, key = '', request = 0, notes = null, drawn = [], drawnDay = '';

    let failed = false, drawnMessage = '';
    let stopDayWatch = null;
    const updateDay = () => {
      if (episode && stack.isConnected && drawnDay !== reader.hospitalDay()) refresh(episode);
    };

    function detach() {
      collapse();
      stopDayWatch?.();
      stopDayWatch = null;
      window.removeEventListener('focus', updateDay);
      tabs.bar.remove();
      otherHost.remove();
      stack.remove();
      scroll.clear();
      articles.clear();
      filter = '';
      drawnFilter = '';
      marks.clear();
      drawn = [];
    }

    function resetEpisode(next) {
      detach();
      tabs.setOtherBadge(false);
      request++;
      stack.removeAttribute('data-hhr-evo-refreshing');
      episode = next; key = ''; notes = null; failed = false;
    }
    function clear() {
      resetEpisode(null);
      otherHost.replaceChildren();
      layout.clear();
    }

    async function read(encounter) {
      const turn = ++request;
      stack.setAttribute('data-hhr-evo-refreshing', '');
      let answer;
      try { answer = await readNotes(encounter, DAYS); } catch { answer = null; }
      if (turn === request) stack.removeAttribute('data-hhr-evo-refreshing');
      if (turn !== request || encounter !== episode || String(currentEpisode()) !== String(encounter)) return;
      // A failed reload must not keep suppressing the current native record with a previous projection.
      notes = null;
      if (answer?.ok && !answer.error && String(answer.encId) === String(encounter) && Array.isArray(answer.notes)) {
        notes = reader.partition(answer.notes).evolutions.filter(note => !note.crossedOut && note.text).map(note => (
          { ...note, comparable: reader.comparePlain(note.text) }
        ));
      }
      failed = notes === null;
      refresh(encounter);
    }

    function reload(encounter = episode) {
      if (!encounter || String(encounter) !== String(episode)) return;
      void read(encounter);
    }

    function prepareColumns(encounter) {
      const summary = encounter && desktop?.matches !== false && typeof readNotes === 'function' ? globalThis.HhrEloisaMap.evolutionCardOf(document) : null;
      const blocks = summary?.querySelectorAll(':scope > .MuiCardContent-root');
      const content = blocks?.length === 1 ? blocks[0] : null;
      // Reserve the desktop columns before the history resolves, including when the native note stands alone.
      const round = content && summary.closest('[data-hhr-round="note"]');
      layout.begin();
      if (round) layout.set(round.closest('[data-hhr-round="frame"]'), 'data-hhr-round-clinical', '');
      const title = round && summary.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title');
      if (/^Evolución(?: clínica)?$/i.test(title?.textContent.trim())) layout.set(title, 'data-hhr-evo-clinical-title', '');
      layout.end();
      return { summary, content, round };
    }

    function refresh(encounter, prepared) {
      if (encounter !== episode) resetEpisode(encounter);
      const { summary, content, round } = prepared || prepareColumns(encounter);
      if (!round) { detach(); return; }
      const caption = summary.querySelector(select.evolutionCaption);
      const preview = caption || summary.querySelector(select.evolutionStandaloneText);
      const byline = summary.querySelector(select.cardByline);
      const wanted = JSON.stringify([byline?.textContent, preview?.innerHTML]);
      if (wanted !== key) { key = wanted; void read(encounter); }
      const editing = content.querySelector('form,input,textarea,[contenteditable],[role="textbox"]');
      const header = summary.querySelector(':scope > .MuiCardHeader-root');
      const nativeHead = summary.querySelector(':scope > [data-hhr-evo-native-head]');
      const readable = preview && !editing && !summary.hasAttribute('data-hhr-instrument-current');
      const placeholder = readable && !preview.querySelector('button,a,[role="button"]') && emptyPreview.test(plain(preview.textContent));
      // Never replace a real native note with an empty state or a failed projection.
      if (!notes && !failed) { detach(); return; }
      if (!notes?.length && (!placeholder || !header)) { detach(); return; }
      const history = notes || [];
      const primary = readable && !placeholder ? currentNote(preview, byline, history) : null;
      const nativeRole = readable && !placeholder && !primary && nativeHead?.querySelector('header strong')?.textContent;
      const nativeGroup = nativeRole && profession({role:nativeRole});
      if (header && !filter) {
        const preferred = isNursingFicha(location) ? 'nursing' : 'medical';
        filter = primary ? profession(primary) : nativeGroup || preferred;
        if (!primary && !nativeGroup && history.length && !history.some(note => profession(note) === preferred)) {
          filter = profession(history[0]);
        }
      }
      if (header && tabs.bar.parentElement !== header) {
        header.append(tabs.bar);
        stack.setAttribute('role', 'tabpanel');
        tabs.update(filter);
      } else if (!header) {
        tabs.bar.remove();
        stack.removeAttribute('role');
        stack.removeAttribute('aria-labelledby');
        filter = '';
      }
      // A headerless card has no profession controls. Keep the other groups accessible there.
      const chosen = !filter ? choose(history, { nursing: isNursingFicha(location), primary })
        : history.filter(note => profession(note) === filter);
      const hideNative = primary || placeholder || (nativeGroup && filter && filter !== nativeGroup);
      const showNative = readable && !hideNative;
      const hasOtherSlot = filter === 'other' && otherHost.childElementCount > 0;
      const message = chosen.length || showNative ? '' : failed
        ? 'No se pudo consultar el historial.'
        : hasOtherSlot ? 'Sin evoluciones de otros profesionales en los últimos ' + DAYS + ' días.'
        : 'Sin evoluciones en los últimos ' + DAYS + ' días.';
      const today = reader.hospitalDay();
      let anchor;
      if (drawnMessage !== message || drawnFilter !== filter || drawnDay !== today ||
          (hasOtherSlot !== (otherHost.parentElement === stack)) ||
          chosen.length !== drawn.length || chosen.some((note, index) => !sameRow(note, drawn[index]))) {
        if (header && drawnFilter && drawnFilter !== filter) tabs.update(filter);
        anchor = readingAnchor(summary, header);
        const prior = new Map();
        if (drawnFilter === filter) {
          for (const [note, row] of articles) if (note.id) prior.set(note.id, {note, row});
        }
        drawnFilter = filter;
        articles.clear();
        if (chosen.length) renderRows(reader.datedRows(chosen, note => {
          const previous = prior.get(note.id);
          const row = previous && sameRow(note, previous.note) ? previous.row : noteRow(note,episode);
          prior.delete(note.id);
          articles.set(note, row);
          return row;
        }, today));
        else if (message) {
          const empty = document.createElement('p');
          empty.className = 'hhr-evo-empty';
          empty.textContent = message;
          stack.replaceChildren(...(hasOtherSlot ? [otherHost, empty] : [empty]));
        } else stack.replaceChildren(...(hasOtherSlot ? [otherHost] : []));
        drawnMessage = message;
        drawnDay = today;
        drawn = chosen;
      }
      if (expandedCard && expandedCard !== summary) collapse();
      if (stack.previousElementSibling !== content) content.after(stack);
      if (hasOtherSlot && otherHost.isConnected) onOtherVisible?.();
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
      // A signed note may reach the card before the history. Keep it only in its own group.
      if (showNative && !nativeGroup && filter) marks.set(content, 'data-hhr-evo-unfiltered', '');
      if (hideNative) {
        const duplicate = 'data-hhr-evo-duplicate';
        marks.set(content, 'data-hhr-evo-current-content', '');
        marks.set(caption ? caption.parentElement : preview, duplicate, '');
        marks.set(byline, duplicate, '');
        marks.set(nativeHead, duplicate, '');
        const label = content.querySelector(':scope > p.MuiTypography-root:first-child');
        if (label !== preview && /^(?:evoluci[oó]n|valoraci[oó]n):?$/i.test(label?.textContent.trim() || '')) {
          marks.set(label, duplicate, '');
        }
      } else if (nativeHead && stack.firstElementChild?.matches('.hhr-evo-day') &&
          stack.firstElementChild.textContent === nativeHead.querySelector('.hhr-evo-day')?.textContent) {
        marks.set(stack.firstElementChild, 'data-hhr-evo-duplicate', '');
      }
      marks.end();
      if (anchor) {
        const matches = chosen.filter(note => sameRow(note, anchor.note));
        if (matches.length === 1) summary.scrollTop += articles.get(matches[0]).getBoundingClientRect().top - anchor.top;
      }
    }

    const otherSlot = () => (desktop?.matches !== false ? otherHost : null);
    return { refresh, prepareColumns, reload, clear, otherSlot, setOtherBadge: tabs.setOtherBadge };
  }

  globalThis.HhrFichaEvolutionStack = Object.freeze({ create, choose, profession });
})();
