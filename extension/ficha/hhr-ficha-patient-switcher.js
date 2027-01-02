// The name of the patient in Eloísa's green bar opens the list of hospitalized patients: the owner asked to
// change of patient from the ficha, in the lista de trabajo médico and in Gestión de cuidados. Each patient
// is a link to the same view of its own episode. The list is read once a minute from the active census
// (one read, the service worker owns it); the name keeps its words and its place.
(() => {
  'use strict';
  const { select } = globalThis.HhrEloisaMap;
  const NAME = select.barName;
  const PENDING_CHANGES = select.pendingChanges;
  const fresh = 60_000;
  const WARMUP_TTL_MS = 4_000;
  const EDITABLE = 'input,textarea,select,[contenteditable="true"],[contenteditable=""]';
  const { plain, el } = globalThis.HhrSharedUtils;
  // The address of the same view for another episode: the last number of the path is the episode.
  const hrefFor = (encounterId, path = location.pathname) => /\/\d+\/?$/.test(path) ? path.replace(/\/\d+(\/?)$/, '/' + encounterId + '$1') : null;
  // Return destination to the originating list (medical or nursing) from a patient chart (DEC-195).
  const worklistReturnOf = (path = location.pathname) => {
    const map = globalThis.HhrEloisaMap;
    const href = map?.isFicha?.(path) ? map.routeOf(path) : '';
    if (!href) return null;
    const label = map.isNursingFicha(path) ? 'Gestión de cuidados' : 'Lista de trabajo médico';
    return { href, label, title: 'Volver a ' + label };
  };
  const isSafeWorklistHref = href => href.startsWith('/') && !href.startsWith('//') &&
    !/[?#]/.test(href) && Boolean(globalThis.HhrEloisaMap?.isWorklist?.(href));
  const createBackIcon = () => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M19 12H5m6-6-6 6 6 6');
    svg.append(path);
    return svg;
  };
  // A patient is placed by the code of the bed, which already names its room (H1C1 in room H1): the owner
  // asked for that code alone (27-11-2026). Without a bed, the room.
  const placeOf = patient => String(patient.bed || '').trim() || String(patient.room || '').trim();
  const searchable = patient => [patient.name, patient.room, patient.bed].map(part => String(part || '')).join(' ');
  const isEditable = node => Boolean(node && typeof node.closest === 'function' && node.closest(EDITABLE));
  const SPA_NAV_TIMEOUT_MS = 120;
  const TAB_KEY = 'hhr-ficha-round-tab-v1';
  const TAB_TTL_MS = 15_000;
  let navSeq = 0;

  const mainChartTabs = () => [...document.querySelectorAll('[role="tablist"] [role="tab"]')]
    .filter(tab => !tab.closest('dialog,[role="dialog"],.MuiDialog-paper,[hidden],[aria-hidden="true"]'));
  const readActiveChartTab = () => {
    const active = mainChartTabs().find(tab => tab.getAttribute('aria-selected') === 'true');
    const name = plain(active?.textContent || '');
    return name && name !== 'resumen' ? name : '';
  };
  const clearRememberedTab = () => { try { sessionStorage.removeItem(TAB_KEY); } catch { /* ignore */ } };
  const targetEncOfHref = href => String(globalThis.HhrEloisaMap?.positiveEpisodeOf?.(href) || '');
  const rememberActiveChartTab = (fromEnc, toEnc = '') => {
    const tab = readActiveChartTab();
    if (!tab) { clearRememberedTab(); return ''; }
    try {
      sessionStorage.setItem(TAB_KEY, JSON.stringify({
        tab, fromEnc: String(fromEnc || ''), toEnc: String(toEnc || ''), at: Date.now(),
      }));
    } catch { /* ignore */ }
    return tab;
  };
  const peekRememberedTab = encId => {
    try {
      const raw = sessionStorage.getItem(TAB_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.tab !== 'string' || !parsed.tab || Date.now() - Number(parsed.at || 0) > TAB_TTL_MS) {
        clearRememberedTab();
        return null;
      }
      const target = String(encId || '');
      if (String(parsed.fromEnc || '') === target) return null;
      if (parsed.toEnc && String(parsed.toEnc) !== target) return null;
      return parsed;
    } catch { clearRememberedTab(); return null; }
  };

  /** Requests SPA navigation via MAIN-world Next.js router so warm-up cache survives, with safe fallback (DEC-096). */
  function spaNavigate(href, {
    fallback = url => window.location.assign(url),
    post = payload => window.postMessage(payload, window.location.origin),
    win = window,
    timeoutMs = SPA_NAV_TIMEOUT_MS,
    tab = '',
  } = {}) {
    const cleanHref = typeof href === 'string' ? href.trim() : '';
    if (!cleanHref) return false;
    const allowed = Boolean(globalThis.HhrEloisaMap?.chartDestination?.(cleanHref)) || isSafeWorklistHref(cleanHref);
    if (!allowed || typeof post !== 'function' || typeof win?.addEventListener !== 'function') {
      fallback(cleanHref);
      return false;
    }
    const reqId = 'hhr-nav-' + (++navSeq) + '-' + Date.now();
    let settled = false;
    let timer = 0;
    const onAck = event => {
      if (settled || event.source !== win || event.origin !== win.location?.origin) return;
      const data = event.data;
      if (!data || data.type !== 'HHR_SPA_NAVIGATE_ACK' || data.reqId !== reqId) return;
      settled = true;
      win.clearTimeout(timer);
      win.removeEventListener('message', onAck);
      if (!data.handled) fallback(cleanHref);
    };
    win.addEventListener('message', onAck);
    timer = win.setTimeout(() => {
      if (settled) return;
      settled = true;
      win.removeEventListener('message', onAck);
      fallback(cleanHref);
    }, timeoutMs);
    try {
      post({ type: 'HHR_SPA_NAVIGATE', href: cleanHref, reqId, ...(tab ? { tab } : {}) });
      return true;
    } catch {
      settled = true;
      win.clearTimeout(timer);
      win.removeEventListener('message', onAck);
      fallback(cleanHref);
      return false;
    }
  }

  function create({
    readRoster,
    postWarmup = payload => window.postMessage(payload, window.location.origin),
    navigate = (href, opts) => spaNavigate(href, opts),
  } = {}) {
    let name = null, nameRow = null, pendingPill = null, backLink = null, backToolbar = null;
    let popover = null, guard = null, roster = null, readAt = 0, reading = null, current = '', opener = null;
    let step = 0;
    let lastWarmedEnc = '', lastWarmedAt = 0, stopPending = null;
    let bypassUnload = false, bypassTimer = 0, tabRestoreTimer = 0, tabManualStop = null, tabWatchStop = null;
    const cancelTabRestore = () => {
      if (tabRestoreTimer) { clearTimeout(tabRestoreTimer); tabRestoreTimer = 0; }
      if (tabWatchStop) { tabWatchStop(); tabWatchStop = null; }
      if (tabManualStop) { tabManualStop(); tabManualStop = null; }
    };
    const restoreRememberedTab = (encounterId, priorTabList = null) => {
      cancelTabRestore();
      const pending = peekRememberedTab(encounterId);
      if (!pending) return;
      const onUserTab = event => {
        if (event.isTrusted && event.target?.closest?.('[role="tab"]')) {
          clearRememberedTab();
          cancelTabRestore();
        }
      };
      document.addEventListener('click', onUserTab, true);
      tabManualStop = () => document.removeEventListener('click', onUserTab, true);
      const trySelect = () => {
        if (current !== String(encounterId || '')) { cancelTabRestore(); return true; }
        const tabs = mainChartTabs();
        if (priorTabList && tabs[0]?.closest('[role="tablist"]') === priorTabList &&
            document.documentElement.hasAttribute('data-hhr-ficha-loading')) return false;
        const target = tabs.find(tab => plain(tab.textContent) === pending.tab);
        if (!target) return false;
        clearRememberedTab();
        cancelTabRestore();
        if (target.getAttribute('aria-selected') !== 'true') target.click();
        return true;
      };
      if (trySelect()) return;
      const stops = [];
      const scope = document.body || document.documentElement;
      const hub = globalThis.HhrDomObserverHub;
      if (scope && hub?.watchTree) {
        stops.push(hub.watchTree(trySelect, { childList: true, coalesce: 'raf', ignoreNoise: true }));
        if (hub.watchRootAttribute) stops.push(hub.watchRootAttribute('data-hhr-ficha-loading', trySelect));
      } else if (scope && hub?.watchElement) {
        stops.push(hub.watchElement(scope, trySelect, { childList: true, subtree: true, coalesce: 'microtask' }));
        if (hub.watchRootAttribute) stops.push(hub.watchRootAttribute('data-hhr-ficha-loading', trySelect));
      } else if (scope && typeof MutationObserver === 'function') {
        const obs = new MutationObserver(() => { trySelect(); });
        obs.observe(scope, { childList: true, subtree: true });
        obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-hhr-ficha-loading'] });
        stops.push(() => obs.disconnect());
      }
      if (stops.length) tabWatchStop = () => { while (stops.length) stops.pop()(); };
      tabRestoreTimer = setTimeout(() => {
        tabRestoreTimer = 0;
        clearRememberedTab();
        cancelTabRestore();
      }, 2500);
    };

    const findPendingBar = () => {
      const marked = document.querySelector('[data-hhr-pending-changes="bar"]');
      if (marked && !marked.closest('[hidden],[aria-hidden="true"]')) return marked;
      const raw = document.querySelector(PENDING_CHANGES);
      return raw && !raw.closest('[hidden],[aria-hidden="true"]') ? raw : null;
    };
    const hasPendingChanges = () => Boolean(
      document.documentElement.hasAttribute('data-hhr-pending-room') || findPendingBar()
    );
    const pendingDraftForms = () => globalThis.HhrFichaWindows?.pendingDrafts?.() || [];
    const reviewPendingChanges = () => {
      const bar = findPendingBar();
      const reviewBtn = bar?.querySelector('[data-hhr-confirm-action="continue"]') ||
        bar?.querySelector('button.MuiButton-contained:not(:disabled)') ||
        [...(bar?.querySelectorAll('button:not(:disabled)') || [])].at(-1);
      bar?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      if (reviewBtn) {
        reviewBtn.focus?.();
        reviewBtn.click();
        return true;
      }
      return Boolean(bar);
    };

    let restoringFocus = false;
    const restoreFocus = () => {
      const target = opener;
      opener = null;
      if (!target?.isConnected) return;
      restoringFocus = true;
      try { target.focus({ preventScroll: true }); }
      finally { restoringFocus = false; }
    };
    const closeGuard = (restore = true) => {
      if (!guard) return;
      guard.remove();
      guard = null;
      document.removeEventListener('pointerdown', outsideGuard, true);
      window.removeEventListener('resize', placeGuard);
      if (restore) restoreFocus();
    };
    const outsideGuard = event => {
      if (guard && !guard.contains(event.target) && !name?.contains(event.target) && !backLink?.contains(event.target)) {
        closeGuard(false);
      }
    };
    const placeGuard = () => {
      const anchor = opener?.isConnected ? opener : name;
      if (!guard || !anchor?.isConnected) return;
      const box = anchor.getBoundingClientRect();
      const top = Math.round(box.bottom + 6) + 'px';
      const left = Math.round(Math.max(8, box.left - 8)) + 'px';
      if (guard.style.getPropertyValue('--hhr-switch-top') !== top) guard.style.setProperty('--hhr-switch-top', top);
      if (guard.style.getPropertyValue('--hhr-switch-left') !== left) guard.style.setProperty('--hhr-switch-left', left);
    };
    const trapTab = (container, event) => {
      if (event.key !== 'Tab') return;
      const focusables = [...container.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
      )].filter(node => !node.hidden);
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    const formatDraftNames = list => {
      const labels = list.map(d => d.title).filter(Boolean);
      if (labels.length <= 3) return labels.join(', ');
      return `${labels.slice(0, 3).join(', ')} y ${labels.length - 3} más`;
    };
    const isBlockedForShortcut = target =>
      isEditable(target) || isEditable(document.activeElement) || Boolean(popover || guard) ||
      [...document.querySelectorAll('dialog[open],[role="dialog"],[role="alertdialog"]')].some(el => {
        const paper = el.matches?.('.MuiDialog-paper') ? el : el.querySelector?.('.MuiDialog-paper');
        return !(paper && globalThis.HhrEloisaMap?.isMinimizedDialog?.(paper));
      });
    const openPendingGuard = (href, targetLabel = '', trigger = null, { kind = 'patient', drafts = [] } = {}) => {
      close(false);
      closeGuard(false);
      opener = trigger || name;
      const hasUnsigned = hasPendingChanges();
      const draftList = drafts.length ? drafts : pendingDraftForms();
      const onlyDrafts = !hasUnsigned && draftList.length > 0;
      const draftNames = formatDraftNames(draftList);
      const guardTitle = onlyDrafts
        ? (draftList.length === 1 ? 'Formulario en curso sin enviar' : 'Formularios en curso sin enviar')
        : 'Cambios sin firmar';
      guard = el('div', {
        role: 'alertdialog',
        'aria-label': guardTitle,
        'data-hhr-pending-guard': '',
      });
      const isWorklist = kind === 'worklist';
      const title = el('strong', { class: 'hhr-guard-title' }, guardTitle);
      const targetPhrase = isWorklist ? `vuelves a ${targetLabel || 'la lista de pacientes'}`
        : targetLabel ? `cambias a ${targetLabel}` : 'cambias de paciente';
      let dest;
      if (onlyDrafts) {
        const lost = draftList.length === 1 ? 'ese borrador sin enviar se perderá' : 'esos borradores sin enviar se perderán';
        dest = `Tienes en curso ${draftNames || 'un formulario'} en esta ficha. Si ${targetPhrase} ahora, ${lost}.`;
      } else {
        const extra = draftList.length ? ` Además tienes en curso ${draftNames}.` : '';
        dest = `Si ${targetPhrase} sin firmar, se perderán los cambios pendientes.${extra}`;
      }
      const body = el('p', { class: 'hhr-guard-body' }, dest);
      const actions = el('div', { class: 'hhr-guard-actions' });
      const reviewLabel = onlyDrafts
        ? `Retomar ${draftList[0]?.title || 'formulario'}` : 'Revisar firma';
      const review = el('button', { type: 'button', class: 'hhr-guard-primary', 'data-hhr-guard-action': 'review' }, reviewLabel);
      const leave = el('button', {
        type: 'button', class: 'hhr-guard-leave', 'data-hhr-guard-action': 'leave',
      }, isWorklist ? 'Volver igual' : 'Cambiar igual');
      review.addEventListener('click', () => {
        closeGuard(false);
        if (onlyDrafts) globalThis.HhrFichaWindows?.focusForm?.(draftList[0]?.paper);
        else reviewPendingChanges();
      });
      leave.addEventListener('click', () => {
        closeGuard(false);
        bypassUnload = true;
        clearTimeout(bypassTimer);
        bypassTimer = setTimeout(() => { bypassUnload = false; bypassTimer = 0; }, 500);
        if (isWorklist) {
          clearRememberedTab();
          navigate(href);
          return;
        }
        const tab = rememberActiveChartTab(current, targetEncOfHref(href));
        if (tab) navigate(href, { tab });
        else navigate(href);
      });
      actions.append(leave, review);
      guard.append(title, body, actions);
      document.body.append(guard);
      placeGuard();
      document.addEventListener('pointerdown', outsideGuard, true);
      window.addEventListener('resize', placeGuard);
      guard.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); closeGuard(true); return; }
        trapTab(guard, event);
      });
      review.focus({ preventScroll: true });
    };
    const requestNavigate = (href, targetLabel = '', trigger = null, opts) => {
      if (!href) return false;
      const drafts = pendingDraftForms();
      if (hasPendingChanges() || drafts.length > 0) {
        openPendingGuard(href, targetLabel, trigger, { ...opts, drafts });
        return false;
      }
      if (opts?.kind === 'worklist') {
        clearRememberedTab();
        navigate(href);
        return true;
      }
      const tab = rememberActiveChartTab(current, targetEncOfHref(href));
      if (tab) navigate(href, { tab });
      else navigate(href);
      return true;
    };

    const syncPending = () => {
      if (!nameRow || !name) return;
      const pending = hasPendingChanges();
      if (pending) {
        if (!pendingPill) {
          pendingPill = el('button', {
            type: 'button',
            'data-hhr-round-pending': '',
            title: 'Tienes cambios pendientes sin firmar — Clic para revisar firma',
            'aria-label': 'Cambios sin firmar. Ir a revisar firma',
          }, 'Sin firmar');
          pendingPill.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            close(false);
            closeGuard(false);
            reviewPendingChanges();
          });
        }
        if (pendingPill.previousElementSibling !== name) name.after(pendingPill);
      } else {
        if (pendingPill) { pendingPill.remove(); pendingPill = null; }
        if (!pendingDraftForms().length) closeGuard(false);
      }
    };
    const watchPending = () => {
      if (stopPending) return;
      const hub = globalThis.HhrDomObserverHub;
      if (hub?.watchRootAttribute && hub.watchBodyChildren) {
        const stopRoot = hub.watchRootAttribute('data-hhr-pending-room', syncPending);
        const stopBody = hub.watchBodyChildren(syncPending);
        stopPending = () => { stopRoot(); stopBody(); };
        return;
      }
      const observer = new MutationObserver(syncPending);
      observer.observe(document.documentElement, { attributes:true, attributeFilter:['data-hhr-pending-room'] });
      if (document.body) observer.observe(document.body, {childList:true, subtree:true});
      stopPending = () => observer.disconnect();
    };
    const unwatchPending = () => {
      stopPending?.();
      stopPending = null;
    };

    const warmEncounter = encId => {
      const id = String(encId || '');
      if (!/^[1-9]\d{0,15}$/.test(id) || id === current || typeof postWarmup !== 'function') return;
      const now = Date.now();
      if (lastWarmedEnc === id && now - lastWarmedAt < WARMUP_TTL_MS) return;
      lastWarmedEnc = id;
      lastWarmedAt = now;
      try { postWarmup({ type: 'HHR_WARMUP_ENCOUNTER', encId: id }); } catch { /* ignore */ }
    };

    const close = (restore = true) => {
      if (!popover) return;
      popover.remove(); popover = null;
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', place);
      name?.setAttribute('aria-expanded', 'false');
      if (restore) restoreFocus();
    };
    const outside = event => { if (popover && !popover.contains(event.target) && !name?.contains(event.target)) close(false); };
    const place = () => {
      if (!popover || !name?.isConnected) return;
      const box = name.getBoundingClientRect();
      const top = Math.round(box.bottom + 6) + 'px';
      const left = Math.round(Math.max(8, Math.min(box.left - 8, innerWidth - popover.offsetWidth - 8))) + 'px';
      const style = popover.style;
      if (style.getPropertyValue('--hhr-switch-top') !== top) style.setProperty('--hhr-switch-top', top);
      if (style.getPropertyValue('--hhr-switch-left') !== left) style.setProperty('--hhr-switch-left', left);
    };

    async function load() {
      if (roster && Date.now() - readAt < fresh) return roster;
      if (reading) return reading;
      const request = Promise.resolve(typeof readRoster === 'function' ? readRoster() : null)
        .then(answer => {
          if (reading !== request) return null;
          if (!answer?.ok || !Array.isArray(answer.patients)) throw new Error(answer?.error || 'La lista de hospitalizados no está disponible.');
          const seen = new Set();
          roster = answer.patients.filter(patient => {
            const id = String(patient?.encounterId || '');
            if (!/^[1-9]\d{0,15}$/.test(id) || seen.has(id)) return false;
            seen.add(id);
            return true;
          });
          readAt = Date.now();
          return roster;
        })
        .finally(() => { if (reading === request) reading = null; });
      reading = request;
      return request;
    }

    const stepDirection = async (dir, trigger = null) => {
      const turn = ++step, path = location.pathname;
      const valid = () => turn === step && path === location.pathname && name?.isConnected && !popover && !guard;
      const pendingAtTrigger = hasPendingChanges();
      try { await load(); } catch (error) {
        if (valid()) void open(error);
        return false;
      }
      if (!valid() || isBlockedForShortcut(document.activeElement) || (pendingAtTrigger && !hasPendingChanges())) return false;
      const index = roster?.findIndex(patient => String(patient.encounterId) === current) ?? -1;
      if (index < 0) return false;
      const target = roster[index + (dir === 'prev' ? -1 : 1)];
      const href = target ? hrefFor(target.encounterId) : null;
      if (!href) return false;
      warmEncounter(target.encounterId);
      const label = [placeOf(target), target.name].filter(Boolean).join(' · ');
      return requestNavigate(href, label, trigger);
    };

    const onBackClick = event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const dest = worklistReturnOf();
      if (!dest) return;
      event.preventDefault();
      event.stopPropagation();
      requestNavigate(dest.href, dest.label, backLink, { kind: 'worklist' });
    };
    const syncBackLink = () => {
      const dest = name ? worklistReturnOf() : null;
      const patientStack = dest ? name.closest(select.barPatient) : null;
      const toolbar = patientStack?.parentElement;
      if (!dest || !toolbar) {
        backLink?.remove();
        backLink = null;
        backToolbar?.removeAttribute('data-hhr-has-worklist-back');
        backToolbar = null;
        return;
      }
      if (!backLink) {
        backLink = el('a', { 'data-hhr-worklist-back': '' });
        backLink.append(createBackIcon());
        backLink.addEventListener('click', onBackClick);
      }
      for (const orphan of toolbar.querySelectorAll(':scope > a[data-hhr-worklist-back]')) {
        if (orphan !== backLink) orphan.remove();
      }
      if (backToolbar && backToolbar !== toolbar) backToolbar.removeAttribute('data-hhr-has-worklist-back');
      backToolbar = toolbar;
      if (!toolbar.hasAttribute('data-hhr-has-worklist-back')) toolbar.setAttribute('data-hhr-has-worklist-back', '');
      if (backLink.getAttribute('href') !== dest.href) backLink.setAttribute('href', dest.href);
      if (backLink.getAttribute('title') !== dest.title) backLink.setAttribute('title', dest.title);
      if (backLink.getAttribute('aria-label') !== dest.title) backLink.setAttribute('aria-label', dest.title);
      if (backLink.nextElementSibling !== patientStack) patientStack.before(backLink);
    };
    const mountPending = () => {
      if (!name?.parentElement) return;
      nameRow = name.parentElement;
      nameRow.setAttribute('data-hhr-round-nav-host', '');
      syncBackLink();
      syncPending();
      watchPending();
    };

    function render(list, status, search) {
      let currentItem;
      const rows = (roster || []).map(patient => {
        const href = hrefFor(patient.encounterId);
        const link = el('a', { href: href || '#', 'data-hhr-switch-patient': '' });
        const isCurrent = String(patient.encounterId) === current;
        if (isCurrent) link.setAttribute('aria-current', 'page');
        const warmItem = () => warmEncounter(patient.encounterId);
        link.addEventListener('pointerenter', warmItem);
        link.addEventListener('focus', warmItem);
        if (isCurrent) {
          link.addEventListener('click', event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            close();
          });
        } else if (href) {
          link.addEventListener('click', event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            warmEncounter(patient.encounterId);
            const label = [placeOf(patient), patient.name].filter(Boolean).join(' · ');
            if (requestNavigate(href, label, name)) close(false);
          });
        }
        link.append(
          el('span', { class: 'hhr-switch-place' }, placeOf(patient) || '—'),
          el('span', { class: 'hhr-switch-name' }, patient.name || 'Paciente sin nombre'),
        );
        const item = el('li'); item.append(link);
        if (isCurrent) currentItem = item;
        return { item, key: plain(searchable(patient)) };
      });
      const filter = () => {
        const words = plain(search.value).split(' ').filter(Boolean);
        const items = rows.filter(row => words.every(word => row.key.includes(word))).map(row => row.item);
        if (items.length !== list.childElementCount || items.some((item, i) => item !== list.children[i])) {
          list.replaceChildren(...items);
          list.scrollTop = 0;
        }
        const index = items.indexOf(currentItem);
        const message = index >= 0 ? 'Actual · ' + (index + 1) + ' de ' + items.length :
          items.length ? items.length + (items.length === 1 ? ' paciente' : ' pacientes') : 'Ningún paciente coincide.';
        if (status.textContent !== message) status.textContent = message;
      };
      search.addEventListener('input', filter);
      filter();
    }

    async function open(initialError = null) {
      closeGuard(false);
      if (popover) return close();
      opener = name;
      popover = el('div', { role: 'dialog', 'aria-label': 'Cambiar de paciente', 'data-hhr-patient-switcher': '' });
      const search = el('input', {
        type: 'search', placeholder: 'Buscar por nombre, sala o cama',
        'aria-label': 'Buscar paciente hospitalizado', autocomplete: 'off',
      });
      const status = el('p', { role: 'status', class: 'hhr-switch-status' }, 'Cargando pacientes hospitalizados…');
      const list = el('ul', { class: 'hhr-switch-list', 'aria-label': 'Pacientes hospitalizados' });
      const activeDrafts = pendingDraftForms();
      if (activeDrafts.length) {
        const banner = el('div', { class: 'hhr-switch-drafts', role: 'note' });
        const names = formatDraftNames(activeDrafts);
        const resumeBtn = el('button', { type: 'button', class: 'hhr-switch-resume' }, 'Retomar');
        resumeBtn.addEventListener('click', () => {
          close(false);
          globalThis.HhrFichaWindows?.focusForm?.(activeDrafts[0]?.paper);
        });
        banner.append(el('span', {}, `En curso sin enviar: ${names}`), resumeBtn);
        popover.append(search, banner, status, list);
      } else {
        popover.append(search, status, list);
      }
      document.body.append(popover);
      name.setAttribute('aria-expanded', 'true');
      place();
      document.addEventListener('pointerdown', outside, true);
      window.addEventListener('resize', place);
      popover.addEventListener('keydown', event => {
        if (event.isComposing || !['Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter'].includes(event.key)) return;
        const links = [...list.querySelectorAll('a')];
        const at = links.indexOf(document.activeElement);
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        else if (event.key === 'Tab') { trapTab(popover, event); }
        else if (event.key === 'ArrowDown') { event.preventDefault(); links[Math.min(links.length - 1, at + 1)]?.focus(); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); (at <= 0 ? search : links[at - 1]).focus(); }
        else if (event.key === 'Home' && at >= 0 && links.length) { event.preventDefault(); links[0].focus(); }
        else if (event.key === 'End' && at >= 0 && links.length) { event.preventDefault(); links[links.length - 1].focus(); }
        else if (event.key === 'Enter' && document.activeElement === search && links.length === 1) { event.preventDefault(); links[0].click(); }
      });
      search.focus({ preventScroll: true });
      const shownFor = popover;
      const showError = error => {
        // A failed read is said, and can be asked again without closing.
        // It reads as every notice of the extension (owner, 29-11-2026): the reason in words, then «Reintentar».
        const again = el('button', { type: 'button', class: 'hhr-switch-retry', 'data-hhr-switch-retry': '', 'data-hhr-notice-action': '' }, 'Reintentar');
        again.addEventListener('click', () => {
          search.focus({ preventScroll: true });
          status.removeAttribute('data-hhr-notice');
          status.textContent = 'Cargando pacientes hospitalizados…';
          void show();
        });
        status.setAttribute('data-hhr-notice', '');
        status.replaceChildren(String(error?.message || error) + ' ', again);
      };
      const show = async () => {
        try {
          await load();
          if (popover !== shownFor) return;
          render(list, status, search);
        } catch (error) {
          if (popover !== shownFor) return;
          showError(error);
        }
      };
      if (initialError) { showError(initialError); return; }
      await show();
    }

    const onGlobalKey = event => {
      if (!name || event.defaultPrevented || event.repeat || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
      const isPicker = event.code === 'KeyP' || String(event.key || '').toLowerCase() === 'p';
      const isStep = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      if (!isPicker && !isStep) return;
      if (isBlockedForShortcut(event.target)) return;
      event.preventDefault();
      if (isPicker) {
        void open();
        return;
      }
      const dir = event.key === 'ArrowLeft' ? 'prev' : 'next';
      void stepDirection(dir, name);
    };
    const onBeforeUnload = event => {
      if (bypassUnload || (!hasPendingChanges() && !pendingDraftForms().length)) return;
      event.preventDefault();
      event.returnValue = '';
    };

    const onClick = event => { event.preventDefault(); event.stopPropagation(); open(); };
    // Pointing at the name already reads the list, so it is there when the name is pressed.
    const warm = () => { if (!restoringFocus) load().catch(() => {}); };
    const onKey = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } };
    const RESTORED_ATTRS = ['role', 'tabindex', 'aria-haspopup', 'aria-expanded', 'title'];
    let savedNameAttrs = null;
    const release = () => {
      step++;
      reading = roster = null;
      document.removeEventListener('keydown', onGlobalKey);
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearTimeout(bypassTimer);
      bypassTimer = 0;
      bypassUnload = false;
      cancelTabRestore();
      unwatchPending();
      closeGuard(false);
      if (pendingPill) { pendingPill.remove(); pendingPill = null; }
      if (backLink) { backLink.remove(); backLink = null; }
      if (backToolbar) { backToolbar.removeAttribute('data-hhr-has-worklist-back'); backToolbar = null; }
      if (nameRow) { nameRow.removeAttribute('data-hhr-round-nav-host'); nameRow = null; }
      if (!name) return;
      name.removeEventListener('click', onClick);
      name.removeEventListener('keydown', onKey);
      name.removeEventListener('pointerenter', warm);
      name.removeEventListener('focus', warm);
      name.removeAttribute('data-hhr-patient-switch');
      for (const attribute of RESTORED_ATTRS) {
        const previous = savedNameAttrs?.[attribute];
        if (previous === null || previous === undefined) name.removeAttribute(attribute);
        else name.setAttribute(attribute, previous);
      }
      savedNameAttrs = null;
      name = null;
    };

    function refresh(encounterId, active = true) {
      const episode = String(encounterId || '');
      const changed = current !== episode;
      const priorTabList = changed ? (mainChartTabs()[0]?.closest('[role="tablist"]') || null) : null;
      if (changed) {
        step++;
        close(false);
        closeGuard(false);
        current = episode;
      }
      const next = active && hrefFor(current || 0) ? document.querySelector(NAME) : null;
      if (next !== name) {
        close(false);
        release();
        name = next;
        if (name) {
          savedNameAttrs = Object.fromEntries(RESTORED_ATTRS.map(attr => [attr, name.getAttribute(attr)]));
          name.setAttribute('data-hhr-patient-switch', '');
          name.setAttribute('role', 'button');
          name.setAttribute('tabindex', '0');
          name.setAttribute('aria-haspopup', 'dialog');
          name.setAttribute('aria-expanded', 'false');
          name.setAttribute('title', 'Cambiar de paciente (Alt+Shift+P)');
          name.addEventListener('click', onClick);
          name.addEventListener('keydown', onKey);
          name.addEventListener('pointerenter', warm);
          name.addEventListener('focus', warm);
          document.addEventListener('keydown', onGlobalKey);
          window.addEventListener('beforeunload', onBeforeUnload);
          mountPending();
        }
      } else if (name) {
        mountPending();
      }
      if (active && current && (changed || (!tabRestoreTimer && !tabWatchStop && peekRememberedTab(current)))) {
        restoreRememberedTab(current, priorTabList);
      }
    }
    return Object.freeze({ refresh, clear: () => { close(false); release(); }, hrefFor });
  }
  globalThis.HhrFichaPatientSwitcher = Object.freeze({ create, hrefFor, worklistReturnOf, spaNavigate });
})();
