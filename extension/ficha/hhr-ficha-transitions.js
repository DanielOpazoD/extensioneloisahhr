// A change of module in the compact ficha reads as one page, not as Eloísa's page and then this view
// (asked 27-11-2026). Two ways, one per browser:
// - With view transitions (Chrome 111+), a click on a tab is replayed inside a transition: the old view
//   stays on screen while Eloísa draws the new one, and the new one arrives by a short fade. The green bar,
//   the line of tabs and Centro HHR keep their place (hhr-ficha-transitions.css names them).
// - Without them, or with reduced motion, the content under the tabs is veiled from the click until the
//   presentation has marked the new module, at most 450 ms; the stylesheet lifts the veil by itself a
//   little later, should this script stop.
// Eloísa's tabs keep their words, their focus and what they do: the replayed click is the same click.
(() => {
  'use strict';
  const TAB = globalThis.HhrEloisaMap.select.chartTab;
  // The longest the old view waits for the new one; past it, the new one shows as it is.
  const cap = 450;
  // Once aria-selected flips inside a view transition, wait briefly for presented(tabId) so Compacto
  // marks the incoming module before the new frame is captured (DEC-118).
  const presentGrace = 160;

  // `trusted` says whether a click came from the person: only theirs is taken over.
  function create({ doc = globalThis.document, win = globalThis, trusted = event => event.isTrusted } = {}) {
    const root = doc.documentElement;
    let active = false, waiting = null, revealTimer = 0, replaying = false;
    let episode = null, current = null;

    const reduced = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const release = (reveal = true) => {
      if (!waiting) return;
      const done = waiting;
      waiting = null;
      win.clearTimeout(done.timer);
      win.clearTimeout(done.settleTimer);
      done.stop?.();
      done.stopCover?.();
      if (root.hasAttribute('data-hhr-ficha-settling')) {
        root.removeAttribute('data-hhr-ficha-settling');
        if (!reveal || Date.now() - done.startedAt >= 290) return done.resolve();
        root.setAttribute('data-hhr-ficha-revealing', '');
        win.clearTimeout(revealTimer);
        revealTimer = win.setTimeout(() => root.removeAttribute('data-hhr-ficha-revealing'), 220);
      }
      done.resolve();
    };
    const cancel = () => {
      const previous = current;
      current = null;
      try { previous?.transition?.skipTransition?.(); } catch { /* Already closed by the browser. */ }
      release(false);
      win.clearTimeout(revealTimer);
      if (root.hasAttribute('data-hhr-ficha-revealing')) root.removeAttribute('data-hhr-ficha-revealing');
      if (root.hasAttribute('data-hhr-ficha-switching')) root.removeAttribute('data-hhr-ficha-switching');
    };
    // Check both paths, including the grace timer when React is still mounting the module.
    const readyToShow = () => {
      const main = doc.querySelector('main');
      const loading = globalThis.HhrFichaLoadingDom;
      if (loading?.tabPending) return !loading.tabPending(main);
      return main && !main.querySelector(
        ':is(.MuiSkeleton-root,.MuiLinearProgress-root,.MuiCircularProgress-root,[data-hhr-round-arriving])' +
        ':not([hidden],:is([hidden],dialog,[role="dialog"],button,[role="button"],header.MuiAppBar-root) *)'
      );
    };
    // Waits for the target tab to be the selected one and for Eloísa to have committed it, or the cap.
    const wait = (target, { veil }) => new Promise(resolve => {
      if (veil) root.setAttribute('data-hhr-ficha-settling', '');
      waiting = { target, resolve, startedAt: Date.now(), timer: win.setTimeout(release, cap) };
      if (!veil) {
        // Inside a transition the page is not painted: a task after Eloísa selects the tab, its view is
        // drawn and the presentation marks it in the frame that the new state is taken from.
        const selected = () => doc.getElementById(target)?.getAttribute('aria-selected') === 'true';
        // Chrome intercepts pointer events while the old snapshot is held. Once the selected tab
        // has its own opaque HHR cover, let that cover handle the remaining network wait.
        const hub = doc === globalThis.document && globalThis.HhrDomObserverHub;
        const covered = () => {
          const id = globalThis.HhrFichaLoadingDom?.STAGE_ID;
          const stage = id && root.dataset.hhrFichaLoading === 'tab-body' && doc.getElementById(id);
          return stage && !stage.hasAttribute('data-hhr-loading-fading');
        };
        if (hub?.watchRootAttribute && globalThis.HhrFichaLoadingDom) {
          waiting.stopCover = hub.watchRootAttribute('data-hhr-ficha-loading', () => {
            if (waiting?.target === target && selected() && covered()) release();
          });
        }
        const settle = () => {
          if (waiting?.target !== target || waiting.settleTimer) return;
          if (covered()) { release(); return; }
          waiting.settleTimer = win.setTimeout(() => {
            if (waiting?.target === target && selected() && readyToShow()) release();
          }, presentGrace);
        };
        if (selected()) settle();
        else {
          let stop = () => {};
          const check = () => { if (selected()) { stop(); settle(); } };
          if (hub?.watchTree) {
            stop = hub.watchTree(check, {
              childList: true,
              attributes: ['aria-selected'],
              ignoreNoise: true,
            });
          } else {
            const observer = new MutationObserver(check);
            observer.observe(doc.body, { childList: true, attributes: true, attributeFilter: ['aria-selected'], subtree: true });
            stop = () => observer.disconnect();
          }
          waiting.stop = stop;
        }
      }
    });

    function onClick(event) {
      if (!active || replaying || !trusted(event) || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const tab = event.target.closest?.(TAB);
      if (!tab || tab.closest('dialog,[role="dialog"],[role="menu"],[hidden],[inert]') || tab.disabled || tab.getAttribute('aria-disabled') === 'true') return;
      if (tab.getAttribute('aria-selected') === 'true') {
        const pending = current?.id || waiting?.target;
        if (pending && pending !== tab.id) cancel();
        return;
      }
      cancel();
      if (typeof doc.startViewTransition !== 'function' || reduced()) { wait(tab.id, { veil: true }); return; }
      // The click reaches Eloísa inside the transition, once its old view has been taken.
      event.stopPropagation();
      event.preventDefault();
      root.setAttribute('data-hhr-ficha-switching', '');
      const run = { path: win.location?.pathname, id: tab.id };
      current = run;
      const replay = veil => {
        if (current !== run || run.replayed || !active || run.path !== win.location?.pathname) return;
        // React may have replaced the tab strip while Chrome captured the outgoing frame.
        const target = doc.getElementById(run.id);
        if (!target?.matches(TAB) || target.disabled || target.getAttribute('aria-disabled') === 'true' ||
            target.closest('[hidden],[inert],[aria-hidden="true"]')) return;
        run.replayed = true;
        const done = wait(run.id, { veil });
        if (target.getAttribute('aria-selected') === 'true') return done;
        replaying = true;
        try { target.click(); } finally { replaying = false; }
        return done;
      };
      const finish = () => {
        if (current !== run) return;
        current = null;
        root.removeAttribute('data-hhr-ficha-switching');
      };
      try {
        run.transition = doc.startViewTransition(() => replay(false));
        // skipTransition rejects ready independently of finished.
        run.transition.ready?.catch(() => {});
      } catch {
        try { replay(true); } finally { finish(); }
        return;
      }
      // An older animation may finish after a second tab has already taken over.
      const complete = async () => {
        try { await run.transition.finished; } catch { /* Chrome skipped the animation. */ }
        finally { finish(); }
      };
      void complete();
    }

    return Object.freeze({
      refresh(compact, encounterId = null) {
        if (active && (!compact || episode !== encounterId)) cancel();
        episode = encounterId;
        if (active === Boolean(compact)) return;
        active = Boolean(compact);
        if (active) {
          doc.addEventListener('click', onClick, true);
          win.addEventListener?.('pagehide', cancel);
        } else {
          doc.removeEventListener('click', onClick, true);
          win.removeEventListener?.('pagehide', cancel);
        }
      },
      /** The presentation has marked the module of this tab: the veil or transition may proceed (DEC-118). */
      presented(tabId) {
        if (!waiting || waiting.target !== tabId) return;
        if (readyToShow()) release();
      },
      dispose() { this.refresh(false); },
    });
  }
  globalThis.HhrFichaTransitions = Object.freeze({ create, cap });
})();
