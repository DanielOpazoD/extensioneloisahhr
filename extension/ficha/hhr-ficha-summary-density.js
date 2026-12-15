/** Present existing summary sections. A section without records stays in view: the round groups it under «Sin datos». */
(() => {
  'use strict';
  const protectedContent = [
    'button,a,input,select,textarea,[tabindex],[contenteditable],[role],[aria-label],[aria-labelledby]',
    '[aria-busy="true"],[title],svg,img,canvas,iframe,video,details',
    '.MuiAlert-root,.MuiSkeleton-root,.MuiCircularProgress-root,.MuiLinearProgress-root',
  ].join(',');
  const normalize = text => text.replace(/\s+/g, ' ').trim();

  // Only lay out a heading beside a single read-only value. Rich or unfamiliar content keeps its native flow.
  function shortReading(section) {
    if (section.id === 'observationEntrySection' || section.querySelector(protectedContent + ',table,li,br,hr')) return false;
    const surface = section.querySelector(':scope > .MuiCard-root:only-child') || section;
    const heading = surface.querySelector(':scope > :is(h2,h3,h4),:scope > .MuiCardHeader-root');
    if (!heading || heading.querySelector('.MuiCardHeader-subheader')) return false;
    const content = normalize(surface.textContent);
    if (content.length > 110) return false;
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    let values = 0;
    while (walker.nextNode()) {
      if (!heading.contains(walker.currentNode) && walker.currentNode.textContent.trim()) values++;
    }
    return values === 1;
  }

  // The badge describes visible records in a single native table, never a clinical total.
  function medicationTotal(section) {
    if (section.hasAttribute('data-hhr-folded')) return null;
    const title = section.querySelector('.MuiCardHeader-title,h2,h3,h4');
    if (!title || !/^fármacos$/i.test(normalize(title.textContent))) return null;
    const tables = section.querySelectorAll('table');
    const busy = '[aria-busy="true"],.MuiSkeleton-root,.MuiPagination-root,.MuiTablePagination-root,[role="progressbar"]';
    if (tables.length !== 1 || section.querySelector(busy)) return null;
    const bodies = tables[0].tBodies;
    if (bodies.length !== 1 || tables[0].tFoot) return null;
    const rows = [...bodies[0].rows];
    return rows.length && rows.every(row => row.cells.length > 1 && !row.hidden && row.getClientRects().length)
      ? { title, count:rows.length } : null;
  }

  // A split native row can wrap each section in one or more layout elements.
  function readingPair(alert, evolution) {
    if (!alert || !evolution || !alert.closest('main')?.contains(evolution)) return null;
    let left = alert;
    while (left.parentElement && !left.parentElement.contains(evolution)) left = left.parentElement;
    const parent = left.parentElement;
    if (!parent || parent.matches('main,body,html') || parent.children.length !== 2 ||
        parent.firstElementChild !== left || !parent.lastElementChild.contains(evolution) ||
        parent.querySelector('[role="tablist"]:not(.hhr-evo-tabs),[data-hhr-ficha-sections]')) return null;
    return parent;
  }

  function singleBriefAlert(section) {
    if (!section || section.querySelector('input,textarea,select,table,br,[aria-busy="true"],[role=progressbar],.MuiSkeleton-root')) return false;
    const entries = section.querySelectorAll('.MuiAlert-root,[role=alert],li,.MuiChip-root');
    if (!entries.length) return shortReading(section);
    const entry = entries[0];
    if (![...entries].every(el => el === entry || entry.contains(el)) ||
        entry.querySelectorAll('li,.MuiChip-root').length > 1) return false;
    const heading = section.querySelector('h2,h3,h4,h5,h6,.MuiCardHeader-title');
    const message = normalize(entry.textContent);
    return !!message && message.length <= 88 &&
      normalize(section.textContent).replace(heading ? normalize(heading.textContent) : '', '').trim() === message;
  }

  function create(sectionIds) {
    const primary = new Set(['observationEntrySection', 'diagnosisEntrySection', 'vitalSignsEntry', 'vitalSignEntryForm']);
    const ids = [...sectionIds];
    const orderedIds = [...ids.filter(id => primary.has(id)), ...ids.filter(id => !primary.has(id))];
    let episode;
    let grids = new Set();
    let activeSections = new Set();

    let pair, countTitle, alert;
    let previousMeta = new Map();
    const setMeta = (meta, el, name, value) => {
      if (!el) return;
      let attrs = meta.get(el);
      if (!attrs) { attrs = new Map(); meta.set(el, attrs); }
      attrs.set(name, value);
    };
    const syncMeta = nextMeta => {
      for (const [el, prevMap] of previousMeta) {
        const nextMap = nextMeta.get(el);
        for (const attr of prevMap.keys()) if (!nextMap || !nextMap.has(attr)) el.removeAttribute(attr);
      }
      for (const [el, nextMap] of nextMeta) {
        const prevMap = previousMeta.get(el);
        for (const [attr, value] of nextMap) if (!prevMap || prevMap.get(attr) !== value || el.getAttribute(attr) !== value) el.setAttribute(attr, value);
      }
      previousMeta = nextMeta;
    };

    const vitals = globalThis.HhrFichaVitalStrip.create();
    let observedMeds = null, countObserver = null, nearby = false;
    // Defer only the optional badge. Native rows, actions and alerts stay available.
    function countWhenNear(section) {
      if (observedMeds !== section) {
        countObserver?.disconnect();
        countObserver = null;
        observedMeds = section;
        nearby = false;
        if (section && typeof IntersectionObserver === 'function') {
          const observer = new IntersectionObserver(entries => {
            if (observer !== countObserver || !entries.length) return;
            nearby = section.isConnected && entries.at(-1).isIntersecting;
            updateCount(nearby ? medicationTotal(section) : null);
          }, { rootMargin:'200px 0px' });
          countObserver = observer;
          observer.observe(section);
        }
      }
      return section && (!countObserver || nearby) ? medicationTotal(section) : null;
    }
    function updateCount(total) {
      if (countTitle && countTitle !== total?.title) countTitle.removeAttribute('data-hhr-visible-medications');
      countTitle = total?.title;
      if (countTitle && countTitle.dataset.hhrVisibleMedications !== String(total.count)) {
        countTitle.dataset.hhrVisibleMedications = String(total.count);
      }
    }

    function updateGrids() {
      const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
      const meta = new Map();
      const sections = new Set();
      let meds = null, nextAlert = null, evolution = null;
      for (const id of orderedIds) {
        const el = document.getElementById(id);
        if (!el?.closest('main')) continue;
        sections.add(el);
        if (id === 'medicationEntrySection') meds = el;
        if (id === 'alertEntrySection') nextAlert = el;
        if (id === 'observationEntrySection') evolution = el;
      }
      const total = countWhenNear(meds);
      for (const el of activeSections) if (!sections.has(el)) el.removeAttribute('data-hhr-ficha-summary-card');
      for (const el of sections) {
        const size = el.id === 'observationEntrySection' || el.querySelector('table') ? 'wide' :
          shortReading(el) ? 'brief' : 'regular';
        if (el.getAttribute('data-hhr-ficha-summary-card') !== size) el.setAttribute('data-hhr-ficha-summary-card', size);
        if (el.parentElement?.matches(GRID_ITEM) && (size === 'wide' || size === 'brief')) {
          setMeta(meta, el.parentElement, 'data-hhr-summary-item', size);
        }
        const cards = Array.from(el.children).filter(child => child.classList.contains('MuiCard-root'));
        if (!cards.length) setMeta(meta, el, 'data-hhr-summary-card-shape', 'bare');
        else if (el.childElementCount === 1 && el.firstElementChild === cards[0]) {
          setMeta(meta, el, 'data-hhr-summary-card-shape', 'only-card');
        }
        for (const card of cards) {
          const soleAction = card.querySelector(':scope > .MuiCardActions-root > button:only-child');
          if (soleAction && card.querySelector(':scope > .MuiCardHeader-root') && (
            soleAction.matches(':is([aria-label*="imprimir" i],[title*="imprimir" i])') ||
            Boolean(soleAction.querySelector('[data-testid^="Print"]')) ||
            globalThis.HhrSharedUtils?.materialIconKind?.(soleAction.querySelector('svg')) === 'print'
          )) {
            setMeta(meta, card, 'data-hhr-summary-print-card', '');
          }
        }
        for (const stackCard of el.querySelectorAll('.MuiCardContent-root > .MuiStack-root > .MuiCard-root')) {
          for (let sib = stackCard.nextElementSibling; sib; sib = sib.nextElementSibling) {
            if (sib.matches('.MuiCard-root')) { setMeta(meta, stackCard, 'data-hhr-summary-stack-multi', ''); break; }
          }
        }
      }
      if (alert !== nextAlert) alert?.removeAttribute('data-hhr-brief-alert');
      alert = nextAlert;
      alert?.toggleAttribute('data-hhr-brief-alert', singleBriefAlert(alert));
      if (alert) {
        if (alert.nextElementSibling?.id === 'observationEntrySection') setMeta(meta, alert, 'data-hhr-alert-before-obs', '');
        if (!alert.querySelector(':scope > .MuiCard-root')) setMeta(meta, alert, 'data-hhr-alert-bare', '');
      }
      vitals.refresh([...sections].find(el => el.id === 'vitalSignsEntry' || el.id === 'vitalSignEntryForm'));
      updateCount(total);
      activeSections = sections;
      const nextPair = readingPair(nextAlert, evolution);
      if (pair !== nextPair) {
        pair?.removeAttribute('data-hhr-ficha-reading-pair');
        nextPair?.setAttribute('data-hhr-ficha-reading-pair', '');
        pair = nextPair;
      }
      if (pair) {
        const first = pair.firstElementChild;
        if (first?.matches('[data-hhr-brief-alert]') || first?.querySelector('[data-hhr-brief-alert]')) {
          setMeta(meta, pair, 'data-hhr-reading-pair-brief', '');
        }
      }
      const items = new Set([...sections].map(el =>
        el.parentElement.matches(GRID_ITEM) && el.parentElement.children.length === 1 ? el.parentElement : el
      ));
      const next = new Set();
      const parents = new Set();
      for (const item of items) parents.add(item.parentElement);
      for (const parent of parents) {
        if (parent?.childElementCount > 1 && Array.prototype.every.call(parent.children, child => items.has(child))) next.add(parent);
      }
      for (const grid of grids) if (!next.has(grid)) grid.removeAttribute('data-hhr-ficha-summary-grid');
      for (const grid of next) grid.toggleAttribute('data-hhr-ficha-summary-grid', true);
      grids = next;
      syncMeta(meta);
    }

    function clear() {
      syncMeta(new Map());
      vitals.clear();
      alert?.removeAttribute('data-hhr-brief-alert'); alert = null;
      pair?.removeAttribute('data-hhr-ficha-reading-pair');
      pair = null;
      updateCount(countWhenNear(null));
      for (const grid of grids) grid.removeAttribute('data-hhr-ficha-summary-grid');
      grids.clear();
      for (const el of activeSections) el.removeAttribute('data-hhr-ficha-summary-card');
      activeSections.clear();
      episode = null;
    }
    function refresh(encounter, row, isSummary = Boolean(row)) {
      if (!isSummary) { clear(); return; }
      // Keep only layout bookkeeping. Never carry measurements or counts across encounters.
      if (episode !== encounter) {
        vitals.clear();
        updateCount(countWhenNear(null));
      }
      episode = encounter;
      updateGrids();
    }
    return { refresh, clear };
  }
  globalThis.HhrFichaSummaryDensity = Object.freeze({ create });
})();
