/**
 * The look of the nursing templates, in the ficha's language: its ink, its green and its sizes. Shadow DOM only.
 * Minimal (owner, 29-11-2026): few lines and borders, one main button, links for what is used now and then.
 */
(() => {
  'use strict';
  const base = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: Inter, "Inter Fallback", system-ui, -apple-system, sans-serif; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible, input:focus-visible, select:focus-visible, [contenteditable]:focus-visible, summary:focus-visible {
      outline: 2px solid #086b63; outline-offset: 1px; }
    [hidden][hidden] { display: none; }
  `;
  const picker = base + `
    .panel { position: fixed; z-index: 2147483000; inline-size: min(24rem, calc(100vw - 16px)); max-block-size: 22rem; display: flex;
      flex-direction: column; border: 1px solid #dce5e2; border-radius: 8px; background: #fff; color: #212121;
      box-shadow: 0 12px 36px rgba(17, 38, 34, .18); overflow: hidden; font-size: 13px; }
    .panel[hidden], .chip[hidden] { display: none; }
    .head { display: flex; align-items: center; gap: 8px; min-block-size: 26px; padding: 2px 4px 0 12px; color: #5a6965; font-size: 11.5px; }
    .status { flex: 1; min-inline-size: 0; }
    .more { border: 0; background: none; color: #5a6965; font-size: 16px; line-height: 1; padding: 2px 8px 4px; border-radius: 6px; }
    .more:hover { background: #eef5f2; color: #285f59; }
    ul { list-style: none; margin: 0; padding: 0 0 6px; overflow: auto; }
    li { display: grid; gap: 1px; padding: 6px 12px; cursor: pointer; }
    li[aria-selected="true"], li:hover { background: #f0f6f3; }
    li strong { font-weight: 600; font-size: 13px; }
    li span { color: #6b7a76; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    li.empty { color: #5a6965; cursor: default; background: none; }
    .more-menu { display: grid; padding: 4px; border-block-start: 1px solid #eef2f0; background: #fafcfb; }
    .more-menu button { border: 0; background: none; text-align: start; color: #285f59; font-size: 12.5px; padding: 6px 8px; border-radius: 6px; }
    .more-menu button:hover { background: #eef5f2; }
    .chip { position: fixed; z-index: 2147482999; inline-size: 24px; block-size: 24px; display: grid; place-items: center; padding: 0;
      border: 0; border-radius: 6px; background: rgba(255, 255, 255, .9); color: #6b8a82; opacity: .7; }
    .chip:hover { opacity: 1; background: #eef5f2; color: #285f59; }
    .chip svg { inline-size: 15px; block-size: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    @media print { .panel, .chip { display: none; } }
  `;
  const manager = base + `
    dialog { inline-size: min(56rem, 96vw); block-size: min(36rem, 90vh); padding: 0;
      border: 1px solid #dce5e2; border-radius: 8px; color: #212121;
      box-shadow: 0 12px 36px rgba(17, 38, 34, .18); }
    dialog::backdrop { background: var(--hhr-ficha-veil, rgb(17 38 34 / 32%)); }
    .frame { position: relative; display: grid; grid-template-rows: auto 1fr; block-size: 100%; font-size: 13px; }
    header { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-block-end: 1px solid #e1e9e6; background: #fff; }
    header h2 { margin: 0; font-size: 15px; font-weight: 600; color: #212121; }
    .sync { display: inline-flex; align-items: center; gap: 6px; color: #9b6a12; font-size: 12px; }
    .sync .dot { inline-size: 7px; block-size: 7px; border-radius: 50%; background: #c3ccc9; }
    .sync[data-state="synced"] .dot { background: #2e8b57; }
    .sync:is([data-state="pending"], [data-state="expired"]) .dot { background: #c98a1b; }
    .link { border: 0; background: none; padding: 2px 4px; color: #285f59; font-size: 12.5px; font-weight: 500; text-decoration: underline;
      text-decoration-color: #c4d8d1; text-underline-offset: 3px; }
    .link:hover { text-decoration-color: currentColor; }
    header .link-account { margin-inline-start: auto; }
    .close { margin-inline-start: auto; display: inline-flex; align-items: center; justify-content: center;
      inline-size: 28px; block-size: 28px; border: 0; background: none; color: #4a4a4a; padding: 0; border-radius: 6px; }
    .close:hover { background: #e8f2ef; color: #285f59; }
    header .link-account:not([hidden]) + .close { margin-inline-start: 0; }
    /* Close, the arrow of «Insertar dato» and those of what folds are the family's icons (DEC-128), from
       ficha/hhr-ficha-tokens.css, which every page of the ficha loads and whose icons reach this shadow root: a
       character drew them before, in the size and shape of each computer's font. Alone 16 px, beside words 14 px. */
    .close::before, .insert::after, :is(.own, .preview) summary::before, .insert-menu summary::after { content: ''; display: inline-block;
      inline-size: var(--hhr-ficha-icon-word, 14px); block-size: var(--hhr-ficha-icon-word, 14px); vertical-align: -2px;
      background: currentColor; mask: var(--hhr-icon-chevron-down) center / contain no-repeat; }
    .close::before { inline-size: var(--hhr-ficha-icon, 16px); block-size: var(--hhr-ficha-icon, 16px); mask-image: var(--hhr-icon-close); }
    .insert::after { margin-inline-start: 4px; }
    @media (forced-colors: active) {
      .close::before, .insert::after, :is(.own, .preview) summary::before, .insert-menu summary::after {
        forced-color-adjust: none; background: ButtonText; }
    }
    .body { display: grid; grid-template-columns: 15rem 1fr; min-block-size: 0; padding-block-start: 10px; }
    aside { display: grid; grid-template-rows: auto 1fr auto auto auto; gap: 4px; min-block-size: 0; padding: 0 10px 12px 12px; }
    aside input { padding: 6px 10px; border: 1px solid #c4d8d1; border-radius: 6px; font-size: 13px; background: #fff; }
    aside ul { list-style: none; margin: 0; padding: 0; overflow: auto; }
    aside li button { inline-size: 100%; text-align: start; border: 0; background: none; padding: 7px 10px; border-radius: 8px; color: inherit; }
    aside li button[aria-current="true"], aside li button:hover { background: #eef5f2; }
    aside .new { margin-block-start: 4px; }
    aside .unlink-account { justify-self: start; color: #6b7a76; font-size: 11.5px; }
    .own summary { padding: 6px 10px; color: #5a6965; font-size: 12.5px; cursor: pointer; list-style: none; }
    :is(.own, .preview) summary::before { margin-inline-end: 4px; mask-image: var(--hhr-icon-chevron-right); }
    :is(.own, .preview)[open] summary::before { mask-image: var(--hhr-icon-chevron-down); }
    .own .link { margin: 2px 10px; }
    .welcome { padding: 6px 10px; color: #5a6965; font-size: 12.5px; }
    .welcome p { margin: 0 0 8px; }
    .welcome kbd { padding: 0 5px; border: 1px solid #cedbd6; border-radius: 4px; background: #fff; font: inherit; color: #285f59; }
    .welcome .example { display: block; inline-size: 100%; margin-block-start: 4px; text-align: start; border: 1px dashed #cedbd6; border-radius: 8px;
      background: #fff; padding: 7px 10px; color: #285f59; }
    section { min-block-size: 0; padding: 0 18px 14px 8px; }
    .editor { display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto auto; gap: 8px; }
    .editor input[name="title"] { border: 0; border-block-end: 1px solid #e1e9e6; border-radius: 0; padding: 6px 2px; font-size: 15px; font-weight: 600;
      color: #1f2b28; background: none; }
    .toolbar { display: flex; align-items: center; gap: 10px; }
    .insert { border: 1px solid #dfe8e4; background: #fff; color: #285f59; border-radius: 999px; padding: 4px 12px; font-size: 12.5px; font-weight: 600; }
    .insert:hover { background: #eef5f2; }
    .kind { color: #6b7a76; font-size: 12px; }
    .text { min-block-size: 0; overflow: auto; padding: 10px 12px; border: 1px solid #c4d8d1; border-radius: 6px; background: #fff;
      line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
    .text:empty::before { content: attr(data-placeholder); color: #8a9894; }
    .pill { display: inline-block; padding: 0 7px; margin: 0 1px; border-radius: 999px; background: #e8f2ef; color: #285f59; font-size: 12px;
      line-height: 1.55; font-weight: 600; white-space: nowrap; user-select: all; }
    .preview summary { color: #5a6965; font-size: 12.5px; cursor: pointer; list-style: none; }
    .preview-text { margin-block-start: 6px; padding: 8px 12px; border-radius: 6px; background: #f2f6f4; white-space: pre-wrap; font-size: 13px; }
    .actions { display: flex; gap: 8px; align-items: center; justify-content: flex-end; }
    .actions .remove { margin-inline-end: auto; }
    .primary { border-radius: 6px; padding: 6px 14px; font-weight: 600; font-size: 13px; border: 1px solid #285f59; background: #285f59; color: #fff; }
    .secondary { border-radius: 6px; padding: 6px 12px; font-weight: 600; font-size: 12.5px;
      border: 1px solid #c4d8d1; background: transparent; color: #285f59; }
    .link.danger { color: #c62828; text-decoration-color: #e3c7c3; }
    .message { color: #285f59; font-size: 12.5px; }
    .message[data-tone="error"] { color: #c62828; }
    .login-pane, .patient-pane { display: block; overflow: auto; }
    .login { inline-size: 100%; block-size: 100%; border: 0; }
    .empty { padding: 8px 10px; color: #666; font-size: 12.5px; }
    .insert-menu { position: fixed; z-index: 3; inline-size: min(20rem, calc(100vw - 16px)); max-block-size: 24rem; overflow: auto; padding: 4px;
      border: 1px solid #dce5e2; border-radius: 8px; background: #fff; box-shadow: 0 12px 36px rgba(17, 38, 34, .18); }
    .insert-menu summary { padding: 7px 10px; border-radius: 8px; font-weight: 600; font-size: 13px; cursor: pointer; list-style: none; }
    .insert-menu summary::after { float: inline-end; margin-block-start: 2px; color: #8a9894; mask-image: var(--hhr-icon-chevron-right); }
    .insert-menu details[open] summary::after { mask-image: var(--hhr-icon-chevron-down); }
    .insert-menu summary:hover { background: #f0f6f3; }
    .insert-item { display: block; inline-size: 100%; text-align: start; border: 0; background: none; padding: 6px 10px 6px 20px; border-radius: 8px;
      font-size: 13px; color: #1f2b28; }
    .insert-item:hover { background: #eef5f2; }
    .insert-item.create { color: #285f59; font-weight: 600; }
    .insert-item.choice { display: inline-block; inline-size: auto; padding: 3px 8px; margin: 2px; border: 1px solid #dfe8e4; border-radius: 999px;
      font-size: 12px; }
    .insert-form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 10px 8px 20px; color: #6b7a76; font-size: 12px; }
    .insert-form :is(select, input) { padding: 4px 6px; border: 1px solid #dfe8e4; border-radius: 6px; font-size: 12.5px; }
    .insert-form button { border: 1px solid #dfe8e4; background: #fff; color: #285f59; border-radius: 6px; padding: 3px 8px; font-size: 12px; }
    .insert-form .choices { flex-basis: 100%; }
    .back { margin-block-end: 8px; }
    .hint { margin: 0 0 10px; color: #5a6965; font-size: 12.5px; }
    .patient-field { display: grid; grid-template-columns: 11rem minmax(0, 1fr) auto; gap: 4px 14px; align-items: center; padding: 9px 0;
      border-block-end: 1px solid #f0f4f2; }
    .patient-field .controls { display: flex; gap: 8px; align-items: center; }
    .patient-field .controls input { flex: 1; max-inline-size: 24rem; }
    .patient-field strong { display: block; font-size: 13px; font-weight: 600; }
    .patient-field .original { color: #1f2b28; font-size: 12.5px; overflow-wrap: anywhere; }
    .patient-field input { padding: 6px 8px; border: 1px solid #e1e9e6; border-radius: 6px; font-size: 12.5px; }
    .patient-field .mine { margin-inline-start: 8px; padding: 0 6px; border-radius: 999px; background: #fdf1dc; color: #8a5a0f; font-size: 11px;
      font-weight: 600; }
    .patient-field .controls .link { font-size: 12px; }
    /* The question before deleting or signing out (hhr-nurse-templates-confirm.js, DEC-127), as the ficha's
       confirmations read (rule 35): the question, its sentence in a softer ink, the way back in words and the action
       with a line, in red when it loses something. Its border, corners and shadow are those of «Mis plantillas»
       (dialog, above); each other value is the ficha's token, with its value where the tokens do not reach (Eloísa
       original). As tall as what it says: a modal dialog with a height of its own stretches to the window. */
    dialog.confirm { inline-size: min(30rem, calc(100vw - 32px)); block-size: fit-content; background: var(--hhr-ficha-surface, #fff); }
    dialog.confirm::backdrop { background: color-mix(in srgb, var(--hhr-ficha-ink, #212121) 18%, transparent); }
    .confirm-question { margin: 0; padding: 14px 18px 8px; color: var(--hhr-ficha-ink, #212121);
      font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-title, .9375rem)/1.35 var(--hhr-ficha-sans, Inter, system-ui, sans-serif); }
    .confirm-detail { margin: 0; padding: 0 18px 14px; color: var(--hhr-ficha-ink-soft, #4a4a4a);
      font: 400 var(--hhr-ficha-text-body, .8125rem)/1.5 var(--hhr-ficha-sans, Inter, system-ui, sans-serif); }
    .confirm-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 18px 12px;
      border-block-start: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); }
    .confirm-actions button { min-block-size: 30px; padding: 0 12px; border: 1px solid transparent;
      border-radius: var(--hhr-ficha-button-radius, 6px); background: none; color: var(--hhr-ficha-ink-soft, #4a4a4a);
      font: var(--hhr-ficha-weight-strong, 600) var(--hhr-ficha-text-meta, .75rem)/1.35 var(--hhr-ficha-sans, Inter, system-ui, sans-serif); }
    .confirm-actions button:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    .confirm-actions .confirm-go { border-color: var(--hhr-ficha-button-line, #c4d8d1); color: var(--hhr-ficha-action, #285f59); }
    .confirm-actions .confirm-go[data-tone="danger"] { border-color: color-mix(in srgb, var(--hhr-ficha-alarm, #c62828) 45%, transparent);
      color: var(--hhr-ficha-alarm, #c62828); }
    .confirm-actions .confirm-go[data-tone="danger"]:hover { background: color-mix(in srgb, var(--hhr-ficha-alarm, #c62828) 8%, transparent); }
  `;
  globalThis.HhrNurseTemplatesStyles = Object.freeze({ picker, manager });
})();
