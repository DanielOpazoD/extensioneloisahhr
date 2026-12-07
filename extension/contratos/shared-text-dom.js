/** Canonical text-folding and lightweight DOM helpers shared across extension worlds. */
(function (root) {
  'use strict';
  if (root.HhrSharedUtils) return;

  const DIACRITICS_RE = /[\u0300-\u036f]/g;

  /** Remove Unicode combining diacritics without altering case or whitespace. */
  const stripAccents = value => String(value ?? '').normalize('NFD').replace(DIACRITICS_RE, '');

  /** Collapse consecutive whitespace runs into single spaces and trim ends. */
  const collapseSpace = value => String(value ?? '').replace(/\s+/g, ' ').trim();

  /** Accent-folded, whitespace-collapsed, lower-case text for UI/label matching. */
  const plain = value => collapseSpace(stripAccents(value)).toLowerCase();

  /** Accent-folded, trimmed, lower-case text preserving internal whitespace. */
  const foldLower = value => stripAccents(value).trim().toLowerCase();

  /** Accent-folded, upper-case ASCII alphanumeric key (bed codes, short tokens). */
  const alnumUpper = value => stripAccents(value).toUpperCase().replace(/[^A-Z0-9]/g, '');

  /** Create an element with optional attribute map and text content (DOM contexts only). */
  const el = (tag, attributes = {}, text = '') => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
      if (value !== undefined && value !== null) node.setAttribute(name, String(value));
    }
    if (text) node.textContent = text;
    return node;
  };

  /** Copy text to clipboard via Clipboard API with offscreen textarea fallback (DEC-113). */
  const copyText = async (
    text,
    { documentRef = typeof document !== 'undefined' ? document : null, windowRef = root } = {}
  ) => {
    const value = String(text ?? '');
    const clip = windowRef?.navigator?.clipboard;
    if (typeof clip?.writeText === 'function') {
      try {
        await clip.writeText(value);
        return true;
      } catch (_error) {
        // Fall through to execCommand fallback if Clipboard API is unavailable or blocked.
      }
    }
    if (!documentRef?.body || typeof documentRef.createElement !== 'function' ||
        typeof documentRef.execCommand !== 'function') {
      throw new Error('Portapapeles no disponible.');
    }
    const area = documentRef.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    documentRef.body.appendChild(area);
    try {
      area.select();
      if (documentRef.execCommand('copy') === false) throw new Error('No se pudo copiar.');
      return true;
    } finally {
      area.remove();
    }
  };

  root.HhrSharedUtils = Object.freeze({
    stripAccents,
    collapseSpace,
    plain,
    foldLower,
    alnumUpper,
    el,
    copyText,
  });
})(typeof self !== 'undefined' ? self : globalThis);
