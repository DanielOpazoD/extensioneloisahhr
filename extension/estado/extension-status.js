'use strict';
(() => {
  const manifest = globalThis.chrome?.runtime?.getManifest?.();
  const version = typeof manifest?.version === 'string' ? manifest.version.trim() : '';
  const buildId = globalThis.HhrExtensionBuildIdentity?.withIdentity(manifest).buildId;
  const render = (id, text, title = '') => {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = text;
    element.title = title;
  };
  render('extension-version', version ? `v${version}` : 'Abrir desde Chrome');
  render('extension-build', buildId ? `Paquete ${buildId.slice(0, 12)}` : 'Paquete sin identificador verificable', buildId);

  const THEME_KEY = 'hhr-ficha-theme-v1';
  const BEFORE_KEY = 'hhr-ficha-theme-before-original-v1';
  const modeToggle = document.getElementById('eloisa-mode-toggle');
  const modeState = document.getElementById('eloisa-mode-state');
  const modeNote = document.getElementById('eloisa-mode-note');
  const modeFeedback = document.getElementById('eloisa-mode-feedback');
  const paintMode = theme => {
    if (!modeToggle) return;
    const enabled = theme !== 'off';
    modeToggle.setAttribute('aria-checked', String(enabled));
    if (modeState) modeState.textContent = enabled ? 'ON' : 'OFF';
    if (modeNote) {
      modeNote.textContent = enabled
        ? 'Funciones activas en Eloísa, barra HHR y sincronización.'
        : 'Eloísa original sin interferencias (solo sincronización y barra HHR).';
    }
  };
  const storage = globalThis.chrome?.storage;
  if (modeToggle && storage?.local) {
    let busy = false;
    let currentTheme = 'compact';
    void storage.local.get(THEME_KEY).then(stored => {
      currentTheme = stored?.[THEME_KEY] === 'off' ? 'off' : (stored?.[THEME_KEY] || 'compact');
      paintMode(currentTheme);
    }).catch(() => paintMode('compact'));
    storage.onChanged?.addListener?.((changes, area) => {
      if (area !== 'local' || !Object.hasOwn(changes, THEME_KEY)) return;
      currentTheme = changes[THEME_KEY].newValue === 'off' ? 'off' : (changes[THEME_KEY].newValue || 'compact');
      paintMode(currentTheme);
    });
    modeToggle.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      modeToggle.disabled = true;
      try {
        const stored = await storage.local.get([THEME_KEY, BEFORE_KEY]);
        const nowOff = stored?.[THEME_KEY] === 'off';
        if (!nowOff) {
          const prev = stored?.[THEME_KEY] || 'compact';
          await storage.local.set({ [BEFORE_KEY]: prev, [THEME_KEY]: 'off' });
          currentTheme = 'off';
        } else {
          const restored = stored?.[BEFORE_KEY] && stored[BEFORE_KEY] !== 'off' ? stored[BEFORE_KEY] : 'compact';
          await storage.local.set({ [THEME_KEY]: restored });
          currentTheme = restored;
        }
        paintMode(currentTheme);
        if (modeFeedback) {
          modeFeedback.textContent = currentTheme === 'off'
            ? 'Modo OFF guardado. Recarga Eloísa (F5) para iniciar limpio sin scripts de vista.'
            : 'Modo ON guardado. Recarga Eloísa (F5) para reactivar todas las funciones.';
          modeFeedback.hidden = false;
        }
      } catch {
        if (modeFeedback) {
          modeFeedback.textContent = 'No se pudo guardar el cambio de modo.';
          modeFeedback.hidden = false;
        }
      } finally {
        busy = false;
        modeToggle.disabled = false;
      }
    });
  }

  document.getElementById('manage-extension')?.addEventListener('click', async () => {
    try {
      await chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id });
    } catch {
      const message = document.getElementById('manage-error');
      message.textContent = 'Abre chrome://extensions y apaga el interruptor de Rayen → HHR.';
      message.hidden = false;
    }
  });
  if (version) document.title = `Puente Eloísa → HHR · v${version}`;
})();
