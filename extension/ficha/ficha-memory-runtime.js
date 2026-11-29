/**
 * What the ficha remembers for one professional on this computer (owner, 29-11-2026), in the service worker.
 *
 * Whose: the professional signed in to Eloísa in the tab that asks (resolveSession → practitionerId), kept only as
 * a hash. On a shared computer each one sees only what is theirs: another Eloísa user, nothing remembered.
 * Which episode: the one the asking tab has open, as for every per-episode read.
 *
 * - The last visit to a ficha: fingerprints of what it showed (short hashes the page computes, never its text),
 *   so the next visit can mark what is new. Forgotten after 30 days.
 * - The draft of an evolution being written: its text, so that a closed or reloaded window can give it back.
 *   Forgotten when the note is saved, when it is discarded, and after 24 hours.
 */
(root => {
  'use strict';
  const STORE = 'hhr-ficha-memory-v1';
  const EPISODE = /\/dashboard\/encounter-list(?:-nurse)?\/(\d{1,16})(?:[/?#]|$)/;
  const VISIT_MS = 30 * 864e5, DRAFT_MS = 864e5, MAX_VISITS = 300, MAX_DRAFTS = 30, MAX_PRINTS = 400, MAX_TEXT = 20000;
  const PRINT = /^[0-9a-z]{6,16}$/;
  const userError = message => Object.assign(new Error(message), { user: true });

  function create({ chrome, resolveSession, authorize = async () => false, crypto = root.crypto, now = () => Date.now() } = {}) {
    let chain = Promise.resolve();
    const locked = task => { const run = chain.then(task, task); chain = run.catch(() => {}); return run; };
    const read = async () => (await chrome.storage.local.get(STORE))[STORE] || { people: {} };
    const write = store => chrome.storage.local.set({ [STORE]: store });

    async function personOf(sender) {
      const session = await resolveSession({ sender });
      const id = session?.info?.practitionerId;
      if (session?.error || id === undefined || id === null || id === '') throw userError('Sin sesión de Eloísa.');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hhr-ficha-memory:' + id));
      return 'p' + Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    }
    // Old visits and drafts go, and each list keeps its newest entries only.
    function prune(entry, at) {
      const keep = (map, age, max) => Object.fromEntries(Object.entries(map || {}).filter(([, value]) => at - value.at < age)
        .sort((a, b) => b[1].at - a[1].at).slice(0, max));
      entry.visits = keep(entry.visits, VISIT_MS, MAX_VISITS);
      entry.drafts = keep(entry.drafts, DRAFT_MS, MAX_DRAFTS);
      return entry;
    }
    const change = (person, task) => locked(async () => {
      const store = await read(), at = now();
      const entry = prune(store.people[person] || {}, at);
      const result = task(entry, at);
      store.people[person] = entry;
      await write(store);
      return result;
    });

    async function handle(message, sender) {
      const encId = String(message?.encId || '');
      if (!/^\d{1,16}$/.test(encId) || EPISODE.exec(sender?.tab?.url || '')?.[1] !== encId || !(await authorize(sender, encId))) {
        throw userError('Esta pestaña no tiene abierta la ficha de ese paciente.');
      }
      const person = await personOf(sender);
      switch (message.action) {
        // What the last visit saw, without changing it: the page marks what it shows now and is not among it.
        case 'peek': return change(person, entry => {
          const visit = entry.visits[encId];
          return { previous: visit ? { at: visit.at, prints: visit.prints } : null };
        });
        case 'seen': return change(person, (entry, at) => {
          const prints = [...new Set((Array.isArray(message.prints) ? message.prints : []).map(String).filter(print => PRINT.test(print)))]
            .slice(0, MAX_PRINTS);
          entry.visits[encId] = { at, prints };
          return {};
        });
        case 'draft': return change(person, entry => ({ draft: entry.drafts[encId] || null }));
        case 'keep': return change(person, (entry, at) => {
          const text = String(message.text || '').slice(0, MAX_TEXT);
          if (text.trim()) entry.drafts[encId] = { at, text }; else delete entry.drafts[encId];
          return {};
        });
        case 'forget': return change(person, entry => { delete entry.drafts[encId]; return {}; });
        default: throw userError('Acción desconocida.');
      }
    }
    return { handle, personOf, STORE };
  }

  // The service worker's route: the Eloísa session and the episode check it already has.
  const forWorker = (clinical, authorize) => {
    const { handle } = create({ chrome: root.chrome, resolveSession: clinical.resolveSession, authorize });
    return (message, sender) => handle(message, sender).then(view => ({ ...view, ok: true }),
      error => ({ ok: false, error: error?.user ? error.message : 'No se pudo leer lo guardado en este equipo.' }));
  };

  root.HhrFichaMemoryRuntime = Object.freeze({ create, forWorker, STORE });
})(globalThis);
