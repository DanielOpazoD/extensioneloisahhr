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
  const iconKindCache = new WeakMap();
  const materialIconKind = svg => {
    if (!svg || typeof svg.getAttribute !== 'function') return '';
    const testId = svg.getAttribute('data-testid') || '';
    const firstPathD = !testId ? (svg.querySelector?.('path')?.getAttribute?.('d') || '') : '';
    const stamp = testId || firstPathD;
    const cached = iconKindCache.get(svg);
    if (cached && cached.stamp === stamp) return cached.kind;
    let kind = '';
    if (testId) {
      const hit = MATERIAL_ICON_TESTIDS.find(([, re]) => re.test(testId));
      if (hit) kind = hit[0];
    }
    if (!kind) {
      const paths = svg.getElementsByTagName?.('path') || svg.querySelectorAll?.('path');
      if (paths) {
        for (const path of paths) {
          const d = path.getAttribute('d') || '';
          const hit = MATERIAL_ICON_PATHS.find(([, re]) => re.test(d));
          if (hit) { kind = hit[0]; break; }
        }
      }
    }
    iconKindCache.set(svg, { stamp, kind });
    return kind;
  };

  // Only the original Eloísa document may receive its PDF. Never target the active tab.
  // Across history.pushState SPA navigations Chrome keeps sender.url frozen on the initial
  // committed URL while sender.tab.url tracks the live route at request time (DEC-185).
  const sendPrint = async (api, sender, base64) => {
    const target = sender.tab?.id;
    if (!Number.isInteger(target) || sender.frameId !== 0 || !root.HhrEloisaMap.isFichaMedico(sender.tab.url) ||
        (sender.url && !root.HhrEloisaMap.isFichaMedico(sender.url))) {
      return {error:'Abre la impresión desde la ficha original.'};
    }
    const options = sender.documentId ? {documentId:sender.documentId} : {frameId:0};
    try {
      const response = await api.tabs.sendMessage(target, {type:'HHR_PRINT_IN_FICHA', base64,
        path:new URL(sender.tab.url).pathname}, options);
      if (response?.ok) return {ok:true, printTabId:target, viewerTabId:target};
    } catch { /* Closed or replaced document. */ }
    return {error:'No se pudo mostrar el documento en la ficha original. Vuelve a solicitarlo.'};
  };
  const createUrl = root.URL?.createObjectURL?.bind(root.URL);
  const openDocument = blob => {
    const viewer = document.createElement('dialog');
    viewer.setAttribute('aria-label','Documento para imprimir');
    viewer.style.cssText = 'width:min(64rem,95vw);height:90vh;padding:0;border:0;border-radius:10px;background:white';
    const head = document.createElement('div');
    head.style.cssText = 'height:46px;display:flex;align-items:center;gap:12px;padding:0 16px;' +
      'font:var(--hhr-ficha-font-heading);color:var(--hhr-ficha-action)';
    const title = document.createElement('strong');
    title.style.marginRight = 'auto';
    title.textContent = 'Vista de impresión';
    const frame = document.createElement('iframe');
    frame.title = 'Documento PDF';
    frame.style.cssText = 'width:100%;height:calc(100% - 46px);display:block;border:0';
    const action = (name, handler) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'font:inherit;color:inherit;background:var(--hhr-ficha-band);border:0;padding:7px 12px;border-radius:6px;cursor:pointer';
      b.textContent = name;
      b.addEventListener('click', handler);
      head.append(b);
      return b;
    };
    head.append(title);
    const print = action('Imprimir', () => {
      try { frame.contentWindow.print(); } catch { title.textContent = 'Usa la impresora del visor PDF'; }
    });
    print.disabled = true;
    frame.addEventListener('load', () => { print.disabled = false; }, {once:true});
    action('Cerrar', () => viewer.close());
    const url = createUrl(blob), path = location.pathname;
    const changed = () => { if (location.pathname !== path) viewer.close(); };
    const leave = () => viewer.close();
    const dispose = () => {
      window.navigation?.removeEventListener('currententrychange', changed);
      window.removeEventListener('pagehide', leave);
      viewer.remove();
      URL.revokeObjectURL(url);
    };
    viewer.addEventListener('close', dispose, {once:true});
    window.navigation?.addEventListener('currententrychange', changed);
    window.addEventListener('pagehide', leave, {once:true});
    try {
      frame.src = url;
      viewer.append(head,frame);
      document.body.append(viewer);
      viewer.showModal();
    } catch (error) { dispose(); throw error; }
  };
  const printHtml = html => new Promise((resolve,reject) => {
    const frame = document.createElement('iframe');
    frame.title = 'Impresión';
    frame.setAttribute('sandbox','allow-same-origin allow-modals');
    frame.style.cssText = 'position:fixed;left:-100vw;width:1px;height:1px;border:none';
    frame.addEventListener('load', () => {
      try {
        frame.contentWindow.addEventListener('afterprint', () => frame.remove(), {once:true});
        frame.contentWindow.print();
        resolve();
        setTimeout(() => frame.remove(), 60000);
      } catch (error) { frame.remove(); reject(error); }
    },{once:true});
    frame.srcdoc = html;
    document.body.append(frame);
  });

  /** Decode standard base64 string into bytes (native Uint8Array.fromBase64 fast path). */
  const base64ToBytes = base64 => {
    const clean = String(base64 || '');
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(clean);
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  /** Encode Uint8Array / ArrayBuffer into standard base64 string (native toBase64 fast path). */
  const bytesToBase64 = input => {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  };

  root.HhrSharedUtils = Object.freeze({
    sendPrint, openDocument, printHtml,
    stripAccents,
    collapseSpace,
    plain,
    foldLower,
    alnumUpper,
    base64ToBytes,
    bytesToBase64,
    el,
    copyText,
    materialIconKind,
  });
})(typeof self !== 'undefined' ? self : globalThis);
