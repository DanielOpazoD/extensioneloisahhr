/**
 * 1-click «Ronda enfermería» workflow & active «Otro» care label cache for Plan de tratamiento
 * (DEC-139, DEC-146). Extracted from hhr-ficha-care-plan.js for clean module boundaries.
 */
(() => {
  'use strict';

  const RONDA_ATTR = 'data-hhr-ronda-ui';
  const RONDA_TEXT = 'RONDA DE ENFERMERÍA';
  const RONDA_LABEL = 'Ronda enfermería';
  const OTHER_CARE_EVENT = 'hhr:care-other-labels';
  const OTHER_CARE_REQUEST = 'hhr:care-other-labels-request';
  const plain = value => globalThis.HhrSharedUtils.plain(value);

  const isCareScheduleCard = card => /^programacion de cuidados$/i.test(
    plain(card?.querySelector(':scope > .MuiCardHeader-root .MuiCardHeader-title')?.textContent),
  );
  const currentEpisodeId = () => globalThis.HhrEloisaMap?.episodeOf?.(globalThis.location) || '';
  const formatOtherCareLabel = raw => {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    if (/^ronda\s+(?:de\s+)?enfermeria$/i.test(plain(clean))) return 'Ronda de enfermería';
    if (clean === clean.toLocaleUpperCase('es') && /[A-ZÁÉÍÓÚÑ]{2}/.test(clean)) {
      const lower = clean.toLocaleLowerCase('es');
      return lower[0].toLocaleUpperCase('es') + lower.slice(1);
    }
    return clean;
  };

  let otherCareCache = { encId: '', active: [], finalized: [] };
  let onOtherCareUpdate = null;
  if (globalThis.window?.addEventListener) {
    globalThis.window.addEventListener(OTHER_CARE_EVENT, event => {
      const detail = event?.detail;
      if (!detail || typeof detail !== 'object') return;
      otherCareCache = {
        encId: String(detail.encId || ''),
        active: Array.isArray(detail.active) ? detail.active.map(item => String(item || '').trim()) : [],
        finalized: Array.isArray(detail.finalized) ? detail.finalized.map(item => String(item || '').trim()) : [],
      };
      onOtherCareUpdate?.();
    });
  }
  const setOptimisticOtherCare = label => {
    const encId = currentEpisodeId();
    const prev = otherCareCache.encId === encId ? otherCareCache.finalized : [];
    otherCareCache = { encId, active: [String(label || '').trim()], finalized: prev };
  };
  const isStruckCell = cell => [...(cell?.querySelectorAll('p,span') || [])].some(
    el => /line-through/i.test(el.style?.textDecoration || getComputedStyle(el).textDecorationLine || ''),
  );
  const isVisibleNode = el => Boolean(el && el.isConnected && !el.closest('.MuiModal-hidden,[hidden],[aria-hidden="true"]'));
  const waitFrame = () => new Promise(resolve => (
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(resolve, 0)) : setTimeout(resolve, 0)
  ));
  // Dialogs and listboxes can be mounted in a portal outside the care card.
  const waitUntil = async (fn, timeoutMs, signal, root = document.body, reopen = false) => {
    if (signal.aborted) return null;
    const ready = fn();
    if (ready) return ready;
    return new Promise((resolve, reject) => {
      let retry;
      const finish = (value, error) => {
        stop();
        clearTimeout(timeout);
        clearTimeout(retry);
        signal.cancelWait = null;
        if (error) reject(error);
        else resolve(value);
      };
      const check = () => {
        try {
          if (signal.aborted) return finish(null);
          const value = fn();
          if (value) return finish(value);
          if (reopen && !retry) retry = setTimeout(() => { retry = null; check(); }, 710);
        } catch (error) { finish(null, error); }
      };
      const stop = globalThis.HhrDomObserverHub.watchElement(root, check, {
        childList:true, subtree:true, characterData:true,
        attributeFilter:['disabled','aria-disabled','aria-hidden','hidden','data-hhr-plan-selection','class'],
      });
      const timeout = setTimeout(() => finish(null), timeoutMs);
      signal.cancelWait = () => finish(null);
      if (reopen) retry = setTimeout(() => { retry = null; check(); }, 710);
    });
  };
  const unique = items => {
    if (items.length > 1) throw new Error('Hay varias opciones. Revisa la ronda en Eloísa.');
    return items[0];
  };
  const indication = card => {
    const head = unique([...card.querySelectorAll('thead th')].filter(th =>
      /^indicacion\b/.test(plain(th.querySelector('p')?.textContent || th.textContent))));
    if (!head) throw new Error('No se reconoce la columna Indicación.');
    return head;
  };
  const rowBox = row => unique([...row.querySelectorAll('input[type="checkbox"]')]);
  const findTargetCareRow = card => {
    const head = indication(card);
    const matches = [], others = [];
    for (const row of head.closest('table').querySelectorAll('tbody tr')) {
      const cell = row.cells[head.cellIndex];
      const check = rowBox(row);
      if (!check || check.disabled) continue;
      if (!cell || cell.contains(check)) throw new Error('Revisa las columnas de cuidados.');
      if (isStruckCell(cell)) continue;
      const text = plain(cell.textContent);
      if (/ronda\s+(?:de\s+)?enfermeria/.test(text)) matches.push(row);
      else if (/^otro(?:\b|$)/.test(text)) others.push(row);
    }
    return unique(matches) || unique(others);
  };
  const nextPageButton = card => {
    const head = indication(card);
    const page = [...head.querySelectorAll('p,span')].map(el =>
      /^(\d+)\s*\/\s*(\d+)$/.exec(el.textContent.trim())).find(Boolean);
    if (page && Number(page[1]) >= Number(page[2])) return null;
    const next = unique([...head.querySelectorAll('button')].filter(b =>
      !b.disabled && b.getAttribute('aria-disabled') !== 'true' &&
      (/^(?:pagina siguiente|siguiente|next page)$/.test(plain(b.getAttribute('aria-label') || b.title)) ||
       globalThis.HhrSharedUtils?.materialIconKind?.(b.querySelector('svg')) === 'chevron-right' ||
       b.querySelector('[data-testid="ChevronRightRoundedIcon"]'))));
    if (!next && page) throw new Error('No se reconoce la página siguiente.');
    return next;
  };
  const findCareRowAcrossPages = async (card, signal) => {
    const direct = findTargetCareRow(card);
    if (direct) return direct;
    for (let step = 0; step < 5 && !signal?.aborted; step += 1) {
      const nextBtn = nextPageButton(card);
      if (!nextBtn) break;
      const beforeSig = [...card.querySelectorAll('tbody tr')].map(tr => tr.textContent.trim()).join('|');
      nextBtn.click();
      const advanced = await waitUntil(() => {
        const nowSig = [...card.querySelectorAll('tbody tr')].map(tr => tr.textContent.trim()).join('|');
        return (nowSig && nowSig !== beforeSig) || Boolean(findTargetCareRow(card));
      }, 2500, signal, card);
      if (!advanced) throw new Error('No se confirmó el cambio de página.');
      const found = findTargetCareRow(card);
      if (found) return found;
    }
    return null;
  };
  const findAddCareDialog = () => [...document.querySelectorAll('.MuiDialog-paper, [role="dialog"]')]
    .filter(el => isVisibleNode(el) && !globalThis.HhrEloisaMap?.isMinimizedDialog?.(el) &&
      !el.closest('[data-hhr-templates-ui],#hhr-prescription-print-modal'))
    .find(el => {
      const heading = el.querySelector('#form-dialog-title, .MuiDialogTitle-root, h1, h2, h3, h6');
      if (!heading || !/^agregar cuidados$/.test(plain(heading.textContent))) return false;
      return Boolean(el.querySelector('form, [role="combobox"], input[type="checkbox"]') ||
        [...el.querySelectorAll('label, .MuiInputLabel-root')].some(l => /^grupo de cuidados$/.test(plain(l.textContent))));
    }) || null;
  const findOtroCheckbox = dialog => {
    for (const input of dialog?.querySelectorAll('input[type="checkbox"]') || []) {
      const label = input.closest('label') || input.closest('.MuiCheckbox-root')?.nextElementSibling || input.parentElement?.nextElementSibling;
      if (label && /^otro$/.test(plain(label.textContent))) return input;
    }
    return null;
  };
  const hasVisibleListbox = () => [...document.querySelectorAll('[role="listbox"]')].some(isVisibleNode);
  const findLabeledField = (dialog, re, sel) => [...dialog.querySelectorAll('.MuiFormControl-root')]
    .find(ctrl => re.test(plain(ctrl.querySelector('label, .MuiInputLabel-root')?.textContent)))?.querySelector(sel) || null;
  async function openComboListbox(combo) {
    combo.focus?.();
    const init = { bubbles: true, cancelable: true, composed: true, button: 0 };
    combo.dispatchEvent(new MouseEvent('mousedown', init));
    combo.dispatchEvent(new MouseEvent('mouseup', init));
    await waitFrame();
    if (hasVisibleListbox()) return;
    combo.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
    await waitFrame();
    if (!hasVisibleListbox()) combo.click();
  }
  const findAddCareAction = () => {
    const labelSel = [globalThis.HhrEloisaMap?.select?.summaryFormLabels, '.MuiSpeedDialAction-staticTooltipLabel'].filter(Boolean).join(',');
    for (const label of document.querySelectorAll(labelSel)) {
      if (!/^agregar cuidados$/.test(plain(label.textContent))) continue;
      const host = (label.id?.endsWith('-label') && document.getElementById(label.id.slice(0, -'-label'.length))) ||
        label.closest('.MuiSpeedDialAction-staticTooltip');
      const btn = host?.querySelector('button:not(:disabled):not([aria-disabled="true"])');
      if (btn) return btn;
    }
    for (const btn of document.querySelectorAll('#summarybuttonform-actions button, .MuiSpeedDial-actions button, button.MuiSpeedDialAction-fab')) {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      const labelled = btn.getAttribute('aria-labelledby');
      const lblText = labelled ? labelled.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ') : '';
      const text = plain(btn.getAttribute('aria-label') || btn.getAttribute('title') || lblText || btn.textContent || '');
      if (/^agregar cuidados$/.test(text)) return btn;
    }
    return null;
  };
  async function ensureOtherCareAdded(card, setStatus, signal) {
    globalThis.HhrFichaCarePicker?.setAutomated?.(true);
    try {
      setStatus('Agregando «Otro»…');
      let dialog = findAddCareDialog();
      if (!dialog) {
        const fab = document.querySelector(
          '#summarybuttonform button.MuiSpeedDial-fab, button.MuiSpeedDial-fab[aria-label="summary button form"], .MuiSpeedDial-fab',
        );
        let action = findAddCareAction();
        if (action) { action.click(); dialog = await waitUntil(findAddCareDialog, 1800, signal); }
        if (!dialog && fab) {
          fab.click();
          action = await waitUntil(() => {
            const el = findAddCareAction();
            return el && !el.closest('.MuiSpeedDial-actionsClosed') ? el : null;
          }, 1200, signal) || findAddCareAction();
          dialog = findAddCareDialog();
          if (!dialog && action) { action.click(); dialog = await waitUntil(findAddCareDialog, 4000, signal); }
        }
        if (!dialog && !action) throw new Error('No se encontró «Agregar cuidados».');
        if (!dialog) throw new Error('No se abrió «Agregar cuidados».');
      }
      if (!findOtroCheckbox(dialog)) {
        const combo = await waitUntil(() => {
          const el = dialog.querySelector('[role="combobox"]');
          return el && el.getAttribute('aria-disabled') !== 'true' ? el : null;
        }, 4000, signal);
        if (combo) {
          await openComboListbox(combo);
          let lastReopen = Date.now();
          const allOpt = await waitUntil(() => {
            const opt = [...document.querySelectorAll('[role="listbox"] [role="option"]')]
              .find(el => isVisibleNode(el) && /^todos(?: los cuidados)?$/.test(plain(el.textContent)));
            if (opt) return opt;
            if (!hasVisibleListbox() && Date.now() - lastReopen >= 700) { lastReopen = Date.now(); void openComboListbox(combo); }
            return null;
          }, 7000, signal, document.body, true);
          if (allOpt) {
            allOpt.click();
            await waitUntil(() => Boolean(findOtroCheckbox(dialog) || dialog.querySelector('input[type="checkbox"]')), 4000, signal);
          }
        }
      }
      const searchField = findLabeledField(dialog, /^buscar cuidado\b/, 'input:not([type="hidden"])');
      if (searchField) await globalThis.HhrFichaFreePlan?.commitPlainTextField?.(searchField, 'Otro');
      const otroBox = await waitUntil(() => findOtroCheckbox(dialog), 2500, signal);
      if (!otroBox) throw new Error('No se encontró la opción «Otro».');
      if (!otroBox.checked) otroBox.click();
      const otherField = await waitUntil(
        () => findLabeledField(dialog, /^otro(?:\s*\*)?$/, 'textarea:not([aria-hidden="true"]), input:not([type="hidden"])'), 2500, signal,
      );
      if (!otherField) throw new Error('No apareció el campo de descripción «Otro».');
      await globalThis.HhrFichaFreePlan?.commitPlainTextField?.(otherField, RONDA_TEXT);
      const submitBtn = await waitUntil(() => {
        const form = dialog.querySelector('form') || dialog;
        const btn = form.querySelector('button[type="submit"]') ||
          [...form.querySelectorAll('button')].find(b => /^(?:guardar|agregar|listo)$/.test(plain(b.textContent)));
        return btn && !btn.disabled ? btn : null;
      }, 2500, signal, dialog);
      if (!submitBtn) throw new Error('El botón para guardar «Otro» no se habilitó.');
      if (signal.aborted || !isVisibleNode(dialog) || dialog !== findAddCareDialog()) return;
      setOptimisticOtherCare(RONDA_TEXT);
      submitBtn.click();
      if (!await waitUntil(() => !isVisibleNode(dialog), 6000, signal)) return;
      await waitFrame();
      const row = await waitUntil(() => findTargetCareRow(card), 2500, signal, card) ||
        await findCareRowAcrossPages(card, signal) ||
        await waitUntil(() => findTargetCareRow(card), 2000, signal, card);
      if (!row) throw new Error('No apareció la fila «Otro» en Programación de cuidados.');
      return row;
    } finally {
      globalThis.HhrFichaCarePicker?.setAutomated?.(false);
    }
  }
  const rondaIconSvg = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
      '<path d="M12 7v5l3.2 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>';
    return svg;
  };

  function create({ openFreePlan, onRefresh }) {
    let rondaRun = null;
    const syncRefresh = () => onRefresh?.();
    onOtherCareUpdate = syncRefresh;
    if (globalThis.window?.dispatchEvent && typeof CustomEvent === 'function') {
      globalThis.window.dispatchEvent(new CustomEvent(OTHER_CARE_REQUEST));
    }
    const labelsForCurrentEpisode = () => {
      const episodeId = currentEpisodeId();
      return (!episodeId || !otherCareCache.encId || otherCareCache.encId === episodeId) ? otherCareCache : null;
    };
    const makeButton = (card, place) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hhr-ronda-btn';
      btn.setAttribute(RONDA_ATTR, place);
      btn.title = place === 'toolbar'
        ? 'Abrir Planificación libre y cargar Ronda de enfermería (10 d · 10:00, 17:00, 01:00, 03:00)'
        : 'Agregar «Otro · RONDA DE ENFERMERÍA» y cargar 10 días (10:00, 17:00, 01:00, 03:00)';
      const label = document.createElement('span');
      label.textContent = RONDA_LABEL;
      btn.append(rondaIconSvg(), label);
      btn.addEventListener('click', async event => {
        event.stopPropagation();
        if (rondaRun) return;
        const episode = currentEpisodeId();
        let cancelled = false;
        const signal = {
          get aborted() { return cancelled || !card.isConnected || episode !== currentEpisodeId(); },
          set aborted(value) { cancelled = value; if (value) this.cancelWait?.(); },
        };
        rondaRun = signal;
        btn.disabled = true;
        const setStatus = text => { label.textContent = text; };
        try {
          const alreadySelected = Boolean(card.querySelector('[data-hhr-plan-selection]'));
          if (!alreadySelected) {
            let row = await findCareRowAcrossPages(card, signal);
            if (!signal.aborted && !row) row = await ensureOtherCareAdded(card, setStatus, signal);
            if (!signal.aborted && row) {
              const cancelBtn = card.querySelector('[data-hhr-plan-cancel]');
              const box = rowBox(row);
              const checkedCount = card.querySelectorAll('tbody tr input[type="checkbox"]:checked').length;
              if (cancelBtn && (!box?.checked || checkedCount > 1)) { cancelBtn.click(); await waitFrame(); }
              if (signal.aborted || !box || !box.isConnected || findTargetCareRow(card) !== row) return;
              if (!box.checked) box.click();
              if (!await waitUntil(() => card.querySelector('[data-hhr-plan-selection]'), 2500, signal, card)) return;
            }
          }
          if (!signal.aborted) {
            if (!otherCareCache.active[0]) { setOptimisticOtherCare(RONDA_TEXT); onRefresh?.(); }
            setStatus('Abriendo Planificación libre…');
            await openFreePlan(card, signal);
            const paper = await waitUntil(() => [...document.querySelectorAll('.MuiDialog-paper')]
              .find(el => globalThis.HhrFichaFreePlan?.isFreePlanDialog?.(el)), 3500, signal);
            if (!paper) throw new Error('No se abrió «Planificación libre».');
            setStatus('Cargando horarios…');
            await globalThis.HhrFichaFreePlan.triggerPresetOnDialog(paper);
          }
        } catch (err) {
          const errMsg = err?.message || 'No se pudo preparar la ronda automáticamente.';
          btn.title = errMsg;
          label.textContent = 'Revisar ronda';
          document.dispatchEvent(new CustomEvent('hhr-clinical-notice', {
            detail: { title: 'Ronda enfermería', message: errMsg, error: true },
          }));
          setTimeout(() => { if (label.isConnected) label.textContent = RONDA_LABEL; }, 3500);
        } finally {
          if (rondaRun === signal) rondaRun = null;
          btn.disabled = false;
          if (label.textContent !== 'Revisar ronda') label.textContent = RONDA_LABEL;
        }
      });
      return btn;
    };
    const abortIfIdle = (main, activeFreePlanPapers) => {
      if (!main) {
        if (onOtherCareUpdate === syncRefresh) onOtherCareUpdate = null;
      } else {
        onOtherCareUpdate = syncRefresh;
      }
      if (rondaRun && (!main || (!findAddCareDialog() && !activeFreePlanPapers.size))) rondaRun.aborted = true;
    };
    return { isCareScheduleCard, isStruckCell, formatOtherCareLabel, labelsForCurrentEpisode, makeButton, abortIfIdle };
  }

  globalThis.HhrFichaCarePlanRonda = Object.freeze({ RONDA_ATTR, create });
})();
