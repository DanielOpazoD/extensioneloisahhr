// Ejecución de cuidados as Eloísa lays it out (owner, 29-11-2026), on a synthetic page shaped like Eloísa's.
import { afterEach, describe, expect, it } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-care-execution.js';

const care = globalThis.HhrCareExecution;

// One block per day and hour: the day, then a card with the hour, a button and a table of patients.
function page() {
  document.body.innerHTML = `<main class="MuiBox-root"><div class="MuiGrid-root MuiGrid-container">
    <div class="MuiGrid-root MuiGrid-item"><div class="MuiStack-root" id="slots">
      <div class="MuiBox-root"><p class="MuiTypography-root">Mié, 28 de noviembre</p>
        <div class="MuiPaper-root"><div class="MuiStack-root"><p class="MuiTypography-root">10:00</p><button type="button">⌄</button></div>
          <div class="MuiCardContent-root"><table class="MuiTable-root"><thead><tr><th>Paciente</th></tr></thead>
            <tbody><tr><td>Paciente sintético</td></tr></tbody></table></div></div></div></div></div></div></main>`;
  return document.querySelector('main');
}
afterEach(() => { document.body.innerHTML = ''; document.documentElement.removeAttribute('data-hhr-care-owns-view'); });

describe('Ejecución de cuidados como la dibuja Eloísa', () => {
  it('solo dice qué página es: sin grilla, conteos, «Ahora» ni «Ir a ahora», y lo devuelve al salir', () => {
    const main = page();
    const before = main.innerHTML;
    const view = care.create();
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    expect(main.getAttribute('data-hhr-ficha-view')).toBe('care-execution');
    expect(document.documentElement.hasAttribute('data-hhr-care-owns-view')).toBe(true);
    expect(main.innerHTML).toBe(before);
    expect(document.querySelector('[data-hhr-care-slot],[data-hhr-care-slots],[data-hhr-care-count],[data-hhr-care-jump]')).toBeNull();
    view.clear();
    expect(main.hasAttribute('data-hhr-ficha-view')).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-care-owns-view')).toBe(false);
  });

  it('no toca nada con el tema desactivado ni fuera de Ejecución de cuidados', () => {
    const main = page();
    const view = care.create();
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: false});
    view.refresh(main, {pathname: '/dashboard/encounter-list', compact: true});
    expect(main.hasAttribute('data-hhr-ficha-view')).toBe(false);
  });

  it('retira lo que dejó una versión anterior: sus marcas y su botón flotante', () => {
    const main = page();
    main.querySelector('#slots').setAttribute('data-hhr-care-slots', '1');
    main.querySelector('.MuiBox-root').setAttribute('data-hhr-care-slot', 'now');
    document.body.insertAdjacentHTML('beforeend', '<button data-hhr-care-jump>Ir a ahora · 10:00</button>');
    care.create().refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    expect(document.querySelector('[data-hhr-care-slot],[data-hhr-care-slots],[data-hhr-care-jump]')).toBeNull();
  });

  it('oculta el distintivo ANTIMIC (chip o etiqueta) en Ejecución de cuidados sin tocar el fármaco y lo restaura en OFF (DEC-208)', () => {
    const main = page();
    const tbody = main.querySelector('tbody');
    tbody.innerHTML = `<tr><td>
      <div class="MuiStack-root">
        <span>Ampicilina 1000 mg/Sulbactam 500 mg EV</span>
        <div class="MuiChip-root" id="chip-atb"><span class="MuiChip-label">ANTIMIC</span></div>
      </div>
    </td></tr>
    <tr><td>
      <div class="MuiStack-root">
        <span>Ceftriaxona 2 g EV</span>
        <div class="MuiBox-root" id="box-atb"><span>Antimic.</span></div>
      </div>
    </td></tr>`;
    const view = care.create();
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    expect(document.getElementById('chip-atb').getAttribute('data-hhr-care-hide')).toBe('antimic');
    expect(document.getElementById('box-atb').getAttribute('data-hhr-care-hide')).toBe('antimic');
    expect(tbody.querySelector('span').hasAttribute('data-hhr-care-hide')).toBe(false);

    // En modo OFF / clear se restituyen intactos.
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: false});
    expect(document.querySelectorAll('[data-hhr-care-hide]')).toHaveLength(0);
  });
});
