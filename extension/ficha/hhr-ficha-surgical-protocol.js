/* Read-only operative protocols strip inside Ficha Clinica (Option A, compact). */
(() => {
  'use strict';

  const onEpisode = id => !globalThis.HhrEloisaMap || String(globalThis.HhrEloisaMap.episodeOf(location)) === id;

  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const button = (label, onClick, { title = label, ghost = false } = {}) => {
    const btn = el('button', label, ghost ? 'hhr-surgical-btn hhr-surgical-btn-ghost' : 'hhr-surgical-btn');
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
    let box = null;
    let modal = null;
    let activeBlobUrl = '';
    let activeFlowId = '';
    let generation = 0;
    let state = { status: 'idle', connected: false, expired: false, surgeries: [], error: '' };
    const MAX_CACHED_PROTOCOLS = 3;
    const protocolCache = new Map();
    const inFlightProtocols = new Map();
    let lastFocusCheckAt = 0;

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

    const onFocus = () => {
      if (document.hidden || !episode || !box?.isConnected || !onEpisode(episode)) return;
      if (state.connected || state.status === 'loading') return;
      const now = Date.now();
      if (now - lastFocusCheckAt < 8_000) return;
      lastFocusCheckAt = now;
      void loadList(false);
    };

    const clear = () => {
      generation += 1;
      closeModal();
      window.removeEventListener('message', onWindowMessage);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      if (box) { box.remove(); box = null; }
      episode = null;
      protocolCache.clear();
      inFlightProtocols.clear();
      state = { status: 'idle', connected: false, expired: false, partial: false, surgeries: [], error: '' };
    };

    const requestType = () => globalThis.HhrRayenMessageContract?.types?.SURGICAL_PROTOCOL_REQUEST;

    const loadList = async (refreshList = false) => {
      if (!episode || !box || !hasRuntime) return;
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
      if (ticket !== generation || !box || episode !== currentEnc || !onEpisode(currentEnc)) return;
      if (!response) {
        protocolCache.clear();
        inFlightProtocols.clear();
        state = { status: 'ready', connected: false, expired: false, partial: false, surgeries: [], error: '' };
        paint();
        return;
      }
      if (response.connected === false) {
        protocolCache.clear();
        inFlightProtocols.clear();
        state = {
          status: 'ready',
          connected: false,
          expired: response.expired === true,
          partial: false,
          surgeries: [],
          error: '',
        };
        paint();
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
      paint();
    };

    const openConnectDialog = async () => {
      if (!episode || !box?.isConnected || !onEpisode(episode)) return;
      const type = requestType();
      if (!type) return;
      const ticket = generation;
      let response;
      try {
        response = await send({ type, encId: episode, action: 'begin-login' });
      } catch {
        response = null;
      }
      if (ticket !== generation || !box?.isConnected) return;
      if (!response?.ok || !response.url || !response.flowId) {
        state = { ...state, error: response?.error || 'No se pudo abrir el acceso a Pabellón.' };
        paint();
        return;
      }
      closeModal();
      activeFlowId = response.flowId;
      const d = el('dialog', '', 'hhr-surgical-dialog');
      d.setAttribute('aria-label', 'Conectar Gestión Quirúrgica');
      const frame = el('iframe', '', 'hhr-surgical-login-frame');
      frame.src = response.url;
      frame.title = 'Acceso a Gestión Quirúrgica';
      d.append(frame);
      d.addEventListener('cancel', () => closeModal());
      document.body.append(d);
      modal = d;
      d.showModal();
    };

    const disconnect = async () => {
      const type = requestType();
      if (!type || !episode) return;
      const currentEnc = episode;
      generation += 1;
      closeModal();
      protocolCache.clear();
      inFlightProtocols.clear();
      try { await send({ type, encId: currentEnc, action: 'disconnect' }); } catch { /* ignore */ }
      if (!box || episode !== currentEnc) return;
      state = { status: 'ready', connected: false, expired: false, surgeries: [], error: '' };
      paint();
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

    const openProtocolModal = async (surgery, triggerBtn) => {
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
      if (ticket !== generation || !box?.isConnected || episode !== currentEnc || !onEpisode(currentEnc)) return;
      if (result?.connected === false) {
        state = { status: 'ready', connected: false, expired: Boolean(result.expired), surgeries: [], error: '' };
        paint();
        return;
      }
      if (!result?.ok || !result.pdfBase64) {
        state = { ...state, error: result?.error || 'No se pudo cargar el protocolo operatorio.' };
        paint();
        return;
      }
      closeModal();
      const blob = base64ToPdfBlob(result.pdfBase64);
      activeBlobUrl = URL.createObjectURL(blob);

      const d = el('dialog', '', 'hhr-surgical-dialog hhr-surgical-viewer');
      const wrap = el('div', '', 'hhr-surgical-viewer-body');
      const head = el('div', '', 'hhr-surgical-dialog-head');
      const titleText = ['Protocolo operatorio', result.parsed?.fecha || surgery.dateDisplay].filter(Boolean).join(' · ');
      head.append(el('strong', titleText, 'hhr-surgical-dialog-title'));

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
      d.addEventListener('cancel', () => closeModal());
      document.body.append(d);
      modal = d;
      d.showModal();
    };

    const copySummary = async (surgery, btn) => {
      const currentEnc = episode;
      if (!currentEnc || !onEpisode(currentEnc) || !surgery.opreId) return;
      const ticket = generation;
      btn.disabled = true;
      btn.textContent = '…';
      let result;
      try { result = await fetchProtocol(surgery, currentEnc, ticket); } catch { result = null; }
      if (ticket !== generation || !btn.isConnected || episode !== currentEnc || !onEpisode(currentEnc)) return;
      btn.disabled = false;
      if (result?.connected === false) {
        btn.textContent = 'Copiar resumen';
        state = { status: 'ready', connected: false, expired: Boolean(result.expired), surgeries: [], error: '' };
        paint();
        return;
      }
      if (!result?.ok || !result.summaryText) {
        btn.textContent = 'Copiar resumen';
        state = { ...state, error: result?.error || 'No se pudo obtener el resumen del protocolo.' };
        paint();
        return;
      }
      const copied = await copyToClipboard(result.summaryText);
      btn.textContent = copied ? 'Copiado ✓' : 'Copiar resumen';
      if (copied) setTimeout(() => { if (btn.isConnected) btn.textContent = 'Copiar resumen'; }, 1800);
    };

    const renderRow = surgery => {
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
        const viewBtn = button('Ver protocolo', () => void openProtocolModal(surgery, viewBtn), {
          title: `Abrir protocolo operatorio (${surgery.dateDisplay || 'cirugía'})`,
        });
        const copyBtn = button('Copiar resumen', () => void copySummary(surgery, copyBtn), {
          title: 'Copiar resumen estructurado para Evolución o Epicrisis',
          ghost: true,
        });
        actions.append(viewBtn, copyBtn);
        row.append(actions);
      } else {
        row.append(el('span', 'Protocolo pendiente', 'hhr-surgical-pending'));
      }
      return row;
    };

    const paint = () => {
      if (!box) return;
      const nodes = [];
      const head = el('div', '', 'hhr-surgical-head');
      const title = el('strong', 'Protocolo operatorio', 'hhr-surgical-title');
      if (state.connected && state.surgeries.length) {
        title.append(el('span', String(state.surgeries.length), 'hhr-surgical-count'));
      }
      head.append(title);

      if (state.status === 'loading') {
        head.append(el('span', 'Consultando…', 'hhr-surgical-caption'));
      } else if (!state.connected) {
        if (state.expired) head.append(el('span', 'Sesión expirada', 'hhr-surgical-caption'));
        head.append(button('Conectar Pabellón', () => void openConnectDialog(), {
          title: 'Conectar con Gestión Quirúrgica por 12 horas',
        }));
      } else {
        if (!state.surgeries.length && !state.error) {
          const empty = el('span', 'Sin cirugías registradas', 'hhr-surgical-caption');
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
        head.append(button('Salir', () => void disconnect(), {
          title: 'Desconectar sesión temporal de Gestión Quirúrgica',
          ghost: true,
        }));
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
          for (const item of current) list.append(renderRow(item));
          nodes.push(list);
        }
        if (prior.length) {
          const details = el('details', '', 'hhr-surgical-history');
          // When there are no current-episode surgeries, expand a small prior list automatically.
          if (!current.length && prior.length <= 3) details.open = true;
          details.append(el('summary', `Historial quirúrgico previo (${prior.length})`));
          const list = el('div', '', 'hhr-surgical-list');
          for (const item of prior) list.append(renderRow(item));
          details.append(list);
          nodes.push(details);
        }
      }

      box.replaceChildren(...nodes);
    };

    const refresh = (encId, main) => {
      if (!hasRuntime) return;
      const card = encId && main && globalThis.HhrEloisaMap?.vitalCardOf?.(main);
      if (!card) { if (box) clear(); return; }
      const id = String(encId);
      if (episode !== id) {
        clear();
        episode = id;
        box = el('section', '', 'hhr-surgical-protocols');
        box.setAttribute('aria-label', 'Protocolo operatorio');
        card.append(box);
        window.addEventListener('message', onWindowMessage);
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onFocus);
        void loadList(false);
      } else if (box && box.parentElement !== card) {
        card.append(box);
      }
    };

    return { refresh, clear };
  }

  globalThis.HhrFichaSurgicalProtocol = Object.freeze({ create });
})();
