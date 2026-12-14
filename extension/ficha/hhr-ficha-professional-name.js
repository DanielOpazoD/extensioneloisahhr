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
  globalThis.HhrFichaProfessionalName = Object.freeze({ short, isProfession, role, evoRoleLabel, shortenPerson });
})();
