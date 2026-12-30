/**
 * Ejecución de cuidados as Eloísa lays it out (owner, 29-11-2026: «deja todo igual que sin nada de la extensión; solo
 * letras y tamaño, más compacto, sin cambios de distribución»). This module only says which page is Ejecución de
 * cuidados, so the sheets of the view (ficha/hhr-ficha-views.css) give it the type and the compact spacing of the
 * view. Its blocks, their order and their controls stay Eloísa's: no grid, no counts, no «Ahora», no «Ir a ahora».
 *
 * Works on the menu page (/dashboard/care-plan-execute); on the tab of the nursing ficha the presentation marks the
 * view itself (main[data-hhr-ficha-view="care-execution"]). Compact theme only.
 */
(() => {
  'use strict';

  const ANTIMIC_RE = /^(?:antimic\.?|antimicrobiano)$/i;
  const INTERACTIVE = 'button,a,input,select,textarea,table,.MuiChip-root';

  function markAntimic(root) {
    const keep = new Set();
    for (const td of root.querySelectorAll('table td')) {
      for (const chip of td.querySelectorAll('.MuiChip-root')) {
        const txt = (chip.querySelector(':scope > .MuiChip-label') || chip).textContent.replace(/\s+/g, ' ').trim();
        if (ANTIMIC_RE.test(txt)) { chip.setAttribute('data-hhr-care-hide', 'antimic'); keep.add(chip); }
      }
      for (const node of td.querySelectorAll('span,div,p')) {
        if (keep.has(node) || node.closest('[data-hhr-care-hide="antimic"]') || node.matches('.MuiChip-root')) continue;
        if (node.children.length > 1 || node.querySelector(INTERACTIVE)) continue;
        if (node.firstElementChild && !node.firstElementChild.matches('span,p,div')) continue;
        if (ANTIMIC_RE.test(node.textContent.replace(/\s+/g, ' ').trim())) {
          node.setAttribute('data-hhr-care-hide', 'antimic');
          keep.add(node);
        }
      }
    }
    for (const stale of root.querySelectorAll('[data-hhr-care-hide="antimic"]')) {
      if (!keep.has(stale)) stale.removeAttribute('data-hhr-care-hide');
    }
  }

  function create({documentRef = document} = {}) {
    let main = null;
    let cleaned = false;
    // What an older copy of the extension added: its marks and its floating «Ir a ahora».
    const forget = () => {
      const legacy = '[data-hhr-care-jump],[data-hhr-care-slots],[data-hhr-care-slot],[data-hhr-care-count]';
      for (const node of documentRef.querySelectorAll(legacy)) {
        if (node.hasAttribute('data-hhr-care-jump')) { node.remove(); continue; }
        for (const name of ['data-hhr-care-slots', 'data-hhr-care-slot', 'data-hhr-care-count']) node.removeAttribute(name);
      }
    };
    const clear = () => {
      if (main) {
        main.querySelectorAll('[data-hhr-care-form]').forEach(el => el.removeAttribute('data-hhr-care-form'));
        main.querySelectorAll('[data-hhr-care-hide="antimic"]').forEach(el => el.removeAttribute('data-hhr-care-hide'));
      }
      if (main?.hasAttribute('data-hhr-care-owns-view')) {
        main.removeAttribute('data-hhr-ficha-view');
        main.removeAttribute('data-hhr-care-owns-view');
        documentRef.documentElement.removeAttribute('data-hhr-care-owns-view');
      }
      main = null;
    };

    /** `page` is the page's main; `pathname` its route; `compact` whether the compact theme is on. */
    function refresh(page, {pathname = '', compact = false} = {}) {
      if (!cleaned) { cleaned = true; forget(); }
      if (!compact || !page || globalThis.HhrEloisaMap?.dashboardView(pathname) !== 'care-execution') { clear(); return; }
      if (main && main !== page) clear();
      main = page;
      if (!page.hasAttribute('data-hhr-ficha-view')) {
        page.setAttribute('data-hhr-ficha-view', 'care-execution');
        page.setAttribute('data-hhr-care-owns-view', '');
        // Said on the root as well, which the sheets ask instead of looking through the page for main.
        documentRef.documentElement.setAttribute('data-hhr-care-owns-view', '');
      }
      for (const form of page.querySelectorAll('form.MuiStack-root')) {
        form.toggleAttribute('data-hhr-care-form', Boolean(form.querySelector(':scope > h6')));
      }
      markAntimic(page);
    }

    return {refresh, clear};
  }

  globalThis.HhrCareExecution = Object.freeze({create});
})();
