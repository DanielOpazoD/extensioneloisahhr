/** The look of the nursing templates, in the ficha's language: its ink, its green and its sizes. Shadow DOM only. */
(() => {
  'use strict';
  const base = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid #0b6e66; outline-offset: 1px; }
  `;
  const picker = base + `
    .panel { position: fixed; z-index: 2147483000; inline-size: min(26rem, calc(100vw - 16px)); max-block-size: 22rem; display: flex;
      flex-direction: column; border: 1px solid #cedbd6; border-radius: 8px; background: #fff; color: #1f2b28;
      box-shadow: 0 10px 28px rgba(7, 27, 49, .16); overflow: hidden; font-size: 13px; }
    .panel[hidden], .chip[hidden] { display: none; }
    .head { padding: 7px 12px; color: #5a6965; font-size: 11.5px; border-block-end: 1px solid #e6eeeb; }
    ul { list-style: none; margin: 0; padding: 4px 0; overflow: auto; }
    li { display: grid; gap: 1px; padding: 6px 12px; cursor: pointer; }
    li[aria-selected="true"], li:hover { background: #eef5f2; }
    li strong { font-weight: 600; font-size: 13px; }
    li span { color: #5a6965; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    li.empty { color: #5a6965; cursor: default; background: none; }
    .foot { display: flex; justify-content: space-between; gap: 8px; padding: 6px 8px; border-block-start: 1px solid #e6eeeb; background: #fafcfb; }
    .foot button { border: 0; background: none; color: #285f59; font-weight: 600; font-size: 12px; padding: 4px 6px; border-radius: 6px; }
    .foot button:hover { background: #eef5f2; }
    .chip { position: fixed; z-index: 2147482999; inline-size: 26px; block-size: 26px; display: grid; place-items: center; padding: 0;
      border: 1px solid #cedbd6; border-radius: 6px; background: rgba(255, 255, 255, .94); color: #285f59; opacity: .78; }
    .chip:hover { opacity: 1; background: #eef5f2; }
    .chip svg { inline-size: 16px; block-size: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    @media print { .panel, .chip { display: none; } }
  `;
  const manager = base + `
    dialog { inline-size: min(60rem, 96vw); block-size: min(38rem, 90vh); padding: 0; border: 0; border-radius: 10px; color: #1f2b28;
      box-shadow: 0 18px 48px rgba(7, 27, 49, .22); }
    dialog::backdrop { background: rgba(16, 32, 29, .32); }
    .frame { display: grid; grid-template-rows: auto 1fr; block-size: 100%; font-size: 13.5px; }
    header { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-block-end: 1px solid #e6eeeb; }
    header h2 { margin: 0; font-size: 16px; font-weight: 650; }
    .account { margin-inline-start: auto; display: flex; align-items: center; gap: 8px; color: #5a6965; font-size: 12.5px; }
    .account .dot { inline-size: 8px; block-size: 8px; border-radius: 50%; background: #b9c4c1; }
    .account[data-state="synced"] .dot { background: #2e8b57; }
    .account[data-state="pending"] .dot, .account[data-state="expired"] .dot { background: #c98a1b; }
    .close { border: 0; background: none; font-size: 22px; line-height: 1; color: #5a6965; padding: 2px 6px; border-radius: 6px; }
    .body { display: grid; grid-template-columns: 17rem 1fr; min-block-size: 0; }
    aside { display: grid; grid-template-rows: auto 1fr auto; min-block-size: 0; border-inline-end: 1px solid #e6eeeb; background: #fafcfb; }
    aside input { margin: 10px; padding: 7px 9px; border: 1px solid #cedbd6; border-radius: 6px; font-size: 13px; }
    aside ul { list-style: none; margin: 0; padding: 0 6px; overflow: auto; }
    aside li button { inline-size: 100%; text-align: start; border: 0; background: none; padding: 7px 8px; border-radius: 6px; color: inherit; }
    aside li button[aria-current="true"], aside li button:hover { background: #e7f0ec; }
    aside .new { margin: 10px; }
    section { display: grid; grid-template-rows: auto auto 1fr auto; gap: 8px; padding: 14px 16px; min-block-size: 0; }
    label { display: grid; gap: 4px; font-size: 12px; color: #5a6965; font-weight: 600; }
    section input, section textarea { font-size: 13.5px; color: #1f2b28; padding: 8px 10px; border: 1px solid #cedbd6; border-radius: 6px; font-weight: 400; }
    section textarea { resize: none; min-block-size: 0; block-size: 100%; line-height: 1.45; }
    .grow { display: grid; grid-template-rows: auto 1fr; min-block-size: 0; }
    .fields { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; color: #5a6965; font-size: 12px; }
    .fields button { border: 1px solid #cedbd6; background: #fff; border-radius: 999px; padding: 1px 8px; font-size: 11.5px; color: #285f59; }
    .actions { display: flex; gap: 8px; align-items: center; }
    .actions .note { color: #5a6965; font-size: 12px; margin-inline-end: auto; }
    .primary, .secondary, .danger { border-radius: 6px; padding: 7px 14px; font-weight: 600; font-size: 13px; }
    .primary { border: 1px solid #285f59; background: #285f59; color: #fff; }
    .secondary { border: 1px solid #cedbd6; background: #fff; color: #285f59; }
    .danger { border: 1px solid #e3c7c3; background: #fff; color: #9b2f22; }
    [hidden][hidden] { display: none; }
    .message { color: #285f59; font-size: 12.5px; }
    .message[data-tone="error"] { color: #9b2f22; }
    .login { inline-size: 100%; block-size: 100%; border: 0; }
    .empty { padding: 12px 14px; color: #5a6965; font-size: 12.5px; }
    .news { display: grid; gap: 6px; margin: 10px; }
    .news .new { margin: 0; }
    .fields button[data-own] { border-color: #b7d3ca; background: #eef5f2; }
    .patient-pane { display: block; overflow: auto; }
    .patient-pane h3 { margin: 0 0 4px; font-size: 14.5px; font-weight: 650; }
    .hint { margin: 0 0 10px; color: #5a6965; font-size: 12.5px; }
    .patient-field { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 4px 14px; padding: 9px 0; border-block-end: 1px solid #eef2f0; }
    .patient-field > div:first-child { grid-row: span 2; }
    .patient-field .controls { display: flex; gap: 8px; align-items: center; }
    .patient-field .controls input { flex: 1; max-inline-size: 24rem; }
    .patient-field strong { display: block; font-size: 13px; font-weight: 600; }
    .patient-field code { color: #285f59; font-size: 11.5px; }
    .patient-field .original { color: #1f2b28; font-size: 12.5px; overflow-wrap: anywhere; }
    .patient-field input { padding: 6px 8px; border: 1px solid #cedbd6; border-radius: 6px; font-size: 12.5px; }
    .patient-field .secondary { padding: 5px 10px; font-size: 12px; }
    .patient-field .saved { color: #285f59; font-size: 11.5px; }
  `;
  globalThis.HhrNurseTemplatesStyles = Object.freeze({ picker, manager });
})();
