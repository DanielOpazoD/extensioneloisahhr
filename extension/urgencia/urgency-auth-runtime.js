/** Urgencia native authentication runtime: API, model, session state, and login flow. */

/** Rayen's native authentication and read-only DAU API; credentials never leave this boundary. */
(function (root) {
  'use strict';
  const messages = {
    LOGIN: 'Inicia sesión en Urgencias para descargar el DAU.',
    ACCESS: 'Rayen no confirmó el acceso. Revisa usuario, contraseña y dominio.',
    READ: 'No se pudo consultar Rayen Urgencias. Reintenta.',
    SESSION: 'La sesión clínica cambió. Vuelve a solicitar el DAU.',
    EXPIRED: 'El acceso de Urgencias venció. Vuelve a solicitar el DAU.',
    IDENTITY: 'No se pudo verificar el paciente y la atención del DAU.',
    FACILITY: 'La atención corresponde a otro establecimiento de Urgencias.',
    MFA_SETUP: 'Rayen requiere configurar la verificación de tu cuenta. Completa esa configuración en Rayen y reintenta.',
    OTP: 'Rayen no confirmó el código de verificación. Reintenta.',
  };
  const fail = code => { throw Object.assign(new Error(messages[code] || messages.READ), { dauCode: code }); };
  const positiveId = value => /^[1-9]\d*$/.test(String(value));
  const sameId = (left, right) => positiveId(left) && String(left) === String(right);
  const readPdf = async response => {
    if (!/^application\/pdf(?:;|$)/i.test(response.headers.get('content-type') || '')) fail('READ');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 5 || bytes.length > 15000000 ||
        String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') fail('READ');
    return bytes;
  };
  const requestOptions = ({ body, token, pdf, signal }) => ({
    method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store',
    redirect: 'error', referrerPolicy: 'no-referrer', signal,
    headers: { Accept: pdf ? 'application/pdf' : 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `SDX-TICKET ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const create = ({ fetchImpl }) => {
    const read = async (path, { body, token, pdf = false, assertCurrent = async () => {} } = {}) => {
      const url = new URL(path, 'https://api.saludenred.cl');
      if (url.origin !== 'https://api.saludenred.cl' || !url.pathname.startsWith('/api/')) fail('READ');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        await assertCurrent();
        const response = await fetchImpl(url.href, requestOptions({ body, token, pdf, signal: controller.signal }));
        await assertCurrent();
        if ([401, 403].includes(response.status)) fail(token ? 'LOGIN' : 'ACCESS');
        if (!response.ok) fail(body ? 'ACCESS' : 'READ');
        const result = pdf ? await readPdf(response) : await response.json();
        await assertCurrent();
        return result;
      } catch (error) {
        if (error?.dauCode) throw error;
        fail('READ');
      } finally { clearTimeout(timer); }
    };
    return { read };
  };
  root.HhrUrgencyApi = { create, fail, messages, positiveId, sameId };
})(typeof self !== 'undefined' ? self : globalThis);

/** The native login owns the ContextId; HSP/VHCC tokens are never substituted for it. */
(function (root) {
  'use strict';
  const { fail, positiveId, sameId } = root.HhrUrgencyApi;
  const validProfile = profile => {
    const staff = profile?.StaffMember;
    return !profile?.IsDeleted && !staff?.IsDeleted && positiveId(staff?.IdStaffMember) &&
      positiveId(staff.IdHealthCareCenter) && positiveId(profile.Id) &&
      Array.isArray(profile.Permissions) && profile.Permissions.length > 0;
  };
  const choicesFor = users => (Array.isArray(users) ? users : []).flatMap((user, index) => {
    const profile = user?.Profile, staff = profile?.StaffMember;
    if (user?.IsDeleted || !validProfile(profile)) return [];
    return (Array.isArray(user.HealthPractitionerTypes) ? user.HealthPractitionerTypes : [])
      .filter(type => positiveId(type?.Id) && !type.IsDeleted)
      .map((type, typeIndex) => ({
        id: `${index}:${typeIndex}`, professionTypeId: type.Id,
        staffId: staff.IdStaffMember, facilityId: staff.IdHealthCareCenter, profileId: profile.Id,
        label: `${String(user.HealthCareCenter || 'Establecimiento')} · ${String(type.Name || 'Profesional')}`,
      }));
  });
  const loginStage = data => {
    if (typeof data?.ContextId !== 'string' || !data.ContextId || data.ContextId.length > 4096)
      fail('ACCESS');
    if (data.RequiereActivacionMFA || data.StatusMFA === 99998) fail('MFA_SETUP');
    if (data.StatusMFA === 99999) return { state: 'otp', contextId: data.ContextId };
    if (data.StatusMFA !== 200) fail('ACCESS');
    const choices = choicesFor(data.Usuarios);
    if (!choices.length) fail('ACCESS');
    return { state: 'profiles', contextId: data.ContextId, choices };
  };
  const otpChoices = data => {
    const result = Array.isArray(data) ? data[0] : data;
    if (result?.Valido !== true) fail('OTP');
    const choices = choicesFor(result.Usuarios || result.usuarios);
    if (!choices.length) fail('ACCESS');
    return choices;
  };
  const nativeSession = (response, choice) => {
    const profile = response?.Profile, staff = profile?.StaffMember;
    if (typeof response?.EncodedToken !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(response.EncodedToken))
      fail('ACCESS');
    if (!validProfile(profile) || !sameId(profile.Id, choice.profileId) ||
        !sameId(staff?.IdStaffMember, choice.staffId) || !sameId(staff?.IdHealthCareCenter, choice.facilityId) ||
        !positiveId(choice.professionTypeId)) fail('ACCESS');
    return { token: response.EncodedToken, facilityId: String(choice.facilityId), staffId: String(choice.staffId) };
  };
  root.HhrUrgencyAuthModel = { loginStage, otpChoices, nativeSession };
})(typeof self !== 'undefined' ? self : globalThis);

/** Only trusted extension contexts can access pending login contexts or native tickets. */
(function (root) {
  'use strict';
  const { fail } = root.HhrUrgencyApi;
  const prefix = 'hhr_urgency_flow_';
  const activePrefix = 'hhr_urgency_active_';
  const activeKey = tabId => `${activePrefix}${tabId}`;
  const create = ({ chrome, getAuthorizationKey, now = Date.now }) => {
    const storage = chrome.storage.session;
    const activeTabs = new Set();
    let seededTabs = null;
    const ensureSeededTabs = async () => {
      if (seededTabs) return seededTabs;
      if (typeof storage?.getKeys !== 'function') return false;
      seededTabs = Promise.resolve(storage.getKeys()).then(keys => {
        for (const key of keys || []) {
          if (key.startsWith(activePrefix)) {
            const id = Number(key.slice(activePrefix.length));
            if (Number.isInteger(id)) activeTabs.add(id);
          }
        }
        return true;
      }).catch(() => { seededTabs = null; return false; });
      return seededTabs;
    };
    const get = async key => (await storage.get(key))[key];
    const remove = id => storage.remove(prefix + id);
    const current = async flow => {
      if (!await get(prefix + flow.id)) fail('EXPIRED');
      if (flow.expiresAt <= now()) { await remove(flow.id); fail('EXPIRED'); }
      let authorizationKey;
      try { authorizationKey = await getAuthorizationKey(flow.sender); }
      catch { await remove(flow.id); fail('SESSION'); }
      if (await get(activeKey(flow.tabId)) !== flow.id || authorizationKey !== flow.authorizationKey) {
        await remove(flow.id); fail('SESSION');
      }
    };
    const save = async flow => {
      await current(flow);
      await storage.set({ [prefix + flow.id]: flow });
      await current(flow);
    };
    const begin = async sender => {
      const tabId = sender?.tab?.id, url = sender?.url || sender?.tab?.url;
      if (!Number.isInteger(tabId) || !root.HhrAppOrigins.matchesUrl(url)) fail('SESSION');
      const authorizationKey = await getAuthorizationKey(sender);
      const previous = await get(activeKey(tabId));
      if (previous) await remove(previous);
      const id = crypto.randomUUID();
      const flow = { id, tabId, sender, authorizationKey, parentOrigin: new URL(url).origin,
        state: 'credentials', expiresAt: now() + 300000 };
      activeTabs.add(tabId);
      await storage.set({ [activeKey(tabId)]: id, [prefix + id]: flow });
      return { ok: false, auth: { flowId: id, url: chrome.runtime.getURL(`urgency-login.html?flow=${id}`) } };
    };
    const owned = async (id, sender) => {
      if (!/^[0-9a-f-]{36}$/.test(id || '') || sender?.id !== chrome.runtime.id) fail('SESSION');
      const url = new URL(sender.url || 'about:blank');
      const expected = new URL(chrome.runtime.getURL('urgency-login.html'));
      if (url.protocol !== expected.protocol || url.host !== expected.host ||
          url.pathname !== expected.pathname || url.searchParams.get('flow') !== id)
        fail('SESSION');
      const flow = await get(prefix + id);
      if (!flow || sender.tab?.id !== flow.tabId) fail('EXPIRED');
      await current(flow);
      return flow;
    };
    const sessionFor = async sender => {
      const id = await get(activeKey(sender?.tab?.id));
      if (!id) return null;
      const flow = await get(prefix + id);
      if (!flow) return null;
      try { await current(flow); } catch { return null; }
      if (flow.state !== 'authenticated') return null;
      return { ...flow.native, id: flow.id, assertCurrent: () => current(flow) };
    };
    const authenticated = async (flow, native) => {
      await save({ id: flow.id, tabId: flow.tabId, sender: flow.sender,
        authorizationKey: flow.authorizationKey, parentOrigin: flow.parentOrigin,
        state: 'authenticated', native, expiresAt: now() + 3600000 });
    };
    const revoke = async sender => {
      const tabId = sender?.tab?.id;
      if (!Number.isInteger(tabId)) return;
      const known = await ensureSeededTabs();
      const tracked = activeTabs.delete(tabId);
      if (known && !tracked) return;
      const id = await get(activeKey(tabId));
      if (!id) return;
      await remove(id);
      await storage.remove(activeKey(tabId));
    };
    return { begin, owned, current, save, sessionFor, authenticated, remove, revoke };
  };
  root.HhrUrgencyAuthState = { create };
})(typeof self !== 'undefined' ? self : globalThis);

/** Native login/MFA runs behind an extension-owned iframe, never through the HHR page relay. */
(function (root) {
  'use strict';
  const { fail, messages } = root.HhrUrgencyApi;
  const model = root.HhrUrgencyAuthModel;
  const presentation = flow => ({
    ok: true, state: flow.state, parentOrigin: flow.parentOrigin,
    choices: flow.state === 'profiles' ? flow.choices.map(({ id, label }) => ({ id, label })) : [],
  });
  const create = ({ chrome, api, getAuthorizationKey, now }) => {
    const state = root.HhrUrgencyAuthState.create({ chrome, getAuthorizationKey, now });
    // In-flight locks contain no credentials; durable authorization lives in storage.session.
    const inFlight = new Set();
    const ticketFor = async (flow, choice) => {
      const data = await api.read('/api/tokenAcceso/', {
        body: { idPT: choice.professionTypeId, contextId: flow.contextId },
        assertCurrent: () => state.current(flow),
      });
      await state.authenticated(flow, model.nativeSession(data, choice));
      return { ok: true, state: 'authenticated', parentOrigin: flow.parentOrigin };
    };
    const chooseOrContinue = async flow => {
      if (flow.choices.length === 1) return await ticketFor(flow, flow.choices[0]);
      await state.save(flow);
      return presentation(flow);
    };
    const login = async (flow, message) => {
      const username = typeof message.username === 'string' ? message.username.trim() : '';
      const password = typeof message.password === 'string' ? message.password : '';
      const domain = typeof message.domain === 'string' ? message.domain.trim() : '';
      if (!username || username.length > 128 || !password || password.length > 1024 ||
          !/^[A-Za-z0-9.-]{1,80}$/.test(domain)) fail('ACCESS');
      if (flow.state !== 'credentials') fail('EXPIRED');
      let data;
      try {
        data = await api.read('/api/usuario/login', {
          body: { Username: username, Password: password, IdFacility: 0, Domain: domain, TimeStampOtp: null },
          assertCurrent: () => state.current(flow),
        });
      } finally { message.password = ''; }
      const stage = model.loginStage(data);
      const next = { ...flow, ...stage, username };
      if (next.state === 'profiles') return await chooseOrContinue(next);
      await state.save(next);
      return presentation(next);
    };
    const verifyOtp = async (flow, message) => {
      if (flow.state !== 'otp' || !/^\d{6}$/.test(message.otp || '')) fail('OTP');
      const result = await api.read('/api/emergencyAccess/Validate', {
        body: { LoginName: flow.username, Codigo: message.otp, ContextId: flow.contextId },
        assertCurrent: () => state.current(flow),
      });
      return await chooseOrContinue({ ...flow, state: 'profiles', choices: model.otpChoices(result) });
    };
    const perform = async (flow, message) => {
      if (message.operation === 'status') return presentation(flow);
      if (message.operation === 'login') return await login(flow, message);
      if (message.operation === 'otp') return await verifyOtp(flow, message);
      if (message.operation === 'choose' && flow.state === 'profiles') {
        const choice = flow.choices.find(item => item.id === message.choiceId);
        if (!choice) fail('ACCESS');
        return await ticketFor(flow, choice);
      }
      if (message.operation === 'cancel') { await state.remove(flow.id); return { ok: true, state: 'cancelled' }; }
      fail('EXPIRED');
    };
    const handle = async (message, sender) => {
      try {
        const flow = await state.owned(message.flowId, sender);
        if (message.operation === 'cancel') return await perform(flow, message);
        if (inFlight.has(flow.id)) return { ok: false, error: 'Espera a que termine el acceso actual.' };
        inFlight.add(flow.id);
        try { return await perform(flow, message); } finally { inFlight.delete(flow.id); }
      } catch (error) {
        return { ok: false, error: messages[error?.dauCode] || messages.READ };
      } finally { message.password = ''; message.otp = ''; }
    };
    return { ...state, handle };
  };
  const register = dependencies => {
    const api = root.HhrUrgencyApi.create({ fetchImpl: dependencies.fetchImpl });
    const auth = create({ ...dependencies, api });
    const contract = root.HhrRayenMessageContract;
    dependencies.chrome.runtime.onMessage.addListener(contract.createRuntimeRouter({
      [contract.types.URGENCY_DAU_AUTH_REQUEST]: {
        handle: (message, sender) => auth.handle(message, sender), fallback: messages.READ,
      },
    }));
    dependencies.chrome.tabs.onRemoved.addListener(tabId => { void auth.revoke({ tab: { id: tabId } }); });
    return { ...auth, readDau: root.HhrUrgencyDauApi.create({ api, normalizeRun: dependencies.normalizeRun }).read };
  };
  root.HhrUrgencyAuth = { create, register };
})(typeof self !== 'undefined' ? self : globalThis);
