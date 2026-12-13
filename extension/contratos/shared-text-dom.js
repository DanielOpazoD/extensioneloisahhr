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
    { documentRef = typeof document !== 'undefined' ? document : null, windowRef = root, fallbackArea } = {}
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
    // A modal makes a textarea appended to body inert. Reuse its preview only while still current.
    if (fallbackArea) {
      if (!fallbackArea.isConnected || fallbackArea.value !== value) throw new Error('La vista previa cambió.');
      const disclosure = fallbackArea.closest?.('details');
      if (disclosure) disclosure.open = true;
      fallbackArea.focus();
      fallbackArea.select();
      if (documentRef.execCommand('copy') !== true) throw new Error('No se pudo copiar.');
      return true;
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

  // Material SVG icon recognition resilient to MUI 9 / Turbopack stripping data-testid (DEC-142).
  const MATERIAL_ICON_TESTIDS = [
    ['edit', /^(?:Edit|ModeEdit|Create)/i],
    ['delete', /^Delete/i],
    ['more', /^MoreVert/i],
    ['print', /^(?:LocalPrintshop|Print)/i],
    ['archive', /^Archive/i],
    ['cancel', /^Cancel/i],
    ['notes', /^SpeakerNotes/i],
    ['note-add', /^NoteAdd/i],
    ['person-add', /^PersonAdd/i],
    ['person', /^(?:Person|AccountCircle)/i],
    ['logout', /^Logout/i],
    ['warning', /^(?:Warning|ReportProblem|ErrorOutline|GppMaybe|PriorityHigh)/i],
    ['close', /^Close/i],
    ['chevron-right', /^ChevronRight/i],
    ['calendar', /^(?:Calendar|DateRange|Today|Event)/i],
    ['clock', /^(?:AccessTime|Schedule|WatchLater|QueryBuilder)/i],
  ];
  const MATERIAL_ICON_PATHS = [
    ['edit', /^M3 17\.(?:25V21|46v3\.04)/],
    ['delete', /^M6 19c0 1\.1\.9 2 2 2h8/],
    ['more', /^M12 8c1\.1 0 2-\.9 2-2/],
    ['print', /^(?:M18 7V4c0-\.55|M19 8H5c-1\.66)/],
    ['archive', /^[Mm]20\.54 5\.23/],
    ['cancel', /^M12 2C6\.47 2 2 6\.47/],
    ['notes', /^M20 2H4c-1\.1 0-1\.99\.9/],
    ['note-add', /^M14 2H6c-1\.1 0-1\.99\.9/],
    ['person-add', /^M15 12c2\.21 0 4-1\.79/],
    ['person', /^(?:M12 12c2\.21 0 4-1\.79|M12 2C6\.48 2 2 6\.48)/],
    ['logout', /^(?:M5 5h6c\.55 0 1-\.45|M17 7l-1\.41 1\.41)/],
    ['warning', /^(?:M12 5\.99|M1 21h22L12 2|M11 15h2v2h-2zm0-8)/],
    ['close', /^(?:M19 6\.41|M18\.3 5\.71)/],
    ['chevron-right', /^(?:M10 6L8\.59 7\.41|M9\.29 6\.71)/],
    ['calendar', /^(?:M19 3h-1V1|M20 3h-1V1|M17 12h-5v5)/],
    ['clock', /^(?:M11\.99 2C6\.47 2 2 6\.48|M12 2C6\.5 2 2 6\.5)/],
  ];
  const materialIconKind = svg => {
    if (!svg || typeof svg.getAttribute !== 'function') return '';
    const testId = svg.getAttribute('data-testid') || '';
    if (testId) {
      const hit = MATERIAL_ICON_TESTIDS.find(([, re]) => re.test(testId));
      if (hit) return hit[0];
    }
    const paths = svg.querySelectorAll?.('path');
    if (paths) {
      for (const path of paths) {
        const d = path.getAttribute('d') || '';
        const hit = MATERIAL_ICON_PATHS.find(([, re]) => re.test(d));
        if (hit) return hit[0];
      }
    }
    return '';
  };

  root.HhrSharedUtils = Object.freeze({
    stripAccents,
    collapseSpace,
    plain,
    foldLower,
    alnumUpper,
    el,
    copyText,
    materialIconKind,
  });
})(typeof self !== 'undefined' ? self : globalThis);
