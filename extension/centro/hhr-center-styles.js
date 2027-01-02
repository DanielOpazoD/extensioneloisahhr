/**
 * Stylesheet owner for the light-DOM Centro HHR surfaces.
 * Keeps presentation separate from the clinical controller while reusing HhrUI tokens.
 */
(function (root) {
  'use strict';
  if (root.HhrCenterStyles) return;
  const CENTER_STYLE_ID = 'hhr-prescription-print-styles';
  const installStyle = (document, id, css) => {
    const existing = document.getElementById(id);
    if (existing) {
      if (existing.disabled) existing.disabled = false;
      if (existing.textContent !== css) existing.textContent = css;
      return;
    }
    const style = document.createElement('style');
    style.id = id;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };
  // The window draws in the roles of the ficha, as the bar does (docs/estilo-ficha.md, rule 38; DEC-124, DEC-129):
  // HhrUiStyles.roles names each one with its token and, as fallback, the token's own value, because Centro HHR also
  // opens where the tokens are not in scope. centro/hhr-ui-styles.js is loaded before the window's sheet is written.
  // The page notices have one owner, centro/hhr-center-primitives.js, which needs no bundle.
  const rolesOf = () => {
    const roles = root.HhrUiStyles?.roles;
    if (!roles) throw new Error('No se pudieron cargar los estilos del Centro HHR.');
    return roles;
  };
  // A tint of a role over what lies under it: the band of an error, the ring of a field, a veil over a card.
  const tint = (role, share) => `color-mix(in srgb, ${role} ${share}%, transparent)`;
  // What answers the hand (hover, focus, press) changes in the fast step and the one curve of the ficha (DEC-123),
  // only for whoever has not asked for less motion. Written out, so the test of one rhythm reads it.
  const motionCss = `
      @media (prefers-reduced-motion: no-preference) {
        @keyframes hhr-center-reveal { from { opacity: .6; } to { opacity: 1; } }
        #hhr-prescription-print-modal .hhr-center-content[role="tabpanel"]:not([hidden]) {
          animation: hhr-center-reveal var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
        }
        #hhr-prescription-print-modal :is(.hhr-rx-close, .hhr-rx-option-card, .hhr-rx-mini-action, .hhr-rx-action,
          .hhr-center-nav-button, .hhr-center-action, .hhr-center-window-actions button, .hhr-settings-tabs button,
          input[type="radio"], input[type="checkbox"]:not(.hhr-switch)) {
          transition: background-color var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1)),
            border-color var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1)),
            color var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
        }
        #hhr-prescription-print-modal .hhr-rx-medication-preview summary::before {
          transition: transform var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
        }
      }
  `;

  const centerCss = (ui, r) => `
      #hhr-prescription-print-button, #hhr-indications-print-button {
        appearance: none; background: transparent; border: 0; border-radius: 50%; color: ${r.muted};
        cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
        width: 38px; height: 38px; margin-left: 6px; padding: 7px; vertical-align: middle;
      }
      #hhr-prescription-print-button:hover, #hhr-indications-print-button:hover { background: ${r.actionHover}; color: ${r.inkSoft}; }
      #hhr-prescription-print-button:focus-visible, #hhr-indications-print-button:focus-visible {
        outline: 3px solid ${tint(r.focus, 32)}; outline-offset: 1px;
      }
      #hhr-prescription-print-button svg, #hhr-indications-print-button svg { width: 25px; height: 25px; fill: currentColor; }
      ${ui.tokenRule('#hhr-prescription-print-modal')}
      #hhr-prescription-print-modal {
        --hhr-teal-700: ${r.actionFillHover};
        position: fixed; inset: 0; z-index: 2147483646;
        font-family: ${r.sans};
      }
      #hhr-prescription-print-modal [hidden] { display: none !important; }
      /* No role for a scrollbar: the ficha writes its own thin ones by hand too. */
      #hhr-prescription-print-modal ::-webkit-scrollbar { width: 10px; height: 10px; }
      #hhr-prescription-print-modal ::-webkit-scrollbar-track { background: transparent; }
      #hhr-prescription-print-modal ::-webkit-scrollbar-thumb {
        background: #c8d4d1; border: 3px solid transparent; background-clip: content-box; border-radius: 999px;
      }
      #hhr-prescription-print-modal ::-webkit-scrollbar-thumb:hover { background-color: #a9bab5; }
      /* The veil of the page under the window, in the tint of the ficha's shadows. */
      #hhr-prescription-print-modal .hhr-rx-backdrop {
        position: absolute; inset: 0; background: ${r.veil}; backdrop-filter: none; -webkit-backdrop-filter: none;
      }
      #hhr-prescription-print-modal .hhr-rx-dialog {
        position: relative; width: min(720px, calc(100vw - 24px)); max-height: calc(100vh - 20px);
        margin: max(10px, 2vh) auto; background: ${r.surface}; border: 1px solid ${r.line}; border-radius: 8px; overflow: hidden;
        box-shadow: ${r.floatingShadow};
        color: ${r.ink}; display: flex; flex-direction: column;
      }
      #hhr-prescription-print-modal .hhr-rx-header { padding: 10px 16px 8px; border-bottom: 1px solid ${r.lineSoft}; background: ${r.surface}; }
      #hhr-prescription-print-modal .hhr-rx-title {
        margin: 0; font-size: var(--hhr-ficha-text-lead, 1rem); font-weight: ${r.strong}; line-height: 1.3; letter-spacing: -.015em; color: ${r.ink};
      }
      /* 20px sizes the × glyph of the feedback window (centro/hhr-center-primitives.js): an icon, not text. */
      #hhr-prescription-print-modal .hhr-rx-close {
        position: absolute; top: 8px; right: 10px; width: 30px; height: 30px; padding: 0; border: 0;
        display: inline-flex; align-items: center; justify-content: center;
        border-radius: 8px; background: transparent; color: ${r.inkSoft}; cursor: pointer; font-size: 20px; line-height: 1;
      }
      #hhr-prescription-print-modal .hhr-rx-close svg {
        width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.9;
        stroke-linecap: round; stroke-linejoin: round;
      }
      #hhr-prescription-print-modal .hhr-rx-close:hover { background: ${r.band}; color: ${r.ink}; }
      #hhr-prescription-print-modal .hhr-rx-close:focus-visible { outline: 2px solid ${r.focus}; outline-offset: 1px; }
      #hhr-prescription-print-modal .hhr-rx-tabs {
        display: flex; gap: 2px; margin-top: 8px; padding: 2px; background: ${r.band};
        border: 1px solid ${r.lineSoft}; border-radius: 999px;
      }
      #hhr-prescription-print-modal .hhr-rx-tab {
        flex: 1; min-height: 26px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent;
        color: ${r.inkSoft}; cursor: pointer; font: inherit; font-size: ${r.textMeta}; font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-rx-tab[aria-selected="true"] {
        background: ${r.surface}; color: ${r.ink}; font-weight: ${r.strong};
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #hhr-prescription-print-modal .hhr-rx-tab:disabled { cursor: not-allowed; opacity: .42; }
      #hhr-prescription-print-modal .hhr-rx-tab:focus-visible { outline: none; box-shadow: var(--hhr-focus-ring); }
      #hhr-prescription-print-modal .hhr-rx-tab-minor {
        flex: 0 0 auto; padding: 0 11px; color: ${r.muted}; font-size: ${r.textMeta}; font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-rx-tab-minor[aria-selected="true"] { color: ${r.action}; font-weight: ${r.strong}; }
      #hhr-prescription-print-modal .hhr-rx-dialog-compact { width: min(480px, calc(100vw - 24px)); }
      #hhr-prescription-print-modal .hhr-rx-body { padding: 8px 16px 12px; overflow: auto; min-height: 120px; }
      #hhr-prescription-print-modal .hhr-rx-status { color: ${r.muted}; font-size: ${r.textBody}; padding: 16px 0; text-align: center; }
      #hhr-prescription-print-modal .hhr-rx-print-feedback {
        margin: 0 0 10px; padding: 9px 12px; border: 0; border-left: 3px solid ${r.accent}; border-radius: 6px;
        background: ${r.completeBand}; color: ${r.completeInk}; font-size: ${r.textBody}; line-height: 1.45; text-align: left;
      }
      #hhr-prescription-print-modal .hhr-rx-error {
        margin: 0 0 10px; padding: 10px 12px; border: 0; border-left: 3px solid ${r.alarm}; border-radius: 6px;
        background: color-mix(in srgb, ${r.alarm} 7%, ${r.surface}); color: ${r.alarm}; font-size: ${r.textBody}; line-height: 1.45;
      }
      #hhr-prescription-print-modal .hhr-rx-patient-context {
        display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; margin-bottom: 8px;
        padding: 8px 11px; border: 1px solid ${r.line}; border-radius: 8px; background: ${r.rail};
      }
      #hhr-prescription-print-modal .hhr-rx-patient-context strong { color: ${r.ink}; font-size: ${r.textBody}; font-weight: ${r.strong}; }
      #hhr-prescription-print-modal .hhr-rx-patient-context span { color: ${r.muted}; font-size: ${r.textMeta}; line-height: 1.3; }
      #hhr-prescription-print-modal .hhr-rx-sync-note {
        margin: 0 0 7px; padding: 6px 10px; border-left: 3px solid ${r.flag}; border-radius: 6px;
        background: ${r.attentionBand}; color: ${r.attentionInk}; font-size: ${r.textMeta}; line-height: 1.35;
      }
      /* Unified grouped list container (matches Hospitalizados & Antigravity cards). */
      #hhr-prescription-print-modal .hhr-rx-list {
        display: grid; gap: 0; border: 1px solid ${r.lineSoft}; border-radius: 10px; background: ${r.surface}; overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-rx-option-card {
        border: 0; border-bottom: 1px solid ${r.lineSoft}; border-radius: 0; padding: 10px 12px; background: transparent;
      }
      #hhr-prescription-print-modal .hhr-rx-option-card:last-child { border-bottom: 0; }
      #hhr-prescription-print-modal .hhr-rx-option { display: grid; grid-template-columns: 18px 1fr; gap: 8px; align-items: start; cursor: pointer; }
      #hhr-prescription-print-modal .hhr-rx-option-card:hover { background: ${r.band}; }
      #hhr-prescription-print-modal .hhr-rx-option-card.is-checked { background: ${r.actionHover}; box-shadow: inset 3px 0 0 ${r.action}; }
      #hhr-prescription-print-modal .hhr-rx-option-card.is-disabled { cursor: not-allowed; opacity: .62; background: transparent; }
      #hhr-prescription-print-modal input[type="radio"],
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch) {
        appearance: none; -webkit-appearance: none; position: relative; flex: none; box-sizing: border-box;
        width: 15px; height: 15px; margin: 1px 0 0; border: 1.5px solid ${r.buttonLine};
        background: ${r.surface}; cursor: pointer; vertical-align: middle;
      }
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch) { border-radius: 4px; }
      #hhr-prescription-print-modal input[type="radio"] { border-radius: 999px; }
      #hhr-prescription-print-modal input[type="radio"]:hover:not(:disabled),
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch):hover:not(:disabled) { border-color: ${r.action}; }
      #hhr-prescription-print-modal input[type="radio"]:checked,
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch):checked {
        border-color: ${r.action}; background: ${r.action};
      }
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch):checked::after {
        content: ""; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px;
        border: solid ${r.surface}; border-width: 0 2px 2px 0; transform: rotate(45deg);
      }
      #hhr-prescription-print-modal input[type="radio"]:checked::after {
        content: ""; position: absolute; inset: 3px; border-radius: 999px; background: ${r.surface};
      }
      #hhr-prescription-print-modal input[type="radio"]:focus-visible,
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch):focus-visible {
        outline: 2px solid ${r.focus}; outline-offset: 1px;
      }
      #hhr-prescription-print-modal input[type="radio"]:disabled,
      #hhr-prescription-print-modal input[type="checkbox"]:not(.hhr-switch):disabled { opacity: .48; cursor: not-allowed; }
      #hhr-prescription-print-modal .hhr-rx-format-title {
        margin: 12px 0 5px; font-size: ${r.textMeta}; font-weight: ${r.strong}; color: ${r.muted};
      }
      #hhr-prescription-print-modal .hhr-rx-list > .hhr-rx-format-title {
        margin: 0; padding: 7px 12px 5px; border-bottom: 1px solid ${r.lineSoft}; background: ${r.rail};
        color: ${r.muted}; font-size: ${r.textTag};
      }
      #hhr-prescription-print-modal .hhr-rx-formats {
        display: inline-grid; grid-auto-flow: column; gap: 2px; padding: 2px; border-radius: 999px;
        background: ${r.band}; box-shadow: inset 0 0 0 1px ${r.lineSoft}; justify-self: start;
      }
      #hhr-prescription-print-modal .hhr-rx-format-option {
        position: relative; display: grid; grid-template-columns: 1fr; align-items: center; cursor: pointer;
        border: 0; border-radius: 999px; padding: 4px 13px; background: transparent; color: ${r.inkSoft};
        font-size: ${r.textMeta}; font-weight: 400;
      }
      /* The radio stays for the keyboard and a screen reader; the switch shows which one is on. */
      #hhr-prescription-print-modal .hhr-rx-format-option input {
        position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-rx-format-option:focus-within { box-shadow: var(--hhr-focus-ring); }
      #hhr-prescription-print-modal .hhr-rx-format-option:hover { color: ${r.ink}; }
      #hhr-prescription-print-modal .hhr-rx-format-option.is-checked {
        background: ${r.surface}; color: ${r.ink}; font-weight: ${r.strong};
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #hhr-prescription-print-modal .hhr-rx-date {
        display: block; font-size: ${r.textBody}; font-weight: ${r.strong}; line-height: 1.25; color: ${r.ink};
      }
      #hhr-prescription-print-modal .hhr-rx-meta { display: block; margin-top: 2px; color: ${r.muted}; font-size: ${r.textMeta}; line-height: 1.3; }
      #hhr-prescription-print-modal .hhr-rx-medication-preview {
        margin: 5px 0 0 26px; color: ${r.muted}; font-size: ${r.textTag};
      }
      #hhr-prescription-print-modal .hhr-rx-medication-preview summary {
        display: inline-flex; align-items: center; gap: 6px; width: fit-content; cursor: pointer;
        color: ${r.action}; font-weight: ${r.strong}; list-style: none;
      }
      #hhr-prescription-print-modal .hhr-rx-medication-preview summary::-webkit-details-marker { display: none; }
      #hhr-prescription-print-modal .hhr-rx-medication-preview summary::before {
        content: ""; width: 5px; height: 5px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor;
        transform: rotate(-45deg);
      }
      #hhr-prescription-print-modal .hhr-rx-medication-preview[open] > summary::before { transform: rotate(45deg) translateY(-1px); }
      #hhr-prescription-print-modal .hhr-rx-medication-preview ul {
        display: grid; gap: 3px; margin: 5px 0 0; padding: 6px 8px 6px 24px; border-radius: 6px; background: ${tint(r.surface, 72)};
        line-height: 1.35;
      }
      #hhr-prescription-print-modal .hhr-rx-bulk-toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
      #hhr-prescription-print-modal .hhr-rx-search {
        flex: 1; min-width: 0; height: 32px; border: 1px solid ${r.line}; border-radius: 8px; padding: 0 10px;
        color: ${r.ink}; background: ${r.surface}; font: inherit; font-size: ${r.textBody};
      }
      #hhr-prescription-print-modal .hhr-rx-search:focus { border-color: ${r.action}; outline: 2px solid ${tint(r.focus, 22)}; }
      #hhr-prescription-print-modal .hhr-rx-filter {
        appearance: none; -webkit-appearance: none; flex: 0 0 auto; max-width: 196px; height: 32px;
        border: 1px solid ${r.line}; border-radius: 8px; padding: 0 26px 0 10px;
        color: ${r.ink}; background-color: ${r.surface};
        background-image: linear-gradient(45deg, transparent 50%, ${r.inkSoft} 50%),
          linear-gradient(135deg, ${r.inkSoft} 50%, transparent 50%);
        background-position: calc(100% - 14px) 50%, calc(100% - 10px) 50%;
        background-size: 4px 4px, 4px 4px; background-repeat: no-repeat;
        font: inherit; font-size: ${r.textBody}; cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-rx-filter:focus { border-color: ${r.action}; outline: 2px solid ${tint(r.focus, 22)}; }
      #hhr-prescription-print-modal .hhr-rx-mini-action {
        border: 0; border-radius: 7px; background: transparent; color: ${r.action}; cursor: pointer;
        padding: 7px 8px; font: inherit; font-size: ${r.textMeta}; font-weight: ${r.strong}; white-space: nowrap;
      }
      #hhr-prescription-print-modal .hhr-rx-mini-action:hover { background: ${r.actionHover}; }
      #hhr-prescription-print-modal .hhr-rx-mini-action:focus-visible { outline: none; box-shadow: var(--hhr-focus-ring); }
      #hhr-prescription-print-modal .hhr-rx-selection-summary {
        display: flex; justify-content: space-between; gap: 12px; margin: 2px 0 8px;
        color: ${r.muted}; font-size: ${r.textMeta}; font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal .hhr-rx-patient-list {
        display: block; border: 1px solid ${r.lineSoft}; border-radius: 10px; background: ${r.surface}; overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-rx-patient {
        display: grid; grid-template-columns: 20px minmax(0,1fr) auto auto; gap: 10px; align-items: center;
        border-bottom: 1px solid ${r.lineSoft}; padding: 7px 12px; background: ${r.surface}; cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-rx-patient:last-child { border-bottom: 0; }
      #hhr-prescription-print-modal .hhr-rx-patient:hover { background: ${r.band}; }
      #hhr-prescription-print-modal .hhr-rx-patient.is-checked { background: ${r.actionHover}; box-shadow: inset 3px 0 0 ${r.action}; }
      #hhr-prescription-print-modal .hhr-rx-patient.is-disabled { cursor: default; background: ${r.surface}; opacity: .62; }
      #hhr-prescription-print-modal .hhr-rx-patient.hhr-rx-patient-summary { grid-template-columns: minmax(0,1fr) auto; cursor: default; }
      #hhr-prescription-print-modal .hhr-rx-patient.hhr-rx-patient-summary:hover { background: ${r.surface}; }
      #hhr-prescription-print-modal .hhr-rx-patient-selection { min-width: 0; cursor: pointer; }
      #hhr-prescription-print-modal .hhr-rx-open-patient {
        border: 1px solid transparent; border-radius: 8px; background: transparent; color: ${r.muted};
        padding: 4px 10px; font-size: ${r.textMeta};
      }
      #hhr-prescription-print-modal .hhr-rx-patient:hover .hhr-rx-open-patient,
      #hhr-prescription-print-modal .hhr-rx-open-patient:is(:hover, :focus-visible) {
        border-color: ${r.line}; background: ${r.surface}; color: ${r.action};
      }
      #hhr-prescription-print-modal .hhr-rx-patient-details { display: grid; gap: 1px; min-width: 0; }
      #hhr-prescription-print-modal .hhr-rx-patient-title {
        display: flex; align-items: baseline; gap: 7px; min-width: 0; white-space: nowrap; overflow: hidden;
        font-size: ${r.textBody}; font-weight: ${r.strong}; color: ${r.ink};
      }
      #hhr-prescription-print-modal .hhr-rx-name { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
      #hhr-prescription-print-modal .hhr-rx-bed {
        flex: 0 0 auto; border-radius: 4px; padding: 1px 6px; color: ${r.action}; background: ${r.actionHover};
        font-size: ${r.textTag}; font-weight: ${r.strong}; letter-spacing: .01em; font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal :is(.hhr-rx-patient.is-checked, .hhr-patientbar-option[aria-selected="true"]) .hhr-rx-bed {
        background: ${r.surface}; box-shadow: inset 0 0 0 1px ${r.line};
      }
      /* A count or a tag in a row: the quiet tag of the ficha. */
      #hhr-prescription-print-modal :is(.hhr-rx-badge, .hhr-rx-med-count) {
        flex: 0 0 auto; border-radius: 4px; padding: 0 5px; background: ${r.band}; color: ${r.inkSoft};
        font-size: ${r.textTag}; font-weight: ${r.strong}; line-height: 16px; font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal .hhr-rx-patient-title .hhr-rx-meta {
        flex: 0 1 auto; margin: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-rx-prescribers {
        display: block; min-width: 0; color: ${r.muted}; font-size: ${r.textTag}; line-height: 1.35;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      #hhr-prescription-print-modal .hhr-rx-patient-stats {
        display: grid; justify-items: end; gap: 2px; white-space: nowrap; font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal .hhr-rx-stat-time { color: ${r.muted}; font-size: ${r.textTag}; }
      #hhr-prescription-print-modal .hhr-rx-footer {
        padding: 10px clamp(20px,1.8vw,28px); border-top: 1px solid ${r.lineSoft}; display: flex;
        align-items: center; justify-content: flex-end; gap: 12px; background: ${r.surface};
      }
      /* The way back in words only, and the action asked for filled. */
      #hhr-prescription-print-modal .hhr-rx-action {
        min-height: 32px; padding: 0 14px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: ${r.inkSoft};
        font: inherit; font-size: ${r.textMeta}; font-weight: ${r.strong}; cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-rx-action:hover { background: ${r.actionHover}; color: ${r.action}; }
      #hhr-prescription-print-modal .hhr-rx-action:focus-visible { outline: none; box-shadow: var(--hhr-focus-ring); }
      #hhr-prescription-print-modal .hhr-rx-action-primary { border-color: ${r.action}; background: ${r.action}; color: ${r.surface}; }
      #hhr-prescription-print-modal .hhr-rx-action-primary:hover {
        border-color: var(--hhr-teal-700); background: var(--hhr-teal-700); color: ${r.surface};
      }
      #hhr-prescription-print-modal .hhr-rx-action:disabled {
        border-color: ${r.lineSoft}; background: ${r.band}; color: ${r.disabled}; cursor: not-allowed; opacity: .55;
      }
      #hhr-prescription-print-modal .hhr-center-dialog {
        width: min(1120px, calc(100vw - 28px)); height: min(740px, calc(100vh - 28px));
        max-height: calc(100vh - 28px); margin: 14px auto; border-radius: 16px; border: 1px solid ${r.lineSoft};
        box-shadow: ${r.floatingShadow}, 0 0 0 1px ${tint(r.ink, 6)};
      }
      #hhr-prescription-print-modal .hhr-center-layout { display: flex; flex: 1; flex-direction: column; min-height: 0; }
      #hhr-prescription-print-modal .hhr-center-header {
        min-height: 48px; height: 48px; box-sizing: border-box; flex-shrink: 0; margin: 0;
        display: flex; align-items: center; gap: 10px; padding: 0 56px 0 16px;
        border-bottom: 0; background: ${r.surface};
      }
      #hhr-prescription-print-modal .hhr-center-header img { width: 20px; height: 20px; object-fit: contain; }
      #hhr-prescription-print-modal .hhr-center-header strong {
        color: ${r.ink}; font-size: ${r.textTitle}; font-weight: ${r.strong}; letter-spacing: -.01em;
      }
      #hhr-prescription-print-modal .hhr-center-patientbar {
        position: relative; display: flex; align-items: center; gap: 8px 12px; min-height: 40px; box-sizing: border-box; flex-wrap: wrap;
        padding: 7px 20px; border-top: 1px solid ${r.lineSoft}; border-bottom: 1px solid ${r.lineSoft}; background: ${r.rail};
      }
      #hhr-prescription-print-modal .hhr-patientbar-tag {
        flex: 0 0 auto; padding: 2px 8px; border-radius: 999px; background: ${r.actionHover};
        color: ${r.action}; font-size: ${r.textTag}; font-weight: ${r.strong};
      }
      #hhr-prescription-print-modal .hhr-patientbar-name {
        color: ${r.ink}; font-size: ${r.textBody}; font-weight: ${r.strong}; min-width: 0; overflow-wrap: anywhere;
      }
      #hhr-prescription-print-modal .hhr-patientbar-meta {
        flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: ${r.muted}; font-size: ${r.textTag};
      }
      #hhr-prescription-print-modal .hhr-patientbar-route {
        flex: 0 1 auto; padding: 2px 8px; border-radius: 999px; background: ${r.attentionBand};
        color: ${r.attentionInk}; font-size: ${r.textTag}; font-weight: ${r.strong};
      }
      #hhr-prescription-print-modal .hhr-census-anchor { position: relative; }
      #hhr-prescription-print-modal .hhr-census-trigger {
        background: ${r.surface}; font-family: inherit; min-height: 26px;
      }
      #hhr-prescription-print-modal .hhr-census-trigger[aria-pressed="true"] {
        border-color: ${r.action}; background: ${r.actionHover}; color: ${r.action};
      }
      #hhr-prescription-print-modal .hhr-patientbar-picker {
        position: absolute; top: calc(100% + 4px); left: 0; z-index: 6; box-sizing: border-box;
        width: min(375px, calc(100cqw - 56px)); padding: 9px; border: 1px solid ${r.line};
        border-radius: 12px; background: ${r.surface}; box-shadow: ${r.floatingShadow};
      }
      #hhr-prescription-print-modal .hhr-patientbar-search { box-sizing: border-box; width: 100%; height: 34px; margin-bottom: 7px; }
      #hhr-prescription-print-modal .hhr-census-current { margin-top: 6px; }
      #hhr-prescription-print-modal .hhr-patientbar-list {
        max-height: min(300px, 36dvh); overflow: auto; overscroll-behavior: contain; scroll-padding-block: 4px;
        border: 1px solid ${r.lineSoft}; border-radius: 8px;
      }
      #hhr-prescription-print-modal .hhr-patientbar-option {
        display: grid; grid-template-columns: auto minmax(0,1fr); gap: 2px 8px; align-items: center;
        width: 100%; padding: 7px 10px; border: 0; border-bottom: 1px solid ${r.lineSoft}; background: ${r.surface};
        color: ${r.ink}; cursor: pointer; text-align: left; font: inherit;
      }
      #hhr-prescription-print-modal .hhr-patientbar-option:last-child { border-bottom: 0; }
      #hhr-prescription-print-modal .hhr-patientbar-option .hhr-rx-bed { grid-row: 1 / span 2; align-self: center; font-variant-numeric: tabular-nums; }
      #hhr-prescription-print-modal .hhr-patientbar-option:hover { background: ${r.band}; }
      #hhr-prescription-print-modal .hhr-patientbar-option:focus-visible {
        background: ${r.band}; outline: 2px solid ${r.focus}; outline-offset: -2px;
      }
      #hhr-prescription-print-modal .hhr-patientbar-option[aria-selected="true"] { background: ${r.actionHover}; box-shadow: inset 3px 0 0 ${r.action}; }
      #hhr-prescription-print-modal .hhr-patientbar-option-name {
        font-size: ${r.textMeta}; font-weight: ${r.strong}; overflow-wrap: anywhere; white-space: normal; line-height: 1.35;
      }
      #hhr-prescription-print-modal .hhr-patientbar-option-meta {
        grid-column: 2; font-variant-numeric: tabular-nums; color: ${r.muted}; font-size: ${r.textTag};
        overflow-wrap: anywhere; white-space: normal; line-height: 1.35;
      }
      #hhr-prescription-print-modal .hhr-patientbar-empty { padding: 18px 10px; color: ${r.muted}; text-align: center; font-size: ${r.textMeta}; }
      #hhr-prescription-print-modal .hhr-flow-tabs { flex: 0 0 auto; min-width: 0; margin: 0; }
      #hhr-prescription-print-modal .hhr-route-change-state {
        display: inline-block; max-inline-size: 100%; margin-inline: 4px; padding: 3px 6px; overflow-wrap: anywhere;
        color: ${r.attentionInk}; font-size: ${r.textMeta}; font-weight: ${r.strong}; line-height: 1.35;
      }
      #hhr-prescription-print-modal .hhr-route-change-state.is-synced { color: ${r.completeInk}; }
      #hhr-prescription-print-modal .hhr-route-change-state.is-error,
      #hhr-prescription-print-modal .hhr-route-change-state.is-uncertain { color: ${r.alarm}; }
      #hhr-prescription-print-modal .hhr-center-shell { display: grid; grid-template-columns: 160px minmax(0,1fr); min-height: 0; flex: 1; }
      #hhr-prescription-print-modal .hhr-center-nav {
        padding: 6px 10px 12px; border-right: 1px solid ${r.lineSoft}; background: ${r.rail}; display: flex;
        flex-direction: column; gap: 2px; overflow-y: auto; scrollbar-width: thin;
      }
      #hhr-prescription-print-modal .hhr-center-nav-session {
        margin-top: auto; min-height: 36px; border-top: 0; border-radius: 8px;
        color: ${r.muted}; font-size: ${r.textBody};
      }
      #hhr-prescription-print-modal .hhr-center-nav-session svg { width: 16px; height: 16px; }
      #hhr-prescription-print-modal .hhr-nav-status-dot {
        margin-left: auto; width: 7px; height: 7px; flex: none; border-radius: 50%; background: ${r.disabled};
      }
      #hhr-prescription-print-modal[data-connection-state="ready"] .hhr-nav-status-dot { background: ${r.accent}; }
      #hhr-prescription-print-modal[data-connection-state="degraded"] .hhr-nav-status-dot { background: ${r.flag}; }
      #hhr-prescription-print-modal[data-connection-state="offline"] .hhr-nav-status-dot { background: ${r.alarm}; }
      #hhr-prescription-print-modal .hhr-center-nav-button {
        appearance: none; min-height: 36px; padding: 0 10px; border: 0; border-radius: 8px;
        background: transparent; color: ${r.inkSoft}; cursor: pointer; display: flex; align-items: center;
        justify-content: flex-start; gap: 10px; text-align: left; font: inherit; font-size: ${r.textBody}; font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-center-nav-button svg {
        width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round;
      }
      #hhr-prescription-print-modal .hhr-center-nav-button:hover { background: ${r.band}; color: ${r.ink}; }
      #hhr-prescription-print-modal .hhr-center-nav-button:focus-visible { outline: 2px solid ${r.focus}; outline-offset: -2px; }
      #hhr-prescription-print-modal .hhr-center-nav-button[aria-current="page"] {
        background: ${r.band}; color: ${r.ink}; font-weight: ${r.strong};
      }
      #hhr-prescription-print-modal .hhr-center-nav-button[aria-current="page"] svg { color: ${r.action}; }
      #hhr-prescription-print-modal .hhr-center-main {
        margin: 0; padding: 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: ${r.surface}; position: relative;
      }
      #hhr-prescription-print-modal .hhr-center-toolbar {
        display: flex; flex-wrap: wrap; flex-shrink: 0; box-sizing: border-box; align-items: center; gap: 12px 16px; min-height: 56px;
        padding: 12px 48px 12px clamp(20px,1.8vw,28px); border-bottom: 0;
      }
      #hhr-prescription-print-modal .hhr-center-toolbar-actions {
        display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px 12px; margin-left: auto;
      }
      #hhr-prescription-print-modal .hhr-rx-format-bar {
        display: flex; flex-shrink: 0; align-items: center; flex-wrap: wrap; gap: 8px 10px;
        margin-right: auto; padding: 0; border: 0; background: transparent;
      }
      #hhr-prescription-print-modal .hhr-rx-format-bar .hhr-rx-format-title { margin: 0; }
      #hhr-prescription-print-modal .hhr-rx-format-bar .hhr-rx-formats {
        display: inline-flex; flex-wrap: wrap; gap: 2px; background: ${r.band};
        box-shadow: inset 0 0 0 1px ${r.lineSoft};
      }
      #hhr-prescription-print-modal .hhr-rx-format-bar .hhr-rx-format-option { align-items: center; padding: 4px 13px; }
      #hhr-prescription-print-modal .hhr-rx-format-bar .hhr-rx-meta { display: none; }
      #hhr-prescription-print-modal .hhr-rx-format-bar .hhr-rx-format-option:focus-within {
        outline: 2px solid ${r.focus}; outline-offset: 1px;
      }
      #hhr-prescription-print-modal .hhr-center-heading {
        margin: 0 auto 0 0; color: ${r.ink}; font-size: var(--hhr-ficha-text-lead, 1rem);
        font-weight: ${r.strong}; white-space: nowrap; letter-spacing: -.015em;
      }
      #hhr-prescription-print-modal .hhr-center-search, #hhr-prescription-print-modal .hhr-center-select {
        height: 30px; border: 1px solid ${r.buttonLine}; border-radius: 8px; background: ${r.surface}; color: ${r.ink};
        padding: 0 10px; font: inherit; font-size: ${r.textBody};
      }
      #hhr-prescription-print-modal .hhr-center-search { width: min(270px, 24vw); }
      #hhr-prescription-print-modal .hhr-center-search:focus, #hhr-prescription-print-modal .hhr-center-select:focus {
        border-color: ${r.action}; outline: 2px solid ${tint(r.focus, 22)}; box-shadow: none;
      }
      #hhr-prescription-print-modal .hhr-center-content {
        min-height: 0; flex: 1; overflow: auto; overscroll-behavior: contain; padding: 12px clamp(20px,1.8vw,28px) 22px;
      }
      #hhr-prescription-print-modal .hhr-center-notice {
        margin: 10px 0; padding: 8px 11px; border-left: 3px solid ${r.flag}; border-radius: 8px; background: ${r.attentionBand}; color: ${r.attentionInk};
        font-size: ${r.textMeta}; line-height: 1.4;
      }
      #hhr-prescription-print-modal .hhr-center-table {
        width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${r.textMeta}; color: ${r.ink};
      }
      #hhr-prescription-print-modal .hhr-center-table th {
        position: sticky; top: 0; z-index: 1; padding: 7px 8px; border-bottom: 1px solid ${r.line};
        background: ${r.rail}; color: ${r.inkSoft}; text-align: left; font-size: ${r.textMeta}; font-weight: ${r.strong};
      }
      #hhr-prescription-print-modal .hhr-center-table td {
        padding: 8px; border-bottom: 1px solid ${r.lineSoft}; vertical-align: top; overflow-wrap: anywhere;
      }
      #hhr-prescription-print-modal .hhr-center-table tbody tr:hover { background: ${r.band}; }
      #hhr-prescription-print-modal .hhr-center-patient { display: block; color: ${r.ink}; font-weight: ${r.strong}; }
      #hhr-prescription-print-modal .hhr-center-meta {
        display: block; margin-top: 2px; color: ${r.muted}; font-size: ${r.textTag}; line-height: 1.35;
      }
      #hhr-prescription-print-modal .hhr-center-empty { padding: 32px 12px; color: ${r.muted}; text-align: center; font-size: ${r.textBody}; }
      #hhr-prescription-print-modal .hhr-center-embed { display: flex; flex-direction: column; padding-top: 10px; }
      #hhr-prescription-print-modal .hhr-center-embed .hhr-rx-body { padding: 0; overflow: visible; min-height: 0; }
      #hhr-prescription-print-modal .hhr-center-toolbar .hhr-rx-tabs { margin: 0 0 0 auto; flex: 0 0 auto; min-width: 0; }
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-center-heading { margin-right: 4px; }
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-rx-module-tabs {
        flex: 0 0 auto; min-width: 0; margin: 0;
      }
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-rx-module-tabs .hhr-rx-tab,
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-rx-scope-tabs .hhr-rx-tab {
        flex: 0 0 auto;
      }
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-rx-scope-tabs { margin-left: auto; }
      #hhr-prescription-print-modal .hhr-center-main .hhr-rx-footer { flex: 0 0 auto; }
      #hhr-prescription-print-modal .hhr-char-count { color: ${r.muted}; font-size: ${r.textTag}; }
      #hhr-prescription-print-modal .hhr-center-action {
        min-height: 30px; padding: 0 12px; border: 1px solid ${r.buttonLine}; border-radius: 8px; background: ${r.surface};
        color: ${r.action}; cursor: pointer; font: inherit; font-size: ${r.textMeta}; font-weight: ${r.strong};
      }
      #hhr-prescription-print-modal .hhr-center-action:hover {
        border-color: ${r.buttonLineHover}; background: ${r.actionHover}; color: ${r.action};
      }
      #hhr-prescription-print-modal .hhr-center-action:focus-visible { outline: 2px solid ${r.focus}; outline-offset: 1px; }
      #hhr-prescription-print-modal .hhr-center-action-primary {
        border-color: ${r.action}; background: ${r.action}; color: ${r.surface}; font-weight: ${r.strong};
      }
      #hhr-prescription-print-modal .hhr-center-action-primary:hover {
        border-color: var(--hhr-teal-700); background: var(--hhr-teal-700); color: ${r.surface};
      }
      #hhr-prescription-print-modal .hhr-center-action:disabled {
        border-color: ${r.lineSoft}; background: ${r.band}; color: ${r.disabled}; opacity: 1; cursor: not-allowed;
      }
      ${root.HhrCenterModulesStyles ? root.HhrCenterModulesStyles.css : ''}
      @media (max-width: 760px) {
        #hhr-prescription-print-modal .hhr-center-dialog {
          width: calc(100vw - 16px); height: calc(100vh - 16px); max-height: calc(100vh - 16px); margin: 8px auto;
        }
        #hhr-prescription-print-modal .hhr-center-shell { grid-template-columns: 1fr; grid-template-rows: auto minmax(0,1fr); }
        #hhr-prescription-print-modal .hhr-center-nav {
          display: flex; flex-direction: row; padding: 4px 6px; border-right: 0; border-bottom: 1px solid ${r.lineSoft};
        }
        #hhr-prescription-print-modal .hhr-center-nav-session { margin-top: 0; border-top: 0; }
        #hhr-prescription-print-modal .hhr-center-nav-button {
          flex: 1; justify-content: center; min-height: 36px; border-radius: 8px; font-size: ${r.textTag};
        }
        #hhr-prescription-print-modal .hhr-center-toolbar { flex-wrap: wrap; min-height: auto; padding: 8px 12px; }
        #hhr-prescription-print-modal .hhr-center-heading { flex-basis: 100%; }
        #hhr-prescription-print-modal .hhr-center-toolbar .hhr-rx-tabs { min-width: 0; flex: 1 1 auto; margin-left: 0; }
        #hhr-prescription-print-modal .hhr-center-toolbar-actions { width: 100%; justify-content: space-between; }
        #hhr-prescription-print-modal .hhr-center-patientbar { padding: 10px 12px; }
        #hhr-prescription-print-modal .hhr-patientbar-meta { flex-basis: calc(100% - 150px); }
        #hhr-prescription-print-modal .hhr-rx-format-bar { padding: 10px 12px; }
        #hhr-prescription-print-modal .hhr-center-search { width: 100%; flex: 1 1 160px; }
        #hhr-prescription-print-modal .hhr-center-content { padding: 10px 12px 14px; }
        #hhr-prescription-print-modal .hhr-connection-grid { grid-template-columns: 1fr; }
        #hhr-prescription-print-modal .hhr-center-table { min-width: 0; display: block; }
        #hhr-prescription-print-modal .hhr-center-table colgroup, #hhr-prescription-print-modal .hhr-center-table thead { display: none; }
        #hhr-prescription-print-modal .hhr-center-table tbody { display: grid; gap: 9px; padding-top: 9px; }
        #hhr-prescription-print-modal .hhr-center-table tbody tr {
          display: block; border: 1px solid ${r.line}; border-radius: 8px; background: ${r.surface}; overflow: hidden;
        }
        #hhr-prescription-print-modal .hhr-center-table tbody tr:hover { background: ${r.surface}; }
        #hhr-prescription-print-modal .hhr-center-table td {
          display: grid; grid-template-columns: 82px minmax(0,1fr); gap: 8px; padding: 7px 9px;
          border-bottom: 1px solid ${r.lineSoft}; overflow-wrap: anywhere;
        }
        #hhr-prescription-print-modal .hhr-center-table td::before {
          content: attr(data-label); color: ${r.muted}; font-size: ${r.textTag}; font-weight: ${r.strong}; line-height: 1.35;
        }
        #hhr-prescription-print-modal .hhr-center-table td > .hhr-center-meta { grid-column: 2; }
        #hhr-prescription-print-modal .hhr-center-table td:last-child { border-bottom: 0; }
      }
      @media (max-width: 560px) {
        #hhr-prescription-print-modal .hhr-rx-dialog { margin: 16px auto; max-height: calc(100vh - 32px); }
        #hhr-prescription-print-modal .hhr-rx-footer { flex-direction: column-reverse; align-items: stretch; }
        #hhr-prescription-print-modal .hhr-rx-format-bar { margin-right: 0; justify-content: space-between; }
        #hhr-prescription-print-modal .hhr-rx-action { width: 100%; }
        #hhr-prescription-print-modal .hhr-rx-formats { grid-template-columns: 1fr; }
        #hhr-prescription-print-modal .hhr-rx-bulk-toolbar { align-items: stretch; flex-wrap: wrap; }
        #hhr-prescription-print-modal .hhr-rx-search { flex-basis: 100%; }
        #hhr-prescription-print-modal .hhr-rx-header, #hhr-prescription-print-modal .hhr-rx-body, #hhr-prescription-print-modal .hhr-rx-footer {
          padding-left: 16px; padding-right: 16px;
        }
      }
      ${motionCss}
      @media (forced-colors: active) {
        #hhr-prescription-print-modal .hhr-rx-dialog { border: 1px solid CanvasText; }
        #hhr-prescription-print-modal button:focus-visible, #hhr-prescription-print-modal input:focus-visible,
        #hhr-prescription-print-modal select:focus-visible, #hhr-prescription-print-modal textarea:focus-visible {
          outline: 2px solid Highlight; outline-offset: 2px;
        }
      }
  `;

  // La solicitud de exámenes mantiene su propia hoja; se concatena al final para conservar
  // el orden de cascada que tenía cuando vivía dentro de este archivo.
  const labRequestCss = () => (root.HhrLabRequestStyles ? root.HhrLabRequestStyles.css : '');

  const ensureCenterStyles = (document, ui) => {
    const existing = document.getElementById(CENTER_STYLE_ID);
    if (existing) { existing.disabled = false; return; }
    if (!ui || typeof ui.tokenRule !== 'function') {
      throw new Error('No se pudieron cargar los estilos del Centro HHR.');
    }
    installStyle(document, CENTER_STYLE_ID, centerCss(ui, rolesOf()) + labRequestCss());
  };

  root.HhrCenterStyles = Object.freeze({ ensureCenterStyles });
})(typeof globalThis !== 'undefined' ? globalThis : self);
