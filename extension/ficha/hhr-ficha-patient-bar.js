/**
 * The patient in Eloísa's green bar, with one hierarchy (owner, 29-11-2026): the name first; under it, smaller and in
 * one line, the RUN, the bed and the admission. The RUN is copied with a click (or Enter), and says «Copiado».
 *
 * Read on saved pages (29-11-2026, structure only): the toolbar holds the name in its first stack, then stacks of
 * pairs «label» «: value» (RUN, Diagnóstico, Ubicación, Fecha de Ingreso, Horas). In Gestión de cuidados the first is
 * «Número de Identificación» and the time is «Días» (read on the page 29-11-2026). That number can be a passport: it is
 * copied as written and is never read as a RUN (AGENTS.md). Only attributes on Eloísa's nodes,
 * read by ficha/hhr-ficha-patient-bar.css; no node is added. The diagnosis keeps its own mark (hidden, as before).
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaPatientBar) return;
  const { select, episodeOf } = globalThis.HhrEloisaMap;
  const clock = globalThis.HhrClinicalAssessmentClock;
  const FIELDS = new Map([['run', 'run'], ['numero de identificacion', 'id'], ['ubicacion', 'location'], ['fecha de ingreso', 'admission'],
    ['horas', 'hours'], ['dias', 'days'], ['edad', 'age']]);
  // What a click copies, and what it says it copies.
  const COPIED = new Map([['run', 'Copiar RUN'], ['id', 'Copiar identificación']]);
  const plain = globalThis.HhrSharedUtils.foldLower;
  const valueOf = span => String(span?.textContent || '').replace(/^\s*:\s*/, '').trim();
  const unit = (number, singular, plural) => number + ' ' + (number === 1 ? singular : plural);

  function ageFromBirthDate(birthDate, now = new Date()) {
    const birth = clock?.birthDayOf(birthDate);
    if (!birth) return '';
    const today = clock.calendarDay(clock.hospitalDateTimeNow(now).date);
    if (!today || birth > today) return '';
    const elapsed = Math.floor((today - birth) / 86400000);
    if (elapsed < 30) return unit(elapsed, 'día', 'días');
    let years = today.getUTCFullYear() - birth.getUTCFullYear();
    let months = today.getUTCMonth() - birth.getUTCMonth();
    let days = today.getUTCDate() - birth.getUTCDate();
    if (days < 0) {
      months -= 1;
      const prevMonthDays = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)).getUTCDate();
      days += prevMonthDays;
    }
    if (months < 0) { years -= 1; months += 12; }
    if (years >= 4) return unit(years, 'año', 'años');
    if (years > 0) return months > 0 ? unit(years, 'año', 'años') + ', ' + unit(months, 'mes', 'meses') : unit(years, 'año', 'años');
    return days > 0 ? unit(months, 'mes', 'meses') + ', ' + unit(days, 'día', 'días') : unit(months, 'mes', 'meses');
  }

  function formatAge(text, birthDate, now = new Date()) {
    const original = String(text || '').replace(/\s+/g, ' ').trim();
    const matched = plain(original).match(/^(?:(\d+) anos?(?:,? )?)?(?:(\d+) mes(?:es)?(?:,? )?)?(?:(\d+) dias?)?$/);
    if (!original && birthDate) return ageFromBirthDate(birthDate, now);
    if (!Number(matched?.[1])) {
      const birth = clock?.birthDayOf(birthDate);
      const elapsed = birth ? (clock.calendarDay(clock.hospitalDateTimeNow(now).date) - birth) / 86400000 : null;
      if (elapsed !== null && elapsed >= 0 && elapsed < 30) return unit(elapsed, 'día', 'días');
    }
    if (!original || !matched) {
      const subDay = plain(original).match(/^(?:(\d+)\s*(?:horas?|h)\s*(?:y\s*)?)?\d+\s*(?:min\.?|minutos?)$/);
      if (subDay) return Number(subDay[1] || 0) > 0 ? Number(subDay[1]) + ' h' : '< 1 h';
      return original;
    }
    const years = Number(matched[1] || 0), months = Number(matched[2] || 0), days = Number(matched[3] || 0);
    const yearsLabel = unit(years, 'año', 'años'), monthsLabel = unit(months, 'mes', 'meses');
    if (years >= 4) return yearsLabel;
    if (years) return months ? yearsLabel + ', ' + monthsLabel : yearsLabel;
    const daysLabel = unit(days, 'día', 'días');
    if (!months) return daysLabel;
    return days ? monthsLabel + ', ' + daysLabel : monthsLabel;
  }

  function bedAtLocation(location, knownBed) {
    if (knownBed && (location === knownBed || location.endsWith(' ' + knownBed))) return knownBed;
    // In both native headers the abbreviated bed follows the service and room (e.g. AMQI Neo 2 Neo2).
    return /(?:^|\s)([A-Za-z]+\d[A-Za-z0-9]*)$/.exec(location)?.[1] || '';
  }
  const marks = globalThis.HhrFichaMarks.owner('patient-bar');
  // The tools of the bar, known by the names Eloísa gives them (read on saved pages 30-11-2026): one family of line
  // icons in their place (owner, 30-11-2026: «mejores íconos»). Their buttons, menus and badges stay hers.
  const TOOLS = new Map([['ver mas informacion', 'more'], ['aislamiento', 'isolation'], ['aislamientos', 'isolation'],
    ['trazabilidad del paciente', 'trace'], ['gestor documental', 'documents'], ['add an alarm', 'alarm']]);
  // The patient's age (owner, 30-11-2026), read once per episode from the patient's header (the reader the ficha's
  // script lends, the one the requests of laboratory use): «(71 años)». Read only.
  // How many documents the Gestor documental holds for the patient (owner, 30-11-2026), a number on its folder: read
  // once per episode, and again when its window closes, where one may have been added. Only the number is read.
  let age = '', bed = '', lastOn = false, readHeader = null, ageFor = null, readCount = null, documents = 0, recount = false;
  let headerHint = null, visit = 0, countRequest = 0;
  // Active Alergias / RAM detected in the Resumen DOM, cached in memory per episode (0 HTTP, 0 storage).
  const EMPTY_ALLERGY_RE = new RegExp(
    '^(?:no (?:se )?(?:presenta(?:n)?|registra(?:n)?|refiere(?:n)?|tiene|posee|hay)|' +
    'sin (?:registros?|alergias?|ram|datos?|antecedentes?)|' +
    'ningun[oa]?|niega(?: alergias?| ram)?|no aplica|no tiene permisos?|sin permiso)\\b',
    'i'
  );
  const PURE_DATE_RE = /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}(?:[,\s]+\d{1,2}:\d{2})?$/;
  let allergyCache = null;
  let allergyChip = null;
  let dnrChip = null;
  let unvalidatedChip = null;
  let pendingJumpTimer = 0;
  let flashTimer = 0;
  let flashedSection = null;
  let flashedAttr = '';
  const allergyModal = globalThis.HhrFichaAllergyModal?.create?.({
    isSectionHidden,
    plain,
    unit,
    getState: () => allergyCache,
    getChip: () => allergyChip,
    isActive: () => lastOn,
    onRefresh: () => refresh(true),
  }) || null;

  function clipLabel(value) {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    return text.length > 44 ? text.slice(0, 43).trimEnd() + '…' : text;
  }

  function isSectionHidden(el) {
    return !el || Boolean(el.closest('dialog,[role="dialog"],[hidden],main [inert],main [aria-hidden="true"]'));
  }

  function isLoadingCard(section) {
    const body = section.querySelector('.MuiCard-root > .MuiCardContent-root');
    if (!body?.firstElementChild?.matches('.MuiSkeleton-root')) return false;
    return [...body.children].every(el => el.matches('.MuiSkeleton-root'));
  }

  function readAllergySection(sectionId) {
    const section = document.getElementById(sectionId);
    if (isSectionHidden(section) || isLoadingCard(section)) return null;
    if (section.matches('[data-hhr-reading="status-card"]') ||
        section.querySelector(':scope > [data-hhr-reading="status-card"]')) {
      return { count: 0, items: [] };
    }
    const body = section.querySelector('.MuiCard-root > .MuiCardContent-root') || section;
    const rawBody = plain(body.textContent);
    if (!rawBody || EMPTY_ALLERGY_RE.test(rawBody)) return { count: 0, items: [] };

    const tableRows = [...body.querySelectorAll('table tbody tr')].filter(row => {
      const text = plain(row.textContent);
      return Boolean(text) && !EMPTY_ALLERGY_RE.test(text);
    });
    if (body.querySelector('table')) {
      const items = tableRows.slice(0, 4).map(row => {
        const cells = [...row.cells].map(c => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const preferred = cells.find(c => !PURE_DATE_RE.test(c) && !/^\d+$/.test(c)) || cells[0] || '';
        return clipLabel(preferred);
      }).filter(Boolean);
      return { count: tableRows.length, items };
    }

    const items = [];
    const seen = new Set();
    const ALLERGY_CANDIDATE_SEL = '.MuiListItem-root, li, .MuiChip-label, p, span.MuiTypography-root, div.MuiTypography-root';
    const candidates = body.querySelectorAll(ALLERGY_CANDIDATE_SEL);
    for (const node of candidates) {
      if (node.closest('button,[role="button"],.MuiCardHeader-root,[aria-hidden="true"]')) continue;
      if (node.querySelector(ALLERGY_CANDIDATE_SEL)) continue;
      const text = node.textContent.replace(/\s+/g, ' ').trim();
      const norm = plain(text);
      if (!norm || norm === '-' || norm === '—' || EMPTY_ALLERGY_RE.test(norm) || /^ultima actualizacion\b/.test(norm)) continue;
      if (seen.has(norm)) continue;
      seen.add(norm);
      items.push(clipLabel(text));
    }
    return { count: items.length, items: items.slice(0, 4) };
  }

  function readResuscitationStatus() {
    const section = document.getElementById('alertEntrySection') || document.getElementById('alertEntries');
    if (isSectionHidden(section) || isLoadingCard(section)) return null;
    const marked = section.querySelector('[data-hhr-resuscitation-toggle] input[type="checkbox"]');
    if (marked) return { active: Boolean(marked.checked), fromCheckbox: true };
    for (const input of section.querySelectorAll('label input[type="checkbox"]')) {
      if (/^no reanimacion(?:\s+(?:marcado|sin marcar))?$/i.test(plain(input.closest('label')?.textContent))) {
        return { active: Boolean(input.checked), fromCheckbox: true };
      }
    }
    const body = section.querySelector('.MuiCard-root > .MuiCardContent-root') || section;
    for (const node of body.querySelectorAll('p, span.MuiTypography-root, div.MuiTypography-root')) {
      if (node.closest('button,[role="button"],.MuiCardHeader-root,label,form,[aria-hidden="true"]')) continue;
      if (!node.childElementCount && plain(node.textContent) === 'no reanimacion') return { active: true, fromCheckbox: false };
    }
    return { active: false, fromCheckbox: false };
  }

  function readUnvalidatedTreatment() {
    const section = document.getElementById('medicationEntrySection');
    if (isSectionHidden(section) || isLoadingCard(section)) return null;
    if (section.matches('[data-hhr-reading="status-card"]') ||
        section.querySelector(':scope > [data-hhr-reading="status-card"]')) {
      return { active: false };
    }
    const marked = section.querySelector('[data-hhr-reading="order-validator"]');
    if (marked) {
      const value = marked.lastElementChild;
      const empty = marked.hasAttribute('data-hhr-validator-empty') ||
        marked.getAttribute('data-hhr-state') === 'attention' ||
        (marked.children.length > 1 && !value?.textContent.trim());
      return { active: Boolean(empty) };
    }
    const card = section.querySelector(':scope > .MuiCard-root') || section;
    const validator = card.querySelector(':scope > .MuiCardContent-root > .MuiBox-root:first-child:not(:only-child)');
    if (validator?.children.length === 2 &&
        [...validator.children].every(el => el.matches('span.MuiTypography-caption') && !el.childElementCount) &&
        /^medico validador:?$/i.test(plain(validator.firstElementChild.textContent))) {
      return { active: !validator.lastElementChild.textContent.trim() };
    }
    return { active: false };
  }

  const NATIVE_DNR_RE = /\bno\s+reanim(?:ar|acion)\b/i;
  const NATIVE_DNR_SVG_RE = /^(?:Warning|ReportProblem|ErrorOutline|GppMaybe|PriorityHigh)/i;
  const SOCIAL_NAME_RE = /^nombre social(?:\s*:|\s*$)/i;
  const SOCIAL_NAME_LABEL_RE = /^nombre social\s*:?$/i;
  const IGNORED_DNR_ANCESTOR = [
    '[data-hhr-bar-dnr]', '[data-hhr-bar-allergy]', '[data-hhr-bar-unvalidated]',
    '[data-hhr-bar-tool]', '[data-hhr-round-nav]', '[data-hhr-ops-account-slot]',
  ].join(',');

  function findSocialNameHosts(patient, nameEl) {
    if (!patient) return [];
    const hosts = new Set();
    for (const el of patient.querySelectorAll('span, p, div, label, strong, b')) {
      if (el === patient || el === nameEl || (nameEl && el.contains(nameEl)) || el.childElementCount > 0) continue;
      if (el.closest(IGNORED_DNR_ANCESTOR) || el.closest('button,[role="button"]')) continue;
      const text = plain(el.textContent);
      if (!text || !SOCIAL_NAME_RE.test(text)) continue;
      let host = el;
      while (host.parentElement && host.parentElement !== patient && (!nameEl || !host.parentElement.contains(nameEl))) {
        const parent = host.parentElement;
        if (parent.parentElement === patient && parent.matches('div.MuiStack-root:not(:first-child)')) break;
        const hostText = plain(host.textContent);
        if (parent.childElementCount === 1) {
          const parentText = plain(parent.textContent);
          if (parentText === hostText || (SOCIAL_NAME_LABEL_RE.test(hostText) && SOCIAL_NAME_RE.test(parentText))) {
            host = parent;
            continue;
          }
          break;
        }
        if (parent.childElementCount === 2 && parent.firstElementChild === host && SOCIAL_NAME_LABEL_RE.test(hostText) &&
            parent.lastElementChild.childElementCount <= 1 &&
            !parent.lastElementChild.querySelector('button,a,[data-hhr-bar-field],svg') &&
            (!nameEl || !parent.lastElementChild.contains(nameEl))) {
          host = parent;
          continue;
        }
        break;
      }
      hosts.add(host);
    }
    return [...hosts].filter(el => ![...hosts].some(other => other !== el && other.contains(el)));
  }

  function isSoloNativeDnrWrapper(parent, current) {
    if (parent.textContent.trim()) return false;
    if (parent.querySelector('[data-hhr-bar-tool],[data-hhr-bar-field],p.MuiTypography-root')) return false;
    return [...parent.children].every(child => child === current || child.matches('.MuiTouchRipple-root'));
  }

  function findNativeDnrHosts(bar, patient) {
    if (!bar) return [];
    const hosts = new Set();
    const boundary = patient || bar.querySelector('.MuiToolbar-root') || bar;
    for (const el of bar.querySelectorAll('[aria-label], [title], [aria-labelledby], svg')) {
      if (el.closest(IGNORED_DNR_ANCESTOR)) continue;
      const ariaLabel = plain(el.getAttribute('aria-label') || el.getAttribute('title') || '');
      let matched = NATIVE_DNR_RE.test(ariaLabel);
      if (!matched && el.hasAttribute('aria-labelledby')) {
        const refText = (el.getAttribute('aria-labelledby') || '').split(/\s+/)
          .map(id => document.getElementById(id)?.textContent || '').join(' ');
        matched = NATIVE_DNR_RE.test(plain(refText));
      }
      if (!matched && el.matches('svg') && (
        (el.hasAttribute('data-testid') && NATIVE_DNR_SVG_RE.test(el.getAttribute('data-testid') || '')) ||
        globalThis.HhrSharedUtils?.materialIconKind?.(el) === 'warning'
      )) {
        matched = Boolean(patient?.contains(el));
      }
      if (!matched) continue;
      let host = el;
      const stopAt = patient?.contains(el) ? patient : boundary;
      while (host.parentElement && host.parentElement !== stopAt && isSoloNativeDnrWrapper(host.parentElement, host)) {
        host = host.parentElement;
      }
      hosts.add(host);
    }
    return [...hosts].filter(el => ![...hosts].some(other => other !== el && other.contains(el)));
  }

  function findFallbackToolZoneDnrHosts(patient, firstVisibleTool, seenHosts) {
    if (!patient || !firstVisibleTool) return [];
    const hosts = [];
    for (const child of patient.children) {
      if (!(firstVisibleTool.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (seenHosts.has(child) || child.matches(IGNORED_DNR_ANCESTOR) || child.hasAttribute('data-hhr-bar-tool-host')) continue;
      if (child.textContent.trim()) continue;
      if (child.querySelector('[data-hhr-bar-tool],[data-hhr-bar-field],button,a,input,p.MuiTypography-root')) continue;
      if (child.querySelector('svg')) hosts.push(child);
    }
    return hosts;
  }

  function syncAllergyState(on, encounter, nativeDnr = false, barSig = '') {
    if (!on) {
      allergyCache = null;
      allergyModal?.reset();
      return null;
    }
    const key = encounter || location.pathname || '__page__';
    const fresh = sig => ({
      key, barSig: sig, allergies: { count: 0, items: [] }, rams: { count: 0, items: [] },
      dnr: false, dnrFromNativeOnly: false, unvalidated: false,
    });
    if (!allergyCache || allergyCache.key !== key) {
      allergyCache = fresh('');
      allergyModal?.reset();
    } else if (barSig && allergyCache.barSig && allergyCache.barSig !== barSig) {
      allergyCache = fresh(barSig);
      allergyModal?.reset();
    }
    if (document.documentElement?.hasAttribute('data-hhr-ficha-loading')) return allergyCache;
    if (barSig && !allergyCache.barSig) allergyCache.barSig = barSig;
    const nextAllergies = readAllergySection('allergyEntrySection');
    const nextRams = readAllergySection('ramEntrySection');
    const nextDnr = readResuscitationStatus();
    const nextUnvalidated = readUnvalidatedTreatment();
    if (nextAllergies) allergyCache.allergies = nextAllergies;
    if (nextRams) allergyCache.rams = nextRams;
    if (nextDnr?.fromCheckbox) { allergyCache.dnr = nextDnr.active; allergyCache.dnrFromNativeOnly = false; }
    else if (nextDnr?.active) { allergyCache.dnr = true; allergyCache.dnrFromNativeOnly = false; }
    else if (nativeDnr) { allergyCache.dnr = true; allergyCache.dnrFromNativeOnly = !nextDnr; }
    else if (nextDnr || allergyCache.dnrFromNativeOnly) { allergyCache.dnr = false; allergyCache.dnrFromNativeOnly = false; }
    if (nextUnvalidated) allergyCache.unvalidated = nextUnvalidated.active;
    return allergyCache;
  }

  function clearAllergyJump() {
    if (pendingJumpTimer) { clearTimeout(pendingJumpTimer); pendingJumpTimer = 0; }
    if (flashTimer) { clearTimeout(flashTimer); flashTimer = 0; }
    if (flashedSection && flashedAttr) { flashedSection.removeAttribute(flashedAttr); flashedSection = null; flashedAttr = ''; }
  }

  function findValidateButton(section) {
    const marked = section.querySelector('[data-hhr-reading="order-validate"]:not(:disabled)');
    if (marked) return marked;
    return [...section.querySelectorAll('button:not(:disabled)')].find(btn => plain(btn.textContent) === 'validar tratamiento') || null;
  }

  function scrollToSection(ids, { flashAttr = 'data-hhr-allergy-flash', flashValue = '', focusValidate = false } = {}) {
    const target = ids.map(id => document.getElementById(id)).find(el => el && !isSectionHidden(el));
    if (!target) return false;
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    target.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    clearAllergyJump();
    flashedSection = target;
    flashedAttr = flashAttr;
    target.setAttribute(flashAttr, flashValue);
    flashTimer = setTimeout(() => {
      flashTimer = 0;
      if (flashedSection && flashedAttr) { flashedSection.removeAttribute(flashedAttr); flashedSection = null; flashedAttr = ''; }
    }, 1500);
    if (focusValidate) findValidateButton(target)?.focus?.({ preventScroll: true });
    return true;
  }

  function navigateToSection(ids, options) {
    if (scrollToSection(ids, options)) return;
    const summaryTab = document.getElementById(globalThis.HhrEloisaMap.tabIds.summary) ||
      [...document.querySelectorAll('[role="tab"]')].find(tab => /^resumen$/i.test(plain(tab.textContent)));
    if (!summaryTab) return;
    const expectedKey = allergyCache?.key || '';
    summaryTab.click();
    let attempts = 0;
    const retry = () => {
      pendingJumpTimer = 0;
      if (!lastOn || (expectedKey && allergyCache?.key !== expectedKey)) return;
      if (scrollToSection(ids, options)) return;
      if (++attempts < 15) pendingJumpTimer = setTimeout(retry, 100);
    };
    pendingJumpTimer = setTimeout(retry, 80);
  }

  function openAllergyModal() {
    if (allergyModal) { allergyModal.open(); return; }
    const ids = allergyCache?.allergies?.count > 0 ? ['allergyEntrySection', 'ramEntrySection'] : ['ramEntrySection', 'allergyEntrySection'];
    navigateToSection(ids, { flashAttr: 'data-hhr-allergy-flash', flashValue: '' });
  }

  function navigateToDnr() {
    navigateToSection(['alertEntrySection', 'alertEntries'], { flashAttr: 'data-hhr-bar-flash', flashValue: 'alarm' });
  }

  function navigateToUnvalidated() {
    navigateToSection(['medicationEntrySection'], { flashAttr: 'data-hhr-bar-flash', flashValue: 'attention', focusValidate: true });
  }

  function formatAllergyBadge(state) {
    const a = state.allergies.count;
    const r = state.rams.count;
    const parts = [];
    if (a > 0) parts.push(a > 1 ? `Alergias (${a})` : 'Alergias');
    if (r > 0) parts.push(r > 1 ? `RAM (${r})` : 'RAM');
    const label = parts.join(' · ');
    const tipParts = [];
    if (a > 0) tipParts.push('Alergias' + (state.allergies.items.length ? ': ' + state.allergies.items.join(', ') : ''));
    if (r > 0) tipParts.push('RAM' + (state.rams.items.length ? ': ' + state.rams.items.join(', ') : ''));
    const title = tipParts.join(' | ') + ' — Clic para ver detalle';
    return { label, title };
  }
  function applyHeaderHint(data, { silent = false } = {}) {
    if (!data || typeof data !== 'object') return false;
    const encId = String(data.encId || '');
    if (!/^[1-9]\d{0,15}$/.test(encId)) return false;
    if (episodeOf(location.pathname) !== encId) return false;
    const nextBed = typeof data.bed === 'string' ? data.bed.trim().slice(0, 24) : '';
    const nextBirth = typeof data.birthDate === 'string' ? data.birthDate.trim().slice(0, 32) : '';
    const est = Number(data.estimatedAge);
    const estUnit = typeof data.ageUnit === 'string' ? data.ageUnit.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
    const fallbackText = Number.isFinite(est) && est > 0 && estUnit && !/^0+$/.test(estUnit) ? est + ' ' + estUnit : '';
    const nextAge = formatAge('', nextBirth) || formatAge(fallbackText);
    if (!nextAge && !nextBed) return false;
    headerHint = { encId, age: nextAge, bed: nextBed };
    if (!silent && episodeOf(location.pathname) === encId) {
      if (nextBed) bed = nextBed;
      if (nextAge) age = nextAge;
      if (lastOn) refresh(true);
    }
    return true;
  }
  const OWNER = 'hhrPatientBarOwner';
  const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
  const hadRuntimeId = Boolean(globalThis.chrome?.runtime?.id);
  document.documentElement.dataset[OWNER] = token;
  let disposed = false;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const sig = (capture = false) => (controller ? { capture, signal: controller.signal } : capture);
  const owned = () => !disposed && document.documentElement.dataset[OWNER] === token &&
    (!hadRuntimeId || Boolean(globalThis.chrome?.runtime?.id));
  const dispose = (superseded = false) => {
    if (disposed) return;
    disposed = true;
    controller?.abort();
    allergyModal?.reset();
    if (!superseded) refresh(false);
  };
  window.addEventListener('message', event => {
    if (!owned()) { dispose(true); return; }
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (event.data?.type === 'HHR_PATIENT_HEADER_HINT') applyHeaderHint(event.data);
  }, sig(false));

  function readDetails(on) {
    const encounter = on ? episodeOf(location.pathname) : null;
    const dialog = Boolean(document.querySelector('[role="dialog"]'));
    if (encounter === ageFor && !(recount && !dialog)) return;
    const again = encounter === ageFor;
    if (!again) visit++;
    const turn = visit;
    ageFor = encounter; recount = false;
    if (!again) {
      age = ''; bed = ''; documents = 0;
      if (headerHint?.encId !== encounter) headerHint = null;
    }
    if (!encounter) return;
    if (!again && (!headerHint || headerHint.encId !== encounter)) {
      const buffered = globalThis.HhrFichaLoadingStage?.live?.latestHeaderHint?.();
      if (buffered?.encId === encounter) applyHeaderHint(buffered, { silent: true });
    }
    const ask = (reader, use) => typeof reader === 'function' && Promise.resolve(reader(encounter))
      .then(result => {
        if (!disposed && turn === visit && ageFor === encounter && episodeOf(location) === encounter &&
            result && !result.error && result.ok !== false) use(result);
      }).catch(() => {});
    const hintMatches = !again && headerHint && headerHint.encId === encounter && Boolean(headerHint.age);
    if (hintMatches) {
      bed = headerHint.bed;
      age = headerHint.age;
    } else if (!again) {
      ask(readHeader, ({patient}) => {
        bed = String(patient?.bed || '').trim();
        age = formatAge(patient?.age, patient?.birthDate);
        refresh(lastOn);
      });
    }
    const request = ++countRequest;
    ask(readCount, result => {
      if (request !== countRequest) return;
      const next = Number(result.count);
      if (Number.isSafeInteger(next) && next >= 0 && next !== documents) { documents = next; refresh(lastOn); }
    });
  }

  let styledPatient = null;
  function setPatientCols(patient, count) {
    if (styledPatient && styledPatient !== patient) {
      styledPatient.style.removeProperty('--hhr-bar-cols');
      if (!styledPatient.getAttribute('style')) styledPatient.removeAttribute('style');
      styledPatient = null;
    }
    if (!patient) return;
    const value = String(Math.max(1, count));
    if (patient.style.getPropertyValue('--hhr-bar-cols') !== value) patient.style.setProperty('--hhr-bar-cols', value);
    styledPatient = patient;
  }

  function findPatientStack() {
    for (const candidate of document.querySelectorAll(select.barPatient)) {
      if (candidate.hasAttribute('data-hhr-ops-account-slot') ||
          candidate.querySelector(':scope > button[aria-controls="menu-appbar"]') ||
          candidate.querySelector(':scope > button[aria-haspopup] .MuiAvatar-root')) continue;
      if (candidate.querySelector(':scope > .MuiStack-root:first-child p.MuiTypography-root') ||
          candidate.querySelector('.MuiStack-root > span.MuiTypography-caption')) return candidate;
    }
    return null;
  }

  function refresh(on) {
    lastOn = on;
    const set = marks.set;
    marks.begin();
    const patient = on ? findPatientStack() : null;
    if (!on) readDetails(false);
    else if (patient) readDetails(true);
    if (patient) {
      set(patient, 'data-hhr-bar', 'patient');
      const bar = patient.closest(select.bar);
      set(bar, 'data-hhr-patient-header', '');
      const name = bar?.querySelector(select.barName);
      if (name && age) set(name, 'data-hhr-bar-age', '(' + age + ')');
      let moreBtn = null;
      let hasTraceTool = false;
      let firstVisibleTool = null;
      for (const button of bar?.querySelectorAll('button[aria-label]') || []) {
        const tool = TOOLS.get(plain(button.getAttribute('aria-label')));
        if (tool) set(button, 'data-hhr-bar-tool', tool);
        if (tool === 'more') moreBtn = button;
        if (tool === 'trace') {
          hasTraceTool = true;
          const formHost = button.parentElement?.matches('form') && button.parentElement.childElementCount === 1
            ? button.parentElement : null;
          if (formHost) set(formHost, 'data-hhr-bar-tool-host', 'trace');
        } else if (tool && patient.contains(button) && !firstVisibleTool) {
          firstVisibleTool = button.parentElement === patient ? button : button.closest('#menu-app-bar-element [data-hhr-bar="patient"] > *');
        }
        if (tool === 'documents' && documents > 0) set(button, 'data-hhr-bar-count', documents > 99 ? '99+' : String(documents));
        if (tool === 'isolation' || tool === 'alarm') {
          const badge = button.querySelector('.MuiBadge-badge');
          const countText = badge?.textContent.trim() || '';
          if (badge && (!countText || countText === '0')) set(badge, 'data-hhr-bar-badge-zero', '');
        }
      }
      if (moreBtn && hasTraceTool) set(moreBtn, 'title', 'Ver más información y trazabilidad');
      if (firstVisibleTool) set(firstVisibleTool, 'data-hhr-bar-tools-start', '');
      const nativeDnrHosts = findNativeDnrHosts(bar, patient);
      const nativeDnrSet = new Set(nativeDnrHosts);
      for (const host of nativeDnrHosts) set(host, 'data-hhr-bar-native-dnr', '');
      const socialNameHosts = findSocialNameHosts(patient, name);
      const socialNameSet = new Set(socialNameHosts);
      for (const host of socialNameHosts) set(host, 'data-hhr-bar-social-name', '');
      for (const label of patient.querySelectorAll('.MuiStack-root > span.MuiTypography-caption:first-child')) {
        const field = FIELDS.get(plain(label.textContent));
        const value = label.nextElementSibling;
        if (!field || !value || !valueOf(value)) continue;
        set(label.parentElement, 'data-hhr-bar-field', field);
        if (field === 'admission') {
          set(label, 'data-hhr-bar-label', 'FI');
          set(label.parentElement, 'title', 'Fecha de ingreso');
        }
        if (field === 'location') {
          const bedLabel = bedAtLocation(valueOf(value), bed);
          if (bedLabel) set(label.parentElement, 'data-hhr-bed-caption', 'Cama: ' + bedLabel);
        }
        if (COPIED.has(field)) {
          set(value, 'role', 'button');
          set(value, 'tabindex', '0');
          set(value, 'title', COPIED.get(field));
          set(value, 'data-hhr-copy-run', '');
          // The value says what it is: «Número de Identificación» is not drawn (owner, 30-11-2026).
          set(value, 'data-hhr-bar-text', valueOf(value));
        }
      }
      // The date alone at the end of the line is the day the patient came to the room they are in (owner, 30-11-2026):
      // it says so. The same day as the admission says nothing more and is not drawn.
      const since = [...patient.querySelectorAll('span.MuiTypography-caption')].find(span =>
        span.children.length === 1 && span.firstElementChild.matches('label') && /^\d{2}-\d{2}-\d{4}$/.test(span.textContent.trim()));
      if (since) {
        set(since, 'data-hhr-bar-field', 'since');
        const admission = patient.querySelector('[data-hhr-bar-field="admission"] > span:last-child');
        if (admission && valueOf(admission) === since.textContent.trim()) set(since, 'data-hhr-bar-same', '');
      }
      const idSpan = patient.querySelector('[data-hhr-bar-field="run"] > span:last-child, [data-hhr-bar-field="id"] > span:last-child');
      const barSig = [plain(name?.textContent || ''), valueOf(idSpan)].filter(Boolean).join('|');
      const allergyState = syncAllergyState(on, ageFor, nativeDnrHosts.length > 0, barSig);
      if (allergyState?.dnr && !nativeDnrHosts.length && firstVisibleTool) {
        for (const host of findFallbackToolZoneDnrHosts(patient, firstVisibleTool, nativeDnrSet)) {
          nativeDnrSet.add(host);
          set(host, 'data-hhr-bar-native-dnr', '');
        }
      }
      const isBeforeFirstTool = el => !firstVisibleTool ||
        Boolean(el.compareDocumentPosition(firstVisibleTool) & Node.DOCUMENT_POSITION_FOLLOWING);
      const metaGroups = [...patient.querySelectorAll(':scope > div.MuiStack-root:not(:first-child)')].filter(group => {
        if (nativeDnrSet.has(group) || socialNameSet.has(group)) return false;
        if (!isBeforeFirstTool(group)) return false;
        return Boolean(group.querySelector('[data-hhr-bar-field], [data-hhr-bar-diagnosis], span.MuiTypography-caption'));
      });
      for (const group of metaGroups) set(group, 'data-hhr-bar-meta', '');
      // Anchor clinical alert pills after the last real metadata group so RUN · Cama · FI · Días never shift (DEC-095, DEC-131).
      let anchor = metaGroups.at(-1) || patient.querySelector('[data-hhr-bar-field="location"]');
      const placePill = chip => {
        if (anchor) {
          if (chip.previousElementSibling !== anchor) anchor.after(chip);
        } else if (chip.parentElement !== patient) {
          patient.append(chip);
        }
        anchor = chip;
      };
      if (allergyState && (allergyState.allergies.count > 0 || allergyState.rams.count > 0)) {
        if (!allergyChip) {
          allergyChip = document.createElement('button');
          allergyChip.type = 'button';
          allergyChip.setAttribute('data-hhr-bar-allergy', '');
          allergyChip.setAttribute('aria-haspopup', 'dialog');
          allergyChip.setAttribute('aria-expanded', 'false');
          allergyChip.addEventListener('click', openAllergyModal);
        }
        const { label, title } = formatAllergyBadge(allergyState);
        if (allergyChip.textContent !== label) allergyChip.textContent = label;
        if (allergyChip.title !== title) allergyChip.title = title;
        allergyChip.setAttribute('aria-label', title);
        placePill(allergyChip);
      } else {
        allergyChip?.remove();
      }
      const patientName = (name?.textContent || '').replace(/\s+/g, ' ').trim();
      allergyModal?.sync(allergyState, set, patientName);
      if (allergyState?.dnr) {
        if (!dnrChip) {
          dnrChip = document.createElement('button');
          dnrChip.type = 'button';
          dnrChip.setAttribute('data-hhr-bar-dnr', '');
          dnrChip.textContent = 'No reanimación';
          const title = 'No reanimación marcado — Clic para ir a Alertas';
          dnrChip.title = title;
          dnrChip.setAttribute('aria-label', title);
          dnrChip.addEventListener('click', navigateToDnr);
        }
        placePill(dnrChip);
      } else {
        dnrChip?.remove();
      }
      if (allergyState?.unvalidated) {
        if (!unvalidatedChip) {
          unvalidatedChip = document.createElement('button');
          unvalidatedChip.type = 'button';
          unvalidatedChip.setAttribute('data-hhr-bar-unvalidated', '');
          unvalidatedChip.textContent = 'Sin validar';
          const title = 'Tratamiento sin validar — Clic para ir a Fármacos';
          unvalidatedChip.title = title;
          unvalidatedChip.setAttribute('aria-label', title);
          unvalidatedChip.addEventListener('click', navigateToUnvalidated);
        }
        placePill(unvalidatedChip);
      } else {
        unvalidatedChip?.remove();
      }
      let metaCols = 0;
      for (const group of metaGroups) {
        for (const child of group.children) {
          if (child.hasAttribute('data-hhr-bar-diagnosis') || child.hasAttribute('data-hhr-bar-same') ||
              nativeDnrSet.has(child) || socialNameSet.has(child) || child.hidden) continue;
          metaCols += 1;
        }
      }
      for (const chip of [allergyChip, dnrChip, unvalidatedChip]) {
        if (chip && chip.parentElement === patient) metaCols += 1;
      }
      setPatientCols(patient, metaCols);
    } else {
      setPatientCols(null, 0);
      syncAllergyState(false, null);
      clearAllergyJump();
      allergyChip?.remove();
      dnrChip?.remove();
      unvalidatedChip?.remove();
    }
    // What is not marked now goes back as Eloísa had it: a title of hers stays hers (ficha/hhr-ficha-marks.js).
    marks.end();
    if (!patient) for (const copied of document.querySelectorAll('[data-hhr-copied]')) copied.removeAttribute('data-hhr-copied');
  }
  async function copy(value) {
    const run = valueOf(value);
    if (!run) return;
    try { await globalThis.HhrSharedUtils.copyText(run); } catch (_error) { return; }
    value.setAttribute('data-hhr-copied', '');
    setTimeout(() => value.removeAttribute('data-hhr-copied'), 1600);
  }
  document.addEventListener('click', event => {
    if (!owned()) { dispose(true); return; }
    const value = event.target.closest?.('[data-hhr-copy-run]');
    if (value) void copy(value);
  }, sig(true));
  document.addEventListener('keydown', event => {
    if (!owned()) { dispose(true); return; }
    const value = event.target.closest?.('[data-hhr-copy-run]');
    if (value && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void copy(value); }
  }, sig(true));

  /** The patient's age as the header says it («71 años»), or '' while unknown. */
  function setAge(text) {
    const next = formatAge(text);
    if (next === age) return;
    age = next;
    refresh(lastOn);
  }

  /** The reader of the patient's header (encounter → {patient: {age}}) and the ficha's way to the worker, which counts
      the documents (operation «count» of the Gestor documental, documentos/patient-document-manager-runtime.js). */
  const useHeader = (header, send = null) => {
    const type = globalThis.HhrRayenMessageContract?.types?.PATIENT_DOCUMENT_MANAGER_REQUEST;
    readHeader = header;
    readCount = typeof send === 'function' && type ? encId => send({ type, encId, operation: 'count' }) : null;
    ageFor = null;
    if (!header) headerHint = null;
  };
  // Opening the Gestor documental: its count is read again once its window is gone.
  document.addEventListener('click', event => {
    if (!owned()) { dispose(true); return; }
    if (event.target.closest?.('[data-hhr-bar-tool="documents"]')) recount = true;
  }, sig(true));
  // Reflect toggling «No reanimación» immediately in the green bar.
  document.addEventListener('change', event => {
    if (!owned()) { dispose(true); return; }
    if (lastOn && event.target?.matches?.('input[type="checkbox"]') && event.target.closest?.('#alertEntrySection,#alertEntries')) refresh(true);
  }, sig(true));

  globalThis.HhrFichaPatientBar = Object.freeze({ refresh, setAge, formatAge, useHeader, dispose, clear: () => refresh(false) });
})();
