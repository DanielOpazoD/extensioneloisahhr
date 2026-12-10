/**
 * Quick-fill shared presets bar inside Eloísa's «Planificación libre» dialog (DEC-149).
 * Replaces the fixed «Ronda enfermería (10 d)» button with shared hospital custom schemes
 * synced via HHR (0-PHI) and cached locally for 0 ms rendering and offline resilience.
 */
(() => {
  'use strict';

  const LOGIN_PAGE = 'plantillas-login.html';
  const MSG_TYPE = globalThis.HhrRayenMessageContract?.types?.NURSE_TEMPLATES || 'RAYEN_NURSE_TEMPLATES';
  const DEFAULT_DAYS = 5;

  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(props)) {
      if (key.startsWith('data-') || key.startsWith('aria-') || key === 'role') node.setAttribute(key, String(val));
      else node[key] = val;
    }
    node.append(...children);
    return node;
  };

  function sendPresetAction(action, extra = {}) {
    return new Promise((resolve, reject) => {
      if (typeof globalThis.chrome?.runtime?.sendMessage !== 'function') {
        reject(new Error('no-runtime'));
        return;
      }
      try {
        globalThis.chrome.runtime.sendMessage({ type: MSG_TYPE, action, ...extra }, response => {
          const err = globalThis.chrome.runtime?.lastError?.message;
          if (err || !response || response.ok === false) {
            reject(new Error(response?.error || err || 'sin respuesta'));
          } else {
            resolve(response);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async function readLocalSharedPresets(model) {
    try {
      const stored = (await globalThis.chrome?.storage?.local?.get?.(model.STORAGE_KEY))?.[model.STORAGE_KEY];
      const list = Array.isArray(stored?.items) ? stored.items : (Array.isArray(stored) ? stored : []);
      return model.sortPresets(list.map(item => model.normalize(item)).filter(Boolean));
    } catch { return []; }
  }

  async function writeLocalSharedPresets(model, items) {
    try {
      const prev = (await globalThis.chrome?.storage?.local?.get?.(model.STORAGE_KEY))?.[model.STORAGE_KEY] || {};
      await globalThis.chrome?.storage?.local?.set?.({ [model.STORAGE_KEY]: { ...prev, items } });
    } catch { /* ignore */ }
  }

  function formatStatusMessage(result) {
    if (result.reason === 'cancelled') return { tone: 'neutral', text: `Detenido (${result.filled} de ${result.requested} horarios cargados).` };
    if (result.reason === 'empty-schedule') {
      return { tone: 'warn', text: 'Todas las horas generadas ya pasaron hoy. Cambia la fecha inicial o desmarca «Omitir horas ya pasadas».' };
    }
    const skipped = result.skippedPast
      ? ` (${result.skippedPast} ${result.skippedPast === 1 ? 'hora pasada omitida' : 'horas pasadas omitidas'})` : '';
    if (result.ok) return { tone: 'ok', text: `${result.filled} horarios cargados${skipped}. Revisa y pulsa «Listo».` };
    const parts = [`${result.filled} de ${result.requested} horarios cargados${skipped}`];
    if (result.cappedAt) parts.push(`Eloísa permitió máximo ${result.cappedAt} filas`);
    if (!result.observationOk) parts.push('revisa Observación');
    return { tone: 'warn', text: `${parts.join(' · ')}. Revisa antes de pulsar «Listo».` };
  }

  function presetTooltip(preset) {
    const parts = [preset.name, `${preset.days} ${preset.days === 1 ? 'día' : 'días'}`, preset.times.join(', ')];
    if (preset.observation) parts.push(preset.observation);
    return parts.join(' · ');
  }

  function createBar(paper, api) {
    const model = globalThis.HhrFreePlanPresetsModel;
    const presetsHost = el('div', { className: 'hhr-free-plan-presets', 'data-hhr-free-plan-presets': '' });
    const emptyHint = el('span', { className: 'hhr-free-plan-empty', textContent: 'Sin esquemas guardados' });
    const customToggle = el('button', {
      type: 'button', className: 'hhr-free-plan-btn hhr-free-plan-btn-quiet', 'data-hhr-free-plan-action': 'toggle-custom',
      'aria-expanded': 'false', textContent: 'Personalizar',
    });
    const stopBtn = el('button', {
      type: 'button', className: 'hhr-free-plan-btn hhr-free-plan-btn-quiet', 'data-hhr-free-plan-action': 'stop', textContent: 'Detener', hidden: true,
    });
    const row = el('div', { className: 'hhr-free-plan-row' },
      el('span', { className: 'hhr-free-plan-label', textContent: 'Esquemas' }), presetsHost, emptyHint, customToggle, stopBtn);

    const nameInput = el('input', {
      type: 'text', maxLength: model.LIMITS.name, placeholder: 'Ej. Control signos vitales (opcional)',
      className: 'hhr-free-plan-input', 'data-hhr-free-plan-input': 'name',
    });
    const daysInput = el('input', {
      type: 'number', min: '1', max: String(api.MAX_DAYS), value: String(DEFAULT_DAYS),
      className: 'hhr-free-plan-input', 'data-hhr-free-plan-input': 'days',
    });
    const timesInput = el('input', {
      type: 'text', value: '', placeholder: '08:00, 14:00, 20:00',
      className: 'hhr-free-plan-input', 'data-hhr-free-plan-input': 'times',
    });
    const obsInput = el('input', {
      type: 'text', maxLength: model.LIMITS.observation, value: '', placeholder: 'Observación opcional',
      className: 'hhr-free-plan-input', 'data-hhr-free-plan-input': 'observation',
    });
    const field = (caption, input, extra = '') => el('label', { className: extra ? `hhr-free-plan-field ${extra}` : 'hhr-free-plan-field' },
      el('span', { className: 'hhr-free-plan-field-label', textContent: caption }), input);
    const skipInput = el('input', { type: 'checkbox', checked: true, 'data-hhr-free-plan-input': 'skip-past' });
    const cancelEditBtn = el('button', {
      type: 'button', className: 'hhr-free-plan-link', 'data-hhr-free-plan-action': 'cancel-edit', textContent: 'Nuevo', hidden: true,
    });
    const saveBtn = el('button', {
      type: 'button', className: 'hhr-free-plan-btn hhr-free-plan-btn-quiet', 'data-hhr-free-plan-action': 'save-preset',
      textContent: 'Guardar compartido',
    });
    const applyBtn = el('button', {
      type: 'button', className: 'hhr-free-plan-btn hhr-free-plan-btn-primary', 'data-hhr-free-plan-action': 'apply', textContent: 'Aplicar',
    });
    const savedList = el('ul', { className: 'hhr-free-plan-saved-list', 'data-hhr-free-plan-saved-list': '', hidden: true });
    const syncText = el('span', { className: 'hhr-free-plan-sync-text' });
    const linkBtn = el('button', {
      type: 'button', className: 'hhr-free-plan-link', 'data-hhr-free-plan-action': 'link-hhr', hidden: true,
    });
    const syncBar = el('div', { className: 'hhr-free-plan-sync', 'data-state': 'local' },
      el('span', { className: 'hhr-free-plan-sync-dot', 'aria-hidden': 'true' }), syncText, linkBtn);
    const loginHost = el('div', { className: 'hhr-free-plan-login', hidden: true });

    const panel = el('div', { className: 'hhr-free-plan-panel', hidden: true },
      el('div', { className: 'hhr-free-plan-grid' },
        field('Nombre', nameInput, 'hhr-free-plan-field-name'),
        field('Días', daysInput, 'hhr-free-plan-field-days'),
        field('Horarios', timesInput, 'hhr-free-plan-field-times'),
        field('Observación', obsInput, 'hhr-free-plan-field-obs')),
      el('div', { className: 'hhr-free-plan-footer' },
        el('label', { className: 'hhr-free-plan-check' }, skipInput, el('span', { textContent: 'Omitir horas ya pasadas hoy' })),
        el('div', { className: 'hhr-free-plan-actions' }, cancelEditBtn, saveBtn, applyBtn)),
      savedList, syncBar, loginHost);

    const status = el('div', { className: 'hhr-free-plan-status', role: 'status', 'aria-live': 'polite', hidden: true });
    const section = el('section', { [api.BAR_ATTR]: '', className: 'hhr-free-plan-bar', 'aria-label': 'Esquemas de planificación libre' },
      row, panel, status);

    let activeRun = null, mutating = false, presets = [], editingId = null, confirmDeleteId = null;
    let syncState = { linked: false, expired: false, pending: 0, error: '' };
    const isBusy = () => Boolean(activeRun || mutating);
    const setStatus = (text, tone = 'neutral') => { status.textContent = text; status.dataset.tone = tone; status.hidden = !text; };
    const setBusy = busy => {
      for (const ctrl of [customToggle, saveBtn, applyBtn, cancelEditBtn, linkBtn, nameInput, daysInput, timesInput, obsInput, skipInput]) {
        ctrl.disabled = busy;
      }
      for (const btn of presetsHost.querySelectorAll('button')) btn.disabled = busy;
      for (const btn of savedList.querySelectorAll('button')) btn.disabled = busy;
      stopBtn.hidden = !busy;
    };

    const setEditing = preset => {
      editingId = preset?.id || null;
      if (preset) {
        nameInput.value = preset.name;
        daysInput.value = String(preset.days);
        timesInput.value = preset.times.join(', ');
        obsInput.value = preset.observation || '';
        skipInput.checked = preset.skipPast !== false;
      }
      saveBtn.textContent = editingId ? 'Actualizar esquema' : 'Guardar compartido';
      cancelEditBtn.hidden = !editingId;
      updateActionPreview();
    };

    const renderSyncBar = () => {
      const state = syncState.expired ? 'expired' : syncState.linked ? (syncState.pending ? 'pending' : 'synced') : 'local';
      syncBar.dataset.state = state;
      syncText.textContent = syncState.error || ({
        synced: 'Compartidos con todo el equipo HHR',
        pending: 'Sincronizando esquemas con HHR…',
        expired: 'Tu sesión HHR venció: reconecta para compartir',
        local: 'Guardados en este equipo',
      }[state]);
      linkBtn.hidden = Boolean(syncState.linked && !syncState.expired) || typeof globalThis.chrome?.runtime?.getURL !== 'function';
      linkBtn.textContent = syncState.expired ? 'Reconectar cuenta HHR' : 'Conectar cuenta HHR para compartir con todos';
    };

    const renderPresets = () => {
      const busy = isBusy();
      presetsHost.replaceChildren(...presets.map(preset => {
        const btn = el('button', {
          type: 'button', className: 'hhr-free-plan-btn hhr-free-plan-btn-quiet',
          'data-hhr-free-plan-action': 'shared-preset', 'data-hhr-free-plan-id': preset.id,
          textContent: preset.name, title: presetTooltip(preset), disabled: busy,
        });
        btn.addEventListener('click', () => {
          void runFill({ days: preset.days, times: preset.times, observation: preset.observation, skipPast: preset.skipPast });
        });
        return btn;
      }));
      emptyHint.hidden = presets.length > 0;
      savedList.hidden = presets.length === 0;
      savedList.replaceChildren(...presets.map(preset => {
        const confirming = confirmDeleteId === preset.id;
        const meta = `${preset.days} d · ${preset.times.join(', ')}`;
        const editBtn = el('button', {
          type: 'button', className: 'hhr-free-plan-link', 'data-hhr-free-plan-action': 'edit-preset',
          textContent: 'Editar', disabled: busy,
        });
        editBtn.addEventListener('click', () => { confirmDeleteId = null; setEditing(preset); nameInput.focus(); });
        const delBtn = el('button', {
          type: 'button', className: confirming ? 'hhr-free-plan-link hhr-free-plan-link-danger' : 'hhr-free-plan-link',
          'data-hhr-free-plan-action': confirming ? 'confirm-delete-preset' : 'delete-preset',
          textContent: confirming ? '¿Eliminar?' : 'Quitar', disabled: busy,
        });
        delBtn.addEventListener('click', () => {
          if (!confirming) { confirmDeleteId = preset.id; renderPresets(); return; }
          confirmDeleteId = null;
          void removePreset(preset.id);
        });
        return el('li', { className: 'hhr-free-plan-saved-item', 'data-hhr-free-plan-saved-id': preset.id },
          el('span', { className: 'hhr-free-plan-saved-name', textContent: preset.name, title: presetTooltip(preset) }),
          el('span', { className: 'hhr-free-plan-saved-meta', textContent: meta }),
          el('span', { className: 'hhr-free-plan-saved-tools' }, editBtn, delBtn));
      }));
    };

    const readFormDraft = () => {
      const parsed = api.parseTimesList(timesInput.value);
      const days = Math.max(1, Math.min(api.MAX_DAYS, Math.floor(Number(daysInput.value) || 0)));
      return {
        parsed, days, valid: Boolean(days && parsed.times.length && !parsed.invalid.length),
        name: nameInput.value.trim(), observation: obsInput.value.trim(), skipPast: skipInput.checked,
      };
    };

    const updateActionPreview = () => {
      const draft = readFormDraft();
      const busy = isBusy();
      if (!draft.valid) {
        applyBtn.textContent = 'Aplicar';
        applyBtn.disabled = busy || draft.parsed.invalid.length > 0;
        saveBtn.disabled = busy || draft.parsed.invalid.length > 0;
        if (draft.parsed.invalid.length) {
          setStatus(`Horario no reconocido: ${draft.parsed.invalid.join(', ')}. Usa HH:MM o 1:00 am.`, 'warn');
        }
        return;
      }
      const preview = api.buildSchedule({
        startDate: api.readStartDateFromDialog(paper), days: draft.days, times: draft.parsed.times, skipPast: draft.skipPast,
      });
      applyBtn.disabled = busy;
      saveBtn.disabled = busy;
      applyBtn.textContent = `Aplicar (${preview.slots.length})`;
      if (status.dataset.tone === 'warn' && status.textContent.startsWith('Horario no reconocido')) setStatus('');
    };

    const applyWorkerView = response => {
      if (!section.isConnected || !response) return;
      if (Array.isArray(response.items)) presets = model.sortPresets(response.items);
      syncState = {
        linked: Boolean(response.linked), expired: Boolean(response.expired),
        pending: Number(response.pending) || 0, error: response.error || '',
      };
      renderPresets();
      renderSyncBar();
    };

    const refreshPresets = async () => {
      const cached = await readLocalSharedPresets(model);
      if (section.isConnected && cached.length && !presets.length) { presets = cached; renderPresets(); }
      try {
        applyWorkerView(await sendPresetAction('freePlanList'));
      } catch {
        if (!section.isConnected) return;
        presets = cached;
        renderPresets();
        renderSyncBar();
      }
    };

    const saveCurrentPreset = async () => {
      if (isBusy()) return;
      const draft = readFormDraft();
      if (!draft.valid) {
        updateActionPreview();
        if (!draft.parsed.invalid.length) setStatus('Ingresa días (1–30) y al menos un horario (ej. 08:00, 14:00, 20:00).', 'warn');
        return;
      }
      const times = draft.parsed.times.map(t => t.hhmm);
      const payload = {
        id: editingId || undefined,
        name: model.deriveName({ name: draft.name, observation: draft.observation, days: draft.days, times }),
        days: draft.days, times, observation: draft.observation, skipPast: draft.skipPast,
      };
      mutating = true;
      renderPresets();
      updateActionPreview();
      setStatus('Guardando esquema…', 'neutral');
      try {
        const response = await sendPresetAction('freePlanSave', { item: payload });
        applyWorkerView(response);
        setEditing(null);
        setStatus(
          response.error || (response.linked ? 'Esquema compartido guardado para todos los usuarios.' : 'Esquema guardado en este equipo.'),
          response.error ? 'warn' : 'ok',
        );
      } catch (err) {
        if (err?.message !== 'no-runtime') {
          setStatus(err?.message || 'No se pudo guardar el esquema.', 'warn');
          return;
        }
        const normalized = model.normalize({ ...payload, id: payload.id || model.newId() });
        if (!normalized) { setStatus('Revisa días y horarios del esquema.', 'warn'); return; }
        presets = model.sortPresets(presets.filter(p => p.id !== normalized.id).concat(normalized));
        await writeLocalSharedPresets(model, presets);
        renderPresets();
        setEditing(null);
        setStatus('Esquema guardado en este equipo.', 'ok');
      } finally {
        mutating = false;
        if (section.isConnected) { renderPresets(); updateActionPreview(); }
      }
    };

    const removePreset = async id => {
      if (isBusy()) return;
      if (editingId === id) setEditing(null);
      mutating = true;
      renderPresets();
      updateActionPreview();
      try {
        applyWorkerView(await sendPresetAction('freePlanRemove', { id }));
        setStatus('Esquema eliminado.', 'neutral');
      } catch (err) {
        if (err?.message !== 'no-runtime') {
          setStatus(err?.message || 'No se pudo eliminar el esquema.', 'warn');
          return;
        }
        presets = presets.filter(p => p.id !== id);
        await writeLocalSharedPresets(model, presets);
        renderPresets();
        setStatus('Esquema eliminado.', 'neutral');
      } finally {
        mutating = false;
        if (section.isConnected) { renderPresets(); updateActionPreview(); }
      }
    };

    const runFill = async config => {
      if (isBusy()) return;
      const controller = { aborted: false };
      activeRun = controller; setBusy(true); setStatus('Preparando filas…', 'neutral');
      try {
        const result = await api.fillFreePlanDialog(paper, {
          ...config, signal: controller,
          onProgress: ({ phase, current, total }) => {
            if (!controller.aborted) setStatus(`${phase === 'rows' ? 'Agregando filas' : 'Completando horarios'} (${current}/${total})…`, 'neutral');
          },
        });
        const summary = formatStatusMessage(result); setStatus(summary.text, summary.tone);
      } catch (error) {
        setStatus(`No se pudo completar automáticamente (${error?.message || 'error inesperado'}).`, 'warn');
      } finally { activeRun = null; setBusy(false); updateActionPreview(); }
    };

    const closeLogin = () => { loginHost.hidden = true; loginHost.replaceChildren(); };
    const onFrameMessage = event => {
      if (!section.isConnected) { globalThis.removeEventListener?.('message', onFrameMessage); return; }
      const extOrigin = typeof globalThis.chrome?.runtime?.getURL === 'function'
        ? new URL(globalThis.chrome.runtime.getURL('')).origin : '';
      const frameWin = loginHost.querySelector('iframe')?.contentWindow;
      if (!extOrigin || event.origin !== extOrigin || !frameWin || event.source !== frameWin) return;
      if (event.data?.hhrTemplates === 'signed-in') { closeLogin(); void refreshPresets(); }
      if (event.data?.hhrTemplates === 'cancel') closeLogin();
    };
    globalThis.addEventListener?.('message', onFrameMessage);

    linkBtn.addEventListener('click', () => {
      if (!loginHost.hidden) { closeLogin(); return; }
      const frame = el('iframe', {
        className: 'hhr-free-plan-login-frame', title: 'Conectar cuenta HHR',
        src: globalThis.chrome.runtime.getURL(LOGIN_PAGE),
      });
      loginHost.replaceChildren(frame);
      loginHost.hidden = false;
    });
    customToggle.addEventListener('click', () => {
      const opening = panel.hidden;
      panel.hidden = !opening;
      customToggle.setAttribute('aria-expanded', String(opening));
      if (!opening) { confirmDeleteId = null; closeLogin(); }
      else updateActionPreview();
    });
    cancelEditBtn.addEventListener('click', () => {
      setEditing(null);
      nameInput.value = ''; daysInput.value = String(DEFAULT_DAYS); timesInput.value = ''; obsInput.value = ''; skipInput.checked = true;
      updateActionPreview();
    });
    stopBtn.addEventListener('click', () => { if (activeRun) activeRun.aborted = true; });
    saveBtn.addEventListener('click', () => { void saveCurrentPreset(); });
    applyBtn.addEventListener('click', () => {
      const draft = readFormDraft();
      if (!draft.valid) {
        updateActionPreview();
        if (!draft.parsed.invalid.length) setStatus('Ingresa días (1–30) y al menos un horario (ej. 08:00, 14:00, 20:00).', 'warn');
        return;
      }
      void runFill({ days: draft.days, times: draft.parsed.times, observation: draft.observation, skipPast: draft.skipPast });
    });
    for (const input of [nameInput, daysInput, timesInput, obsInput, skipInput]) {
      input.addEventListener('input', updateActionPreview);
      input.addEventListener('change', updateActionPreview);
    }
    section.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });

    renderSyncBar();
    updateActionPreview();
    void refreshPresets();

    return {
      element: section,
      runFill,
      abort: () => {
        if (activeRun) activeRun.aborted = true;
        globalThis.removeEventListener?.('message', onFrameMessage);
      },
    };
  }

  globalThis.HhrFichaFreePlanBar = Object.freeze({ createBar, formatStatusMessage });
})();
