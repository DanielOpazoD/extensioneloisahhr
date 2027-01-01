/**
 * The nurse's templates in any text field of Eloísa (owner, 28-11-2026): «/» at the start of a word, or the small
 * button that appears on a focused field, opens them; the arrows choose, Enter or Tab inserts one with its fields
 * filled from the ficha, and the first field the ficha does not show stays selected to be written. Escape closes
 * and leaves the «/». Eloísa's field keeps the focus all along, so her dialogs keep theirs.
 *
 * The text goes in as typing does (insertText): Eloísa's form sees the change and Ctrl+Z undoes it.
 */
(() => {
  'use strict';
  const model = globalThis.HhrNurseTemplatesModel, fields = globalThis.HhrNurseTemplatesFields, clinical = globalThis.HhrNurseTemplatesClinical;
  const episode = () => globalThis.HhrEloisaMap.episodeOf(location) || null;
  const DATA_MS = 60_000, DATA_WAIT_MS = 6000;
  const OWNER = 'hhrTemplatesOwner', token = Math.random().toString(36).slice(2);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const MAX_SHOWN = 8, FRESH_MS = 30_000;
  const TEXT_INPUT = 'input:not([type]), input[type="text"]';
  const ask = (...args) => globalThis.HhrNurseTemplatesChannel.ask(...args);

  // A field of Eloísa where one writes: not ours, not read-only, not a search box.
  function writable(el) {
    if (!el || el.closest?.('[data-hhr-templates-ui]') || el.disabled || el.readOnly) return false;
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLInputElement) return el.matches(TEXT_INPUT) && el.getAttribute('role') !== 'combobox' && !el.closest('[role="search"]');
    return el.isContentEditable === true;
  }
  const isText = el => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

  // The «/» that opened the list, and what has been typed after it, up to the caret.
  function trigger(el) {
    if (isText(el)) {
      const caret = el.selectionStart;
      if (caret === null || caret !== el.selectionEnd) return null;
      const before = el.value.slice(0, caret), slash = before.lastIndexOf('/');
      if (slash < 0 || (slash > 0 && !/\s/.test(before[slash - 1])) || /\n/.test(before.slice(slash)) || caret - slash > 32) return null;
      // «ambos / ninguno»: a space right after the «/» is writing, not a search.
      if (/^\s/.test(before.slice(slash + 1))) return null;
      return { start: slash, end: caret, query: before.slice(slash + 1) };
    }
    const selection = getSelection();
    const node = selection?.focusNode;
    if (!selection?.isCollapsed || node?.nodeType !== 3 || !el.contains(node)) return null;
    const before = node.textContent.slice(0, selection.focusOffset), slash = before.lastIndexOf('/');
    if (slash < 0 || (slash > 0 && !/\s/.test(before[slash - 1])) || selection.focusOffset - slash > 32) return null;
    if (/^\s/.test(before.slice(slash + 1))) return null;
    return { node, start: slash, end: selection.focusOffset, query: before.slice(slash + 1) };
  }

  // Replace [start, end) of the field with text, as typing would, and select the first field still to write.
  function insert(el, range, filled) {
    el.focus();
    if (isText(el)) {
      el.setSelectionRange(range.start, range.end);
      const before = el.value;
      const next = before.slice(0, range.start) + filled.text + before.slice(range.end);
      if (el.maxLength >= 0 && next.length > el.maxLength) return;
      document.execCommand?.('insertText', false, filled.text);
      if (el.value === before && before !== next) {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, next);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: filled.text }));
      }
      const first = filled.pending[0];
      if (first) el.setSelectionRange(range.start + first.start, range.start + first.end);
      else el.setSelectionRange(range.start + filled.text.length, range.start + filled.text.length);
      return;
    }
    if (range.node) {
      const selection = getSelection(), target = document.createRange();
      target.setStart(range.node, range.start);
      target.setEnd(range.node, range.end);
      selection.removeAllRanges();
      selection.addRange(target);
    }
    document.execCommand?.('insertText', false, filled.text);
  }

  const MIRROR_PROPS = [
    'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth',
    'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize',
  ];
  // Where the caret of a textarea is drawn: a single reused mirror inside the picker's Shadow DOM
  // so typing '/' never mutates document.body or wakes watchBodyChildren observers (DEC-220).
  function createCaretMeasurer(shadow, documentRef) {
    let mirror = null, mark = null, lastKey = '', lastPoint = null;
    return (el, index) => {
      const box = el.getBoundingClientRect();
      if (!(el instanceof HTMLTextAreaElement)) return { x: box.left, y: box.bottom };
      const key = `${index}:${el.scrollTop}:${el.scrollLeft}:${box.left}:${box.top}:${box.width}:${el.value.length}`;
      if (lastPoint && lastKey === key && lastPoint.el === el) return lastPoint.pt;
      const style = getComputedStyle(el);
      if (!mirror) {
        mirror = documentRef.createElement('div');
        Object.assign(mirror.style, {
          position: 'fixed', visibility: 'hidden', pointerEvents: 'none',
          whiteSpace: 'pre-wrap', overflowWrap: 'break-word', left: '0', top: '0',
        });
        mark = documentRef.createElement('span');
        mark.textContent = '\u200b';
        shadow.append(mirror);
      }
      for (const name of MIRROR_PROPS) mirror.style[name] = style[name];
      mirror.textContent = el.value.slice(0, index);
      mirror.append(mark);
      const top = mark.offsetTop, left = mark.offsetLeft, line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
      mirror.textContent = '';
      const pt = {
        x: Math.min(box.right - 24, box.left + left - el.scrollLeft),
        y: Math.min(box.bottom, box.top + top - el.scrollTop + line + 4),
      };
      lastKey = key;
      lastPoint = { el, pt };
      return pt;
    };
  }

  function create({ documentRef = document } = {}) {
    let view = null, loadedAt = 0, loading = null, disposed = false;
    let state = null; // { field, range, query, matches, selected }
    documentRef.querySelectorAll('[data-hhr-templates-ui="picker"]').forEach(el => el.remove());
    const host = documentRef.createElement('div');
    host.setAttribute('data-hhr-templates-ui', 'picker');
    // Out of the flow of whatever it is mounted in: Eloísa's dialog keeps its layout and gaps.
    host.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0';
    const shadow = host.attachShadow({ mode: 'open' });
    // Only the list (owner, 29-11-2026): the rest behind ⋯, and a word on the state only when something needs her.
    shadow.innerHTML = `<style>${globalThis.HhrNurseTemplatesStyles?.picker || ''}</style>
      <div class="panel" role="listbox" aria-label="Plantillas" hidden><div class="head">
        <button type="button" data-act="new" hidden>Nueva plantilla</button>
        <button type="button" data-act="manage">Mis plantillas</button><span class="status"></span>
        <button type="button" class="more" aria-label="Más opciones" aria-haspopup="menu">⋯</button></div><ul></ul>
        <div class="account" hidden><span role="status"></span><button type="button" data-act="link" hidden>Vincular HHR</button></div>
        <div class="more-menu" role="menu" hidden><button type="button" role="menuitem" data-act="save">Guardar este texto como plantilla</button>
          <button type="button" role="menuitem" data-act="patient">Datos de este paciente</button></div></div>
      <button class="chip" type="button" title="Plantillas (o escribe «/»)" aria-label="Plantillas" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h7l4 4v12H7z M14 4v4h4 M10 12h5 M10 16h3"/></svg></button>`;
    const panel = shadow.querySelector('.panel'), list = shadow.querySelector('ul'), chip = shadow.querySelector('.chip');
    const head = shadow.querySelector('.status'), moreMenu = shadow.querySelector('.more-menu');
    const caretPoint = createCaretMeasurer(shadow, documentRef);
    let chipField = null;

    // Inside Eloísa's open dialog when there is one: her focus guard counts us as part of it.
    const mount = field => {
      const parent = field?.closest('.MuiModal-root, [role="dialog"]') || documentRef.body;
      if (host.parentElement !== parent) parent.append(host);
    };

    function load(force = false) {
      if (!force && view && Date.now() - loadedAt < FRESH_MS) return Promise.resolve(view);
      const cached = !view && !force;
      loading ||= ask(cached ? 'status' : 'list').then(result => {
        view = result; loadedAt = Date.now(); loading = null;
        if (cached && result?.linked && !result.expired) {
          view = { ...result, checking: true };
          const checking = view;
          void ask('list').catch(() => ({ ...result, error: 'No se pudo comprobar la sincronización.' })).then(fresh => {
            if (view !== checking) return;
            view = fresh;
            loadedAt = Date.now();
            if (state) render();
          });
        }
        return view;
      }, error => { loading = null; throw error; });
      return loading;
    }

    function status() {
      if (!view) return 'Cargando…';
      if (view.error) return view.error;
      if (state.simple) {
        if (view.expired) return 'Sesión vencida';
        if (!view.linked) return 'Solo en este equipo';
        if (view.pending) return 'Cambios pendientes';
        if (view.slow) return 'HHR tarda en responder';
        return view.checking || !view.syncedAt ? 'Comprobando HHR…' : 'Sincronizadas con HHR';
      }
      if (view.expired) return 'Tu sesión de plantillas venció: vuelve a ingresar en Mis plantillas.';
      return view.pending ? view.pending + ' por enviar a HHR' : '';
    }

    // This patient's data for the fields, read once a minute at most; what does not arrive in time stays unknown.
    let patient = null;
    function dataFor(encId) {
      if (!encId) return Promise.resolve({});
      if (patient?.encId !== encId || Date.now() - patient.at > DATA_MS) {
        const entry = { encId, at: Date.now(), promise: null };
        entry.promise = ask('fields', { encId }).catch(() => {
          if (patient === entry) patient = null;
          return {};
        });
        patient = entry;
      }
      return Promise.race([patient.promise, new Promise(resolve => setTimeout(() => resolve({}), DATA_WAIT_MS))]);
    }

    // Signs without a time, and more than one measurement today: which one, the latest first.
    function renderTimes() {
      const today = model.clock().fecha;
      head.textContent = '¿De qué toma de signos?';
      list.replaceChildren(...state.matches.map((row, index) => {
        const option = documentRef.createElement('li');
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(index === state.selected));
        const title = documentRef.createElement('strong'), preview = documentRef.createElement('span');
        title.textContent = (row.date === today ? row.time : row.date + ' ' + row.time) + (index === 0 ? ' · la última' : '');
        preview.textContent = clinical.signsLine(row);
        option.append(title, preview);
        option.addEventListener('mousedown', event => { event.preventDefault(); choose(index); });
        return option;
      }));
      place();
    }

    function render() {
      if (!state || state.stage === 'reading') return;
      if (state.stage === 'time') return renderTimes();
      const items = (view?.items || []).filter(item => !clinical.ownField(item));
      const manage = shadow.querySelector('[data-act="manage"]');
      manage.hidden = state.simple && !items.length;
      manage.textContent = state.simple ? 'Administrar' : 'Mis plantillas';
      shadow.querySelector('[data-act="new"]').hidden = !state.simple;
      state.matches = model.search(items, state.query, view?.usage).slice(0, state.simple ? items.length : MAX_SHOWN);
      state.selected = Math.min(state.selected, Math.max(0, state.matches.length - 1));
      const account = shadow.querySelector('.account'), link = account.querySelector('button');
      const accountText = account.querySelector('span');
      const tone = view?.error ? 'error' : view?.expired ? 'warn' : '';
      account.hidden = !state.simple;
      accountText.textContent = state.simple ? status() : '';
      if (state.simple && tone) accountText.dataset.tone = tone;
      else delete accountText.dataset.tone;
      link.hidden = !view || !Array.isArray(view.items) || (view.linked && !view.expired);
      link.textContent = view?.expired ? 'Reconectar' : 'Vincular HHR';
      head.textContent = state.simple ? '' : status();
      if (!state.simple && tone) head.dataset.tone = tone;
      else delete head.dataset.tone;
      list.replaceChildren(...state.matches.map((item, index) => {
        const row = documentRef.createElement('li');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(index === state.selected));
        const title = documentRef.createElement('strong'), preview = documentRef.createElement('span');
        title.textContent = item.title;
        if (state.simple) row.title = 'Insertar «' + item.title + '»';
        // In words, as the editor shows it: «Signos vitales», not {signos}.
        preview.textContent = (item.body.split('\n').find(line => line.trim()) || '')
          .replace(/\{([^{}\n]{1,40})\}/g, (whole, code) => globalThis.HhrNurseTemplatesTokens?.label(code) || whole);
        row.append(title, preview);
        row.addEventListener('mousedown', event => { event.preventDefault(); choose(index); });
        return row;
      }));
      if (view && !state.matches.length && !view.error) {
        const empty = documentRef.createElement('li');
        empty.className = 'empty';
        empty.textContent = items.length ? 'Ninguna plantilla coincide.' :
          state.simple ? 'Aún no tienes plantillas.' : 'Crea tu primera plantilla en «Mis plantillas».';
        list.append(empty);
      }
      place();
    }

    function place() {
      const anchor = state.simple && state.field.closest('.MuiFormControl-root')?.querySelector('.hhr-writing-templates')?.getBoundingClientRect();
      const point = anchor ? { x:anchor.right, y:anchor.bottom + 4 } : caretPoint(state.field, state.range?.start ?? state.field.selectionStart ?? 0);
      panel.hidden = false;
      const width = panel.offsetWidth, height = panel.offsetHeight;
      const x = Math.max(8, Math.min(anchor ? point.x - width : point.x, innerWidth - width - 8));
      const y = point.y + height + 8 > innerHeight ? Math.max(8, point.y - height - 28) : point.y;
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
    }

    function open(field, range, simple = false) {
      if (simple && state?.simple && state.field === field) return close();
      mount(field);
      if (simple) {
        view = null;
        moreMenu.hidden = true;
      }
      panel.classList.toggle('simple', simple);
      const button = field.closest('.MuiFormControl-root')?.querySelector('.hhr-writing-templates');
      button?.setAttribute('aria-expanded', String(simple));
      state = { field, range, simple, button, query: range?.query || '', matches: [], selected: 0 };
      render();
      load().then(render, error => { view = { items: [], error: error.message }; render(); });
    }
    function close() {
      state?.button?.setAttribute('aria-expanded', 'false');
      state = null;
      panel.hidden = true;
      moreMenu.hidden = true;
    }

    function choose(index) {
      if (state?.stage === 'time') return finish(state.pending, state.matches[index]?.order || null);
      const item = state?.matches[index];
      if (!item || state.stage === 'reading') return;
      const { field } = state;
      const range = state.range || (isText(field) ? { start: field.selectionStart, end: field.selectionEnd } : null);
      // The nurse's own fields first ({firma}); then the ficha fills the rest.
      const body = clinical.expandOwn(item.body, clinical.ownFields(view?.items || []));
      const current = state, encId = episode();
      const original = isText(field) ? field.value : field.innerText;
      const valid = () => field.isConnected && writable(field) && episode() === encId &&
        (isText(field) ? field.value : field.innerText) === original &&
        (!isText(field) || (field.selectionStart === (current.range ? range.end : range.start) && field.selectionEnd === range.end));
      state.stage = 'reading';
      head.textContent = 'Leyendo la ficha de este paciente…';
      (body.includes('{') ? dataFor(encId) : Promise.resolve({})).then(data => {
        if (state !== current) return;
        if (!valid()) return close();
        const pending = { item, body, data, field, valid, range: range || {} };
        const today = model.clock().fecha, rows = (data.vitals || []).filter(row => row.date === today);
        if (clinical.asksForTime(body) && rows.length > 1) {
          Object.assign(state, { stage: 'time', matches: rows, selected: 0, pending });
          render();
        } else finish(pending, null);
      });
    }
    function finish({ item, body, data, field, valid, range }, chosen) {
      close();
      if (!valid()) return;
      const values = body.includes('{') ? clinical.resolver({ data, page: fields.read(documentRef), overrides: data.overrides || {}, chosen }) : {};
      insert(field, range, model.fill(body, values));
      void ask('used', { id: item.id }).catch(() => {});
    }

    function openManager(body, pane = 'templates', selectedId = null) {
      const simple = state?.simple, anchor = state?.field || chipField || documentRef.activeElement;
      close();
      globalThis.HhrNurseTemplatesManager?.open({ body, simple, view: pane, anchor, selectedId,
        onChange: next => { view = next; loadedAt = Date.now(); },
        // A value changed for this patient in «Campos de este paciente» goes in with the next template.
        onClose: () => { patient = null; } });
    }
    shadow.querySelector('[data-act="save"]').addEventListener('mousedown', event => {
      event.preventDefault();
      const field = state?.field;
      const text = !field ? '' : isText(field) ? field.value : field.innerText;
      const range = state?.range;
      openManager(range && isText(field) ? text.slice(0, range.start) + text.slice(range.end) : text);
    });
    shadow.querySelector('[data-act="link"]').addEventListener('mousedown', event => { event.preventDefault(); openManager('', 'login'); });
    shadow.querySelector('[data-act="new"]').addEventListener('mousedown', event => { event.preventDefault(); openManager(''); });
    shadow.querySelector('[data-act="manage"]').addEventListener('mousedown', event => {
      event.preventDefault();
      openManager('', 'templates', state?.simple && !state.stage ? state.matches[state.selected]?.id : null);
    });
    shadow.querySelector('[data-act="patient"]').addEventListener('mousedown', event => { event.preventDefault(); openManager('', 'patient'); });
    // The field keeps the focus: ⋯ answers the press, not a click.
    shadow.querySelector('.more').addEventListener('mousedown', event => {
      event.preventDefault();
      moreMenu.hidden = !moreMenu.hidden;
      shadow.querySelector('[data-act="patient"]').hidden = !episode();
      place();
    });
    chip.addEventListener('mousedown', event => {
      event.preventDefault();
      if (chipField) { if (state) close(); else open(chipField, null); }
    });

    const owned = () => !disposed && documentRef.documentElement.dataset[OWNER] === token &&
      (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
    const onInput = event => {
      if (!owned()) return dispose();
      const field = event.target;
      if (!writable(field)) return;
      const range = trigger(field);
      if (field === chipField) showChip();
      if (range && (state?.field === field || event.data === '/' || state)) open(field, range);
      else if (state?.field === field && state.range) close();
    };
    const onKey = event => {
      if (!owned()) { dispose(); return; }
      if (!state || event.target !== state.field) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        state.selected = (state.selected + (event.key === 'ArrowDown' ? 1 : -1) + Math.max(1, state.matches.length)) % Math.max(1, state.matches.length);
      } else if ((event.key === 'Enter' || event.key === 'Tab') && state.matches.length) choose(state.selected);
      else if (event.key === 'Escape') close();
      else return;
      event.preventDefault();
      event.stopPropagation();
      if (state && !state.stage && state.matches.length) {
        for (const [index, row] of [...list.children].entries()) row.setAttribute('aria-selected', String(index === state.selected));
        list.children[state.selected]?.scrollIntoView({ block: 'nearest' });
      } else if (state) render();
    };
    const onFocus = event => {
      if (!owned()) return dispose();
      const field = event.target;
      if (state && field !== state.field && !(state.simple && field === state.button)) close();
      if (!writable(field) || (isText(field) && field.offsetHeight < 30)) { chip.hidden = true; chipField = null; return; }
      chipObserver?.disconnect();
      chipField = field;
      if (field.closest('.MuiDialog-paper')) chipObserver?.observe(field);
      mount(field);
      showChip();
    };
    // The icon of the field only while it is empty or under the pointer: not at every click in a note.
    let hovering = false;
    function showChip() {
      if (!chipField || chipField.closest('.MuiFormControl-root')?.querySelector('.hhr-writing-templates')) { chip.hidden = true; return; }
      const empty = !(isText(chipField) ? chipField.value : chipField.innerText || '').trim();
      const writing = chipField.hasAttribute('data-hhr-writing-field');
      chip.hidden = !(writing || empty || hovering);
      if (chip.hidden) return;
      if (writing) {
        const box = (chipField.closest('.MuiInputBase-root') || chipField).getBoundingClientRect();
        const content = chipField.closest('.MuiDialogContent-root')?.getBoundingClientRect();
        const top = box.top - chip.offsetHeight - 2;
        if (!box.width || top < (content?.top ?? 0)) { chip.hidden = true; return; }
        chip.style.left = Math.round(box.right - chip.offsetWidth) + 'px';
        chip.style.top = Math.round(top) + 'px';
        return;
      }
      const box = chipField.getBoundingClientRect();
      chip.style.left = Math.max(4, box.right - 30) + 'px';
      chip.style.top = Math.max(4, box.top + 4) + 'px';
    }
    const chipObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(showChip) : null;
    const onPointer = event => {
      if (!owned()) { dispose(); return; }
      const next = Boolean(chipField) && (event.target === chipField || event.target === host);
      if (next !== hovering) { hovering = next; showChip(); }
    };
    const onBlur = event => {
      if (!owned()) { dispose(); return; }
      if (event.target === chipField && !shadow.activeElement) setTimeout(() => {
        if (documentRef.activeElement !== chipField) { chip.hidden = true; chipField = null; close(); }
      }, 150);
    };
    const outside = event => {
      if (!owned()) { dispose(); return; }
      if (state?.simple && event.target !== host && !event.target.closest?.('.hhr-writing-templates')) close();
    };
    documentRef.addEventListener('pointerdown', outside, true);
    let scrollRaf = 0;
    const onScroll = () => {
      if (!owned()) { dispose(); return; }
      if (!state && chip.hidden) return;
      if (scrollRaf) return;
      const run = () => { scrollRaf = 0; if (!owned()) { dispose(); return; } if (state) place(); else showChip(); };
      if (typeof requestAnimationFrame === 'function') scrollRaf = requestAnimationFrame(run);
      else run();
    };
    const onRoute = () => {
      if (!owned()) { dispose(); return; }
      if (/^\/auth(?:\/|$)/i.test(String(location.pathname || ''))) {
        view = null; loadedAt = 0; loading = null; patient = null; close();
        return;
      }
      if (patient && patient.encId !== episode()) patient = null;
    };
    const onSignature = event => {
      if (!owned()) { dispose(); return; }
      if (event?.detail?.accepted === true) patient = null;
    };
    const sigEvent = globalThis.HhrEloisaMap?.SIGNATURE_RESULT || 'hhr:fichamedico-signature-result';

    documentRef.documentElement.dataset[OWNER] = token;
    const stopOwnerWatch = globalThis.HhrDomObserverHub?.watchRootAttribute?.('data-hhr-templates-owner', () => {
      if (!owned()) dispose();
    }) || null;
    documentRef.addEventListener('input', onInput, true);
    documentRef.addEventListener('keydown', onKey, true);
    documentRef.addEventListener('focusin', onFocus, true);
    documentRef.addEventListener('focusout', onBlur, true);
    documentRef.addEventListener('pointerover', onPointer, true);
    addEventListener('scroll', onScroll, true);
    addEventListener('resize', onScroll);
    addEventListener('popstate', onRoute);
    addEventListener('hhr:fichamedico-locationchange', onRoute);
    addEventListener(sigEvent, onSignature);
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (scrollRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
      stopOwnerWatch?.();
      documentRef.removeEventListener('pointerdown', outside, true);
      documentRef.removeEventListener('input', onInput, true);
      documentRef.removeEventListener('keydown', onKey, true);
      documentRef.removeEventListener('focusin', onFocus, true);
      documentRef.removeEventListener('focusout', onBlur, true);
      documentRef.removeEventListener('pointerover', onPointer, true);
      removeEventListener('scroll', onScroll, true);
      removeEventListener('resize', onScroll);
      removeEventListener('popstate', onRoute);
      removeEventListener('hhr:fichamedico-locationchange', onRoute);
      removeEventListener(sigEvent, onSignature);
      chipObserver?.disconnect();
      host.remove();
    }
    function syncField(field, hadInput = false) {
      if (!field || !owned() || !writable(field)) return;
      onFocus({ target: field });
      if (hadInput) {
        const range = trigger(field);
        if (range) open(field, range);
      }
    }
    return { open, close, dispose, syncField, reload: () => load(true) };
  }

  globalThis.HhrNurseTemplatesPicker = Object.freeze({ create, trigger, insert, writable });
})();
