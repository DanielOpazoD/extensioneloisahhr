import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const loadInto = (context, relPath) => {
  const code = readFileSync(new URL('../../../' + relPath, import.meta.url), 'utf8');
  vm.runInContext(code, context, { filename: relPath });
};

const createPolicyContext = () => {
  const store = new Map();
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => { store.set(key, String(val)); },
    removeItem: key => { store.delete(key); },
    clear: () => { store.clear(); },
  };
  const ctx = vm.createContext({
    console, Object, Array, Set, Map, Promise, Error, Number, String, Boolean, RegExp, Date, Math, JSON, URL,
    setTimeout, clearTimeout, AbortController, localStorage,
  });
  ctx.self = ctx;
  ctx.globalThis = ctx;
  loadInto(ctx, 'extension/contratos/eloisa-feature-policy.js');
  loadInto(ctx, 'extension/estado/eloisa-feature-policy-runtime.js');
  loadInto(ctx, 'extension/contratos/message-contract.js');
  return { ctx, localStorage };
};

const makePolicy = (overrides = {}) => ({
  schemaVersion: 1,
  revision: 2,
  minVersion: '0.48.976',
  medical: {
    worklists: true, chart: true, evolution: false, treatment: true, exams: true, documents: true, nursing: false,
  },
  nursing: {
    worklists: true, chart: true, evolution: true, treatment: false, exams: false, documents: true, nursing: true,
  },
  unknown: {
    worklists: false, chart: false, evolution: false, treatment: false, exams: true, documents: true, nursing: false,
  },
  ...overrides,
});

describe('HhrEloisaFeaturePolicy contract (DEC-210)', () => {
  it('maps clinical roles deterministically and fails safe on contradiction', () => {
    const { ctx } = createPolicyContext();
    const api = ctx.HhrEloisaFeaturePolicy;
    expect(api.resolveClinicalRole('Médico', '1')).toBe('medical');
    expect(api.resolveClinicalRole('Médico Cirujano', 1)).toBe('medical');
    expect(api.resolveClinicalRole('Enfermera', '2')).toBe('nursing');
    expect(api.resolveClinicalRole('Enfermero(a)', 2)).toBe('nursing');
    expect(api.resolveClinicalRole('Médico', '2')).toBe('unknown');
    expect(api.resolveClinicalRole('Enfermera', '1')).toBe('unknown');
    expect(api.resolveClinicalRole('Kinesiólogo', '5')).toBe('unknown');
    expect(api.resolveClinicalRole('', '')).toBe('unknown');
  });

  it('keeps backwards-compatible allow-all when revision is 0 and enforces differential role flags when revision >= 1', () => {
    const { ctx } = createPolicyContext();
    const api = ctx.HhrEloisaFeaturePolicy;

    const unconfigured = api.resolveEffectiveModules({
      policy: api.DEFAULT_POLICY, role: 'unknown', isOff: false, installedVersion: '0.48.976',
    });
    expect(unconfigured.enforced).toBe(false);
    expect(unconfigured.modules.evolution).toBe(true);
    expect(unconfigured.modules.nursing).toBe(true);

    const policy = makePolicy();
    const med = api.resolveEffectiveModules({ policy, role: 'medical', isOff: false, installedVersion: '0.48.976' });
    expect(med.enforced).toBe(true);
    expect(med.modules.evolution).toBe(false);
    expect(med.modules.nursing).toBe(false);
    expect(med.modules.treatment).toBe(true);

    const nurse = api.resolveEffectiveModules({ policy, role: 'nursing', isOff: false, installedVersion: '0.48.976' });
    expect(nurse.enforced).toBe(true);
    expect(nurse.modules.evolution).toBe(true);
    expect(nurse.modules.nursing).toBe(true);
    expect(nurse.modules.treatment).toBe(false);
    expect(nurse.modules.exams).toBe(false);
  });

  it('enforces absolute OFF precedence even over adminPilot and preserves center bundle access', () => {
    const { ctx } = createPolicyContext();
    const api = ctx.HhrEloisaFeaturePolicy;
    const policy = makePolicy();

    const pilotOn = api.resolveEffectiveModules({
      policy, role: 'medical', adminPilot: true, isOff: false, installedVersion: '0.48.976',
    });
    expect(pilotOn.enforced).toBe(false);
    expect(pilotOn.modules.evolution).toBe(true);
    expect(pilotOn.modules.nursing).toBe(true);

    const pilotOff = api.resolveEffectiveModules({
      policy, role: 'medical', adminPilot: true, isOff: true, installedVersion: '0.48.976',
    });
    for (const key of api.MODULE_KEYS) expect(pilotOff.modules[key]).toBe(false);

    expect(api.isBundleAllowed({ bundleName: 'center', policy, role: 'medical', adminPilot: true, isOff: true })).toBe(true);
    expect(api.isBundleAllowed({ bundleName: 'ficha-view', policy, role: 'medical', adminPilot: true, isOff: true })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'worklist', policy, role: 'medical', adminPilot: true, isOff: true })).toBe(false);
  });

  it('gates deferred bundles per role when revision >= 1', () => {
    const { ctx } = createPolicyContext();
    const api = ctx.HhrEloisaFeaturePolicy;
    const policy = makePolicy();

    expect(api.isBundleAllowed({ bundleName: 'nursing-handoff', policy, role: 'medical', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'checklists', policy, role: 'medical', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'templates', policy, role: 'medical', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'reminders', policy, role: 'medical', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'nursing-handoff', policy, role: 'nursing', installedVersion: '0.48.976' })).toBe(true);

    expect(api.isBundleAllowed({ bundleName: 'ficha-care-plan', policy, role: 'nursing', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'care-execution', policy, role: 'nursing', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'exam-request-print', policy, role: 'nursing', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'ficha-care-plan', policy, role: 'medical', installedVersion: '0.48.976' })).toBe(true);

    expect(api.isBundleAllowed({ bundleName: 'worklist', policy, role: 'unknown', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'ficha-view', policy, role: 'unknown', installedVersion: '0.48.976' })).toBe(false);
    expect(api.isBundleAllowed({ bundleName: 'center', policy, role: 'unknown', installedVersion: '0.48.976' })).toBe(true);
  });

  it('mirrors effective flags synchronously in page cache and honors OFF default/flag first (DEC-210, DEC-225)', () => {
    const { ctx, localStorage } = createPolicyContext();
    const api = ctx.HhrEloisaFeaturePolicy;
    const eff = api.resolveEffectiveModules({ policy: makePolicy(), role: 'medical', installedVersion: '0.48.976' });
    api.writePageCache(eff, localStorage);

    // Without an active cached theme, page defaults fail-closed to OFF.
    expect(api.isOriginalModeInPage(localStorage)).toBe(true);
    expect(api.isModuleEnabledInPage('treatment', { storage: localStorage })).toBe(false);
    expect(api.isModuleEnabledInPage('documents', { storage: localStorage, allowInOff: true })).toBe(true);

    localStorage.setItem(api.THEME_CACHE_KEY, 'compact');
    expect(api.isOriginalModeInPage(localStorage)).toBe(false);
    expect(api.isModuleEnabledInPage('evolution', { storage: localStorage })).toBe(false);
    expect(api.isModuleEnabledInPage('nursing', { storage: localStorage })).toBe(false);
    expect(api.isModuleEnabledInPage('treatment', { storage: localStorage })).toBe(true);

    localStorage.setItem(api.ORIGINAL_FLAG, '1');
    expect(api.isOriginalModeInPage(localStorage)).toBe(true);
    expect(api.isModuleEnabledInPage('treatment', { storage: localStorage })).toBe(false);
    expect(api.isModuleEnabledInPage('documents', { storage: localStorage, allowInOff: true })).toBe(true);
  });
});

