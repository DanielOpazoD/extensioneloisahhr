/**
 * Nursing templates in the service worker (owner, 28-11-2026).
 *
 * Whose templates: the professional signed in to Eloísa in the tab that asks (resolveSession → practitionerId),
 * kept here only as a hash. On a shared computer each nurse sees her own: another Eloísa user, other templates.
 *
 * Where: with her individual HHR account linked on this computer, in HHR's Firestore (nurse_templates/{uid}/items),
 * with a copy here so they open at once and survive a slow network; without an account, only on this computer.
 * Linking uploads what was kept on this computer. A write the network refused waits here and goes with the next
 * read; a session HHR no longer accepts keeps the copy and asks to sign in again, it never deletes.
 *
 * The password arrives only from the extension's own sign-in page (plantillas-login.html), never from Eloísa's
 * page, goes to Firebase and is not kept. What is kept is Firebase's refresh token, in chrome.storage.local.
 */
(root => {
  'use strict';
  const STORE = 'hhr-nurse-templates-v1';
  const SYNC_WAIT_MS = 8000;
  // A message written for the nurse: the route passes it on as is; anything else becomes a general one.
  const userError = message => Object.assign(new Error(message), { user: true });

  function create({ chrome, resolveSession, client, model = root.HhrNurseTemplatesModel, crypto = root.crypto,
    now = () => new Date(), loginPage = 'plantillas-login.html' } = {}) {
    let chain = Promise.resolve();
    const tokens = new Map();
    // One change of the store at a time: two tabs saving at once do not lose each other's template.
    const locked = task => { const run = chain.then(task, task); chain = run.catch(() => {}); return run; };
    const readStore = async () => (await chrome.storage.local.get(STORE))[STORE] || { people: {} };
    const writeStore = store => chrome.storage.local.set({ [STORE]: store });
    const update = (person, change) => locked(async () => {
      const store = await readStore();
      const entry = store.people[person] || { account: null, items: [], pending: [], usage: {} };
      const result = await change(entry);
      store.people[person] = entry;
      await writeStore(store);
      return result;
    });
    const entryOf = async person => (await readStore()).people[person] || { account: null, items: [], pending: [], usage: {} };

    async function personOf(sender) {
      const session = await resolveSession({ sender });
      const id = session?.info?.practitionerId;
      if (session?.error || id === undefined || id === null || id === '') throw userError('Inicia sesión en Eloísa para usar tus plantillas.');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hhr-nurse-templates:' + id));
      return 'e' + Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    }

    const view = (entry, extra = {}) => ({
      linked: Boolean(entry.account), expired: Boolean(entry.account?.expired), name: entry.account?.name || '',
      items: [...entry.items].sort((a, b) => a.title.localeCompare(b.title, 'es')), usage: entry.usage || {},
      pending: entry.pending.length, syncedAt: entry.syncedAt || null, ...extra,
    });

    async function idToken(person, account) {
      const cached = tokens.get(person);
      if (cached && cached.uid === account.uid && cached.expires > Date.now() + 60_000) return cached.token;
      const fresh = await client.refresh(account.refreshToken);
      tokens.set(person, { uid: account.uid, token: fresh.idToken, expires: Date.now() + fresh.expiresIn * 1000 });
      if (fresh.refreshToken && fresh.refreshToken !== account.refreshToken) {
        await update(person, entry => { if (entry.account?.uid === account.uid) entry.account.refreshToken = fresh.refreshToken; });
      }
      return fresh.idToken;
    }

    // Writes waiting here first, then what the account holds, with the waiting ones on top.
    async function sync(person) {
      const entry = await entryOf(person);
      const account = entry.account;
      if (!account || account.expired) return view(entry);
      try {
        const token = await idToken(person, account);
        const done = [];
        for (const op of entry.pending) {
          if (op.type === 'put') await client.put(account.uid, token, op.item);
          else await client.remove(account.uid, token, op.id);
          done.push(op);
        }
        const remote = await client.list(account.uid, token);
        return view(await update(person, current => {
          if (current.account?.uid !== account.uid) return current;
          current.pending = current.pending.filter(op => !done.some(sent => sent.seq === op.seq));
          const waiting = new Map(current.pending.map(op => [op.type === 'put' ? op.item.id : op.id, op]));
          const items = new Map(remote.map(item => [item.id, item]));
          for (const [id, op] of waiting) { if (op.type === 'put') items.set(id, op.item); else items.delete(id); }
          current.items = [...items.values()];
          current.syncedAt = now().toISOString();
          return current;
        }));
      } catch (error) {
        if (error?.auth) {
          tokens.delete(person);
          return view(await update(person, current => {
            if (current.account?.uid === account.uid) current.account.expired = true;
            return current;
          }), { error: 'HHR ya no acepta tu sesión de plantillas en este equipo. Vuelve a ingresar con tu RUT y clave HHR.' });
        }
        if (error?.denied) return view(await entryOf(person), { error: 'HHR no permitió sincronizar tus plantillas ahora; quedan guardadas en este equipo.' });
        return view(await entryOf(person), { error: 'Sin conexión con HHR: tus plantillas se guardan en este equipo y se sincronizan después.' });
      }
    }
    const syncWithin = person => Promise.race([sync(person),
      new Promise(resolve => setTimeout(() => entryOf(person).then(entry => resolve(view(entry, { slow: true }))), SYNC_WAIT_MS))]);

    async function save(person, input) {
      const existing = (await entryOf(person)).items.find(item => item.id === input?.id);
      const item = model.normalize({ ...input, id: input?.id || model.newId(crypto), createdAt: existing?.createdAt, updatedAt: now().toISOString() });
      if (!item) throw userError('La plantilla necesita un nombre y un texto (hasta ' + model.LIMITS.body + ' caracteres).');
      await update(person, entry => {
        if (!existing && entry.items.length >= model.LIMITS.count) throw userError('Llegaste al máximo de ' + model.LIMITS.count + ' plantillas.');
        entry.items = entry.items.filter(other => other.id !== item.id).concat(item);
        if (entry.account) entry.pending = entry.pending.filter(op => op.key !== item.id).concat({ type: 'put', key: item.id, seq: model.newId(crypto), item });
      });
      return { ...(await syncWithin(person)), saved: item.id };
    }

    async function remove(person, id) {
      await update(person, entry => {
        entry.items = entry.items.filter(item => item.id !== id);
        if (entry.usage) delete entry.usage[id];
        if (entry.account) entry.pending = entry.pending.filter(op => op.key !== id).concat({ type: 'delete', key: id, seq: model.newId(crypto), id });
      });
      return syncWithin(person);
    }

    // Sign in once on this computer. What this nurse kept here without an account goes up to it.
    async function signIn(person, { rut, password }) {
      const session = await client.signIn({ rut, password });
      tokens.set(person, { uid: session.uid, token: session.idToken, expires: Date.now() + session.expiresIn * 1000 });
      await update(person, entry => {
        const sameAccount = entry.account?.uid === session.uid;
        const local = entry.account && !sameAccount ? [] : entry.items;
        entry.account = { uid: session.uid, refreshToken: session.refreshToken, name: session.name || '', linkedAt: now().toISOString() };
        entry.items = local;
        entry.pending = sameAccount ? entry.pending : local.map(item => ({ type: 'put', key: item.id, seq: model.newId(crypto), item }));
      });
      return sync(person);
    }

    async function signOut(person) {
      tokens.delete(person);
      await update(person, entry => { entry.account = null; entry.items = []; entry.pending = []; entry.syncedAt = null; });
      return view(await entryOf(person));
    }

    const fromLoginPage = sender => {
      try { return new URL(sender?.url || '').href.startsWith(chrome.runtime.getURL(loginPage)); } catch (_error) { return false; }
    };

    async function handle(message, sender) {
      const person = await personOf(sender);
      switch (message.action) {
        case 'status': return view(await entryOf(person));
        case 'list': return syncWithin(person);
        case 'save': return save(person, message.item);
        case 'remove': return remove(person, String(message.id || ''));
        case 'used':
          return update(person, entry => {
            const id = String(message.id || '');
            if (!entry.items.some(item => item.id === id)) return {};
            entry.usage = entry.usage || {};
            entry.usage[id] = { count: (entry.usage[id]?.count || 0) + 1, last: now().toISOString() };
            return {};
          });
        case 'signIn':
          if (!fromLoginPage(sender)) throw userError('El ingreso a HHR se hace en la ventana de la extensión.');
          return signIn(person, { rut: message.rut, password: message.password });
        case 'signOut': return signOut(person);
        default: throw userError('Acción de plantillas desconocida.');
      }
    }

    return { handle, sync, personOf };
  }

  // The service worker's route: its own Firebase client, and the Eloísa session it already resolves.
  const forWorker = resolveSession => {
    const { handle } = create({ chrome: root.chrome, resolveSession, client: root.HhrNurseTemplatesFirebase.create() });
    return (message, sender) => handle(message, sender).then(view => ({ ...view, ok: true }),
      error => ({ ok: false, error: error?.user ? error.message : 'No se pudieron leer tus plantillas. Inténtalo de nuevo.' }));
  };

  root.HhrNurseTemplatesRuntime = Object.freeze({ create, forWorker, STORE });
})(typeof self !== 'undefined' ? self : globalThis);
