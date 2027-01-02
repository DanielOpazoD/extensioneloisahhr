/**
 * MV3 service-worker controller for the role-differentiated Eloísa feature policy (DEC-210).
 * Keeps cached 0-PHI policy in chrome.storage.local, refreshes from the public Santiago endpoint
 * only when ON, accepts live admin updates from verified HHR tabs, and clears adminPilot on logout.
 */
(function (root) {
  'use strict';
  if (root.HhrEloisaFeaturePolicyRuntime) return;

  const DEFAULT_REFRESH_MS = 15 * 60 * 1000;
  const FETCH_TIMEOUT_MS = 6_000;
  const MAX_TAB_ROLES = 120;
  const SESSION_ADMIN_KEY = 'hhr-eloisa-admin-session-v1';
  const SESSION_TAB_ROLES_KEY = 'hhr-eloisa-tab-roles-v1';
  const FICHA_TAB_PATTERN = 'https://fichamedico.rayensalud.cl/*';

  const create = ({
    chromeApi,
    fetchImpl = (...args) => fetch(...args),
    policyContract = root.HhrEloisaFeaturePolicy,
    installedVersion = '',
    isOff = () => false,
    waitReady = null,
    initialLocalPromise = null,
    initialSessionPromise = null,
    now = () => Date.now(),
    refreshIntervalMs = DEFAULT_REFRESH_MS,
  }) => {
    const storage = chromeApi?.storage?.local;
    const sessionStorage = chromeApi?.storage?.session;
    const state = {
      policy: policyContract.DEFAULT_POLICY,
      adminPilot: false,
      adminSession: false,
      fetchedAt: 0,
      source: 'default',
    };
    const tabRoles = new Map();
    let inflight = null;
    let hydrated = false;

    const persist = async () => {
      if (!storage || typeof storage.set !== 'function') return;
      try {
        await storage.set({
          [policyContract.STORAGE_KEY]: {
            policy: state.policy,
            adminPilot: state.adminPilot,
            fetchedAt: state.fetchedAt,
            source: state.source,
          },
        });
      } catch (_error) { /* Storage failure keeps in-memory policy safely. */ }
    };

    const persistAdminSession = async () => {
      if (!sessionStorage) return;
      try {
        if (state.adminSession && typeof sessionStorage.set === 'function') {
          await sessionStorage.set({ [SESSION_ADMIN_KEY]: true });
        } else if (!state.adminSession && typeof sessionStorage.remove === 'function') {
          await sessionStorage.remove(SESSION_ADMIN_KEY);
        }
      } catch (_error) { /* Session storage failure keeps in-memory state safely. */ }
    };

    const persistTabRoles = () => {
      if (!sessionStorage) return;
      try {
        if (tabRoles.size === 0 && typeof sessionStorage.remove === 'function') {
          Promise.resolve(sessionStorage.remove(SESSION_TAB_ROLES_KEY)).catch(() => {});
          return;
        }
        if (typeof sessionStorage.set === 'function') {
          const snapshot = {};
          for (const [id, role] of tabRoles.entries()) snapshot[String(id)] = role;
          Promise.resolve(sessionStorage.set({ [SESSION_TAB_ROLES_KEY]: snapshot })).catch(() => {});
        }
      } catch (_error) { /* Session storage failure keeps in-memory roles safely. */ }
    };

    const notifyAdminSession = () => {
      if (typeof chromeApi?.tabs?.query !== 'function' || typeof chromeApi?.tabs?.sendMessage !== 'function') return;
      try {
        Promise.resolve(chromeApi.tabs.query({ url: FICHA_TAB_PATTERN })).then(tabs => {
          if (!Array.isArray(tabs)) return;
          for (const tab of tabs) {
            if (!Number.isInteger(tab?.id)) continue;
            try {
              Promise.resolve(chromeApi.tabs.sendMessage(tab.id, {
                type: 'RAYEN_EXTENSION_ADMIN_SESSION',
                adminSession: state.adminSession,
              })).catch(() => {});
            } catch (_error) { /* Ignore closed or non-listening tabs. */ }
          }
        }).catch(() => {});
      } catch (_error) { /* Ignore non-extension harnesses. */ }
    };

    const getTabRole = tabId => {
      if (!Number.isInteger(tabId)) return 'unknown';
      return tabRoles.get(tabId) || 'unknown';
    };

    const reportTabRole = (tabId, role) => {
      const normalized = policyContract.normalizeRole(role);
      if (Number.isInteger(tabId)) {
        const previous = tabRoles.get(tabId);
        if (!tabRoles.has(tabId) && tabRoles.size >= MAX_TAB_ROLES) {
          const oldest = tabRoles.keys().next().value;
          if (oldest !== undefined) tabRoles.delete(oldest);
        }
        tabRoles.set(tabId, normalized);
        if (previous !== normalized) persistTabRoles();
      }
      return { ok: true, role: normalized };
    };

    const clearTabRole = tabId => {
      if (Number.isInteger(tabId) && tabRoles.delete(tabId)) persistTabRoles();
    };

    const buildStatus = sender => {
      const role = getTabRole(sender?.tab?.id);
      const effective = policyContract.resolveEffectiveModules({
        policy: state.policy,
        role,
        adminPilot: state.adminPilot,
        isOff: Boolean(isOff()),
        installedVersion,
      });
      return {
        ok: true,
        policy: state.policy,
        adminPilot: state.adminPilot,
        adminSession: state.adminSession,
        source: state.source,
        fetchedAt: state.fetchedAt,
        role,
        effective,
      };
    };

    const fetchRemoteOnce = async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
      try {
        const res = await fetchImpl(policyContract.POLICY_ENDPOINT, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          credentials: 'omit',
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (!res || !res.ok) return null;
        const json = await res.json();
        if (!json || typeof json !== 'object' || json.schemaVersion !== policyContract.SCHEMA_VERSION) return null;
        return policyContract.normalizePolicy(json);
      } catch (_error) {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    const refreshRemote = async ({ force = false } = {}) => {
      if (isOff()) return buildStatus();
      const age = now() - state.fetchedAt;
      if (!force && state.fetchedAt > 0 && age >= 0 && age < refreshIntervalMs) return buildStatus();
      if (inflight) return inflight;
      inflight = (async () => {
        const remote = await fetchRemoteOnce();
        if (remote) {
          // Never let a stale CDN-cached revision roll back a fresher HHR-pushed revision.
          if (remote.revision >= state.policy.revision) {
            state.policy = remote;
            state.source = 'remote';
          }
          state.fetchedAt = now();
          await persist();
        }
        return buildStatus();
      })().finally(() => { inflight = null; });
      return inflight;
    };

    const syncFromHhr = async ({ policy, adminPilot, adminSession } = {}) => {
      await ready;
      const nextPolicy = policyContract.normalizePolicy(policy);
      if (nextPolicy.revision >= state.policy.revision) {
        state.policy = nextPolicy;
        state.source = 'hhr-bridge';
      }
      const nextAdminSession = typeof adminSession === 'boolean' ? adminSession : adminPilot === true;
      const sessionChanged = state.adminSession !== nextAdminSession;
      state.adminSession = nextAdminSession;
      state.adminPilot = nextAdminSession && adminPilot === true;
      state.fetchedAt = now();
      await Promise.all([persist(), persistAdminSession()]);
      if (sessionChanged) notifyAdminSession();
      return buildStatus();
    };

    const clearAdminPilot = async () => {
      await ready;
      const hadPilot = state.adminPilot;
      const hadSession = state.adminSession;
      if (!hadPilot && !hadSession) return { ok: true, cleared: false };
      state.adminPilot = false;
      state.adminSession = false;
      await Promise.all([
        hadPilot ? persist() : Promise.resolve(),
        hadSession ? persistAdminSession() : Promise.resolve(),
      ]);
      if (hadSession) notifyAdminSession();
      return { ok: true, cleared: true };
    };

    const isBundleAllowed = (bundleName, sender) => policyContract.isBundleAllowed({
      bundleName,
      policy: state.policy,
      role: getTabRole(sender?.tab?.id),
      adminPilot: state.adminPilot,
      isOff: Boolean(isOff()),
      installedVersion,
    });

    const checkBundleAccess = (bundleName, sender) => {
      if (isBundleAllowed(bundleName, sender)) return { allowed: true };
      return { allowed: false, reason: isOff() ? 'original_mode_off' : 'module_disabled' };
    };

    const getStatus = async (message, sender) => {
      await ready;
      if (message?.refresh === true && !isOff()) {
        await refreshRemote({ force: true });
      }
      return buildStatus(sender);
    };

    const onOriginalModeChanged = off => {
      if (!off) void ready.then(() => refreshRemote());
    };

    const ready = (async () => {
      const readLocal = initialLocalPromise && typeof initialLocalPromise.then === 'function'
        ? Promise.resolve(initialLocalPromise).catch(() => null)
        : storage && typeof storage.get === 'function'
          ? Promise.resolve(storage.get(policyContract.STORAGE_KEY)).catch(() => null)
          : Promise.resolve(null);
      const readSession = initialSessionPromise && typeof initialSessionPromise.then === 'function'
        ? Promise.resolve(initialSessionPromise).catch(() => null)
        : sessionStorage && typeof sessionStorage.get === 'function'
          ? Promise.resolve(sessionStorage.get([SESSION_ADMIN_KEY, SESSION_TAB_ROLES_KEY])).catch(() => null)
          : Promise.resolve(null);
      const readWait = waitReady ? Promise.resolve(waitReady).catch(() => null) : Promise.resolve(null);
      const [stored, sessionStored] = await Promise.all([readLocal, readSession, readWait]);
      const entry = stored?.[policyContract.STORAGE_KEY];
      if (entry && typeof entry === 'object') {
        if (entry.policy) state.policy = policyContract.normalizePolicy(entry.policy);
        state.adminPilot = entry.adminPilot === true;
        state.fetchedAt = Number(entry.fetchedAt) || 0;
        state.source = typeof entry.source === 'string' ? entry.source : 'storage';
      }
      state.adminSession = sessionStored?.[SESSION_ADMIN_KEY] === true;
      const storedRoles = sessionStored?.[SESSION_TAB_ROLES_KEY];
      if (storedRoles && typeof storedRoles === 'object') {
        for (const [rawId, rawRole] of Object.entries(storedRoles)) {
          const id = Number(rawId);
          if (!Number.isInteger(id) || tabRoles.has(id) || tabRoles.size >= MAX_TAB_ROLES) continue;
          tabRoles.set(id, policyContract.normalizeRole(rawRole));
        }
      }
      hydrated = true;
      if (!isOff()) void refreshRemote();
    })();

    return Object.freeze({
      ready,
      isHydrated: () => hydrated,
      refreshRemote,
      syncFromHhr,
      clearAdminPilot,
      isAdminSession: () => state.adminSession,
      reportTabRole,
      clearTabRole,
      getTabRole,
      isBundleAllowed,
      checkBundleAccess,
      getStatus,
      onOriginalModeChanged,
    });
  };

  const api = Object.freeze({ create });
  root.HhrEloisaFeaturePolicyRuntime = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
