/** Presentation controls and access to Favorites inside Centro HHR. */
(() => {
  'use strict';
  let stopHandoffAttrWatch = null;
  // Chrome does not update an unpacked extension. Say which version runs and whether a later one is published.
  const guide = 'https://github.com/DanielOpazoD/extensioneloisahhr/blob/main/docs/instalacion/README.md#actualizar-una-instalaci%C3%B3n-existente';
  const showRelease = (line, bar) => {
    let installed = '';
    try { installed = chrome.runtime.getManifest().version; } catch (_error) { return; }
    line.textContent = 'Versión instalada: ' + installed + '.';
    const type = globalThis.HhrRayenMessageContract?.types?.EXTENSION_RELEASE_STATUS;
    let request;
    // After the extension is reloaded the page keeps this script without a context to ask.
    try { request = type && chrome.runtime.sendMessage({ type }); } catch (_error) { return; }
    if (!request) return;
    Promise.resolve(request).then(status => {
      if (!line.isConnected || !status?.published) return;
      // The bar and this line compare version numbers. The icon menu also checks the package.
      if (status.ahead) {
        line.textContent = 'Versión instalada: ' + installed + '. Última versión consultada en GitHub: ' + status.published + '.';
        return;
      }
      if (!status.available) {
        line.textContent = 'Versión instalada: ' + installed + ', la misma que la última publicada.';
        return;
      }
      line.dataset.state = 'available';
      if (bar) bar.dataset.state = 'available';
      line.textContent = 'Tienes la versión ' + installed + ' y está publicada la ' + status.published +
        '. Descarga el ZIP y reemplaza la carpeta de la extensión. ';
      const link = Object.assign(document.createElement('a'), {
        href: guide, target: '_blank', rel: 'noopener noreferrer', textContent: 'Cómo actualizar',
      });
      line.append(link);
    }).catch(() => {});
  };

  const showPolicyStatus = container => {
    const policyApi = globalThis.HhrEloisaFeaturePolicy;
    if (!container || !policyApi) { if (container) container.hidden = true; return; }
    const metaEl = container.querySelector('[data-policy-meta]');
    const chipsEl = container.querySelector('[data-policy-chips]');
    const paint = data => {
      if (!container.isConnected) return;
      const eff = data?.effective || globalThis.HhrFichaPolicy?.get?.();
      if (!eff) { metaEl.textContent = 'Política estándar activa.'; return; }
      const roleLabel = policyApi.ROLE_LABELS[eff.role] || 'Otro / sin rol';
      const revLabel = eff.revision > 0 ? 'Política rev. ' + eff.revision : 'Política estándar';
      const modeLabel = eff.isOff
        ? ' · OFF activo (solo sincronización y barra)'
        : eff.adminPilot
          ? ' · Modo piloto admin'
          : '';
      metaEl.textContent = revLabel + ' · Rol: ' + roleLabel + modeLabel;
      chipsEl.textContent = '';
      for (const key of policyApi.MODULE_KEYS) {
        const chip = document.createElement('span');
        const active = eff.modules[key] === true;
        chip.className = 'hhr-policy-chip' + (active ? ' is-on' : ' is-off');
        chip.textContent = (active ? '✓ ' : '— ') + policyApi.MODULE_LABELS[key];
        chipsEl.append(chip);
      }
    };
    paint(null);
    const type = globalThis.HhrRayenMessageContract?.types?.EXTENSION_POLICY_STATUS;
    if (!type || !globalThis.chrome?.runtime?.id) return;
    try {
      Promise.resolve(chrome.runtime.sendMessage({ type })).then(res => { if (res?.ok) paint(res); }).catch(() => {});
    } catch (_error) { /* Ignore invalidated context. */ }
  };

  const showAdminDrift = container => {
    if (!container) return;
    const types = globalThis.HhrRayenMessageContract?.types;
    if (!types?.EXTENSION_HEALTH_REQUEST || !globalThis.chrome?.runtime?.id) return;
    try {
      Promise.resolve(chrome.runtime.sendMessage({ type: types.EXTENSION_HEALTH_REQUEST })).then(report => {
        const drift = report?.eloisaDrift;
        if (!container.isConnected || !drift?.failureCode) { container.hidden = true; return; }
        container.hidden = false;
        container.replaceChildren();
        const span = document.createElement('span');
        const label = document.createElement('strong');
        label.textContent = 'Deriva estructural (0-PHI): ';
        const code = document.createElement('code');
        code.textContent = [
          String(drift.failureCode),
          drift.target ? String(drift.target) : '',
          drift.eloisaBuildId && drift.eloisaBuildId !== 'unknown' ? 'build ' + String(drift.eloisaBuildId) : '',
        ].filter(Boolean).join(' · ');
        span.append(label, code);
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'hhr-center-action';
        clearBtn.dataset.clearDrift = '1';
        clearBtn.textContent = 'Descartar';
        clearBtn.addEventListener('click', () => {
          if (!types.EXTENSION_POLICY_STATUS) return;
          clearBtn.disabled = true;
          Promise.resolve(chrome.runtime.sendMessage({ type: types.EXTENSION_POLICY_STATUS, clearDrift: true }))
            .then(() => { if (container.isConnected) { container.hidden = true; container.replaceChildren(); } })
            .catch(() => { if (clearBtn.isConnected) clearBtn.disabled = false; });
        });
        container.append(span, clearBtn);
      }).catch(() => {});
    } catch (_error) { /* Ignore invalidated context. */ }
  };

  const render = ({ root, operationsBar, speedTiming }) => {
    const preferences = globalThis.HhrCenterPreferences;
    const main = root.querySelector('.hhr-center-main');
    const zipUrl = 'https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/eloisa-hhr.zip';
    main.innerHTML = `<div class="hhr-center-toolbar hhr-settings-toolbar">
        <h2 class="hhr-center-heading">Ajustes</h2>
      </div>
      <div class="hhr-settings-tabs" role="tablist" aria-label="Ajustes de Centro HHR">
        <button type="button" role="tab" id="hhr-settings-general-tab" aria-selected="true">General</button>
        <button type="button" role="tab" id="hhr-settings-speed-tab" aria-selected="false" tabindex="-1">Velocidad de Eloísa</button>
      </div>
      <div class="hhr-center-content" role="tabpanel" aria-labelledby="hhr-settings-general-tab">
        <div class="hhr-settings-release-bar" data-release-bar>
          <p class="hhr-settings-release" role="status" data-release-status></p>
          <a class="hhr-center-action hhr-settings-download" href="${zipUrl}" target="_blank" rel="noopener noreferrer">Descargar ZIP</a>
        </div>
        <div class="hhr-settings-list hhr-settings-grid">
          <section class="hhr-settings-card hhr-settings-card-wide" aria-labelledby="hhr-set-card-ficha">
            <h3 class="hhr-settings-card-title" id="hhr-set-card-ficha">Ficha clínica</h3>
            <div class="hhr-setting-row"><label for="hhr-setting-ficha-theme">Vista de la ficha clínica</label>
              <select id="hhr-setting-ficha-theme" class="hhr-center-select" disabled></select></div>
            <small class="hhr-setting-status" role="status" data-ficha-theme-status></small>
            <div class="hhr-setting-row"><label for="hhr-setting-text-size">Tamaño de letra de la ficha</label>
              <select id="hhr-setting-text-size" class="hhr-center-select" disabled></select></div>
            <small class="hhr-setting-status" role="status" data-text-size-status></small>
            <div class="hhr-setting-row"><label for="hhr-setting-plan-hours">Horas por página en Plan de tratamiento</label>
              <select id="hhr-setting-plan-hours" class="hhr-center-select" disabled></select></div>
            <small class="hhr-setting-status" role="status" data-plan-hours-status></small>
            <div class="hhr-setting-row">
              <label for="hhr-setting-care-usage-days">Estadística de cuidados (actuales + egresados)</label>
              <span class="hhr-setting-inline">
                <select id="hhr-setting-care-usage-days" class="hhr-center-select" data-care-usage-days>
                  <option value="30d" selected>Últimos 30 días</option>
                  <option value="prev-month">Mes anterior completo</option>
                  <option value="60d">Últimos 60 días</option>
                  <option value="90d">Últimos 90 días</option>
                  <option value="0d">Solo actuales</option>
                </select>
                <button type="button" id="hhr-setting-care-usage-export" class="hhr-center-action" data-care-usage-export>Exportar Excel (0-PHI)</button>
              </span>
            </div>
            <small class="hhr-setting-status" role="status" data-care-usage-status></small>
          </section>
          <section class="hhr-settings-card" aria-labelledby="hhr-set-card-modules">
            <h3 class="hhr-settings-card-title" id="hhr-set-card-modules">Módulos clínicos</h3>
            <div class="hhr-setting-row hhr-setting-toggle">
              <div class="hhr-setting-copy">
                <label for="hhr-setting-handoff">Entrega de turno en Gestión de cuidados</label>
                <small id="hhr-setting-handoff-hint" class="hhr-setting-hint">Habilita el panel en listas de enfermería.</small>
              </div>
              <input id="hhr-setting-handoff" class="hhr-switch" type="checkbox" data-setting="handoff"
                aria-describedby="hhr-setting-handoff-hint" disabled>
            </div>
            <small class="hhr-setting-status" role="status" data-handoff-status></small>
            <div class="hhr-setting-row hhr-setting-toggle">
              <div class="hhr-setting-copy">
                <label for="hhr-setting-checklist">Escalas en Evolución</label>
                <small id="hhr-setting-checklist-hint" class="hhr-setting-hint">Escalas Braden, Braden Q y riesgo de caídas.</small>
              </div>
              <input id="hhr-setting-checklist" class="hhr-switch" type="checkbox" data-checklist-enabled
                aria-describedby="hhr-setting-checklist-hint" disabled>
            </div>
            <small class="hhr-setting-status" role="status" data-checklist-status></small>
            <div class="hhr-policy-box" data-policy-card>
              <span class="hhr-policy-heading">Política del hospital (solo lectura)</span>
              <p class="hhr-policy-meta" role="status" data-policy-meta>Consultando política…</p>
              <div class="hhr-policy-chips" data-policy-chips></div>
              <small class="hhr-setting-hint">
                Configurada únicamente por administración en HHR Hospitalizados. El botón ON/OFF siempre mantiene prioridad.
              </small>
            </div>
            <div class="hhr-admin-drift" data-admin-drift role="status" hidden></div>
          </section>
          <section class="hhr-settings-card" aria-labelledby="hhr-set-card-window">
            <h3 class="hhr-settings-card-title" id="hhr-set-card-window">Ventana y barra HHR</h3>
            <div class="hhr-setting-row"><label for="hhr-setting-mode">Presentación</label>
              <select id="hhr-setting-mode" class="hhr-center-select" data-setting="mode">
                <option value="floating">Cuadro centrado</option><option value="docked">Panel lateral</option>
              </select></div>
            <div class="hhr-setting-row"><label for="hhr-setting-density">Densidad de Centro HHR</label>
              <select id="hhr-setting-density" class="hhr-center-select" data-setting="density">
                <option value="normal">Normal</option><option value="compact">Compacta</option>
              </select></div>
            <div class="hhr-setting-row hhr-setting-toggle">
              <div class="hhr-setting-copy">
                <label for="hhr-setting-collapsed">Contraer barra a HHR</label>
                <small id="hhr-setting-collapsed-hint" class="hhr-setting-hint">Reduce la barra superior al botón compacto.</small>
              </div>
              <input id="hhr-setting-collapsed" class="hhr-switch" type="checkbox" data-setting="collapsed"
                aria-describedby="hhr-setting-collapsed-hint">
            </div>
            <div class="hhr-shortcuts-ref" aria-label="Atajos de teclado">
              <span class="hhr-shortcuts-title">Atajos de ronda (fuera de campos de texto)</span>
              <dl class="hhr-shortcuts-list">
                <div><dt><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>←</kbd>/<kbd>→</kbd></dt><dd>Cama anterior / siguiente</dd></div>
                <div><dt><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd></dt><dd>Buscar cama o paciente</dd></div>
                <div><dt><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd></dt><dd>Resultados de laboratorio</dd></div>
                <div><dt><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd></dt><dd>Documentos y recetas</dd></div>
                <div><dt><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd></dt><dd>Mis recordatorios del turno</dd></div>
              </dl>
            </div>
          </section>
        </div>
      </div>
      <div class="hhr-center-content" role="tabpanel" aria-labelledby="hhr-settings-speed-tab" hidden></div>`;
    const tabs = [...main.querySelectorAll('.hhr-settings-tabs [role="tab"]')];
    const panels = [...main.querySelectorAll('[role="tabpanel"]')];
    const showSpeed = (globalThis.HhrEloisaSpeedPanel || globalThis.HhrEloisaSpeed)
      .mountPanel(panels[1], speedTiming, globalThis.HhrExtensionCost);
    const select = index => {
      tabs.forEach((tab, at) => {
        tab.setAttribute('aria-selected', String(index === at));
        tab.tabIndex = index === at ? 0 : -1;
        panels[at].hidden = index !== at;
      });
      if (index === 1) showSpeed();
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => select(index));
      tab.addEventListener('keydown', event => {
        const destinations = { ArrowLeft:(index + tabs.length - 1) % tabs.length, ArrowRight:(index + 1) % tabs.length,
          Home:0, End:tabs.length - 1 };
        const next = destinations[event.key];
        if (typeof next !== 'number') return;
        event.preventDefault();
        select(next);
        tabs[next].focus();
      });
    });
    main.querySelector('.hhr-settings-list').append(globalThis.HhrFavoriteLinks.create());
    showRelease(main.querySelector('[data-release-status]'), main.querySelector('[data-release-bar]'));
    showPolicyStatus(main.querySelector('[data-policy-card]'));
    showAdminDrift(main.querySelector('[data-admin-drift]'));
    const theme = main.querySelector('#hhr-setting-ficha-theme');
    const themeStatus = main.querySelector('[data-ficha-theme-status]');
    const themes = globalThis.HhrFichaThemes;
    for (const [id, title] of themes.choices()) {
      if (id !== 'off') theme.add(new Option(title, id));
    }
    const visualsOff = root.dataset.fichaTheme === 'off';
    const selectedTheme = !visualsOff && root.dataset.fichaTheme ? root.dataset.fichaTheme : 'compact';
    theme.value = [...theme.options].some(opt => opt.value === selectedTheme)
      ? selectedTheme
      : (theme.options[0]?.value || '');
    theme.disabled = !root.dataset.fichaTheme || visualsOff;
    if (visualsOff && themeStatus) {
      themeStatus.textContent = 'Cambios visuales apagados desde el botón ON/OFF de la barra principal.';
    }
    theme.addEventListener('change', async () => {
      theme.disabled = true;
      themeStatus.textContent = '';
      try { await themes.save(theme.value); }
      catch {
        if (root.dataset.fichaTheme && root.dataset.fichaTheme !== 'off') theme.value = root.dataset.fichaTheme;
        themeStatus.textContent = 'No se pudo guardar la vista.';
      } finally { theme.disabled = root.dataset.fichaTheme === 'off'; }
    });
    // The size of the text: «Compacta» or «Cómoda», a point larger with more room between rows (owner, 29-11-2026).
    const textSize = main.querySelector('#hhr-setting-text-size');
    const textSizeStatus = main.querySelector('[data-text-size-status]');
    const sizes = globalThis.HhrFichaTextSize;
    if (sizes) {
      for (const [id, title] of sizes.choices()) textSize.add(new Option(title, id));
      sizes.load().then(value => { textSize.value = value; textSize.disabled = false; })
        .catch(() => { textSizeStatus.textContent = 'No se pudo leer el tamaño de letra.'; });
      textSize.addEventListener('change', async () => {
        textSize.disabled = true;
        try { await sizes.save(textSize.value); textSizeStatus.textContent = ''; }
        catch { textSize.value = sizes.get(); textSizeStatus.textContent = 'No se pudo guardar el tamaño de letra.'; }
        finally { textSize.disabled = false; }
      });
    } else textSize.closest('.hhr-setting-row').hidden = true;
    // Plan de tratamiento: hours asked per page, automatic (as the window allows) or fixed between 7 and 14.
    const planHours = main.querySelector('#hhr-setting-plan-hours');
    const planHoursStatus = main.querySelector('[data-plan-hours-status]');
    const hoursPreference = globalThis.HhrPlanHours;
    if (hoursPreference) {
      for (const value of hoursPreference.choices) {
        const label = value === 'auto'
          ? 'Automática, según la ventana (' + hoursPreference.fit(window.innerWidth) + ')'
          : value + ' horas';
        planHours.add(new Option(label, String(value)));
      }
      hoursPreference.load().then(value => { planHours.value = String(value); planHours.disabled = false; })
        .catch(() => { planHoursStatus.textContent = 'No se pudo leer el ajuste de horas.'; });
      planHours.addEventListener('change', async () => {
        planHours.disabled = true;
        const value = planHours.value === 'auto' ? 'auto' : Number(planHours.value);
        try { await hoursPreference.save(value); planHoursStatus.textContent = 'Se aplica al abrir el Plan o al cambiar de página.'; }
        catch { planHoursStatus.textContent = 'No se pudo guardar el ajuste de horas.'; }
        finally { planHours.disabled = false; }
      });
    } else planHours.closest('.hhr-setting-row').hidden = true;
    // Read-only, 0-PHI care usage audit across active hospitalized + historical discharged patients (DEC-147, DEC-148).
    const careAuditBtn = main.querySelector('[data-care-usage-export]');
    const careAuditPeriod = main.querySelector('[data-care-usage-days]');
    const careAuditStatus = main.querySelector('[data-care-usage-status]');
    const careAuditType = globalThis.HhrRayenMessageContract?.types?.CARE_USAGE_AUDIT_REQUEST;
    if (careAuditBtn && careAuditType) {
      careAuditBtn.addEventListener('click', async () => {
        if (careAuditBtn.disabled) return;
        const period = careAuditPeriod ? careAuditPeriod.value : '30d';
        careAuditBtn.disabled = true;
        if (careAuditPeriod) careAuditPeriod.disabled = true;
        careAuditBtn.textContent = 'Analizando…';
        careAuditStatus.textContent = period === '0d'
          ? 'Consultando hospitalizados actuales (solo conteos 0-PHI)…'
          : 'Consultando hospitalizados actuales y egresados vía Gestión de Camas (0-PHI)…';
        try {
          const response = await chrome.runtime.sendMessage({ type: careAuditType, period });
          if (!careAuditStatus.isConnected) return;
          if (!response || response.error || !response.base64) {
            careAuditStatus.textContent = response?.error || 'No se pudo generar la estadística de cuidados.';
            return;
          }
          const raw = atob(response.base64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
          const blob = new Blob([bytes], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          const url = URL.createObjectURL(blob);
          const anchor = Object.assign(document.createElement('a'), {
            href: url,
            download: response.filename || 'estadistica-cuidados-hhr.xlsx',
          });
          document.body.append(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
          const s = response.summary || {};
          const errs = s.readErrors ? ` · ${s.readErrors} con error` : '';
          const note = period !== '0d' && !s.dischargedAnalyzed && s.dischargedSource
            ? ` · ${s.dischargedSource}`
            : '';
          careAuditStatus.textContent =
            `Excel descargado: ${s.totalAnalyzed || 0} episodios (${s.activeAnalyzed || 0} actuales, ` +
            `${s.dischargedAnalyzed || 0} egresados) · ${s.usedCount || 0}/${s.catalogCount || 0} cuidados usados${errs}${note}.`;
        } catch {
          if (careAuditStatus.isConnected) {
            careAuditStatus.textContent = 'No se pudo conectar con la extensión. Recarga Eloísa e intenta de nuevo.';
          }
        } finally {
          if (careAuditBtn.isConnected) {
            careAuditBtn.disabled = false;
            careAuditBtn.textContent = 'Exportar Excel (0-PHI)';
          }
          if (careAuditPeriod && careAuditPeriod.isConnected) careAuditPeriod.disabled = false;
        }
      });
    } else if (careAuditBtn) {
      careAuditBtn.closest('.hhr-setting-row').hidden = true;
    }
    const checklist = main.querySelector('[data-checklist-enabled]');
    const checklistStatus = main.querySelector('[data-checklist-status]');
    const checklistKey = 'hhr-clinical-checklists-enabled';
    Promise.resolve().then(() => chrome.storage.local.get(checklistKey)).then(stored => {
      if (!checklist.isConnected) return;
      checklist.checked = stored[checklistKey] === true;
      checklist.disabled = false;
    }).catch(() => { if (checklistStatus.isConnected) checklistStatus.textContent = 'No se pudo leer el ajuste de escalas.'; });
    checklist.addEventListener('change', async () => {
      checklist.disabled = true;
      try { await chrome.storage.local.set({ [checklistKey]: checklist.checked }); checklistStatus.textContent = ''; }
      catch { checklist.checked = !checklist.checked; checklistStatus.textContent = 'No se pudo guardar el ajuste de escalas.'; }
      finally { checklist.disabled = false; }
    });
    const handoff = globalThis.HhrNursingHandoffPreference;
    const checkbox = main.querySelector('[data-setting="handoff"]');
    const status = main.querySelector('[data-handoff-status]');
    const refreshHandoff = () => { checkbox.checked = handoff.get(); };
    stopHandoffAttrWatch?.();
    stopHandoffAttrWatch = globalThis.HhrDomObserverHub.watchRootAttribute('data-hhr-handoff-enabled', () => {
      if (!checkbox.isConnected) { stopHandoffAttrWatch?.(); stopHandoffAttrWatch = null; return; }
      refreshHandoff();
    });
    handoff.load().then(() => { refreshHandoff(); checkbox.disabled = false; })
      .catch(() => { status.textContent = 'No se pudo leer el ajuste.'; checkbox.disabled = false; });
    const update = () => {
      if (!main.querySelector('[data-setting]') || !main.isConnected) return;
      const state = preferences.get();
      ['mode', 'density'].forEach(key => { main.querySelector('[data-setting="' + key + '"]').value = state[key]; });
      main.querySelector('[data-setting="collapsed"]').checked = operationsBar?.classList.contains('is-collapsed') || false;
    };
    main.querySelectorAll('[data-setting]').forEach(input => input.addEventListener('change', () => {
      if (input.dataset.setting === 'collapsed') operationsBar?.__hhrUi?.setCollapsed(input.checked);
      else if (input === checkbox) {
        checkbox.disabled = true;
        status.textContent = '';
        handoff.set(checkbox.checked).catch(() => {
          refreshHandoff();
          status.textContent = 'No se pudo guardar el ajuste.';
        }).finally(() => { checkbox.disabled = false; });
      } else preferences.save({ [input.dataset.setting]: input.value });
    }));
    update(); preferences.load().then(update);
  };
  globalThis.HhrCenterSettings = Object.freeze({ render });
})();
