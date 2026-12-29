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
  const SHARED_FREE_PLAN_STORE = 'hhr-free-plan-shared-v1';
  const SYNC_WAIT_MS = 8000;
  // A message written for the nurse: the route passes it on as is; anything else becomes a general one.
  const userError = message => Object.assign(new Error(message), { user: true });

  const OVERRIDE_DAYS = 60;

  function create({ chrome, resolveSession, client, model = root.HhrNurseTemplatesModel, freePlanModel = root.HhrFreePlanPresetsModel,
    crypto = root.crypto, clinical = null, authorize = () => false, now = () => new Date(), loginPage = 'plantillas-login.html' } = {}) {
    const fieldsOf = root.HhrNurseTemplatesClinical;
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
    const raceWithTimeout = (task, onTimeout) => {
      let timer = 0;
      return Promise.race([
        task,
        new Promise(resolve => { timer = setTimeout(() => { timer = 0; void onTimeout().then(resolve); }, SYNC_WAIT_MS); }),
      ]).finally(() => { if (timer) { clearTimeout(timer); timer = 0; } });
    };
    const syncWithin = person => raceWithTimeout(
      sync(person),
      () => entryOf(person).then(entry => view(entry, { slow: true }))
    );

    async function save(person, input) {
      const saved = await update(person, entry => {
        const existing = entry.items.find(item => item.id === input?.id);
        if (input?.id && !existing) throw userError('Esta plantilla ya no está en tu lista. Vuelve a abrir Mis plantillas.');
        const item = model.normalize({ ...input, id: existing?.id || model.newId(crypto), createdAt: existing?.createdAt, updatedAt: now().toISOString() });
        if (!item) throw userError('La plantilla necesita un nombre y un texto (hasta ' + model.LIMITS.body + ' caracteres).');
        if (!existing && entry.items.length >= model.LIMITS.count) throw userError('Llegaste al máximo de ' + model.LIMITS.count + ' plantillas.');
        entry.items = entry.items.filter(other => other.id !== item.id).concat(item);
        if (entry.account) entry.pending = entry.pending.filter(op => op.key !== item.id).concat({ type: 'put', key: item.id, seq: model.newId(crypto), item });
        return item.id;
      });
      return { ...(await syncWithin(person)), saved };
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
    async function signIn(person, { rut, password }, verify) {
      const session = await client.signIn({ rut, password });
      if (verify) await verify();
      tokens.set(person, { uid: session.uid, token: session.idToken, expires: Date.now() + session.expiresIn * 1000 });
      await update(person, entry => {
        const sameAccount = entry.account?.uid === session.uid;
        const local = entry.account && !sameAccount ? [] : entry.items;
        entry.account = { uid: session.uid, refreshToken: session.refreshToken, name: session.name || '', linkedAt: now().toISOString() };
        entry.items = local;
        entry.pending = sameAccount ? entry.pending : local.map(item => ({ type: 'put', key: item.id, seq: model.newId(crypto), item }));
      });
      const result = await sync(person);
      void syncSharedFreePlan(person).catch(() => {});
      return result;
    }

    const presetModel = () => freePlanModel || root.HhrFreePlanPresetsModel;
    const readSharedStore = async () => {
      const raw = (await chrome.storage.local.get(SHARED_FREE_PLAN_STORE))[SHARED_FREE_PLAN_STORE];
      return {
        items: Array.isArray(raw?.items) ? raw.items : [],
        pending: Array.isArray(raw?.pending) ? raw.pending : [],
        syncedAt: raw?.syncedAt || null,
      };
    };
    const updateShared = change => locked(async () => {
      const state = await readSharedStore();
      const result = await change(state);
      await chrome.storage.local.set({ [SHARED_FREE_PLAN_STORE]: state });
      return result;
    });
    const sharedView = (state, entry, extra = {}) => ({
      linked: Boolean(entry?.account), expired: Boolean(entry?.account?.expired), name: entry?.account?.name || '',
      items: presetModel() ? presetModel().sortPresets(state.items) : [...state.items],
      pending: state.pending.length, syncedAt: state.syncedAt || null, ...extra,
    });
    const optionalPersonOf = async sender => {
      try { return await personOf(sender); } catch { return null; }
    };

    async function syncSharedFreePlan(person) {
      const entry = person ? await entryOf(person) : null;
      const state = await readSharedStore();
      const account = entry?.account;
      if (!person || !account || account.expired || typeof client?.listSharedPresets !== 'function') return sharedView(state, entry);
      try {
        const token = await idToken(person, account);
        const done = [];
        for (const op of state.pending) {
          if (op.type === 'put') await client.putSharedPreset(token, op.item);
          else await client.removeSharedPreset(token, op.id);
          done.push(op);
        }
        const remote = await client.listSharedPresets(token);
        const next = await updateShared(current => {
          current.pending = current.pending.filter(op => !done.some(sent => sent.seq === op.seq));
          const waiting = new Map(current.pending.map(op => [op.type === 'put' ? op.item.id : op.id, op]));
          const items = new Map(remote.map(item => [item.id, item]));
          for (const [id, op] of waiting) { if (op.type === 'put') items.set(id, op.item); else items.delete(id); }
          current.items = [...items.values()];
          current.syncedAt = now().toISOString();
          return current;
        });
        return sharedView(next, await entryOf(person));
      } catch (error) {
        if (error?.auth) {
          tokens.delete(person);
          const nextEntry = await update(person, current => {
            if (current.account?.uid === account.uid) current.account.expired = true;
            return current;
          });
          return sharedView(await readSharedStore(), nextEntry, {
            error: 'Tu sesión HHR venció en este equipo. Vuelve a conectar para compartir esquemas.',
          });
        }
        if (error?.denied) {
          return sharedView(await readSharedStore(), entry, {
            error: 'HHR no permitió sincronizar esquemas compartidos ahora; quedan guardados en este equipo.',
          });
        }
        return sharedView(await readSharedStore(), entry, {
          error: 'Sin conexión con HHR: los esquemas se guardan en este equipo y se sincronizan después.',
        });
      }
    }
    const syncSharedWithin = person => raceWithTimeout(
      syncSharedFreePlan(person),
      async () => sharedView(await readSharedStore(), person ? await entryOf(person) : null, { slow: true })
    );

    async function saveSharedFreePlan(sender, input) {
      const pm = presetModel();
      if (!pm) throw userError('El módulo de esquemas compartidos no está disponible.');
      const person = await optionalPersonOf(sender);
      const entry = person ? await entryOf(person) : null;
      const existing = (await readSharedStore()).items.find(item => item.id === input?.id);
      const item = pm.normalize({
        ...input,
        id: input?.id || pm.newId(crypto),
        authorName: input?.authorName || entry?.account?.name || existing?.authorName || '',
        authorUid: input?.authorUid || entry?.account?.uid || existing?.authorUid || '',
        createdAt: existing?.createdAt,
        updatedAt: now().toISOString(),
      }, { now });
      if (!item) throw userError('El esquema necesita días (1–30) y al menos un horario válido (HH:MM).');
      await updateShared(current => {
        if (!existing && current.items.length >= pm.LIMITS.count) {
          throw userError('Llegaste al máximo de ' + pm.LIMITS.count + ' esquemas compartidos.');
        }
        current.items = current.items.filter(other => other.id !== item.id).concat(item);
        current.pending = current.pending.filter(op => op.key !== item.id).concat({ type: 'put', key: item.id, seq: pm.newId(crypto), item });
      });
      return { ...(await syncSharedWithin(person)), saved: item.id };
    }

    async function removeSharedFreePlan(sender, id) {
      const pm = presetModel();
      const person = await optionalPersonOf(sender);
      await updateShared(current => {
        current.items = current.items.filter(item => item.id !== id);
        current.pending = current.pending.filter(op => op.key !== id).concat({
          type: 'delete', key: id, seq: pm ? pm.newId(crypto) : String(Date.now()), id,
        });
      });
      return syncSharedWithin(person);
    }

    async function signOut(person) {
      tokens.delete(person);
      await update(person, entry => { entry.account = null; entry.items = []; entry.pending = []; entry.syncedAt = null; });
      return view(await entryOf(person));
    }

    // The ficha's data for this patient's fields: only for the tab that has this episode open, and only what the
    // fields use. A source that fails stays unknown (its fields are left for the nurse to write), never empty.
    async function fields(person, encId, sender) {
      if (!/^\d{1,16}$/.test(encId) || root.HhrEloisaMap.episodeOf(sender?.tab?.url) !== encId || !(await authorize(sender, encId))) {
        throw userError('Esta pestaña no tiene abierta la ficha de ese paciente.');
      }
      const overrides = (await entryOf(person)).overrides?.[encId]?.values || {};
      if (!clinical) return { encId, vitals: null, medications: null, diagnoses: null, overrides };
      const session = await clinical.resolveSession({ sender, required: ['practitionerId'] });
      if (session?.error) throw userError('Eloísa no confirmó tu sesión: recarga la ficha.');
      const [forms, drugs, diagnoses] = await Promise.allSettled([
        clinical.fetchEvaluationForms(encId, session.info),
        clinical.fetchCurrentMedicationEntries(encId, session.info),
        clinical.readJson({ info: session.info, cache: 'no-store',
          path: `/api/encounter/entrySummary/diagnosisEntry/${encId}/0/2/${encodeURIComponent(session.info.practitionerId)}` }),
      ]);
      const ok = result => result.status === 'fulfilled' && !result.value?.error ? result.value : null;
      const rows = value => Array.isArray(value?.data) ? value.data : Array.isArray(value?.data?.data) ? value.data.data : value?.status === 204 ? [] : null;
      return {
        encId, overrides,
        vitals: ok(forms) ? fieldsOf.vitalsFromForms(ok(forms).forms) : null,
        medications: ok(drugs) ? fieldsOf.medicationsFrom(ok(drugs).entries) : null,
        diagnoses: rows(ok(diagnoses)) ? fieldsOf.diagnosesFrom(rows(ok(diagnoses))) : null,
      };
    }

    // A value this nurse gives a field for this patient only: kept on this computer, never synced, and forgotten
    // after OVERRIDE_DAYS without use.
    async function override(person, encId, field, value) {
      const name = fieldsOf.key(field || '');
      if (!/^\d{1,16}$/.test(encId) || !name || name.length > 40) throw userError('Campo no válido.');
      const text = String(value ?? '').trim().slice(0, 2000);
      return update(person, entry => {
        const limit = now().getTime() - OVERRIDE_DAYS * 86_400_000;
        entry.overrides = Object.fromEntries(Object.entries(entry.overrides || {}).filter(([, kept]) => Date.parse(kept.at) >= limit));
        const current = entry.overrides[encId] || { values: {} };
        if (text) current.values[name] = text; else delete current.values[name];
        current.at = now().toISOString();
        if (Object.keys(current.values).length) entry.overrides[encId] = current; else delete entry.overrides[encId];
        return { encId, overrides: entry.overrides[encId]?.values || {} };
      });
    }

    // Only the extension window created by this worker may link the originating professional.
    // Session storage survives worker suspension. A second request invalidates the previous window.
    const pendingLogin = 'hhr-template-login';
    const isFicha = url => {
      try { return new URL(url).origin === 'https://fichamedico.rayensalud.cl'; } catch { return false; }
    };
    async function openLogin(sender, person) {
      if (!isFicha(sender.url) || !isFicha(sender.tab?.url) || sender.frameId !== 0 ||
          !Number.isInteger(sender.tab?.id)) throw userError('Abre Mis plantillas desde la ficha.');
      const popup = await chrome.windows.create({ type:'popup', url:chrome.runtime.getURL(loginPage),
        width:490, height:550, focused:true });
      const windowId = popup?.id;
      if (!Number.isInteger(windowId)) throw userError('No se pudo abrir el acceso a HHR.');
      await chrome.storage.session.set({[pendingLogin]:{windowId, source:sender.tab.id, person, at:Date.now()}});
      return { opened:true };
    }
    async function loginOwner(sender, consume = false) {
      const pending = (await chrome.storage.session.get(pendingLogin))[pendingLogin];
      const expired = userError('Vuelve a abrir Vincular HHR desde tu ficha.');
      if (!pending || pending.windowId !== sender.tab?.windowId || Date.now() - pending.at > 300000) throw expired;
      const tab = await chrome.tabs.get(pending.source).catch(() => null);
      if (!isFicha(tab?.url) || pending.person !== await personOf({tab, url:tab.url, frameId:0})) throw expired;
      if (consume) await chrome.storage.session.set({ [pendingLogin]: null });
      return pending.person;
    }

    async function handle(message, sender) {
      if (message.action === 'freePlanList') return syncSharedWithin(await optionalPersonOf(sender));
      if (message.action === 'freePlanSave') return saveSharedFreePlan(sender, message.item);
      if (message.action === 'freePlanRemove') return removeSharedFreePlan(sender, String(message.id || ''));
      if (message.action === 'signIn') {
        if (sender?.url !== chrome.runtime.getURL(loginPage)) throw userError('El ingreso a HHR se hace en la ventana de la extensión.');
        const popup = sender.frameId === 0;
        const owner = popup ? await loginOwner(sender) : await personOf(sender);
        const linked = await signIn(owner, { rut:message.rut, password:message.password }, popup ? () => loginOwner(sender,true) : null);
        if (popup) return { linked:linked.linked };
        return linked;
      }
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
        case 'openLogin': return openLogin(sender, person);
        case 'signOut': return signOut(person);
        case 'fields': return fields(person, String(message.encId || ''), sender);
        case 'override': return override(person, String(message.encId || ''), message.field, message.value);
        default: throw userError('Acción de plantillas desconocida.');
      }
    }

    return { handle, sync, personOf };
  }

  // The service worker's route: its own Firebase client, and the Eloísa session it already resolves.
  const forWorker = (clinical, authorize) => {
    const { handle } = create({ chrome: root.chrome, resolveSession: clinical.resolveSession, clinical, authorize,
      client: root.HhrNurseTemplatesFirebase.create() });
    return (message, sender) => handle(message, sender).then(view => ({ ...view, ok: true }),
      error => ({ ok: false, error: error?.user ? error.message : 'No se pudieron leer tus plantillas. Inténtalo de nuevo.' }));
  };

  root.HhrNurseTemplatesRuntime = Object.freeze({ create, forWorker, STORE, SHARED_FREE_PLAN_STORE });
})(typeof self !== 'undefined' ? self : globalThis);
