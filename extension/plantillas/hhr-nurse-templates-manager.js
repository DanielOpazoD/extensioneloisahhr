/**
 * «Mis plantillas»: the nurse creates, edits and deletes her templates, and links her HHR account on this
 * computer (owner, 28-11-2026). It opens from the list of the «/» or from «Guardar este texto como plantilla».
 *
 * The RUT and password are typed in the extension's own page (plantillas-login.html), framed here: Eloísa's page
 * cannot read that frame, and the password goes from it straight to the service worker.
 */
(() => {
  'use strict';
  const model = globalThis.HhrNurseTemplatesModel;
  const ask = (...args) => globalThis.HhrNurseTemplatesChannel.ask(...args);
  const LOGIN = 'plantillas-login.html';
  const clinical = globalThis.HhrNurseTemplatesClinical;
  const episode = () => /\/dashboard\/encounter-list(?:-nurse)?\/(\d{1,16})(?:[/?#]|$)/.exec(location.pathname)?.[1] || null;

  function open({ body = '', anchor = null, onChange = () => {}, onClose = () => {}, documentRef = document } = {}) {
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
          <button type="button" class="secondary patient-fields" hidden>Campos de este paciente</button>
          <div class="account"><span class="dot" aria-hidden="true"></span><span class="state"></span>
            <button type="button" class="secondary link-account" hidden>Ingresar con cuenta HHR</button>
            <button type="button" class="secondary unlink-account" hidden>Cerrar sesión en este equipo</button></div>
          <button type="button" class="close" aria-label="Cerrar">&times;</button></header>
        <div class="body">
          <aside><input type="search" placeholder="Buscar" aria-label="Buscar plantillas"><ul></ul>
            <div class="news"><button type="button" class="secondary new">+ Nueva plantilla</button>
              <button type="button" class="secondary new-field" title="Un texto tuyo que se escribe donde pongas {su-nombre}">
                + Nuevo campo</button></div></aside>
          <section class="editor">
            <label>Nombre<input name="title" maxlength="${model.LIMITS.title}" autocomplete="off"></label>
            <div class="fields"><span>Campos que se rellenan desde la ficha:</span></div>
            <label class="grow">Texto<textarea name="body" maxlength="${model.LIMITS.body}"
              placeholder="Escribe la plantilla. Usa {PA}, {FC} o {fecha} para lo que cambia en cada paciente."></textarea></label>
            <div class="actions"><span class="note">Escribe «/» en cualquier campo de Eloísa para insertarla.</span><span class="message" role="status"></span>
              <button type="button" class="danger remove" hidden>Eliminar</button><button type="button" class="primary save">Guardar</button></div>
          </section>
          <section class="login-pane" hidden></section>
          <section class="patient-pane" hidden></section>
        </div></div></dialog>`;
    const $ = selector => shadow.querySelector(selector);
    const dialog = $('dialog'), list = $('aside ul'), search = $('aside input'), title = $('[name="title"]'), text = $('[name="body"]');
    const message = $('.message'), editor = $('.editor'), loginPane = $('.login-pane'), patientPane = $('.patient-pane');
    let view = null, current = null;

    // The ficha's fields and the nurse's own ones ({firma}), each a button that writes it where the caret is.
    function renderChips() {
      const own = (view?.items || []).map(item => clinical.ownField(item)).filter(Boolean).map(name => [name, 'Tu campo']);
      const buttons = [...model.FIELDS, ...own].map(([name, help]) => {
        const button = documentRef.createElement('button');
        button.type = 'button';
        button.textContent = '{' + name + '}';
        button.title = help;
        if (help === 'Tu campo') button.dataset.own = '';
        button.addEventListener('click', () => {
          text.focus();
          text.setRangeText('{' + name + '}', text.selectionStart, text.selectionEnd, 'end');
        });
        return button;
      });
      const label = documentRef.createElement('span');
      label.textContent = 'Campos que se rellenan al insertar:';
      $('.fields').replaceChildren(label, ...buttons);
    }
    // A template named «{nombre}» is a field of the nurse's own: say so under its name.
    const fieldNote = () => {
      const own = clinical.ownField({ title: title.value.trim() });
      $('.note').textContent = own ? `Campo propio: escribe {${own}} en tus plantillas y se reemplaza por este texto.`
        : 'Escribe «/» en cualquier campo de Eloísa para insertarla.';
    };
    title.addEventListener('input', fieldNote);

    function render() {
      const account = $('.account');
      const state = !view ? 'local' : view.expired ? 'expired' : view.linked ? (view.pending ? 'pending' : 'synced') : 'local';
      account.dataset.state = state;
      $('.state').textContent = view?.error || {
        local: 'Guardadas solo en este equipo', expired: 'Tu sesión venció: vuelve a ingresar',
        pending: 'Sincronizando con HHR…', synced: 'Sincronizadas con HHR' + (view?.name ? ' · ' + view.name : ''),
      }[state];
      $('.link-account').hidden = view?.linked && !view.expired;
      $('.unlink-account').hidden = !view?.linked;
      // Alphabetical to manage them; a search ranks them as the «/» does.
      const items = search.value.trim() ? model.search(view?.items || [], search.value, view?.usage) : view?.items || [];
      list.replaceChildren(...items.map(item => {
        const row = documentRef.createElement('li'), button = documentRef.createElement('button');
        button.type = 'button';
        button.textContent = item.title;
        if (item.id === current) button.setAttribute('aria-current', 'true');
        button.addEventListener('click', () => edit(item));
        row.append(button);
        return row;
      }));
      if (!items.length) {
        const empty = documentRef.createElement('li');
        empty.className = 'empty';
        empty.textContent = view?.items?.length ? 'Ninguna coincide.' : 'Aún no tienes plantillas.';
        list.append(empty);
      }
    }
    function edit(item) {
      current = item?.id || null;
      title.value = item?.title || '';
      text.value = item?.body ?? '';
      $('.remove').hidden = !current;
      say('');
      showEditor();
      render();
      (item ? text : title).focus();
    }
    function showEditor() {
      editor.hidden = false; loginPane.hidden = true; patientPane.hidden = true;
      loginPane.replaceChildren();
      fieldNote();
    }
    const apply = next => { view = next; onChange(next); render(); renderChips(); };
    const say = (text, tone = 'ok') => { message.textContent = text; message.dataset.tone = tone; };
    const fail = error => say(error.message, 'error');

    $('.save').addEventListener('click', async () => {
      say('Guardando…');
      try {
        const next = await ask('save', { item: { id: current || undefined, title: title.value, body: text.value } });
        current = next.saved;
        apply(next);
        $('.remove').hidden = false;
        say(next.error || 'Guardada.', next.error ? 'error' : 'ok');
      } catch (error) { fail(error); }
    });
    $('.remove').addEventListener('click', async () => {
      if (!current || !confirm('¿Eliminar la plantilla «' + title.value + '»? ' + (view?.linked ? 'Se elimina también de tu cuenta HHR.' : ''))) return;
      try { apply(await ask('remove', { id: current })); edit(null); } catch (error) { fail(error); }
    });
    $('.new').addEventListener('click', () => edit(null));
    $('.new-field').addEventListener('click', () => {
      edit(null);
      title.value = '{firma}';
      fieldNote();
      title.focus();
      title.setSelectionRange(1, title.value.length - 1);
    });
    const encId = episode();
    $('.patient-fields').hidden = !encId;
    $('.patient-fields').addEventListener('click', () => {
      editor.hidden = true;
      loginPane.hidden = true;
      patientPane.hidden = false;
      void globalThis.HhrNurseTemplatesPatient?.render(patientPane, { ask, encId, documentRef });
    });
    search.addEventListener('input', render);
    $('.unlink-account').addEventListener('click', async () => {
      if (!confirm('¿Cerrar tu sesión de plantillas en este equipo? Tus plantillas siguen en tu cuenta HHR.')) return;
      try { apply(await ask('signOut')); edit(null); } catch (error) { fail(error); }
    });
    $('.link-account').addEventListener('click', () => {
      editor.hidden = true;
      patientPane.hidden = true;
      loginPane.hidden = false;
      const frame = documentRef.createElement('iframe');
      frame.className = 'login';
      frame.title = 'Ingresar con tu cuenta HHR';
      frame.src = chrome.runtime.getURL(LOGIN);
      loginPane.replaceChildren(frame);
    });
    // The sign-in page says only that it finished; the list is read again from the service worker.
    const onFrame = async event => {
      if (event.origin !== new URL(chrome.runtime.getURL('')).origin || event.source !== loginPane.querySelector('iframe')?.contentWindow) return;
      if (event.data?.hhrTemplates === 'signed-in') { showEditor(); apply(await ask('list').catch(error => ({ ...view, error: error.message }))); }
      if (event.data?.hhrTemplates === 'cancel') showEditor();
    };
    addEventListener('message', onFrame);
    const close = () => { removeEventListener('message', onFrame); dialog.close(); host.remove(); onClose(); anchor?.focus?.(); };
    $('.close').addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });

    dialog.showModal();
    edit(body ? { title: '', body } : null);
    if (body) { current = null; $('.remove').hidden = true; title.focus(); }
    ask('status').then(next => { apply(next); return ask('list'); }).then(apply, fail);
    return { close };
  }

  globalThis.HhrNurseTemplatesManager = Object.freeze({ open });
})();
