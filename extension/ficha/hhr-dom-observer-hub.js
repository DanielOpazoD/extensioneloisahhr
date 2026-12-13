/** Shared, ref-counted MutationObserver hub for Ficha Médico content scripts. */
(function (root) {
  'use strict';
  if (root.HhrDomObserverHub) return;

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
    } catch {
      console.error('[HHR] Error en observador DOM');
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

  // Pending DOM changes belong to subscribers already present, never to a newly opened view.
  const pending = new WeakMap();
  const flush = (observer, dispatch) => {
    const batches = pending.get(observer);
    if (!batches) return;
    pending.delete(observer);
    for (const batch of batches) dispatch(batch.records, batch.recipients);
  };
  const observe = (subs, dispatch) => new MutationObserver((records, observer) => {
    const recipients = [...subs];
    // A queued native delivery may beat the microtask below. Always drain older changes first.
    flush(observer, dispatch);
    dispatch(records, recipients);
  });
  const subscribe = (subs, sub, observer, dispatch) => {
    const records = observer?.takeRecords();
    if (records?.length) {
      if (!pending.has(observer)) {
        pending.set(observer, []);
        queueMicrotask(() => flush(observer, dispatch));
      }
      pending.get(observer).push({ records, recipients:[...subs] });
    }
    subs.add(sub);
  };

  // Channel 1: single subtree observer on document.documentElement with dynamic attributeFilter union.
  const treeSubs = new Set();
  let treeObserver = null;
  let treeTarget = null;
  let treeConfigKey = '';

  const matchesTreeSub = (sub, record) =>
    (sub.childList && record.type === 'childList') ||
    (sub.attrSet && record.type === 'attributes' && sub.attrSet.has(record.attributeName));

  const dispatchTree = (records, recipients = [...treeSubs]) => {
    for (const sub of recipients) {
      if (!sub.active) continue;
      if (sub.coalesce === 'raf') {
        if (sub.frameId !== null) continue;
        if (records.some(record => matchesTreeSub(sub, record))) deliver(sub);
        continue;
      }
      const matched = records.filter(record => matchesTreeSub(sub, record));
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
    const childList = !sorted.length || [...treeSubs].some(sub => sub.childList);
    const key = JSON.stringify([childList, sorted]);
    if (treeTarget === target && treeConfigKey === key) return;
    treeObserver ||= observe(treeSubs, dispatchTree);
    if (treeTarget !== target) treeObserver.disconnect();
    const options = sorted.length
      ? { childList, subtree: true, attributes: true, attributeFilter: sorted }
      : { childList: true, subtree: true };
    treeObserver.observe(target, options);
    treeTarget = target;
    treeConfigKey = key;
  };

  const watchTree = (callback, { childList = true, attributes = [], coalesce = 'none' } = {}) => {
    const attrSet = Array.isArray(attributes) && attributes.length ? new Set(attributes) : null;
    const sub = { callback, childList, attrSet, coalesce, active: true, frameId: null };
    subscribe(treeSubs, sub, treeObserver, dispatchTree);
    syncTree();
    return () => stopSub(treeSubs, sub, syncTree);
  };

  // Channel 2: single direct-children observer on document.body (portals, dialogs, panel disposal).
  const bodySubs = new Set();
  let bodyObserver = null;
  let bodyTarget = null;
  let bodyDeferred = false;

  const dispatchBody = (records, recipients = [...bodySubs]) => {
    for (const sub of recipients) {
      if (!sub.active || (sub.coalesce === 'raf' && sub.frameId !== null)) continue;
      deliver(sub, records);
    }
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
    bodyObserver ||= observe(bodySubs, dispatchBody);
    bodyObserver.disconnect();
    bodyObserver.observe(body, { childList: true });
    bodyTarget = body;
  };

  const watchBodyChildren = (callback, { coalesce = 'none' } = {}) => {
    const sub = { callback, coalesce, active: true, frameId: null };
    subscribe(bodySubs, sub, bodyObserver, dispatchBody);
    syncBody();
    return () => stopSub(bodySubs, sub, syncBody);
  };

  // Channel 3: single attribute observer on document.documentElement (theme, handoff toggles).
  const attrSubs = new Set();
  let attrObserver = null;
  let attrTarget = null;
  let attrConfigKey = '';

  const dispatchAttr = (records, recipients = [...attrSubs]) => {
    for (const sub of recipients) {
      if (!sub.active) continue;
      if (sub.coalesce === 'raf') {
        if (sub.frameId !== null) continue;
        if (records.some(record => record.attributeName === sub.attributeName)) deliver(sub);
        continue;
      }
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
    const key = JSON.stringify(names);
    if (attrTarget === target && attrConfigKey === key) return;
    attrObserver ||= observe(attrSubs, dispatchAttr);
    if (attrTarget !== target) attrObserver.disconnect();
    attrObserver.observe(target, { attributes: true, attributeFilter: names, attributeOldValue: true });
    attrTarget = target;
    attrConfigKey = key;
  };

  const watchRootAttribute = (attributeName, callback, { coalesce = 'none' } = {}) => {
    const sub = { attributeName, callback, coalesce, active: true, frameId: null };
    subscribe(attrSubs, sub, attrObserver, dispatchAttr);
    syncAttr();
    return () => stopSub(attrSubs, sub, syncAttr);
  };

  // Channel 4: ref-counted scoped observers per (target, configKey) so ficha modules share observers.
  const scopedTargets = new WeakMap();
  const activeScopedBuckets = new Set();

  const scopedKey = ({ childList, subtree, attributes, attributeFilter, characterData }) => {
    const attrs = Array.isArray(attributeFilter) && attributeFilter.length
      ? [...new Set(attributeFilter)].sort().join(',')
      : '';
    return `${childList ? 1 : 0}:${subtree ? 1 : 0}:${attributes ? 1 : 0}:${attrs}:${characterData ? 1 : 0}`;
  };

  const watchElement = (target, callback, {
    childList = false,
    subtree = false,
    attributes = false,
    attributeFilter = null,
    characterData = false,
    coalesce = 'none',
  } = {}) => {
    if (!target || typeof callback !== 'function') return () => {};
    const useAttrs = Boolean(attributes || (Array.isArray(attributeFilter) && attributeFilter.length));
    const filter = Array.isArray(attributeFilter) && attributeFilter.length
      ? [...new Set(attributeFilter)].sort()
      : null;
    const key = scopedKey({
      childList: Boolean(childList),
      subtree: Boolean(subtree),
      attributes: useAttrs,
      attributeFilter: filter,
      characterData: Boolean(characterData),
    });
    let byConfig = scopedTargets.get(target);
    if (!byConfig) {
      byConfig = new Map();
      scopedTargets.set(target, byConfig);
    }
    let bucket = byConfig.get(key);
    if (!bucket) {
      const subs = new Set();
      const observer = observe(subs, dispatchBody);
      const options = {
        ...(childList ? { childList: true } : {}),
        ...(subtree ? { subtree: true } : {}),
        ...(useAttrs ? { attributes: true } : {}),
        ...(filter ? { attributeFilter: filter } : {}),
        ...(characterData ? { characterData: true } : {}),
      };
      observer.observe(target, options);
      bucket = { subs, observer };
      byConfig.set(key, bucket);
      activeScopedBuckets.add(bucket);
    }
    const sub = { callback, coalesce, active: true, frameId: null };
    subscribe(bucket.subs, sub, bucket.observer, dispatchBody);
    return () => {
      if (!sub.active) return;
      sub.active = false;
      if (sub.frameId !== null) {
        cancelFrame(sub.frameId);
        sub.frameId = null;
      }
      bucket.subs.delete(sub);
      if (!bucket.subs.size) {
        bucket.observer.disconnect();
        activeScopedBuckets.delete(bucket);
        byConfig.delete(key);
      }
    };
  };

  // Channel 5: shared Rapa Nui midnight rollover watcher replacing 60-second setInterval polling.
  const DAY_TZ = 'Pacific/Easter';
  const MAX_DAY_WAIT_MS = 6 * 60 * 60 * 1000;
  const daySubs = new Set();
  let dayTimer = 0;
  let lastDayKey = '';
  let dayListening = false;

  const dayFormatterCache = new Map();
  const getDayFormatter = timeZone => {
    let fmt = dayFormatterCache.get(timeZone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      });
      dayFormatterCache.set(timeZone, fmt);
    }
    return fmt;
  };

  const calendarParts = (date, timeZone = DAY_TZ) => {
    try {
      const parts = getDayFormatter(timeZone).formatToParts(date);
      const get = type => Number(parts.find(part => part.type === type)?.value || 0);
      const y = parts.find(part => part.type === 'year')?.value || '0000';
      const m = parts.find(part => part.type === 'month')?.value || '00';
      const d = parts.find(part => part.type === 'day')?.value || '00';
      return { key: `${y}-${m}-${d}`, hour: get('hour'), minute: get('minute'), second: get('second') };
    } catch {
      const iso = date.toISOString();
      return {
        key: iso.slice(0, 10),
        hour: date.getUTCHours(),
        minute: date.getUTCMinutes(),
        second: date.getUTCSeconds(),
      };
    }
  };

  const msUntilMidnight = (now = new Date()) => {
    const { hour, minute, second } = calendarParts(now);
    const elapsedSec = hour * 3600 + minute * 60 + second;
    const remainingMs = Math.max(1000, (86400 - elapsedSec) * 1000 - now.getMilliseconds() + 1000);
    return Math.min(remainingMs, MAX_DAY_WAIT_MS);
  };

  const notifyDayChange = (force = false) => {
    if (!daySubs.size) return;
    const current = calendarParts(new Date()).key;
    if (!force && current === lastDayKey) return;
    lastDayKey = current;
    for (const sub of [...daySubs]) invoke(sub, current);
  };

  const scheduleDayTick = () => {
    clearTimeout(dayTimer);
    dayTimer = 0;
    if (!daySubs.size) return;
    dayTimer = setTimeout(() => {
      dayTimer = 0;
      notifyDayChange(false);
      scheduleDayTick();
    }, msUntilMidnight());
  };

  const onDayWake = () => {
    if (document?.hidden) return;
    notifyDayChange(false);
    scheduleDayTick();
  };

  const syncDayWatchers = () => {
    if (!daySubs.size) {
      clearTimeout(dayTimer);
      dayTimer = 0;
      if (dayListening) {
        document?.removeEventListener('visibilitychange', onDayWake);
        root.removeEventListener?.('focus', onDayWake);
        dayListening = false;
      }
      return;
    }
    if (!lastDayKey) lastDayKey = calendarParts(new Date()).key;
    if (!dayListening) {
      document?.addEventListener('visibilitychange', onDayWake);
      root.addEventListener?.('focus', onDayWake);
      dayListening = true;
    }
    if (!dayTimer) scheduleDayTick();
  };

  const watchDayChange = callback => {
    if (typeof callback !== 'function') return () => {};
    const sub = { callback, active: true, frameId: null };
    daySubs.add(sub);
    syncDayWatchers();
    return () => {
      if (!sub.active) return;
      sub.active = false;
      daySubs.delete(sub);
      syncDayWatchers();
    };
  };

  const scopedCount = () => {
    let total = 0;
    for (const bucket of activeScopedBuckets) total += bucket.subs.size;
    return total;
  };

  const stats = () => ({
    tree: treeSubs.size,
    body: bodySubs.size,
    rootAttributes: attrSubs.size,
    scoped: scopedCount(),
    dayWatchers: daySubs.size,
    activeObservers: (treeTarget ? 1 : 0) + (bodyTarget ? 1 : 0) + (attrTarget ? 1 : 0) + activeScopedBuckets.size,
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

  const EPHEMERAL_NOISE_SEL = '.MuiTouchRipple-root,.MuiTouchRipple-ripple,.MuiTooltip-popper';
  const isEphemeralNoiseNode = node => node?.nodeType === 1 && Boolean(node.matches?.(EPHEMERAL_NOISE_SEL));
  const isEphemeralNoiseRecord = record => {
    if (!record) return false;
    if (record.type === 'childList') {
      const target = record.target;
      if (target?.nodeType === 1 && target.closest?.(EPHEMERAL_NOISE_SEL)) return true;
      let sawNode = false;
      for (const node of record.addedNodes) { sawNode = true; if (!isEphemeralNoiseNode(node)) return false; }
      for (const node of record.removedNodes) { sawNode = true; if (!isEphemeralNoiseNode(node)) return false; }
      return sawNode;
    }
    if (record.type === 'attributes' && record.target?.nodeType === 1) {
      return Boolean(record.target.closest?.(EPHEMERAL_NOISE_SEL));
    }
    return false;
  };

  root.HhrDomObserverHub = Object.freeze({
    watchTree,
    watchBodyChildren,
    watchRootAttribute,
    watchElement,
    watchDayChange,
    isEphemeralNoiseRecord,
    stats,
    perf,
    resetPerf,
  });
})(typeof self !== 'undefined' ? self : globalThis);
