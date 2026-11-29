// Ejecución de cuidados read by hour, on a synthetic page shaped like Eloísa's (read 28-11-2026, structure only).
import { afterEach, describe, expect, it } from 'vitest';
import '../../../extension/ficha/hhr-care-execution.js';

const care = globalThis.HhrCareExecution;

// One block per day and hour: the day, then a card with the hour, a button and a table of patients.
function page(slots) {
  document.body.innerHTML = `<main class="MuiBox-root"><div class="MuiGrid-root MuiGrid-container">
    <div class="MuiGrid-root MuiGrid-item"><form class="MuiStack-root"><h6>Filtros</h6></form></div>
    <div class="MuiGrid-root MuiGrid-item"><div class="MuiStack-root" id="slots">${slots.map(([day, time, rows]) => `
      <div class="MuiBox-root"><p class="MuiTypography-root MuiTypography-gutterBottom">${day}</p>
        <div class="MuiPaper-root"><div class="MuiStack-root"><p class="MuiTypography-root">${time}</p><button type="button">⌄</button></div>
          <div class="MuiCardContent-root"><table class="MuiTable-root">
            <thead><tr><th><input type="checkbox"></th><th>Ubicación</th><th>Paciente</th></tr></thead>
            <tbody>${Array.from({length: rows}, (_, index) => `<tr><td><input type="checkbox"></td><td>Sala · C${index}</td>
              <td>Paciente sintético ${index}</td></tr>`).join('')}</tbody>
          </table></div></div></div>`).join('')}</div></div></div></main>`;
  return document.querySelector('main');
}

const at = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute);
afterEach(() => { document.body.innerHTML = ''; document.documentElement.removeAttribute('data-hhr-ficha-theme'); });

describe('Ejecución de cuidados por hora', () => {
  it('lee el día y la hora de cada bloque, en el año más cercano', () => {
    const now = at(11, 28, 10);
    expect(care.slotDate('Mié, 28 de noviembre', '14:00', now)).toEqual(at(11, 28, 14));
    expect(care.slotDate('jue, 1 de enero', '08:00', at(12, 31, 22))).toEqual(new Date(2027, 0, 1, 8, 0));
    expect(care.slotDate('Sin fecha', '14:00', now)).toBeNull();
    expect(care.slotDate('Mié, 28 de noviembre', 'mañana', now)).toBeNull();
  });

  it('cuenta los pacientes y nombra la hora de ahora, las pasadas y las que vienen', () => {
    const main = page([['Mié, 28 de noviembre', '08:00', 8], ['Mié, 28 de noviembre', '10:00', 39], ['Mié, 28 de noviembre', '14:00', 1]]);
    const view = care.create({now: () => at(11, 28, 10, 20), setTimer: () => 1, clearTimer: () => {}});
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    const blocks = [...document.querySelectorAll('#slots > .MuiBox-root')];
    expect(blocks.map(block => block.dataset.hhrCareSlot)).toEqual(['past', 'now', 'later']);
    expect(blocks.map(block => block.querySelector('[data-hhr-care-count]').dataset.hhrCareCount))
      .toEqual(['8 pacientes', '39 pacientes', '1 paciente']);
    expect(document.getElementById('slots').dataset.hhrCareSlots).toBe('3');
    // The menu page is not a ficha: the view names it so the ficha's vocabulary reaches it.
    expect(main.dataset.hhrFichaView).toBe('care-execution');
    expect(document.querySelector('[data-hhr-care-jump]').textContent).toBe('Ir a ahora · 10:00');
  });

  it('sin una hora en curso ofrece la próxima', () => {
    const main = page([['Mié, 28 de noviembre', '08:00', 2], ['Mié, 28 de noviembre', '14:00', 3], ['Mié, 28 de noviembre', '18:00', 3]]);
    const view = care.create({now: () => at(11, 28, 11), setTimer: () => 1, clearTimer: () => {}});
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    expect([...document.querySelectorAll('[data-hhr-care-slot]')].map(block => block.dataset.hhrCareSlot)).toEqual(['past', 'next', 'later']);
    expect(document.querySelector('[data-hhr-care-jump]').textContent).toBe('Ir a la próxima · 14:00');
  });

  it('no toca nada con el tema desactivado ni fuera de Ejecución de cuidados, y limpia lo suyo', () => {
    const main = page([['Mié, 28 de noviembre', '10:00', 2]]);
    const view = care.create({now: () => at(11, 28, 10), setTimer: () => 1, clearTimer: () => {}});
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: false});
    expect(document.querySelector('[data-hhr-care-slot]')).toBeNull();
    view.refresh(main, {pathname: '/dashboard/encounter-list', compact: true});
    expect(document.querySelector('[data-hhr-care-slot]')).toBeNull();
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    expect(document.querySelector('[data-hhr-care-slot]')).not.toBeNull();
    // The root says it too: the sheets ask the root instead of looking through the page for main.
    expect(document.documentElement.hasAttribute('data-hhr-care-owns-view')).toBe(true);
    view.clear();
    expect(document.querySelector('[data-hhr-care-slot],[data-hhr-care-count],[data-hhr-care-slots],[data-hhr-care-jump]')).toBeNull();
    expect(main.hasAttribute('data-hhr-ficha-view')).toBe(false);
    expect(document.documentElement.hasAttribute('data-hhr-care-owns-view')).toBe(false);
  });

  it('en la pestaña de la ficha de cuidados deja la marca de la vista a la presentación', () => {
    const main = page([['Mié, 28 de noviembre', '10:00', 2]]);
    main.setAttribute('data-hhr-ficha-view', 'care-execution');
    const view = care.create({now: () => at(11, 28, 10), setTimer: () => 1, clearTimer: () => {}});
    view.refresh(main, {pathname: '/dashboard/encounter-list-nurse/1', compact: true});
    expect(document.querySelector('[data-hhr-care-slot]').dataset.hhrCareSlot).toBe('now');
    expect(document.documentElement.hasAttribute('data-hhr-care-owns-view')).toBe(false);
    view.clear();
    expect(main.dataset.hhrFichaView).toBe('care-execution');
  });

  it('«Ir a ahora» lleva a la hora en curso sin cambiar nada de Eloísa', () => {
    const main = page([['Mié, 28 de noviembre', '08:00', 2], ['Mié, 28 de noviembre', '10:00', 2]]);
    const view = care.create({now: () => at(11, 28, 10), setTimer: () => 1, clearTimer: () => {}});
    view.refresh(main, {pathname: '/dashboard/care-plan-execute', compact: true});
    const now = document.querySelector('[data-hhr-care-slot="now"]');
    let scrolled = null;
    now.scrollIntoView = options => { scrolled = options; };
    const jump = document.querySelector('[data-hhr-care-jump]');
    jump.focus();
    jump.click();
    expect(scrolled).toEqual({block: 'start', behavior: 'smooth'});
    expect(document.activeElement).toBe(jump);
    expect([...document.querySelectorAll('input[type="checkbox"]')].every(box => !box.checked)).toBe(true);
  });
});
