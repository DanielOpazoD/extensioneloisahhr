// Structure of the loading surfaces shared by first load, navigation and same-page refreshes.
// These checks run before paint. No geometry reads, patient data, copies of the old DOM or network hooks.
(() => {
  'use strict';
  const STAGE_ID = 'hhr-ficha-loading-stage';
  const CARD_SKELETON = '.MuiCard-root > .MuiCardContent-root > .MuiSkeleton-root:first-child';
  const COMPACT_WORKLIST_LOADING = '[data-hhr-worklist-loading], .hhr-worklist-loading, .hhr-care-loading';
  const WORKLIST_SKELETON = 'table .MuiSkeleton-root, .MuiTableContainer-root .MuiSkeleton-root, .MuiCircularProgress-root';
  const TAB_LOADER = '.MuiLinearProgress-root, .MuiSkeleton-root, .MuiCircularProgress-root';

  const DIALOG_OR_HIDDEN = '[hidden],dialog,[role="dialog"]';
  const LOADER_EXCLUDED = 'dialog,[role="dialog"],button,[role="button"],header.MuiAppBar-root,[hidden]';
  const hasVisible = (scope, selector, excluded = DIALOG_OR_HIDDEN) => Boolean(scope) &&
    Array.prototype.some.call(scope.querySelectorAll(selector), el => !el.hidden && !el.closest(excluded));
  const hasVisibleProgress = scope => hasVisible(scope, '.MuiLinearProgress-root');
  const hasVisibleLoader = (scope, selector, ignoreSelector = '') =>
    hasVisible(scope, selector, ignoreSelector ? LOADER_EXCLUDED + ',' + ignoreSelector : LOADER_EXCLUDED);
  const hasCompactWorklistLoader = scope => hasVisible(scope, COMPACT_WORKLIST_LOADING);
  const hasVisibleAlert = scope => hasVisible(scope, '[role="alert"], .MuiAlert-root');

  function hasRealWorklistRow(scope) {
    if (!scope) return false;
    return [...scope.querySelectorAll('table tbody tr')].some(
      row => !row.hidden && row.getAttribute('aria-hidden') !== 'true' &&
        !row.closest(DIALOG_OR_HIDDEN + ',' + COMPACT_WORKLIST_LOADING) &&
        !row.querySelector('.MuiSkeleton-root, .MuiCircularProgress-root')
    );
  }

  function hasVisibleText(root) {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;
      if (node.nodeType === 3) {
        if (/\S/.test(node.nodeValue || '')) return true;
        continue;
      }
      if (node.nodeType !== 1) continue;
      const tag = node.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || tag === 'LINK' ||
          node.classList?.contains('MuiSpeedDial-root')) continue;
      for (let child = node.lastChild; child; child = child.previousSibling) {
        stack.push(child);
      }
    }
    return false;
  }

  function hasNonScriptBodyContent(doc) {
    if (!doc.body) return false;
    for (const el of doc.body.children) {
      if (el.id === STAGE_ID || el.hidden || el.matches?.('script,style,template,link')) continue;
      if (el.matches?.('main,header') ||
          el.querySelector?.('main,header,h1,h2,h3,table,button,input,form,[role="tab"]')) {
        return true;
      }
      if (hasVisibleText(el)) return true;
    }
    return false;
  }

  function createStageElement(doc, kind = 'ficha') {
    const stage = doc.createElement('div');
    stage.id = STAGE_ID;
    stage.dataset.hhrStageKind = kind;
    stage.setAttribute('aria-hidden', 'true');
    const topHint = kind === 'tab' ? '' : '<div class="hhr-loading-topbar-hint"></div>';
    if (kind === 'worklist' || kind === 'tab') {
      const rows = '<div class="hhr-loading-row"></div>'.repeat(6);
      stage.innerHTML = topHint +
        '<div class="hhr-loading-worklist">' +
          (kind === 'worklist' ? '<div class="hhr-loading-card hhr-loading-toolbar"></div>' : '') +
          '<div class="hhr-loading-card hhr-loading-table">' + rows + '</div>' +
        '</div>';
      return stage;
    }
    stage.innerHTML = topHint +
      '<div class="hhr-loading-grid">' +
        '<div class="hhr-loading-card hhr-loading-diagnosis"></div>' +
        '<div class="hhr-loading-round">' +
          '<div class="hhr-loading-card hhr-loading-note"></div>' +
          '<div class="hhr-loading-side">' +
            '<div class="hhr-loading-card hhr-loading-handoff"></div>' +
            '<div class="hhr-loading-card hhr-loading-alerts"></div>' +
          '</div>' +
        '</div>' +
        '<div class="hhr-loading-lower">' +
          '<div class="hhr-loading-card hhr-loading-vitals"></div>' +
          '<div class="hhr-loading-card hhr-loading-care"></div>' +
        '</div>' +
        '<div class="hhr-loading-quiet"></div>' +
      '</div>';
    return stage;
  }

  // React can replace a whole page before the signature result, or much later in a second wave.
  // Check only inserted subtrees, not every cell of the live chart on every mutation.
  const ARRIVING = '[data-hhr-round-arriving]';
  const BUSY = ':is(main,[role="tabpanel"],[data-hhr-round="frame"])[aria-busy="true"]';
  const SIGNAL = TAB_LOADER + ', ' + ARRIVING + ', ' + BUSY;
  const EXCLUDE = DIALOG_OR_HIDDEN + ',button,[role="button"],[role="menu"],[role="listbox"],.MuiPopover-root,.MuiSnackbar-root';
  // A floating confirmation belongs to the preceding action, not the new panel.
  const panelAlert = main => hasVisible(main, '[role="alert"], .MuiAlert-root', EXCLUDE);
  const panelBusy = main => main.matches(BUSY) || hasVisible(main, BUSY, EXCLUDE);
  const tabPending = main => !main || (!panelAlert(main) && (
    panelBusy(main) || hasVisible(main, ARRIVING, EXCLUDE) ||
    hasVisible(main, TAB_LOADER, EXCLUDE + ',header.MuiAppBar-root') || !hasPanelContent(main)
  ));
  const PANEL = 'main,[data-hhr-round="frame"],[role="tabpanel"]';
  function mayReload(records) {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.attributeName === 'hidden' && !record.target.hidden && record.target.matches(SIGNAL)) return true;
        if (record.attributeName === 'aria-busy' && record.target.matches(BUSY)) return true;
        if (record.attributeName === 'data-hhr-round-arriving' && record.target.hasAttribute(record.attributeName)) return true;
        continue;
      }
      if (record.type && record.type !== 'childList') continue;
      for (const node of record.removedNodes || []) {
        if (node.nodeType === 1 && !node.isConnected && node.matches(PANEL)) return true;
      }
      for (const node of record.addedNodes || []) {
        if (node.nodeType !== 1 || !node.isConnected || node.id === STAGE_ID || node.id?.startsWith('hhr-')) continue;
        if (node.matches(SIGNAL) && !node.closest(EXCLUDE)) return true;
        if (node.childElementCount && hasVisible(node, SIGNAL, EXCLUDE)) return true;
      }
    }
    return false;
  }

  // A loading button, floating menu or a background refresh of one card must not veil usable content.
  const summaryAvailable = main => hasRealWorklistRow(main) || hasVisible(main,
    '.MuiCardContent-root > :not(.MuiSkeleton-root,.MuiLinearProgress-root,.MuiCircularProgress-root)'
  );
  function readReload(main, worklist) {
    if (!main) return 'gap';
    if (panelAlert(main)) return 'alert';
    const busy = panelBusy(main);
    if (worklist) {
      if (hasRealWorklistRow(main) || hasCompactWorklistLoader(main)) return 'ready';
      if (busy || hasVisibleLoader(main, WORKLIST_SKELETON + ', .MuiLinearProgress-root')) return 'loading';
    } else {
      if (hasVisible(main, ARRIVING)) return 'loading';
      const pending = busy || hasVisible(main, TAB_LOADER, EXCLUDE);
      if (pending) {
        // An estimated-discharge form may already exist among a whole page of placeholders.
        if (hasVisible(main, 'header.MuiAppBar-root .MuiSkeleton-root', EXCLUDE)) return 'loading';
        if (!summaryAvailable(main)) {
          if (hasVisible(main, CARD_SKELETON, EXCLUDE)) return 'loading';
          if (!hasVisible(main, 'form,textarea,[contenteditable="true"],section p,[role="tabpanel"] p', EXCLUDE)) return 'loading';
        }
      }
    }
    // Between unmount and the new panel only tabs may remain. No text, values or identifiers are retained.
    return hasPanelContent(main) ? 'ready' : 'gap';
  }

  function hasPanelContent(main) {
    return Boolean(main) && Array.from(main.childNodes).some(el => el.nodeType === 3 ? /\S/.test(el.nodeValue) : el.nodeType === 1 &&
      !el.matches('header,.MuiAppBar-root,.MuiSpeedDial-root,[role="tablist"],' + EXCLUDE) &&
      (el.matches('table,form,.MuiCard-root') || el.querySelector('table,form,.MuiCard-root') || hasVisibleText(el))
    );
  }

  globalThis.HhrFichaLoadingDom = Object.freeze({
    STAGE_ID, CARD_SKELETON, COMPACT_WORKLIST_LOADING, WORKLIST_SKELETON, TAB_LOADER,
    hasVisibleProgress, hasVisibleLoader, hasCompactWorklistLoader, hasVisibleAlert, hasRealWorklistRow,
    hasVisibleText, hasNonScriptBodyContent, createStageElement, mayReload, readReload, tabPending,
  });
})();
