/**
 * Where things are in Eloísa (owner, 29-11-2026): one place that knows the route of a ficha, the green bar, the
 * title of a card, a column by its name. When Rayen changes one of them, it is changed here and every module follows.
 *
 * Read on saved pages (structure only, scripts/inspect/saved.mjs) and on the page itself. Pure: no DOM is touched
 * and nothing runs on load, so it can be loaded in every world (content scripts, page, service worker), as the
 * message contract beside it. scripts/check-eloisa-map.mjs keeps modules from writing their own copies again.
 */
(function (root) {
  'use strict';
  if (root.HhrEloisaMap?.select?.dialogMaximizeBtn && root.HhrEloisaMap?.select?.referencePreloadTriggers) return;
  const ORIGIN = 'https://fichamedico.rayensalud.cl';
  const BACKEND = 'https://fichamedicoback.rayensalud.cl';
  const SIGNATURE_RESULT = 'hhr:fichamedico-signature-result';
  const ENCOUNTER_EVENT = /^\/api\/encounter\/([1-9]\d{0,15})\/encounterEvent\/([1-9]\d{0,15})(\/confirmedEncounterEvent)?$/;
  const ADD_EVOLUTION = /^\/api\/encounter\/entrySummary\/observationEntry\/([1-9]\d{0,15})$/;
  const EDIT_UNSIGNED_EVOLUTION = /^\/api\/encounter\/([1-9]\d{0,15})\/encounterEvent\/([1-9]\d{0,15})\/observationEntry\/[1-9]\d{0,15}\/updatedCurrentEntry$/;
  // A ficha: /dashboard/encounter-list/<episode> (medical) or /dashboard/encounter-list-nurse/<episode> (nursing).
  const EPISODE_PATH = /\/dashboard\/encounter-list(?:-nurse)?\/(\d{1,16})(?:[/?#]|$)/;
  const EXACT_EPISODE_PATH = /^\/dashboard\/encounter-list(?:-nurse)?\/(\d+)\/?$/;
  const ROUTE_PATH = /^\/dashboard\/(encounter-list(?:-nurse)?)(?:\/\d+)?\/?$/;
  const ENCOUNTER_LINK = /\/dashboard\/encounter-list(?:-nurse)?(?:\/|\?)/;
  const CHART_PATH = /^\/dashboard\/encounter-list(?:-nurse)?\/([1-9]\d*)(?:\/|$)/;
  const CHART_DESTINATION = /^(\/dashboard\/encounter-list(?:-nurse)?)\/([1-9]\d*)\/?(?:\?referralGuid=[^#]*)?$/;
  // The page of a ficha, whole route: /dashboard/encounter-list[-nurse]/<episode>[/…]; and the lists themselves.
  const FICHA_PATH = /^\/dashboard\/encounter-list(?:-nurse)?\/\d+(?:\/.*)?$/;
  const WORKLIST_PATH = /^\/dashboard\/encounter-list(?:-nurse)?\/?$/;
  const pathOf = place => {
    if (!place) return '';
    if (typeof place === 'string') { try { return new URL(place, ORIGIN).pathname; } catch (_error) { return ''; } }
    return String(place.pathname ?? '');
  };

  const tabPrefix = 'encounter-event-tab-';
  const tabIds = Object.freeze({
    summary: tabPrefix + 'summary', history: tabPrefix + 'history', plan: tabPrefix + 'care-plan',
    execution: tabPrefix + 'care-plan-execute', discharge: tabPrefix + 'discharge',
    nurseDischarge: tabPrefix + 'nurse-discharge', antecedents: tabPrefix + 'antecedents',
  });
  // The medical and nursing notes can have a single presentation wrapper above
  // the stack. Keep the path anchored to the card, never descend into another card.
  const noteStack = '.MuiStack-root > .MuiStack-root > .MuiBox-root';
  const noteBlocks = [
    ':scope > .MuiCardContent-root > ' + noteStack,
    ':scope > .MuiCardContent-root > div:only-child:not([id],[role],[hidden],[inert],[aria-hidden="true"],[contenteditable],.MuiCard-root) > ' + noteStack,
  ];
  const select = Object.freeze({
    chartTab: '[role="tab"][id^="' + tabPrefix + '"]',
    antecedentsViewer: 'main iframe[src^="https://visor.saludenred.cl/"]',
    leftDrawer: '.MuiDrawer-anchorLeft, .MuiDrawer-paperAnchorLeft',
    // The green bar; its first stack holds the patient: the name, then pairs «label» «: value».
    bar: '#menu-app-bar-element',
    barPatient: '#menu-app-bar-element .MuiToolbar-root > .MuiStack-root',
    barName: '#menu-app-bar-element .MuiToolbar-root > .MuiStack-root > .MuiStack-root:first-child p.MuiTypography-root',
    // The label of each pair of the bar («RUN», «Diagnóstico», «Ubicación»…), the value after it.
    barLabels: '#menu-app-bar-element .MuiToolbar-root .MuiStack-root > span.MuiTypography-root:first-child',
    // The sections of the summary, each with its card, its title and its byline («Última actualización: …»).
    section: '[id$="EntrySection"]',
    cardTitle: '.MuiCardHeader-title',
    cardByline: '.MuiCardHeader-subheader',
    evolutionByline: ':scope > .MuiCardHeader-root .MuiCardHeader-subheader',
    orderSections: '#medicationEntrySection,#freeIndicationEntrySection,#procedureOrderEntrySection',
    historyRange: '#mui-component-select-addDays',
    evaluationInstruments: '#encounterFormEntry',
    evolutionCard: '#evolution',
    deviceSection: '#invasiveDeviceEntrySection',
    vitalCard: ':is(#vitalSignsEntry,#vitalSignEntryForm).MuiCard-root, :is(#vitalSignsEntry,#vitalSignEntryForm) > .MuiCard-root',
    evolutionLeadLabel: ':scope > .MuiCardContent-root > p.MuiTypography-root:first-child',
    evolutionBlocks: noteBlocks.join(','),
    evolutionCaption: noteBlocks.map(path => path + ' > .MuiTypography-caption').join(','),
    evolutionStandaloneText: ':scope > .MuiCardContent-root > :is(p,span).MuiTypography-root:only-child',
    // Eloísa's windows: the paper, its title (a form names it form-dialog-title) and its text field.
    dialogPaper: '.MuiDialog-paper',
    dialogTitle: '#form-dialog-title, .MuiDialogTitle-root, h2',
    dialogText: 'textarea:not([aria-hidden="true"])',
    dialogMinimized: '[aria-label="minimize-form"]:disabled',
    dialogMinimizeBtn: 'button[aria-label="minimize-form"]',
    dialogMaximizeBtn: 'button[aria-label="maximize-form"]',
    dialogCloseBtn: 'button[aria-label="close-form"]',
    referencePreloadTriggers: '[data-hhr-reading="vital-history"], #hhr-summary-new-evolution, .hhr-evo-entry,' +
      ' #summarybuttonform, .MuiSpeedDial-fab, .MuiSpeedDial-actions button,' +
      ' #medicationEntrySection button, #dilutionEntrySection button, #freeIndicationEntrySection button,' +
      ' [data-hhr-discharge="prescriptions"] button, [data-hhr-discharge="actions"] button',
    // The signature confirmation and the pending-changes snackbar (saved ficha, 30-11-2026).
    signatureTitle: ':scope > .MuiStack-root:first-child > h6.MuiTypography-root',
    signatureContent: ':scope > .MuiDialogContent-root',
    signatureGroup: ':scope > .MuiGrid-container',
    signatureActions: ':scope > .MuiStack-root:last-child',
    datePickerSegment: 'span.MuiPickersSectionList-sectionContent.MuiPickersInputBase-sectionContent',
    pendingChanges: '.MuiSnackbar-root > .MuiSnackbarContent-root[role="alert"]',
    pendingChangesMessage: ':scope > .MuiSnackbarContent-message',
    pendingChangesActions: ':scope > .MuiSnackbarContent-action',
    pendingDiscardDialog: '[aria-labelledby="alert-dialog-discard-ence-title"]',
    // The SpeedDial of new forms, and the menu opened by the summary's ⋮.
    summaryActionsMenu: '#summarybuttonform-actions[role="menu"]',
    summaryFormLabels: '[id^="summarybuttonform-action-"][id$="-label"]',
    cardMenu: '.MuiMenu-root:not(.MuiModal-hidden) [role="menu"]',
  });

  const words = el => String(el?.textContent || '').replace(/\s+/g, ' ').trim();

  function formActionRows(paper) {
    const rows = paper.querySelectorAll(':scope > .MuiDialogActions-root, :scope > form > :last-child, .MuiDialogContent-root form > :last-child');
    const fields = 'input:not([type="hidden"]), textarea, select, [role="combobox"], [contenteditable="true"]';
    return [...rows].filter(row => !row.matches(fields) && row.querySelector('button.MuiButton-root') && !row.querySelector(fields));
  }

  // During navigation two trees can coexist. Never attach to a hidden or ambiguous card.
  function uniqueCard(scope, selector) {
    let active = null;
    for (const card of scope.querySelectorAll(selector)) {
      if (card.closest('dialog,[role="dialog"],[hidden],main [inert],main [aria-hidden="true"]')) continue;
      if (active) return null;
      active = card;
    }
    return active;
  }

  root.HhrEloisaMap = Object.freeze({
    ORIGIN, BACKEND, EPISODE_PATH, SIGNATURE_RESULT, select, tabIds, tabPrefix, formActionRows,
    // During a route change two copies may coexist. Wait for a single native
    // target. An open dialog may hide the entire app from assistive technology.
    evolutionCardOf(scope) { return uniqueCard(scope, select.evolutionCard); },
    // Only this shape has room for the two-part diagnosis in the second column.
    diagnosisTableOf(section) {
      const card = section?.querySelector(':scope > :is(.MuiCard-root,.MuiPaper-root):only-child');
      if (card?.children.length !== 2 || !card.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title')) return null;
      const tables = card.querySelectorAll(':scope > .MuiCardContent-root table');
      const table = tables.length === 1 ? tables[0] : null;
      return table?.tHead?.rows[0]?.cells.length > 2 && this.columnIndex(table, /^diagn[oó]stico$/i) === 1 ? table : null;
    },
    entryRowOf(caption, list) {
      if (!caption?.parentElement?.parentElement) return null;
      const when = caption.parentElement, row = when.parentElement;
      const said = row.firstElementChild, action = when.lastElementChild;
      if (row.children.length !== 2 || row.lastElementChild !== when || when.children.length !== 2 ||
          when.firstElementChild !== caption || said.children.length !== 2 || !said.firstElementChild.matches('p.MuiTypography-body2') ||
          row.closest('dialog,[role=dialog],form') || row.querySelector('textarea,input,select,[contenteditable=true]')) return null;
      const message = said.lastElementChild;
      const observation = list?.contains(row);
      const button = action.matches('button') ? action : action.querySelector(':scope > button:only-child,:scope > :only-child > button:only-child');
      if (!button || !said.matches('div') || !when.matches('div')) return null;
      if (observation) {
        if (!button.matches('.MuiIconButton-root,.MuiIconButton-sizeSmall')) return null;
      } else if (!row.matches('.MuiBox-root > .MuiStack-root') || !said.matches('.MuiStack-root') || !when.matches('.MuiStack-root') ||
        !action.matches('.MuiStack-root') || button.parentElement !== action || !button.matches('.MuiIconButton-sizeSmall')) return null;
      const wrapped = message.matches('div') && message.querySelector(':scope > .MuiTypography-body2');
      if (!wrapped && !(observation && message.matches('.MuiTypography-body2'))) return null;
      return { row, said, observation };
    },
    evolutionHeadingOf(card) {
      const title = card?.querySelector(select.cardTitle);
      const name = words(title);
      if (/^evoluci[oó]n$/i.test(name)) return { title, nursing:false };
      if (/^valoraci[oó]n$/i.test(name)) return { title, nursing:true };
      return null;
    },
    isEmptyCare(value, name) {
      const message = words(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const match = /^no (?:se )?presenta (?:un )?(reposo|regimen) registrado(?: para este paciente)?\.?$/i.exec(message);
      return Boolean(match && (match[1].toLowerCase() === 'reposo' ? name === 'Reposo' : name === 'Régimen'));
    },
    alignedExamRows(table) {
      const heads = table?.tHead?.rows;
      if (heads?.length !== 1 || !heads[0].cells.length) return null;
      const width = heads[0].cells.length;
      const aligned = row => row.cells.length === width && [...row.cells].every(cell => cell.colSpan === 1 && cell.rowSpan === 1);
      if (!aligned(heads[0])) return null;
      const rows = [...table.tBodies].flatMap(body => [...body.rows]);
      return rows.every(aligned) ? rows : null;
    },
    deviceSectionOf(scope) { return uniqueCard(scope, select.deviceSection); },
    vitalCardOf(scope) { return uniqueCard(scope, select.vitalCard); },
    bedListUrl: 'https://hospitalizado.rayensalud.cl/#/bed',
    /** The native requests that edit an unsigned evolution, confirm or discard the pending event. */
    pendingWrite(input, method) {
      let url;
      try { url = new URL(input, ORIGIN); } catch { return null; }
      if (url.origin !== BACKEND) return null;
      const draft = (method === 'POST' && ADD_EVOLUTION.exec(url.pathname)) || (method === 'PUT' && EDIT_UNSIGNED_EVOLUTION.exec(url.pathname));
      if (draft) return { episode: draft[1], event: draft[2] || '', operation: 'stage' };
      const match = ENCOUNTER_EVENT.exec(url.pathname);
      if (!match) return null;
      const [, episode, event, confirmation] = match;
      if (method === 'PUT' && confirmation && url.searchParams.has('healthCarePractitionerRoleId')) return { episode, event, operation: 'sign' };
      if (method === 'DELETE' && !confirmation && url.searchParams.has('tid')) return { episode, event, operation: 'discard' };
      return null;
    },
    barDiagnosisLabel: doc => [...doc.querySelectorAll(select.barLabels)].find(label => /^diagn[oó]stico$/i.test(words(label))),
    isNutritionFormTitle: el => /^formularios (?:de )?nutrici[oó]n$/i.test(words(el)),
    /** The episode of a ficha's address (a Location, a URL or a string), or '' outside a ficha. */
    episodeOf: place => EPISODE_PATH.exec(pathOf(place))?.[1] || '',
    /** Positive numeric episode id from an href or path, or ''. */
    positiveEpisodeOf: place => {
      const id = EPISODE_PATH.exec(pathOf(place))?.[1] || '';
      return /^[1-9]\d*$/.test(id) ? id : '';
    },
    /** Exact episode id from /dashboard/encounter-list[-nurse]/<digits>[/], rejecting subpaths. */
    exactEpisodeOf: place => EXACT_EPISODE_PATH.exec(pathOf(place))?.[1] || '',
    /** Positive episode id from a chart pathname (/dashboard/encounter-list[-nurse]/<id>[/...]). */
    chartEpisodeOf: place => CHART_PATH.exec(pathOf(place))?.[1] || '',
    /** Canonical route prefix ('/dashboard/encounter-list' or '-nurse') for a worklist or exact episode path. */
    routeOf: place => { const m = ROUTE_PATH.exec(pathOf(place)); return m ? '/dashboard/' + m[1] : ''; },
    /** Whether a raw href points to a medical or nursing encounter list or episode. */
    isEncounterLink: href => ENCOUNTER_LINK.test(String(href || '')),
    /** Parses a worklist chart link href into [match, route, positiveEpisodeId] or null. */
    chartDestination: href => (typeof href === 'string' ? CHART_DESTINATION.exec(href) : null),
    /** Whether a route (a Location, a URL or a path) is the page of a ficha, or one of the lists of patients. */
    isFicha: place => FICHA_PATH.test(pathOf(place)),
    isNursingFicha: place => FICHA_PATH.test(pathOf(place)) && pathOf(place).startsWith('/dashboard/encounter-list-nurse/'),
    isWorklist: place => WORKLIST_PATH.test(pathOf(place)),
    /** Standalone pages opened from the left drawer. Neither is a patient's chart. */
    dashboardView(place) {
      switch (pathOf(place).replace(/\/$/, '')) {
        case '/dashboard/care-plan-execute': return 'care-execution';
        case '/dashboard/reports': return 'reports';
        default: return '';
      }
    },
    /** Whether an address is a page of Eloísa's Ficha Médico. */
    isFichaMedico: url => { try { return new URL(String(url)).origin === ORIGIN; } catch (_error) { return false; } },
    // Read the current headings once. Never infer one date from the position of the other.
    deviceColumns(table) {
      const head = table.tHead;
      if (head?.rows.length !== 1 || table.closest('dialog,[role=dialog],td,th')) return null;
      const cells = head.rows[0].cells;
      const columns = {width:cells.length};
      for (const cell of cells) {
        if (cell.colSpan !== 1 || cell.rowSpan !== 1) return null;
        const title = words(cell).toLowerCase();
        let name;
        if (/^(?:tipo de )?dispositivo(?: invasivo)?$/.test(title)) name = 'device';
        else if (/^fecha (?:de )?instalaci[oó]n$/.test(title)) name = 'install';
        else if (/^fecha (?:de )?(?:caducidad|vencimiento)$/.test(title)) name = 'expiry';
        else continue;
        columns[name] = name in columns ? -1 : cell.cellIndex;
      }
      return columns;
    },
    /** The index of the first column whose heading matches `name` (a RegExp or exact words), or -1. */
    columnIndex(table, name) {
      const rows = table?.tHead?.rows;
      if (rows?.length !== 1) return -1;
      let index = -1;
      for (const cell of rows[0].cells) {
        if (cell.colSpan !== 1 || cell.rowSpan !== 1) return -1;
        const label = words(cell);
        if (name instanceof RegExp ? name.test(label) : label === name) {
          if (index >= 0) return -1;
          index = cell.cellIndex;
        }
      }
      return index;
    },
    /** The rows of a table's body. */
    rowsOf: table => [...(table?.tBodies?.[0]?.rows || [])],
    /** Whether an Eloísa floating form dialog is currently minimized into its bottom dock bar. */
    isMinimizedDialog: paper => Boolean(paper?.querySelector?.(select.dialogMinimized)),
    words,
  });
})(globalThis);
