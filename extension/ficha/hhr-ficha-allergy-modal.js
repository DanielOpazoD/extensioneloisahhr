/**
 * Optimized dialog presentation for populated Allergies / RAM sections (DEC-197).
 * Keeps Eloísa's native React-owned sections in place (0 reparenting, 0 HTTP, 0 storage):
 * hides populated inline cards from the Resumen flow and presents them as a centered dialog
 * triggered by the red pill in the green patient bar, strictly below native MUI dialogs (z-index 1300).
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaAllergyModal) return;

  const SECTION_IDS = Object.freeze(['allergyEntrySection', 'ramEntrySection']);
  const GRID_SLOT = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
  const TOP_OVERLAY = 'dialog[open],[role="dialog"]:not([aria-hidden="true"]),' +
    '[role="alertdialog"]:not([aria-hidden="true"]),.MuiModal-root:not(.MuiModal-hidden),.MuiMenu-root:not(.MuiModal-hidden)';

  const slotOf = sec => (sec?.parentElement?.matches(GRID_SLOT) && sec.parentElement.childElementCount === 1
    ? sec.parentElement : null);
  const hasTopOverlay = () => [...document.querySelectorAll(TOP_OVERLAY)].some(el => {
    const paper = el.matches?.('.MuiDialog-paper') ? el : el.querySelector?.('.MuiDialog-paper');
    return !(paper && globalThis.HhrEloisaMap?.isMinimizedDialog?.(paper));
  });
  const countOf = (id, state) => (id === 'ramEntrySection' ? state?.rams?.count : state?.allergies?.count) || 0;

  function create({ isSectionHidden, plain, unit, getState, getChip, isActive, onRefresh }) {
    let openId = '';
    let backdrop = null;
    let chrome = null;
    let keyAbort = null;
    let pendingId = '';
    let pendingTimer = 0;

    function clearPending() {
      pendingId = '';
      if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = 0; }
    }

    function teardown() {
      const wasOpen = Boolean(openId || backdrop?.isConnected || chrome?.isConnected);
      openId = '';
      keyAbort?.abort();
      keyAbort = null;
      backdrop?.remove();
      chrome?.remove();
      for (const orphan of document.querySelectorAll('[data-hhr-allergy-backdrop],[data-hhr-allergy-chrome]')) {
        orphan.remove();
      }
      for (const id of SECTION_IDS) globalThis.HhrFichaWindows?.resetPosition?.(document.getElementById(id));
      getChip()?.setAttribute('aria-expanded', 'false');
      return wasOpen;
    }

    function reset() {
      clearPending();
      return teardown();
    }

    function close({ restoreFocus = false } = {}) {
      const wasOpen = reset();
      if (wasOpen && isActive()) onRefresh();
      const chip = getChip();
      if (restoreFocus && chip?.isConnected) chip.focus({ preventScroll: true });
    }

    function focusCloseButton() {
      chrome?.querySelector('[data-hhr-allergy-close]')?.focus?.({ preventScroll: true });
    }

    function mountChrome(state) {
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.setAttribute('data-hhr-allergy-backdrop', '');
        backdrop.addEventListener('click', () => {
          if (!hasTopOverlay()) close({ restoreFocus: true });
        });
      }
      if (!chrome) {
        chrome = document.createElement('div');
        chrome.setAttribute('data-hhr-allergy-chrome', '');
      }
      backdrop.removeAttribute('aria-hidden');
      chrome.removeAttribute('aria-hidden');
      for (const orphan of document.querySelectorAll('[data-hhr-allergy-backdrop],[data-hhr-allergy-chrome]')) {
        if (orphan !== backdrop && orphan !== chrome) orphan.remove();
      }
      let closeBtn = chrome.querySelector('[data-hhr-allergy-close]');
      if (!closeBtn) {
        closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.setAttribute('data-hhr-allergy-close', '');
        closeBtn.setAttribute('aria-label', 'Cerrar diálogo de alergias');
        closeBtn.title = 'Cerrar (Esc)';
        closeBtn.addEventListener('click', () => close({ restoreFocus: true }));
      }
      const both = state.allergies.count > 0 && state.rams.count > 0;
      const existingTabs = chrome.querySelector('[data-hhr-allergy-tabs]');
      if (both) {
        const tabs = existingTabs || (() => {
          const box = document.createElement('div');
          box.setAttribute('data-hhr-allergy-tabs', '');
          box.setAttribute('role', 'group');
          box.setAttribute('aria-label', 'Sección de alerta');
          for (const id of SECTION_IDS) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-hhr-allergy-tab', id);
            btn.addEventListener('click', () => {
              if (openId === id) return;
              for (const secId of SECTION_IDS) globalThis.HhrFichaWindows?.resetPosition?.(document.getElementById(secId));
              openId = id;
              onRefresh();
            });
            box.append(btn);
          }
          return box;
        })();
        const [aBtn, rBtn] = tabs.children;
        aBtn.textContent = state.allergies.count > 1 ? `Alergias (${state.allergies.count})` : 'Alergias';
        rBtn.textContent = state.rams.count > 1 ? `RAM (${state.rams.count})` : 'RAM';
        aBtn.setAttribute('aria-pressed', String(openId === 'allergyEntrySection'));
        rBtn.setAttribute('aria-pressed', String(openId === 'ramEntrySection'));
        if (tabs.parentElement !== chrome) chrome.prepend(tabs);
      } else {
        existingTabs?.remove();
      }
      if (closeBtn.parentElement !== chrome) chrome.append(closeBtn);
      if (!backdrop.isConnected) document.body.append(backdrop);
      if (!chrome.isConnected) document.body.append(chrome);
      if (!keyAbort) {
        keyAbort = typeof AbortController === 'function' ? new AbortController() : null;
        document.addEventListener('keydown', event => {
          if (!openId || event.key !== 'Escape' || event.defaultPrevented || hasTopOverlay()) return;
          event.preventDefault();
          event.stopPropagation();
          close({ restoreFocus: true });
        }, keyAbort ? { capture: true, signal: keyAbort.signal } : true);
      }
    }

    function sync(state, set, patientName) {
      if (!state || (state.allergies.count <= 0 && state.rams.count <= 0)) {
        reset();
        return;
      }
      let focusNow = false;
      if (pendingId) {
        const candidate = countOf(pendingId, state) > 0
          ? pendingId
          : (state.allergies.count > 0 ? 'allergyEntrySection' : 'ramEntrySection');
        if (!isSectionHidden(document.getElementById(candidate))) {
          clearPending();
          openId = candidate;
          focusNow = true;
        }
      }
      if (openId) {
        if (countOf(openId, state) <= 0) {
          const other = SECTION_IDS.find(id => id !== openId && countOf(id, state) > 0);
          openId = other && !isSectionHidden(document.getElementById(other)) ? other : '';
        } else if (isSectionHidden(document.getElementById(openId))) {
          openId = '';
        }
      }
      const both = state.allergies.count > 0 && state.rams.count > 0;
      for (const id of SECTION_IDS) {
        const count = countOf(id, state);
        if (count <= 0) continue;
        const sec = document.getElementById(id);
        if (isSectionHidden(sec)) continue;
        const open = openId === id;
        const slot = slotOf(sec);
        if (slot) set(slot, 'data-hhr-allergy-dock', open ? 'open' : 'closed');
        set(sec, 'data-hhr-allergy-modal', open ? 'open' : 'closed');
        if (open) {
          if (both) set(sec, 'data-hhr-allergy-modal-tabs', '');
          const head = sec.querySelector(':scope > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-content');
          const context = [patientName, unit(count, 'registro', 'registros')].filter(Boolean).join(' · ');
          if (head && context) set(head, 'data-hhr-allergy-context', context);
        }
      }
      if (openId) {
        mountChrome(state);
        getChip()?.setAttribute('aria-expanded', 'true');
        globalThis.HhrFichaWindows?.sync?.();
        if (focusNow) focusCloseButton();
      } else {
        teardown();
      }
    }

    function open() {
      const state = getState();
      if (!isActive() || !state) return;
      if (openId) { close({ restoreFocus: true }); return; }
      const ids = state.allergies.count > 0 ? SECTION_IDS : ['ramEntrySection', 'allergyEntrySection'];
      const mounted = ids.find(id => countOf(id, state) > 0 && !isSectionHidden(document.getElementById(id)));
      if (mounted) {
        clearPending();
        openId = mounted;
        onRefresh();
        focusCloseButton();
        return;
      }
      const summaryTab = document.getElementById(globalThis.HhrEloisaMap.tabIds.summary) ||
        [...document.querySelectorAll('[role="tab"]')].find(tab => /^resumen$/i.test(plain(tab.textContent)));
      if (!summaryTab) return;
      const expectedKey = state.key || '';
      clearPending();
      pendingId = ids[0];
      summaryTab.click();
      let attempts = 0;
      const retry = () => {
        pendingTimer = 0;
        const live = getState();
        if (!isActive() || !pendingId || (expectedKey && live?.key !== expectedKey)) return;
        const ready = ids.find(id => countOf(id, live) > 0 && !isSectionHidden(document.getElementById(id)));
        if (ready) {
          clearPending();
          openId = ready;
          onRefresh();
          focusCloseButton();
          return;
        }
        if (++attempts < 15) pendingTimer = setTimeout(retry, 80);
        else pendingId = '';
      };
      pendingTimer = setTimeout(retry, 80);
    }

    return Object.freeze({ sync, open, close, teardown, reset });
  }

  globalThis.HhrFichaAllergyModal = Object.freeze({ create });
})();
