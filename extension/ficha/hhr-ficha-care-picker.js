// Categorized care selector for Eloísa's «Agregar cuidados» dialog (DEC-150).
// Auto-loads «Todos los cuidados», defaults to HHR's 90-day «Más frecuentes» core list
// with quick access to «Otro (texto libre)», organizes the 217-care catalog into 7 clinical
// categories while collapsing redundant duplicate IDs, and keeps search over all 217 items.
// Strictly DOM-non-destructive (hides via CSS attribute) and fully reversible in Eloísa original.
(() => {
  'use strict';

  const BAR_ATTR = 'data-hhr-care-picker-ui';
  const HIDDEN_ATTR = 'data-hhr-care-hidden';

  const CATEGORIES = Object.freeze([
    Object.freeze({ id: 'frecuentes', label: 'Más frecuentes' }),
    Object.freeze({ id: 'higiene', label: 'Higiene y confort' }),
    Object.freeze({ id: 'seguridad', label: 'Seguridad y caídas' }),
    Object.freeze({ id: 'piel', label: 'Piel y LPP' }),
    Object.freeze({ id: 'signos', label: 'Signos y controles' }),
    Object.freeze({ id: 'dispositivos', label: 'Dispositivos y sondas' }),
    Object.freeze({ id: 'alimentacion', label: 'Alimentación y fármacos' }),
    Object.freeze({ id: 'obstetricia', label: 'Obstetricia' }),
    Object.freeze({ id: 'todos', label: 'Todos' }),
  ]);

  // Top ~91% nursing assignments in HHR 90-day 0-PHI audit (248 episodes) + Otro (999).
  const FREQUENT_FOLDED = new Set([
    'cambio ropa de cama',
    'verificar brazalete',
    'revisar cama en nivel mas bajo',
    'revisar barandas en alto/cerradas',
    'aseo matinal',
    'revisar cama frenada',
    'aseo bucal',
    'aseo genital',
    'monitoreo de signos vitales',
    'aseo bano en cama',
    'cambios de posicion',
    'lubricacion piel',
    'supervision angulacion cama 30º',
    'supervision angulacion cama 30°',
    'supervision angulacion cama 30',
    'valoracion de la piel',
    'acompanamiento 24 horas',
    'cambio de panal',
    'cuidados via venosa',
    'evaluar dolor',
    'revisar timbre a mano',
    'otro',
  ]);

  // Exact lowercase duplicates suppressed when their capitalized canonical twin is present.
  const EXACT_CASE_DUPLICATES = new Map([
    ['Aseo bucal', 'Aseo Bucal'],
    ['Aseo nasal', 'Aseo Nasal'],
  ]);

  // Dominated near-duplicates mapped to their winning canonical folded name (90-day audit).
  const DOMINATED_NEAR_DUPLICATES = new Map([
    ['frenado cama', 'revisar cama frenada'],
    ['revision unidad de paciente revision brazalete', 'verificar brazalete'],
    ['instalacion de brazalete de identificacion', 'verificar brazalete'],
    ['hidratacion de la piel', 'lubricacion piel'],
    ['cuidados piel perianal muda', 'cambio de panal'],
    ['revision de panal', 'cambio de panal'],
    ['cambio de humidificador', 'oxigenoterapia cambio humidificador'],
    ['cuidados sonda alimentacion permeabilizar', 'permeabilizar sonda nasogastrica'],
    ['permeabilzar sng/sog', 'permeabilizar sonda nasogastrica'],
  ]);

  const plain = value => {
    if (globalThis.HhrSharedUtils && typeof globalThis.HhrSharedUtils.plain === 'function') {
      return globalThis.HhrSharedUtils.plain(value);
    }
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  const cleanText = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const setAttr = (el, name, value) => { if (el && el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const removeAttr = (el, name) => { if (el && el.hasAttribute(name)) el.removeAttribute(name); };
  const isVisibleNode = el => Boolean(
    el && el.isConnected && !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.getClientRects().length
  );
  const waitFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const waitUntil = (check, timeoutMs = 3000) => new Promise(resolve => {
    const first = check();
    if (first) { resolve(first); return; }
    const deadline = Date.now() + timeoutMs;
    const tick = () => {
      const value = check();
      if (value || Date.now() >= deadline) { resolve(value || null); return; }
      setTimeout(tick, 45);
    };
    setTimeout(tick, 45);
  });

  const RE_OBSTETRIC = new RegExp([
    'obstetric', 'dinamica uterina', 'cardiofetal',
    'aposito genital esteril', 'analgesia peridural', 'lactancia',
  ].join('|'));
  const RE_FEED_MED = /administracion de medicamento|alimentacion|colaciones|suplementacion oral/;
  const RE_SAFETY = new RegExp([
    'brazalete', 'baranda', 'cama frenada', 'frenado cama', 'nivel mas bajo',
    'angulacion cama', 'timbre', 'vigilancia nocturna', 'acompanamiento',
    'conten[cs]ion', 'caida', 'egreso autonomo', 'alarmas', 'revision unidad',
  ].join('|'));
  const RE_DEVICES = new RegExp([
    'via venosa', 'vvp', 'cvc', 'hemodialisis', 'foley', 'cup', 'vesical',
    'cistostomia', 'sng', 'sog', 'sonda', 'gastrostomia', 'gtt', 'sengstaken',
    'sondeo', 'drenaje', 'pleurostomia', 'colostomia', 'ileostomia', 'periostomal',
    'traqueostomia', 'tqt', 'endotraqu', 'tet\\b', 'intubacion', 'cuff',
    'oxigenoterapia', 'humidificador', 'ambu', 'oximetria', 'aspiracion',
    'fijacion', 'inmovlizacion', 'dispositivos invasivos',
  ].join('|'));
  const RE_SKIN = new RegExp([
    'upp', 'piel', 'posicion', 'colchon', 'apositos? de proteccion',
    'protector cutaneo', 'zonas de apoyo', 'curacion', 'sutura', 'masaje puntos',
    'medias antitromboticas', 'movilizacion', 'deambulacion', 'ortesis', 'fototerapia',
  ].join('|'));
  const RE_VITALS = new RegExp([
    'signos vitales', 'hemoglucotest', 'pesar ', 'medir ', 'dolor', 'glasgow',
    'fotomotor', 'pupilar', 'pulsos', 'diuresis', 'deposiciones',
    'recolector de orina', 'muestra de examenes', 'e\\.c\\.g\\.',
    'monitorizacion', 'desfribilizacion', 'masaje cardiaco',
  ].join('|'));

  function classifyCare(rawName) {
    const t = plain(rawName);
    if (!t) return 'higiene';
    if (t === 'otro') return 'otro';
    if (RE_OBSTETRIC.test(t)) return 'obstetricia';
    if (/cuidados sonda alimentacion/.test(t)) return 'dispositivos';
    if (RE_FEED_MED.test(t)) return 'alimentacion';
    if (RE_SAFETY.test(t)) return 'seguridad';
    if (RE_DEVICES.test(t)) return 'dispositivos';
    if (RE_SKIN.test(t)) return 'piel';
    if (RE_VITALS.test(t)) return 'signos';
    return 'higiene';
  }

  function isAddCareDialog(paper) {
    if (!paper || !paper.isConnected || paper.closest('[data-hhr-templates-ui],#hhr-prescription-print-modal')) {
      return false;
    }
    const heading = paper.querySelector('#form-dialog-title, .MuiDialogTitle-root, h1, h2, h3, h6');
    if (!heading || !/^agregar cuidados$/.test(plain(heading.textContent))) return false;
    return Boolean(
      paper.querySelector('form, [role="combobox"], input[type="checkbox"]') ||
      [...paper.querySelectorAll('label, .MuiInputLabel-root')].some(l => /^grupo de cuidados$/.test(plain(l.textContent)))
    );
  }

  const findLabeledField = (dialog, re, sel) => [...dialog.querySelectorAll('.MuiFormControl-root')]
    .find(ctrl => re.test(plain(ctrl.querySelector('label, .MuiInputLabel-root')?.textContent)))?.querySelector(sel) || null;

  const findSearchInput = dialog => findLabeledField(dialog, /^buscar cuidado\b/, 'input:not([type="hidden"])');

  const hasVisibleListbox = () => [...document.querySelectorAll('[role="listbox"]')].some(isVisibleNode);

  async function openComboListbox(combo) {
    combo.focus?.();
    const init = { bubbles: true, cancelable: true, composed: true, button: 0 };
    combo.dispatchEvent(new MouseEvent('mousedown', init));
    combo.dispatchEvent(new MouseEvent('mouseup', init));
    await waitFrame();
    if (hasVisibleListbox()) return;
    combo.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true,
    }));
    await waitFrame();
    if (!hasVisibleListbox()) combo.click();
  }

  function setNativeInputValue(input, value) {
    if (!input) return;
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function resolveItemNodes(input, siblingLabel) {
    const formLabel = input.closest('label.MuiFormControlLabel-root') || input.closest('label');
    if (formLabel) {
      const parent = formLabel.parentElement;
      if (parent && parent.matches('li, tr, .MuiGrid-item, .MuiListItem-root, div') &&
          parent.querySelectorAll('input[type="checkbox"]').length === 1 &&
          !parent.querySelector('form, [role="combobox"], button[type="submit"]')) {
        return [parent];
      }
      return [formLabel];
    }
    const checkRoot = input.closest('.MuiCheckbox-root') || input.parentElement;
    if (checkRoot && siblingLabel) {
      let ancestor = checkRoot.parentElement;
      for (let depth = 0; depth < 2 && ancestor; depth += 1) {
        if (ancestor.contains(siblingLabel) &&
            ancestor.querySelectorAll('input[type="checkbox"]').length === 1 &&
            !ancestor.querySelector('form, [role="combobox"], button[type="submit"]')) {
          return [ancestor];
        }
        ancestor = ancestor.parentElement;
      }
      return [checkRoot, siblingLabel];
    }
    return checkRoot ? [checkRoot] : [input];
  }

  function collectCareItems(dialog) {
    const rawItems = [];
    const exactSet = new Set();
    const foldedSet = new Set();
    for (const input of dialog.querySelectorAll('input[type="checkbox"]')) {
      if (input.closest(`[${BAR_ATTR}]`)) continue;
      const formLabel = input.closest('label.MuiFormControlLabel-root') || input.closest('label');
      const sibling = !formLabel
        ? (input.closest('.MuiCheckbox-root')?.nextElementSibling || input.parentElement?.nextElementSibling)
        : null;
      const labelEl = formLabel || sibling;
      const rawName = cleanText(labelEl?.textContent);
      if (!rawName) continue;
      const folded = plain(rawName);
      if (!folded) continue;
      exactSet.add(rawName);
      foldedSet.add(folded);
      rawItems.push({
        input,
        rawName,
        folded,
        nodes: resolveItemNodes(input, sibling),
      });
    }

    const seenFolded = new Map();
    return rawItems.map(item => {
      const occurrence = seenFolded.get(item.folded) || 0;
      seenFolded.set(item.folded, occurrence + 1);
      const exactTwin = EXACT_CASE_DUPLICATES.get(item.rawName);
      const nearTwin = DOMINATED_NEAR_DUPLICATES.get(item.folded);
      const isDuplicate = Boolean(
        occurrence > 0 ||
        (exactTwin && exactSet.has(exactTwin)) ||
        (nearTwin && foldedSet.has(nearTwin))
      );
      const category = classifyCare(item.rawName);
      const isFrequent = !isDuplicate && FREQUENT_FOLDED.has(item.folded);
      return { ...item, category, isFrequent, isDuplicate };
    });
  }

  const states = new WeakMap();
  const mountedPapers = new Set();
  const autoLoadedPapers = new WeakSet();
  const wiredSearchInputs = new WeakSet();
  const wiredChangePapers = new WeakSet();
  let automatedBusy = false;

  function clearHiddenMarks(paper) {
    if (!paper) return;
    for (const el of paper.querySelectorAll(`[${HIDDEN_ATTR}]`)) {
      el.removeAttribute(HIDDEN_ATTR);
    }
  }

  function clearPaper(paper) {
    if (!paper) return;
    paper.querySelectorAll(`[${BAR_ATTR}]`).forEach(node => node.remove());
    clearHiddenMarks(paper);
    mountedPapers.delete(paper);
    states.delete(paper);
  }

  function clearAll(activePapers = new Set()) {
    for (const paper of [...mountedPapers]) {
      if (!paper.isConnected || !activePapers.has(paper)) clearPaper(paper);
    }
    for (const bar of document.querySelectorAll(`[${BAR_ATTR}]`)) {
      const host = bar.closest('.MuiDialog-paper, [role="dialog"]');
      if (!host || !activePapers.has(host)) {
        bar.remove();
        if (host) clearHiddenMarks(host);
      }
    }
  }

  function findHeaderSlot(paper) {
    return paper.querySelector(':scope > .MuiDialogTitle-root') ||
      paper.querySelector(':scope > .MuiStack-root:first-child') ||
      paper.querySelector('#form-dialog-title')?.closest(':scope > *') ||
      null;
  }

  function ensureBar(paper) {
    let state = states.get(paper);
    let bar = paper.querySelector(`:scope > [${BAR_ATTR}]`);
    if (state && bar && bar.isConnected) return state;

    bar?.remove();
    bar = document.createElement('div');
    bar.className = 'hhr-care-picker-bar';
    bar.setAttribute(BAR_ATTR, 'bar');

    const tabs = document.createElement('div');
    tabs.className = 'hhr-care-picker-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Categorías de cuidados');

    const buttons = new Map();
    for (const cat of CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = 'hhr-care-picker-tab';
      btn.dataset.hhrCareCat = cat.id;
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        const current = states.get(paper);
        if (!current) return;
        current.active = cat.id;
        current.userPicked = true;
        applyFilter(paper);
      });
      tabs.append(btn);
      buttons.set(cat.id, btn);
    }
    tabs.addEventListener('keydown', event => {
      const visible = [...tabs.querySelectorAll('[role="tab"]')].filter(btn => !btn.hidden);
      const idx = visible.indexOf(document.activeElement);
      if (idx < 0 || !visible.length) return;
      let next = -1;
      if (event.key === 'ArrowRight') next = (idx + 1) % visible.length;
      else if (event.key === 'ArrowLeft') next = (idx - 1 + visible.length) % visible.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = visible.length - 1;
      if (next < 0) return;
      event.preventDefault();
      const target = visible[next];
      const current = states.get(paper);
      if (current && target.dataset.hhrCareCat) {
        current.active = target.dataset.hhrCareCat;
        current.userPicked = true;
        applyFilter(paper);
      }
      target.focus();
    });

    const metaRow = document.createElement('div');
    metaRow.className = 'hhr-care-picker-meta';

    const quickGroup = document.createElement('div');
    quickGroup.className = 'hhr-care-picker-quick';

    const otroBtn = document.createElement('button');
    otroBtn.type = 'button';
    otroBtn.className = 'hhr-care-picker-pill hhr-care-picker-otro';
    otroBtn.setAttribute('data-hhr-care-picker-otro', '');
    otroBtn.textContent = '+ Otro (texto libre)';
    otroBtn.addEventListener('click', () => { void triggerOtherCare(paper); });

    const selectedBtn = document.createElement('button');
    selectedBtn.type = 'button';
    selectedBtn.className = 'hhr-care-picker-pill hhr-care-picker-selected';
    selectedBtn.setAttribute('data-hhr-care-picker-selected', '');
    selectedBtn.hidden = true;
    selectedBtn.addEventListener('click', () => {
      const current = states.get(paper);
      if (!current) return;
      current.active = current.active === 'selected' ? 'frecuentes' : 'selected';
      current.userPicked = true;
      applyFilter(paper);
    });

    quickGroup.append(otroBtn, selectedBtn);

    const status = document.createElement('span');
    status.className = 'hhr-care-picker-status';
    status.setAttribute('data-hhr-care-picker-status', '');

    metaRow.append(quickGroup, status);
    bar.append(tabs, metaRow);

    const header = findHeaderSlot(paper);
    if (header) header.after(bar);
    else paper.prepend(bar);

    state = {
      bar,
      tabs,
      buttons,
      otroBtn,
      selectedBtn,
      status,
      active: 'frecuentes',
      userPicked: false,
      loadingAll: false,
    };
    states.set(paper, state);
    mountedPapers.add(paper);
    return state;
  }

  async function triggerOtherCare(paper) {
    const state = states.get(paper);
    if (!state || !paper.isConnected) return;
    const search = findSearchInput(paper);
    if (search && search.value.trim()) setNativeInputValue(search, '');
    state.active = 'frecuentes';
    state.userPicked = true;
    applyFilter(paper);

    const otroItem = await waitUntil(
      () => collectCareItems(paper).find(item => item.folded === 'otro') || null,
      1500
    );
    if (!otroItem || !paper.isConnected) return;
    for (const node of otroItem.nodes) node.removeAttribute(HIDDEN_ATTR);
    if (!otroItem.input.checked) otroItem.input.click();
    applyFilter(paper);

    const otherField = await waitUntil(
      () => findLabeledField(paper, /^otro(?:\s*\*)?$/, 'textarea:not([aria-hidden="true"]), input:not([type="hidden"])'),
      2000
    );
    if (otherField && paper.isConnected) {
      otherField.scrollIntoView?.({ block: 'nearest' });
      otherField.focus?.();
    }
  }

  function applyFilter(paper) {
    const state = states.get(paper);
    if (!state || !paper.isConnected) return;

    const items = collectCareItems(paper);
    const search = findSearchInput(paper);
    if (search && !wiredSearchInputs.has(search)) {
      wiredSearchInputs.add(search);
      search.addEventListener('input', () => applyFilter(paper));
    }
    if (!wiredChangePapers.has(paper)) {
      wiredChangePapers.add(paper);
      paper.addEventListener('change', ev => {
        if (ev.target && ev.target.type === 'checkbox') applyFilter(paper);
      });
    }

    const setHidden = (el, val) => { if (el && el.hidden !== Boolean(val)) el.hidden = Boolean(val); };

    const searchText = cleanText(search?.value);
    const hasItems = items.length > 0;
    setHidden(state.tabs, !hasItems);

    if (!hasItems) {
      clearHiddenMarks(paper);
      setHidden(state.otroBtn, true);
      setHidden(state.selectedBtn, true);
      setText(state.status, state.loadingAll ? 'Cargando cuidados…' : '');
      return;
    }

    // Small custom Eloísa groups (<= 25 items) without our frequent cares show all rows by default.
    if (!state.userPicked && state.active === 'frecuentes' && items.length <= 25) {
      const freqCount = items.filter(item => item.isFrequent).length;
      if (freqCount < 2) state.active = 'todos';
    }

    const counts = Object.fromEntries(CATEGORIES.map(c => [c.id, 0]));
    let checkedCount = 0;
    let otroItem = null;
    for (const item of items) {
      if (item.input.checked) checkedCount += 1;
      if (item.folded === 'otro') otroItem = item;
      counts.todos += 1;
      if (item.isFrequent) counts.frecuentes += 1;
      if (!item.isDuplicate && counts[item.category] !== undefined) counts[item.category] += 1;
    }

    if (state.active === 'selected' && checkedCount === 0) state.active = 'frecuentes';

    let visibleCount = 0;
    const hideByCategory = !searchText && state.active !== 'todos';
    for (const item of items) {
      let show = true;
      if (hideByCategory) {
        if (state.active === 'selected') show = Boolean(item.input.checked);
        else if (state.active === 'frecuentes') show = item.isFrequent;
        else show = !item.isDuplicate && item.category === state.active;
      }
      if (show) {
        visibleCount += 1;
        for (const node of item.nodes) removeAttr(node, HIDDEN_ATTR);
      } else {
        for (const node of item.nodes) setAttr(node, HIDDEN_ATTR, '1');
      }
    }

    let hasTabStop = false;
    for (const cat of CATEGORIES) {
      const btn = state.buttons.get(cat.id);
      if (!btn) continue;
      const count = counts[cat.id] || 0;
      const selected = !searchText && state.active === cat.id;
      const hidden = cat.id !== 'todos' && cat.id !== 'frecuentes' && count === 0;
      setAttr(btn, 'aria-selected', String(selected));
      setHidden(btn, hidden);
      setAttr(btn, 'tabindex', selected && !hidden ? '0' : '-1');
      if (selected && !hidden) hasTabStop = true;
      setText(btn, count > 0 ? `${cat.label} (${count})` : cat.label);
    }
    if (!hasTabStop) {
      const firstVisible = [...state.buttons.values()].find(btn => !btn.hidden);
      if (firstVisible) setAttr(firstVisible, 'tabindex', '0');
    }

    setHidden(state.otroBtn, !otroItem);
    if (otroItem) {
      setAttr(state.otroBtn, 'aria-pressed', String(Boolean(otroItem.input.checked)));
      setText(state.otroBtn, otroItem.input.checked ? 'Otro activo · escribir' : '+ Otro (texto libre)');
    }

    setHidden(state.selectedBtn, checkedCount === 0);
    if (checkedCount > 0) {
      setAttr(state.selectedBtn, 'aria-pressed', String(!searchText && state.active === 'selected'));
      setText(state.selectedBtn, checkedCount === 1 ? '1 seleccionado' : `${checkedCount} seleccionados`);
    }

    if (searchText) {
      setText(state.status, `Buscando en todos (${items.length})`);
    } else if (state.active === 'frecuentes') {
      setText(state.status, `${visibleCount} frecuentes · duplicados ocultos`);
    } else if (state.active === 'selected') {
      setText(state.status, `Mostrando ${visibleCount} seleccionados`);
    } else if (state.active === 'todos') {
      setText(state.status, `${visibleCount} en el catálogo`);
    } else {
      setText(state.status, `${visibleCount} en esta categoría`);
    }
  }

  async function autoSelectAllCares(paper) {
    const state = states.get(paper);
    if (!state || automatedBusy || !paper.isConnected) return;
    const combo = findLabeledField(paper, /^grupo de cuidados\b/, '[role="combobox"]') ||
      paper.querySelector('[role="combobox"]');
    if (!combo || combo.getAttribute('aria-disabled') === 'true') return;
    const currentText = plain(combo.textContent);
    if (currentText && !/^seleccione una opcion$/.test(currentText)) return;

    state.loadingAll = true;
    applyFilter(paper);
    try {
      await openComboListbox(combo);
      let lastReopen = Date.now();
      const allOpt = await waitUntil(() => {
        if (automatedBusy || !paper.isConnected || collectCareItems(paper).length > 0) return 'stop';
        const nowText = plain(combo.textContent);
        if (nowText && !/^seleccione una opcion$/.test(nowText)) return 'stop';
        const opt = [...document.querySelectorAll('[role="listbox"] [role="option"]')]
          .find(el => isVisibleNode(el) && /^todos(?: los cuidados)?$/.test(plain(el.textContent)));
        if (opt) return opt;
        if (!hasVisibleListbox() && Date.now() - lastReopen >= 700) {
          lastReopen = Date.now();
          void openComboListbox(combo);
        }
        return null;
      }, 7000);
      if (allOpt && allOpt !== 'stop' && !automatedBusy && paper.isConnected) {
        allOpt.click();
        await waitUntil(() => !paper.isConnected || collectCareItems(paper).length > 0, 4000);
      }
    } finally {
      if (states.get(paper)) states.get(paper).loadingAll = false;
      if (paper.isConnected && !automatedBusy) applyFilter(paper);
    }
  }

  function syncDialog(paper) {
    if (!isAddCareDialog(paper)) return false;
    if (automatedBusy) return true;
    ensureBar(paper);
    applyFilter(paper);
    if (!autoLoadedPapers.has(paper) && collectCareItems(paper).length === 0) {
      autoLoadedPapers.add(paper);
      void autoSelectAllCares(paper);
    }
    return true;
  }

  function setAutomated(busy) {
    automatedBusy = Boolean(busy);
    if (automatedBusy) {
      for (const paper of [...mountedPapers]) clearHiddenMarks(paper);
    }
  }

  globalThis.HhrFichaCarePicker = Object.freeze({
    CATEGORIES,
    classifyCare,
    isAddCareDialog,
    collectCareItems,
    syncDialog,
    clearAll,
    clear: () => clearAll(new Set()),
    setAutomated,
  });
})();
