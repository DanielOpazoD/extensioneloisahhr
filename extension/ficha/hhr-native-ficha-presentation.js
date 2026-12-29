/** Native navigation and read-only evolution layout. Uses Eloísa's existing sections. */
(() => {
  'use strict';
  const { tabIds } = globalThis.HhrEloisaMap;
  const normalize = globalThis.HhrSharedUtils.foldLower;
  // Which caption of the section bar jumps to which section: ficha/hhr-eloisa-sections.js.
  const SECTIONS = globalThis.HhrEloisaSections;
  const css = `
    [data-hhr-ficha-primary] {
      padding:2px var(--hhr-reports-space,12px) 2px 12px !important; min-height:40px !important; box-sizing:border-box;
      background:var(--hhr-ficha-surface, #fff); border-bottom:1px solid var(--hhr-ficha-line, #dce5e2);
    }
    [data-hhr-ficha-primary] [role="tab"] {
      min-height:34px !important; min-width:0 !important; padding:4px 12px !important; border:0;
      font-size:var(--hhr-ficha-text-body, .8125rem);
      border-radius:var(--hhr-ficha-button-radius, 6px);
      color:var(--hhr-ficha-ink-soft);
    }
    [data-hhr-ficha-primary] [role="tab"][aria-selected="true"] {
      color:var(--hhr-ficha-action); background:var(--hhr-ficha-action-hover, #e8f2ef);
      font-weight:var(--hhr-ficha-weight-strong, 600);
    }
    [data-hhr-ficha-primary] [role="tab"]:focus-visible,
    [data-hhr-ficha-link]:focus-visible { outline:2px solid var(--hhr-ficha-focus, #086b63); outline-offset:-2px; }
    [data-hhr-ficha-section-slot] { min-height:var(--hhr-section-height,48px); }
    [data-hhr-ficha-sections] {
      position:fixed !important; top:var(--hhr-section-top) !important; left:var(--hhr-section-left) !important;
      width:var(--hhr-section-width) !important; max-width:100vw; box-sizing:border-box; margin:0 !important;
      padding:7px 0 !important; display:flex; flex-wrap:nowrap !important; gap:6px; overflow-x:auto;
      background:var(--hhr-ficha-rail, #f7f9f8); border-bottom:1px solid var(--hhr-ficha-line, #dce5e2);
      scrollbar-width:thin; z-index:var(--hhr-layer-sticky, 3);
    }
    [data-hhr-ficha-sections] > .MuiGrid-item,
    [data-hhr-ficha-sections] > .MuiGrid-root:where(:not(.MuiGrid-container)) { flex-shrink:0; }
    [data-hhr-ficha-link] {
      display:inline-block; padding:5px 10px; border:1px solid transparent; cursor:pointer;
      font-size:var(--hhr-ficha-text-meta, .75rem) !important;
      border-radius:var(--hhr-ficha-radius-pill, 999px);
      line-height:20px !important; text-decoration:none !important; color:var(--hhr-ficha-ink-soft) !important; white-space:nowrap;
    }
    [data-hhr-ficha-link]:is(:hover,[aria-current="location"]) {
      color:var(--hhr-ficha-focus) !important; background:var(--hhr-ficha-action-hover, #e8f2ef);
    }
    [data-hhr-ficha-link][aria-current="location"] {
      border-color:var(--hhr-ficha-button-line, #c4d8d1); font-weight:var(--hhr-ficha-weight-strong, 600);
    }
    [data-hhr-evolution-block] { width:100% !important; max-width:100% !important; min-width:0; box-sizing:border-box; }
    [data-hhr-evolution-block] > .MuiBox-root { max-width:100%; overflow-wrap:anywhere; }
    [data-hhr-evolution-row] { flex-wrap:wrap !important; }
    [data-hhr-evolution-text] { flex:1 1 100% !important; width:100% !important; max-width:100% !important; min-width:0; overflow-wrap:anywhere; }
    @media screen {
      [data-hhr-ficha-sections] { padding-block:3px !important; gap:3px; }
      [data-hhr-ficha-link] { padding:3px 8px; }
      .MuiAppBar-root[data-hhr-ficha-appbar="primary-only"] { height:auto !important; min-height:40px !important; }
      [data-hhr-ficha-summary-grid] { display:flex !important; flex-flow:row wrap !important; container-type:inline-size;
        align-items:start; gap:var(--hhr-ficha-gap,8px) !important; width:100%; margin:0 !important; box-sizing:border-box; }
      [data-hhr-ficha-summary-grid] > div,
      [data-hhr-ficha-summary-grid] > section { flex:1 1 100% !important; min-width:0; max-width:100% !important; box-sizing:border-box; }
      [data-hhr-ficha-summary-grid] > .MuiGrid-item,
      [data-hhr-ficha-summary-grid] > .MuiGrid-root:where(:not(.MuiGrid-container)) { padding:0 !important; }
      @container (min-width:44rem) {
        [data-hhr-ficha-summary-grid] > [data-hhr-ficha-summary-card]:where(:not([data-hhr-ficha-summary-card="wide"],[data-hhr-summary-item="wide"])),
        [data-hhr-ficha-summary-grid] > .MuiGrid-item:where(:not([data-hhr-ficha-summary-card="wide"],[data-hhr-summary-item="wide"])),
        [data-hhr-ficha-summary-grid] > .MuiGrid-root:where(:not(.MuiGrid-container,[data-hhr-ficha-summary-card="wide"],[data-hhr-summary-item="wide"])) {
          flex-basis:calc((100% - var(--hhr-ficha-gap,8px)) / 2) !important;
        }
      }
      @container (min-width:65rem) {
        [data-hhr-ficha-summary-grid] > [data-hhr-ficha-summary-card="brief"],
        [data-hhr-ficha-summary-grid] > .MuiGrid-item[data-hhr-summary-item="brief"],
        [data-hhr-ficha-summary-grid] > .MuiGrid-root:where(:not(.MuiGrid-container))[data-hhr-summary-item="brief"] {
          flex-basis:calc((100% - 2 * var(--hhr-ficha-gap,8px)) / 3) !important;
        }
      }
      [data-hhr-ficha-summary-card="brief"][data-hhr-summary-card-shape="bare"],
      [data-hhr-ficha-summary-card="brief"] > .MuiCard-root:only-child {
        display:flex; flex-wrap:wrap; align-items:baseline; column-gap:.65em; row-gap:2px; padding:6px 10px !important; }
      [data-hhr-ficha-summary-card] > .MuiCard-root:only-child :is(h2,h3,h4).MuiCardHeader-title { margin:0; }
      [data-hhr-ficha-summary-card="regular"] > p { margin-block:3px; }
      [data-hhr-ficha-summary-card][data-hhr-summary-card-shape="only-card"] { padding:0 !important; }
      [data-hhr-ficha-summary-card="brief"] {
        h2, h3, h4, .MuiCardHeader-root, .MuiCardContent-root { margin-block:0 !important; }
        > p, > div:not(.MuiCard-root), > .MuiCard-root > .MuiCardContent-root { min-width:0; overflow-wrap:anywhere; }
      }
      [data-hhr-ficha-summary-card] > .MuiCard-root[data-hhr-summary-print-card] {
        display:grid; grid-template-columns:minmax(0,1fr) auto;
        > .MuiCardHeader-root { grid-column:1; grid-row:1; }
        > .MuiCardActions-root { grid-column:2; grid-row:1; align-self:center; }
        > .MuiCardContent-root { grid-column:1 / -1; }
      }
      [data-hhr-visible-medications]::after { content:" (" attr(data-hhr-visible-medications) ")"; font-weight:normal; }
      [data-hhr-ficha-summary-card] > .MuiCard-root > .MuiCardHeader-root { align-items:center; }
      [data-hhr-ficha-summary-card] > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-action { margin:0; align-self:center; }
      [data-hhr-ficha-summary-card] .MuiCardContent-root > .MuiStack-root > .MuiCard-root:nth-last-child(n+2 of :where(.MuiCard-root)),
      [data-hhr-ficha-summary-card] .MuiCardContent-root > .MuiStack-root > .MuiCard-root ~ .MuiCard-root {
        box-shadow:none; border-radius:0; }
      [data-hhr-ficha-summary-card] .MuiCardContent-root > .MuiStack-root > .MuiCard-root ~ .MuiCard-root {
        border-block-start:1px solid var(--hhr-ficha-line, #dce5e2); }
      [data-hhr-ficha-summary-card] {
        min-inline-size:0; min-block-size:0 !important; align-self:start;
        > h2, > h3, > h4 { margin-block:0 5px; }
        > .MuiCard-root, > .MuiPaper-root { min-block-size:0 !important; height:auto !important; }
        .MuiCardHeader-root:not(:is([role=dialog],dialog) *), .MuiCardContent-root:not(:is([role=dialog],dialog) *),
        .MuiCardActions-root:not(:is([role=dialog],dialog) *) {
          padding-block:6px !important; padding-inline:clamp(8px,1vw,14px) !important;
        }
      }

      /* Tighten the native reading surfaces, including the whitespace inside each record. */
      :is(
        #diagnosisEntrySection, #vitalSignsEntry, #vitalSignEntryForm, #restEntrySection, #nutritionOrderEntrySection
      )[data-hhr-ficha-summary-card]:not([data-hhr-round-empty] *) {
        padding:3px 8px !important; height:auto !important;
        .MuiCardHeader-root:not(:is(dialog,[role=dialog]) *), .MuiCardContent-root:not(:is(dialog,[role=dialog]) *),
        .MuiCardActions-root:not(:is(dialog,[role=dialog]) *) {
          padding:2px 4px !important; margin-block:0 !important; min-height:0 !important;
        }
        h2:not(:is(dialog,[role=dialog]) *), h3:not(:is(dialog,[role=dialog]) *), h4:not(:is(dialog,[role=dialog]) *),
        h5:not(:is(dialog,[role=dialog]) *), h6:not(:is(dialog,[role=dialog]) *),
        p:not(:is(dialog,[role=dialog]) *), ul:not(:is(dialog,[role=dialog]) *) { margin-block:1px !important; }
        .MuiStack-root:not(:is(dialog,[role=dialog]) *) { row-gap:3px !important; }
      }
      :is(
        #medicationEntrySection, #freeIndicationEntrySection, #diagnosisEntrySection,
        #vitalSignsEntry, #vitalSignEntryForm, #restEntrySection, #nutritionOrderEntrySection
      )[data-hhr-ficha-summary-card] {
        th:not(:is(dialog,[role=dialog]) *), td:not(:is(dialog,[role=dialog]) *),
        .MuiListItem-root:not(:is(dialog,[role=dialog]) *) {
          height:auto !important; padding:var(--hhr-ficha-cell-y,3px) 7px !important; line-height:1.3 !important;
        }
        tr:not(:is(dialog,[role=dialog]) *) { height:auto !important; }
        :is(th,td,.MuiListItem-root) p:not(:is(dialog,[role=dialog]) *),
        :is(th,td,.MuiListItem-root) .MuiListItemText-root:not(:is(dialog,[role=dialog]) *) {
          margin-block:0 !important; line-height:1.3 !important;
        }
      }
      :is(#medicationEntrySection,#freeIndicationEntrySection)[data-hhr-ficha-summary-card] {
        .MuiIconButton-root:not([data-hhr-print-caption]):not(:is(dialog,[role=dialog]) *) {
          inline-size:var(--hhr-ficha-control-small, 24px) !important; block-size:var(--hhr-ficha-control-small, 24px) !important; padding:4px !important;
          svg { inline-size:var(--hhr-ficha-icon,16px) !important; block-size:var(--hhr-ficha-icon,16px) !important; }
        }
        .MuiCardContent-root:not(:is(dialog,[role=dialog]) *),
        .MuiCardActions-root:not(:is(dialog,[role=dialog]) *) { padding-block:3px !important; }
      }
      [data-hhr-ficha-reading-pair] {
        display:flex !important; flex-flow:row wrap !important; align-items:start !important;
        gap:8px !important; container-type:inline-size;
      }
      [data-hhr-ficha-reading-pair] > div,
      [data-hhr-ficha-reading-pair] > section {
        flex:1 1 100% !important; min-width:0 !important; max-width:100% !important; box-sizing:border-box;
      }
      @container (min-width:44rem) {
        [data-hhr-ficha-reading-pair] > div:first-child,
        [data-hhr-ficha-reading-pair] > section:first-child,
        [data-hhr-ficha-summary-grid] > #alertEntrySection[data-hhr-alert-before-obs] {
          flex:0 0 clamp(11rem,24%,20rem) !important;
        }
        [data-hhr-ficha-reading-pair] > div:last-child,
        [data-hhr-ficha-reading-pair] > section:last-child,
        [data-hhr-ficha-summary-grid] > #alertEntrySection + #observationEntrySection { flex:1 1 55% !important; }
      }
      [data-hhr-ficha-reading-pair][data-hhr-reading-pair-brief] > div,
      [data-hhr-ficha-reading-pair][data-hhr-reading-pair-brief] > section,
      [data-hhr-ficha-summary-grid] > #alertEntrySection[data-hhr-brief-alert][data-hhr-alert-before-obs],
      [data-hhr-ficha-summary-grid] > #alertEntrySection[data-hhr-brief-alert] + #observationEntrySection {
        flex:1 1 100% !important;
      }
      #alertEntrySection[data-hhr-brief-alert][data-hhr-alert-bare],
      #alertEntrySection[data-hhr-brief-alert] > .MuiCard-root:only-child {
        display:flex; flex-wrap:wrap; align-items:center; gap:2px 10px;
        .MuiCardHeader-root, .MuiCardContent-root { margin:0 !important; padding-block:2px !important; }
      }
      [data-hhr-reading="orders"] table[data-hhr-narrow-table] {
        table-layout:auto !important; width:100%;
        [data-hhr-reading="narrow"] { width:1% !important; }
        th[data-hhr-reading="narrow"] { white-space:nowrap; }
      }
      [data-hhr-reading="diagnosis"], [data-hhr-reading="orders"], [data-hhr-reading="vitals"] {
        min-height:0 !important; height:auto !important; padding-block:3px !important;
        h2:not(:is(dialog,[role=dialog]) *), h3:not(:is(dialog,[role=dialog]) *), h4:not(:is(dialog,[role=dialog]) *),
        h5:not(:is(dialog,[role=dialog]) *), h6:not(:is(dialog,[role=dialog]) *),
        .MuiCardHeader-title:not(:is(dialog,[role=dialog]) *) { margin-block:1px !important; }
        .MuiCardContent-root:not(:is(dialog,[role=dialog]) *), .MuiCardHeader-root:not(:is(dialog,[role=dialog]) *),
        .MuiCardActions-root:not(:is(dialog,[role=dialog]) *) {
          min-height:0 !important; margin-block:0 !important; padding-block:3px !important;
        }
        th:not(:is(dialog,[role=dialog]) *), td:not(:is(dialog,[role=dialog]) *) {
          padding:var(--hhr-ficha-cell-y,3px) 7px !important; height:auto !important; line-height:1.28 !important;
        }
        tr:not(:is(dialog,[role=dialog]) *) { height:auto !important; }
        :is(th,td) p:not(:is(dialog,[role=dialog]) *),
        :is(th,td) .MuiTypography-root:not(:is(dialog,[role=dialog]) *) { margin-block:0 !important; }
        td .MuiButton-root:not(:is(dialog,[role=dialog]) *), td .MuiIconButton-root:not(:is(dialog,[role=dialog]) *) {
          padding:2px 4px !important; min-height:var(--hhr-ficha-control-small, 24px) !important; line-height:1.2 !important; }
      }
      [data-hhr-reading="diagnosis"] .MuiCardHeader-root[data-hhr-diag-plain-header] {
        display:flex; flex-flow:row wrap; align-items:baseline; gap:2px 10px;
        > .MuiCardHeader-content { display:flex; flex-wrap:wrap; align-items:baseline; gap:inherit; }
      }
      [data-hhr-reading="orders"] td[data-hhr-reading="narrow"][data-hhr-orders-narrow-icon] {
        white-space:nowrap;
        .MuiIconButton-root { min-inline-size:24px; }
      }
      @media(max-width:48rem) {
        [data-hhr-reading="orders"][data-hhr-orders-wide-table] {
          min-inline-size:0; max-inline-size:100%; overflow-x:auto;
          table { min-inline-size:44rem; }
        }
      }
      [data-hhr-reading^="time-symbol"] { zoom:.68; }
      [data-hhr-reading="vital-grid"] {
        display:grid !important; grid-template-columns:var(--hhr-signs-columns,repeat(auto-fit,minmax(min(100%,7.5rem),1fr))) !important;
        gap:3px !important; margin:0 !important; width:100% !important; align-items:stretch;
      }
      [data-hhr-reading="vital-tile"], [data-hhr-reading="vital-inner"] {
        box-sizing:border-box; width:auto !important; max-width:none !important; min-width:0 !important;
        height:auto !important; min-height:0 !important; margin:0 !important; padding:3px 6px !important;
        border-radius:var(--hhr-ficha-radius-small, 4px) !important; gap:1px !important;
        p, h4, h5, h6, .MuiTypography-root { margin-block:0 !important; line-height:1.23 !important; }
      }
      [data-hhr-reading="vital-tile"][data-hhr-vital-cell~="inner"] { padding:0 !important; }
      :is([data-hhr-reading="vital-tile"],[data-hhr-reading="vital-inner"])[data-hhr-vital-cell~="label"] {
        display:grid !important; grid-template-columns:minmax(0,1fr) auto; align-content:start; align-items:baseline;
        gap:2px 4px !important; padding:var(--hhr-ficha-tile-y,4px) 5px !important;
        > div, > p, > span, > h4, > h5, > h6, > time { min-width:0; max-width:100%; grid-column:1 / -1; }
        > [data-hhr-reading="vital-label"] { grid-column:1; }
        > [data-hhr-reading="vital-value"] { grid-column:2; }
        > [data-hhr-reading="vital-pam"][data-hhr-vital-pam-next] { grid-column:1; }
        > [data-hhr-reading="vital-pam"] + [data-hhr-reading="vital-time"] { grid-column:2; }
      }
      [data-hhr-reading="vital-grid"] {
        [data-hhr-reading="vital-label"], [data-hhr-reading="vital-pam"],
        [data-hhr-reading="vital-time"], [data-hhr-reading="vital-value"] {
          margin:0 !important; padding:0 !important; line-height:1.15 !important;
          font-variant-numeric:tabular-nums; overflow-wrap:anywhere;
        }
        [data-hhr-reading="vital-label"] { font-size:.75rem !important; }
        [data-hhr-reading="vital-value"] { font-size:var(--hhr-ficha-value,.9375rem) !important; font-weight:600; }
        [data-hhr-reading="vital-pam"], [data-hhr-reading="vital-time"] { font-size:.6875rem !important; }
      }
      [data-hhr-reading="vital-pam"] b, [data-hhr-reading="vital-pam"] strong { font-size:inherit !important; }
      @media(max-width:30rem) {
        :is([data-hhr-reading="vital-tile"],[data-hhr-reading="vital-inner"])[data-hhr-vital-cell~="label"]:not([data-hhr-vital-cell~="pam-child"]) {
          display:flex !important; flex-flow:row wrap !important;
          > div, > p, > span, > h4, > h5, > h6, > time { flex:1 1 100%; }
          > [data-hhr-reading="vital-label"] { flex:1 1 auto; }
          > [data-hhr-reading="vital-value"] { flex:0 1 auto; }
        }
        [data-hhr-reading="vital-grid"] {
          grid-template-columns:repeat(auto-fit,minmax(min(100%,6.25rem),1fr)) !important;
        }
      }
      [data-hhr-vital-detail-folded] { display:none !important; }
      .hhr-ficha-vitals,.hhr-ficha-vitals dl { display:flex; flex-wrap:wrap; align-items:center; gap:5px 14px; }
      .hhr-ficha-vitals dl { margin:2px 0; flex:1 1 auto; }
      .hhr-ficha-vitals dt,.hhr-ficha-vitals small { color:var(--hhr-ficha-ink-soft); line-height:1.15; }
      .hhr-ficha-vitals dt { font-size:.75rem; }
      .hhr-ficha-vitals dd { margin:0; font-size:.9375rem; line-height:1.15; font-weight:600; font-variant-numeric:tabular-nums; }
      .hhr-ficha-vitals small { display:block; font-size:.6875rem; font-weight:normal; }
      .hhr-ficha-vitals button { min-height:var(--hhr-ficha-button, 26px); font:inherit; color:var(--hhr-ficha-focus); background:transparent;
        border:1px solid var(--hhr-ficha-button-line, #c4d8d1); border-radius:var(--hhr-ficha-button-radius, 6px); cursor:pointer; }
      #observationEntrySection .MuiCard-root[data-hhr-obs-card] {
        > .MuiCardHeader-root[data-hhr-obs-header="plain"] {
          display:flex; flex-wrap:wrap; align-items:baseline; gap:2px 8px; margin:0 !important;
          .MuiCardHeader-content { display:contents; }
          .MuiCardHeader-action { order:-1; margin:0; }
        }
        > .MuiCardContent-root { padding-block-start:0 !important; }
        &[data-hhr-obs-card-prev],
        & + .MuiCard-root[data-hhr-obs-card] {
          margin-block:0 !important; border-radius:0; box-shadow:none;
        }
        & + .MuiCard-root[data-hhr-obs-card] { border-top:1px solid var(--hhr-ficha-line, #dce5e2); }
      }
      #evolution [data-hhr-evolution-block] + [data-hhr-evolution-block],
      #evolution .MuiStack-root[data-hhr-evolution-stack] + .MuiStack-root[data-hhr-evolution-stack] {
        border-top:1px solid var(--hhr-ficha-line, #dce5e2); padding-block-start:4px; }
      #evolution [data-hhr-evolution-block] > .MuiTypography-caption { display:inline; margin-inline-end:6px; }
    }
    @media print { .hhr-ficha-vitals { display:none; } }
    @media(max-width:600px) {
      [data-hhr-ficha-primary] { padding:2px var(--hhr-reports-space,4px) 2px 4px !important; }
      [data-hhr-ficha-primary] [role="tab"] { padding:4px 9px !important; font-size:var(--hhr-ficha-text-meta, .75rem); }
    }
  `;
  const {
    measureLabels, createRecognition,
    selectedChartTab: findSelectedChartTab, sectionRail: findSectionRail,
  } = globalThis.HhrFichaSummaryDensity;
  const selectedChartTab = () => findSelectedChartTab(normalize);
  const sectionRail = (main, row) => findSectionRail(main, row, normalize);

  const create = previousOverview => {
    const surfaces = globalThis.HhrFichaReadingSurfaces.create();
    const summaryDensity = globalThis.HhrFichaSummaryDensity.create(SECTIONS.summaryIds ? SECTIONS.summaryIds() : SECTIONS.linkedIds());
    // Sections of the Resumen the catalogue does not know, for the status window: ficha/hhr-ficha-section-report.js.
    const sectionReport = globalThis.HhrFichaSectionReport.create();
    const labels = globalThis.HhrFichaReadingLabels.create();
    const actions = globalThis.HhrFichaSummaryActions?.create();
    const round = globalThis.HhrFichaRoundLayout.create(previousOverview);
    let carePlan = null;
    const marked = new Map();
    const links = new Map();
    let primary = null, row = null, slot = null, style = null;
    let lastTarget = null, frame = 0, disposed = false;
    const reports = globalThis.HhrFichaDailyReports?.create(() => round.repack());
    const desktop = globalThis.matchMedia?.('(min-width:1100px)');
    let noteEncounter = null, noteDisclosure = null, keepNoteFolded = false;
    const noteReader = globalThis.HhrFichaNoteReader.create();
    // A change of tab reads as one page: a transition, or a veil until this presentation has marked the module.
    const transitions = globalThis.HhrFichaTransitions?.create();
    const recognition = createRecognition();
    const rememberNoteToggle = event => { keepNoteFolded = normalize(event.currentTarget.textContent) === 'leer menos'; };
    const setNoteDisclosure = (next, encounter) => {
      if (next === noteDisclosure && encounter === noteEncounter) return false;
      noteDisclosure?.removeEventListener('click', rememberNoteToggle, true);
      if (encounter !== noteEncounter) keepNoteFolded = false;
      noteEncounter = encounter;
      noteDisclosure = next;
      if (!next) return false;
      next.addEventListener('click', rememberNoteToggle, true);
      // Rayen owns the full text. Its native disclosure also works without aria-expanded.
      if (!keepNoteFolded && normalize(next.textContent) === 'leer mas') {
        next.click();
        return normalize(next.textContent) !== 'leer mas';
      }
      return false;
    };
    const mark = (element, attribute, value = '') => {
      if (!element) return;
      if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
      if (!marked.has(element)) marked.set(element, new Set());
      marked.get(element).add(attribute);
    };
    const unmark = element => {
      marked.get(element)?.forEach(attribute => element.removeAttribute(attribute));
      marked.delete(element);
    };
    const removeLink = (element, item) => {
      element.removeEventListener('click', item.click);
      element.removeEventListener('keydown', item.keydown);
      ['role', 'tabindex', 'aria-current'].forEach(attribute => {
        const value = item.attributes[attribute];
        if (value === null) element.removeAttribute(attribute); else element.setAttribute(attribute, value);
      });
      unmark(element); links.delete(element);
    };
    // Antecedentes, Alta and Ejecución de cuidados read in the language of the summary. Their stylesheet
    // (hhr-ficha-views.css) presents them by the name of the view on main; their nodes stay Eloísa's.
    const views = {
      [tabIds.antecedents]:'antecedents',
      [tabIds.discharge]:'discharge',
      [tabIds.execution]:'care-execution',
    };
    let viewMain = null;
    let inlineDisclosureHost = null;
    let summaryGrid = null;
    const setInlineDisclosureHost = next => {
      if (inlineDisclosureHost && inlineDisclosureHost !== next) inlineDisclosureHost.removeAttribute('data-hhr-evo-inline-disclosure');
      inlineDisclosureHost = next || null;
      if (inlineDisclosureHost && !inlineDisclosureHost.hasAttribute('data-hhr-evo-inline-disclosure')) {
        inlineDisclosureHost.setAttribute('data-hhr-evo-inline-disclosure', '');
      }
    };
    const setSummaryGrid = next => {
      if (summaryGrid && summaryGrid !== next) summaryGrid.removeAttribute('data-hhr-summary-grid');
      summaryGrid = next || null;
      if (summaryGrid && !summaryGrid.hasAttribute('data-hhr-summary-grid')) summaryGrid.setAttribute('data-hhr-summary-grid', '');
    };
    const setView = (main, name) => {
      const next = main && name ? main : null;
      if (viewMain && viewMain !== next) {
        viewMain.removeAttribute('data-hhr-ficha-view');
        viewMain.querySelectorAll('[data-hhr-care-form]').forEach(el => el.removeAttribute('data-hhr-care-form'));
      }
      // A name this copy did not give (an older copy of the extension left it on the page) is not
      // the view on screen: the Resumen read as Alta until the page was reloaded (28-11-2026).
      document.querySelectorAll('main[data-hhr-ficha-view]').forEach(element => {
        if (element !== next) element.removeAttribute('data-hhr-ficha-view');
      });
      viewMain = next;
      if (viewMain && viewMain.getAttribute('data-hhr-ficha-view') !== name) viewMain.setAttribute('data-hhr-ficha-view', name);
      if (viewMain) {
        for (const form of viewMain.querySelectorAll('form.MuiStack-root')) {
          form.toggleAttribute('data-hhr-care-form', name === 'care-execution' && Boolean(form.querySelector(':scope > h6')));
        }
      }
      globalThis.HhrFichaDischarge?.refresh(name === 'discharge' ? viewMain : null);
    };
    // Eloísa's green bar says the diagnosis again, cut; the summary opens with it. The owner asked
    // for the bar without it (27-11-2026). Its words stay in the page, out of sight.
    let barDiagnosis = null;
    const setBarDiagnosis = on => {
      const next = on ? globalThis.HhrEloisaMap.barDiagnosisLabel(document)?.parentElement || null : null;
      if (barDiagnosis && barDiagnosis !== next) barDiagnosis.removeAttribute('data-hhr-bar-diagnosis');
      barDiagnosis = next;
      if (next && !next.hasAttribute('data-hhr-bar-diagnosis')) next.setAttribute('data-hhr-bar-diagnosis', '');
      // The rest of the bar reads the name first and the patient's data under it (ficha/hhr-ficha-patient-bar.js).
      globalThis.HhrFichaPatientBar?.refresh(on);
    };
    const reset = ({ keepBar = false, keepStyle = false } = {}) => {
      sectionReport.schedule(null);
      setView(null);
      setInlineDisclosureHost(null);
      setSummaryGrid(null);
      if (!keepBar) setBarDiagnosis(false);
      recognition(null, false, null);
      noteReader.refresh(null, null);
      if (!keepStyle) { style?.remove(); style = null; }
      surfaces.clear();
      labels.clear();
      round.clear({keepTableTop:keepStyle});
      carePlan?.clear();
      summaryDensity.clear();
      resizeObserver?.disconnect();
      observedResize.clear();
      links.forEach((item, element) => removeLink(element, item));
      [...marked.keys()].forEach(unmark);
      reports?.clear({ keepControls: keepStyle });
      if (row) ['top', 'left', 'width'].forEach(key => row.style.removeProperty('--hhr-section-' + key));
      slot?.style.removeProperty('--hhr-section-height');
      primary = null; row = null; slot = null; lastTarget = null;
    };
    const setPixels = (el, name, pixels) => {
      const value = pixels + 'px';
      if (el.style.getPropertyValue(name) === value) return false;
      el.style.setProperty(name, value);
      return true;
    };
    const positionRow = () => {
      const bounds = slot.getBoundingClientRect();
      const header = primary.closest('.MuiAppBar-root') || primary;
      const top = Math.max(0, header.getBoundingClientRect().bottom);
      const left = Math.max(0, bounds.left);
      const rowHeight = row.getBoundingClientRect().height;
      const widthChanged = setPixels(row, '--hhr-section-width', Math.max(0, Math.min(bounds.width, innerWidth - left)));
      const height = widthChanged ? row.getBoundingClientRect().height : rowHeight;
      setPixels(row, '--hhr-section-top', top);
      setPixels(row, '--hhr-section-left', left);
      setPixels(slot, '--hhr-section-height', height + 4);
      return top;
    };
    const update = () => {
      frame = 0;
      if (!primary?.isConnected) return;
      // In the compact round CSS hides the rail and collapses its slot.
      const hiddenRail = document.documentElement.dataset.hhrFichaTheme === 'compact' &&
        slot?.getAttribute('data-hhr-ficha-section-slot') === 'round' && row?.parentElement === slot;
      const rail = !hiddenRail && row?.isConnected && slot?.isConnected;
      // Phase 1 (pure reads): collect every rect/scroll measurement before writing any style or attribute (DEC-187).
      const header = primary.closest('.MuiAppBar-root') || primary;
      const headerBottom = header.getBoundingClientRect().bottom;
      const tabsBottom = rail ? Math.max(0, headerBottom) : headerBottom;
      let railPlan = null;
      if (rail) {
        const bounds = slot.getBoundingClientRect();
        const left = Math.max(0, bounds.left);
        const width = Math.max(0, Math.min(bounds.width, innerWidth - left));
        const rowRect = row.getBoundingClientRect();
        const scroll = lastTarget?.scroller;
        const atEnd = scroll && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 2;
        const visibleBottom = scroll && scroll !== document.scrollingElement ? Math.min(innerHeight, scroll.getBoundingClientRect().bottom) : innerHeight;
        const widthChanged = row.style.getPropertyValue('--hhr-section-width') !== width + 'px';
        const heightChanged = slot.style.getPropertyValue('--hhr-section-height') !== (rowRect.height + 4) + 'px';
        const railMoved = widthChanged || heightChanged || row.style.getPropertyValue('--hhr-section-top') !== tabsBottom + 'px';
        const targets = [];
        if (!railMoved) {
          for (const [element, item] of links) {
            const target = document.getElementById(item.id);
            if (target) targets.push([element, target, target.getBoundingClientRect()]);
          }
        }
        railPlan = { left, width, widthChanged, railMoved, rowHeight: rowRect.height, rowBottom: rowRect.bottom, atEnd, visibleBottom, targets };
      }
      const evoPlan = actions?.measureNewEvolution?.(tabsBottom);
      const headsPlan = round.measureTableHeads?.(tabsBottom);
      const reportsPlan = reports?.measurePlace?.();
      const notePlan = noteReader.measureScroll?.();

      // Phase 2 (batched writes): apply all style properties and attributes together.
      if (railPlan) {
        setPixels(row, '--hhr-section-width', railPlan.width);
        const height = railPlan.widthChanged ? row.getBoundingClientRect().height : railPlan.rowHeight;
        setPixels(row, '--hhr-section-top', tabsBottom);
        setPixels(row, '--hhr-section-left', railPlan.left);
        setPixels(slot, '--hhr-section-height', height + 4);
      }
      if (actions?.applyNewEvolution) actions.applyNewEvolution(evoPlan);
      else actions?.placeNewEvolution?.(tabsBottom);
      if (round.applyTableHeads) round.applyTableHeads(headsPlan);
      else round.placeTableHeads(tabsBottom);
      if (reports?.applyPlace) reports.applyPlace(reportsPlan);
      else reports?.place?.();
      if (noteReader.applyScroll) noteReader.applyScroll(notePlan);
      else noteReader.measure?.();
      if (!railPlan) return;
      const boundary = (railPlan.railMoved ? row.getBoundingClientRect().bottom : railPlan.rowBottom) + 14;
      const targets = railPlan.railMoved
        ? [...links].map(([element, item]) => {
            const target = document.getElementById(item.id);
            return target ? [element, target, target.getBoundingClientRect()] : null;
          }).filter(Boolean)
        : railPlan.targets;
      let pinned, crossing, upcoming;
      for (const [element, target, rect] of targets) {
        if ((!rect.height && !rect.width) || rect.bottom <= boundary) continue;
        if (target === lastTarget?.target && (rect.top <= boundary + 2 || (railPlan.atEnd && rect.top < railPlan.visibleBottom))) {
          pinned = element;
          break;
        }
        if (rect.top <= boundary && (!crossing || rect.top > crossing.top)) crossing = { element, top:rect.top };
        if (!upcoming || rect.top < upcoming.top) upcoming = { element, top:rect.top };
      }
      const active = pinned || crossing?.element || upcoming?.element;
      for (const element of links.keys()) {
        if (element !== active) element.removeAttribute('aria-current');
        else if (element.getAttribute('aria-current') !== 'location') element.setAttribute('aria-current', 'location');
      }
    };
    const schedule = () => { if (!disposed && !frame) frame = requestAnimationFrame(update); };
    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    const observedResize = new Set();
    const syncResizeTargets = nextTargets => {
      if (!resizeObserver) return;
      if (typeof resizeObserver.unobserve === 'function') {
        for (const el of [...observedResize]) {
          if (!nextTargets.has(el) || !el.isConnected) { resizeObserver.unobserve(el); observedResize.delete(el); }
        }
        for (const el of nextTargets) {
          if (el?.isConnected && !observedResize.has(el)) { resizeObserver.observe(el); observedResize.add(el); }
        }
        return;
      }
      const same = observedResize.size === nextTargets.size && [...nextTargets].every(el => observedResize.has(el));
      if (same) return;
      resizeObserver.disconnect();
      observedResize.clear();
      for (const el of nextTargets) if (el?.isConnected) { resizeObserver.observe(el); observedResize.add(el); }
    };
    const jump = id => {
      const target = document.getElementById(id);
      if (!target?.getClientRects().length || !row?.isConnected || !primary?.isConnected) return;
      // A route or viewport change may have moved the header before the pending frame.
      positionRow();
      let scroller = window;
      for (let parent = target.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) { scroller = parent; break; }
      }
      lastTarget = { target, scroller:scroller === window ? document.scrollingElement : scroller };
      scroller.scrollBy({ top: target.getBoundingClientRect().top - row.getBoundingClientRect().bottom - 12, behavior: 'instant' });
      schedule();
    };
    const enhanceEvolution = (summary, visibleBodies) => {
      const next = new Set();
      const add = (element, attribute, value = '') => { mark(element, attribute, value); next.add(element); };
      // The ficha opened from Gestión de cuidados titles the same card «Valoración» (read 26-11-2026).
      if (summary && globalThis.HhrEloisaMap.evolutionHeadingOf(summary)) {
        summary.querySelectorAll(globalThis.HhrEloisaMap.select.evolutionBlocks).forEach(block => {
          if (block.querySelector(':scope > .MuiTypography-caption') && block.querySelector(':scope > .MuiBox-root') &&
              !block.querySelector('input,textarea,[contenteditable="true"],[role="textbox"]')) {
            add(block, 'data-hhr-evolution-block');
            if (block.parentElement?.matches('.MuiStack-root')) add(block.parentElement, 'data-hhr-evolution-stack');
          }
        });
      }
      const obsSection = document.getElementById('observationEntrySection');
      if (obsSection) {
        const obsCards = [...obsSection.querySelectorAll('.MuiCard-root')].filter(card =>
          card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-subheader')
        );
        const obsCardSet = new Set(obsCards);
        for (const card of obsCards) {
          add(card, 'data-hhr-obs-card');
          const header = card.querySelector(':scope > .MuiCardHeader-root');
          if (header && !header.querySelector('button,a,input')) add(header, 'data-hhr-obs-header', 'plain');
          if (obsCardSet.has(card.nextElementSibling)) add(card, 'data-hhr-obs-card-prev');
        }
      }
      const bodies = visibleBodies || new Set();
      if (!visibleBodies) {
        for (const title of document.querySelectorAll('.MuiCard-root > .MuiCardContent-root > p.MuiTypography-root')) {
          if (normalize(title.textContent) === 'evolucion') bodies.add(title.parentElement);
        }
      }
      bodies.forEach(body => {
        if (body.closest('#hhr-prescription-print-modal') || (!visibleBodies && !body.parentElement.getClientRects().length)) return;
        body.querySelectorAll(':scope > .MuiStack-root > .MuiStack-root').forEach(stack => {
          const text = stack.firstElementChild;
          if (text?.matches('p.MuiTypography-root') && !stack.querySelector('input,textarea,[contenteditable="true"],[role="textbox"]')) {
            add(stack, 'data-hhr-evolution-row'); add(text, 'data-hhr-evolution-text');
          }
        });
      });
      for (const [element, attrs] of [...marked.entries()]) {
        if ([...attrs].some(attr => attr.startsWith('data-hhr-evolution-') || attr.startsWith('data-hhr-obs-')) && !next.has(element)) {
          unmark(element);
        }
      }
    };
    const refresh = (encounterId, theme = 'compact', prepareColumns) => {
      if (disposed) return;
      const page = encounterId ? document.querySelector('main') : null;
      if (!encounterId || theme === 'off') {
        actions?.refresh(page, false);
        transitions?.refresh(false, encounterId);
        actions?.setIndex?.(null);
        actions?.setNewEvolution(null);
        setNoteDisclosure(null, encounterId);
        delete document.documentElement.dataset.hhrFichaTheme;
        reset(); return;
      }
      // Phase 1 (pure reads): read active tab, visibility, section rail and medication counts
      // before actions/transitions/surfaces/labels write attributes and dirty layout (DEC-186).
      const tab = selectedChartTab();
      if (!tab) {
        actions?.refresh(page, theme === 'compact');
        transitions?.refresh(theme === 'compact', encounterId);
        if (document.documentElement.dataset.hhrFichaTheme !== theme) document.documentElement.dataset.hhrFichaTheme = theme;
        setBarDiagnosis(theme === 'compact');
        actions?.setIndex?.(null);
        actions?.setNewEvolution(null);
        setNoteDisclosure(null, encounterId);
        reset({ keepBar: true });
        return;
      }
      const root = document.documentElement;
      // Read visibility alongside the selected tab, before changing the page styles.
      const noteCard = page && globalThis.HhrEloisaMap.evolutionCardOf(page);
      const visibleNote = noteCard?.getClientRects().length ? noteCard : null;
      // Measure with the card. Reading geometry after marking labels forces a second style pass.
      const visibleToggles = theme === 'compact' && visibleNote &&
        [...visibleNote.querySelectorAll('.MuiBox-root > button:only-child')].filter(button => button.getClientRects().length);
      const nextPrimary = tab.closest('.MuiTabs-root');
      const isSummary = tab.id === tabIds.summary || normalize(tab.textContent) === 'resumen';
      const main = isSummary ? page : null;
      const compact = theme === 'compact' ? main : null;
      const labelVisibility = compact ? measureLabels(compact, noteCard) : null;
      const roundVisibility = compact ? globalThis.HhrFichaRoundMap.measureVisibility?.(compact) : null;
      const preMeasuredRow = main ? sectionRail(main, row) : null;
      const preMeasuredMeds = compact ? summaryDensity.measureMedication?.(encounterId, compact) : undefined;
      const visibleEvolutionBodies = new Set();
      for (const title of (page || document).querySelectorAll('.MuiCard-root > .MuiCardContent-root > p.MuiTypography-root')) {
        if (normalize(title.textContent) === 'evolucion' && title.parentElement.parentElement?.getClientRects().length) {
          visibleEvolutionBodies.add(title.parentElement);
        }
      }
      // Phase 2 (writes): apply chrome, actions, surfaces, labels and round marks without interleaved reads.
      actions?.refresh(page, theme === 'compact');
      transitions?.refresh(theme === 'compact', encounterId);
      // The stylesheet is independent of the episode. Drop only the old DOM bindings.
      if (primary && primary !== nextPrimary) reset({ keepBar: true, keepStyle: true });
      primary = nextPrimary;
      const resizeTargets = new Set();
      if (primary) resizeTargets.add(primary);
      // Resolve native button visibility before decorating the page invalidates its layout.
      const noteWithShortcut = actions?.setNewEvolution(compact && visibleNote, encounterId);
      if (noteWithShortcut) resizeTargets.add(noteWithShortcut);
      // Read vital-sign colors and order clipping before injecting the stylesheet or framing attributes.
      surfaces.refresh(main, theme === 'compact');
      if (root.dataset.hhrFichaTheme !== theme) root.dataset.hhrFichaTheme = theme;
      if (!style?.isConnected) { style = document.createElement('style'); style.textContent = css; document.head.append(style); }
      if (primary) {
        mark(primary, 'data-hhr-ficha-primary');
        if (primary.parentElement?.matches('.MuiAppBar-root') && primary.parentElement.childElementCount === 1) {
          mark(primary.parentElement, 'data-hhr-ficha-appbar', 'primary-only');
        }
        if (tab.id?.startsWith(globalThis.HhrEloisaMap.tabPrefix)) {
          const framedMain = primary.closest('main');
          if (framedMain) {
            mark(framedMain, 'data-hhr-ficha-framed');
            const tabHeader = primary.closest('header.MuiAppBar-root');
            if (tabHeader && tabHeader.parentElement === framedMain) mark(tabHeader, 'data-hhr-ficha-tabbar');
          }
        }
      }
      setView(theme === 'compact' ? page : null, views[tab.id]);
      sectionReport.schedule(main);
      actions?.setIndex?.(compact, encounterId);
      enhanceEvolution(visibleNote, visibleEvolutionBodies);
      labels.refresh(compact, encounterId, compact ? noteCard : null, labelVisibility);
      setBarDiagnosis(theme === 'compact');
      reports?.refresh(compact, primary, encounterId);
      const operations = compact && document.getElementById('hhr-clinical-operations-bar');
      if (operations) resizeTargets.add(operations);
      const disclosure = compact && visibleNote?.querySelector('[data-hhr-evolution-block] > .MuiBox-root > button[data-hhr-note-disclosure]:only-child');
      const readableDisclosure = disclosure && visibleToggles.includes(disclosure) &&
        !disclosure.closest('form,dialog,[role=dialog],main [inert],[hidden],main [aria-hidden=true]') &&
        !disclosure.matches(':disabled,[aria-disabled=true]') ? disclosure : null;
      if (setNoteDisclosure(readableDisclosure, encounterId)) {
        if (labels.refreshDisclosure) labels.refreshDisclosure(readableDisclosure);
        else labels.refresh(compact, encounterId);
      }
      const paragraph = readableDisclosure?.parentElement.previousElementSibling;
      noteReader.refresh(paragraph?.matches('.MuiTypography-caption') ? paragraph : null, encounterId, { deferMeasure: true });
      const disclosureBlock = disclosure?.closest('[data-hhr-evolution-block]');
      const disclosureHost = disclosureBlock && disclosureBlock.parentElement?.childElementCount === 1 &&
        disclosureBlock.querySelector(':scope > [data-hhr-note-text]') ? disclosureBlock.parentElement : null;
      setInlineDisclosureHost(disclosureHost);
      // Apply the rail and density marks before pack() reads column geometry.
      round.refresh(compact, () => {
        prepareColumns?.();
        const nextRow = preMeasuredRow?.isConnected ? preMeasuredRow : sectionRail(main, row);
        if (row && row !== nextRow) {
          links.forEach((item, element) => removeLink(element, item));
          unmark(row); unmark(slot);
          ['top', 'left', 'width'].forEach(key => row.style.removeProperty('--hhr-section-' + key));
          slot?.style.removeProperty('--hhr-section-height'); lastTarget = null;
        }
        row = nextRow || null; slot = row?.parentElement || null;
        if (!row || !slot) {
          syncResizeTargets(resizeTargets);
          setSummaryGrid(null);
          summaryDensity.refresh(encounterId, null, isSummary, preMeasuredMeds);
          return;
        }
        resizeTargets.add(slot);
        syncResizeTargets(resizeTargets);
        mark(row, 'data-hhr-ficha-sections');
        mark(slot, 'data-hhr-ficha-section-slot', slot.nextElementSibling?.matches('[data-hhr-round="frame"]') ? 'round' : '');
        const nextGrid = slot.nextElementSibling?.matches('.MuiGrid-container') &&
          slot.nextElementSibling.querySelector(':scope > :is(.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)) #observationEntrySection')
          ? slot.nextElementSibling : null;
        setSummaryGrid(nextGrid);
        [...links.entries()].filter(([element]) => !row.contains(element)).forEach(([element, item]) => removeLink(element, item));
        row.querySelectorAll('.MuiTypography-caption').forEach(element => {
          const id = (SECTIONS.resolveTarget || SECTIONS.linkTarget)(normalize(element.textContent), document);
          const previous = links.get(element);
          if (previous && (previous.id !== id || !document.getElementById(id))) removeLink(element, previous);
          if (!id || links.has(element) || !document.getElementById(id)) return;
          const item = { id, attributes: Object.fromEntries(['role', 'tabindex', 'aria-current'].map(name => [name, element.getAttribute(name)])) };
          item.click = event => { event.preventDefault(); event.stopPropagation(); jump(item.id); };
          item.keydown = event => { if (event.key === 'Enter' || event.key === ' ') item.click(event); };
          mark(element, 'data-hhr-ficha-link', id); element.setAttribute('role', 'link'); element.tabIndex = 0;
          element.addEventListener('click', item.click); element.addEventListener('keydown', item.keydown); links.set(element, item);
        });
        summaryDensity.refresh(encounterId, row, true, preMeasuredMeds);
      }, roundVisibility);
      const planMain = theme === 'compact' && tab.id === tabIds.plan ? page : null;
      if (planMain && !carePlan) carePlan = globalThis.HhrFichaCarePlan?.create() || null;
      carePlan?.refresh(planMain);
      const settled = view => view && !view.querySelector('.MuiSkeleton-root,[role="progressbar"]');
      if (settled(compact) && desktop?.matches && compact.querySelectorAll('.MuiCard-root').length >= 3) {
        const incompatibleNote = visibleNote && compact.contains(visibleNote) &&
          !visibleNote.matches('[aria-busy="true"]') &&
          visibleNote.querySelectorAll(':scope > .MuiCardContent-root').length !== 1;
        recognition('Resumen', incompatibleNote || !compact.querySelector('[data-hhr-round="frame"]'), encounterId);
      } else if (carePlan && settled(planMain) && planMain.querySelector('.MuiCard-root table')) {
        recognition('Plan de tratamiento', !planMain.querySelector('[data-hhr-plan="card"]'), encounterId);
      } else recognition(null, false, encounterId);
      // The module of this tab is marked in this pass: the veil of a change of tab may go.
      const tabReady =
        (tab.id !== tabIds.plan || Boolean(carePlan)) &&
        (tab.id !== tabIds.discharge || Boolean(globalThis.HhrFichaDischarge)) &&
        (tab.id !== tabIds.history || Boolean(globalThis.HhrHistoryDateNavigation));
      if (tabReady) transitions?.presented(tab.id);
      // Placed now, in the frame that draws what Eloísa has just rendered: a frame later the date
      // would be seen on its own line first. Skip forcing layout on skeleton waves still veiled by stage (DEC-186).
      const arrivingFrame = compact?.querySelector('[data-hhr-round="frame"][data-hhr-round-arriving]');
      const veiledArriving = Boolean(arrivingFrame && root.hasAttribute('data-hhr-ficha-loading') &&
        !globalThis.HhrFichaLoadingDom?.readingRow(arrivingFrame, compact, false, !desktop?.matches));
      cancelAnimationFrame(frame);
      if (!veiledArriving) update();
    };
    const revealFocus = event => round.revealTableControl(event.target);
    const events = new AbortController();
    const { signal } = events;
    window.addEventListener('focusin', revealFocus, { signal });
    window.addEventListener('scroll', schedule, { capture:true, passive:true, signal });
    window.addEventListener('resize', schedule, { signal });
    return Object.freeze({ refresh, refreshTimes: surfaces.refreshTimes, dispose: onTakeover => {
      disposed = true; cancelAnimationFrame(frame); transitions?.dispose();
      events.abort();
      sectionReport.schedule(null);
      setNoteDisclosure(null, null);
      const release = () => {
        reset();
        actions?.setIndex?.(null);
        actions?.setNewEvolution(null);
        actions?.refresh(null);
      };
      if (onTakeover) {
        round.stopWatching();
        return onTakeover(release);
      }
      release();
      delete document.documentElement.dataset.hhrFichaTheme;
    } });
  };
  globalThis.HhrNativeFichaPresentation = Object.freeze({ create });
})();
