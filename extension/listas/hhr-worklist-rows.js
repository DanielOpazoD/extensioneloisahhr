// Medical and nursing rows share the same native controls. The caller reconciles the marks.
(() => {
  'use strict';
  // The native family-information button uses the same Announcement glyph for pending and idle requests.
  const announcementPath = 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m-7 9h-2V5h2zm0 4h-2v-2h2z';
  const unassignedDoctor = /^(?:sin asignaci[oó]n|sin asignar|no asignad[oa]|sin m[eé]dico(?:\s+tratante)?|-|—)$/i;
  const markRows = (on, entries, add, search, rowMarks) => {
    for (const { table, kind } of entries) {
      const container = table.parentElement;
      add(container, 'data-hhr-worklist-container');
      const before = container.parentElement.previousElementSibling;
      if (before?.parentElement?.closest('[role="tabpanel"]')) {
        add(before, 'data-hhr-worklist-before', kind);
        const paper = before.closest('.MuiPaper-root,.MuiCard-root');
        if (paper && paper.contains(table) && !paper.contains(search) && !paper.closest('.hhr-hospitalized-panel')) {
          add(paper, 'data-hhr-worklist-surface');
        }
      }
      const header = table.tHead?.rows[0];
      const indicators = new Map();
      if (header) for (const cell of header.cells) {
        const label = cell.textContent.trim();
        if (/^(edad|estad[ií]a|fecha ingreso)$/i.test(label)) add(cell, 'data-hhr-worklist-duration');
        if (/^imprimir$/i.test(label)) add(cell, 'data-hhr-worklist-print-head');
        const mark = /^visitas?$/i.test(label) ? 'data-hhr-worklist-visit'
          : /^(aislado|aislamiento)$/i.test(label) ? 'data-hhr-worklist-isolation' : null;
        if (mark) indicators.set(mark, indicators.has(mark) ? null : cell);
      }
      if (indicators.size && table.tHead.rows.length === 1 &&
          [...header.cells].every(c => c.colSpan === 1 && c.rowSpan === 1)) {
        const unique = [...indicators].filter(([,cell]) => cell);
        for (const [mark,cell] of unique) add(cell,mark);
        for (const body of table.tBodies) for (const row of body.rows) {
          if (row.cells.length !== header.cells.length) continue;
          for (const [mark,cell] of unique) {
            const target = row.cells[cell.cellIndex];
            if (target.colSpan === 1 && target.rowSpan === 1) add(target,mark);
          }
        }
      }
      if (table.tFoot?.querySelector('.MuiPagination-root')) add(table.tFoot, 'data-hhr-worklist-paginated');
      for (const btn of table.querySelectorAll(':scope > tbody > tr > td button[id="fade-button"][aria-haspopup="true"]')) {
        if (btn.querySelector(`svg path[d="${announcementPath}"]`)) add(btn, 'data-hhr-worklist-announcement');
      }
      for (const link of table.querySelectorAll(':scope > tbody > tr > td [data-hhr-rongorongo-link]')) {
        const td = link.closest('td');
        if (td) add(td, 'data-hhr-worklist-chart-cell');
      }
      for (const chip of table.querySelectorAll(':scope > tbody > tr > td .MuiChip-root')) {
        const domMarked = rowMarks.get(chip)?.has('data-hhr-discharge-chip');
        if ((!chip.hasAttribute('data-hhr-discharge-chip') || domMarked) &&
            /^alta m[eé]dica$/i.test(chip.textContent.trim())) {
          add(chip, 'data-hhr-discharge-chip', '');
        }
      }
    }
    // Preserve the original name and assignment control under the compact label (DEC-119).
    const singleLeaf = root => {
      let node = root;
      while (node.children.length === 1 && !node.querySelector('input,button,select,textarea')) {
        node = node.firstElementChild;
      }
      return node.children.length === 0 ? node : null;
    };
    const scopes = on ? (entries.length ? entries.map(entry => entry.table) : [document]) : [];
    for (const scope of scopes) {
      for (const row of scope.querySelectorAll('[data-hhr-patient-name-row]')) {
        const name = row.getAttribute('data-hhr-patient-name-row');
        const kind = name === 'discharge' ? 'discharge' : name === '' ? 'plain' : undefined;
        for (let cell = row.parentElement?.closest('td'); cell; cell = cell.parentElement?.closest('td')) add(cell, 'data-hhr-patient-cell', kind);
      }
      for (const cell of scope.querySelectorAll('td[data-hhr-worklist-doctor]')) {
        const muiSelect = cell.querySelector('.MuiSelect-select, [role="combobox"]:not(input)');
        if (muiSelect) {
          const leaf = singleLeaf(muiSelect);
          if (!leaf) continue;
          const trimmed = leaf.textContent.replace(/\u200b/g, '').trim();
          if (!trimmed || unassignedDoctor.test(trimmed)) {
            add(leaf, 'data-hhr-doctor-unassigned', '');
            add(cell, 'data-hhr-doctor-unassigned-cell', '');
            continue;
          }
          const raw = trimmed.replace(/^\s*(?:dra?\.?|doctora?)\s+/i, '');
          const short = globalThis.HhrFichaProfessionalName?.short(raw) || raw.replace(/\s+/g, ' ');
          if (short && short !== leaf.textContent.trim()) add(leaf, 'data-hhr-doctor-name', short);
          continue;
        }
        const nativeSelect = cell.querySelector('select');
        if (nativeSelect) {
          const option = nativeSelect.selectedOptions?.[0] || nativeSelect.options?.[nativeSelect.selectedIndex];
          const trimmed = String(option?.textContent || '').replace(/\u200b/g, '').trim();
          if (!trimmed || unassignedDoctor.test(trimmed)) {
            add(nativeSelect, 'data-hhr-doctor-unassigned', '');
            add(cell, 'data-hhr-doctor-unassigned-cell', '');
          }
          continue;
        }
        const leaf = singleLeaf(cell);
        if (!leaf) continue;
        const trimmed = leaf.textContent.replace(/\u200b/g, '').trim();
        if (trimmed && unassignedDoctor.test(trimmed)) {
          add(leaf, 'data-hhr-doctor-unassigned', '');
          add(cell, 'data-hhr-doctor-unassigned-cell', '');
        }
      }
    }
  };
  globalThis.HhrWorklistRows = Object.freeze({ markRows });
})();
