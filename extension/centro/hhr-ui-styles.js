/**
 * hhr-ui-styles.js (ISOLATED world, loaded right before centro/hhr-ui.js)
 *
 * Static design tokens (navy/teal operational-map palette), stroke icon set,
 * and Shadow DOM stylesheet for the floating/appbar operations bar.
 * Consumed by centro/hhr-ui.js through globalThis.HhrUiStyles.
 */
(() => {
  'use strict';
  if (globalThis.HhrUiStyles) return;

  // --- Design tokens (aligned with the clinical ficha palette: docs/estilo-ficha.md) ---
  const tokens = {
    navy950: '#102421',
    navy900: '#1d2d2a',
    teal700: '#1f4d48',
    teal600: '#31877c',
    teal500: '#285f59',
    tealInk: '#285f59',
    teal050: '#e8f2ef',
    ink900: '#212121',
    ink700: '#4a4a4a',
    ink500: '#666666',
    line200: '#dce5e2',
    surface: '#ffffff',
    green600: '#1ea86d',
    greenInk: '#0d7d67',
    amber600: '#d8a72e',
    amberInk: '#8a6714',
    red600: '#c94c43',
    redInk: '#a43838',
  };

  const tokenVars = `
      --hhr-navy-950: ${tokens.navy950};
      --hhr-navy-900: ${tokens.navy900};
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
      --hhr-font: Inter, "Inter Fallback", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --hhr-radius: 8px;
      --hhr-radius-sm: 6px;
      --hhr-shadow-float: 0 1px 2px rgba(17,38,34,.06), 0 12px 32px rgba(17,38,34,.16);
      --hhr-focus-ring: 0 0 0 2px #086b63;
  `;

  /** CSS-variable block reusable on light-DOM roots (e.g. the Centro HHR modal). */
  const tokenRule = selector => `${selector} {${tokenVars}}`;

  // --- Stroke icon set (24×24, consistent 1.9 stroke, lucide-inspired) ---
  const strokeIcon = paths =>
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"' +
    ` stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

  const icons = {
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
  const barCss = `
    :host {${tokenVars}
      position:fixed; top:var(--hhr-ops-top,70px); right:var(--hhr-ops-right,18px); z-index:1150;
      display:flex; align-items:center; gap:3px; height:var(--hhr-ops-height,38px); box-sizing:border-box;
      padding:3px 4px; border:1px solid #dce5e2; border-radius:10px; background:rgba(255,255,255,.98);
      box-shadow:0 1px 2px rgba(17,38,34,.08),0 8px 24px rgba(17,38,34,.14); color:var(--hhr-ink-700);
      font-family:var(--hhr-font); line-height:1.2; contain:layout style;
      transition:opacity .22s ease,filter .22s ease,box-shadow .22s ease;
    }
    :host(.is-idle) {
      opacity:.45; filter:saturate(.6);
      box-shadow:0 1px 2px rgba(16,42,67,.08),0 5px 14px rgba(16,42,67,.08);
    }
    :host([data-hhr-ops-slot="appbar"]) {
      position:relative; inset:auto; z-index:1; flex:0 0 auto; gap:4px; height:36px; padding:3px 4px;
      border:1px solid rgba(12,54,48,.22); border-radius:10px; background:#fff; contain:style;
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
      outline:none; box-shadow:var(--hhr-focus-ring);
    }
    .brand {
      position:relative; display:flex; align-items:center; justify-content:center; min-width:32px; height:28px; padding:2px 3px; cursor:pointer;
      border-radius:7px; transition:background-color .16s ease,color .16s ease;
    }
    .brand:hover {
      background:var(--hhr-teal-050); color:var(--hhr-teal-ink);
    }
    .brand-logo {
      width:24px; height:20px; object-fit:contain; flex:0 0 auto;
    }
    .brand-status {
      position:absolute; right:4px; bottom:3px; width:7px; height:7px; border:1.5px solid #fff; border-radius:50%; background:var(--hhr-amber-600);
    }
    :host([data-connection-state="ready"]) .brand-status {
      background:var(--hhr-green-600);
    }
    :host([data-connection-state="offline"]) .brand-status {
      background:var(--hhr-red-600);
    }
    .divider{width:1px;height:18px;flex:0 0 auto;background:var(--hhr-line-200)}
    .modules{position:relative;display:flex;align-items:center;gap:2px;padding:1px;border-radius:7px;background:#f2f6f4}
    .module,.collapse {
      display:inline-flex; align-items:center; justify-content:center; gap:4px; width:30px; height:28px; padding:0; border-radius:6px;
      color:var(--hhr-ink-700); cursor:pointer; font-size:12.5px; font-weight:600; white-space:nowrap;
      transition:background-color .16s ease,color .16s ease,transform .16s ease,box-shadow .16s ease;
    }
    .module:hover,.collapse:hover {
      background:#fff; color:var(--hhr-teal-ink); box-shadow:0 1px 4px rgba(17,38,34,.12);
    }
    .module:active,.collapse:active {
      transform:none;
    }
    .module.is-active,.session.is-active {
      background:#fff; color:var(--hhr-teal-700); box-shadow:inset 0 -2px var(--hhr-teal-600),0 1px 5px rgba(16,42,67,.09);
    }
    .module:disabled,.module.is-disabled {
      opacity:.38; cursor:not-allowed;
    }
    .module:disabled:hover,.module.is-disabled:hover {
      background:transparent; color:var(--hhr-ink-700); box-shadow:none; transform:none;
    }
    .module-icon {
      padding:0;
    }
    .module svg,.collapse svg {
      width:18px; height:18px; flex:0 0 auto;
    }
    .collapse {
      width:28px; padding:0;
    }
    .collapse svg {
      width:16px; height:16px;
    }
    .exams-menu {
      position:absolute; top:calc(100% + 8px); right:0; z-index:6; min-width:198px; padding:5px; border:1px solid #dce5e2;
      border-radius:8px; background:#fff; box-shadow:0 12px 36px rgba(17,38,34,.18);
    }
    .exams-menu[hidden] {
      display:none;
    }
    .exams-menu.is-above {
      top:auto; bottom:calc(100% + 8px);
    }
    .exam-item {
      display:grid; grid-template-columns:22px 1fr; gap:2px 8px; width:100%; padding:7px 10px; border-radius:6px; cursor:pointer; text-align:left;
    }
    .exam-item:hover,.exam-item:focus-visible {
      background:var(--hhr-teal-050); color:var(--hhr-teal-ink);
    }
    .exam-item svg {
      grid-row:1/3; width:18px; height:18px;
    }
    .exam-item strong {
      font-size:12.5px; font-weight:600; color:var(--hhr-ink-900);
    }
    .exam-item:hover strong,.exam-item:focus-visible strong {
      color:var(--hhr-teal-ink);
    }
    .exam-item small {
      color:var(--hhr-ink-500); font-size:11px;
    }
    .exam-item[aria-disabled="true"] {
      opacity:.42; cursor:not-allowed;
    }
    .session {
      display:flex; align-items:center; gap:5px; height:28px; padding:2px 4px; border-radius:6px; cursor:pointer; text-align:left;
      transition:background-color .16s ease;
    }
    .session:hover {
      background:var(--hhr-teal-050);
    }
    .avatar-wrap {
      position:relative; flex:0 0 auto; display:grid;
    }
    .avatar {
      width:24px; height:24px; border:2px solid rgba(216,167,46,.42); border-radius:50%; display:grid; place-items:center; background:#e6f2f0;
      color:var(--hhr-ink-500); font-size:9.5px; font-weight:700;
    }
    .dot {
      position:absolute; right:-1px; bottom:-1px; width:10px; height:10px; border:2px solid #fff; border-radius:50%; background:#a9b3b1;
    }
    .update {
      display:flex; align-items:center; gap:5px; height:24px; padding:0 9px 0 7px; border:1px solid rgba(216,167,46,.55); border-radius:999px;
      background:#fff8e6; color:var(--hhr-amber-ink); font-size:11px; font-weight:650; white-space:nowrap; cursor:pointer;
      transition:background-color .16s ease;
    }
    .update::before {
      content:""; width:6px; height:6px; border-radius:50%; background:var(--hhr-amber-600);
    }
    .update:hover {
      background:#fdf0cc;
    }
    .update[hidden],:host(.is-collapsed) .update {
      display:none;
    }
    :host(.is-collapsed[data-update]) .brand::after {
      content:""; position:absolute; right:3px; top:2px; width:7px; height:7px; border:1.5px solid #fff; border-radius:50%;
      background:var(--hhr-amber-600);
    }
    .session-copy {
      display:grid; gap:1px; min-width:0;
    }
    .session-name {
      width:84px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--hhr-ink-900); font-size:11px; font-weight:650;
    }
    .session.is-ready .avatar {
      border-color:rgba(30,168,109,.45); color:var(--hhr-teal-ink);
    }
    .session.is-ready .dot {
      background:var(--hhr-green-600);
    }
    .session.is-degraded .dot {
      background:var(--hhr-amber-600);
    }
    .session.is-offline .avatar {
      border-color:rgba(201,76,67,.48);
    }
    .session.is-offline .dot {
      background:var(--hhr-red-600);
    }
    .tip {
      position:absolute; top:calc(100% + 9px); left:0; z-index:7; max-width:264px; padding:8px 11px 9px; border-radius:9px;
      background:var(--hhr-navy-900); color:#eaf3f7; font-size:11px; line-height:1.45; box-shadow:0 12px 30px rgba(7,27,49,.35); opacity:0;
      transform:translateY(-3px); pointer-events:none; transition:opacity .14s ease,transform .14s ease;
    }
    .tip.is-above {
      top:auto; bottom:calc(100% + 9px); transform:translateY(3px);
    }
    .tip.is-visible {
      opacity:1; transform:none;
    }
    .tip strong {
      display:block; color:#fff; font-size:11.5px;
    }
    .tip span {
      display:block; margin-top:2px; color:#b8cdd9; font-size:10.5px;
    }
    .tip span:empty {
      display:none;
    }
    .account-wrap {
      position:relative; display:flex; align-items:center; gap:2px;
    }
    .session-caret {
      display:none; align-items:center; justify-content:center; width:14px; height:14px; flex:0 0 auto;
      color:#666; transition:transform .15s ease,color .15s ease;
    }
    .session-caret svg {
      width:14px; height:14px;
    }
    .logout-divider {
      display:none; height:16px; background:#e1e9e6;
    }
    .logout {
      display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; padding:0;
      border-radius:7px; color:#4f6360; cursor:pointer;
      transition:background-color .15s ease,color .15s ease;
    }
    .logout svg {
      width:16px; height:16px; flex:0 0 auto;
    }
    .logout:hover,
    .logout[aria-expanded="true"] {
      background:rgba(198,40,40,.09); color:#c62828;
    }
    .logout[hidden] {
      display:none;
    }
    :host([data-hhr-ops-slot="appbar"]) .brand {
      min-width:30px; height:28px; padding:2px; border-radius:7px;
    }
    :host([data-hhr-ops-slot="appbar"]:not(.is-collapsed)) .brand-status {
      display:none;
    }
    :host([data-hhr-ops-slot="appbar"]) .brand-logo {
      width:22px; height:18px;
    }
    :host([data-hhr-ops-slot="appbar"]) .modules {
      padding:1px; gap:2px; border-radius:7px; background:#eff5f3;
    }
    :host([data-hhr-ops-slot="appbar"]) .module {
      width:28px; height:26px; border-radius:6px; color:#2d4c47;
    }
    :host([data-hhr-ops-slot="appbar"]) .module:hover {
      background:#fff; color:#285f59; box-shadow:0 1px 3px rgba(16,42,67,.12); transform:none;
    }
    :host([data-hhr-ops-slot="appbar"]) .divider {
      height:18px; background:#dce5e2;
    }
    :host([data-hhr-ops-slot="appbar"]:not(.is-collapsed)) .logout-divider {
      display:block;
    }
    :host([data-hhr-ops-slot="appbar"]) .session {
      height:28px; gap:6px; padding:2px 6px 2px 3px; border-radius:7px;
    }
    :host([data-hhr-ops-slot="appbar"]) .session:hover,
    :host([data-hhr-ops-slot="appbar"]) .session[aria-expanded="true"] {
      background:#e8f2ef;
    }
    :host([data-hhr-ops-slot="appbar"]) .avatar {
      width:22px; height:22px; border-width:1.5px; background:#e6f2ef; color:#285f59; font-size:9.5px;
    }
    :host([data-hhr-ops-slot="appbar"]) .dot {
      width:8px; height:8px; border-width:1.5px; right:-1px; bottom:-1px;
    }
    :host([data-hhr-ops-slot="appbar"]) .session-name {
      width:auto; max-width:148px; color:#212121; font-size:12px; font-weight:600;
    }
    :host([data-hhr-ops-slot="appbar"]) .session-caret {
      display:inline-flex;
    }
    :host([data-hhr-ops-slot="appbar"]) .session[aria-expanded="true"] .session-caret {
      transform:rotate(180deg); color:#285f59;
    }
    .account-menu {
      position:absolute; top:calc(100% + 10px); right:-4px; z-index:8;
      min-width:268px; max-width:min(312px,calc(100vw - 16px));
      border:1px solid #dce5e2; border-radius:8px; background:#fff;
      box-shadow:0 12px 36px rgba(17,38,34,.18); color:#212121; overflow:hidden;
    }
    .account-menu[hidden] {
      display:none;
    }
    .account-header {
      display:flex; flex-direction:column; gap:2px; padding:12px 16px 10px;
      background:#f7f9f8; border-bottom:1px solid #e1e9e6;
    }
    .account-fullname {
      margin:0; color:#212121; font-size:14px; font-weight:600; line-height:1.3; overflow-wrap:break-word;
    }
    .account-role {
      margin:0; color:#4a4a4a; font-size:12px; font-weight:600; line-height:1.35;
    }
    .account-facility {
      margin:0; color:#666; font-size:12px; font-weight:400; line-height:1.35;
    }
    .account-role:empty,
    .account-facility:empty {
      display:none;
    }
    .account-group {
      display:flex; flex-direction:column; gap:2px; padding:6px;
    }
    .account-sep {
      height:1px; background:#e1e9e6; margin:0;
    }
    .account-item {
      display:grid; grid-template-columns:16px minmax(0,1fr); align-items:center; gap:1px 10px;
      width:100%; min-height:32px; padding:6px 10px; border-radius:6px;
      color:#212121; text-align:left; cursor:pointer; font-size:13px; line-height:1.35;
      transition:background-color .14s ease,color .14s ease;
    }
    .account-item:hover,
    .account-item:focus-visible {
      background:#e8f2ef; color:#285f59;
    }
    .account-item svg {
      width:16px; height:16px; color:#4a4a4a;
    }
    .account-item:hover svg,
    .account-item:focus-visible svg {
      color:currentColor;
    }
    .account-item-label {
      font-weight:400;
    }
    .account-item-sub {
      grid-column:2; color:#666; font-size:11.5px; line-height:1.3;
    }
    .account-item-sub:empty {
      display:none;
    }
    .account-conn-dot {
      width:9px; height:9px; justify-self:center; border-radius:50%; background:var(--hhr-amber-600);
    }
    .account-conn-dot.is-ready {
      background:var(--hhr-green-600);
    }
    .account-conn-dot.is-offline {
      background:var(--hhr-red-600);
    }
    .account-item.is-danger {
      color:#c62828;
    }
    .account-item.is-danger svg {
      color:currentColor;
    }
    .account-item.is-danger:hover,
    .account-item.is-danger:focus-visible {
      background:rgba(198,40,40,.08); color:#c62828;
    }
    .account-item[hidden] {
      display:none;
    }
    .logout-confirm {
      position:absolute; top:calc(100% + 10px); right:-4px; z-index:9;
      width:min(268px,calc(100vw - 16px)); padding:12px 14px;
      border:1px solid #dce5e2; border-radius:8px; background:#fff;
      box-shadow:0 12px 36px rgba(17,38,34,.18); color:#212121;
    }
    .logout-confirm[hidden] {
      display:none;
    }
    .logout-confirm-title {
      margin:0 0 3px; color:#212121; font-size:13.5px; font-weight:600; line-height:1.35;
    }
    .logout-confirm-note {
      margin:0 0 10px; color:#4a4a4a; font-size:12px; line-height:1.4;
    }
    .logout-confirm-actions {
      display:flex; justify-content:flex-end; gap:6px;
    }
    .logout-btn {
      height:28px; padding:0 10px; border:1px solid transparent; border-radius:6px;
      font-size:12px; font-weight:600; cursor:pointer;
      transition:background-color .14s ease,color .14s ease;
    }
    .logout-cancel {
      color:#285f59;
    }
    .logout-cancel:hover {
      background:#e8f2ef;
    }
    .logout-proceed {
      color:#c62828; border-color:rgba(198,40,40,.45);
    }
    .logout-proceed:hover {
      background:rgba(198,40,40,.08);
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
    @media(max-width:560px) {
      :host(:not([data-hhr-ops-slot="appbar"])) {
        top:auto; right:auto; left:16px; bottom:calc(16px + env(safe-area-inset-bottom,0px));
        max-width:calc(100vw - 32px);
      }
      :host(:not([data-hhr-ops-slot="appbar"])) .exams-menu { top:auto; bottom:calc(100% + 8px); }
      .tip { display:none; }
    }
    @media(max-width:340px) {
      :host { gap:3px; padding:3px; }
      .divider,.collapse { display:none; }
      .brand { min-width:34px; padding-inline:2px; }
      .modules { gap:1px; padding:2px; }
      .module { width:28px; padding:0 5px; }
      .module svg { width:17px; height:17px; }
    }
    @media(prefers-reduced-motion:reduce) {
      :host,.module,.collapse,.session,.session-caret,.logout,.account-item,.logout-btn,.tip {
        animation:none; transition:none;
      }
    }
    @media(forced-colors:active) {
      :host,.exams-menu,.account-menu,.logout-confirm { border:1px solid CanvasText; background:Canvas; }
      :host(.is-idle) { opacity:1; filter:none; }
      .module.is-active,.session.is-active { outline:2px solid Highlight; box-shadow:none; }
      .logout-proceed { border-color:ButtonText; }
      button:focus-visible { outline:2px solid Highlight; outline-offset:2px; box-shadow:none; }
    }
  `;

  globalThis.HhrUiStyles = Object.freeze({
    tokens,
    tokenRule,
    icons,
    barCss,
  });
})();
