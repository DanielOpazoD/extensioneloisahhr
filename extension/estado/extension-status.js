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
  const ACTIVE_THEMES = new Set(['compact', 'balanced', 'reading']);
  const normalizeTheme = value => (ACTIVE_THEMES.has(value) ? value : 'off');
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
    let currentTheme = 'off';
    void storage.local.get(THEME_KEY).then(stored => {
      currentTheme = normalizeTheme(stored?.[THEME_KEY]);
      paintMode(currentTheme);
    }).catch(() => paintMode('off'));
    storage.onChanged?.addListener?.((changes, area) => {
      if (area !== 'local' || !Object.hasOwn(changes, THEME_KEY)) return;
      currentTheme = normalizeTheme(changes[THEME_KEY].newValue);
      paintMode(currentTheme);
    });
    modeToggle.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      modeToggle.disabled = true;
      try {
        const stored = await storage.local.get([THEME_KEY, BEFORE_KEY]);
        const current = normalizeTheme(stored?.[THEME_KEY]);
        if (current !== 'off') {
          await storage.local.set({ [BEFORE_KEY]: current, [THEME_KEY]: 'off' });
          currentTheme = 'off';
        } else {
          const restored = ACTIVE_THEMES.has(stored?.[BEFORE_KEY]) ? stored[BEFORE_KEY] : 'compact';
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

  // Latest GitHub Release check.
  const releaseStatus = document.getElementById('release-status');
  const updateDownload = document.getElementById('update-download');
  const retryRelease = document.getElementById('retry-release');
  if (releaseStatus && updateDownload && retryRelease && manifest) {
    const releases = 'https://api.github.com/repos/DanielOpazoD/extensioneloisahhr/releases/latest';
    const downloads = 'https://github.com/DanielOpazoD/extensioneloisahhr/releases/download/';
    const showRelease = (state, label) => {
      releaseStatus.dataset.state = state;
      releaseStatus.textContent = label;
      retryRelease.hidden = state !== 'error';
      updateDownload.hidden = state !== 'available';
    };
    const checkRelease = async () => {
      showRelease('checking', 'Comprobando versión…');
      try {
        const response = await fetch(releases, {
          credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) throw new Error('Release unavailable');
        const release = await response.json();
        const match = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name);
        if (!match || release.draft || release.prerelease) throw new Error('Invalid release');
        const published = match[1];
        const prefix = 'eloisa-extension-' + published + '-';
        const names = release.assets.filter(asset => asset.state === 'uploaded').map(asset => asset.name);
        const zip = names.find(name => name.startsWith(prefix) && /^[a-f0-9]{12}\.zip$/.test(name.slice(prefix.length)));
        if (!zip) throw new Error('Package unavailable');

        const latest = published.split('.').map(Number);
        const installed = manifest.version.split('.').map(Number);
        const difference = latest.map((value, i) => value - installed[i]).find(value => value !== 0) || 0;
        const build = globalThis.HhrExtensionBuildIdentity.withIdentity(manifest).buildId;
        const differentBuild = difference === 0 && build && !zip.startsWith(prefix + build.slice(0, 12) + '.');
        if (difference > 0 || differentBuild) {
          updateDownload.href = downloads + release.tag_name + '/' + zip;
          updateDownload.target = '_blank';
          updateDownload.rel = 'noreferrer';
          showRelease('available', differentBuild ? 'El paquete publicado es distinto' : 'Disponible v' + published);
        } else if (difference < 0) {
          showRelease('ahead', 'Versión local más reciente');
        } else {
          showRelease('current', build ? 'Actualizada' : 'Versión al día · paquete sin verificar');
        }
      } catch {
        showRelease('error', 'No se pudo comprobar');
      }
    };
    retryRelease.addEventListener('click', checkRelease);
    void checkRelease();
  }

  // Service-worker liveness probe.
  const workerStatus = document.getElementById('worker-status');
  if (workerStatus) {
    const runtime = typeof chrome !== 'undefined' ? chrome.runtime : null;
    const failed = () => {
      workerStatus.dataset.state = 'error';
      workerStatus.textContent =
        'El worker no responde. Recarga este puente en chrome://extensions; si persiste, desactívalo y actívalo.';
    };
    if (!runtime?.sendMessage) {
      failed();
    } else {
      let timeout;
      Promise.race([
        Promise.resolve().then(() => runtime.sendMessage({ type: 'RAYEN_EXTENSION_RUNTIME_CONTEXT_REQUEST' })),
        new Promise((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('worker_timeout')), 5_000);
        }),
      ]).then(response => {
        if (response?.version !== runtime.getManifest().version || !response?.runtimeGeneration) {
          failed();
          return;
        }
        workerStatus.dataset.state = 'ready';
        workerStatus.textContent = 'Worker operativo · comprueba las sesiones de Ficha y Camas en HHR.';
      }).catch(failed).finally(() => clearTimeout(timeout));
    }
  }

  // 0-PHI technical diagnostic copy button.
  const copyDiagnostic = document.getElementById('copy-diagnostic');
  const diagnosticFeedback = document.getElementById('diagnostic-feedback');
  if (copyDiagnostic && diagnosticFeedback) {
    const showDiag = (message, isError = false) => {
      diagnosticFeedback.textContent = message;
      diagnosticFeedback.dataset.state = isError ? 'error' : 'ok';
      diagnosticFeedback.hidden = false;
    };
    const requestDiagnostic = () => {
      const runtime = typeof chrome !== 'undefined' ? chrome.runtime : null;
      if (!runtime?.sendMessage) return Promise.reject(new Error('worker_unavailable'));
      let timer;
      return Promise.race([
        Promise.resolve().then(() => runtime.sendMessage({ type: 'RAYEN_EXTENSION_DIAGNOSTIC_REQUEST' })),
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('diagnostic_timeout')), 5_000);
        }),
      ]).finally(() => clearTimeout(timer));
    };
    copyDiagnostic.addEventListener('click', async () => {
      if (copyDiagnostic.disabled) return;
      copyDiagnostic.disabled = true;
      try {
        const response = await requestDiagnostic();
        if (!response?.ok || typeof response.text !== 'string' || !response.text.trim()) {
          showDiag('No se pudo obtener el diagnóstico del worker.', true);
          return;
        }
        if (!navigator.clipboard?.writeText) {
          showDiag('El portapapeles no está disponible en esta ventana.', true);
          return;
        }
        await navigator.clipboard.writeText(response.text);
        showDiag('Diagnóstico técnico copiado (sin datos de pacientes).');
      } catch {
        showDiag('No se pudo copiar el diagnóstico técnico.', true);
      } finally {
        copyDiagnostic.disabled = false;
      }
    });
  }

  // Unknown Eloísa Resumen sections reported by ficha/hhr-ficha-section-report.js (0-PHI ids only).
  const sectionsEl = document.getElementById('eloisa-sections');
  if (sectionsEl && storage?.local) {
    const KEY = 'hhr-eloisa-unknown-sections-v1';
    void Promise.resolve(storage.local.get(KEY)).then(bag => {
      const saved = bag?.[KEY] || {};
      const ids = Object.keys(saved).sort((a, b) =>
        String(saved[b].last).localeCompare(String(saved[a].last)) || a.localeCompare(b)
      );
      if (!ids.length) return;
      const day = value => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('-') : '');
      sectionsEl.append(`Eloísa mostró ${ids.length === 1 ? 'una sección' : ids.length + ' secciones'} que la extensión aún no conoce: `);
      ids.forEach((id, index) => {
        const code = document.createElement('code');
        code.textContent = id;
        sectionsEl.append(...(index ? [', ', code] : [code]));
      });
      const last = day(saved[ids[0]].last);
      sectionsEl.append(last ? `. Vista por última vez el ${last}.` : '.');
      sectionsEl.hidden = false;
    }).catch(() => {});
  }
})();
