/**
 * Syslab login popup, session browsing-context transport, PDF filenames, and bundled PDF downloads.
 *
 * A clinician may already have an authenticated Syslab tab open. Prefer that first-party session
 * and fall back to the extension offscreen context when no connected tab exists. No cookies or
 * credentials cross this boundary.
 */
(function (root) {
  'use strict';

  const LOGIN_PAGE = 'syslab-login.html';

  const create = dependencies => {
    const chromeApi = dependencies && dependencies.chrome;
    if (
      !chromeApi ||
      !chromeApi.runtime ||
      typeof chromeApi.runtime.getURL !== 'function' ||
      !chromeApi.tabs ||
      typeof chromeApi.tabs.query !== 'function' ||
      typeof chromeApi.tabs.update !== 'function' ||
      !chromeApi.windows ||
      typeof chromeApi.windows.create !== 'function' ||
      typeof chromeApi.windows.update !== 'function'
    ) {
      throw new Error('No se pudo inicializar la ventana de acceso a Syslab.');
    }

    const open = async () => {
      const url = chromeApi.runtime.getURL(LOGIN_PAGE);
      const existingTabs = await chromeApi.tabs.query({ url });
      const existing = (Array.isArray(existingTabs) ? existingTabs : []).find(tab =>
        Number.isInteger(tab && tab.id)
      );

      if (existing) {
        await chromeApi.tabs.update(existing.id, { active: true });
        if (Number.isInteger(existing.windowId)) {
          await chromeApi.windows.update(existing.windowId, { focused: true });
        }
        return { ok: true, opened: true, reused: true };
      }

      await chromeApi.windows.create({
        url,
        type: 'popup',
        width: 720,
        height: 230,
        focused: true,
      });
      return { ok: true, opened: true, reused: false };
    };

    return Object.freeze({ open });
  };

  const register = dependencies => {
    const chromeApi = dependencies && dependencies.chrome;
    const messageContract = dependencies && dependencies.messageContract;
    if (
      !chromeApi ||
      !chromeApi.runtime ||
      !chromeApi.runtime.onMessage ||
      typeof chromeApi.runtime.onMessage.addListener !== 'function' ||
      !messageContract ||
      typeof messageContract.createRuntimeRouter !== 'function' ||
      !messageContract.types
    ) {
      throw new Error('No se pudo registrar la ventana de acceso a Syslab.');
    }
    const loginWindow = create({ chrome: chromeApi });
    const type = messageContract.types.SYSLAB_LOGIN_OPEN_REQUEST;
    chromeApi.runtime.onMessage.addListener(
      messageContract.createRuntimeRouter({
        [type]: Object.freeze({
          handle: () => loginWindow.open(),
          fallback: 'No se pudo abrir el acceso a Syslab.',
        }),
      })
    );
  };

  root.HhrSyslabLoginWindow = Object.freeze({ create, register });
  if (root.chrome && root.HhrRayenMessageContract) {
    root.HhrSyslabLoginWindow.register({
      chrome: root.chrome,
      messageContract: root.HhrRayenMessageContract,
    });
  }
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';

  const SYSLAB_TAB_PATTERN = 'http://10.4.69.90/syslab/*';
  const STATUS_MESSAGE = Object.freeze({ type: 'RAYEN_SYSLAB_STATUS' });
  const TAB_MISSING = /no tab with id/i;
  const RECEIVER_MISSING = /could not establish connection|receiving end does not exist/i;
  const FALLBACK_ERROR_CODES = new Set([
    'SYSLAB_VISIBLE_TAB_UNAVAILABLE',
    'SYSLAB_VISIBLE_RECEIVER_UNAVAILABLE',
  ]);

  const create = dependencies => {
    const { chrome: chromeApi, withTimeout, sendToOffscreen, delay } = dependencies || {};
    if (
      !chromeApi || typeof withTimeout !== 'function' ||
      typeof sendToOffscreen !== 'function' || typeof delay !== 'function'
    ) {
      throw new Error('No se pudo inicializar el transporte de sesión Syslab.');
    }

    const sendToTab = (tabId, message, timeoutMs) => withTimeout(
      chromeApi.tabs.sendMessage(tabId, message),
      timeoutMs,
      'La pestaña de Syslab demoró demasiado en responder.'
    );

    const visibleSessions = async () => {
      if (typeof chromeApi.tabs.query !== 'function' || typeof chromeApi.tabs.sendMessage !== 'function') {
        return [];
      }
      let tabs;
      try {
        tabs = await chromeApi.tabs.query({ url: SYSLAB_TAB_PATTERN });
      } catch (_error) {
        return [];
      }
      const sessions = await Promise.all((Array.isArray(tabs) ? tabs : []).map(async tab => {
        if (!Number.isInteger(tab && tab.id)) return null;
        try {
          const status = await sendToTab(tab.id, STATUS_MESSAGE, 1_500);
          return status && status.bridgeId ? { tabId: tab.id, status } : null;
        } catch (_error) {
          // A tab may be navigating or may predate the current extension version.
          return null;
        }
      }));
      return sessions.filter(Boolean);
    };

    const resolveOffscreen = async ({ timeoutMs = 8_000, statusMessage = STATUS_MESSAGE } = {}) => {
      const deadline = Date.now() + timeoutMs;
      let status;
      let lastError = 'La sesión interna de Syslab todavía no está disponible.';
      while (Date.now() < deadline) {
        try {
          status = await sendToOffscreen(
            statusMessage,
            Math.min(4_000, Math.max(250, deadline - Date.now()))
          );
          if (status && status.bridgeId && !status.error) break;
          lastError = String(status && status.error || lastError);
        } catch (error) {
          lastError = String((error && error.message) || error);
        }
        await delay(350);
      }
      if (!status || !status.bridgeId || status.error) throw new Error(lastError);
      return { kind: 'offscreen', status };
    };

    const resolve = async ({ offscreenTimeoutMs = 8_000, statusMessage = STATUS_MESSAGE } = {}) => {
      const connectedVisible = (await visibleSessions()).filter(
        session => !session.status.error && session.status.loginRequired === false
      );
      const visible = connectedVisible.find(session =>
        /\/(?:aplicacion|parbusqueRut)\.php(?:[?#]|$)/i.test(String(session.status.url || ''))
      ) || connectedVisible[0];
      if (visible) {
        return {
          kind: 'visible-tab',
          tabId: visible.tabId,
          status: visible.status,
        };
      }
      return resolveOffscreen({ timeoutMs: offscreenTimeoutMs, statusMessage });
    };

    const unavailableTabError = error => {
      const failure = new Error(String((error && error.message) || error));
      failure.code = TAB_MISSING.test(failure.message)
        ? 'SYSLAB_VISIBLE_TAB_UNAVAILABLE'
        : 'SYSLAB_VISIBLE_RECEIVER_UNAVAILABLE';
      return failure;
    };

    const send = async (session, message, timeoutMs) => {
      if (session.kind !== 'visible-tab') return sendToOffscreen(message, timeoutMs);
      try {
        return await sendToTab(session.tabId, message, timeoutMs);
      } catch (error) {
        const messageText = String((error && error.message) || error);
        if (!TAB_MISSING.test(messageText) && !RECEIVER_MISSING.test(messageText)) throw error;
        throw unavailableTabError(error);
      }
    };

    const withVisibleFallback = async (session, operation, { timeoutMs = 8_000 } = {}) => {
      try {
        return await operation(session);
      } catch (error) {
        if (session.kind !== 'visible-tab' || !FALLBACK_ERROR_CODES.has(error && error.code)) {
          throw error;
        }
        return operation(await resolveOffscreen({ timeoutMs }));
      }
    };

    const sendWithVisibleFallback = (session, message, timeoutMs) => withVisibleFallback(
      session,
      current => send(current, message, timeoutMs),
      { timeoutMs }
    );

    const waitAfterNavigation = async (session, previousBridgeId, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      let lastError = 'La sesión de Syslab todavía no está disponible.';
      let lastFailure = null;
      while (Date.now() < deadline) {
        try {
          const status = await send(session, STATUS_MESSAGE, 4_000);
          if (status && status.bridgeId && status.bridgeId !== previousBridgeId) {
            return { ...session, status };
          }
        } catch (error) {
          if (error && error.code === 'SYSLAB_VISIBLE_TAB_UNAVAILABLE') throw error;
          if (error && error.code === 'SYSLAB_VISIBLE_RECEIVER_UNAVAILABLE') {
            lastFailure = error;
          }
          lastError = String((error && error.message) || error);
        }
        await delay(350);
      }
      if (lastFailure) throw lastFailure;
      throw new Error(lastError);
    };

    const unavailableSession = message => ({ ok: true, status: 'unavailable', connected: false, message });

    const currentSession = async ({ verifyNetwork = false } = {}) => {
      try {
        const statusMessage = verifyNetwork ? { ...STATUS_MESSAGE, verifyNetwork: true } : STATUS_MESSAGE;
        const session = await resolve({
          offscreenTimeoutMs: verifyNetwork ? 3_500 : 8_000,
          statusMessage,
        });
        const bridge = verifyNetwork && session.kind !== 'offscreen'
          ? await send(session, statusMessage, 2_500)
          : session.status;
        if (!bridge || bridge.error) {
          return unavailableSession(String(bridge && bridge.error || 'La sesión interna de Syslab no responde.'));
        }
        const connected = !bridge.loginRequired;
        return {
          ok: true,
          status: connected ? 'ready' : 'login-required',
          connected,
          ...(verifyNetwork ? { networkVerified: bridge.networkVerified === true } : {}),
          loginRequired: !connected,
          message: connected
            ? session.kind === 'visible-tab'
              ? 'Sesión de Syslab activa en Chrome.'
              : 'Sesión de Syslab activa.'
            : 'Syslab requiere iniciar sesión.',
        };
      } catch (_error) {
        return unavailableSession('No se pudo conectar con Syslab en la red local.');
      }
    };

    return Object.freeze({
      resolve,
      resolveOffscreen,
      send,
      sendWithVisibleFallback,
      withVisibleFallback,
      waitAfterNavigation,
      currentSession,
    });
  };

  root.HhrSyslabSessionTransport = Object.freeze({ create });
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';

  const cleanPart = (value, fallback) => {
    const printable = [...String(value || '')]
      .filter(character => {
        const code = character.charCodeAt(0);
        return code > 31 && code !== 127;
      })
      .join('');
    return printable
      .normalize('NFC')
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s-]+|[.\s-]+$/g, '') || fallback;
  };

  const normalizeDate = value => {
    const text = String(value || '').trim();
    const dayFirst = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
    const yearFirst = text.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
    const parts = dayFirst
      ? { day: dayFirst[1], month: dayFirst[2], year: dayFirst[3] }
      : yearFirst
        ? { day: yearFirst[3], month: yearFirst[2], year: yearFirst[1] }
        : null;
    if (!parts) return null;
    const day = parts.day.padStart(2, '0');
    const month = parts.month.padStart(2, '0');
    return { key: `${parts.year}-${month}-${day}`, label: `${day}-${month}-${parts.year}` };
  };

  const dateLabel = exams => {
    const dates = new Map();
    exams.forEach(exam => {
      const date = normalizeDate(exam && exam.date);
      if (date) dates.set(date.key, date.label);
    });
    const ordered = [...dates.entries()].sort(([left], [right]) => left.localeCompare(right));
    if (!ordered.length) return 'sin fecha';
    if (ordered.length === 1) return ordered[0][1];
    return `${ordered[0][1]} a ${ordered[ordered.length - 1][1]}`;
  };

  const build = ({ exams, rutDisplay }) => {
    const list = Array.isArray(exams) ? exams : [];
    const patientName = (list.find(exam => String(exam && exam.patientName || '').trim()) || {})
      .patientName;
    const base = [
      `Laboratorio HHR ${dateLabel(list)}`,
      cleanPart(patientName, 'Paciente'),
      cleanPart(rutDisplay, 'RUT no informado'),
    ].join(', ');
    return `${base.slice(0, 190).trim()}.pdf`;
  };

  root.HhrSyslabPdfFilename = Object.freeze({ build });
})(typeof self !== 'undefined' ? self : globalThis);

