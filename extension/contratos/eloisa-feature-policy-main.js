/**
 * Canonical 0-PHI role-based feature policy contract for Eloísa HHR (DEC-210).
 * Pure and side-effect free: loaded in the service worker, MAIN world, and ISOLATED world.
 * Invariant: OFF («Eloísa original») always wins over every Eloísa-modifying module.
 */
(function (root) {
  'use strict';
  if (root.HhrEloisaFeaturePolicy) return;

  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = 'hhr-eloisa-feature-policy-v1';
  const PAGE_CACHE_KEY = 'hhr-eloisa-policy-v1';
  const ORIGINAL_FLAG = 'hhr-eloisa-original';
  const THEME_CACHE_KEY = 'hhr-ficha-theme-cache-v1';
  const DEFAULT_THEME = 'off';
  const ACTIVE_THEMES = Object.freeze(['compact', 'balanced', 'reading']);
  const POLICY_ENDPOINT = 'https://southamerica-west1-hhr-pruebas.cloudfunctions.net/eloisaExtensionPolicySantiago';
  const ROLE_EVENT = 'HHR_CLINICAL_ROLE_RESOLVED';
  const POLICY_EVENT = 'HHR_FEATURE_POLICY_CHANGED';

  const MODULE_KEYS = Object.freeze([
    'worklists',
    'chart',
    'evolution',
    'treatment',
    'exams',
    'documents',
    'nursing',
  ]);
  const ROLE_KEYS = Object.freeze(['medical', 'nursing', 'unknown']);

  const MODULE_LABELS = Object.freeze({
    worklists: 'Listas de trabajo',
    chart: 'Ficha clínica',
    evolution: 'Evolución y borradores',
    treatment: 'Plan y fármacos',
    exams: 'Exámenes',
    documents: 'Recetas y documentos',
    nursing: 'Enfermería',
  });

  const ROLE_LABELS = Object.freeze({
    medical: 'Médico',
    nursing: 'Enfermería',
    unknown: 'Otro / sin rol',
  });

  const ALL_ENABLED = Object.freeze({
    worklists: true,
    chart: true,
    evolution: true,
    treatment: true,
    exams: true,
    documents: true,
    nursing: true,
  });

  const ALL_DISABLED = Object.freeze({
    worklists: false,
    chart: false,
    evolution: false,
    treatment: false,
    exams: false,
    documents: false,
    nursing: false,
  });

  const DEFAULT_POLICY = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    revision: 0,
    minVersion: '0.48.976',
    medical: Object.freeze({
      worklists: true,
      chart: true,
      evolution: true,
      treatment: true,
      exams: true,
      documents: true,
      nursing: false,
    }),
    nursing: Object.freeze({
      worklists: true,
      chart: true,
      evolution: true,
      treatment: true,
      exams: true,
      documents: true,
      nursing: true,
    }),
    unknown: Object.freeze({
      worklists: true,
      chart: true,
      evolution: false,
      treatment: true,
      exams: true,
      documents: true,
      nursing: false,
    }),
  });

  const BUNDLE_MODULE = Object.freeze({
    center: null,
    'eloisa-drift': null,
    worklist: 'worklists',
    'ficha-view': 'chart',
    'ficha-reference': 'chart',
    'ficha-history': 'chart',
    'ficha-discharge': 'chart',
    'ficha-care-plan': 'treatment',
    'care-execution': 'treatment',
    'exam-request-print': 'exams',
    'menu-actions': 'documents',
    'nursing-handoff': 'nursing',
    checklists: 'nursing',
    templates: 'nursing',
    reminders: 'nursing',
  });

  const VERSION_RE = /^\d+\.\d+\.\d+$/;
  const parseVersionParts = value => String(value || '').trim().split('.').map(part => Number(part) || 0);
  const compareVersions = (left, right) => {
    const a = parseVersionParts(left);
    const b = parseVersionParts(right);
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i += 1) {
      const diff = (a[i] || 0) - (b[i] || 0);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
  };

  const normalizeRoleModules = (raw, fallback) => {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = {};
    for (const key of MODULE_KEYS) {
      out[key] = typeof src[key] === 'boolean' ? src[key] : Boolean(fallback[key]);
    }
    return Object.freeze(out);
  };

  const normalizePolicy = raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_POLICY;
    if (raw.schemaVersion !== undefined && raw.schemaVersion !== SCHEMA_VERSION) return DEFAULT_POLICY;
    const rev = Number(raw.revision);
    const revision = Number.isInteger(rev) && rev >= 0 ? rev : 0;
    const minVersion = typeof raw.minVersion === 'string' && VERSION_RE.test(raw.minVersion.trim())
      ? raw.minVersion.trim()
      : DEFAULT_POLICY.minVersion;
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      revision,
      minVersion,
      medical: normalizeRoleModules(raw.medical, DEFAULT_POLICY.medical),
      nursing: normalizeRoleModules(raw.nursing, DEFAULT_POLICY.nursing),
      unknown: normalizeRoleModules(raw.unknown, DEFAULT_POLICY.unknown),
    });
  };

  const normalizeRole = value => (value === 'medical' || value === 'nursing' ? value : 'unknown');

  const resolveClinicalRole = (role, practitionerRoleId) => {
    const roleName = String(role || '').trim();
    const normalizedRole = roleName.toLowerCase().replace(/\s+/g, ' ');
    const nameKind = /^(m[eé]dico|m[eé]dico cirujano|cirujano)$/.test(normalizedRole)
      ? 'medical'
      : /^enfermer(?:a|o|a\(o\)|o\(a\))?$/.test(normalizedRole)
        ? 'nursing'
        : '';
    const rawRoleId = String(practitionerRoleId == null ? '' : practitionerRoleId).trim();
    const roleId = Number(rawRoleId);
    const idKind = roleId === 1 ? 'medical' : roleId === 2 ? 'nursing' : '';
    if (rawRoleId) return idKind && (!roleName || nameKind === idKind) ? idKind : 'unknown';
    return nameKind || 'unknown';
  };

  const resolveEffectiveModules = ({
    policy = DEFAULT_POLICY,
    role = 'unknown',
    adminPilot = false,
    isOff = false,
    installedVersion = '',
  } = {}) => {
    const normalized = normalizePolicy(policy);
    const safeRole = normalizeRole(role);
    const pilot = adminPilot === true;
    const off = isOff === true;
    const versionOk = !installedVersion || !VERSION_RE.test(String(installedVersion).trim()) ||
      compareVersions(installedVersion, normalized.minVersion) >= 0;
    const enforced = normalized.revision > 0 && !pilot && versionOk;
    const barModules = enforced ? normalized[safeRole] : ALL_ENABLED;
    const modules = off ? ALL_DISABLED : barModules;
    return Object.freeze({
      role: safeRole,
      revision: normalized.revision,
      minVersion: normalized.minVersion,
      adminPilot: pilot,
      isOff: off,
      enforced,
      modules,
      barModules,
    });
  };

  const bundleModuleFor = bundleName => (
    Object.prototype.hasOwnProperty.call(BUNDLE_MODULE, bundleName) ? BUNDLE_MODULE[bundleName] : null
  );

  const isBundleAllowed = ({
    bundleName,
    policy = DEFAULT_POLICY,
    role = 'unknown',
    adminPilot = false,
    isOff = false,
    installedVersion = '',
  } = {}) => {
    const name = String(bundleName || '').trim();
    if (!name || name === 'center') return true;
    if (isOff === true) return false;
    if (name === 'eloisa-drift') return true;
    const effective = resolveEffectiveModules({ policy, role, adminPilot, isOff: false, installedVersion });
    if (name === 'ficha-reference') {
      return Boolean(effective.modules.chart || effective.modules.evolution || effective.modules.treatment);
    }
    const mod = bundleModuleFor(name);
    if (!mod) return true;
    return effective.modules[mod] === true;
  };

  const readPageCache = (storage = null) => {
    const area = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    if (!area || typeof area.getItem !== 'function') return null;
    try {
      const raw = area.getItem(PAGE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.v !== SCHEMA_VERSION) return null;
      return parsed;
    } catch (_error) {
      return null;
    }
  };

  const writePageCache = (effective, storage = null) => {
    const area = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    if (!area || typeof area.setItem !== 'function') return false;
    try {
      if (!effective) {
        area.removeItem?.(PAGE_CACHE_KEY);
        return true;
      }
      area.setItem(PAGE_CACHE_KEY, JSON.stringify({
        v: SCHEMA_VERSION,
        r: Number(effective.revision) || 0,
        role: normalizeRole(effective.role),
        pilot: effective.adminPilot === true,
        e: effective.enforced === true,
        m: effective.modules || ALL_ENABLED,
        b: effective.barModules || ALL_ENABLED,
      }));
      return true;
    } catch (_error) {
      return false;
    }
  };

  const isActiveTheme = value => ACTIVE_THEMES.includes(value);

  const isOriginalModeInPage = (storage = null) => {
    const area = storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    if (!area || typeof area.getItem !== 'function') return true;
    try {
      if (area.getItem(ORIGINAL_FLAG) === '1') return true;
      return !isActiveTheme(area.getItem(THEME_CACHE_KEY));
    } catch (_error) {
      return true;
    }
  };

  const isModuleEnabledInPage = (moduleKey, options = {}) => {
    const key = String(moduleKey || '');
    if (!MODULE_KEYS.includes(key)) return true;
    const area = options.storage || (typeof globalThis !== 'undefined' ? globalThis.localStorage : null);
    const allowInOff = options.allowInOff === true;
    if (!allowInOff && isOriginalModeInPage(area)) return false;
    const cached = readPageCache(area);
    if (!cached || !cached.e) return true;
    const map = allowInOff ? cached.b : cached.m;
    return map?.[key] !== false;
  };

  const api = Object.freeze({
    SCHEMA_VERSION,
    STORAGE_KEY,
    PAGE_CACHE_KEY,
    ORIGINAL_FLAG,
    THEME_CACHE_KEY,
    DEFAULT_THEME,
    ACTIVE_THEMES,
    POLICY_ENDPOINT,
    ROLE_EVENT,
    POLICY_EVENT,
    MODULE_KEYS,
    ROLE_KEYS,
    MODULE_LABELS,
    ROLE_LABELS,
    ALL_ENABLED,
    ALL_DISABLED,
    DEFAULT_POLICY,
    BUNDLE_MODULE,
    isActiveTheme,
    isOriginalModeInPage,
    compareVersions,
    normalizeRoleModules,
    normalizePolicy,
    normalizeRole,
    resolveClinicalRole,
    resolveEffectiveModules,
    bundleModuleFor,
    isBundleAllowed,
    readPageCache,
    writePageCache,
    isModuleEnabledInPage,
  });

  root.HhrEloisaFeaturePolicy = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
