'use strict';
(() => {
  const key = 'hhrReaderPilotStats';
  const box = document.createElement('details');
  box.className = 'release';
  box.style.display = 'block';
  const title = document.createElement('summary');
  title.style.cursor = 'pointer';
  title.style.color = 'var(--hhr-ficha-action, #285f59)';
  title.style.fontWeight = '600';
  title.textContent = 'Piloto API · Alertas y dispositivos';
  const info = document.createElement('p');
  info.style.marginBlock = '5px';
  info.textContent = 'Comparaciones de esta sesión de Chrome';
  const totals = document.createElement('div');
  box.append(title, info, totals);
  document.querySelector('main nav').before(box);
  const render = (stats = {}) => {
    totals.replaceChildren();
    for (const [section, name] of [['history','Historial'], ['forms','Formularios']]) {
      const line = document.createElement('p');
      const labels = [['equal','igual','iguales'], ['identity','con ID recuperado'],
        ['partial','parcial','parciales'], ['different','distinta','distintas'], ['rejected','sin verificar']];
      const values = labels.flatMap(([id, singular, plural]) => {
        const n = stats[section + '_' + id];
        return Number.isSafeInteger(n) && n > 0 ? [n + ' ' + (n === 1 ? singular : plural || singular)] : [];
      });
      const heading = document.createElement('strong');
      heading.textContent = name;
      line.style.marginBlockStart = '4px';
      line.append(heading, document.createElement('br'), values.join(' · ') || 'Sin comparaciones');
      totals.append(line);
    }
  };
  chrome.storage.session.onChanged.addListener(changes => {
    if (changes[key]) render(changes[key].newValue);
  });
  chrome.storage.session.get(key).then(data => render(data[key])).catch(() => {
    totals.textContent = 'Recuentos no disponibles';
  });
})();
