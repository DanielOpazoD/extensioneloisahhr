/**
 * Nursing templates (owner, 28-11-2026): the shape of one template, its search, the fields filled from the ficha
 * when it is inserted, and its form in Firestore. Pure and shared by the service worker and the ficha.
 *
 * A template holds no patient data by design: what changes from one patient to the next is written as a field,
 * {PA} or {fecha}, and filled from what the ficha shows at the moment it is inserted.
 */
(root => {
  'use strict';
  const LIMITS = Object.freeze({ title: 80, body: 4000, count: 300 });
  const ID = /^[A-Za-z0-9_-]{8,40}$/;
  const plain = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  function newId(random = root.crypto) {
    const bytes = random.getRandomValues(new Uint8Array(20));
    return Array.from(bytes, byte => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'[byte & 63]).join('');
  }

  // A template as stored: trimmed title, body with its own line breaks, ISO instants. Anything else is dropped.
  function normalize(input, { now = () => new Date() } = {}) {
    if (!input || typeof input !== 'object') return null;
    const title = String(input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.title);
    const body = String(input.body ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
    if (!title || !body.trim() || body.length > LIMITS.body || !ID.test(String(input.id ?? ''))) return null;
    const instant = value => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toISOString() : null; };
    const updatedAt = instant(input.updatedAt) || now().toISOString();
    return { id: input.id, title, body, createdAt: instant(input.createdAt) || updatedAt, updatedAt };
  }

  // First the titles that start with what was typed, then those that contain it, then the bodies; the most recently
  // used first within each. Without a query, the most used and most recent.
  function search(items, query = '', usage = {}) {
    const words = plain(query).split(' ').filter(Boolean);
    const rank = item => {
      const title = plain(item.title), body = plain(item.body);
      if (!words.length) return 1;
      if (!words.every(word => title.includes(word) || body.includes(word))) return 0;
      if (title.startsWith(words.join(' '))) return 4;
      return words.every(word => title.includes(word)) ? 3 : 2;
    };
    const used = item => usage[item.id]?.last || item.updatedAt || '';
    return items.map(item => [item, rank(item)]).filter(([, score]) => score > 0)
      .sort(([a, x], [b, y]) => y - x || (usage[b.id]?.count || 0) - (usage[a.id]?.count || 0) || used(b).localeCompare(used(a)) ||
        a.title.localeCompare(b.title, 'es'))
      .map(([item]) => item);
  }

  // The fields a template may carry. Each reads the ficha when the template is inserted; one the ficha does not
  // show stays written, selected, for the nurse to complete.
  const FIELDS = Object.freeze([
    ['fecha', 'Fecha de hoy'], ['hora', 'Hora actual'], ['PA', 'Presión arterial'], ['FC', 'Frecuencia cardíaca'],
    ['FR', 'Frecuencia respiratoria'], ['SatO2', 'Saturación de oxígeno'], ['T', 'Temperatura'], ['HGT', 'Hemoglucotest'],
    ['Glasgow', 'Glasgow'], ['EVA', 'Dolor (EVA)'], ['O2', 'Suplemento de oxígeno'], ['signos', 'Todos los signos vitales en una línea'],
    ['hora-signos', 'Hora de la toma de signos usada'], ['PA@08:00', 'Un signo de una hora: la toma más cercana a las 08:00 de hoy'],
    ['diagnostico', 'Diagnóstico principal'], ['cie10', 'Código CIE-10 del diagnóstico principal'],
    ['diagnostico-cie10', 'Diagnóstico principal con su CIE-10'], ['diagnosticos', 'Todos los diagnósticos con su CIE-10'],
    ['ATB', 'Antimicrobianos activos, cada uno con su día'], ['dias-atb', 'Día del antimicrobiano, si hay uno solo'],
    ['farmacos', 'Fármacos activos con su día'], ['farmaco:nombre', 'Un fármaco y su día, p. ej. {farmaco:ceftriaxona}'],
    ['dias:nombre', 'Solo el día de un fármaco, p. ej. {dias:ceftriaxona}'],
  ]);
  const fieldKey = name => plain(name).replace(/[^a-z0-9]/g, '');
  const FIELD_KEYS = new Map(FIELDS.map(([name]) => [fieldKey(name), name]));
  const PLACEHOLDER = /\{([^{}\n]{1,40})\}/g;

  // values: a map of field → text, or a function name → text (plantillas/nurse-templates-clinical.js).
  function fill(body, values = {}) {
    const known = typeof values === 'function' ? null : new Map(Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim()).map(([name, value]) => [fieldKey(name), String(value).trim()]));
    const lookup = name => {
      if (known) return known.get(fieldKey(name));
      const value = values(name);
      return value === undefined || value === null || !String(value).trim() ? undefined : String(value).trim();
    };
    let text = '';
    const pending = [];
    let last = 0;
    for (const match of String(body).matchAll(PLACEHOLDER)) {
      text += body.slice(last, match.index);
      const value = lookup(match[1]);
      if (value !== undefined) text += value;
      else { pending.push({ start: text.length, end: text.length + match[0].length }); text += match[0]; }
      last = match.index + match[0].length;
    }
    text += body.slice(last);
    return { text, pending };
  }

  // Today and now on Rapa Nui: the clinical day of the hospital (contract: Pacific/Easter), not the computer's zone.
  function clock(date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('es-CL', {
      timeZone: 'Pacific/Easter', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(part => [part.type, part.value]));
    return { fecha: `${parts.day}-${parts.month}-${parts.year}`, hora: `${parts.hour}:${parts.minute}` };
  }

  // Firestore REST: a document of nurse_templates/{uid}/items/{id}.
  function toFirestore(item) {
    return { fields: {
      title: { stringValue: item.title }, body: { stringValue: item.body },
      createdAt: { timestampValue: item.createdAt }, updatedAt: { timestampValue: item.updatedAt },
    } };
  }
  function fromFirestore(doc) {
    const fields = doc?.fields || {};
    const id = String(doc?.name || '').split('/').pop();
    return normalize({ id, title: fields.title?.stringValue, body: fields.body?.stringValue,
      createdAt: fields.createdAt?.timestampValue, updatedAt: fields.updatedAt?.timestampValue });
  }

  root.HhrNurseTemplatesModel = Object.freeze({ LIMITS, FIELDS, newId, normalize, search, fill, clock, toFirestore, fromFirestore, plain });
})(typeof self !== 'undefined' ? self : globalThis);
