/** Presentation controls and access to Favorites inside Centro HHR. */
(() => {
  'use strict';
  const syncHandoffCheckbox = () => {
    const input = document.querySelector('#hhr-prescription-print-modal [data-setting="handoff"]');
    if (input) input.checked = globalThis.HhrNursingHandoffPreference.get();
  };
  new MutationObserver(syncHandoffCheckbox).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-hhr-handoff-enabled'],
  });
  // Chrome does not update an unpacked extension. Say which version runs and whether a later one is published.
  const guide = 'https://github.com/DanielOpazoD/extensioneloisahhr/blob/main/docs/instalacion/README.md#actualizar-una-instalaci%C3%B3n-existente';
  const showRelease = line => {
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
      if (status.ahead) { line.textContent = 'Versión instalada: ' + installed + ', posterior a la última publicada (' + status.published + ').'; return; }
      if (!status.available) { line.textContent = 'Versión instalada: ' + installed + ', la misma que la última publicada.'; return; }
      line.dataset.state = 'available';
      line.textContent = 'Tienes la versión ' + installed + ' y está publicada la ' + status.published + '. Descarga el ZIP y reemplaza la carpeta de la extensión. ';
      const link = Object.assign(document.createElement('a'), { href: guide, target: '_blank', rel: 'noopener noreferrer', textContent: 'Cómo actualizar' });
      line.append(link);
    }).catch(() => {});
  };

  const render = ({ root, operationsBar, speedTiming }) => {
    const preferences = globalThis.HhrCenterPreferences;
    const main = root.querySelector('.hhr-center-main');
    main.innerHTML = `<div class="hhr-center-toolbar hhr-settings-toolbar">
        <h2 class="hhr-center-heading">Ajustes</h2>
        <a class="hhr-center-action" href="https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/eloisa-hhr.zip" target="_blank" rel="noopener noreferrer">Descargar ZIP</a>
      </div>
      <div class="hhr-settings-tabs" role="tablist" aria-label="Ajustes de Centro HHR">
        <button type="button" role="tab" id="hhr-settings-general-tab" aria-selected="true">General</button>
        <button type="button" role="tab" id="hhr-settings-speed-tab" aria-selected="false" tabindex="-1">Velocidad de Eloísa</button>
      </div>
      <div class="hhr-center-content" role="tabpanel" aria-labelledby="hhr-settings-general-tab">
        <p class="hhr-settings-release" role="status" data-release-status></p><div class="hhr-settings-list">
        <div class="hhr-setting-row"><label for="hhr-setting-mode">Presentación</label><select id="hhr-setting-mode" class="hhr-center-select" data-setting="mode">
          <option value="floating">Cuadro centrado</option><option value="docked">Panel lateral</option>
        </select></div>
        <div class="hhr-setting-row"><label for="hhr-setting-density">Densidad de Centro HHR</label><select id="hhr-setting-density" class="hhr-center-select" data-setting="density">
          <option value="normal">Normal</option><option value="compact">Compacta</option>
        </select></div>
        <div class="hhr-setting-row"><label for="hhr-setting-ficha-theme">Vista de la ficha clínica</label>
          <select id="hhr-setting-ficha-theme" class="hhr-center-select" disabled></select></div>
        <small role="status" data-ficha-theme-status></small>
        <div class="hhr-setting-row"><label for="hhr-setting-text-size">Tamaño de letra de la ficha</label>
          <select id="hhr-setting-text-size" class="hhr-center-select" disabled></select></div>
        <small role="status" data-text-size-status></small>
        <div class="hhr-setting-row"><label for="hhr-setting-plan-hours">Horas por página en Plan de tratamiento</label>
          <select id="hhr-setting-plan-hours" class="hhr-center-select" disabled></select></div>
        <small role="status" data-plan-hours-status></small>
        <label class="hhr-setting-row"><span>Contraer barra a HHR</span><input type="checkbox" data-setting="collapsed"></label>
        <label class="hhr-setting-row"><span>Entrega de turno en Gestión de cuidados</span><input type="checkbox" data-setting="handoff" disabled></label>
        <small role="status" data-handoff-status></small>
        <label class="hhr-setting-row"><span>Pautas clínicas en Evolución</span><input type="checkbox" data-checklist-enabled disabled></label>
        <small role="status" data-checklist-status></small>
      </div></div>
      <div class="hhr-center-content" role="tabpanel" aria-labelledby="hhr-settings-speed-tab" hidden></div>`;
    const tabs = [...main.querySelectorAll('.hhr-settings-tabs [role="tab"]')];
    const panels = [...main.querySelectorAll('[role="tabpanel"]')];
    const showSpeed = globalThis.HhrEloisaSpeed.mountPanel(panels[1], speedTiming, globalThis.HhrExtensionCost);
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
    showRelease(main.querySelector('[data-release-status]'));
    const theme = main.querySelector('#hhr-setting-ficha-theme');
    const themes = globalThis.HhrFichaThemes;
    for (const [id, title] of themes.choices()) theme.add(new Option(title, id));
    theme.value = root.dataset.fichaTheme || 'off';
    theme.disabled = !root.dataset.fichaTheme;
    theme.addEventListener('change', async () => {
      const message = main.querySelector('[data-ficha-theme-status]');
      theme.disabled = true;
      message.textContent = '';
      try { await themes.save(theme.value); }
      catch { theme.value = root.dataset.fichaTheme; message.textContent = 'No se pudo guardar la vista.'; }
      finally { theme.disabled = false; }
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
        planHours.add(new Option(value === 'auto' ? 'Automática, según la ventana (' + hoursPreference.fit(window.innerWidth) + ')' : value + ' horas', String(value)));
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
    const checklist = main.querySelector('[data-checklist-enabled]');
    const checklistStatus = main.querySelector('[data-checklist-status]');
    const checklistKey = 'hhr-clinical-checklists-enabled';
    chrome.storage.local.get(checklistKey).then(stored => {
      checklist.checked = stored[checklistKey] === true;
      checklist.disabled = false;
    }).catch(() => { checklistStatus.textContent = 'No se pudo leer el ajuste de pautas.'; });
    checklist.addEventListener('change', async () => {
      checklist.disabled = true;
      try { await chrome.storage.local.set({ [checklistKey]: checklist.checked }); checklistStatus.textContent = ''; }
      catch { checklist.checked = !checklist.checked; checklistStatus.textContent = 'No se pudo guardar el ajuste de pautas.'; }
      finally { checklist.disabled = false; }
    });
    const handoff = globalThis.HhrNursingHandoffPreference;
    const checkbox = main.querySelector('[data-setting="handoff"]');
    const status = main.querySelector('[data-handoff-status]');
    const refreshHandoff = () => { checkbox.checked = handoff.get(); };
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
