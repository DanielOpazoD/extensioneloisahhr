/**
 * hhr-ui-styles.js (ISOLATED world, loaded right before centro/hhr-ui.js)
 *
 * The roles of the ficha as Centro HHR reads them (ficha/hhr-ficha-tokens.css), the stroke icon set and the
 * Shadow DOM stylesheet of the floating/appbar operations bar. Consumed by centro/hhr-ui.js through
 * globalThis.HhrUiStyles.
 */
(() => {
  'use strict';
  if (globalThis.HhrUiStyles) return;

  // --- The roles of the ficha (docs/estilo-ficha.md, rule 38; DEC-123) ---
  // Centro HHR draws in the vocabulary of the ficha: a colour is named by what it does (ink, action, line, flag…)
  // and reads its token. The fallback of each var() is the token's own value, for the pages where the tokens are
  // not in scope (Eloísa original, a page with no ficha): there the bar draws the same.
  const roles = Object.freeze({
    ink: 'var(--hhr-ficha-ink, #212121)',
    inkSoft: 'var(--hhr-ficha-ink-soft, #4a4a4a)',
    muted: 'var(--hhr-ficha-muted, #666)',
    surface: 'var(--hhr-ficha-surface, #fff)',
    band: 'var(--hhr-ficha-band, #f2f6f4)',
    rail: 'var(--hhr-ficha-rail, #f7f9f8)',
    line: 'var(--hhr-ficha-line, #dce5e2)',
    lineSoft: 'var(--hhr-ficha-line-soft, #e1e9e6)',
    action: 'var(--hhr-ficha-action, #285f59)',
    actionHover: 'var(--hhr-ficha-action-hover, #e8f2ef)',
    actionFillHover: 'var(--hhr-ficha-action-fill-hover, #1f4d48)',
    buttonLineHover: 'var(--hhr-ficha-button-line-hover, #9dbfb5)',
    focus: 'var(--hhr-ficha-focus, #086b63)',
    accent: 'var(--hhr-ficha-accent, #31877c)',
    buttonLine: 'var(--hhr-ficha-button-line, #c4d8d1)',
    completeBand: 'var(--hhr-ficha-complete-band, #e8f3ee)',
    completeInk: 'var(--hhr-ficha-complete-ink, #225a45)',
    flag: 'var(--hhr-ficha-flag, #b5793f)',
    attentionBand: 'var(--hhr-ficha-attention-band, #fbeedd)',
    attentionInk: 'var(--hhr-ficha-attention-ink, #7a4510)',
    alarm: 'var(--hhr-ficha-alarm, #c62828)',
    disabled: 'var(--hhr-ficha-disabled, #98a39f)',
    tip: 'var(--hhr-ficha-tip, #17322d)',
    tipInk: 'var(--hhr-ficha-tip-ink, #f6faf8)',
    floatingShadow: 'var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%))',
    veil: 'var(--hhr-ficha-veil, rgb(17 38 34 / 32%))',
    sans: 'var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif)',
    textTag: 'var(--hhr-ficha-text-tag, .6875rem)',
    textMeta: 'var(--hhr-ficha-text-meta, .75rem)',
    textBody: 'var(--hhr-ficha-text-body, .8125rem)',
    textTitle: 'var(--hhr-ficha-text-title, .9375rem)',
    strong: 'var(--hhr-ficha-weight-strong, 600)',
    radius: 'var(--hhr-ficha-radius, 8px)',
    buttonRadius: 'var(--hhr-ficha-button-radius, 6px)',
  });
  const r = roles;

  // --- The names the other sheets of Centro HHR still read, each one a role of the ficha (DEC-123) ---
  // Green for a connection in order is the accent, amber for one that is degraded the flag and red the alarm: each
  // reads at 3:1 or more as a dot on white (WCAG 1.4.11), which the earlier green and amber did not.
  const tokens = Object.freeze({
    teal700: r.action,
    teal600: r.accent,
    teal500: r.action,
    tealInk: r.action,
    teal050: r.actionHover,
    ink900: r.ink,
    ink700: r.inkSoft,
    ink500: r.muted,
    line200: r.line,
    surface: r.surface,
    green600: r.accent,
    greenInk: r.completeInk,
    amber600: r.flag,
    amberInk: r.attentionInk,
    red600: r.alarm,
    redInk: r.alarm,
  });

  const tokenVars = `
      --hhr-teal-700: ${tokens.teal700};
      --hhr-teal-600: ${tokens.teal600};
      --hhr-teal-500: ${tokens.teal500};
      --hhr-teal-ink: ${tokens.tealInk};
      --hhr-teal-050: ${tokens.teal050};
      --hhr-ink-900: ${tokens.ink900};
      --hhr-ink-700: ${tokens.ink700};
      --hhr-ink-500: ${tokens.ink500};
      --hhr-line-200: ${tokens.line200};
      --hhr-surface: ${tokens.surface};
      --hhr-green-600: ${tokens.green600};
      --hhr-green-ink: ${tokens.greenInk};
      --hhr-amber-600: ${tokens.amber600};
      --hhr-amber-ink: ${tokens.amberInk};
      --hhr-red-600: ${tokens.red600};
      --hhr-red-ink: ${tokens.redInk};
      --hhr-font: ${r.sans};
      --hhr-radius: ${r.radius};
      --hhr-radius-sm: ${r.buttonRadius};
      --hhr-shadow-float: ${r.floatingShadow};
      --hhr-focus-ring: 0 0 0 2px ${r.focus};
  `;

  /** CSS-variable block reusable on light-DOM roots (e.g. the Centro HHR modal). */
  const tokenRule = selector => `${selector} {${tokenVars}}`;

  // --- Stroke icon set (24×24, consistent 1.9 stroke, lucide-inspired) ---
  const strokeIcon = paths =>
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"' +
    ` stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

  const icons = {
    center: strokeIcon(
      '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/>' +
      '<rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'
    ),
    update: strokeIcon('<path d="M12 3v12m-5-5 5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
    antecedents: strokeIcon(
      '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'
    ),
    recipes: strokeIcon(
      '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>' +
      '<path d="M14 3v6h6M8 17v-6h2a2 2 0 0 1 0 4H8m2 0 4 5m0-5-4 5"/>'
    ),
    indications: strokeIcon(
      '<path d="M14.5 2.5H6a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8L14.5 2.5Z"/>' +
      '<path d="M14 2.5V8h6"/><path d="M15.5 13h-7"/><path d="M15.5 17h-7"/>'
    ),
    results: strokeIcon('<path d="M6 3h12v18H6z"/><path d="M8 13h2l2-4 2 6 1-2h1"/>'),
    lab: strokeIcon(
      '<path d="M9.5 2.5v6.6L4 18.9a1.9 1.9 0 0 0 1.7 2.8h12.6a1.9 1.9 0 0 0 1.7-2.8L14.5 9.1V2.5"/>' +
      '<path d="M8 2.5h8"/><path d="M6.6 15.5h10.8"/>'
    ),
    imaging: strokeIcon(
      '<circle cx="12" cy="12" r="3.2"/>' +
      '<path d="M4 8V6a2 2 0 0 1 2-2h2"/><path d="M16 4h2a2 2 0 0 1 2 2v2"/>' +
      '<path d="M20 16v2a2 2 0 0 1-2 2h-2"/><path d="M8 20H6a2 2 0 0 1-2-2v-2"/>'
    ),
    calendar: strokeIcon(
      '<rect x="3" y="5" width="18" height="16" rx="3"/>' +
      '<path d="M7 3v5m10-5v5M3 10h18m-12 5h2m3 0h2m-7 3h2"/>'
    ),
    chevronsRight: strokeIcon('<path d="m7 7 5 5-5 5"/><path d="m13 7 5 5-5 5"/>'),
    chevronDown: strokeIcon('<path d="m6 9 6 6 6-6"/>'),
    settings: strokeIcon(
      '<path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h6m4 0h6"/>' +
      '<circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="12" cy="18" r="2"/>'
    ),
    userAdd: strokeIcon(
      '<circle cx="9.5" cy="8" r="3.5"/><path d="M3.5 19.5c.7-3.2 3.1-5 6-5s5.3 1.8 6 5"/>' +
      '<path d="M19 8v6M16 11h6"/>'
    ),
    logout: strokeIcon(
      '<path d="M10 4.5H6a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 6 19.5h4"/>' +
      '<path d="M15.5 8.5 19.5 12l-4 3.5M19.5 12H9.5"/>'
    ),
  };

  // --- Operations-bar stylesheet (lives inside its Shadow DOM) ---
  // Every colour and size reads a role of the ficha. What stays written by hand has no role there: the shadows of
  // the bar (lighter than a menu's, in the tint of the token), and its contour and shadow on Eloísa's green header.
  const barCss = `
    :host {
      position:fixed; top:var(--hhr-ops-top,70px); right:var(--hhr-ops-right,18px); z-index:1150;
      display:flex; align-items:center; gap:3px; height:var(--hhr-ops-height,38px); box-sizing:border-box;
      padding:3px 4px; border:1px solid ${r.line}; border-radius:10px; background:${r.surface};
      box-shadow:0 1px 2px rgba(17,38,34,.08),0 8px 24px rgba(17,38,34,.14); color:${r.inkSoft};
      font-family:${r.sans}; line-height:1.2; contain:layout style;
      transition-property:opacity,filter,box-shadow;
      transition-duration:var(--hhr-motion-standard, 160ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    :host(.is-idle) {
      opacity:.45; filter:saturate(.6);
      box-shadow:0 1px 2px rgba(17,38,34,.08),0 5px 14px rgba(17,38,34,.08);
    }
    :host([data-hhr-ops-slot="appbar"]) {
      position:relative; inset:auto; z-index:1; flex:0 0 auto; gap:4px; height:36px; padding:3px 4px;
      border:1px solid rgba(12,54,48,.22); border-radius:10px; background:${r.surface}; contain:style;
      box-shadow:0 2px 8px rgba(10,42,38,.18), 0 1px 2px rgba(10,42,38,.1);
    }
    :host([data-hhr-ops-slot="appbar"].is-idle) {
      opacity:1; filter:none;
      box-shadow:0 2px 8px rgba(10,42,38,.18), 0 1px 2px rgba(10,42,38,.1);
    }
    :host(.is-collapsed) {
      height:36px; padding:3px; border-radius:999px;
    }
    :host(.is-collapsed) .modules,
    :host(.is-collapsed) .view-toggle,
    :host(.is-collapsed) .divider,
    :host(.is-collapsed) .account-wrap,
    :host(.is-collapsed) .session,
    :host(.is-collapsed) .logout,
    :host(.is-collapsed) .collapse,
    :host(.is-collapsed) .exams-menu,
    :host(.is-collapsed) .account-menu,
    :host(.is-collapsed) .logout-confirm {
      display:none;
    }
    :host([data-hhr-ops-awaiting-layout]), :host([data-hhr-ops-awaiting-preference]) { visibility:hidden }
    *,*::before,*::after {
      box-sizing:border-box;
    }
    button {
      appearance:none; border:0; background:transparent; margin:0; color:inherit; font:inherit;
    }
    button:focus {
      outline:none;
    }
    button:focus-visible {
      outline:none; box-shadow:0 0 0 2px ${r.focus};
    }
    .brand,.update {
      position:relative; display:inline-grid; place-items:center; flex:none; width:28px; height:28px;
      padding:0; cursor:pointer; border-radius:7px; color:${r.action};
      transition-property:background-color,color;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .brand:hover,.update:hover { background:${r.actionHover}; color:${r.action}; }
    .brand svg { width:17px; height:17px; }
    .update { color:${r.inkSoft}; }
    .update svg { width:16px; height:16px; }
    .brand-status {
      position:absolute; right:4px; bottom:3px; width:7px; height:7px; border:1.5px solid ${r.surface}; border-radius:50%; background:${r.flag};
    }
    :host([data-connection-state="ready"]) .brand-status {
      background:${r.accent};
    }
    :host([data-connection-state="offline"]) .brand-status {
      background:${r.alarm};
    }
    .divider{width:1px;height:18px;flex:0 0 auto;background:${r.line}}
    .modules{position:relative;display:flex;align-items:center;gap:2px;padding:1px;border-radius:7px;background:${r.band}}
    .module,.collapse {
      display:inline-flex; align-items:center; justify-content:center; gap:4px; width:28px; height:28px; padding:0; border-radius:6px;
      color:${r.action}; cursor:pointer; font-size:${r.textBody}; font-weight:${r.strong}; white-space:nowrap;
      transition-property:background-color,color,transform,box-shadow;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .module:hover,.collapse:hover {
      background:${r.surface}; color:${r.action}; box-shadow:0 1px 4px rgba(17,38,34,.12);
    }
    .module:active,.collapse:active {
      transform:none;
    }
    .module.is-active,.session.is-active {
      background:${r.surface}; color:${r.action}; box-shadow:inset 0 -2px ${r.accent},0 1px 5px rgba(17,38,34,.09);
    }
    .module:disabled,.module.is-disabled {
      opacity:.38; cursor:not-allowed;
    }
    .module:disabled:hover,.module.is-disabled:hover {
      background:transparent; color:${r.action}; box-shadow:none; transform:none;
    }
    .module-icon {
      padding:0;
    }
    .module svg,.collapse svg {
      width:18px; height:18px; flex:0 0 auto;
    }
    .view-toggle {
      display:inline-flex; align-items:center; gap:4px; height:28px; padding:0 6px 0 5px;
      border:1px solid ${r.line}; border-radius:7px; background:${r.rail}; color:${r.muted};
      cursor:pointer; flex:0 0 auto; white-space:nowrap;
      transition-property:background-color,border-color,color,box-shadow;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .view-toggle:hover {
      background:${r.surface}; border-color:${r.buttonLine};
    }
    .view-toggle[aria-checked="true"] {
      background:${r.band}; border-color:${r.buttonLine}; color:${r.action};
    }
    .view-toggle[aria-checked="true"]:hover {
      background:${r.surface}; border-color:${r.buttonLineHover};
    }
    .view-toggle:disabled {
      opacity:.65; cursor:progress;
    }
    .view-toggle-track {
      display:inline-flex; align-items:center; width:22px; height:12px; padding:2px; border-radius:999px;
      background:${r.muted}; flex:0 0 auto;
      transition:background-color var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .view-toggle[aria-checked="true"] .view-toggle-track {
      background:${r.action};
    }
    .view-toggle-knob {
      width:8px; height:8px; border-radius:50%; background:${r.surface};
      transition:transform var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .view-toggle[aria-checked="true"] .view-toggle-knob {
      transform:translateX(10px);
    }
    .view-toggle-state {
      min-width:19px; text-align:left; font-size:${r.textTag}; font-weight:${r.strong};
      letter-spacing:.02em; line-height:1; color:inherit;
    }
    .collapse {
      width:28px; padding:0;
    }
    .collapse svg {
      width:16px; height:16px;
    }
    .exams-menu {
      position:absolute; top:calc(100% + 8px); right:0; z-index:6; min-width:198px; padding:5px; border:1px solid ${r.line};
      border-radius:8px; background:${r.surface}; box-shadow:${r.floatingShadow};
    }
    .exams-menu[hidden] {
      display:none;
    }
    .exams-menu.is-above {
      top:auto; bottom:calc(100% + 8px);
    }
    .exam-item {
      display:grid; grid-template-columns:16px minmax(0,1fr); align-items:center; gap:1px 10px;
      width:100%; min-height:32px; padding:6px 10px; border-radius:6px; cursor:pointer; text-align:left;
    }
    .exam-item:not([aria-disabled="true"]):is(:hover,:focus-visible) {
      background:${r.actionHover}; color:${r.action};
    }
    .exam-item svg {
      grid-row:1/3; width:16px; height:16px;
    }
    .exam-item strong {
      font-size:${r.textBody}; font-weight:${r.strong}; color:${r.ink};
    }
    .exam-item:not([aria-disabled="true"]):is(:hover,:focus-visible) strong {
      color:${r.action};
    }
    .exam-item small {
      color:${r.muted}; font-size:${r.textMeta};
    }
    .exam-item[aria-disabled="true"] {
      opacity:.42; cursor:not-allowed;
    }
    .session {
      display:flex; align-items:center; gap:5px; height:28px; padding:2px 4px; border-radius:6px; cursor:pointer; text-align:left;
      transition:background-color var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .session:hover {
      background:${r.actionHover};
    }
    .avatar-wrap {
      position:relative; flex:0 0 auto; display:grid;
    }
    .avatar {
      width:24px; height:24px; border:2px solid color-mix(in srgb, ${r.flag} 42%, transparent); border-radius:50%; display:grid; place-items:center;
      background:${r.actionHover}; color:${r.muted}; font-size:${r.textTag}; font-weight:${r.strong};
    }
    .dot {
      position:absolute; right:-1px; bottom:-1px; width:10px; height:10px; border:2px solid ${r.surface}; border-radius:50%; background:${r.disabled};
    }
    .update[hidden],:host(.is-collapsed) .update {
      display:none;
    }
    :host(.is-collapsed[data-update]) .brand::after {
      content:""; position:absolute; right:3px; top:2px; width:7px; height:7px; border:1.5px solid ${r.surface}; border-radius:50%;
      background:${r.flag};
    }
    .session-copy {
      display:grid; gap:1px; min-width:0;
    }
    .session-name {
      width:68px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:${r.ink}; font-size:${r.textMeta}; font-weight:${r.strong};
    }
    .session.is-ready .avatar {
      border-color:color-mix(in srgb, ${r.accent} 45%, transparent); color:${r.action};
    }
    .session.is-ready .dot {
      background:${r.accent};
    }
    .session.is-degraded .dot {
      background:${r.flag};
    }
    .session.is-offline .avatar {
      border-color:color-mix(in srgb, ${r.alarm} 48%, transparent);
    }
    .session.is-offline .dot {
      background:${r.alarm};
    }
    /* The tooltip of the ficha (Eloísa's own, in ficha/hhr-ficha-chrome.css): one dark surface, one light ink. */
    .tip {
      position:absolute; top:calc(100% + 9px); left:0; z-index:7; box-sizing:border-box; max-width:min(264px,100vw - 16px); overflow-wrap:anywhere;
      padding:8px 11px 9px; border-radius:9px;
      background:${r.tip}; color:${r.tipInk}; font-size:${r.textMeta}; line-height:1.45; box-shadow:0 4px 12px rgb(17 38 34 / 18%); opacity:0;
      transform:translateY(-3px); pointer-events:none;
      transition-property:opacity,transform;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .tip.is-above {
      top:auto; bottom:calc(100% + 9px); transform:translateY(3px);
    }
    .tip.is-visible {
      opacity:1; transform:none;
    }
    .tip strong {
      display:block; font-weight:${r.strong};
    }
    .tip span {
      display:block; margin-top:2px; font-weight:400;
    }
    .tip span:empty {
      display:none;
    }
    .account-wrap {
      position:relative; display:flex; align-items:center; gap:2px;
    }
    .session-caret {
      display:none; align-items:center; justify-content:center; width:14px; height:14px; flex:0 0 auto;
      color:${r.muted};
      transition-property:transform,color;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .session-caret svg {
      width:14px; height:14px;
    }
    .logout-divider {
      display:none; height:16px; background:${r.lineSoft};
    }
    .logout {
      display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; padding:0;
      border-radius:7px; color:${r.action}; cursor:pointer;
      transition-property:background-color,color;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .logout svg {
      width:16px; height:16px; flex:0 0 auto;
    }
    .logout:hover,
    .logout[aria-expanded="true"] {
      background:color-mix(in srgb, ${r.alarm} 8%, transparent); color:${r.alarm};
    }
    .logout[hidden] {
      display:none;
    }
    :host([data-hhr-ops-slot="appbar"]:not(.is-collapsed)) .brand-status {
      display:none;
    }
    :host([data-hhr-ops-slot="appbar"]) .modules {
      padding:1px; gap:2px; border-radius:7px;
    }
    :host([data-hhr-ops-slot="appbar"]) .module {
      width:28px; height:26px; border-radius:6px;
    }
    :host([data-hhr-ops-slot="appbar"]) .module:hover {
      box-shadow:0 1px 3px rgba(17,38,34,.12); transform:none;
    }
    :host([data-hhr-ops-slot="appbar"]) .divider {
      height:18px;
    }
    :host([data-hhr-ops-slot="appbar"]:not(.is-collapsed)) .logout-divider {
      display:block;
    }
    :host([data-hhr-ops-slot="appbar"]) .session {
      height:28px; gap:6px; padding:2px 6px 2px 3px; border-radius:7px;
    }
    :host([data-hhr-ops-slot="appbar"]) .session[aria-expanded="true"] {
      background:${r.actionHover};
    }
    :host([data-hhr-ops-slot="appbar"]) .avatar {
      width:22px; height:22px; border-width:1.5px; color:${r.action};
    }
    :host([data-hhr-ops-slot="appbar"]) .dot {
      width:8px; height:8px; border-width:1.5px; right:-1px; bottom:-1px;
    }
    :host([data-hhr-ops-slot="appbar"]) .session-name {
      width:auto; max-width:148px;
    }
    :host([data-hhr-ops-slot="appbar"]) .session-caret {
      display:inline-flex;
    }
    :host([data-hhr-ops-slot="appbar"]) .session[aria-expanded="true"] .session-caret {
      transform:rotate(180deg); color:${r.action};
    }
    .account-menu {
      position:absolute; top:calc(100% + 10px); right:-4px; z-index:8;
      min-width:268px; max-width:min(312px,calc(100vw - 16px));
      border:1px solid ${r.line}; border-radius:8px; background:${r.surface};
      box-shadow:${r.floatingShadow}; color:${r.ink}; overflow:hidden;
    }
    .account-menu[hidden] {
      display:none;
    }
    .account-header {
      display:flex; flex-direction:column; gap:2px; padding:12px 16px 10px;
      background:${r.rail}; border-bottom:1px solid ${r.lineSoft};
    }
    .account-fullname {
      margin:0; color:${r.ink}; font-size:${r.textTitle}; font-weight:${r.strong}; line-height:1.3; overflow-wrap:break-word;
    }
    .account-role {
      margin:0; color:${r.inkSoft}; font-size:${r.textMeta}; font-weight:${r.strong}; line-height:1.35;
    }
    .account-facility {
      margin:0; color:${r.muted}; font-size:${r.textMeta}; font-weight:400; line-height:1.35;
    }
    .account-role:empty,
    .account-facility:empty {
      display:none;
    }
    .account-group {
      display:flex; flex-direction:column; gap:2px; padding:6px;
    }
    .account-sep {
      height:1px; background:${r.lineSoft}; margin:0;
    }
    .account-item {
      display:grid; grid-template-columns:16px minmax(0,1fr); align-items:center; gap:1px 10px;
      width:100%; min-height:32px; padding:6px 10px; border-radius:6px;
      color:${r.ink}; text-align:left; cursor:pointer; font-size:${r.textBody}; line-height:1.35;
    }
    .account-item:hover,
    .account-item:focus-visible {
      background:${r.actionHover}; color:${r.action};
    }
    .account-item svg {
      width:16px; height:16px; color:${r.inkSoft};
    }
    .account-item:hover svg,
    .account-item:focus-visible svg {
      color:currentColor;
    }
    .account-item-label {
      font-weight:400;
    }
    .account-item-sub {
      grid-column:2; color:${r.muted}; font-size:${r.textMeta}; line-height:1.3;
    }
    .account-item-sub:empty {
      display:none;
    }
    .account-conn-dot {
      width:9px; height:9px; justify-self:center; border-radius:50%; background:${r.flag};
    }
    .account-conn-dot.is-ready {
      background:${r.accent};
    }
    .account-conn-dot.is-offline {
      background:${r.alarm};
    }
    .account-item.is-danger {
      color:${r.alarm};
    }
    .account-item.is-danger svg {
      color:currentColor;
    }
    .account-item.is-danger:hover,
    .account-item.is-danger:focus-visible {
      background:color-mix(in srgb, ${r.alarm} 8%, transparent); color:${r.alarm};
    }
    .account-item[hidden] {
      display:none;
    }
    .account-open-pages {
      display:flex; flex-direction:column; gap:1px; padding:0 0 2px;
    }
    .account-open-pages[hidden] {
      display:none;
    }
    .account-open-link {
      text-decoration:none; color:${r.action}; min-height:28px; padding:4px 10px; font-size:${r.textMeta};
    }
    .account-open-link:focus-visible {
      outline:2px solid ${r.focus}; outline-offset:-2px; background:${r.actionHover};
    }
    .account-open-arrow {
      justify-self:center; line-height:1; color:currentColor;
    }
    .logout-confirm {
      position:absolute; top:calc(100% + 10px); right:-4px; z-index:9;
      width:min(268px,calc(100vw - 16px)); padding:12px 14px;
      border:1px solid ${r.line}; border-radius:8px; background:${r.surface};
      box-shadow:${r.floatingShadow}; color:${r.ink};
    }
    .logout-confirm[hidden] {
      display:none;
    }
    .logout-confirm-title {
      margin:0 0 3px; color:${r.ink}; font-size:${r.textTitle}; font-weight:${r.strong}; line-height:1.35;
    }
    .logout-confirm-note {
      margin:0 0 10px; color:${r.inkSoft}; font-size:${r.textMeta}; line-height:1.4;
    }
    .logout-confirm-actions {
      display:flex; justify-content:flex-end; gap:6px;
    }
    .logout-btn {
      height:28px; padding:0 10px; border:1px solid transparent; border-radius:6px;
      font-size:${r.textMeta}; font-weight:${r.strong}; cursor:pointer;
      transition-property:background-color,color;
      transition-duration:var(--hhr-motion-fast, 120ms);
      transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    .logout-cancel {
      color:${r.action};
    }
    .logout-cancel:hover {
      background:${r.actionHover};
    }
    .logout-proceed {
      color:${r.alarm}; border-color:color-mix(in srgb, ${r.alarm} 45%, transparent);
    }
    .logout-proceed:hover {
      background:color-mix(in srgb, ${r.alarm} 8%, transparent);
    }
    @media(max-width:1280px) {
      :host(:not([data-hhr-ops-slot="appbar"])) .session-copy { display:none; }
      :host(:not([data-hhr-ops-slot="appbar"])) .session { padding-right:5px; }
    }
    @media(max-width:1024px) {
      :host([data-hhr-ops-slot="appbar"]) .session-copy { display:none; }
      :host([data-hhr-ops-slot="appbar"]) .session { padding:2px 4px; gap:3px; }
    }
    @media(max-width:820px) {
      :host(:not([data-hhr-ops-slot="appbar"])) { right:10px; }
    }
    @media(max-width:600px) {
      /* Use the entire toolbar as the anchor. The small module group cannot fit its own popup. */
      .modules,.account-wrap { position:static; }
      .exams-menu { left:0; right:auto; }
      .account-menu,.logout-confirm { right:0; }
    }
    .exams-menu,.account-menu,.logout-confirm {
      max-height:calc(100dvh - 100px); overflow-y:auto; overscroll-behavior:contain;
      scroll-padding-block:6px; scrollbar-width:thin; overflow-wrap:anywhere;
    }
    @media(max-width:560px) {
      :host(:not([data-hhr-ops-slot="appbar"])) {
        top:auto; right:auto; left:16px; bottom:calc(16px + env(safe-area-inset-bottom,0px));
        max-width:calc(100vw - 32px);
      }
      :host(:not([data-hhr-ops-slot="appbar"])) .exams-menu { top:auto; bottom:calc(100% + 8px); }
      .view-toggle { padding:0 4px; }
      .view-toggle-state { display:none; }
      .tip { display:none; }
    }
    @media(max-width:379px) {
      :host([data-hhr-ops-slot="appbar"]) { gap:2px; padding:2px 3px; }
      :host([data-hhr-ops-slot="appbar"]) .brand,
      :host([data-hhr-ops-slot="appbar"]) .logout { width:24px; }
      :host([data-hhr-ops-slot="appbar"]) .module { width:24px; }
      .update { width:24px; }
    }
    @media(max-width:340px) {
      :host { gap:2px; padding:2px 3px; }
      .divider,.collapse { display:none; }
      .brand,.logout { width:24px; }
      .modules { gap:1px; padding:1px; }
      .module { width:24px; padding:0; }
      .module svg { width:16px; height:16px; }
      .view-toggle { padding:0 3px; }
    }
    .account-item:focus-visible,.exam-item:focus-visible { outline-offset:-2px; }
    @media(prefers-reduced-motion:no-preference) {
      @keyframes hhr-ops-reveal { from { opacity:.6; } to { opacity:1; } }
      :is(.exams-menu,.account-menu,.logout-confirm):not([hidden]) {
        animation:hhr-ops-reveal var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
      }
      .account-item,.exam-item,.exam-item strong,.account-item svg {
        transition-property:background-color,color;
        transition-duration:var(--hhr-motion-fast, 120ms); transition-timing-function:var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
      }
    }
    @media(prefers-reduced-motion:reduce) {
      :host,.brand,.update,.module,.view-toggle,.view-toggle-track,.view-toggle-knob,.collapse,.session,.session-caret,.logout,.account-item,.logout-btn,.tip {
        animation:none; transition:none;
      }
    }
    @media(forced-colors:active) {
      :host,.exams-menu,.account-menu,.logout-confirm { border:1px solid CanvasText; background:Canvas; }
      :host(.is-idle) { opacity:1; filter:none; }
      .module.is-active,.session.is-active { outline:2px solid Highlight; box-shadow:none; }
      .view-toggle-track { border:1px solid ButtonText; }
      .view-toggle-knob { background:ButtonText; }
      .view-toggle[aria-checked="true"] .view-toggle-track { background:Highlight; }
      .view-toggle[aria-checked="true"] .view-toggle-knob { background:HighlightText; }
      .logout-proceed { border-color:ButtonText; }
      button:focus-visible { outline:2px solid Highlight; outline-offset:2px; box-shadow:none; }
    }
  `;

  globalThis.HhrUiStyles = Object.freeze({
    roles,
    tokens,
    tokenRule,
    icons,
    barCss,
  });
})();
