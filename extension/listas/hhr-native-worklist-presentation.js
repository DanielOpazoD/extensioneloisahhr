/** Compact the busy Eloísa worklists without replacing their native rows or controls. */
(() => {
  'use strict';
  const marked = 'data-hhr-compact-worklist';
  const complete = 'data-hhr-complete-worklist';
  const styleId = 'hhr-native-worklist-styles';
  // Match the native result heading that belongs to the table. Tabs, menus and
  // drawers can be hidden or remounted independently of the underlying list.
  const headings = {
    '/dashboard/encounter-list': /^(?:Resultados de b[uú]squeda (?:no asignados|pacientes asignados|pacientes con alta)|Mis pacientes de interconsulta en .+?)\s*\((\d+)\)$/i,
    '/dashboard/encounter-list-nurse': /^(?:Pacientes hospitalizados|Resultados de b[uú]squeda (?:ingresos|con novedad|sin novedad|alta))\s*\((\d+)\)$/i,
  };
  const overlay = 'dialog,[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],.MuiDrawer-root,.MuiPopover-root';
  const tableSelector = '.MuiTableContainer-root > table';
  const markedSelector = `table[${marked}],table[${complete}]`;
  // The Paper around the search of a worklist, marked by this view (data-hhr-worklist-search). As a :has() of
  // every Paper, the sheet looked through each card of every Eloísa page, the ficha too, for that field. The id
  // in :is() is never a Paper: it keeps the weight of the :has() it replaced.
  const filters = '.MuiPaper-root:is([data-hhr-worklist-search], #search-encounter-list)';
  const drawers = '.MuiDrawer-paperAnchorLeft, .MuiDrawer-anchorLeft .MuiDrawer-paper';
  const tableScope = '#search-encounter-list,[role="tablist"],[role="tabpanel"],.MuiTableContainer-root,header.MuiAppBar-root';
  const nodeAffects = (nodes, selector, ignored) => {
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (node.nodeType === Node.ELEMENT_NODE && (!ignored || !node.matches(ignored)) &&
          (node.matches(selector) || node.querySelector(selector))) {
        return true;
      }
    }
    return false;
  };
  const affects = (records, selector, ignored) => {
    for (let i = 0; i < records.length; i += 1) {
      const { target, addedNodes, removedNodes } = records[i];
      const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      if (ignored && element?.closest(ignored)) continue;
      if (element?.closest(selector)) return true;
      if (nodeAffects(addedNodes, selector, ignored) || nodeAffects(removedNodes, selector, ignored)) return true;
    }
    return false;
  };
  // The native family-information button uses the same Announcement glyph for pending and idle requests.
  const announcementPath = 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m-7 9h-2V5h2zm0 4h-2v-2h2z';
  const carePlanLabel = 'Ejecución de cuidados';
  const unassignedDoctor = /^(?:sin asignaci[oó]n|sin asignar|no asignad[oa]|sin m[eé]dico(?:\s+tratante)?|-|—)$/i;
  const activeDrawerKey = pathname => {
    const clean = String(pathname || '').replace(/\/+$/, '');
    if (/^\/dashboard\/encounter-list-nurse(?:\/|$)/.test(clean)) return 'care';
    if (/^\/dashboard\/encounter-list(?:\/|$)/.test(clean)) return 'worklist';
    if (/^\/dashboard\/care-plan-execute(?:\/|$)/.test(clean)) return 'plan';
    if (/^\/dashboard\/reports(?:\/|$)/.test(clean)) return 'reports';
    return '';
  };
  const drawerItems = [
    ['worklist', /^lista de trabajo médico$/i, 'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12h8m-8 4h6'],
    ['care', /^gestión de cuidados$/i, 'M12 20s-8-5-8-11a4.5 4.5 0 018-3 4.5 4.5 0 018 3c0 6-8 11-8 11z M9 12h6m-3-3v6'],
    ['plan', /^ejecución (?:de cuidados|(?:del? )?plan de cuidados)$/i, 'M3 6l2 2 3-4m2 3h11M3 14l2 2 3-4m2 3h11'],
    ['reports', /^informes$/i, 'M5 3h10l4 4v14H5z M14 3v5h5M8 16v-3m4 3v-6m4 6v-4'],
    ['beds', /^gestión de camas$/i, 'M3 4v16m18-8v8M3 16h18v-4H9v4m1-8h7a4 4 0 014 4M4 9h4v3H4z'],
  ];
  const drawerIcons = drawerItems.map(([key, , path]) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
    return `[data-hhr-menu-icon="${key}"]::before { --hhr-menu-icon:url("data:image/svg+xml,${encodeURIComponent(svg)}"); }`;
  }).join('\n');
  const css = `
    @media screen {
      .MuiBox-root:is([data-hhr-worklist-search="box"], #search-encounter-list)[data-hhr-worklist-search-state~="panel"] { row-gap:6px; }
      ${filters}:not([data-hhr-worklist-filterbar])[data-hhr-worklist-search-state~="has-panel"] { block-size:auto; min-block-size:48px; padding-block:4px; }
      [role="tabpanel"] [data-hhr-worklist-before~="results"] { display:none; }
      [role="tabpanel"] [data-hhr-worklist-before~="referrals"] { padding-block:4px; }
      table[${marked}] > tbody > tr > td button[data-hhr-worklist-announcement] { display:none; }
      table[${marked}] > tbody > tr:is(:hover,:focus-within) > :is(td,th) { background-color:var(--hhr-ficha-action-hover, #e8f2ef) !important; }
      table[${marked}] tr[data-hhr-returned-row] > :first-child { box-shadow:inset 3px 0 var(--hhr-ficha-accent, #31877c); }
      .hhr-location-service,.hhr-location-bed { display:block; }
      .hhr-location-service { font-weight:400; color:var(--hhr-ficha-muted, #666); }
      .hhr-location-bed { font-weight:var(--hhr-ficha-weight-strong, 600); color:var(--hhr-ficha-ink, #212121); }
      [data-hhr-patient-name-row] > :nth-child(2) { color:var(--hhr-ficha-ink, #212121); font-weight:var(--hhr-ficha-weight-strong, 600); }
      table[${marked}] td:nth-child(2) .MuiTypography-root { overflow-wrap:anywhere; }
      /* In medical discharges Rayen caps this cell at 150px. Keep status chips
         in normal text flow so they wrap after the name instead of squeezing it. */
      table[${marked}] td[data-hhr-patient-cell~="discharge"] {
        width:clamp(12rem,18vw,17rem); min-width:12rem; max-width:none;
        [data-hhr-patient-name-row="discharge"] {
          position:relative; display:block; padding-inline-start:calc(var(--hhr-patient-icon-width) + var(--hhr-patient-name-gap));
          > .hhr-patient-sex-icon { position:absolute; inset-inline-start:0; inset-block-start:0; width:var(--hhr-patient-icon-width); }
          > :nth-child(2) { display:inline; margin-inline-end:4px; white-space:normal; overflow-wrap:break-word; word-break:normal; }
          > .MuiChip-root { display:inline-flex; vertical-align:middle; margin-inline:0 4px !important; }
        }
      }
      /* Both lists give the patient column room for a full name plus its independent «Nuevo» badge,
         breaking between words and never mid-word. Small screens keep native widths and sideways scroll. */
      @media (min-width:900px) {
        table[${marked}] td[data-hhr-patient-cell~="plain"] {
          width:clamp(16.5rem,22vw,22rem); min-width:16.5rem; max-width:none;
        }
      }
      table[${marked}] td[data-hhr-patient-cell] [data-hhr-patient-name-row=""] > :nth-child(2) {
        min-width:0; overflow-wrap:break-word; word-break:normal;
      }
      td[data-hhr-worklist-doctor] { width:136px; max-width:136px; }
      td[data-hhr-worklist-doctor] :is(.MuiFormControl-root,select) { box-sizing:border-box; width:100%; min-width:0; max-width:136px; }
      td[data-hhr-worklist-doctor] .MuiSelect-select { overflow:hidden; text-overflow:ellipsis; }
      td[data-hhr-worklist-doctor] [data-hhr-doctor-name] { font-size:0; letter-spacing:0; }
      td[data-hhr-worklist-doctor] [data-hhr-doctor-name]::after { content:attr(data-hhr-doctor-name) / ''; font-size:.8125rem; }
      :is(td[data-hhr-worklist-doctor][data-hhr-doctor-unassigned],
        td[data-hhr-worklist-doctor] [data-hhr-doctor-unassigned]:not(select)) {
        font-size:0; letter-spacing:0;
      }
      :is(td[data-hhr-worklist-doctor][data-hhr-doctor-unassigned],
        td[data-hhr-worklist-doctor] [data-hhr-doctor-unassigned]:not(select))::after {
        content:'—' / ''; color:var(--hhr-ficha-muted, #666);
        font-size:var(--hhr-ficha-text-body,.8125rem); font-weight:400;
      }
      tr:is(:hover,:focus-within) td[data-hhr-doctor-unassigned-cell] [data-hhr-doctor-unassigned]:not(select)::after,
      tr:is(:hover,:focus-within) td[data-hhr-doctor-unassigned-cell][data-hhr-doctor-unassigned]::after {
        color:var(--hhr-ficha-muted, #666);
      }
      td[data-hhr-doctor-unassigned-cell]:is(:hover,:focus-within) [data-hhr-doctor-unassigned]:not(select)::after {
        color:var(--hhr-ficha-action,#285f59);
      }
      td[data-hhr-doctor-unassigned-cell] select[data-hhr-doctor-unassigned]:not(:hover,:focus) {
        color:var(--hhr-ficha-muted, #666);
      }
      @media (hover:hover) and (pointer:fine) {
        td[data-hhr-doctor-unassigned-cell] .MuiSelect-icon { opacity:0; }
        tr:is(:hover,:focus-within) td[data-hhr-doctor-unassigned-cell] .MuiSelect-icon { opacity:.6; }
        td[data-hhr-doctor-unassigned-cell]:is(:hover,:focus-within) .MuiSelect-icon {
          opacity:1; color:var(--hhr-ficha-action,#285f59);
        }
        @media (prefers-reduced-motion:no-preference) {
          td[data-hhr-doctor-unassigned-cell] .MuiSelect-icon {
            transition:opacity var(--hhr-motion-fast,120ms) var(--hhr-motion-ease,cubic-bezier(.2, 0, 0, 1)),
              color var(--hhr-motion-fast,120ms) var(--hhr-motion-ease,cubic-bezier(.2, 0, 0, 1));
          }
        }
      }
      @media (hover:none) { td[data-hhr-doctor-unassigned-cell] .MuiSelect-icon { opacity:.5; } }
      @media (forced-colors:active) { td[data-hhr-doctor-unassigned-cell] .MuiSelect-icon { opacity:1; } }
      table[${marked}] td :is(.MuiChip-root[data-hhr-discharge-chip],.MuiChip-root[data-hhr-new-patient-chip]),
      table[${marked}] :is([data-hhr-discharge-chip],[data-hhr-new-patient-chip]) {
        box-sizing:border-box; border:1px solid transparent; padding:0;
        background:var(--hhr-ficha-complete-band,#e8f3ee); color:var(--hhr-ficha-complete-ink,#225a45);
        border-radius:var(--hhr-ficha-radius-small,4px); min-block-size:var(--hhr-ficha-tag-height,18px);
        block-size:var(--hhr-ficha-tag-height,18px); inline-size:fit-content; flex:none; white-space:nowrap;
        font:var(--hhr-ficha-weight-strong,600) var(--hhr-ficha-text-tag,.6875rem)/1.2 var(--hhr-ficha-sans,system-ui);
        .MuiChip-label { padding:0 var(--hhr-ficha-tag-inset,6px); text-box:trim-both cap alphabetic; }
      }
      [data-hhr-patient-name-row] :is([data-hhr-discharge-chip],[data-hhr-new-patient-chip]) { align-self:center; }
      table[${marked}] td .MuiChip-root[data-hhr-discharge-chip],
      table[${marked}] [data-hhr-discharge-chip] { border-color:#b9d6c8; }
      td[data-hhr-worklist-doctor] .MuiOutlinedInput-root:not(:hover,:focus-within) fieldset { border-color:transparent; }
      td[data-hhr-worklist-doctor] .MuiFormControl-root:not(:focus-within) .MuiInputLabel-shrink { opacity:0; }
      td[data-hhr-worklist-doctor] select:not(:hover,:focus) { border-color:transparent; background-color:transparent; }
      .hhr-patient-name-line { display:flex; align-items:center; gap:3px; }
      td[data-hhr-patient-cell] { --hhr-patient-icon-width:16px; --hhr-patient-name-gap:6px; }
      [data-hhr-patient-name-row] {
        display:flex; align-items:center; column-gap:var(--hhr-patient-name-gap);
        min-block-size:var(--hhr-ficha-tag-height,18px);
      }
      [data-hhr-patient-name-row] > * + * { margin-inline-start:0 !important; }
      .hhr-patient-sex-icon {
        display:grid; place-items:center; flex:0 0 var(--hhr-patient-icon-width);
      }
      td[data-hhr-patient-cell] button[data-hhr-copy-run],
      td[data-hhr-patient-cell] [data-hhr-patient-identifier],
      td[data-hhr-patient-cell] [data-hhr-discharge-chip]:not([data-hhr-patient-name-row] *) {
        margin-inline-start:calc(var(--hhr-patient-icon-width) + var(--hhr-patient-name-gap));
      }
      [data-hhr-patient-identifier] { display:block; }
      button[data-hhr-copy-run] {
        display:block; box-sizing:border-box; min-block-size:var(--hhr-ficha-control-small, 24px); min-inline-size:var(--hhr-ficha-control-small, 24px);
        border:0; padding:1px 3px 1px 0; border-radius:var(--hhr-ficha-radius-small, 4px); background:transparent;
        color:var(--hhr-ficha-ink-soft, #4a4a4a); font:inherit; font-size:.94em; font-variant-numeric:tabular-nums; cursor:copy;
      }
      button[data-hhr-copy-run]:is(:hover,:focus-visible) { color:var(--hhr-ficha-action, #285f59); text-decoration:underline; text-underline-offset:2px; }
      button[data-hhr-copy-run]:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:2px; }
      [data-hhr-patient-novelty] {
        box-sizing:border-box; display:inline-grid; place-items:center; flex:none; margin:-3px 0;
        width:var(--hhr-ficha-control-small, 24px); height:var(--hhr-ficha-control-small, 24px);
        border:3px solid transparent; background-clip:padding-box; border-radius:var(--hhr-ficha-radius-pill, 999px);
        color:var(--hhr-ficha-attention-ink, #7a4510); background:var(--hhr-ficha-attention-band, #fbeedd);
      }
      a[data-hhr-patient-novelty]:hover { background:color-mix(in srgb, var(--hhr-ficha-flag, #b5793f) 24%, var(--hhr-ficha-surface, #fff)); }
      a[data-hhr-patient-novelty]:focus-visible { outline:2px solid var(--hhr-ficha-attention-ink, #7a4510); outline-offset:0; }
      a[data-hhr-novelty-kind="indication"] { color:#0d6378; background:#e0f3f6; }
      a[data-hhr-novelty-kind="indication"]:hover { background:#c2e7ee; }
      a[data-hhr-novelty-kind="evolution"] { color:#65478b; background:#eee7f8; }
      a[data-hhr-novelty-kind="evolution"]:hover { background:#dfd1f1; }
      button[data-hhr-edit-episode] { opacity:0; display:inline-grid; place-items:center; flex:none;
        inline-size:25px; block-size:25px; border:0; border-radius:var(--hhr-ficha-radius-small, 4px); padding:2px;
        background:transparent; color:var(--hhr-ficha-action, #285f59); cursor:pointer; }
      tr:is(:hover,:focus-within) button[data-hhr-edit-episode], button[data-hhr-edit-episode]:focus-visible { opacity:1; }
      button[data-hhr-edit-episode]:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:1px; }
      @media (hover:none) { button[data-hhr-edit-episode] { opacity:1; } }
      [data-hhr-menu-icon]::before {
        content:""; flex:none; width:16px; height:16px; background:var(--hhr-ficha-accent, #31877c);
        -webkit-mask:var(--hhr-menu-icon) center / contain no-repeat;
        mask:var(--hhr-menu-icon) center / contain no-repeat;
      }
      @media (forced-colors:active) { [data-hhr-menu-icon]::before { forced-color-adjust:none; background:CanvasText; } }
      ${drawerIcons}
      .MuiBox-root:is([data-hhr-worklist-search="box"], #search-encounter-list)[data-hhr-worklist-search-state~="hosp"] {
        row-gap:8px;
      }
      #discharge-action-button .MuiMenu-paper { max-inline-size:min(270px, calc(100vw - 32px)); }
      #discharge-action-button .MuiMenu-list { padding:4px; }
      #discharge-action-button .MuiMenuItem-root {
        min-height:34px; padding:6px 9px; border-radius:var(--hhr-ficha-button-radius, 6px); font-size:.8125rem;
        line-height:1.3; white-space:normal;
      }
      /* Both routes keep the filters and tab panels as siblings, including while loading. */
      ${filters}:not([data-hhr-worklist-filterbar])[data-hhr-worklist-search-state~="has-panel"], ${filters} ~ [role="tabpanel"] {
        box-sizing:border-box; inline-size:100%; max-inline-size:clamp(86%, calc(60% + 512px), 100%); margin-inline:auto;
      }
      html[data-hhr-worklist-page="layout"] header.MuiAppBar-root {
        background:#12887b linear-gradient(105deg,#0f7b6e,#12887b); color:white; box-shadow:inset 0 -1px 0 rgb(255 255 255 / 14%);
      }
      [data-hhr-worklist-layout] {
        --hhr-worklist-control-height:28px; display:flex !important; flex-flow:row wrap !important;
        align-items:center; gap:7px 8px !important; padding-block-start:4px;
      }
      [data-hhr-worklist-rail] .MuiTabs-indicator { display:none; }
      [data-hhr-worklist-rail], [data-hhr-worklist-rail] .MuiTabs-root { min-height:var(--hhr-worklist-control-height); }
      [data-hhr-worklist-rail] [role="tab"] {
        min-height:var(--hhr-worklist-control-height); min-width:0; margin-inline-end:2px;
        padding:3px 8px; border:1px solid transparent; border-radius:var(--hhr-ficha-button-radius, 6px);
        color:var(--hhr-ficha-ink-soft, #4a4a4a); background:transparent; cursor:pointer;
        font-size:var(--hhr-ficha-text-body, .8125rem); text-transform:none; white-space:normal;
      }
      [data-hhr-worklist-rail] [role="tab"]:hover { background:var(--hhr-ficha-action-hover, #e8f2ef); }
      [data-hhr-worklist-rail] [role="tab"][aria-selected="true"] {
        color:var(--hhr-ficha-action, #285f59); background:var(--hhr-ficha-action-pressed, #dceee9);
        border-color:transparent; font-weight:var(--hhr-ficha-weight-strong, 600);
      }
      [data-hhr-worklist-layout] > * { flex:0 0 100%; min-width:0; }
      [data-hhr-worklist-layout] > [role="tabpanel"] { order:1; }
      [data-hhr-worklist-layout] > #hhr-clinical-operations-bar {
        position:relative; inset:auto; flex:0 0 auto; margin-inline-start:auto;
        z-index:calc(var(--hhr-layer-sticky, 3) + 1);
      }
      [data-hhr-worklist-layout] > [data-hhr-worklist-rail] { flex:0 1 auto; max-width:100%; }
      [data-hhr-worklist-layout] > [data-hhr-worklist-filterbar] {
        flex:0 1 278px; width:auto !important; height:auto !important;
        min-height:var(--hhr-worklist-control-height); padding:0 !important; gap:5px !important; box-sizing:border-box;
        display:flex; align-items:center; background:transparent; box-shadow:none;
        max-inline-size:278px;
      }
      [data-hhr-worklist-filterbar] :is(label[for="search-encounter-list"],#search-encounter-list-label,#select-label-hcp) {
        position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap;
      }
      [data-hhr-worklist-filterbar] .MuiInputBase-root legend { max-width:0 !important; }
      [data-hhr-worklist-filterbar] .MuiInputBase-root {
        height:var(--hhr-worklist-control-height); border-radius:var(--hhr-ficha-button-radius, 6px);
        background:var(--hhr-ficha-surface, #fff); font-size:var(--hhr-ficha-text-body, .8125rem);
      }
      [data-hhr-worklist-filterbar] .MuiOutlinedInput-notchedOutline { border-color:var(--hhr-ficha-button-line, #c4d8d1); }
      [data-hhr-worklist-filterbar] .MuiFormControl-root[data-hhr-filter-field="search"] { flex:0 1 138px; min-width:72px; }
      [data-hhr-worklist-filterbar] .MuiFormControl-root[data-hhr-filter-field="select"] { flex:0 1 94px; min-width:66px; }
      [data-hhr-worklist-filterbar] .MuiInputBase-root[data-hhr-filter-input="search"] { min-width:0; max-inline-size:138px; }
      [data-hhr-worklist-filterbar] #search-encounter-list { box-sizing:border-box; min-width:0; flex:1 1 0; padding-block:3px; }
      [data-hhr-worklist-filterbar] #search-encounter-list::placeholder { color:transparent; }
      [data-hhr-worklist-filterbar] .MuiSelect-select[role="combobox"] { padding-block:3px; padding-inline-start:7px; }
      [data-hhr-worklist-filterbar] #long-button {
        box-sizing:border-box; flex:none; min-width:29px; min-height:var(--hhr-worklist-control-height);
        padding:2px 3px; border:1px solid var(--hhr-ficha-button-line, #c4d8d1); border-radius:var(--hhr-ficha-button-radius, 6px);
        background:var(--hhr-ficha-surface, #fff); color:var(--hhr-ficha-action, #285f59); cursor:pointer;
      }
      [data-hhr-worklist-filterbar] #long-button svg { width:16px; height:16px; }
      [data-hhr-worklist-filterbar] #long-button svg + svg { width:10px; height:10px; }
      [data-hhr-worklist-filterbar] #long-button:hover { background:var(--hhr-ficha-action-hover, #e8f2ef); }
      [data-hhr-worklist-rail] [role="tab"]:focus-visible,
      [data-hhr-worklist-filterbar] #long-button:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:2px; }
      @media(max-width:740px) {
        [data-hhr-worklist-layout] > [data-hhr-worklist-rail] { flex-basis:100%; }
        [data-hhr-worklist-layout] > [data-hhr-worklist-filterbar] { margin-inline-end:0; }
      }
    }
    .hhr-hospitalized-panel { box-sizing:border-box; background:var(--hhr-ficha-surface, #fff); border-radius:var(--hhr-ficha-radius, 8px); padding:10px 12px; }
    .hhr-care-source[hidden] { display:none !important; }
    .hhr-worklist-handoff { text-align:center; }
    .hhr-worklist-handoff button {
      display:inline-grid; place-items:center; vertical-align:middle;
      width:30px; height:var(--hhr-ficha-control, 28px); border:1px solid transparent; border-radius:var(--hhr-ficha-button-radius, 6px);
      background:transparent; color:var(--hhr-ficha-action, #285f59); font-size:1.08rem; cursor:pointer;
    }
    .hhr-worklist-handoff button:is(:hover,:focus-visible) { background:var(--hhr-ficha-action-hover, #e8f2ef); }
    .hhr-worklist-handoff button:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:1px; }
    .hhr-worklist-handoff button[data-hhr-handoff-confirmed] {
      background:var(--hhr-ficha-complete-band, #e8f3ee); border-color:var(--hhr-ficha-button-line, #c4d8d1); font-size:0; }
    .hhr-worklist-handoff button[data-hhr-handoff-confirmed]::after { content:''; inline-size:var(--hhr-ficha-icon, 16px);
      block-size:var(--hhr-ficha-icon, 16px); background:currentColor; mask:var(--hhr-icon-check) center / contain no-repeat; }
    @media (forced-colors:active) { .hhr-worklist-handoff button[data-hhr-handoff-confirmed]::after { forced-color-adjust:none; background:ButtonText; } }
    .hhr-hospitalized-panel .hhr-worklist-activity {
      font-size:var(--hhr-ficha-text-tag, .6875rem); color:var(--hhr-ficha-ink-soft, #4a4a4a); white-space:nowrap; font-variant-numeric:tabular-nums;
    }
    .MuiTableContainer-root[data-hhr-worklist-container] { max-height:none !important; }
    @media screen {
      table[${marked}] > thead > tr > th {
        position:sticky; inset-block-start:var(--hhr-worklist-sticky-top, 0px);
        z-index:var(--hhr-layer-sticky, 3); background:var(--hhr-ficha-table-band, #edf3f0);
      }
      @media (min-width: 900px) { .MuiTableContainer-root[data-hhr-worklist-container] { overflow:visible; } }
      @media (max-width: 899px) {
        .MuiTableContainer-root[data-hhr-worklist-container] { max-height:72dvh !important; }
        table[${marked}] > thead > tr > th { inset-block-start:0; }
      }
      @media (hover:hover) and (pointer:fine) {
        /* Quiet but legible while the row is not pointed at (owner: they barely showed at 22 % opacity): a grey
           at 3.7:1 on white, the green of the action under the pointer. */
        table[${marked}] tr:not(:hover,:focus-within) .hhr-worklist-documents button:not(:disabled) { color:var(--hhr-ficha-muted, #666); }
      }
    }
    table[${complete}] > tfoot[data-hhr-worklist-paginated] { display:none !important; }
    td.hhr-worklist-documents { white-space:nowrap; text-align:center; vertical-align:middle; border-bottom:1px solid var(--hhr-ficha-line-soft, #e1e9e6); }
    .hhr-worklist-documents button { display:inline-grid; place-items:center; width:var(--hhr-ficha-control, 28px); height:var(--hhr-ficha-control, 28px);
      background:transparent; border:0; border-radius:var(--hhr-ficha-button-radius, 6px); color:var(--hhr-ficha-action, #285f59);
      cursor:pointer; vertical-align:middle; }
    .hhr-worklist-documents button:hover, .hhr-worklist-documents button:focus-visible { background:var(--hhr-ficha-action-hover, #e8f2ef); }
    .hhr-worklist-documents button:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:1px; }
    .hhr-worklist-documents button:disabled { opacity:.45; cursor:default; }
    .hhr-worklist-documents svg, [data-hhr-edit-episode] svg { width:16px; height:16px; }
    .hhr-novelty-preview {
      position:fixed; inset:auto; margin:0; box-sizing:border-box; width:min(330px, calc(100vw - 16px));
      max-height:50dvh; overflow:auto; padding:12px; border:1px solid var(--hhr-ficha-line, #dce5e2); border-radius:var(--hhr-ficha-radius, 8px);
      background:var(--hhr-ficha-surface, #fff); color:var(--hhr-ficha-ink, #212121);
      box-shadow:var(--hhr-ficha-floating-shadow, 0 12px 36px rgb(17 38 34 / 18%));
      font:400 var(--hhr-ficha-text-body, .8125rem)/1.42 var(--hhr-ficha-sans, Inter, "Inter Fallback", system-ui, sans-serif);
    }
    .hhr-novelty-preview:popover-open { display:grid; gap:5px; }
    .hhr-novelty-meta { color:var(--hhr-ficha-muted, #666); font-size:var(--hhr-ficha-text-meta, .75rem); }
    .hhr-novelty-preview p { margin:2px 0; overflow-wrap:anywhere; }
    .hhr-novelty-preview a { color:var(--hhr-ficha-action, #285f59); font-weight:var(--hhr-ficha-weight-strong, 600); width:fit-content; }
    .hhr-novelty-preview a:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:2px; border-radius:2px; }
    /* A tab that was open during an extension update can retain the old injected button. */
    [data-hhr-patient-code-action="1"] { display:none !important; }
    table[${marked}] > :is(thead,tbody) > tr > :is(th,td) { padding-inline:clamp(7px, 1vw, 12px) !important; }
    @media screen {
      table[${marked}] > tbody > tr > :is(.hhr-worklist-documents,td[data-hhr-worklist-chart-cell]) {
        width:1%; padding-inline:4px !important; white-space:nowrap; }
    }
    table[${marked}] > thead > tr > th { line-height:1.15 !important; padding-block:4px !important; }
    table[${marked}] > tbody > tr > :is(th,td) { line-height:1.15 !important; padding-block:2px !important; }
    table[${marked}] > tbody > tr > :is(th,td) .MuiTypography-root { line-height:1.15 !important; }
    table[${marked}] > tbody > tr > :is(th,td) .MuiStack-root { row-gap:0 !important; }
    table[${marked}] > tbody > tr > :is(th,td) .MuiStack-root > :not(style) ~ :not(style) {
      margin-block-start:0 !important;
    }
    /* The lists read in the language of the ficha (27-11-2026): its inks and its sizes, read in the ficha's
       tokens. A list had ten inks and seven sizes; it now has the ficha's. Read on the page: headings at
       14 px in black, cells at 14 px, the assignment at 16 px, the identifier in a 3.9:1 grey. */
    @media screen {
      :root {
        table[${marked}] > thead > tr > th, table[${marked}] > thead > tr > th :is(p,span,.MuiTypography-root) {
          /* The list keeps Eloísa's family: a wider one on another platform broke a name onto two lines. */
          color:var(--hhr-ficha-ink-soft) !important; font-size:var(--hhr-ficha-text-meta) !important; font-weight:var(--hhr-ficha-weight-strong) !important; line-height:1.25 !important;
        }
        table[${marked}] > tbody > tr > td:not([data-hhr-doctor-unassigned], .hhr-worklist-activity),
        table[${marked}] > tbody > tr > td:not(.hhr-worklist-activity) :is(p,.MuiTypography-root,.MuiSelect-select):not(
          [data-hhr-doctor-name],[data-hhr-doctor-unassigned]
        ) {
          color:var(--hhr-ficha-ink); font-size:var(--hhr-ficha-text-body) !important;
        }
        table[${marked}] > tbody > tr > td.hhr-worklist-activity,
        table[${marked}] > tbody > tr > td.hhr-worklist-activity :is(p,span,.MuiTypography-root) {
          color:var(--hhr-ficha-ink-soft); font-size:var(--hhr-ficha-text-tag); font-variant-numeric:tabular-nums; white-space:nowrap;
        }
        table[${marked}] > tbody > tr > td.hhr-worklist-activity { width:1%; }
        .hhr-location-service { color:var(--hhr-ficha-muted); font-size:var(--hhr-ficha-text-meta) !important; }
        .hhr-location-bed { color:var(--hhr-ficha-ink); font-weight:var(--hhr-ficha-weight-strong); }
        [data-hhr-patient-name-row] > :nth-child(2) { color:var(--hhr-ficha-ink) !important; font-weight:var(--hhr-ficha-weight-strong) !important; }
        :is(button[data-hhr-copy-run], [data-hhr-patient-identifier]) { color:var(--hhr-ficha-ink-soft) !important; font-size:var(--hhr-ficha-text-meta) !important; }
        button[data-hhr-copy-run]:is(:hover,:focus-visible) { color:var(--hhr-ficha-action) !important; }
      }
      /* The rail and the filters exist only with the layout of the list. */
      [data-hhr-worklist-layout] {
        [data-hhr-worklist-rail] [role="tab"] { color:var(--hhr-ficha-ink-soft); font-size:var(--hhr-ficha-text-body); font-weight:400; }
        [data-hhr-worklist-rail] [role="tab"][aria-selected="true"] {
          color:var(--hhr-ficha-action); background:var(--hhr-ficha-action-pressed); border-color:transparent; font-weight:var(--hhr-ficha-weight-strong);
        }
        [data-hhr-worklist-filterbar] :is(.MuiInputBase-root, #long-button) {
          background:var(--hhr-ficha-surface, #fff); border-color:var(--hhr-ficha-button-line); }
        [data-hhr-worklist-filterbar] .MuiOutlinedInput-notchedOutline { border-color:var(--hhr-ficha-button-line); }
        [data-hhr-worklist-filterbar] #long-button { color:var(--hhr-ficha-action); }
      }
    }
  `;
  const createNoveltyTooltip = () => {
    const selector = '[data-hhr-novelty-help]';
    const tooltip = document.createElement('div');
    tooltip.id = 'hhr-worklist-novelty-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    let anchor;
    const hide = () => {
      anchor?.removeAttribute('aria-describedby');
      anchor = undefined;
      tooltip.remove();
    };
    const position = () => {
      if (!anchor) return;
      if (!anchor.isConnected || !anchor.getClientRects().length) { hide(); return; }
      const box = anchor.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) { hide(); return; }
      const text = anchor.dataset.hhrNoveltyHelp;
      if (tooltip.textContent !== text) tooltip.textContent = text;
      const { width, height } = tooltip.getBoundingClientRect();
      const left = Math.max(8, Math.min(innerWidth - width - 8, box.left + (box.width - width) / 2));
      const top = box.top >= height + 12 ? box.top - height - 6 : box.bottom + 6;
      tooltip.style.left = left + 'px';
      tooltip.style.top = top + 'px';
    };
    const show = event => {
      const target = event.target.closest?.(selector);
      if (!target || target === anchor) return;
      hide();
      anchor = target;
      anchor.setAttribute('aria-describedby', tooltip.id);
      document.body.append(tooltip);
      position();
    };
    const leave = event => {
      if (!anchor || !anchor.contains(event.target) || (event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) return;
      hide();
    };
    const dismiss = event => {
      if (event.key === 'Escape') hide();
    };
    const events = [['pointerover', show], ['pointerout', leave], ['focusin', show], ['focusout', leave], ['keydown', dismiss]];
    for (const [type, listener] of events) document.addEventListener(type, listener);
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return {
      hide, position,
      dispose() {
        hide();
        for (const [type, listener] of events) document.removeEventListener(type, listener);
        window.removeEventListener('scroll', position, true);
        window.removeEventListener('resize', position);
      },
    };
  };

  const SCROLL_OVERFLOW_RE = /^(auto|scroll|hidden|overlay)$/;
  function localScrollport(element, overflowCache) {
    for (let parent = element.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
      let overflowY = overflowCache?.get(parent);
      if (overflowY === undefined) {
        overflowY = getComputedStyle(parent).overflowY;
        overflowCache?.set(parent, overflowY);
      }
      if (SCROLL_OVERFLOW_RE.test(overflowY)) return parent;
    }
    return null;
  }

  const create = options => {
    let onWorklist = false;
    let currentPath;
    const round = globalThis.HhrWorklistReturnNavigation?.create(options?.returnContext);
    const drawerTools = globalThis.HhrWorklistDrawer?.create(options);
    const renamedLabels = new Map();
    let layout;
    const clearLayout = () => {
      if (!layout) return;
      const { parent, rail, filters } = layout;
      parent.removeAttribute('data-hhr-worklist-layout');
      rail.removeAttribute('data-hhr-worklist-rail');
      filters.removeAttribute('data-hhr-worklist-filterbar');
      layout = undefined;
    };
    const markLayout = pathname => {
      const control = document.getElementById('search-encounter-list');
      const filters = control?.closest('.MuiPaper-root');
      const rail = filters?.previousElementSibling;
      const parent = filters?.parentElement;
      if (!rail || !(rail.matches('[role="tablist"]') || rail.querySelector('[role="tablist"]'))) {
        clearLayout();
        return;
      }
      if (layout?.filters !== filters || layout.rail !== rail) clearLayout();
      layout = { parent, rail, filters };
      const layoutKind = pathname.replace(/\/$/, '').endsWith('-nurse') ? 'care' : 'medical';
      if (parent.dataset.hhrWorklistLayout !== layoutKind) parent.dataset.hhrWorklistLayout = layoutKind;
      if (rail.dataset.hhrWorklistRail !== '') rail.dataset.hhrWorklistRail = '';
      if (filters.dataset.hhrWorklistFilterbar !== '') filters.dataset.hhrWorklistFilterbar = '';
      if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', 'Buscar por nombre o RUN');
      const station = filters.querySelector('#select-nurse-station-list[role="combobox"]');
      if (station && filters.querySelector('#select-label-hcp')) {
        const label = 'select-label-hcp select-nurse-station-list';
        if (station.getAttribute('aria-labelledby') !== label) station.setAttribute('aria-labelledby', label);
      }
      const printBtn = filters.querySelector('#long-button[aria-label="more"]');
      if (printBtn) printBtn.setAttribute('aria-label', 'Imprimir');
    };
    const noveltyTooltip = createNoveltyTooltip();
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = css;
    document.getElementById(styleId)?.remove();
    document.head.append(style);

    // The root says that the page is a worklist («layout» once its filters are laid out), which the sheets ask
    // instead of looking through the page with html:has().
    const markPage = (hasMarkedTable = null) => {
      const root = document.documentElement;
      const markedPresent = hasMarkedTable === null ? Boolean(document.querySelector(`table[${marked}]`)) : hasMarkedTable;
      const page = layout?.parent.isConnected ? 'layout' : markedPresent ? '' : null;
      if (page === null) root.removeAttribute('data-hhr-worklist-page');
      else if (root.getAttribute('data-hhr-worklist-page') !== page) root.setAttribute('data-hhr-worklist-page', page);
    };
    // Marks the sheet asks instead of a :has() of every node: the Paper of the search (and the Box that holds it),
    // the line right before a list, the container of a list and the cell of a patient (discharge or plain).
    let lineMarks = new Map();
    const markLines = (on = true, markedTables = null) => {
      const next = new Map();
      const add = (el, name, value) => {
        let names = next.get(el);
        if (!names) { names = new Map(); next.set(el, names); }
        const list = names.get(name);
        if (!list) names.set(name, value !== undefined ? [value] : []);
        else if (value !== undefined && !list.includes(value)) list.push(value);
      };
      const search = on ? document.getElementById('search-encounter-list') : null;
      if (search) {
        const searchField = search.closest('.MuiFormControl-root');
        if (searchField) add(searchField, 'data-hhr-filter-field', 'search');
        const searchInput = search.closest('.MuiInputBase-root');
        if (searchInput) add(searchInput, 'data-hhr-filter-input', 'search');
      }
      for (const combo of on ? document.querySelectorAll('[data-hhr-worklist-filterbar] [role="combobox"]') : []) {
        const field = combo.closest('.MuiFormControl-root');
        if (field) add(field, 'data-hhr-filter-field', 'select');
      }
      for (let el = search?.parentElement; el; el = el.parentElement) {
        if (!el.matches('.MuiPaper-root')) continue;
        add(el, 'data-hhr-worklist-search', 'paper');
        let nextSib = el.nextElementSibling;
        while (nextSib) {
          if (nextSib.matches('[role="tabpanel"]')) { add(el, 'data-hhr-worklist-search-state', 'has-panel'); break; }
          nextSib = nextSib.nextElementSibling;
        }
        const box = el.parentElement;
        if (box?.matches('.MuiBox-root')) {
          add(box, 'data-hhr-worklist-search', 'box');
          if (box.querySelector(':scope > [role="tabpanel"]')) add(box, 'data-hhr-worklist-search-state', 'panel');
          if (box.querySelector(':scope > .hhr-hospitalized-panel')) add(box, 'data-hhr-worklist-search-state', 'hosp');
        }
      }
      for (const table of on ? (markedTables || document.querySelectorAll(`table[${marked}]`)) : []) {
        const container = table.parentElement;
        if (container?.matches('.MuiTableContainer-root')) {
          add(container, 'data-hhr-worklist-container');
          const before = container.parentElement?.previousElementSibling;
          if (before?.parentElement?.closest('[role="tabpanel"]')) add(before, 'data-hhr-worklist-before', table.getAttribute(marked));
        }
        if (table.tFoot?.querySelector('.MuiPagination-root')) add(table.tFoot, 'data-hhr-worklist-paginated');
        for (const btn of table.querySelectorAll(':scope > tbody > tr > td button[id="fade-button"][aria-haspopup="true"]')) {
          if (btn.querySelector(`svg path[d="${announcementPath}"]`)) add(btn, 'data-hhr-worklist-announcement');
        }
        for (const link of table.querySelectorAll(':scope > tbody > tr > td [data-hhr-rongorongo-link]')) {
          const td = link.closest('td');
          if (td) add(td, 'data-hhr-worklist-chart-cell');
        }
        for (const chip of table.querySelectorAll(':scope > tbody > tr > td .MuiChip-root')) {
          const domMarked = lineMarks.get(chip)?.has('data-hhr-discharge-chip');
          if ((!chip.hasAttribute('data-hhr-discharge-chip') || domMarked) &&
              /^alta m[eé]dica$/i.test(chip.textContent.trim())) {
            add(chip, 'data-hhr-discharge-chip', '');
          }
        }
      }
      for (const row of on ? document.querySelectorAll('[data-hhr-patient-name-row]') : []) {
        const name = row.getAttribute('data-hhr-patient-name-row');
        const kind = name === 'discharge' ? 'discharge' : name === '' ? 'plain' : undefined;
        for (let cell = row.parentElement?.closest('td'); cell; cell = cell.parentElement?.closest('td')) add(cell, 'data-hhr-patient-cell', kind);
      }
      // A professional reads «Nombre Apellido» in every list, as in the ficha (owner, 29-11-2026), and unassigned
      // rows render a quiet dash «—» at rest without mutating Eloísa's text or control (DEC-119).
      const singleLeaf = root => {
        let node = root;
        while (node.children.length === 1 && !node.querySelector('input,button,select,textarea')) {
          node = node.firstElementChild;
        }
        return node.children.length === 0 ? node : null;
      };
      for (const cell of on ? document.querySelectorAll('td[data-hhr-worklist-doctor]') : []) {
        const muiSelect = cell.querySelector('.MuiSelect-select, [role="combobox"]:not(input)');
        if (muiSelect) {
          const leaf = singleLeaf(muiSelect);
          if (!leaf) continue;
          const trimmed = leaf.textContent.replace(/\u200b/g, '').trim();
          if (!trimmed || unassignedDoctor.test(trimmed)) {
            add(leaf, 'data-hhr-doctor-unassigned', '');
            add(cell, 'data-hhr-doctor-unassigned-cell', '');
            continue;
          }
          const raw = trimmed.replace(/^\s*(?:dra?\.?|doctora?)\s+/i, '');
          const short = globalThis.HhrFichaProfessionalName?.short(raw) || raw.replace(/\s+/g, ' ');
          if (short && short !== leaf.textContent.trim()) add(leaf, 'data-hhr-doctor-name', short);
          continue;
        }
        const nativeSelect = cell.querySelector('select');
        if (nativeSelect) {
          const option = nativeSelect.selectedOptions?.[0] || nativeSelect.options?.[nativeSelect.selectedIndex];
          const trimmed = String(option?.textContent || '').replace(/\u200b/g, '').trim();
          if (!trimmed || unassignedDoctor.test(trimmed)) {
            add(nativeSelect, 'data-hhr-doctor-unassigned', '');
            add(cell, 'data-hhr-doctor-unassigned-cell', '');
          }
          continue;
        }
        const leaf = singleLeaf(cell);
        if (!leaf) continue;
        const trimmed = leaf.textContent.replace(/\u200b/g, '').trim();
        if (trimmed && unassignedDoctor.test(trimmed)) {
          add(leaf, 'data-hhr-doctor-unassigned', '');
          add(cell, 'data-hhr-doctor-unassigned-cell', '');
        }
      }
      for (const [el, names] of lineMarks) for (const name of names.keys()) if (!next.get(el)?.has(name)) el.removeAttribute(name);
      for (const [el, names] of next) for (const [name, values] of names) {
        const joined = values.join(' ');
        if (el.getAttribute(name) !== joined) el.setAttribute(name, joined);
      }
      lineMarks = next;
    };
    const clear = () => {
      for (const table of document.querySelectorAll(markedSelector)) {
        table.removeAttribute(marked);
        table.removeAttribute(complete);
        table.style.removeProperty('--hhr-worklist-sticky-top');
      }
    };
    const refreshDrawer = pathname => {
      drawerTools?.prune();
      const activeKey = activeDrawerKey(pathname);
      for (const node of renamedLabels.keys()) if (!node.isConnected) renamedLabels.delete(node);
      for (const drawer of document.querySelectorAll(drawers)) {
        let hasWorklist = false;
        for (const item of drawer.querySelectorAll('a,button,[role="button"]')) {
          const label = item.textContent.trim().replace(/\s+/g, ' ');
          const key = !item.querySelector('a,button,[role="button"]') && drawerItems.find(([, pattern]) => pattern.test(label))?.[0];
          if (key === 'care' || key === 'worklist') hasWorklist = true;
          if (key && item.dataset.hhrMenuIcon !== key) item.dataset.hhrMenuIcon = key;
          if (key === 'plan' && label !== carePlanLabel) {
            const text = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
            for (let node = text.nextNode(); node; node = text.nextNode()) {
              if (node.data.trim().replace(/\s+/g, ' ') !== label) continue;
              renamedLabels.set(node, node.data);
              node.data = carePlanLabel;
              break;
            }
          }
          if (!key && item.dataset.hhrMenuIcon) delete item.dataset.hhrMenuIcon;
          const isActive = Boolean(key && key === activeKey);
          if (item.hasAttribute('data-hhr-menu-active') !== isActive) item.toggleAttribute('data-hhr-menu-active', isActive);
        }
        if (!hasWorklist) continue;
        const reports = drawer.querySelector('[data-hhr-menu-icon="reports"]');
        const last = reports || [...drawer.querySelectorAll('[data-hhr-menu-icon]:not([data-hhr-bed-link])')].at(-1);
        const item = last?.closest('li');
        const inList = item && drawer.contains(item);
        const anchor = inList ? item : last;
        const current = drawer.querySelector('[data-hhr-bed-link]');
        const currentItem = current?.closest('[data-hhr-bed-item]') || current;
        if (anchor && (!currentItem || currentItem.previousElementSibling !== anchor)) {
          currentItem?.remove();
          const link = document.createElement('a');
          link.dataset.hhrBedLink = '';
          link.dataset.hhrMenuIcon = 'beds';
          link.href = 'https://hospitalizado.rayensalud.cl/#/bed';
          link.target = '_blank';
          link.rel = 'noopener';
          link.textContent = 'Gestión de Camas';
          if (inList) {
            const row = document.createElement('li');
            row.dataset.hhrBedItem = '';
            row.append(link);
            anchor.after(row);
          } else anchor.after(link);
        }
        drawerTools?.decorate(drawer);
      }
    };
    const refreshTables = pathname => {
      const heading = headings[pathname.replace(/\/$/, '')];
      if (!heading) {
        if (onWorklist) { clear(); clearLayout(); markPage(false); markLines(false); }
        noveltyTooltip.hide();
        onWorklist = false;
        return;
      }
      onWorklist = true;
      if (!style.isConnected) document.head?.append(style);
      // Phase 1 (reads): classify candidate tables and read banner/scrollport geometry before any DOM writes.
      const candidates = [...document.querySelectorAll(`${tableSelector},${markedSelector}`)];
      const entries = [];
      let matchedCount = 0;
      for (const table of candidates) {
        const container = table.parentElement;
        const title = container?.parentElement?.previousElementSibling;
        const result = container?.matches('.MuiTableContainer-root') && table.tBodies.length &&
          !table.closest(overlay) && title?.textContent.trim().match(heading);
        if (result) matchedCount += 1;
        entries.push({
          table,
          result,
          kind: result ? (/^Mis pacientes de interconsulta/i.test(result[0]) ? 'referrals' : 'results') : null,
          isComplete: Boolean(result && Number(result[1]) === table.tBodies[0].rows.length),
          offset: '0px',
        });
      }
      if (matchedCount > 0) {
        const banner = document.querySelector('header.MuiAppBar-root');
        const bannerStyle = banner && getComputedStyle(banner);
        const position = bannerStyle?.position;
        if (position === 'sticky' || position === 'fixed') {
          const overflowCache = new Map();
          const bannerTop = parseFloat(bannerStyle.top);
          const stickyTop = position === 'sticky' ? bannerTop : NaN;
          const bannerHeight = banner.offsetHeight;
          const bannerScrollport = Number.isFinite(stickyTop) ? localScrollport(banner, overflowCache) : null;
          const fixedBottom = position === 'fixed' ? bannerHeight + (bannerTop || 0) : 0;
          for (const entry of entries) {
            if (!entry.result) continue;
            const scrollport = localScrollport(entry.table, overflowCache);
            const stickyBottom = Number.isFinite(stickyTop) && scrollport === bannerScrollport ? stickyTop + bannerHeight : 0;
            entry.offset = Math.max(0, !scrollport && fixedBottom ? fixedBottom : stickyBottom) + 'px';
          }
        }
      }
      // Phase 2 (writes): mutate layout/table/line attributes without interleaving geometry reads.
      markLayout(pathname);
      noveltyTooltip.position();
      const matchedTables = [];
      for (const { table, result, kind, isComplete, offset } of entries) {
        if (result) {
          matchedTables.push(table);
          if (table.getAttribute(marked) !== kind) table.setAttribute(marked, kind);
          if (table.style.getPropertyValue('--hhr-worklist-sticky-top') !== offset) {
            table.style.setProperty('--hhr-worklist-sticky-top', offset);
          }
        } else {
          if (table.hasAttribute(marked)) table.removeAttribute(marked);
          if (table.style.getPropertyValue('--hhr-worklist-sticky-top')) {
            table.style.removeProperty('--hhr-worklist-sticky-top');
          }
        }
        if (table.hasAttribute(complete) !== isComplete) table.toggleAttribute(complete, isComplete);
      }
      markPage(matchedTables.length > 0);
      markLines(true, matchedTables);
    };
    const drawerNeedsActiveSync = pathname => {
      const activeKey = activeDrawerKey(pathname);
      for (const drawer of document.querySelectorAll(drawers)) {
        if (!drawer.hasAttribute('data-hhr-drawer-enhanced')) continue;
        const current = drawer.querySelector('[data-hhr-menu-active]')?.dataset.hhrMenuIcon || '';
        if (current !== activeKey) return true;
      }
      return false;
    };
    return Object.freeze({
      isWorklist: pathname => Object.hasOwn(headings, pathname.replace(/\/$/, '')),
      refresh(pathname, records) {
        const full = pathname !== currentPath || !records;
        currentPath = pathname;
        if (full || affects(records, drawers + ', .MuiDrawer-anchorLeft') || drawerNeedsActiveSync(pathname)) {
          refreshDrawer(pathname);
        }
        if (full || (onWorklist && affects(records, tableScope, overlay))) {
          refreshTables(pathname);
          round?.refresh();
        }
      },
      dispose() {
        clear();
        clearLayout();
        markPage();
        markLines(false);
        noveltyTooltip.dispose();
        round?.dispose();
        drawerTools?.dispose();
        for (const [node, original] of renamedLabels) {
          if (node.isConnected && node.data === carePlanLabel) node.data = original;
        }
        renamedLabels.clear();
        document.querySelectorAll('[data-hhr-bed-item],[data-hhr-bed-link]').forEach(node => node.remove());
        document.querySelectorAll('[data-hhr-menu-icon],[data-hhr-menu-active]').forEach(node => {
          node.removeAttribute('data-hhr-menu-icon');
          node.removeAttribute('data-hhr-menu-active');
        });
        style.remove();
      },
    });
  };
  globalThis.HhrNativeWorklistPresentation = Object.freeze({ create });
})();
