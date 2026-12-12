// Native summary pencil and its click handler on the synthetic hospital chart.
const nursing = [
  ['Ingresos y Egresos','INE'], ['Instrumentos de evaluación','IE'], ['Alergias, RAM y Eventos adversos','ARE'], ['Exámenes físicos','EF'],
  ['Indicaciones - Procedimientos','IP'], ['Indicaciones - Fármacos','IF'], ['Prestaciones','PR'], ['Dispositivos invasivos','DI'],
  ['Signos vitales','SV'], ['Evolución','EV'],
];

const medical = [
  ['Ingresos y Egresos','INE'], ['Solicitud de intervención quirúrgica','SIQ'], ['Instrumentos de evaluación','IE'],
  ['Alergias, RAM y Eventos adversos','ARE'], ['Solicitud examen','SE'], ['Orden de atención','OA'],
  ['Solicitud de interconsulta','SI'], ['Diagnóstico','DG'], ['Indicaciones - Procedimientos','IP'],
  ['Indicaciones - Fármacos','IF'], ['Reposo y régimen','RR'], ['Examen físico','EF'], ['Evolución','EV'],
];

export async function addPencilFixture(page, evolutionName) {
  const pencil = evolutionName === 'Evolución' ? medical : nursing;
  await page.addStyleTag({content:`
    .fixture-pencil-shade { position:fixed; inset:0; z-index:1050; background:rgb(0 0 0 / 48%); transition:opacity 275ms; }
    .fixture-pencil-shade[data-closed] { pointer-events:none; }
    .fixture-pencil { position:fixed; inset-inline-end:14px; inset-block-end:10px; z-index:1051; pointer-events:none; }
    .fixture-pencil button { font:inherit; border:0; cursor:pointer; }
    .fixture-pencil .MuiSpeedDial-fab { pointer-events:auto; inline-size:40px; block-size:40px; border-radius:50%; background:#e64a19; color:white; }
    .fixture-pencil .MuiSpeedDial-actions { position:absolute; inset-inline-end:0; inset-block-end:100%; display:flex; flex-direction:column-reverse; }
    .fixture-pencil .MuiSpeedDial-actionsClosed { visibility:hidden; }
    .fixture-pencil .MuiSpeedDial-actionsClosed .MuiSpeedDialAction-staticTooltipLabel { opacity:0; }
    .fixture-pencil :is(.MuiSpeedDialAction-staticTooltipLabel,.MuiSpeedDialAction-fab) { transition:opacity 800ms,transform 200ms; }
    .fixture-pencil .MuiSpeedDialAction-staticTooltip { width:46px; height:46px; position:relative; display:flex; align-items:center; justify-content:end; }
    .fixture-pencil .MuiSpeedDialAction-staticTooltipLabel { width:max-content; position:absolute; inset-inline-end:100%; white-space:nowrap; font-size:14px;
      padding:6px 12px; background:white; color:#555; border-radius:4px; box-shadow:0 2px 2px #0003; }
    .fixture-pencil .MuiSpeedDialAction-fab { pointer-events:auto; margin:3px 0 3px 10px; inline-size:40px; block-size:40px; border-radius:50%;
      background:#ff792d; color:white; box-shadow:0 2px 4px #0004; }
    .fixture-pencil .MuiFab-root.MuiFab-sizeSmall { max-width:40px; }
    .fixture-pencil .MuiFab-root.MuiFab-sizeSmall:hover { background:#dcefe7; }`});
  await page.evaluate(labels => {
    const html = labels.map(([name, short], index) => {
      const actionId = 'summarybuttonform-action-' + index;
      return `<span id="${actionId}" class="MuiSpeedDialAction-staticTooltip">
        <span id="${actionId}-label" class="MuiSpeedDialAction-staticTooltipLabel" style="transition-delay:${index * 30}ms">${name}</span>
        <button type="button" tabindex="-1" class="MuiFab-root MuiFab-sizeSmall MuiSpeedDialAction-fab"
          role="menuitem" aria-labelledby="${actionId}-label" style="transition-delay:${index * 30}ms">
        <span class="MuiAvatar-root">${short}</span></button></span>`;
    }).join('');
    const main = document.querySelector('main');
    main.insertAdjacentHTML('beforeend', `<div class="MuiBackdrop-root fixture-pencil-shade" data-closed style="opacity:0;visibility:hidden"></div>
      <div class="fixture-pencil MuiSpeedDial-root MuiSpeedDial-directionUp" role="presentation">
      <button type="button" aria-label="Acciones del resumen" aria-expanded="false" aria-haspopup="true" aria-controls="summarybuttonform-actions"
        class="MuiSpeedDial-fab">✎</button>
      <div id="summarybuttonform-actions" class="MuiSpeedDial-actions MuiSpeedDial-actionsClosed" role="menu">${html}</div></div>`);
    const menu = document.getElementById('summarybuttonform-actions'), trigger = menu.previousElementSibling;
    const root = menu.parentElement, shade = root.previousElementSibling;
    const items = [...menu.querySelectorAll('button')].reverse();
    function toggle(open) {
      trigger.setAttribute('aria-expanded', String(open));
      trigger.textContent = open ? '×' : '✎';
      menu.classList.toggle('MuiSpeedDial-actionsClosed', !open);
      shade.toggleAttribute('data-closed', !open);
      if (open) shade.style.visibility = 'visible';
      shade.style.opacity = open ? '1' : '0';
    }
    shade.addEventListener('transitionend', () => {
      if (trigger.getAttribute('aria-expanded') === 'false') shade.style.visibility = 'hidden';
    });
    shade.onclick = () => toggle(false);
    trigger.onclick = () => toggle(trigger.getAttribute('aria-expanded') === 'false');
    for (const item of items) item.onclick = () => {
      window.fixturePencilAction = document.getElementById(item.getAttribute('aria-labelledby')).textContent;
      toggle(false);
      if (/^(Evolución|Valoración)$/.test(window.fixturePencilAction)) {
        if (window.fixtureOpenNote) { window.fixtureOpenNote(); return; }
      }
      if (window.fixtureWrite) {
        const dialog = document.createElement('dialog');
        dialog.setAttribute('aria-label', window.fixturePencilAction);
        dialog.append(document.createElement('textarea'));
        dialog.addEventListener('close', () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
      }
    };
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape') { toggle(false); trigger.focus(); }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const index = items.indexOf(document.activeElement);
        toggle(true);
        items[index < 0 ? 0 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length].focus();
        event.preventDefault();
      }
    });
    const bar = document.getElementById('hhr-clinical-operations-bar');
    bar.removeAttribute('aria-hidden');
    bar.append(Object.assign(document.createElement('button'), {textContent:'Centro HHR'}));
  }, pencil.map(([label, abbreviation]) => [label === 'Evolución' ? evolutionName : label, abbreviation]));
  return pencil.length;
}
