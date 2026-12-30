/**
 * hhr-ui.js (ISOLATED world, loaded before every HHR UI content script)
 *
 * Mini design system of the extension: the roles of the ficha as Centro HHR reads
 * them (ficha/hhr-ficha-tokens.css), the stroke icon set, the operations-bar
 * stylesheet (Shadow DOM), rich tooltips and roving keyboard focus. UI scripts
 * consume it through globalThis.HhrUI.
 */
(() => {
  'use strict';
  if (globalThis.HhrUI) return;
  const styles = globalThis.HhrUiStyles;
  if (!styles) return;
  const { tokens, tokenRule, icons, barCss } = styles;

  /**
   * Rich tooltips for elements with [data-tip] / [data-tip-note] inside the bar's
   * shadow root. Expects a single `.tip` element (with <strong> + <span>) in the root.
   */
  const enableBarTooltips = (root, host) => {
    const tip = root.querySelector('.tip');
    if (!tip) return;
    const life = new AbortController();
    const { signal } = life;
    const title = tip.querySelector('strong');
    const note = tip.querySelector('span');
    let showTimer = 0;
    let current = null;
    const hide = () => {
      window.clearTimeout(showTimer);
      current = null;
      tip.classList.remove('is-visible');
    };
    const show = target => {
      if (target.getAttribute('aria-expanded') === 'true') return;
      const text = target.dataset.tip;
      if (!text) return;
      title.textContent = text;
      note.textContent = target.dataset.tipNote || '';
      tip.style.left = '0px';
      tip.classList.add('is-visible');
      const hostRect = host.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const width = tip.offsetWidth;
      const desired = rect.left + rect.width / 2 - width / 2;
      const clamped = Math.max(8, Math.min(desired, window.innerWidth - width - 8));
      tip.style.left = Math.round(clamped - hostRect.left) + 'px';
      tip.classList.toggle(
        'is-above',
        host.dataset.hhrOpsSlot !== 'appbar' &&
          hostRect.bottom + 9 + tip.offsetHeight > window.innerHeight - 4
      );
    };
    const schedule = (target, delay) => {
      window.clearTimeout(showTimer);
      current = target;
      showTimer = window.setTimeout(() => {
        if (current === target && target.isConnected) show(target);
      }, delay);
    };
    root.addEventListener('pointerover', event => {
      const target = event.target && event.target.closest && event.target.closest('[data-tip]');
      if (!target) return;
      if (target !== current) schedule(target, 240);
    }, { signal });
    root.addEventListener('pointerout', event => {
      const target = event.target && event.target.closest && event.target.closest('[data-tip]');
      if (target && !target.contains(event.relatedTarget)) hide();
    }, { signal });
    root.addEventListener('focusin', event => {
      const target = event.target && event.target.closest && event.target.closest('[data-tip]');
      if (target) schedule(target, 60);
      else hide();
    }, { signal });
    root.addEventListener('focusout', hide, { signal });
    root.addEventListener('click', hide, { capture:true, signal });
    root.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); }, { signal });
    window.addEventListener('scroll', hide, { capture:true, signal });
    window.addEventListener('resize', hide, { signal });
    return () => {
      hide();
      life.abort();
    };
  };

  /** Left/Right arrow navigation between the bar's enabled buttons (roving focus). */
  const enableRovingFocus = root => {
    const anyPopupOpen = () => ['.exams-menu', '.account-menu', '.logout-confirm'].some(sel => {
      const panel = root.querySelector(sel);
      return panel && !panel.hidden;
    });
    root.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (root.host?.classList.contains('is-collapsed') || anyPopupOpen()) return;
      const items = Array.from(
        root.querySelectorAll(
          '.brand, .modules > button:not(:disabled):not(.is-disabled), .view-toggle, .session, .logout, .update, .collapse'
        )
      ).filter(item => !item.hidden && window.getComputedStyle(item).display !== 'none');
      const index = items.indexOf(root.activeElement);
      if (index === -1 || items.length < 2) return;
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : items.length - 1;
      items[(index + step) % items.length].focus();
    });
  };

  const createOperationsBarController = ({
    root,
    host,
    storageArea,
    onOpenBrand,
    onExamSelect,
    onSessionClick,
    onOpenConnections,
    onOpenSettings,
    onOpenReminders,
    onNativeAccountAction,
    onOpenPage,
    onBeforeOpenAccountMenu,
  }) => {
    const life = new AbortController();
    const listen = (el, type, fn) => el?.addEventListener(type, fn, { signal:life.signal });
    let focusTimer;
    const brand = root.querySelector('.brand'), collapse = root.querySelector('.collapse');
    const exams = root.querySelector('.hhr-ops-exams'), menu = root.querySelector('.exams-menu');
    const session = root.querySelector('.hhr-ops-session');
    const accountMenu = root.querySelector('.account-menu');
    const logoutBtn = root.querySelector('.hhr-ops-logout');
    const logoutConfirm = root.querySelector('.logout-confirm');
    const logoutCancel = root.querySelector('.logout-cancel');
    const logoutProceed = root.querySelector('.logout-proceed');
    let preferenceReady = !storageArea?.get, preferenceDirty = false, queuedBrandOpen = false;
    const isAppBarSlot = () => host.dataset.hhrOpsSlot === 'appbar';
    const enabledItemsOf = container => Array.from(container?.querySelectorAll('[role="menuitem"]') || [])
      .filter(item => !item.closest('[hidden], [inert]') && !item.matches(':disabled, [aria-disabled="true"]'));
    const closeExamsMenu = (restoreFocus = false) => {
      if (!menu) return;
      menu.hidden = true;
      exams?.setAttribute('aria-expanded', 'false');
      if (restoreFocus) exams?.focus();
    };
    const closeAccountMenu = (restoreFocus = false) => {
      if (!accountMenu) return;
      accountMenu.hidden = true;
      if (isAppBarSlot()) session?.setAttribute('aria-expanded', 'false');
      if (restoreFocus) session?.focus();
    };
    const closeLogoutConfirm = (restoreFocus = false) => {
      if (!logoutConfirm) return;
      logoutConfirm.hidden = true;
      logoutBtn?.setAttribute('aria-expanded', 'false');
      if (restoreFocus) logoutBtn?.focus();
    };
    const closeMenu = (restoreFocus = false) => {
      const wasExams = menu && !menu.hidden;
      const wasAccount = accountMenu && !accountMenu.hidden;
      const wasLogout = logoutConfirm && !logoutConfirm.hidden;
      closeExamsMenu(restoreFocus && wasExams);
      closeAccountMenu(restoreFocus && wasAccount);
      closeLogoutConfirm(restoreFocus && wasLogout);
      scheduleIdle();
    };
    const openMenu = (focusFirst = false) => {
      closeAccountMenu();
      closeLogoutConfirm();
      menu.hidden = false;
      menu.classList.toggle(
        'is-above',
        !isAppBarSlot() &&
          (window.innerWidth <= 560 || host.getBoundingClientRect().bottom + 160 > window.innerHeight)
      );
      exams.setAttribute('aria-expanded', 'true');
      host.classList.remove('is-idle');
      if (focusFirst) enabledItemsOf(menu)[0]?.focus();
    };
    const openAccountMenu = (focusFirst = false) => {
      if (!accountMenu) return;
      closeExamsMenu();
      closeLogoutConfirm();
      onBeforeOpenAccountMenu?.();
      accountMenu.hidden = false;
      session?.setAttribute('aria-expanded', 'true');
      host.classList.remove('is-idle');
      if (focusFirst) enabledItemsOf(accountMenu)[0]?.focus();
    };
    const openLogoutConfirm = (focusAction = false) => {
      if (!logoutConfirm) return;
      closeExamsMenu();
      closeAccountMenu();
      logoutConfirm.hidden = false;
      logoutBtn?.setAttribute('aria-expanded', 'true');
      host.classList.remove('is-idle');
      if (focusAction) (logoutCancel || logoutProceed)?.focus();
    };
    const anyPopupOpen = () => Boolean(
      (menu && !menu.hidden) || (accountMenu && !accountMenu.hidden) || (logoutConfirm && !logoutConfirm.hidden)
    );
    const idleBlocked = () => isAppBarSlot() || anyPopupOpen() || host.matches(':hover') ||
      root.activeElement || root.querySelector('.session.is-offline');
    function scheduleIdle() {
      window.clearTimeout(host.__hhrIdleTimer);
      host.classList.remove('is-idle');
      if (idleBlocked()) return;
      host.__hhrIdleTimer = window.setTimeout(() => {
        if (!idleBlocked()) host.classList.add('is-idle');
      }, 4000);
    }
    const setCollapsed = (collapsed, persist = true) => {
      host.classList.toggle('is-collapsed', collapsed);
      brand.setAttribute('aria-label', collapsed ? 'Expandir barra HHR' : 'Abrir Centro HHR');
      if (collapsed) closeMenu();
      if (collapsed && root.activeElement && root.activeElement !== brand) brand.focus();
      if (persist) { preferenceDirty = true; storageArea?.set({ hhrOperationsBarCollapsed: collapsed }); }
      scheduleIdle();
    };
    const setActive = moduleKey => {
      root.querySelectorAll('.module.is-active, .session.is-active').forEach(item => {
        item.classList.remove('is-active');
        item.removeAttribute('aria-current');
      });
      const barKey = ({ lab: 'exams', imaging: 'exams', connection: 'session' })[moduleKey] || moduleKey;
      const button = barKey && root.querySelector('.hhr-ops-' + barKey);
      button?.classList?.add('is-active');
      button?.setAttribute?.('aria-current', 'page');
    };
    const moveMenuFocus = (container, event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
          event.target?.closest?.('input,textarea,[contenteditable]')) return;
      const items = enabledItemsOf(container);
      if (!items.length) return;
      const index = items.indexOf(root.activeElement);
      if (/^\p{L}$/u.test(event.key)) {
        const cycle = items.slice(index + 1).concat(items.slice(0, index + 1));
        const target = cycle.find(item => {
          const label = item.getAttribute('aria-label') || item.textContent.trim();
          return label[0]?.localeCompare(event.key, 'es', { sensitivity:'base' }) === 0;
        });
        if (target) { event.preventDefault(); target.focus(); }
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      items[next].focus();
    };
    const activateBrand = () => host.classList.contains('is-collapsed') ? setCollapsed(false) : onOpenBrand();
    listen(collapse, 'click', () => setCollapsed(true));
    listen(brand, 'click', () => {
      if (!preferenceReady) { queuedBrandOpen = true; return; }
      activateBrand();
    });
    listen(exams, 'click', event => menu.hidden ? openMenu(event.detail === 0) : closeMenu());
    const bindPopupKeys = (trigger, panel, open, enabled = () => true) => {
      if (!panel || !trigger) return;
      const escape = event => {
        if (event.key !== 'Escape' || panel.hidden) return;
        event.preventDefault();
        closeMenu(true);
      };
      listen(trigger, 'keydown', event => {
        if (!enabled()) return;
        if (!open || !['ArrowDown', 'ArrowUp'].includes(event.key)) return escape(event);
        event.preventDefault();
        open(false);
        enabledItemsOf(panel).at(event.key === 'ArrowUp' ? -1 : 0)?.focus();
      });
      listen(panel, 'keydown', event => {
        if (event.key === 'Escape') escape(event);
        else if (open && event.key === 'Tab') closeMenu();
        else if (open) moveMenuFocus(panel, event);
      });
    };
    bindPopupKeys(exams, menu, openMenu);
    bindPopupKeys(session, accountMenu, openAccountMenu, isAppBarSlot);
    bindPopupKeys(logoutBtn, logoutConfirm);
    listen(menu, 'click', event => {
      const item = event.target.closest('[role="menuitem"]');
      if (!item || item.getAttribute('aria-disabled') === 'true') return;
      closeMenu();
      if (item.dataset.flow) onExamSelect(item.dataset.module, exams, item.dataset.flow);
      else onExamSelect(item.dataset.module, exams);
    });
    listen(session, 'click', event => {
      if (!isAppBarSlot() || !accountMenu) {
        onSessionClick?.();
        return;
      }
      if (accountMenu.hidden) openAccountMenu(event.detail === 0);
      else closeMenu();
    });
    listen(accountMenu, 'click', event => {
      const item = event.target.closest('[role="menuitem"]');
      if (!item || item.hidden || item.getAttribute('aria-disabled') === 'true') return;
      if (item.matches('a[href]')) {
        closeMenu();
        const target = item.dataset.openPage;
        if (target && typeof onOpenPage === 'function' &&
            !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
          event.preventDefault();
          onOpenPage(target, item.href);
        }
        return;
      }
      const action = item.dataset.accountAction;
      closeMenu();
      if (action === 'connections') onOpenConnections?.(session);
      else if (action === 'settings') onOpenSettings?.(session);
      else if (action === 'reminders') onOpenReminders?.(session);
      else if (action === 'add-account' || action === 'logout') onNativeAccountAction?.(action);
    });
    listen(logoutBtn, 'click', () => {
      if (!logoutConfirm) {
        onNativeAccountAction?.('logout');
        return;
      }
      if (logoutConfirm.hidden) openLogoutConfirm(true);
      else closeMenu();
    });
    listen(logoutCancel, 'click', () => closeMenu(true));
    listen(logoutProceed, 'click', () => {
      closeMenu();
      onNativeAccountAction?.('logout');
    });
    listen(root, 'click', event => {
      if (!event.target.closest('.hhr-ops-exams, .exams-menu')) closeExamsMenu();
      if (!event.target.closest('.hhr-ops-session, .account-menu')) closeAccountMenu();
      if (!event.target.closest('.hhr-ops-logout, .logout-confirm')) closeLogoutConfirm();
    });
    const onOutsidePointerDown = event => {
      if (anyPopupOpen() && !event.composedPath().includes(host)) closeMenu();
    };
    listen(document, 'pointerdown', onOutsidePointerDown);
    listen(host, 'pointerenter', () => {
      window.clearTimeout(host.__hhrIdleTimer);
      host.classList.remove('is-idle');
    });
    listen(host, 'pointerleave', scheduleIdle);
    listen(root, 'focusin', () => {
      window.clearTimeout(host.__hhrIdleTimer);
      host.classList.remove('is-idle');
    });
    const settleFocus = () => {
      const active = root.activeElement;
      if (menu && !menu.hidden && !menu.contains(active) && active !== exams) closeExamsMenu();
      if (accountMenu && !accountMenu.hidden && !accountMenu.contains(active) && active !== session) {
        closeAccountMenu();
      }
      if (logoutConfirm && !logoutConfirm.hidden && !logoutConfirm.contains(active) && active !== logoutBtn) {
        closeLogoutConfirm();
      }
      scheduleIdle();
    };
    listen(root, 'focusout', () => {
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(settleFocus, 0);
    });
    if (!preferenceReady) {
      host.setAttribute('data-hhr-ops-awaiting-preference', '');
      const applyPreference = value => {
        if (life.signal.aborted) return;
        if (!preferenceDirty) setCollapsed(Boolean(value?.hhrOperationsBarCollapsed), false);
        preferenceReady = true;
        host.removeAttribute('data-hhr-ops-awaiting-preference');
        if (queuedBrandOpen) activateBrand();
      };
      try {
        storageArea.get('hhrOperationsBarCollapsed', applyPreference);
      } catch (_error) {
        applyPreference();
      }
    }
    scheduleIdle();
    const dispose = () => {
      window.clearTimeout(host.__hhrIdleTimer);
      window.clearTimeout(focusTimer);
      life.abort();
    };
    return { closeMenu, scheduleIdle, setActive, setCollapsed, dispose };
  };

  const createNativeAccountBridge = ({ documentRef, windowRef, barPart, shortName, initials, onAccountActionError }) => {
    const cleanLine = value => String(value || '').replace(/\s+/g, ' ').trim();
    const setText = (node, value) => { if (node && node.textContent !== value) node.textContent = value; };
    const setAttribute = (node, key, value) => { if (node.getAttribute(key) !== value) node.setAttribute(key, value); };
    let pendingActionCleanup = null;

    const findNativeAccountTrigger = () => {
      const direct = documentRef.querySelector('header.MuiAppBar-root button[aria-controls="menu-appbar"]');
      if (direct) return direct;
      return [...documentRef.querySelectorAll('header.MuiAppBar-root button')].find(btn =>
        !btn.closest('[data-hhr-ops-account-slot], #hhr-clinical-operations-bar') &&
        !btn.hasAttribute('data-hhr-patient-switch') &&
        Boolean(btn.querySelector('.MuiAvatar-root')) &&
        (btn.hasAttribute('aria-haspopup') || btn.hasAttribute('aria-controls'))
      ) || null;
    };

    const findNativeAccountMenu = (trigger = findNativeAccountTrigger()) => {
      const byId = documentRef.getElementById('menu-appbar');
      if (byId) return byId;
      const controlled = trigger?.getAttribute('aria-controls');
      if (controlled) {
        const byAttr = documentRef.getElementById(controlled);
        if (byAttr) return byAttr;
      }
      const actionRe = /^(?:a[nñ]adir\s+cuenta|cerrar\s+sesi[oó]n)$/i;
      return [...documentRef.querySelectorAll('.MuiPopover-root, .MuiMenu-root, [role="menu"]')].find(node =>
        !node.closest('#hhr-clinical-operations-bar, #hhr-prescription-print-modal') &&
        [...node.querySelectorAll('[role="menuitem"]')].some(item =>
          actionRe.test(cleanLine(item.textContent)) ||
          ['person-add', 'logout'].includes(globalThis.HhrSharedUtils?.materialIconKind?.(item.querySelector('svg')))
        )
      ) || null;
    };

    const findNativeMenuItem = action => {
      const menu = findNativeAccountMenu();
      if (!menu) return null;
      const testId = action === 'add-account' ? 'PersonAddRoundedIcon' : 'LogoutRoundedIcon';
      const iconKind = action === 'add-account' ? 'person-add' : 'logout';
      const pattern = action === 'add-account' ? /^a[nñ]adir\s+cuenta$/i : /^cerrar\s+sesi[oó]n$/i;
      const items = [...menu.querySelectorAll('[role="menuitem"]')];
      return (
        items.find(item => item.querySelector(`svg[data-testid="${testId}"]`) ||
          globalThis.HhrSharedUtils?.materialIconKind?.(item.querySelector('svg')) === iconKind) ||
        items.find(item => pattern.test(cleanLine(item.textContent))) ||
        null
      );
    };

    const readNativeAccountIdentity = trigger => {
      const menu = findNativeAccountMenu(trigger);
      const idBox = menu?.querySelector(
        '.MuiMenu-list > .MuiBox-root:first-child, [role="menu"] > .MuiBox-root:first-child'
      );
      const menuLines = idBox ? [...idBox.querySelectorAll('p')].map(p => cleanLine(p.textContent)) : [];
      const triggerLines = trigger
        ? [...trigger.querySelectorAll('.MuiStack-root > .MuiTypography-root')].map(el => cleanLine(el.textContent))
        : [];
      return {
        fullName: menuLines[0] || triggerLines[0] || '',
        role: menuLines[1] || triggerLines[1] || '',
        facility: menuLines[2] || '',
        avatarText: cleanLine(trigger?.querySelector('.MuiAvatar-root')?.textContent),
        hasAddAccount: menu ? Boolean(findNativeMenuItem('add-account')) : true,
      };
    };

    const syncNativeAccountUi = (bar, trigger) => {
      const identity = readNativeAccountIdentity(trigger);
      if (identity.fullName) setAttribute(bar, 'data-hhr-native-account-name', identity.fullName);
      else delete bar.dataset.hhrNativeAccountName;
      const displayFullName = identity.fullName || bar.dataset.hhrHealthAccountName || 'Cuenta Eloísa';
      setText(barPart(bar, '.account-fullname'), displayFullName);
      setText(barPart(bar, '.account-role'), identity.role);
      setText(barPart(bar, '.account-facility'), identity.facility);
      barPart(bar, '.hhr-account-add')?.toggleAttribute('hidden', !identity.hasAddAccount);
      const session = barPart(bar, '.hhr-ops-session');
      const avatar = barPart(bar, '.hhr-ops-avatar');
      const sourceName = identity.fullName || bar.dataset.hhrHealthAccountName;
      if (sourceName) {
        setText(avatar, initials(sourceName) || identity.avatarText?.slice(0, 2) || 'HR');
        setText(barPart(bar, '.session-name'), shortName(sourceName));
        if (session && /^(?:Abrir conexiones|Cuenta y conexiones(?: · .*)?)$/.test(session.getAttribute('aria-label') || '')) {
          setAttribute(session, 'aria-label', 'Cuenta y conexiones · ' + sourceName);
        }
      } else if (avatar && identity.avatarText && (avatar.textContent === 'HR' || avatar.textContent === 'HHR')) {
        avatar.textContent = identity.avatarText.slice(0, 2);
      }
    };

    const cancelPendingAccountAction = () => { pendingActionCleanup?.(); pendingActionCleanup = null; };

    const triggerNativeAccountAction = action => {
      cancelPendingAccountAction();
      const direct = findNativeMenuItem(action);
      if (direct) { direct.click(); return true; }
      const trigger = findNativeAccountTrigger();
      if (!trigger) {
        onAccountActionError?.(action === 'add-account'
          ? 'No se encontró la opción «Añadir cuenta» en Eloísa.'
          : 'No se encontró la opción «Cerrar sesión» en Eloísa.');
        return false;
      }
      const ObserverCtor = windowRef.MutationObserver || globalThis.MutationObserver;
      let settled = false, timer = 0, observer = null;
      const finish = found => {
        if (settled) return;
        settled = true;
        windowRef.clearTimeout(timer);
        observer?.disconnect();
        pendingActionCleanup = null;
        if (found) found.click();
        else {
          onAccountActionError?.(action === 'add-account'
            ? 'No se encontró «Añadir cuenta» en el menú de Eloísa.'
            : 'No se pudo activar «Cerrar sesión» desde el menú de Eloísa.');
        }
      };
      pendingActionCleanup = () => { settled = true; windowRef.clearTimeout(timer); observer?.disconnect(); };
      if (typeof ObserverCtor === 'function' && documentRef.body) {
        observer = new ObserverCtor(() => { const item = findNativeMenuItem(action); if (item) finish(item); });
        observer.observe(documentRef.body, { childList: true, subtree: true });
      }
      timer = windowRef.setTimeout(() => finish(findNativeMenuItem(action)), 800);
      trigger.click();
      const immediate = findNativeMenuItem(action);
      if (immediate) finish(immediate);
      return true;
    };

    return {
      findNativeAccountTrigger, syncNativeAccountUi, triggerNativeAccountAction, cancelPendingAccountAction,
    };
  };

  globalThis.HhrUI = {
    tokens,
    tokenRule,
    icons,
    barCss,
    enableBarTooltips,
    enableRovingFocus,
    createOperationsBarController,
    createNativeAccountBridge,
  };
})();
