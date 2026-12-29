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
 *   Forgotten when the same draft is confirmed or discarded, and after 24 hours.
 * - Personal reminders (owner, 29-11-2026): a text, the bed and the time, for one patient. Any page of Eloísa asks
 *   which are due and says them inside the page; no notification of the system (no new permission). Forgotten when
 *   marked done, and a week after their time.
 * - The cards folded in the summary (owner, 29-11-2026): which sections read as one line, for every patient.
 */
(root => {
  'use strict';
  const STORE = 'hhr-ficha-memory-v1';
  const VISIT_MS = 30 * 864e5, DRAFT_MS = 864e5, MAX_VISITS = 300, MAX_DRAFTS = 30, MAX_PRINTS = 400, MAX_TEXT = 20000;
  const MAX_DISCHARGE_FIELDS = 24, MAX_DISCHARGE_TOTAL = 80000;
  const REMINDER_MS = 7 * 864e5, REMINDER_AHEAD_MS = 14 * 864e5, MAX_REMINDERS = 100, SNOOZE_MS = 15 * 60000;
  const FICHA = /^https:\/\/fichamedico\.rayensalud\.cl\//;
  // Asked from any page of Eloísa: the reminders that are due or pending, and marking one done or later.
  const ANY_PAGE = new Set(['due', 'allReminders', 'done', 'later', 'folds', 'fold']);
  const SECTION = /^[a-zA-Z]{3,48}EntrySection$/;
  const PRINT = /^[0-9a-z]{6,16}$/;
  const CONTEXT_SCOPE = /^(?:amend|referral|surgery|handoff|alert)$/;
  const userError = message => Object.assign(new Error(message), { user: true });

  function create({ chrome, resolveSession, authorize = async () => false, crypto = root.crypto, now = () => Date.now() } = {}) {
    let chain = Promise.resolve();
    const locked = task => { const run = chain.then(task, task); chain = run.catch(() => {}); return run; };
    const read = async () => (await chrome.storage.local.get(STORE))[STORE] || { people: {} };
    const write = store => chrome.storage.local.set({ [STORE]: store });

    async function personOf(sender) {
      const session = await resolveSession({ sender, maxAgeMs: 4_000 });
      const id = session?.info?.practitionerId;
      if (session?.error || id === undefined || id === null || id === '') throw userError('Sin sesión de Eloísa.');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hhr-ficha-memory:' + id));
      return 'p' + Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    }
    // Old visits and drafts go, and each list keeps its newest entries only.
    function prune(entry, at) {
      let removed = false;
      const keep = (map, age, max) => {
        const list = Object.entries(map || {});
        const kept = list.filter(([, value]) => at - value.at < age)
          .sort((a, b) => b[1].at - a[1].at).slice(0, max);
        if (kept.length !== list.length) removed = true;
        return Object.fromEntries(kept);
      };
      entry.visits = keep(entry.visits, VISIT_MS, MAX_VISITS);
      entry.drafts = keep(entry.drafts, DRAFT_MS, MAX_DRAFTS);
      entry.dischargeDrafts = keep(entry.dischargeDrafts, DRAFT_MS, MAX_DRAFTS);
      entry.contextDrafts = keep(entry.contextDrafts, DRAFT_MS, MAX_DRAFTS);
      const rawRem = Object.entries(entry.reminders || {});
      const keptRem = rawRem.filter(([, item]) => at - item.at < REMINDER_MS)
        .sort((a, b) => a[1].at - b[1].at).slice(0, MAX_REMINDERS);
      if (keptRem.length !== rawRem.length) removed = true;
      entry.reminders = Object.fromEntries(keptRem);
      return { entry, removed };
    }
    function mergeDischargeFields(existing, incoming) {
      const merged = { ...(existing || {}) };
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return merged;
      for (const [rawKey, rawVal] of Object.entries(incoming)) {
        const key = String(rawKey || '').trim().slice(0, 120);
        if (!key) continue;
        if (rawVal === null || rawVal === '') { delete merged[key]; continue; }
        const rawText = typeof rawVal === 'string' ? rawVal : String(rawVal?.text || '');
        const text = rawText.slice(0, MAX_TEXT);
        if (!text.trim()) { delete merged[key]; continue; }
        const step = typeof rawVal === 'object' ? String(rawVal.step || '').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
        const label = typeof rawVal === 'object' ? String(rawVal.label || '').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
        merged[key] = { text, ...(step && { step }), ...(label && { label }) };
      }
      const kept = {};
      let total = 0;
      for (const [key, item] of Object.entries(merged).slice(0, MAX_DISCHARGE_FIELDS)) {
        if (total + item.text.length > MAX_DISCHARGE_TOTAL) continue;
        total += item.text.length;
        kept[key] = item;
      }
      return kept;
    }
    const change = (person, task) => locked(async () => {
      const store = await read(), at = now();
      const { entry } = prune(store.people[person] || {}, at);
      const result = task(entry, at);
      store.people[person] = entry;
      await write(store);
      return result;
    });
    // Pure reads avoid writing hhr-ficha-memory-v1 back to storage unless pruning expired stale records (DEC-099).
    const readOnly = (person, task) => locked(async () => {
      const store = await read(), at = now();
      const raw = store.people[person];
      if (!raw) return task({ visits: {}, drafts: {}, dischargeDrafts: {}, contextDrafts: {}, reminders: {}, folds: [] }, at);
      const { entry, removed } = prune(raw, at);
      const result = task(entry, at);
      if (removed) {
        store.people[person] = entry;
        await write(store);
      }
      return result;
    });

    const view = (id, item) => ({ id, bed: item.bed, text: item.text, at: item.at, path: item.path });
    async function handle(message, sender) {
      const encId = String(message?.encId || '');
      if (ANY_PAGE.has(message?.action)) {
        if (!FICHA.test(sender?.tab?.url || '')) throw userError('Solo desde Eloísa.');
      } else if (!/^\d{1,16}$/.test(encId) || root.HhrEloisaMap.episodeOf(sender?.tab?.url) !== encId || !(await authorize(sender, encId))) {
        throw userError('Esta pestaña no tiene abierta la ficha de ese paciente.');
      }
      const person = await personOf(sender);
      if (['keep','draft','forget'].includes(message.action) && message.owner && message.owner !== person)
        throw userError('La sesión de este borrador cambió.');
      // Never accept a tab identity from the page. Legacy single-slot drafts remain recoverable.
      const slot = Number.isInteger(sender.tab?.id) ? encId + ':' + sender.tab.id : encId;
      const versions = entry => Object.entries(entry.drafts)
        .filter(([key]) => key === encId || key.startsWith(encId + ':'))
        .sort((a,b) => b[1].at - a[1].at);
      switch (message.action) {
        // What the last visit saw, without changing it: the page marks what it shows now and is not among it.
        case 'peek': return readOnly(person, entry => {
          const visit = entry.visits[encId];
          return { previous: visit ? { at: visit.at, prints: visit.prints } : null };
        });
        case 'seen': return change(person, (entry, at) => {
          const prints = [...new Set((Array.isArray(message.prints) ? message.prints : []).map(String).filter(print => PRINT.test(print)))]
            .slice(0, MAX_PRINTS);
          entry.visits[encId] = { at, prints };
          return {};
        });
        case 'draft': return readOnly(person, entry => {
          const candidates = versions(entry);
          const draft = entry.drafts[slot] || candidates[0]?.[1] || null;
          const other = candidates.some(([key,item]) => key !== slot && key !== encId && item.text !== entry.drafts[slot]?.text);
          return { draft, ...(message.bind && {owner:person, other}) };
        });
        case 'keep': return change(person, (entry, at) => {
          const text = String(message.text || '').slice(0, MAX_TEXT);
          const id = typeof message.id === 'string' && /^[a-f\d-]{36}$/.test(message.id) ? message.id : undefined;
          if (text.trim()) entry.drafts[slot] = { at, text, ...(id && { id }) }; else delete entry.drafts[slot];
          return {};
        });
        case 'forget': return change(person, entry => {
          const target = entry.drafts[slot] ? slot : versions(entry)[0]?.[0];
          if (target && (message.id === undefined ? !entry.drafts[target].id : entry.drafts[target].id === message.id))
            delete entry.drafts[target];
          return {};
        });
        case 'dischargeDraft': return readOnly(person, entry => ({ draft: entry.dischargeDrafts[encId] || null }));
        case 'keepDischarge': return change(person, (entry, at) => {
          const fields = mergeDischargeFields(entry.dischargeDrafts[encId]?.fields, message.fields);
          if (Object.keys(fields).length) entry.dischargeDrafts[encId] = { at, fields };
          else delete entry.dischargeDrafts[encId];
          return {};
        });
        case 'forgetDischarge': return change(person, entry => {
          delete entry.dischargeDrafts[encId];
          return {};
        });
        // Scoped local drafts for Enmendar, Interconsulta, Quirúrgica, Entrega de turno and Alertas (DEC-079).
        case 'contextDraft': {
          const scope = String(message.scope || '');
          if (!CONTEXT_SCOPE.test(scope)) throw userError('Ámbito de borrador desconocido.');
          const bucketKey = encId + '::' + scope;
          return readOnly(person, entry => ({ draft: entry.contextDrafts[bucketKey] || null }));
        }
        case 'keepContext': {
          const scope = String(message.scope || '');
          if (!CONTEXT_SCOPE.test(scope)) throw userError('Ámbito de borrador desconocido.');
          const bucketKey = encId + '::' + scope;
          return change(person, (entry, at) => {
            const incoming = message.fields !== undefined
              ? message.fields
              : { main: { text: String(message.text || '') } };
            const fields = mergeDischargeFields(entry.contextDrafts[bucketKey]?.fields, incoming);
            if (Object.keys(fields).length) entry.contextDrafts[bucketKey] = { at, fields };
            else delete entry.contextDrafts[bucketKey];
            return {};
          });
        }
        case 'forgetContext': {
          const scope = String(message.scope || '');
          if (!CONTEXT_SCOPE.test(scope)) throw userError('Ámbito de borrador desconocido.');
          const bucketKey = encId + '::' + scope;
          return change(person, entry => {
            delete entry.contextDrafts[bucketKey];
            return {};
          });
        }
        case 'remind': return change(person, (entry, at) => {
          const text = String(message.text || '').replace(/\s+/g, ' ').trim().slice(0, 200), when = Number(message.at);
          if (!text || !Number.isFinite(when) || when < at - 60000 || when > at + REMINDER_AHEAD_MS) throw userError('Escribe qué recordar y cuándo.');
          const id = 'r' + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
          const path = new URL(sender.tab.url).pathname;
          entry.reminders[id] = { encId, bed: String(message.bed || '').trim().slice(0, 24), text, at: when, path };
          return { reminder: view(id, entry.reminders[id]) };
        });
        case 'reminders': return readOnly(person, entry => ({ reminders: Object.entries(entry.reminders)
          .filter(([, item]) => item.encId === encId).map(([id, item]) => view(id, item)) }));
        case 'allReminders': return readOnly(person, (entry, at) => ({
          reminders: Object.entries(entry.reminders)
            .map(([id, item]) => ({ ...view(id, item), encId: item.encId, due: item.at <= at })),
        }));
        case 'due': return readOnly(person, (entry, at) => {
          const all = Object.entries(entry.reminders);
          const reminders = all.filter(([, item]) => item.at <= at).map(([id, item]) => view(id, item));
          if (!message.withNext) return { reminders };
          let nextDueAt = null;
          for (const [, item] of all) if (item.at > at && (nextDueAt === null || item.at < nextDueAt)) nextDueAt = item.at;
          return { reminders, nextDueAt };
        });
        case 'done': return change(person, entry => { delete entry.reminders[String(message.id || '')]; return {}; });
        case 'folds': return readOnly(person, entry => ({ folds: entry.folds || [] }));
        case 'fold': return change(person, entry => {
          const section = String(message.id || '');
          if (!SECTION.test(section)) throw userError('Sección desconocida.');
          const folds = new Set(entry.folds || []);
          if (message.text === 'folded') folds.add(section); else folds.delete(section);
          entry.folds = [...folds].slice(0, 40);
          return { folds: entry.folds };
        });
        case 'later': return change(person, (entry, at) => {
          const item = entry.reminders[String(message.id || '')];
          if (item) item.at = at + SNOOZE_MS;
          return {};
        });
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
