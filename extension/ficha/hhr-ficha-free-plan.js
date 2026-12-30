// Quick-fill engine for Eloísa's «Planificación libre» dialog (DEC-134, DEC-149).
// Handles schedule parsing, chronological day->night slot generation, MUI X v9 picker commits,
// and mounts the shared presets toolbar from HhrFichaFreePlanBar. Never clicks «Listo».
(() => {
  'use strict';

  const STORAGE_KEY = 'hhr-free-plan-custom-v1', BAR_ATTR = 'data-hhr-free-plan-ui', MAX_DAYS = 30, MAX_SLOTS = 120;
  const DEFAULT_PRESET = Object.freeze({
    id: 'ronda-enfermeria-10d', label: 'Ronda enfermería (10 d)', days: 10,
    times: Object.freeze(['10:00', '17:00', '01:00', '03:00']), observation: 'RONDA DE ENFERMERÍA', skipPast: true,
  });
  const plain = value => globalThis.HhrSharedUtils.plain(value);
  const pad2 = n => String(n).padStart(2, '0');

  const hospitalClockFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });

  function hospitalNow(now = new Date()) {
    const current = globalThis.HhrClinicalAssessmentClock?.hospitalDateTimeNow?.(now);
    if (current?.date && current?.time) return { date: current.date, time: current.time, key: `${current.date} ${current.time}` };
    const p = Object.fromEntries(hospitalClockFmt.formatToParts(now).map(part => [part.type, part.value]));
    const date = `${p.year}-${p.month}-${p.day}`, time = `${p.hour}:${p.minute}`;
    return { date, time, key: `${date} ${time}` };
  }

  function validCalendarDate(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (probe.getUTCFullYear() !== year || probe.getUTCMonth() + 1 !== month || probe.getUTCDate() !== day) return null;
    return { year, month, day, iso: `${year}-${pad2(month)}-${pad2(day)}` };
  }

  function parseDateValue(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    let m = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/.exec(text);
    if (m) { const v = validCalendarDate(Number(m[4]), Number(m[3]), Number(m[1])); return v ? { ...v, separator: m[2] } : null; }
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (m) { const v = validCalendarDate(Number(m[1]), Number(m[2]), Number(m[3])); return v ? { ...v, separator: 'iso' } : null; }
    return null;
  }
  function addDays(dateParts, delta) {
    const d = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day + delta));
    const year = d.getUTCFullYear(), month = d.getUTCMonth() + 1, day = d.getUTCDate();
    return { year, month, day, iso: `${year}-${pad2(month)}-${pad2(day)}` };
  }
  const formatDate = (dateParts, style = '/') => (style === 'iso'
    ? dateParts.iso
    : `${pad2(dateParts.day)}${style === '-' ? '-' : '/'}${pad2(dateParts.month)}${style === '-' ? '-' : '/'}${dateParts.year}`);

  function parseTimeToken(raw) {
    const text = String(raw ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text || /[_hmy]/i.test(text.replace(/\b(?:hrs?|h)\b/gi, '').replace(/[ap]\.?\s*m\.?/gi, ''))) return null;
    const m = /^(\d{1,2})(?::(\d{2}))?\s*(?:([ap])\.?\s*m\.?|(?:hrs?|h))?$/i.exec(text);
    if (!m) return null;
    let hour = Number(m[1]);
    const minute = m[2] === undefined ? 0 : Number(m[2]);
    const meridiem = m[3] ? m[3].toLowerCase() : '';
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute < 0 || minute > 59) return null;
    if (meridiem) {
      if (hour < 1 || hour > 12) return null;
      hour = (hour % 12) + (meridiem === 'p' ? 12 : 0);
    } else if (hour < 0 || hour > 23) return null;
    return { hour, minute, minutes: hour * 60 + minute, hhmm: `${pad2(hour)}:${pad2(minute)}` };
  }

  function parseTimesList(input) {
    const tokenRe = /\d{1,2}(?::\d{2})?(?:\s*(?:[ap]\.?\s*m\.?|hrs?|h))?/gi;
    const rawItems = Array.isArray(input)
      ? input.map(item => String(item ?? '').trim()).filter(Boolean)
      : String(input ?? '').split(/[,;\n]+/).flatMap(chunk => {
        const trimmed = chunk.trim();
        if (!trimmed) return [];
        const found = trimmed.match(tokenRe);
        if (!found) return [trimmed];
        return trimmed.replace(tokenRe, '').trim() ? [trimmed] : found.map(item => item.trim());
      });
    const times = [], invalid = [];
    for (const token of rawItems) {
      const parsed = parseTimeToken(token);
      if (parsed) times.push(parsed);
      else invalid.push(token);
    }
    return { times, invalid };
  }

  function formatTime(time, style = '24h') {
    if (style === '24h') return time.hhmm;
    const h12 = pad2(time.hour % 12 || 12), mm = pad2(time.minute), pm = time.hour >= 12;
    if (style === '12h-es') return `${h12}:${mm} ${pm ? 'p. m.' : 'a. m.'}`;
    if (style === '12h-es-compact') return `${h12}:${mm} ${pm ? 'p.m.' : 'a.m.'}`;
    if (style === '12h-upper') return `${h12}:${mm} ${pm ? 'PM' : 'AM'}`;
    if (style === '12h-lower') return `${h12}:${mm} ${pm ? 'pm' : 'am'}`;
    return time.hhmm;
  }

  // Chronological slots across `days`. When a time is <= the previous one (e.g. 10:00, 17:00, 01:00, 03:00),
  // it wraps into the following morning (day + 1) to mirror hospital day->night clinical shifts.
  function buildSchedule({ startDate, days, times, skipPast = true, now } = {}) {
    const clock = now || hospitalNow();
    const base = typeof startDate === 'string'
      ? parseDateValue(startDate)
      : (startDate?.year ? validCalendarDate(startDate.year, startDate.month, startDate.day) : null);
    const effectiveStart = base || parseDateValue(clock.date);
    const count = Math.max(1, Math.min(MAX_DAYS, Math.floor(Number(days) || 1)));
    const parsedTimes = Array.isArray(times) && times.length && typeof times[0] === 'object'
      ? times
      : parseTimesList(times).times;
    const slots = [], seen = new Set();
    let skippedPast = 0, truncated = false;

    for (let dayIndex = 0; dayIndex < count && !truncated; dayIndex += 1) {
      let wrapOffset = 0, prevMinutes = -1;
      for (const time of parsedTimes) {
        if (prevMinutes >= 0 && time.minutes <= prevMinutes) wrapOffset += 1;
        prevMinutes = time.minutes;
        const date = addDays(effectiveStart, dayIndex + wrapOffset);
        const key = `${date.iso} ${time.hhmm}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (skipPast && key < clock.key) { skippedPast += 1; continue; }
        if (slots.length >= MAX_SLOTS) { truncated = true; break; }
        slots.push({ date, time, isoDate: date.iso, hhmm: time.hhmm, dmy: formatDate(date, '/'), key });
      }
    }
    return {
      startDate: effectiveStart, endDate: slots.length ? slots.at(-1).date : effectiveStart,
      days: count, slots, skippedPast, truncated,
    };
  }
  const labelTextOf = control => {
    const label = control.querySelector('label');
    if (label) return plain(label.textContent);
    const prev = control.previousElementSibling;
    if (prev && /^(?:LABEL|P|SPAN|DIV)$/.test(prev.tagName) && !prev.querySelector('input,button,textarea')) {
      const prevText = plain(prev.textContent);
      if (prevText && prevText.length <= 32) return prevText;
    }
    const input = control.querySelector('input,textarea,[role="group"]');
    return plain(input?.getAttribute('aria-label') || input?.getAttribute('placeholder') || '');
  };
  const adornmentOf = control => {
    const button = control.querySelector('.MuiInputAdornment-root button, button[aria-label]') || null;
    const svg = button?.querySelector('svg') || null;
    const svgId = svg?.getAttribute('data-testid') || '';
    const iconKind = globalThis.HhrSharedUtils?.materialIconKind?.(svg) || '';
    return { button, hint: plain(`${svgId} ${iconKind} ${button?.getAttribute('aria-label') || ''}`) };
  };
  const isDateControl = control => control.querySelector('input')?.type === 'date' ||
    /^fecha\b/.test(labelTextOf(control)) ||
    /(?:calendar|daterange|todayicon|eventicon|choose date|elegir fecha|seleccionar fecha)/.test(adornmentOf(control).hint);
  const isTimeControl = control => control.querySelector('input')?.type === 'time' ||
    /^hora\b/.test(labelTextOf(control)) ||
    /(?:clock|accesstime|schedule|watchlater|querybuilder|choose time|elegir hora|seleccionar hora)/.test(adornmentOf(control).hint);
  const isObservationControl = control => {
    if (/^observacion(?:es)?\b/.test(labelTextOf(control))) return true;
    const field = control.querySelector('textarea,input');
    return /^observacion/.test(plain(`${field?.name || ''} ${field?.placeholder || ''} ${field?.getAttribute('aria-label') || ''}`));
  };
  const commonRowContainer = (a, b, boundary) => {
    for (let cur = a.parentElement; cur && cur !== boundary && cur !== document.body; cur = cur.parentElement) if (cur.contains(b)) return cur;
    return null;
  };

  function inspectDialog(paper) {
    if (!paper) return { rows: [], addButton: null, observationControl: null, observationField: null };
    const own = el => Boolean(el.closest(`[${BAR_ATTR}]`));
    const dateControls = [], timeControls = [];
    let observationControl = null;

    for (const control of paper.querySelectorAll('.MuiFormControl-root')) {
      if (own(control)) continue;
      if (isObservationControl(control)) { if (!observationControl) observationControl = control; continue; }
      if (isDateControl(control)) dateControls.push(control);
      else if (isTimeControl(control)) timeControls.push(control);
    }

    const addButton = [...paper.querySelectorAll('button,[role="button"]')]
      .find(btn => !own(btn) && /\bagregar\s+programacion\b/.test(plain(btn.textContent))) || null;

    const boundary = paper.querySelector('form') || paper.querySelector('.MuiDialogContent-root') || paper;
    const rows = [];
    for (let i = 0; i < Math.min(dateControls.length, timeControls.length); i += 1) {
      const dateControl = dateControls[i], timeControl = timeControls[i];
      const container = commonRowContainer(dateControl, timeControl, boundary);
      const removeButton = container
        ? [...container.querySelectorAll('button')].find(btn => (
          !own(btn) && !dateControl.contains(btn) && !timeControl.contains(btn) && btn !== addButton &&
          !/^(?:listo|cancelar|cerrar|agregar\s+programacion)$/.test(plain(btn.textContent))
        )) || null
        : null;
      rows.push({ dateControl, timeControl, removeButton, container });
    }

    const observationField = observationControl?.querySelector('textarea:not([aria-hidden="true"]),input:not([type="hidden"])') ||
      [...paper.querySelectorAll('textarea:not([aria-hidden="true"]),input[type="text"],input:not([type])')]
        .find(el => !own(el) && /\bobservacion\b/.test(plain(`${el.name || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`))) ||
      null;

    return { rows, addButton, observationControl, observationField };
  }

  function isFreePlanDialog(paper) {
    if (!paper?.matches?.('.MuiDialog-paper')) return false;
    if (globalThis.HhrEloisaMap?.isMinimizedDialog?.(paper)) return false;
    if (paper.closest('[data-hhr-templates-ui],#hhr-prescription-print-modal,.MuiModal-hidden,[hidden],[aria-hidden="true"]')) return false;
    const title = paper.querySelector(':scope > .MuiDialogTitle-root') ||
      [...paper.querySelectorAll('h1,h2,h3,h6,.MuiDialogTitle-root')].find(el => !el.closest(`[${BAR_ATTR}]`));
    if (!/^planificacion\s+libre$/.test(plain(title?.textContent || ''))) return false;
    const info = inspectDialog(paper);
    return Boolean(info.addButton || info.rows.length);
  }

  const readStartDateFromDialog = (paper, now = hospitalNow()) => {
    const today = parseDateValue(now.date);
    const first = inspectDialog(paper).rows[0]?.dateControl;
    if (!first) return today;
    const spins = [...first.querySelectorAll('[role="spinbutton"]')];
    let parsed = null;
    if (spins.length >= 3) parsed = parseDateValue(spins.slice(0, 3).map(el => (el.textContent || '').trim()).join('/'));
    if (!parsed) parsed = parseDateValue(first.querySelector('input:not([type="hidden"])')?.value);
    if (!parsed || (today && parsed.iso < today.iso)) return today;
    return parsed;
  };

  const hasError = control => Boolean(control?.classList?.contains('Mui-error') || control?.querySelector('.Mui-error,[aria-invalid="true"]'));
  const nextFrame = () => new Promise(resolve => (
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(resolve, 0)) : setTimeout(resolve, 0)
  ));
  const spinNum = el => {
    if (!el) return NaN;
    const raw = el.getAttribute('aria-valuenow');
    return Number(raw !== null && raw !== '' ? raw : (el.textContent || '').trim());
  };

  const dateMatchesControl = (control, expected) => {
    if (!control || hasError(control)) return false;
    const spins = [...control.querySelectorAll('[role="spinbutton"]')];
    if (spins.length >= 3) {
      const d = spinNum(pickSpin(spins, '\\b(?:day|dia)s?\\b', 0));
      const m = spinNum(pickSpin(spins, '\\b(?:month|mes(?:es)?)\\b', 1));
      const y = spinNum(pickSpin(spins, '\\b(?:year|ano)s?\\b', 2));
      return d === expected.day && m === expected.month && y === expected.year;
    }
    const parsed = parseDateValue(control.querySelector('input:not([type="hidden"])')?.value);
    return Boolean(parsed && parsed.year === expected.year && parsed.month === expected.month && parsed.day === expected.day);
  };

  const timeMatchesControl = (control, expected) => {
    if (!control || hasError(control)) return false;
    const spins = [...control.querySelectorAll('[role="spinbutton"]')];
    if (spins.length >= 2) {
      const h = spinNum(pickSpin(spins, '\\b(?:hour|hora)s?\\b', 0));
      const m = spinNum(pickSpin(spins, '\\b(?:minute|minuto)s?\\b', 1));
      if (!Number.isInteger(h) || !Number.isInteger(m)) return false;
      if (spins.length >= 3) {
        const merEl = pickSpin(spins, '\\b(?:meridiem|meridiano|am|pm)\\b', 2);
        const merRaw = plain(merEl?.textContent || merEl?.getAttribute('aria-valuetext') || '');
        const merNow = merEl?.getAttribute('aria-valuenow');
        const merSuffix = /[ap]/.test(merRaw) ? merRaw : (merNow === '1' ? 'pm' : merNow === '0' ? 'am' : '');
        const parsed = parseTimeToken(`${h}:${pad2(m)} ${merSuffix}`.trim());
        return Boolean(parsed && parsed.hour === expected.hour && parsed.minute === expected.minute);
      }
      return h === expected.hour && m === expected.minute;
    }
    const parsed = parseTimeToken(control.querySelector('input:not([type="hidden"])')?.value);
    return Boolean(parsed && parsed.hour === expected.hour && parsed.minute === expected.minute);
  };

  const setNativeValue = (field, text) => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set ||
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(field, text);
    else field.value = text;
  };

  const tryExecInsert = text => {
    try { return Boolean(document.execCommand?.('insertText', false, text)); } catch { return false; }
  };

  async function applyTextStrategy(field, text, strategy) {
    field.focus();
    const selectAll = () => { try { field.setSelectionRange(0, field.value.length); } catch { /* ignore */ } };
    if (strategy === 'nativeSet') {
      setNativeValue(field, text);
      try { field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text })); }
      catch { field.dispatchEvent(new Event('input', { bubbles: true })); }
      field.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (strategy === 'execInsert') {
      selectAll();
      if (!tryExecInsert(text)) return;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (strategy === 'paste') {
      selectAll();
      if (!dispatchPaste(field, text)) return;
    } else if (strategy === 'digitType') {
      try { field.setSelectionRange(0, 0); } catch { /* ignore */ }
      field.click();
      await nextFrame();
      for (const ch of text.replace(/[^0-9ap]/gi, '').split('')) {
        field.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
        if (!tryExecInsert(ch)) {
          try { field.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: ch })); }
          catch { /* ignore */ }
        }
        field.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
        await nextFrame();
      }
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await nextFrame();
  }

  const dispatchPaste = (target, text) => {
    if (!target || typeof ClipboardEvent !== 'function' || typeof DataTransfer !== 'function') return false;
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', String(text));
      target.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
      return true;
    } catch { return false; }
  };

  async function activateSpin(el) {
    if (!el) return;
    // MUI X v9 useFieldRootProps flushes setFocused(true)+setSelectedSections(idx) synchronously on mousedown.
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    el.focus();
    await nextFrame();
  }

  async function writeSpinbuttonInput(el, value) {
    await activateSpin(el);
    const str = String(value);
    const editable = Boolean(el.isContentEditable || el.getAttribute('contenteditable') === 'true');
    if (editable) {
      for (const ch of str.split('')) {
        // MUI X v9 handleInput reads target.textContent as keyPressed (1 char) and reverts innerHTML on each input.
        el.textContent = ch;
        try { el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); }
        catch { el.dispatchEvent(new Event('input', { bubbles: true })); }
        await nextFrame();
      }
      // Passive contenteditable mocks (without a React handler reverting textContent) keep only the last char:
      // commit the full section string once if the spinbutton still lacks aria-valuenow and doesn't equal str.
      if (!el.hasAttribute('aria-valuenow') && (el.textContent || '').trim() !== str) {
        el.textContent = str;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await nextFrame();
      }
      return;
    }
    for (const ch of str.split('')) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
      await nextFrame();
    }
  }

  // MUI X v9 MuiPickersSectionList (DEC-139): 1) atomic full-string paste on spins[0] calls updateValueFromValueStr;
  // 2) per-section paste calls updateSectionValue; 3) clean single-input fallback (no beforeinput+execCommand double-typing).
  async function commitSpinbuttons(control, pairs, matcher, fullCandidates = []) {
    const settle = async () => {
      await nextFrame();
      if (hasError(control)) await nextFrame();
      return matcher(control);
    };
    const first = pairs[0]?.[0];
    for (const fullText of fullCandidates) {
      if (!first) break;
      await activateSpin(first);
      if (dispatchPaste(first, fullText) && await settle()) { first.blur(); return true; }
    }
    let anyPasted = false;
    for (const [el, val] of pairs) {
      await activateSpin(el);
      if (dispatchPaste(el, val)) { anyPasted = true; await nextFrame(); }
    }
    pairs.at(-1)?.[0]?.blur();
    if (anyPasted && await settle()) return true;
    for (const [el, val] of pairs) await writeSpinbuttonInput(el, val);
    pairs.at(-1)?.[0]?.blur();
    return settle();
  }

  const pickSpin = (spins, token, fallbackIdx) =>
    spins.find(el => new RegExp(token, 'i').test(plain(el.getAttribute('aria-label') || ''))) || spins[fallbackIdx];

  const waitForNode = (selector, timeoutMs = 600) => new Promise(resolve => {
    const started = Date.now();
    const tick = () => {
      const found = document.querySelector(selector);
      if (found || Date.now() - started >= timeoutMs) resolve(found || null);
      else setTimeout(tick, 20);
    };
    tick();
  });

  async function commitTimeViaPopover(control, expected) {
    const { button } = adornmentOf(control);
    if (!button || button.disabled) return false;
    button.click();
    const clock = await waitForNode('.MuiMultiSectionDigitalClock-root');
    if (!clock) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return false; }
    const lists = [...clock.querySelectorAll('ul[role="listbox"], .MuiMultiSectionDigitalClockSection-root')];
    const hasMeridiem = lists.length >= 3, targetHour = hasMeridiem ? (expected.hour % 12 || 12) : expected.hour;
    const pick = (list, fn) => { list && [...list.querySelectorAll('[role="option"],li,button')].find(fn)?.click(); };
    pick(lists[0], el => Number(el.textContent.trim()) === targetHour);
    await nextFrame();
    pick(lists[1], el => Number(el.textContent.trim()) === expected.minute);
    await nextFrame();
    if (hasMeridiem) { pick(lists[2], el => (expected.hour >= 12 ? /p/i : /a/i).test(el.textContent.trim())); await nextFrame(); }
    const layout = clock.closest('.MuiPickersLayout-root,.MuiPopover-paper,.MuiDialog-paper');
    const okBtn = [...(layout?.querySelectorAll('button') || [])].find(btn => /^(?:ok|aceptar|listo)$/.test(plain(btn.textContent)));
    if (okBtn) okBtn.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextFrame();
    return timeMatchesControl(control, expected);
  }

  function detectDateStyles(input, cachedStyle) {
    if (input.type === 'date') return ['iso'];
    const detected = /\d{1,2}-\d{1,2}-\d{4}|dd-mm-yyyy/i.test(`${input.placeholder || ''} ${input.value || ''}`) ? '-' : '/';
    return [...new Set([cachedStyle, detected, '/', '-'].filter(Boolean))];
  }

  function detectTimeStyles(input, cachedStyle) {
    if (input.type === 'time') return ['24h'];
    const hint = `${input.placeholder || ''} ${input.value || ''}`;
    const ordered = /[ap]\.\s*m\./i.test(hint) ? ['12h-es', '12h-es-compact', '12h-upper', '12h-lower', '24h']
      : /\b(?:aa|am|pm)\b|(?:^|\s)[ap]\s*$/i.test(hint) ? ['12h-es', '12h-upper', '12h-lower', '12h-es-compact', '24h']
        : ['24h', '12h-es', '12h-upper', '12h-lower', '12h-es-compact'];
    return [...new Set([cachedStyle, ...ordered].filter(Boolean))];
  }

  async function commitViaStrategies(input, styles, formatFn, strategies, checkMatch, onWin) {
    for (const style of styles) {
      const formatted = formatFn(style);
      for (const strategy of strategies) {
        await applyTextStrategy(input, formatted, strategy);
        if (checkMatch()) { onWin(style, strategy); input.blur(); return true; }
      }
    }
    input.blur();
    return checkMatch();
  }

  const textStrategies = (input, nativeType, cached) => (input.type === nativeType
    ? ['nativeSet'] : [...new Set([cached, 'execInsert', 'nativeSet', 'paste', 'digitType'].filter(Boolean))]);

  async function commitDateControl(control, expected, cache) {
    if (dateMatchesControl(control, expected)) return true;
    const spins = [...control.querySelectorAll('[role="spinbutton"]')];
    if (spins.length >= 3) {
      return commitSpinbuttons(control, [
        [pickSpin(spins, '\\b(?:day|dia)s?\\b', 0), pad2(expected.day)],
        [pickSpin(spins, '\\b(?:month|mes(?:es)?)\\b', 1), pad2(expected.month)],
        [pickSpin(spins, '\\b(?:year|ano)s?\\b', 2), String(expected.year)],
      ], c => dateMatchesControl(c, expected), [formatDate(expected, '/'), formatDate(expected, '-')]);
    }
    const input = control.querySelector('input:not([type="hidden"])');
    if (!input || input.disabled) return false;
    if (!cache.dateStyle) { input.focus(); await nextFrame(); }
    return commitViaStrategies(input, detectDateStyles(input, cache.dateStyle), s => formatDate(expected, s),
      textStrategies(input, 'date', cache.dateStrategy), () => dateMatchesControl(control, expected),
      (s, st) => { cache.dateStyle = s; cache.dateStrategy = st; });
  }

  async function commitTimeControl(control, expected, cache) {
    if (timeMatchesControl(control, expected)) return true;
    const spins = [...control.querySelectorAll('[role="spinbutton"]')];
    if (spins.length >= 2) {
      const meridiemEl = spins.length >= 3 ? pickSpin(spins, '\\b(?:meridiem|meridiano|am|pm)\\b', 2) : null;
      const pairs = meridiemEl
        ? [[pickSpin(spins, '\\b(?:hour|hora)s?\\b', 0), pad2(expected.hour % 12 || 12)],
          [pickSpin(spins, '\\b(?:minute|minuto)s?\\b', 1), pad2(expected.minute)], [meridiemEl, expected.hour >= 12 ? 'p' : 'a']]
        : [[pickSpin(spins, '\\b(?:hour|hora)s?\\b', 0), pad2(expected.hour)], [pickSpin(spins, '\\b(?:minute|minuto)s?\\b', 1), pad2(expected.minute)]];
      const fullTimes = meridiemEl
        ? [formatTime(expected, '12h-es'), formatTime(expected, '12h-upper'), formatTime(expected, '12h-lower'), expected.hhmm] : [expected.hhmm];
      if (await commitSpinbuttons(control, pairs, c => timeMatchesControl(c, expected), fullTimes)) return true;
      return commitTimeViaPopover(control, expected);
    }
    const input = control.querySelector('input:not([type="hidden"])');
    if (!input || input.disabled) return false;
    if (!input.readOnly) {
      if (!cache.timeStyle) { input.focus(); await nextFrame(); }
      if (await commitViaStrategies(input, detectTimeStyles(input, cache.timeStyle), s => formatTime(expected, s),
        textStrategies(input, 'time', cache.timeStrategy), () => timeMatchesControl(control, expected),
        (s, st) => { cache.timeStyle = s; cache.timeStrategy = st; })) return true;
    }
    return commitTimeViaPopover(control, expected);
  }

  async function commitPlainTextField(field, text) {
    if (!field || field.disabled || field.readOnly) return false;
    const target = field.maxLength > 0 ? String(text).slice(0, field.maxLength) : String(text);
    if (field.value === target) return true;
    for (const strategy of ['execInsert', 'nativeSet']) {
      await applyTextStrategy(field, target, strategy);
      if (field.value === target) { field.blur(); return true; }
    }
    field.blur();
    return field.value === target;
  }

  async function waitForRowCount(paper, predicate, timeoutMs = 1200) {
    const started = Date.now();
    let count = inspectDialog(paper).rows.length;
    while (!predicate(count) && Date.now() - started < timeoutMs) {
      await nextFrame();
      count = inspectDialog(paper).rows.length;
    }
    return count;
  }

  async function fillFreePlanDialog(paper, options = {}) {
    const {
      days = DEFAULT_PRESET.days, times = DEFAULT_PRESET.times,
      observation = DEFAULT_PRESET.observation, skipPast = true, now, onProgress, signal,
    } = options;
    const cancelled = () => Boolean(signal?.aborted || !paper?.isConnected);
    const startDate = options.startDate
      ? (typeof options.startDate === 'string' ? parseDateValue(options.startDate) : options.startDate)
      : readStartDateFromDialog(paper, now || hospitalNow());
    const schedule = buildSchedule({ startDate, days, times, skipPast, now });
    const targetCount = schedule.slots.length;
    if (!targetCount) {
      return { ok: false, reason: 'empty-schedule', requested: 0, filled: 0, skippedPast: schedule.skippedPast, observationOk: true, schedule };
    }

    let info = inspectDialog(paper), cappedAt = 0;
    while (info.rows.length < targetCount) {
      if (cancelled()) return { ok: false, reason: 'cancelled', requested: targetCount, filled: 0, skippedPast: schedule.skippedPast, schedule };
      if (!info.addButton || info.addButton.disabled) { cappedAt = info.rows.length; break; }
      const before = info.rows.length;
      onProgress?.({ phase: 'rows', current: before, total: targetCount });
      info.addButton.click();
      const after = await waitForRowCount(paper, c => c > before);
      if (after <= before) { cappedAt = after; break; }
      info = inspectDialog(paper);
    }

    while (info.rows.length > targetCount) {
      if (cancelled()) return { ok: false, reason: 'cancelled', requested: targetCount, filled: 0, skippedPast: schedule.skippedPast, schedule };
      const last = info.rows.at(-1);
      if (!last?.removeButton || last.removeButton.disabled) break;
      const before = info.rows.length;
      last.removeButton.click();
      if (await waitForRowCount(paper, c => c < before) >= before) break;
      info = inspectDialog(paper);
    }

    const cache = { dateStyle: '', dateStrategy: '', timeStyle: '', timeStrategy: '' };
    const effectiveTotal = Math.min(targetCount, info.rows.length);
    let filled = 0;
    const failedRows = [];

    for (let i = 0; i < effectiveTotal; i += 1) {
      if (cancelled()) return { ok: false, reason: 'cancelled', requested: targetCount, filled, skippedPast: schedule.skippedPast, schedule };
      info = inspectDialog(paper);
      const row = info.rows[i], slot = schedule.slots[i];
      if (!row || !slot) break;
      onProgress?.({ phase: 'fill', current: i + 1, total: effectiveTotal });
      const dateOk = await commitDateControl(row.dateControl, slot.date, cache);
      const timeOk = await commitTimeControl(row.timeControl, slot.time, cache);
      if (dateOk && timeOk) filled += 1;
      else failedRows.push(i + 1);
    }

    let observationOk = true;
    const trimmedObs = String(observation ?? '').trim();
    if (trimmedObs && !cancelled()) {
      const obsField = inspectDialog(paper).observationField;
      observationOk = obsField ? await commitPlainTextField(obsField, trimmedObs) : false;
    }

    const ok = filled === targetCount && observationOk && !cappedAt;
    return {
      ok, reason: cappedAt ? 'row-cap' : (ok ? 'done' : 'partial'),
      requested: targetCount, available: info.rows.length, filled, failedRows,
      cappedAt, skippedPast: schedule.skippedPast, truncated: schedule.truncated, observationOk, schedule,
    };
  }

  const activeBars = new Map();
  const barApi = Object.freeze({
    BAR_ATTR, MAX_DAYS, DEFAULT_PRESET,
    parseTimesList, buildSchedule, readStartDateFromDialog, fillFreePlanDialog,
  });
  const pruneDetachedBars = (keepPapers = null) => {
    for (const [paper, bar] of [...activeBars.entries()]) {
      if (keepPapers && keepPapers.has(paper) && paper.isConnected && bar?.element?.isConnected) continue;
      if (!keepPapers && paper.isConnected && bar?.element?.isConnected) continue;
      bar?.abort?.();
      bar?.element?.remove?.();
      activeBars.delete(paper);
    }
  };

  function syncDialog(paper) {
    pruneDetachedBars();
    if (!isFreePlanDialog(paper)) return false;
    const existing = activeBars.get(paper);
    if (existing?.element?.isConnected && paper.contains(existing.element)) return true;
    existing?.abort?.();
    activeBars.delete(paper);
    if (typeof globalThis.HhrFichaFreePlanBar?.createBar !== 'function') return false;
    const bar = globalThis.HhrFichaFreePlanBar.createBar(paper, barApi);
    const content = paper.querySelector(':scope > .MuiDialogContent-root');
    if (content) content.before(bar.element);
    else (paper.querySelector(':scope > .MuiDialogTitle-root')?.after(bar.element) ?? paper.prepend(bar.element));
    activeBars.set(paper, bar);
    return true;
  }
  async function triggerPresetOnDialog(paper, config = null) {
    const effective = config || {
      days: DEFAULT_PRESET.days, times: DEFAULT_PRESET.times,
      observation: DEFAULT_PRESET.observation, skipPast: DEFAULT_PRESET.skipPast,
    };
    if (syncDialog(paper)) {
      const bar = activeBars.get(paper);
      if (bar?.runFill) { await bar.runFill(effective); return true; }
    }
    if (!isFreePlanDialog(paper)) return false;
    await fillFreePlanDialog(paper, effective);
    return true;
  }
  function clearAll(keepPapers = null) {
    pruneDetachedBars(keepPapers || new Set());
    for (const node of document.querySelectorAll(`[${BAR_ATTR}]`)) {
      const paper = node.closest('.MuiDialog-paper');
      if (keepPapers && paper && keepPapers.has(paper)) continue;
      if (paper) { activeBars.get(paper)?.abort(); activeBars.delete(paper); }
      node.remove();
    }
  }

  globalThis.HhrFichaFreePlan = Object.freeze({
    STORAGE_KEY, BAR_ATTR, DEFAULT_PRESET,
    hospitalNow, parseDateValue, addDays, formatDate, parseTimeToken, parseTimesList, formatTime,
    buildSchedule, isFreePlanDialog, inspectDialog, commitPlainTextField, fillFreePlanDialog,
    syncDialog, triggerPresetOnDialog, clearAll,
  });
})();
