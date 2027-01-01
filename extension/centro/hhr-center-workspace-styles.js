/** Presentation shared by Centro HHR shell layout, settings, examination selection and document previews. */
(() => {
  'use strict';
  const css = `
    #hhr-prescription-print-modal[data-panel-mode] { pointer-events: none; }
    #hhr-prescription-print-modal[data-panel-mode] .hhr-center-dialog,
    #hhr-prescription-print-modal[data-panel-mode] .hhr-rx-backdrop { pointer-events: auto; }
    #hhr-prescription-print-modal .hhr-center-dialog { container: hhr-center / inline-size; }
    #hhr-prescription-print-modal .hhr-center-header {
      grid-area: 1 / 1 / 2 / -1; display: grid; grid-template-columns: subgrid; height: auto; min-height: 48px; padding: 0; gap: 0;
      border-bottom: 0; pointer-events: none;
      background: linear-gradient(90deg, var(--hhr-ficha-rail, #f7f9f8) 0, var(--hhr-ficha-rail, #f7f9f8) 159px,
        var(--hhr-ficha-line-soft, #e1e9e6) 159px, var(--hhr-ficha-line-soft, #e1e9e6) 160px, var(--hhr-surface) 160px);
    }
    #hhr-prescription-print-modal .hhr-center-brand {
      grid-column: 1 / 3; display: flex; align-items: center; gap: 8px; padding: 0 14px; min-width: 0;
    }
    #hhr-prescription-print-modal .hhr-center-brand-name {
      color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem);
      font-weight: var(--hhr-ficha-weight-strong, 600); letter-spacing: -.01em;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    #hhr-prescription-print-modal .hhr-center-header img { width: 20px; height: 20px; flex: none; }
    #hhr-prescription-print-modal .hhr-center-header > img { grid-column: 1 / 3; justify-self: center; align-self: center; }
    #hhr-prescription-print-modal .hhr-center-window-actions {
      grid-column: 4; display: flex; align-items: center; gap: 2px; padding-inline: 4px 12px; pointer-events: auto; z-index: 5;
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button {
      position: static; flex: none; display: inline-flex; align-items: center; justify-content: center;
      width: 30px; height: 30px; border: 0; border-radius: var(--hhr-radius);
      background: transparent; color: var(--hhr-ink-700); cursor: pointer;
      font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-meta, .75rem)/1 var(--hhr-font);
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button svg {
      width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.9;
      stroke-linecap: round; stroke-linejoin: round;
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button:hover {
      background: var(--hhr-ficha-band, #f2f6f4); color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-center-window-actions button:focus-visible {
      outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
    }
    #hhr-prescription-print-modal .hhr-center-restore { display: none; }
    #hhr-prescription-print-modal[data-minimized="true"] .hhr-center-dialog,
    #hhr-prescription-print-modal[data-minimized="true"] .hhr-rx-backdrop { display: none; }
    #hhr-prescription-print-modal[data-minimized="true"] .hhr-center-restore {
      display: block; position: fixed; right: 18px; bottom: 18px; max-width: min(380px,calc(100vw - 36px));
      overflow: hidden; white-space: nowrap; text-overflow: ellipsis; pointer-events: auto; cursor: pointer;
      padding: 12px 16px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); border-radius: var(--hhr-radius);
      background: var(--hhr-surface); color: var(--hhr-teal-ink); box-shadow: var(--hhr-shadow-float);
      font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-body, .8125rem) var(--hhr-font);
    }
    #hhr-prescription-print-modal .hhr-center-content { scrollbar-gutter: stable; }
    #hhr-prescription-print-modal .hhr-labreq-selection { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 6px; margin-bottom: 2px; }
    #hhr-prescription-print-modal .hhr-labreq-search { flex: 1 1 155px; min-width: 0; box-sizing: border-box; min-height: 28px; height: 28px; }
    #hhr-prescription-print-modal .hhr-labreq-selection-tools { display: flex; min-width: 0; max-width: 100%; align-items: center; flex-wrap: wrap; gap: 4px; }
    #hhr-prescription-print-modal .hhr-labreq-selection-tools select {
      appearance: none; -webkit-appearance: none; width: auto; min-width: min(116px, 100%); max-width: min(24ch, 100%);
      padding: 0 24px 0 10px; border-color: var(--hhr-line-200); border-radius: var(--hhr-radius);
      background-color: var(--hhr-surface);
      background-image: linear-gradient(45deg, transparent 50%, var(--hhr-ink-700) 50%),
        linear-gradient(135deg, var(--hhr-ink-700) 50%, transparent 50%);
      background-position: calc(100% - 13px) 50%, calc(100% - 9px) 50%;
      background-size: 4px 4px, 4px 4px; background-repeat: no-repeat;
    }
    #hhr-prescription-print-modal .hhr-labreq-selection-tools button:disabled,
    #hhr-prescription-print-modal .hhr-labreq-selection[data-group-editing] [data-group="save"] { display: none; }
    #hhr-prescription-print-modal .hhr-labreq-selected { display: flex; flex-wrap: wrap; gap: 6px; max-height: 120px; overflow-y: auto; }
    #hhr-prescription-print-modal .hhr-labreq-selection > :is(.hhr-labreq-selected,.hhr-labreq-search-summary,.hhr-labreq-group-editor) { flex-basis: 100%; }
    #hhr-prescription-print-modal .hhr-labreq-selection > div:empty { display: none; }
    #hhr-prescription-print-modal .hhr-labreq-selected button {
      display: flex; align-items: center; gap: 8px; padding: 5px 9px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1);
      border-radius: var(--hhr-radius-sm); background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
      font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-meta, .75rem) var(--hhr-font); cursor: pointer;
    }
    #hhr-prescription-print-modal .hhr-labreq-search-summary { color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-meta, .75rem); }
    #hhr-prescription-print-modal .hhr-labreq-group-editor { display: flex; gap: 8px; flex-wrap: wrap; }
    #hhr-prescription-print-modal .hhr-labreq-group-editor input { flex: 1; min-width: 100px; }
    #hhr-prescription-print-modal .hhr-labreq-card { border-color: var(--hhr-ficha-line-soft, #e1e9e6); border-radius: var(--hhr-radius); }
    #hhr-prescription-print-modal .hhr-labreq-card-title { background: var(--hhr-ficha-rail, #f7f9f8); }
    #hhr-prescription-print-modal .hhr-document-preview {
      position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column;
      background: var(--hhr-ficha-page, #f2f5f3); color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-preview-header {
      padding: 12px 16px; background: var(--hhr-surface); border-bottom: 1px solid var(--hhr-line-200);
      display: flex; align-items: center; flex-wrap: wrap; gap: 10px;
    }
    #hhr-prescription-print-modal .hhr-preview-header strong { margin-right: auto; font-size: var(--hhr-ficha-text-title, .9375rem); }
    #hhr-prescription-print-modal .hhr-preview-formats { display: flex; gap: 8px; padding: 8px 16px; background: var(--hhr-surface); }
    #hhr-prescription-print-modal .hhr-preview-page-controls { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 8px; }
    #hhr-prescription-print-modal .hhr-preview-pages { min-height: 0; flex: 1; overflow: auto; padding: 16px; text-align: center; }
    #hhr-prescription-print-modal .hhr-preview-pages canvas {
      max-width: 100%; height: auto; display: block; margin: 0 auto; box-shadow: var(--hhr-shadow-float);
    }
    #hhr-prescription-print-modal .hhr-preview-html { width: 100%; min-height: 0; flex: 1; border: 0; background: var(--hhr-surface); }
    #hhr-prescription-print-modal .hhr-preview-status {
      padding: 8px 16px; font-size: var(--hhr-ficha-text-meta, .75rem); color: var(--hhr-ink-500); background: var(--hhr-surface);
    }
    #hhr-prescription-print-modal .hhr-preview-formats button[aria-pressed="true"] {
      border-color: var(--hhr-teal-500); background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
    }
    #hhr-prescription-print-modal .hhr-connection-capabilities {
      margin-bottom: 12px; padding: 10px 14px; border: 1px solid var(--hhr-line-200);
      border-radius: var(--hhr-radius); background: var(--hhr-ficha-rail, #f7f9f8);
    }
    #hhr-prescription-print-modal .hhr-connection-capabilities strong {
      font-size: var(--hhr-ficha-text-body, .8125rem); color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-connection-capabilities p {
      margin: 5px 0 0; font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.5; color: var(--hhr-ink-700);
    }
    #hhr-prescription-print-modal .hhr-connection-card { box-shadow: none; border-color: var(--hhr-line-200); }
    #hhr-prescription-print-modal .hhr-center-toolbar.hhr-settings-toolbar { min-height: 44px; gap: 8px; padding-block: 6px; }
    #hhr-prescription-print-modal .hhr-settings-toolbar .hhr-center-heading { flex: 1 1 auto; }
    #hhr-prescription-print-modal .hhr-settings-toolbar a { display: inline-flex; align-items: center; min-height: 28px; text-decoration: none; }
    #hhr-prescription-print-modal .hhr-settings-tabs {
      display:flex; flex-wrap:wrap; gap:2px; padding-inline:clamp(12px,1.8vw,28px);
      border-block-end:1px solid var(--hhr-line-200);
    }
    #hhr-prescription-print-modal .hhr-settings-tabs button {
      min-block-size:36px; padding:4px 8px; border:0; border-block-end:2px solid transparent; border-radius:var(--hhr-radius-sm) var(--hhr-radius-sm) 0 0;
      background:transparent; color:var(--hhr-ink-700);
      font:var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-body, .8125rem)/1.35 var(--hhr-font); cursor:pointer;
    }
    #hhr-prescription-print-modal .hhr-settings-tabs button[aria-selected="true"] {
      color:var(--hhr-teal-ink); border-block-end-color:currentColor;
    }
    #hhr-prescription-print-modal .hhr-settings-tabs button:hover { color:var(--hhr-teal-ink); background:var(--hhr-teal-050); }
    #hhr-prescription-print-modal .hhr-settings-tabs button:focus-visible {
      outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:-2px;
    }
    #hhr-prescription-print-modal .hhr-center-content[role="tabpanel"][hidden] { display:none; }
    #hhr-prescription-print-modal .speed-panel {
      box-sizing:border-box; max-inline-size:46rem; padding:14px 16px; border:1px solid var(--hhr-line-200);
      border-radius:var(--hhr-radius); background:var(--hhr-surface); color:var(--hhr-ink-700);
      font-size:var(--hhr-ficha-text-body, .8125rem); line-height:1.45;
    }
    #hhr-prescription-print-modal .speed-experience {
      padding:10px 0; border-block:1px solid var(--hhr-line-200); font-size:var(--hhr-ficha-text-meta, .75rem);
    }
    #hhr-prescription-print-modal .speed-experience table {
      margin:6px 0; width:100%; border-collapse:collapse; font:inherit; font-variant-numeric:tabular-nums;
    }
    #hhr-prescription-print-modal .speed-experience :is(th,td) {
      padding:4px 3px; text-align:right; border-bottom:1px solid var(--hhr-line-200); font-weight:500;
    }
    #hhr-prescription-print-modal .speed-experience thead th { color:var(--hhr-teal-ink); font-weight:600; }
    #hhr-prescription-print-modal .speed-experience :is(th,td):first-child { text-align:left; }
    #hhr-prescription-print-modal .speed-experience td[colspan] { color:var(--hhr-ink-500); font-size:.95em; }
    #hhr-prescription-print-modal .speed-head {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin:10px 0 8px;
    }
    #hhr-prescription-print-modal .speed-panel h3 {
      font-size:var(--hhr-ficha-text-title, .9375rem); margin:0; color:var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .speed-legend {
      display:flex; align-items:center; gap:10px; font-size:var(--hhr-ficha-text-tag, .6875rem); color:var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .speed-legend-item { display:inline-flex; align-items:center; gap:4px; }
    #hhr-prescription-print-modal .speed-legend-item i { width:8px; height:8px; border-radius:2px; display:block; }
    #hhr-prescription-print-modal .speed-legend-item i[data-level="fast"] { background:var(--hhr-green-600); }
    #hhr-prescription-print-modal .speed-legend-item i[data-level="slow"] { background:var(--hhr-amber-600); }
    #hhr-prescription-print-modal .speed-legend-item i[data-level="very-slow"] { background:var(--hhr-red-600); }
    #hhr-prescription-print-modal .speed-panel p { margin:0 0 8px; }
    #hhr-prescription-print-modal .speed-panel small {
      display:block; margin-block-start:10px; font-size:var(--hhr-ficha-text-meta, .75rem); color:var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .speed-chart {
      padding:10px 10px 6px; border:1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      border-radius:var(--hhr-radius-sm); background:var(--hhr-ficha-rail, #f7f9f8);
    }
    #hhr-prescription-print-modal .speed-chart svg { display:block; inline-size:100%; block-size:auto; }
    #hhr-prescription-print-modal .speed-bar[data-level="fast"] { fill:var(--hhr-green-600); }
    #hhr-prescription-print-modal .speed-bar[data-level="slow"] { fill:var(--hhr-amber-600); }
    #hhr-prescription-print-modal .speed-bar[data-level="very-slow"] { fill:var(--hhr-red-600); }
    #hhr-prescription-print-modal .speed-bar[data-level="none"] { fill:var(--hhr-ficha-button-line, #c4d8d1); }
    #hhr-prescription-print-modal .speed-limit { stroke:var(--hhr-line-200); stroke-dasharray:2 2; }
    #hhr-prescription-print-modal .speed-axis {
      display:flex; justify-content:space-between; margin-block:5px 10px;
      font-size:var(--hhr-ficha-text-tag, .6875rem); color:var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .speed-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
    #hhr-prescription-print-modal :is(.speed-own,.speed-copied):empty,
    #hhr-prescription-print-modal :is(.speed-copy,.speed-copy-profile)[hidden] { display:none; }
    #hhr-prescription-print-modal .speed-panel .speed-copied { margin-block:6px 0; color:var(--hhr-teal-ink); font-weight:600; }
    #hhr-prescription-print-modal .hhr-settings-release-bar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
      max-width: 740px; margin: 0 0 14px; padding: 10px 16px; border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      border-radius: 10px; background: var(--hhr-ficha-rail, #f7f9f8);
    }
    #hhr-prescription-print-modal .hhr-settings-release-bar[data-state="available"] {
      border-color: color-mix(in srgb, var(--hhr-amber-600) 45%, transparent); border-left: 3px solid var(--hhr-amber-600);
      background: var(--hhr-ficha-attention-band, #fbeedd);
    }
    #hhr-prescription-print-modal .hhr-settings-release-bar[data-state="available"] .hhr-settings-download {
      border-color: var(--hhr-teal-500); background: var(--hhr-teal-500); color: var(--hhr-surface);
    }
    #hhr-prescription-print-modal .hhr-settings-release-bar[data-state="available"] .hhr-settings-download:hover {
      border-color: var(--hhr-teal-700); background: var(--hhr-teal-700); color: var(--hhr-surface);
    }
    #hhr-prescription-print-modal .hhr-settings-download {
      display: inline-flex; align-items: center; min-height: 28px; text-decoration: none; flex: none;
    }
    #hhr-prescription-print-modal .hhr-settings-release {
      flex: 1 1 240px; margin: 0; box-sizing: border-box;
      font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.45; color: var(--hhr-ink-700);
    }
    #hhr-prescription-print-modal .hhr-settings-release:empty { display: none; }
    #hhr-prescription-print-modal .hhr-settings-release[data-state="available"] { color: var(--hhr-ink-900); }
    #hhr-prescription-print-modal .hhr-settings-release a { color: var(--hhr-teal-ink); font-weight: 600; }
    #hhr-prescription-print-modal .hhr-settings-release a:focus-visible {
      outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 2px; border-radius: 2px;
    }
    #hhr-prescription-print-modal .hhr-settings-list.hhr-settings-grid {
      display: grid; grid-template-columns: 1fr; gap: 18px;
      max-width: 740px; font-size: var(--hhr-ficha-text-body, .8125rem); color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-settings-card {
      padding: 0; border: 0; border-radius: 0; background: transparent; overflow: visible;
    }
    #hhr-prescription-print-modal .hhr-settings-card-wide { grid-column: 1 / -1; }
    #hhr-prescription-print-modal .hhr-settings-card-title {
      margin: 0 0 7px 2px; padding: 0; border: 0; background: transparent;
      font-size: var(--hhr-ficha-text-body, .8125rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      letter-spacing: 0; text-transform: none; color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-settings-group {
      border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: 10px;
      background: var(--hhr-surface); overflow: hidden;
    }
    #hhr-prescription-print-modal .hhr-setting-row {
      display: grid; grid-template-columns: minmax(0,1fr) auto; column-gap: 14px; align-items: center;
      min-height: 46px; padding: 10px 16px; box-sizing: border-box;
      border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); line-height: 1.35;
    }
    #hhr-prescription-print-modal .hhr-settings-group > .hhr-setting-row:last-of-type { border-bottom: 0; }
    #hhr-prescription-print-modal .hhr-setting-row label {
      color: var(--hhr-ink-900); font-weight: var(--hhr-ficha-weight-strong, 600); cursor: pointer;
    }
    #hhr-prescription-print-modal .hhr-setting-copy { display: grid; gap: 2px; min-width: 0; }
    #hhr-prescription-print-modal .hhr-setting-hint {
      display: block; font-size: var(--hhr-ficha-text-meta, .75rem); color: var(--hhr-ink-500); line-height: 1.35;
    }
    #hhr-prescription-print-modal .hhr-setting-row select {
      appearance: none; -webkit-appearance: none; width: auto; min-width: 11rem; max-width: min(21rem, 52cqw);
      height: 30px; padding: 0 26px 0 10px; border-color: var(--hhr-ficha-button-line, #c4d8d1);
      border-radius: var(--hhr-radius); background-color: var(--hhr-surface);
      background-image: linear-gradient(45deg, transparent 50%, var(--hhr-ink-700) 50%),
        linear-gradient(135deg, var(--hhr-ink-700) 50%, transparent 50%);
      background-position: calc(100% - 14px) 50%, calc(100% - 10px) 50%;
      background-size: 4px 4px, 4px 4px; background-repeat: no-repeat;
      color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem);
    }
    #hhr-prescription-print-modal .hhr-setting-row select:focus-visible {
      outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
    }
    #hhr-prescription-print-modal .hhr-setting-inline {
      display: inline-flex; align-items: center; gap: .5rem; flex-wrap: wrap; justify-content: flex-end;
    }
    #hhr-prescription-print-modal .hhr-setting-inline select { min-width: 9rem; }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch {
      appearance: none; -webkit-appearance: none; position: relative; flex: none;
      width: 38px; height: 22px; margin: 0; border: 1px solid var(--hhr-ink-500);
      border-radius: var(--hhr-ficha-radius-pill, 999px);
      background: var(--hhr-ink-500); cursor: pointer; transition-property: background-color, border-color;
      transition-duration: var(--hhr-motion-fast, 120ms); transition-timing-function: var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:hover:not(:disabled) {
      border-color: var(--hhr-ink-700); background: var(--hhr-ink-700);
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
      border-radius: 50%; background: var(--hhr-surface);
      box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      transition: transform var(--hhr-motion-fast, 120ms) var(--hhr-motion-ease, cubic-bezier(.2, 0, 0, 1));
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:checked {
      border-color: var(--hhr-teal-700); background: var(--hhr-teal-700);
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:checked:hover:not(:disabled) {
      border-color: var(--hhr-ficha-action-fill-hover, #1f4d48); background: var(--hhr-ficha-action-fill-hover, #1f4d48);
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:checked::after { transform: translateX(16px); }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:focus-visible {
      outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 2px;
    }
    #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch:disabled { opacity: .52; cursor: not-allowed; }
    #hhr-prescription-print-modal .hhr-setting-status:empty { display: none; }
    #hhr-prescription-print-modal .hhr-setting-status:not(:empty) {
      display: block; padding: 0 16px 8px; font-size: var(--hhr-ficha-text-meta, .75rem); color: var(--hhr-teal-ink); line-height: 1.35;
    }
    #hhr-prescription-print-modal .hhr-shortcuts-ref {
      margin-top: 0; padding: 12px 16px; border-top: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
    }
    #hhr-prescription-print-modal .hhr-shortcuts-title {
      display: block; margin-bottom: 6px; font-size: var(--hhr-ficha-text-tag, .6875rem);
      font-weight: var(--hhr-ficha-weight-strong, 600); color: var(--hhr-ink-500);
    }
    #hhr-prescription-print-modal .hhr-shortcuts-list {
      margin: 0; display: grid; gap: 5px; font-size: var(--hhr-ficha-text-meta, .75rem); color: var(--hhr-ink-700);
    }
    #hhr-prescription-print-modal .hhr-shortcuts-list > div {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    #hhr-prescription-print-modal .hhr-shortcuts-list dt { font-weight: 400; white-space: nowrap; }
    #hhr-prescription-print-modal .hhr-shortcuts-list dd { margin: 0; color: var(--hhr-ink-500); text-align: end; }
    #hhr-prescription-print-modal .hhr-shortcuts-list kbd {
      display: inline-block; padding: 1px 6px; border: 1px solid var(--hhr-ficha-line, #dce5e2);
      border-radius: var(--hhr-ficha-radius-small, 4px); background: var(--hhr-ficha-rail, #f7f9f8); color: var(--hhr-ink-900);
      font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-tag, .6875rem)/1.3 var(--hhr-font);
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links {
      grid-column: 1 / -1; margin: 0; padding: 12px 16px;
      border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: 10px; background: var(--hhr-surface);
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links p {
      flex: 1 0 100%; margin: 0 0 4px; padding-bottom: 6px; border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      font-size: var(--hhr-ficha-text-body, .8125rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      letter-spacing: 0; text-transform: none; color: var(--hhr-ink-900);
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links a {
      display: inline-flex; align-items: center; gap: 7px; min-height: 30px; padding: 0 12px;
      border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: var(--hhr-radius);
      background: var(--hhr-ficha-rail, #f7f9f8); color: var(--hhr-ink-900);
      font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600); text-decoration: none;
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links a:hover {
      background: var(--hhr-teal-050); border-color: var(--hhr-ficha-button-line-hover, #9dbfb5); color: var(--hhr-teal-ink);
    }
    #hhr-prescription-print-modal .hhr-settings-grid .hhr-favorite-links a:focus-visible {
      outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
    }
    @container hhr-center (max-width: 640px) {
      #hhr-prescription-print-modal .hhr-settings-list.hhr-settings-grid { grid-template-columns: 1fr; }
      #hhr-prescription-print-modal .hhr-setting-row select { min-width: 9rem; max-width: 48cqw; }
    }
    @media (prefers-reduced-motion: reduce) {
      #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch,
      #hhr-prescription-print-modal .hhr-setting-row input.hhr-switch::after { transition: none; }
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
      display:grid; justify-items:end; text-align:end; max-width:min(26cqw,280px);
      color:var(--hhr-ink-500); font-size:var(--hhr-ficha-text-meta, .75rem); line-height:1.25;
    }
    #hhr-prescription-print-modal .hhr-request-source {
      color:var(--hhr-teal-ink); font-weight:600; overflow-wrap:anywhere;
    }
    #hhr-prescription-print-modal .hhr-request-details[data-has-items] { margin-inline-end:8px; }
    #hhr-prescription-print-modal .hhr-request-actions button { white-space:nowrap; }
    @container hhr-center (max-width: 760px) {
      #hhr-prescription-print-modal .hhr-center-nav {
        display: flex; flex-direction: row; padding: 4px 6px; border-right: 0; border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      }
      #hhr-prescription-print-modal .hhr-center-nav-button {
        flex: 1; justify-content: center; min-height: 36px; border-radius: var(--hhr-radius); padding: 4px 6px; gap: 5px;
        font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-center-nav-session { margin-top: 0; border-top: 0; }
      #hhr-prescription-print-modal .hhr-center-toolbar { min-height: auto; flex-wrap: wrap; padding: 10px 12px; gap: 10px; }
      #hhr-prescription-print-modal .hhr-center-heading { flex-basis: 100%; }
      #hhr-prescription-print-modal .hhr-center-toolbar .hhr-rx-tabs { flex: 1 1 auto; min-width: 0; margin-left: 0; }
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-rx-module-tabs .hhr-rx-tab,
      #hhr-prescription-print-modal .hhr-recipes-toolbar .hhr-rx-scope-tabs .hhr-rx-tab { flex: 1; }
      #hhr-prescription-print-modal .hhr-center-toolbar-actions { width: 100%; justify-content: space-between; }
      #hhr-prescription-print-modal .hhr-center-content { padding: 12px; }
      #hhr-prescription-print-modal .hhr-center-patientbar { display: grid; grid-template-columns: auto minmax(0,1fr) auto; padding: 8px 12px; gap: 6px 8px; }
      #hhr-prescription-print-modal .hhr-patientbar-tag { grid-column: 1; grid-row: 1; justify-self: start; }
      #hhr-prescription-print-modal .hhr-patientbar-name { grid-column: 2; grid-row: 1; }
      #hhr-prescription-print-modal .hhr-patientbar-meta { grid-column: 2; grid-row: 2; }
      #hhr-prescription-print-modal .hhr-patientbar-route { grid-column: 1 / -1; }
      #hhr-prescription-print-modal .hhr-rx-format-bar { gap: 6px 8px; }
      #hhr-prescription-print-modal .hhr-labreq-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
      #hhr-prescription-print-modal:is([data-active-module="lab"],[data-active-module="imaging"]) .hhr-center-heading { flex-basis: auto; }
      #hhr-prescription-print-modal .hhr-connection-grid { grid-template-columns: 1fr; }
    }
    /* The shell and main retain their event/DOM scopes. Their children share the layout grid
       so every module's own toolbar sits between the sidebar brand and the window controls. */
    #hhr-prescription-print-modal .hhr-center-layout {
      flex: 1; min-height: 0; display: grid; grid-template-columns: 34px 126px minmax(0,1fr) minmax(44px, auto);
      grid-template-rows: [toolbar] auto [patient] auto [navigation] auto [format] auto [content] minmax(0,1fr) [footer] auto;
    }
    #hhr-prescription-print-modal .hhr-center-layout :is(.hhr-center-shell,.hhr-center-main) { display: contents; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-nav { grid-area: patient / 1 / -1 / 3; min-height: 0; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-patientbar { grid-area: patient / 3 / navigation / -1; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > * { grid-area: content / 3 / footer / -1; min-width: 0; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar {
      grid-area: toolbar / 3 / patient / 4; align-self: center; min-height: 48px; margin: 0; padding: 6px 12px 6px 20px;
      border: 0; column-gap: 10px; row-gap: 4px;
    }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar + .hhr-center-content {
      border-top: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
    }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-toolbar .hhr-center-heading { flex-basis: auto; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-settings-tabs {
      grid-row: format / content;
    }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-rx-footer { grid-row: footer / -1; }
    #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-document-preview { grid-row: format / -1; position: relative; }
    #hhr-prescription-print-modal .hhr-center-header .hhr-route-change-state {
      grid-area: 1 / 3 / 2 / 4; align-self: center; justify-self: start;
      border-inline-start: 2px solid currentColor; padding-inline: 8px;
    }
    #hhr-prescription-print-modal[data-route-stale="true"] .hhr-center-layout .hhr-center-toolbar { visibility: hidden; }
    @container hhr-center (max-width: 760px) {
      #hhr-prescription-print-modal .hhr-center-layout { grid-template-columns: 34px auto minmax(0,1fr) minmax(44px, auto); }
      #hhr-prescription-print-modal .hhr-center-header { background: var(--hhr-surface); border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); }
      #hhr-prescription-print-modal .hhr-center-brand { grid-column: 1; padding: 0; justify-content: flex-end; }
      #hhr-prescription-print-modal .hhr-center-brand-name { display: none; }
      #hhr-prescription-print-modal .hhr-center-header > img { grid-column: 1; justify-self: end; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar {
        grid-column: 2 / 4; padding: 5px 8px;
      }
      #hhr-prescription-print-modal .hhr-center-header .hhr-route-change-state { grid-column: 2 / 4; }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-patientbar { grid-area: patient / 1 / navigation / -1; }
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
      #hhr-prescription-print-modal .hhr-center-brand { margin-top: 12px; }
      #hhr-prescription-print-modal .hhr-center-header > img { margin-top: 12px; }
      #hhr-prescription-print-modal .hhr-center-window-actions { padding-top: 8px; }
      #hhr-prescription-print-modal .hhr-center-nav-button {
        flex-direction: column; gap: 2px; min-height: 44px; padding: 4px 2px; font-size: var(--hhr-ficha-text-tag, .6875rem);
      }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-main > .hhr-center-toolbar {
        grid-column: 1 / -1; align-self: start; display: flex; flex-wrap: wrap; padding: 0 10px 5px;
      }
      #hhr-prescription-print-modal .hhr-center-layout .hhr-center-toolbar .hhr-center-heading {
        flex: 0 0 calc(100% - 112px); display: flex; align-items: center; margin: 0 80px 0 30px;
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
    style.disabled = false;
    if (style.textContent !== css) style.textContent = css;
  };
  globalThis.HhrCenterWorkspaceStyles = Object.freeze({ css, ensure });
})();
