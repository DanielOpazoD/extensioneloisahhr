/**
 * The question «Mis plantillas» asks before deleting or signing out, in the extension's words and look
 * (DEC-127, rule 35 of docs/estilo-ficha.md): the browser's confirm() spoke for the page, in grey, and named its
 * buttons «Aceptar» and «Cancelar». Here the question is the heading, its sentence follows in a softer ink, and each
 * button says what it does («Eliminar plantilla», «Cerrar sesión», «Cancelar»). When the action loses something, it
 * is said in red and the way back holds the focus, so Enter never deletes by accident; Esc is the way back too, and
 * never reaches Eloísa's dialog behind.
 *
 * A modal <dialog> inside the manager's shadow root: it goes over «Mis plantillas» and keeps the focus in itself.
 */
(() => {
  'use strict';
  let next = 0;

  /**
   * @param {{ container: Element, documentRef?: Document, question: string, detail?: string, action: string,
   *   danger?: boolean }} options
   * @returns {Promise<boolean>} true only when the action was chosen.
   */
  function ask({ container, documentRef = document, question, detail = '', action, danger = true }) {
    const make = (tag, className, words = '') => Object.assign(documentRef.createElement(tag), { className, textContent: words });
    const id = 'hhr-templates-confirm-' + ++next;
    const dialog = make('dialog', 'confirm');
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', id + '-question');
    const heading = make('h3', 'confirm-question', question);
    heading.id = id + '-question';
    dialog.append(heading);
    if (detail) {
      const sentence = make('p', 'confirm-detail', detail);
      sentence.id = id + '-detail';
      dialog.setAttribute('aria-describedby', sentence.id);
      dialog.append(sentence);
    }
    const back = make('button', 'confirm-back', 'Cancelar'), go = make('button', 'confirm-go', action);
    back.type = go.type = 'button';
    if (danger) go.dataset.tone = 'danger';
    const actions = make('div', 'confirm-actions');
    actions.append(back, go);
    dialog.append(actions);
    container.append(dialog);
    return new Promise(resolve => {
      let answered = false;
      const answer = yes => {
        if (answered) return;
        answered = true;
        dialog.close?.();
        dialog.remove();
        resolve(yes);
      };
      back.addEventListener('click', () => answer(false));
      go.addEventListener('click', () => answer(true));
      dialog.addEventListener('cancel', event => { event.preventDefault(); answer(false); });
      // Esc stays here: the manager and Eloísa's own dialog behind it close on that key.
      dialog.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        answer(false);
      });
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      (danger ? back : go).focus();
    });
  }

  globalThis.HhrNurseTemplatesConfirm = Object.freeze({ ask });
})();
