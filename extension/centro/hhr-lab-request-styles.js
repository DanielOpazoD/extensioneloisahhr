/**
 * hhr-lab-request-styles.js
 *
 * Capa visual de la solicitud de exámenes y del acceso a Syslab dentro del Centro HHR.
 *
 * Vive aparte de `centro/hhr-center-styles.js` porque esa hoja concentraba todas las superficies
 * del Centro y sus reglas de laboratorio terminaron escritas en líneas únicas de cientos de
 * caracteres para no crecer de tamaño. Separarla permite escribirlas de forma legible sin
 * subir ningún presupuesto y deja el estilo de esta pantalla donde se busca.
 *
 * Las reglas son las mismas y se instalan después de la hoja del Centro, de modo que el
 * orden de cascada se conserva.
 */
(function (root) {
  'use strict';
  if (root.HhrLabRequestStyles) return;

  const css = `
      #hhr-prescription-print-modal .hhr-syslab-access {
        display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 8px 0; padding: 10px 12px;
        border: 1px solid color-mix(in srgb, var(--hhr-amber-600) 45%, transparent); border-radius: var(--hhr-radius);
        background: var(--hhr-ficha-attention-band, #fbeedd);
      }
      #hhr-prescription-print-modal .hhr-syslab-access[hidden] { display: none; }
      #hhr-prescription-print-modal .hhr-syslab-access > div { display: grid; gap: 3px; min-width: 0; }
      #hhr-prescription-print-modal .hhr-syslab-access strong {
        color: var(--hhr-amber-ink); font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-syslab-access-message {
        color: var(--hhr-amber-ink); font-size: var(--hhr-ficha-text-tag, .6875rem); line-height: 1.35;
      }
      #hhr-prescription-print-modal .hhr-syslab-access-form { display: flex; gap: 7px; flex: 1 1 420px; justify-content: flex-end; }
      #hhr-prescription-print-modal .hhr-syslab-access-form input {
        width: min(180px,30%); min-width: 110px; padding: 0 9px;
        border: 1px solid color-mix(in srgb, var(--hhr-amber-600) 50%, transparent); border-radius: var(--hhr-radius-sm);
        background: var(--hhr-surface); color: var(--hhr-ink-900); font: inherit;
      }
      #hhr-prescription-print-modal .hhr-labreq-content { padding: 10px clamp(12px,2vw,26px) 22px; }
      #hhr-prescription-print-modal .hhr-labreq-count {
        padding: 2px 8px; border-radius: var(--hhr-ficha-radius-pill, 999px);
        background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600);
        font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      #hhr-prescription-print-modal .hhr-labreq-copies {
        display: inline-flex; align-items: center; gap: 4px; margin-inline-end: 6px;
        color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-labreq-copies input {
        box-sizing: border-box; width: 5ch; min-width: 42px; height: 28px; padding-inline-start: 7px;
        border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius);
        background: var(--hhr-surface); color: var(--hhr-ink-900); font: inherit;
      }
      #hhr-prescription-print-modal .hhr-labreq-copies input:focus,
      #hhr-prescription-print-modal .hhr-labreq-diagnosis-input:focus,
      #hhr-prescription-print-modal .hhr-labreq-manual-fields input:focus {
        border-color: var(--hhr-teal-500); outline: 2px solid color-mix(in srgb, var(--hhr-ficha-focus, #086b63) 22%, transparent);
      }
      #hhr-prescription-print-modal .hhr-labreq-copies input:invalid { border-color: var(--hhr-red-600); }
      #hhr-prescription-print-modal .hhr-labreq-patient { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; margin-bottom: 2px; }
      #hhr-prescription-print-modal .hhr-labreq-patient-source { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
      #hhr-prescription-print-modal .hhr-source-group {
        display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 2px;
        border: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: var(--hhr-ficha-radius-pill, 999px);
        background: var(--hhr-ficha-band, #f2f6f4);
      }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis {
        display: flex; align-items: center; gap: 5px; flex: 1 1 115px; min-width: 0;
        color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis[hidden] { display: none; }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis span { flex: 0 0 auto; white-space: nowrap; }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis-input {
        flex: 1 1 0; width: 0; min-width: 0; height: 28px; box-sizing: border-box;
        border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius); padding: 0 9px;
        background: var(--hhr-surface); color: var(--hhr-ink-900); font: 400 var(--hhr-ficha-text-meta, .75rem)/1 var(--hhr-font);
      }
      #hhr-prescription-print-modal .hhr-labreq-patient-summary {
        color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.4;
      }
      #hhr-prescription-print-modal .hhr-labreq-manual-fields {
        display: grid; flex-basis: 100%; grid-template-columns: repeat(auto-fit, minmax(min(128px, 100%), 1fr)); gap: 4px 8px;
      }
      #hhr-prescription-print-modal .hhr-labreq-manual-fields label {
        display: grid; gap: 3px; min-width: 0; color: var(--hhr-ink-700);
        font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-labreq-manual-fields input {
        min-width: 0; height: 30px; border: 1px solid var(--hhr-line-200);
        border-radius: var(--hhr-radius); padding: 0 10px; background: var(--hhr-surface);
        color: var(--hhr-ink-900); font: inherit; font-size: var(--hhr-ficha-text-meta, .75rem);
      }
      #hhr-prescription-print-modal .hhr-labreq-meta {
        display: flex; flex-wrap: wrap; gap: 1px 6px; padding: 0; margin: 0 0 2px;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta-group { display: flex; flex-wrap: wrap; align-items: center; gap: 1px; }
      #hhr-prescription-print-modal .hhr-labreq-meta-label {
        margin-right: 2px; color: var(--hhr-ink-700); font-size: var(--hhr-ficha-text-meta, .75rem);
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-labreq-chip {
        display: inline-flex; align-items: center; gap: 5px; min-height: 26px; padding: 2px 8px;
        border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); border-radius: var(--hhr-radius-sm);
        background: var(--hhr-surface); color: var(--hhr-ink-700); cursor: pointer;
        font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600); box-sizing: border-box;
      }
      #hhr-prescription-print-modal .hhr-labreq-chip:hover {
        border-color: var(--hhr-ficha-button-line-hover, #9dbfb5); background: var(--hhr-teal-050);
      }
      #hhr-prescription-print-modal .hhr-labreq-chip.is-checked {
        border-color: var(--hhr-teal-500); background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-labreq-chip input { width: 13px; height: 13px; margin: 0; accent-color: var(--hhr-teal-500); }
      #hhr-prescription-print-modal .hhr-source-group .hhr-labreq-chip {
        position: relative; min-height: 22px; padding: 0 10px; border: 0; border-radius: var(--hhr-ficha-radius-pill, 999px);
        background: transparent; color: var(--hhr-ink-700); font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-source-group .hhr-labreq-chip:hover {
        background: transparent; color: var(--hhr-ink-900);
      }
      #hhr-prescription-print-modal .hhr-source-group .hhr-labreq-chip input {
        position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-source-group .hhr-labreq-chip:is(.is-checked, [aria-pressed="true"]) {
        background: var(--hhr-surface); color: var(--hhr-ink-900); font-weight: var(--hhr-ficha-weight-strong, 600);
        box-shadow: var(--hhr-ficha-raised-shadow, 0 1px 2px rgb(17 38 34 / 10%));
      }
      #hhr-prescription-print-modal .hhr-source-group .hhr-labreq-chip:focus-within,
      #hhr-prescription-print-modal .hhr-source-group .hhr-census-trigger:focus-visible {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip {
        position: relative; min-height: 21px; padding: 0 7px; gap: 0; border: 1px solid transparent;
        border-radius: var(--hhr-ficha-radius-pill, 999px); background: transparent;
        color: var(--hhr-ink-700); font-weight: 400; line-height: 1.2;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip input {
        position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip:hover {
        border-color: transparent; background: var(--hhr-ficha-band, #f2f6f4); color: var(--hhr-ink-900);
      }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip.is-checked {
        border-color: var(--hhr-ficha-button-line, #c4d8d1); background: var(--hhr-teal-050);
        color: var(--hhr-teal-ink); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip:focus-within {
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px;
      }
      #hhr-prescription-print-modal .hhr-labreq-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      #hhr-prescription-print-modal .hhr-labreq-column { display: grid; gap: 7px; align-content: start; }
      #hhr-prescription-print-modal .hhr-labreq-section {
        border: 1px solid var(--hhr-line-200); border-radius: var(--hhr-radius); background: var(--hhr-surface); overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-labreq-section header {
        display: flex; align-items: baseline; flex-wrap: wrap; column-gap: 6px; padding: 4px 9px;
        border-bottom: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); background: var(--hhr-ficha-rail, #f7f9f8);
        color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.25;
        font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-labreq-section header small {
        display: inline-flex; align-items: center; gap: 4px;
        color: var(--hhr-ink-500); font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: 400;
      }
      #hhr-prescription-print-modal .hhr-labreq-section header small[data-tube]::before {
        content: ""; width: 7px; height: 7px; flex: none; border-radius: 50%;
      }
      #hhr-prescription-print-modal .hhr-labreq-section header small[data-tube="yellow"]::before {
        background: var(--hhr-ficha-tube-yellow, #ca8a04);
      }
      #hhr-prescription-print-modal .hhr-labreq-section header small[data-tube="purple"]::before {
        background: var(--hhr-ficha-tube-purple, #7c3aed);
      }
      #hhr-prescription-print-modal .hhr-labreq-section header small[data-tube="blue"]::before {
        background: var(--hhr-ficha-tube-blue, #0284c7);
      }
      #hhr-prescription-print-modal .hhr-labreq-exam {
        box-sizing: border-box; display: flex; align-items: center; gap: 7px;
        min-height: var(--hhr-ficha-control-small, 24px); padding: 2px 8px; cursor: pointer;
        color: var(--hhr-ink-900); font-size: var(--hhr-ficha-text-body, .8125rem); line-height: 1.2;
      }
      #hhr-prescription-print-modal .hhr-labreq-exam:hover { background: var(--hhr-ficha-band, #f2f6f4); }
      #hhr-prescription-print-modal .hhr-labreq-exam.is-checked {
        background: var(--hhr-teal-050); color: var(--hhr-teal-ink); font-weight: var(--hhr-ficha-weight-strong, 600);
      }
      #hhr-prescription-print-modal .hhr-labreq-exam input { margin: 0; flex: 0 0 auto; }
      #hhr-prescription-print-modal .hhr-labreq-footer { display: flex; gap: 8px; margin-top: 12px; }
      #hhr-prescription-print-modal .hhr-labreq-footer input { flex: 1; }
      @media (max-width: 900px) {
        #hhr-prescription-print-modal .hhr-labreq-grid { grid-template-columns: 1fr; }
      }
      @media (max-width: 760px) {
        #hhr-prescription-print-modal .hhr-labreq-content { padding: 12px 16px 18px; }
        #hhr-prescription-print-modal .hhr-syslab-access { align-items: stretch; flex-direction: column; }
        #hhr-prescription-print-modal .hhr-syslab-access-form { flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-start; }
        #hhr-prescription-print-modal .hhr-syslab-access-form input { flex: 1 1 140px; width: auto; }
      }
  `;

  root.HhrLabRequestStyles = Object.freeze({ css });
})(typeof globalThis !== 'undefined' ? globalThis : self);
