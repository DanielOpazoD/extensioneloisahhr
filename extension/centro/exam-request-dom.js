/** Lightweight DOM helpers for laboratory-request selection on Ficha Médico pages. */
(function (root) {
  'use strict';
  if (root.HhrExamRequestPrintUi) return;

  const normalizeText = value => String(value || '').replace(/\s+/g, ' ').trim();

  const resolveEncounterId = rawUrl =>
    (root.HhrEloisaMap.isFichaMedico(rawUrl) ? root.HhrEloisaMap.exactEpisodeOf(rawUrl) : '');

  const isExamRequestTable = table => {
    const headers = Array.from(table.querySelectorAll('thead th')).map(header => normalizeText(header.textContent));
    return headers.includes('Grupo de exámenes') && headers.includes('Nro. Orden') &&
      headers.includes('Examen(es)') && headers.includes('Acciones');
  };

  const findExamRequestTable = documentRef => {
    if (!documentRef || typeof documentRef.querySelectorAll !== 'function') return null;
    const direct = typeof documentRef.querySelector === 'function'
      ? documentRef.querySelector('#diagnosisTestEntrySection table') : null;
    if (direct && isExamRequestTable(direct)) return direct;
    return Array.from(documentRef.querySelectorAll('table')).find(isExamRequestTable) || null;
  };

  const collectExamRequests = table => {
    if (!table || typeof table.querySelectorAll !== 'function') return [];
    const seen = new Set();
    const requests = [];
    Array.from(table.querySelectorAll('tbody tr')).forEach(row => {
      const cells = Array.from(row.querySelectorAll('td'));
      if (cells.length < 4) return;
      const orderId = normalizeText(cells[1] && cells[1].textContent);
      if (!/^\d+$/.test(orderId) || seen.has(orderId)) return;
      seen.add(orderId);
      requests.push({
        orderId,
        group: normalizeText(cells[0] && cells[0].textContent) || 'Solicitud de laboratorio',
        date: normalizeText(cells[3] && cells[3].textContent),
      });
    });
    return requests;
  };

  const validateSelection = values => {
    const selected = Array.from(new Set(Array.isArray(values) ? values.map(String) : []))
      .filter(value => /^\d+$/.test(value));
    return {
      selected,
      valid: selected.length >= 2 && selected.length <= 3,
      message: selected.length < 2
        ? 'Selecciona al menos 2 órdenes.'
        : selected.length > 3
          ? 'Selecciona un máximo de 3 órdenes.'
          : '',
    };
  };

  root.HhrExamRequestPrintUi = Object.freeze({
    resolveEncounterId,
    findExamRequestTable,
    collectExamRequests,
    validateSelection,
  });
})(typeof self !== 'undefined' ? self : globalThis);
