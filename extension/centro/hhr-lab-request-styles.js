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
        border: 1px solid #ead18d; border-radius: 8px; background: #fffaf0;
      }
      #hhr-prescription-print-modal .hhr-syslab-access[hidden] { display: none; }
      #hhr-prescription-print-modal .hhr-syslab-access > div { display: grid; gap: 3px; min-width: 0; }
      #hhr-prescription-print-modal .hhr-syslab-access strong { color: #594719; font-size: 11.5px; }
      #hhr-prescription-print-modal .hhr-syslab-access-message { color: #765c15; font-size: 10.5px; line-height: 1.35; }
      #hhr-prescription-print-modal .hhr-syslab-access-form { display: flex; gap: 7px; flex: 1 1 420px; justify-content: flex-end; }
      #hhr-prescription-print-modal .hhr-syslab-access-form input {
        width: min(180px,30%); min-width: 110px; padding: 0 9px; border: 1px solid #d7c58f; border-radius: 6px;
        background: #fff; color: var(--hhr-ink-900); font: inherit;
      }
      #hhr-prescription-print-modal .hhr-labreq-content { padding: 10px clamp(12px,2vw,26px) 22px; }
      #hhr-prescription-print-modal .hhr-labreq-count { color: var(--hhr-ink-500); font-size: 11.5px; white-space: nowrap; }
      #hhr-prescription-print-modal .hhr-labreq-copies {
        display: inline-flex; align-items: center; gap: 4px; margin-inline-end: 6px; color: var(--hhr-ink-700); font-size: 12px;
      }
      #hhr-prescription-print-modal .hhr-labreq-copies input {
        box-sizing: border-box; width: 5ch; min-width: 42px; height: 28px; padding-inline-start: 5px;
        border: 1px solid #c4d8d1; border-radius: 6px; background: #fff; color: var(--hhr-ink-900); font: inherit;
      }
      #hhr-prescription-print-modal .hhr-labreq-copies input:focus,
      #hhr-prescription-print-modal .hhr-labreq-diagnosis-input:focus,
      #hhr-prescription-print-modal .hhr-labreq-manual-fields input:focus {
        border-color: var(--hhr-teal-500); outline: 2px solid rgba(8,107,99,.22);
      }
      #hhr-prescription-print-modal .hhr-labreq-copies input:invalid { border-color: #a6382e; }
      #hhr-prescription-print-modal .hhr-labreq-patient { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 8px; margin-bottom: 4px; }
      #hhr-prescription-print-modal .hhr-labreq-patient-source { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis {
        display: flex; align-items: center; gap: 5px; flex: 1 1 140px; min-width: 0;
        color: var(--hhr-ink-700); font-size: 11.5px; font-weight: 600;
      }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis[hidden] { display: none; }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis span { flex: 0 0 auto; white-space: nowrap; }
      #hhr-prescription-print-modal .hhr-labreq-diagnosis-input {
        flex: 1 1 0; width: 0; min-width: 0; height: 26px; box-sizing: border-box;
        border: 1px solid #c4d8d1; border-radius: 6px; padding: 0 8px;
        background: #fff; color: var(--hhr-ink-900); font: 400 12px/1 var(--hhr-font);
      }
      #hhr-prescription-print-modal .hhr-labreq-patient-summary { color: var(--hhr-ink-700); font-size: 11.5px; line-height: 1.4; }
      #hhr-prescription-print-modal .hhr-labreq-manual-fields {
        display: grid; flex-basis: 100%; grid-template-columns: repeat(auto-fit, minmax(min(128px, 100%), 1fr)); gap: 4px 8px;
      }
      #hhr-prescription-print-modal .hhr-labreq-manual-fields label {
        display: grid; gap: 4px; min-width: 0; color: var(--hhr-ink-700); font-size: 10.5px; font-weight: 600;
      }
      #hhr-prescription-print-modal .hhr-labreq-manual-fields input {
        min-width: 0; height: 30px; border: 1px solid #c4d8d1; border-radius: 6px; padding: 0 9px;
        background: #fff; color: var(--hhr-ink-900); font: inherit; font-size: 12px;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta {
        display: flex; flex-wrap: wrap; gap: 1px 12px; padding: 0; margin: 0 0 4px;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta-group { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
      #hhr-prescription-print-modal .hhr-labreq-meta-label {
        margin-right: 2px; color: var(--hhr-ink-700); font-size: 11.5px; font-weight: 600;
      }
      #hhr-prescription-print-modal .hhr-labreq-chip {
        display: inline-flex; align-items: center; gap: 5px; min-height: 26px; padding: 2px 8px;
        border: 1px solid #c4d8d1; border-radius: 6px; background: #fff; color: var(--hhr-ink-700);
        cursor: pointer; font-size: 11.5px; font-weight: 600; box-sizing: border-box;
      }
      #hhr-prescription-print-modal .hhr-labreq-chip:hover { border-color: #9ec0b7; background: #f7fbf9; }
      #hhr-prescription-print-modal .hhr-labreq-chip.is-checked {
        border-color: var(--hhr-teal-500); background: var(--hhr-teal-050); color: var(--hhr-teal-ink);
      }
      #hhr-prescription-print-modal .hhr-labreq-chip input { width: 13px; height: 13px; margin: 0; accent-color: var(--hhr-teal-500); }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip {
        min-height: 22px; border: 0; border-radius: 5px; padding: 2px 5px; gap: 4px;
      }
      #hhr-prescription-print-modal .hhr-labreq-meta .hhr-labreq-chip:focus-within { outline: 2px solid #086b63; outline-offset: 1px; }
      #hhr-prescription-print-modal .hhr-labreq-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      #hhr-prescription-print-modal .hhr-labreq-column { display: grid; gap: 7px; align-content: start; }
      #hhr-prescription-print-modal .hhr-labreq-section {
        border: 1px solid var(--hhr-line-200); border-radius: 8px; background: #fff; overflow: hidden;
      }
      #hhr-prescription-print-modal .hhr-labreq-section header {
        display: flex; align-items: baseline; flex-wrap: wrap; column-gap: 6px; padding: 3px 8px;
        border-bottom: 1px solid #e1e9e6; background: #f2f6f4; color: var(--hhr-teal-ink);
        font-size: 11.5px; line-height: 1.25; font-weight: 600;
      }
      #hhr-prescription-print-modal .hhr-labreq-section header small { color: var(--hhr-ink-500); font-size: 11px; font-weight: 500; }
      #hhr-prescription-print-modal .hhr-labreq-exam {
        display: flex; align-items: center; gap: 6px; padding: 2px 8px; cursor: pointer;
        color: var(--hhr-ink-900); font-size: 13px; line-height: 1.12;
      }
      #hhr-prescription-print-modal .hhr-labreq-exam:hover { background: #f0f6f4; }
      #hhr-prescription-print-modal .hhr-labreq-exam input { width: 14px; height: 14px; margin: 0; flex: 0 0 auto; }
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
