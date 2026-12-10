/** Presentation shared by docking, examination selection and document previews. */
(() => {
  'use strict';
  const css = `
    html[data-hhr-center-docked] { padding-right: var(--hhr-center-reserved); box-sizing: border-box; }
    html[data-hhr-center-docked] .MuiAppBar-root { width: calc(100% - var(--hhr-center-reserved)); }
    #hhr-prescription-print-modal[data-panel-mode] { pointer-events: none; }
    #hhr-prescription-print-modal[data-panel-mode] .hhr-center-dialog,
    #hhr-prescription-print-modal[data-panel-mode] .hhr-rx-backdrop { pointer-events: auto; }
    #hhr-prescription-print-modal .hhr-center-dialog { container: hhr-center / inline-size; }
    #hhr-prescription-print-modal:is(
      [data-active-module="settings"],
      [data-active-module="home"],
      [data-active-module="connection"]
    ) .hhr-center-dialog {
      width: min(860px, calc(100vw - 28px));
    }
    #hhr-prescription-print-modal[data-panel-mode="docked"] .hhr-rx-backdrop { display: none; }
    #hhr-prescription-print-modal[data-panel-mode="docked"] .hhr-center-dialog {
      position: absolute; inset: 0 0 0 auto; margin: 0; width: var(--hhr-center-width); height: 100%;
      max-height: 100%; border-radius: 0; border-left: 1px solid var(--hhr-line-200); box-shadow: -8px 0 28px #102a4314;
    }
    #hhr-prescription-print-modal[data-expanded="true"] .hhr-center-dialog {
      width: min(1360px,calc(100vw - 24px)); height: calc(100dvh - 24px); max-height: calc(100dvh - 24px); margin: 12px auto;
    }
    #hhr-prescription-print-modal .hhr-center-header {
      grid-area: 1 / 1 / 2 / -1; display: grid; grid-template-columns: subgrid; height: auto; min-height: 44px; padding: 0; gap: 0;
      pointer-events: none;
      background: linear-gradient(90deg, #f7f9f8 0, #f7f9f8 91px, #e1e9e6 91px, #e1e9e6 92px, #fff 92px);
    }
    #hhr-prescription-print-modal .hhr-center-header img {
      grid-column: 1 / 3; width: 20px; height: 20px; justify-self: center;
    }
    #hhr-prescription-print-modal .hhr-center-window-actions {
      grid-column: 4; display: flex; align-items: center; gap: 2px; padding-inline: 4px 10px; pointer-events: auto; z-index: 5;
    }
    #hhr-prescription-print-modal .hhr-window-sep {
      width: 1px; height: 16px; margin-inline: 2px; background: #dce5e2; flex: none;
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button {
      position: static; flex: none; display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; border: 0; border-radius: 6px;
      background: transparent; color: var(--hhr-ink-700); font: 600 12px/1 var(--hhr-ficha-sans, var(--hhr-font)); cursor: pointer;
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button svg {
      width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.9;
      stroke-linecap: round; stroke-linejoin: round;
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button:hover,
    #hhr-prescription-print-modal .hhr-center-window-actions button[aria-pressed="true"] { background: var(--hhr-teal-050); color: var(--hhr-teal-ink); }
    #hhr-prescription-print-modal .hhr-center-window-actions button:focus-visible { outline: 2px solid #086b63; outline-offset: 1px; }
    #hhr-prescription-print-modal .hhr-view-select { position: relative; }
    #hhr-prescription-print-modal .hhr-center-window-actions [data-panel="view"] {
      width: auto; padding: 0 8px; gap: 3px; font: 600 12px var(--hhr-ficha-sans, var(--hhr-font));
    }
    #hhr-prescription-print-modal .hhr-view-options {
      position: absolute; top: calc(100% + 4px); right: 0; min-width: 158px; padding: 4px;
      border: 1px solid var(--hhr-line-200); border-radius: 8px; background: white; box-shadow: var(--hhr-shadow-float);
    }
    #hhr-prescription-print-modal .hhr-view-options button {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; padding-inline: 8px; text-align: start;
      font: 500 12px var(--hhr-font);
    }
    #hhr-prescription-print-modal .hhr-view-options button[aria-pressed="true"]::after { content: "✓"; }
    #hhr-prescription-print-modal .hhr-center-resize { display: none; }
    #hhr-prescription-print-modal[data-panel-mode="docked"] .hhr-center-resize {
      display: block; position: absolute; z-index: 8; left: 0; top: 0; bottom: 0; width: 6px; cursor: ew-resize; touch-action: none;
    }
    #hhr-prescription-print-modal .hhr-center-resize:hover,
    #hhr-prescription-print-modal .hhr-center-resize:focus-visible { background: rgba(40,95,89,.25); outline: none; }
    #hhr-prescription-print-modal .hhr-center-restore { display: none; }
    #hhr-prescription-print-modal[data-minimized="true"] .hhr-center-dialog,
    #hhr-prescription-print-modal[data-minimized="true"] .hhr-rx-backdrop { display: none; }
    #hhr-prescription-print-modal[data-minimized="true"] .hhr-center-restore {
      display: block; position: fixed; right: 18px; bottom: 18px; max-width: min(380px,calc(100vw - 36px));
      overflow: hidden; white-space: nowrap; text-overflow: ellipsis; pointer-events: auto; cursor: pointer;
      padding: 12px 16px; border: 1px solid #c8d9d5; border-radius: 12px; background: white;
      color: var(--hhr-teal-ink); box-shadow: var(--hhr-shadow-float); font: 600 13px var(--hhr-font);
    }
    #hhr-prescription-print-modal .hhr-center-content { scrollbar-gutter: stable; }
    #hhr-prescription-print-modal .hhr-rx-subtitle,
    #hhr-prescription-print-modal .hhr-rx-meta { color: #526762; }
    #hhr-prescription-print-modal .hhr-center-action { font-size: 12px; min-height: 30px; }
    #hhr-prescription-print-modal .hhr-labreq-selection { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 6px; margin-bottom: 4px; }
    #hhr-prescription-print-modal .hhr-labreq-search { flex: 1 1 155px; min-width: 0; box-sizing: border-box; min-height: 32px; }
    #hhr-prescription-print-modal .hhr-labreq-selection-tools { display: flex; min-width: 0; max-width: 100%; align-items: center; flex-wrap: wrap; gap: 4px; }
    #hhr-prescription-print-modal .hhr-labreq-selection-tools select { width: auto; min-width: min(105px, 100%); max-width: min(24ch, 100%); }
    #hhr-prescription-print-modal .hhr-labreq-selection-tools button:disabled,
    #hhr-prescription-print-modal .hhr-labreq-selection[data-group-editing] [data-group="save"] { display: none; }
    #hhr-prescription-print-modal .hhr-labreq-selected { display: flex; flex-wrap: wrap; gap: 6px; max-height: 120px; overflow-y: auto; }
    #hhr-prescription-print-modal .hhr-labreq-selection > :is(.hhr-labreq-selected,.hhr-labreq-search-summary,.hhr-labreq-group-editor) { flex-basis: 100%; }
    #hhr-prescription-print-modal .hhr-labreq-selection > div:empty { display: none; }
    #hhr-prescription-print-modal .hhr-labreq-selected button {
      display: flex; align-items: center; gap: 8px; padding: 5px 9px; border: 1px solid #c4d8d1;
      border-radius: 6px; background: var(--hhr-teal-050); color: var(--hhr-teal-ink); font: 600 12px var(--hhr-font); cursor: pointer;
    }
    #hhr-prescription-print-modal .hhr-labreq-search-summary { color: #526762; font-size: 12px; }
    #hhr-prescription-print-modal .hhr-labreq-group-editor { display: flex; gap: 8px; flex-wrap: wrap; }
    #hhr-prescription-print-modal .hhr-labreq-group-editor input { flex: 1; min-width: 100px; }
    #hhr-prescription-print-modal .hhr-labreq-card { border-color: #e4ebe8; border-radius: 8px; }
    #hhr-prescription-print-modal .hhr-labreq-card-title { background: #f7faf9; }
    #hhr-prescription-print-modal .hhr-document-preview {
      position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column;
      background: #f3f6f5; color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-preview-header {
      padding: 12px 16px; background: white; border-bottom: 1px solid #dde5e2; display: flex; align-items: center; flex-wrap: wrap; gap: 10px;
    }
    #hhr-prescription-print-modal .hhr-preview-header strong { margin-right: auto; font-size: 14px; }
    #hhr-prescription-print-modal .hhr-preview-formats { display: flex; gap: 8px; padding: 8px 16px; background: white; }
    #hhr-prescription-print-modal .hhr-preview-page-controls { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 8px; }
    #hhr-prescription-print-modal .hhr-preview-pages { min-height: 0; flex: 1; overflow: auto; padding: 16px; text-align: center; }
    #hhr-prescription-print-modal .hhr-preview-pages canvas { max-width: 100%; height: auto; display: block; margin: 0 auto; box-shadow: 0 2px 12px #102a431c; }
    #hhr-prescription-print-modal .hhr-preview-html { width: 100%; min-height: 0; flex: 1; border: 0; background: white; }
    #hhr-prescription-print-modal .hhr-preview-status { padding: 8px 16px; font-size: 12px; color: #526762; background: white; }
    #hhr-prescription-print-modal[data-density="compact"] .hhr-center-toolbar { min-height: 48px; padding-top: 8px; padding-bottom: 8px; gap: 8px; }
    #hhr-prescription-print-modal[data-density="compact"] .hhr-center-content { padding-top: 10px; }
    #hhr-prescription-print-modal[data-density="compact"] .hhr-rx-option,
    #hhr-prescription-print-modal[data-density="compact"] .hhr-rx-patient { padding-top: 7px; padding-bottom: 7px; }
    #hhr-prescription-print-modal[data-density="compact"] .hhr-labreq-exam { padding-top: 2px; padding-bottom: 2px; }
    #hhr-prescription-print-modal .hhr-preview-formats button[aria-pressed="true"] {
      border-color: var(--hhr-teal-500); background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
    }
    #hhr-prescription-print-modal .hhr-connection-capabilities {
      margin-bottom: 12px; padding: 10px 14px; border: 1px solid var(--hhr-line-200);
      border-radius: 8px; background: #f7f9f8;
    }
    #hhr-prescription-print-modal .hhr-connection-capabilities strong { font-size: 13.5px; color: var(--hhr-ink-900); }
    #hhr-prescription-print-modal .hhr-connection-capabilities p { margin: 5px 0 0; font-size: 12px; line-height: 1.5; color: var(--hhr-ink-700); }
    #hhr-prescription-print-modal .hhr-connection-card { box-shadow: none; border-color: var(--hhr-line-200); }
    #hhr-prescription-print-modal .hhr-center-toolbar.hhr-settings-toolbar { min-height: 44px; gap: 8px; padding-block: 6px; }
    #hhr-prescription-print-modal .hhr-settings-toolbar .hhr-center-heading { flex: 1 1 auto; }
    #hhr-prescription-print-modal .hhr-settings-toolbar a { display: inline-flex; align-items: center; min-height: 28px; text-decoration: none; }
    #hhr-prescription-print-modal .hhr-settings-tabs {
      display:flex; flex-wrap:wrap; gap:2px 14px; padding-inline:clamp(12px,1.8vw,28px);
      border-block-end:1px solid var(--hhr-line-200);
    }
    #hhr-prescription-print-modal .hhr-settings-tabs button {
      min-block-size:36px; padding:4px 2px; border:0; border-block-end:2px solid transparent;
      background:transparent; color:var(--hhr-ink-700); font:600 .8125rem/1.35 var(--hhr-font); cursor:pointer;
    }
    #hhr-prescription-print-modal .hhr-settings-tabs button[aria-selected="true"] {
      color:var(--hhr-teal-ink); border-block-end-color:currentColor;
    }
    #hhr-prescription-print-modal .hhr-settings-tabs button:hover { color:var(--hhr-teal-ink); }
    #hhr-prescription-print-modal .hhr-settings-tabs button:focus-visible {
      outline:2px solid var(--hhr-teal-ink); outline-offset:-2px;
    }
    #hhr-prescription-print-modal .hhr-center-content[role="tabpanel"][hidden] { display:none; }
    #hhr-prescription-print-modal .speed-panel {
      box-sizing:border-box; max-inline-size:46rem; padding:14px 16px; border:1px solid var(--hhr-line-200);
      border-radius:8px; background:#fff; color:var(--hhr-ink-700); font-size:.8125rem; line-height:1.45;
    }
    #hhr-prescription-print-modal .speed-head {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin:10px 0 8px;
    }
    #hhr-prescription-print-modal .speed-panel h3 { font-size:.875rem; margin:0; color:var(--hhr-ink-900); }
    #hhr-prescription-print-modal .speed-legend {
      display:flex; align-items:center; gap:10px; font-size:11px; color:var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .speed-legend-item { display:inline-flex; align-items:center; gap:4px; }
    #hhr-prescription-print-modal .speed-legend-item i { width:8px; height:8px; border-radius:2px; display:block; }
    #hhr-prescription-print-modal .speed-legend-item i[data-level="fast"] { background:var(--hhr-green-600); }
    #hhr-prescription-print-modal .speed-legend-item i[data-level="slow"] { background:var(--hhr-amber-600); }
    #hhr-prescription-print-modal .speed-legend-item i[data-level="very-slow"] { background:var(--hhr-red-600); }
    #hhr-prescription-print-modal .speed-panel p { margin:0 0 8px; }
    #hhr-prescription-print-modal .speed-panel small { display:block; margin-block-start:10px; font-size:.75rem; color:var(--hhr-ink-500); }
    #hhr-prescription-print-modal .speed-chart {
      padding:10px 10px 6px; border:1px solid #edf2f0; border-radius:6px; background:#fafcfb;
    }
    #hhr-prescription-print-modal .speed-chart svg { display:block; inline-size:100%; block-size:auto; }
    #hhr-prescription-print-modal .speed-bar[data-level="fast"] { fill:var(--hhr-green-600); }
    #hhr-prescription-print-modal .speed-bar[data-level="slow"] { fill:var(--hhr-amber-600); }
    #hhr-prescription-print-modal .speed-bar[data-level="very-slow"] { fill:var(--hhr-red-600); }
    #hhr-prescription-print-modal .speed-bar[data-level="none"] { fill:#cfd8d5; }
    #hhr-prescription-print-modal .speed-limit { stroke:#dfe6e3; stroke-dasharray:2 2; }
    #hhr-prescription-print-modal .speed-axis {
      display:flex; justify-content:space-between; margin-block:5px 10px; font-size:11px; color:var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .speed-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
    #hhr-prescription-print-modal :is(.speed-own,.speed-copied):empty,
    #hhr-prescription-print-modal :is(.speed-copy,.speed-copy-profile)[hidden] { display:none; }
    #hhr-prescription-print-modal .speed-panel .speed-copied { margin-block:6px 0; color:var(--hhr-teal-ink); font-weight:600; }
    #hhr-prescription-print-modal .hhr-settings-release-bar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
      margin: 0 0 12px; padding: 8px 12px; border: 1px solid var(--hhr-line-200); border-radius: 8px; background: #f7f9f8;
    }
    #hhr-prescription-print-modal .hhr-settings-release-bar[data-state="available"] {
      border-color: #e4c77b; border-left: 3px solid var(--hhr-amber-600); background: #fff8e6;
    }
    #hhr-prescription-print-modal .hhr-settings-release-bar[data-state="available"] .hhr-settings-download {
      border-color: var(--hhr-teal-500); background: var(--hhr-teal-500); color: #fff;
    }
    #hhr-prescription-print-modal .hhr-settings-release-bar[data-state="available"] .hhr-settings-download:hover {
      border-color: var(--hhr-teal-700); background: var(--hhr-teal-700); color: #fff;
    }
    #hhr-prescription-print-modal .hhr-settings-download {
      display: inline-flex; align-items: center; min-height: 28px; text-decoration: none; flex: none;
    }
    #hhr-prescription-print-modal .hhr-settings-release {
      flex: 1 1 240px; margin: 0; box-sizing: border-box; font-size: 12px; line-height: 1.45; color: var(--hhr-ink-700);
    }
    #hhr-prescription-print-modal .hhr-settings-release:empty { display: none; }
    #hhr-prescription-print-modal .hhr-settings-release[data-state="available"] { color: var(--hhr-ink-900); }
    #hhr-prescription-print-modal .hhr-settings-release a { color: var(--hhr-teal-ink); font-weight: 600; }
    #hhr-prescription-print-modal .hhr-settings-list.hhr-settings-grid {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;
      max-width: none; font-size: 13px; color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-settings-card {
      padding: 12px 14px; border: 1px solid var(--hhr-line-200); border-radius: 8px; background: #fff;
    }
    #hhr-prescription-print-modal .hhr-settings-card-wide { grid-column: 1 / -1; }
    #hhr-prescription-print-modal .hhr-settings-card-title {
      margin: 0 0 6px; padding-bottom: 6px; border-bottom: 1px solid #edf2f0;
      font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .hhr-setting-row {
      display: grid; grid-template-columns: minmax(0,1fr) auto; column-gap: 12px; align-items: center;
      min-height: 40px; padding-block: 6px; box-sizing: border-box; border-bottom: 1px solid #edf2f0; line-height: 1.35;
    }
    #hhr-prescription-print-modal .hhr-settings-card > .hhr-setting-row:last-of-type { border-bottom: 0; padding-bottom: 2px; }
    #hhr-prescription-print-modal .hhr-setting-row label { color: var(--hhr-ink-900); font-weight: 500; cursor: pointer; }
    #hhr-prescription-print-modal .hhr-setting-copy { display: grid; gap: 2px; min-width: 0; }
    #hhr-prescription-print-modal .hhr-setting-hint {
      display: block; font-size: 11.5px; color: var(--hhr-ink-500); line-height: 1.35;
    }
    #hhr-prescription-print-modal .hhr-setting-row select {
      appearance: none; -webkit-appearance: none; width: auto; min-width: 11rem; max-width: min(21rem, 52cqw);
      height: 30px; padding: 0 26px 0 9px; border-color: #c4d8d1; border-radius: 6px; background-color: #fff;
      background-image: linear-gradient(45deg, transparent 50%, #4a635e 50%), linear-gradient(135deg, #4a635e 50%, transparent 50%);
      background-position: calc(100% - 14px) 50%, calc(100% - 10px) 50%;
      background-size: 4px 4px, 4px 4px; background-repeat: no-repeat; color: var(--hhr-ink-900); font-size: 12.5px;
    }
    #hhr-prescription-print-modal .hhr-setting-inline {
      display: inline-flex; align-items: center; gap: .5rem; flex-wrap: wrap; justify-content: flex-end;
    }
    #hhr-prescription-print-modal .hhr-setting-inline select { min-width: 9rem; }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch {
      appearance: none; -webkit-appearance: none; position: relative; flex: none;
      width: 34px; height: 20px; margin: 0; border: 1px solid #b9c9c4; border-radius: 999px;
      background: #dce5e2; cursor: pointer; transition: background-color .15s ease, border-color .15s ease;
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px;
      border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(16,42,67,.22);
      transition: transform .15s ease;
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:checked {
      border-color: var(--hhr-teal-500); background: var(--hhr-teal-500);
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:checked::after { transform: translateX(14px); }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:focus-visible { outline: 2px solid #086b63; outline-offset: 2px; }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:disabled { opacity: .52; cursor: not-allowed; }
    #hhr-prescription-print-modal .hhr-setting-status:empty { display: none; }
    #hhr-prescription-print-modal .hhr-setting-status:not(:empty) {
      display: block; padding: 4px 0 6px; font-size: 11.5px; color: var(--hhr-teal-ink); line-height: 1.35;
    }
    #hhr-prescription-print-modal .hhr-shortcuts-ref {
      margin-top: 8px; padding-top: 8px; border-top: 1px solid #edf2f0;
    }
    #hhr-prescription-print-modal .hhr-shortcuts-title {
      display: block; margin-bottom: 6px; font-size: 11px; font-weight: 600; color: var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .hhr-shortcuts-list {
      margin: 0; display: grid; gap: 4px; font-size: 11.5px; color: var(--hhr-ink-700);
    }
    #hhr-prescription-print-modal .hhr-shortcuts-list > div {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    #hhr-prescription-print-modal .hhr-shortcuts-list dt { font-weight: 500; white-space: nowrap; }
    #hhr-prescription-print-modal .hhr-shortcuts-list dd { margin: 0; color: var(--hhr-ink-500); text-align: end; }
    #hhr-prescription-print-modal .hhr-shortcuts-list kbd {
      display: inline-block; padding: 1px 5px; border: 1px solid #c4d8d1; border-radius: 4px;
      background: #f7f9f8; color: var(--hhr-ink-900); font: 600 10.5px/1.3 var(--hhr-ficha-sans, var(--hhr-font));
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links {
      grid-column: 1 / -1; margin: 0; padding: 10px 14px 12px;
      border: 1px solid var(--hhr-line-200); border-radius: 8px; background: #fff;
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links p {
      flex: 1 0 100%; margin: 0 0 2px; padding-bottom: 6px; border-bottom: 1px solid #edf2f0;
      font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links a {
      display: inline-flex; align-items: center; gap: 7px; min-height: 30px; padding: 0 12px;
      border: 1px solid #c4d8d1; border-radius: 6px; background: #f7f9f8;
      color: var(--hhr-ink-900); font-size: 12px; font-weight: 600; text-decoration: none;
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links a:hover {
      background: var(--hhr-teal-050); border-color: #a7c9c1; color: var(--hhr-teal-ink);
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links a:focus-visible {
      outline: 2px solid #086b63; outline-offset: 1px;
    }
    @container hhr-center (max-width: 640px) {
      #hhr-prescription-print-modal .hhr-settings-list.hhr-settings-grid { grid-template-columns: 1fr; }
      #hhr-prescription-print-modal .hhr-setting-row select { min-width: 9rem; max-width: 48cqw; }
      #hhr-prescription-print-modal .hhr-home-grid { grid-template-columns: 1fr; }
    }
    @media (prefers-reduced-motion: reduce) {
      #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch,
      #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch::after,
      #hhr-prescription-print-modal .hhr-home-card,
      #hhr-prescription-print-modal .hhr-home-card-icon { transition: none; }
    }
    #hhr-prescription-print-modal:is([data-active-module="lab"],[data-active-module="imaging"]) .hhr-center-toolbar {
      min-height: 40px; padding: 5px 14px; gap: 4px 10px;
    }
    #hhr-prescription-print-modal:is([data-active-module="lab"],[data-active-module="imaging"]) .hhr-center-content {
      padding: 6px 14px 12px;
    }
    #hhr-prescription-print-modal:is([data-active-module="lab"],[data-active-module="imaging"]) :is(.hhr-center-action,.hhr-center-select,.hhr-center-search) {
      min-height: 28px; height: auto; padding-block: 3px;
    }
    #hhr-prescription-print-modal .hhr-center-toolbar.hhr-request-toolbar {
      display:grid; align-items:center;
      grid-template:"heading tabs print" auto / auto minmax(0,1fr) auto;
    }
    #hhr-prescription-print-modal .hhr-request-toolbar .hhr-center-heading { grid-area:heading; }
    #hhr-prescription-print-modal .hhr-request-toolbar .hhr-flow-tabs {
      grid-area:tabs; min-width:0; width:fit-content; max-width:100%; margin:0;
    }
    #hhr-prescription-print-modal .hhr-request-toolbar .hhr-request-actions {
      grid-area:print; justify-self:end; width:auto; justify-content:flex-end; flex-wrap:nowrap; gap:0;
    }
    #hhr-prescription-print-modal .hhr-request-details {
      display:grid; justify-items:end; text-align:end; max-width:min(26cqw,280px); color:#4c605b; font-size:11.5px; line-height:1.25;
    }
    #hhr-prescription-print-modal .hhr-request-source {
      color:var(--hhr-teal-ink); font-weight:600; overflow-wrap:anywhere;
    }
    #hhr-prescription-print-modal .hhr-request-details[data-has-items] { margin-inline-end:8px; }
    #hhr-prescription-print-modal .hhr-request-actions button { white-space:nowrap; }
    @container hhr-center (max-width: 760px) {
      #hhr-prescription-print-modal .hhr-center-nav { display: flex; flex-direction: row; padding: 3px; border-right: 0; border-bottom: 1px solid #e0e6e5; }
      #hhr-prescription-print-modal .hhr-center-nav-button { flex: 1; min-height: 44px; border-left: 0; border-bottom: 2px solid transparent; padding: 5px; }
      #hhr-prescription-print-modal .hhr-center-nav-button[aria-current="page"] { border-bottom-color: #285f59; }
      #hhr-prescription-print-modal .hhr-center-nav-session { margin-top: 0; border-top: 0; }
      #hhr-prescription-print-modal .hhr-center-toolbar { min-height: auto; flex-wrap: wrap; padding: 10px 12px; gap: 10px; }
      #hhr-prescription-print-modal .hhr-center-heading { flex-basis: 100%; }
      #hhr-prescription-print-modal .hhr-center-toolbar .hhr-rx-tabs { flex: 1 1 auto; min-width: 0; margin-left: 0; }
      #hhr-prescription-print-modal .hhr-center-toolbar-actions { width: 100%; justify-content: space-between; }
      #hhr-prescription-print-modal .hhr-center-content { padding: 12px; }
      #hhr-prescription-print-modal .hhr-center-patientbar { display: grid; grid-template-columns: auto minmax(0,1fr) auto; padding: 9px 12px; gap: 6px 8px; }
      #hhr-prescription-print-modal .hhr-patientbar-tag { grid-column: 1; grid-row: 1; justify-self: start; }
      #hhr-prescription-print-modal .hhr-patientbar-name { grid-column: 2; grid-row: 1; }
      #hhr-prescription-print-modal .hhr-patientbar-meta { grid-column: 2; grid-row: 2; }
      #hhr-prescription-print-modal .hhr-patientbar-route { grid-column: 1 / -1; }
      #hhr-prescription-print-modal .hhr-rx-format-bar { padding: 8px 12px; gap: 8px; }
      #hhr-prescription-print-modal .hhr-labreq-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
      #hhr-prescription-print-modal:is([data-active-module="lab"],[data-active-module="imaging"]) .hhr-center-heading { flex-basis: auto; }
      #hhr-prescription-print-modal .hhr-connection-grid { grid-template-columns: 1fr; }
    }
    /* The shell and main retain their event/DOM scopes. Their children share the layout grid
       so every module's own toolbar sits between the logo and the window controls. */
    #hhr-prescription-print-modal .hhr-center-layout {
      flex: 1; min-height: 0; display: grid; grid-template-columns: 34px 58px minmax(0,1fr) auto;
      grid-template-rows: [toolbar] auto [patient] auto [navigation] auto [format] auto [content] minmax(0,1fr) [footer] auto;
    }
    #hhr-prescription-print-modal .hhr-center-layout :is(.hhr-center-shell,.hhr-center-main) { display: contents; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-nav { grid-area: navigation / 1 / -1 / 3; min-height: 0; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-patientbar { grid-area: patient / 1 / navigation / -1; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > * { grid-area: content / 3 / footer / -1; min-width: 0; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar {
      grid-area: toolbar / 3 / patient / 4; align-self: center; min-height: 44px; margin: 0; padding: 5px 12px 5px 16px;
      border: 0; column-gap: 8px; row-gap: 4px;
    }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-toolbar .hhr-center-heading { flex-basis: auto; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > :is(.hhr-rx-format-bar,.hhr-settings-tabs) {
      grid-row: format / content;
    }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-rx-footer { grid-row: footer / -1; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-document-preview { grid-row: format / -1; position: relative; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-route-change-state { grid-area: 1 / 3 / 2 / 4; }
    #hhr-prescription-print-modal[data-route-stale="true"] .hhr-center-layout .hhr-center-toolbar { visibility: hidden; }
    @container hhr-center (max-width: 760px) {
      #hhr-prescription-print-modal .hhr-center-layout { grid-template-columns: 34px auto minmax(0,1fr) auto; }
      #hhr-prescription-print-modal .hhr-center-header { background: #fff; }
      #hhr-prescription-print-modal .hhr-center-header img { grid-column: 1; justify-self: end; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar {
        grid-column: 2 / 4; padding: 5px 8px;
      }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-route-change-state { grid-column: 2 / 4; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-nav { grid-area: navigation / 1 / format / -1; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > :not(.hhr-center-toolbar) { grid-column: 1 / -1; }
    }
    @container hhr-center (min-width: 551px) and (max-width: 760px) {
      #hhr-prescription-print-modal .hhr-center-nav-button { display: flex; align-items: center; justify-content: center; gap: 5px; min-height: 34px; }
      #hhr-prescription-print-modal .hhr-center-nav-button svg { width: 16px; height: 16px; }
    }
    @container hhr-center (min-width: 551px) and (max-width: 680px) {
      #hhr-prescription-print-modal[data-active-module="lab"] .hhr-request-toolbar {
        grid-template: "heading tabs" auto "print print" auto / auto minmax(0,1fr);
      }
      #hhr-prescription-print-modal[data-active-module="imaging"] .hhr-request-details {
        max-width: clamp(76px, calc(100cqw - 475px), 155px);
      }
    }
    @container hhr-center (max-width: 550px) {
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-header { align-items: start; }
      #hhr-prescription-print-modal .hhr-center-header img { margin-top: 12px; }
      #hhr-prescription-print-modal .hhr-center-window-actions { padding-top: 7px; }
      #hhr-prescription-print-modal .hhr-window-sep { display: none; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar {
        grid-column: 1 / -1; align-self: start; display: flex; flex-wrap: wrap; padding: 0 10px 5px;
      }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-toolbar .hhr-center-heading {
        flex: 0 0 calc(100% - 166px); display: flex; align-items: center; margin: 0 136px 0 30px;
        min-height: 38px; white-space: normal;
      }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-toolbar .hhr-flow-tabs { flex: 0 1 auto; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-toolbar .hhr-request-actions { margin-left: auto; }
    }
    @container hhr-center (max-width: 470px) {
      #hhr-prescription-print-modal .hhr-labreq-grid { grid-template-columns: 1fr; }
    }
  `;
  const ensure = () => {
    const id = 'hhr-center-workspace-styles';
    let style = document.getElementById(id);
    if (!style) { style = document.createElement('style'); style.id = id; document.head.append(style); }
    if (style.textContent !== css) style.textContent = css;
  };
  globalThis.HhrCenterWorkspaceStyles = Object.freeze({ css, ensure });
})();
