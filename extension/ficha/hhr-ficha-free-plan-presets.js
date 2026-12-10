/**
 * Shared «Planificación libre» presets model (0-PHI, DEC-149).
 * Pure validation, naming, sorting and Firestore REST serialization shared by the
 * service worker and the Plan de tratamiento bundle. No patient identifiers ever enter.
 */
(root => {
  'use strict';

  const STORAGE_KEY = 'hhr-free-plan-shared-v1';
  const LIMITS = Object.freeze({ name: 60, observation: 200, minDays: 1, maxDays: 30, maxTimes: 24, count: 40, authorName: 80, authorUid: 64 });
  const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

  function newId(random = root.crypto) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
    if (random?.getRandomValues) {
      return Array.from(random.getRandomValues(new Uint8Array(20)), b => alphabet[b & 63]).join('');
    }
    return 'fp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  const cleanText = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

  function deriveName({ name, observation, days, times }) {
    const explicit = cleanText(name, LIMITS.name);
    if (explicit) return explicit;
    const obs = cleanText(observation, LIMITS.observation);
    if (obs) {
      const sentence = obs === obs.toLocaleUpperCase('es') && /[A-ZÁÉÍÓÚÑ]{2}/.test(obs)
        ? obs.charAt(0).toLocaleUpperCase('es') + obs.slice(1).toLocaleLowerCase('es')
        : obs;
      const suffix = ` (${days} d)`;
      const maxBase = LIMITS.name - suffix.length;
      const base = sentence.length <= maxBase ? sentence : sentence.slice(0, Math.max(1, maxBase - 1)).trimEnd() + '…';
      return `${base}${suffix}`;
    }
    const list = Array.isArray(times) ? times : [];
    const preview = list.slice(0, 3).join(', ') + (list.length > 3 ? '…' : '');
    return cleanText(`${days} d · ${preview}`, LIMITS.name) || `Esquema (${days} d)`;
  }

  function normalizeTimes(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      const text = typeof item === 'string' ? item.trim() : String(item?.hhmm ?? '').trim();
      if (!TIME_RE.test(text)) return [];
      out.push(text);
      if (out.length > LIMITS.maxTimes) return [];
    }
    return out;
  }

  function normalize(input, { now = () => new Date() } = {}) {
    if (!input || typeof input !== 'object') return null;
    const id = String(input.id ?? '').trim();
    if (!ID_RE.test(id)) return null;
    const days = Math.floor(Number(input.days));
    if (!Number.isInteger(days) || days < LIMITS.minDays || days > LIMITS.maxDays) return null;
    const times = normalizeTimes(input.times);
    if (!times.length) return null;
    const observation = cleanText(input.observation, LIMITS.observation);
    const skipPast = input.skipPast !== false;
    const name = deriveName({ name: input.name, observation, days, times });
    if (!name) return null;
    const authorName = cleanText(input.authorName, LIMITS.authorName);
    const authorUid = cleanText(input.authorUid, LIMITS.authorUid);
    const instant = value => { const d = new Date(value); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
    const updatedAt = instant(input.updatedAt) || now().toISOString();
    const createdAt = instant(input.createdAt) || updatedAt;
    return {
      id, name, days, times, observation, skipPast,
      ...(authorName ? { authorName } : {}),
      ...(authorUid ? { authorUid } : {}),
      createdAt, updatedAt,
    };
  }

  const sortPresets = items => [...(Array.isArray(items) ? items : [])].sort(
    (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base' }),
  );

  function toFirestore(item) {
    const fields = {
      name: { stringValue: item.name },
      days: { integerValue: String(item.days) },
      times: { arrayValue: { values: item.times.map(t => ({ stringValue: t })) } },
      observation: { stringValue: item.observation || '' },
      skipPast: { booleanValue: Boolean(item.skipPast) },
      createdAt: { timestampValue: item.createdAt },
      updatedAt: { timestampValue: item.updatedAt },
    };
    if (item.authorName) fields.authorName = { stringValue: item.authorName };
    if (item.authorUid) fields.authorUid = { stringValue: item.authorUid };
    return { fields };
  }

  function fromFirestore(doc) {
    const fields = doc?.fields || {};
    const id = String(doc?.name || '').split('/').pop();
    const rawTimes = Array.isArray(fields.times?.arrayValue?.values)
      ? fields.times.arrayValue.values.map(v => v?.stringValue).filter(Boolean)
      : [];
    return normalize({
      id,
      name: fields.name?.stringValue,
      days: Number(fields.days?.integerValue),
      times: rawTimes,
      observation: fields.observation?.stringValue ?? '',
      skipPast: fields.skipPast?.booleanValue !== false,
      authorName: fields.authorName?.stringValue || '',
      authorUid: fields.authorUid?.stringValue || '',
      createdAt: fields.createdAt?.timestampValue,
      updatedAt: fields.updatedAt?.timestampValue,
    });
  }

  root.HhrFreePlanPresetsModel = Object.freeze({
    STORAGE_KEY, LIMITS, newId, deriveName, normalize, sortPresets, toFirestore, fromFirestore,
  });
})(typeof self !== 'undefined' ? self : globalThis);
