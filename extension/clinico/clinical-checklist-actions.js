// One disclosure shared by the evolution card and its native editor.
(() => {
  'use strict';

  function create({ button, open, templates }) {
    const root = document.createElement('span');
    root.className = 'hhr-checklist-launcher';
    root.dataset.hhrChecklist = chrome.runtime.id;
    const menu = document.createElement('span');
    menu.id = 'hhr-checklist-action-menu';
    menu.className = 'hhr-checklist-action-menu';
    menu.popover = 'auto';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Escalas HHR');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'hhr-checklist-trigger';
    trigger.textContent = trigger.title = 'Escalas HHR';
    trigger.setAttribute('aria-label', trigger.title);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-controls', menu.id);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.popoverTargetElement = menu;

    for (const template of templates) {
      const item = button('', () => {
        menu.hidePopover();
        trigger.focus({ preventScroll: true });
        void open(template.id);
      });
      const caption = document.createElement('span');
      const [title, suffix = ''] = template.menuTitle.split(/(?= \()/);
      caption.append(Object.assign(document.createElement('strong'), { textContent: title }), suffix);
      item.append(caption);
      item.setAttribute('role', 'menuitem');
      item.tabIndex = -1;
      if (template.scaleGroup === 'braden') item.className = 'is-braden';
      menu.append(item);
    }
    const first = menu.firstElementChild;
    if (first) first.autofocus = true;
    const status = document.createElement('span');
    status.className = 'hhr-checklist-action-status';
    status.hidden = true;
    menu.append(status);

    menu.addEventListener('beforetoggle', event => {
      const opening = event.newState === 'open';
      trigger.setAttribute('aria-expanded', String(opening));
    });
    trigger.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      if (!menu.matches(':popover-open')) trigger.click();
      first?.focus({ preventScroll: true });
    });
    menu.addEventListener('keydown', event => {
      const items = Array.from(menu.querySelectorAll('[role=menuitem]:not([hidden])'));
      const index = items.indexOf(document.activeElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        menu.hidePopover();
        trigger.focus({ preventScroll: true });
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const target = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
          (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[target].focus({ preventScroll: true });
      }
      event.stopPropagation();
    });
    menu.addEventListener('focusout', event => {
      if (event.relatedTarget && !root.contains(event.relatedTarget) && menu.matches(':popover-open')) menu.hidePopover();
    });
    // The native title bar also handles mouse gestures to move and resize the editor.
    for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
      root.addEventListener(type, event => event.stopPropagation());
    }
    root.append(trigger, menu);
    return {
      root, trigger,
      update(inserted) {
        const message = inserted ? 'Escala insertada · guardar en Eloísa' : '';
        if (status.textContent !== message) {
          status.textContent = message;
          status.hidden = !message;
        }
      },
    };
  }
  globalThis.HhrChecklistActions = Object.freeze({ create });
})();
