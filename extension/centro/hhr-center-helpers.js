/**
 * Shared Centro HHR helpers: patient/episode identity bar (HhrCenterPatientContext),
 * in-memory request drafts (HhrRequestDrafts), and session read recovery (HhrReadRecovery).
 */
(() => {
  'use strict';

  // --- Patient & episode identity context ---
  const set = (root, { encId = '', patient = null, bulk = false } = {}) => {
    root.dataset.hhrContextEncounter = bulk ? '' : String(encId || '');
    const bar = root.querySelector('.hhr-center-patientbar');
    if (!bar) return;
    const hideInRecipes = root.dataset.activeModule === 'recipes';
    bar.hidden = Boolean(bulk || !encId || hideInRecipes);
    bar.querySelector('.hhr-patientbar-tag').textContent = bulk ? 'Ámbito' : 'Paciente';
    bar.querySelector('.hhr-patientbar-name').textContent = bulk ? 'Hospitalizados' :
      patient?.name || (encId ? 'Identificando paciente…' : 'Sin paciente seleccionado');
    bar.querySelector('.hhr-patientbar-meta').textContent = bulk ? 'Impresión por lote' :
      [patient?.formattedRun || patient?.run, patient?.bed, patient?.service].filter(Boolean).join(' · ');
    if (bulk || !encId) {
      bar.querySelector('.hhr-patientbar-route').hidden = true;
      globalThis.HhrLabRequestPatient?.syncDetails?.(root);
    }
  };
  const refreshRoute = (root, routeId) => {
    const badge = root.querySelector('.hhr-patientbar-route');
    if (!badge) return;
    const selected = root.dataset.hhrContextEncounter;
    const mismatch = Boolean(selected && routeId && selected !== String(routeId));
    badge.hidden = !mismatch;
    const bar = root.querySelector('.hhr-center-patientbar');
    if (bar && root.dataset.activeModule === 'recipes') bar.hidden = !mismatch;
    globalThis.HhrLabRequestPatient?.syncDetails?.(root);
  };
  const setOrderEpisode = (root, encId) => {
    root.dataset.hhrContextEncounter = String(encId || '');
    refreshRoute(root, (globalThis.HhrClinicalFormatters || globalThis.HhrPrescriptionPrint)?.resolveEncounterId(window.location.href));
  };
  const prepare = (root, { encId, currentRouteEncounterId }) => {
    root.dataset.selectedEncounterId = encId || '';
    set(root, { encId });
    refreshRoute(root, currentRouteEncounterId());
  };
  globalThis.HhrCenterPatientContext = Object.freeze({ set, prepare, refreshRoute, setOrderEpisode });

  // --- Request drafts (live only on the open Centro HHR root, never in browser storage) ---
  const checkpoint = root => {
    root.__hhrDraftCheckpoint?.();
    root.__hhrDraftCleanup?.();
    delete root.__hhrDraftCheckpoint;
    delete root.__hhrDraftCleanup;
  };
  const attachDrafts = ({ root, main, kind, encId, capture, restore, isManual, fieldForEvent }) => {
    const drafts = root.__hhrRequestDrafts ||= new Map();
    const key = kind + ':' + String(encId || 'manual');
    let confirmedPatient = '';
    const edits = new Map();
    const markEdited = (field = '*') => {
      const path = Array.isArray(field) ? field : [field];
      edits.set(JSON.stringify(path), path);
    };
    const onEdit = event => {
      const field = fieldForEvent ? fieldForEvent(event) : '*';
      if (field) markEdited(field);
    };
    const merge = (saved, pending) => {
      if (edits.has('["*"]')) return structuredClone(pending);
      const merged = structuredClone(saved);
      edits.forEach(path => {
        let target = merged, source = pending;
        path.slice(0, -1).forEach(seg => { target = target[seg] ||= {}; source = source[seg]; });
        const lastKey = path.at(-1); target[lastKey] = structuredClone(source[lastKey]);
      });
      return merged;
    };
    main.addEventListener('input', onEdit, true); main.addEventListener('change', onEdit, true);
    const save = () => {
      // First-visit edits stay pending; existing bindings must match a fresh confirmation.
      const previous = drafts.get(key);
      const identity = confirmedPatient || previous?.patientId || '';
      if (!main.isConnected || (!confirmedPatient && !edits.size)) return;
      const current = capture();
      drafts.set(key, { patientId: identity, value: confirmedPatient || !previous ? structuredClone(current) : merge(previous.value, current) });
    };
    root.__hhrDraftCheckpoint = save;
    root.__hhrDraftCleanup = () => { main.removeEventListener('input', onEdit, true); main.removeEventListener('change', onEdit, true); };
    const confirm = (patientId, actorId = '') => {
      if (!main.isConnected || root.__hhrDraftCheckpoint !== save) return;
      if (!patientId) return;
      const identity = JSON.stringify([String(patientId), String(actorId)]);
      if (confirmedPatient === identity) return;
      const previous = drafts.get(key);
      if (previous && (!previous.patientId || previous.patientId === identity)) {
        const value = merge(previous.value, capture()); restore(value);
        drafts.set(key, { patientId: identity, value: structuredClone(value) });
      }
      else if (previous) drafts.delete(key);
      confirmedPatient = identity;
    };
    const confirmManual = () => confirm('manual:' + String(encId || ''));
    const previous = drafts.get(key);
    if (previous && isManual?.(previous.value)) confirmManual();
    return Object.freeze({ confirm, confirmManual, markEdited });
  };
  globalThis.HhrRequestDrafts = Object.freeze({ checkpoint, attach: attachDrafts });

  // --- Contextual recovery for read/preview failures (never receives write or print callbacks) ---
  const isSessionFailure = response => {
    const code = String(response?.errorCode || response?.code || '').toLowerCase();
    const message = String(response?.error || response?.message || '');
    return response?.requiresLogin === true || response?.state === 'requires-session' ||
      ['session_required', 'session_expired'].includes(code) || response?.status === 401 ||
      /\bHTTP\s*401\b|sin (?:token|sesi[oó]n)|(?:inicia|iniciar|inicie) sesi[oó]n|sesi[oó]n[^.]*?(?:venci[oó]|vencida|expir)/i.test(message);
  };
  const ready = report => report?.fichaMedico?.status === 'ready' && report.fichaMedico.reason === 'connected';
  const attachRecovery = ({ root, host, response, isCurrent, retry, sendMessage, runtimeMessages }) => {
    host.__hhrReadRecovery?.dispose();
    if (!isSessionFailure(response)) return null;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'hhr-center-action hhr-read-reconnect';
    button.textContent = 'Reconectar y continuar';
    const feedback = document.createElement('span');
    feedback.className = 'hhr-read-reconnect-feedback'; feedback.setAttribute('role', 'status');
    const lineBreak = document.createElement('br');
    host.append(lineBreak, button, feedback);
    let disposed = false, checking = false, pending = false;
    const sourceUrl = window.location.href;
    const current = () => !disposed && root.isConnected && root.contains(host) && button.parentNode === host &&
      window.location.href === sourceUrl && isCurrent();
    let stopObserving = () => {};
    const dispose = () => {
      disposed = true; stopObserving(); lineBreak.remove(); button.remove(); feedback.remove();
      if (host.__hhrReadRecovery?.dispose === dispose) delete host.__hhrReadRecovery;
    };
    const checkCurrent = () => { if (!current()) dispose(); };
    stopObserving = globalThis.HhrDomObserverHub?.watchElement
      ? globalThis.HhrDomObserverHub.watchElement(root, checkCurrent, { childList: true, subtree: true })
      : (() => {
        const observer = new MutationObserver(checkCurrent);
        observer.observe(root, { childList: true, subtree: true });
        return () => observer.disconnect();
      })();
    button.addEventListener('click', async () => {
      if (pending || !current()) return;
      pending = true; button.disabled = true; feedback.textContent = ' Comprobando conexión…';
      try {
        const result = await sendMessage({ type: checking ? runtimeMessages.EXTENSION_HEALTH_REQUEST : runtimeMessages.CONNECTION_REPAIR_REQUEST });
        if (!current()) return;
        const report = checking ? result : result?.report;
        if (ready(report)) {
          dispose(); await retry(); return;
        }
        checking = Boolean(result?.opened) || checking;
        feedback.textContent = result?.requiresLogin || checking
          ? ' Inicia sesión en la pestaña oficial y vuelve aquí para continuar.'
          : ' ' + (result?.message || result?.error || 'No se pudo verificar la conexión. Reintenta.');
        button.textContent = checking ? 'Continuar' : 'Reconectar y continuar';
      } catch (_error) {
        if (current()) feedback.textContent = ' La extensión no respondió. Reintenta.';
      } finally {
        pending = false; if (current()) button.disabled = false;
      }
    });
    host.__hhrReadRecovery = { dispose };
    return host.__hhrReadRecovery;
  };
  globalThis.HhrReadRecovery = Object.freeze({ isSessionFailure, attach: attachRecovery });
})();
