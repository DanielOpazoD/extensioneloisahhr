/** A read-only summary of the measurements already present in the native table. */
(() => {
  'use strict';
  const { collapseSpace: clean, plain: key } = globalThis.HhrSharedUtils;
  // Names used by both medical and nursing cards, and by the native detail table.
  const signs = [
    ['PA','Presión arterial',['PA'],['Presión','P. Arterial','Presión art.']],
    ['FC','Frecuencia cardíaca',['FC'],['Fre. Cardíaca','Frec. Cardíaca']],
    ['FR','Frecuencia respiratoria',['FR'],['Fre. respiratoria','Frec. respiratoria']],
    ['SatO₂','Saturación de oxígeno',['Saturación','Saturación O2','SatO2','SpO2'],['Sat O2','Sat. O2']],
    ['', 'Temperatura de oído', null, ['T° oído','T° de oído','Temperatura oído'],{hideCompact:true}],
    ['T°','Temperatura',['T°'],['Temp.','T° corporal','Temperatura corporal']],
    ['T° ax.','Temperatura axilar',null,['T° axilar','T° ax.','Temp. axilar','Temp. ax.']],
    ['HGT','Hemoglucotest',null,['HGT']],
    ['','Glasgow',null,['Escala de Glasgow','Escala Glasgow','Glasgow pediátrico','GCS']],
    ['','Suplemento de oxígeno',null,['Sup. Oxígeno','Sup. O2','Suplemento O2','Apoyo de oxígeno',
      'Apoyo O2','Oxígeno','O2','Flujo de oxígeno','Flujo O2','Litros O2']],
    ['','EVA',null,['Escala EVA','Dolor','Escala de dolor','Escala del dolor','ENA','EVN','FLACC',
      'Escala FLACC','NIPS','Escala NIPS','CHEOPS','PAINAD','BPS','CPOT','LLANTO','CRIES','PIPP']],
    // Additional clinical and anthropometric tiles formatted with the same compact scale (DEC-133).
    // Empty short label keeps Eloísa's own wording and leaves the table-strip summary unchanged.
    ['','Insulina/Cuadrante',null,['Insulina / Cuadrante','Ins/Cuad','Ins / Cuad'],{skipNativeCopy:true}],
    ['','Peso',null,['Peso corporal','Peso actual','Peso estimado','Peso seco','Peso ideal',
      'Peso al nacer','Peso nacimiento','Peso ingreso','Peso [kg]','Peso[kg]','Peso (kg)','Peso [g]','Peso (g)']],
    ['','Talla',null,['Estatura','Longitud','Talla [cm]','Talla[cm]','Talla [cms]','Talla[cms]',
      'Talla (cm)','Talla (cms)','Talla [m]','Talla (m)']],
    ['','IMC',null,['Índice de masa corporal','Índice masa corporal']],
    ['','Superficie corporal',null,['Área de superficie corporal','SC','ASC','BSA']],
    ['','Perímetro cefálico',null,['Perímetro craneano','Per. cefálico','Circunferencia cefálica',
      'Circunferencia craneana','Circ. craneana','CC','PC']],
    ['','Perímetro abdominal',null,['Per. abdominal','Circunferencia abdominal','Circ. abdominal',
      'Perímetro de cintura','Perímetro cintura','Circunferencia de cintura','Circunferencia cintura','Cintura']],
    ['','Perímetro torácico',null,['Per. torácico','Circunferencia torácica','Circ. torácica']],
    ['','Perímetro braquial',null,['Per. braquial','Circunferencia braquial','Circ. braquial']],
    ['','Temperatura rectal',null,['T° rectal','T° rec.','Temp. rectal','Temp. rec.']],
    ['','Temperatura timpánica',null,['T° timpánica','T° timp.','Temp. timpánica','Temp. timp.',
      'Temperatura ótica','T° ótica']],
    ['','Temperatura oral',null,['T° oral','Temp. oral','Temperatura bucal','T° bucal']],
    ['','Temperatura central',null,['T° central','Temp. central']],
    ['','Temperatura frontal',null,['T° frontal','Temp. frontal','Temperatura infrarroja','T° infrarroja',
      'Temperatura cutánea','T° cutánea','Temperatura piel','T° piel','Temperatura temporal','T° temporal']],
    ['','Temperatura esofágica',null,['T° esofágica','Temperatura vesical','T° vesical',
      'Temperatura nasofaríngea','T° nasofaríngea','Temperatura incubadora','T° incubadora']],
    ['','FiO₂',null,['Fracción inspirada de oxígeno','Fracción inspirada O2']],
    ['','Saturación preductal',null,['SatO2 preductal','SpO2 preductal','Sat. preductal']],
    ['','Saturación postductal',null,['SatO2 postductal','SpO2 postductal','Sat. postductal']],
    ['','Capnografía',null,['EtCO2','CO2 espirado']],
    ['','PEEP',null,['Presión positiva al final de la espiración']],
    ['','Flujo espiratorio máximo',null,['PEF','Peak flow','Flujometría','FEM']],
    ['','Score de Tal',null,['Score Tal','Puntaje de Tal','Puntaje Tal','Tal']],
    ['','Pulso',null,['Frecuencia de pulso','Frec. pulso']],
    ['','Presión arterial sistólica',null,['Presión sistólica','PA sistólica','PAS']],
    ['','Presión arterial diastólica',null,['Presión diastólica','PA diastólica','PAD']],
    ['','Presión arterial media',null,['Presión media','PAM']],
    ['','Presión venosa central',null,['PVC']],
    ['','Presión intracraneana',null,['PIC']],
    ['','Presión de perfusión cerebral',null,['PPC']],
    ['','Presión intraabdominal',null,['PIA']],
    ['','Llene capilar',null,['Llenado capilar','Relleno capilar','Llene cap.']],
    ['','Glicemia',null,['Glicemia capilar','Glucemia','Glucemia capilar','Glucosa','Glucosa capilar']],
    ['','Cetonemia',null,['Cetonemia capilar','Cetonas','Cuerpos cetónicos','Cetonuria']],
    ['','Lactato',null,['Ácido láctico']],
    ['','Hemoglobina capilar',null,['Hb capilar','Hematocrito capilar']],
    ['','RASS',null,['Escala RASS','SAS','Escala SAS','Ramsay','Escala Ramsay','Escala de Ramsay','Sedación']],
    ['','NEWS',null,['NEWS2','NEWS 2','PEWS','MEWS','Score NEWS','Score NEWS2','Score PEWS',
      'Escala NEWS','Escala PEWS']],
    ['','Pupilas',null,['Diámetro pupilar']],
    ['','Latidos cardiofetales',null,['Latidos fetales','LCF','FCF','Frecuencia cardíaca fetal',
      'Frec. cardíaca fetal']],
    ['','Dinámica uterina',null,['DU']],
    ['','Altura uterina',null,['AU']],
    ['','Apgar',null,['Test de Apgar','Puntaje Apgar']],
    ['','Bilirrubina transcutánea',null,['Bilirrubina tc','TcB']],
    ['','Diuresis',null,['Débito urinario','Gasto urinario']],
    ['','Balance hídrico',null,['BH']],
  ];
  const nameKey = text => key(text).replaceAll('₂','2').replaceAll('º','°').replaceAll('.','');
  const names = new Map();
  for (const [label,full,usual,compactAliases = [], options] of signs) {
    for (const alias of [full,...(usual || []),...compactAliases]) {
      const name = nameKey(alias);
      names.set(name,{label,full,...options,compactOnly:!usual || compactAliases.includes(alias),pairedPressure:name === 'presion'});
    }
  }
  const identify = text => names.get(nameKey(text));
  const isArterialPair = (text, unit = '') => /^\s*\d{1,3}\s*\/\s*\d{1,3}\b/.test(text) && (!unit || /^mm\s*hg$/i.test(unit));
  function metric(text, compact = true) {
    const parts = /^([^()]+?)(?:\s*\(([^()]+)\))?$/.exec(clean(text));
    const sign = parts && identify(parts[1]);
    return sign?.label && (compact || !sign.compactOnly) && { ...sign, unit:parts[2] || '' };
  }
  const dateKey = stamp => {
    const match = /^(\d{2})[-/](\d{2})[-/](\d{4})[, ]+(\d{2}):(\d{2})(?::(\d{2}))?(?:\s*(?:h|hrs?))?$/i.exec(stamp);
    if (!match) return null;
    const [,day,month,year,hour,minute,second = '00'] = match;
    const calendar = new Date(Date.UTC(+year, +month - 1, +day));
    if (calendar.getUTCFullYear() !== +year || calendar.getUTCMonth() !== +month - 1 ||
        calendar.getUTCDate() !== +day || +hour > 23 || +minute > 59 || +second > 59) return null;
    return year + month + day + hour + minute + second;
  };

  function timeColumns(keys) {
    let time = keys.findIndex(k => /^(?:hora|fecha y hora|fecha hora|fecha\/hora|hora de medicion)$/.test(k));
    let date = keys.indexOf('fecha');
    if (time < 0 && date >= 0) { time = date; date = -1; }
    return {date,time};
  }
  function nativeOlderTimes(table) {
    // An attributed row may carry flags, colours, generated content or editable controls.
    // Keep it native. Compare only plain, visible timestamps, without copying clinical values.
    if (table?.tHead?.rows.length !== 1 || table.tBodies.length !== 1) return [];
    const keys = Array.from(table.tHead.rows[0].cells, cell => key(cell.textContent));
    if (new Set(keys).size !== keys.length || !keys.some(k => /^(?:autor|profesional|registrado por|profesional que registra)$/.test(k)) ||
        table.querySelector('[rowspan]:not([rowspan="1"]),[colspan]:not([colspan="1"])')) return [];
    const {date,time} = timeColumns(keys);
    const namedVitals = keys.some(k => /^(?:signo vital|signo|parametro)$/.test(k)) &&
      keys.some(k => /^(?:valor|resultado)$/.test(k));
    if (time < 0 || (!namedVitals && !keys.some(text => metric(text)))) return [];
    const times = [];
    for (const row of table.tBodies[0].rows) {
      if (row.cells.length !== keys.length) return [];
      const timestamp = row.cells[time];
      const parts = date < 0 ? [timestamp] : [row.cells[date],timestamp];
      if ([...row.cells].some(cell => cell.closest('[hidden],main [aria-hidden=true]') ||
          !cell.checkVisibility?.({checkVisibilityCSS:true,checkOpacity:true}))) continue;
      if (parts.some(cell => cell.childElementCount)) return [];
      const value = dateKey(parts.map(cell => clean(cell.textContent)).join(' '));
      if (!value) return [];
      times.push({timestamp,value});
    }
    const newest = times.reduce((max, item) => item.value > max ? item.value : max, '');
    return times.filter(item => item.value < newest).map(item => item.timestamp);
  }

  function readings(table, compact) {
    if (!table || table.tHead?.rows.length !== 1 || table.tBodies.length !== 1 ||
        table.querySelector(
          'button,a,input,select,textarea,svg,img,[role=alert],[role=progressbar],[hidden],[aria-hidden=true],' +
          '[aria-busy=true],.MuiSkeleton-root,[colspan]:not([colspan="1"]),[rowspan]:not([rowspan="1"])',
        )) return null;
    // Preserve native rows that may encode clinical flags in styling, markup or tooltips.
    if (table.tBodies[0].querySelector('td *,[style],[class],[title],[aria-label]')) return null;
    const headings = Array.from(table.tHead.rows[0].cells, cell => clean(cell.textContent));
    const keys = headings.map(key);
    const {date,time} = timeColumns(keys);
    const sign = keys.findIndex(k => /^(?:signo vital|signo|parametro)$/.test(k));
    const value = keys.findIndex(k => /^(?:valor|resultado)$/.test(k));
    const unit = keys.indexOf('unidad');
    const columns = headings.map(text => metric(text,compact));
    if (time < 0 || (sign >= 0 ? value < 0 : !columns.some(Boolean))) return null;
    if (new Set(keys).size !== keys.length || (sign < 0 && (value >= 0 || unit >= 0)) ||
        (sign >= 0 && columns.some(Boolean))) return null;
    if (keys.some((_, i) => ![time,date,sign,value,unit].includes(i) && !columns[i])) return null;
    const latest = new Map(), series = new Map();
    function add(kind, raw, stamp, units) {
      if (!kind || !raw || !stamp || !/\b\d{1,2}:\d{2}\b/.test(stamp)) return false;
      const suffix = units || kind.unit;
      if (kind.pairedPressure && !isArterialPair(raw,suffix)) return false;
      const display = suffix && !raw.toLowerCase().endsWith(suffix.toLowerCase()) ? raw+' '+suffix : raw;
      if (compact) {
        if (!series.has(kind.label)) series.set(kind.label, []);
        series.get(kind.label).push({ date:dateKey(stamp), stamp, display, unit:suffix,
          number:/^\d+(?:[.,]\d+)?$/.test(raw) ? Number(raw.replace(',', '.')) : NaN });
      }
      const prev = latest.get(kind.label);
      if (prev) {
        if (prev.stamp === stamp) return prev.display === display;
        const a = dateKey(prev.stamp), b = dateKey(stamp);
        if (!a || !b) return false;
        if (a === b) return prev.display === display;
        if (a > b) return true;
      }
      latest.set(kind.label, {label:kind.label, full:kind.full, display, stamp});
      return true;
    }
    for (const row of table.tBodies[0].rows) {
      const cells = Array.from(row.cells, cell => clean(cell.textContent));
      if (cells.length !== headings.length) return null;
      const stamp = (date < 0 ? '' : cells[date]+' ') + cells[time];
      if (sign >= 0) {
        if (!add(metric(cells[sign],compact), cells[value], stamp, cells[unit])) return null;
      } else {
        for (const [i, kind] of columns.entries()) {
          if (kind && cells[i] && !add(kind, cells[i], stamp)) return null;
        }
      }
    }
    for (const [label, points] of series) {
      if (points.length < 2 || new Set(points.map(item => item.date)).size !== points.length) continue;
      if (!points.every(item => item.date && item.unit && item.unit === points[0].unit && Number.isFinite(item.number))) continue;
      latest.get(label).history = points.sort((a,b) => b.date.localeCompare(a.date)).slice(0,6);
    }
    return signs.map(([label]) => latest.get(label)).filter(Boolean);
  }

  function addSeries(title, points) {
    const series = document.createElement('details');
    series.className = 'hhr-vital-series';
    const trigger = document.createElement('summary');
    trigger.textContent = title.textContent;
    trigger.title = 'Ver mediciones de ' + title.title.toLowerCase();
    const peak = Math.max(1, ...points.map(item => item.number));
    series.append(trigger);
    for (const point of points) {
      const row = document.createElement('span');
      const bar = document.createElement('i');
      bar.style.inlineSize = (point.number / peak * 100) + '%';
      row.append(point.stamp + ' · ' + point.display, bar);
      series.append(row);
    }
    title.replaceChildren(series);
  }

  function create() {
    const bar = document.createElement('div');
    bar.className = 'hhr-ficha-vitals';
    const list = document.createElement('dl'), button = document.createElement('button');
    button.type = 'button';
    bar.append(list,button);
    let source, previous, expanded = false;
    let markedTimes = new Set();
    function markNativeTimes(cells) {
      const next = new Set(cells);
      for (const cell of markedTimes) if (!next.has(cell)) cell.removeAttribute('data-hhr-vital-older');
      for (const cell of next) if (!markedTimes.has(cell)) cell.setAttribute('data-hhr-vital-older','');
      markedTimes = next;
    }
    function display() {
      source?.toggleAttribute('data-hhr-vital-detail-folded', !expanded);
      button.textContent = expanded ? 'Ocultar registros' : 'Ver registros';
      button.setAttribute('aria-expanded', String(expanded));
    }
    button.addEventListener('click', () => { expanded = !expanded; display(); });
    function clearStrip() {
      source?.removeAttribute('data-hhr-vital-detail-folded');
      bar.remove();
      if (previous) list.replaceChildren();
      source = previous = null; expanded = false;
    }
    function refresh(section) {
      const tables = section?.querySelectorAll('table');
      const table = tables?.length === 1 ? tables[0] : null;
      const compact = document.documentElement.dataset.hhrFichaTheme === 'compact';
      const ready = table && !section.closest('[aria-busy=true]') && !section.querySelector('[aria-busy=true],.MuiSkeleton-root,[role=alert]');
      const data = ready && readings(table,compact);
      if (!data?.length) {
        clearStrip();
        markNativeTimes(ready && compact ? nativeOlderTimes(table) : []);
        return;
      }
      markNativeTimes([]);
      if (table !== source || bar.parentElement !== table.parentElement) {
        clearStrip(); source = table; table.before(bar); display();
      }
      const signature = JSON.stringify([compact,data]);
      if (signature === previous) return;
      previous = signature;
      // A time without its date cannot establish which day a measurement belongs to.
      const dates = compact ? data.map(row => dateKey(row.stamp)) : [];
      const newest = dates.length && dates.every(Boolean) ? dates.reduce((a,b) => a > b ? a : b) : null;
      list.replaceChildren(...data.map(({label, full, display, stamp}, index) => {
        const cell = document.createElement('div'), title = document.createElement('dt');
        const reading = document.createElement('dd'), time = document.createElement('small');
        title.textContent = label; title.title = full;
        title.setAttribute('aria-label', full);
        if (data[index].history) addSeries(title, data[index].history);
        reading.textContent = display; time.textContent = stamp;
        if (newest && dates[index] < newest) time.setAttribute('data-hhr-vital-older','');
        reading.append(time); cell.append(title,reading);
        return cell;
      }));
    }
    return {refresh, clear() { clearStrip(); markNativeTimes([]); }};
  }
  const elapsedUnits = { minuto:'min',min:'min',hora:'h',h:'h',día:'d',dia:'d',d:'d' };
  const minutesPerUnit = {min:1, h:60, d:1440};
  function readAge(detail, elapsed, compact) {
    const text = detail.textContent.trim();
    if (text === 'ahora') return { detail, minutes:0, precision:2 };
    const time = /^(?:hace\s+)?(\d+)\s*(minuto|min|hora|h|d[ií]a|d)s?\.?$/i.exec(text);
    if (!time) return null;
    const unit = elapsedUnits[time[2].toLowerCase()];
    if (compact && !detail.childElementCount) elapsed.set(detail, 'hace ' + Number(time[1]) + ' ' + unit);
    const precision = minutesPerUnit[unit];
    return { detail, minutes:Number(time[1]) * precision, precision };
  }

  function groupTimes(card, ages, complete, elapsed, older, shared) {
    // Relative labels have limited precision: 1 h and 65 min can describe the same reading.
    const newestEnd = Math.min(...ages.map(age => age.minutes + age.precision));
    for (const age of ages) {
      if (age.minutes >= newestEnd) older.add(age.detail);
    }
    // When every measurement states its age and the newest ones agree, the heading says it once.
    const heading = card.querySelector(
      ':scope > .MuiCardHeader-root > .MuiCardHeader-content, ' +
      ':scope > .MuiCard-root > .MuiCardHeader-root > .MuiCardHeader-content',
    );
    const recent = ages.filter(age => !older.has(age.detail));
    const text = elapsed.get(recent[0]?.detail);
    if (complete && heading && text && recent.length > 1 &&
        recent.every(age => elapsed.get(age.detail) === text)) {
      // The heading says it once, «hace 2 h», in the words of every age of the ficha.
      shared.set(heading, text.replace(/^hace /, ''));
      for (const age of recent) shared.set(age.detail, '');
    }
  }

  globalThis.HhrFichaVitalStrip = Object.freeze({ create, identify, isArterialPair, readAge, groupTimes });
})();
