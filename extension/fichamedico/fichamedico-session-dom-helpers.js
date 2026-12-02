/**
 * Pure Ficha Médico session and DOM-hint helpers shared by MAIN document_start and normalization.
 * Never performs network or storage operations.
 */
(function (root, factory) {
  const api = factory();
  root.HhrFichaMedicoSessionDomHelpers = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
  'use strict';

  const text = value => (value == null ? '' : String(value).trim());
  const record = value => (value && typeof value === 'object' ? value : {});
  const canonicalIdentifier = value => text(value).replace(/[.\-\s]/g, '').toUpperCase();
  const PASSPORT_LINE_RE = /^\s*(?:pasaporte|passport)\s*:\s*(\S.*?)\s*$/i;
  const foldedLabel = value => globalThis.HhrSharedUtils.plain(value);

  const normalizeSessionRole = session => {
    const safeSession = record(session);
    const candidates = [
      safeSession.role,
      safeSession.roleName,
      safeSession.profileName,
      safeSession.practitionerRoleName,
      safeSession.healthCarePractitionerRoleName,
      safeSession.healthCareRoleName,
    ];
    return text(candidates.find(value => typeof value === 'string' && value.trim()))
      .replace(/\s+/g, ' ');
  };

  const normalizeSessionExpiry = (session, payload) => {
    const safeSession = record(session);
    const safePayload = record(payload);
    const value = (
      safeSession.expiresAt ||
      safeSession.expires ||
      safeSession.expirationDate || safeSession.expirationDateTime || // expirationDate: campo real de Eloísa (02-09)
      safeSession.expiration ||
      safePayload.expiresAt ||
      safePayload.expires
    );
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (value <= 0) return null;
      return value > 10_000_000_000 ? Math.round(value) : Math.round(value * 1000);
    }
    const parsed = Date.parse(text(value));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const passportFromContainer = container => {
    if (!container || typeof container.querySelectorAll !== 'function') return undefined;
    const candidates = [
      ...container.querySelectorAll('[data-hhr-patient-identifier]'),
      ...[...container.querySelectorAll('*')].filter(el => !el.children || el.children.length === 0),
    ];
    if (!container.children || container.children.length === 0) candidates.push(container);
    const matched = new Map();
    for (const element of candidates) {
      const line = text(element && element.textContent).replace(/\s+/g, ' ');
      const found = PASSPORT_LINE_RE.exec(line);
      if (!found) continue;
      const identifier = found[1].trim();
      const canonical = canonicalIdentifier(identifier);
      if (canonical && !matched.has(canonical)) matched.set(canonical, identifier);
    }
    if (matched.size !== 1) return undefined;
    const [identifier] = matched.values();
    return { documentType: 'Pasaporte', identifier };
  };

  const patientColumnIndex = table => {
    const headers = typeof table.querySelectorAll === 'function' ? [...table.querySelectorAll('th')] : [];
    const match = headers.find(th => foldedLabel(th && th.textContent) === 'paciente');
    return match && Number.isInteger(match.cellIndex) ? match.cellIndex : -1;
  };

  const encounterIdFromWorklistRow = row => {
    const attrNode = typeof row.querySelector === 'function' ? row.querySelector('[data-hhr-worklist-episode]') : null;
    const attrId = text(attrNode && attrNode.getAttribute && attrNode.getAttribute('data-hhr-worklist-episode'));
    if (/^[1-9]\d*$/.test(attrId)) return attrId;
    const link = typeof row.querySelector === 'function' ? row.querySelector('a[href*="/dashboard/encounter-list"]') : null;
    const href = text(link && link.getAttribute && link.getAttribute('href'));
    return globalThis.HhrEloisaMap.positiveEpisodeOf(href);
  };

  const patientCellForRow = (row, columnIndex) => {
    if (columnIndex >= 0 && row.cells && row.cells[columnIndex]) return row.cells[columnIndex];
    const link = typeof row.querySelector === 'function' ? row.querySelector('a[href*="/dashboard/encounter-list"]') : null;
    if (link && typeof link.closest === 'function') {
      const cell = link.closest('td,th');
      if (cell) return cell;
    }
    return row.cells && row.cells.length > 1 ? row.cells[1] : null;
  };

  const documentTypesByEncounterFromDocument = doc => {
    if (!doc || typeof doc.querySelectorAll !== 'function') return {};
    const evidence = new Map();
    const recordEntry = (encounterId, entry) => {
      if (!encounterId || !entry) return;
      const nextCanonical = canonicalIdentifier(entry.identifier);
      if (!nextCanonical) return;
      if (evidence.has(encounterId)) {
        const previous = evidence.get(encounterId);
        if (previous === null || canonicalIdentifier(previous.identifier) !== nextCanonical) {
          evidence.set(encounterId, null);
        }
        return;
      }
      evidence.set(encounterId, entry);
    };
    for (const table of doc.querySelectorAll('table')) {
      const colIndex = patientColumnIndex(table);
      const rows = typeof table.querySelectorAll === 'function' ? table.querySelectorAll('tr') : [];
      for (const row of rows) {
        const encounterId = encounterIdFromWorklistRow(row);
        if (!encounterId) continue;
        recordEntry(encounterId, passportFromContainer(patientCellForRow(row, colIndex)));
      }
    }
    const pathname = text(
      (doc.location && doc.location.pathname) ||
        (doc.defaultView && doc.defaultView.location && doc.defaultView.location.pathname)
    );
    const chartEpisode = globalThis.HhrEloisaMap.chartEpisodeOf(pathname);
    if (chartEpisode && typeof doc.querySelector === 'function') {
      const appBar =
        doc.querySelector('header.MuiAppBar-root#menu-app-bar-element') ||
        doc.querySelector('header.MuiAppBar-root');
      recordEntry(chartEpisode, passportFromContainer(appBar));
    }
    const result = {};
    for (const [encounterId, entry] of evidence.entries()) {
      if (entry) result[encounterId] = entry;
    }
    return result;
  };

  return Object.freeze({
    canonicalIdentifier,
    normalizeSessionRole,
    normalizeSessionExpiry,
    documentTypesByEncounterFromDocument,
  });
});
