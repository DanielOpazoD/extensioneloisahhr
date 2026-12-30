/**
 * The look of the nursing templates, in the ficha's language: its ink, its green and its sizes. Shadow DOM only.
 * Minimal (owner, 29-11-2026): few lines and borders, one main button, links for what is used now and then.
 */
(() => {
  'use strict';
  const base = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif); }
    button { font: inherit; cursor: pointer; }
    button:focus-visible, input:focus-visible, select:focus-visible, [contenteditable]:focus-visible, summary:focus-visible {
      outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px; }
    [hidden][hidden] { display: none; }
  `;
  const picker = base + `
    .panel { position: fixed; z-index: 2147483000; inline-size: min(24rem, calc(100vw - 16px)); max-block-size: 22rem; display: flex;
      flex-direction: column; border: 1px solid var(--hhr-ficha-line, #dce5e2); border-radius: var(--hhr-ficha-radius, 8px);
      background: var(--hhr-ficha-surface, #fff); color: var(--hhr-ficha-ink, #212121);
      box-shadow: var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%)); overflow: hidden;
      font-size: var(--hhr-ficha-text-body, .8125rem); }
    .panel[hidden], .chip[hidden] { display: none; }
    .head { display: flex; align-items: center; gap: 8px; min-block-size: var(--hhr-ficha-button, 26px); padding: 2px 4px 0 12px;
      color: var(--hhr-ficha-ink-soft, #4a4a4a); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .head [data-act="manage"] { background: none; border: 0; color: var(--hhr-ficha-action, #285f59); font-weight: 600;
      min-block-size: var(--hhr-ficha-control-small, 24px); padding: 4px 0; white-space: nowrap; }
    .head [data-act="manage"]:hover { text-decoration: underline; }
    .panel.simple {
      inline-size: min(21rem, calc(100vw - 16px)); max-block-size: min(24rem, 70dvh);
      .head { flex-wrap: wrap; padding: 8px 10px; gap: 5px;
        border-block-end: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); }
      .head button[data-act]:not([hidden]) { border: none; display: inline-flex; gap: 5px; align-items: center;
        min-block-size: var(--hhr-ficha-control, 28px); padding: 4px 8px;
        border-radius: var(--hhr-ficha-button-radius, 6px); color: var(--hhr-ficha-action, #285f59);
        font-weight: 600; background: none; text-decoration: none; }
      .head button:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
      .head [data-act="new"] { background: var(--hhr-ficha-band, #f2f6f4); }
      .head [data-act="manage"] { margin-inline-start: auto; }
      .head button::before, li[role="option"]::after { content: ''; inline-size: 14px; block-size: 14px;
        background: currentColor; mask: var(--hhr-icon-note-add) center / contain no-repeat; }
      .head [data-act="manage"]::before { mask-image: var(--hhr-icon-edit); }
      .head .more { display: none; }
      .account:not([hidden]) { display: flex; align-items: center; justify-content: space-between; gap: 8px;
        border-block-start: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); padding: 6px 14px;
        font-size: var(--hhr-ficha-text-meta, .75rem); color: var(--hhr-ficha-muted, #666); }
      .account button { border: 0; background: none; min-block-size: var(--hhr-ficha-control-small, 24px); padding: 4px;
        font-weight: 600; color: var(--hhr-ficha-action, #285f59); white-space: nowrap; }
      .account button:hover { text-decoration: underline; }
      .status:empty { display: none; }
      ul { padding: 5px; overscroll-behavior: contain; scrollbar-width: thin; }
      li { padding: 8px 10px; border-radius: var(--hhr-ficha-button-radius, 6px); gap: 3px 6px; }
      li[role="option"] { grid-template-columns: minmax(0, 1fr) 16px; }
      li[role="option"]::after { grid-column: 2; grid-row: 1 / 3; align-self: center;
        mask-image: var(--hhr-icon-chevron-right); color: var(--hhr-ficha-action, #285f59); }
      li strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      li span { grid-column: 1; }
      li[aria-selected="true"] strong { color: var(--hhr-ficha-action, #285f59); }
      li.empty:hover { background: none; }
    }
    @media (forced-colors: active) {
      .panel.simple .head button::before, .panel.simple li[role="option"]::after {
        forced-color-adjust: none; background: ButtonText; }
    }
    .status { flex: 1; min-inline-size: 0; }
    :is(.status, .account span)[data-tone="error"] { color: var(--hhr-ficha-alarm, #c62828); }
    :is(.status, .account span)[data-tone="warn"] { color: var(--hhr-ficha-attention-ink, #7a4510); }
    .more { display: inline-grid; place-items: center; min-inline-size: var(--hhr-ficha-control-small, 24px);
      min-block-size: var(--hhr-ficha-control-small, 24px); border: 0; background: none;
      color: var(--hhr-ficha-ink-soft, #4a4a4a); font-size: var(--hhr-ficha-text-lead, 1rem); line-height: 1;
      padding: 0 6px; border-radius: var(--hhr-ficha-button-radius, 6px); }
    .more:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); color: var(--hhr-ficha-action, #285f59); }
    ul { list-style: none; margin: 0; padding: 0 0 6px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    li { display: grid; gap: 1px; padding: 6px 12px; cursor: pointer; }
    li[aria-selected="true"], li:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    li strong { font-weight: var(--hhr-ficha-weight-strong, 600); font-size: var(--hhr-ficha-text-body, .8125rem); }
    li span { color: var(--hhr-ficha-muted, #666); font-size: var(--hhr-ficha-text-meta, .75rem);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    li.empty { color: var(--hhr-ficha-muted, #666); cursor: default; background: none; }
    .more-menu { display: grid; padding: 4px; border-block-start: 1px solid var(--hhr-ficha-line-soft, #e1e9e6);
      background: var(--hhr-ficha-rail, #f7f9f8); }
    .more-menu button { border: 0; background: none; text-align: start; color: var(--hhr-ficha-action, #285f59);
      font-size: var(--hhr-ficha-text-meta, .75rem); padding: 6px 8px; border-radius: var(--hhr-ficha-button-radius, 6px); }
    .more-menu button:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    .more-menu button:focus-visible { outline-offset: -2px; }
    .chip { position: fixed; z-index: 2147482999; inline-size: var(--hhr-ficha-control-small, 24px);
      block-size: var(--hhr-ficha-control-small, 24px); display: grid; place-items: center; padding: 0;
      border: 0; border-radius: var(--hhr-ficha-button-radius, 6px);
      background: color-mix(in srgb, var(--hhr-ficha-surface, #fff) 92%, transparent);
      color: var(--hhr-ficha-ink-soft, #4a4a4a); opacity: .82; }
    .chip:hover { opacity: 1; background: var(--hhr-ficha-action-hover, #e8f2ef); color: var(--hhr-ficha-action, #285f59); }
    .chip svg { inline-size: 15px; block-size: 15px; fill: none; stroke: currentColor; stroke-width: 1.7;
      stroke-linecap: round; stroke-linejoin: round; }
    @media print { .panel, .chip { display: none; } }
  `;
  const manager = base + `
    dialog { inline-size: min(56rem, 96vw); block-size: min(36rem, 90dvh); padding: 0;
      border: 1px solid var(--hhr-ficha-line, #dce5e2); border-radius: var(--hhr-ficha-radius, 8px);
      background: var(--hhr-ficha-surface, #fff); color: var(--hhr-ficha-ink, #212121);
      box-shadow: var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%)); }
    dialog.simple {
      inline-size: min(44rem, 94vw); block-size: min(25rem, 88dvh);
      &.first { inline-size: min(31rem, 94vw); }
      &.first .body { grid-template-columns: minmax(0, 1fr); }
      &.first aside { display: none; }
      .frame { grid-template-rows: auto minmax(0, 1fr); }
      .unlink-account { color: var(--hhr-ficha-muted, #666); }
      header .close { margin-inline-start: 0; }
      header { flex-wrap: wrap; gap: 6px; padding: 10px 12px 10px 16px; }
      .sync { flex: 1; }
      .state { overflow-wrap: anywhere; }
      .link-account, .unlink-account, .remove {
        text-decoration: none; min-block-size: var(--hhr-ficha-control, 28px);
        border-radius: var(--hhr-ficha-button-radius, 6px); padding: 4px 8px;
      }
      .link-account { background: var(--hhr-ficha-band, #f2f6f4); }
      .link-account:hover:not(:disabled), .unlink-account:hover:not(:disabled) {
        background: var(--hhr-ficha-action-hover, #e8f2ef);
      }
      .body { grid-template-columns: min(13rem, 32vw) minmax(0, 1fr); padding: 0; }
      .own, .toolbar, .preview { display: none; }
      aside { display: flex; flex-direction: column; min-inline-size: 0; background: var(--hhr-ficha-rail, #f7f9f8);
        border-inline-end: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); padding: 12px 10px; gap: 8px; }
      .templates { flex: 1; overscroll-behavior: contain; scrollbar-width: thin; }
      .templates button { overflow-wrap: anywhere; line-height: 1.4; }
      .templates button[aria-current="true"] { font-weight: 600; color: var(--hhr-ficha-action, #285f59); }
      .templates .empty { padding: 8px; color: var(--hhr-ficha-muted, #666);
        font-size: var(--hhr-ficha-text-meta, .75rem); }
      .new { order: -1; margin: 0; min-block-size: var(--hhr-ficha-control-large, 32px);
        background: var(--hhr-ficha-surface, #fff); }
      .new:hover:not(:disabled), .new.active { background: var(--hhr-ficha-action-hover, #e8f2ef); }
      .new::before, .save::before, .remove::before { content: ''; display: inline-block; vertical-align: -2px;
        inline-size: 14px; block-size: 14px; margin-inline-end: 5px; background: currentColor;
        mask: var(--hhr-icon-note-add) center / contain no-repeat; }
      .save::before { mask-image: var(--hhr-icon-check); }
      .remove::before { mask-image: var(--hhr-icon-delete); }
      .remove { color: var(--hhr-ficha-muted, #666); }
      .remove:hover:not(:disabled) { color: var(--hhr-ficha-alarm, #c62828); background: var(--hhr-ficha-rail, #f7f9f8); }
      :is(.unlink-account, .remove):disabled { color: var(--hhr-ficha-disabled, #98a39f); cursor: default; }
      .editor { grid-template-rows: auto minmax(0, 1fr) auto; padding: 12px 16px; gap: 10px; min-inline-size: 0; }
      .editor input[name="title"] { min-inline-size: 0; padding: 8px 4px; }
      .editor input[name="title"]:focus-visible { border-color: var(--hhr-ficha-focus, #086b63);
        outline: 2px solid var(--hhr-ficha-focus, #086b63); outline-offset: 1px; }
      .text { min-block-size: 0; overscroll-behavior: contain; scrollbar-width: thin; }
      .actions { flex-wrap: wrap; }
      .message { flex: 1; min-inline-size: 5rem; line-height: 1.35; }
      .message:empty { display: none; }
      .save { min-block-size: var(--hhr-ficha-control-large, 32px); }
      .save:disabled { opacity: .65; cursor: wait; }
    }
    dialog[open].linking {
      inline-size:min(27rem,94vw); block-size:fit-content; max-block-size:88dvh;
      .frame { block-size:auto; grid-template-rows:auto auto; }
      .body { grid-template-columns:minmax(0,1fr); }
      aside, .link-account, .unlink-account, .sync { display:none; }
      header .close { margin-inline-start:auto; }
      .login-pane { padding:16px; display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }
      .login-pane p { margin:0 0 4px; width:100%; line-height:1.5; }
    }
    dialog::backdrop { background: var(--hhr-ficha-veil, rgb(17 38 34 / 32%)); }
    dialog[open][data-hhr-win-moved="1"] {
      margin: 0; inset-inline-start: var(--hhr-win-x); inset-block-start: var(--hhr-win-y); inset-inline-end: auto; inset-block-end: auto;
    }
    header[data-hhr-win-handle="1"] { cursor: grab; touch-action: none; }
    header[data-hhr-win-grabbing="1"] { cursor: grabbing; }
    header[data-hhr-win-handle="1"] :is(button, a[href], input) { cursor: pointer; }
    .frame { position: relative; display: grid; grid-template-rows: auto 1fr; block-size: 100%;
      font-size: var(--hhr-ficha-text-body, .8125rem); }
    header { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 10px 16px;
      border-block-end: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); background: var(--hhr-ficha-surface, #fff); }
    header h2 { margin: 0; font-size: var(--hhr-ficha-text-title, .9375rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      color: var(--hhr-ficha-ink, #212121); }
    .sync { display: inline-flex; align-items: center; gap: 6px; color: var(--hhr-ficha-attention-ink, #7a4510);
      font-size: var(--hhr-ficha-text-meta, .75rem); }
    .sync .state { overflow-wrap: anywhere; }
    .sync .dot { inline-size: 7px; block-size: 7px; border-radius: 50%; background: var(--hhr-ficha-disabled, #98a39f); }
    .sync[data-state="synced"] .dot { background: var(--hhr-ficha-accent, #31877c); }
    .sync:is([data-state="pending"], [data-state="expired"]) .dot { background: var(--hhr-ficha-flag, #b5793f); }
    .link { border: 0; background: none; min-block-size: var(--hhr-ficha-control-small, 24px); padding: 2px 4px;
      color: var(--hhr-ficha-action, #285f59); font-size: var(--hhr-ficha-text-meta, .75rem);
      font-weight: var(--hhr-ficha-weight-strong, 600); text-decoration: underline;
      text-decoration-color: var(--hhr-ficha-button-line, #c4d8d1); text-underline-offset: 3px; }
    .link:hover:not(:disabled) { text-decoration-color: currentColor; }
    .link:disabled { color: var(--hhr-ficha-disabled, #98a39f); text-decoration: none; cursor: default; }
    header .link-account { margin-inline-start: auto; }
    .close { margin-inline-start: auto; display: inline-flex; align-items: center; justify-content: center;
      inline-size: var(--hhr-ficha-control, 28px); block-size: var(--hhr-ficha-control, 28px); border: 0; background: none;
      color: var(--hhr-ficha-ink-soft, #4a4a4a); padding: 0; border-radius: var(--hhr-ficha-button-radius, 6px); }
    .close:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); color: var(--hhr-ficha-action, #285f59); }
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
      .close::before, .insert::after, :is(.own, .preview) summary::before, .insert-menu summary::after,
      dialog.simple :is(.new, .save, .remove)::before {
        forced-color-adjust: none; background: ButtonText; }
    }
    .body { display: grid; grid-template-columns: 15rem minmax(0, 1fr); min-block-size: 0; padding-block-start: 10px; }
    aside { display: grid; grid-template-rows: auto 1fr auto auto auto; gap: 4px; min-block-size: 0; padding: 0 10px 12px 12px; }
    aside input { padding: 6px 10px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1);
      border-radius: var(--hhr-ficha-button-radius, 6px); font-size: var(--hhr-ficha-text-body, .8125rem);
      background: var(--hhr-ficha-surface, #fff); }
    aside ul { list-style: none; margin: 0; padding: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    aside li button { inline-size: 100%; text-align: start; border: 0; background: none; padding: 7px 10px;
      border-radius: var(--hhr-ficha-button-radius, 6px); color: inherit; }
    aside li button[aria-current="true"], aside li button:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    aside li button:focus-visible { outline-offset: -2px; }
    aside .new { margin-block-start: 4px; }
    aside .unlink-account { justify-self: start; color: var(--hhr-ficha-muted, #666); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .own summary { padding: 6px 10px; color: var(--hhr-ficha-ink-soft, #4a4a4a); font-size: var(--hhr-ficha-text-meta, .75rem);
      cursor: pointer; list-style: none; }
    :is(.own, .preview) summary::before { margin-inline-end: 4px; mask-image: var(--hhr-icon-chevron-right); }
    :is(.own, .preview)[open] summary::before { mask-image: var(--hhr-icon-chevron-down); }
    .own .link { margin: 2px 10px; }
    section { min-block-size: 0; padding: 0 18px 14px 8px; }
    .editor { display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto auto; gap: 8px; }
    .editor input[name="title"] { border: 0; border-block-end: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); border-radius: 0;
      padding: 6px 2px; font-size: var(--hhr-ficha-text-title, .9375rem); font-weight: var(--hhr-ficha-weight-strong, 600);
      color: var(--hhr-ficha-ink, #212121); background: none; }
    .toolbar { display: flex; align-items: center; gap: 10px; }
    .insert { border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); background: var(--hhr-ficha-surface, #fff);
      color: var(--hhr-ficha-action, #285f59); border-radius: var(--hhr-ficha-button-radius, 6px);
      min-block-size: var(--hhr-ficha-button, 26px); padding: 4px 10px;
      font-size: var(--hhr-ficha-text-meta, .75rem); font-weight: var(--hhr-ficha-weight-strong, 600); }
    .insert:hover:not(:disabled) { background: var(--hhr-ficha-action-hover, #e8f2ef);
      border-color: var(--hhr-ficha-button-line-hover, #9dbfb5); }
    .kind { color: var(--hhr-ficha-muted, #666); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .text { min-block-size: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 10px 12px;
      border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); border-radius: var(--hhr-ficha-button-radius, 6px);
      background: var(--hhr-ficha-surface, #fff); line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere;
      font-size: var(--hhr-ficha-text-body, .8125rem); }
    .text:empty::before { content: attr(data-placeholder); color: var(--hhr-ficha-muted, #666); }
    .pill { display: inline-block; padding: 0 7px; margin: 0 1px; border-radius: var(--hhr-ficha-radius-pill, 999px);
      background: var(--hhr-ficha-action-hover, #e8f2ef); color: var(--hhr-ficha-action, #285f59);
      font-size: var(--hhr-ficha-text-meta, .75rem); line-height: 1.55; font-weight: var(--hhr-ficha-weight-strong, 600);
      white-space: nowrap; user-select: all; }
    .preview summary { color: var(--hhr-ficha-ink-soft, #4a4a4a); font-size: var(--hhr-ficha-text-meta, .75rem);
      cursor: pointer; list-style: none; }
    .preview-text { margin-block-start: 6px; max-block-size: 10rem; overflow: auto; overscroll-behavior: contain;
      scrollbar-width: thin; padding: 8px 12px; border-radius: var(--hhr-ficha-button-radius, 6px);
      background: var(--hhr-ficha-band, #f2f6f4); white-space: pre-wrap; font-size: var(--hhr-ficha-text-body, .8125rem); }
    .actions { display: flex; gap: 8px; align-items: center; justify-content: flex-end; }
    .actions .remove { margin-inline-end: auto; }
    .primary { min-block-size: var(--hhr-ficha-control-large, 32px); border-radius: var(--hhr-ficha-button-radius, 6px);
      padding: 6px 14px; font-weight: var(--hhr-ficha-weight-strong, 600); font-size: var(--hhr-ficha-text-body, .8125rem);
      border: 1px solid var(--hhr-ficha-action, #285f59); background: var(--hhr-ficha-action, #285f59);
      color: var(--hhr-ficha-surface, #fff); }
    .primary:hover:not(:disabled) { background: var(--hhr-ficha-action-fill-hover, #1f4d48);
      border-color: var(--hhr-ficha-action-fill-hover, #1f4d48); }
    .primary:disabled { background: var(--hhr-ficha-line-soft, #e1e9e6); border-color: var(--hhr-ficha-line-soft, #e1e9e6);
      color: var(--hhr-ficha-disabled, #98a39f); cursor: default; }
    .secondary { min-block-size: var(--hhr-ficha-control, 28px); border-radius: var(--hhr-ficha-button-radius, 6px);
      padding: 5px 12px; font-weight: var(--hhr-ficha-weight-strong, 600); font-size: var(--hhr-ficha-text-meta, .75rem);
      border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); background: transparent;
      color: var(--hhr-ficha-action, #285f59); }
    .secondary:hover:not(:disabled) { background: var(--hhr-ficha-action-hover, #e8f2ef);
      border-color: var(--hhr-ficha-button-line-hover, #9dbfb5); }
    .secondary:disabled { color: var(--hhr-ficha-disabled, #98a39f); border-color: var(--hhr-ficha-line-soft, #e1e9e6);
      cursor: default; }
    .link.danger { color: var(--hhr-ficha-alarm, #c62828);
      text-decoration-color: color-mix(in srgb, var(--hhr-ficha-alarm, #c62828) 45%, transparent); }
    .message { color: var(--hhr-ficha-action, #285f59); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .message[data-tone="error"] { color: var(--hhr-ficha-alarm, #c62828); }
    .login-pane, .patient-pane { display: block; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    .empty { padding: 8px 10px; color: var(--hhr-ficha-muted, #666); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .insert-menu { position: fixed; z-index: 3; inline-size: min(20rem, calc(100vw - 16px));
      max-block-size: min(24rem, calc(100dvh - 16px)); overflow: auto; overscroll-behavior: contain;
      scrollbar-width: thin; padding: 4px; border: 1px solid var(--hhr-ficha-line, #dce5e2);
      border-radius: var(--hhr-ficha-radius, 8px); background: var(--hhr-ficha-surface, #fff);
      box-shadow: var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%)); }
    .insert-menu summary { padding: 7px 10px; border-radius: var(--hhr-ficha-button-radius, 6px);
      font-weight: var(--hhr-ficha-weight-strong, 600); font-size: var(--hhr-ficha-text-body, .8125rem);
      cursor: pointer; list-style: none; }
    .insert-menu summary::after { float: inline-end; margin-block-start: 2px; color: var(--hhr-ficha-muted, #666);
      mask-image: var(--hhr-icon-chevron-right); }
    .insert-menu details[open] summary::after { mask-image: var(--hhr-icon-chevron-down); }
    .insert-menu summary:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    .insert-item { display: block; inline-size: 100%; text-align: start; border: 0; background: none; padding: 6px 10px 6px 20px;
      border-radius: var(--hhr-ficha-button-radius, 6px); font-size: var(--hhr-ficha-text-body, .8125rem);
      color: var(--hhr-ficha-ink, #212121); }
    .insert-item:hover { background: var(--hhr-ficha-action-hover, #e8f2ef); }
    .insert-menu :is(summary, .insert-item):focus-visible { outline-offset: -2px; }
    .insert-item.create { color: var(--hhr-ficha-action, #285f59); font-weight: var(--hhr-ficha-weight-strong, 600); }
    .insert-item.choice { display: inline-block; inline-size: auto; padding: 3px 8px; margin: 2px;
      border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); border-radius: var(--hhr-ficha-radius-pill, 999px);
      font-size: var(--hhr-ficha-text-meta, .75rem); }
    .insert-form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 10px 8px 20px;
      color: var(--hhr-ficha-muted, #666); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .insert-form :is(select, input) { padding: 4px 6px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1);
      border-radius: var(--hhr-ficha-button-radius, 6px); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .insert-form button { min-block-size: var(--hhr-ficha-control-small, 24px);
      border: 1px solid var(--hhr-ficha-button-line, #c4d8d1); background: var(--hhr-ficha-surface, #fff);
      color: var(--hhr-ficha-action, #285f59); border-radius: var(--hhr-ficha-button-radius, 6px); padding: 3px 8px;
      font-size: var(--hhr-ficha-text-meta, .75rem); }
    .insert-form button:hover:not(:disabled) { background: var(--hhr-ficha-action-hover, #e8f2ef);
      border-color: var(--hhr-ficha-button-line-hover, #9dbfb5); }
    .insert-form .choices { flex-basis: 100%; }
    .back { margin-block-end: 8px; }
    .hint { margin: 0 0 10px; color: var(--hhr-ficha-ink-soft, #4a4a4a); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .patient-field { display: grid; grid-template-columns: 11rem minmax(0, 1fr) auto; gap: 4px 14px; align-items: center; padding: 9px 0;
      border-block-end: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); }
    .patient-field .controls { display: flex; gap: 8px; align-items: center; }
    .patient-field .controls input { flex: 1; max-inline-size: 24rem; }
    .patient-field strong { display: block; font-size: var(--hhr-ficha-text-body, .8125rem); font-weight: var(--hhr-ficha-weight-strong, 600); }
    .patient-field .original { color: var(--hhr-ficha-ink, #212121); font-size: var(--hhr-ficha-text-meta, .75rem); overflow-wrap: anywhere; }
    .patient-field input { padding: 6px 8px; border: 1px solid var(--hhr-ficha-button-line, #c4d8d1);
      border-radius: var(--hhr-ficha-button-radius, 6px); font-size: var(--hhr-ficha-text-meta, .75rem); }
    .patient-field .mine { margin-inline-start: 8px; padding: 0 6px; border-radius: var(--hhr-ficha-radius-pill, 999px);
      background: var(--hhr-ficha-attention-band, #fbeedd); color: var(--hhr-ficha-attention-ink, #7a4510);
      font-size: var(--hhr-ficha-text-tag, .6875rem); font-weight: var(--hhr-ficha-weight-strong, 600); }
    .patient-field .controls .link { font-size: var(--hhr-ficha-text-meta, .75rem); }
    @media (max-width: 600px) {
      .body, dialog.simple .body { grid-template-columns: minmax(0, 1fr); }
      aside, dialog.simple aside { max-block-size: 36%; border-inline-end: 0;
        border-block-end: 1px solid var(--hhr-ficha-line-soft, #e1e9e6); }
      section { padding: 10px 14px 12px; }
      .patient-field { grid-template-columns: minmax(0, 1fr); }
      .patient-field .controls { flex-wrap: wrap; }
    }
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
    .confirm-actions button { min-block-size: var(--hhr-ficha-control-large, 32px); padding: 0 12px; border: 1px solid transparent;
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
