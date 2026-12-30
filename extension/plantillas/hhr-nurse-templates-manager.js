/**
 * «Mis plantillas»: the nurse creates, edits and deletes her templates and her own fields, and links her HHR account
 * on this computer (owner, 28-11-2026). Minimal on purpose (owner, 29-11-2026): a name and a text where the fields
 * are pills in words; the fields come from «Insertar dato»; her own fields fold under the list; the sync state is
 * a dot unless something needs her; a preview and the patient's data are there when looked for.
 *
 * The RUT and password are typed in the extension's own page (plantillas-login.html), in its own window: Eloísa's page
 * cannot read that frame, and the password goes from it straight to the service worker.
 */
(() => {
  'use strict';
  const model = globalThis.HhrNurseTemplatesModel, tokens = globalThis.HhrNurseTemplatesTokens;
  const ask = (...args) => globalThis.HhrNurseTemplatesChannel.ask(...args);
  const clinical = globalThis.HhrNurseTemplatesClinical, fields = globalThis.HhrNurseTemplatesFields;
  const episode = () => globalThis.HhrEloisaMap.episodeOf(location) || null;

  function open({ body = '', simple = false, selectedId = null, anchor = null, view: start = 'templates',
    onChange = () => {}, onClose = () => {}, documentRef = document } = {}) {
    documentRef.querySelectorAll('[data-hhr-templates-ui="manager"]').forEach(node => node.remove());
    const host = documentRef.createElement('div');
    host.setAttribute('data-hhr-templates-ui', 'manager');
    // Out of the flow of whatever it is mounted in: Eloísa's dialog keeps its layout and gaps.
    host.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0';
    // Inside Eloísa's open dialog, when there is one, so her focus guard counts this one as hers.
    (anchor?.closest?.('.MuiModal-root, [role="dialog"]') || documentRef.body).append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${globalThis.HhrNurseTemplatesStyles?.manager || ''}</style>
      <dialog aria-labelledby="title"><div class="frame">
        <header><h2 id="title">Mis plantillas</h2>
          <span class="sync"><span class="dot" aria-hidden="true"></span><span class="state"></span></span>
          <button type="button" class="link link-account" hidden>Sincronizar con mi cuenta HHR</button>
          <button type="button" class="close" aria-label="Cerrar"></button></header>
        <div class="body">
          <aside><input type="search" placeholder="Buscar" aria-label="Buscar plantillas"><ul class="templates"></ul>
            <details class="own"><summary>Mis campos <span class="count"></span></summary><ul class="own-list"></ul></details>
            <button type="button" class="secondary new">+ Nueva plantilla</button>
            <button type="button" class="link unlink-account" hidden>Cerrar sesión en este equipo</button></aside>
          <section class="editor">
            <input name="title" maxlength="${model.LIMITS.title}" autocomplete="off" aria-label="Nombre" placeholder="Nombre de la plantilla">
            <div class="toolbar"><button type="button" class="insert" aria-haspopup="menu">Insertar dato</button>
              <span class="kind"></span></div>
            <div class="text" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="Texto"
              data-placeholder="Escribe la plantilla. Con «Insertar dato» agregas lo que cambia en cada paciente."></div>
            <details class="preview"><summary>Cómo se verá con este paciente</summary><div class="preview-text"></div></details>
            <div class="actions"><button type="button" class="link danger remove" hidden>Eliminar</button>
              <span class="message" role="status"></span><button type="button" class="primary save">Guardar</button></div>
          </section>
          <section class="login-pane" hidden></section>
          <section class="patient-pane" hidden></section>
        </div></div></dialog>`;
    const $ = selector => shadow.querySelector(selector);
    const dialog = $('dialog'), list = $('.templates'), search = $('aside input'), title = $('[name="title"]'), text = $('.text');
    const message = $('.message'), editor = $('.editor'), loginPane = $('.login-pane'), patientPane = $('.patient-pane');
    if (simple) {
      dialog.classList.add('simple');
      text.dataset.placeholder = 'Texto reutilizable, sin datos personales';
      $('.new').textContent = 'Nueva plantilla';
      $('.unlink-account').textContent = 'Desvincular HHR';
      $('.close').before($('.unlink-account'));
      $('.unlink-account').title = 'Desvincular plantillas en este equipo';
      $('.remove').title = 'Eliminar plantilla';
    }
    const encId = episode();
    let view = null, current = null, kind = 'template', range = null, patientData = null, busy = false;
    let savedSnapshot = { title: '', body: '' };
    const currentSnapshot = () => ({ title: title.value, body: tokens.serialize(text) });
    const isDirty = () => {
      const now = currentSnapshot();
      return now.title !== savedSnapshot.title || now.body !== savedSnapshot.body;
    };
    const setBusy = next => {
      busy = next;
      for (const selector of ['.save', '.remove', '.unlink-account']) {
        const button = $(selector);
        if (button) button.disabled = next;
      }
    };
    // Asked in a dialog of the extension, never the browser's confirm() (DEC-127): the button says what it does.
    const confirmed = options => globalThis.HhrNurseTemplatesConfirm.ask({ container: $('.frame'), documentRef, ...options });
    const confirmDiscard = async () => !isDirty() || await confirmed({
      question: '¿Descartar los cambios sin guardar?',
      detail: 'Lo que escribiste en esta plantilla se perderá.',
      action: 'Descartar cambios',
      danger: true,
    });

    const ownNames = () => (view?.items || []).map(item => clinical.ownField(item)).filter(Boolean);
    const isOwn = item => Boolean(clinical.ownField(item));
    const patient = () => (patientData ||= encId ? ask('fields', { encId }).catch(() => ({})) : Promise.resolve({}));

    // The caret of the text, kept while a menu has the focus, so a pill goes where she was writing.
    const keepCaret = () => {
      const selection = shadow.getSelection?.() || documentRef.getSelection();
      const at = selection?.rangeCount && selection.getRangeAt(0);
      if (at && text.contains(at.startContainer)) range = at.cloneRange();
    };
    text.addEventListener('keyup', keepCaret);
    text.addEventListener('mouseup', keepCaret);
    text.addEventListener('blur', keepCaret);
    const insertMenu = globalThis.HhrNurseTemplatesInsert.create({ container: $('.frame'), documentRef, own: ownNames,
      drugs: async () => ((await patient()).medications || []).map(drug => drug.name),
      onPick: code => { tokens.insert(text, code, range, documentRef); keepCaret(); text.focus(); },
      onCreateField: async () => { if (!busy && await confirmDiscard()) edit(null, 'field'); } });
    $('.insert').addEventListener('click', event => insertMenu.toggle(event.currentTarget));

    function render() {
      const waiting = view?.pending || view?.slow || view?.error || !view?.syncedAt || view?.checking;
      const state = view?.expired ? 'expired' : !view?.linked ? 'local' : waiting ? 'pending' : 'synced';
      const words = { local: 'Guardadas solo en este equipo', expired: 'Tu sesión venció: vuelve a ingresar',
        pending: 'Sincronizando con HHR…', synced: 'Sincronizadas con HHR' + (view?.name ? ' · ' + view.name : '') }[state];
      $('.sync').dataset.state = state;
      $('.sync').title = words;
      // In words only when it needs her; otherwise the dot says it, and its tooltip.
      $('.state').textContent = view?.error || (state === 'expired' || state === 'pending' ? words : '');
      $('.link-account').hidden = Boolean(view?.linked && !view.expired);
      $('.link-account').textContent = view?.expired ? 'Volver a ingresar' : 'Sincronizar con mi cuenta HHR';
      $('.unlink-account').hidden = !view?.linked;
      const templates = (view?.items || []).filter(item => !isOwn(item));
      const shown = search.value.trim() ? model.search(templates, search.value, view?.usage) : templates;
      list.replaceChildren(...shown.map(item => row(item, item.title)));
      if (simple) {
        search.hidden = templates.length < 6 && !search.value;
        dialog.classList.toggle('first', !templates.length);
        $('.new').classList.toggle('active', !current);
        $('.link-account').textContent = view?.expired ? 'Reconectar' : 'Vincular HHR';
      }
      if (!shown.length) list.append(note(templates.length ? 'Ninguna coincide.' : 'Aún no tienes plantillas.'));
      const own = (view?.items || []).filter(isOwn);
      $('.own .count').textContent = own.length ? '(' + own.length + ')' : '';
      const create = documentRef.createElement('button');
      create.type = 'button';
      create.className = 'link';
      create.textContent = '+ Crear campo';
      create.addEventListener('click', async () => { if (!busy && await confirmDiscard()) edit(null, 'field'); });
      const last = documentRef.createElement('li');
      last.append(create);
      $('.own-list').replaceChildren(...own.map(item => row(item, clinical.ownField(item))), last);
    }
    const note = words => Object.assign(documentRef.createElement('li'), { className: 'empty', textContent: words });
    function row(item, words) {
      const li = documentRef.createElement('li'), button = documentRef.createElement('button');
      button.type = 'button';
      button.textContent = words;
      button.title = words;
      if (item.id === current) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', async () => {
        if (busy) return;
        if (item.id === current) { showEditor(); return; }
        if (await confirmDiscard()) edit(item);
      });
      li.append(button);
      return li;
    }

    function edit(item, as = isOwn(item) ? 'field' : 'template') {
      current = item?.id || null;
      kind = as;
      title.value = as === 'field' ? clinical.ownField(item) || '' : item?.title || '';
      title.placeholder = as === 'field' ? 'Nombre del campo, p. ej. firma' : 'Nombre de la plantilla';
      $('.kind').textContent = as === 'field' ? 'Campo propio: su texto se escribe donde lo insertes.' : '';
      tokens.render(text, item?.body ?? '', documentRef);
      range = null;
      $('.remove').hidden = !current;
      if (simple) $('.save').textContent = current ? 'Guardar cambios' : 'Guardar';
      say('');
      savedSnapshot = currentSnapshot();
      showEditor();
      render();
      refreshPreview();
      (item ? text : title).focus();
    }
    function showEditor() {
      editor.hidden = false; loginPane.hidden = true; patientPane.hidden = true;
      dialog.classList.remove('linking');
      removeEventListener('focus', checkLogin);
      loginPane.replaceChildren();
      $('#title').textContent = 'Mis plantillas';
    }
    const apply = next => { view = next; onChange(next); render(); };
    const say = (words, tone = 'ok') => { message.textContent = words; message.dataset.tone = tone; };
    const fail = error => say(error.message, 'error');

    // The preview reads this patient only when it is opened.
    async function refreshPreview() {
      if (!$('.preview').open) return;
      const own = clinical.ownFields(view?.items || []), data = await patient();
      const values = clinical.resolver({ data, page: fields.read(documentRef), overrides: data.overrides || {} });
      const filled = model.fill(clinical.expandOwn(tokens.serialize(text), own), values).text;
      $('.preview-text').textContent = filled.replace(/\{([^{}\n]{1,40})\}/g, (_whole, code) => '[' + tokens.label(code) + ']') ||
        'Escribe la plantilla para verla con los datos de este paciente.';
    }
    $('.preview').addEventListener('toggle', refreshPreview);
    let previewTimer = null;
    text.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(refreshPreview, 400); });
    // What was pasted with braces becomes pills when she leaves the text.
    text.addEventListener('blur', () => {
      if ([...text.childNodes].some(node => node.nodeType === 3 && /\{[^{}\n]+\}/.test(node.textContent))) {
        tokens.render(text, tokens.serialize(text), documentRef);
      }
    });

    $('.save').addEventListener('click', async () => {
      if (busy) return;
      const name = title.value.trim().replace(/^\{|\}$/g, '');
      if (simple && /^\{.+\}$/.test(title.value.trim())) { say('Escribe un nombre sin llaves.', 'error'); return; }
      if (kind === 'field' && !/^[\p{L}\p{N}_-]{1,24}$/u.test(name)) { say('El nombre del campo: una palabra, sin espacios.', 'error'); return; }
      setBusy(true);
      say('Guardando…');
      try {
        const submitted = currentSnapshot();
        const next = await ask('save', { item: { id: current || undefined, title: kind === 'field' ? '{' + name + '}' : submitted.title,
          body: submitted.body } });
        // The local save can succeed before HHR sync. Edits during the request are still unsaved.
        if (next.saved) {
          current = next.saved;
          savedSnapshot = submitted;
        }
        apply(next);
        $('.remove').hidden = !current;
        if (simple && current) $('.save').textContent = 'Guardar cambios';
        const saved = !next.linked ? 'Guardada. Solo en este equipo.' :
          next.pending || next.expired || next.slow ? 'Guardada. Pendiente de sincronización.' : 'Guardada. Sincronizada con HHR.';
        // Sync issues already appear in the header. Keep the editor feedback about this save.
        say(next.error && !next.saved ? next.error : isDirty() ? 'Hay cambios sin guardar.' :
          next.error ? 'Guardada en este equipo.' : saved, next.error && !next.saved ? 'error' : 'ok');
      } catch (error) { fail(error); } finally { setBusy(false); }
    });
    $('.remove').addEventListener('click', async () => {
      if (busy) return;
      const id = current, field = kind === 'field';
      if (!id || !(await confirmed({ question: `¿Eliminar ${field ? 'el campo' : 'la plantilla'} «${title.value}»?`,
        detail: view?.linked ? 'Se elimina también de tu cuenta HHR.' : 'Se elimina de este equipo.',
        action: field ? 'Eliminar campo' : 'Eliminar plantilla' }))) return;
      setBusy(true);
      try { apply(await ask('remove', { id })); edit(null); } catch (error) { fail(error); } finally { setBusy(false); }
    });
    $('.new').addEventListener('click', async () => {
      if (busy || !await confirmDiscard()) return;
      search.value = '';
      edit(null);
    });
    for (const node of [title, text]) node.addEventListener('input', () => { if (!busy) say(''); });
    editor.addEventListener('keydown', event => {
      if (event.key.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !busy) $('.save').click();
    });
    search.addEventListener('input', render);
    // Signing out drops here what has not reached her account yet: only then is it said, in red.
    $('.unlink-account').addEventListener('click', async () => {
      if (busy) return;
      const pending = view?.pending || 0;
      const lost = pending === 1 ? 'Un cambio aún no llega a tu cuenta HHR: se pierde al cerrar la sesión.'
        : `${pending} cambios aún no llegan a tu cuenta HHR: se pierden al cerrar la sesión.`;
      if (!(await confirmed({ question: '¿Cerrar tu sesión de plantillas en este equipo?', action: 'Cerrar sesión',
        detail: pending ? lost : 'Tus plantillas siguen en tu cuenta HHR.', danger: pending > 0 }))) return;
      setBusy(true);
      try { apply(await ask('signOut')); edit(null); } catch (error) { fail(error); } finally { setBusy(false); }
    });
    $('.link-account').addEventListener('click', showLogin);
    async function checkLogin() {
      if (!host.isConnected || loginPane.hidden || !documentRef.hasFocus()) return;
      try {
        const next = await ask('status');
        if (!host.isConnected || loginPane.hidden || !next.linked || next.expired) return;
        showEditor();
        apply(next);
        say(next.pending || next.error || !next.syncedAt ? 'Cuenta vinculada. Sincronización pendiente.' : 'Cuenta vinculada.');
        const fresh = await ask('list');
        if (host.isConnected && view === next) apply(fresh);
      } catch (error) { if (host.isConnected) { showEditor(); fail(error); } }
    }
    async function showLogin() {
      editor.hidden = true;
      patientPane.hidden = true;
      dialog.classList.add('linking');
      loginPane.hidden = false;
      const info = documentRef.createElement('p');
      info.setAttribute('role','status');
      info.textContent = 'Abriendo el acceso seguro a HHR…';
      const back = documentRef.createElement('button');
      back.type = 'button';
      back.className = 'link';
      back.textContent = 'Volver a Mis plantillas';
      back.addEventListener('click', showEditor);
      const again = documentRef.createElement('button');
      again.type = 'button';
      again.className = 'secondary';
      again.textContent = 'Volver a abrir';
      again.disabled = true;
      again.addEventListener('click', showLogin);
      loginPane.replaceChildren(info, back, again);
      addEventListener('focus', checkLogin);
      try {
        await ask('openLogin');
        info.textContent = 'Ingresa en la ventana de HHR. Al volver, tus plantillas se actualizarán aquí.';
      } catch (error) { info.textContent = error.message; }
      finally { again.disabled = false; }
    }
    function showPatient() {
      editor.hidden = true;
      loginPane.hidden = true;
      patientPane.hidden = false;
      $('#title').textContent = 'Datos de este paciente';
      const back = documentRef.createElement('button');
      back.type = 'button';
      back.className = 'link back';
      back.textContent = '← Mis plantillas';
      back.addEventListener('click', showEditor);
      const inner = documentRef.createElement('div');
      patientPane.replaceChildren(back, inner);
      void globalThis.HhrNurseTemplatesPatient?.render(inner, { ask, encId, documentRef });
    }
    const stopDrag = globalThis.HhrFichaWindows?.attachDialogDrag?.(dialog, $('header'));
    const close = () => {
      stopDrag?.();
      removeEventListener('focus', checkLogin);
      dialog.close();
      host.remove();
      onClose();
      anchor?.focus?.();
    };
    const requestClose = async () => {
      if (busy || shadow.querySelector('dialog.confirm')) return;
      if (await confirmDiscard()) close();
    };
    $('.close').addEventListener('click', () => { void requestClose(); });
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!insertMenu.hidden) insertMenu.close(); else void requestClose();
    });

    dialog.showModal();
    edit(body ? { title: '', body } : null);
    if (body) { current = null; $('.remove').hidden = true; title.focus(); }
    if (start === 'patient' && encId) showPatient();
    ask('status').then(async next => {
      if (!host.isConnected || busy || view) return;
      apply(next.linked && !next.expired ? { ...next, checking: true } : next);
      if (start === 'login' && (!next.linked || next.expired)) showLogin();
      const cached = view;
      const selected = selectedId && next.items.find(item => item.id === selectedId && !isOwn(item));
      if (selected && !current && !isDirty() && !editor.hidden) edit(selected);
      if (!next.linked || next.expired) return;
      const fresh = await ask('list');
      if (!host.isConnected || view !== cached || busy) return;
      apply(fresh);
      const updated = current && fresh.items.find(item => item.id === current);
      if (updated && kind === 'template' && !editor.hidden && !isDirty() &&
          (updated.title !== savedSnapshot.title || updated.body !== savedSnapshot.body)) edit(updated);
    }).catch(fail);
    return { close };
  }

  globalThis.HhrNurseTemplatesManager = Object.freeze({ open });
})();
