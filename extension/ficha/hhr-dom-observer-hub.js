/** Shared, ref-counted MutationObserver hub for Ficha Médico content scripts. */
(function (root) {
  'use strict';

  const scheduleFrame = fn => (typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(fn)
    : setTimeout(fn, 0));
  const cancelFrame = id => (typeof cancelAnimationFrame === 'function'
    ? cancelAnimationFrame(id)
    : clearTimeout(id));

  const nowMs = () => root.performance?.now?.() ?? Date.now();
  let perfCallbacks = 0;
  let perfTotalMs = 0;
  let perfMaxMs = 0;

  const invoke = (sub, records) => {
    const start = nowMs();
    try {
      sub.callback(records);
    } catch (error) {
      console.error('[HHR] Error en observador DOM:', error);
    } finally {
      const elapsed = Math.max(0, nowMs() - start);
      perfCallbacks += 1;
      perfTotalMs += elapsed;
      if (elapsed > perfMaxMs) perfMaxMs = elapsed;
    }
  };

  const deliver = (sub, records) => {
    if (!sub.active) return;
    if (sub.coalesce === 'raf') {
      if (sub.frameId !== null) return;
      sub.frameId = scheduleFrame(() => {
        sub.frameId = null;
        if (!sub.active) return;
        invoke(sub);
      });
      return;
    }
    invoke(sub, records);
  };

  const stopSub = (set, sub, sync) => {
    if (!sub.active) return;
    sub.active = false;
    if (sub.frameId !== null) {
      cancelFrame(sub.frameId);
      sub.frameId = null;
    }
    set.delete(sub);
    sync();
  };

  // Channel 1: single subtree observer on document.documentElement with dynamic attributeFilter union.
  const treeSubs = new Set();
  let treeObserver = null;
  let treeTarget = null;
  let treeConfigKey = '';

  const dispatchTree = records => {
    for (const sub of [...treeSubs]) {
      const matched = records.filter(record =>
        (sub.childList && record.type === 'childList') ||
        (sub.attrSet && record.type === 'attributes' && sub.attrSet.has(record.attributeName))
      );
      if (matched.length) deliver(sub, matched);
    }
  };

  const syncTree = () => {
    if (!treeSubs.size || !document?.documentElement) {
      treeObserver?.disconnect();
      treeTarget = null;
      treeConfigKey = '';
      return;
    }
    const attrs = new Set();
    for (const sub of treeSubs) {
      if (sub.attrSet) for (const name of sub.attrSet) attrs.add(name);
    }
    const sorted = [...attrs].sort();
    const target = document.documentElement;
    const key = sorted.join(',');
    if (treeTarget === target && treeConfigKey === key) return;
    treeObserver ||= new MutationObserver(dispatchTree);
    const pending = treeObserver.takeRecords();
    treeObserver.disconnect();
    const options = sorted.length
      ? { childList: true, subtree: true, attributes: true, attributeFilter: sorted }
      : { childList: true, subtree: true };
    treeObserver.observe(target, options);
    treeTarget = target;
    treeConfigKey = key;
    if (pending.length) queueMicrotask(() => dispatchTree(pending));
  };

  const watchTree = (callback, { childList = true, attributes = [], coalesce = 'none' } = {}) => {
    const attrSet = Array.isArray(attributes) && attributes.length ? new Set(attributes) : null;
    const sub = { callback, childList, attrSet, coalesce, active: true, frameId: null };
    treeSubs.add(sub);
    syncTree();
    return () => stopSub(treeSubs, sub, syncTree);
  };

  // Channel 2: single direct-children observer on document.body (portals, dialogs, panel disposal).
  const bodySubs = new Set();
  let bodyObserver = null;
  let bodyTarget = null;
  let bodyDeferred = false;

  const dispatchBody = records => {
    for (const sub of [...bodySubs]) deliver(sub, records);
  };

  const syncBody = () => {
    if (!bodySubs.size) {
      bodyObserver?.disconnect();
      bodyTarget = null;
      return;
    }
    const body = document?.body;
    if (!body) {
      if (!bodyDeferred && typeof addEventListener === 'function') {
        bodyDeferred = true;
        addEventListener('DOMContentLoaded', () => { bodyDeferred = false; syncBody(); }, { once: true });
      }
      return;
    }
    if (bodyTarget === body) return;
    bodyObserver ||= new MutationObserver(dispatchBody);
    bodyObserver.disconnect();
    bodyObserver.observe(body, { childList: true });
    bodyTarget = body;
  };

  const watchBodyChildren = (callback, { coalesce = 'none' } = {}) => {
    const sub = { callback, coalesce, active: true, frameId: null };
    bodySubs.add(sub);
    syncBody();
    return () => stopSub(bodySubs, sub, syncBody);
  };

  // Channel 3: single attribute observer on document.documentElement (theme, handoff toggles).
  const attrSubs = new Set();
  let attrObserver = null;
  let attrTarget = null;
  let attrConfigKey = '';

  const dispatchAttr = records => {
    for (const sub of [...attrSubs]) {
      const matched = records.filter(record => record.attributeName === sub.attributeName);
      if (matched.length) deliver(sub, matched);
    }
  };

  const syncAttr = () => {
    if (!attrSubs.size || !document?.documentElement) {
      attrObserver?.disconnect();
      attrTarget = null;
      attrConfigKey = '';
      return;
    }
    const names = [...new Set([...attrSubs].map(sub => sub.attributeName))].sort();
    const target = document.documentElement;
    const key = names.join(',');
    if (attrTarget === target && attrConfigKey === key) return;
    attrObserver ||= new MutationObserver(dispatchAttr);
    const pending = attrObserver.takeRecords();
    attrObserver.disconnect();
    attrObserver.observe(target, { attributes: true, attributeFilter: names, attributeOldValue: true });
    attrTarget = target;
    attrConfigKey = key;
    if (pending.length) queueMicrotask(() => dispatchAttr(pending));
  };

  const watchRootAttribute = (attributeName, callback, { coalesce = 'none' } = {}) => {
    const sub = { attributeName, callback, coalesce, active: true, frameId: null };
    attrSubs.add(sub);
    syncAttr();
    return () => stopSub(attrSubs, sub, syncAttr);
  };

  const stats = () => ({
    tree: treeSubs.size,
    body: bodySubs.size,
    rootAttributes: attrSubs.size,
    activeObservers: (treeTarget ? 1 : 0) + (bodyTarget ? 1 : 0) + (attrTarget ? 1 : 0),
  });

  const perf = () => ({
    callbacks: perfCallbacks,
    totalMs: Math.round(perfTotalMs * 10) / 10,
    maxMs: Math.round(perfMaxMs * 10) / 10,
  });

  const resetPerf = () => {
    perfCallbacks = 0;
    perfTotalMs = 0;
    perfMaxMs = 0;
  };

  root.HhrDomObserverHub = Object.freeze({
    watchTree,
    watchBodyChildren,
    watchRootAttribute,
    stats,
    perf,
    resetPerf,
  });
})(typeof self !== 'undefined' ? self : globalThis);
