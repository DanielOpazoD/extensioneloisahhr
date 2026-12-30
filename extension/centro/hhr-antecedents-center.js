/**
 * hhr-antecedents-center.js
 *
 * Read-only HCC clinical antecedents (APS/UEA Primaria, Atención Secundaria, attachments)
 * and official urgency viewer (VIAU) inside Centro HHR. Works from both medical and
 * nursing charts (and worklists via the census picker) without relying on Eloísa's
 * cross-origin visor.saludenred.cl iframe. Ephemeral, 0-PHI stored.
 */
(() => {
  'use strict';
  if (globalThis.HhrAntecedentsCenterRuntime) return;

  const hasEpisode = encId => /^\d+$/.test(String(encId || ''));
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  };
  const fmtIsoDay = ymd => (/^\d{8}$/.test(String(ymd || ''))
    ? `${ymd.slice(6, 8)}-${ymd.slice(4, 6)}-${ymd.slice(0, 4)}`
    : '');
  const parseDateScore = value => {
    const raw = String(value || '').trim();
    if (!raw) return 0;
    const cl = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (cl) {
      return Date.UTC(
        Number(cl[3]), Number(cl[2]) - 1, Number(cl[1]),
        Number(cl[4] || 0), Number(cl[5] || 0), Number(cl[6] || 0)
      );
    }
    const iso = raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (iso) {
      return Date.UTC(
        Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]),
        Number(iso[4] || 0), Number(iso[5] || 0), Number(iso[6] || 0)
      );
    }
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const sourceLabel = source => (source === 'Secundaria' ? 'Secundaria' : 'APS / UEA');
  const careTypeLabel = careType => (
    careType === 'emergency' ? 'Urgencia'
      : careType === 'hospitalization' ? 'Hospitalización'
        : careType === 'outpatient' ? 'Ambulatorio' : ''
  );

  const create = dependencies => {
    const {
      runtimeMessages,
      normalizedText,
      sendMessage,
      setLiveRegion,
      fetchPatientHeaderView,
      labRequestPatient = globalThis.HhrLabRequestPatient,
    } = dependencies || {};

    if (
      !runtimeMessages?.CLINICAL_ANTECEDENTS_REQUEST ||
      typeof normalizedText !== 'function' ||
      typeof sendMessage !== 'function' ||
      typeof setLiveRegion !== 'function' ||
      typeof fetchPatientHeaderView !== 'function' ||
      typeof labRequestPatient?.pickerButtonHtml !== 'function'
    ) {
      throw new Error('No se pudo inicializar el Centro de Antecedentes HHR.');
    }

    const renderAntecedentsCenter = (root, encId) => {
      globalThis.HhrRequestDrafts?.checkpoint(root);
      const episodeId = hasEpisode(encId) ? String(encId) : '';
      root.dataset.selectedEncounterId = episodeId;
      const main = root.querySelector('.hhr-center-main');
      main.innerHTML = `
        <div class="hhr-center-toolbar">
          <h2 class="hhr-center-heading">Antecedentes</h2>
          <input class="hhr-center-search hhr-ant-search" type="search"
            placeholder="Filtrar por diagnóstico, centro o tipo" aria-label="Filtrar antecedentes">
          <button class="hhr-center-action hhr-ant-viau" type="button" ${episodeId ? '' : 'disabled'}>Urgencia (VIAU) ↗</button>
          <button class="hhr-center-action hhr-center-refresh" type="button" ${episodeId ? '' : 'disabled'}>Actualizar</button>
        </div>
        <div class="hhr-center-content">
          <div class="hhr-lab-patient hhr-census-anchor">
            ${labRequestPatient.pickerButtonHtml()}
            <div class="hhr-lab-patient-identity">
              <strong class="hhr-ant-patient-name">${episodeId ? 'Identificando paciente…' : 'Sin paciente seleccionado'}</strong>
              <span class="hhr-ant-patient-meta">${episodeId ? 'Consultando ficha en Eloísa…' : 'Elige un paciente con «De Eloísa ▾».'}</span>
              <span class="hhr-lab-status hhr-ant-window"></span>
            </div>
            ${labRequestPatient.routeNoticeHtml}
          </div>
          <div class="hhr-ant-controls" ${episodeId ? '' : 'hidden'}>
            <div class="hhr-ant-filters" role="group" aria-label="Filtrar por origen">
              <button type="button" class="hhr-ant-filter" data-source="all" aria-pressed="true">Todos</button>
              <button type="button" class="hhr-ant-filter" data-source="Primaria" aria-pressed="false">APS / UEA</button>
              <button type="button" class="hhr-ant-filter" data-source="Secundaria" aria-pressed="false">Secundaria</button>
            </div>
            <span class="hhr-ant-status" role="status" aria-live="polite"></span>
          </div>
          <div class="hhr-ant-warnings" role="region" aria-label="Avisos de carga" hidden></div>
          <div class="hhr-ant-list"></div>
          <div class="hhr-ant-footer" hidden>
            <button type="button" class="hhr-center-action hhr-ant-older">Cargar período anterior</button>
          </div>
        </div>
      `;
      globalThis.HhrCenterPatientContext?.setOrderEpisode(root, episodeId);

      const searchInput = main.querySelector('.hhr-ant-search');
      const viauBtn = main.querySelector('.hhr-ant-viau');
      const refreshBtn = main.querySelector('.hhr-center-refresh');
      const nameNode = main.querySelector('.hhr-ant-patient-name');
      const metaNode = main.querySelector('.hhr-ant-patient-meta');
      const windowNode = main.querySelector('.hhr-ant-window');
      const statusNode = main.querySelector('.hhr-ant-status');
      const warningsHost = main.querySelector('.hhr-ant-warnings');
      const listHost = main.querySelector('.hhr-ant-list');
      const footerHost = main.querySelector('.hhr-ant-footer');
      const olderBtn = main.querySelector('.hhr-ant-older');
      const filterButtons = [...main.querySelectorAll('.hhr-ant-filter')];

      if (!episodeId) {
        const empty = el('div', 'hhr-ant-empty',
          'Selecciona un paciente hospitalizado con «De Eloísa ▾» para consultar sus antecedentes clínicos (APS, UEA y atención secundaria).');
        listHost.replaceChildren(empty);
        return;
      }

      let reqSeq = 0;
      let activeSource = 'all';
      let oldestStart = '';
      let latestEnd = '';
      let nextBeforeDate = null;
      let loadingOlder = false;
      const entriesByKey = new Map();
      const detailsByKey = new Map();
      const detailLoading = new Set();
      const openKeys = new Set();
      const sourceState = {
        Primaria: { loading: false, warning: '', failedBeforeDate: undefined },
        Secundaria: { loading: false, warning: '', failedBeforeDate: undefined },
      };

      const isCurrent = seq => (
        seq === reqSeq &&
        refreshBtn.isConnected &&
        root.dataset.activeModule === 'antecedents' &&
        (root.dataset.selectedEncounterId || root.dataset.encounterId) === episodeId
      );

      const updateWindowLabel = () => {
        if (!oldestStart || !latestEnd) { windowNode.textContent = ''; return; }
        windowNode.textContent = `${fmtIsoDay(oldestStart)} – ${fmtIsoDay(latestEnd)}`;
      };

      const renderWarnings = () => {
        const failed = ['Primaria', 'Secundaria'].filter(src => sourceState[src].warning);
        warningsHost.hidden = failed.length === 0;
        warningsHost.replaceChildren();
        for (const src of failed) {
          const item = el('div', 'hhr-ant-warning');
          const msg = el('span', '', sourceState[src].warning);
          const retry = el('button', 'hhr-center-action hhr-ant-retry', `Reintentar ${sourceLabel(src)}`);
          retry.type = 'button';
          retry.disabled = sourceState[src].loading;
          retry.addEventListener('click', () =>
            void loadSources([src], { beforeDate: sourceState[src].failedBeforeDate })
          );
          item.append(msg, retry);
          warningsHost.append(item);
        }
      };

      const updateStatus = () => {
        const allCount = entriesByKey.size;
        const primaryCount = [...entriesByKey.values()].filter(it => it.entry.source === 'Primaria').length;
        const secondaryCount = allCount - primaryCount;
        for (const btn of filterButtons) {
          const src = btn.dataset.source;
          btn.setAttribute('aria-pressed', String(src === activeSource));
          if (src === 'all') btn.textContent = allCount ? `Todos (${allCount})` : 'Todos';
          else if (src === 'Primaria') btn.textContent = primaryCount ? `APS / UEA (${primaryCount})` : 'APS / UEA';
          else btn.textContent = secondaryCount ? `Secundaria (${secondaryCount})` : 'Secundaria';
        }
        const loading = ['Primaria', 'Secundaria'].filter(src => sourceState[src].loading);
        if (loading.length === 2) {
          setLiveRegion(statusNode, 'Consultando antecedentes en visor clínico…', 'loading');
        } else if (loading.length === 1) {
          const label = sourceLabel(loading[0]);
          const suffix = allCount ? `${allCount} atenciones · ` : '';
          setLiveRegion(statusNode, `${suffix}Cargando ${label}…`, 'loading');
        } else if (loadingOlder) {
          setLiveRegion(statusNode, 'Cargando período anterior…', 'loading');
        } else {
          const visible = filteredItems().length;
          const label = allCount === 0
            ? 'Sin atenciones en el período consultado.'
            : visible === allCount
              ? `${allCount} ${allCount === 1 ? 'atención' : 'atenciones'}`
              : `${visible} de ${allCount} atenciones`;
          setLiveRegion(statusNode, label, '');
        }
        footerHost.hidden = !nextBeforeDate;
        olderBtn.disabled = loadingOlder || sourceState.Primaria.loading || sourceState.Secundaria.loading;
      };

      const filteredItems = () => {
        const query = normalizedText(searchInput.value);
        return [...entriesByKey.values()]
          .filter(item => {
            if (activeSource !== 'all' && item.entry.source !== activeSource) return false;
            if (!query) return true;
            const hay = normalizedText([
              item.entry.date, item.entry.diagnosis, item.entry.facility, item.entry.type, sourceLabel(item.entry.source),
            ].join(' '));
            return hay.includes(query);
          })
          .sort((a, b) => b.score - a.score);
      };

      const appendBlock = (container, heading, text) => {
        const clean = String(text || '').trim();
        if (!clean) return false;
        const section = el('div', 'hhr-ant-detail-block');
        section.append(el('h4', '', heading), el('p', '', clean));
        container.append(section);
        return true;
      };

      const renderDetailBody = (body, item, seq) => {
        body.replaceChildren();
        const key = item.key;
        const cached = detailsByKey.get(key);
        if (detailLoading.has(key)) {
          body.append(el('div', 'hhr-ant-detail-state', 'Cargando detalle de la atención…'));
          return;
        }
        if (cached?.error) {
          const wrap = el('div', 'hhr-ant-detail-error');
          wrap.append(el('span', '', cached.error));
          const retry = el('button', 'hhr-center-action', 'Reintentar');
          retry.type = 'button';
          retry.addEventListener('click', () => void fetchDetail(item, body, seq));
          wrap.append(retry);
          body.append(wrap);
          return;
        }
        const detail = cached?.detail;
        if (!detail) return;
        const metaRow = el('div', 'hhr-ant-detail-meta');
        const care = careTypeLabel(detail.careType);
        if (care) metaRow.append(el('span', 'hhr-ant-badge', care));
        if (detail.professional) metaRow.append(el('span', '', detail.professional));
        if (metaRow.childElementCount) body.append(metaRow);

        let hasContent = false;
        hasContent = appendBlock(body, 'Motivo de consulta', detail.reason) || hasContent;
        hasContent = appendBlock(body, 'Anamnesis / Enfermedad actual', detail.history) || hasContent;
        hasContent = appendBlock(body, 'Resumen clínico', detail.summary) || hasContent;

        if (Array.isArray(detail.diagnoses) && detail.diagnoses.length) {
          hasContent = true;
          const block = el('div', 'hhr-ant-detail-block');
          block.append(el('h4', '', 'Diagnósticos'));
          const ul = el('ul', 'hhr-ant-detail-list');
          for (const dx of detail.diagnoses) ul.append(el('li', '', dx));
          block.append(ul);
          body.append(block);
        }

        if (Array.isArray(detail.physicalExams) && detail.physicalExams.length) {
          hasContent = true;
          for (const exam of detail.physicalExams) {
            const block = el('div', 'hhr-ant-detail-block');
            block.append(el('h4', '', exam.name || 'Examen físico'));
            const dl = el('dl', 'hhr-ant-exam-grid');
            for (const field of exam.fields || []) {
              const pair = el('div');
              pair.append(el('dt', '', field.label), el('dd', '', field.value));
              dl.append(pair);
            }
            block.append(dl);
            body.append(block);
          }
        }

        if (Array.isArray(detail.indications) && detail.indications.length) {
          hasContent = true;
          const block = el('div', 'hhr-ant-detail-block');
          block.append(el('h4', '', 'Indicaciones'));
          const ul = el('ul', 'hhr-ant-detail-list');
          for (const ind of detail.indications) ul.append(el('li', '', ind));
          block.append(ul);
          body.append(block);
        }

        if (Array.isArray(detail.prescriptions) && detail.prescriptions.length) {
          hasContent = true;
          const block = el('div', 'hhr-ant-detail-block');
          block.append(el('h4', '', 'Recetas'));
          for (const rx of detail.prescriptions) {
            const head = [rx.date, rx.type, rx.status].filter(Boolean).join(' · ');
            if (head) block.append(el('div', 'hhr-ant-rx-head', head));
            const ul = el('ul', 'hhr-ant-detail-list');
            for (const line of rx.items || []) ul.append(el('li', '', line));
            block.append(ul);
          }
          body.append(block);
        }

        if (Array.isArray(detail.attachments) && detail.attachments.length) {
          hasContent = true;
          const block = el('div', 'hhr-ant-detail-block');
          block.append(el('h4', '', 'Adjuntos'));
          const row = el('div', 'hhr-ant-attachments');
          const attStatus = el('span', 'hhr-ant-att-status');
          attStatus.setAttribute('role', 'status');
          for (const att of detail.attachments) {
            const btn = el('button', 'hhr-center-action', `${att.label || 'Adjunto'} ↗`);
            btn.type = 'button';
            btn.addEventListener('click', async () => {
              btn.disabled = true;
              attStatus.classList.remove('is-error');
              attStatus.textContent = 'Abriendo adjunto…';
              try {
                const res = await sendMessage({
                  type: runtimeMessages.CLINICAL_ANTECEDENTS_REQUEST,
                  encId: episodeId,
                  operation: 'attachment',
                  entryId: `${item.entry.source}:${item.entry.id}:${att.id}`,
                  ...(item.beforeDate ? { beforeDate: item.beforeDate } : {}),
                });
                if (!isCurrent(seq)) return;
                attStatus.classList.toggle('is-error', !res?.ok);
                attStatus.textContent = res?.ok ? '' : (res?.error || 'No se pudo abrir el adjunto.');
              } catch (error) {
                if (isCurrent(seq)) {
                  attStatus.classList.add('is-error');
                  attStatus.textContent = error?.message || 'No se pudo abrir el adjunto.';
                }
              } finally {
                if (btn.isConnected) btn.disabled = false;
              }
            });
            row.append(btn);
          }
          block.append(row, attStatus);
          body.append(block);
        }

        if (!hasContent) {
          body.append(el('div', 'hhr-ant-detail-state', 'Esta atención no registra detalle clínico adicional en el visor.'));
        }
      };

      const fetchDetail = async (item, body, seq) => {
        if (detailLoading.has(item.key)) return;
        detailLoading.add(item.key);
        detailsByKey.delete(item.key);
        renderDetailBody(body, item, seq);
        try {
          const response = await sendMessage({
            type: runtimeMessages.CLINICAL_ANTECEDENTS_REQUEST,
            encId: episodeId,
            operation: 'detail',
            entryId: `${item.entry.source}:${item.entry.id}`,
            ...(item.beforeDate ? { beforeDate: item.beforeDate } : {}),
          });
          if (!isCurrent(seq)) return;
          if (!response || response.ok === false || !response.detail) {
            detailsByKey.set(item.key, { error: response?.error || 'No se pudo cargar el detalle de la atención.' });
          } else {
            detailsByKey.set(item.key, { detail: response.detail });
          }
        } catch (error) {
          if (!isCurrent(seq)) return;
          detailsByKey.set(item.key, { error: error?.message || 'No se pudo cargar el detalle de la atención.' });
        } finally {
          detailLoading.delete(item.key);
          if (isCurrent(seq) && body.isConnected) renderDetailBody(body, item, seq);
        }
      };

      const renderList = () => {
        const items = filteredItems();
        listHost.replaceChildren();
        const stillLoading = sourceState.Primaria.loading || sourceState.Secundaria.loading;
        if (!items.length) {
          const text = stillLoading
            ? 'Consultando antecedentes en visor clínico…'
            : entriesByKey.size
              ? 'Sin coincidencias para el filtro aplicado.'
              : 'No se encontraron atenciones registradas en este período.';
          listHost.append(el('div', 'hhr-ant-empty', text));
          return;
        }
        const seq = reqSeq;
        for (const item of items) {
          const details = el('details', 'hhr-ant-item');
          details.dataset.key = item.key;
          if (openKeys.has(item.key)) details.open = true;

          const summary = el('summary', 'hhr-ant-summary');
          const top = el('div', 'hhr-ant-summary-top');
          const badgeCls = item.entry.source === 'Secundaria' ? 'hhr-ant-badge is-secondary' : 'hhr-ant-badge is-primary';
          top.append(
            el('span', 'hhr-ant-date', item.entry.date || 'Sin fecha'),
            el('span', badgeCls, sourceLabel(item.entry.source))
          );
          if (item.entry.type) top.append(el('span', 'hhr-ant-type', item.entry.type));
          const dx = el('div', 'hhr-ant-dx', item.entry.diagnosis || 'Sin diagnóstico principal registrado');
          const fac = el('div', 'hhr-ant-facility', item.entry.facility || '');
          summary.append(top, dx);
          if (item.entry.facility) summary.append(fac);

          const body = el('div', 'hhr-ant-detail');
          details.append(summary, body);
          if (details.open) {
            if (detailsByKey.has(item.key) || detailLoading.has(item.key)) renderDetailBody(body, item, seq);
            else void fetchDetail(item, body, seq);
          }
          details.addEventListener('toggle', () => {
            if (details.open) {
              openKeys.add(item.key);
              if (detailsByKey.has(item.key) || detailLoading.has(item.key)) renderDetailBody(body, item, seq);
              else void fetchDetail(item, body, seq);
            } else {
              openKeys.delete(item.key);
            }
          });
          listHost.append(details);
        }
      };

      const loadSources = async (sources, { beforeDate, reset = false } = {}) => {
        const seq = reset ? (reqSeq += 1) : reqSeq;
        if (reset) {
          entriesByKey.clear();
          detailsByKey.clear();
          detailLoading.clear();
          openKeys.clear();
          oldestStart = '';
          latestEnd = '';
          nextBeforeDate = null;
          sourceState.Primaria = { loading: false, warning: '', failedBeforeDate: undefined };
          sourceState.Secundaria = { loading: false, warning: '', failedBeforeDate: undefined };
        }
        if (beforeDate) loadingOlder = true;
        for (const src of sources) {
          sourceState[src].loading = true;
          sourceState[src].warning = '';
          sourceState[src].failedBeforeDate = undefined;
        }
        renderWarnings();
        updateStatus();
        if (reset) renderList();

        await Promise.all(sources.map(async src => {
          try {
            const response = await sendMessage({
              type: runtimeMessages.CLINICAL_ANTECEDENTS_REQUEST,
              encId: episodeId,
              operation: 'list',
              source: src,
              ...(beforeDate ? { beforeDate } : {}),
            });
            if (!isCurrent(seq)) return;
            if (!response || response.ok === false) {
              sourceState[src].warning = response?.error || `No se pudo consultar ${sourceLabel(src)}.`;
              sourceState[src].failedBeforeDate = beforeDate;
            } else {
              if (response.windowStart && (!oldestStart || response.windowStart < oldestStart)) {
                oldestStart = response.windowStart;
              }
              if (response.windowEnd && (!latestEnd || response.windowEnd > latestEnd)) {
                latestEnd = response.windowEnd;
              }
              if (response.nextBeforeDate && (!nextBeforeDate || response.nextBeforeDate < nextBeforeDate)) {
                nextBeforeDate = response.nextBeforeDate;
              } else if (beforeDate && response.nextBeforeDate === null) {
                nextBeforeDate = null;
              }
              for (const entry of response.entries || []) {
                const key = `${entry.source}:${entry.id}`;
                if (!entriesByKey.has(key)) {
                  entriesByKey.set(key, {
                    key,
                    entry,
                    beforeDate: beforeDate || undefined,
                    score: parseDateScore(entry.date),
                  });
                }
              }
              if (Array.isArray(response.warnings) && response.warnings.length) {
                sourceState[src].warning = response.warnings[0];
                sourceState[src].failedBeforeDate = beforeDate;
              }
            }
          } catch (error) {
            if (!isCurrent(seq)) return;
            sourceState[src].warning = error?.message || `No se pudo consultar ${sourceLabel(src)}.`;
            sourceState[src].failedBeforeDate = beforeDate;
          } finally {
            if (isCurrent(seq)) {
              sourceState[src].loading = false;
              updateWindowLabel();
              renderWarnings();
              renderList();
              updateStatus();
            }
          }
        }));
        if (isCurrent(seq)) {
          loadingOlder = false;
          updateStatus();
        }
      };

      const loadPatientHeader = async seq => {
        try {
          const view = await fetchPatientHeaderView(episodeId);
          if (!isCurrent(seq)) return;
          const patient = view?.patient;
          if (patient) {
            nameNode.textContent = patient.name || 'Paciente identificado';
            metaNode.textContent = [patient.formattedRun || patient.run, patient.bed, patient.service]
              .filter(Boolean).join(' · ');
          } else {
            nameNode.textContent = 'Paciente en episodio ' + episodeId;
            metaNode.textContent = '';
          }
        } catch {
          if (isCurrent(seq)) {
            nameNode.textContent = 'Paciente en episodio ' + episodeId;
            metaNode.textContent = '';
          }
        }
      };

      for (const btn of filterButtons) {
        btn.addEventListener('click', () => {
          activeSource = btn.dataset.source || 'all';
          renderList();
          updateStatus();
        });
      }
      searchInput.addEventListener('input', () => {
        renderList();
        updateStatus();
      });
      refreshBtn.addEventListener('click', () => void loadSources(['Primaria', 'Secundaria'], { reset: true }));
      olderBtn.addEventListener('click', () => {
        if (!nextBeforeDate || loadingOlder) return;
        const cursor = nextBeforeDate;
        void loadSources(['Primaria', 'Secundaria'], { beforeDate: cursor });
      });
      viauBtn.addEventListener('click', async () => {
        const seq = reqSeq;
        viauBtn.disabled = true;
        setLiveRegion(statusNode, 'Abriendo Visor de Urgencias (VIAU)…', 'loading');
        try {
          const res = await sendMessage({
            type: runtimeMessages.CLINICAL_ANTECEDENTS_REQUEST,
            encId: episodeId,
            operation: 'urgency',
          });
          if (!isCurrent(seq)) return;
          if (!res || res.ok === false) {
            setLiveRegion(statusNode, res?.error || 'No se pudo abrir el visor de urgencias.', 'error');
          } else {
            updateStatus();
          }
        } catch (error) {
          if (isCurrent(seq)) setLiveRegion(statusNode, error?.message || 'No se pudo abrir el visor de urgencias.', 'error');
        } finally {
          if (viauBtn.isConnected) viauBtn.disabled = false;
        }
      });

      const initialSeq = reqSeq + 1;
      void loadSources(['Primaria', 'Secundaria'], { reset: true });
      void loadPatientHeader(initialSeq);
    };

    return Object.freeze({ renderAntecedentsCenter });
  };

  globalThis.HhrAntecedentsCenterRuntime = Object.freeze({ create });
})();
