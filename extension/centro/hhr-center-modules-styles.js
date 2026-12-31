/**
 * hhr-center-modules-styles.js
 *
 * Hoja modular para las superficies de Resultados de Laboratorio, Conexiones e Imágenes
 * dentro de Centro HHR. Se concatena en el mismo punto de cascada dentro de
 * `centro/hhr-center-styles.js` para mantener cada archivo bajo el techo de 800 líneas.
 */
(function (root) {
  'use strict';
  if (root.HhrCenterModulesStyles) return;

  const css = `
      #hhr-prescription-print-modal .hhr-lab-patient {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin: 10px 0; padding: 9px 12px;
        border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius); background: var(--hhr-ficha-rail, #f7f9f8);
        color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-lab-patient-identity { display: contents; }
      #hhr-prescription-print-modal .hhr-lab-patient strong {
        color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-status { margin-left: auto; color: var(--hhr-teal-ink); font-weight: var(--hhr-ficha-weight-strong, 600); }
      #hhr-prescription-print-modal .hhr-lab-exam-list {
        display: block; border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius); background: var(--hhr-surface); overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-lab-exam-row {
        display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: 10px; align-items: center; padding: 8px 11px;
        border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); background: var(--hhr-surface);
      }
      #hhr-prescription-print-modal .hhr-lab-exam-row:last-child { border-bottom: 0; }
      #hhr-prescription-print-modal .hhr-lab-exam-row:hover { background: var(--hhr-ficha-rail, #f7f9f8); }
      #hhr-prescription-print-modal .hhr-lab-exam-row.is-checked {
        background: var(--hhr-teal-050); box-shadow: inset 3px 0 0 var(--hhr-teal-500);
      }
      #hhr-prescription-print-modal .hhr-lab-exam-row input { width: 16px; height: 16px; accent-color: var(--hhr-teal-500); }
      #hhr-prescription-print-modal .hhr-lab-exam-title {
        color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-exam-names {
        margin-top: 2px; color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-tag, .6875rem); line-height: 1.4;
      }
      #hhr-prescription-print-modal .hhr-lab-selection {
        color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-tag, .6875rem); white-space: nowrap;
      }
      #hhr-prescription-print-modal .hhr-lab-results {
        margin-top: 12px; border-top: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); padding-top: 12px;
      }
      #hhr-prescription-print-modal .hhr-lab-summary {
        display: flex; flex-wrap: wrap; align-items: center; gap: 7px 8px; margin-bottom: 10px;
      }
      #hhr-prescription-print-modal .hhr-lab-stat {
        padding: 4px 9px; border-radius: var(--hhr-ficha-radius-pill, 999px); background: var(--hhr-ficha-band, #f2f6f4);
        color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-stat.is-alert {
        background: color-mix(in srgb, var(--hhr-red-600) 9%, var(--hhr-surface)); color: var(--hhr-red-ink);
      }
      #hhr-prescription-print-modal .hhr-lab-copy-group {
        margin-left: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
      }
      #hhr-prescription-print-modal .hhr-lab-mode-switch {
        display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        border-radius: var(--hhr-ficha-radius-pill, 999px); background: var(--hhr-ficha-band, #f2f6f4);
      }
      #hhr-prescription-print-modal .hhr-lab-mode-btn {
        min-height: 24px; padding: 0 10px; border: 0; border-radius: var(--hhr-ficha-radius-pill, 999px);
        background: transparent; color: var(--hhr-ink-700);
        font: 400 var(--hhr-ficha-text-meta, .75rem)/1 var(--hhr-font); cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-lab-mode-btn[aria-pressed="true"] {
        background: var(--hhr-surface); color: var(--hhr-ink-900); font-weight: var(--hhr-ficha-weight-strong, 600);
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #hhr-prescription-print-modal .hhr-lab-mode-btn:focus-visible,
      #hhr-prescription-print-modal .hhr-lab-filter-toggle:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
      }
      #hhr-prescription-print-modal .hhr-lab-filter-bar {
        display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px;
      }
      #hhr-prescription-print-modal .hhr-lab-filter-toggle {
        min-height: 28px; padding: 0 10px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1);
        border-radius: var(--hhr-radius-sm); background: var(--hhr-surface); color: var(--hhr-ink-700);
        font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-meta, .75rem)/1 var(--hhr-font); cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-lab-filter-toggle:hover:not(:disabled) {
        border-color: var(--hhr-ficha-button-line-hover, #9dbfb5); background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-lab-filter-toggle[aria-pressed="true"] {
        border-color: var(--hhr-red-600); background: color-mix(in srgb, var(--hhr-red-600) 8%, var(--hhr-surface));
        color: var(--hhr-red-ink);
      }
      #hhr-prescription-print-modal .hhr-lab-filter-toggle[aria-pressed="true"]:hover:not(:disabled) {
        border-color: var(--hhr-red-600); background: color-mix(in srgb, var(--hhr-red-600) 14%, var(--hhr-surface));
        color: var(--hhr-red-ink);
      }
      #hhr-prescription-print-modal .hhr-lab-filter-toggle:disabled { opacity: .5; cursor: not-allowed; }
      #hhr-prescription-print-modal .hhr-lab-comparison-search {
        width: min(220px, 100%); height: 28px; font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-lab-comparison-search:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
      }
      #hhr-prescription-print-modal .hhr-lab-tabs {
        display: flex; gap: 2px; margin: 0 0 10px; border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      }
      #hhr-prescription-print-modal .hhr-lab-tab {
        padding: 7px 11px; border: 0; border-bottom: 2px solid transparent; background: transparent;
        color: var(--hhr-ink-700); cursor: pointer; font: inherit;
        font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-tab:hover { color: var(--hhr-teal-ink); }
      #hhr-prescription-print-modal .hhr-lab-tab:focus-visible { outline: none; box-shadow: var(--hhr-focus-ring); }
      #hhr-prescription-print-modal .hhr-lab-tab[aria-selected="true"] {
        border-bottom-color: var(--hhr-teal-500); color: var(--hhr-teal-ink); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-comparison-wrap {
        overflow: auto; max-height: 410px; border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius);
      }
      #hhr-prescription-print-modal .hhr-lab-comparison {
        table-layout: auto; min-width: 760px; font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal .hhr-lab-comparison th:first-child,
      #hhr-prescription-print-modal .hhr-lab-comparison td:first-child {
        position: sticky; left: 0; z-index: 2; min-width: 170px; background: var(--hhr-surface);
      }
      #hhr-prescription-print-modal .hhr-lab-comparison th:first-child { z-index: 3; background: var(--hhr-ficha-band, #f2f6f4); }
      #hhr-prescription-print-modal .hhr-lab-value { min-width: 112px; white-space: nowrap; font-variant-numeric: tabular-nums; }
      #hhr-prescription-print-modal .hhr-lab-value.is-alert {
        background: color-mix(in srgb, var(--hhr-red-600) 8%, var(--hhr-surface));
        color: var(--hhr-red-ink); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-ref {
        display: block; margin-top: 2px; color: var(--hhr-ink-500);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-lab-delta {
        display: inline-block; margin-left: 5px; padding: 1px 5px; border-radius: var(--hhr-ficha-radius-pill, 999px);
        font-size: 0.85em; font-weight: var(--hhr-ficha-weight-strong, 600); line-height: 1.2; vertical-align: baseline;
        font-variant-numeric: tabular-nums;
        background: color-mix(in srgb, currentColor 10%, transparent); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-lab-delta.is-up { color: var(--hhr-red-ink); }
      #hhr-prescription-print-modal .hhr-lab-value.is-alert .hhr-lab-delta.is-up {
        background: var(--hhr-surface); border: 1px solid color-mix(in srgb, var(--hhr-red-600) 28%, transparent);
      }
      #hhr-prescription-print-modal .hhr-lab-trend-head {
        display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      }
      #hhr-prescription-print-modal .hhr-lab-trend-shift {
        font-size: 0.85em; font-weight: var(--hhr-ficha-weight-strong, 600); color: var(--hhr-teal-ink);
        white-space: nowrap; font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal .hhr-lab-trend-shift.is-up { color: var(--hhr-red-ink); }
      #hhr-prescription-print-modal .hhr-lab-trends { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,330px),1fr)); gap: 10px; }
      #hhr-prescription-print-modal .hhr-lab-trend-card {
        min-width: 0; overflow-wrap: anywhere; container-type: inline-size;
        padding: 10px; border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius); background: var(--hhr-surface);
      }
      #hhr-prescription-print-modal .hhr-lab-trend-card strong {
        color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-lab-trend-figure {
        display: grid; grid-template-columns: auto minmax(0,1fr); column-gap: 5px; max-width: 480px; margin: 6px auto 0;
      }
      #hhr-prescription-print-modal .hhr-lab-trend-axis {
        display: grid; text-align: end; color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-tag, .6875rem);
        font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      #hhr-prescription-print-modal .hhr-lab-trend-axis span {
        grid-area: 1/1; align-self: start; position: relative; transform: translateY(-50%);
      }
      #hhr-prescription-print-modal .hhr-lab-trend-guide { stroke: var(--hhr-line-200); vector-effect: non-scaling-stroke; }
      #hhr-prescription-print-modal .hhr-lab-trend-card svg { display: block; width: 100%; height: auto; overflow: visible; }
      #hhr-prescription-print-modal .hhr-lab-trend-card svg text {
        pointer-events: none; font-size: var(--hhr-ficha-text-body, .8125rem); font-variant-numeric: tabular-nums;
        font-weight: var(--hhr-ficha-weight-strong,600); paint-order: stroke; stroke: var(--hhr-surface); stroke-width: 3;
      }
      @container (max-width: 365px) {
        #hhr-prescription-print-modal .hhr-lab-trend-card svg text { font-size: 1rem; }
      }
      #hhr-prescription-print-modal .hhr-lab-trend-labels time:only-child { margin-inline: auto; }
      #hhr-prescription-print-modal .hhr-lab-trend-labels {
        grid-column: 2; padding: 6px 5.714% 0;
        display: flex; justify-content: space-between; gap: 4px; color: var(--hhr-ink-500);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-variant-numeric: tabular-nums;
      }
      #hhr-prescription-print-modal .hhr-lab-report {
        margin-bottom: 8px; border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius); overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-lab-report summary {
        padding: 9px 11px; background: var(--hhr-ficha-rail, #f7f9f8); color: var(--hhr-ink-900); cursor: pointer;
        font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-lab-report table { margin: 0; font-variant-numeric: tabular-nums; }
      #hhr-prescription-print-modal .hhr-connection-capabilities {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px;
        max-width: 740px; margin-bottom: 14px; padding: 14px 16px; border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        border-radius: 10px; background: var(--hhr-ficha-rail, #f7f9f8);
      }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-ready {
        border-color: color-mix(in srgb, var(--hhr-green-600) 28%, transparent);
        background: var(--hhr-ficha-complete-band, #e8f3ee);
      }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-degraded {
        border-color: color-mix(in srgb, var(--hhr-amber-600) 35%, transparent);
        background: var(--hhr-ficha-attention-band, #fbeedd);
      }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-offline {
        border-color: color-mix(in srgb, var(--hhr-red-600) 30%, transparent);
        background: color-mix(in srgb, var(--hhr-red-600) 6%, var(--hhr-surface));
      }
      #hhr-prescription-print-modal .hhr-connection-hero-copy { min-width: 0; flex: 1 1 240px; }
      #hhr-prescription-print-modal .hhr-connection-capabilities strong {
        display: inline-flex; align-items: center; gap: 7px;
        font-size: var(--hhr-ficha-text-body, .8125rem); color: var(--hhr-ink-900);
      }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-ready strong::before,
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-degraded strong::before,
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-offline strong::before {
        content: ''; width: 8px; height: 8px; border-radius: 50%; flex: none;
      }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-ready strong::before { background: var(--hhr-green-600); }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-degraded strong::before { background: var(--hhr-amber-600); }
      #hhr-prescription-print-modal .hhr-connection-capabilities.is-offline strong::before { background: var(--hhr-red-600); }
      #hhr-prescription-print-modal .hhr-connection-capabilities p {
        margin: 3px 0 0; font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.45; color: var(--hhr-ink-700);
      }
      #hhr-prescription-print-modal .hhr-connection-hero-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      #hhr-prescription-print-modal .hhr-connection-details {
        max-width: 740px; border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: 10px;
        background: var(--hhr-surface); overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-connection-details-summary {
        display: flex; align-items: center; justify-content: space-between; padding: 10px 16px;
        background: var(--hhr-ficha-rail, #f7f9f8); color: var(--hhr-ink-700); cursor: pointer;
        font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600);
        list-style: none;
      }
      #hhr-prescription-print-modal .hhr-connection-details-summary::-webkit-details-marker { display: none; }
      #hhr-prescription-print-modal .hhr-connection-details-summary::after {
        content: '▸'; color: var(--hhr-ink-500); font-size: .75rem;
      }
      #hhr-prescription-print-modal .hhr-connection-details[open] > .hhr-connection-details-summary {
        border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-connection-details[open] > .hhr-connection-details-summary::after { content: '▾'; }
      #hhr-prescription-print-modal .hhr-connection-details-summary:hover { background: var(--hhr-teal-050); color: var(--hhr-teal-ink); }
      #hhr-prescription-print-modal .hhr-connection-details-summary:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: -2px;
      }
      #hhr-prescription-print-modal .hhr-connection-grid {
        display: grid; grid-template-columns: 1fr; gap: 0; padding: 0;
      }
      #hhr-prescription-print-modal .hhr-connection-card {
        display: grid; grid-template-columns: minmax(175px, 215px) minmax(0, 1fr) auto;
        align-items: center; gap: 6px 14px; border: 0; border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        border-radius: 0; background: var(--hhr-surface); padding: 11px 16px;
      }
      #hhr-prescription-print-modal .hhr-connection-card:last-child { border-bottom: 0; }
      #hhr-prescription-print-modal .hhr-connection-card-header { display: flex; align-items: center; gap: 10px; margin-bottom: 0; min-width: 0; }
      #hhr-prescription-print-modal .hhr-connection-icon {
        width: 34px; height: 34px; border-radius: var(--hhr-radius); display: grid; place-items: center; flex: none;
        background: var(--hhr-ficha-band, #f2f6f4); color: var(--hhr-ink-700);
        font-weight: var(--hhr-ficha-weight-strong, 600); font-size: var(--hhr-ficha-text-tag, .6875rem);
      }
      #hhr-prescription-print-modal .hhr-connection-icon svg {
        width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.85;
        stroke-linecap: round; stroke-linejoin: round;
      }
      #hhr-prescription-print-modal .hhr-connection-card.is-ready .hhr-connection-icon {
        background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-connection-card.is-stale .hhr-connection-icon {
        background: var(--hhr-ficha-attention-band, #fbeedd); color: var(--hhr-amber-ink);
      }
      #hhr-prescription-print-modal .hhr-connection-card h3 {
        margin: 0; color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-connection-status {
        display: flex; align-items: center; gap: 6px; margin-top: 3px; color: var(--hhr-ink-500);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-connection-status::before {
        content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--hhr-ficha-disabled, #98a39f);
      }
      #hhr-prescription-print-modal .hhr-connection-card.is-ready .hhr-connection-status { color: var(--hhr-green-ink); }
      #hhr-prescription-print-modal .hhr-connection-card.is-ready .hhr-connection-status::before { background: var(--hhr-green-600); }
      #hhr-prescription-print-modal .hhr-connection-card.is-stale .hhr-connection-status { color: var(--hhr-amber-ink); }
      #hhr-prescription-print-modal .hhr-connection-card.is-stale .hhr-connection-status::before { background: var(--hhr-amber-600); }
      #hhr-prescription-print-modal .hhr-connection-user {
        min-height: 0; min-width: 0; color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-connection-detail {
        display: block; margin-top: 2px; color: var(--hhr-ink-500);
        font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: 400; line-height: 1.4;
      }
      #hhr-prescription-print-modal .hhr-connection-actions {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 7px; margin-top: 0;
      }
      @container hhr-center (max-width: 640px) {
        #hhr-prescription-print-modal .hhr-connection-card { grid-template-columns: 1fr; gap: 8px; }
        #hhr-prescription-print-modal .hhr-connection-actions { justify-content: flex-start; }
      }
      #hhr-prescription-print-modal .hhr-connection-actions:empty { display: none; }
      #hhr-prescription-print-modal .hhr-connection-forget-confirm {
        display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px;
        font-size: var(--hhr-ficha-text-meta, .75rem); color: var(--hhr-ink-700);
      }
      #hhr-prescription-print-modal .hhr-connection-forget-proceed {
        border-color: color-mix(in srgb, var(--hhr-red-600) 45%, transparent); color: var(--hhr-red-ink);
      }
      #hhr-prescription-print-modal .hhr-connection-forget-proceed:hover {
        background: color-mix(in srgb, var(--hhr-red-600) 8%, var(--hhr-surface));
      }
      #hhr-prescription-print-modal a.hhr-connection-open {
        display: inline-flex; align-items: center; gap: 4px; text-decoration: none;
      }
      #hhr-prescription-print-modal a.hhr-connection-open[hidden] { display: none; }
      #hhr-prescription-print-modal .hhr-connection-tools {
        display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
        padding: 10px 16px; border-top: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        background: var(--hhr-ficha-rail, #f7f9f8);
      }
      #hhr-prescription-print-modal .hhr-connection-privacy {
        margin: 10px 0 0; color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.45;
      }
      #hhr-prescription-print-modal .hhr-connection-feedback {
        min-height: 18px; margin-top: 10px; color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-connection-feedback.is-error { color: var(--hhr-red-ink); }
      #hhr-prescription-print-modal .hhr-imaging-reports-card {
        max-width: 560px; margin: 20px 0 0; padding: 18px 20px; border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        border-radius: 12px; background: var(--hhr-surface); display: grid; gap: 16px;
      }
      #hhr-prescription-print-modal .hhr-imaging-reports-head { display: flex; align-items: flex-start; gap: 12px; }
      #hhr-prescription-print-modal .hhr-imaging-reports-icon {
        width: 36px; height: 36px; border-radius: var(--hhr-radius); flex: none; display: grid; place-items: center;
        background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-imaging-reports-icon svg {
        width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.85;
        stroke-linecap: round; stroke-linejoin: round;
      }
      #hhr-prescription-print-modal .hhr-imaging-reports-head strong {
        display: block; color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-imaging-reports-head p {
        margin: 3px 0 0; color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.45;
      }
      #hhr-prescription-print-modal .hhr-imaging-reports-row {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px;
        padding-top: 12px; border-top: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      }
      #hhr-prescription-print-modal .hhr-imaging-reports { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-top: 0; }
      #hhr-prescription-print-modal .hhr-imaging-reports a {
        display: inline-flex; align-items: center; gap: 5px; box-sizing: border-box; text-decoration: none;
      }
      #hhr-prescription-print-modal .hhr-center-content.hhr-imaging-content { display: flex; flex-direction: column; }
      #hhr-prescription-print-modal .hhr-center-content.hhr-imaging-content > :not(.hhr-imaging-stage) { flex: none; }
      #hhr-prescription-print-modal .hhr-imaging-feedback:empty { display: none; }
      #hhr-prescription-print-modal .hhr-imaging-patient-summary {
        display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 28px;
      }
      #hhr-prescription-print-modal .hhr-imaging-patient-identity { min-width: 0; display: flex; align-items: baseline; gap: 6px; }
      #hhr-prescription-print-modal .hhr-imaging-patient-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
      #hhr-prescription-print-modal .hhr-imaging-patient-id { color: var(--hhr-ink-700); white-space: nowrap; }
      #hhr-prescription-print-modal .hhr-center-main[data-imaging-summary] .hhr-request-details :is(.hhr-request-id,.hhr-request-source) {
        display: none;
      }
      #hhr-prescription-print-modal .hhr-center-main[data-imaging-summary] .hhr-request-details:not([data-has-route]) {
        display: none;
      }
      #hhr-prescription-print-modal .hhr-imaging-edit { flex: none; margin-left: auto; }
      #hhr-prescription-print-modal .hhr-imaging-controls {
        position: sticky; top: 0; z-index: 4; display: grid; align-items: center; gap: 4px 6px;
        grid-template-columns: auto minmax(0,1fr) auto; padding: 3px 0 4px;
        border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); background: var(--hhr-surface);
      }
      #hhr-prescription-print-modal .hhr-imaging-document-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
      #hhr-prescription-print-modal .hhr-imaging-fit {
        display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        border-radius: var(--hhr-ficha-radius-pill, 999px); background: var(--hhr-ficha-band, #f2f6f4);
      }
      #hhr-prescription-print-modal .hhr-imaging-fit button {
        display: grid; place-items: center; width: 26px; height: 24px; padding: 0; border: 0;
        border-radius: var(--hhr-ficha-radius-pill, 999px); background: transparent; color: var(--hhr-ink-700); cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-imaging-fit svg {
        width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round;
      }
      #hhr-prescription-print-modal .hhr-imaging-fit button[aria-pressed="true"] {
        background: var(--hhr-surface); color: var(--hhr-ink-900);
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #hhr-prescription-print-modal .hhr-imaging-fit button:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: -2px;
      }
      #hhr-prescription-print-modal .hhr-imaging-fit button span { display: none; }
      @container hhr-center (min-width: 950px) {
        #hhr-prescription-print-modal .hhr-imaging-fit button {
          display: inline-flex; align-items: center; gap: 4px; padding-inline: 8px; width: auto;
          font: 400 var(--hhr-ficha-text-meta, .75rem) var(--hhr-font); white-space: nowrap;
        }
        #hhr-prescription-print-modal .hhr-imaging-fit button[aria-pressed="true"] { font-weight: var(--hhr-ficha-weight-strong, 600); }
        #hhr-prescription-print-modal .hhr-imaging-fit button span { display: inline; }
      }
      #hhr-prescription-print-modal .hhr-imaging-tabs { justify-self: start; max-width: 100%; margin: 0; padding: 2px; gap: 2px; }
      #hhr-prescription-print-modal[data-active-module="lab"] .hhr-flow-tabs .hhr-rx-tab,
      #hhr-prescription-print-modal[data-active-module="imaging"] :is(.hhr-flow-tabs,.hhr-imaging-tabs) .hhr-rx-tab {
        flex: 0 0 auto; min-height: 24px; padding: 1px 8px; font-size: var(--hhr-ficha-text-meta, .75rem); white-space: nowrap;
      }
      #hhr-prescription-print-modal .hhr-imaging-controls .hhr-imaging-physician { width: 100%; min-width: 0; box-sizing: border-box; }
      #hhr-prescription-print-modal .hhr-imaging-tools { display: flex; align-items: center; gap: 4px; }
      #hhr-prescription-print-modal .hhr-imaging-tool-group {
        display: inline-flex; align-items: center; gap: 2px; padding: 2px;
        border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: var(--hhr-ficha-radius-pill, 999px);
        background: var(--hhr-ficha-band, #f2f6f4);
      }
      #hhr-prescription-print-modal .hhr-imaging-tool {
        display: inline-flex; align-items: center; justify-content: center; min-height: 24px; padding: 0 9px;
        border: 0; border-radius: var(--hhr-ficha-radius-pill, 999px); background: transparent; color: var(--hhr-ink-700);
        cursor: pointer; font: 400 var(--hhr-ficha-text-meta, .75rem)/1 var(--hhr-font); white-space: nowrap;
      }
      #hhr-prescription-print-modal .hhr-imaging-tool:hover { color: var(--hhr-ink-900); }
      #hhr-prescription-print-modal .hhr-imaging-tool.is-active {
        background: var(--hhr-surface); color: var(--hhr-ink-900); font-weight: var(--hhr-ficha-weight-strong, 600);
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #hhr-prescription-print-modal .hhr-imaging-tool:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
      }
      #hhr-prescription-print-modal .hhr-imaging-undo {
        padding-inline: 8px; border-color: transparent; background: transparent; color: var(--hhr-ink-700);
      }
      #hhr-prescription-print-modal .hhr-imaging-undo:hover:not(:disabled) {
        border-color: var(--hhr-ficha-line-soft, #e1e9e6); background: var(--hhr-ficha-band, #f2f6f4); color: var(--hhr-ink-900);
      }
      #hhr-prescription-print-modal .hhr-imaging-undo:disabled {
        border-color: transparent; background: transparent; color: var(--hhr-ficha-disabled, #98a39f); opacity: .65;
      }
      #hhr-prescription-print-modal[data-active-module="imaging"] .hhr-labreq-manual-fields label { gap: 2px; }
      #hhr-prescription-print-modal[data-active-module="imaging"] .hhr-labreq-manual-fields input { height: 28px; box-sizing: border-box; }
      #hhr-prescription-print-modal .hhr-imaging-stage {
        flex: 1 0 112px; min-height: 112px; min-width: 0; container-type: size; overflow: auto;
        scrollbar-gutter: stable both-edges; padding: 5px 2px; border-radius: var(--hhr-radius-sm);
        background: var(--hhr-ficha-band, #f2f6f4);
      }
      @container hhr-center (max-width: 550px) {
        #hhr-prescription-print-modal .hhr-imaging-controls { grid-template-columns: minmax(0,1fr) auto; }
        #hhr-prescription-print-modal .hhr-imaging-document-tools { grid-column: 1 / -1; justify-content: space-between; }
      }
      @container hhr-center (max-width: 760px) {
        #hhr-prescription-print-modal .hhr-imaging-tools button { width: 28px; padding-inline: 0; }
        #hhr-prescription-print-modal .hhr-imaging-tools button span { display: none; }
        #hhr-prescription-print-modal .hhr-imaging-tool[data-tool="cross"]::after { content: '×'; font-size: var(--hhr-ficha-text-lead, 1rem); line-height: 1; }
        #hhr-prescription-print-modal .hhr-imaging-tool[data-tool="text"]::after { content: 'T'; font-weight: var(--hhr-ficha-weight-strong, 600); }
        #hhr-prescription-print-modal .hhr-imaging-undo::after { content: '↶'; font-size: var(--hhr-ficha-text-lead, 1rem); line-height: 1; }
      }
      #hhr-prescription-print-modal .hhr-imaging-canvas {
        position: relative; width: 100%; aspect-ratio: var(--hhr-sheet-ratio); margin-inline: auto; container-type: inline-size;
        background: var(--hhr-surface); border: 1px solid var(--hhr-line-200);
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%)); overflow: hidden; cursor: crosshair; user-select: none;
      }
      #hhr-prescription-print-modal .hhr-imaging-stage[data-fit="page"] .hhr-imaging-canvas {
        width: min(100%, calc(100cqh * var(--hhr-sheet-ratio)));
      }
      #hhr-prescription-print-modal .hhr-imaging-canvas:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 2px;
      }
      #hhr-prescription-print-modal #hhr-imaging-keyboard-hint { display: none; }
      #hhr-prescription-print-modal .hhr-imaging-canvas:focus-visible #hhr-imaging-keyboard-hint {
        display: block; position: absolute; top: 4px; left: 6px; pointer-events: none;
        color: var(--hhr-teal-ink); font-size: var(--hhr-ficha-text-tag, .6875rem);
      }
      #hhr-prescription-print-modal .hhr-imaging-image {
        position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: contain; pointer-events: none;
      }
      #hhr-prescription-print-modal .hhr-imaging-overlays { position: absolute; inset: 0; }
      #hhr-prescription-print-modal .hhr-imaging-overlay {
        position: absolute; color: #000; font-size: 1.63cqw; line-height: 1; white-space: nowrap; pointer-events: none;
      }
      #hhr-prescription-print-modal .hhr-imaging-overlay.is-bold { font-weight: 600; }
      #hhr-prescription-print-modal .hhr-imaging-overlay.is-small { font-size: 1.4cqw; }
      #hhr-prescription-print-modal .hhr-imaging-mark {
        position: absolute; transform: translate(-50%, -50%); color: #1d4ed8; font-size: 2.29cqw; font-weight: 700; pointer-events: none;
      }
      #hhr-prescription-print-modal .hhr-imaging-mark.is-text { transform: translate(0, -50%); font-size: 1.63cqw; text-transform: uppercase; }
      #hhr-prescription-print-modal .hhr-imaging-keyboard-cursor {
        position: absolute; z-index: 3; width: 18px; height: 18px; transform: translate(-50%, -50%);
        border: 2px solid var(--hhr-teal-600); border-radius: 50%;
        background: color-mix(in srgb, var(--hhr-surface) 72%, transparent);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--hhr-surface) 80%, transparent); pointer-events: none;
      }
      #hhr-prescription-print-modal .hhr-imaging-keyboard-cursor::before,
      #hhr-prescription-print-modal .hhr-imaging-keyboard-cursor::after { content: ''; position: absolute; background: var(--hhr-teal-600); }
      #hhr-prescription-print-modal .hhr-imaging-keyboard-cursor::before { left: 7px; top: -5px; width: 2px; height: 24px; }
      #hhr-prescription-print-modal .hhr-imaging-keyboard-cursor::after { left: -5px; top: 7px; width: 24px; height: 2px; }
      #hhr-prescription-print-modal .hhr-imaging-text-editor {
        position: absolute; transform: translate(0, -50%); z-index: 2; width: 170px; padding: 2px 6px;
        border: 1px solid var(--hhr-teal-500); border-radius: var(--hhr-ficha-radius-small, 4px);
        background: var(--hhr-surface); color: var(--hhr-ink-900);
        font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-tag, .6875rem)/1.3 var(--hhr-font);
        text-transform: uppercase; outline: none; box-shadow: var(--hhr-shadow-float);
      }
      #hhr-prescription-print-modal .hhr-policy-box {
        margin: 0; padding: 12px 16px; border-top: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      }
      #hhr-prescription-print-modal .hhr-admin-drift {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
        margin: 0 16px 14px; padding: 9px 12px; border: 1px solid color-mix(in srgb, var(--hhr-amber-600) 40%, transparent);
        border-left: 3px solid var(--hhr-amber-600); border-radius: var(--hhr-radius);
        background: var(--hhr-ficha-attention-band, #fbeedd); color: var(--hhr-amber-ink);
        font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.4;
      }
      #hhr-prescription-print-modal .hhr-admin-drift code {
        padding: 1px 5px; border-radius: var(--hhr-ficha-radius-small, 4px);
        background: color-mix(in srgb, var(--hhr-ink-900) 6%, transparent);
        font-size: var(--hhr-ficha-text-tag, .6875rem); color: var(--hhr-ink-700);
      }
      #hhr-prescription-print-modal .hhr-policy-heading {
        display: block; margin: 0 0 4px; color: var(--hhr-ink-500);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-policy-meta {
        margin: 0 0 7px; color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-policy-chips {
        display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px;
      }
      #hhr-prescription-print-modal .hhr-policy-chip {
        display: inline-flex; align-items: center; padding: 2px 8px;
        border-radius: var(--hhr-ficha-radius-pill, 999px);
        border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-policy-chip.is-on {
        background: var(--hhr-teal-050); border-color: var(--hhr-ficha-button-line, #c4d8d1);
        color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-policy-chip.is-off {
        background: var(--hhr-ficha-band, #f2f6f4); color: var(--hhr-ink-500);
      }
  `;

  root.HhrCenterModulesStyles = Object.freeze({ css });
})(typeof globalThis !== 'undefined' ? globalThis : self);
