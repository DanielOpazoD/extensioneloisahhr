(() => {
  'use strict';
  if (globalThis.hhrClinicalChecklistDialogInstalled || !globalThis.HhrChecklistActions || !globalThis.HhrChecklistBraden) return;
  globalThis.hhrClinicalChecklistDialogInstalled = true;
  const OWNER = 'hhrChecklistOwner';
  const token = Math.random().toString(36).slice(2);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  const owned = () => document.documentElement?.dataset?.[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  document.documentElement.dataset[OWNER] = token;
  document.querySelectorAll('[data-hhr-checklist], .hhr-checklist-launcher').forEach(el => el.remove());

  const key = 'hhr-clinical-checklists-enabled';
  const route = () => globalThis.HhrClinicalFormatters.resolveEncounterId(location.href);
  const evo = globalThis.HhrChecklistEvolution;
  const braden = globalThis.HhrChecklistBraden;
  const falls = globalThis.HhrChecklistFalls;
  const fallsView = globalThis.HhrChecklistFallsView;
  // In memory only. Revalidate the patient and author before restoring any answers.
  const drafts = new Map();
  const isOriginalOff = () => {
    if (globalThis.HhrFichaThemes?.cached) return globalThis.HhrFichaThemes.cached() === 'off';
    if (globalThis.HhrEloisaFeaturePolicy?.isOriginalModeInPage) return globalThis.HhrEloisaFeaturePolicy.isOriginalModeInPage();
    try {
      if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
      const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
      return c !== 'compact' && c !== 'balanced' && c !== 'reading';
    } catch { return true; }
  };
  let enabled = false,
    themeOff = isOriginalOff(),
    launcher,
    launcherEpisode,
    dialog,
    opener = null,
    session,
    insertedReceipt,
    stopWatch = null,
    stopOwnerWatch = null,
    stopThemeWatch = null,
    retired = false,
    persistedRevision = 0;

  const make = (tag, text) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
  };
  const button = (text, click, className = '') => {
    const el = make('button', text);
    el.type = 'button';
    if (className) el.className = className;
    el.addEventListener('click', click);
    return el;
  };
  const activeEnabled = () => enabled && !themeOff;
  const current = state => !retired && owned() && activeEnabled() && state === session && route() === state.episode;
  const nextFrame = () =>
    typeof requestAnimationFrame === 'function'
      ? new Promise(resolve => requestAnimationFrame(() => resolve()))
      : Promise.resolve();

  async function identityFor(state) {
    const result = await chrome.runtime.sendMessage({
      type: 'RAYEN_CLINICAL_CHECKLIST', encId: state.episode, request: { action: 'assessmentIdentity' },
    });
    if (!current(state)) throw new Error('Cambió la ficha.');
    if (result?.error) throw new Error(result.error);
    if (result?.episode !== state.episode || !result.actor || !result.document) {
      throw new Error('Eloísa no pudo confirmar el paciente y el episodio.');
    }
    return result;
  }

  function close(restoreFocus = true) {
    if (!dialog) return;
    const old = dialog;
    const target = opener;
    dialog = null;
    opener = null;
    const rail = old.closest('#hhr-evolution-reference');
    rail?.removeAttribute('data-hhr-scale');
    old.close();
    old.remove();
    if (restoreFocus && target?.isConnected) target.focus?.();
  }

  function status(text, tone = '') {
    const area = dialog?.querySelector('[role=status]');
    if (!area) return;
    area.textContent = text;
    if (tone) area.dataset.tone = tone;
    else delete area.dataset.tone;
  }

  async function verifyChart(state) {
    const header = await identityFor(state);
    if (
      !current(state) ||
      header.episode !== state.episode ||
      header.actor !== state.catalog.actor ||
      header.document !== state.catalog.document
    ) {
      throw new Error('Reabre la ficha del mismo paciente con la sesión que aplicó la escala.');
    }
    return header;
  }

  async function transcribe(state, standalone) {
    const previousDialog = dialog;
    const active = () => current(state) && dialog === previousDialog && previousDialog?.isConnected;
    const verify = async () => {
      const identity = await verifyChart(state);
      standalone.validate(identity);
    };
    await verify();
    if (!active()) return false;
    const docked = previousDialog.closest('#hhr-evolution-reference');
    if (!docked) previousDialog.close();
    await nextFrame();
    let inserted = false;
    try {
      const destination = { standalone: true };
      if (!evo.editor(destination)) {
        if (docked || !(await evo.openEditor(active, destination))) return false;
        await verify();
      }
      if (active()) {
        inserted = evo.insertStandalone(standalone.text, standalone.heading);
      }
    } finally {
      if (!inserted && active() && !previousDialog.open) previousDialog.showModal();
    }
    if (!inserted) return false;
    insertedReceipt = { episode: state.episode, heading: standalone.heading };
    drafts.delete(state.templateId);
    session = null;
    close(false);
    refresh();
    return true;
  }

  const copyEvolutionText = text => globalThis.HhrChecklistAssessmentView.copyEvolutionText(text);
  function missingRequiredDimension(template, answers) {
    if (!braden?.isBradenTemplate(template)) return null;
    for (const field of template.fields || []) {
      if (field.required && !String(answers[field.id] || '').trim()) return field.label;
    }
    return null;
  }

  function validateBradenAge(state, identity) {
    const eligible = braden.eligibleTemplate(identity, state.answers.fecha);
    if (eligible.reason) throw new Error(eligible.reason);
    if (eligible.templateId !== state.templateId) {
      throw new Error('La fecha de valoración corresponde a otra escala. Revisa la fecha y elige la pauta correspondiente.');
    }
  }

  function validateFallsAge(state, template, identity) {
    const eligible = falls.eligibility(template, identity, state.answers.fecha);
    if (eligible.reason) throw new Error(eligible.reason);
    if (eligible.adultAge && eligible.adultAge !== state.answers.edad) {
      throw new Error('Cambió la edad de la ficha. Reabre la escala para confirmar el puntaje por edad.');
    }
  }

  async function submitLocalAssessment(state, template, form, group, copyOnly) {
    if (state.busy || !current(state) || !form.reportValidity()) return;
    const isBraden = state.assessment === 'braden';
    const validate = isBraden
      ? identity => validateBradenAge(state, identity)
      : identity => validateFallsAge(state, template, identity);
    try {
      validate(state.catalog);
      const missing = isBraden ? missingRequiredDimension(template, state.answers) : falls.evaluate(template, state.answers).missing;
      if (missing) {
        status('Completa primero: ' + missing + '.', 'error');
        return;
      }
      const text = isBraden ? braden.buildDraftEvolutionText(template, state.answers) : falls.buildEvolutionText(template, state.answers);
      if (!text) {
        status('Revisa la fecha y las respuestas de la valoración.', 'error');
        return;
      }
      state.busy = true;
      group.disabled = true;
      if (copyOnly) {
        validate(await verifyChart(state));
        if (!group.isConnected) return;
        const copied = await copyEvolutionText(text);
        if (current(state)) status(copied
          ? 'Texto copiado. Pégalo en una evolución nueva y guarda en Eloísa.'
          : 'Selecciona el texto de la vista previa para copiarlo.', copied ? 'ok' : '');
      } else {
        status('Comprobando el episodio en Eloísa…');
        if (!(await transcribe(state, {text, heading: template.evolutionHeading, validate})) && current(state)) {
          status('Abre una evolución nueva y vacía para insertar la escala. También puedes copiar el texto.', 'error');
        }
      }
    } catch (error) {
      if (current(state)) status(error.message, 'error');
    } finally {
      state.busy = false;
      group.disabled = false;
    }
  }

  function renderLocalAssessment(state, form) {
    dialog.querySelector('.identity').textContent = [state.catalog.patientName, state.catalog.document, state.catalog.patientAge]
      .filter(Boolean).join(' · ');
    const isBraden = state.assessment === 'braden';
    const eligible = isBraden ? braden.eligibleTemplate(state.catalog, state.answers.fecha) : null;
    const template = isBraden
      ? globalThis.HhrBradenTemplates.find(item => item.id === (state.templateId || eligible.templateId))
      : state.assessment === 'falls'
        ? falls.eligibleTemplate(state.catalog, state.answers.fecha)
        : falls.templateFor(state.assessment);
    if (!template) {
      status(eligible?.reason || 'Verifica la edad del paciente en Eloísa antes de aplicar la escala.', 'error');
      return;
    }
    state.templateId = template.id;
    state.answers = drafts.get(template.id)?.answers || state.answers;
    drafts.set(template.id, state);
    const docked = dialog.closest('#hhr-evolution-reference');
    const { fields, resultHost, copy } = globalThis.HhrChecklistAssessmentView.mount(form, docked ? '' : template.title,
      (group, copyOnly) => submitLocalAssessment(state, template, form, group, copyOnly));
    const fieldsContext = { container: fields, resultHost, template, answers: state.answers, onAnswerChange: () => status('') };
    if (isBraden) braden.renderMatrix({ ...fieldsContext, identity: state.catalog, bradenTemplates: [template], onCopyText: copy });
    else fallsView.render({ ...fieldsContext, identity: state.catalog });
    if (docked) {
      dialog.querySelector('#hhr-checklist-heading').textContent = template.title;
    }
  }

  function retire() {
    if (retired) return;
    retired = true;
    enabled = false;
    stopWatch?.();
    stopWatch = null;
    stopOwnerWatch?.();
    stopOwnerWatch = null;
    stopThemeWatch?.();
    stopThemeWatch = null;
    window.removeEventListener('popstate', refresh);
    window.removeEventListener('hhr:fichamedico-locationchange', refresh);
    try { chrome.storage?.onChanged?.removeListener?.(onStorageChanged); } catch { /* Invalidated context. */ }
    drafts.clear();
    session = null;
    insertedReceipt = null;
    close(false);
    launcher?.root.remove();
    launcher = null;
  }

  function openInstrument(templateId, encounter) {
    if (!owned()) { retire(); return 'Recarga la pestaña de Eloísa para continuar.'; }
    if (route() !== encounter) return 'Cambió el episodio en Eloísa.';
    if (!activeEnabled()) return 'Activa Escalas en Centro HHR para aplicar el instrumento.';
    if (!['braden', 'falls'].includes(templateId) && !falls?.templateFor(templateId) && !braden?.isBundledBraden(templateId)) {
      return 'La escala no está disponible.';
    }
    if (dialog?.open || evo.dialogs().some(evo.templateDialog)) return 'Cierra la escala abierta para continuar.';
    void open(templateId);
    return '';
  }

  async function open(preferredMode = null) {
    if (!owned()) { retire(); return; }
    const episode = route();
    if (!enabled || !episode || session?.busy) return;
    const nativeDialogs = evo.dialogs();
    if (nativeDialogs.some(evo.templateDialog)) return;
    const nativeEditor = nativeDialogs.find(evo.evolutionDialog);
    const bradenId = braden?.isBundledBraden(preferredMode) ? preferredMode : null;
    const assessment = bradenId ? 'braden' : ['braden', 'falls'].includes(preferredMode)
      ? preferredMode : falls?.templateFor(preferredMode)?.id || null;
    if (!assessment) return;
    const rail = nativeEditor?.parentElement?.querySelector(':scope > #hhr-evolution-reference');
    if (dialog?.open) {
      if (!rail?.contains(dialog)) return;
      close(false);
    }
    if (rail?.hidden) nativeEditor.querySelector('.hhr-reference-toggle')?.click();
    const docked = rail && !rail.hidden;

    const state = session = { episode, answers: {}, assessment, templateId: bradenId };
    opener = document.activeElement;
    dialog = make('dialog');
    dialog.className = 'hhr-checklist-dialog';
    dialog.classList.add('is-assessment');
    dialog.classList.toggle('is-matrix', state.assessment === 'braden');
    dialog.classList.toggle('is-falls', assessment !== 'braden');
    dialog.dataset.hhrChecklist = chrome.runtime.id;
    dialog.setAttribute('aria-labelledby', 'hhr-checklist-heading');
    const header = make('header');
    const heading = make('h2', 'Escalas HHR');
    heading.id = 'hhr-checklist-heading';
    const back = button(docked ? 'Volver' : 'Cerrar', () => close(true));
    if (docked) header.append(back, heading);
    else header.append(heading, back);
    const who = make('p');
    who.className = 'identity';
    const feedback = make('p');
    feedback.setAttribute('role', 'status');
    const form = make('form');
    dialog.append(header, who, form, feedback);
    const surface = dialog;
    surface.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.stopPropagation();
      event.preventDefault();
      close();
    });
    surface.addEventListener('cancel', e => { e.preventDefault(); close(); });
    if (docked) {
      rail.setAttribute('data-hhr-scale', '');
      rail.append(surface);
      surface.show();
    } else {
      (nativeEditor || document.body).append(surface);
      surface.showModal();
    }
    status('Comprobando la ficha en Eloísa…');
    try {
      const identity = await identityFor(state);
      if (dialog !== surface || !surface.isConnected || !current(state)) return;
      for (const draft of drafts.values()) {
        if (draft.episode !== episode || draft.catalog.actor !== identity.actor || draft.catalog.document !== identity.document) {
          drafts.clear();
          break;
        }
      }
      state.catalog = identity;
      status('');
      renderLocalAssessment(state, form);
    } catch (error) {
      if (dialog === surface && current(state)) status(error.message, 'error');
    }
  }

  function refresh() {
    if (retired || !owned()) { retire(); return; }
    const episode = route();
    if (launcher && launcherEpisode !== episode) {
      launcher.root.remove();
      launcher = null;
    }
    const on = activeEnabled();
    if (!on || (session && session.episode !== episode) || (insertedReceipt && insertedReceipt.episode !== episode)) {
      drafts.clear();
      session = null;
      close(false);
    }
    if (!on || insertedReceipt?.episode !== episode) insertedReceipt = null;
    if (dialog && (!dialog.isConnected || dialog.closest('#hhr-evolution-reference[hidden]'))) close(false);
    if (dialog?.open) return;
    const nativeDialogs = evo.dialogs();
    // A portal such as Plantillas can temporarily hide Evolución with aria-hidden.
    if (on && episode && nativeDialogs.some(evo.templateDialog)) return;
    const nativeDialog = nativeDialogs.find(evo.evolutionDialog);
    const host = on && episode ? evo.resolveTriggerHost(nativeDialog) : null;
    if (!host) {
      if (on && episode && launcher?.root.isConnected && launcher.root.closest('[inert],[aria-hidden="true"]')) return;
      launcher?.root.remove();
      launcher = null;
      return;
    }
    if (!launcher) {
      launcherEpisode = episode;
      launcher = globalThis.HhrChecklistActions.create({
        button,
        templates: [...(globalThis.HhrBradenTemplates || []), ...(fallsView ? falls?.templates || [] : [])],
        open: mode => {
          if (route() === episode) return open(mode);
        },
      });
    }
    for (const stray of host.querySelectorAll('.hhr-checklist-launcher')) {
      if (stray !== launcher.root) stray.remove();
    }
    if (launcher.root.parentElement !== host) {
      if (host.classList.contains('hhr-writing-actions')) host.prepend(launcher.root);
      else host.append(launcher.root);
    }
    const activeEditor = insertedReceipt && evo.editor();
    const activeText = String(activeEditor?.value ?? activeEditor?.innerText ?? '');
    const inserted = Boolean(activeEditor && activeText.split(/\r?\n/, 1)[0] === insertedReceipt.heading);
    launcher.update(inserted);
  }

  function display(on) {
    if (retired || !owned()) { retire(); return; }
    enabled = on === true;
    stopWatch?.();
    stopWatch = null;
    if (activeEnabled()) {
      const triggerRefresh = () => {
        if (!owned()) { retire(); return; }
        if (activeEnabled()) refresh();
      };
      const stops = [];
      if (typeof globalThis.HhrFichaDialogs?.observeForms === 'function') {
        stops.push(globalThis.HhrFichaDialogs.observeForms(triggerRefresh));
      }
      // Drop noisy global MUI attributes (disabled, aria-hidden) now covered by observeForms; keep open/hidden/inert for native dialogs (DEC-220).
      stops.push(globalThis.HhrDomObserverHub.watchTree(triggerRefresh, {
        attributes: ['open', 'hidden', 'inert'],
        coalesce: 'raf',
        ignoreNoise: true,
      }));
      stopWatch = () => { while (stops.length) stops.pop()(); };
    }
    refresh();
  }

  function onStorageChanged(changes, area) {
    if (!owned()) { retire(); return; }
    if (area === 'local' && Object.hasOwn(changes, key)) {
      persistedRevision++;
      display(changes[key].newValue);
    }
  }
  stopOwnerWatch = globalThis.HhrDomObserverHub?.watchRootAttribute?.('data-hhr-checklist-owner', () => {
    if (!owned()) retire();
  }) || null;
  stopThemeWatch = globalThis.HhrFichaThemes?.observe?.(theme => {
    if (!owned()) { retire(); return; }
    const nextOff = theme === 'off';
    if (nextOff === themeOff) return;
    themeOff = nextOff;
    display(enabled);
  }) || null;
  chrome.storage.onChanged.addListener(onStorageChanged);
  const revision = persistedRevision;
  void chrome.storage.local
    .get(key)
    .then(data => {
      if (owned() && revision === persistedRevision) display(data[key]);
    })
    .catch(() => {});
  window.addEventListener('popstate', refresh);
  window.addEventListener('hhr:fichamedico-locationchange', refresh);
  globalThis.HhrChecklistDialog = Object.freeze({ openInstrument, get enabled() { return !retired && owned() && activeEnabled(); } });
})();
