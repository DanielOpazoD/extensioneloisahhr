/**
 * Strict 0-PHI structural DOM skeleton builder and Eloísa drift event collector (DEC-103).
 * Captures ONLY structural HTML tags, allowlisted MUI/HHR component classes, closed-vocabulary
 * developer IDs, icon testids, and ARIA/type state enums — NEVER text nodes, form values, URLs
 * with encounter IDs, patient names, RUNs, or clinician names.
 */
(function (root) {
  'use strict';
  if (root.HhrEloisaDriftSkeleton) return;

  const SCHEMA = 'hhr-eloisa-drift-v1';
  const ALLOWED_CODES = Object.freeze([
    'webpack_drift',
    'view_unrecognized',
    'worklist_jsx_fallback',
    'worklist_sorted_fallback',
    'worklist_nursing_fallback',
    'medication_units_fallback',
  ]);
  const ALLOWED_CODE_SET = new Set(ALLOWED_CODES);
  const SAFE_TOKEN_RE = /^[a-z0-9._:-]{1,64}$/i;
  const SAFE_CLASS_RE = /^(?:Mui[A-Za-z0-9-]+|PrivateSwitchBase-[a-z]+|hhr-[a-z-]+)$/;
  const REACT_ID_RE = /^([:_]r[:_]?)[0-9a-z]*([:_])$/i;
  const ICON_TESTID_RE = /^[A-Z][A-Za-z0-9]{1,48}Icon$/;

  // Hard 0-PHI guards: Chilean RUNs, emails, or long numeric identifiers must never appear.
  const RUN_RE = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/;
  const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const LONG_DIGITS_RE = /\d{7,}/;

  const ROUTE_SEGMENTS = new Set([
    'dashboard', 'encounter-list', 'encounter-list-nurse', 'care-plan-execute',
    'auth', 'login', 'logout', 'reports', 'patients', 'inpatient', 'home',
  ]);

  const DEV_WORDS = new Set((
    'encounter event tab tabs tabpanel panel history care plan summary background discharge list dashboard ' +
    'entry entries section form medication medications dilution no pharma free indication indications ' +
    'procedure procedures diagnosis diagnostic referral request requests order orders test tests ram ' +
    'allergy allergies operation theater input output hydric balance adverse obstetric gynecological vital sign signs physical ' +
    'exam examination shift change observation observations estimated evolution rest nutrition alert alerts ' +
    'daily date time label helper text field button icon root main content header footer title subheader ' +
    'action actions menu item items app appbar bar element dialog modal popover select option checkbox ' +
    'radio switch table row cell head body container wrapper card paper box grid stack mui patient ' +
    'patients hospitalization hospital episode detail details view print filter filters search user role ' +
    'device devices invasive product products instrument instruments evaluation status state type name ' +
    'nurse nursing station worklist hcp long fade clinical operations notices prescription note notes hhr ' +
    'standard single planning schedule treatment today yesterday frame tools start end primary rail execute medical service'
  ).split(' '));

  const STRUCTURAL_ATTRS = Object.freeze([
    'role', 'type', 'aria-selected', 'aria-expanded', 'aria-current', 'aria-haspopup',
  ]);
  const ALLOWED_STATES = new Set((
    'true false mixed page step location tab tablist tabpanel dialog alertdialog alert status menu ' +
    'menubar menuitem combobox listbox option navigation main banner complementary contentinfo form ' +
    'region table grid row cell columnheader button submit reset checkbox radio switch text search ' +
    'number date time progressbar tooltip presentation none'
  ).split(' '));

  const SKIPPED_SELECTOR = 'script,style,link,noscript,iframe,template,' +
    '#hhr-clinical-operations-bar,#hhr-clinical-page-notices,#hhr-prescription-print-modal';

  const splitDevWords = token =>
    token.replace(/\d+/g, '').split(/[-_:]+|(?<=[a-z])(?=[A-Z])/).filter(Boolean);

  const sanitizeDeveloperId = value => {
    const raw = String(value || '').trim();
    if (!raw || raw.length > 80) return '';
    if (REACT_ID_RE.test(raw)) return raw.replace(REACT_ID_RE, '$10$2');
    if (!/^[A-Za-z][\w:-]*$/.test(raw)) return '';
    const words = splitDevWords(raw);
    if (!words.length || !words.every(word => DEV_WORDS.has(word.toLowerCase()))) return '';
    return raw.replace(/\d+/g, '0');
  };

  const normalizeRoutePattern = pathname => {
    const raw = String(pathname || '/').split(/[?#]/)[0];
    const segments = raw.split('/').filter(Boolean).slice(0, 8);
    if (!segments.length) return '/';
    return '/' + segments.map(segment => {
      const lower = segment.toLowerCase();
      if (ROUTE_SEGMENTS.has(lower)) return lower;
      if (/^\d+$/.test(segment)) return ':id';
      if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment)) return ':uuid';
      return ':segment';
    }).join('/');
  };

  const containsPotentialPhi = value => {
    const text = String(value || '');
    if (!text) return false;
    return RUN_RE.test(text) || EMAIL_RE.test(text) || LONG_DIGITS_RE.test(text);
  };

  const safeTarget = raw => {
    const cleaned = root.HhrSharedUtils.foldLower(raw || 'unknown')
      .replace(/[^a-z0-9._:-]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return cleaned && SAFE_TOKEN_RE.test(cleaned) ? cleaned : 'unknown';
  };

  const safeBuildId = raw => {
    const cleaned = String(raw || '').trim();
    if (!cleaned || !SAFE_TOKEN_RE.test(cleaned) || containsPotentialPhi(cleaned)) return 'unknown';
    return cleaned;
  };

  // ISOLATED content scripts cannot access MAIN's globalThis.HhrEloisaBuildId; inspect script src URLs directly.
  const readDocBuildId = doc => {
    const scripts = doc?.scripts || [];
    for (let i = 0; i < scripts.length; i += 1) {
      const src = String(scripts[i]?.src || '');
      const match = /\/_next\/static\/([A-Za-z0-9_-]{4,64})\/_(?:build|ssg)Manifest\.js/.exec(src) ||
        /\/_next\/static\/chunks\/turbopack-([A-Za-z0-9_-]{4,64})\.js/.exec(src);
      if (match) return match[1];
    }
    return '';
  };

  const elementSignature = el => {
    const cls = el.classList ? [...el.classList].filter(c => SAFE_CLASS_RE.test(c)).slice(0, 3).join('.') : '';
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
  };

  const formatElementOpen = el => {
    const parts = [el.tagName.toLowerCase()];
    if (el.id) {
      const safeId = sanitizeDeveloperId(el.id);
      if (safeId) parts.push(`id="${safeId}"`);
    }
    if (el.classList?.length) {
      const classes = [...el.classList].filter(name => SAFE_CLASS_RE.test(name)).slice(0, 5);
      if (classes.length) parts.push(`class="${classes.join(' ')}"`);
    }
    const testId = el.getAttribute?.('data-testid');
    if (testId) {
      const isMuiIcon = el.tagName.toLowerCase() === 'svg' && el.classList?.contains('MuiSvgIcon-root');
      const safeTestId = isMuiIcon && ICON_TESTID_RE.test(testId)
        ? testId
        : sanitizeDeveloperId(testId);
      if (safeTestId) parts.push(`data-testid="${safeTestId}"`);
    }
    for (const attr of STRUCTURAL_ATTRS) {
      const val = el.getAttribute?.(attr);
      if (val && ALLOWED_STATES.has(val.toLowerCase())) {
        parts.push(`${attr}="${val.toLowerCase()}"`);
      }
    }
    return '<' + parts.join(' ') + '>';
  };

  const captureStructuralSkeleton = (rootEl, { maxNodes = 160, maxDepth = 8, maxChars = 6000 } = {}) => {
    if (!rootEl || rootEl.nodeType !== 1) return '';
    const lines = [];
    let count = 0;
    let totalChars = 0;
    // Ignored and compressed siblings must also consume a traversal budget.
    let remaining = maxNodes * 4;

    const pushLine = line => {
      if (totalChars + line.length + 1 > maxChars) {
        remaining = 0;
        return false;
      }
      lines.push(line);
      totalChars += line.length + 1;
      return true;
    };

    const walk = (el, depth) => {
      if (!el || el.nodeType !== 1 || depth > maxDepth || count >= maxNodes) return;
      if (el.matches?.(SKIPPED_SELECTOR)) return;
      count += 1;
      const indent = '  '.repeat(depth);
      if (!pushLine(indent + formatElementOpen(el))) return;
      if (depth >= maxDepth || el.matches?.('svg,canvas,img,video,select,textarea')) return;

      let prevSig = '';
      let run = 0;
      let omitted = 0;
      const flushOmitted = () => {
        if (omitted > 0) {
          pushLine(`${indent}  <!-- +${omitted} -->`);
          omitted = 0;
        }
      };
      for (let child = el.firstElementChild; child && count < maxNodes && remaining > 0; child = child.nextElementSibling) {
        remaining -= 1;
        if (child.matches?.(SKIPPED_SELECTOR)) continue;
        const sig = elementSignature(child);
        run = sig === prevSig ? run + 1 : 0;
        if (run === 0) flushOmitted();
        prevSig = sig;
        if (run >= 3) { omitted += 1; continue; }
        walk(child, depth + 1);
      }
      flushOmitted();
    };

    walk(rootEl, 0);
    const result = lines.join('\n');
    return containsPotentialPhi(result) ? '' : result;
  };

  const collectDomSignals = doc => {
    if (!doc?.querySelector) {
      return Object.freeze({
        hasAppBar: false, hasMain: false, hasTablist: false,
        hasSearchInput: false, hasTable: false, tabIds: Object.freeze([]), sectionIds: Object.freeze([]),
      });
    }
    const tabIds = [...doc.querySelectorAll('[role="tab"][id]')]
      .map(el => sanitizeDeveloperId(el.id)).filter(Boolean).slice(0, 12);
    const sectionIds = [...doc.querySelectorAll(
      'section[id], main [id$="EntrySection"], main [id$="Section"], main [id$="Form"], main .MuiCard-root[id]',
    )].filter(el => el.tagName === 'SECTION' || !el.closest?.('section[id]'))
      .map(el => sanitizeDeveloperId(el.id)).filter(Boolean).slice(0, 24);
    return Object.freeze({
      hasAppBar: Boolean(doc.getElementById('menu-app-bar-element') || doc.querySelector('header.MuiAppBar-root')),
      hasMain: Boolean(doc.querySelector('main')),
      hasTablist: Boolean(doc.querySelector('[role="tablist"]')),
      hasSearchInput: Boolean(doc.getElementById('search-encounter-list')),
      hasTable: Boolean(doc.querySelector('main table')),
      tabIds: Object.freeze([...new Set(tabIds)]),
      sectionIds: Object.freeze([...new Set(sectionIds)]),
    });
  };

  const buildPayload = ({
    code,
    target = 'unknown',
    buildId = '',
    pathname = '',
    doc = root.document,
    win = root,
    extensionVersion = 'unknown',
  } = {}) => {
    const normalizedCode = String(code || '').trim().toLowerCase();
    if (!ALLOWED_CODE_SET.has(normalizedCode)) return null;
    const versionRaw = String(extensionVersion || '').trim();
    const safeVersion = /^\d+\.\d+\.\d+$/.test(versionRaw) ? versionRaw : 'unknown';
    const rootNode = doc?.querySelector?.('main') || doc?.body || null;
    const width = Number(win?.innerWidth) || 0;
    const height = Number(win?.innerHeight) || 0;
    const payload = Object.freeze({
      schema: SCHEMA,
      phiFree: true,
      extensionVersion: safeVersion,
      eloisaBuildId: safeBuildId(buildId || root.HhrEloisaBuildId?.read?.() || readDocBuildId(doc)),
      failureCode: normalizedCode,
      target: safeTarget(target),
      routePattern: normalizeRoutePattern(pathname || win?.location?.pathname || '/'),
      viewport: width > 0 && height > 0 ? `${Math.round(width)}x${Math.round(height)}` : 'unknown',
      domSignals: collectDomSignals(doc),
      skeleton: captureStructuralSkeleton(rootNode),
    });
    return containsPotentialPhi(JSON.stringify(payload)) ? null : payload;
  };

  const OWNER_KEY = 'hhrDriftCollectorOwner';
  const installListener = ({
    win = root,
    doc = root.document,
    sendReport,
    extensionVersion = 'unknown',
    captureDelayMs = 250,
  } = {}) => {
    if (!win?.addEventListener || !doc?.addEventListener || typeof sendReport !== 'function') {
      return { dispose() {} };
    }
    const owner = 'drift-' + Math.random().toString(36).slice(2, 10);
    if (doc.documentElement) doc.documentElement.dataset[OWNER_KEY] = owner;
    const owns = () => !doc.documentElement || doc.documentElement.dataset[OWNER_KEY] === owner;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const listenOpts = controller ? { signal: controller.signal } : undefined;
    const reported = new Set();
    const timers = new Set();

    const emit = (code, target, buildId) => {
      if (!owns()) return;
      const run = () => {
        if (!owns()) return;
        const payload = buildPayload({
          code, target, buildId, pathname: win.location?.pathname || '/', doc, win, extensionVersion,
        });
        if (!payload) return;
        const key = `${payload.eloisaBuildId}|${payload.failureCode}|${payload.target}|${payload.routePattern}`;
        if (reported.size >= 15 || reported.has(key)) return;
        reported.add(key);
        try { Promise.resolve(sendReport(payload)).catch(() => {}); } catch {}
      };
      if (captureDelayMs > 0 && !doc.querySelector?.('main')) {
        const id = win.setTimeout(() => { timers.delete(id); run(); }, captureDelayMs);
        timers.add(id);
      } else {
        run();
      }
    };

    const onDrift = event => {
      const detail = event?.detail;
      if (!detail || typeof detail !== 'object') return;
      emit(detail.code || 'webpack_drift', detail.target || 'unknown', detail.buildId || '');
    };
    const onViewUnrecognized = event => {
      emit('view_unrecognized', String(event?.detail || 'unknown'), '');
    };

    win.addEventListener('hhr-eloisa-drift', onDrift, listenOpts);
    doc.addEventListener('hhr-view-unrecognized', onViewUnrecognized, listenOpts);

    // Flush any early document_start MAIN-world drift events buffered by content-fichamedico.js.
    if (Array.isArray(root.__hhrPendingDriftEvents)) {
      const buffered = root.__hhrPendingDriftEvents.splice(0, 10);
      for (const item of buffered) emit(item.code || 'webpack_drift', item.target || 'unknown', item.buildId || '');
    }

    const dispose = () => {
      if (doc.documentElement?.dataset[OWNER_KEY] === owner) delete doc.documentElement.dataset[OWNER_KEY];
      for (const id of timers) win.clearTimeout?.(id);
      timers.clear();
      if (controller) controller.abort();
      else {
        win.removeEventListener('hhr-eloisa-drift', onDrift);
        doc.removeEventListener('hhr-view-unrecognized', onViewUnrecognized);
      }
    };
    return Object.freeze({ dispose });
  };

  root.HhrEloisaDriftSkeleton = Object.freeze({
    SCHEMA,
    ALLOWED_CODES,
    normalizeRoutePattern,
    containsPotentialPhi,
    captureStructuralSkeleton,
    collectDomSignals,
    buildPayload,
    installListener,
  });
})(typeof self !== 'undefined' ? self : globalThis);
