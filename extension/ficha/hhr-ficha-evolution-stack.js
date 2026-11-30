/**
 * The Evolución card of the Resumen as a stack of notes (owner, 29-11-2026). The card keeps the height of the handoff
 * and the alerts beside it; a brief note left most of it empty. Under Eloísa's own note, the view lists the last note
 * of the other profession (the physician's in the nursing ficha, the nurse's in the medical one), then the earlier
 * notes of every profession, the latest first, as many as the free height holds. «Ver evoluciones» opens them all.
 *
 * The notes are the ones the reader of «Ver evoluciones» reads (ficha/ficha-evolution-notes.js, the last 14 days),
 * read once per note of the card. Read only. The list is a block of the view after Eloísa's content; her note, its
 * byline and its actions stay hers.
 */
(() => {
  'use strict';
  const DAYS = 14, MOST = 8;
  const MEDICAL = /^m[eé]dic/i, NURSING = /enfermer/i;
  const hospitalDay = new Intl.DateTimeFormat('es-CL', { timeZone:'Pacific/Easter', day:'2-digit', month:'2-digit', year:'numeric' });
  const dayOf = instant => hospitalDay.format(instant).replace(/\//g, '-');
  // «hoy», «ayer» or the date, as every byline of the ficha (DEC-007).
  const dayWord = (day, now = Date.now()) => day === dayOf(now) ? 'hoy' : day === dayOf(now - 864e5) ? 'ayer' : day;
  // The role of a note, short: «Enfermera(o)» reads «Enfermería».
  const roleWord = role => MEDICAL.test(role) ? 'Médico' : NURSING.test(role) ? 'Enfermería' : String(role || '').replace(/\([oa]\)/gi, '').trim();
  const plain = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  /** The notes to list under the card's own note: the other profession's last, then the rest, the latest first. */
  function choose(notes, { nursing, shown, hidePrimary = false }) {
    const other = nursing ? MEDICAL : NURSING, own = nursing ? NURSING : MEDICAL;
    const open = notes.filter(note => !note.crossedOut && String(note.text || '').trim());
    // Eloísa's note of the card: the one its byline names, or else the latest of its own profession.
    const mine = hidePrimary ? null : open.find(note => shown && note.time === shown.time && plain(note.author) === plain(shown.author)) ||
      open.find(note => own.test(note.role));
    const rest = open.filter(note => note !== mine);
    const first = rest.find(note => other.test(note.role));
    return (first ? [first, ...rest.filter(note => note !== first)] : rest).slice(0, MOST);
  }

  /** «hoy · 22:13 · Constanza Salinas», the byline the view gives the card, read back. */
  function shownOf(card) {
    const label = card?.querySelector('[data-hhr-update-label]')?.getAttribute('data-hhr-update-label') || '';
    const parts = label.split(' · ');
    return parts.length >= 3 && /^\d{1,2}:\d{2}$/.test(parts[1]) ? { time:parts[1].padStart(5, '0'), author:parts.slice(2).join(' · ') } : null;
  }

  function create({ readNotes } = {}) {
    const stack = document.createElement('section');
    stack.setAttribute('data-hhr-evo-stack', '');
    stack.setAttribute('aria-label', 'Evoluciones anteriores');
    let episode = null, key = '', asked = '', notes = null, drawn = '', card = null;

    function draw(chosen) {
      const signature = chosen.map(note => note.id || note.instant).join(',');
      if (signature === drawn) return;
      drawn = signature;
      stack.replaceChildren(...chosen.map(note => {
        const item = document.createElement('article');
        item.setAttribute('data-hhr-evo-stack-note', MEDICAL.test(note.role) ? 'medical' : NURSING.test(note.role) ? 'nursing' : 'other');
        const head = document.createElement('header');
        const role = document.createElement('strong');
        role.textContent = roleWord(note.role);
        const when = document.createElement('span');
        when.textContent = [dayWord(note.day), note.time, note.author].filter(Boolean).join(' · ');
        if (note.day) when.title = note.day + ' ' + note.time;
        head.append(role, when);
        const text = document.createElement('p');
        text.textContent = note.text;
        item.append(head, text);
        return item;
      }));
    }
    function clear() {
      stack.remove();
      card?.removeAttribute('data-hhr-evo-stacked');
      card = null; drawn = '';
    }
    async function read(encounter, wanted) {
      asked = wanted;
      let answer = null;
      try { answer = await readNotes(encounter, DAYS); } catch { answer = null; }
      if (asked !== wanted || episode !== encounter) return;
      const reader = globalThis.HhrFichaEvolutionReader;
      // Scores (Braden, caídas) are not evolutions: the reader lists them apart.
      notes = answer?.ok && String(answer.encId) === String(encounter) && Array.isArray(answer.notes) && reader ?
        reader.partition(answer.notes).evolutions : [];
      key = wanted;
      refresh(encounter);
    }

    /** `encounter` is the open episode in the compact theme, or null. */
    function refresh(encounter) {
      if (encounter !== episode) { clear(); episode = encounter; notes = null; key = ''; asked = ''; }
      const summary = encounter && typeof readNotes === 'function' ? document.getElementById('evolution') : null;
      const content = summary?.querySelector(':scope > .MuiCardContent-root');
      if (!content || !summary.closest('[data-hhr-round="note"]')) { clear(); return; }
      // Read again when the card shows another note: a new evolution changes what is earlier.
      const shown = shownOf(summary), wanted = encounter + '|' + (shown ? shown.time + shown.author : '');
      if (wanted !== key) { if (asked !== wanted) void read(encounter, wanted); if (!notes) return; }
      const hidePrimary = summary.hasAttribute('data-hhr-instrument-current');
      const chosen = choose(notes || [], { nursing: /\/encounter-list-nurse\//.test(location.pathname), shown, hidePrimary });
      if (!chosen.length) { clear(); return; }
      if (card !== summary) { card?.removeAttribute('data-hhr-evo-stacked'); card = summary; drawn = ''; }
      card.setAttribute('data-hhr-evo-stacked', '');
      if (stack.previousElementSibling !== content) content.after(stack);
      draw(chosen);
    }

    return { refresh, clear };
  }

  globalThis.HhrFichaEvolutionStack = Object.freeze({ create, choose });
})();
