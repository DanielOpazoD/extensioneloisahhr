/** The words of the connection chip: the person's initials, short name and how long the session has left. */
(() => {
  'use strict';
  const PARTICLES = new Set([
    'de', 'del', 'la', 'las', 'los', 'da', 'das', 'do', 'dos', 'di', 'van', 'von', 'der', 'den', 'san', 'santa',
  ]);

  const initials = value => {
    const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'HHR';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  };

  const shortName = value => {
    const text = String(value ?? '').replace(/\s/g, ' ').replace(/^ +/, '');
    const tokens = text.split(' ').filter(Boolean);
    if (tokens.length < 3) return tokens.join(' ');
    const noSecondName = /^\S+ {2,}/.test(text);
    const noSecondSurname = /\S +$/.test(text);
    let at = noSecondName ? 1 : tokens.length >= 4 || noSecondSurname ? 2 : 1;
    if (!noSecondName && at === 2 && PARTICLES.has(tokens[1].toLowerCase())) at = 1;
    const surname = [tokens[at]];
    while (PARTICLES.has(surname.at(-1).toLowerCase()) && tokens[at + surname.length]) {
      surname.push(tokens[at + surname.length]);
    }
    return tokens[0] + ' ' + surname.join(' ');
  };

  const timeLabel = source => {
    if (source && source.remainingSeconds == null) return 'Vigencia controlada por Rayen';
    const seconds = Number(source && source.remainingSeconds);
    if (!Number.isFinite(seconds)) return 'Vigencia controlada por Rayen';
    if (seconds <= 0) return 'Sesión vencida';
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    if (minutes < 60) return 'Vence en ' + minutes + (minutes === 1 ? ' minuto' : ' minutos');
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return 'Vence en ' + hours + ' h' + (rest ? ' ' + rest + ' min' : '');
  };

  globalThis.HhrConnectionLabels = Object.freeze({ initials, shortName, timeLabel });
})();
