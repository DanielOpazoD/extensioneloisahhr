/** Recognise the native cards even when the nursing summary omits a section anchor. */
(() => {
  'use strict';
  const names = new Map([
    ['diagnóstico','diagnosis'],['signos vitales','vitals'],['fármacos','orders'],
    ['indicaciones libres','orders'],['indicaciones (indicación libre)','orders'],
  ]);
  // Match each native message to its own heading before it can be folded.
  const optionalStates = new Map([
    ['instrumentos de evaluación', 'instrumentos de evaluación registrados'],
    // A patient without signs reads with the empty sections too (owner, 28-11-2026).
    ['signos vitales', 'signos vitales registrados'],
    // Without an order Eloísa draws Reposo as its card alone, with this sentence: it reads with the empty sections.
    ['reposo', 'un reposo registrado'],
    ['indicaciones libres', 'indicaciones libres registradas'],
    ['indicaciones (indicación libre)', 'indicaciones libres registradas'],
    ['examen físico', 'exámenes físicos registrados'],
    ['exámenes físicos', 'exámenes físicos registrados'],
    ['examen físico enfermera', 'exámenes físicos registrados'],
    ['exámenes físicos enfermera', 'exámenes físicos registrados'],
    ['producto no farmacológico', 'productos no farmacológicos registrados'],
    ['procedimientos', 'procedimientos registrados'],
    ['dispositivos invasivos', 'dispositivos invasivos solicitados'],
    ['solicitud de examen', 'solicitudes de examenes registradas'],
    ['solicitudes de exámenes', 'solicitudes de examenes registradas'],
    ['solicitud interconsulta', 'interconsultas solicitadas'],
    ['solicitud de interconsulta', 'interconsultas solicitadas'],
    ['solicitudes de intervención quirúrgica', 'solicitudes de intervencion quirurgica registradas'],
    ['solicitud de intervención quirúrgica', 'solicitudes de intervencion quirurgica registradas'],
    ['prestaciones', 'prestaciones registradas'],
  ]);
  const requestAnchors = new Map([
    ['solicitud de examen', ['diagnosisTestEntrySection', 'exam']],
    ['solicitudes de exámenes', ['diagnosisTestEntrySection', 'exam']],
    ['solicitudes de intervención quirúrgica', ['operationTheaterRequestEntrySection', 'surgery']],
    ['solicitud de intervención quirúrgica', ['operationTheaterRequestEntrySection', 'surgery']],
  ]);
  // Kept in view when empty: an empty one is worth reading. Eloísa writes «diagnosticos» without its accent.
  const retainedStates = new Map([
    ['ram','ram registradas'], ['alergias','alergias registradas'], ['eventos adversos','eventos adversos registrados'],
    ['diagnóstico','diagnósticos registrados'], ['órdenes de atención','orden de atención solicitada'],
  ]);
  const SECONDARY_TABLE_IDS = [
    'inputOutputHydricBalanceEntrySection', 'procedureOrderEntrySection', 'procedureEntrySection', 'referralRequestEntrySection',
    'diagnosisTestEntrySection', 'operationTheaterRequestEntrySection', 'invasiveDeviceEntrySection',
  ];
  const isTopTable = table => !table.parentElement?.closest('dialog,[role=dialog],table');
  const plain = globalThis.HhrSharedUtils.stripAccents;
  const hospitalDayFmt = new Intl.DateTimeFormat('es-CL', { timeZone: 'Pacific/Easter', day: '2-digit', month: '2-digit', year: 'numeric' });
  const DEVICE_DATE_RE = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[,\s]+(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/;
  let deviceDayCache = { minute: NaN, todayUtc: NaN };
  function hospitalTodayUtc(now) {
    const ms = Number(now), minute = Math.floor(ms / 6e4);
    if (deviceDayCache.minute !== minute) {
      let d = 0, m = 0, y = 0;
      for (const item of hospitalDayFmt.formatToParts(ms)) {
        if (item.type === 'day') d = Number(item.value);
        else if (item.type === 'month') m = Number(item.value);
        else if (item.type === 'year') y = Number(item.value);
      }
      deviceDayCache = { minute, todayUtc: Date.UTC(y, m - 1, d) };
    }
    return deviceDayCache.todayUtc;
  }
  function deviceDayDelta(text, now = Date.now()) {
    const match = DEVICE_DATE_RE.exec(String(text || '').trim());
    if (!match) return null;
    const d = Number(match[1]), m = Number(match[2]), y = Number(match[3]);
    if (d < 1 || d > 31 || m < 1 || m > 12) return null;
    const parsed = new Date(Date.UTC(y, m - 1, d));
    if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) return null;
    return Math.round((hospitalTodayUtc(now) - parsed.getTime()) / 864e5);
  }
  const leafOf = cell => {
    let leaf = cell;
    while (leaf && leaf.children.length === 1) leaf = leaf.firstElementChild;
    return leaf && !leaf.children.length ? leaf : null;
  };
  // DEC-078. Eloísa owns the table and actions. HHR only supplies reversible display marks.
  const VVP = /^(?:v\.?\s*v\.?\s*p\.?\b|via\s+(?:venosa\s+)?periferica\b|cateter\s+venoso\s+periferico\b)/i;
  const deviceControl = 'button,input,select,textarea,a,[contenteditable],[role=button],[role=combobox],[tabindex],table';
  function markDeviceDate(cell,meta,now,installation) {
    const leaf = leafOf(cell);
    if (!leaf || cell.matches(deviceControl) || cell.querySelector(deviceControl)) return;
    const days = deviceDayDelta(leaf.textContent,now);
    if (days === null || days < 0 || days >= 100) return;
    if (installation) {
      setMeta(meta,leaf,'data-hhr-device-days',days === 0 ? 'hoy' : days + ' d');
      setMeta(meta,leaf,'data-hhr-device-age',days >= 7 ? 'prolonged' : days === 0 ? 'fresh' : 'active');
    } else setMeta(meta,leaf,'data-hhr-device-expiry',days === 0 ? 'due' : 'overdue');
  }
  function markDevices(main,meta) {
    const map = globalThis.HhrEloisaMap;
    const section = map.deviceSectionOf(main);
    if (!section) return;
    const now = Date.now();
    for (const table of section.querySelectorAll('table')) {
      const columns = map.deviceColumns(table);
      if (!columns) continue;
      const {width,device = -1,install = -1,expiry = -1} = columns;
      for (const box of table.querySelectorAll(':scope > tbody > tr > td > .MuiBox-root')) {
        setMeta(meta,box,'data-hhr-device-box','');
      }
      for (const body of table.tBodies) {
        if (body.querySelector('td[rowspan]:not([rowspan="1"]),th[rowspan]:not([rowspan="1"])')) continue;
        const spans = body.querySelector('[colspan]:not([colspan="1"])');
        for (const row of body.rows) {
          const cells = row.cells;
          if (cells.length !== width || (spans && row.querySelector(':scope > [colspan]:not([colspan="1"])'))) continue;
          if (install >= 0) markDeviceDate(cells[install],meta,now,true);
          if (expiry < 0 || device < 0) continue;
          const cell = cells[expiry];
          if (VVP.test(plain(cells[device].textContent.trim()))) markDeviceDate(cell,meta,now,false);
          else if (!cell.matches(deviceControl) && !cell.querySelector(deviceControl)) setMeta(meta,cell,'data-hhr-expiry-dash','');
        }
      }
    }
  }
  const ALLERGY_ACTIVE_RE = /^(?:activ[ao]|s[ií]|grave|sever[ao]|alta|anafilaxia)\b/i;
  const statusGuard = [
    'button,input,label,select,textarea,a,svg,img,canvas,table,iframe,details,[role],[tabindex],[contenteditable]',
    '[title],[aria-label],[aria-labelledby],[aria-live],[aria-busy=true]',
    '.MuiSkeleton-root,.MuiAlert-root,.MuiCircularProgress-root,.MuiLinearProgress-root',
  ].join(',');
  const setMeta = (meta, el, name, value) => {
    if (!el) return;
    let map = meta.get(el);
    if (!map) {
      map = new Map();
      meta.set(el, map);
    }
    map.set(name, value);
  };
  const syncMeta = (previousMeta, nextMeta) => {
    for (const [el, prevMap] of previousMeta) {
      const nextMap = nextMeta.get(el);
      for (const attr of prevMap.keys()) {
        if (!nextMap || !nextMap.has(attr)) el.removeAttribute(attr);
      }
    }
    for (const [el, nextMap] of nextMeta) {
      const prevMap = previousMeta.get(el);
      for (const [attr, value] of nextMap) {
        if (!prevMap || prevMap.get(attr) !== value) el.setAttribute(attr, value);
      }
    }
  };
  const GRID_ITEM = '.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)';
  function markStatus(title, name, next, requests, meta, statusEligible) {
    const expected = optionalStates.get(name) || retainedStates.get(name);
    if (title.closest('dialog,[role=dialog],[role=alert],[aria-busy=true],nav')) return;
    const card = title.closest('section,.MuiPaper-root,.MuiCard-root') || title.closest(GRID_ITEM);
    if (!card) return;
    let filter = statusEligible?.get(card);
    if (filter === undefined) {
      const labels = card.querySelectorAll('label');
      const found = labels.length === 1 && /^mostrar suspendidos$/i.test(labels[0].textContent.trim()) &&
        labels[0].querySelector('input[type="checkbox"]') ? labels[0] : null;
      filter = card.matches(statusGuard) ||
        card.querySelector(':scope > :is([data-hhr-instrument-empty],[data-hhr-vitals-empty])') ||
        [...card.querySelectorAll(statusGuard)].some(el => !found?.contains(el)) ? false : found;
      statusEligible?.set(card, filter);
    }
    if (filter === false) return;
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    // React writes a sentence that quotes a value as several text nodes of one element:
    // «No se presentan», «Solicitudes de intervención quirúrgica», «registradas para este paciente».
    const parts = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent.trim() || title.contains(node) || filter?.contains(node)) continue;
      if (parts.length && node.parentElement !== parts[0].parentElement) return;
      parts.push(node);
    }
    if (!parts.length) return;
    const message = parts[0];
    const text = parts.map(node => node.textContent).join(' ').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/,'');
    const denied = text === 'no tiene permiso para visualizar';
    // Without permission a section says only that, whatever its name: one line, never folded.
    if (!expected && !denied) return;
    const record = /^no (?:se )?presentan? (.*?)(?: para este paciente)?$/.exec(text);
    const request = requestAnchors.get(name);
    if (!denied && (!record || plain(record[1]) !== plain(expected))) return;
    next.set(card,'status-card');
    if (!denied && name === 'diagnóstico') setMeta(meta, card, 'data-hhr-diagnosis-empty', '');
    // Without permission is not the same as without records: each says its own short state where they are grouped.
    if (message.parentElement !== card) next.set(message.parentElement, denied ? 'status-denied' : 'status-message');
    const header = card.querySelector(':scope > .MuiCardHeader-root');
    const inlineStatus = Boolean(
      (header && header.nextElementSibling?.matches('.MuiCardContent-root')) ||
      (message.parentElement && message.parentElement.parentElement === card)
    );
    if (inlineStatus) {
      const headerAction = header?.querySelector(':scope > .MuiCardHeader-action');
      const hasActionFilter = Boolean(headerAction?.querySelector('label'));
      setMeta(meta, card, 'data-hhr-status-layout', hasActionFilter ? 'inline filter' : 'inline');
      if (header?.querySelector('input')) setMeta(meta, header, 'data-hhr-status-header', 'input');
      if (headerAction && !headerAction.querySelector('button,input,label,a,select')) {
        setMeta(meta, headerAction, 'data-hhr-status-action', 'empty');
      }
    }
    if (denied || filter || !optionalStates.has(name)) return;
    if (request) {
      const section = title.closest('#' + request[0]) || card;
      // A request may wrap its card in several MUI layout elements. Never move
      // or fold a notice if another control or record belongs to that section.
      for (let item = card; item !== section; item = item.parentElement) {
        const parent = item.parentElement;
        if (!parent || parent.children.length !== 1 || parent.matches(statusGuard) ||
            [...parent.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) return;
      }
      requests.set(section,request[1]);
    }
    next.set(title,'empty-section-title');
  }
  const anchors = {
    diagnosisEntrySection:'diagnosis', vitalSignsEntry:'vitals', vitalSignEntryForm:'vitals',
    medicationEntrySection:'orders', freeIndicationEntrySection:'orders', procedureOrderEntrySection:'care-orders',
  };
  const label = el => el.textContent.trim().toLowerCase();
  const isPhysicalExamHeading = name =>
    /^ex[aá]men(?:es)?\s+f[ií]sicos?(?:\s+(?:enfermera|de\s+enfermer[ií]a|segmentario))?$/i.test(name);
  function markExamDetail(cell, meta) {
    if (!cell || cell.querySelector('button,input,textarea,[contenteditable],a,[role=button]')) return;
    const title = cell.querySelector('p,.MuiTypography-root,strong,b,span');
    if (!title || !/^examen fisico (general|segmentario)\s*:?$/.test(plain(label(title)))) return;
    const body = title.nextElementSibling;
    if (!body || !body.textContent.trim()) return;
    setMeta(meta, cell, 'data-hhr-exam-detail', '');
    if (title.parentElement !== cell && title.parentElement.childElementCount === 2) {
      setMeta(meta, title.parentElement, 'data-hhr-exam-line', '');
    }
    setMeta(meta, title, 'data-hhr-exam-name', title.textContent.trim().endsWith(':') ? 'punctuated' : '');
    setMeta(meta, body, 'data-hhr-exam-body', '');
    const prefix = body.firstElementChild;
    if (prefix && /^observaciones\s*:$/.test(label(prefix)) && !prefix.previousSibling?.textContent.trim() &&
        body.textContent.trim().length > prefix.textContent.trim().length) {
      setMeta(meta, prefix, 'data-hhr-exam-prefix', '');
    }
  }
  const isActionOnlyColumn = (rows, index) => rows.length > 0 && rows.every(row => {
    const cell = row.cells[index];
    if (!cell) return false;
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.textContent.trim() && !walker.currentNode.parentElement.closest('button,a[href],[role=button]')) {
        return false;
      }
    }
    return Boolean(cell.querySelector('button,a[href],[role=button]'));
  });
  function vitalLabel(el, compact) {
    const identify = globalThis.HhrFichaVitalStrip.identify;
    const children = [...el.children];
    // The native medical card puts its caption beside the label's text node, in a MUI Box.
    // Read the name separately so a unit or extra detail in that Box remains on screen.
    if (compact && el.matches('.MuiTypography-root') && children.some(child => child.matches('.MuiBox-root')) &&
        children.every(child => child.matches('.MuiBox-root,sup,sub'))) {
      const name = [...el.childNodes].filter(node =>
        node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE && node.matches('sup,sub')
      ).map(node => node.textContent).join('').trim();
      const sign = identify(name);
      if (sign) return sign;
    }
    // A unit may be typeset inside the label, e.g. O<sub>2</sub>.
    if (children.every(child => child.matches('sub,sup,b,strong,em,span')) &&
        !children.some(child => identify(child.textContent))) return identify(el.textContent);
  }
  const hospitalClock = new Intl.DateTimeFormat('es-CL', {
    timeZone:'Pacific/Easter', dateStyle:'short', timeStyle:'short',
  });
  function measurementSource(detail) {
    // Metadata belongs to this measurement only. The card header describes the section update.
    const time = detail.matches('time') ? detail : detail.querySelector(':scope > time:only-child');
    const hint = (time?.getAttribute('title') || detail.getAttribute('title') || '').trim();
    if (/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.test(hint)) return hint;
    const author = /^(?:autor(?:a)?|profesional|registrad[oa] por)\s*:/i.test(hint) ? hint : '';
    const iso = time?.dateTime;
    if (!iso || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/i.test(iso)) return author;
    const instant = new Date(iso);
    return Number.isFinite(instant.getTime()) ? [hospitalClock.format(instant), author].filter(Boolean).join(' · ') : author;
  }
  function markTiles(card, next, compact, elapsed, older, sources, labelsToShorten, shared, flagged, meta) {
    const { readAge, groupTimes } = globalThis.HhrFichaVitalStrip;
    // Rebuild on each refresh. Eloísa reuses nodes when switching patients.
    const signs = new Map();
    for (const el of card.querySelectorAll('span,p,dt,h4,h5,h6,div')) {
      if (el.closest('table,dialog,[role=dialog],.hhr-ficha-vitals')) continue;
      const sign = vitalLabel(el,compact);
      if (sign) signs.set(el,sign);
    }
    if (signs.size < 2) return;
    const labels = [...signs.keys()];
    let grid = labels[0].parentElement;
    while (grid !== card && !labels.every(el => grid.contains(el))) grid = grid.parentElement;
    const tiles = [...grid.children];
    const tileLabels = new Map();
    for (const label of labels) {
      if (label === grid) return;
      let tile = label;
      while (tile.parentElement !== grid) tile = tile.parentElement;
      if (tileLabels.has(tile)) return; // Ambiguous grouping. Leave the native grid intact.
      tileLabels.set(tile,label);
    }
    if (!tiles.every(tile => tileLabels.has(tile) ||
        (compact && tile.matches('.MuiCard-root') && tile.querySelector(':scope > .MuiCardContent-root')))) return;
    next.set(grid,'vital-grid');
    const ages = [];
    let measured = 0, excluded = 0;
    for (const tile of tiles) {
      next.set(tile,'vital-tile');
      // Keep an unrecognised native card intact alongside known measurements.
      const nativeLabel = tileLabels.get(tile);
      if (!nativeLabel) continue;
      const sign = signs.get(nativeLabel);
      let shell = tile;
      while (shell.childElementCount === 1 && shell.firstElementChild !== nativeLabel) {
        shell = shell.firstElementChild;
        next.set(shell,'vital-inner');
      }
      const [title, value, ...details] = shell.children;
      if (!(compact ? title?.contains(nativeLabel) : nativeLabel === title) || !value || !/^[−+<>≤≥-]?\s*\d/.test(value.textContent.trim()) ||
          shell.querySelector('button,input,select,textarea,a,svg,[contenteditable],[role="button"]') ||
          [...shell.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) continue;
      if (compact && sign.hideCompact) {
        next.set(tile,'vital-ear');
        excluded++;
        continue;
      }
      next.set(title,'vital-label');
      measured++;
      if (compact) {
        const isArterialPair = globalThis.HhrFichaVitalStrip.isArterialPair;
        const caption = nativeLabel.querySelector(':scope > .MuiBox-root')?.textContent.trim();
        if (sign.label && (!sign.pairedPressure || isArterialPair(value.textContent,caption) ||
            (value.firstElementChild && isArterialPair(value.firstElementChild.textContent,caption)))) {
          labelsToShorten.set(nativeLabel,sign);
        }
      }
      // Pressure has a value row (two numbers separated by a slash) and a separate PAM row.
      const [pressure,pam] = value.children;
      if (compact && value.childElementCount === 2 && /^\s*\d+\s*\/\s*\d+\s*$/.test(pressure.textContent) &&
          /^\s*pam\s*:\s*\d+(?:[.,]\d+)?\s*$/i.test(pam.textContent)) {
        next.set(value,'vital-pressure-group');
        next.set(pressure,'vital-value');
        next.set(pam,'vital-pam');
      } else next.set(value,'vital-value');
      // Eloísa paints a value out of its range in pure red. The value is flagged so that the view draws it in
      // the ink of every value (the owner asked for the signs without red, 27-11-2026). Its own red says it
      // is flagged; once flagged, the ink this view gave it no longer shows that red, so the mark stays.
      if (compact) for (const reading of value.childElementCount === 2 && next.get(value) === 'vital-pressure-group' ? [value.firstElementChild] : [value]) {
        if (reading.hasAttribute('data-hhr-vital-flag')) { flagged.add(reading); continue; }
        const [r, g, b] = (getComputedStyle(reading).color.match(/\d+/g) || []).map(Number);
        if (r >= 180 && g <= 90 && b <= 90) flagged.add(reading);
      }
      const tileAges = [];
      for (const detail of details) {
        if (/^pam\s*:/i.test(detail.textContent.trim())) next.set(detail,'vital-pam');
        else {
          const age = readAge(detail, elapsed, compact);
          if (!age) continue;
          next.set(detail,'vital-time');
          if (compact && Number.isSafeInteger(age.minutes + age.precision)) tileAges.push(age);
        }
      }
      if (tileAges.length === 1) {
        ages.push(tileAges[0]);
        const source = measurementSource(tileAges[0].detail);
        if (source) sources.set(shell, source);
      }
    }
    const complete = compact && ages.length === measured && measured === tiles.length - excluded;
    groupTimes(card, ages, complete, elapsed, older, shared);
    if (complete && ages.length) return { card, details:ages.map(age => age.detail) };
  }

  function cardForTitle(title, kind, main, compact) {
    const card = title.closest('.MuiCard-root,.MuiPaper-root,section');
    if (card && !Object.keys(anchors).some(id => card.querySelector('#'+id))) return card;
    // Some nurse screens use Box/Stack for the entire card instead of MuiCard.
    for (let node=title.parentElement; node && node !== main; node=node.parentElement) {
      if (node.matches('body,html') || node.querySelector('nav,[role=tablist]')) break;
      if (!node.matches(`.MuiBox-root,.MuiStack-root,${GRID_ITEM}`)) continue;
      if (kind === 'vitals' ? [...node.querySelectorAll('p,span')].some(el => vitalLabel(el, compact)) : node.querySelector('table')) {
        if (node.querySelectorAll('table').length > 1) return null;
        return node;
      }
    }
    return null;
  }

  function create() {
    const orderDetails = globalThis.HhrFichaOrderDetails.create();
    let previous = new Map(), previousRequests = new Map(), previousLabels = new Map();
    let previousShared = new Map(), previousActions = new Set(), previousFlagged = new Set(), previousCells = new Map();
    let previousNarrow = new Map(), previousMeta = new Map();
    // A table with a narrow column, «head» when its heading row has one (data-hhr-narrow-table). As a :has() of
    // each table of the orders, Chrome looked through all its rows.
    function narrowTables(next) {
      const tables = new Map();
      for (const [el, kind] of next) {
        if (kind !== 'narrow') continue;
        for (let table = el.parentElement?.closest('table'); table; table = table.parentElement?.closest('table')) {
          if (!tables.has(table)) tables.set(table, '');
        }
      }
      for (const table of tables.keys()) {
        const heads = [...table.children].filter(el => el.matches('thead')).flatMap(head => [...head.children].filter(el => el.matches('tr')));
        if (heads.some(row => [...row.children].some(cell => cell.matches('th') && next.get(cell) === 'narrow'))) tables.set(table, 'head');
      }
      return tables;
    }
    // The cells that hold the days of treatment (data-hhr-time-cell), which the sheet sizes: asked with :has()
    // of the first cell of every row of Fármacos.
    let previousTimeCells = new Set();
    function timeCells(next) {
      const cells = new Set();
      for (const [el, kind] of next) {
        if (!kind.startsWith('time-symbol')) continue;
        for (let cell = el.parentElement?.closest('td'); cell; cell = cell.parentElement?.closest('td')) cells.add(cell);
      }
      return cells;
    }
    // What the sheets ask of each measurement, said on it (data-hhr-vital-cell): label, a native name among its
    // children; whole, every child read; inner, a shell inside; pam, a PAM within; pam-child, a PAM among its
    // children. As :has() of every cell, one looked for a child without a mark, which Chrome checks on any change.
    function vitalCells(next) {
      const cells = new Map();
      for (const [el, kind] of next) {
        if (kind !== 'vital-tile' && kind !== 'vital-inner') continue;
        const children = [...el.children], names = [];
        if (children.some(child => next.get(child) === 'vital-label')) names.push('label');
        if (children.every(child => next.has(child))) names.push('whole');
        if (children.some(child => next.get(child) === 'vital-inner')) names.push('inner');
        if (children.some(child => next.get(child) === 'vital-pam')) names.push('pam-child');
        cells.set(el, names);
      }
      for (const [el, kind] of next) {
        if (kind !== 'vital-pam') continue;
        for (let parent = el.parentElement; parent; parent = parent.parentElement) {
          const names = cells.get(parent);
          if (names && !names.includes('pam')) names.push('pam');
        }
      }
      return new Map([...cells].filter(([, names]) => names.length).map(([el, names]) => [el, names.join(' ')]));
    }
    let clock = null;
    function syncShared(shared) {
      for (const [el,text] of previousShared) if (shared.get(el) !== text) el.removeAttribute('data-hhr-vital-shared');
      for (const [el,text] of shared) if (previousShared.get(el) !== text) el.setAttribute('data-hhr-vital-shared', text);
      previousShared = shared;
    }
    // Only native text ticks in a single, fully recognized grid may bypass presentation.
    // Retain node identities, never measurements. Any structural change takes the ordinary path.
    function refreshTimes(records) {
      if (!clock?.card.isConnected || !records.length || !records.every(record =>
        record.type === 'characterData' && clock.details.includes(record.target.parentElement))) return false;
      const { card, details } = clock;
      const { readAge, groupTimes } = globalThis.HhrFichaVitalStrip;
      const elapsed = new Map(), older = new Set(), shared = new Map();
      const ages = details.map(detail => readAge(detail, elapsed, true));
      if (elapsed.size !== details.length || ages.some(age => !age || !card.contains(age.detail) ||
          !Number.isSafeInteger(age.minutes + age.precision))) return false;
      groupTimes(card, ages, true, elapsed, older, shared);
      for (const [detail,text] of elapsed) {
        if (detail.dataset.hhrVitalElapsed !== text) detail.dataset.hhrVitalElapsed = text;
        detail.toggleAttribute('data-hhr-vital-older', older.has(detail));
      }
      syncShared(shared);
      return true;
    }
    function refresh(main, compact) {
      clock = null;
      let grids = 0;
      const next = new Map(), cards = new Map(), elapsed = new Map(), meta = new Map();
      const older = new Set(), sources = new Map(), requests = new Map(), labelsToShorten = new Map(), flagged = new Set();
      const orderCells = new Map(), shared = new Map(), actions = new Set(), nursingExams = new Set(), statusEligible = new Map();
      if (main) {
        for (const [id,kind] of Object.entries(anchors)) {
          const el = document.getElementById(id);
          if (el && main.contains(el) && (compact || kind !== 'care-orders')) cards.set(el,kind);
        }
        for (const title of main.querySelectorAll('h2,h3,h4,h5,h6,[role=heading],.MuiCardHeader-title,.MuiTypography-h6,p.MuiTypography-root')) {
          if (title.closest('dialog,[role=dialog],table,nav,[role=menu],[role=tablist],main [hidden],main [inert],main [aria-hidden=true]')) continue;
          const name = label(title);
          if (compact) markStatus(title,name,next,requests,meta,statusEligible);
          const kind = compact && name === 'órdenes de atención' ? 'care-orders'
            : compact && isPhysicalExamHeading(name) ? 'physical-exam'
            : names.get(name);
          if (!kind) continue;
          const card = cardForTitle(title,kind,main,compact);
          if (!card) continue;
          cards.set(card,kind);
          if (kind === 'physical-exam' && !title.closest('button,a,[role=link]') && !title.querySelector('button,a,input,[role=button]')) {
            setMeta(meta, title, 'data-hhr-exam-heading', '');
          }
          if (kind === 'physical-exam' && (card.closest('#physicalExamEntryNurseForm') || /enfermera|enfermer[ií]a/.test(name))) {
            nursingExams.add(card);
          }
        }
        // A verified empty state keeps its own message, separate from the table styling.
        const statusCards = [...next].filter(([, mark]) => mark === 'status-card').map(([el]) => el);
        for (const [card,kind] of cards) {
          if (statusCards.some(el => el === card || (card.contains(el) && !card.querySelector('table')))) continue;
          next.set(card,kind);
          if (kind === 'physical-exam') {
            for (const table of card.querySelectorAll('table')) {
              if (!isTopTable(table)) continue;
              setMeta(meta, table, 'data-hhr-exam-table', '');
              const bodyRows = globalThis.HhrEloisaMap.alignedExamRows(table);
              if (!bodyRows) continue;
              const head = [...table.tHead.rows[0].cells];
              head.forEach((th, index) => {
                const heading = label(th);
                if (heading === 'detalle') {
                  for (const row of bodyRows) markExamDetail(row.cells[index], meta);
                  if (nursingExams.has(card) && bodyRows.some(row => row.cells[index]?.textContent.trim())) {
                    setMeta(meta, card, 'data-hhr-nurse-exam', '');
                  }
                } else if (heading === 'acciones') {
                  if (compact && !th.childElementCount && isActionOnlyColumn(bodyRows, index)) actions.add(th);
                  next.set(th, 'narrow');
                  for (const row of bodyRows) if (row.cells[index]) next.set(row.cells[index], 'narrow');
                } else if (/^fecha(?:\s+realizaci[oó]n)?$/i.test(heading)) {
                  next.set(th, 'narrow');
                  for (const row of bodyRows) {
                    const cell = row.cells[index];
                    if (!cell) continue;
                    next.set(cell, 'narrow');
                    setMeta(meta, cell, 'data-hhr-exam-date', '');
                  }
                }
              });
            }
            continue;
          }
          if (kind === 'diagnosis') {
            for (const header of card.querySelectorAll('.MuiCardHeader-root')) {
              if (!header.querySelector('button,input,.MuiCardHeader-avatar,.MuiCardHeader-action')) {
                setMeta(meta, header, 'data-hhr-diag-plain-header', '');
              }
            }
          }
          if (kind === 'vitals') {
            // Eloísa may repeat the anchor on a section and its sole card.
            if (!clock || card.parentElement !== clock.card || clock.card.childElementCount !== 1) {
              const group = markTiles(card,next,compact,elapsed,older,sources,labelsToShorten,shared,flagged,meta);
              clock = ++grids === 1 ? group : null;
            }
            for (const [el, mark] of next) {
              if (mark === 'vital-pam' && el.nextElementSibling && next.get(el.nextElementSibling) === 'vital-time') {
                setMeta(meta, el, 'data-hhr-vital-pam-next', '');
              }
            }
            const historyButtons = [];
            if (compact) for (const button of card.querySelectorAll('button')) {
              if (label(button) === 'ver historial completo' && !button.closest('dialog,[role=dialog]')) {
                next.set(button,'vital-history');
                historyButtons.push(button);
              }
            }
            if (compact) {
              const innerCard = card.querySelector(':scope > .MuiCard-root');
              for (const box of [card, innerCard].filter(Boolean)) {
                const hasHeader = Boolean(box.querySelector(':scope > .MuiCardHeader-root'));
                const hasHistory = historyButtons.some(button => box.contains(button));
                const flags = [hasHeader && 'header', hasHistory && 'history'].filter(Boolean).join(' ');
                if (flags) setMeta(meta, box, 'data-hhr-vital-has', flags);
              }
            }
          }
          if (kind !== 'orders' && kind !== 'care-orders') continue;
          if (kind === 'orders' && card.querySelector('table thead th:nth-child(5)')) {
            setMeta(meta, card, 'data-hhr-orders-wide-table', '');
          }
          // Fármacos opens with who validated the treatment: «Medico Validador:» and its value, two captions.
          const validator = compact && kind === 'orders'
            ? card.querySelector(':scope > .MuiCardContent-root > .MuiBox-root:first-child:not(:only-child)')
            : null;
          if (validator?.children.length === 2 && [...validator.children].every(el => el.matches('span.MuiTypography-caption') && !el.childElementCount) &&
              /^m[eé]dico validador:?$/i.test(validator.firstElementChild.textContent.trim()) &&
              ![...validator.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
            next.set(validator,'order-validator');
            const buttons = card.querySelectorAll(':scope > .MuiCardHeader-root .MuiCardHeader-action button');
            const validate = [...buttons].find(button => label(button) === 'validar tratamiento');
            if (validate) next.set(validate, 'order-validate');
            // Eloísa's last validation may not be a physician's: ficha/hhr-ficha-validator.js says so.
            void globalThis.HhrFichaValidator?.check(validator);
          }
          for (const table of card.querySelectorAll('table')) {
            if (compact && kind === 'care-orders' && isTopTable(table)) setMeta(meta, table, 'data-hhr-secondary-table', '');
            if (table.tHead?.rows.length !== 1) continue;
            const head = [...table.tHead.rows[0].cells], rows = [...table.rows];
            if (rows.some(row => row.cells.length !== head.length || [...row.cells].some(c => c.colSpan !== 1 || c.rowSpan !== 1))) continue;
            if (head.length >= 5) setMeta(meta, table.tHead.rows[0], 'data-hhr-wide-head', '');
            head.forEach((th,index) => {
              const heading = label(th);
              if (compact && kind === 'orders' && !table.closest('dialog,[role=dialog],td')) {
                for (const body of table.tBodies) for (const row of body.rows) orderCells.set(row.cells[index], heading);
              }
              if (kind === 'care-orders' && heading === 'indicaciones') next.set(th,'order-instructions');
              // The dose and its schedule are read whole: their column asks for the room of a line.
              if (compact && kind === 'orders' && heading === 'posología') next.set(th,'order-posology');
              // Eloísa names this column in English, «Indication». It reads «Indicación».
              if (compact && kind === 'orders' && heading === 'indication') next.set(th,'order-indication');
              // Who asked for each prescription: a name that reads on one line.
              if (compact && kind === 'orders' && heading === 'solicitante') {
                for (const body of table.tBodies) for (const row of body.rows) next.set(row.cells[index],'order-requester');
              }
              if (!/^(tiempo|hora|horario|acciones)$/.test(heading)) return;
              // The buttons below already say what the column is for.
              if (compact && heading === 'acciones' && !th.childElementCount && !th.closest('dialog,[role=dialog],td') &&
                  rows.length > 1 && rows.slice(1).every(row => {
                    const cell = row.cells[index];
                    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
                    while (walker.nextNode()) {
                      if (walker.currentNode.textContent.trim() && !walker.currentNode.parentElement.closest('button,a[href],[role=button]')) return false;
                    }
                    return Boolean(cell.querySelector('button,a[href],[role=button]'));
                  })) actions.add(th);
              for (const row of rows) {
                const cell = row.cells[index];
                next.set(cell,'narrow');
                if (kind === 'orders' && cell.tagName === 'TD' && cell.querySelector('.MuiIconButton-root')) {
                  setMeta(meta, cell, 'data-hhr-orders-narrow-icon', '');
                }
                const marker = cell.firstElementChild;
                if (heading === 'tiempo' && marker && cell.childElementCount === 1 &&
                    marker.matches('div,span,svg') && !marker.querySelector('button,a,[tabindex]') &&
                    (marker.matches('svg') || marker.querySelector('svg')) && /^\d{1,3}$/.test(cell.textContent.trim())) {
                  // The number counts days of treatment. One day is said in the singular.
                  next.set(marker, Number(cell.textContent) === 1 ? 'time-symbol-one' : 'time-symbol');
                }
              }
            });
          }
        }
        // Balance Hídrico populated table: align numeric columns, quiet metadata, and highlight summary total row (DEC-071).
        const balanceSection = compact ? document.getElementById('inputOutputHydricBalanceEntrySection') : null;
        if (balanceSection && main.contains(balanceSection)) {
          for (const table of balanceSection.querySelectorAll('table')) {
            if (table.closest('dialog,[role=dialog],td') || table.tHead?.rows.length !== 1) continue;
            const head = [...table.tHead.rows[0].cells];
            const bodyRows = [...table.tBodies].flatMap(body => [...body.rows]);
            const footRows = table.tFoot ? [...table.tFoot.rows] : [];
            const allRows = [...bodyRows, ...footRows];
            const totalRows = new Set();
            for (const row of allRows) {
              // A free-text observation can mention the balance. Only recognize labelled totals.
              const cells = [...row.cells];
              const netLabel = cells.findIndex(cell => /^balance\s+neto\s*:?$/i.test(cell.textContent.trim()));
              const netCell = netLabel < 0 ? null : cells[netLabel + 1];
              const hasTotal = cells.some(cell => /^total\s+ingresos\s+y\s+egresos\s*:?$/i.test(cell.textContent.trim()));
              const endsWithNet = netLabel >= 0 && netLabel + 2 === cells.length;
              if (!endsWithNet && (!hasTotal || cells[0]?.textContent.trim().match(/^\d/))) continue;
              totalRows.add(row);
              setMeta(meta, row, 'data-hhr-balance-total', '');
              if (netCell && /^[−+-]?\s*\d/.test(netCell.textContent.trim())) {
                setMeta(meta, netCell, 'data-hhr-balance-net', '');
                setMeta(meta, cells[netLabel], 'data-hhr-balance-label', '');
              }
            }
            const dataRows = bodyRows.filter(row => !totalRows.has(row));
            head.forEach((th, index) => {
              const heading = label(th);
              if (/^fecha/i.test(heading)) {
                setMeta(meta, th, 'data-hhr-balance-date', '');
                for (const row of dataRows) if (row.cells[index]) setMeta(meta, row.cells[index], 'data-hhr-balance-date', '');
              } else if (/^(?:ingreso|egreso)s?$/i.test(heading)) {
                setMeta(meta, th, 'data-hhr-balance-num', '');
                for (const row of dataRows) if (row.cells[index]) setMeta(meta, row.cells[index], 'data-hhr-balance-num', '');
                for (const row of totalRows) {
                  let column = 0;
                  for (const cell of row.cells) {
                    if (column === index && cell.colSpan === 1) setMeta(meta, cell, 'data-hhr-balance-num', '');
                    column += cell.colSpan;
                  }
                }
              } else if (/^funcionario/i.test(heading)) {
                for (const row of dataRows) if (row.cells[index]) setMeta(meta, row.cells[index], 'data-hhr-balance-staff', '');
              } else if (heading === 'acciones') {
                if (!th.childElementCount && isActionOnlyColumn(dataRows, index)) actions.add(th);
                next.set(th, 'narrow');
                for (const row of dataRows) if (row.cells[index]) next.set(row.cells[index], 'narrow');
              }
            });
          }
        }
        if (compact) {
          markDevices(main, meta);
          for (const id of SECONDARY_TABLE_IDS) {
            const sec = document.getElementById(id);
            if (sec && main.contains(sec)) for (const t of sec.querySelectorAll('table')) {
              if (isTopTable(t)) setMeta(meta, t, 'data-hhr-secondary-table', '');
            }
          }
          // Populated Allergies / RAM cards: quiet clinical red marker and active/severe tag highlight (DEC-078).
          for (const id of ['allergyEntrySection', 'ramEntrySection']) {
            const sec = document.getElementById(id);
            const card = sec && main.contains(sec) ? sec.querySelector(':scope > .MuiCard-root') : null;
            const table = card?.querySelector('table');
            if (!table || table.closest('dialog,[role=dialog],td') || !table.tBodies[0]?.rows.length) continue;
            setMeta(meta, card, 'data-hhr-allergy-card', '');
            const head = table.tHead?.rows.length === 1 ? [...table.tHead.rows[0].cells].map(label) : [];
            const flagCols = head.flatMap((h, idx) => /^(?:estado|gravedad|severidad|activa|activo|reacci[oó]n)$/i.test(h) ? [idx] : []);
            for (const row of table.tBodies[0].rows) {
              for (const col of flagCols) {
                const leaf = row.cells[col] ? leafOf(row.cells[col]) : null;
                const text = leaf?.textContent.trim() || '';
                if (text && text.length <= 24 && ALLERGY_ACTIVE_RE.test(text)) {
                  setMeta(meta, leaf, 'data-hhr-allergy-flag', 'active');
                }
              }
            }
          }
        }
      }
      orderDetails.refresh(orderCells, next);
      const atbRows = new Set();
      for (const [el, kind] of next) if (kind === 'order-marker-antimicrobial') atbRows.add(el.closest('tr'));
      atbRows.delete(null);
      if (atbRows.size) for (const [el, kind] of next) {
        if (kind === 'time-symbol' && Number(el.textContent.trim()) >= 7 && atbRows.has(el.closest('tr'))) {
          setMeta(meta, el, 'data-hhr-atb-days', 'prolonged');
        }
      }
      for (const [el,kind] of previous) {
        if (kind === 'vital-history' && !next.has(el) && el.hasAttribute('data-hhr-history-hint')) {
          if (el.title === 'Ver historial completo') el.removeAttribute('title');
          el.removeAttribute('data-hhr-history-hint');
        }
        if (kind === 'vital-time') {
          if (!elapsed.has(el)) el.removeAttribute('data-hhr-vital-elapsed');
          if (!older.has(el)) el.removeAttribute('data-hhr-vital-older');
        }
        if ((kind === 'vital-tile' || kind === 'vital-inner') && !sources.has(el)) el.removeAttribute('data-hhr-vital-source');
        if (!next.has(el)) el.removeAttribute('data-hhr-reading');
      }
      for (const time of older) time.toggleAttribute('data-hhr-vital-older', true);
      for (const el of previousFlagged) if (!flagged.has(el)) el.removeAttribute('data-hhr-vital-flag');
      for (const el of flagged) el.toggleAttribute('data-hhr-vital-flag', true);
      previousFlagged = flagged;
      for (const [el,source] of sources) {
        if (el.dataset.hhrVitalSource !== source) el.dataset.hhrVitalSource = source;
      }
      for (const [el,text] of elapsed) {
        if (el.dataset.hhrVitalElapsed !== text) el.dataset.hhrVitalElapsed = text;
      }
      for (const [el,kind] of next) {
        if (previous.get(el) !== kind) el.setAttribute('data-hhr-reading',kind);
        if (kind === 'vital-label') {
          for (const box of el.querySelectorAll(':scope > .MuiBox-root')) {
            if (box.childElementCount === 1 && box.firstElementChild.matches('.MuiTypography-caption:empty')) {
              setMeta(meta, box, 'data-hhr-empty-vital-box', '');
            }
          }
        }
        if (kind === 'vital-history' && !el.hasAttribute('title')) {
          el.title = 'Ver historial completo';
          el.setAttribute('data-hhr-history-hint','');
        }
      }
      for (const section of previousRequests.keys()) if (!requests.has(section)) section.removeAttribute('data-hhr-empty-request');
      for (const [section,kind] of requests) if (previousRequests.get(section) !== kind) section.setAttribute('data-hhr-empty-request',kind);
      for (const [el,sign] of previousLabels) if (labelsToShorten.get(el) !== sign || el.title !== sign.full) {
        el.removeAttribute('data-hhr-vital-short');
        if (el.title === sign.full) el.removeAttribute('title');
        previousLabels.delete(el);
      }
      for (const [el,sign] of labelsToShorten) if (!previousLabels.has(el) && !el.hasAttribute('title')) {
        el.dataset.hhrVitalShort = sign.label;
        el.title = sign.full;
        previousLabels.set(el,sign);
      }
      syncShared(shared);
      const cells = vitalCells(next);
      for (const el of previousCells.keys()) if (!cells.has(el)) el.removeAttribute('data-hhr-vital-cell');
      for (const [el, names] of cells) if (el.getAttribute('data-hhr-vital-cell') !== names) el.setAttribute('data-hhr-vital-cell', names);
      previousCells = cells;
      const narrow = narrowTables(next);
      for (const table of previousNarrow.keys()) if (!narrow.has(table)) table.removeAttribute('data-hhr-narrow-table');
      for (const [table, head] of narrow) if (table.getAttribute('data-hhr-narrow-table') !== head) table.setAttribute('data-hhr-narrow-table', head);
      previousNarrow = narrow;
      const times = timeCells(next);
      for (const cell of previousTimeCells) if (!times.has(cell)) cell.removeAttribute('data-hhr-time-cell');
      for (const cell of times) if (!previousTimeCells.has(cell)) cell.setAttribute('data-hhr-time-cell', '');
      previousTimeCells = times;
      for (const th of previousActions) if (!actions.has(th)) th.removeAttribute('data-hhr-actions-heading');
      for (const th of actions) if (!previousActions.has(th)) th.setAttribute('data-hhr-actions-heading', '');
      syncMeta(previousMeta, meta);
      previousMeta = meta;
      previousActions = actions;
      previousRequests = requests;
      previous = next;
    }
    return { refresh, refreshTimes, clear:() => refresh(null) };
  }
  globalThis.HhrFichaReadingSurfaces = Object.freeze({create, deviceDayDelta});
})();
