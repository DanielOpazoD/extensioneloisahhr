// A professional reads as a first name and a first surname, in every card.
(() => {
  'use strict';
  const particles = new Set(['de', 'del', 'la', 'las', 'los', 'da', 'das', 'do', 'dos', 'di', 'van', 'von', 'der', 'den', 'san', 'santa', 'mac', 'mc']);
  // Eloísa writes most names as four fields joined by a space: first name, second name, first surname and
  // second surname. An empty field leaves its space, so «Ana  Rojas Soto» has no second name and
  // «Ana María Rojas » no second surname (read on the page, 26-11-2026). Other cards write the first
  // name and the surnames only. The name is passed as the page has it, with its spaces.
  function short(raw) {
    const text = String(raw ?? '').replace(/\s/g, ' ').replace(/^ +/, '');
    const tokens = text.split(' ').filter(Boolean);
    if (tokens.length < 3) return tokens.join(' ');
    const noSecondName = /^\S+ {2,}/.test(text), noSecondSurname = /\S +$/.test(text);
    let at = noSecondName ? 1 : tokens.length >= 4 || noSecondSurname ? 2 : 1;
    // «Juan De la Fuente»: the surname starts right after the first name.
    if (!noSecondName && at === 2 && particles.has(tokens[1].toLowerCase())) at = 1;
    const surname = [tokens[at]];
    while (particles.has(surname.at(-1).toLowerCase()) && tokens[at + surname.length]) surname.push(tokens[at + surname.length]);
    return tokens[0] + ' ' + surname.join(' ');
  }
  // The role Eloísa writes beside a name, alone in its own element.
  const profession = new RegExp('^(?:' + [
    'm[eé]dic[oa](?:\\s+(?:cirujan[oa]|especialista|tratante))?',
    'enfermer[oa]', 'kinesi[oó]log[oa]', 'param[eé]dic[oa]', 'nutricionista', 'matr[oó]n(?:a)?',
    't[eé]cnic[oa](?: (?:de|en) enfermer[ií]a)?', 'tens', 'terapeuta ocupacional',
    'fonoaudi[oó]log[oa]', 'psic[oó]log[oa]', 'asistente social',
    'trabajador(?:a)? social', 'qu[ií]mic[oa] farmac[eé]utic[oa]', 'odont[oó]log[oa]',
  ].join('|') + ')$', 'i');
  const isProfession = label => profession.test(String(label ?? '').replace(/\([oa]\)/gi, '').trim().replace(/\s+/g, ' '));
  const roles = ['médic[oa](?:\\s+(?:cirujan[oa]|tratante|especialista))?', 'enfermer[oa]', 'paramédic[oa]', 'kinesiólog[oa]', 'matr[oó]n(?:a)?',
    'nutricionista', 'terapeuta ocupacional', 'fonoaudiólog[oa]', 'psicólog[oa]', 'técnic[oa] de enfermería', 'tens', 'dra?\\.'];
  const role = new RegExp('^(?:' + roles.join('|') + ')(?:\\([oa]\\))?\\s+', 'i');

  const evoRoleLabel = (rawRole, nursing) => {
    const clean = String(rawRole || '').replace(/\([oa]\)/gi, '').trim();
    if (/^m[eé]dic|^dra?\.$/i.test(clean)) return 'Médico';
    if (/enfermer/i.test(clean)) return 'Enfermería';
    if (clean) return clean[0].toLocaleUpperCase('es') + clean.slice(1);
    return nursing ? 'Enfermería' : 'Médico';
  };
  // «Enfermera(o) Ana  Rojas Soto» reads «Enfermera(o) Ana Rojas» (keepRole=true) or «Ana Rojas» (keepRole=false).
  function shortenPerson(text, keepRole) {
    const raw = text.replace(/^\s+/, '').replace(/[^\S ]\s*$/, ''), title = role.exec(raw)?.[0] || '';
    const name = raw.slice(title.length);
    if (!name.trim() || /[\d:,;·]/.test(name)) return null;
    const brief = ((keepRole ? title.trim() + ' ' : '') + short(name)).trim();
    return brief === raw.trim().replace(/\s+/g, ' ') ? null : brief;
  }
  const stampPattern = /^Última actualización:\s*(\d{2}[-/]\d{2}[-/]\d{4})(?:,\s*|\s+)(\d{1,2}:\d{2})(?::\d{2})?\s*(?:,|[-–·])\s*(.+)$/i;
  // The name keeps the spaces Eloísa wrote: they say which of its fields are empty.
  function readStamp(text) {
    const parts = stampPattern.exec(text.replace(/^\s+/, '').replace(/[^\S ]\s*$/, ''));
    if (!parts) return null;
    const roleMatch = role.exec(parts[3]);
    return {
      date: parts[1],
      time: parts[2].padStart(5, '0'),
      role: roleMatch ? roleMatch[0].trim() : '',
      author: short(parts[3].replace(role, '')),
    };
  }
  // One way of saying when (owner, 29-11-2026): today and yesterday in a word, an older day in full.
  // The hospital's day is the one of Pacific/Easter. The exact date stays on hover.
  const hospitalDay = new Intl.DateTimeFormat('es-CL', {
    timeZone: 'Pacific/Easter', day: '2-digit', month: '2-digit', year: 'numeric',
  });
  const dayParts = ms => {
    const out = {};
    for (const { type, value } of hospitalDay.formatToParts(ms)) {
      if (type === 'day' || type === 'month' || type === 'year') out[type] = value;
    }
    return { text: `${out.day}-${out.month}-${out.year}`, utc: Date.UTC(Number(out.year), Number(out.month) - 1, Number(out.day)) };
  };
  let dayCache = { minute: NaN, today: '', todayUtc: NaN, yesterday: '' };
  const hospitalToday = now => {
    const ms = Number(now), minute = Math.floor(ms / 6e4);
    if (dayCache.minute !== minute) {
      const t = dayParts(ms);
      dayCache = { minute, today: t.text, todayUtc: t.utc, yesterday: '' };
    }
    return dayCache;
  };
  // DEC-007: date relative to the hospital day, except for dates a hundred days or more away.
  const DATE_FIGURES = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/;
  function diagnosisDate(text) {
    return text.replace(DATE_FIGURES, (_, d, m, y) => d.padStart(2, '0') + '-' + m.padStart(2, '0') + '-' + y);
  }
  function diagnosisStamp(section, date) {
    for (const td of section.querySelectorAll('tbody td')) {
      if (DATE_FIGURES.test(td.textContent.trim())) return '';
    }
    return diagnosisDate(date);
  }
  function dateAge(text, now = Date.now()) {
    const parts = DATE_FIGURES.exec(text);
    const todayUtc = parts ? hospitalToday(now).todayUtc : NaN;
    if (!Number.isFinite(todayUtc)) return null;
    const days = Math.round((todayUtc - Date.UTC(parts[3], parts[2] - 1, parts[1])) / 864e5);
    if (Math.abs(days) >= 100) return null;
    return days === 0 ? 'hoy' : days === 1 ? 'ayer' : days === -1 ? 'mañana'
      : days > 0 ? 'hace ' + days + ' d' : 'en ' + -days + ' d';
  }
  function dayWord(date, now = Date.now()) {
    const day = date.replace(/\//g, '-'), cache = hospitalToday(now);
    if (day === cache.today) return 'hoy';
    cache.yesterday ||= dayParts(Number(now) - 864e5).text;
    return day === cache.yesterday ? 'ayer' : day;
  }
  // How long ago, as Eloísa writes it («2 horas», «1 hora», «35 minutos», «3 días», «4h»): «hace 2 h», «hace 35 min», «hace 3 d».
  const ageUnits = {
    min: 'min', minuto: 'min', minutos: 'min', h: 'h', hr: 'h', hrs: 'h',
    hora: 'h', horas: 'h', d: 'd', 'día': 'd', dia: 'd', 'días': 'd', dias: 'd',
  };
  function age(text) {
    const parts = /^(?:hace\s+)?(\d+)\s*([a-zíA-ZÍ]+)\.?$/.exec(String(text).trim());
    const unit = parts && ageUnits[parts[2].toLowerCase()];
    return unit ? 'hace ' + Number(parts[1]) + ' ' + unit : null;
  }
  // The byline of a card: its day, its hour and who signed it.
  function stamp(text, now) {
    const read = readStamp(text);
    return read && dayWord(read.date, now) + ' · ' + read.time + ' · ' + read.author;
  }

  globalThis.HhrFichaProfessionalName = Object.freeze({
    short, isProfession, role, evoRoleLabel, shortenPerson,
    readStamp, diagnosisDate, diagnosisStamp, dateAge, dayWord, age, stamp,
  });
})();
