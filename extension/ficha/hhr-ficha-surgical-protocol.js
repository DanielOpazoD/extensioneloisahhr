/* Read-only operative protocols strip inside Evolución clínica (Otros + annotation rail). */
(() => {
  'use strict';

  const onEpisode = id => !globalThis.HhrEloisaMap || String(globalThis.HhrEloisaMap.episodeOf(location)) === id;

  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const button = (label, onClick, { title = label, ghost = false, accent = false } = {}) => {
    const cls = ['hhr-surgical-btn'];
    if (ghost) cls.push('hhr-surgical-btn-ghost');
    if (accent) cls.push('hhr-surgical-btn-accent');
    const btn = el('button', label, cls.join(' '));
    btn.type = 'button';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', onClick);
    return btn;
  };

  const shortDate = (dateDisplay, isCurrent) => {
    const m = String(dateDisplay || '').match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!m) return dateDisplay || 'Sin fecha';
    return isCurrent ? `${m[1]}-${m[2]}` : `${m[1]}-${m[2]}-${m[3].slice(2)}`;
  };

  const base64ToPdfBlob = base64 => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: 'application/pdf' });
  };

  const copyToClipboard = async text => {
    if (typeof globalThis.HhrSharedUtils?.copyText === 'function') {
      return Boolean(await globalThis.HhrSharedUtils.copyText(text));
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  };

  const defaultSend = message => {
    const sendMessage = globalThis.chrome?.runtime?.sendMessage;
    if (typeof sendMessage !== 'function') return Promise.resolve(null);
    return sendMessage(message);
  };

  function create(options = {}) {
    const send = options.send || defaultSend;
    const hasRuntime = typeof (options.send || globalThis.chrome?.runtime?.sendMessage) === 'function';
    const extensionOrigin = () => {
      try {
        const raw = globalThis.chrome?.runtime?.getURL?.('') || '';
        if (!raw) return '';
        const parsed = new URL(raw);
        return parsed.origin && parsed.origin !== 'null' ? parsed.origin : `${parsed.protocol}//${parsed.host}`;
      } catch {
        return '';
      }
    };

    let episode = null;
    let summarySurface = null;
    const surfaces = new Set();
    const countListeners = new Set();
    let modal = null;
    let modalReturnFocus = null;
    let activeBlobUrl = '';
    let activeFlowId = '';
    let generation = 0;
    let state = { status: 'idle', connected: false, expired: false, partial: false, surgeries: [], error: '' };
    const MAX_CACHED_PROTOCOLS = 1;
    const protocolCache = new Map();
    const inFlightProtocols = new Map();
    let lastFocusCheckAt = 0;
    let listenersBound = false;

    const notifyCount = () => {
      const count = state.connected ? state.surgeries.filter(item => item.isCurrentEpisode).length : 0;
      for (const listener of countListeners) {
        try { listener(count); } catch { /* isolate listener */ }
      }
    };

    const bindListeners = () => {
      if (listenersBound) return;
      listenersBound = true;
      window.addEventListener('message', onWindowMessage);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onFocus);
    };

    const unbindListeners = () => {
      if (!listenersBound) return;
      listenersBound = false;
      window.removeEventListener('message', onWindowMessage);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };

    const closeModal = () => {
      activeFlowId = '';
      if (activeBlobUrl) {
        try { URL.revokeObjectURL(activeBlobUrl); } catch { /* ignore */ }
        activeBlobUrl = '';
      }
      if (modal) {
        try { if (modal.open) modal.close(); } catch { /* ignore */ }
        modal.remove();
        modal = null;
      }
      const resume = modalReturnFocus;
      modalReturnFocus = null;
      resume?.();
    };

    const onWindowMessage = event => {
      if (!activeFlowId || !modal) return;
      const expectedOrigin = extensionOrigin();
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      const data = event.data;
      if (!data || data.type !== 'HHR_PABELLON_LOGIN_STATE' || data.flowId !== activeFlowId) return;
      if (data.state === 'resize' && Number.isFinite(data.height)) {
        const frame = modal.querySelector('.hhr-surgical-login-frame');
        if (frame) frame.style.height = `${Math.max(240, Math.min(520, Math.ceil(data.height) + 8))}px`;
      } else if (data.state === 'authenticated') {
        closeModal();
        void loadList(true);
      } else if (data.state === 'cancelled') {
        closeModal();
      }
    };

    const isSurfaceActive = surface => Boolean(
      surface?.box?.isConnected && (!surface.collapsible || surface.disclosure?.open)
    );
    const hasActiveSurface = () => [...surfaces].some(isSurfaceActive);

    const onFocus = () => {
      if (document.hidden || !episode || !hasActiveSurface() || !onEpisode(episode)) return;
      if (state.connected || state.status === 'loading') return;
      const now = Date.now();
      if (now - lastFocusCheckAt < 8_000) return;
      lastFocusCheckAt = now;
      void loadList(false);
    };

    const clear = () => {
      generation += 1;
      modalReturnFocus = null;
      closeModal();
      unbindListeners();
      for (const surface of surfaces) surface.box.remove();
      surfaces.clear();
      summarySurface = null;
      episode = null;
      protocolCache.clear();
      inFlightProtocols.clear();
      state = { status: 'idle', connected: false, expired: false, partial: false, surgeries: [], error: '' };
      notifyCount();
    };

    const requestType = () => globalThis.HhrRayenMessageContract?.types?.SURGICAL_PROTOCOL_REQUEST;

    const resetDisconnected = ({ expired = false, error = '' } = {}) => {
      closeModal();
      protocolCache.clear();
      inFlightProtocols.clear();
      state = { status: 'ready', connected: false, expired: Boolean(expired), partial: false, surgeries: [], error };
      notifyCount();
      paint();
    };

    const loadList = async (refreshList = false) => {
      if (!episode || !surfaces.size || !hasRuntime) return;
      const type = requestType();
      if (!type) return;
      if (refreshList) {
        protocolCache.clear();
        inFlightProtocols.clear();
      }
      const ticket = ++generation;
      const currentEnc = episode;
      state = { ...state, status: 'loading', error: '' };
      paint();
      let response;
      try {
        response = await send({ type, encId: currentEnc, action: 'list', refresh: refreshList });
      } catch {
        response = null;
      }
      if (ticket !== generation || !surfaces.size || episode !== currentEnc || !onEpisode(currentEnc)) return;
      if (!response) {
        resetDisconnected();
        return;
      }
      if (response.connected === false) {
        resetDisconnected({ expired: response.expired === true });
        return;
      }
      if (!response.ok) {
        const nextConnected = typeof response.connected === 'boolean' ? response.connected : state.connected;
        if (!nextConnected) {
          protocolCache.clear();
          inFlightProtocols.clear();
        }
        state = {
          status: 'ready',
          connected: nextConnected,
          expired: false,
          partial: false,
          surgeries: nextConnected ? state.surgeries : [],
          error: response.error || 'No se pudieron consultar los protocolos operatorios.',
        };
        notifyCount();
        paint();
        return;
      }
      state = {
        status: 'ready',
        connected: true,
        expired: false,
        partial: response.partial === true,
        surgeries: Array.isArray(response.surgeries) ? response.surgeries : [],
        diag: response.diag || null,
        error: '',
      };
      notifyCount();
      paint();
    };

    const guardModalEscape = d => {
      d.addEventListener('cancel', event => {
        event.preventDefault();
        event.stopPropagation();
        closeModal();
      });
      d.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        closeModal();
      });
    };

    const openConnectDialog = async surface => {
      if (!episode || !surface?.box?.isConnected || !onEpisode(episode)) return;
      const type = requestType();
      if (!type) return;
      const ticket = generation;
      let response;
      try {
        response = await send({ type, encId: episode, action: 'begin-login' });
      } catch {
        response = null;
      }
      if (ticket !== generation || !surface.box.isConnected) return;
      if (!response?.ok || !response.url || !response.flowId) {
        state = { ...state, error: response?.error || 'No se pudo abrir el acceso a Pabellón.' };
        paint();
        return;
      }
      closeModal();
      modalReturnFocus = surface.onReturnFocus || null;
      activeFlowId = response.flowId;
      const d = el('dialog', '', 'hhr-surgical-dialog');
      d.setAttribute('aria-label', 'Conectar Gestión Quirúrgica');
      const frame = el('iframe', '', 'hhr-surgical-login-frame');
      frame.src = response.url;
      frame.title = 'Acceso a Gestión Quirúrgica';
      d.append(frame);
      guardModalEscape(d);
      document.body.append(d);
      modal = d;
      d.showModal();
    };

    const disconnect = async () => {
      const type = requestType();
      if (!type || !episode) return;
      const currentEnc = episode;
      const ticket = ++generation;
      let res;
      try { res = await send({ type, encId: currentEnc, action: 'disconnect' }); } catch { res = null; }
      if (ticket !== generation || !surfaces.size || episode !== currentEnc) return;
      if (!res || res.ok === false) {
        state = { ...state, error: res?.error || 'No se pudo desconectar Gestión Quirúrgica.' };
        paint();
        return;
      }
      resetDisconnected();
    };

    const cacheProtocol = (key, response) => {
      if (protocolCache.has(key)) protocolCache.delete(key);
      while (protocolCache.size >= MAX_CACHED_PROTOCOLS) {
        const oldest = protocolCache.keys().next().value;
        if (oldest === undefined) break;
        protocolCache.delete(oldest);
      }
      protocolCache.set(key, response);
    };

    const fetchProtocol = async (surgery, encId, ticket) => {
      const key = `${encId}:${surgery.opreId}`;
      if (protocolCache.has(key)) return protocolCache.get(key);
      const flightKey = `${ticket}:${key}`;
      if (inFlightProtocols.has(flightKey)) return inFlightProtocols.get(flightKey);
      const type = requestType();
      const pending = (async () => {
        try {
          const response = await send({ type, encId, action: 'read', opreId: surgery.opreId });
          if (response?.ok && ticket === generation && episode === encId && state.connected && onEpisode(encId)) {
            cacheProtocol(key, response);
          }
          return response;
        } finally {
          if (inFlightProtocols.get(flightKey) === pending) inFlightProtocols.delete(flightKey);
        }
      })();
      inFlightProtocols.set(flightKey, pending);
      return pending;
    };

    const addField = (grid, label, value) => {
      if (!value) return;
      const wrap = el('div', '', 'hhr-surgical-field');
      wrap.append(el('div', label, 'hhr-surgical-field-label'), el('div', value, 'hhr-surgical-field-value'));
      grid.append(wrap);
    };

    const buildStructuredPanel = (surgery, parsed) => {
      const panel = el('div', '', 'hhr-surgical-structured');
      const grid = el('div', '', 'hhr-surgical-grid');
      const eq = parsed?.equipo || {};
      const horario = [parsed?.fecha || surgery.dateDisplay,
        [parsed?.horaInicio || surgery.startTime, parsed?.horaTermino || surgery.endTime].filter(Boolean).join('–'),
        parsed?.duracion ? `(${parsed.duracion})` : '',
        parsed?.pabellon || surgery.theater].filter(Boolean).join(' · ');
      addField(grid, 'Fecha / Pabellón', horario);
      addField(grid, 'Intervenciones', parsed?.intervenciones?.replace(/\n+/g, '; ') || surgery.intervention);
      addField(grid, 'Dx preoperatorio', parsed?.diagnosticoPreop);
      addField(grid, 'Dx postoperatorio', parsed?.diagnosticoPostop || surgery.postDiagnosis);
      const team = [
        (eq.cirujano1 || surgery.surgeon) ? `1° Cirujano: ${eq.cirujano1 || surgery.surgeon}` : '',
        eq.cirujano2 ? `2° Cirujano: ${eq.cirujano2}` : '',
        eq.ayudante1 ? `1° Ayudante: ${eq.ayudante1}` : '',
        eq.anestesista ? `Anestesista: ${eq.anestesista}` : '',
      ].filter(Boolean).join(' · ');
      addField(grid, 'Equipo médico', team);
      const details = [
        parsed?.anestesia ? `Anestesia: ${parsed.anestesia}` : '',
        parsed?.tipoHerida ? `Herida: ${parsed.tipoHerida}` : '',
        parsed?.riesgoOperatorio ? `Riesgo: ${parsed.riesgoOperatorio}` : '',
        parsed?.biopsia ? `Biopsia: ${parsed.biopsia}` : '',
        parsed?.destino ? `Destino: ${parsed.destino}` : '',
      ].filter(Boolean).join(' | ');
      addField(grid, 'Datos operación', details);
      panel.append(grid);
      if (parsed?.detalleOperatorio) {
        const block = el('div', '', 'hhr-surgical-narrative');
        block.append(el('div', 'Detalle operatorio', 'hhr-surgical-field-label'), el('div', parsed.detalleOperatorio));
        panel.append(block);
      }
      if (parsed?.indicaciones) {
        const block = el('div', '', 'hhr-surgical-narrative');
        block.append(el('div', 'Indicaciones postoperatorias', 'hhr-surgical-field-label'), el('div', parsed.indicaciones));
        panel.append(block);
      }
      return panel;
    };

    const openProtocolModal = async (surgery, triggerBtn, surface) => {
      const currentEnc = episode;
      if (!currentEnc || !onEpisode(currentEnc) || !surgery.opreId) return;
      const ticket = generation;
      if (triggerBtn) triggerBtn.disabled = true;
      const originalLabel = triggerBtn?.textContent || '';
      if (triggerBtn) triggerBtn.textContent = 'Cargando…';
      let result;
      try { result = await fetchProtocol(surgery, currentEnc, ticket); } catch { result = null; }
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalLabel;
      }
      if (ticket !== generation || !surface?.box?.isConnected || episode !== currentEnc || !onEpisode(currentEnc)) return;
      if (result?.connected === false) {
        resetDisconnected({ expired: Boolean(result.expired) });
        return;
      }
      if (!result?.ok || !result.pdfBase64) {
        state = { ...state, error: result?.error || 'No se pudo cargar el protocolo operatorio.' };
        paint();
        return;
      }
      closeModal();
      modalReturnFocus = surface.onReturnFocus || null;
      const blob = base64ToPdfBlob(result.pdfBase64);
      activeBlobUrl = URL.createObjectURL(blob);

      const d = el('dialog', '', 'hhr-surgical-dialog hhr-surgical-viewer');
      const wrap = el('div', '', 'hhr-surgical-viewer-body');
      const head = el('div', '', 'hhr-surgical-dialog-head');
      const titleText = ['Protocolo operatorio', result.parsed?.fecha || surgery.dateDisplay].filter(Boolean).join(' · ');
      head.append(el('strong', titleText, 'hhr-surgical-dialog-title'));

      const status = el('span', '', 'hhr-surgical-caption');
      status.setAttribute('role', 'status');
      if (result.summaryText && typeof surface.draftAction === 'function') {
        const insert = surface.draftAction(
          () => Boolean(modal === d && d.isConnected && d.open && episode === currentEnc && onEpisode(currentEnc)),
          () => result.summaryText || '',
          status,
          'Insertar protocolo operatorio en evolución'
        );
        if (insert) head.append(status, insert.control);
      }

      const copyBtn = button('Copiar resumen', async () => {
        const ok = await copyToClipboard(result.summaryText || '');
        if (!ok) return;
        copyBtn.textContent = 'Copiado ✓';
        setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = 'Copiar resumen'; }, 1800);
      });
      const printBtn = button('Imprimir', () => {
        const frame = d.querySelector('.hhr-surgical-pdf');
        try {
          if (frame?.contentWindow) { frame.contentWindow.focus(); frame.contentWindow.print(); return; }
        } catch { /* fallback below */ }
        window.open(activeBlobUrl, '_blank', 'noopener');
      });
      const downloadBtn = button('Descargar PDF', () => {
        const link = document.createElement('a');
        const dateTag = (result.parsed?.fecha || surgery.dateIso || 'protocolo').replace(/[^0-9A-Za-z_-]/g, '-');
        link.href = activeBlobUrl;
        link.download = `Protocolo_Operatorio_${dateTag}_${surgery.opreId}.pdf`;
        link.click();
      });
      const closeBtn = button('Cerrar', () => closeModal(), { ghost: true });
      head.append(copyBtn, printBtn, downloadBtn, closeBtn);
      wrap.append(head);

      wrap.append(buildStructuredPanel(surgery, result.parsed));

      const frame = el('iframe', '', 'hhr-surgical-pdf');
      frame.src = activeBlobUrl;
      frame.title = titleText;
      wrap.append(frame);
      d.append(wrap);
      guardModalEscape(d);
      document.body.append(d);
      modal = d;
      d.showModal();
    };

    const copySummary = async (surgery, btn, surface) => {
      const currentEnc = episode;
      if (!currentEnc || !onEpisode(currentEnc) || !surgery.opreId) return;
      const ticket = generation;
      const restLabel = surface?.compact ? 'Copiar' : 'Copiar resumen';
      btn.disabled = true;
      btn.textContent = '…';
      let result;
      try { result = await fetchProtocol(surgery, currentEnc, ticket); } catch { result = null; }
      if (ticket !== generation || !btn.isConnected || episode !== currentEnc || !onEpisode(currentEnc)) return;
      btn.disabled = false;
      if (result?.connected === false) {
        btn.textContent = restLabel;
        resetDisconnected({ expired: Boolean(result.expired) });
        return;
      }
      if (!result?.ok || !result.summaryText) {
        btn.textContent = restLabel;
        state = { ...state, error: result?.error || 'No se pudo obtener el resumen del protocolo.' };
        paint();
        return;
      }
      const copied = await copyToClipboard(result.summaryText);
      btn.textContent = copied ? 'Copiado ✓' : restLabel;
      if (copied) {
        surface?.onReturnFocus?.();
        setTimeout(() => { if (btn.isConnected) btn.textContent = restLabel; }, 1800);
      }
    };

    const insertSummary = async (surgery, btn, surface) => {
      const currentEnc = episode;
      if (!currentEnc || !onEpisode(currentEnc) || !surgery.opreId || typeof surface.insertDraft !== 'function') return;
      if (btn._undo) {
        const revert = btn._undo;
        btn._undo = null;
        btn._cleanup?.();
        btn._cleanup = null;
        const err = revert();
        btn.textContent = 'Insertar';
        btn.title = btn.ariaLabel = 'Insertar protocolo operatorio en evolución';
        if (err) {
          state = { ...state, error: err };
          paint();
        }
        return;
      }
      const ticket = generation;
      const prepared = surface.insertDraft();
      if (!prepared) return;
      btn.disabled = true;
      btn.textContent = '…';
      let result;
      try { result = await fetchProtocol(surgery, currentEnc, ticket); } catch { result = null; }
      if (ticket !== generation || !btn.isConnected || episode !== currentEnc || !onEpisode(currentEnc)) return;
      btn.disabled = false;
      if (result?.connected === false) {
        btn.textContent = 'Insertar';
        resetDisconnected({ expired: Boolean(result.expired) });
        return;
      }
      if (!result?.ok || !result.summaryText) {
        btn.textContent = 'Insertar';
        state = { ...state, error: result?.error || 'No se pudo obtener el resumen del protocolo.' };
        paint();
        return;
      }
      const applied = prepared.apply(result.summaryText, () => {
        if (!btn.isConnected) return;
        btn._undo = null;
        btn._cleanup = null;
        btn.textContent = 'Insertar';
        btn.title = btn.ariaLabel = 'Insertar protocolo operatorio en evolución';
      });
      if (applied?.error) {
        btn.textContent = 'Insertar';
        state = { ...state, error: applied.error };
        paint();
        return;
      }
      btn._undo = applied?.undo || null;
      btn._cleanup = applied?.cleanup || null;
      btn.textContent = 'Deshacer';
      btn.title = btn.ariaLabel = 'Deshacer inserción';
    };

    const renderRow = (surgery, surface) => {
      const row = el('div', '', 'hhr-surgical-row');
      const dateNode = el('time', shortDate(surgery.dateDisplay, surgery.isCurrentEpisode), 'hhr-surgical-date');
      if (surgery.dateDisplay) dateNode.title = surgery.dateDisplay;
      const parts = [surgery.intervention, surgery.postDiagnosis, surgery.surgeon].filter(Boolean);
      const summaryText = parts.join(' · ') || 'Intervención registrada';
      const summary = el('span', summaryText, 'hhr-surgical-summary');
      summary.title = [surgery.dateDisplay, summaryText, surgery.theater].filter(Boolean).join(' · ');
      row.append(dateNode, summary);

      if (surgery.opreId) {
        const actions = el('span', '', 'hhr-surgical-actions');
        const viewLabel = surface.compact ? 'Ver' : 'Ver protocolo';
        const viewBtn = button(viewLabel, () => void openProtocolModal(surgery, viewBtn, surface), {
          title: `Abrir protocolo operatorio (${surgery.dateDisplay || 'cirugía'})`,
          ghost: surface.compact,
        });
        actions.append(viewBtn);
        if (typeof surface.insertDraft === 'function') {
          const insertBtn = button('Insertar', () => void insertSummary(surgery, insertBtn, surface), {
            title: 'Insertar protocolo operatorio en evolución',
            accent: true,
          });
          actions.append(insertBtn);
        }
        const copyLabel = surface.compact ? 'Copiar' : 'Copiar resumen';
        const copyBtn = button(copyLabel, () => void copySummary(surgery, copyBtn, surface), {
          title: 'Copiar resumen estructurado para Evolución o Epicrisis',
          ghost: true,
        });
        actions.append(copyBtn);
        row.append(actions);
      } else {
        row.append(el('span', 'Protocolo pendiente', 'hhr-surgical-pending'));
      }
      return row;
    };

    const buildBodyNodes = surface => {
      const { compact, collapsible } = surface;
      const nodes = [];
      const head = el('div', '', collapsible ? 'hhr-surgical-bar' : 'hhr-surgical-head');
      if (!collapsible) {
        const title = el('strong', 'Protocolo operatorio', 'hhr-surgical-title');
        if (state.connected && state.surgeries.length) {
          title.append(el('span', String(state.surgeries.length), 'hhr-surgical-count'));
        }
        head.append(title);
      }

      if (state.status === 'loading') {
        head.append(el('span', 'Consultando…', 'hhr-surgical-caption'));
      } else if (!state.connected) {
        if (state.expired) head.append(el('span', 'Sesión expirada', 'hhr-surgical-caption'));
        head.append(button('Conectar Pabellón', () => void openConnectDialog(surface), {
          title: 'Conectar con Gestión Quirúrgica por 12 horas',
          ghost: compact,
        }));
      } else {
        if (!state.surgeries.length && !state.error) {
          const empty = el('span', compact ? 'Sin cirugías' : 'Sin cirugías registradas', 'hhr-surgical-caption');
          if (state.diag) {
            const statuses = Array.isArray(state.diag.statuses) ? state.diag.statuses.join(',') : '';
            empty.title = `Pabellón fac:${state.diag.facId} · ${state.diag.source || '-'} · ${state.diag.tier} · HTTP ${statuses} · raw:${state.diag.raw ?? 0}`;
          }
          head.append(empty);
        }
        head.append(button('Actualizar', () => void loadList(true), {
          title: 'Actualizar protocolos operatorios',
          ghost: true,
        }));
        if (!compact) {
          head.append(button('Salir', () => void disconnect(), {
            title: 'Desconectar sesión temporal de Gestión Quirúrgica',
            ghost: true,
          }));
        }
      }
      nodes.push(head);

      if (state.error) {
        nodes.push(el('div', state.error, 'hhr-surgical-error'));
      } else if (state.connected && state.partial) {
        nodes.push(el('div', 'No se pudieron verificar etapas activas en pabellón/recuperación; la lista puede estar incompleta.', 'hhr-surgical-error'));
      }

      if (state.connected && state.surgeries.length) {
        const current = state.surgeries.filter(item => item.isCurrentEpisode);
        const prior = state.surgeries.filter(item => !item.isCurrentEpisode);
        if (current.length) {
          const list = el('div', '', 'hhr-surgical-list');
          for (const item of current) list.append(renderRow(item, surface));
          nodes.push(list);
        }
        if (prior.length) {
          const details = el('details', '', 'hhr-surgical-history');
          // When there are no current-episode surgeries, expand a small prior list automatically.
          if (!current.length && prior.length <= 3 && !compact) details.open = true;
          details.append(el('summary', `Historial quirúrgico previo (${prior.length})`));
          const list = el('div', '', 'hhr-surgical-list');
          for (const item of prior) list.append(renderRow(item, surface));
          details.append(list);
          nodes.push(details);
        }
      }
      return nodes;
    };

    const paintSurface = surface => {
      const { box, collapsible, disclosure, trigger, body } = surface;
      if (!box) return;
      if (collapsible && disclosure && trigger && body) {
        const label = el('span', 'Protocolo operatorio', 'hhr-surgical-trigger-label');
        const triggerNodes = [label];
        if (state.connected && state.surgeries.length) {
          triggerNodes.push(el('span', String(state.surgeries.length), 'hhr-surgical-count'));
        }
        trigger.replaceChildren(...triggerNodes);
        box.toggleAttribute('data-open', disclosure.open);
        if (!disclosure.open) {
          body.replaceChildren();
          return;
        }
        body.replaceChildren(...buildBodyNodes(surface));
        return;
      }
      box.replaceChildren(...buildBodyNodes(surface));
    };

    const paint = () => {
      for (const surface of [...surfaces]) {
        if (surface.box.isConnected) surface.wasConnected = true;
        else if (surface.wasConnected && !surface.keepAlive) {
          surfaces.delete(surface);
          continue;
        }
        paintSurface(surface);
      }
    };

    const mountHost = (target, box) => {
      if (target.classList?.contains('hhr-evo-other-slot')) {
        if (box.parentElement !== target) target.replaceChildren(box);
      } else if (box.parentElement !== target) {
        target.append(box);
      }
    };

    const ensureLoaded = () => {
      if (!hasRuntime || !episode || !hasActiveSurface() || !onEpisode(episode)) return;
      if (state.status !== 'loading' && (state.status === 'idle' || state.error)) void loadList(false);
    };

    const refresh = (encId, main, host) => {
      if (!hasRuntime) return;
      const target = encId && (host || (main && globalThis.HhrEloisaMap?.evolutionCardOf?.(main)));
      if (!target) { if (summarySurface) clear(); return; }
      const id = String(encId);
      if (episode !== id) {
        clear();
        episode = id;
        const box = el('section', '', 'hhr-surgical-protocols');
        box.setAttribute('aria-label', 'Protocolo operatorio');
        summarySurface = { box, compact: false, keepAlive: true };
        surfaces.add(summarySurface);
        mountHost(target, box);
        bindListeners();
        if (box.isConnected) void loadList(false);
        else paintSurface(summarySurface);
      } else if (summarySurface) {
        mountHost(target, summarySurface.box);
        if (summarySurface.box.isConnected && (state.status === 'idle' || state.error)) void loadList(false);
      } else {
        const box = el('section', '', 'hhr-surgical-protocols');
        box.setAttribute('aria-label', 'Protocolo operatorio');
        summarySurface = { box, compact: false, keepAlive: true };
        surfaces.add(summarySurface);
        mountHost(target, box);
        if (box.isConnected && (state.status === 'idle' || state.error)) void loadList(false);
        else paintSurface(summarySurface);
      }
    };

    const mountInline = ({
      encId, container, compact = true, collapsible = false, insertDraft, draftAction, onReturnFocus,
    } = {}) => {
      if (!hasRuntime || !encId || !container) return null;
      const id = String(encId);
      const cls = ['hhr-surgical-protocols'];
      if (compact) cls.push('hhr-surgical-inline');
      if (collapsible) cls.push('hhr-surgical-collapsible');
      const box = el('div', '', cls.join(' '));
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', 'Protocolo operatorio');
      const surface = { box, compact, collapsible, keepAlive: false, insertDraft, draftAction, onReturnFocus };
      if (collapsible) {
        const disclosure = el('details', '', 'hhr-surgical-disclosure');
        const trigger = el('summary', '', 'hhr-surgical-trigger');
        const body = el('div', '', 'hhr-surgical-body');
        disclosure.append(trigger, body);
        box.append(disclosure);
        surface.disclosure = disclosure;
        surface.trigger = trigger;
        surface.body = body;
        disclosure.addEventListener('toggle', () => {
          const open = disclosure.open;
          box.toggleAttribute('data-open', open);
          if (!open) {
            body.replaceChildren();
            return;
          }
          if (!episode || !box.isConnected || !onEpisode(episode)) return;
          if (state.status !== 'loading' && (state.status === 'idle' || state.error)) void loadList(false);
          else paintSurface(surface);
        });
      }
      if (episode !== id) {
        clear();
        episode = id;
      }
      surfaces.add(surface);
      container.append(box);
      bindListeners();
      if (!collapsible && (state.status === 'idle' || state.error)) void loadList(false);
      else paintSurface(surface);
      return {
        panel: box,
        unmount() {
          surfaces.delete(surface);
          box.remove();
          if (!surfaces.size) unbindListeners();
        },
      };
    };

    const onCurrentCount = listener => {
      if (typeof listener !== 'function') return () => {};
      countListeners.add(listener);
      listener(state.connected ? state.surgeries.filter(item => item.isCurrentEpisode).length : 0);
      return () => countListeners.delete(listener);
    };

    return { refresh, mountInline, ensureLoaded, onCurrentCount, clear };
  }

  globalThis.HhrFichaSurgicalProtocol = Object.freeze({ create });
})();
