/** Opens fresh Eloisa documents and verifies their extension bridges without reloading old tabs. */
(function (root) {
  'use strict';

  const FICHA_MEDICO_URL = 'https://fichamedico.rayensalud.cl/';
  const GESTION_CAMAS_URL = 'https://hospitalizado.rayensalud.cl/';
  const HHR_APP_URL = 'https://hhr-hospitalizados.app/';
  const OPEN_PAGE_TARGETS = Object.freeze({
    ficha: Object.freeze({ url: FICHA_MEDICO_URL, patterns: ['https://fichamedico.rayensalud.cl/*'] }),
    camas: Object.freeze({ url: GESTION_CAMAS_URL, patterns: ['https://hospitalizado.rayensalud.cl/*'] }),
    hhr: Object.freeze({
      url: HHR_APP_URL,
      patterns: [
        'https://hhr-hospitalizados.app/*',
        'https://testinghhr.netlify.app/*',
        'https://hhr-entorno-prueba.netlify.app/*',
      ],
    }),
  });

  const create = ({
    chromeApi,
    readHealth,
    delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
    maxAttempts = 12,
    pollIntervalMs = 750,
  }) => {
    const sourceReady = source => source && source.status === 'ready' && source.reason === 'connected';
    const reportReady = report => Boolean(
      report &&
      sourceReady(report.fichaMedico) &&
      sourceReady(report.gestionCamas) &&
      sourceReady(report.hhr)
    );

    const openFreshTabs = async () => {
      const fichaMedico = await chromeApi.tabs.create({ url: FICHA_MEDICO_URL, active: true });
      const gestionCamas = await chromeApi.tabs.create({ url: GESTION_CAMAS_URL, active: false });
      return {
        fichaMedicoTabId: fichaMedico && fichaMedico.id,
        gestionCamasTabId: gestionCamas && gestionCamas.id,
      };
    };

    const repair = async () => {
      const opened = await openFreshTabs();
      let report = null;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (attempt > 0) await delay(pollIntervalMs);
        report = await readHealth({
          fichaMedicoTabIds: [opened.fichaMedicoTabId],
          gestionCamasTabIds: [opened.gestionCamasTabId],
        });
        if (reportReady(report)) {
          return {
            ok: true,
            state: 'connected',
            message: 'La conexión limpia quedó verificada en Ficha Médico, Gestión de Camas y HHR.',
            opened,
            report,
          };
        }
      }

      const sources = ['fichaMedico', 'gestionCamas'].filter(
        source => report && report[source] && report[source].reason === 'session_expired'
      );
      if (sources.length) {
        return {
          ok: false,
          state: 'requires_login',
          requiresLogin: true,
          loginSources: sources,
          message: 'Iniciar sesión nuevamente en las pestañas nuevas de Eloísa y después comprobar la conexión.',
          opened,
          report,
        };
      }
      return {
        ok: false,
        state: 'incomplete',
        message: 'Las pestañas nuevas se abrieron, pero la conexión todavía no pudo verificarse.',
        opened,
        report,
      };
    };

    const openOrFocusPage = async targetKey => {
      const spec = OPEN_PAGE_TARGETS[String(targetKey || '').trim()];
      if (!spec) return { error: 'Página no reconocida.' };
      try {
        const tabs = typeof chromeApi?.tabs?.query === 'function'
          ? await chromeApi.tabs.query({ url: spec.patterns })
          : [];
        const match = Array.isArray(tabs) && tabs.length
          ? tabs.slice().sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0))[0]
          : null;
        if (match && Number.isInteger(match.id) && typeof chromeApi?.tabs?.update === 'function') {
          if (Number.isInteger(match.windowId) && typeof chromeApi?.windows?.update === 'function') {
            await chromeApi.windows.update(match.windowId, { focused: true }).catch(() => {});
          }
          await chromeApi.tabs.update(match.id, { active: true });
          return { ok: true, focused: true, tabId: match.id };
        }
        const created = await chromeApi.tabs.create({ url: spec.url, active: true });
        return { ok: true, focused: false, tabId: created && created.id };
      } catch (error) {
        return { error: 'No se pudo abrir la página: ' + String((error && error.message) || error) };
      }
    };

    return Object.freeze({ repair, openOrFocusPage });
  };

  root.HhrConnectionRepairRuntime = Object.freeze({
    create,
    FICHA_MEDICO_URL,
    GESTION_CAMAS_URL,
  });
})(typeof self !== 'undefined' ? self : globalThis);
