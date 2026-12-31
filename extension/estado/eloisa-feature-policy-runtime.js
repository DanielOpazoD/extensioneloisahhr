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

  const create = ({
    chromeApi,
    fetchImpl = (...args) => fetch(...args),
    policyContract = root.HhrEloisaFeaturePolicy,
    installedVersion = '',
    isOff = () => false,
    now = () => Date.now(),
    refreshIntervalMs = DEFAULT_REFRESH_MS,
  }) => {
    const storage = chromeApi?.storage?.local;
    const state = {
      policy: policyContract.DEFAULT_POLICY,
      adminPilot: false,
      fetchedAt: 0,
      source: 'default',
    };
    const tabRoles = new Map();
    let inflight = null;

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

    const getTabRole = tabId => {
      if (!Number.isInteger(tabId)) return 'unknown';
      return tabRoles.get(tabId) || 'unknown';
    };

    const reportTabRole = (tabId, role) => {
      const normalized = policyContract.normalizeRole(role);
      if (Number.isInteger(tabId)) {
        if (!tabRoles.has(tabId) && tabRoles.size >= MAX_TAB_ROLES) {
          const oldest = tabRoles.keys().next().value;
          if (oldest !== undefined) tabRoles.delete(oldest);
        }
        tabRoles.set(tabId, normalized);
      }
      return { ok: true, role: normalized };
    };

    const clearTabRole = tabId => {
      if (Number.isInteger(tabId)) tabRoles.delete(tabId);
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

    const syncFromHhr = async ({ policy, adminPilot } = {}) => {
      const nextPolicy = policyContract.normalizePolicy(policy);
      if (nextPolicy.revision >= state.policy.revision) {
        state.policy = nextPolicy;
        state.source = 'hhr-bridge';
      }
      state.adminPilot = adminPilot === true;
      state.fetchedAt = now();
      await persist();
      return buildStatus();
    };

    const clearAdminPilot = async () => {
      if (!state.adminPilot) return { ok: true, cleared: false };
      state.adminPilot = false;
      await persist();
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
      if (storage && typeof storage.get === 'function') {
        try {
          const stored = await storage.get(policyContract.STORAGE_KEY);
          const entry = stored?.[policyContract.STORAGE_KEY];
          if (entry && typeof entry === 'object') {
            if (entry.policy) state.policy = policyContract.normalizePolicy(entry.policy);
            state.adminPilot = entry.adminPilot === true;
            state.fetchedAt = Number(entry.fetchedAt) || 0;
            state.source = typeof entry.source === 'string' ? entry.source : 'storage';
          }
        } catch (_error) { /* Fall back to default policy cleanly. */ }
      }
      if (!isOff()) void refreshRemote();
    })();

    return Object.freeze({
      ready,
      refreshRemote,
      syncFromHhr,
      clearAdminPilot,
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
