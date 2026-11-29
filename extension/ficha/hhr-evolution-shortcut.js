/**
 * «Agregar evolución» from the worklists (owner, 28-11-2026; the same words in Gestión de cuidados since 29-11-2026). The row
 * opens the ficha with #hhr-agregar-evolucion (listas/hhr-worklist-print-column.js). Here the ficha forgets the hash
 * and presses the action «Evolución» of Eloísa's own button of forms (the SpeedDial «summary button form», read on
 * saved pages of both fichas, 28-11-2026), which opens her editor. Nothing is written or saved here: the editor,
 * its text and its «Guardar» stay Eloísa's.
 */
(() => {
  'use strict';
  const HASH = '#hhr-agregar-evolucion';
  const WAIT_MS = 15_000;
  const plain = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const OPEN_DIALOG = '.MuiModal-root:not(.MuiModal-hidden), [role="dialog"]';

  // Each action of the SpeedDial is #summarybuttonform-action-N, with its name in #summarybuttonform-action-N-label.
  function findAction(root = document) {
    for (const label of root.querySelectorAll('[id^="summarybuttonform-action-"][id$="-label"]')) {
      if (plain(label.textContent) !== 'evolucion') continue;
      const action = root.getElementById(label.id.slice(0, -'-label'.length));
      const button = action?.querySelector('button[role="menuitem"]') || action?.querySelector('button');
      if (button && !button.disabled) return button;
    }
    return null;
  }

  function create({onUnavailable = () => {}, documentRef = document, locationRef = location, historyRef = history,
    setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
    let pending = null, timer = null;
    const cancel = () => { if (timer !== null) clearTimer(timer); timer = null; pending = null; };
    const refresh = encId => {
      if (locationRef.hash === HASH) {
        // Once: a reload or a step back to this ficha does not open the editor again.
        historyRef.replaceState(historyRef.state, '', locationRef.pathname + locationRef.search);
        cancel();
        if (encId) {
          pending = encId;
          timer = setTimer(() => {
            const missed = pending; cancel();
            if (missed) onUnavailable('Eloísa no mostró su acción «Evolución» en esta ficha: ábrela desde su botón de formularios.',
              {title: 'Agregar evolución'});
          }, WAIT_MS);
        }
      }
      if (!pending) return;
      if (encId !== pending) { cancel(); return; }
      // The Resumen is loaded once its evolution card is there; a dialog of Eloísa's already open goes first.
      const dialog = [...documentRef.querySelectorAll(OPEN_DIALOG)].some(node => node.getClientRects().length);
      if (!documentRef.getElementById('evolution') || dialog) return;
      const action = findAction(documentRef);
      if (!action) return;
      cancel();
      action.click();
    };
    return {refresh, dispose: cancel};
  }

  globalThis.HhrEvolutionShortcut = Object.freeze({create, findAction, HASH});
})();