(function (root) {
  'use strict';

  const MAX_SELECTED_EXAMS = 24;
  const BRIDGE_TIMEOUT_MS = 35_000;
  const REPORT_TIMEOUT_MS = 90_000;
  const BUNDLE_TIMEOUT_MS = 8 * 60_000;
  const emitProgress = (onProgress, progress) =>
    Promise.resolve(typeof onProgress === 'function' ? onProgress(progress) : undefined);
  const create = dependencies => {
    const { pdfFilename, pdfLib, pdfOperations, downloadPdfBuffer, normalizeRutBody } = dependencies || {};
    const hasPdfOps = Boolean(
      pdfOperations &&
      typeof pdfOperations.countPages === 'function' &&
      typeof pdfOperations.mergeBase64Pdfs === 'function'
    );
    if (
      !pdfFilename || typeof pdfFilename.build !== 'function' ||
      (!hasPdfOps && (!pdfLib || !pdfLib.PDFDocument)) ||
      typeof downloadPdfBuffer !== 'function' ||
      typeof normalizeRutBody !== 'function'
    ) {
      throw new Error('No se pudo inicializar la descarga PDF de Syslab.');
    }

    const base64ToBytes = value => {
      const encoded = String(value || '').replace(/\s/g, '');
      if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        throw new Error('Syslab devolvió un PDF no válido.');
      }
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return bytes;
    };

    const download = async ({
      batch,
      exams,
      session,
      sessionTransport,
      reportTimeoutMs,
      rutDisplay,
      onProgress,
    }) => {
      const output = hasPdfOps ? null : await pdfLib.PDFDocument.create();
      const validatedBase64s = [];
      let pageCount = 0;
      const deadline = Date.now() + BUNDLE_TIMEOUT_MS;
      for (let index = 0; index < exams.length; index += 1) {
        const exam = exams[index];
        await emitProgress(onProgress, {
          phase: 'validating',
          completed: index,
          total: exams.length,
          pageCount,
        });
        const remainingMs = Math.max(1_000, deadline - Date.now());
        const link = batch.linksByExamId && batch.linksByExamId[exam.id];
        if (!link) return { error: 'La búsqueda vigente no contiene todos los informes requeridos.' };
        let validation;
        try {
          validation = await sessionTransport.sendWithVisibleFallback(
            session,
            {
              type: 'RAYEN_SYSLAB_VALIDATE_REPORT',
              rutBody: batch.rutBody,
              examId: exam.id,
              date: exam.date,
              link,
            },
            Math.min(reportTimeoutMs, remainingMs)
          );
        } catch (error) {
          return {
            error: 'No se pudo validar uno de los informes en Syslab: ' +
              String((error && error.message) || error),
          };
        }
        if (
          !validation || validation.error ||
          normalizeRutBody(validation.rutBody) !== batch.rutBody ||
          !String(validation.pdfBase64 || '')
        ) {
          return {
            error: validation && validation.error ||
              'Uno de los informes no corresponde al RUN solicitado.',
          };
        }
        try {
          if (hasPdfOps) {
            if (Number.isInteger(validation.pageCount) && validation.pageCount > 0) {
              pageCount += validation.pageCount;
            } else {
              base64ToBytes(validation.pdfBase64);
              pageCount += await pdfOperations.countPages(validation.pdfBase64);
            }
            validatedBase64s.push(validation.pdfBase64);
          } else {
            const source = await pdfLib.PDFDocument.load(base64ToBytes(validation.pdfBase64));
            const pages = await output.copyPages(source, source.getPageIndices());
            pages.forEach(page => output.addPage(page));
            pageCount = output.getPageCount();
          }
          await emitProgress(onProgress, {
            phase: 'validating',
            completed: index + 1,
            total: exams.length,
            pageCount,
          });
        } catch (_error) {
          return { error: 'Uno de los informes de Syslab no contiene un PDF válido.' };
        }
      }

      await emitProgress(onProgress, {
        phase: 'merging',
        completed: exams.length,
        total: exams.length,
        pageCount,
      });
      const mergedBuffer = hasPdfOps
        ? (await pdfOperations.mergeBase64Pdfs(validatedBase64s)).buffer
        : await output.save();
      const filename = pdfFilename.build({ exams, rutDisplay });
      await emitProgress(onProgress, {
        phase: 'downloading',
        completed: exams.length,
        total: exams.length,
        pageCount,
      });
      const downloaded = await downloadPdfBuffer({
        buffer: mergedBuffer,
        filename,
      });
      return downloaded && downloaded.ok
        ? {
            ok: true,
            downloadId: downloaded.downloadId,
            filename,
            reportCount: exams.length,
            pageCount,
          }
        : { error: downloaded && downloaded.error || 'No se pudo descargar el PDF combinado.' };
    };

    const createHandler = (
      readLabBatch,
      validateLabBatchSender,
      selectedLabExams,
      sessionTransport,
      notifyProgress
    ) => async ({ batchId, examIds, requestId, sender }) => {
      const batchResult = await readLabBatch(batchId);
      if (batchResult.error) return batchResult;
      const senderError = await validateLabBatchSender(batchResult.batch, sender);
      if (senderError) return senderError;
      const requestedIds = [
        ...new Set((Array.isArray(examIds) ? examIds : []).map(String).filter(Boolean)),
      ];
      if (requestedIds.length > MAX_SELECTED_EXAMS) {
        return { error: 'Puedes descargar como máximo 24 informes por operación.' };
      }
      const exams = selectedLabExams(batchResult.batch, requestedIds);
      if (!exams.length) {
        return { error: 'Selecciona uno o más informes vigentes de esta búsqueda.' };
      }
      let session;
      try {
        session = await sessionTransport.resolve({
          offscreenTimeoutMs: BRIDGE_TIMEOUT_MS,
        });
      } catch (_error) {
        return { error: 'La sesión de Syslab venció. Inicia sesión desde la extensión.' };
      }
      if (session.status.loginRequired) return { error: 'Syslab requiere iniciar sesión.' };

      return download({
        batch: batchResult.batch,
        exams,
        session,
        sessionTransport,
        reportTimeoutMs: REPORT_TIMEOUT_MS,
        rutDisplay: batchResult.batch.rutDisplay,
        onProgress: progress => notifyProgress && notifyProgress({
          sender,
          requestId: String(requestId || ''),
          progress,
        }),
      });
    };

    return Object.freeze({ buildFilename: pdfFilename.build, createHandler, download });
  };
  const createRuntime = ({ chrome, downloadPdfBuffer, withTimeout, offscreenCoordinator, pdfOperations }) =>
    root.HhrSyslabRuntime.create({
      chrome, offscreenCoordinator,
      labViewer: root.HhrLabViewer,
      syslabSessionTransport: root.HhrSyslabSessionTransport,
      syslabPdfBundle: create({
        pdfFilename: root.HhrSyslabPdfFilename,
        pdfLib: root.PDFLib,
        pdfOperations,
        downloadPdfBuffer,
        normalizeRutBody: root.HhrLabViewer.normalizeRutBody,
      }),
      withTimeout,
    });
  root.HhrSyslabPdfBundle = Object.freeze({ create, createRuntime });
})(typeof self !== 'undefined' ? self : globalThis);