describe('HhrEloisaFeaturePolicyRuntime worker controller', () => {
  it('never fetches remote endpoint when OFF, prevents CDN revision rollback, and revokes adminPilot on logout', async () => {
    const { ctx } = createPolicyContext();
    const stored = {};
    const chromeApi = {
      storage: {
        local: {
          get: vi.fn(async key => ({ [key]: stored[key] })),
          set: vi.fn(async obj => { Object.assign(stored, obj); }),
        },
      },
    };
    let off = true;
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => makePolicy({ revision: 1 }),
    }));
    const rt = ctx.HhrEloisaFeaturePolicyRuntime.create({
      chromeApi,
      fetchImpl,
      policyContract: ctx.HhrEloisaFeaturePolicy,
      installedVersion: '0.48.976',
      isOff: () => off,
    });
    await rt.ready;
    expect(fetchImpl).not.toHaveBeenCalled();

    // HHR admin pushes rev 2 + adminPilot=true.
    await rt.syncFromHhr({ policy: makePolicy({ revision: 2 }), adminPilot: true });
    expect(stored[ctx.HhrEloisaFeaturePolicy.STORAGE_KEY].adminPilot).toBe(true);
    expect(stored[ctx.HhrEloisaFeaturePolicy.STORAGE_KEY].policy.revision).toBe(2);

    // Turning ON triggers remote refresh, but stale CDN rev 1 must NOT roll back rev 2.
    off = false;
    await rt.refreshRemote({ force: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const st = await rt.getStatus({}, { tab: { id: 10 } });
    expect(st.policy.revision).toBe(2);

    // Per-tab role enforcement + adminPilot override + logout revocation.
    rt.reportTabRole(10, 'medical');
    expect(rt.checkBundleAccess('nursing-handoff', { tab: { id: 10 } })).toEqual({ allowed: true });

    await rt.clearAdminPilot();
    expect(rt.checkBundleAccess('nursing-handoff', { tab: { id: 10 } })).toEqual({
      allowed: false,
      reason: 'module_disabled',
    });

    rt.reportTabRole(11, 'nursing');
    expect(rt.checkBundleAccess('nursing-handoff', { tab: { id: 11 } })).toEqual({ allowed: true });
    expect(rt.checkBundleAccess('ficha-care-plan', { tab: { id: 11 } })).toEqual({
      allowed: false,
      reason: 'module_disabled',
    });

    off = true;
    expect(rt.checkBundleAccess('nursing-handoff', { tab: { id: 11 } })).toEqual({
      allowed: false,
      reason: 'original_mode_off',
    });
    expect(rt.checkBundleAccess('center', { tab: { id: 11 } })).toEqual({ allowed: true });
  });

  it('restricts EXTENSION_POLICY_SYNC strictly to HHR origins and EXTENSION_ROLE_REPORT to top-level Ficha Médico', async () => {
    const { ctx } = createPolicyContext();
    const contract = ctx.HhrRayenMessageContract;
    const syncHandler = vi.fn(async () => ({ ok: true }));
    const roleHandler = vi.fn(async () => ({ ok: true }));
    const router = contract.createRuntimeRouter({
      [contract.types.EXTENSION_POLICY_SYNC]: { handle: syncHandler },
      [contract.types.EXTENSION_ROLE_REPORT]: { handle: roleHandler },
    }, {
      isHhrUrl: url => String(url || '').startsWith('https://hhr-hospitalizados.app'),
      isFichaMedico: url => String(url || '').startsWith('https://fichamedico.rayensalud.cl'),
      isAllowedNonHhrUrl: url => String(url || '').startsWith('https://fichamedico.rayensalud.cl'),
    });

    const call = (msg, sender) => new Promise(resolve => router(msg, sender, resolve));

    const spoofFromEloisa = await call(
      { type: contract.types.EXTENSION_POLICY_SYNC, policy: makePolicy(), adminPilot: true },
      { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list', tab: { url: 'https://fichamedico.rayensalud.cl/' } }
    );
    expect(spoofFromEloisa.code).toBe('SOURCE_NOT_ALLOWED');
    expect(syncHandler).not.toHaveBeenCalled();

    const legitFromHhr = await call(
      { type: contract.types.EXTENSION_POLICY_SYNC, policy: makePolicy(), adminPilot: true },
      { url: 'https://hhr-hospitalizados.app/', tab: { url: 'https://hhr-hospitalizados.app/' } }
    );
    expect(legitFromHhr.ok).toBe(true);
    expect(syncHandler).toHaveBeenCalledTimes(1);

    const roleFromHhr = await call(
      { type: contract.types.EXTENSION_ROLE_REPORT, role: 'nursing' },
      { url: 'https://hhr-hospitalizados.app/', frameId: 0, tab: { url: 'https://hhr-hospitalizados.app/' } }
    );
    expect(roleFromHhr.code).toBe('SOURCE_NOT_ALLOWED');

    const roleFromEloisa = await call(
      { type: contract.types.EXTENSION_ROLE_REPORT, role: 'nursing' },
      { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list', frameId: 0, tab: { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' } }
    );
    expect(roleFromEloisa.ok).toBe(true);
    expect(roleHandler).toHaveBeenCalledTimes(1);
  });

  it('keeps adminSession strictly in chrome.storage.session, broadcasts changes to Ficha tabs, and revokes on logout (DEC-211)', async () => {
    const { ctx } = createPolicyContext();
    const localStored = {};
    const sessionStored = {};
    const tabMessages = [];
    const chromeApi = {
      storage: {
        local: {
          get: vi.fn(async key => ({ [key]: localStored[key] })),
          set: vi.fn(async obj => { Object.assign(localStored, obj); }),
        },
        session: {
          get: vi.fn(async key => (Array.isArray(key)
            ? Object.fromEntries(key.map(k => [k, sessionStored[k]]))
            : { [key]: sessionStored[key] })),
          set: vi.fn(async obj => { Object.assign(sessionStored, obj); }),
          remove: vi.fn(async key => { delete sessionStored[key]; }),
        },
      },
      tabs: {
        query: vi.fn(async () => [{ id: 42 }]),
        sendMessage: vi.fn(async (tabId, msg) => { tabMessages.push({ tabId, msg }); }),
      },
    };
    const rt = ctx.HhrEloisaFeaturePolicyRuntime.create({
      chromeApi,
      fetchImpl: vi.fn(),
      policyContract: ctx.HhrEloisaFeaturePolicy,
      installedVersion: '0.48.977',
      isOff: () => true,
    });
    await rt.ready;
    expect(rt.isAdminSession()).toBe(false);

    // Admin signs into HHR without turning on pilot override: adminSession=true, adminPilot=false.
    const synced = await rt.syncFromHhr({ policy: makePolicy({ revision: 3 }), adminSession: true, adminPilot: false });
    expect(synced.adminSession).toBe(true);
    expect(synced.adminPilot).toBe(false);
    expect(rt.isAdminSession()).toBe(true);
    expect(localStored[ctx.HhrEloisaFeaturePolicy.STORAGE_KEY].adminSession).toBeUndefined();
    expect(sessionStored['hhr-eloisa-admin-session-v1']).toBe(true);
    await vi.waitFor(() =>
      expect(tabMessages).toContainEqual({ tabId: 42, msg: { type: 'RAYEN_EXTENSION_ADMIN_SESSION', adminSession: true } })
    );

    // Worker restart rehydrates adminSession from session storage (still 0-PHI, same Chrome session).
    const restarted = ctx.HhrEloisaFeaturePolicyRuntime.create({
      chromeApi,
      fetchImpl: vi.fn(),
      policyContract: ctx.HhrEloisaFeaturePolicy,
      installedVersion: '0.48.977',
      isOff: () => true,
    });
    await restarted.ready;
    expect(restarted.isAdminSession()).toBe(true);

    // Logout clears both session storage and in-memory adminSession and notifies open Ficha tabs.
    await restarted.clearAdminPilot();
    expect(restarted.isAdminSession()).toBe(false);
    expect(sessionStored['hhr-eloisa-admin-session-v1']).toBeUndefined();
    await vi.waitFor(() =>
      expect(tabMessages).toContainEqual({ tabId: 42, msg: { type: 'RAYEN_EXTENSION_ADMIN_SESSION', adminSession: false } })
    );
  });

  it('persiste tabRoles en chrome.storage.session tras dormir el SW y espera waitReady antes de consultar red en OFF (DEC-219)', async () => {
    const { ctx } = createPolicyContext();
    const localStored = {
      [ctx.HhrEloisaFeaturePolicy.STORAGE_KEY]: {
        policy: makePolicy({ revision: 4 }),
        adminPilot: false,
        fetchedAt: 0,
        source: 'storage',
      },
    };
    const sessionStored = {};
    const chromeApi = {
      storage: {
        local: {
          get: vi.fn(async key => ({ [key]: localStored[key] })),
          set: vi.fn(async obj => { Object.assign(localStored, obj); }),
        },
        session: {
          get: vi.fn(async key => (Array.isArray(key)
            ? Object.fromEntries(key.map(k => [k, sessionStored[k]]))
            : { [key]: sessionStored[key] })),
          set: vi.fn(async obj => { Object.assign(sessionStored, obj); }),
          remove: vi.fn(async key => { delete sessionStored[key]; }),
        },
      },
    };
    let off = false;
    let resolveReady;
    const waitReady = new Promise(resolve => { resolveReady = resolve; });
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => makePolicy({ revision: 4 }) }));

    const first = ctx.HhrEloisaFeaturePolicyRuntime.create({
      chromeApi,
      fetchImpl,
      policyContract: ctx.HhrEloisaFeaturePolicy,
      installedVersion: '0.48.985',
      isOff: () => off,
      waitReady,
    });
    // Simula que storage.local resuelve OFF después de crear el runtime: jamás debe disparar fetch remoto.
    off = true;
    resolveReady();
    await first.ready;
    expect(fetchImpl).not.toHaveBeenCalled();

    // Registra rol nursing en pestaña 77 y simula reinicio frío del SW (30 s idle).
    off = false;
    first.reportTabRole(77, 'nursing');
    await Promise.resolve();
    expect(sessionStored['hhr-eloisa-tab-roles-v1']).toEqual({ '77': 'nursing' });

    const wokeCallsBefore = chromeApi.storage.session.get.mock.calls.length;
    const woken = ctx.HhrEloisaFeaturePolicyRuntime.create({
      chromeApi,
      fetchImpl,
      policyContract: ctx.HhrEloisaFeaturePolicy,
      installedVersion: '0.48.985',
      isOff: () => false,
    });
    await woken.ready;
    // Batches adminSession + tabRoles into 1 storage.session.get IPC per SW wakeup (DEC-227).
    expect(chromeApi.storage.session.get.mock.calls.length - wokeCallsBefore).toBe(1);
    expect(woken.getTabRole(77)).toBe('nursing');
    expect(woken.checkBundleAccess('nursing-handoff', { tab: { id: 77 } })).toEqual({ allowed: true });

    woken.clearTabRole(77);
    await Promise.resolve();
    expect(woken.getTabRole(77)).toBe('unknown');
    expect(sessionStored['hhr-eloisa-tab-roles-v1']).toBeUndefined();
  });
});
