/**
 * pabellon-auth.js (UMD: MV3 service worker + Vitest)
 *
 * Isolated authentication for Gestion Quirurgica (gestionquirurgica.eloisa.cl):
 * - Reuses an already signed-in gestionquirurgica.eloisa.cl tab when present (0 clicks).
 * - Otherwise serves an extension-owned login dialog (pabellon-login.html) with username pre-filled
 *   from the active Ficha Medico session and Chrome autocomplete support (1 click per 12h shift).
 * - Stores ONLY the temporary Pabellon JWT in chrome.storage.session bound to the active clinician;
 *   never stores, logs or caches passwords.
 */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  root.HhrPabellonAuth = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const AUTH_ORIGIN = 'https://fichamedicoback.rayensalud.cl';
  const PABELLON_TAB_MATCH = 'https://gestionquirurgica.eloisa.cl/*';
  const FLOW_PREFIX = 'hhr_pabellon_flow_';
  const SESSION_KEY = 'hhr_pabellon_session';
  const FLOW_TTL_MS = 300_000;
  const DEFAULT_SESSION_TTL_MS = 43_200_000; // 12 h JWT lifetime from Rayen Pabellon
  const EXPIRY_SKEW_MS = 60_000;
  const REQUEST_TIMEOUT_MS = 15_000;

  const ERRORS = Object.freeze({
    ACCESS: 'Usuario o contraseña incorrectos en Gestión Quirúrgica.',
    MFA: 'Tu cuenta requiere verificación MFA en Gestión Quirúrgica. Inicia sesión en gestionquirurgica.eloisa.cl y recarga la ficha.',
    EXPIRED: 'El diálogo de acceso expiró. Vuelve a pulsar «Conectar Pabellón».',
    SESSION: 'Tu sesión de Ficha Médico cambió. Vuelve a intentarlo.',
    NETWORK: 'No se pudo conectar con Gestión Quirúrgica. Reintenta en unos segundos.',
    NO_ROLE: 'Tu cuenta no tiene un establecimiento o perfil activo en Gestión Quirúrgica.',
  });

  const fail = (code, customMessage) => {
    const error = new Error(customMessage || ERRORS[code] || ERRORS.NETWORK);
    error.pabellonCode = code;
    throw error;
  };

  const decodeJwtPayload = token => {
    try {
      const parts = String(token || '').split('.');
      if (parts.length !== 3 || !parts[1]) return null;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const raw = atob(padded);
      const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
      return JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (_error) {
      return null;
    }
  };

  const isValidPabellonJwt = (token, nowMs) => {
    const payload = decodeJwtPayload(token);
    if (!payload || typeof payload !== 'object') return null;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.some(item => String(item || '').toLowerCase() === 'pabellon')) return null;
    const expMs = typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : nowMs + DEFAULT_SESSION_TTL_MS;
    if (expMs <= nowMs + EXPIRY_SKEW_MS) return null;
    return { payload, expiresAt: expMs };
  };

  const extractChoices = facilitiesRol => {
    const choices = [];
    if (!Array.isArray(facilitiesRol)) return choices;
    for (const entry of facilitiesRol) {
      const facility = entry?.facility;
      const facilityId = Number(facility?.id);
      if (!Number.isInteger(facilityId) || facilityId <= 0) continue;
      const domain = String(facility?.domain || '').trim();
      const facilityName = String(facility?.name || '').trim();
      const roles = Array.isArray(entry?.practitionerRoleList) ? entry.practitionerRoleList : [];
      for (const role of roles) {
        if (role?.deleted === true || role?.active === false) continue;
        const roleId = Number(role?.id);
        if (!Number.isInteger(roleId) || roleId <= 0) continue;
        const roleName = String(role?.name || role?.description || 'Perfil').trim();
        choices.push({
          id: `${facilityId}:${roleId}`,
          facilityId,
          facilityName,
          domain,
          roleId,
          roleName,
          label: facilityName ? `${facilityName} · ${roleName}` : roleName,
        });
      }
    }
    return choices;
  };

  const usernameFromFichaSession = info => {
    const payload = decodeJwtPayload(info?.token);
    const candidate = String(payload?.unique_name || info?.userName || info?.user || '').trim();
    return candidate.length <= 128 ? candidate : '';
  };

  const professionalKeyFromFichaSession = info => {
    if (!info || !info.token) return '';
    const facId = String(info.facId || '').trim();
    const practitionerId = String(info.practitionerId || '').trim();
    const payload = decodeJwtPayload(info.token);
    const uniqueName = String(payload?.unique_name || '').trim();
    if (!practitionerId && !uniqueName) {
      // Never bind a Pabellon session solely to facilityId; fall back to token fingerprint.
      const tokenFp = String(info.token).slice(-24);
      return tokenFp ? `${facId}:tok:${tokenFp}` : '';
    }
    // Stable professional+facility key survives normal Ficha Medico JWT refresh during a 12 h shift.
    return `${facId}:${practitionerId}:${uniqueName}`;
  };

  // Executed read-only in MAIN world of an already open gestionquirurgica.eloisa.cl tab.
  // Never reads passwords or touches the DOM; looks only for an active Pabellon JWT + IDs.
  const probeOpenTabSessionInPage = () => {
    const decode = raw => {
      try {
        const parts = String(raw || '').split('.');
        if (parts.length !== 3 || !parts[1]) return null;
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
      } catch (_e) { return null; }
    };
    const isPabJwt = val => {
      if (typeof val !== 'string' || val.length < 40 || val.split('.').length !== 3) return false;
      const p = decode(val);
      const aud = Array.isArray(p?.aud) ? p.aud : [p?.aud];
      return aud.some(a => String(a || '').toLowerCase() === 'pabellon') &&
        typeof p?.exp === 'number' && p.exp * 1000 > Date.now() + 60_000;
    };
    const scanObject = (obj, acc, depth = 0) => {
      if (!obj || typeof obj !== 'object' || depth > 4) return;
      for (const [k, v] of Object.entries(obj)) {
        const kl = k.toLowerCase();
        if (typeof v === 'string') {
          if (!acc.token && isPabJwt(v)) acc.token = v;
          if (!acc.facilityId && /^(fac|facility|establecimiento).*id$|^(x-fac-id|facid|facilityid)$/.test(kl) && /^\d+$/.test(v)) {
            acc.facilityId = Number(v);
          }
          if (!acc.userId && /^(user|usuario).*id$|^(x-user-id|userid)$/.test(kl) && /^\d+$/.test(v)) {
            acc.userId = Number(v);
          }
          if (!acc.facilityName && /facilityname|establecimiento/.test(kl) && v.trim()) acc.facilityName = v.trim();
        } else if (typeof v === 'number' && Number.isInteger(v) && v > 0) {
          if (!acc.facilityId && /^(fac|facility).*id$|^(facid|facilityid)$/.test(kl)) acc.facilityId = v;
          if (!acc.userId && /^user.*id$|^userid$/.test(kl)) acc.userId = v;
        } else if (v && typeof v === 'object') {
          scanObject(v, acc, depth + 1);
        }
      }
    };
    const acc = { token: '', facilityId: 0, userId: 0, facilityName: '' };
    const directBearer = window.localStorage?.getItem('bearer');
    const directFac = window.localStorage?.getItem('facilityId');
    const directFacName = window.localStorage?.getItem('facilityName');
    if (directBearer && isPabJwt(directBearer)) acc.token = directBearer;
    if (directFac && /^\d+$/.test(directFac.trim())) acc.facilityId = Number(directFac.trim());
    if (directFacName && directFacName.trim()) acc.facilityName = directFacName.trim();
    for (const store of [window.localStorage, window.sessionStorage]) {
      if (!store) continue;
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        const val = store.getItem(key);
        if (!val) continue;
        if (!acc.token && isPabJwt(val)) { acc.token = val; continue; }
        const kl = String(key || '').toLowerCase();
        if (!acc.facilityId && /^(x-fac-id|facid|facilityid|facility_id)$/.test(kl) && /^\d+$/.test(val.trim())) {
          acc.facilityId = Number(val.trim());
        }
        if (!acc.userId && /^(x-user-id|userid|user_id)$/.test(kl) && /^\d+$/.test(val.trim())) {
          acc.userId = Number(val.trim());
        }
        if (val.startsWith('{') || val.startsWith('[')) {
          try { scanObject(JSON.parse(val), acc); } catch (_e) {}
        }
      }
    }
    if (!acc.token || !acc.facilityId) return null;
    return acc;
  };

  const create = ({ chrome, fetchImpl = fetch, resolveFichaSession, now = Date.now }) => {
    const storage = chrome.storage.session;
    const inFlight = new Set();

    const getKey = async key => (await storage.get(key))[key];
    const removeFlow = id => storage.remove(FLOW_PREFIX + id);

    const sweepFlows = async (removeAll = false) => {
      if (typeof storage?.get !== 'function') return;
      try {
        const all = await storage.get(null);
        const nowMs = now();
        const stale = Object.entries(all || {})
          .filter(([key, val]) => key.startsWith(FLOW_PREFIX) && (removeAll || !val?.expiresAt || val.expiresAt <= nowMs))
          .map(([key]) => key);
        if (stale.length) await storage.remove(stale);
      } catch (_error) { /* Ignore non-fatal sweep errors. */ }
    };

    const resolveProfessional = async sender => {
      const result = await resolveFichaSession({ sender });
      if (!result || result.error || !result.info) fail('SESSION');
      const professionalKey = professionalKeyFromFichaSession(result.info);
      if (!professionalKey) fail('SESSION');
      return {
        professionalKey,
        username: usernameFromFichaSession(result.info),
        fichaFacId: Number(result.info.facId) || 0,
        practitionerId: Number(result.info.practitionerId) || 0,
      };
    };

    const postJson = async (path, body) => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
      let response;
      let data = null;
      try {
        response = await fetchImpl(`${AUTH_ORIGIN}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
          credentials: 'omit',
          ...(controller ? { signal: controller.signal } : {}),
        });
        try { data = await response.json(); } catch (_error) { data = null; }
      } catch (_error) {
        fail('NETWORK');
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) fail('ACCESS');
        fail('NETWORK', data?.message);
      }
      return data;
    };

    const currentFlow = async flow => {
      const stored = await getKey(FLOW_PREFIX + flow.id);
      if (!stored) fail('EXPIRED');
      if (stored.expiresAt <= now()) { await removeFlow(flow.id); fail('EXPIRED'); }
      const { professionalKey } = await resolveProfessional(flow.sender);
      if (professionalKey !== stored.professionalKey) {
        await removeFlow(flow.id);
        fail('SESSION');
      }
      return stored;
    };

    const presentFlow = flow => ({
      ok: true,
      state: flow.state,
      parentOrigin: flow.parentOrigin,
      username: flow.prefillUsername || '',
      choices: flow.state === 'profiles' ? flow.choices.map(({ id, label }) => ({ id, label })) : [],
    });

    const saveSession = async (professionalKey, data) => {
      const validated = isValidPabellonJwt(data.token, now());
      if (!validated) fail('ACCESS');
      const session = {
        token: data.token,
        facilityId: Number(data.facilityId),
        userId: Number(data.userId || 0),
        practitionerId: Number(data.practitionerId || data.userId || 0),
        facilityName: String(data.facilityName || '').trim(),
        user: String(data.user || '').trim(),
        expiresAt: validated.expiresAt,
        professionalKey,
        source: data.source || 'dialog',
      };
      await storage.set({ [SESSION_KEY]: session });
      return session;
    };

    const completeAccessFacility = async (flow, choice) => {
      const data = await postJson('/api/login/AccessFacilityPab', {
        firstToken: flow.firstToken,
        facilityId: choice.facilityId,
        userId: flow.userId,
        domain: choice.domain,
        healthCarePractitionerRoleId: choice.roleId,
        skipMfa: false,
      });
      await currentFlow(flow);
      if (data?.mfaAuthenticator) fail('MFA');
      if (!data?.token) fail('ACCESS', data?.message);
      await saveSession(flow.professionalKey, {
        token: data.token,
        facilityId: choice.facilityId,
        userId: Number(data.userId || flow.userId),
        practitionerId: Number(flow.practitionerId || data.userId || flow.userId),
        facilityName: choice.facilityName,
        user: data.user || flow.username,
        source: 'dialog',
      });
      await removeFlow(flow.id);
      return { ok: true, state: 'authenticated', parentOrigin: flow.parentOrigin };
    };

    const performLogin = async (flow, message) => {
      const username = typeof message.username === 'string' ? message.username.trim() : '';
      const password = typeof message.password === 'string' ? message.password : '';
      if (!username || username.length > 128 || !password || password.length > 1024) fail('ACCESS');
      if (flow.state !== 'credentials') fail('EXPIRED');
      let data;
      try {
        data = await postJson('/api/loginpabellon', { user: username, password });
      } finally {
        message.password = '';
      }
      await currentFlow(flow);
      if (!data || data.responseStatus !== 0 || !data.token || !Number.isInteger(Number(data.userId))) {
        fail('ACCESS', data?.message);
      }
      const choices = extractChoices(data.facilitiesRol);
      if (!choices.length) fail('NO_ROLE');
      const next = {
        ...flow,
        state: 'profiles',
        firstToken: data.token,
        userId: Number(data.userId),
        practitionerId: Number(data.healthCarePractitioner?.id) || flow.practitionerId || Number(data.userId),
        username: String(data.user || username),
        choices,
      };
      // Prefer exact facility match if clinician has >1 facility, else auto-select when unique.
      if (choices.length === 1) return completeAccessFacility(next, choices[0]);
      const sameFacility = flow.fichaFacId
        ? choices.filter(c => c.facilityId === flow.fichaFacId)
        : [];
      if (sameFacility.length === 1) return completeAccessFacility(next, sameFacility[0]);
      await storage.set({ [FLOW_PREFIX + flow.id]: next });
      return presentFlow(next);
    };

    const begin = async sender => {
      const tabId = sender?.tab?.id;
      const url = sender?.url || sender?.tab?.url;
      if (!Number.isInteger(tabId) || !root.HhrEloisaMap.isFichaMedico(url)) fail('SESSION');
      const { professionalKey, username, fichaFacId, practitionerId } = await resolveProfessional(sender);
      await sweepFlows(false);
      const id = crypto.randomUUID();
      const flow = {
        id,
        tabId,
        sender: { tab: { id: tabId, url: sender.tab?.url || url }, url },
        professionalKey,
        prefillUsername: username,
        fichaFacId,
        practitionerId,
        parentOrigin: new URL(url).origin,
        state: 'credentials',
        expiresAt: now() + FLOW_TTL_MS,
      };
      await storage.set({ [FLOW_PREFIX + id]: flow });
      return {
        ok: true,
        flowId: id,
        url: chrome.runtime.getURL(`pabellon-login.html?flow=${id}`),
      };
    };

    const owned = async (id, sender) => {
      if (!/^[0-9a-f-]{36}$/.test(id || '') || sender?.id !== chrome.runtime.id) fail('SESSION');
      const url = new URL(sender.url || 'about:blank');
      const expected = new URL(chrome.runtime.getURL('pabellon-login.html'));
      if (url.protocol !== expected.protocol || url.host !== expected.host ||
          url.pathname !== expected.pathname || url.searchParams.get('flow') !== id) {
        fail('SESSION');
      }
      const flow = await getKey(FLOW_PREFIX + id);
      if (!flow || sender.tab?.id !== flow.tabId) fail('EXPIRED');
      return currentFlow(flow);
    };

    const handle = async (message, sender) => {
      try {
        const flow = await owned(message.flowId, sender);
        if (message.operation === 'cancel') {
          await removeFlow(flow.id);
          return { ok: true, state: 'cancelled' };
        }
        if (inFlight.has(flow.id)) return { ok: false, error: 'Espera a que termine el acceso actual.' };
        inFlight.add(flow.id);
        try {
          if (message.operation === 'status') return presentFlow(flow);
          if (message.operation === 'login') return await performLogin(flow, message);
          if (message.operation === 'choose' && flow.state === 'profiles') {
            const choice = flow.choices.find(item => item.id === message.choiceId);
            if (!choice) fail('ACCESS');
            return await completeAccessFacility(flow, choice);
          }
          fail('EXPIRED');
        } finally {
          inFlight.delete(flow.id);
        }
      } catch (error) {
        return { ok: false, error: error?.pabellonCode ? error.message : ERRORS.NETWORK };
      } finally {
        if (message && typeof message === 'object') message.password = '';
      }
    };

    const reuseOpenTabSession = async ({ professionalKey, practitionerId, fichaFacId, username }) => {
      if (typeof chrome.tabs?.query !== 'function' || typeof chrome.scripting?.executeScript !== 'function') {
        return null;
      }
      let tabs;
      try { tabs = await chrome.tabs.query({ url: PABELLON_TAB_MATCH }); } catch (_error) { return null; }
      if (!Array.isArray(tabs) || !tabs.length) return null;
      for (const tab of tabs) {
        if (!Number.isInteger(tab?.id)) continue;
        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: false },
            world: 'MAIN',
            func: probeOpenTabSessionInPage,
          });
          const found = results?.[0]?.result;
          const validated = found?.token && found.facilityId ? isValidPabellonJwt(found.token, now()) : null;
          if (!validated) continue;
          if (fichaFacId > 0 && Number(found.facilityId) !== fichaFacId) continue;
          const jwtUser = String(validated.payload?.unique_name || '').trim();
          if (jwtUser && username && jwtUser.toLowerCase() !== username.toLowerCase()) continue;
          return await saveSession(professionalKey, {
            ...found,
            practitionerId: Number(found.userId || practitionerId || 0),
            user: jwtUser || username || '',
            source: 'tab',
          });
        } catch (_error) {
          // Tab might still be loading or discarded; continue checking others.
        }
      }
      return null;
    };

    const resolveSession = async sender => {
      let prof;
      try { prof = await resolveProfessional(sender); } catch (_error) { return null; }
      const { professionalKey, practitionerId } = prof;
      const cached = await getKey(SESSION_KEY);
      if (cached && cached.professionalKey === professionalKey && isValidPabellonJwt(cached.token, now())) {
        if (!cached.practitionerId && practitionerId) {
          return { ...cached, practitionerId };
        }
        return cached;
      }
      if (cached) await storage.remove(SESSION_KEY);
      return reuseOpenTabSession(prof);
    };

    const revoke = async () => {
      await storage.remove(SESSION_KEY);
      await sweepFlows(true);
    };

    return { begin, handle, resolveSession, revoke };
  };

  return Object.freeze({
    create,
    decodeJwtPayload,
    isValidPabellonJwt,
    extractChoices,
    usernameFromFichaSession,
  });
});
