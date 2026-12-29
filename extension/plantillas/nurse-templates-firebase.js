/**
 * HHR's Firebase for the nursing templates, over REST from the service worker (no SDK). Read 28-11-2026 in
 * HHR-entornodeprueba: the production project is «hhr-pruebas»; its web config is what HHR serves at
 * /.netlify/functions/firebase-config; the individual account signs in in two steps, like HHR's own client
 * (src/services/auth/nursingAccountService.ts): signInWithRut (Santiago) checks
 * RUT and password and returns the account's credential email, and Firebase signs in with that email and the same
 * password. Only Santiago needs an explicit worker host permission.
 *
 * The password is used for those two requests and forgotten. A pending account (requiresSetup) is told to set its
 * password in HHR: this client never activates or changes credentials.
 */
(root => {
  'use strict';
  const CONFIG_URL = 'https://hhr-hospitalizados.app/.netlify/functions/firebase-config';
  const PROJECT = 'hhr-pruebas';
  const UNAVAILABLE_STATUSES = new Set(['INTERNAL', 'UNAVAILABLE', 'DEADLINE_EXCEEDED']);
  const TIMEOUT_MS = 20_000;

  function create({
    fetch = root.fetch.bind(root),
    model = root.HhrNurseTemplatesModel,
    freePlanModel = root.HhrFreePlanPresetsModel,
    storage = root.chrome?.storage?.local,
  } = {}) {
    let config = null;
    const requestJson = async (url, init = {}, { strict = false, skipDelete404 = false } = {}) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (skipDelete404 && response.status === 404) return { response, body: {} };
        if (response.status === 204) return { response, body: {} };
        const body = strict ? await response.json() : await response.json().catch(() => ({}));
        return { response, body };
      } finally { clearTimeout(timer); }
    };
    // Messages for the nurse travel to the ficha; the internal ones (offline, session, firestore) are read by the runtime.
    const fail = (message, extra = {}) => Object.assign(new Error(message), { user: true }, extra);

    // HHR's own config, so the key and project are the ones HHR uses today; the last one read is kept for a slow day.
    async function settings() {
      if (config) return config;
      try {
        const { response, body } = await requestJson(CONFIG_URL, { cache: 'no-store' });
        const value = response.ok ? body : null;
        if (value?.projectId === PROJECT && /^[A-Za-z0-9_-]{20,60}$/.test(value.apiKey || '')) {
          config = { apiKey: value.apiKey, projectId: value.projectId };
          await storage?.set({ 'hhr-nurse-templates-config': config });
          return config;
        }
      } catch (_error) { /* The saved copy below. */ }
      const saved = (await storage?.get('hhr-nurse-templates-config'))?.['hhr-nurse-templates-config'];
      if (saved?.projectId === PROJECT && saved.apiKey) return (config = saved);
      throw fail('No se pudo leer la configuración de HHR. Revisa la conexión e inténtalo de nuevo.');
    }

    async function callable(url, data) {
      let response, body;
      try {
        ({ response, body } = await requestJson(url, {
          method: 'POST', credentials: 'omit', redirect: 'error',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }),
        }));
      } catch (_error) { return { unavailable: true }; }
      if (response.ok && body.result) return { result: body.result };
      return { unavailable: response.status >= 500 || UNAVAILABLE_STATUSES.has(body.error?.status), error: body.error };
    }

    async function signIn({ rut, password }) {
      if (typeof rut !== 'string' || !rut.trim() || typeof password !== 'string' || !password) throw fail('Escribe tu RUT y tu clave HHR.');
      const { apiKey, projectId } = await settings();
      const data = { rut: rut.trim(), password, apiKey };
      const answer = await callable(`https://southamerica-west1-${projectId}.cloudfunctions.net/signInWithRutSantiago`, data);
      if (answer.result?.requiresSetup) throw fail('Tu cuenta HHR aún no tiene clave propia. Créala primero en HHR y vuelve aquí.');
      if (answer.error?.status === 'RESOURCE_EXHAUSTED') throw fail('Demasiados intentos. Espera unos minutos y vuelve a intentarlo.');
      if (answer.result?.registrationPending) throw fail('Tu cuenta está pendiente de aprobación en HHR.');
      if (!answer.result?.credentialEmail || !answer.result.uid) {
        throw fail(answer.unavailable || !answer.error?.status
          ? 'No se pudo contactar al servicio de acceso de HHR. Revisa el permiso de la extensión e inténtalo de nuevo.'
          : 'RUT o clave HHR incorrectos, o la cuenta no está activa.');
      }
      const { response, body: session } = await requestJson(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: answer.result.credentialEmail, password, returnSecureToken: true }),
      });
      if (!response.ok || !session.idToken || session.localId !== answer.result.uid) throw fail('HHR no pudo abrir tu sesión. Inténtalo de nuevo.');
      return { uid: session.localId, idToken: session.idToken, refreshToken: session.refreshToken,
        expiresIn: Number(session.expiresIn) || 3600, name: session.displayName || '' };
    }

    async function refresh(refreshToken) {
      const { apiKey } = await settings();
      let response, body;
      try {
        ({ response, body } = await requestJson(`https://securetoken.googleapis.com/v1/token?key=${apiKey}`, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
        }));
      } catch (_error) { throw fail('offline', { user: false }); }
      if (response.ok && body.id_token) {
        return { idToken: body.id_token, refreshToken: body.refresh_token, expiresIn: Number(body.expires_in) || 3600 };
      }
      // A changed password, a suspended account or a revoked session: HHR no longer accepts this one.
      throw fail('session', { user: false, auth: response.status === 400 || response.status === 401 || response.status === 403 });
    }

    async function firestore(path, token, init = {}) {
      const { projectId } = await settings();
      let response, body;
      try {
        ({ response, body } = await requestJson(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
          ...init, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...init.headers },
        }, { strict: !init.method, skipDelete404: init.method === 'DELETE' }));
      } catch (_error) { throw fail('offline', { user: false }); }
      if (init.method === 'DELETE' && response.status === 404) return {};
      // A truncated list must not replace the local copy with an empty library.
      if (response.ok) return body;
      // 401: the session is no longer valid. 403: HHR's rules did not allow it (the session may be fine).
      throw fail('firestore ' + response.status, { user: false, auth: response.status === 401, denied: response.status === 403 });
    }
    const items = uid => `nurse_templates/${encodeURIComponent(uid)}/items`;

    async function list(uid, token) {
      const found = [];
      let page = '';
      do {
        const body = await firestore(items(uid) + '?pageSize=300' + (page ? '&pageToken=' + encodeURIComponent(page) : ''), token);
        if (!body || typeof body !== 'object' || Array.isArray(body) ||
            ('documents' in body && !Array.isArray(body.documents))) throw fail('invalid list', { user: false });
        for (const doc of body.documents || []) { const item = model.fromFirestore(doc); if (item) found.push(item); }
        page = body.nextPageToken || '';
      } while (page && found.length < model.LIMITS.count);
      return found;
    }
    const put = (uid, token, item) => firestore(`${items(uid)}/${encodeURIComponent(item.id)}`, token,
      { method: 'PATCH', body: JSON.stringify(model.toFirestore(item)) });
    const remove = (uid, token, id) => firestore(`${items(uid)}/${encodeURIComponent(id)}`, token, { method: 'DELETE' });

    const sharedCollection = 'shared_free_plan_presets';
    async function listSharedPresets(token) {
      const presetModel = freePlanModel || root.HhrFreePlanPresetsModel;
      if (!presetModel) return [];
      const found = [];
      let page = '';
      do {
        const body = await firestore(`${sharedCollection}?pageSize=100` + (page ? '&pageToken=' + encodeURIComponent(page) : ''), token);
        for (const doc of body.documents || []) {
          const item = presetModel.fromFirestore(doc);
          if (item) found.push(item);
        }
        page = body.nextPageToken || '';
      } while (page && found.length < presetModel.LIMITS.count);
      return found;
    }
    const putSharedPreset = (token, item) => {
      const presetModel = freePlanModel || root.HhrFreePlanPresetsModel;
      return firestore(`${sharedCollection}/${encodeURIComponent(item.id)}`, token,
        { method: 'PATCH', body: JSON.stringify(presetModel.toFirestore(item)) });
    };
    const removeSharedPreset = (token, id) => firestore(`${sharedCollection}/${encodeURIComponent(id)}`, token, { method: 'DELETE' });

    return { signIn, refresh, list, put, remove, listSharedPresets, putSharedPreset, removeSharedPreset, settings };
  }

  root.HhrNurseTemplatesFirebase = Object.freeze({ create, CONFIG_URL, PROJECT });
})(typeof self !== 'undefined' ? self : globalThis);
